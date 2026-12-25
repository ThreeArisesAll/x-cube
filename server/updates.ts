import { remindContacts } from './engagement.ts'
import { sealDue } from './editions.ts'
import { all, save, alert, type UserData } from './store.ts'

export function stateUpdates() {
  function update() {
    try {
      const timestamp = Date.now()
      sealDue(timestamp)
      for (const u of all<UserData>('user')) {
        let changed = remindContacts(u, timestamp)
        for (const row of u.drafts) {
          if (row.scheduled && row.scheduled <= timestamp && row.status === '草稿') {
            alert(u, {
              id: 'schedule-' + row.id + '-' + row.scheduled,
              title: '发布提醒',
              at: row.scheduled,
              text: row.text.slice(0, 90),
              href: '/drafts#draft-' + row.id,
            })
            delete row.scheduled
            changed = true
          }
        }
        if (changed) save(u)
      }
    } catch (e) {
      console.warn('本机状态更新失败', e instanceof Error ? e.name : e)
    }
  }
  update()
  setInterval(update, 60000).unref()
}
