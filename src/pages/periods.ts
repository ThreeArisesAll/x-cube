import type { Person, Post } from '../../shared/types.ts'
import { DAY } from '../../shared/types.ts'
import { change } from '../../shared/analytics.ts'
export const measures = { views: '曝光', bookmarks: '收藏', replies: '回复', followers: '净增粉丝' }
export type Measure = keyof typeof measures

function tally(rows: Post[], metric: Exclude<Measure, 'followers'>) {
  const known = rows.flatMap((p) => p[metric] ?? [])
  return known.length ? known.reduce((a, b) => a + b, 0) : null
}
function period(rows: Post[], person: Person | undefined, end: number, days: number) {
  const selected = rows.filter((p) => p.at > end - days * DAY && p.at <= end)
  return {
    views: tally(selected, 'views'),
    bookmarks: tally(selected, 'bookmarks'),
    replies: tally(selected, 'replies'),
    followers: person ? change(person, end, days * DAY) : null,
    incomplete: selected.some((p) => p.views == null || p.replies == null || p.bookmarks == null),
  }
}
export function periods(rows: Post[], person: Person | undefined, at: number, days: number) {
  const range = rows.filter((p) => p.at > at - 2 * days * DAY && p.at <= at)
  const series = Array.from({ length: days * 2 }, (_, i) => {
    const end = at - (days * 2 - 1 - i) * DAY
    return { end, ...period(range, person, end, 1) }
  })
  return {
    current: period(range, person, at, days),
    previous: period(range, person, at - days * DAY, days),
    samples: series.slice(days).map((point, i) => ({ now: point, before: series[i] })),
  }
}
