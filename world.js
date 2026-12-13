/* Padros'un dünyası: kodla çizilen küçük bir piksel dünya.
   Yürü, zıpla, ◆ topla; her durak aşağıdaki bir bölümü açar. Dış bağımlılık yok. */
(() => {
  "use strict";
  const root = document.documentElement;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  /* ───────── Sayfa davranışı ───────── */
  $("[data-year]").textContent = new Date().getFullYear();

  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let stored = null;
  try { stored = localStorage.getItem("plain"); } catch {}
  if (stored === null && reduced) root.classList.add("plain");

  const plainBtn = $("[data-plain-toggle]");
  const syncPlain = () => plainBtn.setAttribute("aria-pressed", String(root.classList.contains("plain")));
  plainBtn.addEventListener("click", () => {
    root.classList.toggle("plain");
    try { localStorage.setItem("plain", root.classList.contains("plain") ? "1" : "0"); } catch {}
    syncPlain();
    if (!root.classList.contains("plain")) start();
  });
  syncPlain();

  $$("[data-copy]").forEach((btn) => btn.addEventListener("click", async () => {
    const text = btn.parentElement.querySelector("[data-addr]").textContent.trim();
    try { await navigator.clipboard.writeText(text); btn.textContent = "Kopyalandı"; }
    catch { btn.textContent = "Seçip kopyala"; }
    setTimeout(() => { btn.textContent = "Kopyala"; }, 1600);
  }));

  const panels = $$("[data-panel]");
  const chips = $$("[data-go]");
  let current = "intro";
  function showPanel(id) {
    if (id === current) return;
    current = id;
    for (const p of panels) {
      const on = p.dataset.panel === id;
      p.classList.toggle("is-active", on);
      const v = p.querySelector("video");
      if (v) { if (on) v.play().catch(() => {}); else v.pause(); }
    }
    for (const c of chips) c.classList.toggle("is-current", c.dataset.go === id);
  }

  /* ───────── Dünya ───────── */
  const canvas = $("[data-world]");
  const ctx = canvas && canvas.getContext("2d");
  if (!ctx) return;

  const H = 180, GROUND = 150, WORLD = 1950;
  const SPEED = 78, RUN = 210, GRAVITY = 640, JUMP = 228;
  const C = {
    accent: "#e5484d", gold: "#f2c14e", ink: "#f2ede6", faint: "#7f766c",
    stone: "#b3a38a", stoneDark: "#857760", wood: "#6b4a2e", woodDark: "#4a3220",
  };

  let k = 2, viewW = 400, offY = 0, camX = 0, time = 0;
  function resize() {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
    // Ölçek hem yüksekliğe hem genişliğe bakar: dar ekranda dünya uzaklaşır.
    k = Math.max(1, Math.round(Math.min(canvas.height / H, canvas.width / 330)));
    while (k > 1 && canvas.height / k < H - 40) k--;
    viewW = canvas.width / k;
    offY = canvas.height / k - H; // artı: üstte fazladan gök, eksi: gökten kırpılır
    ctx.imageSmoothingEnabled = false;
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  // Deterministik gürültü
  const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const rect = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x - camX), Math.round(y), w, h); };
  const disc = (cx, cy, rad, c, shade) => {
    for (let dy = -rad; dy <= rad; dy++) {
      const w = Math.floor(Math.sqrt(rad * rad - dy * dy));
      rect(cx - w, cy + dy, w * 2, 1, c);
      if (shade) rect(cx + w - Math.ceil(w * 0.45), cy + dy, Math.ceil(w * 0.45), 1, shade);
    }
  };
  const text = (s, x, y, c, size = 6) => {
    ctx.font = `${size}px ui-monospace, "JetBrains Mono", Menlo, monospace`;
    ctx.textAlign = "center";
    ctx.fillStyle = c;
    ctx.fillText(s, Math.round(x - camX), y);
  };

  /* Duraklar */
  const STATIONS = [
    { id: "about", x: 250, label: "hakkımda", top: 58, draw: drawPillar },
    { id: "pwg", x: 470, label: "PWG", top: 66, draw: drawCastle },
    { id: "kozmo", x: 690, label: "KozMO", top: 80, draw: drawPlanet },
    { id: "maganda", x: 905, label: "Maganda", top: 52, draw: drawMoto },
    { id: "p3ge", x: 1120, label: "p3ge", top: 70, draw: drawCube },
    { id: "pmusic", x: 1335, label: "pmusic", top: 58, draw: drawRadio },
    { id: "support", x: 1550, label: "destek", top: 54, draw: drawCafe },
    { id: "contact", x: 1760, label: "iletişim", top: 52, draw: drawMailbox },
  ];
  const visited = new Set();

  const COINS = [
    [150, 10], [330, 30], [352, 30], [580, 12], [790, 34], [1010, 18], [1440, 30], [1860, 12],
  ].map(([x, dy], i) => ({ x, y: GROUND - 8 - dy, got: false, i }));

  const STARS = Array.from({ length: 140 }, (_, i) => ({
    x: hash(i) * 900, y: hash(i + 99) * (GROUND - 40), p: hash(i + 7) * 6.28, b: hash(i + 3),
  }));
  const FLIES = Array.from({ length: 14 }, (_, i) => ({ x: hash(i + 40) * WORLD, y: GROUND - 6 - hash(i + 50) * 30, p: hash(i + 60) * 6.28 }));
  const particles = [];
  let shooting = null;

  /* Gizli sırlar */
  const SECRETS = 5;
  const secrets = new Set();
  let padrosMode = false, eclipse = 0, edgeHold = 0, radioJumps = [], moonPos = { x: -99, y: -99 };
  const TOWER_COIN = { x: 485, y: GROUND - 84, got: false };
  // Kale duvarı ve kulesi üstüne çıkılabilir (tek yönlü platformlar).
  const PLATFORMS = [
    { x1: 448, x2: 478, y: GROUND - 33 },
    { x1: 478, x2: 492, y: GROUND - 52 },
  ];

  /* Oyuncu */
  const player = { x: 44, y: GROUND, vx: 0, vy: 0, ground: true, face: 1, walk: 0 };
  const keys = { left: false, right: false };
  let jumpQueued = false, target = null, targetId = null, moved = false;

  const P = { h: "#2a1d14", s: "#e2b48c", e: "#1a1310", b: "#3a2a1e", k: "#2f2f36", r: "#e5484d", j: "#3d5b8c", o: "#141210" };
  const BODY = [
    "..hhhh..",
    ".hhhhhh.",
    ".hhsses.",
    ".hsssss.",
    "..bbbs..",
    "..krkk..",
    ".kkkkkk.",
    "skkkkkks",
    "..kkkk..",
  ];
  const LEGS = {
    stand: ["..jjjj..", "..j..j..", "..o..o.."],
    a: ["..jjjj..", ".j....j.", ".o....o."],
    b: ["..jjjj..", "...jj...", "...oo..."],
    jump: ["..jjjj..", ".jj..jj.", ".o....o."],
  };

  function drawSprite(rows, x, y, face) {
    for (let ry = 0; ry < rows.length; ry++) {
      const row = rows[ry];
      for (let cx = 0; cx < 8; cx++) {
        const ch = row[face > 0 ? cx : 7 - cx];
        if (ch !== ".") rect(x + cx * 2, y + ry * 2, 2, 2, P[ch]);
      }
    }
  }

  /* ───────── Durak çizimleri ───────── */
  function drawPillar(x, on) {
    if (on) { ctx.globalAlpha = 0.22; rect(x - 30, GROUND + 1, 60, 3, C.stone); ctx.globalAlpha = 1; }
    rect(x - 6, GROUND - 46, 12, 46, C.stone);
    rect(x + 3, GROUND - 46, 3, 46, C.stoneDark);
    rect(x - 15, GROUND - 57, 30, 11, "#c2b297");
    rect(x - 15, GROUND - 48, 30, 2, C.stoneDark);
    // kabartma: kollar, kemer, tilki
    rect(x - 6, GROUND - 36, 8, 1, "#7b6d58");
    rect(x - 6, GROUND - 36, 1, 8, "#7b6d58");
    rect(x - 6, GROUND - 22, 12, 2, "#7b6d58");
    rect(x - 4, GROUND - 17, 6, 3, "#7b6d58");
    rect(x - 5, GROUND - 18, 1, 1, "#7b6d58");
    rect(x + 1, GROUND - 18, 1, 1, "#7b6d58");
  }

  function drawCastle(x, on) {
    const wall = "#58524d", dark = "#433e3a";
    if (on) { ctx.globalAlpha = 0.18; rect(x - 46, GROUND + 1, 92, 3, C.accent); ctx.globalAlpha = 1; }
    rect(x - 22, GROUND - 28, 44, 28, wall);
    for (let i = 0; i < 5; i++) rect(x - 22 + i * 9, GROUND - 33, 5, 5, wall);
    rect(x + 8, GROUND - 48, 14, 48, dark);
    for (let i = 0; i < 3; i++) rect(x + 8 + i * 5, GROUND - 52, 4, 4, dark);
    rect(x - 5, GROUND - 13, 10, 13, "#1a1513");
    rect(x - 4, GROUND - 14, 8, 1, "#1a1513");
    rect(x - 14, GROUND - 22, 3, 5, "#1a1513");
    rect(x + 13, GROUND - 38, 3, 5, on ? C.gold : "#1a1513");
    rect(x + 14, GROUND - 66, 1, 14, "#d8d2c8");
    for (let c = 0; c < 11; c++) {
      const off = Math.round(Math.sin(time * 6 - c * 0.7) * 1.3 * (c / 10));
      rect(x + 15 + c, GROUND - 66 + off, 1, 7, C.accent);
    }
  }

  function drawPlanet(x, on) {
    const cx = x, cy = GROUND - 50 + Math.round(Math.sin(time * 1.4) * 3);
    ctx.globalAlpha = on ? 0.16 : 0.07;
    rect(x - 4, cy, 8, GROUND - cy - 6, "#8f6fc6");
    ctx.globalAlpha = 1;
    rect(x - 9, GROUND - 6, 18, 6, C.stoneDark);
    rect(x - 7, GROUND - 8, 14, 2, C.stone);
    const ring = (front) => {
      for (let a = 0; a < 6.28; a += 0.05) {
        if ((Math.sin(a) > 0) !== front) continue;
        rect(cx + Math.cos(a) * 21, cy + Math.sin(a) * 5, 1, 1, C.gold);
      }
    };
    const moonA = time * 1.3, mx = cx + Math.cos(moonA) * 27, my = cy + Math.sin(moonA) * 10;
    if (Math.sin(moonA) < 0) rect(mx - 1, my - 1, 3, 3, "#d9d3e6");
    ring(false);
    disc(cx, cy, 11, "#8f6fc6", "#5d4690");
    rect(cx - 6, cy - 4, 3, 2, "#b39ae0");
    ring(true);
    if (Math.sin(moonA) >= 0) rect(mx - 1, my - 1, 3, 3, "#d9d3e6");
    for (let i = 0; i < 5; i++) {
      const tw = Math.sin(time * 3 + i * 2) > 0.3;
      if (tw) rect(cx - 30 + hash(i + 5) * 60, cy - 20 + hash(i + 8) * 40, 1, 1, "#e7dcff");
    }
  }

  function drawRadio(x, on) {
    rect(x - 12, GROUND - 38, 24, 3, "#4a352a");
    rect(x - 14, GROUND - 35, 28, 35, "#3b2a22");
    rect(x - 14, GROUND - 35, 28, 1, "#5a4234");
    rect(x - 10, GROUND - 31, 20, 9, "#10141c");
    for (let i = 0; i < 6; i++) {
      const v = on || reduced ? Math.sin(time * 9 + i * 1.7) * 0.5 + 0.5 : 0.15;
      const h = 1 + Math.floor(v * 7);
      rect(x - 9 + i * 3, GROUND - 23 - h, 2, h, i % 2 ? "#8aadf4" : "#c6a0f6");
    }
    rect(x - 10, GROUND - 19, 20, 14, "#2a1d17");
    for (let r = 0; r < 4; r++) rect(x - 8, GROUND - 17 + r * 3, 16, 1, "#4a352a");
    rect(x - 4, GROUND - 4, 2, 2, C.gold);
    rect(x + 2, GROUND - 4, 2, 2, "#8a7a6a");
    if (!on) return;
    for (let i = 0; i < 3; i++) {
      const ph = (time * 0.45 + i / 3) % 1;
      const nx = x + 10 + Math.sin(ph * 6 + i) * 6, ny = GROUND - 42 - ph * 34;
      ctx.globalAlpha = 1 - ph;
      rect(nx, ny, 3, 2, C.ink);
      rect(nx + 2, ny - 6, 1, 7, C.ink);
      rect(nx + 3, ny - 6, 2, 1, C.ink);
      ctx.globalAlpha = 1;
    }
  }

  // Maganda Motoriçe: alt neonlu motor; durakta gaz verir, egzozdan pat pat.
  function drawMoto(x, on) {
    const rev = on && !reduced ? Math.sin(time * 14) > 0.2 : false;
    const lift = on && !reduced ? Math.max(0, Math.sin(time * 1.6)) * 3 : 0;
    const neon = Math.sin(time * 4) > 0 ? "#ff3ea5" : "#41d6ff";
    ctx.globalAlpha = on ? 0.35 : 0.18;
    rect(x - 20, GROUND - 1, 40, 2, neon);
    ctx.globalAlpha = 1;
    const wheel = (cx, cy) => {
      disc(cx, cy, 7, "#1b1716");
      disc(cx, cy, 4, "#3a3330");
      const a = time * (on ? 12 : 0);
      rect(cx + Math.cos(a) * 3, cy + Math.sin(a) * 3, 1, 1, "#9a9089");
      rect(cx - 1, cy - 1, 2, 2, "#7a706a");
    };
    wheel(x - 13, GROUND - 7);
    wheel(x + 13, GROUND - 7 - lift);
    // gövde
    rect(x - 12, GROUND - 16, 22, 5, C.accent);
    rect(x - 6, GROUND - 21, 12, 5, C.accent);
    rect(x - 5, GROUND - 21, 10, 1, "#ff7a7e");
    rect(x - 14, GROUND - 19, 9, 3, "#2a2422");
    rect(x + 8, GROUND - 24 - lift, 2, 10, "#8a807a");
    rect(x + 7, GROUND - 26 - lift, 6, 2, "#cfc8be");
    rect(x + 11, GROUND - 19 - lift, 3, 3, C.gold);
    rect(x - 18, GROUND - 13, 7, 2, "#8a807a");
    // sürücü: kask ve gövde
    rect(x - 7, GROUND - 31, 8, 10, "#2d2a3a");
    rect(x - 6, GROUND - 38, 8, 7, "#111");
    rect(x - 2, GROUND - 36, 4, 3, "#41d6ff");
    rect(x + 1, GROUND - 29, 8, 2, "#2d2a3a");
    if (rev) {
      rect(x - 21, GROUND - 14, 3, 3, "#ffb347");
      rect(x - 23, GROUND - 13, 2, 1, C.gold);
    }
    if (!on) return;
    for (let i = 0; i < 3; i++) {
      const ph = (time * 0.8 + i / 3) % 1;
      ctx.globalAlpha = 0.5 * (1 - ph);
      rect(x - 22 - ph * 14, GROUND - 14 - ph * 8, 3, 3, "#9a9089");
      ctx.globalAlpha = 1;
    }
  }

  // p3ge: kaidenin üstünde dönen tel kafes küp; durakta hızlanır ve parlar.
  function drawCube(x, on) {
    rect(x - 12, GROUND - 6, 24, 6, C.stoneDark);
    rect(x - 10, GROUND - 8, 20, 2, C.stone);
    const cy = GROUND - 36 + Math.round(Math.sin(time * 1.6) * 2);
    const a = time * (on ? 1.6 : 0.5), b = 0.55;
    const V = [];
    for (const i of [-1, 1]) for (const j of [-1, 1]) for (const l of [-1, 1]) {
      let px = i * 11, py = j * 11, pz = l * 11;
      const x1 = px * Math.cos(a) - pz * Math.sin(a), z1 = px * Math.sin(a) + pz * Math.cos(a);
      const y2 = py * Math.cos(b) - z1 * Math.sin(b), z2 = py * Math.sin(b) + z1 * Math.cos(b);
      const f = 70 / (70 + z2);
      V.push([x + x1 * f, cy + y2 * f, z2]);
    }
    const line = (p, q, c) => {
      const n = Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])) | 0;
      for (let t = 0; t <= n; t++) rect(p[0] + (q[0] - p[0]) * t / n, p[1] + (q[1] - p[1]) * t / n, 1, 1, c);
    };
    if (on) { ctx.globalAlpha = 0.18; rect(x - 26, GROUND + 1, 52, 3, C.accent); ctx.globalAlpha = 1; }
    for (let i = 0; i < 8; i++) for (const m of [1, 2, 4]) {
      const j = i ^ m;
      if (j < i) continue;
      const back = V[i][2] + V[j][2] > 0;
      line(V[i], V[j], back ? "#5a4f48" : on ? C.accent : "#c9bfb4");
    }
    for (const v of V) if (v[2] <= 0) rect(v[0] - 1, v[1] - 1, 2, 2, on ? C.gold : C.ink);
  }

  function drawCafe(x, on) {
    rect(x - 19, GROUND - 32, 1, 14, "#8a7a6a");
    rect(x + 18, GROUND - 32, 1, 14, "#8a7a6a");
    for (let i = 0; i < 8; i++) rect(x - 21 + i * 5, GROUND - 37, 5, 6, i % 2 ? C.ink : C.accent);
    for (let i = 0; i < 8; i++) rect(x - 21 + i * 5 + 1, GROUND - 31, 3, 1, i % 2 ? C.ink : C.accent);
    rect(x - 19, GROUND - 20, 38, 13, C.wood);
    rect(x - 19, GROUND - 20, 38, 2, "#8a6440");
    rect(x - 12, GROUND - 6, 6, 6, "#1f1a17");
    rect(x + 6, GROUND - 6, 6, 6, "#1f1a17");
    rect(x - 10, GROUND - 4, 2, 2, "#5a504a");
    rect(x + 8, GROUND - 4, 2, 2, "#5a504a");
    rect(x - 5, GROUND - 27, 7, 7, C.ink);
    rect(x + 2, GROUND - 26, 2, 4, C.ink);
    rect(x - 4, GROUND - 26, 5, 1, "#6b4a2e");
    for (let i = 0; i < 3; i++) {
      const ph = (time * 0.6 + i / 3) % 1;
      ctx.globalAlpha = 0.6 * (1 - ph);
      rect(x - 3 + Math.sin(ph * 8 + i) * 2, GROUND - 29 - ph * 14, 1, 2, C.ink);
      ctx.globalAlpha = 1;
    }
    const w = Math.max(1, Math.round(Math.abs(Math.cos(time * 3)) * 7));
    const cy = GROUND - 50 + Math.round(Math.sin(time * 2) * 2);
    rect(x + 9 - w / 2, cy, w, 7, C.gold);
    if (w > 3) rect(x + 9 - w / 2 + 1, cy + 1, 1, 5, "#fff0b8");
    if (on) { ctx.globalAlpha = 0.22; rect(x - 30, GROUND + 1, 60, 3, C.gold); ctx.globalAlpha = 1; }
  }

  function drawMailbox(x, on) {
    rect(x - 1, GROUND - 24, 3, 24, "#5b4636");
    rect(x - 10, GROUND - 35, 20, 12, "#4a5d7a");
    rect(x - 9, GROUND - 36, 18, 1, "#4a5d7a");
    rect(x - 10, GROUND - 35, 20, 1, "#6a7f9e");
    rect(x - 6, GROUND - 30, 12, 1, "#1b2230");
    if (on) {
      rect(x + 10, GROUND - 44, 1, 12, "#cfc8be");
      rect(x + 11, GROUND - 44, 5, 4, C.accent);
      const bob = Math.round(Math.sin(time * 2.4) * 2);
      const ex = x - 4, ey = GROUND - 52 + bob;
      rect(ex, ey, 10, 7, C.ink);
      for (let i = 0; i < 4; i++) { rect(ex + i + 1, ey + i, 1, 1, "#b8afa4"); rect(ex + 8 - i, ey + i, 1, 1, "#b8afa4"); }
    } else {
      rect(x + 10, GROUND - 30, 8, 1, "#cfc8be");
      rect(x + 15, GROUND - 31, 3, 3, C.accent);
    }
  }

  function drawSignpost(x) {
    rect(x, GROUND - 22, 2, 22, C.woodDark);
    rect(x - 16, GROUND - 30, 36, 11, C.wood);
    rect(x - 16, GROUND - 30, 36, 1, "#8a6440");
    rect(x + 20, GROUND - 28, 2, 7, C.wood);
    rect(x + 22, GROUND - 26, 2, 3, C.wood);
    text("dünya →", x + 2, GROUND - 22, C.ink, 6);
  }

  function drawEnd(x) {
    for (let i = 0; i < 5; i++) rect(x + i * 8, GROUND - 14, 2, 14, C.woodDark);
    rect(x - 2, GROUND - 11, 38, 2, C.wood);
    rect(x - 2, GROUND - 5, 38, 2, C.wood);
    text("son", x + 16, GROUND - 20, C.faint, 6);
  }

  /* ───────── Arka plan ───────── */
  function hills(par, base, amp, freq, color, seed) {
    ctx.fillStyle = color;
    const off = camX * par;
    for (let sx = 0; sx < viewW + 2; sx += 2) {
      const wx = sx + off;
      const h = Math.sin(wx * freq + seed) * amp + Math.sin(wx * freq * 2.3 + seed * 2) * amp * 0.45 + Math.sin(wx * freq * 0.37) * amp * 0.8;
      const y = Math.round(base - h);
      ctx.fillRect(sx, y, 2, GROUND - y);
    }
  }

  function background() {
    const g = ctx.createLinearGradient(0, -offY, 0, GROUND);
    g.addColorStop(0, "#0b0908");
    g.addColorStop(1, "#21170f");
    ctx.fillStyle = g;
    ctx.fillRect(0, -offY - 1, viewW, H + offY + 2);
    for (const s of STARS) {
      const sx = ((s.x - camX * 0.08) % 900 + 900) % 900;
      if (sx > viewW) continue;
      const a = 0.35 + 0.65 * (reduced ? 0.7 : Math.sin(time * (1 + s.b * 2) + s.p) * 0.5 + 0.5);
      ctx.globalAlpha = a * (0.4 + s.b * 0.6);
      ctx.fillStyle = s.b > 0.93 ? "#ffd9a8" : "#f2ede6";
      ctx.fillRect(Math.round(sx), Math.round(s.y * (GROUND - 40 + offY) / (GROUND - 40) - offY), 1, 1);
    }
    ctx.globalAlpha = 1;
    // ay
    const mx = Math.round(viewW * 0.78 - camX * 0.03), my = Math.round(30 - offY * 0.6);
    ctx.globalAlpha = 0.05; ctx.fillStyle = "#f3e6cf";
    ctx.beginPath(); ctx.arc(mx, my, 15, 0, 7); ctx.fill();
    ctx.globalAlpha = 1;
    const saveCam = camX; camX = 0;
    disc(mx, my, 9, eclipse > 0 ? "#b3583e" : "#efe3cc", eclipse > 0 ? "#8a3a2a" : "#d4c5aa");
    rect(mx - 4, my - 3, 2, 2, "#d4c5aa"); rect(mx + 1, my + 3, 3, 2, "#d4c5aa");
    if (eclipse > 0) {
      // Dünya'nın yuvarlak gölgesi ayın üstünden geçer.
      eclipse = Math.max(0, eclipse - 0.016 / 6);
      const sx = mx + 30 - (1 - eclipse) * 60;
      ctx.save(); ctx.beginPath(); ctx.arc(mx, my, 9.5, 0, 7); ctx.clip();
      ctx.globalAlpha = 0.85; disc(Math.round(sx), my, 12, "#120c0a");
      ctx.restore(); ctx.globalAlpha = 1;
    }
    moonPos = { x: mx, y: my };
    camX = saveCam;
    // kayan yıldız
    if (!reduced && !shooting && Math.random() < 0.0025) shooting = { x: Math.random() * viewW, y: 10 + Math.random() * 40, t: 0 };
    if (shooting) {
      shooting.t += 0.016;
      for (let i = 0; i < 10; i++) {
        ctx.globalAlpha = (1 - i / 10) * (1 - shooting.t);
        ctx.fillStyle = C.ink;
        ctx.fillRect(Math.round(shooting.x + shooting.t * 160 - i * 2), Math.round(shooting.y + shooting.t * 60 - i * 0.75), 1, 1);
      }
      ctx.globalAlpha = 1;
      if (shooting.t >= 1) shooting = null;
    }
    hills(0.2, GROUND - 34, 10, 0.012, "#17110d", 1.7);
    hills(0.45, GROUND - 14, 9, 0.02, "#1d1611", 4.2);
  }

  function ground() {
    ctx.fillStyle = "#120e0b";
    ctx.fillRect(0, GROUND, viewW, H - GROUND + 4);
    ctx.fillStyle = "#3a2e25";
    ctx.fillRect(0, GROUND, viewW, 1);
    const start = Math.floor(camX / 6);
    for (let i = start; i < start + viewW / 6 + 2; i++) {
      const h = hash(i);
      if (h > 0.62) rect(i * 6, GROUND + 3 + Math.floor(hash(i + 0.5) * 24), h > 0.9 ? 2 : 1, 1, "#2b221b");
      if (h < 0.12) rect(i * 6, GROUND - 2, 1, 2, "#3b3a26");
      if (h < 0.05) rect(i * 6 + 2, GROUND - 3, 1, 3, "#3b3a26");
    }
  }

  /* ───────── Mantık ───────── */
  const hudCoins = $("[data-hud-coins]"), hudVisits = $("[data-hud-visits]"), toast = $("[data-toast]"), hint = $("[data-hint]");
  let toastTimer = 0;
  function say(html, ms = 3600) {
    toast.innerHTML = html;
    toast.hidden = false;
    toast.style.animation = "none"; void toast.offsetWidth; toast.style.animation = "";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, ms);
  }
  function hud() {
    const got = COINS.filter((c) => c.got).length;
    hudCoins.textContent = `◆ ${got}/${COINS.length}`;
    hudVisits.textContent = `keşif ${visited.size}/${STATIONS.length}`;
  }

  const hudSecrets = $("[data-hud-secrets]");
  function secret(id, msg) {
    if (secrets.has(id)) return;
    secrets.add(id);
    hudSecrets.hidden = false;
    hudSecrets.textContent = `✦ ${secrets.size}/${SECRETS}`;
    burst(player.x, player.y - 14, "#c6a0f6", 14);
    const tail = secrets.size === SECRETS ? " · Bütün sırları buldun. Saygılar." : "";
    say(`✦ Sır ${secrets.size}/${SECRETS}: ${msg}${tail}`, 7000);
  }

  // Kodla çalınan kısa bir hicaz ezgisi (WebAudio, kare dalga).
  function playHicaz() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ac = new AC();
    const D = 293.66, r = (n) => D * Math.pow(2, n / 12);
    // re mi♭ fa♯ sol la si♭ do re: hicaz dizisi
    const notes = [0, 1, 4, 5, 7, 5, 4, 1, 0, -2, 0, 1, 4, 1, 0, 0];
    const lens = [1, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 1, 1, 2, 2];
    let t = ac.currentTime + 0.05;
    notes.forEach((n, i) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = "square"; o.frequency.value = r(n);
      const len = lens[i] * 0.16;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.045, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len * 0.95);
      o.connect(g).connect(ac.destination);
      o.start(t); o.stop(t + len);
      t += len;
    });
    setTimeout(() => ac.close(), (t - ac.currentTime + 0.3) * 1000);
  }

  function burst(x, y, color, n = 8) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28;
      particles.push({ x, y, vx: Math.cos(a) * 40, vy: Math.sin(a) * 40 - 30, life: 0.6, color });
    }
  }

  let active = null, endNoted = false;
  function update(dt) {
    let dir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    let speed = padrosMode ? SPEED * 1.6 : SPEED;
    if (dir !== 0) target = targetId = null;
    else if (target !== null) {
      const d = target - player.x;
      if (Math.abs(d) < 3) target = targetId = null;
      else { dir = Math.sign(d); speed = Math.min(RUN, 40 + Math.abs(d) * 2.2); }
    }
    player.vx = dir * speed;
    if (dir) { player.face = dir; if (!moved) { moved = true; hint.classList.add("gone"); } }
    if (jumpQueued && player.ground) {
      player.vy = -JUMP; player.ground = false;
      if (active && active.id === "pmusic") {
        const now = time;
        radioJumps = radioJumps.filter((t) => now - t < 2.5).concat(now);
        if (radioJumps.length >= 3 && !secrets.has("radio")) {
          playHicaz();
          secret("radio", "Radyo çaldı: kodla bestelenmiş bir hicaz.");
        }
      }
      if (!moved) { moved = true; hint.classList.add("gone"); }
    }
    jumpQueued = false;
    player.vy += GRAVITY * dt;
    player.x = Math.max(10, Math.min(WORLD - 10, player.x + player.vx * dt));
    const prevY = player.y;
    player.y += player.vy * dt;
    if (player.vy >= 0) {
      for (const p of PLATFORMS) {
        if (player.x > p.x1 - 3 && player.x < p.x2 + 3 && prevY <= p.y + 0.5 && player.y >= p.y) {
          player.y = p.y; player.vy = 0; player.ground = true;
        }
      }
    }
    if (player.ground && player.y < GROUND && player.vy === 0) {
      const on = PLATFORMS.some((p) => Math.abs(player.y - p.y) < 0.6 && player.x > p.x1 - 3 && player.x < p.x2 + 3);
      if (!on) player.ground = false;
    }
    if (padrosMode && player.vx && Math.random() < 0.5) {
      particles.push({ x: player.x - player.face * 6, y: player.y - 8 - Math.random() * 10, vx: -player.face * 10, vy: -8, life: 0.5, color: Math.random() < 0.5 ? C.accent : C.gold });
    }
    // Dünyanın başında ısrar etmek
    edgeHold = player.x <= 11 && keys.left ? edgeHold + dt : 0;
    if (edgeHold > 1.6) secret("edge", "Daha ötesi yok. Aristoteles de evrenin sonlu olduğunu, dışında yer bile olmadığını söylerdi.");
    if (!TOWER_COIN.got && Math.abs(player.x - TOWER_COIN.x) < 9 && TOWER_COIN.y > player.y - 26 && TOWER_COIN.y < player.y + 2) {
      TOWER_COIN.got = true;
      burst(TOWER_COIN.x, TOWER_COIN.y, "#c6a0f6", 14);
      secret("tower", "Kale fethedildi. PWG'de de her şey böyle tek bir kuleyle başlar.");
    }
    if (player.y >= GROUND) {
      if (player.vy > 120) burst(player.x, GROUND - 1, "#5a4a3e", 6);
      player.y = GROUND; player.vy = 0; player.ground = true;
    }
    player.walk = player.vx && player.ground ? player.walk + dt * Math.abs(player.vx) / 9 : 0;

    for (const c of COINS) {
      if (c.got) continue;
      if (Math.abs(player.x - c.x) < 9 && c.y > player.y - 26 && c.y < player.y + 2) {
        c.got = true;
        burst(c.x, c.y, C.gold, 10);
        particles.push({ x: c.x, y: c.y - 6, vx: 0, vy: -25, life: 0.9, label: "+1" });
        hud();
        if (COINS.every((q) => q.got)) say('◆ 8/8: bir kahveye yetti! <a href="#destek" data-goto="support">Destek →</a>', 6000);
      }
    }

    let near = null;
    for (const s of STATIONS) if (Math.abs(player.x - s.x) < 36) near = s;
    // Otomatik yürürken yoldaki duraklar paneli ele geçirmesin.
    if (targetId && near && near.id !== targetId) near = null;
    if (near !== active) {
      active = near;
      if (near) {
        showPanel(near.id);
        if (!visited.has(near.id)) {
          visited.add(near.id);
          burst(near.x, GROUND - near.top, C.accent, 10);
          chips.find((c) => c.dataset.go === near.id)?.classList.add("visited");
          hud();
          if (visited.size === STATIONS.length) say("Bütün dünyayı gezdin. Uğradığın için teşekkürler!", 5000);
        }
      }
    }
    if (!endNoted && player.x > WORLD - 70) { endNoted = true; say("Dünyanın sonu. Geri dönüp ◆ toplamaya devam!"); }

    for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.label ? 0 : 140) * dt; p.life -= dt; }
    for (let i = particles.length - 1; i >= 0; i--) if (particles[i].life <= 0) particles.splice(i, 1);

    const want = viewW >= WORLD ? (WORLD - viewW) / 2 : Math.max(0, Math.min(WORLD - viewW, player.x - viewW * 0.42));
    camX += (want - camX) * Math.min(1, dt * 5);
  }

  function draw() {
    ctx.setTransform(k, 0, 0, k, 0, Math.round(offY * k));
    const realCam = camX;
    camX = Math.round(camX);
    background();
    ground();
    drawSignpost(108);
    drawEnd(WORLD - 44);
    for (const s of STATIONS) {
      const on = s === active;
      s.draw(s.x, on);
      const ly = GROUND - s.top - 6;
      text(s.label, s.x, ly, on ? C.accent : visited.has(s.id) ? "#b9a77f" : C.faint, 7);
      if (!visited.has(s.id)) {
        const b = Math.round(Math.sin(time * 4 + s.x) * 1.5);
        rect(s.x - 2, ly - 12 + b, 5, 1, C.accent);
        rect(s.x - 1, ly - 11 + b, 3, 1, C.accent);
        rect(s.x, ly - 10 + b, 1, 1, C.accent);
      }
    }
    for (const f of FLIES) {
      const fx = f.x + Math.sin(time * 0.6 + f.p) * 10, fy = f.y + Math.sin(time * 1.1 + f.p * 2) * 4;
      ctx.globalAlpha = Math.max(0, Math.sin(time * 2 + f.p)) * 0.8;
      rect(fx, fy, 1, 1, "#e9f28a");
    }
    ctx.globalAlpha = 1;
    for (const c of COINS) {
      if (c.got) continue;
      const w = Math.max(1, Math.round(Math.abs(Math.cos(time * 4 + c.i)) * 5));
      const cy = c.y + Math.round(Math.sin(time * 3 + c.i) * 1.5);
      rect(c.x - w / 2, cy - 3, w, 6, C.gold);
      if (w > 2) rect(c.x - w / 2 + 1, cy - 2, 1, 4, "#fff0b8");
    }
    if (!TOWER_COIN.got) {
      const w = Math.max(1, Math.round(Math.abs(Math.cos(time * 5)) * 5));
      const cy = TOWER_COIN.y + Math.round(Math.sin(time * 3) * 1.5);
      rect(TOWER_COIN.x - w / 2, cy - 3, w, 6, "#c6a0f6");
      if (w > 2) rect(TOWER_COIN.x - w / 2 + 1, cy - 2, 1, 4, "#f1e6ff");
    }
    // oyuncu
    const air = GROUND - player.y;
    ctx.globalAlpha = Math.max(0.12, 0.45 - air / 90);
    rect(player.x - 6 + Math.min(3, air / 12), GROUND + 1, 12 - Math.min(6, air / 6), 2, "#000");
    ctx.globalAlpha = 1;
    const legs = !player.ground ? LEGS.jump : player.vx ? (Math.floor(player.walk) % 2 ? LEGS.a : LEGS.b) : LEGS.stand;
    const bobY = player.vx && player.ground && Math.floor(player.walk) % 2 ? -1 : 0;
    if (padrosMode) {
      for (let i = 0; i < 6; i++) {
        const fl = Math.round(Math.sin(time * 14 + i * 0.9) * (player.vx ? 1.5 : 0.5));
        rect(player.x - player.face * (4 + i * 2) - 1, player.y - 14 + bobY + i + fl, 2, 9 - i, C.accent);
      }
    }
    drawSprite(BODY, player.x - 8, player.y - 24 + bobY, player.face);
    if (padrosMode) { rect(player.x - 4, player.y - 27 + bobY, 8, 2, C.gold); rect(player.x - 4, player.y - 29 + bobY, 2, 2, C.gold); rect(player.x - 1, player.y - 30 + bobY, 2, 3, C.gold); rect(player.x + 2, player.y - 29 + bobY, 2, 2, C.gold); }
    drawSprite(legs, player.x - 8, player.y - 6, player.face);
    for (const p of particles) {
      ctx.globalAlpha = Math.min(1, p.life * 2);
      if (p.label) text(p.label, p.x, p.y, C.gold, 7);
      else rect(p.x, p.y, 1, 1, p.color);
    }
    ctx.globalAlpha = 1;
    camX = realCam;
  }

  /* ───────── Girdi ───────── */
  const stage = $("[data-stage]");
  const inView = () => { const r = stage.getBoundingClientRect(); return r.bottom > 40 && r.top < innerHeight - 40; };
  const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
  const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "KeyB", "KeyA"];
  let konami = 0;
  addEventListener("keydown", (e) => {
    if (root.classList.contains("plain") || typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    const code = e.code;
    konami = code === KONAMI[konami] ? konami + 1 : code === KONAMI[0] ? 1 : 0;
    if (konami === KONAMI.length) {
      konami = 0;
      padrosMode = !padrosMode;
      if (padrosMode) secret("konami", "Padros modu: pelerin, taç ve biraz daha hız.");
      else say("Padros modu kapandı.");
    }
    if (code === "ArrowDown") e.preventDefault();
    if (code === "ArrowLeft" || code === "KeyA") { keys.left = true; e.preventDefault(); }
    else if (code === "ArrowRight" || code === "KeyD") { keys.right = true; e.preventDefault(); }
    else if ((code === "Space" || code === "ArrowUp" || code === "KeyW") && inView() && e.target.tagName !== "BUTTON" && e.target.tagName !== "A") {
      jumpQueued = true; e.preventDefault();
    }
  });
  addEventListener("keyup", (e) => {
    if (e.code === "ArrowLeft" || e.code === "KeyA") keys.left = false;
    if (e.code === "ArrowRight" || e.code === "KeyD") keys.right = false;
  });
  addEventListener("blur", () => { keys.left = keys.right = false; });

  for (const b of $$("[data-touch]")) {
    const kind = b.dataset.touch;
    const down = (e) => { e.preventDefault(); if (kind === "jump") jumpQueued = true; else keys[kind] = true; };
    const up = () => { if (kind !== "jump") keys[kind] = false; };
    b.addEventListener("pointerdown", down);
    for (const ev of ["pointerup", "pointerleave", "pointercancel"]) b.addEventListener(ev, up);
  }

  canvas.addEventListener("click", (e) => {
    const r = canvas.getBoundingClientRect();
    const lx = ((e.clientX - r.left) / r.width) * viewW;
    const ly = ((e.clientY - r.top) / r.height) * (H + offY) - offY;
    if (Math.hypot(lx - moonPos.x, ly - moonPos.y) < 14) {
      if (eclipse <= 0) eclipse = 1;
      secret("moon", "Ay tutulması. Aristoteles, Dünya'nın yuvarlak olduğunu ayın üstüne düşen bu kavisli gölgeden çıkardı.");
      return;
    }
    const wx = lx + camX;
    const hit = STATIONS.find((s) => Math.abs(s.x - wx) < 30);
    target = hit ? hit.x : Math.max(10, Math.min(WORLD - 10, wx));
    targetId = hit ? hit.id : null;
    if (hit) showPanel(hit.id);
  });

  function goTo(id) {
    const s = STATIONS.find((q) => q.id === id);
    if (!s) return;
    if (root.classList.contains("plain")) { document.getElementById(panels.find((p) => p.dataset.panel === id).id)?.scrollIntoView(); return; }
    target = s.x;
    targetId = id;
    showPanel(id);
  }
  for (const c of chips) c.addEventListener("click", () => goTo(c.dataset.go));
  // Bildirimdeki ve paneldeki [data-goto] bağlantıları durağa yürütür; düz görünümde normal çapa.
  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-goto]");
    if (!a || root.classList.contains("plain")) return;
    e.preventDefault();
    goTo(a.dataset.goto);
    stage.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  });

  /* ───────── Döngü ───────── */
  let running = false, last = 0, visible = true;
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) start(); }).observe(stage);
  function frame(now) {
    if (!visible || document.hidden || root.classList.contains("plain")) { running = false; return; }
    const dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    time += dt;
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }
  function start() {
    if (running || root.classList.contains("plain")) return;
    running = true;
    last = performance.now();
    requestAnimationFrame(frame);
  }
  document.addEventListener("visibilitychange", start);
  hud();
  camX = 0;
  start();
  console.log("%c✦ padros", "color:#e5484d;font:bold 16px monospace", "\nKaynağa bakan bulur: bu dünyada 5 sır var. İpucu: kuleler tırmanmak, ay ise bakmak içindir.");
})();
