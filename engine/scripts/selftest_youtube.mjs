// Bagian selftest: unggah YouTube tanpa jaringan dan tanpa akun. Pustaka Google API diuji sambungannya (selfcheck:
// videos.insert, thumbnails.set, channels.list, status.publishAt/containsSyntheticMedia dari dokumen discovery bawaan),
// lalu fungsi murni judul/deskripsi/jadwal. Unggahan sungguhan hanya dengan login OAuth pengguna sendiri.
import path from "node:path";
import { ENGINE } from "./lib.mjs";

export async function youtubeTest({ rows, step }) {
  const row = (langkah, ok, catatan = "") => rows.push({ langkah, hasil: ok ? "LULUS" : "GAGAL", detik: 0, catatan: String(catatan).slice(0, 90) });
  step("youtube: pustaka Google API (Data API v3, discovery bawaan)", path.join(ENGINE, ".venv", "bin", "python"), [path.join(ENGINE, "scripts", "youtube_upload.py"), "selfcheck"]);

  const m = await import("./youtube.mjs");
  const j = await import("./jadwal.mjs");
  const t1 = m.youtubeTitle("Sekarang orang awam pun bisa bikin aplikasi pakai AI. Tapi bikin aplikasi bukan cuma nulis kode.\n\nIsi.\n#AI #coding");
  const t2 = m.youtubeTitle(`${"kata ".repeat(40)}akhir`);
  const t3 = m.youtubeTitle("#AI #coding\nHalo <dunia> #tag");
  const d = m.youtubeDescription(`Hook!\n\n${Array.from({ length: 20 }, (_, i) => `#t${i}`).join(" ")}`);
  const now = Date.UTC(2026, 10, 23, 5, 0);
  const s1 = m.parseYtSchedule("2026-11-23 13:00", now);
  let tooClose = false, tooFar = false;
  try { m.parseYtSchedule("2026-11-23 12:10", now); } catch { tooClose = true; }
  try { m.parseYtSchedule("2027-06-01 12:00", now); } catch { tooFar = true; }
  row(
    "youtube: judul ≤ 100, deskripsi maks 15 tagar, jadwal WIB (15 mnt-180 hr)",
    t1 === "Sekarang orang awam pun bisa bikin aplikasi pakai AI." && t2.length <= 100 && t2.endsWith("…") && t3 === "Halo dunia" &&
      (d.match(/#t\d+/g) ?? []).length === 15 && s1.utc === "2026-11-23T06:00:00Z" && s1.local === "2026-11-23 13:00" && tooClose && tooFar,
    `${t1.slice(0, 30)} · ${s1.local}`,
  );
  row("youtube: platform jadwal terdaftar", j.PLATFORMS.includes("youtube"), j.PLATFORMS.join(","));
}
