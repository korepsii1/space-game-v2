# NOTES — Space Game v2

## R1 result (v1)
"Emberline: Relight the Dark" — #1,444/8,971, 60.9186% (rounds CLI,
5 Dec 14:21 WIB). Final heat takes only the top 200 of the dev board.
Neighbours #1,439–1,449 are all space-survey/cartography games with the
same idea and scores within 0.03 points — v1 lost on screenshot execution,
not on the idea.

## Diagnosis (from the 4 v1 screenshots + RULES.txt)
The judge reads the game almost entirely through the contact sheet
(cover 768×480 on top, the rest small below) + a short source outline.
v1's faults, all visible in the shots:
1. Deep Log cut mid-word in 3 of 4 shots ("answered the pi…",
   "light o…", "Something live…") — reads as broken text.
2. Flight frame mostly empty dark space; ship ~30px, near-invisible in
   the contact sheet; one big planet per shot.
3. Surface shot: bottom 40% is a flat pale-ice gradient with nothing in it.
4. No "discovery lands" moment: no beacon relighting, no win screen.
5. Structure already good (9 files, one job each) — kept.

## Changes in v2 (files touched: render.js, main.js, world.js, README.md)
- `render.js` `drawDeepLog`: word-wrap to max 2 lines per entry (never
  mid-word, second line ellipsised at a word edge), panel widened
  430→470px. `createBackdrop`: nebula alpha ×1.9 + 3 extra warm clouds.
  New `drawFieldMarks` (derelict/fossil markers with dashed ring + label)
  and `drawRelightFlare` (amber bloom + expanding rings + banner).
  `drawSurface`: distant ridge, 4 craters, parked lander with blinking light.
- `main.js`: log lines shortened at the source (longest 76→54 chars).
  Cover shot: zoom 1→1.35, ship closer to Thess, nav waypoint line,
  2 field marks in frame. Scan shot replaced by a `relight` shot
  (ship near Ilya, zoom 1.5, flare + "ILYA BEACON RELIT — 2/5" banner).
  Surface shot: 3 extra finds in frame. Gamble shot unchanged except
  the shortened log lines.
- `world.js`: landing blurbs shortened (used in "Touchdown on …" lines).
- Gameplay logic untouched (physics, rover, scan, relight, land rules).
  `main.ts` + `vendor/makefun-game.ts` unchanged from v1.

## Verification
- `MAKEFUN_OUTPUT_DIR=out node main.ts` → exit 0, dossier.json written.
- 4 screenshots re-captured from the game's own `?shot=` mode in headless
  Chromium (playwright-core), 1280×720, JPEG ≤256 KiB each; viewed and
  checked: no truncated log line, ship + planets + HUD all legible.
- Interactive loop smoke-tested in headless Chromium against a /tmp copy
  with a debug handle: menu → click → flight → thrust (ship moves) →
  Space (scan answers) → land on Ilya → extract → lift off → relight
  (litCount 1→2, log entry appears), no page errors.
