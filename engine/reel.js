/* Reel engine: one voiced video as a page, in any format of engine/formats.js (<html data-format="…">,
   vertical when absent). A reel's reel.html loads this file, then defines
   BEATS (written by sync.py), VOICE (written by marks.py) and SCENES (its own), and calls
   Reel.start({ STEPS, BEATS, VOICE, SCENES }).

   The whole frame is a function of time: render(t). Editing — play, seek, step through beats;
   recording — record.mjs opens reel.html?record and calls REEL.render(t) frame by frame.
   Scenes anchor to words, not seconds: wt(b, 'word') is when that word starts inside beat b,
   from an estimate until the voice exists, then from the voice's own word marks.

   A scene may declare sounds: [{ word: 'result', name: 'pop' }]. The recorder adds
   those to automatic whooshes at beat changes. See references/scenes.md. The editing page
   plays the same plan from engine/sfx/ (button «эффекты»), a little quieter under speech,
   as the recorder mixes it; the recorder's mix is the final one. */

const RU = (document.documentElement.lang || 'ru').startsWith('ru');
const ENGINE_SRC = document.currentScript && document.currentScript.src;
const FORMAT = document.documentElement.dataset.format || 'vertical';
const TEXT = RU
  ? { step: (n, m) => `Шаг ${n} из ${m}`, safe: 'зона', sfx: 'эффекты', sec: 'с',
      noSfx: 'нет engine/sfx/: эффекты не слышно — обновите engine/ (new.py --engine)',
      stale: 'текст поменялся после озвучки: время по оценке — запустите voice.py и marks.py',
      noWord: (id, w) => `сцена ${id} ждёт слово «${w}», его нет в речи`, noScene: id => `нет сцены для такта ${id}` }
  : { step: (n, m) => `Step ${n} of ${m}`, safe: 'safe zone', sfx: 'effects', sec: 's',
      noSfx: 'engine/sfx/ is missing: effects are silent — refresh engine/ (new.py --engine)',
      stale: 'the text changed after the voice: times are estimated — run voice.py and marks.py',
      noWord: (id, w) => `scene ${id} waits for the word "${w}", the speech has none`, noScene: id => `no scene for beat ${id}` };

/* timing of the estimate; voice.py uses the same LEAD and GAP */
const WPS = 2.5, LEAD = 0.25, GAP = 0.45, TAIL = 1.2;
const PAUSE = { '.': 0.28, '?': 0.3, '!': 0.3, ',': 0.14, ':': 0.2, '-': 0.14 };
/* short words: a subtitle glues them to the next word; a card never ends a line with them */
const SHORT = new Set(['в', 'и', 'а', 'на', 'до', 'за', 'из', 'с', 'к', 'о', 'от', 'по', 'не', 'это', 'что', 'его', 'её', 'он', 'я',
  'a', 'an', 'the', 'to', 'of', 'in', 'on', 'for', 'and', 'or', 'at', 'by', 'is', 'it']);
const GLUE = /(^|\s)(и|в|с|к|о|а|до|за|из|от|на|по|не|для|как|что|a|an|the|to|of|in|on|for|and|or)\s/gi;

