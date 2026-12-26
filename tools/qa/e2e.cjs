/* 齿间刷题 · Playwright 端到端测试（本机 Chrome，file:// 打开）
 * 运行：node tools/qa/e2e.cjs
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..', '..');
const APP = path.join(ROOT, '刷题软件', 'index.html');
const SHOTS = path.join(ROOT, 'docs', 'screenshots');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const KEY = 'cjq_state_v1';

const steps = [];
let failed = 0;

function check(name, cond, detail) {
  if (cond) {
    steps.push({ name, ok: true });
    console.log('PASS  ' + name + (detail ? '  — ' + detail : ''));
  } else {
    steps.push({ name, ok: false });
    failed++;
    console.log('FAIL  ' + name + (detail ? '  — ' + detail : ''));
    throw new Error('断言失败: ' + name + (detail ? ' — ' + detail : ''));
  }
}

async function answerPracticeQuestion(page) {
  if (await page.locator('[data-testid="feedback"]').count()) return;
  const fill = page.locator('#fill-input');
  if (await fill.count()) {
    await fill.fill('测试答案');
    await page.click('[data-act="submit"]');
  } else if (await page.locator('.opts.multi').count()) {
    const opts = page.locator('.opts .opt');
    await opts.nth(0).click();
    if ((await opts.count()) > 1) await opts.nth(1).click();
    await page.click('[data-act="submit"]');
  } else {
    await page.locator('.opts .opt').first().click();
    if (!(await page.locator('[data-testid="feedback"]').count())) {
      await page.click('[data-act="submit"]');
    }
  }
  await page.waitForSelector('[data-testid="feedback"]', { timeout: 5000 });
}

async function finishPracticeLike(page, resultTestId, shotPath) {
  const maxSteps = 60;
  for (let i = 0; i < maxSteps; i++) {
    if (await page.locator('[data-testid="' + resultTestId + '"]').count()) return;
    await answerPracticeQuestion(page);
    if (shotPath && i === 0) {
      await page.screenshot({ path: shotPath, fullPage: false });
      steps.push({ name: '截图 ' + path.basename(shotPath), ok: true });
      console.log('SHOT  ' + path.basename(shotPath));
    }
    await page.click('[data-act="next"]');
    await page.waitForTimeout(80);
  }
  throw new Error('未能在限定步数内完成 ' + resultTestId);
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const consoleErrors = [];
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', (err) => consoleErrors.push('PAGEERROR: ' + err.message));

  const url = pathToFileURL(APP).href;

  try {
    /* ---------- 0. 清空旧数据并首次加载 ---------- */
    await page.goto(url);
    await page.evaluate((k) => { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }, KEY);
    await page.reload();
    await page.waitForSelector('[data-testid="home"]');
    check('首页加载（空数据）', (await page.locator('[data-testid="home"]').count()) === 1);
    const homeText = await page.locator('[data-testid="home"]').innerText();
    check('首页显示软件名与统计卡', homeText.includes('齿间刷题') && homeText.includes('已练题数') && homeText.includes('连续学习'));
    await page.screenshot({ path: path.join(SHOTS, 'home.png'), fullPage: true });
    console.log('SHOT  home.png');

    /* ---------- 1. 练习：开始 → 答题 → 判题 → 结束页 ---------- */
    await page.click('[data-act="quick-practice"]');
    await page.waitForSelector('[data-testid="practice-setup"]');
    await page.click('[data-act="pr-start"]');
    await page.waitForSelector('[data-testid="practice-session"]');
    check('开始练习进入答题视图', (await page.locator('.q-stem').count()) === 1);
    await finishPracticeLike(page, 'practice-result', path.join(SHOTS, 'practice.png'));
    await page.waitForSelector('[data-testid="practice-result"]');
    const prText = await page.locator('[data-testid="practice-result"]').innerText();
    check('练习结束页展示统计与掌握度变化', prText.includes('练习完成') && prText.includes('正确率') && prText.includes('知识点掌握度变化'));
    console.log('SHOT  practice.png');

    /* ---------- 2. 未完成练习：退出保存 → 刷新 → 续做 → 放弃 ---------- */
    await page.click('[data-testid="practice-result"] [data-act="go-home"]');
    await page.waitForSelector('[data-testid="home"]');
    await page.click('a.side-link[href="#practice"]');
    await page.waitForSelector('[data-testid="practice-setup"]');
    await page.click('[data-act="pr-start"]');
    await page.waitForSelector('[data-testid="practice-session"]');
    await answerPracticeQuestion(page);
    await page.click('[data-act="next"]');
    await page.waitForTimeout(120);
    await page.click('[data-act="exit-session"]');
    await page.waitForSelector('[data-testid="home"]');
    await page.waitForSelector('[data-testid="resume-banner"]');
    check('退出后首页出现「继续上次」', (await page.locator('[data-testid="resume-banner"]').count()) === 1);
    await page.reload();
    await page.waitForSelector('[data-testid="home"]');
    check('刷新后「继续上次」仍在', (await page.locator('[data-testid="resume-banner"]').count()) === 1);
    await page.click('[data-act="continue-current"]');
    await page.waitForSelector('[data-testid="practice-session"]');
    const prog = (await page.locator('.session-stat b').first().innerText()).trim();
    check('续做定位到第 2 题', prog.indexOf('2 /') === 0, prog);
    await page.click('[data-act="exit-session"]');
    await page.waitForSelector('[data-testid="home"]');
    await page.click('[data-act="discard-current"]');
    await page.waitForSelector('[data-act="discard-confirm"]');
    await page.click('[data-act="discard-confirm"]');
    await page.waitForTimeout(120);
    check('放弃后不再显示继续横幅', (await page.locator('[data-testid="resume-banner"]').count()) === 0);

    /* ---------- 3. 掌握度测评 → 报告 ---------- */
    await page.click('[data-act="quick-assess"]');
    await page.waitForSelector('[data-testid="assess-setup"]');
    const asSetupText = await page.locator('[data-testid="assess-setup"]').innerText();
    check('测评设置页说明计入掌握度', asSetupText.includes('测评结果计入掌握度'));
    await page.click('[data-act="as-start"]');
    await page.waitForSelector('[data-testid="practice-session"]');
    await finishPracticeLike(page, 'assess-report', null);
    await page.waitForSelector('[data-testid="assess-report"]');
    const arText = await page.locator('[data-testid="assess-report"]').innerText();
    check('测评报告包含正确率/覆盖知识点/最薄弱 8 个', arText.includes('测评报告') && arText.includes('覆盖知识点') && arText.includes('最薄弱的 8 个知识点'));
    check('测评报告含专项练习按钮', (await page.locator('[data-testid="assess-report"] [data-act="kp-practice"]').count()) > 0);
    await page.screenshot({ path: path.join(SHOTS, 'assess-report.png'), fullPage: true });
    console.log('SHOT  assess-report.png');

    /* ---------- 4. 考试 → 交卷 → 成绩 ---------- */
    await page.click('[data-testid="assess-report"] [data-act="go-home"]');
    await page.waitForSelector('[data-testid="home"]');
    await page.click('[data-act="quick-exam"]');
    await page.waitForSelector('[data-testid="exam-setup"]');
    await page.click('[data-act="ex-start"]');
    await page.waitForSelector('[data-testid="exam-session"]');
    check('考试倒计时显示', /^\d{2}:\d{2}/.test((await page.locator('#exam-timer').innerText()).trim()), await page.locator('#exam-timer').innerText());
    const t1 = (await page.locator('#exam-timer').innerText()).trim();
    await page.waitForTimeout(1300);
    const t2 = (await page.locator('#exam-timer').innerText()).trim();
    check('考试倒计时在走', t1 !== t2, t1 + ' → ' + t2);
    for (let i = 0; i < 3; i++) {
      const fill = page.locator('#exam-fill-input');
      if (await fill.count()) await fill.fill('测试');
      else await page.locator('.opts .opt').first().click();
      await page.waitForTimeout(60);
      await page.click('[data-act="exam-next"]');
      await page.waitForTimeout(60);
    }
    await page.click('[data-act="exam-goto"][data-idx="0"]');
    await page.waitForTimeout(100);
    check('答题卡可跳转', (await page.locator('.q-no').innerText()).includes('第 1 题'));
    await page.click('[data-act="exam-submit"]');
    await page.waitForSelector('[data-act="exam-submit-confirm"]');
    await page.click('[data-act="exam-submit-confirm"]');
    await page.waitForSelector('[data-testid="exam-result"]');
    const erText = await page.locator('[data-testid="exam-result"]').innerText();
    check('考试结果展示得分/正确数/学科汇总/错题', erText.includes('得分') && erText.includes('按学科汇总') && erText.includes('错题'));
    await page.screenshot({ path: path.join(SHOTS, 'exam-result.png'), fullPage: true });
    console.log('SHOT  exam-result.png');
    if (await page.locator('[data-act="exam-wrong-only"]').count()) {
      await page.locator('[data-act="exam-wrong-only"]').first().click();
      await page.waitForSelector('[data-testid="exam-wrong-review"]');
      await page.click('[data-act="exam-back-result"]');
      await page.waitForSelector('[data-testid="exam-result"]');
      check('只看错题 / 返回成绩切换正常', true);
    }

    /* ---------- 5. 分析页 ---------- */
    await page.click('a.side-link[href="#analysis"]');
    await page.waitForSelector('[data-testid="analysis"]');
    const anText = await page.locator('[data-testid="analysis"]').innerText();
    check('分析页渲染总览与图表', anText.includes('累计答题') && anText.includes('最近 7 天答题') && anText.includes('各学科掌握度'));
    check('分析页 SVG 图表存在', (await page.locator('[data-testid="analysis"] svg.chart-svg').count()) >= 1);
    // 展开学科知识点
    if (await page.locator('[data-act="toggle-subject"]').count()) {
      await page.locator('[data-act="toggle-subject"]').first().click();
      await page.waitForTimeout(120);
      check('学科卡片可展开知识点列表', (await page.locator('.kp-row').count()) > 0);
    }
    await page.screenshot({ path: path.join(SHOTS, 'analysis.png'), fullPage: true });
    console.log('SHOT  analysis.png');

    /* ---------- 6. 题库：搜索 / 截图 / 导入自定义题库 ---------- */
    await page.click('a.side-link[href="#bank"]');
    await page.waitForSelector('[data-testid="bank"]');
    await page.waitForSelector('.bank-row');
    const rowsBefore = await page.locator('.bank-row').count();
    await page.screenshot({ path: path.join(SHOTS, 'bank.png'), fullPage: true });
    console.log('SHOT  bank.png');
    await page.fill('#bank-search', 'Black');
    await page.waitForTimeout(180);
    const rowsAfter = await page.locator('.bank-row').count();
    check('题库搜索过滤生效', rowsAfter > 0 && rowsAfter < rowsBefore, rowsBefore + ' → ' + rowsAfter);
    await page.fill('#bank-search', '');
    await page.waitForTimeout(120);
    await page.click('[data-act="bank-flag"][data-flag="wrong"]');
    await page.waitForTimeout(150);
    const wrongRows = await page.locator('.bank-row').count();
    check('题库「错题本」筛选有内容', wrongRows > 0, 'rows=' + wrongRows);
    await page.click('[data-act="bank-flag"][data-flag=""]');
    await page.waitForTimeout(150);

    const importPath = path.join(os.tmpdir(), 'cjq-import-test.json');
    fs.writeFileSync(importPath, JSON.stringify({
      questions: [
        {
          id: 'custom-0001', type: 'single', stem: '【导入测试】以下哪项属于自定义题库单选题？',
          options: ['选项甲', '选项乙', '选项丙', '选项丁'], answer: 'B',
          explanation: '导入测试题解析，用于验证自定义题库导入功能。', subject: '自定义测试学科',
          chapter: '测试章节', knowledgePoint: '导入测试知识点', difficulty: 2, source: 'e2e'
        },
        {
          id: 'custom-0002', type: 'judge', stem: '【导入测试】判断题：自定义题库导入后立即生效。',
          answer: '对', explanation: '导入后立即生效。', subject: '自定义测试学科',
          chapter: '测试章节', knowledgePoint: '导入测试知识点', difficulty: 1, source: 'e2e'
        },
        {
          id: 'custom-0003', type: 'fill', stem: '【导入测试】填空：___(填"导入")',
          answer: '导入', explanation: '填空题导入测试。', subject: '自定义测试学科',
          chapter: '测试章节', knowledgePoint: '导入测试知识点', difficulty: 1, source: 'e2e'
        }
      ]
    }), 'utf8');
    await page.setInputFiles('#bank-import-file', importPath);
    await page.waitForSelector('.modal-title');
    const modalText = await page.locator('.modal').innerText();
    check('导入自定义题库成功 3 题', modalText.includes('成功导入') && modalText.includes('3'), modalText.split('\n')[0]);
    await page.click('.modal [data-act="modal-close"]');
    await page.waitForTimeout(150);
    const bankText = await page.locator('[data-testid="bank"]').innerText();
    check('导入后题库总量增加（自定义 3 题）', bankText.includes('自定义 3 题'));
    // 题目详情弹层
    await page.locator('.bank-row').first().click();
    await page.waitForSelector('.detail-stem');
    check('题目详情弹层打开', (await page.locator('.detail-stem').count()) === 1);
    await page.locator('.modal [data-act="modal-close"]').first().click();
    await page.waitForTimeout(100);

    /* ---------- 7. 我的：截图 + 导出学习数据（下载事件） ---------- */
    await page.click('a.side-link[href="#me"]');
    await page.waitForSelector('[data-testid="me"]');
    await page.screenshot({ path: path.join(SHOTS, 'me.png'), fullPage: true });
    console.log('SHOT  me.png');
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 8000 }),
      page.click('[data-testid="me"] [data-act="export-state"]')
    ]);
    const dlName = download.suggestedFilename();
    const dlPath = path.join(os.tmpdir(), dlName);
    await download.saveAs(dlPath);
    const exported = JSON.parse(fs.readFileSync(dlPath, 'utf8'));
    check('导出学习数据触发下载', /^齿间刷题-学习数据-\d{8}\.json$/.test(dlName), dlName);
    check('导出 JSON 含 attempts/sessions 且不含 current', Array.isArray(exported.attempts) && exported.attempts.length > 0 && Array.isArray(exported.sessions) && !('current' in exported), 'attempts=' + exported.attempts.length);

    /* ---------- 7.5 导入学习数据（用导出的文件覆盖恢复） ---------- */
    await page.setInputFiles('#state-import-file', dlPath);
    await page.waitForSelector('[data-act="import-state-confirm"]');
    await page.click('[data-act="import-state-confirm"]');
    await page.waitForSelector('[data-testid="home"]');
    const afterImport = await page.evaluate((k) => {
      const s = JSON.parse(localStorage.getItem(k) || '{}');
      return { attempts: (s.attempts || []).length, custom: (s.customQuestions || []).length };
    }, KEY);
    check('导入学习数据恢复成功', afterImport.attempts === exported.attempts.length && afterImport.custom === 3, JSON.stringify(afterImport));
    await page.click('a.side-link[href="#me"]');
    await page.waitForSelector('[data-testid="me"]');

    /* ---------- 8. 刷新后 localStorage 数据仍在 ---------- */
    await page.reload();
    await page.waitForSelector('[data-testid="me"]');
    const ls = await page.evaluate((k) => {
      const raw = localStorage.getItem(k);
      if (!raw) return null;
      const s = JSON.parse(raw);
      return { attempts: s.attempts.length, sessions: s.sessions.length, custom: (s.customQuestions || []).length, favorites: Object.keys(s.favorites || {}).length };
    }, KEY);
    check('刷新后 localStorage 数据仍在', !!ls && ls.attempts > 0 && ls.sessions >= 3 && ls.custom === 3, JSON.stringify(ls));
    await page.click('a.side-link[href="#home"]');
    await page.waitForSelector('[data-testid="home"]');
    const homeText2 = await page.locator('[data-testid="home"]').innerText();
    check('刷新后首页统计数据恢复', homeText2.includes('已练题数'));

    /* ---------- 9. 移动端响应式（<860px 底部导航） ---------- */
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await page.waitForSelector('[data-testid="home"]');
    const navDisplay = await page.evaluate(() => getComputedStyle(document.getElementById('bottom-nav')).display);
    const sideDisplay = await page.evaluate(() => getComputedStyle(document.getElementById('sidebar')).display);
    check('移动端底部导航显示、侧栏隐藏', navDisplay === 'flex' && sideDisplay === 'none', 'bottom=' + navDisplay + ', side=' + sideDisplay);
    await page.screenshot({ path: path.join(SHOTS, 'home-mobile.png'), fullPage: false });
    console.log('SHOT  home-mobile.png');
    await page.setViewportSize({ width: 1440, height: 900 });

    /* ---------- 9.5 设置 / 键盘 / 自动下一题 ---------- */
    await page.click('a.side-link[href="#me"]');
    await page.waitForSelector('[data-testid="me"]');
    await page.click('[data-act="font-size"][data-size="lg"]');
    await page.waitForTimeout(100);
    check('字号设置生效', (await page.getAttribute('html', 'data-font-size')) === 'lg');
    await page.locator('[data-setting="instant"]').click();
    await page.waitForTimeout(80);
    await page.click('a.side-link[href="#practice"]');
    await page.waitForSelector('[data-testid="practice-setup"]');
    await page.click('[data-act="pr-start"]');
    await page.waitForSelector('[data-testid="practice-session"]');
    const isFill = await page.locator('#fill-input').count();
    if (isFill) {
      await page.fill('#fill-input', '测试答案');
      await page.keyboard.press('Enter');
      await page.waitForSelector('[data-testid="feedback"]');
      check('填空输入 + Enter 提交判题', true);
    } else {
      await page.keyboard.press('1');
      await page.waitForTimeout(120);
      check('即时判题关闭：选择后不立即判题', (await page.locator('[data-testid="feedback"]').count()) === 0);
      await page.keyboard.press('Enter');
      await page.waitForSelector('[data-testid="feedback"]');
      check('键盘 1 选择 + Enter 提交判题', (await page.locator('[data-testid="feedback"]').count()) === 1);
    }
    await page.keyboard.press('Enter');
    await page.waitForTimeout(160);
    check('Enter 进入下一题', (await page.locator('.q-no').innerText()).includes('第 2 题'));
    await page.click('[data-act="exit-session"]');
    await page.waitForSelector('[data-testid="home"]');
    await page.click('[data-act="discard-current"]');
    await page.waitForSelector('[data-act="discard-confirm"]');
    await page.click('[data-act="discard-confirm"]');
    await page.waitForTimeout(100);

    await page.click('a.side-link[href="#me"]');
    await page.waitForSelector('[data-testid="me"]');
    await page.locator('[data-setting="instant"]').click();
    await page.locator('[data-setting="autoNext"]').click();
    await page.waitForTimeout(80);
    await page.click('a.side-link[href="#practice"]');
    await page.waitForSelector('[data-testid="practice-setup"]');
    await page.click('[data-act="pr-start"]');
    await page.waitForSelector('[data-testid="practice-session"]');
    const qidNow = await page.getAttribute('.fav-btn', 'data-qid');
    const qinfo = await page.evaluate(({ id, key }) => {
      let qs = (window.QUIZ_BANK.questions || []).slice();
      try {
        const raw = localStorage.getItem(key);
        if (raw) qs = qs.concat(JSON.parse(raw).customQuestions || []);
      } catch (e) { /* ignore */ }
      const q = qs.find((x) => x.id === id);
      return q ? { type: q.type, answer: String(q.answer), options: q.options || [] } : null;
    }, { id: qidNow, key: KEY });
    if (qinfo) {
      if (qinfo.type === 'fill') {
        await page.fill('#fill-input', qinfo.answer.split('|')[0]);
        await page.keyboard.press('Enter');
      } else if (qinfo.type === 'multiple') {
        for (const ch of qinfo.answer) await page.click('.opt[data-opt="' + ch + '"]');
        await page.click('[data-act="submit"]');
      } else {
        await page.click('.opt[data-opt="' + qinfo.answer + '"]');
      }
      await page.waitForSelector('[data-testid="feedback"]');
      check('答对显示「回答正确」', (await page.locator('.feedback.ok').count()) === 1, qinfo.type);
      await page.waitForTimeout(1500);
      check('自动下一题：答对 1 秒后进入第 2 题', (await page.locator('.q-no').innerText()).includes('第 2 题'));
    } else {
      check('读取当前题目信息', false, 'qid=' + qidNow);
    }
    await page.click('[data-act="exit-session"]');
    await page.waitForSelector('[data-testid="home"]');
    await page.click('[data-act="discard-current"]');
    await page.waitForSelector('[data-act="discard-confirm"]');
    await page.click('[data-act="discard-confirm"]');
    await page.waitForTimeout(100);
    await page.click('a.side-link[href="#me"]');
    await page.waitForSelector('[data-testid="me"]');
    await page.locator('[data-setting="autoNext"]').click();
    await page.click('[data-act="font-size"][data-size="md"]');
    await page.waitForTimeout(100);
    check('字号恢复中号', (await page.getAttribute('html', 'data-font-size')) === 'md');

    /* ---------- 9.8 重置学习数据（二次确认） ---------- */
    await page.click('[data-act="reset-state"]');
    await page.waitForSelector('[data-act="reset-confirm-1"]');
    await page.click('[data-act="reset-confirm-1"]');
    await page.waitForSelector('[data-act="reset-confirm-2"]');
    await page.click('[data-act="reset-confirm-2"]');
    await page.waitForSelector('[data-testid="home"]');
    const lsAfterReset = await page.evaluate((k) => {
      const s = JSON.parse(localStorage.getItem(k) || '{}');
      return { attempts: (s.attempts || []).length, sessions: (s.sessions || []).length, custom: (s.customQuestions || []).length };
    }, KEY);
    check('重置学习数据清空记录', lsAfterReset.attempts === 0 && lsAfterReset.sessions === 0 && lsAfterReset.custom === 0, JSON.stringify(lsAfterReset));

    /* ---------- 9.9 考试到点自动交卷（注入已过期 current 后继续） ---------- */
    await page.evaluate((k) => {
      const s = JSON.parse(localStorage.getItem(k) || '{}');
      const bank = window.QUIZ_BANK.questions.slice(0, 3);
      s.current = {
        id: 'e-auto', mode: 'exam', title: '模拟考试 · 自动交卷测试', subject: '全科',
        ids: bank.map((q) => q.id), idx: 0,
        responses: { [bank[0].id]: String(bank[0].answer) },
        startedAt: Date.now() - 60000, examDurationSec: 60, examEndsAt: Date.now() - 1000,
        optionOrders: {}, kpBefore: {}
      };
      localStorage.setItem(k, JSON.stringify(s));
    }, KEY);
    await page.reload();
    await page.waitForSelector('[data-testid="home"]');
    await page.click('[data-act="continue-current"]');
    await page.waitForSelector('[data-testid="exam-result"]');
    const autoText = await page.locator('[data-testid="exam-result"]').innerText();
    check('考试到点自动交卷', autoText.includes('考试时间到') && autoText.includes('已自动交卷'));

    /* ---------- 10. 控制台无错误 ---------- */
    check('全程无 console error / pageerror', consoleErrors.length === 0, consoleErrors.slice(0, 5).join(' | '));

    console.log('\n========================================');
    console.log('e2e 结果: ' + steps.filter((s) => s.ok).length + ' 步通过, ' + failed + ' 步失败');
    console.log('========================================');
  } catch (err) {
    console.log('\nE2E 中断: ' + (err && err.message ? err.message : err));
    if (consoleErrors.length) console.log('console errors: ' + consoleErrors.slice(0, 10).join(' | '));
    failed++;
  } finally {
    // 本机沙箱下 Chrome 进程退出较慢：发 CDP Browser.close 后不等待，直接结束进程
    try {
      const p = context.pages()[0];
      if (p) {
        const cdp = await p.context().newCDPSession(p).catch(() => null);
        if (cdp) await Promise.race([cdp.send('Browser.close').catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
      }
    } catch (e) { /* ignore */ }
    try { browser.close().catch(() => {}); } catch (e) { /* ignore */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  process.exit(failed ? 1 : 0);
})();
