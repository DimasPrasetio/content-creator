// Kit HTML standar content-creator · matematika kamera peta. Dipakai DUA pihak: `npm run peta` (menghitung ubin yang perlu diunduh)
// dan kit-peta.js (menggerakkan kamera), supaya ubin yang diunduh selalu persis yang dilihat kamera. Fungsi murni, tanpa DOM.
// Posisi = mercator ternormalisasi (x, y dalam 0..1); zoom = zoom MapLibre (ubin 512 px) untuk peta selebar w x h px CSS.
globalThis.PETA_JALUR = (() => {
  const UBIN = 512, ZMAKS = 14, NAPAS = 0.12, JARAK = 1.5, RHO = 1.42; // JARAK = jarak kamera / tinggi layar (fov bawaan MapLibre 36,87 derajat)
  const rad = (d) => (d * Math.PI) / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const eio = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
  const kePeta = (lon, lat) => [(lon + 180) / 360, (1 - Math.log(Math.tan(Math.PI / 4 + rad(clamp(lat, -85, 85)) / 2)) / Math.PI) / 2];
  const keBumi = (x, y) => [x * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI];
  const putarDekat = (a, b) => a + ((((b - a) % 360) + 540) % 360) - 180;

  /** Terbang halus antara dua kamera (van Wijk & Nuij 2003): menjauh, berpindah, mendekat. -> { panjang, di(k 0..1) } */
  function terbang(a, b, w) {
    const lebar = (z) => w / (UBIN * 2 ** z), w0 = lebar(a.zoom), w1 = lebar(b.zoom), dx = b.x - a.x, dy = b.y - a.y, u1 = Math.hypot(dx, dy), r2 = RHO * RHO;
    const ikut = (k, x, y, zoom) => ({ x, y, zoom, miring: a.miring + (b.miring - a.miring) * k, putar: a.putar + (putarDekat(a.putar, b.putar) - a.putar) * k });
    if (u1 < 1e-9 || u1 / Math.min(w0, w1) < 1e-3) return { panjang: Math.abs(Math.log(w1 / w0)) / RHO, di: (k) => ikut(k, a.x + dx * k, a.y + dy * k, a.zoom + (b.zoom - a.zoom) * k) };
    const r = (i) => { const v = (w1 * w1 - w0 * w0 + (i ? -1 : 1) * r2 * r2 * u1 * u1) / (2 * (i ? w1 : w0) * r2 * u1); return Math.log(Math.sqrt(v * v + 1) - v); };
    const r0 = r(0), S = (r(1) - r0) / RHO;
    return {
      panjang: S,
      di: (k) => {
        if (k <= 0) return ikut(0, a.x, a.y, a.zoom);
        if (k >= 1) return ikut(1, b.x, b.y, b.zoom);
        const s = k * S, f = (w0 / (r2 * u1)) * (Math.cosh(r0) * Math.tanh(RHO * s + r0) - Math.sinh(r0));
        return ikut(k, a.x + dx * f, a.y + dy * f, a.zoom + Math.log2(Math.cosh(RHO * s + r0) / Math.cosh(r0)));
      },
    };
  }

  /** Titik peta -> px layar (0..w, 0..h); null bila di belakang kamera. */
  function layar(c, w, h, x, y) {
    const S = UBIN * 2 ** c.zoom, b = rad(c.putar), p = rad(c.miring), D = JARAK * h;
    const dx = (x - c.x) * S, dy = (y - c.y) * S, kanan = dx * Math.cos(b) + dy * Math.sin(b), maju = dx * Math.sin(b) - dy * Math.cos(b);
    const jauh = D + maju * Math.sin(p);
    return jauh < D * 0.05 ? null : [w / 2 + (kanan * D) / jauh, h / 2 - (maju * Math.cos(p) * D) / jauh];
  }
  /** Kebalikannya: px layar -> titik peta (tanah). */
  function tanah(c, w, h, sx, sy) {
    const S = UBIN * 2 ** c.zoom, b = rad(c.putar), p = rad(c.miring), D = JARAK * h, v = h / 2 - sy;
    const maju = (v * D) / Math.max(D * 0.02, D * Math.cos(p) - v * Math.sin(p)), kanan = ((sx - w / 2) * (D + maju * Math.sin(p))) / D;
    return [c.x + (kanan * Math.cos(b) + maju * Math.sin(b)) / S, c.y + (kanan * Math.sin(b) - maju * Math.cos(b)) / S];
  }

  /** Ubin yang terlihat dari satu kamera: ["z/x/y"]. Tepi dilebihkan 0,3 ubin. */
  function ubinTampak(c, w, h, set = new Set(), e = 0.3) {
    const z = clamp(Math.floor(c.zoom + 1e-9), 0, ZMAKS), n = 2 ** z;
    const q = [[0, 0], [w, 0], [w, h], [0, h]].map(([x, y]) => tanah(c, w, h, x, y).map((v) => v * n));
    const sisi = q.map((a, i) => { const b = q[(i + 1) % 4], nx = b[1] - a[1], ny = a[0] - b[0], L = Math.hypot(nx, ny) || 1; const s = [nx / L, ny / L]; return [...s, Math.max(...q.map((k) => k[0] * s[0] + k[1] * s[1])), Math.min(...q.map((k) => k[0] * s[0] + k[1] * s[1]))]; });
    const xs = q.map((k) => k[0]), ys = q.map((k) => k[1]);
    for (let y = Math.max(0, Math.floor(Math.min(...ys) - e)); y <= Math.min(n - 1, Math.floor(Math.max(...ys) + e)); y++)
      for (let x = Math.floor(Math.min(...xs) - e); x <= Math.floor(Math.max(...xs) + e); x++) {
        const cx = x + 0.5, cy = y + 0.5, j = 0.5 + e;
        if (sisi.every(([nx, ny, hi, lo]) => { const d = cx * nx + cy * ny, r = j * (Math.abs(nx) + Math.abs(ny)); return d - r <= hi && d + r >= lo; })) set.add(`${z}/${((x % n) + n) % n}/${y}`);
      }
    return set;
  }
  /** Semua ubin sepanjang jalur kamera (termasuk napas zoom saat diam). */
  function ubinJalur(kamera, w, h) {
    const set = new Set(), lihat = (c) => { ubinTampak(c, w, h, set); ubinTampak({ ...c, zoom: c.zoom + NAPAS }, w, h, set); };
    lihat(kamera[0]);
    for (let i = 1; i < kamera.length; i++) {
      const f = terbang(kamera[i - 1], kamera[i], w), n = Math.max(24, Math.ceil(f.panjang * 14));
      for (let k = 1; k <= n; k++) lihat(f.di(k / n));
    }
    return [...set];
  }

  /** Kamera sebagai fungsi waktu. tiba[i] = detik kamera sampai di perhentian i; lama[i] = lama terbang (bawaan dari jaraknya, 1,2-3,5 dtk). */
  function jadwal(kamera, tiba, w, lama = []) {
    const kaki = kamera.slice(1).map((c, i) => {
      const f = terbang(kamera[i], c, w), d = lama[i + 1] ?? clamp(0.7 + f.panjang * 0.32, 1.2, 3.5);
      return { f, t0: Math.max(tiba[i], tiba[i + 1] - d), t1: tiba[i + 1] };
    });
    const napas = (t, i) => NAPAS * clamp((t - tiba[i]) / 6, 0, 1);
    return (t) => {
      let i = 0;
      while (i < kaki.length && t >= kaki[i].t1) i++;
      const L = kaki[i];
      if (!L || t < L.t0) return { ...kamera[i], zoom: kamera[i].zoom + napas(t, i) };
      const k = eio(clamp((t - L.t0) / Math.max(0.001, L.t1 - L.t0), 0, 1)), c = L.f.di(k);
      return { ...c, zoom: c.zoom + napas(L.t0, i) * (1 - k) };
    };
  }

  /** Zoom + pusat supaya kotak [barat, selatan, timur, utara] pas di layar, sedikit di atas tengah (bawah = tempat subtitle). */
  function pas([b, s, t, u], w, h, ruang = [0.72, 0.44], naik = 0.07) {
    const [x0, y1] = kePeta(b, s), [x1, y0] = kePeta(t, u);
    const zoom = Math.min(Math.log2((w * ruang[0]) / UBIN / Math.max(1e-9, x1 - x0)), Math.log2((h * ruang[1]) / UBIN / Math.max(1e-9, y1 - y0)));
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 + (naik * h) / UBIN / 2 ** zoom, zoom };
  }
  /** Titik di pecahan k (0..1) sebuah garis titik mercator, dan sudut arahnya (radian, layar utara di atas). */
  function diGaris(titik, k) {
    const L = [0]; for (let i = 1; i < titik.length; i++) L.push(L[i - 1] + Math.hypot(titik[i][0] - titik[i - 1][0], titik[i][1] - titik[i - 1][1]));
    const d = clamp(k, 0, 1) * L.at(-1); let i = 1; while (i < L.length - 1 && L[i] < d) i++;
    const a = titik[i - 1], b = titik[i], q = (d - L[i - 1]) / (L[i] - L[i - 1] || 1);
    return { x: a[0] + (b[0] - a[0]) * q, y: a[1] + (b[1] - a[1]) * q };
  }
  return { ZMAKS, NAPAS, kePeta, keBumi, terbang, layar, tanah, ubinTampak, ubinJalur, jadwal, pas, diGaris };
})();
