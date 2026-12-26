// Server API Pixabay tiruan untuk selftest (tanpa jaringan): node pixabay.mjs <folder berisi klip.mp4, thumb.jpg, gambar.png>
// Mencetak alamatnya di baris pertama stdout. Key selain "uji" ditolak seperti API asli.
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const dir = process.argv[2];
const s = createServer((q, r) => {
  const u = new URL(q.url, "http://x"), base = `http://${q.headers.host}`;
  const f = path.join(dir, path.basename(u.pathname));
  if (/\.(mp4|jpg|png)$/.test(u.pathname) && existsSync(f)) return r.end(readFileSync(f));
  if (u.searchParams.get("key") !== "uji") { r.statusCode = 400; return r.end(`[ERROR 400] Invalid API key: ${u.searchParams.get("key")}`); }
  const id = Number(u.searchParams.get("id") ?? 0);
  const video = u.pathname.includes("videos");
  const satu = (n) => video
    ? { id: n, pageURL: `https://pixabay.com/videos/id-${n}/`, tags: "office, worker", duration: 3, user: n % 2 ? "kreator-a" : "kreator-b", isAiGenerated: n === 12,
        videos: { medium: { url: `${base}/klip.mp4`, width: 640, height: 360, thumbnail: `${base}/thumb.jpg` } } }
    : { id: n, pageURL: `https://pixabay.com/vectors/id-${n}/`, tags: "clock", user: "kreator-a", imageWidth: 400, imageHeight: 400, largeImageURL: `${base}/gambar.png`, webformatURL: `${base}/thumb.jpg` };
  const hits = u.searchParams.get("q") === "kosong" ? [] : id ? [satu(id)] : [11, 12, 13, 14].map(satu);
  r.setHeader("content-type", "application/json"); r.setHeader("x-ratelimit-remaining", "99");
  r.end(JSON.stringify({ total: hits.length, totalHits: hits.length, hits }));
});
s.listen(0, "127.0.0.1", () => console.log(`http://127.0.0.1:${s.address().port}/`));
