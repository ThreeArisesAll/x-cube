import { indexAt } from './feed/indexed.ts'
import { directoryAt } from './directoryEvidence.ts'
import { z } from 'zod'
import { buildAudience, type Policy, type RankingScope } from '../shared/audience.ts'
export type { RankingScope }
import type { CollectionRun } from '../shared/collection.ts'
import { DAY } from '../shared/types.ts'
import { all, db, get, put, transaction, revision } from './store.ts'
import type { UserData } from './store.ts'
import { rollingPosts } from './liveBoard.ts'

const handles = z
  .array(
    z
      .string()
      .regex(/^\w{1,15}$/)
      .transform((x) => x.toLowerCase()),
  )
  .max(20000)
export const policy = z
  .object({
    mode: z.enum(['auto', 'list', 'expanded']),
    ai: handles,
    general: handles,
    excluded: handles,
  })
  .strict()
  .refine((p) => p.mode !== 'list' || p.ai.length + p.general.length > 0, '名单模式需要提供账号')
export const currentPolicy = (): Policy =>
  get<Policy>('meta', 'ranking-policy') ?? { mode: 'expanded', ai: [], general: [], excluded: [] }
export function savePolicy(input: unknown) {
  const config = policy.parse(input)
  const names = [...config.ai, ...config.general, ...config.excluded]
  if (new Set(names).size !== names.length) throw Error('同一个账号只能放进一组')
  return transaction(() => {
    put('meta', 'ranking-policy', config)
    put('meta', 'revision', revision() + 1)
    return config
  })
}

let cached: { version: number; at: number; value: ReturnType<typeof buildAudience> } | undefined
export function audience(at: number) {
  const version = revision()
  if (cached?.version === version && cached.at === at) return cached.value
  const config = currentPolicy()
  const users = all<UserData>('user')
  const receipts = users.flatMap(
    (u) => get<{ recent: CollectionRun[] }>('collectors', u.me.id)?.recent ?? [],
  )
  const value = buildAudience(
    config,
    config.mode === 'auto' ? rollingPosts(at - 7 * DAY) : [],
    receipts,
    users.filter((u) => !u.me.browserOnly && u.prefs.rankRegistration !== false).map((u) => u.me.handle),
    at,
    directoryAt(db, at),
    (id) => get('post', id),
    indexAt(db, at),
  )
  cached = { version, at, value }
  return value
}
export function rankScope(raw: string | null | undefined, accounts = false): RankingScope {
  if (raw === 'indexed') return accounts ? 'all' : 'indexed'
  return raw === 'expanded' || raw === 'ai' || raw === 'all' || raw === 'likes'
    ? raw
    : accounts
      ? 'ai'
      : 'all'
}

export function postScope(
  raw: string | null | undefined,
  mode: Policy['mode'],
  surge: boolean,
): RankingScope {
  if (raw === 'expanded' || raw === 'ai' || raw === 'all') return raw
  if (surge || mode !== 'auto') return 'all'
  return raw === 'likes' ? 'likes' : 'indexed'
}
