/* 帧页 · ArcMD 空间主题、2D 多点调色盘与真像素颗粒引擎 v0.9.2
 * 完整移植 Ciao1019/ArcMD (MIT) 的：
 *   - 4 页官方预设色板（默认「复古」低饱和色系）
 *   - 1–3 色自定义自由渐变与 liftForLight / darkStop 连续色彩数学
 *   - 128x128 真随机 1px 黑/白像素颗粒纹理（paintGrain 1:1 复刻，离屏 canvas 生成，Node 回退高反差 SVG）
 *   - 4 款非纯白纸面预设与强颗粒纸感控制
 */

export const DEFAULT_SPACE_ID = "lapis";
export const DEFAULT_PAPER_ID = "warm";
export const DEFAULT_ARC_INTENSITY = 0.82;
export const DEFAULT_ARC_NOISE = 0.65;
export const DEFAULT_ARC_GRAIN_MODE = "all";

export function normalizeGrainMode(mode) {
  return mode === "frame" ? "frame" : "all";
}

// 4 款真实纸张预设（借鉴 ArcMD internal/prefs/style.go，零纯白 #FFFFFF）。
export const ARCMD_PAPERS = [
  {
    id: "warm",
    name: "象牙宣",
    light: {
      paperBg: "#FAF8F3",
      paperSurface: "#F2EEE5",
      paperHover: "rgba(37, 34, 29, 0.045)",
      paperInk: "#25221D",
      paperMuted: "#6B645A",
      paperSubtle: "#948C81",
      paperLine: "#E4DDD1",
      paperLineSoft: "#EFEAE0",
      codeBg: "#F3EFE6",
      codeHeadBg: "#EAE4D8",
      codeBorder: "#E2DACD",
      codeInk: "#25221D",
    },
    dark: {
      paperBg: "#211F1C",
      paperSurface: "#2A2723",
      paperHover: "rgba(255, 248, 236, 0.055)",
      paperInk: "#EAE4DA",
      paperMuted: "#A69E92",
      paperSubtle: "#7A736A",
      paperLine: "#3B362F",
      paperLineSoft: "rgba(255, 248, 236, 0.075)",
      codeBg: "#1A1815",
      codeHeadBg: "#24211D",
      codeBorder: "#342F29",
      codeInk: "#EAE4DA",
    },
  },
  {
    id: "sepia",
    name: "古籍黄",
    light: {
      paperBg: "#F4ECD8",
      paperSurface: "#EAE0C8",
      paperHover: "rgba(46, 37, 28, 0.05)",
      paperInk: "#2E251C",
      paperMuted: "#736555",
      paperSubtle: "#9A8B79",
      paperLine: "#D9CCB0",
      paperLineSoft: "#E6DBC2",
      codeBg: "#ECE2CA",
      codeHeadBg: "#E3D7BC",
      codeBorder: "#D6C8AB",
      codeInk: "#2E251C",
    },
    dark: {
      paperBg: "#251F18",
      paperSurface: "#30281F",
      paperHover: "rgba(255, 240, 215, 0.06)",
      paperInk: "#E6DAC6",
      paperMuted: "#A5967F",
      paperSubtle: "#7C6F5C",
      paperLine: "#41372B",
      paperLineSoft: "rgba(255, 240, 215, 0.08)",
      codeBg: "#1D1812",
      codeHeadBg: "#282119",
      codeBorder: "#3A3025",
      codeInk: "#E6DAC6",
    },
  },
  {
    id: "sage",
    name: "竹青纸",
    light: {
      paperBg: "#F1F5F0",
      paperSurface: "#E5EDE4",
      paperHover: "rgba(30, 39, 33, 0.045)",
      paperInk: "#1E2721",
      paperMuted: "#5B6B60",
      paperSubtle: "#829387",
      paperLine: "#D2DED3",
      paperLineSoft: "#E3ECE4",
      codeBg: "#E7EFE7",
      codeHeadBg: "#DCE6DD",
      codeBorder: "#CCD9CE",
      codeInk: "#1E2721",
    },
    dark: {
      paperBg: "#1B211D",
      paperSurface: "#232B26",
      paperHover: "rgba(230, 250, 236, 0.055)",
      paperInk: "#DFE8E1",
      paperMuted: "#95A59A",
      paperSubtle: "#6E7E73",
      paperLine: "#333F37",
      paperLineSoft: "rgba(230, 250, 236, 0.075)",
      codeBg: "#151A17",
      codeHeadBg: "#1E2621",
      codeBorder: "#2D3931",
      codeInk: "#DFE8E1",
    },
  },
  {
    id: "stone",
    name: "素矿石",
    light: {
      paperBg: "#F3F2EE",
      paperSurface: "#E9E7E1",
      paperHover: "rgba(35, 35, 33, 0.045)",
      paperInk: "#232321",
      paperMuted: "#64635E",
      paperSubtle: "#8E8C86",
      paperLine: "#DCD9D1",
      paperLineSoft: "#E9E6DF",
      codeBg: "#ECEAE4",
      codeHeadBg: "#E2E0D9",
      codeBorder: "#D6D3CB",
      codeInk: "#232321",
    },
    dark: {
      paperBg: "#1E1F1E",
      paperSurface: "#272827",
      paperHover: "rgba(255, 255, 250, 0.05)",
      paperInk: "#E5E4E0",
      paperMuted: "#A09F9A",
      paperSubtle: "#767570",
      paperLine: "#383937",
      paperLineSoft: "rgba(255, 255, 250, 0.07)",
      codeBg: "#171817",
      codeHeadBg: "#212221",
      codeBorder: "#313230",
      codeInk: "#E5E4E0",
    },
  },
];

