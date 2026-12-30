import { createTranscriptDesk } from "./lib/zhenye-transcript.js";
import { setupDesk } from "./lib/zhenye-desk.js";
import { setupInteractiveFx } from "./lib/zhenye-fx.js";
import {
  ARCMD_SPACES,
  ARCMD_PAPERS,
  ARCMD_PRESET_PAGES,
  DEFAULT_SPACE_ID,
  DEFAULT_PAPER_ID,
  DEFAULT_ARC_INTENSITY,
  DEFAULT_ARC_NOISE,
  DEFAULT_ARC_GRAIN_MODE,
  normalizeGrainMode,
  clamp01,
  normalizeCustomColors,
  hexToPadPoint,
  padPointToHex,
  shiftHexHue,
  getArcSpace,
  getArcPaper,
  applyArcSpaceTheme,
} from "./lib/arcmd-theme.js";
/**
 * Bili Digest Plus 本地增强版侧边栏主脚本 (v0.5.5)。
 *
 * 关键特性与防护机制：
 * 1. 严格的异步请求代次校验 (Request Token) 与 bvid/cid 身份比对，杜绝跨视频/分 P 竞态；
 * 2. 视频分 P 列表加载 (loadParts) 与精准上下文解析；
 * 3. 字幕智能自动跟随：区分程序滚动与真实用户滚动，提供恢复跟随悬浮胶囊；
 * 4. 字幕中英双语搜索高亮与 Enter/Shift+Enter 上下跳转；
 * 5. 单句多功能操作栏（解释/复制/存笔记/复制链接）；
 * 6. AI 概览：分步骨架屏状态流转与播放章节实时动态高亮；
 * 7. AI 对话：Prompt 快捷提问词、流式代码复制与时间戳跳播事件委托、重新回答功能；
 * 8. 笔记工作流：AI 润色接线、行内原位编辑（Ctrl+Enter/Esc）、搜索过滤、多维排序、跨视频跳播；
 * 9. 设置与排版：5 大手风琴动态 Badge、字体搜索过滤、12–30px 范围即时预览；
 * 10. 完备的键盘与屏幕阅读器无障碍（/ 快捷键、Tab Roving Tabindex、aria-live、焦点环）。
 */

import {
  findActiveSegmentIndex,
  searchSegments,
  highlightTextHtml,
  findActiveChapterIndex,
  buildBiliVideoUrl,
} from "./lib/transcript-util.js";
import { renderMarkdown, escapeHtml } from "./lib/markdown.js";
import {
  buildMarkdown,
  buildChatMarkdown,
  buildOverviewMarkdown,
  buildNotesMarkdown,
} from "./lib/export.js";
import {
  THINKING_LEVELS,
  AI_SERVICE_TIERS,
  supportsFastServiceTier,
  normalizeProviderConfig,
  requestAiCompletionStream,
  parseLooseJson,
} from "./lib/ai.js";
import {
  isSafeGithubReleaseUrl,
  RELEASES_PAGE_URL,
} from "./lib/update-check.js";
import { parseApiKeyList, formatApiKeyList } from "./lib/key-pool.js";
import {
  WEB_SEARCH_PROVIDERS,
  normalizeWebSearchConfig,
  buildWebSearchQuery,
  formatWebSearchContext,
  isSafeHttpUrl,
  searchWebWithProvider,
} from "./lib/web-search.js";
import {
  compactTranscriptForOverview,
  validChapterCount,
  minChaptersForSegments,
  normalizeOverviewData,
  extractStreamingOverviewPreview,
} from "./lib/overview.js";
import {
  TYPOGRAPHY_DEFAULTS,
  applyTypographySettings,
  filterFontOptions,
  getFontOptions,
  normalizeShowBrandText,
  normalizeTypographySettings,
  requestLocalFontList,
} from "./lib/typography.js";
import { createSettingsBackup, parseSettingsBackup } from "./lib/settings-transfer.js";
import {
  NAV_TAB_IDS,
  NAV_TAB_LABELS,
  NAVIGATION_DEFAULTS,
  normalizeNavigationSettings,
  visibleNavigationTabs,
} from "./lib/navigation.js";

const DEBUG = false;
const debugLog = (...args) => {
  if (DEBUG) console.log("[BiliDigest Sidepanel]", ...args);
};

const EMPTY_GLYPHS = {
  video: '<svg class="empty-glyph" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 3.5l4 3 4-3"/></svg>',
  mute: '<svg class="empty-glyph" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z"/><line x1="16" y1="9" x2="20" y2="15"/><line x1="20" y1="9" x2="16" y2="15"/></svg>',
  lock: '<svg class="empty-glyph" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  overview: '<svg class="empty-glyph" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/><line x1="10" y1="12" x2="17" y2="12"/><line x1="10" y1="15" x2="14" y2="15"/></svg>',
  notes: '<svg class="empty-glyph" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10L4 20z"/><line x1="14.5" y1="6.5" x2="17.5" y2="9.5"/></svg>',
  chat: '<svg class="empty-glyph" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.4-.66L3 21l1.66-5.09A8.38 8.38 0 0 1 4 11.5 8.5 8.5 0 0 1 12.5 3 8.38 8.38 0 0 1 21 11.5z"/><circle cx="8.5" cy="11.5" r="0.85" fill="currentColor"/><circle cx="12.5" cy="11.5" r="0.85" fill="currentColor"/><circle cx="16.5" cy="11.5" r="0.85" fill="currentColor"/></svg>',
};

const state = {
  video: null,
  currentTime: 0,
  segments: [],
  tracks: [],
  track: null,
  pages: [],
  mode: "original",
  hideOriginal: false,
  translations: [],
  translating: false,
  asrGenerating: false,
  overview: null,
  overviewMetaText: "",
  overviewMetaShort: "",
  overviewGenerating: false,
  overviewAbortController: null,
  chatAbortController: null,
  settings: {
    aiApiKey: "",
    aiBaseUrl: "",
    aiModel: "",
    asrGroqApiKey: "",
    asrModel: "whisper-large-v3",
    asrLanguage: "auto",
    webSearchProvider: "exa",
    webSearchApiKey: "",
    webSearchBaseUrl: "",
    webSearchMaxResults: 5,
    chatWebSearchEnabled: false,
    targetLanguage: "English",
    customLanguage: "",
    thinkingLevel: "off",
    serviceTier: "default",
    headerLayoutMode: "ultra",
    cardHeaderLayoutMode: "ultra",
    belowHeaderLayoutMode: "zen",
    belowMiniAnchor: "toolbar-after",
    belowMiniOffset: { x: 0, y: 0 },
    arcGrainMode: "all",
    autoOverviewOnOpen: false,
    autoOverviewOnTabSwitch: true,
    autoMinimizeOnOutsideClick: true,
    miniCapsuleStyle: "compact",
    miniScrollBehavior: "fixed",
    belowMinimizeTarget: "slot",
    dragDockMagnet: true,
    cardFoldPolicy: "remember",
    belowFoldPolicy: "remember",
    overviewDensity: "compact",
    showMarkButton: false,
    showBrandText: true,
    transcriptAutoFollow: true,
    commentsTabOptIn: false,
    ...NAVIGATION_DEFAULTS,
    ...TYPOGRAPHY_DEFAULTS,
  },
  settingsLoaded: false,
  pendingAutoOverview: false,
  autoOverviewAttemptedKey: "",
  lastOpenedVideoKey: "",
  companionPlacement: document.documentElement.dataset.placement === "below" ? "below" : "card",
  zenPeek: false,
  quickMarkSaving: false,
  transcriptLoading: false,
  notes: [],
  notesScope: "current",
  notesSort: "timestamp",
  notesSearchQuery: "",
  editingNoteId: null,
  noteSeconds: 0,
  deleteConfirmNoteId: null,
  deleteConfirmTimer: null,
  chatMessages: [],
  chatLoaded: false,
  chatSending: false,
  currentTab: "transcript",
  navigationStartupApplied: false,
  navigationSaveSequence: 0,

  // 宿主标签页绑定
  hostTabId: location.protocol==="chrome-extension:" ? (Number(new URLSearchParams(location.search).get("host")) || null) : null,
  hostWindowId: null,

  // 历史视频切换与浏览
  // 历史视频切换与浏览
  historyItems: [],
  historySearchQuery: "",
  isBrowsingHistory: false,
  lastFocusedElBeforeDrawer: null,
  lastFocusedElBeforeExplain: null,

  // 异步竞态代次防护
  viewToken: 0,
  transcriptReqToken: 0,
  asrReqToken: 0,
  overviewReqToken: 0,
  chatReqToken: 0,
  notesReqToken: 0,
  translationReqToken: 0,
  explainReqToken: 0,
  polishReqToken: 0,

  // 字幕搜索与自动跟随
  searchOpen: false,
  searchQuery: "",
  searchMatches: [],
  currentMatchIndex: -1,
  activeSegmentIndex: -1,
  autoFollowPausedByUser: false,
  isProgrammaticScroll: false,
  userInteracting: false,
  userInteractTimer: null,
  activeChapterIndex: -1,
  lastHistoryWriteAt: 0,
  lastHistoryWriteSeconds: 0,
  lastHistoryWriteTarget: "",
};

// ============================================================
// DOM 引用
// ============================================================

const $ = (id) => document.getElementById(id);

const desk = setupDesk(document);
const fx = setupInteractiveFx(document, window);
const preferencesWindow = location.protocol === "chrome-extension:" && location.hash === "#preferences";
if (preferencesWindow) document.documentElement.classList.add("zy-standalone");
const videoTitleEl = $("videoTitle");
const videoMetaEl = $("videoMeta");
const themeToggleBtn = $("themeToggleBtn");
const commandPaletteBtn = $("commandPaletteBtn");
const videoTimeIndicator = $("videoTimeIndicator");
const readingProgressFill = $("readingProgressFill");
const historyBtn = $("historyBtn");
const historyBanner = $("historyBanner");
const historyBannerTitle = $("historyBannerTitle");
const exitHistoryBtn = $("exitHistoryBtn");
const historyDrawer = $("historyDrawer");
const historyTotalBadge = $("historyTotalBadge");
const clearHistoryBtn = $("clearHistoryBtn");
const closeHistoryBtn = $("closeHistoryBtn");
const historySearchInput = $("historySearchInput");
const historyList = $("historyList");
const toastEl = $("toast");
const toastTextEl = $("toastText");
const toastActionBtn = $("toastActionBtn");

// 字幕相关 DOM
const partSelect = $("partSelect");
const trackSelect = $("trackSelect");
const hideOriginalBtn = $("hideOriginalBtn");
const searchToggleBtn = $("searchToggleBtn");
const autoFollowBtn = $("autoFollowBtn");
const translateBtn = $("translateBtn");
const copyTranscriptBtn = $("copyTranscriptBtn");
const exportBtn = $("exportBtn");
const exportWithOverviewBtn = $("exportWithOverviewBtn");
const refreshBtn = $("refreshBtn");
const transcriptStatusEl = $("transcriptStatus");
const translationTrackEl = $("translationTrack");
const translationFillEl = $("translationFill");
const segmentsEl = $("segments");
const resumeFollowPill = $("resumeFollowPill");
const resumeFollowText = $("resumeFollowText");

// 搜索栏 DOM
const transcriptSearchContainer = $("transcriptSearchContainer");
const transcriptSearchInput = $("transcriptSearchInput");
const transcriptMatchCount = $("transcriptMatchCount");
const searchPrevBtn = $("searchPrevBtn");
const searchNextBtn = $("searchNextBtn");
const searchCloseBtn = $("searchCloseBtn");
const transcriptSearchEmpty = $("transcriptSearchEmpty");
const transcriptSearchClearBtn = $("transcriptSearchClearBtn");
const transcriptSearchSuggestions = $("transcriptSearchSuggestions");
const chatContextPill = $("chatContextPill");
const arcWorkspace = document.querySelector(".arc-workspace");
const sidebarToggleBtn = $("sidebarToggleBtn");
const arcPinnedBtn = $("arcPinnedBtn");
const arcIntensityRange = $("arcIntensityRange");
const arcNoiseRange = $("arcNoiseRange");
const arcWaveSlider = $("arcWaveSlider");
const arcWavePath = $("arcWavePath");
const arcWaveThumb = $("arcWaveThumb");
const arcNoiseDial = $("arcNoiseDial");
const arcDialRing = $("arcDialRing");
const arcNoiseKnob = $("arcNoiseKnob");
const arcColorPad = $("arcColorPad");
const arcColorRemoveBtn = $("arcColorRemoveBtn");
const arcColorAddBtn = $("arcColorAddBtn");
const arcPresetPrevBtn = $("arcPresetPrevBtn");
const arcPresetSwatches = $("arcPresetSwatches");
const arcPresetNextBtn = $("arcPresetNextBtn");
const arcPresetPageName = $("arcPresetPageName");
const overviewTabEl = $("tab-overview");
const overviewFastModeBtn = $("overviewFastModeBtn");
const overviewInferWrap = $("overviewInferWrap");
const overviewInferBtn = $("overviewInferBtn");
const overviewInferLabel = $("overviewInferLabel");
const overviewInferPopover = $("overviewInferPopover");
const overviewInferDivider = $("overviewInferDivider");
const overviewToolbarActions = $("overviewToolbarActions");
const chatFastModeBtn = $("chatFastModeBtn");
const autoOverviewOnOpenCheckbox = $("autoOverviewOnOpenCheckbox");
const autoOverviewOnTabSwitchCheckbox = $("autoOverviewOnTabSwitchCheckbox");
const autoOverviewOnTabSwitchQuickCheckbox = $("autoOverviewOnTabSwitchQuickCheckbox");
const autoOverviewQuickCheckbox = $("autoOverviewQuickCheckbox");
const autoMinimizeQuickCheckbox = $("autoMinimizeQuickCheckbox");
const dragDockMagnetQuickCheckbox = $("dragDockMagnetQuickCheckbox");
const cardFoldPolicySelect = $("cardFoldPolicySelect");
const belowFoldPolicySelect = $("belowFoldPolicySelect");
const belowMiniAnchorSelect = $("belowMiniAnchorSelect");
const zyContextMenuEl = $("zyContextMenu");
const startupModuleQuickSelect = $("startupModuleQuickSelect");
const quickNavOrderList = $("quickNavOrderList");
const quickNavResetBtn = $("quickNavResetBtn");
const serviceTierFieldWrap = $("serviceTierFieldWrap");
const serviceTierUnsupportedHint = $("serviceTierUnsupportedHint");
const zyUltraNavSlot = $("zyUltraNavSlot");
const zyMergedActions = $("zyMergedActions");
const zyUltraGlobalBar = $("zyUltraGlobalBar");
const compactBilingualBtn = $("compactBilingualBtn");
const navTabsEl = document.querySelector(".tabs");
const transcriptToolbarEl = document.querySelector("#tab-transcript .panel-toolbar");
const transcriptToolbarActionsEl = document.querySelector("#tab-transcript .toolbar-actions");
const overviewToolbarEl = document.querySelector("#tab-overview .overview-toolbar");
const overviewToolbarLeftEl = document.querySelector("#tab-overview .overview-toolbar-left");
const chatToolbarEl = document.querySelector("#tab-chat .panel-toolbar");
const chatToolbarActionsEl = document.querySelector("#tab-chat .toolbar-actions");
const overviewDensitySelect = $("overviewDensitySelect");

// 概览相关 DOM
const generateOverviewBtn = $("generateOverviewBtn");
const overviewToolbarIndex = $("overviewToolbarIndex");
const overviewToolbarProgress = $("overviewToolbarProgress");
const overviewThinkingSelect = $("overviewThinkingSelect");
const regenerateOverviewBtn = $("regenerateOverviewBtn");
const exportOverviewBtn = $("exportOverviewBtn");
const overviewStatusEl = $("overviewStatus");
const overviewSkeleton = $("overviewSkeleton");
const overviewSkeletonStatus = $("overviewSkeletonStatus");
const overviewContentEl = $("overviewContent");

// 笔记相关 DOM
const noteTextEl = $("noteText");
const noteTimeChipEl = $("noteTimeChip");
const noteCharCountEl = $("noteCharCount");
const quickMarkNoteBtn = $("quickMarkNoteBtn");
const transcriptMarkBtn = $("transcriptMarkBtn");
const polishNoteBtn = $("polishNoteBtn");
const saveNoteBtn = $("saveNoteBtn");
const notesSortSelect = $("notesSortSelect");
const exportNotesBtn = $("exportNotesBtn");
const notesSearchInput = $("notesSearchInput");
const notesStatusEl = $("notesStatus");
const notesListEl = $("notesList");

// 对话相关 DOM
const regenerateChatBtn = $("regenerateChatBtn");
const exportChatBtn = $("exportChatBtn");
const clearChatBtn = $("clearChatBtn");
const chatStatusEl = $("chatStatus");
const chatMessagesEl = $("chatMessages");
const chatQuickPrompts = $("chatQuickPrompts");
const chatWebSearchBtn = $("chatWebSearchBtn");
const chatThinkingSelect = $("chatThinkingSelect");
const chatInput = $("chatInput");
const sendChatBtn = $("sendChatBtn");

// 设置相关 DOM
const aiConfigBadge = $("aiConfigBadge");
const groqConfigBadge = $("groqConfigBadge");
const webSearchConfigBadge = $("webSearchConfigBadge");
const navigationConfigBadge = $("navigationConfigBadge");
const typographyConfigBadge = $("typographyConfigBadge");
const translationConfigBadge = $("translationConfigBadge");

const apiKeyInput = $("apiKeyInput");
const toggleKeyBtn = $("toggleKeyBtn");
const aiKeyCountHint = $("aiKeyCountHint");
const toggleAiBackupKeysBtn = $("toggleAiBackupKeysBtn");
const aiBackupKeysWrap = $("aiBackupKeysWrap");
const aiBackupKeysInput = $("aiBackupKeysInput");
const baseUrlInput = $("baseUrlInput");
const modelSelect = $("modelSelect");
const modelInput = $("modelInput");
const thinkingLevelSelect = $("thinkingLevelSelect");
const serviceTierSelect = $("serviceTierSelect");
const listModelsBtn = $("listModelsBtn");
const testKeyBtn = $("testKeyBtn");
const modelListHint = $("modelListHint");
const keyTestResultEl = $("keyTestResult");

const asrGroqApiKeyInput = $("asrGroqApiKeyInput");
const toggleAsrKeyBtn = $("toggleAsrKeyBtn");
const asrKeyCountHint = $("asrKeyCountHint");
const toggleAsrBackupKeysBtn = $("toggleAsrBackupKeysBtn");
const asrGroqBackupKeysWrap = $("asrGroqBackupKeysWrap");
const asrGroqBackupKeysInput = $("asrGroqBackupKeysInput");
const asrModelSelect = $("asrModelSelect");
const asrLanguageSelect = $("asrLanguageSelect");
const testAsrBtn = $("testAsrBtn");
const asrTestResultEl = $("asrTestResult");

const accordionWebSearch = $("accordionWebSearch");
const webSearchProviderSelect = $("webSearchProviderSelect");
const webSearchApiKeyInput = $("webSearchApiKeyInput");
const toggleWebSearchKeyBtn = $("toggleWebSearchKeyBtn");
const webSearchBaseUrlInput = $("webSearchBaseUrlInput");
const webSearchMaxResultsSelect = $("webSearchMaxResultsSelect");
const testWebSearchBtn = $("testWebSearchBtn");
const webSearchTestResultEl = $("webSearchTestResult");

const targetLanguageSelect = $("targetLanguageSelect");
const customLanguageInput = $("customLanguageInput");
const customLanguageGroup = $("customLanguageGroup");
const saveSettingsBtn = $("saveSettingsBtn");
const savedHint = $("savedHint");
const openFullOptionsBtn = $("openFullOptionsBtn");
const currentVersionText = $("currentVersionText");
const checkUpdateBtn = $("checkUpdateBtn");
const updateCheckResult = $("updateCheckResult");
const navLayoutList = $("navLayoutList");
const navDefaultTabSelect = $("navDefaultTabSelect");
const navRememberLastTabCheckbox = $("navRememberLastTabCheckbox");
const navResetLayoutBtn = $("navResetLayoutBtn");
const navLayoutStatus = $("navLayoutStatus");

// 侧栏排版控制器
const readingFontPresetSelect = $("readingFontPresetSelect");
const readingFontSizeRange = $("readingFontSizeRange");
const readingFontSizeOutput = $("readingFontSizeOutput");
const readingLineHeightRange = $("readingLineHeightRange");
const readingLineHeightOutput = $("readingLineHeightOutput");
const readingLetterSpacingRange = $("readingLetterSpacingRange");
const readingLetterSpacingOutput = $("readingLetterSpacingOutput");
const interfaceFontPresetSelect = $("interfaceFontPresetSelect");
const codeFontPresetSelect = $("codeFontPresetSelect");
const brandFontSizeRange = $("brandFontSizeRange");
const brandFontSizeOutput = $("brandFontSizeOutput");
const titleFontSizeRange = $("titleFontSizeRange");
const titleFontSizeOutput = $("titleFontSizeOutput");
const navigationFontSizeRange = $("navigationFontSizeRange");
const navigationFontSizeOutput = $("navigationFontSizeOutput");
const controlFontSizeRange = $("controlFontSizeRange");
const controlFontSizeOutput = $("controlFontSizeOutput");
const overviewButtonFontSizeRange = $("overviewButtonFontSizeRange");
const overviewButtonFontSizeOutput = $("overviewButtonFontSizeOutput");
const videoActionButtonSizeRange = $("videoActionButtonSizeRange");
const videoActionButtonSizeOutput = $("videoActionButtonSizeOutput");
const metaFontSizeRange = $("metaFontSizeRange");
const metaFontSizeOutput = $("metaFontSizeOutput");
const codeFontSizeRange = $("codeFontSizeRange");
const codeFontSizeOutput = $("codeFontSizeOutput");
const fontSearchInput = $("fontSearchInput");
const fontSearchStatus = $("fontSearchStatus");
const readLocalFontsBtn = $("readLocalFontsBtn");
const localFontsStatus = $("localFontsStatus");
const showMarkButtonCheckbox = $("showMarkButtonCheckbox");
const showBrandTextCheckbox = $("showBrandTextCheckbox");
const transcriptAutoFollowCheckbox = $("transcriptAutoFollowCheckbox");
const resetTypographyBtn = $("resetTypographyBtn");
const typographyStatus = $("typographyStatus");

// 设置导入导出与缓存
const includeApiKeyExportCheckbox = $("includeApiKeyExportCheckbox");
const exportSettingsBtn = $("exportSettingsBtn");
const importSettingsBtn = $("importSettingsBtn");
const settingsImportFile = $("settingsImportFile");
const settingsTransferStatus = $("settingsTransferStatus");
const clearCacheBtn = $("clearCacheBtn");

// 逐句解释浮层
const explainSheetEl = $("explainSheet");
const explainOriginalEl = $("explainOriginal");
const explainResultEl = $("explainResult");
const closeExplainBtn = $("closeExplainBtn");

const regionTypographyControls = [
  ["transcript", $("transcriptFontPresetSelect"), $("transcriptFontSizeRange"), $("transcriptFontSizeOutput")],
  ["overview", $("overviewFontPresetSelect"), $("overviewFontSizeRange"), $("overviewFontSizeOutput")],
  ["notes", $("notesFontPresetSelect"), $("notesFontSizeRange"), $("notesFontSizeOutput")],
  ["chat", $("chatFontPresetSelect"), $("chatFontSizeRange"), $("chatFontSizeOutput")],
  ["settings", $("settingsFontPresetSelect"), $("settingsFontSizeRange"), $("settingsFontSizeOutput")],
];

const fontSelects = [
  readingFontPresetSelect,
  interfaceFontPresetSelect,
  codeFontPresetSelect,
  ...regionTypographyControls.map(([, select]) => select),
];
const localFontEntries = [];

// ============================================================
// 基础工具与通信
// ============================================================

function isCurrentTarget(expected, tokenKey = null) {
  if (!state.video) return false;
  if (expected.viewToken !== undefined && expected.viewToken !== state.viewToken) return false;
  if (expected.bvid && expected.bvid !== state.video.bvid) return false;
  if (expected.page !== undefined && Number(expected.page || 1) !== Number(state.video.page || 1)) return false;
  if (expected.cid !== undefined && expected.cid > 0 && state.video.cid > 0 && Number(expected.cid) !== Number(state.video.cid)) return false;
  if (tokenKey && expected.token !== undefined && state[tokenKey] !== expected.token) return false;
  return true;
}

function cancelPendingRequests() {
  ++state.viewToken;
  ++state.transcriptReqToken;
  ++state.asrReqToken;
  ++state.overviewReqToken;
  ++state.chatReqToken;
  ++state.translationReqToken;
  ++state.notesReqToken;
  ++state.explainReqToken;
  ++state.polishReqToken;

  if (state.overviewAbortController) {
    state.overviewAbortController.abort();
    state.overviewAbortController = null;
  }
  if (state.chatAbortController) {
    state.chatAbortController.abort();
    state.chatAbortController = null;
  }

  state.overviewGenerating = false;
  state.asrGenerating = false;
  state.chatSending = false;
  state.translating = false;
  state.explaining = false;
  state.polishing = false;

  if (generateOverviewBtn) {
    generateOverviewBtn.disabled = false;
    generateOverviewBtn.textContent = "生成 AI 概览";
  }
  if (overviewToolbarProgress) {
    overviewToolbarProgress.textContent = "";
    overviewToolbarProgress.classList.add("hidden");
  }
  if (regenerateOverviewBtn) {
    regenerateOverviewBtn.disabled = false;
    regenerateOverviewBtn.classList.remove("spinning");
  }
  syncOverviewToolbarState();
  if (overviewSkeleton) overviewSkeleton.classList.add("hidden");
  if (overviewContentEl) overviewContentEl.classList.remove("hidden");
  if (translationTrackEl) translationTrackEl.classList.add("hidden");
  if (sendChatBtn) {
    sendChatBtn.disabled = false;
    sendChatBtn.textContent = "发送";
    sendChatBtn.classList.remove("is-stopping");
  }
  if (polishNoteBtn) polishNoteBtn.disabled = false;
  updateTranslateButton();
}

function secondsToTimestamp(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

const HISTORY_WRITE_DISTANCE_SECONDS = 5;
const HISTORY_WRITE_INTERVAL_MS = 10_000;

function getHistoryWriteTarget(video = state.video) {
  if (!video?.bvid) return "";
  return `${video.bvid}:${Number(video.page || 1)}:${Number(video.cid) || 0}`;
}

function resetHistoryWriteBookkeeping(video = state.video) {
  state.lastHistoryWriteTarget = getHistoryWriteTarget(video);
  state.lastHistoryWriteSeconds = Number(video?.currentTime) || 0;
  state.lastHistoryWriteAt = Date.now();
}

function maybeRecordHistoryPlayback(currentTime, expected) {
  if (!isCurrentTarget(expected)) return;
  const target = getHistoryWriteTarget();
  if (!target) return;

  const now = Date.now();
  const targetChanged = state.lastHistoryWriteTarget !== target;
  const movedEnough = targetChanged || Math.abs(currentTime - state.lastHistoryWriteSeconds) >= HISTORY_WRITE_DISTANCE_SECONDS;
  const waitedEnough = targetChanged || now - state.lastHistoryWriteAt >= HISTORY_WRITE_INTERVAL_MS;
  // 同一视频只有“确实移动过”且“距离上次写入达到时间阈值”才落盘。
  // 目标切换仍立即写入，避免 500ms 播放轮询把历史存储变成高频后台任务。
  if (!targetChanged && (!movedEnough || !waitedEnough)) return;

  // 先更新 bookkeeping，再发请求，避免 500ms 轮询在请求未返回时重复写入。
  state.lastHistoryWriteTarget = target;
  state.lastHistoryWriteSeconds = currentTime;
  state.lastHistoryWriteAt = now;
  send("recordHistory", { video: { ...state.video, currentTime } }).catch(() => {});
}

async function send(action, payload = {}) {
  const response = await chrome.runtime.sendMessage({ action, ...payload });
  if (!response || response.success === false) {
    throw new Error(response?.error || "请求失败");
  }
  return response;
}

async function getVideoTab() {
  const isVideoPage = (url) => /^https:\/\/(www\.)?bilibili\.com\/video\//i.test(url || "");

  // 1. 优先复用已绑定的宿主标签页（防止多窗口或点击侧栏导致串页）
  if (state.hostTabId) {
    try {
      const boundTab = await chrome.tabs.get(state.hostTabId);
      if (boundTab && isVideoPage(boundTab.url)) {
        return boundTab;
      }
    } catch {
      state.hostTabId = null;
    }
  }

  // Detached desks are pinned to the opening video; do not select another open video if it closes.
  if (location.protocol==="chrome-extension:" && new URLSearchParams(location.search).has("host")) return null;
  // 2. 最后聚焦窗口的活动标签
  try {
    const activeTabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const focused = activeTabs.find((t) => isVideoPage(t.url));
    if (focused) {
      state.hostTabId = focused.id;
      state.hostWindowId = focused.windowId;
      return focused;
    }
  } catch {}

  // 3. 当前窗口的活动标签
  try {
    const currentTabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const cur = currentTabs.find((t) => isVideoPage(t.url));
    if (cur) {
      state.hostTabId = cur.id;
      state.hostWindowId = cur.windowId;
      return cur;
    }
  } catch {}

  // 4. 优先精确查询相同窗口的 B站视频标签页（遵循窗口隔离与最小权限）
  if (state.hostWindowId) {
    try {
      const windowTabs = await chrome.tabs.query({
        windowId: state.hostWindowId,
        url: "*://*.bilibili.com/video/*",
      });
      if (windowTabs && windowTabs.length > 0) {
        const target = windowTabs.find((t) => t.active) || windowTabs[0];
        state.hostTabId = target.id;
        return target;
      }
    } catch {}
  }

  // 5. 跨窗口 fallback 查询 B站视频标签页
  try {
    const biliTabs = await chrome.tabs.query({ url: "*://*.bilibili.com/video/*" });
    if (biliTabs && biliTabs.length > 0) {
      const target = biliTabs.find((t) => t.active) || biliTabs[0];
      state.hostTabId = target.id;
      state.hostWindowId = target.windowId;
      return target;
    }
  } catch {}

  return null;
}

async function sendToTab(action, payload = {}) {
  const tab = await getVideoTab();
  if (!tab?.id) throw new Error("未找到 B站视频标签页");
  const response = await chrome.tabs.sendMessage(tab.id, { action, ...payload });
  if (!response) throw new Error("视频页没有响应，请刷新视频页后重试");
  if (response.success === false) {
    throw new Error(response.error || "视频页操作失败");
  }
  return response;
}

async function seekTo(seconds) {
  const sec = Math.max(0, Number(seconds) || 0);
  if (state.isBrowsingHistory && state.video?.bvid) {
    try {
      const activeTab = await getVideoTab();
      const ctx = activeTab?.id ? await chrome.tabs.sendMessage(activeTab.id, { action: "getVideoContext" }).catch(() => null) : null;
      if (!ctx || ctx.bvid !== state.video.bvid || Number(ctx.page || 1) !== Number(state.video.page || 1)) {
        const url = buildBiliVideoUrl(state.video.bvid, state.video.page, sec);
        try {
          const newTab = await chrome.tabs.create({ url });
          if (newTab?.id) {
            state.hostTabId = newTab.id;
            state.hostWindowId = newTab.windowId;
          }
        } catch {
          window.open(url, "_blank");
        }
        showToast("已在新标签页打开该历史视频并跳转播放");
        return;
      }
    } catch {
      const url = buildBiliVideoUrl(state.video.bvid, state.video.page, sec);
      try {
        const newTab = await chrome.tabs.create({ url });
        if (newTab?.id) {
          state.hostTabId = newTab.id;
          state.hostWindowId = newTab.windowId;
        }
      } catch {
        window.open(url, "_blank");
      }
      return;
    }
  }

  try {
    await sendToTab("seekTo", { seconds: sec });
  } catch (err) {
    debugLog("seekTo 错误", err.message);
  }
}

let toastTimer = null;
let toastActionHandler = null;
function showToast(text, kind = "info", { actionLabel = "", onAction = null, duration = 2600 } = {}) {
  if (toastTextEl) toastTextEl.textContent = text;
  else toastEl.textContent = text;
  toastActionHandler = typeof onAction === "function" ? onAction : null;
  if (toastActionBtn) {
    if (actionLabel && toastActionHandler) {
      toastActionBtn.textContent = actionLabel;
      toastActionBtn.classList.remove("hidden");
    } else {
      toastActionBtn.classList.add("hidden");
    }
  }
  const hasAction = Boolean(actionLabel && toastActionHandler);
  if (hasAction) {
    toastEl.style.setProperty("--toast-duration", `${Math.max(800, duration)}ms`);
    toastEl.className = `toast show has-timer${kind === "error" ? " error" : ""}`;
  } else {
    toastEl.className = `toast show${kind === "error" ? " error" : ""}`;
  }
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.className = "toast";
    toastActionHandler = null;
    toastActionBtn?.classList.add("hidden");
  }, duration);
}

