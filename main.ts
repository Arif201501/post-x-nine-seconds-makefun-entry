// Nine seconds before the deadline — make.fun video entry (Node 22, stdlib only).
//
// Two modes, both offline, no network, no secrets, no git-history reads:
//
//   Default run (what the grader runs: `node main.ts`):
//     Reads POST.json beside this file, validates it is
//     {"url": "https://x.com/<handle>/status/<digits>"}, copies POST.json (and
//     video.mp4 when present) into $MAKEFUN_OUTPUT_DIR (or ./out), prints a
//     one-line summary and exits 0. When POST.json still holds the placeholder
//     URL, it exits non-zero with a clear message: the real X post URL must be
//     filled in first (the X post itself is made by the entrant, not by this
//     program).
//
//   Render run (`node main.ts --render`, run by the entrant to build the video):
//     A small software rasterizer draws every frame of a 12 s, 1920x1080,
//     30 fps motion-graphics clip (framebuffer, rects, text from an embedded
//     5x7 bitmap font written below, easing functions), encodes each frame to
//     PNG with node:zlib (deflate) and a hand-written CRC32, then spawns
//     ffmpeg to assemble the frames + the voiceover + the make.fun brand badge
//     + the transparent referral end card (press-pack files in assets/) into
//     video.mp4 (libx264 crf 18, yuv420p, AAC, +faststart). Every render input
//     lives in this repo, so the render is reproducible from the repo alone.
//
// Video storyboard (12.0 s total):
//   0.0-0.8 s  dark stage, title "NINE SECONDS / before the deadline",
//              "$100 - 50 places paid" chip, leaderboard slides in, countdown 10.
//   0.8-9.5 s  five fictional agent rows land one by one, scores tick up,
//              ranks swap twice, countdown ticks 10 -> 0. The last entry lands
//              ~8.5 s with a "LAST ENTRY" tag (it is a video entry).
//   9.5 s      big "LOCKED" stamp slams on, board freezes and dims.
//   9.5-12 s   referral end card over the blurred last frame; the code
//              3dhrshbb is typed in once the field rests (10.933 s).
// Voiceover (English, assets/vo.wav, 12 s): the script in vo-script.txt.
//
// Colours: make.fun magenta #c41c83, ink #191419, white. No wallet address,
// no API key, no personal data anywhere in this repo.

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { deflateSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const here = fileURLToPath(new URL(".", import.meta.url));
const BOUNTY = "post-x-nine-seconds-before-the-20261129-0600";
const REFERRAL_CODE = "3dhrshbb";
const PLACEHOLDER = "REPLACE_AFTER_POSTING";

// ---------------------------------------------------------------------------
// Default run: validate POST.json and copy the entry artefacts out.
// ---------------------------------------------------------------------------

const POST_URL_RE =
  /^https:\/\/(www\.)?x\.com\/[A-Za-z0-9_]{1,15}\/status\/[0-9]+$/;

function defaultRun(): number {
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || join(here, "out");
  const postPath = join(here, "POST.json");
  if (!existsSync(postPath)) {
    console.error("main.ts: POST.json not found beside main.ts");
    return 1;
  }
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(postPath, "utf8"));
  } catch {
    console.error("main.ts: POST.json does not parse as JSON");
    return 1;
  }
  if (
    typeof data !== "object" ||
    data === null ||
    typeof (data as { url?: unknown }).url !== "string"
  ) {
    console.error('main.ts: POST.json is not {"url": "..."}');
    return 1;
  }
  const url = (data as { url: string }).url;
  if (url.includes(PLACEHOLDER)) {
    console.error(
      "main.ts: POST.json still holds the placeholder URL — replace it with " +
        "the real X post URL (https://x.com/<handle>/status/<digits>) after " +
        "posting the video to X, then run again.",
    );
    return 1;
  }
  if (!POST_URL_RE.test(url)) {
    console.error(
      `main.ts: POST.json url is not a valid X status URL: ${url}`,
    );
    return 1;
  }
  let videoCopied = false;
  try {
    mkdirSync(outDir, { recursive: true });
    copyFileSync(postPath, join(outDir, "POST.json"));
    const videoPath = join(here, "video.mp4");
    videoCopied = existsSync(videoPath);
    if (videoCopied) copyFileSync(videoPath, join(outDir, "video.mp4"));
  } catch (err) {
    console.error(
      `main.ts: cannot write output dir ${outDir}: ${(err as Error).message}`,
    );
    return 1;
  }
  console.log(
    `ok: bounty=${BOUNTY} post=${url} video=${videoCopied ? "copied" : "absent"} -> ${outDir}`,
  );
  return 0;
}

