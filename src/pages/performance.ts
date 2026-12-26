import { dateKey, DAY, type Post } from '../../shared/types.ts'

export function dailyPerformance(
  posts: Pick<Post, 'at' | 'views' | 'bookmarks' | 'replies'>[],
  at: number,
  days: number,
  metric: 'views' | 'bookmarks' | 'replies',
) {
  const readings = new Map(
    Array.from({ length: days }, (_, index) => {
      const name = dateKey(at - (days - index - 1) * DAY)
      const row = { name: name.slice(5), count: 0, total: 0, value: null as number | null }
      return [name, row] as const
    }),
  )
  for (const post of posts) {
    if (post.at > at) continue
    const row = readings.get(dateKey(post.at))
    if (!row) continue
    row.total++
    const value = post[metric]
    if (value == null) continue
    row.count++
    row.value = (row.value ?? 0) + value
  }
  return [...readings.values()]
}
