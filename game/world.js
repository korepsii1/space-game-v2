// world.js — the Emberline system: a dying red dwarf, five beacon worlds,
// their signals, and the seeded starfield / nebula behind everything.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Static definition of the system. Positions are computed per mission
// time by bodiesAt() — planets crawl along their orbits.
export function makeSystem() {
  return {
    star: {
      id: "ember",
      name: "Ember",
      kind: "star",
      x: 0, y: 0,
      r: 240,
      gm: 2.6e7,
      soft: 360,
      color: "#ff5a2a",
      core: "#ffd9a0",
    },
    bodies: [
      {
        id: "hearth", name: "Hearth", kind: "planet",
        orbit: 1500, angle: 2.1, orbitSpeed: 0.004,
        r: 95, gm: 2.2e6, soft: 150,
        color: "#3fae8a", dark: "#173f33", landable: true,
        beacon: true, beaconLit: true,
        site: "Hearth Station",
        signal: "SIGNAL: home beacon handshake",
        blurb: "Home. The last light.",
      },
      {
        id: "ilya", name: "Ilya", kind: "planet",
        orbit: 2700, angle: 5.2, orbitSpeed: 0.0028,
        r: 72, gm: 1.4e6, soft: 110,
        color: "#c96b3a", dark: "#4a2413", landable: true,
        beacon: true, beaconLit: false,
        site: "Ilya Ruins",
        signal: "DERELICT — crew shuttle 'Vesper'",
        blurb: "A shuttle. No mayday sent.",
      },
      {
        id: "thess", name: "Thess", kind: "planet",
        orbit: 4900, angle: 0.6, orbitSpeed: 0.0016,
        r: 185, gm: 1.1e7, soft: 280,
        color: "#d8a35a", dark: "#6b4a1e", ring: true, landable: false,
        beacon: true, beaconLit: false,
        site: "Thess Rings",
        signal: "SIGNAL: non-human · 2.1 AU",
        blurb: "Something out there answers the ping in our own code.",
      },
      {
        id: "karg", name: "Karg", kind: "planet",
        orbit: 7300, angle: 3.6, orbitSpeed: 0.0011,
        r: 82, gm: 1.6e6, soft: 125,
        color: "#9fd8ef", dark: "#274b5e", landable: true,
        beacon: true, beaconLit: false,
        site: "Karg Ice Flats",
        signal: "FOSSIL — spiral shell, 40M years",
        blurb: "Life, frozen mid-spiral.",
      },
      {
        id: "marrow", name: "Marrow Rock", kind: "planet",
        orbit: 9200, angle: 1.9, orbitSpeed: 0.0008,
        r: 46, gm: 5e5, soft: 80,
        color: "#8a7f74", dark: "#33291f", landable: true,
        beacon: true, beaconLit: false,
        site: "Marrow Fossil Bed",
        signal: "CACHE — pre-collapse fuel depot",
        blurb: "Old caches. Still warm.",
      },
    ],
  };
}

export function bodyPos(body, t) {
  const a = body.angle + t * body.orbitSpeed;
  return { x: Math.cos(a) * body.orbit, y: Math.sin(a) * body.orbit };
}

// Returns [star, ...planets] with x/y resolved at mission time t.
export function bodiesAt(system, t) {
  const out = [system.star];
  for (const b of system.bodies) {
    const p = bodyPos(b, t);
    out.push(Object.assign({}, b, p));
  }
  return out;
}

export function countLit(system) {
  let n = 0;
  for (const b of system.bodies) if (b.beaconLit) n++;
  return n;
}

export function totalBeacons(system) {
  let n = 0;
  for (const b of system.bodies) if (b.beacon) n++;
  return n;
}

// Seeded background stars, in [0,1) x [0,1) tile space.
export function makeStars(seed, count) {
  const rnd = mulberry32(seed);
  const stars = [];
  for (let i = 0; i < count; i++) {
    stars.push({
      x: rnd(), y: rnd(),
      r: 0.5 + rnd() * 1.6,
      a: 0.25 + rnd() * 0.75,
      tw: rnd() * Math.PI * 2,
    });
  }
  return stars;
}

// Seeded nebula blobs, in [0,1) x [0,1) tile space.
export function makeNebula(seed) {
  const rnd = mulberry32(seed);
  const palette = ["#3a2a6e", "#123a5e", "#5e1f2e", "#1e4a3a", "#4a2a10"];
  const blobs = [];
  for (let i = 0; i < 9; i++) {
    blobs.push({
      x: rnd(), y: rnd(),
      r: 0.18 + rnd() * 0.3,
      color: palette[i % palette.length],
      a: 0.10 + rnd() * 0.12,
    });
  }
  return blobs;
}
