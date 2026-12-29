import { Router } from 'express'
import { z } from 'zod'
import { hash, requireThat, workspaceDb } from './store.ts'
import { editorKey, type EditorEntry, type EditorResult, type Recovery } from '../shared/editors.ts'

const change = z.strictObject({
  key: z.string().min(1).max(32768),
  raw: z.string().max(16_000_000),
  version: z.union([z.literal('browser'), z.number().int().nonnegative()]),
  restore: z.boolean().optional(),
})
const entryFields = 'key,value AS raw,version'
const copyFields = 'id,key,value AS raw,saved,reason'
const project = z
  .object({
    title: z.string(),
    ratio: z.enum(['3:4', '1:1', '9:16', '4:3', '16:9', '1.91:1', '2.35:1']),
    pages: z
      .array(
        z.object({
          id: z.string(),
          html: z.string(),
          template: z.string(),
          palette: z.number().int().nonnegative(),
          role: z.string(),
        }),
      )
      .min(1),
    current: z.string(),
  })
  .refine((v) => v.pages.some((page) => page.id === v.current))
const attachments = z.object({
  images: z.array(z.string()).max(4),
  citations: z.array(z.object({ id: z.string(), version: z.number().int().positive() })).max(8),
})
const revision = attachments
  .extend({
    text: z.string(),
    title: z.string().max(300),
    expected: z.number().int(),
    assisted: z.boolean(),
  })
  .nullable()
const review = z.record(z.string(), z.object({ title: z.string(), text: z.string() }))
const history = z.array(
  z.object({ before: z.string(), after: z.string(), at: z.number(), style: z.string() }),
)
function usable(key: string, raw: string) {
  try {
    const value = JSON.parse(raw)
    if (key.startsWith('textcard.')) return project.safeParse(value).success
    if (key.startsWith('article-review.')) return review.safeParse(value).success
    if (key.startsWith('studio.') && key.endsWith('.revision')) return revision.safeParse(value).success
    if (key.startsWith('studio.') && key.endsWith('.attachments'))
      return attachments.safeParse(value).success
    if (key.startsWith('studio.') && key.endsWith('.brief'))
      return value && typeof value === 'object' && !Array.isArray(value) && typeof value.goal === 'string'
    if (key.startsWith('studio.') && key.endsWith('.details'))
      return Array.isArray(value) && value.every((v) => typeof v === 'string')
    if (key.startsWith('rewriter.') && key.endsWith('.history')) return history.safeParse(value).success
    return typeof value === 'string'
  } catch {
    return false
  }
}
export function saveEditor(owner: string, input: unknown): EditorResult {
  const { key, raw, version, restore } = change.parse(input)
  requireThat(editorKey(key, owner), '编辑内容不属于当前工作区')
  const db = workspaceDb(owner)
  const read = () =>
    db.prepare('SELECT ' + entryFields + ' FROM editors WHERE key=?').get(key) as EditorEntry | undefined
  const snapshot = (text: string, reason: Recovery['reason']) => {
    const id = hash(JSON.stringify([key, text]))
    db.prepare('INSERT OR IGNORE INTO recoveries(id,key,value,saved,reason) VALUES(?,?,?,?,?)').run(
      id,
      key,
      text,
      Date.now(),
      reason,
    )
    const copy = db.prepare('SELECT ' + copyFields + ' FROM recoveries WHERE id=?').get(id) as Recovery
    requireThat(copy.raw === text && copy.key === key, '副本校验失败')
    return copy
  }
  db.exec('BEGIN IMMEDIATE')
  try {
    const current = read()
    let copy: Recovery | undefined
    if (!usable(key, raw)) {
      requireThat(version === 'browser', '编辑内容格式无效')
      copy = snapshot(raw, 'invalid')
    } else if (current && current.raw !== raw && current.version !== version) {
      copy = snapshot(raw, 'conflict')
    } else {
      if (version === 'browser') copy = snapshot(raw, 'import')
      if (current?.raw !== raw) {
        if (restore && current) snapshot(current.raw, 'restore')
        db.prepare(
          `INSERT INTO editors(key,value,version,updated) VALUES(?,?,1,?)
          ON CONFLICT(key) DO UPDATE SET value=excluded.value,version=editors.version+1,updated=excluded.updated`,
        ).run(key, raw, Date.now())
      }
    }
    const entry = read()
    requireThat(entry?.raw === raw || copy?.raw === raw, '工作区写入校验失败')
    db.exec('COMMIT')
    return { entry, copy }
  } catch (e) {
    if (db.isTransaction) db.exec('ROLLBACK')
    throw e
  }
}
export function editorRoutes() {
  const router = Router()
  router.use((req, res, next) => {
    requireThat(req.headers['x-workspace'] === res.locals.id, '工作区已切换，请刷新后再操作')
    next()
  })
  router.get('/', (_, res) => {
    const db = workspaceDb(res.locals.id)
    res.json(db.prepare('SELECT ' + entryFields + ' FROM editors ORDER BY updated,key').all())
  })
  router.get('/copies', (_, res) => {
    const db = workspaceDb(res.locals.id)
    res.json(db.prepare('SELECT ' + copyFields + ' FROM recoveries ORDER BY saved DESC').all())
  })
  router.post('/', (req, res) => res.json(saveEditor(res.locals.id, req.body)))
  return router
}
