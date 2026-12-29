import React, { useEffect, useState, useMemo, useRef, useLayoutEffect } from 'react'
import parseTweet from 'twitter-text/dist/esm/parseTweet.js'
import {
  Icon,
  Btn,
  IB,
  Toggle,
  Tabs,
  Field,
  Search,
  Drawer,
  Tag,
  Hint,
  Check,
  MenuSelect,
  Head,
  Empty,
  Photo,
  useDesk,
} from './ui.jsx'
import {
  copy,
  words,
  clock,
  uid,
  versionName,
  inheritDraft,
  needsReview,
  captureSources,
  hasSelectedText,
} from './data.js'
import {
  compareLines,
  linesOf,
  cursorRange,
  placeCursor,
  insertAt,
  readEditor,
  drawText,
  tokens,
} from './changes.js'

function OldText({ pairs, show, sources, checkQuote }) {
  return pairs.map((p, i) => (
    <div className="para" key={i}>
      {p.parts
        .filter((x) => !x.added)
        .map((x, k) =>
          show && x.removed ? (
            <mark className={x.value.length <= 10 ? 'phrase' : ''} data-hit={x.hit} key={k}>
              {x.value}
            </mark>
          ) : (
            <React.Fragment key={k}>
              {tokens(x.value).map(([str, cls], j) =>
                cls === 'citation' && sources.some((x) => x.text === str) ? (
                  <button className="citation" key={j} onClick={() => checkQuote(str)}>
                    {str}
                  </button>
                ) : cls === 'phrase' ? (
                  <span key={j} className={cls}>
                    {str}
                  </span>
                ) : (
                  str
                ),
              )}
            </React.Fragment>
          ),
        )}
      {!p.original && <br />}
    </div>
  ))
}
export function Writer() {
  const {
    route,
    draft: d,
    docs,
    open,
    close,
    modal,
    go,
    makeDraft,
    update,
    changeText,
    save,
    options,
    patch,
    toast,
    selectDoc,
  } = useDesk()
  const [pinned, setPinned] = useState(null),
    [show, setShow] = useState(true),
    [hit, setHit] = useState(0),
    [oldMobile, setOld] = useState(false)
  const [style, chooseStyle] = useState('黑体'),
    [size, setSize] = useState('标准')
  const [renaming, rename] = useState(false)
  const anchor = useRef(null),
    host = useRef(null),
    left = useRef(null),
    updating = useRef(false),
    caret = useRef(null),
    remember = useRef(null),
    undo = useRef([]),
    redo = useRef([]),
    copying = useRef(null),
    heading = useRef(null)
  const versions = d.versions.length ? d.versions : d.base ? [{ text: d.base, when: '上次保存' }] : []
  const version = pinned || versions[0]
  const which = pinned ? versions.findIndex((v) => v.vid === pinned.vid) : 0
  const sideName = pinned ? (which < 0 ? '已固定' : versionName(which, versions.length)) : '上一稿'
  const before = version?.text || ''
  const full = route === 'focus'
  const paired = !!before && ['compare', 'long', 'write'].includes(route)
  const previousPair = useRef(paired)
  const [changedLayout, setChangedLayout] = useState(false)
  useLayoutEffect(() => {
    if (previousPair.current !== paired) setChangedLayout(true)
    previousPair.current = paired
  }, [paired])
  const res = useMemo(() => compareLines(paired ? before : d.text, d.text), [before, d.text, paired])
  const chosen = d.cites || []
  const pickedIndex = d.versions.findIndex((v) => v.vid === d.selectedVid)
  const pickedName =
    d.vid === d.selectedVid || (pickedIndex === 0 && d.base === undefined)
      ? '上一版'
      : pickedIndex < 0
        ? '较早版本'
        : pickedIndex === 0
          ? '上次保存之前的版本'
          : versionName(pickedIndex, d.versions.length)
  const evidence = version?.cites || chosen
  const checkQuote = (str, cites) => {
    const source = cites.find((x) => x.text === str)
    if (source) open('quoteCheck', source)
  }
  useLayoutEffect(() => {
    setHit(0)
  }, [before, d.text, paired])
  const total = parseTweet(d.text).weightedLength
  const locked = d.status === '已发布'
  const lastRange = () =>
    cursorRange(host.current) ||
    remember.current || {
      start: [linesOf(d.text).length - 1, linesOf(d.text).at(-1).length],
      end: [linesOf(d.text).length - 1, linesOf(d.text).at(-1).length],
    }
  const commit = (s, pos, tag = 'input') => {
    if (locked || s === d.text) return
    if (s.length > 5000) {
      update({ issue: '超过 5,000 字符，已保留之前的正文。请分段粘贴。' })
      toast('本次输入未写入', 'warning')
      drawText(host.current, res.pairs, show && paired, chosen)
      placeCursor(host.current, lastRange().start)
      return
    }
    const stamp = Date.now()
    if (tag !== 'input' || !undo.current.length || stamp - (undo.current.at(-1)?.stamp || 0) > 660) {
      undo.current = [...undo.current.slice(-69), { text: d.text, pos: remember.current?.start, stamp }]
    }
    redo.current = []
    caret.current = pos
    setHit(0)
    changeText(s)
  }
  const insert = (s) => {
    const result = insertAt(d.text, lastRange(), s)
    commit(result.text, result.cursor, 'insert')
    host.current.focus({ preventScroll: true })
  }
  const step = (back = true) => {
    const a = back ? undo : redo,
      b = back ? redo : undo
    const previous = a.current.pop()
    if (!previous) return
    b.current.push({ text: d.text, pos: lastRange().start })
    caret.current = previous.pos || [0, 0]
    changeText(previous.text)
    host.current.focus({ preventScroll: true })
  }
  const input = () => {
    if (updating.current) return
    const value = readEditor(host.current)
    const p = cursorRange(host.current)?.start
    if (value !== d.text) commit(value, p)
  }
  const key = (e) => {
    if (e.isComposing || e.nativeEvent.isComposing || updating.current || locked) return
    if ((e.metaKey || e.ctrlKey) && e.key === 'z') {
      e.preventDefault()
      step(!e.shiftKey)
      return
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (e.key === 'Enter') {
      e.preventDefault()
      insert('\n')
      return
    }
    if (e.key === 'Backspace' || e.key === 'Delete') {
      const a = linesOf(d.text),
        selection = lastRange(),
        [i, j] = selection.start
      if (i !== selection.end[0] || j !== selection.end[1]) return
      const prev = e.key === 'Backspace'
      if ((prev && j === 0 && i > 0) || (!prev && j === a[i]?.length && i < a.length - 1)) {
        e.preventDefault()
        const pos = prev ? i - 1 : i,
          p = [pos, a[pos].length]
        a.splice(pos, 2, a[pos] + a[pos + 1])
        commit(a.join('\n\n'), p, 'join')
      }
    }
  }
  const toggleSheet = (old) => {
    if (old === oldMobile) return
    const pane = oldMobile ? left.current : host.current
    if (pane) {
      const top = pane.getBoundingClientRect().top
      const elements = [...pane.children]
      const index = elements.findIndex((e) => e.getBoundingClientRect().bottom > top + 3)
      if (index >= 0) {
        const row = oldMobile
          ? res.pairs.slice(index).find((item) => item.right >= 0)
          : res.pairs.find((item) => item.right === index)
        const target = old ? res.pairs.indexOf(row) : row?.right
        if (target >= 0)
          anchor.current = { index: target, delta: elements[index].getBoundingClientRect().top - top }
      }
    }
    setOld(old)
  }
  const layout = () => {
    const a = left.current,
      b = host.current
    if (!a || !b) return
    const l = Array.from(a.children),
      r = Array.from(b.children)
    for (const n of [...l, ...r]) {
      n.style.minHeight = ''
      n.style.paddingTop = ''
    }
    if (!paired || !a.offsetWidth || !b.offsetWidth || window.innerWidth <= 850) return
    const sizes = res.pairs.map((p, i) => ({
      index: p.right,
      h: Math.max(l[i]?.offsetHeight || 0, r[p.right]?.offsetHeight || 0),
    }))
    const gap = parseFloat(getComputedStyle(l[0]).marginBottom) || 0
    let above = 0
    sizes.forEach(({ index, h }, i) => {
      if (l[i]) l[i].style.minHeight = h + 'px'
      if (r[index]) {
        r[index].style.minHeight = h + above + 'px'
        r[index].style.paddingTop = above + 'px'
        above = 0
      } else above += h + gap
    })
    if (!copying.current && Math.abs(a.scrollTop - b.scrollTop) > 1) a.scrollTop = b.scrollTop
  }
  useLayoutEffect(() => {
    const n = host.current
    if (!n || updating.current) return
    const pos = caret.current || (document.activeElement === n && cursorRange(n)?.start)
    const top = n.scrollTop
    drawText(n, res.pairs, paired && show, chosen)
    layout()
    n.scrollTop = top
    const visible = oldMobile ? left.current : n
    if (anchor.current && visible?.offsetWidth) {
      const row = visible.children[anchor.current.index]
      if (row)
        visible.scrollTop +=
          row.getBoundingClientRect().top - visible.getBoundingClientRect().top - anchor.current.delta
      anchor.current = null
    } else if (paired && visible?.offsetWidth && window.innerWidth > 850 && left.current)
      left.current.scrollTop = n.scrollTop
    if (pos && document.activeElement === n) {
      placeCursor(n, pos)
      const el = n.children[pos[0]]
      if (el && el.offsetHeight < n.clientHeight) {
        const r = el.getBoundingClientRect(),
          b = n.getBoundingClientRect()
        if (r.bottom > b.bottom) n.scrollTop += r.bottom - b.bottom + 14
        else if (r.top < b.top) n.scrollTop -= b.top - r.top + 10
      }
    }
    caret.current = null
    const obs = new ResizeObserver(() => {
      if (!updating.current) layout()
    })
    obs.observe(n)
    return () => obs.disconnect()
  }, [res, show, paired, style, size, oldMobile, d.cites])
  useEffect(() => {
    if (d.fresh && !d.text && !modal) host.current?.focus({ preventScroll: true })
  }, [d.id])
  useEffect(() => {
    setOld(false)
  }, [route])
  useLayoutEffect(() => {
    for (const n of [host.current, left.current])
      n?.querySelectorAll('mark').forEach((m) =>
        m.classList.toggle('active', show && +m.dataset.hit === hit),
      )
  }, [hit, show, which, d.text, oldMobile, res])
  const jump = (dir) => {
    const count = res.count
    if (!count) return
    const next = !hit ? (dir > 0 ? 1 : count) : ((hit + dir - 1 + count) % count) + 1
    const diff = res.pairs.flatMap((p) => p.parts).filter((p) => p.hit === next)
    const gone = diff
      .filter((x) => x.removed)
      .map((x) => x.value)
      .join('')
    const added = diff
      .filter((x) => x.added)
      .map((x) => x.value)
      .join('')
    if (window.innerWidth <= 850 && (!gone || !added)) setOld(!!gone)
    const at = '第 ' + next + ' 处，'
    if (heading.current)
      heading.current.textContent =
        at + (gone && added ? '将' + gone + '改为' + added : gone ? '删除' + gone : '新增' + added)
    setHit(next)
    setShow(true)
    requestAnimationFrame(() => {
      ;[host.current, left.current].forEach((n) => {
        const mark = n?.querySelector('[data-hit="' + next + '"]')
        if (mark && n.offsetWidth) {
          n.scrollTop +=
            mark.getBoundingClientRect().top - n.getBoundingClientRect().top - n.clientHeight * 0.42
        }
      })
    })
  }
  useEffect(() => {
    const move = (e) => {
      if (paired && !modal && e.altKey && ['ArrowDown', 'ArrowUp'].includes(e.key) && !e.isComposing) {
        e.preventDefault()
        jump(e.key === 'ArrowDown' ? 1 : -1)
      }
    }
    window.addEventListener('keydown', move)
    return () => window.removeEventListener('keydown', move)
  })
  const sync = (e, to) => {
    if (!to || !paired || window.innerWidth <= 850 || copying.current === e.currentTarget) return
    copying.current = to
    to.scrollTop = e.currentTarget.scrollTop
    requestAnimationFrame(() => {
      copying.current = null
    })
  }
  const leave = () => {
    if (full) {
      go(versions.length ? 'compare' : 'editor')
    } else go('drafts')
  }
  const fold = useRef(null)
  useEffect(
    () => () => {
      fold.current?.forEach((effect) => effect.cancel())
      fold.current = null
    },
    [route],
  )
  const collapse = () => {
    if (fold.current) return false
    if (!window.matchMedia('(min-width:851px) and (prefers-reduced-motion:no-preference)').matches)
      return true
    const old = left.current?.closest('.old-sheet'),
      live = host.current?.closest('.working-sheet')
    if (!old || !live || !live.animate) return true
    const container = live.parentElement.getBoundingClientRect()
    const rect = live.getBoundingClientRect()
    const dest = Math.min(container.width, 952)
    const pad = (container.width - dest) / 2
    const timing = { duration: 220, easing: 'cubic-bezier(.48,.06,.35,1)', fill: 'forwards' }
    const back = old.animate(
      [
        { transform: 'translateX(0)', opacity: 1 },
        { transform: 'translateX(' + (container.width - rect.width) / 2 + 'px)', opacity: 0 },
      ],
      timing,
    )
    const face = live.animate(
      [
        { width: rect.width + 'px', transform: 'translateX(0)' },
        { width: dest + 'px', transform: 'translateX(' + -pad + 'px)' },
      ],
      timing,
    )
    const pair = [back, face]
    fold.current = pair
    Promise.all(pair.map((a) => a.finished))
      .then(() => {
        if (fold.current === pair) go('editor')
      })
      .catch(() => {})
    return false
  }
  const versionsMenu = () =>
    open('versions', {
      which,
      choose: (i) => {
        setPinned(i === 0 ? null : versions[i])
        setHit(0)
        setOld(false)
        go('compare')
      },
    })
  const tools = (
    <div className="editing-tools flex">
      <IB
        icon="Undo2"
        label="撤销"
        disabled={!undo.current.length || locked}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => step()}
      />
      <IB
        icon="Redo2"
        label="重做"
        disabled={!redo.current.length || locked}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => step(false)}
      />
      <div className="sep" />
      <IB
        icon="CaseSensitive"
        size={22}
        label="文字样式"
        onClick={() => open('typeStyle', { style, chooseStyle, size, setSize })}
      />
      <IB icon="Link2" label="插入链接" disabled={locked} onClick={() => open('link', { insert })} />
      <IB icon="Image" label="插入图片" disabled={locked} onClick={() => open('picture')} />
    </div>
  )
  const oldHeader = (
    <div className="sheethead">
      <Btn variant="plain" end="ChevronDown" size={15} onClick={versionsMenu}>
        {sideName}
      </Btn>
      <span className="mode-note">
        <Icon name="LockKeyhole" size={14} />
        只读
      </span>
      <div className="grow" />
      <time>{version?.when}</time>
    </div>
  )
  const focusText = full ? '退出专注' : '专注写作'
  return (
    <main
      className={
        'frame writing-frame ' +
        (paired ? 'paired' : 'solo') +
        (changedLayout ? ' changed-layout' : '') +
        (full ? ' is-focused' : '') +
        (oldMobile ? ' show-old' : '') +
        (style === '宋体' ? ' is-serif' : '') +
        (size === '大字' ? ' large-type' : size === '紧凑' ? ' small-type' : '') +
        (hit ? ' jumping' : '')
      }
      id="main"
    >
      <div className="headline writing-title">
        <IB
          icon="ArrowLeft"
          size={21}
          variant="mist back"
          label={full ? '退出专注' : '返回草稿箱'}
          onClick={leave}
        />
        {renaming ? (
          <input
            className="rename"
            value={d.title}
            autoFocus
            aria-label="编辑稿件标题"
            maxLength={96}
            placeholder="未命名草稿"
            onChange={(e) => update({ title: e.target.value })}
            onBlur={() => rename(false)}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' && !e.nativeEvent.isComposing) || e.key === 'Escape') rename(false)
            }}
          />
        ) : (
          <h1 className="clip">
            <button
              type="button"
              className={'draft-title clip' + (d.title.length > 10 ? ' extended' : '')}
              title={locked ? d.title : '修改稿件标题'}
              onClick={() => (locked ? open('pubDetail', d) : rename(true))}
            >
              {d.title || '未命名草稿'}
            </button>
          </h1>
        )}
        <div className="grow" />
        <div className="head-tools">
          {!full && (
            <Btn
              variant="mist"
              aria-label={'查看来源，已选 ' + d.refs.length + ' 条'}
              icon="BookOpenText"
              onClick={() => open('refs')}
            >
              <span className="edit-label">查看来源</span>
              <b className="mini-count">{d.refs.length}</b>
            </Btn>
          )}
          {!full && (
            <Btn variant="mist" icon="Scan" aria-label={focusText} onClick={() => go('focus')}>
              <span className="edit-label">{focusText}</span>
            </Btn>
          )}
          <Btn
            variant="lime"
            icon={locked ? 'Copy' : 'Save'}
            disabled={!d.text.trim()}
            onClick={() =>
              locked ? makeDraft({ ...inheritDraft(d), text: d.text, title: d.title + ' · 副本' }) : save()
            }
          >
            <span className="edit-label">{locked ? '另存为新稿' : '保存草稿'}</span>
            <span className="edit-mini">{locked ? '另存' : '保存'}</span>
          </Btn>
        </div>
      </div>
      {paired && (
        <div className="narrow-pair on-glass">
          <Tabs
            list={[sideName, '当前稿']}
            value={oldMobile ? sideName : '当前稿'}
            set={(x) => toggleSheet(x === sideName)}
            kind="ice"
          />
          <Btn variant="plain" icon="History" onClick={versionsMenu}>
            版本记录
          </Btn>
        </div>
      )}
      <div className="papers" data-jump={hit}>
        {paired && (
          <section className="draft-sheet frost old-sheet" aria-label={sideName + '只读'}>
            {oldHeader}
            <article className="ink-page" ref={left} onScroll={(e) => sync(e, host.current)}>
              <OldText
                pairs={res.pairs}
                show={show}
                sources={evidence}
                checkQuote={(str) => checkQuote(str, evidence)}
              />
            </article>
            <footer className="sheetfoot">
              <span>{words(before)} 字</span>
              <div className="grow" />
              <Btn
                variant="plain sm"
                className="recover"
                icon="RotateCcw"
                size={16}
                onClick={() => open('recover', { ...version, text: before })}
              >
                恢复为新稿
              </Btn>
            </footer>
          </section>
        )}
        <section className="draft-sheet paper working-sheet" aria-label="当前稿">
          <div className="sheethead">
            <h2>{paired ? '当前稿' : d.form || '手写草稿'}</h2>
            <span className={'mode-note' + (d.base !== undefined ? ' modified' : '')}>
              <Icon name={locked ? 'LockKeyhole' : 'PencilLine'} size={15} />
              {locked ? '已发布' : d.base !== undefined ? '未保存' : d.fresh ? '新稿' : '正在编辑'}
            </span>
            <div className="grow" />
            {tools}
          </div>
          {d.materials?.length > 0 && !full && (
            <button className="with-topic" onClick={() => open('refs')}>
              <Icon name="Paperclip" size={15} />
              随题带来 {d.materials.length} 份 · 已选引用 {d.refs.length} 条
              <Icon name="ChevronRight" size={15} />
            </button>
          )}
          {d.fresh && (d.intro || d.contextNote) && !d.text && (
            <div className="idea-info">
              <Icon name="Lightbulb" size={18} />
              <span>{d.contextNote ? '笔记 · ' + d.contextNote : d.intro}</span>
              <IB
                icon="X"
                label="收起选题提示"
                size={16}
                onClick={() => update({ intro: '', contextNote: '' })}
              />
            </div>
          )}
          <div
            className={'ink-page canvas' + (!d.text ? ' blank' : '')}
            role="textbox"
            aria-label="草稿正文"
            aria-multiline="true"
            contentEditable={!locked}
            ref={host}
            spellCheck={false}
            suppressContentEditableWarning
            onBeforeInput={() => {
              remember.current = cursorRange(host.current)
            }}
            onCompositionStart={() => {
              updating.current = true
            }}
            onCompositionEnd={() => {
              updating.current = false
              input()
            }}
            onInput={() => {
              if (!updating.current) input()
            }}
            onClick={(e) => {
              const t = e.target.closest('.citation')
              if (t && window.getSelection()?.isCollapsed) checkQuote(t.textContent, chosen)
            }}
            onKeyDown={(e) => {
              if (e.target.matches('.citation') && ['Enter', ' '].includes(e.key)) {
                e.preventDefault()
                checkQuote(e.target.textContent, chosen)
              } else key(e)
            }}
            onBlur={() => {
              remember.current = cursorRange(host.current)
            }}
            onPaste={(e) => {
              e.preventDefault()
              insert(e.clipboardData.getData('text/plain'))
            }}
            onDrop={(e) => e.preventDefault()}
            onScroll={(e) => sync(e, left.current)}
          />
          {d.issue && (
            <div role="alert" className="write-notice error">
              {d.issue}
            </div>
          )}
          {d.selected && !hasSelectedText(d) && (
            <div className="write-notice" role="status">
              {d.base !== undefined ? '修改中，' : '当前稿未选用，'}已选用{pickedName}
            </div>
          )}
          {d.attachment != null && (
            <div className="attached">
              <Photo id={d.attachment} />
              <span>已附配图</span>
              <IB icon="X" label="移除配图" onClick={() => update({ attachment: null })} />
            </div>
          )}
          <footer className="sheetfoot">
            <button
              type="button"
              className={'word-counter ' + (total > 280 && d.form === '短帖' ? 'warning' : '')}
              onClick={() => open('count', { total })}
            >
              {words(d.text)} 字
              {(!paired || total > 280) && d.form === '短帖' && (
                <span className="wide-weight"> · {total} / 280</span>
              )}
              {total >= 240 && d.form === '短帖' && (
                <span className="mobile near-limit">
                  {total > 280 ? '超出 ' + (total - 280) : '余 ' + (280 - total)}
                </span>
              )}
            </button>
            <div className="grow" />
            {!paired && !full && (
              <Btn
                variant="plain sm"
                className="requirements"
                icon="SlidersHorizontal"
                onClick={() => open('requirements')}
              >
                写作要求
              </Btn>
            )}
            <IB
              variant="plain sm"
              icon="Ellipsis"
              label="稿件操作"
              size={20}
              onClick={() => open('actions')}
            />
            {!locked && !full && (
              <Btn
                icon={paired ? 'Check' : 'WandSparkles'}
                variant="primary sm"
                disabled={!d.text.trim() && (paired || !d.title)}
                onClick={() => (paired ? open('adopt') : open('aiWrite'))}
              >
                {paired ? (hasSelectedText(d) ? '已选用' : '选用此稿') : 'AI 起草 3 版'}
              </Btn>
            )}
          </footer>
        </section>
      </div>
      {!full && (
        <div className="write-foot on-glass">
          {paired ? (
            <>
              <Toggle
                checked={show}
                onChange={(v) => {
                  setShow(v)
                  setHit(0)
                }}
              >
                显示改动
              </Toggle>
              <div className="sep" />
              <span className="sr" role="status" ref={heading} />
              <span className="num">
                {hit && show
                  ? hit + ' / ' + res.count + ' 处'
                  : res.count
                    ? '共 ' + res.count + ' 处'
                    : '没有改动'}
              </span>
              <IB
                icon="ChevronUp"
                size={17}
                label="上一个改动"
                aria-keyshortcuts="Alt+ArrowUp"
                title="上一个改动 · Alt + ↑"
                disabled={!res.count}
                onClick={() => jump(-1)}
              />
              <IB
                icon="ChevronDown"
                size={17}
                label="下一个改动"
                aria-keyshortcuts="Alt+ArrowDown"
                title="下一个改动 · Alt + ↓"
                disabled={!res.count}
                onClick={() => jump(1)}
              />
            </>
          ) : (
            <>
              <Btn variant="plain" icon="PenLine" onClick={() => makeDraft()}>
                新建草稿
              </Btn>
              <Btn variant="plain" icon="Inbox" to="drafts">
                草稿箱
              </Btn>
            </>
          )}
          <div className="grow" />
          <Btn className="versions-wide" variant="plain" icon="History" onClick={versionsMenu}>
            版本记录
          </Btn>
          {paired ? (
            <Btn variant="plain" icon="PanelLeftClose" to="editor" onClick={collapse}>
              <span>收起对照</span>
            </Btn>
          ) : !!before ? (
            <Btn variant="plain" icon="Columns2" to="compare">
              对照上一稿
            </Btn>
          ) : (
            <Btn variant="plain" icon="BookOpenText" onClick={() => open('refs')}>
              选用素材
            </Btn>
          )}
        </div>
      )}
      {full && (
        <div className="focus-foot on-glass">
          <Btn onClick={leave} variant="plain" icon="Minimize">
            退出专注 <kbd>Esc</kbd>
          </Btn>
        </div>
      )}
    </main>
  )
}

