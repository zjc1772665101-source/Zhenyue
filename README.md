<div align="center">

<img src="icons/icon256.png" width="76" alt="Zhenyue logo" />

# 帧阅 · Zhenyue

**把 B 站视频读成一页有纸感、可提问、可圈记的伴读工作台。**

**简体中文** · [English](README.en.md)

<p>
  <a href="https://github.com/zjc1772665101-source/Zhenyue/releases/latest">
    <img src="https://img.shields.io/badge/release-v0.9.13-6b775c?style=flat-square" alt="Release v0.9.13" />
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/license-MIT-8b7d6b?style=flat-square" alt="MIT License" />
  </a>
  <img src="https://img.shields.io/badge/platform-Userscript%20%7C%20Chrome%20%7C%20Edge-5a665f?style=flat-square" alt="Userscript and Chrome/Edge" />
  <img src="https://img.shields.io/badge/privacy-Local--First%20%C2%B7%20Zero%20Telemetry-4f5d54?style=flat-square" alt="Local-First and Zero Telemetry" />
</p>

<p>
  <a href="#30-秒安装">30 秒安装</a> ·
  <a href="#动态交互演示">交互演示</a> ·
  <a href="#视觉与细节画廊">界面画廊</a> ·
  <a href="#功能矩阵">功能矩阵</a> ·
  <a href="#隐私与安全">隐私与安全</a> ·
  <a href="#本地开发与测试">本地开发</a>
</p>

<br />

<img src="docs/media/hero-workspace.png" width="100%" alt="帧阅深色伴读工作台首屏效果：电影感视频页搭配右侧苔原橄榄与象牙宣纸感双栏提纲卡片" />

<sub>*打开视频即可阅读原生字幕与记笔记，不必先注册服务或配置 API Key；按需接入任意 OpenAI / DeepSeek / Anthropic 兼容接口。*</sub>

</div>

<br />

## 一眼看懂「帧阅」

- **打开即读，无需先配 Key**：原生字幕拉取、时间戳跳播、搜索跟随与本地笔记开箱即用；AI 翻译、流式提纲、视频问答与 Groq Whisper 转写按需开启。
- **真正耐看的纸感美学**：移植自 ArcMD 的 128×128 真像素颗粒纹理与 4 款非纯白纸面（象牙宣 / 古籍黄 / 竹青纸 / 素矿石），配合超椭圆圆角（`corner-shape: squircle`），告别刺眼纯白与廉价浮窗。
- **零侵入磁吸伴读**：独立封闭 Shadow DOM，绝不向 B 站 Vue DOM 插入节点；自由卡片与视频下方阅读区双向磁吸切换，收起时短胶囊安静贴在「稿件举报」左侧 `14px`。
- **完整学习与复习闭环**：双语字幕、章节提纲、带时间戳引用问答、一键「标记此刻」笔记、全局命令面板（`Ctrl+K`）、多 Key 自动轮换与本地无损备份迁移。

---

## 动态交互演示

### 自由卡片 ↔ 视频下方磁吸停靠 · 三连栏短胶囊

拖动手柄进入视频下方热区即自动吸附为**下方最简阅读区**；收起时回到「稿件举报」左侧 `14px` 刚性跟随页面滚动；再次拖离立即恢复自由悬浮卡片。

<p align="center">
  <img src="docs/media/demo-magnetic-dock.gif" width="92%" alt="拖拽磁吸双向切换停靠与稿件举报左侧短胶囊滚动固定演示" />
</p>

<br />

### 实时纸感调色 · 伴读学习闭环

<table>
  <tr>
    <th width="50%" align="center">ArcMD 空间调色与纸面颗粒</th>
    <th width="50%" align="center">字幕 → 提纲 → 问答 → 笔记 → 命令面板</th>
  </tr>
  <tr>
    <td align="center">
      <img src="docs/media/demo-theme-studio.gif" width="88%" alt="苔原橄榄绿、晴空天蓝、樱花粉嫩与落日暖金四套配色在 2D 调色盘中实时切换演示" />
    </td>
    <td align="center">
      <img src="docs/media/demo-study-flow.gif" width="88%" alt="浅色晴空天蓝主题下双语字幕、双栏提纲、推理档位浮层、问答、笔记与命令面板流畅切换演示" />
    </td>
  </tr>
  <tr>
    <td align="center"><sub>森绿 / 天蓝 / 粉嫩 / 落日暖金四幕实时切换，支持 1–3 色 2D 自由渐变、波浪浓淡条与真像素颗粒旋钮。</sub></td>
    <td align="center"><sub>晴空天蓝浅色纸感演示，单行提纲顶栏内嵌紧凑推理胶囊（思考深度 + GPT Fast 守卫）。</sub></td>
  </tr>
