import { useState, useRef, useEffect, useMemo } from 'react'
import { Copy, Download, Share2, Info, Palette, Check, Image, Send } from 'lucide-react'
import { clock, md, useApp, useQuery, t, copy, request, download, useJob, intent } from '../core'
import { Box, Button, Modal, Tag, Segments, CopyButton } from '../components/ui'
import { cardNames, cardModel } from './cardData'
import type { CardModel } from './cardData'
import { drawCard, palettes } from './drawCard'
import { same } from '../../shared/types'
import type { Post } from '../../shared/types'
import './cards.css'

export function useCardModel(kind: string, name: string, postId = '') {
  const { w } = useApp()
  const peer =
    kind === 'duel' &&
    w.people.some((p) => same(p.handle, name)) &&
    !w.posts.some((p) => same(p.handle, name))
      ? name.toLowerCase()
      : ''
  const [data, set] = useState<{ name: string; revision: number; posts: Post[]; error?: string }>()
  useEffect(() => {
    if (!peer) return
    let current = true
    const timer = setTimeout(() => {
      request<Post[]>('card-peer/' + peer)
        .then((posts) => {
          if (current) set({ name: peer, revision: w.revision, posts })
        })
        .catch((e) => {
          if (current) set({ name: peer, revision: w.revision, posts: [], error: e.message })
        })
    }, 160)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [peer, w.revision])
  return useMemo(() => {
    if (!peer) return cardModel(w, kind, name, postId)
    if (data?.name !== peer || data.revision !== w.revision || data.error) {
      const lock = (data?.name === peer && data.error) || t('加载中…')
      return { ...cardModel(w, kind, name, postId), lock, desc: lock }
    }
    return cardModel({ ...w, posts: [...w.posts, ...data.posts] }, kind, name, postId)
  }, [w, kind, name, postId, peer, data])
}
export function CardPreview({
  model,
  index,
  small = false,
}: {
  model: CardModel
  index: number
  small?: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    { w } = useApp()
  useEffect(() => {
    if (canvas.current)
      drawCard(
        canvas.current!,
        model,
        index,
        model.kind === 'invite' ? w.origin + '/i/' + w.me.code : '',
        small ? 0.32 : 1,
      )
  }, [model, index, small, w.me.code, w.origin])
  return <canvas ref={canvas} aria-label={model.title} className="poster" />
}
export function CardMaker({
  kind,
  opponent = '',
  close,
  postId = '',
}: {
  kind: string
  opponent?: string
  close: () => void
  postId?: string
}) {
  const { w, reload } = useApp(),
    [theme, set] = useState(Math.max(0, Object.keys(cardNames).indexOf(kind)) % 7),
    [url, update] = useState(''),
    [scale, size] = useState('1')
  const [name, choose] = useState(
    opponent || w.people.find((p) => !same(p.handle, w.me.handle))?.handle || '',
  )
  const model = useCardModel(kind, name, postId)
  const { busy, error, run } = useJob()
  function render() {
    const canvas = document.createElement('canvas')
    drawCard(canvas, model, theme, kind === 'invite' ? w.origin + '/i/' + w.me.code : '', Number(scale))
    return canvas
  }
  const png = () => render().toDataURL('image/png')
  const copyImage = () =>
    run(async () => {
      const blob = await new Promise<Blob>((resolve, reject) =>
        render().toBlob((b) => (b ? resolve(b) : reject(Error('图片生成失败')))),
      )
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      await Promise.resolve()
      return true
    })
  const share = () =>
    run(async () => {
      const { key } = await request<{ key: string }>('share', { title: model.title, image: png() })
      const path = w.origin + '/s/' + key
      update(path)
      await Promise.all([copy(path), reload()])
    })
  const [copied, setCopy] = useState(false)
  return (
    <Modal wide title={model.title} close={close} className="card-maker">
      <div className="cols-2 start">
        {model.lock ? (
          <div className="empty">
            <Info />
            {model.lock}
          </div>
        ) : (
          <CardPreview model={model} index={theme} />
        )}
        <div className="stack">
          {kind === 'duel' && (
            <label className="field">
              {t('对比账号')}
              <select
                value={name}
                onChange={(e) => {
                  choose(e.target.value)
                  update('')
                }}
              >
                {w.people
                  .filter((p) => !same(p.handle, w.me.handle))
                  .map((p) => (
                    <option key={p.handle} value={p.handle}>
                      @{p.handle}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <h2>{model.desc}</h2>
          <small className="muted">{model.note}</small>
          {kind === 'invite' && (
            <CopyButton label={t('复制邀请链接')} value={w.origin + '/i/' + w.me.code} />
          )}
          <div className="line">
            <Palette size={16} />
            {t('选择配色')}
          </div>
          <div className="actions">
            {palettes.map(([bg, ink, color], i) => (
              <button
                key={bg}
                className="swatch"
                style={{ background: bg, color }}
                onClick={() => {
                  set(i)
                  update('')
                }}
                aria-label={'配色 ' + (i + 1)}
                aria-pressed={i === theme}
              >
                {i === theme ? <Check size={17} /> : <b style={{ color: ink }}>Aa</b>}
              </button>
            ))}
          </div>
          <Segments
            items={{ '1': '标准 1080 × 1440', '2': '高清 2160 × 2880' }}
            value={scale}
            onChange={(value) => {
              size(value)
              update('')
            }}
          />
          <Button
            disabled={!!model.lock}
            tone="primary"
            size="big"
            onClick={() => download(png(), model.title + '.png')}
          >
            <Download />
            {t('下载 PNG')}
          </Button>
          <div className="actions">
            <Button
              disabled={!!model.lock}
              onClick={async () => {
                if (await copyImage()) setCopy(true)
              }}
            >
              <Copy />
              {copied ? t('已复制图片') : t('复制图片')}
            </Button>
            <Button disabled={!!model.lock} onClick={share} busy={busy}>
              <Share2 />
              {t('生成分享链接')}
            </Button>
          </div>
          {url && (
            <a className="link" target="_blank" rel="noreferrer" href={url}>
              {url}
            </a>
          )}
          <a
            className="btn stroke"
            target="_blank"
            rel="noreferrer"
            href={intent(model.title + ' · ' + model.desc)}
          >
            <Send />
            {t('去 X 发布')}
          </a>
          <small className="muted">
            {t('分享链接保存在本机，只能从同一台电脑访问。发帖请自行附上下载好的图片。')}
          </small>
          {error && <span className="bad">{error}</span>}
        </div>
      </div>
    </Modal>
  )
}
export default function Cards() {
  const { w, act } = useApp(),
    [q, patch] = useQuery(),
    key = q.get('card') || ''
  const cards = useMemo(
    () =>
      Object.keys(cardNames).map((key) =>
        cardModel(w, key, w.people.find((p) => !same(p.handle, w.me.handle))?.handle),
      ),
    [w],
  )
  return (
    <Box
      title={t('我的卡片')}
      icon={Image}
      sub={t('用账号数据生成分享卡片。选择卡片后可以预览、改配色、下载或分享。')}
      extra={
        <Tag>
          {cards.filter((c) => !c.lock).length} {t('张可以生成')}
        </Tag>
      }
    >
      <div className="posters">
        {cards.map((model, i) => (
          <button
            key={model.kind}
            className="poster-item"
            disabled={!!model.lock}
            onClick={() => patch({ card: model.kind })}
          >
            {model.lock ? (
              <div className="empty">
                <Info />
                {t('还不能生成')}
              </div>
            ) : (
              <CardPreview small model={model} index={i % 7} />
            )}
            <b>{t(model.title)}</b>
            <small className="muted">{model.lock || model.desc}</small>
          </button>
        ))}
      </div>
      {!!w.shares?.length && (
        <details className="inset mt">
          <summary className="link">
            {t('管理分享链接')} · {w.shares.length}
          </summary>
          <p className="small muted">{t('撤销后再次打开链接将无法查看。已经下载的图片不会改变。')}</p>
          {w.shares.map((item) => {
            const url = w.origin + '/s/' + item.id
            return (
              <div key={item.id} className="list-row between">
                <a href={url} target="_blank" rel="noreferrer" className="link">
                  {item.title} · {md(item.at)} {clock(item.at)}
                </a>
                <div className="actions">
                  <Button size="sm" onClick={() => copy(url)}>
                    {t('复制卡片链接')}
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      if (window.confirm(t('撤销这个本机分享链接？')))
                        void act('unshare', { id: item.id }, '分享已撤销')
                    }}
                  >
                    {t('撤销分享')}
                  </Button>
                </div>
              </div>
            )
          })}
        </details>
      )}
      {Object.hasOwn(cardNames, key) && (
        <CardMaker
          kind={key}
          postId={q.get('post') || ''}
          close={() => patch({ card: null, post: null })}
        />
      )}
    </Box>
  )
}
