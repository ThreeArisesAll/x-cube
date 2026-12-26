import { toCanvas } from 'html-to-image'
import { download, notify } from '../core'
export function asBlob(data: Uint8Array, type: string) {
  return new Blob([new Uint8Array(data)], { type })
}
export async function bitmap(element: HTMLElement, outputWidth: number, outputHeight?: number) {
  await document.fonts.ready
  await Promise.all(
    Array.from(element.querySelectorAll('img')).map((img) =>
      img.decode().catch(() => {
        throw Error('图片无法读取，请检查来源或替换失效的图片。')
      }),
    ),
  )
  const ratio = outputWidth / element.offsetWidth
  if (!Number.isFinite(ratio) || !element.offsetHeight) throw new Error('预览还没有完成，请稍后再试。')
  const canvas = await toCanvas(element, {
    pixelRatio: 1,
    canvasWidth: outputWidth,
    canvasHeight: outputHeight || Math.round(element.offsetHeight * ratio),
    skipFonts: true,
    skipAutoScale: true,
    width: element.offsetWidth,
    height: element.offsetHeight,
    style: { transform: 'none', margin: '0', zoom: '1' },
  })
  const blob = await new Promise<Blob>((ok, fail) =>
    canvas.toBlob((b) => (b ? ok(b) : fail(Error('画布尺寸超过浏览器限制，请用多图导出。'))), 'image/png'),
  )
  return { blob, width: canvas.width, height: canvas.height }
}
type Result = Awaited<ReturnType<typeof bitmap>>
export async function savePages(
  name: string,
  format: string,
  count: number,
  render: (i: number) => Promise<Result>,
  progress?: (text: string) => void,
  extraFiles: Record<string, Uint8Array> = {},
) {
  if (!count) throw Error('还没有可导出的内容')
  const pdf = format === 'PDF' ? await (await import('pdf-lib')).PDFDocument.create() : null
  const files: Record<string, Uint8Array> = { ...extraFiles }
  for (let i = 0; i < count; i++) {
    progress?.('正在导出 ' + (i + 1) + ' / ' + count)
    const { blob, width, height } = await render(i)
    if (format === 'PNG' && count === 1 && !Object.keys(extraFiles).length) {
      download(blob, name + '.png')
      return
    }
    const bytes = new Uint8Array(await blob.arrayBuffer())
    if (pdf) {
      const image = await pdf.embedPng(bytes)
      const page = pdf.addPage([width * 0.75, height * 0.75])
      page.drawImage(image, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() })
    } else files['page-' + String(i + 1).padStart(2, '0') + '.png'] = bytes
  }
  if (pdf) download(asBlob(await pdf.save(), 'application/pdf'), name + '.pdf')
  else {
    const { zipSync } = await import('fflate')
    download(asBlob(zipSync(files, { level: 0 }), 'application/zip'), name + '.zip')
  }
}
export async function copyHTML(html: string, message = '富文本已复制，可粘贴到公众号编辑器') {
  await navigator.clipboard.write([
    new ClipboardItem({
      'text/html': new Blob([html], { type: 'text/html' }),
      'text/plain': new Blob([new DOMParser().parseFromString(html, 'text/html').body.innerText], {
        type: 'text/plain',
      }),
    }),
  ])
  notify(message)
}
