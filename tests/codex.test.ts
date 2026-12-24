import { test } from 'node:test'
import assert from 'node:assert/strict'
import { codexEnv, responseText } from '../server/codex.ts'
import { aiRequest, writingPrompt } from '../server/grok.ts'
import { params } from '../shared/toolParams.ts'
test('写作服务可选 Codex，未知订阅不降级，提示词不夹带连接配置', () => {
  const req = aiRequest.parse({ op: 'translate', provider: 'codex', text: 'Test', language: '简体中文' })
  assert.equal(req.provider, 'codex')
  assert.equal(params.parse({ provider: 'codex' }).provider, 'codex')
  assert.throws(() => aiRequest.parse({ ...req, provider: 'unknown' }))
  assert.throws(() => params.parse({ provider: 'unknown' }))
  assert(!writingPrompt(req).includes('provider'))
})
test('Codex 只继承必要环境，不传入 API Key、发布配置和个人工作区设置', () => {
  const env = codexEnv({
    HOME: '/home/test',
    PATH: '/bin',
    OPENAI_API_KEY: 'secret',
    OPENAI_BASE_URL: 'other',
    WORKSHOP_X_TOKEN: 'token',
    CODEX_API_KEY: 'secret',
    WORKSHOP_DATA: 'data',
    XWM_KEY: 'local',
    NODE_OPTIONS: 'foo',
    SMTP_URL: 'mail',
  })
  assert.deepEqual(env, { HOME: '/home/test', PATH: '/bin' })
})
test('Codex 要求完整文本回执，拒绝工具动作、未完成和错误输出', () => {
  const stream = (items: unknown[]) => items.map((e) => JSON.stringify(e)).join('\n')
  const start = { type: 'turn.started' },
    end = { type: 'turn.completed' },
    text = { type: 'item.completed', item: { type: 'agent_message', text: ' 测试结果。 ' } }
  assert.equal(responseText(stream([{ type: 'thread.started' }, start, text, end])), '测试结果。')
  assert.equal(
    responseText(
      stream([
        { type: 'item.completed', item: { type: 'error', message: 'code-mode host is disabled' } },
        start,
        text,
        end,
      ]),
    ),
    '测试结果。',
  )
  for (const items of [
    [start, end],
    [start, text],
    [start, text, { type: 'turn.failed' }],
    [start, { type: 'item.started', item: { type: 'command_execution' } }, text, end],
    [start, { type: 'item.completed', item: { type: 'mcp_tool_call' } }, text, end],
  ])
    assert.throws(() => responseText(stream(items)))
  assert.throws(() => responseText('bogus'))
})
