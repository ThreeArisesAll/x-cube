import { DatabaseSync } from 'node:sqlite'
import { existsSync, lstatSync, mkdirSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

export const rootDir = () => resolve(process.env.WORKSHOP_DATA || 'data')
export const marketPath = (root: string) => join(root, 'public', 'market.sqlite')
export const settingsPath = (root: string) => join(root, 'system', 'settings.sqlite')
export function privateDir(path: string) {
  mkdirSync(path, { recursive: true, mode: 0o700 })
  if (!lstatSync(path).isDirectory()) throw Error('数据目录必须是真实目录')
  return path
}
export function validId(id: string) {
  if (!/^[a-f0-9]{20}$/.test(id)) throw Error('无效的本机数据编号')
  return id
}
export const workspaceDir = (root: string, id: string) => join(root, 'users', validId(id))
export const workspacePath = (root: string, id: string) => join(workspaceDir(root, id), 'workspace.sqlite')
export const imagePath = (root: string, owner: string, image: { id: string; type: string }) =>
  join(
    workspaceDir(root, owner),
    'media',
    'images',
    validId(image.id) + (image.type === 'image/png' ? '.png' : '.jpg'),
  )
export function createFolders(root: string, id: string) {
  const dir = privateDir(workspaceDir(root, id))
  for (const name of ['knowledge', 'media', 'documents']) privateDir(join(dir, name))
  return dir
}

export const docsSchema =
  'CREATE TABLE IF NOT EXISTS docs(collection TEXT,id TEXT,value TEXT NOT NULL,PRIMARY KEY(collection,id))'
export const systemSchema = `
CREATE TABLE IF NOT EXISTS system.settings(collection TEXT,id TEXT,value TEXT NOT NULL,PRIMARY KEY(collection,id));
CREATE TABLE IF NOT EXISTS system.workspaces(id TEXT PRIMARY KEY,version TEXT);
CREATE TABLE IF NOT EXISTS system.keys(hash TEXT PRIMARY KEY, uid TEXT, id TEXT UNIQUE, name TEXT, prefix TEXT, at INTEGER, last INTEGER);
CREATE TABLE IF NOT EXISTS system.calls(uid TEXT, tool TEXT, at INTEGER);
CREATE INDEX IF NOT EXISTS system.by_user ON calls(uid,at);
CREATE TABLE IF NOT EXISTS system.sessions(hash TEXT PRIMARY KEY, uid TEXT,created INTEGER);
CREATE INDEX IF NOT EXISTS system.sessions_by_uid ON sessions(uid);
CREATE TABLE IF NOT EXISTS system.passwords(
  uid TEXT PRIMARY KEY, salt BLOB, verifier BLOB, codeHash TEXT, expires INTEGER NOT NULL DEFAULT 0,
  failures INTEGER NOT NULL DEFAULT 0, blockedUntil INTEGER NOT NULL DEFAULT 0
);`
export const workspaceSchema = `${docsSchema};
CREATE TABLE IF NOT EXISTS undo(token TEXT, collection TEXT, id TEXT, oldRow INTEGER, value TEXT, PRIMARY KEY(collection,id));
CREATE TABLE IF NOT EXISTS editors(key TEXT PRIMARY KEY, value TEXT NOT NULL, version INTEGER NOT NULL, updated INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS recoveries(id TEXT PRIMARY KEY, key TEXT NOT NULL, value TEXT NOT NULL, saved INTEGER NOT NULL, reason TEXT NOT NULL);`
export const systemTables = [
  'feed_batches',
  'feed_windows',
  'feed_tails',
  'feed_history',
  'feed_samples',
  'post_checks',
  'check_runs',
  'check_errors',
  'publication_pages',
]
export const marketDocs = new Set([
  'post',
  'person',
  'edition',
  'public-bio',
  'badge',
  'board-observation',
  'delta',
  'feedProof',
  'local-index',
  'post-absence',
  'rank-roster',
  'ranking-head',
  'signal',
  'article-rating',
  'breakdown',
])
const publicMeta = new Set(['dataAt', 'revision', 'radar-copy', 'boardCutoff', 'boardsStarted'])
export function isSystem(kind: string, id: string) {
  return kind === 'meta' ? !publicMeta.has(id) : !marketDocs.has(kind)
}
const privateKinds = new Set(['user', 'collectors', 'inbox', 'publish-events', 'auto-ideas'])
const keyedKinds = new Set([
  'studio-media',
  'reader-history',
  'publish-usage',
  'tool-receipt',
  'video-job',
  'knowledge-entry',
  'knowledge-revision',
])
export function isPrivate(kind: string) {
  return (
    privateKinds.has(kind) ||
    keyedKinds.has(kind) ||
    kind === 'received' ||
    /^(?:replies|reply-checks):/.test(kind)
  )
}
export function ownerOf(kind: string, id: string) {
  if (privateKinds.has(kind)) return validId(id)
  if (keyedKinds.has(kind)) return validId(id.split(':')[0])
  if (kind === 'received') return validId(id.split('-')[0])
  if (/^(?:replies|reply-checks):/.test(kind)) return validId(kind.split(':')[1])
}

export function openMarket(root: string, readOnly = false) {
  const market = marketPath(root)
  const settings = settingsPath(root)
  if (existsSync(join(root, '.migrating'))) throw Error('存储迁移尚未完成，请先运行 npm run migrate')
  if (existsSync(join(root, 'workshop.sqlite'))) throw Error('检测到旧数据，请先运行 npm run migrate')
  if (existsSync(market) !== existsSync(settings)) throw Error('数据目录不完整，拒绝创建空数据库')
  const users = join(root, 'users')
  if (!existsSync(market) && existsSync(users) && readdirSync(users).length)
    throw Error('已有工作区，但公共库和系统库缺失，拒绝覆盖')
  for (const file of [market, settings])
    if (existsSync(file) && (!lstatSync(file).isFile() || !lstatSync(file).size))
      throw Error('数据库文件无效，拒绝覆盖')
  if (!readOnly) {
    privateDir(root)
    for (const dir of ['public', 'users', 'system']) privateDir(join(root, dir))
    privateDir(join(root, 'system', 'logs'))
    privateDir(join(root, 'public', 'snapshots'))
  }
  const db = new DatabaseSync(market, { readOnly, timeout: 5000 })
  db.prepare('ATTACH DATABASE ? AS system').run(settings)
  if (!readOnly) {
    db.exec(`PRAGMA journal_mode=WAL; PRAGMA system.journal_mode=WAL; ${docsSchema}; ${systemSchema}`)
  }
  return db
}

export function workspaceIds(db: DatabaseSync) {
  return db
    .prepare('SELECT id FROM system.workspaces ORDER BY rowid')
    .all()
    .map((r) => String(r.id))
}

export function readAudience(db: DatabaseSync, root: string) {
  const users: string[] = []
  const history: import('../shared/collection.ts').CollectionRun[] = []
  for (const id of workspaceIds(db)) {
    const user = new DatabaseSync(workspacePath(root, id), { readOnly: true, timeout: 5000 })
    try {
      const row = user
        .prepare(
          "SELECT json_extract(value,'$.me.handle') handle FROM docs WHERE collection='user' AND id=? AND json_extract(value,'$.prefs.rankRegistration') IS NOT 0 AND json_extract(value,'$.me.browserOnly') IS NOT 1",
        )
        .get(id)
      if (row) users.push(String(row.handle))
      const book = user
        .prepare(
          "SELECT json_extract(value,'$.recent') recent FROM docs WHERE collection='collectors' AND id=?",
        )
        .get(id)
      if (book?.recent) history.push(...JSON.parse(String(book.recent)))
    } finally {
      user.close()
    }
  }
  return { users, history }
}
