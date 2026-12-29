import React, { useEffect, useState, useRef, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Context,
  Header,
  MobileNav,
  Directory,
  ProfileMenu,
  Icon,
  Btn,
  Wrap,
  Drawer,
  Empty,
} from './ui.jsx'
import {
  routeNames,
  reference,
  seedDrafts,
  topics,
  title,
  copy,
  uid,
  clock,
  cleanHeadline,
} from './data.js'
import { Discovery, IdeasDialog } from './discover.jsx'
import { Writer, WritingDialog } from './writer.jsx'
import { Library, LibraryDialog } from './library.jsx'
import { Market, MarketDialog } from './market.jsx'
import { Publishing, PublishingDialog } from './publishing.jsx'
import { Account, AccountDialog } from './account.jsx'
import { Tools, ToolDialog } from './tools.jsx'
import { Settings, SettingsDialog } from './settings.jsx'
import { Guide } from './guide.jsx'
import { withEvidence, inheritDraft } from './data.js'
const blank = {
  id: 'blank',
  title: '',
  text: '',
  fresh: true,
  versions: [],
  refs: [],
  form: '短帖',
  status: '草稿',
  stage: '写作中',
  goal: '收藏',
  time: '刚刚',
}
const current = () => location.hash.slice(1).split('?')[0] || 'today'
function App() {
  const [route, routeTo] = useState(current),
    [modal, setModal] = useState(null),
    [notice, setNotice] = useState(''),
    timer = useRef(),
    [dense, setDense] = useState(false),
    [dark, setDark] = useState(false),
    [theme, setTheme] = useState('glass')
  const [drafts, setDrafts] = useState(() =>
      (current() === 'first' ? [blank, ...seedDrafts] : seedDrafts).map((d) => withEvidence(d, reference)),
    ),
    [active, setActive] = useState(
      current() === 'first' ? 'blank' : current() === 'long' ? 'street' : 'croissant',
    ),
    [ideas, setIdeas] = useState(() =>
      topics.map((row, i) => ({
        ...row,
        editedAt: Date.UTC(2026, 11, 19, 8, 20) - [17, 42, 60, 120, 180][i] * 60000,
      })),
    ),
    [docs, setDocs] = useState(() =>
      reference.map((d, i) => ({ ...d, editedAt: Date.UTC(2026, 11, 18, 9, 40) - i * 60000 })),
    ),
    [bookmarks, setBookmarks] = useState(['bread', 'pcb']),
    [recent, setRecent] = useState('bread')
  const [options, setOptions] = useState({
    provider: 'Codex',
    goal: '收藏',
    schedule: false,
    minimum: 75,
    max: 5,
    time: '08:00',
    channels: ['素材', '热点', '读者需求', '认知', '复盘'],
    capture: false,
    profile: '在澳洲做工程，写 AI 落地和实体生意。',
    audience: '要把工具用进日常业务的人',
    revenue: false,
    watch: ['阿禾', '白木'],
    read: [],
    mine: 'Raise',
    previews: [],
    tasks: [],
    messages: [],
    tests: [],
    savedPlans: {},
    aiTopics: false,
  })
  const draft = drafts.find((x) => x.id === active) || drafts[0]
  const patch = (o) => setOptions((x) => ({ ...x, ...(typeof o === 'function' ? o(x) : o) }))
  const open = (name, data = {}) => setModal({ name, data })
  const close = () => setModal(null)
  const toast = (t, kind = 'success') => {
    setNotice({ text: t, kind })
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setNotice(''), 2700)
  }
  const go = (to) => {
    close()
    if (!to) return
    if (current() !== to) location.hash = to
    routeTo(to.split('?')[0])
    window.scrollTo({ top: 0, behavior: 'instant' })
    document.querySelector('main')?.scrollTo(0, 0)
  }
  const selectDoc = (id, where) => {
    const row = drafts.find((r) => r.id === id)
    if (!row) return
    setActive(id)
    go(where || ((row.versions.length || row.base) && row.status === '草稿' ? 'compare' : 'editor'))
  }
  const updateDoc = (id, op) =>
    setDrafts((ds) =>
      ds.map((x) => (x.id === id ? { ...x, ...(typeof op === 'function' ? op(x) : op) } : x)),
    )
  const update = (op) => updateDoc(draft.id, op)
  const makeDraft = (data = {}, where = 'editor') => {
    const text = data.text || '',
      id = uid(),
      item = {
        id,
        title: '',
        text,
        versions: [],
        refs: [],
        time: clock(),
        status: '草稿',
        goal: options.goal,
        stage: '写作中',
        form: '短帖',
        fresh: true,
        ...data,
      }
    setDrafts((ds) => [
      withEvidence({ ...item, editedAt: Date.now() }, docs),
      ...ds.filter((d) => !d.fresh || d.text.trim() || d.title.trim() || d.topic),
    ])
    setActive(id)
    go(where)
    return id
  }
  const fromIdea = (t, auto = false) => {
    setRecent(t.id)
    const valid = t.refs?.filter((id) => docs.some((d) => d.id === id && d.state === '可引用')) || []
    makeDraft({
      topic: t.id,
      title: t.title,
      refs: auto ? valid : [],
      materials: t.refs || [],
      explicitRef: t.kind === '素材' ? '' : t.reference || '',
      intro: t.kind === '素材' ? '' : t.angle || t.line,
      contextNote: t.kind === '素材' ? t.line : '',
      note: '',
      photo: t.photo,
      goal: t.goal || options.goal,
      from: '选题',
    })
  }
  const save = (extras = {}) => {
    const d = draft
    if (d.status === '已发布') {
      toast('已发布作品只读，请另存为新稿', 'warning')
      return
    }
    if (!d.text.trim()) {
      update({ issue: '正文为空，请先写下一句话。' })
      toast('未保存，正文为空', 'warning')
      return
    }
    const changed = d.base !== undefined && d.base.trim() && d.base !== d.text
    const newVersion = changed || !d.vid ? uid() : d.vid
    const history = changed
      ? [
          {
            ...inheritDraft(d),
            ...d.savedContext,
            text: d.base,
            vid: d.vid || uid(),
            when: d.time ? '上次保存 · ' + d.time : '上次保存',
            selected: d.selectedVid === d.vid,
            reason: d.reason,
          },
          ...d.versions,
        ].slice(0, 12)
      : d.versions
    const item = {
      ...d,
      fresh: false,
      base: undefined,
      editedAt: Date.now(),
      savedContext: inheritDraft(d),
      vid: newVersion,
      selectedVid: extras.selected ? newVersion : d.selectedVid,
      selectedText: extras.selected ? d.text : d.selectedText,
      versions: history,
      time: clock(),
      title: d.title.trim() || cleanHeadline(d.text),
      ...extras,
    }
    setDrafts((ds) => [item, ...ds.filter((a) => a.id !== d.id)])
    close()
    toast('已保存到示例草稿箱')
  }
  const changeText = (t) =>
    update((d) => ({
      text: t,
      issue: '',
      editedAt: Date.now(),
      savedContext: d.savedContext || inheritDraft(d),
      base: d.base ?? (d.fresh ? '' : d.text),
    }))
  const toggleBookmark = (id) =>
    setBookmarks((a) => (a.includes(id) ? a.filter((x) => x !== id) : [id, ...a]))
  const navigate = () => {
    if (current() === 'first') {
      if (!drafts.some((d) => d.id === 'blank')) setDrafts((ds) => [blank, ...ds])
      setActive('blank')
    }
    if (current() === 'long') setActive('street')
    if (current() === 'compare' && !drafts.some((d) => d.id === active && (d.versions.length || d.base)))
      setActive('croissant')
    routeTo(current())
    close()
    window.scrollTo(0, 0)
  }
  useEffect(() => {
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [drafts, active])
  useEffect(() => {
    document.documentElement.dataset.dark = dark
    document.documentElement.dataset.dense = dense
    document.documentElement.dataset.theme = theme
  }, [dark, dense, theme])
  const writing = ['write', 'editor', 'compare', 'focus', 'long', 'first'].includes(route)
  const immersive = route === 'focus',
    independent = ['card', 'templates'].includes(route)
  useEffect(() => {
    document.title = (writing ? draft.title || '新草稿' : routeNames[route] || '设计导览') + ' · X 工坊'
    document.documentElement.dataset.view = route
  }, [route, draft.title])
  useEffect(() => {
    const key = (e) => {
      if (e.isComposing || e.repeat) return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        open('search')
      } else if (!modal && writing && (e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault()
        save()
      } else if (!modal && e.key === 'Escape' && immersive) go(draft.versions.length ? 'compare' : 'editor')
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const api = {
    route,
    go,
    modal,
    open,
    close,
    toast,
    dense,
    setDense,
    dark,
    setDark,
    theme,
    setTheme,
    options,
    patch,
    drafts,
    setDrafts,
    draft,
    selectDoc,
    active,
    setActive,
    update,
    updateDoc,
    changeText,
    makeDraft,
    save,
    fromIdea,
    ideas,
    setIdeas,
    docs,
    setDocs,
    bookmarks,
    toggleBookmark,
    recent,
    setRecent,
  }
  const screens = {
    today: Discovery,
    ideas: Discovery,
    auto: Discovery,
    drafts: Library,
    knowledge: Library,
    ranks: Market,
    radar: Market,
    board: Publishing,
    calendar: Publishing,
    publish: Publishing,
    engage: Publishing,
    readers: Publishing,
    review: Account,
    trials: Account,
    account: Account,
    brief: Account,
    trend: Account,
    posts: Account,
    articles: Account,
    position: Account,
    health: Account,
    revenue: Account,
    watch: Account,
    alerts: Account,
    tools: Tools,
    formats: Tools,
    media: Tools,
    card: Tools,
    templates: Tools,
    rewrite: Tools,
    hot: Tools,
    video: Tools,
    article: Tools,
    extension: Tools,
    publication: Tools,
    settings: Settings,
    access: Settings,
    guide: Settings,
    creator: Settings,
    mcp: Settings,
    system: Guide,
    screens: Guide,
    states: Guide,
  }
  const Page = writing ? Writer : screens[route] || Guide
  return (
    <Context.Provider value={api}>
      <div className={'studio view-' + route + (writing ? ' writing' : '')}>
        <div className="world" aria-hidden="true" />
        {!immersive && !independent && <Header />}
        <Page key={writing ? 'draft' + active : route} />
        {!writing && !independent && <MobileNav />}
        {modal && (
          <React.Fragment key={modal.name + (modal.data?.id || '')}>
            {['search', 'menu'].includes(modal.name) ? (
              <Directory search={modal.name === 'search'} />
            ) : modal.name === 'profile' ? (
              <ProfileMenu />
            ) : (
              <>
                <IdeasDialog />
                <WritingDialog />
                <LibraryDialog />
                <MarketDialog />
                <PublishingDialog />
                <AccountDialog />
                <ToolDialog />
                <SettingsDialog />
              </>
            )}
          </React.Fragment>
        )}
        <div className="notify" aria-live="polite">
          {notice && (
            <div role={notice.kind === 'warning' ? 'alert' : 'status'} className={'toast ' + notice.kind}>
              <Icon name={notice.kind === 'warning' ? 'TriangleAlert' : 'CircleCheck'} size={18} />
              {notice.text}
            </div>
          )}
        </div>
      </div>
    </Context.Provider>
  )
}
createRoot(document.getElementById('app')).render(<App />)
