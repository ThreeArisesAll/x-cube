import { useState } from 'react'
import { appName, t, useApp, clock, dateKey, fmt, md, relative } from '../core'
import { Input, Select, Button, Segments, Tag, Box, CopyButton, Modal, Fold, Next } from '../components/ui'
import { Terminal, Key, FileSearch, Trash, PlugZap, Database, Bookmark } from 'lucide-react'
import { tools, isPostTool, studioTools, keyRights, writesStudio } from '../../shared/interface'
import { useSamples } from '../useSamples'

import { MiniPost } from '../components/Post'
import { Report } from '../components/AI'
import { Measures } from '../pages/Details'
const choices: Record<string, string> = { morning: '早上选题', examples: '找同类写法', week: '每周复盘' }
function Brief() {
  const { w, act } = useApp(),
    [choice, choose] = useState(w.prefs.template || 'morning'),
    [query, set] = useState('AI 工具'),
    [shown, show] = useState(false)
  const result = useSamples(
    !shown
      ? undefined
      : choice === 'examples'
        ? { kind: choice, query }
        : { kind: choice === 'week' ? 'week' : 'morning' },
  )
  const samples = result?.data,
    examples = samples?.items || []
  const question =
    choice === 'week'
      ? '查 @' + w.me.handle + ' 最近 7 天的发布与互动，总结值得继续的三种做法，指出样本不足之处。'
      : choice === 'examples'
        ? '用 search_posts 搜索「' +
          query +
          '」，对照同类帖子的结构、开头与收藏反馈，给出三条有证据的写法。'
        : '看过去 24 小时中文热帖，按话题分组，提炼 3 个可以加入自己实测的选题。'
  const prompt =
    `使用本机 ${appName} MCP。` + question + '列明数据截止时间，每个例子带原帖 URL，禁止代发或操作账号。'
  return (
    <Box title={t('数据简报')} icon={FileSearch} id="brief">
      <div className="stack">
        <Segments
          value={choice}
          items={choices}
          onChange={(v) => {
            choose(v)
            show(false)
          }}
        />
        {choice === 'examples' && (
          <label className="field">
            {t('关键词')}
            <Input
              value={query}
              maxLength={120}
              onChange={(e) => {
                set(e.target.value)
                show(false)
              }}
            />
          </label>
        )}
        {!shown && (
          <div className="inset stack-xs">
            <Tag>{t('任务预览')}</Tag>
            <p>{question}</p>
            <small className="muted">
              {t('读取本机已收录的数据。点击 AI 分析才会调用写作台所选的订阅服务。')}
            </small>
          </div>
        )}
        <div className="actions">
          <Button tone="primary" onClick={() => show(true)}>
            {t('查看数据简报')}
          </Button>
          <Button onClick={() => act('prefs', { template: choice }, '已记住此模板')}>
            <Bookmark />
            {t('记住此模板')}
          </Button>
          <CopyButton label={t('复制 AI 任务')} value={prompt} />
          <a href="#connect" className="link">
            {t('接入 AI 或命令行 ↓')}
          </a>
        </div>
        {shown && !samples && (
          <p className={result?.error ? 'bad' : 'muted'}>{result?.error || t('加载中…')}</p>
        )}
        {samples && (
          <>
            <Measures
              items={[
                ['相关帖子', samples.total],
                ['作者', samples.authors],
                ['浏览', fmt(samples.views)],
                ['收藏', fmt(samples.bookmarks)],
              ]}
            />
            <div className="actions">
              {samples.trends.map((row) => (
                <Tag key={row.id}>
                  {row.name} · {row.count}
                </Tag>
              ))}
            </div>
            {examples.length ? (
              <>
                <div className="cols-2">
                  {examples.map((p) => (
                    <div className="inset" key={p.id}>
                      <MiniPost p={p} detail={false} />
                    </div>
                  ))}
                </div>
                <Report
                  op="brief"
                  text={
                    prompt +
                    '\n' +
                    examples
                      .map((p) =>
                        [p.url, p.text.slice(0, 180), p.views + ' 浏览', p.bookmarks + ' 收藏'].join(' '),
                      )
                      .join('\n')
                  }
                  label={t('用 AI 分析这份简报')}
                />
              </>
            ) : (
              <p className="muted">{t('没有找到符合条件的样本。')}</p>
            )}
          </>
        )}
      </div>
    </Box>
  )
}
export function McpSettings() {
  const { w, act } = useApp(),
    [name, set] = useState(''),
    [right, scope] = useState('standard'),
    [secret, show] = useState(''),
    [method, select] = useState('claude'),
    [revoke, choose] = useState('')
  const origin = w.origin,
    count = w.visits.filter((v) => dateKey(v.at) === dateKey()).length
  const endpoint = origin + '/api/mcp'
  const commands: Record<string, string> = {
    claude:
      'claude mcp add --transport http xworkmind ' +
      endpoint +
      ' --header "Authorization: Bearer $XWM_KEY"',
    cursor: JSON.stringify(
      { mcpServers: { xworkmind: { url: endpoint, headers: { Authorization: 'Bearer xw_local_…' } } } },
      null,
      2,
    ),
    codex: '[mcp_servers.xworkmind]\nurl = "' + endpoint + '"\nbearer_token_env_var = "XWM_KEY"',
    cli:
      'npm run xwm -- whoami\nnpm run xwm -- champions --board growth --period week --limit 4\nnpm run xwm -- posts --window 24h --sort bookmarks --limit 10\nnpm run xwm -- posts --scope indexed --window 24h --limit 20\nnpm run xwm -- account ' +
      w.me.handle +
      '\nnpm run xwm -- search "AI 工具"',
    rest: 'curl -H "Authorization: Bearer $XWM_KEY" "' + origin + '/api/v1/posts?window=24h&limit=10"',
  }
  return (
    <>
      <div className="stack-lg">
        <Brief />
        <Box title={t('我的状态')} icon={Database} extra={<Tag tone="good">{t('本地服务')}</Tag>}>
          <div className="stack">
            <Measures
              items={[
                ['收录帖子', w.collectionView!.posts],
                ['跟踪账号', w.collectionView!.authors],
                ['今天调用', count],
                ['数据截至', md(w.dataAt) + ' ' + clock(w.dataAt)],
              ]}
            />
            <h3>{t('最近的调用')}</h3>
            {w.visits.length ? (
              <div className="table-scroll" tabIndex={0}>
                <table>
                  <tbody>
                    {w.visits.slice(0, 8).map((v, i) => (
                      <tr key={i}>
                        <td>
                          {dateKey(v.at)} {clock(v.at)}
                        </td>
                        <td>
                          <code>{v.tool}</code>
                        </td>
                        <td>{relative(v.at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="muted">{t('还没有调用记录。')}</p>
            )}
          </div>
        </Box>
        <Box id="connect" title={t('密钥管理与接入')} icon={PlugZap}>
          <div className="stack">
            <ol className="stack-xs">
              <li>{t('生成一个本地 API Key，只显示一次。请妥善保存。')}</li>
              <li>{t('按所用客户端配置 MCP、命令行或 REST。')}</li>
              <li>
                {t('调用')} <code>whoami</code> {t('核对账号。所有连接仅限此电脑。')}
              </li>
            </ol>
            <div className="inset small">
              {t(
                '默认只可查公开数据和使用订阅辅助。私有读取可以查看本人草稿、档案、评论与复盘。创作写入还允许保存素材、草稿和实验。仅授予可信客户端，任何密钥都不能发布或授权排期。',
              )}
            </div>
            <form
              className="actions"
              onSubmit={async (e) => {
                e.preventDefault()
                const key = await act<string>('key', { name: name.trim(), right })
                if (key) {
                  scope('standard')
                  show(key)
                  set('')
                }
              }}
            >
              <Input
                className="grow"
                style={{ maxWidth: 420, flexBasis: 260 }}
                value={name}
                onChange={(e) => set(e.target.value)}
                placeholder={t('Key 的名字（选填，比如 Claude Code）')}
                maxLength={60}
              />
              <Select
                className="fit"
                aria-label={t('密钥权限')}
                value={right}
                onChange={(e) => scope(e.target.value)}
              >
                {Object.entries(keyRights).map(([v, label]) => (
                  <option key={v} value={v}>
                    {t(label)}
                  </option>
                ))}
              </Select>
              <Button type="submit" tone="primary">
                <Key />
                {t('生成 API Key')}
              </Button>
            </form>
            <h3>{t('我的 API Key')}</h3>
            {w.keys.length ? (
              w.keys.map((k) => (
                <div className="between list-row" key={k.id}>
                  <span>
                    <b>{k.name}</b> <Tag>{t(keyRights[k.right || 'standard'])}</Tag>　
                    <code>{k.prefix}…</code>
                  </span>
                  <span className="muted small">
                    {k.last ? '最近调用 ' + relative(k.last) : t('从未使用')}
                  </span>
                  <Button tone="danger" size="sm" onClick={() => choose(k.id)}>
                    <Trash />
                    {t('撤销')}
                  </Button>
                </div>
              ))
            ) : (
              <p className="muted">{t('还没有 Key。')}</p>
            )}
            <Segments
              value={method}
              onChange={select}
              items={{
                claude: 'Claude Code',
                cursor: 'Cursor',
                codex: 'Codex',
                cli: '命令行',
                rest: 'REST API',
              }}
            />
            <div className="between">
              <p className="muted">
                {method === 'cursor'
                  ? t('替换示例中的 xw_local_…，不要把含密钥的配置提交到仓库。')
                  : t('先在客户端环境中设置 XWM_KEY。命令行从项目目录运行。')}
              </p>
              <CopyButton value={commands[method]} />
            </div>
            <pre>{commands[method]}</pre>
          </div>
        </Box>
        <Box
          title={t('工具清单')}
          sub={t('命令行、MCP、REST 共用查询逻辑，返回内容覆盖本地已收录的样本。')}
          icon={Terminal}
          flat
        >
          <div className="table-scroll" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th>{t('工具')}</th>
                  <th>{t('能查什么')}</th>
                  <th>{t('命令行')}</th>
                  <th>REST</th>
                </tr>
              </thead>
              <tbody>
                {[...tools, ...studioTools].map(([name, command, path, desc]) => (
                  <tr key={name}>
                    <td>
                      <code>{name}</code>
                    </td>
                    <td>
                      {path.startsWith('/studio/') && (
                        <Tag>{writesStudio(name) ? '创作写入' : '私有读取'}</Tag>
                      )}{' '}
                      {t(desc)}
                    </td>
                    <td>
                      <code>xwm {command}</code>
                    </td>
                    <td>
                      <code>
                        {isPostTool(name) ? 'POST' : 'GET'} /api/v1{path}
                      </code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Box>
        <Fold title={t('常见问题')}>
          <div className="stack">
            <h3>{t('数据从哪里来？')}</h3>
            <p>
              {t(
                '查询本机导入的快照与只读 X 搜索结果。单次最多 100 条，每个账号每分钟 30 次。事件监测只在工作区界面可见。',
              )}
            </p>
            <h3>{t('Key 泄露了怎么办？')}</h3>
            <p>{t('在上方撤销旧密钥，重新生成并更换客户端配置。服务只保存密钥摘要。')}</p>
            <Next to="/settings#data">{t('更新公开数据')}</Next>
          </div>
        </Fold>
      </div>
      {secret && (
        <Modal title={t('保存你的本地 API Key')} close={() => show('')}>
          <div className="stack">
            <p>{t('仅在此处显示一次，关闭后将无法查看。')}</p>
            <pre>{secret}</pre>
            <div className="actions end">
              <CopyButton value={secret} label={t('复制密钥')} />
              <Button tone="primary" onClick={() => show('')}>
                {t('已保存')}
              </Button>
            </div>
          </div>
        </Modal>
      )}
      {revoke && (
        <Modal title={t('撤销密钥？')} close={() => choose('')}>
          <p>{t('使用此密钥的客户端将立即失去访问权。')}</p>
          <div className="actions end">
            <Button onClick={() => choose('')}>{t('取消')}</Button>
            <Button
              tone="danger"
              onClick={async () => {
                await act('revoke', { id: revoke }, '已撤销密钥')
                choose('')
              }}
            >
              {t('确认撤销')}
            </Button>
          </div>
        </Modal>
      )}
    </>
  )
}
