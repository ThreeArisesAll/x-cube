import { lstatSync, readFileSync, writeFileSync, renameSync, unlinkSync, realpathSync } from 'node:fs'
import { isAbsolute, relative, sep } from 'node:path'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
const secret = z.string().trim().min(1)
const grant = z.object({
  client_id: secret,
  client_secret: secret.optional(),
  refresh_token: secret,
  access_token: secret.optional(),
  expires_at: z.number().optional(),
})
const refreshed = z.object({
  access_token: secret,
  refresh_token: secret.optional(),
  expires_in: z.number().int().positive(),
})
// Only the server operator can set this path. No path or token comes from the browser.
function privateGrant(path: string) {
  if (!isAbsolute(path)) throw Error('发布凭据需使用绝对路径')
  const stat = lstatSync(path)
  const location = realpathSync(path)
  if (
    !stat.isFile() ||
    (stat.mode & 0o077) !== 0 ||
    (process.getuid && stat.uid !== process.getuid()) ||
    !relative(realpathSync('.'), location).startsWith('..' + sep)
  )
    throw Error('请将发布凭据保存到项目之外的私有文件')
  const current = grant.parse(JSON.parse(readFileSync(location, 'utf8')))
  return { current, location }
}
export function grantExpiry(path: string) {
  const { current } = privateGrant(path)
  return current.access_token ? current.expires_at : undefined
}
export async function renewableToken(path: string, send: typeof fetch) {
  const { current, location } = privateGrant(path)
  const now = Date.now()
  if (current.access_token && current.expires_at && current.expires_at > now + 120000)
    return current.access_token
  const body = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: current.refresh_token })
  const headers: Record<string, string> = { 'Content-Type': 'application/x-www-form-urlencoded' }
  if (current.client_secret)
    headers.Authorization =
      'Basic ' + Buffer.from(current.client_id + ':' + current.client_secret).toString('base64')
  else body.set('client_id', current.client_id)
  const result = await send('https://api.x.com/2/oauth2/token', {
    method: 'POST',
    headers,
    body,
    signal: AbortSignal.timeout(20000),
    redirect: 'error',
  })
  if (!result.ok) throw Error('续期失败')
  const token = refreshed.parse(await result.json())
  const next = {
    ...current,
    access_token: token.access_token,
    refresh_token: token.refresh_token || current.refresh_token,
    expires_at: now + token.expires_in * 1000,
  }
  // Write out the rotated grant before any post can be sent. Keep the previous file on failure.
  const temp = location + '.' + randomUUID() + '.tmp'
  try {
    writeFileSync(temp, JSON.stringify(next) + '\n', { flag: 'wx', mode: 0o600, flush: true })
    renameSync(temp, location)
  } catch (e) {
    try {
      unlinkSync(temp)
    } catch {}
    throw e
  }
  return next.access_token
}
