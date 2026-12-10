import { LEVELS, WORLD_HEIGHT } from "./levels.js";

// ==========================================
// 1. Simple Web Audio Cute Synth SFX
// ==========================================
class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  beep(freq, endFreq, dur, type = "sine", vol = 0.14) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + dur);
  }

  jump() { this.beep(320, 680, 0.14, "sine", 0.14); }
  crouch() { this.beep(260, 170, 0.08, "triangle", 0.1); }
  slide() { this.beep(520, 200, 0.18, "sawtooth", 0.07); }
  hurt() { this.beep(280, 95, 0.28, "sawtooth", 0.14); }
  clear() {
    this.beep(523, 523, 0.12, "triangle", 0.14);
    setTimeout(() => this.beep(659, 659, 0.12, "triangle", 0.14), 100);
    setTimeout(() => this.beep(784, 1046, 0.24, "triangle", 0.16), 200);
  }
  victory() {
    [523, 659, 784, 1046].forEach((f, i) => {
      setTimeout(() => this.beep(f, f * 1.02, 0.22, "triangle", 0.16), i * 110);
    });
  }
}

const sfx = new SoundFX();

// ==========================================
// 2. Physics Constants & Helpers
// ==========================================
const CANVAS_W = 860;
const CANVAS_H = WORLD_HEIGHT;
const CHAR_W = 36;
const H_STAND = 48;
const H_CROUCH = 30;
const H_PRONE = 18;

const GRAV = 1650;
const JUMP_VY = -610;
const RUN_SPEED = 240;
const CROUCH_SPEED = 128;
const PRONE_SPEED = 96;
const SLIDE_SPEED = 355;
const SLIDE_DURATION = 0.34;
const COYOTE_MAX = 0.11;
const JUMP_BUF_MAX = 0.12;
const HURT_TIME = 0.5;

function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = String(Math.floor(s / 60)).padStart(2, "0");
  const r = String(s % 60).padStart(2, "0");
  return `${m}:${r}`;
}

function getSynergyRating(fails, timeSec) {
  if (fails <= 1 && timeSec <= 70) {
    return { grade: "S+", title: "灵魂双胞胎！", desc: "几乎零失误通关，你们简直共用一个大脑！" };
  }
  if (fails <= 4) {
    return { grade: "S", title: "天作之合！", desc: "配合行云流水，糖果实验室轻松拿下！" };
  }
  if (fails <= 9) {
    return { grade: "A", title: "默契搭档！", desc: "偶有小插曲，但关键时刻稳如泰山！" };
  }
  if (fails <= 16) {
    return { grade: "B", title: "欢喜冤家！", desc: "一路互相吐槽一路冲过终点，节目效果拉满！" };
  }
  return { grade: "C", title: "互相伤害大师！", desc: "虽然翻车无数次，但永不放弃就是最强默契！" };
}

// ==========================================
// 3. DOM Elements & App State
// ==========================================
const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");

const elHud = document.getElementById("hud");
const elHudLevel = document.getElementById("hud-level");
const elHudRole = document.getElementById("hud-role");
const elHudPartnerKeys = document.getElementById("hud-partner-keys");
const elHudTimer = document.getElementById("hud-timer");
const elHudFails = document.getElementById("hud-fails");
const elBanner = document.getElementById("banner");
const elRotateTip = document.getElementById("rotate-tip");
const elTouchControls = document.getElementById("touch-controls");
const elPadDir = document.getElementById("pad-dir");
const elPadAct = document.getElementById("pad-act");
const elPadLocal = document.getElementById("pad-local");

const screenHome = document.getElementById("screen-home");
const screenLobby = document.getElementById("screen-lobby");
const screenVictory = document.getElementById("screen-victory");
const elHomeError = document.getElementById("home-error");
const inputRoomCode = document.getElementById("input-room-code");

const elLobbyRoomCode = document.getElementById("lobby-room-code");
const elSlotDir = document.getElementById("slot-dir");
const elSlotAct = document.getElementById("slot-act");
const elSlotDirStatus = document.getElementById("slot-dir-status");
const elSlotActStatus = document.getElementById("slot-act-status");
const elLobbyHint = document.getElementById("lobby-hint");
const btnSwapRoles = document.getElementById("btn-swap-roles");
const btnStartGame = document.getElementById("btn-start-game");
const elGuestWait = document.getElementById("guest-wait-msg");

const app = {
  mode: "home", // "home" | "lobby" | "playing" | "victory"
  isLocal: false,
  roomCode: "",
  ws: null,
  you: { id: "", isHost: true, role: "dir" }, // role: "dir" | "act"
  players: [],
  hideRotateTip: false,

  // Combined inputs
  localKeys: { left: false, right: false, jump: false, crouch: false, prone: false },
  remoteKeys: { left: false, right: false, jump: false, crouch: false, prone: false },
  lastSentInputJson: "",

  // Game simulation state
  levelIndex: 0,
  worldTime: 0,
  runTime: 0,
  fails: 0,
  cameraX: 0,
  levelClearTimer: 0,
  particles: [],

  player: {
    x: 80,
    y: 330,
    w: CHAR_W,
    h: H_STAND,
    vx: 0,
    vy: 0,
    facing: 1,
    grounded: false,
    coyote: 0,
    jumpBuffer: 0,
    prevJump: false,
    prevProne: false,
    prevCrouch: false,
    pose: "stand", // "stand" | "run" | "jump" | "crouch" | "slide" | "prone" | "hurt"
    slideTimer: 0,
    hurtTimer: 0,
    squashX: 1,
    squashY: 1,
    animT: 0,
  },

  // Guest interpolation target
  netTarget: null,
  lastBroadcastAt: 0,
  pingInterval: null,
};

// ==========================================
// 4. Screen & UI Helpers
// ==========================================
function showError(msg) {
  elHomeError.textContent = msg;
  elHomeError.classList.remove("hidden");
}

function clearError() {
  elHomeError.classList.add("hidden");
}

let bannerTimeout = null;
function showBanner(text, ms = 1700) {
  elBanner.textContent = text;
  elBanner.classList.remove("hidden");
  clearTimeout(bannerTimeout);
  bannerTimeout = setTimeout(() => elBanner.classList.add("hidden"), ms);
}

