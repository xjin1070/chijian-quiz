/* 齿间刷题 · core.js 单元测试（Node，无第三方依赖）
 * 运行：node tools/test_core.cjs
 */
'use strict';

const assert = require('assert');
const path = require('path');

const Core = require(path.join(__dirname, '..', '刷题软件', 'core.js'));

let passed = 0;
let failed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('PASS  ' + name);
  } catch (err) {
    failed++;
    failures.push({ name, err });
    console.log('FAIL  ' + name + '  ->  ' + (err && err.message ? err.message : err));
  }
}

function q(id, subject, kp, extra) {
  return Object.assign({
    id,
    type: 'single',
    stem: '题干 ' + id,
    options: ['甲', '乙', '丙', '丁'],
    answer: 'A',
    explanation: '解析 ' + id,
    subject,
    chapter: '章节',
    knowledgePoint: kp,
    difficulty: 1,
    source: 'test'
  }, extra || {});
}

/* ================= 1. gradeAnswer ================= */

test('gradeAnswer single: 大小写/空白/错误项', () => {
  const item = q('s1', 'S', 'K', { type: 'single', answer: 'A' });
  assert.strictEqual(Core.gradeAnswer(item, 'A'), true);
  assert.strictEqual(Core.gradeAnswer(item, ' a '), true);
  assert.strictEqual(Core.gradeAnswer(item, 'B'), false);
  assert.strictEqual(Core.gradeAnswer(item, null), false);
  assert.strictEqual(Core.gradeAnswer(item, undefined), false);
});

test('gradeAnswer multiple: 乱序/数组/多选/少选', () => {
  const item = q('m1', 'S', 'K', { type: 'multiple', answer: 'ABD' });
  assert.strictEqual(Core.gradeAnswer(item, 'ABD'), true);
  assert.strictEqual(Core.gradeAnswer(item, 'DBA'), true);
  assert.strictEqual(Core.gradeAnswer(item, ['d', 'a', 'b']), true);
  assert.strictEqual(Core.gradeAnswer(item, 'a,b,d'), true);
  assert.strictEqual(Core.gradeAnswer(item, 'AB'), false);
  assert.strictEqual(Core.gradeAnswer(item, 'ABDE'), false);
  assert.strictEqual(Core.gradeAnswer(item, ''), false);
});

test('gradeAnswer judge: 正确/错误、true/false、T/F、√/×', () => {
  const yes = q('j1', 'S', 'K', { type: 'judge', answer: '对', options: undefined });
  const no = q('j2', 'S', 'K', { type: 'judge', answer: '错', options: undefined });
  assert.strictEqual(Core.gradeAnswer(yes, '对'), true);
  assert.strictEqual(Core.gradeAnswer(yes, '正确'), true);
  assert.strictEqual(Core.gradeAnswer(yes, 'true'), true);
  assert.strictEqual(Core.gradeAnswer(yes, 'True'), true);
  assert.strictEqual(Core.gradeAnswer(yes, 'T'), true);
  assert.strictEqual(Core.gradeAnswer(yes, '√'), true);
  assert.strictEqual(Core.gradeAnswer(yes, true), true);
  assert.strictEqual(Core.gradeAnswer(yes, '错'), false);
  assert.strictEqual(Core.gradeAnswer(yes, 'false'), false);
  assert.strictEqual(Core.gradeAnswer(no, '错误'), true);
  assert.strictEqual(Core.gradeAnswer(no, 'false'), true);
  assert.strictEqual(Core.gradeAnswer(no, 'F'), true);
  assert.strictEqual(Core.gradeAnswer(no, '×'), true);
  assert.strictEqual(Core.gradeAnswer(no, '对'), false);
});

