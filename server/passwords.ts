import { argon2, randomBytes, timingSafeEqual } from 'node:crypto'
import { db, hash, requireThat } from './store.ts'
import { passwordIssue } from '../shared/password.ts'

type Credentials = {
  salt: Uint8Array | null
  verifier: Uint8Array | null
  codeHash: string | null
  expires: number
  failures: number
  blockedUntil: number
}
const dummySalt = randomBytes(16)
const active = new Set<string>()
const minute = 60000
let windowStart = 0
let attempts = 0

export function credentials(id: string) {
  return db
    .prepare(
      'SELECT salt,verifier,codeHash,expires,failures,blockedUntil FROM system.passwords WHERE uid=?',
    )
    .get(id) as Credentials | undefined
}

export function issueCode(id: string) {
  const code = randomBytes(18).toString('base64url')
  db.prepare(
    `INSERT INTO system.passwords(uid,codeHash,expires) VALUES(?,?,?)
    ON CONFLICT(uid) DO UPDATE SET codeHash=excluded.codeHash,expires=excluded.expires`,
  ).run(id, hash(code), Date.now() + 10 * minute)
  return code
}

export function admits(handle: string) {
  const now = Date.now()
  if (now - windowStart >= minute) {
    windowStart = now
    attempts = 0
  }
  if (attempts >= 60 || active.size >= 3 || active.has(handle)) return false
  attempts++
  active.add(handle)
  return true
}
export function finishAttempt(handle: string) {
  active.delete(handle)
}
function derive(password: string, salt: Uint8Array) {
  return new Promise<Buffer>((resolve, reject) => {
    argon2(
      'argon2id',
      {
        message: password.normalize('NFC'),
        nonce: salt,
        parallelism: 1,
        memory: 65536,
        passes: 3,
        tagLength: 32,
      },
      (error, bytes) => {
        if (error) reject(error)
        else resolve(bytes)
      },
    )
  })
}
export async function makePassword(password: string) {
  const issue = passwordIssue(password)
  requireThat(!issue, issue)
  const salt = randomBytes(16)
  return { salt, verifier: await derive(password, salt) }
}
export function installPassword(id: string, value: Awaited<ReturnType<typeof makePassword>>) {
  db.prepare(
    `INSERT INTO system.passwords(uid,salt,verifier) VALUES(?,?,?)
    ON CONFLICT(uid) DO UPDATE SET salt=excluded.salt,verifier=excluded.verifier,
    codeHash=NULL,expires=0,failures=0,blockedUntil=0`,
  ).run(id, value.salt, value.verifier)
  db.prepare('DELETE FROM system.sessions WHERE uid=?').run(id)
}
export function matchesCode(record: Credentials | undefined, code: string) {
  return (
    !!record?.codeHash &&
    record.expires > Date.now() &&
    timingSafeEqual(Buffer.from(record.codeHash), Buffer.from(hash(code)))
  )
}
export async function verifyPassword(record: Credentials | undefined, password: string) {
  const result = await derive(password, record?.salt ?? dummySalt)
  return !!record?.verifier && timingSafeEqual(result, record.verifier)
}
export function failedAttempt(id: string) {
  const now = Date.now()
  db.prepare(
    `UPDATE system.passwords SET failures=failures+1,
    blockedUntil=CASE WHEN failures>=4 THEN ?+min(900000,30000*(1<<min(5,failures-4))) ELSE 0 END
    WHERE uid=?`,
  ).run(now, id)
}
export function successfulAttempt(id: string) {
  db.prepare('UPDATE system.passwords SET failures=0,blockedUntil=0 WHERE uid=?').run(id)
}
