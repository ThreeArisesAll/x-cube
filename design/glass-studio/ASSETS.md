# 字体、照片与标志

## 字体怎么进页面

标题需要有明确的横竖关系，正文则要能立即接住任意输入。标题和编辑区分别指定字体，避免在键入生僻字时下载新的字库。

| 用途 | 交付文件 | 加载与授权 |
| --- | --- | --- |
| 页面标题、选题、稿件标题 | [Noto Sans SC 可变字重子集](assets/fonts/Headlines.woff2) | 从 [Google Fonts 源文件](https://github.com/google/fonts/tree/main/ofl/notosanssc) 经 FontTools 提取原型用字并转 WOFF2。保留可变字重，CSS 只覆盖东亚字符段。[随附 OFL 文本](source/licenses/NotoSansSC.txt) |
| 英文、时间、读数和榜单 | [Funnel Sans](assets/fonts/FunnelSans.woff2) | 来自 [Funnel 项目](https://github.com/Dicotype/Funnel) 的 [Google Fonts 发行文件](https://github.com/google/fonts/tree/main/ofl/funnelsans)。保留 300–800 字重和 tnum 等宽数字。[随附 OFL 文本](source/licenses/FunnelSans.txt) |
| 中文输入、动态资料 | 系统字体 | 优先 PingFang SC，依次回退 Hiragino Sans GB、Microsoft YaHei、Noto Sans CJK SC 和通用无衬线。宋体选项使用 Songti SC、Noto Serif CJK SC、STSong 或 SimSun。包内没有重分发系统字库。 |

数字试排比较了 Mona Sans、Schibsted Grotesk、Commissioner 和 Funnel Sans。最后选用 Funnel Sans，重点观察「08:00」「320,000」「30 只可颂」里的零、小数点和标点间距。榜单用等宽数字右对齐，正文按自然字宽。字体全部来自本地并采用 swap。没有远程字体请求。后续如果标题转成完全动态的用户内容，缺字交给系统字体，可在正式构建时更新子集。

## 图形和照片

- [工坊标志](assets/mark.svg) 保留项目 public/mark.svg 中相向的两个折角。识别色改为青柠与葡萄紫。原图标文件保持原样。
- [琉璃折面](assets/folds.svg) 是本轮选定方向中的原创矢量图。成对曲面只在两栏的缝隙和边缘露出，专注时减弱。玻璃本身由有色面、透光度、模糊和实边实现。
- [四幅素材合图](assets/reportage.webp) 由内置 imagegen 生成，尺寸 1536 × 1024。内容依次为面包店打烊、墨尔本电车、维修台与早市。界面复用一张 WebP 并独立取景。[完整生成提示词](source/prompts/reportage.txt) 和 [图像来源记录](assets/reportage.webp.json) 均随包交付。它们是演示用图，不能作为实测证据。
- [图标许可](source/licenses/lucide-react.txt) 随 Lucide SVG 一起提供。界面通过项目现有的 lucide-react 输出线形图标，构建时只保留用到的图标。依赖许可见 [source/licenses](source/licenses/)。
- 设计册、评审图片和选稿图均从本地 HTML 实际渲染。册中中文说明使用 Noto Sans SC。选稿时的其他两种字体与背景只保留在研究档案。

## 示例内容

《最后三只可颂》、店主原话、报价单、交通记录、读者提问、实际读数和用户名为这次设计编写的示例。原型采用固定场景日 2026 年 12 月 19 日。发布前需要替换为作者自己的记录，核对事实、配图和授权。演示不会读取工坊的私人内容。