</table>

---

## 视觉与细节画廊

### 1. 深浅双主题与自由双色渐变

左侧为 **浅色 · 樱花蜜桃粉嫩 × 象牙宣** 双栏提纲，右侧为 **深色 · 晴空海蓝 × 素矿石** 外观工作室（2D 调色盘内双色光点自由调节）；支持「外框 + 正文 / 仅外框」双纸感范围切换。

<p align="center">
  <img src="docs/media/showcase-dual-theme.png" width="100%" alt="浅色樱花粉嫩双栏提纲与深色晴空海蓝 2D 调色盘设置界面对比" />
</p>

### 2. 一站式伴读学习三件套（晴空天蓝 · 樱花粉嫩 · 落日暖金）

**双语字幕**（晴空天蓝 × 自动跟随高亮） · **流式视频问答**（樱花粉嫩 × 可点时间戳锚点） · **时间戳笔记**（落日暖金 × 一键标记此刻 + AI 润色）。

<p align="center">
  <img src="docs/media/showcase-study-suite.png" width="100%" alt="三色浅纸展示：晴空天蓝双语字幕、樱花粉嫩流式视频问答与落日暖金时间戳笔记" />
</p>

### 3. 最简模式右键菜单 & 「稿件举报」左侧短胶囊（琥珀暖金）

**右侧停靠与视频下方停靠可分别独立配置 4 档顶栏**（标准 / 合并两行 / 极简单行 / 最简）。下方默认使用**最简无框浅色符号**，右键面板即可直切页签、顶栏形态与功能；收起后极简短胶囊稳稳停靠在「稿件举报」左侧 `14px`，点赞 / 投币 / 收藏 / 转发完全正常。

<p align="center">
  <img src="docs/media/showcase-below-and-capsule.png" width="100%" alt="深色琥珀暖金视频下方最简模式右键快捷菜单与三连栏稿件举报左侧极简短胶囊特写" />
</p>

---

## 30 秒安装

**二选一即可，请勿同时启用油猴版与扩展版。**