function References() {
  const { draft: d, docs, update, open, close, go, toast } = useDesk(),
    [q, query] = useState(''),
    [list, select] = useState(d.refs),
    [selected, pick] = useState('全部')
  const available = docs.filter(
    (x) =>
      x.state === '可引用' &&
      (selected === '全部' || x.layer === selected) &&
      (x.title + x.text + x.source).toLowerCase().includes(q.trim().toLowerCase()),
  )
  const chosen = docs.filter((x) => list.includes(x.id)),
    amount = chosen.reduce((n, x) => n + x.text.length + x.title.length, 0)
  const originals = d.cites || []
  const [accepted, acknowledge] = useState([])
  const changed = originals.filter(
    (old) => list.includes(old.id) && !accepted.includes(old.id) && needsReview(old, docs),
  )
  const blocked = changed.length > 0 || chosen.some((x) => x.state !== '可引用')
  const brought = captureSources(d.materials || [], docs)
  const missing = brought.filter((x) => x.state !== '可引用' && !list.includes(x.id))
  const ordered = available
    .slice()
    .sort((a, b) => Number((d.materials || []).includes(b.id)) - Number((d.materials || []).includes(a.id)))
  return (
    <Drawer
      wide
      title="本次引用"
      actions={
        <>
          <span className="small ref-status">
            {list.length} / 8 条 · {amount.toLocaleString()} / 12,000 字符
          </span>
          <span className="grow" />
          <Btn onClick={close}>取消</Btn>
          <Btn
            variant="primary"
            disabled={amount > 12000 || blocked}
            onClick={() => {
              update({ refs: list, cites: captureSources(list, docs) })
              close()
              toast('已更新引用，不会自动改动正文')
            }}
          >
            确认引用
          </Btn>
        </>
      }
    >
      <p className="sub">手写保存只记录引用版本。使用 AI 起草前，还可以预览将要发送的内容。</p>
      <div className="flex gapwrap">
        <Search value={q} set={query} placeholder="搜索原句、判断或来源" />
        <MenuSelect
          label="知识分类"
          value={selected}
          set={pick}
          list={['全部', '素材库', '认知库', '表达库', '复盘库']}
        />
        <Btn variant="plain sm" className="right" to="knowledge" end="ArrowUpRight">
          知识库
        </Btn>
      </div>
      {brought.length > 0 && (
        <Hint icon="Paperclip">
          随题带来 {brought.length} 份材料，已选 {list.length} 条引用。未勾选的材料仅供查看。
        </Hint>
      )}
      {changed.map((old) => {
        const next = docs.find((x) => x.id === old.id)
        return (
          <div key={old.id} className="source-conflict stack-sm">
            <b>引用需复核 · {old.title}</b>
            <p>
              原引用 · 第 {old.version} 版　{old.text}
            </p>
            <p>
              新版本 ·{' '}
              {next ? '第 ' + next.version + ' 版　' + next.text + '（' + next.state + '）' : '未找到来源'}
            </p>
            <div className="flex gapwrap">
              <Btn
                variant="primary sm"
                disabled={next?.state !== '可引用'}
                onClick={() => acknowledge([...accepted, old.id])}
              >
                采用新版
              </Btn>
              <Btn variant="sm" onClick={() => select(list.filter((id) => id !== old.id))}>
                移除引用
              </Btn>
            </div>
          </div>
        )
      })}
      {missing.map((x) => (
        <div className="data-link" key={x.id}>
          <div>
            <b>
              {x.title} · {x.state}
            </b>
            <p>{x.text}</p>
          </div>
          <Btn variant="sm" onClick={() => open('source', x)}>
            核对原句
          </Btn>
        </div>
      ))}
      <div className="ref-selection">
        {ordered.map((t) => (
          <div key={t.id} className="ref-option">
            <Check
              checked={list.includes(t.id) && !changed.some((c) => c.id === t.id)}
              disabled={changed.some((c) => c.id === t.id) || (!list.includes(t.id) && list.length >= 8)}
              onChange={(on) => select(on ? [...list, t.id] : list.filter((k) => k !== t.id))}
            >
              <span className="stack-sm">
                <strong>
                  {t.title}
                  {d.materials?.includes(t.id) && <Tag>随题素材</Tag>}
                </strong>
                <span>{t.text}</span>
                <small>
                  {t.source} · 第 {t.version} 版 · {t.time}
                  {t.state !== '可引用' ? ' · ' + t.state : ''}
                </small>
              </span>
            </Check>
            {t.photo != null && <Photo id={t.photo} />}
          </div>
        ))}
      </div>
      {!available.length && (
        <Empty title="没有可用的引用" desc="确认来源后再回到这里，或尝试其他关键词。" />
      )}
    </Drawer>
  )
}
function Requirements() {
  const { draft, options, patch, update, close, toast } = useDesk(),
    [fields, set] = useState({
      goal: draft.goal,
      form: draft.form,
      topicName: draft.title,
      purpose: draft.intro || '',
      sample: draft.note || '',
      limits: draft.limits || '',
      provider: options.provider,
      structure: draft.structure || '自动选择',
      length: draft.length || '中篇',
    })
  const select = (k, label, values) => (
    <Field label={label}>
      <MenuSelect value={fields[k]} list={values} label={label} set={(v) => set({ ...fields, [k]: v })} />
    </Field>
  )
  return (
    <Drawer
      title="写作要求"
      actions={
        <Btn
          variant="primary"
          onClick={() => {
            patch({ provider: fields.provider })
            update({
              goal: fields.goal,
              form: fields.form,
              intro: fields.purpose,
              note: fields.sample,
              limits: fields.limits,
              structure: fields.structure,
              length: fields.length,
            })
            close()
            toast('已保存本稿要求')
          }}
        >
          保存要求
        </Btn>
      }
    >
      <div className="half">
        {select('goal', '创作目标', ['收藏', '讨论', '咨询'])}
        {select('form', '作品形式', ['短帖', '串推', 'X 长文'])}
        {select('length', '长度', ['短篇', '中篇', '长篇'])}
        {select('structure', '结构', ['自动选择', '故事', '对比', '清单', '提问'])}
      </div>
      {[
        ['purpose', '切入角度与动机'],
        ['sample', '我的实测数据'],
        ['limits', '我的判断和限制'],
      ].map(([k, label]) => (
        <Field key={k} label={label}>
          <textarea rows={2} value={fields[k]} onChange={(e) => set({ ...fields, [k]: e.target.value })} />
        </Field>
      ))}
      {select('provider', '写作服务', ['Codex', 'SuperGrok'])}
    </Drawer>
  )
}
function Assist() {
  const { draft: d, docs, options, makeDraft, close, open } = useDesk(),
    [stage, show] = useState(false)
  const refs = d.cites || []
  const invalid = refs.some((x) => needsReview(x, docs))
  const excluded = captureSources(d.materials || [], docs).filter((x) => !d.refs.includes(x.id))
  const samples = [
    '客户问我，十分钟的活，怎么报了半天的价？',
    '我跟着一张表格走过三个窗口，才明白同一个名字为什么要写两次。',
  ].filter((t, i) => options['example' + i] !== false)
  const preview = [
    [
      '写作要求',
      [
        d.goal + ' · ' + d.form + ' · ' + (d.structure || '自动选择') + ' · ' + (d.length || '中篇'),
        d.intro && '角度　' + d.intro,
        d.note && '实测与笔记　' + d.note,
        d.limits && '判断和限制　' + d.limits,
      ].filter(Boolean),
    ],
    ['参考帖', d.explicitRef ? [d.explicitRef] : []],
    [
      '定位与文风',
      [
        options.profile,
        options.audience,
        options.voice || '开头留一个现场细节。短句。数字要能回到记录。',
        options.avoid && '禁用表达　' + options.avoid,
      ].filter(Boolean),
    ],
    ['文风样本', samples],
    [
      '不随请求发送',
      ['未勾选的知识、历史版本、跟进备注', ...excluded.map((x) => x.title + '（随题未选）')],
    ],
  ]
  const variants =
    d.topic === 'bread' || d.id === 'croissant'
      ? [
          copy,
          '明天得烤 80 只可颂。\n\n店主把 80 划掉，写了个 50。\n\n天气、销量都对。漏掉的是街对面学校的假期。',
          '我以为是天气预报错了。店主拿过我的预测表，指了指窗外。\n\n“明天，学校放假。”',
        ]
      : [d.text || d.title, d.intro || d.title, d.note || d.title].map(
          (x, i) => [x, '我一直在想，' + x.replace(/[。？]$/, '') + '？', '先从这句话说起。\n\n' + x][i],
        )
  return (
    <Drawer
      wide
      title={stage ? '三种开头' : '预览发送内容'}
      actions={
        stage ? (
          <Btn onClick={close}>返回手写稿</Btn>
        ) : (
          <>
            <Btn onClick={() => open('requirements')}>修改要求</Btn>
            <Btn variant="primary" disabled={invalid} onClick={() => show(true)}>
              预览三版示例
            </Btn>
          </>
        )
      }
    >
      {!stage ? (
        <>
          <Hint icon="ShieldCheck">
            正式使用会发送正文、写作要求、显式参考、已选知识和启用的文风样本，使用 {options.provider}{' '}
            的订阅额度。这里仅演示，不会连接服务。
          </Hint>
          <h3>{d.title || '未命名草稿'}</h3>
          <p className="pre">{d.text || d.title || '未填写正文'}</p>
          <div className="preview-details">
            {preview.map(([heading, rows], i) => (
              <details key={heading} open={i === 0 || i === 4}>
                <summary>
                  {heading} · {rows.length} 项
                </summary>
                {rows.length ? (
                  rows.map((x, j) => (
                    <p key={j} className="pre">
                      {x}
                    </p>
                  ))
                ) : (
                  <p>未选择</p>
                )}
              </details>
            ))}
          </div>
          <hr />
          <h3>已选知识 · {refs.length}</h3>
          {refs.map((x) => (
            <div key={x.id}>
              <b>
                {x.title} · 第 {x.version} 版
              </b>
              <p className="sub">{x.text}</p>
            </div>
          ))}
          {invalid && (
            <Hint tone="error">
              已选引用发生变化，请先核对原句。
              <button className="link" onClick={() => open('refs')}>
                查看来源
              </button>
            </Hint>
          )}
        </>
      ) : (
        <>
          <p className="sub">下面是本地编写的示例。选择后另存为新稿，保留原版对照。</p>
          {variants.map((x, i) => (
            <button
              className="data-link"
              key={i}
              onClick={() =>
                makeDraft(
                  {
                    ...inheritDraft(d),
                    derived: d.id,
                    title: d.title,
                    text: x,
                    refs: d.refs,
                    versions: d.text ? [{ text: d.text, when: '原稿' }] : [],
                    from: '示例改写',
                  },
                  d.text ? 'compare' : 'editor',
                )
              }
            >
              <div>
                <strong>{['从现场写起', '先报数字', '把问题留给读者'][i]}</strong>
                <p className="pre">{x}</p>
              </div>
              <Icon name="ArrowRight" />
            </button>
          ))}
        </>
      )}
    </Drawer>
  )
}
export function WritingDialog() {
  const {
    modal: { name, data: t },
    draft: d,
    options,
    open,
    close,
    update,
    makeDraft,
    save,
    toast,
    go,
  } = useDesk()
  const [clearReason, armClear] = useState(false)
  const [val, set] = useState(name === 'adopt' ? d.reason || '' : ''),
    [err, fail] = useState('')
  if (name === 'quoteCheck')
    return (
      <Drawer
        title="核对原句"
        small
        actions={
          <Btn variant="primary" onClick={() => open('refs')}>
            查看本次引用
          </Btn>
        }
      >
        <b>
          {t.title} · 第 {t.version} 版
        </b>
        <blockquote className="source-quote">{t.text}</blockquote>
        <p className="small">
          {t.source} · {t.time}
        </p>
        {t.detail && <p>{t.detail}</p>}
      </Drawer>
    )
  if (name === 'refs') return <References />
  if (name === 'requirements') return <Requirements />
  if (name === 'aiWrite') return <Assist />
  if (name === 'adopt')
    return (
      <Drawer
        title="选用当前稿"
        actions={
          <>
            <Btn onClick={close}>取消</Btn>
            <Btn
              variant="primary"
              onClick={() =>
                save({ selected: true, reason: val.trim() || (clearReason ? '' : d.reason || '') })
              }
            >
              选定此版并保存
            </Btn>
          </>
        }
      >
        <b>{d.title || '未命名草稿'}</b>
        <Field label="选用理由" help="只保留在创作记录中，之后可以修改。">
          <textarea
            data-first=""
            value={val}
            rows={4}
            placeholder="这一版的哪一句更像你？"
            onChange={(e) => set(e.target.value)}
            maxLength={500}
          />
        </Field>
        {d.reason && (
          <Btn
            variant="plain sm"
            onClick={() => {
              armClear(true)
              set('')
            }}
          >
            {clearReason && !val ? '确认后清除理由' : '清除已存理由'}
          </Btn>
        )}
        <Hint>选定版本不会安排或发布作品。</Hint>
      </Drawer>
    )
  if (name === 'recover')
    return (
      <Drawer
        title="从旧版继续"
        actions={
          <>
            <Btn onClick={close}>取消</Btn>
            <Btn
              variant="primary"
              onClick={() =>
                makeDraft(
                  {
                    ...inheritDraft(d),
                    ...inheritDraft(t),
                    derived: d.id,
                    sourceVersion: t.vid,
                    title: (d.title || '未命名草稿') + ' · 恢复稿',
                    text: t.text,
                    refs: t.refs || d.refs,
                    versions: [{ ...inheritDraft(d), text: d.text, when: '恢复前' }],
                  },
                  'compare',
                )
              }
            >
              另存为新稿
            </Btn>
          </>
        }
      >
        <p className="pre">{t.text}</p>
        <Hint>当前稿会留在草稿箱，恢复稿单独保存。</Hint>
      </Drawer>
    )
  if (name === 'versions')
    return (
      <Drawer title="版本记录">
        <p className="small">
          默认跟随上一稿。手选早期版本后固定比较对象，选回上一稿可恢复跟随。按 Alt 和上、下方向键切换改动。
        </p>
        {d.reason && <Hint icon="Check">选用理由 · {d.reason}</Hint>}
        {d.selected && d.vid === d.selectedVid && d.base !== undefined && !hasSelectedText(d) && (
          <div className="data-link">
            <span className="clip2">上次保存 · {d.selectedText}</span>
            <Tag tone="green">已选用</Tag>
          </div>
        )}
        <div className="spread">
          <h3>{d.title || '未命名草稿'}</h3>
          <Tag tone="green">{hasSelectedText(d) ? '当前稿 · 已选用' : '当前稿'}</Tag>
        </div>
        <p className="clip3">{d.text || '还没有正文'}</p>
        <hr />
        {d.versions.length ? (
          d.versions.map((v, i) => (
            <button key={i} className="data-link" onClick={() => t.choose(i)}>
              <div className="stack-sm">
                <span className="flex">
                  <b>
                    {i === 0
                      ? '上一稿'
                      : i === d.versions.length - 1
                        ? '初稿'
                        : '第 ' + (d.versions.length - i) + ' 稿'}
                  </b>
                  <time>{v.when}</time>
                  {v.vid && d.selectedVid === v.vid && (
                    <Tag tone="green" icon="Check">
                      已选用
                    </Tag>
                  )}
                </span>
                <p className="clip3">{v.text}</p>
                <b className="violet">
                  {i === t.which ? '正在对照' : i === 0 ? '跟随上一稿' : '固定此版对照'}
                </b>
              </div>
              <Icon name="Columns2" />
            </button>
          ))
        ) : d.base ? (
          <Btn onClick={() => t.choose(0)}>与上次保存对照</Btn>
        ) : (
          <Empty title="还没有上一稿" desc="保存后继续写，下一次修改就能对照。" icon="History" />
        )}
      </Drawer>
    )
  if (name === 'typeStyle')
    return (
      <Drawer
        title="文字样式"
        small
        actions={
          <Btn variant="primary" onClick={close}>
            完成
          </Btn>
        }
      >
        <b>正文字体</b>
        <Tabs
          list={['黑体', '宋体']}
          value={t.style}
          set={(v) => {
            t.chooseStyle(v)
            open('typeStyle', { ...t, style: v })
          }}
        />
        <b>阅读字号</b>
        <Tabs
          list={['紧凑', '标准', '大字']}
          value={t.size}
          set={(v) => {
            t.setSize(v)
            open('typeStyle', { ...t, size: v })
          }}
        />
        <p className="sub">只改变写作台的显示方式，复制时保留纯文本。</p>
      </Drawer>
    )
  if (name === 'link')
    return (
      <Drawer
        title="插入链接"
        small
        actions={
          <Btn
            variant="primary"
            onClick={() => {
              try {
                if (!['http:', 'https:'].includes(new URL(val).protocol)) throw Error()
                close()
                setTimeout(() => t.insert(' ' + val.trim() + ' '), 0)
              } catch {
                fail('请粘贴以 https:// 或 http:// 开头的完整链接。')
              }
            }}
          >
            插入正文
          </Btn>
        }
      >
        <Field label="来源网址" error={err}>
          <input
            type="url"
            data-first=""
            value={val}
            placeholder="https://"
            onChange={(e) => set(e.target.value)}
          />
        </Field>
      </Drawer>
    )
  if (name === 'picture')
    return (
      <Drawer title="从素材选择配图">
        <div className="half picture-grid">
          {['最后三只可颂', '有轨电车', '维修现场', '早市柑橘'].map((x, i) => (
            <button
              key={x}
              onClick={() => {
                update({ attachment: i })
                close()
                toast('已添加示例配图')
              }}
            >
              <Photo id={i} />
              {x}
            </button>
          ))}
        </div>
        <p className="small">原型使用生成的示例图片。正式编辑可在串推与配图中逐段整理。</p>
      </Drawer>
    )
  if (name === 'count')
    return (
      <Drawer title="篇幅与计数" small>
        <p>
          正文 {words(d.text)} 字
          {d.form === '短帖'
            ? '，按 X 标准短帖规则为 ' + t.total + ' / 280。'
            : ' · ' + d.form + '，不套用单条短帖上限。'}
        </p>
        <p className="sub">中文通常按 2 计，链接按 23 计。标题只用于工坊内找稿。</p>
        <Btn to="media" icon="Rows3" variant="primary">
          串推与配图
        </Btn>
      </Drawer>
    )
  if (name === 'actions')
    return (
      <Drawer title="稿件操作" small>
        <div className="profile-list grouped-actions">
          {[
            [
              '写作与引用',
              [
                [null, '写作要求', 'SlidersHorizontal', 'requirements'],
                [null, '本次引用', 'BookOpenText', 'refs'],
                [null, 'AI 起草 3 版', 'WandSparkles', 'aiWrite'],
                ['rewrite', '文本改写', 'PencilLine'],
              ],
            ],
            [
              '整理与检查',
              [
                ['media', '串推与配图', 'Images'],
                ['publication', '发前检查', 'ListChecks'],
                ['formats', '一稿多用', 'Layers'],
                ['card', '做文字卡片', 'Type'],
              ],
            ],
            [
              '发布与提醒',
              [
                [null, '设置发布提醒', 'CalendarClock', 'schedule'],
                [null, '手动发布与登记', 'Send', 'publishManual'],
              ],
            ],
          ].map(([group, items]) => (
            <section key={group}>
              <h3>{group}</h3>
              {items.map(([to, label, i, act]) => (
                <Btn
                  key={label}
                  icon={i}
                  end="ChevronRight"
                  disabled={!d.text.trim() && !['requirements', 'refs', 'aiWrite'].includes(act)}
                  to={to}
                  variant="plain"
                  onClick={act ? () => open(act, d) : undefined}
                >
                  {label}
                </Btn>
              ))}
            </section>
          ))}
        </div>
      </Drawer>
    )
  return null
}
