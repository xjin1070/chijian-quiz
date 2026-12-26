/* 掌握度模型 v2 模拟验证（固定 seed、零依赖）
 * 运行：node tools/mastery_sim.cjs
 * 设计稿：docs/掌握度模型_v2设计.md 第 4 节
 *
 * 生成过程（与设计稿一致）：
 *   θ* ~ N(0, 1.2) 截断 [-2.5, 2.5]；S* ~ 对数正态（中位 3 天，σ=0.5）
 *   每学生 20 个知识点，每知识点 10 道题（difficulty 1/2/3 混合，b=(d−2)*0.5）
 *   30 天：每天每学生随机 3 个知识点、各答 1–2 题（可能重复已答题）
 *   答对概率 = σ(θ*−b)·R* + (1−R*)·g，R*=exp(−Δt/S*)（该知识点首次 R*=0.6）
 *   ms ~ 对数正态（中位 6000ms，答对 ×0.75、答错 ×1.15）；mode：80% practice / 20% exam
 *   conf 与对错弱相关（答对 70% sure，答错 40% sure）；changed 12%
 *
 * 评估：
 *   - mastery 对照「真实掌握」= σ(θ*)：RMSE、Spearman（v1 vs v2）
 *   - 留出预测（第 22–30 天里 first===true 的新题，用此前状态预测，无泄漏）：
 *     AUC / Brier / ECE（10 等宽分箱）
 *   - 4 个对抗用例（各 1 个虚拟学生，单独统计）
 */
'use strict';

const M = require('./mastery_v2.cjs');
const DAY_MS = M.DAY_MS;
const SEED = 20261226;

