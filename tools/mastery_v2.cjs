/* 齿间刷题 · 掌握度模型 v2 原型（纯 JS / CommonJS / 零依赖）
 * 设计稿：docs/掌握度模型_v2设计.md
 *
 * 导出：
 *   v1Mastery(attempts, totalInKp)        现有 v1 公式（与 刷题软件/core.js kpMastery 一致）
 *   createKpState()                       { theta, S, p, lastTs, nEff }
 *   updateKpState(state, attempt, question)  按设计稿第 3 节更新一个知识点状态（原地修改并返回）
 *   summarize(state, now)                 { mastery, level, nEff, retentionNow, retention7, nextReviewAt, due, pMastery }
 *   predictedCorrect(state, question, ts) 预测「下一道新题」答对概率：σ(θ−b)·R + (1−R)·g
 *   questionParams(question)              { difficulty, b, g, s }
 *   replay(attempts, getQuestion)         重放一串作答，返回最终 state
 *   sigma, levelOf, DAY_MS
 *
 * attempt 约定（在 刷题软件 现有 {qid, ts, correct, ms, mode} 基础上补齐）：
 *   { qid, ts, correct, ms, mode, first, conf, changed, viewedHint }
 *   first: 该题是否首次作答（缺省按 true 处理）；conf: 'sure' | 'unsure' | undefined；
 *   changed: 是否改过选项；mode: 'practice' | 'exam' | 'assess'
 * question 约定：{ type, options, difficulty }，type ∈ single | judge | multiple | fill。
 *
 * 模拟校准结论（详见 docs/掌握度模型_v2_模拟结果.md）：
 *   1) mastery 取 100·σ(θ)：θ 是能力估计，与「真实掌握」σ(θ*) 同构。
 *      直接 100·p（BKT）与 σ(θ*) 的 RMSE 0.38，比 v1 还差（p 被遗忘项拉回 0.10、
 *      答对一次就跳到 0.6+），故 p 仅作 pMastery 输出。
 *   2) 重复题（first===false）不再推动 θ 与 p（「只认不同题」），只更新稳定度 S：
 *      否则同一题刷 30 次全对会把 mastery 推到 77–100（对抗用例 ②）。
 *   3) θ 学习率 K 由 0.35 微调为 0.55（纯蒙题者 20 知识点均值 41.0 → 37.4）。
 */
'use strict';

var DAY_MS = 86400000;

function sigma(x) { return 1 / (1 + Math.exp(-x)); }
function clamp(x, lo, hi) { return x < lo ? lo : (x > hi ? hi : x); }

function levelOf(mastery) {
  if (mastery === null || mastery === undefined || isNaN(mastery)) return 'unmeasured';
  if (mastery < 40) return 'weak';
  if (mastery < 60) return 'fair';
  if (mastery < 80) return 'good';
  return 'mastered';
}

/* ---------- v1（现有公式，逐字对齐 刷题软件/core.js kpMastery） ---------- */

function sortByTs(list) {
  var arr = (Array.isArray(list) ? list : []).filter(Boolean);
  var allTs = arr.every(function (a) { return typeof a.ts === 'number'; });
  if (!allTs) return arr;
  return arr.slice().sort(function (a, b) { return a.ts - b.ts; });
}

function v1Mastery(attempts, totalInKp) {
  var list = sortByTs(attempts);
  var n = list.length;
  if (n === 0) {
    return { n: 0, mastery: null, level: 'unmeasured', accuracy: 0, recentAccuracy: 0, streak: 0, coverage: 0 };
  }
  var correct = 0, i;
  for (i = 0; i < n; i++) {
    if (list[i] && list[i].correct === true) correct++;
  }
  var accuracy = correct / n;

  var k = Math.min(10, n);
  var win = list.slice(n - k);
  var wsum = 0, wtotal = 0;
  for (i = 0; i < k; i++) {
    var w = i + 1;
    wsum += w * (win[i] && win[i].correct === true ? 1 : 0);
    wtotal += w;
  }
  var recentAccuracy = wsum / wtotal;

  var streak = 0;
  for (i = n - 1; i >= 0; i--) {
    if (list[i] && list[i].correct === true) streak++;
    else break;
  }

  var seen = {}, distinctCorrect = 0;
  for (i = 0; i < n; i++) {
    var a = list[i];
    if (a && a.correct === true) {
      var key = String(a.qid);
      if (!seen[key]) { seen[key] = 1; distinctCorrect++; }
    }
  }
  var coverage = totalInKp > 0 ? Math.min(1, distinctCorrect / totalInKp) : 0;

  var raw = 100 * (0.45 * recentAccuracy + 0.30 * accuracy + 0.15 * coverage + 0.10 * Math.min(1, streak / 3));
  var mastery = Math.round(raw);
  return {
    n: n,
    mastery: mastery,
    level: levelOf(mastery),
    accuracy: accuracy,
    recentAccuracy: recentAccuracy,
    streak: streak,
    coverage: coverage
  };
}

/* ---------- 题目参数 ---------- */

function questionParams(question) {
  var q = question || {};
  var d = typeof q.difficulty === 'number' && isFinite(q.difficulty) ? q.difficulty : 2;
  d = clamp(d, 1, 3);
  var b = (d - 2) * 0.5;
  var type = q.type || 'single';
  var nOpt = Array.isArray(q.options) ? q.options.length : 0;
  var g;
  if (type === 'single') g = nOpt > 0 ? 1 / nOpt : 0.25;
  else if (type === 'judge') g = 0.5;
  else if (type === 'multiple') g = nOpt > 1 ? 1 / Math.pow(2, nOpt - 1) : 0.125;
  else if (type === 'fill') g = 0.02;
  else g = 0.25;
  var s = 0.10 + 0.05 * (d - 1);
  return { difficulty: d, b: b, g: g, s: s, type: type };
}

