import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { PenLine, Inbox, Sparkles, ExternalLink, Trash2, Check, History, Clock3 } from 'lucide-react'
import type { Draft } from '../../shared/types'
import { formulas } from '../../shared/formulas'
import { byAuthor, multiple, original } from '../../shared/analytics'
import { topics } from '../../shared/radar'
import {
  A,
  useApp,
  useLocal,
  useQuery,
  request,
  fmt,
  relative,
  intent,
  t,
  times,
  useJob,
  studioLink,
} from '../core'
import { Button, Box, Header, Modal, Tag, CopyButton, Segments, Expand } from '../components/ui'
import { Stats, Original } from '../components/Post'
import { Report, UpdatePost } from '../components/AI'
import './studio.css'
import { structures as shapes } from '../../shared/types'
const structures = ['自动选择', ...shapes]
const lengths = ['短（80 字以内）', '中（120–260 字）', '长（300–600 字）']
function DraftCard({ draft: d }: { draft: Draft }) {
  const { w, act } = useApp(),
    [text, set] = useState(d.text),
    [mode, open] = useState(''),
    [link, url] = useState(d.url || ''),
    [when, schedule] = useState('')
  const { busy, run, error } = useJob()
  const posted = d.status === '已发布'
  const tracked = posted ? w.posts.find((p) => d.url?.endsWith('/' + p.id)) : null
  const save = async (extra: object = {}, msg = '已保存') => {
    const result = await act('draft', { id: d.id, text, ...extra }, msg)
    if (result !== undefined) open('')
  }
  const adapt = () =>
    run(async () => {
      const { result } = await request<{ result: string }>('generate', { op: 'voice', text })
      set(result)
      open('edit')
    })
  return (
    <article className="draft-card stack-sm" id={'draft-' + d.id}>
      <div className="between">
        <div className="line">
          <Tag tone={posted ? 'good' : d.status === '归档' ? 'plain' : ''}>{d.status}</Tag>
          <b>{t(d.mode)}</b>
          <span className="subtle small">{relative(d.updated)}</span>
        </div>
        <span className="small muted">
          {text.length} {t('字')}
        </span>
      </div>
      {mode === 'edit' ? (
        <textarea autoFocus value={text} rows={7} onChange={(e) => set(e.target.value)} />
      ) : (
        <p className="pre">{text}</p>
      )}
      {d.source && (
        <A className="small link" to={'/insight/' + d.source}>
          {t('回看参考帖 ↗')}
        </A>
      )}
      {d.scheduled && (
        <small className="line">
          <Clock3 size={14} />
          {new Date(d.scheduled).toLocaleString()} {t('提醒')}{' '}
          <button className="link" onClick={() => save({ scheduled: null })}>
            {t('取消提醒')}
          </button>
        </small>
      )}
      {tracked ? (
        <div className="inset between">
          <Stats post={tracked} views />
          <A className="link" to={'/account?tab=posts&post=' + tracked.id}>
            {t('跟踪详情')}
          </A>
        </div>
      ) : (
        posted && (
          <div className="line wrap">
            <a href={d.url} className="link" target="_blank" rel="noreferrer">
              {t('看已发布的帖子 ↗')}
            </a>
            {d.url && <UpdatePost url={d.url} />}
          </div>
        )
      )}
      <div className="actions">
        {mode === 'edit' ? (
          <>
            <Button tone="primary" size="sm" disabled={!text.trim()} onClick={() => save()}>
              {t('保存修改')}
            </Button>
            <Button
              size="sm"
              onClick={() => {
                set(d.text)
                open('')
              }}
            >
              {t('取消')}
            </Button>
          </>
        ) : (
          <Button size="sm" onClick={() => open('edit')}>
            <PenLine />
            {t('编辑')}
          </Button>
        )}
        <CopyButton value={text} />
        <a href={intent(text)} className="btn primary sm" target="_blank" rel="noreferrer">
          <ExternalLink />
          {t('去 X 发布')}
        </a>
        <Button size="sm" onClick={() => open('publish')}>
          {posted ? t('修改链接') : t('标记已发布')}
        </Button>
        <Button size="sm" tone="ghost" onClick={() => open(mode === 'more' ? '' : 'more')}>
          {t('更多')}
        </Button>
      </div>
      {mode === 'more' && (
        <div className="inset actions">
          <Button size="sm" onClick={adapt} busy={busy}>
            {t('按我的语气改')}
          </Button>
          <Button size="sm" onClick={() => open('review')}>
            {t('发前检查')}
          </Button>
          <A className="btn sm" to={'/tools/rewrite-text?draft=' + d.id}>
            {t('重写文本')}
          </A>
          <A className="btn sm" to={'/tools/de-ai?draft=' + d.id}>
            {t('去 AI 味')}
          </A>
          <A className="btn sm" to={'/textcard/editor/?draft=' + d.id}>
            {t('做文字卡片')}
          </A>
          <Button size="sm" onClick={() => open('schedule')}>
            {t('发布提醒')}
          </Button>
          <Button size="sm" onClick={() => open('history')}>
            <History />
            {t('修改历史')}
          </Button>
          <Button size="sm" onClick={() => save({ status: d.status === '归档' ? '草稿' : '归档' })}>
            {d.status === '归档' ? t('恢复') : t('归档')}
          </Button>
          <Button size="sm" tone="danger" onClick={() => open('delete')}>
            <Trash2 />
            {t('删除')}
          </Button>
        </div>
      )}
      {error && <p className="bad">{error}</p>}
      {mode === 'review' && (
        <Modal title={t('发前检查')} close={() => open('')}>
          <div className="stack">
            <p>
              {text.length} {t('字，')}
              {text.split('\n').length} {t('行，')}
              {(text.match(/https?:\/\//g) || []).length} {t('个链接')}
            </p>
            <p>
              {/〔.*?〕|待补|TODO/.test(text) ? t('有占位内容没有替换。') : t('未发现未替换的模板标记。')}
            </p>
            <Report op="review" text={text} label={t('检查内容')} />
            <A to="/account?tab=health" className="link">
              {t('检查账号健康与风险')}
            </A>
          </div>
        </Modal>
      )}
      {mode === 'publish' && (
        <Modal title={t('标记已发布')} close={() => open('')}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              save({ status: '已发布', url: link, scheduled: null }, '已登记帖子')
            }}
          >
            <label className="field">
              {t('粘贴已发布的 X 帖子链接')}
              <input
                type="url"
                required
                value={link}
                onChange={(e) => url(e.target.value)}
                placeholder={'https://x.com/' + w.me.handle + '/status/…'}
              />
            </label>
            <p className="muted">{t('这里只登记你在 X 上已经发布的帖子。下次更新数据后可以对照表现。')}</p>
            <Button type="submit" tone="primary">
              {t('确认登记')}
            </Button>
          </form>
        </Modal>
      )}
      {mode === 'schedule' && (
        <Modal title={t('发布提醒')} close={() => open('')}>
          <div className="stack">
            <input type="datetime-local" value={when} onChange={(e) => schedule(e.target.value)} />
            <p className="small muted">{t('按本机时间提示，页面打开时可收到通知，不代发。')}</p>
            <Button
              tone="primary"
              disabled={!(Date.parse(when) > Date.now())}
              onClick={() => save({ scheduled: Date.parse(when) })}
            >
              {t('设置提醒')}
            </Button>
          </div>
        </Modal>
      )}
      {mode === 'history' && (
        <Modal title={t('修改历史')} close={() => open('')}>
          <div className="stack">
            {d.versions?.length
              ? d.versions.map((v, i) => (
                  <div className="stack-xs" key={i}>
                    <p className="pre">{v}</p>
                    <Button
                      onClick={() => {
                        set(v)
                        open('edit')
                      }}
                    >
                      {t('载入此版本')}
                    </Button>
                  </div>
                ))
              : t('暂无历史版本')}
          </div>
        </Modal>
      )}
      {mode === 'delete' && (
        <Modal title={t('删除这条草稿？')} close={() => open('')}>
          <div className="stack">
            <p>{t('草稿和历史版本将一起从本地移除。')}</p>
            <div className="actions end">
              <Button onClick={() => open('')}>{t('取消')}</Button>
              <Button tone="danger" onClick={() => act('draft', { id: d.id, delete: true }, '已删除')}>
                {t('确认删除')}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </article>
  )
}
function Drafts() {
  const { w } = useApp(),
    [q, patch] = useQuery(),
    [search, set] = useState(''),
    status = q.get('status') || '全部'
  const rows = w.drafts
    .filter(
      (d) =>
        (status === '全部' || status === d.status) && d.text.toLowerCase().includes(search.toLowerCase()),
    )
    .sort((a, b) => b.updated - a.updated)
  return (
    <div className="stack">
      {!!w.drafts.length && (
        <div className="between">
          <Segments
            items={{ 全部: '全部', 草稿: '草稿', 已发布: '已发布', 归档: '归档' }}
            value={status}
            onChange={(s) => patch({ status: s })}
          />
          <input
            className="draft-search"
            style={{ maxWidth: 300 }}
            type="search"
            placeholder={t('搜索草稿…')}
            value={search}
            onChange={(e) => set(e.target.value)}
          />
        </div>
      )}
      {rows.length ? (
        <div className="cols-2 start">
          {rows.map((d) => (
            <Box key={d.id} flat>
              <DraftCard draft={d} />
            </Box>
          ))}
        </div>
      ) : (
        <Box flat>
          <div className="empty">
            <Inbox />
            <b>{w.drafts.length ? t('没有匹配的草稿') : t('还没有草稿')}</b>
            {t('去写作台起草，或在今日简报里选一条热帖「照这个写法起草」。')}
            <A to="/studio" className="btn primary sm">
              {t('去写作台')}
            </A>
          </div>
        </Box>
      )}
    </div>
  )
}
function Write() {
  const { w, reload, toast } = useApp(),
    [q, patch] = useQuery(),
    { run, busy, error } = useJob(),
    [result, setResult] = useState<string[]>([])
  const ref = w.posts.find((p) => p.id === q.get('ref')),
    at = w.dataAt
  const topic = q.get('topic'),
    mine = byAuthor(w.posts, w.me.handle).filter(original)
  const top = [...mine].sort((a, b) => (b.views || 0) - (a.views || 0))[0]
  const formula = formulas(w.posts, at, w.patternCopies).find((f) => f.id === q.get('formula'))
  const source = useLocation()
  const hot = topics(
    w.posts.filter((p) => p.handle !== w.me.handle),
    at,
    topic ? 30 : 1,
  )
  const relatedPosts = hot.find((v) => v.name === topic)?.rows.slice(0, 3) || []
  const idea = typeof source.state?.idea === 'string' ? source.state.idea : ''
  const initial = idea || formula?.template || topic || ''
  const draftKey = [
    'studio',
    w.me.id,
    formula?.id || '',
    ref?.id || '',
    topic || '',
    idea ? source.key : '',
    q.get('goal') || '',
    q.get('start') || '',
  ].join('.')
  const [text, set] = useLocal(draftKey, initial)
  const preferred = q.get('structure') || ref?.structure || '自动选择'
  const [structure, choose] = useLocal(
    draftKey + '.structure',
    structures.includes(preferred) ? preferred : '自动选择',
  )
  const [length, change] = useLocal(draftKey + '.length', lengths[1]),
    [details, edit] = useLocal(draftKey + '.details', ['', '', ''])
  const write = async (manual = false) =>
    run(async () => {
      if (manual) {
        const { result } = await request<{ result: Draft[] }>('action/draft-new', { text, source: ref?.id })
        setResult(result.map((p) => p.id))
      } else {
        const { drafts } = await request<{ drafts: Draft[] }>('generate', {
          op: 'write',
          text: text.trim() || ref?.text || topic,
          goal: ({ bookmarks: '收藏', replies: '讨论', leads: '咨询' } as Record<string, string>)[
            q.get('goal') || ''
          ],
          style: structure,
          length,
          ref: ref?.id,
          examples: relatedPosts.map((p) => p.id),
          details: details
            .map((s, i) => (s ? ['实测：', '判断和限制：', '问题：'][i] + s : ''))
            .filter(Boolean)
            .join('\n'),
        })
        setResult(drafts.map((p) => p.id))
      }
      await reload()
      toast(manual ? '已保存手写草稿' : '3 个版本已存入草稿箱')
    })
  const shown = result.length
    ? w.drafts.filter((p) => result.includes(p.id))
    : w.drafts.filter((p) => p.status === '草稿').slice(0, 4)
  return (
    <div className="studio-grid">
      <div className="stack-lg">
        {ref ? (
          <Box
            title={t('参考帖')}
            extra={
              <button className="link" onClick={() => patch({ ref: null, structure: null, formula: null })}>
                {t('不用参考')}
              </button>
            }
          >
            <div className="stack-sm">
              <div className="between">
                <span className="line">
                  <b>{ref.name}</b>
                  <span className="muted small">
                    {relative(ref.at, at)} · {t(ref.structure || '')} · {t(ref.form)}
                  </span>
                </span>
                <Stats post={ref} />
              </div>
              <Expand text={ref.text} />
              <div className="between">
                <div className="line wrap">
                  <Tag>{t('写法')}</Tag>
                  {t(ref.opening || '')} · {t(ref.structure || '')} · {t(ref.closing || '')}
                </div>
                <div className="line">
                  <b>
                    {fmt(ref.views)} {t('曝光')}
                  </b>
                  <Original p={ref} />
                </div>
              </div>
            </div>
          </Box>
        ) : topic ? (
          <Box
            title={t('参考话题')}
            extra={
              <button className="link" onClick={() => patch({ topic: null })}>
                {t('不用参考')}
              </button>
            }
          >
            <b>{topic}</b>
            <div className="stack-xs">
              {relatedPosts.map((p) => (
                <a className="link ellipsis" target="_blank" rel="noreferrer" key={p.id} href={p.url}>
                  {p.name} · {p.text}
                </a>
              ))}
            </div>
          </Box>
        ) : (
          <Box
            className="starters"
            title={t('不知道写什么？从一个起点开始')}
            icon={Sparkles}
            sub={t('点一下只会把素材填进表单，改不改、起不起草由你决定')}
          >
            <div className="start-grid">
              {top && (
                <A to={studioLink(top, 'mine')}>
                  <b>{t('照我最近最好的一条再写一条')}</b>
                  <p className="clamp">{top.text}</p>
                  <small>
                    {t('平时的')} {times(multiple(top, at))} {t('倍')}
                  </small>
                  <b className="accent">{t('用这个 →')}</b>
                </A>
              )}
              {hot.slice(0, 2).map((row) => (
                <A key={row.id} to={'/studio?topic=' + row.id + '&start=topic'}>
                  <b>{t('接今天赛道里在涨的话题')}</b>
                  <p className="clamp">「{row.name}」</p>
                  <small>
                    {row.authors} {t('位作者在发')}
                  </small>
                  <b className="accent">{t('用这个 →')}</b>
                </A>
              ))}
            </div>
          </Box>
        )}
        {formula && (
          <div className="inset between">
            <b>{formula.name}</b>
            <Button size="sm" onClick={() => set(formula.template)}>
              {t('重新填入模板')}
            </Button>
          </div>
        )}
        <Box>
          <div className="stack">
            <label className="field">
              <b>{t('你想说什么')}</b>
              <textarea
                maxLength={5000}
                rows={5}
                value={text}
                onChange={(e) => set(e.target.value)}
                placeholder={t('一句话观点、一段经历、一份素材都可以。事实和数字写在这里，AI 不会替你编')}
              />
            </label>
            <details className="inset">
              <summary className="accent">{t('补一条自己的实测或观点')}</summary>
              <div className="stack-sm mt">
                {['我的实测数据', '我的判断和限制', '还有什么问题没被回答？'].map((s, i) => (
                  <label className="field" key={i}>
                    {t(s)}
                    <input
                      value={details[i]}
                      maxLength={800}
                      onChange={(e) => edit(details.map((v, j) => (j === i ? e.target.value : v)))}
                    />
                  </label>
                ))}
              </div>
            </details>
            <div className="cols-2">
              <label className="field">
                {t('结构')}
                <select value={structure} onChange={(e) => choose(e.target.value)}>
                  {structures.map((s) => {
                    const total = mine.filter((p) => p.structure === s).length
                    return (
                      <option key={s} value={s}>
                        {t(s)}
                        {total ? '　' + t('你用过') + ' ' + total + ' ' + t('条') : ''}
                      </option>
                    )
                  })}
                </select>
              </label>
              <label className="field">
                {t('长度')}
                <select value={length} onChange={(e) => change(e.target.value)}>
                  {lengths.map((s) => (
                    <option value={s} key={s}>
                      {t(s)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="actions">
              <Button
                tone="primary"
                size="big"
                busy={busy}
                disabled={!text.trim() && !ref}
                onClick={() => write()}
              >
                <Sparkles />
                {t('起草 3 个版本')}
              </Button>
              <Button size="big" disabled={busy || !text.trim()} onClick={() => write(true)}>
                {t('保存手写草稿')}
              </Button>
            </div>
            {error && <div className="bad">{error}</div>}
            <div className="small muted">
              {t('使用本机 SuperGrok 订阅。起草时发送素材和最多 6 条公开帖片段作为语气参考。')}
            </div>
            <div className="line wrap small muted">
              <Check size={14} />
              {t('3 个开头不同的版本')} <Check size={14} />
              {t('存进草稿箱，不会代你发')}
            </div>
          </div>
        </Box>
      </div>
      <aside>
        <Box
          title={result.length === 3 ? t('这一轮的 3 个版本') : t('最近的草稿')}
          icon={Inbox}
          extra={
            !!w.drafts.length && (
              <A className="link" to="/drafts">
                {t('全部草稿 →')}
              </A>
            )
          }
          flat
        >
          {busy && <p className="list-row muted">{t('正在处理，完成后会自动保存…')}</p>}
          {shown.map((d) => (
            <DraftCard key={d.id} draft={d} />
          ))}
          {!shown.length && (
            <div className="empty">
              <Inbox />
              <strong>{t('还没有草稿')}</strong>
              {t('起草出的 3 个版本会出现在这里，复制、去 X 发布都在这一栏。')}
            </div>
          )}
        </Box>
      </aside>
    </div>
  )
}
export default function Studio() {
  const { pathname, search, key } = useLocation(),
    drafts = pathname.endsWith('/drafts')
  return (
    <>
      <Header
        title={drafts ? t('草稿箱') : t('写作台')}
        sub={
          drafts
            ? t('改好后复制，或点「去 X 发布」跳到 X 的撰写框。发布由你自己完成。')
            : t('按你自己的语气起草。只出草稿，不代发。')
        }
        side={
          drafts && (
            <A to="/studio" className="btn primary">
              <PenLine />
              {t('新起草')}
            </A>
          )
        }
      />
      <div className="stack-lg">
        <nav className="segments" aria-label={t('写作台')}>
          <A to="/studio" aria-current={!drafts ? 'page' : undefined}>
            <PenLine size={16} />
            {t('起草')}
          </A>
          <A to="/drafts" aria-current={drafts ? 'page' : undefined}>
            <Inbox size={16} />
            {t('草稿箱')}
          </A>
        </nav>
        {drafts ? <Drafts /> : <Write key={search + key} />}
      </div>
    </>
  )
}
