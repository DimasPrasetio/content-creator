// Footage sumber: normalisasi (30 fps, HDR->SDR, audio 48 kHz) ke Work/<nama>/edit/src<N>.{mp4,wav,json}.
import { existsSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { duration, readJson, run } from "../lib.mjs";
import { FPS, probeJson, sha } from "./dasar.mjs";

export const sumber = ({ R, paths, edir }) => {
  const { plan, CV, CW, CH, ASP, V916, DIAR, SCR } = R;
  const ffFilters = (() => { try { return run("ffmpeg", ["-hide_banner", "-filters"]); } catch { return ""; } })();
  const hasFilter = (f) => new RegExp(`\\s${f}\\s`).test(ffFilters);
  const srcInfo = (i) => path.join(edir, `src${i + 1}.json`);
  const srcNorm = (i) => path.join(edir, `src${i + 1}.mp4`);
  const srcWav = (i) => path.join(edir, `src${i + 1}.wav`);

  const normalize = (i) => {
    const src = path.join(paths.dir, plan.sources[i].file);
    if (!existsSync(src)) throw new Error(`Footage hilang: ${plan.sources[i].file}`);
    const st = statSync(src);
    const R = plan.sources[i].range; // klip dari proyek induk: hanya rentang [a, b] detik
    const isScr = i === SCR;
    const key0 = [src, st.size, st.mtimeMs, 2, ...(V916 ? [] : [CV.format]), ...(R ? [R] : []), ...(DIAR ? ["keep"] : []), ...(isScr ? ["layar"] : [])];
    const key = sha(key0);
    const info = readJson(srcInfo(i), {});
    if (info.key === key && existsSync(srcNorm(i)) && existsSync(srcWav(i))) return info;
    const pr = probeJson(src);
    const v = pr.streams.find((s) => s.codec_type === "video");
    if (!v) throw new Error(`${plan.sources[i].file}: tidak ada video`);
    const rot = Math.abs(v.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? 0) % 180 === 90;
    const [w, h] = rot ? [v.height, v.width] : [v.width, v.height];
    const hdr = ["smpte2084", "arib-std-b67"].includes(v.color_transfer);
    // "vertical" = sumber sudah sebentuk kanvas (9:16: tinggi/lebar > 1,6; format lain: rasio selisih < 4%)
    const vertical = V916 ? h / w > 1.6 : Math.abs(w / h - ASP) / ASP < 0.04;
    // ukuran kerja: sebentuk kanvas -> ukuran kanvas (isi penuh); lainnya -> tinggi 1920 bila sumber >= 1440, selain itu 1080
    // podcast: sumber sebentuk kanvas yang lebih tajam dari kanvas disimpan tajam (maks 2160p) agar potongan dekat ke satu
    // orang dari rekaman lebar tetap jernih
    const keepRes = DIAR && vertical && h > CH;
    // rekaman layar (v0.10): resolusi asli (maks lebar 3840) tanpa dipotong, agar tulisan tetap tajam saat di-zoom
    const sw = Math.min(w, 3840), sh = Math.round((h * sw) / w);
    let outH = keepRes ? Math.min(h, 2160) - (Math.min(h, 2160) % 2) : vertical ? CH : h >= 1440 ? 1920 : 1080;
    let outW = keepRes ? Math.round((outH * ASP) / 2) * 2 : vertical ? CW : Math.round((w * outH) / h / 2) * 2;
    if (isScr) { outW = sw - (sw % 2); outH = sh - (sh % 2); }
    const pre = R ? ["-ss", String(R[0]), "-to", String(R[1])] : [];
    const vf = [];
    let hdrHow = "";
    if (hdr) {
      if (hasFilter("zscale")) {
        vf.push("zscale=t=linear:npl=100", "format=gbrpf32le", "zscale=p=bt709", "tonemap=hable:desat=0", "zscale=t=bt709:m=bt709:r=tv", "format=yuv420p");
        hdrHow = "zscale+tonemap";
      } else if (process.platform === "darwin" && hasFilter("scale_vt")) {
        pre.push("-hwaccel", "videotoolbox", "-hwaccel_output_format", "videotoolbox_vld");
        vf.push("scale_vt=color_matrix=bt709:color_primaries=bt709:color_transfer=bt709", "hwdownload", "format=p010le");
        hdrHow = "VideoToolbox";
      } else {
        console.warn(`! ${plan.sources[i].file} HDR, tetapi ffmpeg tanpa zscale/scale_vt: warna bisa pucat (ekspor SDR dari kamera, atau jalankan ulang setup)`);
        hdrHow = "tanpa tone mapping";
      }
    }
    vf.push(`fps=${FPS}`, vertical && !isScr ? `scale=${outW}:${outH}:force_original_aspect_ratio=increase,crop=${outW}:${outH}` : `scale=${outW}:${outH}`, "setsar=1", "format=yuv420p");
    process.stdout.write(`  normalisasi ${plan.sources[i].file} (${w}x${h}${hdr ? `, HDR -> SDR lewat ${hdrHow}` : ""}) ... `);
    run("ffmpeg", ["-v", "error", "-y", ...pre, "-i", src, "-map", "0:v:0", "-vf", vf.join(","), "-c:v", "libx264", "-preset", "veryfast", "-crf", isScr ? "12" : "14", "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-an", srcNorm(i)]);
    // footage tanpa suara (rekaman layar bisu, klip montase): wav hening sepanjang videonya
    const hasAudio = pr.streams.some((x) => x.codec_type === "audio");
    if (hasAudio) run("ffmpeg", ["-v", "error", "-y", ...(R ? ["-ss", String(R[0]), "-to", String(R[1])] : []), "-i", src, "-map", "0:a:0", "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", srcWav(i)]);
    else run("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono", "-t", duration(srcNorm(i)).toFixed(3), "-c:a", "pcm_s16le", srcWav(i)]);
    console.log("OK");
    const out = { key, file: plan.sources[i].file, w: outW, h: outH, srcW: w, srcH: h, hdr, hdrHow, vertical: isScr ? false : vertical, ...(isScr ? { screen: true } : {}), audio: hasAudio, duration: duration(srcNorm(i)), ...(R ? { range: R } : {}) };
    writeFileSync(srcInfo(i), JSON.stringify(out, null, 2));
    return out;
  };
  return { hasFilter, srcInfo, srcNorm, srcWav, normalize };
};
