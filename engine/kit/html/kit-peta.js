// Kit HTML standar content-creator · peta OpenStreetMap layar penuh (data: npm run peta). Muat: peta-jalur.js -> kit-stok.js -> kit-peta.js -> scenes.js.
// Ubin, tempat, rute, dan wilayah dari assets/peta/ (window.__PETA__); mesin gambarnya MapLibre (/vendor), tanpa internet saat render.
//   const m = petaFilm(s, "id-peta", { waktu: [0, cue(0, "Monas"), ...], lama: [,2], sampai: s2, gelap: 0..1 })
//        waktu[i] = detik kamera TIBA di perhentian i (urutan "kamera" di peta.json); lama[i] = lama terbang ke sana (bawaan menurut jaraknya)
//        sampai   = peta yang sama terus tampil sampai scene s2 (kamera tidak terputus)
//   m.pin("tempat", { t0, t1, teks, warna, ikon })     penanda + nama (teks: "" = tanpa nama; ikon: emoji/huruf di dalam pin)
//   m.rute("rute", { t0, t1, warna, tebal, kepala })   garis tumbuh dari t0 sampai t1, dengan titik berjalan di ujungnya
//   m.wilayah("wilayah", { t0, t1, warna, isi })       sorot daerah: garis batas + isian tipis
// Kredit OpenStreetMap otomatis tampil selama peta terlihat (syarat lisensi: jangan disembunyikan).
const PETA = window.__PETA__ || {};
const PETA_HIDUP = [];
/** Detik dari scenes.js: angka rusak (mis. cue/at salah pakai) dilaporkan, bukan diam-diam merusak peta. */
const petaDetik = (v, bawaan, apa) => { if (v == null) return bawaan; if (Number.isNaN(v) || typeof v !== "number") { console.error(`${apa}: waktu bukan angka (pakai cue(scene, "kata") atau SC[scene].start)`); return bawaan; } return v; };
const petaCampur = (a, b, k) => { const h = (c) => { const x = String(col(c)).replace("#", ""); return (x.length === 3 ? x.replace(/./g, "$&$&") : x).match(/../g).slice(0, 3).map((v) => parseInt(v, 16)); }, p = h(a), q = h(b); return "#" + p.map((v, i) => Math.round(v + (q[i] - v) * k).toString(16).padStart(2, "0")).join(""); };
const petaWarna = (gaya) => {
  if (gaya === "terang") return { tanah: "#f4efe4", kota: "#ece5d8", hijau: "#cfe2bb", air: "#a5d2e8", jalan: "#ffffff", utama: "#ffd27a", tepi: "#d8cdb8", gedung: "#ddd2bf", rel: "#b9ad99", batas: "#94866f", teks: "#33312c", halo: "#fffdf8" };
  if (gaya === "gelap") return { tanah: "#151a22", kota: "#1a2029", hijau: "#17271f", air: "#0a2436", jalan: "#323c4b", utama: "#64738c", tepi: "#10141a", gedung: "#2a3342", rel: "#3a4453", batas: "#6d7a90", teks: "#e3e9f2", halo: "#0d1117" };
  const bg = C.bg || "#111111", tx = C.text || "#ffffff", a = C.accent2 || C.accent || tx, m = (b, k) => petaCampur(bg, b, k);
  return { tanah: m(tx, 0.05), kota: m(tx, 0.08), hijau: m(C.ok || a, 0.16), air: m(a, 0.3), jalan: m(tx, 0.2), utama: m(tx, 0.4), tepi: m(tx, 0.02), gedung: m(tx, 0.15), rel: m(tx, 0.24), batas: m(tx, 0.5), teks: tx, halo: bg };
};

