import { lazy, useState } from 'react'
import { useParams } from 'react-router-dom'
import { ArrowRight, ArrowLeft, ChevronRight } from 'lucide-react'
import { A, useApp, useTitle, t, useQuery } from '../core'
import { Box, Button, Avatar } from '../components/ui'
import { Lookup } from '../components/AI'
import { byAuthor, original } from '../../shared/analytics'
import { same, slug } from '../../shared/types'
import { catalog, studioToolsUrl, toolUrl } from './catalog'
import { CardPreview, CardMaker, useCardModel } from './Cards'
import { cardAction } from './cardData'
import './tools.css'
const Writing = lazy(() => import('./Writing'))
const Article = lazy(() => import('./Article'))
const TextCard = lazy(() => import('./TextCard'))
const Video = lazy(() => import('./Video'))
type Entry = (typeof catalog)[number]
export function ToolIcon({ id }: { id: Entry[0] }) {
  const Icon = catalog.find((item) => item[0] === id)![3]
  return (
    <span className="tool-icon">
      <Icon size={21} />
    </span>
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
        <ToolIcon id={info[0]} />
        <b>{t(category)}</b>
      </div>
      <h1>{t(title)}</h1>
      <p className="muted">{t(sub)}</p>
      <div className="line small">
        <A className="link" to={studioToolsUrl}>
          {t('运营工具')}
        </A>
        <ChevronRight size={14} />
        {t(info[1])}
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
          ['运营工具', studioToolsUrl],
          ['X 数据 MCP', '/settings?tab=mcp'],
        ].map(([s, to]) => (
          <A key={s} to={to}>
            {t(s)} ↗
          </A>
        ))}
      </div>
    </div>
  )
}
const explain: Record<string, string> = {
  chart: '根据发帖节奏、触达、互动、相对爆发和体检情况绘制五维图，基于当前工作区记录计算。',
  orbit: '从回复、引用、提及中识别互动对象，按权重 2、3、1 累计排列。没有采集到的互动不参与。',
  duel: '将两个账号的发帖频率、中位浏览、最高倍数、互动率和夜间发帖比例转换为百分制，比较五项平均差值。',
  persona: '按近 30 天已采集的原创或引用帖统计发帖节奏、活跃时段及互动，综合得到人格卡。',
  valuation: '参考最近中位浏览和互动率换算示意区间，仅用于自己的内容复盘，不是商业报价或交易建议。',
  hits: '按浏览量和收藏表现，从已收录的原创或引用里选择最多六条代表作。',
  cards: '卡片库按账号数据展示可生成的卡片、预览和所需数据。',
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
      <A className="line link" to={studioToolsUrl}>
        <ArrowLeft size={15} />
        {t('运营工具')}
      </A>
      <div className="account-tool box">
        <div className="stack-lg">
          <div className="line gap12">
            <ToolIcon id={item[0]} />
            <h1>{t(item[1])}</h1>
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
                {catalog
                  .filter(([id]) => id.startsWith('account-'))
                  .map(([id, name]) => (
                    <A className="btn sm" to={toolUrl(id)} key={id}>
                      {t(name)}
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
        <Box title={t('制作依据')}>{t(explain[key])}</Box>
        <Box title={t('导出图片')}>
          {t('可在本机下载标准或高清 PNG，分辨率分别为 1080 × 1440 和 2160 × 2880。')}
        </Box>
      </div>
      {opened && <CardMaker kind={key} opponent={h} close={() => show(false)} />}
      <ToolFooter />
    </div>
  )
}
export default function Tools() {
  const { id } = useParams()
  if (id === 'hot-playbook' || id === 'rewrite-text' || id === 'de-ai') return <Writing id={id} />
  if (id === 'article-to-image') return <Article id={id} />
  if (id === 'textcard') return <TextCard />
  if (id === 'statechart-video') return <Video id={id} />
  const item = catalog.find((entry) => entry[0] === id && entry[4] === 'account')
  if (item) return <AccountTool item={item} />
  return (
    <div className="empty">
      <span>{t('未找到工具')}</span>
      <A className="link" to={studioToolsUrl}>
        {t('回到运营工具')}
      </A>
    </div>
  )
}