| 版本 | 下载入口 | 特点 | 适合人群 |
| :--- | :--- | :--- | :--- |
| **油猴版（推荐）** | [一键安装 `zhenye.user.js`](https://github.com/zjc1772665101-source/Zhenyue/releases/latest/download/zhenye.user.js) | 单文件免解压，内置轻量 `zhenye.meta.js` 自动更新与手动检查更新，支持 `GM_xmlhttpRequest` 无 CORS 阻断 | 已安装 Tampermonkey 5.3+ 的用户 |
| **Chrome / Edge 扩展版** | [下载 `zhenye-v0.9.13.zip`](https://github.com/zjc1772665101-source/Zhenyue/releases/latest) | 原生扩展形态，离线目录加载，设置页支持手动检查更新 | 不想安装脚本管理器的用户 |

1. **油猴版**：点击上方直链，或在 Tampermonkey「管理面板 → 实用工具 → 从文件导入」选择 `zhenye.user.js`。
   - 若 Chrome 未执行脚本，请在 Tampermonkey 扩展详情中开启「允许用户脚本」或浏览器开发者模式。
   - **平滑升级与自动更新**：保持内部名称 `帧页 · 视频阅读台` 与命名空间 `local.zhenye.video-reader` 不变；已接入 `@updateURL`（轻量 `zhenye.meta.js`）与 `@downloadURL`，支持 Tampermonkey 原生自动更新及设置页手动检查更新，无损保留全部设置、API Key 与笔记。
2. **扩展版**：前往 [Releases 页面](https://github.com/zjc1772665101-source/Zhenyue/releases/latest) 下载并解压 `zhenye-v0.9.13.zip`，打开 `chrome://extensions`（或 `edge://extensions`）开启「开发者模式」→「加载已解压的扩展程序」，选择含 `manifest.json` 的目录。

---

## 功能矩阵

| 模块 | 核心能力 |
| :--- | :--- |
| **伴读布局** | 自由悬浮 / 视频下方双向磁吸、原生 120Hz 边界滚轮链（`overflow: clip`）、点击外侧自动最小化、自由位置记忆与滚动避让播放器、极简短胶囊 / 标准标题条双模式、6 页签自定义显隐与排序 |
| **字幕与双语** | 原生字幕拉取、分 P 与轨道切换、自动跟随、点击跳播、关键词搜索、中英双语翻译、隐藏原文、单句解释、复制与导出 |
| **流式 AI 提纲** | 内容概要、关键要点、高密度章节导航、金句摘录（一键存笔记）、单颗紧凑推理胶囊（思考深度 + GPT Fast 极速守卫）、切到提纲页自动生成 |
| **语音转写（ASR）** | 仅在手动触发时下载音轨并直传 Groq Whisper，支持多 Key 池自动轮换与故障冷却、主备音轨回退与超时保护 |
| **视频问答** | 基于字幕的流式严谨问答、可点击 `mm:ss` 跳转、代码复制、可选 Exa / Tavily 联网搜索补充实时资料 |
| **笔记与历史** | 笔记写作区 / 字幕菜单 / 命令面板「一键标记此刻」、AI 润色、行内编辑、分 P / 全视频 / 全部范围切换、本地观看历史与完整备份撤销 |

<details>
<summary><b>展开查看：支持的模型生态、多 Key 池与常用快捷键</b></summary>

- **LLM 接口**：支持任意 OpenAI Compatible / DeepSeek / Anthropic 端点（含本机回环 HTTP）；内置思考等级控制（`off` / `low` / `medium` / `high` / `xhigh` / `max` / `default`），`service_tier: "fast"` 仅对 GPT / OpenAI 推理系列自动开放并支持 400 回退 `priority`。
- **多 API Key 轮换**：LLM 与 Groq Whisper 均支持多把 Key 粘贴拆分去重，遇 `429` 或限流错误自动切换下一把并记录冷却顺序。
- **联网检索**：按需配置 Exa 或 Tavily，问答时清晰区分字幕内观点与网页补充来源。
- **快捷交互**：
  - `Ctrl+K`（macOS `⌘K`）：打开全局命令面板
  - `N`：快捷打开/定位时间戳笔记
  - `Ctrl+Enter`：在笔记写作区快速保存
  - `Esc`：关闭浮层、右键菜单或命令面板
  - 右键最简模式面板：唤出页签与顶栏形态快捷菜单

</details>

---

## 隐私与安全

- **无自有后端、无遥测、无账号体系**：不收集任何浏览记录或使用统计。
- **不读取或导出 B 站 Cookie**：原生字幕与音轨请求仅由浏览器自身会话发起，API Key 仅保存在本机扩展或油猴独立存储中（不写入 B 站 `localStorage`）。
- **备份默认排除密钥**：导出完整数据或设置备份时默认剔除 API Key，支持合并恢复与一键撤销上次恢复。
- 详见 [PRIVACY.md](PRIVACY.md) 与 [SECURITY.md](SECURITY.md)。

---

## 本地开发与测试

```bash
npm install
npm run check            # 静态资源与 60 个 JS 文件语法检查
npm test                 # 核心回归（214 项）、评论与导航测试
npm run test:userscript  # 油猴适配与 AI 通信测试（67 项）
node --test tests/*.test.js

npm run userscript       # 构建 dist/zhenye.user.js 与轻量 dist/zhenye.meta.js
npm run package          # 打包 dist/zhenye-v0.9.13.zip（严格基于 git ls-files 白名单，自动排除 docs/）
```

> 所有展示截图与动图均由真实构建的 `dist/zhenye.user.js` 离线合成拍摄，未调用任何外部模型接口。

---

## 开源协议与致谢

- 本项目基于 **MIT License** 开源，详见 [LICENSE](LICENSE)。
- 上游功能基线致谢 [B-LIPSTICK/bili-digest](https://github.com/B-LIPSTICK/bili-digest)（提交 `4084d9df7c468734efebab7428bc21523dff80ae`），在其字幕提取、ASR、缓存与备份基础上全面重构视觉美学、停靠交互与伴读体验。
- 空间配色、2D 多点调色盘与 128×128 真像素颗粒灵感致谢 [ArcMD](https://github.com/Ciao1019/ArcMD)（MIT）。
- 内置与附带字体（Stack Sans、MiSans）各自保留原许可证文件。
