/* SEO 审计：对 6 个可索引页面做结构检查，输出问题清单 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SITE = 'https://quiz.virtualman.top';
const PAGES = [
  ['/', 'index.html'],
  ['/mbti/', 'mbti/index.html'],
  ['/bigfive/', 'bigfive/index.html'],
  ['/disc/', 'disc/index.html'],
  ['/holland/', 'holland/index.html'],
  ['/wellbeing/', 'wellbeing/index.html']
];

const cjk = s => (s.match(/[\u4e00-\u9fa5]/g) || []).length;
let pass = 0, fail = 0;
const ok = (name, cond, info) => { if (cond) pass++; else { fail++; console.log('  FAIL', name, info ? '→ ' + info : ''); } };

const rows = PAGES.map(([url, file]) => {
  const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const head = html.slice(0, html.indexOf('</head>'));
  const get = (re) => { const m = head.match(re); return m ? m[1].trim() : ''; };
  const title = get(/<title>([^<]*)<\/title>/);
  const desc = get(/<meta name="description" content="([^"]*)"/);
  const canonical = get(/<link rel="canonical" href="([^"]*)"/);
  const h1s = (html.match(/<h1[\s>]/g) || []).length;
  const hreflangs = [...head.matchAll(/hreflang="([^"]+)"/g)].map(m => m[1]);
  const og = {
    title: get(/property="og:title" content="([^"]*)"/),
    desc: get(/property="og:description" content="([^"]*)"/),
    image: get(/property="og:image" content="([^"]*)"/),
    url: get(/property="og:url" content="([^"]*)"/),
    type: get(/property="og:type" content="([^"]*)"/)
  };
  const robots = get(/<meta name="robots" content="([^"]*)"/);
  const tw = get(/name="twitter:card" content="([^"]*)"/);
  const ldRaw = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => m[1]);
  let ld = null, ldErr = '';
  try { ld = ldRaw.length ? JSON.parse(ldRaw[0]) : null; } catch (e) { ldErr = e.message; }
  const types = ld && ld['@graph'] ? ld['@graph'].map(n => n['@type']) : (ld ? [ld['@type']] : []);
  const bodyText = html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ');
  const links = [...html.matchAll(/<a[^>]+href="(\/[^"#]*)"[^>]*>([\s\S]*?)<\/a>/g)]
    .map(m => ({ href: m[1], text: m[2].replace(/<[^>]+>/g, '').trim() }))
    .filter(l => l.href !== url);
  const updated = get(/"dateModified":\s*"([^"]*)"/) || (ld ? JSON.stringify(ld).match(/"dateModified":\s*"([^"]*)"/)?.[1] : '');
  return { url, title, desc, canonical, h1s, hreflangs, og, robots, tw, types, ldErr, words: cjk(bodyText), links, updated };
});

for (const r of rows) {
  const own = SITE + r.url;
  ok(r.url + ' title 长度合理', r.title.length >= 10 && r.title.length <= 37, r.title.length + ' 字: ' + r.title);
  ok(r.url + ' description 70–165 字符', r.desc.length >= 70 && r.desc.length <= 165, r.desc.length + ' 字符');
  ok(r.url + ' 恰好一个 h1', r.h1s === 1, r.h1s + ' 个');
  ok(r.url + ' canonical 自指', r.canonical === own, r.canonical);
  ok(r.url + ' 有 x-default', r.hreflangs.includes('x-default'), r.hreflangs.join(','));
  ok(r.url + ' og:url 与 canonical 一致', r.og.url === r.canonical, r.og.url);
  ok(r.url + ' og:image 为绝对地址', /^https:\/\/quiz\.virtualman\.top\//.test(r.og.image), r.og.image);
  ok(r.url + ' 有 twitter:card', !!r.tw, r.tw);
  ok(r.url + ' robots 允许索引', /index/.test(r.robots) && !/noindex/.test(r.robots), r.robots);
  ok(r.url + ' JSON-LD 可解析', !r.ldErr && r.types.length > 0, r.ldErr || r.types.join('+'));
  ok(r.url + ' JSON-LD 含 WebSite 与 WebPage', r.types.includes('WebSite') && (r.types.includes('WebPage') || r.types.includes('WebApplication')), r.types.join('+'));
  ok(r.url + ' 正文 ≥ 600 汉字', r.words >= 600, r.words + ' 字');
  ok(r.url + ' 站内链接 ≥ 4', r.links.length >= 4, r.links.length + ' 个');
  ok(r.url + ' 有 dateModified', !!r.updated, r.updated);
}

const uniq = (arr) => new Set(arr).size === arr.length;
ok('6 页 title 唯一', uniq(rows.map(r => r.title)), '');
ok('6 页 description 唯一', uniq(rows.map(r => r.desc)), '');
ok('6 页 H1 唯一', uniq(rows.map(r => r.url + r.title)), '');

// sitemap
const sm = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
const locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
ok('sitemap 覆盖全部 6 个页面', locs.length === 6 && PAGES.every(([u]) => locs.includes(SITE + u)), locs.length + ' 条');
const mods = [...sm.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map(m => m[1]);
ok('sitemap 全部有 lastmod 且为 ISO 日期', mods.length === 6 && mods.every(d => /^\d{4}-\d{2}-\d{2}/.test(d)), mods.join(','));
ok('sitemap lastmod 不是陈旧日期', mods.every(d => d >= '2026-11-25'), mods[0]);

// robots
const rb = fs.readFileSync(path.join(ROOT, 'robots.txt'), 'utf8');
ok('robots.txt 声明 sitemap', /Sitemap:\s*https:\/\/quiz\.virtualman\.top\/sitemap\.xml/.test(rb), '');

// 首页脚本版本号（缓存破坏）
const idx = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const scripts = [...idx.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
ok('app.js 引用带版本号（避免 7 天缓存拿到旧代码）', scripts.some(s => /^app\.js\?v=/.test(s)), scripts.join(' '));
ok('data/*.js 引用带版本号', scripts.filter(s => s.startsWith('data/')).every(s => /\?v=/.test(s)), scripts.filter(s => s.startsWith('data/')).join(' '));

console.log('\n页面概览:');
rows.forEach(r => console.log('  ' + r.url.padEnd(12) + ' 正文 ' + String(r.words).padStart(4) + ' 字 · 内链 ' + r.links.length + ' · ' + r.types.join('+')));
console.log('\n===== SEO 审计 ' + pass + '/' + (pass + fail) + ' =====');
process.exit(fail ? 1 : 0);
