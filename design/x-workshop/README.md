# X 工坊 · 开场

双击 [原型](prototype/index.html) 开始写作。想先比较三个方向，打开 [设计研究](index.html)。两者均可离线运行，保留整个目录即可。原型不接正式账号，不会请求 AI、读取真实数据库或发帖。

**先试一次改稿。** 在示例长文里把第三段的数字改成自己的写法，按 ⌘ Enter 保存，再进「版本比较」。想从零开始，用底部工作区入口切到空白演示。试用请用虚构内容。

## 为什么推荐「开场」

先看到一页可以接着写的稿子。编辑时，采访原话、个人实测、仅本机备注在同一侧，知道哪些能写、哪些只能留给自己。需要琢磨句子时，点「专注」收起布景。发现页换成飞鱼，把观察和落笔分开。视觉来源是中文剧场节目册的木刻布景，保留项目的原标志。

![开场 · 桌面](exploration/opening.png)

## 三个方向的相同试题

X 长文《五金店里，AI 要过哪一关？》来自虚构访谈。三版使用相同稿件、来源时间、实测、私有备注与保存目标。分别把工作重心放在正文、采访和选稿。B、C 的原始 HTML 为 1440 × 900 静态构图研究，使用比较页在任意宽度查看。A 是可操作的完整原型。

|方向与实图|视觉与比例|材质、排版与取舍|
|---|---|---|
|[开场](exploration/opening.png) · 正文先行|侧栏 218，页首 190，稿纸与参考约 7∶3。孔雀青 #075C53，日轮标记 #DF4819，纸 #FFFEFA，侧栏 #E4EEE7|22 px 大面、12 px 操作，20 px 模糊。宋体写正文，Manrope 与系统黑体担任操作。来源就近，专注时收起两侧。代价是窄屏需点一次参考。|
|[海岸电台](exploration/coast.png) · 来源先行|顶栏横向导航，左 522、右 860。深海 #0E1B47，钴蓝 #2045EC，柠黄 #E2FF4A，冷白 #FCFDFF|24 px 主面，底部 21 px 玻璃浮栏。Helvetica Neue、苹方及微软雅黑，正文 21 px。引文与原稿对应高亮，潮线是时间标识，不代表录音数据。适合听写，长期并读蓝色占比偏高。|
|[花期校样](exploration/folio.png) · 对照先行|窄图标导航，同基线双稿。墨莓 #5E0E32，花粉 #F6E9EC，玫红 #EC266A，青绿 #075C4B，温白 #FFFDFA|24 px 双稿外角，16 px 模糊的版本栏，低层控件更紧。Baskerville 和宋体对齐四段，花瓣几何线纹只留在页首。适合精校，单稿时留白失衡，手机需转换为逐段或逐字阅读。|

[对比页](index.html) 按原创性、审美、创作氛围、信息效率、长期舒适、可访问性和工程可行性七维列出判断。B 的图形语言最强，C 的对照最直观。A 把两者最有用的动作带入同一套工作台，日常环节最完整。分数为设计判断，尚未做真实作者长期试用。

## 交付索引

- [现状诊断](DIAGNOSIS.md) 有原版隔离实测与关键截图。
- [设计规范](DESIGN.md) 有机器可读的前置数据及组件、焦点、响应式、材质、排版和动效规则。直接使用 [CSS Variables](prototype/tokens.css)、[JSON Tokens](tokens.json) 或 [Impeccable 面板数据](.impeccable/design.json)。
- [全流程走查、功能对照和实施顺序](HANDOFF.md) 区分原型可操作项、样本演示、正式环境接入及外部动作。
- [质量报告](VERIFICATION.md) 包含审查结论、修正、证据与验证限制。[源文件](source/) 与 [验收脚本](source/qa/) 独立保存。
- [资产与字体](ASSETS.md) 记录图像来源、提示词、许可、中文覆盖及加载策略。

## 关键页面实图

|环节|实图|
|---|---|
|开始与专注|[写作台](evidence/write.webp) · [夜间](evidence/midnight.webp) · [专注](evidence/focus.webp) · [AI 边界](evidence/ai.webp)|
|版本与证据|[草稿](evidence/drafts.webp) · [比较](evidence/compare.webp) · [选题](evidence/ideas.webp) · [手机参考](evidence/mobile-ref.webp)|
|发现|[榜单](evidence/rank.webp) · [拆解](evidence/breakdown.webp) · [雷达](evidence/radar.webp) · [夜间雷达](evidence/night-radar.webp)|
|制作|[工具](evidence/tools.webp) · [一稿多用](evidence/formats.webp) · [文字卡片](evidence/card.webp) · [深色图卡](evidence/dark-card.webp)|
|排期|[看板](evidence/plan.webp) · [日历](evidence/calendar.webp) · [发布管理](evidence/ops.webp)|
|分析与跟进|[我的 X](evidence/account.webp) · [简报](evidence/brief.webp) · [趋势](evidence/trend.webp) · [复盘](evidence/review.webp) · [互动](evidence/engage.webp)|
|档案与系统|[档案](evidence/profile.webp) · [设置](evidence/settings.webp) · [工作区](evidence/workspace.webp) · [状态](evidence/states.webp) · [首访](evidence/first-use.webp)|
|语言|[繁體中文](evidence/taiwan.webp) · [English](evidence/english.webp)|
|六档布局|[320](evidence/write-320.webp) · [390](evidence/write-390.webp) · [768](evidence/write-768.webp) · [1024](evidence/write-1024.webp) · [1440](evidence/write.webp) · [1920](evidence/write-1920.webp)|

