import { useId, useState, type ReactNode } from 'react'
import { ArrowUpRight, Plus, Quote, ShieldCheck, MessageSquarePlus } from 'lucide-react'
import type { Draft } from '../../shared/types'
import { locked } from '../../shared/delivery'
import { articleTitle } from '../../shared/editorial'
import { A, lang, t, useApp } from '../core'
import { Select, Button, Expand, Modal, Segments } from '../components/ui'
import { IdeaForm } from './IdeaForm'
import { VersionCompare } from './VersionCompare'

export type ReferenceTab = 'source' | 'comments' | 'brief'

export function ReferencePanel({
  children,
  options,
  tab,
  show,
  append,
  choice,
  pick,
  saved,
  annotate,
  close,
}: {
  children: ReactNode
  options: ReactNode
  tab: ReferenceTab
  show: (tab: ReferenceTab) => void
  append: (s: string) => void
  choice: string
  pick: (id: string) => void
  saved?: Draft
  annotate: () => void
  close?: () => void
}) {
  const [adding, add] = useState(false)
  const sourceId = useId()
  const { w } = useApp()
  const items = w.ideas || []
  const selected = items.find((i) => i.id === choice)
  const quote = selected && (selected.evidence?.quote || selected.notes || selected.title)
  const library = (
    <A to="/studio?tab=ideas#library" className="line link small">
      {t('创作库')} <ArrowUpRight size={16} />
    </A>
  )
  const panel = (
    <div className="stack desk-references">
      {!close && (
        <div className="between">
          <h2>{t('写作参考')}</h2>
          {library}
        </div>
      )}
      <Segments
        label={t('写作参考')}
        value={tab}
        onChange={show}
        items={{ source: '素材', comments: '批注', brief: '写作要求' }}
      />
      <div className="reference-tab" hidden={tab !== 'source'}>
        <div className="stack">
          <div className="source-picker stack-sm">
            <div className="between source-heading">
              <label className="line" htmlFor={items.length ? sourceId : undefined}>
                <Quote size={16} />
                {t('原始素材')}
              </label>
              <button
                type="button"
                className="line link small"
                aria-haspopup="dialog"
                onClick={() => add(true)}
              >
                <Plus size={15} />
                {t('添加素材')}
              </button>
            </div>
            {items.length ? (
              <Select id={sourceId} value={choice} onChange={(e) => pick(e.target.value)}>
                <option value="">{t('选择选题或素材')}</option>
                {items.map((i) => (
                  <option value={i.id} key={i.id}>
                    {i.title}
                  </option>
                ))}
              </Select>
            ) : (
              <p className="muted small">{t('把采访、笔记或读者的问题放在手边。')}</p>
            )}
            {quote && selected && (
              <>
                <blockquote lang={lang === 'en' && /\p{Script=Han}/u.test(quote) ? 'zh' : undefined}>
                  <Expand key={selected.id} text={quote} />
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
            )}
            {adding && (
              <IdeaForm
                initial={{ kind: '素材' }}
                onSaved={(item) => pick(item.id)}
                close={() => add(false)}
              />
            )}
          </div>
          {children}
        </div>
      </div>
      {tab === 'comments' && (
        <div className="reference-tab stack-sm saved-comments">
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
      <div className="reference-tab" hidden={tab !== 'brief'}>
        {options}
      </div>
    </div>
  )
  return close ? (
    <Modal title="写作参考" extra={library} close={close}>
      {panel}
    </Modal>
  ) : (
    panel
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
            <Select value={id} onChange={(e) => set(e.target.value)}>
              <option value="">{t('从草稿箱选择')}</option>
              {w.drafts.map((d) => (
                <option key={d.id} value={d.id}>
                  {(articleTitle(d) || d.text).slice(0, 68)}
                </option>
              ))}
            </Select>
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