function updateOrientationTip() {
  if (app.mode !== "playing" || app.hideRotateTip) {
    elRotateTip.classList.add("hidden");
    return;
  }
  const isPortrait = window.innerHeight > window.innerWidth && window.innerWidth < 700;
  elRotateTip.classList.toggle("hidden", !isPortrait);
}

function updateControlsVisibility() {
  const playing = app.mode === "playing";
  elHud.classList.toggle("hidden", !playing);
  elTouchControls.classList.toggle("hidden", !playing);
  elPadDir.classList.add("hidden");
  elPadAct.classList.add("hidden");
  elPadLocal.classList.add("hidden");

  if (!playing) return;

  if (app.isLocal) {
    elPadLocal.classList.remove("hidden");
    elHudRole.textContent = "本地全控试玩";
  } else if (app.you.role === "dir") {
    elPadDir.classList.remove("hidden");
    elHudRole.textContent = "你是：方向手 (←/→)";
  } else {
    elPadAct.classList.remove("hidden");
    elHudRole.textContent = "你是：动作手 (跳/蹲/趴)";
  }
  updateOrientationTip();
}

function switchScreen(mode) {
  app.mode = mode;
  screenHome.classList.toggle("hidden", mode !== "home");
  screenLobby.classList.toggle("hidden", mode !== "lobby");
  screenVictory.classList.toggle("hidden", mode !== "victory");
  updateControlsVisibility();
}

function renderLobbyUI() {
  elLobbyRoomCode.textContent = app.roomCode;

  const dirPlayer = app.players.find((p) => p.role === "dir");
  const actPlayer = app.players.find((p) => p.role === "act");

  elSlotDir.classList.toggle("ready", Boolean(dirPlayer));
  elSlotDir.classList.toggle("mine", dirPlayer && dirPlayer.id === app.you.id);
  elSlotDirStatus.textContent = dirPlayer
    ? dirPlayer.id === app.you.id
      ? "你（已就位）"
      : "搭档（已就位）"
    : "等待加入...";

  elSlotAct.classList.toggle("ready", Boolean(actPlayer));
  elSlotAct.classList.toggle("mine", actPlayer && actPlayer.id === app.you.id);
  elSlotActStatus.textContent = actPlayer
    ? actPlayer.id === app.you.id
      ? "你（已就位）"
      : "搭档（已就位）"
    : "等待加入...";

  const count = app.players.length;
  const isHost = app.you.isHost;

  btnSwapRoles.classList.toggle("hidden", !isHost);
  btnStartGame.classList.toggle("hidden", !isHost);
  elGuestWait.classList.toggle("hidden", isHost);

  if (isHost) {
    btnStartGame.disabled = count < 2;
    btnStartGame.textContent = count < 2 ? `等待搭档加入 (${count}/2)` : "🚀 默契出发！开始闯关";
  }
}

function renderVictoryUI() {
  const { grade, title, desc } = getSynergyRating(app.fails, app.runTime);
  document.getElementById("victory-grade").textContent = grade;
  document.getElementById("victory-title").textContent = title;
  document.getElementById("victory-desc").textContent = desc;
  document.getElementById("stat-time").textContent = formatTime(app.runTime);
  document.getElementById("stat-fails").textContent = String(app.fails);

  const canControlReplay = app.isLocal || app.you.isHost;
  document.getElementById("btn-replay-swap").classList.toggle("hidden", app.isLocal || !canControlReplay);
  document.getElementById("btn-replay-same").classList.toggle("hidden", !canControlReplay);
}

// ==========================================
// 5. Networking (WebSocket to Durable Object)
// ==========================================
function closeSocket() {
  if (app.pingInterval) {
    clearInterval(app.pingInterval);
    app.pingInterval = null;
  }
  if (app.ws) {
    app.ws.onclose = null;
    app.ws.onerror = null;
    app.ws.onmessage = null;
    try {
      app.ws.close();
    } catch {}
    app.ws = null;
  }
}

function sendWS(obj) {
  if (app.ws && app.ws.readyState === WebSocket.OPEN) {
    app.ws.send(JSON.stringify(obj));
  }
}

function connectToRoom(rawCode) {
  const code = rawCode.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  if (code.length < 3 || code.length > 8) {
    showError("请输入 4 位数字或字母房间号哦！");
    return;
  }

  clearError();
  closeSocket();
  app.isLocal = false;
  app.roomCode = code;

  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const wsUrl = `${proto}//${location.host}/ws/${code}`;
  const ws = new WebSocket(wsUrl);
  app.ws = ws;

  ws.onopen = () => {
    app.pingInterval = setInterval(() => sendWS({ type: "ping", t: Date.now() }), 15000);
  };

  ws.onmessage = (ev) => {
    let msg;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }

    if (msg.type === "error") {
      showError(msg.message || "连接房间失败");
      if (msg.code === "ROOM_FULL") {
        closeSocket();
        switchScreen("home");
      }
      return;
    }

    if (msg.type === "welcome") {
      app.you = msg.you;
      app.roomCode = msg.roomCode;
      history.replaceState(null, "", `?room=${app.roomCode}`);
      switchScreen("lobby");
      return;
    }

    if (msg.type === "room_state") {
      app.you = msg.you;
      app.players = msg.players || [];
      if (msg.partnerLeft && app.mode === "playing") {
        showBanner("搭档断开了连接，已回到房间等待重连", 2400);
        switchScreen("lobby");
      }
      if (msg.swapped && app.mode === "lobby") {
        elLobbyHint.textContent = "已互换分工！看看你现在负责哪一边~";
      }
      renderLobbyUI();
      updateControlsVisibility();
      return;
    }

    if (msg.type === "game_start") {
      startRun(msg.levelIndex || 0);
      return;
    }

    if (msg.type === "remote_input") {
      app.remoteKeys = { ...app.remoteKeys, ...msg.keys };
      return;
    }

    if (msg.type === "state" && !app.you.isHost) {
      applyNetworkSnapshot(msg.s);
      return;
    }

    if (msg.type === "event" && !app.you.isHost) {
      handleNetworkEvent(msg.name, msg.payload || {});
      return;
    }

    if (msg.type === "back_lobby") {
      switchScreen("lobby");
      renderLobbyUI();
    }
  };

  ws.onerror = () => {
    showError("网络连接异常，请检查网络后重试");
  };

  ws.onclose = () => {
    if (app.mode === "lobby" || app.mode === "playing") {
      showError("与房间断开连接，可以重新输入房间号加入");
      switchScreen("home");
    }
  };
}

