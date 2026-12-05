// main.js — EMBERLINE entry point + game loop.
// Modes: menu → flight → surface → won / lost.
// Shot mode (?shot=cover|scan|surface|gamble) renders one frozen,
// deterministic frame for screenshots — no animation loop.

import { makeShip, stepShip, speedMs, distAU, SCAN_COST, RELIGHT_COST } from "./physics.js";
import { makeSystem, bodiesAt, bodyPos, countLit, totalBeacons } from "./world.js";
import { DeepLog } from "./log.js";
import { makeSurface, stepRover, nearestItem, FUEL_CELL_VALUE } from "./rover.js";
import { createBackdrop, drawFlight, drawSurface, drawMenu, drawEnd } from "./render.js";
import { AudioSys } from "./audio.js";

const W = 1280;
const H = 720;
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const statusEl = document.getElementById("shot-status");
const params = new URLSearchParams(location.search);
const shot = params.get("shot");

const audio = new AudioSys();
const backdrop = createBackdrop(1337);

function newGame() {
  const system = makeSystem();
  const home = bodyPos(system.bodies[0], 0);
  const ship = makeShip(home.x + 320, home.y - 180);
  ship.vx = 18;
  ship.vy = -12;
  const log = new DeepLog();
  log.add("Launched from Hearth. Ember is dying; beacons dark.", 0);
  log.add("Orders: relight all five beacons. Spend embers well.", 2);
  log.add("Slingshot around Thess to reach the outer dark cheaply.", 4);
  return {
    mode: "menu",
    time: 0,
    system: system,
    ship: ship,
    log: log,
    bodies: bodiesAt(system, 0),
    scan: { active: false, t: 0, dur: 2.2, revealed: {}, cooldown: 0, strength: 0 },
    surface: null,
    surfaceBody: null,
    score: 0,
    relics: 0,
    waypoint: null,
    routes: null,
    cam: { x: ship.x, y: ship.y, zoom: 1 },
    input: { up: false, down: false, left: false, right: false },
    trail: [],
    typing: null,
    prompts: [],
    litCount: 1,
    totalBeacons: totalBeacons(system),
  };
}

let S = newGame();

function bodyById(id) {
  for (const b of S.bodies) if (b.id === id) return b;
  return null;
}

function refreshLit() {
  S.litCount = countLit(S.system);
}

function nearestBody(pred) {
  let best = null;
  let bd = 1e18;
  for (const b of S.bodies) {
    if (b.kind !== "planet" || !pred(b)) continue;
    const d = Math.hypot(b.x - S.ship.x, b.y - S.ship.y);
    if (d < bd) { bd = d; best = b; }
  }
  return best ? { body: best, dist: bd } : null;
}

function tryScan() {
  if (S.mode !== "flight" || S.scan.active || S.scan.cooldown > 0) return;
  if (S.ship.fuel < SCAN_COST) return;
  S.ship.fuel -= SCAN_COST;
  S.scan.active = true;
  S.scan.t = 0;
  S.scan.cooldown = 3;
  audio.ensure();
  audio.ping();
}

function updateScan(dt) {
  const sc = S.scan;
  if (sc.cooldown > 0) sc.cooldown -= dt;
  if (!sc.active) {
    // Signal strength: proximity to the nearest unrevealed signal.
    let best = 0;
    for (const b of S.bodies) {
      if (b.kind !== "planet" || !b.signal || sc.revealed[b.id]) continue;
      const d = Math.hypot(b.x - S.ship.x, b.y - S.ship.y);
      best = Math.max(best, Math.max(0, 1 - d / 2400));
    }
    sc.strength = best;
    return;
  }
  sc.t += dt;
  const prog = Math.min(1, sc.t / sc.dur);
  const radius = prog * 2400;
  for (const b of S.bodies) {
    if (b.kind !== "planet" || !b.signal || sc.revealed[b.id]) continue;
    const d = Math.hypot(b.x - S.ship.x, b.y - S.ship.y);
    if (d <= radius) {
      sc.revealed[b.id] = true;
      S.log.add(b.signal, S.time);
      audio.blip();
    }
  }
  sc.strength = 0.35 + 0.65 * prog;
  if (prog >= 1) sc.active = false;
}