toastActionBtn?.addEventListener("click", () => {
  const fn = toastActionHandler;
  toastActionHandler = null;
  if (toastTimer) clearTimeout(toastTimer);
  toastEl.className = "toast";
  toastActionBtn.classList.add("hidden");
  fn?.();
});

function setProgress(percent) {
  translationFillEl.style.width = `${Math.max(0, Math.min(100, percent))}%`;
}

function updateReadingProgress() {
  if (!readingProgressFill) return;
  const activePanel = document.querySelector(".panel.active");
  const scroller =
    state.currentTab === "transcript"
      ? segmentsEl
      : state.currentTab === "chat"
        ? chatMessagesEl
        : state.currentTab === "comments"
          ? document.getElementById("commentsList")
          : activePanel;
  let ratio = 0;
  if (scroller && scroller.scrollHeight > scroller.clientHeight + 24) {
    ratio = scroller.scrollTop / Math.max(1, scroller.scrollHeight - scroller.clientHeight);
  } else if (state.currentTab === "transcript" && state.segments.length && state.activeSegmentIndex >= 0) {
    ratio = (state.activeSegmentIndex + 1) / state.segments.length;
  }
  readingProgressFill.style.transform = `scaleX(${Math.max(0, Math.min(1, ratio)).toFixed(4)})`;
}

function effectiveTargetLanguage() {
  if (state.settings.targetLanguage === "custom") {
    return state.settings.customLanguage || "English";
  }
  return state.settings.targetLanguage;
}

const INK_THEMES = ARCMD_SPACES.map((s) => [s.id, s.name]);
const INK_THEME_IDS = new Set(INK_THEMES.map(([id]) => id));

let currentSpaceId = DEFAULT_SPACE_ID;
let currentPaperId = DEFAULT_PAPER_ID;
let customColors = [];
let activeColorHandleIndex = 0;
let currentPresetPageIdx = 1;
let arcIntensity = DEFAULT_ARC_INTENSITY;
let arcNoise = DEFAULT_ARC_NOISE;
let arcGrainMode = DEFAULT_ARC_GRAIN_MODE;
let lastPreferredFastTier = "fast";
let activeDetectPromise = null;

function getPadColors() {
  if (customColors.length > 0) return customColors;
  return [getArcSpace(currentSpaceId).swatchHex];
}

function updateArcPadTint() {
  if (!arcColorPad) return;
  const colors = getPadColors();
  const isDark = document.documentElement.dataset.theme === "dark";
  const alpha = isDark ? 0.28 : 0.24;
  const toRgba = (hex) => {
    const clean = String(hex || "#A8AC8A").replace("#", "");
    const v = parseInt(clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean, 16);
    if (!Number.isFinite(v)) return `rgba(168, 172, 138, ${alpha})`;
    return `rgba(${(v >> 16) & 255}, ${(v >> 8) & 255}, ${v & 255}, ${alpha})`;
  };
  let tint;
  if (colors.length === 1) {
    tint = `linear-gradient(135deg, ${toRgba(colors[0])}, rgba(204, 198, 177, ${isDark ? 0.08 : 0.12}))`;
  } else if (colors.length === 2) {
    tint = `linear-gradient(135deg, ${toRgba(colors[0])} 0%, ${toRgba(colors[1])} 100%)`;
  } else {
    tint = `linear-gradient(135deg, ${toRgba(colors[0])} 0%, ${toRgba(colors[1])} 52%, ${toRgba(colors[2])} 100%)`;
  }
  arcColorPad.style.setProperty("--arc-pad-tint", tint);
}

function saveArcCustomColors() {
  chrome.storage.local.set({ arcCustomColors: customColors }).catch(() => {});
}

function applyPadPointAt(idx, clientX, clientY, handleEl) {
  if (!arcColorPad) return;
  const r = arcColorPad.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const x = Math.min(0.92, Math.max(0.08, (clientX - r.left) / r.width));
  const y = Math.min(0.90, Math.max(0.10, (clientY - r.top) / r.height));
  const isDark = document.documentElement.dataset.theme === "dark";
  if (customColors.length === 0) customColors = [getArcSpace(currentSpaceId).swatchHex];
  const safeIdx = Math.min(customColors.length - 1, Math.max(0, idx));
  const hex = padPointToHex(x, y, isDark);
  customColors[safeIdx] = hex;
  activeColorHandleIndex = safeIdx;
  if (handleEl) {
    handleEl.style.left = `${(x * 100).toFixed(2)}%`;
    handleEl.style.top = `${(y * 100).toFixed(2)}%`;
    handleEl.style.setProperty("--handle-color", hex);
  }
  renderArcSpaceTheme({ skipPadRebuild: true });
}

function renderArcColorPad() {
  if (!arcColorPad) return;
  const colors = getPadColors();
  activeColorHandleIndex = Math.min(colors.length - 1, Math.max(0, activeColorHandleIndex));
  updateArcPadTint();
  arcColorPad.querySelectorAll(".arc-color-handle").forEach((el) => el.remove());
  colors.forEach((hex, idx) => {
    const pt = hexToPadPoint(hex);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "arc-color-handle";
    if (idx === activeColorHandleIndex) btn.classList.add("is-active");
    btn.dataset.handleIndex = String(idx);
    btn.style.left = `${(pt.x * 100).toFixed(2)}%`;
    btn.style.top = `${(pt.y * 100).toFixed(2)}%`;
    btn.style.setProperty("--handle-color", hex);
    btn.setAttribute("aria-label", `颜色点 ${idx + 1}（${hex}），拖拽调整色相与饱和度`);
    let dragging = false;
    btn.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      dragging = true;
      activeColorHandleIndex = idx;
      arcColorPad.querySelectorAll(".arc-color-handle").forEach((h, i) => h.classList.toggle("is-active", i === idx));
      btn.classList.add("is-dragging");
      btn.setPointerCapture?.(e.pointerId);
      applyPadPointAt(idx, e.clientX, e.clientY, btn);
    });
    btn.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      e.stopPropagation();
      applyPadPointAt(idx, e.clientX, e.clientY, btn);
    });
    const endHandle = (e) => {
      if (!dragging) return;
      dragging = false;
      btn.classList.remove("is-dragging");
      btn.releasePointerCapture?.(e.pointerId);
      saveArcCustomColors();
      renderArcPresetBar();
    };
    btn.addEventListener("pointerup", endHandle);
    btn.addEventListener("pointercancel", endHandle);
    arcColorPad.appendChild(btn);
  });
  if (arcColorRemoveBtn) arcColorRemoveBtn.disabled = customColors.length <= 1;
  if (arcColorAddBtn) arcColorAddBtn.disabled = colors.length >= 3;
}

function renderArcPresetBar() {
  if (!arcPresetSwatches) return;
  const pageCount = ARCMD_PRESET_PAGES.length;
  currentPresetPageIdx = ((currentPresetPageIdx % pageCount) + pageCount) % pageCount;
  const page = ARCMD_PRESET_PAGES[currentPresetPageIdx];
  if (arcPresetPageName) arcPresetPageName.textContent = page.name;
  arcPresetSwatches.replaceChildren();
  page.swatches.forEach((sw, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "arc-preset-swatch";
    const bg = sw.length > 1 ? `linear-gradient(135deg, ${sw[0]} 50%, ${sw[1]} 50%)` : sw[0];
    btn.style.setProperty("--sw", bg);
    const matched =
      customColors.length === sw.length &&
      sw.every((c, i) => c.toUpperCase() === String(customColors[i] || "").toUpperCase());
    if (matched) btn.classList.add("active");
    btn.setAttribute("aria-pressed", String(matched));
    btn.title = `${page.name}预设 ${idx + 1}`;
    btn.setAttribute("aria-label", `${page.name}预设 ${idx + 1}：${sw.join(" / ")}`);
    btn.addEventListener("click", () => {
      customColors = normalizeCustomColors(sw);
      activeColorHandleIndex = 0;
      renderArcSpaceTheme();
      saveArcCustomColors();
      showToast(`已应用${page.name}色板`);
    });
    arcPresetSwatches.appendChild(btn);
  });
}

// 预生成 Arc 噪点旋钮外圈 16 颗等距点阵。
function initArcDialRing() {
  if (!arcDialRing || arcDialRing.childElementCount > 0) return;
  const ns = "http://www.w3.org/2000/svg";
  const count = 16;
  const cx = 22;
  const cy = 22;
  const r = 18.5;
  for (let i = 0; i < count; i++) {
    const angleDeg = -225 + (i / (count - 1)) * 270;
    const rad = (angleDeg * Math.PI) / 180;
    const dot = document.createElementNS(ns, "circle");
    dot.setAttribute("cx", (cx + Math.cos(rad) * r).toFixed(2));
    dot.setAttribute("cy", (cy + Math.sin(rad) * r).toFixed(2));
    dot.setAttribute("r", "1.35");
    arcDialRing.appendChild(dot);
  }
}

function renderArcWaveSvg(value) {
  const k = clamp01(value, DEFAULT_ARC_INTENSITY);
  const startX = 8;
  const maxSpan = 204;
  const endX = startX + k * maxSpan;
  const amp = 2.6 + k * 9.2;
  if (arcWavePath) {
    if (k <= 0.01) {
      arcWavePath.setAttribute("d", `M ${startX} 17 L ${startX + 2} 17`);
    } else {
      const steps = Math.max(12, Math.round(k * 96));
      let d = "";
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = startX + t * (endX - startX);
        const y = 17 - Math.sin(((x - startX) / maxSpan) * Math.PI * 13) * amp;
        d += `${i === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)} `;
      }
      arcWavePath.setAttribute("d", d.trim());
    }
  }
  const pct = (startX + k * maxSpan) / 220 * 100;
  if (arcWaveThumb) arcWaveThumb.style.left = `${pct.toFixed(2)}%`;
  if (arcWaveSlider) arcWaveSlider.setAttribute("aria-valuenow", String(Math.round(k * 100)));
}

function renderArcNoiseDial(value) {
  initArcDialRing();
  const n = clamp01(value, DEFAULT_ARC_NOISE);
  const deg = -135 + n * 270;
  if (arcNoiseKnob) arcNoiseKnob.style.transform = `rotate(${deg.toFixed(1)}deg)`;
  if (arcDialRing) {
    const dots = arcDialRing.querySelectorAll("circle");
    const litCount = Math.round(n * dots.length);
    dots.forEach((dot, idx) => dot.classList.toggle("lit", idx < litCount));
  }
  if (arcNoiseDial) arcNoiseDial.setAttribute("aria-valuenow", String(Math.round(n * 100)));
}

function syncArcAppearanceControls({ skipPadRebuild = false } = {}) {
  document.querySelectorAll("[data-ink-choice]").forEach((btn) => {
    const active = customColors.length === 0 && btn.dataset.inkChoice === currentSpaceId;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
  document.querySelectorAll("[data-space-dot]").forEach((btn) => {
    const active = customColors.length === 0 && btn.dataset.spaceDot === currentSpaceId;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
  document.querySelectorAll("[data-paper-choice]").forEach((btn) => {
    const active = btn.dataset.paperChoice === currentPaperId;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
  document.querySelectorAll("[data-grain-mode-choice]").forEach((btn) => {
    const active = btn.dataset.grainModeChoice === normalizeGrainMode(arcGrainMode);
    btn.setAttribute("aria-pressed", String(active));
  });
  if (arcIntensityRange) arcIntensityRange.value = String(Math.round(arcIntensity * 100));
  if (arcNoiseRange) arcNoiseRange.value = String(Math.round(arcNoise * 100));
  renderArcWaveSvg(arcIntensity);
  renderArcNoiseDial(arcNoise);
  updateArcPadTint();
  if (!skipPadRebuild) {
    renderArcColorPad();
    renderArcPresetBar();
  }
}

function renderArcSpaceTheme(opts) {
  const isDark = document.documentElement.dataset.theme === "dark";
  applyArcSpaceTheme(document, {
    spaceId: currentSpaceId,
    customColors,
    paperId: currentPaperId,
    isDark,
    intensity: arcIntensity,
    noise: arcNoise,
    grainMode: arcGrainMode,
  });
  syncArcAppearanceControls(opts);
}

function applyInkTheme(ink) {
  currentSpaceId = INK_THEME_IDS.has(ink) ? ink : DEFAULT_SPACE_ID;
  customColors = [];
  activeColorHandleIndex = 0;
  renderArcSpaceTheme();
}

async function reloadArcSpaceAppearance() {
  try {
    const res = await chrome.storage.local.get([
      "inkTheme",
      "paperPreset",
      "arcIntensity",
      "arcNoise",
      "arcGrainMode",
      "arcCustomColors",
    ]);
    if (res.inkTheme && INK_THEME_IDS.has(res.inkTheme)) currentSpaceId = res.inkTheme;
    if (Array.isArray(res.arcCustomColors)) customColors = normalizeCustomColors(res.arcCustomColors);
    if (res.paperPreset) currentPaperId = getArcPaper(res.paperPreset).id;
    if (res.arcIntensity !== undefined) arcIntensity = clamp01(res.arcIntensity, DEFAULT_ARC_INTENSITY);
    if (res.arcNoise !== undefined) arcNoise = clamp01(res.arcNoise, DEFAULT_ARC_NOISE);
    if (res.arcGrainMode !== undefined) arcGrainMode = normalizeGrainMode(res.arcGrainMode);
  } catch {}
  renderArcSpaceTheme();
}

async function loadInkTheme() {
  await reloadArcSpaceAppearance();
}

function setInkTheme(ink) {
  const valid = INK_THEME_IDS.has(ink) ? ink : DEFAULT_SPACE_ID;
  applyInkTheme(valid);
  chrome.storage.local.set({ inkTheme: valid, arcCustomColors: [] }).catch(() => {});
}

function setPaperPreset(paperId) {
  const valid = getArcPaper(paperId).id;
  currentPaperId = valid;
  renderArcSpaceTheme();
  chrome.storage.local.set({ paperPreset: valid }).catch(() => {});
}

function applyTheme(theme) {
  const isDark = theme === "dark";
  document.documentElement.dataset.themeSwitching = "1";
  document.documentElement.dataset.theme = isDark ? "dark" : "light";
  themeToggleBtn.setAttribute("aria-label", isDark ? "切换到浅色主题" : "切换到深色主题");
  themeToggleBtn.title = isDark ? "切换到浅色主题" : "切换到深色主题";
  document.querySelectorAll("[data-theme-choice]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.themeChoice === (isDark ? "dark" : "light")));
  });
  renderArcSpaceTheme();
  void document.documentElement.offsetHeight;
  delete document.documentElement.dataset.themeSwitching;
}

async function loadTheme() {
  try {
    const { theme } = await chrome.storage.local.get("theme");
    applyTheme(theme === "dark" || (!theme && window.matchMedia?.("(prefers-color-scheme: dark)").matches) ? "dark" : "light");
  } catch {
    applyTheme("light");
  }
}

function toggleTheme() {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(next);
  chrome.storage.local.set({ theme: next }).catch(() => {});
}

function renderEmpty(targetEl, glyph, lines, { glyphHtml = false } = {}) {
  targetEl.replaceChildren();
  const box = document.createElement("div");
  box.className = "empty-state";
  const glyphMarkup = glyphHtml ? glyph : `<span class="glyph">${escapeHtml(glyph)}</span>`;
  box.innerHTML = `${glyphMarkup}${lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("")}`;
  targetEl.appendChild(box);
}

// ============================================================
// 视频检测、分 P 与同步
// ============================================================

function updateHeader() {
  if (!state.video?.bvid) {
    videoTitleEl.textContent = "尚未检测到视频";
    videoMetaEl.replaceChildren();
    videoTimeIndicator?.classList.add("hidden");
    return;
  }
  videoTitleEl.textContent = state.video.title || state.video.bvid;
  videoMetaEl.replaceChildren();
  videoTimeIndicator?.classList.remove("hidden");

  if (state.video.author) {
    const author = document.createElement("button");
    author.className = "video-meta-author";
    author.type = "button";
    author.textContent = state.video.author;
    if (state.video.authorMid) {
      author.title = "打开作者主页";
      author.addEventListener("click", () => {
        const url = `https://space.bilibili.com/${state.video.authorMid}`;
        chrome.tabs.create({ url }).catch(() => window.open(url, "_blank"));
      });
    }
    videoMetaEl.appendChild(author);
  }

  if (state.video.bvid) {
    if (videoMetaEl.childElementCount > 0) {
      const sep = document.createElement("span");
      sep.className = "video-meta-sep";
      sep.textContent = "·";
      videoMetaEl.appendChild(sep);
    }
    const bv = document.createElement("button");
    bv.className = "video-meta-bv";
    bv.type = "button";
    bv.textContent = state.video.bvid;
    bv.title = "点击复制 BV 号";
    bv.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(state.video.bvid);
        showToast("已复制 BV 号");
      } catch {
        showToast("复制失败", "error");
      }
    });
    videoMetaEl.appendChild(bv);
  }
}

async function loadParts() {
  const bvid = state.video?.bvid;
  const page = Number(state.video?.page || 1);
  const viewToken = state.viewToken;
  if (!bvid) return;
  try {
    const info = await send("getVideoInfo", { bvid, page });
    if (viewToken !== state.viewToken || state.video?.bvid !== bvid || Number(state.video?.page || 1) !== page) return;
    state.pages = info.pages || [];
    renderPartSelect();
  } catch (err) {
    debugLog("loadParts 异常", err);
  }
}

function clearVideoBinding() {
  if (state.video || state.segments.length || state.tracks.length || state.pages.length || state.overview || state.asrGenerating) {
    cancelPendingRequests();
  }

  state.video = null;
  state.currentTime = 0;
  state.segments = [];
  state.tracks = [];
  state.track = null;
  state.pages = [];
  state.translations = [];
  state.overview = null;
  state.overviewMetaText = "";
  state.overviewMetaShort = "";
  state.notes = [];
  state.notesSearchQuery = "";
  state.editingNoteId = null;
  state.chatMessages = [];
  state.chatLoaded = false;
  state.noteSeconds = 0;
  state.activeSegmentIndex = -1;
  state.activeChapterIndex = -1;
  state.autoFollowPausedByUser = false;
  state.searchOpen = false;
  state.searchQuery = "";
  state.searchMatches = [];
  state.currentMatchIndex = -1;
  resetHistoryWriteBookkeeping(null);

  updateHeader();
  transcriptStatusEl.textContent = "";
  overviewStatusEl.textContent = "";
  overviewSkeletonStatus.textContent = "准备字幕中…";
  notesStatusEl.textContent = "";
  chatStatusEl.textContent = "";
  noteTimeChipEl.textContent = secondsToTimestamp(0);
  transcriptSearchContainer.classList.add("hidden");
  searchToggleBtn.classList.remove("active");
  transcriptSearchInput.value = "";
  transcriptMatchCount.textContent = "0 / 0";
  notesSearchInput.value = "";
  hideOriginalBtn.classList.add("hidden");
  hideOriginalBtn.textContent = "隐藏原文";
  state.hideOriginal = false;
  translationTrackEl.classList.add("hidden");
  translationFillEl.style.width = "0%";
  resumeFollowPill.classList.add("hidden");
  updateTranslateButton();
  updateChatContextPill();
  renderPartSelect();
  renderTrackSelect();
  renderSegments();
  renderEmpty(
    segmentsEl,
    EMPTY_GLYPHS.video,
    ["请打开一个 B站视频页面", "字幕和笔记会出现在这里"],
    { glyphHtml: true },
  );
  renderOverview();
  renderNotes();
  renderChat();
}

function detectVideo() {
  if (activeDetectPromise) return activeDetectPromise;
  activeDetectPromise = runDetectVideo().finally(() => {
    activeDetectPromise = null;
  });
  return activeDetectPromise;
}

async function runDetectVideo() {
  if (state.isBrowsingHistory) {
    // 处于历史浏览模式时不被当前标签页轮询打断
    return;
  }
  try {
    const context = await sendToTab("getVideoContext");
    if (!context?.bvid) {
      clearVideoBinding();
      return;
    }

    const previousCid = Number(state.video?.cid) || 0;
    const incomingCid = Number(context.cid) || 0;
    // 视频身份只由 BV + 分 P 决定。B站 SPA 的 cid 在初始化/切 P 后
    // 可能短暂回报 0、旧值或新值，不能据此取消正在运行的 AI 概览。
    const changed =
      !state.video ||
      state.video.bvid !== context.bvid ||
      Number(state.video.page || 1) !== Number(context.page || 1);

    if (changed) {
      cancelPendingRequests();
      const viewToken = state.viewToken;
      state.video = context;
      state.currentTime = Number(context.currentTime) || 0;
      state.noteSeconds = state.currentTime;
      noteTimeChipEl.textContent = secondsToTimestamp(state.currentTime);
      resetHistoryWriteBookkeeping(context);
      state.segments = [];
      state.tracks = [];
      state.track = null;
      state.pages = [];
      state.translations = [];
      state.overview = null;
      state.notes = [];
      state.chatMessages = [];
      state.chatLoaded = false;
      state.searchQuery = "";
      state.searchMatches = [];
      state.currentMatchIndex = -1;
      state.activeSegmentIndex = -1;
      state.activeChapterIndex = -1;
      state.hideOriginal = false;
      hideOriginalBtn.textContent = "隐藏原文";
      hideOriginalBtn.classList.toggle("hidden", state.mode !== "bilingual");
      syncCompactBilingualBtn();
      syncTranscriptSubbarState();
      updateHeader();
      ensureAuthorMid();
      send("recordHistory", { video: context }).catch(() => {});
      state.transcriptLoading = true;
      try {
        await loadParts();
        await loadTranscript();
      } finally {
        state.transcriptLoading = false;
      }
      if (viewToken === state.viewToken) {
        if (state.settings.autoOverviewOnOpen && (state.pendingAutoOverview || state.currentTab === "overview")) {
          await maybeRunAutoOverviewOnOpen({ reason: "open" });
        } else if (state.settings.autoOverviewOnTabSwitch && state.currentTab === "overview") {
          await maybeRunAutoOverviewOnOpen({ reason: "video-change" });
        } else if (state.currentTab === "overview") {
          await loadCachedOverview();
        } else if (state.currentTab === "notes") {
          await refreshNotes();
        } else if (state.currentTab === "chat") {
          await loadChat();
        }
      }
    } else {
      state.video = {
        ...state.video,
        ...context,
        // 后台一旦解析出稳定 cid 就优先保留；只有尚未解析时才采用页面 cid。
        cid: previousCid || incomingCid,
      };
      updateHeader();
      ensureAuthorMid();
    }
  } catch (err) {
    debugLog("detectVideo 轮询", err.message);
  }
}

// ============================================================
// 历史视频切换与浏览
// ============================================================

async function openHistoryDrawer() {
  state.lastFocusedElBeforeDrawer = document.activeElement;
  historyDrawer.classList.remove("hidden");
  historySearchInput.value = "";
  state.historySearchQuery = "";
  historySearchInput.focus();
  await loadAndRenderHistory();
}

function closeHistoryDrawer() {
  historyDrawer.classList.add("hidden");
  if (state.lastFocusedElBeforeDrawer && typeof state.lastFocusedElBeforeDrawer.focus === "function") {
    try {
      state.lastFocusedElBeforeDrawer.focus();
    } catch {
      historyBtn.focus();
    }
  } else {
    historyBtn.focus();
  }
}

async function loadAndRenderHistory() {
  historyList.setAttribute("aria-busy", "true");
  try {
    const res = await send("getHistory");
    state.historyItems = res?.history || [];
    historyTotalBadge.textContent = `${state.historyItems.length} 个视频`;
    renderHistory();
  } catch (err) {
    showToast(err.message || "加载历史失败", "error");
  } finally {
    historyList.setAttribute("aria-busy", "false");
  }
}

function renderHistory() {
  historyList.replaceChildren();
  let list = [...state.historyItems];
  const q = state.historySearchQuery.trim().toLowerCase();
  if (q) {
    list = list.filter(
      (item) =>
        (item.title || "").toLowerCase().includes(q) ||
        (item.author || "").toLowerCase().includes(q) ||
        (item.bvid || "").toLowerCase().includes(q),
    );
  }

  if (!list.length) {
    renderEmpty(
      historyList,
      EMPTY_GLYPHS.video,
      ["没有找到匹配的历史记录", "浏览视频后会自动记录到这里"],
      { glyphHtml: true },
    );
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const item of list) {
    const card = document.createElement("div");
    card.className = "history-card";
    const pageLabel = Number(item.page) > 1 ? ` · P${item.page}` : "";
    const dateStr = item.lastVisitedAt ? new Date(item.lastVisitedAt).toLocaleString() : "";
    const lastWatchedText = Number(item.currentTime) > 0 ? ` · 上次看到 ${secondsToTimestamp(item.currentTime)}` : "";

    card.innerHTML = `
      <div class="history-card-head">
        <button class="history-card-title-btn" type="button">${escapeHtml(item.title)}</button>
        <button class="history-card-delete" type="button" title="从历史中删除" aria-label="删除历史记录：${escapeHtml(item.title)}">✕</button>
      </div>
      <div class="history-card-meta">
        <span>${escapeHtml(item.author || "UP主")}${pageLabel} · ${escapeHtml(item.bvid)}${lastWatchedText}</span>
        <span>${dateStr}</span>
      </div>
      <div class="history-card-actions">
        <button class="primary-btn history-view-btn" type="button">重看字幕与概览</button>
        <button class="ghost-btn history-open-tab-btn" type="button">在 B站继续播放</button>
      </div>
    `;

    card.querySelector(".history-card-title-btn").addEventListener("click", () => {
      viewHistoricalVideo(item);
    });

    card.querySelector(".history-view-btn").addEventListener("click", () => {
      viewHistoricalVideo(item);
    });

    card.querySelector(".history-open-tab-btn").addEventListener("click", async () => {
      const url = buildBiliVideoUrl(item.bvid, item.page, item.currentTime || 0);
      try {
        const newTab = await chrome.tabs.create({ url });
        if (newTab?.id) {
          state.hostTabId = newTab.id;
          state.hostWindowId = newTab.windowId;
        }
      } catch {
        window.open(url, "_blank");
      }
    });

    card.querySelector(".history-card-delete").addEventListener("click", async () => {
      await send("deleteHistoryItem", { bvid: item.bvid, page: item.page });
      showToast("已删除该条历史记录");
      await loadAndRenderHistory();
    });

    fragment.appendChild(card);
  }

  historyList.appendChild(fragment);
}

async function viewHistoricalVideo(item) {
  cancelPendingRequests();
  const viewToken = state.viewToken;
  if (!state.isBrowsingHistory) {
    state.savedLiveHostTabId = state.hostTabId;
    state.savedLiveHostWindowId = state.hostWindowId;
  }
  state.isBrowsingHistory = true;
  state.currentTime = Number(item.currentTime) || 0;
  state.video = {
    bvid: item.bvid,
    cid: item.cid,
    aid: item.aid,
    title: item.title,
    author: item.author,
    authorMid: item.authorMid,
    page: item.page || 1,
    duration: item.duration || 0,
    currentTime: item.currentTime || 0,
  };
  state.noteSeconds = state.currentTime;
  noteTimeChipEl.textContent = secondsToTimestamp(state.currentTime);
  resetHistoryWriteBookkeeping(state.video);

  historyBannerTitle.textContent = `${item.title}${Number(item.page) > 1 ? ` (P${item.page})` : ""}`;
  historyBanner.classList.remove("hidden");

  state.segments = [];
  state.tracks = [];
  state.track = null;
  state.pages = [];
  state.translations = [];
  state.overview = null;
  state.overviewMetaText = "";
  state.overviewMetaShort = "";
  state.notes = [];
  state.chatMessages = [];
  state.chatLoaded = false;
  state.searchQuery = "";
  state.searchMatches = [];
  state.currentMatchIndex = -1;

  updateHeader();
  closeHistoryDrawer();

  await loadParts();
  await loadTranscript();
  if (viewToken === state.viewToken) {
    if (state.currentTab === "overview") await loadCachedOverview();
    else if (state.currentTab === "notes") await refreshNotes();
    else if (state.currentTab === "chat") await loadChat();
  }

  showToast(`已切换至历史视频：${item.title}`);
}

async function exitHistoricalView() {
  cancelPendingRequests();
  state.isBrowsingHistory = false;
  historyBanner.classList.add("hidden");
  if (state.savedLiveHostTabId) {
    state.hostTabId = state.savedLiveHostTabId;
    state.hostWindowId = state.savedLiveHostWindowId;
    state.savedLiveHostTabId = null;
    state.savedLiveHostWindowId = null;
  }
  state.video = null;
  showToast("已切回当前播放视频");
  await detectVideo();
}

async function ensureAuthorMid() {
  const bvid = state.video?.bvid;
  if (!bvid || state.video.authorMid) return;
  try {
    const info = await send("getVideoInfo", { bvid });
    const mid = Number(info.authorMid) || 0;
    if (mid && state.video?.bvid === bvid) {
      state.video.authorMid = mid;
      updateHeader();
    }
  } catch {}
}

async function syncPlaybackTime() {
  const expected = {
    viewToken: state.viewToken,
    bvid: state.video?.bvid,
    cid: Number(state.video?.cid) || 0,
    page: Number(state.video?.page || 1),
  };
  if (!expected.bvid) return;

  if (state.isBrowsingHistory) {
    try {
      const activeTab = await getVideoTab();
      const ctx = activeTab?.id ? await chrome.tabs.sendMessage(activeTab.id, { action: "getVideoContext" }).catch(() => null) : null;
      if (
        !ctx?.bvid ||
        ctx.bvid !== state.video?.bvid ||
        Number(ctx.page || 1) !== Number(state.video?.page || 1)
      ) {
        return;
      }
    } catch {
      return;
    }
  }

  try {
    const result = await sendToTab("getCurrentTime");
    if (!isCurrentTarget(expected) || Number(expected.cid) !== Number(state.video?.cid || 0)) return;
    const currentTime = Number(result.currentTime) || 0;
    state.currentTime = currentTime;
    state.noteSeconds = state.currentTime;
    const formatted = secondsToTimestamp(state.currentTime);
    noteTimeChipEl.textContent = formatted;
    if (videoTimeIndicator) {
      videoTimeIndicator.textContent = formatted;
      videoTimeIndicator.classList.remove("hidden");
    }
    if (resumeFollowText) resumeFollowText.textContent = `回到 ${formatted}`;
    maybeRecordHistoryPlayback(currentTime, expected);

    // 同步字幕高亮与自动跟随
    updateActiveSegment();

    // 同步概览章节高亮
    updateActiveChapter();
    updateChatContextPill();
    updateReadingProgress();
  } catch {}
}

// ============================================================
// 字幕与渲染 (Transcript)
// ============================================================

async function loadTranscript({ lan } = {}) {
  const { bvid, cid, aid, page } = state.video || {};
  if (!bvid) return;

  const currentToken = ++state.transcriptReqToken;
  const expected = {
    viewToken: state.viewToken,
    bvid,
    cid: Number(cid) || 0,
    page: Number(page) || 1,
    token: currentToken,
  };

  transcriptStatusEl.textContent = "正在读取字幕…";
  transcriptStatusEl.className = "status-line";

  try {
    const result = await send("fetchTranscript", {
      bvid,
      cid: cid || 0,
      aid,
      page: page || 1,
      lan,
    });

    if (!isCurrentTarget(expected, "transcriptReqToken")) {
      return;
    }

    if (result.cid && Number(result.cid) > 0 && Number(result.cid) !== Number(state.video?.cid)) {
      state.video.cid = Number(result.cid);
      send("recordHistory", { video: state.video }).catch(() => {});
    }
    state.segments = result.segments || [];
    state.tracks = result.tracks || [];
    state.track = result.track || null;
    state.translations = [];

    if (state.segments.length === 0) {
      if (!result.tracks?.length) {
        renderAsrEmpty();
      } else {
        renderEmpty(
          segmentsEl,
          EMPTY_GLYPHS.mute,
          ["字幕文件为空", "可以刷新字幕，或检查视频的原生字幕"],
          { glyphHtml: true },
        );
      }
      transcriptStatusEl.textContent = "";
      return;
    }

    renderTrackSelect();
    const trackLabel = state.track?.lan_doc || state.track?.lan || "字幕";
    const partLabel = Number(state.video?.page) > 1 ? `P${state.video.page} · ` : "";
    transcriptStatusEl.textContent = `${partLabel}已加载 ${state.segments.length} 条字幕 · ${trackLabel}`;

    send("setActiveTrack", {
      bvid,
      cid: state.video.cid,
      aid: state.video.aid,
      page: state.video.page || 1,
      lan: state.track?.lan || "",
    }).catch(() => {});

    renderSegments({ animate: true });
    updateTranslateButton();
    updateChatContextPill();
  } catch (error) {
    if (!isCurrentTarget(expected, "transcriptReqToken")) return;
    transcriptStatusEl.textContent = "";
    const msg = error.message || "未知错误";
    renderEmpty(
      segmentsEl,
      EMPTY_GLYPHS.lock,
      [`读取字幕失败：${msg}`, "请确认 bilibili.com 登录状态并刷新视频页"],
      { glyphHtml: true },
    );
  }
}

function renderAsrEmpty(detail = "") {
  renderEmpty(
    segmentsEl,
    EMPTY_GLYPHS.mute,
    ["没有找到 B站原生字幕轨道", detail || "可使用 Groq Whisper 从音轨生成时间轴字幕"],
    { glyphHtml: true },
  );
  const box = segmentsEl.querySelector(".empty-state");
  if (!box) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "primary-btn asr-generate-btn";
  button.textContent = state.asrGenerating ? "正在生成 AI 字幕…" : "AI 生成字幕";
  button.disabled = state.asrGenerating;
  button.addEventListener("click", () => generateAsrTranscript());
  box.appendChild(button);
}

async function generateAsrTranscript({ force = false } = {}) {
  if (state.asrGenerating || !state.video?.bvid) return false;
  if (!state.settingsLoaded) await loadSettings();
  if (!parseApiKeyList(state.settings.asrGroqApiKey).length) {
    showToast("请先在设置中填写 Groq API Key", "error");
    switchTab("settings");
    return false;
  }

  const token = ++state.asrReqToken;
  const expected = {
    viewToken: state.viewToken,
    bvid: state.video.bvid,
    cid: Number(state.video.cid) || 0,
    page: Number(state.video.page) || 1,
    token,
  };

  state.asrGenerating = true;
  transcriptStatusEl.textContent = "正在获取 B站最低码率音轨并上传 Groq…";
  transcriptStatusEl.className = "status-line";
  renderAsrEmpty("正在处理音频，请不要关闭当前视频页");

  try {
    const result = await send("generateAsrTranscript", {
      bvid: state.video.bvid,
      cid: state.video.cid || 0,
      aid: state.video.aid,
      page: state.video.page || 1,
      title: state.video.title || "",
      force,
    });

    if (!isCurrentTarget(expected, "asrReqToken")) {
      return false;
    }

    state.video.cid = Number(result.cid) || state.video.cid;
    expected.cid = Number(state.video.cid) || 0;
    state.segments = result.segments || [];
    state.tracks = result.tracks || [];
    state.track = result.track || null;
    state.translations = [];
    state.overview = null;
    renderTrackSelect();
    renderSegments({ animate: true });
    updateTranslateButton();
    updateChatContextPill();
    const cacheText = result.cached ? "（本机缓存）" : "";
    transcriptStatusEl.textContent = `已生成 ${state.segments.length} 条 AI 字幕 ${cacheText}`.trim();
    showToast(result.cached ? "已读取本机 AI 字幕缓存" : "AI 字幕生成完成");
    return state.segments.length > 0;
  } catch (error) {
    if (!isCurrentTarget(expected, "asrReqToken")) return false;
    transcriptStatusEl.textContent = "";
    showToast(error.message || "AI 字幕生成失败", "error");
    return false;
  } finally {
    if (isCurrentTarget(expected, "asrReqToken")) {
      state.asrGenerating = false;
      if (!state.segments.length) {
        renderAsrEmpty();
      }
    }
  }
}

function renderPartSelect() {
  partSelect.replaceChildren();
  if (state.pages.length <= 1) {
    partSelect.classList.add("hidden");
    syncTranscriptSubbarState();
    return;
  }
  for (const part of state.pages) {
    const option = document.createElement("option");
    option.value = String(part.page);
    option.textContent = `P${part.page} ${part.part || ""}`;
    partSelect.appendChild(option);
  }
  partSelect.value = String(Number(state.video?.page) || 1);
  partSelect.classList.remove("hidden");
  syncTranscriptSubbarState();
}

function renderTrackSelect() {
  trackSelect.replaceChildren();
  const tracks = state.tracks || [];
  if (tracks.length <= 1) {
    trackSelect.classList.add("hidden");
    syncTranscriptSubbarState();
    return;
  }
  for (const track of tracks) {
    const option = document.createElement("option");
    option.value = String(track.lan || "");
    option.textContent = String(track.lan_doc || track.lan || "");
    trackSelect.appendChild(option);
  }
  if (state.track?.lan) trackSelect.value = state.track.lan;
  trackSelect.classList.remove("hidden");
  syncTranscriptSubbarState();
}

const transcriptDesk=createTranscriptDesk(document,segmentsEl,{
  jump(index){if(state.segments[index])seekTo(state.segments[index].from);},
  act(action,index){handleSegmentAction(action,index);}
});
function renderSegments({ animate = false } = {}) {
  const bilingual=state.mode==="bilingual", original=!bilingual || !state.hideOriginal;
  const focused=state.searchMatches[state.currentMatchIndex] ?? -1;
  const animateKey = animate ? `${state.video?.bvid || ""}:${state.video?.cid || 0}:${state.track?.lan || ""}` : "";
  transcriptDesk.render(state.segments.map((s,i)=>{
    const text=original ? '<span class="segment-zh">'+highlightTextHtml(s.content,state.searchQuery,i===focused)+'</span>' : "";
    const translation=bilingual ? '<span class="segment-tr">'+highlightTextHtml(state.translations[i]||"…",state.searchQuery,i===focused)+'</span>' : "";
    return {index:i,active:i===state.activeSegmentIndex,time:secondsToTimestamp(s.from),text:text+translation};
  }), { animateKey });
}
async function handleSegmentAction(action, index) {
  const segment = state.segments[index];
  if (!segment) return;

  if (action === "explain") {
    openExplain(index);
  } else if (action === "copy") {
    try {
      await navigator.clipboard.writeText(segment.content);
      showToast("已复制单句字幕");
    } catch {
      showToast("复制失败", "error");
    }
  } else if (action === "note") {
    if (!state.video?.bvid) return;
    try {
      await send("saveNote", {
        videoId: state.video.bvid,
        timestamp: segment.from,
        videoTitle: state.video.title,
        author: state.video.author,
        page: state.video.page || 1,
        text: segment.content,
      });
      showToast("字幕已保存为笔记");
      if (state.currentTab === "notes") refreshNotes();
    } catch (err) {
      showToast(err.message, "error");
    }
  } else if (action === "link") {
    const url = buildBiliVideoUrl(state.video?.bvid, state.video?.page, segment.from);
    try {
      await navigator.clipboard.writeText(url);
      showToast("已复制时间戳链接");
    } catch {
      showToast("复制链接失败", "error");
    }
  }
}

function updateActiveSegment() {
  if (!state.segments.length) return;
  const newIndex = findActiveSegmentIndex(state.segments, state.currentTime);
  if (newIndex === state.activeSegmentIndex) return;

  const prevEl = segmentsEl.querySelector(`.segment[data-index="${state.activeSegmentIndex}"]`);
  if (prevEl) prevEl.classList.remove("active");

  state.activeSegmentIndex = newIndex;
  if (newIndex >= 0) {
    const nextEl = segmentsEl.querySelector(`.segment[data-index="${newIndex}"]`);
    if (nextEl) {
      nextEl.classList.add("active");
      if (
        state.settings.transcriptAutoFollow &&
        !state.autoFollowPausedByUser &&
        state.currentTab === "transcript"
      ) {
        state.isProgrammaticScroll = true;
        nextEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
        setTimeout(() => {
          state.isProgrammaticScroll = false;
        }, 400);
      }
    }
  }
}

function scrollToActiveSegment() {
  if (state.activeSegmentIndex >= 0) {
    const el = segmentsEl.querySelector(`.segment[data-index="${state.activeSegmentIndex}"]`);
    if (el) {
      state.isProgrammaticScroll = true;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setTimeout(() => {
        state.isProgrammaticScroll = false;
      }, 400);
    }
  }
}

// ============================================================
// 字幕搜索与定位
// ============================================================

function toggleSearch(force) {
  const open = typeof force === "boolean" ? force : !state.searchOpen;
  state.searchOpen = open;
  transcriptSearchContainer.classList.toggle("hidden", !open);
  searchToggleBtn.classList.toggle("active", open);
  if (open) {
    transcriptSearchInput.focus();
    transcriptSearchInput.select();
  } else {
    state.searchQuery = "";
    state.searchMatches = [];
    state.currentMatchIndex = -1;
    transcriptMatchCount.textContent = "0 / 0";
    transcriptSearchEmpty?.classList.add("hidden");
    renderSegments();
  }
}

function normalizeSearchQuery(raw) {
  return String(raw || "")
    .replaceAll("\u3000", " ")
    .replace(/\s+/g, " ")
    .trim();
}

function renderSearchSuggestions() {
  if (!transcriptSearchSuggestions) return;
  transcriptSearchSuggestions.replaceChildren();
  if (!state.segments.length) return;
  const stop = new Set(["什么", "为什么", "怎么", "一个", "这个", "那个", "我们", "你们", "他们", "可以", "就是", "然后", "因为", "所以", "如果", "这样", "那样", "这里", "那里", "还是", "或者", "已经", "需要", "进行", "通过", "不同", "其实", "非常"]);
  const freq = new Map();
  for (const seg of state.segments) {
    const text = String(seg?.content || "");
    const cjk = text.match(/[\u4e00-\u9fa5]{2,4}/g) || [];
    const words = text.match(/[A-Za-z][A-Za-z0-9_-]{2,}/g) || [];
    for (const token of [...cjk, ...words]) {
      const k = token.toLowerCase();
      if (stop.has(token) || k.length < 2) continue;
      freq.set(token, (freq.get(token) || 0) + 1);
    }
  }
  const top = [...freq.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)
    .slice(0, 4)
    .map(([word]) => word);
  for (const word of top) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "search-rescue-chip";
    chip.textContent = word;
    chip.addEventListener("click", () => {
      transcriptSearchInput.value = word;
      executeSearch(word);
      transcriptSearchInput.focus();
    });
    transcriptSearchSuggestions.append(chip);
  }
}

function executeSearch(query) {
  state.searchQuery = normalizeSearchQuery(query);
  const { matches, count } = searchSegments(
    state.segments,
    state.translations,
    state.searchQuery,
  );
  state.searchMatches = matches;
  state.currentMatchIndex = count > 0 ? 0 : -1;
  transcriptMatchCount.textContent = count > 0 ? `1 / ${count}` : "0 / 0";
  const isEmpty = Boolean(state.searchQuery && count === 0);
  transcriptSearchEmpty?.classList.toggle("hidden", !isEmpty);
  if (isEmpty) renderSearchSuggestions();
  renderSegments();
  jumpToMatch(state.currentMatchIndex);
}

function navigateSearch(direction) {
  if (!state.searchMatches.length) return;
  const count = state.searchMatches.length;
  state.currentMatchIndex = (state.currentMatchIndex + direction + count) % count;
  transcriptMatchCount.textContent = `${state.currentMatchIndex + 1} / ${count}`;
  renderSegments();
  jumpToMatch(state.currentMatchIndex);
}

function jumpToMatch(matchIdx) {
  if (matchIdx < 0 || matchIdx >= state.searchMatches.length) return;
  const segmentIdx = state.searchMatches[matchIdx];
  const el = segmentsEl.querySelector(`.segment[data-index="${segmentIdx}"]`);
  if (el) {
    state.isProgrammaticScroll = true;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => {
      state.isProgrammaticScroll = false;
    }, 400);
  }
}

