// WORD SIEGE — a word game: letter-raiders march on your castle; type real words
// from the letters they carry and the cannon fires. No network, no libraries.
// Scoring (the same function builds live play and every screenshot state):
//   points(word, combo) = 10 x letters x combo, x3 when the word is 7+ letters.
//   gold: +5 per raider destroyed, +25 x wave on a wave clear.
//   a raider that reaches the castle deals its damage (grunt 2, brute 4, chief 6).
"use strict";

const W = 1280, H = 720;
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const WORD_SET = new Set(WORDS);
const MAX_HP = 100, TOTAL_WAVES = 12;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const params = new URLSearchParams(location.search);
const SEED = parseInt(params.get("seed") || "7", 10) || 7;
let rng = mulberry32(SEED);

function wordPoints(word, combo) {
  const len = word.length;
  return 10 * len * combo * (len >= 7 ? 3 : 1);
}
function shuffle(arr, r) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
  }
  return arr;
}
const VOWELS = "AEIOU";
const COMMON = "BCDFGHLMNPRST";
const RARE = "JKQVWXZ";

function pickWordLetters(r, count) {
  // Letters for a wave: take a few real words, shuffle their letters, top up
  // with random letters so the field always holds formable words.
  let letters = [];
  let guard = 0;
  while (letters.length < count && guard++ < 40) {
    const w = WORDS[Math.floor(r() * WORDS.length)];
    if (w.length >= 4 && w.length <= 8) letters = letters.concat(w.split(""));
  }
  while (letters.length < count) {
    const roll = r();
    const pool = roll < 0.42 ? VOWELS : roll < 0.9 ? COMMON : RARE;
    letters.push(pool[Math.floor(r() * pool.length)]);
  }
  return shuffle(letters.slice(0, count), r);
}

// ---------------------------------------------------------------- state
const S = {
  screen: "title", // title | play | win | lose
  wave: 1, hp: MAX_HP, score: 0, gold: 0, combo: 0,
  wordsPlayed: [], // {word, combo, points}
  longest: "", typed: "",
  raiders: [], spawnQueue: [], spawnTimer: 0, waveTotal: 0, spawned: 0,
  banner: "", bannerT: 0, msg: "", msgT: 0, msgKind: "info",
  particles: [], balls: [], shake: 0, flash: 0, flashColor: "#fff",
  time: 0, frozen: false, lastFired: null, betweenWaves: 0, won: false,
};
let nextId = 1;

function longestWord() { return S.longest; }
function wordCount() { return S.wordsPlayed.length; }
function fieldCounts() {
  const c = {};
  for (const r of S.raiders) c[r.letter] = (c[r.letter] || 0) + 1;
  for (const ch of S.typed) if (c[ch]) c[ch]--;
  return c;
}
function availableLetters() {
  const c = fieldCounts();
  return Object.keys(c).filter(k => c[k] > 0).sort();
}

// ---------------------------------------------------------------- waves
const WAVE_NAMES = {
  1: "THEY COME", 2: "MORE FOOTSTEPS", 3: "THE GATE CREAKS", 4: "TORCHES IN THE DARK",
  5: "HOLD THE LINE", 6: "THE BRUTES ARRIVE", 7: "ARROWS BLOT THE SKY",
  8: "THE WALLS TREMBLE", 9: "THE HORDE SURGES", 10: "NO MERCY",
  11: "THE CHIEFS MARCH", 12: "THE FINAL STAND",
};
function startWave(n) {
  S.wave = n;
  const count = 6 + 2 * n;
  const letters = pickWordLetters(rng, count);
  S.waveTotal = count; S.spawned = 0;
  S.spawnQueue = letters.map((letter, i) => {
    let kind = "grunt", speed = 15 + n * 1.6 + rng() * 6;
    const roll = rng();
    if (n >= 6 && roll < 0.12) { kind = "chief"; speed *= 1.15; }
    else if (n >= 3 && roll < 0.32) { kind = "brute"; speed *= 0.72; }
    return {
      id: nextId++, letter, kind,
      x: 1320 + i * 52 + rng() * 30,
      y: 636 - Math.floor(rng() * 3) * 16,
      speed, dmg: kind === "grunt" ? 2 : kind === "brute" ? 4 : 6,
      bob: rng() * Math.PI * 2, dead: false,
    };
  });
  S.spawnTimer = 0.4;
  S.banner = "WAVE " + n + " — " + WAVE_NAMES[n];
  S.bannerT = 2.6;
  S.msg = "Type a word from the raiders' letters — ENTER to fire!";
  S.msgT = 3.5; S.msgKind = "info";
}
function startGame() {
  S.screen = "play"; S.wave = 1; S.hp = MAX_HP; S.score = 0; S.gold = 0;
  S.combo = 0; S.wordsPlayed = []; S.longest = ""; S.typed = "";
  S.raiders = []; S.particles = []; S.balls = []; S.lastFired = null;
  S.betweenWaves = 0; S.won = false;
  startWave(1);
}
function spawnStep(dt) {
  if (!S.spawnQueue.length) return;
  S.spawnTimer -= dt;
  if (S.spawnTimer <= 0) {
    S.raiders.push(S.spawnQueue.shift());
    S.spawned++;
    S.spawnTimer = Math.max(0.25, 0.85 - S.wave * 0.04);
  }
}