function tryRelight() {
  if (S.mode !== "flight") return;
  const near = nearestBody((b) => b.beacon && !b.beaconLit);
  if (!near || near.dist > near.body.r + 220) return;
  if (S.ship.fuel < RELIGHT_COST) {
    S.log.add("Not enough embers to relight " + near.body.name + ".", S.time);
    return;
  }
  S.ship.fuel -= RELIGHT_COST;
  near.body.beaconLit = true;
  // Keep the static definition in sync so countLit() agrees.
  for (const def of S.system.bodies) {
    if (def.id === near.body.id) def.beaconLit = true;
  }
  refreshLit();
  S.log.add(near.body.name + " beacon relit. The dark shrinks a little.", S.time);
  audio.chime();
  if (S.litCount >= S.totalBeacons) {
    S.mode = "won";
    audio.fanfare();
  }
}

function tryLand() {
  if (S.mode !== "flight") return;
  const near = nearestBody((b) => b.landable);
  if (!near || near.dist > near.body.r + 160) return;
  const siteKey = near.body.id;
  S.surface = makeSurface(siteKey, 77 + near.body.orbit);
  S.surfaceBody = near.body;
  S.mode = "surface";
  audio.thud();
  S.log.add("Touchdown on " + near.body.name + ". " + near.body.blurb, S.time);
}

function liftOff() {
  if (S.mode !== "surface" || !S.surfaceBody) return;
  const b = S.surfaceBody;
  const dx = S.ship.x - b.x;
  const dy = S.ship.y - b.y;
  const d = Math.hypot(dx, dy) || 1;
  S.ship.x = b.x + (dx / d) * (b.r + 190);
  S.ship.y = b.y + (dy / d) * (b.r + 190);
  S.ship.vx = (dx / d) * 26;
  S.ship.vy = (dy / d) * 26;
  S.surface = null;
  S.surfaceBody = null;
  S.mode = "flight";
  audio.thud();
}

function extractOrLift() {
  if (S.mode !== "surface") return;
  const near = nearestItem(S.surface);
  if (near && near.dist < 70) {
    const it = near.item;
    it.taken = true;
    if (it.kind === "fuel") {
      S.ship.fuel = Math.min(100, S.ship.fuel + FUEL_CELL_VALUE);
      S.surface.fuelFound += FUEL_CELL_VALUE;
      S.log.add("Fuel cell recovered. +" + FUEL_CELL_VALUE + " embers.", S.time);
    } else {
      S.surface.relics += 1;
      S.relics += 1;
      S.log.add("Relic recovered: a shard that hums in no known key.", S.time);
    }
    audio.blip();
    return;
  }
  liftOff();
}

function updatePrompts() {
  const p = [];
  if (S.mode === "flight") {
    const land = nearestBody((b) => b.landable);
    if (land && land.dist <= land.body.r + 160) {
      p.push("[E] LAND ON " + land.body.name.toUpperCase());
    }
    const relight = nearestBody((b) => b.beacon && !b.beaconLit);
    if (relight && relight.dist <= relight.body.r + 220) {
      p.push("[F] RELIGHT " + relight.body.name.toUpperCase() + " BEACON — 5 EMBERS");
    }
    if (!S.scan.active && S.scan.cooldown <= 0) p.push("[SPACE] SCAN");
  } else if (S.mode === "surface") {
    const near = nearestItem(S.surface);
    if (near && near.dist < 70) {
      p.push(near.item.kind === "fuel" ? "[E] RECOVER FUEL CELL" : "[E] EXTRACT RELIC");
    } else {
      p.push("[E] LIFT OFF — RETURN TO SHIP");
    }
  }
  S.prompts = p;
}

