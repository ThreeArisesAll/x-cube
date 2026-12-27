import { useWorkspace } from '../editorState'
import { WriterSelect } from '../components/WriterSelect'
import { t } from '../core'
import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Diff } from '../components/Diff'
import { A, useApp, useGo, useQuery, request, fmt, useJob } from '../core'
import { Select, Textarea, Button, Box, Tag, CopyButton, Segments, Modal, Fold } from '../components/ui'
import { Measures, StyleAudit } from '../pages/Details'
import { MiniPost } from '../components/Post'
import { PenLine, Sparkles, ScanSearch, Flame } from 'lucide-react'
import { languages } from './catalog'
import { useSamples } from '../useSamples'
import { median } from '../../shared/analytics'
import { Report, Lookup } from '../components/AI'
import type { Post } from '../../shared/types'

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
const human = ['轻度自然化', '标准去 AI 味', '深度润色']
const rewriteStrength = ['轻度润色', '中度重构', '深度改写']
const docs = ['通用文稿', '公众号 / 博客长文', '论文 / 专业报告', 'X / 小红书社媒']
const originalLang = '保持原语种'
const samples = [
  '原定于本周五下午两点召开的项目推进会议，因团队安排调整，现变更为下周一上午十点。请大家提前整理好本周的进展和遇到的问题，会上一起讨论。',
  '在当今快速发展的数字化时代，人工智能技术的不断发展为内容创作者带来了前所未有的机遇。值得一提的是，提升效率并不仅仅是节约时间，更是重塑创作流程的关键。综上所述，我们应该积极拥抱变化，持续学习。',
]
function TextTool() {
  const [q] = useQuery()
  const de = q.get('mode') === 'human',
    index = Number(de),
    { w, act } = useApp(),
    go = useGo()
  const draft = w.drafts.find((d) => d.id === q.get('draft'))
  const key = 'rewriter.' + w.me.id
  const loc = useLocation(),
    article = typeof loc.state?.article === 'string' ? loc.state.article : ''
  const sourceKey = loc.state?.rewriteKey || loc.key
  const state = article ? { ...loc.state, rewriteKey: sourceKey } : loc.state
  const [value, edit] = useWorkspace(
    key + '.' + (draft?.id ? draft.id + '.' + draft.updated : article ? sourceKey : 'new'),
    draft?.text || article.slice(0, 5000),
  )
  const [styles, chooseStyle] = useState([rewrite[0], docs[0]])
  const [strengths, changeStrength] = useState([rewriteStrength[1], human[1]])
  const [language, lang] = useState(originalLang)
  const style = styles[index]
  const strength = strengths[index]
  const choose = (value: string) => chooseStyle(styles.with(index, value))
  const set = (value: string) => changeStrength(strengths.with(index, value))
  const target = new URLSearchParams(q)
  target.delete('mode')
  const base = '/tools/rewrite-text' + (target.size ? '?' + target : '')
  target.set('mode', 'human')
  const [mode, view] = useState('highlight'),
    [out, update] = useState(''),
    [previous, source] = useState(''),
    [revising, revise] = useState(false)
  const [history, save] = useWorkspace<{ at: number; before: string; after: string; style: string }[]>(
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
      <div className="stack-lg">
        <div className="between rewrite-mode box box-pad glass">
          <nav className="segments" aria-label={t('改写模式')}>
            <A aria-current={de ? undefined : 'page'} to={base} replace state={state}>
              {t('重写文本')}
            </A>
            <A
              aria-current={de ? 'page' : undefined}
              to={'/tools/rewrite-text?' + target}
              replace
              state={state}
            >
              {t('去 AI 味')}
            </A>
          </nav>
          <WriterSelect />
        </div>
        <Fold
          title={
            <span>
              {t('改写设置')}{' '}
              <small className="muted">
                {t(style)} · {t(strength)} · {t(language)}
              </small>
            </span>
          }
        >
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
            <Select id="language" className="fit" value={language} onChange={(e) => lang(e.target.value)}>
              {[originalLang, ...languages].map((s) => (
                <option key={s} value={s}>
                  {t(s)}
                </option>
              ))}
            </Select>
          </div>
        </Fold>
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
              <Textarea
                variant="editor"
                aria-label={t('原始文本')}
                value={value}
                maxLength={5000}
                onChange={(e) => {
                  edit(e.target.value)
                }}
                placeholder={de ? t('粘贴需要润色的段落…') : t('输入要改写的文字…')}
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
              <small className="muted">{t('改写会向所选服务发送原文和选项，使用订阅额度。')}</small>
              {error && <p className="bad">{error}</p>}
            </div>
          </Box>
          <Box
            title={t('改写结果')}
            extra={
              out && (
                <Segments
                  style="small"
                  items={{ highlight: '高亮改动', plain: '纯文本', diff: '增删对比' }}
                  value={mode}
                  onChange={view}
                />
              )
            }
          >
            {!out ? (
              <div className="empty">
                <ScanSearch />
                {t('等待改写')}
              </div>
            ) : (
              <div className="stack">
                {revising ? (
                  <Textarea
                    variant="editor"
                    aria-label={t('改写结果')}
                    value={out}
                    onChange={(e) => update(e.target.value)}
                  />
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
                      onClick={() =>
                        act(
                          'draft',
                          { id: draft.id, expected: draft.updated, text: out, assisted: true },
                          '已更新原草稿',
                        )
                      }
                    >
                      {t('更新原草稿')}
                    </Button>
                  )}
                </div>
              </div>
            )}
          </Box>
        </div>

        {de && value && (
          <Box>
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
      </div>
    </>
  )
}
function Playbook() {
  const { w } = useApp(),
    [text, set] = useWorkspace('playbook.' + w.me.id, ''),
    [scene, choose] = useState('自动判断'),
    [period, over] = useState('7 天'),
    [metric, sort] = useState('浏览量')
  const [input, show] = useState(''),
    [focus, select] = useState<Post>()
  const key = (
    { 浏览量: 'views', 收藏: 'bookmarks', 评论: 'replies', 转发: 'reposts', 点赞: 'likes' } as const
  )[metric as '浏览量' | '收藏' | '评论' | '转发' | '点赞']
  const days = period === '24 小时' ? 1 : period === '7 天' ? 7 : 30
  const result = useSamples(input ? { kind: 'playbook', query: input, days, metric: key } : undefined)
  const used = result?.data?.items || []
  const evidence = used
    .map(
      (p, i) =>
        '[' + (i + 1) + '] ' + p.text.slice(0, 180) + ' ' + metric + ' ' + fmt(p[key]) + ' ' + p.url,
    )
    .join('\n')
  return (
    <>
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
            <Textarea
              aria-label={t('你要发的内容或意图')}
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
                {t('查看样本')}
              </Button>
            </div>
          </div>
        </Box>
        {input && !result?.data && (
          <p className={result?.error ? 'bad' : 'muted'}>{result?.error || t('加载中…')}</p>
        )}
        {result?.data && (
          <Box title={t('样本说明')} sub={period + ' · 按' + metric + '排序 · ' + scene} icon={ScanSearch}>
            <div className="stack">
              <Measures
                items={[
                  ['相关帖子', result.data.total],
                  ['实际采用', used.length],
                  ['指标中位数', fmt(median(used.flatMap((p) => (p[key] == null ? [] : [p[key]!]))))],
                  ['指标最高', fmt(used[0]?.[key])],
                ]}
              />
              {used.length < 5 && <p>{t('相似样本较少，请更换关键词或补充公开数据后再试。')}</p>}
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
      </div>
      {focus && (
        <Modal title={t('证据帖')} close={() => select(undefined)}>
          <MiniPost p={focus} />
        </Modal>
      )}
    </>
  )
}
export default function Writing({ id }: { id: string }) {
  return id === 'hot-playbook' ? <Playbook /> : <TextTool />
}
