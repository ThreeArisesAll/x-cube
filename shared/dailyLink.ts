import { dateKey, dayAt, weekKey } from './types.ts'
type Kind = 'posts' | 'accounts' | 'articles'
const categories: Record<string, string> = {
  image: 'image',
  video: 'video',
  longform: 'article',
  prompt: 'prompt',
  deal: 'deal',
  tutorial: 'tutorial',
  darkhorse: 'dark',
}
export function dailyLink(kind: Kind, day?: string, weekly = false, category = 'all') {
  const path = '/rankings/daily' + (kind === 'posts' ? '' : '/' + kind)
  const date = day && Number.isFinite(dayAt(day)) ? (weekly ? weekKey(dayAt(day)) : day) : ''
  const board =
    kind === 'posts'
      ? Object.keys(categories).find((k) => categories[k] === category)
      : kind === 'accounts' && category === 'growth'
        ? 'growth'
        : undefined
  return path + (date ? '/' + date : '') + (weekly ? '?period=week' : board ? '?board=' + board : '')
}

export function dailyRoute(path: string, search: string) {
  const parts = path
    .replace(/\/$/, '')
    .match(/(?:^|\/)rankings\/daily(?:\/(accounts|articles))?(?:\/(\d{4}-\d\d-\d\d))?$/)
  if (!parts) return
  const kind = (parts[1] || 'posts') as Kind
  const q = new URLSearchParams(search),
    params = new URLSearchParams()
  const weekly = q.get('period') === 'week'
  const day = parts[2]
  if (day && Number.isFinite(dayAt(day)) && dateKey(dayAt(day)) === day)
    params.set('date', weekly ? weekKey(dayAt(day)) : day)
  const name = q.get('board') ?? ''
  if (weekly) params.set('period', 'week')
  else if (kind === 'accounts' && name === 'growth') params.set('board', 'growth')
  else if (kind === 'posts' && Object.hasOwn(categories, name)) params.set('channel', categories[name])
  return { kind, params, filter: params.size ? '?' + params : '' }
}
