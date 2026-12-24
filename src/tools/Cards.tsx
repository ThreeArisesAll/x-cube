import { useState, useRef, useEffect, useMemo } from 'react'
import { Copy, Download, Share2, Info, Palette, Check, Send } from 'lucide-react'
import { clock, md, useApp, useQuery, t, copy, request, download, useJob, intent } from '../core'
import { Box, Button, Modal, Segments, CopyButton } from '../components/ui'
import { cardNames, cardModel } from './cardData'
import type { CardModel } from './cardData'
import { drawCard, palettes } from './drawCard'
import { same, slug } from '../../shared/types'
import { Lookup } from '../components/AI'
import type { Post } from '../../shared/types'
import './cards.css'

function useCardModel(kind: string, name: string, postId = '') {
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
function CardPreview({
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
function CardMaker({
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
  const handle = slug(name)
  const matches = useMemo(() => {
    if (kind !== 'duel') return []
    const key = handle.toLowerCase()
    return w.people
      .filter((p) => !same(p.handle, w.me.handle) && p.handle.toLowerCase().includes(key))
      .slice(0, 20)
  }, [kind, handle, w])
  const model = useCardModel(kind, handle, postId)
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
            {t(model.lock)}
          </div>
        ) : (
          <CardPreview model={model} index={theme} />
        )}
        <div className="stack">
          {kind === 'duel' && (
            <>
              <label className="field">
                {t('对比账号')}
                <input
                  list="card-peers"
                  value={name}
                  placeholder={t('输入 X 用户名')}
                  onChange={(e) => {
                    choose(e.target.value)
                    update('')
                  }}
                />
                <datalist id="card-peers">
                  {matches.map((p) => (
                    <option key={p.handle} value={p.handle} />
                  ))}
                </datalist>
              </label>
              {handle && !w.people.some((p) => same(p.handle, handle)) && (
                <Lookup account={handle} label={t('从公开 X 搜索补充对手数据')} />
              )}
            </>
          )}
          {!model.lock && (
            <>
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
              <Button tone="primary" size="big" onClick={() => download(png(), model.title + '.png')}>
                <Download />
                {t('下载 PNG')}
              </Button>
              <div className="actions">
                <Button
                  onClick={async () => {
                    if (await copyImage()) setCopy(true)
                  }}
                >
                  <Copy />
                  {copied ? t('已复制图片') : t('复制图片')}
                </Button>
                <Button onClick={share} busy={busy}>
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
            </>
          )}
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
  const missing = cards.filter((model) => model.lock)
  return (
    <Box>
      <div className="posters">
        {cards.map(
          (model, i) =>
            !model.lock && (
              <button key={model.kind} className="poster-item" onClick={() => patch({ card: model.kind })}>
                <CardPreview small model={model} index={i % 7} />
                <b>{t(model.title)}</b>
                <small className="muted">{model.desc}</small>
              </button>
            ),
        )}
      </div>
      {!!missing.length && (
        <details className="inset mt">
          <summary className="link">
            {t('待补充数据的卡片')} · {missing.length}
          </summary>
          {missing.map((model) => (
            <div className="between list-row" key={model.kind}>
              {model.kind === 'duel' && model.stats.pace > 0 ? (
                <button className="link" onClick={() => patch({ card: model.kind })}>
                  {t(model.title)}
                </button>
              ) : (
                <b>{t(model.title)}</b>
              )}
              <small className="muted">{t(model.lock)}</small>
            </div>
          ))}
        </details>
      )}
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
          key={key + (q.get('handle') || '')}
          kind={key}
          opponent={q.get('handle') || ''}
          postId={q.get('post') || ''}
          close={() => patch({ card: null, post: null, handle: null })}
        />
      )}
    </Box>
  )
}
