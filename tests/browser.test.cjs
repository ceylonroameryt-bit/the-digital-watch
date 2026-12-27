const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const { createServer } = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');

const chrome = [process.env.CHROME_BIN, 'google-chrome', 'chromium']
  .filter(Boolean).find(bin => spawnSync(bin, ['--version'], { stdio: 'ignore' }).status === 0);
const root = path.resolve(__dirname, '..');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

test('Chromium: search, filters, narrow layout, reactions, theme, feedback and mind map', {
  skip: !chrome && !process.env.CI ? 'Chrome not installed locally' : false,
  timeout: 90000
}, async t => {
  assert.ok(chrome, 'Chrome is required in CI');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ci-chrome-'));
  const server = createServer(async (req, res) => {
    try {
      const name = new URL(req.url, 'http://localhost').pathname;
      const file = path.resolve(root, '.' + name);
      assert.ok(file.startsWith(root + path.sep));
      res.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream');
      res.end(await fs.readFile(file));
    } catch { res.writeHead(404).end(); }
  }).listen(0, '127.0.0.1');
  t.after(() => { server.close(); server.closeAllConnections(); });
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const proc = spawn(chrome, ['--headless', '--no-sandbox', '--disable-dev-shm-usage',
    '--disable-background-networking', '--remote-debugging-port=0', '--user-data-dir=' + dir, 'about:blank'],
  { stdio: ['ignore', 'ignore', 'pipe'] });
  let browserLog = '';
  proc.stderr.on('data', chunk => { browserLog = (browserLog + chunk).slice(-2500); });
  t.after(async () => {
    proc.kill();
    if (proc.exitCode === null && proc.signalCode === null) await once(proc, 'exit');
    await fs.rm(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  const poll = async (fn, label, attempts = 100) => {
    for (let i = 0; i < attempts; i++) { const result = await fn(); if (result) return result; await sleep(80); }
    assert.fail('Timed out: ' + label);
  };
  const port = await poll(async () => {
    assert.equal(proc.exitCode, null, 'Chrome quit before opening DevTools: ' + browserLog);
    const ready = (await fs.readFile(path.join(dir, 'DevToolsActivePort'), 'utf8')
      .catch(() => '')).split('\n')[0];
    return /^\d+$/.test(ready) ? ready : '';
  }, 'browser startup', 300).catch(error => {
    throw Error(error.message + ': ' + browserLog, { cause: error });
  });
  const target = (await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()).find(x => x.type === 'page');
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  t.after(() => socket.close());
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  let id = 0;
  const pending = new Map();
  const errors = [];
  socket.addEventListener('message', event => {
    const msg = JSON.parse(event.data);
    if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
    if (pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  });
  const send = async (method, params = {}) => {
    const key = ++id;
    const msg = await new Promise(resolve => {
      pending.set(key, resolve);
      socket.send(JSON.stringify({ id: key, method, params }));
    });
    assert.ok(!msg.error, JSON.stringify(msg.error));
    return msg.result;
  };
  const js = async fn => {
    const r = await send('Runtime.evaluate', { expression: '(' + fn.toString() + ')()', returnByValue: true, awaitPromise: true });
    assert.ok(!r.exceptionDetails, r.exceptionDetails?.exception?.description);
    return r.result.value;
  };
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['https://*'] }); // The smoke test never calls ad, analytics or media services.
  const go = async name => {
    const r = await send('Page.navigate', { url: base + '/' + name });
    assert.ok(!r.errorText, r.errorText);
    await poll(async () => {
      const state = await js(() => [location.pathname + location.search, document.readyState]).catch(() => []);
      return state[0] === '/' + name && state[1] === 'complete';
    }, name);
  };
  await go('search.html');
  assert.deepEqual(await js(() => {
    const q = document.querySelector('#q');
    q.value = '1Password'; q.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('#searchTabs [data-type=investigations]').click();
    return [...document.querySelectorAll('.result:not([hidden]) a')].map(a => a.getAttribute('href'));
  }), ['behind-the-breach-05.html']);
  const thumb = await js(async () => {
    const img = document.querySelector('.result:not([hidden]) img');
    return (await fetch(img.src)).ok;
  });
  assert.equal(thumb, true, 'the investigation thumbnail loads');
  await go('episodes.html');
  assert.deepEqual(await js(() => {
    const visible = () => document.querySelectorAll('.ep-item:not([hidden])').length;
    const total = visible();
    const select = document.querySelector('#fSeries');
    select.value = 'playbook-monday'; select.dispatchEvent(new Event('change', { bubbles: true }));
    return [total, visible()];
  }), [60, 10]);
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
  await go('behind-the-breach-05.html');
  const result = await js(() => {
    const q = s => document.querySelector(s);
    const menu = q('#mBtn');
    menu.click();
    const mobileMenu = menu.getAttribute('aria-expanded') === 'true' && getComputedStyle(menu).display !== 'none';
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    const menuClosed = menu.getAttribute('aria-expanded') === 'false';
    q('#incident-mind-map summary').click();
    const map = q('#incident-mind-map details').open &&
      q('#incident-mind-map').getBoundingClientRect().right <= innerWidth + 1;
    q('.btn-like').click(); q('.btn-clap').click();
    const theme = document.documentElement.dataset.theme;
    q('.home-footer .theme-toggle-btn').click();
    const toggled = theme !== document.documentElement.dataset.theme;
    q('#fbMessage').value = 'Local browser test. Nothing sent.';
    q('#fbMessage').form.requestSubmit();
    const draft = !q('#fbEmailPreview').hidden && q('#fbEmailLink').href.startsWith('mailto:') &&
      q('#fbEmailBody').value.includes('Local browser test.');
    const schema = JSON.parse(q('script[type="application/ld+json"]').textContent);
    return { mobileMenu, menuClosed, map, toggled, draft, validSchema: schema['@type'] === 'BlogPosting',
      like: q('.btn-like').getAttribute('aria-pressed'), clap: q('.clap-count').textContent };
  });
  assert.deepEqual(result, { mobileMenu: true, menuClosed: true, map: true, toggled: true, draft: true,
    validSchema: true, like: 'true', clap: '1' });
  await go('behind-the-breach-05.html?check=persistence');
  assert.equal(await js(() => document.querySelector('.btn-like').getAttribute('aria-pressed')), 'true');
  // Cover one revised page from each series and one published investigation
  // at a phone width, with no external scripts or production requests.
  for (const article of [
    'article-10.html', 'security-in-5-minutes-02.html', 'threat-of-the-week-02.html',
    'playbook-monday-02.html', 'myth-vs-reality-02.html', 'tool-spotlight-02.html', 'behind-the-breach-01.html'
  ]) {
    await go(article);
    assert.ok(await js(() => {
      const summary = [...document.querySelectorAll('summary')]
        .find(el => el.textContent.trim() === 'Read the mind map as text');
      if (!summary) return false;
      summary.click();
      const details = summary.parentElement, rect = details.getBoundingClientRect();
      return details.open && details.textContent.trim().length > 90 && rect.left >= -1 && rect.right <= innerWidth + 1;
    }), 'expandable mind map fits on mobile: ' + article);
  }
  assert.deepEqual(errors, []);
});
