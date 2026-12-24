export const tools = [
  ['get_post_ranking', 'posts', '/posts', '按曝光、互动、倍数与增速查看推文榜。'],
  ['get_account_ranking', 'accounts', '/accounts', '按发帖、获评、涨粉与流量查看账号排行。'],
  ['get_article_ranking', 'articles', '/articles', '中英文长文榜、行动建议与质量分。'],
  ['get_daily_board', 'daily', '/daily', '按北京时间查看日榜与周榜。'],
  [
    'get_daily_champions',
    'champions',
    '/daily/champions',
    '定格榜冠军、全站日榜前二十次数与分榜前十期数。',
  ],
  ['get_hot_posts', 'hot', '/hot', '查看中文热帖。'],
  ['get_account', 'account', '/accounts/{handle}', '查看一个公开账号的近况与代表作。'],
  ['get_post', 'post', '/posts/{id}', '查看单帖指标、时间与浏览快照。'],
  ['breakdown_post', 'breakdown', '/posts/{id}/breakdown', '用 SuperGrok 拆解一篇帖子并缓存。'],
  ['search_posts', 'search', '/search', '搜索已有中文帖子和其他语言的公开素材。'],
  ['get_radar_patterns', 'radar', '/radar', '查看话题、开头与写法的样本分布。'],
  ['get_data_status', 'status', '/status', '查看数据时间、来源和样本量。'],
  ['whoami', 'whoami', '/me', '查看本地账号与接口状态。'],
  ['rewrite_text', 'rewrite', '/rewrite', '改写一段文本。'],
  ['humanize_text', 'humanize', '/humanize', '减少套话，保留原意。'],
  ['translate_text', 'translate', '/translate', '翻译正文。'],
] as const
export const isPostTool = (name: string) =>
  ['breakdown_post', 'rewrite_text', 'humanize_text', 'translate_text'].includes(name) || writesStudio(name)

export const keyRights = {
  standard: '公开研究与写作辅助',
  read: '增加私有创作读取',
  write: '增加私有读取与创作写入',
} as const
export type KeyRight = keyof typeof keyRights
export const studioTools = [
  ['list_ideas', 'ideas', '/studio/ideas', '浏览当前工作区选题和素材，按 q 筛选。'],
  ['list_drafts', 'drafts', '/studio/drafts', '查询本地草稿、版本组和更新时间。'],
  ['compare_drafts', 'compare', '/studio/compare', '按草稿 id 比较同组稿件、版本、选用理由。'],
  ['check_originality', 'originality', '/studio/originality', '核对草稿 id 的参考来源及重合片段。'],
  ['get_creator_profile', 'profile', '/studio/profile', '获取当前创作者档案及已采纳的个人策略。'],
  ['get_content_calendar', 'calendar', '/studio/calendar', '查询选题、发布计划和待复盘项。'],
  [
    'get_post_review',
    'review',
    '/studio/review',
    '按已登记稿件 id 或本人原帖编号查询分时表现、结论与转化。',
  ],
  ['get_reader_demands', 'demands', '/studio/demands', '读者需求、去重人数与原始讨论依据。'],
  ['get_experiments', 'experiments', '/studio/experiments', '查询实验设计、分组读数和已保存的决定。'],
  [
    'save_material',
    'material',
    '/studio/material',
    '将 text 保存为素材或选题，附 title、url，支持 requestId 去重。',
  ],
  [
    'create_draft',
    'draft',
    '/studio/draft',
    '用 text 创建草稿，可指定 ideaId 或多版 variants。只存入草稿箱。',
  ],
  [
    'create_experiment',
    'experiment',
    '/studio/experiment',
    '用 title、A、B、metric 建立实验，不改变已采纳的策略。',
  ],
] as const
export const writesStudio = (name: string) =>
  ['save_material', 'create_draft', 'create_experiment'].includes(name)
export const studioAllowed = (right: KeyRight, name: string) =>
  right === 'write' || (right === 'read' && !writesStudio(name))
