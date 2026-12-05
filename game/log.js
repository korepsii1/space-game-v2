// log.js — the Deep Log: every ping answer, landing and relight is written
// down with a mission timestamp, and the log is what opens the next
// destination on the map.

export class DeepLog {
  constructor() {
    this.entries = [];
  }

  add(text, t) {
    this.entries.push({ t: t, text: text });
  }

  get count() {
    return this.entries.length;
  }

  last(n) {
    return this.entries.slice(-n);
  }
}

export function fmtClock(t) {
  const s = Math.max(0, Math.floor(t));
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return "T+" + mm + ":" + ss;
}
