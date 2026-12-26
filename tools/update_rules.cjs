/* 齿间刷题 · 更新判定规则参考实现（对应 docs/更新推送规格_v1.2.md）
 *
 * 纯函数、零依赖，Node 与浏览器均可加载：
 *   Node:    const R = require('./update_rules.cjs');
 *   浏览器:   <script src="update_rules.cjs"></script> → window.UpdateRules
 *
 * 安卓端（Java）与 Windows 端按本文件逐函数移植；tools/qa/update_rules_test.cjs
 * 的 26 条用例即规格 §7 验收清单的可执行版本。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.UpdateRules = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var PLATFORMS = ['android', 'windows'];
  var SHA256_RE = /^[0-9a-f]{64}$/i;

  function isInt(n) { return typeof n === 'number' && isFinite(n) && Math.floor(n) === n; }
  function toCode(v) {
    var n = (typeof v === 'string' && v.trim() !== '') ? Number(v) : v;
    return isInt(n) && n > 0 ? n : null;
  }
  function str(v) { return typeof v === 'string' ? v.trim() : ''; }

  /* ---------- 清单规范化 ---------- */

  function normalizeAsset(a) {
    if (!a || typeof a !== 'object') return null;
    var url = str(a.url);
    var sha = str(a.sha256).toLowerCase();
    if (url.indexOf('https://') !== 0) return null;
    if (!SHA256_RE.test(sha)) return null;
    var size = Number(a.size);
    return {
      url: url,
      sha256: sha,
      size: isFinite(size) && size > 0 ? Math.floor(size) : 0,
      packageType: str(a.packageType)
    };
  }

  /** 单条版本条目 → 规范条目；非法或 draft(released:false) 返回 null。 */
  function normalizeEntry(it) {
    if (!it || typeof it !== 'object' || Array.isArray(it)) return null;
    var code = toCode(it.versionCode);
    if (code === null) return null;
    if (it.released === false) return null;
    var assets = {};
    if (it.assets && typeof it.assets === 'object') {
      for (var i = 0; i < PLATFORMS.length; i++) {
        var p = PLATFORMS[i];
        assets[p] = normalizeAsset(it.assets[p]) || null;
      }
    }
    var changes = [];
    if (Array.isArray(it.changes)) {
      for (var j = 0; j < it.changes.length; j++) {
        var s = str(it.changes[j]);
        if (s) changes.push(s);
      }
    }
    var anyAsset = false;
    for (var k = 0; k < PLATFORMS.length; k++) { if (assets[PLATFORMS[k]]) { anyAsset = true; break; } }
    if (!anyAsset) return null; // 所有平台资产都非法/缺失 → 该条对任何平台无效，整条跳过
    var summary = str(it.summary);
    if (!summary && changes.length) summary = changes[0];
    return {
      versionCode: code,
      versionName: str(it.versionName),
      publishedAt: str(it.publishedAt),
      title: str(it.title),
      summary: summary,
      changes: changes,
      assets: assets
    };
  }

  /**
   * 解析并规范化 update.json。
   * 输入：JSON 字符串或对象。返回 null 表示整份不可用（调用方换备源 / 用缓存）。
   * 返回：{ mode:'v2'|'legacy', top:{...}, entries:[按 versionCode 升序] }
   *   - versions 缺失/为空数组/非数组 → 退化为 legacy：用顶层字段合成唯一一条（仅 android）。
   *   - 同 versionCode 重复 → 保留数组中靠前的一条。
   */
  function normalizeManifest(input) {
    var raw = input;
    if (typeof raw === 'string') {
      try { raw = JSON.parse(raw.replace(/^\uFEFF/, '')); } catch (e) { return null; }
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    var topCode = toCode(raw.versionCode);
    if (topCode === null) return null;

    var top = {
      versionCode: topCode,
      versionName: str(raw.versionName),
      notes: str(raw.notes),
      publishedAt: str(raw.publishedAt),
      android: normalizeAsset({ url: raw.apkUrl, sha256: raw.sha256, size: raw.apkSize, packageType: 'apk' })
    };

    var entries = [];
    var seen = {};
    var mode = 'legacy';
    if (Array.isArray(raw.versions)) {
      mode = 'v2';
      for (var i = 0; i < raw.versions.length; i++) {
        var e = normalizeEntry(raw.versions[i]);
        if (!e || seen[e.versionCode]) continue;
        seen[e.versionCode] = true;
        entries.push(e);
      }
    }
    if (entries.length === 0) {
      // 旧格式（仅顶层字段）或 versions 全无效 → 合成单条，退化为“仅提示最新版”
      mode = 'legacy';
      var synthChanges = top.notes ? [top.notes] : [];
      entries = [{
        versionCode: top.versionCode,
        versionName: top.versionName,
        publishedAt: top.publishedAt,
        title: '',
        summary: top.notes,
        changes: synthChanges,
        assets: { android: top.android, windows: null }
      }];
    }
    entries.sort(function (a, b) { return a.versionCode - b.versionCode; });
    return { mode: mode, top: top, entries: entries };
  }

  /* ---------- 查询 ---------- */

  /** 该平台的最新可用版本（有效 = 有该平台合法资产）；无则 null。 */
  function latestFor(mf, platform) {
    if (!mf) return null;
    var best = null;
    for (var i = 0; i < mf.entries.length; i++) {
      var e = mf.entries[i];
      if (!e.assets[platform]) continue;
      if (!best || e.versionCode > best.versionCode) best = e;
    }
    return best;
  }

  /** 区间 (fromExclusive, toInclusive] 内该平台的有效条目，升序。 */
  function rangeEntries(mf, platform, fromExclusive, toInclusive) {
    if (!mf) return [];
    var out = [];
    for (var i = 0; i < mf.entries.length; i++) {
      var e = mf.entries[i];
      if (!e.assets[platform]) continue;
      if (e.versionCode > fromExclusive && e.versionCode <= toInclusive) out.push(e);
    }
    return out;
  }

  /* ---------- 启动更新说明（跨版本累积，只展示一次） ---------- */

  var DEFAULT_STATE = { shownVersionCode: 0, lastBootVersionCode: null, pendingFromVersionCode: null };

  /**
   * 判定“新版本首启更新说明”。
   * mf: normalizeManifest 的结果，可为 null（清单不可用）。
   * installed: 当前已装版本 versionCode。
   * state: { shownVersionCode, lastBootVersionCode, pendingFromVersionCode }（缺失按空处理）。
   * 返回：{ show, entries, fromCode, toCode, waitManifest, patchNow, patchAfterShow }
   *   patchNow 立即持久化（lastBootVersionCode / 待展示区间）；
   *   patchAfterShow 仅在弹窗真正展示后持久化（shownVersionCode 水位、清 pending）。
   */
  function decideWhatsNew(mf, platform, installed, state) {
    var st = state || {};
    installed = toCode(installed);
    if (installed === null) throw new Error('installed versionCode invalid');
    var shown = toCode(st.shownVersionCode) || 0;
    var prevBoot = toCode(st.lastBootVersionCode);
    var pendingFrom = toCode(st.pendingFromVersionCode);

    var from;
    if (prevBoot !== null && installed > prevBoot) from = prevBoot;      // 升级后首启
    else if (pendingFrom !== null) from = pendingFrom;                    // 上次没弹成，续上
    else if (prevBoot === null) from = installed - 1;                     // 全新安装 / 首次引入本机制
    else from = installed - 1;                                            // 同版本再启动：仅补弹自身

    var patchNow = { lastBootVersionCode: installed };

    if (!(installed > shown && installed > from)) {
      return { show: false, entries: [], fromCode: from, toCode: installed, waitManifest: false, patchNow: patchNow, patchAfterShow: null };
    }
    if (!mf) {
      patchNow.pendingFromVersionCode = pendingFrom === null ? from : Math.min(pendingFrom, from);
      return { show: false, entries: [], fromCode: from, toCode: installed, waitManifest: true, patchNow: patchNow, patchAfterShow: null };
    }
    var entries = rangeEntries(mf, platform, from, installed);
    var after = { shownVersionCode: Math.max(shown, installed), pendingFromVersionCode: null };
    if (entries.length === 0) {
      // 清单可用但区间为空（已装版本不在历史里 / 版本未发布说明）：静默并推进水位，不重复尝试
      return { show: false, entries: [], fromCode: from, toCode: installed, waitManifest: false, patchNow: patchNow, patchAfterShow: after };
    }
    return { show: true, entries: entries, fromCode: from, toCode: installed, waitManifest: false, patchNow: patchNow, patchAfterShow: after };
  }

  /* ---------- 检查更新（已装版本 vs 平台最新版） ---------- */

  /**
   * 返回：{ kind:'no-manifest'|'no-platform-asset'|'has-update'|'up-to-date'|'downgrade', latest }
   */
  function decideUpdate(mf, platform, installed) {
    if (!mf) return { kind: 'no-manifest', latest: null };
    var latest = latestFor(mf, platform);
    if (!latest) return { kind: 'no-platform-asset', latest: null };
    if (latest.versionCode > installed) return { kind: 'has-update', latest: latest };
    if (latest.versionCode === installed) return { kind: 'up-to-date', latest: latest };
    return { kind: 'downgrade', latest: latest };
  }

  /** 手动「检查更新」的提示文案（启动静默路径只在 has-update 时弹窗）。 */
  function manualMessage(decision, installed, installedName) {
    var cur = installedName ? ('v' + installedName) : ('v' + installed);
    switch (decision.kind) {
      case 'has-update':
        return '发现新版本 v' + (decision.latest.versionName || decision.latest.versionCode);
      case 'up-to-date':
        return '已是最新版本 ' + cur;
      case 'downgrade':
        return '当前版本 ' + cur + ' 已是最新（线上版本 v' + (decision.latest.versionName || decision.latest.versionCode) +
          ' 低于已装版本，可能为测试版本）';
      case 'no-platform-asset':
        return '检查更新失败：该平台暂无可用更新包';
      default:
        return '检查更新失败：无法获取更新信息';
    }
  }

  /* ---------- 界面文案模型 ---------- */

  /** 跨版本更新说明弹窗的内容模型。 */
  function buildWhatsNewModel(entries, fromCode, toCode) {
    var sections = [];
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      var items = e.changes.length ? e.changes.slice() : (e.summary ? [e.summary] : []);
      sections.push({
        versionCode: e.versionCode,
        heading: 'v' + (e.versionName || e.versionCode) + (e.title ? ' · ' + e.title : ''),
        date: e.publishedAt,
        items: items
      });
    }
    var title = sections.length ? ('已更新到 v' + (entries[entries.length - 1].versionName || toCode)) : '更新说明';
    var range = 'v' + fromCode + ' → v' + toCode;
    return {
      title: title,
      subtitle: '以下为 ' + range + ' 之间的全部更新（共 ' + entries.length + ' 个版本）',
      rangeText: range,
      sections: sections,
      confirmText: '知道了'
    };
  }

  /** 「发现新版本」提示弹窗的内容模型。 */
  function buildUpdatePromptModel(latest, installed, installedName) {
    var name = latest.versionName || String(latest.versionCode);
    var asset = latest.assets && (latest.assets.android || latest.assets.windows);
    return {
      title: '发现新版本 v' + name,
      summary: latest.summary || '',
      changes: latest.changes ? latest.changes.slice(0, 6) : [],
      versionLine: '当前版本 v' + (installedName || installed) + ' → 新版本 v' + name,
      sizeLine: asset && asset.size > 0 ? ('安装包大小：' + (asset.size / 1048576).toFixed(2) + ' MB') : '',
      keepDataLine: '数据不受影响，覆盖安装后学习记录保留。',
      positiveText: '立即更新',
      negativeText: '稍后'
    };
  }

  /* ---------- 清单门禁（供 version_check.py 调用/对照） ---------- */

  /** 发布前校验清单，返回错误列表（空数组 = 通过）。 */
  function verifyManifest(input) {
    var errs = [];
    var mf = normalizeManifest(input);
    if (!mf) return ['update.json 无法解析或缺少正整数 versionCode'];
    if (mf.mode === 'legacy') {
      errs.push('update.json 缺少 versions[]（v1.2 要求提供版本历史）');
      return errs;
    }
    var raw = typeof input === 'string' ? JSON.parse(input) : input;
    var codes = {};
    var list = Array.isArray(raw.versions) ? raw.versions : [];
    if (list.length === 0) errs.push('versions[] 为空');
    var prev = 0;
    for (var i = 0; i < list.length; i++) {
      var it = list[i], n = i + 1;
      var c = toCode(it && it.versionCode);
      if (c === null) { errs.push('versions[' + i + '] versionCode 非正整数'); continue; }
      if (codes[c]) errs.push('versions[' + i + '] versionCode ' + c + ' 重复');
      codes[c] = true;
      if (c <= prev) errs.push('versions[' + i + '] 未按 versionCode 升序（' + c + ' <= ' + prev + '）');
      prev = c;
      if (!str(it.versionName)) errs.push('versions[' + i + '] 缺少 versionName');
      if (it.released === false) continue; // 草稿条目可无说明/资产
      if (!Array.isArray(it.changes) || it.changes.length === 0) errs.push('versions[' + i + '] (v' + c + ') 缺少 changes');
      var assets = it.assets || {};
      var any = false;
      for (var k = 0; k < PLATFORMS.length; k++) {
        var p = PLATFORMS[k];
        if (!assets[p]) continue;
        any = true;
        var a = normalizeAsset(assets[p]);
        if (!a) errs.push('versions[' + i + '].assets.' + p + ' 非法（url 需 https://、sha256 需 64 位十六进制）');
      }
      if (!any && it.released !== false) errs.push('versions[' + i + '] (v' + c + ') 无任何平台资产');
    }
    var latestAndroid = latestFor(mf, 'android');
    if (!latestAndroid) {
      errs.push('没有含合法 android 资产的已发布版本');
    } else {
      if (topCodeOf(raw) !== latestAndroid.versionCode) {
        errs.push('顶层 versionCode(' + raw.versionCode + ') 必须等于 versions 中最新 android 版本(' + latestAndroid.versionCode + ')');
      }
      if (str(raw.versionName) !== latestAndroid.versionName) {
        errs.push('顶层 versionName(' + raw.versionName + ') 必须等于最新 android 版本(' + latestAndroid.versionName + ')');
      }
      var topAsset = normalizeAsset({ url: raw.apkUrl, sha256: raw.sha256, size: raw.apkSize, packageType: 'apk' });
      var la = latestAndroid.assets.android;
      if (!topAsset) errs.push('顶层 apkUrl/sha256 非法');
      else if (topAsset.sha256 !== la.sha256 || topAsset.url !== la.url || (topAsset.size && topAsset.size !== la.size)) {
        errs.push('顶层 apkUrl/apkSize/sha256 与最新 android 版本的 assets.android 不一致');
      }
      if (!str(raw.notes)) errs.push('顶层 notes 为空（1.1.x 旧客户端只读顶层字段）');
    }
    return errs;
  }
  function topCodeOf(raw) { return toCode(raw.versionCode); }

  return {
    PLATFORMS: PLATFORMS,
    DEFAULT_STATE: DEFAULT_STATE,
    normalizeManifest: normalizeManifest,
    latestFor: latestFor,
    rangeEntries: rangeEntries,
    decideWhatsNew: decideWhatsNew,
    decideUpdate: decideUpdate,
    manualMessage: manualMessage,
    buildWhatsNewModel: buildWhatsNewModel,
    buildUpdatePromptModel: buildUpdatePromptModel,
    verifyManifest: verifyManifest
  };
});
