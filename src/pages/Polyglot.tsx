import { t } from '../core'
import { A, useTitle } from '../core'
import { Box, Tag, Fold, Next } from '../components/ui'
import { Languages, Download, Globe, PenLine, Eye } from 'lucide-react'
import { languages } from '../tools/catalog'
import { ToolFooter, ToolIcon } from '../tools/Tools'
import { catalog } from '../tools/catalog'
export default function Polyglot() {
  useTitle('X Polyglot')
  return (
    <div className="stack-lg">
      <div className="line">
        <ToolIcon item={catalog[11]} />
        <b>X Polyglot</b>
        <Tag tone="pink">{t('火爆')}</Tag>
      </div>
      <div className="cols-2">
        <div className="stack-lg" style={{ paddingBlock: '30px' }}>
          <span className="muted">{t('Chrome 与 Firefox · 本地版 v1.0.0')}</span>
          <h1 style={{ fontSize: 'clamp(30px,3vw,50px)', lineHeight: 1.25 }}>
            {t('英文号不离 X，中文号一键改写去 AI 味')}
          </h1>
          <p className="base muted">
            {t(
              '只给公开时间线的帖子正文加双语入口。写作时可以按需翻译、改写、去掉套话，确认后再复制或填回输入框。',
            )}
          </p>
          <div className="actions">
            <a download className="btn primary big" href="/downloads/polyglot-chrome.zip">
              <Download />
              {t('下载 Chrome 版')}
            </a>
            <a download className="btn big" href="/downloads/polyglot-firefox.zip">
              <Download />
              {t('下载 Firefox 版')}
            </a>
          </div>
          <div className="actions">
            <Next to="/mcp#connect">{t('生成本机密钥')}</Next>
            <Next to="/tools/rewrite-text">{t('试用网页改写')}</Next>
          </div>
        </div>
        <div
          style={{
            padding: 'clamp(16px,4vw,46px)',
            background: 'linear-gradient(145deg,var(--soft),var(--aqua))',
            borderRadius: 16,
          }}
        >
          <Box title={t('x.com 双语阅读示例')} icon={Globe}>
            <div className="stack">
              <strong>
                Anna　<span className="muted">@studio</span>
              </strong>
              <p className="base">I made a little website for my reading notes.</p>
              <div className="inset">
                <b className="small accent">{t('双语翻译')}</b>
                <p>{t('我给自己的读书笔记做了个小网站。')}</p>
              </div>
              <hr />
              <div className="actions">
                <Tag>{t('翻译')}</Tag>
                <Tag>{t('改写')}</Tag>
                <Tag>{t('去 AI 味')}</Tag>
              </div>
              <p className="muted small">{t('把关心的段落处理好，发不发由你决定。')}</p>
            </div>
          </Box>
        </div>
      </div>
      <div className="cols-3">
        {(
          [
            [Eye, '只看正文', '按需翻译时间线、回复与公开文章正文，跳过菜单和侧栏。'],
            [PenLine, '手动回填', '先预览，再点击回填或复制。扩展不会点击发送。'],
            [Languages, '20 种语言', languages.join(' · ')],
          ] as const
        ).map(([I, title, s]) => (
          <Box key={title} title={title} icon={I}>
            {s}
          </Box>
        ))}
      </div>
      <Box title={t('安装和连接')} icon={Download}>
        <ol className="stack-sm">
          <li>
            {t('保持本机服务地址为')} <code>http://127.0.0.1:4173</code>
            {t('。下载对应的 ZIP 并解压。')}
          </li>
          <li>
            {t('Chrome 打开')} <code>chrome://extensions</code>
            {t('，在开发者模式选择「加载已解压的扩展程序」，选解压目录。Firefox 可从')}{' '}
            <code>about:debugging</code> {t('临时载入目录里的 manifest.json。')}
          </li>
          <li>
            {t('在')}{' '}
            <A to="/mcp#connect" className="link">
              MCP / CLI
            </A>{' '}
            {t('生成一个本地密钥，填入扩展弹窗，选择目标语言后检查连接。')}
          </li>
          <li>{t('刷新 X 网页，按正文下的翻译入口使用。每次最多 5,000 字。确认前请核对链接与数字。')}</li>
        </ol>
      </Box>
      <Fold title={t('数据处理与权限')}>
        {t(
          '只有点击功能后才会把选中的正文送给本机服务与 SuperGrok 订阅助手。密钥在本机扩展存储中。没有第三方 API、网站登录令牌和自动发布功能。X 页面结构变化可能影响按钮定位，扩展暂未提交到应用商店。',
        )}
      </Fold>
      <ToolFooter />
    </div>
  )
}
