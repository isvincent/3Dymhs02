/* 梅岡大冒險 Meigang Quest —— 以楊梅高中 3D 校園為場景的闖關遊戲
   依附於 index.html 公開的 window.YMHS 場景 API，不修改原本的校園模型。 */
(() => {
'use strict';
const Y = window.YMHS;
if (!Y || !Y.T) return;
const T = Y.T, TAU = Math.PI * 2, V = (x, y, z) => new T.Vector3(x, y, z);
const $ = id => document.getElementById(id);
const rnd = (a, b) => a + Math.random() * (b - a);
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- 存檔 ---------- */
const SAVE_KEY = 'ymhs_quest_v1';
function freshSave() { return { v: 1, name: '', color: 0, best: {}, coins: [], wallet: 0, owned: [], hat: null, aura: false, pets: [], heard: [], voiceOn: true, voiceRate: 1.05, finished: false, startAt: 0, clearAt: 0, muted: false } }
let save = (() => { try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s && s.v === 1) return Object.assign(freshSave(), s) } catch (_) { } return freshSave() })();
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)) } catch (_) { } }

/* ---------- 音效 ---------- */
let actx = null;
function tone(freq, dur = .12, type = 'sine', vol = .12, when = 0) {
  if (save.muted) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const t = actx.currentTime + when, o = actx.createOscillator(), g = actx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + dur);
    o.connect(g).connect(actx.destination); o.start(t); o.stop(t + dur + .03);
  } catch (_) { }
}
const SFX = {
  coin() { tone(988, .07, 'square', .05); tone(1319, .16, 'square', .05, .07) },
  ok() { [523, 659, 784].forEach((f, i) => tone(f, .16, 'triangle', .11, i * .08)) },
  bad() { tone(196, .28, 'sawtooth', .06) },
  click() { tone(700, .05, 'triangle', .06) },
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, .26, 'triangle', .12, i * .11)) },
  beep(f = 440) { tone(f, .3, 'sine', .14) }
};

/* ---------- 校園碰撞與範圍 ---------- */
const tilt = .065;
// [中心x, 中心z, 長, 深, 角度, 穿堂缺口寬]
const OBSTACLES = [
  [303, 420, 221, 24, tilt, 44],      // 蘊慧樓（中央圓廳穿堂）
  [303, 329, 224, 23, tilt, 36],      // 悅知樓（中央穿堂）
  [243, 344, 48, 22, tilt, 0],        // 悅知樓西側翼
  [185, 375, 117, 22, Math.PI / 2 + tilt, 20], // 御風樓
  [415, 365, 98, 25, Math.PI / 2 + tilt, 20],  // 迎曦樓
  [93, 230, 96, 24, .595, 0],         // 日新樓
  [172, 254, 73, 24, Math.PI / 2 + .07, 0],    // 工科大樓
  [171, 186, 42, 25, Math.PI / 2 + .07, 0],    // 生科大樓
  [412, 451, 35, 30, tilt, 0],        // 啟明樓
  [354, 542, 96, 54, Math.PI / 2 + .038, 0],   // 禮堂
  [148, 355, 26, 22, Math.PI / 2 + tilt, 0]    // 合作社
].map(([x, z, len, dep, ang, gap]) => ({ x, z, hl: len / 2, hd: dep / 2, c: Math.cos(ang), s: Math.sin(ang), gap: gap / 2, ang, len, dep }));
function inObstacle(px, pz, pad = 2.6) {
  for (const o of OBSTACLES) {
    const dx = px - o.x, dz = pz - o.z;
    const a = dx * o.c - dz * o.s, b = dx * o.s + dz * o.c;
    if (Math.abs(a) < o.hl + pad && Math.abs(b) < o.hd + pad) {
      if (o.gap && Math.abs(a) < o.gap - pad) continue;
      return true;
    }
  }
  return false;
}
function walkable(x, z) {
  if (!Y.inside(x, z)) return false;
  for (const [dx, dz] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) if (!Y.inside(x + dx, z + dz)) return false;
  return !inObstacle(x, z);
}
function trackPoint(a, b) { const x = 353, z = 193, c = Math.cos(.065), s = Math.sin(.065); return [x + a * c + b * s, z - a * s + b * c] }

/* ---------- 關卡設定 ---------- */
const STATIONS = [
  { id: 'yun', name: '蘊慧樓', game: 'g2048', title: '梅岡 2048', emoji: '🔢', color: '#e0774f', pos: [262, 449], kind: '數字合併' },
  { id: 'yue', name: '悅知樓・新圖書館', game: 'slide', title: '校園拼圖推盤', emoji: '🧩', color: '#4f8fe0', pos: [250, 304], kind: '數字推盤' },
  { id: 'courtyard', name: '梅岡中庭', game: 'wheel', title: '智慧輪盤', emoji: '🎡', color: '#d9a52b', pos: [352, 388], kind: '知識問答' },
  { id: 'qiming', name: '啟明樓・紅土藝術空間', game: 'memory', title: '萌寵記憶翻牌', emoji: '🃏', color: '#c9578c', pos: [446, 452], kind: '記憶配對' },
  { id: 'tech', name: '工科與生科大樓', game: 'circuit', title: '電路接接樂', emoji: '⚡', color: '#2fa58c', pos: [203, 238], kind: '旋轉 Puzzle' },
  { id: 'menghu', name: '夢湖生態園區', game: 'simon', title: '夢湖燈籠記憶', emoji: '🏮', color: '#e05252', pos: [254, 532], kind: '序列記憶' },
  { id: 'hall', name: '禮堂與活動中心', game: 'blitz', title: '梅岡快問快答', emoji: '🎤', color: '#8a63d2', pos: [398, 520], kind: '限時搶答' },
  { id: 'ri', name: '日新樓', game: 'hanoi', title: '搬書河內塔', emoji: '📚', color: '#7a8f2e', pos: [112, 258], kind: '邏輯 Puzzle' },
  { id: 'field', name: '田徑場', game: 'race', title: '400m 跑道衝刺', emoji: '🏃', color: '#e06a2b', pos: trackPoint(-40, 70), kind: '3D 競速' },
  { id: 'solar', name: '光電風雨球場', game: 'solar', title: '太陽能收集戰', emoji: '☀️', color: '#e8a317', pos: [296, 114], kind: '3D 收集' }
];
const stationById = Object.fromEntries(STATIONS.map(s => [s.id, s]));
const SPAWN = [293, 572];
const SHOP_POS = [148, 330];
const FINALE_POS = [351, 302];
const NPCS = [
  { id: 'guide', name: '梅梅學姊', pos: [306, 560], shirt: '#ffffff', pack: '#2f6b4f', hair: '#3b2a20',
    lines: ['歡迎來到梅岡！我是梅梅學姊 👋', '校園裡藏著 10 個闖關站（看那些發光的光柱！），每過一關就能拿到梅花徽章。', '路上的金色「梅花幣」記得撿，可以到員生合作社換造型道具喔！', '每棟建築旁都有藍色光圈的「語音導覽解說牌」，靠近按 E 就能聽我介紹那裡的故事；也可以按左上角的「語音導覽」讓我帶你逛一圈！', '集滿 10 枚徽章後，到榕蔭大道司令台參加結業典禮吧！'] },
  { id: 'clerk', name: '合作社阿姨', pos: SHOP_POS, shirt: '#f6c453', pack: '#c0573e', hair: '#5a4030', shop: true,
    lines: ['同學好！要買點什麼嗎？'] },
  { id: 'principal', name: '校長', pos: FINALE_POS, shirt: '#2d3b55', pack: '#2d3b55', hair: '#9a9a9a', finale: true,
    lines: ['同學，你的梅花徽章還沒收集齊喔！完成 10 個闖關站再來找我。'] }
];
const SHOP = [
  { id: 'cap', name: '梅岡小黃帽', icon: '🧢', price: 5, slot: 'hat' },
  { id: 'phones', name: '音樂耳機', icon: '🎧', price: 8, slot: 'hat' },
  { id: 'grad', name: '學士帽', icon: '🎓', price: 14, slot: 'hat' },
  { id: 'crown', name: '梅花皇冠', icon: '👑', price: 22, slot: 'hat' },
  { id: 'aura', name: '梅花光環', icon: '🌸', price: 28, slot: 'aura' }
];
const PACK_COLORS = ['#d6457a', '#2f7bd6', '#2f9b5f', '#f08a1f'];
const PET_SPECIES = [...new Map(Y.animalActors.map(a => [a.info.species, a.info.emoji])).entries()];

const COIN_SPOTS = [
  [293, 528], [293, 498], [293, 468], [228, 446], [365, 447], [450, 405], [205, 444], [258, 372], [330, 360],
  [386, 395], [250, 288], [405, 298], [455, 285], [300, 193], [415, 196], [355, 145], [262, 80], [462, 96],
  [140, 300], [128, 190], [210, 548], [275, 570], [480, 330], [492, 215], [470, 432], [400, 575], [60, 290], [215, 300]
];

/* ---------- 3D 物件 ---------- */
const gameRoot = new T.Group(); gameRoot.visible = false; Y.scene.add(gameRoot);
const std = (color, extra = {}) => new T.MeshStandardMaterial(Object.assign({ color, roughness: .75 }, extra));
const BOX = new T.BoxGeometry(1, 1, 1), SPH = new T.SphereGeometry(1, 18, 14), CYL = new T.CylinderGeometry(1, 1, 1, 18);
function mesh(geo, mat, x, y, z, sx, sy, sz, parent) {
  const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; parent && parent.add(m); return m;
}
function emojiTexture(emoji, size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d');
  g.font = (size * .78) + 'px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(emoji, size / 2, size / 2 + size * .05);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}
function flowerGeometry(r = 3.2, depth = .8) {
  const pts = [];
  for (let k = 0; k <= 150; k++) { const t = k / 150 * TAU, rr = r * (.5 + .5 * Math.abs(Math.cos(2.5 * t))); pts.push(new T.Vector2(Math.cos(t) * rr, Math.sin(t) * rr)) }
  const g = new T.ExtrudeGeometry(new T.Shape(pts), { depth, bevelEnabled: true, bevelSize: .28, bevelThickness: .3, bevelSegments: 2 });
  g.center(); return g;
}
const FLOWER_GEO = flowerGeometry();

// 學生角色
function buildStudent({ shirt = '#ffffff', pants = '#2c3e66', pack = '#d6457a', hair = '#2b2320', skin = '#f1c9a5', tie = '#c0392b' } = {}) {
  const g = new T.Group(), legs = [], arms = [];
  for (const side of [-1, 1]) {
    const leg = new T.Group(); leg.position.set(side * .72, 3.3, 0); g.add(leg);
    mesh(BOX, std(pants), 0, -1.5, 0, .95, 3, 1.05, leg);
    mesh(BOX, std('#2a2a2a'), 0, -3.05, .22, 1.05, .55, 1.5, leg);
    legs.push(leg);
    const arm = new T.Group(); arm.position.set(side * 1.78, 6.4, 0); g.add(arm);
    mesh(BOX, std(shirt), 0, -.9, 0, .7, 1.9, .75, arm);
    mesh(SPH, std(skin), 0, -2.05, 0, .42, .42, .42, arm);
    arms.push(arm);
  }
  mesh(BOX, std(shirt), 0, 5.0, 0, 2.85, 3.5, 1.7, g);
  mesh(BOX, std(pants), 0, 3.5, 0, 2.9, .6, 1.75, g);
  mesh(BOX, std(tie), 0, 5.6, .88, .42, 1.6, .12, g);
  mesh(BOX, std(pack), 0, 5.2, -1.3, 2.3, 2.8, 1.0, g);
  mesh(BOX, std(pack), 0, 4.3, -1.85, 1.6, 1.1, .3, g);
  mesh(SPH, std(skin), 0, 8.35, 0, 1.55, 1.5, 1.45, g);
  mesh(SPH, std(hair), 0, 8.95, -.18, 1.65, 1.2, 1.58, g);
  mesh(BOX, std(hair), 0, 8.0, -1.0, 2.6, 1.6, .8, g);
  const eyeMat = std('#1a1a1a');
  for (const side of [-1, 1]) {
    mesh(SPH, eyeMat, side * .52, 8.4, 1.32, .17, .22, .1, g);
    mesh(SPH, std('#f4a5a5'), side * .9, 8.0, 1.2, .25, .14, .08, g);
  }
  const hatSlot = new T.Group(); hatSlot.position.y = 9.9; g.add(hatSlot);
  return { g, legs, arms, hatSlot };
}
function buildHat(id) {
  const h = new T.Group();
  if (id === 'cap') {
    mesh(SPH, std('#f5c518'), 0, -.15, 0, 1.68, .9, 1.68, h);
    mesh(BOX, std('#f5c518'), 0, -.45, 1.5, 2.3, .18, 1.6, h);
    mesh(SPH, std('#d6457a'), 0, .68, 0, .3, .3, .3, h);
  } else if (id === 'phones') {
    const band = new T.Mesh(new T.TorusGeometry(1.75, .2, 8, 24, Math.PI), std('#333')); band.position.y = -1.3; h.add(band);
    for (const s of [-1, 1]) { const cup = mesh(CYL, std('#e74c8b'), s * 1.75, -1.6, 0, .75, .5, .75, h); cup.rotation.z = Math.PI / 2 }
  } else if (id === 'grad') {
    mesh(CYL, std('#1d1d22'), 0, -.2, 0, 1.45, .9, 1.45, h);
    const top = mesh(BOX, std('#1d1d22'), 0, .35, 0, 3.6, .2, 3.6, h); top.rotation.y = Math.PI / 4;
    mesh(BOX, std('#f2b632'), 1.2, -.2, 1.2, .12, 1.3, .12, h);
    mesh(SPH, std('#f2b632'), 1.2, -.95, 1.2, .25, .3, .25, h);
  } else if (id === 'crown') {
    const gold = std('#f2b632', { metalness: .7, roughness: .3, emissive: '#5a3a00', emissiveIntensity: .3 });
    mesh(new T.CylinderGeometry(1, 1, 1, 20, 1, true), gold, 0, 0, 0, 1.45, .9, 1.45, h).material.side = T.DoubleSide;
    for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; const c = mesh(new T.ConeGeometry(1, 1, 6), gold, Math.sin(a) * 1.4, .8, Math.cos(a) * 1.4, .35, .8, .35, h) }
    mesh(SPH, std('#e74c8b', { emissive: '#e74c8b', emissiveIntensity: .4 }), 0, .1, 1.45, .28, .28, .2, h);
  }
  return h;
}

// 玩家
const player = { x: SPAWN[0], z: SPAWN[1], yaw: Math.PI, speed: 46, moving: 0, walkT: 0, target: null, pendingStation: null, stuck: 0 };
let avatar = null;
const playerGroup = new T.Group(); gameRoot.add(playerGroup);
const playerRing = new T.Mesh(new T.RingGeometry(3.6, 4.6, 36), new T.MeshBasicMaterial({ color: '#ffd56b', transparent: true, opacity: .85, side: T.DoubleSide, depthWrite: false }));
playerRing.rotation.x = -Math.PI / 2; playerRing.position.y = .35; playerGroup.add(playerRing);
const auraGroup = new T.Group(); playerGroup.add(auraGroup);
{
  const petalMat = new T.MeshStandardMaterial({ color: '#ff9cc2', emissive: '#ff5c9a', emissiveIntensity: .5 });
  for (let i = 0; i < 6; i++) { const p = new T.Mesh(FLOWER_GEO, petalMat); p.scale.setScalar(.32); const a = i / 6 * TAU; p.position.set(Math.sin(a) * 6, 2, Math.cos(a) * 6); auraGroup.add(p) }
}
function rebuildAvatar() {
  if (avatar) playerGroup.remove(avatar.g);
  avatar = buildStudent({ pack: PACK_COLORS[save.color] || PACK_COLORS[0], tie: PACK_COLORS[save.color] || '#c0392b' });
  avatar.g.scale.setScalar(1.12);
  playerGroup.add(avatar.g);
  if (save.hat) avatar.hatSlot.add(buildHat(save.hat));
  auraGroup.visible = !!save.aura;
}
// 導航箭頭
const guideArrow = new T.Group(); gameRoot.add(guideArrow);
{
  const mat = new T.MeshBasicMaterial({ color: '#ff5c9a', transparent: true, opacity: .9, depthWrite: false });
  const head = new T.Mesh(new T.ConeGeometry(2.2, 4.4, 4), mat); head.rotation.x = Math.PI / 2; head.position.z = 2; head.scale.y = .5;
  const tail = new T.Mesh(new T.BoxGeometry(1.4, .4, 3.4), mat); tail.position.z = -1.6;
  guideArrow.add(head, tail);
}

