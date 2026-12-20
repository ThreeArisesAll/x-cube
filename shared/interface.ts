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
  ['breakdown_post', 'rewrite_text', 'humanize_text', 'translate_text'].includes(name)