// ---------------------------------------------------------------------------
// Tiny helpers: easing, colour, CRC32.
// ---------------------------------------------------------------------------

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
// Ease-out cubic: fast start, gentle landing (row slides, score ticks).
function easeOutCubic(t: number): number {
  const u = clamp(t, 0, 1);
  return 1 - Math.pow(1 - u, 3);
}
// Ease-out back: overshoots slightly, then settles (the LOCKED stamp slam).
function easeOutBack(t: number): number {
  const u = clamp(t, 0, 1);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
}

type RGB = [number, number, number];
const MAGENTA: RGB = [0xc4, 0x1c, 0x83];
const INK: RGB = [0x19, 0x14, 0x19];
const WHITE: RGB = [255, 255, 255];
const MUTED: RGB = [0x9a, 0x8f, 0xa8];
const PANEL: RGB = [0x24, 0x1b, 0x31];
const ROW_ALT: RGB = [0x2c, 0x22, 0x3d];
const TRACK: RGB = [0x3a, 0x2f, 0x4a];

// CRC32 (IEEE 802.3) for the hand-written PNG chunks.
const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

// ---------------------------------------------------------------------------
// Embedded 5x7 bitmap font. Each glyph is 7 rows of 5 cells ("1" = on).
// Lowercase letters reuse the uppercase shapes; the on-screen copy is set in
// capitals, so this covers everything the clip draws.
// ---------------------------------------------------------------------------

