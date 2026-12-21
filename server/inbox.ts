import { watch, type FSWatcher } from 'chokidar'
import { basename, dirname, join } from 'node:path'
import { lstatSync, mkdirSync, constants, openSync, closeSync, fstatSync, readFileSync } from 'node:fs'
import { get, put, all, dataDir, ingestBatch, hash, user, transaction, requireThat } from './store.ts'
import type { UserData } from './store.ts'
import type { InboxReceipt, Inbox } from '../shared/collection.ts'
import { parseInput } from './ingest.ts'

const watchers = new Map<string, FSWatcher>()
const parent = join(dataDir, 'inbox')
function directory(id: string) {
  const me = user(id)?.me
  if (me?.browserOnly && /^[a-f0-9]{20}$/.test(id)) return join(parent, 'local-' + id)
  const handle = me?.handle
  requireThat(handle && /^\w{1,15}$/.test(handle), '工作区账号无效')
  return join(parent, handle.toLowerCase())
}
type State = Omit<Inbox, 'location'>
const state = (id: string) => get<State>('inbox', id) ?? { enabled: false, recent: [] }
export function inboxFor(id: string): Inbox {
  return { ...state(id), location: directory(id) }
}
function note(id: string, entry: InboxReceipt) {
  const current = state(id)
  current.recent = [entry, ...current.recent].slice(0, 20)
  put('inbox', id, current)
}
function checkDir(path: string) {
  const d = lstatSync(path)
  requireThat(!d.isSymbolicLink() && d.isDirectory(), '接收目录必须是项目内的真实目录')
}
function receive(id: string, root: string, file: string) {
  const name = basename(file)
  if (dirname(file) !== root || !/^[^.].*\.(csv|json)$/i.test(name) || !state(id).enabled) return
  const time = Date.now()
  let digest = ''
  try {
    checkDir(parent)
    checkDir(root)
    const entry = lstatSync(file)
    if (!entry.isFile() || entry.isSymbolicLink()) return
    const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW)
    let content: string, observed: number
    try {
      const stats = fstatSync(fd)
      requireThat(
        stats.isFile() && stats.nlink === 1 && stats.size > 0 && stats.size <= 22_000_000,
        '文件必须是 1–22,000,000 字节的普通文件',
      )
      content = readFileSync(fd, 'utf8')
      const end = fstatSync(fd)
      requireThat(stats.mtimeMs === end.mtimeMs && stats.size === end.size, '文件仍在写入，请完成后再放入')
      observed = Math.min(time, Math.floor(stats.mtimeMs))
    } finally {
      closeSync(fd)
    }
    digest = id + '-' + hash(content)
    if (get('received', digest)) return
    const payload = parseInput(content, user(id).me.handle, observed)
    requireThat(!payload.signals?.length, '请在页面人工核查事件，接收目录只导入帖子和账号快照')
    for (const p of payload.posts) p.fetched ??= observed
    transaction(() => {
      if (get('received', digest) || !state(id).enabled) return
      const result = ingestBatch(payload, '本地文件')
      put('received', digest, { time })
      note(id, {
        name,
        time,
        success: true,
        detail:
          '新增 ' + result.added + ' 条，更新 ' + result.updates + ' 条，账号资料 ' + result.people + ' 份',
      })
    })
  } catch (e) {
    const msg = (e as Error).message || ''
    const detail =
      e instanceof SyntaxError
        ? 'JSON 解析失败，请检查文件是否已完整写入。'
        : msg.length > 180
          ? '格式校验失败，请检查日期、原帖链接、账号或数字。'
          : msg
    const last = state(id).recent[0]
    if (!last || last.name !== name || last.detail !== detail)
      note(id, { name, time, success: false, detail })
  }
}
export function setInbox(id: string, enabled: boolean) {
  const old = watchers.get(id)
  if (old) {
    void old.close()
    watchers.delete(id)
  }
  const current = state(id)
  const folder = directory(id)
  if (enabled) {
    mkdirSync(parent, { recursive: true, mode: 0o700 })
    checkDir(parent)
    mkdirSync(folder, { recursive: true, mode: 0o700 })
    checkDir(folder)
  }
  put('inbox', id, { ...current, enabled, error: undefined })
  if (!enabled) return
  const watcher = watch(folder, {
    // Same-size rewrites immediately after a restart can be coalesced by native file events.
    backend: 'polling',
    pollingInterval: 500,
    depth: 0,
    followSymlinks: false,
    awaitWriteFinish: { stabilityThreshold: 1400, pollInterval: 250 },
  })
  watchers.set(id, watcher)
  function onChange(file: string) {
    if (watchers.get(id) === watcher) receive(id, folder, file)
  }
  watcher.on('add', onChange).on('change', onChange)
  watcher.on('error', () => {
    if (watchers.get(id) !== watcher) return
    setInbox(id, false)
    put('inbox', id, { ...state(id), error: '读取目录失败，请检查目录和本机权限后重新开启。' })
  })
}
export function startInboxes() {
  for (const { me } of all<UserData>('user')) {
    if (!state(me.id).enabled) continue
    try {
      setInbox(me.id, true)
    } catch {
      put('inbox', me.id, { ...state(me.id), enabled: false, error: '接收目录不可用，请检查后重新开启。' })
    }
  }
}

export function closeInboxes() {
  for (const watcher of watchers.values()) void watcher.close()
  watchers.clear()
}
