export const templates = [
  ['opening', '开场', '3:4', '阅读卡', '杂志', 10],
  ['solid', '纯色', '3:4', '阅读卡', '纯色', 0],
  ['warm', '暖纸基础', '3:4', '阅读卡', '极简', 0],
  ['clean', '极简留白', '1:1', '阅读卡', '极简', 1],
  ['ink', '墨黑卡', '3:4', '阅读卡', '极简', 2],
  ['banner', '公众号宽幅', '2.35:1', 'banner', '宽幅', 3],
  ['editorial', '编辑横幅', '16:9', '封面', '杂志', 4],
  ['magazine', '杂志感', '4:3', '封面', '杂志', 0],
  ['headline', '大字封面', '1.91:1', '封面', '杂志', 5],
  ['story', '竖屏故事', '9:16', '阅读卡', '杂志', 2],
  ['nightband', '暗夜宽幅', '2.35:1', 'banner', '宽幅', 2],
  ['quote', '引用卡', '3:4', '阅读卡', '手账', 3],
  ['marker', '马克笔手账', '3:4', '阅读卡', '手账', 6],
  ['marker_big', '大字马克笔', '1:1', '封面', '手账', 7],
  ['note', '便签贴纸', '3:4', '阅读卡', '手账', 5],
  ['memo', '备忘录', '3:4', '阅读卡', '笔记', 0],
  ['applenote', '苹果备忘录', '3:4', '阅读卡', '笔记', 1],
  ['notebook', '活页笔记本', '3:4', '阅读卡', '笔记', 8],
] as const
export const colors = [
  ['陶土暖纸', '#f5f0e8', '#28251f', '#ce5c3a', '#f1c4b4'],
  ['黑白留白', '#ffffff', '#222326', '#dd663e', '#ffe0ca'],
  ['墨黑朱红', '#19191c', '#f5f1ed', '#ff8065', '#723b35'],
  ['森林苔绿', '#e8ece1', '#25392f', '#2b6852', '#bddec1'],
  ['深海蓝', '#222a34', '#ffffff', '#83b6ed', '#38547b'],
  ['明黄印刷', '#ffe172', '#26221b', '#c9391e', '#fff1b6'],
  ['海盐蓝', '#edf4fb', '#1c2b41', '#336bbe', '#cbdfff'],
  ['玫瑰粉', '#fdf1ee', '#472322', '#b83d69', '#ffd0dd'],
  ['海报紫', '#f4efff', '#2f2843', '#6635c5', '#ddd0ff'],
  ['抹茶拿铁', '#f8f5db', '#333720', '#6a773d', '#e1e8a3'],
  ['孔雀青', '#fffefa', '#183431', '#075c53', '#ffdbb9'],
] as const
export const ratios: Record<string, [string, number, number]> = {
  '3:4': ['小红书', 1080, 1440],
  '1:1': ['Instagram', 1080, 1080],
  '9:16': ['竖屏', 1080, 1920],
  '4:3': ['横版', 1440, 1080],
  '16:9': ['视频封面', 1920, 1080],
  '1.91:1': ['X 链接卡', 1200, 628],
  '2.35:1': ['公众号封面', 900, 383],
}
export type PaperData = {
  id: string
  role: string
  html: string
  template: string
  palette: number
  background?: string
  alignment?: string
  padding?: number
  texture?: string
}
export function newPage(html = '', id = 'warm', role = '正文'): PaperData {
  return {
    id: crypto.randomUUID(),
    html: html || '<p></p>',
    role,
    template: id,
    palette: templates.find((x) => x[0] === id)?.[5] || 0,
  }
}
export const welcome =
  '<h3>从这里开始</h3><h1>选中<mark>任意字词</mark>，单独排版</h1><p>直接输入或粘贴内容。拖选几个字，就能分别调整字体、字号、颜色、<mark>高亮</mark>和字间距。</p><ul><li><p>换模板、配色或比例，文字与精排样式不丢</p></li><li><p>支持多页编辑，可导出 PNG、ZIP 或 PDF</p></li></ul>'
export function paperSize(ratio: string) {
  const [, width, height] = ratios[ratio] || ratios['3:4']
  const w = width <= height ? 360 : width === 900 ? 600 : width === 1200 ? 600 : width === 1920 ? 640 : 540
  return { w, h: (w * height) / width, output: width, outputH: height }
}
