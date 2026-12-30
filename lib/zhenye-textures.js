/* 帧页 · 法式 20 种材质图谱程序化 SVG 引擎 v0.7.0（致敬 @profpicsou《20 textures》）
 * 零外部图片依赖，全部输出轻量化内联 SVG Data-URI，支持浅/深双态与实时矿物油墨着色。
 */

export const DEFAULT_TEXTURE_ID = "courbes";
export const FEATURED_TEXTURE_IDS = [
  "glass",
  "courbes",
  "demi-teinte",
  "aquarelle",
  "low-poly",
  "papier-decoupe",
];

export const TEXTURES = [
  {
    id: "glass",
    num: "00",
    name: "液态玻璃",
    fr: "Verre liquide",
    inkName: "钴靛",
    mood: "通透折射",
    keywords: "glass liquid verre 玻璃 透明 纯净 默认",
    lightInk: "#3b5bdb",
    darkInk: "#7da2ff",
    darkText: "#0b1020",
    tileSize: "180px 96px",
    headerOpacity: [0.34, 0.28],
    spotOpacity: [0.18, 0.22],
  },
  {
    id: "aplat",
    num: "01",
    name: "色块平涂",
    fr: "Aplat",
    inkName: "青金石",
    mood: "宁静现代",
    keywords: "aplat flat lapis 色块 平涂 青金石",
    lightInk: "#2347c5",
    darkInk: "#7da2ff",
    darkText: "#0b1020",
    tileSize: "160px 88px",
    headerOpacity: [0.22, 0.2],
    spotOpacity: [0.14, 0.18],
  },
  {
    id: "trait",
    num: "02",
    name: "钢笔线条",
    fr: "Trait",
    inkName: "石墨",
    mood: "精准轻盈",
    keywords: "trait line graphite 钢笔 线条 轮廓 石墨",
    lightInk: "#1e293b",
    darkInk: "#e2e8f0",
    darkText: "#0b0c10",
    tileSize: "160px 84px",
    headerOpacity: [0.24, 0.2],
    spotOpacity: [0.16, 0.2],
  },
  {
    id: "filaire",
    num: "03",
    name: "三维线框",
    fr: "Filaire",
    inkName: "孔雀石",
    mood: "工程拓扑",
    keywords: "filaire wireframe 3d malachite 线框 网格 拓扑 孔雀石",
    lightInk: "#0f7b58",
    darkInk: "#4ade9c",
    darkText: "#061f16",
    tileSize: "140px 90px",
    headerOpacity: [0.26, 0.22],
    spotOpacity: [0.18, 0.22],
  },
  {
    id: "demi-teinte",
    num: "04",
    name: "复古半调",
    fr: "Demi-teinte",
    inkName: "朱砂",
    mood: "复古印刷",
    keywords: "halftone dots demi-teinte cinabre 半调 网点 复古 印刷 朱砂",
    lightInk: "#d64933",
    darkInk: "#ff836b",
    darkText: "#1f0b07",
    tileSize: "120px 84px",
    headerOpacity: [0.28, 0.24],
    spotOpacity: [0.18, 0.22],
  },
  {
    id: "grain",
    num: "05",
    name: "胶片颗粒",
    fr: "Grain",
    inkName: "赭黄",
    mood: "温润触感",
    keywords: "grain film noise ocre 颗粒 胶片 复古 赭黄",
    lightInk: "#b87a1c",
    darkInk: "#f2b950",
    darkText: "#1f1404",
    tileSize: "140px 100px",
    headerOpacity: [0.34, 0.26],
    spotOpacity: [0.22, 0.24],
  },
  {
    id: "pixel",
    num: "06",
    name: "像素阶梯",
    fr: "Pixel",
    inkName: "蓝铜矿",
    mood: "8-bit 复古",
    keywords: "pixel 8bit azurite 像素 方块 游戏 蓝铜矿",
    lightInk: "#2970bd",
    darkInk: "#6cb2ff",
    darkText: "#081726",
    tileSize: "128px 80px",
    headerOpacity: [0.22, 0.2],
    spotOpacity: [0.16, 0.18],
  },
  {
    id: "dither",
    num: "07",
    name: "抖动网屏",
    fr: "Dither",
    inkName: "黑曜石",
    mood: "经典位图",
    keywords: "dither bayer 1bit obsidian 抖动 点阵 黑曜石 复古",
    lightInk: "#111827",
    darkInk: "#f1f5f9",
    darkText: "#0b0c10",
    tileSize: "128px 80px",
    headerOpacity: [0.26, 0.2],
    spotOpacity: [0.18, 0.22],
  },
  {
    id: "ascii",
    num: "08",
    name: "字符矩阵",
    fr: "ASCII",
    inkName: "蛇纹石",
    mood: "终端极客",
    keywords: "ascii code terminal serpentine 字符 终端 极客 代码",
    lightInk: "#26734a",
    darkInk: "#6ee7a8",
    darkText: "#062112",
    tileSize: "152px 84px",
    headerOpacity: [0.26, 0.22],
    spotOpacity: [0.2, 0.24],
  },
  {
    id: "courbes",
    num: "09",
    name: "等高线",
    fr: "Courbes",
    inkName: "紫水晶",
    mood: "地形测绘",
    keywords: "courbes contour topo amethyste 等高线 地形 紫水晶",
    lightInk: "#6d4aff",
    darkInk: "#b29cff",
    darkText: "#150e2e",
    tileSize: "160px 92px",
    headerOpacity: [0.28, 0.24],
    spotOpacity: [0.18, 0.22],
  },
  {
    id: "cel-shading",
    num: "10",
    name: "赛璐璐",
    fr: "Cel-shading",
    inkName: "菱锰矿",
    mood: "明快动画",
    keywords: "cel shading toon rhodochrosite 赛璐璐 漫画 粉",
    lightInk: "#d44675",
    darkInk: "#ff8ab0",
    darkText: "#260912",
    tileSize: "160px 88px",
    headerOpacity: [0.24, 0.2],
    spotOpacity: [0.15, 0.18],
  },
  {
    id: "hachures",
    num: "11",
    name: "排线素描",
    fr: "Hachures",
    inkName: "方铅矿",
    mood: "手稿工坊",
    keywords: "hachures crosshatch sketch galene 排线 素描 交叉 方铅矿",
    lightInk: "#334155",
    darkInk: "#cbd5e1",
    darkText: "#0f172a",
    tileSize: "120px 80px",
    headerOpacity: [0.26, 0.2],
    spotOpacity: [0.18, 0.22],
  },
  {
    id: "gravure",
    num: "12",
    name: "铜版雕刻",
    fr: "Gravure",
    inkName: "碧玉",
    mood: "典雅古籍",
    keywords: "gravure engraving jaspe 铜版 雕刻 钞票 碧玉",
    lightInk: "#9e3c28",
    darkInk: "#eb8670",
    darkText: "#210b06",
    tileSize: "160px 88px",
    headerOpacity: [0.28, 0.22],
    spotOpacity: [0.18, 0.22],
  },
  {
    id: "pointillisme",
    num: "13",
    name: "印象点彩",
    fr: "Pointillisme",
    inkName: "欧泊彩",
    mood: "鲜活光色",
    keywords: "pointillisme dots opale 点彩 欧泊 印象派 色彩",
    lightInk: "#2563eb",
    darkInk: "#93c5fd",
    darkText: "#08162b",
    tileSize: "136px 88px",
    headerOpacity: [0.34, 0.28],
    spotOpacity: [0.22, 0.26],
  },
  {
    id: "aquarelle",
    num: "14",
    name: "层叠水彩",
    fr: "Aquarelle",
    inkName: "松石",
    mood: "柔和晕染",
    keywords: "aquarelle watercolor turquoise 水彩 晕染 松石 层叠",
    lightInk: "#0e7f85",
    darkInk: "#5eead4",
    darkText: "#051d1f",
    tileSize: "180px 96px",
    headerOpacity: [0.32, 0.25],
    spotOpacity: [0.2, 0.22],
  },
  {
    id: "craie",
    num: "15",
    name: "粉笔色粉",
    fr: "Craie",
    inkName: "方钠石",
    mood: "原生笔触",
    keywords: "craie chalk pastel sodalite 粉笔 干刷 色粉 方钠石",
    lightInk: "#3454b4",
    darkInk: "#8aa8ff",
    darkText: "#0a1226",
    tileSize: "140px 88px",
    headerOpacity: [0.28, 0.24],
    spotOpacity: [0.18, 0.22],
  },
  {
    id: "linogravure",
    num: "16",
    name: "麻胶版画",
    fr: "Linogravure",
    inkName: "石榴石",
    mood: "力量刀痕",
    keywords: "linogravure linocut grenat 版画 麻胶 刀痕 石榴石",
    lightInk: "#962238",
    darkInk: "#f2748b",
    darkText: "#26060d",
    tileSize: "160px 88px",
    headerOpacity: [0.26, 0.22],
    spotOpacity: [0.18, 0.22],
  },
  {
    id: "mosaique",
    num: "17",
    name: "翡翠马赛克",
    fr: "Mosaïque",
    inkName: "翡翠",
    mood: "温润镶嵌",
    keywords: "mosaique mosaic tiles jade 马赛克 瓷砖 镶嵌 翡翠",
    lightInk: "#157357",
    darkInk: "#56d3a9",
    darkText: "#051f16",
    tileSize: "120px 84px",
    headerOpacity: [0.3, 0.24],
    spotOpacity: [0.18, 0.22],
  },
  {
    id: "low-poly",
    num: "18",
    name: "低多边形",
    fr: "Low poly",
    inkName: "黄水晶",
    mood: "晶面折光",
    keywords: "low poly facet crystal citrine 低多边形 晶面 几何 黄水晶",
    lightInk: "#b08014",
    darkInk: "#f2c451",
    darkText: "#1f1604",
    tileSize: "144px 88px",
    headerOpacity: [0.28, 0.24],
    spotOpacity: [0.18, 0.22],
  },
  {
    id: "tricot",
    num: "19",
    name: "针织毛线",
    fr: "Tricot",
    inkName: "红玉髓",
    mood: "暖意织物",
    keywords: "tricot knit weave cornaline 针织 毛线 编织 红玉髓",
    lightInk: "#b85332",
    darkInk: "#f29272",
    darkText: "#240e06",
    tileSize: "128px 80px",
    headerOpacity: [0.26, 0.22],
    spotOpacity: [0.18, 0.22],
  },
  {
    id: "papier-decoupe",
    num: "20",
    name: "剪纸浮雕",
    fr: "Papier découpé",
    inkName: "坦桑石",
    mood: "层叠纸艺",
    keywords: "papier decoupe cut paper tanzanite 剪纸 浮雕 纸艺 坦桑石",
    lightInk: "#4b4cb8",
    darkInk: "#9c9eff",
    darkText: "#0d0d29",
    tileSize: "180px 92px",
    headerOpacity: [0.26, 0.22],
    spotOpacity: [0.18, 0.22],
  },
];

