(() => {
  "use strict";

  const celebration = document.getElementById("celebration");
  const canvas = document.getElementById("fireworks");
  const ctx = canvas.getContext("2d", { alpha: true });
  const igniteButton = document.getElementById("ignite");
  const message = document.getElementById("message");
  const hint = document.getElementById("hint");
  const controls = document.getElementById("controls");
  const btnLaunch = document.getElementById("btnLaunch");
  const btnSalvo = document.getElementById("btnSalvo");
  const btnWish = document.getElementById("btnWish");
  const shellSelect = document.getElementById("shellType");
  const btnAuto = document.getElementById("btnAuto");
  const btnSound = document.getElementById("btnSound");
  const btnZen = document.getElementById("btnZen");
  const btnZenRestore = document.getElementById("btnZenRestore");

  const countdownPill = document.getElementById("countdownPill");
  const cdLabel = document.getElementById("cdLabel");
  const cdTime = document.getElementById("cdTime");
  const btnCountdown = document.getElementById("btnCountdown");
  const countdownStage = document.getElementById("countdownStage");
  const countdownNum = document.getElementById("countdownNum");

  const greetingTitle = document.getElementById("greetingTitle");
  const wishPopover = document.getElementById("wishPopover");
  const wishInput = document.getElementById("wishInput");
  const btnWishClose = document.getElementById("btnWishClose");
  const btnCopyLink = document.getElementById("btnCopyLink");

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const RAW_PALETTES = [
    ["#ffbe0b", "#fff5cc", "#ff006e", "#00e5ff"], // Festival Gold, Magenta & Cyan
    ["#00f5d4", "#e6fffb", "#7b2cbf", "#ffbe0b"], // Aurora Teal, Violet & Gold
    ["#ff4d6d", "#ffe5ec", "#ff9f1c", "#4cc9f0"], // Berry Rose, Tangerine & Sky
    ["#8338ec", "#f2e8ff", "#3a86ff", "#ff006e"], // Neon Violet, Electric Blue & Pink
    ["#ff6b35", "#fff0d6", "#ffbe0b", "#ff2a85"], // Sunset Coral, Amber & Hot Pink
    ["#2ec4b6", "#e0fbfc", "#ff595e", "#ffd166"], // Tropical Mint, Crimson & Gold
    ["#4cc9f0", "#e8faff", "#f72585", "#b5179e"], // Cyberpunk Aqua, Magenta & Plum
    ["#ffd166", "#fff8db", "#06d6a0", "#ef476f"], // Carnival Gold, Emerald & Coral
    ["#a855f7", "#f5ecff", "#22d3ee", "#fbbf24"], // Orchid, Cyan & Sunburst
    ["#ff3b30", "#ffe4e1", "#ffd60a", "#30d158"]  // Ruby, Lemon & Emerald
  ];

  const PALETTES = RAW_PALETTES.map((hexList) => ({
    hex: hexList,
    rgb: hexList.map(hexToRgb)
  }));

  const SHELL_TYPES = ["chrysanthemum", "willow", "ring", "crossette", "heart"];
  const MAX_PARTICLES = 1500;
  const MAX_SMOKE = 110;
  const INTERCEPT_RADIUS = 38;
  const MOTION_SPEED = 0.58; // Lower = slower, more graceful fireworks motion

  let width = 0;
  let height = 0;
  let dpr = 1;
  let horizonY = 0;
  let waterHeight = 84;

  // Reusable low-res offscreen canvas for smooth, fast harbor water reflections
  const mirrorCanvas = document.createElement("canvas");
  const mirrorCtx = mirrorCanvas.getContext("2d");

  let started = false;
  let autoShow = true;
  let soundEnabled = true;
  let zenMode = false;
  let selectedShell = "auto";
  let igniteHovered = false;
  let hintTimer = 0;
  let hintDismissed = false;
  let customGreeting = "HAPPY NEW YEAR";
  let shakeIntensity = 0;

  // Countdown state
  const TARGET_MIDNIGHT = new Date(2027, 0, 1, 0, 0, 0).getTime();
  let midnightTriggered = false;
  let manualCountdownTimer = 0;
  let manualCountdownActive = false;
  let lastCountdownShown = -1;

  // Load optional personalized message from URL (?msg=...)
  try {
    const params = new URLSearchParams(window.location.search);
    const paramMsg = params.get("msg");
    if (paramMsg) {
      const cleaned = paramMsg.replace(/\s+/g, " ").trim().slice(0, 28);
      if (cleaned) {
        customGreeting = cleaned.toUpperCase();
        greetingTitle.textContent = customGreeting;
        wishInput.value = customGreeting;
      }
    }
  } catch {
    // Ignore malformed query strings
  }

  let nextLaunch = 0;
  let nextShootingStar = 0;
  let firstBurstAt = 0;
  let year2027Fired = false;
  let year2027Revealed = false;
  let salvoCooldown = 0;
  let interceptCombo = 0;
  let lastInterceptAt = 0;

  const rockets = [];
  const particles = [];
  const smokePuffs = [];
  const rings = [];
  const flashes = [];
  const floatingTexts = [];
  const textSparks = [];
  const targetReticles = [];
  const pointerTrails = [];
  const stars = [];
  const shootingStars = [];
  const skyline = [];

  const skyFlash = { r: 255, g: 205, b: 140, alpha: 0 };

  // Cinematic virtual camera — locks onto the opening skyrocket, then pulls back on boom
  const camera = {
    x: 0,
    y: 0,
    zoom: 1,
    targetX: 0,
    targetY: 0,
    targetZoom: 1,
    focusRocket: null,
    vignette: 0,
    targetVignette: 0,
    pullbackUntil: 0
  };

  const drag = {
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    currX: 0,
    currY: 0,
    startTime: 0,
    moved: false,
    paletteIndex: 0
  };

  let lastPointerMove = { x: 0, y: 0, time: 0 };

  // ——— Audio Engine (Web Audio API, zero external assets) ———
  let audioCtx = null;
  let noiseBuffer = null;

  function ensureAudio() {
    if (!soundEnabled) return null;
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        audioCtx = new AC();
        const sampleRate = audioCtx.sampleRate;
        const length = sampleRate * 1.4;
        noiseBuffer = audioCtx.createBuffer(1, length, sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
          data[i] = Math.random() * 2 - 1;
        }
      } catch {
        return null;
      }
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playLaunchSound(isPrimary = false) {
    const ac = ensureAudio();
    if (!ac || !noiseBuffer) return;
    const now = ac.currentTime;

    const src = ac.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = ac.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(isPrimary ? 520 : 780, now);
    filter.frequency.exponentialRampToValueAtTime(isPrimary ? 1800 : 1900, now + (isPrimary ? 0.55 : 0.25));
    filter.Q.value = 1.6;

    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(isPrimary ? 0.14 : 0.055, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + (isPrimary ? 0.65 : 0.34));

    src.connect(filter).connect(gain).connect(ac.destination);
    src.start(now);
    src.stop(now + (isPrimary ? 0.7 : 0.38));

    if (isPrimary) {
      const osc = ac.createOscillator();
      const oGain = ac.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(920, now + 7.2);
      oGain.gain.setValueAtTime(0.0008, now);
      oGain.gain.linearRampToValueAtTime(0.022, now + 1.0);
      oGain.gain.linearRampToValueAtTime(0.018, now + 7.0);
      oGain.gain.exponentialRampToValueAtTime(0.0005, now + 7.6);
      osc.connect(oGain).connect(ac.destination);
      osc.start(now);
      osc.stop(now + 7.7);
    }
  }

  function playBurstSound(intensity = 1, shellType = "chrysanthemum") {
    const ac = ensureAudio();
    if (!ac || !noiseBuffer) return;
    const now = ac.currentTime;
    const vol = Math.min(0.28, 0.095 * intensity);

    // Deep boom body
    const osc = ac.createOscillator();
    const oGain = ac.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(118 + Math.random() * 26, now);
    osc.frequency.exponentialRampToValueAtTime(30, now + 0.42);
    oGain.gain.setValueAtTime(vol * 0.85, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
    osc.connect(oGain).connect(ac.destination);
    osc.start(now);
    osc.stop(now + 0.48);

    // Airy explosion crack
    const noise = ac.createBufferSource();
    noise.buffer = noiseBuffer;
    const lp = ac.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(1450 + intensity * 500, now);
    lp.frequency.exponentialRampToValueAtTime(220, now + 0.85);
    const nGain = ac.createGain();
    nGain.gain.setValueAtTime(vol, now);
    nGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.9 + intensity * 0.16);
    noise.connect(lp).connect(nGain).connect(ac.destination);
    noise.start(now);
    noise.stop(now + 1.1 + intensity * 0.16);

    // Subtle shimmer crackles + distant post-boom texture for willow / crossette / big shells
    if (shellType === "crossette" || shellType === "willow" || intensity > 1.25) {
      const cracks = shellType === "crossette" ? 5 : intensity > 1.45 ? 6 : 3;
      for (let i = 0; i < cracks; i++) {
        const delay = 0.24 + i * 0.1 + Math.random() * 0.12;
        const cSrc = ac.createBufferSource();
        cSrc.buffer = noiseBuffer;
        const hp = ac.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = 2400 + Math.random() * 1800;
        const cGain = ac.createGain();
        cGain.gain.setValueAtTime(0.0001, now + delay);
        cGain.gain.linearRampToValueAtTime(0.028 * intensity, now + delay + 0.009);
        cGain.gain.exponentialRampToValueAtTime(0.0005, now + delay + 0.095);
        cSrc.connect(hp).connect(cGain).connect(ac.destination);
        cSrc.start(now + delay);
        cSrc.stop(now + delay + 0.11);
      }
    }
  }

  function playTickSound(finalBeat = false) {
    const ac = ensureAudio();
    if (!ac) return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(finalBeat ? 880 : 620, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(finalBeat ? 0.065 : 0.04, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.16);
    osc.connect(gain).connect(ac.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  function playChimeSound(combo = 1) {
    const ac = ensureAudio();
    if (!ac) return;
    const now = ac.currentTime;
    const base = 523.25 * Math.pow(1.06, Math.min(combo - 1, 7)); // C5 rising
    [1, 1.25, 1.5].forEach((ratio, idx) => {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(base * ratio, now + idx * 0.04);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.04);
      gain.gain.linearRampToValueAtTime(0.045, now + idx * 0.04 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + idx * 0.04 + 0.55);
      osc.connect(gain).connect(ac.destination);
      osc.start(now + idx * 0.04);
      osc.stop(now + idx * 0.04 + 0.6);
    });
  }

  // ——— Helpers ———
  function hexToRgb(hex) {
    const num = parseInt(hex.slice(1), 16);
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
  }

  function random(min, max) {
    return min + Math.random() * (max - min);
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function pickShellType() {
    if (selectedShell !== "auto") return selectedShell;
    const r = Math.random();
    if (r < 0.34) return "chrysanthemum";
    if (r < 0.56) return "willow";
    if (r < 0.74) return "ring";
    if (r < 0.90) return "crossette";
    return "heart";
  }

  function pushParticle(p) {
    if (particles.length >= MAX_PARTICLES) {
      particles.shift();
    }
    particles.push(p);
  }

  function pushSmoke(x, y, vx, vy, radius, life, color) {
    if (reducedMotion.matches) return;
    if (smokePuffs.length >= MAX_SMOKE) smokePuffs.shift();
    smokePuffs.push({ x, y, vx, vy, radius, age: 0, life, color });
  }

  function hideHint() {
    if (hintDismissed) return;
    hintDismissed = true;
    window.clearTimeout(hintTimer);
    hint.classList.remove("is-visible");
    hint.setAttribute("aria-hidden", "true");
  }

  function getCurvePoint(p0x, p0y, cx, cy, p1x, p1y, t) {
    const inv = 1 - t;
    return {
      x: inv * inv * p0x + 2 * inv * t * cx + t * t * p1x,
      y: inv * inv * p0y + 2 * inv * t * cy + t * t * p1y
    };
  }

  function computeLaunchCurve(targetX, targetY, customStartX, customStartY) {
    const startX = customStartX == null
      ? clamp(targetX + random(-width * 0.14, width * 0.14), width * 0.08, width * 0.92)
      : customStartX;
    const startY = customStartY == null ? horizonY + 12 : customStartY;
    const horizontalDelta = targetX - startX;
    const ctrlX = startX + horizontalDelta * 0.35;
    const ctrlY = Math.min(startY, targetY) - Math.max(40, Math.abs(horizontalDelta) * 0.18);
    return { startX, startY, ctrlX, ctrlY, targetX, targetY };
  }

  // ——— Scene Generation ———
  function buildSkyline() {
    skyline.length = 0;
    const baseHeight = clamp(height * 0.095, 42, 92);
    let x = -10;
    const center = width * 0.5;

    while (x < width + 24) {
      const w = random(24, 62);
      const distFromCenter = Math.abs(x + w * 0.5 - center) / (width * 0.5);
      // Taller silhouettes near center for a balanced waterfront skyline
      const profile = 1.15 - distFromCenter * 0.48;
      const h = baseHeight * profile * random(0.45, 1.32);
      const hasSpire = Math.random() < (distFromCenter < 0.25 ? 0.35 : 0.14);
      const spireH = hasSpire ? random(14, 34) : 0;

      const windows = [];
      const cols = Math.floor((w - 8) / 8);
      const rows = Math.floor((h - 10) / 10);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (Math.random() < 0.34) {
            windows.push({
              ox: 5 + c * 8,
              oy: 7 + r * 10,
              lit: Math.random() < 0.85,
              phase: random(0, Math.PI * 2),
              speed: random(0.0008, 0.0022),
              warm: Math.random() < 0.78
            });
          }
        }
      }

      skyline.push({ x, w, h, spireH, windows });
      x += w + random(2, 12);
    }
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    waterHeight = clamp(Math.round(height * 0.145), 62, 128);
    horizonY = height - waterHeight;
    mirrorCanvas.width = Math.max(1, Math.round(width * 0.5));
    mirrorCanvas.height = Math.max(1, Math.round(waterHeight));

    if (!camera.focusRocket) {
      camera.x = width * 0.5;
      camera.y = height * 0.5;
      camera.targetX = width * 0.5;
      camera.targetY = height * 0.5;
    }

    stars.length = 0;
    const starCount = Math.round((width * height) / 7200);
    for (let i = 0; i < starCount; i++) {
      stars.push({
        x: Math.random() * width,
        y: Math.random() * (horizonY * 0.96),
        size: Math.random() < 0.12 ? random(1.4, 2.2) : random(0.4, 1.25),
        phase: Math.random() * Math.PI * 2,
        speed: random(0.0006, 0.0024),
        hue: Math.random() < 0.22 ? "#ffe8cc" : Math.random() < 0.45 ? "#d8efff" : "#f0ecff"
      });
    }

    buildSkyline();
    nextShootingStar = performance.now() + random(3500, 7500);
  }

  // ——— Rocket & Shell Launching ———
  function launch(targetX, targetY, paletteIndex, options = {}) {
    const tx = targetX == null ? random(width * 0.12, width * 0.88) : clamp(targetX, 24, width - 24);
    const ty = targetY == null ? random(height * 0.14, horizonY * 0.54) : clamp(targetY, 24, horizonY - 26);
    const curve = computeLaunchCurve(tx, ty, options.startX, options.startY);
    const dist = Math.hypot(tx - curve.startX, ty - curve.startY);
    const duration = options.duration || clamp(dist * 5.2, 2800, 4600);
    const hangTime = options.hangTime != null ? options.hangTime : (options.primary ? 550 : 180);
    const pIdx = paletteIndex == null ? Math.floor(Math.random() * PALETTES.length) : paletteIndex % PALETTES.length;
    const palette = PALETTES[pIdx];
    const shellType = options.shellType || pickShellType();
    const intensity = options.intensity || 1;

    const rocketObj = {
      ...curve,
      x: curve.startX,
      y: curve.startY,
      age: 0,
      duration,
      hangTime,
      trail: [],
      palette,
      paletteIndex: pIdx,
      shellType,
      intensity,
      primary: Boolean(options.primary),
      isYearRocket: Boolean(options.isYearRocket),
      customText: options.customText || null
    };
    rockets.push(rocketObj);

    if (options.focusCamera) {
      camera.focusRocket = rocketObj;
      // Start gliding gently toward the launch pad right away so focus feels immediate
      camera.targetX = curve.startX;
      camera.targetY = curve.startY - 30;
      camera.targetZoom = 1.32;
    }

    if (options.showReticle) {
      targetReticles.push({ x: tx, y: ty, age: 0, life: 520, color: palette.hex[0] });
    }

    // Small launch puff & sparks at waterfront horizon
    pushSmoke(curve.startX, Math.min(curve.startY, horizonY - 4), random(-0.3, 0.3), random(-0.6, -0.25), 14, 700, "rgba(255,216,170,0.14)");
    if (!options.silent) playLaunchSound(Boolean(options.primary));
  }

  function launchSalvo() {
    const now = performance.now();
    if (now < salvoCooldown) return;
    salvoCooldown = now + 1400;
    hideHint();

    const count = reducedMotion.matches ? 3 : 6;
    const basePalette = Math.floor(Math.random() * PALETTES.length);
    for (let i = 0; i < count; i++) {
      const frac = count === 1 ? 0.5 : i / (count - 1);
      const tx = width * (0.14 + frac * 0.72) + random(-24, 24);
      const arch = Math.sin(frac * Math.PI);
      const ty = height * (0.42 - arch * 0.22) + random(-18, 18);
      window.setTimeout(() => {
        launch(tx, ty, (basePalette + i) % PALETTES.length, {
          startX: width * (0.28 + frac * 0.44),
          startY: horizonY + 8,
          intensity: i === Math.floor(count / 2) ? 1.38 : 1.05,
          shellType: i % 2 === 0 ? "chrysanthemum" : i === 3 ? "ring" : "willow",
          silent: i > 3
        });
      }, i * 240);
    }
  }

  // ——— Burst Choreography ———
  function formGreeting(x, y, textOverride, opts = {}) {
    const label = (textOverride || customGreeting || "HAPPY NEW YEAR").toUpperCase();
    const mask = document.createElement("canvas");
    const maskCtx = mask.getContext("2d", { willReadFrequently: true });
    mask.width = Math.ceil(Math.min(width * 0.92, 980));
    mask.height = Math.ceil(Math.min(height * 0.3, 210));
    const charScale = label.length > 16 ? Math.max(0.55, 16 / label.length) : 1;
    const sizeMult = opts.sizeScale || 1;
    const fontSize = Math.min(mask.width * 0.09 * charScale * sizeMult, mask.height * 0.56 * sizeMult, opts.maxFont || 78);
    maskCtx.font = `800 ${fontSize}px system-ui, sans-serif`;
    maskCtx.textAlign = "center";
    maskCtx.textBaseline = "middle";
    maskCtx.fillStyle = "white";
    maskCtx.fillText(label, mask.width / 2, mask.height / 2, mask.width * 0.95);

    const pixels = maskCtx.getImageData(0, 0, mask.width, mask.height).data;
    const step = Math.max(3, Math.round(fontSize / (opts.density || 12)));
    const left = (width - mask.width) / 2;
    const centerY = opts.centerY != null ? opts.centerY : height * 0.42;
    const top = centerY - mask.height / 2;
    const spreadX = opts.spreadX || 60;
    const spreadY = opts.spreadY || 38;
    const lifeMin = opts.lifeMin || 1500;
    const lifeMax = opts.lifeMax || 2350;
    const greetingColors = opts.colors || ["#fffbf0", "#ffd166", "#ff5ca8", "#5ce1e6", "#c084fc", "#ff9f43"];

    for (let py = 0; py < mask.height; py += step) {
      for (let px = 0; px < mask.width; px += step) {
        if (pixels[(py * mask.width + px) * 4 + 3] < 100) continue;
        const gradIdx = Math.floor((px / mask.width) * (greetingColors.length - 1));
        const color = Math.random() < 0.24 ? "#fffdf5" : greetingColors[Math.min(greetingColors.length - 1, gradIdx + (Math.random() < 0.3 ? 1 : 0))];
        textSparks.push({
          sx: x + random(-spreadX, spreadX),
          sy: y + random(-spreadY, spreadY),
          x: left + px,
          y: top + py,
          age: 0,
          life: random(lifeMin, lifeMax),
          size: random(1.2, 2.35),
          color
        });
      }
    }
  }

  function addBurstFlash(x, y, palette, intensity) {
    flashes.push({
      x,
      y,
      radius: 138 * intensity,
      age: 0,
      life: 340,
      rgb: palette.rgb[2]
    });
    const boost = reducedMotion.matches ? 0.035 : Math.min(0.2, 0.095 * intensity);
    if (boost > skyFlash.alpha) {
      skyFlash.r = palette.rgb[2].r;
      skyFlash.g = palette.rgb[2].g;
      skyFlash.b = palette.rgb[2].b;
      skyFlash.alpha = boost;
    }
  }

  function burst(x, y, palette, intensity = 1, shellType = "chrysanthemum", options = {}) {
    const motionScale = reducedMotion.matches ? 0.55 : 1;
    const baseCount = Math.round(random(86, 118) * intensity * motionScale);
    const primaryHex = palette.hex[0];
    const coreHex = palette.hex[1];
    const accentHex = palette.hex[2];
    const contrastHex = palette.hex[3] || palette.hex[2];
    const colorPool = [primaryHex, accentHex, contrastHex];

    addBurstFlash(x, y, palette, intensity);
    if (!reducedMotion.matches && (intensity >= 1.32 || options.intercept)) {
      shakeIntensity = Math.min(9, Math.max(shakeIntensity, (intensity - 0.9) * 5.2));
    }
    rings.push({ x, y, radius: 4, maxSpeed: 0.14 * intensity, age: 0, life: 580, color: accentHex, width: 2.3 });

    // Inner bright core pop with complementary color hints
    const coreCount = Math.round(20 * intensity * motionScale);
    for (let i = 0; i < coreCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = random(0.6, 2.2) * intensity;
      pushParticle({
        x, y, px: x, py: y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        age: 0,
        life: random(420, 740),
        color: i % 3 === 0 ? coreHex : contrastHex,
        color2: accentHex,
        size: random(1.8, 3.1),
        drag: 0.96,
        gravity: 0.03,
        twinkle: true
      });
    }

    if (shellType === "ring") {
      const ringCount = Math.round(62 * intensity * motionScale);
      const tilt = random(-0.48, 0.48);
      const squash = random(0.32, 0.52);
      const cosT = Math.cos(tilt);
      const sinT = Math.sin(tilt);
      for (let i = 0; i < ringCount; i++) {
        const a = (i / ringCount) * Math.PI * 2;
        const speed = random(3.3, 3.85) * intensity;
        const rx = Math.cos(a) * speed;
        const ry = Math.sin(a) * speed * squash;
        pushParticle({
          x, y, px: x, py: y,
          vx: rx * cosT - ry * sinT,
          vy: rx * sinT + ry * cosT,
          age: 0,
          life: random(1020, 1540),
          color: i % 2 === 0 ? primaryHex : accentHex,
          color2: contrastHex,
          size: random(1.7, 2.7),
          drag: 0.985,
          gravity: 0.034,
          twinkle: true
        });
      }
      // Contrasting glowing halo around the ring
      for (let i = 0; i < Math.round(34 * motionScale); i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = random(1.1, 2.4) * intensity;
        pushParticle({
          x, y, px: x, py: y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          age: 0,
          life: random(780, 1220),
          color: contrastHex,
          color2: coreHex,
          size: random(1.3, 2.2),
          drag: 0.982,
          gravity: 0.04
        });
      }
    } else if (shellType === "willow") {
      const count = Math.round(92 * intensity * motionScale);
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = random(1.0, 3.75) * intensity;
        const tipColor = i % 3 === 0 ? accentHex : i % 3 === 1 ? contrastHex : primaryHex;
        pushParticle({
          x, y, px: x, py: y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 0.5,
          age: 0,
          life: random(1500, 2320),
          color: Math.random() < 0.45 ? coreHex : primaryHex,
          color2: tipColor,
          size: random(1.35, 2.45),
          drag: 0.986,
          gravity: 0.072,
          longTrail: true,
          twinkle: Math.random() < 0.5
        });
      }
    } else if (shellType === "heart") {
      const count = Math.round(88 * intensity * motionScale);
      const scale = 0.245 * intensity;
      for (let i = 0; i < count; i++) {
        const t = (i / count) * Math.PI * 2;
        const hx = 16 * Math.pow(Math.sin(t), 3);
        const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
        const jitter = random(0.92, 1.08);
        const c1 = i % 3 === 0 ? accentHex : i % 3 === 1 ? primaryHex : contrastHex;
        pushParticle({
          x, y, px: x, py: y,
          vx: hx * scale * jitter,
          vy: hy * scale * jitter,
          age: 0,
          life: random(1120, 1680),
          color: i % 5 === 0 ? coreHex : c1,
          color2: accentHex,
          size: random(1.6, 2.65),
          drag: 0.978,
          gravity: 0.025,
          twinkle: true
        });
      }
    } else if (shellType === "crossette") {
      const count = Math.round(30 * intensity * motionScale);
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + random(-0.08, 0.08);
        const spd = random(2.4, 4.1) * intensity;
        pushParticle({
          x, y, px: x, py: y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          age: 0,
          life: random(540, 800),
          color: palette.hex[i % palette.hex.length],
          size: random(2.3, 3.2),
          drag: 0.985,
          gravity: 0.04,
          split: true,
          palette
        });
      }
    } else {
      // Vivid multi-layer Chrysanthemum with color-shifting petals
      for (let i = 0; i < baseCount; i++) {
        const a = Math.random() * Math.PI * 2;
        const outerLayer = i % 3 !== 0;
        const spd = (outerLayer ? random(2.2, 4.95) : random(0.9, 2.4)) * intensity;
        const c1 = outerLayer ? colorPool[i % colorPool.length] : coreHex;
        const c2 = colorPool[(i + 1) % colorPool.length];
        pushParticle({
          x, y, px: x, py: y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          age: 0,
          life: random(920, 1740),
          color: c1,
          color2: c2,
          size: random(1.2, 2.65),
          drag: random(0.982, 0.991),
          gravity: 0.044,
          longTrail: outerLayer && Math.random() < 0.38,
          twinkle: Math.random() < 0.32
        });
      }
    }

    // Extra multi-colored shockwave rings for grand/intercepted bursts
    if (intensity > 1.3 || options.intercept) {
      rings.push({ x, y, radius: 12, maxSpeed: 0.19 * intensity, age: 0, life: 780, color: contrastHex, width: 1.7 });
      rings.push({ x, y, radius: 22, maxSpeed: 0.24 * intensity, age: 0, life: 960, color: primaryHex, width: 1.2 });
    }

    // Soft lingering tinted smoke puffs
    const smokeCount = intensity > 1.3 ? 3 : 2;
    for (let i = 0; i < smokeCount; i++) {
      const sRgb = palette.rgb[i % 2 === 0 ? 2 : 3] || palette.rgb[0];
      pushSmoke(
        x + random(-24, 24),
        y + random(-18, 18),
        random(-0.18, 0.18),
        random(-0.35, -0.1),
        random(26, 46) * intensity,
        random(1400, 2200),
        `rgba(${sRgb.r},${sRgb.g},${sRgb.b},0.075)`
      );
    }

    if (!options.silent) {
      playBurstSound(intensity, shellType);
    }

    if (!firstBurstAt) {
      firstBurstAt = performance.now();
      window.setTimeout(() => {
        message.classList.add("is-visible");
        message.setAttribute("aria-hidden", "false");
        playChimeSound(1);
        scheduleYear2027Rocket();
      }, 900);
    }
  }

  function scheduleYear2027Rocket() {
    if (year2027Fired) return;
    year2027Fired = true;
    // After "HAPPY NEW YEAR" emerges slowly, launch a dedicated giant firework for "2027"
    window.setTimeout(() => {
      if (year2027Revealed) return;
      launch(width * 0.5, height * 0.5, 0, {
        startX: width * 0.5,
        startY: horizonY + 10,
        duration: 2400,
        hangTime: 360,
        intensity: 1.85,
        shellType: "chrysanthemum",
        isYearRocket: true
      });
    }, 2200);
  }

  function detonateYear2027(x, y) {
    if (year2027Revealed) return;
    year2027Revealed = true;
    // Form shimmering giant "2027" sparks exploding right beneath "HAPPY NEW YEAR"
    formGreeting(x, y, "2027", {
      centerY: height * 0.51,
      sizeScale: 1.45,
      maxFont: 112,
      density: 15,
      spreadX: 90,
      spreadY: 50,
      lifeMin: 1850,
      lifeMax: 2750,
      colors: ["#fffdf5", "#ffd166", "#ff9f1c", "#ff5ca8", "#4cc9f0"]
    });
    playChimeSound(4);
    // Reveal the glowing HTML "2027" right underneath "HAPPY NEW YEAR" out of the sparks
    window.setTimeout(() => {
      message.classList.add("is-year-visible");
    }, 320);
    // Give the 2027 bloom full spotlight, then gently continue ambient fireworks
    nextLaunch = performance.now() + 2800;
  }

  function interceptRocket(index) {
    const rocket = rockets[index];
    rockets.splice(index, 1);

    const now = performance.now();
    if (now - lastInterceptAt < 2600) {
      interceptCombo++;
    } else {
      interceptCombo = 1;
    }
    lastInterceptAt = now;
    hideHint();

    const boostedIntensity = Math.min(1.9, rocket.intensity * 1.42 + 0.15);
    burst(rocket.x, rocket.y, rocket.palette, boostedIntensity, rocket.shellType, { intercept: true });
    playChimeSound(interceptCombo);

    const label = interceptCombo > 1 ? `MID-AIR BOOST ×${interceptCombo}` : "MID-AIR BOOST!";
    floatingTexts.push({
      x: clamp(rocket.x, 86, width - 86),
      y: clamp(rocket.y - 16, 40, height - 100),
      text: label,
      color: rocket.palette.hex[1],
      age: 0,
      life: 1150
    });

    if (camera.focusRocket === rocket) {
      releaseCameraFocus();
    }
    if (rocket.isYearRocket) {
      detonateYear2027(rocket.x, rocket.y);
    }
    if (rocket.primary) {
      triggerPrimaryFinale(rocket.x, rocket.y);
    }
  }

  function releaseCameraFocus() {
    camera.focusRocket = null;
    camera.targetX = width * 0.5;
    camera.targetY = height * 0.5;
    camera.targetZoom = 1;
    camera.targetVignette = 0;
    camera.pullbackUntil = performance.now() + 3200;
    celebration.classList.remove("is-cinematic");

    // Reveal controls gracefully after the camera finishes pulling back to the wide view
    window.setTimeout(() => {
      controls.classList.add("is-visible");
      controls.setAttribute("aria-hidden", "false");
      if (!hintDismissed) {
        hint.classList.add("is-visible");
        hint.setAttribute("aria-hidden", "false");
        hintTimer = window.setTimeout(hideHint, 8500);
      }
    }, 2400);
  }

  function updateCamera(now, dt) {
    if (camera.focusRocket) {
      const r = camera.focusRocket;
      const climbFrac = clamp(r.age / r.duration, 0, 1);
      const isHanging = r.age >= r.duration;
      const hangFrac = isHanging && r.hangTime > 0
        ? clamp((r.age - r.duration) / r.hangTime, 0, 1)
        : 0;

      // Immediately lock onto the ascending rocket and zoom in tightly, peaking at apex
      const zoomEase = climbFrac * climbFrac * (3 - 2 * climbFrac);
      camera.targetZoom = 1.32 + zoomEase * 0.78 + hangFrac * 0.14;
      camera.targetX = r.x;
      // Center the rocket head slightly above midpoint so the glowing trail streams below
      camera.targetY = r.y - 10;
      camera.targetVignette = 0.3 + zoomEase * 0.42;

      const trackRate = 1 - Math.exp(-dt * 0.0085);
      camera.x += (camera.targetX - camera.x) * trackRate;
      camera.y += (camera.targetY - camera.y) * trackRate;
      camera.zoom += (camera.targetZoom - camera.zoom) * (1 - Math.exp(-dt * 0.0048));
      camera.vignette += (camera.targetVignette - camera.vignette) * (1 - Math.exp(-dt * 0.004));
      return;
    }

    // Majestic slow pull-back after the hero boom reveals the full sky & harbor reflection
    const isPullback = now < camera.pullbackUntil;
    const rate = 1 - Math.exp(-dt * (isPullback ? 0.0022 : 0.0045));
    camera.x += (width * 0.5 - camera.x) * rate;
    camera.y += (height * 0.5 - camera.y) * rate;
    camera.zoom += (1 - camera.zoom) * rate;
    camera.vignette += (0 - camera.vignette) * rate;

    if (Math.abs(camera.zoom - 1) < 0.001) {
      camera.zoom = 1;
      camera.x = width * 0.5;
      camera.y = height * 0.5;
    }
    if (camera.vignette < 0.002) camera.vignette = 0;
  }

  function screenToWorld(sx, sy) {
    return {
      x: (sx - width * 0.5) / camera.zoom + camera.x,
      y: (sy - height * 0.5) / camera.zoom + camera.y
    };
  }

  function drawCinematicVignette() {
    if (camera.vignette <= 0.005) return;
    const rOuter = Math.hypot(width, height) * 0.62;
    const rInner = Math.min(width, height) * 0.22;
    const grad = ctx.createRadialGradient(width * 0.5, height * 0.46, rInner, width * 0.5, height * 0.5, rOuter);
    grad.addColorStop(0, "rgba(0,0,0,0)");
    grad.addColorStop(0.6, `rgba(2, 3, 10, ${camera.vignette * 0.45})`);
    grad.addColorStop(1, `rgba(2, 3, 10, ${camera.vignette * 0.92})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  function triggerPrimaryFinale(x, y) {
    formGreeting(x, y);
    window.setTimeout(() => burst(x - width * 0.24, y + 48, PALETTES[1], 1.3, "ring"), 280);
    window.setTimeout(() => burst(x + width * 0.24, y + 48, PALETTES[3], 1.3, "ring"), 560);
    window.setTimeout(() => burst(x - width * 0.12, y - 24, PALETTES[6], 1.18, "heart"), 920);
    window.setTimeout(() => burst(x + width * 0.14, y - 18, PALETTES[7], 1.25, "willow"), 1260);
    window.setTimeout(() => burst(x, y + height * 0.1, PALETTES[0], 1.28, "crossette"), 1680);
    // Keep the sky clear for the big "2027" rocket boom right after "HAPPY NEW YEAR" emerges
    window.setTimeout(() => {
      if (!year2027Revealed) nextLaunch = performance.now() + 5200;
    }, 1950);
  }

  // ——— Rendering ———
  function drawSkyFlash() {
    if (skyFlash.alpha <= 0.002) return;
    const grad = ctx.createRadialGradient(width * 0.5, height * 0.35, 10, width * 0.5, height * 0.45, Math.max(width, height) * 0.72);
    grad.addColorStop(0, `rgba(${skyFlash.r},${skyFlash.g},${skyFlash.b},${skyFlash.alpha})`);
    grad.addColorStop(1, `rgba(${skyFlash.r},${skyFlash.g},${skyFlash.b},0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    skyFlash.alpha *= 0.945;
  }

  function drawStars(now) {
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const shimmer = reducedMotion.matches
        ? 0.46
        : 0.22 + (Math.sin(now * s.speed + s.phase) + 1) * 0.32;
      ctx.globalAlpha = shimmer;
      ctx.fillStyle = s.hue;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawShootingStars(now, dt) {
    if (!reducedMotion.matches && now >= nextShootingStar && shootingStars.length < 1) {
      shootingStars.push({
        x: random(width * 0.1, width * 0.78),
        y: random(height * 0.05, height * 0.28),
        vx: random(6.5, 9.5),
        vy: random(2.1, 3.8),
        age: 0,
        life: random(650, 950)
      });
      nextShootingStar = now + random(6000, 13000);
    }

    for (let i = shootingStars.length - 1; i >= 0; i--) {
      const st = shootingStars[i];
      st.age += dt;
      if (st.age >= st.life) {
        shootingStars.splice(i, 1);
        continue;
      }
      const step = dt / 16.667;
      st.x += st.vx * step;
      st.y += st.vy * step;
      const t = st.age / st.life;
      const alpha = Math.sin(t * Math.PI) * 0.85;
      const tailLen = 90;
      const len = Math.hypot(st.vx, st.vy);
      const grad = ctx.createLinearGradient(
        st.x, st.y,
        st.x - (st.vx / len) * tailLen,
        st.y - (st.vy / len) * tailLen
      );
      grad.addColorStop(0, `rgba(255, 248, 224, ${alpha})`);
      grad.addColorStop(1, "rgba(255, 248, 224, 0)");
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(st.x, st.y);
      ctx.lineTo(st.x - (st.vx / len) * tailLen, st.y - (st.vy / len) * tailLen);
      ctx.stroke();
    }
  }

  function drawSkyline(now) {
    // Soft rim glow along bottom shoreline catching active fireworks color
    const rimAlpha = 0.11 + skyFlash.alpha * 0.72;
    const horizonGrad = ctx.createLinearGradient(0, horizonY - 108, 0, horizonY);
    horizonGrad.addColorStop(0, "rgba(0,0,0,0)");
    horizonGrad.addColorStop(1, `rgba(${skyFlash.r},${skyFlash.g},${skyFlash.b},${rimAlpha})`);
    ctx.fillStyle = horizonGrad;
    ctx.fillRect(0, horizonY - 108, width, 108);

    // Distant silhouette buildings sitting on the waterfront
    for (let i = 0; i < skyline.length; i++) {
      const b = skyline[i];
      const top = horizonY - b.h;
      ctx.fillStyle = "#070712";
      ctx.fillRect(b.x, top, b.w, b.h + 1);
      if (b.spireH > 0) {
        ctx.fillRect(b.x + b.w * 0.5 - 1, top - b.spireH, 2, b.spireH + 2);
        // Tiny blinking aviation beacon
        const blink = (Math.sin(now * 0.004 + i) + 1) * 0.5;
        ctx.globalAlpha = 0.25 + blink * 0.65;
        ctx.fillStyle = "#ff5c6c";
        ctx.beginPath();
        ctx.arc(b.x + b.w * 0.5, top - b.spireH, 1.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // Faint rim-light on building roof edge
      if (skyFlash.alpha > 0.01) {
        ctx.fillStyle = `rgba(${skyFlash.r},${skyFlash.g},${skyFlash.b},${skyFlash.alpha * 0.95})`;
        ctx.fillRect(b.x, top, b.w, 1.2);
      }

      // Warm lit windows
      for (let j = 0; j < b.windows.length; j++) {
        const win = b.windows[j];
        if (!win.lit) continue;
        const flicker = reducedMotion.matches ? 0.5 : 0.28 + (Math.sin(now * win.speed + win.phase) + 1) * 0.26;
        ctx.fillStyle = win.warm
          ? `rgba(255, 212, 146, ${flicker})`
          : `rgba(176, 224, 255, ${flicker * 0.7})`;
        ctx.fillRect(b.x + win.ox, top + win.oy, 2.5, 4);
      }
    }
  }

  function drawWaterReflection(now) {
    if (waterHeight <= 4 || mirrorCanvas.width <= 1) return;

    // Sample the lower-to-mid sky above the shoreline into our compact offscreen mirror buffer
    const sampleHeight = Math.min(horizonY, waterHeight * 2.9);
    const srcY = Math.max(0, (horizonY - sampleHeight) * dpr);
    const srcH = Math.max(1, sampleHeight * dpr);

    mirrorCtx.clearRect(0, 0, mirrorCanvas.width, mirrorCanvas.height);
    mirrorCtx.save();
    mirrorCtx.translate(0, mirrorCanvas.height);
    mirrorCtx.scale(1, -1);
    mirrorCtx.drawImage(canvas, 0, srcY, width * dpr, srcH, 0, 0, mirrorCanvas.width, mirrorCanvas.height);
    mirrorCtx.restore();

    // Base dark glassy harbor fill
    const waterGrad = ctx.createLinearGradient(0, horizonY, 0, height);
    waterGrad.addColorStop(0, "rgba(8, 10, 24, 0.92)");
    waterGrad.addColorStop(0.55, "rgba(4, 6, 15, 0.97)");
    waterGrad.addColorStop(1, "rgba(2, 3, 9, 0.99)");
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, horizonY, width, waterHeight + 2);

    // Draw softly rippling horizontal strips from the mirrored buffer
    const stripH = 2;
    const totalStrips = Math.ceil(waterHeight / stripH);
    const amp = reducedMotion.matches ? 0 : 1;
    for (let s = 0; s < totalStrips; s++) {
      const y = horizonY + s * stripH;
      const frac = s / totalStrips;
      const waveOffset = amp * Math.sin(s * 0.42 + now * 0.0032) * (1.2 + frac * 4.2);
      ctx.globalAlpha = (1 - frac * 0.78) * 0.48;
      ctx.drawImage(
        mirrorCanvas,
        0, s * (mirrorCanvas.height / totalStrips), mirrorCanvas.width, Math.max(1, stripH),
        waveOffset - 6, y, width + 12, stripH + 0.6
      );
    }
    ctx.globalAlpha = 1;

    // Color-matched surface sheen + crisp shoreline glow line
    const sheenGrad = ctx.createLinearGradient(0, horizonY, 0, height);
    sheenGrad.addColorStop(0, `rgba(${skyFlash.r},${skyFlash.g},${skyFlash.b},${0.08 + skyFlash.alpha * 0.65})`);
    sheenGrad.addColorStop(0.7, "rgba(0,0,0,0)");
    ctx.fillStyle = sheenGrad;
    ctx.fillRect(0, horizonY, width, waterHeight);

    ctx.fillStyle = `rgba(255, 240, 214, ${0.14 + skyFlash.alpha * 0.45})`;
    ctx.fillRect(0, horizonY, width, 1);

    // Delicate moving shimmer highlights across the water
    const glints = 14;
    for (let i = 0; i < glints; i++) {
      const gx = ((i / glints) * width + Math.sin(now * 0.0005 + i * 2.1) * 18) % width;
      const gy = horizonY + 8 + ((i * 23) % Math.max(10, waterHeight - 16));
      const gw = 16 + Math.sin(now * 0.002 + i) * 10;
      ctx.globalAlpha = 0.06 + (Math.sin(now * 0.0018 + i * 1.3) + 1) * 0.05;
      ctx.fillStyle = i % 3 === 0 ? `rgb(${skyFlash.r},${skyFlash.g},${skyFlash.b})` : "#ffe9c8";
      ctx.fillRect(gx, gy, gw, 1);
    }
    ctx.globalAlpha = 1;
  }

  function drawSmoke(dt) {
    for (let i = smokePuffs.length - 1; i >= 0; i--) {
      const s = smokePuffs[i];
      s.age += dt;
      if (s.age >= s.life) {
        smokePuffs.splice(i, 1);
        continue;
      }
      const step = dt / 16.667;
      s.x += s.vx * step;
      s.y += s.vy * step;
      s.radius += dt * 0.025;
      const alpha = Math.sin((s.age / s.life) * Math.PI);
      const grad = ctx.createRadialGradient(s.x, s.y, 1, s.x, s.y, s.radius);
      grad.addColorStop(0, s.color);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.globalAlpha = alpha;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawFlashes(dt) {
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i];
      f.age += dt;
      if (f.age >= f.life) {
        flashes.splice(i, 1);
        continue;
      }
      const t = f.age / f.life;
      const alpha = (1 - t) * (1 - t) * 0.58;
      const r = f.radius * (0.45 + t * 0.75);
      const grad = ctx.createRadialGradient(f.x, f.y, 1, f.x, f.y, r);
      grad.addColorStop(0, `rgba(255,255,248,${alpha})`);
      grad.addColorStop(0.35, `rgba(${f.rgb.r},${f.rgb.g},${f.rgb.b},${alpha * 0.55})`);
      grad.addColorStop(1, `rgba(${f.rgb.r},${f.rgb.g},${f.rgb.b},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(f.x, f.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawRocket(r, dt) {
    r.age += dt;
    const rawT = Math.min(r.age / r.duration, 1);
    // Hero rocket rises with a truly calm, steady, suspenseful glide (slight gentle ease at ends)
    const smooth = rawT * rawT * (3 - 2 * rawT);
    const t = r.primary ? smooth * 0.5 + rawT * 0.5 : smooth * 0.7 + rawT * 0.3;
    const pos = getCurvePoint(r.startX, r.startY, r.ctrlX, r.ctrlY, r.targetX, r.targetY, t);
    // Subtle organic skyrocket wobble during the slow climb
    const sway = r.primary && rawT < 1 ? Math.sin(r.age * 0.0045) * 4 * (1 - rawT * 0.4) : 0;
    r.x = pos.x + sway;
    r.y = pos.y;

    const isHanging = r.age >= r.duration;
    const hangProgress = isHanging && r.hangTime > 0
      ? Math.min((r.age - r.duration) / r.hangTime, 1)
      : 0;

    if (!isHanging) {
      r.trail.push({ x: r.x, y: r.y });
      const maxTrail = r.primary ? 34 : 20;
      if (r.trail.length > maxTrail) r.trail.shift();
    } else if (r.trail.length > 0 && Math.random() < 0.65) {
      r.trail.shift();
    }

    // Luminous two-tone tapered trail
    for (let i = 1; i < r.trail.length; i++) {
      const a = i / r.trail.length;
      const color = a > 0.78 ? r.palette.hex[1] : a > 0.42 ? r.palette.hex[0] : (r.palette.hex[2] || r.palette.hex[0]);
      ctx.strokeStyle = color;
      ctx.globalAlpha = a * (r.primary ? 0.92 : 0.72);
      ctx.lineWidth = a * (r.primary ? 5.2 : 2.8);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(r.trail[i - 1].x, r.trail[i - 1].y);
      ctx.lineTo(r.trail[i].x, r.trail[i].y);
      ctx.stroke();
    }

    // Glowing rocket head — swells brightly during the breathless beat before boom
    const hangBoost = isHanging ? 1 + hangProgress * 1.15 : 1;
    const headR = (r.primary ? 15 : 9.5) * hangBoost;
    const headGrad = ctx.createRadialGradient(r.x, r.y, 0.5, r.x, r.y, headR);
    headGrad.addColorStop(0, "rgba(255,255,255,0.98)");
    headGrad.addColorStop(0.35, r.palette.hex[1]);
    headGrad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = 1;
    ctx.fillStyle = headGrad;
    ctx.beginPath();
    ctx.arc(r.x, r.y, headR, 0, Math.PI * 2);
    ctx.fill();

    // Exhaust sparks drifting off ascending rocket
    if (!isHanging && Math.random() < (r.primary ? 0.95 : 0.55)) {
      pushParticle({
        x: r.x + random(-2.5, 2.5),
        y: r.y + random(2, 8),
        px: r.x,
        py: r.y,
        vx: random(-0.9, 0.9),
        vy: random(0.6, 1.9),
        age: 0,
        life: random(220, 460),
        color: Math.random() < 0.55 ? r.palette.hex[1] : r.palette.hex[0],
        size: random(0.9, 2),
        drag: 0.96,
        gravity: 0.04
      });
    }

    if (r.age >= r.duration + (r.hangTime || 0)) {
      burst(r.targetX, r.targetY, r.palette, r.intensity, r.shellType);
      if (camera.focusRocket === r) {
        releaseCameraFocus();
      }
      if (r.isYearRocket) {
        detonateYear2027(r.targetX, r.targetY);
      }
      if (r.customText) {
        formGreeting(r.targetX, r.targetY, r.customText);
      }
      if (r.primary) {
        triggerPrimaryFinale(r.targetX, r.targetY);
      }
      return false;
    }
    return true;
  }

  function drawParticles(dt) {
    const step = dt / 16.667;
    ctx.lineCap = "round";

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        const shouldSplit = p.split;
        const px = p.x;
        const py = p.y;
        const pal = p.palette;
        particles.splice(i, 1);
        if (shouldSplit) {
          // Multi-color Crossette secondary mini-burst!
          const bonusPalette = PALETTES[Math.floor(Math.random() * PALETTES.length)];
          for (let k = 0; k < 5; k++) {
            const a = (k / 5) * Math.PI * 2 + random(-0.22, 0.22);
            const spd = random(1.8, 2.9);
            const c1 = bonusPalette.hex[k % bonusPalette.hex.length];
            const c2 = pal.hex[(k + 2) % pal.hex.length];
            pushParticle({
              x: px, y: py, px, py,
              vx: Math.cos(a) * spd,
              vy: Math.sin(a) * spd,
              age: 0,
              life: random(520, 840),
              color: c1,
              color2: c2,
              size: random(1.2, 2.0),
              drag: 0.975,
              gravity: 0.05,
              twinkle: true
            });
          }
          rings.push({ x: px, y: py, radius: 2, maxSpeed: 0.075, age: 0, life: 280, color: bonusPalette.hex[2], width: 1.1 });
        }
        continue;
      }

      p.px = p.x;
      p.py = p.y;
      const dragPow = Math.pow(p.drag, step);
      p.vx *= dragPow;
      p.vy = p.vy * dragPow + (p.gravity || 0.045) * step;
      p.x += p.vx * step;
      p.y += p.vy * step;

      const lifeRatio = 1 - p.age / p.life;
      let alpha = Math.pow(lifeRatio, 1.25);
      if (p.twinkle && lifeRatio < 0.65) {
        alpha *= Math.random() < 0.3 ? 0.25 : 1.05;
      }

      // Draw extended velocity tail for crisp photographic streaks
      const tailFactor = p.longTrail ? 2.4 : 1.45;
      const tx = p.x - (p.x - p.px) * tailFactor;
      const ty = p.y - (p.y - p.py) * tailFactor;
      const strokeColor = p.color2 && lifeRatio < 0.56 ? p.color2 : p.color;

      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = p.size * (0.4 + lifeRatio * 0.65);
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();

      // Tiny bright hot tip for larger sparks
      if (p.size >= 1.9 && lifeRatio > 0.35) {
        ctx.fillStyle = "#ffffff";
        ctx.globalAlpha = clamp(alpha * 0.72, 0, 1);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawRings(dt) {
    for (let i = rings.length - 1; i >= 0; i--) {
      const ring = rings[i];
      ring.age += dt;
      if (ring.age >= ring.life) {
        rings.splice(i, 1);
        continue;
      }
      const t = ring.age / ring.life;
      ring.radius += dt * (ring.maxSpeed || 0.12) * (1 - t * 0.45);
      ctx.globalAlpha = (1 - t) * 0.72;
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = (ring.width || 1.5) * (1 - t * 0.6);
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawGreetingSparks(dt) {
    for (let i = textSparks.length - 1; i >= 0; i--) {
      const sp = textSparks[i];
      sp.age += dt;
      if (sp.age >= sp.life) {
        textSparks.splice(i, 1);
        continue;
      }
      const t = Math.min(1, sp.age / 1280);
      const ease = 1 - Math.pow(1 - t, 3);
      const x = sp.sx + (sp.x - sp.sx) * ease;
      const y = sp.sy + (sp.y - sp.sy) * ease;
      const alpha = Math.min(1, sp.age / 240) * Math.min(1, (sp.life - sp.age) / 420);
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.fillStyle = sp.color;
      ctx.beginPath();
      ctx.arc(x, y, sp.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawTargetReticles(dt) {
    for (let i = targetReticles.length - 1; i >= 0; i--) {
      const r = targetReticles[i];
      r.age += dt;
      if (r.age >= r.life) {
        targetReticles.splice(i, 1);
        continue;
      }
      const t = r.age / r.life;
      ctx.globalAlpha = (1 - t) * 0.5;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(r.x, r.y, 16 - t * 10, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawDragAimPreview(now) {
    if (!drag.active) return;
    const heldMs = now - drag.startTime;
    if (!drag.moved && heldMs < 150) return;

    const power = clamp(1 + Math.max(0, heldMs - 140) / 1100, 1, 1.65);
    const palette = PALETTES[drag.paletteIndex];
    const tx = clamp(drag.currX, 24, width - 24);
    const ty = clamp(drag.currY, 24, horizonY - 26);
    const curve = computeLaunchCurve(tx, ty);

    // Dotted glowing flight path preview
    ctx.save();
    ctx.strokeStyle = palette.hex[0];
    ctx.globalAlpha = 0.42;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 7]);
    ctx.lineDashOffset = -now * 0.04;
    ctx.beginPath();
    ctx.moveTo(curve.startX, curve.startY);
    ctx.quadraticCurveTo(curve.ctrlX, curve.ctrlY, curve.targetX, curve.targetY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Target crosshair + power charge ring
    const radius = 16 + (power - 1) * 34;
    ctx.globalAlpha = 0.78;
    ctx.strokeStyle = palette.hex[1];
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(tx, ty, radius, 0, Math.PI * 2);
    ctx.stroke();

    // Charge arc fill
    const chargeFrac = (power - 1) / 0.65;
    if (chargeFrac > 0.02) {
      ctx.strokeStyle = palette.hex[0];
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(tx, ty, radius + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * chargeFrac);
      ctx.stroke();
    }

    // Center dot
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(tx, ty, 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Subtle charge label when charging up
    if (power > 1.12) {
      ctx.font = "600 10px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = palette.hex[1];
      ctx.fillText(`${Math.round(power * 100)}% POWER`, tx, ty + radius + 19);
    }
    ctx.restore();
  }

  function drawPointerTrails(dt) {
    for (let i = pointerTrails.length - 1; i >= 0; i--) {
      const pt = pointerTrails[i];
      pt.age += dt;
      if (pt.age >= pt.life) {
        pointerTrails.splice(i, 1);
        continue;
      }
      const alpha = (1 - pt.age / pt.life) * 0.65;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * (1 - pt.age / pt.life), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawFloatingTexts(dt) {
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.age += dt;
      if (ft.age >= ft.life) {
        floatingTexts.splice(i, 1);
        continue;
      }
      ft.y -= dt * 0.032;
      const t = ft.age / ft.life;
      const alpha = t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8;
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.font = "700 12px system-ui, sans-serif";
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;
  }

  // ——— Main Animation Loop ———
  function frame(now) {
    requestAnimationFrame(frame);
    if (!width || !height) return;
    const dt = Math.min(now - (frame.last || now), 32);
    const fxDt = dt * MOTION_SPEED;
    frame.last = now;

    ctx.clearRect(0, 0, width, height);

    updateCamera(now, dt);
    drawSkyFlash();

    ctx.save();
    if (shakeIntensity > 0.08 && !reducedMotion.matches) {
      const sx = (Math.random() - 0.5) * shakeIntensity * 2;
      const sy = (Math.random() - 0.5) * shakeIntensity * 2;
      ctx.translate(sx, sy);
      shakeIntensity *= 0.86;
    } else {
      shakeIntensity = 0;
    }

    // Apply smooth cinematic camera zoom & focus tracking
    ctx.translate(width * 0.5, height * 0.5);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    drawStars(now);
    drawShootingStars(now, dt);
    drawSmoke(fxDt);

    // Subtle idle ember sparks from hero rocket when hovered before launch
    if (!started && igniteHovered && Math.random() < 0.45) {
      const rect = igniteButton.getBoundingClientRect();
      pushParticle({
        x: rect.left + rect.width * 0.5 + random(-6, 6),
        y: rect.top + 112 + random(-4, 6),
        px: rect.left + rect.width * 0.5,
        py: rect.top + 112,
        vx: random(-1.2, 1.2),
        vy: random(1.2, 3.1),
        age: 0,
        life: random(240, 520),
        color: Math.random() < 0.5 ? "#ffe39d" : "#ff9b4a",
        size: random(1, 2.2),
        drag: 0.96,
        gravity: 0.06
      });
    }

    // Automatic celebratory rhythm
    if (started && autoShow && now >= nextLaunch) {
      launch();
      if (Math.random() < 0.2) {
        // Occasional paired rocket for excitement!
        window.setTimeout(() => {
          if (autoShow) launch();
        }, random(280, 560));
      }
      nextLaunch = now + random(1650, 3100);
    }

    // Additive blending makes overlapping fireworks look truly luminous
    ctx.globalCompositeOperation = "lighter";
    drawFlashes(fxDt);
    for (let i = rockets.length - 1; i >= 0; i--) {
      if (!drawRocket(rockets[i], dt)) rockets.splice(i, 1);
    }
    drawParticles(fxDt);
    drawRings(fxDt);
    drawGreetingSparks(fxDt);
    ctx.globalCompositeOperation = "source-over";

    drawTargetReticles(dt);
    drawSkyline(now);
    // Keep water grounded with a clean dark base while the camera is zoomed upward
    if (camera.zoom > 1.015) {
      const baseWaterGrad = ctx.createLinearGradient(0, horizonY, 0, horizonY + waterHeight);
      baseWaterGrad.addColorStop(0, "rgba(8, 10, 24, 0.92)");
      baseWaterGrad.addColorStop(1, "rgba(2, 3, 9, 0.99)");
      ctx.fillStyle = baseWaterGrad;
      ctx.fillRect(-width, horizonY, width * 3, waterHeight * 3);
    }
    ctx.restore();

    if (camera.zoom <= 1.015) {
      drawWaterReflection(now);
    }
    drawCinematicVignette();

    // Screen-space UI & pointer effects stay crisp at any camera zoom
    ctx.globalCompositeOperation = "lighter";
    drawPointerTrails(dt);
    ctx.globalCompositeOperation = "source-over";
    drawDragAimPreview(now);
    drawFloatingTexts(dt);
  }

  // ——— Ignition Sequence ———
  function begin() {
    if (started) return;
    started = true;
    nextLaunch = Infinity;
    ensureAudio();

    const btnRect = igniteButton.getBoundingClientRect();
    const startX = btnRect.left + btnRect.width * 0.5;
    const startY = btnRect.top + 56;
    const targetX = width * 0.5;
    const targetY = height * 0.24;
    const duration = 7500;

    celebration.classList.add("is-active");
    celebration.classList.add("is-cinematic");
    igniteButton.classList.add("is-launching");
    igniteButton.setAttribute("aria-hidden", "true");

    // Ignition ground burst sparks
    rings.push({ x: startX, y: startY + 46, radius: 4, maxSpeed: 0.16, age: 0, life: 420, color: "#ffbd59", width: 2.2 });
    for (let i = 0; i < 32; i++) {
      const a = Math.PI * 0.15 + Math.random() * Math.PI * 0.7;
      const spd = random(1.8, 5.2);
      pushParticle({
        x: startX, y: startY + 48, px: startX, py: startY + 48,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd * 0.55,
        age: 0,
        life: random(380, 780),
        color: i % 2 === 0 ? "#fff4cf" : "#ffb04f",
        size: random(1.4, 2.6),
        drag: 0.94,
        gravity: 0.08
      });
    }

    launch(targetX, targetY, 0, {
      startX,
      startY,
      duration,
      intensity: 1.82,
      shellType: "chrysanthemum",
      primary: true,
      focusCamera: true
    });

    window.setTimeout(() => { igniteButton.hidden = true; }, 320);
  }

  // ——— Countdown & Grand Midnight Finale ———
  function showCountdownNumber(n) {
    if (n === lastCountdownShown) return;
    lastCountdownShown = n;
    countdownStage.classList.add("is-active");
    countdownStage.setAttribute("aria-hidden", "false");
    countdownNum.textContent = String(n);
    countdownNum.classList.remove("is-tick");
    void countdownNum.offsetWidth; // restart pop animation cleanly
    countdownNum.classList.add("is-tick");
    playTickSound(n <= 3);
  }

  function hideCountdownOverlay() {
    countdownStage.classList.remove("is-active");
    countdownStage.setAttribute("aria-hidden", "true");
    lastCountdownShown = -1;
  }

  function triggerMidnightFinale() {
    hideCountdownOverlay();
    if (!started) {
      started = true;
      celebration.classList.add("is-active");
      igniteButton.classList.add("is-launching");
      igniteButton.setAttribute("aria-hidden", "true");
      window.setTimeout(() => { igniteButton.hidden = true; }, 290);
      controls.classList.add("is-visible");
      controls.setAttribute("aria-hidden", "false");
    }

    message.classList.add("is-visible");
    message.setAttribute("aria-hidden", "false");
    formGreeting(width * 0.5, horizonY * 0.34, customGreeting);
    year2027Fired = true;
    detonateYear2027(width * 0.5, height * 0.51);
    playChimeSound(5);

    const wavePositions = [0.16, 0.34, 0.5, 0.66, 0.84];
    const shellCycle = ["chrysanthemum", "ring", "willow", "crossette", "heart"];
    // Wave 1 — instant simultaneous burst arc across the skyline
    wavePositions.forEach((fx, i) => {
      const y = horizonY * (0.28 + Math.abs(fx - 0.5) * 0.25);
      window.setTimeout(() => {
        burst(width * fx, y, PALETTES[(i * 2) % PALETTES.length], i === 2 ? 1.65 : 1.28, shellCycle[i]);
      }, i * 110);
    });
    // Wave 2 — high golden/neon bloom
    window.setTimeout(() => {
      [0.24, 0.5, 0.76].forEach((fx, i) => {
        window.setTimeout(() => {
          burst(width * fx, horizonY * (i === 1 ? 0.2 : 0.3), PALETTES[(i * 3 + 1) % PALETTES.length], 1.5, i === 1 ? "willow" : "crossette");
        }, i * 160);
      });
    }, 950);
    // Wave 3 — soaring rockets
    window.setTimeout(() => {
      launchSalvo();
    }, 1850);
  }

  function formatDuration(ms) {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const pad = (v) => String(v).padStart(2, "0");
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }

  function updateCountdown() {
    if (manualCountdownActive) return;
    const remaining = TARGET_MIDNIGHT - Date.now();
    if (remaining <= 0) {
      cdLabel.textContent = "HAPPY";
      cdTime.textContent = "2027 ✦";
      if (!midnightTriggered) {
        midnightTriggered = true;
        triggerMidnightFinale();
      }
      return;
    }

    cdLabel.textContent = "UNTIL 2027";
    cdTime.textContent = formatDuration(remaining);
    if (remaining <= 10000) {
      showCountdownNumber(Math.max(1, Math.ceil(remaining / 1000)));
    }
  }

  function startManualCountdown() {
    if (manualCountdownActive) return;
    ensureAudio();
    manualCountdownActive = true;
    hideHint();
    closeWishPopover();
    let count = 10;
    cdLabel.textContent = "FINALE IN";
    cdTime.textContent = `00:00:${String(count).padStart(2, "0")}`;
    showCountdownNumber(count);

    manualCountdownTimer = window.setInterval(() => {
      count--;
      if (count <= 0) {
        window.clearInterval(manualCountdownTimer);
        manualCountdownActive = false;
        triggerMidnightFinale();
        updateCountdown();
        return;
      }
      cdTime.textContent = `00:00:${String(count).padStart(2, "0")}`;
      showCountdownNumber(count);
    }, 1000);
  }

  // ——— Wish / Custom Message Popover ———
  function openWishPopover() {
    wishPopover.classList.add("is-open");
    wishPopover.setAttribute("aria-hidden", "false");
    wishInput.value = customGreeting;
    window.setTimeout(() => wishInput.focus({ preventScroll: true }), 40);
  }

  function closeWishPopover() {
    wishPopover.classList.remove("is-open");
    wishPopover.setAttribute("aria-hidden", "true");
  }

  function fireCustomWish(text) {
    const cleaned = text.replace(/\s+/g, " ").trim().slice(0, 28);
    if (!cleaned) return;
    customGreeting = cleaned.toUpperCase();
    greetingTitle.textContent = customGreeting;
    closeWishPopover();
    hideHint();
    ensureAudio();

    if (!started) begin();

    launch(width * 0.5, horizonY * 0.34, Math.floor(Math.random() * PALETTES.length), {
      startX: width * 0.5,
      startY: horizonY + 8,
      duration: 3800,
      intensity: 1.48,
      shellType: "chrysanthemum",
      customText: customGreeting
    });
  }

  function toggleZenMode() {
    zenMode = !zenMode;
    celebration.classList.toggle("is-zen", zenMode);
    btnZen.setAttribute("aria-pressed", String(zenMode));
    if (zenMode) closeWishPopover();
  }

  // ——— Pointer / Drag / Mid-Air Intercept Handlers ———
  function isControlTarget(target) {
    return Boolean(target && target.closest && target.closest("#controls, #ignite, #wishPopover, #countdownPill, #btnZenRestore"));
  }

  function findRocketAt(x, y) {
    const world = screenToWorld(x, y);
    const radius = INTERCEPT_RADIUS / Math.max(1, camera.zoom * 0.8);
    let bestIdx = -1;
    let bestDist = radius;
    for (let i = 0; i < rockets.length; i++) {
      const d = Math.hypot(rockets[i].x - world.x, rockets[i].y - world.y);
      if (d <= bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  celebration.addEventListener("pointerdown", (event) => {
    if (!started || event.button > 0 || isControlTarget(event.target)) return;
    ensureAudio();

    // Check if the user tapped an ascending rocket mid-air!
    const hitIndex = findRocketAt(event.clientX, event.clientY);
    if (hitIndex !== -1) {
      interceptRocket(hitIndex);
      return;
    }

    drag.active = true;
    drag.pointerId = event.pointerId;
    drag.startX = event.clientX;
    drag.startY = event.clientY;
    drag.currX = event.clientX;
    drag.currY = event.clientY;
    drag.startTime = performance.now();
    drag.moved = false;
    drag.paletteIndex = Math.floor(Math.random() * PALETTES.length);
  });

  window.addEventListener("pointermove", (event) => {
    if (drag.active && event.pointerId === drag.pointerId) {
      drag.currX = event.clientX;
      drag.currY = event.clientY;
      if (Math.hypot(drag.currX - drag.startX, drag.currY - drag.startY) > 10) {
        drag.moved = true;
      }
    }

    // Delicate ambient sparkler cursor trail once celebration starts
    if (started && !reducedMotion.matches && !isControlTarget(event.target)) {
      const now = performance.now();
      const dist = Math.hypot(event.clientX - lastPointerMove.x, event.clientY - lastPointerMove.y);
      if (dist > 14 && now - lastPointerMove.time > 22) {
        const sparkPalette = ["#ffe5a6", "#ff66b2", "#4ce8ff", "#c084fc", "#6effb8", "#ffffff"];
        pointerTrails.push({
          x: event.clientX + random(-2, 2),
          y: event.clientY + random(-2, 2),
          size: random(1.3, 2.4),
          age: 0,
          life: random(260, 460),
          color: sparkPalette[Math.floor(Math.random() * sparkPalette.length)]
        });
        lastPointerMove = { x: event.clientX, y: event.clientY, time: now };
      }
    }
  }, { passive: true });

  function finishDrag(event) {
    if (!drag.active || (event && event.pointerId !== drag.pointerId)) return;
    const heldMs = performance.now() - drag.startTime;
    const power = clamp(1 + Math.max(0, heldMs - 140) / 1100, 1, 1.65);
    const tx = drag.currX;
    const ty = drag.currY;
    const paletteIndex = drag.paletteIndex;

    drag.active = false;
    drag.pointerId = null;

    hideHint();
    const worldTarget = screenToWorld(tx, ty);
    launch(worldTarget.x, worldTarget.y, paletteIndex, {
      intensity: power,
      showReticle: true
    });
  }

  window.addEventListener("pointerup", finishDrag);
  window.addEventListener("pointercancel", () => {
    drag.active = false;
    drag.pointerId = null;
  });

  // ——— UI Control Wiring ———
  igniteButton.addEventListener("pointerenter", () => { igniteHovered = true; });
  igniteButton.addEventListener("pointerleave", () => { igniteHovered = false; });
  igniteButton.addEventListener("focus", () => { igniteHovered = true; });
  igniteButton.addEventListener("blur", () => { igniteHovered = false; });
  igniteButton.addEventListener("click", begin);

  btnLaunch.addEventListener("click", () => {
    ensureAudio();
    hideHint();
    launch();
  });

  btnSalvo.addEventListener("click", () => {
    ensureAudio();
    launchSalvo();
  });

  btnWish.addEventListener("click", () => {
    if (wishPopover.classList.contains("is-open")) {
      closeWishPopover();
    } else {
      openWishPopover();
    }
  });

  btnWishClose.addEventListener("click", closeWishPopover);

  wishPopover.addEventListener("submit", (event) => {
    event.preventDefault();
    fireCustomWish(wishInput.value);
  });

  btnCopyLink.addEventListener("click", () => {
    const cleaned = (wishInput.value || customGreeting).replace(/\s+/g, " ").trim().slice(0, 28);
    if (!cleaned) return;
    const shareUrl = new URL(window.location.href);
    shareUrl.searchParams.set("msg", cleaned);
    const url = shareUrl.toString();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(() => {
        btnCopyLink.textContent = "Copied!";
        window.setTimeout(() => { btnCopyLink.textContent = "Copy share link"; }, 1800);
      }).catch(() => {
        btnCopyLink.textContent = "Select URL to share";
        window.setTimeout(() => { btnCopyLink.textContent = "Copy share link"; }, 2200);
      });
    } else {
      btnCopyLink.textContent = `?msg=${encodeURIComponent(cleaned)}`;
      window.setTimeout(() => { btnCopyLink.textContent = "Copy share link"; }, 2800);
    }
  });

  btnCountdown.addEventListener("click", startManualCountdown);
  btnZen.addEventListener("click", toggleZenMode);
  btnZenRestore.addEventListener("click", toggleZenMode);

  shellSelect.addEventListener("change", () => {
    selectedShell = shellSelect.value;
    if (started) {
      launch(width * 0.5 + random(-120, 120), height * random(0.2, 0.36), null, {
        intensity: 1.15,
        showReticle: true
      });
    }
  });

  btnAuto.addEventListener("click", () => {
    autoShow = !autoShow;
    btnAuto.classList.toggle("is-on", autoShow);
    btnAuto.setAttribute("aria-pressed", String(autoShow));
    if (autoShow) nextLaunch = performance.now() + 260;
  });

  btnSound.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    btnSound.classList.toggle("is-on", soundEnabled);
    btnSound.setAttribute("aria-pressed", String(soundEnabled));
    if (soundEnabled) ensureAudio();
  });

  // Keyboard shortcuts
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && wishPopover.classList.contains("is-open")) {
      closeWishPopover();
      return;
    }
    if (event.target && /select|input|textarea/i.test(event.target.tagName)) return;
    if (event.key === "c" || event.key === "C") {
      startManualCountdown();
      return;
    }
    if (event.key === "h" || event.key === "H") {
      toggleZenMode();
      return;
    }
    if (!started) {
      if (event.code === "Space" || event.code === "Enter") {
        // Let focused button handle naturally; otherwise start celebration
        if (document.activeElement !== igniteButton) {
          event.preventDefault();
          begin();
        }
      }
      return;
    }

    if (event.code === "Space") {
      event.preventDefault();
      launch();
    } else if (event.key === "f" || event.key === "F") {
      launchSalvo();
    } else if (event.key === "w" || event.key === "W") {
      event.preventDefault();
      openWishPopover();
    } else if (event.key === "m" || event.key === "M") {
      btnSound.click();
    } else if (event.key >= "1" && event.key <= "6") {
      const options = ["auto", ...SHELL_TYPES];
      const choice = options[Number(event.key) - 1];
      if (choice) {
        selectedShell = choice;
        shellSelect.value = choice;
      }
    }
  });

  resize();
  updateCountdown();
  window.setInterval(updateCountdown, 250);
  window.addEventListener("resize", resize, { passive: true });
  requestAnimationFrame(frame);
})();
