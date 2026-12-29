import { useImperativeHandle, useLayoutEffect, useRef, type Ref } from 'react'
import { Schema, Slice, type Node } from '@tiptap/pm/model'
import { EditorState, TextSelection } from '@tiptap/pm/state'
import { EditorView, Decoration, DecorationSet } from '@tiptap/pm/view'
import { baseKeymap, splitBlock } from '@tiptap/pm/commands'
import { keymap } from '@tiptap/pm/keymap'
import { closeHistory, history, undo, redo, undoDepth, redoDepth } from '@tiptap/pm/history'
import { t } from '../core'
import type { Comparison } from './comparison'

const schema = new Schema({
  nodes: {
    doc: { content: 'paragraph+' },
    paragraph: {
      content: 'text*',
      toDOM: () => ['p', 0],
      parseDOM: [{ tag: 'p', preserveWhitespace: 'full' }],
    },
    text: {},
  },
})
function documentOf(value: string) {
  return schema.node(
    'doc',
    null,
    value.split(/\r\n?|\n/).map((s) => schema.node('paragraph', null, s ? schema.text(s) : undefined)),
  )
}
function textOf(doc: Node) {
  return doc.textBetween(0, doc.content.size, '\n')
}
function marks(doc: Node, result: Comparison | undefined, show: boolean, active: number) {
  if (!result) return DecorationSet.empty
  const ranges: Decoration[] = []
  let pos = 0
  for (const row of result.lines) {
    if (row.right < 0) continue
    const node = doc.maybeChild(row.right)
    if (!node) break
    let from = pos + 1
    if (row.blankHit)
      ranges.push(
        Decoration.node(pos, pos + node.nodeSize, {
          'data-hit': String(row.blankHit),
          class: show ? 'added blank-change' : '',
        }),
      )
    for (const p of row.parts) {
      if (p.removed) continue
      const to = from + p.value.length
      if (p.hit && to > from && to <= pos + node.nodeSize - 1)
        ranges.push(
          Decoration.inline(from, to, {
            class: show ? 'added' + (p.hit === active ? ' current-change' : '') : '',
            'data-hit': String(p.hit),
          }),
        )
      from = to
    }
    pos += node.nodeSize
  }
  return DecorationSet.create(doc, ranges)
}

export type ManuscriptHandle = {
  undo: () => void
  redo: () => void
  focus: () => void
  insert: (text: string) => void
  composing: () => boolean
}
type Props = {
  ref: Ref<ManuscriptHandle>
  value: string
  change: (next: string) => void
  undoState: (state: number) => void
  placeholder: string
  result?: Comparison
  active: number
  show: boolean
  readOnly: boolean
}
export function Manuscript({
  ref,
  value,
  change,
  placeholder,
  undoState,
  result,
  active,
  show,
  readOnly,
}: Props) {
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<EditorView>(null)
  const state = useRef({ change, undoState, readOnly })
  state.current = { change, undoState, readOnly }
  useImperativeHandle(
    ref,
    () => ({
      undo: () => {
        const v = editor.current
        if (v && !state.current.readOnly) {
          undo(v.state, v.dispatch)
          v.focus()
        }
      },
      redo: () => {
        const v = editor.current
        if (v && !state.current.readOnly) {
          redo(v.state, v.dispatch)
          v.focus()
        }
      },
      focus: () => editor.current?.focus(),
      composing: () => !!editor.current?.composing,
      insert: (text) => {
        const v = editor.current
        if (!v || state.current.readOnly) return
        const tr = closeHistory(v.state.tr).insertText(text)
        v.dispatch(tr.scrollIntoView())
        v.focus()
      },
    }),
    [],
  )
  useLayoutEffect(() => {
    const view = new EditorView(host.current!, {
      state: EditorState.create({
        doc: documentOf(value),
        plugins: [
          history(),
          keymap({ 'Mod-z': undo, 'Mod-Shift-z': redo, 'Mod-y': redo, 'Shift-Enter': splitBlock }),
          keymap(baseKeymap),
        ],
      }),
      attributes: {
        role: 'textbox',
        'aria-label': t('正文'),
        'aria-multiline': 'true',
        spellcheck: 'false',
        autocapitalize: 'sentences',
      },
      clipboardTextParser(text) {
        return new Slice(documentOf(text).content, 1, 1)
      },
      clipboardTextSerializer(slice) {
        return slice.content.textBetween(0, slice.content.size, '\n')
      },
      handlePaste(view, event) {
        const data = event.clipboardData?.getData('text/plain')
        if (!data) return true
        view.dispatch(
          closeHistory(view.state.tr)
            .replaceSelection(new Slice(documentOf(data).content, 1, 1))
            .scrollIntoView(),
        )
        return true
      },
      handleDrop(view, event, _slice, moved) {
        if (moved) return false
        const text = event.dataTransfer?.getData('text/plain')
        if (!text) return true
        const point = view.posAtCoords({ left: event.clientX, top: event.clientY })
        if (!point) return true
        view.dispatch(
          view.state.tr.replaceRange(point.pos, point.pos, new Slice(documentOf(text).content, 1, 1)),
        )
        return true
      },
      dispatchTransaction(tr) {
        if (state.current.readOnly && tr.docChanged) return
        const next = view.state.apply(tr)
        view.updateState(next)
        if (tr.docChanged) {
          state.current.undoState(Number(!!undoDepth(next)) + 2 * Number(!!redoDepth(next)))
          state.current.change(textOf(next.doc))
        }
      },
    })
    editor.current = view
    return () => {
      view.destroy()
      editor.current = null
    }
  }, [])
  useLayoutEffect(() => {
    const v = editor.current!
    if (textOf(v.state.doc) !== value && !v.composing) {
      const doc = documentOf(value)
      const tr = closeHistory(v.state.tr).replaceWith(0, v.state.doc.content.size, doc.content)
      tr.setSelection(TextSelection.atEnd(tr.doc))
      const next = v.state.apply(tr)
      v.updateState(next)
      undoState(Number(!!undoDepth(next)) + 2 * Number(!!redoDepth(next)))
    }
    const decorations = marks(v.state.doc, result, show, active)
    v.setProps({ decorations: () => decorations, editable: () => !readOnly })
  }, [value, result, show, active, readOnly, undoState])
  return <div ref={host} className={'ink-text' + (!value ? ' blank' : '')} data-placeholder={placeholder} />
}