// 闖關站
const stationProps = {};
const pickMeshes = [];
function makeStation(st) {
  const g = new T.Group(); g.position.set(st.pos[0], 0, st.pos[1]); gameRoot.add(g);
  const col = new T.Color(st.color);
  mesh(new T.CylinderGeometry(6.2, 7.2, 1.4, 28), std('#efe7d3'), 0, .7, 0, 1, 1, 1, g);
  mesh(new T.CylinderGeometry(4.6, 4.6, .3, 28), std(st.color, { emissive: st.color, emissiveIntensity: .35 }), 0, 1.5, 0, 1, 1, 1, g);
  const ring = new T.Mesh(new T.RingGeometry(7.4, 8.6, 40), new T.MeshBasicMaterial({ color: col, transparent: true, opacity: .7, side: T.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = .4; g.add(ring);
  const beamMat = new T.MeshBasicMaterial({ color: col, transparent: true, opacity: .2, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
  const beam = new T.Mesh(new T.CylinderGeometry(1.6, 2.6, 80, 18, 1, true), beamMat); beam.position.y = 41; g.add(beam);
  const flowerMat = new T.MeshStandardMaterial({ color: '#ff8fb8', emissive: '#ff4f8f', emissiveIntensity: .35, roughness: .4 });
  const flower = new T.Mesh(FLOWER_GEO, flowerMat); flower.position.y = 11; flower.scale.setScalar(1.15); g.add(flower);
  const core = new T.Mesh(SPH, std('#ffd84d', { emissive: '#ffb300', emissiveIntensity: .4 })); core.scale.setScalar(.95); flower.add(core); core.position.z = .7;
  const sprite = new T.Sprite(new T.SpriteMaterial({ map: emojiTexture(st.emoji), depthWrite: false }));
  sprite.scale.setScalar(7.5); sprite.position.y = 19.5; g.add(sprite);
  const hit = new T.Mesh(new T.CylinderGeometry(7, 7, 24, 10), new T.MeshBasicMaterial({ visible: false }));
  hit.position.y = 12; hit.userData.stationId = st.id; g.add(hit); pickMeshes.push(hit);
  stationProps[st.id] = { g, ring, beam, beamMat, flower, flowerMat, sprite };
}
STATIONS.forEach(makeStation);
function refreshStationLook() {
  for (const st of STATIONS) {
    const p = stationProps[st.id], done = (save.best[st.id] || 0) > 0;
    p.flowerMat.color.set(done ? '#ffd257' : '#ff8fb8'); p.flowerMat.emissive.set(done ? '#d18a00' : '#ff4f8f');
    p.beamMat.opacity = done ? .1 : .22; p.beam.scale.y = done ? .45 : 1; p.beam.position.y = done ? 19 : 41;
  }
}

// 梅花幣
function coinFaceTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#f5c542'; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#b8860b'; g.lineWidth = 8; g.beginPath(); g.arc(64, 64, 52, 0, TAU); g.stroke();
  g.fillStyle = '#9a6a00'; g.font = 'bold 64px "Noto Sans TC","Microsoft JhengHei",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('梅', 64, 68);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}
const coinFace = coinFaceTexture();
const coinSide = std('#e8b020', { metalness: .6, roughness: .3, emissive: '#6a4800', emissiveIntensity: .35 });
const coinCap = new T.MeshStandardMaterial({ map: coinFace, metalness: .4, roughness: .35, emissive: '#5a3c00', emissiveIntensity: .25 });
const COIN_GEO = new T.CylinderGeometry(2.4, 2.4, .55, 26);
const coins = COIN_SPOTS.map((p, i) => {
  const g = new T.Group(); g.position.set(p[0], 5, p[1]);
  const m = new T.Mesh(COIN_GEO, [coinSide, coinCap, coinCap]); m.rotation.x = Math.PI / 2; g.add(m); gameRoot.add(g);
  return { id: i, x: p[0], z: p[1], g, taken: false };
});
function refreshCoins() { coins.forEach(c => { c.taken = save.coins.includes(c.id); c.g.visible = !c.taken }) }

// NPC
const npcObjs = NPCS.map(n => {
  const a = buildStudent({ shirt: n.shirt, pack: n.pack, hair: n.hair, tie: n.pack, pants: n.id === 'principal' ? '#2d3b55' : '#2c3e66' });
  a.g.scale.setScalar(1.12); a.g.position.set(n.pos[0], 0, n.pos[1]); gameRoot.add(a.g);
  const bubble = new T.Sprite(new T.SpriteMaterial({ map: emojiTexture(n.shop ? '🛒' : n.finale ? '🎓' : '💬'), depthWrite: false }));
  bubble.scale.setScalar(5); bubble.position.y = 14.5; a.g.add(bubble);
  return { ...n, a, bubble };
});
npcObjs.forEach(n => { n.a.g.rotation.y = Math.PI });
// 結業獎盃（典禮時升起）
const trophy = new T.Group(); trophy.position.set(FINALE_POS[0] + 10, 0, FINALE_POS[1] + 4); trophy.visible = false; gameRoot.add(trophy);
{
  const gold = std('#f2b632', { metalness: .8, roughness: .25, emissive: '#6a4400', emissiveIntensity: .35 });
  mesh(new T.CylinderGeometry(3.2, 3.8, 2, 20), std('#6b4a2b'), 0, 1, 0, 1, 1, 1, trophy);
  mesh(new T.CylinderGeometry(.8, 1.2, 4, 14), gold, 0, 4, 0, 1, 1, 1, trophy);
  mesh(new T.CylinderGeometry(4, 1.6, 6, 22, 1, true), gold, 0, 9, 0, 1, 1, 1, trophy).material.side = T.DoubleSide;
  for (const s of [-1, 1]) { const h = new T.Mesh(new T.TorusGeometry(1.8, .35, 8, 18), gold); h.position.set(s * 4.3, 9.5, 0); h.rotation.y = Math.PI / 2 * 0; trophy.add(h) }
  const f = new T.Mesh(FLOWER_GEO, std('#ff8fb8', { emissive: '#ff4f8f', emissiveIntensity: .5 })); f.position.y = 15; f.scale.setScalar(.9); trophy.add(f);
}

// 粒子特效
const bursts = [];
const burstGeo = new T.BoxGeometry(.7, .7, .7);
function burst(x, y, z, color = '#ffd84d', n = 16, power = 18) {
  const mat = new T.MeshBasicMaterial({ color, transparent: true, opacity: 1, depthWrite: false });
  for (let i = 0; i < n; i++) {
    const m = new T.Mesh(burstGeo, mat); m.position.set(x, y, z); gameRoot.add(m);
    const a = Math.random() * TAU, u = rnd(.3, 1);
    bursts.push({ m, mat, vx: Math.cos(a) * power * u, vy: rnd(10, 24), vz: Math.sin(a) * power * u, life: 0, max: rnd(.6, 1.1) });
  }
}
function updateBursts(dt) {
  for (let i = bursts.length - 1; i >= 0; i--) {
    const b = bursts[i]; b.life += dt;
    b.m.position.x += b.vx * dt; b.m.position.y += b.vy * dt; b.m.position.z += b.vz * dt; b.vy -= 32 * dt;
    b.m.rotation.x += dt * 6; b.m.rotation.y += dt * 5;
    b.m.scale.setScalar(Math.max(.05, 1 - b.life / b.max));
    if (b.life >= b.max) { gameRoot.remove(b.m); bursts.splice(i, 1) }
  }
}

// 3D 挑戰物件（跑道環、太陽能球）
const challengeGroup = new T.Group(); gameRoot.add(challengeGroup);
const RING_GEO = new T.TorusGeometry(7, .9, 10, 36);
const ORB_GEO = new T.IcosahedronGeometry(2.6, 1);

/* ---------- DOM ---------- */
const atlas = document.querySelector('.atlas');
const layer = document.createElement('div'); layer.className = 'q-layer'; layer.hidden = true;
layer.innerHTML = `
  <div class="q-labels" id="qLabels"></div>
  <div class="q-hud">
    <div class="q-hud-card">
      <div class="q-player"><span class="q-ava">🎒</span><b id="qName">同學</b></div>
      <div class="q-stats">
        <span title="徽章">🏅 <b id="qBadges">0</b>/10</span>
        <span title="星星">⭐ <b id="qStars">0</b>/30</span>
        <span title="梅花幣">🪙 <b id="qWallet">0</b></span>
        <span title="萌寵圖鑑">🐾 <b id="qPets">0</b>/${PET_SPECIES.length}</span>
        <span title="地標語音解說">🎧 <b id="qHeard">0</b>/16</span>
      </div>
    </div>
    <div class="q-hud-btns">
      <button class="q-btn" id="qTasksBtn">📋 任務</button>
      <button class="q-btn" id="qHelpBtn">❔ 說明</button>
      <button class="q-btn" id="qTourBtn">🎧 語音導覽</button>
      <button class="q-btn" id="qVoiceBtn" title="語音解說開關">🗣️ 語音</button>
      <button class="q-btn" id="qMuteBtn" title="音效開關">🔊</button>
      <button class="q-btn" id="qExitBtn">🚪 離開</button>
    </div>
  </div>
  <canvas class="q-mini" id="qMini" width="360" height="360"></canvas>
  <div class="q-mini-cap">🧭 校園小地圖（北方朝上）</div>
  <div class="q-toast" id="qToast"></div>
  <div class="q-timer" id="qTimer" hidden></div>
  <div id="qCount"></div>
  <div class="q-prompt" id="qPrompt" hidden></div>
  <div class="q-sub" id="qSub" hidden>
    <div class="q-sub-head"><span id="qSubIcon">🎧</span><b id="qSubTitle"></b><span class="q-sub-prog" id="qSubProg"></span><span class="q-sub-voice" id="qSubVoice"></span>
      <button class="q-sub-btn" id="qSubReplay" title="重播">🔁</button><button class="q-sub-btn" id="qSubNext" title="下一站" hidden>⏭</button><button class="q-sub-btn" id="qSubStop" title="停止">✕</button></div>
    <p id="qSubText"></p><div class="q-sub-bar"><i id="qSubBar"></i></div>
  </div>
  <div class="q-joy" id="qJoy"><div class="q-joy-knob" id="qKnob"></div></div>`;
atlas.appendChild(layer);
document.body.appendChild(layer.querySelector('#qSub')); // 字幕面板獨立於遊戲圖層，地圖探索模式也能顯示（並位於手機側欄之上）
const modal = document.createElement('div'); modal.className = 'q-modal'; modal.hidden = true;
modal.innerHTML = '<div class="q-card" id="qCard"></div>';
document.body.appendChild(modal);
const card = modal.querySelector('#qCard');

function toast(msg) {
  const d = document.createElement('div'); d.innerHTML = msg; $('qToast').appendChild(d);
  setTimeout(() => d.remove(), 2700);
}
function stats() {
  const badges = STATIONS.filter(s => (save.best[s.id] || 0) > 0).length;
  const stars = STATIONS.reduce((n, s) => n + (save.best[s.id] || 0), 0);
  return { badges, stars };
}
function updateHUD() {
  const { badges, stars } = stats();
  $('qName').textContent = save.name || '梅岡同學';
  $('qBadges').textContent = badges; $('qStars').textContent = stars;
  $('qWallet').textContent = save.wallet; $('qPets').textContent = save.pets.length;
  $('qHeard').textContent = (save.heard || []).length; $('qVoiceBtn').textContent = save.voiceOn === false ? '🔇 語音' : '🗣️ 語音';
  $('qTourBtn').textContent = tour.active ? '⏹ 停止導覽' : '🎧 語音導覽';
  $('qMuteBtn').textContent = save.muted ? '🔇' : '🔊';
}

/* ---------- 標籤 ---------- */
const labelEls = new Map();
function makeLabel(key, cls, color) {
  const el = document.createElement('div'); el.className = 'q-tag ' + cls; if (color) el.style.setProperty('--c', color);
  $('qLabels').appendChild(el); labelEls.set(key, el); return el;
}
STATIONS.forEach(s => makeLabel('st-' + s.id, '', s.color));
npcObjs.forEach(n => makeLabel('npc-' + n.id, 'npc'));
function starStr(n) { return '★'.repeat(n) + '☆'.repeat(3 - n) }
function refreshLabels() {
  const allDone = stats().badges === STATIONS.length;
  STATIONS.forEach(s => {
    const el = labelEls.get('st-' + s.id), b = save.best[s.id] || 0;
    el.classList.toggle('done', b > 0);
    el.innerHTML = `${s.emoji} ${esc(s.title)}<small>${esc(s.name)}</small><span class="st">${starStr(b)}</span>`;
  });
  npcObjs.forEach(n => {
    const el = labelEls.get('npc-' + n.id);
    el.innerHTML = n.shop ? '🛒 合作社商店<small>用梅花幣換造型</small>' : n.finale ? (allDone ? '🎓 結業典禮<small>點我領取證書！</small>' : '🔒 結業典禮<small>集滿 10 枚徽章</small>') : '💬 ' + esc(n.name) + '<small>新手導覽</small>';
    el.classList.toggle('locked', !!n.finale && !allDone);
  });
}
const projV = new T.Vector3();
function placeLabels() {
  const cam = Y.activeCamera(), w = Y.stage.clientWidth, h = Y.stage.clientHeight;
  const place = (el, x, y, z) => {
    projV.set(x, y, z).project(cam);
    const sx = (projV.x + 1) / 2 * w, sy = (1 - projV.y) / 2 * h;
    if (projV.z > 1 || sx < -80 || sx > w + 80 || sy < -40 || sy > h + 60) { el.style.display = 'none'; return }
    el.style.display = ''; el.style.left = sx + 'px'; el.style.top = sy + 'px';
    const d = Math.hypot(x - player.x, z - player.z); el.classList.toggle('far', d > 150);
    el.style.zIndex = String(1000 - Math.round(d));
  };
  STATIONS.forEach(s => place(labelEls.get('st-' + s.id), s.pos[0], 25, s.pos[1]));
  npcObjs.forEach(n => place(labelEls.get('npc-' + n.id), n.pos[0], 18, n.pos[1]));
}

/* ---------- 小地圖 ---------- */
const mini = $('qMini'), mg = mini.getContext('2d');
function drawMini(now) {
  const W = mini.width, S = W / 620, ox = -2, oz = 2;
  const P = (x, z) => [(x - ox) * S, (z - oz) * S];
  mg.clearRect(0, 0, W, W);
  mg.save();
  mg.fillStyle = '#e8dcc4'; mg.strokeStyle = '#b48a62'; mg.lineWidth = 3; mg.beginPath();
  Y.outline.forEach(([x, z], i) => { const [a, b] = P(x, z); i ? mg.lineTo(a, b) : mg.moveTo(a, b) }); mg.closePath(); mg.fill(); mg.stroke();
  // 跑道
  mg.strokeStyle = '#c97456'; mg.lineWidth = 9; mg.beginPath();
  for (let k = 0; k <= 60; k++) { const [x, z] = lanePos(k / 60); const [a, b] = P(x, z); k ? mg.lineTo(a, b) : mg.moveTo(a, b) } mg.stroke();
  mg.fillStyle = '#9fb97d'; mg.beginPath(); { const [a, b] = P(353, 193); mg.ellipse(a, b, 130 * S, 70 * S, -.065, 0, TAU) } mg.fill();
  // 夢湖
  mg.fillStyle = '#6bb0b5'; mg.beginPath(); { const [a, b] = P(225, 512); mg.arc(a, b, 15 * S, 0, TAU) } mg.fill();
  // 建築
  mg.fillStyle = '#8f8576';
  for (const o of OBSTACLES) { const [a, b] = P(o.x, o.z); mg.save(); mg.translate(a, b); mg.rotate(-o.ang); mg.fillRect(-o.hl * S, -o.hd * S, o.len * S, o.dep * S); mg.restore() }
  // 梅花幣
  mg.fillStyle = '#e8a90f';
  coins.forEach(c => { if (!c.taken) { const [a, b] = P(c.x, c.z); mg.beginPath(); mg.arc(a, b, 4, 0, TAU); mg.fill() } });
  // 站點
  STATIONS.forEach(s => {
    const [a, b] = P(s.pos[0], s.pos[1]), done = (save.best[s.id] || 0) > 0;
    mg.fillStyle = done ? '#f2b632' : s.color; mg.strokeStyle = '#fff'; mg.lineWidth = 3;
    mg.beginPath(); mg.arc(a, b, 10, 0, TAU); mg.fill(); mg.stroke();
    if (done) { mg.fillStyle = '#fff'; mg.font = 'bold 13px sans-serif'; mg.textAlign = 'center'; mg.textBaseline = 'middle'; mg.fillText('✓', a, b + 1) }
  });
  npcObjs.forEach(n => { const [a, b] = P(n.pos[0], n.pos[1]); mg.fillStyle = '#2f6b4f'; mg.fillRect(a - 6, b - 6, 12, 12) });
  // 挑戰目標
  if (challenge && challenge.target) { const [a, b] = P(challenge.target[0], challenge.target[1]); mg.strokeStyle = '#ff2d7a'; mg.lineWidth = 4; mg.beginPath(); mg.arc(a, b, 9 + Math.sin(now * .01) * 3, 0, TAU); mg.stroke() }
  // 玩家與視角
  const [px, pz] = P(player.x, player.z);
  const back = Y.eye(Y.cameraData.theta, Y.cameraData.elev), fa = Math.atan2(-back.z, -back.x);
  mg.fillStyle = '#ffffff55'; mg.beginPath(); mg.moveTo(px, pz); mg.arc(px, pz, 60, fa - .5, fa + .5); mg.closePath(); mg.fill();
  mg.translate(px, pz); mg.rotate(-player.yaw + Math.PI);
  mg.fillStyle = '#d6457a'; mg.strokeStyle = '#fff'; mg.lineWidth = 3;
  mg.beginPath(); mg.moveTo(0, -13); mg.lineTo(9, 10); mg.lineTo(0, 5); mg.lineTo(-9, 10); mg.closePath(); mg.fill(); mg.stroke();
  mg.restore();
}

/* ---------- 輸入 ---------- */
const keys = new Set();
const KEYMAP = { w: 'f', arrowup: 'f', s: 'b', arrowdown: 'b', a: 'l', arrowleft: 'l', d: 'r', arrowright: 'r' };
let modalKey = null;
window.addEventListener('keydown', e => {
  if (!G.active) return;
  const k = e.key.toLowerCase();
  if (!modal.hidden) {
    if (e.target.tagName === 'INPUT') { if (k === 'enter' && modalKey) modalKey(e); return }
    if (k === 'escape') { if (!G.introOpen) closeModal(); e.preventDefault(); e.stopPropagation(); return }
    if (modalKey) modalKey(e);
    if (k.startsWith('arrow') || k === ' ') e.preventDefault();
    e.stopPropagation(); return;
  }
  if (e.target.tagName === 'INPUT') return;
  if (KEYMAP[k]) { keys.add(KEYMAP[k]); player.target = null; e.preventDefault(); e.stopPropagation(); return }
  if (k === 'shift') { keys.add('run'); return }
  if (k === 'e' || k === 'enter' || k === ' ') { interact(); e.preventDefault(); e.stopPropagation(); return }
  if (k === 'escape' || k === '[' || k === ']' || k === 'home') { e.preventDefault(); e.stopPropagation(); return }
  if (k === 'm') { save.muted = !save.muted; persist(); updateHUD() }
}, true);
window.addEventListener('keyup', e => { const k = e.key.toLowerCase(); if (KEYMAP[k]) keys.delete(KEYMAP[k]); if (k === 'shift') keys.delete('run') }, true);
window.addEventListener('blur', () => keys.clear());

// 搖桿
const joy = { x: 0, y: 0, id: null };
{
  const pad = $('qJoy'), knob = $('qKnob');
  const upd = e => {
    const r = pad.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, R = r.width / 2 - 14;
    let dx = e.clientX - cx, dy = e.clientY - cy; const d = Math.hypot(dx, dy); if (d > R) { dx *= R / d; dy *= R / d }
    joy.x = dx / R; joy.y = -dy / R; knob.style.transform = `translate(${dx}px,${dy}px)`; player.target = null;
  };
  pad.addEventListener('pointerdown', e => { joy.id = e.pointerId; pad.setPointerCapture(e.pointerId); upd(e); e.stopPropagation() });
  pad.addEventListener('pointermove', e => { if (e.pointerId === joy.id) upd(e) });
  const end = e => { if (e.pointerId !== joy.id) return; joy.id = null; joy.x = joy.y = 0; knob.style.transform = '' };
  pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);
}

// 點擊地面移動
const ray = new T.Raycaster(), ndc = new T.Vector2(), groundPlane = new T.Plane(new T.Vector3(0, 1, 0), 0), hitP = new T.Vector3();
function pick(e) {
  if (!modal.hidden) return true;
  const r = Y.canvas.getBoundingClientRect();
  ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  ray.setFromCamera(ndc, Y.activeCamera());
  const hits = ray.intersectObjects(pickMeshes, false);
  if (hits.length) {
    const ud = hits[0].object.userData;
    if (ud.signId) { const sg = signById[ud.signId]; player.target = [sg.x, sg.z]; player.pendingStation = null; player.pendingSign = sg.id; return true }
    const st = stationById[ud.stationId];
    player.target = [st.pos[0], st.pos[1]]; player.pendingStation = st.id; return true;
  }
  if (ray.ray.intersectPlane(groundPlane, hitP)) {
    if (Y.inside(hitP.x, hitP.z)) { player.target = [hitP.x, hitP.z]; player.pendingStation = null; player.pendingSign = null; burst(hitP.x, 1, hitP.z, '#ffffff', 6, 6) }
  }
  return true;
}

/* ---------- 遊戲主流程 ---------- */
const G = { active: false, introOpen: false, pick, tick };
window.YMHS_GAME = G;
let challenge = null, prevPersp = false, nearItem = null, elapsedT = 0, lastMini = 0;

function enterGame() {
  if (!Y.renderer) { alert('此裝置不支援 WebGL 3D 繪圖，無法啟動闖關遊戲。'); return }
  stopNarration();
  prevPersp = Y.perspMode;
  try { Y.stopTour(); Y.stopAnimalFollow(); Y.leaveDetail(); Y.setPlan(false) } catch (_) { }
  $('sidebar').classList.remove('open');
  document.body.classList.add('game-on'); layer.hidden = false; gameRoot.visible = true; G.active = true;
  $('gameOpen').classList.add('nav-active'); $('gameOpen').lastElementChild.textContent = '遊戲中';
  Y.setCameraMode(true); Y.cancelFlight();
  rebuildAvatar(); refreshCoins(); refreshStationLook(); refreshLabels(); updateHUD();
  Y.cameraData.height = 210; Y.cameraData.elev = .66; Y.cameraData.theta = 0.0;
  Y.cameraData.center.set(player.x, 6, player.z);
  Y.setDirty();
  showIntro();
}
function exitGame() {
  stopNarration();
  if (challenge) endChallenge(false, true);
  closeModal();
  G.active = false; document.body.classList.remove('game-on'); layer.hidden = true; gameRoot.visible = false;
  $('gameOpen').classList.remove('nav-active'); $('gameOpen').lastElementChild.textContent = '梅岡大冒險';
  keys.clear(); Y.setCameraMode(prevPersp); Y.resetView();
}
$('gameOpen').onclick = () => G.active ? exitGame() : enterGame();
$('voiceTourOpen').onclick = () => window.YMHS_NARR.startTour();
$('qExitBtn').onclick = exitGame;
$('qMuteBtn').onclick = () => { save.muted = !save.muted; persist(); updateHUD() };
$('qTasksBtn').onclick = () => showTasks();
$('qTourBtn').onclick = () => { if (tour.active) stopNarration(); else startTour(0); updateHUD() };
$('qVoiceBtn').onclick = () => {
  save.voiceOn = save.voiceOn === false; persist(); updateHUD();
  if (!voiceOn() && hasTTS) speechSynthesis.cancel();
  toast(voiceOn() ? '🗣️ 語音解說已開啟' + (ttsVoice ? '（' + esc(ttsVoice.name) + '）' : '（找不到中文語音，將使用系統預設）') : '🔇 語音已關閉，解說只顯示字幕');
};
$('qSubStop').onclick = () => { stopNarration(); updateHUD() };
$('qSubNext').onclick = () => skipTour();
$('qSubReplay').onclick = () => {
  if (tour.active && narr.lmId) { const i = tour.i; stopNarration(true); tour.active = true; tour.i = i; tourStep() }
  else if (narr.lmId) listen(narr.lmId);
  else if (narr.sentences.length) narrate(narr.title, narr.sentences.join(''), { icon: narr.icon });
};
$('qHelpBtn').onclick = () => showHelp();

/* ---------- 彈窗 ---------- */
let modalCleanup = null;
function openModal(html, { wide = false, color = null } = {}) {
  if (modalCleanup) { try { modalCleanup() } catch (_) { } modalCleanup = null }
  modalKey = null; keys.clear();
  card.className = 'q-card' + (wide ? ' wide' : '');
  if (color) card.style.setProperty('--c', color + '33'); else card.style.removeProperty('--c');
  card.innerHTML = html; modal.hidden = false;
  card.querySelectorAll('[data-close]').forEach(b => b.onclick = () => closeModal());
  return card;
}
function closeModal() {
  if (modalCleanup) { try { modalCleanup() } catch (_) { } modalCleanup = null }
  modalKey = null; modal.hidden = true; G.introOpen = false; Y.stage.focus({ preventScroll: true });
}
modal.addEventListener('pointerdown', e => { if (e.target === modal && !G.introOpen && !G.lockModal) closeModal() });
const head = (emoji, sub, title, close = true) => `<header><span class="q-emo">${emoji}</span><div><small>${esc(sub)}</small><h3>${esc(title)}</h3></div>${close ? '<button class="q-x" data-close aria-label="關閉">✕</button>' : ''}</header>`;

function showIntro() {
  G.introOpen = true;
  const resume = save.startAt > 0;
  openModal(`<div class="q-hero"><div style="font-size:46px">🌸🏫🎒</div><h2>梅岡<span>大冒險</span></h2><p>楊梅高中 3D 校園闖關遊戲 · Meigang Quest</p></div>
  <div class="q-body">
    <div class="q-feat">
      <div>🏅 10 座闖關站<br><small>2048、推盤、輪盤、翻牌…</small></div>
      <div>🏃 3D 跑道衝刺<br><small>田徑場限時繞圈</small></div>
      <div>🪙 28 枚梅花幣<br><small>到合作社換造型</small></div>
      <div>🐾 萌寵圖鑑<br><small>靠近 8 種校園動物</small></div>
      <div>🎧 3D 語音導覽<br><small>16 面地標解說牌・自動巡禮</small></div>
      <div>🗣️ 中文語音解說<br><small>優先使用 HsiaoChen 語音</small></div>
    </div>
    <div class="q-field"><label for="qNameIn">你的名字（會印在結業證書上）</label><input id="qNameIn" maxlength="12" placeholder="例如：梅小岡" value="${esc(save.name)}"></div>
    <div class="q-field"><label>書包顏色</label><div class="q-swatches" id="qSw">${PACK_COLORS.map((c, i) => `<button style="background:${c}" data-i="${i}" aria-pressed="${i === save.color}" aria-label="顏色 ${i + 1}"></button>`).join('')}</div></div>
    <p class="q-keys">🖥️ <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / 方向鍵移動、<kbd>Shift</kbd> 奔跑、<kbd>E</kbd> 互動、滑鼠拖曳轉視角、滾輪縮放、點地面自動走過去<br>📱 左下搖桿移動，點地面或光柱也能自動前往</p>
    <div class="q-row end">${resume ? '<button class="q-btn" id="qReset">🗑️ 重新開始</button>' : ''}<button class="q-btn primary" id="qGo">${resume ? '▶ 繼續冒險' : '🚀 開始冒險'}</button></div>
  </div>`, { wide: false });
  card.querySelectorAll('#qSw button').forEach(b => b.onclick = () => {
    save.color = +b.dataset.i; card.querySelectorAll('#qSw button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); rebuildAvatar(); SFX.click();
  });
  const go = () => {
    save.name = ($('qNameIn').value || '').trim().slice(0, 12) || '梅岡同學';
    if (!save.startAt) { save.startAt = Date.now(); setTimeout(() => talk(npcObjs[0]), 600) }
    persist(); updateHUD(); G.introOpen = false; closeModal(); SFX.ok();
  };
  $('qGo').onclick = go; modalKey = e => { if (e.key === 'Enter') go() };
  if ($('qReset')) $('qReset').onclick = () => {
    if (!confirm('確定要清除所有闖關進度、梅花幣與造型嗎？')) return;
    const name = save.name, muted = save.muted; save = freshSave(); save.name = name; save.muted = muted; persist();
    player.x = SPAWN[0]; player.z = SPAWN[1]; rebuildAvatar(); refreshCoins(); refreshSigns(); refreshStationLook(); refreshLabels(); updateHUD(); showIntro();
  };
  setTimeout(() => { const i = $('qNameIn'); i && !save.name && i.focus() }, 50);
}

function showHelp() {
  openModal(head('❔', '遊戲說明', '怎麼玩？') + `<div class="q-body">
  <ol class="q-rules">
    <li>在 3D 校園中走動，找到發光的<b>彩色光柱</b>，那就是闖關站。</li>
    <li>靠近後按 <b>E</b>（或點畫面下方按鈕）進入挑戰，依表現得到 1～3 顆星與梅花徽章。</li>
    <li>每多得 1 顆星，額外獲得 1 枚梅花幣；地上的金色梅花幣走過去就能撿。</li>
    <li>靠近校園裡的可愛動物，會自動登錄到<b>萌寵圖鑑</b>（+2 梅花幣）。</li>
    <li>到<b>員生合作社</b>找阿姨，可用梅花幣購買帽子與光環造型。</li>
    <li>建築旁的<b>語音導覽解說牌</b>（藍色光圈 🔊）靠近按 E 就會播放語音解說，鏡頭會環繞介紹的建築；聽完一處 +1 梅花幣。按左上「🎧 語音導覽」可自動巡禮 16 處地標。</li>
    <li>10 枚徽章到手後，前往<b>榕蔭大道司令台</b>找校長參加結業典禮，領取證書！</li>
  </ol>
  <p class="q-keys"><kbd>W A S D</kbd>／方向鍵：移動　<kbd>Shift</kbd>：奔跑　<kbd>E</kbd>：互動　<kbd>M</kbd>：靜音<br>滑鼠左鍵拖曳：轉動視角　滾輪：縮放　點擊地面：自動走過去</p>
  <div class="q-row end"><button class="q-btn primary" data-close>知道了！</button></div></div>`);
}

function showTasks() {
  const nav = id => `<button class="q-btn" data-nav="${id}">🧭 導航</button>`;
  openModal(head('📋', '冒險進度', '任務清單'), { wide: true });
  const { badges, stars } = stats();
  card.insertAdjacentHTML('beforeend', `<div class="q-body">
    <div class="q-status"><span>🏅 徽章 <b>${badges}/10</b></span><span>⭐ 星星 <b>${stars}/30</b></span><span>🪙 梅花幣 <b>${save.wallet}</b>（已撿 ${save.coins.length}/${coins.length}）</span></div>
    <div class="q-tasks">${STATIONS.map(s => { const b = save.best[s.id] || 0; return `<div class="q-task ${b ? 'done' : ''}" style="--c:${s.color}33"><span class="q-emo">${s.emoji}</span><div><strong>${esc(s.title)}</strong><small>${esc(s.name)} · ${esc(s.kind)}</small></div><span class="st">${starStr(b)}</span>${nav(s.id)}</div>` }).join('')}
    <div class="q-task" style="--c:#2f6b4f33"><span class="q-emo">🎓</span><div><strong>結業典禮</strong><small>榕蔭大道司令台 · 集滿 10 枚徽章</small></div><span class="st">${save.finished ? '🏆' : badges === 10 ? '可前往！' : '🔒'}</span>${nav('finale')}</div>
    <div class="q-task" style="--c:#f2b63233"><span class="q-emo">🛒</span><div><strong>合作社商店</strong><small>員生合作社 · 梅花幣換造型</small></div>${nav('shop')}</div>
    </div>
    <div class="q-sec">🎧 地標語音解說（${(save.heard || []).length}/${TOUR_ORDER.length}）　<button class="q-btn" data-tour>▶ 開始語音導覽</button></div>
    <div class="q-pets q-heard">${TOUR_ORDER.map(id => `<button class="q-btn ${(save.heard || []).includes(id) ? 'gold' : ''}" data-listen="${id}">${(save.heard || []).includes(id) ? '✓' : '🔊'} ${esc(signById[id].name)}</button>`).join('')}</div>
    <div class="q-sec">🐾 萌寵圖鑑（靠近動物自動登錄）</div>
    <div class="q-pets">${PET_SPECIES.map(([sp, em]) => `<span class="${save.pets.includes(sp) ? '' : 'off'}" title="${esc(sp)}">${em}</span>`).join('')}</div>
  </div>`);
  card.querySelector('[data-tour]').onclick = () => { startTour(0); updateHUD() };
  card.querySelectorAll('[data-listen]').forEach(b => b.onclick = () => { const sg = signById[b.dataset.listen]; closeModal(); player.x = sg.x; player.z = sg.z; burst(sg.x, 4, sg.z, '#8ae0ff', 14, 12); tour.active = false; listen(sg.id) });
  card.querySelectorAll('[data-nav]').forEach(b => b.onclick = () => {
    const id = b.dataset.nav, p = id === 'finale' ? FINALE_POS : id === 'shop' ? SHOP_POS : stationById[id].pos;
    G.navTarget = p; closeModal(); toast('🧭 已設定導航，跟著粉紅箭頭走！');
  });
}

/* ---------- 互動 ---------- */
function interactables() {
  const list = STATIONS.map(s => ({ type: 'station', s, x: s.pos[0], z: s.pos[1], r: 15 }));
  npcObjs.forEach(n => list.push({ type: 'npc', n, x: n.pos[0], z: n.pos[1], r: 14 }));
  return list;
}
const INTERACT = interactables();
function interact() {
  if (challenge || !nearItem) return;
  if (nearItem.type === 'station') { stopNarration(); openStation(nearItem.s) }
  else if (nearItem.type === 'sign') { tour.active = false; listen(nearItem.sg.id); updateHUD() }
  else { stopNarration(); talk(nearItem.n) }
}
function talk(n) {
  if (n.shop) return openShop();
  if (n.finale && stats().badges === STATIONS.length) return finale();
  let i = 0;
  const show = () => {
    openModal(head(n.finale ? '🎓' : '💬', 'NPC 對話', n.name) + `<div class="q-body"><p style="font-size:16px">${esc(n.lines[i])}</p><div class="q-row end"><button class="q-btn primary" id="qNext">${i < n.lines.length - 1 ? '下一句 ▶' : '好的！'}</button></div></div>`);
    $('qNext').onclick = next; modalKey = e => { if (e.key === 'Enter' || e.key === ' ' || e.key.toLowerCase() === 'e') next() };
    speakLine(n.lines[i]);
  };
  const next = () => { i++; if (i < n.lines.length) { SFX.click(); show() } else { hushLine(); closeModal() } };
  show();
}

function openShop() {
  const render = () => {
    openModal(head('🛒', '員生合作社', '造型商店'), { wide: true });
    card.insertAdjacentHTML('beforeend', `<div class="q-body"><div class="q-status"><span>你有 🪙 <b>${save.wallet}</b> 枚梅花幣</span><span>造型會顯示在 3D 角色身上</span></div>
    <div class="q-shop">${SHOP.map(it => {
      const own = save.owned.includes(it.id), on = it.slot === 'hat' ? save.hat === it.id : save.aura;
      return `<div class="q-item"><div class="ic">${it.icon}</div><b>${esc(it.name)}</b><small>${own ? '已擁有' : '🪙 ' + it.price}</small>${own ? `<button class="q-btn ${on ? 'gold' : ''}" data-eq="${it.id}">${on ? '✓ 穿戴中' : '穿戴'}</button>` : `<button class="q-btn primary" data-buy="${it.id}" ${save.wallet < it.price ? 'disabled' : ''}>購買</button>`}</div>`;
    }).join('')}</div><div class="q-row end" style="margin-top:12px"><button class="q-btn" data-close>謝謝阿姨！</button></div></div>`);
    card.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => {
      const it = SHOP.find(x => x.id === b.dataset.buy); if (save.wallet < it.price) return;
      save.wallet -= it.price; save.owned.push(it.id); equip(it); SFX.win(); toast(it.icon + ' 購買成功：' + it.name); render();
    });
    card.querySelectorAll('[data-eq]').forEach(b => b.onclick = () => {
      const it = SHOP.find(x => x.id === b.dataset.eq);
      if (it.slot === 'hat') save.hat = save.hat === it.id ? null : it.id; else save.aura = !save.aura;
      persist(); rebuildAvatar(); SFX.click(); render();
    });
  };
  const equip = it => { if (it.slot === 'hat') save.hat = it.id; else save.aura = true; persist(); rebuildAvatar(); updateHUD() };
  render();
}

/* ---------- 關卡框架 ---------- */
const RULES = {
  g2048: ['用方向鍵／WASD 或在棋盤上滑動，合併相同數字。', '合成 <b>128</b> 過關（★）、<b>256</b>（★★）、<b>512</b>（★★★）。', '達成 128 之後可隨時按「結算」。'],
  slide: ['把打亂的 3D 校園空拍照（悅知樓・梅岡中庭・蘊慧樓）拼回原樣，右側有原圖可參考。', '點擊空格旁的拼塊即可移動。', '<b>45 步內 ★★★</b>、80 步內 ★★、其餘 ★。'],
  wheel: ['轉動輪盤，抽到哪一科就回答一題四選一題目。', '共 5 題：答對 3 題過關，4 題 ★★，5 題全對 ★★★。'],
  memory: ['翻開兩張牌，找出相同的校園萌寵。', '<b>12 回合內 ★★★</b>、18 回合內 ★★、其餘 ★。'],
  circuit: ['點擊方塊旋轉電線，讓左邊的 🔋 電力一路傳到右邊的 💡 燈泡。', '有電的線路會發出綠光。', '<b>40 秒內 ★★★</b>、80 秒內 ★★、其餘 ★。'],
  simon: ['夢湖的四盞燈籠會依序亮起，請照順序點回去。', '每回合多一盞。撐過 4 回合過關、6 回合 ★★、完成 8 回合 ★★★。'],
  blitz: ['8 道關於梅岡校園的題目，每題限時 10 秒。', '答對 5 題過關、6 題 ★★、7 題以上 ★★★。'],
  hanoi: ['把 4 本書全部從左邊書架搬到最右邊。', '一次只能搬最上面一本，大書不能壓在小書上。', '點書架選取、再點目標書架放下。<b>15 步（最少步數）★★★</b>、22 步內 ★★。'],
  race: ['回到 3D 校園，沿著 400m 跑道依序穿過 10 個發光拱門！', '按住 <b>Shift</b> 可衝刺。限時 45 秒。', '<b>22 秒內 ★★★</b>、30 秒內 ★★、45 秒內 ★。'],
  solar: ['光電風雨球場旁出現了太陽能光球，在 3D 場景中跑去收集 12 顆！', '畫面上方會倒數時間，粉紅箭頭指向最近的光球。', '<b>22 秒內 ★★★</b>、30 秒內 ★★、45 秒內 ★。']
};
function openStation(st) {
  player.pendingStation = null; player.target = null;
  const best = save.best[st.id] || 0;
  openModal(head(st.emoji, st.name + ' · ' + st.kind, st.title), { color: st.color });
  card.insertAdjacentHTML('beforeend', `<div class="q-body"><ul class="q-rules">${RULES[st.game].map(r => `<li>${r}</li>`).join('')}</ul>
    <div class="q-row"><span style="font-weight:800">最佳紀錄：<span style="color:#e3a21a">${starStr(best)}</span></span><span style="margin-left:auto"></span><button class="q-btn" data-close>先不要</button><button class="q-btn primary" id="qStart">▶ 開始挑戰</button></div></div>`);
  $('qStart').onclick = () => startGame(st);
  modalKey = e => { if (e.key === 'Enter') startGame(st) };
  speakLine(`${st.name}，${st.title}。` + RULES[st.game].join(''));
}
function startGame(st) {
  SFX.click(); hushLine();
  if (st.game === 'race' || st.game === 'solar') { closeModal(); startChallenge(st); return }
  openModal(head(st.emoji, st.name, st.title), { color: st.color, wide: st.game === 'hanoi' || st.game === 'slide' });
  const body = document.createElement('div'); body.className = 'q-body'; card.appendChild(body);
  const api = {
    done: false,
    finish(stars) { if (api.done) return; api.done = true; setTimeout(() => showResult(st, stars), stars > 0 ? 650 : 400) },
    onKey(fn) { modalKey = fn },
    setCleanup(fn) { modalCleanup = fn }
  };
  GAMES[st.game](body, api);
}
function showResult(st, stars) {
  const old = save.best[st.id] || 0, gain = Math.max(0, stars - old), wasAll = stats().badges === STATIONS.length;
  if (stars > old) { save.best[st.id] = stars; save.wallet += gain; persist() }
  if (stars > 0) SFX.win(); else SFX.bad();
  openModal(head(st.emoji, st.name, st.title), { color: st.color });
  card.insertAdjacentHTML('beforeend', `<div class="q-body q-result">
    <div class="q-stars">${[1, 2, 3].map(i => `<span class="${i <= stars ? '' : 'off'}">⭐</span>`).join('')}</div>
    <h4>${stars === 3 ? '太神啦！完美通關 🎉' : stars === 2 ? '表現很棒！🙌' : stars === 1 ? '過關成功！👍' : '差一點點，再試一次吧！💪'}</h4>
    <p>${stars > 0 ? (old === 0 ? '🏅 獲得「' + esc(st.title) + '」梅花徽章！<br>' : '') + (gain ? `🪙 星星獎勵 +${gain} 梅花幣` : '（未超越最佳紀錄，沒有額外獎勵）') : '挑戰失敗不會扣分，隨時可以重來。'}</p>
    <div class="q-row center"><button class="q-btn" id="qAgain">🔁 再玩一次</button><button class="q-btn primary" data-close>🏫 回到校園</button></div></div>`);
  $('qAgain').onclick = () => startGame(st);
  speakLine((stars === 3 ? '太神啦！完美通關！' : stars === 2 ? '表現很棒！' : stars === 1 ? '過關成功！' : '差一點點，再試一次吧！') + (stars > 0 && old === 0 ? `獲得${st.title}梅花徽章！` : ''));
  if (stars > 0) { const p = stationProps[st.id].g.position; burst(p.x, 12, p.z, '#ffd84d', 26, 22); burst(p.x, 12, p.z, '#ff8fb8', 18, 18) }
  refreshStationLook(); refreshLabels(); updateHUD();
  if (!wasAll && stats().badges === STATIONS.length) setTimeout(() => toast('🎓 10 枚徽章到齊！快到榕蔭大道司令台找校長！'), 900);
}

/* ---------- 題庫 ---------- */
const WHEEL_CATS = [
  { name: '梅岡校園', color: '#d6457a', qs: [
    ['楊梅高中的校訓是什麼？', ['愛自己・愛學校・愛國家', '誠正勤樸', '自主・合群・創新', '敦品勵學'], 0],
    ['2021 年落成、由全校師生票選命名的新圖書館大樓是？', ['悅知樓', '蘊慧樓', '日新樓', '迎曦樓'], 0],
    ['學校正門位在哪一條道路上？', ['高獅路', '中山路', '民族路', '梅獅路'], 0],
    ['「夢湖生態園區」是梅高八景中的第幾景？', ['第八景', '第一景', '第三景', '第五景'], 0]] },
  { name: '數學', color: '#4f8fe0', qs: [
    ['log₂ 64 = ?', ['6', '8', '5', '32'], 0],
    ['等差數列 3, 7, 11, … 的第 10 項是？', ['39', '40', '43', '37'], 0],
    ['sin 30° 的值是？', ['1/2', '√3/2', '√2/2', '1'], 0],
    ['從 5 人中選 2 人擔任正副班長，共有幾種方法？', ['20', '10', '25', '5'], 0]] },
  { name: '自然科學', color: '#2fa58c', qs: [
    ['光合作用主要在植物細胞的哪個胞器進行？', ['葉綠體', '粒線體', '高基氏體', '核糖體'], 0],
    ['水的化學式是？', ['H₂O', 'CO₂', 'H₂O₂', 'O₃'], 0],
    ['太陽能光電板主要把太陽光轉換成什麼能量？', ['電能', '化學能', '核能', '位能'], 0],
    ['桃園台地常見的紅土，紅色主要來自哪種物質？', ['氧化鐵', '碳酸鈣', '石英', '硫磺'], 0]] },
  { name: 'English', color: '#e0774f', qs: [
    ['"Library" 的中文是？', ['圖書館', '實驗室', '體育館', '合作社'], 0],
    ['Choose the correct one: She ___ to school every day.', ['goes', 'go', 'going', 'gone'], 0],
    ['"Graduation ceremony" 指的是？', ['畢業典禮', '開學典禮', '運動會', '校慶園遊會'], 0],
    ['Which word means "環境"?', ['environment', 'equipment', 'experiment', 'entertainment'], 0]] },
  { name: '人文史地', color: '#8a63d2', qs: [
    ['楊梅位於台灣哪一個直轄市？', ['桃園市', '新竹縣', '新北市', '苗栗縣'], 0],
    ['台灣最高峰是？', ['玉山', '雪山', '合歡山', '阿里山'], 0],
    ['「台地」的地形特徵是？', ['頂部平坦、周圍有陡坡', '四周高中間低', '狹長的河谷', '海拔低於海平面'], 0],
    ['楊梅是台灣重要的哪一族群聚落？', ['客家', '泰雅', '阿美', '達悟'], 0]] },
  { name: '生活科技', color: '#e8a317', qs: [
    ['電腦中 1 Byte 等於幾個 bit？', ['8', '2', '10', '16'], 0],
    ['LED 的中文是？', ['發光二極體', '液晶顯示器', '積體電路', '電阻器'], 0],
    ['串聯電路中，若一顆燈泡燒壞，其他燈泡會？', ['全部熄滅', '更亮', '不受影響', '變成並聯'], 0],
    ['網址開頭的 https，其中 s 代表？', ['Secure 安全加密', 'Speed 高速', 'School 學校', 'Server 伺服器'], 0]] }
];
const BLITZ_QS = [
  ['蘊慧樓中央最醒目的建築造型是？', ['圓柱形圓廳', '鐘塔', '玻璃金字塔', '紅磚拱門'], 0, '蘊慧樓中央凸出的圓柱形門廳串聯東西兩翼。'],
  ['悅知樓有幾層樓？', ['5 層', '3 層', '7 層', '10 層'], 0, '悅知樓是地上五層的綜合教學大樓暨新圖書館。'],
  ['學校的田徑場是幾公尺跑道？', ['400m', '200m', '300m', '800m'], 0, '北側是 400m 標準跑道田徑場。'],
  ['光電風雨球場的屋頂裝了什麼？', ['太陽能光電板', '游泳池', '停機坪', '空中花園'], 0, '綠能頂棚可發電又能遮風避雨。'],
  ['啟明樓的特色空間叫做？', ['紅土藝術空間', '星空天文台', '海洋館', '音樂廳'], 0, '以桃園紅土為意象的藝文展演空間。'],
  ['學校位在楊梅的哪一處台地？', ['梅岡台地', '林口台地', '八卦台地', '恆春台地'], 0, '梅高坐落於約 5.4 公頃的紅土台地。'],
  ['禮堂與活動中心也是哪項運動的訓練場館？', ['角力', '游泳', '滑冰', '高爾夫'], 0, '禮堂兼作角力隊的訓練場館。'],
  ['工科大樓裡主要有哪些實習工場？', ['資訊、電子與生科', '餐飲與烘焙', '汽車與飛修', '美容與美髮'], 0, '工科與生科大樓有資訊、電子、生科實習工場。'],
  ['日本的哪所學校是梅高的國際交流夥伴？', ['宮崎日向高校', '東京大學附中', '大阪城高校', '北海道札幌高校'], 0, '梅高與日本宮崎日向高校有國際交流。'],
  ['員生合作社旁邊的廣場叫做？', ['活力廣場', '自由廣場', '和平廣場', '勝利廣場'], 0, '下課補給與午餐記憶據點。'],
  ['司令台位於哪條綠蔭廊道旁？', ['榕蔭大道', '椰林大道', '楓香步道', '櫻花大道'], 0, '榕蔭大道與司令台是梅高八景之一。'],
  ['從校門進來兩旁成列的樹是？', ['大王椰子', '櫻花樹', '楓樹', '松樹'], 0, '校門好漢坡兩側是椰林大道。']
];
function quizBlock(q, onAnswer, { timer = 0 } = {}) {
  const order = shuffle([0, 1, 2, 3]);
  const wrap = document.createElement('div');
  wrap.innerHTML = `${timer ? '<div class="q-bar"><i style="width:100%"></i></div>' : ''}<div class="q-q">${esc(q[0])}</div><div class="q-choices">${order.map(i => `<button data-i="${i}">${'ABCD'[order.indexOf(i)]}. ${esc(q[1][i])}</button>`).join('')}</div>`;
  let answered = false, raf = 0;
  const btns = [...wrap.querySelectorAll('button')];
  const answer = i => {
    if (answered) return; answered = true; cancelAnimationFrame(raf);
    const ok = i === q[2];
    btns.forEach(b => { b.disabled = true; if (+b.dataset.i === q[2]) b.classList.add('right'); else if (+b.dataset.i === i) b.classList.add('wrong') });
    ok ? SFX.ok() : SFX.bad();
    if (q[3]) wrap.insertAdjacentHTML('beforeend', `<div class="q-explain">💡 ${esc(q[3])}</div>`);
    onAnswer(ok);
  };
  btns.forEach(b => b.onclick = () => answer(+b.dataset.i));
  wrap.keyHandler = e => { const n = 'abcd1234'.indexOf(e.key.toLowerCase()); if (n >= 0) btns[n % 4].click() };
  if (timer) {
    const bar = wrap.querySelector('.q-bar i'), t0 = performance.now();
    const step = now => { const k = 1 - (now - t0) / (timer * 1000); bar.style.width = Math.max(0, k * 100) + '%'; if (k <= 0) answer(-1); else raf = requestAnimationFrame(step) };
    raf = requestAnimationFrame(step); wrap.stop = () => cancelAnimationFrame(raf);
  }
  return wrap;
}

/* 以 3D 場景即時拍攝拼圖用的校園照片 */
let campusShot = null;
function sceneSnapshot() {
  const R = Y.renderer; if (!R) return './assets/campus-map.png';
  try {
    const size = 600, rt = new T.WebGLRenderTarget(size, size); rt.texture.colorSpace = T.SRGBColorSpace;
    const cam = new T.PerspectiveCamera(40, 1, 4, 5200); cam.position.set(392, 150, 486); cam.lookAt(298, 16, 366); cam.updateMatrixWorld();
    const vis = gameRoot.visible; gameRoot.visible = false;
    R.setRenderTarget(rt); R.render(Y.scene, cam);
    const buf = new Uint8Array(size * size * 4); R.readRenderTargetPixels(rt, 0, 0, size, size, buf);
    R.setRenderTarget(null); rt.dispose(); gameRoot.visible = vis;
    const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'), img = g.createImageData(size, size);
    for (let y = 0; y < size; y++) img.data.set(buf.subarray((size - 1 - y) * size * 4, (size - y) * size * 4), y * size * 4);
    g.putImageData(img, 0, 0);
    let sum = 0; for (let i = 0; i < buf.length; i += 4000) sum += buf[i]; if (sum < 50) return './assets/campus-map.png';
    return c.toDataURL('image/jpeg', .9);
  } catch (_) { try { R.setRenderTarget(null) } catch (__) { } gameRoot.visible = true; return './assets/campus-map.png' }
}

/* ---------- 小遊戲 ---------- */
const GAMES = {
  g2048(body, api) {
    const N = 4; let grid = Array(16).fill(0), moved = new Set(), maxV = 2, score = 0;
    const COLORS = { 2: '#fff3dc', 4: '#ffe2b8', 8: '#ffc08a', 16: '#ff9e6b', 32: '#ff7c5c', 64: '#f2584f', 128: '#f6d365', 256: '#f2c13c', 512: '#e9a823', 1024: '#d6457a', 2048: '#8a63d2' };
    body.innerHTML = `<div class="q-status"><span>分數 <b id="s2048">0</b></span><span>最大方塊 <b id="m2048">2</b></span><span>目標 128 / 256 / 512</span></div><div class="g2048" id="b2048"></div><div class="q-row end" style="margin-top:12px"><button class="q-btn gold" id="end2048" disabled>🏁 結算</button></div>`;
    const board = body.querySelector('#b2048');
    const add = () => { const e = grid.map((v, i) => v ? -1 : i).filter(i => i >= 0); if (!e.length) return; const i = e[Math.floor(Math.random() * e.length)]; grid[i] = Math.random() < .9 ? 2 : 4; moved.add(i) };
    const starsFor = m => m >= 512 ? 3 : m >= 256 ? 2 : m >= 128 ? 1 : 0;
    const render = () => {
      board.innerHTML = grid.map((v, i) => `<div class="${moved.has(i) ? 'pop' : ''}" style="${v ? `background:${COLORS[v] || '#3c3a32'};color:${v >= 128 ? '#fff' : '#5b4a32'}` : ''}">${v || ''}</div>`).join('');
      body.querySelector('#s2048').textContent = score; body.querySelector('#m2048').textContent = maxV;
      body.querySelector('#end2048').disabled = maxV < 128; moved = new Set();
    };
    const canMove = () => grid.some((v, i) => !v || (i % 4 < 3 && grid[i + 1] === v) || (i < 12 && grid[i + 4] === v));
    const move = dir => {
      if (api.done) return; let changed = false;
      for (let line = 0; line < 4; line++) {
        const idx = [0, 1, 2, 3].map(k => dir === 'l' ? line * 4 + k : dir === 'r' ? line * 4 + 3 - k : dir === 'u' ? k * 4 + line : (3 - k) * 4 + line);
        const vals = idx.map(i => grid[i]).filter(Boolean), out = [];
        for (let k = 0; k < vals.length; k++) { if (vals[k] === vals[k + 1]) { out.push(vals[k] * 2); score += vals[k] * 2; k++; moved.add(idx[out.length - 1]) } else out.push(vals[k]) }
        idx.forEach((i, k) => { const nv = out[k] || 0; if (grid[i] !== nv) changed = true; grid[i] = nv });
      }
      if (!changed) return;
      SFX.click(); add(); maxV = Math.max(...grid); render();
      if (maxV >= 512) return api.finish(3);
      if (!canMove()) api.finish(starsFor(maxV));
    };
    body.querySelector('#end2048').onclick = () => api.finish(starsFor(maxV));
    api.onKey(e => { const k = e.key.toLowerCase(); const d = { arrowleft: 'l', a: 'l', arrowright: 'r', d: 'r', arrowup: 'u', w: 'u', arrowdown: 'd', s: 'd' }[k]; if (d) move(d) });
    let sx = 0, sy = 0;
    board.addEventListener('pointerdown', e => { sx = e.clientX; sy = e.clientY });
    board.addEventListener('pointerup', e => { const dx = e.clientX - sx, dy = e.clientY - sy; if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return; move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'r' : 'l') : (dy > 0 ? 'd' : 'u')) });
    add(); add(); render();
  },

  slide(body, api) {
    const IMG = campusShot || (campusShot = sceneSnapshot());
    let tiles = [1, 2, 3, 4, 5, 6, 7, 8, 0], moves = 0, last = -1;
    const nb = i => [i - 3, i + 3, i % 3 ? i - 1 : -1, i % 3 < 2 ? i + 1 : -1].filter(j => j >= 0 && j < 9);
    for (let k = 0; k < 160; k++) { const b = tiles.indexOf(0); const opts = nb(b).filter(j => j !== last); const j = opts[Math.floor(Math.random() * opts.length)]; [tiles[b], tiles[j]] = [tiles[j], tiles[b]]; last = b }
    if (tiles.join() === '1,2,3,4,5,6,7,8,0') { [tiles[0], tiles[1]] = [tiles[1], tiles[0]];[tiles[2], tiles[3]] = [tiles[3], tiles[2]] }
    body.innerHTML = `<div class="q-status"><span>步數 <b id="mvS">0</b></span><span>★★★ ≤45 步</span></div><div class="q-row" style="align-items:flex-start;gap:14px;justify-content:center"><div class="gslide" id="bS" style="flex:1"></div><div style="text-align:center"><img class="gslide-ref" src="${IMG}" alt="原圖"><br><small>原圖</small></div></div>`;
    const board = body.querySelector('#bS');
    const render = () => {
      board.innerHTML = tiles.map((v, i) => v ? `<button data-i="${i}" style="background-image:url(${IMG});background-position:${((v - 1) % 3) * 50}% ${Math.floor((v - 1) / 3) * 50}%"><span>${v}</span></button>` : '<button class="blank" disabled></button>').join('');
      board.querySelectorAll('button[data-i]').forEach(b => b.onclick = () => tap(+b.dataset.i));
      body.querySelector('#mvS').textContent = moves;
    };
    const tap = i => {
      if (api.done) return; const b = tiles.indexOf(0); if (!nb(b).includes(i)) return;
      [tiles[b], tiles[i]] = [tiles[i], tiles[b]]; moves++; SFX.click(); render();
      if (tiles.join() === '1,2,3,4,5,6,7,8,0') { board.querySelector('.blank').style.visibility = 'visible'; board.querySelector('.blank').style.cssText += `;background-image:url(${IMG});background-position:100% 100%`; api.finish(moves <= 45 ? 3 : moves <= 80 ? 2 : 1) }
    };
    api.onKey(e => { const b = tiles.indexOf(0), k = e.key.toLowerCase(); const m = { arrowup: b + 3, w: b + 3, arrowdown: b - 3, s: b - 3, arrowleft: b % 3 < 2 ? b + 1 : -1, a: b % 3 < 2 ? b + 1 : -1, arrowright: b % 3 ? b - 1 : -1, d: b % 3 ? b - 1 : -1 }[k]; if (m !== undefined && m >= 0 && m < 9) tap(m) });
    render();
  },

  memory(body, api) {
    const pets = ['🐧', '🐨', '🐼', '🦌', '🦊', '🐰', '🐕', '🦆'];
    const deck = shuffle([...pets, ...pets]); let open = [], turns = 0, found = 0, lock = false;
    body.innerHTML = `<div class="q-status"><span>回合 <b id="tM">0</b></span><span>配對 <b id="fM">0</b>/8</span><span>★★★ ≤12 回合</span></div><div class="gmem">${deck.map((e, i) => `<button data-i="${i}"><div class="in"><div class="f">梅</div><div class="b">${e}</div></div></button>`).join('')}</div>`;
    const btns = [...body.querySelectorAll('.gmem button')];
    btns.forEach(b => b.onclick = () => {
      const i = +b.dataset.i; if (lock || api.done || b.classList.contains('flip')) return;
      b.classList.add('flip'); open.push(i); SFX.click();
      if (open.length === 2) {
        turns++; body.querySelector('#tM').textContent = turns;
        const [a, c] = open;
        if (deck[a] === deck[c]) { btns[a].classList.add('ok'); btns[c].classList.add('ok'); open = []; found++; SFX.ok(); body.querySelector('#fM').textContent = found; if (found === 8) api.finish(turns <= 12 ? 3 : turns <= 18 ? 2 : 1) }
        else { lock = true; setTimeout(() => { btns[a].classList.remove('flip'); btns[c].classList.remove('flip'); open = []; lock = false }, 750) }
      }
    });
  },

  wheel(body, api) {
    let round = 0, right = 0, spinning = false, angle = 0;
    const used = new Set();
    body.innerHTML = `<div class="q-status"><span>第 <b id="rW">1</b> / 5 題</span><span>答對 <b id="cW">0</b></span></div><div class="gwheel"><canvas width="600" height="600"></canvas><div class="ptr"></div></div><div class="q-row center" style="margin-top:12px"><button class="q-btn primary" id="spinW">🎡 轉動輪盤</button></div><div id="qaW"></div>`;
    const cv = body.querySelector('canvas'), g = cv.getContext('2d'), n = WHEEL_CATS.length, seg = TAU / n;
    const draw = () => {
      g.clearRect(0, 0, 600, 600); g.save(); g.translate(300, 300); g.rotate(angle);
      WHEEL_CATS.forEach((c, i) => {
        g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 290, i * seg - Math.PI / 2, (i + 1) * seg - Math.PI / 2); g.closePath(); g.fillStyle = c.color; g.fill();
        g.strokeStyle = '#fff'; g.lineWidth = 6; g.stroke();
        g.save(); g.rotate(i * seg + seg / 2); g.fillStyle = '#fff'; g.font = 'bold 34px "Noto Sans TC","Microsoft JhengHei",sans-serif'; g.textAlign = 'center'; g.fillText(c.name, 0, -180); g.restore();
      });
      g.beginPath(); g.arc(0, 0, 54, 0, TAU); g.fillStyle = '#fff'; g.fill(); g.font = '56px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🌸', 0, 4);
      g.restore();
    };
    draw();
    const spin = () => {
      if (spinning || api.done) return; spinning = true; body.querySelector('#spinW').disabled = true; body.querySelector('#qaW').innerHTML = '';
      const start = angle, total = TAU * rnd(4, 6) + Math.random() * TAU, t0 = performance.now(), dur = 2600; let lastSeg = -1;
      const step = now => {
        const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3); angle = start + total * e; draw();
        const sIdx = Math.floor(((-angle % TAU) + TAU) % TAU / seg); if (sIdx !== lastSeg) { lastSeg = sIdx; tone(900, .03, 'square', .03) }
        if (k < 1) { raf = requestAnimationFrame(step); return }
        spinning = false; ask(WHEEL_CATS[sIdx]);
      };
      raf = requestAnimationFrame(step);
    };
    let raf = 0; api.setCleanup(() => cancelAnimationFrame(raf));
    const ask = cat => {
      const avail = cat.qs.map((q, i) => i).filter(i => !used.has(cat.name + i)); const qi = avail.length ? avail[Math.floor(Math.random() * avail.length)] : 0; used.add(cat.name + qi);
      const box = body.querySelector('#qaW'); box.innerHTML = `<p style="margin:12px 0 0"><span class="q-tagcat" style="background:${cat.color}">${esc(cat.name)}</span></p>`;
      const qb = quizBlock(cat.qs[qi], ok => {
        round++; if (ok) right++; body.querySelector('#cW').textContent = right;
        setTimeout(() => {
          if (round >= 5) return api.finish(right >= 5 ? 3 : right === 4 ? 2 : right === 3 ? 1 : 0);
          body.querySelector('#rW').textContent = round + 1; body.querySelector('#spinW').disabled = false;
        }, 900);
      });
      box.appendChild(qb); api.onKey(e => { if (!qb.querySelector('button:disabled')) qb.keyHandler(e); else if (e.key === ' ' || e.key === 'Enter') spin() });
      qb.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    };
    body.querySelector('#spinW').onclick = spin;
    api.onKey(e => { if (e.key === ' ' || e.key === 'Enter') spin() });
  },

  circuit(body, api) {
    const R = 5, C = 5, N = 1, E = 2, S = 4, W = 8;
    const rot = m => ((m << 1) | (m >> 3)) & 15;
    const dirs = [[N, -1, 0, S], [E, 0, 1, W], [S, 1, 0, N], [W, 0, -1, E]];
    let start, end, path;
    // 隨機深度優先找出一條從左到右的路
    for (let tries = 0; tries < 200; tries++) {
      start = Math.floor(Math.random() * R); end = Math.floor(Math.random() * R);
      const seen = new Set(), stack = [[start, 0]];
      const dfs = (r, c) => { if (c === C - 1 && r === end) return [[r, c]]; seen.add(r * C + c); for (const [, dr, dc] of shuffle(dirs.slice())) { const nr = r + dr, nc = c + dc; if (nr < 0 || nr >= R || nc < 0 || nc >= C || seen.has(nr * C + nc)) continue; const p = dfs(nr, nc); if (p) return [[r, c], ...p] } return null };
      path = dfs(start, 0); if (path && path.length >= 9) break;
    }
    const mask = Array(R * C).fill(0);
    path.forEach(([r, c], k) => {
      const link = (r2, c2) => { for (const [b, dr, dc] of dirs) if (r + dr === r2 && c + dc === c2) mask[r * C + c] |= b };
      if (k === 0) mask[r * C + c] |= W; else link(...path[k - 1]);
      if (k === path.length - 1) mask[r * C + c] |= E; else link(...path[k + 1]);
    });
    const kinds = [N | S, N | E, N | E | S];
    for (let i = 0; i < R * C; i++) if (!mask[i]) mask[i] = kinds[Math.floor(Math.random() * 3)];
    const solved = mask.slice();
    for (let i = 0; i < R * C; i++) { const k = 1 + Math.floor(Math.random() * 3); for (let j = 0; j < k; j++) mask[i] = rot(mask[i]) }
    const t0 = performance.now(); let taps = 0, timer = 0;
    body.innerHTML = `<div class="q-status"><span>⏱️ <b id="tC">0</b> 秒</span><span>旋轉 <b id="nC">0</b> 次</span><span>★★★ ≤40 秒</span></div><div class="gcirc" id="bC"></div>`;
    const board = body.querySelector('#bC');
    const svg = (m, on) => { const col = on ? '#47f0b3' : '#8aa39a'; let s = `<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="${on ? 4.5 : 3.5}" fill="${col}"/>`; if (m & N) s += `<line x1="20" y1="20" x2="20" y2="0" stroke="${col}" stroke-width="7" stroke-linecap="round"/>`; if (m & E) s += `<line x1="20" y1="20" x2="40" y2="20" stroke="${col}" stroke-width="7" stroke-linecap="round"/>`; if (m & S) s += `<line x1="20" y1="20" x2="20" y2="40" stroke="${col}" stroke-width="7" stroke-linecap="round"/>`; if (m & W) s += `<line x1="20" y1="20" x2="0" y2="20" stroke="${col}" stroke-width="7" stroke-linecap="round"/>`; return s + '</svg>' };
    const powered = () => {
      const on = new Set(); if (!(mask[start * C] & W)) return on;
      const q = [start * C]; on.add(start * C);
      while (q.length) { const i = q.shift(), r = Math.floor(i / C), c = i % C; for (const [b, dr, dc, opp] of dirs) { const nr = r + dr, nc = c + dc; if (nr < 0 || nr >= R || nc < 0 || nc >= C) continue; const j = nr * C + nc; if ((mask[i] & b) && (mask[j] & opp) && !on.has(j)) { on.add(j); q.push(j) } } }
      return on;
    };
    const render = () => {
      const on = powered(); let html = '';
      for (let r = 0; r < R; r++) { html += `<span class="end">${r === start ? '🔋' : ''}</span>`; for (let c = 0; c < C; c++) { const i = r * C + c; html += `<button data-i="${i}" class="${on.has(i) ? 'on' : ''}">${svg(mask[i], on.has(i))}</button>` } html += `<span class="end">${r === end ? (on.has(end * C + C - 1) && (mask[end * C + C - 1] & E) ? '💡' : '🔌') : ''}</span>` }
      board.innerHTML = html;
      board.querySelectorAll('button').forEach(b => b.onclick = () => { if (api.done) return; mask[+b.dataset.i] = rot(mask[+b.dataset.i]); taps++; body.querySelector('#nC').textContent = taps; SFX.click(); render() });
      const last = end * C + C - 1;
      if (on.has(last) && (mask[last] & E)) { clearInterval(timer); SFX.ok(); const sec = (performance.now() - t0) / 1000; api.finish(sec <= 40 ? 3 : sec <= 80 ? 2 : 1) }
    };
    timer = setInterval(() => { const el = body.querySelector('#tC'); if (el) el.textContent = Math.floor((performance.now() - t0) / 1000) }, 250);
    api.setCleanup(() => clearInterval(timer));
    void solved; render();
  },

  simon(body, api) {
    const L = [{ c: '#ff5252', f: 330, e: '🏮' }, { c: '#ffc23d', f: 392, e: '🏮' }, { c: '#3ccf7a', f: 494, e: '🏮' }, { c: '#4aa3ff', f: 587, e: '🏮' }];
    let seq = [], pos = 0, accepting = false, done = 0; const timers = [];
    body.innerHTML = `<div class="q-status"><span>完成回合 <b id="rS">0</b> / 8</span><span id="hS">注意看燈籠亮起順序…</span></div><div class="gsimon">${L.map((l, i) => `<button data-i="${i}" style="background:${l.c};color:${l.c}">${l.e}</button>`).join('')}</div>`;
    const btns = [...body.querySelectorAll('.gsimon button')];
    const flash = (i, ms = 420) => { btns[i].classList.add('lit'); tone(L[i].f, ms / 1000, 'triangle', .14); timers.push(setTimeout(() => btns[i].classList.remove('lit'), ms)) };
    const play = () => {
      accepting = false; body.querySelector('#hS').textContent = '注意看燈籠亮起順序…';
      seq.push(Math.floor(Math.random() * 4)); const gapMs = Math.max(380, 640 - seq.length * 30);
      seq.forEach((v, k) => timers.push(setTimeout(() => flash(v, gapMs * .7), 700 + k * gapMs)));
      timers.push(setTimeout(() => { accepting = true; pos = 0; body.querySelector('#hS').textContent = '換你了！依序點擊燈籠' }, 700 + seq.length * gapMs));
    };
    const press = i => {
      if (!accepting || api.done) return; flash(i, 220);
      if (i !== seq[pos]) { accepting = false; SFX.bad(); body.querySelector('#hS').textContent = '順序錯了！'; return api.finish(done >= 6 ? 2 : done >= 4 ? 1 : 0) }
      pos++;
      if (pos === seq.length) { accepting = false; done++; body.querySelector('#rS').textContent = done; if (done >= 8) return api.finish(3); timers.push(setTimeout(play, 650)) }
    };
    btns.forEach(b => b.onclick = () => press(+b.dataset.i));
    api.onKey(e => { const n = '1234'.indexOf(e.key); if (n >= 0) press(n) });
    api.setCleanup(() => timers.forEach(clearTimeout));
    play();
  },

  blitz(body, api) {
    const qs = shuffle(BLITZ_QS.slice()).slice(0, 8); let k = 0, right = 0, cur = null;
    body.innerHTML = `<div class="q-status"><span>第 <b id="kB">1</b> / 8 題</span><span>答對 <b id="rB">0</b></span><span>⏱️ 每題 10 秒</span></div><div id="qB"></div>`;
    const next = () => {
      if (k >= qs.length) return api.finish(right >= 7 ? 3 : right === 6 ? 2 : right === 5 ? 1 : 0);
      body.querySelector('#kB').textContent = k + 1; const box = body.querySelector('#qB'); box.innerHTML = '';
      cur = quizBlock(qs[k], ok => { if (ok) right++; body.querySelector('#rB').textContent = right; k++; setTimeout(next, 1500) }, { timer: 10 });
      box.appendChild(cur);
    };
    api.onKey(e => cur && cur.keyHandler(e));
    api.setCleanup(() => cur && cur.stop && cur.stop());
    next();
  },

  hanoi(body, api) {
    const COL = ['#d6457a', '#f08a4b', '#2fa58c', '#4f8fe0'], NAME = ['國文', '英文', '數學', '自然'];
    const pegs = [[3, 2, 1, 0], [], []]; let sel = -1, moves = 0;
    body.innerHTML = `<div class="q-status"><span>步數 <b id="mH">0</b></span><span>最少 15 步</span></div><div class="ghanoi" id="bH"></div>`;
    const board = body.querySelector('#bH');
    const render = () => {
      board.innerHTML = pegs.map((p, i) => `<button data-i="${i}" class="${sel === i ? 'sel' : ''}">${p.map((d, j) => `<i class="${sel === i && j === p.length - 1 ? 'up' : ''}" style="width:${40 + d * 18}%;background:${COL[d]}">${NAME[d]}</i>`).join('')}</button>`).join('');
      board.querySelectorAll('button').forEach(b => b.onclick = () => tap(+b.dataset.i));
      body.querySelector('#mH').textContent = moves;
    };
    const tap = i => {
      if (api.done) return;
      if (sel < 0) { if (pegs[i].length) { sel = i; SFX.click() } }
      else if (sel === i) sel = -1;
      else {
        const d = pegs[sel][pegs[sel].length - 1], top = pegs[i][pegs[i].length - 1];
        if (top === undefined || top > d) { pegs[i].push(pegs[sel].pop()); moves++; sel = -1; SFX.click() } else { SFX.bad(); sel = -1 }
      }
      render();
      if (pegs[2].length === 4) api.finish(moves <= 15 ? 3 : moves <= 22 ? 2 : 1);
    };
    api.onKey(e => { const n = '123'.indexOf(e.key); if (n >= 0) tap(n) });
    render();
  }
};

