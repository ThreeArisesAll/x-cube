import { useState, useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import {
  A,
  t,
  useApp,
  useTitle,
  request,
  useJob,
  notify,
  integer,
  sign,
  dateKey,
  clock,
  DAY,
} from '../core'
import { Button, Tag, Box, Fold, Segments, Modal, CopyButton, Next, Header } from '../components/ui'
import {
  Gift,
  Coins,
  Image,
  PenLine,
  Users,
  ClipboardCheck,
  Wallet,
  BookOpen,
  ShieldCheck,
  Globe,
  Video,
} from 'lucide-react'
import type { Reward } from '../../shared/types'
import { sum } from '../../shared/analytics'
import { Checkin, Promo } from './Home'
import { Measures } from './Details'
import { CardMaker } from '../tools/Cards'
import './community.css'
function Referral() {
  const { w } = useApp(),
    [poster, open] = useState(false)
  const link = w.origin + '/i/' + w.me.code,
    points = w.ledger.filter((e) => e.reason.startsWith('邀请 @'))
  return (
    <div className="stack-lg">
      <section className="community-hero">
        <div className="stack-sm">
          <Tag>{t('邀请有礼')}</Tag>
          <h1>{t('邀请朋友，各得 20 点')}</h1>
          <p>
            {t(
              '朋友使用你的链接创建工作区并接入自己的公开帖子，双方各得 20 个本地积分。奖励仅在本机工作区内有效。',
            )}
          </p>
        </div>
        <span className="prize">{t('+20 点')}</span>
      </section>
      <Box title={t('我的邀请码')} icon={Gift}>
        <div className="stack">
          <div className="between">
            <strong className="ref-code">{w.me.code}</strong>
            <span>
              {t('剩余奖励名额')} {Math.max(0, 10 - w.referred.length)} {t('/ 10 个')}
            </span>
          </div>
          <label className="field">
            {t('邀请链接')}
            <input value={link} readOnly onFocus={(e) => e.currentTarget.select()} />
          </label>
          <div className="actions">
            <CopyButton label={t('复制邀请链接')} className="primary" value={link} />
            <Button size="sm" onClick={() => open(true)}>
              <Image />
              {t('生成邀请海报')}
            </Button>
          </div>
          <p className="small muted">{t('链接仅在提供此服务的电脑上有效，不会向任何人自动发送。')}</p>
        </div>
      </Box>
      <Box title={t('怎么算')} sub={t('本地积分自动入账，无需手动领取。')} icon={Coins}>
        <div className="cols-3">
          {[
            ['朋友用你的链接打开', '使用未绑定过的用户名创建工作区。'],
            ['他接入账号', '导入至少一条本人帖子或更新公开数据。'],
            ['双方获得奖励', '各得 20 点，只发放一次。'],
          ].map(([h, s], i) => (
            <div className="inset stack-xs" key={h}>
              <Tag>0{i + 1}</Tag>
              <h2>{h}</h2>
              <p>{s}</p>
            </div>
          ))}
        </div>
      </Box>
      <Box title={t('我的战绩')} icon={Users}>
        <Measures
          items={[
            ['已邀请', w.referred.length + ' 人'],
            ['已接入', points.length + ' 人'],
            ['累计拿到', sum(points, (x) => x.points) + ' 点'],
          ]}
        />
      </Box>
      <Box title={t('邀请记录')} flat>
        {w.referred.map((r) => (
          <div className="between list-row" key={r.id}>
            <b>
              {r.name} @{r.handle}
            </b>
            <span>{dateKey(r.created)}</span>
            <Tag>
              {points.some((p) => p.reason.includes('@' + r.handle + ' ')) ? t('已接入') : t('等待接入')}
            </Tag>
          </div>
        ))}
        {!w.referred.length && (
          <div className="empty">
            <Users />
            {t('还没有人用你的链接加入')}
            <CopyButton label={t('复制邀请链接')} value={link} />
          </div>
        )}
      </Box>
      <Promo />
      <Fold title={t('活动规则')}>
        {t(
          '只有创建新工作区时才能绑定邀请人。每位受邀人只能绑定一次。积分与 X 账户、官方钱包和现金均无关联。',
        )}
      </Fold>
      {poster && <CardMaker kind="invite" close={() => open(false)} />}
    </div>
  )
}
const rewardTypes = [
  [
    '短内容',
    '100 点',
    '一条帖子或一组图文，说明你用它完成了什么。',
    ['LinkedIn', 'Threads', 'Bluesky', 'Mastodon', 'Reddit', '即刻', '小红书'],
    Globe,
  ],
  [
    '长文',
    '500 点',
    '正文至少 1,200 个中文字，或 600 个英文词。',
    ['Dev.to', 'Medium', 'Hashnode', 'Substack', '掘金', '知乎', '公众号', '少数派', 'CSDN', '自有博客等'],
    BookOpen,
  ],
  ['视频', '1000 点', '至少 3 分钟，包含实际操作画面。', ['YouTube', 'B 站'], Video],
] as const
function Review() {
  const { act, w } = useApp(),
    [data, set] = useState<{
      submissions: (Reward & { user: string; handle: string })[]
      reports: { reason: string; at: number; group: string }[]
    }>()
  const [target, open] = useState<Reward & { user: string }>(),
    [ratio, score] = useState('1'),
    [feedback, edit] = useState('')
  useEffect(() => {
    if (w.me.owner)
      request<typeof data>('review')
        .then(set)
        .catch((e) => notify(e.message))
  }, [w])
  if (!w.me.owner || !data) return null
  return (
    <Fold title={'本地投稿审核 · ' + data.submissions.length + ' 条待处理'}>
      {!data.submissions.length ? (
        <p>{t('没有待审核稿件。')}</p>
      ) : (
        data.submissions.map((r) => (
          <div className="between list-row" key={r.id}>
            <a className="link" href={r.url} target="_blank" rel="noreferrer">
              {r.author} · {r.kind}　{t('查看链接 ↗')}
            </a>
            <span>@{r.handle}</span>
            <Button size="sm" onClick={() => open(r)}>
              {t('审核')}
            </Button>
          </div>
        ))
      )}
      {!!data.reports.length && (
        <>
          <h3>{t('小组反馈')}</h3>
          {data.reports.map((r) => (
            <p className="list-row" key={r.at}>
              {dateKey(r.at)} · {r.group} · {r.reason}
            </p>
          ))}
        </>
      )}
      {target && (
        <Modal title={t('审核投稿')} close={() => open(undefined)}>
          <div className="stack">
            <b>
              {target.kind} · {target.author}
            </b>
            <a className="link" href={target.url} target="_blank" rel="noreferrer">
              {target.url}
            </a>
            <Segments
              value={ratio}
              items={{ '0': '退回', '0.5': '50%', '1': '100%', '1.5': '150%' }}
              onChange={score}
            />
            <textarea
              value={feedback}
              maxLength={400}
              onChange={(e) => edit(e.target.value)}
              placeholder={t('反馈意见（选填）')}
            />
            <Button
              tone="primary"
              onClick={async () => {
                const v = await act(
                  'review',
                  { id: target.id, user: target.user, ratio: +ratio, feedback },
                  '已完成本地审核',
                )
                if (v !== undefined) {
                  open(undefined)
                  edit('')
                }
              }}
            >
              {t('确认审核')}
            </Button>
          </div>
        </Modal>
      )}
    </Fold>
  )
}
function Rewards() {
  const { w } = useApp(),
    [done, set] = useState(false),
    { busy, run, error } = useJob(),
    { reload } = useApp()
  const month = dateKey().slice(0, 7),
    earned = sum(
      w.ledger.filter((e) => e.reason.startsWith('投稿奖励') && dateKey(e.at).startsWith(month)),
      (e) => e.points,
    )
  const disclosure =
    '本内容介绍 X 创意工坊本地版，作者将获得本地积分奖励。我的邀请链接为 ' +
    w.origin +
    '/i/' +
    w.me.code +
    '（邀请码 ' +
    w.me.code +
    '）。'
  return (
    <div className="stack-lg">
      <section className="community-hero">
        <div className="stack">
          <Tag tone="pink">{t('社区奖励 · 新')}</Tag>
          <h1>{t('写一篇介绍我们的内容，拿点数')}</h1>
          <p>
            {t(
              '把实际使用体验发布在 X 以外的平台，在这里登记作品链接。正面和负面意见都欢迎，审核和积分只在本机完成。',
            )}
          </p>
          <div className="actions">
            <a href="#submit" className="btn primary">
              {t('提交投稿')}
            </a>
            <a href="#rules" className="link">
              {t('查看完整规则')}
            </a>
          </div>
        </div>
        <span className="prize">{t('最高 1500 点')}</span>
      </section>
      <div className="stack-sm">
        <h2>{t('写什么、给多少')}</h2>
        <p className="muted">{t('审核时可按质量给这一档的 50%、100% 或 150%。')}</p>
        <div className="cols-3 reward-tiles">
          {rewardTypes.map(([name, amount, desc, platforms, I]) => (
            <Box key={name} title={name} icon={I} extra={<b className="accent">{amount}</b>}>
              <div className="stack-sm">
                <p>{desc}</p>
                <div className="actions">
                  {platforms.map((p) => (
                    <Tag key={p} tone="plain">
                      {p}
                    </Tag>
                  ))}
                </div>
              </div>
            </Box>
          ))}
        </div>
      </div>
      <Box title={t('提交投稿')} icon={PenLine} id="submit">
        <form
          className="submission-fields"
          onSubmit={(e) => {
            e.preventDefault()
            const f = e.currentTarget,
              v = new FormData(f)
            run(async () => {
              await request('action/reward', {
                url: v.get('url'),
                author: v.get('author'),
                date: v.get('date'),
                disclosed: v.has('disclosed'),
                original: v.has('original'),
              })
              await reload()
              f.reset()
              set(true)
              notify('已提交到本地待审核列表')
            })
          }}
        >
          <label className="field">
            {t('内容链接')}
            <input required type="url" name="url" placeholder="https://" />
            <small>{t('贴完整网址，不要用短链接。确认正文已包含奖励披露和专属邀请链接。')}</small>
          </label>
          <label className="field">
            {t('你在这个平台的署名')}
            <input required name="author" maxLength={80} />
            <small>{t('应与作品页面上的署名一致。')}</small>
          </label>
          <label className="field">
            {t('发布日期')}
            <input type="date" required name="date" min={dateKey(Date.now() - DAY * 29)} max={dateKey()} />
            <small>{t('只收最近 30 天内发布的内容。')}</small>
          </label>
          <label className="line">
            <input required type="checkbox" name="disclosed" />
            {t('我已在内容里写明，作者因此获得点数')}
          </label>
          <label className="line">
            <input required name="original" type="checkbox" />
            {t('内容是我原创的')}
          </label>
          <div className="actions">
            <Button type="submit" tone="primary" busy={busy}>
              {t('提交')}
            </Button>
            {done && <Tag tone="good">{t('已提交到本机审核')}</Tag>}
            {error && <span className="bad">{error}</span>}
          </div>
        </form>
      </Box>
      <Box title={t('我的投稿')} icon={ClipboardCheck} id="mine">
        <Measures
          items={[
            ['本月已得', earned + ' 点'],
            ['本月还能拿', Math.max(0, 2000 - earned) + ' 点'],
            ['待审核', w.rewards.filter((r) => r.status === '待审核').length + ' 篇'],
          ]}
        />
        {!w.rewards.length ? (
          <div className="empty">{t('还没有投稿')}</div>
        ) : (
          w.rewards.map((r) => (
            <div className="between list-row" key={r.id}>
              <a className="link" href={r.url} target="_blank" rel="noreferrer">
                {r.author} · {r.date} ↗
              </a>
              <span>
                {r.kind} · {r.feedback}
              </span>
              <Tag>
                {r.status} · {r.points} {t('点')}
              </Tag>
            </div>
          ))
        )}
      </Box>
      <Box title={t('必须写明你会获得点数')} icon={ShieldCheck}>
        <div className="stack-sm">
          <p>{t('把下面的披露放进正文或视频简介中。不能添加链接的平台可以写出邀请码。')}</p>
          <p className="inset">{disclosure}</p>
          <div>
            <CopyButton value={disclosure} label={t('复制这句话')} />
          </div>
        </div>
      </Box>
      <Box title={t('完整规则')} id="rules">
        <ol className="stack-sm">
          <li>{t('内容需原创并公开可查，署名一致，包含清晰的奖励披露。')}</li>
          <li>{t('不收 X 平台链接，不计点赞、关注、转发等互动。相同链接不能重复获奖。')}</li>
          <li>{t('每个自然月累计上限 2,000 点，仅由本机管理员核对。退回后可以修改重投。')}</li>
          <li>{t('本地积分没有现金价值，不影响原网站账号。')}</li>
        </ol>
      </Box>
      <Review />
    </div>
  )
}
function Ledger() {
  const { w } = useApp(),
    [filter, set] = useState('全部')
  const entries = w.ledger.filter((row) => filter === '全部' || row.reason.includes(filter))
  return (
    <>
      <Header title={t('我的钱包')} sub={t('本机积分与领取记录，所有工具均不设会员门槛。')} />
      <div className="stack-lg">
        <Box title={t('通用余额')} icon={Wallet} extra={<Next to="/tools">{t('去使用工具')}</Next>}>
          <strong style={{ fontSize: 36, lineHeight: 1.5 }}>
            {integer(sum(w.ledger, (e) => e.points))} {t('点')}
          </strong>
          <p className="muted">{t('本机积分不关联原站余额，不支持充值、提现或转移。')}</p>
        </Box>
        <div className="cols-3">
          {[
            ['每日签到', '/wallet#checkin'],
            ['邀请有礼', '/referral'],
            ['创作者奖励', '/rewards'],
          ].map(([name, to]) => (
            <A className="box box-pad line" key={name} to={to}>
              <Gift size={17} />
              <b>{name} →</b>
            </A>
          ))}
        </div>
        <Checkin />
        <Box
          title={t('点数流水')}
          icon={Coins}
          extra={
            <Segments
              style="small"
              value={filter}
              items={{ 全部: '全部', 签到: '签到', 邀请: '邀请', 投稿: '投稿' }}
              onChange={set}
            />
          }
          flat
        >
          {entries.map((r, i) => (
            <div className="between list-row" key={i}>
              <span className="subtle small">
                {dateKey(r.at)} {clock(r.at)}
              </span>
              <b>{r.reason}</b>
              <b className="good">
                {sign(r.points)} {t('点')}
              </b>
            </div>
          ))}
          {!entries.length && <div className="empty">{t('暂无记录')}</div>}
        </Box>
      </div>
    </>
  )
}
export default function Community() {
  const path = useLocation().pathname
  useTitle(path.endsWith('/rewards') ? '创作者奖励' : path.endsWith('/referral') ? '邀请有礼' : '我的钱包')
  return path.endsWith('/rewards') ? <Rewards /> : path.endsWith('/referral') ? <Referral /> : <Ledger />
}
