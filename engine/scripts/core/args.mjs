// Parser argumen CLI bersama untuk semua skrip `npm run <perintah> -- ...`.
//   const { pos, opt, flag } = cli();
//   pos           argumen tanpa "--" (mis. nama video, mode, slug brand), urut
//   opt(k, d)     nilai --k=<nilai> (yang pertama; nilai boleh berisi "="), d bila tidak ada
//   flag(k)       true bila --k ada (tanpa nilai)
// Bentuk "--k nilai" (spasi) sengaja tidak didukung: semua perintah memakai --k=nilai.
export const cli = (argv = process.argv.slice(2)) => {
  const pos = argv.filter((a) => !a.startsWith("--"));
  const opt = (k, d) => {
    const p = `--${k}=`;
    const a = argv.find((x) => x.startsWith(p));
    return a === undefined ? d : a.slice(p.length);
  };
  const flag = (k) => argv.includes(`--${k}`);
  return { args: argv, pos, opt, flag, has: flag };
};
