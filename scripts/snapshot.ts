import { indexAt } from '../server/feed/indexed.ts'
import { directoryAt } from '../server/directoryEvidence.ts'
import { buildAudience, type Policy } from '../shared/audience.ts'
import { DatabaseSync } from 'node:sqlite'
import { strict as assert } from 'node:assert'
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { DAY, HOUR, dateKey, metrics, same } from '../shared/types.ts'
import type { Person, Post } from '../shared/types.ts'
import { rankPosts, measuredSurge } from '../shared/analytics.ts'
import { archiveData, readArchive } from '../shared/archive.ts'
import { parseInput, parseLink, snowflake } from '../server/ingest.ts'

// Only public posts. A single read transaction gives all validation passes the same cutoff.
const root = resolve(process.env.WORKSHOP_DATA || 'data')
const src = new DatabaseSync(join(root, 'workshop.sqlite'), { readOnly: true })
src.exec('BEGIN')
const at = Number(
  src.prepare("SELECT value FROM docs WHERE collection='meta' AND id='dataAt'").get()?.value,
)
assert.ok(Number.isFinite(at), '没有可用的采集时间')
const all = src
  .prepare("SELECT value FROM docs WHERE collection='post' AND json_extract(value,'$.at') BETWEEN ? AND ?")
  .all(at - DAY, at)
const switches = process.argv.slice(2)
assert(
  switches.length <= 1 && switches.every((v) => v === '--expanded' || v === '--strict'),
  '只允许 --expanded 或 --strict',
)
const config = src.prepare("SELECT value FROM docs WHERE collection='meta' AND id='ranking-policy'").get()
const policy: Policy = config
  ? JSON.parse(String(config.value))
  : { mode: 'expanded', ai: [], general: [], excluded: [] }
const scope =
  switches[0] === '--expanded'
    ? 'expanded'
    : switches[0] === '--strict' || policy.mode !== 'auto'
      ? 'all'
      : 'indexed'
const pool = all.map((row) => JSON.parse(String(row.value)) as Post)
function* week() {
  yield* pool
  const prior = src.prepare(
    "SELECT value FROM docs WHERE collection='post' AND json_extract(value,'$.at')>=? AND json_extract(value,'$.at')<?",
  )
  for (const row of prior.iterate(at - 7 * DAY, at - DAY)) yield JSON.parse(String(row.value)) as Post
}
const history = src
  .prepare("SELECT json_extract(value,'$.recent') r FROM docs WHERE collection='collectors'")
  .all()
  .flatMap((r) => JSON.parse(String(r.r)))
const users = src
  .prepare(
    "SELECT json_extract(value,'$.me.handle') name FROM docs WHERE collection='user' AND json_extract(value,'$.prefs.rankRegistration') IS NOT 0",
  )
  .all()
  .map((p) => String(p.name))
const group = buildAudience(
  policy,
  scope === 'expanded' ? [] : week(),
  history,
  users,
  at,
  directoryAt(src, at),
  undefined,
  indexAt(src, at),
)
const rows = rankPosts(group.select(pool, scope, true), at)
const trusted = (source?: string) => source === 'FxEmbed' || source === 'X Search'
const items = rows.filter((p) => trusted(p.source))
assert.ok(items.length, '没有符合当前 24 小时榜的公开来源帖子')
assert.equal(items.length, new Set(items.map((p) => p.id)).size, '帖子编号重复')
const profiles = new Map<string, Person>()
const read = src.prepare("SELECT value FROM docs WHERE collection='person' AND id=?")
for (const p of items) {
  // A locally supplied manuscript may have the same post ID as a public record.
  if (!p.articleReadAt) delete p.article
  const url = parseLink(p.url)
  assert.ok(url && url.id === p.id && same(url.handle, p.handle), '原帖链接与作者不一致')
  assert.equal(snowflake(p.id), p.at, '发布时间与帖子编号不一致')
  assert.ok(p.at <= p.fetched && p.fetched <= at, '数据采集时间异常')
  assert.ok(
    p.history.every((s, i) => s.at >= p.at && s.at <= p.fetched && (!i || s.at > p.history[i - 1].at)),
    '浏览快照时间异常',
  )
  const key = p.handle.toLowerCase()
  if (profiles.has(key)) continue
  const entry = read.get(key)
  const history: Person['history'] = entry ? JSON.parse(String(entry.value)).history : []
  profiles.set(key, {
    name: p.name,
    handle: p.handle,
    avatar: p.avatar,
    history: history.filter((v) => trusted(v.source) && v.at <= at),
  })
}
src.exec('COMMIT')
src.close()

const bytes = archiveData(items, profiles.values())
const folder = mkdtempSync(join(tmpdir(), 'workshop-audit-'))
process.env.WORKSHOP_DATA = folder
const { ingest, db, all: readAll } = await import('../server/store.ts')
const output = join(
  root,
  (switches[0] === '--strict' ? '严格对照-' : scope === 'expanded' ? '扩展榜单-' : '公开榜单-') +
    '24小时-' +
    dateKey(at) +
    '-' +
    new Date(at + 8 * HOUR).toISOString().slice(11, 19).replaceAll(':', '') +
    '.zip',
)
try {
  for (const part of readArchive(bytes)) ingest(parseInput(part.content, 'public'), '数据导入')
  const restored = readAll<Post>('post')
  assert.equal(restored.length, items.length)
  const checked = rankPosts(restored, at)
  assert.equal(checked.length, items.length)
  for (const [i, p] of checked.entries()) {
    const original = items[i]
    assert.equal(p.id, original.id, '榜单顺序改变')
    assert.equal(p.at, original.at)
    assert.equal(p.fetched, original.fetched)
    assert.equal(p.text, original.text)
    assert.equal(p.article, original.article)
    assert.equal(p.articleReadAt, original.articleReadAt)
    assert.deepEqual(p.quoted, original.quoted)
    for (const k of Object.keys(metrics) as (keyof typeof metrics)[]) assert.equal(p[k], original[k])
    assert.deepEqual(p.history, original.history, '浏览量观测记录变更')
  }
  assert.equal(readAll<Person>('person').length, profiles.size)
  const live = items.filter((p) => measuredSurge(p, at)).length
  assert.equal(checked.filter((p) => measuredSurge(p, at)).length, live)
  writeFileSync(output, bytes, { mode: 0o600, flag: 'wx' })
  const file = readFileSync(output)
  assert.ok(file.equals(bytes))
  console.log(
    JSON.stringify(
      {
        文件: output,
        截至北京时间: new Date(at + 8 * HOUR).toISOString().slice(0, 19),
        范围: scope,
        作者规则: policy.mode,
        仅本地文本命中: items.filter((p) => group.reason(p, scope) === 'index').length,
        池外真实搜索命中: items.filter((p) => group.reason(p, scope) === 'search').length,
        已核验公开帖子: items.length,
        未导出的其他来源: rows.length - items.length,
        作者: profiles.size,
        原帖接口: items.filter((p) => p.source === 'FxEmbed').length,
        引用: items.filter((p) => p.type === '引用').length,
        浏览快照: items.reduce((n, p) => n + p.history.length, 0),
        多次快照: items.filter((p) => p.history.length >= 2).length,
        可比增速: live,
        字节: file.length,
        SHA256: createHash('sha256').update(file).digest('hex'),
      },
      null,
      2,
    ),
  )
} finally {
  db.close()
  rmSync(folder, { recursive: true, force: true })
}
