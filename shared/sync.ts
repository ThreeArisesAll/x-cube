import { baselines, classify } from './analytics.ts'
import type { Person, Post, Workshop } from './types.ts'

export type SyncPacket =
  { mode: 'full'; state: Workshop } | { mode: 'delta'; since: number; state: Omit<Workshop, 'editions'> }

function applyPosts(old: Post[], changed: Post[], at: number) {
  const byId = new Map(old.map((p) => [p.id, p]))
  for (const p of changed) byId.set(p.id, { ...classify(p), ...p })
  const rows = [...byId.values()]
  // The 24-hour and 30-day boundaries move even for authors absent from this update.
  const med = baselines(rows, at)
  return rows
    .map((p) => {
      const baseline = med.get(p.handle.toLowerCase())
      return p.baseline === baseline ? p : { ...p, baseline }
    })
    .sort((a, b) => b.at - a.at || b.id.localeCompare(a.id))
}
function applyPeople(old: Person[], changed: Person[]) {
  if (!changed.length) return old
  const byHandle = new Map(old.map((p) => [p.handle.toLowerCase(), p]))
  for (const p of changed) byHandle.set(p.handle.toLowerCase(), p)
  return [...byHandle.values()].sort((a, b) => (a.handle.toLowerCase() < b.handle.toLowerCase() ? -1 : 1))
}
export function applySync(current: Workshop, packet: SyncPacket): Workshop {
  if (current.me.id !== packet.state.me.id) throw Error('工作区已切换，请刷新页面。')
  if (packet.mode === 'full') return packet.state
  if (packet.since !== current.revision) throw Error('数据版本已变化，请重新同步。')
  const { posts, people, ...rest } = packet.state
  return {
    ...rest,
    editions: current.editions,
    people: applyPeople(current.people, people),
    posts:
      packet.state.revision === current.revision
        ? current.posts
        : applyPosts(current.posts, posts, rest.dataAt),
  }
}