/** Style MapLibre ringkas di atas skema OpenMapTiles. Ukuran dalam px peta (di video tampil 2x). */
function petaGaya(cfg, tegak) {
  const W = petaWarna(cfg.gaya), kelas = (...k) => ["match", ["get", "class"], k, true, false];
  const z = (...a) => ["interpolate", ["exponential", 1.5], ["zoom"], ...a], nama = ["coalesce", ["get", "name:id"], ["get", "name:latin"], ["get", "name"]];
  const lapis = (id, type, sumber, paint, o = {}) => ({ id, type, source: "osm", "source-layer": sumber, paint, ...o });
  const garis = { "line-cap": "round", "line-join": "round" };
  const huruf = (id, sumber, filter, ukuran, o = {}) => lapis(id, "symbol", sumber, { "text-color": W.teks, "text-halo-color": W.halo, "text-halo-width": 1.6, "text-opacity": o.op ?? 0.95 },
    { filter, minzoom: o.min ?? 0, maxzoom: o.maks ?? 24, layout: { "text-field": nama, "text-font": [o.tebal ?? "semibold", F.body.split(",")[0]], "text-size": ukuran, "text-max-width": 8, "text-padding": o.jarak ?? 12, ...(o.garis ? { "symbol-placement": "line", "symbol-spacing": 320 } : {}), ...(o.kapital ? { "text-transform": "uppercase", "text-letter-spacing": 0.12 } : {}), ...(sumber === "place" ? { "symbol-sort-key": ["coalesce", ["get", "rank"], 99] } : {}) } });
  const besar = kelas("motorway", "trunk", "primary"), sedang = kelas("secondary", "tertiary"), kecil = kelas("minor", "service", "street", "street_limited");
  return {
    version: 8, transition: { duration: 0, delay: 0 }, light: { anchor: "viewport", intensity: 0.35 },
    sources: { osm: { type: "vector", tiles: ["peta://{z}/{x}/{y}"], minzoom: 0, maxzoom: PETA_JALUR.ZMAKS } },
    layers: [
      { id: "tanah", type: "background", paint: { "background-color": W.tanah } },
      lapis("kota", "fill", "landuse", { "fill-color": W.kota }, { filter: kelas("residential", "suburb", "neighbourhood", "commercial", "industrial", "retail") }),
      lapis("hijau", "fill", "landcover", { "fill-color": W.hijau, "fill-opacity": 0.75 }, { filter: kelas("wood", "grass", "wetland", "farmland") }),
      lapis("taman", "fill", "park", { "fill-color": W.hijau, "fill-opacity": 0.6 }, { filter: ["match", ["geometry-type"], ["Polygon", "MultiPolygon"], true, false] }),
      lapis("sungai", "line", "waterway", { "line-color": W.air, "line-width": z(8, 0.6, 14, 3, 18, 12) }, { layout: garis }),
      lapis("air", "fill", "water", { "fill-color": W.air }, { filter: ["!=", ["get", "brunnel"], "tunnel"] }),
      lapis("rel", "line", "transportation", { "line-color": W.rel, "line-width": z(10, 0.6, 16, 2.4), "line-dasharray": [3, 1.5] }, { filter: kelas("rail", "transit"), minzoom: 10 }),
      lapis("jalan-kecil", "line", "transportation", { "line-color": W.jalan, "line-width": z(12.5, 0.4, 15, 3, 18, 14) }, { filter: kecil, minzoom: 12.5, layout: garis }),
      lapis("jalan-sedang-tepi", "line", "transportation", { "line-color": W.tepi, "line-width": z(11, 1.4, 15, 7, 18, 22) }, { filter: sedang, minzoom: 11, layout: garis }),
      lapis("jalan-sedang", "line", "transportation", { "line-color": W.jalan, "line-width": z(9, 0.5, 15, 5, 18, 18) }, { filter: sedang, minzoom: 9, layout: garis }),
      lapis("jalan-utama-tepi", "line", "transportation", { "line-color": W.tepi, "line-width": z(8, 1.4, 15, 9, 18, 28) }, { filter: besar, minzoom: 8, layout: garis }),
      lapis("jalan-utama", "line", "transportation", { "line-color": W.utama, "line-width": z(5, 0.5, 10, 1.6, 15, 6.5, 18, 23) }, { filter: besar, minzoom: 5, layout: garis }),
      tegak
        ? lapis("gedung", "fill-extrusion", "building", { "fill-extrusion-color": W.gedung, "fill-extrusion-height": ["coalesce", ["get", "render_height"], 6], "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0], "fill-extrusion-opacity": 0.88 }, { minzoom: 14 })
        : lapis("gedung", "fill", "building", { "fill-color": W.gedung, "fill-opacity": 0.8 }, { minzoom: 14 }),
      lapis("batas-daerah", "line", "boundary", { "line-color": W.batas, "line-width": 0.8, "line-opacity": 0.55, "line-dasharray": [4, 2] }, { filter: ["all", ["==", ["get", "admin_level"], 4], ["!=", ["get", "maritime"], 1]], minzoom: 4 }),
      lapis("batas-negara", "line", "boundary", { "line-color": W.batas, "line-width": z(2, 0.8, 8, 2) }, { filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]] }),
      ...(cfg.label === false ? [] : [
        huruf("nama-jalan", "transportation_name", ["any", besar, sedang], 11, { min: 14, garis: true, tebal: "medium" }),
        huruf("nama-kelurahan", "place", kelas("suburb", "quarter", "neighbourhood", "village"), z(11, 10.5, 16, 13), { min: 11.5, tebal: "medium", op: 0.8, jarak: 22 }),
        huruf("nama-kota-kecil", "place", kelas("town"), z(8, 11, 13, 15), { min: 8, maks: 15, jarak: 18 }),
        huruf("nama-kota", "place", kelas("city"), z(4, 11.5, 11, 20), { min: 4.5, maks: 14, tebal: "bold", jarak: 16 }),
        huruf("nama-provinsi", "place", kelas("state", "province"), 11, { min: 5, maks: 8, kapital: true, op: 0.6 }),
        huruf("nama-negara", "place", kelas("country"), z(1, 11, 5, 19), { maks: 6.5, tebal: "bold", kapital: true }),
      ]),
    ],
  };
}

