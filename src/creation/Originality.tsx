import { useState, useEffect } from 'react'
import { ArrowUpRight, ShieldCheck } from 'lucide-react'
import { A, t, useApp, request, useJob } from '../core'
import { Button, Tag } from '../components/ui'
import type { reviewOriginality } from '../../shared/originality'
import { goals } from '../../shared/creator'
import type { Draft } from '../../shared/types'
import { citedEntries, entryPath } from '../../shared/knowledge'
import { useKnowledge } from './KnowledgePicker'
export function Originality({ draft: d, close }: { draft: Draft; close: () => void }) {
  const { act } = useApp()
  const [check, show] = useState<ReturnType<typeof reviewOriginality>>()
  const { busy, run, error } = useJob()
  const [copy, set] = useState('')
  const [point, note] = useState(d.brief?.angle || '')
  const knowledge = useKnowledge(!!d.citations?.length)
  const citations = knowledge.items ? citedEntries(knowledge.items, d.citations || [], d.brief?.goal) : []
  useEffect(() => {
    void run(async () => {
      const { check } = await request<{ check: ReturnType<typeof reviewOriginality> }>(
        'draft-check/' + d.id,
        { kind: 'original' },
      )
      show(check)
    })
  }, [d.id, run])
  if (!check) return <span className={error ? 'bad' : 'muted'}>{error || t('正在比对本地样本…')}</span>
  const high = check.hits.some((m) => m.high)
  const rewrite = () =>
    run(async () => {
      const brief = d.brief
      const { result } = await request<{ result: string[] }>('generate', {
        op: 'write',
        alternative: true,
        text: point,
        goal: brief ? goals[brief.goal] : undefined,
        details: [brief?.topic, brief?.details].filter(Boolean).join('\n'),
      })
      const { candidate } = await request<{ candidate?: string }>('draft-check/' + d.id, {
        kind: 'original',
        alternatives: result,
      })
      if (!candidate) throw Error('新版本仍有较长重合，请增加你的实际案例后再试。')
      set(candidate)
    })
  return (
    <section className="inset stack-sm">
      <div className="line">
        <ShieldCheck size={17} />
        <b>{t('原创性与事实核对')}</b>
      </div>
      <p className="small muted">
        {t('已对比')} {check.checked} {t('条参考和')} {check.own}{' '}
        {t('条本人的原创。仅检测措辞重合，不判断事实真伪或抄袭。')}
      </p>
      {!!check.missing && (
        <span className="warn">
          {check.missing} {t('条参考尚无本地正文，未参与比对。')}
        </span>
      )}
      {!!check.repeated.length && (
        <details>
          <summary>{t('过去写过这个选题，核对观点和案例')}</summary>
          <div className="stack-xs mt">
            {check.repeated.map((s) => (
              <a key={s.id} className="link" target="_blank" rel="noreferrer" href={s.url}>
                {s.text} <ArrowUpRight aria-hidden="true" size={15} />
              </a>
            ))}
          </div>
        </details>
      )}
      {!!check.forbidden.length && (
        <span className="bad">
          {t('命中禁用表达')} · {check.forbidden.join('、')}
        </span>
      )}
      {check.hits.map((m) => (
        <div key={m.id} className="stack-xs">
          <div className="line wrap">
            <Tag tone={m.high ? 'bad' : ''}>{m.own ? '与本人作品重合' : '与参考帖重合'}</Tag>
            <b>{m.coverage}%</b>
            <a href={m.url} target="_blank" rel="noreferrer" className="link">
              @{m.handle} <ArrowUpRight aria-hidden="true" size={15} />
            </a>
          </div>
          <span>「{m.excerpt}」</span>
        </div>
      ))}
      {!check.hits.length && !!(check.own + check.checked) && (
        <small className="good">{t('当前样本中没有明显重合的片段。')}</small>
      )}
      {check.experience && <p>{t('请确认文中第一人称经历确由你本人完成。')}</p>}
      {!!d.citations?.length && (
        <div className="stack-xs small">
          <b>{t('核对知识引用')}</b>
          {knowledge.error ? (
            <Button size="sm" onClick={knowledge.reload}>
              {t('重新加载')}
            </Button>
          ) : (
            !knowledge.items && <span role="status">{t('加载中…')}</span>
          )}
          {citations.map(({ ref, item }, n) => (
            <A
              className={item ? 'link' : 'link warn'}
              key={ref.id}
              to={entryPath(ref.id) + '&v=' + ref.version}
              target="_blank"
              rel="noreferrer"
            >
              {n + 1}. {item?.title || t('原引用已变化或不再适用，发布前请核对')} · v{ref.version}{' '}
              <ArrowUpRight aria-hidden="true" size={15} />
            </A>
          ))}
          <small className="muted">
            {t('数字或链接相同只表明原文中出现过，仍需核对单位、语境和有效期。')}
          </small>
        </div>
      )}
      {!!check.facts.length && (
        <div className="stack-xs">
          <b>{t('请核对数字和链接')}</b>
          {check.facts.map((f) => {
            const matches = citations.filter((c) => c.facts?.has(f.claim))
            return (
              <div className="line wrap small" key={f.claim}>
                <b>{f.claim}</b>
                {matches.map(({ ref, item }) => (
                  <A
                    className="link"
                    key={ref.id}
                    to={entryPath(ref.id) + '&v=' + ref.version}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {item?.title} · v{ref.version} <ArrowUpRight aria-hidden="true" size={15} />
                  </A>
                ))}
                {f.source && (
                  <a href={f.source} className="link" target="_blank" rel="noreferrer">
                    {t('在参考帖中出现，核对出处')} <ArrowUpRight aria-hidden="true" size={15} />
                  </a>
                )}
                {!f.source && !matches.length && <span className="muted">{t('请补充依据')}</span>}
              </div>
            )
          })}
        </div>
      )}
      {high && (d.parts?.length || 0) > 1 && (
        <p className="warn">{t('请在串推编辑器分别改写重合的段落。')}</p>
      )}
      {high && (d.parts?.length || 0) <= 1 && (
        <div className="stack-xs">
          <p className="warn">{t('重合较多。可只用自己的观点和实测重新起草。')}</p>
          <textarea
            value={point}
            onChange={(e) => note(e.target.value)}
            placeholder={t('输入可独立核实的事实或个人观点')}
            maxLength={3000}
          />
          <Button onClick={rewrite} disabled={!point.trim()} busy={busy}>
            不带参考重新生成（使用订阅）
          </Button>
          {error && <p className="bad">{error}</p>}
          {copy && (
            <>
              <p className="pre">{copy}</p>
              <Button
                tone="primary"
                onClick={async () => {
                  if (
                    await act(
                      'draft',
                      { id: d.id, expected: d.updated, text: copy, assisted: true },
                      '已保留原稿并采用新版本',
                    )
                  )
                    close()
                }}
              >
                采用新版本
              </Button>
            </>
          )}
        </div>
      )}
    </section>
  )
}
