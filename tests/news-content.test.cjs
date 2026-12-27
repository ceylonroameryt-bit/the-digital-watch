const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { parseHTML } = require('linkedom');
const news = require('../scripts/news-content.json');
test('December news edition contains five linked, evidence-backed briefs per section', () => {
  assert.equal(news.groups.length,9);
  const files = new Set();
  const index=fs.readFileSync('news.html','utf8');
  const search=fs.readFileSync('search.html','utf8');
  const sitemap=fs.readFileSync('sitemap.xml','utf8');
  for(const group of news.groups){
    assert.equal(group.articles.length,5);
    for(const a of group.articles){
      assert.ok(!files.has(a.file)); files.add(a.file);
      for(const f of ['title','facts','analysis','action','limits']) assert.ok(a[f].trim());
      assert.ok(a.refs.length>0);
      for(const r of a.refs) assert.match(news.sources[r][1],/^https:\/\//);
      const html=fs.readFileSync(a.file,'utf8');
      assert.ok(html.includes('Evidence and source record'));
      assert.ok(html.includes('What remains uncertain'));
      assert.ok(index.includes(a.file)); assert.ok(search.includes(a.file)); assert.ok(sitemap.includes(a.file));
    }
  }
  assert.equal(files.size,45);
});

test('breaking posts are dated, sourced from two or more sites, and published everywhere', () => {
  const today = new Date().toISOString().slice(0, 10);
  const pages = ['news.html', 'search.html', 'sitemap.xml'].map(f => fs.readFileSync(f, 'utf8'));
  const files = new Set();
  for (const a of news.breaking) {
    assert.match(a.file, /^news-breaking-\d{4}-\d{2}-\d{2}-[a-z0-9-]+\.html$/);
    assert.ok(a.file.includes(a.date) && a.date <= today, `${a.file} date`);
    assert.ok(!files.has(a.file)); files.add(a.file);
    for (const f of ['title', 'facts', 'analysis', 'action', 'limits']) assert.ok(a[f].trim(), `${a.file} ${f}`);
    const urls = a.refs.map(r => new URL(news.sources[r][1]));
    assert.ok(urls.every(u => u.protocol === 'https:' && !u.hostname.endsWith('.onion')));
    assert.ok(new Set(urls.map(u => u.hostname.replace(/^www\./, ''))).size >= 2, `${a.file} needs two different source sites`);
    const { document } = parseHTML(fs.readFileSync(a.file, 'utf8'));
    assert.equal(document.querySelector('h1').textContent, a.title);
    assert.ok(document.querySelector('.news-article').textContent.includes(a.limits));
    for (const p of pages) assert.ok(p.includes(a.file), `${a.file} is not listed: run node scripts/generate-hub-pages.mjs`);
  }
});
