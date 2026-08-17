// Don't Touch Red — a simple survival dodge game.
// Open index.html in a browser to play.

const BEST_TIME_KEY = "dontTouchRedBestTime";
const SOUND_KEY = "dontTouchRedSound";

const POWER_UP = {
  radius: 16,
  lifetime: 7,
  slowDuration: 5,
  freezeDuration: 3,
  slowScale: 0.28,
};

const POWER_UP_TYPES = {
  shield: {
    label: "SHIELD!",
    color: "#4d9fff",
    glow: "rgba(77, 159, 255, 0.85)",
  },
  slow: {
    label: "SLOW MOTION!",
    color: "#c46bff",
    glow: "rgba(196, 107, 255, 0.85)",
  },
  freeze: {
    label: "FREEZE!",
    color: "#7ef0ff",
    glow: "rgba(126, 240, 255, 0.9)",
  },
};

const COUNTDOWN_STEPS = [
  { text: "3", style: "count", duration: 0.7 },
  { text: "2", style: "count", duration: 0.7 },
  { text: "1", style: "count", duration: 0.7 },
  { text: "GO!", style: "go", duration: 0.55 },
];

const JOYSTICK_RADIUS = 48;
const JOYSTICK_DEADZONE = 10;

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const stage = document.getElementById("stage");
const overlay = document.getElementById("overlay");
const menuPanel = document.getElementById("menu-panel");
const gameoverPanel = document.getElementById("gameover-panel");
const timeEl = document.getElementById("time");
const bestEl = document.getElementById("best");
const levelEl = document.getElementById("level");
const finalTimeEl = document.getElementById("final-time");
const finalBestEl = document.getElementById("final-best");
const effectHud = document.getElementById("effect-hud");
const pickupToast = document.getElementById("pickup-toast");
const bannerEl = document.getElementById("banner");
const deathFlash = document.getElementById("death-flash");
const joystickEl = document.getElementById("joystick");
const joystickKnob = document.getElementById("joystick-knob");
const soundBtn = document.getElementById("sound-btn");

const keys = {
  up: false,
  down: false,
  left: false,
  right: false,
};

const joystick = {
  active: false,
  id: null,
  originX: 0,
  originY: 0,
  x: 0,
  y: 0,
};

const player = {
  x: 0,
  y: 0,
  radius: 14,
  speed: 280, // pixels per second
  visible: true,
};

const game = {
  mode: "menu", // menu | countdown | play | over
  running: false,
  width: 0,
  height: 0,
  elapsed: 0,
  spawnTimer: 0,
  obstacles: [],
  lastTimestamp: 0,
  animationId: null,
  powerUps: [],
  nextPowerUpIn: 0,
  shield: false,
  slowMoTime: 0,
  freezeTime: 0,
  speedScale: 1,
  particles: [],
  bursts: [],
  countdownIndex: 0,
  countdownTimer: 0,
  level: 1,
  lastAnnouncedLevel: 1,
  lastScoreTick: 0,
  bannerTime: 0,
  wasMoving: false,
};

const sound = {
  enabled: loadSoundPref(),
  unlocked: false,
  ctx: null,
};

let lastEffectHud = "";
let bestTime = loadBestTime();
bestEl.textContent = formatTime(bestTime);
syncSoundButton();

// --- Setup ---

function resizeCanvas() {
  const rect = stage.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(0, rect.width);
  const height = Math.max(0, rect.height);

  canvas.width = Math.max(1, Math.floor(width * dpr));
  canvas.height = Math.max(1, Math.floor(height * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  game.width = width;
  game.height = height;

  if (game.mode === "play" || game.mode === "countdown") {
    clampPlayer();
  } else if (game.mode === "menu") {
    player.x = game.width / 2;
    player.y = game.height / 2;
  }

  draw();
}

function loadBestTime() {
  try {
    const saved = localStorage.getItem(BEST_TIME_KEY);
    const value = saved === null ? 0 : Number(saved);
    return Number.isFinite(value) ? value : 0;
  } catch (error) {
    return 0;
  }
}

function saveBestTime(value) {
  try {
    localStorage.setItem(BEST_TIME_KEY, String(value));
  } catch (error) {
    // Ignore storage errors (private mode, etc.).
  }
}

function loadSoundPref() {
  try {
    return localStorage.getItem(SOUND_KEY) !== "off";
  } catch (error) {
    return true;
  }
}

function saveSoundPref(enabled) {
  try {
    localStorage.setItem(SOUND_KEY, enabled ? "on" : "off");
  } catch (error) {
    // Ignore storage errors.
  }
}

function formatTime(seconds) {
  return seconds.toFixed(2);
}

function getLevel(elapsed) {
  return 1 + Math.floor(elapsed / 15);
}

// --- Audio (Web Audio tones, created only after a user tap/click) ---

function unlockAudio() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) {
    return;
  }
  try {
    if (!sound.ctx) {
      sound.ctx = new AudioCtx();
    }
    if (sound.ctx.state === "suspended") {
      sound.ctx.resume().catch(() => {});
    }
    sound.unlocked = true;
  } catch (error) {
    sound.unlocked = false;
  }
}

