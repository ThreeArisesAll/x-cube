import { backup, DatabaseSync } from 'node:sqlite'
import { createHash, randomUUID } from 'node:crypto'
import {
  closeSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import {
  createFolders,
  docsSchema,
  imagePath,
  isSystem,
  marketDocs,
  marketPath,
  ownerOf,
  privateDir,
  settingsPath,
  systemSchema,
  systemTables,
  validId,
  workspaceDir,
  workspacePath,
  workspaceSchema,
} from './storage.ts'
import type { Workshop } from '../shared/types.ts'

const databases = ['public', 'users', 'system']
function verify(db: DatabaseSync, schema = 'main') {
  const rows = db.prepare('PRAGMA ' + schema + '.quick_check').all()
  if (rows.length !== 1 || rows[0].quick_check !== 'ok') throw Error('数据库检查失败 ' + schema)
}
function digest(path: string) {
  const h = createHash('sha256')
  const fd = openSync(path, 'r')
  const buffer = Buffer.alloc(1024 * 1024)
  try {
    for (;;) {
      const size = readSync(fd, buffer)
      if (!size) return h.digest('hex')
      h.update(buffer.subarray(0, size))
    }
  } finally {
    closeSync(fd)
  }
}
function copyVerified(src: string, dst: string): number {
  const stat = lstatSync(src)
  if (stat.isDirectory()) {
    privateDir(dst)
    return readdirSync(src).reduce((n, name) => n + copyVerified(join(src, name), join(dst, name)), 0)
  }
  if (!stat.isFile() || existsSync(dst)) throw Error('迁移遇到非常规文件或目标冲突 ' + src)
  copyFileSync(src, dst)
  if (digest(src) !== digest(dst)) throw Error('文件校验失败 ' + src)
  return 1
}
function moveTable(db: DatabaseSync, name: string) {
  const schema = db
    .prepare(
      'SELECT type,sql FROM main.sqlite_schema WHERE tbl_name=? AND sql IS NOT NULL ORDER BY type DESC',
    )
    .all(name)
  if (!schema.length) return 0
  if (systemTables.includes(name)) {
    for (const row of schema) {
      if (!['table', 'index'].includes(String(row.type))) throw Error('无法迁移表结构 ' + name)
      db.exec(String(row.sql).replace(/^(CREATE (?:TABLE|INDEX) )/i, '$1system.'))
    }
  }
  const count = Number(
    db
      .prepare(
        'INSERT INTO system.' +
          name +
          '(rowid,' +
          db
            .prepare('PRAGMA main.table_info(' + name + ')')
            .all()
            .map((c) => '"' + String(c.name).replaceAll('"', '""') + '"')
            .join(',') +
          ') SELECT rowid,* FROM main.' +
          name,
      )
      .run().changes,
  )
  if (
    db
      .prepare(
        'SELECT rowid,* FROM main.' + name + ' EXCEPT SELECT rowid,* FROM system.' + name + ' LIMIT 1',
      )
      .get()
  )
    throw Error('迁移表数据校验失败 ' + name)
  db.exec('DROP TABLE main.' + name)
  return count
}
function split(stage: string, root: string) {
  const db = new DatabaseSync(marketPath(stage))
  const users = new Map<string, { db: DatabaseSync; profile: Pick<Workshop, 'me' | 'media' | 'videos'> }>()
  let moved = 0,
    images = 0,
    files = 0
  const tables: Record<string, number> = {}
  try {
    db.prepare('ATTACH DATABASE ? AS system').run(settingsPath(stage))
    db.exec('PRAGMA secure_delete=ON;' + docsSchema + ';' + systemSchema)
    db.exec('BEGIN IMMEDIATE')
    for (const name of ['sessions', 'keys', 'calls', ...systemTables]) tables[name] = moveTable(db, name)
    const profiles = db.prepare("SELECT id,value FROM docs WHERE collection='user' ORDER BY rowid").all()
    for (const row of profiles) {
      const id = validId(String(row.id))
      const profile = JSON.parse(String(row.value))
      if (profile.me.id !== id) throw Error('工作区编号不一致')
      createFolders(stage, id)
      const space = new DatabaseSync(workspacePath(stage, id))
      users.set(id, { db: space, profile })
      space.exec(workspaceSchema + 'BEGIN IMMEDIATE')
      db.prepare('INSERT INTO system.workspaces(id) VALUES(?)').run(id)
      const handle = profile.me.browserOnly ? 'local-' + id : profile.me.handle.toLowerCase()
      if (!/^[a-z0-9_-]+$/.test(handle)) throw Error('旧接收目录名称无效')
      const inbox = join(root, 'inbox', handle)
      if (existsSync(inbox))
        files += copyVerified(inbox, join(workspaceDir(stage, id), 'documents', 'inbox'))
      for (const video of profile.videos || []) {
        const src = join(root, 'videos', validId(video.id))
        if (existsSync(src))
          files += copyVerified(src, join(workspaceDir(stage, id), 'media', 'videos', video.id))
        if (video.state === 'done' && !existsSync(join(src, 'video.mp4')))
          throw Error('旧视频缺失，停止切换')
      }
    }
    const records = Number(db.prepare('SELECT count(*) n FROM docs').get()!.n)
    const kinds = db.prepare('SELECT DISTINCT collection FROM docs').all()
    const select = db.prepare('SELECT rowid,id,value FROM docs WHERE collection=? ORDER BY rowid')
    const drop = db.prepare('DELETE FROM docs WHERE rowid=?')
    for (const { collection } of kinds) {
      const kind = String(collection)
      if (marketDocs.has(kind)) continue
      for (const row of select.all(kind)) {
        const raw = String(row.value)
        const key = String(row.id)
        if (kind === 'meta' && !isSystem(kind, key)) continue
        const id = kind === 'video-job' ? validId(JSON.parse(raw).uid) + ':' + key : key
        const owner = ownerOf(kind, id)
        const user = owner && users.get(owner)
        if (owner && !user) throw Error('记录缺少对应工作区 ' + kind)
        if (user && kind === 'studio-media') {
          const image = user.profile.media?.find((item) => key === owner + ':' + item.id)
          if (!image) throw Error('图片缺少元数据')
          const path = imagePath(stage, owner, image)
          privateDir(join(workspaceDir(stage, owner), 'media', 'images'))
          const base64 = JSON.parse(raw)
          writeFileSync(path, Buffer.from(base64, 'base64'), { flag: 'wx', mode: 0o600 })
          if (readFileSync(path).toString('base64') !== base64) throw Error('图片校验失败')
          images++
        } else {
          const dest = user ? user.db : db
          const table = user ? 'docs' : 'system.settings'
          dest.prepare('INSERT INTO ' + table + '(collection,id,value) VALUES(?,?,?)').run(kind, id, raw)
          if (
            dest.prepare('SELECT value FROM ' + table + ' WHERE collection=? AND id=?').get(kind, id)
              ?.value !== raw
          )
            throw Error('工作区或设置校验失败 ' + kind)
        }
        drop.run(row.rowid)
        moved++
      }
    }
    for (const [id, item] of users) {
      for (const image of item.profile.media || [])
        if (!existsSync(imagePath(stage, id, image))) throw Error('旧图片缺失，停止切换')
      item.db.exec('COMMIT')
      verify(item.db)
    }
    db.exec('COMMIT')
    db.exec('VACUUM main')
    verify(db)
    verify(db, 'system')
    db.prepare('ATTACH DATABASE ? AS previous').run(join(root, 'workshop.sqlite'))
    const total = Number(db.prepare('SELECT count(*) n FROM main.docs').get()!.n)
    if (
      total + moved !== records ||
      db
        .prepare(
          `SELECT 1 FROM main.docs d LEFT JOIN previous.docs p ON d.rowid=p.rowid
      WHERE p.id IS NOT d.id OR p.collection IS NOT d.collection OR p.value IS NOT d.value LIMIT 1`,
        )
        .get()
    )
      throw Error('公共记录或检索行号校验失败')
    return { records, market: total, moved, workspaces: users.size, images, files, tables }
  } finally {
    for (const item of users.values()) item.db.close()
    db.close()
  }
}

function install(root: string, stage: string) {
  const plan = JSON.parse(readFileSync(join(stage, 'ready.json'), 'utf8'))
  const archive = privateDir(join(root, 'backups', validId(plan.archive)))
  for (const name of databases) {
    const src = join(stage, name)
    const dst = join(root, name)
    if (existsSync(src) && !existsSync(dst)) renameSync(src, dst)
    else if (existsSync(src) || !existsSync(dst)) throw Error('存在不完整的迁移目录，请检查 ' + dst)
  }
  for (const name of [
    'workshop.sqlite',
    'workshop.sqlite-wal',
    'workshop.sqlite-shm',
    'videos',
    'inbox',
    'service.log',
  ]) {
    const src = join(root, name)
    if (existsSync(src)) renameSync(src, join(archive, name))
  }
  for (const name of plan.snapshots) {
    if (!/^[^/]+\.(zip|json)$/.test(name)) throw Error('归档文件名无效')
    const src = join(root, name)
    if (existsSync(src)) renameSync(src, join(root, 'public', 'snapshots', name))
  }
  for (const name of plan.reports) {
    if (!/^[^/]+\.(?:zip|jpg|md)$/.test(name)) throw Error('核验文件名无效')
    const src = join(root, name)
    if (existsSync(src)) renameSync(src, join(root, 'system', 'reports', name))
  }
  writeFileSync(join(archive, 'migration.json'), JSON.stringify(plan, null, 2), { mode: 0o600 })
  renameSync(stage, join(archive, 'completed'))
  return { archive, ...plan.counts }
}

export async function prepareStorage(root: string) {
  const src = join(root, 'workshop.sqlite')
  const stage = join(root, '.migrating')
  if (!existsSync(src) && !existsSync(stage)) return
  for (const filename of readdirSync(root).filter((n) => /^\.service-\d+\.json$/.test(n))) {
    const pid = JSON.parse(readFileSync(join(root, filename), 'utf8')).pid
    try {
      process.kill(pid, 0)
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ESRCH') continue
      throw e
    }
    throw Error('请先停止旧工作区服务再迁移')
  }
  if (existsSync(stage)) {
    const pid = Number(readFileSync(join(stage, 'pid'), 'utf8'))
    try {
      process.kill(pid, 0)
      throw Error('迁移正在进行')
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ESRCH') throw e
    }
    if (existsSync(join(stage, 'ready.json'))) return install(root, stage)
    renameSync(stage, join(root, '.incomplete-' + randomUUID()))
  }
  if (databases.some((name) => existsSync(join(root, name)))) throw Error('新旧数据并存，拒绝覆盖')
  mkdirSync(stage, { mode: 0o700 })
  writeFileSync(join(stage, 'pid'), String(process.pid))
  try {
    for (const name of databases) privateDir(join(stage, name))
    privateDir(join(stage, 'system', 'logs'))
    privateDir(join(stage, 'system', 'reports'))
    privateDir(join(stage, 'public', 'snapshots'))
    if (existsSync(join(root, 'service.log')))
      copyVerified(join(root, 'service.log'), join(stage, 'system', 'logs', 'service.log'))
    const source = new DatabaseSync(src, { readOnly: true, timeout: 5000 })
    try {
      const version = source.prepare('PRAGMA data_version')
      const revision = version.get()!.data_version
      source.exec('BEGIN')
      source.prepare('SELECT 1 FROM docs LIMIT 1').get()
      await backup(source, marketPath(stage), { rate: 4096 })
      source.exec('COMMIT')
      const counts = split(stage, root)
      if (version.get()!.data_version !== revision) throw Error('旧数据库发生变动，取消迁移')
      const names = readdirSync(root, { withFileTypes: true })
        .filter((f) => f.isFile())
        .map((f) => f.name)
      const snapshots = names.filter((n) =>
        /^(公开榜单|扩展榜单|严格对照)-24小时-.*\.zip$|^公开帖子快照-.*\.json$/.test(n),
      )
      const reports = names.filter((n) =>
        /^(排名核验-|第.+轮榜单离线核验-|本地检索实验-24小时-).*\.zip$|^(推文榜-|日榜-|入榜诊断-|本地增强榜-|增强榜单帖诊断|本地检索实验-).*\.jpg$|^补充检索恢复核验\.md$/.test(
          n,
        ),
      )
      const archive = randomUUID().replaceAll('-', '').slice(0, 20)
      writeFileSync(join(stage, 'plan.json'), JSON.stringify({ archive, counts, snapshots, reports }), {
        mode: 0o600,
        flush: true,
      })
      renameSync(join(stage, 'plan.json'), join(stage, 'ready.json'))
    } finally {
      source.close()
    }
  } catch (error) {
    if (!existsSync(join(stage, 'ready.json'))) rmSync(stage, { recursive: true, force: true })
    throw error
  }
  return install(root, stage)
}