test('gradeAnswer fill: 全角/空格/标点/大小写/多写法', () => {
  const item = q('f1', 'S', 'K', { type: 'fill', answer: 'Ⅱ|II|二', options: undefined });
  assert.strictEqual(Core.gradeAnswer(item, 'Ⅱ'), true);
  assert.strictEqual(Core.gradeAnswer(item, 'II'), true);
  assert.strictEqual(Core.gradeAnswer(item, '二'), true);
  assert.strictEqual(Core.gradeAnswer(item, ' ii '), true);
  assert.strictEqual(Core.gradeAnswer(item, 'Ⅰ'), false);
  const mm = q('f2', 'S', 'K', { type: 'fill', answer: '2mm|两毫米', options: undefined });
  assert.strictEqual(Core.gradeAnswer(mm, '２ｍｍ'), true);       // 全角
  assert.strictEqual(Core.gradeAnswer(mm, ' 2 mm '), true);       // 空格
  assert.strictEqual(Core.gradeAnswer(mm, '2MM。'), true);        // 大小写 + 标点
  assert.strictEqual(Core.gradeAnswer(mm, '两毫米'), true);
  assert.strictEqual(Core.gradeAnswer(mm, '3mm'), false);
  assert.strictEqual(Core.gradeAnswer(mm, ''), false);
  const dec = q('f3', 'S', 'K', { type: 'fill', answer: '0.5mm', options: undefined });
  assert.strictEqual(Core.gradeAnswer(dec, '０．５ｍｍ'), true);  // 全角数字 + 全角句点
});

/* ================= 2. kpMastery ================= */

test('kpMastery: 空记录返回未测结构', () => {
  const r = Core.kpMastery([], 5);
  assert.deepStrictEqual(r, {
    n: 0, mastery: null, level: 'unmeasured',
    accuracy: 0, recentAccuracy: 0, streak: 0, coverage: 0
  });
});

test('kpMastery: 5 条作答手算 = 51 / fair', () => {
  // 作答（旧→新）：对 错 对 对 错；totalInKp = 5
  // accuracy = 3/5 = 0.6
  // recentAccuracy = (1*1 + 2*0 + 3*1 + 4*1 + 5*0) / 15 = 8/15
  // streak = 0；distinctCorrect = 3 → coverage = 3/5 = 0.6
  // mastery = 100*(0.45*8/15 + 0.30*0.6 + 0.15*0.6 + 0.10*0)
  //         = 100*(0.24 + 0.18 + 0.09 + 0) = 51 → fair
  const attempts = [
    { qid: 'q1', correct: true, ts: 1 },
    { qid: 'q2', correct: false, ts: 2 },
    { qid: 'q3', correct: true, ts: 3 },
    { qid: 'q4', correct: true, ts: 4 },
    { qid: 'q5', correct: false, ts: 5 }
  ];
  const r = Core.kpMastery(attempts, 5);
  assert.strictEqual(r.n, 5);
  assert.strictEqual(r.mastery, 51);
  assert.strictEqual(r.level, 'fair');
  assert.strictEqual(r.accuracy, 0.6);
  assert.ok(Math.abs(r.recentAccuracy - 8 / 15) < 1e-12);
  assert.strictEqual(r.streak, 0);
  assert.strictEqual(r.coverage, 0.6);
});

test('kpMastery: 连对 3 次 + 全覆盖 = 100 / mastered', () => {
  // accuracy=1, recent=1, streak=3, coverage=3/3=1
  // 100*(0.45 + 0.30 + 0.15 + 0.10*1) = 100
  const attempts = [
    { qid: 'a', correct: true, ts: 1 },
    { qid: 'b', correct: true, ts: 2 },
    { qid: 'c', correct: true, ts: 3 }
  ];
  const r = Core.kpMastery(attempts, 3);
  assert.strictEqual(r.mastery, 100);
  assert.strictEqual(r.level, 'mastered');
  assert.strictEqual(r.streak, 3);
  assert.strictEqual(r.coverage, 1);
});

test('kpMastery: 只取最近 10 次加权（12 条记录）= 35 / weak', () => {
  // 前 10 次全错，后 2 次全对；totalInKp=4（distinctCorrect=2）
  // n=12, correct=2, accuracy=1/6
  // 最近 10 次窗口 = 8 错 + 2 对，权重 1..10 → (9+10)/55 = 19/55
  // streak=2 → min(1,2/3)=2/3；coverage=2/4=0.5
  // 100*(0.45*19/55 + 0.30/6 + 0.15*0.5 + 0.10*2/3)
  //   = 100*(0.1554545 + 0.05 + 0.075 + 0.0666667) = 34.7121 → 35 → weak
  const attempts = [];
  for (let i = 0; i < 10; i++) attempts.push({ qid: 'w' + i, correct: false, ts: i });
  attempts.push({ qid: 'r1', correct: true, ts: 20 });
  attempts.push({ qid: 'r2', correct: true, ts: 21 });
  const r = Core.kpMastery(attempts, 4);
  assert.strictEqual(r.n, 12);
  assert.strictEqual(r.mastery, 35);
  assert.strictEqual(r.level, 'weak');
  assert.strictEqual(r.streak, 2);
  assert.ok(Math.abs(r.recentAccuracy - 19 / 55) < 1e-12);
  assert.ok(Math.abs(r.accuracy - 2 / 12) < 1e-12);
  assert.strictEqual(r.coverage, 0.5);
});