// ArcMD 官方 4 页预设色板（移除纯白）。默认展示第 2 页「复古」(index = 1)。
export const ARCMD_PRESET_PAGES = [
  {
    id: "brand",
    name: "经典",
    swatches: [
      ["#F2EAE4"],
      ["#F29BBB"],
      ["#A6729D"],
      ["#F25E6B"],
      ["#FF8558"],
      ["#F8D558"],
      ["#34E895"],
      ["#6CBAD9"],
      ["#666789"],
    ],
  },
  {
    id: "drab",
    name: "复古",
    swatches: [
      ["#CDCCA4"],
      ["#7AA982"],
      ["#B16D40"],
      ["#D7B35D"],
      ["#8F4042"],
      ["#226149"],
      ["#4E3A5A"],
      ["#693558"],
      ["#26456B"],
    ],
  },
  {
    id: "pairs",
    name: "双色",
    swatches: [
      ["#F2EAE4", "#E5D7C6"],
      ["#CDCCA4", "#7AA982"],
      ["#EAAF5A", "#B16D40"],
      ["#F29BBB", "#EFB19B"],
      ["#FF8558", "#F0D46E"],
      ["#7AA982", "#226149"],
      ["#6CBAD9", "#7F9CD8"],
      ["#A6729D", "#A6727F"],
      ["#666789", "#4E3A5A"],
    ],
  },
  {
    id: "pastel",
    name: "淡彩",
    swatches: [
      ["#F5EFE8"],
      ["#F7E5EC"],
      ["#EDE2F0"],
      ["#F5E0E2"],
      ["#F5E6DC"],
      ["#F4EEDB"],
      ["#E1F0E6"],
      ["#DFECF2"],
      ["#E4E4EE"],
    ],
  },
];