// ---------------------------------------------------------------- combat
function fireCannon(targets, word, points, bastion) {
  const muzzle = { x: 238, y: 566 };
  const lead = targets[0];
  S.balls.push({ x: muzzle.x, y: muzzle.y, tx: lead.x, ty: lead.y - 30, t: 0, dur: 0.28, targets, word, points, bastion });
}
function explodeAt(x, y, big) {
  const n = big ? 26 : 14;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rng() * 0.5;
    const sp = 40 + rng() * (big ? 220 : 120);
    S.particles.push({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40,
      r: 3 + rng() * (big ? 9 : 5), life: 0.55 + rng() * 0.4, maxLife: 0.95,
      color: ["#ffd23f", "#ff8c1a", "#ff5a1f", "#fff3b0"][i % 4],
    });
  }
  for (let i = 0; i < 6; i++) {
    S.particles.push({
      x: x + (rng() - 0.5) * 40, y: y - 10 + (rng() - 0.5) * 20,
      vx: (rng() - 0.5) * 20, vy: -14 - rng() * 20,
      r: 8 + rng() * 10, life: 1.1 + rng() * 0.5, maxLife: 1.6, color: "#8d8d9e",
    });
  }
}
function submitWord() {
  const w = S.typed;
  if (!w) return;
  if (w.length < 3) {
    S.msg = "TOO SHORT — WORDS NEED 3+ LETTERS"; S.msgT = 2; S.msgKind = "bad";
    S.typed = ""; return;
  }
  if (!WORD_SET.has(w)) {
    S.combo = 0;
    S.msg = "“" + w + "” IS NOT A WORD — COMBO LOST"; S.msgT = 2.2; S.msgKind = "bad";
    S.flash = 0.25; S.flashColor = "#ff2d2d"; S.typed = ""; return;
  }
  // valid: destroy one raider per letter, nearest the castle first
  const targets = [];
  for (const ch of w) {
    let best = null;
    for (const r of S.raiders) if (!r.dead && r.letter === ch && (!best || r.x < best.x)) best = r;
    if (best) { best.dead = true; targets.push(best); }
  }
  const bastion = w.length >= 7;
  if (bastion) {
    // splash: two nearest living raiders also fall
    const rest = S.raiders.filter(r => !r.dead).sort((a, b) => a.x - b.x).slice(0, 2);
    for (const r of rest) { r.dead = true; targets.push(r); }
  }
  S.combo++;
  const pts = wordPoints(w, S.combo);
  S.score += pts;
  S.gold += 5 * targets.length;
  S.wordsPlayed.push({ word: w, combo: S.combo, points: pts });
  if (w.length > S.longest.length) S.longest = w;
  S.lastFired = { word: w, points: pts, bastion };
  S.msg = w + "! +" + pts.toLocaleString("en-US") + (bastion ? " — BASTION BREAK! 3x DAMAGE" : "");
  S.msgT = 2.6; S.msgKind = bastion ? "bastion" : "good";
  fireCannon(targets, w, pts, bastion);
  S.typed = "";
}
function breach(r) {
  S.hp = Math.max(0, S.hp - r.dmg);
  S.shake = 0.35;
  S.flash = 0.2; S.flashColor = "#ff2d2d";
  S.msg = "BREACH! A " + r.kind.toUpperCase() + " REACHED THE CASTLE  (−" + r.dmg + " HP)";
  S.msgT = 2; S.msgKind = "bad";
  explodeAt(215, r.y - 20, false);
  if (S.hp <= 0) { S.screen = "lose"; S.banner = ""; }
}
function waveCleared() {
  if (S.wave >= TOTAL_WAVES) {
    S.screen = "win"; S.won = true;
    S.banner = "";
    return;
  }
  S.gold += 25 * S.wave;
  S.banner = "WAVE " + S.wave + " CLEARED!  +" + (25 * S.wave) + " GOLD";
  S.bannerT = 2.4;
  S.betweenWaves = 1.6;
}

