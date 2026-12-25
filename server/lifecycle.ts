import { existsSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

export const serviceName = 'x-creative-workshop'
export const instance = randomUUID()
export const marker = (dir: string, port: number) => join(dir, 'system', '.service-' + port + '.json')
export function loadMarker(dir: string, port: number): { pid: number; instance: string } | undefined {
  try {
    const current = marker(dir, port)
    const data = JSON.parse(
      readFileSync(existsSync(current) ? current : join(dir, '.service-' + port + '.json'), 'utf8'),
    )
    if (Number.isSafeInteger(data.pid) && data.pid > 1 && typeof data.instance === 'string') return data
  } catch {}
}
export function markRunning(dir: string, port: number) {
  const path = marker(dir, port)
  writeFileSync(path, JSON.stringify({ pid: process.pid, instance }), { mode: 0o600 })
  process.on('exit', () => {
    if (loadMarker(dir, port)?.instance === instance)
      try {
        unlinkSync(path)
      } catch {}
  })
}