/* ---------- 状态 ---------- */

function createKpState() {
  return { theta: 0, S: 2, p: 0.10, lastTs: null, nEff: 0 };
}

function evidenceWeight(attempt) {
  var a = attempt || {};
  var r = a.correct === true;
  var w = (a.first === false) ? 0.3 : 1.0;
  if (a.mode === 'exam') w *= 1.2;
  if (r && typeof a.ms === 'number' && a.ms < 2000) w *= 0.5;
  if (a.conf === 'unsure') w *= 0.7;
  if (a.conf === 'sure' && !r) w *= 1.2;
  if (a.changed === true && r) w *= 0.8;
  return clamp(w, 0.1, 1.5);
}

function updateKpState(state, attempt, question) {
  var st = state || createKpState();
  var a = attempt || {};
  var qp = questionParams(question);
  var r = a.correct === true ? 1 : 0;
  var ts = typeof a.ts === 'number' ? a.ts : (typeof st.lastTs === 'number' ? st.lastTs : 0);
  var w = evidenceWeight(a);
  var isFirst = a.first !== false; // 重复题只认不同题：不再推动 θ 与 p

  // 1) 遗忘：p ← 0.10 + (p − 0.10)·R
  var R;
  if (st.lastTs === null || st.lastTs === undefined) {
    R = 0.5; // 首次作答
  } else {
    var dt = Math.max(0, (ts - st.lastTs) / DAY_MS);
    R = Math.exp(-dt / st.S);
  }
  st.p = 0.10 + (st.p - 0.10) * R;

  if (isFirst) {
    // 2) 能力：Elo/IRT 更新 θ（K 由 0.35 微调为 0.55，见结果文档）
    var prob = sigma(st.theta - qp.b);
    st.theta = st.theta + 0.55 * w * (r - prob);

    // 3) 掌握概率：BKT 后验 + 学习转移
    var p = st.p, s = qp.s, g = qp.g;
    var pPost;
    if (r === 1) pPost = (p * (1 - s)) / (p * (1 - s) + (1 - p) * g);
    else pPost = (p * s) / (p * s + (1 - p) * (1 - g));
    st.p = p + (pPost - p) * Math.min(1, w);
    st.p = st.p + (1 - st.p) * 0.08 * w;
  }

  // 4) 稳定度 S（重复作答也更新：成功回忆会加固记忆）
  if (r === 1) st.S = st.S * (1 + 0.5 * (1 - R));
  else st.S = Math.max(1, 0.5 * st.S);

  st.nEff = st.nEff + w;
  st.lastTs = ts;
  return st;
}

function replay(attempts, getQuestion) {
  var st = createKpState();
  var list = sortByTs(attempts);
  for (var i = 0; i < list.length; i++) {
    var a = list[i];
    var q = typeof getQuestion === 'function' ? getQuestion(a) : (getQuestion && getQuestion[a.qid]) || {};
    updateKpState(st, a, q);
  }
  return st;
}

function retentionAt(state, ts) {
  if (!state || state.lastTs === null || state.lastTs === undefined) return null;
  var dt = Math.max(0, (ts - state.lastTs) / DAY_MS);
  return Math.exp(-dt / state.S);
}

/* 预测「下一道新题」答对概率：σ(θ−b)·R + (1−R)·g（与模拟生成过程同构） */
function predictedCorrect(state, question, ts) {
  var qp = questionParams(question);
  var t = typeof ts === 'number' ? ts : (state.lastTs === null || state.lastTs === undefined ? 0 : state.lastTs);
  var R = retentionAt(state, t);
  if (R === null) R = 0.5; // 无历史：沿用首次 R=0.5 的约定
  return sigma(state.theta - qp.b) * R + (1 - R) * qp.g;
}

function summarize(state, now) {
  var st = state || createKpState();
  var t = typeof now === 'number' ? now : Date.now();
  // 无任何作答证据：未测，不给数值（与设计稿边界条件一致）
  if (!st.nEff || st.nEff <= 0) {
    return {
      mastery: null,
      level: 'unmeasured',
      nEff: 0,
      retentionNow: null,
      retention7: null,
      nextReviewAt: null,
      due: false,
      pMastery: null
    };
  }
  // mastery 取能力估计 100·σ(θ)（与真实掌握 σ(θ*) 同构）；BKT 的 p 单独作 pMastery 输出
  var mastery = Math.round(100 * sigma(st.theta));
  var nEff = st.nEff;
  var level = nEff < 2 ? 'insufficient' : levelOf(mastery);
  var rNow = retentionAt(st, t);
  var retentionNow = rNow === null ? null : rNow;
  var retention7 = Math.exp(-7 / st.S);
  var nextReviewAt = null;
  if (st.lastTs !== null && st.lastTs !== undefined) {
    var dueAt = st.lastTs + st.S * Math.log(1 / 0.8) * DAY_MS;
    nextReviewAt = Math.max(t, dueAt);
  }
  var due = retentionNow !== null && retentionNow < 0.8;
  return {
    mastery: mastery,
    level: level,
    nEff: nEff,
    retentionNow: retentionNow,
    retention7: retention7,
    nextReviewAt: nextReviewAt,
    due: due,
    pMastery: Math.round(100 * st.p)
  };
}

module.exports = {
  DAY_MS: DAY_MS,
  sigma: sigma,
  clamp: clamp,
  levelOf: levelOf,
  v1Mastery: v1Mastery,
  createKpState: createKpState,
  evidenceWeight: evidenceWeight,
  questionParams: questionParams,
  updateKpState: updateKpState,
  replay: replay,
  retentionAt: retentionAt,
  predictedCorrect: predictedCorrect,
  summarize: summarize
};
