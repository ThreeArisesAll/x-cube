import type { Workshop } from './types.ts'
// A confirmed outcome is evidence about that reader, not a full-period total.
export function attributed(w: Pick<Workshop, 'conversations'>, postId: string) {
  const contacts = new Map<string, '咨询' | '成交'>()
  for (const c of w.conversations || []) {
    if (c.state === '忽略' || c.credit?.post !== postId) continue
    const key = c.handle.toLowerCase()
    if (contacts.get(key) !== '成交') contacts.set(key, c.credit.stage)
  }
  const deals = [...contacts.values()].filter((s) => s === '成交').length
  return { readers: contacts.size, customers: deals }
}
