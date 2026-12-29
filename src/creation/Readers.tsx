import { useCollection } from '../collection'
import { useMemo, useState } from 'react'
import { ArrowRight, ArrowUpRight, UsersRound, MessagesSquare } from 'lucide-react'
import {
  readerReport,
  readerLabels,
  demandIdea,
  type ReaderLine,
  type ReaderNote,
} from '../../shared/readers'
import { dateKey } from '../../shared/types'
import type { Idea } from '../../shared/ideas'
import { authorOf } from '../../shared/creator'
import { useApp, useQuery, useJob, A, t, request } from '../core'
import { Box, Button, Segments, Tag, Expand, Modal } from '../components/ui'
import { IdeaForm } from './IdeaForm'

function EditReader({
  handle,
  profile,
  close,
}: {
  handle: string
  profile?: ReaderNote
  close: () => void
}) {
  const { act } = useApp()
  const [label, mark] = useState(profile?.label || readerLabels[0])
  const [tags, set] = useState(profile?.tags.join('，') || '')
  const [memo, note] = useState(profile?.memo || '')
  const save = async (del: boolean) => {
    if (
      await act(
        'reader',
        {
          handle,
          expected: profile?.updated,
          label,
          tags: tags
            .split(/[,，、]/)
            .map((x) => x.trim())
            .filter(Boolean),
          memo,
          delete: del,
        },
        del ? '已移除标签与备注' : '已保存读者档案',
      )
    )
      close()
  }
  return (
    <Modal title={'@' + handle} close={close}>
      <div className="stack">
        <label className="field">
          {t('读者关系')}
          <select value={label} onChange={(e) => mark(e.target.value as ReaderNote['label'])}>
            {readerLabels.map((l) => (
              <option key={l} value={l}>
                {t(l)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          {t('自定义标签')}
          <input
            value={tags}
            onChange={(e) => set(e.target.value)}
            placeholder={t('用逗号分隔，最多 12 个')}
          />
        </label>
        <label className="field">
          {t('读者备注')}
          <textarea rows={5} maxLength={1200} value={memo} onChange={(e) => note(e.target.value)} />
        </label>
        <div className="actions">
          <Button tone="primary" onClick={() => save(false)}>
            保存档案
          </Button>
          {profile && (
            <Button
              tone="danger"
              onClick={() => window.confirm(t('移除这位读者的标签与备注？')) && save(true)}
            >
              清除档案
            </Button>
          )}
        </div>
      </div>
    </Modal>
  )
}
function ReadReplies() {
  const { status } = useCollection()
  const { w, act, reload } = useApp()
  const [, patch] = useQuery()
  const { run, busy, error } = useJob()
  const [id, pick] = useState('')
  const [result, receipt] = useState('')
  const options = w.replyOptions || []
  const selected = options.find((p) => p.id === id) || options.find((p) => p.replies) || options[0]
  if (!authorOf(w))
    return (
      <A className="link small" to="/studio?tab=voice">
        {t('关联本人账号以读取公开回复')} <ArrowRight aria-hidden="true" size={15} />
      </A>
    )
  function read(more = false) {
    receipt('')
    void run(async () => {
      const r = await request<{ read: number; checked: number; added: number }>(
        'reader-replies/' + selected.id,
        { more },
      )
      await reload()
      receipt(
        t('返回') +
          ' ' +
          r.read +
          ' · ' +
          t('已核对') +
          ' ' +
          r.checked +
          ' · ' +
          t('新增') +
          ' ' +
          r.added,
      )
    })
  }
  return (
    <details className="growth-expand">
      <summary>{t('读取原帖公开回复')}</summary>
      <div className="stack-sm">
        <small className="muted">
          {t(
            '仅将选中的本人公开帖子编号发送给 FxEmbed。按父帖关系核对，可能缺少已删除、受保护或未加载的回复。',
          )}
        </small>
        {selected ? (
          <>
            <select
              aria-label={t('讨论原帖')}
              disabled={busy}
              value={selected.id}
              onChange={(e) => {
                pick(e.target.value)
                receipt('')
              }}
            >
              {options.map((p) => (
                <option key={p.id} value={p.id}>
                  {dateKey(p.at)} · {p.text} · {p.replies ?? '—'} {t('回复')}
                </option>
              ))}
            </select>
            <div className="line wrap">
              <Button
                size="sm"
                tone="primary"
                busy={busy}
                disabled={!status?.masterEnabled}
                onClick={() => read()}
              >
                读取最新回复
              </Button>
              {selected.more && (
                <Button size="sm" busy={busy} disabled={!status?.masterEnabled} onClick={() => read(true)}>
                  继续读取下一页
                </Button>
              )}
              {selected.loaded > 0 && (
                <Button size="sm" onClick={() => patch({ mode: '对话', root: selected.id })}>
                  {t('查看对话')} · {selected.loaded}
                </Button>
              )}
            </div>
            {result && (
              <p role="status" className="good small">
                {result}
              </p>
            )}
            {(error || selected.message) && <p className="warn small">{error || selected.message}</p>}
          </>
        ) : (
          <p className="muted">{t('请先收录本人已发布的 X 原帖。')}</p>
        )}
        <label className="line small">
          <input
            type="checkbox"
            checked={!!w.prefs.trackReplies}
            onChange={(e) => act('prefs', { trackReplies: e.target.checked }, '已更新追踪设置')}
          />
          {t('开启公开采集时，定期检查近七天本人作品的新增回复。')}
        </label>
      </div>
    </details>
  )
}
function CommentImport() {
  const { act, w } = useApp()
  const [csv, edit] = useState('')
  const { busy, run } = useJob()
  return (
    <details className="growth-expand">
      <summary>
        {t('导入评论')} · {w.clips?.length || 0}
      </summary>
      <div className="stack-sm">
        <small className="muted">
          {t(
            '每行填写带作者名的 X 评论链接、直接父帖链接和正文。仅保存在当前工作区，重复编号按最新导入的内容更新。',
          )}
        </small>
        <input
          type="file"
          accept=".csv,text/csv"
          aria-label={t('评论表格')}
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f)
              void run(async () => {
                if (f.size > 3000000) throw Error('请使用小于 3 MB 的 CSV 文件')
                edit(await f.text())
              })
            e.target.value = ''
          }}
        />
        <textarea
          rows={3}
          value={csv}
          onChange={(e) => edit(e.target.value)}
          placeholder={
            'url,parent,text\nhttps://x.com/reader/status/…,https://x.com/author/status/…,有部署教程吗？'
          }
        />
        <div className="line wrap">
          <Button
            size="sm"
            busy={busy}
            disabled={!csv.trim()}
            onClick={() =>
              run(async () => {
                if (await act('comments-import', { csv }, '评论已导入')) edit('')
              })
            }
          >
            导入评论表
          </Button>
          {!!w.clips?.length && (
            <Button
              tone="danger"
              size="sm"
              onClick={() =>
                window.confirm(t('清空此工作区手动导入的评论？已创建的选题和互动记录保留。')) &&
                act('comments-clear', {}, '已清空导入记录')
              }
            >
              清空导入记录
            </Button>
          )}
        </div>
      </div>
    </details>
  )
}
function Line({ p, idea }: { p: ReaderLine; idea: (item: Partial<Idea>) => void }) {
  return (
    <div className="stack-xs growth-row">
      <div className="line wrap small">
        <a className="link" href={p.url} target="_blank" rel="noreferrer">
          @{p.handle} <ArrowUpRight aria-hidden="true" size={15} />
        </a>
        {dateKey(p.at)}{' '}
        {p.own ? (
          <Tag>本人</Tag>
        ) : p.answered ? (
          <Tag tone="good">已回应</Tag>
        ) : p.record ? (
          <Tag>{p.record.state}</Tag>
        ) : (
          p.intents.length > 0 && <Tag>待回应</Tag>
        )}
        {p.intents.map((s) => (
          <small className="muted" key={s}>
            {t(s)}
          </small>
        ))}
      </div>
      <Expand text={p.text} lines={4} />
      {p.record?.note && (
        <small>
          {t('备注')} · {p.record.note}
        </small>
      )}
      {p.record?.outcome && <small className="good">{p.record.outcome}</small>}
      {!p.own && (
        <div className="line wrap">
          <A to={'/studio?tab=engage&post=' + p.id} className="link small">
            {t('评论与跟进')} <ArrowRight aria-hidden="true" size={15} />
          </A>
          <Button
            size="sm"
            onClick={() =>
              idea({
                title: p.text.slice(0, 100),
                notes: p.text,
                links: [
                  p.url,
                  ...(p.relation?.parent
                    ? ['https://x.com/' + p.relation.handle + '/status/' + p.relation.parent]
                    : []),
                ],
                reason: '来自 @' + p.handle + ' 的读者反馈',
              })
            }
          >
            转为选题
          </Button>
        </div>
      )}
    </div>
  )
}
export function Readers() {
  const { w } = useApp()
  const [params, patch] = useQuery()
  const tab = params.get('mode') || '需求'
  const [q, filter] = useState('')
  const [limit, more] = useState(12)
  const [item, idea] = useState<Partial<Idea>>()
  const [reader, edit] = useState<{ handle: string; profile?: ReaderNote }>()
  const { threads, inbox, people, demands, keywords, pending } = useMemo(
    () => readerReport(w, w.readerLines || []),
    [w],
  )
  const matches = (s: string) => s.toLowerCase().includes(q.trim().toLowerCase().replace(/^@/, ''))
  const hit = (row: ReaderLine) =>
    matches([row.handle, row.text, row.record?.note, row.record?.outcome, ...row.intents].join(' '))
  const lines = (arr: ReaderLine[]) => arr.map((p) => <Line p={p} key={p.id} idea={idea} />)
  const cards =
    tab === '需求'
      ? demands
          .filter((d) => matches(d.title) || d.rows.some(hit))
          .map((d) => (
            <div className="growth-row stack-sm" key={d.key}>
              <div className="between">
                <b>{d.title}</b>
                <Tag>{d.kind}</Tag>
              </div>
              <div className="line wrap small">
                <span>
                  {d.authors} {t('位读者')} · {d.rows.length} {t('条评论')} · {d.pending} {t('条待回应')}
                </span>
                {d.parent && (
                  <a href={d.parent.url} className="link" target="_blank" rel="noreferrer">
                    {t('原帖')} <ArrowUpRight aria-hidden="true" size={15} />
                  </a>
                )}
              </div>
              <p className="pre">{d.rows.at(-1)!.text.slice(0, 200)}</p>
              <div className="line wrap">
                <Button size="sm" tone="primary" onClick={() => idea(demandIdea(d))}>
                  从需求建选题
                </Button>
                <button
                  className="link small"
                  onClick={() => {
                    filter('')
                    patch({ mode: '对话', root: d.parent?.id || d.rows[0].root })
                  }}
                >
                  {t('查看对话')}
                </button>
              </div>
              <details className="growth-expand">
                <summary>
                  {t('核对原话')} · {d.rows.length}
                </summary>
                {lines(d.rows)}
              </details>
            </div>
          ))
      : tab === '读者'
        ? people
            .filter(
              (p) =>
                matches([p.label, p.profile?.memo, ...(p.profile?.tags || [])].join(' ')) ||
                p.messages.some(hit),
            )
            .map((p) => (
              <div className="growth-row stack-sm" key={p.handle}>
                <div className="between">
                  <div className="line wrap">
                    <b>@{p.handle}</b>
                    <Tag>{p.label}</Tag>
                    {p.profile?.tags.map((s) => (
                      <Tag key={s}>{s}</Tag>
                    ))}
                  </div>
                  <Button size="sm" onClick={() => edit(p)}>
                    编辑关系
                  </Button>
                </div>
                {p.profile?.memo && <p className="pre">{p.profile.memo}</p>}
                <details className="growth-expand">
                  <summary>
                    {p.visits} {t('段对话')} · {p.messages.length} {t('条记录')} · {p.pending}{' '}
                    {t('条待回应')}
                  </summary>
                  {lines(p.messages)}
                </details>
              </div>
            ))
        : tab === '待回应'
          ? pending
              .filter(hit)
              .reverse()
              .map((p) => <Line key={p.id} p={p} idea={idea} />)
          : threads
              .filter((g) => (!params.get('root') || params.get('root') === g.id) && g.messages.some(hit))
              .map((g) => (
                <details key={g.id} className="growth-expand" open={params.get('root') === g.id}>
                  <summary>
                    {g.messages[0].text.slice(0, 54)} · {g.messages.length} {t('条')} · {g.pending}{' '}
                    {t('条待回应')}
                  </summary>
                  {lines(g.messages)}
                </details>
              ))
  return (
    <div className="stack">
      <Box title="读者需求" icon={UsersRound} sub="近 72 小时公开讨论、已保存的互动和导入的评论。">
        <div className="stack">
          {!!inbox.length && (
            <div className="growth-metrics">
              {[
                ['读者', people.length],
                ['提及与留言', inbox.length],
                ['需求分组', demands.length],
                ['待回应', pending.length],
              ].map(([k, v]) => (
                <div className="stack-xs" key={k}>
                  <small className="muted">{t(String(k))}</small>
                  <b>{v}</b>
                </div>
              ))}
            </div>
          )}
          {!!keywords.length && (
            <div className="line wrap small">
              <b>{t('高频词')}</b>
              {keywords.map(([term, n]) => (
                <button key={term} className="btn sm" onClick={() => filter(term)}>
                  {term} · {n}
                </button>
              ))}
            </div>
          )}
          <ReadReplies />
          <CommentImport />
        </div>
      </Box>
      {(inbox.length > 0 || people.length > 0 || threads.length > 0) && (
        <Box title="讨论与跟进" icon={MessagesSquare} sub="参与两段以上对话会标为长期读者，可手动调整。">
          <div className="stack">
            <div className="between">
              <Segments
                items={{ 需求: '需求', 待回应: '待回应', 对话: '对话', 读者: '读者' }}
                value={tab}
                onChange={(mode) => {
                  filter('')
                  more(12)
                  patch({ mode, root: null })
                }}
              />
              <input
                className="reader-search"
                type="search"
                value={q}
                onChange={(e) => {
                  filter(e.target.value)
                  more(12)
                }}
                placeholder={t('搜索原话、作者、标签和备注')}
              />
            </div>
            {params.get('root') && (
              <Button size="sm" onClick={() => patch({ root: null })}>
                查看全部对话
              </Button>
            )}
            {cards.slice(0, limit)}
            {cards.length > limit && <Button onClick={() => more(limit + 12)}>显示更多</Button>}
            {!cards.length && <p className="muted">{t('没有匹配的留言。')}</p>}
          </div>
        </Box>
      )}
      {item && <IdeaForm initial={item} close={() => idea(undefined)} />}
      {reader && <EditReader {...reader} close={() => edit(undefined)} />}
    </div>
  )
}
