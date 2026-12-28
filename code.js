import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { I18N } from './src/i18n/translations.js';
import { loadSketchfabCatalog } from './src/rendering/sketchfabLoader.js';

// ============================================================
// 1. KOORDINAT NYATA 1:1 (Origin: Alun-Alun Tugu Malang)
// ============================================================
const ORIGIN = { lat: -7.977151, lon: 112.634001, elev: 444 };
const METERS_PER_DEG_LAT = 110574;
const METERS_PER_DEG_LON = 111320 * Math.cos(THREE.MathUtils.degToRad(ORIGIN.lat));
const CHUNK_SIZE = 300;
const CITY_BORDER_RADIUS = 1350;

function latLonToXZ(lat, lon) {
  return {
    x: (lon - ORIGIN.lon) * METERS_PER_DEG_LON,
    z: -(lat - ORIGIN.lat) * METERS_PER_DEG_LAT,
  };
}
function xzToLatLon(x, z) {
  return {
    lat: ORIGIN.lat - z / METERS_PER_DEG_LAT,
    lon: ORIGIN.lon + x / METERS_PER_DEG_LON,
  };
}

const SPAWN_POINTS = [
  { id: 'tugu',       name: 'Alun-Alun Tugu & Balai Kota Malang', desc: 'Monumen Tugu, kolam teratai & Balai Kota', lat: -7.977151, lon: 112.634001, elev: 444, yaw: 0.45 },
  { id: 'kayutangan', name: 'Kayutangan Heritage & Alun-Alun Merdeka', desc: 'Lampu antik, fasad kolonial & PKL', lat: -7.98262,  lon: 112.63081,  elev: 443, yaw: 0 },
  { id: 'ijen',       name: 'Ijen Boulevard', desc: 'Palem rindang & jalur santai', lat: -7.97730,  lon: 112.62358,  elev: 467, yaw: Math.PI * 0.5 },
  { id: 'ub',         name: 'Universitas Brawijaya', desc: 'Lapangan Rektorat & kafe kampus', lat: -7.95254,  lon: 112.61392,  elev: 472, yaw: Math.PI },
  { id: 'stasiun',    name: 'Stasiun Kota Baru Malang', desc: 'Fasad timur & Jl. Trunojoyo', lat: -7.97778,  lon: 112.63740,  elev: 444, yaw: -Math.PI * 0.5 },
];

const LANDMARK_STORIES = {
  tugu:       { title: 'Alun-Alun Tugu & Balai Kota', story: 'Ikon bersejarah Kota Malang yang dikelilingi kolam teratai dan gedung Balai Kota bergaya kolonial.' },
  kayutangan: { title: 'Kayutangan Heritage', story: 'Koridor pertokoan klasik era 1920-an dengan lampu jalan antik dan suasana malam hangat khas Malang.' },
  ijen:       { title: 'Ijen Boulevard', story: 'Jalan kembar teduh berjajar pohon palem raja dan rumah tinggal bergaya Indisch.' },
  ub:         { title: 'Universitas Brawijaya', story: 'Pusat kehidupan mahasiswa Kota Malang dengan taman rektorat dan kafe santai di sekitar Jl. Veteran.' },
  stasiun:    { title: 'Stasiun Kota Baru Malang', story: 'Pintu gerbang kereta api yang menghubungkan bangunan barat Art Deco dan fasad timur modern.' },
};

const MOUNTAINS = [
  { name: 'Arjuno-Welirang', lat: -7.76532, lon: 112.59013, elev: 3339, radius: 1350, color: 0x3b4d63 },
  { name: 'Welirang',        lat: -7.75389, lon: 112.58167, elev: 3156, radius: 1100, color: 0x41566f },
  { name: 'Semeru',          lat: -8.10767, lon: 112.92196, elev: 3676, radius: 1650, color: 0x34465a },
  { name: 'Kawi',            lat: -7.92000, lon: 112.45000, elev: 2551, radius: 1200, color: 0x42586c },
  { name: 'Panderman',       lat: -7.90450, lon: 112.49648, elev: 2046, radius: 900,  color: 0x4c6578 },
];

const OSM_STREET_NAMES = [
  { name: 'Jl. Tugu', x: 0, z: 32 },
  { name: 'Jl. Jend. Basuki Rahmat (Kayutangan)', x: -340, z: 540 },
  { name: 'Jl. Besar Ijen', x: -1150, z: 16 },
  { name: 'Jl. Veteran (Kampus UB)', x: -2210, z: -2680 },
  { name: 'Jl. Trunojoyo (Stasiun Kota Baru)', x: 374, z: 68 },
  { name: 'Jl. Merdeka Selatan', x: -350, z: 650 },
];

function getTerrainHeight(x, z) {
  const slope = Math.max(0, (-x * 0.003) + (-z * 0.004));
  const wave = Math.sin(x * 0.0025) * 0.25 + Math.cos(z * 0.0028) * 0.25;
  return THREE.MathUtils.clamp(slope + wave * 0.25, -1.2, 16);
}

// ============================================================
// 2. STATE GLOBAL & PENYIMPANAN PROGRES
// ============================================================
const SAVE_KEY = 'kera_ngalam_save_v1';
const state = {
  started: false,
  paused: false,
  mapOpen: false,
  currentSpawn: SPAWN_POINTS[0],
  mode: 'walk',
  cameraMode: 'tpp',
  audioEnabled: true,
  yaw: 0, pitch: 0.14, camYaw: 0,
  pos: new THREE.Vector3(0, 0, 18),
  vel: new THREE.Vector3(),
  onGround: true,
  speed: 0,
  bobPhase: 0,
  shake: 0,
  timeMinutes: 600,
  timeSpeed: 1,
  weather: 'clear',
  inInterior: false,
  activeBuilding: null,
  savedExteriorPos: new THREE.Vector3(),
  nearestDoor: null,
  nearestVehicle: null,
  charColor: '#2563eb',
  vehColor: '#0ea5e9',
  outfit: 'casual',
  graphics: {
    preset: 'high',
    photo: true, normal: true, roughness: true, ao: true,
    shadow: true, translucency: true, bloom: true, colorgrade: true,
    ssr: true, particles: true, motionblur: true,
    fps: true, pixelRatio: Math.min(window.devicePixelRatio || 1, 1.5), drawDist: 450,
  },
};

const progress = {
  stamps: [],
  parcel: { active: false, from: 'kayutangan', to: 'stasiun', delivered: 0 },
  lang: 'id',
  showMinimap: true,
  showBeacon: true,
  showTip: true,
  musicEnabled: true,
  volSfx: 0.7,
  volAmb: 0.5,
  volMusic: 0.35,
  photoMode: false,
  touchEnabled: 'ontouchstart' in window || navigator.maxTouchPoints > 0,
};

function saveProgress() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      pos: { x: state.pos.x, z: state.pos.z },
      spawnId: state.currentSpawn.id,
      charColor: state.charColor,
      vehColor: state.vehColor,
      progress,
      graphics: state.graphics,
    }));
  } catch (_) {}
}

function loadProgress() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (data.progress) Object.assign(progress, data.progress);
    if (data.graphics) Object.assign(state.graphics, data.graphics);
    if (data.charColor) state.charColor = data.charColor;
    if (data.vehColor) state.vehColor = data.vehColor;
    const found = SPAWN_POINTS.find((s) => s.id === data.spawnId);
    if (found) state.currentSpawn = found;
  } catch (_) {}
}

// ============================================================
// 3. RENDERER WebGL2 / WebGL1 & SCENE
// ============================================================
const wrap = document.getElementById('canvas-wrap');
const compatBanner = document.getElementById('compat-banner');
let webglVersion = 2;
let renderer;

try {
  const probe = document.createElement('canvas');
  if (!probe.getContext('webgl2')) {
    webglVersion = 1;
    compatBanner.textContent = 'Mode kompatibilitas WebGL1 aktif.';
    compatBanner.classList.remove('hidden');
  }
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
} catch (_) {
  webglVersion = 1;
  renderer = new THREE.WebGLRenderer({ antialias: false });
}

renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
wrap.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9bc7ee);
scene.fog = new THREE.FogExp2(0xbfd8ee, 0.00058);

const exteriorGroup = new THREE.Group();
const interiorGroup = new THREE.Group();
interiorGroup.visible = false;
scene.add(exteriorGroup, interiorGroup);

const camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.15, 4200);
scene.add(camera);

const hemiLight = new THREE.HemisphereLight(0xdff0ff, 0x5c6854, 0.9);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
sunLight.position.set(160, 260, 120);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
const sDim = 180;
sunLight.shadow.camera.left = -sDim; sunLight.shadow.camera.right = sDim;
sunLight.shadow.camera.top = sDim; sunLight.shadow.camera.bottom = -sDim;
sunLight.shadow.camera.near = 20; sunLight.shadow.camera.far = 750;
sunLight.shadow.bias = -0.0004;
scene.add(sunLight);

const interiorLight = new THREE.PointLight(0xffdfb0, 1.8, 22);
interiorLight.position.set(0, 3.2, 0);
interiorGroup.add(interiorLight);

let composer = null;
let bloomPass = null;
try {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.22, 0.45, 0.88);
  composer.addPass(bloomPass);
} catch (_) { composer = null; }

// ============================================================
// 4. TEKSTUR PROSEDURAL, PAPAN NAMA JALAN & MATERIAL
// ============================================================
function createTextureSet(kind) {
  const size = 256;
  const dc = document.createElement('canvas'), nc = document.createElement('canvas');
  const rc = document.createElement('canvas'), ac = document.createElement('canvas');
  [dc, nc, rc, ac].forEach((c) => { c.width = c.height = size; });
  const d = dc.getContext('2d'), n = nc.getContext('2d'), r = rc.getContext('2d'), a = ac.getContext('2d');
  n.fillStyle = '#8080ff'; n.fillRect(0, 0, size, size);
  a.fillStyle = '#efefef'; a.fillRect(0, 0, size, size);

  if (kind === 'asphalt') {
    d.fillStyle = '#3c4046'; d.fillRect(0, 0, size, size);
    r.fillStyle = '#c8c8c8'; r.fillRect(0, 0, size, size);
    for (let i = 0; i < 3200; i++) {
      const x = (i * 73) % size, y = (i * 137) % size, v = 50 + (i % 34);
      d.fillStyle = `rgb(${v},${v + 2},${v + 5})`; d.fillRect(x, y, 2, 2);
    }
    d.fillStyle = 'rgba(240,240,220,0.45)'; d.fillRect(size * 0.48, 0, 6, size);
  } else if (kind === 'heritage') {
    d.fillStyle = '#f2ebdc'; d.fillRect(0, 0, size, size);
    r.fillStyle = '#b4b4b4'; r.fillRect(0, 0, size, size);
    for (let y = 20; y < size - 16; y += 56) {
      for (let x = 18; x < size - 16; x += 50) {
        d.fillStyle = '#355068'; d.fillRect(x, y, 28, 34);
        d.strokeStyle = '#fff9ee'; d.lineWidth = 2; d.strokeRect(x, y, 28, 34);
        r.fillStyle = '#202020'; r.fillRect(x, y, 28, 34);
        a.fillStyle = '#9b9b9b'; a.fillRect(x - 2, y - 2, 32, 38);
      }
    }
  } else if (kind === 'terracotta') {
    d.fillStyle = '#b4533a'; d.fillRect(0, 0, size, size);
    r.fillStyle = '#c6c6c6'; r.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 20) {
      d.strokeStyle = '#8b3722'; d.beginPath(); d.moveTo(0, y); d.lineTo(size, y); d.stroke();
      for (let x = 0; x < size; x += 28) {
        d.strokeRect(x + ((y / 20) % 2) * 14, y, 28, 20);
      }
    }
  } else {
    d.fillStyle = '#4e7a48'; d.fillRect(0, 0, size, size);
    r.fillStyle = '#dadada'; r.fillRect(0, 0, size, size);
    for (let i = 0; i < 2400; i++) {
      d.fillStyle = (i % 3 === 0) ? '#5a8a52' : '#40683c';
      d.fillRect((i * 97) % size, (i * 53) % size, 2, 3);
    }
  }
  const wrapT = (c, col) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (col) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: wrapT(dc, true), normalMap: wrapT(nc, false), roughnessMap: wrapT(rc, false), aoMap: wrapT(ac, false) };
}

function createSignMesh(text, bg = '#0f5132', fg = '#f8fafc', w = 4.2, h = 1.1) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 140;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 8; ctx.strokeRect(8, 8, c.width - 16, c.height - 16);
  ctx.fillStyle = fg; ctx.font = 'bold 34px Inter, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text.slice(0, 32), c.width / 2, c.height / 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
  );
}

const texAsphalt = createTextureSet('asphalt');
const texHeritage = createTextureSet('heritage');
const texRoof = createTextureSet('terracotta');
const texGrass = createTextureSet('grass');

const matRoad = new THREE.MeshPhysicalMaterial({
  map: texAsphalt.map, normalMap: texAsphalt.normalMap,
  roughnessMap: texAsphalt.roughnessMap, aoMap: texAsphalt.aoMap,
  roughness: 0.88, clearcoat: 0.0, clearcoatRoughness: 0.12,
});
const matFacade = new THREE.MeshStandardMaterial({
  map: texHeritage.map, normalMap: texHeritage.normalMap,
  roughnessMap: texHeritage.roughnessMap, aoMap: texHeritage.aoMap, roughness: 0.72,
});
const matRoof = new THREE.MeshStandardMaterial({ map: texRoof.map, normalMap: texRoof.normalMap, roughness: 0.85 });
const matGrass = new THREE.MeshStandardMaterial({ map: texGrass.map, roughness: 0.92 });
const matGlass = new THREE.MeshPhysicalMaterial({
  color: 0x99d6f5, transparent: true, opacity: 0.52,
  roughness: 0.08, metalness: 0.15, clearcoat: 0.85,
});
const matLeaf = new THREE.MeshStandardMaterial({ color: 0x3b7d3e, transparent: true, opacity: 0.93, side: THREE.DoubleSide });
const managedMaterials = [
  { mat: matRoad, set: texAsphalt, color: 0x454b52 },
  { mat: matFacade, set: texHeritage, color: 0xd8cfc2 },
  { mat: matGrass, set: texGrass, color: 0x4f7d49 },
];
const streetLampBulbs = [];

// ============================================================
// 5. LANDMARK, GUNUNG, RAMBU BATAS & CHUNKS
// ============================================================
function createHeritageLamp(x, z) {
  const y = getTerrainHeight(x, z);
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.16, 5.4, 8), new THREE.MeshStandardMaterial({ color: 0x1b2028, metalness: 0.7, roughness: 0.4 }));
  pole.position.y = 2.7;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 0.08), new THREE.MeshStandardMaterial({ color: 0x1b2028, metalness: 0.7 }));
  arm.position.y = 5.2;
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffe4a8, emissive: 0xffb84d, emissiveIntensity: 0.15 });
  const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), bulbMat); b1.position.set(-0.62, 5.05, 0);
  const b2 = b1.clone(); b2.position.x = 0.62;
  g.add(pole, arm, b1, b2);
  g.position.set(x, y, z);
  exteriorGroup.add(g);
  streetLampBulbs.push(bulbMat);
}

function createWarungBakso(x, z) {
  const y = getTerrainHeight(x, z);
  const g = new THREE.Group();
  const cart = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.35, 0.85), new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.5 }));
  cart.position.y = 0.85;
  const glass = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.55, 0.72), matGlass);
  glass.position.y = 1.65;
  const tarp = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.12, 2.2), new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.85 }));
  tarp.position.y = 2.45;
  const sign = createSignMesh('BAKSO MALANG', '#075985', '#fef08a', 2.4, 0.55);
  sign.position.set(0, 2.85, 0);
  g.add(cart, glass, tarp, sign);
  g.position.set(x, y, z);
  exteriorGroup.add(g);
}