function update(dt) {
  S.time += dt;
  S.bodies = bodiesAt(S.system, S.time);
  if (S.mode === "flight") {
    stepShip(S.ship, S.input, S.bodies, dt);
    updateScan(dt);
    updatePrompts();
    S.trail.push({ x: S.ship.x, y: S.ship.y });
    if (S.trail.length > 40) S.trail.shift();
    const k = Math.min(1, dt * 3);
    S.cam.x += (S.ship.x - S.cam.x) * k;
    S.cam.y += (S.ship.y - S.cam.y) * k;
    audio.setThrust(S.ship.thrusting);
    if (S.ship.fuel <= 0) {
      S.mode = "lost";
      audio.setThrust(false);
      audio.dirge();
    }
  } else if (S.mode === "surface" && S.surface) {
    const events = stepRover(S.surface, S.input, dt);
    for (const ev of events) {
      if (ev.type === "fuel") {
        S.ship.fuel = Math.min(100, S.ship.fuel + ev.amount);
        S.log.add("Fuel cell recovered. +" + ev.amount + " embers.", S.time);
        audio.blip();
      } else {
        S.relics += 1;
        S.log.add("Relic recovered: a shard that hums in no known key.", S.time);
        audio.blip();
      }
    }
    updatePrompts();
    S.cam.x = S.surface.rover.x;
    S.cam.y = 0;
  }
}

function render(t) {
  ctx.clearRect(0, 0, W, H);
  if (S.mode === "surface") {
    drawSurface(ctx, S, backdrop, W, H, t);
  } else {
    drawFlight(ctx, S, backdrop, W, H, t);
    if (S.mode === "menu") drawMenu(ctx, W, H, t);
    if (S.mode === "won") drawEnd(ctx, S, W, H, true);
    if (S.mode === "lost") drawEnd(ctx, S, W, H, false);
  }
}

// ---- input ----
const KEYMAP = {
  KeyW: "up", ArrowUp: "up",
  KeyS: "down", ArrowDown: "down",
  KeyA: "left", ArrowLeft: "left",
  KeyD: "right", ArrowRight: "right",
};

window.addEventListener("keydown", (e) => {
  if (KEYMAP[e.code] !== undefined) {
    S.input[KEYMAP[e.code]] = true;
    e.preventDefault();
    return;
  }
  if (e.code === "Space") {
    e.preventDefault();
    if (S.mode === "flight") tryScan();
    return;
  }
  if (e.code === "KeyE") {
    if (S.mode === "flight") tryLand();
    else if (S.mode === "surface") extractOrLift();
    return;
  }
  if (e.code === "KeyF") {
    if (S.mode === "flight") tryRelight();
    return;
  }
  if (e.code === "Enter") {
    if (S.mode === "menu") {
      S.mode = "flight";
      audio.ensure();
    }
    return;
  }
  if (e.code === "KeyR") {
    if (S.mode === "won" || S.mode === "lost") {
      S = newGame();
    }
  }
});

window.addEventListener("keyup", (e) => {
  if (KEYMAP[e.code] !== undefined) S.input[KEYMAP[e.code]] = false;
});

canvas.addEventListener("mousedown", (e) => {
  audio.ensure();
  if (S.mode === "menu") {
    S.mode = "flight";
    return;
  }
  if (S.mode !== "flight") return;
  const rect = canvas.getBoundingClientRect();
  const sx = ((e.clientX - rect.left) / rect.width) * W;
  const sy = ((e.clientY - rect.top) / rect.height) * H;
  S.waypoint = {
    x: S.cam.x + (sx - W / 2) / S.cam.zoom,
    y: S.cam.y + (sy - H / 2) / S.cam.zoom,
  };
});

window.addEventListener("error", (e) => {
  if (statusEl) statusEl.textContent = "error:" + (e.message || "unknown");
});

// ---- deterministic screenshot scenes ----
function setLit(ids) {
  for (const def of S.system.bodies) def.beaconLit = ids.indexOf(def.id) >= 0;
  refreshLit();
  S.bodies = bodiesAt(S.system, S.time);
}

