import { A, t } from '../core'
import { Box, Fold, Header } from '../components/ui'
import { Download } from 'lucide-react'

export default function Polyglot() {
  return (
    <>
      <Header title="X 双语阅读" />
      <div className="stack-lg">
        <Box
          title="浏览器扩展"
          icon={Download}
          extra={<span className="muted small">X Polyglot 1.2.0</span>}
        >
          <div className="stack">
            <p>{t('翻译和改写 X 帖子，收藏网页、选中文字、图片或串推。')}</p>
            <div className="actions">
              <a download className="btn primary" href="/downloads/polyglot-chrome.zip">
                <Download />
                {t('下载 Chrome 版')}
              </a>
              <a download className="btn" href="/downloads/polyglot-firefox.zip">
                <Download />
                {t('下载 Firefox 版')}
              </a>
            </div>
          </div>
        </Box>
        <Box title={t('安装和连接')}>
          <ol className="stack-sm">
            <li>
              {t('解压后，在 Chrome 的')} <code>chrome://extensions</code>{' '}
              {t('开启开发者模式，加载解压目录。Firefox 在')} <code>about:debugging</code>{' '}
              {t('临时载入目录里的 manifest.json。')}
            </li>
            <li>
              <A to="/settings?tab=mcp#connect" className="link">
                {t('生成本机密钥')}
              </A>
              {t('，填入扩展弹窗并检查连接。翻译和改写用普通密钥，收藏需创作写入权限。')}
            </li>
            <li>{t('保持本机服务运行，刷新 X 网页。')}</li>
          </ol>
        </Box>
        <Fold title={t('数据处理与权限')}>
          {t(
            '按需读取网页内容，确认后保存素材。翻译和改写使用所选订阅额度。扩展不会读取 X 登录令牌或自动发布。',
          )}
        </Fold>
      </div>
    </>
  )
}
