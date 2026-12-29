---
name: "X 工坊 · 琉璃合稿"
description: "从今日选题起草，用并排稿面逐句核对改动。仅适用于独立交互原型。"
colors:
  grape: "#331572"
  iris: "#7853d8"
  action: "#43208c"
  action-text: "#ffffff"
  link: "#572cb4"
  lime: "#d7ff71"
  lime-text: "#2c1157"
  focus: "#ffde83"
  old: "#cfbafa"
  hit: "#fbd994"
  good: "#166348"
  warn: "#85500e"
  bad: "#a62c45"
  paper: "#fffefb"
  veil: "#f1eeffdf"
  glass: "#23075099"
  button: "#260b608f"
  wash: "#f3f0fc"
  lift: "#e9e3fc"
  ink: "#241638"
  pair: "#44355f"
  title: "#30115e"
  sub: "#605477"
  line: "#49317226"
  edge: "#cfc6e5"
  control: "#978aa9"
  veil-border: "#ffffffc9"
typography:
  display:
    fontFamily: "'Funnel Sans', '工坊标题', 'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif"
    fontSize: "2.0625rem"
    fontWeight: 665
    lineHeight: 1.24
    letterSpacing: "0.015em"
  headline:
    fontFamily: "'Funnel Sans', '工坊标题', 'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif"
    fontSize: "2.18rem"
    fontWeight: 690
    lineHeight: 1.35
    letterSpacing: "-0.014em"
  title:
    fontFamily: "'Funnel Sans', '工坊标题', 'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif"
    fontSize: "1.185rem"
    fontWeight: 640
    lineHeight: 1.38
    letterSpacing: "0.002em"
  prose:
    fontFamily: "'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif"
    fontSize: "1.25rem"
    fontWeight: 400
    lineHeight: 1.86
    letterSpacing: "0.023em"
  body:
    fontFamily: "'Funnel Sans', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 430
    lineHeight: 1.55
    letterSpacing: "0.012em"
  label:
    fontFamily: "'Funnel Sans', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif"
    fontSize: "0.875rem"
    fontWeight: 560
    lineHeight: 1.55
  meta:
    fontFamily: "'Funnel Sans', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 430
    lineHeight: 1.55
rounded:
  r-btn: "12px"
  r-media: "16px"
  r-pill: "99px"
  r-sheet: "23px"
  r-sm: "8px"
spacing:
  gap: "16px"
  gutter: "3.75vw"
  pad: "36px"
  space-1: "4px"
  space-2: "8px"
  space-3: "12px"
  space-4: "16px"
  space-5: "20px"
  space-6: "24px"
  space-8: "32px"
components:
  button-primary:
    backgroundColor: "{colors.action}"
    textColor: "{colors.action-text}"
    rounded: "{rounded.r-btn}"
    typography: "{typography.label}"
    padding: "0 15px"
  button-lime:
    backgroundColor: "{colors.lime}"
    textColor: "{colors.lime-text}"
    padding: "0 22px"
    rounded: "13px"
  button-mist:
    backgroundColor: "{colors.button}"
    textColor: "{colors.action-text}"
    rounded: "{rounded.r-btn}"
    typography: "{typography.label}"
    padding: "0 15px"
  button-default:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.title}"
    rounded: "{rounded.r-btn}"
    typography: "{typography.label}"
    padding: "0 15px"
  button-plain:
    rounded: "{rounded.r-btn}"
    typography: "{typography.label}"
    padding: "0 15px"
  button-soft:
    backgroundColor: "{colors.wash}"
    textColor: "{colors.link}"
    rounded: "{rounded.r-btn}"
    typography: "{typography.label}"
    padding: "0 15px"
  button-danger:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.bad}"
    rounded: "{rounded.r-btn}"
    typography: "{typography.label}"
    padding: "0 15px"
  field:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.r-btn}"
    typography: "{typography.body}"
    padding: "10px 13px"
  topbar:
    backgroundColor: "{colors.glass}"
    textColor: "{colors.action-text}"
    height: "78px"
  nav-item:
    textColor: "{colors.action-text}"
    rounded: "{rounded.r-pill}"
    padding: "0 18px"
  tag:
    backgroundColor: "{colors.wash}"
    textColor: "{colors.link}"
    padding: "3px 8px"
    rounded: "7px"
  pitch:
    rounded: "{rounded.r-media}"
    padding: "13px 15px"
  previous:
    backgroundColor: "{colors.veil}"
    textColor: "{colors.pair}"
    rounded: "{rounded.r-sheet}"
    typography: "{typography.prose}"
  current:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.r-sheet}"
    typography: "{typography.prose}"
  insert:
    backgroundColor: "{colors.lime}"
    rounded: "4px"
    padding: "0.1em 0.14em"
  deleted:
    backgroundColor: "{colors.old}"
    textColor: "{colors.pair}"
    rounded: "4px"
    padding: "0.1em 0.14em"