// ============================================================
// AI 概览 (Overview — 侧边栏直连 SSE 流式 + 渐进渲染)
// ============================================================

let analysisPromptTemplateCache = "";
let chatPromptTemplateCache = "";

async function loadPromptTemplate(fileName) {
  if (fileName === "analysis.md" && analysisPromptTemplateCache) {
    return analysisPromptTemplateCache;
  }
  if (fileName === "chat.md" && chatPromptTemplateCache) {
    return chatPromptTemplateCache;
  }
  const url = chrome.runtime.getURL(`prompts/${fileName}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`读取提示词模板失败：${fileName}`);
  const text = await response.text();
  if (fileName === "analysis.md") analysisPromptTemplateCache = text;
  if (fileName === "chat.md") chatPromptTemplateCache = text;
  return text;
}

function abortOverviewGeneration() {
  if (state.overviewAbortController) {
    state.overviewAbortController.abort();
    state.overviewAbortController = null;
  }
}

async function loadOverview({ force = false } = {}) {
  if (!state.video?.bvid) {
    renderEmpty(overviewContentEl, EMPTY_GLYPHS.overview, ["先打开一个 B站视频"], { glyphHtml: true });
    return;
  }
  // 防止重复点击或标签切换产生第二个概览请求，把先前结果误判为过期。
  if (state.overviewGenerating) return;

  // 生成进行中再次点击主按钮时触发取消；点击重新生成则中止旧请求后立即重开
  if (state.overviewGenerating && !force) {
    abortOverviewGeneration();
    return;
  }
  abortOverviewGeneration();

  const previousOverview = state.overview;
  const token = ++state.overviewReqToken;
  const expected = {
    viewToken: state.viewToken,
    bvid: state.video.bvid,
    cid: Number(state.video.cid) || 0,
    page: Number(state.video.page) || 1,
    token,
  };

  state.overviewGenerating = true;
  state.overviewMetaText = "";
  state.overviewMetaShort = "";
  syncOverviewToolbarState();
  generateOverviewBtn.disabled = true;
  regenerateOverviewBtn.disabled = true;
  regenerateOverviewBtn.classList.add("spinning");
  let skeletonShown = false;
  let skeletonDelayTimer = setTimeout(() => {
    if (!isCurrentTarget(expected, "overviewReqToken") || !state.overviewGenerating) return;
    skeletonShown = true;
    overviewSkeleton.classList.remove("hidden");
    overviewContentEl.classList.add("hidden");
  }, 180);
  overviewStatusEl.className = "status-line";
  overviewStatusEl.textContent = "";

  const abortController = new AbortController();
  state.overviewAbortController = abortController;
  let elapsedTimer = null;

  try {
    if (!(await ensureTranscriptForOverview(expected))) return;

    const lan = state.track?.lan || "";
    const cacheKey = `digest:${state.video.bvid}:${state.video.cid || 0}:${lan}`;
    if (!force) {
      try {
        const cachedRes = await chrome.storage.local.get(cacheKey);
        const cached = cachedRes[cacheKey];
        if (!isCurrentTarget(expected, "overviewReqToken")) return;
        if (cached?.summary || cached?.chapters?.length) {
          state.overview = { ...cached, cached: true };
          renderOverview();
          return;
        }
      } catch {}
    }
    const transcriptChars = state.segments.reduce(
      (sum, segment) => sum + String(segment?.content || "").length,
      0,
    );
    overviewSkeletonStatus.textContent = `AI 正在精读 ${state.segments.length} 条字幕（约 ${transcriptChars.toLocaleString()} 字）并生成概览…`;

    if (!state.settingsLoaded) await loadSettings();
    if (!isCurrentTarget(expected, "overviewReqToken")) return;

    const config = normalizeProviderConfig(state.settings);
    if (!config.apiKey || !config.baseUrl || !config.model) {
      throw new Error("请先在设置中配置好 AI 接口");
    }

    // 进入 AI 流式请求阶段后允许随时取消
    generateOverviewBtn.disabled = false;
    generateOverviewBtn.textContent = "取消";

    const compactTranscript = compactTranscriptForOverview(state.segments);
    const tpl = await loadPromptTemplate("analysis.md");
    if (!isCurrentTarget(expected, "overviewReqToken")) return;
    const prompt = tpl.replaceAll("{{transcript}}", compactTranscript);

    const startedAt = Date.now();
    let stage = "connecting";
    let reasoningChars = 0;
    let rawContent = "";
    let hasPreview = false;
    let lastRenderAt = 0;
    let previewChaptersCount = 0;

    const formatElapsed = () => `${((Date.now() - startedAt) / 1000).toFixed(1)}s`;
    const updateProgressText = () => {
      if (!isCurrentTarget(expected, "overviewReqToken")) return;
      const elapsed = formatElapsed();
      let text = `AI 正在精读与梳理概览 · ${elapsed}`;
      let shortText = `生成中 ${elapsed}`;
      if (stage === "thinking") {
        text = `AI 正在思考 · ${elapsed}（${reasoningChars} 字）`;
        shortText = `思考中 ${elapsed}`;
      } else if (stage === "streaming") {
        text = previewChaptersCount > 0
          ? `正在流式生成概览 · ${elapsed}（已生成 ${previewChaptersCount} 个章节）`
          : `正在流式生成概览 · ${elapsed}`;
        shortText = previewChaptersCount > 0
          ? `生成中 ${elapsed} · ${previewChaptersCount}章`
          : `生成中 ${elapsed}`;
      } else if (stage === "refining") {
        text = `正在补全章节细节 · ${elapsed}`;
        shortText = `补全中 ${elapsed}`;
      }
      if (hasPreview) {
        overviewStatusEl.className = "status-line";
        overviewStatusEl.textContent = "";
        if (overviewToolbarProgress) {
          overviewToolbarProgress.textContent = shortText;
          overviewToolbarProgress.classList.remove("hidden");
        }
      } else {
        overviewSkeletonStatus.textContent = text;
      }
    };

    const maybeRenderStreamPreview = (forceRender = false) => {
      const now = Date.now();
      if (!forceRender && now - lastRenderAt < 80) return;
      lastRenderAt = now;
      const preview = extractStreamingOverviewPreview(rawContent, state.segments);
      if (!preview) return;
      previewChaptersCount = preview.chapters.length;
      state.overview = preview;
      if (!hasPreview) {
        hasPreview = true;
        if (skeletonDelayTimer) { clearTimeout(skeletonDelayTimer); skeletonDelayTimer = null; }
        if (skeletonShown) overviewSkeleton.classList.add("hidden");
        overviewContentEl.classList.remove("hidden");
      }
      renderOverview();
      updateProgressText();
    };

    overviewSkeletonStatus.textContent = "AI 正在精读与梳理概览…";
    elapsedTimer = setInterval(updateProgressText, 500);

    let content = await requestAiCompletionStream(
      config,
      [{ role: "user", content: prompt }],
      {
        json: true,
        signal: abortController.signal,
        onKeySwitch: ({ fromIndex, toIndex }) => {
          if (!isCurrentTarget(expected, "overviewReqToken")) return;
          const msg = `Key #${fromIndex + 1} 受限，已自动切换至 Key #${toIndex + 1}`;
          if (hasPreview) {
            if (overviewToolbarProgress) {
              overviewToolbarProgress.textContent = `切换至 Key #${toIndex + 1}`;
              overviewToolbarProgress.classList.remove("hidden");
            }
          } else {
            overviewSkeletonStatus.textContent = msg;
          }
        },
        onReasoningDelta: (delta) => {
          if (!isCurrentTarget(expected, "overviewReqToken")) return;
          reasoningChars += delta.length;
          if (stage === "connecting") {
            stage = "thinking";
            updateProgressText();
          }
        },
        onDelta: (delta) => {
          if (!isCurrentTarget(expected, "overviewReqToken")) return;
          rawContent += delta;
          if (stage !== "streaming") {
            stage = "streaming";
            updateProgressText();
          }
          maybeRenderStreamPreview(false);
        },
      },
    );

    if (!isCurrentTarget(expected, "overviewReqToken")) return;
    let parsed = parseLooseJson(content);

    const minChapters = minChaptersForSegments(state.segments);
    if (validChapterCount(parsed) < minChapters) {
      stage = "refining";
      rawContent = "";
      updateProgressText();
      try {
        const refined = await requestAiCompletionStream(
          config,
          [
            { role: "user", content: prompt },
            { role: "assistant", content },
            {
              role: "user",
              content:
                `刚才的章节太少。请重新输出完整 JSON：章节至少 ${Math.max(4, minChapters + 2)} 段、从头到尾覆盖全片，time 用数字秒数或 mm:ss，对应该段第一条字幕的真实起始时间。`,
            },
          ],
          {
            json: true,
            signal: abortController.signal,
            onDelta: (delta) => {
              if (!isCurrentTarget(expected, "overviewReqToken")) return;
              rawContent += delta;
              maybeRenderStreamPreview(false);
            },
          },
        );
        if (!isCurrentTarget(expected, "overviewReqToken")) return;
        parsed = parseLooseJson(refined);
      } catch (refineErr) {
        if (refineErr?.userAborted) throw refineErr;
        // 容错：补齐失败则保留第一次生成的结果
      }
    }

    const overview = normalizeOverviewData(parsed, state.segments);
    await chrome.storage.local.set({ [cacheKey]: { ...overview, fetchedAt: Date.now() } });
    if (!isCurrentTarget(expected, "overviewReqToken")) return;

    state.overviewGenerating = false;
    state.overview = { ...overview, cached: false };
    state.overviewMetaShort = formatElapsed();
    state.overviewMetaText = `概览已生成（用时 ${state.overviewMetaShort}，${overview.chapters.length} 个章节）`;
    overviewStatusEl.className = "status-line";
    overviewStatusEl.textContent = "";
    renderOverview();
  } catch (err) {
    if (!isCurrentTarget(expected, "overviewReqToken")) return;
    if (err?.userAborted) {
      state.overview = previousOverview;
      if (previousOverview) {
        renderOverview();
      } else {
        renderEmpty(
          overviewContentEl,
          EMPTY_GLYPHS.overview,
          ["这个视频还没有概览", "点击上方「生成 AI 概览」开始"],
          { glyphHtml: true },
        );
      }
      overviewStatusEl.className = "status-line";
      overviewStatusEl.textContent = "已取消生成概览";
    } else {
      overviewStatusEl.className = "status-line error";
      overviewStatusEl.textContent = `生成失败：${err.message}`;
    }
  } finally {
    if (isCurrentTarget(expected, "overviewReqToken")) {
      state.overviewGenerating = false;
      generateOverviewBtn.disabled = false;
      generateOverviewBtn.textContent = "生成 AI 概览";
      if (overviewToolbarProgress) {
        overviewToolbarProgress.textContent = "";
        overviewToolbarProgress.classList.add("hidden");
      }
      regenerateOverviewBtn.disabled = false;
      regenerateOverviewBtn.classList.remove("spinning");
      overviewSkeleton.classList.add("hidden");
      overviewContentEl.classList.remove("hidden");
      syncOverviewToolbarState();
    }
    if (skeletonDelayTimer) { clearTimeout(skeletonDelayTimer); skeletonDelayTimer = null; }
    if (elapsedTimer) clearInterval(elapsedTimer);
    if (state.overviewAbortController === abortController) {
      state.overviewAbortController = null;
    }
  }
}

async function ensureTranscriptForOverview(expected) {
  if (state.segments.length) return true;

  overviewSkeletonStatus.textContent = "未检测到字幕，正在自动生成 AI 字幕…";
  const ready = await generateAsrTranscript({ force: false });

  // cid may be resolved by the ASR request. Ignore the old cid for the stale
  // check, then bind the overview request to the resolved video part.
  if (!isCurrentTarget({ ...expected, cid: 0 }, "overviewReqToken")) return false;
  expected.cid = Number(state.video?.cid) || 0;
  if (!ready || !state.segments.length) {
    throw new Error("AI 字幕生成失败，无法继续生成概览");
  }

  overviewSkeletonStatus.textContent = `AI 字幕已就绪（${state.segments.length} 条），正在生成概览…`;
  return true;
}

async function loadCachedOverview() {
  // 生成中不要递增 overviewReqToken；否则正在返回的 AI 结果会被自己判旧。
  if (state.overviewGenerating) return;
  if (!state.video?.bvid) {
    renderEmpty(overviewContentEl, EMPTY_GLYPHS.overview, ["先打开一个 B站视频"], { glyphHtml: true });
    return;
  }
  const token = ++state.overviewReqToken;
  const expected = {
    viewToken: state.viewToken,
    bvid: state.video.bvid,
    cid: Number(state.video.cid) || 0,
    page: Number(state.video.page) || 1,
    token,
  };
  try {
    const key = `digest:${state.video.bvid}:${state.video.cid || 0}:${state.track?.lan || ""}`;
    const res = await chrome.storage.local.get(key);
    const cached = res[key];
    if (!isCurrentTarget(expected, "overviewReqToken")) return;
    if (cached?.summary || cached?.chapters?.length) {
      state.overview = { ...cached, cached: true };
      state.overviewMetaShort = "";
      state.overviewMetaText = cached.chapters?.length
        ? `已缓存 · ${cached.chapters.length} 个章节`
        : "已缓存";
      renderOverview();
      return;
    }
  } catch {}

  if (!isCurrentTarget(expected, "overviewReqToken")) return;
  state.overview = null;
  state.overviewMetaText = "";
  state.overviewMetaShort = "";
  syncOverviewToolbarState();
  renderEmpty(
    overviewContentEl,
    EMPTY_GLYPHS.overview,
    [
      "这个视频还没有概览",
      state.settings.autoOverviewOnTabSwitch
        ? "切到提纲页将自动生成（右上角 ↻ 可手动重试）"
        : "点击上方「生成 AI 概览」开始",
    ],
    { glyphHtml: true },
  );
}

function syncOverviewToolbarState() {
  if (!overviewTabEl) return;
  const nextState = state.overviewGenerating
    ? "generating"
    : state.overview
      ? "ready"
      : "empty";
  overviewTabEl.dataset.overviewState = nextState;
  document.documentElement.dataset.overviewState = nextState;
  document.documentElement.dataset.autoOverviewTab = String(Boolean(state.settings.autoOverviewOnTabSwitch));
  if (nextState === "ready") {
    if (overviewToolbarIndex) {
      overviewToolbarIndex.classList.toggle("hidden", overviewToolbarIndex.childElementCount === 0);
      overviewToolbarIndex.title = state.overviewMetaText || "提纲分区索引";
    }
    if (overviewToolbarProgress) {
      overviewToolbarProgress.textContent = "";
      overviewToolbarProgress.classList.add("hidden");
    }
    if (regenerateOverviewBtn) {
      regenerateOverviewBtn.title = state.overviewMetaText
        ? `重新生成（${state.overviewMetaText}）`
        : "重新生成";
    }
  } else if (nextState === "generating") {
    if (overviewToolbarIndex) {
      overviewToolbarIndex.replaceChildren();
      overviewToolbarIndex.classList.add("hidden");
    }
    if (regenerateOverviewBtn) regenerateOverviewBtn.title = "重新生成";
  } else {
    if (overviewToolbarIndex) {
      overviewToolbarIndex.replaceChildren();
      overviewToolbarIndex.classList.add("hidden");
      overviewToolbarIndex.title = "";
    }
    if (overviewToolbarProgress) {
      overviewToolbarProgress.textContent = "";
      overviewToolbarProgress.classList.add("hidden");
    }
    if (regenerateOverviewBtn) regenerateOverviewBtn.title = "重新生成";
  }
}