const WARN = new Set();
const clean = w => w.replace(/[.,?!:;«»"“”]+/g, '');
const syl = w => (clean(w).match(/[аеёиоуыэюяaeiouy]/gi) || []).length || 1;

/* easing and scene helpers */
const clamp = x => Math.max(0, Math.min(1, x));
const ease = x => { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const back = x => { x = clamp(x); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
const k = (lt, a, d = 0.5) => ease((lt - a) / d);          // 0→1 eased, starting at a, lasting d
const kb = (lt, a, d = 0.5) => back((lt - a) / d);         // the same with a small overshoot: a pop
const lerp = (a, b, p) => a + (b - a) * p;
const draw = (el, p) => { el.style.strokeDasharray = 1; el.style.strokeDashoffset = 1 - clamp(p); el.style.opacity = p > 0.001 ? 1 : 0; };
const show = (el, p, dy = 30) => { el.style.opacity = clamp(p); el.setAttribute('transform', `translate(0 ${(1 - clamp(p)) * dy})`); };
/* local time at which the word starting with `prefix` begins inside beat b */
function wt(b, prefix) {
  const w = b.words.find(x => clean(x.w).toLowerCase().startsWith(prefix.toLowerCase()));
  if (!w) { WARN.add(TEXT.noWord(b.id, prefix)); return 0; }
  return w.t0 - b.t0;
}

const SOUND_NAMES = new Set(['whoosh', 'pop', 'tick', 'hit', 'riser']);
function soundPlan(beats, scenes) {
  const cuts = beats.slice(1).map(b => ({ name: 'whoosh', at: Math.max(0, b.t0 - 0.12), beat: b.id, automatic: true }));
  const requested = [];
  beats.forEach(b => {
    const sounds = scenes[b.id] && scenes[b.id].sounds;
    (Array.isArray(sounds) ? sounds : sounds ? [sounds] : []).forEach(cue => {
      if (!SOUND_NAMES.has(cue.name)) { WARN.add(`unknown sound "${cue.name}" in scene ${b.id}`); return; }
      let target = b.t0 + (+cue.at || 0);
      if (cue.word) target += wt(b, cue.word);   // with both, at is an offset from the word
      const at = cue.name === 'riser' ? Math.max(0, target - 1.6) : Math.max(0, target);
      requested.push({ name: cue.name, at, beat: b.id, word: cue.word || null, automatic: false });
    });
  });

  /* Cuts always play. Hand cues stay sparse: no collision, light cues at least 0.4 s apart
     (a row of like elements keeps a sound each), and a couple of seconds between the large
     hit/riser moments. */
  const kept = [...cuts];
  requested.sort((a, b) => a.at - b.at).forEach(cue => {
    const light = cue.name === 'pop' || cue.name === 'tick';
    const large = cue.name === 'hit' || cue.name === 'riser';
    if (kept.some(other => Math.abs(other.at - cue.at) < (light ? .35 : .25))) return;
    if (light && kept.some(other => (other.name === 'pop' || other.name === 'tick') && Math.abs(other.at - cue.at) < 0.4)) return;
    if (large && kept.some(other => (other.name === 'hit' || other.name === 'riser') && Math.abs(other.at - cue.at) < 2)) return;
    kept.push(cue);
  });
  return kept.sort((a, b) => a.at - b.at);
}

const Reel = {
  /* formats.js lies next to this file; it is loaded first, so its numbers have one home */
  start(opts) {
    if (window.MEDIA_FORMATS || !ENGINE_SRC) return Reel.run(opts);
    const s = document.createElement('script');
    s.src = new URL('formats.js', ENGINE_SRC).href;
    s.onload = () => Reel.run(opts);
    s.onerror = () => { WARN.add('engine/formats.js is missing: refresh engine/ (new.py --engine)'); Reel.run(opts); };
    document.head.appendChild(s);
  },
  run({ STEPS = 0, BEATS, VOICE = null, SCENES, dotsAt = null }) {
    const F = (window.MEDIA_FORMATS || {})[FORMAT] || { width: 1080, height: 1920, safe: { top: 0, right: 0, bottom: 0, left: 0 } };
    if (!(window.MEDIA_FORMATS || {})[FORMAT] && window.MEDIA_FORMATS) WARN.add('unknown format: ' + FORMAT);
    const W = F.width, H = F.height, z = F.safe;
    /* the interface's covered strips, from formats.js: key g shows them */
    const safe = [[0, 0, W, z.top], [0, H - z.bottom, W, z.bottom], [W - z.right, z.top, z.right, H - z.top - z.bottom],
      [0, z.top, z.left, H - z.top - z.bottom]].filter(r => r[2] > 0 && r[3] > 0)
      .map(([l, t, w, h]) => `<div class="safe" style="left:${l}px;top:${t}px;width:${w}px;height:${h}px"></div>`).join('');
    /* the engine's own elements, taken before the scenes join the page: a scene may reuse any id */
    const OWN = {};
    const $ = id => OWN[id] || document.getElementById(id);
    document.body.insertAdjacentHTML('afterbegin', `
      <div class="wrap" id="wrap"><div class="frame ${FORMAT}" id="frame" style="width:${W}px;height:${H}px">
        <div class="counter"><span id="counter"></span></div>
        <div class="card" id="card"></div>
        <div class="scene" id="scene"></div>
        <div class="dots" id="dots"></div>
        <div class="sub" id="sub"></div>
        ${safe}
      </div></div>
      <audio id="vo" preload="auto"></audio>
      <div class="ui" id="ui"><button id="play">▶︎</button><input type="range" id="seek" min="0" step="0.01">
        <span class="time" id="time"></span><button id="safe">${TEXT.safe}</button><button id="sfx" class="on">${TEXT.sfx}</button><span id="chips"></span>
        <div id="warn"></div></div>`);
    document.querySelectorAll('[id]').forEach(e => { OWN[e.id] = OWN[e.id] || e; });

    /* the estimate: syllables, pauses on punctuation, a gap between beats */
    const toks = BEATS.map(b => b.say.split(/\s+/).filter(Boolean));
    const all = toks.flat().filter(t => t !== '-');
    const secPerSyl = (all.length / WPS) / all.reduce((n, w) => n + syl(w), 0);
    let t = LEAD;
    BEATS.forEach((b, i) => {
      b.t0 = t; b.words = [];
      toks[i].forEach(tok => {
        if (tok === '-') { t += PAUSE['-']; return; }
        const d = syl(tok) * secPerSyl;
        b.words.push({ w: tok, t0: t, t1: t + d });
        t += d + (PAUSE[tok.slice(-1)] || 0);
      });
      b.t1 = t; t += GAP;
    });
    /* the voice's own word marks replace it, while they still fit the text */
    let voiced = false;
    if (VOICE) {
      voiced = VOICE.beats.length === BEATS.length && VOICE.beats.every((v, i) => v.id === BEATS[i].id &&
        v.words.map(w => w.w).join(' ') === toks[i].filter(x => x !== '-').join(' '));
      if (voiced) VOICE.beats.forEach((v, i) => Object.assign(BEATS[i], { t0: v.t0, t1: v.t1, words: v.words }));
      else WARN.add(TEXT.stale);
    }
    BEATS.forEach((b, i) => { b.end = i + 1 < BEATS.length ? BEATS[i + 1].t0 : b.t1 + TAIL; });
    const DURATION = BEATS[BEATS.length - 1].end;
    const SOUNDS = soundPlan(BEATS, SCENES);

    /* subtitle chunks: a full word closes a chunk, a short word leans on the next */
    BEATS.forEach(b => {
      b.chunks = []; let cur = [];
      b.words.forEach((w, i) => {
        cur.push(w);
        const punct = /[.,?!:]$/.test(w.w) || b.say.includes(w.w + ' -');
        if (!b.words[i + 1] || punct || !SHORT.has(clean(w.w).toLowerCase())) { b.chunks.push(cur); cur = []; }
      });
      b.keys = (b.key || []).flatMap(x => x.toLowerCase().split(/\s+/));
    });
    const isKey = (b, w) => b.keys.some(x => clean(w).toLowerCase().startsWith(x));

    /* scenes: one svg per beat, viewBox 790×640 */
    BEATS.forEach(b => {
      const s = SCENES[b.id] || (WARN.add(TEXT.noScene(b.id)), SCENES[b.id] = { svg: '', update() {} });
      const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      el.setAttribute('viewBox', '0 0 790 640');
      el.innerHTML = s.svg; el.style.display = 'none';
      $('scene').appendChild(el);
      b.el = el; b.q = id => el.querySelector('#' + id);
    });
    for (let i = 0; i < STEPS; i++) $('dots').appendChild(Object.assign(document.createElement('div'), { className: 'dot' }));
    const dots = [...$('dots').children];
    const first = BEATS[0];
    const dotsT = first.t0 + (dotsAt ? wt(first, dotsAt) : first.words[first.words.length - 1].t0 - first.t0);

    function render(t) {
      t = Math.max(0, Math.min(DURATION, t));
      let i = BEATS.findIndex(b => t < b.end); if (i < 0) i = BEATS.length - 1;
      const b = BEATS[i], lt = t - b.t0, d = b.end - b.t0;
      const enter = i === 0 ? 1 : k(lt, -0.05, 0.3), leave = i === BEATS.length - 1 ? 1 : 1 - k(lt, d - 0.25, 0.25);
      const a = Math.min(enter, leave);

      BEATS.forEach((x, j) => { x.el.style.display = j === i ? '' : 'none'; });
      b.el.style.opacity = a;
      SCENES[b.id].update(b.q, lt, b);

      $('card').textContent = b.card.replace(GLUE, '$1$2 ').replace(/-/g, '‑');
      $('card').style.opacity = a; $('card').style.transform = `translateY(${(1 - enter) * 24}px)`;
      $('counter').textContent = b.step ? TEXT.step(b.step, STEPS) : '';
      $('counter').parentNode.style.opacity = a;

      /* step dots: appear in the hook, fill step by step, leave after the steps */
      const dotsOn = !b.step && i > 0 ? 1 - k(lt, 0, 0.3) : 1;
      dots.forEach((el, n) => {
        el.style.opacity = k(t, dotsT + n * 0.12, 0.3) * dotsOn;
        const done = b.step && n < b.step - 1, cur = b.step && n === b.step - 1;
        el.style.background = done ? 'var(--ink)' : cur ? 'var(--mark)' : 'var(--bg)';
        el.style.transform = `scale(${cur ? 1 + 0.25 * (1 - k(lt, 0, 0.4)) : 1})`;
      });

      /* subtitle: the chunk whose first word has started; never wraps, shrinks to fit */
      const ch = [...b.chunks].reverse().find(c => t >= c[0].t0), sub = $('sub');
      if (!ch || t > b.t1 + 0.35) sub.innerHTML = '';
      else {
        sub.innerHTML = ch.map(w => { const s = clean(w.w) + (w.w.endsWith('?') ? '?' : ''); return isKey(b, w.w) ? `<mark>${s}</mark>` : s; }).join(' ');
        const p = clamp((t - ch[0].t0) / 0.12);
        sub.style.transform = 'none';
        const fit = Math.min(1, sub.clientWidth / sub.scrollWidth);
        sub.style.transform = `scale(${(0.92 + 0.08 * p) * fit})`; sub.style.opacity = 0.4 + 0.6 * p;
      }
    }

    /* editing controls; ?record hides them, ?t=12 opens at second 12 */
    const Q = new URLSearchParams(location.search), RECORD = Q.has('record'), vo = $('vo');
    if (RECORD) document.body.classList.add('record');
    if (voiced) vo.src = VOICE.src;
    let T = +(Q.get('t') || 0), playing = false, last = 0;
    const fitFrame = () => {
      const s = RECORD ? 1 : Math.min((innerHeight - 70) / H, (innerWidth - 20) / W);
      $('frame').style.transform = `scale(${s})`;
      $('wrap').style.width = W * s + 'px'; $('wrap').style.height = H * s + 'px';
    };
    const paint = () => { render(T); $('warn').textContent = [...WARN].join(' · '); $('seek').value = T; $('time').textContent = `${T.toFixed(2)} / ${DURATION.toFixed(2)} ${TEXT.sec}`; };
    const seek = to => { T = Math.max(0, Math.min(DURATION, to)); if (voiced) vo.currentTime = T; paint(); };
    /* the effects plan, heard while playing: one preloaded element per name, a clone per cue;
       under a spoken word -4 dB, as sound.py ducks it */
    const SFX = {}, SPOKEN = BEATS.flatMap(b => b.words || []);
    let sfxOn = !RECORD;
    if (!RECORD && ENGINE_SRC) new Set(SOUNDS.map(c => c.name)).forEach(n => {
      const a = new Audio(new URL(`sfx/${n}.wav`, ENGINE_SRC).href); a.preload = 'auto';
      a.onerror = () => { WARN.add(TEXT.noSfx); $('warn').textContent = [...WARN].join(' · '); };
      SFX[n] = a;
    });
    const sfxPlay = (from, to) => {
      if (!sfxOn || to <= from || to - from > 0.5) return;
      SOUNDS.forEach(c => {
        if (!(c.at > from && c.at <= to) || !SFX[c.name]) return;
        const a = SFX[c.name].cloneNode(), under = SPOKEN.some(w => c.at >= w.t0 - 0.03 && c.at <= w.t1 + 0.03);
        a.volume = under ? 0.3 : 0.45; a.play().catch(() => {});
      });
    };
    const loop = now => {
      if (!playing) return;
      const was = T;
      T = voiced && !vo.paused && vo.currentTime < vo.duration - 0.02 ? vo.currentTime : T + (now - last) / 1000;
      last = now;
      sfxPlay(was, T);
      if (T >= DURATION) { T = DURATION; playing = false; $('play').textContent = '▶︎'; }
      paint(); requestAnimationFrame(loop);
    };
    const toggle = () => {
      if (T >= DURATION) T = 0;
      playing = !playing; $('play').textContent = playing ? '❚❚' : '▶︎'; last = performance.now();
      if (voiced) { if (playing) { vo.currentTime = T; vo.play(); } else vo.pause(); }
      if (playing) requestAnimationFrame(loop);
    };
    $('seek').max = DURATION;
    $('seek').oninput = e => seek(+e.target.value);
    $('play').onclick = toggle;
    $('safe').onclick = () => { document.body.classList.toggle('show-safe'); $('safe').classList.toggle('on'); };
    $('sfx').onclick = () => { sfxOn = !sfxOn; $('sfx').classList.toggle('on', sfxOn); };
    BEATS.forEach(b => { const c = document.createElement('button'); c.textContent = b.id; c.onclick = () => seek(b.t0); $('chips').appendChild(c); });
    addEventListener('keydown', e => {
      if (e.code === 'Space') { e.preventDefault(); toggle(); }
      if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') {
        const dir = e.code === 'ArrowRight' ? 1 : -1;
        if (e.shiftKey) { const i = BEATS.findIndex(b => T < b.end); seek(BEATS[Math.max(0, Math.min(BEATS.length - 1, (i < 0 ? BEATS.length - 1 : i) + dir))].t0); }
        else seek(T + dir);
      }
      if (e.key === 'g') $('safe').click();
    });
    addEventListener('resize', fitFrame);
    window.REEL = { format: FORMAT, width: W, height: H, duration: DURATION, beats: BEATS, sounds: SOUNDS,
      render, warnings: WARN, voice: voiced ? VOICE.src : null };
    /* paint first: laying the text out is what starts its font loading; then wait for the fonts */
    fitFrame(); paint(); void document.body.offsetHeight;
    document.fonts.ready.then(() => { fitFrame(); paint(); window.REEL_READY = true; });
  },
};