// 复用既有 inkTheme 的 6 个键名，保持 storage.local / GM_storage 100% 兼容。
// 默认 lapis 升级为复古耐看的苔原橄榄调（零纯白、零电光蓝紫）。
export const ARCMD_SPACES = [
  {
    id: "lapis",
    name: "苔原橄榄",
    swatchHex: "#A8AC8A",
    lightTop: "#DEDAC9",
    lightBottom: "#CCC6B1",
    lightInk: "#26281C",
    darkTop: "#2B2E20",
    darkBottom: "#212318",
    paperAccentLight: "#4B5D32",
    paperAccentDark: "#A9C07F",
    badgeBgLight: "rgba(75, 93, 50, 0.16)",
    badgeInkLight: "#384724",
    badgeBgDark: "rgba(169, 192, 127, 0.22)",
    badgeInkDark: "#C5D99F",
  },
  {
    id: "cinabre",
    name: "朱砂雾",
    swatchHex: "#C9968A",
    lightTop: "#E7D2CA",
    lightBottom: "#D6B7AD",
    lightInk: "#34201C",
    darkTop: "#312420",
    darkBottom: "#241A17",
    paperAccentLight: "#9E4234",
    paperAccentDark: "#DF8170",
    badgeBgLight: "rgba(158, 66, 52, 0.16)",
    badgeInkLight: "#762E23",
    badgeBgDark: "rgba(223, 129, 112, 0.22)",
    badgeInkDark: "#F0ACA0",
  },
  {
    id: "malachite",
    name: "深林松",
    swatchHex: "#7EA189",
    lightTop: "#C5D3C7",
    lightBottom: "#ACC0AF",
    lightInk: "#1B2A21",
    darkTop: "#202A24",
    darkBottom: "#18211C",
    paperAccentLight: "#2D6349",
    paperAccentDark: "#7BC09B",
    badgeBgLight: "rgba(45, 99, 73, 0.16)",
    badgeInkLight: "#204A36",
    badgeBgDark: "rgba(123, 192, 155, 0.22)",
    badgeInkDark: "#A8DABF",
  },
  {
    id: "turquoise",
    name: "暖砂陶",
    swatchHex: "#CEAE92",
    lightTop: "#E6DAD0",
    lightBottom: "#D5C3B1",
    lightInk: "#2D241E",
    darkTop: "#2D251F",
    darkBottom: "#221C17",
    paperAccentLight: "#A65331",
    paperAccentDark: "#DF8A64",
    badgeBgLight: "rgba(166, 83, 49, 0.16)",
    badgeInkLight: "#7E3C21",
    badgeBgDark: "rgba(223, 138, 100, 0.22)",
    badgeInkDark: "#F0B192",
  },
  {
    id: "amethyste",
    name: "琥珀茶",
    swatchHex: "#CBB489",
    lightTop: "#E5D8C1",
    lightBottom: "#D3C19F",
    lightInk: "#2D2419",
    darkTop: "#2C251C",
    darkBottom: "#221C15",
    paperAccentLight: "#925E24",
    paperAccentDark: "#D6A15B",
    badgeBgLight: "rgba(146, 94, 36, 0.16)",
    badgeInkLight: "#6B4418",
    badgeBgDark: "rgba(214, 161, 91, 0.22)",
    badgeInkDark: "#EBC288",
  },
  {
    id: "obsidian",
    name: "素石墨",
    swatchHex: "#BCB9B1",
    lightTop: "#DDDCD6",
    lightBottom: "#CCCBC4",
    lightInk: "#23221F",
    darkTop: "#252422",
    darkBottom: "#1D1C1A",
    paperAccentLight: "#544F47",
    paperAccentDark: "#C2BAB0",
    badgeBgLight: "rgba(84, 79, 71, 0.15)",
    badgeInkLight: "#3C3832",
    badgeBgDark: "rgba(194, 186, 176, 0.20)",
    badgeInkDark: "#DAD4CC",
  },
];

const SPACE_MAP = new Map(ARCMD_SPACES.map((s) => [s.id, s]));
const PAPER_MAP = new Map(ARCMD_PAPERS.map((p) => [p.id, p]));

export function clamp01(value, fallback = 0.5) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(1, Math.max(0, n));
}

export function getArcSpace(id) {
  return SPACE_MAP.get(id) || SPACE_MAP.get(DEFAULT_SPACE_ID);
}

export function getArcPaper(id) {
  return PAPER_MAP.get(id) || PAPER_MAP.get(DEFAULT_PAPER_ID);
}

export function isValidHex(hex) {
  return /^#[0-9a-f]{6}$/i.test(String(hex || "").trim());
}

export function normalizeCustomColors(colors) {
  if (!Array.isArray(colors)) return [];
  const out = [];
  for (const item of colors) {
    const clean = String(item || "").trim().toUpperCase();
    if (isValidHex(clean)) out.push(clean);
    if (out.length >= 3) break;
  }
  return out;
}