function renderOverview() {
  overviewContentEl.replaceChildren();
  if (overviewToolbarIndex) overviewToolbarIndex.replaceChildren();
  if (!state.overview) {
    syncOverviewToolbarState();
    return;
  }

  const fragment = document.createDocumentFragment();
  const hasSummary = Boolean(state.overview.summary);
  const chapters = state.overview.chapters || [];
  const keyPoints = state.overview.keyPoints || [];
  const keyQuotes = state.overview.keyQuotes || [];

  const indexItems = [];
  if (hasSummary) indexItems.push({ label: "概要", target: ".overview-section-summary" });
  if (keyPoints.length) indexItems.push({ label: `${keyPoints.length} 要点`, target: ".overview-section-points" });
  if (chapters.length) indexItems.push({ label: `${chapters.length} 章节`, target: ".chapters-section" });
  if (keyQuotes.length) indexItems.push({ label: `${keyQuotes.length} 金句`, target: ".overview-quotes" });
  if (overviewToolbarIndex && indexItems.length > 0) {
    indexItems.forEach((item, idx) => {
      if (idx > 0) {
        const sep = document.createElement("span");
        sep.className = "overview-index-sep";
        sep.textContent = "·";
        overviewToolbarIndex.appendChild(sep);
      }
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "overview-index-link";
      btn.textContent = item.label;
      btn.addEventListener("click", () => {
        overviewContentEl.querySelector(item.target)?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
      overviewToolbarIndex.appendChild(btn);
    });
    if (state.overviewMetaShort) {
      const meta = document.createElement("span");
      meta.className = "overview-meta-time";
      meta.textContent = state.overviewMetaShort;
      meta.title = state.overviewMetaText || "";
      overviewToolbarIndex.appendChild(meta);
    }
  }
  syncOverviewToolbarState();

  if (hasSummary) {
    const summary = document.createElement("div");
    summary.className = "summary-card overview-section-summary";
    summary.innerHTML = `
      <p class="card-label">内容概要</p>
      <p class="summary-text">${escapeHtml(state.overview.summary)}</p>
    `;
    fragment.appendChild(summary);
  }

  const grid = document.createElement("div");
  grid.className = "overview-grid";
  const mainCol = document.createElement("div");
  mainCol.className = "overview-col-main";
  const chapterCol = document.createElement("div");
  chapterCol.className = "overview-col-chapters";

  if (keyPoints.length) {
    const section = document.createElement("div");
    section.className = "summary-card overview-section-points";
    section.innerHTML = `<p class="card-label">关键要点</p>`;
    const list = document.createElement("ul");
    list.className = "keypoints";
    for (const pt of keyPoints) {
      const li = document.createElement("li");
      li.textContent = pt;
      list.appendChild(li);
    }
    section.appendChild(list);
    mainCol.appendChild(section);
  }

  if (chapters.length) {
    const section = document.createElement("div");
    section.className = "chapters-section";
    const label = document.createElement("p");
    label.className = "card-label";
    label.textContent = "章节导航";
    section.appendChild(label);

    chapters.forEach((chapter, idx) => {
      const card = document.createElement("div");
      card.className = "chapter-card";
      card.dataset.index = String(idx);
      card.setAttribute("role", "button");
      card.setAttribute("tabindex", "0");
      card.setAttribute("aria-label", `章节 ${chapter.title}，时间 ${secondsToTimestamp(chapter.time)}`);
      if (idx === state.activeChapterIndex) card.classList.add("active");
      card.innerHTML = `
        <span class="chapter-time">${secondsToTimestamp(chapter.time)}</span>
        <span class="chapter-title">${escapeHtml(chapter.title)}</span>
      `;
      card.addEventListener("click", () => seekTo(chapter.time));
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          seekTo(chapter.time);
        }
      });
      section.appendChild(card);
    });
    chapterCol.appendChild(section);
  }

  if (mainCol.childElementCount > 0) grid.appendChild(mainCol);
  if (chapterCol.childElementCount > 0) grid.appendChild(chapterCol);
  if (grid.childElementCount === 1) grid.classList.add("is-single-col");
  if (grid.childElementCount > 0) fragment.appendChild(grid);

  if (keyQuotes.length) {
    const details = document.createElement("details");
    details.className = "overview-quotes";
    details.open = true;
    const summaryEl = document.createElement("summary");
    summaryEl.textContent = `金句摘录（${keyQuotes.length}）`;
    details.appendChild(summaryEl);
    const listWrap = document.createElement("div");
    listWrap.className = "overview-quotes-list";
    for (const quote of keyQuotes) {
      const card = document.createElement("div");
      card.className = "quote-item";
      card.innerHTML = `
        <p class="quote-text">${escapeHtml(quote.text)}</p>
        <div class="quote-meta">
          <button class="quote-time timestamp-pill" data-seconds="${quote.time}" type="button">${secondsToTimestamp(quote.time)}</button>
          <div class="quote-actions">
            <button class="ghost-btn quote-copy-btn" type="button">复制</button>
            <button class="ghost-btn quote-save-btn" type="button">存笔记</button>
          </div>
        </div>
      `;
      card.querySelector(".quote-copy-btn").addEventListener("click", async () => {
        await navigator.clipboard.writeText(quote.text);
        showToast("已复制金句");
      });
      card.querySelector(".quote-save-btn").addEventListener("click", async () => {
        await send("saveNote", {
          videoId: state.video.bvid,
          page: Number(state.video?.page || 1),
          timestamp: Number(quote.time) || 0,
          videoTitle: state.video.title,
          author: state.video.author,
          text: quote.text,
        });
        showToast("金句已存为笔记");
        if (state.currentTab === "notes") refreshNotes();
      });
      listWrap.appendChild(card);
    }
    details.appendChild(listWrap);
    fragment.appendChild(details);
  }

  overviewContentEl.appendChild(fragment);
}

function updateActiveChapter() {
  if (!state.overview?.chapters?.length) return;
  const newIdx = findActiveChapterIndex(state.overview.chapters, state.currentTime);
  if (newIdx === state.activeChapterIndex) return;

  const prev = overviewContentEl.querySelector(`.chapter-card[data-index="${state.activeChapterIndex}"]`);
  if (prev) prev.classList.remove("active");

  state.activeChapterIndex = newIdx;
  if (newIdx >= 0) {
    const next = overviewContentEl.querySelector(`.chapter-card[data-index="${newIdx}"]`);
    if (next) next.classList.add("active");
  }
}

// ============================================================
// AI 对话 (Chat)
// ============================================================

function chatKey(videoId, cid) {
  return `chat:${videoId}:${cid}`;
}

async function loadChat() {
  if (!state.video?.bvid) {
    state.chatMessages = [];
    renderChat();
    state.chatLoaded = true;
    return;
  }
  const token = ++state.chatReqToken;
  const expected = {
    viewToken: state.viewToken,
    bvid: state.video.bvid,
    cid: Number(state.video.cid) || 0,
    page: Number(state.video.page) || 1,
    token,
  };
  const key = chatKey(state.video.bvid, state.video.cid || 0);
  try {
    const res = await chrome.storage.local.get(key);
    if (!isCurrentTarget(expected, "chatReqToken")) return;
    state.chatMessages = Array.isArray(res[key]) ? res[key] : [];
  } catch {
    if (!isCurrentTarget(expected, "chatReqToken")) return;
    state.chatMessages = [];
  }
  renderChat();
  state.chatLoaded = true;
}

function saveChat() {
  if (!state.video?.bvid) return;
  chrome.storage.local
    .set({ [chatKey(state.video.bvid, state.video.cid || 0)]: state.chatMessages })
    .catch(() => {});
}

function renderChat() {
  chatMessagesEl.replaceChildren();
  const hasMessages = state.chatMessages.length > 0;
  chatQuickPrompts.classList.toggle("hidden", hasMessages);

  if (!hasMessages) {
    renderEmpty(
      chatMessagesEl,
      EMPTY_GLYPHS.chat,
      ["就当前视频的字幕向 AI 提问", "回答基于字幕事实，杜绝虚构"],
      { glyphHtml: true },
    );
    return;
  }

  const fragment = document.createDocumentFragment();
  state.chatMessages.forEach((msg, idx) => {
    const isUser = msg.role === "user";
    const wrapper = document.createElement("div");
    wrapper.className = `chat-msg ${isUser ? "user" : "ai"}`;

    const contentHtml = isUser ? escapeHtml(msg.content) : renderMarkdown(msg.content);
    const validSources = Array.isArray(msg.sources)
      ? msg.sources.filter((s) => s && isSafeHttpUrl(s.url))
      : [];
    const sourcesHtml = validSources.length
      ? `
        <div class="chat-sources">
          <span class="chat-sources-label">联网参考来源（${validSources.length}）</span>
          <div class="chat-sources-list">
            ${validSources
              .map(
                (src, sIdx) =>
                  `<a class="chat-source-link" href="${escapeHtml(src.url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(src.title || src.url)}"><span class="chat-source-idx">[${sIdx + 1}]</span><span>${escapeHtml(src.title || src.url)}</span></a>`,
              )
              .join("")}
          </div>
        </div>
      `
      : "";

    wrapper.innerHTML = `
      <div class="chat-msg-head">
        <span>${isUser ? "你" : "AI 助手"}</span>
        <span class="chat-msg-actions">
          <button class="chat-msg-action" data-action="copy" type="button">复制</button>
          <button class="chat-msg-action" data-action="delete" type="button">删除</button>
        </span>
      </div>
      <div class="chat-msg-text">${contentHtml}</div>
      ${sourcesHtml}
    `;

    wrapper.querySelector('[data-action="copy"]').addEventListener("click", async () => {
      await navigator.clipboard.writeText(msg.content);
      showToast("已复制消息内容");
    });

    wrapper.querySelector('[data-action="delete"]').addEventListener("click", () => {
      const snapshot = state.chatMessages.slice();
      state.chatMessages.splice(idx, 1);
      if (isUser && state.chatMessages[idx]?.role === "assistant") {
        state.chatMessages.splice(idx, 1);
      }
      saveChat();
      renderChat();
      showToast("已删除消息", "info", {
        actionLabel: "撤销",
        duration: 5000,
        onAction: () => {
          state.chatMessages = snapshot;
          saveChat();
          renderChat();
          showToast("已恢复消息");
        },
      });
    });

    fragment.appendChild(wrapper);
  });

  chatMessagesEl.appendChild(fragment);
  chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
}

function setChatSendButtonState(sending) {
  if (!sendChatBtn) return;
  sendChatBtn.disabled = false;
  sendChatBtn.textContent = sending ? "停止" : "发送";
  sendChatBtn.classList.toggle("is-stopping", sending);
}

function updateChatContextPill() {
  if (!chatContextPill) return;
  const webCfg = normalizeWebSearchConfig(state.settings);
  const webOn = Boolean(state.settings.chatWebSearchEnabled && webCfg.apiKey);
  if (state.segments.length > 0) {
    const t = state.currentTime > 0 ? ` · ${secondsToTimestamp(state.currentTime)}` : "";
    const w = webOn ? " · 联网已开" : "";
    chatContextPill.textContent = `已载入 ${state.segments.length} 句字幕${t}${w}`;
  } else if (state.video?.bvid) {
    chatContextPill.textContent = webOn ? "等待视频字幕 · 联网已开" : "等待视频字幕";
  } else {
    chatContextPill.textContent = "基于当前视频字幕";
  }
}

function updateChatWebSearchButton() {
  if (!chatWebSearchBtn) return;
  const webCfg = normalizeWebSearchConfig(state.settings);
  const providerLabel = WEB_SEARCH_PROVIDERS[webCfg.provider]?.label || "联网";
  const enabled = Boolean(state.settings.chatWebSearchEnabled);
  const ready = Boolean(webCfg.apiKey);
  chatWebSearchBtn.classList.toggle("active", enabled && ready);
  chatWebSearchBtn.setAttribute("aria-pressed", String(enabled && ready));
  chatWebSearchBtn.textContent = enabled && ready ? `联网：${providerLabel}` : "联网：关";
  chatWebSearchBtn.title = ready
    ? `当前联网搜索：${providerLabel}，点击切换开关`
    : "点击前往设置配置 Exa / Tavily API Key 以启用联网搜索";
  updateChatContextPill();
}

const INFER_THINKING_SHORT = Object.freeze({
  off: "关",
  low: "低",
  medium: "中",
  high: "高",
  xhigh: "极",
  max: "满",
  default: "默",
});

const INFER_THINKING_FULL = Object.freeze({
  off: "关",
  low: "低",
  medium: "中",
  high: "高",
  xhigh: "极高",
  max: "最大",
  default: "默认",
});

function getActiveFastTierSupport({ fromForm = false } = {}) {
  if (fromForm && modelSelect && baseUrlInput) {
    const formModel = modelSelect.value === "__custom__" ? modelInput?.value?.trim() || "" : modelSelect.value;
    return supportsFastServiceTier({ baseUrl: baseUrlInput.value.trim(), model: formModel });
  }
  return supportsFastServiceTier({
    baseUrl: state.settings.aiBaseUrl,
    model: state.settings.aiModel,
  });
}

function syncServiceTierFormVisibility() {
  const supported = getActiveFastTierSupport({ fromForm: true });
  if (serviceTierFieldWrap) serviceTierFieldWrap.classList.toggle("hidden", !supported);
  if (serviceTierUnsupportedHint) serviceTierUnsupportedHint.classList.toggle("hidden", supported);
}

function syncOverviewInferChip() {
  const fastSupported = getActiveFastTierSupport();
  const tier = String(state.settings.serviceTier || "default");
  const isFast = fastSupported && (tier === "fast" || tier === "priority");
  const level = THINKING_LEVELS.includes(String(state.settings.thinkingLevel))
    ? String(state.settings.thinkingLevel)
    : "off";
  if (overviewInferBtn) {
    overviewInferBtn.classList.toggle("is-fast", isFast);
    overviewInferBtn.classList.toggle("fast-unsupported", !fastSupported);
    overviewInferBtn.classList.toggle("is-thinking", level !== "off");
    const tip = fastSupported
      ? `${isFast ? `GPT Fast 已开启（${tier}）` : "标准速率"} · 思考：${INFER_THINKING_FULL[level]}（点击调整）`
      : `思考：${INFER_THINKING_FULL[level]}（点击调整）`;
    overviewInferBtn.title = tip;
    overviewInferBtn.setAttribute("aria-label", tip);
  }
  if (overviewInferLabel) {
    overviewInferLabel.textContent = isFast && level === "off" ? "快" : INFER_THINKING_SHORT[level];
  }
  if (overviewFastModeBtn) {
    overviewFastModeBtn.classList.toggle("hidden", !fastSupported);
    const stateEl = overviewFastModeBtn.querySelector(".infer-fast-state");
    if (stateEl) stateEl.textContent = isFast ? "开" : "关";
  }
  if (overviewInferDivider) {
    overviewInferDivider.classList.toggle("hidden", !fastSupported);
  }
  document.querySelectorAll("[data-infer-thinking]").forEach((btn) => {
    const active = btn.dataset.inferThinking === level;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
}

function setOverviewInferPopoverOpen(open, { restoreFocus = false } = {}) {
  if (!overviewInferPopover || !overviewInferBtn) return;
  overviewInferPopover.classList.toggle("hidden", !open);
  overviewInferBtn.setAttribute("aria-expanded", String(open));
  if (!open && restoreFocus) overviewInferBtn.focus({ preventScroll: true });
}

function syncMiniCapsuleStyleControls(style) {
  const normalized = style === "full" ? "full" : "compact";
  document.querySelectorAll("[data-mini-style-choice]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.miniStyleChoice === normalized));
  });
}

function syncMiniScrollBehaviorControls(mode) {
  const normalized = mode === "page" ? "page" : "fixed";
  document.querySelectorAll("[data-mini-scroll-choice]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.miniScrollChoice === normalized));
  });
}

function syncBelowMinimizeTargetControls(mode) {
  const normalized = mode === "remember" ? "remember" : "slot";
  document.querySelectorAll("[data-below-minimize-target]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.belowMinimizeTarget === normalized));
  });
}

function normalizeHeaderLayoutMode(mode) {
  const value = String(mode || "").trim().toLowerCase();
  return ["standard", "compact", "ultra", "zen"].includes(value) ? value : "compact";
}

function normalizeFoldPolicy(value) {
  const v = String(value ?? "").trim().toLowerCase();
  return ["remember", "minimized", "expanded"].includes(v) ? v : "remember";
}

const WORKSPACE_PRESETS = {
  default: {
    headerLayoutMode: "ultra",
    cardHeaderLayoutMode: "ultra",
    belowHeaderLayoutMode: "zen",
    miniCapsuleStyle: "compact",
    miniScrollBehavior: "fixed",
    belowMinimizeTarget: "slot",
    belowMiniAnchor: "toolbar-after",
    autoMinimizeOnOutsideClick: true,
    dragDockMagnet: true,
    cardFoldPolicy: "remember",
    belowFoldPolicy: "remember",
    autoOverviewOnTabSwitch: true,
    autoOverviewOnOpen: false,
    arcGrainMode: "all",
    navTabOrder: [...NAV_TAB_IDS],
    navHiddenTabs: [],
    navDefaultTab: "transcript",
    navRememberLastTab: true,
  },
  classic: {
    headerLayoutMode: "compact",
    cardHeaderLayoutMode: "compact",
    belowHeaderLayoutMode: "compact",
    miniCapsuleStyle: "full",
    miniScrollBehavior: "fixed",
    belowMinimizeTarget: "slot",
    autoMinimizeOnOutsideClick: false,
    dragDockMagnet: false,
    cardFoldPolicy: "remember",
    belowFoldPolicy: "remember",
    autoOverviewOnTabSwitch: false,
    autoOverviewOnOpen: false,
    arcGrainMode: "all",
    navTabOrder: [...NAV_TAB_IDS],
    navHiddenTabs: [],
    navDefaultTab: "transcript",
    navRememberLastTab: true,
  },
};

function syncWorkspacePresetButtons() {
  const s = state.settings || {};
  const matches = (preset) =>
    normalizeHeaderLayoutMode(s.cardHeaderLayoutMode ?? s.headerLayoutMode) === preset.cardHeaderLayoutMode &&
    normalizeHeaderLayoutMode(s.belowHeaderLayoutMode ?? s.headerLayoutMode) === preset.belowHeaderLayoutMode &&
    (s.miniCapsuleStyle === "full" ? "full" : "compact") === preset.miniCapsuleStyle &&
    (s.autoMinimizeOnOutsideClick !== false) === preset.autoMinimizeOnOutsideClick &&
    (s.dragDockMagnet !== false) === preset.dragDockMagnet &&
    Boolean(s.autoOverviewOnTabSwitch) === preset.autoOverviewOnTabSwitch;
  document.querySelectorAll("[data-workspace-preset]").forEach((btn) => {
    const preset = WORKSPACE_PRESETS[btn.dataset.workspacePreset];
    btn.setAttribute("aria-pressed", String(Boolean(preset && matches(preset))));
  });
}

function getEffectiveHeaderLayoutMode() {
  const isBelow = state.companionPlacement === "below";
  const raw = isBelow
    ? (state.settings.belowHeaderLayoutMode ?? state.settings.headerLayoutMode)
    : (state.settings.cardHeaderLayoutMode ?? state.settings.headerLayoutMode);
  return normalizeHeaderLayoutMode(raw);
}

function syncHeaderLayoutButtons() {
  const cardMode = normalizeHeaderLayoutMode(state.settings.cardHeaderLayoutMode ?? state.settings.headerLayoutMode);
  const belowMode = normalizeHeaderLayoutMode(state.settings.belowHeaderLayoutMode ?? state.settings.headerLayoutMode);
  document.querySelectorAll("[data-card-header-layout]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.cardHeaderLayout === cardMode));
  });
  document.querySelectorAll("[data-below-header-layout]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.belowHeaderLayout === belowMode));
  });
  document.querySelectorAll("[data-placement-badge]").forEach((el) => {
    el.classList.toggle("hidden", el.dataset.placementBadge !== state.companionPlacement);
  });
  syncWorkspacePresetButtons();
}

function syncCompactBilingualBtn() {
  if (!compactBilingualBtn) return;
  const bilingual = state.mode === "bilingual";
  compactBilingualBtn.setAttribute("aria-pressed", String(bilingual));
  compactBilingualBtn.classList.toggle("active", bilingual);
  compactBilingualBtn.textContent = "双";
  compactBilingualBtn.title = bilingual ? "当前双语模式（点击切回原文）" : "当前原文模式（点击切换双语）";
}

function syncTranscriptSubbarState() {
  const hasSubbar = Boolean(
    (partSelect && !partSelect.classList.contains("hidden")) ||
      (trackSelect && !trackSelect.classList.contains("hidden")) ||
      (hideOriginalBtn && !hideOriginalBtn.classList.contains("hidden")),
  );
  document.documentElement.dataset.transcriptSubbar = String(hasSubbar);
}

function restoreMergedToolbarNodes() {
  if (overviewToolbarLeftEl && generateOverviewBtn && generateOverviewBtn.parentElement !== overviewToolbarLeftEl) {
    overviewToolbarLeftEl.prepend(generateOverviewBtn);
  }
  if (overviewToolbarLeftEl && overviewToolbarProgress && overviewToolbarProgress.parentElement !== overviewToolbarLeftEl) {
    overviewToolbarLeftEl.append(overviewToolbarProgress);
  }
  if (overviewToolbarEl && overviewToolbarActions && overviewToolbarActions.parentElement !== overviewToolbarEl) {
    overviewToolbarEl.append(overviewToolbarActions);
  }
  if (transcriptToolbarActionsEl && compactBilingualBtn && compactBilingualBtn.parentElement !== transcriptToolbarActionsEl) {
    transcriptToolbarActionsEl.prepend(compactBilingualBtn);
  }
  if (transcriptToolbarEl && transcriptToolbarActionsEl && transcriptToolbarActionsEl.parentElement !== transcriptToolbarEl) {
    transcriptToolbarEl.append(transcriptToolbarActionsEl);
  }
  if (chatToolbarEl && chatToolbarActionsEl && chatToolbarActionsEl.parentElement !== chatToolbarEl) {
    chatToolbarEl.append(chatToolbarActionsEl);
  }
}

function syncHeaderLayoutChrome() {
  const mode = getEffectiveHeaderLayoutMode();
  document.documentElement.dataset.headerLayout = mode;
  if (mode !== "zen") {
    state.zenPeek = false;
    delete document.documentElement.dataset.zenPeek;
  } else {
    document.documentElement.dataset.zenPeek = String(Boolean(state.zenPeek));
  }
  syncHeaderLayoutButtons();
  if (!navTabsEl || !arcWorkspace || !zyMergedActions) return;

  const useUltraSlot = mode === "ultra" || mode === "zen";
  if (useUltraSlot && zyUltraNavSlot) {
    if (navTabsEl.parentElement !== zyUltraNavSlot) zyUltraNavSlot.append(navTabsEl);
  } else if (navTabsEl.parentElement !== arcWorkspace) {
    arcWorkspace.prepend(navTabsEl);
  }

  const isVerticalSidebar =
    !useUltraSlot &&
    typeof getComputedStyle === "function" &&
    getComputedStyle(navTabsEl).flexDirection === "column";
  const canMergeToolbar = !preferencesWindow && (useUltraSlot || (mode === "compact" && !isVerticalSidebar));

  restoreMergedToolbarNodes();
  if (canMergeToolbar && ["overview", "transcript", "chat"].includes(state.currentTab)) {
    if (state.currentTab === "overview") {
      if (generateOverviewBtn) zyMergedActions.append(generateOverviewBtn);
      if (overviewToolbarProgress) zyMergedActions.append(overviewToolbarProgress);
      if (overviewToolbarActions) zyMergedActions.append(overviewToolbarActions);
    } else if (state.currentTab === "transcript") {
      syncCompactBilingualBtn();
      if (compactBilingualBtn) zyMergedActions.append(compactBilingualBtn);
      if (transcriptToolbarActionsEl) zyMergedActions.append(transcriptToolbarActionsEl);
      syncTranscriptSubbarState();
    } else if (state.currentTab === "chat") {
      if (chatToolbarActionsEl) zyMergedActions.append(chatToolbarActionsEl);
    }
    zyMergedActions.hidden = false;
    navTabsEl.classList.add("is-merged");
    document.documentElement.dataset.mergedPanel = state.currentTab;
  } else {
    zyMergedActions.hidden = true;
    navTabsEl.classList.remove("is-merged");
    delete document.documentElement.dataset.mergedPanel;
  }
  desk.relayout(true);
}

async function applyPlacementHeaderLayoutMode(placementKey, mode, { notify = false } = {}) {
  const key = placementKey === "below" ? "belowHeaderLayoutMode" : "cardHeaderLayoutMode";
  const normalized = normalizeHeaderLayoutMode(mode);
  state.settings[key] = normalized;
  if (
    (placementKey === "below" && state.companionPlacement === "below") ||
    (placementKey === "card" && state.companionPlacement !== "below")
  ) {
    state.settings.headerLayoutMode = normalized;
    state.zenPeek = false;
    delete document.documentElement.dataset.zenPeek;
  }
  syncHeaderLayoutChrome();
  try {
    const patch = { [key]: normalized };
    if (
      (placementKey === "below" && state.companionPlacement === "below") ||
      (placementKey === "card" && state.companionPlacement !== "below")
    ) {
      patch.headerLayoutMode = normalized;
    }
    const res = await send("setSettings", { settings: patch });
    if (res?.settings) state.settings = res.settings;
    syncHeaderLayoutChrome();
    if (notify) {
      const targetName = placementKey === "below" ? "视频下方" : "右侧停靠";
      const labelMap = {
        standard: "标准三行",
        compact: "合并两行",
        ultra: "极简单行",
        zen: "最简（右键呼出菜单）",
      };
      showToast(`${targetName}顶栏已设为${labelMap[normalized]}`);
    }
  } catch (err) {
    showToast(`保存顶栏布局失败：${err.message}`, "error");
  }
}

function closePanelContextMenu() {
  if (!zyContextMenuEl) return;
  zyContextMenuEl.classList.add("hidden");
  zyContextMenuEl.replaceChildren();
}

function openPanelContextMenu(clientX, clientY) {
  if (!zyContextMenuEl) return;
  zyContextMenuEl.replaceChildren();
  const mode = getEffectiveHeaderLayoutMode();
  const visible = visibleNavigationTabs(state.settings);
  const emitCompanion = (command) =>
    window.dispatchEvent(new CustomEvent("zhenye:companion-command", { detail: { command } }));

  const addSep = () => {
    const sep = document.createElement("div");
    sep.className = "zy-ctx-sep";
    zyContextMenuEl.appendChild(sep);
  };
  const addItem = (label, hint, onClick) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "zy-ctx-item";
    btn.setAttribute("role", "menuitem");
    const main = document.createElement("span");
    main.textContent = label;
    btn.appendChild(main);
    if (hint) {
      const h = document.createElement("span");
      h.className = "zy-ctx-hint";
      h.textContent = hint;
      btn.appendChild(h);
    }
    btn.addEventListener("click", () => {
      closePanelContextMenu();
      onClick();
    });
    zyContextMenuEl.appendChild(btn);
  };

  if (visible.length) {
    const tabsRow = document.createElement("div");
    tabsRow.className = "zy-ctx-tabs";
    for (const id of visible) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `zy-ctx-tab${state.currentTab === id ? " active" : ""}`;
      btn.textContent = NAV_TAB_LABELS[id] || id;
      btn.addEventListener("click", () => {
        closePanelContextMenu();
        switchTab(id);
      });
      tabsRow.appendChild(btn);
    }
    zyContextMenuEl.appendChild(tabsRow);
  }

  addSep();
  if (state.currentTab === "overview") {
    addItem(state.overview ? "重新生成 AI 概览" : "生成 AI 概览", "", () => loadOverview({ force: Boolean(state.overview) }));
    if (state.overview) addItem("导出概览 Markdown", "", () => exportOverviewBtn?.click());
    if (getActiveFastTierSupport()) {
      const isFast = ["fast", "priority"].includes(state.settings.serviceTier);
      addItem(isFast ? "关闭 Fast 极速模式" : "开启 Fast 极速模式", "", () => toggleQuickFastMode());
    }
  } else if (state.currentTab === "transcript") {
    addItem("标记当前播放位置为笔记", "", () => captureCurrentTimestampNote());
    addItem(state.mode === "bilingual" ? "切回原文模式" : "切换双语模式", "", () => {
      const targetMode = state.mode === "bilingual" ? "original" : "bilingual";
      document.querySelector(`.mode-switch [data-mode="${targetMode}"]`)?.click();
    });
    addItem("搜索字幕", "/", () => toggleSearch(true));
    addItem(state.settings.transcriptAutoFollow ? "关闭自动跟随" : "开启自动跟随", "", () => autoFollowBtn?.click());
    addItem("翻译整个视频", "", () => translateBtn?.click());
    addItem("复制当前字幕", "", () => copyTranscriptBtn?.click());
  } else if (state.currentTab === "chat") {
    addItem("重新回答上一条", "", () => regenerateChatBtn?.click());
    addItem("导出对话", "", () => exportChatBtn?.click());
    addItem("重置对话", "", () => clearChatBtn?.click());
  } else if (state.currentTab === "notes") {
    addItem("标记此刻字幕为笔记", "", () => captureCurrentTimestampNote());
    addItem("导出笔记", "", () => exportNotesBtn?.click());
  }

  addSep();
  if (mode === "zen") {
    addItem(state.zenPeek ? "重新隐藏顶栏" : "临时显示顶栏", "最简模式", () => {
      state.zenPeek = !state.zenPeek;
      document.documentElement.dataset.zenPeek = String(state.zenPeek);
      desk.relayout(true);
    });
    addItem("切换为极简单行顶栏", "", () => applyPlacementHeaderLayoutMode(state.companionPlacement, "ultra", { notify: true }));
    addItem("切换为合并两行顶栏", "", () => applyPlacementHeaderLayoutMode(state.companionPlacement, "compact", { notify: true }));
  } else {
    addItem("切换为最简模式（隐藏顶栏）", "", () => applyPlacementHeaderLayoutMode(state.companionPlacement, "zen", { notify: true }));
  }
  addItem(state.companionPlacement === "below" ? "切换到右侧停靠" : "切换到视频下方阅读", "", () => emitCompanion("toggle-layout"));
  addItem("收起为小胶囊", "-", () => emitCompanion("toggle-fold"));

  addSep();
  const isDark = document.documentElement.dataset.theme === "dark";
  addItem(isDark ? "切换浅色纸面" : "切换深色纸面", "", () => toggleTheme());
  addItem("历史视频", "", () => openHistoryDrawer());
  addItem("命令面板", "Ctrl+K", () => desk.palette.open());

  zyContextMenuEl.classList.remove("hidden");
  const appRect = document.documentElement.getBoundingClientRect();
  const menuW = zyContextMenuEl.offsetWidth || 224;
  const menuH = zyContextMenuEl.offsetHeight || 260;
  const relX = clientX - appRect.left;
  const relY = clientY - appRect.top;
  const vw = appRect.width || window.innerWidth;
  const vh = appRect.height || window.innerHeight;
  const x = Math.max(8, Math.min(relX, Math.max(8, vw - menuW - 8)));
  const y = Math.max(8, Math.min(relY, Math.max(8, vh - menuH - 8)));
  zyContextMenuEl.style.left = `${Math.round(x)}px`;
  zyContextMenuEl.style.top = `${Math.round(y)}px`;
}

