// Kit HTML standar content-creator · aset stok (npm run stok) sebagai film layar penuh. Muat: kit-camera.js -> kit-stok.js -> scenes.js.
// Data aset (ukuran, durasi, file) dari assets/stok/manifest.json, disisipkan mesin sebagai window.__STOK__.
//   filmPenuh()                       tampilan film: tanpa grid, progress bar, label, dan kotak subtitle
//   latarStok(s, "id" | "#warna", o)  latar layar penuh scene s     o: { zoom:[1,1.08], fokus:[.5,.5], blur, gelap, mulai, laju }
//   klipStok(s, "id", o)              tokoh/objek di layar (px kanvas, x = tengah, y = garis bawah)
//     o: { x, y, w | h, t0, t1, masuk:"pudar|kiri|kanan|bawah|pop|tanpa", keluar: idem, cermin, mulai, laju, ulang:true|false|"bolak", hidup, bayang }
// Urutan panggil = urutan tumpuk. Waktu klip dihitung dari window.seek, jadi hasil render selalu sama.
const STOK = window.__STOK__ || {};
const STOK_LAPIS = [];
const STOK_WADAH = (() => { const d = document.createElement("div"); d.id = "stok"; const z = document.getElementById("zone"); z.parentNode.insertBefore(d, z); return d; })();
const stokLapis = (s) => STOK_LAPIS[s] || (STOK_LAPIS[s] = (() => { const d = document.createElement("div"); d.className = "stok-scene"; STOK_WADAH.appendChild(d); return d; })());
const filmPenuh = () => document.getElementById("stage").classList.add("film");

function stokMedia(id) {
  const m = STOK[id];
  if (!m) { console.error(`stok "${id}" belum ada: tulis di stok.json lalu npm run stok -- <nama>`); return null; }
  const e = document.createElement(m.jenis === "gambar" ? "img" : "video");
  if (e.tagName === "VIDEO") Object.assign(e, { muted: true, preload: "auto", playsInline: true });
  e.src = `/assets/stok/${m.file}`;
  return { e, m };
}
/** Detik klip untuk umur u: diulang dari awal, bolak-balik, atau berhenti di frame terakhir. */
function stokWaktu(u, dur, ulang = true) {
  const akhir = Math.max(0, dur - 0.05);
  if (!(akhir > 0)) return 0;
  if (u <= akhir || ulang === false) return clamp(u, 0, akhir);
  if (ulang === "bolak") { const k = u % (2 * akhir); return k <= akhir ? k : 2 * akhir - k; }
  return u % akhir;
}
function stokPutar(e, m, u, o) {
  if (e.tagName !== "VIDEO") return;
  // ke tengah frame sumber: seek tepat di batas frame bisa jatuh ke frame sebelumnya
  const f = m.fps || 25, T = (Math.floor(stokWaktu((o.mulai || 0) + Math.max(0, u) * (o.laju || 1), m.durasi, o.ulang) * f) + 0.5) / f;
  if (Math.abs(e.currentTime - T) > 0.002) e.currentTime = T;
}

const stokTampil = (s, t, op) => op(s) > 0 || (document.getElementById("stage").classList.contains("film") && stokAktif(t) === s);

