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

  beep(freq, endFreq, dur, type = "sine", vol = 0.13) {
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

  jump() { this.beep(320, 680, 0.13, "sine", 0.13); }
  crouch() { this.beep(260, 170, 0.08, "triangle", 0.09); }
  slide() { this.beep(520, 200, 0.16, "sawtooth", 0.06); }
  hurt() { this.beep(280, 95, 0.25, "sawtooth", 0.13); }
  checkpoint() {
    this.beep(587, 880, 0.14, "triangle", 0.14);
    setTimeout(() => this.beep(880, 1174, 0.18, "triangle", 0.14), 90);
  }
  clear() {
    this.beep(523, 523, 0.11, "triangle", 0.13);
    setTimeout(() => this.beep(659, 659, 0.11, "triangle", 0.13), 100);
    setTimeout(() => this.beep(784, 1046, 0.22, "triangle", 0.15), 200);
  }
  victory() {
    [523, 659, 784, 1046].forEach((f, i) => {
      setTimeout(() => this.beep(f, f * 1.02, 0.2, "triangle", 0.15), i * 110);
    });
  }
}

const sfx = new SoundFX();

// ==========================================
// 2. Save Storage Helpers (localStorage)
// ==========================================
const SAVE_KEY = "hepai_tuanzi_save_v1";

function loadSavedProgress() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (
      typeof data.levelIndex === "number" &&
      data.levelIndex >= 0 &&
      data.levelIndex < LEVELS.length
    ) {
      return {
        levelIndex: data.levelIndex,
        checkpointReached: Boolean(data.checkpointReached),
        runTime: Number(data.runTime) || 0,
        fails: Number(data.fails) || 0,
      };
    }
  } catch {}
  return null;
}

function writeSavedProgress(data) {
  try {
    localStorage.setItem(
      SAVE_KEY,
      JSON.stringify({
        levelIndex: data.levelIndex,
        checkpointReached: Boolean(data.checkpointReached),
        runTime: Math.round((data.runTime || 0) * 10) / 10,
        fails: data.fails || 0,
        savedAt: Date.now(),
      })
    );
  } catch {}
  refreshSaveButtons();
}

function clearSavedProgress() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {}
  refreshSaveButtons();
}

// ==========================================
// 3. Physics Constants & Helpers
// ==========================================
const CANVAS_W = 860;
const CANVAS_H = WORLD_HEIGHT;
const FIXED_DT = 1 / 60;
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
const HURT_TIME = 0.48;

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
// 4. DOM Elements & App State
// ==========================================
const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d", { alpha: false });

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
const modalReset = document.getElementById("modal-reset");
const elHomeError = document.getElementById("home-error");
const inputRoomCode = document.getElementById("input-room-code");

const btnLocalContinue = document.getElementById("btn-local-continue");
const btnStartSaved = document.getElementById("btn-start-saved");

const elLobbyRoomCode = document.getElementById("lobby-room-code");
const elSlotDir = document.getElementById("slot-dir");
const elSlotAct = document.getElementById("slot-act");
const elSlotDirStatus = document.getElementById("slot-dir-status");
const elSlotActStatus = document.getElementById("slot-act-status");
const elLobbyHint = document.getElementById("lobby-hint");
const btnSwapRoles = document.getElementById("btn-swap-roles");
const btnStartGame = document.getElementById("btn-start-game");
const elGuestWait = document.getElementById("guest-wait-msg");

// Cached HUD strings to prevent 60fps DOM thrashing
const hudCache = { timer: "", fails: -1, keys: "" };
const skyCache = new Map();

const app = {
  mode: "home", // "home" | "lobby" | "playing" | "victory"
  isLocal: false,
  roomCode: "",
  ws: null,
  you: { id: "", isHost: true, role: "dir" },
  players: [],
  hideRotateTip: false,

  localKeys: { left: false, right: false, jump: false, crouch: false, prone: false },
  remoteKeys: { left: false, right: false, jump: false, crouch: false, prone: false },
  lastSentInputJson: "",

  levelIndex: 0,
  checkpointReached: false,
  worldTime: 0,
  runTime: 0,
  fails: 0,
  cameraX: 0,
  levelClearTimer: 0,
  particles: [],
  accumulator: 0,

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
    pose: "stand",
    slideTimer: 0,
    hurtTimer: 0,
    squashX: 1,
    squashY: 1,
    animT: 0,
  },

  netTarget: null,
  lastBroadcastAt: 0,
  pingInterval: null,
};

// ==========================================
// 5. Screen & UI Helpers
// ==========================================
function refreshSaveButtons() {
  const saved = loadSavedProgress();
  if (saved) {
    const lvl = LEVELS[saved.levelIndex] || LEVELS[0];
    const cpTag = saved.checkpointReached ? "·存档点" : "";
    btnLocalContinue.textContent = `📂 继续上次存档（${lvl.name}${cpTag}）`;
    btnLocalContinue.classList.remove("hidden");

    btnStartSaved.textContent = `📂 读取存档继续（第${saved.levelIndex + 1}关${cpTag}）`;
    const isHost = app.you.isHost;
    btnStartSaved.classList.toggle("hidden", !isHost);
    btnStartSaved.disabled = app.players.length < 2;
  } else {
    btnLocalContinue.classList.add("hidden");
    btnStartSaved.classList.add("hidden");
  }
}

