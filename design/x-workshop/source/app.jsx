import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Context,
  useX,
  setLocale,
  t,
  accounts,
  paths,
  groups,
  fixture,
  blank,
  day,
  time,
  labelOf,
  Btn,
  Go,
  Row,
  Tabs,
  Modal,
  Find,
  Empty,
} from './core'
import {
  Menu,
  PanelLeftClose,
  Plus,
  Check,
  Search,
  Moon,
  Sun,
  Bell,
  ChevronsUpDown,
  ArrowRight,
  Feather,
  Languages,
  ChevronRight,
  ArrowUpRight,
} from 'lucide-react'
import { Write, Drafts, Compare, WritingDialogs } from './writing'
import { Discover, DiscoveryDialogs } from './discover'
import { Operate, OperationsDialogs } from './operate'
import { Account, AccountDialogs } from './account'
import { Tools, SettingsPage, OtherDialogs } from './tools'
const key = 'x-workshop:stage-study:2'
const params = new URLSearchParams(location.search)
function read() {
  try {
    return JSON.parse(sessionStorage.getItem(key))
  } catch {
    return null
  }
}
function route() {
  const name = location.hash.slice(1)
  return Object.hasOwn(paths, name) ? name : 'write'
}
const sections = {
  calendar: 'plan',
  trials: 'review',
  readers: 'engage',
  compare: 'drafts',
  library: 'ideas',
  breakdown: 'rank',
  formats: 'tools',
  card: 'tools',
  poster: 'tools',
  flow: 'tools',
  rewrite: 'tools',
  playbook: 'tools',
  polyglot: 'tools',
  data: 'settings',
  mcp: 'settings',
  workspace: 'settings',
  help: 'settings',
  states: 'settings',
}
function Nav({ drawer = false }) {
  const { route: r, go, db, start, ui, view, open, active } = useX()
  const onAccount = accounts.includes(r)
  const [sub, setSub] = useState(onAccount)
  useEffect(() => setSub(onAccount), [onAccount, drawer])
  const compact = !drawer && ui.small
  function link(k) {
    const [s, I] = paths[k]
    const n =
      k === 'drafts'
        ? db.drafts.filter((d) => !d.published && !d.archived).length
        : k === 'alerts'
          ? Math.max(0, 3 - db.read.length)
          : null
    return (
      <Go
        key={k}
        to={k}
        icon={I}
        label={compact ? s : undefined}
        aria-current={active === k ? 'page' : undefined}
        className="nav-link"
      >
        {!compact && (
          <>
            <span>{t(s)}</span>
            {n > 0 && <small>{n}</small>}
          </>
        )}
      </Go>
    )
  }
  const list = sub
    ? [
        [t('我的 X|My X'), ...accounts.slice(0, 4)],
        ['账号分析|Analytics', ...accounts.slice(4, 8)],
        ['观察与提醒|Following', ...accounts.slice(8)],
      ]
    : groups
  return (
    <nav
      aria-label={t('主导航|Navigation')}
      className="nav"
      onKeyDown={(e) => {
        if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return
        const links = [...e.currentTarget.querySelectorAll('button')]
        e.preventDefault()
        links[
          (links.indexOf(e.target) + (e.key === 'ArrowUp' ? -1 : 1) + links.length) % links.length
        ].focus()
      }}
    >
      {!drawer && (
        <Row spread className="brand">
          <button
            onClick={() => (compact ? view({ small: false }) : go('write'))}
            aria-label={t(compact ? '展开导航|Expand navigation' : 'X 工坊|X Workshop')}
          >
            <img src="assets/mark.svg" alt="" />
            {!compact && t('X 工坊|X Workshop')}
          </button>
          {!compact && (
            <Btn
              icon={PanelLeftClose}
              tone="ghost"
              label="收起导航|Collapse navigation"
              onClick={() => view({ small: true })}
            />
          )}
        </Row>
      )}
      <Btn icon={Plus} tone="primary" label="新建草稿|New draft" onClick={() => start()} className="new">
        {!compact && t('新建草稿|New draft')}
      </Btn>
      <div className="nav-main">
        {list.map(([group, ...links]) => (
          <div className="nav-group" key={group}>
            {!compact && <h2>{t(group)}</h2>}
            {links.map(link)}
          </div>
        ))}
        <div className="nav-group">
          <Btn
            className="nav-link"
            tone="ghost"
            label={sub ? '返回写作台|Back to studio' : '我的 X|My X'}
            icon={sub ? Feather : paths.account[1]}
            onClick={() => {
              setSub(!sub)
              go(sub ? 'write' : 'account')
            }}
          >
            {!compact && (
              <>
                <span>{t(sub ? '返回写作台|Studio' : '我的 X|My X')}</span>
                <ChevronRight />
              </>
            )}
          </Btn>
          {link('profile')}
        </div>
      </div>
      <div className="nav-end">
        {link('settings')}
        <Btn
          tone="ghost"
          className="user"
          label={compact ? '工作区管理|Workspaces' : undefined}
          onClick={() => open('space')}
        >
          <span className="avatar">{db.empty ? '新' : '林'}</span>
          {!compact && (
            <>
              <span>{t(db.empty ? '空白工作区|Blank space' : '示例工作区|Demo space')}</span>
              <ChevronsUpDown />
            </>
          )}
        </Btn>
      </div>
    </nav>
  )
}
function Mast() {
  const { route: r, ui, view, db, open, go, focus } = useX()
  const dark = ui.theme === 'dark'
  return (
    <header
      className={
        'mast ' +
        ([
          'rank',
          'ideas',
          'library',
          'radar',
          'playbook',
          'breakdown',
          'brief',
          'readers',
          'watch',
          'engage',
        ].includes(r)
          ? 'discover'
          : '')
      }
    >
      <div className="sky" aria-hidden="true" />
      <div className="head">
        <div className="page-name">
          <Btn
            className="mobile-menu"
            tone="glass"
            label="打开导航|Open navigation"
            icon={Menu}
            onClick={() => open('menu')}
          />
          <h1 id="heading">{t(paths[r][0])}</h1>
          {r === 'write' && (
            <p>
              {new Intl.DateTimeFormat(ui.lang, { month: 'long', day: 'numeric', weekday: 'long' }).format(
                new Date(),
              )}
            </p>
          )}
        </div>
        <div className="utilities glass">
          <Btn
            tone="ghost"
            label="搜索与跳转 ⌘ K|Search and navigate ⌘ K"
            icon={Search}
            onClick={() => open('search')}
          >
            <kbd aria-hidden="true">⌘ K</kbd>
          </Btn>
          <Btn
            tone="ghost"
            label={dark ? '切换浅色|Light mode' : '切换深色|Dark mode'}
            icon={dark ? Sun : Moon}
            onClick={() => view({ theme: dark ? 'light' : 'dark' })}
          />
          <Btn tone="ghost" label="提醒|Alerts" icon={Bell} onClick={() => go('alerts')}>
            {db.read.length < 3 && !db.empty && <span className="unread" />}
          </Btn>
          <Btn
            tone="ghost"
            label="语言与显示|Display and language"
            icon={Languages}
            onClick={() => open('display')}
          />
        </div>
      </div>
    </header>
  )
}
function SearchBox() {
  const { go, db, edit, open } = useX()
  const [q, set] = useState('')
  const list = [
    ...db.drafts.map((d) => [labelOf(d), '草稿箱|Drafts', () => edit(d)]),
    ...db.items.map((i) => [i.title, '创作库|Library', () => open('item', i)]),
    ...Object.keys(paths).map((r) => [t(paths[r][0]), '页面|Page', () => go(r)]),
  ].filter(([a]) => a.toLowerCase().includes(q.toLowerCase()))
  return (
    <Modal title="搜索与跳转|Search and navigate">
      <Find label="搜索草稿、素材或页面|Find drafts, sources or pages" value={q} set={set} />
      <div className="list">
        {list.map(([a, b, f], i) => (
          <Btn key={i} className="search-hit" tone="ghost" onClick={f}>
            <span>{a}</span>
            <small>{t(b)}</small>
            <ArrowRight />
          </Btn>
        ))}
        {!list.length && <Empty />}
      </div>
    </Modal>
  )
}
export function Display() {
  const { ui, view } = useX()
  return (
    <div className="stack">
      <Row spread>
        <b>{t('语言|Language')}</b>
        <Tabs
          value={ui.lang}
          set={(lang) => view({ lang })}
          items={['zh-CN', 'zh-TW', 'en'].map((v, i) => [
            v,
            <span lang={v}>{['简体中文', '繁體中文', 'English'][i]}</span>,
          ])}
        />
      </Row>
      <Row spread>
        <b>{t('外观|Appearance')}</b>
        <Tabs
          value={ui.theme}
          set={(theme) => view({ theme })}
          items={[
            ['light', '浅色|Light'],
            ['dark', '深色|Dark'],
          ]}
        />
      </Row>
      <Row spread>
        <b>{t('信息密度|Density')}</b>
        <Tabs
          value={ui.density}
          set={(density) => view({ density })}
          items={[
            ['normal', '舒展|Comfortable'],
            ['compact', '紧凑|Compact'],
          ]}
        />
      </Row>
      <Row spread>
        <b>{t('材质|Surface')}</b>
        <Tabs
          value={ui.solid}
          set={(solid) => view({ solid })}
          items={[
            [false, '磨砂|Frosted'],
            [true, '实色|Solid'],
          ]}
        />
      </Row>
    </div>
  )
}
function MainDialog() {
  const { modal, pop, go, open } = useX()
  switch (modal.type) {
    case 'menu':
      return (
        <Modal title="X 工坊|X Workshop" cls="drawer">
          <Nav drawer />
        </Modal>
      )
    case 'search':
      return <SearchBox />
    case 'display':
      return (
        <Modal title="语言与显示|Display and language">
          <Display />
          <Go to="settings" tone="subtle" />
        </Modal>
      )
    default:
      return (
        <>
          <WritingDialogs />
          <DiscoveryDialogs />
          <OperationsDialogs />
          <AccountDialogs />
          <OtherDialogs />
        </>
      )
  }
}
function Page() {
  const { route: r } = useX()
  if (r === 'write') return <Write />
  if (r === 'drafts') return <Drafts />
  if (r === 'compare') return <Compare />
  if (['ideas', 'library', 'rank', 'radar', 'breakdown', 'playbook'].includes(r)) return <Discover />
  if (['plan', 'calendar', 'ops', 'engage', 'readers', 'review', 'trials'].includes(r)) return <Operate />
  if (accounts.includes(r)) return <Account />
  if (['tools', 'formats', 'rewrite', 'flow', 'poster', 'card', 'polyglot'].includes(r)) return <Tools />
  return <SettingsPage />
}
function App() {
  const [screen, setScreen] = useState(route)
  const [app, setApp] = useState(() => {
    const old = read() || {
      key: 'demo',
      spaces: { demo: fixture(), empty: fixture(true) },
      ui: { theme: 'light', lang: 'zh-CN', density: 'normal', solid: false, small: false },
    }
    for (const k of ['theme', 'lang'])
      if ({ theme: ['light', 'dark'], lang: ['zh-CN', 'zh-TW', 'en'] }[k].includes(params.get(k)))
        old.ui[k] = params.get(k)
    if (params.has('blank')) old.key = 'empty'
    return old
  })
  const { ui, spaces } = app,
    db = spaces[app.key]
  const [modal, setModal] = useState(null),
    [focus, immersive] = useState(false),
    [message, say] = useState(''),
    [lost, warn] = useState(false)
  const [pick, index] = useState(0)
  const prev = useRef(),
    timer = useRef(),
    last = useRef(),
    main = useRef()
  const notify = (s) => {
    clearTimeout(timer.current)
    say(s)
    timer.current = setTimeout(() => say(''), 2800)
  }
  function patch(changes) {
    setApp((s) => {
      const v = s.spaces[s.key]
      return {
        ...s,
        spaces: {
          ...s.spaces,
          [s.key]: { ...v, ...(typeof changes === 'function' ? changes(v) : changes) },
        },
      }
    })
  }
  const view = (change) => setApp((s) => ({ ...s, ui: { ...s.ui, ...change } }))
  const open = (type, value) => {
    if (!modal) prev.current = document.activeElement
    setModal({ type, value })
  }
  const returnFocus = useRef(false)
  function pop() {
    returnFocus.current = true
    setModal(null)
  }
  React.useLayoutEffect(() => {
    if (returnFocus.current && !modal) {
      returnFocus.current = false
      if (prev.current?.isConnected) prev.current.focus({ preventScroll: true })
    }
  }, [modal])
  function go(page) {
    setModal(null)
    immersive(false)
    location.hash = page
    setScreen(page)
    window.scrollTo(0, 0)
    requestAnimationFrame(() => main.current?.focus({ preventScroll: true }))
  }
  function swap(k, reset = false) {
    setApp((s) => ({
      ...s,
      key: k,
      spaces: reset ? { ...s.spaces, [k]: fixture(k === 'empty') } : s.spaces,
    }))
    go('write')
  }
  const draft = db.editor
  function update(change) {
    patch((d) => ({ editor: { ...d.editor, ...change } }))
  }
  const dirty =
    !!(
      draft.at ||
      draft.body.trim() ||
      draft.title ||
      draft.fact ||
      draft.note ||
      draft.source ||
      draft.pictures?.length ||
      draft.comments?.length ||
      draft.topic ||
      draft.angle ||
      draft.reason
    ) && JSON.stringify(draft) !== JSON.stringify(db.drafts.find((d) => d.id === draft.id))
  function save(current = draft, info = true) {
    if (!current.body.trim()) {
      notify(t('请先写下正文|Write something first'))
      return false
    }
    const old = db.drafts.find((d) => d.id === current.id)
    const history =
      old &&
      [old.title, old.body, old.type].some((x, i) => x !== [current.title, current.body, current.type][i])
        ? [{ title: old.title, body: old.body, type: old.type, at: old.at }, ...old.history]
        : current.history
    const next = { ...current, at: time(), history }
    patch((d) => ({ drafts: [next, ...d.drafts.filter((i) => i.id !== next.id)], editor: next }))
    if (info) notify(t('已保存到草稿箱|Saved to drafts'))
    return true
  }
  function replace(next) {
    if (next.id === draft.id) {
      go('write')
      return
    }
    if (dirty) return open('replace', next)
    patch({ editor: next })
    go('write')
  }
  const start = (item) =>
    replace({
      ...blank(),
      ...(item ? { source: item.id, topic: item.title, angle: item.angle || '', fact: '' } : {}),
    })
  function edit(d) {
    if (d.published || d.archived) return open('draftInfo', d)
    replace(d)
  }
  const changeDraft = (row, delta) =>
    patch((d) => ({
      drafts: d.drafts.map((x) => (x.id === row.id ? { ...x, ...delta } : x)),
      editor: d.editor.id === row.id ? { ...d.editor, ...delta } : d.editor,
    }))
  const info = {
    ui,
    db,
    patch,
    view,
    go,
    modal,
    open,
    pop,
    focus,
    immersive,
    notify,
    route: screen,
    active: sections[screen] || screen,
    space: app.key,
    swap,
    editor: draft,
    update,
    dirty,
    save,
    start,
    edit,
    changeDraft,
    pick,
    index,
    lost,
  }
  last.current = info
  setLocale(ui.lang)
  document.documentElement.dataset.theme = ui.theme
  document.documentElement.dataset.density = ui.density
  document.documentElement.dataset.solid = ui.solid
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(app))
      warn(false)
    } catch {
      warn(true)
    }
  }, [app])
  useEffect(() => {
    document.title = t(paths[screen][0]) + ' · ' + t('X 工坊|X Workshop')
  }, [screen, ui.lang])
  useEffect(() => {
    function hash() {
      setModal(null)
      immersive(false)
      setScreen(route())
      window.scrollTo(0, 0)
    }
    function keydown(e) {
      const s = last.current
      if (e.isComposing || s.modal || document.querySelector('dialog[open]')) return
      if (e.key === 'Escape' && s.focus) s.immersive(false)
      if (e.metaKey || e.ctrlKey) {
        if (e.key.toLowerCase() === 'k') {
          e.preventDefault()
          s.open('search')
        }
        if ((e.key === 'Enter' || e.key.toLowerCase() === 's') && s.route === 'write') {
          e.preventDefault()
          s.save()
        }
      }
    }
    addEventListener('hashchange', hash)
    addEventListener('keydown', keydown)
    return () => {
      removeEventListener('hashchange', hash)
      removeEventListener('keydown', keydown)
    }
  }, [])
  return (
    <Context.Provider value={info}>
      <div
        className={
          'app ' +
          (focus ? 'focus ' : '') +
          (ui.small ? 'small ' : '') +
          (screen === 'write' ? 'studio' : 'internal')
        }
      >
        <button className="skip" onClick={() => main.current.focus()}>
          {t('跳到正文|Skip to content')}
        </button>
        <aside className="sidebar">
          <Nav />
        </aside>
        <div className="stage">
          <Mast />
          <main ref={main} tabIndex={-1}>
            {lost && (
              <p className="warning" role="alert">
                {t(
                  '浏览器未能保存会话。请先复制作品，关闭页面后编辑可能丢失。|Session storage failed. Copy your work before closing.',
                )}
              </p>
            )}
            <div key={screen + app.key} className="page">
              <Page />
            </div>
            <footer className="foot">
              <span>
                {t('本机原型 · 示例数据仅留在此标签页|Local demo · Sample data in this tab only')}
              </span>
              <Go to="states" />
              <a href="../index.html">
                {t('设计对比|Design study')}
                <ArrowUpRight />
              </a>
            </footer>
          </main>
        </div>
      </div>
      {modal && <MainDialog key={modal.type} />}
      <div role="status" aria-atomic="true" className={'toast ' + (message ? 'show' : '')}>
        {message && (
          <>
            <Check />
            {message}
          </>
        )}
      </div>
    </Context.Provider>
  )
}
createRoot(document.getElementById('root')).render(<App />)
