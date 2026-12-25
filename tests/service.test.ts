import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { loadMarker } from '../server/lifecycle.ts'

test('启动脚本退出后服务继续运行，重复启动不增加进程，其他目录不能停止它', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'xw-launch-'))
  const probe = createServer()
  probe.listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const port = (probe.address() as { port: number }).port
  probe.close()
  await once(probe, 'close')
  const run = (command: string, folder = dir) =>
    execFileSync(process.execPath, ['scripts/service.ts', command], {
      encoding: 'utf8',
      stdio: 'pipe',
      env: { ...process.env, WORKSHOP_DATA: folder, PORT: String(port) },
    })
  try {
    assert.match(run('start'), /已启动/)
    const mark = loadMarker(dir, port)!
    assert.ok(mark?.pid)
    assert.match(run('start'), /已在运行/)
    assert.equal(loadMarker(dir, port)?.pid, mark.pid)
    assert.throws(() => run('stop', join(dir, 'another')), /另一个工作区/)
    assert.equal((await fetch('http://127.0.0.1:' + port + '/api/health')).status, 200)
    assert.match(run('status'), /运行中/)
    assert.match(run('stop'), /已停止/)
    assert.equal(loadMarker(dir, port), undefined)
    assert.match(run('start'), /已启动/)
    assert.notEqual(loadMarker(dir, port)?.instance, mark.instance)
  } finally {
    if (loadMarker(dir, port)) run('stop')
    rmSync(dir, { recursive: true, force: true })
  }
})

test('工作区准备数据超过两秒时，状态命令等待健康结果，不会误报未启动', async () => {
  const { createServer } = await import('node:http')
  const { writeFileSync, mkdirSync } = await import('node:fs')
  const { execFile } = await import('node:child_process')
  const { promisify } = await import('node:util')
  const { marker, serviceName } = await import('../server/lifecycle.ts')
  const instance = 'slow-initial-load'
  const dir = mkdtempSync(join(tmpdir(), 'xw-slow-check-'))
  const server = createServer((req, res) => {
    assert.equal(req.url, '/api/health')
    setTimeout(() => res.end(JSON.stringify({ service: serviceName, instance, status: 'ok' })), 2100)
  })
  try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const port = (server.address() as { port: number }).port
    mkdirSync(join(dir, 'system'))
    writeFileSync(marker(dir, port), JSON.stringify({ pid: process.pid, instance }))
    const r = await promisify(execFile)(process.execPath, ['scripts/service.ts', 'status'], {
      env: { ...process.env, WORKSHOP_DATA: dir, PORT: String(port) },
    })
    assert.match(r.stdout, /运行中/)
  } finally {
    server.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