function showError(msg) {
  elHomeError.textContent = msg;
  elHomeError.classList.remove("hidden");
}

function clearError() {
  elHomeError.classList.add("hidden");
}

let bannerTimeout = null;
function showBanner(text, ms = 1600) {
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
    elHudRole.textContent = "单机试玩";
  } else if (app.you.role === "dir") {
    elPadDir.classList.remove("hidden");
    elHudRole.textContent = "方向手 (←/→)";
  } else {
    elPadAct.classList.remove("hidden");
    elHudRole.textContent = "动作手 (跳/蹲/趴)";
  }
  updateOrientationTip();
}

function switchScreen(mode) {
  app.mode = mode;
  screenHome.classList.toggle("hidden", mode !== "home");
  screenLobby.classList.toggle("hidden", mode !== "lobby");
  screenVictory.classList.toggle("hidden", mode !== "victory");
  modalReset.classList.add("hidden");
  updateControlsVisibility();
  refreshSaveButtons();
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
    btnStartGame.textContent = count < 2 ? `等待搭档加入 (${count}/2)` : "🚀 从第1关开始闯关";
  }
  refreshSaveButtons();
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
// 6. Networking (WebSocket to Durable Object)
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
    try { app.ws.close(); } catch {}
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
    try { msg = JSON.parse(ev.data); } catch { return; }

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
        showBanner("搭档断开了连接，已回到房间等待重连", 2200);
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
      startRun(msg.levelIndex || 0, msg.saveData || null);
      return;
    }

    if (msg.type === "remote_input") {
      app.remoteKeys = { ...app.remoteKeys, ...msg.keys };
      return;
    }

    if (msg.type === "action_req") {
      handleSharedAction(msg.action, false);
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
  if (app.isLocal) return app.localKeys;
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
// 7. Save & Reset Shared Actions
// ==========================================
function triggerSharedAction(action) {
  modalReset.classList.add("hidden");
  if (app.isLocal) {
    handleSharedAction(action, true);
  } else {
    sendWS({ type: "action_req", action });
  }
}

function handleSharedAction(action, isLocalCall) {
  if (action === "save") {
    writeSavedProgress({
      levelIndex: app.levelIndex,
      checkpointReached: app.checkpointReached,
      runTime: app.runTime,
      fails: app.fails,
    });
    sfx.checkpoint();
    const cpText = app.checkpointReached ? "（含中继存档点）" : "";
    showBanner(`💾 已存档：第${app.levelIndex + 1}关${cpText}`, 1500);
    return;
  }

  if (action === "reset_checkpoint") {
    if (isLocalCall || app.you.isHost) {
      respawnPlayer(false);
    }
    app.netTarget = null;
    showBanner(app.checkpointReached ? "↩️ 已复位到当前存档点" : "↩️ 已复位到本关起点", 1200);
    return;
  }

  if (action === "reset_level") {
    app.checkpointReached = false;
    if (isLocalCall || app.you.isHost) {
      respawnPlayer(false);
    }
    app.netTarget = null;
    showBanner("🔁 已从本关起点重新开始", 1200);
    return;
  }

  if (action === "reset_all") {
    clearSavedProgress();
    startRun(0, null);
    showBanner("🗑️ 已复位整局，从第1关重新挑战！", 1500);
  }
}

// ==========================================
// 8. Level & Physics Engine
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
  const solids = level.platforms.slice();
  for (let i = 0; i < level.movingPlatforms.length; i++) {
    solids.push(getMovingPlatformRect(level.movingPlatforms[i], t));
  }
  return solids;
}

function canOccupyRect(x, y, w, h, solids) {
  const box = { x: x + 2, y: y + 1, w: w - 4, h: h - 2 };
  for (let i = 0; i < solids.length; i++) {
    if (rectsOverlap(box, solids[i])) return false;
  }
  return true;
}

function spawnParticles(x, y, color, count = 6) {
  for (let i = 0; i < count; i++) {
    if (app.particles.length >= 24) app.particles.shift();
    const ang = Math.random() * Math.PI * 2;
    const spd = 40 + Math.random() * 130;
    app.particles.push({
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 45,
      life: 0.32 + Math.random() * 0.22,
      maxLife: 0.54,
      r: 3 + Math.random() * 3.5,
      color,
    });
  }
}

function getSpawnPoint(lvl) {
  if (app.checkpointReached && lvl.checkpoint) {
    return { x: lvl.checkpoint.x - CHAR_W / 2, y: lvl.checkpoint.y - H_STAND - 2 };
  }
  return { x: lvl.spawn.x, y: lvl.spawn.y };
}

