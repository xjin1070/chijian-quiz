/* 齿间刷题 · 「上一题」导航回归测试（Playwright + 本机 Chrome，file:// 打开）
 * 运行：node tools/qa/prev_nav.cjs
 * 覆盖：练习第 1 题按钮禁用、作答→下一题→上一题回看（保留对错反馈与选项状态）、
 *       ← 键、答案不重复计入 attempts、最后一题往返后仍可「完成练习」、测评模式同样有上一题。
 */
'use strict';

const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..', '..');
const PAGE = path.join(ROOT, '刷题软件', 'index.html');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const KEY = 'cjq_state_v1';
const { chromium } = require(path.join(ROOT, 'tools', 'qa', 'node_modules', 'playwright'));

let failed = 0;
function check(name, cond, detail) {
  if (cond) {
    console.log('PASS  ' + name + (detail ? '  — ' + detail : ''));
  } else {
    failed++;
    console.log('FAIL  ' + name + (detail ? '  — ' + detail : ''));
  }
}

async function answerCurrent(page) {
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
    if (!(await page.locator('[data-testid="feedback"]').count())) await page.click('[data-act="submit"]');
  }
  await page.waitForSelector('[data-testid="feedback"]', { timeout: 5000 });
}

async function qInfo(page) {
  return {
    no: (await page.locator('.q-no').first().innerText()).trim(),
    stem: (await page.locator('.q-stem').first().innerText()).trim(),
    feedback: (await page.locator('[data-testid="feedback"]').count()) > 0,
    prevDisabled: await page.locator('[data-act="prev"]').isDisabled(),
    prevExists: (await page.locator('[data-act="prev"]').count()) > 0
  };
}

