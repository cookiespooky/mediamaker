# Silent loops

A loop is a short silent video whose last frame equals its first: a feed plays it again and again without a seam.
It is a picture of one idea — a scheme that moves — for a post, a site, a presentation.

## The order: HTML first

1. Agree on the composition in words: the one idea, the objects, the three or four states.
2. Draw it as an HTML page (`templates/loop.html`): open it in a browser, it plays in a loop with a grey frame
   around the output area.
3. Show frames to the person: `node tools/record.mjs <folder> --shot 0,3,7`. Change the page, not the video.
4. Only after the person agrees: `node tools/record.mjs <folder>` → `out/<folder>.mp4`.

## Drawing

- **One image per idea.** Two ideas are two loops.
- **Captions readable on a phone:** a frame is 1000 CSS px wide for 1920 px of video; a caption below 28 px is
  unreadable on a phone. A caption names the state («Rain brings the water back»), the post says the rest.
- **No post text on a frame.** The loop is the picture; the words go beside it.
- **Numbered states** (`L.caption(n, '…')`) show progress, like steps of a video.
- **Key words** in `<mark>` get the channel's highlight colour.

## The seam

- `run()` starts by putting every element into its first state; the page calls it again on every loop.
- Everything that changes during the loop returns before `HOW_LOOP` ends: classes removed, opacity back, the caption
  cleared with `L.caption(null)` at least 0.5 s before the end.
- Check: the frame at 0 and the frame one step before the end (`--shot 0,11.966` for a 12 s loop at 30 fps) must be
  the same picture. `python3 check.py` does this for the example.

## The clock

The recorder freezes the page's time: `engine/loop.js` replaces `setTimeout`, `requestAnimationFrame` and
`performance.now`, and `HOW_TICK(ms)` moves them frame by frame, together with CSS transitions and animations. So
every frame is exact and the same on every run. Use `L.at(ms, fn)` and `L.move(ms, duration, fn)` for anything that
moves; a raw `setInterval` or `Date.now()` escapes the clock.

## Formats

The page's frame class picks the format: `.f` 1000×562.5 → 1920×1080 (`index.html`), `.f.v` 562.5×1000 →
1080×1920 (`vertical.html`), `.f.sq` 1000×1000 → 1080×1080 (`square.html`), `.f.pt` 800×1000 → 1080×1350
(`portrait.html`). One folder may hold several pages of the same loop; `--format vertical` records `vertical.html`.