function syncThinkingLevelControls(level) {
  const normalized = THINKING_LEVELS.includes(String(level)) ? String(level) : "off";
  if (thinkingLevelSelect) thinkingLevelSelect.value = normalized;
  if (overviewThinkingSelect) overviewThinkingSelect.value = normalized;
  if (chatThinkingSelect) chatThinkingSelect.value = normalized;
  syncOverviewInferChip();
}

function applyOverviewDensity(density) {
  const normalized = density === "comfortable" ? "comfortable" : "compact";
  if (overviewTabEl) overviewTabEl.dataset.density = normalized;
  if (overviewDensitySelect) overviewDensitySelect.value = normalized;
}

function syncServiceTierControls(tier) {
  const normalized = AI_SERVICE_TIERS.includes(String(tier)) ? String(tier) : "default";
  if (normalized === "fast" || normalized === "priority") lastPreferredFastTier = normalized;
  if (serviceTierSelect) serviceTierSelect.value = normalized;
  const fastSupported = getActiveFastTierSupport();
  const isFast = fastSupported && (normalized === "fast" || normalized === "priority");
  if (overviewFastModeBtn) {
    overviewFastModeBtn.classList.toggle("hidden", !fastSupported);
    overviewFastModeBtn.classList.toggle("active", isFast);
    overviewFastModeBtn.setAttribute("aria-pressed", String(isFast));
    overviewFastModeBtn.title = isFast
      ? `GPT API Fast 模式已开启（service_tier: ${normalized}），点击切回标准`
      : "开启 GPT API Fast 极速模式（service_tier）";
  }
  if (chatFastModeBtn) {
    chatFastModeBtn.classList.toggle("hidden", !fastSupported);
    chatFastModeBtn.classList.toggle("active", isFast);
    chatFastModeBtn.setAttribute("aria-pressed", String(isFast));
    chatFastModeBtn.textContent = "Fast";
    chatFastModeBtn.title = isFast
      ? `GPT API Fast 模式已开启（service_tier: ${normalized}），点击切回标准`
      : "开启 GPT API Fast 极速模式（service_tier）";
  }
  syncServiceTierFormVisibility();
  syncOverviewInferChip();
}

async function applyServiceTier(tier, { notify = false } = {}) {
  const normalized = AI_SERVICE_TIERS.includes(String(tier)) ? String(tier) : "default";
  state.settings.serviceTier = normalized;
  syncServiceTierControls(normalized);
  try {
    const res = await send("setSettings", { settings: { serviceTier: normalized } });
    if (res?.settings) state.settings = res.settings;
    syncServiceTierControls(state.settings.serviceTier);
    if (notify) {
      const label = normalized === "fast"
        ? "已开启 GPT Fast 极速模式（service_tier: fast）"
        : normalized === "priority"
          ? "已开启 GPT Fast 兼容模式（service_tier: priority）"
          : normalized === "flex"
            ? "已切换为 Flex 经济队列"
            : "已切回标准速率模式";
      showToast(label);
    }
  } catch (err) {
    showToast(`保存速率档位失败：${err.message}`, "error");
  }
}

async function toggleQuickFastMode() {
  const current = String(state.settings.serviceTier || "default");
  const isFast = current === "fast" || current === "priority";
  const next = isFast ? "default" : lastPreferredFastTier || "fast";
  await applyServiceTier(next, { notify: true });
}

function syncAutoOverviewCheckboxes(checked) {
  const on = Boolean(checked);
  if (autoOverviewOnOpenCheckbox) autoOverviewOnOpenCheckbox.checked = on;
  if (autoOverviewQuickCheckbox) autoOverviewQuickCheckbox.checked = on;
}

function syncAutoOverviewTabSwitchCheckboxes(checked) {
  const on = Boolean(checked);
  if (autoOverviewOnTabSwitchCheckbox) autoOverviewOnTabSwitchCheckbox.checked = on;
  if (autoOverviewOnTabSwitchQuickCheckbox) autoOverviewOnTabSwitchQuickCheckbox.checked = on;
  document.documentElement.dataset.autoOverviewTab = String(on);
  syncOverviewToolbarState();
}

async function setAutoOverviewOnTabSwitch(checked) {
  const on = Boolean(checked);
  state.settings.autoOverviewOnTabSwitch = on;
  syncAutoOverviewTabSwitchCheckboxes(on);
  try {
    const res = await send("setSettings", { settings: { autoOverviewOnTabSwitch: on } });
    if (res?.settings) {
      state.settings = res.settings;
      syncAutoOverviewTabSwitchCheckboxes(state.settings.autoOverviewOnTabSwitch);
    }
    if (!state.overview && !state.overviewGenerating && state.video?.bvid) {
      loadCachedOverview().catch(() => {});
    }
    showToast(on ? "已开启：切到提纲页自动生成概览" : "已关闭切到提纲页自动生成");
  } catch (err) {
    showToast(`保存失败：${err.message}`, "error");
  }
}

async function setAutoOverviewOnOpen(checked) {
  const on = Boolean(checked);
  state.settings.autoOverviewOnOpen = on;
  syncAutoOverviewCheckboxes(on);
  try {
    const res = await send("setSettings", { settings: { autoOverviewOnOpen: on } });
    if (res?.settings) {
      state.settings = res.settings;
      syncAutoOverviewCheckboxes(state.settings.autoOverviewOnOpen);
    }
    showToast(on ? "已开启：点击帧页自动切提纲并生成概览" : "已关闭启动自动概览");
  } catch (err) {
    showToast(`保存失败：${err.message}`, "error");
  }
}

async function maybeRunAutoOverviewOnOpen({ triggerOpen = false, reason = "open" } = {}) {
  const allowTabSwitch = Boolean(state.settings.autoOverviewOnTabSwitch);
  const allowOnOpen = Boolean(state.settings.autoOverviewOnOpen);
  const shouldRun = reason === "open" ? allowOnOpen : allowTabSwitch || allowOnOpen;
  if (!shouldRun || preferencesWindow || state.isBrowsingHistory) return;
  if (triggerOpen) {
    state.pendingAutoOverview = true;
    if (state.currentTab !== "overview") switchTab("overview", { persist: false });
  }
  if (!state.video?.bvid || state.transcriptLoading || state.overviewGenerating) return;
  await loadCachedOverview();
  if (state.overview) {
    state.pendingAutoOverview = false;
    return;
  }
  const videoKey = `${state.video.bvid}:${state.video.cid || 0}:${state.video.page || 1}`;
  if (state.autoOverviewAttemptedKey === videoKey) return;
  const config = normalizeProviderConfig(state.settings);
  if (!config.apiKey || !config.baseUrl || !config.model) {
    state.pendingAutoOverview = false;
    overviewStatusEl.className = "status-line";
    overviewStatusEl.textContent = "已进入提纲页；配置 AI 接口后即可自动生成概览";
    return;
  }
  const hasGroqKey = Boolean(String(state.settings.asrGroqApiKey || "").trim());
  if (!state.segments.length && !hasGroqKey) {
    state.pendingAutoOverview = false;
    overviewStatusEl.className = "status-line";
    overviewStatusEl.textContent = "未检测到字幕；配置 Groq API Key 后可自动转写并生成概览";
    return;
  }
  state.autoOverviewAttemptedKey = videoKey;
  state.pendingAutoOverview = false;
  await loadOverview({ force: false });
}

function handlePanelOpened() {
  if (preferencesWindow) return;
  const currentVideoKey = state.video?.bvid
    ? `${state.video.bvid}:${state.video.cid || 0}:${state.video.page || 1}`
    : "";
  const isNewVideoOpen = Boolean(currentVideoKey && currentVideoKey !== state.lastOpenedVideoKey);
  if (state.settingsLoaded) {
    const config = normalizeNavigationSettings(state.settings);
    const visible = visibleNavigationTabs(config);
    if (state.settings.autoOverviewOnOpen && visible.includes("overview")) {
      if (state.currentTab !== "overview") switchTab("overview", { persist: false });
      state.pendingAutoOverview = true;
      (async () => {
        try {
          await (activeDetectPromise || detectVideo());
        } catch {}
        await maybeRunAutoOverviewOnOpen({ triggerOpen: true, reason: "open" });
      })().catch(() => {});
    } else if (isNewVideoOpen && !config.navRememberLastTab) {
      state.lastOpenedVideoKey = currentVideoKey;
      if (visible.includes(config.navDefaultTab) && state.currentTab !== config.navDefaultTab) {
        switchTab(config.navDefaultTab, { persist: false });
      }
      if (state.currentTab === "overview" && state.settings.autoOverviewOnTabSwitch) {
        maybeRunAutoOverviewOnOpen({ reason: "tab-switch" }).catch(() => {});
      }
    } else if (currentVideoKey) {
      state.lastOpenedVideoKey = currentVideoKey;
    }
  } else {
    state.pendingAutoOverview = true;
  }
  syncHeaderLayoutChrome();
}

async function applyQuickThinkingLevel(level) {
  const normalized = THINKING_LEVELS.includes(String(level)) ? String(level) : "off";
  state.settings.thinkingLevel = normalized;
  syncThinkingLevelControls(normalized);
  try {
    const res = await send("setSettings", { settings: { thinkingLevel: normalized } });
    if (res?.settings) state.settings = res.settings;
    syncThinkingLevelControls(state.settings.thinkingLevel);
  } catch (err) {
    showToast(`保存思考等级失败：${err.message}`, "error");
  }
}

async function toggleChatWebSearch() {
  if (!state.settingsLoaded) await loadSettings();
  const webCfg = normalizeWebSearchConfig(state.settings);
  if (!webCfg.apiKey) {
    showToast("请先在「设置 → 联网搜索」填写 Exa 或 Tavily API Key", "error");
    switchTab("settings");
    if (accordionWebSearch) accordionWebSearch.open = true;
    webSearchApiKeyInput?.focus();
    return;
  }
  const next = !state.settings.chatWebSearchEnabled;
  state.settings.chatWebSearchEnabled = next;
  updateChatWebSearchButton();
  try {
    const res = await send("setSettings", { settings: { chatWebSearchEnabled: next } });
    if (res?.settings) state.settings = res.settings;
    updateChatWebSearchButton();
  } catch (err) {
    showToast(`保存联网开关失败：${err.message}`, "error");
  }
}

async function sendChat() {
  if (state.chatSending) {
    if (state.chatAbortController) {
      state.chatAbortController.abort();
      state.chatAbortController = null;
    }
    return;
  }
  const text = chatInput.value.trim();
  if (!text) return;
  if (!state.video?.bvid || !state.segments.length) {
    showToast("请先加载视频字幕后再进行对话", "error");
    return;
  }

  const token = ++state.chatReqToken;
  const expected = {
    viewToken: state.viewToken,
    bvid: state.video.bvid,
    cid: Number(state.video.cid) || 0,
    page: Number(state.video.page) || 1,
    token,
  };

  if (state.chatAbortController) {
    state.chatAbortController.abort();
    state.chatAbortController = null;
  }
  const chatAbortController = new AbortController();
  state.chatAbortController = chatAbortController;

  state.chatSending = true;
  setChatSendButtonState(true);
  if (chatStatusEl) {
    chatStatusEl.className = "status-line";
    chatStatusEl.textContent = "";
  }
  state.chatMessages.push({ role: "user", content: text, ts: Date.now() });
  state.chatMessages.push({ role: "assistant", content: "", ts: Date.now(), sources: [] });
  chatInput.value = "";
  resizeChatInput();
  renderChat();

  try {
    if (!state.settingsLoaded) await loadSettings();
    const config = normalizeProviderConfig(state.settings);
    if (!config.apiKey || !config.baseUrl || !config.model) {
      throw new Error("请先在设置中配置好 AI 接口");
    }

    let webSources = [];
    let webContextBlock = "";
    const webCfg = normalizeWebSearchConfig(state.settings);
    if (state.settings.chatWebSearchEnabled && webCfg.apiKey) {
      const providerLabel = WEB_SEARCH_PROVIDERS[webCfg.provider]?.label || "联网";
      const textEl = chatMessagesEl.querySelector(".chat-msg:last-child .chat-msg-text");
      if (textEl) textEl.textContent = `正在通过 ${providerLabel} 联网搜索…`;
      try {
        const searchQuery = buildWebSearchQuery(text, state.video?.title || "");
        const searchRes = await searchWebWithProvider(webCfg, searchQuery, {
          signal: chatAbortController.signal,
        });
        if (!isCurrentTarget(expected, "chatReqToken")) return;
        webSources = searchRes.results || [];
        webContextBlock = formatWebSearchContext(webSources);
        const lastMsg = state.chatMessages[state.chatMessages.length - 1];
        if (lastMsg) lastMsg.sources = webSources;
        if (chatStatusEl) {
          chatStatusEl.className = "status-line";
          chatStatusEl.textContent = webSources.length
            ? `已通过 ${providerLabel} 检索到 ${webSources.length} 条网页参考`
            : `${providerLabel} 未检索到额外网页，将仅基于字幕作答`;
        }
      } catch (searchErr) {
        if (searchErr?.userAborted) throw searchErr;
        if (chatStatusEl) {
          chatStatusEl.className = "status-line error";
          chatStatusEl.textContent = `联网搜索失败，已降级为仅基于字幕作答：${searchErr.message}`;
        }
      }
    }

    const transcriptText = compactTranscriptForOverview(state.segments);
    const tpl = await loadPromptTemplate("chat.md");
    let systemPrompt = tpl.replace("{{transcript}}", transcriptText);
    if (webContextBlock) {
      systemPrompt +=
        "\n\n## 联网搜索参考资料（实时检索）\n" +
        "补充规则：本轮已开启联网搜索。你可以结合「视频字幕」与下方「联网搜索参考资料」综合回答；" +
        "请清晰区分视频内观点与联网补充信息，引用网页资料时在句末标注对应编号（如 [1]、[2]），不要编造未出现的来源。\n\n" +
        webContextBlock;
    }

    const history = state.chatMessages
      .filter((m) => m.content)
      .map((m) => ({ role: m.role, content: m.content }));

    let fullReply = "";
    const startedAt = Date.now();
    let reasoningChars = 0;
    let lastReasoningPaintAt = 0;
    await requestAiCompletionStream(
      config,
      [{ role: "system", content: systemPrompt }, ...history],
      {
        signal: chatAbortController.signal,
        onKeySwitch: ({ fromIndex, toIndex }) => {
          if (!isCurrentTarget(expected, "chatReqToken") || !chatStatusEl) return;
          chatStatusEl.className = "status-line";
          chatStatusEl.textContent = `Key #${fromIndex + 1} 受限，已自动切换至 Key #${toIndex + 1}`;
        },
        onReasoningDelta: (delta) => {
          if (fullReply || !isCurrentTarget(expected, "chatReqToken")) return;
          reasoningChars += delta.length;
          const now = Date.now();
          if (now - lastReasoningPaintAt < 250) return;
          lastReasoningPaintAt = now;
          const textEl = chatMessagesEl.querySelector(".chat-msg:last-child .chat-msg-text");
          if (textEl) {
            textEl.textContent = `AI 正在思考（${((now - startedAt) / 1000).toFixed(1)}s · ${reasoningChars} 字）…`;
          }
        },
        onDelta: (delta) => {
          if (!isCurrentTarget(expected, "chatReqToken")) return;
          fullReply += delta;
          const last = state.chatMessages[state.chatMessages.length - 1];
          if (last) last.content = fullReply;
          const textEl = chatMessagesEl.querySelector(".chat-msg:last-child .chat-msg-text");
          if (textEl) textEl.innerHTML = renderMarkdown(fullReply);
          chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
        },
      },
    );
    if (isCurrentTarget(expected, "chatReqToken") && webSources.length) {
      renderChat();
    }
  } catch (err) {
    if (isCurrentTarget(expected, "chatReqToken")) {
      if (err?.userAborted) {
        if (!state.chatMessages[state.chatMessages.length - 1]?.content) {
          state.chatMessages.pop();
        }
        renderChat();
      } else {
        const last = state.chatMessages[state.chatMessages.length - 1];
        if (last) last.content = `回答中断：${err.message}`;
        renderChat();
      }
    }
  } finally {
    if (state.chatAbortController === chatAbortController) {
      state.chatAbortController = null;
    }
    if (isCurrentTarget(expected, "chatReqToken")) {
      state.chatSending = false;
      setChatSendButtonState(false);
      saveChat();
    }
  }
}

async function regenerateChat() {
  if (state.chatSending || !state.chatMessages.length) return;
  const lastUserIdx = state.chatMessages.findLastIndex((m) => m.role === "user");
  if (lastUserIdx === -1) return;
  const lastText = state.chatMessages[lastUserIdx].content;
  state.chatMessages.splice(lastUserIdx);
  chatInput.value = lastText;
  await sendChat();
}

function resizeChatInput() {
  chatInput.style.height = "auto";
  chatInput.style.height = `${Math.min(160, Math.max(48, chatInput.scrollHeight))}px`;
}

// ============================================================
// 笔记 (Notes)
// ============================================================

async function refreshNotes() {
  const token = ++state.notesReqToken;
  const expected = {
    viewToken: state.viewToken,
    bvid: state.video?.bvid,
    page: Number(state.video?.page || 1),
    token,
  };
  try {
    if (state.notesScope === "all") {
      const result = await send("getAllNotes");
      if (!isCurrentTarget(expected, "notesReqToken")) return;
      state.notes = result.notes || [];
    } else {
      if (!state.video?.bvid) {
        renderEmpty(notesListEl, EMPTY_GLYPHS.notes, ["先打开一个 B站视频"], { glyphHtml: true });
        return;
      }
      const result = await send("getNotes", { videoId: state.video.bvid });
      if (!isCurrentTarget(expected, "notesReqToken")) return;
      const allNotes = result.notes || [];
      if (state.notesScope === "current") {
        state.notes = allNotes.filter((n) => Number(n.page || 1) === Number(state.video?.page || 1));
      } else {
        state.notes = allNotes;
      }
    }
    renderNotes();
  } catch (err) {
    if (isCurrentTarget(expected, "notesReqToken")) notesStatusEl.textContent = err.message;
  }
}

function renderNotes() {
  notesListEl.replaceChildren();
  let list = [...state.notes];

  const q = state.notesSearchQuery.trim().toLowerCase();
  if (q) {
    list = list.filter((n) =>
      (n.text || "").toLowerCase().includes(q) ||
      (n.videoTitle || "").toLowerCase().includes(q) ||
      (n.author || "").toLowerCase().includes(q),
    );
  }

  if (state.notesSort === "timestamp") {
    list.sort((a, b) => (Number(a.timestamp) || 0) - (Number(b.timestamp) || 0));
  } else if (state.notesSort === "newest") {
    list.sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
  } else if (state.notesSort === "oldest") {
    list.sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0));
  }

  if (!list.length) {
    renderEmpty(notesListEl, EMPTY_GLYPHS.notes, ["还没有匹配的笔记"], { glyphHtml: true });
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const note of list) {
    const card = document.createElement("div");
    card.className = "note-card";
    card.dataset.noteId = note.id;

    if (state.editingNoteId === note.id) {
      card.innerHTML = `
        <div class="note-edit-box">
          <textarea rows="3" aria-label="编辑笔记">${escapeHtml(note.text)}</textarea>
          <div class="note-edit-actions">
            <button class="ghost-btn note-edit-cancel" type="button">取消 (Esc)</button>
            <button class="primary-btn note-edit-save" type="button">保存 (Ctrl+Enter)</button>
          </div>
        </div>
      `;
      const textarea = card.querySelector("textarea");
      card.querySelector(".note-edit-cancel").addEventListener("click", () => {
        state.editingNoteId = null;
        renderNotes();
      });
      card.querySelector(".note-edit-save").addEventListener("click", () => {
        saveNoteEdit(note, textarea.value);
      });
      textarea.addEventListener("keydown", (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
          e.preventDefault();
          saveNoteEdit(note, textarea.value);
        } else if (e.key === "Escape") {
          state.editingNoteId = null;
          renderNotes();
        }
      });
      fragment.appendChild(card);
      continue;
    }

    const isConfirming = state.deleteConfirmNoteId === note.id;
    const isMark = note.type === "mark" || note.isMark || (note.text && note.text.startsWith("【标记】"));
    const noteBadgeHtml = `<span class="note-type-badge ${isMark ? "mark" : "custom"}">${isMark ? "标记" : "笔记"}</span>`;
    card.innerHTML = `
      <div class="note-head">
        <div class="note-head-left">
          <button class="note-time timestamp-pill" data-seconds="${note.timestamp}" type="button">${secondsToTimestamp(note.timestamp)}</button>
          ${noteBadgeHtml}
        </div>
        ${state.notesScope !== "current" ? `<span class="note-video-title" style="font-size:11px; color:var(--ink-2); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:140px;">${escapeHtml(note.videoTitle || "")}${Number(note.page) > 1 ? ` (P${note.page})` : ""}</span>` : ""}
        <button class="note-delete${isConfirming ? " confirming" : ""}" type="button" aria-label="删除笔记">${isConfirming ? "确定删除？" : "✕"}</button>
      </div>
      <p class="note-text">${escapeHtml(note.text)}</p>
      <div class="note-actions">
        <button class="note-btn-edit" type="button">编辑</button>
        <button class="note-btn-copy" type="button">复制</button>
        <button class="note-btn-link" type="button">复制链接</button>
        <button class="note-btn-play" type="button">跳转播放</button>
      </div>
    `;

    card.querySelector(".note-time").addEventListener("click", () => playNote(note));
    card.querySelector(".note-btn-play").addEventListener("click", () => playNote(note));

    card.querySelector(".note-btn-edit").addEventListener("click", () => {
      state.editingNoteId = note.id;
      renderNotes();
    });

    card.querySelector(".note-btn-copy").addEventListener("click", async () => {
      await navigator.clipboard.writeText(note.text);
      showToast("已复制笔记文本");
    });

    card.querySelector(".note-btn-link").addEventListener("click", async () => {
      const url = buildBiliVideoUrl(note.videoId, note.page, note.timestamp);
      await navigator.clipboard.writeText(url);
      showToast("已复制时间戳链接");
    });

    const delBtn = card.querySelector(".note-delete");
    delBtn.addEventListener("click", async () => {
      const snapshot = {
        videoId: note.videoId,
        timestamp: Number(note.timestamp) || 0,
        videoTitle: note.videoTitle || state.video?.title || "",
        author: note.author || state.video?.author || "",
        page: Number(note.page || 1),
        text: note.text,
      };
      try {
        await send("deleteNote", { videoId: note.videoId, noteId: note.id });
        await refreshNotes();
        showToast("已删除笔记", "info", {
          actionLabel: "撤销",
          duration: 5000,
          onAction: async () => {
            try {
              await send("saveNote", snapshot);
              await refreshNotes();
              showToast("已撤销删除");
            } catch (err) {
              showToast(`撤销失败：${err.message}`, "error");
            }
          },
        });
      } catch (err) {
        showToast(`删除失败：${err.message}`, "error");
      }
    });

    fragment.appendChild(card);
  }
  notesListEl.appendChild(fragment);
}

async function playNote(note) {
  const currentBvid = state.video?.bvid;
  const currentPage = Number(state.video?.page || 1);
  const notePage = Number(note.page || 1);

  if (note.videoId === currentBvid && notePage === currentPage) {
    await seekTo(note.timestamp);
  } else {
    const url = note.url || buildBiliVideoUrl(note.videoId, note.page, note.timestamp);
    try {
      const newTab = await chrome.tabs.create({ url });
      if (newTab?.id) {
        state.hostTabId = newTab.id;
        state.hostWindowId = newTab.windowId;
      }
    } catch {
      window.open(url, "_blank");
    }
  }
}