function latarStok(s, id, o = {}) {
  const w = stokLapis(s), L = document.createElement("div"); L.className = "stok-latar"; w.appendChild(L);
  if (/^#|^linear|^radial|^rgb/.test(id) || C[id]) { L.style.background = col(id); return L; }
  const x = stokMedia(id); if (!x) return L;
  const { e, m } = x, [fx, fy] = o.fokus || [0.5, 0.5], [z0, z1] = o.zoom || [1, 1.06];
  const k = Math.max(CANVAS.w / m.w, CANVAS.h / m.h), W = m.w * k, H = m.h * k;
  Object.assign(e.style, { position: "absolute", width: W + "px", height: H + "px", left: (CANVAS.w - W) * fx + "px", top: (CANVAS.h - H) * fy + "px" });
  const fl = [o.blur ? `blur(${o.blur}px)` : "", o.gelap ? `brightness(${1 - o.gelap})` : ""].join(" ").trim(); if (fl) e.style.filter = fl;
  // blur menarik warna luar bingkai ke tepi: perbesar sedikit
  const b = o.blur ? 1 + (o.blur * 4) / CANVAS.w : 1; L.style.transformOrigin = `${fx * 100}% ${fy * 100}%`; L.appendChild(e);
  TICKS.push((t, op) => {
    if (!stokTampil(s, t, op)) return;
    stokPutar(e, m, t - SC[s].start, o);
    L.style.transform = `scale(${b * lerp(z0, z1, clamp((t - SC[s].start) / (SC[s].end - SC[s].start)))})`;
  });
  return L;
}

function klipStok(s, id, o = {}) {
  const x = stokMedia(id); if (!x) return null;
  const { e, m } = x, r = m.w / m.h;
  const w = o.w || (o.h ? o.h * r : CANVAS.w * 0.8), h = w / r, X = o.x ?? CANVAS.w / 2, Y = o.y ?? CANVAS.h;
  const t0 = o.t0 ?? SC[s].start, t1 = o.t1 ?? Infinity, d = document.createElement("div"); d.className = "stok-klip";
  Object.assign(d.style, { width: w + "px", height: h + "px", left: X - w / 2 + "px", top: Y - h + "px" });
  Object.assign(e.style, { width: "100%", height: "100%", display: "block", transform: o.cermin ? "scaleX(-1)" : "none" });
  if (m.kali) d.style.mixBlendMode = "multiply";
  if (o.bayang && !m.kali) d.style.filter = "drop-shadow(0 18px 22px rgba(0,0,0,.28))";
  d.appendChild(e); stokLapis(s).appendChild(d);
  const masuk = o.masuk ?? (t0 > SC[s].start + 0.05 ? "pop" : "tanpa"), keluar = o.keluar ?? "pudar";
  const gaya = (n, q) => n === "kiri" ? [-(X + w / 2) * (1 - q), 0, 1, 1] : n === "kanan" ? [(CANVAS.w - X + w / 2) * (1 - q), 0, 1, 1]
    : n === "bawah" ? [0, (CANVAS.h - Y + h) * (1 - q), 1, 1] : n === "pop" ? [0, 0, 0.6 + 0.4 * q, clamp(q * 2)] : n === "pudar" ? [0, 0, 1, q] : [0, 0, 1, 1];
  TICKS.push((t, op) => {
    const on = stokTampil(s, t, op) && t >= t0 - 0.001 && t < t1 + 0.35;
    d.style.display = on ? "block" : "none"; if (!on) return;
    stokPutar(e, m, t - t0, o);
    const p = clamp((t - t0) / 0.45), A = gaya(masuk, masuk === "pop" ? back(p) : eo(p)), B = gaya(keluar, 1 - eo(clamp((t - t1) / 0.35)));
    // gambar diam diberi napas halus supaya tidak terasa seperti tempelan
    const n = o.hidup ?? (m.jenis === "gambar" ? 1 : 0), u = t - t0;
    d.style.transform = `translate(${A[0] + B[0]}px, ${A[1] + B[1]}px) rotate(${n * 0.8 * Math.sin(u * 1.7)}deg) scale(${A[2] * B[2] * (1 + n * 0.012 * Math.sin(u * 2.3))})`;
    d.style.opacity = String(A[3] * B[3]);
  });
  return d;
}
// Film layar penuh berpindah dengan potongan langsung: memudarkan dua adegan penuh membuat tokoh bertumpuk dan layar keabu-abuan.
/** Adegan yang tampil di detik t: yang terakhir sudah mulai. */
const stokAktif = (t) => { let k = 0; SC.forEach((s, i) => { if (s.start <= t + 0.001) k = i; }); return k; };
TICKS.push((t, op) => {
  const film = document.getElementById("stage").classList.contains("film"), k = film ? stokAktif(t) : -1;
  STOK_LAPIS.forEach((d, i) => {
    const o = film ? (i === k ? 1 : 0) : op(i);
    d.style.display = o > 0.001 ? "block" : "none"; d.style.opacity = String(o);
  });
});