/* ---------------- PRNG ---------------- */
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function randn(rng) {
  let u = 0, v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
function truncNorm(rng, mu, sd, lo, hi) {
  for (let i = 0; i < 200; i++) {
    const x = mu + sd * randn(rng);
    if (x >= lo && x <= hi) return x;
  }
  return Math.max(lo, Math.min(hi, mu));
}
function shuffledIndices(rng, n) {
  const a = [];
  for (let i = 0; i < n; i++) a.push(i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

/* ---------------- 模拟配置 ---------------- */
const CFG = {
  students: 200,
  kps: 20,
  questionsPerKp: 10,
  days: 30,
  day0: Date.UTC(2026, 0, 5, 0, 0, 0), // 第 1 天 00:00 UTC
  holdoutStartDay: 21,                 // day 索引 0..20 训练（第 1–21 天），21..29 留出（第 22–30 天）
  thetaSd: 1.2, thetaLo: -2.5, thetaHi: 2.5,
  sMedian: 3, sSigma: 0.5,
  examRate: 0.20,
  firstRetention: 0.6
};

const TYPE_MIX = [
  { type: 'single', p: 0.60, nOpt: 4 },
  { type: 'judge', p: 0.20, nOpt: 2 },
  { type: 'multiple', p: 0.15, nOpt: 4 },
  { type: 'fill', p: 0.05, nOpt: 0 }
];
const DIFF_MIX = [1, 1, 1, 2, 2, 2, 2, 3, 3, 3];

function drawType(rng) {
  let x = rng(), acc = 0;
  for (const t of TYPE_MIX) { acc += t.p; if (x < acc) return t; }
  return TYPE_MIX[0];
}

function makeQuestion(rng, studentIdx, kpIdx, qi, difficulty) {
  const t = drawType(rng);
  let options = [];
  if (t.type === 'single' || t.type === 'multiple') options = ['A', 'B', 'C', 'D'].slice(0, t.nOpt);
  else if (t.type === 'judge') options = ['对', '错'];
  const q = {
    qid: 's' + studentIdx + '-k' + kpIdx + '-q' + qi,
    type: t.type,
    options,
    difficulty
  };
  const qp = M.questionParams(q);
  q.b = qp.b; q.g = qp.g; q.s = qp.s;
  return q;
}

function makeQuestions(rng, studentIdx, kpIdx) {
  const diffs = DIFF_MIX.slice();
  for (let i = diffs.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = diffs[i]; diffs[i] = diffs[j]; diffs[j] = t;
  }
  const out = [];
  for (let i = 0; i < CFG.questionsPerKp; i++) out.push(makeQuestion(rng, studentIdx, kpIdx, i, diffs[i]));
  return out;
}

function genMs(rng, correct) {
  const base = Math.exp(Math.log(6000) + 0.55 * randn(rng));
  const ms = Math.round(base * (correct ? 0.75 : 1.15));
  return Math.max(700, Math.min(90000, ms));
}

function makeStudent(rng, idx, cfg) {
  const kps = [];
  for (let k = 0; k < cfg.kps; k++) {
    // 每个「学生-知识点」各有一份真实能力 θ* 与真实稳定度 S*
    const thetaStar = truncNorm(rng, 0, cfg.thetaSd, cfg.thetaLo, cfg.thetaHi);
    const sStar = Math.max(0.5, Math.min(40, cfg.sMedian * Math.exp(cfg.sSigma * randn(rng))));
    kps.push({
      idx: k, thetaStar, sStar,
      questions: makeQuestions(rng, idx, k),
      attempts: [], lastTs: null, seen: {}
    });
  }
  return { idx, kps };
}

function simulateStudent(rng, student, cfg) {
  for (let day = 0; day < cfg.days; day++) {
    const dayStart = cfg.day0 + day * DAY_MS;
    const picked = shuffledIndices(rng, cfg.kps).slice(0, 3);
    let clock = dayStart + 8 * 3600000 + Math.floor(rng() * 3600000);
    for (const kpIdx of picked) {
      const kp = student.kps[kpIdx];
      const n = rng() < 0.5 ? 1 : 2;
      for (let j = 0; j < n; j++) {
        const q = kp.questions[Math.floor(rng() * kp.questions.length)];
        const first = !kp.seen[q.qid];
        const R = kp.lastTs === null ? cfg.firstRetention : Math.exp(-(clock - kp.lastTs) / DAY_MS / kp.sStar);
        const pTrue = M.sigma(kp.thetaStar - q.b) * R + (1 - R) * q.g;
        const correct = rng() < pTrue;
        const attempt = {
          qid: q.qid,
          ts: clock,
          correct,
          ms: genMs(rng, correct),
          mode: rng() < cfg.examRate ? 'exam' : 'practice',
          first,
          conf: rng() < (correct ? 0.70 : 0.40) ? 'sure' : 'unsure',
          changed: rng() < 0.12,
          day
        };
        kp.attempts.push(attempt);
        kp.seen[q.qid] = 1;
        kp.lastTs = clock;
        clock += 60000 + Math.floor(rng() * 1200000);
      }
    }
  }
}

/* ---------------- 统计工具 ---------------- */
function mean(a) { let s = 0; for (const x of a) s += x; return a.length ? s / a.length : NaN; }
function rmse(est, truth) {
  let s = 0;
  for (let i = 0; i < est.length; i++) { const d = est[i] - truth[i]; s += d * d; }
  return Math.sqrt(s / est.length);
}
function ranks(a) {
  const idx = a.map((v, i) => i).sort((i, j) => a[i] - a[j]);
  const r = new Array(a.length);
  let i = 0;
  while (i < idx.length) {
    let j = i;
    while (j + 1 < idx.length && a[idx[j + 1]] === a[idx[i]]) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) r[idx[k]] = avg;
    i = j + 1;
  }
  return r;
}
function pearson(x, y) {
  const mx = mean(x), my = mean(y);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < x.length; i++) {
    const dx = x[i] - mx, dy = y[i] - my;
    sxy += dx * dy; sxx += dx * dx; syy += dy * dy;
  }
  return sxy / Math.sqrt(sxx * syy);
}
function spearman(x, y) { return pearson(ranks(x), ranks(y)); }
function auc(pairs) {
  const sorted = pairs.slice().sort((a, b) => a.p - b.p);
  let nPos = 0, nNeg = 0, rankSumPos = 0;
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (j < sorted.length && sorted[j].p === sorted[i].p) j++;
    const avgRank = (i + 1 + j) / 2;
    for (let k = i; k < j; k++) {
      if (sorted[k].y === 1) { rankSumPos += avgRank; nPos++; } else nNeg++;
    }
    i = j;
  }
  if (!nPos || !nNeg) return NaN;
  return (rankSumPos - nPos * (nPos + 1) / 2) / (nPos * nNeg);
}
function brier(pairs) {
  let s = 0;
  for (const p of pairs) s += (p.p - p.y) * (p.p - p.y);
  return s / pairs.length;
}
function ece(pairs, bins) {
  bins = bins || 10;
  const B = [];
  for (let i = 0; i < bins; i++) B.push({ n: 0, sp: 0, sy: 0 });
  for (const p of pairs) {
    let bi = Math.floor(p.p * bins);
    if (bi < 0) bi = 0;
    if (bi >= bins) bi = bins - 1;
    B[bi].n++; B[bi].sp += p.p; B[bi].sy += p.y;
  }
  let e = 0;
  const rows = [];
  for (let i = 0; i < bins; i++) {
    if (!B[i].n) { rows.push({ lo: i / bins, hi: (i + 1) / bins, n: 0, pred: null, actual: null }); continue; }
    const pred = B[i].sp / B[i].n, act = B[i].sy / B[i].n;
    e += (B[i].n / pairs.length) * Math.abs(pred - act);
    rows.push({ lo: i / bins, hi: (i + 1) / bins, n: B[i].n, pred, actual: act });
  }
  return { ece: e, rows };
}
function fmt(x, d) { return (x === null || x === undefined || isNaN(x)) ? '—' : Number(x).toFixed(d === undefined ? 3 : d); }

