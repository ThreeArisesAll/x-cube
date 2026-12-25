import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import {
  existsSync,
  copyFileSync,
  cpSync,
  renameSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { prepareStorage } from '../server/migration.ts'
import {
  docsSchema,
  marketPath,
  openMarket,
  readAudience,
  settingsPath,
  workspacePath,
  workspaceDir,
} from '../server/storage.ts'
import { workspaceStore } from '../server/workspaces.ts'

const ids = ['a'.repeat(20), 'b'.repeat(20)]
const imageId = 'c'.repeat(20)
const videoId = 'd'.repeat(20)
const image = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)
const profile = (id: string) => ({
  me: { id, handle: id === ids[0] ? 'Alice' : 'local-' + id, browserOnly: id !== ids[0] },
  prefs: { notifications: true },
  alerts: [],
  watched: ['other'],
  drafts: [{ text: id + ' draft' }],
  media: id === ids[0] ? [{ id: imageId, type: 'image/png' }] : [],
  videos: id === ids[0] ? [{ id: videoId, state: 'done' }] : [],
})
function seed(root: string) {
  const legacy = new DatabaseSync(join(root, 'workshop.sqlite'))
  legacy.exec(`PRAGMA journal_mode=WAL; ${docsSchema};
  CREATE TABLE keys(hash TEXT PRIMARY KEY, uid TEXT, id TEXT UNIQUE, name TEXT, prefix TEXT, at INTEGER, last INTEGER);
  CREATE TABLE calls(uid TEXT,tool TEXT,at INTEGER);
  CREATE TABLE sessions(hash TEXT PRIMARY KEY,uid TEXT,created INTEGER);
  CREATE TABLE post_checks(id TEXT PRIMARY KEY,due INTEGER);
  CREATE INDEX check_time ON post_checks(due);
  INSERT INTO post_checks VALUES ('90100',777);
  INSERT INTO docs(rowid,collection,id,value) VALUES(48,'post','90100','{"text":"公开帖子"}');`)
  const put = (kind: string, key: string, data: unknown) =>
    legacy.prepare('INSERT INTO docs VALUES(?,?,?)').run(kind, key, JSON.stringify(data))
  for (const id of ids) {
    put('user', id, profile(id))
    put('collectors', id, { recent: [{ id }] })
    put('reader-history', id + ':owner', ['90100'])
    put('replies:' + id + ':owner', '90100', { note: id })
    put('tool-receipt', id + ':req', { value: id })
    put('publish-usage', id + ':today', { count: 4 })
    put('received', id + '-hash', { time: 4 })
    legacy.prepare('INSERT INTO sessions VALUES (?,?,?)').run(id, id, 123)
  }
  legacy.prepare("INSERT INTO keys VALUES ('hashed',?,'kid','test','prefix',100,NULL)").run(ids[0])
  legacy.prepare("INSERT INTO calls VALUES (?,'test',100)").run(ids[1])
  put('key-rights', 'hashed', 'write')
  put('meta', 'dataAt', 1010)
  put('meta', 'ranking-policy', { mode: 'auto' })
  put('video-job', videoId, { id: videoId, uid: ids[0] })
  put('studio-media', ids[0] + ':' + imageId, image.toString('base64'))
  for (const name of ['videos/' + videoId, 'inbox/alice', 'inbox/local-' + ids[1]])
    mkdirSync(join(root, name), { recursive: true })
  writeFileSync(join(root, 'videos', videoId, 'video.mp4'), 'video bytes')
  writeFileSync(join(root, 'inbox/alice/one.csv'), 'inbox')
  writeFileSync(join(root, 'inbox/local-' + ids[1], 'two.json'), '{}')
  writeFileSync(join(root, 'service.log'), 'old log')
  writeFileSync(join(root, '公开榜单-24小时-example.zip'), 'archived')
  return legacy
}
function temporary(t: import('node:test').TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'xw-storage-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return root
}
test('从带 WAL 的旧库迁移到三个区域，保留行号、身份、媒体、接收文件及工作区隔离，可重复执行', async (t) => {
  const root = temporary(t)
  const working = temporary(t)
  const old = seed(working)
  for (const name of ['videos', 'inbox', 'service.log', '公开榜单-24小时-example.zip']) {
    cpSync(join(working, name), join(root, name), { recursive: true })
  }
  for (const name of ['workshop.sqlite', 'workshop.sqlite-wal'])
    copyFileSync(join(working, name), join(root, name))
  old.close()
  const report = await prepareStorage(root)
  assert(report)
  assert.equal(report.workspaces, 2)
  assert.equal(report.images, 1)
  assert.equal(report.files, 3)
  assert(existsSync(join(report.archive, 'workshop.sqlite')))
  assert.equal(await prepareStorage(root), undefined)
  const market = openMarket(root, true)
  assert.equal(market.prepare('SELECT count(*) n FROM docs').get()?.n, 2)
  assert.equal(market.prepare("SELECT rowid FROM docs WHERE collection='post'").get()?.rowid, 48)
  assert.equal(
    market
      .prepare(
        "SELECT count(*) n FROM main.sqlite_schema WHERE name IN ('calls','keys','sessions','post_checks')",
      )
      .get()?.n,
    0,
  )
  assert.equal(market.prepare('SELECT count(*) n FROM system.sessions').get()?.n, 2)
  assert.equal(market.prepare('SELECT uid FROM system.keys').get()?.uid, ids[0])
  assert.equal(market.prepare('SELECT uid FROM system.calls').get()?.uid, ids[1])
  assert.equal(market.prepare('SELECT due FROM system.post_checks').get()?.due, 777)
  assert.equal(market.prepare('SELECT count(*) n FROM system.settings').get()?.n, 2)
  assert.deepEqual(readAudience(market, root), { users: ['Alice'], history: ids.map((id) => ({ id })) })
  market.close()
  for (const id of ids) {
    const db = new DatabaseSync(workspacePath(root, id), { readOnly: true })
    assert.deepEqual(
      JSON.parse(String(db.prepare("SELECT value FROM docs WHERE collection='user'").get()?.value)),
      profile(id),
    )
    assert.equal(
      db.prepare('SELECT count(*) n FROM docs WHERE id=?').get(id === ids[0] ? ids[1] : ids[0])?.n,
      0,
    )
    assert.equal(
      db.prepare("SELECT count(*) n FROM docs WHERE collection='video-job'").get()?.n,
      id === ids[0] ? 1 : 0,
    )
    assert.equal(
      db
        .prepare(
          "SELECT count(*) n FROM docs WHERE collection IN ('reader-history','collectors','tool-receipt','publish-usage','received')",
        )
        .get()?.n,
      5,
    )
    db.close()
  }
  const dir = workspaceDir(root, ids[0])
  assert.deepEqual(readFileSync(join(dir, 'media/images', imageId + '.png')), image)
  assert.equal(readFileSync(join(dir, 'media/videos', videoId, 'video.mp4'), 'utf8'), 'video bytes')
  assert.equal(readFileSync(join(dir, 'documents/inbox/one.csv'), 'utf8'), 'inbox')
  assert.equal(readFileSync(join(workspaceDir(root, ids[1]), 'documents/inbox/two.json'), 'utf8'), '{}')
  assert.equal(readFileSync(join(root, 'public/snapshots/公开榜单-24小时-example.zip'), 'utf8'), 'archived')
  assert.equal(readFileSync(join(root, 'system/logs/service.log'), 'utf8'), 'old log')
})
test('旧媒体缺失时不切换不建空库，修复后再迁移，缺少任一数据库时拒绝重建', async (t) => {
  const root = temporary(t)
  seed(root).close()
  const file = join(root, 'videos', videoId, 'video.mp4')
  rmSync(file)
  await assert.rejects(prepareStorage(root), /旧视频缺失/)
  assert(existsSync(join(root, 'workshop.sqlite')))
  assert(!existsSync(marketPath(root)))
  assert(!existsSync(settingsPath(root)))
  writeFileSync(file, 'video bytes')
  await prepareStorage(root)
  rmSync(settingsPath(root))
  assert.throws(() => openMarket(root), /不完整/)
  assert.throws(() => workspaceDir(root, '../other'), /无效/)
})
test('跨过 SQLite 附加库上限的多工作区操作支持提交、回滚和中断恢复', (t) => {
  const root = temporary(t)
  const db = openMarket(root)
  const store = workspaceStore(db, root)
  const members = Array.from({ length: 14 }, (_, i) => i.toString(16).padStart(20, '0'))
  for (const id of members)
    store
      .open(id, true)
      .prepare("INSERT INTO docs VALUES('user',?,?)")
      .run(id, JSON.stringify(profile(id)))
  const update = (value: string) => {
    for (const id of members)
      store.writing(id, 'user', id).prepare("UPDATE docs SET value=? WHERE collection='user'").run(value)
  }
  store.transaction(() => update('first'))
  assert.throws(
    () =>
      store.transaction(() => {
        db.exec(
          "INSERT INTO docs VALUES('post','new','{}'); INSERT INTO system.settings VALUES('meta','test','1')",
        )
        update('bad')
        throw Error('撤销')
      }),
    /撤销/,
  )
  assert.equal(db.prepare('SELECT count(*) n FROM docs').get()?.n, 0)
  assert.equal(db.prepare('SELECT count(*) n FROM system.settings').get()?.n, 0)
  for (const id of members)
    assert.equal(store.open(id).prepare('SELECT value FROM docs').get()?.value, 'first')
  const space = store.open(members[0])
  space.exec(
    "DELETE FROM undo; INSERT INTO undo SELECT 'unfinished',collection,id,rowid,value FROM docs; UPDATE docs SET value='interrupted'",
  )
  store.close()
  assert.equal(store.open(members[0]).prepare('SELECT value FROM docs').get()?.value, 'first')
  store.close()
  db.close()
})

