/* 线上验证：连点修复是否生效 + SEO 标记是否上线 */
const puppeteer = require('puppeteer-core');
const SITE = 'https://quiz.virtualman.top';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
let pass = 0, fail = 0;
const ok = (n, c, i) => { if (c) { pass++; console.log('  PASS', n, i ? '→ ' + i : ''); } else { fail++; console.log('  FAIL', n, i ? '→ ' + i : ''); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, isMobile: true });
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push('[console] ' + m.text()); });

  // 1. 连点：同题同步三连点只前进一题
  await p.goto(SITE + '/?t=disc', { waitUntil: 'networkidle0' });
  await sleep(400);
  await p.evaluate(() => { const el = document.querySelector('.opt'); el.click(); el.click(); el.click(); });
  await sleep(700);
  const now = await p.evaluate(() => document.getElementById('qNow').textContent);
  ok('线上：同步三连点只前进一题', now === '2', '当前第 ' + now + ' 题');

  // 2. 连续 8 次快节奏点击，不跳题
  await p.goto(SITE + '/?t=disc', { waitUntil: 'networkidle0' });
  await sleep(300);
  for (let i = 0; i < 8; i++) { await p.evaluate(() => document.querySelector('.opt').click()); await sleep(25); }
  await sleep(700);
  const now2 = await p.evaluate(() => document.getElementById('qNow').textContent);
  ok('线上：8 次快节奏点击只前进一题', now2 === '2', '当前第 ' + now2 + ' 题');

  // 3. 答完全程只写一条记录（每步双击）
  await p.goto(SITE + '/?t=disc', { waitUntil: 'networkidle0' });
  await sleep(300);
  await p.evaluate(() => localStorage.setItem('quiz-records-v1', '[]'));
  const total = await p.evaluate(() => Number(document.getElementById('qTotal').textContent));
  for (let i = 0; i < total; i++) {
    await p.evaluate(() => { const el = document.querySelector('.opt'); el.click(); el.click(); });
    await sleep(230);
  }
  await sleep(700);
  const recs = await p.evaluate(() => JSON.parse(localStorage.getItem('quiz-records-v1') || '[]').length);
  const onResult = await p.evaluate(() => !document.getElementById('result').classList.contains('hidden'));
  ok('线上：双击作答完成全程（' + total + ' 题）进入结果页', onResult, '');
  ok('线上：只产生 1 条记录', recs === 1, '记录数 ' + recs);

  // 4. 首页 SEO 标记
  const head = await (await fetch(SITE + '/')).text();
  ok('首页脚本带版本号', /app\.js\?v=\d{8}/.test(head), (head.match(/app\.js\?v=\d+/) || [''])[0]);
  ok('首页含 hreflang x-default', /hreflang="x-default"/.test(head), '');
  ok('首页 title 含「免费在线心理测评」', /<title>免费在线心理测评/.test(head), (head.match(/<title>([^<]*)/) || [, ''])[1]);
  ok('首页 JSON-LD 更新日期为今天', /"dateModified": "2026-11-29"/.test(head), '');

  const rb = await (await fetch(SITE + '/robots.txt')).text();
  ok('robots 屏蔽 stats.json', /Disallow: \/stats\.json/.test(rb), '');
  ok('robots 指向 sitemap', /Sitemap: https:\/\/quiz\.virtualman\.top\/sitemap\.xml/.test(rb), '');

  const sm = await (await fetch(SITE + '/sitemap.xml')).text();
  const mods = [...sm.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map(m => m[1]);
  ok('sitemap 6 条且 lastmod 为今天', mods.length === 6 && mods.every(d => d === '2026-11-29'), mods.join(','));

  const mb = await (await fetch(SITE + '/mbti/')).text();
  ok('落地页含 x-default', /hreflang="x-default"/.test(mb), '');

  // 5. 静态资源与 404 状态
  const css = await fetch(SITE + '/app.js?v=20261129');
  ok('带版本号的 app.js 可访问', css.status === 200, String(css.status));
  const nf = await fetch(SITE + '/__nope__');
  ok('不存在路径返回 404', nf.status === 404, String(nf.status));

  ok('无 JS 运行时错误', errs.length === 0, errs.slice(0, 2).join(' | ') || 'clean');

  console.log('\n===== 线上验证 ' + pass + '/' + (pass + fail) + ' =====');
  await b.close();
  process.exit(fail ? 1 : 0);
})();