async function saveNoteEdit(note, newText) {
  const trimmed = newText.trim();
  if (!trimmed) {
    showToast("笔记内容不能为空", "error");
    return;
  }
  try {
    await send("updateNote", {
      videoId: note.videoId,
      noteId: note.id,
      text: trimmed,
    });
    state.editingNoteId = null;
    showToast("笔记已更新");
    await refreshNotes();
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function saveCurrentNote() {
  const text = noteTextEl.value.trim();
  if (!text || !state.video?.bvid) {
    showToast("请先输入笔记内容", "error");
    return;
  }
  try {
    await send("saveNote", {
      videoId: state.video.bvid,
      timestamp: state.noteSeconds,
      videoTitle: state.video.title,
      author: state.video.author,
      page: state.video.page || 1,
      text,
    });
    noteTextEl.value = "";
    if (noteCharCountEl) noteCharCountEl.textContent = "0 字";
    showToast("笔记已保存");
    await refreshNotes();
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function captureCurrentTimestampNote() {
  if (state.quickMarkSaving) return;
  if (state.isBrowsingHistory) {
    showToast("正在浏览历史视频，回到当前视频后即可标记", "error");
    return;
  }
  if (!state.video?.bvid) {
    showToast("请先打开一个 B站视频", "error");
    return;
  }

  let cur = Number(state.currentTime) || 0;
  try {
    const res = await sendToTab("getCurrentTime");
    if (Number.isFinite(Number(res?.currentTime))) {
      cur = Number(res.currentTime);
    }
  } catch {}
  // 预留约 3 秒反应缓冲，精准抓到刚刚听到的那一句字幕
  const seconds = Math.max(0, Math.floor(cur) - 3);

  state.quickMarkSaving = true;
  const origQuickText = quickMarkNoteBtn?.querySelector("span")?.textContent || "标记此刻";
  if (quickMarkNoteBtn) {
    quickMarkNoteBtn.disabled = true;
    const span = quickMarkNoteBtn.querySelector("span");
    if (span) span.textContent = "标记中…";
  }
  if (transcriptMarkBtn) transcriptMarkBtn.disabled = true;

  try {
    const result = await send("captureNote", {
      bvid: state.video.bvid,
      cid: state.video.cid,
      aid: state.video.aid,
      page: state.video.page || 1,
      seconds,
      videoTitle: state.video.title,
      author: state.video.author,
    });
    if (!result || result.success === false) {
      throw new Error(result?.error || "标记失败");
    }
    const snippet = String(result.note?.text || "").slice(0, 32);
    await refreshNotes();
    if (state.currentTab !== "notes") {
      showToast(`已标记 ${secondsToTimestamp(seconds)}：${snippet}`, "info", {
        actionLabel: "查看",
        onAction: () => switchTab("notes"),
        duration: 4200,
      });
    } else {
      showToast(`已标记 ${secondsToTimestamp(seconds)}：${snippet}`);
    }
  } catch (err) {
    showToast(`标记失败：${err.message}`, "error");
  } finally {
    state.quickMarkSaving = false;
    if (quickMarkNoteBtn) {
      quickMarkNoteBtn.disabled = false;
      const span = quickMarkNoteBtn.querySelector("span");
      if (span) span.textContent = origQuickText;
    }
    if (transcriptMarkBtn) transcriptMarkBtn.disabled = false;
  }
}

async function polishCurrentNote() {
  const draft = noteTextEl.value.trim();
  if (!draft) {
    showToast("请先在笔记框中输入草稿", "error");
    return;
  }
  const token = ++state.polishReqToken;
  const expected = {
    viewToken: state.viewToken,
    bvid: state.video?.bvid,
    page: Number(state.video?.page || 1),
    token,
  };
  polishNoteBtn.disabled = true;
  polishNoteBtn.textContent = "润色中…";
  try {
    const res = await send("polishText", { draft, text: draft });
    if (!isCurrentTarget(expected, "polishReqToken")) return;
    noteTextEl.value = res.text;
    if (noteCharCountEl) noteCharCountEl.textContent = `${res.text.length} 字`;
    showToast("笔记已由 AI 润色");
  } catch (err) {
    if (isCurrentTarget(expected, "polishReqToken")) {
      showToast(err.message, "error");
    }
  } finally {
    if (isCurrentTarget(expected, "polishReqToken")) {
      polishNoteBtn.disabled = false;
      polishNoteBtn.textContent = "AI 润色";
    }
  }
}

// ============================================================
// 设置 (Settings)
// ============================================================

function collectAiApiKeysRaw() {
  return formatApiKeyList([apiKeyInput?.value || "", aiBackupKeysInput?.value || ""]);
}

function collectAsrApiKeysRaw() {
  return formatApiKeyList([asrGroqApiKeyInput?.value || "", asrGroqBackupKeysInput?.value || ""]);
}

function populateKeyInputs(raw, mainInput, backupInput, wrapEl) {
  const keys = parseApiKeyList(raw);
  if (mainInput) mainInput.value = keys[0] || "";
  if (backupInput) backupInput.value = keys.slice(1).join("\n");
  if (wrapEl && keys.length > 1) wrapEl.classList.remove("hidden");
}

function updateKeyCountHints() {
  const aiCount = parseApiKeyList(collectAiApiKeysRaw()).length;
  if (aiKeyCountHint) {
    aiKeyCountHint.textContent = aiCount >= 2 ? `共 ${aiCount} 个 · 自动切换` : "";
  }
  if (toggleAiBackupKeysBtn && aiBackupKeysWrap) {
    const open = !aiBackupKeysWrap.classList.contains("hidden");
    toggleAiBackupKeysBtn.textContent = open ? "收起备用" : "+ 备用 Key";
  }
  const asrCount = parseApiKeyList(collectAsrApiKeysRaw()).length;
  if (asrKeyCountHint) {
    asrKeyCountHint.textContent = asrCount >= 2 ? `共 ${asrCount} 个 · 自动切换` : "";
  }
  if (toggleAsrBackupKeysBtn && asrGroqBackupKeysWrap) {
    const open = !asrGroqBackupKeysWrap.classList.contains("hidden");
    toggleAsrBackupKeysBtn.textContent = open ? "收起备用" : "+ 备用 Key";
  }
}

async function loadSettings() {
  try {
    const result = await send("getSettings");
    state.settings = result.settings;
    populateKeyInputs(state.settings.aiApiKey, apiKeyInput, aiBackupKeysInput, aiBackupKeysWrap);
    populateKeyInputs(state.settings.asrGroqApiKey, asrGroqApiKeyInput, asrGroqBackupKeysInput, asrGroqBackupKeysWrap);
    updateKeyCountHints();
    asrModelSelect.value = state.settings.asrModel || "whisper-large-v3";
    asrLanguageSelect.value = state.settings.asrLanguage || "auto";
    if (webSearchProviderSelect) {
      webSearchProviderSelect.value = state.settings.webSearchProvider || "exa";
      updateWebSearchPlaceholder();
    }
    if (webSearchApiKeyInput) webSearchApiKeyInput.value = state.settings.webSearchApiKey || "";
    if (webSearchBaseUrlInput) webSearchBaseUrlInput.value = state.settings.webSearchBaseUrl || "";
    if (webSearchMaxResultsSelect) {
      webSearchMaxResultsSelect.value = String(state.settings.webSearchMaxResults || 5);
    }
    baseUrlInput.value = state.settings.aiBaseUrl || "";
    const savedModel = String(state.settings.aiModel || "").trim();
    if (savedModel) {
      setModelSelectOptions([savedModel], savedModel);
    } else {
      setModelSelectOptions([], "__custom__");
    }
    modelInput.value = "";
    syncThinkingLevelControls(state.settings.thinkingLevel || "off");
    syncServiceTierControls(state.settings.serviceTier || "default");
    syncAutoOverviewCheckboxes(state.settings.autoOverviewOnOpen);
    syncAutoOverviewTabSwitchCheckboxes(state.settings.autoOverviewOnTabSwitch);
    if (state.settings.arcGrainMode) {
      arcGrainMode = normalizeGrainMode(state.settings.arcGrainMode);
      renderArcSpaceTheme();
    }
    if (belowMiniAnchorSelect) {
      belowMiniAnchorSelect.value = state.settings.belowMiniAnchor || "toolbar-after";
    }
    syncHeaderLayoutChrome();
    if (autoMinimizeQuickCheckbox) {
      autoMinimizeQuickCheckbox.checked = state.settings.autoMinimizeOnOutsideClick !== false;
    }
    if (dragDockMagnetQuickCheckbox) {
      dragDockMagnetQuickCheckbox.checked = state.settings.dragDockMagnet !== false;
    }
    if (cardFoldPolicySelect) {
      cardFoldPolicySelect.value = normalizeFoldPolicy(state.settings.cardFoldPolicy);
    }
    if (belowFoldPolicySelect) {
      belowFoldPolicySelect.value = normalizeFoldPolicy(state.settings.belowFoldPolicy);
    }
    syncMiniCapsuleStyleControls(state.settings.miniCapsuleStyle);
    syncMiniScrollBehaviorControls(state.settings.miniScrollBehavior);
    syncBelowMinimizeTargetControls(state.settings.belowMinimizeTarget);
    syncWorkspacePresetButtons();
    applyOverviewDensity(state.settings.overviewDensity || "compact");
    updateChatWebSearchButton();
    targetLanguageSelect.value = state.settings.targetLanguage || "English";
    customLanguageInput.value = state.settings.customLanguage || "";
    showMarkButtonCheckbox.checked = Boolean(state.settings.showMarkButton);
    showBrandTextCheckbox.checked = normalizeShowBrandText(state.settings.showBrandText, true);
    transcriptAutoFollowCheckbox.checked = state.settings.transcriptAutoFollow !== false;
    updateCustomVisibility();
    setTypographyControls(state.settings);
    state.settingsLoaded = true;
    renderNavigationEditor(state.settings);
    const firstNavigationLoad = !state.navigationStartupApplied;
    applyNavigationLayout(state.settings, { ensureActive: !firstNavigationLoad });
    updateSettingsBadges();
    if (firstNavigationLoad) {
      state.navigationStartupApplied = true;
      if (preferencesWindow) switchTab("settings", {persist:false});
      else await restoreStartupNavigationTab();
    }
    if (state.pendingAutoOverview && state.settings.autoOverviewOnOpen && !preferencesWindow) {
      handlePanelOpened();
    }
  } catch (error) {
    showToast(error.message, "error");
  }
}

function updateSettingsBadges() {
  const model = modelSelect.value === "__custom__" ? modelInput.value.trim() : modelSelect.value;
  const address = baseUrlInput.value.trim();
  let safeEndpoint=false,local=false;
  try {const u=new URL(address);local=["localhost","127.0.0.1","[::1]"].includes(u.hostname);safeEndpoint=u.protocol==="https:" || (local && u.protocol==="http:");} catch {}
  const aiKeyCount = parseApiKeyList(collectAiApiKeysRaw()).length;
  const filled = Boolean(model && safeEndpoint && (local || aiKeyCount > 0));
  aiConfigBadge.textContent = filled
    ? (aiKeyCount >= 2 ? `已填写 · ${aiKeyCount} Keys` : "已填写")
    : (aiKeyCount > 0 || model || address) ? "待补全" : "未配置";
  aiConfigBadge.className = filled ? "accordion-badge ok" : "accordion-badge";

  const asrKeyCount = parseApiKeyList(collectAsrApiKeysRaw()).length;
  if (asrKeyCount > 0) {
    const modelLabel = asrModelSelect.value.includes("turbo") ? "Turbo" : "Large V3";
    groqConfigBadge.textContent = asrKeyCount >= 2 ? `${modelLabel} · ${asrKeyCount} Keys` : modelLabel;
    groqConfigBadge.className = "accordion-badge ok";
  } else {
    groqConfigBadge.textContent = "未配置";
    groqConfigBadge.className = "accordion-badge";
  }
  updateKeyCountHints();

  if (webSearchConfigBadge && webSearchApiKeyInput) {
    if (webSearchApiKeyInput.value.trim()) {
      const pLabel = WEB_SEARCH_PROVIDERS[webSearchProviderSelect?.value]?.label || "Exa";
      webSearchConfigBadge.textContent = `${pLabel} 已填写`;
      webSearchConfigBadge.className = "accordion-badge ok";
    } else {
      webSearchConfigBadge.textContent = "未配置";
      webSearchConfigBadge.className = "accordion-badge";
    }
  }

  const navigation = normalizeNavigationSettings(state.settings);
  if (navigationConfigBadge) {
    navigationConfigBadge.textContent = `${visibleNavigationTabs(navigation).length}/${NAV_TAB_IDS.length} 显示`;
  }
  typographyConfigBadge.textContent = `${readingFontSizeRange.value}px`;
  translationConfigBadge.textContent = targetLanguageSelect.value;
  desk.setPrefStatus?.("services", filled ? "已配置" : "未配置");
  desk.setPrefStatus?.("reading", `${readingFontSizeRange.value}px · ${targetLanguageSelect.value}`);
  desk.setPrefStatus?.("library", "本地存储");
}

function setModelSelectOptions(names, selected) {
  modelSelect.replaceChildren();
  for (const name of names) {
    const opt = document.createElement("option");
    opt.value = name;
    opt.textContent = name;
    modelSelect.appendChild(opt);
  }
  const custom = document.createElement("option");
  custom.value = "__custom__";
  custom.textContent = "自定义…";
  modelSelect.appendChild(custom);
  modelSelect.value = selected || "__custom__";
  modelInput.classList.toggle("hidden", modelSelect.value !== "__custom__");
}

function typographyFromControls() {
  const input = {
    readingFontPreset: readingFontPresetSelect.value,
    interfaceFontPreset: interfaceFontPresetSelect.value,
    codeFontPreset: codeFontPresetSelect.value,
    brandFontSize: brandFontSizeRange.value,
    titleFontSize: titleFontSizeRange.value,
    navigationFontSize: navigationFontSizeRange.value,
    controlFontSize: controlFontSizeRange.value,
    overviewButtonFontSize: overviewButtonFontSizeRange.value,
    videoActionButtonSize: videoActionButtonSizeRange.value,
    metaFontSize: metaFontSizeRange.value,
    codeFontSize: codeFontSizeRange.value,
    readingFontSize: readingFontSizeRange.value,
    readingLineHeight: readingLineHeightRange.value,
    readingLetterSpacing: readingLetterSpacingRange.value,
  };
  for (const [region, select, range] of regionTypographyControls) {
    input[`${region}FontPreset`] = select.value;
    input[`${region}FontSize`] = range.value;
  }
  return normalizeTypographySettings(input);
}

function readingAppearanceFromControls() {
  return {
    transcriptAutoFollow: transcriptAutoFollowCheckbox.checked,
    showMarkButton: showMarkButtonCheckbox.checked,
    showBrandText: showBrandTextCheckbox.checked,
    ...typographyFromControls(),
  };
}

let typographySaveTimer = null;
let typographySaveSequence = 0;

async function persistReadingAppearance() {
  if (!state.settingsLoaded) return;
  const sequence = ++typographySaveSequence;
  typographyStatus.textContent = "正在保存阅读外观…";
  typographyStatus.className = "hint";
  try {
    const res = await send("setSettings", { settings: readingAppearanceFromControls() });
    if (sequence !== typographySaveSequence) return;
    state.settings = res.settings;
    typographyStatus.textContent = "✓ 阅读外观已自动保存";
    typographyStatus.className = "hint ok";
  } catch (error) {
    if (sequence !== typographySaveSequence) return;
    typographyStatus.textContent = `自动保存失败：${error.message}`;
    typographyStatus.className = "hint error";
  }
}

function queueReadingAppearanceSave({ immediate = false } = {}) {
  clearTimeout(typographySaveTimer);
  typographySaveTimer = setTimeout(persistReadingAppearance, immediate ? 0 : 280);
}

function setTypographyControls(input) {
  const settings = normalizeTypographySettings(input);
  populateFontOptions();
  readingFontPresetSelect.value = settings.readingFontPreset;
  interfaceFontPresetSelect.value = settings.interfaceFontPreset;
  codeFontPresetSelect.value = settings.codeFontPreset;

  for (const [region, select, range, output] of regionTypographyControls) {
    select.value = settings[`${region}FontPreset`];
    range.value = String(settings[`${region}FontSize`]);
    output.value = `${settings[`${region}FontSize`]} px`;
  }

  for (const [range, output, key] of [
    [brandFontSizeRange, brandFontSizeOutput, "brandFontSize"],
    [titleFontSizeRange, titleFontSizeOutput, "titleFontSize"],
    [navigationFontSizeRange, navigationFontSizeOutput, "navigationFontSize"],
    [controlFontSizeRange, controlFontSizeOutput, "controlFontSize"],
    [overviewButtonFontSizeRange, overviewButtonFontSizeOutput, "overviewButtonFontSize"],
    [videoActionButtonSizeRange, videoActionButtonSizeOutput, "videoActionButtonSize"],
    [metaFontSizeRange, metaFontSizeOutput, "metaFontSize"],
    [codeFontSizeRange, codeFontSizeOutput, "codeFontSize"],
  ]) {
    range.value = String(settings[key]);
    output.value = `${settings[key]} px`;
  }

  readingFontSizeRange.value = String(settings.readingFontSize);
  readingFontSizeOutput.value = `${settings.readingFontSize} px`;
  readingLineHeightRange.value = settings.readingLineHeight.toFixed(1);
  readingLineHeightOutput.value = settings.readingLineHeight.toFixed(1);
  readingLetterSpacingRange.value = settings.readingLetterSpacing.toFixed(2);
  readingLetterSpacingOutput.value = `${settings.readingLetterSpacing.toFixed(2)} em`;

  applyTypographySettings(document.documentElement, settings);
  return settings;
}

function populateFontOptions() {
  const allOptions = getFontOptions(localFontEntries);
  const filtered = filterFontOptions(allOptions, fontSearchInput?.value || "");
  for (const select of fontSelects) {
    if (!select) continue;
    const cur = select.value;
    select.replaceChildren();
    for (const opt of filtered) {
      const el = document.createElement("option");
      el.value = opt.value;
      el.textContent = opt.label;
      select.appendChild(el);
    }
    if (cur) select.value = cur;
  }
}

function navigationSettingsFromEditor() {
  const fallback = normalizeNavigationSettings(state.settings);
  if (!navLayoutList) return fallback;

  const rows = Array.from(navLayoutList.querySelectorAll(".nav-layout-item"));
  if (!rows.length) return fallback;

  const navTabOrder = rows.map((row) => String(row.dataset.tab || "")).filter(Boolean);
  const navHiddenTabs = rows
    .filter((row) => {
      const id = String(row.dataset.tab || "");
      const checkbox = row.querySelector("[data-nav-visible]");
      return id !== "settings" && checkbox && !checkbox.checked;
    })
    .map((row) => String(row.dataset.tab || ""))
    .filter(Boolean);

  return normalizeNavigationSettings({
    ...fallback,
    navTabOrder,
    navHiddenTabs,
    navDefaultTab: navDefaultTabSelect?.value || fallback.navDefaultTab,
    navRememberLastTab: navRememberLastTabCheckbox?.checked ?? fallback.navRememberLastTab,
  });
}

function renderNavigationEditor(input = state.settings) {
  if (!navLayoutList || !navDefaultTabSelect || !navRememberLastTabCheckbox) return;
  const config = normalizeNavigationSettings(input);
  navLayoutList.replaceChildren();

  config.navTabOrder.forEach((id, index) => {
    const row = document.createElement("div");
    row.className = "nav-layout-item";
    row.dataset.tab = id;
    row.draggable = true;

    const handle = document.createElement("span");
    handle.className = "nav-layout-drag-handle";
    handle.textContent = "拖动";
    handle.title = "按住拖动调整顺序";
    row.appendChild(handle);

    const name = document.createElement("span");
    name.className = "nav-layout-name";
    name.textContent = NAV_TAB_LABELS[id] || id;
    row.appendChild(name);

    const visibleLabel = document.createElement("label");
    visibleLabel.className = "nav-layout-visible";
    const visibleInput = document.createElement("input");
    visibleInput.type = "checkbox";
    visibleInput.dataset.navVisible = "true";
    visibleInput.checked = !config.navHiddenTabs.includes(id);
    visibleInput.disabled = id === "settings";
    if (id === "settings") visibleInput.title = "设置页签始终显示";
    const visibleText = document.createElement("span");
    visibleText.textContent = "显示";
    visibleLabel.append(visibleInput, visibleText);
    row.appendChild(visibleLabel);

    for (const [direction, label, disabled] of [
      ["up", "上移", index === 0],
      ["down", "下移", index === config.navTabOrder.length - 1],
    ]) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ghost-btn nav-layout-move";
      button.dataset.navMove = direction;
      button.textContent = label;
      button.disabled = disabled;
      row.appendChild(button);
    }

    navLayoutList.appendChild(row);
  });

  const visibleTabs = visibleNavigationTabs(config);
  navDefaultTabSelect.replaceChildren();
  for (const id of visibleTabs) {
    const option = document.createElement("option");
    option.value = id;
    option.textContent = NAV_TAB_LABELS[id] || id;
    navDefaultTabSelect.appendChild(option);
  }
  navDefaultTabSelect.value = visibleTabs.includes(config.navDefaultTab)
    ? config.navDefaultTab
    : visibleTabs[0] || "settings";
  navRememberLastTabCheckbox.checked = config.navRememberLastTab;

  if (navigationConfigBadge) {
    navigationConfigBadge.textContent = `${visibleTabs.length}/${NAV_TAB_IDS.length} 显示`;
  }
  renderQuickNavigationControls(config);
}

function renderQuickNavigationControls(input = state.settings) {
  const config = normalizeNavigationSettings(input);
  const visibleTabs = visibleNavigationTabs(config);
  if (startupModuleQuickSelect) {
    startupModuleQuickSelect.replaceChildren();
    const rememberOpt = document.createElement("option");
    rememberOpt.value = "__remember__";
    rememberOpt.textContent = "记住上次停留";
    startupModuleQuickSelect.appendChild(rememberOpt);
    for (const id of visibleTabs) {
      const opt = document.createElement("option");
      opt.value = id;
      opt.textContent = NAV_TAB_LABELS[id] || id;
      startupModuleQuickSelect.appendChild(opt);
    }
    startupModuleQuickSelect.value = config.navRememberLastTab
      ? "__remember__"
      : visibleTabs.includes(config.navDefaultTab)
        ? config.navDefaultTab
        : visibleTabs[0] || "__remember__";
  }

  if (!quickNavOrderList) return;
  quickNavOrderList.replaceChildren();
  config.navTabOrder.forEach((id, index) => {
    const isVisible = !config.navHiddenTabs.includes(id);
    const row = document.createElement("div");
    row.className = `quick-nav-item${isVisible ? "" : " is-hidden-tab"}`;
    row.dataset.tab = id;
    row.draggable = true;

    const grip = document.createElement("span");
    grip.className = "quick-nav-grip";
    grip.textContent = "⋮";
    grip.title = "按住拖动排序";
    row.appendChild(grip);

    const label = document.createElement("label");
    label.className = "quick-nav-label";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.dataset.quickNavVisible = "true";
    checkbox.checked = isVisible;
    checkbox.disabled = id === "settings";
    if (id === "settings") checkbox.title = "设置页签始终保留";
    const text = document.createElement("span");
    text.textContent = id === "settings" ? `${NAV_TAB_LABELS[id] || id}（常驻）` : (NAV_TAB_LABELS[id] || id);
    label.append(checkbox, text);
    row.appendChild(label);

    for (const [direction, symbol, title, disabled] of [
      ["up", "↑", "上移", index === 0],
      ["down", "↓", "下移", index === config.navTabOrder.length - 1],
    ]) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "quick-nav-move";
      btn.dataset.quickNavMove = direction;
      btn.textContent = symbol;
      btn.title = title;
      btn.setAttribute("aria-label", `${NAV_TAB_LABELS[id] || id}${title}`);
      btn.disabled = disabled;
      row.appendChild(btn);
    }
    quickNavOrderList.appendChild(row);
  });
}

function navigationSettingsFromQuickEditor() {
  const fallback = normalizeNavigationSettings(state.settings);
  if (!quickNavOrderList) return fallback;
  const rows = Array.from(quickNavOrderList.querySelectorAll(".quick-nav-item"));
  if (!rows.length) return fallback;
  const navTabOrder = rows.map((row) => String(row.dataset.tab || "")).filter(Boolean);
  const navHiddenTabs = rows
    .filter((row) => {
      const id = String(row.dataset.tab || "");
      const checkbox = row.querySelector("[data-quick-nav-visible]");
      return id !== "settings" && checkbox && !checkbox.checked;
    })
    .map((row) => String(row.dataset.tab || ""))
    .filter(Boolean);
  return normalizeNavigationSettings({
    ...fallback,
    navTabOrder,
    navHiddenTabs,
  });
}

function commitQuickNavigationEditorChange() {
  const candidate = navigationSettingsFromQuickEditor();
  renderNavigationEditor(candidate);
  applyNavigationLayout(candidate);
  persistNavigationLayout(candidate);
}

function applyNavigationLayout(input = state.settings, { ensureActive = true } = {}) {
  const config = normalizeNavigationSettings(input);
  const nav = document.querySelector(".tabs");
  if (!nav) return config;

  for (const id of config.navTabOrder) {
    const button = $(`tab-btn-${id}`);
    if (button) button.dataset.order = String(config.navTabOrder.indexOf(id));
  }
  for (const id of NAV_TAB_IDS) {
    const button = $(`tab-btn-${id}`);
    if (!button) continue;
    const hidden = config.navHiddenTabs.includes(id);
    button.classList.toggle("hidden", hidden);
    button.setAttribute("aria-hidden", String(hidden));
  }

  desk.layout(config.navTabOrder, config.navHiddenTabs);
  if (ensureActive) {
    const visible = visibleNavigationTabs(config);
    if (!visible.includes(state.currentTab)) {
      switchTab(config.navDefaultTab, { persist: false });
    }
  }
  return config;
}

async function restoreStartupNavigationTab() {
  const config = normalizeNavigationSettings(state.settings);
  const visible = visibleNavigationTabs(config);
  let target = config.navDefaultTab;
  if (state.settings.autoOverviewOnOpen && visible.includes("overview") && !preferencesWindow) {
    target = "overview";
    state.pendingAutoOverview = true;
  } else if (config.navRememberLastTab) {
    try {
      const { lastActiveTab } = await chrome.storage.local.get("lastActiveTab");
      if (visible.includes(lastActiveTab)) target = lastActiveTab;
    } catch {}
  }
  switchTab(target, { persist: false });
  if (state.settings.autoOverviewOnOpen && target === "overview" && !preferencesWindow) {
    maybeRunAutoOverviewOnOpen({ reason: "open" }).catch(() => {});
  } else if (state.settings.autoOverviewOnTabSwitch && target === "overview" && !preferencesWindow) {
    maybeRunAutoOverviewOnOpen({ reason: "tab-switch" }).catch(() => {});
  }
  syncHeaderLayoutChrome();
}

async function persistNavigationLayout(candidate = navigationSettingsFromEditor()) {
  if (!state.settingsLoaded) return;
  const sequence = ++state.navigationSaveSequence;
  const config = normalizeNavigationSettings(candidate);
  applyNavigationLayout(config);
  if (navLayoutStatus) {
    navLayoutStatus.textContent = "正在保存页签布局…";
    navLayoutStatus.className = "hint";
  }

  try {
    const res = await send("setSettings", { settings: config });
    if (sequence !== state.navigationSaveSequence) return;
    state.settings = res.settings;
    renderNavigationEditor(state.settings);
    applyNavigationLayout(state.settings);
    updateSettingsBadges();
    if (navLayoutStatus) {
      navLayoutStatus.textContent = "页签布局已自动保存";
      navLayoutStatus.className = "hint ok";
    }
  } catch (error) {
    if (sequence !== state.navigationSaveSequence) return;
    renderNavigationEditor(state.settings);
    applyNavigationLayout(state.settings);
    if (navLayoutStatus) {
      navLayoutStatus.textContent = `页签布局保存失败：${error.message}`;
      navLayoutStatus.className = "hint error";
    }
  }
}

function commitNavigationEditorChange() {
  const candidate = navigationSettingsFromEditor();
  renderNavigationEditor(candidate);
  applyNavigationLayout(candidate);
  persistNavigationLayout(candidate);
}

async function saveSettings() {
  if ($("saveSettingsBtn").disabled) return;
  const revision = desk.saving();
  const modelVal = modelSelect.value === "__custom__" ? modelInput.value.trim() : modelSelect.value;
  const settings = {
    aiApiKey: collectAiApiKeysRaw(),
    asrGroqApiKey: collectAsrApiKeysRaw(),
    asrModel: asrModelSelect.value,
    asrLanguage: asrLanguageSelect.value,
    webSearchProvider: webSearchProviderSelect ? webSearchProviderSelect.value : "exa",
    webSearchApiKey: webSearchApiKeyInput ? webSearchApiKeyInput.value.trim() : "",
    webSearchBaseUrl: webSearchBaseUrlInput ? webSearchBaseUrlInput.value.trim() : "",
    webSearchMaxResults: webSearchMaxResultsSelect ? Number(webSearchMaxResultsSelect.value) || 5 : 5,
    chatWebSearchEnabled: Boolean(state.settings.chatWebSearchEnabled),
    aiBaseUrl: baseUrlInput.value.trim(),
    aiModel: modelVal,
    thinkingLevel: thinkingLevelSelect.value,
    serviceTier: serviceTierSelect ? serviceTierSelect.value : state.settings.serviceTier || "default",
    headerLayoutMode: normalizeHeaderLayoutMode(state.settings.headerLayoutMode),
    cardHeaderLayoutMode: normalizeHeaderLayoutMode(state.settings.cardHeaderLayoutMode ?? state.settings.headerLayoutMode),
    belowHeaderLayoutMode: normalizeHeaderLayoutMode(state.settings.belowHeaderLayoutMode ?? state.settings.headerLayoutMode),
    belowMiniAnchor: belowMiniAnchorSelect ? belowMiniAnchorSelect.value : state.settings.belowMiniAnchor || "toolbar-after",
    belowMiniOffset: state.settings.belowMiniOffset || { x: 0, y: 0 },
    arcGrainMode: normalizeGrainMode(arcGrainMode),
    autoOverviewOnOpen: autoOverviewOnOpenCheckbox ? autoOverviewOnOpenCheckbox.checked : Boolean(state.settings.autoOverviewOnOpen),
    autoOverviewOnTabSwitch: autoOverviewOnTabSwitchQuickCheckbox
      ? autoOverviewOnTabSwitchQuickCheckbox.checked
      : Boolean(state.settings.autoOverviewOnTabSwitch),
    autoMinimizeOnOutsideClick: autoMinimizeQuickCheckbox ? autoMinimizeQuickCheckbox.checked : state.settings.autoMinimizeOnOutsideClick !== false,
    miniCapsuleStyle: state.settings.miniCapsuleStyle === "full" ? "full" : "compact",
    miniScrollBehavior: state.settings.miniScrollBehavior === "page" ? "page" : "fixed",
    belowMinimizeTarget: state.settings.belowMinimizeTarget === "remember" ? "remember" : "slot",
    dragDockMagnet: dragDockMagnetQuickCheckbox ? dragDockMagnetQuickCheckbox.checked : state.settings.dragDockMagnet !== false,
    cardFoldPolicy: cardFoldPolicySelect ? normalizeFoldPolicy(cardFoldPolicySelect.value) : normalizeFoldPolicy(state.settings.cardFoldPolicy),
    belowFoldPolicy: belowFoldPolicySelect ? normalizeFoldPolicy(belowFoldPolicySelect.value) : normalizeFoldPolicy(state.settings.belowFoldPolicy),
    overviewDensity: overviewDensitySelect ? overviewDensitySelect.value : state.settings.overviewDensity || "compact",
    targetLanguage: targetLanguageSelect.value,
    customLanguage: customLanguageInput.value.trim(),
    showMarkButton: showMarkButtonCheckbox.checked,
    showBrandText: showBrandTextCheckbox.checked,
    transcriptAutoFollow: transcriptAutoFollowCheckbox.checked,
    ...navigationSettingsFromEditor(),
    ...typographyFromControls(),
  };
  try {
    const res = await send("setSettings", { settings });
    state.settings = res.settings;
    syncThinkingLevelControls(state.settings.thinkingLevel);
    syncServiceTierControls(state.settings.serviceTier);
    syncAutoOverviewCheckboxes(state.settings.autoOverviewOnOpen);
    syncAutoOverviewTabSwitchCheckboxes(state.settings.autoOverviewOnTabSwitch);
    syncHeaderLayoutChrome();
    if (autoMinimizeQuickCheckbox) {
      autoMinimizeQuickCheckbox.checked = state.settings.autoMinimizeOnOutsideClick !== false;
    }
    if (dragDockMagnetQuickCheckbox) {
      dragDockMagnetQuickCheckbox.checked = state.settings.dragDockMagnet !== false;
    }
    if (cardFoldPolicySelect) {
      cardFoldPolicySelect.value = normalizeFoldPolicy(state.settings.cardFoldPolicy);
    }
    if (belowFoldPolicySelect) {
      belowFoldPolicySelect.value = normalizeFoldPolicy(state.settings.belowFoldPolicy);
    }
    syncMiniCapsuleStyleControls(state.settings.miniCapsuleStyle);
    syncMiniScrollBehaviorControls(state.settings.miniScrollBehavior);
    syncBelowMinimizeTargetControls(state.settings.belowMinimizeTarget);
    syncWorkspacePresetButtons();
    applyOverviewDensity(state.settings.overviewDensity);
    updateChatWebSearchButton();
    updateSettingsBadges();
    typographyStatus.textContent = "✓ 所有设置已保存";
    typographyStatus.className = "hint ok";
    desk.saved(revision);
    showToast("设置已保存");
  } catch (err) {
    desk.failed();
    showToast(err.message, "error");
  }
}

// ============================================================
// 标签页切换与键盘无障碍
// ============================================================

function switchTab(tab, { persist = true } = {}) {
  const config = normalizeNavigationSettings(state.settings);
  const visible = visibleNavigationTabs(config);
  const target = visible.includes(tab)
    ? tab
    : visible.includes(config.navDefaultTab)
      ? config.navDefaultTab
      : visible[0] || "settings";

  if (state.currentTab) fx.scrollMemory.save(state.currentTab);
  state.currentTab = target;
  document.querySelectorAll(".tabs .tab").forEach((btn) => {
    const isActive = btn.dataset.tab === target;
    btn.classList.toggle("active", isActive);
    btn.setAttribute("aria-selected", String(isActive));
    btn.setAttribute("tabindex", isActive ? "0" : "-1");
  });
  desk.select(target);
  document.querySelectorAll(".panel").forEach((panel) => {
    panel.classList.toggle("active", panel.id === `tab-${target}`);
  });

  if (persist && state.settingsLoaded && config.navRememberLastTab) {
    chrome.storage.local.set({ lastActiveTab: target }).catch(() => {});
  }
  document.dispatchEvent(new CustomEvent("bili-digest:tabchange", { detail: { tab: target } }));
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(() => {
      if (!(target === "transcript" && state.settings.transcriptAutoFollow && !state.autoFollowPausedByUser)) {
        fx.scrollMemory.restore(target);
      }
      updateReadingProgress();
    });
  }

  if (target === "transcript") {
    scrollToActiveSegment();
  } else if (target === "overview" && !state.overview && !state.overviewGenerating) {
    if (state.settings.autoOverviewOnTabSwitch && !preferencesWindow) {
      maybeRunAutoOverviewOnOpen({ reason: "tab-switch" }).catch(() => {});
    } else {
      loadCachedOverview();
    }
  } else if (target === "notes") {
    refreshNotes();
  } else if (target === "chat" && !state.chatLoaded) {
    loadChat();
  } else if (target === "settings" && !state.settingsLoaded) {
    loadSettings();
  }
  syncHeaderLayoutChrome();
}

function updateTranslateButton() {
  const has = state.segments.length > 0;
  const complete = has && state.translations.length === state.segments.length;
  translateBtn.disabled = !has || complete || state.translating;
  const fullLabel = state.translating ? "翻译中…" : complete ? "已翻译" : "翻译";
  const shortLabel = state.translating ? "译…" : complete ? "已译" : "译";
  const fullEl = translateBtn.querySelector(".lbl-full");
  const shortEl = translateBtn.querySelector(".lbl-short");
  if (fullEl && shortEl) {
    fullEl.textContent = fullLabel;
    shortEl.textContent = shortLabel;
  } else {
    translateBtn.textContent = fullLabel;
  }
}

async function openExplain(index) {
  const seg = state.segments[index];
  if (!seg) return;
  const token = ++state.explainReqToken;
  const expected = {
    viewToken: state.viewToken,
    bvid: state.video?.bvid,
    cid: Number(state.video?.cid) || 0,
    page: Number(state.video?.page) || 1,
    token,
  };

  state.lastFocusedElBeforeExplain = document.activeElement;
  explainOriginalEl.textContent = seg.content;
  explainResultEl.textContent = "AI 正在深入分析该句背景与含义…";
  explainSheetEl.classList.remove("hidden");
  closeExplainBtn.focus();

  try {
    const res = await send("explainSelection", {
      text: seg.content,
      context: state.segments.slice(Math.max(0, index - 2), index + 3).map((s) => s.content).join("\n"),
    });
    if (!isCurrentTarget(expected, "explainReqToken")) return;
    explainResultEl.innerHTML = renderMarkdown(res.text);
  } catch (err) {
    if (isCurrentTarget(expected, "explainReqToken")) {
      explainResultEl.textContent = `解释失败：${err.message}`;
    }
  }
}

function closeExplainSheet() {
  explainSheetEl.classList.add("hidden");
  if (state.lastFocusedElBeforeExplain && typeof state.lastFocusedElBeforeExplain.focus === "function") {
    try {
      state.lastFocusedElBeforeExplain.focus();
    } catch {}
  }
}

function updateCustomVisibility() {
  customLanguageInput.classList.toggle("hidden", targetLanguageSelect.value !== "custom");
}

// ============================================================
// 事件绑定
// ============================================================

// 1. 顶层 Tab 切换与方向键导航
const tabButtons = Array.from(document.querySelectorAll(".tabs .tab"));
const visibleTabButtons = btn => Array.from(btn.parentElement.querySelectorAll(".tab:not(.hidden)"));
tabButtons.forEach((btn) => {
  btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  btn.addEventListener("keydown", (e) => {
    const visible = visibleTabButtons(btn);
    const idx = visible.indexOf(btn);
    if (idx < 0 || !visible.length) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      const next = visible[(idx + 1) % visible.length];
      next.focus();
      switchTab(next.dataset.tab);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prev = visible[(idx - 1 + visible.length) % visible.length];
      prev.focus();
      switchTab(prev.dataset.tab);
    }
  });
});