function buildMountains() {
  MOUNTAINS.forEach((m) => {
    const real = latLonToXZ(m.lat, m.lon);
    const dir = new THREE.Vector2(real.x, real.z).normalize();
    const height = (m.elev - ORIGIN.elev) * 0.24;
    const peak = new THREE.Mesh(
      new THREE.ConeGeometry(m.radius, height, 10),
      new THREE.MeshStandardMaterial({ color: m.color, roughness: 0.98, fog: true })
    );
    peak.position.set(dir.x * 2350, height * 0.48 - 20, dir.y * 2350);
    exteriorGroup.add(peak);
  });
}

function buildBorderSigns() {
  const borders = [
    { label: 'BATAS KOTA MALANG ↔ KOTA BATU', x: -CITY_BORDER_RADIUS + 40, z: -300 },
    { label: 'BATAS KOTA MALANG ↔ KAB. MALANG', x: 0, z: CITY_BORDER_RADIUS - 40 },
    { label: 'BATAS KOTA MALANG ↔ KAB. MALANG', x: CITY_BORDER_RADIUS - 40, z: 0 },
  ];
  borders.forEach((b) => {
    const y = getTerrainHeight(b.x, b.z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 4.2, 6), new THREE.MeshStandardMaterial({ color: 0x334155 }));
    pole.position.set(b.x, y + 2.1, b.z);
    const sign = createSignMesh(b.label, '#991b1b', '#ffffff', 6.4, 1.4);
    sign.position.set(b.x, y + 4.4, b.z);
    exteriorGroup.add(pole, sign);
  });
}

function buildLandmarks() {
  const tuguY = getTerrainHeight(0, 0);
  const pond = new THREE.Mesh(new THREE.CylinderGeometry(24, 24, 0.4, 32), matGlass);
  pond.position.set(0, tuguY + 0.15, 0);
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.8, 17, 8), new THREE.MeshStandardMaterial({ color: 0xf4f0e6, roughness: 0.6 }));
  pillar.position.set(0, tuguY + 8.5, 0); pillar.castShadow = true;
  const balai = new THREE.Mesh(new THREE.BoxGeometry(58, 12, 18), matFacade);
  balai.position.set(0, tuguY + 6, -48); balai.castShadow = true;
  exteriorGroup.add(pond, pillar, balai);

  OSM_STREET_NAMES.forEach((s) => {
    const y = getTerrainHeight(s.x, s.z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.6, 6), new THREE.MeshStandardMaterial({ color: 0x1e293b }));
    pole.position.set(s.x + 8, y + 1.8, s.z);
    const sign = createSignMesh(s.name, '#14532d', '#f8fafc', 4.6, 0.9);
    sign.position.set(s.x + 8, y + 3.6, s.z);
    exteriorGroup.add(pole, sign);
  });

  for (let i = -2; i <= 2; i++) {
    createHeritageLamp(i * 22, 28);
    createHeritageLamp(-340 + i * 20, 540);
  }
  createWarungBakso(26, 22);
  createWarungBakso(-320, 560);
  createWarungBakso(395, 58);

  const ij = latLonToXZ(-7.97730, 112.62358);
  const ijY = getTerrainHeight(ij.x, ij.z);
  for (let i = -88; i <= 88; i += 22) {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 9, 6), new THREE.MeshStandardMaterial({ color: 0x6f5b43 }));
    trunk.position.set(ij.x + i, ijY + 4.5, ij.z);
    const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(3.1, 0), matLeaf);
    crown.position.set(ij.x + i, ijY + 9.2, ij.z);
    exteriorGroup.add(trunk, crown);
  }
}

const chunks = new Map();
const colliders = [];
const BUILDING_TYPES = ['rumah', 'ruko', 'kafe', 'warung', 'kantor', 'kampus', 'gedung_umum'];
function hash2D(a, b) {
  const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function createChunk(cx, cz) {
  const group = new THREE.Group();
  const baseX = cx * CHUNK_SIZE, baseZ = cz * CHUNK_SIZE;
  const centerY = getTerrainHeight(baseX, baseZ);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE), matGrass);
  ground.rotation.x = -Math.PI / 2; ground.position.set(baseX, centerY, baseZ); ground.receiveShadow = true;
  const roadNS = new THREE.Mesh(new THREE.PlaneGeometry(12, CHUNK_SIZE), matRoad);
  roadNS.rotation.x = -Math.PI / 2; roadNS.position.set(baseX, centerY + 0.06, baseZ);
  const roadEW = new THREE.Mesh(new THREE.PlaneGeometry(CHUNK_SIZE, 12), matRoad);
  roadEW.rotation.x = -Math.PI / 2; roadEW.position.set(baseX, centerY + 0.07, baseZ);
  group.add(ground, roadNS, roadEW);

  const chunkColliders = [];
  for (let i = 0; i < 6; i++) {
    const r = hash2D(cx + i * 3.1, cz - i * 1.7);
    const wx = baseX + (i % 2 === 0 ? 1 : -1) * (38 + r * 78);
    const wz = baseZ + (i < 3 ? 1 : -1) * (38 + hash2D(cz + i, cx) * 78);
    if (Math.hypot(wx, wz) < 64) continue;

    const w = 13 + r * 14, h = 6 + hash2D(wx, wz) * 11, d = 13 + hash2D(wz, wx) * 14;
    const y = getTerrainHeight(wx, wz);
    const type = BUILDING_TYPES[Math.floor(hash2D(wx * 0.1, wz * 0.1) * BUILDING_TYPES.length)];

    const lod = new THREE.LOD();
    const hi = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), matFacade);
    hi.castShadow = true; hi.receiveShadow = true;
    const lo = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: 0xbeb5a6 }));
    lod.addLevel(hi, 0); lod.addLevel(lo, 220);
    lod.position.set(wx, y + h * 0.5, wz);
    group.add(lod);

    if (type === 'rumah' || type === 'warung' || type === 'ruko') {
      const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.72, 3.6, 4), matRoof);
      roof.position.set(wx, y + h + 1.8, wz); roof.rotation.y = Math.PI / 4;
      group.add(roof);
    }

    const door = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.5, 0.25), new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.7 }));
    door.position.set(wx, y + 1.25, wz + d * 0.5 + 0.08);
    group.add(door);

    const col = { x: wx, z: wz, halfW: w * 0.5, halfD: d * 0.5, doorX: wx, doorZ: wz + d * 0.5 + 1.2, type, label: `${type.toUpperCase()} Malang` };
    chunkColliders.push(col);
    colliders.push(col);
  }
  exteriorGroup.add(group);
  return { cx, cz, group, chunkColliders };
}

function updateChunks() {
  const pcx = Math.round(state.pos.x / CHUNK_SIZE);
  const pcz = Math.round(state.pos.z / CHUNK_SIZE);
  const radius = Math.max(1, Math.ceil(state.graphics.drawDist / CHUNK_SIZE));
  for (let dx = -radius; dx <= radius; dx++) {
    for (let dz = -radius; dz <= radius; dz++) {
      const key = `${pcx + dx},${pcz + dz}`;
      if (!chunks.has(key)) chunks.set(key, createChunk(pcx + dx, pcz + dz));
    }
  }
  for (const [key, ch] of chunks.entries()) {
    if (Math.abs(ch.cx - pcx) > radius + 1 || Math.abs(ch.cz - pcz) > radius + 1) {
      exteriorGroup.remove(ch.group);
      ch.chunkColliders.forEach((c) => {
        const idx = colliders.indexOf(c);
        if (idx >= 0) colliders.splice(idx, 1);
      });
      chunks.delete(key);
    }
  }
  document.getElementById('hud-chunk').textContent = `Chunk: ${chunks.size} aktif`;
}

