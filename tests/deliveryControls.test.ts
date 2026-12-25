import { test, after } from 'node:test'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import assert from 'node:assert/strict'
import { type Draft, DAY } from '../shared/types.ts'
import { estimate, defaultRates, localDay, segmentBytes } from '../shared/spending.ts'
import { splitSections } from '../shared/thread.ts'
import { uploadVideo } from '../server/upload.ts'
const dir = mkdtempSync(join(tmpdir(), 'x-cost-'))
process.env.WORKSHOP_DATA = dir
const { db, user, save, createProfile, uid } = await import('../server/store.ts')
const { addDrafts, mutate } = await import('../server/actions.ts')
const { deliveryEstimate, totals, logFor } = await import('../server/spending.ts')
const { clipDir } = await import('../server/footage.ts')
const { prune } = await import('../server/videos.ts')
const {
  notifyExpiry,
  publisherAccount,
  publicationCommand,
  claimPublication,
  dispatch,
  recoverPublications,
  accessState,
} = await import('../server/publishing.ts')
after(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})
const account = { handle: 'tester', approval: 'test-control', token: 'test-bearing-secret' }
const id = createProfile('tester', 'X').me.id
const queue = (d: Draft, extra = {}) =>
  publicationCommand(
    id,
    d.id,
    { action: 'queue', approval: account.approval, expected: d.updated, confirm: true, ...extra },
    account,
  )
