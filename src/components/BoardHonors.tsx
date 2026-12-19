import { Trophy } from 'lucide-react'
import { A, t, useApp, message } from '../core'
import { Box } from './ui'

export function BoardHonors() {
  const { w } = useApp()
  if (!w.honors) return null
  return (
    <Box
      title={t('各榜战绩')}
      icon={Trophy}
      sub={t('只统计已定格榜单的前 10 名。同一张榜同一期有多条作品时，只记最高名次。')}
    >
      {w.honors.length ? (
        <div className="stack">
          {w.honors.map((entry) => (
            <details key={entry.name} className="inset">
              <summary>
                <b>{t(entry.name)}</b> ·{' '}
                {message('上榜 {0} 期，最高第 {1} 名', entry.history.length, entry.best)}
                <span className="muted small">
                  {' '}
                  · {message('冠军 {0} · 亚军 {1} · 季军 {2}', entry.gold, entry.silver, entry.bronze)}
                </span>
              </summary>
              {entry.history.map((h) => (
                <A key={h.date} className="between list-row link" to={h.path}>
                  <span>
                    {h.date} · #{h.rank}
                  </span>
                  <span>{message('第 {0} 次上榜', h.ordinal)} →</span>
                </A>
              ))}
            </details>
          ))}
        </div>
      ) : (
        <div className="between wrap">
          <span className="small muted">{t('暂无已定格的前十名记录。')}</span>
          <A className="link" to="/rankings/daily">
            {t('日榜与周榜归档')} →
          </A>
        </div>
      )}
    </Box>
  )
}