function hexToRgb(hex) {
  const clean = String(hex || "#808080").replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const v = parseInt(full, 16);
  if (!Number.isFinite(v)) return [128, 128, 128];
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function rgbToHex(r, g, b) {
  const ch = (n) => Math.min(255, Math.max(0, Math.round(n))).toString(16).padStart(2, "0");
  return `#${ch(r)}${ch(g)}${ch(b)}`.toUpperCase();
}

function mixHex(a, b, t) {
  const k = clamp01(t, 0);
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return rgbToHex(r1 + (r2 - r1) * k, g1 + (g2 - g1) * k, b1 + (b2 - b1) * k);
}

function rgbToHsb(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const mx = Math.max(rn, gn, bn);
  const mn = Math.min(rn, gn, bn);
  const d = mx - mn;
  let h = 0;
  if (d > 1e-6) {
    if (mx === rn) h = ((gn - bn) / d) % 6;
    else if (mx === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = mx <= 1e-6 ? 0 : d / mx;
  return [h, s, mx];
}

function hsbToRgb(h, s, v) {
  const hn = ((Number(h) % 360) + 360) % 360;
  const sn = clamp01(s, 0);
  const vn = clamp01(v, 0);
  const c = vn * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = vn - c;
  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (hn < 60) [rp, gp, bp] = [c, x, 0];
  else if (hn < 120) [rp, gp, bp] = [x, c, 0];
  else if (hn < 180) [rp, gp, bp] = [0, c, x];
  else if (hn < 240) [rp, gp, bp] = [0, x, c];
  else if (hn < 300) [rp, gp, bp] = [x, 0, c];
  else [rp, gp, bp] = [c, 0, x];
  return [(rp + m) * 255, (gp + m) * 255, (bp + m) * 255];
}

function hslToRgb(h, s, l) {
  const hn = (((h % 1) + 1) % 1);
  const sn = clamp01(s, 0);
  const ln = clamp01(l, 0);
  if (sn === 0) return [ln * 255, ln * 255, ln * 255];
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  const hue2 = (t) => {
    let u = t;
    if (u < 0) u += 1;
    if (u > 1) u -= 1;
    if (u < 1 / 6) return p + (q - p) * 6 * u;
    if (u < 1 / 2) return q;
    if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6;
    return p;
  };
  return [hue2(hn + 1 / 3) * 255, hue2(hn) * 255, hue2(hn - 1 / 3) * 255];
}

// 移植自 ArcMD liftForLight()：保证浅色外框足够明亮以便深色文字清晰可读。
export function liftForLight(hex) {
  let [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  let luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const minLuma = 0.56;
  if (luma >= minLuma) return rgbToHex(r * 255, g * 255, b * 255);
  const mx = Math.max(r, g, b);
  if (mx > 1e-5 && luma > 1e-5) {
    const scale = Math.min(minLuma / luma, 0.94 / mx);
    if (scale > 1) {
      r *= scale;
      g *= scale;
      b *= scale;
      luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }
  }
  if (luma < minLuma) {
    const t = (minLuma - luma) / (1 - luma);
    r += (0.96 - r) * t;
    g += (0.95 - g) * t;
    b += (0.92 - b) * t;
  }
  return rgbToHex(r * 255, g * 255, b * 255);
}

// 移植自 ArcMD darkStop()：低浓淡向温炭灰靠拢，保留色相并确保 Rec.709 亮度 <= 0.165。
export function darkStop(hex, intensity = DEFAULT_ARC_INTENSITY) {
  const [h, s] = rgbToHsb(...hexToRgb(hex));
  const ds = s > 0 ? Math.min(0.68, Math.pow(s, 0.78) * 0.68) : 0;
  let lo = 0.10;
  let hi = 0.22;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    const [cr, cg, cb] = hslToRgb(h / 360, ds, mid);
    const luma = (0.2126 * cr + 0.7152 * cg + 0.0722 * cb) / 255;
    if (luma < 0.165) lo = mid;
    else hi = mid;
  }
  const [cr, cg, cb] = hslToRgb(h / 360, ds, lo);
  const f = 0.14 + 0.86 * clamp01(intensity, DEFAULT_ARC_INTENSITY);
  return rgbToHex(34 + (cr - 34) * f, 33 + (cg - 33) * f, 30 + (cb - 30) * f);
}

export function shiftHexHue(hex, deltaDeg = 38) {
  const [h, s, v] = rgbToHsb(...hexToRgb(hex));
  return rgbToHex(...hsbToRgb(h + deltaDeg, Math.max(0.28, s), Math.max(0.62, v)));
}

export function deriveAccentFromHex(hex, isDark = false) {
  const [h, s] = rgbToHsb(...hexToRgb(hex));
  const sat = s < 0.12 ? 0.08 : Math.min(0.55, Math.max(0.28, s * 0.85));
  return isDark
    ? rgbToHex(...hslToRgb(h / 360, Math.min(0.52, sat + 0.05), 0.66))
    : rgbToHex(...hslToRgb(h / 360, sat, 0.31));
}

// 2D 调色画布坐标 ↔ HEX（极角对应 Hue，半径对应 Saturation；限制在安全视觉内圈）。
export function hexToPadPoint(hex) {
  const [h, s] = rgbToHsb(...hexToRgb(hex));
  const rad = ((h - 90) * Math.PI) / 180;
  const dist = Math.min(0.42, clamp01(s, 0.35) * 0.44);
  return {
    x: Math.min(0.92, Math.max(0.08, 0.5 + Math.cos(rad) * dist)),
    y: Math.min(0.90, Math.max(0.10, 0.5 + Math.sin(rad) * dist)),
  };
}

export function padPointToHex(x, y, isDark = false) {
  const dx = clamp01(x, 0.5) - 0.5;
  const dy = clamp01(y, 0.5) - 0.5;
  const dist = Math.min(0.44, Math.hypot(dx, dy));
  const hue = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
  const sat = Math.min(0.88, (dist / 0.44) * 0.88);
  const val = isDark ? 0.72 : 0.84;
  return rgbToHex(...hsbToRgb(hue, sat, val));
}

// Node / 无 Canvas 环境高反差噪点 SVG 回退。
export const ARC_GRAIN_URI =
  "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='128' height='128' viewBox='0 0 128 128'%3E%3Cfilter id='g'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.95' numOctaves='2' seed='5' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3CfeComponentTransfer%3E%3CfeFuncR type='linear' slope='2.8' intercept='-0.9'/%3E%3CfeFuncG type='linear' slope='2.8' intercept='-0.9'/%3E%3CfeFuncB type='linear' slope='2.8' intercept='-0.9'/%3E%3C/feComponentTransfer%3E%3C/filter%3E%3Crect width='128' height='128' filter='url(%23g)' opacity='0.95'/%3E%3C/svg%3E";

export const ARC_PAPER_GRAIN_URI = ARC_GRAIN_URI;

let cachedGrainTextures = null;

// 1:1 复刻 ArcMD paintGrain()：128×128 真随机 1px 纯黑（浅色）与纯白（深色）像素 PNG Data URL。
export function createArcGrainTextures(doc) {
  if (cachedGrainTextures) return cachedGrainTextures;
  const fallback = { lightGrainUri: ARC_GRAIN_URI, darkGrainUri: ARC_GRAIN_URI };
  if (!doc || typeof doc.createElement !== "function") return fallback;
  try {
    const size = 128;
    const makePng = (channelVal) => {
      const canvas = doc.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext?.("2d");
      if (!ctx) return null;
      const img = ctx.createImageData(size, size);
      let seed = channelVal === 0 ? 0x13579bdf : 0x2468ace1;
      for (let i = 0; i < size * size; i++) {
        // 确定性 Mulberry32-like xorshift，避免每次重绘闪动
        seed ^= seed << 13;
        seed ^= seed >>> 17;
        seed ^= seed << 5;
        const idx = i * 4;
        img.data[idx] = channelVal;
        img.data[idx + 1] = channelVal;
        img.data[idx + 2] = channelVal;
        img.data[idx + 3] = seed & 255;
      }
      ctx.putImageData(img, 0, 0);
      const url = canvas.toDataURL("image/png");
      return url?.startsWith("data:image/png") ? url : null;
    };
    const lightGrainUri = makePng(0);
    const darkGrainUri = makePng(255);
    if (lightGrainUri && darkGrainUri) {
      cachedGrainTextures = { lightGrainUri, darkGrainUri };
      return cachedGrainTextures;
    }
  } catch {}
  return fallback;
}

export function computeArcSpaceVars({
  spaceId = DEFAULT_SPACE_ID,
  customColors = [],
  paperId = DEFAULT_PAPER_ID,
  isDark = false,
  intensity = DEFAULT_ARC_INTENSITY,
  noise = DEFAULT_ARC_NOISE,
  grainMode = DEFAULT_ARC_GRAIN_MODE,
} = {}) {
  const space = getArcSpace(spaceId);
  const paper = getArcPaper(paperId);
  const paperPalette = isDark ? paper.dark : paper.light;
  const k = clamp01(intensity, DEFAULT_ARC_INTENSITY);
  const n = clamp01(noise, DEFAULT_ARC_NOISE);
  const gm = normalizeGrainMode(grainMode);
  const custom = normalizeCustomColors(customColors);

  let frameStops;
  let paperAccent;
  let badgeBg;
  let badgeInk;
  let chromeInk;

  if (custom.length > 0) {
    frameStops = custom.map((hex) =>
      isDark
        ? darkStop(hex, k)
        : mixHex("#EEECE6", liftForLight(hex), 0.24 + 0.76 * k),
    );
    if (frameStops.length === 1) frameStops = [frameStops[0], frameStops[0]];
    paperAccent = deriveAccentFromHex(custom[0], isDark);
    const [br, bg, bb] = hexToRgb(paperAccent);
    badgeBg = `rgba(${br}, ${bg}, ${bb}, ${isDark ? 0.24 : 0.16})`;
    badgeInk = isDark ? mixHex(paperAccent, "#F6F1E9", 0.35) : mixHex(paperAccent, "#1C1A17", 0.22);
    const [tr, tg, tb] = hexToRgb(frameStops[0]);
    chromeInk = isDark ? "rgba(246, 241, 233, 0.92)" : rgbToHex(tr * 0.20, tg * 0.20, tb * 0.18);
  } else {
    const top = isDark
      ? mixHex("#22211E", space.darkTop, 0.14 + 0.86 * k)
      : mixHex("#EEECE6", space.lightTop, 0.24 + 0.76 * k);
    const bot = isDark
      ? mixHex("#1C1B19", space.darkBottom, 0.14 + 0.86 * k)
      : mixHex("#E3E0D8", space.lightBottom, 0.24 + 0.76 * k);
    frameStops = [top, bot];
    paperAccent = isDark ? space.paperAccentDark : space.paperAccentLight;
    badgeBg = isDark ? space.badgeBgDark : space.badgeBgLight;
    badgeInk = isDark ? space.badgeInkDark : space.badgeInkLight;
    chromeInk = isDark ? "rgba(246, 241, 233, 0.92)" : space.lightInk;
  }

  const frameTop = frameStops[0];
  const frameBot = frameStops[frameStops.length - 1];
  const frameBg =
    frameStops.length === 3
      ? `linear-gradient(180deg, ${frameStops[0]} 0%, ${frameStops[1]} 50%, ${frameStops[2]} 100%)`
      : `linear-gradient(180deg, ${frameTop} 0%, ${frameBot} 100%)`;

  const [ar, ag, ab] = hexToRgb(paperAccent);
  const accentSoft = `rgba(${ar}, ${ag}, ${ab}, ${isDark ? 0.17 : 0.10})`;
  const accentBorderSoft = `rgba(${ar}, ${ag}, ${ab}, ${isDark ? 0.26 : 0.20})`;
  const accentRing = `rgba(${ar}, ${ag}, ${ab}, ${isDark ? 0.36 : 0.28})`;

  return {
    "--arc-frame-top": frameTop,
    "--arc-frame-bot": frameBot,
    "--arc-frame-bg": frameBg,
    "--arc-chrome-ink": chromeInk,
    "--arc-chrome-muted": isDark ? "rgba(246, 241, 233, 0.58)" : "rgba(35, 31, 26, 0.52)",
    "--arc-glass": isDark ? "rgba(255, 248, 236, 0.12)" : "rgba(250, 248, 243, 0.80)",
    "--arc-glass-hover": isDark ? "rgba(255, 248, 236, 0.19)" : "rgba(250, 248, 243, 0.92)",
    "--arc-field": isDark ? "rgba(255, 248, 236, 0.08)" : "rgba(250, 248, 243, 0.52)",
    "--arc-field-hover": isDark ? "rgba(255, 248, 236, 0.12)" : "rgba(250, 248, 243, 0.68)",
    "--arc-hover": isDark ? "rgba(255, 248, 236, 0.07)" : "rgba(35, 31, 26, 0.055)",
    "--arc-sep": isDark ? "rgba(255, 248, 236, 0.10)" : "rgba(35, 31, 26, 0.09)",
    "--arc-grain-opacity": (isDark ? n * 0.30 : n * 0.20).toFixed(3),
    "--arc-paper-grain-opacity": gm === "frame" ? "0.000" : (isDark ? n * 0.155 : n * 0.140).toFixed(3),
    "--arc-dot": paperAccent,
    "--arc-badge-bg": badgeBg,
    "--arc-badge-ink": badgeInk,
    "--paper-bg": paperPalette.paperBg,
    "--paper-surface": paperPalette.paperSurface,
    "--paper-hover": paperPalette.paperHover,
    "--paper-ink": paperPalette.paperInk,
    "--paper-muted": paperPalette.paperMuted,
    "--paper-subtle": paperPalette.paperSubtle,
    "--paper-line": paperPalette.paperLine,
    "--paper-line-soft": paperPalette.paperLineSoft,
    "--code-bg": paperPalette.codeBg,
    "--code-head-bg": paperPalette.codeHeadBg,
    "--code-border": paperPalette.codeBorder,
    "--code-ink": paperPalette.codeInk,
    "--accent": paperAccent,
    "--accent-strong": paperAccent,
    "--accent-hover": isDark ? mixHex(paperAccent, "#F5EFE6", 0.14) : mixHex(paperAccent, "#1C1A17", 0.12),
    "--accent-active": isDark ? mixHex(paperAccent, "#1C1A17", 0.14) : mixHex(paperAccent, "#1C1A17", 0.22),
    "--accent-soft": accentSoft,
    "--accent-soft-hover": `rgba(${ar}, ${ag}, ${ab}, ${isDark ? 0.24 : 0.16})`,
    "--accent-border-soft": accentBorderSoft,
    "--accent-ring": accentRing,
    "--accent-ink": isDark ? "#191714" : "#FAF8F3",
    "--selection": `rgba(${ar}, ${ag}, ${ab}, ${isDark ? 0.26 : 0.16})`,
  };
}

export function applyArcSpaceTheme(
  doc,
  {
    spaceId = DEFAULT_SPACE_ID,
    customColors = [],
    paperId = DEFAULT_PAPER_ID,
    isDark = false,
    intensity = DEFAULT_ARC_INTENSITY,
    noise = DEFAULT_ARC_NOISE,
    grainMode = DEFAULT_ARC_GRAIN_MODE,
  } = {},
) {
  const space = getArcSpace(spaceId);
  const paper = getArcPaper(paperId);
  const gm = normalizeGrainMode(grainMode);
  const rootEl = doc?.documentElement;
  if (!rootEl) return space;
  rootEl.dataset.ink = space.id;
  rootEl.dataset.paper = paper.id;
  rootEl.dataset.grainMode = gm;
  const vars = computeArcSpaceVars({
    spaceId: space.id,
    customColors,
    paperId: paper.id,
    isDark,
    intensity,
    noise,
    grainMode: gm,
  });
  for (const [k, v] of Object.entries(vars)) {
    rootEl.style.setProperty(k, v);
  }
  const textures = createArcGrainTextures(doc);
  const grainUri = isDark ? textures.darkGrainUri : textures.lightGrainUri;
  rootEl.style.setProperty("--arc-grain-image", `url("${grainUri}")`);
  return space;
}