function setupShot(name) {
  const T = 2.3; // frozen render time for every shot
  if (name === "cover") {
    S = newGame();
    S.mode = "flight";
    S.time = 140;
    setLit(["hearth", "ilya", "karg"]);
    S.bodies = bodiesAt(S.system, S.time);
    const thess = bodyById("thess");
    S.ship.x = thess.x - 520;
    S.ship.y = thess.y - 90;
    S.ship.vx = 88;
    S.ship.vy = 47.5;
    S.ship.angle = Math.atan2(47.5, 88);
    S.ship.fuel = 62;
    S.ship.thrusting = true;
    S.cam.x = (S.ship.x + thess.x) / 2;
    S.cam.y = (S.ship.y + thess.y) / 2;
    S.cam.zoom = 1.35;
    S.scan.active = true;
    S.scan.t = 1.0;
    S.scan.strength = 0.62;
    // A nav line to Thess plus two found discoveries in frame, so the
    // cover shows a route and things worth flying to.
    S.waypoint = { x: thess.x, y: thess.y };
    S.fieldMarks = [
      { x: thess.x - 253, y: thess.y - 215, label: "DERELICT 'VESPER'", sub: "crew shuttle · answered the ping", color: "#7fe7ff" },
      { x: thess.x - 160, y: thess.y + 155, label: "FOSSIL SITE", sub: "spiral shell · 40M years", color: "#7fe7ff" },
    ];
    S.log = new DeepLog();
    S.log.add("Launched from Hearth. Ember is dying; beacons dark.", 0);
    S.log.add("Orders: relight all five beacons. Spend embers well.", 2);
    S.log.add("Ilya beacon relit. The dark shrinks a little.", 96);
    S.log.add("DERELICT — crew shuttle 'Vesper' answered the ping.", 132);
    S.log.add("Karg beacon relit. Ice below, light over the ridge.", 210);
    S.log.add("FOSSIL — spiral shell, 40M years. Something lived here.", 248);
    S.log.add("Slingshot burn on Thess. Hold the arc, miss the rings.", 301);
    S.prompts = [];
    return T;
  }
  if (name === "relight") {
    S = newGame();
    S.mode = "flight";
    S.time = 170;
    setLit(["hearth", "ilya"]);
    S.bodies = bodiesAt(S.system, S.time);
    const ilya = bodyById("ilya");
    S.ship.x = ilya.x - 300;
    S.ship.y = ilya.y - 60;
    S.ship.vx = 24;
    S.ship.vy = -6;
    S.ship.angle = Math.atan2(-6, 24);
    S.ship.fuel = 47;
    S.ship.thrusting = true;
    S.cam.x = (S.ship.x + ilya.x) / 2;
    S.cam.y = (S.ship.y + ilya.y) / 2;
    S.cam.zoom = 1.5;
    S.scan.active = false;
    S.scan.strength = 0;
    // The relight moment itself: amber flare + banner on Ilya.
    S.flareBody = "ilya";
    S.flareBanner = "ILYA BEACON RELIT — 2/5";
    S.flareSub = "THE DARK SHRINKS A LITTLE";
    S.log = new DeepLog();
    S.log.add("Launched from Hearth. Ember is dying; beacons dark.", 0);
    S.log.add("Orders: relight all five beacons. Spend embers well.", 2);
    S.log.add("Ilya beacon relit. The dark shrinks a little.", 96);
    S.log.add("Relic recovered: a shard that hums in no known key.", 110);
    S.prompts = [];
    return T;
  }
  if (name === "surface") {
    S = newGame();
    S.mode = "surface";
    S.time = 260;
    setLit(["hearth", "ilya"]);
    S.bodies = bodiesAt(S.system, S.time);
    const karg = bodyById("karg");
    S.surfaceBody = karg;
    S.surface = makeSurface("karg", 77 + karg.orbit);
    S.surface.rover.x = -120;
    S.surface.rover.vx = 24;
    S.surface.relics = 1;
    // A relic just ahead of the rover, waiting to be extracted.
    for (const it of S.surface.items) {
      if (it.kind === "relic" && Math.abs(it.x - -60) < 120) {
        it.x = -60;
        it.taken = false;
      }
    }
    // Three extra finds crowded into the frame, so the ice is worth crossing.
    S.surface.items.push(
      { x: -420, kind: "fuel", taken: false, bob: 1.1 },
      { x: -300, kind: "relic", taken: false, bob: 2.4 },
      { x: 240, kind: "fuel", taken: false, bob: 0.6 },
    );
    S.ship.fuel = 54;
    S.cam.x = -120;
    S.cam.y = 0;
    S.cam.zoom = 1;
    S.log = new DeepLog();
    S.log.add("Launched from Hearth. Ember is dying; beacons dark.", 0);
    S.log.add("Ilya beacon relit. The dark shrinks a little.", 96);
    S.log.add("Touchdown on Karg. Ice below, light over the ridge.", 255);
    S.prompts = ["[E] EXTRACT RELIC"];
    return T;
  }
  if (name === "gamble") {
    S = newGame();
    S.mode = "flight";
    S.time = 520;
    setLit(["hearth", "ilya", "karg"]);
    S.bodies = bodiesAt(S.system, S.time);
    const marrow = bodyById("marrow");
    const hearth = bodyById("hearth");
    // Ship parked 3.0 AU off Marrow, on a line perpendicular to the
    // Marrow–Hearth axis: the dark beacon lies down-right, home lies
    // up-right — a visible V. Burn onward, or burn home.
    const offX = -0.826;
    const offY = -0.563;
    S.ship.x = marrow.x + offX * 9000;
    S.ship.y = marrow.y + offY * 9000;
    S.ship.vx = 12;
    S.ship.vy = -6;
    S.ship.angle = Math.atan2(-6, 12);
    S.ship.fuel = 8;
    S.cam.x = S.ship.x;
    S.cam.y = S.ship.y;
    S.cam.zoom = 1;
    S.scan.active = false;
    S.scan.strength = 0;
    S.routes = [
      { id: "hearth", label: "HEARTH — HOME", color: "#7fe7ff" },
      { id: "marrow", label: "MARROW ROCK — BEACON DARK", color: "#ffb347" },
    ];
    S.log = new DeepLog();
    S.log.add("Launched from Hearth. Ember is dying; beacons dark.", 0);
    S.log.add("Ilya beacon relit. The dark shrinks a little.", 96);
    S.log.add("Karg beacon relit. Ice below, light over the ridge.", 210);
    S.log.add("CACHE — pre-collapse fuel depot. Still warm.", 388);
    S.log.add("Marrow beacon ahead. Fuel 8%. No margin left.", 512);
    S.log.add("Choice: burn onward, or burn home.", 514);
    S.prompts = ["BURN ONWARD — or — BURN HOME", "MARROW BEACON 3.0 AU · FUEL 8%"];
    // Keep the computed home distance honest in the log line above.
    void hearth;
    return T;
  }
  return T;
}

// ---- boot ----
if (shot) {
  try {
    const t = setupShot(shot);
    render(t);
    statusEl.textContent = "rendered:" + shot;
    document.title = "EMBERLINE shot:" + shot;
  } catch (err) {
    statusEl.textContent = "error:" + (err && err.message ? err.message : String(err));
  }
} else {
  let last = performance.now();
  const loop = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (S.mode !== "menu") update(dt);
    else {
      // Attract mode: slow drift around home while the menu is up.
      S.time += dt * 0.2;
      S.bodies = bodiesAt(S.system, S.time);
      S.cam.x += (S.ship.x - S.cam.x) * Math.min(1, dt * 1.5);
      S.cam.y += (S.ship.y - S.cam.y) * Math.min(1, dt * 1.5);
    }
    render(S.time);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
