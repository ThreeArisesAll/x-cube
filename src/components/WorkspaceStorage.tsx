import { useEffect, useState } from 'react'
import { FolderOpen } from 'lucide-react'
import { editorNames, type EditorEntry, type EditorResult, type Recovery } from '../../shared/editors'
import { download, notify, request, t, useJob } from '../core'
import { useSaveStatus } from '../editorState'
import { Box, Button, Tag } from './ui'

const reasons = { import: '浏览器原件', conflict: '冲突副本', invalid: '格式待检查', restore: '恢复前版本' }
function preview(raw: string) {
  try {
    const content = JSON.parse(raw)
    if (typeof content === 'string') return content.slice(0, 180)
    if (Array.isArray(content))
      return content
        .map((line) => (typeof line === 'string' ? line : line.after))
        .join(' · ')
        .slice(0, 180)
    if (Array.isArray(content.pages)) return content.title + ' · ' + content.pages.length + ' ' + t('页')
    return (
      [content.topic, content.angle, content.reason, content.draft?.title, content.draft?.text]
        .filter(Boolean)
        .join(' · ')
        .slice(0, 180) || raw.slice(0, 160)
    )
  } catch {
    return raw.slice(0, 160)
  }
}
export function WorkspaceStorage() {
  const status = useSaveStatus()
  const [copies, setCopies] = useState<Recovery[]>([])
  const [current, setCurrent] = useState<EditorEntry[]>([])
  const { busy, run, error } = useJob()
  async function refresh() {
    const [saved, archive] = await Promise.all([
      request<EditorEntry[]>('editors'),
      request<Recovery[]>('editors/copies'),
    ])
    setCurrent(saved)
    setCopies(archive)
    return { saved, archive }
  }
  useEffect(() => {
    if (status === '已保存到工作区') void run(refresh)
  }, [status])
  function restore(item: Recovery) {
    if (!window.confirm(t('恢复此版本？工作区现有内容将保留为副本。'))) return
    void run(async () => {
      const version = current.find((e) => e.key === item.key)?.version || 0
      const result = await request<EditorResult>('editors', {
        key: item.key,
        raw: item.raw,
        version,
        restore: true,
      })
      if (result.entry?.raw !== item.raw) throw Error(t('内容有新版本，请刷新后重新选择。'))
      location.reload()
    })
  }
  return (
    <Box title={t('创作数据')} icon={FolderOpen} id="workspace-storage" extra={<Tag>{t(status)}</Tag>}>
      <div className="stack-sm">
        <p className="muted small">
          {t(
            '起草内容、改写历史和排版项目保存在本机当前工作区。使用过其他浏览器时，请在原浏览器打开同一工作区以迁移旧内容。',
          )}
        </p>
        <div className="actions">
          <small className="muted">
            {t('已保存的编辑记录')} · {current.length}
          </small>
          <Button
            size="sm"
            busy={busy}
            disabled={status !== '已保存到工作区'}
            onClick={() =>
              run(async () => {
                const data = await refresh()
                download(
                  new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
                  'editor-data.json',
                )
                notify('已导出编辑内容与副本')
              })
            }
          >
            {t('导出编辑内容与副本')}
          </Button>
          <small className="muted">{t('不包含草稿箱、素材文件和账号设置。')}</small>
        </div>
        {!!copies.length && (
          <details>
            <summary>
              {t('迁移与恢复副本')} · {copies.length}
            </summary>
            {copies.map((item) => {
              const name = editorNames[item.key.split('.')[0] as keyof typeof editorNames]
              return (
                <div className="list-row stack-sm" key={item.id}>
                  <div className="between">
                    <b>
                      {t(name)} · {t(reasons[item.reason])}
                    </b>
                    <small>{new Date(item.saved).toLocaleString()}</small>
                  </div>
                  <div className="clamp small" style={{ overflowWrap: 'anywhere' }}>
                    {preview(item.raw)}
                  </div>
                  <div className="actions">
                    <Button
                      size="sm"
                      onClick={() =>
                        download(
                          new Blob([item.raw], { type: 'text/plain' }),
                          name + '-' + item.id.slice(0, 8) + '.txt',
                        )
                      }
                    >
                      {t('下载原文')}
                    </Button>
                    {item.reason !== 'invalid' &&
                      current.find((e) => e.key === item.key)?.raw !== item.raw && (
                        <Button
                          size="sm"
                          disabled={busy || status !== '已保存到工作区'}
                          onClick={() => restore(item)}
                        >
                          {t('恢复此版本')}
                        </Button>
                      )}
                  </div>
                </div>
              )
            })}
          </details>
        )}
        {error && <span className="bad">{error}</span>}
      </div>
    </Box>
  )
}
