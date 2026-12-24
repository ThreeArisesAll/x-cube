import { useCollection } from '../collection'
import { useApp, useJob, request, t } from '../core'
import { Button } from '../components/ui'

export function ReadPublication({ id }: { id: string }) {
  const { status } = useCollection()
  const { reload, toast } = useApp()
  const { busy, run, error } = useJob()
  return (
    <div className="stack-xs">
      <Button
        size="sm"
        busy={busy}
        disabled={!status?.masterEnabled}
        title={t('只向 FxEmbed 请求已登记的公开帖子编号')}
        onClick={() =>
          run(async () => {
            await request('publication-read/' + id, {})
            await reload()
            toast('已核对公开原帖')
          })
        }
      >
        核对公开原帖
      </Button>
      {error && <small className="bad">{error}</small>}
    </div>
  )
}