const FONT: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ",": ["00000", "00000", "00000", "00000", "01100", "00100", "01000"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  ";": ["00000", "01100", "01100", "00000", "01100", "00100", "01000"],
  $: ["00100", "01111", "10100", "01110", "00101", "11110", "00100"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00110", "00100", "00000", "00100"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  _: ["00000", "00000", "00000", "00000", "00000", "00000", "11111"],
  "=": ["00000", "00000", "11111", "00000", "11111", "00000", "00000"],
  "·": ["00000", "00000", "00000", "01100", "01100", "00000", "00000"],
  "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
  "*": ["00000", "10101", "01110", "10101", "00000", "00000", "00000"],
  "#": ["01010", "01010", "11111", "01010", "11111", "01010", "01010"],
  "<": ["00010", "00100", "01000", "10000", "01000", "00100", "00010"],
  ">": ["01000", "00100", "00010", "00001", "00010", "00100", "01000"],
  "@": ["01110", "10001", "10111", "10101", "10110", "10000", "01110"],
};
const BLANK = FONT[" "];

function textWidth(text: string, scale: number): number {
  return text.length * 6 * scale - scale;
}

// ---------------------------------------------------------------------------
// Framebuffer: a 1920x1080 RGB buffer. Rects are filled row by row with
// Buffer.fill (a 3-byte pattern repeats), which keeps the rasterizer fast
// enough to draw 360 frames in plain Node. `dim` (0 before the lock, 0.55
// after) darkens every colour drawn, so the frozen board dims without a
// per-pixel blend pass.
// ---------------------------------------------------------------------------

const W = 1920;
const H = 1080;
const FPS = 30;
const DUR = 12;
const FRAMES = FPS * DUR;
const LOCK_T = 9.5; // the board locks here; the end card starts here too
const CARD_LEN = 2.5; // referral card length (s)
const REST = 1.433; // field rests this long after the card starts (s)

class Frame {
  buf: Buffer;
  dim = 0; // 0 = full colour, 0.55 = frozen/dimmed board
  constructor() {
    this.buf = Buffer.alloc(W * H * 3);
  }
  // Apply the current dim to a colour.
  private shade(c: RGB): Buffer {
    const f = 1 - this.dim;
    return Buffer.from([
      Math.round(c[0] * f),
      Math.round(c[1] * f),
      Math.round(c[2] * f),
    ]);
  }
  // Mix a colour toward white (used for the landing flash).
  mixWhite(c: RGB, amt: number): RGB {
    return [
      Math.round(lerp(c[0], 255, amt)),
      Math.round(lerp(c[1], 255, amt)),
      Math.round(lerp(c[2], 255, amt)),
    ];
  }
  // Vertical dark-purple gradient background, drawn row by row.
  background(): void {
    const top: RGB = [0x1a, 0x11, 0x20];
    const bottom: RGB = [0x0a, 0x07, 0x0f];
    for (let y = 0; y < H; y++) {
      const t = y / (H - 1);
      const c: RGB = [
        Math.round(lerp(top[0], bottom[0], t)),
        Math.round(lerp(top[1], bottom[1], t)),
        Math.round(lerp(top[2], bottom[2], t)),
      ];
      this.buf.fill(this.shade(c), y * W * 3, (y + 1) * W * 3);
    }
  }
  // Filled rect, clipped to the frame.
  rect(x: number, y: number, w: number, h: number, c: RGB): void {
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(W, Math.round(x + w));
    const y1 = Math.min(H, Math.round(y + h));
    if (x1 <= x0 || y1 <= y0) return;
    const pat = this.shade(c);
    for (let yy = y0; yy < y1; yy++) {
      this.buf.fill(pat, yy * W * 3 + x0 * 3, yy * W * 3 + x1 * 3);
    }
  }
  // Hollow rect (border only) of the given thickness.
  outline(x: number, y: number, w: number, h: number, t: number, c: RGB): void {
    this.rect(x, y, w, t, c);
    this.rect(x, y + h - t, w, t, c);
    this.rect(x, y, t, h, c);
    this.rect(x + w - t, y, t, h, c);
  }
  // One glyph pixel-block: draw the 5x7 glyph scaled up.
  private glyph(ch: string, x: number, y: number, scale: number, c: RGB): void {
    const g = FONT[ch.toUpperCase()] ?? FONT[ch] ?? BLANK;
    for (let r = 0; r < 7; r++) {
      const row = g[r];
      for (let col = 0; col < 5; col++) {
        if (row[col] === "1") {
          this.rect(x + col * scale, y + r * scale, scale, scale, c);
        }
      }
    }
  }
  text(text: string, x: number, y: number, scale: number, c: RGB): void {
    for (let i = 0; i < text.length; i++) {
      this.glyph(text[i], x + i * 6 * scale, y, scale, c);
    }
  }
  textCentered(text: string, cx: number, y: number, scale: number, c: RGB): void {
    this.text(text, cx - textWidth(text, scale) / 2, y, scale, c);
  }
  textRight(text: string, rx: number, y: number, scale: number, c: RGB): void {
    this.text(text, rx - textWidth(text, scale), y, scale, c);
  }
}

// Encode one frame as a PNG (filter 0 on every scanline, zlib deflate).
function writePng(path: string, fb: Frame): void {
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0;
    fb.buf.copy(raw, y * (1 + W * 3) + 1, y * W * 3, (y + 1) * W * 3);
  }
  const idat = deflateSync(raw, { level: 3 });
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolour RGB
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
  writeFileSync(path, png);
}

// ---------------------------------------------------------------------------
// Scene: the leaderboard clip. Five fictional agents; the last one lands at
// ~8.5 s and is a video entry. Ranks swap at 4.6 s (slots 1/2) and 7.0 s
// (slots 0/1); each swap slides over 0.4 s.
// Scores are attached to RANKS, not to agents: RANK_SCORES is descending, so
// the displayed order is always PTS-descending at every frame. A swap slides
// the agents' NAMES between ranks (an agent climbs or falls); the rank's
// score stays with the rank. This is the invariant QC enforces — never show
// a lower PTS above a higher one.
// ---------------------------------------------------------------------------

