import { useEffect, useState, useRef } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { colors, paperSize } from './templates'
import type { PaperData } from './templates'
import DOMPurify from 'dompurify'
import './paper.css'
export function Paper({ page, ratio, children }: { page: PaperData; ratio: string; children?: ReactNode }) {
  const { w, h } = paperSize(ratio),
    [, bg, ink, accent, marker] = colors[page.palette] || colors[0]
  return (
    <div
      className={
        'paper design-' + page.template + ' texture-' + (page.texture || 'plain') + ' role-' + page.role
      }
      style={
        {
          width: w,
          height: h,
          '--c-text': ink,
          '--c-accent': accent,
          '--c-bg': page.background || bg,
          '--c-marker': marker,
          '--c-padding': (page.padding ?? (w > 360 ? 36 : 30)) + 'px',
          justifyContent:
            page.alignment === 'center' ? 'center' : page.alignment === 'bottom' ? 'flex-end' : undefined,
        } as CSSProperties
      }
    >
      {children || (
        <div
          className="content-text"
          dangerouslySetInnerHTML={{
            __html: DOMPurify.sanitize(page.html, {
              ALLOWED_TAGS: [
                'p',
                'h1',
                'h2',
                'h3',
                'ul',
                'li',
                'ol',
                'mark',
                'span',
                'strong',
                's',
                'em',
                'u',
                'br',
                'blockquote',
                'code',
                'pre',
                'hr',
              ],
              ALLOWED_ATTR: ['style', 'start', 'data-color'],
            }),
          }}
        />
      )}
    </div>
  )
}
export function PreviewPaper({
  page,
  ratio,
  children,
}: {
  page: PaperData
  ratio: string
  children?: ReactNode
}) {
  const { w, h } = paperSize(ratio)
  const container = useRef<HTMLDivElement>(null),
    [scale, size] = useState(0)
  useEffect(() => {
    const observer = new ResizeObserver((entries) => size(entries[0].contentRect.width / w))
    observer.observe(container.current!)
    return () => observer.disconnect()
  }, [w])
  return (
    <div className="paper-preview" ref={container} style={{ aspectRatio: w + '/' + h }}>
      <div style={{ width: w, height: h, transform: 'scale(' + scale + ')', transformOrigin: '0 0' }}>
        <Paper page={page} ratio={ratio}>
          {children}
        </Paper>
      </div>
    </div>
  )
}
export function Sample({ template, ratio, palette }: { template: string; ratio: string; palette: number }) {
  const { h } = paperSize(ratio)
  return (
    <PreviewPaper
      page={{
        id: template,
        role: '封面',
        template,
        palette,
        html:
          h < 345
            ? '<h3>世界的另一面</h3><h1>留给自己一点时间</h1>'
            : '<h3>世界的另一面</h3><h1>留给自己一点时间</h1><p>我想问<mark>明天</mark>，准备好再等一等。</p>',
      }}
      ratio={ratio}
    />
  )
}