function loadLevel(index, resetRunStats = false, restoreCheckpoint = false) {
  app.levelIndex = index;
  app.checkpointReached = restoreCheckpoint;
  app.levelClearTimer = 0;
  if (resetRunStats) {
    app.runTime = 0;
    app.fails = 0;
    app.worldTime = 0;
  }
  respawnPlayer(false);
  const lvl = getCurrentLevel();
  elHudLevel.textContent = lvl.name;
  // Auto-save whenever reaching a new level
  writeSavedProgress({
    levelIndex: app.levelIndex,
    checkpointReached: app.checkpointReached,
    runTime: app.runTime,
    fails: app.fails,
  });
  showBanner(`${lvl.name} · ${lvl.subtitle}`, 1800);
}

function startRun(startLevelIndex = 0, saveData = null) {
  app.localKeys = { left: false, right: false, jump: false, crouch: false, prone: false };
  app.remoteKeys = { left: false, right: false, jump: false, crouch: false, prone: false };
  app.lastSentInputJson = "";
  app.netTarget = null;
  app.accumulator = 0;
  hudCache.timer = "";
  hudCache.fails = -1;
  hudCache.keys = "";
  switchScreen("playing");

  if (saveData) {
    app.runTime = saveData.runTime || 0;
    app.fails = saveData.fails || 0;
    app.worldTime = 0;
    loadLevel(saveData.levelIndex || 0, false, Boolean(saveData.checkpointReached));
  } else {
    loadLevel(startLevelIndex, true, false);
  }
}

