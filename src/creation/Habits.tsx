import { useMemo, useState } from 'react'
import { BookCheck, Plus, Sparkles } from 'lucide-react'
import { editHistory, type Habit, type Example } from '../../shared/habits'
import { A, request, t, useApp, useJob } from '../core'
import { Box, Button, Tag } from '../components/ui'
import { Diff } from '../components/Diff'
import { WriterSelect } from '../components/WriterSelect'

function ExampleDiff({ example: e }: { example: Example }) {
  return (
    <div className="stack-xs">
      <div className="line wrap small">
        <Tag>{e.title ? '标题' : '正文'}</Tag>
        {e.legacy && <Tag>历史修改 · 来源未标记</Tag>}
        <A className="link" to={'/drafts?draft=' + e.draftId}>
          查看原稿 ↗
        </A>
      </div>
      <Diff before={e.before} after={e.after} mode="diff" />
    </div>
  )
}
export function Habits({
  value,
  change,
  save,
  saving,
}: {
  value: Habit[]
  change: (v: Habit[]) => void
  save: () => void
  saving: boolean
}) {
  const { w } = useApp()
  const { samples, suggestions } = useMemo(() => editHistory(w.drafts), [w.drafts])
  const { run, busy, error } = useJob()
  const [ids, select] = useState<string[]>([])
  const [generated, set] = useState<Habit[]>()
  const [manual, input] = useState('')
  const [limit, more] = useState(8)
  const included = (rule: string) => value.some((h) => h.rule.trim() === rule.trim())
  const patch = (i: number, next: Partial<Habit>) =>
    change(value.map((h, j) => (j === i ? { ...h, ...next } : h)))
  const learn = () =>
    run(async () => {
      const result = await request<Habit[]>('editorial/habits', { ids })
      set(result)
    })
  const examples = (h: Habit) => {
    const rows = h.sources.flatMap((key) => samples.find((e) => e.id === key) ?? [])
    return rows.length ? (
      <details className="small">
        <summary className="accent">
          {t('查看改稿依据')} · {rows.length}
        </summary>
        <div className="stack-sm mt">
          {rows.map((e) => (
            <ExampleDiff key={e.id} example={e} />
          ))}
        </div>
      </details>
    ) : null
  }
  const candidates = (rows: Habit[]) =>
    rows
      .filter((h) => !included(h.rule))
      .map((h, i) => (
        <div className="inset stack-xs" key={i}>
          <div className="between">
            <p className="grow">{h.rule}</p>
            <Button size="sm" disabled={value.length >= 24} onClick={() => change([...value, h])}>
              采纳
            </Button>
          </div>
          {examples(h)}
        </div>
      ))
  return (
    <Box
      title="改稿习惯"
      id="habits"
      icon={BookCheck}
      extra={<Tag>{value.filter((h) => h.enabled).length} / 24</Tag>}
      sub="保存后，只有启用的规则会用于 AI 写作。原稿片段不会随规则发送。"
    >
      <div className="stack">
        {value.map((h, i) => (
          <div key={i} className="stack-xs">
            <div className="line">
              <input
                type="checkbox"
                aria-label={t('启用习惯') + ' ' + (i + 1)}
                checked={h.enabled}
                onChange={(e) => patch(i, { enabled: e.target.checked })}
              />
              <input
                className="grow"
                aria-label={t('改稿习惯') + ' ' + (i + 1)}
                value={h.rule}
                maxLength={240}
                onChange={(e) => patch(i, { rule: e.target.value })}
              />
              <Button size="sm" tone="ghost" onClick={() => change(value.filter((_, j) => i !== j))}>
                移除
              </Button>
            </div>
            {examples(h)}
          </div>
        ))}
        <div className="line">
          <input
            className="grow"
            maxLength={240}
            value={manual}
            placeholder={t('例如，用具体的现场动作开头')}
            onChange={(e) => input(e.target.value)}
          />
          <Button
            disabled={!manual.trim() || included(manual) || value.length >= 24}
            onClick={() => {
              change([...value, { rule: manual.trim(), enabled: true, sources: [] }])
              input('')
            }}
          >
            <Plus />
            {t('添加习惯')}
          </Button>
        </div>
        <div className="actions">
          <Button tone="primary" disabled={value.some((h) => !h.rule.trim())} busy={saving} onClick={save}>
            保存档案与习惯
          </Button>
        </div>
        <div className="stack-sm">
          <b>{t('本地建议')}</b>
          {suggestions.some((h) => !included(h.rule)) ? (
            candidates(suggestions)
          ) : (
            <small className="muted">
              {t('同一种修改出现两次后，这里会推荐可采纳的写法。AI 改稿和撤回不计入。')}
            </small>
          )}
        </div>
        {!!samples.length && (
          <details className="growth-expand">
            <summary>
              {t('从修改记录提炼')} · {samples.length}
            </summary>
            <div className="stack-sm mt">
              <small className="muted">
                {t('勾选 2 至 12 段修改。点击 AI 总结时只发送选中片段，建议经采纳并保存后生效。')}
              </small>
              <div className="voice-samples stack-sm">
                {samples.slice(0, limit).map((s, i) => (
                  <div key={s.id} className="line start inset">
                    <input
                      type="checkbox"
                      disabled={busy || (!ids.includes(s.id) && ids.length >= 12)}
                      aria-label={t('选择改稿片段') + ' ' + (i + 1)}
                      checked={ids.includes(s.id)}
                      onChange={(e) =>
                        select(e.target.checked ? [...ids, s.id] : ids.filter((id) => id !== s.id))
                      }
                    />
                    <div className="grow">
                      <ExampleDiff example={s} />
                    </div>
                  </div>
                ))}
                {samples.length > limit && (
                  <button className="link" onClick={() => more(limit + 12)}>
                    {t('查看更多')}
                  </button>
                )}
              </div>
              <WriterSelect />
              <div className="actions">
                <Button disabled={ids.length < 2} busy={busy} onClick={learn}>
                  <Sparkles />
                  {t('AI 总结习惯')} · {ids.length}
                </Button>
              </div>
              {generated &&
                (generated.some((h) => !included(h.rule)) ? (
                  candidates(generated)
                ) : (
                  <small>{t('没有新的重复习惯。')}</small>
                ))}
              {error && <span className="bad">{error}</span>}
            </div>
          </details>
        )}
      </div>
    </Box>
  )
}