function playTone({
  freq = 440,
  freqEnd,
  duration = 0.1,
  gain = 0.05,
  type = "sine",
  delay = 0,
}) {
  if (!sound.enabled || !sound.unlocked || !sound.ctx) {
    return;
  }

  try {
    const ctx = sound.ctx;
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    if (ctx.state === "closed") {
      return;
    }

    const start = ctx.currentTime + delay;
    const attack = Math.min(0.012, duration * 0.25);
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (freqEnd) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), start + duration);
    }
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0001, gain), start + attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(amp);
    amp.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  } catch (error) {
    // Ignore autoplay / closed-context errors so they do not reach the console.
  }
}

function playMoveStart() {
  playTone({ freq: 420, duration: 0.045, gain: 0.012, type: "sine" });
}

function playScoreTick() {
  playTone({ freq: 880, duration: 0.06, gain: 0.03, type: "sine" });
}

function playLevelUp() {
  playTone({ freq: 360, duration: 0.09, gain: 0.055, type: "square" });
  playTone({ freq: 540, duration: 0.12, gain: 0.045, type: "square", delay: 0.08 });
}

function playPowerUp() {
  playTone({ freq: 660, duration: 0.08, gain: 0.05, type: "sine" });
  playTone({ freq: 990, duration: 0.12, gain: 0.04, type: "sine", delay: 0.06 });
}

function playCountdownBeep(stepIndex) {
  if (stepIndex < 3) {
    playTone({ freq: 520 - stepIndex * 20, duration: 0.09, gain: 0.045, type: "triangle" });
  } else {
    playTone({ freq: 720, duration: 0.12, gain: 0.06, type: "sine" });
    playTone({ freq: 960, duration: 0.16, gain: 0.05, type: "sine", delay: 0.05 });
  }
}

function playGameOver() {
  playTone({ freq: 220, freqEnd: 70, duration: 0.38, gain: 0.11, type: "sawtooth" });
  playTone({ freq: 140, freqEnd: 55, duration: 0.42, gain: 0.07, type: "triangle", delay: 0.02 });
}

function syncSoundButton() {
  soundBtn.textContent = sound.enabled ? "Sound On" : "Sound Off";
  soundBtn.setAttribute("aria-pressed", sound.enabled ? "true" : "false");
  soundBtn.setAttribute("aria-label", sound.enabled ? "Sound on" : "Sound off");
}

function toggleSound() {
  sound.enabled = !sound.enabled;
  saveSoundPref(sound.enabled);
  syncSoundButton();
  if (sound.enabled) {
    unlockAudio();
  }
}

// --- Game flow ---

function startGame() {
  stopLoop();
  unlockAudio();
  resetRoundState();
  clearDeathEffects();

  game.mode = "countdown";
  game.running = true;
  game.lastTimestamp = 0;
  game.countdownIndex = 0;
  game.countdownTimer = 0;

  player.x = game.width / 2;
  player.y = game.height / 2;
  player.visible = true;

  timeEl.textContent = formatTime(0);
  levelEl.textContent = "1";
  overlay.classList.add("hidden");
  menuPanel.classList.add("hidden");
  gameoverPanel.classList.add("hidden");

  showBanner(COUNTDOWN_STEPS[0].text, COUNTDOWN_STEPS[0].style);
  playCountdownBeep(0);

  game.animationId = requestAnimationFrame(loop);
}

function beginPlay() {
  game.mode = "play";
  game.elapsed = 0;
  game.spawnTimer = 0;
  game.lastScoreTick = 0;
  game.level = 1;
  game.lastAnnouncedLevel = 1;
  hideBanner();
}

function endGame() {
  if (game.mode === "over") {
    return;
  }

  game.mode = "over";
  player.visible = false;
  hideJoystick();
  hideBanner();
  clearActivePowerUps();

  spawnDeathBurst();
  playGameOver();
  triggerShake();
  triggerDeathFlash();

  if (game.elapsed > bestTime) {
    bestTime = game.elapsed;
    saveBestTime(bestTime);
    bestEl.textContent = formatTime(bestTime);
  }

  finalTimeEl.textContent = formatTime(game.elapsed);
  finalBestEl.textContent = formatTime(bestTime);

  menuPanel.classList.add("hidden");
  gameoverPanel.classList.remove("hidden");
  overlay.classList.remove("hidden");
}

