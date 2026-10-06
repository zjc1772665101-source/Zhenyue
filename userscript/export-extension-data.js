/** 在原扩展侧栏的开发者工具 Console 中手动执行，用于迁移；默认不导出密钥。 */
(async () => {
  const includeApiKeys = false;
  if (typeof chrome === "undefined" || !chrome.runtime?.id || !chrome.storage?.local) {
    throw new Error("请在原 Bili Digest 扩展侧栏的开发者工具中运行，不能在 B站网页控制台运行");
  }
  const allowed = /^(?:settings|theme|videoHistory|contentDisplayConfig|(?:notes|transcript|asr_transcript|active_track|translation|digest|chat):.+)$/;
  const stripSecrets = value => {
    if (Array.isArray(value)) return value.map(stripSecrets);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value)
      .filter(([key]) => !/api.?key|token|cookie|sessdata|authorization|password/i.test(key))
      .map(([key, nested]) => [key, stripSecrets(nested)]));
    return value;
  };
  const values = await chrome.storage.local.get(null);
  const data = Object.fromEntries(Object.entries(values).filter(([key]) => allowed.test(key)));
  const payload = JSON.stringify({ format: "bili-digest-userscript-data", version: 1,
    exportedAt: new Date().toISOString(), includesApiKeys: includeApiKeys,
    data: includeApiKeys ? data : stripSecrets(data) }, null, 2);
  if (typeof document !== "undefined") {
    const url = URL.createObjectURL(new Blob([payload], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "bili-digest-extension-data.json";
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    console.info("已导出扩展数据，原数据保持不变；请在油猴版设置中选择“恢复全部数据”。");
  } else if (typeof copy === "function") {
    copy(payload);
    console.info("已将备份 JSON 复制到剪贴板，请保存为 .json 文件后在油猴版恢复。");
  } else {
    throw new Error("当前控制台不能下载或复制备份，请改用扩展侧栏的开发者工具");
  }
})();
