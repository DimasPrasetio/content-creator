// Naskah: parse Markdown (scene, gaya, jeda, bab) dan penyelarasan token naskah ke kata hasil ASR.
/**
 * Parse naskah Markdown:
 *  - frontmatter opsional (key: value)
 *  - scene dipisah heading "## ..."; tanpa heading -> per paragraf
 *  - baris diawali ">" adalah catatan visual, tidak dibacakan
 *  - "> gaya: <nama>" di dalam scene = gaya suara scene itu (mis. "pelan"; daftar di config.json "styles")
 *  - "> jeda: <detik>" = hening tambahan setelah scene itu (napas setelah punchline)
 *  - "> bab: <judul>" = scene ini membuka bab baru (opsional; video panjang: label/kartu bab & timestamp YouTube)
 *  - komentar <!-- ... --> diabaikan
 */
export const parseScript = (md) => {
  let body = md.replace(/<!--[\s\S]*?-->/g, "");
  const meta = {};
  const fm = body.match(/^---\n([\s\S]*?)\n---\n?/);
  if (fm) {
    for (const line of fm[1].split("\n")) {
      const m = line.match(/^([\w-]+):\s*(.*)$/);
      if (m) meta[m[1]] = m[2].trim();
    }
    body = body.slice(fm[0].length);
  }
  body = body.replace(/^#\s+.*$/m, "");
  const clean = (t) =>
    t
      .split("\n")
      .filter((l) => !l.trim().startsWith(">"))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
  const chunks = /^##\s/m.test(body) ? body.split(/^##\s.*$/m).slice(1) : body.split(/\n\s*\n/);
  const scenes = chunks
    .map((c) => ({
      text: clean(c),
      style: (c.match(/^\s*>\s*(?:gaya|voice|style):\s*(.+)$/im)?.[1].trim() ?? "normal").toLowerCase(),
      pause: parseFloat(c.match(/^\s*>\s*(?:jeda|pause):\s*([\d.]+)/im)?.[1] ?? "0"),
      chapter: c.match(/^\s*>\s*(?:bab|chapter):\s*(.+)$/im)?.[1].trim() ?? null,
    }))
    .filter((sc) => sc.text);
  return { meta, scenes };
};

/** Token pembanding: huruf kecil, tanpa tanda baca, kata bersambung "-" dipecah. */
export const normTokens = (word) =>
  word
    .toLowerCase()
    .split(/[-–]/)
    .map((t) => t.replace(/[^\p{L}\p{N}]/gu, ""))
    .filter(Boolean);

const lev = (a, b) => {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
};
const similar = (a, b) => {
  if (a === b) return true;
  if (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a))) return true;
  return Math.max(a.length, b.length) >= 4 && 1 - lev(a, b) / Math.max(a.length, b.length) >= 0.7;
};

/**
 * Cocokkan token naskah ke kata hasil ASR (alignment LCS dengan kecocokan longgar).
 * Hasil: waktu mulai/akhir (detik) tiap token naskah; token tak cocok diinterpolasi.
 */
export const alignTokens = (scriptToks, asrWords) => {
  const asr = asrWords.flatMap((w) => normTokens(w.w).map((t) => ({ t, s: w.s, e: w.e })));
  const n = scriptToks.length;
  const m = asr.length;
  const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i][j] = similar(scriptToks[i], asr[j].t) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const times = new Array(n).fill(null);
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (similar(scriptToks[i], asr[j].t) && dp[i][j] === dp[i + 1][j + 1] + 1) {
      times[i] = { s: asr[j].s, e: asr[j].e };
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  const matched = times.filter(Boolean).length;
  // interpolasi token yang tidak cocok
  for (let k = 0; k < n; k++) {
    if (times[k]) continue;
    let a = k - 1;
    while (a >= 0 && !times[a]) a--;
    let b = k + 1;
    while (b < n && !times[b]) b++;
    const t0 = a >= 0 ? times[a].e : 0;
    const t1 = b < n ? times[b].s : t0 + 0.3 * (k - a);
    const frac = (k - a) / (b - a);
    const t = t0 + (t1 - t0) * frac;
    times[k] = { s: t, e: t + 0.05, guessed: true };
  }
  return { times, matched, total: n };
};
