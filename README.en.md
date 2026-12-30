<div align="center">

<img src="icons/icon256.png" width="76" alt="Zhenyue logo" />

# Zhenyue · 帧阅

**Turn any Bilibili video into a paper-textured, askable, annotatable reading workspace.**

[简体中文](README.md) · **English**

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
  <a href="#install-in-30-seconds">Install</a> ·
  <a href="#interactive-demos">Demos</a> ·
  <a href="#visual-gallery">Gallery</a> ·
  <a href="#feature-matrix">Features</a> ·
  <a href="#privacy--security">Privacy</a> ·
  <a href="#development--testing">Development</a>
</p>

<br />

<img src="docs/media/hero-workspace.png" width="100%" alt="Zhenyue dark-mode reading workspace beside a cinematic video player featuring a moss-olive and ivory-paper two-column outline card" />

<sub>*Read native subtitles and take timestamped notes right away—no sign-up or API key required. Bring your own OpenAI, DeepSeek, or Anthropic-compatible endpoint whenever you want AI features.*</sub>

</div>

<br />

## Why Zhenyue?

- **Instant Reading, Bring Your Own Key**: Native subtitle fetching, click-to-seek, search-and-follow, and local notes work out of the box. Connect any compatible LLM or Groq Whisper only when you need translation, streaming digests, Q&A, or transcription.
- **Paper-Textured Aesthetics**: Inspired by ArcMD, featuring a true 128×128 pixel grain texture, four non-pure-white paper surfaces (Ivory, Sepia, Sage, Stone), and squircle corners (`corner-shape: squircle`) built for calm, long-form reading.
- **Zero-Intrusion Magnetic Docking**: Lives inside an isolated closed Shadow DOM and never mutates Bilibili's Vue-managed DOM. Snap smoothly between a floating side card and a below-player reading pane—folding down into a minimalist mini capsule tucked `14px` to the left of the Report button.
- **Complete Study Workflow**: Bilingual subtitles, chapter outlines, timestamp-cited Q&A, one-click *Mark Moment* notes, a `Ctrl+K` command palette, multi-key failover pools, and local backup with undo.

---

## Interactive Demos

### Floating Card ↔ Below-Player Magnetic Docking & Mini Capsule

Drag the handle toward the zone beneath the player to snap into a clean **Zen reading pane**; collapse it to anchor rigidly `14px` left of the Report button while scrolling; drag away anytime to pop back into a floating card.

<p align="center">
  <img src="docs/media/demo-magnetic-dock.gif" width="92%" alt="Two-way magnetic docking between side card and below-player pane, folding into the toolbar mini capsule" />
</p>

<br />

### Live Paper Studio · End-to-End Study Flow

<table>
  <tr>
    <th width="50%" align="center">ArcMD Color Pad & Paper Grain</th>
    <th width="50%" align="center">Subtitles → Digest → Q&A → Notes → Palette</th>
  </tr>
  <tr>
    <td align="center">
      <img src="docs/media/demo-theme-studio.gif" width="88%" alt="Live switching across Tundra Olive, Sky Blue, Sakura Pink, and Sunset Gold palettes in the 2D gradient studio" />
    </td>
    <td align="center">
      <img src="docs/media/demo-study-flow.gif" width="88%" alt="Sky Blue light-mode study flow across bilingual subtitles, two-column digest, reasoning popover, Q&A, notes, and command palette" />
    </td>
  </tr>
  <tr>
    <td align="center"><sub>Four live moods—Olive Green, Sky Blue, Sakura Pink, and Sunset Gold—with a 1–3 stop 2D gradient pad and pixel grain knob.</sub></td>
    <td align="center"><sub>Sky Blue light-paper walkthrough with a compact single-row digest toolbar and unified reasoning & GPT Fast pill.</sub></td>
  </tr>
</table>

---

## Visual Gallery

### 1. Light & Dark Themes with Two-Stop Gradients

Left: **Light · Sakura Peach × Ivory Paper** two-column outline. Right: **Dark · Sky Ocean × Stone Paper** appearance studio (two-stop handles in the 2D pad) with toggleable *Frame + Body* vs. *Frame Only* grain scope.

<p align="center">
  <img src="docs/media/showcase-dual-theme.png" width="100%" alt="Side-by-side comparison of light Sakura Pink outline card and dark Sky Ocean 2D palette settings" />
</p>

### 2. Bilingual Subtitles, Cited Q&A & Timestamped Notes

**Bilingual Subtitles** (Sky Blue × auto-follow highlight) · **Streaming Q&A** (Sakura Pink × clickable `mm:ss` citations) · **Timestamped Notes** (Sunset Gold × one-click *Mark Moment* & AI polish).

<p align="center">
  <img src="docs/media/showcase-study-suite.png" width="100%" alt="Three-tone light paper triptych: Sky Blue bilingual subtitles, Sakura Pink streaming Q&A, and Sunset Gold timestamped notes" />
</p>

### 3. Zen Context Menu & Toolbar Mini Capsule (Warm Amber)

Configure **4 header layouts independently** for side-docked and below-player modes (*Standard / Merged 2-Row / Ultra 1-Row / Zen*). Below-player defaults to **Zen mode** with subtle frameless icons—right-click anywhere to switch tabs, layouts, or collapse straight into the mini capsule anchored `14px` left of the Report button without blocking Like / Coin / Favorite / Share.

<p align="center">
  <img src="docs/media/showcase-below-and-capsule.png" width="100%" alt="Dark Warm Amber below-player Zen mode right-click context menu and close-up of the mini capsule left of the Report button" />
</p>

---

## Install in 30 Seconds

**Choose one option—do not run both simultaneously.**

