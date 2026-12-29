import { rolldown } from 'rolldown'
import { fileURLToPath } from 'node:url'
import { readFile, writeFile, readdir } from 'node:fs/promises'
import { resolve } from 'node:path'
const dir = fileURLToPath(new URL('.', import.meta.url))
const target = resolve(dir, '../assets')
const literals = (
  await Promise.all(
    (await readdir(dir))
      .filter((f) => f.endsWith('.jsx') || f === 'data.js')
      .map((f) => readFile(resolve(dir, f), 'utf8')),
  )
).join('\n')
const icons = await import('lucide-react')
const names = [
  ...new Set(
    [...literals.matchAll(/['"]([A-Z][A-Za-z0-9]+)['"]/g)].map((m) => m[1]).filter((k) => icons[k]),
  ),
]
  .sort()
  .join(',')
await writeFile(
  resolve(dir, 'icons.js'),
  'import {' + names + "} from 'lucide-react'\nexport const icons={" + names + '}\n',
)
const build = await rolldown({
  input: resolve(dir, 'main.jsx'),
  platform: 'browser',
  onLog(level, log, next) {
    if (log.code !== 'MODULE_LEVEL_DIRECTIVE') next(level, log)
  },
  transform: { define: { 'process.env.NODE_ENV': '"production"' }, jsx: { runtime: 'automatic' } },
  treeshake: true,
})
await build.write({ file: resolve(target, 'studio.js'), format: 'iife', comments: false, minify: true })
await build.close()
const parts = (await readdir(dir)).filter((f) => f.endsWith('.css')).sort()
await writeFile(
  resolve(target, 'studio.css'),
  (await Promise.all(parts.map((p) => readFile(resolve(dir, p), 'utf8')))).join('\n'),
)
console.log('已生成独立设计稿', parts.length, '份样式')