function stopLoop() {
  if (game.animationId !== null) {
    cancelAnimationFrame(game.animationId);
    game.animationId = null;
  }
}

function resetRoundState() {
  game.elapsed = 0;
  game.spawnTimer = 0;
  game.obstacles = [];
  game.powerUps = [];
  game.nextPowerUpIn = 8 + Math.random() * 4;
  game.shield = false;
  game.slowMoTime = 0;
  game.freezeTime = 0;
  game.speedScale = 1;
  game.particles = [];
  game.bursts = [];
  game.level = 1;
  game.lastAnnouncedLevel = 1;
  game.lastScoreTick = 0;
  game.bannerTime = 0;
  game.wasMoving = false;
  player.visible = true;
  hideJoystick();
  joystick.x = 0;
  joystick.y = 0;
  pickupToast.className = "pickup-toast";
  pickupToast.textContent = "";
  effectHud.innerHTML = "";
  lastEffectHud = "";
  hideBanner();
}

function clearActivePowerUps() {
  game.powerUps = [];
  game.shield = false;
  game.slowMoTime = 0;
  game.freezeTime = 0;
  game.speedScale = 1;
  pickupToast.className = "pickup-toast";
  pickupToast.textContent = "";
  effectHud.innerHTML = "";
  lastEffectHud = "";
}

function clearDeathEffects() {
  stage.classList.remove("shake");
  deathFlash.classList.remove("show");
  hideBanner();
}

function triggerShake() {
  stage.classList.remove("shake");
  void stage.offsetWidth;
  stage.classList.add("shake");
}

function triggerDeathFlash() {
  deathFlash.classList.remove("show");
  void deathFlash.offsetWidth;
  deathFlash.classList.add("show");
}

function showBanner(text, style) {
  bannerEl.className = `banner show ${style}`;
  bannerEl.innerHTML = `<span class="banner-text">${text}</span>`;
  bannerEl.setAttribute("aria-hidden", "false");
}

function hideBanner() {
  bannerEl.className = "banner";
  bannerEl.innerHTML = "";
  bannerEl.setAttribute("aria-hidden", "true");
  game.bannerTime = 0;
}

function announceLevel(level) {
  showBanner(`LEVEL ${level}`, "level");
  game.bannerTime = 1;
  playLevelUp();
}

// --- Difficulty ---
// Original time-based ramp, plus a small extra bump at each 15s level.

function getDifficulty(elapsed) {
  const levelBonus = Math.max(0, getLevel(elapsed) - 1);
  return {
    spawnInterval: Math.max(0.28, 1.2 - elapsed * 0.028 - levelBonus * 0.05),
    speed: 130 + elapsed * 8 + levelBonus * 16,
    maxObstacles: Math.min(28, 6 + Math.floor(elapsed / 4) + levelBonus),
    burstChance: elapsed > 18 ? 0.28 + levelBonus * 0.035 : 0,
  };
}

// --- Obstacles ---

function spawnObstacle(speed) {
  const side = Math.floor(Math.random() * 4); // 0 left, 1 right, 2 top, 3 bottom
  const makeBar = Math.random() < 0.3;

  let width;
  let height;

  if (makeBar) {
    if (side === 0 || side === 1) {
      width = 90 + Math.random() * 110;
      height = 16 + Math.random() * 18;
    } else {
      width = 16 + Math.random() * 18;
      height = 90 + Math.random() * 110;
    }
  } else {
    width = 24 + Math.random() * 46;
    height = 24 + Math.random() * 46;
  }

  const margin = 6;
  let x;
  let y;
  let vx = 0;
  let vy = 0;

  if (side === 0) {
    x = -width - 4;
    y = margin + Math.random() * Math.max(1, game.height - height - margin * 2);
    vx = speed;
  } else if (side === 1) {
    x = game.width + 4;
    y = margin + Math.random() * Math.max(1, game.height - height - margin * 2);
    vx = -speed;
  } else if (side === 2) {
    x = margin + Math.random() * Math.max(1, game.width - width - margin * 2);
    y = -height - 4;
    vy = speed;
  } else {
    x = margin + Math.random() * Math.max(1, game.width - width - margin * 2);
    y = game.height + 4;
    vy = -speed;
  }

  game.obstacles.push({ x, y, width, height, vx, vy });
}

