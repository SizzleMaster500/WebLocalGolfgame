// A browser smoke test: npm run smoke (not part of npm test).
// Starts a small local web server, opens the game in headless Chromium and goes through:
//   1. the driving range: one full swing;
//   2. a 2-player round on one computer: a tee shot each, and the turn passing over;
//   3. Tour Match Play on each course (the Short Nine, Le Plateau, the main course): the opening skipped,
//      at address no TV graphic covering the player's HUD (a screenshot of each); one shot on the main course.
// It fails on any console error or page error, and saves a screenshot of each step in tests/smoke/out/.
// Needs Playwright: npm install, then once: npx playwright install chromium.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'tests/smoke/out');
const slow = !!process.env.SMOKE_SLOW; // a computer without a graphics card (software WebGL): more time for everything
const T = ms => (slow ? ms * 6 : ms);

async function loadPlaywright() {
  try { return await import('playwright'); } catch (e) { /* not in node_modules: try a global install */ }
  return createRequire(import.meta.url)('playwright');
}

// ---------- a tiny static file server for the repo ----------
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };
function serve() {
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.join(ROOT, p === '/' ? 'index.html' : p);
    if (!file.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(data);
    });
  });
  return new Promise(ok => server.listen(0, '127.0.0.1', () => ok(server)));
}

// Every visible TV graphic (score bug, lower third, hole card, tracer boxes, commentary) whose box
// overlaps the player's club panel, info panel, minimap, players panel or control hints (runs in the page).
function tvOverlaps() {
  const vis = e => { if (!e) return null; const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05) return null; const r = e.getBoundingClientRect(); return r.width && r.height ? r : null; };
  const tv = [...document.querySelectorAll('#tvBug,#tvLT,#tvCard,#tvLive,.tvTag,.tvBox,.tvCap,.tvBig')].map(e => [e.id || e.className, vis(e)]).filter(x => x[1]);
  const hud = ['clubbox', 'bagPanel', 'info', 'holeMapPanel', 'playersPanel', 'hints', 'swingPanel'].map(id => [id, vis(document.getElementById(id))]).filter(x => x[1]);
  const bad = [];
  for (const [a, r] of tv) for (const [b, q] of hud) if (r.left < q.right && q.left < r.right && r.top < q.bottom && q.top < r.bottom) bad.push(`${a} over ${b}`);
  return bad;
}