test('kpMastery: 同题重复答对只计一次覆盖 + 四舍五入（92.5 → 93）', () => {
  // 3 次全对且同一 qid，totalInKp=2 → coverage=0.5, streak=3
  // 100*(0.45 + 0.30 + 0.15*0.5 + 0.10*1) = 100*0.925 = 92.5 → 93
  const attempts = [
    { qid: 'same', correct: true, ts: 1 },
    { qid: 'same', correct: true, ts: 2 },
    { qid: 'same', correct: true, ts: 3 }
  ];
  const r = Core.kpMastery(attempts, 2);
  assert.strictEqual(r.coverage, 0.5);
  assert.strictEqual(r.mastery, 93);
  assert.strictEqual(r.level, 'mastered');
});

test('levelOf: 40/60/80 阈值', () => {
  assert.strictEqual(Core.levelOf(null), 'unmeasured');
  assert.strictEqual(Core.levelOf(0), 'weak');
  assert.strictEqual(Core.levelOf(39), 'weak');
  assert.strictEqual(Core.levelOf(40), 'fair');
  assert.strictEqual(Core.levelOf(59), 'fair');
  assert.strictEqual(Core.levelOf(60), 'good');
  assert.strictEqual(Core.levelOf(79), 'good');
  assert.strictEqual(Core.levelOf(80), 'mastered');
  assert.strictEqual(Core.levelOf(100), 'mastered');
});

/* ================= 3. 组卷 ================= */

function makeBank() {
  const list = [];
  // 4 个知识点 × 5 题
  const kps = ['K1', 'K2', 'K3', 'K4'];
  kps.forEach((kp, ki) => {
    for (let i = 0; i < 5; i++) {
      list.push(q('q-' + ki + '-' + i, 'S1', kp));
    }
  });
  return list;
}

test('buildPracticePaper: sequential 按题库顺序截取', () => {
  const bank = makeBank();
  const paper = Core.buildPracticePaper(bank, { mode: 'sequential', count: 7 }, { attempts: [] });
  assert.strictEqual(paper.length, 7);
  assert.deepStrictEqual(paper.map(x => x.id), bank.slice(0, 7).map(x => x.id));
});

test('buildPracticePaper: random 不重复且数量正确', () => {
  const bank = makeBank();
  for (let round = 0; round < 20; round++) {
    const paper = Core.buildPracticePaper(bank, { mode: 'random', count: 10 }, { attempts: [] });
    assert.strictEqual(paper.length, 10);
    const ids = new Set(paper.map(x => x.id));
    assert.strictEqual(ids.size, 10);
  }
});

test('buildPracticePaper: 学科/章节筛选生效', () => {
  const bank = makeBank().concat([q('x1', 'S2', 'KX', { chapter: '特殊章' })]);
  const bySubject = Core.buildPracticePaper(bank, { subjects: ['S2'], mode: 'random', count: 20 }, { attempts: [] });
  assert.strictEqual(bySubject.length, 1);
  assert.strictEqual(bySubject[0].id, 'x1');
  const byChapter = Core.buildPracticePaper(bank, { chapters: ['特殊章'], mode: 'random', count: 20 }, { attempts: [] });
  assert.strictEqual(byChapter.length, 1);
  const byKp = Core.buildPracticePaper(bank, { kp: { subject: 'S1', knowledgePoint: 'K2' }, mode: 'kp', count: 20 }, { attempts: [] });
  assert.strictEqual(byKp.length, 5);
  assert.ok(byKp.every(x => x.knowledgePoint === 'K2'));
});

