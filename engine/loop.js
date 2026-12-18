/* Shared helpers of the infographic loops: include before the page's own script, which builds the frame with
   window.L and calls L.go(loopMs, run). ?hold — the recorder's clock: HOW_TICK(ms) moves timers and CSS transitions frame by frame, HOW_START() runs one
   loop. Without ?hold the loop repeats in the browser. The loop's last frame must equal its first. */
(function () {
  var hold = new URLSearchParams(location.search).has('hold');
  if (hold) (function () {
    var now = 0, seq = 0, timers = [], frames = [], start = new WeakMap();
    performance.now = function () { return now; };
    window.setTimeout = function (fn, ms) { timers.push({ at: now + (ms || 0), n: seq++, fn: fn }); return seq; };
    window.requestAnimationFrame = function (cb) { frames.push(cb); return frames.length; };
    window.HOW_TICK = function (dt) {
      var end = now + (dt || 0);
      for (;;) {
        timers.sort(function (a, b) { return a.at - b.at || a.n - b.n; });
        if (!timers.length || timers[0].at > end) break;
        var t = timers.shift(); now = Math.max(now, t.at); t.fn();
      }
      now = end;
      var ff = frames; frames = []; ff.forEach(function (cb) { cb(now); });
      document.getAnimations().forEach(function (a) {
        var s = start.get(a); if (s == null) { s = now; start.set(a, s); }
        var t = now - s, e = a.effect ? a.effect.getComputedTiming().endTime : Infinity;
        if (isFinite(e) && t >= e) { try { a.finish(); } catch (x) {} } else { a.pause(); a.currentTime = t; }
      });
    };
  })();

  var f = document.querySelector('.f');
  if (!hold) {
    f.classList.add('preview-frame');
    f.style.position = 'fixed'; f.style.left = '50%'; f.style.top = '50%'; f.style.transformOrigin = '50% 50%';
    var fitPreviewFrame = function () {
      var scale = Math.max(0.1, Math.min((innerWidth - 24) / f.offsetWidth, (innerHeight - 24) / f.offsetHeight, 1));
      f.style.transform = 'translate(-50%, -50%) scale(' + scale + ')';
    };
    addEventListener('resize', fitPreviewFrame); fitPreviewFrame();
  }
  var NS = 'http://www.w3.org/2000/svg';
  var TICK = '<svg viewBox="0 0 24 24"><path d="M5.5 12.5l4.2 4.2 8.8-9.4"/></svg>';
  var CROSS = '<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17"/></svg>';
  var L = {
    f: f, TICK: TICK, CROSS: CROSS,
    el: function (tag, cls, html, parent) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; (parent || f).appendChild(e); return e; },
    svg: function (tag, a, parent) { var e = document.createElementNS(NS, tag); for (var k in a) e.setAttribute(k, a[k]); (parent || f).appendChild(e); return e; },
    at: function (ms, fn) { setTimeout(fn, ms); },
    pos: function (e, x, y) { e.style.left = x + 'px'; e.style.top = y + 'px'; return e; },
    /* eased tween on timers, so the recorder's clock moves it */
    move: function (ms, dur, fn, done, lin) {
      var n = Math.max(1, Math.ceil(dur / 16));
      for (var s = 0; s <= n; s++) (function (s) {
        setTimeout(function () { var k = s / n; fn(lin ? k : 1 - Math.pow(1 - k, 3)); if (s === n && done) done(); }, ms + s * dur / n);
      })(s);
    },
    card: function (x, y, parent) { var c = L.el('div', 'card', '<i></i><i></i><i></i>', parent); return L.pos(c, x, y); },
    caption: function (num, html) {
      var cap = f.querySelector('.cap') || L.el('div', 'cap', '<b></b><span></span>');
      cap.classList.remove('is-on');
      if (html == null) {
        if (f.classList.contains('v')) f.classList.remove('content-ready');
        return;
      }
      setTimeout(function () {
        var s = cap.querySelector('span'); cap.querySelector('b').textContent = num || ''; s.innerHTML = html; s.style.fontSize = '';
        if (!f.classList.contains('v') && cap.offsetWidth > 912) s.style.fontSize = Math.floor(38 * 852 / (cap.offsetWidth - 60)) + 'px';
        cap.classList.add('is-on');
        if (f.classList.contains('v') && !f.classList.contains('content-ready')) {
          setTimeout(function () { f.classList.add('content-ready'); }, 450);
        }
      }, cap.classList.contains('was') ? 300 : 0);
      cap.classList.add('was');
    }
  };
  window.L = L;
  /* the page builds its static frame with L, then calls L.go(loopMs, run) */
  L.go = function (ms, run) {
    window.HOW_LOOP = ms;
    if (hold) window.HOW_START = run;
    else setTimeout(function again() { run(); setTimeout(again, ms); }, 400);
  };
})();
