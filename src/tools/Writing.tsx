import { t } from '../core'
import { useState, useMemo } from 'react'
import { useLocation } from 'react-router-dom'
import { diffChars } from 'diff'
import { A, useApp, useLocal, useGo, useQuery, request, fmt, useJob } from '../core'
import { Button, Box, Tag, CopyButton, Segments, Modal, Fold } from '../components/ui'
import { ToolIntro, ToolFooter } from './Tools'
import { Measures, StyleAudit } from '../pages/Details'
import { MiniPost } from '../components/Post'
import { ArrowRight, PenLine, Sparkles, ScanSearch, Flame } from 'lucide-react'
import { languages } from './catalog'
import { related } from '../../shared/radar'
import { original, median, inRange } from '../../shared/analytics'
import { Report, Lookup } from '../components/AI'
import type { Metric, Post } from '../../shared/types'

import './writing.css'
export function Controls({
  label,
  choices,
  value,
  choose,
}: {
  label: string
  choices: readonly string[]
  value: string
  choose: (v: string) => void
}) {
  return (
    <div className="tool-controls">
      <label>{label}</label>
      <div className="actions">
        {choices.map((x) => (
          <Button key={x} aria-pressed={x === value} onClick={() => choose(x)}>
            {x}
          </Button>
        ))}
      </div>
    </div>
  )
}
const rewrite = ['标准自然', '口语接地气', '专业商务', '犀利网感', '故事叙事', '学术严谨', '精简提炼']
const human = ['轻度自然化', '标准去 AI 味', '深度重写降 AI']
const rewriteStrength = ['轻度润色', '中度重构', '深度洗稿']
const docs = ['通用文稿', '公众号 / 博客长文', '论文 / 专业报告', 'X / 小红书社媒']
const originalLang = '保持原语种（同语种改写）'
const samples = [
  '原定于本周五下午两点召开的项目推进会议，因团队安排调整，现变更为下周一上午十点。请大家提前整理好本周的进展和遇到的问题，会上一起讨论。',
  '在当今快速发展的数字化时代，人工智能技术的不断发展为内容创作者带来了前所未有的机遇。值得一提的是，提升效率并不仅仅是节约时间，更是重塑创作流程的关键。综上所述，我们应该积极拥抱变化，持续学习。',
]
export function Diff({ before, after, mode }: { before: string; after: string; mode: string }) {
  const changes = useMemo(() => diffChars(before, after), [before, after])
  return (
    <div className="pre writing-output">
      {mode === 'plain'
        ? after
        : changes.map((i, k) =>
            i.removed ? (
              mode === 'diff' ? (
                <del key={k}>{i.value}</del>
              ) : null
            ) : i.added ? (
              <ins key={k}>{i.value}</ins>
            ) : (
              <span key={k}>{i.value}</span>
            ),
          )}
    </div>
  )
}
function TextTool({ id }: { id: string }) {
  const de = id === 'de-ai',
    index = Number(de),
    { w, act } = useApp(),
    go = useGo(),
    [q] = useQuery()
  const draft = w.drafts.find((d) => d.id === q.get('draft'))
  const key = 'rewriter.' + w.me.id
  const loc = useLocation(),
    article = typeof loc.state?.article === 'string' ? loc.state.article : ''
  const [value, edit] = useLocal(
    key + '.' + (draft?.id ? draft.id + '.' + draft.updated : article ? loc.key : 'new'),
    draft?.text || article.slice(0, 5000),
  )
  const [style, choose] = useState(de ? docs[0] : rewrite[0]),
    [strength, set] = useState(de ? human[1] : rewriteStrength[1]),
    [language, lang] = useState(originalLang)
  const [mode, view] = useState('highlight'),
    [out, update] = useState(''),
    [previous, source] = useState(''),
    [revising, revise] = useState(false)
  const [history, save] = useLocal<{ at: number; before: string; after: string; style: string }[]>(
    key + '.history',
    [],
  )
  const { run, busy, error } = useJob()
  const start = () =>
    run(async () => {
      const { result } = await request<{ result: string }>('generate', {
        op: de ? 'human' : 'rewrite',
        text: value,
        language,
        strength,
        style,
      })
      source(value)
      update(result)
      save([{ at: Date.now(), before: value, after: result, style }, ...history].slice(0, 12))
    })
  const store = async () => {
    const rows = await act('draft-new', { text: out }, '已存入草稿箱')
    if (rows) go('/drafts')
  }
  return (
    <>
      <ToolIntro
        id={id}
        category={de ? t('内容改写 · 去 AI 味') : t('内容改写 · 在线 AI 重写文本')}
        title={de ? t('一键去 AI 味，把 AI 文本改回真人手感') : t('在线文本改写，让每段表达都独一无二')}
        sub={
          de
            ? t('把长文、推文或论文段落粘贴进来，识别常见模板表达，再按文体调整语气和节奏。')
            : t(
                '对文章、推文、论文段落与社媒文案进行改写。保留事实与信息，选择表达风格、改写强度和输出语言。',
              )
        }
      />
      <div className="stack-lg">
        <nav className="segments">
          <A
            aria-current={de ? undefined : 'page'}
            to={'/tools/rewrite-text' + loc.search}
            state={loc.state}
          >
            {t('重写文本')}
          </A>
          <A aria-current={de ? 'page' : undefined} to={'/tools/de-ai' + loc.search} state={loc.state}>
            {t('去 AI 味')}
          </A>
        </nav>
        <Box>
          {de ? (
            <>
              <Controls label={t('去 AI 力度')} choices={human} value={strength} choose={set} />
              <Controls label={t('适用文体')} choices={docs} value={style} choose={choose} />
            </>
          ) : (
            <>
              <Controls label={t('改写模式')} choices={rewrite} value={style} choose={choose} />
              <Controls label={t('改写强度')} choices={rewriteStrength} value={strength} choose={set} />
            </>
          )}
          <div className="tool-controls">
            <label htmlFor="language">{t('输出语言')}</label>
            <select id="language" className="fit" value={language} onChange={(e) => lang(e.target.value)}>
              {[originalLang, ...languages].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
        </Box>
        <div className="cols-2 writing-grid">
          <Box
            title={t('原始文本')}
            icon={PenLine}
            extra={
              <div className="actions">
                <button
                  className="link small"
                  onClick={() => {
                    edit(samples[index])
                  }}
                >
                  {t('填入示例')}
                </button>
                <small className="muted">
                  {value.length} {t('/ 5,000 字符')}
                </small>
              </div>
            }
          >
            <div className="stack">
              {article.length > 5000 && (
                <p className="warn small">
                  {t('原稿超过 5,000 字，本次只载入前 5,000 字。完整原稿保留在长文体检中。')}
                </p>
              )}
              <textarea
                value={value}
                maxLength={5000}
                onChange={(e) => {
                  edit(e.target.value)
                }}
                placeholder={
                  de
                    ? t('在此粘贴 AI 味较重、或被标红的段落（最多 5,000 字符）…')
                    : t('在此粘贴或输入需要改写的文本（支持中、英、日等任意语种，最多 5,000 字符）…')
                }
              />
              <div className="between">
                <Button
                  size="sm"
                  onClick={() => {
                    edit('')
                    update('')
                  }}
                >
                  {t('清空')}
                </Button>
                <Button tone="primary" busy={busy} disabled={!value.trim()} onClick={start}>
                  <Sparkles />
                  {busy ? t('正在处理…') : de ? '一键去 AI 味' : '开始重写文本'}
                </Button>
              </div>
              {error && <p className="bad">{error}</p>}
            </div>
          </Box>
          <Box
            title={t('改写结果')}
            extra={
              <Segments
                style="small"
                items={{ highlight: '高亮改动', plain: '纯文本', diff: '增删对比' }}
                value={mode}
                onChange={view}
              />
            }
          >
            {!out ? (
              <div className="empty">
                <ScanSearch />
                <h3>{de ? t('修订示例') : t('改写示例')}</h3>
                <span>{de ? t('就这一问题展开了深入探讨') : t('会议时间发生了变更，敬请知悉。')}</span>
                <ArrowRight />
                <strong>{de ? t('聊了聊这件事') : t('开会时间改了。')}</strong>
              </div>
            ) : (
              <div className="stack">
                {revising ? (
                  <textarea value={out} onChange={(e) => update(e.target.value)} />
                ) : (
                  <Diff before={previous} after={out} mode={mode} />
                )}
                <div className="actions">
                  <CopyButton value={out} />
                  <Button size="sm" onClick={() => revise(!revising)}>
                    {revising ? t('完成') : t('编辑')}
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      edit(out.slice(0, 5000))
                      update('')
                    }}
                  >
                    {t('作为原文')}
                  </Button>
                  <Button size="sm" tone="primary" onClick={store}>
                    {t('存入草稿箱')}
                  </Button>
                  {draft && (
                    <Button
                      size="sm"
                      onClick={() => act('draft', { id: draft.id, text: out }, '已更新原草稿')}
                    >
                      {t('更新原草稿')}
                    </Button>
                  )}
                </div>
              </div>
            )}
          </Box>
        </div>
        <p className="small muted">
          {t(
            '提交时仅将原文和选项发送给本机 SuperGrok 订阅助手。请核对事实、专名与数字，改写结果不保证通过任何检测。',
          )}
        </p>
        {de && value && (
          <Box title={t('文风检查')}>
            <StyleAudit text={value} />
          </Box>
        )}
        {!!history.length && (
          <Fold title={'最近的改写 · ' + history.length}>
            {history.map((r) => (
              <button
                key={r.at}
                className="list-row full left"
                onClick={() => {
                  source(r.before)
                  edit(r.before)
                  update(r.after)
                }}
              >
                <span className="ellipsis grow">{r.after}</span>
                <Tag>{r.style}</Tag>
              </button>
            ))}
          </Fold>
        )}
        <Fold title={de ? t('怎样让表达更自然？') : t('如何改写文本？')}>
          {t(
            '保留真实信息与限制，先选择与原文最接近的文体。用增删对比检查被删的限定条件、人名和数字，再保存草稿。',
          )}
        </Fold>
      </div>
      <ToolFooter />
    </>
  )
}
function Playbook() {
  const { w } = useApp(),
    [text, set] = useLocal('playbook.' + w.me.id, ''),
    [scene, choose] = useState('自动判断'),
    [period, over] = useState('7 天'),
    [metric, sort] = useState('浏览量')
  const [input, show] = useState(''),
    [focus, select] = useState<Post>()
  const key = (
    { 浏览量: 'views', 收藏: 'bookmarks', 评论: 'replies', 转发: 'reposts', 点赞: 'likes' } as Record<
      string,
      Metric
    >
  )[metric]
  const days = period === '24 小时' ? 1 : parseInt(period)
  const rows = useMemo(
    () =>
      input
        ? related(
            w.posts.filter((p) => original(p) && inRange(p, w.dataAt, days)),
            input,
          ).sort((a, b) => (b[key] || 0) - (a[key] || 0))
        : [],
    [input, w, days, key],
  )
  const used = rows.slice(0, 20)
  const evidence = used
    .map(
      (p, i) =>
        '[' + (i + 1) + '] ' + p.text.slice(0, 180) + ' ' + metric + ' ' + fmt(p[key]) + ' ' + p.url,
    )
    .join('\n')
  return (
    <>
      <ToolIntro
        id="hot-playbook"
        category={t('写作 · 发帖前参考')}
        title={t('最热写法参考')}
        sub={t('先看同主题最近数据最好的帖子怎么写，再照着起稿。建议来自实际样本，每条都能点开证据帖。')}
      />
      <div className="stack-lg">
        <Box>
          <Controls
            label={t('场景')}
            value={scene}
            choices={['自动判断', '话题起稿', '内容改写']}
            choose={choose}
          />
          <Controls
            label={t('时间段')}
            value={period}
            choices={['24 小时', '7 天', '30 天']}
            choose={over}
          />
          <Controls
            label={t('按什么排')}
            value={metric}
            choices={['浏览量', '收藏', '评论', '转发', '点赞']}
            choose={sort}
          />
        </Box>
        <Box
          title={t('你要发的内容或意图')}
          icon={Flame}
          extra={
            <button
              className="link"
              onClick={() => set('介绍一个收集 AI 工具和创意提示词的网站，支持关键词搜索和多图预览。')}
            >
              {t('填入示例')}
            </button>
          }
        >
          <div className="stack">
            <textarea
              rows={6}
              placeholder={t('粘贴已有内容，或写一句意图，例如：我要推广一个 AI 设计资源站…')}
              value={text}
              maxLength={4000}
              onChange={(e) => set(e.target.value)}
            />
            <div className="between">
              <span className="small muted">
                {text.length} {t('/ 4,000 字')}
              </span>
              <Button tone="primary" disabled={!text.trim()} onClick={() => show(text)}>
                {t('免费预览')}
              </Button>
            </div>
          </div>
        </Box>
        {input && (
          <Box title={t('样本说明')} sub={period + ' · 按' + metric + '排序 · ' + scene} icon={ScanSearch}>
            <div className="stack">
              <Measures
                items={[
                  ['相关帖子', rows.length],
                  ['实际采用', used.length],
                  ['指标中位数', fmt(median(used.flatMap((p) => (p[key] == null ? [] : [p[key]!]))))],
                  ['指标最高', fmt(used[0]?.[key])],
                ]}
              />
              <p>
                {used.length >= 5
                  ? t('可以参考多篇作品的共性，请注意账号体量和主题差异。')
                  : t('相似样本较少，请更换关键词或补充公开数据后再试。')}
              </p>
              <div className="actions">
                {used.map((p) => (
                  <Button size="sm" key={p.id} onClick={() => select(p)}>
                    @{p.handle} · {fmt(p[key])} {metric}
                  </Button>
                ))}
              </div>
              {used.length > 0 && (
                <Report
                  op="playbook"
                  text={input + '\n' + scene + '\n证据帖：\n' + evidence}
                  label={t('分析写法并给出建议')}
                />
              )}
              <div className="actions">
                <Lookup query={input.slice(0, 180)} label={t('补充相关公开帖子')} />
                <A className="btn sm stroke" to="/studio?start=playbook" state={{ idea: input }}>
                  {t('带到写作台')}
                </A>
              </div>
            </div>
          </Box>
        )}
        <Fold title={t('为什么每条建议要附证据帖？')}>
          {t(
            '查看原帖的上下文、受众和发布时间。只把切入点、结构和节奏用于自己的素材，不要用别人的经历替代自己的事实。',
          )}
        </Fold>
      </div>
      {focus && (
        <Modal title={t('证据帖')} close={() => select(undefined)}>
          <MiniPost p={focus} />
        </Modal>
      )}
      <ToolFooter />
    </>
  )
}
export default function Writing({ id }: { id: string }) {
  return id === 'hot-playbook' ? <Playbook /> : <TextTool id={id} key={id} />
}