/* ---------------- 评估 ---------------- */
function evaluate(students, cfg) {
  const recs = [];
  const holdout = [];
  const oracle = []; // 理论最优：用真实 θ*、S* 算出的 p_true 排序（AUC 上限）
  const now = cfg.day0 + cfg.days * DAY_MS;
  for (const s of students) {
    for (const kp of s.kps) {
      const attempts = kp.attempts;
      const qById = {};
      for (const q of kp.questions) qById[q.qid] = q;
      const v1 = M.v1Mastery(attempts, kp.questions.length);
      const st = M.createKpState();
      const prefix = [];
      let prevTs = null;
      for (const a of attempts) {
        if (a.day >= cfg.holdoutStartDay && a.first === true) {
          const v1p = M.v1Mastery(prefix, kp.questions.length);
          if (v1p.mastery !== null) {
            holdout.push({
              p1: v1p.mastery / 100,
              p2: M.predictedCorrect(st, qById[a.qid], a.ts),
              y: a.correct ? 1 : 0
            });
            const q = qById[a.qid];
            const Rstar = prevTs === null ? cfg.firstRetention : Math.exp(-(a.ts - prevTs) / DAY_MS / kp.sStar);
            oracle.push({
              p: M.sigma(kp.thetaStar - q.b) * Rstar + (1 - Rstar) * q.g,
              y: a.correct ? 1 : 0
            });
          }
        }
        M.updateKpState(st, a, qById[a.qid]);
        prefix.push(a);
        prevTs = a.ts;
      }
      const sum = M.summarize(st, now);
      recs.push({
        truth: M.sigma(kp.thetaStar),
        v1: v1.mastery === null ? null : v1.mastery / 100,
        v2: sum.mastery / 100,
        n: attempts.length,
        sum
      });
    }
  }
  return { recs, holdout, oracle, now };
}

