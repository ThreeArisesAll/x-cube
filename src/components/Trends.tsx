import { fmt, t } from '../core'
import {
  CartesianGrid,
  LineChart,
  Line,
  BarChart,
  Bar,
  Tooltip,
  XAxis,
  YAxis,
  ResponsiveContainer,
} from 'recharts'
type Point = { name: string; value: number | null }
export function Trend({
  rows,
  label,
  height = 225,
  bar = false,
  mini = false,
}: {
  rows: Point[]
  label: string
  height?: number
  bar?: boolean
  mini?: boolean
}) {
  if (!rows.some((row) => row.value != null))
    return <div className="small muted">{t('暂时没有可绘制的快照。')}</div>
  const Chart = bar ? BarChart : LineChart
  return (
    <div style={{ height, width: '100%', minWidth: 0 }}>
      <ResponsiveContainer width="100%" height={height} minWidth={1} minHeight={1}>
        <Chart
          aria-label={label}
          data={rows}
          margin={
            mini ? { left: 2, top: 4, right: 2, bottom: 2 } : { left: 0, right: 22, top: 12, bottom: 4 }
          }
        >
          {!mini && <CartesianGrid vertical={false} strokeDasharray="4 6" stroke="var(--border)" />}
          {!mini && (
            <XAxis
              dataKey="name"
              tick={{ fontSize: 12, fill: 'var(--sub)' }}
              axisLine={false}
              tickLine={false}
              minTickGap={15}
            />
          )}
          <YAxis
            hide={mini}
            domain={bar ? [0, 'auto'] : ['auto', 'auto']}
            tick={{ fontSize: 12, fill: 'var(--sub)' }}
            axisLine={false}
            tickLine={false}
            width={56}
            tickFormatter={(n) => fmt(n)}
          />
          <Tooltip
            contentStyle={{
              fontSize: 12,
              background: 'var(--paper)',
              border: '1px solid var(--border)',
              borderRadius: 10,
            }}
            cursor={{ stroke: 'var(--sub)', fill: 'var(--soft)' }}
          />
          {bar ? (
            <Bar
              dataKey="value"
              name={label}
              fill="var(--accent)"
              maxBarSize={26}
              isAnimationActive={false}
            />
          ) : (
            <Line
              type="linear"
              dataKey="value"
              name={label}
              stroke="var(--accent)"
              strokeWidth={mini ? 2 : 2.8}
              isAnimationActive={false}
              dot={{ r: mini ? 1 : 3.5, fill: 'var(--accent)', stroke: 'var(--paper)', strokeWidth: 1 }}
              activeDot={{ r: 5, fill: 'var(--fire)', stroke: 'var(--paper)' }}
            />
          )}
        </Chart>
      </ResponsiveContainer>
    </div>
  )
}
