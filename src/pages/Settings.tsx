import { CollectionPanel } from '../components/CollectionPanel'
import { useCollection, jobTime } from '../collection'
import { defaultQuery } from '../../shared/collection'
import { useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import {
  A,
  t,
  useApp,
  request,
  useJob,
  notify,
  download,
  fmt,
  integer,
  sign,
  dateKey,
  md,
  clock,
  DAY,
} from '../core'
import { Box, Button, Header, Tag, Fresh, Segments, Next, Avatar, CopyButton } from '../components/ui'
import {
  FileUp,
  Download,
  Database,
  Mail,
  Eye,
  UserRound,
  RefreshCw,
  ShieldCheck,
  Plus,
} from 'lucide-react'
import { same, slug } from '../../shared/types'

import { byAuthor, change, lastSnap, sum, original, inRange } from '../../shared/analytics'
import { Watch, MiniPost } from '../components/Post'
import { Lookup } from '../components/AI'
import { Measures } from './Details'
import Papa from 'papaparse'
function Data() {
  const { w, reload } = useApp(),
    [q, set] = useState(w.prefs.query || defaultQuery),
    [handle, choose] = useState(w.me.handle),
    [mode, switchTo] = useState('mine'),
    [days, range] = useState('7')
  const [message, report] = useState(''),
    [plan, update] = useState<{ used_percent: number; reset: string }>()
  const { run, busy, error } = useJob(),
    [content, file] = useState(''),
    [format, select] = useState('json')
  const input = useRef<HTMLInputElement>(null)
  const { control, status } = useCollection()
  const inbox = status?.inbox
  async function fetchData() {
    await control('search', {
      days: +days,
      ...(mode === 'topic'
        ? { query: q }
        : mode === 'watch'
          ? { watch: true }
          : { account: mode === 'account' ? slug(handle) : w.me.handle }),
    })
    report('后台会继续处理，可在采集记录中查看每批的新帖、更新和未通过校验的原因。')
  }
  function exportData() {
    const rows = w.posts.map(({ baseline, ...p }) => p)
    if (format === 'json') {
      const data = JSON.stringify({ posts: rows, people: w.people }, null, 2)
      download(new Blob([data], { type: 'application/json' }), 'xworkshop-' + dateKey() + '.json')
    } else {
      const csv = Papa.unparse(
        rows.map((p) => ({
          url: p.url,
          handle: p.handle,
          text: p.text,
          form: p.form,
          type: p.type,
          date: dateKey(p.at),
          views: p.views,
          likes: p.likes,
          replies: p.replies,
          reposts: p.reposts,
          quotes: p.quotes,
          bookmarks: p.bookmarks,
          title: p.title,
          article: p.article,
        })),
        { escapeFormulae: true },
      )
      download(
        new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }),
        'xworkshop-' + dateKey() + '.csv',
      )
    }
  }
  return (
    <Box title={t('数据管理')} icon={Database} id="data" extra={<Fresh />}>
      <div className="stack-lg">
        <Measures
          items={[
            ['收录帖子', w.posts.length],
            ['作者资料', w.people.length],
            ['我的记录', byAuthor(w.posts, w.me.handle).length],
            ['最近快照', dateKey(w.dataAt) + ' ' + clock(w.dataAt)],
          ]}
        />
        <div className="stack-sm">
          <h2>{t('从 X 搜索公开数据')}</h2>
          <p className="muted">
            {t(
              '仅用当前电脑已登录的 SuperGrok 订阅。检索结果是公开样本与摘录，可能有遗漏，缺失数字不会当作零。先检查套餐和额外扣费状态，检查失败会停止。',
            )}
          </p>
          <div className="between">
            <Segments
              value={mode}
              items={{ mine: '我的帖子', topic: '赛道热帖', account: '指定账号', watch: '观察名单' }}
              onChange={switchTo}
            />
            <Segments
              value={days}
              items={{ '1': '近 24 小时', '7': '近 7 天', '30': '近 30 天' }}
              onChange={range}
            />
          </div>
          {mode === 'account' && (
            <input
              placeholder={t('输入 X 用户名或主页链接')}
              value={handle}
              onChange={(e) => choose(e.target.value)}
            />
          )}
          {mode === 'topic' && (
            <input
              maxLength={180}
              placeholder={t('话题或关键词')}
              value={q}
              onChange={(e) => set(e.target.value)}
            />
          )}
          {mode === 'watch' && (
            <small className="muted">
              {t('本轮按观察名单依次查询。也可在后台采集区单独刷新某个账号。')}
            </small>
          )}
          <div className="actions">
            <Button
              busy={busy}
              tone="primary"
              disabled={!w.providers.grok || (mode === 'account' && !slug(handle))}
              onClick={() => run(fetchData)}
            >
              <RefreshCw />
              {t('更新公开数据')}
            </Button>
            <Button
              disabled={busy || !w.providers.grok}
              onClick={() => run(async () => update(await request('usage')))}
            >
              <ShieldCheck />
              {t('检查订阅额度')}
            </Button>
            {plan && (
              <Tag tone="good">
                {t('SuperGrok 已使用')} {plan.used_percent}% · {new Date(plan.reset).toLocaleDateString()}{' '}
                {t('重置')}
              </Tag>
            )}
            {!w.providers.grok && <Tag tone="warn">{t('本机技能不可用，请使用文件导入')}</Tag>}
          </div>
          <div className="small muted">{!error && message}</div>
          <Next to="/settings#collection">{t('管理后台自动采集')}</Next>
        </div>
        <hr />
        {inbox && (
          <div className="stack-sm" id="file-inbox">
            <div className="between">
              <h2>{t('自动接收本地文件')}</h2>
              <Button
                size="sm"
                disabled={busy}
                onClick={() => run(() => control('inbox', { enabled: !inbox.enabled }))}
              >
                {inbox.enabled ? '停止接收' : '开启目录接收'}
              </Button>
            </div>
            <p className="muted">
              开启后，把导出的公开帖子 CSV、JSON
              或账号快照放到专用目录。内容相同的文件只处理一次，原件保留。此功能独立于
              SuperGrok，关闭网页后仍可接收。
            </p>
            <div className="inset stack-xs">
              <div className="between">
                <Tag tone={inbox.enabled ? 'good' : 'plain'}>{inbox.enabled ? '接收中' : '尚未开启'}</Tag>
                <CopyButton value={inbox.location} label="复制目录路径" />
              </div>
              <code style={{ overflowWrap: 'anywhere' }}>{inbox.location}</code>
              <small className="muted">
                只接收目录第一层的 .csv 和
                .json。缺少采集时间时按文件修改时间记录。请勿放入私信、身份凭证或完整账号归档。
              </small>
            </div>
            {inbox.error && <p className="bad">{inbox.error}</p>}
            {inbox.recent.slice(0, 6).map((r) => (
              <div key={r.time + '-' + r.name} className="between small">
                <span>
                  {md(r.time)} {clock(r.time)} · {r.name}
                </span>
                <span className={r.success ? 'good' : 'bad'}>{r.detail}</span>
              </div>
            ))}
            <hr />
          </div>
        )}
        <div className="stack-sm">
          <h2>{t('导入快照')}</h2>
          <p className="muted">
            {t(
              '选择 X 统计后台的帖子明细 CSV、账号快照或工作区 JSON。按帖子 ID 合并，同一时间的重复快照只记一次。',
            )}
          </p>
          <input
            type="file"
            ref={input}
            accept=".csv,.json"
            aria-label={t('数据文件')}
            onChange={async (e) => {
              const f = e.target.files?.[0]
              if (f && f.size > 20000000) {
                notify('文件过大，请分批导入。')
                file('')
                return
              }
              file(f ? await f.text() : '')
            }}
          />
          <details>
            <summary className="link">{t('粘贴数据或查看示例')}</summary>
            <div className="stack-sm mt">
              <textarea
                placeholder={t('在此粘贴 JSON 或带表头的 CSV')}
                value={content}
                onChange={(e) => file(e.target.value)}
              />
              <p>{t('帖子 CSV 表头')}</p>
              <pre>Post id,Date,Post text,Post Link,Impressions,Likes,Replies,Reposts,Quotes,Bookmarks</pre>
              <p>{t('账号快照表头')}</p>
              <pre>date,followers,following,posts</pre>
              <p>{t('按自然日统计的粉丝变化')}</p>
              <pre>Date,New follows,Unfollows</pre>
              <p>{t('风控事件需由管理员导入 JSON，作者自述请提供原帖。仅供格式参考。')}</p>
              <pre>
                {JSON.stringify(
                  {
                    signals: [
                      {
                        kind: 'payouts',
                        at: Date.now(),
                        handle: 'example',
                        text: '原帖中的收益说明',
                        url: 'https://x.com/example/status/123456',
                      },
                    ],
                  },
                  null,
                  2,
                )}
              </pre>
            </div>
          </details>
          <div className="actions">
            <Button
              disabled={!content.trim() || busy}
              onClick={() =>
                run(async () => {
                  const data = await request<{
                    added: number
                    updates: number
                    people: number
                    signals: number
                  }>('import', { content })
                  await reload()
                  report(
                    '导入完成，新增 ' +
                      data.added +
                      ' 条，更新 ' +
                      data.updates +
                      ' 条，账号 ' +
                      data.people +
                      ' 个，事件 ' +
                      data.signals +
                      ' 条。',
                  )
                  notify('导入完成')
                  file('')
                  if (input.current) input.current.value = ''
                })
              }
            >
              <FileUp />
              {t('确认导入')}
            </Button>
            <Segments value={format} onChange={select} items={{ json: 'JSON', csv: 'CSV' }} />
            <Button onClick={exportData}>
              <Download />
              {t('导出公开样本')}
            </Button>
          </div>
          <small className="muted">{t('导出不包含登录信息、API 密钥、收益设置、草稿和风控记录。')}</small>
        </div>
        {error && <p className="bad">{error}</p>}
      </div>
    </Box>
  )
}
function Watchlist() {
  const { status } = useCollection()
  const { w, act } = useApp(),
    [handle, set] = useState(''),
    [days, range] = useState('7')
  return (
    <>
      <Header
        title={t('观察名单')}
        sub={t('把你要对标的账号放在一起看，比较最近的帖子、粉丝变化、代表作和上榜表现。')}
        side={
          <Tag tone="plain">
            {t('观察')} {w.watched.length} {t('个')}
          </Tag>
        }
      />
      <div className="stack-lg">
        <Box>
          <form
            className="line"
            onSubmit={async (e) => {
              e.preventDefault()
              const r = await act('watch', { handle }, '已加入观察名单')
              if (r !== undefined) set('')
            }}
          >
            <input
              aria-label={t('X 用户名')}
              value={handle}
              onChange={(e) => set(e.target.value)}
              placeholder={t('输入 X 用户名或主页链接')}
            />
            <Button type="submit" tone="primary" disabled={!handle.trim()}>
              <Plus />
              {t('加入')}
            </Button>
          </form>
          <div className="between mt">
            <small className="muted">{t('名单只保存在本机。加入后不会在 X 上关注对方。')}</small>
            <Segments value={days} onChange={range} items={{ '7': '7 天', '30': '30 天' }} />
          </div>
        </Box>
        {!w.watched.length && (
          <Box flat>
            <div className="empty">
              <Eye />
              <strong>{t('还没有观察的账号')}</strong>
              {t('在上面输入用户名，或在账号页、榜单行点「加入观察」。')}
              <Next to="/rankings/accounts">{t('去账号榜看看')}</Next>
            </div>
          </Box>
        )}
        <div className="between">
          <span className="small muted">
            {status?.enabled
              ? status.balanced
                ? '观察名单中的账号按当前均衡间隔分批更新。'
                : '观察名单中的每个账号都会按小时排入后台采集。'
              : '自动采集未开启。'}
          </span>
          <Next to="/settings#collection">{t('查看后台采集')}</Next>
        </div>
        {w.watched.map((h) => {
          const feed = status?.queue.find((f) => f.kind === 'author' && same(f.target, h))

          const p = w.people.find((p) => same(h, p.handle)),
            rows = byAuthor(w.posts, h).filter((post) => original(post) && inRange(post, w.dataAt, +days)),
            best = [...rows].sort((a, b) => (b.views ?? 0) - (a.views ?? 0))[0]
          return (
            <Box
              key={h}
              title={
                <A className="line" to={'/u/' + h}>
                  <Avatar name={p?.name || h} src={p?.avatar} />
                  {p?.name || h} <small className="muted">@{h}</small>
                </A>
              }
              extra={
                <div className="actions">
                  <Lookup account={h} label={t('更新帖子')} />
                  <Watch handle={h} full />
                </div>
              }
            >
              <div className="stack">
                {status && feed && (
                  <p className="small muted">
                    {feed.success ? '上次成功 ' + md(feed.success) + ' ' + clock(feed.success) + ' · ' : ''}
                    {status.running?.kind === 'author' && same(status.running.target, h)
                      ? '正在更新公开数据'
                      : status.enabled && feed.due > status.now
                        ? '下次 ' + jobTime(status, feed)
                        : jobTime(status, feed)}
                  </p>
                )}
                <Measures
                  items={[
                    ['粉丝', integer(lastSnap(p)?.followers)],
                    ['涨粉', sign(p && change(p, w.dataAt, +days * DAY))],
                    ['帖子', rows.length],
                    ['总浏览', fmt(sum(rows, (x) => x.views))],
                  ]}
                />
                {best ? (
                  <>
                    <h3>{t('最好的一条')}</h3>
                    <MiniPost p={best} />
                    <details>
                      <summary>{t('近期帖子')}</summary>
                      {rows.slice(0, 5).map((post) => (
                        <div key={post.id} className="list-row">
                          <MiniPost p={post} />
                        </div>
                      ))}
                      {rows.length > 5 && (
                        <Next to={'/u/' + h + '?sort=time&window=' + days + '#recent-posts'}>
                          查看全部 {rows.length} 条
                        </Next>
                      )}
                    </details>
                  </>
                ) : (
                  <p className="muted">
                    {status?.running?.kind === 'author' && same(status.running.target, h)
                      ? '首次检索中。采集结束后会在这里显示最新帖子。'
                      : feed?.last?.status === 'failed'
                        ? feed.last.detail
                        : t('暂时没有此账号的可比样本，点击「更新帖子」可检索。')}
                  </p>
                )}
              </div>
            </Box>
          )
        })}
      </div>
    </>
  )
}
function ProfileSettings() {
  const { w, act } = useApp(),
    [email, set] = useState(w.prefs.email || ''),
    [name, edit] = useState(w.me.name)
  const [preview, show] = useState('')
  return (
    <>
      <Header title={t('设置')} sub={t('邮箱、数据和工作区。主题、语言与密度在右上角的显示设置里。')} />
      <div className="stack-lg">
        <Box
          title={t('本地工作区')}
          icon={UserRound}
          extra={
            <A className="link" to="/login">
              {t('切换或添加账号 →')}
            </A>
          }
        >
          <div className="actions">
            <Avatar name={w.me.name} src={w.me.avatar} size={42} />
            <b>@{w.me.handle}</b>
            <input
              aria-label={t('显示名称')}
              style={{ maxWidth: 300 }}
              maxLength={60}
              value={name}
              onChange={(e) => edit(e.target.value)}
            />
            <Button disabled={!name.trim()} onClick={() => act('profile', { name }, '已保存')}>
              {t('保存')}
            </Button>
          </div>
        </Box>
        <CollectionPanel />
        <Data />
        <Box
          title={t('邮件')}
          icon={Mail}
          sub={t('接收自己工作区的周报、每日摘要和重要通知。')}
          extra={
            <Tag tone={w.providers.email ? 'good' : 'plain'}>
              {w.providers.email ? t('已配置 SMTP') : t('尚未配置 SMTP')}
            </Tag>
          }
        >
          <div className="stack">
            <form
              className="actions"
              onSubmit={(e) => {
                e.preventDefault()
                act('prefs', { email }, '邮箱已保存')
              }}
            >
              <input
                type="email"
                maxLength={254}
                placeholder={t('你的邮箱')}
                value={email}
                onChange={(e) => set(e.target.value)}
                style={{ maxWidth: 420 }}
              />
              <Button type="submit">{t('保存邮箱')}</Button>
            </form>
            {(
              [
                ['weekly', '周报（每周一封）', '本周表现和最值得复盘的帖子'],
                ['daily', '每日摘要（每天早上）', '昨天的发帖、热帖和观察名单'],
                ['news', '产品通知', '工作区的重要变更和账号提醒'],
              ] as const
            ).map(([key, title, sub]) => (
              <div key={key} className="between">
                <label className="line">
                  <input
                    type="checkbox"
                    checked={!!w.prefs[key]}
                    disabled={!w.providers.email || !w.prefs.email}
                    onChange={(e) => act('prefs', { [key]: e.target.checked }, '已保存邮件偏好')}
                  />
                  <span>
                    <b>{t(title)}</b>
                    <br />
                    <small className="muted">{t(sub)}</small>
                  </span>
                </label>
                <Button
                  size="sm"
                  onClick={async () => {
                    const { body } = await request<{ body: string }>('digest/' + key)
                    show(body)
                  }}
                >
                  {t('预览')}
                </Button>
              </div>
            ))}
            {preview && <pre>{preview}</pre>}
            <small className="muted">
              {t('需在本地服务配置投递渠道和收件地址后再开启。预览不会发送邮件。')}
            </small>
            <div>
              <Button
                size="sm"
                onClick={() => act('prefs', { weekly: false, daily: false, news: false }, '已关闭邮件订阅')}
              >
                {t('不再接收邮件')}
              </Button>
            </div>
          </div>
        </Box>
        <div className="actions">
          <Next to="/watchlist">{t('观察名单')}</Next>
          <Next to="/wallet">{t('去钱包')}</Next>
          <Next to="/about">{t('关于')}</Next>
          <Next to="/privacy">{t('隐私说明')}</Next>
          <Next to="/guides">{t('运营指南')}</Next>
        </div>
      </div>
    </>
  )
}
export default function Settings() {
  return useLocation().pathname.endsWith('/watchlist') ? <Watchlist /> : <ProfileSettings />
}
