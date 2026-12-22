# Writing scenes

A scene is one entry of `SCENES` in `reel.html`, keyed by the beat id (`hook`, `stake`, `s1`…`sN`, `loop`, `cta`):

```js
s1: {
  svg: `…markup in a 790×640 viewBox…`,
  update(q, lt, b) {            // q(id) — an element of this scene; lt — seconds since the beat began; b — the beat
    draw(q('chk'), k(lt, wt(b, 'результат'), 0.45));
  },
},
```

`update` sets **everything** for time `lt` from scratch: no state between calls, no timers. The engine calls it
for every frame, in any order (scrubbing, recording).

## Helpers (globals of engine/reel.js)

| helper | gives |
|---|---|
| `wt(b, 'word')` | seconds from the beat's start to the first word starting with `word` (case and punctuation ignored); a missing word warns on the page and gives 0 |
| `k(lt, a, d)` | 0 → 1, eased, from `a` over `d` seconds |
| `kb(lt, a, d)` | the same with a small overshoot — a pop-in |
| `lerp(x, y, p)` | x → y |
| `clamp(p)` | 0…1 |
| `draw(el, p)` | draws a path with `pathLength="1"` to share `p`; hidden at 0 (no stray round cap) |
| `show(el, p, dy)` | fades in and slides up by `dy` |

A scene can also ask for a sound without changing the owner's script table:

```js
s1: {
  sounds: [{ word: 'card', name: 'pop' }, { word: 'result', name: 'hit' }],
  svg: `…`,
  update(q, lt, b) { … },
},
```

Names are `whoosh`, `pop`, `tick`, `hit`, and `riser`. `word` is a prefix resolved like `wt`; `at` is seconds from the beat's start, or with
`word` an offset from that word (`{ word: 'result', at: 0.3, name: 'hit' }`). Give like elements the same sound. The recorder adds a whoosh before every beat change and thins hand cues so they do
not crowd the voice. A riser starts 1.6 seconds before its named moment. Keep `hit` and `riser` for the few largest
moments. The editing page plays the same plan while it runs (button «эффекты» turns it off), a little
quieter under speech; the recorder's mix in `sound.py` is the final one.

## Classes (engine/reel.css; colours from the channel's style.css)

`ln` — a line (ink, 5 units, round caps); fills: `fw` card, `fm` mark, `fs` soft, `fi` ink; `no` — red stroke;
text: `t` bold ink, `tm` muted. Colours by variable: `var(--yes)`, `var(--mark)`, `var(--no)`.

## Sizes and place

- The scene box is 790×500 px of the frame, the viewBox 790×640: everything shows at ~0.78. Text inside a scene
  ≥ 34 units, a key label 40+. Lines 5, accents 7–12.
- Keep the picture in x 20…770, y 10…620. Above it — the step label and the card; below — dots and subtitle.
- Text that must be read goes into the card or the subtitle, not into the scene.

## Patterns

```js
// pop in on a word
show(q('man'), kb(lt, wt(b, 'человека'), 0.45), 30);

// draw a line or an arrow on a word
draw(q('arrow'), k(lt, wt(b, 'до'), 0.5));

// several items one after another from a word
['c0', 'c1', 'c2'].forEach((id, i) => show(q(id), kb(lt, wt(b, 'профиль') + i * 0.35, 0.45), 40));

// spread items between two words
const s = wt(b, 'codex'), e = Math.max(s + 1, wt(b, 'шагам'));
['b0', 'b1', 'b2'].forEach((id, i) => show(q(id), k(lt, lerp(s, e, i / 2), 0.4), 40));

// something flies along an arc between two words
const f0 = wt(b, 'автоматически'), f1 = wt(b, 'оплаты') + 0.3, p = k(lt, f0, f1 - f0);
q('zip').setAttribute('transform', `translate(${lerp(160, 630, p)} ${lerp(160, 290, p) - Math.sin(p * Math.PI) * 130})`);

// fade out an earlier image when the phrase moves on
q('push0').style.opacity = clamp(kb(lt, a, 0.45)) * (1 - k(lt, wt(b, 'идеи') - 0.1, 0.3));

// typing
q('typed').textContent = 'гайд'.slice(0, Math.max(0, Math.floor((lt - wt(b, 'напишите') - 0.2) / 0.12)));

// a counter
q('num').textContent = Math.min(3, Math.floor(Math.max(0, lt - wt(b, 'источника')) / 0.35));

// highlight growing under text
q('hl').setAttribute('width', 360 * k(lt, wt(b, 'метку'), 0.4));

// blinking
q('bad').style.opacity = lt > u ? 0.55 + 0.45 * Math.cos((lt - u) * 9) : 0;

// a crescent moon: a circle masked by a shifted circle
`<defs><mask id="m1"><rect width="790" height="640" fill="#fff"/><circle cx="712" cy="52" r="40" fill="#000"/></mask></defs>
 <circle class="fi" cx="690" cy="70" r="44" mask="url(#m1)"/>`
```

Ids are per scene (`q` searches only its svg; the engine keeps its own elements apart, so `card` or `play` in a scene
breaks nothing), but `mask`/`clipPath` ids are page-wide: make them unique.

## The step dots

They appear in the hook on the word given as `dotsAt` in `Reel.start({…, dotsAt: 'пять' })` (default: the
hook's last word), fill step by step and leave after the last step. A reel without step beats has none.

## Checking

Give every element about 1.2 seconds to arrive; a shorter slot often leaves text half-entered.

`node tools/record.mjs <reel> --sheet` — the middle and the frame just before the end of every beat, laid out in
pairs; `--sheet 1,3.5,4.6` — chosen seconds
(the hook's images one by one). Look for: overlap, text clipped or too small, a stray dot, a subtitle on two
lines (the engine shrinks it), an empty scene, a card ending with a short word (the engine glues them). In every
end frame, all text must be fully in.
