import { useEffect, useState } from 'react'
import { useParams, useLocation } from 'react-router-dom'
import { A, useApp, t, useGo, useQuery, sign, fmt, md, DAY, request, useTitle } from '../core'
import { Box, Header, Button, Modal, Tag, Avatar, Segments, CopyButton, Next } from '../components/ui'
import {
  Users,
  UserPlus,
  Plus,
  Trophy,
  Crown,
  Settings,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
} from 'lucide-react'
import { byAuthor, change, lastSnap, original, multiple, sum } from '../../shared/analytics'
import { same, weekKey, dayAt } from '../../shared/types'
import type { Group } from '../../shared/types'
import { MiniPost } from '../components/Post'
import './community.css'
function Form({ group, close }: { group?: Group; close?: () => void }) {
  const { act } = useApp(),
    go = useGo()
  const [name, set] = useState(group?.name || ''),
    [slogan, edit] = useState(group?.slogan || ''),
    [link, url] = useState(group?.link || ''),
    [busy, wait] = useState(false)
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault()
        wait(true)
        const g = await act<Group>(
          group ? 'group' : 'group-new',
          { id: group?.id, name, slogan, link, action: 'update' },
          group ? '小组信息已保存' : '小组已建好',
        )
        wait(false)
        if (g) go('/groups/' + g.id)
        else if (g === null) close?.()
      }}
    >
      <label className="field">
        {t('小组名称')}
        <input
          required
          minLength={2}
          maxLength={20}
          value={name}
          onChange={(e) => set(e.target.value)}
          placeholder={t('例如：中文 AI 创作者互助组（2–20 字）')}
        />
      </label>
      <label className="field">
        {t('一句话口号（选填）')}
        <input
          value={slogan}
          maxLength={40}
          onChange={(e) => edit(e.target.value)}
          placeholder={t('例如：每天发一条，一起看到 1 万粉（40 字内）')}
        />
      </label>
      <label className="field">
        {t('X 列表或群链接（选填）')}
        <input
          value={link}
          type="url"
          maxLength={500}
          onChange={(e) => url(e.target.value)}
          placeholder={t('https://x.com/i/lists/… 或 t.me / discord.gg')}
        />
      </label>
      <p className="muted small">{t('组名、口号和群链接对打开小组的本机工作区可见。')}</p>
      <Button type="submit" tone="primary" busy={busy} disabled={name.trim().length < 2}>
        {group ? t('保存修改') : t('立即建组')}
      </Button>
    </form>
  )
}
function Join({ id }: { id: string }) {
  const { act, w } = useApp()
  const [info, load] = useState<{ name: string; group: { name: string; slogan: string; count: number } }>(),
    [error, fail] = useState('')
  useEffect(() => {
    request<typeof info>('invitation/' + encodeURIComponent(id))
      .then((r) => {
        if (!r?.group) fail('没有找到小组。')
        else load(r)
      })
      .catch((e) => fail(e.message))
  }, [id])
  return (
    <Box title={info?.group.name || '小组邀请'} icon={Users}>
      <div className="stack">
        {error || !info ? (
          <span>{error || '正在查找小组…'}</span>
        ) : (
          <>
            <p>
              {info.name} {t('邀请你加入「')}
              {info.group.name}」· {info.group.count} {t('人')}
            </p>
            <p>{info.group.slogan}</p>
            <div className="actions">
              <Button tone="primary" onClick={() => act('group', { id, action: 'join' }, '已加入小组')}>
                {t('以 @')}
                {w.me.handle} {t('加入')}
              </Button>
              <A className="btn" to={'/login?group=' + id}>
                {t('使用另一个本地账号')}
              </A>
            </div>
          </>
        )}
        <Next to="/groups">{t('回到我的小组')}</Next>
      </div>
    </Box>
  )
}
function Room({ g }: { g: Group }) {
  const { w, act } = useApp(),
    go = useGo(),
    [q, patch] = useQuery(),
    [modal, set] = useState(''),
    [reason, edit] = useState('')
  const period = q.get('period') || '7d',
    metric = q.get('metric') || 'views',
    num = Math.max(1, Math.min(520, Math.floor(Number(q.get('back')) || 1)))
  const weekly = period === 'week',
    at = weekly ? dayAt(weekKey(w.dataAt)) - (num - 1) * 7 * DAY - 1 : w.dataAt
  const span = period === '24h' ? DAY : period === '30d' ? 30 * DAY : 7 * DAY
  const people = w.members.filter((p) => g.members.includes(p.id)),
    owner = w.me.id === g.leader,
    link = w.origin + '/g/' + g.id
  const rows = people
    .map((member) => {
      const p = w.people.find((p) => same(p.handle, member.handle)),
        rows = byAuthor(w.posts, member.handle).filter((r) => original(r) && r.at <= at && r.at > at - span)
      const growth = p ? change(p, at, span) : null,
        views = sum(rows, (x) => x.views),
        count = rows.length,
        hits = rows.filter((x) => (multiple(x, w.dataAt, false) || 0) >= 2).length,
        bookmarks = sum(rows, (x) => x.bookmarks)
      const value =
        metric === 'growth'
          ? growth
          : metric === 'hits'
            ? hits
            : metric === 'posts'
              ? count
              : metric === 'saves'
                ? bookmarks
                : views
      return { member, rows, p, growth, views, count, hits, bookmarks, value }
    })
    .sort((a, b) => (b.value ?? -1e9) - (a.value ?? -1e9))
  const posts = rows.flatMap((r) => r.rows).sort((a, b) => (b.views || 0) - (a.views || 0))
  return (
    <div className="stack-lg">
      <div className="between">
        <A className="link" to="/groups">
          {t('← 我的小组')}
        </A>
        <div className="actions">
          <CopyButton label={t('复制邀请链接')} value={link} />
          {owner ? (
            <Button onClick={() => set('edit')} size="sm">
              <Settings />
              {t('管理小组')}
            </Button>
          ) : (
            <>
              <Button size="sm" onClick={() => set('report')}>
                {t('举报')}
              </Button>
              <Button size="sm" onClick={() => set('leave')}>
                {t('退出小组')}
              </Button>
            </>
          )}
        </div>
      </div>
      <section className="community-hero">
        <div className="stack-sm">
          <Tag>
            {t('创作者小组 ·')} {people.length} {t('人')}
          </Tag>
          <h1>{g.name}</h1>
          <p>{g.slogan || '比涨粉、比爆款，一起复盘每周的创作表现。'}</p>
          <div className="actions">
            <Button tone="primary" onClick={() => set('invite')}>
              <UserPlus />
              {t('邀请朋友')}
            </Button>
            {g.link && (
              <a className="btn" target="_blank" rel="noreferrer" href={g.link}>
                {t('打开社群链接 ↗')}
              </a>
            )}
          </div>
        </div>
        <Users size={90} strokeWidth={1.2} />
      </section>
      <Box
        title={t('小组天梯榜')}
        icon={Trophy}
        extra={
          <Segments
            items={{ '24h': '24 小时', '7d': '7 天', '30d': '30 天', week: '定格周榜' }}
            value={period}
            onChange={(period) => patch({ period })}
          />
        }
      >
        <div className="stack">
          <div className="between">
            <Segments
              items={{ views: '总曝光', growth: '涨粉', hits: '爆款数', posts: '发帖数', saves: '收藏' }}
              value={metric}
              onChange={(metric) => patch({ metric })}
            />
            {weekly && (
              <div className="line">
                <Button
                  size="xs"
                  aria-label={t('更早一周')}
                  onClick={() => patch({ back: String(num + 1) })}
                >
                  <ChevronLeft />
                </Button>
                {md(at - span + 1)} – {md(at)}
                <Button
                  size="xs"
                  disabled={num <= 1}
                  aria-label={t('后一周')}
                  onClick={() => patch({ back: String(num - 1) })}
                >
                  <ChevronRight />
                </Button>
              </div>
            )}
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {['名次', '成员', '粉丝', '净增粉丝', '发帖', '爆款', '曝光', '收藏'].map((s) => (
                    <th key={s}>{t(s)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ member: m, p, growth, views, count, hits, bookmarks }, i) => (
                  <tr key={m.id}>
                    <td>
                      <Tag tone={i === 0 ? 'warn' : 'plain'}>{i + 1}</Tag>
                    </td>
                    <td>
                      <A className="line" to={'/u/' + m.handle}>
                        <Avatar name={m.name} src={m.avatar} size={26} />
                        {m.name} {m.id === g.leader && <Crown size={14} />}
                      </A>
                    </td>
                    <td>{fmt(lastSnap(p)?.followers)}</td>
                    <td>{sign(growth)}</td>
                    <td>{count}</td>
                    <td>{hits}</td>
                    <td>{fmt(views)}</td>
                    <td>{fmt(bookmarks)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="small muted">
            {t('爆款按超过作者中位浏览 2 倍统计。缺少快照时显示「—」。历史榜以本机收录的数据为准。')}
          </p>
        </div>
      </Box>
      <Box icon={CalendarDays} title={t('小组精选帖子')} flat>
        {posts.length ? (
          posts.slice(0, 8).map((p) => (
            <div key={p.id} className="list-row">
              <MiniPost p={p} />
            </div>
          ))
        ) : (
          <div className="empty">{t('本期还没有帖子')}</div>
        )}
      </Box>
      <Box title={t('小组成员')} icon={Users} flat>
        {people.map((m) => (
          <div className="between list-row" key={m.id}>
            <div className="line">
              <Avatar name={m.name} src={m.avatar} />
              <A to={'/u/' + m.handle}>@{m.handle}</A>
              {m.id === g.leader && <Tag>{t('组长')}</Tag>}
            </div>
            {owner && m.id !== g.leader && (
              <div className="actions">
                {['转让组长', '移出小组'].map((s, i) => (
                  <Button
                    size="sm"
                    key={s}
                    onClick={() => {
                      if (confirm('确认对 @' + m.handle + ' 执行「' + s + '」？'))
                        act(
                          'group',
                          { id: g.id, action: i ? 'remove' : 'transfer', member: m.id },
                          '小组已更新',
                        )
                    }}
                  >
                    {s}
                  </Button>
                ))}
              </div>
            )}
          </div>
        ))}
      </Box>
      {modal === 'invite' && (
        <Modal title={t('邀请朋友加入')} close={() => set('')}>
          <div className="stack">
            <p>{t('邀请链接只能在本机工作区打开。')}</p>
            <pre>{link}</pre>
            <CopyButton value={link} />
            <A to={'/login?group=' + g.id} className="link">
              {t('用另一个账号加入 →')}
            </A>
          </div>
        </Modal>
      )}
      {modal === 'edit' && (
        <Modal title={t('管理小组')} close={() => set('')}>
          <Form group={g} close={() => set('')} />
          <hr style={{ marginBlock: 18 }} />
          <Button tone="danger" onClick={() => set('leave')}>
            {t('解散小组')}
          </Button>
        </Modal>
      )}
      {modal === 'leave' && (
        <Modal title={owner ? t('确认解散小组？') : t('确认退出小组？')} close={() => set('')}>
          <div className="stack">
            <p>
              {owner
                ? t('解散后成员列表和邀请链接都会失效，不会删除原有帖子。')
                : t('退出后可以使用邀请链接再次加入。')}
            </p>
            <Button
              tone="danger"
              onClick={async () => {
                const r = await act('group', { id: g.id, action: owner ? 'dissolve' : 'leave' })
                if (r !== undefined) go('/groups')
              }}
            >
              {t('确认')}
            </Button>
          </div>
        </Modal>
      )}
      {modal === 'report' && (
        <Modal title={t('提交本地举报')} close={() => set('')}>
          <div className="stack">
            <textarea value={reason} onChange={(e) => edit(e.target.value)} />
            <Button
              tone="primary"
              disabled={!reason.trim()}
              onClick={async () => {
                await act('group', { id: g.id, action: 'report', reason }, '已提交本机管理员')
                set('')
              }}
            >
              {t('提交')}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  )
}
export default function Groups() {
  const { w } = useApp(),
    { id } = useParams(),
    newGroup = useLocation().pathname.endsWith('/new'),
    group = w.groups.find((g) => g.id === id)
  useTitle(newGroup ? '建一个小组' : group?.name || '我的小组')
  if (newGroup)
    return (
      <div className="stack-lg narrow">
        <A to="/groups" className="link">
          {t('← 回到我的小组')}
        </A>
        <Box title={t('建一个小组')} icon={Users}>
          <Form />
        </Box>
      </div>
    )
  if (id) return group ? <Room g={group} /> : <Join id={id} />
  return (
    <>
      <Header
        title={t('我的小组')}
        sub={t('拉朋友建组比涨粉、比爆款、看每周定格周榜。打开小组链接后可加入小组。')}
        side={
          <A className="btn primary" to="/groups/new">
            <Plus />
            {t('建一个组')}
          </A>
        }
      />
      {!w.groups.length ? (
        <Box flat>
          <div className="empty">
            <Users />
            <strong>{t('还没有加入任何小组')}</strong>
            {t('自己建一个组拉朋友进来，或打开朋友发来的组链接加入。')}
            <A className="btn primary" to="/groups/new">
              {t('建一个组')}
            </A>
          </div>
        </Box>
      ) : (
        <div className="cols-3">
          {w.groups.map((g) => (
            <A className="box box-pad stack" key={g.id} to={'/groups/' + g.id}>
              <div className="between">
                <h2>{g.name}</h2>
                <Tag>{g.leader === w.me.id ? t('我创建的') : t('我加入的')}</Tag>
              </div>
              <p className="muted">{g.slogan}</p>
              <div className="between">
                <span>
                  {g.members.length} {t('位成员')}
                </span>
                <span className="link">{t('进入小组 →')}</span>
              </div>
            </A>
          ))}
        </div>
      )}
    </>
  )
}
