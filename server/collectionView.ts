import type { Person, Post, Workshop } from '../shared/types.ts'
import { enrich } from '../shared/analytics.ts'
import { db, get, workspace, postsFor, user } from './store.ts'
import { bookFor, handleList } from './schedule.ts'
import { authorPool } from './pool.ts'
const sizes = db.prepare('SELECT count(*) AS n FROM docs WHERE collection=?')
export function collectionView(id: string, providers: Workshop['providers'], origin: string): Workshop {
  const w = workspace(id, providers, origin)
  const names = handleList(user(id))
  const people = names.flatMap((name) => get<Person>('person', name.toLowerCase()) ?? [])
  const rows = postsFor(names)
  const lookup = new Map(rows.map((p) => [p.id, p]))
  const book = bookFor(id)
  const runs = [...book.recent, ...Object.values(book.feeds).map((f) => f.last)]
  for (const run of runs) {
    for (const postId of run?.postIds ?? []) {
      if (lookup.has(postId)) continue
      const p = get<Post>('post', postId)
      if (p) lookup.set(postId, p)
    }
  }
  return {
    ...w,
    people,
    posts: enrich([...lookup.values()], w.dataAt),
    editions: [],
    collectionView: {
      posts: Number(sizes.get('post')!.n),
      authors: Number(sizes.get('person')!.n),
      baselines: authorPool(w.dataAt).baselines.size,
    },
  }
}
