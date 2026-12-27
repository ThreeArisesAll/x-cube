import { useWorkspace } from '../editorState'
import { useState, useRef, useMemo, useEffect } from 'react'
import { Layers, Download } from 'lucide-react'
import { A, t, useApp, useQuery, useJob, request, download } from '../core'
import { Input, Select, Textarea, Box, Button, Segments, CopyButton, Tag, Meter } from '../components/ui'
import { type Draft } from '../../shared/types'
import { authorOf } from '../../shared/creator'
import {
  formats,
  type Derivation,
  shortVersion,
  readScenes,
  scenesOf,
  sceneLines,
  clipRatios,
  type Scene,
} from '../../shared/formats'
import { postLength, splitText } from '../../shared/thread'
import { Storyboard, ChapterPlayer } from './Storyboard'
import { WriterSelect } from '../components/WriterSelect'
import { Images } from './MediaShelf'
import { markdownHTML, divideArticle, themes } from '../tools/markdown'
import { bitmap, copyHTML, savePages } from '../tools/export'
import './versions.css'
import { RedNote } from './RedNote'
type Format = Derivation['format']
const names = { ...Object.fromEntries(formats.map((f) => [f, f])), 小红书: '小红书' } as Record<
  Format | '小红书',
  string
>
const sourceTitle = (d: Draft) =>
  d.derivation?.title ||
  d.articleTitle ||
  d.brief?.topic ||
  d.text
    .split(/[。！？\n]/)[0]
    .replace(/^#+\s*/, '')
    .slice(0, 36)
function fileName(s: string) {
  return (s.replace(/[<>/:"|?*\\]/g, '').trim() || '作品').slice(0, 44)
}
function encode(blob: Blob) {
  return new Promise<string>((ok, no) => {
    const reader = new FileReader()
    reader.onload = () => ok(String(reader.result))
    reader.onerror = () => no(Error('图片编码失败'))
    reader.readAsDataURL(blob)
  })
}
const content = (d: Draft) => d.derivation?.copy || d.text
function initialText(d: Draft, f: Format) {
  const body = content(d)
  if (d.derivation?.format === f) return body
  if (f === '短推') return shortVersion(body)
  if (f === '短片') return scenesOf(body)
  if (f === '信息图')
    return body
      .split(/\n+|(?<=[。！？])\s*/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 6)
      .join('\n')
  return body
}
export function Versions() {
  const { w } = useApp()
  const [q, patch] = useQuery()
  const source = w.drafts.find((d) => d.id === q.get('draft')) || w.drafts.find((d) => d.status !== '归档')
  const format =
    q.get('format') === '小红书'
      ? '小红书'
      : formats.find((f) => f === q.get('format')) ||
        source?.derivation?.format ||
        (source?.articleTitle !== undefined ? 'X 长文' : formats[0])
  if (!source)
    return (
      <Box title="从一份草稿开始">
        <A className="btn primary" to="/studio">
          新建草稿
        </A>
      </Box>
    )
  return (
    <div className="stack">
      <div className="stack glass taskbar">
        <div className="between">
          <Select
            aria-label={t('来源稿件')}
            className="grow"
            value={source.id}
            onChange={(e) => patch({ draft: e.target.value })}
          >
            {w.drafts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.mode} · {sourceTitle(d)}
              </option>
            ))}
          </Select>
          <A className="link" to={'/drafts?draft=' + source.id}>
            打开来源稿 ↗
          </A>
        </div>
        <Segments items={names} value={format} onChange={(format) => patch({ draft: source.id, format })} />
      </div>
      {format === '小红书' ? (
        <RedNote key={source.id} draft={source} />
      ) : (
        <Make key={source.id + format + source.updated} d={source} f={format} />
      )}
    </div>
  )
}
function Make({ d, f }: { d: Draft; f: Format }) {
  const { w, act, reload } = useApp()
  const author = authorOf(w)
  const idea = w.ideas?.find((i) => i.id === d.brief?.ideaId)
  const relatives = w.drafts.filter(
    (x) => x.derivation?.sourceId === d.id || x.id === d.derivation?.sourceId,
  )
  const key = 'edition.' + w.me.id + '.' + d.id + '.' + d.updated + '.' + f + '.'
  const [text, edit] = useWorkspace(key + 'text', initialText(d, f))
  const [title, rename] = useWorkspace(key + 'title', sourceTitle(d).slice(0, 160))
  const [caption, describe] = useWorkspace(key + 'caption', shortVersion(d.text))
  const [theme, style] = useWorkspace(key + 'theme', themes[0][0])
  const [saved, done] = useState('')
  const { run, error, busy } = useJob()
  const [pages, assign] = useState<string[]>([])
  const [index, pick] = useState(0)
  const [videoId, play] = useWorkspace(key + 'videoId', '')
  const [ratio, chooseRatio] = useWorkspace(key + 'ratio', '3:4')
  const [audio, chooseAudio] = useWorkspace(key + 'audio', 'silent')
  const narrated = audio === 'narrated'
  const [prior, remember] = useState<string>()
  const hidden = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const surface = useRef<HTMLDivElement>(null)
  const [size, measure] = useState({ scale: 1, height: 300 })
  const story = f === 'X 长文',
    cards = f === '图文卡片',
    info = f === '信息图',
    video = f === '短片'
  const poster = info || cards || story
  const themeData = themes.find((v) => v[0] === theme) || themes[0]
  const html = useMemo(
    () => (story || cards ? markdownHTML(text, title, author ? '@' + author : '', theme, false, true) : ''),
    [text, title, author, theme, story, cards],
  )
  const parts = useMemo(
    () => (f === '串推' ? text.split(/\n\s*\n/).flatMap((s) => splitText(s.trim())) : []),
    [f, text],
  )
  const points = text
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
  const scenes = useMemo(() => {
    if (video)
      try {
        return readScenes(text)
      } catch {
        return null
      }
  }, [video, text])
  const jobs = w.videos.filter((v) => v.fromDraft === d.id)
  const match = (v: (typeof jobs)[number]) =>
    v.ratio === ratio && !!v.narrated === narrated && v.script === JSON.stringify(scenes)
  const job =
    jobs.find((v) => v.id === videoId && match(v)) ||
    jobs.find(match) ||
    jobs.find((v) => v.id === videoId) ||
    jobs[0]
  const pending = video && w.videos.some((v) => ['queued', 'rendering'].includes(v.state))
  useEffect(() => {
    if (!pending) return
    const timer = setInterval(() => void reload().catch(() => {}), 2000)
    return () => clearInterval(timer)
  }, [pending, reload])
  useEffect(() => {
    if (!poster || !sheet.current || !surface.current) return
    const resize = () => {
      if (!sheet.current || !surface.current) return
      const scale = Math.min(1, surface.current.clientWidth / sheet.current.offsetWidth)
      measure({ scale, height: Math.ceil(sheet.current.offsetHeight * scale) })
    }
    const obs = new ResizeObserver(resize)
    obs.observe(sheet.current)
    obs.observe(surface.current)
    resize()
    return () => obs.disconnect()
  }, [poster])
  useEffect(() => {
    done('')
    pick(0)
    assign([])
    if (!cards || !hidden.current) return
    let current = true
    const timer = setTimeout(
      () =>
        void run(async () => {
          await document.fonts.ready
          if (current && hidden.current) assign(divideArticle(hidden.current, 680))
        }),
      120,
    )
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [html, text, theme, title, cards, run])
  const exportPage = async (i: number) => {
    if (!sheet.current) throw Error('等待预览加载')
    const target = sheet.current.cloneNode(true) as HTMLDivElement
    const holder = document.createElement('div')
    holder.style.cssText = 'position:fixed;left:-11000px;top:0;width:540px'
    target.style.transform = 'none'
    if (cards) {
      if (!pages[i]) throw Error('请先生成卡片')
      target.querySelector('.edition-page')!.innerHTML = pages[i]
      target.querySelector('.edition-number')!.textContent = i + 1 + ' / ' + pages.length
    }
    holder.appendChild(target)
    document.body.appendChild(holder)
    try {
      const heading = target.querySelector<HTMLElement>('.edition-title')
      if (
        target.scrollHeight > target.offsetHeight + 2 ||
        target.scrollWidth > target.offsetWidth + 2 ||
        (heading && heading.scrollHeight > heading.offsetHeight + 2)
      )
        throw Error('版面过长，请精简标题或内容。')
      return await bitmap(target, story ? 1500 : 1080, story ? 600 : cards ? 1440 : undefined)
    } finally {
      holder.remove()
    }
  }
  const file = fileName(title || f)
  const count = cards ? pages.length : 1
  const textLength = f === '短推' ? postLength(text) : 0
  const captionLength = cards || info || video ? postLength(caption) : 0
  const invalidText = (info && points.length > 6) || textLength > 280
  const blocked =
    busy ||
    !text.trim() ||
    (cards && !pages.length) ||
    invalidText ||
    (video && (!scenes || job?.state !== 'done' || !match(job))) ||
    ((cards || info || video) && (!caption.trim() || captionLength > 280))
  const [first, setFirst] = useState(0)
  const save = () =>
    run(async () => {
      const images: string[] = []
      if (poster)
        for (let i = cards ? first : 0; i < Math.min(count, (cards ? first : 0) + 4); i++) {
          const { blob } = await exportPage(i)
          if (blob.size > 4 * 1024 * 1024) throw Error('单张图片超过 4 MB，请精简版面或单独下载')
          images.push(await encode(blob))
        }
      const result = await act<Draft>(
        'derive',
        {
          id: d.id,
          expected: d.updated,
          text,
          title,
          format: f,
          caption,
          images,
          video: video ? job?.id : undefined,
        },
        '已另存到草稿箱',
      )
      if (result) done(result.id)
    })
  const generate = () =>
    run(async () => {
      const scenes = readScenes(text)
      const result = await request<{ id: string }>('videos', {
        fromDraft: d.id,
        scenes,
        ratio,
        narrated,
        text: (title.trim() || scenes[0].title).slice(0, 600),
      })
      play(result.id)
      await reload()
    })
  const script = () =>
    run(async () => {
      const result = await request<Scene[]>('editorial/scenes', { id: d.id, expected: d.updated })
      remember(text)
      edit(sceneLines(result))
    })
  const styleSheet = { background: themeData[1], color: themeData[2], fontFamily: themeData[5] }
  return (
    <div className="studio-grid">
      <div className="stack">
        <Box title={'制作' + f} icon={Layers}>
          <div className="stack">
            {f !== '短推' && f !== '串推' && (
              <label className="field">
                {t('成品标题')}
                <Input value={title} maxLength={160} onChange={(e) => rename(e.target.value)} />
              </label>
            )}
            {poster && (
              <label className="field">
                {t('视觉主题')}
                <Select value={theme} onChange={(e) => style(e.target.value)}>
                  {themes.map(([v]) => (
                    <option key={v} value={v}>
                      {t(v)}
                    </option>
                  ))}
                </Select>
              </label>
            )}
            <label className="field">
              {t(
                video
                  ? '分镜脚本'
                  : info
                    ? '信息要点（每行一个，最多六行）'
                    : story || cards
                      ? '正文 · 支持 Markdown'
                      : '文案',
              )}
              <Textarea
                variant="editor"
                rows={video ? 6 : 11}
                aria-invalid={invalidText}
                disabled={video && busy}
                value={text}
                onChange={(e) => {
                  edit(e.target.value)
                  setFirst(0)
                }}
                maxLength={30000}
                placeholder={video ? '准备｜确定目标，记录条件\n实测｜执行步骤，对比结果' : ''}
              />
            </label>
            <small className="muted">
              {t(
                video
                  ? '每行一章，格式为「标题｜步骤一，步骤二｜口播」。保留 2–5 章，每章 2–6 步。口播留空时朗读标题和步骤。'
                  : info
                    ? '从原稿摘取前六条，调整顺序与措辞后导出。'
                    : f === '串推'
                      ? '空行手动分段，过长的部分按 280 加权字符续分。'
                      : f === '短推'
                        ? '预填能放入首条的原文片段，请核对上下文。'
                        : '图片链接以文字保留，避免预览自动访问外部网站。',
              )}
            </small>
            {video && (
              <>
                <div className="actions">
                  <Button size="sm" busy={busy} onClick={script}>
                    AI 生成分镜与口播
                  </Button>
                  {prior !== undefined && (
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() => {
                        edit(prior)
                        remember(undefined)
                      }}
                    >
                      还原分镜
                    </Button>
                  )}
                  <WriterSelect />
                </div>
                <small className="muted">
                  {t('AI 将读取原稿、核对资料和写作偏好。分镜预览、配音和渲染均在本机完成。')}
                </small>
                <div className="actions">
                  <Segments
                    items={Object.fromEntries(clipRatios.map((r) => [r, r]))}
                    value={ratio}
                    onChange={chooseRatio}
                    label={t('画幅')}
                  />
                  {w.providers.narration && (
                    <label className="line">
                      <input
                        type="checkbox"
                        checked={narrated}
                        onChange={(e) => chooseAudio(e.target.checked ? 'narrated' : 'silent')}
                      />
                      {t('本机中文口播与字幕')}
                    </label>
                  )}
                </div>
              </>
            )}
            {(info || cards || video) && (
              <label className="field">
                {t('配发文字')} · {captionLength} / 280
                <Textarea
                  value={caption}
                  aria-invalid={captionLength > 280}
                  maxLength={1000}
                  rows={3}
                  onChange={(e) => describe(e.target.value)}
                />
              </label>
            )}
            {cards && pages.length > 4 && (
              <label className="field">
                {t('选择附图范围（每条最多四张）')}
                <Select value={first} onChange={(e) => setFirst(+e.target.value)}>
                  {Array.from({ length: Math.ceil(pages.length / 4) }, (_, i) => (
                    <option value={i * 4} key={i}>
                      {i * 4 + 1} – {Math.min(i * 4 + 4, pages.length)}
                    </option>
                  ))}
                </Select>
              </label>
            )}
            <div className="line wrap">
              {video && (
                <Button disabled={!scenes || pending || !w.providers.video} busy={busy} onClick={generate}>
                  {t(
                    !w.providers.video
                      ? '未安装 FFmpeg'
                      : pending
                        ? '正在生成…'
                        : narrated
                          ? '渲染口播短片'
                          : '渲染无声短片',
                  )}
                </Button>
              )}
              <Button
                tone="primary"
                disabled={blocked || (cards && first >= count)}
                busy={busy}
                onClick={save}
              >
                另存为草稿
              </Button>
              {saved && (
                <A to={'/drafts?draft=' + saved} className="link">
                  打开新草稿 →
                </A>
              )}
            </div>
            {error && <p className="bad">{error}</p>}
          </div>
        </Box>
        <Box title="原稿与来源">
          <div className="stack-sm">
            <details className="growth-expand">
              <summary>{t('查看原文和实测记录')}</summary>
              <p className="pre">{d.text}</p>
              <p className="pre">{d.brief?.details}</p>
              <p className="pre">{idea?.notes}</p>
              <Images ids={d.parts?.flatMap((p) => p.images) || []} download />
            </details>
            {idea?.links.map((link, i) => (
              <a className="link small" href={link} key={i} target="_blank" rel="noreferrer">
                {link} ↗
              </a>
            ))}
            {relatives.map((r) => (
              <A to={'/drafts?draft=' + r.id} key={r.id} className="line wrap small">
                <Tag>{t(r.mode)}</Tag>
                {sourceTitle(r)} ↗
              </A>
            ))}
          </div>
        </Box>
      </div>
      <Box className="edition-preview" title="预览与导出">
        <div className="stack">
          {f === '短推' && (
            <>
              <b className={invalidText ? 'bad' : ''}>{textLength} / 280</b>
              <p className="pre">{text}</p>
              <CopyButton value={text} />
            </>
          )}
          {f === '串推' &&
            parts.map((part, i) => (
              <div className="inset stack-xs" key={i}>
                <b>
                  #{i + 1} · {postLength(part)} / 280
                </b>
                <p className="pre">{part}</p>
                <CopyButton value={part} />
              </div>
            ))}
          {video &&
            (scenes ? (
              <Storyboard scenes={scenes} ratio={ratio} narrated={narrated} title={title.trim()} />
            ) : (
              <p className="muted">{t('填写完整分镜即可预览每章画面。')}</p>
            ))}
          {video &&
            (job ? (
              <div className="stack">
                <Select
                  aria-label={t('选择成片')}
                  value={job.id}
                  onChange={(e) => {
                    const selected = jobs.find((v) => v.id === e.target.value)!
                    play(selected.id)
                    chooseRatio(selected.ratio)
                    chooseAudio(selected.narrated ? 'narrated' : 'silent')
                    if (selected.script && selected.script !== JSON.stringify(scenes)) {
                      remember(text)
                      edit(sceneLines(JSON.parse(selected.script)))
                    }
                  }}
                >
                  {jobs.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.ratio} · {t(v.narrated ? '口播' : '无声')} · {new Date(v.at).toLocaleString()} ·{' '}
                      {v.title}
                    </option>
                  ))}
                </Select>
                {job.state === 'done' ? (
                  <>
                    {!match(job) && (
                      <p className="warn">
                        {t('分镜、画幅或配音已变，以下是此前成片。请重新渲染后再另存。')}
                      </p>
                    )}
                    <ChapterPlayer video={job} />
                    <a className="btn" download href={'/api/videos/' + job.id + '/video.mp4?download=1'}>
                      {t('下载 MP4')}
                    </a>
                  </>
                ) : pending ? (
                  <>
                    <Meter value={job.progress} />
                    {t('短片正在生成')}
                  </>
                ) : (
                  <p className="bad">{job.error}</p>
                )}
              </div>
            ) : null)}
          {poster && (
            <>
              {cards && (
                <div className="edition-measure" ref={hidden} dangerouslySetInnerHTML={{ __html: html }} />
              )}
              <div className="edition-stage" style={{ height: size.height }} ref={surface}>
                <div
                  ref={sheet}
                  className={
                    'edition-sheet ' + (story ? 'edition-cover' : info ? 'edition-graphic' : 'edition-card')
                  }
                  style={{ ...styleSheet, transform: 'scale(' + size.scale + ')' }}
                >
                  {cards ? (
                    <>
                      <div
                        className="edition-page"
                        dangerouslySetInnerHTML={{ __html: pages[index] || '' }}
                      />
                      <small className="edition-number">
                        {index + 1} / {pages.length}
                      </small>
                    </>
                  ) : (
                    <>
                      <div className="edition-kicker" style={{ color: themeData[3] }}>
                        {author ? '@' + author : '𝕏'} <i /> {info ? 'NOTES' : 'ARTICLE'}
                      </div>
                      <strong
                        className="edition-title"
                        style={{
                          fontSize: story
                            ? title.length > 36
                              ? 21
                              : title.length > 22
                                ? 26
                                : title.length > 10
                                  ? 30
                                  : 33
                            : 30,
                        }}
                      >
                        {title}
                      </strong>
                      {info ? (
                        points.map((p, i) => (
                          <div className="edition-point" key={i}>
                            <b style={{ color: themeData[3] }}>{String(i + 1).padStart(2, '0')}</b>
                            <span>{p}</span>
                          </div>
                        ))
                      ) : (
                        <div className="edition-motif" style={{ color: themeData[3] }}>
                          <i />
                          <i />
                          <i />
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
              {cards && pages.length > 1 && (
                <div className="between">
                  <Button size="sm" disabled={index <= 0} onClick={() => pick(index - 1)}>
                    上一张
                  </Button>
                  {index + 1} / {pages.length}
                  <Button size="sm" disabled={index + 1 >= pages.length} onClick={() => pick(index + 1)}>
                    下一张
                  </Button>
                </div>
              )}
              <div className="line wrap">
                <Button
                  busy={busy}
                  size="sm"
                  disabled={!count || (info && points.length > 6)}
                  onClick={() => run(() => savePages(file, 'PNG', count, exportPage))}
                >
                  <Download />
                  {t(story ? '下载 5:2 封面' : count > 1 ? '下载全套 PNG' : '下载 PNG')}
                </Button>
                {story && (
                  <>
                    <Button
                      size="sm"
                      onClick={() =>
                        run(() => copyHTML(html, '已复制长文富文本，请在 X 文章编辑器核对格式和配图'))
                      }
                    >
                      复制长文富文本
                    </Button>
                    <Button size="sm" onClick={() => download('# ' + title + '\n\n' + text, file + '.md')}>
                      下载 Markdown
                    </Button>
                    <a
                      href="https://x.com/compose/articles"
                      rel="noreferrer"
                      target="_blank"
                      className="link small"
                    >
                      {t('打开 X 文章编辑器')} ↗
                    </a>
                  </>
                )}
              </div>
              {story && <div className="edition-story" dangerouslySetInnerHTML={{ __html: html }} />}
            </>
          )}
        </div>
      </Box>
    </div>
  )
}
