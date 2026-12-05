/**
 * AI 概览核心纯函数模块（侧边栏直连流式与后台共用，纯浏览器 / SW 兼容）。
 *
 * 职责：
 * 1. 相邻短句合并压缩字幕，在保留精确起始时间戳的前提下显著减少输入 token；
 * 2. 按视频实际时长动态决定最低章节阈值，避免短视频误触发二次重生成；
 * 3. 标准化概览结果（摘要、章节、要点、金句）并吸附到最近原字幕时间戳；
 * 4. 增量解析流式半截 JSON，支持侧边栏边吐字边渐进渲染。
 */

import {
  secondsToTimestamp,
  parseTimeToSeconds,
  snapToNearestSegment,
} from "./subtitle.js";

const DEFAULT_MERGE_WINDOW_SEC = 12;
const DEFAULT_MERGE_MAX_CHARS = 90;
const LONG_VIDEO_MERGE_WINDOW_SEC = 24;
const LONG_VIDEO_MERGE_MAX_CHARS = 180;
const MAX_TRANSCRIPT_CHARS = 28_000;

/**
 * 合并相邻短字幕行，减少重复 `[mm:ss]` 时间戳开销。
 * 规则：
 * - 常规视频按 12 秒窗口、每行不超过 90 字合并，保留该组第一条字幕的精确起始时间；
 * - 超长视频（合并后仍超 28,000 字）平滑放宽合并窗口，必要时按比例保留全片头尾，不粗暴截断结尾。
 */
export function compactTranscriptForOverview(
  segments,
  {
    windowSec = DEFAULT_MERGE_WINDOW_SEC,
    maxLineChars = DEFAULT_MERGE_MAX_CHARS,
    maxTotalChars = MAX_TRANSCRIPT_CHARS,
  } = {},
) {
  if (!Array.isArray(segments) || segments.length === 0) return "";

  const mergeWith = (win, lineMax) => {
    const groups = [];
    for (const seg of segments) {
      const content = String(seg?.content ?? "").replace(/\s+/g, " ").trim();
      if (!content) continue;
      const from = Math.max(0, Number(seg?.from) || 0);
      const last = groups[groups.length - 1];
      if (
        last &&
        from - last.from <= win &&
        last.text.length + 1 + content.length <= lineMax
      ) {
        last.text += ` ${content}`;
      } else {
        groups.push({ from, text: content });
      }
    }
    return groups;
  };

  let groups = mergeWith(windowSec, maxLineChars);
  let formatted = groups
    .map((g) => `[${secondsToTimestamp(g.from)}] ${g.text}`)
    .join("\n");

  if (formatted.length > maxTotalChars) {
    groups = mergeWith(
      Math.max(windowSec, LONG_VIDEO_MERGE_WINDOW_SEC),
      Math.max(maxLineChars, LONG_VIDEO_MERGE_MAX_CHARS),
    );
    formatted = groups
      .map((g) => `[${secondsToTimestamp(g.from)}] ${g.text}`)
      .join("\n");
  }

  if (formatted.length > maxTotalChars && groups.length > 2) {
    // 极端超长视频：等距抽样保留头尾覆盖全片，避免丢弃后半段章节
    const ratio = maxTotalChars / formatted.length;
    const targetCount = Math.max(2, Math.floor(groups.length * ratio));
    const sampled = [];
    for (let i = 0; i < targetCount; i += 1) {
      const idx = Math.min(
        groups.length - 1,
        Math.round((i * (groups.length - 1)) / (targetCount - 1)),
      );
      if (sampled.length === 0 || sampled[sampled.length - 1] !== groups[idx]) {
        sampled.push(groups[idx]);
      }
    }
    formatted = sampled
      .map((g) => `[${secondsToTimestamp(g.from)}] ${g.text}`)
      .join("\n");
  }

  return formatted;
}

/**
 * 计算有效章节数量。
 */
export function validChapterCount(parsed) {
  return Array.isArray(parsed?.chapters)
    ? parsed.chapters.filter(
        (chapter) =>
          String(chapter?.title ?? "").trim() &&
          parseTimeToSeconds(chapter?.time) !== null,
      ).length
    : 0;
}

/**
 * 按视频实际时长返回最低合理章节数：
 * - < 3 分钟：至少 2 段（避免短视频误触发二次重生成）；
 * - 3 ~ 8 分钟：至少 3 段；
 * - >= 8 分钟：至少 4 段。
 */
export function minChaptersForSegments(segments) {
  if (!Array.isArray(segments) || segments.length === 0) return 0;
  let maxTime = 0;
  for (const seg of segments) {
    const t = Number(seg?.to ?? seg?.from ?? 0);
    if (Number.isFinite(t) && t > maxTime) maxTime = t;
  }
  if (maxTime < 180) return 2;
  if (maxTime < 480) return 3;
  return 4;
}

/**
 * 把模型返回的 JSON 规范化为插件统一概览对象。
 */
export function normalizeOverviewData(parsed, segments = []) {
  const keyPoints = Array.isArray(parsed?.key_points)
    ? parsed.key_points
    : Array.isArray(parsed?.keyPoints)
      ? parsed.keyPoints
      : [];

  const keyQuotes = Array.isArray(parsed?.key_quotes)
    ? parsed.key_quotes
        .map((quote) => {
          const text = String(quote?.text ?? "").trim();
          if (!text) return null;
          const seconds = parseTimeToSeconds(quote?.time);
          return {
            text,
            time:
              seconds === null
                ? 0
                : segments.length
                  ? snapToNearestSegment(seconds, segments)
                  : seconds,
          };
        })
        .filter(Boolean)
    : [];

  const chapters = (Array.isArray(parsed?.chapters) ? parsed.chapters : [])
    .map((chapter) => {
      const seconds = parseTimeToSeconds(chapter?.time);
      if (seconds === null) return null;
      return {
        title: String(chapter?.title ?? "").trim(),
        time: segments.length ? snapToNearestSegment(seconds, segments) : seconds,
      };
    })
    .filter((chapter) => chapter && chapter.title)
    .sort((a, b) => a.time - b.time)
    .filter(
      (chapter, index, list) =>
        index === 0 || list[index - 1].time !== chapter.time,
    );

  return {
    summary: String(parsed?.summary ?? "").trim(),
    chapters,
    keyPoints: keyPoints.map((point) => String(point).trim()).filter(Boolean),
    keyQuotes,
  };
}

