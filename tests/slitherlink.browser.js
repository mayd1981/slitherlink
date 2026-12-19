'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const vm = require('node:vm');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const APP_URL = '/Slitherlink.html';
const STORAGE_KEY = 'slitherlink.game.v1';
const ARTIFACTS = process.env.SLITHERLINK_ARTIFACT_DIR || path.join(ROOT, '.superpowers', 'sdd', '2026-12-19-slitherlink', 'artifacts');
const html = fs.readFileSync(path.join(ROOT, 'Slitherlink.html'), 'utf8');
const coreSource = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const context = {};
vm.createContext(context);
vm.runInContext(coreSource, context);
const C = context.SlitherlinkCore;
fs.mkdirSync(ARTIFACTS, { recursive: true });

function rawState(size) {
  return JSON.stringify(C.serializeState(C.createGameState(C.FALLBACK_PUZZLES[size])));
}

function oneMoveState() {
  const puzzle = C.FALLBACK_PUZZLES[5];
  const state = C.createGameState(puzzle);
  const finalEdge = Array.from(puzzle.solution).findIndex((value) => value === 1);
  for (let i = 0; i < state.edges.length; i++) {
    state.edges[i] = i === finalEdge ? C.EMPTY : (puzzle.solution[i] ? C.LINE : C.CROSS);
  }
  state.seconds = 42;
  return { raw: JSON.stringify(C.serializeState(state)), finalEdge };
}

async function injectSave(page, raw) {
  await page.addInitScript(({ key, value }) => {
    if (!sessionStorage.getItem('slitherlink fixture injected')) {
      localStorage.setItem(key, value);
      sessionStorage.setItem('slitherlink fixture injected', '1');
    }
  }, { key: STORAGE_KEY, value: raw });
}

async function waitGame(page, count) {
  await page.waitForFunction((expected) =>
    document.querySelectorAll('.edge-hit').length === expected && document.getElementById('overlay').hidden,
  count, { timeout: 20000 });
}

async function center(page, id) {
  const box = await page.locator(`.edge-hit[data-edge="${id}"]`).boundingBox();
  assert.ok(box, `edge ${id} has a box`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function touchDrag(page, from, to) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...from, id: 1 }] });
  for (let i = 1; i <= 6; i++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: from.x + (to.x - from.x) * i / 6, y: from.y + (to.y - from.y) * i / 6, id: 1 }],
    });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

async function screenshot(page, name) {
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(ARTIFACTS, name), fullPage: true });
}

function channels(css) {
  return css.match(/[\d.]+/g).slice(0, 3).map(Number);
}