async function attemptsCount(page) {
  return page.evaluate((k) => {
    try {
      const s = JSON.parse(localStorage.getItem(k) || '{}');
      return Array.isArray(s.attempts) ? s.attempts.length : 0;
    } catch (e) { return -1; }
  }, KEY);
}

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });

  try {
    const url = pathToFileURL(PAGE).href;
    await page.goto(url);
    await page.evaluate((k) => { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }, KEY);
    await page.reload();
    await page.waitForSelector('[data-testid="home"]');

    /* ---------- 练习模式 ---------- */
    await page.click('.side-link[href="#practice"]');
    await page.waitForSelector('[data-testid="practice-setup"]');
    // 题量选 10，减少运行时间
    const countBtn = page.locator('[data-act="pr-count"][data-count="10"]');
    if (await countBtn.count()) { await countBtn.click(); await page.waitForSelector('[data-testid="practice-setup"]'); }
    await page.click('[data-act="pr-start"]');
    await page.waitForSelector('[data-testid="practice-session"]');

    const q1 = await qInfo(page);
    check('第 1 题有「上一题」按钮且为禁用状态', q1.prevExists && q1.prevDisabled, JSON.stringify({ no: q1.no, disabled: q1.prevDisabled }));
    check('第 1 题无反馈（未作答）', !q1.feedback);
    check('底部提示含「← 上一题」', (await page.locator('.q-footnote').innerText()).includes('← 上一题'));

    await answerCurrent(page);
    const att1 = await attemptsCount(page);
    check('作答第 1 题后 attempts +1', att1 === 1, 'attempts=' + att1);
    await page.click('[data-act="next"]');
    await page.waitForTimeout(60);

    const q2 = await qInfo(page);
    check('进入第 2 题且与第 1 题题干不同', q2.no === '第 2 题' && q2.stem !== q1.stem, q2.no);
    check('第 2 题「上一题」按钮可用', q2.prevExists && !q2.prevDisabled);

    await answerCurrent(page);
    const q2Answered = await qInfo(page);
    check('第 2 题作答后显示反馈', q2Answered.feedback);
    await page.click('[data-act="next"]');
    await page.waitForTimeout(60);

    const q3 = await qInfo(page);
    check('进入第 3 题（未作答）', q3.no === '第 3 题' && !q3.feedback, q3.no);

    // 点「上一题」回到第 2 题：应显示已作答反馈 + 选项禁用
    await page.click('[data-act="prev"]');
    await page.waitForTimeout(60);
    const back2 = await qInfo(page);
    check('点「上一题」回到第 2 题', back2.no === '第 2 题' && back2.stem === q2.stem, back2.no);
    check('回到已答题显示对错反馈与解析', back2.feedback && (await page.locator('[data-testid="feedback"]').innerText()).includes('正确答案'));
    check('回到已答题选项为禁用状态', await page.locator('.opts .opt').first().isDisabled());
    const attAfterBack = await attemptsCount(page);
    check('回看不会新增作答记录', attAfterBack === 2, 'attempts=' + attAfterBack);

    // 键盘 ← 回到第 1 题
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(60);
    const back1 = await qInfo(page);
    check('键盘 ← 回到第 1 题', back1.no === '第 1 题' && back1.stem === q1.stem, back1.no);
    check('第 1 题回看显示反馈', back1.feedback);
    check('回到第 1 题后「上一题」重新禁用', back1.prevDisabled);
    await page.click('[data-act="prev"]', { force: true }).catch(() => {});
    await page.waitForTimeout(40);
    check('禁用状态下点「上一题」不跳转', (await qInfo(page)).no === '第 1 题');

    // 前进回第 3 题：仍为未作答
    await page.click('[data-act="next"]');
    await page.waitForTimeout(50);
    await page.click('[data-act="next"]');
    await page.waitForTimeout(60);
    const q3again = await qInfo(page);
    check('再次前进回到第 3 题，未作答状态保持', q3again.no === '第 3 题' && !q3again.feedback, q3again.no);
    check('回看往返后作答记录仍为 2', (await attemptsCount(page)) === 2);

    // 走到最后一题，验证「完成练习」往返
    const total = 10;
    for (let i = 3; i < total; i++) {
      const info = await qInfo(page);
      if (info.no !== '第 ' + i + ' 题') throw new Error('期望第 ' + i + ' 题，实际 ' + info.no);
      await answerCurrent(page);
      await page.click('[data-act="next"]');
      await page.waitForTimeout(60);
    }
    const lastInfo = await qInfo(page);
    check('到达最后一题（第 ' + total + ' 题）', lastInfo.no === '第 ' + total + ' 题', lastInfo.no);
    await answerCurrent(page);
    const lastBtnText = (await page.locator('[data-act="next"]').innerText()).trim();
    check('最后一题答完按钮为「完成练习」', lastBtnText === '完成练习', lastBtnText);
    // 最后一题点上一题 → 第 9 题，再点下一题回到最后一题
    await page.click('[data-act="prev"]');
    await page.waitForTimeout(60);
    check('最后一题点「上一题」回到第 ' + (total - 1) + ' 题', (await qInfo(page)).no === '第 ' + (total - 1) + ' 题');
    await page.click('[data-act="next"]');
    await page.waitForTimeout(60);
    const lastAgain = await qInfo(page);
    check('再点「下一题」回到最后一题并显示反馈', lastAgain.no === '第 ' + total + ' 题' && lastAgain.feedback);
    await page.click('[data-act="next"]');
    await page.waitForSelector('[data-testid="practice-result"]', { timeout: 5000 });
    check('答完最后一题点「完成练习」进入结束页', (await page.locator('[data-testid="practice-result"]').count()) === 1);
    check('结束页作答数与题量一致', (await attemptsCount(page)) === total, 'attempts=' + (await attemptsCount(page)));

    /* ---------- 测评模式同样有「上一题」 ---------- */
    await page.click('[data-testid="practice-result"] [data-act="go-home"]');
    await page.waitForSelector('[data-testid="home"]');
    await page.click('[data-act="quick-assess"]');
    await page.waitForSelector('[data-testid="assess-setup"]');
    await page.click('[data-act="as-start"]');
    await page.waitForSelector('[data-testid="practice-session"]');
    const a1 = await qInfo(page);
    check('测评第 1 题有「上一题」按钮且禁用', a1.prevExists && a1.prevDisabled);
    await answerCurrent(page);
    await page.click('[data-act="next"]');
    await page.waitForTimeout(60);
    await page.click('[data-act="prev"]');
    await page.waitForTimeout(60);
    const aBack = await qInfo(page);
    check('测评模式点「上一题」可回看并显示反馈', aBack.no === '第 1 题' && aBack.feedback, aBack.no);

    check('全程无 console error / pageerror', errors.length === 0, errors.join(' | '));
  } catch (e) {
    failed++;
    console.log('FATAL ' + (e && e.stack || e));
  }

  await browser.close();
  console.log('RESULT: ' + (failed === 0 ? 'PASS' : ('FAIL (' + failed + ')')));
  process.exit(failed === 0 ? 0 : 1);
})();