| Edition | Download | Highlights | Best For |
| :--- | :--- | :--- | :--- |
| **Userscript (Recommended)** | [Install `zhenye.user.js`](https://github.com/zjc1772665101-source/Zhenyue/releases/latest/download/zhenye.user.js) | Single self-contained file, lightweight `zhenye.meta.js` auto-update & manual update check, CORS-free `GM_xmlhttpRequest` | Tampermonkey 5.3+ users |
| **Chrome / Edge Extension** | [Download `zhenye-v0.9.13.zip`](https://github.com/zjc1772665101-source/Zhenyue/releases/latest) | Native browser extension directory with manual update check in Settings | Users who prefer not to use a script manager |

1. **Userscript**: Click the direct link above, or import `zhenye.user.js` from Tampermonkey (*Dashboard → Utilities → Import from file*).
   - If Chrome does not run userscripts, enable **Allow User Scripts** (or Developer Mode) on Tampermonkey's extension details page.
   - **Seamless Auto-Updates**: The internal name (`帧页 · 视频阅读台`) and namespace (`local.zhenye.video-reader`) remain unchanged; `@updateURL` (lightweight `zhenye.meta.js`) and `@downloadURL` enable native Tampermonkey updates while preserving all settings, API keys, and notes.
2. **Extension**: Download and extract `zhenye-v0.9.13.zip` from [GitHub Releases](https://github.com/zjc1772665101-source/Zhenyue/releases/latest), open `chrome://extensions` (or `edge://extensions`), enable **Developer Mode**, and click **Load unpacked**.

---

## Feature Matrix

| Area | Capabilities |
| :--- | :--- |
| **Layout & Motion** | Two-way magnetic docking, native 120Hz scroll chaining (`overflow: clip`), auto-minimize on outside click, remembered free placement with player collision avoidance, compact/full mini capsule styles, customizable tab visibility & order |
| **Subtitles & Bilingual** | Native track fetching, multi-part switching, auto-follow highlight, click-to-seek, search, bilingual translation, hide-original mode, inline word/sentence explanation, copy & export |
| **Streaming AI Digest** | Summary, key takeaways, dense chapter breakdown, savable key quotes, compact reasoning pill (thinking depth + model-aware GPT Fast guard), optional auto-generation when opening the Digest tab |
| **Whisper ASR** | Manual audio track fetch directly to Groq Whisper with multi-key failover pools, cooldown memory, backup CDN fallback, and strict timeout/size guards |
| **Video Q&A** | Transcript-grounded streaming answers with clickable `mm:ss` timestamps, code copy buttons, and optional Exa / Tavily live web search |
| **Notes & History** | *Mark Moment* from the composer, subtitle menu, or command palette; AI polish; inline editing; per-part / full-video / all-video filters; local watch history; full backup & one-click undo |

<details>
<summary><b>Expand: Supported Providers, Multi-Key Pools & Shortcuts</b></summary>

- **LLM Endpoints**: Any OpenAI-compatible, DeepSeek, or Anthropic API (including loopback local HTTP servers). Supports granular thinking depth (`off` / `low` / `medium` / `high` / `xhigh` / `max` / `default`) and GPT / OpenAI `service_tier: "fast"` with automatic fallback to `priority` on 400 errors.
- **Multi-Key Failover**: Paste multiple keys for both LLM and Groq Whisper—duplicates are stripped automatically, and `429` / rate-limit errors rotate to the next healthy key with cooldown ordering.
- **Live Web Search**: Optional Exa or Tavily integration that clearly separates transcript facts from web citations.
- **Shortcuts**:
  - `Ctrl+K` (`⌘K` on macOS): Open global command palette
  - `N`: Quick jump to timestamped note capture
  - `Ctrl+Enter`: Save note from the editor
  - `Esc`: Dismiss popovers, context menus, or the command palette
  - Right-click in Zen mode: Open quick tab & layout menu

</details>

---

## Privacy & Security

- **No backend, no telemetry, no accounts**: Zero analytics or usage tracking.
- **No Bilibili cookie harvesting**: Official subtitle/audio requests ride on your browser's own session; API keys stay strictly inside extension or Tampermonkey private storage (never written to Bilibili `localStorage`).
- **Keys excluded by default in backups**: Full data and settings exports omit API keys unless explicitly opted in, with merge-safe restore and one-click undo.
- See [PRIVACY.md](PRIVACY.md) and [SECURITY.md](SECURITY.md) for details.

---

## Development & Testing

```bash
npm install
npm run check            # Static asset & 60-file JS syntax checks
npm test                 # Core regression (214 tests), comments & navigation suites
npm run test:userscript  # Userscript adapter & AI protocol suite (67 tests)
node --test tests/*.test.js

npm run userscript       # Build dist/zhenye.user.js and lightweight dist/zhenye.meta.js
npm run package          # Package dist/zhenye-v0.9.13.zip (strict git ls-files allowlist; excludes docs/)
```

> All screenshots and GIFs were captured directly from the real built `dist/zhenye.user.js` bundle using synthetic offline media and fixtures—zero external API calls were made.

---

## License & Acknowledgements

- Licensed under the **MIT License** — see [LICENSE](LICENSE).
- Feature baseline built upon [B-LIPSTICK/bili-digest](https://github.com/B-LIPSTICK/bili-digest) (commit `4084d9df7c468734efebab7428bc21523dff80ae`), redesigned from the ground up for paper-textured reading and magnetic companion ergonomics.
- Spatial palettes, 2D gradient pad, and 128×128 pixel grain texture inspired by [ArcMD](https://github.com/Ciao1019/ArcMD) (MIT).
- Bundled fonts (Stack Sans, MiSans) retain their original license files.