// ============================================================
// 6. INTERIOR PROSEDURAL MULUS
// ============================================================
function enterInterior(building) {
  state.inInterior = true;
  state.activeBuilding = building;
  state.savedExteriorPos.copy(state.pos);
  while (interiorGroup.children.length > 1) interiorGroup.remove(interiorGroup.children[1]);

  const w = 12, d = 10, h = 4.2;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ color: building.type === 'kafe' ? 0x6d4c3d : 0xd6d3d1, roughness: 0.65 }));
  floor.rotation.x = -Math.PI / 2;
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ color: 0xf8fafc, side: THREE.BackSide }));
  ceil.rotation.x = -Math.PI / 2; ceil.position.y = h;
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xf5efe2, roughness: 0.85, side: THREE.DoubleSide });
  const backW = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallMat); backW.position.set(0, h / 2, -d / 2);
  const frontW = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallMat); frontW.position.set(0, h / 2, d / 2);
  const leftW = new THREE.Mesh(new THREE.PlaneGeometry(d, h), wallMat); leftW.rotation.y = Math.PI / 2; leftW.position.set(-w / 2, h / 2, 0);
  const rightW = new THREE.Mesh(new THREE.PlaneGeometry(d, h), wallMat); rightW.rotation.y = Math.PI / 2; rightW.position.set(w / 2, h / 2, 0);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.5), matGlass); win.position.set(0, 2.2, -d / 2 + 0.05);
  const exitDoor = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.5, 0.2), new THREE.MeshStandardMaterial({ color: 0x15803d })); exitDoor.position.set(0, 1.25, d / 2 - 0.1);
  const table = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.8, 1.2), new THREE.MeshStandardMaterial({ color: 0x7c4a2d })); table.position.set(0, 0.4, -1.2);
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.1, 0.6), new THREE.MeshStandardMaterial({ color: 0x5c3a21 })); shelf.position.set(-4, 1.05, -2.5);
  interiorGroup.add(floor, ceil, backW, frontW, leftW, rightW, win, exitDoor, table, shelf);

  if (building.type === 'rumah') {
    const bed = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.65, 2.8), new THREE.MeshStandardMaterial({ color: 0x3b82f6 }));
    bed.position.set(3.8, 0.32, -2.6);
    interiorGroup.add(bed);
  }
  exteriorGroup.visible = false;
  interiorGroup.visible = true;
  state.pos.set(0, 0, d / 2 - 1.5);
  document.getElementById('hud-location').textContent = `Interior: ${building.label}`;
}

function exitInterior() {
  state.inInterior = false;
  state.activeBuilding = null;
  interiorGroup.visible = false;
  exteriorGroup.visible = true;
  state.pos.copy(state.savedExteriorPos);
  document.getElementById('hud-location').textContent = state.currentSpawn.name;
}

// ============================================================
// 7. NPC POOLING, HUJAN, PLAYER, MISI & NAVIGASI
// ============================================================
const npcPool = [];
function initNPCPool() {
  for (let i = 0; i < 8; i++) {
    const isAngkot = i % 3 === 0;
    const g = new THREE.Group();
    const color = isAngkot ? 0x1d4ed8 : [0xdc2626, 0xeab308, 0x64748b][i % 3];
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(isAngkot ? 1.85 : 1.7, isAngkot ? 1.75 : 1.25, isAngkot ? 3.8 : 3.4),
      new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.35 })
    );
    body.position.y = isAngkot ? 0.95 : 0.72;
    g.add(body);
    if (isAngkot) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.22, 3.85), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
      stripe.position.y = 0.88;
      g.add(stripe);
    }
    exteriorGroup.add(g);
    npcPool.push({ mesh: g, axis: i % 2 === 0 ? 'x' : 'z', dir: i % 4 < 2 ? 1 : -1, lane: (i % 2 === 0 ? 3.2 : -3.2), offset: (i - 4) * 55, speed: isAngkot ? 7.5 : 10.5 });
  }
}

const RAIN_COUNT = 600;
const rainGeo = new THREE.BufferGeometry();
const rainPos = new Float32Array(RAIN_COUNT * 3);
for (let i = 0; i < RAIN_COUNT; i++) {
  rainPos[i * 3] = (Math.random() - 0.5) * 60;
  rainPos[i * 3 + 1] = Math.random() * 24;
  rainPos[i * 3 + 2] = (Math.random() - 0.5) * 60;
}
rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const rainPoints = new THREE.Points(rainGeo, new THREE.PointsMaterial({ color: 0xcbd5e1, size: 0.16, transparent: true, opacity: 0.65 }));
rainPoints.visible = false;
scene.add(rainPoints);

const playerRig = new THREE.Group();
const bodyMat = new THREE.MeshStandardMaterial({ color: state.charColor, roughness: 0.65 });
const bodyMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 1.0, 6, 10), bodyMat);
bodyMesh.position.y = 0.88; bodyMesh.castShadow = true;
playerRig.add(bodyMesh);
const vehiclePreviewMat = new THREE.MeshStandardMaterial({ color: state.vehColor, roughness: 0.3, metalness: 0.45 });
const vehicleHull = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.85, 4.0), vehiclePreviewMat);
vehicleHull.position.y = 0.65; vehicleHull.visible = false;
playerRig.add(vehicleHull);
scene.add(playerRig);

const fppHandlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.72, 8), new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.7 }));
fppHandlebar.rotation.z = Math.PI / 2; fppHandlebar.position.set(0, -0.35, -0.62); fppHandlebar.visible = false;
const fppDash = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.24, 0.38), new THREE.MeshStandardMaterial({ color: 0x1e242d }));
fppDash.position.set(0, -0.44, -0.78); fppDash.visible = false;
camera.add(fppHandlebar, fppDash);

const beaconMesh = new THREE.Mesh(
  new THREE.CylinderGeometry(0.45, 0.45, 42, 10, 1, true),
  new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.28, side: THREE.DoubleSide })
);
scene.add(beaconMesh);
const gpsLineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
const gpsLine = new THREE.Line(gpsLineGeo, new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72 }));
scene.add(gpsLine);

// ============================================================
// 8. AUDIO ADAPTIF (WEB AUDIO API)
// ============================================================
let audioCtx = null;
let musicTimer = null;
function initAudio() {
  if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
}
function playBeep(freq = 160, dur = 0.07, vol = 0.04) {
  if (!state.audioEnabled || !audioCtx) return;
  try {
    const osc = audioCtx.createOscillator(), g = audioCtx.createGain();
    osc.frequency.value = freq;
    g.gain.setValueAtTime(vol * progress.volSfx, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
    osc.connect(g); g.connect(audioCtx.destination);
    osc.start(); osc.stop(audioCtx.currentTime + dur);
  } catch (_) {}
}
function playMissionChime() {
  [523.25, 659.25, 783.99].forEach((f, i) => setTimeout(() => playBeep(f, 0.28, 0.05), i * 85));
}
function playBikeBell() {
  [1850, 2220].forEach((f, i) => setTimeout(() => playBeep(f, 0.35, 0.06), i * 75));
}
function startLoFiLoop() {
  if (musicTimer) return;
  const chords = [[261.6, 329.6, 392.0], [220.0, 261.6, 329.6], [174.6, 220.0, 261.6], [196.0, 246.9, 293.6]];
  let idx = 0;
  musicTimer = setInterval(() => {
    if (!progress.musicEnabled || !state.audioEnabled || !audioCtx || progress.volMusic <= 0.01) return;
    const ch = chords[idx % chords.length]; idx++;
    ch.forEach((f) => {
      try {
        const osc = audioCtx.createOscillator(), g = audioCtx.createGain();
        osc.type = 'triangle'; osc.frequency.value = f;
        g.gain.setValueAtTime(0.016 * progress.volMusic, audioCtx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.0008, audioCtx.currentTime + 2.2);
        osc.connect(g); g.connect(audioCtx.destination);
        osc.start(); osc.stop(audioCtx.currentTime + 2.25);
      } catch (_) {}
    });
  }, 2400);
}

// ============================================================
// 9. UI, GRAFIS, TOAST, MINIMAP, PHOTO MODE & GAMEPAD
// ============================================================
let toastTimer = null;
function showToast(title, body, ms = 4200) {
  const el = document.getElementById('toast');
  el.innerHTML = `<strong>${title}</strong><span>${body}</span>`;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), ms);
}

