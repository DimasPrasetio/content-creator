// Komposisi "Sinema" (npm run sinema): film dipotong persegi di kanvas hitam 9:16, subtitle kata per kata di tengah
// footage (italic tebal, putih + kata kunci kuning / emosi merah), watermark berjarak, efek per shot (zoom, flash, whip),
// penutup: whip blur -> flash putih -> lingkaran memudar ke hitam -> (outro) layar hitam penuh + nama brand sinematik.
// Semua data dihitung scripts/sinema.mjs.
import React from "react";
import { AbsoluteFill, Audio, Easing, OffthreadVideo, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { loadFont } from "@remotion/google-fonts/Montserrat";

const italic = loadFont("italic", { weights: ["800", "900"], subsets: ["latin"] });
loadFont("normal", { weights: ["400", "500"], subsets: ["latin"] });
const FONT = italic.fontFamily;

export type SinemaWord = { w: string; f: number; k?: number };
export type SinemaCard = { f0: number; f1: number; lines: SinemaWord[][] };
export type SinemaShot = { f0: number; f1: number; zoom?: number[]; fx?: string[] };
export type SinemaProps = {
  name: string;
  totalFrames: number;
  video: string;
  audio?: string | null;
  layout: { background?: string; footage: { y: number; size: number }; subtitle: { centerY: number; maxWidth?: number }; watermark?: { centerY: number } };
  sub: { size: number; weight: number; italic?: boolean; lineHeight?: number; letterSpacing?: number; color: string; key: string; emotion: string; shadow?: string; keyGlow?: string };
  watermark?: { text: string; size: number; weight?: number; letterSpacing: string; opacity: number } | null;
  shots: SinemaShot[];
  cards: SinemaCard[];
  fx: { flashFrames?: number; whipFrames?: number };
  ending?: { f0: number; whip: number; flash: number; fade: number } | null;
  outro?: { f0: number; frames: number; text: string } | null;
};

// Nama brand di layar hitam: tracking menyempit + blur ke tajam + naik sedikit, garis tipis melebar, kilau lewat, lalu memudar.
const Outro: React.FC<{ k: number; frames: number; text: string; fps: number }> = ({ k, frames, text, fps }) => {
  const sec = (x: number) => Math.round(x * fps);
  const a = sec(0.35), b = sec(1.75), out = frames - sec(0.7);
  const ease = Easing.out(Easing.cubic);
  const q = interpolate(k, [a, b], [0, 1], { ...clamp, easing: ease });
  const fadeOut = interpolate(k, [out, frames - 2], [1, 0], { ...clamp, easing: Easing.in(Easing.quad) });
  const op = interpolate(k, [a, a + sec(0.9)], [0, 1], clamp) * fadeOut;
  const track = 0.95 - 0.57 * q; // em
  const blur = 14 * (1 - q);
  const lineW = interpolate(k, [a + sec(0.5), b + sec(0.3)], [0, 520], { ...clamp, easing: ease });
  const sweep = interpolate(k, [b - sec(0.2), b + sec(0.9)], [-30, 130], clamp);
  const glow = 0.35 + 0.25 * Math.sin(Math.min(1, Math.max(0, (k - b) / sec(1.2))) * Math.PI);
  return (
    <AbsoluteFill style={{ background: "#000", alignItems: "center", justifyContent: "center" }}>
      <div style={{ position: "relative", opacity: op, transform: `translateY(${(1 - q) * 14}px) scale(${1.06 - 0.06 * q})`, display: "flex", flexDirection: "column", alignItems: "center" }}>
        <div
          style={{
            fontFamily: FONT, fontStyle: "normal", fontWeight: 500, fontSize: 48, letterSpacing: `${track.toFixed(3)}em`, paddingLeft: `${track.toFixed(3)}em`,
            whiteSpace: "nowrap", filter: blur > 0.2 ? `blur(${blur.toFixed(2)}px)` : undefined,
            backgroundImage: `linear-gradient(100deg, #EDEAE4 ${sweep - 18}%, #FFFFFF ${sweep}%, #EDEAE4 ${sweep + 18}%)`,
            WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent",
            textShadow: `0 0 ${(18 * glow).toFixed(1)}px rgba(255,255,255,${(0.35 * glow).toFixed(2)})`,
          }}
        >
          {text}
        </div>
        <div style={{ marginTop: 26, width: lineW, height: 1.5, background: "linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,0.75), rgba(255,255,255,0))" }} />
      </div>
    </AbsoluteFill>
  );
};

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const SinemaMain: React.FC<SinemaProps> = (p) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const L = p.layout;
  const fy = L.footage.y, fs = L.footage.size;
  const shot = p.shots.find((s) => frame >= s.f0 && frame < s.f1) ?? p.shots[p.shots.length - 1];

  // zoom pelan dalam shot (punch-in)
  const z = shot?.zoom ?? [1, 1];
  const prog = shot ? (frame - shot.f0) / Math.max(1, shot.f1 - shot.f0 - 1) : 0;
  let scale = z[0] + (z[1] - z[0]) * Easing.inOut(Easing.quad)(Math.min(1, Math.max(0, prog)));

  // whip: masuk shot dengan geser + blur horizontal
  let blurX = 0, blurY = 0, shiftX = 0;
  const wf = p.fx.whipFrames ?? 8;
  if (shot?.fx?.includes("whip") && frame - shot.f0 < wf) {
    const q = 1 - (frame - shot.f0) / wf;
    blurX = 28 * q * q;
    shiftX = 80 * q * q;
  }
  // flash putih di awal shot
  const ff = p.fx.flashFrames ?? 2;
  const flash = shot?.fx?.includes("flash") ? interpolate(frame - shot.f0, [0, ff, ff + 4], [0.95, 0.8, 0], clamp) : 0;

  // penutup
  let endFlash = 0, endR: number | null = null;
  const E = p.ending;
  if (E && frame >= E.f0) {
    const k = frame - E.f0;
    if (k < E.whip) {
      const q = k / Math.max(1, E.whip);
      blurX += 24 * q;
      blurY += 6 * q;
      scale *= 1 + 0.14 * q;
    } else if (k < E.whip + E.flash) {
      blurX += 24;
      blurY += 6;
      scale *= 1.14;
      endFlash = 1;
    } else {
      const q = Math.min(1, (k - E.whip - E.flash) / Math.max(1, E.fade));
      blurX += 12;
      scale *= 1.14;
      endFlash = Math.max(0, 0.85 - q * 1.6);
      endR = 78 * (1 - Easing.out(Easing.quad)(q));
    }
  }

  const card = p.cards.find((c) => frame >= c.f0 && frame < c.f1);
  const S = p.sub;
  const blurred = blurX + blurY > 0.3;
  const inOutro = !!p.outro && frame >= p.outro.f0; // footage tidak dirender lagi (file film berakhir di f0)

  return (
    <AbsoluteFill style={{ background: L.background ?? "#000" }}>
      {p.audio ? <Audio src={staticFile(p.audio)} /> : null}
      <svg width="0" height="0" style={{ position: "absolute" }}>
        <defs>
          <filter id="sinema-blur" x="-10%" y="-10%" width="120%" height="120%">
            <feGaussianBlur stdDeviation={`${blurX.toFixed(2)} ${blurY.toFixed(2)}`} />
          </filter>
        </defs>
      </svg>
      {inOutro ? null : (
      <div style={{ position: "absolute", left: 0, top: fy, width: 1080, height: fs, overflow: "hidden" }}>
        <div style={{ width: "100%", height: "100%", transform: `translateX(${shiftX}px) scale(${scale})`, filter: blurred ? "url(#sinema-blur)" : undefined }}>
          <OffthreadVideo src={staticFile(p.video)} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </div>
        {flash > 0 ? <AbsoluteFill style={{ background: "#fff", opacity: flash }} /> : null}

        {p.watermark ? (
          <div
            style={{
              position: "absolute", left: 0, right: 0, top: fs * (L.watermark?.centerY ?? 0.9), transform: "translateY(-50%)", textAlign: "center",
              fontFamily: FONT, fontStyle: "normal", fontWeight: p.watermark.weight ?? 400, fontSize: p.watermark.size, letterSpacing: p.watermark.letterSpacing,
              paddingLeft: p.watermark.letterSpacing, color: "#fff", opacity: p.watermark.opacity, textShadow: "0 1px 3px rgba(0,0,0,0.6)", whiteSpace: "nowrap",
            }}
          >
            {p.watermark.text}
          </div>
        ) : null}

        {card ? (
          <div
            style={{
              position: "absolute", left: 0, right: 0, top: fs * L.subtitle.centerY, transform: "translateY(-50%)", display: "flex", flexDirection: "column", alignItems: "center",
              fontFamily: FONT, fontWeight: S.weight, fontStyle: S.italic ? "italic" : "normal", fontSize: S.size, lineHeight: S.lineHeight ?? 1.18,
              letterSpacing: S.letterSpacing ?? 0, textTransform: "uppercase",
            }}
          >
            {card.lines.map((ln, i) => (
              <div key={i} style={{ display: "flex", gap: "0.3em", whiteSpace: "nowrap", maxWidth: L.subtitle.maxWidth ?? 800 }}>
                {ln.map((w, j) => {
                  const o = interpolate(frame - w.f, [0, 3], [0, 1], clamp);
                  const col = w.k === 2 ? S.emotion : w.k === 1 ? S.key : S.color;
                  const glow = w.k === 1 ? S.keyGlow : w.k === 2 ? `0 0 10px ${S.emotion}88` : "";
                  return (
                    <span key={j} style={{ display: "inline-block", opacity: o, color: col, transform: `translateY(${((1 - o) * 6).toFixed(1)}px)`, textShadow: [S.shadow, glow].filter(Boolean).join(", ") }}>
                      {w.w}
                    </span>
                  );
                })}
              </div>
            ))}
          </div>
        ) : null}

        {endFlash > 0 ? <AbsoluteFill style={{ background: "#fff", opacity: endFlash }} /> : null}
        {endR !== null ? <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 50%, rgba(0,0,0,0) ${endR.toFixed(1)}%, #000 ${(endR + 16).toFixed(1)}%)` }} /> : null}
      </div>
      )}
      {inOutro && p.outro ? <Outro k={frame - p.outro.f0} frames={p.outro.frames} text={p.outro.text} fps={fps} /> : null}
    </AbsoluteFill>
  );
};