test('buildPracticePaper: unseen 排除已作答题', () => {
  const bank = makeBank();
  const state = { attempts: [{ qid: 'q-0-0', correct: true, ts: 1 }, { qid: 'q-0-1', correct: false, ts: 2 }] };
  const paper = Core.buildPracticePaper(bank, { mode: 'unseen', count: 50 }, state);
  assert.strictEqual(paper.length, 18);
  assert.ok(!paper.some(x => x.id === 'q-0-0' || x.id === 'q-0-1'));
});

test('buildPracticePaper: wrong / favorite 只取对应集合', () => {
  const bank = makeBank();
  const state = {
    attempts: [],
    wrong: { 'q-1-2': { count: 1, ts: 1 }, 'q-3-4': { count: 2, ts: 2 } },
    favorites: { 'q-0-3': 5 }
  };
  const wrongPaper = Core.buildPracticePaper(bank, { mode: 'wrong', count: 20 }, state);
  assert.deepStrictEqual(wrongPaper.map(x => x.id).sort(), ['q-1-2', 'q-3-4']);
  const favPaper = Core.buildPracticePaper(bank, { mode: 'favorite', count: 20 }, state);
  assert.deepStrictEqual(favPaper.map(x => x.id), ['q-0-3']);
});

test('buildPracticePaper: weak 优先取薄弱知识点（mastery<60）', () => {
  const bank = makeBank();
  const attempts = [];
  // K1 全错 → mastery 0（weak）
  for (let i = 0; i < 5; i++) attempts.push({ qid: 'q-0-' + i, correct: false, ts: i });
  // K2/K3/K4 全部答对且覆盖 → mastery 100
  ['1', '2', '3'].forEach(ki => {
    for (let i = 0; i < 5; i++) attempts.push({ qid: 'q-' + ki + '-' + i, correct: true, ts: 10 + i });
  });
  const state = { attempts, wrong: {}, favorites: {} };
  const paper = Core.buildPracticePaper(bank, { mode: 'weak', count: 5 }, state);
  assert.strictEqual(paper.length, 5);
  assert.ok(paper.every(x => x.knowledgePoint === 'K1'), 'weak 模式应全部来自薄弱知识点 K1');
});

test('buildPracticePaper: shuffleOptions 重排选项并重映射答案', () => {
  const item = q('opt1', 'S', 'K', { answer: 'A', options: ['甲', '乙', '丙', '丁'] });
  let checked = false;
  for (let round = 0; round < 30 && !checked; round++) {
    const paper = Core.buildPracticePaper([item], { mode: 'sequential', count: 1, shuffleOptions: true }, { attempts: [] });
    const pq = paper[0];
    assert.ok(Array.isArray(pq._optionOrder));
    assert.strictEqual(pq.options.length, 4);
    // 正确答案字母指向的选项文本应仍是「甲」
    const idx = pq.answer.charCodeAt(0) - 65;
    assert.strictEqual(pq.options[idx], '甲');
    assert.strictEqual(Core.gradeAnswer(pq, pq.answer), true);
    assert.strictEqual(Core.gradeAnswer(pq, 'A'), pq.answer === 'A');
    if (pq.answer !== 'A') checked = true; // 至少验证到一次乱序
  }
  assert.ok(checked, '30 次内应出现乱序');

  // applyOptionOrder 直接验证：order[i] = 新位置 i 的原始选项下标
  const re = Core.applyOptionOrder(item, [2, 0, 3, 1]);
  assert.deepStrictEqual(re.options, ['丙', '甲', '丁', '乙']);
  assert.strictEqual(re.answer, 'B');
  assert.strictEqual(Core.gradeAnswer(re, 'B'), true);
  assert.strictEqual(Core.gradeAnswer(re, 'A'), false);
});

