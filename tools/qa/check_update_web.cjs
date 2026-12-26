/* 齿间刷题 · 网页版「检查更新」冒烟测试（Playwright + Chrome，file:// 打开；需要联网）
 * 运行：node tools/qa/check_update_web.cjs
 * 覆盖：有桥（AndroidApp.checkUpdate 被调用）与无桥（fetch update.json → 弹窗）两条路径。
 */
'use strict';

const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..', '..');
const PAGE = path.join(ROOT, '刷题软件', 'index.html');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const { chromium } = require(path.join(ROOT, 'tools', 'qa', 'node_modules', 'playwright'));

// 从网页主脚本读取 APP_VERSION，避免每次升版本号都要改测试
const WEB_DIR = path.join(ROOT, '刷题软件');
const MAIN_JS = require('fs').readdirSync(WEB_DIR).find((n) => n.endsWith('.js') && n !== 'bank.js' && n !== 'core.js');
const APP_VERSION = (/APP_VERSION\s*=\s*'([^']+)'/.exec(require('fs').readFileSync(path.join(WEB_DIR, MAIN_JS), 'utf8')) || [])[1] || '';

let failed = 0;
function check(name, cond, detail) {
  if (cond) console.log('PASS  ' + name + (detail ? '  — ' + detail : ''));
  else { failed++; console.log('FAIL  ' + name + (detail ? '  — ' + detail : '')); }
}

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });

  // ---- 1) 无桥（网页版）：点「检查更新」→ fetch update.json → 弹窗 ----
  await page.goto(pathToFileURL(PAGE).href);
  await page.evaluate(() => { try { localStorage.removeItem('cjq_state_v1'); } catch (e) {} });
  await page.reload();
  await page.waitForSelector('[data-testid="home"]');
  await page.click('.side-link[href="#me"]');
  await page.waitForSelector('[data-testid="me"]');
  const meText = await page.locator('[data-testid="me"]').innerText();
  check('我的页显示版本号 v' + APP_VERSION, !!APP_VERSION && meText.includes('v' + APP_VERSION), (meText.match(/v\d+\.\d+\.\d+/g) || []).join(','));
  check('我的页有「检查更新」按钮', (await page.locator('[data-act="check-update"]').count()) === 1);
  await page.click('[data-act="check-update"]');
  await page.waitForFunction(() => {
    const m = document.querySelector('#modal-root');
    return m && m.classList.contains('open') && /已是最新版本|发现新版本|检查更新失败/.test(m.innerText);
  }, null, { timeout: 15000 });
  const modalText = await page.locator('#modal-root').innerText();
  check('网页版检查更新：弹出「已是最新版本」（线上 update.json 与当前版本一致）', modalText.includes('已是最新版本'), modalText.replace(/\n+/g, ' | ').slice(0, 80));
  await page.screenshot({ path: path.join(ROOT, 'docs', 'screenshots', 'check-update-web.png') });
  check('网页版检查更新全程无 console error', errors.length === 0, errors.join(' | '));
  await context.close();

  // ---- 2) 有桥（安卓 WebView）：点「检查更新」→ 调用 AndroidApp.checkUpdate() ----
  const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const page2 = await ctx2.newPage();
  await page2.addInitScript(() => { window.__called = 0; window.AndroidApp = { checkUpdate: () => { window.__called++; } }; });
  await page2.goto(pathToFileURL(PAGE).href);
  await page2.waitForSelector('[data-testid="home"]');
  await page2.click('.side-link[href="#me"]');
  await page2.waitForSelector('[data-testid="me"]');
  await page2.click('[data-act="check-update"]');
  await page2.waitForTimeout(300);
  const called = await page2.evaluate(() => window.__called);
  check('安卓端（有 AndroidApp 桥）点检查更新 → 调用 AndroidApp.checkUpdate()', called === 1, 'called=' + called);
  await ctx2.close();

  await browser.close();
  console.log('RESULT: ' + (failed === 0 ? 'PASS' : ('FAIL (' + failed + ')')));
  process.exit(failed === 0 ? 0 : 1);
})();
