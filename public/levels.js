// 4 hand-crafted Q-style Candy Lab levels for 《合拍小团子》
// World baseline floor: y = 380, logical viewport: 860 x 450
// Character heights: stand = 48, crouch = 30, prone/slide = 18

export const WORLD_HEIGHT = 450;
export const FLOOR_Y = 380;

export const LEVELS = [
  {
    id: 1,
    name: "第1关 · 糖果启程",
    subtitle: "熟悉分工：方向手带路，动作手负责跳和蹲！",
    width: 2050,
    spawn: { x: 80, y: 330 },
    checkpoint: { x: 920, y: 380 },
    goal: { x: 1870, y: 380 },
    theme: { skyTop: "#bfe9ff", skyBottom: "#fff2d6", hillA: "#ffd0e0", hillB: "#c8f2dc" },
    signs: [
      { x: 250, y: 380, text: "跳过去!" },
      { x: 560, y: 380, text: "按住蹲下钻洞" },
      { x: 1440, y: 380, text: "小心尖刺!" },
    ],
    platforms: [
      // Start ground
      { x: 0, y: 380, w: 340, h: 90, style: "biscuit" },
      // After pit 1 (95px gap)
      { x: 435, y: 380, w: 805, h: 90, style: "biscuit" },
      // Low ceiling crouch tunnel (clearance = 380 - 342 = 38px)
      { x: 640, y: 250, w: 210, h: 92, style: "steel" },
      // Elevated biscuit platform
      { x: 1010, y: 315, w: 220, h: 28, style: "biscuit" },
      // After pit 2 (105px gap)
      { x: 1345, y: 380, w: 705, h: 90, style: "biscuit" },
    ],
    movingPlatforms: [],
    spikes: [
      { x: 1530, y: 362, w: 48, h: 18 },
    ],
    lasers: [],
  },
  {
    id: 2,
    name: "第2关 · 激光与滑铲",
    subtitle: "跑起来按住「趴下」帅气滑铲，贴地钻过红激光！",
    width: 2360,
    spawn: { x: 80, y: 330 },
    checkpoint: { x: 1210, y: 380 },
    goal: { x: 2180, y: 380 },
    theme: { skyTop: "#c8e4ff", skyBottom: "#ffe5f0", hillA: "#d8ccff", hillB: "#ffe0b8" },
    signs: [
      { x: 270, y: 380, text: "跑动+趴下=滑铲!" },
      { x: 890, y: 380, text: "极低通道按住趴" },
      { x: 1600, y: 380, text: "激光长廊冲呀!" },
    ],
    platforms: [
      { x: 0, y: 380, w: 680, h: 90, style: "biscuit" },
      // Pit 1 (105px)
      { x: 785, y: 380, w: 1575, h: 90, style: "biscuit" },
      // Very low steel tunnel (clearance = 380 - 354 = 26px, requires prone/slide)
      { x: 960, y: 260, w: 190, h: 94, style: "steel" },
      // Mid-air safe biscuit over spikes
      { x: 1310, y: 312, w: 165, h: 26, style: "biscuit" },
    ],
    movingPlatforms: [],
    spikes: [
      { x: 1300, y: 362, w: 185, h: 18 },
    ],
    lasers: [
      // Low horizontal laser #1 (beam at y=353, height 10 -> bottom 354 -> 26px clearance)
      { x: 370, y: 344, w: 180, h: 10, orientation: "h", period: 0, onTime: 1 },
      // Long horizontal laser corridor (26px clearance)
      { x: 1690, y: 344, w: 260, h: 10, orientation: "h", period: 0, onTime: 1 },
    ],
  },
  {
    id: 3,
    name: "第3关 · 节奏挑战",
    subtitle: "搭上发条移动平台，高低障碍交替来袭！",
    width: 2560,
    spawn: { x: 75, y: 330 },
    checkpoint: { x: 960, y: 380 },
    goal: { x: 2385, y: 380 },
    theme: { skyTop: "#d4f1ff", skyBottom: "#fff5cc", hillA: "#b8f0d8", hillB: "#ffd2c2" },
    signs: [
      { x: 430, y: 380, text: "等移动平台!" },
      { x: 1000, y: 380, text: "跳完立刻滑铲!" },
      { x: 1730, y: 380, text: "再搭一程!" },
    ],
    platforms: [
      { x: 0, y: 380, w: 510, h: 90, style: "biscuit" },
      // Chasm 1 (x: 510..910) bridged by moving platform 1
      { x: 910, y: 380, w: 900, h: 90, style: "biscuit" },
      // Raised platform with crouch tunnel on top (315 - 277 = 38px)
      { x: 1490, y: 315, w: 230, h: 28, style: "biscuit" },
      { x: 1535, y: 205, w: 145, h: 72, style: "steel" },
      // Chasm 2 (x: 1810..2190) bridged by moving platform 2
      { x: 2190, y: 380, w: 370, h: 90, style: "biscuit" },
    ],
    movingPlatforms: [
      { id: "m1", x: 540, y: 345, w: 125, h: 24, axis: "x", range: 210, speed: 1.25, phase: 0 },
      { id: "m2", x: 1845, y: 338, w: 125, h: 24, axis: "x", range: 195, speed: 1.45, phase: 1.1 },
    ],
    spikes: [
      { x: 250, y: 362, w: 48, h: 18 },
      { x: 1075, y: 362, w: 48, h: 18 },
    ],
    lasers: [
      // Low laser right after spike jump
      { x: 1225, y: 344, w: 165, h: 10, orientation: "h", period: 0, onTime: 1 },
    ],
  },
  {
    id: 4,
    name: "第4关 · 终极默契大考",
    subtitle: "跳、蹲、滑铲、躲激光全上阵，冲向彩虹终点！",
    width: 2880,
    spawn: { x: 75, y: 330 },
    checkpoint: { x: 1215, y: 380 },
    goal: { x: 2710, y: 380 },
    theme: { skyTop: "#ffd6ec", skyBottom: "#dff6ff", hillA: "#c9d4ff", hillB: "#ffe6b3" },
    signs: [
      { x: 200, y: 380, text: "先滑再跳!" },
      { x: 1030, y: 380, text: "看脉冲激光!" },
      { x: 1245, y: 380, text: "先蹲后趴!" },
      { x: 1765, y: 380, text: "坐车也要趴!" },
    ],
    platforms: [
      { x: 0, y: 380, w: 515, h: 90, style: "biscuit" },
      // Pit 1 (105px)
      { x: 620, y: 380, w: 1220, h: 90, style: "biscuit" },
      // Stepping biscuits
      { x: 720, y: 320, w: 110, h: 26, style: "biscuit" },
      { x: 910, y: 275, w: 120, h: 26, style: "biscuit" },
      // Progressive ceiling: first crouch (38px), then prone (26px)
      { x: 1320, y: 250, w: 175, h: 92, style: "steel" },
      { x: 1495, y: 250, w: 185, h: 104, style: "steel" },
      // Chasm 2 (x: 1840..2260) with moving platform + hanging low laser!
      { x: 2260, y: 380, w: 620, h: 90, style: "biscuit" },
    ],
    movingPlatforms: [
      { id: "m3", x: 1870, y: 342, w: 130, h: 24, axis: "x", range: 230, speed: 1.2, phase: 0 },
    ],
    spikes: [
      { x: 745, y: 362, w: 140, h: 18 },
      { x: 2410, y: 362, w: 48, h: 18 },
      { x: 2545, y: 362, w: 48, h: 18 },
    ],
    lasers: [
      // Opening slide laser
      { x: 270, y: 344, w: 175, h: 10, orientation: "h", period: 0, onTime: 1 },
      // Pulsing vertical laser gate (2.5s cycle, on 1.15s, off 1.35s)
      { x: 1115, y: 240, w: 12, h: 140, orientation: "v", period: 2.5, onTime: 1.15 },
      // Overhead low laser above moving platform (platform top y=342, laser bottom y=316 -> 26px clearance!)
      { x: 2010, y: 306, w: 110, h: 10, orientation: "h", period: 0, onTime: 1 },
    ],
  },
];