test('buildAssessmentPaper: 6 知识点×3 题，上限 30 → 12 题、每知识点≤2、全覆盖', () => {
  const bank = [];
  for (let k = 0; k < 6; k++) {
    for (let i = 0; i < 3; i++) bank.push(q('a-' + k + '-' + i, 'S1', 'KP' + k));
  }
  const paper = Core.buildAssessmentPaper(bank, { attempts: [] }, { max: 30 });
  assert.strictEqual(paper.length, 12);
  assert.strictEqual(new Set(paper.map(x => x.id)).size, 12);
  const byKp = {};
  paper.forEach(x => { byKp[x.knowledgePoint] = (byKp[x.knowledgePoint] || 0) + 1; });
  assert.strictEqual(Object.keys(byKp).length, 6);
  Object.values(byKp).forEach(c => assert.ok(c <= 2, '每个知识点最多 2 题'));
  Object.values(byKp).forEach(c => assert.strictEqual(c, 2));
});

test('buildAssessmentPaper: 上限 5 时优先覆盖 5 个不同知识点', () => {
  const bank = [];
  for (let k = 0; k < 6; k++) {
    for (let i = 0; i < 3; i++) bank.push(q('b-' + k + '-' + i, 'S1', 'KP' + k));
  }
  const paper = Core.buildAssessmentPaper(bank, { attempts: [] }, { max: 5 });
  assert.strictEqual(paper.length, 5);
  assert.strictEqual(new Set(paper.map(x => x.knowledgePoint)).size, 5);
});

test('buildAssessmentPaper: 20 知识点×3 题，上限 30 → 30 题且每知识点≤2', () => {
  const bank = [];
  for (let k = 0; k < 20; k++) {
    for (let i = 0; i < 3; i++) bank.push(q('c-' + k + '-' + i, 'S1', 'KP' + k));
  }
  const paper = Core.buildAssessmentPaper(bank, { attempts: [] }, { max: 30 });
  assert.strictEqual(paper.length, 30);
  assert.strictEqual(new Set(paper.map(x => x.id)).size, 30);
  const byKp = {};
  paper.forEach(x => { byKp[x.knowledgePoint] = (byKp[x.knowledgePoint] || 0) + 1; });
  assert.ok(Object.values(byKp).every(c => c <= 2));
  assert.strictEqual(Object.keys(byKp).length, 20);
});

test('buildAssessmentPaper: 按学科筛选 + 优先取作答次数少的题', () => {
  const bank = [
    q('s1-1', 'S1', 'KPX'), q('s1-2', 'S1', 'KPX'), q('s1-3', 'S1', 'KPX'),
    q('s2-1', 'S2', 'KPY'), q('s2-2', 'S2', 'KPY')
  ];
  const state = { attempts: [{ qid: 's1-1', correct: true, ts: 1 }] };
  const paper = Core.buildAssessmentPaper(bank, state, { subject: 'S1', max: 30 });
  assert.strictEqual(paper.length, 2);
  assert.ok(paper.every(x => x.subject === 'S1'));
  // 同知识点最多 2 题；优先取作答次数少的题 → s1-2、s1-3（已作答 1 次的 s1-1 被排后）
  assert.deepStrictEqual(paper.map(x => x.id).sort(), ['s1-2', 's1-3']);
  // 只有 1 个名额时：应取未作答的题，而非已作答的 s1-1
  const one = Core.buildAssessmentPaper(bank, state, { subject: 'S1', max: 1 });
  assert.strictEqual(one.length, 1);
  assert.notStrictEqual(one[0].id, 's1-1');
});

/* ================= 4. 统计 ================= */

test('computeKpStats: 单知识点 5 条作答 = 51，未测知识点 level=unmeasured', () => {
  const bank = [
    q('q1', 'S1', 'K1'), q('q2', 'S1', 'K1'), q('q3', 'S1', 'K1'), q('q4', 'S1', 'K1'), q('q5', 'S1', 'K1'),
    q('q6', 'S1', 'K2')
  ];
  const attempts = [
    { qid: 'q1', correct: true, ts: 1 },
    { qid: 'q2', correct: false, ts: 2 },
    { qid: 'q3', correct: true, ts: 3 },
    { qid: 'q4', correct: true, ts: 4 },
    { qid: 'q5', correct: false, ts: 5 }
  ];
  const stats = Core.computeKpStats(bank, attempts);
  assert.strictEqual(stats.length, 2);
  const k1 = stats.find(s => s.knowledgePoint === 'K1');
  assert.strictEqual(k1.key, 'S1::K1');
  assert.strictEqual(k1.total, 5);
  assert.strictEqual(k1.attempts, 5);
  assert.strictEqual(k1.correct, 3);
  assert.strictEqual(k1.mastery, 51);
  assert.strictEqual(k1.level, 'fair');
  const k2 = stats.find(s => s.knowledgePoint === 'K2');
  assert.strictEqual(k2.attempts, 0);
  assert.strictEqual(k2.mastery, null);
  assert.strictEqual(k2.level, 'unmeasured');
});

