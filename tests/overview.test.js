import test from "node:test";
import assert from "node:assert/strict";
import {
  compactTranscriptForOverview,
  validChapterCount,
  minChaptersForSegments,
  normalizeOverviewData,
  extractStreamingOverviewPreview,
} from "../lib/overview.js";
import { splitTranslationBatches } from "../background.js";

const SAMPLE_SEGMENTS = [
  { from: 0, to: 4, content: "大家好今天聊聊计算摄影" },
  { from: 4, to: 8, content: "主要是16bit RAW超分技术" },
  { from: 9, to: 12, content: "先看实拍对比效果" },
  { from: 25, to: 30, content: "第二部分讲底层算法原理" },
  { from: 120, to: 125, content: "第三部分讲性能与功耗表现" },
  { from: 350, to: 358, content: "最后总结一下适用场景" },
];

test("compactTranscriptForOverview 合并相邻短句并保留首句时间戳", () => {
  const text = compactTranscriptForOverview(SAMPLE_SEGMENTS);
  const lines = text.split("\n");
  assert.equal(lines.length, 4);
  assert.equal(lines[0], "[00:00] 大家好今天聊聊计算摄影 主要是16bit RAW超分技术 先看实拍对比效果");
  assert.equal(lines[1], "[00:25] 第二部分讲底层算法原理");
  assert.equal(lines[3], "[05:50] 最后总结一下适用场景");
});

test("compactTranscriptForOverview 超长视频自动压缩并保留头尾全片覆盖", () => {
  const longSegments = Array.from({ length: 1200 }, (_, i) => ({
    from: i * 5,
    to: i * 5 + 4,
    content: `第${i}段字幕内容用于测试超长视频的压缩与头尾保留能力`,
  }));
  const text = compactTranscriptForOverview(longSegments, { maxTotalChars: 3000 });
  assert.ok(text.length <= 3200, `压缩后长度应受控，实际 ${text.length}`);
  assert.ok(text.startsWith("[00:00]"), "应保留开头字幕");
  assert.ok(text.includes("第1199段") || text.includes("第1198段") || text.includes("第1197段"), "应保留尾部字幕");
});

test("minChaptersForSegments 按视频时长动态决定章节门槛", () => {
  assert.equal(minChaptersForSegments([{ from: 0, to: 90, content: "短视频" }]), 2);
  assert.equal(minChaptersForSegments([{ from: 0, to: 360, content: "中视频" }]), 3);
  assert.equal(minChaptersForSegments([{ from: 0, to: 900, content: "长视频" }]), 4);
});

test("normalizeOverviewData 与 validChapterCount 正确排序去重并吸附时间", () => {
  const parsed = {
    summary: " 核心总结 ",
    chapters: [
      { title: "结尾", time: "05:51" },
      { title: "开篇", time: 1 },
      { title: "无效", time: "bad" },
      { title: "重复时间", time: 0 },
    ],
    key_points: [" 要点1 ", "", "要点2"],
    key_quotes: [{ text: "原话摘录", time: 26 }],
  };
  assert.equal(validChapterCount(parsed), 3);
  const norm = normalizeOverviewData(parsed, SAMPLE_SEGMENTS);
  assert.equal(norm.summary, "核心总结");
  assert.equal(norm.chapters.length, 2);
  assert.equal(norm.chapters[0].time, 0);
  assert.equal(norm.chapters[1].time, 350);
  assert.deepEqual(norm.keyPoints, ["要点1", "要点2"]);
  assert.deepEqual(norm.keyQuotes, [{ text: "原话摘录", time: 25 }]);
});

test("extractStreamingOverviewPreview 增量解析半截 JSON、转义字符和已闭合章节", () => {
  assert.equal(extractStreamingOverviewPreview("思考中..."), null);
  assert.equal(extractStreamingOverviewPreview('{"summary":"'), null);

  // 半截 summary 含转义引号和尾部悬空反斜杠
  const p1 = extractStreamingOverviewPreview('{"summary":"这是\\"超分\\"技术\\', SAMPLE_SEGMENTS);
  assert.equal(p1.summary, '这是"超分"技术');
  assert.equal(p1.chapters.length, 0);

  // 闭合第一个章节，第二个章节仍在流式输出中
  const p2 = extractStreamingOverviewPreview(
    '{"summary":"完整摘要","chapters":[{"title":"开场对比","time":1},{"title":"算法原',
    SAMPLE_SEGMENTS,
  );
  assert.equal(p2.summary, "完整摘要");
  assert.equal(p2.chapters.length, 1);
  assert.deepEqual(p2.chapters[0], { title: "开场对比", time: 0 });

  // 含要点与金句的半截流
  const p3 = extractStreamingOverviewPreview(
    '{"summary":"完整摘要","chapters":[{"title":"开场对比","time":"00:00"},{"title":"原理","time":"00:25"}],"key_points":["干货A","干货B","未完',
    SAMPLE_SEGMENTS,
  );
  assert.equal(p3.chapters.length, 2);
  assert.deepEqual(p3.keyPoints, ["干货A", "干货B"]);
});

test("splitTranslationBatches 按条数与字符上限动态分批", () => {
  const shortItems = Array.from({ length: 45 }, (_, i) => ({ id: String(i), content: "短字幕" }));
  const batches1 = splitTranslationBatches(shortItems, { maxItems: 20, maxChars: 1200 });
  assert.deepEqual(batches1.map((b) => b.length), [20, 20, 5]);

  const longItems = [
    { id: "0", content: "a".repeat(700) },
    { id: "1", content: "b".repeat(700) },
    { id: "2", content: "c".repeat(200) },
  ];
  const batches2 = splitTranslationBatches(longItems, { maxItems: 20, maxChars: 1200 });
  assert.deepEqual(batches2.map((b) => b.length), [1, 2]);
});