function isOffscreen(obstacle) {
  return (
    obstacle.x + obstacle.width < -20 ||
    obstacle.x > game.width + 20 ||
    obstacle.y + obstacle.height < -20 ||
    obstacle.y > game.height + 20
  );
}

// Circle vs rectangle collision. Uses the closest point on the rectangle
// to the circle center, which stays accurate at corners.
function hitsPlayer(obstacle) {
  const closestX = clamp(player.x, obstacle.x, obstacle.x + obstacle.width);
  const closestY = clamp(player.y, obstacle.y, obstacle.y + obstacle.height);
  const dx = player.x - closestX;
  const dy = player.y - closestY;
  return dx * dx + dy * dy < player.radius * player.radius;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function clampPlayer() {
  player.x = clamp(player.x, player.radius, game.width - player.radius);
  player.y = clamp(player.y, player.radius, game.height - player.radius);
}

// --- Power-ups ---

function scheduleNextPowerUp() {
  const gap = Math.max(8.5, 13 - game.elapsed * 0.04) + Math.random() * 4;
  game.nextPowerUpIn = gap;
}

function spawnPowerUp() {
  const types = Object.keys(POWER_UP_TYPES);
  const type = types[Math.floor(Math.random() * types.length)];
  const radius = POWER_UP.radius;
  const margin = radius + 22;
  const minPlayerDist = 110;

  let x = 0;
  let y = 0;
  let placed = false;

  for (let attempt = 0; attempt < 18; attempt += 1) {
    const candidateX = margin + Math.random() * Math.max(1, game.width - margin * 2);
    const candidateY = margin + Math.random() * Math.max(1, game.height - margin * 2);
    const dx = candidateX - player.x;
    const dy = candidateY - player.y;
    const farFromPlayer = dx * dx + dy * dy >= minPlayerDist * minPlayerDist;
    const clearOfRed = !game.obstacles.some((obstacle) =>
      circleHitsRect(candidateX, candidateY, radius + 12, obstacle)
    );

    if (farFromPlayer && clearOfRed) {
      x = candidateX;
      y = candidateY;
      placed = true;
      break;
    }
  }

  if (!placed) {
    game.nextPowerUpIn = 0.7;
    return;
  }

  game.powerUps.push({
    type,
    x,
    y,
    radius,
    life: POWER_UP.lifetime,
  });
}

function circleHitsRect(cx, cy, radius, rect) {
  const closestX = clamp(cx, rect.x, rect.x + rect.width);
  const closestY = clamp(cy, rect.y, rect.y + rect.height);
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < radius * radius;
}

function collectPowerUp(powerUp) {
  const info = POWER_UP_TYPES[powerUp.type];
  spawnBurst(powerUp.x, powerUp.y, info.color, 14);
  showPickupToast(powerUp.type, info.label);
  playPowerUp();

  if (powerUp.type === "shield") {
    game.shield = true;
  } else if (powerUp.type === "slow") {
    game.slowMoTime = POWER_UP.slowDuration;
  } else if (powerUp.type === "freeze") {
    game.freezeTime = POWER_UP.freezeDuration;
  }
}

function showPickupToast(type, label) {
  pickupToast.className = "pickup-toast";
  pickupToast.textContent = label;
  void pickupToast.offsetWidth;
  pickupToast.classList.add("show", type);
}

function breakShield(obstacle) {
  game.shield = false;
  spawnBurst(player.x, player.y, POWER_UP_TYPES.shield.color, 22);
  game.bursts.push({
    x: player.x,
    y: player.y,
    radius: player.radius + 8,
    life: 0.38,
    maxLife: 0.38,
    color: POWER_UP_TYPES.shield.color,
  });

  const index = game.obstacles.indexOf(obstacle);
  if (index !== -1) {
    game.obstacles.splice(index, 1);
  }
}

function spawnBurst(x, y, color, count, extra = {}) {
  const speedMin = extra.speedMin || 70;
  const speedMax = extra.speedMax || 230;
  const lifeMin = extra.lifeMin || 0.35;
  const sizeMin = extra.sizeMin || 2;
  const sizeMax = extra.sizeMax || 4.5;

  for (let i = 0; i < count; i += 1) {
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
    const speed = speedMin + Math.random() * (speedMax - speedMin);
    const life = lifeMin + Math.random() * 0.25;
    game.particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life,
      maxLife: life,
      size: sizeMin + Math.random() * (sizeMax - sizeMin),
      color,
    });
  }

  if (game.particles.length > 120) {
    game.particles.splice(0, game.particles.length - 120);
  }
}

