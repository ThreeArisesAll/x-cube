import { remindContacts } from './engagement.ts'
import nodemailer from 'nodemailer'
import { sealDue } from './editions.ts'
import { DAY, HOUR, dateKey, dayAt, same } from '../shared/types.ts'
import type { Post, Workshop } from '../shared/types.ts'
import { byAuthor, original, sum, rankPosts, change } from '../shared/analytics.ts'
import { user, all, save, alert, get, put } from './store.ts'
import { personalView } from './personal.ts'
import { rollingPosts } from './liveBoard.ts'
import type { UserData } from './store.ts'
type DigestKind = 'weekly' | 'daily' | 'news'
export function digestView(id: string, providers: Workshop['providers'], origin: string, kind: DigestKind) {
  const w = personalView(id, providers, origin)
  if (kind !== 'news') w.posts = rollingPosts(dayAt(dateKey()) - (kind === 'weekly' ? 7 : 1) * DAY)
  return w
}
export function digest(w: Workshop, kind: DigestKind) {
  const days = kind === 'weekly' ? 7 : 1,
    end = dayAt(dateKey()),
    start = end - days * DAY
  const mine = byAuthor(w.posts, w.me.handle)
    .filter((p) => p.at >= start && p.at < end && original(p))
    .sort((a, b) => (b.views ?? 0) - (a.views ?? 0) || b.at - a.at || b.id.localeCompare(a.id))
  function list(rows: Post[]) {
    return (
      rows
        .slice(0, 3)
        .map(
          (p, i) =>
            i +
            1 +
            '. @' +
            p.handle +
            ' · ' +
            (p.views ?? '—') +
            ' 浏览\n' +
            p.text.slice(0, 100) +
            '\n' +
            p.url,
        )
        .join('\n\n') || '本期还没有可用样本。'
    )
  }
  const name = kind === 'weekly' ? '创作周报' : kind === 'daily' ? '昨日摘要' : '工作区通知'
  const title = 'X 创意工坊 · ' + name + ' · ' + dateKey()
  const reference =
    '数据截至 ' +
    new Date(w.dataAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }) +
    '（北京时间）。仅供本地复盘。'
  const notices = w.alerts
    .filter((a) => !a.read && !a.inAppOnly && a.at >= start)
    .slice(0, 6)
    .map((a) => a.title + '　' + a.text)
  const top = rankPosts(w.posts, w.dataAt, {
    from: start,
    to: Math.min(end - 1, w.dataAt),
    sort: 'bookmarks',
  })
  const account = w.people.find((p) => same(p.handle, w.me.handle)),
    delta = account && change(account, w.dataAt, days * DAY)
  const text =
    kind === 'news'
      ? notices.join('\n\n') || '本期暂无新通知。'
      : [
          dateKey(start) + ' 至 ' + dateKey(end - 1) + ' · 粉丝变化 ' + (delta ?? '—'),
          '共收录 ' +
            mine.length +
            ' 条原创或引用，累计 ' +
            sum(mine, (p) => p.views) +
            ' 浏览，' +
            sum(mine, (p) => p.bookmarks) +
            ' 收藏。',
          '表现最好的帖子',
          list(mine.slice(0, 1)),
          '值得参考的帖子',
          list(top),
          '观察名单',
          list(top.filter((p) => w.watched.some((h) => same(h, p.handle)))),
        ].join('\n\n')
  return {
    title,
    body: [title, '@' + w.me.handle, text, reference, '修改订阅偏好 ' + w.origin + '/zh-CN/settings'].join(
      '\n\n',
    ),
    hasNews: !!notices.length,
  }
}
export function stateUpdates(context: (id: string, kind: DigestKind) => Workshop) {
  const mail =
    process.env.SMTP_URL && process.env.MAIL_FROM ? nodemailer.createTransport(process.env.SMTP_URL) : null
  async function tick() {
    const timestamp = Date.now(),
      d = new Date(timestamp + 8 * HOUR),
      today = dateKey(timestamp)
    sealDue(timestamp)
    for (const u of all<UserData>('user')) {
      const id = u.me.id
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
      if (!mail || !u.prefs.email || d.getUTCHours() < 8) continue
      for (const key of ['daily', 'weekly', 'news'] as const) {
        if (!u.prefs[key] || (key === 'weekly' && d.getUTCDay() !== 1)) continue
        const cache = id + key
        if (get('mail-at', cache) === today) continue
        const msg = digest(context(id, key), key)
        if (key === 'news' && !msg.hasNews) continue
        put('mail-at', cache, today)
        try {
          await mail.sendMail({
            from: process.env.MAIL_FROM,
            to: u.prefs.email,
            subject: msg.title,
            text: msg.body,
            disableFileAccess: true,
            disableUrlAccess: true,
          })
        } catch {
          const latest = user(id)
          alert(latest, {
            id: 'mail-' + key + today,
            at: Date.now(),
            title: '邮件未发出',
            text: '工作区无法连接已配置的发件服务，请检查 SMTP 配置。',
            href: '/settings',
          })
          save(latest)
        }
      }
    }
  }
  const update = () => void tick().catch((e) => console.warn('本机状态更新失败', e.name))
  update()
  setInterval(update, 60000).unref()
}