function syncLocalInputIfChanged() {
  if (app.isLocal || app.mode !== "playing") return;
  const payload =
    app.you.role === "dir"
      ? { left: app.localKeys.left, right: app.localKeys.right }
      : { jump: app.localKeys.jump, crouch: app.localKeys.crouch, prone: app.localKeys.prone };
  const json = JSON.stringify(payload);
  if (json !== app.lastSentInputJson) {
    app.lastSentInputJson = json;
    sendWS({ type: "input", keys: payload });
  }
}

function getCombinedKeys() {
  if (app.isLocal) {
    return app.localKeys;
  }
  if (app.you.role === "dir") {
    return {
      left: app.localKeys.left,
      right: app.localKeys.right,
      jump: app.remoteKeys.jump,
      crouch: app.remoteKeys.crouch,
      prone: app.remoteKeys.prone,
    };
  }
  return {
    left: app.remoteKeys.left,
    right: app.remoteKeys.right,
    jump: app.localKeys.jump,
    crouch: app.localKeys.crouch,
    prone: app.localKeys.prone,
  };
}

// ==========================================
// 6. Level & Physics Engine
// ==========================================
function getCurrentLevel() {
  return LEVELS[app.levelIndex] || LEVELS[0];
}

function getMovingPlatformRect(mp, t) {
  const offset = ((Math.sin(t * mp.speed + mp.phase) + 1) * 0.5) * mp.range;
  const x = mp.axis === "x" ? mp.x + offset : mp.x;
  const y = mp.axis === "y" ? mp.y + offset : mp.y;
  return { x, y, w: mp.w, h: mp.h, style: "moving", id: mp.id };
}

function isLaserActive(laser, t) {
  if (!laser.period || laser.period <= 0) return true;
  return (t % laser.period) < laser.onTime;
}

function getAllSolids(level, t) {
  const solids = [...level.platforms];
  for (const mp of level.movingPlatforms) {
    solids.push(getMovingPlatformRect(mp, t));
  }
  return solids;
}

function canOccupyRect(x, y, w, h, solids) {
  const box = { x: x + 2, y: y + 1, w: w - 4, h: h - 2 };
  for (const s of solids) {
    if (rectsOverlap(box, s)) return false;
  }
  return true;
}

function spawnParticles(x, y, color, count = 8) {
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const spd = 40 + Math.random() * 140;
    app.particles.push({
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 50,
      life: 0.35 + Math.random() * 0.25,
      maxLife: 0.6,
      r: 3 + Math.random() * 4,
      color,
    });
  }
}

function loadLevel(index, resetRunStats = false) {
  app.levelIndex = index;
  app.levelClearTimer = 0;
  if (resetRunStats) {
    app.runTime = 0;
    app.fails = 0;
    app.worldTime = 0;
  }
  respawnPlayer(false);
  const lvl = getCurrentLevel();
  elHudLevel.textContent = lvl.name;
  showBanner(`${lvl.name} · ${lvl.subtitle}`, 2100);
}

function startRun(startLevelIndex = 0) {
  app.localKeys = { left: false, right: false, jump: false, crouch: false, prone: false };
  app.remoteKeys = { left: false, right: false, jump: false, crouch: false, prone: false };
  app.lastSentInputJson = "";
  app.netTarget = null;
  switchScreen("playing");
  loadLevel(startLevelIndex, true);
}

function respawnPlayer(countFail = true) {
  const lvl = getCurrentLevel();
  const p = app.player;
  p.x = lvl.spawn.x;
  p.y = lvl.spawn.y;
  p.w = CHAR_W;
  p.h = H_STAND;
  p.vx = 0;
  p.vy = 0;
  p.facing = 1;
  p.grounded = false;
  p.coyote = 0;
  p.jumpBuffer = 0;
  p.pose = "stand";
  p.slideTimer = 0;
  p.hurtTimer = 0;
  p.squashX = 1;
  p.squashY = 1;
  if (countFail) {
    app.fails += 1;
  }
}

function triggerHurt() {
  const p = app.player;
  if (p.hurtTimer > 0) return;
  p.hurtTimer = HURT_TIME;
  p.pose = "hurt";
  p.vx = -p.facing * 90;
  p.vy = -260;
  sfx.hurt();
  spawnParticles(p.x + p.w / 2, p.y + p.h / 2, "#ff6b9d", 14);
  if (!app.isLocal && app.you.isHost) {
    sendWS({ type: "event", name: "hurt", payload: { x: p.x, y: p.y } });
  }
}

