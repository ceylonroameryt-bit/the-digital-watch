/* Homepage: series chooser and its dotted 3D symbol, drawn on a 2D canvas. */
(function () {
  'use strict';

  /* Google Translate is large, so it loads only for a saved language or when the language box is used. */
  var translateAsked = false;
  function loadTranslate() {
    if (translateAsked) return;
    translateAsked = true;
    var s = document.createElement('script');
    s.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit';
    document.body.appendChild(s);
  }
  var savedLang = /googtrans=\/[^/]+\/(?!en\b)/.test(document.cookie || '');
  try { savedLang = savedLang || (localStorage.getItem('ci_lang_code') || 'en') !== 'en'; } catch (e) { /* storage blocked */ }
  if (savedLang) window.addEventListener('load', loadTranslate);
  ['pointerover', 'focusin', 'click'].forEach(function (type) {
    document.addEventListener(type, function (e) {
      if (e.target.closest && e.target.closest('#ciLangNavWrap, #ciFloatingTranslateWrap')) loadTranslate();
    }, true);
  });

  var SHAPES = {
    'cybersecurity-for-everyone': { label: 'shield', color: '#FFEBBF', fill: 'M50 4 90 18v32c0 24-17 38-40 47C27 88 10 74 10 50V18Z', cut: 'M30 50 45 65 72 34' },
    'security-in-5-minutes': { label: 'stopwatch', color: '#DFE6F5', fill: 'M50 14a42 42 0 1 1 0 84a42 42 0 1 1 0-84ZM42 1h16v12H42Z', cut: 'M50 32V56L66 66' },
    'threat-of-the-week': { label: 'warning sign', color: '#FFE1A1', fill: 'M50 5 97 92H3Z', cut: 'M50 36V62M50 76V78' },
    'playbook-monday': { label: 'checklist', color: '#E9EDF7', fill: 'M16 12H36V4H64V12H84V97H16Z', cut: 'M28 38l5 5 9-11M50 38H72M28 60l5 5 9-11M50 60H72M50 82H72' },
    'myth-vs-reality': { label: 'eye', color: '#CFDAF0', fill: 'M2 50C22 14 78 14 98 50C78 86 22 86 2 50Z', cut: 'M50 32a18 18 0 1 1 0 36a18 18 0 1 1 0-36' },
    'tool-spotlight': { label: 'padlock', color: '#FFF2D6', fill: 'M20 46H80V96H20ZM28 46V30a22 22 0 0 1 44 0V46H60V30a10 10 0 0 0-20 0V46Z', cut: 'M50 62V80' }
  };
  var tabsBox = document.getElementById('seriesTabs');
  if (!tabsBox) return;
  var name = document.getElementById('seriesName'), desc = document.getElementById('seriesDesc'), link = document.getElementById('seriesLink');
  var current = '', onChoose = function () {};

  /* The page ships six links; with JavaScript they become buttons. */
  var tabs = [].slice.call(tabsBox.querySelectorAll('a')).map(function (a) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = a.className;
    b.textContent = a.textContent;
    ['data-series', 'data-desc', 'data-link'].forEach(function (k) { b.setAttribute(k, a.getAttribute(k)); });
    b.addEventListener('click', function () { choose(b); });
    a.replaceWith(b);
    return b;
  });
  tabsBox.setAttribute('role', 'group');
  tabsBox.setAttribute('aria-label', 'Choose a series');

  function mark(tab) {
    current = tab.getAttribute('data-series');
    tabs.forEach(function (t) { t.setAttribute('aria-pressed', String(t === tab)); });
  }
  function choose(tab) {
    mark(tab);
    name.textContent = tab.textContent;
    desc.textContent = tab.getAttribute('data-desc');
    link.textContent = tab.getAttribute('data-link');
    link.setAttribute('href', 'series.html#' + current);
    onChoose();
  }
  mark(tabs[0]);

  var el = document.getElementById('symbol'), pause = document.getElementById('symbolPause');
  var g = el && el.getContext && window.Path2D && el.getContext('2d');
  if (!g) return;

  var N = 3600, cache = {}, t = 0, raf = 0, last = 0, onScreen = true, paused = false;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var dot = '', disc = '';

  // Turn a 100 x 100 icon path into N points with depth
  function shape(id) {
    if (cache[id]) return cache[id];
    var c = document.createElement('canvas'); c.width = c.height = 200;
    var p = c.getContext('2d', { willReadFrequently: true }); p.scale(2, 2);
    p.fill(new Path2D(SHAPES[id].fill));
    p.globalCompositeOperation = 'destination-out'; p.lineWidth = 13; p.lineCap = p.lineJoin = 'round';
    p.stroke(new Path2D(SHAPES[id].cut));
    var d = p.getImageData(0, 0, 200, 200).data, face = [], edge = [], x, y;
    var on = function (x, y) { return x >= 0 && y >= 0 && x < 200 && y < 200 && d[(y * 200 + x) * 4 + 3] > 128; };
    for (y = 0; y < 200; y++) for (x = 0; x < 200; x++) if (on(x, y)) {
      face.push([x, y]);
      if (!on(x - 2, y) || !on(x + 2, y) || !on(x, y - 2) || !on(x, y + 2)) edge.push([x, y]);
    }
    var s = 7, r = function () { return (s = (s * 16807) % 2147483647) / 2147483647; }, out = [];
    for (var k = 0; k < N; k++) {
      var e = k % 5 < 3, l = e ? edge : face, q = l[Math.floor(r() * l.length)];
      out.push([(q[0] - 100) / 100, (q[1] - 100) / 100, e ? (r() - .5) * .42 : (r() < .5 ? -.21 : .21)]);
    }
    return cache[id] = out;
  }
  var pts = shape(current).map(function (p) { return p.slice(); });

  function draw(ang) {
    var W = 1160, H = 1120, c = Math.cos(ang), s = Math.sin(ang), k = el.width / W;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.globalAlpha = 1;
    g.clearRect(0, 0, W, H);
    g.fillStyle = disc || SHAPES[current].color; g.beginPath(); g.arc(W / 2, H / 2, 540, 0, 7); g.fill();
    g.fillStyle = dot;
    for (var n = 0; n < N; n++) {
      var p = pts[n], x = p[0] * c + p[2] * s, z = -p[0] * s + p[2] * c, f = 3 / (3 + z);
      g.globalAlpha = Math.max(.2, Math.min(1, .62 - z * 1.7));
      g.beginPath(); g.arc(W / 2 + x * f * 385, H / 2 + p[1] * f * 385, 4.4 * f, 0, 7); g.fill();
    }
  }
  function moveTowards(k) {
    var to = shape(current);
    for (var n = 0; n < N; n++) for (var a = 0; a < 3; a++) pts[n][a] += (to[n][a] - pts[n][a]) * k;
  }
  function step(now) {
    raf = requestAnimationFrame(step);
    if (now - last < 30) return; // about 30 frames a second is smooth enough for a slow turn
    // Same speed on every screen; a long gap counts as one ordinary frame
    var frames = Math.min(3, (now - last) / 16.7);
    last = now;
    moveTowards(1 - Math.pow(.93, frames));
    t += .008 * frames;
    draw(Math.sin(t) * .75);
  }
  function refresh() {
    cancelAnimationFrame(raf);
    // Only as many pixels as this screen can show
    var w = Math.min(1160, Math.round(el.clientWidth * Math.min(2, window.devicePixelRatio || 1)));
    if (w && w !== el.width) { el.width = w; el.height = Math.round(w * 28 / 29); }
    var css = getComputedStyle(document.documentElement);
    dot = css.getPropertyValue('--dot').trim();
    disc = css.getPropertyValue('--disc').trim();
    el.setAttribute('aria-label', '3D ' + SHAPES[current].label + ' made of dots');
    pause.hidden = reduce.matches;
    if (reduce.matches || paused) { moveTowards(1); draw(reduce.matches ? .45 : Math.sin(t) * .75); return; }
    if (!onScreen || document.hidden) return;
    last = performance.now();
    raf = requestAnimationFrame(step);
  }
  pause.addEventListener('click', function () {
    paused = !paused;
    pause.setAttribute('aria-label', paused ? 'Play animation' : 'Pause animation');
    pause.querySelector('path').setAttribute('d', paused ? 'M8 5l11 7-11 7z' : 'M8 5v14M16 5v14');
    refresh();
  });
  onChoose = refresh;
  reduce.addEventListener('change', refresh);
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('resize', refresh);
  new IntersectionObserver(function (seen) { onScreen = seen[seen.length - 1].isIntersecting; refresh(); }).observe(el);
  new MutationObserver(refresh).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  refresh();
})();
