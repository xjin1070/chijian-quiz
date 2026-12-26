/* 齿间刷题 · 核心逻辑 core.js
 * 纯逻辑：判题 / 掌握度算法 / 组卷 / 统计（无 DOM 依赖）
 * 浏览器挂载 window.QuizCore；Node 下 module.exports 供测试。
 */
(function (global) {
  'use strict';

  var LEVELS = ['unmeasured', 'weak', 'fair', 'good', 'mastered'];
  var LEVEL_LABELS = { unmeasured: '未测', weak: '薄弱', fair: '一般', good: '熟练', mastered: '精通' };

  /* ---------- 基础工具 ---------- */

  function kpKey(subject, kp) {
    return String(subject == null ? '' : subject) + '::' + String(kp == null ? '' : kp);
  }

  function levelOf(mastery) {
    if (mastery === null || mastery === undefined || isNaN(mastery)) return 'unmeasured';
    if (mastery < 40) return 'weak';
    if (mastery < 60) return 'fair';
    if (mastery < 80) return 'good';
    return 'mastered';
  }

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  function dayKey(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  /* ---------- 判题 ---------- */

  // 多选题：数组或字符串 → 去重升序大写字母串
  function normalizeMultiple(v) {
    if (Array.isArray(v)) v = v.join('');
    var s = String(v == null ? '' : v).toUpperCase().replace(/[^A-Z]/g, '');
    var seen = {};
    var out = '';
    for (var i = 0; i < s.length; i++) {
      if (!seen[s.charAt(i)]) { seen[s.charAt(i)] = 1; out += s.charAt(i); }
    }
    return out.split('').sort().join('');
  }

  // 判断题：正确→对、错误→错、true→对、false→错、T→对、F→错、√→对、×→错
  function normalizeJudge(v) {
    if (typeof v === 'boolean') return v ? '对' : '错';
    var s = String(v == null ? '' : v).trim();
    var low = s.toLowerCase();
    if (low === 'true' || low === 't') return '对';
    if (low === 'false' || low === 'f') return '错';
    if (s === '正确' || s === '√' || s === '✓' || s === '✔' || s === '对') return '对';
    if (s === '错误' || s === '×' || s === '✗' || s === '✘' || s === '错') return '错';
    return s;
  }

  // 填空题：全角转半角（NFKC）、转小写、去所有空白与标点
  function normalizeFill(v) {
    var s = String(v == null ? '' : v);
    if (typeof s.normalize === 'function') {
      try { s = s.normalize('NFKC'); } catch (e) { /* ignore */ }
    }
    s = s.toLowerCase();
    try {
      s = s.replace(/[\s\p{P}\p{S}]+/gu, '');
    } catch (e) {
      s = s.replace(/[\s.,;:!?，。；：！？、"'“”‘’()（）\[\]{}<>《》【】\-_+=/\\|~`@#$%^&*]/g, '');
    }
    return s;
  }

  function gradeAnswer(q, response) {
    if (!q) return false;
    var type = q.type;
    var ans = q.answer == null ? '' : q.answer;
    if (type === 'single') {
      return String(response == null ? '' : response).trim().toUpperCase() === String(ans).trim().toUpperCase();
    }
    if (type === 'multiple') {
      var got = normalizeMultiple(response);
      return got !== '' && got === normalizeMultiple(ans);
    }
    if (type === 'judge') {
      return normalizeJudge(response) === normalizeJudge(ans);
    }
    if (type === 'fill') {
      var norm = normalizeFill(response);
      if (!norm) return false;
      var candidates = String(ans).split('|');
      for (var i = 0; i < candidates.length; i++) {
        var c = normalizeFill(candidates[i]);
        if (c && c === norm) return true;
      }
      return false;
    }
    return String(response == null ? '' : response).trim().toUpperCase() === String(ans).trim().toUpperCase();
  }

  /* ---------- 掌握度算法 ---------- */

  function kpMastery(attempts, totalInKp) {
    var list = Array.isArray(attempts) ? attempts : [];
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
        var id = String(a.qid);
        if (!seen[id]) { seen[id] = 1; distinctCorrect++; }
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

  /* ---------- 随机 / 选项乱序 ---------- */

  function shuffle(arr, rng) {
    var a = Array.isArray(arr) ? arr.slice() : [];
    var r = typeof rng === 'function' ? rng : Math.random;
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(r() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function makeOptionOrder(n, rng) {
    var idx = [];
    for (var i = 0; i < n; i++) idx.push(i);
    return shuffle(idx, rng);
  }

  // order[i] = 新位置 i 上显示的原始选项下标；返回克隆题（重排选项并重映射答案字母）
  function applyOptionOrder(q, order) {
    if (!q || !Array.isArray(q.options) || !Array.isArray(order) || order.length !== q.options.length) return q;
    var newOpts = order.map(function (i) { return q.options[i]; });
    var copy = {};
    for (var k in q) { if (Object.prototype.hasOwnProperty.call(q, k)) copy[k] = q[k]; }
    copy.options = newOpts;
    if (q.type === 'single' || q.type === 'multiple') {
      var ans = normalizeMultiple(q.answer);
      var newAns = [];
      for (var pos = 0; pos < order.length; pos++) {
        var origLetter = String.fromCharCode(65 + order[pos]);
        if (ans.indexOf(origLetter) >= 0) newAns.push(String.fromCharCode(65 + pos));
      }
      copy.answer = newAns.sort().join('');
    }
    return copy;
  }

  /* ---------- 组卷 ---------- */

  function uniqueById(list) {
    var seen = {}, out = [];
    for (var i = 0; i < list.length; i++) {
      var q = list[i];
      if (!q) continue;
      var id = String(q.id);
      if (seen[id]) continue;
      seen[id] = 1;
      out.push(q);
    }
    return out;
  }

  function filterPracticePool(questions, opts) {
    var list = Array.isArray(questions) ? questions.filter(Boolean) : [];
    var kp = opts && opts.kp;
    if (kp && (kp.subject || kp.knowledgePoint)) {
      list = list.filter(function (q) {
        if (kp.subject && q.subject !== kp.subject) return false;
        if (kp.knowledgePoint && q.knowledgePoint !== kp.knowledgePoint) return false;
        return true;
      });
    }
    if (opts && Array.isArray(opts.subjects) && opts.subjects.length) {
      var ss = {};
      opts.subjects.forEach(function (s) { ss[s] = 1; });
      list = list.filter(function (q) { return !!ss[q.subject]; });
    }
    if (opts && Array.isArray(opts.chapters) && opts.chapters.length) {
      var cs = {};
      opts.chapters.forEach(function (c) { cs[c] = 1; });
      list = list.filter(function (q) { return !!cs[q.chapter]; });
    }
    return list;
  }

  // 薄弱强化：掌握度 <60 或未测的知识点，按掌握度升序加权随机
  function selectWeak(list, attempts) {
    var stats = computeKpStats(list, attempts);
    var byKey = {};
    stats.forEach(function (s) { byKey[s.key] = s; });
    var candidates = stats.filter(function (s) { return s.mastery === null || s.mastery < 60; });
    if (!candidates.length) candidates = stats.slice();
    candidates.sort(function (a, b) {
      var ma = a.mastery === null ? -1 : a.mastery;
      var mb = b.mastery === null ? -1 : b.mastery;
      if (ma !== mb) return ma - mb;
      return 0;
    });
    var weightByKey = {};
    candidates.forEach(function (s, idx) { weightByKey[s.key] = candidates.length - idx; });

    var pool = list.filter(function (q) { return weightByKey[kpKey(q.subject, q.knowledgePoint)] !== undefined; });
    var rest = list.filter(function (q) { return weightByKey[kpKey(q.subject, q.knowledgePoint)] === undefined; });
    var picked = [];
    var remaining = pool.slice();
    while (remaining.length) {
      var total = 0;
      var weights = remaining.map(function (q) {
        var w = weightByKey[kpKey(q.subject, q.knowledgePoint)] || 1;
        total += w;
        return w;
      });
      var r = Math.random() * total;
      var acc = 0, chosen = remaining.length - 1;
      for (var i = 0; i < remaining.length; i++) {
        acc += weights[i];
        if (r <= acc) { chosen = i; break; }
      }
      picked.push(remaining[chosen]);
      remaining.splice(chosen, 1);
    }
    return picked.concat(shuffle(rest));
  }

  function buildPracticePaper(questions, opts, state) {
    opts = opts || {};
    state = state || {};
    var list = filterPracticePool(questions, opts);
    var attempts = Array.isArray(state.attempts) ? state.attempts : [];
    var mode = opts.mode || 'sequential';
    var selected;

    if (mode === 'wrong') {
      var wrong = state.wrong || {};
      selected = shuffle(list.filter(function (q) { return !!wrong[String(q.id)]; }));
    } else if (mode === 'favorite') {
      var fav = state.favorites || {};
      selected = shuffle(list.filter(function (q) { return !!fav[String(q.id)]; }));
    } else if (mode === 'unseen') {
      var answered = {};
      attempts.forEach(function (a) { if (a) answered[String(a.qid)] = 1; });
      selected = shuffle(list.filter(function (q) { return !answered[String(q.id)]; }));
    } else if (mode === 'weak') {
      selected = selectWeak(list, attempts);
    } else if (mode === 'sequential') {
      selected = list.slice();
    } else { // random / kp / 其他
      selected = shuffle(list);
    }

    selected = uniqueById(selected);
    var count = opts.count;
    if (typeof count === 'number' && count > 0) selected = selected.slice(0, count);

    if (opts.shuffleOptions) {
      selected = selected.map(function (q) {
        if ((q.type === 'single' || q.type === 'multiple') && Array.isArray(q.options) && q.options.length > 1) {
          var order = makeOptionOrder(q.options.length);
          var clone = applyOptionOrder(q, order);
          clone._optionOrder = order;
          return clone;
        }
        return q;
      });
    }
    return selected;
  }

  function buildAssessmentPaper(questions, state, opts) {
    opts = opts || {};
    state = state || {};
    var max = typeof opts.max === 'number' && opts.max > 0 ? opts.max : 30;
    var all = (Array.isArray(questions) ? questions : []).filter(Boolean);
    if (opts.subject && opts.subject !== 'all' && opts.subject !== '全科') {
      all = all.filter(function (q) { return q.subject === opts.subject; });
    }
    var attempts = Array.isArray(state.attempts) ? state.attempts : [];

    var groups = {}, order = [];
    all.forEach(function (q, idx) {
      var key = kpKey(q.subject, q.knowledgePoint);
      if (!groups[key]) {
        groups[key] = { key: key, subject: q.subject, kp: q.knowledgePoint, qs: [], order: order.length };
        order.push(key);
      }
      groups[key].qs.push({ q: q, idx: idx });
    });

    var attemptCount = {};
    attempts.forEach(function (a) { if (a) attemptCount[String(a.qid)] = (attemptCount[String(a.qid)] || 0) + 1; });
    var statMap = {};
    computeKpStats(all, attempts).forEach(function (k) { statMap[k.key] = k; });

    var gs = order.map(function (key) {
      var g = groups[key];
      var stat = statMap[key];
      var qs = g.qs.slice().sort(function (a, b) {
        var ca = attemptCount[String(a.q.id)] || 0;
        var cb = attemptCount[String(b.q.id)] || 0;
        if (ca !== cb) return ca - cb;
        return a.idx - b.idx;
      }).map(function (x) { return x.q; });
      return {
        key: key,
        mastery: stat ? stat.mastery : null,
        order: g.order,
        qs: qs,
        picked: 0
      };
    });

    // 未测(-1)与薄弱优先
    gs.sort(function (a, b) {
      var ma = a.mastery === null ? -1 : a.mastery;
      var mb = b.mastery === null ? -1 : b.mastery;
      if (ma !== mb) return ma - mb;
      return a.order - b.order;
    });

    var picked = [], seen = {}, progress = true;
    while (picked.length < max && progress) {
      progress = false;
      for (var i = 0; i < gs.length && picked.length < max; i++) {
        var g = gs[i];
        var limit = Math.min(2, g.qs.length);
        while (g.picked < limit) {
          var q = g.qs[g.picked];
          g.picked++;
          if (!seen[String(q.id)]) {
            seen[String(q.id)] = 1;
            picked.push(q);
            progress = true;
            break;
          }
        }
      }
    }
    return shuffle(picked);
  }

  /* ---------- 统计 ---------- */

  function sortByTs(attempts) {
    return (Array.isArray(attempts) ? attempts.filter(Boolean) : []).slice().sort(function (a, b) {
      return (a.ts || 0) - (b.ts || 0);
    });
  }

  function computeKpStats(questions, attempts) {
    var qs = Array.isArray(questions) ? questions.filter(Boolean) : [];
    var atts = sortByTs(attempts);
    var order = [], map = {}, qKp = {};
    qs.forEach(function (q) {
      var key = kpKey(q.subject, q.knowledgePoint);
      qKp[String(q.id)] = key;
      if (!map[key]) {
        map[key] = { key: key, subject: q.subject, knowledgePoint: q.knowledgePoint, total: 0, atts: [] };
        order.push(key);
      }
      map[key].total++;
    });
    atts.forEach(function (a) {
      var key = qKp[String(a.qid)];
      if (key && map[key]) map[key].atts.push(a);
    });
    return order.map(function (key) {
      var g = map[key];
      var m = kpMastery(g.atts, g.total);
      var correct = 0;
      for (var i = 0; i < g.atts.length; i++) if (g.atts[i].correct === true) correct++;
      return {
        key: key,
        subject: g.subject,
        knowledgePoint: g.knowledgePoint,
        total: g.total,
        attempts: m.n,
        correct: correct,
        accuracy: m.accuracy,
        recentAccuracy: m.recentAccuracy,
        streak: m.streak,
        coverage: m.coverage,
        mastery: m.mastery,
        level: m.level
      };
    });
  }

  function computeSubjectStats(questions, attempts) {
    var qs = Array.isArray(questions) ? questions.filter(Boolean) : [];
    var atts = sortByTs(attempts);
    var subjectOrder = [], subj = {}, qSubject = {};

    qs.forEach(function (q) {
      var s = q.subject == null || q.subject === '' ? '未分类' : String(q.subject);
      qSubject[String(q.id)] = s;
      if (!subj[s]) {
        subj[s] = { subject: s, totalQuestions: 0, kpKeys: {}, kpList: [] };
        subjectOrder.push(s);
      }
      subj[s].totalQuestions++;
      var key = kpKey(q.subject, q.knowledgePoint);
      if (!subj[s].kpKeys[key]) { subj[s].kpKeys[key] = 1; subj[s].kpList.push(key); }
    });

    var bySubj = {}, answered = {};
    atts.forEach(function (a) {
      var s = qSubject[String(a.qid)];
      if (!s || !subj[s]) return;
      if (!bySubj[s]) bySubj[s] = [];
      bySubj[s].push(a);
      if (!answered[s]) answered[s] = {};
      answered[s][String(a.qid)] = 1;
    });

    return subjectOrder.map(function (s) {
      var g = subj[s];
      var sq = qs.filter(function (q) {
        var name = q.subject == null || q.subject === '' ? '未分类' : String(q.subject);
        return name === s;
      });
      var kpStats = computeKpStats(sq, atts);
      var measured = kpStats.filter(function (k) { return k.attempts > 0 && k.mastery !== null; });
      var mastery = null;
      if (measured.length) {
        var sum = 0;
        measured.forEach(function (k) { sum += k.mastery; });
        mastery = sum / measured.length;
      }
      var sa = bySubj[s] || [];
      var correct = 0;
      for (var i = 0; i < sa.length; i++) if (sa[i].correct === true) correct++;
      return {
        subject: s,
        totalQuestions: g.totalQuestions,
        kps: g.kpList.length,
        measuredKps: measured.length,
        mastery: mastery,
        accuracy: sa.length ? correct / sa.length : 0,
        answeredQuestions: Object.keys(answered[s] || {}).length
      };
    });
  }

  /* ---------- 学习天数 ---------- */

  function calcStreakDays(attempts, now) {
    var daySet = {};
    (Array.isArray(attempts) ? attempts : []).forEach(function (a) {
      if (a && a.ts) daySet[dayKey(a.ts)] = 1;
    });
    var d = new Date(now == null ? Date.now() : now);
    d.setHours(0, 0, 0, 0);
    if (!daySet[dayKey(d.getTime())]) {
      d.setDate(d.getDate() - 1);
      if (!daySet[dayKey(d.getTime())]) return 0;
    }
    var count = 0;
    while (daySet[dayKey(d.getTime())]) {
      count++;
      d.setDate(d.getDate() - 1);
    }
    return count;
  }

  var api = {
    LEVELS: LEVELS,
    LEVEL_LABELS: LEVEL_LABELS,
    kpKey: kpKey,
    levelOf: levelOf,
    dayKey: dayKey,
    normalizeMultiple: normalizeMultiple,
    normalizeJudge: normalizeJudge,
    normalizeFill: normalizeFill,
    gradeAnswer: gradeAnswer,
    kpMastery: kpMastery,
    shuffle: shuffle,
    makeOptionOrder: makeOptionOrder,
    applyOptionOrder: applyOptionOrder,
    buildPracticePaper: buildPracticePaper,
    buildAssessmentPaper: buildAssessmentPaper,
    computeKpStats: computeKpStats,
    computeSubjectStats: computeSubjectStats,
    calcStreakDays: calcStreakDays
  };

  if (global) global.QuizCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