function applyPreset(name) {
  const presets = {
    low:    { photo: false, normal: false, roughness: false, ao: false, shadow: false, translucency: false, bloom: false, colorgrade: false, ssr: false, particles: false, motionblur: false, pixelRatio: 0.75, drawDist: 250 },
    medium: { photo: true,  normal: true,  roughness: false, ao: false, shadow: true,  translucency: true,  bloom: false, colorgrade: true,  ssr: false, particles: true,  motionblur: false, pixelRatio: 1.0,  drawDist: 350 },
    high:   { photo: true,  normal: true,  roughness: true,  ao: true,  shadow: true,  translucency: true,  bloom: true,  colorgrade: true,  ssr: true,  particles: true,  motionblur: true,  pixelRatio: 1.5,  drawDist: 450 },
    ultra:  { photo: true,  normal: true,  roughness: true,  ao: true,  shadow: true,  translucency: true,  bloom: true,  colorgrade: true,  ssr: true,  particles: true,  motionblur: true,  pixelRatio: 2.0,  drawDist: 600 },
  };
  Object.assign(state.graphics, { preset: name, ...presets[name] });
  syncGraphicsUI();
  applyGraphicsSettings();
}

function applyGraphicsSettings() {
  const g = state.graphics;
  renderer.setPixelRatio(Math.min(g.pixelRatio, window.devicePixelRatio || 2));
  renderer.shadowMap.enabled = g.shadow;
  sunLight.castShadow = g.shadow;
  managedMaterials.forEach(({ mat, set, color }) => {
    mat.map = g.photo ? set.map : null;
    mat.normalMap = g.normal ? set.normalMap : null;
    mat.roughnessMap = g.roughness ? set.roughnessMap : null;
    mat.aoMap = g.ao ? set.aoMap : null;
    mat.color.setHex(g.photo ? 0xffffff : color);
    mat.needsUpdate = true;
  });
  matGlass.transparent = g.translucency; matGlass.opacity = g.translucency ? 0.52 : 1;
  matLeaf.transparent = g.translucency; matLeaf.opacity = g.translucency ? 0.93 : 1;
  renderer.domElement.classList.toggle('color-grade', g.colorgrade);
  document.getElementById('hud-fps').classList.toggle('hidden', !g.fps);
  updateChunks();
}

function syncGraphicsUI() {
  const g = state.graphics;
  document.querySelectorAll('.preset-btn').forEach((b) => b.classList.toggle('active', b.dataset.preset === g.preset));
  ['photo', 'normal', 'roughness', 'ao', 'shadow', 'translucency', 'bloom', 'colorgrade', 'ssr', 'particles', 'motionblur', 'fps'].forEach((k) => {
    const el = document.getElementById(`opt-${k}`);
    if (el) el.checked = !!g[k];
  });
  document.getElementById('opt-pixel-ratio').value = g.pixelRatio;
  document.getElementById('val-pixel-ratio').textContent = g.pixelRatio;
  document.getElementById('opt-draw-dist').value = g.drawDist;
  document.getElementById('val-draw-dist').textContent = g.drawDist;
}

function detectGPUAndPreset() {
  let gpuName = 'GPU Standar';
  try {
    const dbg = renderer.getContext().getExtension('WEBGL_debug_renderer_info');
    if (dbg) gpuName = renderer.getContext().getParameter(dbg.UNMASKED_RENDERER_WEBGL) || gpuName;
  } catch (_) {}
  const lower = gpuName.toLowerCase();
  const preset = /swiftshader|llvmpipe|software/i.test(lower)
    ? 'low'
    : (/nvidia|rtx|gtx|radeon rx|arc|apple m/i.test(lower) && webglVersion === 2 ? 'high' : 'medium');
  document.getElementById('detected-gpu').textContent = `${gpuName.slice(0, 32)} (WebGL${webglVersion})`;
  applyPreset(preset);
}

function updateEnvironmentLighting(dt) {
  state.timeMinutes = (state.timeMinutes + dt * state.timeSpeed * 2) % 1440;
  const hour = state.timeMinutes / 60;
  const hh = String(Math.floor(hour)).padStart(2, '0');
  const mm = String(Math.floor(state.timeMinutes % 60)).padStart(2, '0');
  document.getElementById('val-time').textContent = `${hh}:${mm}`;
  document.getElementById('hud-time-badge').textContent = `${hh}:${mm}`;
  document.getElementById('opt-time').value = Math.floor(state.timeMinutes);

  const sunAngle = ((hour - 6) / 12) * Math.PI;
  const dayFactor = THREE.MathUtils.clamp(Math.sin(sunAngle), 0, 1);
  const weatherDim = state.weather === 'rain' ? 0.58 : (state.weather === 'cloudy' ? 0.78 : 1.0);
  sunLight.intensity = (0.15 + dayFactor * 2.2) * weatherDim;
  sunLight.position.set(Math.cos(sunAngle) * 240, Math.max(25, Math.sin(sunAngle) * 260), 120);
  hemiLight.intensity = (0.28 + dayFactor * 0.75) * weatherDim;

  const skyColor = new THREE.Color(0x0b1324).lerp(new THREE.Color(state.weather === 'clear' ? 0x8cc2f0 : 0x7b8c9d), Math.pow(dayFactor, 0.7));
  scene.background = skyColor;
  scene.fog.color.copy(skyColor);
  scene.fog.density = state.weather === 'rain' ? 0.0014 : 0.00058;

  const lampOn = dayFactor < 0.25 ? 1.8 : 0.08;
  streetLampBulbs.forEach((b) => { b.emissiveIntensity = lampOn; });

  const wet = state.graphics.ssr && state.weather === 'rain';
  matRoad.clearcoat = wet ? 0.85 : 0.0;
  matRoad.roughness = wet ? 0.28 : 0.88;
  rainPoints.visible = state.graphics.particles && state.weather === 'rain' && !state.inInterior;
}

function updateMissionsAndNav() {
  const t = I18N[progress.lang] || I18N.id;
  SPAWN_POINTS.forEach((sp) => {
    const p = latLonToXZ(sp.lat, sp.lon);
    if (Math.hypot(state.pos.x - p.x, state.pos.z - p.z) < 42 && !progress.stamps.includes(sp.id)) {
      progress.stamps.push(sp.id);
      const info = LANDMARK_STORIES[sp.id];
      showToast(`${t.stampUnlocked}: ${info.title}`, info.story, 5200);
      playMissionChime();
      saveProgress();
    }
  });
  document.getElementById('hud-stamp').textContent = `Stamp: ${progress.stamps.length}/${SPAWN_POINTS.length}`;

  const targetId = progress.parcel.active ? progress.parcel.to : progress.parcel.from;
  const targetSp = SPAWN_POINTS.find((s) => s.id === targetId) || SPAWN_POINTS[0];
  const txz = latLonToXZ(targetSp.lat, targetSp.lon);
  const ty = getTerrainHeight(txz.x, txz.z);
  beaconMesh.visible = progress.showBeacon && !state.inInterior;
  beaconMesh.position.set(txz.x, ty + 21, txz.z);
  gpsLine.visible = progress.showMinimap && !state.inInterior;
  if (gpsLine.visible) {
    gpsLineGeo.setFromPoints([
      new THREE.Vector3(state.pos.x, state.pos.y + 0.35, state.pos.z),
      new THREE.Vector3(txz.x, ty + 0.35, txz.z),
    ]);
  }
  if (Math.hypot(state.pos.x - txz.x, state.pos.z - txz.z) < 16) {
    if (!progress.parcel.active) {
      progress.parcel.active = true;
      showToast('Paket Diambil', t.parcelTaken);
    } else {
      progress.parcel.active = false;
      progress.parcel.delivered += 1;
      const nextIdx = (SPAWN_POINTS.findIndex((s) => s.id === targetId) + 2) % SPAWN_POINTS.length;
      progress.parcel.from = targetId;
      progress.parcel.to = SPAWN_POINTS[nextIdx].id;
      showToast('Selesai!', `${t.parcelDone} (Total: ${progress.parcel.delivered})`);
    }
    playMissionChime();
    saveProgress();
  }
}