function spawnDeathBurst() {
  spawnBurst(player.x, player.y, "#5ce1ff", 16, {
    speedMin: 90,
    speedMax: 280,
    lifeMin: 0.4,
    sizeMin: 2.5,
    sizeMax: 5,
  });
  spawnBurst(player.x, player.y, "#f4fdff", 10, {
    speedMin: 60,
    speedMax: 220,
    lifeMin: 0.35,
    sizeMin: 2,
    sizeMax: 4,
  });
  spawnBurst(player.x, player.y, "#ff4d4d", 8, {
    speedMin: 80,
    speedMax: 240,
    lifeMin: 0.3,
    sizeMin: 2,
    sizeMax: 4,
  });
}

function updatePowerUps(dt) {
  if (game.freezeTime > 0) {
    game.freezeTime = Math.max(0, game.freezeTime - dt);
  } else if (game.slowMoTime > 0) {
    game.slowMoTime = Math.max(0, game.slowMoTime - dt);
  }

  const targetScale = game.freezeTime > 0 ? 0 : game.slowMoTime > 0 ? POWER_UP.slowScale : 1;
  const lerpSpeed = game.freezeTime > 0 ? 14 : 5.5;
  game.speedScale += (targetScale - game.speedScale) * Math.min(1, dt * lerpSpeed);
  if (Math.abs(game.speedScale - targetScale) < 0.01) {
    game.speedScale = targetScale;
  }

  for (let i = game.powerUps.length - 1; i >= 0; i -= 1) {
    const powerUp = game.powerUps[i];
    const dx = player.x - powerUp.x;
    const dy = player.y - powerUp.y;
    const reach = player.radius + powerUp.radius;
    if (dx * dx + dy * dy < reach * reach) {
      collectPowerUp(powerUp);
      game.powerUps.splice(i, 1);
      scheduleNextPowerUp();
    }
  }

  const remaining = game.powerUps.length;
  for (const powerUp of game.powerUps) {
    powerUp.life -= dt;
  }
  game.powerUps = game.powerUps.filter((powerUp) => powerUp.life > 0);
  if (remaining > 0 && game.powerUps.length === 0) {
    scheduleNextPowerUp();
  }

  if (game.powerUps.length === 0) {
    game.nextPowerUpIn -= dt;
    if (game.nextPowerUpIn <= 0) {
      spawnPowerUp();
    }
  }

  renderEffectHud();
}

function updateParticles(dt) {
  for (const particle of game.particles) {
    particle.life -= dt;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vx *= 0.92;
    particle.vy *= 0.92;
  }
  game.particles = game.particles.filter((particle) => particle.life > 0);

  for (const burst of game.bursts) {
    burst.life -= dt;
    burst.radius += 220 * dt;
  }
  game.bursts = game.bursts.filter((burst) => burst.life > 0);
}

function renderEffectHud() {
  const chips = [];
  if (game.shield) {
    chips.push('<span class="chip shield">Shield</span>');
  }
  if (game.freezeTime > 0) {
    chips.push(`<span class="chip freeze">Freeze ${game.freezeTime.toFixed(1)}s</span>`);
  }
  if (game.slowMoTime > 0) {
    chips.push(`<span class="chip slow">Slow ${game.slowMoTime.toFixed(1)}s</span>`);
  }
  const html = chips.join("");
  if (html !== lastEffectHud) {
    lastEffectHud = html;
    effectHud.innerHTML = html;
  }
}

// --- Update / draw ---

function updateCountdown(dt) {
  game.countdownTimer += dt;
  const step = COUNTDOWN_STEPS[game.countdownIndex];
  if (!step) {
    beginPlay();
    return;
  }

  if (game.countdownTimer >= step.duration) {
    game.countdownTimer = 0;
    game.countdownIndex += 1;
    if (game.countdownIndex >= COUNTDOWN_STEPS.length) {
      beginPlay();
      return;
    }
    const next = COUNTDOWN_STEPS[game.countdownIndex];
    showBanner(next.text, next.style);
    playCountdownBeep(game.countdownIndex);
  }
}