function stepSimulation(dt) {
  const lvl = getCurrentLevel();
  const p = app.player;
  const keys = getCombinedKeys();

  app.worldTime += dt;
  app.runTime += dt;
  p.animT += dt;

  // Recover squash/stretch
  p.squashX += (1 - p.squashX) * Math.min(1, dt * 14);
  p.squashY += (1 - p.squashY) * Math.min(1, dt * 14);

  // Level clear pause before next level
  if (app.levelClearTimer > 0) {
    app.levelClearTimer -= dt;
    if (app.levelClearTimer <= 0) {
      if (app.levelIndex + 1 < LEVELS.length) {
        loadLevel(app.levelIndex + 1, false);
        if (!app.isLocal && app.you.isHost) {
          sendWS({ type: "event", name: "next_level", payload: { levelIndex: app.levelIndex } });
        }
      } else {
        sfx.victory();
        switchScreen("victory");
        renderVictoryUI();
        if (!app.isLocal && app.you.isHost) {
          sendWS({
            type: "event",
            name: "victory",
            payload: { runTime: app.runTime, fails: app.fails },
          });
        }
      }
    }
    return;
  }

  // Hurt bounce & 0.5s fast respawn
  if (p.hurtTimer > 0) {
    p.hurtTimer -= dt;
    p.vy += GRAV * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.hurtTimer <= 0) {
      respawnPlayer(true);
    }
    return;
  }

  const prevSolids = getAllSolids(lvl, app.worldTime - dt);
  const solids = getAllSolids(lvl, app.worldTime);

  // Carry player with moving platform if standing on one
  if (p.grounded) {
    for (let i = 0; i < lvl.movingPlatforms.length; i++) {
      const prevRect = getMovingPlatformRect(lvl.movingPlatforms[i], app.worldTime - dt);
      const currRect = getMovingPlatformRect(lvl.movingPlatforms[i], app.worldTime);
      const footOn =
        Math.abs(p.y + p.h - prevRect.y) <= 4 &&
        p.x + p.w > prevRect.x + 2 &&
        p.x < prevRect.x + prevRect.w - 2;
      if (footOn) {
        p.x += currRect.x - prevRect.x;
        p.y += currRect.y - prevRect.y;
        break;
      }
    }
  }

  // Determine desired height with hold-to-crouch, hold-to-prone/slide, and ceiling safety!
  const moveDir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  if (moveDir !== 0 && p.slideTimer <= 0) {
    p.facing = moveDir;
  }

  const wantProne = keys.prone;
  const wantCrouch = !wantProne && keys.crouch;

  // Trigger slide burst when pressing prone while moving on ground
  if (wantProne && !p.prevProne && p.grounded && Math.abs(p.vx) > 65) {
    p.slideTimer = SLIDE_DURATION;
    p.squashX = 1.3;
    p.squashY = 0.72;
    sfx.slide();
    spawnParticles(p.x + p.w / 2, p.y + p.h, "#a182ff", 7);
  }
  if (!wantProne) {
    p.slideTimer = 0;
  }
  if (p.slideTimer > 0) {
    p.slideTimer = Math.max(0, p.slideTimer - dt);
  }
  if (wantCrouch && !p.prevCrouch && p.grounded) {
    p.squashX = 1.18;
    p.squashY = 0.82;
    sfx.crouch();
  }

  // Target height with ceiling protection (防卡头保护)
  let targetH = H_STAND;
  if (wantProne) {
    targetH = H_PRONE;
  } else if (wantCrouch) {
    targetH = H_CROUCH;
  }

  const bottomY = p.y + p.h;
  if (targetH > p.h) {
    // Trying to stand up (or rise from prone -> crouch)
    if (canOccupyRect(p.x, bottomY - targetH, p.w, targetH, solids)) {
      p.y = bottomY - targetH;
      p.h = targetH;
    } else if (targetH === H_STAND && p.h === H_PRONE && canOccupyRect(p.x, bottomY - H_CROUCH, p.w, H_CROUCH, solids)) {
      // Can rise partially to crouch under a crouch tunnel
      p.y = bottomY - H_CROUCH;
      p.h = H_CROUCH;
    }
    // Otherwise stay at current lower height until clear!
  } else if (targetH < p.h) {
    p.y = bottomY - targetH;
    p.h = targetH;
  }

  // Horizontal velocity
  if (p.slideTimer > 0 && p.h === H_PRONE) {
    p.vx = p.facing * SLIDE_SPEED;
    if (Math.random() < 0.45) {
      spawnParticles(p.x + (p.facing > 0 ? 4 : p.w - 4), p.y + p.h - 2, "#d8ccff", 1);
    }
  } else {
    const maxSpeed = p.h === H_PRONE ? PRONE_SPEED : p.h === H_CROUCH ? CROUCH_SPEED : RUN_SPEED;
    const accel = p.grounded ? 1900 : 1200;
    const targetVx = moveDir * maxSpeed;
    if (p.vx < targetVx) p.vx = Math.min(targetVx, p.vx + accel * dt);
    else if (p.vx > targetVx) p.vx = Math.max(targetVx, p.vx - accel * dt);
  }

  // Jump buffering + coyote time + variable jump height
  if (keys.jump && !p.prevJump) {
    p.jumpBuffer = JUMP_BUF_MAX;
  } else {
    p.jumpBuffer = Math.max(0, p.jumpBuffer - dt);
  }

  if (p.grounded) {
    p.coyote = COYOTE_MAX;
  } else {
    p.coyote = Math.max(0, p.coyote - dt);
  }

  if (p.jumpBuffer > 0 && p.coyote > 0) {
    // Only jump if not trapped under a low ceiling (or allow low hop if clear above)
    if (canOccupyRect(p.x, p.y - 4, p.w, p.h, solids)) {
      p.vy = JUMP_VY;
      p.grounded = false;
      p.coyote = 0;
      p.jumpBuffer = 0;
      p.slideTimer = 0;
      p.squashX = 0.78;
      p.squashY = 1.26;
      sfx.jump();
      spawnParticles(p.x + p.w / 2, p.y + p.h, "#ffffff", 6);
    }
  }

  // Short hop when releasing jump early while rising
  if (!keys.jump && p.vy < -210) {
    p.vy *= 0.84;
  }

  // Gravity
  p.vy = Math.min(920, p.vy + GRAV * dt);

  // Move X & resolve collisions
  p.x += p.vx * dt;
  p.x = Math.max(0, Math.min(lvl.width - p.w, p.x));
  for (const s of solids) {
    if (rectsOverlap(p, s)) {
      if (p.vx > 0) {
        p.x = s.x - p.w;
        p.vx = 0;
      } else if (p.vx < 0) {
        p.x = s.x + s.w;
        p.vx = 0;
      }
    }
  }

  // Move Y & resolve collisions
  const wasGrounded = p.grounded;
  p.grounded = false;
  p.y += p.vy * dt;
  for (const s of solids) {
    if (rectsOverlap(p, s)) {
      if (p.vy > 0) {
        p.y = s.y - p.h;
        if (!wasGrounded && p.vy > 180) {
          p.squashX = 1.24;
          p.squashY = 0.78;
          spawnParticles(p.x + p.w / 2, p.y + p.h, "#ffe0b8", 4);
        }
        p.vy = 0;
        p.grounded = true;
      } else if (p.vy < 0) {
        p.y = s.y + s.h;
        p.vy = 0;
      }
    }
  }

  // Determine visual pose
  if (!p.grounded) {
    p.pose = p.h === H_PRONE ? "prone" : p.h === H_CROUCH ? "crouch" : "jump";
  } else if (p.h === H_PRONE) {
    p.pose = p.slideTimer > 0 ? "slide" : "prone";
  } else if (p.h === H_CROUCH) {
    p.pose = "crouch";
  } else if (Math.abs(p.vx) > 25) {
    p.pose = "run";
  } else {
    p.pose = "stand";
  }

  p.prevJump = keys.jump;
  p.prevProne = keys.prone;
  p.prevCrouch = keys.crouch;

  // Hazards: fall into pit
  if (p.y > WORLD_HEIGHT + 60) {
    triggerHurt();
    return;
  }

  // Hazards: spikes (slightly forgiving hitbox)
  const hurtBox = { x: p.x + 5, y: p.y + 3, w: p.w - 10, h: p.h - 4 };
  for (const sp of lvl.spikes) {
    if (rectsOverlap(hurtBox, { x: sp.x + 3, y: sp.y + 4, w: sp.w - 6, h: sp.h - 4 })) {
      triggerHurt();
      return;
    }
  }

  // Hazards: lasers
  for (const ls of lvl.lasers) {
    if (isLaserActive(ls, app.worldTime) && rectsOverlap(hurtBox, ls)) {
      triggerHurt();
      return;
    }
  }

  // Goal reached!
  const goalBox = { x: lvl.goal.x - 22, y: lvl.goal.y - 90, w: 48, h: 90 };
  if (rectsOverlap(p, goalBox)) {
    app.levelClearTimer = 1.35;
    sfx.clear();
    spawnParticles(lvl.goal.x, lvl.goal.y - 50, "#ff6b9d", 16);
    spawnParticles(lvl.goal.x, lvl.goal.y - 50, "#ffd84d", 16);
    const msg = app.levelIndex + 1 < LEVELS.length ? `🎉 过关啦！准备进入第 ${app.levelIndex + 2} 关...` : "🏆 全部通关！正在结算默契评分...";
    showBanner(msg, 1400);
    if (!app.isLocal && app.you.isHost) {
      sendWS({ type: "event", name: "level_clear", payload: { levelIndex: app.levelIndex } });
    }
  }
}