function drawMinimap() {
  const cv = document.getElementById('minimap');
  cv.classList.toggle('hidden', !progress.showMinimap || !state.started || progress.photoMode);
  if (cv.classList.contains('hidden')) return;
  const ctx = cv.getContext('2d');
  const w = cv.width, h = cv.height, cx = w / 2, cy = h / 2, scale = 0.08;
  ctx.fillStyle = 'rgba(20, 36, 28, 0.92)'; ctx.fillRect(0, 0, w, h);
  SPAWN_POINTS.forEach((sp) => {
    const p = latLonToXZ(sp.lat, sp.lon);
    ctx.fillStyle = progress.stamps.includes(sp.id) ? '#22c55e' : '#f59e0b';
    ctx.beginPath(); ctx.arc(cx + (p.x - state.pos.x) * scale, cy + (p.z - state.pos.z) * scale, 4, 0, Math.PI * 2); ctx.fill();
  });
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath(); ctx.arc(cx, cy, 4.5, 0, Math.PI * 2); ctx.fill();
}

function setMode(m) {
  state.mode = m;
  vehicleHull.visible = m !== 'walk';
  vehicleHull.scale.set(m === 'car' ? 1 : (m === 'motor' ? 0.35 : 0.22), m === 'car' ? 1 : 0.72, m === 'car' ? 1 : 0.48);
  document.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === m));
}
function toggleCamera() {
  state.cameraMode = state.cameraMode === 'tpp' ? 'fpp' : 'tpp';
  bodyMesh.visible = state.cameraMode === 'tpp';
  document.getElementById('hud-cam').textContent = state.cameraMode.toUpperCase();
  document.getElementById('btn-cam').textContent = `Kamera: ${state.cameraMode.toUpperCase()} (V)`;
  document.getElementById('reticle').classList.toggle('hidden', state.cameraMode !== 'fpp');
}
function togglePhotoMode(force) {
  progress.photoMode = typeof force === 'boolean' ? force : !progress.photoMode;
  document.getElementById('photo-bar').classList.toggle('hidden', !progress.photoMode);
  document.getElementById('hud').classList.toggle('hidden', progress.photoMode);
  if (!progress.photoMode) {
    renderer.domElement.classList.remove('filter-heritage', 'filter-warm', 'filter-cool', 'filter-mono');
    renderer.domElement.style.filter = '';
  }
}
function teleportToSpawn(sp) {
  if (state.inInterior) exitInterior();
  state.currentSpawn = sp;
  const xz = latLonToXZ(sp.lat, sp.lon);
  state.pos.set(xz.x, getTerrainHeight(xz.x, xz.z), xz.z + 18);
  state.camYaw = sp.yaw || 0;
  document.getElementById('hud-location').textContent = sp.name;
  updateChunks();
}
function resetToNearestRoad() {
  if (state.inInterior) exitInterior();
  const nx = Math.round(state.pos.x / CHUNK_SIZE) * CHUNK_SIZE;
  const nz = Math.round(state.pos.z / CHUNK_SIZE) * CHUNK_SIZE;
  state.pos.set(nx, getTerrainHeight(nx, nz), nz);
  state.vel.set(0, 0, 0);
  playBeep(360, 0.06);
}
function buildSpawns(id, cb) {
  const el = document.getElementById(id);
  el.innerHTML = '';
  SPAWN_POINTS.forEach((sp) => {
    const b = document.createElement('button');
    const stamped = progress.stamps.includes(sp.id) ? ' ✓' : '';
    b.className = 'spawn-item' + (sp.id === state.currentSpawn.id ? ' active' : '');
    b.innerHTML = `<strong>${sp.name}${stamped}</strong><span>${sp.desc}</span>`;
    b.addEventListener('click', () => cb(sp));
    el.appendChild(b);
  });
}

// Event listeners
const keys = new Set();
let isDragging = false, lastMouseX = 0, lastMouseY = 0, idleTimer = 0;
const touchState = { x: 0, y: 0 };

function markActive() { idleTimer = 0; document.getElementById('hud').classList.remove('idle'); }
['mousemove', 'keydown', 'pointerdown'].forEach((ev) => window.addEventListener(ev, markActive));

buildSpawns('spawn-list-start', (s) => { state.currentSpawn = s; buildSpawns('spawn-list-start', (x) => { state.currentSpawn = x; }); });
buildSpawns('spawn-list-modal', (s) => { teleportToSpawn(s); state.mapOpen = false; document.getElementById('map-overlay').classList.add('hidden'); });

