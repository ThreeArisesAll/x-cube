#!/usr/bin/env node
import { tools, isPostTool } from '../shared/interface.ts'
const [cmd, ...args] = process.argv.slice(2)
const tool = tools.find(([, cli]) => cli === cmd)
if (!tool) {
  console.log(
    'xwm <命令> [参数] [--limit 10] [--window 24h]\n' +
      tools.map(([, c, p, d]) => '  ' + c.padEnd(14) + ' ' + p.padEnd(28) + ' ' + d).join('\n'),
  )
  process.exit(cmd && cmd !== '--help' ? 1 : 0)
}
const token = process.env.XWM_KEY
if (!token) {
  console.error('请在本机 MCP / CLI 页面生成密钥，通过环境变量 XWM_KEY 提供。')
  process.exit(1)
}
let [name, , path] = tool
const post = isPostTool(name)
const params: Record<string, string> = {}
for (let i = 0; i < args.length; i++) {
  const value = args[i]
  if (value.startsWith('--')) params[value.slice(2)] = args[++i] ?? ''
  else if (path.includes('{'))
    path = path.replace(/\{\w+\}/, encodeURIComponent(value.replace(/^@/, ''))) as typeof path
  else params[cmd === 'search' ? 'q' : 'text'] = value
}
const port = Number(process.env.PORT || 4173)
const response = await fetch(
  'http://127.0.0.1:' + port + '/api/v1' + path + (post ? '' : '?' + new URLSearchParams(params)),
  {
    method: post ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: post ? JSON.stringify(params) : undefined,
  },
)
console.log(JSON.stringify(await response.json(), null, 2))
if (!response.ok) process.exitCode = 1
