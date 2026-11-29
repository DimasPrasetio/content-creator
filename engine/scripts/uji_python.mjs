// Uji unit Python (unittest bawaan, tanpa dependensi tambahan): engine/test/py/test_*.py.
// Python dipilih: $UJI_PYTHON → .venv mesin ini → .venv Engine di workspace terpasang → python3. Tes yang butuh numpy/scipy/PIL
// dilewati (skip) bila Python yang dipakai tidak memilikinya; jumlah yang dilewati selalu dilaporkan.
//
//   node scripts/uji_python.mjs            jalankan (lulus walau ada yang dilewati)
//   node scripts/uji_python.mjs --lengkap  gagal bila ada tes yang dilewati (CI dengan dependensi lengkap)
//   node scripts/uji_python.mjs -v         rinci per tes
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ENGINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const lengkap = args.includes("--lengkap");

function pilihPython() {
  if (process.env.UJI_PYTHON) return process.env.UJI_PYTHON;
  const calon = [path.join(ENGINE, ".venv", "bin", "python")];
  try {
    const ws = readFileSync(path.join(os.homedir(), ".config", "content-creator", "workspace"), "utf8").trim();
    if (ws) calon.push(path.join(ws, "Engine", ".venv", "bin", "python"));
  } catch {}
  return calon.find((p) => existsSync(p)) ?? "python3";
}

const py = pilihPython();
const r = spawnSync(py, ["-m", "unittest", "discover", "-s", "test/py", "-t", "test/py", "-p", "test_*.py", ...(args.includes("-v") ? ["-v"] : [])], {
  cwd: ENGINE,
  encoding: "utf8",
});
if (r.error) {
  console.error(`✗ Python tidak bisa dijalankan (${py}): ${r.error.message}`);
  process.exit(1);
}
const out = (r.stderr ?? "") + (r.stdout ?? "");
process.stdout.write(args.includes("-v") || r.status !== 0 ? out : out.split("\n").slice(-4).join("\n"));
const skip = Number(/skipped=(\d+)/.exec(out)?.[1] ?? 0);
console.log(`Python: ${py === "python3" ? "python3 (sistem)" : py}`);
if (skip) console.log(`${lengkap ? "✗" : "ℹ"} ${skip} tes dilewati: dependensi (numpy/scipy/soundfile/PIL) tidak ada di Python ini.`);
process.exit(r.status !== 0 ? r.status ?? 1 : lengkap && skip ? 1 : 0);