/* ---------------- 对抗用例 ---------------- */
function advGuesser(rng, cfg) {
  // ① 纯蒙题者：同一日程（20 知识点 × 30 天 × 每天 3 知识点），每题随机选 → 答对概率 = g
  const kps = [];
  for (let k = 0; k < cfg.kps; k++) {
    kps.push({ idx: k, questions: makeQuestions(rng, 900, k), attempts: [], lastTs: null, seen: {} });
  }
  for (let day = 0; day < cfg.days; day++) {
    const dayStart = cfg.day0 + day * DAY_MS;
    const picked = shuffledIndices(rng, cfg.kps).slice(0, 3);
    let clock = dayStart + 8 * 3600000 + Math.floor(rng() * 3600000);
    for (const kpIdx of picked) {
      const kp = kps[kpIdx];
      const n = rng() < 0.5 ? 1 : 2;
      for (let j = 0; j < n; j++) {
        const q = kp.questions[Math.floor(rng() * kp.questions.length)];
        const first = !kp.seen[q.qid];
        const correct = rng() < q.g; // 随机选 → 猜对率 g
        kp.attempts.push({ qid: q.qid, ts: clock, correct, ms: genMs(rng, correct), mode: rng() < 0.2 ? 'exam' : 'practice', first, conf: rng() < 0.5 ? 'sure' : 'unsure', changed: rng() < 0.12, day });
        kp.seen[q.qid] = 1; kp.lastTs = clock;
        clock += 60000 + Math.floor(rng() * 1200000);
      }
    }
  }
  const now = cfg.day0 + cfg.days * DAY_MS;
  const rows = kps.map(kp => {
    const qById = {}; kp.questions.forEach(q => qById[q.qid] = q);
    const st = M.createKpState();
    for (const a of kp.attempts) M.updateKpState(st, a, qById[a.qid]);
    return M.summarize(st, now);
  });
  return {
    name: '① 纯蒙题者（每题随机选）',
    rows,
    meanMastery: mean(rows.map(r => r.mastery)),
    maxMastery: Math.max.apply(null, rows.map(r => r.mastery)),
    minMastery: Math.min.apply(null, rows.map(r => r.mastery)),
    below40: rows.filter(r => r.mastery < 40).length,
    total: rows.length
  };
}

function advRepeat(cfg) {
  // ② 只重复刷同一题 30 次（全对）：两种节奏都测（同一天刷完 / 每天 1 次）
  const q = { qid: 'rep-1', type: 'single', options: ['A', 'B', 'C', 'D'], difficulty: 2 };
  function run(label, gapMs) {
    const st = M.createKpState();
    const t0 = cfg.day0 + 8 * 3600000;
    let last = t0;
    for (let i = 0; i < 30; i++) {
      const ts = t0 + i * gapMs;
      M.updateKpState(st, { qid: 'rep-1', ts, correct: true, ms: 5000, mode: 'practice', first: i === 0, conf: 'sure', changed: false }, q);
      last = ts;
    }
    const s = M.summarize(st, last + DAY_MS);
    return { label, mastery: s.mastery, level: s.level, nEff: Number(s.nEff.toFixed(2)) };
  }
  return { name: '② 只重复刷同一题 30 次（全对）', runs: [run('同一天 30 次', 60000), run('每天 1 次 × 30 天', DAY_MS)] };
}

function advCram(rng, cfg) {
  // ③ 突击：第 1–2 天把 1 个知识点 10 道题刷两轮（全对），之后 14 天不复习
  const kp = { questions: makeQuestions(rng, 901, 0), attempts: [] };
  const qById = {}; kp.questions.forEach(q => qById[q.qid] = q);
  const st = M.createKpState();
  const t0 = cfg.day0 + 8 * 3600000;
  for (let round = 0; round < 2; round++) {
    const dayBase = t0 + round * DAY_MS;
    for (let i = 0; i < 10; i++) {
      const q = kp.questions[i];
      const ts = dayBase + i * 60000;
      const first = round === 0;
      M.updateKpState(st, { qid: q.qid, ts, correct: true, ms: 5000, mode: 'practice', first, conf: 'sure', changed: false }, q);
    }
  }
  const lastTs = st.lastTs;
  const now14 = lastTs + 14 * DAY_MS;
  const s = M.summarize(st, now14);
  return { name: '③ 突击后 14 天不复习', mastery: s.mastery, level: s.level, nEff: Number(s.nEff.toFixed(2)), retentionNow: s.retentionNow, retention7: s.retention7 };
}