const errors = [];
let step = '';
const log = (...a) => console.log(`[${step}]`, ...a);

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const { chromium } = await loadPlaywright();
  const server = await serve(), url = `http://127.0.0.1:${server.address().port}/index.html`;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  // each step gets a new page (a busy page can take a long time to navigate away from)
  let page = null;
  const D = (f, a) => page.evaluate(f, a);
  const until = (f, a, ms, what) => page.waitForFunction(f, a, { timeout: T(ms), polling: 250 }).catch(() => { throw new Error(`${step}: timed out waiting for ${what}`); });
  const shot = name => page.screenshot({ path: path.join(OUT, name + '.png'), timeout: T(20000) }).catch(() => log('(no screenshot)'));
  const fresh = async () => {
    if (page) await page.close().catch(() => {});
    page = await browser.newPage({ viewport: slow ? { width: 800, height: 450 } : { width: 1280, height: 720 } });
    page.setDefaultTimeout(T(30000)); page.setDefaultNavigationTimeout(T(30000));
    page.on('console', m => { if (m.type() === 'error') errors.push(`${step}: ${m.text()}`); });
    page.on('pageerror', e => errors.push(`${step}: page error: ${e.message}`));
    await page.goto(url); await page.waitForTimeout(T(1500));
    await D(() => { localStorage.clear(); localStorage.setItem('fairway-friends-settings-v2', JSON.stringify({ quality: 'low', sound: false, crowd: 'low' })); });
    await page.reload(); await until(() => !!document.getElementById('mCourse'), null, 20000, 'the menu');
  };
  // a full swing from where the golfer stands; waits until the ball has stopped
  const swing = async power => {
    await until(() => ['aim', 'address'].includes(window.__game.state), null, 30000, 'the golfer at the ball');
    if (await D(() => window.__game.state) !== 'address') { await page.keyboard.press('f'); await until(() => window.__game.state === 'address', null, 10000, 'address'); }
    await D(p => window.__dbg.strike(p, 0), power);
    await until(() => window.__game.state !== 'address', null, 10000, 'the strike');
    if (await D(() => window.__game.state === 'flight' && !window.__game.fast)) await page.keyboard.press('Space'); // fast-forward (Space toggles it, so press once)
    // software WebGL draws a frame every few seconds: jump the flight clock to just before the end
    // (the landing, roll and turn change still run as normal)
    if (slow) await D(() => { const g = window.__game; if (g.state === 'flight' && g.res) g.t = Math.max(g.t, g.res.duration - 0.5); });
    await until(() => window.__game.state !== 'flight', null, 90000, 'the ball to stop');
    return D(() => window.__game.res && { club: window.__game.res.club, carry: Math.round(window.__game.res.carry), total: Math.round(window.__game.res.total) });
  };

  try {
    step = 'range';
    await fresh();
    await page.click('#mRange'); await page.waitForTimeout(T(1500));
    log('shot', JSON.stringify(await swing(0.9)));
    await shot('1-range');

    step = 'round';
    await fresh();
    await page.click('#mCourse'); await page.waitForTimeout(T(400));
    await page.click('#sMode button[data-v="casual"]'); await page.click('#sCount button[data-v="2"]');
    await page.fill('.pName[data-i="0"]', 'Ann'); await page.fill('.pName[data-i="1"]', 'Ben');
    await page.click('#sStart'); await page.waitForTimeout(T(2000));
    await page.keyboard.press('x'); // skip the flyover
    const first = await D(() => window.__course.debug().cur);
    log('first to play', first, JSON.stringify(await swing(0.95)));
    await until(c => { const C = window.__course.debug(); return C.cur !== c && C.cur >= 0; }, first, 60000, 'the turn to pass');
    const second = await D(() => window.__course.debug().cur);
    log('then', second, JSON.stringify(await swing(0.95)));
    await shot('2-round');
    if (second === first) throw new Error('round: the turn did not pass');

    // a 2 v 2 scramble on one computer: both of the first team tee off, the team picks a ball, play goes on from it
    step = 'scramble';
    await fresh();
    await page.click('#mCourse'); await page.waitForTimeout(T(400));
    await page.click('#sMode button[data-v="casual"]'); await page.click('#sFormat button[data-v="teams"]'); await page.waitForTimeout(T(300));
    await page.click('#sTFormat button[data-v="scramble"]');
    await page.click('#sStart'); await page.waitForTimeout(T(2000));
    await page.keyboard.press('x');
    for (let k = 0; k < 2; k++) {
      await until(() => ['aim', 'address'].includes(window.__game.state) && window.__course.debug().H.cur >= 0, null, 30000, 'a team player at the tee');
      log('team shot', JSON.stringify(await swing(0.9)));
      await until(() => window.__course.debug().H.phase !== 'shotInFlight', null, 30000, 'the shot to count');
    }
    await until(() => window.__course.debug().H.phase === 'pick' && !document.getElementById('pickBox').classList.contains('hidden'), null, 30000, 'the scramble pick');
    await shot('2b-scramble-pick');
    await page.click('#pkOk');
    await until(() => window.__course.debug().H.phase !== 'pick', null, 10000, 'the pick to be made');
    const from = await D(() => { const H = window.__course.debug().H; return H.teams[0].from; });
    if (from == null) throw new Error('scramble: no ball was picked');
    log('scramble: team 1 plays from player', from + 1);

    // Tour Match Play on each course: at address, no TV graphic may cover the player's own HUD
    for (const course of ['sn', 'lp', 'kp', 'ff']) {
      step = 'tour ' + course;
      await fresh();
      await page.click('#mCourse'); await page.waitForTimeout(T(400));
      await page.click(`#sCourse .courseCard[data-v="${course}"]`);
      await page.click('#sMode button[data-v="tour"]');
      await page.fill('.pName[data-i="0"]', 'Ann'); await page.fill('.pName[data-i="1"]', 'Ben');
      await page.click('#sStart'); await page.waitForTimeout(T(2000));
      await page.keyboard.press('x'); // skip the opening
      await until(() => ['aim', 'address'].includes(window.__game.state), null, 30000, 'the golfer at the ball');
      if (await D(() => window.__game.state) !== 'address') { await page.keyboard.press('f'); await until(() => window.__game.state === 'address', null, 10000, 'address'); }
      await page.waitForTimeout(T(800));
      await shot(`3-tour-address-${course}`);
      const bad = await D(tvOverlaps);
      if (bad.length) errors.push(`${step}: at address, TV graphics over the player's HUD: ${bad.join(', ')}`);
      else log('at address: nothing of the TV over the HUD');
      if (course === 'ff') { log('tee shot', JSON.stringify(await swing(0.95))); await shot('3-tour'); }
    }
  } catch (e) {
    errors.push(e.message);
  }
  await browser.close(); server.close();
  if (errors.length) { console.error('SMOKE TEST FAILED\n' + errors.join('\n')); process.exit(1); }
  console.log('smoke test passed (screenshots in tests/smoke/out/)');
}
main();
