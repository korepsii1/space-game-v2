// render.js — every pixel of EMBERLINE: space, planets, ship, particles,
// the surface rover, and the full HUD (fuel arc, drift, log, minimap).
// All art is procedural canvas 2D. No images, no network.

import { speedMs, distAU, predictPath } from "./physics.js";
import { makeStars, makeNebula } from "./world.js";
import { fmtClock } from "./log.js";
import { surfaceHeight, surfaceSlope, SURFACE_STYLE } from "./rover.js";

const FONT = "ui-monospace, Menlo, Consolas, 'DejaVu Sans Mono', monospace";
const INK = "#dfe8f2";
const DIM = "#8a97a8";
const AMBER = "#ffb347";
const EMBER = "#ff7a1a";
const CYAN = "#7fe7ff";
const RED = "#ff4d4d";

function rgba(hex, a) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return "rgba(" + r + "," + g + "," + b + "," + a + ")";
}

// Deterministic pseudo-random from an integer (for frozen shot frames).
function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function text(ctx, str, x, y, size, color, align, weight) {
  ctx.font = (weight || "400") + " " + size + "px " + FONT;
  ctx.fillStyle = color || INK;
  ctx.textAlign = align || "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(str, x, y);
}

// Static backdrop: gradient + nebula + stars, painted once.
export function createBackdrop(seed) {
  const c = document.createElement("canvas");
  c.width = 1280;
  c.height = 720;
  const g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 0, 720);
  grad.addColorStop(0, "#070b18");
  grad.addColorStop(0.55, "#05070f");
  grad.addColorStop(1, "#0a0714");
  g.fillStyle = grad;
  g.fillRect(0, 0, 1280, 720);
  const neb = makeNebula(seed);
  // A few extra warm clouds near the dying star, so deep space is never
  // flat black — the backdrop has to carry the frame when the ship is small.
  const extra = [
    { x: 0.22, y: 0.30, r: 0.34, color: "#5e1f2e", a: 0.20 },
    { x: 0.72, y: 0.62, r: 0.30, color: "#123a5e", a: 0.18 },
    { x: 0.48, y: 0.18, r: 0.26, color: "#4a2a10", a: 0.16 },
  ];
  for (const b of neb.concat(extra)) {
    const rg = g.createRadialGradient(b.x * 1280, b.y * 720, 0, b.x * 1280, b.y * 720, b.r * 1280);
    rg.addColorStop(0, rgba(b.color, Math.min(0.42, b.a * 1.9)));
    rg.addColorStop(1, rgba(b.color, 0));
    g.fillStyle = rg;
    g.fillRect(0, 0, 1280, 720);
  }
  const stars = makeStars(seed, 260);
  for (const s of stars) {
    g.globalAlpha = s.a;
    g.fillStyle = "#dfe8f2";
    g.fillRect(s.x * 1280, s.y * 720, s.r, s.r);
  }
  g.globalAlpha = 1;
  return c;
}

function w2s(wx, wy, cam, W, H) {
  return { x: (wx - cam.x) * cam.zoom + W / 2, y: (wy - cam.y) * cam.zoom + H / 2 };
}

function drawStar(ctx, star, cam, W, H) {
  const p = w2s(star.x, star.y, cam, W, H);
  const r = star.r * cam.zoom;
  const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 4);
  glow.addColorStop(0, rgba("#ff8c3a", 0.85));
  glow.addColorStop(0.25, rgba("#ff5a2a", 0.35));
  glow.addColorStop(1, rgba("#ff5a2a", 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r * 4, 0, Math.PI * 2);
  ctx.fill();
  const core = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
  core.addColorStop(0, "#fff3d6");
  core.addColorStop(0.6, "#ffb347");
  core.addColorStop(1, "#ff5a2a");
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
}