function applyNetworkSnapshot(s) {
  if (!s) return;
  if (typeof s.li === "number" && s.li !== app.levelIndex) {
    app.levelIndex = s.li;
    elHudLevel.textContent = getCurrentLevel().name;
  }
  app.worldTime = s.wt;
  app.runTime = s.rt;
  app.fails = s.f;
  app.netTarget = {
    x: s.x,
    y: s.y,
    h: s.h,
    facing: s.fc,
    pose: s.po,
    hurtTimer: s.ht,
  };
}

function handleNetworkEvent(name, payload) {
  if (name === "hurt") {
    sfx.hurt();
    spawnParticles((payload.x || app.player.x) + 18, (payload.y || app.player.y) + 18, "#ff6b9d", 14);
  } else if (name === "level_clear") {
    sfx.clear();
    const lvl = getCurrentLevel();
    spawnParticles(lvl.goal.x, lvl.goal.y - 50, "#ffd84d", 20);
    const msg =
      payload.levelIndex + 1 < LEVELS.length
        ? `🎉 过关啦！准备进入第 ${payload.levelIndex + 2} 关...`
        : "🏆 全部通关！正在结算默契评分...";
    showBanner(msg, 1400);
  } else if (name === "next_level") {
    loadLevel(payload.levelIndex, false);
  } else if (name === "victory") {
    app.runTime = payload.runTime ?? app.runTime;
    app.fails = payload.fails ?? app.fails;
    sfx.victory();
    switchScreen("victory");
    renderVictoryUI();
  }
}

// ==========================================
// 7. Q-Style Candy Lab Renderer
// ==========================================
function drawRoundedRect(c, x, y, w, h, r) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}

