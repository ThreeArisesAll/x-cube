import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import type { Post, Person } from './types.ts'

const maxChunk = 6_000_000
const maxExpanded = 384_000_000
export const maxZipBytes = 150_000_000
function validPath(name: string) {
  return /^workshop\/(?:posts|people)-\d{6}\.json$/.test(name)
}
export function archiveData(posts: Iterable<Post>, people: Iterable<Person>) {
  const files: Record<string, Uint8Array> = {}
  let size = 0
  function sequence(kind: 'posts' | 'people', items: Iterable<Post | Person>) {
    let index = 0,
      bytes = 0
    let block: string[] = []
    function flush() {
      if (!block.length) return
      const name = 'workshop/' + kind + '-' + String(++index).padStart(6, '0') + '.json'
      const data = strToU8('{"' + kind + '":[' + block.join(',') + ']}')
      size += data.byteLength
      if (size > maxExpanded) throw Error('内容超过单包容量，请选择较短的导出窗口。')
      files[name] = data
      bytes = 0
      block = []
    }
    for (const row of items) {
      const text = JSON.stringify(row, (k, v) => (k === 'baseline' || k === 'analysis' ? undefined : v))
      const n = strToU8(text).byteLength + 1
      if (n > maxChunk - 32) throw Error('单条记录过大。')
      if (block.length >= 4000 || bytes + n > maxChunk - 32) flush()
      block.push(text)
      bytes += n
    }
    flush()
  }
  sequence('posts', posts)
  sequence('people', people)
  if (!Object.keys(files).length) throw Error('当前时段没有可导出的记录。')
  return zipSync(files, { level: 2 })
}
export function readArchive(bytes: Uint8Array) {
  if (bytes.byteLength > maxZipBytes) throw Error('分卷 ZIP 不能超过 150 MB。')
  let total = 0
  const names = new Set<string>()
  const files = unzipSync(bytes, {
    filter: (entry) => {
      if (!validPath(entry.name) || names.has(entry.name) || names.size >= 500)
        throw Error('请选择由本工作台导出的分卷 ZIP 文件。')
      names.add(entry.name)
      total += entry.originalSize
      if (entry.originalSize > maxChunk || total > maxExpanded) throw Error('分卷解压后超出容量。')
      return true
    },
  })
  if (!names.size) throw Error('分卷中没有可用文件。')
  return [...names]
    .sort()
    .reverse()
    .map((name) => {
      const text = strFromU8(files[name])
      const data = JSON.parse(text)
      const kind = name.includes('/posts-') ? 'posts' : 'people'
      if (
        !data ||
        Object.keys(data).length !== 1 ||
        !Array.isArray(data[kind]) ||
        !data[kind].length ||
        data[kind].length > 4000
      )
        throw Error('无效分卷 ' + name)
      return { name, content: text }
    })
}
