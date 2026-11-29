// Alat opsional di komputer ini: model whisper dan skill motion-graphics-v4.
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { ROOT } from "./paths.mjs";

/** Model whisper (opsional) sudah ada di cache Hugging Face? Dipasang lewat setup --with-whisper. */
export const WHISPER_MODEL = "deepdml/faster-whisper-large-v3-turbo-ct2";
export const whisperReady = () => {
  const hub = process.env.HF_HUB_CACHE || path.join(process.env.HF_HOME || path.join(process.env.HOME ?? "", ".cache", "huggingface"), "hub");
  return existsSync(path.join(hub, `models--${WHISPER_MODEL.replace("/", "--")}`, "snapshots"));
};

/**
 * Lokasi skill motion-graphics-v4 (milik Anthropic, tidak dibundel plugin publik). Dicari di: $MG4_SKILL,
 * <workspace>/.claude/skills/, ~/.claude/skills/, skill tersinkron akun (~/.claude/skills/synced/...),
 * dan skill mode agent Claude desktop. null = jalur B (mg4) tidak tersedia di komputer ini.
 */
export const mg4Skill = () => {
  const home = process.env.HOME ?? "";
  const cands = [process.env.MG4_SKILL, path.join(ROOT, ".claude", "skills", "motion-graphics-v4"), path.join(home, ".claude", "skills", "motion-graphics-v4")];
  const scan = (base, depth) => {
    if (!existsSync(base) || depth < 0) return;
    for (const d of readdirSync(base, { withFileTypes: true })) {
      if (!d.isDirectory()) continue;
      const p = path.join(base, d.name);
      if (d.name === "motion-graphics-v4") cands.push(p);
      else scan(p, depth - 1);
    }
  };
  scan(path.join(home, ".claude", "skills", "synced"), 2);
  scan(path.join(home, "Library", "Application Support", "Claude", "local-agent-mode-sessions", "skills-plugin"), 4);
  return cands.find((c) => c && existsSync(path.join(c, "scripts", "render.py"))) ?? null;
};