function renderGame() {
  const lvl = getCurrentLevel();
  const p = app.player;

  // Smooth camera follow
  const targetCam = Math.max(0, Math.min(lvl.width - CANVAS_W, p.x - CANVAS_W * 0.36));
  app.cameraX += (targetCam - app.cameraX) * 0.14;
  const camX = app.cameraX;

  // Sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
  sky.addColorStop(0, lvl.theme.skyTop);
  sky.addColorStop(1, lvl.theme.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // Parallax clouds
  ctx.fillStyle = "rgba(255, 255, 255, 0.8)";
  for (let i = 0; i < 7; i++) {
    const cx = ((i * 220 - camX * 0.18 + app.worldTime * 8) % (CANVAS_W + 240)) - 120;
    const cy = 58 + (i % 3) * 34;
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.arc(cx + 22, cy - 8, 28, 0, Math.PI * 2);
    ctx.arc(cx + 48, cy, 22, 0, Math.PI * 2);
    ctx.fill();
  }

  // Parallax candy hills
  ctx.fillStyle = lvl.theme.hillA;
  ctx.beginPath();
  ctx.moveTo(0, CANVAS_H);
  for (let x = 0; x <= CANVAS_W + 40; x += 40) {
    const h = Math.sin((x + camX * 0.25) * 0.008) * 36 + 330;
    ctx.lineTo(x, h);
  }
  ctx.lineTo(CANVAS_W, CANVAS_H);
  ctx.fill();

  ctx.fillStyle = lvl.theme.hillB;
  ctx.beginPath();
  ctx.moveTo(0, CANVAS_H);
  for (let x = 0; x <= CANVAS_W + 40; x += 40) {
    const h = Math.cos((x + camX * 0.45) * 0.011) * 24 + 365;
    ctx.lineTo(x, h);
  }
  ctx.lineTo(CANVAS_W, CANVAS_H);
  ctx.fill();

  ctx.save();
  ctx.translate(-camX, 0);

  // Signposts
  for (const sign of lvl.signs) {
    ctx.fillStyle = "#c98b5b";
    ctx.fillRect(sign.x - 4, sign.y - 54, 8, 54);
    ctx.fillStyle = "#fff9ec";
    ctx.strokeStyle = "#e08c65";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(sign.x - 54, sign.y - 84, 108, 34, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#5c3d31";
    ctx.font = "bold 13px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(sign.text, sign.x, sign.y - 62);
  }

  // Platforms
  for (const plat of lvl.platforms) {
    if (plat.style === "biscuit") {
      // Cream biscuit body
      ctx.fillStyle = "#f2b872";
      drawRoundedRect(ctx, plat.x, plat.y, plat.w, plat.h, 10);
      // Strawberry/cream frosting top
      ctx.fillStyle = "#ff85b3";
      drawRoundedRect(ctx, plat.x, plat.y, plat.w, 12, 8);
      ctx.fillStyle = "#fff5f9";
      for (let bx = plat.x + 16; bx < plat.x + plat.w - 12; bx += 36) {
        ctx.beginPath();
        ctx.arc(bx, plat.y + 6, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      // Biscuit dimples
      ctx.fillStyle = "#d9984e";
      for (let bx = plat.x + 22; bx < plat.x + plat.w - 16; bx += 42) {
        ctx.beginPath();
        ctx.arc(bx, plat.y + 26, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Candy steel tunnel block
      ctx.fillStyle = "#8a99b8";
      drawRoundedRect(ctx, plat.x, plat.y, plat.w, plat.h, 8);
      ctx.fillStyle = "#ffd166";
      ctx.fillRect(plat.x + 4, plat.y + plat.h - 10, plat.w - 8, 6);
      ctx.strokeStyle = "#5c6985";
      ctx.lineWidth = 2;
      ctx.strokeRect(plat.x + 2, plat.y + 2, plat.w - 4, plat.h - 4);
    }
  }

  // Moving clockwork platforms
  for (const mp of lvl.movingPlatforms) {
    const r = getMovingPlatformRect(mp, app.worldTime);
    // Track line
    ctx.strokeStyle = "rgba(138, 153, 184, 0.45)";
    ctx.lineWidth = 4;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(mp.x + mp.w / 2, mp.y + mp.h / 2);
    ctx.lineTo(mp.x + mp.range + mp.w / 2, mp.y + mp.h / 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "#4db8ff";
    drawRoundedRect(ctx, r.x, r.y, r.w, r.h, 10);
    ctx.fillStyle = "#fff";
    ctx.fillRect(r.x + 10, r.y + 5, r.w - 20, 5);
    // Cute gear dots
    ctx.fillStyle = "#ffd166";
    ctx.beginPath();
    ctx.arc(r.x + 14, r.y + 15, 4, 0, Math.PI * 2);
    ctx.arc(r.x + r.w - 14, r.y + 15, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Spikes
  for (const sp of lvl.spikes) {
    const count = Math.max(2, Math.floor(sp.w / 16));
    const sw = sp.w / count;
    for (let i = 0; i < count; i++) {
      const sx = sp.x + i * sw;
      ctx.fillStyle = i % 2 === 0 ? "#ff4d6d" : "#ff8fa3";
      ctx.beginPath();
      ctx.moveTo(sx, sp.y + sp.h);
      ctx.lineTo(sx + sw / 2, sp.y);
      ctx.lineTo(sx + sw, sp.y + sp.h);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Lasers
  for (const ls of lvl.lasers) {
    const active = isLaserActive(ls, app.worldTime);
    // Emitters
    ctx.fillStyle = "#545d78";
    if (ls.orientation === "h") {
      drawRoundedRect(ctx, ls.x - 10, ls.y - 4, 12, ls.h + 8, 4);
      drawRoundedRect(ctx, ls.x + ls.w - 2, ls.y - 4, 12, ls.h + 8, 4);
    } else {
      drawRoundedRect(ctx, ls.x - 4, ls.y - 10, ls.w + 8, 12, 4);
      drawRoundedRect(ctx, ls.x - 4, ls.y + ls.h - 2, ls.w + 8, 12, 4);
    }

    if (active) {
      const pulse = 0.78 + Math.sin(app.worldTime * 22) * 0.22;
      ctx.fillStyle = `rgba(255, 59, 107, ${0.35 * pulse})`;
      ctx.fillRect(ls.x - 3, ls.y - 3, ls.w + 6, ls.h + 6);
      ctx.fillStyle = "#ff2e63";
      ctx.fillRect(ls.x, ls.y, ls.w, ls.h);
      ctx.fillStyle = "#fff0f5";
      if (ls.orientation === "h") {
        ctx.fillRect(ls.x, ls.y + 3, ls.w, 4);
      } else {
        ctx.fillRect(ls.x + 3, ls.y, 4, ls.h);
      }
    } else {
      // Warning dotted guide when off
      ctx.strokeStyle = "rgba(255, 46, 99, 0.35)";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(ls.x + ls.w / 2, ls.y);
      ctx.lineTo(ls.x + ls.w / 2, ls.y + ls.h);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // Rainbow Finish Flag
  const gx = lvl.goal.x;
  const gy = lvl.goal.y;
  ctx.fillStyle = "#ffe066";
  ctx.fillRect(gx - 4, gy - 96, 8, 96);
  ctx.fillStyle = "#ff9f1c";
  ctx.beginPath();
  ctx.arc(gx, gy - 98, 8, 0, Math.PI * 2);
  ctx.fill();
  const wave = Math.sin(app.worldTime * 6) * 4;
  const flagColors = ["#ff595e", "#ffca3a", "#8ac926", "#1982c4"];
  flagColors.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.fillRect(gx + 4, gy - 92 + i * 10, 48 + wave * (i % 2 === 0 ? 1 : -0.5), 10);
  });

  // Draw Chibi Character「小团子」
  drawTuanzi(p);

  // Particles
  for (const pt of app.particles) {
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  ctx.restore();
}

function drawTuanzi(p) {
  const cx = p.x + p.w / 2;
  const bottomY = p.y + p.h;
  const bob = p.pose === "run" ? Math.abs(Math.sin(p.animT * 14)) * 4 : 0;

  ctx.save();
  ctx.translate(cx, bottomY - bob);
  ctx.scale(p.squashX, p.squashY);

  const drawW = p.pose === "prone" || p.pose === "slide" ? p.w + 10 : p.pose === "crouch" ? p.w + 5 : p.w;
  const drawH = p.h;

  // Soft shadow on ground
  if (p.grounded) {
    ctx.fillStyle = "rgba(80, 50, 70, 0.18)";
    ctx.beginPath();
    ctx.ellipse(0, bob, drawW * 0.45, 5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Little feet
  if (p.pose !== "prone" && p.pose !== "slide") {
    const legSwing = p.pose === "run" ? Math.sin(p.animT * 16) * 5 : 0;
    ctx.fillStyle = "#ff85b3";
    ctx.beginPath();
    ctx.arc(-8 + legSwing, -3, 5, 0, Math.PI * 2);
    ctx.arc(8 - legSwing, -3, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Mochi body
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#3a2e39";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(-drawW / 2, -drawH, drawW, drawH - 2, Math.min(18, drawH * 0.5));
  ctx.fill();
  ctx.stroke();

  // Cute headband / sprout
  ctx.fillStyle = p.pose === "slide" ? "#a182ff" : "#ff6b9d";
  ctx.fillRect(-drawW / 2 + 4, -drawH + 4, drawW - 8, Math.min(7, drawH * 0.3));

  // Face (shifted slightly in facing direction)
  const fx = p.facing * 4;
  const eyeY = -drawH * 0.48;

  // Rosy cheeks
  ctx.fillStyle = "rgba(255, 133, 179, 0.65)";
  ctx.beginPath();
  ctx.arc(fx - 9, eyeY + 4, 3.5, 0, Math.PI * 2);
  ctx.arc(fx + 9, eyeY + 4, 3.5, 0, Math.PI * 2);
  ctx.fill();

  // Eyes based on pose
  ctx.fillStyle = "#3a2e39";
  ctx.strokeStyle = "#3a2e39";
  ctx.lineWidth = 2.2;
  if (p.pose === "hurt") {
    // X_X dizzy eyes
    [-6, 6].forEach((ox) => {
      ctx.beginPath();
      ctx.moveTo(fx + ox - 3, eyeY - 3);
      ctx.lineTo(fx + ox + 3, eyeY + 3);
      ctx.moveTo(fx + ox + 3, eyeY - 3);
      ctx.lineTo(fx + ox - 3, eyeY + 3);
      ctx.stroke();
    });
  } else if (p.pose === "crouch" || p.pose === "prone" || p.pose === "slide") {
    // Determined > < / squinting eyes
    ctx.beginPath();
    ctx.moveTo(fx - 9, eyeY - 2);
    ctx.lineTo(fx - 4, eyeY);
    ctx.lineTo(fx - 9, eyeY + 2);
    ctx.moveTo(fx + 9, eyeY - 2);
    ctx.lineTo(fx + 4, eyeY);
    ctx.lineTo(fx + 9, eyeY + 2);
    ctx.stroke();
  } else {
    // Sparkly chibi eyes
    ctx.beginPath();
    ctx.arc(fx - 6, eyeY, 3, 0, Math.PI * 2);
    ctx.arc(fx + 6, eyeY, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(fx - 5, eyeY - 1, 1.1, 0, Math.PI * 2);
    ctx.arc(fx + 7, eyeY - 1, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Mouth
  ctx.strokeStyle = "#3a2e39";
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (p.pose === "jump" || p.pose === "slide") {
    ctx.arc(fx, eyeY + 5, 3, 0, Math.PI * 2);
  } else {
    ctx.arc(fx, eyeY + 3, 3.5, 0.1 * Math.PI, 0.9 * Math.PI);
  }
  ctx.stroke();

  ctx.restore();
}

// ==========================================
// 8. Main Loop & HUD Updates
// ==========================================
let lastFrame = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;

  if (app.mode === "playing") {
    syncLocalInputIfChanged();

    // Update particles
    for (let i = app.particles.length - 1; i >= 0; i--) {
      const pt = app.particles[i];
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 300 * dt;
      if (pt.life <= 0) app.particles.splice(i, 1);
    }

    if (app.isLocal || app.you.isHost) {
      stepSimulation(dt);
      // Host broadcasts compact snapshot at ~20Hz
      if (!app.isLocal && now - app.lastBroadcastAt >= 48) {
        app.lastBroadcastAt = now;
        const p = app.player;
        sendWS({
          type: "state",
          s: {
            li: app.levelIndex,
            wt: Math.round(app.worldTime * 1000) / 1000,
            rt: Math.round(app.runTime * 10) / 10,
            f: app.fails,
            x: Math.round(p.x * 10) / 10,
            y: Math.round(p.y * 10) / 10,
            h: p.h,
            fc: p.facing,
            po: p.pose,
            ht: Math.round(p.hurtTimer * 100) / 100,
          },
        });
      }
    } else if (app.netTarget) {
      // Guest smooth interpolation
      const p = app.player;
      const t = app.netTarget;
      p.x += (t.x - p.x) * Math.min(1, dt * 18);
      p.y += (t.y - p.y) * Math.min(1, dt * 18);
      p.h = t.h;
      p.facing = t.facing;
      p.pose = t.pose;
      p.hurtTimer = t.hurtTimer;
      p.animT += dt;
      p.grounded = t.pose !== "jump" && t.pose !== "hurt";
    }

    // Update HUD
    elHudTimer.textContent = formatTime(app.runTime);
    elHudFails.textContent = `失误 ${app.fails}`;
    const k = getCombinedKeys();
    const activeLabels = [];
    if (k.left) activeLabels.push("←左");
    if (k.right) activeLabels.push("→右");
    if (k.jump) activeLabels.push("跳!");
    if (k.crouch) activeLabels.push("蹲");
    if (k.prone) activeLabels.push("趴/滑");
    elHudPartnerKeys.textContent = activeLabels.length ? `当前动作：${activeLabels.join(" + ")}` : "当前动作：待机";

    renderGame();
  } else {
    // Draw live animated background behind modals
    app.worldTime += dt * 0.5;
    renderGame();
  }

  requestAnimationFrame(loop);
}

// ==========================================
// 9. Multi-Touch & Keyboard Input Bindings
// ==========================================
function setControlKey(key, pressed) {
  app.localKeys[key] = pressed;
  syncLocalInputIfChanged();
}

// Bind all hold-to-activate touch/pointer buttons cleanly (supports multi-touch on iPhone!)
document.querySelectorAll(".ctrl-btn").forEach((btn) => {
  const key = btn.dataset.key;
  const activePointers = new Set();

  const press = (e) => {
    e.preventDefault();
    sfx.unlock();
    if (btn.setPointerCapture && e.pointerId !== undefined) {
      try { btn.setPointerCapture(e.pointerId); } catch {}
    }
    activePointers.add(e.pointerId ?? "mouse");
    btn.classList.add("pressed");
    setControlKey(key, true);
  };

  const release = (e) => {
    e.preventDefault();
    activePointers.delete(e.pointerId ?? "mouse");
    if (activePointers.size === 0) {
      btn.classList.remove("pressed");
      setControlKey(key, false);
    }
  };

  btn.addEventListener("pointerdown", press, { passive: false });
  btn.addEventListener("pointerup", release, { passive: false });
  btn.addEventListener("pointercancel", release, { passive: false });
  btn.addEventListener("lostpointercapture", release, { passive: false });
  btn.addEventListener("contextmenu", (e) => e.preventDefault());
});

// Keyboard support (great for desktop testing)
const KEY_MAP = {
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
  ArrowUp: "jump",
  KeyW: "jump",
  Space: "jump",
  ArrowDown: "crouch",
  KeyS: "crouch",
  ShiftLeft: "prone",
  ShiftRight: "prone",
  KeyC: "prone",
};

window.addEventListener("keydown", (e) => {
  if (document.activeElement === inputRoomCode) return;
  const mapped = KEY_MAP[e.code];
  if (!mapped) return;
  e.preventDefault();
  sfx.unlock();
  setControlKey(mapped, true);
});

window.addEventListener("keyup", (e) => {
  const mapped = KEY_MAP[e.code];
  if (!mapped) return;
  e.preventDefault();
  setControlKey(mapped, false);
});

window.addEventListener("blur", () => {
  app.localKeys = { left: false, right: false, jump: false, crouch: false, prone: false };
  document.querySelectorAll(".ctrl-btn.pressed").forEach((b) => b.classList.remove("pressed"));
  syncLocalInputIfChanged();
});

window.addEventListener("resize", updateOrientationTip);

// ==========================================
// 10. UI Button Event Wiring
// ==========================================
document.getElementById("btn-create-room").addEventListener("click", () => {
  sfx.unlock();
  const code = String(Math.floor(1000 + Math.random() * 9000));
  connectToRoom(code);
});

document.getElementById("btn-join-room").addEventListener("click", () => {
  sfx.unlock();
  connectToRoom(inputRoomCode.value);
});

inputRoomCode.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    sfx.unlock();
    connectToRoom(inputRoomCode.value);
  }
});

document.getElementById("btn-local-play").addEventListener("click", () => {
  sfx.unlock();
  closeSocket();
  app.isLocal = true;
  app.you = { id: "local", isHost: true, role: "dir" };
  startRun(0);
});

document.getElementById("btn-copy-link").addEventListener("click", async () => {
  const inviteUrl = `${location.origin}/?room=${app.roomCode}`;
  const btn = document.getElementById("btn-copy-link");
  try {
    await navigator.clipboard.writeText(inviteUrl);
    btn.textContent = "✅ 已复制链接！";
  } catch {
    prompt("复制下方链接发给好友即可进房：", inviteUrl);
    btn.textContent = "📋 复制邀请链接";
  }
  setTimeout(() => {
    btn.textContent = "📋 复制邀请链接";
  }, 1800);
});

btnSwapRoles.addEventListener("click", () => {
  sfx.unlock();
  sendWS({ type: "swap_roles" });
});

btnStartGame.addEventListener("click", () => {
  sfx.unlock();
  sendWS({ type: "start_game", levelIndex: 0 });
});

document.getElementById("btn-leave-room").addEventListener("click", () => {
  closeSocket();
  history.replaceState(null, "", "/");
  switchScreen("home");
});

document.getElementById("btn-mute").addEventListener("click", () => {
  sfx.muted = !sfx.muted;
  document.getElementById("btn-mute").textContent = sfx.muted ? "🔇" : "🔊";
});

document.getElementById("btn-exit").addEventListener("click", () => {
  if (app.isLocal) {
    switchScreen("home");
  } else if (app.you.isHost) {
    sendWS({ type: "back_lobby" });
  } else {
    closeSocket();
    switchScreen("home");
  }
});

document.getElementById("btn-hide-rotate").addEventListener("click", () => {
  app.hideRotateTip = true;
  elRotateTip.classList.add("hidden");
});

document.getElementById("btn-replay-swap").addEventListener("click", () => {
  sfx.unlock();
  sendWS({ type: "swap_roles" });
  setTimeout(() => sendWS({ type: "start_game", levelIndex: 0 }), 120);
});

document.getElementById("btn-replay-same").addEventListener("click", () => {
  sfx.unlock();
  if (app.isLocal) {
    startRun(0);
  } else {
    sendWS({ type: "start_game", levelIndex: 0 });
  }
});

document.getElementById("btn-victory-home").addEventListener("click", () => {
  closeSocket();
  history.replaceState(null, "", "/");
  switchScreen("home");
});

// Auto-join if opened via invite link (?room=XXXX)
const urlRoom = new URLSearchParams(location.search).get("room");
if (urlRoom) {
  inputRoomCode.value = urlRoom.toUpperCase();
  connectToRoom(urlRoom);
}

requestAnimationFrame(loop);
