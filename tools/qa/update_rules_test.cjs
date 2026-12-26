/* 规格 docs/更新推送规格_v1.2.md §7 验收用例的可执行版
 * 运行：node tools\qa\update_rules_test.cjs
 */
'use strict';
const path = require('path');
const R = require(path.join(__dirname, '..', 'update_rules.cjs'));

const SHA = (c) => String(c).repeat(64).slice(0, 64);
const A = (code, platform) => ({
  url: `https://github.com/xjin1070/chijian-quiz/releases/download/v${code}/chijian-${platform}.bin`,
  size: 600000 + code,
  sha256: SHA((code % 10)),
  packageType: platform === 'android' ? 'apk' : 'exe'
});

function v2Manifest(extraVersions) {
  const versions = [
    { versionCode: 1, versionName: '1.0.0', publishedAt: '2026-12-25', title: '首个版本', summary: '672 题题库与练习/考试/错题。', changes: ['672 题题库', '练习 / 考试 / 错题重练'], assets: { android: A(1, 'android') } },
    { versionCode: 2, versionName: '1.1.0', publishedAt: '2026-12-26', title: '应用内更新', summary: '内置检查更新、下载并拉起安装器。', changes: ['应用内检查与安装', '关于页「检查更新」'], assets: { android: A(2, 'android') } },
    { versionCode: 3, versionName: '1.1.1', publishedAt: '2026-12-27', title: '版本号统一', summary: '统一版本号并实测内更新推送。', changes: ['统一 versionCode=3', '「上一题」回看'], assets: { android: A(3, 'android') } },
    { versionCode: 4, versionName: '1.2.0', publishedAt: '2026-12-30', title: 'Windows 桌面端上线', summary: '新增 Windows 桌面端与跨版本更新说明。', changes: ['Windows 桌面端（WebView2）', '新版本首启展示跨版本更新说明', 'update.json versions 版本历史'], assets: { android: A(4, 'android'), windows: A(4, 'windows') } }
  ];
  if (extraVersions) extraVersions(versions);
  const androidLatest = versions.filter(v => v.released !== false && v.assets && v.assets.android).sort((a, b) => b.versionCode - a.versionCode)[0];
  return {
    schemaVersion: 2,
    updatedAt: '2026-12-30T12:00:00+08:00',
    versionCode: androidLatest.versionCode,
    versionName: androidLatest.versionName,
    apkUrl: androidLatest.assets.android.url,
    apkSize: androidLatest.assets.android.size,
    sha256: androidLatest.assets.android.sha256,
    notes: '发现新版本 v' + androidLatest.versionName + '：Windows 桌面端上线，新增跨版本更新说明。',
    publishedAt: '2026-12-30',
    versions
  };
}

const flatV111 = {
  versionCode: 3, versionName: '1.1.1',
  apkUrl: 'https://github.com/xjin1070/chijian-quiz/releases/download/v1.1.1-pre.1/chijian-quiz-android-v1.1.1-pre.1.apk',
  apkSize: 688191, sha256: SHA(3).replace(/3/g, 'a'),
  notes: '发现新版本 v1.1.1。', publishedAt: '2026-12-27'
};

let pass = 0, fail = 0;
function t(id, name, fn) {
  try {
    fn();
    pass++; console.log(`PASS  ${id} ${name}`);
  } catch (e) {
    fail++; console.log(`FAIL  ${id} ${name} — ${e.message}`);
  }
}
function eq(a, b, msg) {
  const sa = JSON.stringify(a), sb = JSON.stringify(b);
  if (sa !== sb) throw new Error((msg || 'eq') + ` expected ${sb} got ${sa}`);
}
function ok(v, msg) { if (!v) throw new Error(msg || 'expected truthy'); }
function has(s, sub, msg) { if (String(s).indexOf(sub) < 0) throw new Error((msg || '') + ` '${s}' 不含 '${sub}'`); }

const mf = R.normalizeManifest(v2Manifest());
const codesOf = (entries) => entries.map(e => e.versionCode);