---

# Design System: X 工坊 · 琉璃合稿

## Overview

**Creative North Star: "琉璃合稿"**

工坊标志的两个折角在紫色背景中央相遇。打开[今日选题](index.html#today)，先看一张能认出现场的照片、一句题目和它的依据。换选题时，这三样随之更新。没有图片时，折面上直接写原话。

进入[双稿对照](index.html#compare)，照片让出位置，折面只从两稿之间和四周露出。左边的丁香色留下旧句，右边的瓷白稿面留给作者落笔。收起对照，两片向中间合拢，视线留在正在写的这一稿。

**Key Characteristics:**

- 以选题和素材为入口，起草动作紧跟选题依据。
- 先看上一稿与当前稿，同一段从同一高度起读。
- 靠底色、透光程度和细边界分层，正文始终清晰。

## Colors

背景从葡萄紫过渡到紫罗兰。纸面大部分留白，让改动和下一步操作容易找到。

### Primary

- **葡萄紫与紫罗兰**（#331572、#7853D8）承接外框和透光折面。深紫（#43208C）用于纸上的「直接起草」「选用此稿」，文字链接用 #572CB4。

### Secondary

- **青柠**（#D7FF71）用于深色标题条上的「保存草稿」、新词和部分键盘焦点。**校样紫**（#CFBAFA）标出删词。当前改动用 #FBD994，主按钮焦点用 #FFDE83。

**The Revision Marker Rule.** 删词保留一条贯穿文字的细线。逐处跳转时，两稿中对应的词同时转为暖黄，删除线仍然可见。

### Tertiary

- **松绿、琥珀和莓红**（#166348、#85500E、#A62C45）分别表示确认、待核对和失败。状态同时写出结果，尤其区分「已发送」「结果待核实」「未发布」。

### Neutral

- **瓷白与墨紫**（#FFFEFB、#241638）组成当前稿。只读面的丁香底（#F1EEFFDF）搭配 #44355F。夜间稿面改为 #23183B，正文 #F3EFFF，只读面 #2E1C54ED，纸面主按钮改为青柠。完整日夜映射见 [tokens.json](tokens.json)。

## Typography

**Display / Body / Label-Mono Fonts:** 本地 Funnel Sans 负责英文与数字，中文标题用「工坊标题」即 Noto Sans SC 子集。两份 WOFF2 均用 `font-display: swap`。未载入或缺字时，标题依次回退到苹方、微软雅黑、Noto Sans CJK SC 和通用无衬线。正文优先苹方，再用冬青黑体及上述后备字体。宋体备选仅切换稿面。时间、分数、计数和表格使用等宽数字 `tnum`。

### Hierarchy

默认 16px 根字号。下列数字依次为字号、行高和字重。

| 用途 | 桌面规格 | 用法 |
| --- | --- | --- |
| Display | 33 / 40.92 · 665 | 标题条用白字，字距 0.015em |
| Headline | 34.88 / 47.09 · 690 | 选题正文上方，字距 −0.014em |
| Title | 18.96 / 26.16 · 640 | 上一稿与当前稿的栏头 |
| Prose | 20 / 37.2 · 400 | 两稿字距 0.023em，段距 20px |
| Body | 15 / 23.25 · 430 | 界面说明与表单 |
| Label / Meta | 14 / 21.7 · 560，13 / 20.15 · 430 | 按钮与辅助信息 |

## Layout

常用间距按 4px 递进至 32px。内容区居中，最大宽度 1536px，宽屏两侧各留 3.75vw。今日选题按 1.31∶1 分栏，备选栏至少 455px，栏间 18px。双稿等分，间隔独立固定为 16px。1440 × 900 时，顶栏高 78px，标题条至少 119px，两边各留 54px，每稿宽 658px。稿内工具栏和页脚各高 73px、71px，正文区独立滚动。

| 视口条件 | 实际变化 |
| --- | --- |
| 宽 ≤1199px | 页边距 3vw，选题栏间 14px，普通面板内距 26px |
| 宽 ≥851px 且高 ≤855px | 对照页顶栏与标题条收至 66 / 96px，稿内距 34px，正文 18.16 / 31.78px |
| 宽 ≥851px 且高 ≤740px | 进一步收至 60 / 81px，稿内距 28px，正文 17.2 / 29.58px |
| 宽 ≤850px | 一次显示一稿，用「上一稿」「当前稿」切换。768px 宽时稿内距 38px |
| 宽 ≤700px | 首页先显示选中题目，再列备选。页边距 14px，稿内距 19px，正文 16.96 / 31.55px。底部导航在编辑时让位给改稿工具，预留安全区 |
| 宽 ≤380px、≤360px | 先将双稿内距减至 15px，再将外边距减至 10px。320px 宽仍可切稿和保存 |

## Elevation & Depth

**Shadow Vocabulary** 所有状态下 `box-shadow` 与 `text-shadow` 均为 `none`。品牌折面来自 [folds.svg](assets/folds.svg)，字与图片不依赖阴影。

| 层 | 材质与用途 |
| --- | --- |
| 导航 | #23075099，模糊 22px，饱和度 125%，底边 1px |
| 旧稿与备选 | 丁香底，模糊 38px，饱和度 115%，与手写稿共用 1px 亮边 |
| 手写稿 | 瓷白实底，无滤镜。专注模式的背景折面降至 11% 不透明度 |
| 玻璃按钮与弹窗 | 按钮模糊 14px。弹窗用实底，窗外遮罩 #1506338A、模糊 12px |

**The Manuscript Contrast Rule.** 透过只读面能看见背景的明暗，手写面始终不透明。关闭模糊后，仍能依靠「只读」和「正在编辑」辨认两稿。

浏览器不支持背景模糊或用户选择减少透明效果时，只读面改用实底，顶栏及玻璃切换栏回退到葡萄紫。玻璃按钮分别回退到 #452280 和 #43208C。

## Shapes

稿面外角 23px，宽度降至 900px、700px 时分别改为 20px、18px。照片裁在 16px 圆角内，手机缩到 13px。普通按钮和输入框用 12px，标题条动作 13px，返回键为圆形，桌面导航项 99px。行内修订只用 4px 圆角，内距 0.1em × 0.14em，以负横向外距抵消占宽。

## Components

- **导航与选题**　用浅底标识当前页面，用瓷白底标识选中的题目。导航项左右各 18px，悬停透出浅白。候选行内距 13px × 15px，切换后图、角度与依据一起更新。线性图标常用 18px、笔画 1.75。
- **按钮**　普通按钮最小高度 40px，左右各 15px。主按钮悬停转 #5C30B9，青柠按钮转 #EDFFB8，玻璃按钮转 #321365。按下时下移 1px，历时 70ms。禁用时不透明度 48%。空稿禁用保存，完成后以文字确认。
- **输入与标签**　输入框内距 10px × 13px，最小高度 42px。悬停变紫边，错误用莓红边和具体补全建议。标签用 7px 圆角、3px × 8px 内距。加载时显示三条高 31px 的占位条，空结果提供「清除筛选」，失败保留输入并提供「重新加载」。
- **双稿对照**　左稿只读，右稿可编辑。共同滚动，按 Alt + ↑ / ↓ 逐处核对。无对应词时，窄屏自动切往含改动的一稿。引文以点状下划线标示，宽度 ≤700px 时给可编辑引文上下各加 3px 点触区。恢复旧版时另存为新稿。合稿后居中，最大宽度 952px。
- **键盘焦点**　一般操作改为青柠底、深紫字。主按钮、开关、分段按钮与底部导航改为焦点黄。输入框用浅紫底和紫边，夜间改为青柠边。正文聚焦时改变稿头分隔线颜色，保留修订标记。
- **动效**　颜色过渡 150ms，弹窗进入 220ms，均用 `cubic-bezier(0.17, 0.82, 0.24, 1)`。宽度至少 851px 时，收起对照用 `cubic-bezier(.48,.06,.35,1)`，旧稿向中间淡出，当前稿同时展开居中，历时 220ms。窄屏合稿直接切换。开启减少动态效果时取消动画与过渡。

## Do's and Don'ts

### Do:

- **Do** 在 1440 × 900 对照页检查两栏的首行、段首、页脚是否对齐，左右各留 44px 稿内距。
- **Do** 用键盘检查焦点与选中态。选题行变青柠底，保存按钮变焦点黄，输入框改边色。

### Don't:

- **Don't** 在任一状态使用 outline、ring、投影、文字阴影或滤镜阴影。
- **Don't** 在 850px 及以下强行并排两稿，也不要在减弱动态时播放合稿动画。