/* ---------- 3D 挑戰：跑道衝刺 / 太陽能收集 ---------- */
const LANE_TOTAL = 4 * 67 + 2 * Math.PI * 72;
function lanePos(u) {
  // 沿跑道內圈（半徑 72）的膠囊形路線，u ∈ [0,1)，起點在南側直道
  const r = 72, L = 67, straight = 2 * L, arc = Math.PI * r; let d = ((u % 1) + 1) % 1 * LANE_TOTAL;
  let a, b;
  if (d < straight) { a = -L + d; b = r }
  else if ((d -= straight) < arc) { const t = d / r; a = L + Math.sin(t) * r; b = Math.cos(t) * r }
  else if ((d -= arc) < straight) { a = L - d; b = -r }
  else { d -= straight; const t = d / r; a = -L - Math.sin(t) * r; b = -Math.cos(t) * r }
  return trackPoint(a, b);
}
function startChallenge(st) {
  stopNarration();
  challengeGroup.clear();
  const c = { st, t: 0, limit: 45, phase: 'count', count: 3, items: [], idx: 0, target: null, got: 0 };
  if (st.game === 'race') {
    const u0 = (-40 + 67) / LANE_TOTAL;
    const sp = lanePos(u0); player.x = sp[0]; player.z = sp[1];
    for (let k = 1; k <= 10; k++) {
      const u = (u0 + k / 10) % 1, p = lanePos(u), tan = lanePos((u + .004) % 1);
      const last = k === 10;
      const m = new T.Mesh(RING_GEO, new T.MeshStandardMaterial({ color: last ? '#ffd84d' : '#ff5c9a', emissive: last ? '#d18a00' : '#ff2d7a', emissiveIntensity: .6, transparent: true, opacity: .35 }));
      m.position.set(p[0], 7.5, p[1]); m.rotation.y = Math.atan2(tan[0] - p[0], tan[1] - p[1]);
      challengeGroup.add(m); c.items.push({ x: p[0], z: p[1], m });
    }
    player.yaw = Math.atan2(c.items[0].x - player.x, c.items[0].z - player.z);
    c.target = [c.items[0].x, c.items[0].z];
  } else {
    c.need = 12; c.spawned = 0;
    for (let k = 0; k < 3; k++) spawnOrb(c);
    player.x = st.pos[0]; player.z = st.pos[1];
  }
  challenge = c; G.navTarget = null; player.target = null;
  Y.cameraData.theta = player.yaw + Math.PI; Y.cameraData.elev = .58; Y.cameraData.height = 190;
  $('qTimer').hidden = false; renderTimer();
  countdown(3);
}
function spawnOrb(c) {
  let x, z, tries = 0;
  do { x = rnd(262, 470); z = rnd(28, 150); tries++ } while (tries < 80 && (!walkable(x, z) || (x > 315 && x < 441 && z > 30 && z < 100) || Math.hypot(x - player.x, z - player.z) < 30));
  const m = new T.Mesh(ORB_GEO, new T.MeshStandardMaterial({ color: '#ffe066', emissive: '#ffb300', emissiveIntensity: .9, roughness: .3 }));
  m.position.set(x, 5, z); challengeGroup.add(m);
  const glow = new T.Mesh(new T.RingGeometry(3, 4.2, 28), new T.MeshBasicMaterial({ color: '#ffd84d', transparent: true, opacity: .7, side: T.DoubleSide, depthWrite: false }));
  glow.rotation.x = -Math.PI / 2; glow.position.set(x, .5, z); challengeGroup.add(glow);
  c.items.push({ x, z, m, glow, alive: true }); c.spawned++;
}
function countdown(n) {
  const el = $('qCount');
  el.innerHTML = `<div class="q-count">${n || 'GO!'}</div>`; SFX.beep(n ? 440 : 880);
  if (n) setTimeout(() => challenge && countdown(n - 1), 850);
  else { setTimeout(() => { el.innerHTML = '' }, 700); if (challenge) challenge.phase = 'run' }
}
function renderTimer() {
  const c = challenge; if (!c) return;
  const prog = c.st.game === 'race' ? `拱門 <b>${c.idx}</b>/10` : `光球 <b>${c.got}</b>/12`;
  $('qTimer').innerHTML = `<span>${c.st.emoji} ${prog}</span><span>⏱️ <b>${Math.max(0, c.t).toFixed(1)}</b>s / ${c.limit}s</span><button class="q-btn" id="qGiveUp">放棄</button>`;
  $('qGiveUp').onclick = () => endChallenge(false);
}
function updateChallenge(dt) {
  const c = challenge; if (!c || c.phase !== 'run') return;
  c.t += dt;
  if (c.st.game === 'race') {
    c.items.forEach((it, k) => { it.m.material.opacity = k === c.idx ? 1 : k > c.idx ? .3 : 0; it.m.visible = k >= c.idx; it.m.scale.setScalar(k === c.idx ? 1 + .08 * Math.sin(c.t * 8) : 1) });
    const it = c.items[c.idx];
    if (it && Math.hypot(player.x - it.x, player.z - it.z) < 9) {
      c.idx++; SFX.coin(); burst(it.x, 7.5, it.z, '#ff8fb8', 14, 14);
      if (c.idx >= 10) return finishChallenge(c.t <= 22 ? 3 : c.t <= 30 ? 2 : 1);
      c.target = [c.items[c.idx].x, c.items[c.idx].z];
    }
  } else {
    let best = null, bd = 1e9;
    c.items.forEach(it => {
      if (!it.alive) return;
      it.m.rotation.y += dt * 2; it.m.position.y = 5 + Math.sin(c.t * 4 + it.x) * 1.2;
      const d = Math.hypot(player.x - it.x, player.z - it.z);
      if (d < 7) {
        it.alive = false; challengeGroup.remove(it.m); challengeGroup.remove(it.glow); c.got++; SFX.coin(); burst(it.x, 5, it.z, '#ffd84d', 18, 16);
        if (c.got >= c.need) return;
        if (c.spawned < c.need) spawnOrb(c);
      } else if (d < bd) { bd = d; best = it }
    });
    if (c.got >= c.need) return finishChallenge(c.t <= 22 ? 3 : c.t <= 30 ? 2 : 1);
    c.target = best ? [best.x, best.z] : null;
  }
  if (c.t >= c.limit) return finishChallenge(0);
  renderTimer();
}
function finishChallenge(stars) { const st = challenge.st; endChallenge(true); showResult(st, stars) }
function endChallenge(ok, silent) {
  challenge = null; challengeGroup.clear(); $('qTimer').hidden = true; $('qCount').innerHTML = '';
  if (!ok && !silent) { toast('已放棄挑戰，隨時可以再來！') }
}

