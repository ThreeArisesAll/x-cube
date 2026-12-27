import { useState } from 'react'
import { request, t, useJob, notify } from '../core'
import { Textarea, Button, Segments } from './ui'
import type { Policy } from '../../shared/audience'
import { slug } from '../../shared/types'

export function RankingPool() {
  const { busy, run, error } = useJob()
  const [pool, show] = useState<Policy>()
  const [draft, write] = useState({ ai: '', general: '', excluded: '' })
  const load = (value: Policy) => {
    show(value)
    write({
      ai: value.ai.join('\n'),
      general: value.general.join('\n'),
      excluded: value.excluded.join('\n'),
    })
  }
  return (
    <details
      className="inset"
      id="ranking-pool"
      onToggle={(e) => {
        if (e.currentTarget.open && !pool && !busy)
          void run(async () => load(await request<Policy>('ranking-pool')))
      }}
    >
      <summary>{t('榜单作者范围')}</summary>
      {pool && (
        <form
          className="stack mt"
          onSubmit={(e) => {
            e.preventDefault()
            void run(async () => {
              const parsed = (s: string) =>
                Array.from(
                  new Set(
                    s
                      .split(/[\s,，]+/)
                      .filter(Boolean)
                      .map((v) => {
                        const handle = slug(v)
                        if (!handle) throw Error(t('请检查用户名或主页链接'))
                        return handle.toLowerCase()
                      }),
                  ),
                )
              const ai = parsed(draft.ai),
                general = parsed(draft.general),
                excluded = parsed(draft.excluded)
              if (
                new Set([...ai, ...general, ...excluded]).size !==
                ai.length + general.length + excluded.length
              )
                throw Error(t('同一个账号只能放进一组'))
              if (pool.mode === 'list' && !ai.length && !general.length)
                throw Error(t('请先填写榜单作者名单'))
              load(await request<Policy>('ranking-pool', { mode: pool.mode, ai, general, excluded }))
              notify(t('已更新榜单范围，已定格的名次保留'))
            })
          }}
        >
          <Segments
            value={pool.mode}
            items={{ auto: '自动识别', list: '指定名单', expanded: '扩展库' }}
            onChange={(mode) => show({ ...pool, mode: mode as Policy['mode'] })}
          />
          <p className="small muted">
            {t(
              '自动识别使用最近七天的公开作品和检索记录。至少两篇且半数以上涉及 AI、科技或财经时纳入跟踪。AI 帖单独达到相同条件才进入 AI 池。',
            )}
          </p>
          <p className="small muted">
            {t(
              '自动模式默认使用本地增强榜，公开文本候选和真实检索命中分别标明。切换到跟踪池与热搜可查看严格对照。指定名单不加入本地索引候选。',
            )}
          </p>
          <p className="small muted">
            {t(
              '手动名单优先。指定名单模式只用登记账号、本地用户和热门检索。每行一个用户名或 X 主页。名单决定哪些已采集作品参与排名，不会在 X 上关注作者。',
            )}
          </p>
          <div className="cols-3">
            {(['ai', 'general', 'excluded'] as const).map((k, i) => (
              <label className="field" key={k}>
                {t(['AI 赛道', '全部话题作者', '排除账号'][i])}
                <Textarea
                  autoGrow={false}
                  value={draft[k]}
                  rows={5}
                  placeholder="@username"
                  onChange={(e) => write({ ...draft, [k]: e.target.value })}
                />
              </label>
            ))}
          </div>
          <Button type="submit" busy={busy}>
            {t('保存榜单范围')}
          </Button>
        </form>
      )}
      {error && (
        <p role="alert" className="bad">
          {error}
        </p>
      )}
    </details>
  )
}
