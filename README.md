# space-game-v2

[![Bounty](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![Rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/korepsii1/space-game-v2/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![Reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/korepsii1/space-game-v2/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

EMBERLINE — a space exploration game. Ember, the red dwarf at the heart of
the system, is dying, and its five beacons have gone dark. Fly out on the
last embers of fuel, ping the void, land the rover, and relight every beacon
before the dark wins.

Fly with thrust and drift, slingshot around the ringed gas giant Thess to
reach the outer dark cheaply, scan for derelicts, fossils and fuel caches,
and drive the six-wheel rover across cracked ice plains to scavenge the
embers you need to push deeper — or burn home.

## What changed in v2

v1 ranked #1,444/8,971 in R1 (60.9186%) — the final heat only takes the top
200 of the dev board, and the judge reads the game almost entirely through
its contact sheet of screenshots. v1's game was complete, but its screenshots
were not: log lines were cut off mid-word in 3 of 4 shots, the flight frame
was mostly empty dark space with a ~30px ship, the surface shot was 40%
featureless ice, and no shot showed a beacon actually relighting. v2 fixes
exactly that, and nothing else about the game:

- Deep Log wraps at word boundaries (never mid-word) in a wider panel, and
  the longest log lines were shortened at the source.
- Closer shot cameras (zoom 1.35–1.5), a brighter nebula, a nav line to
  Thess, and derelict + fossil discovery markers in the cover frame.
- The scan shot is replaced by a relight moment: Ilya's beacon flaring back
  with an amber bloom and the banner "ILYA BEACON RELIT — 2/5".
- The surface shot gains a distant ridge, craters, a parked lander, and
  three extra finds in frame.

## Run it

Open `game/index.html` in a desktop browser, or serve the `game/` folder
with any static file server. No network needed: all art is procedural
canvas 2D and all sound is synthesized WebAudio.

## Play

- WASD / Arrow keys — thrust (flight) / drive the rover (surface)
- Space — scan ping: reveals derelicts, beacons, fossils and caches
- E — land on a planet / extract a relic or fuel cell / lift off
- F — relight a beacon (costs 5 embers) when close to it
- Click — set a nav waypoint
- R — fly again after winning or running out of embers

Win by relighting all five beacons. Lose when the embers run out.

Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
