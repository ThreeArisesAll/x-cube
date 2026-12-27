import { useWorkspace, useSaveStatus } from '../editorState'
import { t } from '../core'
import { useEffect, useRef, useMemo, useState } from 'react'
import { download, notify, useApp, useJob } from '../core'
import { Input, Textarea, Box, Button, CopyButton } from '../components/ui'
import { Controls } from './Writing'
import { bitmap, savePages, copyHTML } from './export'
import { themes, markdownHTML, divideArticle } from './markdown'
import { ChevronLeft, ChevronRight, ClipboardCopy, Download, PenLine, Eye } from 'lucide-react'
import './article.css'
const formats = ['文章长图', '多图卡片', '公众号排版']
const example = `# 一次实测，怎么写得让人愿意收藏

有次我把两篇笔记放在一起。第一篇记下了工具能做什么，第二篇只写了一个具体问题、输入和结果。过了几周，我自己找回来的总是第二篇。

> 先想清楚，读者遇到什么事时会重新打开这篇文章。

## 01　从一个可以复现的问题开始

我选了常做的事：把一段访谈变成一页阅读笔记。原稿有多长，想交给谁，允许改动哪些地方？这三个条件先写清。

- 保留原话中的数字、日期和人名
- 每条结论旁边放一段证据
- 不确定的地方先标出来

## 02　把过程留给读者

用一组相同输入做对照，记录每一轮改动。**失败的那一次**往往更值得讲，因为别人也可能在这里卡住。

## 03　最后再写开头

回过头看，变化最明显的其实只有一句话。把这一句放到开头，其他内容按读者实际会做的顺序重新排好。`
export default function Article() {
  const saveStatus = useSaveStatus()
  const { w } = useApp(),
    base = 'article-layout.' + w.me.id
  const [text, set] = useWorkspace(base + '.text', ''),
    [title, rename] = useWorkspace(base + '.title', ''),
    [author, sign] = useWorkspace(base + '.author', '')
  const [theme, change] = useWorkspace(base + '.theme', themes[0][0]),
    [format, choose] = useWorkspace(base + '.format', formats[0])
  const [generated, render] = useState(false),
    [sheets, update] = useState<string[]>([]),
    [index, select] = useState(0),
    [zoom, scale] = useState(1),
    [progress, status] = useState('')
  const { busy, error, run } = useJob(),
    hidden = useRef<HTMLDivElement>(null),
    preview = useRef<HTMLDivElement>(null),
    stage = useRef<HTMLDivElement>(null)
  const wechat = format === formats[2],
    multi = format === formats[1]
  const html = useMemo(
    () => markdownHTML(text.trim() ? text : example, title, author, theme, wechat),
    [text, title, author, theme, wechat],
  )
  const bg = themes.find((t) => t[0] === theme)![1]
  const [height, size] = useState(720)
  useEffect(() => {
    render(false)
    select(0)
    update([])
  }, [html, format])
  useEffect(() => {
    const obs = new ResizeObserver(() => {
      if (stage.current && preview.current) {
        scale(Math.min(1, stage.current.clientWidth / 540))
        size(preview.current.offsetHeight)
      }
    })
    if (stage.current) obs.observe(stage.current)
    if (preview.current) obs.observe(preview.current)
    return () => obs.disconnect()
  }, [])
  async function generate() {
    await run(async () => {
      await document.fonts.ready
      await Promise.all(Array.from(hidden.current!.querySelectorAll('img')).map((i) => i.decode()))
      const pages = wechat ? [html] : divideArticle(hidden.current!, multi ? 720 : 15100)
      if (!pages.length) throw Error('请输入至少一段文字。')
      update(pages)
      select(0)
      render(true)
      notify('已生成 ' + pages.length + ' 页')
    })
  }
  const filename = () =>
    (title || text.split('\n')[0])
      .replace(/[#<>:"/\\|?*]/g, '')
      .trim()
      .slice(0, 50) || '文章转图'
  function save(format: string, one = false) {
    run(async () => {
      if (wechat) {
        if (format === 'HTML')
          download(new Blob([html], { type: 'text/html;charset=utf-8' }), filename() + '.html')
        else await copyHTML(html)
        return
      }
      const items = one ? [sheets[index]] : sheets
      const surface = document.createElement('div')
      surface.style.cssText = 'position:fixed;left:-12000px;top:0;width:540px;'
      document.body.appendChild(surface)
      try {
        await savePages(
          filename(),
          format,
          items.length,
          async (i) => {
            const page = document.createElement('div')
            page.style.cssText = 'width:540px;background:' + bg + (multi ? ';height:720px' : '')
            page.innerHTML = items[i]
            surface.replaceChildren(page)
            return bitmap(page, 1080)
          },
          status,
        )
      } finally {
        surface.remove()
        status('')
      }
    })
  }
  return (
    <>
      <div className="stack-lg">
        <Box>
          <Controls label={t('输出形态')} choices={formats} value={format} choose={choose} />
          <Controls label={t('视觉主题')} choices={themes.map((v) => v[0])} value={theme} choose={change} />
        </Box>
        <div className="cols-2 start article-columns">
          <Box
            title={t('文章正文')}
            icon={PenLine}
            extra={
              <button className="small link" onClick={() => set(example)}>
                {t('填入示例文章')}
              </button>
            }
          >
            <div className="stack">
              <Input
                placeholder={t('文章标题（可选，若正文已含 # 标题可留空）')}
                maxLength={180}
                value={title}
                onChange={(e) => rename(e.target.value)}
              />
              <Input
                value={author}
                maxLength={80}
                onChange={(e) => sign(e.target.value)}
                placeholder={t('作者 / 品牌署名（可选）')}
              />
              <Textarea
                variant="editor"
                aria-label={t('文章正文')}
                rows={16}
                maxLength={15000}
                placeholder={t('在此粘贴你的 Markdown 或长文正文（最多 15,000 字符）…')}
                value={text}
                onChange={(e) => set(e.target.value)}
              />
              <div className="between">
                <small className="muted">
                  {text.length.toLocaleString()} {'/ 15,000 · ' + t(saveStatus)}
                </small>
                <Button busy={busy} disabled={!text.trim()} onClick={generate} tone="primary" size="big">
                  {t('开始生成排版')}
                </Button>
              </div>
              {generated && (
                <div className="inset stack-sm">
                  <div className="between">
                    <strong>
                      {format} · {sheets.length} {t('页')}
                    </strong>
                    <span>{progress}</span>
                  </div>
                  <div className="actions">
                    {wechat ? (
                      <>
                        <Button tone="primary" onClick={() => save('copy')}>
                          <ClipboardCopy />
                          {t('复制到公众号')}
                        </Button>
                        <CopyButton value={html} label={t('复制 HTML')} />
                        <Button onClick={() => save('HTML')}>{t('下载 HTML')}</Button>
                      </>
                    ) : (
                      <>
                        <Button tone="primary" disabled={busy} onClick={() => save('PNG', true)}>
                          <Download />
                          {t('下载')}
                          {multi ? t('当前页') : ''} PNG
                        </Button>
                        {sheets.length > 1 && (
                          <Button disabled={busy} onClick={() => save('ZIP')}>
                            {t('整组 ZIP')}
                          </Button>
                        )}
                        <Button disabled={busy} onClick={() => save('PDF')}>
                          {t('导出 PDF')}
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              )}
              {error && <p className="bad">{error}</p>}
            </div>
          </Box>
          <Box
            title={'版式预览 · ' + format}
            icon={Eye}
            extra={
              sheets.length > 1 && (
                <div className="line">
                  <Button
                    size="xs"
                    aria-label={t('上一页')}
                    disabled={!index}
                    onClick={() => select(index - 1)}
                  >
                    <ChevronLeft />
                  </Button>
                  {index + 1}/{sheets.length}
                  <Button
                    size="xs"
                    aria-label={t('下一页')}
                    disabled={index >= sheets.length - 1}
                    onClick={() => select(index + 1)}
                  >
                    <ChevronRight />
                  </Button>
                </div>
              )
            }
          >
            <div className="article-scroller" tabIndex={0}>
              <div ref={stage} className="article-stage" style={{ height: height * zoom }}>
                <div
                  ref={preview}
                  className="article-preview"
                  style={{
                    transform: 'scale(' + zoom + ')',
                    background: bg,
                    height: multi && generated ? 720 : 'auto',
                  }}
                  dangerouslySetInnerHTML={{ __html: generated ? sheets[index] || html : html }}
                />
              </div>
            </div>
          </Box>
        </div>
        <div
          ref={hidden}
          className="article-measure"
          aria-hidden="true"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </div>
    </>
  )
}