function update(dt) {
  updateParticles(dt);

  if (game.bannerTime > 0 && game.mode === "play") {
    game.bannerTime -= dt;
    if (game.bannerTime <= 0) {
      hideBanner();
    }
  }

  if (game.mode === "over") {
    if (game.particles.length === 0 && game.bursts.length === 0) {
      game.running = false;
    }
    return;
  }

  if (game.mode === "countdown") {
    updateCountdown(dt);
    return;
  }

  if (game.mode !== "play") {
    return;
  }

  game.elapsed += dt;
  timeEl.textContent = formatTime(game.elapsed);

  const level = getLevel(game.elapsed);
  if (level !== game.level) {
    game.level = level;
    levelEl.textContent = String(level);
    if (level > game.lastAnnouncedLevel) {
      game.lastAnnouncedLevel = level;
      announceLevel(level);
    }
  }

  const scoreTick = Math.floor(game.elapsed / 5);
  if (scoreTick > game.lastScoreTick) {
    game.lastScoreTick = scoreTick;
    // Level-up seconds (15, 30, 45...) already have their own cue.
    if (scoreTick > 0 && scoreTick % 3 !== 0) {
      playScoreTick();
    }
  }

  movePlayer(dt);
  updatePowerUps(dt);

  const difficulty = getDifficulty(game.elapsed);
  const frozen = game.freezeTime > 0;

  if (game.elapsed > 0.45 && !frozen) {
    if (game.obstacles.length < difficulty.maxObstacles) {
      game.spawnTimer += dt;
      while (
        game.spawnTimer >= difficulty.spawnInterval &&
        game.obstacles.length < difficulty.maxObstacles
      ) {
        game.spawnTimer -= difficulty.spawnInterval;
        spawnObstacle(difficulty.speed);

        if (
          Math.random() < difficulty.burstChance &&
          game.obstacles.length < difficulty.maxObstacles
        ) {
          spawnObstacle(difficulty.speed * 1.05);
        }
      }
    } else {
      game.spawnTimer = 0;
    }
  }

  for (const obstacle of game.obstacles) {
    obstacle.x += obstacle.vx * game.speedScale * dt;
    obstacle.y += obstacle.vy * game.speedScale * dt;
  }

  game.obstacles = game.obstacles.filter((obstacle) => !isOffscreen(obstacle));

  for (const obstacle of game.obstacles) {
    if (hitsPlayer(obstacle)) {
      if (game.shield) {
        breakShield(obstacle);
        return;
      }
      endGame();
      return;
    }
  }
}

function getMoveVector() {
  let mx = 0;
  let my = 0;

  if (keys.left) mx -= 1;
  if (keys.right) mx += 1;
  if (keys.up) my -= 1;
  if (keys.down) my += 1;

  mx += joystick.x;
  my += joystick.y;

  const length = Math.sqrt(mx * mx + my * my);
  if (length > 1) {
    mx /= length;
    my /= length;
  }
  return { mx, my, length };
}

function movePlayer(dt) {
  const { mx, my, length } = getMoveVector();
  const moving = length > 0.08;
  if (moving && !game.wasMoving) {
    playMoveStart();
  }
  game.wasMoving = moving;

  player.x += mx * player.speed * dt;
  player.y += my * player.speed * dt;
  clampPlayer();
}

function draw() {
  if (game.width < 1 || game.height < 1) {
    return;
  }

  ctx.clearRect(0, 0, game.width, game.height);
  drawPlayfield();
  drawEffectOverlay();

  for (const obstacle of game.obstacles) {
    drawObstacle(obstacle);
  }

  for (const powerUp of game.powerUps) {
    drawPowerUp(powerUp);
  }

  drawParticles();
  if (player.visible) {
    drawPlayer();
  }
  drawBursts();
}

function drawPlayfield() {
  ctx.fillStyle = "#0c0c14";
  ctx.fillRect(0, 0, game.width, game.height);

  ctx.strokeStyle = "rgba(255, 255, 255, 0.035)";
  ctx.lineWidth = 1;
  const step = 40;
  ctx.beginPath();
  for (let x = step; x < game.width; x += step) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, game.height);
  }
  for (let y = step; y < game.height; y += step) {
    ctx.moveTo(0, y);
    ctx.lineTo(game.width, y);
  }
  ctx.stroke();
}

function drawEffectOverlay() {
  if (game.freezeTime > 0 || game.speedScale < 0.08) {
    const frost = ctx.createRadialGradient(
      game.width / 2,
      game.height / 2,
      Math.min(game.width, game.height) * 0.2,
      game.width / 2,
      game.height / 2,
      Math.max(game.width, game.height) * 0.72
    );
    frost.addColorStop(0, "rgba(126, 240, 255, 0.04)");
    frost.addColorStop(1, "rgba(126, 240, 255, 0.16)");
    ctx.fillStyle = frost;
    ctx.fillRect(0, 0, game.width, game.height);
    return;
  }

  if (game.slowMoTime > 0 || game.speedScale < 0.95) {
    const tint = ctx.createRadialGradient(
      game.width / 2,
      game.height / 2,
      Math.min(game.width, game.height) * 0.25,
      game.width / 2,
      game.height / 2,
      Math.max(game.width, game.height) * 0.7
    );
    tint.addColorStop(0, "rgba(196, 107, 255, 0)");
    tint.addColorStop(1, "rgba(196, 107, 255, 0.14)");
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, game.width, game.height);
  }
}

