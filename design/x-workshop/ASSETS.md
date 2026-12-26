# 资产、字形与出处

## 标志与版画

[品牌标志](prototype/assets/mark.svg) 从项目 public/mark.svg 原样复制。图标为项目已有的 Lucide React，由构建工具按需打包。B、C 静态研究稿内联图标和几何图形，B 的潮线与 C 的瓣形线纹不编码真实数据。

四幅无字画面使用内置 ImageGen 生成。第一幅独立生成，夜景用它作构图参考，飞鱼日景用它作系列参考，最后一幅综合飞鱼构图和夜景色彩。全部是本地 WebP。没有将界面或正文烘焙进背景。

|文件|用途|完整输入|
|---|---|---|
|[dawn.webp](prototype/assets/dawn.webp)|创作与一般页面的日景|[提示词](prototype/assets/dawn.webp.json)|
|[night.webp](prototype/assets/night.webp)|山燕月色|[提示词](prototype/assets/night.webp.json)|
|[tide.webp](prototype/assets/tide.webp)|选题、榜单、雷达、简报及互动的飞鱼|[提示词](prototype/assets/tide.webp.json)|
|[ebb.webp](prototype/assets/ebb.webp)|暗色发现页面|[提示词](prototype/assets/ebb.webp.json)|

版画放在无障碍树以外。图像暂未加载时以 sky 托底。按钮、日期和标题都是实际 DOM。对比页 PNG 及 evidence 目录的 WebP 是本轮 Chrome 实图，old 开头的 PNG 来自临时数据目录中的正式界面。案例文字、作者、数据、声音时间码全部为设计演示，没有复用个人工作区的真实作品或录音。

## 字体

- Noto Serif SC Variable 与 Manrope 均来自 Fontsource Variable 6.0.0。前者使用[按 Unicode 范围拆分的本地样式](prototype/assets/font.css)，后者只装载 [Latin WOFF2](prototype/assets/latin.woff2)。分发附 [Noto 许可](prototype/assets/serif-OFL.txt) 与 [Manrope 许可](prototype/assets/manrope-OFL.txt)，两者均为 SIL OFL 1.1。保留上游文件和许可，不将商业系统字打包。
- 此次包内有 103 个衬线分片，含扩展字符分片。按需取字，不在首页预拉完整中文字库。1440 宽简体写作台一次冷启动实际请求 15 个 WOFF2，含程序、样式、所用图片和字形等共 22 个子资源，encodedBodySize 合计约 3.33 MB。使用本机静态服务、无远程字体。包体与首次实际读取量应分开评估。
- 简体界面优先走系统黑体，繁体排稿优先用 Songti TC。原文不做跨语言改写。中文稿件保留自己的语言属性。混排拉丁数字和金额不拆分成可单独编辑的 DOM 节点，避免干扰选区和中文输入法。数字列用 tabular-nums，展示字体的实际等宽程度仍取决于本机字体特性。
- 本轮核对了示例简体、繁体、数字、标点和界面英文。未穷举人名异体字、数学符号、各语种罕用字或所有设备的 Emoji。生产落地时用真实作品扩展字形样本，并复测中文输入法联想、变音符号、窄屏换行和导出后的换页。
- [随包许可](prototype/licenses/) 与 [构建器抽出的声明](prototype/app.js.LEGAL.txt) 保留相关依赖的版权声明。对外分发前仍应按正式项目依赖锁文件和目标地区核对全套许可。

## 重建

本地打开无需安装依赖。需要改稿件原型时，在原项目目录结构下编辑 source 中的 JSX。它从原项目读取 React、Lucide、OpenCC、diff、markdown-it、DOMPurify 及两份现有的无副作用文本处理模块 shared/thread.ts、shared/formats.ts，不导入服务端。安装在临时工具目录的 esbuild 版本为 0.28.2，没有更改根项目依赖。把该工具放到 PATH 后，在本设计目录运行以下命令可重建展示包和设计变量。

```sh
sh source/build.sh
node source/tokens.mjs
```

离线包已含编译结果。source 供评审和在原仓库内重建，单独解压不会包含整个正式项目。