function luminance(css) {
  const values = channels(css).map((value) => {
    const v = value / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * values[0] + 0.7152 * values[1] + 0.0722 * values[2];
}

function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function serve() {
  const mime = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml',
  };
  const server = http.createServer((req, res) => {
    let pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (pathname.endsWith('/')) pathname += 'index.html';
    const file = path.join(ROOT, pathname);
    if (!file.startsWith(ROOT + path.sep)) {
      res.writeHead(403); res.end(); return;
    }
    fs.readFile(file, (error, data) => {
      if (error) { res.writeHead(404); res.end(); return; }
      res.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream');
      res.end(data);
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function main() {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE || undefined, headless: true });
  const results = [];
  async function check(name, fn) {
    await fn();
    results.push(name);
    console.log('PASS', name);
  }

  try {
    await check('360px touch layout, target reachability, touch/mouse drag, and reflow', async () => {
      const page = await browser.newPage({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });
      await injectSave(page, rawState(10));
      await page.goto(origin + APP_URL);
      await waitGame(page, 220);
      const metrics = await page.evaluate(() => {
        const board = document.getElementById('board');
        const rect = board.getBoundingClientRect();
        const clip = {
          left: rect.left + board.clientLeft,
          top: rect.top + board.clientTop,
          right: rect.left + board.clientLeft + board.clientWidth,
          bottom: rect.top + board.clientTop + board.clientHeight,
        };
        const boxes = [...document.querySelectorAll('.edge-hit')].map((el) => {
          const box = el.getBoundingClientRect();
          return {
            left: Math.max(box.left, clip.left), right: Math.min(box.right, clip.right),
            top: Math.max(box.top, clip.top), bottom: Math.min(box.bottom, clip.bottom),
          };
        }).filter((box) => box.right > box.left && box.bottom > box.top);
        let overlaps = 0;
        for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i], b = boxes[j];
          if (Math.min(a.right, b.right) > Math.max(a.left, b.left) && Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top)) overlaps++;
        }
        return {
          overflow: document.documentElement.scrollWidth > innerWidth,
          minWidth: Math.min(...boxes.map((b) => b.right - b.left)),
          minHeight: Math.min(...boxes.map((b) => b.bottom - b.top)),
          overlaps,
        };
      });
      console.log('10×10 target metrics', metrics);
      assert.equal(metrics.overflow, false);
      assert.ok(metrics.minWidth >= 24 && metrics.minHeight >= 24);

      for (let id = 0; id < 220; id++) {
        const point = await center(page, id);
        await page.touchscreen.tap(point.x, point.y);
        assert.equal(await page.locator(`.edge-hit[data-edge="${id}"]`).getAttribute('data-state'), '1', `touch edge ${id}`);
        await page.touchscreen.tap(point.x, point.y);
        assert.equal(await page.locator(`.edge-hit[data-edge="${id}"]`).getAttribute('data-state'), '0');
      }

      await page.setViewportSize({ width: 360, height: 600 });
      await page.evaluate(() => scrollTo(0, 80));
      await page.waitForTimeout(50);
      const scrollBefore = await page.evaluate(() => scrollY);
      await touchDrag(page, await center(page, 20), await center(page, 21));
      assert.equal(await page.evaluate(() => scrollY), scrollBefore, 'touch drag does not scroll the page');
      assert.equal(await page.locator('.edge-hit[data-edge="20"]').getAttribute('data-state'), '1');
      assert.equal(await page.locator('.edge-hit[data-edge="21"]').getAttribute('data-state'), '1');
      await page.locator('#undo').click();
      assert.equal(await page.locator('.edge-hit[data-edge="20"]').getAttribute('data-state'), '0');
      assert.equal(await page.locator('.edge-hit[data-edge="21"]').getAttribute('data-state'), '0');

      await page.setViewportSize({ width: 360, height: 800 });
      await page.evaluate(() => scrollTo(0, 0));
      const a = await center(page, 2), b = await center(page, 3);
      await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 6 }); await page.mouse.up();
      assert.equal(await page.locator('.edge-hit[data-edge="2"]').getAttribute('data-state'), '1');
      assert.equal(await page.locator('.edge-hit[data-edge="3"]').getAttribute('data-state'), '1');
      await page.locator('#undo').click();
      assert.equal(await page.locator('.edge-hit[data-edge="2"]').getAttribute('data-state'), '0');
      assert.equal(await page.locator('.edge-hit[data-edge="3"]').getAttribute('data-state'), '0');
      await page.locator('#tool-cross').click();
      const cross = await center(page, 4);
      await page.touchscreen.tap(cross.x, cross.y);
      assert.equal(await page.locator('.edge-hit[data-edge="4"]').getAttribute('data-state'), '2');

      await page.setViewportSize({ width: 320, height: 700 });
      await page.waitForTimeout(100);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
      await page.waitForTimeout(100);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, '200% text reflow');
      await page.evaluate(() => { document.documentElement.dir = 'rtl'; });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'RTL reflow');
      await page.close();
    });

    await check('keyboard, visible focus, rules dialog, and new-game confirmation', async () => {
      const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
      await injectSave(page, rawState(5));
      await page.goto(origin + APP_URL); await waitGame(page, 60);
      await page.locator('.edge-hit[data-edge="0"]').focus();
      await page.keyboard.press('ArrowRight');
      assert.equal(await page.evaluate(() => document.activeElement.dataset.edge), '1');
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('.edge-hit[data-edge="1"]').getAttribute('data-state'), '1');
      await page.keyboard.press('Space');
      assert.equal(await page.locator('.edge-hit[data-edge="1"]').getAttribute('data-state'), '0');
      await page.keyboard.press('x');
      assert.equal(await page.locator('#tool-cross').getAttribute('aria-pressed'), 'true');
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('.edge-hit[data-edge="1"]').getAttribute('data-state'), '2');
      await page.keyboard.press('l');
      await page.keyboard.press('Delete');
      assert.equal(await page.locator('.edge-hit[data-edge="1"]').getAttribute('data-state'), '0');
      await page.keyboard.press('Control+z');
      assert.equal(await page.locator('.edge-hit[data-edge="1"]').getAttribute('data-state'), '2');
      await page.keyboard.press('h');
      assert.equal(await page.locator('#hints-used').textContent(), '1');
      const focus = await page.evaluate(() => ({
        visible: document.activeElement.matches(':focus-visible'),
        style: getComputedStyle(document.activeElement).outlineStyle,
        width: parseFloat(getComputedStyle(document.activeElement).outlineWidth),
      }));
      assert.equal(focus.visible, true); assert.notEqual(focus.style, 'none'); assert.ok(focus.width >= 2);

      await page.locator('#rules').click();
      await page.waitForTimeout(200);
      assert.equal(await page.evaluate(() => document.getElementById('overlay').contains(document.activeElement)), true);
      await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#overlay').isHidden(), true);
      assert.equal(await page.evaluate(() => document.activeElement.id), 'rules');

      await page.locator('.edge-hit[data-edge="2"]').click();
      await page.selectOption('#size', '7');
      await page.waitForFunction(() => document.getElementById('ov-title').textContent === 'Neues Spiel starten?');
      await page.locator('#ov-actions button').filter({ hasText: 'Abbrechen' }).click();
      assert.equal(await page.locator('#size').inputValue(), '5');
      await page.selectOption('#size', '7');
      await page.locator('#ov-actions button').filter({ hasText: 'Neues Spiel starten' }).click();
      await waitGame(page, 112);
      await page.close();
    });

    await check('screen-reader clue and conflict summaries', async () => {
      const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
      await injectSave(page, rawState(5));
      await page.goto(origin + APP_URL); await waitGame(page, 60);
      assert.match(await page.locator('#clue-summary').textContent(), /Reihe 1, Spalte 2: 3/);
      assert.equal(await page.locator('#board').getAttribute('aria-describedby'), 'clue-summary');
      await page.locator('#board').focus();
      assert.equal(await page.evaluate(() => document.activeElement.id), 'board');
      for (const id of Array.from(C.createGeometry(5).cellEdges[3])) {
        await page.locator(`.edge-hit[data-edge="${id}"]`).click();
      }
      await page.waitForTimeout(60);
      assert.match(await page.locator('#clue-summary').textContent(), /Konflikt bei Zahl Reihe 1, Spalte 4/);
      assert.match(await page.locator('#live').textContent(), /Konflikt bei Zahl Reihe 1, Spalte 4/);
      await page.close();
    });

    await check('all seven rendered themes and reduced motion', async () => {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await injectSave(page, rawState(7));
      await page.goto(origin + APP_URL); await waitGame(page, 112);
      for (const [key, theme] of Object.entries(C.THEMES)) {
        await page.selectOption('#theme', key);
        const rendered = await page.evaluate(() => {
          const primary = getComputedStyle(document.getElementById('new-game'));
          const body = getComputedStyle(document.body);
          const sub = getComputedStyle(document.getElementById('subtitle'));
          return {
            key: document.documentElement.dataset.theme,
            scheme: document.documentElement.style.colorScheme,
            stored: localStorage.getItem('slitherlink.theme'),
            meta: document.querySelector('meta[name="theme-color"]').content,
            bodyColor: body.color, bodyBg: body.backgroundColor, subColor: sub.color,
            primaryColor: primary.color, primaryBg: primary.backgroundColor,
          };
        });
        assert.equal(rendered.key, key); assert.equal(rendered.scheme, theme.dark ? 'dark' : 'light');
        assert.equal(rendered.stored, key); assert.equal(rendered.meta, theme.colors.bg);
        assert.ok(contrast(rendered.bodyColor, rendered.bodyBg) >= 4.5, `${key} body text contrast`);
        assert.ok(contrast(rendered.subColor, rendered.bodyBg) >= 4.5, `${key} muted text contrast`);
        assert.ok(contrast(rendered.primaryColor, rendered.primaryBg) >= 4.5, `${key} primary contrast`);
      }
      await page.selectOption('#theme', 'hell');
      await page.setViewportSize({ width: 360, height: 800 }); await screenshot(page, 'mobile-light.png');
      await page.selectOption('#theme', 'abendrot'); await screenshot(page, 'mobile-dark.png');
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.selectOption('#theme', 'hell'); await screenshot(page, 'desktop-light.png');
      await page.selectOption('#theme', 'mitternacht'); await screenshot(page, 'desktop-dark.png');
      await page.close();

      const reduced = await browser.newPage({ viewport: { width: 360, height: 800 }, reducedMotion: 'reduce' });
      await reduced.addInitScript(() => { window.Worker = class { postMessage() {} terminate() {} }; });
      await reduced.goto(origin + APP_URL);
      await reduced.waitForFunction(() => !document.getElementById('overlay').hidden && document.querySelector('.spinner'));
      const motion = await reduced.evaluate(() => ({
        spinner: getComputedStyle(document.querySelector('.spinner')).animationName,
        overlay: getComputedStyle(document.getElementById('overlay')).animationName,
      }));
      assert.equal(motion.spinner, 'none'); assert.equal(motion.overlay, 'fade');
      await reduced.waitForTimeout(200);
      assert.equal(await reduced.evaluate(() => getComputedStyle(document.getElementById('overlay')).opacity), '1');
      await reduced.close();
    });

    await check('timer, persistence, worker sizes, stale requests, fallback, and win', async () => {
      const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
      await injectSave(page, rawState(5));
      await page.goto(origin + APP_URL); await waitGame(page, 60);
      await page.waitForTimeout(1100); assert.notEqual(await page.locator('#timer').textContent(), '0:00');
      await page.locator('.edge-hit[data-edge="0"]').click(); await page.reload(); await waitGame(page, 60);
      assert.equal(await page.locator('.edge-hit[data-edge="0"]').getAttribute('data-state'), '1');
      await page.selectOption('#size', '7');
      await page.locator('#ov-actions button').filter({ hasText:'Abbrechen' }).click();
      assert.equal(await page.locator('#size').inputValue(), '5');
      await page.selectOption('#size', '7');
      await page.locator('#ov-actions button').filter({ hasText:'Neues Spiel starten' }).click(); await waitGame(page, 112);
      await page.locator('#rules').click(); assert.match(await page.locator('#ov-body').textContent(), /Erneutes Tippen/);
      await page.keyboard.press('Escape');
      await page.locator('#hint').click(); assert.equal(await page.locator('#hints-used').textContent(), '1');
      await page.locator('#undo').click(); assert.equal(await page.locator('#hints-used').textContent(), '0');
      for (const [size, count] of [[5,60],[7,112],[10,220]]) {
        await page.selectOption('#size', String(size)); await waitGame(page, count);
      }
      await page.evaluate(() => {
        const select = document.getElementById('size');
        select.value = '5'; select.dispatchEvent(new Event('change', { bubbles: true }));
        select.value = '10'; select.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await waitGame(page, 220); await page.waitForTimeout(400);
      assert.match(await page.locator('#subtitle').textContent(), /^10×10/);
      await page.close();

      const fixture = oneMoveState();
      const win = await browser.newPage({ viewport: { width: 360, height: 800 } });
      await injectSave(win, fixture.raw); await win.goto(origin + APP_URL); await waitGame(win, 60);
      assert.equal(await win.locator('#timer').textContent(), '0:42');
      await win.locator(`.edge-hit[data-edge="${fixture.finalEdge}"]`).click();
      await win.waitForFunction(() => !document.getElementById('overlay').hidden && document.getElementById('ov-title').textContent === 'Gelöst!');
      assert.match(await win.locator('#ov-text').textContent(), /Tipps: 0/);
      await screenshot(win, 'win.png');
      await win.reload();
      await win.waitForFunction(() => document.querySelectorAll('.edge-hit').length === 60 && !document.getElementById('overlay').hidden && document.getElementById('ov-title').textContent === 'Gelöst!');
      await win.close();

      const fallback = await browser.newPage({ viewport: { width: 360, height: 800 } });
      await fallback.addInitScript(() => { window.Worker = undefined; });
      await fallback.goto(origin + APP_URL); await waitGame(fallback, 112); await fallback.close();
    });

    await check('manifest, root redirect, and offline Slitherlink', async () => {
      const context = await browser.newContext({ viewport: { width: 360, height: 800 } });
      const page = await context.newPage();
      await page.goto(origin + APP_URL); await waitGame(page, 112);
      const slitherReg = await page.evaluate(() => navigator.serviceWorker.ready.then((r) => ({ scope: r.scope, script: r.active.scriptURL })));
      assert.match(slitherReg.scope, /\/$/); assert.match(slitherReg.script, /\/sw\.js$/);
      const cdp = await context.newCDPSession(page); await cdp.send('Page.enable');
      const manifest = await cdp.send('Page.getAppManifest'); assert.deepEqual(manifest.errors, []);
      assert.equal(JSON.parse(manifest.data).start_url, './Slitherlink.html');
      await page.goto(origin + '/');
      await waitGame(page, 112);
      assert.match(page.url(), /\/Slitherlink\.html$/);
      await context.setOffline(true);
      await page.goto(origin + '/'); await waitGame(page, 112);
      await page.goto(origin + APP_URL); await waitGame(page, 112);
      const caches = await page.evaluate(() => caches.keys());
      assert.ok(caches.includes('slitherlink-1.0.1'));
      await context.close();
    });

    console.log(`\n${results.length} browser groups passed. Screenshots: ${ARTIFACTS}`);
    console.log('Actual Android hardware installation: Not verified (desktop Edge only).');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