/* ---------- 結業典禮 ---------- */
function finale() {
  const { stars } = stats();
  const first = !save.finished;
  if (first) { save.finished = true; save.clearAt = Date.now(); save.wallet += 10; persist(); updateHUD() }
  trophy.visible = true; trophy.scale.setScalar(.01); trophy.userData.grow = 0;
  try { Y.setTimeMode('night') } catch (_) { }
  setTimeout(() => Y.triggerFireworksShow(), 500);
  for (let i = 0; i < 6; i++) setTimeout(() => burst(FINALE_POS[0] + rnd(-20, 20), 10, FINALE_POS[1] + rnd(-8, 8), ['#ff8fb8', '#ffd84d', '#7fe3c4', '#8ab8ff'][i % 4], 30, 26), i * 260);
  SFX.win();
  const url = certificate();
  setTimeout(() => speakLine(`恭喜${save.name}同學！你完成了梅岡大冒險全部十個闖關站，共獲得${stars}顆星。這是你的結業證書，祝你在梅岡的每一天都閃閃發光！`), 300);
  openModal(head('🎓', '榕蔭大道司令台', '恭喜結業！'), { wide: true });
  card.insertAdjacentHTML('beforeend', `<div class="q-body" style="text-align:center"><p>🏆 ${esc(save.name)}，你完成了梅岡大冒險全部 10 個闖關站！共獲得 <b>${stars}</b> 顆星。${first ? '<br>🪙 校長加碼獎勵 +10 梅花幣！' : ''}</p>
  <img class="q-cert" src="${url}" alt="結業證書"><div class="q-row center" style="margin-top:12px"><a class="q-btn gold" href="${url}" download="梅岡大冒險結業證書.png" style="text-decoration:none">⬇️ 下載證書</a><button class="q-btn primary" data-close>繼續逛校園</button></div></div>`);
}
function certificate() {
  const c = document.createElement('canvas'); c.width = 1400; c.height = 990; const g = c.getContext('2d');
  const { stars } = stats();
  g.fillStyle = '#fffaf0'; g.fillRect(0, 0, 1400, 990);
  g.strokeStyle = '#c9a24a'; g.lineWidth = 16; g.strokeRect(36, 36, 1328, 918); g.lineWidth = 3; g.strokeRect(64, 64, 1272, 862);
  g.font = '120px serif'; g.textAlign = 'center'; g.globalAlpha = .08; g.fillText('🌸', 700, 560); g.globalAlpha = 1;
  const F = '"Noto Serif TC","Noto Sans TC","Microsoft JhengHei",serif';
  g.fillStyle = '#8a5a12'; g.font = `bold 34px ${F}`; g.fillText('桃園市立楊梅高級中等學校 · 3D 校園闖關', 700, 160);
  g.fillStyle = '#b3204d'; g.font = `bold 92px ${F}`; g.fillText('梅岡大冒險 結業證書', 700, 290);
  g.fillStyle = '#2a2a2a'; g.font = `bold 70px ${F}`; g.fillText(save.name || '梅岡同學', 700, 430);
  g.fillStyle = '#c9a24a'; g.fillRect(470, 452, 460, 4);
  g.fillStyle = '#333'; g.font = `34px ${F}`;
  g.fillText('同學勇闖梅岡十大關卡，展現智慧、記憶與毅力，', 700, 540);
  g.fillText('完成 2048、推盤、輪盤、電路、河內塔與跑道衝刺等全部挑戰，特頒此證。', 700, 595);
  g.font = `bold 40px ${F}`; g.fillStyle = '#b3204d';
  g.fillText(`⭐ ${stars} / 30 星　🏅 10 / 10 徽章　🐾 ${save.pets.length} / ${PET_SPECIES.length} 萌寵　🪙 ${save.coins.length} 枚梅花幣`, 700, 690);
  const d = new Date(save.clearAt || Date.now());
  g.fillStyle = '#555'; g.font = `30px ${F}`; g.fillText(`中華民國 ${d.getFullYear() - 1911} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`, 700, 820);
  g.save(); g.translate(1150, 800); g.rotate(-.12); g.strokeStyle = '#c4302b'; g.lineWidth = 7; g.strokeRect(-80, -80, 160, 160);
  g.fillStyle = '#c4302b'; g.font = `bold 50px ${F}`; g.fillText('梅岡', 0, -12); g.fillText('印記', 0, 50); g.restore();
  return c.toDataURL('image/png');
}