let petaMesin = null;
const petaMuat = () => petaMesin || (petaMesin = import("/vendor/maplibre-gl/dist/maplibre-gl.mjs").then((M) => {
  const ada = new Set(PETA.ubin), kosong = new Set(PETA.kosong);
  M.addProtocol("peta", async ({ url }, batal) => {
    const k = url.replace("peta://", "");
    if (ada.has(k)) return { data: await (await fetch(`/assets/peta/ubin/${k}.pbf`, { signal: batal.signal })).arrayBuffer() };
    if (!kosong.has(k) && PETA_HIDUP.some((p) => p.perlu(k))) console.error(`ubin peta ${k} belum diunduh: jalankan lagi npm run peta -- <nama>`);
    return { data: new ArrayBuffer(0) };
  });
  return M;
}));
/** Dipanggil window.seek: selesai bila semua peta yang terlihat sudah tergambar tepat untuk detik ini. */
window.__PETA_SIAP__ = () => Promise.all(PETA_HIDUP.map((p) => p.siap()));

function petaFilm(s, id, o = {}) {
  const J = PETA_JALUR, cfg = PETA.peta?.[id], diam = { pin: () => null, rute: () => null, wilayah: () => null };
  if (!cfg) { console.error(`peta "${id}" belum ada: tulis di peta.json lalu npm run peta -- <nama>`); return diam; }
  const w = CANVAS.w / 2, h = CANVAS.h / 2, e = o.sampai ?? s, T0 = SC[s].start, T1 = SC[e].end;
  if (PETA.w !== w || PETA.h !== h) { console.error(`peta "${id}" diunduh untuk format ${PETA.format}: jalankan lagi npm run peta -- <nama>`); return diam; }
  const n = cfg.kamera.length, tiba = cfg.kamera.map((_, i) => petaDetik(o.waktu?.[i], i === 0 ? T0 : T0 + ((T1 - T0) * i) / n, `peta "${id}" waktu ${i + 1}`));
  if (tiba.some((v, i) => i && v < tiba[i - 1])) console.error(`peta "${id}": "waktu" harus berurutan`);
  const kamera = J.jadwal(cfg.kamera, tiba, w, o.lama), gaya = petaGaya(cfg, cfg.kamera.some((k) => k.miring > 0)), W = petaWarna(cfg.gaya);

  const wadah = document.createElement("div"), kanvas = document.createElement("div"), atas = document.createElement("div");
  wadah.className = "peta"; kanvas.className = "peta-kanvas"; atas.className = "peta-atas"; Object.assign(kanvas.style, { width: w + "px", height: h + "px" });
  wadah.append(kanvas);
  if (o.gelap) { const g = document.createElement("div"); g.className = "peta-atas"; g.style.background = `rgba(0,0,0,${o.gelap})`; wadah.append(g); }
  wadah.append(atas); STOK_WADAH.prepend(wadah);
  const kredit = document.createElement("div"); kredit.className = "peta-kredit"; kredit.textContent = "OpenFreeMap © OpenMapTiles · Data © OpenStreetMap";
  Object.assign(kredit.style, { color: W.teks, webkitTextStrokeColor: W.halo, left: (CANVAS.safe?.l ?? 60) + "px", top: (KIT_GEO?.sub.t ?? 1244) - 40 + "px" });
  atas.append(kredit);

  let map = null, buat = null, cam = null, tampil = false, terpasang = "", rusak = false;
  const cat = {}, titikLayar = (x, y) => { const p = J.layar(cam, w, h, x, y); return p && [p[0] * 2, p[1] * 2]; };
  const buka = async () => {
    const M = await petaMuat();
    await document.fonts.ready;
    map = new M.Map({ container: kanvas, style: gaya, interactive: false, attributionControl: false, fadeDuration: 0, pixelRatio: 2, maxPitch: 60, refreshExpiredTiles: false,
      transformConstrain: (center, zoom) => ({ center, zoom: zoom ?? 0 }), canvasContextAttributes: { preserveDrawingBuffer: true, antialias: true }, ...posisi() });
    map.on("error", (x) => { if (x.error?.name !== "AbortError") console.error(`peta "${id}": ${x.error?.message ?? x}`); });
    await new Promise((r) => map.once("style.load", r));
    map.getSource("osm").calculateTileZoom = (z) => z; // satu tingkat ubin untuk seluruh layar: persis yang diunduh npm run peta
  };
  const posisi = () => ({ center: J.keBumi(cam.x, cam.y), zoom: cam.zoom, pitch: cam.miring, bearing: cam.putar });
  const P = {
    perlu: (k) => !!cam && J.ubinTampak(cam, w, h, new Set(), 0).has(k),
    siap: async () => {
      if (!tampil || rusak) return;
      const kunci = JSON.stringify([cam, cat]);
      if (kunci === terpasang) return;
      try {
        await (buat ||= buka());
        const beres = new Promise((r, no) => { map.once("idle", r); setTimeout(() => no(new Error("tidak selesai digambar dalam 20 detik")), 20000); });
        map.jumpTo(posisi());
        for (const [lap, sifat] of Object.entries(cat)) for (const [k, v] of Object.entries(sifat)) map.setPaintProperty(lap, k, v);
        map.triggerRepaint();
        await beres;
        terpasang = kunci;
      } catch (x) { rusak = true; console.error(`peta "${id}": ${x.message}`); }
    },
    pin(tempat, q = {}) {
      const p = PETA.tempat?.[tempat]; if (!p) { console.error(`tempat "${tempat}" tidak ada di peta.json`); return null; }
      const [x, y] = J.kePeta(p.lon, p.lat), t0 = petaDetik(q.t0, T0, `pin "${tempat}" t0`), t1 = petaDetik(q.t1, Infinity, `pin "${tempat}" t1`), warna = col(q.warna ?? "accent"), d = document.createElement("div"); d.className = "peta-pin";
      d.innerHTML = `<i></i><svg viewBox="0 0 80 104" width="80" height="104"><path d="M40 100C40 100 74 62 74 38A34 34 0 1 0 6 38C6 62 40 100 40 100Z" stroke="#fff" stroke-width="6" stroke-linejoin="round"/><circle cx="40" cy="38" r="14" fill="#fff"/></svg><b></b><span></span>`;
      const [ring, svg, ikon, teks] = d.children; svg.querySelector("path").setAttribute("fill", warna); ring.style.borderColor = warna;
      if (q.ikon) { ikon.textContent = q.ikon; svg.querySelector("circle").setAttribute("r", "26"); }
      teks.textContent = q.teks ?? p.nama; Object.assign(teks.style, { color: W.teks, webkitTextStrokeColor: W.halo });
      atas.append(d);
      TICKS.push((t) => {
        const on = tampil && t >= t0 && t < t1 + 0.25, k = on && titikLayar(x, y);
        d.style.display = k ? "block" : "none"; if (!k) return;
        const m = clamp((t - t0) / 0.45), keluar = 1 - clamp((t - t1) / 0.25), jatuh = 1 - eo(m);
        d.style.transform = `translate(${k[0]}px, ${k[1]}px)`; d.style.opacity = String(clamp(m * 3) * keluar);
        svg.style.transform = ikon.style.transform = `translateY(${-90 * jatuh}px)`;
        teks.style.opacity = String(clamp((t - t0 - 0.2) / 0.25));
        const u = ((t - t0 - 0.4) % 1.8) / 1.8; ring.style.transform = `scale(${1 + 2.2 * Math.max(0, u)}, ${(1 + 2.2 * Math.max(0, u)) * Math.cos((cam.miring * Math.PI) / 180)})`; ring.style.opacity = String(t < t0 + 0.4 ? 0 : 0.85 * (1 - u));
      });
      return d;
    },
    rute(rid, q = {}) {
      const r = PETA.rute?.[rid]; if (!r) { console.error(`rute "${rid}" tidak ada di peta.json`); return null; }
      const lap = `rute-${rid}`, warna = col(q.warna ?? "accent"), tebal = q.tebal ?? 6, t0 = petaDetik(q.t0, T0, `rute "${rid}" t0`), t1 = petaDetik(q.t1, t0 + 2, `rute "${rid}" t1`), titik = r.titik.map(([a, b]) => J.kePeta(a, b));
      gaya.sources[lap] = { type: "geojson", lineMetrics: true, tolerance: 0.1, data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: r.titik } } };
      const garis = (nama, width, w2) => ({ id: nama, type: "line", source: lap, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-width": width, "line-gradient": sebagian(w2, 0) } });
      const sebagian = (w2, k) => ["step", ["line-progress"], k > 0 ? w2 : "rgba(0,0,0,0)", Math.max(1e-6, Math.min(0.999999, k)), k >= 1 ? w2 : "rgba(0,0,0,0)"];
      sisip(garis(lap + "-tepi", tebal + 4, "#ffffff"), garis(lap, tebal, warna));
      const kepala = document.createElement("div"); kepala.className = "peta-kepala"; kepala.style.background = warna; atas.append(kepala);
      TICKS.push((t) => {
        if (!tampil) return;
        const k = eio(clamp((t - t0) / Math.max(0.05, t1 - t0)));
        cat[lap + "-tepi"] = { "line-gradient": sebagian("#ffffff", k) }; cat[lap] = { "line-gradient": sebagian(warna, k) };
        const di = J.diGaris(titik, k), l = q.kepala !== false && t >= t0 && t < t1 + 0.3 && titikLayar(di.x, di.y);
        kepala.style.display = l ? "block" : "none"; if (l) { kepala.style.transform = `translate(${l[0]}px, ${l[1]}px)`; kepala.style.opacity = String(1 - clamp((t - t1) / 0.3)); }
      });
      return r;
    },
    wilayah(wid, q = {}) {
      const r = PETA.wilayah?.[wid]; if (!r) { console.error(`wilayah "${wid}" tidak ada di peta.json`); return null; }
      const lap = `wilayah-${wid}`, warna = col(q.warna ?? "accent"), t0 = petaDetik(q.t0, T0, `wilayah "${wid}" t0`), t1 = petaDetik(q.t1, Infinity, `wilayah "${wid}" t1`);
      gaya.sources[lap] = { type: "geojson", tolerance: 0.1, data: { type: "Feature", properties: {}, geometry: r.bentuk } };
      sisip({ id: lap + "-isi", type: "fill", source: lap, paint: { "fill-color": warna, "fill-opacity": 0 } }, { id: lap, type: "line", source: lap, layout: { "line-join": "round" }, paint: { "line-color": warna, "line-width": q.tebal ?? 3, "line-opacity": 0 } });
      TICKS.push((t) => { if (!tampil) return; const k = eo(clamp((t - t0) / 0.6)) * (1 - clamp((t - t1) / 0.4)); cat[lap + "-isi"] = { "fill-opacity": +(k * (q.isi ?? 0.28)).toFixed(3) }; cat[lap] = { "line-opacity": +k.toFixed(3) }; });
      return r;
    },
  };
  // urutan: wilayah -> rute -> nama tempat, supaya garis rute dan tulisannya tetap terbaca
  const sisip = (...l) => { const i = gaya.layers.findIndex((x) => x.type === "symbol" || (l[0].type === "fill" && x.id.startsWith("rute-"))); gaya.layers.splice(i < 0 ? gaya.layers.length : i, 0, ...l); };
  TICKS.push((t, op) => {
    const film = document.getElementById("stage").classList.contains("film"), k = film ? stokAktif(t) : -1;
    let a = 0; if (film) a = k >= s && k <= e ? 1 : 0; else for (let i = s; i <= e; i++) a = Math.max(a, op(i));
    tampil = a > 0.001; wadah.style.visibility = tampil ? "visible" : "hidden"; wadah.style.opacity = String(!film && t > T0 + 0.5 && t < T1 ? 1 : a);
    if (tampil) cam = kamera(t);
  });
  PETA_HIDUP.push(P);
  return P;
}
