/* 连点回归测试：验证快速点击不会跳题、不会重复记分、不会越过翻页 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const ROOT = path.resolve(__dirname, '..');
const PORT = 4321;
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.xml': 'application/xml', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };

function serve() {
  return new Promise(res => {
    const s = http.createServer((req, rsp) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/stats.json') { rsp.writeHead(200, { 'content-type': 'application/json' }); return rsp.end('{}'); }
      let f = path.join(ROOT, p);
      if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
      if (!fs.existsSync(f)) { rsp.writeHead(404); return rsp.end('nf'); }
      rsp.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(rsp);
    }).listen(PORT, () => res(s));
  });
}

let pass = 0, fail = 0;
const ok = (name, cond, info) => { if (cond) { pass++; console.log('  PASS', name, info ? '→ ' + info : ''); } else { fail++; console.log('  FAIL', name, info ? '→ ' + info : ''); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const server = await serve();
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox'] });
  const base = 'http://127.0.0.1:' + PORT;
  const errs = [];

  // 同一题上同步双击（最典型的快速连点）
  {
    const p = await b.newPage();
    await p.setViewport({ width: 390, height: 844, isMobile: true });
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + '/?t=mbti&v=quick', { waitUntil: 'networkidle0' });
    await sleep(300);
    const before = await p.evaluate(() => document.getElementById('qNow').textContent);
    await p.evaluate(() => { const el = document.querySelector('.opt'); el.click(); el.click(); el.click(); });
    await sleep(600);
    const after = await p.evaluate(() => ({
      now: document.getElementById('qNow').textContent,
      filled: (window.answers || []).filter(x => x !== null && x !== undefined).length
    }));
    ok('同步三连点只前进一题', after.now === '2', '起始 ' + before + ' → ' + after.now);
    await p.close();
  }

  // 30ms 间隔的连续点击（手指快速连点，画面还没切到下一题）
  {
    const p = await b.newPage();
    await p.setViewport({ width: 390, height: 844, isMobile: true });
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + '/?t=disc', { waitUntil: 'networkidle0' });
    await sleep(300);
    for (let i = 0; i < 6; i++) {
      await p.evaluate(() => { const el = document.querySelector('.opt'); if (el) el.click(); });
      await sleep(30);
    }
    await sleep(700);
    const now = await p.evaluate(() => document.getElementById('qNow').textContent);
    ok('6 次快速连点只前进一题', now === '2', '当前第 ' + now + ' 题');
    await p.close();
  }

  // 点选后立刻点「上一题」，不能被延迟推进顶回下一题
  {
    const p = await b.newPage();
    await p.setViewport({ width: 390, height: 844, isMobile: true });
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + '/?t=disc', { waitUntil: 'networkidle0' });
    await sleep(300);
    await p.evaluate(() => document.querySelector('.opt').click());
    await sleep(400);                       // 先正常前进到第 2 题
    const mid = await p.evaluate(() => document.getElementById('qNow').textContent);
    await p.evaluate(() => document.querySelector('.opt').click());  // 第 2 题作答（挂起推进）
    await p.evaluate(() => document.getElementById('prevBtn').click()); // 立刻回上一题
    await sleep(600);
    const now = await p.evaluate(() => document.getElementById('qNow').textContent);
    ok('作答后立刻回上一题不会被顶走', now === '1' && mid === '2', mid + ' → 回到 ' + now);
    await p.close();
  }

  // 最后一题连点：只能产生一条记录
  {
    const p = await b.newPage();
    await p.setViewport({ width: 390, height: 844, isMobile: true });
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + '/?t=disc', { waitUntil: 'networkidle0' });
    await sleep(300);
    const total = await p.evaluate(() => Number(document.getElementById('qTotal').textContent));
    for (let i = 0; i < total; i++) {
      await p.evaluate(() => { localStorage.setItem('quiz-records-v1', '[]'); });
      await p.evaluate(() => document.querySelector('.opt').click());
      await sleep(210);
    }
    await sleep(500);
    const res = await p.evaluate(() => ({
      recs: (JSON.parse(localStorage.getItem('quiz-records-v1') || '[]')).length,
      onResult: !document.getElementById('result').classList.contains('hidden')
    }));
    ok('答完最后一题进入结果页', res.onResult === true, '');
    ok('记录只写入一条（无重复计分）', res.recs === 1, '记录数 ' + res.recs);
    await p.close();
  }

  // 最后一题双击选项 + 双击「提交」，也不能重复写记录
  {
    const p = await b.newPage();
    await p.setViewport({ width: 390, height: 844, isMobile: true });
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + '/?t=disc', { waitUntil: 'networkidle0' });
    await sleep(300);
    const total = await p.evaluate(() => Number(document.getElementById('qTotal').textContent));
    await p.evaluate(() => localStorage.setItem('quiz-records-v1', '[]'));
    for (let i = 0; i < total - 1; i++) {
      await p.evaluate(() => document.querySelector('.opt').click());
      await sleep(210);
    }
    await p.evaluate(() => {
      const el = document.querySelector('.opt'); el.click(); el.click();
      const nb = document.getElementById('nextBtn'); if (nb) { nb.click(); nb.click(); }
    });
    await sleep(800);
    const recs = await p.evaluate(() => (JSON.parse(localStorage.getItem('quiz-records-v1') || '[]')).length);
    ok('末题连点选项 + 连点提交只写一条记录', recs === 1, '记录数 ' + recs);
    await p.close();
  }

  ok('无 JS 运行时错误', errs.length === 0, errs.slice(0, 2).join(' | ') || 'clean');
  console.log('\n===== 连点测试 ' + pass + '/' + (pass + fail) + ' =====');
  await b.close(); server.close();
  process.exit(fail ? 1 : 0);
})();