function drawObstacle(obstacle) {
  ctx.save();
  const frozen = game.freezeTime > 0 || game.speedScale < 0.08;
  ctx.shadowColor = frozen ? "rgba(126, 240, 255, 0.55)" : "rgba(255, 45, 45, 0.65)";
  ctx.shadowBlur = 16;
  ctx.fillStyle = "#ff2d2d";
  roundRect(ctx, obstacle.x, obstacle.y, obstacle.width, obstacle.height, 6);
  ctx.fill();

  if (frozen) {
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(190, 245, 255, 0.7)";
    ctx.lineWidth = 2;
    roundRect(ctx, obstacle.x, obstacle.y, obstacle.width, obstacle.height, 6);
    ctx.stroke();
  }
  ctx.restore();
}

function drawPowerUp(powerUp) {
  const info = POWER_UP_TYPES[powerUp.type];
  const fade = powerUp.life < 1.4 ? Math.max(0.25, powerUp.life / 1.4) : 1;
  const pulse = 1 + Math.sin(game.elapsed * 5) * 0.08;
  const radius = powerUp.radius * pulse;

  ctx.save();
  ctx.globalAlpha = fade;
  ctx.shadowColor = info.glow;
  ctx.shadowBlur = 18;

  ctx.beginPath();
  ctx.arc(powerUp.x, powerUp.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = info.color;
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.beginPath();
  ctx.arc(powerUp.x, powerUp.y, radius * 0.72, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(12, 12, 20, 0.88)";
  ctx.fill();

  ctx.strokeStyle = info.color;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.translate(powerUp.x, powerUp.y);
  ctx.fillStyle = info.color;
  ctx.strokeStyle = info.color;
  if (powerUp.type === "shield") {
    drawShieldIcon();
  } else if (powerUp.type === "slow") {
    drawClockIcon();
  } else {
    drawSnowflakeIcon();
  }
  ctx.restore();
}

function drawShieldIcon() {
  ctx.beginPath();
  ctx.moveTo(0, -7);
  ctx.lineTo(6.5, -4);
  ctx.lineTo(6.5, 1);
  ctx.quadraticCurveTo(6.5, 7, 0, 9.5);
  ctx.quadraticCurveTo(-6.5, 7, -6.5, 1);
  ctx.lineTo(-6.5, -4);
  ctx.closePath();
  ctx.fill();
}

function drawClockIcon() {
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, 7, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -4.5);
  ctx.moveTo(0, 0);
  ctx.lineTo(3.6, 1.6);
  ctx.stroke();
}

function drawSnowflakeIcon() {
  ctx.lineWidth = 1.7;
  ctx.lineCap = "round";
  for (let i = 0; i < 6; i += 1) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.moveTo(0, -7.5);
    ctx.lineTo(0, 7.5);
    ctx.moveTo(0, -4);
    ctx.lineTo(-2.2, -5.4);
    ctx.moveTo(0, -4);
    ctx.lineTo(2.2, -5.4);
    ctx.stroke();
  }
}

