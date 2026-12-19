# A video people watch to the end

Observations from watching many short videos, faceless and with a presenter — not laws. Test them on the person's
own videos, one change at a time, and keep what their numbers confirm. Numbers quoted inside other people's videos
(followers in a day, income) are not data: most of them advertise a service.

## Structure

| time | beat | what is in it |
|---|---|---|
| 0–3 s | hook | a promise or a statement at once — no greeting, no name, no «in this video»; the hook's card is on screen from the first frame |
| 3–7 s | stake (optional) | why it matters to the viewer, or their pain — one sentence; may be skipped |
| then | steps | numbered, the number on screen («Step 2 of 5») so the viewer sees how much is left; one thought per beat, the picture changes every 3–4 s |
| middle or before the end | open loop | a line of intrigue: «but this is not the most important part», «this card comes back in step four» |
| last 3–5 s | call | one: a code word, «save it», or a link; the last line may repeat a word of the hook, so a replay runs without a seam |

- **Length:** 30–90 s for short platforms; aim at 45–60 s. A long video needs chapters, not a faster voice.
- **Pace:** about 2.5 words a second, no pauses between thoughts; cut a long sentence in two.
- **One thought per video.** Two thoughts are two videos.
- **Numbers and things instead of adjectives:** «5 steps», «in one evening», «the archive arrives by itself» — not
  «simple and fast».
- **Eight blocks** for 30–40 s: hook → lead-in by the 10th second → value → loop → value → loop → value → call.

## Hooks

The first line decides. What works:

- **A result with a term or a number:** «how to set up X in one evening — five steps».
- **A list with a number:** «five things that…», «three rules…» — the number promises an end.
- **Start at the peak:** the middle of the action, a strong emotion or the conclusion — no backstory.
- **Triple hook:** context (what it is about, in the first words) → catch (a number, a pain, a surprise) → a turn
  the viewer did not expect.
- **Two roles:** «an ordinary hook — a hook worth a million», several pairs, then the trick revealed.
- **An example from the viewer's world:** a film, an everyday scene, their trade — not an abstraction.

What spoils a hook: a greeting and a name; «in this video I will tell you»; a question instead of a statement; a term
in the first line; a hook longer than 3–4 s. After voicing, the word marks show the hook's real length: tell the
person when it came out longer.

Four questions check a script: is there someone to root for, and what can they lose; does the viewer want to know
what comes next; is there a detail that changes the expectation; does a new question open right after the old one
is answered.

## Faceless delivery

- **One image per thought, literally by the phrase:** «permission» — a door, «one result» — a box with a tick,
  «in an evening» — the moon. One recurring image or character ties the video together.
- **Three styles, all built in code:** thin lines with a symbol per point; flat shapes and diagrams; interface
  mock-ups — cards of a screen, step by step (the simplest).
- **Subtitles one or two words at a time, behind the voice,** the key word on a coloured plate: many watch without
  sound, and the video must work that way.
- **Text on screen: six words at most,** out of the strips the interface covers (`engine/formats.js`, key g on the
  page shows them).
- **The plan is visible:** a step number, step dots, or a growing list.
- **A hard word:** an abbreviation the voice reads badly is a common word in speech and stays itself on screen.
- **Motion with meaning:** an object appears when its word begins, a relation is drawn when it is explained, the
  screen clears before the next idea. Complex animation does not save a weak topic.

## The call decides which reaction a video collects

| call | collects |
|---|---|
| a code word in the comments | comments and conversations — only if someone answers each one (an auto-reply or the person) |
| «save it», «send it to yourself» | likes, saves, reach |
| a link in the profile or a channel | visits and subscribers there; the fewest comments |

Decide with the person what to collect before the video and write it in `brief.md`. It is one variable: compare
videos with different calls, not everything at once. A code word is answered with a free thing: a prompt, a
template, a page.

## What not to believe

- Algorithm folklore («never post through the plus button», «keywords behind the yellow line», «post the same video
  five times») — check it before repeating it.
- A copied video: take the formula — structure, length, type of hook — never the text or the picture.

## The text next to a video

A post or a description beside a video adds what the frames do not show — the premise, the evidence, the
consequence, a link. It does not retell the frames. A frame of a silent loop carries no post text either: the loop
is the picture, the post is the words.

## Measure the pace

Do not match a reference by feel alone. Run `python3 tools/pace.py reference.mp4` (add its `words.json` only when
word marks already exist), then record ours and run `python3 tools/pace.py ours.mp4 voice/words.json`. Compare
duration, visual hits, motion, longest still stretch and, when available, speech pace and first-word time. Before
hand-over, ours should be within about 20% of the reference's measured pace. Useful defaults without a reference:
one visual hit every 1–1.5 seconds, no still stretch much longer than one second outside a deliberate pause, and
the voice beginning at the first frame.
