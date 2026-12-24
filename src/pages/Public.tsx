import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { A, request, download, useTitle, t } from '../core'
import { Button, Busy, CopyButton } from '../components/ui'
import { Topbar } from '../components/Shell'
import { Download } from 'lucide-react'
import './public.css'
export function PublicFooter() {
  return (
    <nav className="public-footer actions">
      {[
        ['方法论', 'methodology'],
        ['运营指南', 'guides'],
        ['更新日志', 'changelog'],
        ['广告合作', 'ads'],
        ['隐私说明', 'privacy'],
        ['使用说明', 'terms'],
      ].map(([n, p]) => (
        <A key={n} to={'/' + p}>
          {n}
        </A>
      ))}
    </nav>
  )
}
export function Shared() {
  const { id } = useParams(),
    [card, set] = useState<{ image: string; name: string; title: string; handle: string }>(),
    [error, fail] = useState('')
  useEffect(() => {
    request<typeof card>('share/' + encodeURIComponent(id || ''))
      .then(set)
      .catch((e) => fail(e.message))
  }, [id])
  useTitle(card?.title || '分享卡片')
  return (
    <>
      <Topbar guest />
      <main className="public-wrap" style={{ maxWidth: 720 }}>
        {card ? (
          <div className="stack-lg">
            <h1>{card.title}</h1>
            <p>
              {card.name} · @{card.handle}
            </p>
            <img src={card.image} alt={card.title} style={{ maxHeight: '70vh', objectFit: 'contain' }} />
            <div className="actions">
              <Button onClick={() => download(card.image, card.title + '.png')}>
                <Download />
                {t('下载')}
              </Button>
              <CopyButton value={location.href} label={t('复制卡片链接')} />
              <A className="btn primary" to="/account?tab=cards">
                {t('制作我的卡片')}
              </A>
            </div>
          </div>
        ) : (
          error || <Busy />
        )}
      </main>
    </>
  )
}
export function InviteNote({ code }: { code: string }) {
  const [msg, set] = useState(t('正在核对邀请链接…'))
  useEffect(() => {
    request<{ name: string }>('invitation/' + encodeURIComponent(code))
      .then((r) => set(r.name + ' ' + t('邀请你打开创意工坊。')))
      .catch((e) => set(e.message))
  }, [code])
  return <div className="inset">{msg}</div>
}
