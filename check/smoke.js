/* 核心流程冒烟：首页 → 答题（键盘/翻页）→ 结果 → 报告 → 记录 → 草稿续答 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const ROOT = path.resolve(__dirname, '..');
const PORT = 4323;
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.png': 'image/png', '.json': 'application/json', '.xml': 'application/xml', '.webmanifest': 'application/manifest+json' };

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
const ok = (n, c, i) => { if (c) { pass++; console.log('  PASS', n, i ? '→ ' + i : ''); } else { fail++; console.log('  FAIL', n, i ? '→ ' + i : ''); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const server = await serve();
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox'] });
  const base = 'http://127.0.0.1:' + PORT;
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, isMobile: true });
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(base + '/', { waitUntil: 'networkidle0' });
  await sleep(200);

  ok('首页渲染 5 张测评卡片', (await p.$$('.test-card')).length === 5, '');
  ok('首页含静态 SEO 正文', await p.evaluate(() => !!document.getElementById('about') && !!document.getElementById('mbti16')), '');

  // 开始 MBTI 精简版
  await p.evaluate(() => startQuiz('mbti', 'quick'));
  await sleep(200);
  const total = await p.evaluate(() => Number(document.getElementById('qTotal').textContent));
  ok('进入答题页并拿到题量', total > 0, total + ' 题');
  ok('地址栏同步测试参数', await p.evaluate(() => location.search.includes('t=mbti')), await p.evaluate(() => location.search));

  // 键盘作答
  await p.keyboard.press('a');
  await sleep(260);
  ok('键盘 A 作答并前进', (await p.evaluate(() => document.getElementById('qNow').textContent)) === '2', '');

  // 上一题/下一题
  await p.evaluate(() => prevQ());
  await sleep(60);
  const back = await p.evaluate(() => document.getElementById('qNow').textContent);
  await p.evaluate(() => nextQ());
  await sleep(60);
  const fwd = await p.evaluate(() => document.getElementById('qNow').textContent);
  ok('上一题 / 下一题可用', back === '1' && fwd === '2', back + ' / ' + fwd);

  // 用键盘答完
  for (let i = 1; i < total; i++) { await p.keyboard.press('a'); await sleep(200); }
  await sleep(400);
  ok('答完自动进入结果页', await p.evaluate(() => !document.getElementById('result').classList.contains('hidden')), '');
  const recs = await p.evaluate(() => JSON.parse(localStorage.getItem('quiz-records-v1') || '[]').length);
  ok('结果已写入本地记录', recs === 1, '记录数 ' + recs);

  // 报告页
  await p.evaluate(() => openReport());
  await sleep(300);
  ok('报告页可打开且有内容', await p.evaluate(() => !document.getElementById('report').classList.contains('hidden') && document.getElementById('reportPanel').innerHTML.length > 800), '');

  // 记录页
  await p.evaluate(() => openHistory());
  await sleep(200);
  ok('记录页列出 1 条', await p.evaluate(() => document.getElementById('histList').children.length === 1), '');

  // 草稿续答
  await p.evaluate(() => { localStorage.removeItem('quiz-draft-v1'); startQuiz('disc', 'std'); });
  await sleep(150);
  await p.evaluate(() => document.querySelector('.opt').click());
  await sleep(300);
  await p.evaluate(() => document.querySelector('.opt').click());
  await sleep(300);
  const draft = await p.evaluate(() => JSON.parse(localStorage.getItem('quiz-draft-v1') || 'null'));
  ok('答题过程中写入草稿', !!draft && draft.answers.filter(x => x !== null).length === 2, draft ? draft.answers.filter(x => x !== null).length + ' 题' : 'null');

  await p.evaluate(() => { show('home'); });
  await sleep(200);
  ok('首页出现「继续未完成」', await p.evaluate(() => !document.getElementById('resumeBar').classList.contains('hidden')), '');
  await p.evaluate(() => resumeDraft());
  await sleep(200);
  const resumed = await p.evaluate(() => document.getElementById('qNow').textContent);
  ok('续答回到第 3 题', resumed === '3', '第 ' + resumed + ' 题');

  // 深链
  await p.goto(base + '/?t=holland', { waitUntil: 'networkidle0' });
  await sleep(300);
  ok('深链直达霍兰德 60 题', await p.evaluate(() => !document.getElementById('quiz').classList.contains('hidden') && document.getElementById('qTotal').textContent === '60'), '');

  ok('无 JS 运行时错误', errs.length === 0, errs.slice(0, 2).join(' | ') || 'clean');
  console.log('\n===== 冒烟 ' + pass + '/' + (pass + fail) + ' =====');
  await b.close(); server.close();
  process.exit(fail ? 1 : 0);
})();
