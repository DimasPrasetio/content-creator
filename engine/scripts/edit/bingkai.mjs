// Bingkai mesin edit: wajah per detik (analisis), wajah per kursi (podcast), dan jendela potong sebentuk kanvas per
// potongan (mengikuti wajah, atau potongan dekat satu orang dari rekaman lebar).
import { clamp, median } from "./dasar.mjs";

export const buatBingkai = ({ analysis, infos, ASP, LAND, seatsOf }) => {
  /** Jendela potong sebentuk kanvas per potongan: mengikuti wajah (sumber tidak sebentuk kanvas). */
  const faceAt = (i, t) => {
    const f = analysis[i].face;
    if (!f?.length) return null;
    const k = clamp(Math.round(t * analysis[i].fps), 0, f.length - 1);
    return f[k];
  };
  /** Wajah orang di kursi j footage i pada detik t (podcast). */
  const seatAt = (i, j, t) => {
    const f = analysis[i].seatFace?.[j];
    if (!f?.length) return null;
    return f[clamp(Math.round(t * analysis[i].fps), 0, f.length - 1)];
  };
  /** Potongan dekat ke satu orang (kursi atau box manual) dari rekaman lebar; zoom maks ±2,4x (kanvas mendatar). */
  const tightCrop = (seg) => {
    const inf = infos[seg.cam];
    const minH = inf.h * (LAND ? 0.42 : 0.9);
    let cx, cy, ch;
    if (seg.box) {
      const [x, y, w, h] = seg.box;
      cx = x + w / 2; cy = y + h / 2;
      ch = clamp(Math.max(h * inf.h, (w * inf.w) / ASP), minH, inf.h);
    } else {
      const fs = [];
      for (let t = seg.vin; t < seg.vin + (seg.out - seg.in); t += 0.2) { const f = seatAt(seg.cam, seg.seat, t); if (f) fs.push(f); }
      const st = seatsOf(seg.cam)[seg.seat];
      cx = median(fs, (f) => f[1] + f[3] / 2, st.cx); const fcy = median(fs, (f) => f[2] + f[4] / 2, st.cy), fh = median(fs, (f) => f[4], st.h || 0.2);
      ch = clamp(fh * inf.h * (LAND ? 3.4 : 2.6), minH, inf.h);
      cy = fcy + (ch / inf.h) * 0.1; // wajah di ±40% tinggi bingkai
    }
    let cw = ch * ASP;
    if (cw > inf.w) { cw = inf.w; ch = cw / ASP; }
    cw = Math.round(cw / 2) * 2; ch = Math.round(ch / 2) * 2;
    return { w: cw, h: ch, x: clamp(Math.round(cx * inf.w - cw / 2), 0, inf.w - cw), y: clamp(Math.round(cy * inf.h - ch / 2), 0, inf.h - ch), srcW: inf.w };
  };
  const cropFor = (seg) => {
    const inf = infos[seg.cam];
    if (inf.screen) return null; // rekaman layar: utuh, zoom diatur komposisi
    if (seg.box || (seg.seat !== null && seg.seat !== undefined)) return tightCrop(seg);
    if (inf.vertical) return null;
    const fs = [];
    for (let t = seg.vin; t < seg.vin + (seg.out - seg.in); t += 0.2) { const f = faceAt(seg.cam, t); if (f) fs.push(f); }
    if (inf.w / inf.h >= ASP) {
      // sumber lebih lebar dari kanvas: potong kiri-kanan, wajah di tengah
      const cw = Math.min(inf.w, Math.round((inf.h * ASP) / 2) * 2), cx = median(fs, (f) => f[1] + f[3] / 2, 0.5);
      return { w: cw, h: inf.h, x: clamp(Math.round(cx * inf.w - cw / 2), 0, inf.w - cw), y: 0, srcW: inf.w };
    }
    // sumber lebih tinggi dari kanvas (mis. vertikal -> 16:9): potong atas-bawah, wajah di ±40% tinggi
    const ch = Math.min(inf.h, Math.round(inf.w / ASP / 2) * 2), cy = median(fs, (f) => f[2] + f[4] / 2, 0.4);
    return { w: inf.w, h: ch, x: 0, y: clamp(Math.round(cy * inf.h - ch * 0.42), 0, inf.h - ch), srcW: inf.w };
  };
  return { faceAt, seatAt, tightCrop, cropFor };
};