function drawPlanet(ctx, b, cam, W, H, t) {
  const p = w2s(b.x, b.y, cam, W, H);
  const r = b.r * cam.zoom;
  if (p.x < -r * 4 || p.x > W + r * 4 || p.y < -r * 4 || p.y > H + r * 4) return;
  // Atmosphere rim.
  const rim = ctx.createRadialGradient(p.x, p.y, r * 0.85, p.x, p.y, r * 1.25);
  rim.addColorStop(0, rgba(b.color, 0));
  rim.addColorStop(0.8, rgba(b.color, 0.28));
  rim.addColorStop(1, rgba(b.color, 0));
  ctx.fillStyle = rim;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r * 1.25, 0, Math.PI * 2);
  ctx.fill();
  // Body: lit from the star side (toward screen center of the star).
  const lx = -0.55;
  const ly = -0.45;
  const body = ctx.createRadialGradient(
    p.x + lx * r, p.y + ly * r, r * 0.1,
    p.x, p.y, r
  );
  body.addColorStop(0, b.color);
  body.addColorStop(0.7, b.color);
  body.addColorStop(1, b.dark);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
  // Surface bands for gas giants / texture for rocky worlds.
  ctx.save();
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = b.dark;
  for (let i = 0; i < 4; i++) {
    const yy = p.y - r + ((i + 0.5) / 4) * 2 * r + Math.sin(t * 0.1 + i) * 3;
    ctx.fillRect(p.x - r, yy, r * 2, r * 0.16);
  }
  ctx.globalAlpha = 1;
  // Beacon light on the surface.
  if (b.beacon) {
    const bx = p.x + r * 0.45;
    const by = p.y - r * 0.55;
    const bg = ctx.createRadialGradient(bx, by, 0, bx, by, 26);
    bg.addColorStop(0, rgba(b.beaconLit ? AMBER : "#5a6a7a", b.beaconLit ? 0.9 : 0.5));
    bg.addColorStop(1, rgba(b.beaconLit ? AMBER : "#5a6a7a", 0));
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(bx, by, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = b.beaconLit ? "#ffe9b0" : "#8a97a8";
    ctx.beginPath();
    ctx.arc(bx, by, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // Rings for Thess.
  if (b.ring) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(-0.42);
    ctx.strokeStyle = rgba("#e8c890", 0.55);
    ctx.lineWidth = r * 0.1;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.9, r * 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = rgba("#e8c890", 0.28);
    ctx.lineWidth = r * 0.05;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 2.25, r * 0.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawShip(ctx, ship, cam, W, H, t) {
  const p = w2s(ship.x, ship.y, cam, W, H);
  const dirx = Math.cos(ship.angle);
  const diry = Math.sin(ship.angle);
  const px = -diry;
  const py = dirx;
  // Drift-wake: fading dots trailing behind the velocity vector.
  const sp = Math.hypot(ship.vx, ship.vy);
  if (sp > 4) {
    const vx = ship.vx / sp;
    const vy = ship.vy / sp;
    for (let i = 0; i < 14; i++) {
      const d = 26 + i * 15;
      const wob = Math.sin(i * 2.7 + t * 0.6) * 7;
      ctx.fillStyle = rgba(CYAN, 0.32 * (1 - i / 14));
      ctx.beginPath();
      ctx.arc(p.x - vx * d + -vy * wob, p.y - vy * d + vx * wob, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Engine plume: deterministic particles, frozen-safe at fixed t.
  if (ship.thrusting) {
    for (let i = 0; i < 26; i++) {
      const age = (t * 1.7 + i * 0.061) % 1;
      const spread = (hash(i * 3 + 1) - 0.5) * 26 * age;
      const len = age * 110;
      const x = p.x - dirx * len + px * spread;
      const y = p.y - diry * len + py * spread;
      ctx.fillStyle = rgba(i % 3 === 0 ? "#ffd9a0" : EMBER, (1 - age) * 0.85);
      ctx.beginPath();
      ctx.arc(x, y, 3.2 * (1 - age) + 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = rgba("#ffd9a0", 0.9);
    ctx.beginPath();
    ctx.moveTo(p.x - dirx * 16, p.y - diry * 16);
    ctx.lineTo(p.x - dirx * 34 - px * 5, p.y - diry * 34 - py * 5);
    ctx.lineTo(p.x - dirx * 34 + px * 5, p.y - diry * 34 + py * 5);
    ctx.closePath();
    ctx.fill();
  }
  // Hull: a small angular dart.
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(ship.angle);
  ctx.fillStyle = "#e8eef4";
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(15, 0);
  ctx.lineTo(-10, 8);
  ctx.lineTo(-5, 0);
  ctx.lineTo(-10, -8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = CYAN;
  ctx.beginPath();
  ctx.arc(4, 0, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawTrajectory(ctx, ship, bodies, cam, W, H) {
  const pts = predictPath(ship.x, ship.y, ship.vx, ship.vy, bodies, 260, 0.12);
  for (let i = 0; i < pts.length; i += 4) {
    const p = w2s(pts[i].x, pts[i].y, cam, W, H);
    if (p.x < -20 || p.x > W + 20 || p.y < -20 || p.y > H + 20) continue;
    ctx.fillStyle = rgba(CYAN, 0.7 * (1 - i / pts.length) + 0.1);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

// "BURN 3.2s" tag on the planned arc, ~3.2 s ahead. Drawn after the
// planets so the label is never buried under a world.
function drawBurnLabel(ctx, ship, bodies, cam, W, H) {
  const pts = predictPath(ship.x, ship.y, ship.vx, ship.vy, bodies, 260, 0.12);
  const tag = pts[26];
  if (!tag) return;
  const p = w2s(tag.x, tag.y, cam, W, H);
  if (p.x < 0 || p.x > W || p.y < 0 || p.y > H) return;
  ctx.strokeStyle = rgba(AMBER, 0.9);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y - 4);
  ctx.lineTo(p.x, p.y - 14);
  ctx.stroke();
  ctx.font = "700 11px " + FONT;
  ctx.fillStyle = AMBER;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("BURN 3.2s", p.x + 8, p.y - 12);
}

function drawScan(ctx, ship, scan, cam, W, H, t) {
  const p = w2s(ship.x, ship.y, cam, W, H);
  const prog = Math.min(1, scan.t / scan.dur);
  const radius = prog * 2400 * cam.zoom;
  const alpha = (1 - prog) * 0.85 + 0.08;
  ctx.strokeStyle = rgba(CYAN, alpha);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = rgba(CYAN, alpha * 0.5);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(p.x, p.y, radius * 0.72, 0, Math.PI * 2);
  ctx.stroke();
  // Reticle around the ship with slow-rotating ticks.
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(t * 0.25);
  ctx.strokeStyle = rgba(CYAN, 0.95);
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, -52);
    ctx.lineTo(0, -40);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = rgba(CYAN, 0.5);
  ctx.beginPath();
  ctx.arc(p.x, p.y, 34, 0, Math.PI * 2);
  ctx.stroke();
}

function drawMarkers(ctx, bodies, ship, cam, W, H) {
  // Stagger off-screen markers that would land on the same corner,
  // otherwise two labels print on top of each other.
  const placed = [];
  for (const b of bodies) {
    if (b.kind !== "planet") continue;
    const p = w2s(b.x, b.y, cam, W, H);
    const d = distAU(ship.x, ship.y, b.x, b.y);
    const lit = b.beaconLit;
    const status = lit ? "BEACON LIT" : "BEACON DARK";
    const col = lit ? AMBER : DIM;
    if (p.x > 30 && p.x < W - 30 && p.y > 30 && p.y < H - 30) {
      // Label above the planet — unless that would hit the top HUD,
      // in which case the label goes below the planet instead.
      let ly = p.y - b.r * cam.zoom - 14;
      let below = false;
      if (ly - 24 < 95) {
        ly = p.y + b.r * cam.zoom + 26;
        below = true;
      }
      text(ctx, b.name.toUpperCase(), p.x, below ? ly : ly - 12, 12, INK, "center", "700");
      text(ctx, d.toFixed(1) + " AU · " + status, p.x, below ? ly + 16 : ly + 2, 10, col, "center", "400");
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(p.x, below ? ly - 12 : ly - 24, 3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Off-screen: clamp to a box clear of the HUD panels
      // (fuel gauge top-left, log bottom-left, minimap bottom-right).
      let cx = Math.max(280, Math.min(W - 60, p.x));
      let cy = Math.max(120, Math.min(520, p.y));
      for (const off of [0, 38, -38, 76, -76, 114]) {
        const tryY = Math.max(120, Math.min(520, cy + off));
        let clash = false;
        for (const q of placed) {
          if (Math.abs(q.x - cx) < 40 && Math.abs(q.y - tryY) < 30) { clash = true; break; }
        }
        if (!clash) { cy = tryY; break; }
      }
      placed.push({ x: cx, y: cy });
      const ang = Math.atan2(p.y - cy, p.x - cx);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(-6, 6);
      ctx.lineTo(-6, -6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      // Keep the label itself on-screen even when the arrow is at the edge.
      const tx = Math.max(95, Math.min(W - 95, cx));
      text(ctx, b.name.toUpperCase() + "  " + d.toFixed(1) + " AU", tx, cy + 22, 10, col, "center", "700");
    }
  }
}

// Discovery markers: derelicts, fossils and caches the scan has found,
// drawn at their world positions with a dashed ring and a label, so the
// frame shows something worth flying to — not just empty space.
function drawFieldMarks(ctx, marks, cam, W, H, t) {
  if (!marks) return;
  for (const m of marks) {
    const p = w2s(m.x, m.y, cam, W, H);
    if (p.x < -80 || p.x > W + 80 || p.y < -80 || p.y > H + 80) continue;
    const pulse = 0.55 + 0.25 * Math.sin(t * 2 + m.x * 0.01);
    ctx.save();
    ctx.setLineDash([4, 5]);
    ctx.strokeStyle = rgba(m.color, pulse);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 30 + 4 * Math.sin(t * 2), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = m.color;
    ctx.fillRect(-6, -6, 12, 12);
    ctx.restore();
    text(ctx, m.label, p.x, p.y - 42, 11, m.color, "center", "700");
    if (m.sub) text(ctx, m.sub, p.x, p.y + 52, 10, DIM, "center", "400");
  }
}

// Relight flare: the moment a beacon comes back — a big amber bloom,
// expanding rings and a banner, so the discovery lands on screen.
function drawRelightFlare(ctx, state, cam, W, H, t) {
  const body = (state.bodies || []).find((b) => b.id === state.flareBody);
  if (!body || !body.beacon) return;
  const p = w2s(body.x, body.y, cam, W, H);
  const r = body.r * cam.zoom;
  const bx = p.x + r * 0.45;
  const by = p.y - r * 0.55;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const glow = ctx.createRadialGradient(bx, by, 0, bx, by, 300);
  glow.addColorStop(0, rgba(AMBER, 0.75));
  glow.addColorStop(0.35, rgba(AMBER, 0.28));
  glow.addColorStop(1, rgba(AMBER, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(bx, by, 300, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  for (let i = 0; i < 2; i++) {
    const rr = 46 + i * 42 + ((t * 30) % 42);
    ctx.strokeStyle = rgba(AMBER, 0.7 - i * 0.25);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(bx, by, rr, 0, Math.PI * 2);
    ctx.stroke();
  }
  text(ctx, state.flareBanner || "BEACON RELIT", 640, 150, 30, "#ffe9b0", "center", "800");
  if (state.flareSub) text(ctx, state.flareSub, 640, 180, 14, AMBER, "center", "700");
}

function drawFuelGauge(ctx, fuel) {
  const cx = 108;
  const cy = 92;
  const r = 58;
  const start = (-210 * Math.PI) / 180;
  const sweep = (240 * Math.PI) / 180;
  const segs = 10;
  const lit = Math.round(fuel / 10);
  const low = fuel < 15;
  for (let i = 0; i < segs; i++) {
    const a0 = start + (i / segs) * sweep + 0.03;
    const a1 = start + ((i + 1) / segs) * sweep - 0.03;
    ctx.beginPath();
    ctx.arc(cx, cy, r, a0, a1);
    ctx.strokeStyle = i < lit ? (low ? RED : AMBER) : "rgba(138,151,168,0.28)";
    ctx.lineWidth = 9;
    ctx.stroke();
  }
  text(ctx, "EMBERS", 188, 78, 11, DIM, "left", "700");
  text(ctx, Math.round(fuel) + "/100", 188, 106, 24, low ? RED : INK, "left", "700");
}

function drawRange(ctx, lit, total) {
  text(ctx, "RANGE: " + lit + " BEACONS LIT", 1256, 36, 13, INK, "right", "700");
  for (let i = 0; i < total; i++) {
    const x = 1256 - i * 26;
    const y = 58;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = i < lit ? AMBER : "rgba(138,151,168,0.35)";
    ctx.fillRect(-5, -5, 10, 10);
    ctx.restore();
  }
}

function drawVelocity(ctx, ship) {
  const sp = speedMs(ship);
  const x = 24;
  const y = 316;
  const ang = Math.atan2(ship.vy, ship.vx);
  ctx.save();
  ctx.translate(x + 14, y);
  ctx.rotate(ang);
  ctx.strokeStyle = CYAN;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(44, 0);
  ctx.stroke();
  ctx.fillStyle = CYAN;
  ctx.beginPath();
  ctx.moveTo(52, 0);
  ctx.lineTo(40, -5);
  ctx.lineTo(40, 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  text(ctx, "DRIFT " + Math.round(sp) + " m/s", x + 66, y + 5, 13, INK, "left", "700");
  text(ctx, "VECTOR " + String(Math.round(((ang * 180) / Math.PI + 360) % 360)).padStart(3, "0") + "°", x + 66, y + 23, 10, DIM, "left", "400");
}

// Wrap one log line at word boundaries into at most two lines of at most
// maxChars characters; a second line that still overflows is cut at the
// last space and ends with "…" — never mid-word, never a bare chop.
function wrapLogLine(line, maxChars) {
  const words = line.split(" ");
  const lines = [];
  let cur = "";
  for (const w of words) {
    const next = cur === "" ? w : cur + " " + w;
    if (next.length <= maxChars) { cur = next; continue; }
    if (cur === "") {
      // A single word longer than the line: hard-cut it (cannot happen
      // with the log's real vocabulary, but never loop forever).
      lines.push(w.slice(0, maxChars - 1) + "…");
      cur = "";
      continue;
    }
    lines.push(cur);
    cur = w;
  }
  if (cur !== "") lines.push(cur);
  if (lines.length > 2) {
    const second = lines[1];
    const cut = second.lastIndexOf(" ", maxChars - 2);
    lines.length = 2;
    lines[1] = (cut > 0 ? second.slice(0, cut) : second.slice(0, maxChars - 1)) + "…";
  }
  return lines;
}

function drawDeepLog(ctx, log, typing) {
  const x = 24;
  const w = 470;
  const maxChars = 67;
  const entries = log.last(4);
  const wrapped = entries.map((e) => wrapLogLine(fmtClock(e.t) + "  " + e.text, maxChars));
  let total = 0;
  for (const ls of wrapped) total += ls.length;
  const h = 30 + total * 18 + 12;
  const y = 720 - h - 20;
  ctx.fillStyle = "rgba(5,10,18,0.72)";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "rgba(138,151,168,0.4)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);
  text(ctx, "DEEP LOG — " + log.count + " ENTRIES", x + 12, y + 20, 11, AMBER, "left", "700");
  let row = 0;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const isTyping = typing && e === typing;
    const color = i === entries.length - 1 ? INK : DIM;
    for (let j = 0; j < wrapped[i].length; j++) {
      const suffix = j === wrapped[i].length - 1 && isTyping ? " ▌" : "";
      text(ctx, wrapped[i][j] + suffix, x + 12, y + 42 + row * 18, 11, color, "left", "400");
      row++;
    }
  }
}

function drawMinimap(ctx, state, bodies) {
  const x = 1056;
  const y = 546;
  const w = 200;
  const h = 150;
  ctx.fillStyle = "rgba(5,10,18,0.72)";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "rgba(138,151,168,0.4)";
  ctx.strokeRect(x, y, w, h);
  const scale = w / 20000;
  const mx = (wx) => x + w / 2 + wx * scale;
  const my = (wy) => y + h / 2 + wy * scale;
  ctx.fillStyle = "#ff8c3a";
  ctx.beginPath();
  ctx.arc(mx(0), my(0), 4, 0, Math.PI * 2);
  ctx.fill();
  for (const b of bodies) {
    if (b.kind !== "planet") continue;
    ctx.fillStyle = b.color;
    ctx.beginPath();
    ctx.arc(mx(b.x), my(b.y), 3, 0, Math.PI * 2);
    ctx.fill();
    if (b.beacon) {
      ctx.strokeStyle = b.beaconLit ? AMBER : "rgba(138,151,168,0.6)";
      ctx.beginPath();
      ctx.arc(mx(b.x), my(b.y), 6, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  const s = state.ship;
  ctx.save();
  ctx.translate(mx(s.x), my(s.y));
  ctx.rotate(s.angle);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(-4, 3.5);
  ctx.lineTo(-4, -3.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  if (state.waypoint) {
    ctx.fillStyle = CYAN;
    ctx.beginPath();
    ctx.arc(mx(state.waypoint.x), my(state.waypoint.y), 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Header last, on an opaque chip, so no planet dot ever covers it.
  ctx.fillStyle = "rgba(5,10,18,0.95)";
  ctx.fillRect(x + 2, y + 2, 96, 20);
  text(ctx, "SYSTEM MAP", x + 8, y + 16, 10, DIM, "left", "700");
}

function drawSignalBar(ctx, strength) {
  const w = 180;
  const x = 640 - w / 2;
  const y = 28;
  text(ctx, "SIGNAL", x - 8, y + 9, 10, DIM, "right", "700");
  ctx.fillStyle = "rgba(138,151,168,0.3)";
  ctx.fillRect(x, y, w, 8);
  ctx.fillStyle = CYAN;
  ctx.fillRect(x, y, w * Math.max(0, Math.min(1, strength)), 8);
  text(ctx, Math.round(strength * 100) + "%", x + w + 8, y + 9, 10, CYAN, "left", "700");
}

function drawPrompt(ctx, lines) {
  const y0 = 720 - 196;
  for (let i = 0; i < lines.length; i++) {
    text(ctx, lines[i], 640, y0 + i * 20, 13, INK, "center", "700");
  }
}

function drawRouteLines(ctx, state, bodies, cam, W, H) {
  // Gamble shot: dashed route lines to home and to the dark beacon.
  // The label rides part-way along each line so two routes heading to
  // the same corner never stack on top of each other.
  const ship = w2s(state.ship.x, state.ship.y, cam, W, H);
  const routes = state.routes || [];
  for (let i = 0; i < routes.length; i++) {
    const target = routes[i];
    const b = bodies.find((x) => x.id === target.id);
    if (!b) continue;
    const p = w2s(b.x, b.y, cam, W, H);
    // Same HUD-safe box as the planet markers, so the line never
    // crosses the log panel or the minimap.
    const cx = Math.max(70, Math.min(W - 70, p.x));
    const cy = Math.max(120, Math.min(520, p.y));
    ctx.save();
    ctx.setLineDash([7, 7]);
    ctx.strokeStyle = target.color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(ship.x, ship.y);
    ctx.lineTo(cx, cy);
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = target.color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 7, 0, Math.PI * 2);
    ctx.stroke();
    const f = i === 0 ? 0.3 : 0.55;
    const lx = ship.x + (cx - ship.x) * f;
    const ly = ship.y + (cy - ship.y) * f;
    const d = distAU(state.ship.x, state.ship.y, b.x, b.y);
    text(ctx, target.label + " — " + d.toFixed(1) + " AU", lx, ly - 10, 11, target.color, "center", "700");
  }
}

// ---- main flight scene ----
export function drawFlight(ctx, state, backdrop, W, H, t) {
  const cam = state.cam;
  ctx.drawImage(backdrop, 0, 0);
  // Parallax star layer.
  const stars = makeStars(4242, 90);
  ctx.fillStyle = "#dfe8f2";
  for (const s of stars) {
    const px = (((s.x * 1280 - cam.x * 0.05) % 1280) + 1280) % 1280;
    const py = (((s.y * 720 - cam.y * 0.05) % 720) + 720) % 720;
    ctx.globalAlpha = s.a * 0.8;
    ctx.fillRect(px, py, s.r, s.r);
  }
  ctx.globalAlpha = 1;
  const bodies = state.bodies;
  drawStar(ctx, bodies[0], cam, W, H);
  drawTrajectory(ctx, state.ship, bodies, cam, W, H);
  for (const b of bodies) {
    if (b.kind === "planet") drawPlanet(ctx, b, cam, W, H, t);
  }
  if (state.mode !== "menu") drawBurnLabel(ctx, state.ship, bodies, cam, W, H);
  if (state.waypoint) {
    const a = w2s(state.ship.x, state.ship.y, cam, W, H);
    const b = w2s(state.waypoint.x, state.waypoint.y, cam, W, H);
    ctx.save();
    ctx.setLineDash([5, 6]);
    ctx.strokeStyle = rgba(CYAN, 0.6);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.restore();
    text(ctx, "NAV " + distAU(state.ship.x, state.ship.y, state.waypoint.x, state.waypoint.y).toFixed(1) + " AU", b.x + 10, b.y - 10, 10, CYAN, "left", "700");
  }
  if (state.scan.active) drawScan(ctx, state.ship, state.scan, cam, W, H, t);
  drawRouteLines(ctx, state, bodies, cam, W, H);
  drawShip(ctx, state.ship, cam, W, H, t);
  drawFieldMarks(ctx, state.fieldMarks, cam, W, H, t);
  if (state.flareBody) drawRelightFlare(ctx, state, cam, W, H, t);
  // In the menu the HUD stays hidden so the title screen stays clean;
  // the Deep Log remains as flavor text.
  if (state.mode !== "menu") {
    drawMarkers(ctx, bodies, state.ship, cam, W, H);
    drawFuelGauge(ctx, state.ship.fuel);
    drawRange(ctx, state.litCount, state.totalBeacons);
    drawVelocity(ctx, state.ship);
    if (state.scan.active || state.scan.strength > 0.05) {
      drawSignalBar(ctx, state.scan.strength);
    }
    drawMinimap(ctx, state, bodies);
    if (state.prompts && state.prompts.length) drawPrompt(ctx, state.prompts);
  }
  drawDeepLog(ctx, state.log, state.typing);
}

// ---- surface scene ----
export function drawSurface(ctx, state, backdrop, W, H, t) {
  const s = state.surface;
  const style = SURFACE_STYLE[s.site] || SURFACE_STYLE.karg;
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, style.skyTop);
  grad.addColorStop(1, style.skyBot);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  const stars = makeStars(99, 130);
  for (const st of stars) {
    ctx.globalAlpha = st.a * 0.7;
    ctx.fillStyle = "#dfe8f2";
    ctx.fillRect(st.x * W, st.y * H * 0.55, st.r, st.r);
  }
  ctx.globalAlpha = 1;
  // Ember, low and red on the horizon.
  const eg = ctx.createRadialGradient(1050, 300, 0, 1050, 300, 90);
  eg.addColorStop(0, rgba("#ff8c3a", 0.9));
  eg.addColorStop(0.3, rgba("#ff5a2a", 0.4));
  eg.addColorStop(1, rgba("#ff5a2a", 0));
  ctx.fillStyle = eg;
  ctx.beginPath();
  ctx.arc(1050, 300, 90, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffd9a0";
  ctx.beginPath();
  ctx.arc(1050, 300, 16, 0, Math.PI * 2);
  ctx.fill();
  // Distant glowing ruins silhouettes.
  const camX = s.rover.x;
  const horizon = 470;
  const groundY = (wx) => horizon + surfaceHeight(s, wx);
  for (let i = 0; i < 5; i++) {
    const rx = (i - 2) * 620 + hash(i * 7 + s.seed) * 160 - 80;
    const sx = W / 2 + (rx - camX) * 1;
    if (sx < -200 || sx > W + 200) continue;
    const rh = 90 + hash(i * 13 + s.seed) * 120;
    const gy = groundY(rx);
    if (hash(i * 17 + s.seed) < 0.45) {
      // Broken arch: two pillars and a snapped top arc.
      ctx.fillStyle = rgba(style.ruin, 0.16);
      ctx.fillRect(sx - 30, gy - rh, 12, rh);
      ctx.fillRect(sx + 18, gy - rh, 12, rh);
      ctx.strokeStyle = rgba(style.glow, 0.85);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(sx, gy - rh, 24, Math.PI, 0);
      ctx.stroke();
      ctx.fillStyle = rgba(style.glow, 0.9);
      ctx.fillRect(sx - 30, gy - rh, 12, 3);
      ctx.fillRect(sx + 18, gy - rh, 12, 3);
    } else {
      ctx.fillStyle = rgba(style.ruin, 0.16);
      ctx.fillRect(sx - 26, gy - rh, 52, rh);
      ctx.fillStyle = rgba(style.glow, 0.85);
      ctx.fillRect(sx - 26, gy - rh, 52, 3);
      ctx.fillRect(sx - 3, gy - rh - 18, 6, 18);
      const beam = ctx.createLinearGradient(sx, gy - rh, sx, gy - rh - 90);
      beam.addColorStop(0, rgba(style.glow, 0.35));
      beam.addColorStop(1, rgba(style.glow, 0));
      ctx.fillStyle = beam;
      ctx.fillRect(sx - 10, gy - rh - 90, 20, 90);
    }
  }
  // Distant ridge: a jagged mountain line behind the ruins, so the
  // horizon is never a flat rule.
  ctx.fillStyle = rgba(style.groundTop, 0.5);
  ctx.beginPath();
  ctx.moveTo(0, horizon + 4);
  for (let sx = 0; sx <= W; sx += 64) {
    const peak = 26 + hash(Math.floor(sx / 64) * 7 + s.seed) * 64;
    ctx.lineTo(sx + 32, horizon - peak);
    ctx.lineTo(sx + 64, horizon + 4);
  }
  ctx.lineTo(W, horizon + 4);
  ctx.closePath();
  ctx.fill();
  // Ground: light at the ridge line, darker toward the bottom.
  const ggrad = ctx.createLinearGradient(0, horizon - 60, 0, H);
  ggrad.addColorStop(0, style.groundTop);
  ggrad.addColorStop(0.35, style.ground);
  ggrad.addColorStop(1, style.ground);
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let sx = 0; sx <= W; sx += 8) {
    const wx = camX - W / 2 + sx;
    ctx.lineTo(sx, groundY(wx));
  }
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fillStyle = ggrad;
  ctx.fill();
  ctx.beginPath();
  for (let sx = 0; sx <= W; sx += 8) {
    const wx = camX - W / 2 + sx;
    if (sx === 0) ctx.moveTo(sx, groundY(wx));
    else ctx.lineTo(sx, groundY(wx));
  }
  ctx.strokeStyle = style.groundTop;
  ctx.lineWidth = 3;
  ctx.stroke();
  // Craters: dark bowls with a lit rim, scattered on the ice.
  for (let i = 0; i < 4; i++) {
    const cx0 = hash(i * 47 + s.seed) * 2400 - 1200;
    const sx0 = W / 2 + (cx0 - camX);
    if (sx0 < -120 || sx0 > W + 120) continue;
    const gy = groundY(cx0);
    const cr = 26 + hash(i * 13 + s.seed) * 30;
    ctx.fillStyle = "rgba(5,10,18,0.35)";
    ctx.beginPath();
    ctx.ellipse(sx0, gy + 16, cr, cr * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = rgba(style.groundTop, 0.9);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(sx0, gy + 14, cr, cr * 0.32, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
  }
  // Glowing cracks in the ice / ground.
  ctx.strokeStyle = rgba(style.crack, 0.9);
  ctx.lineWidth = 2;
  for (let i = 0; i < 12; i++) {
    const cx0 = hash(i * 31 + s.seed) * 2600 - 1300;
    const sx0 = W / 2 + (cx0 - camX);
    if (sx0 < -60 || sx0 > W + 60) continue;
    const gy = groundY(cx0);
    ctx.beginPath();
    ctx.moveTo(sx0, gy + 4);
    ctx.lineTo(sx0 + 14 + hash(i) * 20, gy + 30);
    ctx.lineTo(sx0 + 4 + hash(i * 3) * 16, gy + 62);
    ctx.stroke();
  }
  // Items: fuel cells and relics.
  for (const it of s.items) {
    if (it.taken) continue;
    const sx = W / 2 + (it.x - camX);
    if (sx < -40 || sx > W + 40) continue;
    const gy = groundY(it.x);
    const bob = Math.sin(t * 2 + it.bob) * 4;
    if (it.kind === "fuel") {
      const g2 = ctx.createRadialGradient(sx, gy - 14 + bob, 0, sx, gy - 14 + bob, 30);
      g2.addColorStop(0, rgba(AMBER, 0.5));
      g2.addColorStop(1, rgba(AMBER, 0));
      ctx.fillStyle = g2;
      ctx.beginPath();
      ctx.arc(sx, gy - 14 + bob, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = AMBER;
      ctx.fillRect(sx - 7, gy - 26 + bob, 14, 20);
      ctx.fillStyle = "#3a2400";
      ctx.fillRect(sx - 7, gy - 18 + bob, 14, 3);
    } else {
      const g2 = ctx.createRadialGradient(sx, gy - 16 + bob, 0, sx, gy - 16 + bob, 34);
      g2.addColorStop(0, rgba(CYAN, 0.55));
      g2.addColorStop(1, rgba(CYAN, 0));
      ctx.fillStyle = g2;
      ctx.beginPath();
      ctx.arc(sx, gy - 16 + bob, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.translate(sx, gy - 16 + bob);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = CYAN;
      ctx.fillRect(-8, -8, 16, 16);
      ctx.restore();
    }
  }
  // The lander that brought the rover down, parked behind it with its
  // beacon light blinking — the surface has a home, not just a rover.
  const lsx = 340;
  const lgy = groundY(camX - 300);
  ctx.save();
  ctx.translate(lsx, lgy);
  ctx.strokeStyle = "#8a97a8";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-16, -8);
  ctx.lineTo(-30, 0);
  ctx.moveTo(16, -8);
  ctx.lineTo(30, 0);
  ctx.moveTo(0, -8);
  ctx.lineTo(0, 0);
  ctx.stroke();
  ctx.fillStyle = "#c8cfd8";
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-24, -10);
  ctx.lineTo(24, -10);
  ctx.lineTo(18, -34);
  ctx.lineTo(-18, -34);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = CYAN;
  ctx.fillRect(-12, -30, 24, 8);
  ctx.strokeStyle = "#c8cfd8";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(8, -34);
  ctx.lineTo(14, -52);
  ctx.stroke();
  ctx.fillStyle = rgba(RED, 0.5 + 0.5 * Math.sin(t * 4));
  ctx.beginPath();
  ctx.arc(14, -54, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Rover: six wheels, hull, mast, headlight.
  const rx = W / 2;
  const ry = groundY(s.rover.x);
  const slope = surfaceSlope(s, s.rover.x);
  const dir = s.rover.vx >= 0 ? 1 : -1;
  ctx.save();
  ctx.translate(rx, ry);
  ctx.rotate(Math.atan(slope) * 0.7);
  // Headlight cone.
  const cone = ctx.createLinearGradient(0, -26, dir * 190, -10);
  cone.addColorStop(0, rgba("#ffe9b0", 0.28));
  cone.addColorStop(1, rgba("#ffe9b0", 0));
  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(dir * 26, -30);
  ctx.lineTo(dir * 190, -58);
  ctx.lineTo(dir * 190, 4);
  ctx.closePath();
  ctx.fill();
  // Wheels.
  for (let i = 0; i < 6; i++) {
    const wx = -44 + i * 17.6;
    ctx.fillStyle = "#20242c";
    ctx.beginPath();
    ctx.arc(wx, -7, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#8a97a8";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#5a6a7a";
    ctx.beginPath();
    ctx.arc(wx, -7, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Hull.
  ctx.fillStyle = "#c8cfd8";
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-52, -14);
  ctx.lineTo(52, -14);
  ctx.lineTo(44, -34);
  ctx.lineTo(-40, -34);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Cabin + mast.
  ctx.fillStyle = "#20242c";
  ctx.fillRect(-14, -50, 30, 18);
  ctx.fillStyle = CYAN;
  ctx.fillRect(-10, -47, 22, 10);
  ctx.strokeStyle = "#c8cfd8";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(20, -34);
  ctx.lineTo(30, -58);
  ctx.stroke();
  ctx.fillStyle = RED;
  ctx.beginPath();
  ctx.arc(30, -60, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Surface HUD.
  text(ctx, "HULL " + Math.round(s.hull) + "%", 24, 40, 13, INK, "left", "700");
  text(ctx, "FUEL " + Math.round(state.ship.fuel) + "/100", 24, 64, 13, state.ship.fuel < 15 ? RED : INK, "left", "700");
  text(ctx, "RELICS " + s.relics, 24, 88, 13, CYAN, "left", "700");
  text(ctx, (state.surfaceBody ? state.surfaceBody.site : "SURFACE").toUpperCase() + " — SURFACE OPS", 640, 36, 13, INK, "center", "700");
  text(ctx, "A / D — DRIVE      E — EXTRACT / LIFT OFF", 640, 60, 11, DIM, "center", "400");
  drawDeepLog(ctx, state.log, state.typing);
  if (state.prompts && state.prompts.length) drawPrompt(ctx, state.prompts);
}

// ---- menu / end overlays ----
export function drawMenu(ctx, W, H, t) {
  ctx.fillStyle = "rgba(3,5,10,0.55)";
  ctx.fillRect(0, 0, W, H);
  text(ctx, "E M B E R L I N E", 640, 210, 64, "#ffe9b0", "center", "800");
  text(ctx, "Relight the dark.", 640, 252, 20, AMBER, "center", "400");
  text(ctx, "Five beacons went dark when Ember began to die. Fly out, ping the", 640, 320, 14, INK, "center", "400");
  text(ctx, "void, land the rover, and bring the light back — on the last embers.", 640, 342, 14, INK, "center", "400");
  text(ctx, "WASD / ARROWS — THRUST      SPACE — SCAN      E — LAND / EXTRACT", 640, 410, 13, DIM, "center", "700");
  text(ctx, "F — RELIGHT BEACON (5 EMBERS)      CLICK — SET NAV WAYPOINT", 640, 434, 13, DIM, "center", "700");
  const pulse = 0.6 + 0.4 * Math.sin(t * 3);
  text(ctx, "CLICK OR PRESS ENTER TO LAUNCH", 640, 510, 16, rgba("#ffe9b0", pulse), "center", "700");
}

export function drawEnd(ctx, state, W, H, won) {
  ctx.fillStyle = "rgba(3,5,10,0.72)";
  ctx.fillRect(0, 0, W, H);
  if (won) {
    text(ctx, "THE SYSTEM BREATHES AGAIN", 640, 260, 40, "#ffe9b0", "center", "800");
    text(ctx, "All five beacons burn. Ember will not die tonight.", 640, 306, 16, AMBER, "center", "400");
  } else {
    text(ctx, "OUT OF EMBERS", 640, 260, 44, RED, "center", "800");
    text(ctx, "The dark keeps its beacons. The ship drifts, cold and quiet.", 640, 306, 16, INK, "center", "400");
  }
  text(ctx, "BEACONS " + state.litCount + "/" + state.totalBeacons + "    RELICS " + state.relics + "    TIME " + fmtClock(state.time), 640, 370, 14, INK, "center", "700");
  text(ctx, "PRESS R TO FLY AGAIN", 640, 440, 15, "#ffe9b0", "center", "700");
}
