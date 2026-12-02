// WORD SIEGE — entri untuk kompetisi make.fun "build a word game people want to play"
// (u-janzen-madsen-2). Node 22, hanya pustaka standar.
//
// Game-nya sendiri adalah folder game/ di sebelah file ini: file statis biasa yang
// dimuat browser desktop secara offline (game/index.html beserta modul ES-nya, tanpa
// pustaka luar dan tanpa permintaan jaringan). Tugas program ini adalah menyerahkan
// game itu: menyalin game/ dan screenshots/ dari samping file ini ke folder output,
// lalu menulis dossier.json di sana — ringkasan yang dibaca juri — memakai pustaka
// make.fun yang di-vendor di vendor/makefun-game.ts.
//
// Cara menjalankan di luar kontainer grader, di mana MAKEFUN_OUTPUT_DIR menggantikan
// /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Untuk sekadar memainkan game-nya secara lokal, jalankan `node serve.ts` lalu buka
// http://localhost:8080.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import { DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES, type DossierCaps } from './vendor/makefun-game.ts';

// Folder repo ini (tempat main.ts berada) dan folder tempat hasil penyerahan ditulis.
const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Siapkan folder output, lalu salin game-nya. Folder output itu sendiri TIDAK
// dihapus — hanya isinya yang ditimpa oleh salinan di bawah ini.
mkdirSync(outDir, { recursive: true });
cpSync(join(repoRoot, 'game'), join(outDir, 'game'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
if (existsSync(join(repoRoot, 'screenshots'))) cpSync(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });

// Batas-batas yang dipakai penilai (lihat reference/gate.json di kit): hanya
// text_max_bytes yang membentuk isi dossier; sisanya adalah penolakan terhadap
// entri yang memang akan ditolak penilai — lebih dari 4 tangkapan layar atau satu
// yang melebihi 256 KiB; lebih dari 993 berkas di game/ atau total 48 MiB berkas
// game, atau satu path di bawah game/ yang melebihi 1000 byte. (game/ dihitung
// berdampingan dengan batas 1000 entri milik /output sendiri, beserta screenshots/
// dan dossier.json-nya.)
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
try {
  writeFileSync(
    join(outDir, 'dossier.json'),
    buildDossier(outDir, caps),
  );
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier berhenti di penolakan pertama yang ditemuinya; cetak semuanya,
  // tiap path beserta batas yang dilampauinya, lalu keluar dengan kode 1. Grader
  // menyimpan output satu run darimu, jadi run lokal (di atas) adalah tempatmu
  // membaca laporan ini sebelum submit.
  console.error(formatRefusalReport(outDir, 'game', caps, err));
  process.exitCode = 1;
}

// ---- Pelaporan penolakan dossier: blok ini sama di main.ts setiap kit game dan app make.fun ----

/**
 * Semua penolakan yang akan dibuat buildDossier terhadap `dir` di bawah `caps`,
 * satu baris tiap penolakan, sementara buildDossier sendiri berhenti di yang
 * pertama: sebuah batas (`dossier cap:`) beserta path yang melampauinya dan apa
 * yang diukur — jumlah atau byte — atau aturan lain yang dilanggar suatu berkas
 * (`dossier:`). `root` adalah direktori yang diserahkan kit, game atau app.
 * Fungsi ini hanya membaca daftar direktori dan 8 byte pertama tiap tangkapan layar.
 */
function collectDossierRefusals(dir: string, root: 'game' | 'app', caps: DossierCaps): string[] {
  const found: string[] = [];
  const n = (v: number): string => v.toLocaleString('en-US');
  const cap = (k: 'max_files' | 'max_bytes' | 'path_max_bytes'): number | undefined => (caps as unknown as Record<string, number | undefined>)[`${root}_${k}`];
  const isDirectory = (path: string): boolean => {
    try {
      return lstatSync(path).isDirectory();
    } catch {
      return false;
    }
  };
  const listing = (path: string, shown: string) => {
    try {
      return readdirSync(path, { withFileTypes: true });
    } catch {
      found.push(`dossier: ${shown} cannot be read`);
      return [];
    }
  };

  // Pohonnya, ditelusuri seperti buildDossier menelusurinya: tiap berkas, direktori,
  // dan tautan dihitung sebagai satu entri, dan ukuran berkas-berkasnya dijumlahkan.
  const treeDir = join(dir, root);
  const maxEntries = cap('max_files') ?? Infinity;
  const maxTreeBytes = cap('max_bytes') ?? Infinity;
  const maxPathBytes = cap('path_max_bytes') ?? GAME_PATH_MAX_BYTES;
  if (!isDirectory(treeDir)) found.push(`dossier: ${root}/ is missing or not a directory (it is a directory of static files, its index.html at its root)`);
  else {
    const files: { path: string; bytes: number }[] = [];
    const directories: string[] = [];
    const longPaths: string[] = [];
    // Entri-entri di tiap direktori pada akar pohon, di kedalaman berapa pun:
    // dari sinilah jumlah yang melampaui batas itu berasal.
    const under = new Map<string, number>();
    let entries = 0;
    const stack = [''];
    while (stack.length > 0) {
      const rel = stack.pop()!;
      for (const e of listing(rel === '' ? treeDir : join(treeDir, rel), rel === '' ? `${root}/` : `${root}/${rel}/`)) {
        const path = rel === '' ? e.name : `${rel}/${e.name}`;
        const pathBytes = Buffer.byteLength(path);
        if (pathBytes > maxPathBytes) longPaths.push(`dossier cap: ${root}/${path} is a path of ${n(pathBytes)} bytes (max ${n(maxPathBytes)})`);
        entries++;
        const top = path.split('/')[0]!;
        const st = lstatSync(join(treeDir, path));
        if (st.isDirectory()) {
          directories.push(path);
          stack.push(path);
        } else if (st.isFile()) files.push({ path, bytes: st.size });
        else found.push(`dossier: ${root}/${path} is a symbolic link or special file (${root}/ holds plain files and directories only)`);
        if (rel !== '') under.set(top, (under.get(top) ?? 0) + 1);
      }
    }
    found.push(...longPaths.slice(0, 5));
    if (longPaths.length > 5) found.push(`dossier cap: ... and ${n(longPaths.length - 5)} more paths under ${root}/ over ${n(maxPathBytes)} bytes`);
    if (entries > maxEntries) {
      const most = [...under].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([top, count]) => `${root}/${top}/ (${n(count)})`);
      found.push(`dossier cap: ${root}/ has ${n(entries)} files and directories (max ${n(maxEntries)})${most.length > 0 ? `; the most in ${most.join(', ')}` : ''}`);
    }
    const total = files.reduce((sum, f) => sum + f.bytes, 0);
    if (total > maxTreeBytes) {
      const largest = [...files].sort((a, b) => b.bytes - a.bytes).slice(0, 3).map((f) => `${root}/${f.path} (${n(f.bytes)} bytes)`);
      found.push(`dossier cap: ${root}/'s files come to ${n(total)} bytes (max ${n(maxTreeBytes)}); the largest: ${largest.join(', ')}`);
    }
    const index = files.find((f) => f.path === 'index.html');
    if (directories.includes('index.html')) found.push(`dossier: ${root}/index.html is a directory, not the page`);
    else if (index === undefined) found.push(`dossier: ${root}/index.html is missing (the page a browser opens, at ${root}/'s root)`);
    else if (index.bytes > INDEX_HTML_MAX_BYTES) found.push(`dossier cap: ${root}/index.html is ${n(index.bytes)} bytes (max ${n(INDEX_HTML_MAX_BYTES)})`);
  }

  // screenshots/: berkas-berkas biasa yang namanya tidak diawali '.', dalam urutan
  // nama, seperti buildDossier membacanya.
  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDirectory(shotsDir)) found.push('dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)');
  else {
    const shots = listing(shotsDir, 'screenshots/')
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) found.push('dossier: screenshots/ holds no image (the first by name is the cover)');
    if (shots.length > maxShots) found.push(`dossier cap: screenshots/ has ${n(shots.length)} files (max ${n(maxShots)}): ${shots.join(', ')}`);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      const path = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
      const bytes = lstatSync(path).size;
      if (bytes > maxShotBytes) found.push(`dossier cap: screenshots/${name} is ${n(bytes)} bytes (max ${n(maxShotBytes)})`);
      const head = Buffer.alloc(8);
      const fd = openSync(path, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      if (!head.equals(png) && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
        found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images: keep a file such as shots.json beside it)`);
      }
    }
  }
  return found;
}

/** Yang dicetak main.ts ke stderr saat buildDossier menolak: semua penolakan yang ditemukan collectDossierRefusals, lalu kata-kata buildDossier sendiri. */
function formatRefusalReport(dir: string, root: 'game' | 'app', caps: DossierCaps, err: Error): string {
  let found: string[] = [];
  try {
    found = collectDossierRefusals(dir, root, caps);
  } catch {
    // Ada berkas yang hilang di tengah penelusuran: kata-kata buildDossier di bawah
    // tetap menyebut apa yang ditolaknya.
  }
  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length === 1 ? '1 reason' : `${found.length} reasons`}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