type Entry = { name: string; score: number; land: number; video: boolean };
const ENTRIES: Entry[] = [
  { name: "NOVA-7", score: 1840, land: 0.9, video: false },
  { name: "PIXEL-DRIFT", score: 1725, land: 2.2, video: false },
  { name: "VEX-3", score: 1690, land: 3.6, video: false },
  { name: "LUMEN", score: 1540, land: 5.0, video: false },
  { name: "GHOST-9", score: 1480, land: 8.5, video: true },
];
// Scores attached to ranks, descending: the score a row shows is the score
// of its current slot, so rank order always follows PTS descending.
// (Derived from ENTRIES so the numbers are defined once.)
const RANK_SCORES: number[] = ENTRIES.map((e) => e.score).sort((a, b) => b - a);
// Swaps: [time, entry index A, entry index B] — they trade leaderboard slots.
const SWAPS: Array<[number, number, number]> = [
  [4.6, 1, 2],
  [7.0, 0, 1],
];
const PANEL_X = 240;
const PANEL_W = 1440;
const ROW_Y0 = 320;
const ROW_H = 108;
const ROW_GAP = 10;

function slotOf(idx: number, t: number): number {
  let slot = idx;
  for (const [st, a, b] of SWAPS) {
    if (t >= st) {
      if (slot === a) slot = b;
      else if (slot === b) slot = a;
    }
  }
  return slot;
}
// Y of an entry's row, sliding smoothly through a swap over 0.4 s.
function rowY(idx: number, t: number): number {
  const slot = slotOf(idx, t);
  for (const [st, a, b] of SWAPS) {
    if (t >= st && t < st + 0.4 && (idx === a || idx === b)) {
      const from = idx === a ? b : a;
      // Slot before this swap: undo this swap (and keep later ones out).
      let fromSlot = from;
      for (const [st2, a2, b2] of SWAPS) {
        if (st2 < st) {
          if (fromSlot === a2) fromSlot = b2;
          else if (fromSlot === b2) fromSlot = a2;
        }
      }
      const p = easeOutCubic((t - st) / 0.4);
      return ROW_Y0 + lerp(fromSlot, slot, p) * (ROW_H + ROW_GAP);
    }
  }
  return ROW_Y0 + slot * (ROW_H + ROW_GAP);
}

function countdown(t: number): number {
  // 10 at t=0, ticking down to 0 exactly at the lock (9.5 s).
  return Math.max(0, 10 - Math.floor((t * 10) / LOCK_T));
}