/* ---------- 語音導覽解說（Web Speech API，優先使用 zh-TW-HsiaoChenNeural） ---------- */
const hasTTS = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
let ttsVoice = null;
function pickVoice() {
  if (!hasTTS) return;
  const vs = speechSynthesis.getVoices();
  ttsVoice = vs.find(v => /HsiaoChen/i.test(v.name) || /HsiaoChen/i.test(v.voiceURI))
    || vs.find(v => /zh[-_]TW/i.test(v.lang) && /Natural|Online|Neural/i.test(v.name))
    || vs.find(v => /zh[-_]TW/i.test(v.lang))
    || vs.find(v => /^zh/i.test(v.lang)) || null;
}
if (hasTTS) { pickVoice(); if (speechSynthesis.addEventListener) speechSynthesis.addEventListener('voiceschanged', pickVoice); else speechSynthesis.onvoiceschanged = pickVoice }
const cleanSpeech = t => String(t).replace(/<[^>]+>/g, '').replace(/[★☆]/g, '').replace(/[\u{1F000}-\u{1FAFF}☀-➿⭐️‍]/gu, '').replace(/[／/]/g, '、').replace(/\s+/g, ' ').trim();
const voiceOn = () => save.voiceOn !== false;
function makeUtter(text) {
  const u = new SpeechSynthesisUtterance(text);
  if (ttsVoice) { u.voice = ttsVoice; u.lang = ttsVoice.lang } else u.lang = 'zh-TW';
  u.rate = save.voiceRate || 1.05; u.pitch = 1.05; u.volume = 1;
  return u;
}
// 短句語音（NPC、關卡說明、結果）
function speakLine(text) {
  if (!hasTTS || !voiceOn() || narr.playing) return;
  const t = cleanSpeech(text); if (!t) return;
  speechSynthesis.cancel(); setTimeout(() => speechSynthesis.speak(makeUtter(t)), 40);
}
function hushLine() { if (hasTTS && !narr.playing) speechSynthesis.cancel() }