t('T01', '解析 v1.2 清单：mode=v2，4 条按 versionCode 升序', () => {
  eq(mf.mode, 'v2'); eq(codesOf(mf.entries), [1, 2, 3, 4]);
});
t('T02', '平台最新版：android=4、windows=4', () => {
  eq(R.latestFor(mf, 'android').versionCode, 4);
  eq(R.latestFor(mf, 'windows').versionCode, 4);
});
t('T03', '全新安装（已装 4，无本地状态）：展示当前版本自身 1 条并写水位 4', () => {
  const d = R.decideWhatsNew(mf, 'android', 4, {});
  eq(d.show, true); eq(codesOf(d.entries), [4]); eq(d.fromCode, 3);
  eq(d.patchNow, { lastBootVersionCode: 4 });
  eq(d.patchAfterShow, { shownVersionCode: 4, pendingFromVersionCode: null });
});
t('T04', '二次启动（水位=4，上次运行=4）：不再展示', () => {
  const d = R.decideWhatsNew(mf, 'android', 4, { shownVersionCode: 4, lastBootVersionCode: 4 });
  eq(d.show, false); eq(d.patchAfterShow, null);
});
t('T05', '1.1.0→1.1.1 升级首启：只展示 v1.1.1', () => {
  const d = R.decideWhatsNew(mf, 'android', 3, { shownVersionCode: 2, lastBootVersionCode: 2 });
  eq(d.show, true); eq(codesOf(d.entries), [3]); eq(d.fromCode, 2);
});
t('T06', '跨多版本：1.0.0→1.2.0 累积展示 v1.1.0 / v1.1.1 / v1.2.0', () => {
  const d = R.decideWhatsNew(mf, 'android', 4, { shownVersionCode: 1, lastBootVersionCode: 1 });
  eq(d.show, true); eq(codesOf(d.entries), [2, 3, 4]); eq(d.fromCode, 1);
  const m = R.buildWhatsNewModel(d.entries, d.fromCode, d.toCode);
  eq(m.title, '已更新到 v1.2.0');
  has(m.subtitle, 'v1 → v4'); has(m.subtitle, '共 3 个版本');
  eq(m.sections.map(s => s.heading), ['v1.1.0 · 应用内更新', 'v1.1.1 · 版本号统一', 'v1.2.0 · Windows 桌面端上线']);
});
t('T07', '已展示到 1.1.1 后再升 1.2.0：只展示 v1.2.0', () => {
  const d = R.decideWhatsNew(mf, 'android', 4, { shownVersionCode: 3, lastBootVersionCode: 3 });
  eq(codesOf(d.entries), [4]);
});
t('T08', '首启无清单：不弹、不写水位、记录 pendingFrom', () => {
  const d = R.decideWhatsNew(null, 'android', 4, {});
  eq(d.show, false); eq(d.waitManifest, true);
  eq(d.patchNow, { lastBootVersionCode: 4, pendingFromVersionCode: 3 });
  eq(d.patchAfterShow, null);
});
t('T09', '上次无清单、本次有：用 pendingFrom 续展示 v1.2.0', () => {
  const d = R.decideWhatsNew(mf, 'android', 4, { shownVersionCode: 0, lastBootVersionCode: 4, pendingFromVersionCode: 3 });
  eq(d.show, true); eq(codesOf(d.entries), [4]); eq(d.fromCode, 3);
});
t('T10', '1.0.0→1.2.0 升级首启无清单：pendingFrom=1，下次启动补齐全区间', () => {
  const d1 = R.decideWhatsNew(null, 'android', 4, { shownVersionCode: 1, lastBootVersionCode: 1 });
  eq(d1.patchNow.pendingFromVersionCode, 1);
  const d2 = R.decideWhatsNew(mf, 'android', 4, { shownVersionCode: 1, lastBootVersionCode: 4, pendingFromVersionCode: 1 });
  eq(d2.show, true); eq(codesOf(d2.entries), [2, 3, 4]);
});
t('T11', '降级（线上最高 1.1.1 < 已装 1.2.0）：静默，手动检查给降级文案', () => {
  const old = R.normalizeManifest(flatV111);
  const d = R.decideUpdate(old, 'android', 4);
  eq(d.kind, 'downgrade'); eq(d.latest.versionCode, 3);
  const msg = R.manualMessage(d, 4, '1.2.0');
  has(msg, '已是最新'); has(msg, '低于已装版本');
});
t('T12', '版本相同：up-to-date，手动文案「已是最新版本 v1.2.0」', () => {
  const d = R.decideUpdate(mf, 'android', 4);
  eq(d.kind, 'up-to-date');
  eq(R.manualMessage(d, 4, '1.2.0'), '已是最新版本 v1.2.0');
});
t('T13', '有新版：has-update，提示模型字段齐全', () => {
  const d = R.decideUpdate(mf, 'android', 3);
  eq(d.kind, 'has-update'); eq(d.latest.versionCode, 4);
  const m = R.buildUpdatePromptModel(d.latest, 3, '1.1.1');
  eq(m.title, '发现新版本 v1.2.0');
  eq(m.versionLine, '当前版本 v1.1.1 → 新版本 v1.2.0');
  has(m.sizeLine, '安装包大小：0.57 MB');
  eq(m.positiveText, '立即更新'); eq(m.negativeText, '稍后');
});
t('T14', '旧格式清单（仅顶层字段）：mode=legacy，退化为单条并提示更新', () => {
  const leg = R.normalizeManifest(flatV111);
  eq(leg.mode, 'legacy'); eq(leg.entries.length, 1);
  const d = R.decideUpdate(leg, 'android', 2);
  eq(d.kind, 'has-update'); eq(d.latest.versionCode, 3);
  const w = R.decideWhatsNew(leg, 'android', 3, { shownVersionCode: 2, lastBootVersionCode: 2 });
  eq(w.show, true); eq(codesOf(w.entries), [3]);
  eq(w.entries[0].summary, flatV111.notes);
});
t('T15', '非法清单整份丢弃：坏 JSON / 缺 versionCode / versionCode=0 / 非数字', () => {
  eq(R.normalizeManifest('{oops'), null);
  eq(R.normalizeManifest({ versionName: '1.0.0' }), null);
  eq(R.normalizeManifest({ versionCode: 0 }), null);
  eq(R.normalizeManifest({ versionCode: -1 }), null);
  eq(R.normalizeManifest({ versionCode: 'abc' }), null);
  eq(R.normalizeManifest([1, 2, 3]), null);
});
t('T16', '草稿 released:false 与非法资产被跳过，不影响最新版判定', () => {
  const raw = v2Manifest(v => {
    v.push({ versionCode: 5, versionName: '1.2.1', released: false, changes: ['草稿'], assets: { android: A(5, 'android') } });
    v.push({ versionCode: 6, versionName: '1.2.2', changes: ['坏 sha'], assets: { android: { url: 'https://x/y.apk', size: 1, sha256: 'xyz' } } });
    v.push({ versionCode: 7, versionName: '1.2.3', changes: ['http 非 https'], assets: { android: { url: 'http://x/y.apk', size: 1, sha256: SHA(7) } } });
  });
  const m = R.normalizeManifest(raw);
  // 5=草稿、6=坏 sha、7=http 非 https：三条整体跳过（其对任何平台都无效）
  eq(R.latestFor(m, 'android').versionCode, 4);
  eq(codesOf(m.entries), [1, 2, 3, 4]);
  eq(R.decideUpdate(m, 'android', 3).kind, 'has-update');
});
t('T17', 'versionCode 重复：保留数组中靠前的一条', () => {
  const raw = v2Manifest(v => { v.push({ versionCode: 4, versionName: '9.9.9', changes: ['重复'], assets: { android: A(4, 'android') } }); });
  const m = R.normalizeManifest(raw);
  eq(m.entries.find(e => e.versionCode === 4).versionName, '1.2.0');
});
t('T18', '平台隔离：windows 区间不含仅安卓发布的版本', () => {
  const w = R.decideWhatsNew(mf, 'windows', 4, { shownVersionCode: 1, lastBootVersionCode: 1 });
  eq(w.show, true); eq(codesOf(w.entries), [4]);
  ok(w.entries.every(e => e.assets.windows), 'windows 条目必须带 windows 资产');
});
t('T19', 'Windows-only 新版本：windows 最新=5，android 仍=4，顶层兼容字段指向 4', () => {
  const raw = v2Manifest(v => {
    v.push({ versionCode: 5, versionName: '1.2.1', publishedAt: '2027-01-05', title: '桌面端修复', changes: ['修复桌面端窗口记忆'], assets: { windows: A(5, 'windows') } });
  });
  const m = R.normalizeManifest(raw);
  eq(R.latestFor(m, 'windows').versionCode, 5);
  eq(R.latestFor(m, 'android').versionCode, 4);
  eq(R.decideUpdate(m, 'windows', 4).kind, 'has-update');
  eq(R.decideUpdate(m, 'android', 4).kind, 'up-to-date');
  eq(R.verifyManifest(raw), []);
});
t('T20', '已装版本不在 versions 历史里（内部测试版 7）：区间为空→静默并推进水位到 7', () => {
  const d = R.decideWhatsNew(mf, 'android', 7, {});
  eq(d.show, false); eq(d.entries.length, 0);
  eq(d.patchAfterShow, { shownVersionCode: 7, pendingFromVersionCode: null });
});
t('T21', '回滚安装旧包（4→3）不弹说明、水位不降；再升回 4 也不重复弹', () => {
  const back = R.decideWhatsNew(mf, 'android', 3, { shownVersionCode: 4, lastBootVersionCode: 4 });
  eq(back.show, false); eq(back.patchAfterShow, null);
  const again = R.decideWhatsNew(mf, 'android', 4, { shownVersionCode: 4, lastBootVersionCode: 3 });
  eq(again.show, false);
});
t('T22', '无该平台资产：no-platform-asset + 手动文案', () => {
  const raw = v2Manifest();
  raw.versions = raw.versions.map(v => ({ ...v, assets: { android: v.assets.android } }));
  const m = R.normalizeManifest(raw);
  const d = R.decideUpdate(m, 'windows', 4);
  eq(d.kind, 'no-platform-asset');
  has(R.manualMessage(d, 4, '1.2.0'), '暂无可用更新包');
});
t('T23', '清单不可用：no-manifest + 手动文案「检查更新失败」', () => {
  const d = R.decideUpdate(null, 'android', 4);
  eq(d.kind, 'no-manifest');
  has(R.manualMessage(d, 4, '1.2.0'), '检查更新失败');
});
t('T24', '发布门禁 verifyManifest：合法清单 0 错；旧格式/顶层不一致/缺 changes 各报错', () => {
  eq(R.verifyManifest(v2Manifest()), []);
  has(R.verifyManifest(flatV111).join('|'), 'versions[]');
  const bad = v2Manifest();
  bad.versionCode = 3; bad.versionName = '1.1.1';
  has(R.verifyManifest(bad).join('|'), '必须等于 versions 中最新 android 版本');
  const noChanges = v2Manifest();
  noChanges.versions[3].changes = [];
  has(R.verifyManifest(noChanges).join('|'), '缺少 changes');
  const dup = v2Manifest(v => v.push({ versionCode: 3, versionName: '1.1.1', changes: ['x'], assets: { android: A(3, 'android') } }));
  has(R.verifyManifest(dup).join('|'), '重复');
});
t('T25', '水位单调：已展示 4 的旧状态不会被低版本清单回退', () => {
  const d = R.decideWhatsNew(mf, 'android', 2, { shownVersionCode: 4, lastBootVersionCode: 2 });
  eq(d.show, false);
  eq(d.patchAfterShow, null);
});
t('T26', '端到端状态机：全新装 4 → 升级 4→(清单 6/7 双端) 只弹新版本', () => {
  const raw = v2Manifest(v => {
    v.push({ versionCode: 5, versionName: '1.2.1', released: true, changes: ['a'], assets: { android: A(5, 'android'), windows: A(5, 'windows') } });
    v.push({ versionCode: 6, versionName: '1.3.0', title: '题库更新', changes: ['补 30 题', '解析修订'], assets: { android: A(6, 'android'), windows: A(6, 'windows') } });
  });
  const m = R.normalizeManifest(raw);
  const s1 = R.decideWhatsNew(m, 'android', 4, {});
  eq(codesOf(s1.entries), [4]);
  const st = Object.assign({}, s1.patchNow, s1.patchAfterShow);
  const s2 = R.decideWhatsNew(m, 'android', 4, st);
  eq(s2.show, false);
  const s3 = R.decideWhatsNew(m, 'android', 6, st);   // 升级后首启：prevBoot=4
  eq(s3.show, true); eq(codesOf(s3.entries), [5, 6]);
  const st2 = Object.assign({}, st, s3.patchNow, s3.patchAfterShow);
  const s4 = R.decideWhatsNew(m, 'android', 6, st2);
  eq(s4.show, false);
  eq(R.decideUpdate(m, 'android', 6).kind, 'up-to-date');
});

console.log(`\n==== UPDATE RULES TEST: ${pass} PASS / ${fail} FAIL ====`);
process.exit(fail ? 1 : 0);