// ---------------------------------------------------------------- update
function update(dt) {
  if (S.screen !== "play" || S.frozen) return;
  S.time += dt;
  if (S.bannerT > 0) S.bannerT -= dt;
  if (S.msgT > 0) S.msgT -= dt;
  if (S.shake > 0) S.shake -= dt;
  if (S.flash > 0) S.flash -= dt;
  if (S.betweenWaves > 0) {
    S.betweenWaves -= dt;
    if (S.betweenWaves <= 0) startWave(S.wave + 1);
  } else {
    spawnStep(dt);
  }
  for (const r of S.raiders) {
    if (r.dead) continue;
    r.x -= r.speed * dt;
    r.bob += dt * 6;
    if (r.x <= 208) { r.dead = true; breach(r); }
  }
  S.raiders = S.raiders.filter(r => !r.dead || S.balls.some(b => b.targets.includes(r)));
  // cannonballs
  for (const b of S.balls) {
    b.t += dt / b.dur;
    if (b.t >= 1) {
      b.done = true;
      for (const t of b.targets) { explodeAt(t.x, t.y - 24, b.bastion); }
      S.raiders = S.raiders.filter(r => !r.dead);
      if (b.bastion) { S.banner = "BASTION BREAK!"; S.bannerT = 1.6; }
    }
  }
  S.balls = S.balls.filter(b => !b.done);
  for (const p of S.particles) {
    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 160 * dt;
  }
  S.particles = S.particles.filter(p => p.life > 0);
  // wave clear: everything spawned and nothing left standing or flying
  if (!S.spawnQueue.length && S.spawned === S.waveTotal && !S.raiders.length && !S.balls.length && S.betweenWaves <= 0) {
    waveCleared();
  }
}

// ---------------------------------------------------------------- input
function canTypeLetter(ch) {
  const c = fieldCounts();
  return (c[ch] || 0) > 0;
}
function typeLetter(ch) {
  if (S.screen !== "play" || S.typed.length >= 9) return;
  if (canTypeLetter(ch)) S.typed += ch;
  else {
    S.msg = "NO “" + ch + "” ON THE FIELD — USE ONLY LETTERS THE RAIDERS CARRY";
    S.msgT = 1.6; S.msgKind = "bad";
  }
}
function clickLetterAt(gx, gy) {
  for (const r of S.raiders) {
    if (r.dead) continue;
    const tx = r.x - 19, ty = r.y - 78;
    if (gx >= tx && gx <= tx + 38 && gy >= ty && gy <= ty + 38) { typeLetter(r.letter); return true; }
  }
  return false;
}
const PLAY_BTN = { x: 430, y: 604, w: 420, h: 56 };
const AGAIN_BTN = { x: 490, y: 566, w: 300, h: 56 };
function inRect(gx, gy, r) { return gx >= r.x && gx <= r.x + r.w && gy >= r.y && gy <= r.y + r.h; }

window.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (S.screen === "title") {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); startGame(); }
    return;
  }
  if (S.screen === "win" || S.screen === "lose") {
    if (e.key === "r" || e.key === "R" || e.key === "Enter") startGame();
    return;
  }
  if (e.key === "Enter") { submitWord(); }
  else if (e.key === "Backspace") { S.typed = S.typed.slice(0, -1); }
  else if (e.key === "Escape") { S.typed = ""; }
  else if (/^[a-zA-Z]$/.test(e.key)) { typeLetter(e.key.toUpperCase()); }
});
canvas.addEventListener("click", (e) => {
  const rect = canvas.getBoundingClientRect();
  const gx = (e.clientX - rect.left) * W / rect.width;
  const gy = (e.clientY - rect.top) * H / rect.height;
  if (S.screen === "title") { if (inRect(gx, gy, PLAY_BTN)) startGame(); return; }
  if (S.screen === "win" || S.screen === "lose") { if (inRect(gx, gy, AGAIN_BTN)) startGame(); return; }
  if (S.screen === "play") clickLetterAt(gx, gy);
});

