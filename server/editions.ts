import type { Person } from '../shared/types.ts'
import { DAY, HOUR, dateKey, weekKey } from '../shared/types.ts'
import { boardWinners, makeEdition } from '../shared/editions.ts'
import { all, alert, get, put, postsSince, revision, transaction, save } from './store.ts'
import type { UserData } from './store.ts'

// 08:00 in Beijing is midnight UTC. Never stamp a reconstruction as a live close.
export function sealDue(now = Date.now()) {
  const cutoff = Math.floor(now / DAY) * DAY
  const start = get<number>('meta', 'boardsStarted')
  if (start == null) {
    put('meta', 'boardsStarted', now)
    return
  }
  if (cutoff < start || get<number>('meta', 'boardCutoff') === cutoff) return
  const asOf = get<number>('meta', 'dataAt')
  if (!asOf || asOf < cutoff - 3 * HOUR || asOf > cutoff + 3 * HOUR || now > cutoff + 3 * HOUR) return
  transaction(() => {
    if (get<number>('meta', 'boardCutoff') === cutoff) return
    const day = dateKey(cutoff - DAY)
    const pool = postsSince(cutoff - 8 * DAY),
      people = all<Person>('person')
    for (const weekly of weekKey(cutoff) === dateKey(cutoff) ? [false, true] : [false]) {
      const edition = makeEdition(people, pool, asOf, day, weekly, now)
      const id = (weekly ? 'week-' : 'day-') + edition.key
      if (get('edition', id)) continue
      put('edition', id, edition)
      const winners = boardWinners(edition, pool)
      for (const u of all<UserData>('user')) {
        const hits = winners.get(u.me.handle.toLowerCase())
        if (!hits) continue
        for (const win of hits)
          alert(u, {
            id: id + '-' + win.name,
            title: win.name + ' · 第 ' + win.rank + ' 名',
            text: edition.key + ' 的' + win.name + '已定格，你进入了前十名。',
            at: now,
            href: win.path,
          })
        save(u)
      }
    }
    put('meta', 'boardCutoff', cutoff)
    put('meta', 'revision', revision() + 1)
  })
}
