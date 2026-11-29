/* 幂等的 SEO 收口脚本：x-default、日期新鲜度、静态资源版本号、标题长度
   改完可直接重复执行，不会重复插入 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const VER = '20261129';
const TODAY = '2026-11-29';

const FILES = ['index.html', 'mbti/index.html', 'bigfive/index.html', 'disc/index.html', 'holland/index.html', 'wellbeing/index.html'];

let touched = 0;
for (const f of FILES) {
  const p = path.join(ROOT, f);
  const before = fs.readFileSync(p, 'utf8');
  let html = before;

  // 1. hreflang x-default（与 zh-CN 同指向，告诉搜索引擎中文是默认版本）
  if (!/hreflang="x-default"/.test(html)) {
    html = html.replace(
      /(<link rel="alternate" hreflang="zh-CN" href="([^"]+)">)/,
      '$1\n<link rel="alternate" hreflang="x-default" href="$2">'
    );
  }

  // 2. 结构化数据里的更新日期
  html = html.replace(/"dateModified":\s*"\d{4}-\d{2}-\d{2}"/g, '"dateModified": "' + TODAY + '"');

  // 3. 静态资源加版本号：index.html 的 js 有 7 天强缓存，不换 URL 用户会拿到旧代码
  html = html.replace(/src="(data\/[a-z]+\.js|app\.js)"/g, 'src="$1?v=' + VER + '"');

  // 4. 过长的标题（41 字符在 SERP 会被截断）
  html = html.replace(
    '<title>心理状态自评（PHQ-9 / GAD-7 / PSS-10）｜26 题免费在线筛查</title>',
    '<title>心理状态自评（PHQ-9/GAD-7/PSS-10）｜26 题免费在线测</title>'
  );

  if (html !== before) { fs.writeFileSync(p, html); touched++; console.log('更新', f); }
}

// 5. sitemap lastmod
const smPath = path.join(ROOT, 'sitemap.xml');
const sm = fs.readFileSync(smPath, 'utf8');
const sm2 = sm.replace(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/g, '<lastmod>' + TODAY + '</lastmod>');
if (sm2 !== sm) { fs.writeFileSync(smPath, sm2); console.log('更新 sitemap.xml'); }

console.log('完成，改动 ' + touched + ' 个页面');