const narr = { id: 0, sentences: [], idx: 0, playing: false, cam: false, focus: new T.Vector3(), h: 200, timer: 0, onEnd: null, lmId: null, title: '', icon: '🎧' };
const splitSentences = t => (cleanSpeech(t).match(/[^。！？!?；]+[。！？!?；]?/g) || [t]).map(s => s.trim()).filter(Boolean);
function narrate(title, text, opts = {}) {
  stopNarration(true);
  const my = ++narr.id;
  Object.assign(narr, { sentences: splitSentences(text), idx: 0, playing: true, onEnd: opts.onEnd || null, lmId: opts.lmId || null, title, icon: opts.icon || '🎧' });
  if (opts.focus) { narr.cam = true; narr.focus.copy(opts.focus); narr.h = opts.h || 210 }
  $('qSub').hidden = false; renderSub();
  if (hasTTS) speechSynthesis.cancel();
  setTimeout(() => playSentence(my), 80);
}
function playSentence(my) {
  if (my !== narr.id) return;
  if (narr.idx >= narr.sentences.length) return finishNarration(my);
  renderSub();
  const s = narr.sentences[narr.idx];
  let fired = false;
  const next = () => { if (fired || my !== narr.id) return; fired = true; clearTimeout(narr.timer); narr.idx++; playSentence(my) };
  if (hasTTS && voiceOn()) {
    const u = makeUtter(s); u.onend = next; u.onerror = next;
    narr.timer = setTimeout(next, 2500 + s.length * 420); // 保險：語音引擎沒有回呼時仍會前進
    speechSynthesis.speak(u);
  } else narr.timer = setTimeout(next, 1200 + s.length * 190); // 無語音時依字數顯示字幕
}
function finishNarration(my) {
  if (my !== narr.id) return;
  narr.playing = false; narr.cam = false;
  if (narr.lmId) markHeard(narr.lmId);
  const cb = narr.onEnd; narr.onEnd = null;
  setTimeout(() => { if (!narr.playing) $('qSub').hidden = true }, 900);
  syncNarrUI();
  if (cb) cb();
}
function stopNarration(silent) {
  narr.id++; clearTimeout(narr.timer); narr.playing = false; narr.cam = false; narr.onEnd = null;
  if (hasTTS) speechSynthesis.cancel();
  if (!silent) { $('qSub').hidden = true; tour.active = false; focusHalo.visible = false }
  syncNarrUI();
}
function syncNarrUI() {
  const tb = $('voiceTourOpen'); if (tb) { tb.lastElementChild.textContent = tour.active ? '停止導覽' : '語音導覽'; tb.classList.toggle('on', tour.active) }
  const lb = $('detailListen');
  if (lb) { const on = narr.playing && narr.lmId === lb.dataset.lm; lb.textContent = on ? '⏹ 停止語音解說' : '🔊 聆聽語音解說'; lb.classList.toggle('on', on) }
  if (G.active) updateHUD();
}
function renderSub() {
  syncNarrUI();
  $('qSubIcon').textContent = narr.icon; $('qSubTitle').textContent = narr.title;
  $('qSubProg').textContent = tour.active && narr.lmId ? `導覽 ${tour.i + 1}/${TOUR_ORDER.length}` : `${Math.min(narr.idx + 1, narr.sentences.length)}/${narr.sentences.length}`;
  $('qSubText').textContent = narr.sentences[narr.idx] || '';
  $('qSubBar').style.width = (Math.min(narr.idx + 1, narr.sentences.length) / Math.max(1, narr.sentences.length) * 100) + '%';
  $('qSubNext').hidden = !tour.active;
  $('qSubVoice').textContent = voiceOn() ? (ttsVoice ? '🗣️ ' + ttsVoice.name.replace(/^Microsoft\s*/, '').replace(/\s*-.*$/, '').replace(/\s*\(.*\)/, '') : '🗣️ 系統語音') : '🔇 僅字幕';
}