const TEXTURE_MAP = new Map(TEXTURES.map((item) => [item.id, item]));
const SVG_CACHE = new Map();

export function getTextureById(id) {
  return TEXTURE_MAP.get(id) || TEXTURE_MAP.get(DEFAULT_TEXTURE_ID);
}

function hexToRgb(hex) {
  const clean = String(hex || "#3b5bdb").replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const n = parseInt(full, 16);
  if (!Number.isFinite(n)) return [59, 91, 219];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function clampByte(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function shiftHex(hex, amount) {
  const [r, g, b] = hexToRgb(hex);
  return `#${[r, g, b].map((c) => clampByte(c + amount).toString(16).padStart(2, "0")).join("")}`;
}

export function computeAccentPalette(hex, isDark, darkText = "#0b1020") {
  const [r, g, b] = hexToRgb(hex);
  const rgb = `${r}, ${g}, ${b}`;
  const hover = isDark ? shiftHex(hex, 22) : shiftHex(hex, -18);
  const active = isDark ? shiftHex(hex, -20) : shiftHex(hex, -36);
  const strong = isDark ? shiftHex(hex, 28) : shiftHex(hex, -24);
  const gradTop = shiftHex(hex, isDark ? 18 : 16);
  const gradBot = shiftHex(hex, isDark ? -14 : -14);
  return {
    "--accent": hex,
    "--accent-hover": hover,
    "--accent-active": active,
    "--accent-strong": strong,
    "--accent-soft": `rgba(${rgb}, ${isDark ? 0.16 : 0.1})`,
    "--accent-soft-hover": `rgba(${rgb}, ${isDark ? 0.24 : 0.16})`,
    "--accent-ring": `rgba(${rgb}, ${isDark ? 0.32 : 0.24})`,
    "--accent-glow": `rgba(${rgb}, ${isDark ? 0.24 : 0.19})`,
    "--spot-color": `rgba(${rgb}, ${isDark ? 0.11 : 0.085})`,
    "--accent-ink": isDark ? darkText : "#ffffff",
    "--accent-grad": `linear-gradient(180deg, ${gradTop} 0%, ${gradBot} 100%)`,
  };
}

const ACCENT_VAR_KEYS = [
  "--accent",
  "--accent-hover",
  "--accent-active",
  "--accent-strong",
  "--accent-soft",
  "--accent-soft-hover",
  "--accent-ring",
  "--accent-glow",
  "--spot-color",
  "--accent-ink",
  "--accent-grad",
];

export function clearCustomAccentVars(doc) {
  const style = doc?.documentElement?.style;
  if (!style) return;
  for (const key of ACCENT_VAR_KEYS) style.removeProperty(key);
}

function encodeSvg(svg) {
  const compact = svg
    .replace(/\s+/g, " ")
    .replace(/>\s+</g, "><")
    .trim();
  const encoded = compact
    .replaceAll("#", "%23")
    .replaceAll("<", "%3C")
    .replaceAll(">", "%3E")
    .replaceAll('"', "'");
  return `data:image/svg+xml;utf8,${encoded}`;
}

function renderTextureBody(id, c) {
  switch (id) {
    case "glass":
      return `
        <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".18"/><stop offset=".5" stop-color="#ffffff" stop-opacity=".42"/><stop offset="1" stop-color="${c}" stop-opacity=".06"/></linearGradient></defs>
        <path d="M-10 66 Q45 14 100 50 T210 26 L210 100 L-10 100 Z" fill="url(#g)"/>
        <path d="M-10 42 Q56 0 118 32 T210 14" fill="none" stroke="${c}" stroke-opacity=".22" stroke-width="1.2"/>
        <path d="M-10 74 Q48 30 112 62 T210 40" fill="none" stroke="#ffffff" stroke-opacity=".55" stroke-width="1"/>
        <circle cx="136" cy="24" r="22" fill="${c}" fill-opacity=".1"/>
      `;
    case "aplat":
      return `
        <path d="M0 16 Q40 6 80 18 T160 14 V88 H0 Z" fill="${c}" fill-opacity=".12"/>
        <path d="M0 32 Q46 22 92 34 T160 30 V88 H0 Z" fill="${c}" fill-opacity=".26"/>
        <path d="M0 48 Q38 38 84 50 T160 44 V88 H0 Z" fill="${c}" fill-opacity=".44"/>
        <path d="M0 64 Q48 54 96 66 T160 60 V88 H0 Z" fill="${c}" fill-opacity=".68"/>
        <path d="M0 76 Q36 70 86 78 T160 74 V88 H0 Z" fill="${c}" fill-opacity=".9"/>
      `;
    case "trait":
      return [0.22, 0.34, 0.46, 0.58, 0.72, 0.86, 1]
        .map((op, i) => {
          const y = 10 + i * 11;
          const sw = 0.7 + i * 0.28;
          const amp = (i % 2 === 0 ? 1 : -1) * (3 + i * 0.4);
          return `<path d="M-4 ${y} Q40 ${y + amp} 80 ${y} T164 ${y}" fill="none" stroke="${c}" stroke-opacity="${op.toFixed(2)}" stroke-width="${sw.toFixed(2)}"/>`;
        })
        .join("");
    case "filaire":
      return `
        <g stroke="${c}" fill="none" stroke-width=".9">
          <path d="M0 14 L34 6 L72 20 L108 8 L140 18 M0 42 L28 30 L64 46 L98 32 L140 44 M0 74 L36 62 L76 78 L112 60 L140 72" stroke-opacity=".35"/>
          <path d="M0 14 L28 30 L34 6 L64 46 L72 20 L98 32 L108 8 L140 44 M28 30 L0 42 L36 62 L64 46 L76 78 L98 32 L112 60 L140 44 M0 74 L36 62 L28 30 M76 78 L64 46 M112 60 L140 72" stroke-opacity=".48"/>
          <path d="M18 50 L50 70 L88 54 L126 76 M34 6 L50 70 M98 32 L88 54" stroke-opacity=".75"/>
        </g>
        <g fill="${c}">
          <circle cx="34" cy="6" r="1.6" fill-opacity=".5"/><circle cx="72" cy="20" r="1.8" fill-opacity=".6"/><circle cx="64" cy="46" r="2" fill-opacity=".85"/>
          <circle cx="98" cy="32" r="1.7" fill-opacity=".7"/><circle cx="36" cy="62" r="1.9" fill-opacity=".8"/><circle cx="112" cy="60" r="2.1" fill-opacity=".9"/>
        </g>
      `;
    case "demi-teinte": {
      let dots = "";
      const rows = [
        [10, 1.1, 0.25],
        [24, 1.7, 0.38],
        [38, 2.5, 0.54],
        [54, 3.3, 0.72],
        [70, 4.1, 0.9],
      ];
      rows.forEach(([y, r, op], ri) => {
        const off = ri % 2 ? 6 : 0;
        for (let x = off; x < 126; x += 12) {
          dots += `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" fill-opacity="${op}"/>`;
        }
      });
      return dots;
    }
    case "grain":
      return `
        <defs><filter id="gr"><feTurbulence type="fractalNoise" baseFrequency="0.95" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0.5 0 0 0 0 0.35 0 0 0 0 0.1 0 0 0 0.75 0"/></filter><linearGradient id="gm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".08"/><stop offset="1" stop-color="${c}" stop-opacity=".68"/></linearGradient></defs>
        <rect width="140" height="100" fill="url(#gm)"/>
        <rect width="140" height="100" filter="url(#gr)" opacity=".65"/>
        <circle cx="24" cy="24" r="1" fill="${c}" fill-opacity=".4"/><circle cx="52" cy="36" r="1.1" fill="${c}" fill-opacity=".5"/>
        <circle cx="96" cy="48" r="1.2" fill="${c}" fill-opacity=".65"/><circle cx="122" cy="64" r="1.3" fill="${c}" fill-opacity=".8"/>
      `;
    case "pixel":
      return `
        <g fill="${c}">
          <rect x="0" y="0" width="16" height="16" fill-opacity=".08"/><rect x="32" y="0" width="16" height="16" fill-opacity=".14"/><rect x="64" y="0" width="16" height="16" fill-opacity=".1"/><rect x="96" y="0" width="16" height="16" fill-opacity=".18"/>
          <rect x="0" y="16" width="32" height="16" fill-opacity=".18"/><rect x="32" y="16" width="16" height="16" fill-opacity=".3"/><rect x="48" y="16" width="32" height="16" fill-opacity=".2"/><rect x="80" y="16" width="32" height="16" fill-opacity=".32"/><rect x="112" y="16" width="16" height="16" fill-opacity=".18"/>
          <rect x="0" y="32" width="16" height="16" fill-opacity=".35"/><rect x="16" y="32" width="32" height="16" fill-opacity=".48"/><rect x="48" y="32" width="16" height="16" fill-opacity=".34"/><rect x="64" y="32" width="32" height="16" fill-opacity=".52"/><rect x="96" y="32" width="32" height="16" fill-opacity=".4"/>
          <rect x="0" y="48" width="48" height="16" fill-opacity=".64"/><rect x="48" y="48" width="32" height="16" fill-opacity=".76"/><rect x="80" y="48" width="48" height="16" fill-opacity=".58"/>
          <rect x="0" y="64" width="32" height="16" fill-opacity=".9"/><rect x="32" y="64" width="64" height="16" fill-opacity=".78"/><rect x="96" y="64" width="32" height="16" fill-opacity=".94"/>
        </g>
      `;
    case "dither": {
      const bayer = [
        [0, 8, 2, 10],
        [12, 4, 14, 6],
        [3, 11, 1, 9],
        [15, 7, 13, 5],
      ];
      const cmds = [];
      for (let y = 0; y < 80; y += 4) {
        const level = (y / 80) * 16;
        for (let x = 0; x < 128; x += 4) {
          if (bayer[(y / 4) % 4][(x / 4) % 4] < level) {
            cmds.push(`M${x} ${y}h3.6v3.6h-3.6z`);
          }
        }
      }
      return `<path d="${cmds.join("")}" fill="${c}" fill-opacity=".9"/>`;
    }
    case "ascii": {
      const lines = [
        ".  .  :  .  .  :  .  .  :  .  .  :",
        ":  -  :  =  :  -  :  =  :  -  :  -",
        "- = + - = + c = + - = + - = + c =",
        "+ c x + 0 x c + = x c + 0 x c + x",
        "c 0 # x 0 # 0 x c 0 # x 0 # 0 x #",
        "# 8 # 0 # 8 # 0 # 8 # 0 # 8 # 0 #",
      ];
      return lines
        .map((txt, i) => {
          const op = (0.28 + i * 0.14).toFixed(2);
          return `<text x="2" y="${12 + i * 13}" fill="${c}" fill-opacity="${op}" font-family="ui-monospace,monospace" font-size="9.5" letter-spacing="0.4">${txt}</text>`;
        })
        .join("");
    }
    case "courbes":
      return `
        <g fill="none" stroke="${c}" stroke-linecap="round">
          <path d="M-8 14 C34 2 62 28 104 12 C128 2 146 18 168 10" stroke-opacity=".24" stroke-width="1"/>
          <path d="M-8 26 C38 14 58 40 102 24 C128 14 148 30 168 22" stroke-opacity=".34" stroke-width="1.05"/>
          <path d="M-8 38 C32 28 66 52 108 34 C132 24 150 40 168 34" stroke-opacity=".48" stroke-width="1.15"/>
          <path d="M-8 52 C40 40 60 66 106 48 C134 38 148 54 168 48" stroke-opacity=".64" stroke-width="1.25"/>
          <path d="M-8 66 C34 56 68 78 112 62 C136 52 150 68 168 62" stroke-opacity=".8" stroke-width="1.3"/>
          <path d="M-8 80 C38 72 64 90 108 76 C134 68 150 82 168 78" stroke-opacity=".95" stroke-width="1.4"/>
          <ellipse cx="118" cy="40" rx="22" ry="11" stroke-opacity=".55" stroke-width="1"/>
          <ellipse cx="118" cy="40" rx="12" ry="5.5" stroke-opacity=".78" stroke-width="1"/>
        </g>
      `;
    case "cel-shading":
      return `
        <path d="M0 0 H160 V88 H0 Z" fill="${c}" fill-opacity=".14"/>
        <path d="M0 24 Q42 12 82 28 T160 20 V88 H0 Z" fill="${c}" fill-opacity=".42"/>
        <path d="M0 54 Q48 40 94 58 T160 48 V88 H0 Z" fill="${c}" fill-opacity=".86"/>
      `;
    case "hachures": {
      let s = "";
      for (let i = -80; i < 160; i += 8) {
        s += `<line x1="${i}" y1="0" x2="${i + 48}" y2="80" stroke="${c}" stroke-opacity=".42" stroke-width=".85"/>`;
      }
      for (let i = -40; i < 180; i += 10) {
        s += `<line x1="${i}" y1="24" x2="${i - 40}" y2="80" stroke="${c}" stroke-opacity=".35" stroke-width=".8"/>`;
      }
      for (let i = -20; i < 180; i += 6) {
        s += `<line x1="${i}" y1="52" x2="${i + 28}" y2="80" stroke="${c}" stroke-opacity=".68" stroke-width="1"/>`;
      }
      return s;
    }
    case "gravure": {
      let g = "";
      for (let row = 0; row < 10; row++) {
        const y = 7 + row * 8.2;
        const thick = 0.7 + (row / 10) * 2.1;
        const op = (0.3 + (row / 10) * 0.65).toFixed(2);
        const swell = 1.6 + Math.sin(row * 0.7) * 0.8;
        g += `<path d="M-4 ${y} Q40 ${y - swell} 80 ${y} T164 ${y}" fill="none" stroke="${c}" stroke-opacity="${op}" stroke-width="${thick.toFixed(2)}"/>`;
      }
      return g;
    }
    case "pointillisme": {
      const palette = [c, "#f59e0b", "#0ea5e9", "#f43f5e", "#10b981", "#8b5cf6"];
      let out = "";
      let seed = 13;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (let i = 0; i < 130; i++) {
        const x = rand() * 136;
        const y = 6 + rand() * 80;
        const r = 1.4 + (y / 88) * 1.6 + rand() * 1.1;
        const col = palette[Math.floor(rand() * palette.length)];
        const op = (0.3 + (y / 88) * 0.65).toFixed(2);
        out += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="${col}" fill-opacity="${op}"/>`;
      }
      return out;
    }
    case "aquarelle":
      return `
        <path d="M-10 18 Q36 2 84 22 T190 12 V96 H-10 Z" fill="${c}" fill-opacity=".14"/>
        <path d="M-10 34 Q52 16 100 38 T190 26 V96 H-10 Z" fill="${c}" fill-opacity=".2"/>
        <path d="M-10 50 Q42 34 94 56 T190 42 V96 H-10 Z" fill="${c}" fill-opacity=".26"/>
        <path d="M-10 66 Q58 48 112 72 T190 58 V96 H-10 Z" fill="${c}" fill-opacity=".36"/>
        <path d="M-10 80 Q40 68 92 84 T190 74 V96 H-10 Z" fill="${c}" fill-opacity=".5"/>
        <ellipse cx="44" cy="40" rx="34" ry="18" fill="${c}" fill-opacity=".12"/>
        <ellipse cx="142" cy="54" rx="38" ry="20" fill="${c}" fill-opacity=".14"/>
      `;
    case "craie": {
      let s = "";
      for (let i = -30; i < 160; i += 9) {
        const op = (0.2 + ((i + 30) % 45) / 65).toFixed(2);
        s += `<line x1="${i}" y1="0" x2="${i + 28}" y2="88" stroke="${c}" stroke-opacity="${op}" stroke-width="5.2" stroke-dasharray="6 3 2 4"/>`;
      }
      return `<g opacity=".82">${s}</g><path d="M0 54 L140 84 V88 H0 Z" fill="${c}" fill-opacity=".28"/>`;
    }
    case "linogravure":
      return `
        <rect width="160" height="88" fill="${c}" fill-opacity=".08"/>
        <g fill="none" stroke="${c}" stroke-linecap="round">
          <path d="M-4 12 C34 4 70 20 112 8 T164 14" stroke-width="2.2" stroke-opacity=".38"/>
          <path d="M-4 24 C40 16 74 30 116 18 T164 26" stroke-width="3" stroke-opacity=".55"/>
          <path d="M-4 38 C32 30 72 46 118 32 T164 40" stroke-width="3.8" stroke-opacity=".68"/>
          <path d="M-4 54 C42 46 78 62 120 48 T164 56" stroke-width="4.4" stroke-opacity=".82"/>
          <path d="M-4 70 C36 62 80 78 122 64 T164 72" stroke-width="5.2" stroke-opacity=".95"/>
        </g>
        <path d="M12 20 L38 14 M84 30 L108 26 M42 50 L68 46 M112 66 L138 62" stroke="#ffffff" stroke-opacity=".6" stroke-width="1.2" stroke-linecap="round"/>
      `;
    case "mosaique": {
      let out = "";
      const gold = "#d4a024";
      for (let r = 0; r < 7; r++) {
        const y = 3 + r * 12;
        const off = r % 2 ? 5 : 0;
        const opBase = 0.18 + (r / 6) * 0.72;
        for (let col = 0; col < 12; col++) {
          const x = off + col * 11;
          const accent = (r * 7 + col * 13) % 19 === 0;
          out += `<rect x="${x}" y="${y}" width="8.6" height="9.4" rx="2.2" fill="${accent ? gold : c}" fill-opacity="${accent ? 0.85 : opBase.toFixed(2)}"/>`;
        }
      }
      return out;
    }
    case "low-poly": {
      const tris = [
        ["0,0 38,0 20,26", 0.14], ["38,0 82,0 56,28", 0.24], ["82,0 120,0 100,24", 0.18], ["120,0 144,0 144,28", 0.28],
        ["0,0 20,26 0,44", 0.2], ["20,26 56,28 38,0", 0.3], ["56,28 100,24 82,0", 0.26], ["100,24 144,28 120,0", 0.36],
        ["0,44 20,26 42,52", 0.38], ["20,26 56,28 42,52", 0.48], ["56,28 84,54 42,52", 0.34], ["56,28 100,24 84,54", 0.56],
        ["100,24 126,56 84,54", 0.44], ["100,24 144,28 126,56", 0.62], ["144,28 144,60 126,56", 0.5],
        ["0,44 42,52 24,88", 0.66], ["0,44 24,88 0,88", 0.54], ["42,52 66,88 24,88", 0.78], ["42,52 84,54 66,88", 0.68],
        ["84,54 108,88 66,88", 0.88], ["84,54 126,56 108,88", 0.74], ["126,56 144,88 108,88", 0.94], ["126,56 144,60 144,88", 0.82],
      ];
      return tris.map(([p, op]) => `<polygon points="${p}" fill="${c}" fill-opacity="${op}"/>`).join("");
    }
    case "tricot": {
      let out = "";
      for (let r = 0; r < 8; r++) {
        const y = 6 + r * 10;
        const op = (0.24 + (r / 7) * 0.7).toFixed(2);
        const d = [];
        for (let x = 2; x < 128; x += 10) {
          d.push(`M${x} ${y}l3.5 6.5 3.5-6.5`);
        }
        out += `<path d="${d.join("")}" fill="none" stroke="${c}" stroke-opacity="${op}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
      }
      return out;
    }
    case "papier-decoupe":
      return `
        <path d="M-8 14 Q40 4 86 18 T190 12 V92 H-8 Z" fill="#0f172a" fill-opacity=".06"/>
        <path d="M-8 12 Q40 2 86 16 T190 10 V92 H-8 Z" fill="${c}" fill-opacity=".16"/>
        <path d="M-8 36 Q46 24 98 40 T190 32 V92 H-8 Z" fill="#0f172a" fill-opacity=".08"/>
        <path d="M-8 34 Q46 22 98 38 T190 30 V92 H-8 Z" fill="${c}" fill-opacity=".34"/>
        <path d="M-8 58 Q38 48 92 64 T190 54 V92 H-8 Z" fill="#0f172a" fill-opacity=".1"/>
        <path d="M-8 56 Q38 46 92 62 T190 52 V92 H-8 Z" fill="${c}" fill-opacity=".58"/>
        <path d="M-8 76 Q52 68 106 80 T190 72 V92 H-8 Z" fill="${c}" fill-opacity=".86"/>
      `;
    default:
      return renderTextureBody("courbes", c);
  }
}

function viewBoxFor(id) {
  if (id === "glass" || id === "aquarelle") return "0 0 180 96";
  if (id === "papier-decoupe") return "0 0 180 92";
  if (id === "aplat" || id === "cel-shading" || id === "gravure" || id === "linogravure") return "0 0 160 88";
  if (id === "courbes") return "0 0 160 92";
  if (id === "trait") return "0 0 160 84";
  if (id === "ascii") return "0 0 152 84";
  if (id === "low-poly") return "0 0 144 88";
  if (id === "filaire") return "0 0 140 90";
  if (id === "grain") return "0 0 140 100";
  if (id === "craie") return "0 0 140 88";
  if (id === "pointillisme") return "0 0 136 88";
  if (id === "pixel" || id === "dither" || id === "tricot") return "0 0 128 80";
  if (id === "demi-teinte" || id === "mosaique") return "0 0 120 84";
  if (id === "hachures") return "0 0 120 80";
  return "0 0 160 88";
}

export function buildTextureSvgDataUri(id, colorHex, { mode = "tile" } = {}) {
  const tex = getTextureById(id);
  const key = `${tex.id}:${colorHex}:${mode}`;
  if (SVG_CACHE.has(key)) return SVG_CACHE.get(key);
  const vb = viewBoxFor(tex.id);
  const preserve = mode === "swatch" || mode === "emblem" ? 'preserveAspectRatio="xMidYMid slice"' : 'preserveAspectRatio="none"';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" ${preserve}>${renderTextureBody(tex.id, colorHex)}</svg>`;
  const uri = encodeSvg(svg);
  if (SVG_CACHE.size > 160) SVG_CACHE.clear();
  SVG_CACHE.set(key, uri);
  return uri;
}

export function applyTextureToDocument(doc, textureId, isDark, { syncAccent = false, accentOverrideHex = "" } = {}) {
  const tex = getTextureById(textureId);
  const rootEl = doc?.documentElement;
  if (!rootEl) return tex;

  rootEl.dataset.texture = tex.id;
  const colorHex = accentOverrideHex || (isDark ? tex.darkInk : tex.lightInk);
  const headerUri = buildTextureSvgDataUri(tex.id, colorHex, { mode: "tile" });
  const emblemUri = buildTextureSvgDataUri(tex.id, colorHex, { mode: "emblem" });

  rootEl.style.setProperty("--zy-tex-header", `url("${headerUri}")`);
  rootEl.style.setProperty("--zy-tex-spot", `url("${headerUri}")`);
  rootEl.style.setProperty("--zy-tex-emblem", `url("${emblemUri}")`);
  rootEl.style.setProperty("--zy-tex-tile-size", tex.tileSize);
  rootEl.style.setProperty("--zy-tex-header-opacity", String(isDark ? tex.headerOpacity[1] : tex.headerOpacity[0]));
  rootEl.style.setProperty("--zy-tex-spot-opacity", String(isDark ? tex.spotOpacity[1] : tex.spotOpacity[0]));

  if (syncAccent) {
    const palette = computeAccentPalette(isDark ? tex.darkInk : tex.lightInk, isDark, tex.darkText);
    for (const [k, v] of Object.entries(palette)) rootEl.style.setProperty(k, v);
  }
  return tex;
}
