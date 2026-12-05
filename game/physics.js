// physics.js — thrust / drift / gravity slingshot for EMBERLINE.
// World units are arbitrary "km-ish" units. Display conversions:
//   speed shown in m/s  = |velocity| * MS_PER_UNIT
//   distance shown in AU = world distance * AU_PER_UNIT

export const THRUST_ACCEL = 70; // world units / s^2 at full thrust
export const FUEL_BURN_RATE = 2.2; // embers burned per second of full thrust
export const SCAN_COST = 1; // embers per scan ping
export const RELIGHT_COST = 5; // embers to relight one beacon
export const MS_PER_UNIT = 3.4;
export const AU_PER_UNIT = 1 / 3000;

export function makeShip(x, y) {
  return {
    x, y,
    vx: 0, vy: 0,
    angle: -Math.PI / 2,
    fuel: 100,
    thrusting: false,
    alive: true,
  };
}

// Gravity from every body (star + planets). Softened so a close pass
// bends the path instead of slingshotting the ship to infinity.
export function gravityAt(x, y, bodies) {
  let ax = 0;
  let ay = 0;
  for (const b of bodies) {
    const dx = b.x - x;
    const dy = b.y - y;
    const r2 = dx * dx + dy * dy;
    const soft = b.soft !== undefined ? b.soft : b.r * 1.5;
    const d2 = r2 + soft * soft;
    const a = b.gm / d2;
    const d = Math.sqrt(r2) || 1;
    ax += (a * dx) / d;
    ay += (a * dy) / d;
  }
  return { ax, ay };
}

// One fixed step of ship flight. input: {up, down, left, right} booleans.
// Thrust is 8-way in world space; the nose follows the velocity vector.
export function stepShip(ship, input, bodies, dt) {
  let tx = 0;
  let ty = 0;
  if (input.up) ty -= 1;
  if (input.down) ty += 1;
  if (input.left) tx -= 1;
  if (input.right) tx += 1;
  const mag = Math.hypot(tx, ty);
  ship.thrusting = false;
  if (mag > 0 && ship.fuel > 0) {
    tx /= mag;
    ty /= mag;
    ship.vx += tx * THRUST_ACCEL * dt;
    ship.vy += ty * THRUST_ACCEL * dt;
    ship.fuel = Math.max(0, ship.fuel - FUEL_BURN_RATE * dt);
    ship.thrusting = true;
    ship.angle = Math.atan2(ty, tx);
  }
  const g = gravityAt(ship.x, ship.y, bodies);
  ship.vx += g.ax * dt;
  ship.vy += g.ay * dt;
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  const sp = Math.hypot(ship.vx, ship.vy);
  if (sp > 8) ship.angle = Math.atan2(ship.vy, ship.vx);
  return ship;
}

// Simulate the ship forward and return the planned path points.
// The same integrator as stepShip, so the drawn arc is what you fly.
export function predictPath(x, y, vx, vy, bodies, steps, dt) {
  const n = steps === undefined ? 260 : steps;
  const h = dt === undefined ? 0.12 : dt;
  const pts = [];
  let px = x;
  let py = y;
  let pvx = vx;
  let pvy = vy;
  for (let i = 0; i < n; i++) {
    const g = gravityAt(px, py, bodies);
    pvx += g.ax * h;
    pvy += g.ay * h;
    px += pvx * h;
    py += pvy * h;
    pts.push({ x: px, y: py });
  }
  return pts;
}

export function speedMs(ship) {
  return Math.hypot(ship.vx, ship.vy) * MS_PER_UNIT;
}

export function distAU(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by) * AU_PER_UNIT;
}