function respawnPlayer(countFail = true) {
  const lvl = getCurrentLevel();
  const sp = getSpawnPoint(lvl);
  const p = app.player;
  p.x = sp.x;
  p.y = sp.y;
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
  spawnParticles(p.x + p.w / 2, p.y + p.h / 2, "#ff6b9d", 10);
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

  p.squashX += (1 - p.squashX) * Math.min(1, dt * 14);
  p.squashY += (1 - p.squashY) * Math.min(1, dt * 14);

  if (app.levelClearTimer > 0) {
    app.levelClearTimer -= dt;
    if (app.levelClearTimer <= 0) {
      if (app.levelIndex + 1 < LEVELS.length) {
        loadLevel(app.levelIndex + 1, false, false);
        if (!app.isLocal && app.you.isHost) {
          sendWS({ type: "event", name: "next_level", payload: { levelIndex: app.levelIndex } });
        }
      } else {
        clearSavedProgress();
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

  const solids = getAllSolids(lvl, app.worldTime);

  // Carry player with moving platform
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

  const moveDir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  if (moveDir !== 0 && p.slideTimer <= 0) {
    p.facing = moveDir;
  }

  const wantProne = keys.prone;
  const wantCrouch = !wantProne && keys.crouch;

  if (wantProne && !p.prevProne && p.grounded && Math.abs(p.vx) > 65) {
    p.slideTimer = SLIDE_DURATION;
    p.squashX = 1.28;
    p.squashY = 0.74;
    sfx.slide();
    spawnParticles(p.x + p.w / 2, p.y + p.h, "#a182ff", 6);
  }
  if (!wantProne) p.slideTimer = 0;
  if (p.slideTimer > 0) p.slideTimer = Math.max(0, p.slideTimer - dt);

  if (wantCrouch && !p.prevCrouch && p.grounded) {
    p.squashX = 1.16;
    p.squashY = 0.84;
    sfx.crouch();
  }

  // Ceiling safety protection (防卡头保护)
  let targetH = H_STAND;
  if (wantProne) targetH = H_PRONE;
  else if (wantCrouch) targetH = H_CROUCH;

  const bottomY = p.y + p.h;
  if (targetH > p.h) {
    if (canOccupyRect(p.x, bottomY - targetH, p.w, targetH, solids)) {
      p.y = bottomY - targetH;
      p.h = targetH;
    } else if (
      targetH === H_STAND &&
      p.h === H_PRONE &&
      canOccupyRect(p.x, bottomY - H_CROUCH, p.w, H_CROUCH, solids)
    ) {
      p.y = bottomY - H_CROUCH;
      p.h = H_CROUCH;
    }
  } else if (targetH < p.h) {
    p.y = bottomY - targetH;
    p.h = targetH;
  }

  // Horizontal velocity
  if (p.slideTimer > 0 && p.h === H_PRONE) {
    p.vx = p.facing * SLIDE_SPEED;
    if (Math.random() < 0.3) {
      spawnParticles(p.x + (p.facing > 0 ? 4 : p.w - 4), p.y + p.h - 2, "#d8ccff", 1);
    }
  } else {
    const maxSpeed = p.h === H_PRONE ? PRONE_SPEED : p.h === H_CROUCH ? CROUCH_SPEED : RUN_SPEED;
    const accel = p.grounded ? 1900 : 1200;
    const targetVx = moveDir * maxSpeed;
    if (p.vx < targetVx) p.vx = Math.min(targetVx, p.vx + accel * dt);
    else if (p.vx > targetVx) p.vx = Math.max(targetVx, p.vx - accel * dt);
  }

  // Jump buffering + coyote time
  if (keys.jump && !p.prevJump) p.jumpBuffer = JUMP_BUF_MAX;
  else p.jumpBuffer = Math.max(0, p.jumpBuffer - dt);

  if (p.grounded) p.coyote = COYOTE_MAX;
  else p.coyote = Math.max(0, p.coyote - dt);

  if (p.jumpBuffer > 0 && p.coyote > 0) {
    if (canOccupyRect(p.x, p.y - 4, p.w, p.h, solids)) {
      p.vy = JUMP_VY;
      p.grounded = false;
      p.coyote = 0;
      p.jumpBuffer = 0;
      p.slideTimer = 0;
      p.squashX = 0.8;
      p.squashY = 1.24;
      sfx.jump();
      spawnParticles(p.x + p.w / 2, p.y + p.h, "#ffffff", 5);
    }
  }

  if (!keys.jump && p.vy < -210) {
    p.vy *= 0.84;
  }

  p.vy = Math.min(920, p.vy + GRAV * dt);

  // Move X
  p.x += p.vx * dt;
  p.x = Math.max(0, Math.min(lvl.width - p.w, p.x));
  for (let i = 0; i < solids.length; i++) {
    const s = solids[i];
    if (rectsOverlap(p, s)) {
      if (p.vx > 0) { p.x = s.x - p.w; p.vx = 0; }
      else if (p.vx < 0) { p.x = s.x + s.w; p.vx = 0; }
    }
  }

  // Move Y
  const wasGrounded = p.grounded;
  p.grounded = false;
  p.y += p.vy * dt;
  for (let i = 0; i < solids.length; i++) {
    const s = solids[i];
    if (rectsOverlap(p, s)) {
      if (p.vy > 0) {
        p.y = s.y - p.h;
        if (!wasGrounded && p.vy > 180) {
          p.squashX = 1.22;
          p.squashY = 0.8;
          spawnParticles(p.x + p.w / 2, p.y + p.h, "#ffe0b8", 3);
        }
        p.vy = 0;
        p.grounded = true;
      } else if (p.vy < 0) {
        p.y = s.y + s.h;
        p.vy = 0;
      }
    }
  }

  // Pose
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

  // Mid-level Checkpoint trigger!
  if (!app.checkpointReached && lvl.checkpoint) {
    const cpBox = { x: lvl.checkpoint.x - 22, y: lvl.checkpoint.y - 74, w: 44, h: 74 };
    if (rectsOverlap(p, cpBox)) {
      app.checkpointReached = true;
      sfx.checkpoint();
      spawnParticles(lvl.checkpoint.x, lvl.checkpoint.y - 45, "#ffd166", 12);
      showBanner("🚩 已触发中继存档点！失误将从这里复活", 1700);
      writeSavedProgress({
        levelIndex: app.levelIndex,
        checkpointReached: true,
        runTime: app.runTime,
        fails: app.fails,
      });
      if (!app.isLocal && app.you.isHost) {
        sendWS({ type: "event", name: "checkpoint", payload: { levelIndex: app.levelIndex } });
      }
    }
  }

  // Pit fall
  if (p.y > WORLD_HEIGHT + 60) {
    triggerHurt();
    return;
  }

  // Spikes
  const hurtBox = { x: p.x + 5, y: p.y + 3, w: p.w - 10, h: p.h - 4 };
  for (let i = 0; i < lvl.spikes.length; i++) {
    const sp = lvl.spikes[i];
    if (rectsOverlap(hurtBox, { x: sp.x + 3, y: sp.y + 4, w: sp.w - 6, h: sp.h - 4 })) {
      triggerHurt();
      return;
    }
  }

  // Lasers
  for (let i = 0; i < lvl.lasers.length; i++) {
    const ls = lvl.lasers[i];
    if (isLaserActive(ls, app.worldTime) && rectsOverlap(hurtBox, ls)) {
      triggerHurt();
      return;
    }
  }

  // Goal
  const goalBox = { x: lvl.goal.x - 22, y: lvl.goal.y - 90, w: 48, h: 90 };
  if (rectsOverlap(p, goalBox)) {
    app.levelClearTimer = 1.3;
    sfx.clear();
    spawnParticles(lvl.goal.x, lvl.goal.y - 50, "#ff6b9d", 10);
    spawnParticles(lvl.goal.x, lvl.goal.y - 50, "#ffd84d", 10);
    const msg =
      app.levelIndex + 1 < LEVELS.length
        ? `🎉 过关啦！进入第 ${app.levelIndex + 2} 关...`
        : "🏆 全部通关！正在结算默契评分...";
    showBanner(msg, 1300);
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
  app.checkpointReached = Boolean(s.cp);
  app.worldTime = s.wt;
  app.runTime = s.rt;
  app.fails = s.f;
  app.netTarget = {
    x: s.x,
    y: s.y,
    vx: s.vx || 0,
    vy: s.vy || 0,
    h: s.h,
    facing: s.fc,
    pose: s.po,
    hurtTimer: s.ht,
  };
}

function handleNetworkEvent(name, payload) {
  if (name === "hurt") {
    sfx.hurt();
    spawnParticles((payload.x || app.player.x) + 18, (payload.y || app.player.y) + 18, "#ff6b9d", 10);
  } else if (name === "checkpoint") {
    app.checkpointReached = true;
    sfx.checkpoint();
    const lvl = getCurrentLevel();
    if (lvl.checkpoint) spawnParticles(lvl.checkpoint.x, lvl.checkpoint.y - 45, "#ffd166", 12);
    showBanner("🚩 已触发中继存档点！失误将从这里复活", 1700);
    writeSavedProgress({
      levelIndex: app.levelIndex,
      checkpointReached: true,
      runTime: app.runTime,
      fails: app.fails,
    });
  } else if (name === "level_clear") {
    sfx.clear();
    const lvl = getCurrentLevel();
    spawnParticles(lvl.goal.x, lvl.goal.y - 50, "#ffd84d", 12);
    const msg =
      payload.levelIndex + 1 < LEVELS.length
        ? `🎉 过关啦！进入第 ${payload.levelIndex + 2} 关...`
        : "🏆 全部通关！正在结算默契评分...";
    showBanner(msg, 1300);
  } else if (name === "next_level") {
    loadLevel(payload.levelIndex, false, false);
  } else if (name === "victory") {
    app.runTime = payload.runTime ?? app.runTime;
    app.fails = payload.fails ?? app.fails;
    clearSavedProgress();
    sfx.victory();
    switchScreen("victory");
    renderVictoryUI();
  }
}

// ==========================================
// 9. Optimized Q-Style Candy Lab Renderer
// ==========================================
function getSkyGradient(lvl) {
  let grad = skyCache.get(lvl.id);
  if (!grad) {
    grad = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
    grad.addColorStop(0, lvl.theme.skyTop);
    grad.addColorStop(1, lvl.theme.skyBottom);
    skyCache.set(lvl.id, grad);
  }
  return grad;
}

function renderGame() {
  const lvl = getCurrentLevel();
  const p = app.player;

  const targetCam = Math.max(0, Math.min(lvl.width - CANVAS_W, p.x - CANVAS_W * 0.36));
  app.cameraX += (targetCam - app.cameraX) * 0.16;
  const camX = app.cameraX;
  const viewLeft = camX - 60;
  const viewRight = camX + CANVAS_W + 60;

  // Cached sky gradient
  ctx.fillStyle = getSkyGradient(lvl);
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // Lightweight parallax clouds
  ctx.fillStyle = "rgba(255, 255, 255, 0.82)";
  for (let i = 0; i < 5; i++) {
    const cx = ((i * 250 - camX * 0.16 + app.worldTime * 7) % (CANVAS_W + 220)) - 110;
    const cy = 56 + (i % 3) * 32;
    ctx.beginPath();
    ctx.arc(cx, cy, 22, 0, Math.PI * 2);
    ctx.arc(cx + 20, cy - 7, 26, 0, Math.PI * 2);
    ctx.arc(cx + 44, cy, 20, 0, Math.PI * 2);
    ctx.fill();
  }

  // Smooth parallax candy hills (fewer segments for fast mobile rasterization)
  ctx.fillStyle = lvl.theme.hillA;
  ctx.beginPath();
  ctx.moveTo(0, CANVAS_H);
  for (let x = 0; x <= CANVAS_W + 80; x += 80) {
    ctx.lineTo(x, Math.sin((x + camX * 0.25) * 0.008) * 34 + 332);
  }
  ctx.lineTo(CANVAS_W, CANVAS_H);
  ctx.fill();

  ctx.fillStyle = lvl.theme.hillB;
  ctx.beginPath();
  ctx.moveTo(0, CANVAS_H);
  for (let x = 0; x <= CANVAS_W + 80; x += 80) {
    ctx.lineTo(x, Math.cos((x + camX * 0.45) * 0.011) * 22 + 366);
  }
  ctx.lineTo(CANVAS_W, CANVAS_H);
  ctx.fill();

  ctx.save();
  ctx.translate(-Math.round(camX), 0);

  // Signposts (culled)
  for (let i = 0; i < lvl.signs.length; i++) {
    const sign = lvl.signs[i];
    if (sign.x + 60 < viewLeft || sign.x - 60 > viewRight) continue;
    ctx.fillStyle = "#c98b5b";
    ctx.fillRect(sign.x - 4, sign.y - 54, 8, 54);
    ctx.fillStyle = "#fff9ec";
    ctx.strokeStyle = "#e08c65";
    ctx.lineWidth = 2.5;
    ctx.fillRect(sign.x - 54, sign.y - 84, 108, 32);
    ctx.strokeRect(sign.x - 54, sign.y - 84, 108, 32);
    ctx.fillStyle = "#5c3d31";
    ctx.font = "bold 12px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(sign.text, sign.x, sign.y - 63);
  }

  // Platforms (culled)
  for (let i = 0; i < lvl.platforms.length; i++) {
    const plat = lvl.platforms[i];
    if (plat.x + plat.w < viewLeft || plat.x > viewRight) continue;
    if (plat.style === "biscuit") {
      ctx.fillStyle = "#f2b872";
      ctx.fillRect(plat.x, plat.y, plat.w, plat.h);
      ctx.fillStyle = "#ff85b3";
      ctx.fillRect(plat.x, plat.y, plat.w, 12);
      ctx.fillStyle = "#d9984e";
      const startBx = Math.max(plat.x + 20, Math.floor(viewLeft / 48) * 48);
      const endBx = Math.min(plat.x + plat.w - 14, viewRight);
      for (let bx = startBx; bx < endBx; bx += 48) {
        ctx.fillRect(bx, plat.y + 24, 6, 5);
      }
    } else {
      ctx.fillStyle = "#8a99b8";
      ctx.fillRect(plat.x, plat.y, plat.w, plat.h);
      ctx.fillStyle = "#ffd166";
      ctx.fillRect(plat.x + 3, plat.y + plat.h - 9, plat.w - 6, 6);
      ctx.strokeStyle = "#5c6985";
      ctx.lineWidth = 2;
      ctx.strokeRect(plat.x + 1, plat.y + 1, plat.w - 2, plat.h - 2);
    }
  }

  // Moving platforms (culled)
  for (let i = 0; i < lvl.movingPlatforms.length; i++) {
    const mp = lvl.movingPlatforms[i];
    if (mp.x + mp.range + mp.w < viewLeft || mp.x > viewRight) continue;
    const r = getMovingPlatformRect(mp, app.worldTime);
    ctx.strokeStyle = "rgba(138, 153, 184, 0.45)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(mp.x + mp.w / 2, mp.y + mp.h / 2);
    ctx.lineTo(mp.x + mp.range + mp.w / 2, mp.y + mp.h / 2);
    ctx.stroke();

    ctx.fillStyle = "#4db8ff";
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(r.x + 8, r.y + 4, r.w - 16, 5);
    ctx.fillStyle = "#ffd166";
    ctx.fillRect(r.x + 10, r.y + 13, 7, 7);
    ctx.fillRect(r.x + r.w - 17, r.y + 13, 7, 7);
  }

  // Mid-level Checkpoint Flag
  if (lvl.checkpoint) {
    const cpx = lvl.checkpoint.x;
    const cpy = lvl.checkpoint.y;
    if (cpx + 40 >= viewLeft && cpx - 40 <= viewRight) {
      ctx.fillStyle = app.checkpointReached ? "#ffb830" : "#9aa5b8";
      ctx.fillRect(cpx - 3, cpy - 70, 6, 70);
      ctx.fillStyle = app.checkpointReached ? "#ffd166" : "#cfd6e3";
      ctx.beginPath();
      ctx.moveTo(cpx + 3, cpy - 68);
      ctx.lineTo(cpx + 36, cpy - 56);
      ctx.lineTo(cpx + 3, cpy - 44);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = app.checkpointReached ? "#c97a00" : "#6c768a";
      ctx.font = "bold 11px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(app.checkpointReached ? "已存档" : "存档点", cpx + 2, cpy - 76);
    }
  }

  // Spikes (culled)
  for (let i = 0; i < lvl.spikes.length; i++) {
    const sp = lvl.spikes[i];
    if (sp.x + sp.w < viewLeft || sp.x > viewRight) continue;
    const count = Math.max(2, Math.floor(sp.w / 16));
    const sw = sp.w / count;
    for (let j = 0; j < count; j++) {
      const sx = sp.x + j * sw;
      ctx.fillStyle = j % 2 === 0 ? "#ff4d6d" : "#ff8fa3";
      ctx.beginPath();
      ctx.moveTo(sx, sp.y + sp.h);
      ctx.lineTo(sx + sw / 2, sp.y);
      ctx.lineTo(sx + sw, sp.y + sp.h);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Lasers (culled)
  for (let i = 0; i < lvl.lasers.length; i++) {
    const ls = lvl.lasers[i];
    if (ls.x + ls.w + 14 < viewLeft || ls.x - 14 > viewRight) continue;
    const active = isLaserActive(ls, app.worldTime);
    ctx.fillStyle = "#545d78";
    if (ls.orientation === "h") {
      ctx.fillRect(ls.x - 10, ls.y - 4, 12, ls.h + 8);
      ctx.fillRect(ls.x + ls.w - 2, ls.y - 4, 12, ls.h + 8);
    } else {
      ctx.fillRect(ls.x - 4, ls.y - 10, ls.w + 8, 12);
      ctx.fillRect(ls.x - 4, ls.y + ls.h - 2, ls.w + 8, 12);
    }

    if (active) {
      ctx.fillStyle = "rgba(255, 59, 107, 0.3)";
      ctx.fillRect(ls.x - 3, ls.y - 3, ls.w + 6, ls.h + 6);
      ctx.fillStyle = "#ff2e63";
      ctx.fillRect(ls.x, ls.y, ls.w, ls.h);
      ctx.fillStyle = "#fff0f5";
      if (ls.orientation === "h") ctx.fillRect(ls.x, ls.y + 3, ls.w, 4);
      else ctx.fillRect(ls.x + 3, ls.y, 4, ls.h);
    } else {
      ctx.fillStyle = "rgba(255, 46, 99, 0.25)";
      ctx.fillRect(ls.x + ls.w / 2 - 1, ls.y, 2, ls.h);
    }
  }

  // Rainbow Finish Flag
  const gx = lvl.goal.x;
  const gy = lvl.goal.y;
  if (gx + 60 >= viewLeft && gx - 20 <= viewRight) {
    ctx.fillStyle = "#ffe066";
    ctx.fillRect(gx - 4, gy - 96, 8, 96);
    ctx.fillStyle = "#ff9f1c";
    ctx.beginPath();
    ctx.arc(gx, gy - 98, 8, 0, Math.PI * 2);
    ctx.fill();
    const wave = Math.sin(app.worldTime * 6) * 4;
    const flagColors = ["#ff595e", "#ffca3a", "#8ac926", "#1982c4"];
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = flagColors[i];
      ctx.fillRect(gx + 4, gy - 92 + i * 10, 48 + wave * (i % 2 === 0 ? 1 : -0.5), 10);
    }
  }

  // Chibi Character「小团子」
  drawTuanzi(p);

  // Particles
  for (let i = 0; i < app.particles.length; i++) {
    const pt = app.particles[i];
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x - pt.r, pt.y - pt.r, pt.r * 2, pt.r * 2);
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

  if (p.grounded) {
    ctx.fillStyle = "rgba(80, 50, 70, 0.16)";
    ctx.beginPath();
    ctx.ellipse(0, bob, drawW * 0.44, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  if (p.pose !== "prone" && p.pose !== "slide") {
    const legSwing = p.pose === "run" ? Math.sin(p.animT * 16) * 5 : 0;
    ctx.fillStyle = "#ff85b3";
    ctx.beginPath();
    ctx.arc(-8 + legSwing, -3, 5, 0, Math.PI * 2);
    ctx.arc(8 - legSwing, -3, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#3a2e39";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(-drawW / 2, -drawH, drawW, drawH - 2, Math.min(18, drawH * 0.5));
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = p.pose === "slide" ? "#a182ff" : "#ff6b9d";
  ctx.fillRect(-drawW / 2 + 4, -drawH + 4, drawW - 8, Math.min(7, drawH * 0.3));

  const fx = p.facing * 4;
  const eyeY = -drawH * 0.48;

  ctx.fillStyle = "rgba(255, 133, 179, 0.65)";
  ctx.beginPath();
  ctx.arc(fx - 9, eyeY + 4, 3.5, 0, Math.PI * 2);
  ctx.arc(fx + 9, eyeY + 4, 3.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#3a2e39";
  ctx.strokeStyle = "#3a2e39";
  ctx.lineWidth = 2.2;
  if (p.pose === "hurt") {
    [-6, 6].forEach((ox) => {
      ctx.beginPath();
      ctx.moveTo(fx + ox - 3, eyeY - 3);
      ctx.lineTo(fx + ox + 3, eyeY + 3);
      ctx.moveTo(fx + ox + 3, eyeY - 3);
      ctx.lineTo(fx + ox - 3, eyeY + 3);
      ctx.stroke();
    });
  } else if (p.pose === "crouch" || p.pose === "prone" || p.pose === "slide") {
    ctx.beginPath();
    ctx.moveTo(fx - 9, eyeY - 2);
    ctx.lineTo(fx - 4, eyeY);
    ctx.lineTo(fx - 9, eyeY + 2);
    ctx.moveTo(fx + 9, eyeY - 2);
    ctx.lineTo(fx + 4, eyeY);
    ctx.lineTo(fx + 9, eyeY + 2);
    ctx.stroke();
  } else {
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
// 10. Main Loop (Fixed Timestep + Dirty HUD)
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
      // Fixed 60Hz physics accumulator
      app.accumulator += dt;
      let steps = 0;
      while (app.accumulator >= FIXED_DT && steps < 4) {
        stepSimulation(FIXED_DT);
        app.accumulator -= FIXED_DT;
        steps++;
      }

      // Broadcast state at ~30Hz (33ms) with velocity for buttery Guest interpolation
      if (!app.isLocal && now - app.lastBroadcastAt >= 33) {
        app.lastBroadcastAt = now;
        const p = app.player;
        sendWS({
          type: "state",
          s: {
            li: app.levelIndex,
            cp: app.checkpointReached ? 1 : 0,
            wt: Math.round(app.worldTime * 1000) / 1000,
            rt: Math.round(app.runTime * 10) / 10,
            f: app.fails,
            x: Math.round(p.x * 10) / 10,
            y: Math.round(p.y * 10) / 10,
            vx: Math.round(p.vx),
            vy: Math.round(p.vy),
            h: p.h,
            fc: p.facing,
            po: p.pose,
            ht: Math.round(p.hurtTimer * 100) / 100,
          },
        });
      }
    } else if (app.netTarget) {
      // Guest velocity-assisted dead reckoning + smooth error correction
      const p = app.player;
      const t = app.netTarget;
      t.x += t.vx * dt;
      t.y += t.vy * dt;
      const dx = t.x - p.x;
      const dy = t.y - p.y;
      if (Math.abs(dx) > 120 || Math.abs(dy) > 120) {
        p.x = t.x;
        p.y = t.y;
      } else {
        const blend = Math.min(1, dt * 20);
        p.x += dx * blend;
        p.y += dy * blend;
      }
      p.h = t.h;
      p.facing = t.facing;
      p.pose = t.pose;
      p.hurtTimer = t.hurtTimer;
      p.animT += dt;
      p.grounded = t.pose !== "jump" && t.pose !== "hurt";
    }

    // Dirty-checked HUD updates (zero unnecessary DOM writes!)
    const timeStr = formatTime(app.runTime);
    if (timeStr !== hudCache.timer) {
      hudCache.timer = timeStr;
      elHudTimer.textContent = timeStr;
    }
    if (app.fails !== hudCache.fails) {
      hudCache.fails = app.fails;
      elHudFails.textContent = `失误 ${app.fails}`;
    }
    const k = getCombinedKeys();
    const activeLabels = [];
    if (k.left) activeLabels.push("←左");
    if (k.right) activeLabels.push("→右");
    if (k.jump) activeLabels.push("跳");
    if (k.crouch) activeLabels.push("蹲");
    if (k.prone) activeLabels.push("趴/滑");
    const keysStr = activeLabels.length ? `动作：${activeLabels.join("+")}` : "动作：待机";
    if (keysStr !== hudCache.keys) {
      hudCache.keys = keysStr;
      elHudPartnerKeys.textContent = keysStr;
    }

    renderGame();
  } else {
    app.worldTime += dt * 0.45;
    renderGame();
  }

  requestAnimationFrame(loop);
}

// ==========================================
// 11. Multi-Touch & Keyboard Input Bindings
// ==========================================
function setControlKey(key, pressed) {
  if (app.localKeys[key] === pressed) return;
  app.localKeys[key] = pressed;
  syncLocalInputIfChanged();
}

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
// 12. UI Button Event Wiring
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
  startRun(0, null);
});

btnLocalContinue.addEventListener("click", () => {
  sfx.unlock();
  const saved = loadSavedProgress();
  if (!saved) return;
  closeSocket();
  app.isLocal = true;
  app.you = { id: "local", isHost: true, role: "dir" };
  startRun(saved.levelIndex, saved);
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
  setTimeout(() => { btn.textContent = "📋 复制邀请链接"; }, 1800);
});

btnSwapRoles.addEventListener("click", () => {
  sfx.unlock();
  sendWS({ type: "swap_roles" });
});

btnStartGame.addEventListener("click", () => {
  sfx.unlock();
  sendWS({ type: "start_game", levelIndex: 0, saveData: null });
});

btnStartSaved.addEventListener("click", () => {
  sfx.unlock();
  const saved = loadSavedProgress();
  if (!saved) return;
  sendWS({ type: "start_game", levelIndex: saved.levelIndex, saveData: saved });
});

document.getElementById("btn-leave-room").addEventListener("click", () => {
  closeSocket();
  history.replaceState(null, "", "/");
  switchScreen("home");
});

// HUD Save & Reset buttons
document.getElementById("btn-save").addEventListener("click", () => {
  sfx.unlock();
  triggerSharedAction("save");
});

document.getElementById("btn-reset").addEventListener("click", () => {
  sfx.unlock();
  modalReset.classList.remove("hidden");
});

document.getElementById("btn-reset-checkpoint").addEventListener("click", () => {
  sfx.unlock();
  triggerSharedAction("reset_checkpoint");
});

document.getElementById("btn-reset-level").addEventListener("click", () => {
  sfx.unlock();
  triggerSharedAction("reset_level");
});

document.getElementById("btn-reset-all").addEventListener("click", () => {
  sfx.unlock();
  triggerSharedAction("reset_all");
});

document.getElementById("btn-reset-cancel").addEventListener("click", () => {
  modalReset.classList.add("hidden");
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
  setTimeout(() => sendWS({ type: "start_game", levelIndex: 0, saveData: null }), 120);
});

document.getElementById("btn-replay-same").addEventListener("click", () => {
  sfx.unlock();
  if (app.isLocal) {
    startRun(0, null);
  } else {
    sendWS({ type: "start_game", levelIndex: 0, saveData: null });
  }
});

document.getElementById("btn-victory-home").addEventListener("click", () => {
  closeSocket();
  history.replaceState(null, "", "/");
  switchScreen("home");
});

refreshSaveButtons();

// Auto-join if opened via invite link (?room=XXXX)
const urlRoom = new URLSearchParams(location.search).get("room");
if (urlRoom) {
  inputRoomCode.value = urlRoom.toUpperCase();
  connectToRoom(urlRoom);
}

requestAnimationFrame(loop);
