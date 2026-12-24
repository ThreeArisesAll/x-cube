#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { params as requestParams } from '../shared/toolParams.ts'
import { tools as baseTools, studioTools, isPostTool } from '../shared/interface.ts'
const tools = [...baseTools, ...studioTools]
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
  console.error('请在本机「设置 → MCP / CLI」中生成密钥，通过环境变量 XWM_KEY 提供。')
  process.exit(1)
}
let [name, , path] = tool
const post = isPostTool(name)
function parseCommand() {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: Object.fromEntries(
      [
        ...Object.keys(requestParams.shape),
        'json',
        'title',
        'url',
        'kind',
        'topic',
        'goal',
        'ideaId',
        'source',
        'A',
        'B',
        'metric',
        'minimum',
        'target',
        'factors',
        'provider',
        'requestId',
        'trial',
        'arm',
      ].map((k) => [k, { type: 'string' }]),
    ),
  })
  const params = values as Record<string, string>
  if (path.startsWith('/studio/') && params.json) {
    const parsed = JSON.parse(params.json)
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      Array.isArray(parsed) ||
      Object.keys(params).length > 1 ||
      positionals.length
    )
      throw Error('请使用一个 JSON 对象')
    return parsed
  }
  const binding = path.match(/\{(\w+)\}/)?.[1]
  const input =
    binding ??
    (cmd === 'search'
      ? 'q'
      : ['compare', 'originality', 'review'].includes(cmd)
        ? 'id'
        : post && cmd !== 'experiment'
          ? 'text'
          : undefined)
  if (positionals.length) {
    if (!input || params[input]) throw Error('请只提供一个输入。')
    params[input] = positionals.join(' ')
  }
  if (input && !params[input]?.trim()) throw Error('缺少参数 ' + input)
  if (binding) {
    const id = params[binding]
    if (binding === 'id' ? !/^\d{5,23}$/.test(id) : !/^@?\w{1,15}$/.test(id))
      throw Error('请提供有效的帖子编号或账号名。')
    path = path.replace('{' + binding + '}', encodeURIComponent(id.replace(/^@/, ''))) as typeof path
    delete params[binding]
  }
  return params
}
let params: Record<string, string>
try {
  params = parseCommand()
} catch (error) {
  console.error(error instanceof Error ? error.message : '请检查参数。')
  process.exit(1)
}
const port = Number(process.env.PORT || 4173)
const response = await fetch(
  'http://127.0.0.1:' + port + '/api/v1' + path + (post ? '' : '?' + new URLSearchParams(params)),
  {
    method: post ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: post
      ? JSON.stringify(params, (k, v) => (['minimum', 'target'].includes(k) ? Number(v) : v))
      : undefined,
  },
)
console.log(JSON.stringify(await response.json(), null, 2))
if (!response.ok) process.exitCode = 1
