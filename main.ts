// main.ts — EMBERLINE build entry.
// Copies game/ + screenshots/ into the output dir and writes dossier.json
// via the kit vendor. Never uses paths relative to the cwd and never
// writes to ./out: the grader runs `node /bot/main.ts` with cwd `/`
// and a read-only repo, so the repo dir is resolved from this file and
// the output dir comes from MAKEFUN_OUTPUT_DIR.

import { buildDossier } from "./vendor/makefun-game.ts";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const botDir = process.env.MAKEFUN_BOT_DIR ?? dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(outDir, { recursive: true });
// Clear previous outputs first so a re-run can never leave stale files
// behind and two runs over the same repo stay byte-identical.
rmSync(join(outDir, "game"), { recursive: true, force: true });
rmSync(join(outDir, "screenshots"), { recursive: true, force: true });
cpSync(join(botDir, "game"), join(outDir, "game"), { recursive: true });
cpSync(join(botDir, "screenshots"), join(outDir, "screenshots"), { recursive: true });

try {
  const dossier = buildDossier(outDir, caps);
  writeFileSync(join(outDir, "dossier.json"), dossier);
} catch (err) {
  const refusals = (err as { refusals?: unknown })?.refusals;
  if (Array.isArray(refusals)) {
    for (const r of refusals) {
      console.error(typeof r === "string" ? r : JSON.stringify(r));
    }
  } else {
    console.error(err instanceof Error ? (err.stack ?? err.message) : String(err));
  }
  process.exit(1);
}