themeToggleBtn.addEventListener("click", toggleTheme);

// 2. 字幕工具栏与模式切换
const modeButtons = Array.from(document.querySelectorAll(".mode-switch [data-mode]"));
modeButtons.forEach((btn, idx) => {
  btn.addEventListener("click", () => {
    state.mode = btn.dataset.mode;
    modeButtons.forEach((b) => {
      const active = b === btn;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", String(active));
      b.setAttribute("tabindex", active ? "0" : "-1");
    });
    hideOriginalBtn.classList.toggle("hidden", state.mode !== "bilingual");
    syncCompactBilingualBtn();
    syncTranscriptSubbarState();
    renderSegments();
  });
  btn.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") {
      const next = modeButtons[(idx + 1) % modeButtons.length];
      next.focus();
      next.click();
    } else if (e.key === "ArrowLeft") {
      const prev = modeButtons[(idx - 1 + modeButtons.length) % modeButtons.length];
      prev.focus();
      prev.click();
    }
  });
});

hideOriginalBtn.addEventListener("click", () => {
  state.hideOriginal = !state.hideOriginal;
  hideOriginalBtn.textContent = state.hideOriginal ? "显示原文" : "隐藏原文";
  renderSegments();
});

trackSelect.addEventListener("change", () => {
  if (trackSelect.value && trackSelect.value !== state.track?.lan) {
    ++state.translationReqToken;
    state.translating = false;
    translationTrackEl.classList.add("hidden");
    state.translations = [];
    loadTranscript({ lan: trackSelect.value });
  }
});

partSelect.addEventListener("change", () => {
  sendToTab("switchPart", { page: Number(partSelect.value) || 1 });
});

let transcriptSearchDebounce = null;
let notesSearchDebounce = null;
let historySearchDebounce = null;

searchToggleBtn.addEventListener("click", () => toggleSearch());
searchCloseBtn.addEventListener("click", () => toggleSearch(false));
transcriptSearchClearBtn?.addEventListener("click", () => {
  transcriptSearchInput.value = "";
  executeSearch("");
  transcriptSearchInput.focus();
});
transcriptSearchInput.addEventListener("input", () => {
  if (transcriptSearchDebounce) clearTimeout(transcriptSearchDebounce);
  transcriptSearchDebounce = setTimeout(() => executeSearch(transcriptSearchInput.value), 120);
});
transcriptSearchInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    if (transcriptSearchDebounce) clearTimeout(transcriptSearchDebounce);
    if (transcriptSearchInput.value.trim() !== state.searchQuery) {
      executeSearch(transcriptSearchInput.value);
    } else {
      navigateSearch(e.shiftKey ? -1 : 1);
    }
  } else if (e.key === "Escape") {
    toggleSearch(false);
  }
});
searchPrevBtn.addEventListener("click", () => navigateSearch(-1));
searchNextBtn.addEventListener("click", () => navigateSearch(1));

autoFollowBtn.addEventListener("click", () => {
  state.settings.transcriptAutoFollow = !state.settings.transcriptAutoFollow;
  autoFollowBtn.classList.toggle("active", state.settings.transcriptAutoFollow);
  transcriptAutoFollowCheckbox.checked = state.settings.transcriptAutoFollow;
  showToast(state.settings.transcriptAutoFollow ? "已开启自动跟随播放" : "已关闭自动跟随");
});

// 3. 用户真实交互监听（防程序自身滚动误判）
function markUserInteraction() {
  state.userInteracting = true;
  if (state.userInteractTimer) clearTimeout(state.userInteractTimer);
  state.userInteractTimer = setTimeout(() => {
    state.userInteracting = false;
  }, 1000);
}

segmentsEl.addEventListener("wheel", markUserInteraction, { passive: true });
segmentsEl.addEventListener("touchmove", markUserInteraction, { passive: true });
segmentsEl.addEventListener("pointerdown", markUserInteraction, { passive: true });
segmentsEl.addEventListener("keydown", (e) => {
  if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"].includes(e.key)) {
    markUserInteraction();
  }
});

segmentsEl.addEventListener("scroll", () => {
  updateReadingProgress();
  if (state.isProgrammaticScroll) return;
  if (state.userInteracting && !state.autoFollowPausedByUser && state.settings.transcriptAutoFollow) {
    state.autoFollowPausedByUser = true;
    resumeFollowPill.classList.remove("hidden");
  }
});

resumeFollowPill.addEventListener("click", () => {
  state.autoFollowPausedByUser = false;
  resumeFollowPill.classList.add("hidden");
  scrollToActiveSegment();
});

translateBtn.addEventListener("click", async () => {
  if (state.translating || !state.segments.length) return;
  const token = ++state.translationReqToken;
  const expected = {
    viewToken: state.viewToken,
    bvid: state.video.bvid,
    cid: Number(state.video.cid) || 0,
    page: Number(state.video.page) || 1,
    token,
  };
  state.translating = true;
  updateTranslateButton();
  translationTrackEl.classList.remove("hidden");
  setProgress(0);
  try {
    const res = await send("translate", {
      bvid: state.video.bvid,
      cid: state.video.cid,
      page: state.video.page || 1,
      token,
      viewToken: state.viewToken,
      lan: state.track?.lan || "",
      segments: state.segments,
      targetLanguage: effectiveTargetLanguage(),
    });
    if (isCurrentTarget(expected, "translationReqToken")) {
      state.translations = res.texts || [];
      renderSegments();
    }
  } catch (err) {
    if (isCurrentTarget(expected, "translationReqToken")) showToast(err.message, "error");
  } finally {
    if (isCurrentTarget(expected, "translationReqToken")) {
      state.translating = false;
      translationTrackEl.classList.add("hidden");
      updateTranslateButton();
    }
  }
});

copyTranscriptBtn.addEventListener("click", async () => {
  if (!state.segments.length) return;
  const text = state.segments.map((s, i) => {
    const t = secondsToTimestamp(s.from);
    const tr = state.mode === "bilingual" && state.translations[i] ? `\n   ${state.translations[i]}` : "";
    return `[${t}] ${s.content}${tr}`;
  }).join("\n");
  await navigator.clipboard.writeText(text);
  showToast("已复制全部字幕");
});

exportBtn.addEventListener("click", () => exportMarkdownFile(false));
exportWithOverviewBtn.addEventListener("click", () => exportMarkdownFile(true));
refreshBtn.addEventListener("click", () => loadTranscript());

async function exportMarkdownFile(includeOverview) {
  if (!state.video?.bvid) return;
  let notesToExport = state.notes;
  try {
    const res = await send("getNotes", { videoId: state.video.bvid });
    if (res?.notes) {
      notesToExport = res.notes.filter((n) => Number(n.page || 1) === Number(state.video.page || 1));
      state.notes = notesToExport;
    }
  } catch {}
  const md = buildMarkdown({
    video: state.video,
    overview: includeOverview ? state.overview : null,
    includeOverview,
    segments: state.segments,
    translations: state.translations,
    notes: notesToExport,
  });
  downloadFile(md, `${state.video.title || state.video.bvid}.md`, "text/markdown");
}

function downloadFile(content, filename, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// 4. 概览
generateOverviewBtn.addEventListener("click", () => loadOverview({ force: false }));
overviewFastModeBtn?.addEventListener("click", toggleQuickFastMode);
overviewThinkingSelect?.addEventListener("change", () => applyQuickThinkingLevel(overviewThinkingSelect.value));
regenerateOverviewBtn.addEventListener("click", () => loadOverview({ force: true }));
exportOverviewBtn.addEventListener("click", () => {
  if (!state.overview) return;
  const md = buildOverviewMarkdown({ video: state.video, overview: state.overview });
  downloadFile(md, `${state.video.title || state.video.bvid}-概览.md`, "text/markdown");
});

// 5. 对话
sendChatBtn.addEventListener("click", sendChat);
chatWebSearchBtn?.addEventListener("click", toggleChatWebSearch);
chatFastModeBtn?.addEventListener("click", toggleQuickFastMode);
chatThinkingSelect?.addEventListener("change", () => applyQuickThinkingLevel(chatThinkingSelect.value));
regenerateChatBtn.addEventListener("click", regenerateChat);
chatInput.addEventListener("input", resizeChatInput);
chatInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    if (!state.chatSending) sendChat();
  }
});

chatQuickPrompts.querySelectorAll(".prompt-chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    chatInput.value = chip.dataset.prompt;
    chatInput.focus();
    resizeChatInput();
  });
});

clearChatBtn.addEventListener("click", async () => {
  if (!window.confirm("确定清空当前对话记录吗？")) return;
  if (state.chatAbortController) {
    state.chatAbortController.abort();
    state.chatAbortController = null;
  }
  ++state.chatReqToken;
  state.chatSending = false;
  setChatSendButtonState(false);
  state.chatMessages = [];
  await chrome.storage.local.remove(chatKey(state.video.bvid, state.video.cid));
  renderChat();
});

exportChatBtn.addEventListener("click", () => {
  if (!state.chatMessages.length) return;
  const md = buildChatMarkdown({ video: state.video, messages: state.chatMessages });
  downloadFile(md, `${state.video.title || state.video.bvid}-对话.md`, "text/markdown");
});

// 对话消息区事件委托（代码复制与时间戳跳播）
chatMessagesEl.addEventListener("click", async (e) => {
  const copyBtn = e.target.closest(".code-copy-btn");
  if (copyBtn) {
    const codeText = copyBtn.closest(".code-block")?.querySelector("pre code")?.textContent || "";
    await navigator.clipboard.writeText(codeText);
    copyBtn.textContent = "已复制";
    setTimeout(() => (copyBtn.textContent = "复制"), 1500);
    return;
  }

  const pill = e.target.closest(".timestamp-pill");
  if (pill) {
    const sec = Number(pill.dataset.seconds);
    if (Number.isFinite(sec)) seekTo(sec);
  }
});

// 概览区事件委托（代码与时间戳）
overviewContentEl.addEventListener("click", (e) => {
  const pill = e.target.closest(".timestamp-pill");
  if (pill) {
    const sec = Number(pill.dataset.seconds);
    if (Number.isFinite(sec)) seekTo(sec);
  }
});

// 6. 笔记
saveNoteBtn.addEventListener("click", saveCurrentNote);
quickMarkNoteBtn?.addEventListener("click", captureCurrentTimestampNote);
transcriptMarkBtn?.addEventListener("click", captureCurrentTimestampNote);
polishNoteBtn.addEventListener("click", polishCurrentNote);
noteTextEl.addEventListener("input", () => {
  if (noteCharCountEl) {
    noteCharCountEl.textContent = `${noteTextEl.value.length} 字`;
  }
});
noteTextEl.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
    e.preventDefault();
    saveCurrentNote();
  }
});

const scopeButtons = Array.from(document.querySelectorAll(".notes-scope [data-scope]"));
scopeButtons.forEach((btn, idx) => {
  btn.addEventListener("click", () => {
    state.notesScope = btn.dataset.scope;
    scopeButtons.forEach((b) => {
      const active = b === btn;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", String(active));
      b.setAttribute("tabindex", active ? "0" : "-1");
    });
    refreshNotes();
  });
  btn.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") {
      const next = scopeButtons[(idx + 1) % scopeButtons.length];
      next.focus();
      next.click();
    } else if (e.key === "ArrowLeft") {
      const prev = scopeButtons[(idx - 1 + scopeButtons.length) % scopeButtons.length];
      prev.focus();
      prev.click();
    }
  });
});

notesSortSelect.addEventListener("change", () => {
  state.notesSort = notesSortSelect.value;
  renderNotes();
});

notesSearchInput.addEventListener("input", () => {
  if (notesSearchDebounce) clearTimeout(notesSearchDebounce);
  notesSearchDebounce = setTimeout(() => {
    state.notesSearchQuery = notesSearchInput.value;
    renderNotes();
  }, 120);
});

exportNotesBtn.addEventListener("click", () => {
  if (!state.notes.length) return;
  const md = buildNotesMarkdown({ video: state.video || {}, notes: state.notes, scope: state.notesScope });
  downloadFile(md, `笔记-${state.video?.title || "导出"}.md`, "text/markdown");
});

// 7. 设置
saveSettingsBtn.addEventListener("click", saveSettings);

navDefaultTabSelect?.addEventListener("change", commitNavigationEditorChange);
navRememberLastTabCheckbox?.addEventListener("change", commitNavigationEditorChange);
navResetLayoutBtn?.addEventListener("click", () => {
  const defaults = normalizeNavigationSettings(NAVIGATION_DEFAULTS);
  renderNavigationEditor(defaults);
  applyNavigationLayout(defaults);
  persistNavigationLayout(defaults);
});

navLayoutList?.addEventListener("change", (event) => {
  if (event.target?.matches?.("[data-nav-visible]")) commitNavigationEditorChange();
});

navLayoutList?.addEventListener("click", (event) => {
  const button = event.target?.closest?.("[data-nav-move]");
  if (!button) return;
  const row = button.closest(".nav-layout-item");
  if (!row) return;
  if (button.dataset.navMove === "up" && row.previousElementSibling) {
    navLayoutList.insertBefore(row, row.previousElementSibling);
  } else if (button.dataset.navMove === "down" && row.nextElementSibling) {
    navLayoutList.insertBefore(row.nextElementSibling, row);
  } else {
    return;
  }
  commitNavigationEditorChange();
});

let draggedNavigationRow = null;
navLayoutList?.addEventListener("dragstart", (event) => {
  const row = event.target?.closest?.(".nav-layout-item");
  if (!row) return;
  draggedNavigationRow = row;
  row.classList.add("dragging");
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", String(row.dataset.tab || ""));
  }
});

navLayoutList?.addEventListener("dragover", (event) => {
  if (!draggedNavigationRow) return;
  event.preventDefault();
  const target = event.target?.closest?.(".nav-layout-item");
  if (!target || target === draggedNavigationRow) return;
  const rect = target.getBoundingClientRect();
  const insertAfter = event.clientY > rect.top + rect.height / 2;
  navLayoutList.insertBefore(draggedNavigationRow, insertAfter ? target.nextSibling : target);
});

navLayoutList?.addEventListener("dragend", () => {
  if (!draggedNavigationRow) return;
  draggedNavigationRow.classList.remove("dragging");
  draggedNavigationRow = null;
  commitNavigationEditorChange();
});
testKeyBtn.addEventListener("click", async () => {
  keyTestResultEl.textContent = "正在测试连接…";
  keyTestResultEl.className = "hint";
  try {
    const res = await send("testApiKey", {
      thinkingLevel: thinkingLevelSelect.value,
      serviceTier: serviceTierSelect ? serviceTierSelect.value : state.settings.serviceTier || "default",
      apiKey: collectAiApiKeysRaw(),
      baseUrl: baseUrlInput.value.trim(),
      model: modelSelect.value === "__custom__" ? modelInput.value.trim() : modelSelect.value,
    });
    if (res.total > 1 && Array.isArray(res.results)) {
      const detail = res.results.map((r) => `#${r.index + 1} ${r.ok ? "可用" : "失败"}`).join("、");
      keyTestResultEl.textContent = `连接成功：${res.validCount}/${res.total} 个 Key 可用（${detail}）`;
    } else {
      keyTestResultEl.textContent = `连接成功：${res.text}`;
    }
    keyTestResultEl.className = "hint ok";
    updateSettingsBadges();
  } catch (err) {
    keyTestResultEl.textContent = err.message;
    keyTestResultEl.className = "hint error";
  }
});

listModelsBtn.addEventListener("click", async () => {
  modelListHint.classList.remove("hidden");
  modelListHint.textContent = "正在拉取模型…";
  try {
    const res = await send("listModels", {
      apiKey: collectAiApiKeysRaw(),
      baseUrl: baseUrlInput.value.trim(),
    });
    setModelSelectOptions(res.models, res.models[0]);
    modelListHint.textContent = `已获取 ${res.models.length} 个模型`;
    modelListHint.className = "hint ok";
  } catch (err) {
    modelListHint.textContent = err.message;
    modelListHint.className = "hint error";
  }
});

testAsrBtn.addEventListener("click", async () => {
  asrTestResultEl.textContent = "正在测试 Groq…";
  asrTestResultEl.className = "hint";
  try {
    const res = await send("testGroqAsr", { apiKey: collectAsrApiKeysRaw() });
    if (res.total > 1 && Array.isArray(res.results)) {
      const detail = res.results.map((r) => `#${r.index + 1} ${r.ok ? "可用" : "失败"}`).join("、");
      asrTestResultEl.textContent = `Groq 测试完成：${res.validCount}/${res.total} 个 Key 可用（${detail}）`;
    } else {
      asrTestResultEl.textContent = res.available ? "Groq 连接成功，Whisper 可用" : "Groq 连接成功";
    }
    asrTestResultEl.className = "hint ok";
    updateSettingsBadges();
  } catch (err) {
    asrTestResultEl.textContent = err.message;
    asrTestResultEl.className = "hint error";
  }
});

function updateWebSearchPlaceholder() {
  if (!webSearchBaseUrlInput) return;
  const provider = webSearchProviderSelect?.value === "tavily" ? "tavily" : "exa";
  webSearchBaseUrlInput.placeholder = `默认：${WEB_SEARCH_PROVIDERS[provider].defaultEndpoint}`;
}

webSearchProviderSelect?.addEventListener("change", () => {
  updateWebSearchPlaceholder();
  updateSettingsBadges();
});

toggleWebSearchKeyBtn?.addEventListener("click", () => {
  if (!webSearchApiKeyInput) return;
  webSearchApiKeyInput.type = webSearchApiKeyInput.type === "text" ? "password" : "text";
});

testWebSearchBtn?.addEventListener("click", async () => {
  if (!webSearchTestResultEl) return;
  webSearchTestResultEl.textContent = "正在测试联网搜索…";
  webSearchTestResultEl.className = "hint";
  testWebSearchBtn.disabled = true;
  try {
    const res = await send("testWebSearch", {
      provider: webSearchProviderSelect?.value || "exa",
      apiKey: webSearchApiKeyInput?.value.trim() || "",
      baseUrl: webSearchBaseUrlInput?.value.trim() || "",
      maxResults: Number(webSearchMaxResultsSelect?.value) || 5,
    });
    webSearchTestResultEl.textContent = `${res.label} 搜索成功（返回 ${res.count} 条结果）`;
    webSearchTestResultEl.className = "hint ok";
    updateSettingsBadges();
  } catch (err) {
    webSearchTestResultEl.textContent = err.message;
    webSearchTestResultEl.className = "hint error";
  } finally {
    testWebSearchBtn.disabled = false;
  }
});

thinkingLevelSelect?.addEventListener("change", () => {
  applyQuickThinkingLevel(thinkingLevelSelect.value);
});

serviceTierSelect?.addEventListener("change", () => {
  applyServiceTier(serviceTierSelect.value, { notify: false });
});

autoOverviewOnOpenCheckbox?.addEventListener("change", () => {
  setAutoOverviewOnOpen(autoOverviewOnOpenCheckbox.checked);
});

autoOverviewOnTabSwitchCheckbox?.addEventListener("change", () => {
  setAutoOverviewOnTabSwitch(autoOverviewOnTabSwitchCheckbox.checked);
});

autoOverviewOnTabSwitchQuickCheckbox?.addEventListener("change", () => {
  setAutoOverviewOnTabSwitch(autoOverviewOnTabSwitchQuickCheckbox.checked);
});

autoOverviewQuickCheckbox?.addEventListener("change", () => {
  setAutoOverviewOnOpen(autoOverviewQuickCheckbox.checked);
});

document.querySelectorAll("[data-workspace-preset]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const presetKey = btn.dataset.workspacePreset;
    const preset = WORKSPACE_PRESETS[presetKey];
    if (!preset) return;
    const patch = { ...preset, navTabOrder: [...preset.navTabOrder], navHiddenTabs: [...preset.navHiddenTabs] };
    state.settings = { ...state.settings, ...patch };
    arcGrainMode = normalizeGrainMode(patch.arcGrainMode);
    renderArcSpaceTheme();
    chrome.storage.local.set({ arcGrainMode }).catch(() => {});
    syncAutoOverviewCheckboxes(state.settings.autoOverviewOnOpen);
    syncAutoOverviewTabSwitchCheckboxes(state.settings.autoOverviewOnTabSwitch);
    if (autoMinimizeQuickCheckbox) autoMinimizeQuickCheckbox.checked = state.settings.autoMinimizeOnOutsideClick !== false;
    if (dragDockMagnetQuickCheckbox) dragDockMagnetQuickCheckbox.checked = state.settings.dragDockMagnet !== false;
    if (cardFoldPolicySelect) cardFoldPolicySelect.value = normalizeFoldPolicy(state.settings.cardFoldPolicy);
    if (belowFoldPolicySelect) belowFoldPolicySelect.value = normalizeFoldPolicy(state.settings.belowFoldPolicy);
    if (belowMiniAnchorSelect) belowMiniAnchorSelect.value = state.settings.belowMiniAnchor || "toolbar-after";
    syncMiniCapsuleStyleControls(state.settings.miniCapsuleStyle);
    syncMiniScrollBehaviorControls(state.settings.miniScrollBehavior);
    syncBelowMinimizeTargetControls(state.settings.belowMinimizeTarget);
    renderNavigationEditor(state.settings);
    applyNavigationLayout(state.settings);
    syncHeaderLayoutChrome();
    try {
      const res = await send("setSettings", { settings: patch });
      if (res?.settings) state.settings = res.settings;
      syncHeaderLayoutChrome();
      syncWorkspacePresetButtons();
      showToast(presetKey === "default" ? "已应用「帧页默认」模式（全部页签开启）" : "已应用「经典完整」模式");
    } catch (err) {
      showToast(`应用预设失败：${err.message}`, "error");
    }
  });
});

dragDockMagnetQuickCheckbox?.addEventListener("change", async () => {
  const on = Boolean(dragDockMagnetQuickCheckbox.checked);
  state.settings.dragDockMagnet = on;
  syncWorkspacePresetButtons();
  try {
    const res = await send("setSettings", { settings: { dragDockMagnet: on } });
    if (res?.settings) state.settings = res.settings;
    syncWorkspacePresetButtons();
    showToast(on ? "已开启拖拽磁吸切换停靠" : "已关闭磁吸，恢复原拖拽方式");
  } catch (err) {
    showToast(`保存磁吸设置失败：${err.message}`, "error");
  }
});

cardFoldPolicySelect?.addEventListener("change", async () => {
  const next = normalizeFoldPolicy(cardFoldPolicySelect.value);
  state.settings.cardFoldPolicy = next;
  try {
    const res = await send("setSettings", { settings: { cardFoldPolicy: next } });
    if (res?.settings) state.settings = res.settings;
    showToast("已更新右侧 / 自由模式打开状态");
  } catch (err) {
    showToast(`保存打开状态失败：${err.message}`, "error");
  }
});

belowFoldPolicySelect?.addEventListener("change", async () => {
  const next = normalizeFoldPolicy(belowFoldPolicySelect.value);
  state.settings.belowFoldPolicy = next;
  try {
    const res = await send("setSettings", { settings: { belowFoldPolicy: next } });
    if (res?.settings) state.settings = res.settings;
    showToast("已更新视频下方模式打开状态");
  } catch (err) {
    showToast(`保存打开状态失败：${err.message}`, "error");
  }
});

document.querySelectorAll("[data-card-header-layout]").forEach((btn) => {
  btn.addEventListener("click", () => {
    applyPlacementHeaderLayoutMode("card", btn.dataset.cardHeaderLayout, { notify: true });
  });
});

document.querySelectorAll("[data-below-header-layout]").forEach((btn) => {
  btn.addEventListener("click", () => {
    applyPlacementHeaderLayoutMode("below", btn.dataset.belowHeaderLayout, { notify: true });
  });
});

document.querySelectorAll("[data-grain-mode-choice]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const next = normalizeGrainMode(btn.dataset.grainModeChoice);
    arcGrainMode = next;
    state.settings.arcGrainMode = next;
    renderArcSpaceTheme();
    chrome.storage.local.set({ arcGrainMode: next }).catch(() => {});
    try {
      const res = await send("setSettings", { settings: { arcGrainMode: next } });
      if (res?.settings) state.settings = res.settings;
    } catch {}
    showToast(next === "frame" ? "纸感仅作用于外框，正文保持纯净" : "纸感已应用至外框与正文");
  });
});

belowMiniAnchorSelect?.addEventListener("change", async () => {
  const next = belowMiniAnchorSelect.value || "toolbar-after";
  state.settings.belowMiniAnchor = next;
  try {
    const res = await send("setSettings", { settings: { belowMiniAnchor: next } });
    if (res?.settings) state.settings = res.settings;
    showToast(next === "custom" ? "请直接拖拽下方胶囊到任意相对位置" : "已更新视频下方胶囊位置");
  } catch (err) {
    showToast(`保存胶囊位置失败：${err.message}`, "error");
  }
});

window.addEventListener("zhenye:placement-change", (event) => {
  state.companionPlacement = event.detail?.placement === "below" ? "below" : "card";
  state.zenPeek = false;
  delete document.documentElement.dataset.zenPeek;
  closePanelContextMenu();
  syncHeaderLayoutChrome();
});

document.addEventListener("contextmenu", (event) => {
  if (event.target?.closest?.("input, textarea, select, [contenteditable='true']")) return;
  const sel = typeof window.getSelection === "function" ? String(window.getSelection() || "").trim() : "";
  if (sel.length > 0) return;
  event.preventDefault();
  event.stopPropagation();
  openPanelContextMenu(event.clientX, event.clientY);
});

document.addEventListener("click", (event) => {
  if (!zyContextMenuEl || zyContextMenuEl.classList.contains("hidden")) return;
  if (!zyContextMenuEl.contains(event.target)) closePanelContextMenu();
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (!zyContextMenuEl || zyContextMenuEl.classList.contains("hidden")) return;
  event.stopPropagation();
  closePanelContextMenu();
});

startupModuleQuickSelect?.addEventListener("change", async () => {
  const value = startupModuleQuickSelect.value;
  const current = normalizeNavigationSettings(state.settings);
  const patch = value === "__remember__"
    ? { ...current, navRememberLastTab: true }
    : { ...current, navRememberLastTab: false, navDefaultTab: value, autoOverviewOnOpen: false };
  try {
    const res = await send("setSettings", { settings: patch });
    if (res?.settings) state.settings = res.settings;
    syncAutoOverviewCheckboxes(state.settings.autoOverviewOnOpen);
    renderNavigationEditor(state.settings);
    applyNavigationLayout(state.settings);
    showToast(
      value === "__remember__"
        ? "打开时将记住上次停留模块"
        : `打开时将默认启动「${NAV_TAB_LABELS[value] || value}」`,
    );
  } catch (err) {
    showToast(`保存启动模块失败：${err.message}`, "error");
  }
});

quickNavResetBtn?.addEventListener("click", () => {
  const defaults = normalizeNavigationSettings(NAVIGATION_DEFAULTS);
  renderNavigationEditor(defaults);
  applyNavigationLayout(defaults);
  persistNavigationLayout(defaults);
  showToast("已恢复默认页签顺序与显隐");
});

quickNavOrderList?.addEventListener("change", (event) => {
  if (event.target?.matches?.("[data-quick-nav-visible]")) commitQuickNavigationEditorChange();
});

quickNavOrderList?.addEventListener("click", (event) => {
  const button = event.target?.closest?.("[data-quick-nav-move]");
  if (!button) return;
  const row = button.closest(".quick-nav-item");
  if (!row) return;
  if (button.dataset.quickNavMove === "up" && row.previousElementSibling) {
    quickNavOrderList.insertBefore(row, row.previousElementSibling);
  } else if (button.dataset.quickNavMove === "down" && row.nextElementSibling) {
    quickNavOrderList.insertBefore(row.nextElementSibling, row);
  } else {
    return;
  }
  commitQuickNavigationEditorChange();
});

let draggedQuickNavRow = null;
quickNavOrderList?.addEventListener("dragstart", (event) => {
  const row = event.target?.closest?.(".quick-nav-item");
  if (!row) return;
  draggedQuickNavRow = row;
  row.classList.add("dragging");
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", String(row.dataset.tab || ""));
  }
});
quickNavOrderList?.addEventListener("dragover", (event) => {
  if (!draggedQuickNavRow) return;
  event.preventDefault();
  const target = event.target?.closest?.(".quick-nav-item");
  if (!target || target === draggedQuickNavRow) return;
  const rect = target.getBoundingClientRect();
  const insertAfter = event.clientY > rect.top + rect.height / 2;
  quickNavOrderList.insertBefore(draggedQuickNavRow, insertAfter ? target.nextSibling : target);
});
quickNavOrderList?.addEventListener("dragend", () => {
  if (!draggedQuickNavRow) return;
  draggedQuickNavRow.classList.remove("dragging");
  draggedQuickNavRow = null;
  commitQuickNavigationEditorChange();
});

compactBilingualBtn?.addEventListener("click", () => {
  const targetMode = state.mode === "bilingual" ? "original" : "bilingual";
  document.querySelector(`.mode-switch [data-mode="${targetMode}"]`)?.click();
});

zyUltraGlobalBar?.addEventListener("click", (event) => {
  const btn = event.target?.closest?.("[data-ultra-global]");
  if (!btn) return;
  const extraEl = $("zyExtra");
  const moreBtn = $("zyMore");
  if (extraEl) extraEl.hidden = true;
  if (moreBtn) moreBtn.setAttribute("aria-expanded", "false");
  const action = btn.dataset.ultraGlobal;
  if (action === "palette") desk.palette.open();
  else if (action === "history") openHistoryDrawer();
  else if (action === "theme") toggleTheme();
  else if (action === "layout") {
    window.dispatchEvent(new CustomEvent("zhenye:companion-command", { detail: { command: "toggle-layout" } }));
  }
});

