import {
  Fingerprint,
  Images,
  Type,
  Workflow,
  Flame,
  Languages,
  PenLine,
  Layers,
  type LucideIcon,
} from 'lucide-react'

export const studioToolsUrl = '/studio?tab=tools'
type Tool = [name: string, description: string, icon: LucideIcon, to: string]
export const toolSections: { id: string; name: string; tools: Tool[] }[] = [
  {
    id: 'writing',
    name: '写作与素材',
    tools: [
      ['文本改写', '调整文风、翻译或去 AI 味', PenLine, '/tools/rewrite-text'],
      ['热门写法', '按主题查找高互动帖子', Flame, '/tools/hot-playbook'],
      ['创作者档案', '管理受众、文风、代表作品和改稿习惯', Fingerprint, '/studio?tab=voice'],
      ['X 双语阅读', '安装翻译与素材采集扩展', Languages, '/polyglot'],
    ],
  },
  {
    id: 'media',
    name: '排版与导出',
    tools: [
      ['一稿多用', '将草稿转为串推、长文、图卡、小红书笔记或短片', Layers, '/studio?tab=versions'],
      ['文章转图', '将 Markdown 排成长图、分页卡片或公众号文章', Images, '/tools/article-to-image'],
      ['文字卡片', '逐字排版，导出图片或 PDF', Type, '/textcard/editor/'],
      ['蜡笔流程图', '把步骤画成海报或无声短片', Workflow, '/tools/statechart-video'],
    ],
  },
]

export const languages = [
  '简体中文',
  '繁體中文',
  'English',
  '日本語',
  '한국어',
  'Español',
  'Français',
  'Deutsch',
  'Português',
  'Italiano',
  'Русский',
  'العربية',
  'हिन्दी',
  'Bahasa Indonesia',
  'Türkçe',
  'Tiếng Việt',
  'ไทย',
  'Nederlands',
  'Polski',
  'Bahasa Melayu',
]