test('拒绝在服务运行时迁移，不完整的暂存版本不会覆盖原库', async (t) => {
  const root = temporary(t)
  seed(root).close()
  const marker = join(root, '.service-4173.json')
  writeFileSync(marker, JSON.stringify({ pid: process.pid }))
  await assert.rejects(prepareStorage(root), /停止旧工作区/)
  rmSync(marker)
  mkdirSync(join(root, '.migrating'))
  writeFileSync(join(root, '.migrating', 'pid'), '2147483646')
  assert((await prepareStorage(root))?.workspaces === 2)
  assert(existsSync(settingsPath(root)) && existsSync(marketPath(root)))
})
test('切换时意外中断可从已核对的目录继续，重复运行不清空新数据', async (t) => {
  const root = temporary(t)
  seed(root).close()
  const report = await prepareStorage(root)
  assert(report)
  const stage = join(root, '.migrating')
  renameSync(join(report.archive, 'completed'), stage)
  writeFileSync(join(stage, 'pid'), '2147483646')
  renameSync(join(root, 'system'), join(stage, 'system'))
  const old = join(report.archive, 'workshop.sqlite')
  renameSync(old, join(root, 'workshop.sqlite'))
  assert.throws(() => openMarket(root), /迁移/)
  assert.equal((await prepareStorage(root))?.archive, report.archive)
  assert.equal(await prepareStorage(root), undefined)
  assert(existsSync(old))
  const db = openMarket(root, true)
  assert.equal(readAudience(db, root).users[0], 'Alice')
  db.close()
})
test('损坏的旧库被保留，不会产生可被误当成正式数据的空库', async (t) => {
  const root = temporary(t)
  const path = join(root, 'workshop.sqlite')
  writeFileSync(path, 'incomplete database')
  await assert.rejects(prepareStorage(root))
  assert.equal(readFileSync(path, 'utf8'), 'incomplete database')
  assert.equal(existsSync(marketPath(root)), false)
  assert.equal(existsSync(settingsPath(root)), false)
})
