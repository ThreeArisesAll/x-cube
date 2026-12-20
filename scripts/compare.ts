import { indexAt } from '../server/feed/indexed.ts'
import { compareHead, rankMovement } from '../shared/comparison.ts'
import { directoryAt } from '../server/directoryEvidence.ts'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { DAY, type Post } from '../shared/types.ts'
import { typeAt, rankPosts } from '../shared/analytics.ts'
import { buildAudience, type Policy } from '../shared/audience.ts'

const file = process.argv[2]
if (!file) throw Error('用法 npm run compare -- 本地对照文件.json')
const check = z
  .object({
    at: z.iso.datetime({ offset: true }),
    entries: z
      .array(
        z.object({
          id: z.string().regex(/^\d{5,23}$/),
          views: z.number().int().nonnegative(),
          hot: z.boolean().optional(),
          likes: z.number().int().nonnegative().optional(),
        }),
      )
      .min(1)
      .max(100),
  })
  .refine((x) => new Set(x.entries.map((p) => p.id)).size === x.entries.length, '不可重复编号')
const requests = z
  .array(check)
  .min(1)
  .max(10)
  .parse(JSON.parse(readFileSync(file, 'utf8')))
const db = new DatabaseSync(join(process.env.WORKSHOP_DATA || 'data', 'workshop.sqlite'), {
  readOnly: true,
  timeout: 5000,
})
db.exec('BEGIN')
const read = (name: string) =>
  db.prepare("select value from docs where collection='meta' and id=?").get(name)?.value
const end = Number(read('dataAt'))
const setting = read('ranking-policy')
const policy: Policy = setting
  ? JSON.parse(String(setting))
  : { mode: 'expanded', ai: [], general: [], excluded: [] }
const users = db
  .prepare(
    "select json_extract(value,'$.me.handle') h from docs where collection='user' AND json_extract(value,'$.prefs.rankRegistration') IS NOT 0",
  )
  .all()
  .map((r) => String(r.h))
const logs = db
  .prepare("select json_extract(value,'$.recent') r from docs where collection='collectors'")
  .all()
  .flatMap((r) => JSON.parse(String(r.r)))
