import { mentionsMe } from '../shared/readers.ts'
import { authorOf } from '../shared/creator.ts'
import { rootDir, openMarket, ownerOf, isSystem, isPrivate } from './storage.ts'
import { prepareStorage } from './migration.ts'
import { workspaceStore } from './workspaces.ts'
import { indexWords } from './terms.ts'
import { randomBytes, createHash } from 'node:crypto'
import type {
  Alert,
  Edition,
  KeyInfo,
  Person,
  Post,
  Profile,
  SourcePayload,
  Workshop,
  Signal,
} from '../shared/types.ts'
import { DAY, same } from '../shared/types.ts'
import { enrich, multiple, original, byAuthor } from '../shared/analytics.ts'
import { articleAlert, mergePost, normalized, person, signal } from './ingest.ts'
import { annotate } from './annotations.ts'
import type { SyncPacket } from '../shared/sync.ts'
export const dataDir = rootDir()
await prepareStorage(dataDir)
export const db = openMarket(dataDir)
const spaces = workspaceStore(db, dataDir)
export const { open: workspaceDb, transaction, fileAction, ids: listWorkspaceIds } = spaces
const closeMarket = db.close.bind(db)
db.close = () => {
  spaces.close()
  closeMarket()
}
db.exec(`PRAGMA main.mmap_size=4294967296;
CREATE INDEX IF NOT EXISTS post_author ON docs(lower(json_extract(value,'$.handle'))) WHERE collection='post';
CREATE INDEX IF NOT EXISTS post_published ON docs(json_extract(value,'$.at')) WHERE collection='post';`)
export const wordIndex = indexWords(db)
export function postsFor(handles: string[]): Post[] {
  if (!handles.length) return []
  return db
    .prepare(
      "SELECT value FROM docs INDEXED BY post_author WHERE collection='post' AND lower(json_extract(value,'$.handle')) IN (SELECT value FROM json_each(?))",
    )
    .all(JSON.stringify(handles.map((h) => h.toLowerCase())))
    .map((r) => JSON.parse(r.value as string))
}
export function* publishedSince(at: number): IterableIterator<Post> {
  const q = db.prepare(
    "SELECT value FROM docs INDEXED BY post_published WHERE collection='post' AND json_extract(value,'$.at') >= ?",
  )
  for (const row of q.iterate(at)) yield JSON.parse(String(row.value)) as Post
}
export function postsSince(at: number): Post[] {
  return Array.from(publishedSince(at))
}
function statements(table: string) {
  return {
    read: db.prepare('SELECT value FROM ' + table + ' WHERE collection=? AND id=?'),
    write: db.prepare(
      'INSERT INTO ' +
        table +
        '(collection,id,value) VALUES (?,?,?) ON CONFLICT(collection,id) DO UPDATE SET value=excluded.value',
    ),
    delete: db.prepare('DELETE FROM ' + table + ' WHERE collection=? AND id=?'),
  }
}
const market = statements('docs')
const system = statements('system.settings')
const scan = db.prepare('SELECT value FROM docs WHERE collection=?')
export const uid = () => randomBytes(10).toString('hex')
export const hash = (s: string) => createHash('sha256').update(s).digest('hex')
export function get<T>(kind: string, id: string): T | undefined {
  const owner = ownerOf(kind, id)
  if (owner && kind === 'user' && !db.prepare('SELECT 1 FROM system.workspaces WHERE id=?').get(id)) return
  const row = owner
    ? workspaceDb(owner).prepare('SELECT value FROM docs WHERE collection=? AND id=?').get(kind, id)
    : (isSystem(kind, id) ? system : market).read.get(kind, id)
  return row ? JSON.parse(String(row.value)) : undefined
}
export function all<T>(kind: string): T[] {
  if (isPrivate(kind))
    return listWorkspaceIds().flatMap((id) =>
      workspaceDb(id)
        .prepare('SELECT value FROM docs WHERE collection=?')
        .all(kind)
        .map((row) => JSON.parse(String(row.value))),
    )
  if (kind === 'meta')
    return db
      .prepare(
        "SELECT value FROM docs WHERE collection='meta' UNION ALL SELECT value FROM system.settings WHERE collection='meta'",
      )
      .all()
      .map((r) => JSON.parse(String(r.value)))
  return Array.from(
    (isSystem(kind, '')
      ? db.prepare('SELECT value FROM system.settings WHERE collection=?')
      : scan
    ).iterate(kind),
    (x) => JSON.parse(String(x.value)),
  )
}
export function put(kind: string, id: string, data: unknown) {
  const owner = ownerOf(kind, id)
  if (owner)
    spaces
      .writing(owner, kind, id)
      .prepare(
        'INSERT INTO docs(collection,id,value) VALUES(?,?,?) ON CONFLICT(collection,id) DO UPDATE SET value=excluded.value',
      )
      .run(kind, id, JSON.stringify(data))
  else (isSystem(kind, id) ? system : market).write.run(kind, id, JSON.stringify(data))
}
export function remove(kind: string, id: string) {
  const owner = ownerOf(kind, id)
  if (owner)
    spaces.writing(owner, kind, id).prepare('DELETE FROM docs WHERE collection=? AND id=?').run(kind, id)
  else (isSystem(kind, id) ? system : market).delete.run(kind, id)
}
const userFields = [
  'me',
  'alerts',
  'drafts',
  'creator',
  'results',
  'trials',
  'rates',
  'readers',
  'clips',
  'conversations',
  'ideas',
  'media',
  'prefs',
  'watched',
  'videos',
] as const
export type UserData = Pick<Workshop, (typeof userFields)[number]>
function workspaceFields(u: UserData): UserData {
  const fields = Object.fromEntries(
    userFields.filter((key) => key in u).map((key) => [key, u[key]]),
  ) as UserData
  const { code, ...me } = u.me as Profile & { code?: string }
  const { email, daily, weekly, news, ...prefs } = u.prefs as UserData['prefs'] & Record<string, unknown>
  return { ...fields, me, prefs, alerts: u.alerts.filter((item) => !item.id.startsWith('mail-')) }
}
export const user = (id: string) => get<UserData>('user', id)!
export function save(u: UserData) {
  put('user', u.me.id, workspaceFields(u))
}
export function requireThat(test: unknown, msg: string): asserts test {
  if (!test) throw new Error(msg)
}
export function alert(u: UserData, item: Alert) {
  if (!u.alerts.some((a) => a.id === item.id))
    u.alerts = [item, ...u.alerts].sort((a, b) => b.at - a.at).slice(0, 300)
}
export function createProfile(account: string | null, name: string, other: Partial<Profile> = {}) {
  const users = all<UserData>('user')
  const browserOnly = account === null
  if (!browserOnly) requireThat(/^\w{1,15}$/.test(account), '请输入有效的 X 用户名')
  // A browser workspace has no X identity. The hyphen cannot occur in a valid X handle.
  const handle = account ?? 'local-' + uid().slice(0, 8)
  requireThat(!users.some((u) => same(u.me.handle, handle)), '此账号已有本地工作区')
  const id = uid(),
    now = Date.now()
  const me: Profile = {
    handle,
    name: name || handle,
    id,
    ...(browserOnly ? { browserOnly: true } : {}),
    owner: !browserOnly && !users.some((u) => u.me.owner),
    created: now,
    field: other.field || 'AI 与大模型',
    bio: other.bio || '',
    avatar: other.avatar,
  }
  const u: UserData = {
    me,
    drafts: [],
    alerts: [],
    prefs: browserOnly ? { rankRegistration: false } : {},
    watched: [],
    videos: [],
  }
  save(u)
  if (!browserOnly) registerProfile(me)
  return u
}
function registerProfile(me: Profile) {
  if (revision() > 0) recordChanges({ posts: [], people: [] })
  const handle = me.handle
  if (!get('person', handle.toLowerCase()))
    put('person', handle.toLowerCase(), { handle, name: me.name, avatar: me.avatar, history: [] })
}
export function nameWorkspace(id: string, handle: string) {
  const u = user(id)
  requireThat(u?.me.browserOnly && /^\w{1,15}$/.test(handle), '请从当前匿名工作区设置密码')
  const profiles = all<UserData>('user')
  requireThat(!profiles.some((row) => same(row.me.handle, handle)), '此账号已有本地工作区')
  requireThat(
    !u.creator?.publicHandle || same(u.creator.publicHandle, handle),
    '请使用创作者档案中关联的 X 用户名，或先解除关联。',
  )
  u.me.handle = handle
  if (u.me.name === '本机工作区') u.me.name = handle
  delete u.me.browserOnly
  u.me.owner = !profiles.some((row) => row.me.owner)
  if (u.creator) u.creator.publicHandle = ''
  save(u)
  registerProfile(u.me)
  return u
}
export function newSession(id: string) {
  const token = randomBytes(32).toString('hex')
  db.prepare('INSERT INTO system.sessions VALUES (?,?,?)').run(hash(token), id, Date.now())
  return token
}
export function session(token: string, lifetime = DAY * 180) {
  return db
    .prepare('SELECT uid FROM system.sessions WHERE hash=? AND created>?')
    .get(hash(token), Date.now() - lifetime)?.uid as string | undefined
}
export function signOut(token: string) {
  db.prepare('DELETE FROM system.sessions WHERE hash=?').run(hash(token))
}
export function createKey(
  id: string,
  name: string,
  right: import('../shared/interface').KeyRight = 'standard',
) {
  const token = 'xw_local_' + randomBytes(28).toString('hex')
  db.prepare('INSERT INTO system.keys VALUES(?,?,?,?,?,?,NULL)').run(
    hash(token),
    id,
    uid(),
    name,
    token.slice(0, 14),
    Date.now(),
  )
  if (right !== 'standard') put('key-rights', hash(token), right)
  return token
}
export function keyRight(token: string) {
  return get<import('../shared/interface').KeyRight>('key-rights', hash(token)) || 'standard'
}
export function revoke(id: string, key: string) {
  const row = db.prepare('SELECT hash FROM system.keys WHERE uid=? AND id=?').get(id, key)
  if (row) remove('key-rights', String(row.hash))
  db.prepare('DELETE FROM system.keys WHERE uid=? AND id=?').run(id, key)
}
export function byKey(token: string) {
  const key = hash(token),
    row = db.prepare('SELECT uid FROM system.keys WHERE hash=?').get(key)
  if (row) db.prepare('UPDATE system.keys SET last=? WHERE hash=?').run(Date.now(), key)
  return row?.uid as string | undefined
}
export function logCall(id: string, tool: string) {
  const count = db
    .prepare('SELECT count(*) AS n FROM system.calls WHERE uid=? AND at>?')
    .get(id, Date.now() - 60000)
  requireThat(Number(count?.n) < 30, '每分钟最多调用 30 次')
  db.prepare('INSERT INTO system.calls VALUES (?,?,?)').run(id, tool, Date.now())
  db.prepare('DELETE FROM system.calls WHERE at<?').run(Date.now() - 30 * DAY)
}
function addPerson(info: Person) {
  const id = info.handle.toLowerCase(),
    old = get<Person>('person', id)
  const samples = new Map((old?.history || []).map((s) => [s.at, s]))
  for (const s of info.history) {
    requireThat(s.at <= Date.now() + 60_000, '账号快照时间晚于当前时间')
    const previous = samples.get(s.at)
    if (!previous) samples.set(s.at, s)
    else
      samples.set(s.at, {
        ...s,
        followers: s.followers ?? previous.followers,
        following: s.following ?? previous.following,
        posts: s.posts ?? previous.posts,
      })
  }
  const history = [...samples.values()].sort((a, b) => a.at - b.at).slice(-5000)
  put('person', id, {
    ...old,
    ...info,
    history,
    dailyFollowers: { ...old?.dailyFollowers, ...info.dailyFollowers },
    name: info.name === info.handle ? old?.name || info.name : info.name,
  })
}
export function ingest(data: SourcePayload, source: string) {
  return transaction(() => ingestBatch(data, source))
}
export function revision() {
  return get<number>('meta', 'revision') ?? 0
}
type DeltaIds = { posts: string[]; people: string[] }
const deltaRetention = 128
export function changesSince(since: number, version: number) {
  if (since > version || version - since > deltaRetention) return
  const posts = new Set<string>(),
    people = new Set<string>()
  for (let v = since + 1; v <= version; v++) {
    const change = get<DeltaIds>('delta', String(v))
    if (!change) return
    for (const id of change.posts) posts.add(id)
    for (const handle of change.people) people.add(handle)
  }
  return { posts, people }
}
export function recordChanges(changes: DeltaIds) {
  const next = revision() + 1
  put('meta', 'revision', next)
  put('delta', String(next), changes)
  if (next > deltaRetention) remove('delta', String(next - deltaRetention))
}
// A failed lookup is not a new observation. Only invalidate the exact version checked.
export function markUnavailable(versions: Map<string, number>, at: number) {
  const changed: string[] = []
  for (const [id, fetched] of versions) {
    const p = get<Post>('post', id)
    if (!p || p.fetched !== fetched || !['FxEmbed', 'X Search'].includes(p.source) || p.unavailableAt)
      continue
    put('post', id, { ...p, unavailableAt: at })
    changed.push(id)
  }
  if (changed.length) recordChanges({ posts: changed, people: [] })
  return new Set(changed)
}
// The caller groups the batch and its receipt in the same SQLite transaction.
export function ingestBatch(data: SourcePayload, source: string) {
  const now = Date.now()
  let added = 0,
    updates = 0
  const interactionPosts: Post[] = []
  const postIds = new Set<string>(),
    handles = new Set<string>(),
    discoveries = new Set<string>()
  for (const obj of data.posts) {
    const p = normalized(obj, source, now),
      old = get<Post>('post', p.id)
    requireThat(!old || same(p.handle, old.handle), '同一个帖子不能改变作者')
    const current = annotate(mergePost(old, p), old)
    put('post', p.id, current)
    if (current.relation || current.mentions?.length || current.quoted || current.text.includes('@'))
      interactionPosts.push(current)
    wordIndex.update(current, old)
    postIds.add(p.id)
    if (!old && original(p) && p.at >= now - DAY) discoveries.add(p.id)
    old ? updates++ : added++
    const profile = get<Person>('person', p.handle.toLowerCase())
    const update = p.followers != null && !profile?.history.some((s) => Math.abs(s.at - p.fetched) < 60000)
    if (
      !profile ||
      update ||
      (p.avatar && !profile.avatar) ||
      (profile.name === profile.handle && p.name !== p.handle)
    ) {
      handles.add(p.handle.toLowerCase())
      addPerson({
        handle: p.handle,
        name: p.name,
        ...(p.avatar ? { avatar: p.avatar } : {}),
        history: update
          ? [{ at: p.fetched, followers: p.followers!, following: null, posts: null, source }]
          : [],
      })
    }
  }
  for (const row of data.people || []) {
    addPerson(
      person.parse({ ...row, history: row.history.map((s) => ({ ...s, source: s.source ?? source })) }),
    )
    handles.add(row.handle.toLowerCase())
  }
  for (const row of data.signals || [])
    put('signal', row.handle + '-' + row.kind + '-' + row.at, signal.parse(row))
  const stats = { added, updates, people: data.people?.length ?? 0, signals: data.signals?.length ?? 0 }
  requireThat(Object.values(stats).some(Boolean), '没有可导入的数据')
  const users = all<UserData>('user')
  const tracked = [
    ...new Set(users.flatMap((u) => [u.me.handle, ...u.watched]).map((h) => h.toLowerCase())),
  ]
  const rows = postsFor(tracked)
  const newestPost = data.posts.reduce((n, p) => Math.max(n, p.fetched ?? now), 0)
  const newestProfile = (data.people || []).reduce(
    (n, p) => p.history.reduce((last, s) => Math.max(s.at, last), n),
    0,
  )
  const previousAt = get<number>('meta', 'dataAt') || 0
  const observed = Math.min(now, Math.max(newestPost, newestProfile))
  const at = Math.max(previousAt, observed) || now
  const archivalFile = ['数据导入', 'CSV', '本地文件'].includes(source) && now - observed > 90 * 60000
  if (observed > previousAt && !archivalFile) {
    const day = String(Math.floor(observed / DAY) * DAY)
    const edge = get<{ first: number; last: number }>('board-observation', day)
    put('board-observation', day, { first: edge?.first ?? observed, last: observed })
  }
  put('meta', 'dataAt', at)
  for (const u of users) {
    const { me } = u
    const owner = authorOf(u)
    if (owner) {
      const found = interactionPosts
        .filter((p) => !same(p.handle, owner) && p.type !== '转发' && mentionsMe(p, owner))
        .map((p) => p.id)
      if (found.length) {
        const key = me.id + ':' + owner.toLowerCase()
        put(
          'reader-history',
          key,
          Array.from(new Set([...found, ...(get<string[]>('reader-history', key) || [])])).slice(0, 3000),
        )
      }
    }
    for (const draft of u.drafts) {
      const key = draft.url?.split('/').at(-1)
      const receipt = draft.publication
      if (!key || !receipt || !postIds.has(key)) continue
      const p = get<Post>('post', key)
      if (
        p &&
        same(p.handle, receipt.handle) &&
        p.source !== 'X Search' &&
        p.fetched > (receipt.observed?.at || 0)
      )
        receipt.observed = { text: p.text, at: p.fetched, source: p.source }
    }
    const mine = enrich(byAuthor(rows, u.me.handle), at).filter(original)
    for (const p of mine) {
      const a = articleAlert(p, at)
      if (a) alert(u, a)
      // A historical import should not announce an old result as a new change.
      if (at - p.at > 2 * DAY || p.fetched - p.at > 2 * DAY) continue
      const x = multiple(p, p.fetched)
      if (x != null && x >= 2 && p.fetched - p.at < DAY)
        alert(u, {
          id: 'hot-' + p.id,
          title: '帖子起飞',
          at: p.fetched,
          text: '「' + p.text.slice(0, 42) + '」已达到平时的 ' + x.toFixed(1) + ' 倍。',
          href: '/account?tab=posts&post=' + p.id,
        })
      if (x != null && x < 0.5 && p.fetched - p.at >= DAY && p.history.some((s) => s.at < p.at + DAY))
        alert(u, {
          id: 'low-' + p.id,
          title: '低于平时',
          at: p.fetched,
          text: '「' + p.text.slice(0, 40) + '」已定型，浏览低于平时的一半。',
          href: '/account?tab=posts&post=' + p.id,
        })
    }
    for (const handle of u.watched) {
      const posts = rows
        .filter((p) => discoveries.has(p.id) && same(p.handle, handle))
        .sort((a, b) => b.at - a.at)
      if (!posts.length) continue
      const first = posts[0],
        id = 'watch-' + first.id
      alert(u, {
        id,
        title: '观察名单',
        at: now,
        text:
          '@' + handle + ' 新收录 ' + posts.length + ' 条，最新一条是「' + first.text.slice(0, 44) + '」',
        href: '/u/' + handle + '?sort=time&batch=' + id + '#recent-posts',
        postIds: posts.map((p) => p.id),
      })
    }
    save(u)
  }
  recordChanges({ posts: [...postIds], people: [...handles] })
  return stats
}
export function workspace(id: string, providers: Workshop['providers'], origin: string) {
  const u = user(id)
  requireThat(u, '工作区不存在')
  const dataAt = get<number>('meta', 'dataAt') || Date.now()
  return {
    ...workspaceFields(u),
    patternCopies: get<Workshop['patternCopies']>('meta', 'radar-copy') ?? [],
    revision: revision(),
    keys: db
      .prepare(
        "SELECT k.id,k.name,k.prefix,k.at,k.last,json_extract(d.value,'\$') AS [right] FROM system.keys k LEFT JOIN system.settings d ON d.collection='key-rights' AND d.id=k.hash WHERE k.uid=? ORDER BY k.at DESC",
      )
      .all(id) as unknown as KeyInfo[],
    visits: db
      .prepare('SELECT at,tool FROM system.calls WHERE uid=? ORDER BY at DESC LIMIT 2000')
      .all(id) as unknown as Workshop['visits'],
    signals: all<Signal>('signal').sort((a, b) => b.at - a.at),
    providers,
    origin,
    dataAt,
  }
}
export function snapshotFor(id: string, providers: Workshop['providers'], origin: string): Workshop {
  const attrs = workspace(id, providers, origin)
  return {
    ...attrs,
    editions: all<Edition>('edition'),
    people: all<Person>('person'),
    posts: enrich(all<Post>('post'), attrs.dataAt),
  }
}
export function syncFor(
  id: string,
  providers: Workshop['providers'],
  origin: string,
  since: number,
): SyncPacket {
  const version = revision()
  const changes = changesSince(since, version)
  if (!changes) return { mode: 'full', state: snapshotFor(id, providers, origin) }
  const { posts, people } = changes
  return {
    mode: 'delta',
    since,
    state: {
      ...workspace(id, providers, origin),
      posts: [...posts].map((key) => get<Post>('post', key)!),
      people: [...people].map((key) => get<Person>('person', key)!),
    },
  }
}