function drawParticles() {
  for (const particle of game.particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawBursts() {
  for (const burst of game.bursts) {
    const alpha = Math.max(0, burst.life / burst.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = burst.color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(burst.x, burst.y, burst.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawPlayer() {
  ctx.save();

  if (game.shield) {
    const aura = player.radius + 11 + Math.sin(game.elapsed * 7) * 2;
    ctx.shadowColor = POWER_UP_TYPES.shield.glow;
    ctx.shadowBlur = 22;
    ctx.beginPath();
    ctx.arc(player.x, player.y, aura, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(77, 159, 255, 0.95)";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = "rgba(77, 159, 255, 0.16)";
    ctx.fill();
  }

  ctx.shadowColor = "rgba(92, 225, 255, 0.9)";
  ctx.shadowBlur = 18;

  ctx.beginPath();
  ctx.arc(player.x, player.y, player.radius, 0, Math.PI * 2);
  ctx.fillStyle = "#5ce1ff";
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.beginPath();
  ctx.arc(player.x, player.y, player.radius * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = "#f4fdff";
  ctx.fill();
  ctx.restore();
}

function roundRect(context, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}

function loop(timestamp) {
  if (!game.running) {
    return;
  }

  let dt = 0;
  if (game.lastTimestamp === 0) {
    game.lastTimestamp = timestamp;
  } else {
    dt = Math.min((timestamp - game.lastTimestamp) / 1000, 0.05);
    game.lastTimestamp = timestamp;
  }

  update(dt);
  draw();

  if (game.running) {
    game.animationId = requestAnimationFrame(loop);
  } else {
    game.animationId = null;
  }
}

// --- Input ---

function setKey(event, isDown) {
  switch (event.code) {
    case "ArrowUp":
    case "KeyW":
      keys.up = isDown;
      break;
    case "ArrowDown":
    case "KeyS":
      keys.down = isDown;
      break;
    case "ArrowLeft":
    case "KeyA":
      keys.left = isDown;
      break;
    case "ArrowRight":
    case "KeyD":
      keys.right = isDown;
      break;
    default:
      return;
  }

  event.preventDefault();
}

function isPlayTouchMode() {
  return game.mode === "play" || game.mode === "countdown";
}

function hideJoystick() {
  joystick.active = false;
  joystick.id = null;
  joystick.x = 0;
  joystick.y = 0;
  joystickEl.classList.add("hidden");
  joystickKnob.style.transform = "translate(0px, 0px)";
}

function startJoystick(touch) {
  const rect = stage.getBoundingClientRect();
  joystick.active = true;
  joystick.id = touch.identifier;
  joystick.originX = touch.clientX;
  joystick.originY = touch.clientY;
  joystick.x = 0;
  joystick.y = 0;
  joystickEl.style.left = `${touch.clientX - rect.left}px`;
  joystickEl.style.top = `${touch.clientY - rect.top}px`;
  joystickEl.classList.remove("hidden");
  joystickKnob.style.transform = "translate(0px, 0px)";
}

function moveJoystick(touch) {
  let dx = touch.clientX - joystick.originX;
  let dy = touch.clientY - joystick.originY;
  const length = Math.sqrt(dx * dx + dy * dy);

  if (length > JOYSTICK_RADIUS) {
    dx *= JOYSTICK_RADIUS / length;
    dy *= JOYSTICK_RADIUS / length;
  }

  joystickKnob.style.transform = `translate(${dx}px, ${dy}px)`;

  if (length < JOYSTICK_DEADZONE) {
    joystick.x = 0;
    joystick.y = 0;
    return;
  }

  joystick.x = dx / JOYSTICK_RADIUS;
  joystick.y = dy / JOYSTICK_RADIUS;
}

function onTouchStart(event) {
  if (!isPlayTouchMode() || joystick.active) {
    return;
  }
  event.preventDefault();
  startJoystick(event.changedTouches[0]);
}

function onTouchMove(event) {
  if (!joystick.active) {
    return;
  }
  event.preventDefault();
  for (const touch of event.changedTouches) {
    if (touch.identifier === joystick.id) {
      moveJoystick(touch);
      break;
    }
  }
}

function onTouchEnd(event) {
  if (!joystick.active) {
    return;
  }
  for (const touch of event.changedTouches) {
    if (touch.identifier === joystick.id) {
      hideJoystick();
      break;
    }
  }
}

function preventPageScroll(event) {
  if (isPlayTouchMode() || joystick.active) {
    event.preventDefault();
  }
}

window.addEventListener("keydown", (event) => setKey(event, true));
window.addEventListener("keyup", (event) => setKey(event, false));
window.addEventListener("blur", () => {
  keys.up = false;
  keys.down = false;
  keys.left = false;
  keys.right = false;
  hideJoystick();
});

canvas.addEventListener("touchstart", onTouchStart, { passive: false });
window.addEventListener("touchmove", onTouchMove, { passive: false });
window.addEventListener("touchend", onTouchEnd);
window.addEventListener("touchcancel", onTouchEnd);
document.addEventListener("touchmove", preventPageScroll, { passive: false });

stage.addEventListener("animationend", (event) => {
  if (event.animationName === "stage-shake") {
    stage.classList.remove("shake");
  }
});

deathFlash.addEventListener("animationend", () => {
  deathFlash.classList.remove("show");
});

document.getElementById("start-btn").addEventListener("click", startGame);
document.getElementById("again-btn").addEventListener("click", startGame);
soundBtn.addEventListener("click", toggleSound);
window.addEventListener("resize", resizeCanvas);
if (window.visualViewport) {
  window.visualViewport.addEventListener("resize", resizeCanvas);
}
if (window.ResizeObserver) {
  new ResizeObserver(resizeCanvas).observe(stage);
}

resizeCanvas();