const byAuthor = db.prepare('select origin from feed_authors where handle=?')
const query = db.prepare(
  "select value from docs indexed by post_published where collection='post' and json_extract(value,'$.at') between ? and ?",
)
function compare({ at, entries }: z.infer<typeof check>) {
  const time = Date.parse(at)
  if (time > end) throw Error('对照时间超出本机观测范围')
  const shown = new Map(entries.map((p) => [p.id, p.views]))
  const day: Post[] = []
  // The archive stores observations, not prior copies of every classifier decision.
  function* history() {
    for (const row of query.iterate(time - 7 * DAY, time)) {
      let p = JSON.parse(String(row.value)) as Post
      if (p.source !== 'FxEmbed' && p.source !== 'X Search') continue
      if (p.fetched > time) {
        const last = p.history.findLast((s) => s.at <= time)
        if (!last) continue
        p = {
          ...p,
          views: last.views,
          likes: last.likes ?? null,
          fetched: last.at,
          history: p.history.filter((s) => s.at <= time),
        }
      }
      p.type = typeAt(p, time)
      if (p.unavailableAt && p.unavailableAt > time) delete p.unavailableAt
      if (p.at >= time - DAY) day.push(p)
      yield p
    }
  }
  const pool = history()
  const group = buildAudience(
    policy,
    pool,
    logs,
    users,
    time,
    directoryAt(db, time),
    undefined,
    indexAt(db, time),
  )
  // A manually specified roster needs no classification pass.
  if (policy.mode !== 'auto') for (const _ of pool) void _
  const broad = rankPosts(group.select(day, 'expanded', true), time)
  const strict = rankPosts(group.select(broad, 'all', true), time)
  const indexed = rankPosts(group.select(broad, 'indexed', true), time)
  const scope = policy.mode === 'auto' ? 'indexed' : 'all'
  const current = scope === 'indexed' ? indexed : strict
  const likes = group.select(broad, 'likes', true)
  const positions = (list: Post[]) => new Map(list.map((p, i) => [p.id, i + 1]))
  const before = positions(broad),
    after = positions(current)
  const describe = (list: Post[]) => {
    return {
      total: list.length,
      covered: list.filter((p) => shown.has(p.id)).length,
      ...compareHead(
        entries,
        list.map((p) => p.id),
      ),
    }
  }
  const substitute = (list: Post[]) =>
    rankPosts(
      list.map((p) => (shown.has(p.id) ? { ...p, views: shown.get(p.id)! } : p)),
      time,
    )
  const detail = (p: Post) => ({
    id: p.id,
    handle: p.handle,
    views: p.views,
    likes: p.likes,
    form: p.form,
    fourHoursEarlier: p.history.findLast((s) => s.at <= time - 4 * 3600000)?.views ?? null,
    lagMinutes: Math.round((time - p.fetched) / 60000),
    origin: byAuthor.get(p.handle)?.origin,
    role: group.role(p.handle),
    hot: group.hot.has(p.id),
    firstHit: group.first.get(p.id),
    unavailable: p.unavailableAt !== undefined,
    directory: group.directory.has(p.handle.toLowerCase()),
    prior: group.member(p.handle, 'likes'),
  })
  const sample = entries.map((e, i) => {
    const position = before.get(e.id)
    const selected = after.get(e.id)
    const local = selected ? current[selected - 1] : position ? broad[position - 1] : undefined
    return {
      reference: i + 1,
      shownViews: e.views,
      original: position ?? null,
      rank: selected ?? null,
      referenceHot: e.hot,
      shownLikes: e.likes,
      rawViews: position ? broad[position - 1].views : null,
      basis: selected ? group.reason(current[selected - 1], scope) : null,
      ...(local ? detail(local) : { id: e.id }),
    }
  })
  const frozen = db
    .prepare(
      "select value from docs where collection='ranking-head' and cast(id as integer)<=? and json_extract(value,'$.at')<=? order by id desc limit 1",
    )
    .get(time, time)
  const record = frozen
    ? (JSON.parse(String(frozen.value)) as import('../shared/coverage.ts').LeaderSnapshot)
    : null
  return {
    at,
    archived: record
      ? {
          asOf: new Date(record.at),
          observed: new Date(record.observed),
          mode: record.mode,
          total: record.total,
          method: record.method,
          movement: rankMovement(
            entries,
            record.top.map((p) => p.id),
          ),
          ...compareHead(
            entries,
            record.top.map((p) => p.id),
          ),
          comparisons:
            record.comparisons &&
            Object.fromEntries(
              Object.entries(record.comparisons).map(([name, ctl]) => [
                name,
                { total: ctl.total, ...compareHead(entries, ctl.ids) },
              ]),
            ),
          sample: entries.map((e) => record.top.find((p) => p.id === e.id) ?? null),
          onlyLocal: record.top
            .slice(0, entries.length)
            .flatMap((p, i) => (shown.has(p.id) ? [] : [{ rank: i + 1, ...p }])),
        }
      : null,
    mode: policy.mode,
    expanded: describe(broad),
    selected: describe(current),
    strict: describe(strict),
    scope,
    indexed: describe(indexed),
    indexedWithShownViews: describe(substitute(indexed)),
    movement: rankMovement(
      entries,
      current.map((p) => p.id),
    ),
    likes: describe(likes),
    expandedWithShownViews: describe(substitute(broad)),
    selectedWithShownViews: describe(substitute(current)),
    sample,
    onlyLocal: current
      .slice(0, entries.length)
      .filter((p) => !shown.has(p.id))
      .map((p) => ({ ...detail(p), rank: after.get(p.id), basis: group.reason(p, scope) })),
  }
}
try {
  console.log(JSON.stringify(requests.map(compare), null, 2))
} finally {
  db.exec('ROLLBACK')
  db.close()
}
