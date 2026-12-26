/* 齿间刷题 · 安卓 JS 桥模拟测试（Playwright + 本机 Chrome，file:// 打开网页版）
 * 运行：node tools/qa/android_bridge_sim.cjs
 * 覆盖：有桥导出（saveFile 调用/文件名/内容/不走 Blob/toast）、saveFile 返回 error、saveFile 抛异常、无桥时仍走 Blob 下载。
 */
'use strict';

const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..', '..');
const PAGE = path.join(ROOT, '刷题软件', 'index.html');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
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

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);

  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });
  let downloads = 0;
  page.on('download', () => { downloads++; });

  // 模拟安卓 WebView 注入的 JS 桥
  await page.addInitScript(() => {
    window.__calls = [];
    window.AndroidApp = { saveFile: (n, c) => { window.__calls.push({ n, c }); return 'ok:/Download/齿间刷题/' + n; } };
  });

  const url = pathToFileURL(PAGE).href;
  await page.goto(url);
  await page.evaluate(() => { try { localStorage.removeItem('cjq_state_v1'); } catch (e) { /* ignore */ } });
  await page.reload();
  await page.waitForSelector('[data-testid="home"]');

  // 先答一道题，保证导出的 attempts 非空
  await page.click('[data-act="quick-practice"]');
  await page.waitForSelector('[data-testid="practice-setup"]');
  await page.click('[data-act="pr-start"]');
  await page.waitForSelector('[data-testid="practice-session"]');
  const fill = page.locator('#fill-input');
  if (await fill.count()) {
    await fill.fill('测试答案');
    await page.click('[data-act="submit"]');
  } else {
    await page.locator('.opts .opt').first().click();
    if (!(await page.locator('[data-testid="feedback"]').count())) await page.click('[data-act="submit"]');
  }
  await page.waitForSelector('[data-testid="feedback"]');
  await page.click('[data-act="exit-session"]');
  await page.waitForSelector('[data-testid="home"]');

  // 我的 → 导出学习数据
  await page.click('a.side-link[href="#me"]');
  await page.waitForSelector('[data-testid="me"]');
  await page.click('[data-testid="me"] [data-act="export-state"]');
  await page.waitForFunction(() => window.__calls && window.__calls.length > 0, null, { timeout: 5000 });

  const saved = await page.evaluate(() => window.__calls[window.__calls.length - 1]);
  const callCount = await page.evaluate(() => window.__calls.length);
  check('AndroidApp.saveFile 被调用 1 次', callCount === 1, 'calls=' + callCount);
  check('导出文件名格式正确', /^齿间刷题-学习数据-\d{8}\.json$/.test(saved.n), saved.n);
  let parsed = null;
  try { parsed = JSON.parse(saved.c); } catch (e) { /* ignore */ }
  check('导出内容是可解析的状态 JSON（含 attempts、无 current）',
    !!parsed && Array.isArray(parsed.attempts) && parsed.attempts.length > 0
      && Array.isArray(parsed.sessions) && !('current' in parsed),
    parsed ? ('attempts=' + parsed.attempts.length + ', sessions=' + parsed.sessions.length + ', chars=' + saved.c.length) : 'JSON.parse 失败');
  check('内容是 2 空格缩进的 JSON 文本', typeof saved.c === 'string' && saved.c.indexOf('\n  "') >= 0);
  check('走桥时未触发浏览器 Blob 下载', downloads === 0, 'downloads=' + downloads);
  const toastText = await page.locator('#toast-root').innerText().catch(() => '');
  check('toast 提示「已导出学习数据 JSON」', toastText.indexOf('已导出学习数据 JSON') >= 0, JSON.stringify(toastText.trim()));

  // 桥返回 error:…
  await page.evaluate(() => { window.AndroidApp.saveFile = () => 'error:磁盘已满'; });
  await page.click('[data-testid="me"] [data-act="export-state"]');
  await page.waitForFunction(() => document.querySelector('#toast-root').innerText.indexOf('导出失败') >= 0, null, { timeout: 5000 });
  const toastErr = await page.locator('#toast-root').innerText();
  check('saveFile 返回 error:… → toast 提示导出失败', toastErr.indexOf('导出失败') >= 0, JSON.stringify(toastErr.trim().slice(0, 80)));

  // 桥抛异常
  await page.evaluate(() => { window.AndroidApp.saveFile = () => { throw new Error('boom'); }; });
  await page.click('[data-testid="me"] [data-act="export-state"]');
  await page.waitForFunction(() => (document.querySelector('#toast-root').innerText.match(/导出失败/g) || []).length >= 2, null, { timeout: 5000 });
  const toastErr2 = await page.locator('#toast-root').innerText();
  check('saveFile 抛异常被捕获 → toast 导出失败、无未捕获异常',
    (toastErr2.match(/导出失败/g) || []).length >= 2 && errors.length === 0, JSON.stringify(toastErr2.trim().slice(0, 80)));

  // 无桥（桌面浏览器）仍走 Blob 下载
  await page.evaluate(() => { delete window.AndroidApp; });
  const dlPromise = page.waitForEvent('download', { timeout: 5000 }).catch(() => null);
  await page.click('[data-testid="me"] [data-act="export-state"]');
  const dl = await dlPromise;
  check('无桥时仍走 Blob 下载（桌面行为不变）', !!dl, dl ? dl.suggestedFilename() : 'no download event');

  check('无 console error / pageerror', errors.length === 0, errors.join(' | '));

  await browser.close();
  console.log('RESULT: ' + (failed === 0 ? 'PASS' : ('FAIL (' + failed + ')')));
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => {
  console.error('FATAL ' + (e && e.stack || e));
  process.exit(2);
});