// 16 處地標的 3D 導覽解說牌
const TOUR_ORDER = ['gate', 'yun', 'courtyard', 'yue', 'yu', 'ying', 'banyan', 'field', 'solar', 'around', 'qiming', 'hall', 'menghu', 'coop', 'tech', 'ri'].filter(id => Y.byId[id]);
const lmCenter = {};
function landmarkFocus(id) {
  if (lmCenter[id]) return lmCenter[id];
  const g = Y.groups[id], l = Y.byId[id];
  const c = V(l.pos[0], 10, l.pos[2]); let size = 60;
  if (g && g.children.length) { const b = new T.Box3().setFromObject(g); if (!b.isEmpty()) { b.getCenter(c); const sz = b.getSize(new T.Vector3()); size = Math.hypot(sz.x, sz.z); c.y = Math.min(c.y, 20) } }
  return (lmCenter[id] = { c, h: T.MathUtils.clamp(size * 1.25, 130, 320), r: T.MathUtils.clamp(size * .5, 20, 120) });
}
function signTexture(name, heard) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d');
  g.fillStyle = heard ? '#fff4cf' : '#fbf6e9'; g.fillRect(0, 0, 512, 256);
  g.strokeStyle = heard ? '#d99a12' : '#2f6b4f'; g.lineWidth = 14; g.strokeRect(7, 7, 498, 242);
  g.fillStyle = heard ? '#d99a12' : '#2f6b4f'; g.fillRect(7, 182, 498, 67);
  g.fillStyle = '#1f2a24'; g.textAlign = 'center'; g.textBaseline = 'middle';
  let fs = 74; const F = '"Noto Sans TC","Microsoft JhengHei",sans-serif';
  do { g.font = `900 ${fs}px ${F}`; fs -= 4 } while (g.measureText(name).width > 460 && fs > 30);
  g.fillText(name, 256, 98);
  g.fillStyle = '#fff'; g.font = `800 38px ${F}`; g.fillText(heard ? '✓ 已聆聽解說' : '🔊 語音導覽解說', 256, 217);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}
