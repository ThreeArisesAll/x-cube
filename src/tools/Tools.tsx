import { lazy, useState } from 'react'
import { useParams } from 'react-router-dom'
import { ArrowRight, ArrowLeft, Coins, ChevronRight } from 'lucide-react'
import { A, useApp, useTitle, t, useQuery, NoData } from '../core'
import { Box, Button, Header, Tag, Avatar } from '../components/ui'
import { Lookup } from '../components/AI'
import { byAuthor, sum, original } from '../../shared/analytics'
import { same, slug } from '../../shared/types'
import { catalog, toolUrl } from './catalog'
import { CardPreview, CardMaker, useCardModel } from './Cards'
import { cardAction } from './cardData'
import './tools.css'
const Writing = lazy(() => import('./Writing'))
const Article = lazy(() => import('./Article'))
const TextCard = lazy(() => import('./TextCard'))
const Video = lazy(() => import('./Video'))
type Entry = (typeof catalog)[number]
export function ToolIcon({ item }: { item: Entry }) {
  const [, , , Icon, bg, end, color] = item
  return (
    <span
      className="tool-icon"
      style={{ background: 'linear-gradient(130deg,' + bg + ',' + end + ')', color }}
    >
      <Icon size={25} />
    </span>
  )
}
export function Balance() {
  const { w } = useApp()
  if (!w.me.id)
    return (
      <A className="btn primary sm" to="/login">
        打开本地工作区
      </A>
    )
  return (
    <div className="balance line small">
      <Coins size={15} />
      {t('通用余额')}
      <b>
        {sum(w.ledger, (p) => p.points)} {t('点')}
      </b>{' '}
      ·{' '}
      <A className="link" to="/wallet">
        {t('管理')}
      </A>
    </div>
  )
}
export function ToolIntro({
  id,
  title,
  sub,
  category,
}: {
  id: string
  title: string
  sub: string
  category: string
}) {
  const info = catalog.find((x) => x[0] === id)!
  useTitle(info[1])
  return (
    <div className="intro stack">
      <div className="line muted">
        <ToolIcon item={info} />
        <b>{t(category)}</b>
      </div>
      <h1>{t(title)}</h1>
      <p className="muted">{t(sub)}</p>
      <div className="between">
        <div className="line small">
          <A className="link" to="/tools">
            {t('运营工具')}
          </A>
          <ChevronRight size={14} />
          {t(info[1])}
        </div>
        <Balance />
      </div>
    </div>
  )
}
export function ToolFooter() {
  return (
    <div className="tool-footer stack-sm">
      <b>{t('更多公开数据与指南')}</b>
      <div className="actions muted small">
        {[
          ['X 中文推文榜', '/rankings'],
          ['X 长文榜（中/外文区）', '/rankings/articles'],
          ['X 账号榜', '/rankings/accounts'],
          ['X 日报归档', '/rankings/daily'],
          ['X 运营指南', '/guides'],
          ['X 限流排查清单', '/guides/x-reach-drop-checklist'],
          ['X 翻译插件', '/polyglot'],
          ['X 运营工具', '/tools'],
          ['X 数据 MCP', '/mcp'],
        ].map(([s, to]) => (
          <A key={s} to={to}>
            {t(s)} ↗
          </A>
        ))}
      </div>
    </div>
  )
}
function Directory() {
  return (
    <>
      <Header
        title={t('面向内容创作者的一站式运营工具')}
        sub={t('改写、去 AI 味、出图和看账号，共用一个 X 账号和一份通用点数。')}
        side={<Balance />}
      />
      <div className="stack-lg">
        {[
          ['账号', '第 7 步 · 复盘分享', 0, 7],
          ['媒体', '第 4 步 · 配图', 7, 10],
          ['写作', '第 2 步 · 起草', 10, 14],
        ].map(([title, step, start, end]) => (
          <div className="tool-section stack-sm" key={title}>
            <div className="line gap12">
              <h2>
                {t(String(title))} <span className="small muted">· {t(String(step))}</span>
              </h2>
              <hr className="grow" />
            </div>
            <div className="cols-3 tool-grid">
              {catalog.slice(+start, +end).map((item) => {
                const [id, name, description, , , , , badge] = item
                return (
                  <A className="box tool-box" to={toolUrl(id)} key={id}>
                    <div className="line gap12">
                      <ToolIcon item={item} />
                      <h3>{t(name)}</h3>
                      {badge && <Tag tone={badge === '新' ? '' : 'pink'}>{badge}</Tag>}
                    </div>
                    <p>{t(description)}</p>
                    <footer className="between">
                      <Tag tone="plain">
                        {id.startsWith('account-')
                          ? t('基础版免费')
                          : id === 'textcard'
                            ? '免费 · 不用登录'
                            : ['rewrite-text', 'de-ai', 'hot-playbook', 'polyglot'].includes(id)
                              ? 'SuperGrok 订阅内'
                              : '免费'}
                      </Tag>
                      <span className="line gap4 small">
                        {t('查看详情')}
                        <ArrowRight size={14} />
                      </span>
                    </footer>
                  </A>
                )
              })}
            </div>
          </div>
        ))}
        <ToolFooter />
      </div>
    </>
  )
}
const explain: Record<string, string> = {
  chart: '根据发帖节奏、触达、互动、相对爆发和体检情况绘制五维图，基于当前工作区记录计算。',
  orbit: '从回复、引用、提及中识别互动对象，按权重 2、3、1 累计排列。没有采集到的互动不参与。',
  duel: '将两个账号的发帖频率、中位浏览、最高倍数、互动率和夜间发帖比例转换为百分制，比较五项平均差值。',
  persona: '按近 30 天已采集的原创或引用帖统计发帖节奏、活跃时段及互动，综合得到人格卡。',
  valuation: '参考最近中位浏览和互动率换算示意区间，仅用于自己的内容复盘，不是商业报价或交易建议。',
  hits: '按浏览量和收藏表现，从已收录的原创或引用里选择最多六条代表作。',
  cards: '卡片库会按账号数据展示可生成的卡片、预览和解锁条件。',
}
function AccountTool({ item }: { item: Entry }) {
  const { w } = useApp(),
    [q] = useQuery(),
    key = item[0].split('-')[1],
    isDuel = key === 'duel',
    isLibrary = key === 'cards'
  const [opened, show] = useState(false),
    [value, set] = useState(q.get('handle') || '')
  const others = w.people.filter((p) => !same(p.handle, w.me.handle)),
    h = value ? slug(value) : others[0]?.handle || ''
  const model = useCardModel(isLibrary ? 'week' : key, h)
  const count = byAuthor(w.posts, w.me.handle).filter(original).length
  useTitle(item[1])
  return (
    <div className="stack-lg">
      <A className="line link" to="/tools">
        <ArrowLeft size={15} />
        {t('运营工具')}
      </A>
      <div className="account-tool box">
        <div className="stack-lg">
          <div className="line gap12">
            <ToolIcon item={item} />
            <h1>{isDuel ? t('X 账号双人合盘 PK：测测你和他的五维契合度与战力对比') : t(item[1])}</h1>
          </div>
          <p className="base muted">{t(item[2])}</p>
          {isLibrary ? (
            <div className="stack">
              <div className="actions">
                <A to="/account?tab=cards" className="btn primary big">
                  {t('去生成')}
                  <ArrowRight />
                </A>
              </div>
              <div className="actions">
                {catalog.slice(0, 6).map(([id, name]) => (
                  <A className="btn sm" to={toolUrl(id)} key={id}>
                    {name}
                  </A>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="account-mini line">
                <Avatar name={w.me.name} src={w.me.avatar} size={44} />
                <div className="grow">
                  <b>@{w.me.handle}</b>
                  <div className="muted small">
                    {isDuel ? t('你的账号') : '样本准备 · ' + count + ' 条原创与引用'}
                  </div>
                </div>
                {isDuel && (
                  <>
                    <b>VS</b>
                    <div className="grow right">
                      <b>{value ? '@' + h : t('对比账号')}</b>
                    </div>
                  </>
                )}
              </div>
              {isDuel && (
                <>
                  <label className="field">
                    {t('输入对手或好友的 X 用户名')}
                    <input
                      value={value}
                      onChange={(e) => set(e.target.value)}
                      placeholder={t('例如 @elonmusk 或 @leo_xiaolei')}
                    />
                  </label>
                  {value && !others.some((p) => same(p.handle, h)) && (
                    <Lookup account={h} label={t('从公开 X 搜索补充对手数据')} />
                  )}
                  <div className="stack-sm">
                    <b>{t('一键挑战同频创作者')}</b>
                    <div className="actions">
                      {others.slice(0, 6).map((p) => (
                        <Button
                          key={p.handle}
                          size="sm"
                          onClick={() => {
                            set(p.handle)
                            show(true)
                          }}
                        >
                          <Avatar name={p.name} src={p.avatar} size={22} />@{p.handle}
                        </Button>
                      ))}
                    </div>
                  </div>
                </>
              )}
              <div className="actions">
                <Button
                  tone="primary"
                  size="big"
                  onClick={() => show(true)}
                  disabled={!!model.lock || (isDuel && !value)}
                >
                  {cardAction[key]}
                </Button>
                {model.lock && <span className="small muted">{model.lock}</span>}
              </div>
            </>
          )}
        </div>
        <div className="example-card">
          {isDuel && model.lock ? (
            <p className="muted">{model.lock}</p>
          ) : (
            <CardPreview small model={model} index={key === 'orbit' ? 2 : key === 'hits' ? 4 : 0} />
          )}
          <small>{t('版式预览')}</small>
        </div>
      </div>
      <div className="cols-2">
        <Box title={t('制作依据')}>{explain[key]}</Box>
        <Box title={t('价格')}>{t('基础版与高清导出均可在本机使用。')}</Box>
      </div>
      {opened && <CardMaker kind={key} opponent={h} close={() => show(false)} />}
      <ToolFooter />
    </div>
  )
}
export default function Tools() {
  const { id } = useParams()
  if (!id) return <Directory />
  const item = catalog.find((x) => x[0] === id)
  if (!item) return <NoData>{t('未找到工具')}</NoData>
  if (['hot-playbook', 'rewrite-text', 'de-ai'].includes(id)) return <Writing id={id} />
  if (id === 'article-to-image') return <Article id={id} />
  if (id === 'textcard') return <TextCard />
  if (id === 'statechart-video') return <Video id={id} />
  if (id.startsWith('account-') || id === 'my-cards') return <AccountTool item={item} />
  return <Directory />
}