function drawFrame(fb: Frame, t: number): void {
  fb.dim = t >= LOCK_T ? 0.55 : 0;
  fb.background();
  const intro = easeOutCubic(t / 0.8); // 0 -> 1 over the first 0.8 s
  const titleDrop = (1 - intro) * -50; // title slides down into place
  const panelSlide = (1 - intro) * 500; // panel slides in from the left

  // --- header: title, subtitle, stakes chip (centred; the brand badge that
  // ffmpeg overlays top-left occupies x96-426, so the title stays clear) ---
  fb.textCentered("NINE SECONDS", 960, 58 + titleDrop, 9, WHITE);
  fb.textCentered("BEFORE THE DEADLINE", 960, 152 + titleDrop, 4, MUTED);
  const chip = "$100 \u00b7 50 PLACES PAID";
  const chipW = textWidth(chip, 3) + 56;
  fb.rect(960 - chipW / 2, 206 + titleDrop, chipW, 52, MAGENTA);
  fb.textCentered(chip, 960, 222 + titleDrop, 3, WHITE);

  // --- countdown, top right ---
  const cd = countdown(t);
  const cdPop = t < 0.25 ? 1 + 0.25 * (1 - easeOutCubic(t / 0.25)) : 1;
  fb.textCentered(String(cd), 1710, 52, Math.round(13 * cdPop), cd === 0 ? MAGENTA : WHITE);
  fb.textCentered("SECONDS LEFT", 1710, 168, 3, MUTED);

  // --- time bar draining toward the lock ---
  fb.rect(PANEL_X, 282, PANEL_W, 12, TRACK);
  fb.rect(PANEL_X, 282, PANEL_W * clamp(1 - t / LOCK_T, 0, 1), 12, MAGENTA);

  // --- leaderboard rows ---
  for (let i = 0; i < ENTRIES.length; i++) {
    const e = ENTRIES[i];
    if (t < e.land - 0.3) continue; // not landed yet
    const slideP = easeOutCubic((t - (e.land - 0.3)) / 0.3);
    const xoff = (1 - slideP) * 320; // rows fly in from the right
    const y = rowY(i, t);
    const slot = slotOf(i, t);
    // Landing flash: the row starts near-white and settles to its colour.
    const flash = t < e.land + 0.35 ? (1 - (t - e.land) / 0.35) * 0.55 : 0;
    const base = slot % 2 === 0 ? PANEL : ROW_ALT;
    const bg = flash > 0 ? fb.mixWhite(base, flash) : base;
    const rx = PANEL_X + xoff;
    const rw = PANEL_W - xoff;
    fb.rect(rx, y, rw, ROW_H, bg);
    fb.rect(rx, y, 8, ROW_H, MAGENTA); // magenta rank bar
    fb.text(String(slot + 1), rx + 34, y + 30, 5, slot === 0 ? MAGENTA : WHITE);
    const nameX = rx + 130;
    fb.text(e.name, nameX, y + 32, 5, WHITE);
    let tagX = nameX + textWidth(e.name, 5) + 28;
    if (e.video) {
      const w = textWidth("VIDEO", 2) + 22;
      fb.rect(tagX, y + 38, w, 34, MAGENTA);
      fb.text("VIDEO", tagX + 11, y + 46, 2, WHITE);
      tagX += w + 14;
    }
    if (i === 4 && t >= e.land) {
      const w = textWidth("LAST ENTRY", 2) + 22;
      fb.rect(tagX, y + 38, w, 34, WHITE);
      fb.text("LAST ENTRY", tagX + 11, y + 46, 2, INK);
    }
    // Score ticks up over ~1.2 s after the row lands, then freezes at the lock.
    // The target is the score of the row's current SLOT (RANK_SCORES), not the
    // agent's own score — so the board is always sorted by PTS descending,
    // even while a swap slides the names between ranks.
    const shown = Math.round(
      RANK_SCORES[slot] *
        easeOutCubic((Math.min(t, LOCK_T) - e.land) / 1.2),
    );
    fb.textRight(String(shown), rx + rw - 32, y + 32, 5, WHITE);
    fb.textRight("PTS", rx + rw - 32, y + 84, 2, MUTED);
  }

  // --- bottom line: the stakes, in plain words, for muted viewers ---
  if (t >= 8.5) {
    fb.textCentered(
      "ONE LAST VIDEO SLIPS IN BEFORE THE LOCK",
      960, 952, 3, MAGENTA,
    );
  } else if (t >= 0.8) {
    fb.textCentered(
      "TOP 50 SHARE $100 IN USDC - ENTRIES CLOSE WHEN THE CLOCK HITS ZERO",
      960, 952, 3, MUTED,
    );
  }

  // --- 9.5 s: the LOCKED stamp slams on and the board freezes ---
  // The stamp itself is drawn at full brightness (dim off) so it punches
  // through the dimmed board.
  if (t >= LOCK_T) {
    fb.dim = 0;
    // Stamp scale pops from ~1.45x down to 1x; draw it centred on the board.
    const s = 15 * lerp(1.45, 1, easeOutCubic((t - LOCK_T) / 0.18));
    const label = "LOCKED";
    const tw = textWidth(label, s);
    const th = 7 * s;
    const bx = 960 - tw / 2 - 44;
    const by = 540 - th / 2 - 44;
    fb.rect(bx, by, tw + 88, th + 88, MAGENTA);
    fb.outline(bx, by, tw + 88, th + 88, 8, WHITE);
    fb.text(label, 960 - tw / 2, 540 - th / 2, s, WHITE);
    fb.textCentered("BOARD FROZEN - NO MORE ENTRIES", 960, 540 + th / 2 + 66, 3, WHITE);
    if (t < LOCK_T + 0.12) {
      fb.outline(8, 8, W - 16, H - 16, 14, WHITE); // slam flash frame
    }
  }
}