document.getElementById('btn-start').addEventListener('click', () => {
  initAudio(); startLoFiLoop(); state.started = true;
  document.getElementById('start-overlay').classList.add('hidden');
  document.getElementById('hud').classList.remove('hidden');
  teleportToSpawn(state.currentSpawn);
  if (progress.showTip) {
    document.getElementById('onboarding-text').textContent = I18N[progress.lang].tooltipInit;
    document.getElementById('onboarding-tip').classList.remove('hidden');
  }
});
document.getElementById('btn-open-map').addEventListener('click', () => { state.mapOpen = true; buildSpawns('spawn-list-modal', (s) => { teleportToSpawn(s); state.mapOpen = false; document.getElementById('map-overlay').classList.add('hidden'); }); document.getElementById('map-overlay').classList.remove('hidden'); });
document.getElementById('btn-close-map').addEventListener('click', () => { state.mapOpen = false; document.getElementById('map-overlay').classList.add('hidden'); });
document.getElementById('btn-photo').addEventListener('click', () => togglePhotoMode(true));
document.getElementById('btn-photo-exit').addEventListener('click', () => togglePhotoMode(false));
document.getElementById('btn-photo-save').addEventListener('click', () => {
  renderer.render(scene, camera);
  const a = document.createElement('a'); a.download = `kera-ngalam-${Date.now()}.png`; a.href = renderer.domElement.toDataURL('image/png'); a.click();
});
document.getElementById('btn-pause').addEventListener('click', () => { state.paused = true; document.getElementById('pause-overlay').classList.remove('hidden'); });
document.getElementById('btn-resume').addEventListener('click', () => { state.paused = false; document.getElementById('pause-overlay').classList.add('hidden'); });
document.getElementById('btn-cam').addEventListener('click', toggleCamera);
document.getElementById('btn-audio').addEventListener('click', (e) => { state.audioEnabled = !state.audioEnabled; e.target.textContent = `Suara: ${state.audioEnabled ? 'Nyala' : 'Mati'}`; });
document.querySelectorAll('.mode-btn').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
document.querySelectorAll('.preset-btn').forEach((b) => b.addEventListener('click', () => applyPreset(b.dataset.preset)));
['photo', 'normal', 'roughness', 'ao', 'shadow', 'translucency', 'bloom', 'colorgrade', 'ssr', 'particles', 'motionblur', 'fps'].forEach((k) => {
  document.getElementById(`opt-${k}`).addEventListener('change', (e) => { state.graphics[k] = e.target.checked; applyGraphicsSettings(); });
});
document.getElementById('opt-pixel-ratio').addEventListener('input', (e) => { state.graphics.pixelRatio = parseFloat(e.target.value); document.getElementById('val-pixel-ratio').textContent = state.graphics.pixelRatio; applyGraphicsSettings(); });
document.getElementById('opt-draw-dist').addEventListener('input', (e) => { state.graphics.drawDist = parseInt(e.target.value, 10); document.getElementById('val-draw-dist').textContent = state.graphics.drawDist; applyGraphicsSettings(); });
document.getElementById('opt-time').addEventListener('input', (e) => { state.timeMinutes = parseInt(e.target.value, 10); });
document.getElementById('opt-time-speed').addEventListener('change', (e) => { state.timeSpeed = parseInt(e.target.value, 10); });
document.getElementById('opt-weather').addEventListener('change', (e) => { state.weather = e.target.value; });
document.getElementById('vol-sfx').addEventListener('input', (e) => { progress.volSfx = parseFloat(e.target.value); });
document.getElementById('vol-amb').addEventListener('input', (e) => { progress.volAmb = parseFloat(e.target.value); });
document.getElementById('vol-music').addEventListener('input', (e) => { progress.volMusic = parseFloat(e.target.value); });
document.getElementById('btn-toggle-music').addEventListener('click', (e) => { progress.musicEnabled = !progress.musicEnabled; e.target.textContent = `Musik: ${progress.musicEnabled ? 'Nyala' : 'Mati'}`; });
document.getElementById('opt-char-color').addEventListener('input', (e) => { state.charColor = e.target.value; bodyMat.color.set(e.target.value); saveProgress(); });
document.getElementById('opt-veh-color').addEventListener('input', (e) => { state.vehColor = e.target.value; vehiclePreviewMat.color.set(e.target.value); saveProgress(); });
document.getElementById('opt-minimap').addEventListener('change', (e) => { progress.showMinimap = e.target.checked; saveProgress(); });
document.getElementById('opt-beacon').addEventListener('change', (e) => { progress.showBeacon = e.target.checked; saveProgress(); });
document.getElementById('opt-touch').addEventListener('change', (e) => { progress.touchEnabled = e.target.checked; document.getElementById('touch-controls').classList.toggle('hidden', !progress.touchEnabled); });
document.getElementById('opt-tip').addEventListener('change', (e) => { progress.showTip = e.target.checked; document.getElementById('onboarding-tip').classList.toggle('hidden', !progress.showTip); });
document.getElementById('btn-dismiss-tip').addEventListener('click', () => { progress.showTip = false; document.getElementById('onboarding-tip').classList.add('hidden'); saveProgress(); });
document.getElementById('opt-lang').addEventListener('change', (e) => {
  progress.lang = e.target.value;
  document.getElementById('onboarding-text').textContent = I18N[progress.lang].tooltipInit;
  document.getElementById('title-main').textContent = I18N[progress.lang].startTitle;
  saveProgress();
});
document.getElementById('photo-fov').addEventListener('input', (e) => { camera.fov = parseFloat(e.target.value); camera.updateProjectionMatrix(); });
document.getElementById('photo-blur').addEventListener('input', (e) => { const b = parseFloat(e.target.value); renderer.domElement.style.filter = b > 0 ? `blur(${b}px)` : ''; });
document.getElementById('photo-filter').addEventListener('change', (e) => {
  renderer.domElement.classList.remove('filter-heritage', 'filter-warm', 'filter-cool', 'filter-mono');
  if (e.target.value) renderer.domElement.classList.add(e.target.value);
});
document.getElementById('btn-export-save').addEventListener('click', () => {
  saveProgress();
  const blob = new Blob([localStorage.getItem(SAVE_KEY) || '{}'], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'kera-ngalam-save.json'; a.click();
});
document.getElementById('input-import-save').addEventListener('change', (e) => {
  const f = e.target.files?.[0]; if (!f) return;
  f.text().then((txt) => { localStorage.setItem(SAVE_KEY, txt); loadProgress(); showToast('Import Berhasil', 'Progres & pengaturan dimuat.'); });
});

// Touch controls
const joyPad = document.getElementById('joystick-pad');
const joyKnob = document.getElementById('joystick-knob');
if (joyPad && joyKnob) {
  let active = false;
  const upd = (cx, cy) => {
    const r = joyPad.getBoundingClientRect();
    const dx = THREE.MathUtils.clamp((cx - (r.left + r.width / 2)) / 38, -1, 1);
    const dy = THREE.MathUtils.clamp((cy - (r.top + r.height / 2)) / 38, -1, 1);
    touchState.x = dx; touchState.y = dy;
    joyKnob.style.transform = `translate(${dx * 28}px, ${dy * 28}px)`;
  };
  joyPad.addEventListener('pointerdown', (e) => { active = true; upd(e.clientX, e.clientY); });
  window.addEventListener('pointermove', (e) => { if (active) upd(e.clientX, e.clientY); });
  window.addEventListener('pointerup', () => { active = false; touchState.x = touchState.y = 0; joyKnob.style.transform = ''; });
}
document.getElementById('touch-act').addEventListener('click', () => { if (state.inInterior) exitInterior(); else if (state.nearestDoor) enterInterior(state.nearestDoor); });
document.getElementById('touch-cam').addEventListener('click', toggleCamera);
document.getElementById('touch-bell').addEventListener('click', playBikeBell);

window.addEventListener('keydown', (e) => {
  if (!state.started) return;
  keys.add(e.code);
  if (e.code === 'Escape') {
    if (progress.photoMode) togglePhotoMode(false);
    else if (state.mapOpen) { state.mapOpen = false; document.getElementById('map-overlay').classList.add('hidden'); }
    else { state.paused = !state.paused; document.getElementById('pause-overlay').classList.toggle('hidden', !state.paused); }
  } else if (e.code === 'KeyM' && !state.paused) {
    state.mapOpen = !state.mapOpen; document.getElementById('map-overlay').classList.toggle('hidden', !state.mapOpen);
  } else if (e.code === 'KeyP' && !state.paused) togglePhotoMode();
  else if (e.code === 'KeyV') toggleCamera();
  else if (e.code === 'KeyR') resetToNearestRoad();
  else if (e.code === 'KeyB') playBikeBell();
  else if (e.code === 'Digit1') setMode('walk');
  else if (e.code === 'Digit2') setMode('bike');
  else if (e.code === 'Digit3') setMode('motor');
  else if (e.code === 'Digit4') setMode('car');
  else if (e.code === 'KeyE' || e.code === 'KeyF') {
    if (state.inInterior) exitInterior();
    else if (state.nearestDoor) enterInterior(state.nearestDoor);
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

renderer.domElement.addEventListener('mousedown', (e) => { isDragging = true; lastMouseX = e.clientX; lastMouseY = e.clientY; });
window.addEventListener('mouseup', () => { isDragging = false; });
window.addEventListener('mousemove', (e) => {
  if (!state.started || state.paused || state.mapOpen || !isDragging) return;
  state.camYaw -= (e.clientX - lastMouseX) * 0.004;
  state.pitch = THREE.MathUtils.clamp(state.pitch - (e.clientY - lastMouseY) * 0.003, -0.45, 0.85);
  lastMouseX = e.clientX; lastMouseY = e.clientY;
});
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (composer) composer.setSize(window.innerWidth, window.innerHeight);
});

function pollGamepad() {
  const gp = navigator.getGamepads && navigator.getGamepads()[0];
  if (!gp) return;
  const dead = (v) => (Math.abs(v) > 0.16 ? v : 0);
  const lx = dead(gp.axes[0]), ly = dead(gp.axes[1]), rx = dead(gp.axes[2]);
  if (lx || ly) {
    state.vel.x += (-Math.sin(state.camYaw) * -ly + Math.cos(state.camYaw) * lx) * 0.45;
    state.vel.z += (-Math.cos(state.camYaw) * -ly - Math.sin(state.camYaw) * lx) * 0.45;
  }
  if (rx) state.camYaw -= rx * 0.035;
}

async function tryLoadOptionalAssets() {
  const modeLabel = document.getElementById('hud-asset-mode');
  try {
    const res = await fetch('./assets/hdri/hausdorf_clear_sky_1k.hdr', { method: 'HEAD' });
    if (res.ok) {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const rgbe = await new RGBELoader().loadAsync('./assets/hdri/hausdorf_clear_sky_1k.hdr');
      scene.environment = pmrem.fromEquirectangular(rgbe).texture;
      modeLabel.textContent = 'Aset: HDRI Poly Haven + Prosedural';
      rgbe.dispose(); pmrem.dispose();
    }
  } catch (_) {}
  const catalog = await loadSketchfabCatalog('./assets/sketchfab/');
  if (catalog.size > 0) {
    modeLabel.textContent = `Aset: ${catalog.size} Model GLB Lokal Aktif`;

    // Tempatkan Hotel Tugu Malang di sisi barat Alun-Alun Tugu (Jl. Tugu)
    const hotelTugu = catalog.get('hotel_tugu');
    if (hotelTugu) {
      const hx = -46, hz = 6;
      hotelTugu.position.set(hx, getTerrainHeight(hx, hz), hz);
      hotelTugu.rotation.y += Math.PI / 2;
      exteriorGroup.add(hotelTugu);
    }

    // Tempatkan kawasan Kayutangan jika tersedia
    const kayutangan = catalog.get('kayutangan');
    if (kayutangan) {
      const kt = latLonToXZ(-7.98262, 112.63081);
      kayutangan.position.set(kt.x - 36, getTerrainHeight(kt.x - 36, kt.z), kt.z);
      exteriorGroup.add(kayutangan);
    }

    // Tempatkan contoh Warung & Rumah Kecil Indonesia di dekat Alun-Alun Tugu
    const warung = catalog.get('warung');
    if (warung) {
      const wx = 34, wz = 28;
      warung.position.set(wx, getTerrainHeight(wx, wz), wz);
      exteriorGroup.add(warung);
    }
    const rumah = catalog.get('rumah');
    if (rumah) {
      const rx = 44, rz = -22;
      rumah.position.set(rx, getTerrainHeight(rx, rz), rz);
      exteriorGroup.add(rumah);
    }
  }
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}

// ============================================================
// 10. INIT & LOOP
// ============================================================
loadProgress();
document.getElementById('touch-controls').classList.toggle('hidden', !progress.touchEnabled);
document.getElementById('opt-touch').checked = progress.touchEnabled;
buildMountains();
buildBorderSigns();
buildLandmarks();
initNPCPool();
detectGPUAndPreset();
tryLoadOptionalAssets();
updateChunks();

const clock = new THREE.Clock();
let fpsAcc = 0, fpsFrames = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  updateEnvironmentLighting(dt);

  fpsAcc += dt; fpsFrames++;
  if (fpsAcc >= 0.5) {
    document.getElementById('hud-fps').textContent = `${Math.round(fpsFrames / fpsAcc)} FPS`;
    fpsAcc = 0; fpsFrames = 0;
  }

  if (state.started && !state.paused && !state.mapOpen) {
    if (!progress.photoMode) {
      pollGamepad();
      const spMap = { walk: [5.5, 9.5], bike: [11, 16.5], motor: [17, 25], car: [19, 28] };
      const maxS = (keys.has('ShiftLeft') || keys.has('ShiftRight')) ? spMap[state.mode][1] : spMap[state.mode][0];
      let fwd = -touchState.y, side = touchState.x;
      if (keys.has('KeyW') || keys.has('ArrowUp')) fwd += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) fwd -= 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) side -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) side += 1;

      const mv = new THREE.Vector3(-Math.sin(state.camYaw) * fwd + Math.cos(state.camYaw) * side, 0, -Math.cos(state.camYaw) * fwd - Math.sin(state.camYaw) * side);
      if (mv.lengthSq() > 0) {
        mv.normalize();
        state.vel.x = THREE.MathUtils.lerp(state.vel.x, mv.x * maxS, dt * 8);
        state.vel.z = THREE.MathUtils.lerp(state.vel.z, mv.z * maxS, dt * 8);
        state.yaw = Math.atan2(-mv.x, -mv.z);
      } else {
        state.vel.x = THREE.MathUtils.lerp(state.vel.x, 0, dt * 7);
        state.vel.z = THREE.MathUtils.lerp(state.vel.z, 0, dt * 7);
      }

      const nextX = state.pos.x + state.vel.x * dt;
      const nextZ = state.pos.z + state.vel.z * dt;
      if (state.inInterior) {
        state.pos.x = THREE.MathUtils.clamp(nextX, -5.2, 5.2);
        state.pos.z = THREE.MathUtils.clamp(nextZ, -4.2, 4.2);
        state.pos.y = 0;
      } else {
        let bx = false, bz = false;
        for (const c of colliders) {
          if (Math.abs(nextX - c.x) < c.halfW + 0.65 && Math.abs(state.pos.z - c.z) < c.halfD + 0.65) bx = true;
          if (Math.abs(state.pos.x - c.x) < c.halfW + 0.65 && Math.abs(nextZ - c.z) < c.halfD + 0.65) bz = true;
        }
        if (!bx) state.pos.x = nextX; else { state.vel.x *= -0.15; state.shake = 0.08; playBeep(140, 0.05); }
        if (!bz) state.pos.z = nextZ; else { state.vel.z *= -0.15; state.shake = 0.08; playBeep(140, 0.05); }
        state.pos.y = getTerrainHeight(state.pos.x, state.pos.z);

        let bestDoor = null, bestD = 3.8;
        for (const c of colliders) {
          const d = Math.hypot(state.pos.x - c.doorX, state.pos.z - c.doorZ);
          if (d < bestD) { bestD = d; bestDoor = c; }
        }
        state.nearestDoor = bestDoor;
        const dp = document.getElementById('door-prompt');
        dp.classList.toggle('hidden', !bestDoor);
        if (bestDoor) dp.innerHTML = `Tekan <b>E</b> / <b>F</b> untuk masuk ke ${bestDoor.label}`;

        document.getElementById('border-warning').classList.toggle('hidden', Math.hypot(state.pos.x, state.pos.z) <= CITY_BORDER_RADIUS - 120);
        updateChunks();
      }

      npcPool.forEach((n) => {
        n.offset += n.dir * n.speed * dt;
        if (n.offset > 260) n.offset = -260;
        if (n.offset < -260) n.offset = 260;
        const nx = n.axis === 'x' ? n.offset : n.lane;
        const nz = n.axis === 'z' ? n.offset : n.lane;
        n.mesh.position.set(nx, getTerrainHeight(nx, nz), nz);
        n.mesh.rotation.y = n.axis === 'x' ? (n.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (n.dir > 0 ? 0 : Math.PI);
      });

      if (rainPoints.visible) {
        rainPoints.position.set(state.pos.x, state.pos.y, state.pos.z);
        const arr = rainPoints.geometry.attributes.position.array;
        for (let i = 1; i < arr.length; i += 3) { arr[i] -= 18 * dt; if (arr[i] < 0) arr[i] = 24; }
        rainPoints.geometry.attributes.position.needsUpdate = true;
      }

      state.speed = Math.hypot(state.vel.x, state.vel.z);
      playerRig.position.copy(state.pos);
      playerRig.rotation.y = state.yaw;
      state.shake = Math.max(0, state.shake - dt * 0.6);
      idleTimer += dt;
      if (idleTimer > 5 && state.speed < 0.2) document.getElementById('hud').classList.add('idle');

      updateMissionsAndNav();
      drawMinimap();
      const ll = xzToLatLon(state.pos.x, state.pos.z);
      document.getElementById('hud-coords').textContent = `${Math.abs(ll.lat).toFixed(4)}°S, ${ll.lon.toFixed(4)}°E • ${Math.round(ORIGIN.elev + state.pos.y)} mdpl`;
      document.getElementById('hud-speed').textContent = Math.round(state.speed * 3.6);
    }

    document.getElementById('motion-blur-overlay').style.opacity = state.graphics.motionblur ? THREE.MathUtils.clamp((state.speed - 10) / 22, 0, 0.75) : 0;
    fppHandlebar.visible = state.cameraMode === 'fpp' && (state.mode === 'bike' || state.mode === 'motor');
    fppDash.visible = state.cameraMode === 'fpp' && state.mode === 'car';
    const eyeH = state.mode === 'car' ? 1.35 : 1.68;
    const jx = (Math.random() - 0.5) * state.shake;
    if (state.cameraMode === 'fpp') {
      camera.position.set(state.pos.x + jx, state.pos.y + eyeH, state.pos.z);
      camera.rotation.order = 'YXZ'; camera.rotation.y = state.camYaw; camera.rotation.x = state.pitch;
    } else {
      const dist = state.inInterior ? 3.8 : (state.mode === 'car' ? 8.0 : 5.4);
      const t = new THREE.Vector3(state.pos.x, state.pos.y + eyeH, state.pos.z);
      camera.position.lerp(new THREE.Vector3(
        t.x + Math.sin(state.camYaw) * Math.cos(state.pitch) * dist + jx,
        t.y + Math.sin(state.pitch) * dist + 1.2,
        t.z + Math.cos(state.camYaw) * Math.cos(state.pitch) * dist
      ), 0.22);
      camera.lookAt(t);
    }
  }

  if (composer && state.graphics.bloom) composer.render();
  else renderer.render(scene, camera);
}

animate();