function advRecite(rng, cfg) {
  // ④ 看解析后背答案：第 1 天 10 题全对（首次），隔天考试 10 道新题全错
  const kp = { questions: makeQuestions(rng, 902, 0) };
  const qById = {}; kp.questions.forEach(q => qById[q.qid] = q);
  const st = M.createKpState();
  const t0 = cfg.day0 + 8 * 3600000;
  for (let i = 0; i < 10; i++) {
    const q = kp.questions[i];
    M.updateKpState(st, { qid: q.qid, ts: t0 + i * 60000, correct: true, ms: 4000, mode: 'practice', first: true, conf: 'sure', changed: false, viewedHint: true }, q);
  }
  const t1 = t0 + DAY_MS;
  for (let i = 0; i < 10; i++) {
    const q = kp.questions[i]; // 隔天考同一知识点的新题：新 qid 视为没做过的新题
    const nq = { qid: q.qid + '-new', type: q.type, options: q.options, difficulty: q.difficulty };
    M.updateKpState(st, { qid: nq.qid, ts: t1 + i * 60000, correct: false, ms: 8000, mode: 'exam', first: true, conf: 'unsure', changed: false }, nq);
  }
  const s = M.summarize(st, t1 + 10 * 60000 + DAY_MS);
  return { name: '④ 看解析后背答案（首次全对、隔天新题全错）', mastery: s.mastery, level: s.level, nEff: Number(s.nEff.toFixed(2)), retentionNow: s.retentionNow, retention7: s.retention7 };
}