// ============================================================
// 流式 JSON 增量预览解析器（容错半截字符串与数组）
// ============================================================

function decodePartialJsonString(raw) {
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    if (i + 1 >= raw.length) break; // 末尾未完整转义先等待下一块
    const next = raw[i + 1];
    if (next === '"') { out += '"'; i += 1; }
    else if (next === "\\") { out += "\\"; i += 1; }
    else if (next === "/") { out += "/"; i += 1; }
    else if (next === "n") { out += "\n"; i += 1; }
    else if (next === "r") { out += "\r"; i += 1; }
    else if (next === "t") { out += "\t"; i += 1; }
    else if (next === "b") { out += "\b"; i += 1; }
    else if (next === "f") { out += "\f"; i += 1; }
    else if (next === "u") {
      const hex = raw.slice(i + 2, i + 6);
      if (/^[0-9a-fA-F]{4}$/.test(hex)) {
        out += String.fromCharCode(parseInt(hex, 16));
        i += 5;
      } else {
        break; // \uXXXX 尚未接收完整
      }
    } else {
      out += next;
      i += 1;
    }
  }
  return out;
}

function findFieldValueStart(text, fieldName) {
  const pattern = new RegExp(`"${fieldName}"\\s*:\\s*`);
  const match = pattern.exec(text);
  return match ? match.index + match[0].length : -1;
}

function extractPartialStringField(text, fieldName) {
  const start = findFieldValueStart(text, fieldName);
  if (start === -1 || text[start] !== '"') return "";
  let i = start + 1;
  while (i < text.length) {
    if (text[i] === "\\") {
      i += 2;
      continue;
    }
    if (text[i] === '"') {
      return decodePartialJsonString(text.slice(start + 1, i));
    }
    i += 1;
  }
  return decodePartialJsonString(text.slice(start + 1));
}

function extractCompleteArrayItems(text, fieldName, itemType) {
  const start = findFieldValueStart(text, fieldName);
  if (start === -1 || text[start] !== "[") return [];
  const items = [];
  let i = start + 1;
  const len = text.length;

  while (i < len) {
    while (i < len && /[\s,]/.test(text[i])) i += 1;
    if (i >= len || text[i] === "]") break;

    if (itemType === "string") {
      if (text[i] !== '"') break;
      const itemStart = i;
      i += 1;
      let closed = false;
      while (i < len) {
        if (text[i] === "\\") {
          i += 2;
          continue;
        }
        if (text[i] === '"') {
          i += 1;
          closed = true;
          break;
        }
        i += 1;
      }
      if (!closed) break;
      try {
        items.push(JSON.parse(text.slice(itemStart, i)));
      } catch {
        break;
      }
    } else if (itemType === "object") {
      if (text[i] !== "{") break;
      const itemStart = i;
      let depth = 0;
      let inStr = false;
      let closed = false;
      while (i < len) {
        const ch = text[i];
        if (inStr) {
          if (ch === "\\") {
            i += 2;
            continue;
          }
          if (ch === '"') inStr = false;
        } else {
          if (ch === '"') inStr = true;
          else if (ch === "{") depth += 1;
          else if (ch === "}") {
            depth -= 1;
            if (depth === 0) {
              i += 1;
              closed = true;
              break;
            }
          }
        }
        i += 1;
      }
      if (!closed) break;
      try {
        items.push(JSON.parse(text.slice(itemStart, i)));
      } catch {
        // 单个元素损坏跳过，继续尝试后续完整元素
      }
    }
  }
  return items;
}

/**
 * 从流式输出中的半截 JSON 文本提取可实时渲染的概览预览对象。
 * 没有任何有效字段时返回 null。
 */
export function extractStreamingOverviewPreview(partialText, segments = []) {
  const raw = String(partialText ?? "");
  const jsonStart = raw.indexOf("{");
  if (jsonStart === -1) return null;
  const slice = raw.slice(jsonStart);

  // 如果已经完整闭合为合法 JSON，直接完整解析
  try {
    const full = JSON.parse(slice.trim().replace(/\s*```$/, ""));
    if (full && typeof full === "object") {
      const normalized = normalizeOverviewData(full, segments);
      if (
        normalized.summary ||
        normalized.chapters.length ||
        normalized.keyPoints.length ||
        normalized.keyQuotes.length
      ) {
        return normalized;
      }
    }
  } catch {
    // 尚未闭合，走增量提取
  }

  const summary = extractPartialStringField(slice, "summary").trim();
  const rawChapters = extractCompleteArrayItems(slice, "chapters", "object");
  const rawPoints = extractCompleteArrayItems(slice, "key_points", "string");
  const rawQuotes = extractCompleteArrayItems(slice, "key_quotes", "object");

  const preview = normalizeOverviewData(
    {
      summary,
      chapters: rawChapters,
      key_points: rawPoints,
      key_quotes: rawQuotes,
    },
    segments,
  );

  if (
    !preview.summary &&
    preview.chapters.length === 0 &&
    preview.keyPoints.length === 0 &&
    preview.keyQuotes.length === 0
  ) {
    return null;
  }
  return preview;
}
