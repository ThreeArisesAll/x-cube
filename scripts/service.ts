import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { closeSync, mkdirSync, openSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { prepareStorage } from '../server/migration.ts'
import { loadMarker, serviceName } from '../server/lifecycle.ts'

const port = Number(process.env.PORT || 4173),
  dir = resolve(process.env.WORKSHOP_DATA || 'data')
const base = 'http://127.0.0.1:' + port
async function check() {
  let response: Response
  try {
    response = await fetch(base + '/api/health', { signal: AbortSignal.timeout(8000), redirect: 'error' })
  } catch (err) {
    if (err instanceof Error && err.name === 'TimeoutError')
      throw Error('服务响应超时，无法确认运行状态。请稍后重试。')
    return
  }
  const data = await response.json().catch(() => null)
  if (!response.ok || data?.service !== serviceName) throw Error('这个端口已用于其他服务，没有更改它。')
  const local = loadMarker(dir, port)
  if (!local || local.instance !== data.instance)
    throw Error('此端口正在运行另一个工作区。请使用对应目录的启动或停止入口。')
  return local
}
async function main() {
  const action = process.argv[2],
    running = await check()
  if (action === 'stop') {
    if (!running) {
      console.log('本工作区当前没有监听端口。')
      return
    }
    // Signal the local process recorded in this data directory, never a PID supplied over HTTP.
    process.kill(running.pid, 'SIGTERM')
    for (let i = 0; i < 20 && loadMarker(dir, port)?.instance === running.instance; i++) await delay(100)
    console.log(
      loadMarker(dir, port)?.instance === running.instance
        ? '已停止领取新任务，当前任务完成后退出。'
        : '本机服务已停止。',
    )
    return
  }
  if (action === 'status') {
    console.log(running ? '运行中 ' + base + '/zh-CN/studio' : '未启动')
    return
  }
  if (action !== 'start') throw Error('请指定 start、stop 或 status。')
  if (!running) {
    const old = loadMarker(dir, port)
    if (old) {
      let active = false
      try {
        process.kill(old.pid, 0)
        active = true
      } catch {}
      if (active) throw Error('上一个进程仍在运行或正在完成任务，请稍后再次启动。')
    }
    await prepareStorage(dir)
    const logs = join(dir, 'system', 'logs')
    mkdirSync(logs, { recursive: true, mode: 0o700 })
    const log = join(logs, 'service.log')
    const fd = openSync(log, 'a', 0o600)
    const child = spawn(process.execPath, ['server/main.ts'], { stdio: ['ignore', fd, fd], detached: true })
    closeSync(fd)
    child.unref()
    for (let i = 0; i < 60; i++) {
      if (await check()) {
        console.log('本机服务已启动 ' + base + '/zh-CN/studio')
        return
      }
      if (child.exitCode != null) break
      await delay(180)
    }
    throw Error('启动未完成，请查看 ' + log)
  }
  console.log('本机服务已在运行 ' + base + '/zh-CN/studio')
}
main().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
