# 从设计原型到正式界面

**现在的交付边界**　这是设计评审用的浏览器原型。打开 [三案同稿对比](index.html) 看选择，打开 [开场](prototype/index.html) 操作。不要在原型中录入真实资料。演示数据只在当前标签页的 sessionStorage 中暂存，重新打开独立标签或重置演示可从头开始。它不读写工坊的 Cookie、SQLite、工作区文件或任何 API。浏览器会话恢复可能保留标签页，关闭标签页不等于安全擦除。

## 评审走法

|要验证的判断|具体操作|应看到什么|
|---|---|---|
|不必配置账号也能写|[从空白开始](prototype/index.html?blank=1#write)，写一句话，⌘ Enter，刷新|仍可编辑，草稿箱有这份稿。设置 → 工作区管理可切换示例或重置|
|原话可以追溯|[选题与素材](prototype/index.html#ideas) → 添加素材，输入“我：那张单子有一道折痕。”，保存并提炼，选“我” → 本地摘句 → 建题 → 保存 → 带入起草|看到原始摘句，正文需主动插入。个人实测与仅本机备注有不同用途|
|热点不替作者决定|[榜单](prototype/index.html#rank) → 6 小时 → 收藏指标 → 拆解 → 收藏选题 → 带入起草|保留作者、观察窗口和排序口径。右栏插入动作明确，不会悄悄写入正文|
|写作可被打断|[写作台](prototype/index.html#write) → 选择两行 → 引用 → 撤回插入。进入专注 → Esc → 编辑备注 → 保存|页面收起导航，正文留在原位。再次回来可继续核对私注。快捷保存也支持 Ctrl Enter|
|改稿可反悔|[版本比较](prototype/index.html#compare) → 两稿对照、逐字、净稿 → 载入旧稿 → 再修改 → 保存|旧稿进入编辑态，历史保留。可填写选用理由，再决定采用哪个版本。新稿要保存两次不同内容才有历史|
|一稿可衍生|[一稿多用](prototype/index.html#formats) → 选择原稿 → 图文卡片 → 换字形、换色 → 下载本页 PNG|可获得 1080 × 1440 文件。短推另存为独立稿件，原稿内容不变|
|排期不会发帖|[内容计划](prototype/index.html#plan) → 排期 → 未来日期 → 日历 → 改期 → 移除时间|跨月跟随所选日，提醒在两处一致。移动只能进入允许阶段；登记已发布另填原帖链接|
|先查读数再作结论|[我的 X](prototype/index.html#account) → 切换指标或 30 天 → 展开逐日读数 → [发布复盘](prototype/index.html#review) → 7 天|累计、固定窗口、缺测和 0 不混读。七日回顾有单独口径。短期差异不能证明因果|
|反馈回到选题|[互动中心](prototype/index.html#engage) → 记录跟进 → 读者需求 → 从需求建选题|私有备注留在跟进记录，建题使用读者原话。可在复盘里建 A/B 实验|
|无需鼠标也能操作|⌘ K 或 Ctrl K，输入“日历”，Tab、Enter，Esc 关闭浮层。导航区用上下键|焦点发生可辨的色彩或边界变化。手机按左上菜单，写作时按「参考」|
|检查异常与首访|[组件与状态](prototype/index.html#states) → 加载、错误、重试、长文本。进入显示设置切换简体、繁體、英文、紧凑和实色|保留业务用语和原始中文样本，关闭玻璃仍有清晰边界|

## 入口、结构与交付深度

“联动”表示多个演示页面共享读写状态。“样本”表示用固定资料模拟界面变化。“说明”表示有明确入口与边界，不执行正式服务。所有图表数字、作者和案例均为虚构，不能用来评价真实账号或模型。静态方向 B 和 C 是对比稿，只有 A 深化为交互产品。

|正式入口与实现|原型入口|可体验及正式接入时要保留的行为|
|---|---|---|
|Shell、SectionNav、navigation.ts，显示设置、切换账号、通知|[写作台](prototype/index.html#write) 与 [工作区](prototype/index.html#workspace)|联动。保留两条主线、折叠、键盘菜单和显示偏好。正式路由仍用语言前缀，旧书签、别名和 hash 均向后兼容。原型 hash 只用于评审|
|Studio / Write、RecentWork、BackgroundFields、WriterSelect|[写作台](prototype/index.html#write)|联动。短帖加权计数、长文 Markdown、文字选区、参考、私注、预览、检查、保存。服务选择和发送前披露为说明。保持订阅失效即停，不自动切换付费服务|
|DraftCard、Record、Diff、Editorial、Originality、ThreadEditor、MediaShelf|[草稿箱](prototype/index.html#drafts) · [比较](prototype/index.html#compare)|联动。归档、恢复、选版、批注、复制、日期、登记、本地附图。相似度演示仅作示例完整片段匹配。正式版复用原算法、定位失效、撤销、媒体顺序、排期锁、乐观并发和恢复副本|
|IdeaLibrary、IdeaForm、ExtractIdeas、AudioNotes|[选题](prototype/index.html#ideas) · [创作库](prototype/index.html#library)|联动。目标切换、标题与来源、手写与文本追加、按说话人提取、保留旧摘句。录音转写、图片附件、模型提炼为说明。正式版须保留权限、逐字复查、去重、来源版本和 30,000 字上限|
|Rankings、Details、BoardHonors、CoveragePanel|[榜单](prototype/index.html#rank) · [拆解](prototype/index.html#breakdown)|样本与收藏联动。五榜、热帖与飙升、曝光/收藏/回复、时间、池范围、依据、作者详情、观察。账号/长文/历史/风险使用精简样本，不模拟采集和重排算法。正式版保留按日期、日周榜、分榜战绩、编号、各语种、名次跳转和复核路径|
|Radar、Topic、Evidence|[范式雷达](prototype/index.html#radar)|样本。本周公式、写作维度、话题、证据与两档时间。原帖跳转并以模板建题。正式版保留实时/模板、跨作者、分页、排序与缺测|
|ToolDirectory、Tools、Writing、Polyglot|[创作工具](prototype/index.html#tools) · [改写](prototype/index.html#rewrite) · [热门写法](prototype/index.html#playbook) · [扩展](prototype/index.html#polyglot)|样本。写作偏好、去 AI 味、翻译与服务范围。浏览器扩展、字幕与系统集成为说明。正式版保留语种目录、历史、回填确认、私信排除|
|Versions、Article、TextEditor、RedNote、Storyboard、Video|[一稿多用](prototype/index.html#formats) · [文章转图](prototype/index.html#poster) · [文字卡片](prototype/index.html#card) · [流程图](prototype/index.html#flow)|联动与样本。七种成品共用来源选择、独立文案、预览和本地导出。图卡真实导出单页，其他版面和短片侧重交互示范。正式图层、模板、逐字样式、章节拖放、PDF、图文包、公众号富文本、本机口播、编码和进度/失败处理继续用原工具|
|Planner、Operations、DeliveryPanel、ReadPublication|[计划](prototype/index.html#plan) · [日历](prototype/index.html#calendar) · [发布](prototype/index.html#ops)|联动。七阶段、拖放和按钮替代、本机日期、取消提醒、登记、预算示例。授权与逐稿确认停用。正式版不跳过身份、原帖编号、费用与确认码校验；任务超过时限或结果不确定时停止，逐条回执禁止整串重发|
|Account、Brief、AccountWriting、Trends|[总览](prototype/index.html#account) · [简报](prototype/index.html#brief) · [帖子](prototype/index.html#posts) · [长文](prototype/index.html#articles) · [走势](prototype/index.html#trend) · [定位](prototype/index.html#position) · [健康](prototype/index.html#health) · [收益](prototype/index.html#revenue)|样本。图形配逐日值、累计读数、风险与收益证据边界。正式版保留观察队列、可见性证据、本人作品与公开样本隔离|
|Engagement、Readers、Watchlist、Alerts|[互动](prototype/index.html#engage) · [需求](prototype/index.html#readers) · [观察](prototype/index.html#watch) · [提醒](prototype/index.html#alerts)|联动。跟进、咨询或成交、回复链接、读者问题转题、已读和观察名单。CSV 为格式预览。正式版打开 X 不算已回复，保留父帖、不同提问者、去重和跟踪开关|
|Review、Tracking、Trials|[复盘](prototype/index.html#review) · [实验](prototype/index.html#trials)|联动与样本。四档观察、样本数、手工登记、记录下一步、A/B 假设。正式版保留 7/30/90 天追踪、24 小时待复盘、同作者同类型基准、至少 3 条、缺测容差与结案快照，建议需人工采纳|
|CreatorPage、Habits、Settings、WorkspaceStorage、WorkspacePassword、McpSettings|[档案](prototype/index.html#profile) · [设置](prototype/index.html#settings) · [采集](prototype/index.html#data) · [MCP](prototype/index.html#mcp)|档案和习惯联动。启停/编辑/删除，代表作与公开用户名。系统层仅展示数据范围与权限。保留匿名 Cookie、密码与重置、管理员总开关、队列和订阅边界、快照、备份范围、密钥权限和审计。原型只导出当前正文|
|Docs、帮助与辅助页|[说明](prototype/index.html#help) · [状态](prototype/index.html#states)|方法、指南、隐私、使用、更新与合作在原型中合为摘要。正式版保留各自路径、原文、目录、相关页和错误返回。兼顾长文本与空数据|

## 正式接入的建议顺序

1. **先建视觉基础与回退路径。** 在隔离分支把亮暗令牌映射到现有 base.css。标志与三语沿用。壳层优先保留原路由与原快捷键。实现一键退回原组件，验收桌面键盘、窄屏、200% 放大、无透明度、减少动态与系统高对比。
2. **做一条可交付的写作路径。** 以稿件 ID 为核心，原有 editorState、工作区存储、版本号和恢复策略作为唯一权威。先接手写、选区、来源与背景，再接历史和逐稿选择。用临时数据目录测试刷新、跨标签冲突、组字输入、空库、锁定和撤销。不可把原型的 sessionStorage 接到产品。
3. **接选题、榜单、证据。** 先迁移只读信息层级，再接收藏与摘句。对照同窗、同榜、同一快照的 ID、排序与缺失值。核实私有备注没有出现在模型请求、衍生成品、导出或公开证据。
4. **接创作工具与排期。** 复用现有 Markdown、文字卡片、媒体、分镜和导出。分别验证字形与分页、图片顺序、视频时长。先接计划和手动登记，再接原有的授权发布流程；只用模拟服务验收费率、拒绝、过期、半串失败和重复点击。
5. **接读数、互动、复盘、设置。** 对照缺测与 0、累计与定窗、作品与读者去重、假设到采纳。管理员与普通工作区分测，保留原始文档和扩展入口。
6. **真实设备和创作者试用。** 先做键盘、VoiceOver、Safari、触控、低性能与弱网测试。让有手稿的人完成一次“找依据 → 写 → 改 → 排 → 复盘”。记录找回原话所需步数、误覆盖、误发理解、长时间疲劳及能否说明版本选择。没有试用前，不把审美分数当作效率提升证据。

各阶段只换已验收的展示层。用独立、可回滚的改动逐段迁移，未通过的数据流沿用旧界面。正式实施需设计确认，本轮未执行上述步骤。
