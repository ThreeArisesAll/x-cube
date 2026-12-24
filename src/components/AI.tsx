import { useCollection } from '../collection'
import { t } from '../core'
import { useEffect, useState } from 'react'
import Markdown from 'react-markdown'
import { Sparkles } from 'lucide-react'
import { request, useJob, useApp } from '../core'
import { Button, CopyButton, Tag } from './ui'
export function Report({
  op,
  text,
  label,
  details,
  postId,
  autoTitle,
  style,
  language,
}: {
  op: string
  text: string
  label: string
  details?: string
  postId?: string
  autoTitle?: string
  style?: string
  language?: string
}) {
  const { busy, error, run } = useJob()
  const [result, set] = useState(''),
    { w } = useApp()
  useEffect(() => set(''), [text, op, postId, style, language])
  const start = () =>
    run(async () => {
      const { result } = await request<{ result: string }>('generate', {
        op,
        text,
        details,
        ref: postId,
        language,
        style,
      })
      set(result)
    })
  return (
    <div className="stack-sm">
      <div className="actions">
        <Button tone="primary" busy={busy} disabled={!text.trim()} onClick={start}>
          <Sparkles />
          {busy ? t('正在生成…') : label}
        </Button>
        <span className="small muted">
          {w.prefs.writer === 'codex'
            ? t('Codex · 本机 ChatGPT 登录')
            : w.providers.grok
              ? t('SuperGrok · 仅使用订阅内额度')
              : t('本机尚未连接只读助手')}
        </span>
      </div>
      {error && <div className="inset bad">{error}</div>}
      {result && (
        <div className="inset stack-sm">
          <div className="between">
            <Tag>{autoTitle || '分析结果'}</Tag>
            <CopyButton value={result} />
          </div>
          <div className="prose">
            <Markdown>{result}</Markdown>
          </div>
        </div>
      )}
    </div>
  )
}
export function Lookup({
  account = '',
  label = '更新公开数据',
  query = '',
}: {
  account?: string
  label?: string
  query?: string
}) {
  const { w } = useApp(),
    { run, busy, error } = useJob(),
    { control, status } = useCollection()
  const target = account || query.trim(),
    kind = account ? 'author' : 'lookup'
  const feed = status?.queue.find((f) => f.kind === kind && f.target.toLowerCase() === target.toLowerCase())
  const active = feed && status?.running?.kind === kind && status.running.target === feed.target
  return (
    <div className="stack-xs">
      <Button
        size="sm"
        busy={busy || active}
        disabled={
          !status?.masterEnabled || !!status.paused || !!feed?.queued || !target || !w.providers.grok
        }
        title={t('通过 SuperGrok 搜索公开帖子')}
        onClick={() => run(() => control('search', account ? { account, days: 30 } : { query, days: 7 }))}
      >
        {active ? t('正在检索公开帖子…') : feed?.queued ? t('已排队') : label}
      </Button>
      {error && <small className="bad">{error}</small>}
    </div>
  )
}

export function UpdatePost({ url }: { url: string }) {
  const { status } = useCollection()
  const { run, busy, error } = useJob(),
    { reload, toast } = useApp()
  return (
    <div className="stack-xs">
      <Button
        size="sm"
        busy={busy}
        disabled={!status?.masterEnabled}
        title={t(status?.masterEnabled ? '通过只读 X 搜索核对这条帖子的最新公开数据' : '采集已关闭')}
        onClick={() =>
          run(async () => {
            await request('update-post', { url })
            await reload()
            toast('帖子快照已更新')
          })
        }
      >
        {busy ? t('正在检索公开帖子…') : t('更新这条帖子')}
      </Button>
      {error && <small className="bad">{error}</small>}
    </div>
  )
}