test('computeSubjectStats: 学科掌握度 = 已测知识点 mastery 平均值', () => {
  const bank = [
    q('q1', 'S1', 'K1'), q('q2', 'S1', 'K1'), q('q3', 'S1', 'K1'), q('q4', 'S1', 'K1'), q('q5', 'S1', 'K1'),
    q('q6', 'S1', 'K2'),
    q('r1', 'S2', 'K9')
  ];
  const attempts = [
    { qid: 'q1', correct: true, ts: 1 },
    { qid: 'q2', correct: false, ts: 2 },
    { qid: 'q3', correct: true, ts: 3 },
    { qid: 'q4', correct: true, ts: 4 },
    { qid: 'q5', correct: false, ts: 5 },
    { qid: 'r1', correct: true, ts: 6 }
  ];
  const stats = Core.computeSubjectStats(bank, attempts);
  assert.strictEqual(stats.length, 2);
  const s1 = stats.find(s => s.subject === 'S1');
  assert.strictEqual(s1.totalQuestions, 6);
  assert.strictEqual(s1.kps, 2);
  assert.strictEqual(s1.measuredKps, 1);
  assert.strictEqual(s1.mastery, 51);      // 只平均已测知识点 K1
  assert.ok(Math.abs(s1.accuracy - 0.6) < 1e-12);
  assert.strictEqual(s1.answeredQuestions, 5);
  const s2 = stats.find(s => s.subject === 'S2');
  assert.strictEqual(s2.measuredKps, 1);
  // 1 次答对：100*(0.45+0.30+0.15+0.10/3) = 93.333 → 93
  assert.strictEqual(s2.mastery, 93);
  assert.strictEqual(s2.accuracy, 1);
  assert.strictEqual(s2.answeredQuestions, 1);
});

test('computeSubjectStats: 无作答时 mastery=null、accuracy=0', () => {
  const bank = [q('q1', 'S1', 'K1')];
  const stats = Core.computeSubjectStats(bank, []);
  assert.strictEqual(stats[0].mastery, null);
  assert.strictEqual(stats[0].measuredKps, 0);
  assert.strictEqual(stats[0].accuracy, 0);
  assert.strictEqual(stats[0].answeredQuestions, 0);
});

/* ================= 5. 连续学习天数 ================= */

test('calcStreakDays: 今天/昨天/前天连续，断一天后重新计数', () => {
  const now = new Date(2026, 11, 25, 12, 0, 0).getTime();
  const ts = (d) => new Date(2026, 11, d, 9, 0, 0).getTime();
  assert.strictEqual(Core.calcStreakDays([], now), 0);
  assert.strictEqual(Core.calcStreakDays([{ ts: ts(25) }], now), 1);
  assert.strictEqual(Core.calcStreakDays([{ ts: ts(25) }, { ts: ts(24) }, { ts: ts(23) }], now), 3);
  assert.strictEqual(Core.calcStreakDays([{ ts: ts(24) }, { ts: ts(23) }], now), 2); // 今天未学，从昨天起算
  assert.strictEqual(Core.calcStreakDays([{ ts: ts(25) }, { ts: ts(23) }], now), 1); // 24 断档
  assert.strictEqual(Core.calcStreakDays([{ ts: ts(22) }, { ts: ts(21) }], now), 0);
});

/* ================= 汇总 ================= */

console.log('\n========================================');
console.log('core.js 测试结果: ' + passed + ' 通过, ' + failed + ' 失败, 共 ' + (passed + failed) + ' 项');
if (failed) {
  failures.forEach(f => console.log('  - ' + f.name + ': ' + (f.err && f.err.stack ? f.err.stack.split('\n')[0] : f.err)));
}
console.log('========================================');
process.exit(failed ? 1 : 0);