const lookup = (d: Draft) => user(id).drafts.find((r) => r.id === d.id)!
const create = (text: string) => addDrafts(id, [text], '测试')[0]
const ok = (data: unknown) => Response.json({ data })
const file = join(dir, 'upload.mp4')
const src = Buffer.alloc(segmentBytes + 257, 1)
src.fill(2, segmentBytes)
writeFileSync(file, src)
test('发布单价按链接区分，预算含已排队作品，执行前重算并在每次请求前记账', async () => {
  const plain = create('成品一'),
    link = create('参考 https://example.com/test')
  assert.equal(estimate(link, [], defaultRates).cost, 210000)
  assert.equal(estimate(plain, [], defaultRates).cost, 25000)
  mutate(id, 'publish-rates', { ...defaultRates, day: 0.03, month: 0.05 })
  assert.throws(() => queue(link), /预算/)
  queue(plain)
  assert.throws(() => queue(create('成品二')), /预算/)
  assert.throws(() => mutate(id, 'publish-rates', { ...defaultRates, post: 0.001 }), /单价/)
  mutate(id, 'publish-rates', { ...defaultRates, day: 0.01 })
  assert(!claimPublication(account, Date.now()))
  assert.match(lookup(plain).delivery!.message, /预算/)
  mutate(id, 'publish-rates', { ...defaultRates, day: 0.05, month: 0.05 })
  queue(lookup(plain))
  const req = claimPublication(account, Date.now())!
  await dispatch(req, account, async (url) =>
    String(url).endsWith('/me') ? ok({ username: account.handle }) : ok({ id: '8989898' }),
  )
  const day = localDay(Date.now())
  assert.deepEqual(totals(id, day), { requests: 2, cost: 25000, unknown: 0 })
  assert.deepEqual(totals(id, day.slice(0, 7)), totals(id, day))
  assert(!JSON.stringify(logFor(id)).includes(account.token))
  assert(logFor(id).some((e) => e.message.includes('8989898')))
  assert.throws(() => queue(link, { due: Date.now() + DAY }), /预算/)
})
test('重启后错过排期会告警，过期静态授权与未定价媒体在发送前拦截', () => {
  const d = create('即将过期')
  const acc = publisherAccount({
    WORKSHOP_X_HANDLE: account.handle,
    WORKSHOP_X_APPROVAL: account.approval,
    WORKSHOP_X_TOKEN: account.token,
    WORKSHOP_X_EXPIRES_AT: new Date(Date.now() + 10000).toISOString(),
  })!
  assert.equal(accessState(user(id), acc).state, 'manual')
  notifyExpiry(acc, Date.now())
  notifyExpiry(acc, Date.now())
  assert.equal(user(id).alerts.filter((a) => a.id.startsWith('grant-')).length, 1)
  assert.throws(
    () =>
      publicationCommand(
        id,
        d.id,
        {
          action: 'queue',
          approval: account.approval,
          expected: d.updated,
          confirm: true,
          due: Date.now() + DAY,
        },
        acc,
      ),
    /有效期/,
  )
  queue(d)
  recoverPublications(Date.now() + 1000000)
  assert.equal(lookup(d).delivery?.state, 'rejected')
  assert(user(id).alerts.some((a) => a.text.includes('错过')))
  const current = user(id)
  const imageId = uid()
  current.media = [{ id: imageId, type: 'image/jpeg', name: '1', at: Date.now() }]
  save(current)
  const img = mutate(id, 'draft', { id: d.id, parts: [{ text: d.text, images: [imageId] }] }) as Draft
  assert.throws(() => queue(img), /未定价/)
})
test('视频上传按序分片复原、终态轮询、异常和失败回执禁止继续', async () => {
  const chunks: Buffer[] = []
  const pauses: number[] = []
  let i = 0
  const media = '700077'
  const phases: string[] = []
  const result = await uploadVideo(
    file,
    src.length,
    async (path, body) => {
      phases.push(path)
      if (path.endsWith('/initialize')) {
        assert.equal((body as { total_bytes: number }).total_bytes, src.length)
        return { data: { id: media } }
      }
      if (path.endsWith('/append')) {
        const s = body as { media: string; segment_index: number }
        assert.equal(s.segment_index, chunks.length)
        chunks.push(Buffer.from(s.media, 'base64'))
        return
      }
      return {
        data: {
          id: media,
          processing_info: { state: ['pending', 'in_progress', 'succeeded'][i++], check_after_secs: 2 },
        },
      }
    },
    async (ms) => pauses.push(ms),
  )
  assert.equal(result, media)
  assert.equal(chunks.length, Math.ceil(src.length / segmentBytes))
  assert(Buffer.concat(chunks).equals(src))
  assert.deepEqual(pauses, [2000, 2000])
  assert.match(phases.at(-1)!, /command=STATUS&media_id=700077/)
  for (const bad of [{ id: media, processing_info: { state: 'failed' } }, { id: '00000' }, {}]) {
    await assert.rejects(
      uploadVideo(file, src.length, async (path) => ({
        data: path.endsWith('finalize') ? bad : { id: media },
      })),
    )
  }
})
test('视频归属、跨日保留、超预算、冲突检查、完整 API 流程和失败后零发帖', async () => {
  const u = user(id),
    video = uid()
  mkdirSync(clipDir(id, video), { recursive: true })
  const path = join(clipDir(id, video), 'video.mp4')
  writeFileSync(path, src)
  u.videos.push({
    id: video,
    title: '实测',
    at: Date.now(),
    ratio: '1:1',
    state: 'done',
    progress: 100,
    chapters: [],
    bytes: src.length,
  })
  save(u)
  const d = create('视频分片')
  const parts = [{ text: d.text, images: [], video }]
  assert.throws(() => mutate(id, 'draft', { id: d.id, parts: [{ ...parts[0], video: uid() }] }), /视频/)
  assert.throws(
    () => mutate(id, 'draft', { id: d.id, parts: [{ ...parts[0], images: [u.media![0].id] }] }),
    /同时/,
  )
  mutate(id, 'draft', { id: d.id, parts })
  const aged = user(id)
  aged.videos[0].at -= 2 * DAY
  save(aged)
  prune()
  assert(existsSync(path))
  const split = splitSections([{ ...parts[0], text: '中'.repeat(200) }])
  assert.equal(split[0].video, video)
  assert(!split[1].video)
  const rates = { ...defaultRates, day: 1, month: 2, media: 0.001 }
  mutate(id, 'publish-rates', rates)
  assert(deliveryEstimate(user(id), lookup(d), Date.now()).cost > 25000)
  for (const failure of [true, false]) {
    queue(lookup(d))
    let count = 0
    await dispatch(claimPublication(account, Date.now())!, account, async (url, options) => {
      const path = String(url)
      if (path.endsWith('/me')) return ok({ username: account.handle })
      if (path.endsWith('/append')) return new Response(null, { status: 204 })
      if (path.endsWith('/tweets')) {
        count++
        assert.deepEqual(JSON.parse(String(options?.body)).media.media_ids, ['127650'])
        return ok({ id: '127651' })
      }
      return ok({ id: '127650', processing_info: { state: failure ? 'failed' : 'succeeded' } })
    })
    assert.equal(count, failure ? 0 : 1)
    assert.equal(lookup(d).delivery?.state, failure ? 'rejected' : 'sent')
  }
})
