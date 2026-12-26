import { useState, type ReactNode } from 'react'
import { ArrowUpRight, Plus, Quote, ShieldCheck, MessageSquarePlus } from 'lucide-react'
import type { Draft } from '../../shared/types'
import { locked } from '../../shared/delivery'
import { articleTitle } from '../../shared/editorial'
import { A, lang, t, useApp } from '../core'
import { Button, Modal, Segments } from '../components/ui'
import { VersionCompare } from './VersionCompare'

export function ReferencePanel({
  children,
  options,
  append,
  choice,
  pick,
  saved,
  annotate,
  drawer = false,
}: {
  children: ReactNode
  options: ReactNode
  append: (s: string) => void
  choice: string
  pick: (id: string) => void
  saved?: Draft
  annotate: () => void
  drawer?: boolean
}) {
  const [tab, show] = useState('source')
  const { w } = useApp()
  const items = w.ideas || []
  const selected = items.find((i) => i.id === choice)
  const quote = selected && (selected.evidence?.quote || selected.notes || selected.title)
  return (
    <div className="stack desk-references">
      <div className="between">
        {!drawer && <h2>{t('写作参考')}</h2>}
        <A to="/studio?tab=ideas#library" className="line link small">
          {t('创作库')} <ArrowUpRight size={16} />
        </A>
      </div>
      <Segments
        label={t('写作参考')}
        value={tab}
        onChange={show}
        items={{ source: '素材', comments: '批注', brief: '写作要求' }}
      />
      <div hidden={tab !== 'source'}>
        <div className="stack">
          <div className="source-picker stack-sm">
            <label className="field">
              <span className="line">
                <Quote size={16} />
                {t('原始素材')}
              </span>
              {items.length ? (
                <select value={choice} onChange={(e) => pick(e.target.value)}>
                  <option value="">{t('选择选题或素材')}</option>
                  {items.map((i) => (
                    <option value={i.id} key={i.id}>
                      {i.title}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="muted">{t('把采访、笔记或读者的问题放在手边。')}</span>
              )}
            </label>
            {quote && selected ? (
              <>
                <blockquote
                  className="pre extract-lines"
                  tabIndex={0}
                  lang={lang === 'en' && /\p{Script=Han}/u.test(quote) ? 'zh' : undefined}
                >
                  {quote}
                </blockquote>
                <div className="between">
                  <A to={'/studio?tab=ideas#material-' + selected.id} className="link small">
                    {t('出处')}
                  </A>
                  <Button tone="light" size="sm" onClick={() => append(quote)}>
                    <Plus />
                    {t('追加到正文')}
                  </Button>
                </div>
              </>
            ) : (
              !items.length && (
                <A className="link line" to="/studio?tab=ideas">
                  <Plus size={16} />
                  {t('添加素材')}
                </A>
              )
            )}
          </div>
          {children}
        </div>
      </div>
      {tab === 'comments' && (
        <div className="stack-sm saved-comments">
          {saved ? (
            <>
              <b>{articleTitle(saved) || saved.text.slice(0, 68)}</b>
              <small className="muted">{t('批注与配图属于已存稿。当前编辑的正文会单独暂存。')}</small>
              {saved.annotations
                ?.filter((c) => !c.resolved)
                .map((c) => (
                  <section className="stack-xs" key={c.id}>
                    {c.anchor && <blockquote>{c.anchor.quote}</blockquote>}
                    <p>{c.messages.at(-1)?.text}</p>
                  </section>
                ))}
              {saved.status === '草稿' && !locked(saved.delivery) && (
                <Button tone="light" onClick={annotate}>
                  <MessageSquarePlus />
                  {t('批注改稿')}
                </Button>
              )}
              <A to={'/drafts?draft=' + saved.id} className="link">
                {t('查看已存草稿')} <ArrowUpRight size={16} />
              </A>
            </>
          ) : (
            <>
              <p className="muted">{t('保存草稿后，可以划词批注、回复问题和添加配图。')}</p>
              <A to="/drafts" className="link">
                {t('打开草稿箱')} <ArrowUpRight size={16} />
              </A>
            </>
          )}
        </div>
      )}
      <div hidden={tab !== 'brief'}>{options}</div>
    </div>
  )
}

export function DraftCompare({
  text,
  title,
  saved,
  close,
}: {
  text: string
  title?: string
  saved?: Draft
  close: () => void
}) {
  const { w } = useApp()
  const [id, set] = useState(saved?.id || '')
  const row = w.drafts.find((d) => d.id === id)
  const versions = row
    ? [
        { label: t('已存草稿'), text: row.text, title: articleTitle(row) },
        ...(row.versions || []).map((v, i) => ({
          label: t('修改历史') + ' · v' + (row.versions!.length - i),
          text: v,
          title: row.edits?.[i]?.title,
        })),
      ]
    : []
  return (
    <Modal className="record-dialog" title="版本比较" close={close}>
      <div className="stack">
        {w.drafts.length ? (
          <label className="field">
            {t('选择对照稿')}
            <select value={id} onChange={(e) => set(e.target.value)}>
              <option value="">{t('从草稿箱选择')}</option>
              {w.drafts.map((d) => (
                <option key={d.id} value={d.id}>
                  {(articleTitle(d) || d.text).slice(0, 68)}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p>{t('保存第一篇草稿后，可以在这里比较修改。')}</p>
        )}
        {row && (
          <>
            <VersionCompare key={id} text={text} title={title} versions={versions} />
            <A to={'/drafts?draft=' + row.id} className="link">
              {t('打开已存稿，查看历史和选用理由')} <ArrowUpRight size={15} />
            </A>
          </>
        )}
      </div>
    </Modal>
  )
}
export function WritingChecks({ text, saved, close }: { text: string; saved?: Draft; close: () => void }) {
  const groups = [
    ['数字', text.match(/\d+(?:[.,]\d+)*%?/g)],
    ['引文', text.match(/[“「][^”」\n]+[”」]/g)],
    ['链接', text.match(/https?:\/\/[^\s]+/g)],
  ] as const
  return (
    <Modal title="发前检查" close={close}>
      <div className="stack">
        <p className="line">
          <ShieldCheck size={18} />
          {t('请逐项核对原文，数字和引文尚未验证。')}
        </p>
        {groups.map(([label, items]) => (
          <div className="stack-xs" key={label}>
            <b>{t(label)}</b>
            <p>{items?.join(' · ') || '—'}</p>
          </div>
        ))}
        <p>{t(/〔.*?〕|待补|TODO/.test(text) ? '有占位内容没有替换。' : '未发现未替换的模板标记。')}</p>
        {saved && saved.text === text ? (
          <A className="link" to={'/drafts?draft=' + saved.id}>
            {t('在草稿箱检查原创性与事实')}
          </A>
        ) : (
          <small className="muted">{t('保存草稿后，可在草稿箱核对与本地参考的重合片段。')}</small>
        )}
      </div>
    </Modal>
  )
}
