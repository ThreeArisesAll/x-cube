export const editorNames = {
  studio: '起草',
  'article-review': '长文体检',
  'article-layout': '文章转图',
  textcard: '文字卡片',
  edition: '一稿多用',
  rewriter: '文本改写',
  playbook: '热门写法',
  clip: '蜡笔流程图',
}
export function editorKey(key: string, owner: string) {
  const [kind, id] = key.split('.', 2)
  return Object.hasOwn(editorNames, kind) && id === owner
}
export type EditorEntry = { key: string; raw: string; version: number }
export type EditorChange = { key: string; raw: string; version: number | 'browser' }
export type Recovery = {
  id: string
  key: string
  raw: string
  saved: number
  reason: 'import' | 'conflict' | 'invalid' | 'restore'
}
export type EditorResult = { entry?: EditorEntry; copy?: Recovery }
