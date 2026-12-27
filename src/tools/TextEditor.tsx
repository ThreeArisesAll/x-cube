import { ThemeButton } from '../components/Appearance'
import { useWorkspace, useSaveStatus } from '../editorState'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { TextStyleKit } from '@tiptap/extension-text-style'
import Highlight from '@tiptap/extension-highlight'
import TextAlign from '@tiptap/extension-text-align'
import { Extension } from '@tiptap/core'
import { useState, useRef, useEffect } from 'react'
import {
  Undo2,
  Redo2,
  Plus,
  ChevronLeft,
  ChevronRight,
  Copy,
  Trash2,
  ArrowUp,
  ArrowDown,
  Download,
  Palette,
  Highlighter,
  PanelTop,
  LayoutGrid,
  Bold,
  Underline,
  Italic,
  AlignLeft,
  AlignRight,
  AlignCenter,
  Type,
  ChevronDown,
  GripVertical,
  List,
  PaintBucket,
} from 'lucide-react'
import { A, t, useApp, useTitle, useQuery, notify, useJob } from '../core'
import { Input, Select, Button, Segments, Modal } from '../components/ui'
import { studioToolsUrl } from './catalog'
import { templates, colors, ratios, paperSize, newPage, welcome } from './templates'
import type { PaperData } from './templates'
import { Paper, PreviewPaper, Sample } from './Paper'
import { bitmap, savePages } from './export'
import './text-editor.css'
const Spacing = Extension.create({
  name: 'spacing',
  addGlobalAttributes() {
    return [
      {
        types: ['textStyle'],
        attributes: {
          letterSpacing: {
            default: null,
            parseHTML: (el) => el.style.letterSpacing,
            renderHTML: (attrs) =>
              attrs.letterSpacing ? { style: 'letter-spacing:' + attrs.letterSpacing } : {},
          },
        },
      },
    ]
  },
})
const extensions = [
  StarterKit.configure({ link: false, heading: { levels: [1, 2, 3] } }),
  TextStyleKit,
  Highlight.configure({ multicolor: true }),
  TextAlign.configure({ types: ['heading', 'paragraph'] }),
  Spacing,
]
const panels = [
  ['模板', PanelTop],
  ['配色', Palette],
  ['高亮', Highlighter],
  ['背景', PaintBucket],
  ['项目', LayoutGrid],
] as const
const fontNames = [
  'PingFang SC',
  'Songti SC',
  'Kaiti SC',
  'Heiti SC',
  'Arial',
  'Georgia',
  'Times New Roman',
  'Menlo',
]
const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
type Project = { title: string; ratio: string; pages: PaperData[]; current: string }
function fresh(html = welcome, template = 'opening', ratio = '3:4'): Project {
  const page = newPage(html, template, '封面')
  return { title: '未命名项目', ratio, pages: [page], current: page.id }
}
export default function TextEditor() {
  const saveStatus = useSaveStatus()
  const w = useApp().w,
    [q] = useQuery()
  const draft = w?.drafts.find((p) => p.id === q.get('draft'))
  const chosen = templates.find((v) => v[0] === q.get('template'))
  const initial = draft
    ? draft.text
        .split('\n')
        .map((line) => '<p>' + escape(line) + '</p>')
        .join('')
    : welcome
  const [project, save] = useWorkspace<Project>(
    'textcard.' + w.me.id + (draft ? '.' + draft.id : ''),
    fresh(initial, chosen?.[0], chosen?.[2]),
  )
  const [panel, open] = useState('模板'),
    [scope, apply] = useState('one'),
    [compact, collapse] = useState(false),
    [expanded, pop] = useState(false)
  const [modal, toggle] = useState(''),
    [format, type] = useState('PNG'),
    [resolution, pixels] = useState('1'),
    [progress, status] = useState(''),
    [overflow, flag] = useState(false)
  const [selecting, select] = useState(false),
    [fontSize, setFont] = useState('18')
  const { run, busy, error } = useJob()
  const ref = useRef<HTMLDivElement>(null),
    dragged = useRef(''),
    lastChange = useRef(0)
  const { pages, current, ratio } = project,
    index = pages.findIndex((p) => p.id === current),
    p = pages[index],
    dim = paperSize(ratio)
  const history = useRef<Project[]>([]),
    future = useRef<Project[]>([]),
    latest = useRef(project)
  latest.current = project
  useTitle('文字卡片编辑器')
  function commit(next: Project, typing = false) {
    const previous = latest.current
    if (!typing || Date.now() - lastChange.current > 500)
      history.current = [...history.current.slice(-65), previous]
    lastChange.current = typing ? Date.now() : 0
    future.current = []
    latest.current = next
    save(next)
  }
  function update(values: Partial<PaperData>, all = scope === 'all') {
    const item = latest.current
    commit({
      ...item,
      pages: item.pages.map((page) => (all || page.id === item.current ? { ...page, ...values } : page)),
    })
  }
  const editor = useEditor({
    immediatelyRender: false,
    extensions,
    content: p.html,
    editorProps: { attributes: { 'aria-label': '文字卡片正文', role: 'textbox', spellcheck: 'false' } },
    onUpdate: ({ editor }) => {
      const v = latest.current,
        html = editor.getHTML()
      commit({ ...v, pages: v.pages.map((a) => (a.id === v.current ? { ...a, html } : a)) }, true)
    },
    onSelectionUpdate: ({ editor }) => {
      select(!editor.state.selection.empty)
      const value = editor.getAttributes('textStyle').fontSize
      if (value) setFont(String(parseInt(value)))
    },
  })
  function selectPage(id: string) {
    save({ ...project, current: id })
    select(false)
  }
  useEffect(() => {
    if (editor && !editor.isDestroyed && editor.getHTML() !== p.html)
      editor.commands.setContent(p.html, { emitUpdate: false })
  }, [p.html, current, editor])
  useEffect(() => {
    if (!chosen) return
    const q = new URLSearchParams(location.search)
    q.delete('template')
    history.current = []
    const next = {
      ...latest.current,
      ratio: chosen[2],
      pages: latest.current.pages.map((page) =>
        page.id === latest.current.current ? { ...page, template: chosen[0], palette: chosen[5] } : page,
      ),
    }
    latest.current = next
    save(next)
    window.history.replaceState(window.history.state, '', location.pathname + (q.size ? '?' + q : ''))
  }, [])
  useEffect(() => {
    const boxes = ref.current?.querySelectorAll<HTMLElement>('.paper') || []
    flag(
      Array.from(boxes).some(
        (el) => el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2,
      ),
    )
  }, [project])
  function swap(undo = true) {
    const [from, to] = undo ? [history, future] : [future, history],
      v = from.current.pop()
    if (v) {
      to.current.push(project)
      lastChange.current = 0
      save(v)
    }
  }
  useEffect(() => {
    function handle(e: KeyboardEvent) {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z' || e.target instanceof HTMLInputElement)
        return
      e.preventDefault()
      e.stopPropagation()
      swap(!e.shiftKey)
    }
    window.addEventListener('keydown', handle, true)
    return () => window.removeEventListener('keydown', handle, true)
  })
  function move(from: number, to: number) {
    if (to < 0 || to >= pages.length || from < 0 || from === to) return
    const list = [...pages]
    list.splice(to, 0, ...list.splice(from, 1))
    commit({ ...project, pages: list })
  }
  function insert(after: number, duplicate = false) {
    if (pages.length >= 6) return
    const item = duplicate
      ? { ...pages[after], id: crypto.randomUUID() }
      : { ...pages[after], role: '正文', html: '<p></p>', id: crypto.randomUUID() }
    const list = [...pages]
    list.splice(after + 1, 0, item)
    commit({ ...project, pages: list, current: item.id })
  }
  function remove(id: string) {
    if (pages.length === 1) return
    const list = pages.filter((a) => a.id !== id)
    commit({ ...project, pages: list, current: current === id ? list[Math.max(0, index - 1)].id : current })
  }
  function exportProject() {
    run(async () => {
      const elements = Array.from(ref.current!.querySelectorAll<HTMLElement>('.paper'))
      const targets = format === 'PNG' ? [elements[index]] : elements
      if (
        targets.some((el) => el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2)
      )
        throw Error('内容超出画布。请缩小字号、调整比例或把内容分到下一页。')
      try {
        await savePages(
          project.title || '文字卡片',
          format,
          targets.length,
          (i) => bitmap(targets[i], dim.output * +resolution, dim.outputH * +resolution),
          status,
        )
        toggle('')
        notify('导出完成')
      } finally {
        status('')
      }
    })
  }
  const focus = () => editor?.chain().focus()
  const [pagePane, showPane] = useState(false),
    [stylePane, showStyle] = useState(false)
  return (
    <div
      className={
        'tc ' +
        (compact ? 'tc-slim ' : '') +
        (pagePane ? 'tc-show-pages ' : '') +
        (stylePane ? 'tc-show-style' : '')
      }
    >
      <header className="tc-top">
        <A to={studioToolsUrl} className="tc-logo" title={t('返回创作工具')} aria-label={t('返回创作工具')}>
          <img src="/mark.svg" width={30} height={30} alt="" />
        </A>
        <Input
          aria-label={t('项目名称')}
          maxLength={64}
          value={project.title}
          onChange={(e) => save({ ...project, title: e.target.value })}
        />
        <button aria-label={t('撤销')} disabled={!history.current.length} onClick={() => swap()}>
          <Undo2 />
        </button>
        <button aria-label={t('重做')} disabled={!future.current.length} onClick={() => swap(false)}>
          <Redo2 />
        </button>
        <div className="grow" />
        <ThemeButton />
        <button className="tc-ratio" onClick={() => toggle('ratio')}>
          <PanelTop size={14} />
          <span>{ratios[ratio][0]}</span>
          {ratio}
          <ChevronDown size={14} />
        </button>
        <small>{t(saveStatus)}</small>
        <button className="tc-reset" onClick={() => toggle('reset')}>
          {t('清空项目')}
        </button>
        <button className="tc-export" onClick={() => toggle('export')}>
          <Download />
          {t('导出项目')}
        </button>
      </header>
      <div className="tc-body">
        <aside className="tc-pages" aria-label={t('页面')}>
          <div className="between">
            <b>
              {pages.length} {t('/ 6 页')}
            </b>
            <button
              aria-label={compact ? t('展开页面栏') : t('折叠页面栏')}
              onClick={() => collapse(!compact)}
            >
              {compact ? <ChevronRight /> : <ChevronLeft />}
            </button>
          </div>
          <div className="tc-pages-list">
            {pages.map((page, i) => (
              <div
                className="tc-thumb"
                key={page.id}
                data-on={page.id === current}
                draggable
                onDragStart={() => {
                  dragged.current = page.id
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() =>
                  move(
                    pages.findIndex((a) => a.id === dragged.current),
                    i,
                  )
                }
              >
                <GripVertical size={14} />
                <button
                  className="tc-select"
                  aria-description={'选择第 ' + (i + 1) + ' 页，' + page.role}
                  onClick={() => {
                    selectPage(page.id)
                    showPane(false)
                  }}
                >
                  <div className="sample-face" aria-hidden="true">
                    <PreviewPaper page={page} ratio={ratio} />
                  </div>
                  <span className="ellipsis">
                    {i + 1}. {page.html.replace(/<[^>]+>/g, '').slice(0, 22) || '空白页面'}
                  </span>
                </button>
                <div className="tc-page-role">
                  {t('角色')}
                  <Select
                    aria-label={'第 ' + (i + 1) + ' 页角色'}
                    value={page.role}
                    onChange={(e) =>
                      commit({
                        ...project,
                        pages: pages.map((a) => (a === page ? { ...a, role: e.target.value } : a)),
                      })
                    }
                  >
                    <option>封面</option>
                    <option>正文</option>
                    <option>结尾</option>
                  </Select>
                  <button
                    aria-label={'上移第 ' + (i + 1) + ' 页'}
                    disabled={!i}
                    onClick={() => move(i, i - 1)}
                  >
                    <ArrowUp />
                  </button>
                  <button
                    aria-label={'下移第 ' + (i + 1) + ' 页'}
                    disabled={i === pages.length - 1}
                    onClick={() => move(i, i + 1)}
                  >
                    <ArrowDown />
                  </button>
                </div>
                <div className="line end">
                  <button
                    aria-label={'复制第 ' + (i + 1) + ' 页'}
                    disabled={pages.length >= 6}
                    onClick={() => insert(i, true)}
                  >
                    <Copy />
                  </button>
                  <button
                    aria-label={'删除第 ' + (i + 1) + ' 页'}
                    disabled={pages.length === 1}
                    onClick={() => remove(page.id)}
                  >
                    <Trash2 />
                  </button>
                </div>
              </div>
            ))}
          </div>
          <button
            className="tc-add"
            disabled={pages.length >= 6}
            aria-label={t('在当前页后新增页面')}
            onClick={() => insert(index)}
          >
            <Plus />
            {t('新增页面')}
          </button>
        </aside>
        <main
          className="tc-center"
          onClick={() => {
            showPane(false)
            showStyle(false)
          }}
        >
          <div
            className="tc-board"
            style={{
              width:
                'min(' + dim.w + 'px, calc(100% - 38px), calc((100dvh - 204px) * ' + dim.w / dim.h + '))',
            }}
          >
            <PreviewPaper page={p} ratio={ratio}>
              <EditorContent editor={editor} />
            </PreviewPaper>
          </div>
          <div
            className="tc-floating"
            data-active={selecting || expanded}
            onMouseDown={(e) => {
              if ((e.target as Element).closest('button')) e.preventDefault()
            }}
          >
            <Select
              aria-label={t('字体')}
              defaultValue=""
              onChange={(e) => focus()?.setFontFamily(e.target.value).run()}
            >
              <option value="" disabled>
                字体
              </option>
              {fontNames.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </Select>
            <Input
              aria-label={t('字号')}
              type="number"
              value={fontSize}
              min={8}
              max={120}
              onChange={(e) => setFont(e.target.value)}
              onBlur={() =>
                focus()
                  ?.setFontSize(Math.min(120, Math.max(8, +fontSize)) + 'px')
                  .run()
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur()
              }}
            />
            <button aria-label={t('加粗')} onClick={() => focus()?.toggleBold().run()}>
              <Bold />
            </button>
            <button aria-label={t('斜体')} onClick={() => focus()?.toggleItalic().run()}>
              <Italic />
            </button>
            <button aria-label={t('下划线')} onClick={() => focus()?.toggleUnderline().run()}>
              <Underline />
            </button>
            <label title={t('文字颜色')}>
              A
              <input
                type="color"
                aria-label={t('文字颜色')}
                defaultValue="#db592c"
                onChange={(e) => focus()?.setColor(e.target.value).run()}
              />
            </label>
            <label title={t('高亮颜色')}>
              <Highlighter size={14} />
              <input
                aria-label={t('高亮颜色')}
                type="color"
                defaultValue="#ffd485"
                onChange={(e) => focus()?.setHighlight({ color: e.target.value }).run()}
              />
            </label>
            <Select
              aria-label={t('字间距')}
              defaultValue=""
              onChange={(e) =>
                focus()
                  ?.setMark('textStyle', { letterSpacing: e.target.value + 'px' })
                  .run()
              }
            >
              <option disabled value="">
                字距
              </option>
              {[-2, -1, 0, 1, 2, 3, 4, 6, 8].map((x) => (
                <option key={x} value={x}>
                  {x}px
                </option>
              ))}
            </Select>
            <Select
              aria-label={t('段落')}
              defaultValue=""
              onChange={(e) => {
                const v = +e.target.value
                if (!v) focus()?.setParagraph().run()
                else
                  focus()
                    ?.setHeading({ level: v as 1 | 2 | 3 })
                    .run()
                e.target.value = ''
              }}
            >
              <option disabled value="">
                段落
              </option>
              <option value="0">正文</option>
              <option value="1">大标题</option>
              <option value="2">副标题</option>
              <option value="3">引题</option>
            </Select>
            <button aria-label={t('左对齐')} onClick={() => focus()?.setTextAlign('left').run()}>
              <AlignLeft />
            </button>
            <button aria-label={t('居中')} onClick={() => focus()?.setTextAlign('center').run()}>
              <AlignCenter />
            </button>
            <button aria-label={t('右对齐')} onClick={() => focus()?.setTextAlign('right').run()}>
              <AlignRight />
            </button>
            <button aria-label={t('列表')} onClick={() => focus()?.toggleBulletList().run()}>
              <List />
            </button>
            <button onClick={() => focus()?.unsetAllMarks().run()}>{t('清除格式')}</button>
          </div>
          <footer className="tc-status">
            <div className="line">
              <button
                className="phone-only"
                onClick={(e) => {
                  e.stopPropagation()
                  showPane(!pagePane)
                  showStyle(false)
                }}
              >
                {t('页面')}
              </button>
              <button onClick={() => pop(!expanded)}>
                <Type size={14} />
                {selecting ? t('选区态 · 字符浮层') : t('段落与字符排版')}
              </button>
              <button
                className="phone-only"
                onClick={(e) => {
                  e.stopPropagation()
                  showStyle(!stylePane)
                  showPane(false)
                }}
              >
                {t('样式')}
              </button>
            </div>
            <div className="line">
              {overflow && <b className="tc-warn">{t('内容超出画布')}</b>}
              <span>
                {editor?.getText().replace(/\n/g, '').length || 0} {t('字')}
              </span>{' '}
              <span>{ratio}</span>
            </div>
          </footer>
        </main>
        <aside className="tc-styles">
          <nav>
            {panels.map(([n, I]) => (
              <button key={n} aria-pressed={panel === n} onClick={() => open(n)}>
                <I />
                {t(n)}
              </button>
            ))}
          </nav>
          <div className="tc-panel stack-sm">
            <h2>{t(panel)}</h2>
            <small>
              {t('当前画布')} {ratio}
              {t('。选择只换样式，不改变比例。')}
            </small>
            <div className="tc-scope between">
              <span>{t('作用范围')}</span>
              <div className="line">
                {['当前页', '全部页'].map((s, i) => (
                  <button
                    key={s}
                    aria-pressed={scope === ['one', 'all'][i]}
                    onClick={() => apply(i ? 'all' : 'one')}
                  >
                    {t(s)}
                  </button>
                ))}
              </div>
            </div>
            {panel === '模板' && (
              <div className="tc-templates">
                {templates.map(([id, title, , , category, palette]) => (
                  <button
                    key={id}
                    aria-pressed={p.template === id}
                    onClick={() => update({ template: id, palette, background: undefined })}
                  >
                    <div className="sample-face" aria-hidden="true">
                      <Sample template={id} ratio={ratio} palette={palette} />
                    </div>
                    <b>{t(title)}</b>
                    <small>{category}</small>
                  </button>
                ))}
              </div>
            )}
            {panel === '配色' &&
              colors.map(([n, bg, fg, accent, mark], i) => (
                <button
                  key={n}
                  className="tc-colors"
                  aria-pressed={p.palette === i}
                  onClick={() => update({ palette: i, background: undefined })}
                >
                  <span>{n}</span>
                  {[bg, fg, accent, mark].map((c) => (
                    <i key={c} style={{ background: c }} />
                  ))}
                </button>
              ))}
            {panel === '高亮' && (
              <>
                <p>{t('选中画布中的字词，再点颜色。')}</p>
                <div className="actions">
                  {[...colors.map((c) => c[4]), '#ffff00', '#82eecb'].map((c) => (
                    <button
                      className="tc-chip"
                      key={c}
                      aria-label={'高亮 ' + c}
                      style={{ background: c }}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => focus()?.setHighlight({ color: c }).run()}
                    />
                  ))}
                </div>
                <button className="tc-action" onClick={() => focus()?.unsetHighlight().run()}>
                  {t('清除高亮')}
                </button>
              </>
            )}
            {panel === '背景' && (
              <>
                <label className="between">
                  {t('背景色')}
                  <input
                    type="color"
                    value={p.background || colors[p.palette][1]}
                    onChange={(e) => update({ background: e.target.value })}
                  />
                </label>
                <label className="field">
                  {t('底纹')}
                  <Select
                    value={p.texture || 'plain'}
                    onChange={(e) => update({ texture: e.target.value })}
                  >
                    <option value="plain">纯色</option>
                    <option value="lines">横线</option>
                    <option value="dots">点阵</option>
                    <option value="grid">方格</option>
                  </Select>
                </label>
                <label className="field">
                  {t('内边距')} {p.padding ?? 30}
                  <input
                    type="range"
                    min={10}
                    max={68}
                    value={p.padding ?? 30}
                    onChange={(e) => update({ padding: +e.target.value })}
                  />
                </label>
                <label className="field">
                  {t('垂直位置')}
                  <Select
                    value={p.alignment || 'default'}
                    onChange={(e) => update({ alignment: e.target.value })}
                  >
                    <option value="default">跟随模板</option>
                    <option value="center">居中</option>
                    <option value="bottom">底部</option>
                  </Select>
                </label>
                <button
                  className="tc-action"
                  onClick={() =>
                    update({
                      background: undefined,
                      padding: undefined,
                      texture: undefined,
                      alignment: undefined,
                    })
                  }
                >
                  {t('重置背景')}
                </button>
              </>
            )}
            {panel === '项目' && (
              <>
                <button className="tc-action" onClick={() => toggle('ratio')}>
                  {t('画布比例 ·')} {ratio}
                </button>
                <button className="tc-action" onClick={() => toggle('export')}>
                  {t('导出项目')}
                </button>
                <button className="tc-action" onClick={() => toggle('reset')}>
                  {t('清空项目')}
                </button>
                <A className="tc-action" to="/textcard/templates/">
                  {t('查看模板墙')}
                </A>
              </>
            )}
          </div>
        </aside>
      </div>
      <div className="tc-out" aria-hidden="true" ref={ref}>
        {pages.map((page) => (
          <Paper key={page.id} page={page} ratio={ratio} />
        ))}
      </div>
      {modal === 'ratio' && (
        <Modal title={t('画布尺寸')} close={() => toggle('')}>
          <div className="stack-xs">
            {Object.entries(ratios).map(([key, [name, x, y]]) => (
              <Button
                key={key}
                tone={key === ratio ? 'primary' : ''}
                onClick={() => {
                  commit({ ...project, ratio: key })
                  toggle('')
                }}
              >
                {name} · {key}　{x} × {y}
              </Button>
            ))}
          </div>
        </Modal>
      )}
      {modal === 'reset' && (
        <Modal title={t('清空项目？')} close={() => toggle('')}>
          <p>{t('所有页面将替换为一个空白页，可以撤销。')}</p>
          <div className="actions end mt">
            <Button onClick={() => toggle('')}>{t('取消')}</Button>
            <Button
              tone="danger"
              onClick={() => {
                commit(fresh('<p></p>'))
                toggle('')
              }}
            >
              {t('确认清空')}
            </Button>
          </div>
        </Modal>
      )}
      {modal === 'export' && (
        <Modal title={t('导出项目')} close={() => toggle('')}>
          <div className="stack">
            <Segments
              items={{ PNG: '当前页 PNG', ZIP: '整组 ZIP', PDF: '整组 PDF' }}
              value={format}
              onChange={type}
            />
            <Segments value={resolution} items={{ '1': '1×', '2': '2×', '4': '4×' }} onChange={pixels} />
            <p className="muted">
              {dim.output * +resolution} × {dim.outputH * +resolution} px ·{' '}
              {format === 'PNG' ? 1 : pages.length} {t('页')}
            </p>
            {error && <p className="bad">{error}</p>}
            <Button tone="primary" busy={busy} onClick={exportProject}>
              <Download />
              {progress || t('导出') + ' ' + format}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  )
}