const rectOf = (x, z, len, dep, ang) => ({ x, z, hl: len / 2, hd: dep / 2, c: Math.cos(ang), s: Math.sin(ang) });
const SIGN_SOLIDS = [
  rectOf(304, 376, 52, 8.8, Math.PI / 2 + tilt), // 中庭二樓連廊
  rectOf(351, 284, 60, 12, .065),               // 司令台與看台
  rectOf(369, 51, 60, 31, .04), rectOf(378, 83, 118, 25, .06) // 光電風雨球場頂棚
];
const SIGN_POST = std('#7a5534'), SIGN_WOOD = std('#a7774b');
const signs = [], signById = {};
function placeSign(l) {
  const avoid = [...STATIONS.map(s => s.pos), ...NPCS.map(n => n.pos), SPAWN, ...signs.map(s => [s.x, s.z])];
  // 解說牌要站在建築外側空地：不考慮穿堂缺口、加大邊距，並避開夢湖水面與中庭連廊
  const solid = (x, z) => [...OBSTACLES, ...SIGN_SOLIDS].some(o => { const dx = x - o.x, dz = z - o.z; return Math.abs(dx * o.c - dz * o.s) < o.hl + 7 && Math.abs(dx * o.s + dz * o.c) < o.hd + 7 });
  const ok = (x, z) => walkable(x, z) && !solid(x, z) && Math.hypot(x - 225, z - 512) > 24 && avoid.every(p => Math.hypot(p[0] - x, p[1] - z) > 17);
  for (let r = 10; r <= 100; r += 3) for (let k = 0; k < 24; k++) {
    const a = k / 24 * TAU + r * .37, x = l.pos[0] + Math.sin(a) * r, z = l.pos[2] + Math.cos(a) * r;
    if (ok(x, z)) return [x, z];
  }
  return [l.pos[0], l.pos[2]];
}
const L_NAMES_SHORT = { qiming: '啟明樓', tech: '工科與生科大樓', hall: '禮堂與活動中心', gate: '校門・椰林大道', banyan: '榕蔭大道與司令台', menghu: '夢湖生態園區', coop: '員生合作社', around: '梅岡周邊生活圈', solar: '光電風雨球場' };
const speakerTex = emojiTexture('🔊'), heardTex = emojiTexture('✅');
function makeSign(id) {
  const l = Y.byId[id], [x, z] = placeSign(l), name = L_NAMES_SHORT[id] || l.name;
  const g = new T.Group(); g.position.set(x, 0, z); gameRoot.add(g);
  mesh(BOX, SIGN_POST, 0, 4.6, 0, .9, 9.2, .9, g);
  mesh(new T.CylinderGeometry(2.6, 3, .8, 16), std('#d8cfb8'), 0, .4, 0, 1, 1, 1, g);
  const faceMat = new T.MeshStandardMaterial({ map: signTexture(name, false), roughness: .8 });
  const board = new T.Mesh(BOX, [SIGN_WOOD, SIGN_WOOD, SIGN_WOOD, SIGN_WOOD, faceMat, faceMat]);
  board.position.y = 10.2; board.scale.set(11, 5.5, .6); board.castShadow = true; g.add(board);
  mesh(BOX, std('#5d3f25'), 0, 13.2, 0, 12, .7, 1.4, g);
  g.rotation.y = Math.atan2(x - l.pos[0], z - l.pos[2]); // 看板背對地標、面向來訪的同學
  const sprite = new T.Sprite(new T.SpriteMaterial({ map: speakerTex, depthWrite: false })); sprite.scale.setScalar(5); sprite.position.y = 17.5; g.add(sprite);
  const ring = new T.Mesh(new T.RingGeometry(4.2, 5.2, 32), new T.MeshBasicMaterial({ color: '#46c2d8', transparent: true, opacity: .7, side: T.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = .9; g.add(ring);
  const hit = new T.Mesh(new T.CylinderGeometry(6, 6, 18, 8), new T.MeshBasicMaterial({ visible: false })); hit.position.y = 9; hit.userData.signId = id; g.add(hit); pickMeshes.push(hit);
  const s = { id, name, x, z, g, faceMat, sprite, ring, isHeard: false };
  signs.push(s); signById[id] = s;
}
TOUR_ORDER.forEach(makeSign);
function refreshSigns() {
  const heard = save.heard || [];
  signs.forEach(s => {
    const h = heard.includes(s.id);
    if (s.isHeard === h) return; s.isHeard = h;
    s.faceMat.map = signTexture(s.name, h); s.faceMat.needsUpdate = true;
    s.sprite.material.map = h ? heardTex : speakerTex; s.sprite.material.needsUpdate = true;
    s.ring.material.color.set(h ? '#f2b632' : '#46c2d8');
  });
}
function markHeard(id) {
  save.heard = save.heard || [];
  if (save.heard.includes(id)) return;
  save.heard.push(id); save.wallet += 1; persist(); refreshSigns(); updateHUD();
  if (!G.active) { Y.showToast(`🎧 已聽完「${signById[id] ? signById[id].name : id}」解說（${save.heard.length}/${TOUR_ORDER.length}）`); return }
  toast(`🎧 解說收聽完成：${esc(signById[id] ? signById[id].name : id)}（${save.heard.length}/${TOUR_ORDER.length}）+1 🪙`);
  if (save.heard.length === TOUR_ORDER.length) setTimeout(() => toast('🏆 16 處地標解說全部聽完，你是梅岡導覽達人！'), 1200);
}
// 解說時圈出目前介紹的建築
const focusHalo = new T.Mesh(new T.RingGeometry(.9, 1, 64), new T.MeshBasicMaterial({ color: '#46c2d8', transparent: true, opacity: .8, side: T.DoubleSide, depthWrite: false }));
focusHalo.rotation.x = -Math.PI / 2; focusHalo.visible = false; gameRoot.add(focusHalo);

function narrationText(id, n) {
  const l = Y.byId[id], parts = [];
  if (n !== undefined) parts.push(`第 ${n + 1} 站，`);
  parts.push(`${l.name}。`);
  if (l.type) parts.push(`這裡是${l.type}，`);
  if (l.location) parts.push(`位在${l.location}。`);
  if (l.floors) parts.push(`建築規模為${l.floors}。`);
  if (l.year) parts.push(`${l.year}。`);
  if (l.desc) parts.push(l.desc);
  if (l.noteTitle && l.noteText) parts.push(`${l.noteTitle}：${l.noteText}`);
  if (Array.isArray(l.tags) && l.tags.length) parts.push(`重點特色有：${l.tags.slice(0, 4).join('、')}。`);
  return parts.join('');
}
function listen(id, opts = {}) {
  const s = signById[id]; if (!s) return;
  if (!G.active) return listenAtlas(id, opts);
  hushLine();
  const f = landmarkFocus(id);
  player.target = null; player.pendingStation = null;
  player.yaw = Math.atan2(f.c.x - player.x, f.c.z - player.z);
  focusHalo.position.set(f.c.x, 1.2, f.c.z); focusHalo.scale.setScalar(f.r); focusHalo.visible = true;
  narrate(s.name, narrationText(id, opts.tour ? tour.i : undefined), { focus: f.c, h: f.h, icon: '🏛️', lmId: id, onEnd: () => { focusHalo.visible = false; if (opts.onEnd) opts.onEnd() } });
}
function listenAtlas(id, opts = {}) {
  hushLine();
  if (Y.selection !== id) Y.select(id);
  narr.orbit = !matchMedia('(prefers-reduced-motion:reduce)').matches;
  narrate(signById[id].name, narrationText(id, opts.tour ? tour.i : undefined), { icon: '🏛️', lmId: id, onEnd: opts.onEnd });
  startAtlasLoop();
}
let atlasLoopOn = false, atlasLast = 0;
function atlasLoop(now) {
  if (G.active || (!narr.playing && !tour.active)) { atlasLoopOn = false; return }
  const dt = Math.min(.05, Math.max(0, (now - atlasLast) / 1000)); atlasLast = now;
  // 使用者自行改選其他地標或回到全景時，結束目前解說
  if (narr.playing && narr.lmId && Y.selection !== narr.lmId) { stopNarration(); atlasLoopOn = false; return }
  if (narr.playing && narr.lmId && narr.orbit) { Y.cameraData.theta += dt * .07; Y.setDirty() }
  requestAnimationFrame(atlasLoop);
}
function startAtlasLoop() { if (!atlasLoopOn) { atlasLoopOn = true; atlasLast = performance.now(); requestAnimationFrame(atlasLoop) } }
Y.canvas.addEventListener('pointerdown', () => { narr.orbit = false });
window.YMHS_NARR = {
  toggle(id) { if (narr.playing && narr.lmId === id && !tour.active) stopNarration(); else { tour.active = false; listen(id) } },
  startTour() { if (tour.active) stopNarration(); else { startTour(0); startAtlasLoop() } syncNarrUI() },
  stop() { stopNarration() },
  sync: () => syncNarrUI()
};
const tour = { active: false, i: 0 };
function startTour(from = 0) {
  if (challenge) return toast('先完成目前的挑戰再開始導覽喔！');
  if (G.active) { closeModal(); G.navTarget = null } else { try { Y.stopTour(); Y.stopAnimalFollow() } catch (_) { } }
  narrate('梅岡語音導覽', `歡迎參加梅岡語音導覽！我會帶你走訪校園 ${TOUR_ORDER.length} 處地標。` + (G.active ? '移動角色就可以隨時結束導覽。' : '按上方的停止導覽，就可以隨時結束。'), { icon: '🎧', onEnd: () => setTimeout(tourStep, 400) });
  tour.active = true; tour.i = from; renderSub();
}
function tourStep() {
  if (!tour.active) return;
  if (tour.i >= TOUR_ORDER.length) {
    tour.active = false;
    narrate('梅岡語音導覽', G.active ? '導覽到這裡全部結束，謝謝你的收聽！歡迎繼續挑戰各個闖關站。' : '導覽到這裡全部結束，謝謝你的收聽！也歡迎點選上方的梅岡大冒險，來挑戰校園闖關遊戲。', { icon: '🎧', onEnd: () => { if (!G.active) Y.resetView() } });
    return;
  }
  const s = signById[TOUR_ORDER[tour.i]];
  if (!G.active) { listenAtlas(s.id, { tour: true, onEnd: () => { if (!tour.active) return; tour.i++; setTimeout(tourStep, 900) } }); return }
  burst(player.x, 4, player.z, '#8ae0ff', 10, 10);
  player.x = s.x; player.z = s.z;
  burst(s.x, 4, s.z, '#8ae0ff', 16, 14);
  listen(s.id, { tour: true, onEnd: () => { if (!tour.active) return; tour.i++; setTimeout(tourStep, 900) } });
}
function skipTour() {
  if (!tour.active) return stopNarration();
  // 開場白時跳過 → 直接到第 1 站
  const i = narr.lmId ? tour.i + 1 : tour.i; stopNarration(true); focusHalo.visible = false; tour.active = true; tour.i = i; tourStep();
}

/* ---------- 每幀更新 ---------- */
const fwdV = new T.Vector3(), rightV = new T.Vector3(), moveV = new T.Vector3(), tmpV = new T.Vector3();
function tick(now, dt) {
  elapsedT += dt;
  const busy = !modal.hidden;
  // 移動
  let mx = 0, mz = 0;
  if (!busy && !(challenge && challenge.phase === 'count')) {
    const back = Y.eye(Y.cameraData.theta, Y.cameraData.elev);
    fwdV.set(-back.x, 0, -back.z).normalize(); rightV.set(0, 1, 0).cross(back).setY(0).normalize();
    const f = (keys.has('f') ? 1 : 0) - (keys.has('b') ? 1 : 0) + joy.y, r = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0) + joy.x;
    moveV.set(0, 0, 0).addScaledVector(fwdV, f).addScaledVector(rightV, r);
    if (moveV.lengthSq() > .01) {
      if (moveV.length() > 1) moveV.normalize(); mx = moveV.x; mz = moveV.z;
      if (tour.active) { stopNarration(); updateHUD(); toast('🎧 已結束語音導覽') } else if (narr.cam) narr.cam = false; // 自行走動時鏡頭回到角色
    }
    else if (player.target) {
      const dx = player.target[0] - player.x, dz = player.target[1] - player.z, d = Math.hypot(dx, dz);
      const arriveR = player.pendingStation ? 12 : player.pendingSign ? 8 : 1.5;
      if (d < arriveR) { player.target = null; if (player.pendingStation) { const st = stationById[player.pendingStation]; player.pendingStation = null; if (!challenge) openStation(st) } else if (player.pendingSign) { const id = player.pendingSign; player.pendingSign = null; if (!challenge) { tour.active = false; listen(id) } } }
      else { mx = dx / d; mz = dz / d }
    }
  }
  const run = keys.has('run') || (challenge && challenge.st.game === 'race' && keys.has('run'));
  const spd = player.speed * (run ? 1.6 : 1) * (Math.hypot(joy.x, joy.y) > .95 ? 1.25 : 1);
  if (mx || mz) {
    const len = Math.hypot(mx, mz), step = spd * dt;
    const nx = player.x + mx * step, nz = player.z + mz * step;
    const ox = player.x, oz = player.z;
    if (walkable(nx, nz)) { player.x = nx; player.z = nz }
    else if (walkable(nx, player.z)) player.x = nx;
    else if (walkable(player.x, nz)) player.z = nz;
    const prog = Math.hypot(player.x - ox, player.z - oz);
    if (player.target) { player.stuck = prog < step * .2 ? player.stuck + dt : 0; if (player.stuck > .5) { player.target = null; player.pendingStation = null; player.stuck = 0; toast('🚧 前方有建築擋住，換條路試試！') } }
    const want = Math.atan2(mx, mz); let dy = want - player.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); player.yaw += dy * Math.min(1, dt * 12);
    player.walkT += dt * (run ? 13 : 9) * Math.min(1, len); player.moving = Math.min(1, player.moving + dt * 6);
  } else player.moving = Math.max(0, player.moving - dt * 6);
  // 角色動畫
  if (avatar) {
    playerGroup.position.set(player.x, 0, player.z); avatar.g.rotation.y = player.yaw;
    const sw = Math.sin(player.walkT) * player.moving;
    avatar.legs[0].rotation.x = sw * .6; avatar.legs[1].rotation.x = -sw * .6;
    avatar.arms[0].rotation.x = -sw * .7; avatar.arms[1].rotation.x = sw * .7;
    avatar.g.position.y = Math.abs(Math.sin(player.walkT)) * .5 * player.moving + (1 - player.moving) * Math.sin(elapsedT * 2) * .08;
    playerRing.material.opacity = .55 + .3 * Math.sin(elapsedT * 4);
    auraGroup.rotation.y += dt * 1.6; auraGroup.children.forEach((p, i) => { p.position.y = 2 + Math.sin(elapsedT * 3 + i) * .8; p.rotation.y += dt * 2 });
  }
  // 闖關站、梅花幣、NPC 動畫
  STATIONS.forEach((s, i) => { const p = stationProps[s.id]; p.flower.rotation.y = elapsedT * 1.2 + i; p.flower.position.y = 11 + Math.sin(elapsedT * 2 + i) * .8; p.ring.scale.setScalar(1 + .06 * Math.sin(elapsedT * 3 + i)); p.sprite.position.y = 19.5 + Math.sin(elapsedT * 2 + i) * .8 });
  coins.forEach(c => { if (c.taken) return; c.g.rotation.y = elapsedT * 2.4 + c.id; c.g.position.y = 5 + Math.sin(elapsedT * 3 + c.id) * .6;
    if (Math.abs(c.x - player.x) < 6 && Math.abs(c.z - player.z) < 6) { c.taken = true; c.g.visible = false; save.coins.push(c.id); save.wallet++; persist(); SFX.coin(); burst(c.x, 5, c.z, '#ffd84d', 12, 12); updateHUD(); toast(`🪙 撿到梅花幣！（${save.coins.length}/${coins.length}）`) } });
  npcObjs.forEach((n, i) => {
    n.bubble.position.y = 14.5 + Math.sin(elapsedT * 2.5 + i) * .5;
    const want = Math.atan2(player.x - n.pos[0], player.z - n.pos[1]), near = Math.hypot(player.x - n.pos[0], player.z - n.pos[1]) < 40;
    if (near) { let d = want - n.a.g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); n.a.g.rotation.y += d * Math.min(1, dt * 5) }
    n.a.arms[1].rotation.z = near ? -.6 - .5 * Math.abs(Math.sin(elapsedT * 5)) : 0;
  });
  if (trophy.visible) { const u = trophy.userData; u.grow = Math.min(1, u.grow + dt * .8); trophy.scale.setScalar(.01 + u.grow * 1.4); trophy.rotation.y += dt * .8 }
  updateBursts(dt);
  // 萌寵圖鑑
  if (Math.floor(elapsedT * 4) !== Math.floor((elapsedT - dt) * 4)) {
    for (const a of Y.animalActors) {
      const sp = a.info.species; if (save.pets.includes(sp) || !a.g.parent || !a.g.parent.visible) continue;
      a.g.getWorldPosition(tmpV); if (!Y.inside(tmpV.x, tmpV.z)) continue;
      if (Math.hypot(tmpV.x - player.x, tmpV.z - player.z) < 16) { save.pets.push(sp); save.wallet += 2; persist(); updateHUD(); SFX.ok(); toast(`${a.info.emoji} 萌寵圖鑑登錄：${esc(a.info.name)}（${esc(sp)}）+2 🪙`); burst(tmpV.x, 6, tmpV.z, '#8ae0ff', 14, 12) }
    }
  }
  updateChallenge(dt);
  // 互動提示
  let near = null;
  if (!challenge && !busy) { let bd = 1e9; for (const it of INTERACT) { if (it.type === 'sign' && narr.playing && narr.lmId === it.sg.id) continue; const d = Math.hypot(it.x - player.x, it.z - player.z); if (d < it.r && d < bd) { bd = d; near = it } } }
  if (near !== nearItem) {
    nearItem = near; const pr = $('qPrompt');
    if (near) {
      const label = near.type === 'sign' ? `🎧 聆聽「${near.sg.name}」語音解說` : near.type === 'station' ? `${near.s.emoji} ${near.s.title}` : near.n.shop ? '🛒 合作社商店' : near.n.finale ? '🎓 找校長' : '💬 和' + near.n.name + '聊天';
      pr.innerHTML = `<span><kbd>E</kbd> ${esc(label)}</span><button class="q-btn primary" id="qAct">${near.type === 'station' ? '進入挑戰' : near.type === 'sign' ? '🔊 聆聽' : '互動'}</button>`;
      pr.hidden = false; $('qAct').onclick = interact;
    } else pr.hidden = true;
  }
  // 導航箭頭
  let tgt = challenge ? challenge.target : G.navTarget;
  if (!challenge && G.navTarget && Math.hypot(G.navTarget[0] - player.x, G.navTarget[1] - player.z) < 16) { G.navTarget = null; tgt = null }
  if (!tgt && !challenge) {
    let bd = 1e9; for (const s of STATIONS) if (!(save.best[s.id] > 0)) { const d = Math.hypot(s.pos[0] - player.x, s.pos[1] - player.z); if (d < bd && d > 18) { bd = d; tgt = s.pos } }
    if (!tgt && stats().badges === STATIONS.length && !save.finished) tgt = FINALE_POS;
  }
  guideArrow.visible = !!tgt && !busy;
  if (tgt) { const a = Math.atan2(tgt[0] - player.x, tgt[1] - player.z); guideArrow.position.set(player.x + Math.sin(a) * 9, 1.2 + Math.sin(elapsedT * 5) * .3, player.z + Math.cos(a) * 9); guideArrow.rotation.y = a }
  // 鏡頭跟隨
  Y.cancelFlight();
  if (narr.cam && !busy) {
    // 解說時鏡頭緩慢環繞介紹中的建築
    Y.cameraData.center.lerp(narr.focus, 1 - Math.exp(-dt * 2.2));
    Y.cameraData.height += (narr.h - Y.cameraData.height) * (1 - Math.exp(-dt * 1.6));
    Y.cameraData.elev += (.6 - Y.cameraData.elev) * (1 - Math.exp(-dt * 1.2));
    Y.cameraData.theta += dt * .12;
  } else {
    Y.cameraData.center.lerp(tmpV.set(player.x, 6, player.z), 1 - Math.exp(-dt * 6));
    if (G.camRestore) { Y.cameraData.height += (G.camRestore - Y.cameraData.height) * (1 - Math.exp(-dt * 2)); if (Math.abs(G.camRestore - Y.cameraData.height) < 2) G.camRestore = 0 }
  }
  if (narr.cam) G.camRestore = 210;
  if (focusHalo.visible) focusHalo.material.opacity = .5 + .35 * Math.sin(elapsedT * 4);
  signs.forEach((sg, i) => { sg.sprite.position.y = 17.5 + Math.sin(elapsedT * 2.4 + i) * .6; sg.ring.scale.setScalar(1 + .08 * Math.sin(elapsedT * 3 + i)) });
  placeLabels();
  if (now - lastMini > 66) { lastMini = now; drawMini(now) }
}

refreshCoins(); refreshStationLook(); refreshLabels(); refreshSigns();
signs.forEach(sg => INTERACT.push({ type: 'sign', sg, x: sg.x, z: sg.z, r: 13 }));
if (location.hash === '#game') setTimeout(enterGame, 400);

// 開發除錯：檢查放置點是否可行走
G.debug = { get challenge() { return challenge }, narr, tour, signs, listen, startTour, get voice() { return ttsVoice && ttsVoice.name }, player, open: id => openStation(stationById[id]), play: id => startGame(stationById[id]), finale, talk: i => talk(npcObjs[i]), shop: openShop };
G.debugCheck = () => ({
  coins: COIN_SPOTS.map((p, i) => [i, walkable(p[0], p[1])]).filter(x => !x[1]),
  stations: STATIONS.map(s => [s.id, walkable(s.pos[0], s.pos[1])]).filter(x => !x[1]),
  npcs: NPCS.map(n => [n.id, walkable(n.pos[0], n.pos[1])]).filter(x => !x[1]),
  spawn: walkable(...SPAWN)
});
})();