if (typeof ResizeObserver === "function" && arcWorkspace) {
  let lastMergedSignature = "";
  new ResizeObserver(() => {
    const w = Math.round(arcWorkspace.getBoundingClientRect?.().width || 0);
    const sig = `${state.companionPlacement}:${getEffectiveHeaderLayoutMode()}:${w >= 600 ? "wide" : w >= 440 ? "mid" : "narrow"}:${state.currentTab}`;
    if (sig !== lastMergedSignature) {
      lastMergedSignature = sig;
      syncHeaderLayoutChrome();
    }
  }).observe(arcWorkspace);
}

autoMinimizeQuickCheckbox?.addEventListener("change", async () => {
  const checked = autoMinimizeQuickCheckbox.checked;
  state.settings.autoMinimizeOnOutsideClick = checked;
  try {
    const res = await send("setSettings", { settings: { autoMinimizeOnOutsideClick: checked } });
    if (res?.settings) state.settings = res.settings;
    showToast(checked ? "已开启：点击面板外侧自动最小化" : "已关闭外侧点击自动最小化");
  } catch (err) {
    showToast(`保存失败：${err.message}`, "error");
  }
});

document.querySelectorAll("[data-mini-style-choice]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const next = btn.dataset.miniStyleChoice === "full" ? "full" : "compact";
    state.settings.miniCapsuleStyle = next;
    syncMiniCapsuleStyleControls(next);
    try {
      const res = await send("setSettings", { settings: { miniCapsuleStyle: next } });
      if (res?.settings) state.settings = res.settings;
      showToast(next === "compact" ? "已切换为极简短胶囊" : "已切换为标准标题条");
    } catch (err) {
      showToast(`保存失败：${err.message}`, "error");
    }
  });
});

document.querySelectorAll("[data-mini-scroll-choice]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const next = btn.dataset.miniScrollChoice === "page" ? "page" : "fixed";
    state.settings.miniScrollBehavior = next;
    syncMiniScrollBehaviorControls(next);
    try {
      const res = await send("setSettings", { settings: { miniScrollBehavior: next } });
      if (res?.settings) state.settings = res.settings;
      showToast(next === "page" ? "最小化胶囊将随页面滚动" : "最小化胶囊已固定在屏幕");
    } catch (err) {
      showToast(`保存失败：${err.message}`, "error");
    }
  });
});

document.querySelectorAll("[data-below-minimize-target]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const next = btn.dataset.belowMinimizeTarget === "remember" ? "remember" : "slot";
    state.settings.belowMinimizeTarget = next;
    syncBelowMinimizeTargetControls(next);
    try {
      const res = await send("setSettings", { settings: { belowMinimizeTarget: next } });
      if (res?.settings) state.settings = res.settings;
      showToast(next === "slot" ? "视频下方最小化将回到三连栏推荐位" : "视频下方最小化将保留上次自由位置");
    } catch (err) {
      showToast(`保存失败：${err.message}`, "error");
    }
  });
});

overviewInferBtn?.addEventListener("click", (e) => {
  e.stopPropagation();
  setOverviewInferPopoverOpen(overviewInferPopover?.classList.contains("hidden"));
});

document.querySelectorAll("[data-infer-thinking]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const level = btn.dataset.inferThinking || "off";
    applyQuickThinkingLevel(level);
  });
});

document.addEventListener("click", (e) => {
  if (!overviewInferPopover || overviewInferPopover.classList.contains("hidden")) return;
  if (!overviewInferWrap?.contains(e.target)) setOverviewInferPopoverOpen(false);
});

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (!overviewInferPopover || overviewInferPopover.classList.contains("hidden")) return;
  e.stopPropagation();
  setOverviewInferPopoverOpen(false, { restoreFocus: true });
});

overviewDensitySelect?.addEventListener("change", async () => {
  const next = overviewDensitySelect.value === "comfortable" ? "comfortable" : "compact";
  state.settings.overviewDensity = next;
  applyOverviewDensity(next);
  try {
    const res = await send("setSettings", { settings: { overviewDensity: next } });
    if (res?.settings) state.settings = res.settings;
  } catch (err) {
    showToast(`保存失败：${err.message}`, "error");
  }
});

const PROVIDER_PRESETS = {
  deepseek: {
    baseUrl: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
    thinkingLevel: "off",
  },
  openai: {
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    thinkingLevel: "off",
  },
  groq: {
    baseUrl: "https://api.groq.com/openai/v1",
    model: "llama-3.3-70b-versatile",
    thinkingLevel: "off",
  },
  siliconflow: {
    baseUrl: "https://api.siliconflow.cn/v1",
    model: "deepseek-ai/DeepSeek-V3",
    thinkingLevel: "off",
  },
  ollama: {
    baseUrl: "http://localhost:11434/v1",
    model: "qwen2.5:7b",
    thinkingLevel: "off",
  },
};

document.querySelectorAll(".provider-preset-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const key = btn.dataset.provider;
    const preset = PROVIDER_PRESETS[key];
    if (!preset) return;
    baseUrlInput.value = preset.baseUrl;
    thinkingLevelSelect.value = preset.thinkingLevel || "off";
    let matched = false;
    for (const opt of modelSelect.options) {
      if (opt.value === preset.model) {
        modelSelect.value = preset.model;
        matched = true;
        break;
      }
    }
    if (!matched) {
      modelSelect.value = "__custom__";
      modelInput.classList.remove("hidden");
      modelInput.value = preset.model;
    } else {
      modelInput.classList.add("hidden");
    }
    syncServiceTierFormVisibility();
    showToast(`已填充 ${btn.textContent.trim()} 预设配置`);
  });
});

modelSelect.addEventListener("change", () => {
  modelInput.classList.toggle("hidden", modelSelect.value !== "__custom__");
  syncServiceTierFormVisibility();
});
modelInput?.addEventListener("input", syncServiceTierFormVisibility);
baseUrlInput?.addEventListener("input", syncServiceTierFormVisibility);

targetLanguageSelect.addEventListener("change", updateCustomVisibility);
toggleKeyBtn.addEventListener("click", () => {
  const show = apiKeyInput.type === "password";
  apiKeyInput.type = show ? "text" : "password";
  aiBackupKeysInput?.classList.toggle("is-masked", !show);
});
toggleAsrKeyBtn.addEventListener("click", () => {
  const show = asrGroqApiKeyInput.type === "password";
  asrGroqApiKeyInput.type = show ? "text" : "password";
  asrGroqBackupKeysInput?.classList.toggle("is-masked", !show);
});
toggleAiBackupKeysBtn?.addEventListener("click", () => {
  if (!aiBackupKeysWrap) return;
  const open = aiBackupKeysWrap.classList.toggle("hidden") === false;
  updateKeyCountHints();
  if (open) aiBackupKeysInput?.focus();
});
toggleAsrBackupKeysBtn?.addEventListener("click", () => {
  if (!asrGroqBackupKeysWrap) return;
  const open = asrGroqBackupKeysWrap.classList.toggle("hidden") === false;
  updateKeyCountHints();
  if (open) asrGroqBackupKeysInput?.focus();
});
for (const el of [apiKeyInput, aiBackupKeysInput, asrGroqApiKeyInput, asrGroqBackupKeysInput]) {
  el?.addEventListener("input", updateKeyCountHints);
}

// 排版即时预览
for (const input of [
  readingFontPresetSelect,
  interfaceFontPresetSelect,
  codeFontPresetSelect,
  readingFontSizeRange,
  readingLineHeightRange,
  readingLetterSpacingRange,
  brandFontSizeRange,
  titleFontSizeRange,
  navigationFontSizeRange,
  controlFontSizeRange,
  overviewButtonFontSizeRange,
  videoActionButtonSizeRange,
  metaFontSizeRange,
  codeFontSizeRange,
  ...regionTypographyControls.flatMap(([, select, range]) => [select, range]),
]) {
  input.addEventListener("input", () => {
    setTypographyControls(typographyFromControls());
    updateSettingsBadges();
    typographyStatus.textContent = "阅读外观有改动，正在自动保存…";
    typographyStatus.className = "hint";
    queueReadingAppearanceSave();
  });
  input.addEventListener("change", () => queueReadingAppearanceSave({ immediate: true }));
}

for (const checkbox of [transcriptAutoFollowCheckbox, showMarkButtonCheckbox, showBrandTextCheckbox]) {
  checkbox.addEventListener("change", () => queueReadingAppearanceSave({ immediate: true }));
}

fontSearchInput.addEventListener("input", () => {
  populateFontOptions();
});

readLocalFontsBtn.addEventListener("click", async () => {
  try {
    localFontsStatus.textContent = "正在读取系统字体…";
    const res = await requestLocalFontList();
    if (res.granted) {
      localFontEntries.splice(0, localFontEntries.length, ...res.fonts);
      populateFontOptions();
      localFontsStatus.textContent = `已读取 ${res.fonts.length} 个本机字体`;
      localFontsStatus.className = "hint ok";
    }
  } catch (err) {
    localFontsStatus.textContent = err.message;
    localFontsStatus.className = "hint error";
  }
});

resetTypographyBtn.addEventListener("click", () => {
  setTypographyControls(TYPOGRAPHY_DEFAULTS);
  updateSettingsBadges();
  showToast("已恢复排版默认值");
});

exportSettingsBtn.addEventListener("click", async () => {
  const json = createSettingsBackup(state.settings, {
    includeApiKey: includeApiKeyExportCheckbox.checked,
    theme: document.documentElement.dataset.theme,
  });
  downloadFile(json, "bili-digest-settings.json", "application/json");
  showToast("设置已导出");
});

importSettingsBtn.addEventListener("click", () => settingsImportFile.click());
settingsImportFile.addEventListener("change", async () => {
  const file = settingsImportFile.files?.[0];
  if (!file) return;
  try {
    if (file.size > 1024 * 1024) {
      throw new Error("备份文件过大（超过 1MB）");
    }
    const text = await file.text();
    const imported = parseSettingsBackup(text);
    if (imported.includesApiKey) {
      const confirmed = window.confirm("该备份文件包含 API Key，确定导入并覆盖当前密钥吗？");
      if (!confirmed) return;
    }
    const res = await send("setSettings", { settings: imported.settings });
    state.settings = res.settings;
    if (imported.theme) {
      applyTheme(imported.theme);
      chrome.storage.local.set({ theme: imported.theme }).catch(() => {});
    }
    await loadSettings();
    showToast("设置已导入");
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    settingsImportFile.value = "";
  }
});

if (clearCacheBtn) {
  clearCacheBtn.addEventListener("click", async () => {
    if (!window.confirm("确定清理所有已缓存的字幕、翻译、概览与对话吗？\n（此操作将释放存储空间，不会删除您的笔记、设置或历史记录）")) {
      return;
    }
    try {
      const res = await send("clearCache", { type: "all_cache" });
      showToast(`已清理 ${res.removedCount || 0} 项缓存数据`);
    } catch (err) {
      showToast(err.message, "error");
    }
  });
}

// 8. 历史视频切换与抽屉
historyBtn.addEventListener("click", openHistoryDrawer);
closeHistoryBtn.addEventListener("click", closeHistoryDrawer);
exitHistoryBtn.addEventListener("click", exitHistoricalView);
clearHistoryBtn.addEventListener("click", async () => {
  if (window.confirm("确定清空历史记录列表吗？（此操作仅清除历史列表，不会删除已保存的笔记或字幕缓存）")) {
    await send("clearHistory");
    showToast("已清空历史记录列表");
    await loadAndRenderHistory();
  }
});
historySearchInput.addEventListener("input", () => {
  if (historySearchDebounce) clearTimeout(historySearchDebounce);
  historySearchDebounce = setTimeout(() => {
    state.historySearchQuery = historySearchInput.value;
    renderHistory();
  }, 120);
});

historyDrawer.addEventListener("keydown", (e) => {
  if (e.key === "Tab") {
    const focusable = historyDrawer.querySelectorAll('button:not([disabled]), input:not([disabled]), [tabindex="0"]');
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }
});

closeExplainBtn.addEventListener("click", closeExplainSheet);

explainSheetEl.addEventListener("keydown", (e) => {
  if (e.key === "Tab") {
    const focusable = explainSheetEl.querySelectorAll('button:not([disabled]), [tabindex="0"]');
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }
});

// 9. 顶栏快捷入口、外观色卡联动、遮罩关闭、命令面板 (Ctrl/⌘+K) 与全局快捷键
document.querySelectorAll("[data-theme-choice]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const next = btn.dataset.themeChoice === "dark" ? "dark" : "light";
    applyTheme(next);
    chrome.storage.local.set({ theme: next }).catch(() => {});
  });
});

document.querySelectorAll("[data-ink-choice]").forEach((btn) => {
  btn.addEventListener("click", () => {
    setInkTheme(btn.dataset.inkChoice);
    const label = getArcSpace(btn.dataset.inkChoice).name;
    showToast(`已切换为${label}空间`);
  });
});

document.querySelectorAll("[data-space-dot]").forEach((btn) => {
  btn.addEventListener("click", () => {
    setInkTheme(btn.dataset.spaceDot);
    showToast(`已切换为${getArcSpace(btn.dataset.spaceDot).name}空间`);
  });
});

document.querySelectorAll("[data-paper-choice]").forEach((btn) => {
  btn.addEventListener("click", () => {
    setPaperPreset(btn.dataset.paperChoice);
    showToast(`已切换为${getArcPaper(btn.dataset.paperChoice).name}纸面`);
  });
});

// ArcMD 2D 多点调色盘：增删色点、点击空白处移动当前色点、预设色板翻页
arcColorPad?.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  if (e.target.closest(".arc-color-handle") || e.target.closest(".arc-pad-controls")) return;
  if (customColors.length === 0) customColors = [getArcSpace(currentSpaceId).swatchHex];
  const idx = Math.min(customColors.length - 1, Math.max(0, activeColorHandleIndex));
  applyPadPointAt(idx, e.clientX, e.clientY, null);
  renderArcColorPad();
  saveArcCustomColors();
  renderArcPresetBar();
});

arcColorAddBtn?.addEventListener("click", (e) => {
  e.stopPropagation();
  const base = getPadColors();
  if (base.length >= 3) return;
  if (customColors.length === 0) customColors = [base[0]];
  const nextHex = shiftHexHue(customColors[customColors.length - 1], customColors.length === 1 ? 42 : -46);
  customColors = [...customColors, nextHex];
  activeColorHandleIndex = customColors.length - 1;
  renderArcSpaceTheme();
  saveArcCustomColors();
});

arcColorRemoveBtn?.addEventListener("click", (e) => {
  e.stopPropagation();
  if (customColors.length <= 1) return;
  const idx = Math.min(customColors.length - 1, Math.max(0, activeColorHandleIndex));
  customColors = customColors.filter((_, i) => i !== idx);
  activeColorHandleIndex = Math.max(0, idx - 1);
  renderArcSpaceTheme();
  saveArcCustomColors();
});

arcPresetPrevBtn?.addEventListener("click", () => {
  currentPresetPageIdx -= 1;
  renderArcPresetBar();
});

arcPresetNextBtn?.addEventListener("click", () => {
  currentPresetPageIdx += 1;
  renderArcPresetBar();
});

// Arc 正弦波浓淡滑块：指针拖拽 + 键盘方向键
(() => {
  if (!arcWaveSlider) return;
  let dragging = false;
  const applyClientX = (clientX) => {
    const r = arcWaveSlider.getBoundingClientRect();
    if (!r.width) return;
    const raw = (clientX - r.left - 8) / Math.max(1, r.width - 16);
    arcIntensity = Math.round(clamp01(raw, DEFAULT_ARC_INTENSITY) * 20) / 20;
    renderArcSpaceTheme({ skipPadRebuild: true });
  };
  arcWaveSlider.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    dragging = true;
    arcWaveSlider.setPointerCapture?.(e.pointerId);
    applyClientX(e.clientX);
  });
  arcWaveSlider.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    applyClientX(e.clientX);
  });
  const endWave = (e) => {
    if (!dragging) return;
    dragging = false;
    arcWaveSlider.releasePointerCapture?.(e.pointerId);
    chrome.storage.local.set({ arcIntensity }).catch(() => {});
  };
  arcWaveSlider.addEventListener("pointerup", endWave);
  arcWaveSlider.addEventListener("pointercancel", endWave);
  arcWaveSlider.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const delta = e.key === "ArrowRight" ? 0.05 : -0.05;
    arcIntensity = Math.round(clamp01(arcIntensity + delta, DEFAULT_ARC_INTENSITY) * 20) / 20;
    renderArcSpaceTheme({ skipPadRebuild: true });
    chrome.storage.local.set({ arcIntensity }).catch(() => {});
  });
})();

// Arc 点阵圆环噪点颗粒旋钮：真·极角圆周旋转手势 + 单击阶梯循环 + 键盘调节
(() => {
  if (!arcNoiseDial) return;
  let dragging = false;
  let moved = false;
  let startX = 0;
  let startY = 0;
  const stops = [0, 0.25, 0.5, 0.75, 1];
  const pointerAngleToNoise = (clientX, clientY) => {
    const r = arcNoiseDial.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    let degFromTop = (Math.atan2(clientY - cy, clientX - cx) * 180) / Math.PI + 90;
    if (degFromTop > 180) degFromTop -= 360;
    if (degFromTop <= -135) return 0;
    if (degFromTop >= 135) return 1;
    return Math.round(((degFromTop + 135) / 270) * 100) / 100;
  };
  arcNoiseDial.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    dragging = true;
    moved = false;
    startX = e.clientX;
    startY = e.clientY;
    arcNoiseDial.setPointerCapture?.(e.pointerId);
  });
  arcNoiseDial.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    if (!moved && Math.hypot(e.clientX - startX, e.clientY - startY) < 3) return;
    if (!moved) {
      moved = true;
      arcNoiseDial.classList.add("is-rotating");
    }
    arcNoise = pointerAngleToNoise(e.clientX, e.clientY);
    renderArcSpaceTheme({ skipPadRebuild: true });
  });
  const endDial = (e) => {
    if (!dragging) return;
    dragging = false;
    arcNoiseDial.classList.remove("is-rotating");
    arcNoiseDial.releasePointerCapture?.(e.pointerId);
    if (!moved) {
      const nextIdx = stops.findIndex((s) => s > arcNoise + 0.02);
      arcNoise = nextIdx === -1 ? stops[0] : stops[nextIdx];
      renderArcSpaceTheme({ skipPadRebuild: true });
    }
    chrome.storage.local.set({ arcNoise }).catch(() => {});
  };
  arcNoiseDial.addEventListener("pointerup", endDial);
  arcNoiseDial.addEventListener("pointercancel", endDial);
  arcNoiseDial.addEventListener("keydown", (e) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    const delta = e.key === "ArrowRight" || e.key === "ArrowUp" ? 0.05 : -0.05;
    arcNoise = Math.round(clamp01(arcNoise + delta, DEFAULT_ARC_NOISE) * 20) / 20;
    renderArcSpaceTheme({ skipPadRebuild: true });
    chrome.storage.local.set({ arcNoise }).catch(() => {});
  });
})();

arcIntensityRange?.addEventListener("input", () => {
  arcIntensity = clamp01(Number(arcIntensityRange.value) / 100, DEFAULT_ARC_INTENSITY);
  renderArcSpaceTheme();
  chrome.storage.local.set({ arcIntensity }).catch(() => {});
});

arcNoiseRange?.addEventListener("input", () => {
  arcNoise = clamp01(Number(arcNoiseRange.value) / 100, DEFAULT_ARC_NOISE);
  renderArcSpaceTheme();
  chrome.storage.local.set({ arcNoise }).catch(() => {});
});

sidebarToggleBtn?.addEventListener("click", () => {
  if (!arcWorkspace) return;
  const collapsed = arcWorkspace.classList.toggle("is-sidebar-collapsed");
  sidebarToggleBtn.setAttribute("aria-pressed", String(!collapsed));
  requestAnimationFrame(() => desk.select(state.currentTab));
});

arcPinnedBtn?.addEventListener("click", () => {
  switchTab("transcript");
  state.autoFollowPausedByUser = false;
  resumeFollowPill.classList.add("hidden");
  scrollToActiveSegment();
});

videoTimeIndicator?.addEventListener("click", () => {
  switchTab("transcript");
  state.autoFollowPausedByUser = false;
  resumeFollowPill.classList.add("hidden");
  scrollToActiveSegment();
});

noteTimeChipEl?.addEventListener("click", () => {
  state.noteSeconds = state.currentTime;
  noteTimeChipEl.textContent = secondsToTimestamp(state.currentTime);
  showToast(`已同步时间戳 ${secondsToTimestamp(state.currentTime)}`);
});

document.querySelector("[data-close-overlay='history']")?.addEventListener("click", closeHistoryDrawer);
document.querySelector("[data-close-overlay='explain']")?.addEventListener("click", closeExplainSheet);

commandPaletteBtn?.addEventListener("click", () => desk.palette.open());
desk.palette.setProvider(() => {
  const isDark = document.documentElement.dataset.theme === "dark";
  const emitCompanion = (command) =>
    window.dispatchEvent(new CustomEvent("zhenye:companion-command", { detail: { command } }));
  const visibleTabs = new Set(visibleNavigationTabs(state.settings));
  const tabCommands = [
    ["transcript", "切换到字幕", "Alt+1", "transcript zimu 字幕"],
    ["overview", "切换到提纲", "Alt+2", "overview tigang 概览"],
    ["chat", "切换到问答", "Alt+3", "chat wenda 对话"],
    ["notes", "切换到笔记", "Alt+4", "notes biji 笔记"],
    ["comments", "切换到评论", "Alt+5", "comments pinglun 评论"],
    ["settings", "打开偏好设置", "Alt+6", "settings shezhi 设置"],
  ]
    .filter(([id]) => visibleTabs.has(id))
    .map(([id, label, hint, keywords]) => ({
      group: "视图",
      label,
      hint,
      keywords,
      run: () => switchTab(id),
    }));
  return [
    ...tabCommands,
    { group: "视图", label: "查看历史视频", keywords: "history lishi 历史", run: () => openHistoryDrawer() },
    { group: "字幕", label: "搜索字幕", hint: "/", keywords: "search sousuo 搜索", run: () => { switchTab("transcript"); toggleSearch(true); } },
    { group: "字幕", label: state.mode === "bilingual" ? "切换为原文模式" : "切换为双语模式", keywords: "bilingual shuangyu 双语 原文", run: () => {
      const targetMode = state.mode === "bilingual" ? "original" : "bilingual";
      document.querySelector(`.mode-switch [data-mode="${targetMode}"]`)?.click();
    } },
    { group: "字幕", label: state.settings.transcriptAutoFollow ? "关闭自动跟随播放" : "开启自动跟随播放", keywords: "follow gensui 跟随", run: () => autoFollowBtn.click() },
    { group: "字幕", label: "复制当前全部字幕", keywords: "copy fuzhi 复制", run: () => copyTranscriptBtn.click() },
    { group: "内容", label: "导出字幕与笔记 (Markdown)", keywords: "export daochu 导出", run: () => exportMarkdownFile(false) },
    { group: "内容", label: "记一条新笔记", keywords: "note jilu 记笔记", run: () => { switchTab("notes"); noteTextEl.focus(); } },
    { group: "内容", label: "标记当前播放位置为笔记", keywords: "mark biaoji 标记 书签 摘录 笔记", run: () => captureCurrentTimestampNote() },
    ...(getActiveFastTierSupport()
      ? [{ group: "模型", label: ["fast", "priority"].includes(state.settings.serviceTier) ? "关闭 GPT Fast 极速模式" : "开启 GPT Fast 极速模式", keywords: "fast priority speed tier 极速 模式", run: () => toggleQuickFastMode() }]
      : []),
    { group: "外观", label: isDark ? "切换到浅色纸张模式" : "切换到深色纸张模式", keywords: "theme dark light 主题 暗黑 浅色 深色", run: () => toggleTheme() },
    ...ARCMD_SPACES.map((space) => ({
      group: "空间配色",
      label: `空间：${space.name}`,
      keywords: `space color theme ${space.id} 空间 配色 ${space.name}`,
      run: () => { setInkTheme(space.id); showToast(`已切换为${space.name}空间`); },
    })),
    { group: "窗口", label: "展开 / 收起左侧边栏", keywords: "sidebar nav 侧栏 折叠", run: () => sidebarToggleBtn?.click() },
    { group: "窗口", label: "切换并排 / 视频下方布局", keywords: "layout below card 布局 停靠", run: () => emitCompanion("toggle-layout") },
    { group: "窗口", label: "收起为阅读小条", keywords: "fold mini 折叠 最小化", run: () => emitCompanion("toggle-fold") },
    { group: "窗口", label: "返回视频并关闭工作台", keywords: "close return 关闭", run: () => emitCompanion("close") },
  ];
});

document.addEventListener("scroll", (e) => {
  if (e.target && e.target.closest?.(".panel.active")) updateReadingProgress();
}, { passive: true, capture: true });

document.addEventListener("keydown", (e) => {
  const activeTag = document.activeElement?.tagName?.toLowerCase();
  const isInput = activeTag === "input" || activeTag === "textarea" || activeTag === "select";

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    desk.palette.open();
    return;
  }
  if (e.altKey && !e.ctrlKey && !e.metaKey && /^[1-6]$/.test(e.key)) {
    e.preventDefault();
    const order = ["transcript", "overview", "chat", "notes", "comments", "settings"];
    const targetTab = order[Number(e.key) - 1];
    if (targetTab) switchTab(targetTab);
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f" && state.currentTab === "transcript") {
    e.preventDefault();
    toggleSearch(true);
  } else if (e.key === "/" && !isInput && state.currentTab === "transcript") {
    e.preventDefault();
    toggleSearch(true);
  } else if (e.key === "Escape") {
    if (desk.palette.isOpen()) { desk.palette.close(); return; }
    if (!explainSheetEl.classList.contains("hidden")) { closeExplainSheet(); return; }
    if (!historyDrawer.classList.contains("hidden")) { closeHistoryDrawer(); return; }
    if (state.searchOpen) toggleSearch(false);
  }
});

// 全局委托：代码块一键复制与 Markdown 时间戳胶囊点击跳播
document.addEventListener("click", async (e) => {
  const copyBtn = e.target.closest(".code-copy-btn");
  if (copyBtn) {
    const codeBlock = copyBtn.closest(".code-block");
    const code = codeBlock?.querySelector("code")?.textContent || "";
    if (code) {
      await navigator.clipboard.writeText(code);
      const prevText = copyBtn.textContent;
      copyBtn.textContent = "已复制 ✓";
      copyBtn.classList.add("copied");
      setTimeout(() => {
        copyBtn.textContent = prevText;
        copyBtn.classList.remove("copied");
      }, 2000);
      showToast("代码已复制到剪贴板");
    }
    return;
  }

  const timePill = e.target.closest(".timestamp-pill");
  if (timePill && timePill.dataset.seconds !== undefined) {
    const sec = Number(timePill.dataset.seconds);
    if (!Number.isNaN(sec)) {
      seekTo(sec);
    }
  }
});

// 10. 后台广播事件监听 (noteSaved, translationProgress)
if (typeof chrome !== "undefined" && chrome?.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((message) => {
    if (!message || typeof message !== "object") return;
    if (message.action === "noteSaved") {
      if (state.currentTab === "notes") {
        refreshNotes();
      }
    } else if (message.action === "translationProgress") {
      if (
        state.translating &&
        message.bvid === state.video?.bvid &&
        (!message.cid || Number(message.cid) === Number(state.video?.cid)) &&
        (message.page === undefined || Number(message.page) === Number(state.video?.page || 1)) &&
        (message.viewToken === undefined || message.viewToken === state.viewToken) &&
        (message.token === undefined || message.token === state.translationReqToken)
      ) {
        const p = Number.isFinite(message.progress)
          ? message.progress
          : message.total > 0
            ? Math.round((message.done / message.total) * 100)
            : 0;
        setProgress(p);
      }
    }
  });
}

// ============================================================
// 初始化与轮询
// ============================================================

loadTheme();
loadInkTheme();
loadSettings();
const initialManifestVersion = chrome?.runtime?.getManifest?.()?.version;
if (currentVersionText && initialManifestVersion) {
  currentVersionText.textContent = `v${initialManifestVersion}`;
}
checkUpdateBtn?.addEventListener("click", async () => {
  if (!checkUpdateBtn || !updateCheckResult || checkUpdateBtn.disabled) return;
  const originalLabel = checkUpdateBtn.textContent || "检查更新";
  checkUpdateBtn.disabled = true;
  checkUpdateBtn.textContent = "检查中…";
  updateCheckResult.className = "zy-update-result hidden";
  updateCheckResult.replaceChildren();
  try {
    const res = await send("checkForUpdates");
    updateCheckResult.classList.remove("hidden");
    if (res?.hasUpdate) {
      const msg = document.createElement("span");
      msg.textContent = `发现新版本 v${res.latestVersion}（当前 v${res.currentVersion}）`;
      const links = document.createElement("div");
      links.className = "zy-update-links";
      const safeReleaseUrl = isSafeGithubReleaseUrl(res.releaseUrl) ? res.releaseUrl : RELEASES_PAGE_URL;
      const isUserscript = document.documentElement?.dataset?.runtime === "userscript";
      if (isUserscript && isSafeGithubReleaseUrl(res.userscriptUrl)) {
        const installLink = document.createElement("a");
        installLink.className = "zy-update-link";
        installLink.href = res.userscriptUrl;
        installLink.target = "_blank";
        installLink.rel = "noopener noreferrer";
        installLink.textContent = "一键更新脚本";
        links.appendChild(installLink);
      }
      const logLink = document.createElement("a");
      logLink.className = isUserscript ? "zy-update-link secondary" : "zy-update-link";
      logLink.href = safeReleaseUrl;
      logLink.target = "_blank";
      logLink.rel = "noopener noreferrer";
      logLink.textContent = isUserscript ? "查看更新日志" : "前往 Releases 下载新版";
      links.appendChild(logLink);
      updateCheckResult.append(msg, links);
    } else {
      updateCheckResult.classList.add("ok");
      updateCheckResult.textContent = `✓ 已是最新版本（v${res?.currentVersion || initialManifestVersion || "0.9.13"}）`;
    }
  } catch (err) {
    updateCheckResult.classList.remove("hidden");
    updateCheckResult.classList.add("error");
    updateCheckResult.textContent = `检查失败：${err?.message || "网络异常"}`;
  } finally {
    checkUpdateBtn.disabled = false;
    checkUpdateBtn.textContent = originalLabel;
  }
});
fx.bindScrollHeader(updateReadingProgress);
fx.attachForgivingValidation();
updateChatContextPill();
if (!preferencesWindow) detectVideo();

if (!preferencesWindow) setInterval(detectVideo, 2000);
setInterval(() => {
  if (state.video?.bvid) {
    syncPlaybackTime();
  }
}, 500);