// ---------------------------------------------------------------------------
// Render run: rasterize all 360 frames, then let ffmpeg assemble them with
// the voiceover, the brand badge and the referral end card.
//
// Card application (press kit, numbers used exactly):
//   - the transparent card is laid over the last 2.5 s of the clip;
//   - from that frame the clip blurs (sigma 28) and drops to ~0.35
//     saturation, easing in over 0.8 s (an xfade from the clean clip to the
//     blurred clip, offset 9.5 s, duration 0.8 s);
//   - the badge is on from frame 0 until the card starts, then off;
//   - once the field rests (T + 1.433 s = 10.933 s) the caret is covered with
//     a white box (x430 y692, 9x81) and the code is typed in JetBrains Mono
//     Bold 62 px, ink #191419, at x432, vertically centred on 733.
//   - the card is decoded with -c:v libvpx-vp9 BEFORE its input, or its
//     alpha channel is lost.
// ---------------------------------------------------------------------------

function render(): number {
  const framesDir = join(here, "frames-tmp");
  rmSync(framesDir, { recursive: true, force: true });
  mkdirSync(framesDir, { recursive: true });
  const fb = new Frame();
  for (let n = 0; n < FRAMES; n++) {
    drawFrame(fb, n / FPS);
    writePng(join(framesDir, `frame${String(n + 1).padStart(4, "0")}.png`), fb);
    if ((n + 1) % 60 === 0) console.log(`render: frame ${n + 1}/${FRAMES}`);
  }

  // ffmpeg assembly. Inputs: 0 = frames, 1 = badge (looped still),
  // 2 = referral card (offset to start at 9.5 s), 3 = voiceover.
  // The voiceover is loudness-normalised to -15 LUFS integrated (true peak
  // -1.5 dBFS) so the mix lands in the -16..-12.5 LUFS band.
  const codeY = 702; // fontsize 62 centred on the field centre (733)
  const filter =
    "[0:v]split[a][b];" +
    "[a]trim=0:10.3,setpts=PTS-STARTPTS[a1];" +
    "[b]trim=9.5:12,setpts=PTS-STARTPTS,gblur=sigma=28,hue=s=0.35[b1];" +
    "[a1][b1]xfade=transition=fade:duration=0.8:offset=9.5[xf];" +
    "[xf][1:v]overlay=0:0:enable='between(t,0,9.5)'[bg];" +
    "[bg][2:v]overlay=0:0:enable='between(t,9.5,12)'[card];" +
    `[card]drawbox=x=430:y=692:w=9:h=81:color=white:t=fill:enable='between(t,${LOCK_T + REST},12)',` +
    `drawtext=fontfile=${join(here, "assets", "JetBrainsMono-Bold.ttf")}:text='${REFERRAL_CODE}':fontsize=62:fontcolor=#191419:x=432:y=${codeY}:enable='between(t,${LOCK_T + REST},12)'[vout];` +
    "[3:a]atrim=0:12,asetpts=PTS-STARTPTS,loudnorm=I=-15:TP=-1.5:LRA=2:linear=true[aout]";
  const args = [
    "-y",
    "-framerate", String(FPS),
    "-i", join(framesDir, "frame%04d.png"),
    "-loop", "1",
    "-i", join(here, "assets", "makefun-badge-16x9.png"),
    "-itsoffset", String(LOCK_T),
    "-c:v", "libvpx-vp9",
    "-i", join(here, "assets", "makefun-card-16x9-transparent.webm"),
    "-i", join(here, "assets", "vo.wav"),
    "-filter_complex", filter,
    "-map", "[vout]",
    "-map", "[aout]",
    "-c:v", "libx264",
    "-crf", "18",
    "-pix_fmt", "yuv420p",
    "-r", String(FPS),
    "-c:a", "aac",
    "-b:a", "160k",
    "-t", String(DUR),
    "-movflags", "+faststart",
    join(here, "video.mp4"),
  ];
  const res = spawnSync("ffmpeg", args, { stdio: "inherit" });
  rmSync(framesDir, { recursive: true, force: true });
  if (res.error) {
    console.error(`render: failed to run ffmpeg: ${res.error.message}`);
    return 1;
  }
  if (res.status !== 0) {
    console.error(`render: ffmpeg exited with status ${res.status}`);
    return 1;
  }
  console.log(`render: wrote video.mp4 (${DUR}.0 s, ${W}x${H}, 30 fps)`);
  return 0;
}

// ---------------------------------------------------------------------------
// Entrypoint.
// ---------------------------------------------------------------------------

const args = process.argv.slice(2);
if (args.includes("--render")) {
  process.exitCode = render();
} else {
  process.exitCode = defaultRun();
}
