const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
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