/* ---------------- 主流程 ---------------- */
function main() {
  const t0 = Date.now();
  const rng = mulberry32(SEED);
  const students = [];
  for (let i = 0; i < CFG.students; i++) students.push(makeStudent(rng, i, CFG));
  for (const s of students) simulateStudent(rng, s, CFG);

  const ev = evaluate(students, CFG);
  const recs = ev.recs.filter(r => r.v1 !== null);
  const truth = recs.map(r => r.truth);
  const v1 = recs.map(r => r.v1);
  const v2 = recs.map(r => r.v2);

  const out = [];
  const P = (s) => { out.push(s); };

  P('=== 掌握度模型 v2 模拟验证 ===');
  P('seed=' + SEED + '；学生 ' + CFG.students + ' × 知识点 ' + CFG.kps + ' = ' + (CFG.students * CFG.kps) + ' 组（有效 ' + recs.length + ' 组）；30 天；知识点题目数 ' + CFG.questionsPerKp);
  P('留出预测：第 ' + (CFG.holdoutStartDay + 1) + '–' + CFG.days + ' 天首次作答的新题，共 ' + ev.holdout.length + ' 条（用作答前状态预测，无泄漏）');
  P('');
  P('指标                          v1        v2');
  P('RMSE（0–1）                  ' + fmt(rmse(v1, truth)) + '    ' + fmt(rmse(v2, truth)));
  P('RMSE（百分点）               ' + fmt(rmse(v1, truth) * 100, 1) + '    ' + fmt(rmse(v2, truth) * 100, 1));
  P('Spearman                     ' + fmt(spearman(v1, truth)) + '    ' + fmt(spearman(v2, truth)));
  const m1 = { auc: auc(ev.holdout.map(p => ({ p: p.p1, y: p.y }))), brier: brier(ev.holdout.map(p => ({ p: p.p1, y: p.y }))), ece: ece(ev.holdout.map(p => ({ p: p.p1, y: p.y })), 10) };
  const m2 = { auc: auc(ev.holdout.map(p => ({ p: p.p2, y: p.y }))), brier: brier(ev.holdout.map(p => ({ p: p.p2, y: p.y }))), ece: ece(ev.holdout.map(p => ({ p: p.p2, y: p.y })), 10) };
  P('AUC（留出新题）              ' + fmt(m1.auc) + '    ' + fmt(m2.auc));
  P('  └ 理论上限（用真实 θ*、S* 的 p_true 排序）：' + fmt(auc(ev.oracle)));
  P('Brier（留出新题）            ' + fmt(m1.brier) + '    ' + fmt(m2.brier));
  P('ECE 10 箱（留出新题）        ' + fmt(m1.ece.ece) + '    ' + fmt(m2.ece.ece));
  P('');
  P('v2 校准（10 等宽分箱，留出新题）：');
  P('箱             n     平均预测   实际正确率');
  for (const r of m2.ece.rows) {
    if (!r.n) { P(fmt(r.lo, 1) + '–' + fmt(r.hi, 1) + '        0      —          —'); continue; }
    P(fmt(r.lo, 1) + '–' + fmt(r.hi, 1) + '     ' + String(r.n).padStart(5) + '     ' + fmt(r.pred) + '     ' + fmt(r.actual));
  }
  P('');

  // 对抗用例
  const rngAdv = mulberry32(SEED + 7);
  const a1 = advGuesser(rngAdv, CFG);
  const a2 = advRepeat(CFG);
  const a3 = advCram(rngAdv, CFG);
  const a4 = advRecite(rngAdv, CFG);
  P('=== 对抗用例（各 1 个虚拟学生，单独统计） ===');
  P('① 纯蒙题者（20 个知识点，每题随机选）');
  P('   平均 mastery=' + fmt(a1.meanMastery, 1) + '  最低=' + a1.minMastery + '  最高=' + a1.maxMastery + '  <40 的知识点 ' + a1.below40 + '/' + a1.total);
  P('   → 要求 <40：' + (a1.meanMastery < 40 ? 'PASS' : 'FAIL'));
  for (const r of a2.runs) {
    P('② 只重复刷同一题 30 次（全对，' + r.label + '）：mastery=' + r.mastery + ' level=' + r.level + ' nEff=' + r.nEff + ' → 要求 <60：' + (r.mastery < 60 ? 'PASS' : 'FAIL'));
  }
  P('③ 突击后 14 天不复习：mastery=' + a3.mastery + ' level=' + a3.level + ' retentionNow(14d)=' + fmt(a3.retentionNow) + ' retention7=' + fmt(a3.retention7) + ' → 要求 retention7<0.5：' + (a3.retention7 < 0.5 ? 'PASS' : 'FAIL'));
  P('④ 看解析后背答案（首次全对、隔天新题全错）：mastery=' + a4.mastery + ' level=' + a4.level + ' nEff=' + a4.nEff + ' → 要求 <60：' + (a4.mastery < 60 ? 'PASS' : 'FAIL'));
  P('');
  const advOk = a1.meanMastery < 40 && a2.runs.every(r => r.mastery < 60) && a3.retention7 < 0.5 && a4.mastery < 60;
  P('=== 验收线（规格 v1.1） ===');
  (function () { var r1 = rmse(v1, truth), r2 = rmse(v2, truth); P('RMSE：v2 ' + fmt(r2) + ' ≤ 0.80×v1(' + fmt(0.80 * r1) + ') 且差 ' + fmt(r1 - r2) + ' ≥ 0.05 → ' + ((r2 <= 0.80 * r1 && (r1 - r2) >= 0.05) ? 'PASS' : 'FAIL') + '（低 ' + fmt((1 - r2 / r1) * 100, 1) + '%）'); })();
  P('AUC ≥ 0.90×Bayes最优(0.700)=0.630 且 ≥ 0.65：' + fmt(m2.auc) + ' → ' + ((m2.auc >= 0.63 && m2.auc >= 0.65) ? 'PASS' : 'FAIL') + '（p_true 理论上限 ' + fmt(auc(ev.oracle)) + '）');
  P('ECE ≤ 0.10：' + fmt(m2.ece.ece) + ' → ' + (m2.ece.ece <= 0.10 ? 'PASS' : 'FAIL'));
  P('4 个对抗用例：' + (advOk ? 'PASS' : 'FAIL'));
  P('');
  P('耗时 ' + (Date.now() - t0) + ' ms');

  const text = out.join('\n');
  console.log(text);
}

main();