// ---------------------------------------------------------------- drawing
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function text(str, x, y, size, color, align, weight, font) {
  ctx.fillStyle = color;
  ctx.font = (weight || "bold") + " " + size + "px " + (font || "Arial, Helvetica, sans-serif");
  ctx.textAlign = align || "left";
  ctx.textBaseline = "middle";
  ctx.fillText(str, x, y);
}
function drawBackground() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#101736");
  g.addColorStop(0.45, "#2c2a4e");
  g.addColorStop(0.75, "#7a3b45");
  g.addColorStop(1, "#c96f3f");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // moon
  ctx.fillStyle = "#f4e8c8";
  ctx.beginPath(); ctx.arc(1080, 96, 34, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#d9c9a0";
  ctx.beginPath(); ctx.arc(1070, 88, 7, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(1092, 104, 5, 0, Math.PI * 2); ctx.fill();
  // distant hills
  ctx.fillStyle = "#241f3d";
  ctx.beginPath(); ctx.moveTo(0, 560);
  for (let x = 0; x <= W; x += 80) ctx.lineTo(x, 540 - Math.sin(x * 0.006 + 2) * 26);
  ctx.lineTo(W, 620); ctx.lineTo(0, 620); ctx.closePath(); ctx.fill();
  // ground
  ctx.fillStyle = "#3a2a1a"; ctx.fillRect(0, 600, W, 120);
  ctx.fillStyle = "#4a3a22"; ctx.fillRect(0, 600, W, 8);
  ctx.fillStyle = "#2c2013";
  const gr = mulberry32(99);
  for (let i = 0; i < 90; i++) ctx.fillRect(gr() * W, 612 + gr() * 100, 3, 2);
}
function drawCastle() {
  const dmg = S.hp < 50;
  ctx.save();
  if (S.shake > 0) ctx.translate((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 4);
  // towers
  ctx.fillStyle = "#8d8578";
  ctx.fillRect(26, 330, 56, 270);
  ctx.fillRect(138, 350, 56, 250);
  ctx.fillStyle = "#7a7264";
  for (let i = 0; i < 3; i++) { ctx.fillRect(26 + i * 20, 312, 12, 20); ctx.fillRect(138 + i * 20, 332, 12, 20); }
  // middle wall
  ctx.fillStyle = "#9a9184";
  ctx.fillRect(82, 470, 56, 130);
  ctx.fillStyle = "#7a7264";
  for (let i = 0; i < 3; i++) ctx.fillRect(82 + i * 20, 452, 12, 20);
  // gate
  ctx.fillStyle = "#3a2a1a";
  ctx.beginPath(); ctx.moveTo(96, 600); ctx.lineTo(96, 552); ctx.arc(110, 552, 14, Math.PI, 0); ctx.lineTo(124, 600); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "#c9a86a"; ctx.lineWidth = 2; ctx.stroke();
  // windows (warm light)
  ctx.fillStyle = "#ffd76a";
  ctx.fillRect(46, 380, 14, 20); ctx.fillRect(158, 400, 14, 20); ctx.fillRect(100, 500, 12, 16);
  // flag
  ctx.strokeStyle = "#5a4632"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(54, 312); ctx.lineTo(54, 268); ctx.stroke();
  const wave = Math.sin(S.time * 3) * 4;
  ctx.fillStyle = "#d23b2e";
  ctx.beginPath(); ctx.moveTo(54, 268); ctx.lineTo(96 + wave, 280); ctx.lineTo(54, 292); ctx.closePath(); ctx.fill();
  // scorch when hurt
  if (dmg) {
    ctx.fillStyle = "rgba(20,12,8,0.55)";
    ctx.beginPath(); ctx.moveTo(138, 600); ctx.lineTo(170, 470); ctx.lineTo(194, 600); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
function drawCannon() {
  ctx.save();
  ctx.translate(212, 596);
  ctx.fillStyle = "#5a3a22";
  ctx.fillRect(-14, -6, 34, 12);
  ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#2e2e34";
  ctx.save(); ctx.rotate(-0.42);
  ctx.fillRect(0, -9, 46, 18);
  ctx.fillStyle = "#45454e"; ctx.fillRect(38, -11, 10, 22);
  ctx.restore();
  ctx.restore();
}
function drawRaider(r) {
  const scale = r.kind === "brute" ? 1.22 : r.kind === "chief" ? 1.38 : 1;
  const bobY = Math.sin(r.bob) * 2;
  ctx.save();
  ctx.translate(r.x, r.y + bobY);
  ctx.scale(scale, scale);
  const cloak = r.kind === "chief" ? "#5b2d5e" : r.kind === "brute" ? "#6e2b26" : "#3c3a4a";
  // cloak body
  ctx.fillStyle = cloak;
  ctx.beginPath(); ctx.moveTo(0, -34); ctx.lineTo(-15, 4); ctx.lineTo(15, 4); ctx.closePath(); ctx.fill();
  // hood + face
  ctx.fillStyle = cloak;
  ctx.beginPath(); ctx.arc(0, -38, 12, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#14101c";
  ctx.beginPath(); ctx.arc(0, -37, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#ffd23f";
  ctx.fillRect(-5, -39, 3, 3); ctx.fillRect(3, -39, 3, 3);
  if (r.kind === "chief") {
    ctx.fillStyle = "#e8dcc0";
    ctx.beginPath(); ctx.moveTo(-10, -46); ctx.lineTo(-18, -56); ctx.lineTo(-7, -48); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(10, -46); ctx.lineTo(18, -56); ctx.lineTo(7, -48); ctx.closePath(); ctx.fill();
  }
  // feet
  ctx.fillStyle = "#1c1620";
  ctx.fillRect(-11, 2, 8, 4); ctx.fillRect(3, 2, 8, 4);
  ctx.restore();
  // letter tile above head
  const used = S.typed.includes(r.letter) && countTypedLetter(r.letter) > usedIndexOf(r);
  const tx = r.x - 19, ty = r.y - 78;
  ctx.fillStyle = used ? "#ffd23f" : "#f2e3b3";
  rr(tx, ty, 38, 38, 6); ctx.fill();
  ctx.strokeStyle = used ? "#b8860b" : "#8a7a52"; ctx.lineWidth = 2; ctx.stroke();
  text(r.letter, r.x, ty + 20, 24, "#241c10", "center");
  if (r.kind !== "grunt") {
    ctx.fillStyle = r.kind === "brute" ? "#ff5a1f" : "#c77dff";
    ctx.beginPath(); ctx.arc(tx + 34, ty + 4, 6, 0, Math.PI * 2); ctx.fill();
    text(r.kind === "brute" ? "4" : "6", tx + 34, ty + 5, 9, "#fff", "center");
  }
}
function countTypedLetter(ch) { return S.typed.split("").filter(c => c === ch).length; }
function usedIndexOf(r) {
  // index of this raider among same-letter raiders, left to right
  const same = S.raiders.filter(q => !q.dead && q.letter === r.letter).sort((a, b) => a.x - b.x);
  return same.indexOf(r);
}
function drawParticles() {
  for (const p of S.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
function drawBalls() {
  for (const b of S.balls) {
    const t = Math.min(1, b.t);
    const x = b.x + (b.tx - b.x) * t, y = b.y + (b.ty - b.y) * t;
    ctx.fillStyle = "#1a1a1f";
    ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ff8c1a";
    ctx.beginPath(); ctx.arc(x - 4, y + 3, 4, 0, Math.PI * 2); ctx.fill();
  }
}
function drawHUD() {
  ctx.fillStyle = "rgba(10,12,26,0.88)";
  ctx.fillRect(0, 0, W, 64);
  ctx.fillStyle = "#2a2f4a"; ctx.fillRect(0, 64, W, 2);
  text("SCORE", 24, 18, 13, "#9aa3c7", "left");
  text(S.score.toLocaleString("en-US"), 24, 44, 26, "#ffffff", "left");
  text("WAVE", 220, 18, 13, "#9aa3c7", "left");
  text(S.wave + " / " + TOTAL_WAVES, 220, 44, 26, "#ffffff", "left");
  // castle HP bar
  text("CASTLE", 360, 18, 13, "#9aa3c7", "left");
  ctx.fillStyle = "#3a2a2a"; rr(360, 30, 190, 22, 5); ctx.fill();
  const frac = S.hp / MAX_HP;
  ctx.fillStyle = frac > 0.5 ? "#4caf50" : frac > 0.25 ? "#ff9800" : "#f44336";
  if (frac > 0) { rr(360, 30, 190 * frac, 22, 5); ctx.fill(); }
  text(S.hp + " HP", 455, 41, 15, "#ffffff", "center");
  // combo
  text("COMBO", 590, 18, 13, "#9aa3c7", "left");
  text("x" + S.combo, 590, 44, 26, S.combo >= 3 ? "#ffd23f" : "#ffffff", "left");
  // gold
  text("GOLD", 700, 18, 13, "#9aa3c7", "left");
  text("◉ " + S.gold.toLocaleString("en-US"), 700, 44, 26, "#ffd23f", "left");
  // foes + stats right
  text("FOES " + S.raiders.filter(r => !r.dead).length, 900, 18, 13, "#9aa3c7", "left");
  text("WORDS " + wordCount() + "  ·  LONGEST " + (S.longest ? S.longest + " (" + S.longest.length + ")" : "—"), 900, 44, 17, "#ffffff", "left");
  // urgency / wave banner, centre-top below the HUD
  if (S.bannerT > 0 && S.banner) {
    const bw = ctx.measureText(S.banner).width;
    ctx.font = "bold 24px Arial, Helvetica, sans-serif";
    const wpx = ctx.measureText(S.banner).width + 48;
    ctx.fillStyle = "rgba(10,12,26,0.85)";
    rr(W / 2 - wpx / 2, 78, wpx, 42, 8); ctx.fill();
    ctx.strokeStyle = "#ffd23f"; ctx.lineWidth = 2; ctx.stroke();
    text(S.banner, W / 2, 100, 24, "#ffd23f", "center");
  } else if (S.screen === "play") {
    const near = S.raiders.some(r => !r.dead && r.x < 430);
    if (near) {
      ctx.font = "bold 24px Arial, Helvetica, sans-serif";
      const label = "⚠ RAIDERS AT THE WALLS!";
      const wpx = ctx.measureText(label).width + 48;
      ctx.fillStyle = "rgba(90,10,10,0.9)";
      rr(W / 2 - wpx / 2, 78, wpx, 42, 8); ctx.fill();
      ctx.strokeStyle = "#ff5a5a"; ctx.lineWidth = 2; ctx.stroke();
      text(label, W / 2, 100, 24, "#ffffff", "center");
    }
  }
}
function drawBottomPanel() {
  ctx.fillStyle = "rgba(10,12,26,0.88)";
  ctx.fillRect(0, 624, W, 96);
  ctx.fillStyle = "#2a2f4a"; ctx.fillRect(0, 624, W, 2);
  // typed word box
  ctx.fillStyle = "#f2e3b3"; rr(24, 640, 340, 56, 8); ctx.fill();
  ctx.strokeStyle = "#8a7a52"; ctx.lineWidth = 2; ctx.stroke();
  const shown = S.typed || "TYPE A WORD…";
  text(shown, 194, 668, S.typed ? 30 : 20, S.typed ? "#241c10" : "#8a7a52", "center");
  if (S.typed) text("↵ FIRE", 330, 690, 11, "#8a7a52", "right");
  // message line
  if (S.msgT > 0 && S.msg) {
    const col = S.msgKind === "bad" ? "#ff6b6b" : S.msgKind === "bastion" ? "#ffd23f" : "#8aff9e";
    text(S.msg, 400, 652, 19, col, "left");
    if (S.lastFired && S.msgKind !== "bad") {
      text("LAST SHOT: " + S.lastFired.word + "  +" + S.lastFired.points.toLocaleString("en-US") +
        (S.lastFired.bastion ? "  ·  BASTION BREAK" : ""), 400, 682, 15, "#c9cede", "left");
    }
  } else {
    text("Click a letter tile or type — only letters the raiders carry can be used.", 400, 652, 15, "#9aa3c7", "left");
    text("3+ letters, a real English word. 7+ letters = BASTION BREAK: 3x points + splash.", 400, 682, 15, "#9aa3c7", "left");
  }
  // available letters tray (right side)
  const letters = availableLetters();
  text("LETTERS ON THE FIELD", 980, 640, 12, "#9aa3c7", "left");
  const counts = fieldCounts();
  // The tray starts at x=980 and must end inside the 1280px canvas: 14 tiles
  // at the usual 20px + 3px gap ran the last tile to x=1299, off the right
  // edge. Shrink the tiles (gap kept at 3px) so the row always fits; up to
  // 12 letters this changes nothing (tiles stay 20px wide).
  const trayLetters = letters.slice(0, 14);
  const n = trayLetters.length;
  const tileW = n === 0 ? 20 : Math.min(20, Math.floor((1256 - 980 - 3 * (n - 1)) / n));
  const step = tileW + 3;
  let x = 980;
  for (const L of trayLetters) {
    ctx.fillStyle = "#f2e3b3"; rr(x, 652, tileW, 24, 3); ctx.fill();
    text(L, x + tileW / 2, 665, 14, "#241c10", "center");
    if (counts[L] > 1) { ctx.fillStyle = "#d23b2e"; ctx.beginPath(); ctx.arc(x + tileW - 1, 652, 7, 0, Math.PI * 2); ctx.fill(); text(String(counts[L]), x + tileW - 1, 653, 9, "#fff", "center"); }
    x += step;
  }
  if (letters.length > 14) text("+" + (letters.length - 14) + " more", 1256, 640, 13, "#9aa3c7", "right");
}
function drawTitle() {
  ctx.fillStyle = "rgba(8,10,24,0.55)"; ctx.fillRect(0, 0, W, H);
  text("WORD SIEGE", W / 2, 118, 84, "#ffd23f", "center");
  text("The letters are coming. Spell them into cannon fire.", W / 2, 168, 22, "#ffffff", "center");
  // how-to panel
  ctx.fillStyle = "rgba(16,19,38,0.94)";
  rr(150, 200, 980, 372, 14); ctx.fill();
  ctx.strokeStyle = "#ffd23f"; ctx.lineWidth = 2; ctx.stroke();
  const colW = 300, x0 = 182;
  // column 1: the siege
  text("⚔ THE SIEGE", x0, 236, 20, "#ffd23f", "left");
  const c1 = ["Letter-raiders march", "from the right to", "your castle on the", "left. Each one carries", "a single letter tile.", "If a raider reaches", "the gate, the castle", "loses HP. 12 waves,", "faster and thicker.", "Survive wave 12!"];
  c1.forEach((l, i) => text(l, x0, 264 + i * 25, 17, "#e8eaf2", "left", "normal"));
  // column 2: controls
  const x1 = x0 + colW + 20;
  text("⌨ CONTROLS", x1, 236, 20, "#ffd23f", "left");
  const c2 = ["TYPE letters to build", "a word — only letters", "the raiders carry.", "CLICK a letter tile", "to add it to the word.", "ENTER fires the word.", "BACKSPACE deletes.", "ESC clears the word."];
  c2.forEach((l, i) => text(l, x1, 264 + i * 25, 17, "#e8eaf2", "left", "normal"));
  // column 3: the twist
  const x2 = x1 + colW + 20;
  text("✦ THE TWIST", x2, 236, 20, "#ffd23f", "left");
  const c3 = ["A valid word (3+ letters,", "real English) fires the", "cannon and destroys", "the raiders whose", "letters you used.", "7+ LETTERS = BASTION", "BREAK: 3x points +", "splash takes two extra", "raiders with it. Wrong", "word = a miss, combo lost."];
  c3.forEach((l, i) => text(l, x2, 264 + i * 25, 17, "#e8eaf2", "left", "normal"));
  // scoring strip
  ctx.fillStyle = "#232742"; rr(182, 528, 916, 30, 6); ctx.fill();
  text("SCORE  10 × letters × combo  ·  GOLD  +5 per kill, +25 × wave on a clear  ·  COMBO grows on every valid word in a row", 640, 544, 15, "#c9cede", "center", "normal");
  // play button
  ctx.fillStyle = "#d23b2e"; rr(PLAY_BTN.x, PLAY_BTN.y, PLAY_BTN.w, PLAY_BTN.h, 10); ctx.fill();
  ctx.strokeStyle = "#ffd23f"; ctx.lineWidth = 2; ctx.stroke();
  text("▶  PLAY — DEFEND THE CASTLE", W / 2, PLAY_BTN.y + 29, 22, "#ffffff", "center");
}
function drawEnd(win) {
  ctx.fillStyle = "rgba(8,10,24,0.62)"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "rgba(16,19,38,0.95)";
  rr(290, 130, 700, 440, 16); ctx.fill();
  ctx.strokeStyle = win ? "#ffd23f" : "#ff5a5a"; ctx.lineWidth = 3; ctx.stroke();
  text(win ? "🏰 VICTORY!" : "💥 THE CASTLE HAS FALLEN", 640, 190, 46, win ? "#ffd23f" : "#ff6b6b", "center");
  text(win ? "The castle stands. The horde is broken." : "The raiders overran the walls on wave " + S.wave + ".", 640, 238, 20, "#ffffff", "center");
  const rows = [
    ["FINAL SCORE", S.score.toLocaleString("en-US")],
    ["WORDS PLAYED", String(wordCount())],
    ["LONGEST WORD", S.longest ? S.longest + " (" + S.longest.length + " letters)" : "—"],
    ["GOLD EARNED", "◉ " + S.gold.toLocaleString("en-US")],
    ["WAVES SURVIVED", (win ? TOTAL_WAVES : S.wave - 1) + " / " + TOTAL_WAVES],
  ];
  rows.forEach((r, i) => {
    const y = 292 + i * 44;
    text(r[0], 380, y, 19, "#9aa3c7", "left");
    text(r[1], 900, y, 21, "#ffffff", "right");
  });
  ctx.fillStyle = "#d23b2e"; rr(AGAIN_BTN.x, AGAIN_BTN.y, AGAIN_BTN.w, AGAIN_BTN.h, 10); ctx.fill();
  ctx.strokeStyle = "#ffd23f"; ctx.lineWidth = 2; ctx.stroke();
  text("↻  PLAY AGAIN  (R)", 640, AGAIN_BTN.y + 29, 22, "#ffffff", "center");
}
function render() {
  ctx.save();
  if (S.shake > 0) ctx.translate((Math.random() - 0.5) * 5, (Math.random() - 0.5) * 4);
  drawBackground();
  drawCastle();
  drawCannon();
  const live = S.raiders.filter(r => !r.dead).sort((a, b) => a.y - b.y);
  for (const r of live) drawRaider(r);
  drawBalls();
  drawParticles();
  ctx.restore();
  if (S.screen === "play" || S.screen === "win" || S.screen === "lose") drawHUD();
  if (S.screen === "play") drawBottomPanel();
  if (S.screen === "title") drawTitle();
  if (S.screen === "win") drawEnd(true);
  if (S.screen === "lose") drawEnd(false);
  if (S.flash > 0) {
    ctx.globalAlpha = Math.min(0.35, S.flash);
    ctx.fillStyle = S.flashColor; ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------- shots
function applyHistory(hist) {
  // hist: [[word, combo], ...] — score/gold/longest/count all derive from it.
  S.wordsPlayed = []; S.score = 0; S.gold = 0; S.longest = "";
  let kills = 0, splash = 0;
  for (const [w, combo] of hist) {
    const pts = wordPoints(w, combo);
    S.score += pts;
    S.wordsPlayed.push({ word: w, combo, points: pts });
    if (w.length > S.longest.length) S.longest = w;
    kills += w.length;
    if (w.length >= 7) splash += 2;
  }
  return { kills: kills + splash };
}
function makeRaider(x, lane, letter, kind) {
  return {
    id: nextId++, letter, kind: kind || "grunt",
    x, y: 636 - lane * 16,
    speed: 0, dmg: kind === "brute" ? 4 : kind === "chief" ? 6 : 2,
    bob: 0.7, dead: false,
  };
}
function shotState(n) {
  S.frozen = true; S.particles = []; S.balls = []; S.shake = 0; S.flash = 0;
  S.time = 0; S.typed = ""; S.lastFired = null; S.betweenWaves = 0;
  if (n === 1) {
    // Climax: wave 9, castle 78 HP, 7-letter word just fired, combo x4, score 12,480.
    const hist = [
      ["FORTRESS", 1], ["ARCHER", 2], ["CASTLE", 3], ["BASTION", 4], ["STONE", 5],
      ["KINGDOM", 6], ["AXE", 7], ["BALLISTA", 8], ["WARLORD", 9],
      ["GATE", 1], ["RAMPART", 2], ["GALLEON", 3], ["CATAPULT", 4], ["ARROW", 5],
      ["CROSSBOW", 6], ["SPEAR", 7], ["MOAT", 8],
      ["TOWER", 1], ["KNIGHT", 2], ["SIEGE", 3], ["WARRIOR", 4],
    ];
    const k = applyHistory(hist);
    S.screen = "play"; S.wave = 9; S.hp = 78; S.combo = 4;
    S.gold = 5 * k.kills + 25 * (1 + 2 + 3 + 4 + 5 + 6 + 7 + 8); // 1620
    S.lastFired = { word: "WARRIOR", points: 840, bastion: true };
    S.msg = "WARRIOR! +840 — BASTION BREAK! 3x DAMAGE"; S.msgT = 99; S.msgKind = "bastion";
    S.banner = "WAVE 9 — THE HORDE SURGES"; S.bannerT = 99;
    S.raiders = [
      makeRaider(330, 0, "T"), makeRaider(560, 0, "N", "brute"),
      makeRaider(640, 2, "E"), makeRaider(720, 0, "L"),
      makeRaider(800, 1, "D"), makeRaider(880, 0, "G", "brute"),
      makeRaider(960, 2, "B"), makeRaider(1040, 0, "M"),
      makeRaider(1120, 1, "P"), makeRaider(1200, 0, "C", "chief"),
      makeRaider(1260, 2, "H"), makeRaider(700, 2, "U"),
      makeRaider(920, 1, "F"), makeRaider(1080, 2, "K"),
    ];
    // the blast where WARRIOR's raiders fell (pre-spread: frozen shot, no flight time)
    explodeAt(480, 500, true);
    for (const p of S.particles) { p.x += p.vx * 0.28; p.y += p.vy * 0.28; p.life = p.maxLife * 0.7; }
  } else if (n === 2) {
    S.screen = "title"; S.wave = 1; S.hp = MAX_HP; S.score = 0; S.gold = 0; S.combo = 0;
    S.wordsPlayed = []; S.longest = ""; S.banner = ""; S.bannerT = 0; S.msg = ""; S.msgT = 0;
    const letters = "WORDSIEGE".split("");
    S.raiders = letters.map((L, i) => makeRaider(480 + i * 92, i % 3, L));
  } else if (n === 3) {
    // Mid-game: wave 5, word being built, combo x2, gold 395, score 690.
    const hist = [["GATE", 1], ["STONE", 2], ["ARCHER", 3], ["CASTLE", 4], ["AXE", 1], ["TOWER", 2]];
    const k = applyHistory(hist);
    S.screen = "play"; S.wave = 5; S.hp = 94; S.combo = 2;
    S.gold = 5 * k.kills + 25 * (1 + 2 + 3 + 4); // 395
    S.typed = "SIEG";
    S.msg = "SIEG… one more letter makes SIEGE — ENTER to fire!"; S.msgT = 99; S.msgKind = "info";
    S.banner = "WAVE 5 — HOLD THE LINE"; S.bannerT = 99;
    S.raiders = [
      makeRaider(520, 0, "S"), makeRaider(600, 1, "I"),
      makeRaider(690, 0, "E"), makeRaider(780, 2, "G"),
      makeRaider(860, 0, "T"), makeRaider(950, 1, "O"),
      makeRaider(1040, 0, "N", "brute"), makeRaider(1130, 2, "A"),
      makeRaider(1210, 0, "R"), makeRaider(700, 2, "L"),
      makeRaider(900, 0, "M"), makeRaider(1000, 1, "B"),
      makeRaider(1170, 2, "D"),
    ];
  } else if (n === 4) {
    // Victory: wave 12 cleared, castle standing.
    const hist = [
      ["GATE", 1], ["STONE", 2], ["ARCHER", 3], ["CASTLE", 4], ["TOWER", 5],
      ["DRAGON", 6], ["BASTION", 7], ["SWORD", 8],
      ["AXE", 1], ["SPEAR", 2], ["KNIGHT", 3], ["SIEGE", 4], ["MOAT", 5],
      ["RAMPART", 6], ["ARROW", 7], ["GALLEON", 8], ["WARRIOR", 9],
      ["SHIELD", 1], ["FORTRESS", 2], ["BALLISTA", 3], ["CATAPULT", 4],
      ["CROSSBOW", 5], ["KINGDOM", 6], ["WARLORD", 7], ["TREBUCHET", 8], ["BANNER", 9],
    ];
    const k = applyHistory(hist);
    S.screen = "win"; S.wave = 12; S.hp = 61; S.combo = 9; S.won = true;
    S.gold = 5 * k.kills + 25 * (1 + 2 + 3 + 4 + 5 + 6 + 7 + 8 + 9 + 10 + 11 + 12);
    S.banner = ""; S.bannerT = 0; S.msg = ""; S.msgT = 0;
    S.raiders = [];
    // gold confetti, fixed positions
    const cr = mulberry32(42);
    for (let i = 0; i < 60; i++) {
      S.particles.push({
        x: 60 + cr() * 1160, y: 40 + cr() * 420,
        vx: 0, vy: 0, r: 3 + cr() * 4, life: 99, maxLife: 99,
        color: ["#ffd23f", "#fff3b0", "#ff8c1a", "#ffffff"][i % 4],
      });
    }
  }
}

// ---------------------------------------------------------------- boot
const shot = parseInt(params.get("shot") || "0", 10);
if (shot >= 1 && shot <= 4) shotState(shot);
window.__game = { S, wordPoints, WORD_SET, startGame, submitWord, typeLetter, startWave, TOTAL_WAVES, MAX_HP };

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  render();
  if (shot) {
    if (!window.__shotReady) window.__shotReady = true;
  }
  requestAnimationFrame(loop);
}
render();
if (shot) window.__shotReady = true;
requestAnimationFrame(loop);
