// rover.js — surface mode: drive the six-wheel rover across a landing
// site, scavenge fuel cells and relics, then lift back to the ship.

import { mulberry32 } from "./world.js";

export const ROVER_ACCEL = 300; // world units / s^2
export const ROVER_MAX_SPEED = 230;
export const ROVER_COLLECT_RADIUS = 30;
export const FUEL_CELL_VALUE = 12; // embers per fuel cell

// Look of each landing site: sky, ground, glowing cracks, ruins.
export const SURFACE_STYLE = {
  ilya: {
    skyTop: "#1c0f14", skyBot: "#57241a",
    ground: "#3a1f16", groundTop: "#7a4630",
    crack: "#ffb347", ruin: "#ff9a4d", glow: "#ff7a1a", dust: "#c96b3a",
  },
  karg: {
    skyTop: "#060d18", skyBot: "#12344a",
    ground: "#a8c8dc", groundTop: "#e8f4fa",
    crack: "#7fe7ff", ruin: "#9fe8ff", glow: "#7fe7ff", dust: "#9fd8ef",
  },
  marrow: {
    skyTop: "#0d0d12", skyBot: "#2a2430",
    ground: "#4a4238", groundTop: "#8a7f74",
    crack: "#ffd9a0", ruin: "#e8c890", glow: "#ffd9a0", dust: "#8a7f74",
  },
  hearth: {
    skyTop: "#071018", skyBot: "#0f3a30",
    ground: "#1e3a30", groundTop: "#3fae8a",
    crack: "#7fe7b0", ruin: "#8affc9", glow: "#7fe7b0", dust: "#3fae8a",
  },
};

export function makeSurface(site, seed) {
  const rnd = mulberry32(seed);
  const items = [];
  const spots = [-1250, -980, -720, -480, -260, -60, 140, 330, 560, 780, 1010, 1240];
  for (let i = 0; i < spots.length; i++) {
    items.push({
      x: spots[i] + (rnd() - 0.5) * 90,
      kind: i % 3 === 2 ? "relic" : "fuel",
      taken: false,
      bob: rnd() * Math.PI * 2,
    });
  }
  return {
    site: site,
    seed: seed,
    rover: { x: -140, vx: 0 },
    items: items,
    fuelFound: 0,
    relics: 0,
    hull: 100,
    range: 1500,
  };
}

// Rolling terrain: sum of sines, seeded per site.
export function surfaceHeight(s, x) {
  return (
    26 * Math.sin(x * 0.004 + s.seed * 0.7) +
    11 * Math.sin(x * 0.013 + s.seed * 1.7) +
    4 * Math.sin(x * 0.031 + s.seed * 2.9)
  );
}

export function surfaceSlope(s, x) {
  const h = 0.6;
  return (surfaceHeight(s, x + h) - surfaceHeight(s, x - h)) / (2 * h);
}

// Drive with A/D or arrows. Returns events: {type:'fuel'|'relic', ...}.
export function stepRover(s, input, dt) {
  const events = [];
  const r = s.rover;
  if (input.left) r.vx -= ROVER_ACCEL * dt;
  if (input.right) r.vx += ROVER_ACCEL * dt;
  r.vx *= Math.pow(0.12, dt); // rolling drag
  if (r.vx > ROVER_MAX_SPEED) r.vx = ROVER_MAX_SPEED;
  if (r.vx < -ROVER_MAX_SPEED) r.vx = -ROVER_MAX_SPEED;
  r.x += r.vx * dt;
  if (r.x < -s.range) { r.x = -s.range; r.vx = 0; }
  if (r.x > s.range) { r.x = s.range; r.vx = 0; }
  for (const it of s.items) {
    if (!it.taken && Math.abs(it.x - r.x) < ROVER_COLLECT_RADIUS) {
      it.taken = true;
      if (it.kind === "fuel") {
        s.fuelFound += FUEL_CELL_VALUE;
        events.push({ type: "fuel", amount: FUEL_CELL_VALUE });
      } else {
        s.relics += 1;
        events.push({ type: "relic" });
      }
    }
  }
  return events;
}

// Nearest uncollected item to the rover, if any.
export function nearestItem(s) {
  let best = null;
  let bd = 1e9;
  for (const it of s.items) {
    if (it.taken) continue;
    const d = Math.abs(it.x - s.rover.x);
    if (d < bd) { bd = d; best = it; }
  }
  return best ? { item: best, dist: bd } : null;
}
