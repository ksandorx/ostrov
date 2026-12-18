(function () {
'use strict';
// ===== core =====
// Сцена, камера, начальные настройки и звук. Этот файл идёт первым.
  var RELEASE = true, DEVON = false; try { DEVON = localStorage.getItem('sunset-dev') === '1'; } catch (e) {}
  var stage = document.getElementById('stage');
  var canvas = document.getElementById('gl');
  var $ = function (id) { return document.getElementById(id); };
  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: !(Math.min(window.innerWidth, window.innerHeight) < 700 || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)), powerPreference: 'high-performance' });
  } catch (e) {
    document.getElementById('fallback').style.display = 'flex';
    return;
  }
  var LITE = false, NOFX = false, pfLast = 0, camSens = 1, NOFLT = false;
  var isMobile = Math.min(window.innerWidth, window.innerHeight) < 700 || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  var dpr = window.devicePixelRatio || 1;
  var pr = isMobile ? Math.min(dpr, 2) : Math.min(Math.max(dpr, 1.25), 2);
  renderer.setPixelRatio(pr);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  var scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xff9a5c, 0.009);
  var camera = new THREE.PerspectiveCamera(45, 1, 0.5, 1200);

  var C = function (h) { return new THREE.Color(h); };
  function sstep(a, b, x) { var t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  var rand = mulberry(20261025);          // генератор мира, пересоздаётся на каждом уровне
  var R = Math.random;                    // бой и лут

  /* ---------- шум ---------- */
  function hash(x, y) { var n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); }
  function vnoise(x, y) {
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v);
  }
  function fbm(x, y) {
    var s = 0, a = 0.5, f = 1;
    for (var i = 0; i < 4; i++) { s += a * vnoise(x * f, y * f); f *= 2; a *= 0.5; }
    return s / 0.9375;
  }
  var HALF = 42;                           // половина стороны карты: 84 x 84

  /* ---------- небо ---------- */
  var skyUniforms = {
    top: { value: C(0x2a2f6b) }, horizon: { value: C(0xff9a5c) },
    sunDir: { value: new THREE.Vector3(-0.8, 0.2, -0.5).normalize() },
    sunColor: { value: C(0xffb070) }, sunSharp: { value: 600.0 }
  };
  var sky = new THREE.Mesh(
    new THREE.SphereGeometry(600, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyUniforms,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; uniform vec3 sunColor; uniform float sunSharp; varying vec3 vDir;' +
        'void main(){ float h = clamp(vDir.y, 0.0, 1.0); vec3 col = mix(horizon, top, pow(h, 0.5));' +
        'float sd = max(dot(normalize(vDir), normalize(sunDir)), 0.0);' +
        'col += sunColor * (pow(sd, sunSharp) * 2.6 + pow(sd, 14.0) * 0.38 + pow(sd, 3.0) * 0.12);' +
        'gl_FragColor = vec4(col, 1.0); }'
    })
  );
  sky.renderOrder = -10; sky.frustumCulled = false;
  scene.add(sky);

  var starCount = 700, starPos = new Float32Array(starCount * 3);
  for (var i = 0; i < starCount; i++) {
    var u = rand(), v = 0.05 + rand() * 0.95, a = u * Math.PI * 2, rr = Math.sqrt(1 - v * v) * 560;
    starPos[i * 3] = Math.cos(a) * rr; starPos[i * 3 + 1] = v * 560; starPos[i * 3 + 2] = Math.sin(a) * rr;
  }
  var starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  var starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.8, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
  var stars = new THREE.Points(starGeo, starMat); stars.frustumCulled = false; scene.add(stars);

  function glowTexture() {
    var c = document.createElement('canvas'); c.width = c.height = 64;
    var g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }
  var glowTex = glowTexture();

  /* ---------- облака (только на острове) ---------- */
  var clouds = new THREE.Group(), cloudBlobs = [];
  var blobGeo = new THREE.IcosahedronGeometry(1, 1);
  for (var ci = 0; ci < 9; ci++) {
    var cg = new THREE.Group(), ang = rand() * Math.PI * 2, dist = 160 + rand() * 170;
    cg.position.set(Math.cos(ang) * dist, 55 + rand() * 45, Math.sin(ang) * dist);
    cg.rotation.y = -ang;
    var n = 4 + Math.floor(rand() * 3);
    for (var k = 0; k < n; k++) {
      var shade = 0.78 + rand() * 0.3;
      var m = new THREE.MeshBasicMaterial({ color: 0xffb08a, transparent: true, opacity: 0.93, fog: false });
      var b = new THREE.Mesh(blobGeo, m);
      var sc = 10 + rand() * 12;
      b.scale.set(sc * 1.5, sc * 0.45, sc * 0.8);
      b.position.set((k - n / 2) * 15 + rand() * 6, rand() * 3, rand() * 8);
      b.userData.shade = shade;
      cg.add(b); cloudBlobs.push(b);
    }
    clouds.add(cg);
  }
  scene.add(clouds);

  /* ---------- свет ---------- */
  var sun = new THREE.DirectionalLight(0xff8a4a, 1.45);
  sun.castShadow = true;
  sun.shadow.mapSize.set(isMobile ? 1024 : 2048, isMobile ? 1024 : 2048);
  var sc2 = sun.shadow.camera; sc2.left = -26; sc2.right = 26; sc2.top = 26; sc2.bottom = -26; sc2.near = 1; sc2.far = 260;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  scene.add(sun); scene.add(sun.target);
  var hemi = new THREE.HemisphereLight(0xffbd91, 0x263249, 0.68);
  scene.add(hemi);

  /* ---------- общие материалы ---------- */
  var trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a3b28, roughness: 1, flatShading: true });
  var timberMat = new THREE.MeshStandardMaterial({ color: 0x6e4528, roughness: 1, flatShading: true });
  var rockMat = new THREE.MeshStandardMaterial({ color: 0x77757c, roughness: 1, flatShading: true });
  var goldMat = new THREE.MeshStandardMaterial({ color: 0xc89a3c, roughness: 0.4, metalness: 0.6, flatShading: true });
  var rockGeo = new THREE.DodecahedronGeometry(1, 0);
  var dm = new THREE.Object3D(); dm.rotation.order = 'YXZ';

  /* ---------- звук (эффекты) ---------- */
  var actx = null;
  function sfxInit() {
    if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { actx = null; } }
    if (actx && actx.state === 'suspended') { try { actx.resume(); } catch (e2) {} }
    if (actx && window.__musicStart) window.__musicStart();
  }
  var sfxVol = 1;
  function tone(f, d, type, vol, slide) {
    if (!actx || sfxVol <= 0) return;
    try {
      var o = actx.createOscillator(), g = actx.createGain(), t0 = actx.currentTime;
      o.type = type || 'sine'; o.frequency.setValueAtTime(f, t0);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f * slide), t0 + d);
      g.gain.setValueAtTime((vol || 0.08) * sfxVol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
      o.connect(g); g.connect(actx.destination); o.start(t0); o.stop(t0 + d + 0.02);
    } catch (e) {}
  }
  var lastSfx = {};
  function sfx(n) {
    var nowT = performance.now();
    if (lastSfx[n] && nowT - lastSfx[n] < (n === 'gold' ? 180 : n === 'goldDrop' ? 120 : 60)) return; lastSfx[n] = nowT;
    if (n === 'swing') tone(220, 0.09, 'triangle', 0.04, 0.6);
    else if (n === 'hit') tone(150, 0.12, 'square', 0.04, 0.5);
    else if (n === 'kill') tone(300, 0.25, 'sawtooth', 0.04, 0.3);
    else if (n === 'nova') tone(120, 0.5, 'sawtooth', 0.06, 3);
    else if (n === 'heal') tone(500, 0.3, 'sine', 0.06, 1.6);
    else if (n === 'hurt') tone(110, 0.15, 'square', 0.05, 0.7);
    else if (n === 'coin') { tone(880, 0.08, 'square', 0.03); setTimeout(function () { tone(1320, 0.12, 'square', 0.03); }, 70); }
    else if (n === 'goldDrop') { tone(1750, 0.04, 'triangle', 0.016, 0.82); setTimeout(function () { tone(1390, 0.06, 'sine', 0.012, 0.9); }, 55); }
    else if (n === 'gold') {
      [0, 65, 135, 220].forEach(function (ms, i) {
        setTimeout(function () {
          tone(1040 + i * 165 + Math.random() * 90, 0.075, 'triangle', 0.022);
          tone(1820 + i * 110 + Math.random() * 110, 0.045, 'sine', 0.011);
        }, ms);
      });
    }
    else if (n === 'loot') { tone(660, 0.12, 'sine', 0.06); setTimeout(function () { tone(990, 0.2, 'sine', 0.06); }, 90); }
    else if (n === 'level') [523, 659, 784, 1047].forEach(function (f, i) { setTimeout(function () { tone(f, 0.25, 'triangle', 0.06); }, i * 110); });
    else if (n === 'portal') [262, 392, 523, 784, 1047].forEach(function (f, i) { setTimeout(function () { tone(f, 0.5, 'sine', 0.07); }, i * 140); });
  }


// ===== biomes =====
// Палитры и генерация биомов.
  /* ================= БИОМЫ: 10 непохожих уровней ================= */
  function ENV(o) {
    return {
      top: C(o.top), hor: C(o.hor), sunCol: C(o.sunCol), light: C(o.light), lightI: o.lightI,
      dir: new THREE.Vector3(o.dir[0], o.dir[1], o.dir[2]).normalize(),
      hemiS: C(o.hemiS), hemiG: C(o.hemiG), hemiI: o.hemiI, liq: C(o.liq || 0x1a5a7a), spec: C(o.spec || 0x888888),
      cloud: C(o.cloud || 0x888888), win: C(o.win || 0xffcc77), fog: o.fog, exp: o.exp || 1.1, sharp: o.sharp || 600, stars: o.stars || 0
    };
  }
  function darker(A) {
    var k = function (c, m) { return c.clone().multiplyScalar(m); };
    return {
      top: k(A.top, 0.3), hor: k(A.hor, 0.4), sunCol: k(A.sunCol, 0.6), light: k(A.light, 0.7), lightI: A.lightI * 0.7, dir: A.dir.clone(),
      hemiS: k(A.hemiS, 0.6), hemiG: k(A.hemiG, 0.6), hemiI: A.hemiI * 0.8, liq: k(A.liq, 0.55), spec: k(A.spec, 0.7), cloud: k(A.cloud, 0.5),
      win: A.win.clone(), fog: A.fog * 1.3, exp: 1.05, sharp: A.sharp, stars: 0
    };
  }
  var DUSK = ENV({ top: 0x2a2f6b, hor: 0xff9a5c, sunCol: 0xffb070, light: 0xff8a4a, lightI: 1.45, dir: [-0.8, 0.2, -0.5], hemiS: 0xff9f7a, hemiG: 0x2b3a55, hemiI: 0.55, liq: 0x2d7f93, spec: 0xffc8a0, cloud: 0xffb08a, win: 0x9a6b3a, fog: 0.009, exp: 1.15, sharp: 600, stars: 0 });
  var NIGHT = ENV({ top: 0x040716, hor: 0x1a2458, sunCol: 0xcfd8ff, light: 0x8aa4ff, lightI: 0.85, dir: [-0.45, 0.62, -0.55], hemiS: 0x4a5c9c, hemiG: 0x0b1020, hemiI: 0.5, liq: 0x10304f, spec: 0xaecbff, cloud: 0x1c2550, win: 0xffcc77, fog: 0.012, exp: 1.1, sharp: 2600, stars: 1 });
  function caveEnv(top, hor, light, lightI, hemiS, hemiG, hemiI, fog, liq) {
    return ENV({ top: top, hor: hor, sunCol: 0x14100c, light: light, lightI: lightI, dir: [-0.35, 0.85, -0.4], hemiS: hemiS, hemiG: hemiG, hemiI: hemiI, liq: liq, spec: 0x99aabb, fog: fog, exp: 1.2, sharp: 3000 });
  }

  var TENT_DEF = [0x7a5a3a, 0x5a6a3a, 0x6a4a3a];
  var BIOMES = [
    { id: 'island', kind: 'island', title: 'Остров Заката', sub: 'Поверхность. Гоблины заняли остров.', dayL: 'Закат', nightL: 'Ночь',
      envA: DUSK, envB: NIGHT, floor: 0, rough: 0, wall: 0,
      pal: { bed: 0x293f43, wet: 0x827561, shore: 0xb9a17c, a: 0x655b3c, b: 0x534d37, rock: 0x777069, peak: 0xa49a86, rockAt: 3.0, peakAt: 4.8, road: 0x8e7152 },
      liquid: { color: 0x2d7f93, spec: 0xffc8a0, op: 0.86, emis: 0, level: 0, size: 600, seg: 130 },
      mote: { color: 0xfff1a8, n: 70, size: 0.5, h: [0.6, 3.1], rise: 0, op: [0.45, 1] },
      props: [['pine', 180], ['pine2', 40], ['autumn', 50], ['rock', 90], ['bush', 75], ['flower', 160]], rockCols: [0x77716b, 0x655e5a, 0x8c8173],
      cover: { kind: 'grass', n: 3900, cols: [0x827949, 0x6f7445, 0x9a7848, 0x595c3a, 0x9a693b] }, tent: TENT_DEF,
      gob: { name: 'Гоблин', boss: 'Вождь гоблинов', skin: 0x6fa33a, eye: 0xff3b2a, acc: 'none' },
      names: ['Тихая поляна', 'Грибная опушка', 'Заячья тропа', 'Старый колодец', 'Каменный круг', 'Дозорный холм', 'Волчий овраг', 'Заброшенная ферма', 'Туманная лощина', 'Западный берег'] },
    { id: 'mine', kind: 'cave', title: 'Верхняя шахта', sub: 'Деревянные крепи, ржавые рельсы и гоблины-шахтёры.', dayL: 'Лампы', nightL: 'Мрак',
      envA: caveEnv(0x120c08, 0x34200f, 0xffb070, 1.05, 0x9a7a52, 0x1a1008, 0.8, 0.014, 0x1a3a4a),
      floor: 1.9, rough: 1.8, wall: 10, hillN: 11,
      pal: { bed: 0x2a2018, wet: 0x4a3a2a, shore: 0x6b5b48, a: 0x6b5b48, b: 0x57493a, rock: 0x7a6c5e, peak: 0x9a8c7c, rockAt: 3.6, peakAt: 5.2, road: 0x9a8260 },
      liquid: null, mote: { color: 0xffd9a0, n: 60, size: 0.32, h: [0.5, 4], rise: 0, op: [0.4, 0.8] },
      props: [['timber', 34], ['crate', 28], ['ore', 26], ['stalag', 70], ['rock', 70]], rockCols: [0x6b6358, 0x7a6c5e, 0x5a5048],
      cover: { kind: 'pebble', n: 3600, cols: [0x5a5048, 0x6b6358, 0x4a423a] }, tent: [0x7a5a3a, 0x5a4a30, 0x6a4a3a],
      gob: { name: 'Гоблин-шахтёр', boss: 'Бригадир', skin: 0x8a9a3a, eye: 0xffd040, acc: 'helmet' },
      names: ['Штольня №1', 'Склад руды', 'Обвалившийся ствол', 'Подъёмник', 'Ржавые рельсы', 'Кузница гоблинов', 'Лампочный зал', 'Дальний забой', 'Насосная', 'Сердце шахты'] },
    { id: 'crystal', kind: 'cave', title: 'Хрустальные своды', sub: 'Синие кристаллы звенят от каждого шага.', dayL: 'Сияние', nightL: 'Тьма',
      envA: caveEnv(0x050818, 0x1a2a70, 0x8ac0ff, 0.62, 0x5a7aff, 0x0a1030, 0.62, 0.017, 0x2a58c8),
      floor: 1.8, rough: 2.0, wall: 10, hillN: 13,
      pal: { bed: 0x0a0f2a, wet: 0x1c2a6a, shore: 0x2a3a78, a: 0x1e2660, b: 0x161c48, rock: 0x343e86, peak: 0x7a8ae0, rockAt: 3.6, peakAt: 5.2, road: 0x5a6ee0 },
      liquid: { color: 0x2a58c8, spec: 0xc8e0ff, op: 0.86, emis: 0x1a3a9a, level: 0, size: 340, seg: 70, pools: 3 },
      mote: { color: 0x9ad0ff, n: 70, size: 0.4, h: [0.8, 5], rise: 0.1, op: [0.5, 1] },
      props: [['crystal', 95], ['stalag', 40], ['rock', 50]], crystalCols: [0x5aa8ff, 0xb06aff, 0x6ae8ff], rockCols: [0x343e86, 0x2a3270, 0x444e98],
      cover: { kind: 'blade', n: 3200, cols: [0x6ec6ff, 0x9a8aff, 0x58e0e0] }, tent: [0x4a5a8a, 0x3a4a78, 0x5a5a98],
      gob: { name: 'Кристальный гоблин', boss: 'Огранщик', skin: 0x58b8c8, eye: 0xffffff, acc: 'shards' },
      names: ['Зал эха', 'Звенящий грот', 'Радужный провал', 'Игольчатый мост', 'Гранёный зал', 'Призмы', 'Синий купол', 'Осколочный склон', 'Жила света', 'Сердце кристалла'] },
    { id: 'fungal', kind: 'cave', title: 'Споровый грот', sub: 'Огромные грибы светятся в тёплой темноте.', dayL: 'Свечение', nightL: 'Тьма',
      envA: caveEnv(0x03100c, 0x0c3a30, 0x7affd0, 0.6, 0x3affc0, 0x08141c, 0.7, 0.021, 0x1aa888),
      floor: 1.8, rough: 2.2, wall: 10, hillN: 14,
      pal: { bed: 0x08201a, wet: 0x143a30, shore: 0x1c4a3a, a: 0x153e36, b: 0x0e2e2a, rock: 0x2a3a46, peak: 0x5a7a8a, rockAt: 3.6, peakAt: 5.2, road: 0x2a7a6a },
      liquid: { color: 0x1aa888, spec: 0xaaffe8, op: 0.88, emis: 0x0a5a48, level: 0, size: 340, seg: 70, pools: 4 },
      mote: { color: 0xc8ff9a, n: 90, size: 0.34, h: [0.5, 4.5], rise: 0.25, op: [0.5, 1] },
      props: [['mushroom', 110], ['stalag', 26], ['rock', 40]], mushCols: [0xff5aa8, 0x2ad8b0, 0xa07aff, 0xffb84a], rockCols: [0x2a3a46, 0x22323e, 0x344654],
      cover: { kind: 'blade', n: 3400, cols: [0xff6ab4, 0x6affc0, 0xc86aff] }, tent: [0x6a4a8a, 0x4a6a5a, 0x8a4a6a],
      gob: { name: 'Грибной гоблин', boss: 'Спороносец', skin: 0x9a6ac8, eye: 0xc8ff5a, acc: 'cap' },
      names: ['Спорная поляна', 'Гнилой ствол', 'Шляпный лес', 'Липкая лощина', 'Мшистый грот', 'Мицелий', 'Зелёный провал', 'Туманный сад', 'Гнездо спор', 'Королевский гриб'] },
    { id: 'ice', kind: 'cave', title: 'Ледяные пещеры', sub: 'Мороз, иней и скользкие сосульки.', dayL: 'Блеск', nightL: 'Стужа',
      envA: ENV({ top: 0x050a2a, hor: 0x1e4088, sunCol: 0xdce8ff, light: 0xb8d4ff, lightI: 0.6, dir: [-0.4, 0.8, -0.4], hemiS: 0x7aa0e0, hemiG: 0x142848, hemiI: 0.5, liq: 0x3a8ad0, spec: 0xffffff, fog: 0.012, exp: 1.05, sharp: 3000, stars: 1 }),
      floor: 1.8, rough: 1.8, wall: 10, hillN: 12,
      pal: { bed: 0x1a3a5a, wet: 0x5a8ab8, shore: 0xb8d4ec, a: 0xb4d0ea, b: 0x94b8dc, rock: 0x6a8ab0, peak: 0xe6f2ff, rockAt: 3.6, peakAt: 5.0, road: 0x8ab4d8 },
      liquid: { color: 0x4a9ad0, spec: 0xffffff, op: 0.82, emis: 0, level: 0, size: 340, seg: 70, pools: 3 },
      mote: { color: 0xffffff, n: 110, size: 0.3, h: [0.5, 6], rise: -0.35, op: [0.55, 1] },
      props: [['icespike', 90], ['rock', 60], ['icecol', 24]], rockCols: [0xcfe4f2, 0xaac8e0, 0x8ab0d0],
      cover: { kind: 'shard', n: 3000, cols: [0xeaf6ff, 0xbfe2ff, 0x9ad0f0] }, tent: [0x5a7a9a, 0x7a9ab8, 0x4a6a8a],
      gob: { name: 'Ледяной гоблин', boss: 'Мороз', skin: 0x9ac8e8, eye: 0x2a6aff, acc: 'spikes' },
      names: ['Иней', 'Снежный карниз', 'Хрупкий мост', 'Замёрзший водопад', 'Зал сосулек', 'Метельный проход', 'Синий лёд', 'Мёртвое озеро', 'Белая могила', 'Ледяной трон'] },
    { id: 'lava', kind: 'cave', title: 'Огненные глубины', sub: 'Реки лавы и обугленные скалы.', dayL: 'Жар', nightL: 'Тлен',
      envA: caveEnv(0x140404, 0x6a1a08, 0xff6a2a, 0.5, 0xff5a20, 0x200804, 0.36, 0.019, 0xff5a14),
      floor: 2.0, rough: 2.0, wall: 10, hillN: 12,
      pal: { bed: 0x140806, wet: 0x4a1c0a, shore: 0x2c1e1c, a: 0x261a1a, b: 0x1c1214, rock: 0x362524, peak: 0x5a3e38, rockAt: 3.6, peakAt: 5.2, road: 0x6a4030 },
      liquid: { color: 0xff5a14, spec: 0xffc060, op: 0.97, emis: 0xff3a08, level: 0, size: 340, seg: 70, pools: 5 },
      mote: { color: 0xff9a3a, n: 80, size: 0.34, h: [0.5, 5], rise: 0.8, op: [0.6, 1] },
      props: [['obsidian', 70], ['rock', 70], ['stalag', 24]], rockCols: [0x3a2a28, 0x2a1c1a, 0x4a3430],
      cover: { kind: 'ember', n: 2600, cols: [0xff7a2a, 0xffb040, 0xff4a1a] }, tent: [0x5a2a1a, 0x4a2a22, 0x6a3a22],
      gob: { name: 'Магмовый гоблин', boss: 'Кузнец огня', skin: 0xc8452a, eye: 0xffe03a, acc: 'horns' },
      names: ['Пепельный склон', 'Лавовый брод', 'Кузня огня', 'Раскалённый мост', 'Дымная пещера', 'Угольный провал', 'Магмовый зал', 'Чёрная скала', 'Огненный зев', 'Горнило'] },
    { id: 'crypt', kind: 'cave', title: 'Склеп забытых', sub: 'Тихие залы, где гоблины-мертвецы не знают покоя.', dayL: 'Свечи', nightL: 'Тлен',
      envA: caveEnv(0x050a08, 0x1a3a34, 0x9affd0, 0.66, 0x5ac8a0, 0x0a1814, 0.72, 0.026, 0x2a6a58),
      floor: 1.8, rough: 1.3, wall: 10, hillN: 9,
      pal: { bed: 0x0a1410, wet: 0x24382c, shore: 0x4a5a4e, a: 0x4a5a4e, b: 0x3a4a40, rock: 0x5a6a60, peak: 0x8aa090, rockAt: 3.6, peakAt: 5.2, road: 0x6e7a62 },
      liquid: { color: 0x1a4a3a, spec: 0x88ffcc, op: 0.88, emis: 0x062a1c, level: 0, size: 340, seg: 70, pools: 2 },
      mote: { color: 0xaaffd8, n: 90, size: 0.42, h: [0.4, 2.2], rise: 0.05, op: [0.35, 0.9] },
      props: [['column', 38], ['columnB', 32], ['tomb', 110], ['stalag', 16], ['rock', 40]], rockCols: [0x5a6a60, 0x4a5a50, 0x6a7a70],
      cover: { kind: 'bone', n: 2600, cols: [0xd8d4c0, 0xc8c4b0] }, tent: [0x3a4a40, 0x2a3a34, 0x4a5a50],
      gob: { name: 'Гоблин-мертвец', boss: 'Некромант', skin: 0xd8d4c0, eye: 0x7affb0, acc: 'hood' },
      names: ['Врата склепа', 'Зал плит', 'Костяная галерея', 'Ряды саркофагов', 'Тихая часовня', 'Ржавая решётка', 'Крипта шёпотов', 'Склеп вождей', 'Погребальный зал', 'Последний покой'] },
    { id: 'flood', kind: 'cave', title: 'Затонувшие залы', sub: 'Вода по колено, светятся кораллы и древние колонны.', dayL: 'Свет глубин', nightL: 'Мрак',
      envA: caveEnv(0x063a4a, 0x1a8aa0, 0x9ae8ff, 1.15, 0x6ad0e8, 0x0a3048, 0.95, 0.015, 0x2a9ac0),
      floor: 1.5, rough: 2.0, wall: 10, hillN: 14, level: 0.85,
      pal: { bed: 0x0a2a34, wet: 0x1a5a62, shore: 0x3a6a6a, a: 0x3a6a6a, b: 0x2c5a5a, rock: 0x4a6a78, peak: 0x8ac0d0, rockAt: 3.6, peakAt: 5.2, road: 0x6a9a92 },
      liquid: { color: 0x2a9ac0, spec: 0xcaf8ff, op: 0.8, emis: 0x083a52, level: 0.85, size: 340, seg: 80, pools: 0 },
      mote: { color: 0xaaf0ff, n: 80, size: 0.32, h: [0.6, 5], rise: 0.45, op: [0.5, 1] },
      props: [['coral', 100], ['column', 26], ['columnB', 30], ['rock', 50]], coralCols: [0x58f0e0, 0xff7ab0, 0xffb85a], rockCols: [0x4a6a78, 0x3a5a68, 0x5a7a88],
      cover: { kind: 'blade', n: 3400, cols: [0x58f0e0, 0x7affb0, 0x6ab8ff] }, tent: [0x3a6a6a, 0x2a5a5a, 0x4a7a7a],
      gob: { name: 'Гоблин-утопленник', boss: 'Хозяин глубин', skin: 0x4a9a8a, eye: 0x9affff, acc: 'fin' },
      names: ['Затопленный вход', 'Колоннада', 'Рыбий зал', 'Коралловый риф', 'Тёмная заводь', 'Утонувший мост', 'Жемчужный грот', 'Водоворот', 'Подводный склад', 'Сердце глубин'] },
    { id: 'void', kind: 'cave', title: 'Бездна теней', sub: 'Здесь нет ни верха, ни низа, только тьма и обелиски.', dayL: 'Отблески', nightL: 'Пустота',
      envA: caveEnv(0x05010c, 0x1c0c34, 0xb88aff, 0.85, 0x7a4ad0, 0x0a0418, 0.75, 0.022, 0x2a1a5a),
      floor: 1.9, rough: 2.4, wall: 10, hillN: 15,
      pal: { bed: 0x0a0414, wet: 0x1c1034, shore: 0x2a2040, a: 0x2a2040, b: 0x201832, rock: 0x3a2a58, peak: 0x6a4aa0, rockAt: 3.6, peakAt: 5.2, road: 0x5a4a88 },
      liquid: { color: 0x2a1a5a, spec: 0xc8a0ff, op: 0.9, emis: 0x120a30, level: 0, size: 340, seg: 70, pools: 4 },
      mote: { color: 0xc87aff, n: 90, size: 0.36, h: [0.6, 6], rise: 0.2, op: [0.5, 1] },
      props: [['obelisk', 38], ['thorn', 90], ['rock', 40]], rockCols: [0x2a1e44, 0x3a2a58, 0x1e1634],
      cover: { kind: 'shard', n: 2800, cols: [0xa06aff, 0x6a4ad0, 0xff6ad0], glow: true }, tent: [0x3a2a58, 0x2a1e44, 0x4a3a68],
      gob: { name: 'Теневой гоблин', boss: 'Тёмный жрец', skin: 0x3a2a58, eye: 0xc87aff, acc: 'horns' },
      names: ['Край пустоты', 'Чёрные шипы', 'Зал теней', 'Парящий камень', 'Обелиск', 'Разлом', 'Лабиринт тьмы', 'Немой круг', 'Врата бездны', 'Престол тьмы'] },
    { id: 'treasure', kind: 'cave', title: 'Золотое сердце', sub: 'Сокровищница горы. Её охраняют лучшие гоблины.', dayL: 'Блеск', nightL: 'Тьма',
      envA: caveEnv(0x1a1004, 0x5a3c0c, 0xffd45a, 1.2, 0xffc060, 0x2a1a06, 0.95, 0.015, 0xa87a1a),
      floor: 1.9, rough: 1.7, wall: 10, hillN: 12,
      pal: { bed: 0x2a1c06, wet: 0x6a4a14, shore: 0x8a6a2a, a: 0x8a6a2a, b: 0x6a4e1e, rock: 0x7a5a2a, peak: 0xe0b84a, rockAt: 3.6, peakAt: 5.2, road: 0xc8a050 },
      liquid: { color: 0xa87a1a, spec: 0xfff0a0, op: 0.95, emis: 0x6a4a08, level: 0, size: 340, seg: 70, pools: 2 },
      mote: { color: 0xffe08a, n: 90, size: 0.36, h: [0.6, 5], rise: 0.15, op: [0.5, 1] },
      props: [['goldpile', 60], ['crystal', 36], ['column', 28], ['rock', 40]], crystalCols: [0xffd45a, 0xffb02a, 0xfff0a0], rockCols: [0x7a5a2a, 0x6a4e1e, 0x8a6a34],
      cover: { kind: 'ember', n: 2800, cols: [0xffd45a, 0xffe890, 0xffb02a] }, tent: [0x8a6a2a, 0x6a4e1e, 0x9a7a34],
      gob: { name: 'Золотой гоблин', boss: 'Хранитель казны', skin: 0xd8b040, eye: 0xff5a2a, acc: 'crown' },
      names: ['Монетная лощина', 'Золотая жила', 'Зал сокровищ', 'Серебряный ручей', 'Драгоценный склон', 'Сундучная', 'Хранилище', 'Золотой купол', 'Казна гоблинов', 'Сердце горы'] }
  ];

  /* ---------- 10 новых коротких локаций: 6 на поверхности и 4 в пещерах ---------- */
  function surf(o) {
    var env = ENV(o.env);
    return { id: o.id, kind: 'island', title: o.title, sub: o.sub, dayL: 'День', nightL: 'Ночь', envA: env, envB: darker(env), floor: 0, rough: 0, wall: 0,
      pal: o.pal, liquid: o.liquid, mote: o.mote, props: o.props, rockCols: o.rockCols || [0x8a8a92, 0x77777f, 0x9a9aa2], mushCols: o.mushCols, cover: o.cover, tent: o.tent, gob: o.gob, names: o.names };
  }
  BIOMES.push(
    surf({ id: 'bloom', title: 'Цветущая долина', sub: 'Мягкая трава, море цветов и тёплое солнце.',
      env: { top: 0x5a9ae8, hor: 0xffe0d0, sunCol: 0xfff0c8, light: 0xfff0d0, lightI: 0.95, dir: [-0.7, 0.62, -0.4], hemiS: 0xd8ecff, hemiG: 0x4a7a3a, hemiI: 0.42, liq: 0x4ab8c8, spec: 0xffffff, cloud: 0xffffff, fog: 0.007 },
      pal: { bed: 0x2c6a62, wet: 0xb8c090, shore: 0xeadca8, a: 0x6cbc4a, b: 0x58a840, rock: 0x9a9aa2, peak: 0xeeeef4, rockAt: 5.8, peakAt: 7.8, slopeK: 0.22, road: 0xc8b078 },
      liquid: { color: 0x4ab8c8, spec: 0xffffff, op: 0.85, emis: 0, level: 0, size: 600, seg: 110 },
      mote: { color: 0xfff0b0, n: 90, size: 0.45, h: [0.6, 3.6], rise: 0.05, op: [0.5, 1] },
      props: [['flower', 1300], ['bush', 90], ['sakura', 40], ['pine', 30], ['rock', 40]], cover: { kind: 'grass', n: 6200, cols: [0x6cc04a, 0x7ad050, 0x58a840, 0x84d85a] },
      tent: [0xd88a6a, 0xe0b04a, 0xc86a7a], gob: { name: 'Луговой гоблин', boss: 'Цветочный король', skin: 0x8acb4a, eye: 0xff5a9a, acc: 'none' },
      names: ['Ромашковый луг', 'Пчелиная поляна', 'Мостик через ручей', 'Холм тюльпанов', 'Тихий пруд', 'Ветряная мельница', 'Липовая аллея', 'Клеверная лощина', 'Радужный взгорок', 'Дальний сад'] }),
    surf({ id: 'sakura', title: 'Сакура-роща', sub: 'Розовые лепестки кружатся в вечернем свете.',
      env: { top: 0x3a2a6a, hor: 0xf0a8b8, sunCol: 0xfff0f0, light: 0xffd0dc, lightI: 0.92, dir: [-0.75, 0.3, -0.45], hemiS: 0xf0b8d8, hemiG: 0x3a2a5a, hemiI: 0.5, liq: 0x6a88c8, spec: 0xffe0f0, cloud: 0xf0b0c8, fog: 0.01, stars: 1 },
      pal: { bed: 0x3a4a78, wet: 0xc8b8a0, shore: 0xf0dcc8, a: 0x7ab868, b: 0x68a458, rock: 0x8a8498, peak: 0xf2eaf4, rockAt: 5.8, peakAt: 7.8, slopeK: 0.22, road: 0xd8b8a0 },
      liquid: { color: 0x5a98c8, spec: 0xffe0f0, op: 0.86, emis: 0, level: 0, size: 600, seg: 110 },
      mote: { color: 0xffc8dc, n: 120, size: 0.5, h: [0.6, 5], rise: -0.22, op: [0.55, 1] },
      props: [['sakura', 175], ['flower', 600], ['bush', 50], ['rock', 40]], cover: { kind: 'grass', n: 5400, cols: [0x78b866, 0x88c874, 0x66a456, 0x9ad07a] },
      tent: [0xe898b0, 0xd86a8a, 0xf0b8c8], gob: { name: 'Гоблин-сэнсэй', boss: 'Хозяин рощи', skin: 0x9ac060, eye: 0xff4a7a, acc: 'hood' },
      names: ['Арка тории', 'Лепестковый пруд', 'Каменные фонари', 'Старая пагода', 'Чайный домик', 'Мостик карпов', 'Тропа сакур', 'Тихий сад', 'Тёплый источник', 'Храм цветения'] }),
    surf({ id: 'desert', title: 'Золотые дюны', sub: 'Тёплый песок, кактусы и редкий оазис.',
      env: { top: 0x3a5aa8, hor: 0xf0b070, sunCol: 0xfff0c0, light: 0xffd89a, lightI: 1.2, dir: [-0.55, 0.75, -0.3], hemiS: 0xffe0b0, hemiG: 0x9a6a3a, hemiI: 0.5, liq: 0x2ab8b0, spec: 0xffffff, cloud: 0xfff0d8, fog: 0.007 },
      pal: { bed: 0x1a6a6a, wet: 0xd0b878, shore: 0xf0d890, a: 0xe6c282, b: 0xd8ae68, rock: 0xb08050, peak: 0xf0d8a8, rockAt: 5.8, peakAt: 7.8, slopeK: 0.22, road: 0xb89058 },
      liquid: { color: 0x2ab8b0, spec: 0xffffff, op: 0.88, emis: 0, level: 0, size: 600, seg: 110 },
      mote: { color: 0xffe0a0, n: 80, size: 0.34, h: [0.4, 2.6], rise: 0.04, op: [0.35, 0.8] },
      props: [['cactus', 90], ['rock', 90], ['column', 26], ['columnB', 18], ['deadtree', 24]], rockCols: [0xb08050, 0x9a6c40, 0xc89a62], cover: { kind: 'pebble', n: 2600, cols: [0xd8b472, 0xc8a05a, 0xe6c88a] },
      tent: [0xe0b070, 0xc88a4a, 0xf0d098], gob: { name: 'Песчаный гоблин', boss: 'Султан дюн', skin: 0xc8a050, eye: 0x4aa8ff, acc: 'hood' },
      names: ['Колодец караванов', 'Каменная арка', 'Тропа кактусов', 'Высокий бархан', 'Оазис', 'Выжженный лагерь', 'Развалины стелы', 'Ветреный гребень', 'Старый караван', 'Золотой гребень'] }),
    surf({ id: 'snowwood', title: 'Снежный лес', sub: 'Тихий снегопад и белые ели.',
      env: { top: 0x5a78a8, hor: 0xdce8f8, sunCol: 0xe8f0ff, light: 0xdce8ff, lightI: 0.95, dir: [-0.6, 0.5, -0.5], hemiS: 0xd0e0ff, hemiG: 0x6a80a0, hemiI: 0.55, liq: 0x6ab0d8, spec: 0xffffff, cloud: 0xe8f0ff, fog: 0.011 },
      pal: { bed: 0x2a5a80, wet: 0xa8c8e0, shore: 0xe4f0fa, a: 0xf2f7ff, b: 0xdce8f4, rock: 0x7a8aa0, peak: 0xffffff, rockAt: 5.8, peakAt: 7.8, slopeK: 0.22, road: 0xb8cce0 },
      liquid: { color: 0x6ab0d8, spec: 0xffffff, op: 0.82, emis: 0, level: 0, size: 600, seg: 110 },
      mote: { color: 0xffffff, n: 150, size: 0.34, h: [0.5, 6], rise: -0.4, op: [0.6, 1] },
      props: [['snowpine', 190], ['rock', 50], ['icespike', 20]], rockCols: [0x7a8aa0, 0x6a7a90, 0x8a9ab0], cover: { kind: 'pebble', n: 2200, cols: [0xffffff, 0xe8f2fc, 0xd4e4f4] },
      tent: [0x6a88b0, 0x8aa0c8, 0x5a78a0], gob: { name: 'Снежный гоблин', boss: 'Вьюжный князь', skin: 0xdce8f0, eye: 0x3a7aff, acc: 'spikes' },
      names: ['Заиндевелая опушка', 'Тропа зайцев', 'Замёрзший ручей', 'Хижина охотника', 'Белая поляна', 'Волчий след', 'Ледяной мостик', 'Метельный холм', 'Лунная прогалина', 'Зимний чертог'] }),
    surf({ id: 'swamp', title: 'Светлячковое болото', sub: 'Туман, коряги и тысячи огоньков.',
      env: { top: 0x2a3a4a, hor: 0x9aa870, sunCol: 0xd0e0a0, light: 0xd0e0a0, lightI: 1.15, dir: [-0.6, 0.45, -0.5], hemiS: 0xa0b880, hemiG: 0x2a3a2a, hemiI: 0.7, liq: 0x4a6a2a, spec: 0xd8f0a0, cloud: 0x9aa890, fog: 0.017 },
      pal: { bed: 0x1a2a1a, wet: 0x4a5a30, shore: 0x6a6a3a, a: 0x4a6a38, b: 0x3a5a30, rock: 0x6a6a58, peak: 0x9a9a80, rockAt: 5.8, peakAt: 7.8, slopeK: 0.22, road: 0x7a6a42 },
      liquid: { color: 0x3a5a2a, spec: 0xd8f0a0, op: 0.9, emis: 0, level: 0, size: 600, seg: 110 },
      mote: { color: 0xd0ff6a, n: 110, size: 0.4, h: [0.4, 3.2], rise: 0.1, op: [0.5, 1] },
      props: [['deadtree', 80], ['mushroom', 46], ['bush', 50], ['rock', 30]], mushCols: [0xc8e84a, 0x6affc0, 0xffd84a], cover: { kind: 'blade', n: 3400, cols: [0xd0ff6a, 0x9aff7a, 0x6affc0] },
      tent: [0x5a6a3a, 0x4a5a30, 0x6a7a42], gob: { name: 'Болотный гоблин', boss: 'Старая кочка', skin: 0x6a8a3a, eye: 0xffe03a, acc: 'cap' },
      names: ['Кривая гать', 'Гнилой пень', 'Огоньки', 'Тихая топь', 'Лягушачий остров', 'Мшистый брод', 'Туманный затон', 'Ведьмин круг', 'Тёмная заводь', 'Сердце топи'] }),
    surf({ id: 'maple', title: 'Осенняя роща', sub: 'Золотые клёны и падающие листья.',
      env: { top: 0xd0803a, hor: 0xffc878, sunCol: 0xffd890, light: 0xffb868, lightI: 1.0, dir: [-0.75, 0.4, -0.45], hemiS: 0xffd0a0, hemiG: 0x4a2a1a, hemiI: 0.45, liq: 0x4a8aa0, spec: 0xffd8a0, cloud: 0xffd0a0, fog: 0.009 },
      pal: { bed: 0x2a4a50, wet: 0xb89a68, shore: 0xe0c890, a: 0xb88a3a, b: 0xa0702e, rock: 0x8a7a6a, peak: 0xe0d0b8, rockAt: 5.8, peakAt: 7.8, slopeK: 0.22, road: 0xc8a068 },
      liquid: { color: 0x4a8aa0, spec: 0xffd8a0, op: 0.86, emis: 0, level: 0, size: 600, seg: 110 },
      mote: { color: 0xffa040, n: 120, size: 0.5, h: [0.6, 5], rise: -0.25, op: [0.55, 1] },
      props: [['maple', 160], ['pine', 24], ['bush', 60], ['rock', 50]], cover: { kind: 'grass', n: 5000, cols: [0xc89a3a, 0xd8a840, 0xb88030, 0xe0b850] },
      tent: [0xd8903a, 0xb86a2a, 0xe0b058], gob: { name: 'Лесной гоблин', boss: 'Король листопада', skin: 0x8a9a3a, eye: 0xff8a2a, acc: 'none' },
      names: ['Золотая просека', 'Грибная опушка', 'Тропа листьев', 'Ржавый мост', 'Охотничий домик', 'Поляна клёнов', 'Тихий пруд', 'Старый колодец', 'Дымный костёр', 'Осенний трон'] }),
    { id: 'amber', kind: 'cave', title: 'Янтарные копи', sub: 'Тёплый свет застывшей смолы.', dayL: 'Свет', nightL: 'Тьма',
      envA: caveEnv(0x1a0f02, 0x6a3c08, 0xffb040, 1.15, 0xffa840, 0x2a1604, 0.95, 0.014, 0xc8801a),
      floor: 1.9, rough: 1.8, wall: 10, hillN: 12,
      pal: { bed: 0x2a1604, wet: 0x6a4210, shore: 0x8a5a1c, a: 0x7a4e1c, b: 0x63401a, rock: 0x6a4a28, peak: 0xd89a3a, rockAt: 3.6, peakAt: 5.2, road: 0xb88438 },
      liquid: { color: 0xc8801a, spec: 0xffe0a0, op: 0.93, emis: 0x6a3a06, level: 0, size: 340, seg: 70, pools: 3 },
      mote: { color: 0xffd080, n: 90, size: 0.36, h: [0.6, 5], rise: 0.12, op: [0.5, 1] },
      props: [['crystal', 90], ['stalag', 34], ['ore', 22], ['rock', 40]], crystalCols: [0xffb020, 0xffd060, 0xff8a1a], rockCols: [0x6a4a28, 0x5a3e20, 0x7a5a34],
      cover: { kind: 'ember', n: 2800, cols: [0xffc040, 0xffa020, 0xffe080] }, tent: [0x8a5a2a, 0x6a4420, 0x9a6a34],
      gob: { name: 'Янтарный гоблин', boss: 'Смоляной владыка', skin: 0xd89a2a, eye: 0xffffff, acc: 'shards' },
      names: ['Смоляной вход', 'Золотая капля', 'Залитый зал', 'Мёд пещер', 'Застывший водопад', 'Янтарный купол', 'Тёплый тупик', 'Каплеуловитель', 'Сияющая жила', 'Сердце янтаря'] },
    { id: 'rainbow', kind: 'cave', title: 'Радужный грот', sub: 'Кристаллы всех цветов переливаются в темноте.', dayL: 'Сияние', nightL: 'Тьма',
      envA: caveEnv(0x0c0618, 0x2a1850, 0xf0b0ff, 1.05, 0xb08aff, 0x14082a, 0.95, 0.012, 0x6a3aba),
      floor: 1.8, rough: 2.0, wall: 10, hillN: 13,
      pal: { bed: 0x140a28, wet: 0x3a2a68, shore: 0x4a3a78, a: 0x4a3a78, b: 0x3a2e66, rock: 0x6a5a96, peak: 0xc8b8f0, rockAt: 3.6, peakAt: 5.2, road: 0x8a78c8 },
      liquid: { color: 0x6a3aba, spec: 0xffd0ff, op: 0.85, emis: 0x2a1060, level: 0, size: 340, seg: 70, pools: 3 },
      mote: { color: 0xffd0ff, n: 100, size: 0.38, h: [0.8, 5], rise: 0.18, op: [0.5, 1] },
      props: [['crystal', 110], ['stalag', 20], ['rock', 40]], crystalCols: [0xff8ad0, 0x8ad0ff, 0xa0ff8a, 0xffe08a, 0xc08aff], rockCols: [0x6a5a96, 0x5a4a86, 0x7a6aa6],
      cover: { kind: 'blade', n: 3400, cols: [0xff8ad0, 0x8ad0ff, 0xa0ff8a, 0xc08aff] }, tent: [0x6a5aa8, 0x8a5aa8, 0x5a6aa8],
      gob: { name: 'Радужный гоблин', boss: 'Призма', skin: 0xc88aff, eye: 0xffffff, acc: 'shards' },
      names: ['Вход в радугу', 'Розовая галерея', 'Зал бликов', 'Хрустальный мост', 'Голубая нора', 'Салатовый зал', 'Тихая искра', 'Цветной купол', 'Свет без источника', 'Сердце радуги'] },
    { id: 'garden', kind: 'cave', title: 'Светящийся сад', sub: 'Подземные цветы, грибы и тихие огоньки.', dayL: 'Свечение', nightL: 'Тьма',
      envA: caveEnv(0x02120c, 0x0a3a2a, 0x7affc0, 1.0, 0x4ad0a0, 0x04140e, 0.9, 0.016, 0x1a9a7a),
      floor: 1.8, rough: 1.9, wall: 10, hillN: 13,
      pal: { bed: 0x06201a, wet: 0x1a5a48, shore: 0x2a6a52, a: 0x2e6a4a, b: 0x245a42, rock: 0x4a7a66, peak: 0x9ad8c0, rockAt: 3.6, peakAt: 5.2, road: 0x6ab8a0 },
      liquid: { color: 0x1a9a7a, spec: 0xb8ffe8, op: 0.86, emis: 0x06503a, level: 0, size: 340, seg: 70, pools: 4 },
      mote: { color: 0xb8ffd0, n: 110, size: 0.36, h: [0.5, 4.5], rise: 0.25, op: [0.5, 1] },
      props: [['mushroom', 70], ['coral', 50], ['flower', 400], ['rock', 30]], mushCols: [0x4affd0, 0xa0ff4a, 0x4ab8ff], coralCols: [0x58f0c0, 0x8aff7a, 0x6ad0ff], rockCols: [0x4a7a66, 0x3a6a56, 0x5a8a76],
      cover: { kind: 'blade', n: 3600, cols: [0x58f0c0, 0x8aff7a, 0x6ad0ff] }, tent: [0x2a6a52, 0x3a7a5a, 0x1a5a48],
      gob: { name: 'Садовый гоблин', boss: 'Хранитель сада', skin: 0x58c8a0, eye: 0xffffa0, acc: 'cap' },
      names: ['Ночная калитка', 'Грибная аллея', 'Светлая поляна', 'Пруд огней', 'Сад кораллов', 'Тихая оранжерея', 'Лепестковый зал', 'Мшистая арка', 'Круг света', 'Сердце сада'] },
    { id: 'titan', kind: 'cave', title: 'Руины титанов', sub: 'Колонны и плиты исполинов, забытых людьми.', dayL: 'Лучи', nightL: 'Тьма',
      envA: caveEnv(0x07090e, 0x232c3a, 0xb0c8e8, 1.0, 0x8aa0c8, 0x0a0e14, 0.85, 0.017, 0x2a4a6a),
      floor: 1.8, rough: 1.4, wall: 10, hillN: 10,
      pal: { bed: 0x0c1018, wet: 0x2a3444, shore: 0x4a5668, a: 0x4a5668, b: 0x3a4658, rock: 0x6a7688, peak: 0xaab6c8, rockAt: 3.6, peakAt: 5.2, road: 0x7a88a0 },
      liquid: { color: 0x2a4a6a, spec: 0xc0d8ff, op: 0.85, emis: 0x0a1a2e, level: 0, size: 340, seg: 70, pools: 2 },
      mote: { color: 0xc0d8ff, n: 70, size: 0.34, h: [0.6, 4], rise: 0.1, op: [0.4, 0.9] },
      props: [['column', 62], ['columnB', 52], ['tomb', 28], ['rock', 50]], rockCols: [0x6a7688, 0x5a6678, 0x7a8698],
      cover: { kind: 'pebble', n: 2600, cols: [0x5a6678, 0x6a7688, 0x4a5668] }, tent: [0x4a5668, 0x3a4658, 0x5a6678],
      gob: { name: 'Каменный гоблин', boss: 'Страж титанов', skin: 0x8a98a8, eye: 0x7ad0ff, acc: 'horns' },
      names: ['Разбитые ступени', 'Колонный зал', 'Упавший исполин', 'Плиты предков', 'Лестница в небо', 'Тихий атриум', 'Барельеф', 'Осколок короны', 'Врата титанов', 'Престол исполина'] }
  );

  BIOMES.push(
    surf({ id: 'sky', title: 'Небесные острова', sub: 'Парящие острова, облака и тёплый рассвет.',
      env: { top: 0x4a7ae0, hor: 0xffe8c8, sunCol: 0xfffbe8, light: 0xfff0d0, lightI: 1.1, dir: [-0.5, 0.7, -0.4], hemiS: 0xe0f0ff, hemiG: 0x9ac0e8, hemiI: 0.6, liq: 0xf2f8ff, spec: 0xffffff, cloud: 0xffffff, fog: 0.006 },
      pal: { bed: 0xb8d8f4, wet: 0xdcecf8, shore: 0xf0f8ff, a: 0x6cc058, b: 0x58a84a, rock: 0x8a6a46, peak: 0xe8dcc8, rockAt: 5.8, peakAt: 7.8, slopeK: 0.22, road: 0xe0d4b0 },
      liquid: { color: 0xf2f8ff, spec: 0xffffff, op: 0.93, emis: 0x9ab8d8, level: 0, size: 600, seg: 110 },
      mote: { color: 0xffffff, n: 90, size: 0.5, h: [0.8, 6], rise: 0.12, op: [0.5, 1] },
      props: [['bush', 80], ['flower', 420], ['pine', 40], ['sakura', 18], ['rock', 50]], rockCols: [0x8a6a46, 0x7a5a3a, 0x9a7a52], cover: { kind: 'grass', n: 5600, cols: [0x6cc058, 0x7ad064, 0x58a84a, 0x88d870] },
      tent: [0xe0c890, 0xd8a870, 0xf0d8b0], gob: { name: 'Небесный гоблин', boss: 'Страж облаков', skin: 0x9ad0e8, eye: 0xffd24a, acc: 'hood' },
      names: ['Висячий мост', 'Облачная тропа', 'Водопад в пустоту', 'Белый маяк', 'Тихий причал', 'Ветряная башня', 'Парящий сад', 'Золотой уступ', 'Край неба', 'Рассветный шпиль'] })
  );
  BIOMES.forEach(function (b) { if (!b.envB) b.envB = darker(b.envA); });
  /* ---------- генератор локаций: после 20-го уровня — вариации с другим оттенком, составом и названием ---------- */
  var COLK = { top: 1, hor: 1, sunCol: 1, light: 1, hemiS: 1, hemiG: 1, liq: 1, spec: 1, cloud: 1, bed: 1, wet: 1, shore: 1, a: 1, b: 1, rock: 1, peak: 1, road: 1, color: 1, skin: 1, eye: 1 };
  var COLA = { rockCols: 1, crystalCols: 1, mushCols: 1, coralCols: 1, cols: 1, tent: 1 };
  var GEN_A = ['Предел', 'Рубеж', 'Грань', 'Завеса', 'Очаг', 'Врата', 'Тропа', 'Чертог'];
  var GEN_B = ['Алого Ветра', 'Тихих Звёзд', 'Забытых Королей', 'Серебряных Туманов', 'Спящих Драконов', 'Медных Колоколов', 'Лунных Волков', 'Седого Пепла', 'Хрустальных Рек', 'Тёмных Пчёл', 'Золотых Журавлей', 'Последнего Света', 'Шёпота Корней', 'Дальних Бурь', 'Янтарных Теней', 'Звонкого Льда'];
  var genCache = {}, genKeys = [];
  function hueSh(hex, dh, ds, dl) { var c = new THREE.Color(hex), o = {}; c.getHSL(o); c.setHSL((o.h + dh + 1) % 1, Math.max(0, Math.min(1, o.s * ds)), Math.max(0.03, Math.min(0.97, o.l * dl))); return c.getHex(); }
  function shiftTree(o, dh, ds, dl, key) {
    if (Array.isArray(o)) return o.map(function (v) { return typeof v === 'number' && COLA[key] ? hueSh(v, dh, ds, dl) : (typeof v === 'object' ? shiftTree(v, dh, ds, dl, key) : v); });
    if (o && typeof o === 'object') { var r = {}; for (var k in o) { var v = o[k]; r[k] = typeof v === 'number' ? (COLK[k] ? hueSh(v, dh, ds, dl) : v) : (v && typeof v === 'object' ? shiftTree(v, dh, ds, dl, k) : v); } return r; }
    return o;
  }
  function genBiome(depth) {
    var idx = (depth - 1) % BIOMES.length, base = BIOMES[idx], seed = depth * 9301 + 49297;
    function rr() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
    var dh = (rr() - 0.5) * 0.5, ds = 0.85 + rr() * 0.3, dl = 0.92 + rr() * 0.16;
    var b = {}; for (var k in base) b[k] = base[k];
    ['envA', 'envB'].forEach(function (f) { var e = base[f], r = {}; for (var k in e) { var v = e[k]; if (v && v.isColor) { var o = {}; v.getHSL(o); r[k] = new THREE.Color().setHSL((o.h + dh + 1) % 1, Math.max(0, Math.min(1, o.s * ds)), Math.max(0, Math.min(1, o.l * dl))); } else r[k] = v && v.isVector3 ? v.clone() : v; } b[f] = r; });
    ['pal', 'liquid', 'mote', 'gob'].forEach(function (f) { if (base[f]) b[f] = shiftTree(base[f], dh, ds, dl, f); });
    ['rockCols', 'crystalCols', 'mushCols', 'coralCols', 'tent'].forEach(function (f) { if (base[f]) b[f] = shiftTree(base[f], dh, ds, dl, f); });
    if (base.cover) b.cover = shiftTree(base.cover, dh, ds, dl, 'cover');
    if (base.props) b.props = base.props.map(function (p) { return [p[0], Math.max(4, Math.round(p[1] * (0.7 + rr() * 0.6)))]; });
    b.title = base.title + ' · ' + GEN_A[Math.floor(rr() * GEN_A.length)] + ' ' + GEN_B[Math.floor(rr() * GEN_B.length)];
    return b;
  }
  function biomeFor(depth) {
    if (depth <= BIOMES.length) return BIOMES[depth - 1];
    if (genCache[depth]) return genCache[depth];
    var b = genBiome(depth); genCache[depth] = b; genKeys.push(depth); if (genKeys.length > 40) delete genCache[genKeys.shift()];
    return b;
  }

  /* ---------- баланс: уровень врагов на глубине и в месте ---------- */
  function campCount(d) { return Math.min(10, 7 + Math.floor(d / 4)); }
  function enemyLvl(d, i) { return Math.max(1, Math.round(1 + 1.35 * (d - 1) + 0.45 * i)); }
  function easeAt(d, i, n) { return d >= 3 ? 1 : d === 1 ? 0.5 + 0.5 * i / Math.max(1, n - 1) : 0.8 + 0.2 * i / Math.max(1, n - 1); }
  function gobHp(l) { return 20 + 40 * l + 1.2 * l * l; }
  function gobDmg(l) { return 3 + 0.95 * l; }
  function dropPower(d, i) { return Math.max(0, Math.round(1 + (d - 1) + 0.25 * i + (Math.random() * 2 - 1) * (1 + d * 0.08))); }

  /* ---------- параметры текущего уровня и поверхность ---------- */
  var P = { b: BIOMES[0], nx: 0, nz: 0, hills: [], pools: [], plats: [], hub: { x: 4, z: -2 }, mine: null, portal: null, roads: [], walkMin: 0.5, dock: null, depth: 1 };
  var obstacles = [], pgrid = {};
  function addObs(x, z, r) { obstacles.push([x, z, r]); }
  function pushOut(o, r) {
    for (var i = 0; i < obstacles.length; i++) {
      var ob = obstacles[i], dx = o.x - ob[0], dz = o.z - ob[1], m = ob[2] + r;
      if (dx > m || dx < -m || dz > m || dz < -m) continue;
      var d = Math.hypot(dx, dz);
      if (d < m && d > 0.0001) { o.x = ob[0] + dx / d * m; o.z = ob[1] + dz / d * m; }
    }
  }
  var RELIEF = { isl: 0.5, rough: 0.55, wall: 0.4, hill: 0.45, pool: 0.65 };
  function hRaw(x, z) {
    if (P.world && window.__worldH) return window.__worldH(x + P.ox, z + P.oz);
    var b = P.b, y, r = Math.hypot(x, z), i, h, dx, dz, d2;
    if (b.kind === 'island') {
      var d = r / 76;
      y = 3.2 * (1 - d * d) - 0.7 + (fbm(x * 0.05 + P.nx, z * 0.05 + P.nz) - 0.5) * 3.6 * RELIEF.isl * (0.35 + Math.min(d, 1));
    } else {
      var edge = Math.max(Math.abs(x), Math.abs(z)) / HALF;
      var rn = edge * 0.55 + (r / (HALF * 1.2)) * 0.45 + (fbm(x * 0.022 + P.nx, z * 0.022 + P.nz) - 0.5) * 0.2;
      y = b.floor + (fbm(x * 0.07 + P.nx, z * 0.07 + P.nz) - 0.5) * b.rough * RELIEF.rough + b.wall * RELIEF.wall * sstep(0.62, 0.86, rn);
    }
    for (i = 0; i < P.hills.length; i++) { h = P.hills[i]; dx = x - h.x; dz = z - h.z; d2 = dx * dx + dz * dz; if (d2 < h.s * 9) y += h.a * RELIEF.hill * Math.exp(-d2 / h.s); }
    for (i = 0; i < P.pools.length; i++) { h = P.pools[i]; dx = x - h.x; dz = z - h.z; d2 = dx * dx + dz * dz; if (d2 < h.s * 9) y -= h.a * RELIEF.pool * Math.exp(-d2 / h.s); }
    for (i = 0; i < P.plats.length; i++) { h = P.plats[i]; dx = x - h.x; dz = z - h.z; d2 = dx * dx + dz * dz; if (d2 < h.r1 * h.r1) y += (h.y - y) * sstep(h.r1, h.r0, Math.sqrt(d2)); }
    return y;
  }
  var H = hRaw, HG = null, GN = 0, GS = 0.5;
  function buildHeightGrid() {
    GN = Math.round(HALF * 2 / GS); HG = new Float32Array((GN + 1) * (GN + 1));
    for (var iz = 0; iz <= GN; iz++) for (var ix = 0; ix <= GN; ix++) HG[iz * (GN + 1) + ix] = hRaw(-HALF + ix * GS, -HALF + iz * GS);
    H = function (x, z) {
      var fx = (x + HALF) / GS, fz = (z + HALF) / GS;
      if (fx < 0) fx = 0; else if (fx > GN - 0.001) fx = GN - 0.001;
      if (fz < 0) fz = 0; else if (fz > GN - 0.001) fz = GN - 0.001;
      var ix = fx | 0, iz = fz | 0, tx = fx - ix, tz = fz - iz, i0 = iz * (GN + 1) + ix, i1 = i0 + GN + 1;
      return (HG[i0] * (1 - tx) + HG[i0 + 1] * tx) * (1 - tz) + (HG[i1] * (1 - tx) + HG[i1 + 1] * tx) * tz;
    };
  }
  function slopeAt(x, z) { return Math.max(Math.abs(H(x + 0.5, z) - H(x - 0.5, z)), Math.abs(H(x, z + 0.5) - H(x, z - 0.5))); }
  var BF = { water: false, fly: false, phase: false }, ctxP = false;
  function canStand(x, z) {
    if (ctxP && (BF.water || BF.fly || BF.phase)) {
      if (Math.abs(x) >= HALF - 1 || Math.abs(z) >= HALF - 1) return false;
      if (BF.fly || BF.phase) return true;
      var h2 = H(x, z); return h2 < 7.5 && slopeAt(x, z) < 1.55;
    }
    return canStand0(x, z);
  }
  function hAt0(x, z) {
    var G = P.HG0; if (!G) return H(x, z);
    var fx = (x + HALF) / GS, fz = (z + HALF) / GS;
    if (fx < 0) fx = 0; else if (fx > GN - 0.001) fx = GN - 0.001;
    if (fz < 0) fz = 0; else if (fz > GN - 0.001) fz = GN - 0.001;
    var ix = fx | 0, iz = fz | 0, tx = fx - ix, tz = fz - iz, i0 = iz * (GN + 1) + ix, i1 = i0 + GN + 1;
    return (G[i0] * (1 - tx) + G[i0 + 1] * tx) * (1 - tz) + (G[i1] * (1 - tx) + G[i1 + 1] * tx) * tz;
  }
  function canStand0(x, z) { var h = hAt0(x, z); return h > (P.wadeMin !== undefined ? P.wadeMin : P.walkMin) && h < 7.5 && Math.abs(x) < HALF - 1 && Math.abs(z) < HALF - 1 && slopeAt(x, z) < 1.55; }

  /* ---------- дороги и расстановка ---------- */
  function segDist(px, pz, a, b) {
    var dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz, t = l2 > 0 ? ((px - a.x) * dx + (pz - a.z) * dz) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(px - (a.x + dx * t), pz - (a.z + dz * t));
  }
  function roadDist(x, z) { var m = 1e9; for (var i = 0; i < P.roads.length; i++) { var d = segDist(x, z, P.roads[i][0], P.roads[i][1]); if (d < m) m = d; } return m; }
  function nearDock(x, z) {
    var d = P.dock; if (!d) return false;
    return Math.abs((x - d.x0) * d.dz - (z - d.z0) * d.dx) < 2.6 && ((x - d.x0) * d.dx + (z - d.z0) * d.dz) > -3;
  }
  function nearAnyCamp(x, z, d) { for (var i = 0; i < P.sites.length; i++) if (Math.hypot(P.sites[i].x - x, P.sites[i].z - z) < d) return true; return false; }
  function reserveFree(x, z, gap, roadW) {
    if (Math.hypot(x - P.hub.x, z - P.hub.z) < 9) return false;
    if (P.mine && Math.hypot(x - P.mine.x, z - P.mine.z) < 8.5) return false;
    if (P.portal && Math.hypot(x - P.portal.x, z - P.portal.z) < 7.5) return false;
    if (P.altar && Math.hypot(x - P.altar.x, z - P.altar.z) < 10.5) return false;
    if (nearAnyCamp(x, z, 6.8) || nearDock(x, z) || roadDist(x, z) < roadW) return false;
    var gx = Math.floor(x / 4), gz = Math.floor(z / 4), dx, dz, cell, k;
    for (dx = -1; dx <= 1; dx++) for (dz = -1; dz <= 1; dz++) {
      cell = pgrid[(gx + dx) + ',' + (gz + dz)];
      if (cell) for (k = 0; k < cell.length; k++) if (Math.hypot(cell[k][0] - x, cell[k][1] - z) < Math.max(gap, cell[k][2])) return false;
    }
    return true;
  }
  function reserve(x, z, gap) { var key = Math.floor(x / 4) + ',' + Math.floor(z / 4); (pgrid[key] = pgrid[key] || []).push([x, z, gap]); }


// ===== world =====
// Декорации, рельеф, лагеря, шахта и порталы. Высота поверхности связана с движением.
  /* ================= ПРЕДМЕТЫ ОКРУЖЕНИЯ: всё на инстансах ================= */
  var worldRoot = null, worldDisposables = [];
  function gGeo(g, a) {
    if (g === 'cyl') return new THREE.CylinderGeometry(a[0], a[1], a[2], a[3] || 6);
    if (g === 'cone') return new THREE.ConeGeometry(a[0], a[1], a[2] || 6);
    if (g === 'ico') return new THREE.IcosahedronGeometry(a[0], a[1] || 0);
    if (g === 'oct') return new THREE.OctahedronGeometry(a[0], 0);
    if (g === 'dod') return new THREE.DodecahedronGeometry(a[0], 0);
    if (g === 'box') return new THREE.BoxGeometry(a[0], a[1], a[2]);
    return new THREE.TorusGeometry(a[0], a[1], 5, a[2] || 10);
  }
  var STONE = [0x6a6a72, 0x5a5a62, 0x7a7a82];
  var PK = {
    pine: function () { var pc = [0x263e2f, 0x304b38, 0x35513a]; return { s: [0.95, 1.85], gap: 3.6, obs: 0.5, hr: [0.95, 3.5], sl: 0.8, dens: 0.42, parts: [
      { g: 'cyl', a: [0.14, 0.23, 1.25, 7], y: 0.59, col: [0x493729] }, { g: 'cone', a: [1.17, 1.15, 9], y: 1.20, col: pc }, { g: 'cone', a: [1.05, 1.18, 9], y: 1.77, col: pc, ci: 1 }, { g: 'cone', a: [0.88, 1.13, 9], y: 2.30, col: pc, ci: 2 }, { g: 'cone', a: [0.68, 0.98, 9], y: 2.80, col: pc }] }; },
    autumn: function () { return { s: [0.85, 1.6], gap: 3.8, obs: 0.5, hr: [0.95, 3.5], sl: 0.8, dens: 0.5, parts: [
      { g: 'cyl', a: [0.13, 0.22, 1.35, 7], y: 0.62, col: [0x493729] }, { g: 'ico', a: [0.74, 1], x: -0.36, y: 1.55, col: [0xa7532c, 0xc17432, 0x9d602c] }, { g: 'ico', a: [0.72, 1], x: 0.42, y: 1.67, col: [0xd08b39, 0x9f4b29, 0xbb6a2c] }, { g: 'ico', a: [0.66, 1], y: 2.13, col: [0xb3652b, 0xc98b39, 0x985029] }] }; },
    rock: function (c) { return { s: [0.35, 1.3], gap: 2.4, obs: 0.8, obsMin: 0.7, hr: [-0.2, 5.5], sl: 1.0, parts: [{ g: 'dod', a: [1], y: 0.2, sy: 0.65, col: c, rz: 0.4, rx: 0.3 }] }; },
    stalag: function (c) { return { s: [0.7, 2.0], gap: 3.2, obs: 0.55, hr: [1, 5.2], sl: 0.9, parts: [{ g: 'cone', a: [0.6, 3.0, 5], y: 1.4, col: c, sx: 0.8, sz: 0.8 }] }; },
    timber: function () { return { s: [0.9, 1.25], gap: 4.8, obs: 0, obsList: [[-1.15, 0, 0.3], [1.15, 0, 0.3]], hr: [1, 4.5], sl: 0.6, parts: [
      { g: 'cyl', a: [0.14, 0.17, 3.0, 6], x: -1.15, y: 1.5, col: [0x6e4528] }, { g: 'cyl', a: [0.14, 0.17, 3.0, 6], x: 1.15, y: 1.5, col: [0x6e4528] }, { g: 'box', a: [2.7, 0.22, 0.26], y: 3.05, col: [0x7a4e2e, 0x6e4528] }] }; },
    crate: function () { return { s: [0.8, 1.2], gap: 3.2, obs: 0.55, hr: [1, 4.5], sl: 0.5, parts: [{ g: 'box', a: [0.8, 0.7, 0.8], y: 0.35, col: [0x7a4e2e, 0x6e4528, 0x8a5a34] }, { g: 'box', a: [0.5, 0.45, 0.5], x: 0.1, y: 0.92, col: [0x6e4528], ry: 0.5 }] }; },
    ore: function () { return { s: [0.7, 1.4], gap: 3.2, obs: 0.6, hr: [1, 4.5], sl: 0.7, parts: [{ g: 'dod', a: [0.6], y: 0.28, sy: 0.7, col: [0x5a5048] }, { g: 'oct', a: [0.2], x: 0.2, z: 0.1, y: 0.62, sy: 1.5, col: [0xffa24a, 0xffc060, 0xff8a2a], glow: true }] }; },
    crystal: function (c) { return { s: [0.8, 1.9], gap: 3.4, obs: 0.6, hr: [1, 5.2], sl: 0.9, parts: [
      { g: 'oct', a: [0.38], y: 0.8, sy: 2.4, col: c, glow: true }, { g: 'oct', a: [0.26], x: 0.45, z: 0.2, y: 0.5, sy: 1.9, rz: 0.35, col: c, glow: true, ci: 1 }, { g: 'oct', a: [0.22], x: -0.4, z: -0.15, y: 0.45, sy: 1.7, rz: -0.4, col: c, glow: true, ci: 2 }] }; },
    mushroom: function (c) { return { s: [0.8, 2.4], gap: 3.8, obs: 0.45, hr: [1, 5.0], sl: 0.9, parts: [
      { g: 'cyl', a: [0.13, 0.2, 1.3, 6], y: 0.65, col: [0xe8dcc0, 0xd8c8b0] }, { g: 'ico', a: [0.9, 1], y: 1.4, sy: 0.5, col: c, glow: true }] }; },
    icespike: function () { return { s: [0.7, 2.0], gap: 3.0, obs: 0.5, hr: [1, 5.2], sl: 0.9, parts: [{ g: 'cone', a: [0.5, 3.2, 5], y: 1.6, col: [0xcfe8ff, 0xaad4f2, 0xe8f6ff], r: 0.15, m: 0.2 }] }; },
    icecol: function () { return { s: [0.9, 1.4], gap: 4.0, obs: 0.6, hr: [1, 5.0], sl: 0.8, parts: [{ g: 'cyl', a: [0.5, 0.65, 3.4, 7], y: 1.7, col: [0xbfdcf2, 0xa8cce8], r: 0.15, m: 0.2 }, { g: 'cone', a: [0.5, 0.9, 7], y: 3.8, col: [0xeaf6ff] }] }; },
    obsidian: function () { return { s: [0.8, 1.8], gap: 3.2, obs: 0.55, hr: [1, 5.2], sl: 0.9, parts: [{ g: 'cone', a: [0.55, 3.4, 4], y: 1.7, col: [0x1e1620, 0x2a1c28, 0x2a2030], r: 0.3, m: 0.3 }, { g: 'cone', a: [0.18, 0.9, 4], y: 3.7, col: [0xff7a2a, 0xffb040], glow: true }] }; },
    column: function (c) { return { s: [0.8, 1.2], gap: 4.2, obs: 0.65, hr: [1, 5.0], sl: 0.7, parts: [{ g: 'cyl', a: [0.5, 0.55, 3.2, 8], y: 1.6, col: c }, { g: 'box', a: [1.25, 0.28, 1.25], y: 3.3, col: c, ci: 1 }] }; },
    columnB: function (c) { return { s: [0.8, 1.3], gap: 3.4, obs: 0.6, hr: [1, 5.0], sl: 0.8, parts: [{ g: 'cyl', a: [0.5, 0.58, 1.5, 8], y: 0.7, col: c, rz: 0.08 }, { g: 'dod', a: [0.4], x: 0.9, z: 0.4, y: 0.2, sy: 0.6, col: c }] }; },
    tomb: function () { return { s: [0.8, 1.2], gap: 2.6, obs: 0.4, hr: [1, 5.0], sl: 0.6, parts: [{ g: 'box', a: [0.7, 1.1, 0.22], y: 0.5, col: [0x7a8a80, 0x6a7a70, 0x8a9a90], rz: 0.1, rx: 0.1 }] }; },
    coral: function (c) { return { s: [0.9, 1.8], gap: 3.0, obs: 0.35, hr: [1, 5.0], sl: 0.9, parts: [
      { g: 'cone', a: [0.22, 2.0, 5], y: 1.0, rz: 0.2, col: c, glow: true }, { g: 'cone', a: [0.18, 1.6, 5], x: 0.35, y: 0.8, rz: -0.3, col: c, glow: true, ci: 1 }, { g: 'cone', a: [0.2, 1.3, 5], x: -0.3, z: 0.2, y: 0.65, rx: 0.3, col: c, glow: true, ci: 2 }] }; },
    obelisk: function () { return { s: [0.8, 1.5], gap: 5.0, obs: 0.7, hr: [1, 5.0], sl: 0.7, parts: [{ g: 'cone', a: [0.7, 5.0, 4], y: 2.5, col: [0x2a1e44, 0x3a2a58], r: 0.3, m: 0.3 }, { g: 'oct', a: [0.26], y: 5.7, col: [0xc87aff, 0xff6ad0], glow: true }] }; },
    thorn: function () { return { s: [0.8, 1.6], gap: 2.6, obs: 0.3, hr: [1, 5.0], sl: 0.9, parts: [{ g: 'cone', a: [0.25, 2.2, 4], y: 1.1, rz: 0.15, col: [0x1e1634, 0x2a1e44] }, { g: 'cone', a: [0.2, 1.6, 4], x: 0.35, y: 0.8, rz: -0.25, col: [0x2a1e44, 0x3a2a58] }] }; },
    goldpile: function () { return { s: [0.8, 1.8], gap: 3.4, obs: 0.65, hr: [1, 5.0], sl: 0.8, parts: [
      { g: 'dod', a: [0.9], y: 0.4, sy: 0.5, col: [0xd8a830, 0xe8b840, 0xc89a3c], r: 0.35, m: 0.6 }, { g: 'dod', a: [0.5], x: 0.55, z: -0.3, y: 0.3, sy: 0.55, col: [0xe8b840, 0xd8a830], r: 0.35, m: 0.6 }, { g: 'tor', a: [0.34, 0.07, 10], y: 0.9, rx: 1.4, col: [0xffe08a, 0xfff0a0], glow: true }] }; }
  };
  PK.flower = function () { return { s: [1.1, 1.9], gap: 1.1, obs: 0, hr: [0.95, 3.0], sl: 0.6, parts: [
    { g: 'cyl', a: [0.02, 0.02, 0.4, 4], y: 0.2, col: [0x3f8a3a] }, { g: 'ico', a: [0.11, 0], y: 0.43, col: [0xf2d24a, 0xf06a8a, 0xffffff, 0x9a7af0, 0xff9a4a] },
    { g: 'cyl', a: [0.02, 0.02, 0.3, 4], x: 0.2, z: 0.1, y: 0.15, col: [0x3f8a3a] }, { g: 'ico', a: [0.09, 0], x: 0.2, z: 0.1, y: 0.32, col: [0xf06a8a, 0xffffff, 0xf2d24a, 0xff9a4a, 0x9a7af0] },
    { g: 'cyl', a: [0.02, 0.02, 0.35, 4], x: -0.15, z: 0.18, y: 0.17, col: [0x3f8a3a] }, { g: 'ico', a: [0.1, 0], x: -0.15, z: 0.18, y: 0.38, col: [0xffffff, 0x9a7af0, 0xff9a4a, 0xf2d24a, 0xf06a8a] }] }; };
  PK.bush = function () { return { s: [0.7, 1.4], gap: 1.8, obs: 0.35, obsMin: 0.9, hr: [0.95, 3.0], sl: 0.7, dens: 0.4, parts: [
    { g: 'ico', a: [0.6, 1], y: 0.4, sy: 0.75, col: [0x4a9a42, 0x3f8a3a, 0x5aa84a] }, { g: 'ico', a: [0.4, 1], x: 0.5, z: 0.2, y: 0.3, sy: 0.7, col: [0x58a84a, 0x468e3e, 0x4a9a42] },
    { g: 'ico', a: [0.07, 0], x: 0.2, z: 0.5, y: 0.6, col: [0xe84a5a, 0xf2d24a, 0xe84a5a] }] }; };
  PK.sakura = function () { var pc = [0xf2a0c0, 0xf8b8d0, 0xe888b0]; return { s: [0.9, 1.7], gap: 3.8, obs: 0.5, hr: [0.95, 3.5], sl: 0.8, dens: 0.3, parts: [
    { g: 'cyl', a: [0.1, 0.18, 1.0, 5], y: 0.5, col: [0x5a3b32] }, { g: 'ico', a: [0.95, 0], y: 1.5, sx: 1.2, sy: 0.85, col: pc }, { g: 'ico', a: [0.6, 0], x: 0.6, z: 0.2, y: 1.2, col: pc, ci: 1 }, { g: 'ico', a: [0.55, 0], x: -0.55, z: -0.2, y: 1.3, col: pc, ci: 2 }] }; };
  PK.maple = function () { var pc = [0xe0782a, 0xd04a22, 0xf0b030, 0xc86a1e]; return { s: [0.9, 1.7], gap: 3.8, obs: 0.5, hr: [0.95, 3.5], sl: 0.8, dens: 0.3, parts: [
    { g: 'cyl', a: [0.11, 0.2, 1.0, 5], y: 0.5, col: [0x5a3b28] }, { g: 'ico', a: [1.0, 0], y: 1.55, sx: 1.15, sy: 0.9, col: pc }, { g: 'ico', a: [0.6, 0], x: 0.55, z: 0.25, y: 1.15, col: pc, ci: 1 }] }; };
  PK.snowpine = function () { return { s: [0.85, 1.9], gap: 3.4, obs: 0.5, hr: [0.95, 3.5], sl: 0.8, dens: 0.3, parts: [
    { g: 'cyl', a: [0.12, 0.2, 0.9, 5], y: 0.4, col: [0x5a4a3a] }, { g: 'cone', a: [1.05, 1.3, 7], y: 1.0, col: [0x2f5a48, 0x2a5040] }, { g: 'cone', a: [0.9, 0.5, 7], y: 1.55, col: [0xf4f8ff, 0xe8f0fa] },
    { g: 'cone', a: [0.78, 1.2, 7], y: 1.7, col: [0x2f5a48, 0x2a5040] }, { g: 'cone', a: [0.66, 0.45, 7], y: 2.2, col: [0xf4f8ff, 0xe8f0fa] }, { g: 'cone', a: [0.5, 1.1, 7], y: 2.45, col: [0x2f5a48, 0x2a5040] }, { g: 'cone', a: [0.4, 0.5, 7], y: 2.95, col: [0xf4f8ff] }] }; };
  PK.cactus = function () { var gc = [0x4a9a52, 0x58a85a, 0x3f8a4a]; return { s: [0.8, 1.7], gap: 3.0, obs: 0.4, hr: [0.95, 3.2], sl: 0.7, dens: 0.4, parts: [
    { g: 'cyl', a: [0.22, 0.26, 1.6, 7], y: 0.8, col: gc }, { g: 'cyl', a: [0.13, 0.15, 0.6, 6], x: 0.42, y: 1.0, col: gc, ci: 1 }, { g: 'cyl', a: [0.13, 0.15, 0.5, 6], x: -0.4, y: 0.75, col: gc, ci: 2 },
    { g: 'cyl', a: [0.14, 0.14, 0.4, 6], x: 0.42, y: 1.42, col: gc, ci: 1 }] }; };
  PK.deadtree = function () { return { s: [0.8, 1.6], gap: 3.0, obs: 0.35, hr: [0.95, 3.5], sl: 0.8, dens: 0.35, parts: [
    { g: 'cyl', a: [0.07, 0.18, 1.8, 5], y: 0.9, col: [0x4a3a30, 0x3a2e26] }, { g: 'cyl', a: [0.04, 0.08, 0.9, 4], x: 0.3, y: 1.6, rz: -0.9, col: [0x4a3a30] }, { g: 'cyl', a: [0.04, 0.07, 0.7, 4], x: -0.25, y: 1.3, rz: 0.9, col: [0x3a2e26] }] }; };
  PK.pine2 = PK.pine;
  function paletteFor(kind, b) {
    if (kind === 'rock' || kind === 'stalag') return b.rockCols;
    if (kind === 'crystal') return b.crystalCols;
    if (kind === 'mushroom') return b.mushCols;
    if (kind === 'coral') return b.coralCols;
    if (kind === 'column' || kind === 'columnB') return b.id === 'treasure' ? [0xc89a3c, 0xe0b04a, 0xb88a30] : b.id === 'flood' ? [0x6a8a90, 0x5a7a80, 0x7a9aa0] : [0x7a8a80, 0x6a7a70, 0x8a9a90];
    return null;
  }
  var colCache = {};
  function colObj(h) { return colCache[h] || (colCache[h] = new THREE.Color(h)); }
  function track(o) { worldDisposables.push(o); return o; }
  function W(o) { worldRoot.add(o); return o; }
  function mkInst(geo, mat, n) {
    var im = new THREE.InstancedMesh(geo, mat, Math.max(n, 1)); im.count = n; im.frustumCulled = false; track(geo); track(mat);
    return im;
  }

  function scatter(kind, count, cols, area) {
    var K = PK[kind](cols), spots = [], tries = 0, maxT = count * 60 + 600, i, j, sp;
    var hmin = Math.max(K.hr[0], P.walkMin + 0.35);
    while (spots.length < count && tries < maxT) {
      tries++;
      var x = area ? area.x + (rand() - 0.5) * area.radius * 2 : (rand() - 0.5) * (HALF * 2 - 12), z = area ? area.z + (rand() - 0.5) * area.radius * 2 : (rand() - 0.5) * (HALF * 2 - 12), y = H(x, z);
      if (y < hmin || y > K.hr[1]) continue;
      if (K.dens !== undefined && fbm(x * 0.035 + P.nx * 1.7, z * 0.035 + P.nz * 1.3) < K.dens) continue;
      if (slopeAt(x, z) > (K.sl || 0.8)) continue;
      if (!reserveFree(x, z, K.gap, 3.6)) continue;
      var s = lerp(K.s[0], K.s[1], rand());
      sp = { x: x, y: y, z: z, s: s, ry: rand() * 6.283, c: Math.floor(rand() * 3) };
      spots.push(sp); reserve(x, z, K.gap);
      if (K.obs && (!K.obsMin || s >= K.obsMin)) addObs(x, z, K.obs * s);
      if (K.obsList) for (j = 0; j < K.obsList.length; j++) {
        var o = K.obsList[j], ox = o[0] * Math.cos(sp.ry) + o[1] * Math.sin(sp.ry), oz = -o[0] * Math.sin(sp.ry) + o[1] * Math.cos(sp.ry);
        addObs(x + ox * s, z + oz * s, o[2] * s);
      }
    }
    if (!spots.length) return 0;
    K.parts.forEach(function (pt) {
      var geo = gGeo(pt.g, pt.a);
      var mat = pt.glow ? new THREE.MeshBasicMaterial({ color: 0xffffff }) : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: pt.r !== undefined ? pt.r : 0.9, metalness: pt.m || 0, flatShading: false });
      var im = mkInst(geo, mat, spots.length); im.userData.gk = 'prop'; var colors = (pt.col || [0x888888]).map(colObj);
      im.castShadow = !pt.glow; im.receiveShadow = true;
      for (i = 0; i < spots.length; i++) {
        sp = spots[i];
        var cs = Math.cos(sp.ry), sn = Math.sin(sp.ry), px = pt.x || 0, pz = pt.z || 0;
        dm.position.set(sp.x + (px * cs + pz * sn) * sp.s, sp.y - 0.05 + pt.y * sp.s, sp.z + (-px * sn + pz * cs) * sp.s);
        dm.rotation.set(pt.rx || 0, sp.ry + (pt.ry || 0), pt.rz || 0);
        dm.scale.set(sp.s * (pt.sx || 1), sp.s * (pt.sy || 1), sp.s * (pt.sz || pt.sx || 1));
        dm.updateMatrix(); im.setMatrixAt(i, dm.matrix);
        im.setColorAt(i, colors[(sp.c + (pt.ci || 0)) % colors.length]);
      }
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
      W(im);
    });
    return spots.length;
  }

  /* мелкий декор по земле: трава, камешки, кристальные травинки, угли */
  function buildCover() {
    var b = P.b, cv = b.cover, n = Math.round(cv.n * 0.21 * (HALF * HALF / 1764) * (P.largeRegion ? 0.5 : 1) * (isMobile ? 0.55 : 1)), geo, mat, glow = cv.glow || cv.kind === 'blade' || cv.kind === 'ember';
    var cols, sy = [0.8, 1.6], s = [0.7, 1.7];
    if (cv.kind === 'grass') { geo = new THREE.ConeGeometry(0.07, 0.5, 4); geo.translate(0, 0.22, 0); cols = cv.cols || [0x4f9a3a, 0x5aa83f, 0x3f8a3a, 0x68b042, 0x4a8a34]; glow = false; }
    else if (cv.kind === 'pebble') { geo = new THREE.DodecahedronGeometry(0.2, 0); cols = cv.cols; sy = [0.5, 0.9]; s = [0.6, 1.6]; glow = false; }
    else if (cv.kind === 'blade') { geo = new THREE.ConeGeometry(0.05, 0.75, 4); geo.translate(0, 0.3, 0); cols = cv.cols; }
    else if (cv.kind === 'shard') { geo = new THREE.OctahedronGeometry(0.13, 0); geo.translate(0, 0.12, 0); cols = cv.cols; sy = [1.4, 2.8]; }
    else if (cv.kind === 'ember') { geo = new THREE.OctahedronGeometry(0.1, 0); geo.translate(0, 0.05, 0); cols = cv.cols; sy = [0.9, 1.6]; }
    else { geo = new THREE.CylinderGeometry(0.04, 0.05, 0.5, 4); cols = cv.cols; glow = false; }
    mat = glow ? new THREE.MeshBasicMaterial({ color: 0xffffff }) : new THREE.MeshLambertMaterial({ color: 0xffffff });
    var im = mkInst(geo, mat, n); im.userData.gk = 'cover'; var cc = cols.map(colObj), cnt = 0, tries = 0;
    var hmin = P.walkMin + 0.25;
    while (cnt < n && tries < n * 8) {
      tries++;
      var x = (rand() - 0.5) * (HALF * 2 - 8), z = (rand() - 0.5) * (HALF * 2 - 8), y = H(x, z);
      if (y < hmin || y > 5.2) continue;
      if (cv.kind === 'grass' && (y < 0.9 || y > 3.1)) continue;
      if (roadDist(x, z) < 1.6) continue;
      var sc = lerp(s[0], s[1], rand());
      dm.position.set(x, y - 0.02, z); dm.rotation.set((rand() - 0.5) * 0.4, rand() * 6.28, (rand() - 0.5) * 0.4);
      if (cv.kind === 'bone') dm.rotation.set(1.2 + rand() * 0.4, rand() * 6.28, rand() * 3);
      dm.scale.set(sc, sc * lerp(sy[0], sy[1], rand()), sc); dm.updateMatrix(); im.setMatrixAt(cnt, dm.matrix);
      im.setColorAt(cnt, cc[Math.floor(rand() * cc.length)]); cnt++;
    }
    im.count = cnt; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.receiveShadow = true; W(im);
  }

  /* ================= ПОВЕРХНОСТЬ ================= */
  var liquidMesh = null, liquidMat = null, liquidBase = null;
  function villageTexture(kind) {
    var canvas=document.createElement('canvas');canvas.width=canvas.height=256;
    var ctx=canvas.getContext('2d'),rr=mulberry(kind==='soil'?38902:kind==='wall'?91327:75291);
    if(kind==='soil'){
      ctx.fillStyle='#ded8c4';ctx.fillRect(0,0,256,256);
      for(var i=0;i<3800;i++){var x=rr()*256,y=rr()*256,s=0.4+rr()*2.2;ctx.fillStyle=rr()<0.45?'rgba(75,63,45,.20)':'rgba(255,244,211,.25)';ctx.fillRect(x,y,s,s);}
      for(var j=0;j<90;j++){var lx=rr()*256,ly=rr()*256;ctx.fillStyle=['#a37b45','#b38950','#7c7549','#9b6039'][Math.floor(rr()*4)];ctx.save();ctx.translate(lx,ly);ctx.rotate(rr()*6.28);ctx.fillRect(-2,-0.5,4,1.4);ctx.restore();}
    }else if(kind==='wall'){
      ctx.fillStyle='#d5c9ab';ctx.fillRect(0,0,256,256);
      for(var k=0;k<3000;k++){ctx.fillStyle=rr()<0.5?'rgba(51,42,30,.14)':'rgba(255,245,219,.22)';ctx.fillRect(rr()*256,rr()*256,1+rr()*3,1+rr()*3);}
      for(var a=0;a<15;a++){ctx.strokeStyle='rgba(77,65,48,.15)';ctx.beginPath();var ax=rr()*256,ay=rr()*256;ctx.moveTo(ax,ay);ctx.lineTo(ax+rr()*14-7,ay+rr()*16);ctx.stroke();}
    }else{
      ctx.fillStyle='#49372d';ctx.fillRect(0,0,256,256);
      for(var row=0;row<20;row++)for(var col=-1;col<13;col++){var xx=col*24+(row%2)*12+rr()*3,yy=row*14+rr()*2;ctx.fillStyle=['#5f4b39','#6d5440','#4b3b32','#76583f','#55483a'][Math.floor(rr()*5)];ctx.fillRect(xx,yy,23,13);ctx.strokeStyle='rgba(19,15,12,.55)';ctx.strokeRect(xx,yy,23,13);ctx.fillStyle='rgba(216,182,124,.12)';ctx.fillRect(xx+2,yy+2,18,1);}
    }
    var tex=track(new THREE.CanvasTexture(canvas));tex.wrapS=tex.wrapT=THREE.RepeatWrapping;if(THREE.SRGBColorSpace)tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;return tex;
  }
  function buildTerrain() {
    var b = P.b, pal = b.pal, seg = P.seg || (document.body.classList.contains('lite') ? 100 : isMobile ? 115 : 150);
    var g = new THREE.PlaneGeometry(HALF * 2, HALF * 2, seg, seg);
    g.rotateX(-Math.PI / 2);
    var tp = g.attributes.position, vi;
    for (vi = 0; vi < tp.count; vi++) tp.setY(vi, H(tp.getX(vi), tp.getZ(vi)));
    g.computeVertexNormals(); tp = g.attributes.position;
    var tcol = new Float32Array(tp.count * 3);
    var cBed = C(pal.bed), cWet = C(pal.wet), cShore = C(pal.shore), cA = C(pal.a), cB = C(pal.b), cRock = C(pal.rock), cPeak = C(pal.peak), cRoad = C(pal.road), cTmp = new THREE.Color();
    var normals = g.attributes.normal;
    var lv = P.liqLevel, hasLiq = lv > -50, mineCol = C(0x6f6256);
    for (var ti = 0; ti < tp.count; ti++) {
      var cx = tp.getX(ti), cy = tp.getY(ti), cz = tp.getZ(ti);
      var jit = hash(cx * 3.1, cz * 2.7) * 0.045 - 0.0225;
      var mixAB = fbm(cx * 0.35 + P.nx, cz * 0.35 + P.nz);
      if (hasLiq && cy < lv - 1.2) cTmp.copy(cBed);
      else if (hasLiq && cy < lv + 0.15) cTmp.copy(cBed).lerp(cWet, sstep(lv - 1.2, lv + 0.15, cy));
      else if (hasLiq && cy < lv + 0.75) cTmp.copy(cWet).lerp(cShore, sstep(lv + 0.15, lv + 0.5, cy));
      else if (hasLiq && cy < lv + 1.15) cTmp.copy(cShore).lerp(cA, sstep(lv + 0.75, lv + 1.15, cy));
      else cTmp.copy(cA).lerp(cB, mixAB);
      if (cy > pal.rockAt) cTmp.lerp(cRock, sstep(pal.rockAt, pal.rockAt + 1.0, cy));
      if (cy > pal.peakAt) cTmp.lerp(cPeak, sstep(pal.peakAt, pal.peakAt + 1.0, cy));
      if (cy > 0.8 && normals.getY(ti) < 0.8) cTmp.lerp(cRock, sstep(0.8, 0.62, normals.getY(ti)) * (pal.slopeK === undefined ? 1 : pal.slopeK));
      if (!hasLiq || cy > lv + 0.7) { var rd = roadDist(cx, cz); if (rd < 2.6) cTmp.lerp(cRoad, 0.65 * sstep(2.6, 1.3, rd)); }
      cTmp.offsetHSL(0, 0, jit);
      tcol[ti * 3] = cTmp.r; tcol[ti * 3 + 1] = cTmp.g; tcol[ti * 3 + 2] = cTmp.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(tcol, 3));
    var soilTex=b.kind==='island'&&P.depth<=3?villageTexture('soil'):null;
    if(soilTex)soilTex.repeat.set(Math.max(8,Math.round(HALF/2)),Math.max(8,Math.round(HALF/2)));
    var mat = new THREE.MeshStandardMaterial({ vertexColors: true, map:soilTex, flatShading: false, roughness: 0.95, metalness: 0 });
    var terrain = new THREE.Mesh(g, mat);
    terrain.receiveShadow = true; terrain.castShadow = !isMobile;
    track(g); track(mat); W(terrain);
  }
  function buildLiquid() {
    liquidMesh = null; liquidMat = null; liquidBase = null;
    var L = P.b.liquid; if (!L) return;
    var seg = isMobile ? Math.round(L.seg * 0.7) : L.seg;
    var g = new THREE.PlaneGeometry(L.size, L.size, seg, seg); g.rotateX(-Math.PI / 2);
    var wp = g.attributes.position; liquidBase = new Float32Array(wp.count * 2);
    for (var wi = 0; wi < wp.count; wi++) { liquidBase[wi * 2] = wp.getX(wi); liquidBase[wi * 2 + 1] = wp.getZ(wi); }
    liquidMat = new THREE.MeshPhongMaterial({ color: L.color, specular: L.spec, shininess: 110, flatShading: true, transparent: true, opacity: L.op, emissive: L.emis || 0x000000 });
    liquidMesh = new THREE.Mesh(g, liquidMat); liquidMesh.position.y = L.level; liquidMesh.userData.cave = P.b.kind === 'cave';
    track(g); track(liquidMat); W(liquidMesh);
  }

  /* ================= ВЫБОР МЕСТ: лагерь, шахта, портал, локации ================= */
  function reachInfo() {
    var cs = 2.5, n = Math.ceil(HALF * 2 / cs), ok = new Uint8Array(n * n), vis = new Uint8Array(n * n), ix, iz, cnt = 0;
    for (iz = 0; iz < n; iz++) for (ix = 0; ix < n; ix++) ok[iz * n + ix] = canStand(-HALF + (ix + 0.5) * cs, -HALF + (iz + 0.5) * cs) ? 1 : 0;
    var sx = Math.floor((P.hub.x + HALF) / cs), sz = Math.floor((P.hub.z + HALF) / cs), q = [sz * n + sx];
    if (!ok[q[0]]) { ok[q[0]] = 1; }
    vis[q[0]] = 1;
    while (q.length) {
      var cur = q.pop(), cx = cur % n, cz = (cur - cx) / n; cnt++;
      var nb = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (var k = 0; k < 4; k++) {
        var nx = cx + nb[k][0], nz = cz + nb[k][1];
        if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue;
        var id = nz * n + nx; if (vis[id] || !ok[id]) continue;
        vis[id] = 1; q.push(id);
      }
    }
    return { n: n, cs: cs, vis: vis, count: cnt };
  }
  function reachable(ri, x, z) {
    var ix = Math.floor((x + HALF) / ri.cs), iz = Math.floor((z + HALF) / ri.cs);
    return ix >= 0 && iz >= 0 && ix < ri.n && iz < ri.n && ri.vis[iz * ri.n + ix] === 1;
  }
  function addPlat(x, z, y, r0, r1) { P.plats.push({ x: x, z: z, y: y, r0: r0, r1: r1 }); }
  function randIn(a) { return (rand() - 0.5) * 2 * a; }

  function chooseSites(n) {
    var b = P.b, i, t, x, z, h, best;
    /* лагерь */
    if (b.kind === 'island') P.hub = { x: 4.2, z: -1.8 };
    else {
      var bestCnt = -1, pick = null;
      for (t = 0; t < 14; t++) {
        x = randIn(HALF * 0.5); z = randIn(HALF * 0.5);
        if (!canStand(x, z) || slopeAt(x, z) > 0.5) continue;
        P.hub = { x: x, z: z };
        var ri0 = reachInfo();
        if (ri0.count > bestCnt) { bestCnt = ri0.count; pick = { x: x, z: z }; }
      }
      P.hub = pick || { x: 0, z: 0 };
    }
    var hubY = b.kind === 'island' ? 2.2 : clamp(H(P.hub.x, P.hub.z), Math.max(1.6, P.walkMin + 0.9), 3.0);
    P.hub.y = hubY; addPlat(P.hub.x, P.hub.z, hubY, 3.8, 7.8);
    P.hills.forEach(function (hh) { if (Math.hypot(hh.x - P.hub.x, hh.z - P.hub.z) < 9) hh.a *= 0.3; });
    var ri = reachInfo(); P.reach = ri;

    /* шахта */
    var mineBest = null;
    for (t = 0; t < 900 && !mineBest; t++) {
      var lo = t < 500 ? HALF * 0.3 : HALF * 0.2, hi = t < 500 ? HALF * 0.55 : HALF * 0.8, a = rand() * 6.283, d = lo + rand() * (hi - lo);
      x = P.hub.x + Math.cos(a) * d; z = P.hub.z + Math.sin(a) * d; h = H(x, z);
      if (!canStand(x, z) || !reachable(ri, x, z) || h < Math.max(1.3, P.walkMin + 0.7) || h > 4.2 || slopeAt(x, z) > (t < 500 ? 0.7 : 1.0)) continue;
      mineBest = { x: x, z: z };
    }
    if (!mineBest) mineBest = { x: P.hub.x + 18, z: P.hub.z + 4 };
    mineBest.y = clamp(H(mineBest.x, mineBest.z), 2.4, 3.6); P.mine = mineBest; addPlat(mineBest.x, mineBest.z, mineBest.y, 2.8, 5.6);

    /* портал: ближе к центру, на ровном месте у лагеря */
    var pBest = null, pd = 1e9;
    for (t = 0; t < 1400; t++) {
      var pa = rand() * 6.283, pr0 = 7 + rand() * 6;
      x = P.hub.x + Math.cos(pa) * pr0; z = P.hub.z + Math.sin(pa) * pr0; h = H(x, z);
      if (h < Math.max(1.2, P.walkMin + 0.7) || h > 3.8 || !canStand(x, z) || !reachable(ri, x, z) || slopeAt(x, z) > (t < 900 ? 0.5 : 0.9)) continue;
      if (Math.hypot(x - P.mine.x, z - P.mine.z) < 9) continue;
      d = Math.hypot(x - P.hub.x, z - P.hub.z);
      if (d < pd) { pd = d; pBest = { x: x, z: z }; }
    }
    if (P.castle) pBest = { x: P.hub.x + 6, z: P.hub.z + 3.5 };
    if (!pBest) pBest = { x: P.hub.x - 10, z: P.hub.z + 8 };
    pBest.y = clamp(H(pBest.x, pBest.z), 1.4, 3.4); P.portal = pBest; addPlat(pBest.x, pBest.z, pBest.y, 3.2, 6.2);

    /* алтарь босса: подальше от лагеря, чтобы новичок не нажал его случайно */
    var aBest = null;
    for (t = 0; t < 900 && !aBest; t++) {
      var aa = rand() * 6.283, ar = t < 600 ? (P.largeRegion ? 34 + rand() * 12 : 22 + rand() * 8) : Math.min(6 + rand() * 6, HALF * 0.35); x = P.hub.x + Math.cos(aa) * ar; z = P.hub.z + Math.sin(aa) * ar; h = H(x, z);
      if (h < Math.max(1.2, P.walkMin + 0.7) || h > 3.8 || !canStand(x, z) || !reachable(ri, x, z) || slopeAt(x, z) > (t < 600 ? 0.5 : 0.9)) continue;
      if (Math.hypot(x - P.portal.x, z - P.portal.z) < 8 || Math.hypot(x - P.mine.x, z - P.mine.z) < 8) continue;
      aBest = { x: x, z: z };
    }
    if (!aBest) aBest = { x: P.hub.x + 6, z: P.hub.z + 6 };
    aBest.y = clamp(H(aBest.x, aBest.z), 1.4, 3.4); P.altar = aBest; addPlat(aBest.x, aBest.z, aBest.y, 2.4, 4.6);

    /* локации: лучший кандидат из серии, максимально далеко от остальных */
    var sites = [], anchors = [P.hub, P.mine, P.portal].concat(P.largeRegion ? [P.altar] : []);
    var regionTargets = P.largeRegion ? [{x:-24,z:-21},{x:5,z:-37},{x:34,z:-23},{x:39,z:9},{x:11,z:37},{x:-23,z:31},{x:-39,z:1}] : null;
    for (i = 0; i < n; i++) {
      best = null;
      var target = regionTargets && regionTargets[i];
      for (t = 0; t < 420; t++) {
        x = target ? target.x + randIn(9) : randIn(HALF * 0.82); z = target ? target.z + randIn(9) : randIn(HALF * 0.82); h = H(x, z);
        var relax = t > 150 ? 1 : 0;
        if (h < Math.max(0.9, P.walkMin + 0.5) || h > 3.9 || !canStand(x, z) || !reachable(ri, x, z) || slopeAt(x, z) > (relax ? 0.9 : 0.55)) continue;
        var dh = Math.hypot(x - P.hub.x, z - P.hub.z);
        if (dh < (P.depth === 1 && S.prologueStage === 1 ? 12 : (HALF < 30 ? 9 : 12)) || Math.hypot(x - P.mine.x, z - P.mine.z) < 9 || Math.hypot(x - P.portal.x, z - P.portal.z) < 9) continue;
        var dmin = 999, all = anchors.concat(sites), k;
        for (k = 0; k < all.length; k++) dmin = Math.min(dmin, Math.hypot(all[k].x - x, all[k].z - z));
        if (dmin < (relax ? 4 : 7)) continue;
        var targetDist = target ? Math.hypot(x - target.x, z - target.z) : 0;
        if (!best || (target ? targetDist < best.targetDist : dmin > best.dmin)) best = { x: x, z: z, y: h, dmin: dmin, targetDist: targetDist };
      }
      if (best) { best.routeIndex = i; sites.push(best); }
    }
    /* на случай тесной карты добираем недостающие точки */
    var guard = 0;
    while (sites.length < n && guard++ < 4000) {
      x = randIn(HALF * 0.8); z = randIn(HALF * 0.8); h = H(x, z);
      if (!canStand(x, z) || !reachable(ri, x, z) || h < P.walkMin + 0.4) continue;
      var ok = Math.hypot(x - P.hub.x, z - P.hub.z) > 11;
      sites.forEach(function (s) { if (Math.hypot(s.x - x, s.z - z) < 5) ok = false; });
      if (ok) sites.push({ x: x, z: z, y: h });
    }
    guard = 0;
    while (sites.length < n && guard++ < 6000) {
      x = P.hub.x + (rand() - 0.5) * HALF * 1.6; z = P.hub.z + (rand() - 0.5) * HALF * 1.6;
      if (!canStand(x, z) || (guard < 3000 && !reachable(ri, x, z))) continue;
      var ok2 = Math.hypot(x - P.hub.x, z - P.hub.z) > 7 && Math.hypot(x - P.mine.x, z - P.mine.z) > 5 && Math.hypot(x - P.portal.x, z - P.portal.z) > 5 && Math.hypot(x - P.altar.x, z - P.altar.z) > 5;
      sites.forEach(function (s) { if (Math.hypot(s.x - x, s.z - z) < 4) ok2 = false; });
      if (ok2) sites.push({ x: x, z: z, y: H(x, z) });
    }
    while (sites.length < n) sites.push({ x: P.hub.x + 9 + sites.length * 5, z: P.hub.z - 9, y: H(P.hub.x + 9, P.hub.z - 9) });
    if (P.largeRegion) sites.sort(function (a, b2) { return a.routeIndex - b2.routeIndex; });
    else sites.sort(function (a, b2) { return Math.hypot(a.x - P.hub.x, a.z - P.hub.z) - Math.hypot(b2.x - P.hub.x, b2.z - P.hub.z); });
    sites.forEach(function (s) { s.y = clamp(H(s.x, s.z), Math.max(0.9, P.walkMin + 0.5), 3.6); addPlat(s.x, s.z, s.y, 2.6, 5.0); });
    P.sites = sites;

    /* дороги: ближайший связанный узел (дерево) */
    var nodes = [P.hub, P.mine].concat(sites), conn = [P.hub], rest = nodes.slice(1);
    if (P.largeRegion) {
      var route = [P.hub].concat(sites);
      for (i = 0; i < route.length - 1; i++) P.roads.push([route[i], route[i + 1]]);
      if (sites.length) P.roads.push([sites[sites.length - 1], P.altar]);
      P.roads.push([P.hub, P.mine]);
    } else {
      while (rest.length) {
        var bi = 0, bj = 0, bd = 1e9;
        rest.forEach(function (r, ri2) { conn.forEach(function (c, ci2) { var dd = Math.hypot(r.x - c.x, r.z - c.z); if (dd < bd) { bd = dd; bi = ri2; bj = ci2; } }); });
        P.roads.push([conn[bj], rest[bi]]); conn.push(rest[bi]); rest.splice(bi, 1);
      }
    }
    /* причал на острове: ближайшая вода от лагеря */
    if (b.kind === 'island') {
      var bestA = null, bestR = 999;
      for (var ka = 0; ka < 32; ka++) {
        var ang = ka / 32 * 6.283, rr = 12;
        while (rr < 90 && H(P.hub.x + Math.cos(ang) * rr, P.hub.z + Math.sin(ang) * rr) > 0.3) rr += 0.5;
        if (rr < bestR && rr > 18) { bestR = rr; bestA = ang; }
      }
      if (bestA !== null) P.dock = { x0: P.hub.x, z0: P.hub.z, dx: Math.cos(bestA), dz: Math.sin(bestA), shore: bestR };
    }
  }

  /* ================= КОСТЁР И ОБУСТРОЙСТВО ЛАГЕРЯ ================= */
  var flames = [], fireLight = null, emberN = 50, emberPos = null, emberVel = [], emberLife = [], emberGeo = null;
  var winMat = null, winLight = null, lanternLight = null, lanternGlow = null, mineLight = null, mineGlows = [], hubLamps = [];
  var FIRE = { x: 0, z: 0 }, HERO0 = { x: 0, z: 0 };
  function resetEmber(i) {
    emberPos[i * 3] = (rand() - 0.5) * 0.4; emberPos[i * 3 + 1] = 0.5; emberPos[i * 3 + 2] = (rand() - 0.5) * 0.4;
    emberVel[i] = [(rand() - 0.5) * 0.5, 0.8 + rand() * 1.3, (rand() - 0.5) * 0.5]; emberLife[i] = 0;
  }
  function buildPrologueVillage() {
    var wallMat=track(new THREE.MeshStandardMaterial({map:villageTexture('wall'),color:0xe9dec6,roughness:1}));
    var roofMat=track(new THREE.MeshStandardMaterial({map:villageTexture('roof'),color:0xe6d4ba,roughness:1}));
    var beamMat=track(new THREE.MeshStandardMaterial({color:0x493326,roughness:1}));
    var stoneMat=track(new THREE.MeshStandardMaterial({color:0x817567,roughness:1}));
    var doorMat=track(new THREE.MeshStandardMaterial({color:0x442d21,roughness:1}));
    var windowMat=track(new THREE.MeshBasicMaterial({color:0xffc777,fog:false}));
    var metalMat=track(new THREE.MeshStandardMaterial({color:0x332b25,metalness:.45,roughness:.7}));
    var wallGeo=track(new THREE.BoxGeometry(3.1,2.1,2.7)),slopeGeo=track(new THREE.BoxGeometry(2.12,.14,3.35));
    var beamGeo=track(new THREE.BoxGeometry(.13,2.12,.13)),railGeo=track(new THREE.BoxGeometry(3.2,.12,.13));
    var windowGeo=track(new THREE.BoxGeometry(.56,.58,.06)),thinGeo=track(new THREE.BoxGeometry(.07,.58,.09));
    var doorGeo=track(new THREE.BoxGeometry(.72,1.27,.09)),barrelGeo=track(new THREE.CylinderGeometry(.28,.31,.62,10));
    var chimneyGeo=track(new THREE.BoxGeometry(.42,.95,.48)),stepGeo=track(new THREE.BoxGeometry(1.0,.13,.55));
    function piece(root,geo,mat,x,y,z){var m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;root.add(m);return m;}
    function trimWindow(root,x,z){piece(root,windowGeo,windowMat,x,1.27,z);piece(root,thinGeo,beamMat,x,1.27,z+.055);piece(root,track(new THREE.BoxGeometry(.64,.06,.10)),beamMat,x,1.27,z+.055);}
    [[-4.9,-4.9],[4.9,-4.9],[-4.9,4.9],[4.9,4.9]].forEach(function (pt, i) {
      var x=FIRE.x+pt[0],z=FIRE.z+pt[1];
      if(P.portal&&Math.hypot(x-P.portal.x,z-P.portal.z)<8.6)return;
      var h=H(x,z),house=new THREE.Group();house.position.set(x,h,z);house.rotation.y=Math.atan2(-pt[0],-pt[1]);
      piece(house,wallGeo,wallMat,0,1.12,0);
      piece(house,track(new THREE.BoxGeometry(3.37,.28,2.92)),stoneMat,0,.10,0);
      for(var side=-1;side<=1;side+=2){
        for(var edge=-1;edge<=1;edge+=2)piece(house,beamGeo,beamMat,edge*1.52,1.13,side*1.34);
        piece(house,railGeo,beamMat,0,2.12,side*1.35);
        piece(house,railGeo,beamMat,0,.26,side*1.35);
        if(side===1){
          var brace=piece(house,track(new THREE.BoxGeometry(.11,1.48,.12)),beamMat,-1.05,1.25,1.39);brace.rotation.z=-.42;
          brace=piece(house,track(new THREE.BoxGeometry(.11,1.48,.12)),beamMat,1.05,1.25,1.39);brace.rotation.z=.42;
        }
      }
      var roofAngle=.49;
      var left=piece(house,slopeGeo,roofMat,-.89,2.65,0);left.rotation.z=roofAngle;
      var right=piece(house,slopeGeo,roofMat,.89,2.65,0);right.rotation.z=-roofAngle;
      piece(house,track(new THREE.BoxGeometry(.19,.16,3.43)),beamMat,0,3.15,0);
      for(var end=-1;end<=1;end+=2){
        var shape=new THREE.Shape();shape.moveTo(-1.55,2.13);shape.lineTo(1.55,2.13);shape.lineTo(0,3.15);shape.closePath();
        var gable=piece(house,track(new THREE.ShapeGeometry(shape)),wallMat,0,0,end*1.36);gable.material.side=THREE.DoubleSide;
      }
      piece(house,doorGeo,doorMat,0,.75,1.405);
      piece(house,track(new THREE.SphereGeometry(.055,6,5)),metalMat,.25,.76,1.47);
      trimWindow(house,-1.04,1.41);trimWindow(house,1.04,1.41);
      piece(house,stepGeo,stoneMat,0,.08,1.73);
      var chimney=piece(house,chimneyGeo,stoneMat,-.73,3.08,-.61);chimney.rotation.z=.035;
      piece(house,track(new THREE.BoxGeometry(.56,.13,.60)),stoneMat,-.73,3.58,-.61);
      var barrel=piece(house,barrelGeo,beamMat,1.92,.34,1.15);barrel.rotation.z=.05*i;
      piece(house,track(new THREE.CylinderGeometry(.29,.29,.06,10)),metalMat,1.92,.61,1.15);
      W(house);addObs(x,z,1.8);
    });
    var npcM = {
      elder: new THREE.MeshStandardMaterial({color:0x80503b,roughness:0.94,flatShading:true}),
      robe: new THREE.MeshStandardMaterial({color:0xc2a27d,roughness:0.98,flatShading:true}),
      trim: new THREE.MeshStandardMaterial({color:0xb78342,roughness:0.72,flatShading:true}),
      skin: new THREE.MeshStandardMaterial({color:0xd9a77d,roughness:0.95,flatShading:true}),
      hair: new THREE.MeshStandardMaterial({color:0xe1d7c5,roughness:1,flatShading:true}),
      beard: new THREE.MeshStandardMaterial({color:0xd5c8b0,roughness:1,flatShading:true}),
      scout: new THREE.MeshStandardMaterial({color:0x53634b,roughness:1,flatShading:true}),
      quilt: new THREE.MeshStandardMaterial({color:0x76513a,roughness:0.95,flatShading:true}),
      dark: new THREE.MeshStandardMaterial({color:0x342820,roughness:1,flatShading:true}),
      boot: new THREE.MeshStandardMaterial({color:0x493327,roughness:0.95,flatShading:true}),
      metal: new THREE.MeshStandardMaterial({color:0x8b704b,metalness:0.25,roughness:0.7,flatShading:true}),
      lantern: new THREE.MeshBasicMaterial({color:0xffbd62}),
      eye: new THREE.MeshBasicMaterial({color:0x30251d}),
      hairScout: new THREE.MeshStandardMaterial({color:0x49352c,roughness:1,flatShading:true})
    };
    Object.keys(npcM).forEach(function(k){track(npcM[k]);});
    var npcG = {
      tunic:new THREE.CylinderGeometry(0.25,0.38,0.8,9), coat:new THREE.CylinderGeometry(0.18,0.43,0.92,8), head:new THREE.SphereGeometry(0.225,12,10),
      neck:new THREE.CylinderGeometry(0.09,0.11,0.18,8), upperArm:new THREE.CylinderGeometry(0.085,0.115,0.36,8), foreArm:new THREE.CylinderGeometry(0.07,0.085,0.32,8),
      hand:new THREE.SphereGeometry(0.085,8,7), leg:new THREE.CylinderGeometry(0.09,0.105,0.37,8), boot:new THREE.BoxGeometry(0.19,0.13,0.29),
      hair:new THREE.SphereGeometry(0.24,10,8), beard:new THREE.ConeGeometry(0.14,0.34,8), cape:new THREE.ConeGeometry(0.34,0.84,8),
      eye:new THREE.SphereGeometry(0.027,7,6), nose:new THREE.SphereGeometry(0.052,7,6), belt:new THREE.BoxGeometry(0.55,0.09,0.42), buckle:new THREE.BoxGeometry(0.1,0.12,0.04),
      hood:new THREE.ConeGeometry(0.25,0.3,8), lanternFrame:new THREE.BoxGeometry(0.22,0.29,0.18), lanternPane:new THREE.BoxGeometry(0.14,0.19,0.12), lanternLoop:new THREE.TorusGeometry(0.065,0.014,5,8), staff:new THREE.CylinderGeometry(0.025,0.035,0.94,6),
      palm:new THREE.SphereGeometry(0.105,8,7), scarf:new THREE.TorusGeometry(0.15,0.055,6,9)
    };
    Object.keys(npcG).forEach(function(k){track(npcG[k]);});
    function npcMesh(g,geo,mat,x,y,z,sx,sy,sz){var m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);if(sx!==undefined)m.scale.set(sx,sy,sz);m.castShadow=true;m.receiveShadow=true;g.add(m);return m;}
    function makeVillager(kind){
      var elder=kind==='elder', g=new THREE.Group(), model=new THREE.Group(); g.add(model);
      var coatMat=elder?npcM.robe:npcM.quilt, tunicMat=elder?npcM.elder:npcM.scout;
      npcMesh(model,npcG.tunic,tunicMat,0,0.88,0);
      if(elder){npcMesh(model,npcG.coat,npcM.robe,0,0.69,-0.035);var cape=npcMesh(model,npcG.cape,npcM.elder,0,0.77,-0.22);cape.scale.set(1,1,0.7);}
      else {npcMesh(model,npcG.coat,npcM.scout,0,0.72,-0.04);npcMesh(model,npcG.scarf||new THREE.TorusGeometry(0.15,0.055,6,9),npcM.scout,0,1.32,0);}
      npcMesh(model,npcG.belt,npcM.dark,0,0.58,0.015);npcMesh(model,npcG.buckle,npcM.trim,0,0.58,0.23);
      npcMesh(model,npcG.neck,npcM.skin,0,1.32,0);
      npcMesh(model,npcG.head,npcM.skin,0,1.57,0);
      npcMesh(model,npcG.nose,npcM.skin,0,1.55,0.207);
      [-1,1].forEach(function(side){npcMesh(model,npcG.eye,npcM.eye,side*0.076,1.59,0.198);});
      if(elder){npcMesh(model,npcG.hair,npcM.hair,0,1.72,-0.055,1.04,0.66,0.95);npcMesh(model,npcG.beard,npcM.beard,0,1.36,0.17,1,1,0.82);}
      else {npcMesh(model,npcG.hair,npcM.hairScout,0,1.72,-0.055,1.02,0.53,0.95);npcMesh(model,npcG.hood,npcM.scout,0,1.81,-0.02);npcMesh(model,npcG.hairScout,npcM.hairScout,-0.2,1.51,-0.025,0.34,0.72,0.5);}
      var legs=[],arms=[];
      [-1,1].forEach(function(side){
        var legRoot=new THREE.Group();legRoot.position.set(side*0.15,0.48,0);model.add(legRoot);npcMesh(legRoot,npcG.leg,npcM.dark,0,-0.16,0);npcMesh(legRoot,npcG.boot,npcM.boot,0,-0.36,0.075);legs.push(legRoot);
        var arm=new THREE.Group();arm.position.set(side*0.31,1.2,0);model.add(arm);npcMesh(arm,npcG.upperArm,coatMat,0,-0.19,0);npcMesh(arm,npcG.foreArm,elder?npcM.robe:npcM.scout,0,-0.5,0.015);npcMesh(arm,npcG.hand,npcM.skin,0,-0.69,0.035);arms.push(arm);
      });
      var lantern=null;
      if(elder){arms[0].rotation.x=-0.08;arms[1].rotation.x=-0.95;npcMesh(arms[0],npcG.staff,npcM.trim,0,-0.8,0.04);npcMesh(arms[1],npcG.palm,npcM.skin,0,-0.7,0.12,1.2,0.58,0.72);}
      else {arms[0].rotation.x=-0.32;arms[1].rotation.x=0.12;lantern=new THREE.Group();lantern.position.set(0,-0.78,0.08);arms[0].add(lantern);npcMesh(lantern,npcG.lanternFrame,npcM.metal,0,0,0);npcMesh(lantern,npcG.lanternPane,npcM.lantern,0,0,0.014);var loop=new THREE.Mesh(npcG.lanternLoop,npcM.metal);loop.position.y=0.18;lantern.add(loop);}
      g.userData.villager=true;g.userData.npcAnim={model:model,legs:legs,arms:arms,lantern:lantern,kind:kind,phase:Math.random()*6.28,baseY:0,baseHeadY:model.position.y};return g;
    }
    [[-2.6,3.8,'Староста','elder'],[2.5,-3.3,'Дозорный','scout']].forEach(function (v, i) {
      var x=FIRE.x+v[0], z=FIRE.z+v[1], y=H(x,z), body=makeVillager(v[3]); body.position.set(x,y,z); body.rotation.y=Math.atan2(FIRE.x-x,FIRE.z-z);body.userData.npcAnim.baseY=y;W(body);
      var tag=document.createElement('div'); tag.className='ctag'; tag.style.color=i?'#b8e3c2':'#ffe0a0'; tag.textContent=v[2]+' · поговорить'; $('floaters').appendChild(tag);
      villageNpcs.push({g:body,x:x,y:y,z:z,name:v[2],kind:v[3],tag:tag});
    });
  }
  function buildPrologueCastle() {
    var stone=new THREE.MeshStandardMaterial({color:0x625e61,roughness:0.88,flatShading:true}), darkStone=new THREE.MeshStandardMaterial({color:0x39343a,roughness:0.95,flatShading:true}), gold=new THREE.MeshStandardMaterial({color:0xd19a48,metalness:0.55,roughness:0.4}), red=new THREE.MeshStandardMaterial({color:0x762c2b,roughness:0.9}), skin=new THREE.MeshStandardMaterial({color:0xd0a17e,roughness:1}), blue=new THREE.MeshStandardMaterial({color:0x293f68,roughness:0.8});
    var floorGeo=new THREE.BoxGeometry(22,0.42,22), pillarGeo=new THREE.CylinderGeometry(0.7,0.82,7,8), wallGeo=new THREE.BoxGeometry(22,7,1.3), throneGeo=new THREE.BoxGeometry(1.7,0.45,1.3);
    [stone,darkStone,gold,red,skin,blue,floorGeo,pillarGeo,wallGeo,throneGeo].forEach(track);
    var hall=new THREE.Group(); hall.position.set(FIRE.x,H(FIRE.x,FIRE.z)-0.2,FIRE.z); W(hall);
    var floor=new THREE.Mesh(floorGeo,stone); floor.position.y=0.1; floor.receiveShadow=true; hall.add(floor);
    var back=new THREE.Mesh(wallGeo,darkStone); back.position.set(0,3.3,-10.3); back.castShadow=true; hall.add(back);
    for(var bx=-9;bx<=9;bx+=3){var merlon=new THREE.Mesh(track(new THREE.BoxGeometry(1.45,.85,1.6)),stone);merlon.position.set(bx,7.15,-10.3);merlon.castShadow=true;hall.add(merlon);}
    [-9,9].forEach(function(x){[-8,8].forEach(function(z){var col=new THREE.Mesh(pillarGeo,stone);col.position.set(x,3.3,z);col.castShadow=true;hall.add(col);addObs(FIRE.x+x,FIRE.z+z,0.85);});});
    for(var bi=-1;bi<=1;bi++){var banner=new THREE.Mesh(new THREE.BoxGeometry(1.45,3.5,0.12),red);banner.position.set(bi*5.2,4.7,-9.5);hall.add(banner);var sun=new THREE.Mesh(new THREE.OctahedronGeometry(0.48,0),gold);sun.position.set(bi*5.2,4.9,-9.35);hall.add(sun);}
    var dais=new THREE.Mesh(new THREE.CylinderGeometry(4.4,4.7,0.65,8),darkStone);dais.position.set(0,0.52,-6.2);dais.castShadow=true;hall.add(dais);
    var throne=new THREE.Group(); throne.position.set(0,0.85,-7.2); var seat=new THREE.Mesh(throneGeo,gold);seat.position.y=.55;throne.add(seat);var backrest=new THREE.Mesh(track(new THREE.BoxGeometry(1.8,2.15,.42)),red);backrest.position.set(0,1.63,-.45);throne.add(backrest);[-1,1].forEach(function(side){var arm=new THREE.Mesh(track(new THREE.BoxGeometry(.25,.55,1.25)),gold);arm.position.set(side*.91,.72,.2);throne.add(arm);});var crown=new THREE.Mesh(track(new THREE.ConeGeometry(.48,.45,7)),gold);crown.position.set(0,2.85,-.45);throne.add(crown);hall.add(throne);
    var king=new THREE.Group(); king.position.set(0,0.9,-5.7); king.rotation.y=0; king.userData.villager=true;
    var royalHair=track(new THREE.MeshStandardMaterial({color:0xe3d3b6,roughness:1,flatShading:true}));
    function royalPart(geo,mat,x,y,z){track(geo);var part=new THREE.Mesh(geo,mat);part.position.set(x,y,z);part.castShadow=true;king.add(part);return part;}
    royalPart(new THREE.CylinderGeometry(.42,.64,1.2,10),blue,0,.7,0);
    royalPart(new THREE.CylinderGeometry(.63,.65,.12,10),gold,0,.15,0);
    royalPart(new THREE.CylinderGeometry(.43,.48,.58,10),blue,0,1.34,0);
    royalPart(new THREE.BoxGeometry(1.12,.25,.58),red,0,1.55,-.12);
    royalPart(new THREE.CylinderGeometry(.36,.39,.13,10),gold,0,1.64,.02);
    royalPart(new THREE.SphereGeometry(.31,12,10),skin,0,1.96,.07);
    var hair=royalPart(new THREE.SphereGeometry(.33,12,10),royalHair,0,2.10,-.04);hair.scale.set(1,.52,.9);
    var beard=royalPart(new THREE.ConeGeometry(.19,.42,8),royalHair,0,1.68,.32);beard.rotation.z=Math.PI;
    [-1,1].forEach(function(side){royalPart(new THREE.SphereGeometry(.032,7,6),darkStone,side*.12,2.01,.35);var sleeve=royalPart(new THREE.CylinderGeometry(.12,.15,.57,8),red,side*.58,1.25,0);sleeve.rotation.z=side*.28;royalPart(new THREE.SphereGeometry(.11,8,7),skin,side*.67,.91,.04);});
    royalPart(new THREE.CylinderGeometry(.4,.42,.18,10),gold,0,2.29,-.01);
    for(var ci=0;ci<5;ci++){var ca=ci/5*Math.PI*2;royalPart(new THREE.ConeGeometry(.11,.35,5),gold,Math.sin(ca)*.31,2.51,Math.cos(ca)*.31);}
    royalPart(new THREE.BoxGeometry(.9,1.3,.12),red,0,.91,-.39);
    royalPart(new THREE.CylinderGeometry(.035,.045,1.8,8),gold,.82,1.03,.22);
    royalPart(new THREE.SphereGeometry(.14,8,7),gold,.82,1.95,.22);
    hall.add(king);
    var tag=document.createElement('div');tag.className='ctag';tag.style.color='#ffe0a0';tag.textContent='Король · аудиенция';$('floaters').appendChild(tag);
    villageNpcs.push({g:king,x:FIRE.x,y:H(FIRE.x,FIRE.z)+1.2,z:FIRE.z-5.7,name:'Король Эдгар',kind:'king',tag:tag});
  }
  function buildHub() {
    FIRE = { x: P.hub.x, z: P.hub.z }; HERO0 = { x: FIRE.x - 0.7, z: FIRE.z + 1.9 };
    flames = []; hubLamps = []; winMat = winLight = lanternLight = lanternGlow = null;
    if(P.castle){buildPrologueCastle();return;}
    var fy = H(FIRE.x, FIRE.z), fire = new THREE.Group();
    fire.position.set(FIRE.x, fy, FIRE.z);
    var ringGeo = new THREE.DodecahedronGeometry(0.2, 0), ri, li;
    for (ri = 0; ri < 9; ri++) {
      var st = new THREE.Mesh(ringGeo, rockMat), ra = ri / 9 * Math.PI * 2;
      st.position.set(Math.cos(ra) * 0.62, 0.08, Math.sin(ra) * 0.62); st.scale.set(1, 0.7 + rand() * 0.4, 1);
      st.rotation.set(rand() * 3, rand() * 3, rand() * 3); st.castShadow = true; fire.add(st);
    }
    var logGeo = new THREE.CylinderGeometry(0.07, 0.08, 0.9, 6);
    for (li = 0; li < 3; li++) { var lg = new THREE.Mesh(logGeo, trunkMat); lg.rotation.z = Math.PI / 2 - 0.35; lg.rotation.y = li * 2.1; lg.position.y = 0.18; lg.castShadow = true; fire.add(lg); }
    [[0, 0.6, 0.3, 0xffd36b], [0.1, 0.45, 0.22, 0xff8a2a], [-0.12, 0.38, 0.2, 0xff5a1a]].forEach(function (f, idx) {
      var fm = new THREE.Mesh(new THREE.ConeGeometry(f[2], f[1] * 1.6, 6), new THREE.MeshBasicMaterial({ color: f[3], transparent: true, opacity: 0.92, fog: false }));
      fm.position.set(f[0], 0.3 + f[1] * 0.7, idx * 0.04); fm.userData.ph = idx * 1.7; fire.add(fm); flames.push(fm);
    });
    fireLight = new THREE.PointLight(0xff8a3c, 2.0, 16, 2); fireLight.position.set(0, 0.9, 0); fire.add(fireLight);
    emberPos = new Float32Array(emberN * 3); emberVel = []; emberLife = [];
    for (var ei = 0; ei < emberN; ei++) { emberVel.push([0, 0, 0]); emberLife.push(rand() * 2); }
    emberGeo = new THREE.BufferGeometry(); emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
    var embers = new THREE.Points(emberGeo, new THREE.PointsMaterial({ map: glowTex, color: 0xff9a40, size: 0.28, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    embers.frustumCulled = false; fire.add(embers);
    for (var e0 = 0; e0 < emberN; e0++) { resetEmber(e0); emberLife[e0] = rand() * 2; emberPos[e0 * 3 + 1] += emberLife[e0] * 1.2; }
    W(fire); addObs(FIRE.x, FIRE.z, 0.85);
    track(ringGeo); track(logGeo); track(emberGeo);

    if (P.b.kind === 'island') {
      if (P.dock) {
        var dock = new THREE.Group(), dk = P.dock, dockStart = dk.shore - 1.4, dockLen = 7;
        dock.position.set(dk.x0 + dk.dx * dockStart, 0, dk.z0 + dk.dz * dockStart); dock.rotation.y = Math.atan2(dk.dx, dk.dz);
        var plankGeo = new THREE.BoxGeometry(1.4, 0.09, 0.42), plankMat = new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 1, flatShading: true }), postGeo = new THREE.CylinderGeometry(0.07, 0.08, 1.6, 6), nPl = Math.floor(dockLen / 0.5);
        for (var pi = 0; pi < nPl; pi++) {
          var pl = new THREE.Mesh(plankGeo, plankMat); pl.position.set((rand() - 0.5) * 0.04, 0.34, pi * 0.5); pl.castShadow = pl.receiveShadow = true; dock.add(pl);
          if (pi % 3 === 0) for (var sd = -1; sd <= 1; sd += 2) { var po = new THREE.Mesh(postGeo, trunkMat); po.position.set(sd * 0.68, -0.3, pi * 0.5); po.castShadow = true; dock.add(po); }
        }
        var bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffd9a0, fog: false })); bulb.position.set(0.62, 1.7, (nPl - 1) * 0.5); dock.add(bulb);
        var lp = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.3, 6), trunkMat); lp.position.set(0.62, 1.0, (nPl - 1) * 0.5); dock.add(lp);
        lanternGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffb55c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8 })); lanternGlow.scale.set(1.8, 1.8, 1); lanternGlow.position.copy(bulb.position); dock.add(lanternGlow);
        lanternLight = new THREE.PointLight(0xffb55c, 0.8, 11, 2); lanternLight.position.copy(bulb.position); dock.add(lanternLight);
        W(dock); track(plankGeo); track(plankMat); track(postGeo);
      }
    } else {
      /* пещерный лагерь: три стоячих камня, фонари и ящики */
      var wmat = new THREE.MeshStandardMaterial({ color: new THREE.Color(P.b.pal.rock).multiplyScalar(1.15), roughness: 1, flatShading: true }); track(wmat);
      for (var si = 0; si < 4; si++) {
        var sa = si / 4 * 6.283 + 0.6, sx = FIRE.x + Math.cos(sa) * 4.6, sz = FIRE.z + Math.sin(sa) * 4.6;
        var stn = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.8 + (si % 2) * 0.8, 0.7), wmat); stn.position.set(sx, H(sx, sz) + 1.2, sz); stn.rotation.set(0.06 * si, sa, 0.08); stn.castShadow = true; W(stn); addObs(sx, sz, 0.7);
        if (si % 2 === 0) {
          var lamp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: P.b.envA.light, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9 }));
          lamp.scale.set(2.2, 2.2, 1); lamp.position.set(sx, H(sx, sz) + 3.1, sz); W(lamp); hubLamps.push(lamp);
        }
      }
      for (var cr = 0; cr < 3; cr++) {
        var cx2 = FIRE.x + 2.2 + cr * 0.6, cz2 = FIRE.z - 2.4 + (cr % 2) * 0.4, cb = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), timberMat);
        cb.position.set(cx2, H(cx2, cz2) + 0.3 + (cr === 2 ? 0.6 : 0), cz2); cb.rotation.y = cr; cb.castShadow = true; W(cb);
      }
      addObs(FIRE.x + 2.5, FIRE.z - 2.2, 1.0);
    }
    if (P.b.kind === 'island' && P.depth === 1 && S.prologueStage === 1) buildPrologueVillage();
  }

  /* ================= ШАХТА ================= */
  var mineRot = 0, mineFront = { x: 0, z: 0 }, mineBlockPos = { x: 0, z: 0 };
  function toWorld(lx, lz) {
    var s = Math.sin(mineRot), c = Math.cos(mineRot);
    return { x: P.mine.x + lx * c + lz * s, z: P.mine.z - lx * s + lz * c };
  }
  function buildMine() {
    var M = P.mine, my = H(M.x, M.z); mineGlows = [];
    mineRot = Math.atan2(P.hub.x - M.x, P.hub.z - M.z);
    mineFront = toWorld(0, 4.4); mineLight = null; mineGlows = []; return; /* шахту убрали: остаётся только невидимая точка появления мобов */
    var mine = new THREE.Group(); mine.position.set(M.x, my, M.z); mine.rotation.y = mineRot;
    var darkMat = new THREE.MeshBasicMaterial({ color: 0x040302 });
    var mineRock = new THREE.MeshStandardMaterial({ color: new THREE.Color(P.b.pal.rock).multiplyScalar(1.1), roughness: 1, flatShading: true });
    track(darkMat); track(mineRock);
    function blob(x, y, z, sx, sy, sz, r) { var m = new THREE.Mesh(rockGeo, mineRock); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(r, r * 2, r * 0.5); m.castShadow = true; m.receiveShadow = true; mine.add(m); }
    var hole = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.7, 2.2), darkMat); hole.position.set(0, 1.35, -0.7); mine.add(hole);
    blob(-2.3, 1.3, -0.4, 1.2, 1.9, 1.2, 0.3); blob(2.3, 1.3, -0.4, 1.2, 1.9, 1.2, 1.1); blob(0, 3.2, -0.5, 3.2, 0.9, 1.5, 0.2);
    blob(-1.8, 3.9, -2.0, 2.3, 1.6, 2.0, 0.7); blob(1.9, 4.2, -2.2, 2.5, 1.8, 2.1, 1.7); blob(0, 5.0, -2.9, 2.9, 2.0, 2.4, 2.4);
    blob(-3.9, 0.9, -1.4, 1.5, 1.3, 1.6, 0.9); blob(4.0, 1.0, -1.5, 1.6, 1.4, 1.5, 2.2);
    [-1.4, 1.4].forEach(function (x) { var p = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.9, 0.3), timberMat); p.position.set(x, 1.4, 0.55); p.castShadow = true; mine.add(p); });
    var beam = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.36, 0.38), timberMat); beam.position.set(0, 2.85, 0.55); beam.castShadow = true; mine.add(beam);
    var lampMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0, fog: false }); track(lampMat);
    [-2.0, 2.0].forEach(function (x) {
      var post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.5, 6), timberMat); post.position.set(x, 0.75, 1.5); mine.add(post);
      var lamp = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), lampMat); lamp.position.set(x, 1.65, 1.5); mine.add(lamp);
      var gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffb55c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.85 }));
      gl.scale.set(2.2, 2.2, 1); gl.position.copy(lamp.position); mine.add(gl); mineGlows.push(gl);
    });
    mineLight = new THREE.PointLight(0xffb060, 1.2, 14, 2); mineLight.position.set(0, 2.2, 2.2); mine.add(mineLight);
    var railMat = new THREE.MeshStandardMaterial({ color: 0x4b4b52, roughness: 0.6, metalness: 0.5, flatShading: true }); track(railMat);
    for (var rz = 0.4; rz < 6.4; rz += 0.62) { var wpS = toWorld(0, rz), yS = H(wpS.x, wpS.z) - my + 0.07; var sl = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 0.2), timberMat); sl.position.set(0, yS, rz); sl.receiveShadow = true; mine.add(sl); }
    [-0.42, 0.42].forEach(function (x) { for (var q0 = 0; q0 < 6; q0++) { var z0 = 0.4 + q0 * 1.0, wpR = toWorld(x, z0 + 0.5), yR = H(wpR.x, wpR.z) - my + 0.14; var rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 1.02), railMat); rail.position.set(x, yR, z0 + 0.5); mine.add(rail); } });
    var cartW = toWorld(0, 3.4), cart = new THREE.Group(); cart.position.set(0, H(cartW.x, cartW.z) - my + 0.35, 3.4);
    var cartBody = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.5, 1.3), new THREE.MeshStandardMaterial({ color: 0x5b4a3a, roughness: 0.8, flatShading: true })); cartBody.castShadow = true; cart.add(cartBody);
    var oreMat = new THREE.MeshStandardMaterial({ color: 0xffa24a, emissive: 0xff7a1a, emissiveIntensity: 0.9, roughness: 0.5, flatShading: true }); track(oreMat);
    for (var o1 = 0; o1 < 5; o1++) { var ore = new THREE.Mesh(new THREE.DodecahedronGeometry(0.17 + (o1 % 2) * 0.05, 0), oreMat); ore.position.set((o1 - 2) * 0.17, 0.34 + (o1 % 2) * 0.06, (o1 % 3 - 1) * 0.25); cart.add(ore); }
    mine.add(cart); addObs(cartW.x, cartW.z, 0.65);
    var crysMat = new THREE.MeshStandardMaterial({ color: 0x6ec6ff, emissive: 0x2a8cff, emissiveIntensity: 1.1, roughness: 0.3, flatShading: true }); track(crysMat);
    [[-3.2, 0.5, 1.0, 0.35], [3.3, 0.5, 0.6, 0.3], [-2.6, 0.4, 2.6, 0.22], [3.0, 0.4, 2.2, 0.26]].forEach(function (c, ci2) { var cr = new THREE.Mesh(new THREE.OctahedronGeometry(c[3], 0), crysMat); cr.position.set(c[0], c[1] + c[3], c[2]); cr.scale.y = 1.9; cr.rotation.set(0.2 * ci2, ci2, 0.15); mine.add(cr); });
    var signCv = document.createElement('canvas'); signCv.width = 256; signCv.height = 96;
    var g2 = signCv.getContext('2d'); g2.fillStyle = '#4a2f1c'; g2.fillRect(0, 0, 256, 96); g2.strokeStyle = '#b88a4a'; g2.lineWidth = 6; g2.strokeRect(5, 5, 246, 86);
    g2.fillStyle = '#f3dfb8'; g2.font = 'bold 40px Georgia, serif'; g2.textAlign = 'center'; g2.fillText(P.depth === 1 ? 'ШАХТА' : 'ГЛУБИНА ' + P.depth, 128, 46);
    g2.fillStyle = '#e07a5a'; g2.font = 'bold 22px Georgia, serif'; g2.fillText('ОПАСНО: ГОБЛИНЫ', 128, 77);
    var signTex = new THREE.CanvasTexture(signCv), signMat = new THREE.MeshBasicMaterial({ map: signTex }); track(signTex); track(signMat);
    var sign = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.68), signMat); sign.position.set(0, 3.15, 0.78); mine.add(sign);
    W(mine);
    mineBlockPos = toWorld(0, -0.1); addObs(mineBlockPos.x, mineBlockPos.z, 2.5);
    mineFront = toWorld(0, 4.4);
  }

  /* ================= ЛОКАЦИИ (лагеря гоблинов) ================= */
  var camps = [], campLabelRoot = null, villageNpcs = [];
  var FRONTIER_STORIES = ['Утопленная дорога смыла следы повозок. Гоблины утащили припасы к пристани.','Королевский знак на столбе сбит. Сигнальная вышка давно молчит.','В сосновой чаще тлеют костры гоблинских разведчиков.','Разбитый дозор не успел подать сигнал тревоги.','За серыми дюнами виден проход к старым каменным воротам.','Кристалл слабо светит из-за гоблинских укреплений.','Предводитель заперся за частоколом и охраняет путь к алтарю.'];
  var villageTalkEl = null;
  function closeVillageTalk() { if (villageTalkEl) { villageTalkEl.remove(); villageTalkEl = null; } S.paused = false; }
  function talkToVillager(npc) {
    if (villageTalkEl) return;
    var saved = S.prologueStage >= 2;
    var line = npc.kind === 'king' ? (S.barrierActivated ? (S.chapter2Stage === 0 ? 'Барьер поднят, но печать на Сером рубеже сняли изнутри. '+(S.grayCaseDone?'Твои улики подтверждают: это не случайный разлом. ':'')+'На Кривой гати, в глубине 15, пропал королевский дозор. Пройди туда и найди знак того, кто открыл врагу путь.' : S.chapter2Stage === 1 ? 'Ищи след пропавшего дозора на Кривой гати, глубина 15. Очисти лагеря и победи хранителя у алтаря.' : S.chapter2Stage === 2 ? 'На найденной печати — знак Ночного Ключа. Значит, предатель знает королевские руны. Его люди скрылись у Сторожевой башни, глубина 17. Останови их и принеси мне донесение.' : S.chapter2Stage === 3 ? 'След ведёт к Сторожевой башне на глубине 17. Победи стража у алтаря и найди донесение.' : S.chapter2Stage === 4 ? 'Донесение подтверждает предательство в королевской канцелярии. Имени пока нет, но мы перекрыли путь через башню и сохранили карту вражеских ходов. Я отправлю разведчиков по следу Ночного Ключа.' : 'Башня возвращена королевству. Разведчики ищут Ночной Ключ; следующая глава откроется после их донесения.') : S.prologueStage >= 4 ? 'Наш враг не исчезнет от одного удара. Найди древние кристаллы и установи их на рубежах: вместе они поднимут защитный барьер. Это даст королевству передышку.' : 'Я — король Эдгар. Маг призывал защитника, но гоблины исказили заклинание. Королевство теряет земли. Не победить бесконечную тьму одним ударом: нужно найти древние кристаллы и связать их защитным барьером. Начни с рубежа, а я соберу союзников. Войди в открывшийся портал, когда будешь готов.') : saved ? (npc.kind === 'elder' ? 'Ты дал нам время. Гонец уже отправлен к королю с вестью о спасённой деревне.' : 'Вожак пал, но война не окончена. Королевству нужны союзники и укреплённые земли.') : (npc.kind === 'elder' ? 'Гоблины окружили деревню. Разбей их лагеря, потом зажги алтарь: так выйдет их вожак.' : 'Жители укрылись в домах. Я прикрою площадь — доберись до лагерей и останови нападение.');
    if(npc.kind==='king' && ((S.level || 0) >= 10 || (M.runMax || 0) >= 10 || (LV && LV.depth >= 10)) && !S.magnetUnlocked){
      giveMagnet();
      line = 'Ты достиг десятой глубины, герой. Королевские кузнецы подготовили магнит: он притянет к тебе золото, вещи и сундуки. Магнит можно включать и выключать кнопкой на панели.';
    }
    if(npc.kind==='king' && S.prologueStage<4){S.prologueStage=4;if(LV){LV.cleared=true;activatePortal();}saveDirty=true;try{saveGame();refreshQuest();}catch(eK){}}
    if(npc.kind==='king' && S.barrierActivated && (S.chapter2Stage===0 || S.chapter2Stage===2 || S.chapter2Stage===4)){S.chapter2Stage++;saveDirty=true;try{saveGame();refreshQuest();}catch(eChapter){}}
    if (!document.getElementById('villageTalkStyle')) {
      var st=document.createElement('style'); st.id='villageTalkStyle'; st.textContent='#villageTalk{position:fixed;inset:0;z-index:100020;display:grid;place-items:center;padding:18px;box-sizing:border-box;background:#09070bd9;color:#f5e5ce;font-family:var(--font-body,system-ui,sans-serif)}#villageTalk .talkCard{width:min(520px,100%);box-sizing:border-box;padding:clamp(22px,4vw,32px);border:1px solid #bd8a4c;border-radius:14px;background:linear-gradient(145deg,#30201a,#130e0e);box-shadow:0 20px 70px #000b}#villageTalk small{color:#ffb36b;letter-spacing:.14em;font-weight:800}#villageTalk h2{margin:8px 0 12px;color:#ffe3b9;font:700 28px/1.1 var(--font-display,Georgia,serif)}#villageTalk p{margin:0 0 22px;line-height:1.6;font-size:16px}#villageTalk button{width:100%;border:1px solid #ffd28d;border-radius:9px;padding:12px;background:linear-gradient(#ffbd78,#e7793d);color:#28150e;font:700 15px var(--font-body,system-ui,sans-serif);cursor:pointer}'; document.head.appendChild(st);
    }
    var dlg=document.createElement('section'); dlg.id='villageTalk'; dlg.setAttribute('role','dialog'); dlg.setAttribute('aria-modal','true'); dlg.setAttribute('aria-labelledby','villageTalkName'); dlg.tabIndex=-1;
    var card=document.createElement('div'); card.className='talkCard'; var eyebrow=document.createElement('small'); eyebrow.textContent=npc.kind==='king'?'КОРОЛЕВСКАЯ АУДИЕНЦИЯ':'ПОГРАНИЧНАЯ ДЕРЕВНЯ'; var name=document.createElement('h2'); name.id='villageTalkName'; name.textContent=npc.name; var text=document.createElement('p'); text.textContent=line; var button=document.createElement('button'); button.type='button'; button.textContent='Продолжить';
    card.append(eyebrow,name,text,button); dlg.appendChild(card); document.body.appendChild(dlg); villageTalkEl=dlg; S.paused=true;
    button.addEventListener('click',closeVillageTalk); dlg.addEventListener('pointerdown',function(e){if(e.target===dlg)closeVillageTalk();}); dlg.addEventListener('keydown',function(e){if(e.key==='Escape'){e.preventDefault();closeVillageTalk();}}); button.focus();
  }
  function buildCamps(n) {
    if(P.castle){camps=[];return;}
    var b = P.b, flagMat = new THREE.MeshStandardMaterial({ color: 0xb02a22, roughness: 1, flatShading: true, side: THREE.DoubleSide });
    var tentMats = b.tent.map(function (c) { return new THREE.MeshStandardMaterial({ color: c, roughness: 1, flatShading: true }); });
    track(flagMat); tentMats.forEach(track);
    var villageTents=b.kind==='island'&&P.depth<=3, tentGeo=null,tentDoorGeo=null,tentDoorMat=null,tentPoleGeo=null;
    if(villageTents){
      var tentShape=new THREE.Shape();tentShape.moveTo(-1.1,0);tentShape.lineTo(1.1,0);tentShape.lineTo(0,1.75);tentShape.closePath();
      tentGeo=track(new THREE.ExtrudeGeometry(tentShape,{depth:1.9,bevelEnabled:false}));tentGeo.translate(0,0,-.95);
      var doorShape=new THREE.Shape();doorShape.moveTo(-.39,.02);doorShape.lineTo(.39,.02);doorShape.lineTo(0,1.12);doorShape.closePath();
      tentDoorGeo=track(new THREE.ShapeGeometry(doorShape));tentDoorMat=track(new THREE.MeshStandardMaterial({color:0x241d19,side:THREE.DoubleSide,roughness:1}));
      tentPoleGeo=track(new THREE.CylinderGeometry(.055,.075,2.1,6));
    }
    function addVillageTent(group,x,y,z,scale,mat){
      var t=new THREE.Group();t.position.set(x,y,z);t.scale.setScalar(scale);group.add(t);
      var canvas=new THREE.Mesh(tentGeo,mat);canvas.castShadow=true;canvas.receiveShadow=true;t.add(canvas);
      var doorway=new THREE.Mesh(tentDoorGeo,tentDoorMat);doorway.position.z=.965;t.add(doorway);
      var pole=new THREE.Mesh(tentPoleGeo,timberMat);pole.rotation.x=Math.PI/2;pole.position.y=1.72;pole.castShadow=true;t.add(pole);
    }
    campLabelRoot = $('floaters'); camps = [];
    P.sites.forEach(function (st, i) {
      var campSteps = [0,2,5,9,15], campScale = Math.min(1, Math.max(0, (P.depth - 1) / 15));
      var lvl = enemyLvl(P.depth, i) + (GAME_MODE !== 'travel' ? Math.round(campSteps[i % 5] * campScale) : 0), boss = i === P.sites.length - 1;
      var c = { idx: i, lvl: lvl, name: b.names[i % b.names.length], x: st.x, z: st.z, y: H(st.x, st.z), total: P.totals[i], boss: false, goblins: [], cleared: false, ease: easeAt(P.depth, i, P.sites.length) };
      if (P.largeRegion) c.story = FRONTIER_STORIES[i] || '';
      var g = new THREE.Group(); g.position.set(c.x, c.y, c.z); g.rotation.y = rand() * 6.28;
      if(villageTents){addVillageTent(g,-1.6,.02,.4,1,tentMats[c.idx%3]);addVillageTent(g,1.7,.02,-.9,.76,tentMats[(c.idx+1)%3]);}
      else{var tent = new THREE.Mesh(new THREE.ConeGeometry(1.15, 1.7, 5), tentMats[c.idx % 3]); tent.position.set(-1.6, 0.8, 0.4); tent.castShadow = true; g.add(tent);
      var tent2 = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.3, 5), tentMats[(c.idx + 1) % 3]); tent2.position.set(1.7, 0.6, -0.9); tent2.castShadow = true; g.add(tent2);}
      for (var q = 0; q < 6; q++) { var st2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), rockMat), an = q / 6 * 6.283; st2.position.set(Math.cos(an) * 0.5, 0.08, Math.sin(an) * 0.5); st2.rotation.set(q, q * 2, 0); g.add(st2); }
      c.flame = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.7, 6), new THREE.MeshBasicMaterial({ color: 0xff9a3a, transparent: true, opacity: 0.92, fog: false })); c.flame.position.y = 0.45; g.add(c.flame);
      c.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff9a40, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8, fog: false })); c.glow.scale.set(2.4, 2.4, 1); c.glow.position.y = 0.7; g.add(c.glow);
      var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.8, 5), timberMat); pole.position.set(0.2, 1.4, 1.9); pole.castShadow = true; g.add(pole);
      c.flag = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.6), flagMat.clone()); c.flag.position.set(0.68, 2.4, 1.9); g.add(c.flag);
      for (var cr = 0; cr < 3; cr++) { var crate = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), timberMat); crate.position.set(-0.6 + cr * 0.55, 0.25 + (cr === 1 ? 0.5 : 0), -1.7); crate.rotation.y = cr; crate.castShadow = true; g.add(crate); }
      if (P.largeRegion && (c.idx === 1 || c.idx === 4 || c.idx === P.sites.length - 1)) {
        var landmarkWood = new THREE.MeshStandardMaterial({ color:0x493326, roughness:1, flatShading:true });
        var landmarkStone = new THREE.MeshStandardMaterial({ color:0x62584f, roughness:1, flatShading:true });
        function landmarkPart(geo, mat, x, y, z, rz) { var lm = new THREE.Mesh(geo, mat); lm.position.set(x,y,z); if (rz) lm.rotation.z = rz; lm.castShadow = true; lm.receiveShadow = true; g.add(lm); }
        function landmarkObs(x, z, r) { var sn = Math.sin(g.rotation.y), cs = Math.cos(g.rotation.y); addObs(c.x + x * cs + z * sn, c.z - x * sn + z * cs, r); }
        if (c.idx === 1) {
          for (var wxi = 0; wxi < 4; wxi++) { var wa = wxi * Math.PI / 2 + 0.6, wx = Math.cos(wa) * 1.35, wz = Math.sin(wa) * 1.35; landmarkPart(new THREE.BoxGeometry(0.24,4.2,0.24),landmarkWood,wx,2.1,wz,(wxi % 2 ? -0.07 : 0.07)); landmarkObs(wx,wz,0.34); }
          landmarkPart(new THREE.BoxGeometry(3.1,0.24,0.24),landmarkWood,0,3.8,0,0); landmarkPart(new THREE.BoxGeometry(3.1,0.2,0.22),landmarkWood,0,2.2,0,0);
          landmarkPart(new THREE.BoxGeometry(1.7,0.22,0.22),landmarkWood,-0.55,5.0,0.1,-0.22);
        }
        if (c.idx === 4) {
          landmarkPart(new THREE.BoxGeometry(0.7,3.4,0.7),landmarkStone,-2.8,1.7,2.7,0.06); landmarkObs(-2.8,2.7,0.48); landmarkPart(new THREE.BoxGeometry(0.7,2.7,0.7),landmarkStone,2.8,1.35,2.7,-0.08); landmarkObs(2.8,2.7,0.48);
          landmarkPart(new THREE.BoxGeometry(5.5,0.62,0.8),landmarkStone,0,3.2,2.7,0.04);
        }
        if (c.idx === P.sites.length - 1) {
          for (var fx = 0; fx < 7; fx++) { var fh = 1.65 + (fx % 3) * 0.32, fp = new THREE.Mesh(new THREE.CylinderGeometry(0.09,0.16,fh,5),landmarkWood); fp.position.set(-3.3 + fx * 1.1,fh * 0.5,-2.9); fp.rotation.z = (fx % 2 ? 0.08 : -0.06); fp.castShadow = true; g.add(fp); landmarkObs(-3.3 + fx * 1.1,-2.9,0.25); }
          landmarkPart(new THREE.BoxGeometry(7.5,0.22,0.22),landmarkWood,0,1.35,-2.8,0);
        }
      }
      W(g); c.group = g;
      var s = Math.sin(g.rotation.y), co = Math.cos(g.rotation.y);
      addObs(c.x - 1.6 * co + 0.4 * s, c.z + 1.6 * s + 0.4 * co, 1.0); addObs(c.x, c.z, 0.55);
      c.tag = document.createElement('div'); c.tag.className = 'ctag'; campLabelRoot.appendChild(c.tag);
      camps.push(c);
    });
  }

  /* ================= ПОРТАЛ ================= */
  var portal = null;
  function buildPortal() {
    var pp = P.portal, b = P.b, g = new THREE.Group(), y0 = H(pp.x, pp.z);
    g.position.set(pp.x, y0, pp.z); g.rotation.y = Math.atan2(P.hub.x - pp.x, P.hub.z - pp.z);
    var villageStone=b.kind==='island'&&P.depth<=3;
    var stone = new THREE.MeshStandardMaterial({ color: villageStone?0x817666:0x6a6a74, roughness: 1, flatShading: !villageStone }); track(stone);
    var col = b.envA.light.clone().lerp(new THREE.Color(0xb090ff), 0.45);
    var add = function (geo, mat, x, y, z) { var m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
    /* Вариант 4: отдельное разрушенное святилище-переход, не круглый сюжетный алтарь. */
    var shrineDark=track(new THREE.MeshStandardMaterial({color:villageStone?0x65594f:0x454452,roughness:1,flatShading:true}));
    var slab=add(new THREE.CylinderGeometry(3.15,3.45,.34,12),stone,0,.17,0);
    var innerSlab=add(new THREE.CylinderGeometry(2.55,2.82,.22,12),shrineDark,0,.45,0);
    var shrineParts=[[-1.65,.95,.0,.72,1.05,.88,-.12],[1.65,1.10,.0,.78,1.20,.92,.10],[-1.05,1.95,.0,.82,.72,.68,-.22],[1.05,2.15,.0,.95,.76,.70,.18],[0,2.55,.0,.72,.62,.60,.36]];
    shrineParts.forEach(function(q,i){var m=add(new THREE.BoxGeometry(q[4],q[5],q[6]),i%2?stone:shrineDark,q[0],q[1],q[2]);m.rotation.z=q[7];});
    for(var rb=0;rb<9;rb++){var ra=rb/9*6.283, rr=2.82; add(new THREE.DodecahedronGeometry(.18+rb%3*.07,0),rb%2?stone:shrineDark,Math.cos(ra)*rr,.62,Math.sin(ra)*rr);}
    var ringMat = new THREE.MeshStandardMaterial({ color: 0x4a4a58, emissive: col, emissiveIntensity: 0, roughness: 0.6, flatShading: true }); track(ringMat);
    /* Маленький кристалл — сердце святилища; после открытия за ним появляется вертикальный разлом. */
    var pedestal=add(new THREE.CylinderGeometry(.62,.82,.28,10),shrineDark,0,.72,0);
    var core = add(new THREE.OctahedronGeometry(.48, 0), ringMat, 0, 1.58, .08); core.scale.set(.70, 1.65, .70); core.rotation.z = .18;
    var runeMat = new THREE.MeshStandardMaterial({ color: 0x2a2a38, emissive: col, emissiveIntensity: 0, flatShading: true }); track(runeMat);
    for (var k = 0; k < 5; k++) { var an = k / 5 * 6.283, rn = add(new THREE.BoxGeometry(0.18, 0.12, 0.3), runeMat, Math.cos(an) * 2.0, .62, Math.sin(an) * 2.0); rn.rotation.y = -an; }
    var discMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
      uniforms: { t: { value: 0 }, act: { value: 0.12 }, c1: { value: col.clone() }, c2: { value: new THREE.Color(0xffffff) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform float t; uniform float act; uniform vec3 c1; uniform vec3 c2; varying vec2 vUv;' +
        'void main(){ vec2 p = vUv*2.0-1.0; float r = length(p); if(r>1.0) discard; float a = atan(p.y,p.x);' +
        'float s = sin(a*3.0 + r*9.0 - t*2.4)*0.5+0.5; float s2 = sin(a*5.0 - r*6.0 + t*1.7)*0.5+0.5;' +
        'vec3 col = mix(c1, c2, s*s2); float al = (1.0-r*r)*(0.35+0.65*s)*act; gl_FragColor = vec4(col*al*1.6, al); }'
    });
    var disc = new THREE.Mesh(new THREE.CircleGeometry(1, 40), discMat); disc.scale.set(.72, 1.55, 1); disc.position.set(0, 2.75, 0); g.add(disc);
    var beamMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }); track(beamMat);
    var beam = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.8, 90, 16, 1, true), beamMat); beam.position.y = 45; beam.visible = false; g.add(beam);
    var glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: col, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false })); glow.scale.set(6.5, 6.5, 1); glow.position.y = 2.75; g.add(glow);
    var light = new THREE.PointLight(col, 0, 26, 2); light.position.set(0, 3, 1.5); g.add(light);
    W(g); track(discMat);
    [-1.8, 1.8].forEach(function (x) { var s = Math.sin(g.rotation.y), c = Math.cos(g.rotation.y); addObs(pp.x + x * c, pp.z - x * s, 0.55); });
    portal = { g: g, x: pp.x, z: pp.z, y: y0, ringMat: ringMat, runeMat: runeMat, discMat: discMat, beam: beam, beamMat: beamMat, glow: glow, light: light, active: false, act: 0, hintT: 0, col: col };
  }
  var altar = null, frontierCrystal = null;
  var CRYSTAL_STAGES = [
    { depth:3, name:'Серый рубеж', goal:'Первый кристалл', sub:'Первая вылазка королевства. Очисти лагеря, победи вожака и найди кристалл у алтаря.', color:0x9b6cff, glow:0x5c28bd },
    { depth:5, name:'Осколочный утёс', goal:'Второй кристалл', sub:'Враг расколол древний маяк. Очисти лагеря, победи предводителя и верни второй кристалл.', color:0x63d7df, glow:0x187e91 },
    { depth:7, name:'Пепельный лес', goal:'Третий кристалл', sub:'Пепельный лес поглотил дозорный камень. Пройди сквозь чащу, одолей хранителя и верни третий кристалл.', color:0xffb84a, glow:0x9c5b12 },
    { depth:9, name:'Затопленный архив', goal:'Четвёртый кристалл', sub:'Под водой скрыта память старого королевства. Очисти руины, победи стража архива и забери четвёртый кристалл.', color:0x87d862, glow:0x397c28 },
    { depth:11, name:'Стеклянный хребет', goal:'Пятый кристалл', sub:'На хребте бушует магический шторм. Разбей вражеский лагерь, одолей буревого вожака и верни пятый кристалл.', color:0x74a7ff, glow:0x3159b0 },
    { depth:13, name:'Сердце Разлома', goal:'Шестой кристалл', sub:'Последний узел удерживает разлом. Сразись с его защитником и принеси шестой кристалл к барьеру.', color:0xff667c, glow:0x982c49 }
  ];
  var CRYSTAL_KEYS = ['firstCrystal','secondCrystal','thirdCrystal','fourthCrystal','fifthCrystal','sixthCrystal'];
  var CRYSTAL_ORDINALS = ['Первый','Второй','Третий','Четвёртый','Пятый','Шестой'];
  function crystalIndexAtDepth(depth) { for(var ci=0;ci<CRYSTAL_STAGES.length;ci++) if(CRYSTAL_STAGES[ci].depth===depth) return ci; return -1; }
  function crystalFound(index) { return index>=0 && !!S[CRYSTAL_KEYS[index]]; }
  function crystalCount() { var n=0; for(var ci=0;ci<CRYSTAL_KEYS.length;ci++) if(crystalFound(ci)) n++; return n; }
  function crystalGateOpen(index) { return index===0 ? S.prologueStage>=4 : index===1 ? !!S.firstOutpost : crystalFound(index-1); }
  function buildAltar() {
    var ap = P.altar, g = new THREE.Group(), y0 = H(ap.x, ap.z);
    g.position.set(ap.x, y0, ap.z);
    var stone = new THREE.MeshStandardMaterial({ color: 0x4a4650, roughness: 1, flatShading: true }), runeMat = new THREE.MeshStandardMaterial({ color: 0x2a1a1a, emissive: 0xff3a1a, emissiveIntensity: 0.05, flatShading: true }); track(stone); track(runeMat);
    var add = function (geo, mat, x, y, z) { var m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
    add(new THREE.CylinderGeometry(2.0, 2.3, 0.3, 8), stone, 0, 0.15, 0); add(new THREE.CylinderGeometry(1.4, 1.6, 0.35, 8), stone, 0, 0.45, 0);
    add(new THREE.BoxGeometry(0.9, 1.5, 0.9), stone, 0, 1.4, 0);
    for (var k = 0; k < 4; k++) { var an = k * 1.571 + 0.78; add(new THREE.BoxGeometry(0.3, 1.1, 0.3), stone, Math.cos(an) * 1.5, 0.95, Math.sin(an) * 1.5); }
    var rune = add(new THREE.BoxGeometry(0.5, 0.5, 0.12), runeMat, 0, 1.5, 0.48);
    var flame = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.9, 6), new THREE.MeshBasicMaterial({ color: 0xff4a1a, transparent: true, opacity: 0.9, fog: false })); flame.position.y = 2.6; flame.visible = false; g.add(flame); track(flame.material);
    var glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff4a1a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false })); glow.scale.set(5, 5, 1); glow.position.y = 2.4; g.add(glow);
    var light = new THREE.PointLight(0xff4a1a, 0, 18, 2); light.position.set(0, 2.6, 0); g.add(light);
    var hit = new THREE.Mesh(new THREE.SphereGeometry(2.2, 8, 6), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })); hit.position.y = 1.2; hit.userData.altar = true; g.add(hit); track(hit.material);
    W(g); addObs(ap.x, ap.z, 1.1);
    altar = { g: g, x: ap.x, z: ap.z, y: y0, isAltar: true, ready: true, used: false, runeMat: runeMat, flame: flame, glow: glow, light: light, act: 0 };
  }
  function buildFrontierCrystal() {
    if (!P.frontierMission || !P.altar) return;
    var x=P.altar.x, z=P.altar.z, y=H(x,z), g=new THREE.Group(); g.position.set(x,y,z);
    var crystalIndex=crystalIndexAtDepth(P.depth), crystalStage=CRYSTAL_STAGES[crystalIndex], crystalNo=crystalIndex+1, crystalColor=crystalStage.color, crystalGlow=crystalStage.glow;
    var base=new THREE.MeshStandardMaterial({color:0x393246,roughness:.72,metalness:.28,flatShading:true}), crystalMat=new THREE.MeshStandardMaterial({color:crystalColor,emissive:crystalGlow,emissiveIntensity:1.15,metalness:.42,roughness:.24,flatShading:true}); track(base); track(crystalMat);
    var plinth=new THREE.Mesh(new THREE.CylinderGeometry(.85,1.05,.38,8),base); plinth.position.y=.2; plinth.castShadow=true; g.add(plinth);
    var shard=new THREE.Mesh(new THREE.OctahedronGeometry(.92,0),crystalMat); shard.position.y=1.48; shard.scale.set(.78,1.55,.78); shard.rotation.z=.18; shard.castShadow=true; shard.userData.frontierCrystal=true; g.add(shard);
    var glow=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex,color:crystalColor,transparent:true,opacity:.75,depthWrite:false,blending:THREE.AdditiveBlending})); glow.scale.set(4.4,4.4,1); glow.position.y=1.4; g.add(glow);
    var light=new THREE.PointLight(crystalColor,1.3,12,2); light.position.y=1.6; g.add(light); W(g);
    var tag=document.createElement('div'); tag.className='ctag'; tag.style.color=crystalNo===2?'#aaf7f0':'#d6b7ff'; tag.textContent='Кристалл рубежа · запечатан'; $('floaters').appendChild(tag);
    frontierCrystal={g:g,shard:shard,glow:glow,light:light,x:x,z:z,y:y,tag:tag,revealed:false,collected:false,number:crystalNo}; g.visible=false; tag.style.display='none';
  }
  function revealFrontierCrystal() { if(!frontierCrystal || frontierCrystal.collected) return; frontierCrystal.revealed=true; frontierCrystal.g.visible=true; frontierCrystal.tag.style.display=''; frontierCrystal.tag.textContent=CRYSTAL_ORDINALS[frontierCrystal.number-1]+' защитный кристалл · подобрать'; }
  function collectFrontierCrystal() { if(!frontierCrystal || frontierCrystal.collected || !LV || !LV.frontierMission || !LV.cleared) return; frontierCrystal.collected=true; frontierCrystal.g.visible=false; frontierCrystal.tag.style.display='none'; S[CRYSTAL_KEYS[frontierCrystal.number-1]]=true; S.prologueStage=Math.max(5,S.prologueStage|0); activatePortal(); saveDirty=true; try{saveGame();refreshQuest();}catch(e){} var st=CRYSTAL_STAGES[frontierCrystal.number-1]; toast('<b>'+st.goal+' найден!</b> Осколок усилил будущий защитный барьер и открыл путь дальше.',st.color===0x63d7df?'#aaf7f0':'#ffe0a6'); sfx('portal'); addRing(frontierCrystal.x,frontierCrystal.y+1.4,frontierCrystal.z,st.color,5,1); }
  var outpost = null, regionFinds = [];
  function buildFrontierFinds() {
    if (!P.largeRegion) return;
    var clues = [
      { name: 'Записка у пристани', text: '«Мы увели жителей вглубь острова. Гоблины пришли не за добычей — они ищут что-то под древним алтарём.»', color: 0xe7bd72 },
      { name: 'Знак дозора', text: 'На обломке вырезано: «Сигнальные огни погасли один за другим. Кто-то заранее показал захватчикам дорогу.»', color: 0x94c9d5 },
      { name: 'Осколок у ворот', text: 'Кристалл отвечает тихим светом. На мгновение в нём отражается королевский герб — и чужая рука, снимающая печать.', color: 0xc49cff }
    ];
    var anchors = [P.sites[0], P.sites[3], P.sites[5] || P.sites[P.sites.length - 1]], offsets = [[0,5],[5,0],[0,-5],[-5,0],[7,4],[-7,-4],[4,-7]];
    clues.forEach(function (clue, index) {
      if (S.grayFinds[index]) return;
      var base = anchors[index] || P.hub, x = base.x, z = base.z;
      for (var oi = 0; oi < offsets.length; oi++) { var tx = base.x + offsets[oi][0], tz = base.z + offsets[oi][1]; if (canStand(tx, tz) && Math.hypot(tx - P.hub.x, tz - P.hub.z) > 10) { x = tx; z = tz; break; } }
      var y = H(x, z), g = new THREE.Group(); g.position.set(x, y, z);
      var stone = new THREE.MeshStandardMaterial({ color: 0x51483e, roughness: .9, flatShading: true }), metal = new THREE.MeshStandardMaterial({ color: clue.color, emissive: clue.color, emissiveIntensity: .28, metalness: .55, roughness: .38, flatShading: true }); track(stone); track(metal);
      var plinth = new THREE.Mesh(new THREE.CylinderGeometry(.42,.55,.22,7), stone); plinth.position.y=.11; g.add(plinth);
      var relic = new THREE.Mesh(index === 1 ? new THREE.TorusGeometry(.24,.055,5,9) : new THREE.OctahedronGeometry(.28,0), metal); relic.position.y=.57; relic.rotation.x=index===1?Math.PI/2:.2; relic.castShadow=true; g.add(relic);
      var hit = new THREE.Mesh(new THREE.SphereGeometry(.72,6,5), new THREE.MeshBasicMaterial({ color:0xffffff, transparent:true, opacity:0, depthWrite:false })); hit.position.y=.48; g.add(hit);
      var glow = new THREE.Sprite(new THREE.SpriteMaterial({ map:glowTex, color:clue.color, transparent:true, opacity:.58, depthWrite:false, blending:THREE.AdditiveBlending })); glow.scale.set(2.2,2.2,1); glow.position.y=.7; g.add(glow);
      W(g);
      var tag = document.createElement('div'); tag.className='ctag'; tag.style.color='#'+('000000'+clue.color.toString(16)).slice(-6); tag.textContent=clue.name+' · исследовать'; $('floaters').appendChild(tag);
      var f={isRegionFind:true,index:index,name:clue.name,text:clue.text,color:clue.color,x:x,z:z,y:y,g:g,hit:hit,glow:glow,tag:tag}; hit.userData.regionFindRef=f; regionFinds.push(f);
      tag.addEventListener('click',function(ev){ev.stopPropagation();if(S.paused||transitioning)return;sfxInit();player.target=null;player.pending=f;player.dest={x:f.x,z:f.z};});
    });
  }
  function collectRegionFind(f) {
    if (!f || S.grayFinds[f.index]) return;
    S.grayFinds[f.index]=true; f.g.visible=false; if(f.tag)f.tag.style.display='none'; player.pending=null; player.dest=null;
    var reward=0, complete=S.grayFinds.length===3&&S.grayFinds.every(Boolean);
    if(complete&&!S.grayCaseDone){S.grayCaseDone=true;reward=150+20*S.level;S.gold+=reward;}
    saveDirty=true; saveGame();
    if(reward) toast('<b>Тайна Серого рубежа раскрыта</b><br>Печать на осколке совпадает с отметкой в записке. Кто-то снял защиту с рубежа. Имя пока неизвестно.<br>Награда: '+reward+' золотых.','#ffd27b');
    else toast('<b>'+f.name+'</b><br>'+f.text,'#ead4b5');
    refreshQuest(); sfx('portal'); addRing(f.x,f.y+.7,f.z,f.color,2.6,.7);
  }
  function buildOutpost() {
    if (!P.outpostMission) return;
    var x=P.hub.x+8, z=P.hub.z+2, y=H(x,z), g=new THREE.Group(); g.position.set(x,y,z);
    var stone=new THREE.MeshStandardMaterial({color:0x615347,roughness:.92,flatShading:true}), wood=new THREE.MeshStandardMaterial({color:0x583421,roughness:.95,flatShading:true}), iron=new THREE.MeshStandardMaterial({color:0x99713d,metalness:.45,roughness:.55}); track(stone); track(wood); track(iron);
    function add(geo,mat,px,py,pz){var m=new THREE.Mesh(geo,mat);m.position.set(px,py,pz);m.castShadow=true;m.receiveShadow=true;g.add(m);return m;}
    add(new THREE.CylinderGeometry(4.2,4.6,.32,8),stone,0,.16,0);
    [[-3,-2.8,0],[3,-2.8,0],[-3,2.8,0],[3,2.8,0]].forEach(function(q){add(new THREE.BoxGeometry(.4,2.2,.4),wood,q[0],1.25,q[1]);});
    add(new THREE.BoxGeometry(6.4,.28,.3),wood,0,1.55,-2.8); add(new THREE.BoxGeometry(6.4,.28,.3),wood,0,1.55,2.8); add(new THREE.BoxGeometry(.3,.28,5.2),wood,-3,1.55,0); add(new THREE.BoxGeometry(.3,.28,5.2),wood,3,1.55,0);
    add(new THREE.BoxGeometry(2.2,.8,1.3),wood,0,.72,0); add(new THREE.BoxGeometry(.18,4,.18),iron,0,3.05,0);
    var flag=add(new THREE.PlaneGeometry(1.7,1.05),new THREE.MeshStandardMaterial({color:0x762c2b,side:THREE.DoubleSide,roughness:.9,flatShading:true}),.9,3.55,0); track(flag.material); flag.userData.outpostFlag=true;
    var badge=add(new THREE.OctahedronGeometry(.28,0),iron,0,1.38,.68); badge.rotation.y=.78;
    W(g); var tag=document.createElement('div'); tag.className='ctag'; tag.style.color='#ffc478'; tag.textContent='Аванпост · занят врагом'; $('floaters').appendChild(tag); tag.style.visibility='hidden';
    outpost={g:g,flag:flag,x:x,z:z,y:y,tag:tag,revealed:false,claimed:false,isOutpost:true};
  }
  function revealOutpost() { if(!outpost || outpost.claimed) return; outpost.revealed=true; outpost.tag.textContent='Знамя аванпоста · поднять'; outpost.tag.style.visibility=''; }
  function claimOutpost() { if(!outpost || outpost.claimed || !LV || !LV.outpostMission || !LV.cleared) return; outpost.claimed=true; S.firstOutpost=true; outpost.flag.material.color.setHex(0xe1ad4f); outpost.tag.textContent='Аванпост отбит · путь открыт'; activatePortal(); saveDirty=true; try{saveGame();refreshQuest();}catch(e){} toast('<b>Аванпост отбит!</b> Знамя королевства поднято — портал дальше открыт.','#ffc478'); sfx('portal'); addRing(outpost.x,outpost.y+2.4,outpost.z,0xffc478,4,1); }
  function activatePortal() {
    if (!portal || portal.active) return;
    portal.active = true; portal.beam.visible = true;
  }
  /* ================= ЧАСТИЦЫ ВОЗДУХА: светлячки, споры, снег, угли ================= */
  var motes = null, moteMat = null, moteGeo = null, motePos = null, moteBase = [];
  function buildMotes() {
    var M = P.b.mote, n = Math.round(M.n * (isMobile ? 0.7 : 1));
    motePos = new Float32Array(n * 3); moteBase = [];
    for (var i = 0; i < n; i++) moteBase.push([rand() * 70 - 35, rand() * 70 - 35, rand() * 6.28, rand()]);
    moteGeo = new THREE.BufferGeometry(); moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    moteMat = new THREE.PointsMaterial({ map: glowTex, color: M.color, size: M.size, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: M.op[0] });
    motes = new THREE.Points(moteGeo, moteMat); motes.frustumCulled = false; W(motes); track(moteGeo); track(moteMat);
  }
  function updateMotes(t, px, pz) {
    var M = P.b.mote, n = moteBase.length, hr = M.h[1] - M.h[0];
    for (var i = 0; i < n; i++) {
      var b = moteBase[i], x = px + ((b[0] - px + 35) % 70 + 70) % 70 - 35, z = pz + ((b[1] - pz + 35) % 70 + 70) % 70 - 35;
      var base = Math.max(H(x, z), P.liqLevel > -50 ? P.liqLevel : -99), hh;
      if (M.rise) { var ph = (((t * Math.abs(M.rise) * 0.25 + b[3]) % 1) + 1) % 1; hh = M.h[0] + (M.rise > 0 ? ph : 1 - ph) * hr; }
      else hh = M.h[0] + b[3] * hr + Math.sin(t * 0.8 + b[2] * 2) * 0.35;
      motePos[i * 3] = x + Math.sin(t * 0.5 + b[2]) * 0.9; motePos[i * 3 + 1] = base + hh; motePos[i * 3 + 2] = z + Math.cos(t * 0.45 + b[2]) * 0.9;
    }
    moteGeo.attributes.position.needsUpdate = true;
  }

  /* ================= ОСВЕЩЕНИЕ УРОВНЯ ================= */
  var envA = DUSK, envB = NIGHT, mix = 0, mixTarget = 0, tmpV = new THREE.Vector3(), sunDirNow = new THREE.Vector3(), cloudTmp = new THREE.Color();
  var playerLight = null;
  function applyState(m) {
    var A = envA, B = envB;
    skyUniforms.top.value.lerpColors(A.top, B.top, m);
    skyUniforms.horizon.value.lerpColors(A.hor, B.hor, m);
    skyUniforms.sunColor.value.lerpColors(A.sunCol, B.sunCol, m);
    skyUniforms.sunSharp.value = lerp(A.sharp, B.sharp, m);
    tmpV.lerpVectors(A.dir, B.dir, m).normalize(); sunDirNow.copy(tmpV); skyUniforms.sunDir.value.copy(tmpV);
    sun.color.lerpColors(A.light, B.light, m); sun.intensity = lerp(A.lightI, B.lightI, m);
    hemi.color.lerpColors(A.hemiS, B.hemiS, m); hemi.groundColor.lerpColors(A.hemiG, B.hemiG, m); hemi.intensity = lerp(A.hemiI, B.hemiI, m);
    scene.fog.color.copy(skyUniforms.horizon.value); scene.fog.density = lerp(A.fog, B.fog, m);
    if (liquidMat) { liquidMat.color.lerpColors(A.liq, B.liq, m); liquidMat.specular.lerpColors(A.spec, B.spec, m); }
    starMat.opacity = lerp(A.stars, B.stars, m) * sstep(0.35, 1, m);
    cloudTmp.lerpColors(A.cloud, B.cloud, m);
    for (var i = 0; i < cloudBlobs.length; i++) cloudBlobs[i].material.color.copy(cloudTmp).multiplyScalar(cloudBlobs[i].userData.shade);
    if (winMat) { winMat.color.lerpColors(A.win, B.win, m); winLight.intensity = lerp(0.6, 2.2, m); }
    if (lanternLight) { lanternLight.intensity = lerp(0.8, 2.4, m); lanternGlow.material.opacity = lerp(0.55, 1, m); }
    if (moteMat) moteMat.opacity = lerp(P.b.mote.op[0], P.b.mote.op[1], m);
    if (mineLight) mineLight.intensity = lerp(1.2, 3.0, m);
    if (usingWayfarer() && playerLight) playerLight.intensity = lerp(P.b.kind === 'island' ? 0.35 : 0.5, P.b.kind === 'island' ? 0.75 : 0.9, m);
    else if (playerLight) playerLight.intensity = lerp(P.b.kind === 'island' ? 0.7 : 1.1, P.b.kind === 'island' ? 1.6 : 1.9, m);
    renderer.toneMappingExposure = lerp(A.exp, B.exp, m) * (GFX.br || 1);
  }

  /* ================= СБОРКА И РАЗБОРКА УРОВНЯ ================= */
  var LV = null;
  function disposeLevel() {
    if (worldRoot) {
      scene.remove(worldRoot);
      worldRoot.traverse(function (o) {
        if (o.isInstancedMesh && o.dispose) o.dispose();
        if (o.geometry) o.geometry.dispose();
        if (o.material) { if (o.material.length) o.material.forEach(function (mm) { mm.dispose(); }); else o.material.dispose(); }
      });
    }
    worldDisposables.forEach(function (o) { if (o && o.dispose) o.dispose(); });
    worldDisposables = []; worldRoot = null;
    camps.forEach(function (c) { if (c.tag) c.tag.remove(); });
    villageNpcs.forEach(function (n) { if (n.tag) n.tag.remove(); }); villageNpcs = [];
    if (frontierCrystal && frontierCrystal.tag) frontierCrystal.tag.remove(); regionFinds.forEach(function(f){if(f.tag)f.tag.remove();}); regionFinds=[];
    if (outpost && outpost.tag) outpost.tag.remove();
    camps = []; obstacles = []; pgrid = {};
    portal = null; altar = null; frontierCrystal = null; outpost = null; mineLight = null; mineGlows = []; flames = []; fireLight = null; winMat = winLight = lanternLight = lanternGlow = null; liquidMesh = liquidMat = null; motes = moteMat = null; hubLamps = [];
  }
  function genLevel(depth) {
    disposeLevel();
    var crystalIndex=crystalIndexAtDepth(depth), crystalStage=crystalIndex>=0?CRYSTAL_STAGES[crystalIndex]:null, crystalMission=!!crystalStage&&crystalGateOpen(crystalIndex)&&!crystalFound(crystalIndex), castleScene=S.prologueStage>=3 && S.prologueStage<=5 && depth===2, frontierMission=crystalMission, completedStoryRegion=(crystalIndex>=0&&crystalFound(crystalIndex))||(depth===4&&S.firstOutpost)||(depth===15&&S.chapter2Stage>=2)||(depth===17&&S.chapter2Stage>=4), outpostMission=S.firstCrystal && !S.firstOutpost && depth===4, chapterRegion=S.barrierActivated&&(depth===15||depth===17), baseBiome=BIOMES[0], levelBiome=biomeFor(depth);
    var b = castleScene ? Object.assign({},baseBiome,{id:'royal-castle',title:'Королевский замок',sub:'Безопасная резиденция короля. Поговори с ним.',props:[],names:['Королевский двор']}) : frontierMission ? Object.assign({},levelBiome,{title:crystalStage.name,sub:crystalStage.sub}) : outpostMission ? Object.assign({},levelBiome,{title:'Перевал Стражей',sub:'Верни аванпост королевству: очисти лагеря, победи главаря и подними знамя.'}) : chapterRegion ? Object.assign({},levelBiome,{title:depth===15?'Кривая гать':'Сторожевая башня',sub:completedStoryRegion?'След найден. Вернись к королю Эдгару или продолжай путь.':depth===15?'Найди знак пропавшего дозора: очисти лагеря и победи хранителя печати.':'Останови людей Ночного Ключа и забери их донесение.'}) : levelBiome, i;
    var largeCoastalRegion = (frontierMission || completedStoryRegion) && crystalIndex === 0;
    if (largeCoastalRegion) b = Object.assign({}, BIOMES[0], { id:'gray-frontier', title:crystalStage.name, sub:completedStoryRegion?'Кристалл найден. Земли очищены. Переходи через портал.':crystalStage.sub, names:['Затопленная дорога','Старая пристань','Сосновый край','Разбитый дозор','Серые дюны','Каменный пляж','Гоблинский частокол'] });
    rand = mulberry(depth * 7919 + 20261025);
    HALF = largeCoastalRegion ? 56 : depth === 1 ? 31 : 32;
    var n = (castleScene || completedStoryRegion) ? 0 : (largeCoastalRegion ? (isMobile ? 6 : 7) : GAME_MODE !== 'travel' && !ARENA_REQ && !isDragonDepth(depth) ? 5 : (depth === 1 ? 1 : Math.min(isMobile ? 5 : 7, depth))), mobTotal = (castleScene || completedStoryRegion) ? 0 : (depth === 1 ? 12 + Math.floor(rand() * 5) : Math.min(46, 8 + n * 4 + Math.floor(rand() * 8))); 
    var totals = []; for (i = 0; i < n; i++) totals.push(Math.floor(mobTotal / n) + (i < mobTotal % n ? 1 : 0));
    P = { totals: totals, mobTotal: mobTotal, b: b, depth: depth, castle: castleScene, frontierMission: frontierMission, largeRegion: largeCoastalRegion, crystalIndex: crystalIndex, outpostMission: outpostMission, nx: rand() * 100, nz: rand() * 100, hills: [], pools: [], plats: [], roads: [], sites: [], hub: { x: 0, z: 0 }, mine: null, portal: null, dock: null, walkMin: -9, liqLevel: -99, reach: null };
    if (b.liquid) { P.liqLevel = b.liquid.level; P.walkMin = b.id === 'lava' ? b.liquid.level + 0.5 : b.liquid.level - 0.7; }
    if (b.kind === 'island') P.walkMin = 0.5;
    H = hRaw; HG = null;
    var hn = b.kind === 'island' ? 15 : (b.hillN || 12), t, a, d;
    for (i = 0; i < hn; i++) {
      if (b.kind === 'island') { a = rand() * 6.283; d = 8 + rand() * 54; P.hills.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, a: (0.9 + rand() * 1.7) * 0.55, s: 40 + rand() * 80 }); }
      else P.hills.push({ x: randIn(HALF * 0.78), z: randIn(HALF * 0.78), a: (0.8 + rand() * 1.6) * 0.6, s: 36 + rand() * 90 });
    }
    if (b.liquid && b.liquid.pools) for (i = 0; i < b.liquid.pools; i++) P.pools.push({ x: randIn(HALF * 0.6), z: randIn(HALF * 0.6), a: 3.2 + rand() * 1.6, s: 90 + rand() * 150 });
    /* бассейны не должны накрывать лагерь: уберём те, что слишком близко к центру карты, после выбора лагеря */
    chooseSites(n);
    buildHeightGrid();
    if (ARENA_REQ) { var hm = 0; for (i = 0; i < HG.length; i++) hm += HG[i]; hm /= HG.length; for (i = 0; i < HG.length; i++) HG[i] = hm + (HG[i] - hm) * 0.25; }
    worldRoot = new THREE.Group(); scene.add(worldRoot);
    buildTerrain(); buildLiquid();
    buildHub(); buildMine(); buildCamps(n); buildPortal(); if(!castleScene && !completedStoryRegion) buildAltar(); if(frontierMission) buildFrontierCrystal(); if(largeCoastalRegion) buildFrontierFinds(); if(outpostMission) buildOutpost(); if(!castleScene) buildPets();
    b.props.forEach(function (pr) { scatter(pr[0], Math.max(2, Math.round(pr[1] * (b.kind === 'cave' ? 1.7 : 1) * 0.21 * (HALF * HALF / 1764) * (P.largeRegion ? 0.45 : 1) * (isMobile ? 0.7 : 1) * (ARENA_REQ ? 0.35 : 1))), paletteFor(pr[0], b)); });
    if (P.largeRegion && P.sites.length >= 5) {
      var forestSite = P.sites[2], ruinedSite = P.sites[3];
      scatter('pine', 13, null, { x:forestSite.x, z:forestSite.z, radius:12 });
      scatter('deadtree', 8, null, { x:ruinedSite.x, z:ruinedSite.z, radius:10 });
      if (P.dock) scatter('rock', 12, b.rockCols, { x:P.dock.x0 + P.dock.dx * (P.dock.shore - 6), z:P.dock.z0 + P.dock.dz * (P.dock.shore - 6), radius:10 });
    }
    buildCover(); buildMotes();
    clouds.visible = b.kind === 'island'; stars.visible = b.kind === 'island';
    envA = b.envA; envB = b.envB;
    LV = {
      depth: depth, b: b, n: camps.length, cleared: (castleScene && S.prologueStage >= 4) || completedStoryRegion, frontierMission: frontierMission, outpostMission: outpostMission, clearedN: 0, mineLeft: 0, boss: null, bossSpawned: castleScene, altarReady: !castleScene, mobTotal: mobTotal, lvMin: camps.length ? camps[0].lvl : 1, lvMax: camps.length ? camps[camps.length - 1].lvl + 2 : 1,
      midLvl: camps.length ? camps[Math.floor(camps.length / 2)].lvl : 1, castle: castleScene, storyCleared: completedStoryRegion
    };
    if((castleScene && LV.cleared) || completedStoryRegion) activatePortal();
    buildMiniBase();
    /* вброд: по воде и лаве можно ходить (поверхность выравнивается под ногами) */
    if (b.liquid && P.liqLevel > -50) { P.HG0 = HG.slice(); var fl = P.liqLevel + 0.1; for (i = 0; i < HG.length; i++) if (HG[i] < fl) HG[i] = fl; P.wadeMin = P.liqLevel - (b.kind === 'island' ? 1 : 3.2); nav = null; }
  }

  /* ================= ФОН МИНИКАРТЫ ================= */
  var baseMap = document.createElement('canvas'); baseMap.width = baseMap.height = 240;
  function buildMiniBase() {
    var g = baseMap.getContext('2d'), N = 240, img = g.createImageData(N, N), x, y, p, h, c, pal = P.b.pal, lv = P.liqLevel;
    var lq = C(P.b.liquid ? P.b.liquid.color : 0x10202c), cs = [C(pal.a), C(pal.rock), C(pal.peak)].map(function (cc) { return [cc.r * 255, cc.g * 255, cc.b * 255]; });
    for (y = 0; y < N; y++) for (x = 0; x < N; x++) {
      h = H(-HALF + (x + 0.5) / N * HALF * 2, -HALF + (y + 0.5) / N * HALF * 2);
      if (P.b.liquid && h < lv - 0.8) c = [lq.r * 120, lq.g * 120, lq.b * 120];
      else if (P.b.liquid && h < lv + 0.25) c = [lq.r * 255, lq.g * 255, lq.b * 255];
      else if (P.b.kind === 'island' && h < 0.8) c = [214, 196, 148];
      else if (h < pal.rockAt) c = [cs[0][0] * 1.3 + 14, cs[0][1] * 1.3 + 14, cs[0][2] * 1.3 + 14];
      else if (h < 6.4) c = [cs[1][0] * 1.2 + 10, cs[1][1] * 1.2 + 10, cs[1][2] * 1.2 + 10];
      else c = [cs[2][0] * 0.7, cs[2][1] * 0.7, cs[2][2] * 0.7];
      p = (y * N + x) * 4; img.data[p] = Math.min(255, c[0]); img.data[p + 1] = Math.min(255, c[1]); img.data[p + 2] = Math.min(255, c[2]); img.data[p + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }

// ===== items =====
// Оружие, слоты, состояние героя и оценка вещей. Сохраняйте идентификаторы предметов.
  /* ================= ТИПЫ ОРУЖИЯ, ЛЕВАЯ РУКА, ЗНАЧКИ ================= */
  /* dmg — множитель обычной атаки, cd — пауза между ударами, w — вес при сравнении, sp — бонус силы навыков, mp — бонус маны */
  var WT = [
    { n: 'Одноручный меч', s: 'Меч', two: false, dmg: 1.0, cd: 0.6, w: 1.0, crit: 0, sp: 0, mp: 0, rng: 0, rm: 1, d: 'Надёжный клинок. Свободна левая рука: щит, второй меч, кинжал или фолиант.', names: ['Ржавый меч', 'Стальной меч', 'Клинок стража', 'Огненный клеймор', 'Клинок Заката', 'Меч Первого Света'] },
    { n: 'Двуручный меч', s: 'Двуручник', two: true, dmg: 1.7, cd: 0.85, w: 1.2, crit: 0, sp: 0, mp: 0, rng: 0, rm: 1.15, d: 'Тяжёлые мощные удары, но медленно. Занимает обе руки.', names: ['Тяжёлый тесак', 'Двуручный меч', 'Эспадон стража', 'Палаш рудокопа', 'Меч Титанов', 'Клинок Мироздания'] },
    { n: 'Кинжал', s: 'Кинжал', two: false, dmg: 0.62, cd: 0.38, w: 0.98, crit: 8, sp: 0, mp: 0, rng: 0, rm: 0.85, d: 'Очень быстрые удары и повышенный шанс крита. Можно держать два.', names: ['Ржавый кинжал', 'Стальной стилет', 'Кинжал стража', 'Клык тени', 'Жало Королевы', 'Кинжал Вечной Ночи'] },
    { n: 'Лук', s: 'Лук', two: true, dmg: 1.1, cd: 0.7, w: 0.95, crit: 3, sp: 0, mp: 0, rng: 10.5, rm: 1, d: 'Стреляет издалека (10 м). Занимает обе руки.', names: ['Простой лук', 'Охотничий лук', 'Лук следопыта', 'Лук ветров', 'Лук Лунного Света', 'Небесный лук Зари'] },
    { n: 'Посох', s: 'Посох', two: true, dmg: 0.65, cd: 0.8, w: 0.75, crit: 0, sp: 0.3, mp: 40, rng: 8.5, rm: 1, d: 'Магические снаряды, навыки сильнее на 30%, больше маны. Обе руки.', names: ['Сучковатый посох', 'Посох ученика', 'Посох стража', 'Посох пламени', 'Посох Архимага', 'Посох Мироздания'] },
    { n: 'Скипетр', s: 'Скипетр', two: false, dmg: 0.7, cd: 0.65, w: 0.8, crit: 0, sp: 0.15, mp: 20, rng: 7.5, rm: 1, d: 'Одноручный, навыки сильнее на 15%. Левая рука свободна для щита или фолианта.', names: ['Деревянный жезл', 'Медный скипетр', 'Скипетр стража', 'Скипетр рассвета', 'Скипетр Королей', 'Скипетр Творца'] },
    { n: 'Карате', s: 'Кулаки', two: true, dmg: 0.55, cd: 0.32, w: 1.03, crit: 5, sp: 0, mp: 0, rng: 0, rm: 0.85, martial: 1, d: 'Безоружный стиль: очень быстрые удары, шанс крита выше. Обе руки заняты.', names: ['Повязки новичка', 'Перчатки карате', 'Перчатки дзен', 'Кулаки дракона', 'Кулаки Бури', 'Кулаки Божественного мастера'] },
    { n: 'Кунг-фу', s: 'Кулаки', two: true, dmg: 0.8, cd: 0.5, w: 1.05, crit: 0, sp: 0, mp: 0, rng: 0, rm: 0.95, martial: 2, d: 'Серия ударов задевает и соседнего врага (60% урона). Обе руки.', names: ['Бинты монаха', 'Перчатки кунг-фу', 'Перчатки Шаолиня', 'Когти тигра', 'Кулаки Журавля', 'Кулаки Бессмертного'] },
    { n: 'Капоэйра', s: 'Браслеты', two: true, dmg: 0.75, cd: 0.55, w: 1.0, crit: 0, sp: 0, mp: 0, rng: 0, rm: 1.1, martial: 3, d: 'Вращающиеся удары ногами бьют всех вокруг (60% урона). Обе руки.', names: ['Браслеты рода', 'Лёгкие браслеты', 'Браслеты Баии', 'Браслеты ветра', 'Браслеты Карнавала', 'Браслеты Бесконечного танца'] }
  ];
  var WT_W = [0.24, 0.12, 0.14, 0.14, 0.12, 0.08, 0.06, 0.05, 0.05];
  var OT = [
    { n: 'Щит', s: 'Щит', kind: 'shield', d: 'Даёт броню. Подходит к любому одноручному оружию.', names: ['Деревянный щит', 'Железный щит', 'Щит стража', 'Башенный щит', 'Эгида Заката', 'Щит Мироздания'] },
    { n: 'Парный меч', s: 'Парный меч', kind: 'dual', d: 'Второй меч: +50% его урона и атаки на 15% быстрее. Подходит к любому одноручному оружию.', names: ['Ржавый парный меч', 'Парный стальной меч', 'Парный клинок стража', 'Парный клеймор', 'Клинок-близнец Заката', 'Близнец Первого Света'] },
    { n: 'Парный кинжал', s: 'Парный кинжал', kind: 'dual', d: 'Второй кинжал: +50% его урона и атаки на 15% быстрее. Подходит к любому одноручному оружию.', names: ['Ржавый кинжальчик', 'Стальной стилет', 'Парный кинжал стража', 'Клык-близнец', 'Жало-близнец', 'Кинжал Двух Лун'] },
    { n: 'Фолиант', s: 'Фолиант', kind: 'tome', d: 'Добавляет ману и усиливает все навыки. Подходит к любому одноручному оружию.', names: ['Потрёпанная книга', 'Фолиант ученика', 'Фолиант стража', 'Фолиант пламени', 'Гримуар Архимага', 'Книга Мироздания'] },
    { n: 'Парный скипетр', s: 'Парный скипетр', kind: 'dual', d: 'Второй одноручный жезл: +50% его урона и атаки на 15% быстрее. Подходит к любому одноручному оружию.', names: ['Деревянный жезл (пара)', 'Медный жезл (пара)', 'Жезл мага (пара)', 'Скипетр знати (пара)', 'Скипетр Заката (пара)', 'Жезл Мироздания (пара)'] },
  ];
  var OT_W = [0.4, 0.2, 0.15, 0.25, 0];
  var SETGEN = ['рассвета', 'забойщика', 'бездны', 'бури', 'чащи', 'феникса'];
  var RING_KEYS = ['ring', 'ring2', 'ring3', 'ring4'];
  function slotOf(k) { return k.replace(/\d$/, ''); }
  var SETNOUN = { helm: 'Шлем', armor: 'Латы', shoulders: 'Наплечники', gloves: 'Перчатки', pants: 'Поножи', boots: 'Сапоги', amulet: 'Амулет', ring: 'Кольцо' };
  var DIVN = { helm: 'Нимб Творца', armor: 'Покров Вечности', boots: 'Поступь Небес', ring: 'Печать Бога', shoulders: 'Крылья Серафима', gloves: 'Руки Творца', pants: 'Набедренники Небес', amulet: 'Слеза Творца' };
  function wtOf(it) { return WT[(it && it.wt) || 0] || WT[0]; }
  function otOf(it) { return OT[(it && it.ot) || 0] || OT[0]; }
  function pickW(w) { var s = 0, i; for (i = 0; i < w.length; i++) s += w[i]; var r = Math.random() * s; for (i = 0; i < w.length; i++) { r -= w[i]; if (r < 0) return i; } return 0; }
  var SLOT_W = [['weapon', 0.17], ['off', 0.09], ['helm', 0.09], ['armor', 0.09], ['shoulders', 0.08], ['gloves', 0.08], ['pants', 0.08], ['boots', 0.08], ['amulet', 0.08], ['ring', 0.16]];
  function randSlot() { var r = Math.random(), i; for (i = 0; i < SLOT_W.length; i++) { r -= SLOT_W[i][1]; if (r < 0) return SLOT_W[i][0]; } return 'ring'; }
  /* можно ли держать it в левой руке при данном оружии */
  function offOk(w, o) {
    if (!o) return true; if (!w) return o.slot === 'off';
    var W = wtOf(w); if (W.two) return false;
    return true; /* любое парное оружие подходит к любому одноручному; двуручное запрещено выше */
  }
  var GI = 'fill="currentColor" stroke="rgba(0,0,0,.6)" stroke-width="1" stroke-linejoin="round"', GH = 'fill="#fff" fill-opacity=".4" stroke="none"', GD = 'fill="#000" fill-opacity=".32" stroke="none"';
  var GICON = {
    w1: '<g transform="rotate(40 12 12)"><path ' + GI + ' d="M12 -1L15.2 3V15.5H8.8V3Z"/><path ' + GH + ' d="M12 .4V15.5H10V3.4Z"/><rect ' + GI + ' x="4" y="15.5" width="16" height="2.8" rx="1.2"/><rect ' + GI + ' x="10.6" y="18.3" width="2.8" height="4.2" rx="1"/></g>',
    w2: '<g transform="rotate(40 12 12)"><path ' + GI + ' d="M12 3.5L14 6V14H10V6Z"/><path ' + GH + ' d="M12 4.6V14H10.8V6.2Z"/><rect ' + GI + ' x="7.5" y="14" width="9" height="2.2" rx="1"/><rect ' + GI + ' x="10.8" y="16.2" width="2.4" height="4.4" rx="1"/></g>',
    w3: '<path d="M7 2.5C17.5 6 17.5 18 7 21.5" fill="none" stroke="rgba(0,0,0,.6)" stroke-width="4.2" stroke-linecap="round"/><path d="M7 2.5C17.5 6 17.5 18 7 21.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M7 2.5L7 21.5" stroke="#fff" stroke-opacity=".75" stroke-width="1"/><path d="M7 12H21" stroke="#fff" stroke-opacity=".8" stroke-width="1.2"/><path ' + GI + ' d="M21.5 12L18.5 10V14Z"/>',
    w4: '<g transform="rotate(40 12 12)"><rect ' + GI + ' x="10.8" y="6" width="2.4" height="17" rx="1.1"/><circle ' + GI + ' cx="12" cy="4.2" r="3.4"/><circle cx="11" cy="3.2" r="1.1" fill="#fff" fill-opacity=".6"/></g>',
    w5: '<g transform="rotate(40 12 12)"><rect ' + GI + ' x="10.9" y="8" width="2.2" height="14" rx="1"/><path ' + GI + ' d="M12 .8L16 5L12 9.2L8 5Z"/><path ' + GH + ' d="M12 1.9L9.4 5L12 6Z"/><rect ' + GI + ' x="9" y="12" width="6" height="1.8" rx=".8"/></g>',
    w6: '<path ' + GI + ' d="M5 11C5 7 7.5 5 11 5H16C19 5 20 7.5 19 10L18.2 17C18 19 16.8 20 15 20H9C6.8 20 5 18.5 5 16Z"/><path ' + GD + ' d="M5 14.5H19V17H5Z"/><path d="M9 5.5V10M12.5 5.5V10M16 6V10" stroke="rgba(0,0,0,.45)" stroke-width="1" fill="none"/><path ' + GH + ' d="M6.2 9C6.2 7.4 7.4 6.4 9 6.2L8.4 9Z"/>',
    w7: '<path ' + GI + ' d="M4 18C5 9 8 5 9.5 2.5C9.2 7 9.8 11 11 15C11.6 17 10 19 7.5 19.5Z"/><path ' + GI + ' d="M10.2 20C10.4 11 12 6.5 14 3C13.8 8 14.6 12 15.4 16C15.8 18 14.2 19.8 12 20.2Z"/><path ' + GI + ' d="M15.5 19C16 11.5 17.5 8 19.5 5C19.2 9 19.4 12.5 19.8 15.5C20 17.5 18.4 19 16.5 19.2Z"/>',
    w8: '<path ' + GI + ' d="M6.5 3L10.5 2.5L12 9L19.5 13.5C21 14.5 20.8 17 19 17.5L8 19.5L6.8 15.5L9 14.5L7.2 9Z"/><path ' + GD + ' d="M8 19.5L19 17.5C20 17.3 20.6 16.5 20.7 15.8L8.2 17.8Z"/><path ' + GH + ' d="M7.6 4.2L10 4L11 8.6Z"/>',
    amulet: '<path d="M4.5 2.5C6 11 18 11 19.5 2.5" fill="none" stroke="rgba(0,0,0,.6)" stroke-width="3.4" stroke-linecap="round"/><path d="M4.5 2.5C6 11 18 11 19.5 2.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path ' + GI + ' d="M12 10.5L17 15.5L12 22L7 15.5Z"/><path ' + GH + ' d="M12 12L8.8 15.4L12 15.6Z"/><path ' + GD + ' d="M12 15.6L15.4 15.4L12 20.4Z"/>',
    shoulders: '<path ' + GI + ' d="M2.5 15C2.5 8 7.5 4 12 4S21.5 8 21.5 15V18.5H2.5Z"/><path ' + GD + ' d="M2.5 14.5H21.5V18.5H2.5Z"/><path ' + GH + ' d="M4.6 12C5 8.8 8 6.2 11 5.8C8.4 7.4 6.8 9.6 6.4 12Z"/><circle cx="7" cy="16.5" r="1" fill="#fff" fill-opacity=".7"/><circle cx="12" cy="16.5" r="1" fill="#fff" fill-opacity=".7"/><circle cx="17" cy="16.5" r="1" fill="#fff" fill-opacity=".7"/>',
    gloves: '<path ' + GI + ' d="M6 11V5.2A1.5 1.5 0 0 1 9 5.2V10M9 10V3.8A1.5 1.5 0 0 1 12 3.8V10M12 10V4.2A1.5 1.5 0 0 1 15 4.2V10.5M15 10.5V6.2A1.5 1.5 0 0 1 18 6.2V15C18 19 15.5 21.5 12 21.5S6 19 5.5 15L3.8 12C3.2 11 4.4 10 5.4 10.8Z"/><path ' + GD + ' d="M6.4 17H17.6V19C17 20.4 14.8 21.5 12 21.5S7 20.4 6.4 19Z"/>',
    pants: '<path ' + GI + ' d="M6 2.5H18L19 11.5L16.2 21.5H12.9L12 12.5L11.1 21.5H7.8L5 11.5Z"/><path ' + GD + ' d="M6 2.5H18V5H6Z"/><path ' + GH + ' d="M7 6.5L6.2 11L8 11.2L8.6 6.6Z"/>',
    o0: '<path ' + GI + ' d="M12 2L20.5 5V12C20.5 17.3 16.8 21 12 22.5C7.2 21 3.5 17.3 3.5 12V5Z"/><path ' + GD + ' d="M12 2V22.5C7.2 21 3.5 17.3 3.5 12V5Z"/><path ' + GH + ' d="M12 4V20C8.6 18.6 5.8 15.8 5.6 12V6.2Z" fill-opacity=".25"/><path d="M12 7V17M8 11H16" stroke="rgba(255,255,255,.65)" stroke-width="1.6" fill="none"/>',
    o1: '<g transform="scale(-1 1) translate(-24 0)"><g transform="rotate(40 12 12)"><path ' + GI + ' d="M12 .8L14.3 3.6V15H9.7V3.6Z"/><path ' + GH + ' d="M12 2.2V15H10.4V3.9Z"/><rect ' + GI + ' x="5.5" y="15" width="13" height="2.6" rx="1.2"/><rect ' + GI + ' x="10.8" y="17.6" width="2.4" height="4.4" rx="1"/></g></g>',
    o4: '<g transform="scale(-1 1) translate(-24 0)"><g transform="rotate(40 12 12)"><rect ' + GI + ' x="10.9" y="8" width="2.2" height="14" rx="1"/><path ' + GI + ' d="M12 .8L16 5L12 9.2L8 5Z"/><path ' + GH + ' d="M12 1.9L9.4 5L12 6Z"/></g></g>',
    o2: '<g transform="scale(-1 1) translate(-24 0)"><g transform="rotate(40 12 12)"><path ' + GI + ' d="M12 3.5L14 6V14H10V6Z"/><path ' + GH + ' d="M12 4.6V14H10.8V6.2Z"/><rect ' + GI + ' x="7.5" y="14" width="9" height="2.2" rx="1"/><rect ' + GI + ' x="10.8" y="16.2" width="2.4" height="4.4" rx="1"/></g></g>',
    o3: '<path ' + GI + ' d="M5 3.5H18.5A1.5 1.5 0 0 1 20 5V19A1.5 1.5 0 0 1 18.5 20.5H6.5A1.5 1.5 0 0 1 5 19Z"/><path ' + GD + ' d="M5 3.5H7.8V20.5H6.5A1.5 1.5 0 0 1 5 19Z"/><path d="M13.5 8L14.5 10.6L17.2 10.8L15.1 12.6L15.8 15.3L13.5 13.8L11.2 15.3L11.9 12.6L9.8 10.8L12.5 10.6Z" fill="#fff" fill-opacity=".75"/>'
  };
  function iconKey(it) { if (!it) return ''; if (it.slot === 'weapon') return (it.wt ? 'w' + it.wt : 'weapon'); if (it.slot === 'off') return 'o' + (it.ot || 0); return it.slot; }
var BAG_CAP = 300, STASH_MAX = 1000;

  /* ================= СОСТОЯНИЕ, ПРЕДМЕТЫ, АВТОЭКИПИРОВКА ================= */
  var SLOTS = ['weapon', 'off', 'helm', 'armor', 'shoulders', 'gloves', 'pants', 'boots', 'amulet', 'ring', 'ring2', 'ring3', 'ring4'];
  var SLOTN = { bagup: 'Расходник', book: 'Фолиант (экипировка)', weapon: 'Правая рука', helm: 'Шлем', armor: 'Броня', boots: 'Сапоги', ring: 'Кольцо', ring2: 'Кольцо 2', ring3: 'Кольцо 3', ring4: 'Кольцо 4', off: 'Левая рука', shoulders: 'Наплечники', gloves: 'Перчатки', pants: 'Штаны', amulet: 'Амулет' };
  function isSlotBook(it) { return !!(it && it.slotBook); }
  function isSkillBook(it) { return !!(it && it.book && !it.slotBook); }
  function isEquipBook(it) { return !!(it && it.slot === 'off' && !it.book && OT[it.ot || 0] && OT[it.ot || 0].kind === 'tome'); }
  /* Книги, которые уже нельзя использовать: лишняя ячейка после 40 или навык на максимуме без повышения ступени.
     Закреплённые книги и книги, оставленные для слияния, трогать нельзя. */
  function bookKeptForFuse(it) {
    if (!S || !S.opt || S.opt.fuse === false || !isSkillBook(it) || (it.rar || 0) >= 4) return false;
    if (!S.skills[it.sid] || S.skills[it.sid] < SK_MAX || (it.rar || 0) > skRar(it.sid)) return false;
    return S.bag.length < S.bagMax - 3;
  }
  function isSpentBook(it, keepFuse) {
    if (!S || !it || it.lock) return false;
    if (it.slotBook) return S.slotMax >= 40;
    if (!isSkillBook(it)) return false;
    if (keepFuse && bookKeptForFuse(it)) return false;
    var sid = it.sid, rar = it.rar || 0;
    if (!SK_CAT || SK_CAT[sid] === undefined) return true;
    if (!S.skills[sid]) return false;
    if (rar > skRar(sid)) return false;
    return S.skills[sid] >= SK_MAX;
  }
  var RAR = ['Обычный', 'Необычный', 'Редкий', 'Комплектный', 'Легендарный', 'Мифический', 'Божественный'];
  var RCOL = ['#f2f2f2', '#5aa0ff', '#ffe14a', '#4be06a', '#ff8a2a', '#c070ff', '#ffe9a0'];
  var RCOLN = [0xf2f2f2, 0x5aa0ff, 0xffe14a, 0x4be06a, 0xff8a2a, 0xc070ff, 0xffe9a0];
  var SETS = [
    { n: 'Рассвет', names: { weapon: 'Клинок рассвета', helm: 'Шлем рассвета', armor: 'Латы рассвета', boots: 'Поступь рассвета', ring: 'Печать рассвета' }, th: 'Опыт +20%', t: { xp: 20 } },
    { n: 'Забойщик', names: { weapon: 'Кирка-клеймор', helm: 'Каска забойщика', armor: 'Кираса забойщика', boots: 'Бутсы забойщика', ring: 'Перстень забойщика' }, th: 'Золото +25%', t: { gold: 25 } },
    { n: 'Бездна', names: { weapon: 'Коготь бездны', helm: 'Капюшон бездны', armor: 'Саван бездны', boots: 'Сапоги бездны', ring: 'Кольцо бездны' }, th: 'Вампиризм +3%, крит +5%', t: { life: 3, crit: 5 } },
    { n: 'Буря', names: {}, th: 'Скорость +15%', t: { spd: 0.15 } },
    { n: 'Чаща', names: {}, th: 'Здоровье +15%', t: { hpK: 1.15 } },
    { n: 'Феникс', names: {}, th: 'Мана +30%', t: { mpK: 1.3 } }
  ];
  var SETB = [[2, 'Урон +10%'], [3, 'Здоровье +12%'], [4, 'Крит +8%, броня +15%'], [5, 'Урон +20%, похищение жизни +3%'], [6, 'Навыки +15%, урон ещё +10%'], [8, 'Здоровье +25%, броня +20%'], [10, 'Урон ещё +30%, крит +10%'], [12, 'Навыки ещё +30%, вампиризм +5%']];
  var NAMES = {
    weapon: ['Ржавый кинжал', 'Стальной меч', 'Клинок стража', 'Палаш рудокопа', 'Огненный клеймор', 'Жало короля гоблинов'],
    helm: ['Кожаный капюшон', 'Железный шлем', 'Шлем стража', 'Рогатая корона', 'Шлем рассвета', 'Венец глубин'],
    armor: ['Тряпичная куртка', 'Кольчуга', 'Латы дозорного', 'Доспех из руды', 'Мантия пламени', 'Броня глубинного воина'],
    boots: ['Старые сапоги', 'Прочные сапоги', 'Сапоги следопыта', 'Сапоги шахтёра', 'Ветровые поножи', 'Ботфорты глубин'],
    ring: ['Медное кольцо', 'Серебряное кольцо', 'Кольцо искры', 'Кольцо рубина', 'Кольцо феникса', 'Кольцо вечности']
  };
  NAMES.shoulders = ['Тряпичные накидки', 'Кожаные наплечники', 'Наплечники стража', 'Рудные наплечники', 'Наплечники пламени', 'Наплечники Титана'];
  NAMES.gloves = ['Тряпичные перчатки', 'Кожаные перчатки', 'Перчатки стража', 'Рудные рукавицы', 'Перчатки пламени', 'Перчатки Вечного мастера'];
  NAMES.pants = ['Старые штаны', 'Кожаные штаны', 'Поножи стража', 'Рудные поножи', 'Поножи пламени', 'Поножи глубинного воина'];
  NAMES.amulet = ['Верёвочный амулет', 'Медный амулет', 'Амулет стража', 'Рудный амулет', 'Амулет феникса', 'Сердце Мироздания'];
  var IF = 'fill="currentColor" stroke="rgba(0,0,0,.6)" stroke-width="1" stroke-linejoin="round"', IH = 'fill="#fff" fill-opacity=".4" stroke="none"', ID = 'fill="#000" fill-opacity=".32" stroke="none"';
  function starPts(cx, cy, n, r1, r2, rot) { var o = [], k; for (k = 0; k < n * 2; k++) { var a = rot + k * Math.PI / n - Math.PI / 2, r = k % 2 ? r2 : r1; o.push((cx + Math.cos(a) * r).toFixed(2) + ',' + (cy + Math.sin(a) * r).toFixed(2)); } return o.join(' '); }
  var ICON = {
    bagup: '<path ' + IF + ' d="M6.5 9.5C6.5 5.5 9 3.5 12 3.5S17.5 5.5 17.5 9.5V20A1.5 1.5 0 0 1 16 21.5H8A1.5 1.5 0 0 1 6.5 20Z"/><path d="M10 3.8C10 1.6 14 1.6 14 3.8" fill="none" stroke="currentColor" stroke-width="1.6"/><path ' + ID + ' d="M6.5 10.5H17.5V12H6.5Z"/><rect ' + ID + ' x="8.5" y="13.5" width="7" height="6" rx="1"/><path ' + IH + ' d="M7.5 9C7.5 6.8 8.7 5 10.2 4.6C9 6 8.7 8 8.8 9.5Z"/><path fill="#fff" fill-opacity=".9" d="M11.3 14.4H12.7V16H14.3V17.4H12.7V19H11.3V17.4H9.7V16H11.3Z"/>',
    book: '<path ' + IF + ' d="M5 3.5H18.5A1.5 1.5 0 0 1 20 5V19A1.5 1.5 0 0 1 18.5 20.5H6.5A1.5 1.5 0 0 1 5 19Z"/><path ' + ID + ' d="M5 3.5H7.8V20.5H6.5A1.5 1.5 0 0 1 5 19Z"/><path ' + IH + ' d="M9 5H18.5V6.3H9Z"/><polygon fill="#fff" fill-opacity=".85" points="' + starPts(13.4, 12.2, 5, 4.2, 1.8, 0) + '"/>',
    weapon: '<g transform="rotate(40 12 12)"><path ' + IF + ' d="M12 .8L14.3 3.6V15H9.7V3.6Z"/><path ' + IH + ' d="M12 2.2V15H10.4V3.9Z"/><rect ' + IF + ' x="5.5" y="15" width="13" height="2.6" rx="1.2"/><rect ' + IF + ' x="10.8" y="17.6" width="2.4" height="3.8" rx=".6"/><rect ' + ID + ' x="10.8" y="17.6" width="2.4" height="3.8"/><circle ' + IF + ' cx="12" cy="22" r="1.4"/></g>',
    helm: '<path ' + IF + ' d="M4 15V12C4 6.5 7.5 3 12 3S20 6.5 20 12V15L17.5 21H14.5V17H9.5V21H6.5Z"/><path ' + IF + ' d="M12 .8L14 4H10Z"/><path ' + ID + ' d="M6.2 11.2H17.8V14.2H6.2Z"/><rect ' + ID + ' x="11.3" y="14" width="1.4" height="3"/><path ' + IH + ' d="M6 11C6 7.6 8 5 10.8 4.2C8.6 6 7.8 8.6 7.8 10.6Z"/>',
    armor: '<path ' + IF + ' d="M8.5 3.5L3 6.5L4.5 12L8 11V21H16V11L19.5 12L21 6.5L15.5 3.5C14.5 5.5 9.5 5.5 8.5 3.5Z"/><path ' + ID + ' d="M11.2 6.6V21H12.8V6.6Z"/><path ' + ID + ' d="M9 3.9C10.2 5.6 13.8 5.6 15 3.9L15.5 4.3C14 6.6 10 6.6 8.5 4.3Z"/><path ' + IH + ' d="M9.2 8.5V19.5H10.6V8.5ZM4.8 7.2L8 5.6L7.4 9.6L5.6 10.4Z"/>',
    boots: '<path ' + IF + ' d="M8 2.5H15V11L20.5 14V20.5H4.5V16.5L8 14Z"/><path ' + ID + ' d="M4.5 18H20.5V20.5H4.5Z"/><path ' + ID + ' d="M8 2.5H15V5H8Z"/><path ' + IH + ' d="M9.2 6.5V13L6 15.5V16.4L10.4 13.6V6.5Z"/>',
    ring: '<circle cx="12" cy="15" r="5.6" fill="none" stroke="rgba(0,0,0,.6)" stroke-width="4.2"/><circle cx="12" cy="15" r="5.6" fill="none" stroke="currentColor" stroke-width="3"/><path d="M7.4 14.2C7.7 12.3 9 11 10.5 10.7" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1.2" stroke-linecap="round"/><path ' + IF + ' d="M12 1.5L16.4 5.3L12 10.2L7.6 5.3Z"/><path ' + ID + ' d="M7.6 5.3H16.4L12 10.2Z"/><path ' + IH + ' d="M12 2.6L14.4 5.1H9.6Z"/>'
  };
  function icon(slot, color) { return '<svg viewBox="0 0 24 24" width="24" height="24" style="color:' + color + '">' + (ICON[slot] || GICON[slot] || (slot === 'off' ? GICON.o0 : '') || '') + '</svg>'; }
  var AFX = {
    crit: { n: 'Шанс крита', u: '%', suf: 'меткости', base: 1.2, cap: 35, w: 1.2 },
    life: { n: 'Похищение жизни', u: '%', suf: 'вампира', base: 0.5, cap: 15, w: 3 },
    hp: { n: 'Здоровье', u: '', suf: 'стойкости', base: 8, w: 0.3 },
    mp: { n: 'Мана', u: '', suf: 'мудрости', base: 5, w: 0.12 },
    xp: { n: 'Опыт', u: '%', suf: 'знаний', base: 1.5, cap: 50, w: 0.4 },
    gold: { n: 'Золото', u: '%', suf: 'жадности', base: 2, cap: 80, w: 0.15 }
  };
  var AKEYS = Object.keys(AFX);
  function affixVal(k, p) {
    var a = AFX[k], v = a.base * (1 + p * 0.55) * (0.8 + Math.random() * 0.4);
    if (a.cap) v = Math.min(a.cap, v);
    return (k === 'hp' || k === 'mp') ? Math.round(v) : Math.round(v * 10) / 10;
  }
  var CLS = { warrior: ['Мечник', 'Рыцарь', 'Паладин'], mage: ['Чародей', 'Архимаг', 'Повелитель стихий'] };
  var LOOKS = {
    warrior: [{ n: 'Сталь', main: 0x9aa3b5, trim: 0xc8d0e0, cloak: 0x8a2433, glow: 0xffd9a0 }, { n: 'Золото', main: 0xd9b04a, trim: 0xfff2b0, cloak: 0xeeeadf, glow: 0xffe08a }, { n: 'Чернь', main: 0x2a2630, trim: 0x7a4ad0, cloak: 0x4a1a6a, glow: 0xb06aff }],
    mage: [{ n: 'Лазурь', main: 0x2a4fa8, trim: 0xc9d8ff, cloak: 0x1b2f6a, glow: 0x6ec6ff }, { n: 'Багрянец', main: 0x9a1f3a, trim: 0xffc0c8, cloak: 0x5a0f22, glow: 0xff6a7a }, { n: 'Изумруд', main: 0x1f7a4a, trim: 0xc8ffd8, cloak: 0x0f4a2c, glow: 0x6aff9a }]
  };
  function css(hex) { return '#' + ('000000' + hex.toString(16)).slice(-6); }

  var S = {
    hp: 100, mp: 50, maxHp: 100, maxMp: 50, level: 1, xp: 0, kills: 0, gold: 0, itemId: 0, sel: '',
    eq: { weapon: null, helm: null, armor: null, boots: null, ring: null, ring2: null, ring3: null, ring4: null, off: null, shoulders: null, gloves: null, pants: null, amulet: null },
    tier: 0, path: null, look: 0, firstCrystal: false, firstOutpost: false, secondCrystal: false, thirdCrystal: false, fourthCrystal: false, fifthCrystal: false, sixthCrystal: false, barrierActivated: false, chapter2Stage: 0, grayFinds: [], grayCaseDone: false, warN: 0, mageN: 0, evo: 0, paused: false, cls: '', cls2: '', gen: 'm', clsDm: 1, rg: 0, blk: 0,
    bag: [], stash: [], slotMax: 3, pets: [], petAct: -1, petTm: [], petChR: 10, petSel: -1, petTab: 0, ride: false, ach: {}, cnt: {}, invAuto: gearSettings(), pickOff: {}, bagMax: 50, setN: 0, setDmg: 0, dmgBonus: 0, armor: 0, spdB: 0, crit: 8, life: 0, xpB: 0, goldB: 0,
    cd: [], cdMax: [], skills: {}, skT: {}, auto: {}, noAuto: {}, lockSk: {}, tele: { play: 0, deaths: 0, deathLog: [], chests: [0, 0, 0, 0, 0], skillUse: {}, killT: {}, levels: [], autoAll: 0, started: Date.now() }, autoM: false, opt: {}, bar: [], mightT: 0, mightK: 0, shield: 0, shieldT: 0, inv: 0, reviveF: 0, spin: null, regen: null, rage: 0, dead: false, deadT: 0, sinceHit: 99
  };
  function heroScale() { return 1 + 0.22 * S.tier; }
  function className() { return S.tier === 0 ? (typeof clsTitle === 'function' ? clsTitle() : 'Странник') : CLS[S.path][S.tier - 1]; }
  function xpNeed() { return 30 + 20 * S.level + 1.2 * S.level * S.level | 0; }
  function effVal(it) { return Math.round(it.val * (1 + 0.1 * it.plus)); }
  function affOf(it, k) { var v = 0; it.aff.forEach(function (a) { if (a.k === k) v += a.v; }); return v; }
  function itemVal(slot, p, tier, ot) {
    var v = slot === 'weapon' ? 4 + 3 * p : slot === 'helm' ? 3 + 2 * p : slot === 'armor' ? 5 + 3 * p : slot === 'boots' ? Math.min(60, 4 + 2 * p) : slot === 'shoulders' ? 3 + 2 * p : slot === 'pants' ? 4 + 2.5 * p : slot === 'gloves' ? Math.min(40, 3 + 1.4 * p) : slot === 'amulet' ? Math.min(100, 4 + 1.2 * p) : slot === 'ring' ? (10 + 6 * p) * 0.6 : slot === 'off' ? (OT[ot || 0].kind === 'shield' ? 4 + 2.5 * p : OT[ot || 0].kind === 'dual' ? (4 + 3 * p) * 0.8 : 8 + 4 * p) : 10 + 6 * p;
    return Math.round(v * [1, 1.12, 1.26, 1.42, 1.7, 2.1, 2.7][tier]);
  }
  function pLabel(slot, it) { if (slot === 'off') { var k = OT[(it && it.ot) || 0].kind; return k === 'shield' ? 'Броня' : k === 'dual' ? 'Урон' : 'Мана'; } return slot === 'weapon' ? 'Урон' : slot === 'boots' ? 'Скорость' : slot === 'ring' ? 'Здоровье' : slot === 'gloves' ? 'Скорость атаки' : slot === 'amulet' ? 'Сила навыков' : 'Броня'; }
  function pUnit(slot) { return slot === 'boots' || slot === 'gloves' || slot === 'amulet' ? '%' : ''; }
  function fnum(n) { return Math.round(n * 10) / 10; }
  function rollTier(luck) {
    var w = [58, 27, 10, 4, 1.4, 0.45, 0.12], s = 0, i;
    for (i = 1; i < 7; i++) w[i] *= 1 + luck * i * 0.35;
    for (i = 0; i < 7; i++) s += w[i];
    var r = Math.random() * s;
    for (i = 0; i < 7; i++) { r -= w[i]; if (r < 0) return i; }
    return 0;
  }
  function genItem(slot, p, o) {
    o = o || {};
    var tier = o.tier !== undefined ? o.tier : rollTier(o.luck || 0);
    var n = [0, 1, 2, 2, 3, 3, 4][tier];
    if (tier >= 2 && tier < 4 && Math.random() < 0.3) n++;
    if (o.minAff) n = Math.max(n, o.minAff);
    n = Math.min(tier >= 6 ? 4 : 3, n);
    var keys = AKEYS.slice(), aff = [], i;
    for (i = 0; i < n; i++) { var j = Math.floor(Math.random() * keys.length), k = keys.splice(j, 1)[0]; aff.push({ k: k, v: affixVal(k, p) }); }
    var wt = slot === 'weapon' ? (o.wt !== undefined ? o.wt : pickW(WT_W)) : undefined, ot = slot === 'off' ? (o.ot !== undefined ? o.ot : pickW(OT_W)) : undefined;
    var it = { id: ++S.itemId, slot: slot, tier: tier, power: p, val: itemVal(slot, p, tier, ot), aff: aff, plus: 0, name: '' };
    if (wt !== undefined) it.wt = wt; if (ot !== undefined) it.ot = ot;
    var tn = slot === 'weapon' ? WT[wt].names : slot === 'off' ? OT[ot].names : null, sfx2 = aff.length ? ' ' + AFX[aff[0].k].suf : '';
    if (tier === 3) {
      it.set = Math.floor(Math.random() * SETS.length);
      it.name = slot === 'weapon' ? (wt === 0 && SETS[it.set].names.weapon ? SETS[it.set].names.weapon : WT[wt].s + ' ' + SETGEN[it.set]) : slot === 'off' ? OT[ot].s + ' ' + SETGEN[it.set] : (SETS[it.set].names[slot] || SETNOUN[slot] + ' ' + SETGEN[it.set]);
    }
    else if (tier === 4) it.name = tn ? tn[3] : NAMES[slot][4];
    else if (tier === 5) it.name = tn ? tn[4] : NAMES[slot][5];
    else if (tier === 6) it.name = tn ? tn[5] : DIVN[slot];
    else it.name = (tn ? tn[tier] : NAMES[slot][tier]) + sfx2;
    return it;
  }
  function bagUpItem() { return { id: ++S.itemId, slot: 'bagup', tier: 4, power: 0, val: 0, aff: [], plus: 0, name: 'Расширитель рюкзака' }; }
  function itemName(it) { return it.name + (it.plus ? ' +' + it.plus : ''); }
  function itemSub(it) {
    var s = RAR[it.tier] + ' · ' + typeName(it) + ' · ' + pLabel(it.slot, it) + ' +' + effVal(it) + pUnit(it.slot);
    it.aff.forEach(function (a) { s += ' · ' + AFX[a.k].n + ' +' + a.v + AFX[a.k].u; });
    return s;
  }
  function typeName(it) { return it.slot === 'weapon' ? wtOf(it).n : it.slot === 'off' ? otOf(it).n : SLOTN[it.slot]; }
  var MAINW = { weapon: 1, helm: 1, armor: 1, boots: 2, ring: 0.4, off: 0.9, shoulders: 1, pants: 1, gloves: 1.5, amulet: 0.5 };
  function itemScore(it) { var s = effVal(it) * MAINW[it.slot] * (it.slot === 'weapon' ? wtOf(it).w : it.slot === 'off' ? (otOf(it).kind === 'tome' ? 0.55 : 1) : 1); it.aff.forEach(function (a) { s += a.v * AFX[a.k].w; }); return Math.round(s); }
  var AUTO_JUNK_GAP = 10; // разница рейтинга, после которой слабая незакреплённая вещь считается хламом
  function itemPrice(it) { return Math.round((6 + it.power * 5) * (1 + it.tier * 0.35) * (1 + it.plus * 0.15) * (1 + it.aff.length * 0.15)); }
  function sellPrice(it) { if (it.slot === 'bagup') return 300; if (it.book) return 20 * SK_UPK[it.rar]; return Math.max(1, Math.floor(itemPrice(it) * 0.3)); }
  var CHANCE = [1, 1, 1, 0.85, 0.7, 0.55, 0.45, 0.35, 0.25, 0.15];
  function sharpCost(it) { return Math.round(itemPrice(it) * 1.2 * (it.plus + 1)); }

  var CLSB = { warrior: { hp: 70, mp: 0, ar: 6, crit: 0, spd: 0, sp: 0, cd: 1, dm: 1.2, rg: 0, blk: 0 }, mage: { hp: 0, mp: 60, ar: 0, crit: 0, spd: 0, sp: 0.12, cd: 1, dm: 1, rg: 0, blk: 0 }, archer: { hp: 10, mp: 10, ar: 0, crit: 6, spd: 0.08, sp: 0, cd: 1, dm: 1.05, rg: 0, blk: 0 }, rogue: { hp: 0, mp: 0, ar: 0, crit: 9, spd: 0.1, sp: 0, cd: 0.9, dm: 1, rg: 0, blk: 0 }, priest: { hp: 20, mp: 45, ar: 0, crit: 0, spd: 0, sp: 0.12, cd: 1, dm: 0.95, rg: 0.006, blk: 0 }, guardian: { hp: 90, mp: 0, ar: 10, crit: 0, spd: 0, sp: 0, cd: 1, dm: 0.95, rg: 0.002, blk: 0.15 }, wanderer: { hp: 0, mp: 0, ar: 0, crit: 0, spd: 0, sp: 0, cd: 1, dm: 1, rg: 0, blk: 0 } };
  function clsMix() {
    var o = { hp: 0, mp: 0, ar: 0, crit: 0, spd: 0, sp: 0, cd: 1, dm: 1, rg: 0, blk: 0 };
    [[S.cls, 1], [S.cls2, 0.5]].forEach(function (x) { var c = CLSB[x[0]]; if (!c) return; var w = x[1]; for (var k in o) { if (k === 'cd' || k === 'dm') o[k] *= 1 + (c[k] - 1) * w; else o[k] += c[k] * w; } });
    return o;
  }
  function derive() {
    var e = S.eq, a = { crit: 0, life: 0, hp: 0, mp: 0, xp: 0, gold: 0 };
    SLOTS.forEach(function (s) { if (e[s]) e[s].aff.forEach(function (x) { a[x.k] += x.v; }); });
    var W = e.weapon ? wtOf(e.weapon) : WT[0], O = e.off, ok = O ? otOf(O).kind : '', dual = ok === 'dual' && offOk(e.weapon, O), shield = ok === 'shield' && offOk(e.weapon, O), tome = ok === 'tome' && offOk(e.weapon, O);
    S.dualOn = !!dual; S.wt = e.weapon ? (e.weapon.wt || 0) : 0; S.wtDmg = W.dmg; S.wtCd = W.cd * (dual ? 0.85 : 1); S.wtRng = W.rng; S.wtRm = W.rm; S.wtMartial = W.martial || 0;
    S.dmgBonus = (e.weapon ? effVal(e.weapon) : 0) + (dual ? Math.round(effVal(O) * 0.5) : 0);
    S.skPow = 1 + W.sp + (tome ? 0.1 + 0.03 * O.tier : 0);
    S.armor = (e.helm ? effVal(e.helm) : 0) + (e.armor ? effVal(e.armor) : 0) + (e.shoulders ? effVal(e.shoulders) : 0) + (e.pants ? effVal(e.pants) : 0) + (shield ? effVal(O) : 0) + S.warN * 6 + S.tier * 2;
    if (e.gloves) S.wtCd = Math.max(0.14, S.wtCd / (1 + effVal(e.gloves) / 100));
    if (e.amulet) S.skPow += effVal(e.amulet) / 100;
    S.spdB = (e.boots ? effVal(e.boots) : 0) / 100;
    S.crit = 8 + a.crit + W.crit; S.life = a.life; S.xpB = a.xp; S.goldB = a.gold;
    var ringHp = 0; RING_KEYS.forEach(function (rk) { if (e[rk]) ringHp += effVal(e[rk]); });
    S.maxHp = 100 + (S.level - 1) * 9 + ringHp + Math.round(a.hp) + S.tier * 40 + S.warN * 70;
    S.maxMp = 50 + (S.level - 1) * 6 + Math.round(a.mp) + W.mp + (tome ? effVal(O) : 0) + S.tier * 15 + S.mageN * 60;
    var cb = clsMix(); if (S.wt === 3) { if (S.cls === 'archer') cb.dm *= 1.10; if (S.cls2 === 'archer') cb.dm *= 1.05; } S.maxHp += Math.round(cb.hp); S.maxMp += Math.round(cb.mp); S.armor += Math.round(cb.ar); S.crit += cb.crit; S.spdB += cb.spd; S.skPow += cb.sp; S.wtCd = Math.max(0.14, S.wtCd * cb.cd); S.clsDm = cb.dm; S.rg = cb.rg; S.blk = cb.blk;
    if (S.cls === 'wanderer') { var wb = Math.floor(S.level / 5); S.xpB += wb; S.goldB += wb; }
    var sc = {}, sn = 0, sb = -1; SLOTS.forEach(function (sl) { var q = e[sl]; if (q && q.tier === 3) sc[q.set] = (sc[q.set] || 0) + 1; });
    for (var sk in sc) if (sc[sk] > sn) { sn = sc[sk]; sb = +sk; }
    S.setN = sn; S.setDmg = (sn >= 2 ? 0.1 : 0) + (sn >= 5 ? 0.2 : 0) + (sn >= 6 ? 0.1 : 0) + (sn >= 10 ? 0.3 : 0);
    if (sn >= 6) S.skPow += 0.15; if (sn >= 12) S.skPow += 0.3;
    var hpK = (sn >= 3 ? 1.12 : 1) * (sn >= 8 ? 1.25 : 1), mpK = 1, th = sn >= 4 && sb >= 0 && SETS[sb] ? SETS[sb].t : null;
    if (sn >= 4) { S.crit += 8; S.armor = Math.round(S.armor * 1.15); }
    if (sn >= 8) S.armor = Math.round(S.armor * 1.2);
    if (sn >= 10) S.crit += 10;
    if (sn >= 5) S.life += 3; if (sn >= 12) S.life += 5;
    if (th) { if (th.xp) S.xpB += th.xp; if (th.gold) S.goldB += th.gold; if (th.life) S.life += th.life; if (th.crit) S.crit += th.crit; if (th.spd) S.spdB += th.spd; if (th.hpK) hpK *= th.hpK; if (th.mpK) mpK *= th.mpK; }
    S.maxHp = Math.round(S.maxHp * hpK); S.maxMp = Math.round(S.maxMp * mpK);
    metaApply();
    S.crit = Math.min(100, S.crit); S.life = Math.min(40, S.life); S.spdB = Math.min(0.8, S.spdB);
    if (typeof artApply === 'function') artApply();
    try { heroGearBuild(); } catch (e) {}
    S.hp = Math.min(S.hp, S.maxHp); S.mp = Math.min(S.mp, S.maxMp);
  }
  S.eq.weapon = genItem('weapon', 0, { tier: 0, wt: 0 }); S.eq.helm = genItem('helm', 0, { tier: 0 });
  for (var sq = 0; sq < 40; sq++) { S.bar.push(-1); S.cd.push(0); S.cdMax.push(1); }
  derive(); S.hp = S.maxHp; S.mp = S.maxMp;


// ===== saves =====
// Загрузка и запись персонажей. Не переименовывайте ключи, поля и слоты без миграции.
  /* ---- сохранение ---- */
  var GAME_MODE = (function () { try { return (localStorage.getItem('sunset-mode-preview-v1') || localStorage.getItem('sunset-mode')) === 'travel' ? 'travel' : 'deep'; } catch (e) { return 'deep'; } })();
  var BASE_SAVE_KEY = GAME_MODE === 'travel' ? 'sunset-travel-preview-v1' : 'sunset-deep-mine-preview-v1';
  var CHAR_ACTIVE_KEY = 'sunset-character-active-v1', CHAR_LIST_KEY = 'sunset-character-list-v1';
  var activeCharacter = 1;
  try { activeCharacter = Math.max(1, Math.min(10, parseInt(localStorage.getItem(CHAR_ACTIVE_KEY)||'1',10)||1)); } catch(e) {}
  var SAVE_KEY = BASE_SAVE_KEY + '-char-' + activeCharacter, saveDirty = false, saveReady = false;
  try { if (activeCharacter === 1 && !localStorage.getItem(SAVE_KEY)) { var legacy = localStorage.getItem(BASE_SAVE_KEY); if (legacy) localStorage.setItem(SAVE_KEY, legacy); } } catch(e) {}
  function characterList(){ try { var a=JSON.parse(localStorage.getItem(CHAR_LIST_KEY)||'[]'); return Array.isArray(a)?a.slice(0,10):[]; } catch(e){ return []; } }
  function saveCharacterList(a){ try{localStorage.setItem(CHAR_LIST_KEY,JSON.stringify(a.slice(0,10)));}catch(e){} }
  
  try { if (activeCharacter === 1 && !localStorage.getItem(SAVE_KEY)) { var liveSave = localStorage.getItem(GAME_MODE === 'travel' ? 'sunset-travel-v1' : 'sunset-deep-mine-v1'); if (liveSave) localStorage.setItem(SAVE_KEY, liveSave); } } catch (previewCopyError) {}
  function saveScore(d) { if (!d || d.v !== 1 || !d.S || !d.S.eq) return -1; return Math.max(1, +d.S.level || 1) * 1000000000 + Math.max(0, +d.S.kills || 0) * 100000 + Math.max(1, +d.depth || 1) * 100; }
  function keepRecovery(raw) { try { var d = JSON.parse(raw), old = JSON.parse(localStorage.getItem(SAVE_KEY + '-recovery') || 'null'); if (saveScore(d) > saveScore(old)) localStorage.setItem(SAVE_KEY + '-recovery', raw); } catch (e) {} }
  function saveGame() {
    saveDirty = false; if (window.__noSave || !saveReady) return;
    try {
      var d = { expedition: S.expedition, pets: S.pets, petAct: S.petAct, petTm: S.petTm, petChR: S.petChR, ach: S.ach, cnt: S.cnt, petV: 3, art: S.art, fxl: S.fxl, buffs: S.buffs, bfAct: S.bfAct, bfOff: S.bfOff, level: S.level, xp: S.xp, kills: S.kills, gold: S.gold, itemId: S.itemId, eq: S.eq, tier: S.tier, path: S.path, look: S.look, warN: S.warN, mageN: S.mageN, bag: S.bag, bagMax: S.bagMax, slotMax: S.slotMax, skills: S.skills, skT: S.skT, skV: 2, bar: S.bar, auto: S.auto, noAuto: S.noAuto, lockSk: S.lockSk, stash: S.stash, invAuto: S.invAuto, pickOff: S.pickOff, tele: S.tele, autoM: S.autoM, opt: S.opt, cls: S.cls, cls2: S.cls2, gen: S.gen, hname: S.hname || '', autoVer: 3, prologueStage: S.prologueStage || 0, firstCrystal: !!S.firstCrystal, firstOutpost: !!S.firstOutpost, secondCrystal: !!S.secondCrystal, thirdCrystal: !!S.thirdCrystal, fourthCrystal: !!S.fourthCrystal, fifthCrystal: !!S.fifthCrystal, sixthCrystal: !!S.sixthCrystal, barrierActivated: !!S.barrierActivated, chapter2Stage: S.chapter2Stage || 0, grayFinds: S.grayFinds || [], grayCaseDone: !!S.grayCaseDone, magnetUnlocked: !!S.magnetUnlocked, magnetOn: !!S.magnetOn };
      var previousRaw = localStorage.getItem(SAVE_KEY), previous = null;
      try { previous = JSON.parse(previousRaw || 'null'); } catch (e) {}
      if (saveScore(previous) > 0) {
        keepRecovery(previousRaw);
        var magnetUpgrade = !!d.magnetUnlocked && !(previous.S && previous.S.magnetUnlocked);
        if (!magnetUpgrade && ((+previous.S.level || 1) > (+d.level || 1) + 1 || (+previous.S.kills || 0) > (+d.kills || 0) + 15)) return;
      }
      localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 1, savedAt: Date.now(), depth: LV ? LV.depth : 1, S: d }));
      if (saveWarning) { saveWarning.remove(); saveWarning = null; }
    } catch (e) {
      saveDirty = true;
      if (!saveWarning) {
        saveWarning = document.createElement('div');
        saveWarning.className = 'storage-warning';
        saveWarning.setAttribute('role', 'status');
        saveWarning.textContent = 'Прогресс пока не записан. Проверь доступ браузера к данным сайта и свободное место.';
        document.body.appendChild(saveWarning);
      }
    }
  }
  var saveWarning = null;
  function fixItem(q) { if (q.tier > 6) q.tier = 6; if (q.slot === 'weapon' && q.wt === undefined) q.wt = 0; if (q.slot === 'off' && q.ot === undefined) q.ot = 0; if (q.tier === 3 && q.set === undefined) q.set = 0; if (!q.aff) q.aff = []; q.plus = q.plus || 0; return q; }
  function loadGame() {
    try {
      var raw = localStorage.getItem(SAVE_KEY); if (!raw) return 1;
      var d = JSON.parse(raw); if (!d || d.v !== 1 || !d.S || !d.S.eq) return 1;
      var s = d.S; S.grayFinds = Array.isArray(s.grayFinds) ? s.grayFinds.slice(0, 3).map(Boolean) : []; S.grayCaseDone = !!s.grayCaseDone; S.prologueStage = Math.max(0, Math.min(5, s.prologueStage | 0)); S.firstCrystal = !!s.firstCrystal || S.prologueStage>=5; S.firstOutpost = !!s.firstOutpost; S.secondCrystal = !!s.secondCrystal; S.thirdCrystal=!!s.thirdCrystal; S.fourthCrystal=!!s.fourthCrystal; S.fifthCrystal=!!s.fifthCrystal; S.sixthCrystal=!!s.sixthCrystal; S.barrierActivated=!!s.barrierActivated; S.chapter2Stage=S.barrierActivated ? Math.max(0,Math.min(5,s.chapter2Stage|0)) : 0; S.magnetUnlocked = !!s.magnetUnlocked; S.magnetOn = !!s.magnetOn;
      if ((+(d.depth || 0) >= 10 || (M && M.runMax >= 10)) && !S.magnetUnlocked) { S.magnetUnlocked = true; S.magnetOn = true; saveDirty = true; }
      S.expedition = s.expedition || {anchors:{1:true},back:1,shops:{}}; S.expedition.anchors[d.depth || 1] = true; try { skMigrate(s); } catch (eM) {} S.slotMax = typeof s.slotMax === 'number' ? Math.max(3, Math.min(40, s.slotMax | 0)) : 40; SLOTS.forEach(function (k) { if (s.eq[k] && typeof s.eq[k].val === 'number') S.eq[k] = s.eq[k]; });
      ['level', 'xp', 'kills', 'gold', 'itemId', 'tier', 'look', 'warN', 'mageN'].forEach(function (k) { if (typeof s[k] === 'number') S[k] = s[k]; }); if (S.grayFinds.length === 3 && S.grayFinds.every(Boolean) && !S.grayCaseDone) { S.grayCaseDone = true; var legacyClueReward = 150 + 20 * S.level; S.gold += legacyClueReward; saveDirty = true; setTimeout(function(){toast('<b>Тайна рубежа раскрыта</b><br>Найденные улики складываются в след предательства. Награда: '+legacyClueReward+' золотых.','#ffd27b');},700); }
      if (typeof s.bagMax === 'number') S.bagMax = Math.max(50, Math.min(BAG_CAP, s.bagMax | 0));
      if (Array.isArray(s.stash)) S.stash = s.stash.filter(function (q) { return q && typeof q.val === 'number'; }).slice(0, STASH_MAX).map(fixItem);
      if (Array.isArray(s.bag)) S.bag = s.bag.filter(function (q) { return q && typeof q.val === 'number' && (SLOTS.indexOf(q.slot) >= 0 || q.slot === 'bagup' || q.book); }).slice(0, S.bagMax).map(fixItem);
      SLOTS.forEach(function (k) { if (S.eq[k]) fixItem(S.eq[k]); });
      if (S.eq.off && !offOk(S.eq.weapon, S.eq.off)) { S.bag.push(back(S.eq.off)); S.eq.off = null; }
      if (s.skills && typeof s.skills === 'object') { for (var sk in s.skills) { var sid = +sk, slv = s.skills[sk] | 0; if (sid >= 0 && sid < SK_TOTAL && slv >= 1) S.skills[sid] = Math.min(30, slv); } }
      if (s.skT && typeof s.skT === 'object') { for (var tk0 in s.skT) { var tv0 = s.skT[tk0] | 0; if (S.skills[tk0] && tv0 > 0 && tv0 <= 4) S.skT[tk0] = tv0; } }
      if (Array.isArray(s.bar)) S.bar = S.bar.map(function (x, i) { var v = s.bar[i]; return typeof v === 'number' && S.skills[v] ? v : -1; });
      while (S.bar.length < 40) S.bar.push(-1); S.bar.length = 40;
      if (s.auto && typeof s.auto === 'object') { for (var ak in s.auto) if (S.skills[ak]) S.auto[ak] = 1; }
      S.pickOff = {}; S.invAuto = gearSettings(s.invAuto);
      if (s.lockSk && typeof s.lockSk === 'object') { for (var lk in s.lockSk) S.lockSk[lk] = 1; }
      if (s.noAuto && typeof s.noAuto === 'object') { for (var nk in s.noAuto) S.noAuto[nk] = 1; }
      if (s.tele && typeof s.tele === 'object') { for (var tk in s.tele) S.tele[tk] = s.tele[tk]; }
      if (s.autoVer === 3) { S.autoM = false; if (s.opt && typeof s.opt === 'object') for (var ok2 in s.opt) S.opt[ok2] = !!s.opt[ok2]; }
      else if (s.autoVer === 2) { S.autoM = false; }
      petLoad(s);
      S.path = s.path === 'warrior' || s.path === 'mage' ? s.path : null;
      S.cls = CLSB[s.cls] ? s.cls : ''; S.cls2 = CLSB[s.cls2] && s.cls2 !== 'wanderer' && s.cls2 !== S.cls ? s.cls2 : ''; S.gen = s.gen === 'f' ? 'f' : 'm'; S.hname = typeof s.hname === 'string' ? s.hname.replace(/[<>&"]/g, '').slice(0, 16) : '';
      derive(); S.hp = S.maxHp; S.mp = S.maxMp;
      saveReady = true; return Math.max(1, Math.min(100000, d.depth | 0));
    } catch (e) { return 1; }
  }

  /* ---- всплывающие числа и маленькие оповещения ---- */
  var VW = 1, VH = 1, vtmp = new THREE.Vector3();
  var floaters = [], flRoot = $('floaters');
  var flLast = 0, flCv = null, flCx = null, flDp = 1, flFont = 'sans-serif';
  function shortNum(t) { var m = /^(-?)(\d+)(!?)$/.exec(t); if (!m) return t; var n = +m[2]; if (n < 10000) return t; return m[1] + (n >= 1e12 ? (n / 1e12).toFixed(1) + 'T' : n >= 1e9 ? (n / 1e9).toFixed(1) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : (n / 1e3).toFixed(1) + 'k') + m[3]; }
  function flInit() {
    flCv = document.createElement('canvas'); flCv.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none'; flRoot.appendChild(flCv); flCx = flCv.getContext('2d');
    try { var ff = getComputedStyle(document.body).getPropertyValue('--font-display'); if (ff && ff.trim()) flFont = ff.trim(); } catch (e) {}
  }
  function floatText(x, y, z, text, color, size) {
    if (NOFLT) return;
    var nowT = performance.now(); if (floaters.length > 12 && nowT - flLast < 70 && /^\d/.test(text)) return; flLast = nowT;
    floaters.push({ txt: shortNum(String(text)), col: color || '#fff', sz: size || 15, x: x, y: y, z: z, t: 0, life: 1.1 });
    if (floaters.length > 22) floaters.shift();
  }
  function updateFloaters(dt) {
    if (!flCv) flInit();
    var dp = Math.min(window.devicePixelRatio || 1, 1.5), cw = Math.round(VW * dp), ch = Math.round(VH * dp);
    if (flCv.width !== cw || flCv.height !== ch) { flCv.width = cw; flCv.height = ch; }
    flCx.setTransform(dp, 0, 0, dp, 0, 0); flCx.clearRect(0, 0, VW, VH); flCx.textAlign = 'center'; flCx.textBaseline = 'middle'; flCx.lineJoin = 'round';
    for (var i = floaters.length - 1; i >= 0; i--) {
      var f = floaters[i]; f.t += dt; f.y += dt * 1.1;
      if (f.t > f.life) { floaters.splice(i, 1); continue; }
      vtmp.set(f.x, f.y, f.z).project(camera);
      if (vtmp.z > 1) continue;
      flCx.globalAlpha = 1 - sstep(0.6, 1.1, f.t);
      flCx.font = '700 ' + f.sz + 'px ' + flFont;
      var px = (vtmp.x * 0.5 + 0.5) * VW, py = (-vtmp.y * 0.5 + 0.5) * VH;
      flCx.lineWidth = 3; flCx.strokeStyle = 'rgba(0,0,0,.85)'; flCx.strokeText(f.txt, px, py);
      flCx.fillStyle = f.col; flCx.fillText(f.txt, px, py);
    }
    flCx.globalAlpha = 1;
  }
  var toastRoot = $('toasts');
  function toast(html, color) {
    var el = document.createElement('div'); el.className = 'toast'; el.style.setProperty('--rc', color || '#d6a45c'); el.innerHTML = html;
    toastRoot.appendChild(el);
    while (toastRoot.children.length > 3) toastRoot.removeChild(toastRoot.firstChild);
    setTimeout(function () { el.classList.add('out'); }, 2600); setTimeout(function () { el.remove(); }, 3100);
  }
  var fxList = [], fxGeo = new THREE.RingGeometry(0.88, 1, 56); fxGeo.rotateX(-Math.PI / 2);
  function addRing(x, y, z, color, maxR, dur) {
    if (NOFX) return;
    var mat = new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    if (fxList.length > (LITE ? 14 : 36)) { var oldF = fxList.shift(); scene.remove(oldF.m); oldF.m.material.dispose(); }
    var m = new THREE.Mesh(fxGeo, mat); m.position.set(x, y + 0.15, z); scene.add(m); fxList.push({ m: m, t: 0, dur: dur, maxR: maxR });
  }
  function updateFx(dt) {
    for (var i = fxList.length - 1; i >= 0; i--) {
      var f = fxList[i]; f.t += dt; var k = Math.min(1, f.t / f.dur), e = 1 - (1 - k) * (1 - k);
      f.m.scale.setScalar(Math.max(0.01, f.maxR * (0.12 + 0.88 * e))); f.m.material.opacity = 0.9 * (1 - k);
      if (k >= 1) { scene.remove(f.m); f.m.material.dispose(); fxList.splice(i, 1); }
    }
  }


// ===== inventory =====
// Рюкзак, экипировка и автоматические действия. Проверяйте исключения из продажи.
  /* ================= ЛУТ: надеть лучшее, остальное продать ================= */
  function sellPriceOf(it) { return sellPrice(it); }
  function flushSold() {}
  function bagUpAll() {
    var n = 0, g = 0; S.bag = S.bag.filter(function (q) { if (q.slot !== 'bagup') return true; if (S.bagMax < BAG_CAP) { S.bagMax = Math.min(BAG_CAP, S.bagMax + 5); n++; } else { g += 300; } return false; });
    S.gold += g; if (n || g) { saveDirty = true; if (n) toast('Рюкзак: <b>' + S.bagMax + '</b> ячеек', '#ffe08a'); }
  }
  function pickupItem(it) {
    if (S.invAuto.on && invAutoItem(it)) return true;
    if (!S.invAuto.configured && it.slot === 'bagup' && !it.lock) { S.bag.push(it); bagUpAll(); sfx('level'); return true; }
    if (!S.invAuto.configured && it.slotBook && !it.lock && S.slotMax >= 40) { var extraGold = sellPrice(it); S.gold += extraGold; saveDirty = true; toast('Все 40 ячеек открыты: лишняя книга продана за <b>' + extraGold + ' з.</b>', '#ffe08a'); return true; }
    if (S.invAuto.on && gearItem(it) && gearPickup(it)) return true;
    if (S.bag.length >= S.bagMax && S.autoM) {
      autoAll(true);
      if (S.invAuto.on && gearItem(it) && gearPickup(it)) return true;
    }
    if (S.bag.length >= S.bagMax) { bagFullHint(); return false; }
    S.bag.push(it); sfx(it.tier >= 2 ? 'level' : 'loot');
    toast('В рюкзаке: <b style="color:' + RCOL[it.tier] + '">' + itemName(it) + '</b>', RCOL[it.tier]); saveDirty = true; renderOpen(); return true;
  }
  /* куда надевать: кольца — в первую пустую ячейку, иначе вместо слабейшего */
  function eqKeyFor(it,eq,includeLocked) {
    if (it.slot !== 'ring') return it.slot;
    eq = eq || S.eq;
    var worst = RING_KEYS[0], score = Infinity;
    for (var i=0; i<RING_KEYS.length; i++) {
      var k = RING_KEYS[i], q = eq[k];
      if (!q) return k;
      if (q.lock && !includeLocked) continue;
      if (itemScore(q) < score) { score = itemScore(q); worst = k; }
    }
    return worst;
  }
  function eqCur(it) { return S.eq[eqKeyFor(it)]; }
  function canDual(it) { return it && !it.book && it.slot === 'weapon' && !wtOf(it).two; }
  function toOff(it) { it.fromW = it.wt || 0; it.slot = 'off'; it.ot = it.fromW === 2 ? 2 : it.fromW === 5 ? 4 : 1; delete it.wt; it.val = itemVal('off', it.power, it.tier, it.ot); return it; }
  function back(it) { if (it && it.fromW !== undefined) { it.slot = 'weapon'; it.wt = it.fromW; delete it.fromW; delete it.ot; it.val = itemVal('weapon', it.power, it.tier); } return it; }
  function toWeapon(it) { var m = { 1: 0, 2: 2, 4: 5 }; it.wt = m[it.ot] !== undefined ? m[it.ot] : 0; it.fromW = it.wt; it.slot = 'weapon'; delete it.ot; it.val = itemVal('weapon', it.power, it.tier); return it; }
  function equipBag(i, target) {
    var it = S.bag[i]; if (!it) return;
    if (it.slot === 'off' && !it.book && OT[it.ot || 0] && OT[it.ot || 0].kind === 'dual' && (target === 'weapon' || (!target && !S.eq.weapon))) toWeapon(it);
    if (canDual(it) && target === 'off') {
      var w0 = S.eq.weapon; if (w0 && wtOf(w0).two) { toast('С двуручным оружием вторую руку занять нельзя', '#e07a6a'); return; }
      toOff(it);
    }
    if (it.slot === 'bagup') { useBagUp(i); return; }
    if (it.slotBook) { if (it.lock) { toast('Сначала сними замок с книги', '#e07a6a'); return; } if (S.slotMax >= 40) { toast('Все 40 ячеек навыков уже открыты', '#c9bfa8'); return; } S.bag.splice(i, 1); S.sel = ''; S.slotMax++; saveDirty = true; sfx('level'); addRing(player.x, player.y, player.z, 0xc9a0ff, 3.2, 0.65); toast('Открыта ячейка навыка: <b>' + S.slotMax + ' / 40</b>', '#c9a0ff'); renderSkillBar(); if (!$('skillPanel').hidden) renderSkills(); return; }
    if (it.book) { S.bag.splice(i, 1); S.sel = ''; skLearn(it); saveDirty = true; return; }
    var ek = (target && target !== 'off' && slotOf(target) === it.slot) ? target : eqKeyFor(it), cur = S.eq[ek], om = S.maxHp;
    if (cur && cur.lock) { if (it.fromW !== undefined) back(it); toast('🔒 Слот закреплён — сначала сними замок', '#e07a6a'); return; }
    if (it.slot === 'weapon' && S.eq.off && S.eq.off.lock && !offOk(it, S.eq.off)) { toast('🔒 Левая рука закреплена — это оружие с ней не сочетается', '#e07a6a'); return; }
    if (it.slot === 'off' && !offOk(S.eq.weapon, it)) { toast('С двуручным оружием вторую руку занять нельзя', '#e07a6a'); return; }
    S.eq[ek] = it; S.bag.splice(i, 1); if (cur) S.bag.push(back(cur));
    if (it.slot === 'weapon' && S.eq.off && !offOk(it, S.eq.off)) { S.bag.push(back(S.eq.off)); S.eq.off = null; toast('Левая рука освобождена: ' + wtOf(it).n + ' требует другого сочетания', '#ffcf8a'); }
    derive(); if (S.maxHp > om) S.hp += S.maxHp - om;
    sfx('level'); addRing(player.x, player.y, player.z, RCOLN[it.tier], 2.0 + it.tier * 0.3, 0.5); S.sel = 'e:' + ek; saveDirty = true;
  }
  
  function toStash(i) {
    var it = S.bag[i]; if (!it) return; if (S.stash.length >= STASH_MAX) { toast('Сундук полон (' + STASH_MAX + ')', '#e07a6a'); return; }
    S.bag.splice(i, 1); S.stash.push(it); S.sel = ''; saveDirty = true; sfx('coin');
  }
  function fromStash(i) {
    var it = S.stash[i]; if (!it) return; if (S.bag.length >= S.bagMax) { toast('Рюкзак полон', '#e07a6a'); return; }
    S.stash.splice(i, 1); S.bag.push(it); S.sel = 'b:' + (S.bag.length - 1); saveDirty = true; sfx('coin');
  }
  function allStash() {
    var keep = [], n = 0; S.bag.forEach(function (q) { if (q.slot === 'bagup' || q.book || q.lock || S.stash.length >= STASH_MAX) keep.push(q); else { S.stash.push(q); n++; } });
    S.bag = keep; S.sel = ''; saveDirty = true; if (n) { sfx('coin'); toast('В сундук: ' + n + ' шт.', '#ffe08a'); } else toast('Нечего класть');
  }
  function allBag() {
    var n = 0; while (S.stash.length && S.bag.length < S.bagMax) { S.bag.push(S.stash.shift()); n++; } S.sel = ''; saveDirty = true; if (n) { sfx('coin'); toast('В рюкзак: ' + n + ' шт.', '#ffe08a'); } else toast('Нет места или сундук пуст');
  }
  function useBagUp(i) {
    if (S.bagMax >= BAG_CAP) { toast('Рюкзак уже максимальный'); return; }
    S.bag.splice(i, 1); S.bagMax = Math.min(BAG_CAP, S.bagMax + 5); S.sel = ''; sfx('level'); toast('Рюкзак: <b>' + S.bagMax + '</b> ячеек', '#ffe08a'); saveDirty = true;
  }
  function unequip(slot) {
    var it = S.eq[slot]; if (!it) return;
    if (it.lock) { toast('🔒 Вещь закреплена — сними замок', '#e07a6a'); return; }
    if (S.bag.length >= S.bagMax) { toast('Рюкзак полон', '#e07a6a'); return; }
    S.eq[slot] = null; S.bag.push(back(it)); derive(); S.sel = 'b:' + (S.bag.length - 1); saveDirty = true;
  }
  function sellBag(i) {
    var it = S.bag[i]; if (!it) return;
    if (it.lock) { toast('🔒 Вещь закреплена — сними замок', '#e07a6a'); return; }
    var p = sellPrice(it); S.gold += p; S.bag.splice(i, 1); sfx('coin'); S.sel = ''; saveDirty = true;
  }
  var sellMode = false, marks = {};
  function markedList() { var r = []; S.bag.forEach(function (q, i) { if (marks['b:' + i]) r.push(i); }); return r; }
  function sellMarked() {
    var idx = markedList().filter(function (i) { return !S.bag[i].lock; }), g = 0, n = idx.length; if (!n) return;
    idx.forEach(function (i) { g += sellPrice(S.bag[i]); });
    S.bag = S.bag.filter(function (q, i) { return !marks['b:' + i] || q.lock; });
    S.gold += g; marks = {}; S.sel = ''; sfx('coin'); toast('Продано: ' + n + ' шт. · +' + g + ' з.', '#f2cd6a'); saveDirty = true;
  }
  // Inventory automation is opt-in and separate from the timed battle controls.
  function gearSettings(raw) {
    var p = raw || {};
    function valid(list, n) {
      return Array.isArray(list) ? list.filter(function(x,i) {
        return Number.isInteger(x) && x >= 0 && x < n && list.indexOf(x) === i;
      }) : [];
    }
    var tiers = valid(p.tiers, 7), groups = raw ? valid(p.groups, 4) : [0,1,2,3];
    var sell = p.sell === true && tiers.length > 0 && groups.length > 0;
    var equip = p.equip !== false;
    var books = p.books !== false, bagup = p.bagup !== false, slotbooks = p.slotbooks !== false;
    var sellBooks = p.sellBooks === true, sellExpansions = p.sellExpansions === true;
    var sellUnusable = p.sellUnusable === true;
    return { on:p.on === true && (equip || sell || books || bagup || slotbooks || sellBooks || sellExpansions), equip:equip, same:p.same !== false,
      sell:sell, tiers:tiers, groups:groups, books:books, bagup:bagup, slotbooks:slotbooks,
      equipGroups:Array.isArray(p.equipGroups) ? valid(p.equipGroups, 4) : [0,1,2,3],
      sellBooks:sellBooks, sellExpansions:sellExpansions, keepFuse:p.keepFuse !== false,
      closeScores:p.closeScores === true, sellRemoved:p.sellRemoved === true, sellUnusable:sellUnusable,
      configured:p.configured === true || p.on === true };
  }
  function autoKeepBook(it, p) {
    return p.keepFuse && (it.rar || 0) < 4 && (it.rar || 0) >= skRar(it.sid);
  }
  function autoSellExtra(it, p) {
    if (!it || it.lock) return false;
    if (it.slotBook) return p.sellExpansions && S.slotMax >= 40;
    if (it.slot === 'bagup') return p.sellExpansions && S.bagMax >= BAG_CAP;
    return p.sellBooks && isSkillBook(it) && !autoKeepBook(it,p) && !canLearnBook(it);
  }
  /* Дополнительные действия инвентарного авто: книги, расширения рюкзака и навыков. */
  function invAutoExtras(quiet) {
    var p = S.invAuto, slots = 0, books = 0, bags = 0, gold = 0, i;
    if (!p || !p.on) return 0;
    if (p.slotbooks) {
      for (i = S.bag.length - 1; i >= 0 && S.slotMax < 40; i--) {
        var sb = S.bag[i];
        if (!sb || !sb.slotBook || sb.lock) continue;
        S.bag.splice(i, 1); S.sel = ''; S.slotMax++; slots++; saveDirty = true;
        addRing(player.x, player.y, player.z, 0xc9a0ff, 3.2, 0.65);
      }
    }
    if (p.books) {
      for (i = S.bag.length - 1; i >= 0; i--) {
        var bk = S.bag[i];
        if (!canLearnBook(bk)) continue;
        S.bag.splice(i, 1); S.sel = ''; books++;
        skLearn(bk, true, true);
      }
    }
    if (p.bagup) {
      var g0 = S.gold;
      for (i = S.bag.length - 1; i >= 0; i--) {
        var bu = S.bag[i];
        if (!bu || bu.slot !== 'bagup' || bu.lock || S.bagMax >= BAG_CAP) continue;
        S.bag.splice(i, 1);
        if (S.bagMax < BAG_CAP) S.bagMax = Math.min(BAG_CAP, S.bagMax + 5);
        else S.gold += 300;
        bags++; saveDirty = true;
      }
      gold = S.gold - g0;
    }
    var sold = 0;
    S.bag = S.bag.filter(function (it) {
      if (!autoSellExtra(it,p)) return true;
      var price = sellPrice(it);
      S.gold += price; gold += price; sold++; return false;
    });
    if (sold) S.sel = '';
    if (slots || books || bags || sold) {
      saveDirty = true;
      renderSkillBar();
      if (!quiet) {
        sfx(books || slots ? 'level' : 'coin');
        toast('Авто: ячеек навыков +' + slots + ', книг ' + books + ', рюкзак +' + bags + (gold ? ' · +' + gold + ' з.' : ''), '#c9a0ff');
        refreshAll();
      }
    }
    return slots + books + bags + sold;
  }
  function invAutoItem(it) {
    var p = S.invAuto;
    if (!p || !p.on || !it || it.lock) return false;
    if (p.slotbooks && it.slotBook && !it.lock && S.slotMax < 40) {
      S.slotMax++; saveDirty = true; sfx('level');
      addRing(player.x, player.y, player.z, 0xc9a0ff, 3.2, 0.65);
      toast('Открыта ячейка навыка: <b>' + S.slotMax + ' / 40</b>', '#c9a0ff');
      renderSkillBar(); if (!$('skillPanel').hidden) renderSkills();
      return true;
    }
    if (p.books && canLearnBook(it)) {
      skLearn(it);
      return true;
    }
    if (p.bagup && it.slot === 'bagup' && S.bagMax < BAG_CAP) {
      S.bagMax = Math.min(BAG_CAP, S.bagMax + 5);
      toast('Рюкзак: <b>' + S.bagMax + '</b> ячеек', '#ffe08a');
      saveDirty = true; return true;
    }
    if (autoSellExtra(it,p)) {
      S.gold += sellPrice(it); saveDirty = true; return true;
    }
    return false;
  }
  function gearItem(q) {
    return q && !q.book && !q.slotBook && Object.prototype.hasOwnProperty.call(MAINW,q.slot);
  }
  function gearGroup(q) {
    return q.slot === 'weapon' ? 0 : q.slot === 'off' ? 1 :
      q.slot === 'ring' || q.slot === 'amulet' ? 3 : 2;
  }
  function mayAutoSell(q, eq, p) {
    if (!p.sell || !gearItem(q) || q.lock || q.plus !== 0 ||
        p.tiers.indexOf(q.tier) < 0 || p.groups.indexOf(gearGroup(q)) < 0) return false;
    var unusableOff = q.slot === 'off' && eq.weapon && !offOk(eq.weapon,q);
    // Парное оружие можно носить в правой руке, поэтому оставляем его для сравнения.
    if (p.sellUnusable && unusableOff && otOf(q).kind !== 'dual') return true;
    var cur = eq[eqKeyFor(q,eq,true)];
    if (!cur || itemScore(q) >= itemScore(cur)) return false;
    if (!p.closeScores && itemScore(cur) - itemScore(q) < AUTO_JUNK_GAP) return false;
    // An apparent downgrade may be an upgrade in the other hand.
    if (canDual(q) && offOk(eq.weapon,q) &&
        (!eq.off || itemScore(toOff(Object.assign({},q))) > itemScore(eq.off))) return false;
    if (q.slot === 'off' && otOf(q).kind === 'dual' &&
        (!eq.weapon || itemScore(toWeapon(Object.assign({},q))) > itemScore(eq.weapon))) return false;
    return true;
  }
  // Preview and commit use the same plan. Never mutate the save during a preview.
  // During play only the new drop is considered, even with 300 items in the bag.
  function gearPlan(items,p,manual) {
    var eq = Object.assign({}, S.eq), left = items.slice(), removed = [], worn = 0, gold = 0, sold = 0;
    if (p.equip) {
      var slots = SLOTS.filter(function(k){ return slotOf(k) !== 'ring'; });
      var rings = RING_KEYS.slice().sort(function(a,b){
        return (eq[a] ? itemScore(eq[a]) : 0) - (eq[b] ? itemScore(eq[b]) : 0);
      });
      slots.concat(rings).forEach(function(k) {
        var cur = eq[k], slot = slotOf(k);
        if (cur && cur.lock) return;
        var best = cur ? itemScore(cur) : -1, pos = -1;
        left.forEach(function(q,i) {
          if (q.slot !== slot || !gearItem(q) || q.lock ||
              (p.equipGroups && p.equipGroups.indexOf(gearGroup(q)) < 0)) return;
          var score = itemScore(q);
          if (score <= best) return;
          if (k === 'weapon') {
            if (cur && wtOf(q) !== wtOf(cur) && (p.same || (manual && score < itemScore(cur)*1.15))) return;
            if (eq.off && !offOk(q,eq.off) && (!manual || eq.off.lock)) return;
          }
          if (k === 'off' && (!offOk(eq.weapon,q) || (cur && (p.same || manual) && otOf(q) !== otOf(cur)))) return;
          best = score;
          pos = i;
        });
        if (pos < 0) return;
        eq[k] = left.splice(pos,1)[0];
        if (cur) removed.push(cur);
        worn++;
        if (k === 'weapon' && eq.off && !offOk(eq.weapon,eq.off)) {
          removed.push(eq.off);
          eq.off = null;
        }
      });
    }
    function keepGear(q) {
      if (!mayAutoSell(q,eq,p)) return true;
      gold += sellPrice(q);
      sold++;
      return false;
    }
    if (p.sell) {
      left = left.filter(keepGear);
      if (p.sellRemoved) removed = removed.filter(function (q) {
        return keepGear(back(Object.assign({}, q)));
      });
    }
    if (p.sellBooks || p.sellExpansions) left = left.filter(function (q) {
      if (!autoSellExtra(q,p)) return true;
      gold += sellPrice(q); sold++; return false;
    });
    // Anything taken off the character goes back to the bag, outside the sale.
    return { eq:eq, left:left, removed:removed, worn:worn, sold:sold, gold:gold };
  }
  function commitGear(plan, append) {
    var om = S.maxHp;
    if (!append) {
      S.bag = plan.left;
      marks = {}; sellMode = false; S.sel = ''; lastTapId = ''; sellAsk = null;
    } else if (plan.left.length) S.bag.push(plan.left[0]);
    if (plan.worn) {
      var selected = selItem();
      S.eq = plan.eq;
      plan.removed.forEach(function(q) { S.bag.push(back(q)); });
      if (selected !== selItem()) { S.sel = ''; lastTapId = ''; }
      derive();
      if (S.maxHp > om) S.hp += S.maxHp - om;
    }
    S.gold += plan.gold;
    saveDirty = true;
  }
  function gearPickup(it) {
    var plan = gearPlan([it],S.invAuto,false);
    if (S.bag.length + plan.left.length + plan.removed.length > S.bagMax) return false;
    commitGear(plan,true);
    if (plan.sold) { sfx('coin'); toast('Авто · ' + itemName(it) + ' · +' + plan.gold + ' з.', '#f2cd6a'); }
    else {
      sfx(plan.worn || it.tier >= 2 ? 'level' : 'loot');
      toast((plan.worn ? 'Авто · Надето ' : 'В рюкзаке · ') + '<b style="color:' + RCOL[it.tier] + '">' + itemName(it) + '</b>', RCOL[it.tier]);
    }
    return true;
  }
  function gearFits(it) {
    if (!S.invAuto.on || !gearItem(it)) return false;
    if (mayAutoSell(it,S.eq,S.invAuto)) return true;
    if (!S.invAuto.equip || it.lock || S.invAuto.equipGroups.indexOf(gearGroup(it)) < 0) return false;
    if (S.eq[eqKeyFor(it)] && !S.invAuto.sellRemoved) return false;
    var plan = gearPlan([it],S.invAuto,false);
    return plan.worn > 0 && plan.removed.length === 0;
  }
  function manualGear() { return gearPlan(S.bag,{equip:true},true); }
  function equipBest(quiet) {
    var plan = manualGear();
    if (!plan.worn) { if (!quiet) toast('Лучше надетого ничего нет'); return; }
    commitGear(plan,false);
    sfx('level'); addRing(player.x,player.y,player.z,0xffe08a,2.4,0.5);
    toast('Надето лучшее · ' + plan.worn + ' шт.', '#ffe08a');
  }
  var gearDraft = null;
  function gearLabel(q,upgrade) {
    if (!gearItem(q)) return '';
    var score = itemScore(q);
    return '<span class="gearScore' + (upgrade ? ' better' : '') + (score >= 100000 ? ' wide' : '') + '">' + score + '</span>';
  }
  function gearSummary(plan) {
    return 'Надеть ' + plan.worn + ' · Продать ' + plan.sold + (plan.sold ? ' · +' + plan.gold + ' з.' : '');
  }
  function drawGearControls() {
    var p = S.invAuto, d = gearDraft;
    var head = $('invAutoToggle'), settings = $('invAutoSettings');
    head.textContent = 'Авто · ' + (p.on ? 'вкл' : 'выкл');
    head.setAttribute('aria-pressed',String(p.on));
    head.title = p.on ? 'Выключить автоматический разбор вещей' : 'Разобрать рюкзак и новую добычу бесплатно';
    settings.setAttribute('aria-expanded',String(!!d));
    settings.textContent = d ? 'Закрыть' : '⚙ Настройки';
    var body = $('invAutoBody');
    body.hidden = !d;
    if (!d) { body.textContent = ''; return; }
    function check(k,label,i,color) {
      var checked = i === undefined ? d[k] : d[k].indexOf(i) >= 0;
      return '<label><input type="checkbox" data-gear="' + k + '"' +
        (i === undefined ? '' : ' value="' + i + '"') + (checked ? ' checked' : '') +
        '><span' + (color ? ' style="color:' + color + '"' : '') + '>' + label + '</span></label>';
    }
    if (!body.firstChild) {
      body.innerHTML = '<div class="gaMain">' + check('equip','Надевать лучшее') + '</div>' +
        '<div id="gaSame">' + check('same','Сохранять тип оружия') + '</div>' +
        '<div id="gaEquipGroups" class="gaGrid">' +
        ['Правая рука','Левая рука','Броня','Украшения'].map(function(n,i){return check('equipGroups',n,i);}).join('') + '</div>' +
        '<div class="gaMain">' + check('sell','Продавать слабые вещи') + '</div>' +
        '<div class="gaBooks">' + check('books','Изучать и улучшать навыки') + check('bagup','Расширять рюкзак') + check('slotbooks','Открывать ячейки навыков') +
        check('sellBooks','Продавать книги навыков, которые больше не улучшают их') +
        check('keepFuse','Оставлять книги для слияния') + check('sellExpansions','Продавать расширения после достижения лимита') + '</div>' +
        '<div id="gaFilters"><div class="gaTitle">Какие вещи</div><div class="gaGrid">' +
        ['Правая рука','Левая рука','Броня','Украшения'].map(function(n,i){return check('groups',n,i);}).join('') +
        '</div><div class="gaTitle">Редкость</div><div class="gaGrid">' +
        RAR.map(function(n,i){return check('tiers',n,i,RCOL[i]);}).join('') + '</div>' +
        check('closeScores','Продавать даже при небольшой разнице рейтинга') +
        check('sellUnusable','Продавать щиты и прочие вещи для левой руки, несовместимые с текущим оружием') +
        check('sellRemoved','Продавать также вещи, снятые при замене') + '</div>' +
        '<p class="gaInfo" id="gaRule"></p><div class="gaPreview" role="status" id="gaPreview"></div>' +
        '<button class="btn sm" type="button" data-act="gearApply" id="gaApply"></button>';
    }
    $('gaSame').hidden = !d.equip;
    $('gaEquipGroups').hidden = !d.equip;
    $('gaFilters').hidden = !d.sell;
    $('gaRule').textContent = 'Сначала рюкзак, затем новая добыча. ' +
      (d.sell ? 'Обычно продажа сравнивает рейтинг с надетой вещью. ' +
        (d.sellUnusable ? 'Несовместимые вещи для левой руки могут продаваться без сравнения. ' : '') +
        'Замок и заточка защищают от продажи.' : 'Продажа экипировки выключена.') +
      (d.slotbooks ? ' Расширение скиллов откроет новую ячейку сразу после изучения.' : '');
    var error = !d.sell && !d.equip && !d.books && !d.bagup && !d.slotbooks && !d.sellBooks && !d.sellExpansions ? 'Выбери действие' :
      d.equip && !d.equipGroups.length ? 'Выбери, что можно надевать' :
      d.sell && !d.groups.length ? 'Выбери вид вещей' :
      d.sell && !d.tiers.length ? 'Выбери редкость для продажи' : '';
    var plan = gearPlan(S.bag,d,false);
    $('gaPreview').textContent = error || gearSummary(plan);
    var apply = $('gaApply');
    apply.disabled = !!error;
    apply.textContent = (p.on ? 'Применить' : 'Включить') + (!error && plan.sold ? ' и продать · ' + plan.sold : '');
  }
  $('invAuto').addEventListener('change',function(e) {
    var t = e.target, key = t.getAttribute('data-gear');
    if (!key || !gearDraft) return;
    if (key === 'tiers' || key === 'groups' || key === 'equipGroups') {
      var xs = gearDraft[key].filter(function(i){return i !== +t.value;});
      if (t.checked) xs.push(+t.value);
      gearDraft[key] = xs;
    } else gearDraft[key] = t.checked;
    drawGearControls();
  });
  function gearAction(act) {
    var p = S.invAuto;
    if (act === 'gearHelp') {
      var guide = $('invAutoGuide');
      guide.hidden = !guide.hidden;
      $('invAutoHelp').setAttribute('aria-expanded', String(!guide.hidden));
      return;
    }
    if (act === 'gearSettings') {
      gearDraft = gearDraft ? null : gearSettings(p);
      drawGearControls();
      return;
    }
    if (act === 'gearToggle' && p.on) {
      p.on = false; gearDraft = null; saveDirty = true;
      drawGearControls();
      toast('Авто в инвентаре выключено');
      return;
    }
    if (act === 'gearToggle' && (p.sell || p.books || p.bagup || p.slotbooks || gearDraft)) {
      if (!gearDraft) gearDraft = gearSettings(p);
      drawGearControls();
      $('gaPreview').scrollIntoView({block:'nearest'});
      if (!$('gaApply').disabled) $('gaApply').focus();
      return;
    }
    if (act === 'gearApply' && (!gearDraft || $('gaApply').disabled)) return;
    p = gearSettings(gearDraft || p);
    p.on = p.configured = true;
    var plan = gearPlan(S.bag,p,false);
    S.invAuto = p;
    gearDraft = null;
    commitGear(plan,false);
    var extra = invAutoExtras(true);
    if (plan.worn || plan.sold || extra) sfx(plan.sold ? 'coin' : 'level');
    toast('Авто включено · Надето ' + plan.worn + ' · Продано ' + plan.sold +
      (extra ? ' · Обработано книг и расширений ' + extra : '') +
      (plan.gold ? ' · +' + plan.gold + ' з.' : ''), '#ffe08a');
    renderSkillBar(); refreshAll();
  }
  function learnAllBooks() { var n = 0, i; for (i = S.bag.length - 1; i >= 0; i--) { var bk0 = S.bag[i]; if (isSkillBook(bk0) && !bk0.lock && !bookKeptForFuse(bk0)) { equipBag(i); n++; } } if (n) { sfx('level'); toast('Изучено книг: <b>' + n + '</b>', '#c9a6ff'); renderOpen(); } return n; }
  function canLearnBook(it) { return isSkillBook(it) && !it.lock && (!S.skills[it.sid] || (it.rar || 0) > skRar(it.sid) || S.skills[it.sid] < SK_MAX); }
  function learnUsefulBooks() { var n = 0; for (var i = S.bag.length - 1; i >= 0; i--) if (canLearnBook(S.bag[i])) { equipBag(i); n++; } if (n) { toast('Изучено или усилено книгами: <b>' + n + '</b>', '#c9a6ff'); renderOpen(); } return n; }
  function openSkillSlotBooks() { var n = 0; for (var i = S.bag.length - 1; i >= 0 && S.slotMax < 40; i--) if (S.bag[i] && S.bag[i].slotBook && !S.bag[i].lock) { equipBag(i); n++; } if (n) { toast('Открыто ячеек навыков: <b>' + n + '</b> · ' + S.slotMax + '/40', '#c9a0ff'); renderOpen(); } return n; }
  function sellUpTo(t) {
    var n = 0, g = 0; S.bag = S.bag.filter(function (it) { if (it.slot !== 'bagup' && !it.book && !it.lock && it.tier <= t && it.plus === 0) { n++; g += sellPrice(it); return false; } return true; });
    S.gold += g; S.sel = ''; if (n) { sfx('coin'); toast('Продано: ' + n + ' шт. · +' + g + ' з.', '#f2cd6a'); } saveDirty = true;
  }
  var MAX_SHARPEN = 10;
  function sharpen(slot) {
    var it = S.eq[slot]; if (!it || it.plus >= MAX_SHARPEN) return;
    var cost = sharpCost(it);
    if (S.gold < cost) { toast('Не хватает золота'); return; }
    S.gold -= cost;
    if (Math.random() < CHANCE[it.plus]) {
      it.plus++; toast('Заточка удалась: <b style="color:' + RCOL[it.tier] + '">' + itemName(it) + '</b>', RCOL[it.tier]); sfx('level'); addRing(player.x, player.y, player.z, RCOLN[it.tier], 2.2, 0.5);
    } else if (it.plus >= 6) { it.plus--; toast('Заточка не удалась, уровень −1', '#e07a6a'); sfx('hurt'); }
    else { toast('Заточка не удалась', '#e07a6a'); sfx('hurt'); }
    derive();
    // После изменения plus сразу перестраиваем модель оружия и её ауру.
    try { heroGearBuild(); } catch (eGlow) { try { syncWayfarerGear(); } catch (eWay) {} }
    saveDirty = true;
  }


// ===== panels =====
// Интерфейс инвентаря, экипировки и развития героя.
  /* ================= ПАНЕЛИ ================= */
  var sellAsk = null;
  function btn(act, v, label, extra, dis) {
    if (sellAsk && sellAsk.k === act + ':' + v && Date.now() - sellAsk.t < 5000) { label = '❗ Точно? ' + label; extra = 'danger'; }
    return '<button class="btn sm ' + (extra || '') + '" type="button" data-act="' + act + '" data-v="' + v + '"' + (dis ? ' disabled' : '') + '>' + label + '</button>';
  }
  function sellConfirm(k, n, g) {
    if (sellAsk && sellAsk.k === k && Date.now() - sellAsk.t < 5000) { sellAsk = null; return true; }
    sellAsk = { k: k, t: Date.now() }; toast('Продать ' + n + ' шт. за ' + g + ' з.? Нажми кнопку ещё раз', '#e0b04a');
    setTimeout(function () { if (sellAsk && sellAsk.k === k) { sellAsk = null; renderOpen(); } }, 5100);
    return false;
  }
  /* мусор = вещь не лучше надетой по очкам (заточка учтена) И без нового свойства; если слабее надетой больше чем на четверть, мусор даже с новым свойством. Замок защищает. */
  function isJunk(it) {
    if (!it || it.lock) return false;
    if (it.slotBook) return S.slotMax >= 40;
    if (it.book || it.slot === 'bagup') return false;
    var cur = eqCur(it); if (!cur) return false;
    var sc = itemScore(it), sk = itemScore(cur);
    if (sc > sk) return false;
    if (sk - sc >= AUTO_JUNK_GAP) return true;
    if (sc < sk * 0.75) return true;
    var have = {}; cur.aff.forEach(function (a) { have[a.k] = 1; });
    for (var i = 0; i < it.aff.length; i++) if (!have[it.aff[i].k]) return false;
    return true;
  }
  function junkPreview(booksOnly) { var n = 0, g = 0; S.bag.forEach(function (it) { if (booksOnly ? isSpentBook(it, true) : isJunk(it)) { n++; g += sellPrice(it); } }); return [n, g]; }
  function sellJunk(quiet, booksOnly) { var n = 0, g = 0; S.bag = S.bag.filter(function (it) { if (booksOnly ? isSpentBook(it, true) : isJunk(it)) { n++; g += sellPrice(it); return false; } return true; }); S.gold += g; S.sel = ''; saveDirty = true; if (n && !quiet) { sfx('coin'); toast((booksOnly ? 'Продано ненужных книг: ' : 'Убрано мусора: ') + '<b>' + n + '</b> шт. за ' + g + ' з.', '#f2cd6a'); } if (!quiet) refreshAll(); return n; }
  function sellLearnedBooks(quiet) { var n = 0, g = 0; S.bag = S.bag.filter(function (it) { var old = !!(it && !it.lock && isSkillBook(it) && S.skills[it.sid] && !bookKeptForFuse(it) && (it.rar || 0) <= skRar(it.sid) && ((it.rar || 0) < skRar(it.sid) || S.skills[it.sid] >= SK_MAX)); if (old) { n++; g += sellPrice(it); return false; } return true; }); if (n) { S.gold += g; S.sel = ''; saveDirty = true; if (!quiet) { sfx('coin'); toast('Продано лишних книг изученных навыков: <b>' + n + '</b> · +' + g + ' з.', '#f2cd6a'); refreshAll(); } } return n; }
  function sellPreview(t) { var n = 0, g = 0; S.bag.forEach(function (it) { if (it.slot !== 'bagup' && !it.book && !it.lock && it.tier <= t && it.plus === 0) { n++; g += sellPrice(it); } }); return [n, g]; }
  function selItem() {
    var q = S.sel || ''; if (q.indexOf('e:') === 0) return S.eq[q.slice(2)] || null;
    if (q.indexOf('b:') === 0) return S.bag[+q.slice(2)] || null;
    if (q.indexOf('s:') === 0) return S.stash[+q.slice(2)] || null; return null;
  }
  var INV_ART = {"amulet": "./assets/items/amulet.png", "armor": "./assets/items/armor.png", "bagup": "./assets/items/bagup.png", "book_arcane": "./assets/items/book_arcane.png", "book_fire": "./assets/items/book_fire.png", "book_leaf": "./assets/items/book_leaf.png", "book_sun": "./assets/items/book_sun.png", "boots": "./assets/items/boots.png", "crystal": "./assets/items/crystal.png", "gloves": "./assets/items/gloves.png", "helm": "./assets/items/helm.png", "off": "./assets/items/off.png", "pants": "./assets/items/pants.png", "ring": "./assets/items/ring.png", "shield_v263": "./assets/items/shield_v263.png", "shoulders": "./assets/items/shoulders.png", "w1": "./assets/items/w1.png", "w2": "./assets/items/w2.png", "w3": "./assets/items/w3.png", "w4": "./assets/items/w4.png", "w5": "./assets/items/w5.png", "w6": "./assets/items/w6.png", "w7": "./assets/items/w7.png", "w8": "./assets/items/w8.png", "weapon": "./assets/items/weapon.png"};
  function invArt(it) {
    if (!it) return '';
    var k = '';
    if (it.slotBook) k = 'book_arcane';
    else if (it.book) k = ['book_sun', 'book_fire', 'book_arcane', 'book_leaf'][Math.abs(it.sid || 0) % 4];
    else if (it.slot === 'weapon') k = (it.wt | 0) ? 'w' + (it.wt | 0) : 'weapon';
    else if (it.slot === 'off') k = ['shield_v263', 'weapon', 'w2', 'book_arcane', 'w5'][Math.max(0, Math.min(4, it.ot | 0))];
    else if (it.slot === 'ring' || it.slot === 'ring2' || it.slot === 'ring3' || it.slot === 'ring4') k = 'ring';
    else k = it.slot;
    return INV_ART[k] ? '<img class="invArt" src="' + INV_ART[k] + '" alt="" draggable="false">' : '';
  }
  function cellHTML(it, id, upg) {
    var c = RCOL[it.tier];
    var bookKind = it.slotBook ? ' kind-slotbook' : it.book ? ' kind-skillbook' : isEquipBook(it) ? ' kind-equipbook' : '';
    return '<div class="cell' + (S.sel === id ? ' sel' : '') + (sellMode && marks[id] ? ' mk' : '') + (it.tier >= 4 ? ' leg' : '') + bookKind + '" style="--rc:' + c + '" data-sel="' + id + '" draggable="true" title="' + itemName(it) + (gearItem(it) ? ' · Рейтинг ' + itemScore(it) : '') + '">' + (invArt(it) || icon(iconKey(it), c)) +
      (it.lock ? '<i class="lk">🔒</i>' : '') + (it.plus ? '<i class="pl">+' + it.plus + '</i>' : '') + (upg ? '<i class="ar">▲</i>' : '') + gearLabel(it,upg) + '</div>';
  }
  function diffTxt(d, u) { if (!d) return '<span class="eq">=</span>'; return '<span class="' + (d > 0 ? 'up' : 'dn') + '">' + (d > 0 ? '▲ +' : '▼ ') + fnum(d) + (u || '') + '</span>'; }
  function detailHTML(it, id, preview) {
    var bagItem = id.indexOf('b:') === 0 || id.indexOf('s:') === 0 || id.indexOf('shop:') === 0, cur = bagItem ? eqCur(it) : null, c = RCOL[it.tier];
    if (it.slotBook) return '<div class="detail" style="--rc:' + c + '"><div class="dh"><div class="cell big" style="--rc:' + c + '">' + (invArt(it) || icon('book', c)) + '</div><div><div class="nm">Книга новой ячейки</div><div class="sub">Редкость ' + RAR[it.tier] + '</div></div></div><p style="margin:6px 0">Открывает одну новую ячейку для навыка. Сейчас открыто ' + S.slotMax + ' из 40.</p><p class="note" style="margin:0">' + (S.slotMax >= 40 ? 'Все ячейки открыты. Лишние книги можно продать через «Продать хлам».' : 'Нажмите «Открыть ячейку», чтобы навсегда расширить панель навыков.') + '</p></div>';
    if (it.book) {
      var bdef = skDef(it.sid, it.rar || 0), have = S.skills[it.sid];
      return '<div class="detail" style="--rc:' + c + '"><div class="dh"><div class="cell big" style="--rc:' + c + '">' + (invArt(it) || icon('book', c)) + '</div><div><div class="nm">' + it.name + '</div><div class="sub">' + SK_SHN[bdef.shape] + ' · ' + SK_RN[it.rar] + (bdef.el >= 0 ? ' · ' + SK_EL[bdef.el].n : '') + '</div></div></div><p style="margin:6px 0">' + skText(bdef, have || 1) + '</p><p class="note" style="margin:0">' + (have ? ((it.rar || 0) > skRar(it.sid) ? 'Уже изучен, но эта книга поднимет его до ступени «' + SK_RN[it.rar] + '».' : 'Уже изучен (ур. ' + have + '). Книга даст +1 уровень.') : 'Новый навык. Изучите книгу, затем поставьте навык в ячейку (K).') + (preview ? ' Двойной клик: изучить.' : '') + '</p><div class="invCompare"><div>Сейчас<b>' + (have ? 'Ур. ' + have : 'Не изучен') + '</b></div><div>После книги<b>' + (have ? ((it.rar || 0) > skRar(it.sid) ? 'Новая ступень' : 'Ур. ' + Math.min(SK_MAX, have + 1)) : 'Новый навык') + '</b></div></div></div>';
    }
    if (it.slot === 'bagup') return '<div class="detail" style="--rc:' + c + '"><div class="dh"><div class="cell big" style="--rc:' + c + '">' + (invArt(it) || icon('bagup', c)) + '</div><div><div class="nm">' + it.name + '</div><div class="sub">Расходник · награда за босса</div></div></div><p class="note" style="margin:0">Используйте (двойной клик или кнопка): рюкзак увеличится на +5 ячеек. Сейчас ' + S.bagMax + ', максимум ' + BAG_CAP + '.</p></div>';
    var h = '<div class="detail" style="--rc:' + c + '"><div class="dh"><div class="cell big" style="--rc:' + c + '">' + (invArt(it) || icon(iconKey(it), c)) + '</div><div><div class="nm">' + itemName(it) + '</div><div class="sub">' + RAR[it.tier] + ' · ' + typeName(it) + (it.set !== undefined && it.tier === 3 ? ' · комплект «' + SETS[it.set].n + '»' : '') + ' · сила ' + it.power + '</div>' + (cur ? '<div class="sub">Сравнение с: ' + itemName(cur) + '</div>' : '') + '</div></div>';
    h += '<div class="ratingLine" title="Основная характеристика с заточкой, тип и дополнительные свойства. Без бонуса комплекта.">Рейтинг ' + itemScore(it) +
      (cur ? ' · ' + diffTxt(itemScore(it)-itemScore(cur),'') : '') + '</div>';
    if (isEquipBook(it)) h += '<p class="note">Экипировка: этот фолиант надевается и не изучает навык.</p>';
    h += '<table class="cmp"><tr><td>' + pLabel(it.slot, it) + '</td><td><b>' + effVal(it) + pUnit(it.slot) + '</b></td>' + (bagItem ? '<td>' + (cur ? diffTxt(effVal(it) - effVal(cur), pUnit(it.slot)) : '<span class="up">новый слот</span>') + '</td>' : '') + '</tr>';
    it.aff.forEach(function (a) { var d = a.v - (cur ? affOf(cur, a.k) : 0); h += '<tr><td>' + AFX[a.k].n + '</td><td><b>+' + a.v + AFX[a.k].u + '</b></td>' + (bagItem ? '<td>' + diffTxt(Math.round(d * 10) / 10, AFX[a.k].u) + '</td>' : '') + '</tr>'; });
    if (bagItem && cur) cur.aff.forEach(function (a) { if (!affOf(it, a.k)) h += '<tr><td>' + AFX[a.k].n + '</td><td>—</td><td>' + diffTxt(-a.v, AFX[a.k].u) + '</td></tr>'; });
    h += '</table>';
    if (bagItem && !preview && id.indexOf('b:') === 0) {
      var cands = it.slot === 'ring' ? RING_KEYS.slice() : it.slot === 'weapon' ? ['weapon'].concat(canDual(it) && S.eq.weapon && !wtOf(S.eq.weapon).two ? ['off'] : []) : [];
      if (cands.length > 1) {
        var me = it; if (it.slot === 'weapon' && cands.indexOf('off') >= 0) { me = JSON.parse(JSON.stringify(it)); toOff(me); }
        h += '<div class="cmpall"><div class="sn">Сравнение по слотам</div>';
        cands.forEach(function (k) {
          var q = S.eq[k], cand = (k === 'off' ? me : it), sc = Math.round(itemScore(cand)), dv = q ? sc - Math.round(itemScore(q)) : sc;
          h += '<div class="crow"><span class="cl">' + SLOTN[k] + '</span><span class="cn" style="color:' + (q ? RCOL[q.tier] : '#888') + '">' + (q ? itemName(q) + (q.lock ? ' 🔒' : '') + ' · ' + Math.round(itemScore(q)) : 'пусто') + '</span>' + diffTxt(dv, ' очк.') + (q && q.lock ? '' : btn('equipto', id.slice(2) + '|' + k, 'Сюда', 'go')) + '</div>';
        });
        h += '<div class="note" style="margin:2px 0 0">Рейтинг учитывает тип, заточку и свойства вещи. Бонусы комплекта считаются отдельно.</div></div>';
      }
    }
    h += '<p class="note" style="margin:4px 0">' + (it.slot === 'weapon' ? wtOf(it).d : it.slot === 'off' ? otOf(it).d : '') + '</p>';
    if (it.tier === 3) {
      var cnt = 0; SLOTS.forEach(function (sl) { var q = S.eq[sl]; if (q && q.tier === 3 && q.set === it.set) cnt++; });
      h += '<div class="setb"><div class="sn">Комплект «' + SETS[it.set].n + '» · надето ' + cnt + ' из 13</div>' + SETB.map(function (b) { return '<div class="' + (cnt >= b[0] ? 'on' : '') + '">(' + b[0] + ') ' + b[1] + '</div>'; }).join('') + '<div class="' + (cnt >= 4 ? 'on' : '') + '">(4) Особый бонус комплекта: ' + SETS[it.set].th + '</div></div>';
    }
    if (preview) return h + '<p class="note" style="margin:0">Нажмите на вещь, чтобы выбрать. Двойной клик: надеть или снять.</p></div>';
    if (!bagItem) h += it.plus < MAX_SHARPEN ? '<p class="note" style="margin:0">Заточка +' + it.plus + ' → +' + (Math.min(MAX_SHARPEN, it.plus + 1)) + ': шанс ' + Math.round(CHANCE[it.plus] * 100) + '%' + (it.plus >= 6 ? ', при неудаче −1' : '') + '. Каждый уровень даёт +10% к основному параметру.</p>' : '<p class="note" style="margin:0">Максимальная заточка +10</p>';
    return h + '</div>';
  }
  function selActsHTML() {
    var it = selItem(); if (!it) return '<span class="note" style="margin:0">Выберите вещь, чтобы увидеть действия.</span>';
    var id = S.sel;
    if (it.slotBook) return (S.slotMax < 40 ? btn('learnbook', id.slice(2), 'Открыть ячейку навыка', 'go', it.lock) : '') + btn('lockbag', id.slice(2), it.lock ? '🔒 Закреплено' : '🔓 Закрепить', it.lock ? 'go' : '') + btn('sell', id.slice(2), 'Продать · ' + sellPrice(it) + ' з.', '', it.lock);
    if (it.book) return btn('learnbook', id.slice(2), S.skills[it.sid] ? ((it.rar || 0) > skRar(it.sid) ? 'Поднять ступень' : 'Усилить · +1 ур.') : 'Изучить', 'go') + btn('lockbag', id.slice(2), it.lock ? '🔒 Закреплено' : 'Закрепить') + btn('tostash', id.slice(2), 'В сундук') + btn('sell', id.slice(2), 'Продать · ' + sellPrice(it) + ' з.', '', it.lock);
    if (it.slot === 'bagup') return btn('usebag', id.slice(2), 'Использовать · +5 ячеек', 'go');
    if (id.indexOf('s:') === 0) return btn('fromstash', id.slice(2), 'В рюкзак', 'go');
    if (isEquipBook(it)) return btn('lockbag', id.slice(2), it.lock ? '🔒 Закреплено' : '🔓 Закрепить', it.lock ? 'go' : '') + btn('tostash', id.slice(2), 'В сундук') + btn('equip', id.slice(2), 'Надеть фолиант', 'go') + btn('sell', id.slice(2), 'Продать · ' + sellPrice(it) + ' з.', '', it.lock);
    if (id.indexOf('b:') === 0) return btn('lockbag', id.slice(2), it.lock ? '🔒 Закреплено' : '🔓 Закрепить', it.lock ? 'go' : '') + btn('tostash', id.slice(2), 'В сундук') + (it.aff && it.aff.length ? btn('cube', id.slice(2), '⬡ Куб') : '') + btn('equip', id.slice(2), 'Надеть', 'go') + (canDual(it) && !(S.eq.weapon && wtOf(S.eq.weapon).two) ? btn('equipoff', id.slice(2), 'В левую руку') : '') + (it.slot === 'off' && OT[it.ot || 0] && OT[it.ot || 0].kind === 'dual' ? btn('equipto', id.slice(2) + '|weapon', 'В правую руку') + btn('equipoff', id.slice(2), 'В левую руку') : '') + btn('sell', id.slice(2), 'Продать · ' + sellPrice(it) + ' з.', '', it.lock);
    var cost = sharpCost(it);
    return btn('lockitem', id.slice(2), it.lock ? '🔒 Закреплено' : '🔓 Закрепить', it.lock ? 'go' : '') + (it.lock ? '' : btn('unequip', id.slice(2), 'Снять'));
  }
  var newGameArmed = false, bagFilter = 'all', bagSub = '', gearRenderKey = null;
  function bagSubKey(b) { return b.slot === 'weapon' ? 'w' + (b.wt || 0) : b.slot === 'off' ? 'o' + (b.ot || 0) : b.slot; }
  function bagSubName(k) { return k.charAt(0) === 'w' && /^w\d+$/.test(k) ? WT[+k.slice(1)].n : /^o\d+$/.test(k) ? OT[+k.slice(1)].n : (SLOTN[k] || k); }
  function bagGroup(it) {
    if (it.slotBook) return 0;
    if (it.book) return 1;
    if (isEquipBook(it)) return 2;
    if (it.slot === 'weapon' || it.slot === 'off') return 3;
    if (['helm','shoulders','armor','gloves','pants','boots'].indexOf(it.slot) >= 0) return 4;
    if (it.slot === 'amulet' || it.slot === 'ring') return 5;
    return 6;
  }
  function orderedBagIndices() {
    return S.bag.map(function (_, i) { return i; }).sort(function (ia, ib) {
      var a = S.bag[ia], b = S.bag[ib], ga = bagGroup(a), gb = bagGroup(b);
      if (ga !== gb) return ga - gb;
      if (a.slot !== b.slot) return String(a.slot).localeCompare(String(b.slot), 'ru');
      if (a.tier !== b.tier) return b.tier - a.tier;
      if (ga >= 3 && ga <= 5) { var d = itemScore(b) - itemScore(a); if (d) return d; }
      return ia - ib;
    });
  }
  var lastBagMarkup;
  function renderChar() {
    $('heroTitle').textContent = 'Инвентарь'; $('heroName').textContent = (S.hname ? S.hname + ' · ' : '') + className() + ' · уровень ' + S.level; $('goldHero').textContent = S.gold; $('bagCount').textContent = S.bag.length + ' / ' + S.bagMax;
    var lr = '';
    if (S.tier > 0) lr = '<div class="looks">Внешность:' + LOOKS[S.path].map(function (l, i) { return '<button class="swatch' + (S.look === i ? ' on' : '') + '" type="button" data-act="look" data-v="' + i + '"><i style="background:' + css(l.main) + '"></i>' + l.n + '</button>'; }).join('') + '</div>';
    var nextEvo = S.tier < 3 ? 'Следующая эволюция на уровне ' + (S.tier + 1) * 5 + '.' : 'Высшая ступень эволюции.';
    $('lookRow').innerHTML = lr + '<p class="note" style="margin-top:6px">' + nextEvo + '</p>';
    var it = selItem(); if (!it) S.sel = '';
    $('heroDetail').innerHTML = it ? detailHTML(it, S.sel) : '<p class="note dhint">Число под вещью — рейтинг с учётом заточки и свойств. ▲ означает улучшение в том же слоте. Нажми для сравнения.</p>';
    function eqSlot(s) {
      var q = S.eq[s];
      return '<div class="slotbox ' + s + '" title="' + SLOTN[s] + '">' + (q ? cellHTML(q, 'e:' + s, false) : '<div class="cell empty">' + icon(slotOf(s), '#6f5438') + '</div>') + '<small>' + SLOTN[s] + '</small></div>';
    }
    var currentGearKey = JSON.stringify(S.eq) + (S.sel.indexOf('e:') === 0 ? S.sel : '');
    if (gearRenderKey !== currentGearKey) {
    $('eqList').innerHTML = '<div class="equipTitle">Снаряжение</div><div class="gearBoard"><img class="heroArt" src="./assets/hero.png" alt="Образ героя" draggable="false">' +
      ['helm','shoulders','armor','weapon','gloves','off','boots','pants'].map(eqSlot).join('') + '</div>' +
      '<div class="equipTitle jewelryTitle">Украшения</div><div class="jewelryBoard">' +
      ['amulet','ring','ring2','ring3','ring4'].map(eqSlot).join('') + '</div>';
    gearRenderKey = currentGearKey;
    }
    var wn = S.eq.weapon ? wtOf(S.eq.weapon).n : 'Без оружия', xpP = Math.min(100, Math.round(100 * S.xp / xpNeed()));
    $('heroCard').innerHTML = '<div class="hc1"><b>' + className() + '</b><span>ур. ' + S.level + '</span></div><div class="hcx"><i style="width:' + xpP + '%"></i></div>' +
      '<div class="hc2"><span title="Урон">⚔ <b>' + Math.round(baseDmg()) + '</b></span><span title="Броня">🛡 <b>' + S.armor + '</b></span><span title="Здоровье">❤ <b>' + S.maxHp + '</b></span><span title="Мана">✦ <b>' + S.maxMp + '</b></span></div>' +
      '<div class="hc3">' + wn + (S.setN >= 2 ? ' · комплект ' + S.setN + ' шт.' : '') + '</div>';
    var BF = { weapon: ['weapon', 'off'], armor: ['helm', 'shoulders', 'armor', 'gloves', 'pants', 'boots'], jewel: ['amulet', 'ring'] };
    function bfOk(b) { if (bagFilter === 'all' || bagFilter === 'stash') return true; if (bagFilter === 'book') return !!b.book || isEquipBook(b); if (bagFilter === 'other') return b.slot === 'bagup'; return !b.book && !isEquipBook(b) && BF[bagFilter] && BF[bagFilter].indexOf(b.slot) >= 0 && (!bagSub || bagSubKey(b) === bagSub); }
    var bfc = { all: S.bag.length, weapon: 0, armor: 0, jewel: 0, book: 0 }; S.bag.forEach(function (b) { if (b.book || isEquipBook(b)) bfc.book++; else for (var fk in BF) if (BF[fk].indexOf(b.slot) >= 0) bfc[fk]++; });
    $('bagFilt').innerHTML = [['all', 'Все'], ['weapon', 'Оружие'], ['armor', 'Броня'], ['jewel', 'Украшения'], ['book', 'Книги'], ['stash', 'Сундук']].map(function (f) { return '<button type="button" class="chip' + (bagFilter === f[0] ? ' on' : '') + (f[0] === 'stash' ? ' stash' : '') + '" data-act="bagf" data-v="' + f[0] + '">' + f[1] + ' <i>' + (f[0] === 'stash' ? S.stash.length + '/' + STASH_MAX : bfc[f[0]]) + '</i></button>'; }).join('');
    var subEl = $('bagSub'), subCnt = {}, subOrder = [];
    if (BF[bagFilter]) { S.bag.forEach(function (b) { if (!b.book && !isEquipBook(b) && BF[bagFilter].indexOf(b.slot) >= 0) { var k = bagSubKey(b); if (!subCnt[k]) { subCnt[k] = 0; subOrder.push(k); } subCnt[k]++; } }); if (bagSub && !subCnt[bagSub]) bagSub = ''; }
    else bagSub = '';
    if (subEl) {
      if (BF[bagFilter] && subOrder.length > 1) {
        subEl.hidden = false;
        subEl.innerHTML = '<button type="button" class="chip' + (bagSub ? '' : ' on') + '" data-act="bagsub" data-v="">Все <i>' + bfc[bagFilter] + '</i></button>' + subOrder.map(function (k) { return '<button type="button" class="chip' + (bagSub === k ? ' on' : '') + '" data-act="bagsub" data-v="' + k + '">' + bagSubName(k) + ' <i>' + subCnt[k] + '</i></button>'; }).join('');
      } else { subEl.hidden = true; subEl.innerHTML = ''; }
    }
    var cells = '', shown = 0, bagOrder = orderedBagIndices();
    for (var bi = 0; bi < S.bagMax; bi++) {
      var bagIndex = bagOrder[bi], b = bagIndex === undefined ? null : S.bag[bagIndex];
      if (!b) { if (bagFilter === 'all' || bagFilter === 'stash') cells += '<div class="cell empty"></div>'; continue; }
      if (!bfOk(b)) continue;
      shown++;
      var cur = eqCur(b);
      cells += cellHTML(b, 'b:' + bagIndex, gearItem(b) && (!cur || itemScore(b) > itemScore(cur)));
    }
    var sg = $('stashGrid'), sh = $('stashHead');
    if (bagFilter === 'stash') { var sc = ''; for (var si = 0; si < STASH_MAX; si++) { var sq = S.stash[si]; sc += sq ? cellHTML(sq, 's:' + si, false) : '<div class="cell empty"></div>'; } sg.innerHTML = sc; sg.hidden = sh.hidden = false; sh.textContent = '☁ Сундук · ' + S.stash.length + ' / ' + STASH_MAX; } else { sg.hidden = sh.hidden = true; sg.innerHTML = ''; }
    if (bagFilter !== 'all' && bagFilter !== 'stash') for (var pe = shown; pe < 12; pe++) cells += '<div class="cell empty"></div>';
    if (cells !== lastBagMarkup) {
      $('bagGrid').innerHTML = cells;
      lastBagMarkup = cells;
    }
    var whites = 0, blues = 0; S.bag.forEach(function (q) { if (!q.lock && q.plus === 0 && q.slot !== 'bagup' && !q.book) { if (q.tier === 0) whites++; if (q.tier <= 1) blues++; } });
    $('selActs').innerHTML = selActsHTML();
    var learnN = S.bag.filter(canLearnBook).length, junkN = junkPreview()[0], bookN = junkPreview(true)[0];
    var slotN = Math.min(Math.max(0, 40 - S.slotMax), S.bag.filter(function (q) { return q && q.slotBook && !q.lock; }).length);
    drawGearControls();
    var betterN = manualGear().worn;
    var selectedSlot = S.sel.indexOf('e:')===0 ? S.sel.slice(2) : '', selectedGear = selectedSlot ? S.eq[selectedSlot] : null;
    var sharpLabel = 'Заточить выбранную вещь';
    var sharpDisabled = true;
    if(selectedGear){ var selectedCost=sharpCost(selectedGear); sharpLabel='Заточить · '+selectedCost+' з.'; sharpDisabled=!!selectedGear.lock || selectedGear.plus>=10 || S.gold<selectedCost; }
    $('invQuick').innerHTML = '<div class="quickTitle">Быстрые действия</div>' +
      btn('slotbooks', 0, S.slotMax >= 40 ? '✦ Ячейки навыков 40/40' : '✦ Открыть ячейки · ' + slotN, slotN ? 'go primary' : '', !slotN) +
      btn('learnall', 0, '📖 Изучить книги · ' + learnN, learnN ? 'go primary' : '', !learnN) +
      btn('junk', 0, '◆ Продать хлам · ' + junkN, '', !junkN) +
      btn('sellbooks', 0, '📕 Продать лишние книги · ' + bookN, bookN ? 'primary' : '', !bookN) +
      btn('equipbest', 0, '🛡 Надеть лучшее' + (betterN ? ' · ' + betterN : ''), betterN ? 'primary' : '', !betterN) +
      btn('sharpen', selectedSlot || '', '⚒ ' + sharpLabel, selectedGear ? 'primary' : '', sharpDisabled);
    var alls = 0; S.bag.forEach(function (q) { if (!q.lock && (q.slot !== 'bagup' || S.bagMax >= BAG_CAP) && !q.book && q.plus === 0) alls++; });
    var yels = 0; S.bag.forEach(function (q) { if (!q.lock && q.plus === 0 && q.slot !== 'bagup' && !q.book && q.tier <= 2) yels++; });
    if (sellMode) {
      var ml = markedList(), mg = 0; ml.forEach(function (i) { mg += sellPrice(S.bag[i]); });
      $('bagActs').innerHTML = btn('sellmarked', 0, 'Продать выбранные (' + ml.length + ') · ' + mg + ' з.', 'go', !ml.length) +
        btn('markt', 0, 'Отметить белые') + btn('markt', 1, 'белые и синие') + btn('markt', 2, 'включая жёлтые') + btn('markclr', 0, 'Сбросить') + btn('sellmode', 0, 'Готово');
    } else {
      $('bagActs').innerHTML = '<details class="invMore"><summary class="btn sm">Дополнительные действия ▾</summary><div class="invMoreBody">' + btn('sellup', 0, 'Продать белые · ' + whites + ' шт.', 'go', !whites) + btn('sellmode', 1, 'Выбрать для продажи', '', S.bag.length < 1) + btn('buybag', 0, '+5 ячеек · ' + (500 + Math.max(0, (S.bagMax - 50) / 5) * 100) + ' з.', '', S.bagMax >= BAG_CAP || S.gold < 500 + Math.max(0, (S.bagMax - 50) / 5) * 100) + btn('sellup', 1, 'Белые и синие (' + blues + ')', '', !blues) + btn('sellup', 2, 'Включая жёлтые (' + yels + ')', '', !yels) + btn('sellup', 9, 'Продать все (' + alls + ')', '', !alls) + btn('markjunk', 0, 'Показать хлам (' + junkPreview()[0] + ')', '', !junkPreview()[0]) + btn('allstash', 0, 'Всё в сундук', '', !S.bag.length) + '</div></details>';
    }
    if (bagFilter === 'stash') $('bagActs').innerHTML = btn('allbag', 0, 'Всё из сундука в рюкзак', 'go', !S.stash.length) + btn('allstash', 0, 'Всё незакреплённое в сундук', '', !S.bag.length) + '<span class="note" style="margin:0">Нажми вещь, затем «В сундук» или «В рюкзак». Закреплённые 🔒 остаются в рюкзаке.</span>';
    else if (sellMode) $('bagActs').innerHTML += btn('allstash', 0, 'Всё в сундук', '', !S.bag.length);
    $('pickFilt').innerHTML = '';
    var dm = Math.round(baseDmg() * (S.path === 'mage' ? 0.9 : 1 + 0.2 * S.warN));
    var asp = Math.round(100 / (S.wtCd || 0.6)) / 100;
    $('statGrid').innerHTML = '<div>Класс<b>' + className() + '</b></div><div>Убито<b>' + S.kills + '</b></div><div>Урон<b>' + dm + '</b></div><div>Броня<b>' + S.armor + '</b></div>' +
      '<div>Атак в секунду<b>' + asp.toFixed(2) + '</b></div><div>Сила навыков<b>+' + Math.round(((S.skPow || 1) - 1) * 100) + '%</b></div>' +
      '<div>Скорость<b>+' + Math.round(S.spdB * 100) + '%</b></div><div>Крит<b>' + fnum(S.crit) + '%</b></div><div>Здоровье<b>' + S.maxHp + '</b></div><div>Мана<b>' + S.maxMp + '</b></div>' +
      '<div>Вампиризм<b>' + fnum(S.life) + '%</b></div><div>Опыт<b>' + S.xp + ' / ' + xpNeed() + '</b></div><div>Бонус опыта<b>+' + fnum(S.xpB) + '%</b></div><div>Бонус золота<b>+' + fnum(S.goldB) + '%</b></div>' + (S.setN >= 2 ? '<div style="grid-column:1/-1;color:#4be06a">Бонус комплекта: ' + S.setN + ' шт.</div>' : '');
    var classPerks = [S.cls, S.cls2].filter(function (c) { return c && CLS_INFO[c]; }).map(function (c, i) { return (i ? CLS_INFO[c].n + ' (вполовину): ' : '') + CLS_INFO[c].d.split('. Старт')[0]; }).join('<br>'); $('statGrid').insertAdjacentHTML('afterbegin', '<div style="grid-column:1/-1"><small>Бонусы класса: ' + classPerks + '</small></div>'); if ($('newGameBtn')) $('newGameBtn').textContent = newGameArmed ? 'Точно? Нажмите ещё раз' : 'Начать заново';
  }

  /* ---- эволюция ---- */
  var evoSel = { path: 'warrior', look: 0 };
  var EVO_DESC = { warrior: 'Ближний бой. +70 здоровья, +6 брони, удары сильнее на 20%.', mage: 'Дальний бой огненными болтами. +60 маны, заклинания сильнее на 35%.' };
  function renderEvo() {
    var T = S.evo;
    $('evoTitle').textContent = 'Эволюция, ступень ' + T + ' из 3';
    $('evoNote').textContent = 'Герой становится крупнее и сильнее. Выберите путь и облик, превью видно на герое.';
    $('evoCards').innerHTML = ['warrior', 'mage'].map(function (p) {
      return '<button class="card' + (evoSel.path === p ? ' on' : '') + '" type="button" data-act="evo-path" data-v="' + p + '"><b>' + CLS[p][T - 1] + '</b><span>' + EVO_DESC[p] + '</span></button>';
    }).join('');
    $('evoLooks').innerHTML = '<div class="looks">Внешность:' + LOOKS[evoSel.path].map(function (l, i) {
      return '<button class="swatch' + (evoSel.look === i ? ' on' : '') + '" type="button" data-act="evo-look" data-v="' + i + '"><i style="background:' + css(l.main) + '"></i>' + l.n + '</button>';
    }).join('') + '</div>';
  }
  function openEvo(tier) {
    S.evo = tier; S.paused = true; evoSel = { path: S.path || 'warrior', look: 0 };
    closePanels(); $('evoPanel').hidden = false; renderEvo(); buildHero(evoSel.path, evoSel.look, S.evo);
  }
  function applyEvo() {
    S.tier = S.evo; S.path = evoSel.path; S.look = evoSel.look;
    if (S.path === 'warrior') S.warN++; else S.mageN++;
    S.evo = 0; S.paused = false; derive(); S.hp = S.maxHp; S.mp = S.maxMp; $('evoPanel').hidden = true;
    buildHero(S.path, S.look, S.tier);
    addRing(player.x, player.y, player.z, 0xffe08a, 6, 1.0); addRing(player.x, player.y, player.z, LOOKS[S.path][S.look].glow, 4, 0.8); sfx('level');
    toast('Эволюция: <b>' + className() + '</b>', '#ffe08a'); saveDirty = true; refreshAll(); checkEvo();
  }
  function gainXp(n) {
    var gx = Math.round(n * (1 + S.xpB / 100)); S.xp += gx; petGainXp(gx);
    while (S.xp >= xpNeed()) {
      S.xp -= xpNeed(); S.level++; derive(); S.hp = S.maxHp; S.mp = S.maxMp;
      addRing(player.x, player.y, player.z, 0xffe08a, 4.5, 0.8); sfx('level');
      toast('Уровень <b>' + S.level + '</b>', '#ffe08a'); saveDirty = true; try { say('lvl'); } catch (eS) {}
    }
    checkEvo();
  }
  function checkEvo() { return; if (!S.evo && S.tier < 3 && S.level >= (S.tier + 1) * 5) openEvo(S.tier + 1); }

  /* ---- панели и подсказки ---- */
  function renderOpen() { if (!$('skillPanel').hidden) renderSkills(); if (!$('charPanel').hidden) renderChar(); if (!$('evoPanel').hidden) renderEvo(); if (!$('petPanel').hidden) renderPets(); }
  function nextGoal() {
    if (!LV) return null;
    for (var ci = 0; ci < camps.length; ci++) if (!camps[ci].cleared) return camps[ci];
    return null;
  }
  function chapter2Objective() {
    if (!S.barrierActivated) return '';
    if (S.chapter2Stage===0) return 'Вернись в замок и поговори с королём Эдгаром';
    if (S.chapter2Stage===2) return 'Вернись к королю Эдгару с печатью дозора';
    if (S.chapter2Stage===4) return 'Вернись к королю Эдгару с донесением';
    if (S.chapter2Stage>=5) return 'Глава II завершена · дальше свободное исследование';
    var target=S.chapter2Stage===1?15:17, place=target===15?'Кривая гать':'Сторожевая башня';
    if (!LV || LV.depth!==target) return 'Дойди до точки «'+place+'» · глубина '+target;
    return LV.cleared?'Вернись к королю Эдгару':LV.bossSpawned?'Победи хранителя у алтаря':LV.clearedN>=LV.n?'Зажги алтарь · призови хранителя':'Очисти лагеря: «'+place+'» · '+(LV.clearedN+1)+'/'+LV.n;
  }
  function refreshQuest() {
    if (!LV) return;
    $('depthN').textContent = LV.castle ? 'Замок' : LV.depth; $('enemyLv').textContent = LV.castle ? 'Безопасно' : 'ур. ' + LV.lvMin + '–' + LV.lvMax;
    $('kills').textContent = S.kills; $('goldN').textContent = S.gold; $('campsN').textContent = LV.castle ? '—' : LV.clearedN + ' / ' + LV.n;
    $('findsLabel').hidden = !P.largeRegion; $('findsN').hidden = !P.largeRegion;
    if (P.largeRegion) $('findsN').textContent = (S.grayFinds || []).filter(Boolean).length + ' / 3';
    var nx = nextGoal();
    var crystalIndex=crystalIndexAtDepth(LV.depth), villagePrologue = S.prologueStage === 1 && LV.depth === 1, frontierMission = LV.frontierMission && !crystalFound(crystalIndex), outpostMission = LV.outpostMission && !S.firstOutpost, crystalTitle=crystalIndex>=0?CRYSTAL_STAGES[crystalIndex].name:'', crystalNo=crystalIndex>=0?CRYSTAL_ORDINALS[crystalIndex].toLowerCase():'';
    $('qmini').textContent = LV.castle ? 'Королевская аудиенция' : frontierMission ? 'Сюжет · '+crystalTitle : outpostMission ? 'Сюжет · Перевал Стражей' : villagePrologue ? 'Пролог · оборона деревни' : 'Глубина ' + LV.depth + ' · ' + LV.clearedN + '/' + LV.n;
    $('nextSlot').textContent = LV.castle ? (S.prologueStage < 4 ? 'Поговори с королём' : S.firstCrystal ? 'Первый кристалл найден' : 'Портал открыт · Серый рубеж') : frontierMission ? (LV.cleared ? 'Подбери '+crystalNo+' кристалл у алтаря' : LV.bossSpawned ? 'Победи предводителя' : LV.clearedN >= LV.n ? 'Зажги алтарь · призови предводителя' : 'Очисти лагеря · ' + (LV.clearedN + 1) + '/' + LV.n) : outpostMission ? (LV.cleared ? 'Подними знамя аванпоста' : LV.bossSpawned ? 'Победи главаря перевала' : LV.clearedN >= LV.n ? 'Зажги алтарь · призови главаря' : 'Очисти перевал · ' + (LV.clearedN + 1) + '/' + LV.n) : villagePrologue ? (LV.cleared ? 'Деревня спасена' : LV.bossSpawned ? 'Победи вожака у алтаря' : LV.clearedN >= LV.n ? 'Зажги алтарь · призови вожака' : 'Отбей деревню · лагерь ' + (LV.clearedN + 1) + '/' + LV.n) : LV.cleared ? 'В портал!' : LV.bossSpawned ? 'Убить босса' : LV.clearedN >= LV.n ? 'Зажги алтарь · призови босса' : nx ? '№' + (nx.idx + 1) + ' ' + nx.name : 'Найди лагерь';
    if (frontierMission && LV.largeRegion && !LV.cleared && !LV.bossSpawned && LV.clearedN < LV.n && nx) $('nextSlot').textContent = 'Иди к лагерю: ' + nx.name + ' · ' + (LV.clearedN + 1) + '/' + LV.n;
    if (S.barrierActivated) { $('qmini').textContent = S.chapter2Stage>=5?'Сюжет · Глава II завершена':'Сюжет · След снятой печати'; $('nextSlot').textContent = chapter2Objective(); }
  }
  function refreshAll() { refreshQuest(); renderOpen(); }
  function openPanel(id) { $('charPanel').hidden = id !== 'charPanel'; $('skillPanel').hidden = id !== 'skillPanel'; $('petPanel').hidden = id !== 'petPanel'; renderOpen(); }
  function closePanels() { gearDraft = null; $('charPanel').hidden = true; $('skillPanel').hidden = true; $('petPanel').hidden = true; newGameArmed = false; }
  function togglePanel(id) { if ($(id).hidden) { openPanel(id); } else closePanels(); }
  var homeCd = 0;
  function onAct(act, v) {
    if (act === 'gearToggle' || act === 'gearSettings' || act === 'gearApply' || act === 'gearHelp') { gearAction(act); return; }
    if (act === 'sharpen') { sharpen(v); S.sel = 'e:' + v; }
    else if (act === 'cube') { cubeOpen(+v); }
    else if (act === 'bagf') { bagFilter = v; bagSub = ''; }
    else if (act === 'bagsub') { bagSub = v; }
    else if (act === 'equip') equipBag(+v);
    else if (act === 'lockitem') { var li = S.eq[v]; if (li) { li.lock = !li.lock; saveDirty = true; } }
    else if (act === 'lockbag') { var lb = S.bag[+v]; if (lb) { lb.lock = !lb.lock; saveDirty = true; } }
    else if (act === 'equipto') { var ep = String(v).split('|'); equipBag(+ep[0], ep[1]); }
    else if (act === 'pickf') { return; }
    else if (act === 'tostash') toStash(+v);
    else if (act === 'fromstash') fromStash(+v);
    else if (act === 'allstash') allStash();
    else if (act === 'allbag') allBag();
    else if (act === 'equipoff') equipBag(+v, 'off');
    else if (act === 'unequip') unequip(v);
    else if (act === 'usebag') useBagUp(+v);
    else if (act === 'buybag') { var bc = 500 + Math.max(0, (S.bagMax - 50) / 5) * 100; if (S.bagMax < BAG_CAP && S.gold >= bc) { S.gold -= bc; S.bagMax = Math.min(BAG_CAP, S.bagMax + 5); saveDirty = true; sfx('level'); toast('Рюкзак: ' + S.bagMax + ' ячеек', '#ffe08a'); } }
    else if (act === 'sell') sellBag(+v);
    else if (act === 'learnbook') equipBag(+v);
    else if (act === 'learnall') learnUsefulBooks();
    else if (act === 'slotbooks') openSkillSlotBooks();
    else if (act === 'junk') { var jp = junkPreview(); if (jp[0] && sellConfirm('junk', jp[0], jp[1])) sellJunk(); }
    else if (act === 'sellbooks') { var bp = junkPreview(true); if (bp[0]) sellJunk(false, true); }
    else if (act === 'markjunk') { sellMode = true; marks = {}; S.bag.forEach(function (q, i) { if (isJunk(q)) marks['b:' + i] = 1; }); toast('Отмечено на продажу. Лишнее можно снять нажатием, затем «Продать выбранные»', '#e0b04a'); }
    else if (act === 'sellup') { var sp = sellPreview(+v); if (sp[0]) sellUpTo(+v); }
    else if (act === 'equipbest') equipBest(false);
    else if (act === 'autoequip') return;
    else if (act === 'sellmode') { sellMode = v === '1'; marks = {}; }
    else if (act === 'markt') { marks = {}; S.bag.forEach(function (q, i) { if (!q.lock && q.slot !== 'bagup' && !q.book && q.plus === 0 && q.tier <= +v) marks['b:' + i] = 1; }); }
    else if (act === 'markclr') marks = {};
    else if (act === 'sellmarked') { var ml0 = markedList().filter(function (i) { return !S.bag[i].lock; }), mg0 = 0; ml0.forEach(function (i) { mg0 += sellPrice(S.bag[i]); }); if (ml0.length && sellConfirm('sellmarked:0', ml0.length, mg0)) sellMarked(); }
    else if (act === 'look') { S.look = +v; buildHero(S.path, S.look, S.tier); saveDirty = true; }
    else if (act === 'evo-path') { evoSel.path = v; evoSel.look = 0; buildHero(evoSel.path, evoSel.look, S.evo); }
    else if (act === 'evo-look') { evoSel.look = +v; buildHero(evoSel.path, evoSel.look, S.evo); }
    else if (act === 'evo-ok') { applyEvo(); return; }
    else if (act === 'newgame') {
      if (!newGameArmed) { newGameArmed = true; setTimeout(function () { newGameArmed = false; if (!$('charPanel').hidden) renderChar(); }, 4000); }
      else { try { var beforeNew = localStorage.getItem(SAVE_KEY); if (beforeNew) keepRecovery(beforeNew); localStorage.removeItem(SAVE_KEY); } catch (e) {} window.__noSave = true; location.reload(); return; }
    }
    refreshAll();
  }
  var lastTapId = '', lastTapT = 0;
  stage.addEventListener('dragstart', function (e) {
    var r = e.target.closest && e.target.closest('[data-sel]'); if (!r) return; var id = r.getAttribute('data-sel');
    if (id.indexOf('b:') !== 0 && id.indexOf('s:') !== 0) { e.preventDefault(); return; }
    try { e.dataTransfer.setData('text/plain', id); e.dataTransfer.effectAllowed = 'move'; } catch (x) {} window.__dragId = id; S.sel = id;
  });
  stage.addEventListener('dragover', function (e) { if (window.__dragId && e.target.closest && e.target.closest('.slotbox,.chip')) e.preventDefault(); });
  stage.addEventListener('drop', function (e) {
    var ch = e.target.closest && e.target.closest('.chip'), id0 = window.__dragId;
    if (ch && id0) { window.__dragId = null; e.preventDefault(); var cv = ch.getAttribute('data-v'); if (cv === 'stash' && id0.indexOf('b:') === 0) toStash(+id0.slice(2)); else if (cv !== 'stash' && id0.indexOf('s:') === 0) fromStash(+id0.slice(2)); refreshAll(); return; }
    var sb = e.target.closest && e.target.closest('.slotbox'), id = window.__dragId; window.__dragId = null; if (!sb || !id || id.indexOf('b:') !== 0) return; e.preventDefault();
    var key = (sb.className.split(/\s+/)[1] || ''), q = S.bag[+id.slice(2)]; if (!q || SLOTS.indexOf(key) < 0) return;
    if (q.slot === slotOf(key) || (key === 'off' && canDual(q)) || (key === 'weapon' && q.slot === 'off' && OT[q.ot || 0] && OT[q.ot || 0].kind === 'dual')) { sfxInit(); equipBag(+id.slice(2), key); refreshAll(); }
    else toast('Эта вещь не подходит в слот «' + SLOTN[key] + '»', '#e07a6a');
  });
  stage.addEventListener('dragend', function () { window.__dragId = null; });
  stage.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]');
    if (b) { sfxInit(); onAct(b.getAttribute('data-act'), b.getAttribute('data-v')); return; }
    var r = e.target.closest('[data-sel]');
    if (r) {
      var id = r.getAttribute('data-sel');
      if (sellMode && id.indexOf('b:') === 0) { sellAsk = null; var q = S.bag[+id.slice(2)]; if (q && q.slot !== 'bagup') { if (marks[id]) delete marks[id]; else marks[id] = 1; } }
      var now = Date.now();
      if (!sellMode && id === lastTapId && now - lastTapT < 450) {
        lastTapId = ''; lastTapT = 0;
        if (id.indexOf('b:') === 0) { var tapped = S.bag[+id.slice(2)]; if (tapped && isEquipBook(tapped)) { S.sel = id; toast('Это фолиант экипировки. Для него есть кнопка «Надеть фолиант».', '#e7bf77'); renderOpen(); return; } equipBag(+id.slice(2)); } else if (id.indexOf('e:') === 0) unequip(id.slice(2));
        refreshAll(); return;
      }
      lastTapId = id; lastTapT = now;
      S.sel = id; renderOpen();
    }
  });
  function previewTip(id) {
    var q = id.indexOf('e:') === 0 ? S.eq[id.slice(2)] : id.indexOf('s:') === 0 ? S.stash[+id.slice(2)] : S.bag[+id.slice(2)];
    var it = id ? q : selItem();
    $('heroDetail').innerHTML = it ? detailHTML(it, id || S.sel, !!id) : '<p class="note dhint">Число под вещью — её рейтинг. ▲ означает, что он выше, чем у надетой вещи. Наведи или нажми для сравнения.</p>';
  }
  stage.addEventListener('mouseover', function (e) {
    if ($('charPanel').hidden) return;
    var r = e.target.closest('#charPanel [data-sel]'); if (!r) return;
    var id = r.getAttribute('data-sel'); if (id === S.sel) return; previewTip(id);
  });
  stage.addEventListener('mouseout', function (e) {
    if ($('charPanel').hidden) return;
    var r = e.target.closest('#charPanel [data-sel]'); if (!r || (e.relatedTarget && r.contains(e.relatedTarget))) return;
    previewTip('');
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-close]'), function (b) { b.addEventListener('click', closePanels); });
  $('b-char').addEventListener('click', function () { sfxInit(); togglePanel('charPanel'); });

  var hpFill = $('hpFill'), mpFill = $('mpFill'), hpTxt = $('hpTxt'), mpTxt = $('mpTxt'), xpFill = $('xpFill'), lvlTxt = $('lvl');
  var tbar = $('targetbar'), tname = $('tname'), tfill = $('tfill');
  var hurtEl = $('hurt'), hurtT = 0, portalTag = null, altarTag = null;
  function placeTag(el, x, y, z, maxDist) {
    vtmp.set(x, y, z).project(camera);
    var far2 = Math.hypot(x - player.x, z - player.z) > (maxDist || 1e9);
    if (vtmp.z > 1 || far2) { el.style.visibility = 'hidden'; return; }
    el.style.visibility = 'visible';
    el.style.transform = 'translate(' + ((vtmp.x * 0.5 + 0.5) * VW).toFixed(1) + 'px,' + ((-vtmp.y * 0.5 + 0.5) * VH).toFixed(1) + 'px) translate(-50%,-50%)';
  }
  var enemyHpEls = [];
  for (var eh = 0; eh < 10; eh++) { var ebar = document.createElement('div'); ebar.className = 'enemyHP'; ebar.style.display = 'none'; ebar.innerHTML = '<i></i>'; ebar.fill = ebar.firstChild; $('floaters').appendChild(ebar); enemyHpEls.push(ebar); }
  function updateEnemyHp() {
    var near = [], maxD = (isMobile || LITE ? 18 : 24);
    for (var k = 0; k < goblins.length; k++) { var g = goblins[k]; if (g.dead || !g.mesh.visible) continue; var d = Math.hypot(g.x-player.x,g.z-player.z); if (d < maxD || g === player.target) near.push({g:g,d:d}); }
    near.sort(function(a,b){if(a.g===player.target)return -1;if(b.g===player.target)return 1;if(!!a.g.isHut!==!!b.g.isHut)return a.g.isHut?-1:1;return a.d-b.d;});
    for (var j = 0; j < enemyHpEls.length; j++) { var el = enemyHpEls[j], row = near[j]; if (!row) { el.style.display = 'none'; continue; } el.style.display = 'block'; el.classList.toggle('sel',row.g===player.target); el.classList.toggle('hut',!!row.g.isHut); el.fill.style.width = Math.max(0,Math.min(100,row.g.hp/row.g.maxHp*100)).toFixed(1)+'%'; el.title=row.g.name; placeTag(el,row.g.x,row.g.y+(row.g.isHut?3.7:2.15)*row.g.baseScale,row.g.z,maxD+1); }
  }
  function updateHud(dt) {
    hpFill.style.height = (S.hp / S.maxHp * 100).toFixed(1) + '%'; mpFill.style.height = (S.mp / S.maxMp * 100).toFixed(1) + '%';
    hpTxt.textContent = Math.ceil(S.hp) + ' / ' + S.maxHp; mpTxt.textContent = Math.floor(S.mp) + ' / ' + S.maxMp;
    xpFill.style.width = (S.xp / xpNeed() * 100).toFixed(1) + '%'; lvlTxt.textContent = className() + ' · ур. ' + S.level + ' · ' + S.xp + ' / ' + xpNeed();
    updateSkillBar();
    var t = player.target || input.hover;
    if (!t || t.dead) { var nearest = 9; t = null; for (var hi = 0; hi < goblins.length; hi++) { var foe = goblins[hi]; if (foe.dead) continue; var dist = Math.hypot(foe.x - player.x, foe.z - player.z); if (dist < nearest) { nearest = dist; t = foe; } } }
    if (t && !t.dead) { tbar.hidden = false; tname.textContent = t.name; tfill.style.width = Math.max(0, t.hp / t.maxHp * 100).toFixed(1) + '%'; } else tbar.hidden = true;
    updateEnemyHp();
    if (hurtT > 0) { hurtT -= dt; if (hurtT <= 0) hurtEl.style.opacity = 0; }
    var routeTarget = P.largeRegion ? nextGoal() : null;
    if (routeTarget && routeTarget.story && !routeTarget.storyShown && Math.hypot(player.x - routeTarget.x, player.z - routeTarget.z) < 20) { routeTarget.storyShown = true; toast('<b>' + routeTarget.name + '</b><br>' + routeTarget.story, '#ead4b5'); }
    camps.forEach(function (c) {
      var alive = 0; c.goblins.forEach(function (g) { if (!g.dead) alive++; });
      var isRouteTarget = c === routeTarget && !c.cleared;
      var txt = c.cleared ? '✓ ' + (c.idx + 1) + ' ' + c.name : (isRouteTarget ? '➤ ЦЕЛЬ · ' : '№') + (c.idx + 1) + ' ' + c.name + ' · ур. ' + c.lvl + '<b>' + alive + '</b>';
      if (c.lastTxt !== txt) { c.lastTxt = txt; c.tag.innerHTML = txt; c.tag.classList.toggle('done', c.cleared); }
      c.tag.classList.toggle('route', isRouteTarget);
      placeTag(c.tag, c.x, c.y + (isRouteTarget ? 4.1 : 3.4), c.z, isRouteTarget ? 100 : 40);
    });
    villageNpcs.forEach(function (npc) {
      if ((LV.depth === 1 || LV.castle) && Math.hypot(player.x - npc.x, player.z - npc.z) < 42) { var npcLabel=npc.name+' · поговорить'; if(npc.tag.textContent!==npcLabel) npc.tag.textContent=npcLabel; placeTag(npc.tag,npc.x,npc.y+2.2,npc.z,45); }
      else npc.tag.style.visibility = 'hidden';
    });
    if (altarTag && altar) {
      var ashow = !altar.used && Math.hypot(player.x - altar.x, player.z - altar.z) < 40;
      if (ashow) { altarTag.textContent = 'Алтарь: призвать босса'; altarTag.style.color = '#ff9a6a'; placeTag(altarTag, altar.x, altar.y + 4.2, altar.z, 60); } else altarTag.style.visibility = 'hidden';
    }
    regionFinds.forEach(function(f){if(!S.grayFinds[f.index]&&f.g.visible)placeTag(f.tag,f.x,f.y+1.6,f.z,48);else if(f.tag)f.tag.style.visibility="hidden";}); if (frontierCrystal && frontierCrystal.tag && frontierCrystal.revealed && !frontierCrystal.collected) placeTag(frontierCrystal.tag,frontierCrystal.x,frontierCrystal.y+3.4,frontierCrystal.z,65);
    else if(frontierCrystal && frontierCrystal.tag) frontierCrystal.tag.style.visibility='hidden';
    if (outpost && outpost.tag && outpost.revealed && !outpost.claimed) placeTag(outpost.tag,outpost.x,outpost.y+5.1,outpost.z,65);
    else if(outpost && outpost.tag && !outpost.claimed) outpost.tag.style.visibility='hidden';
    if (obeliskTag) obUpdateTag();
    if (portalTag && portal) {
      var show = portal.active || Math.hypot(player.x - portal.x, player.z - portal.z) < 26;
      if (show) { portalTag.textContent = portal.active ? 'Святилище · следующий этаж · глубины' : 'Святилище переходов · глубины'; placeTag(portalTag, portal.x, portal.y + 5.2, portal.z, 400); } else portalTag.style.visibility = 'hidden';
    }
  }


// ===== hero =====
// Модель, анимации, оружие и привязка к кистям.
  /* ================= ГЕРОЙ ================= */
  var player = { x: 0, z: 0, y: 0, dest: null, target: null, atkCd: 0, swing: 0, face: 2.4, moving: false, pending: null };
  var knightModel = null, knightMixer = null, knightClips = {}, knightCurrent = '', knightLock = 0, knightSwingLast = 0;
  var knightBow = null, knightBowHand = null, knightSword = null, knightDagger = null, knightOffDagger = null, knightOffSword = null, knightOffShield = null, knightOffBook = null, knightOffScepter = null, knightStaff = null, knightScepter = null;
  var pg = new THREE.Group(), pm = new THREE.Group(); pg.add(pm);
  var wayfarerRequested = false;
  function wantsWayfarer(path) {
    return !path && S.gen !== 'f' && (S.cls === 'wanderer' || (!S.cls && saveReady));
  }
  function usingWayfarer() { return !!knightModel && knightModel.parent === pm; }
  function knightPlay(name, oneShot) {
    if (!knightMixer || !knightClips[name] || (!oneShot && knightCurrent === name)) return;
    if (knightCurrent && knightClips[knightCurrent]._action) knightClips[knightCurrent]._action.fadeOut(0.12);
    var action = knightMixer.clipAction(knightClips[name]);
    knightClips[name]._action = action; knightCurrent = name; action.reset().fadeIn(oneShot ? 0.055 : 0.12).play();
    if (oneShot) {
      var actionWindow = name === 'cast_a_spell' ? 0.68 : name === 'km_attack_thrust' ? 0.52 : Math.max(0.25, player.swingMax || player.swing || 0.28);
      action.timeScale = knightClips[name].duration / actionWindow;
      action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true; knightLock = actionWindow;
    } else { action.timeScale = name.indexOf('km_walk_') === 0 ? 1.2 : 1; action.setLoop(THREE.LoopRepeat, Infinity); action.clampWhenFinished = false; }
  }
  function loadKnightModel() {
    if (!THREE.GLTFLoader || wayfarerRequested) return;
    wayfarerRequested = true;
    // GLB загружается один раз. Сохраняйте имена костей и клипов при замене героя.
    new THREE.GLTFLoader().load('./assets/hero.glb', function (gltf) {


      var box = new THREE.Box3().setFromObject(gltf.scene), size = box.getSize(new THREE.Vector3());
      var frame = new THREE.Group(); frame.add(gltf.scene);
      gltf.scene.position.set(0, -box.min.y, 0);
      frame.scale.setScalar(1.9 / Math.max(0.01, size.y));
      knightModel = frame; knightMixer = new THREE.AnimationMixer(frame);
      var leftHand = null, rightHand = null;
      gltf.scene.traverse(function (o) { if (o.name === 'hand_l') leftHand = o; if (o.name === 'hand_r') rightHand = o; if (o.name === 'Longsword_Equipped') knightSword = o; });
      if (leftHand) {
        knightBowHand = leftHand;
        knightBow = new THREE.Group(); knightBow.name = 'TestLongbow';
        // A lightweight wooden recurve bow held in the left hand.
        var wood = new THREE.MeshStandardMaterial({ color: 0x704522, roughness: 0.78 });
        var grip = new THREE.MeshStandardMaterial({ color: 0x33231b, roughness: 0.88 });
        var stringMat = new THREE.LineBasicMaterial({ color: 0xd8c8a4 });
        var pts = [new THREE.Vector3(0, -0.5, 0), new THREE.Vector3(0.13, -0.39, 0), new THREE.Vector3(0.23, -0.2, 0), new THREE.Vector3(0.27, 0, 0), new THREE.Vector3(0.23, 0.2, 0), new THREE.Vector3(0.13, 0.39, 0), new THREE.Vector3(0, 0.5, 0)];
        var curve = new THREE.CatmullRomCurve3(pts), bowMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.035, 5, false), wood); knightBow.add(bowMesh);
        var handle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.22, 6), grip); handle.rotation.z = Math.PI / 2; knightBow.add(handle);
        var stringGeo = new THREE.BufferGeometry().setFromPoints([pts[0], pts[6]]); knightBow.add(new THREE.Line(stringGeo, stringMat));
        knightBow.position.set(0.0, 0.01, -0.25); knightBow.rotation.set(0, -Math.PI/2, -0.1); leftHand.add(knightBow);
      }
      if (rightHand) {
        var weaponGrip = new THREE.Group(); weaponGrip.name = 'KnightAltWeaponGrip'; rightHand.add(weaponGrip);
        var bladeMat = new THREE.MeshStandardMaterial({ color: 0xb9c2ca, metalness: 0.72, roughness: 0.3 });
        var goldMat3d = new THREE.MeshStandardMaterial({ color: 0xa97739, metalness: 0.5, roughness: 0.4 });
        var darkMat3d = new THREE.MeshStandardMaterial({ color: 0x39271d, roughness: 0.8 });
        knightDagger = new THREE.Group();
        var dBlade = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.39, 0.018), bladeMat); dBlade.position.y = 0.24; knightDagger.add(dBlade);
        var dTip = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.13, 4), bladeMat); dTip.rotation.z = Math.PI; dTip.position.y = 0.5; knightDagger.add(dTip);
        var dGuard = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.035, 0.045), goldMat3d); dGuard.position.y = 0.035; knightDagger.add(dGuard);
        var dHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.18, 6), darkMat3d); dHandle.position.y = -0.075; knightDagger.add(dHandle);
        var dPommel = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), goldMat3d); dPommel.position.y = -0.18; knightDagger.add(dPommel);
        knightDagger.position.set(0, 0, 0.01); knightDagger.rotation.x = 0.12; weaponGrip.add(knightDagger);
        if (leftHand) { knightOffDagger = knightDagger.clone(true); knightOffDagger.name = 'KnightOffhandDagger'; knightOffDagger.scale.setScalar(0.92); knightOffDagger.rotation.z = Math.PI - 0.08; leftHand.add(knightOffDagger); }
        knightStaff = new THREE.Group();
        var staffCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, -0.72, 0), new THREE.Vector3(-0.02, -0.2, 0), new THREE.Vector3(0.04, 0.34, 0), new THREE.Vector3(0.08, 0.78, 0)]);
        knightStaff.add(new THREE.Mesh(new THREE.TubeGeometry(staffCurve, 14, 0.04, 6, false), darkMat3d));
        var staffGold = new THREE.MeshStandardMaterial({ color: 0xb18a52, metalness: 0.72, roughness: 0.28 });
        function staffBand(y, radius) { var band = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.018, 5, 12), staffGold); band.position.set(y > 0.5 ? 0.07 : y > 0 ? 0.02 : -0.01, y, 0); band.rotation.x = Math.PI / 2; knightStaff.add(band); }
        staffBand(-0.56, 0.05); staffBand(0.2, 0.054); staffBand(0.69, 0.072);
        var staffOrb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 1), new THREE.MeshStandardMaterial({ color: 0x80caff, emissive: 0x2868bf, emissiveIntensity: 0.85, roughness: 0.24, metalness: 0.12 })); staffOrb.position.set(0.08, 0.87, 0); knightStaff.add(staffOrb);
        var orbRing = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.025, 5, 14), staffGold); orbRing.position.copy(staffOrb.position); orbRing.rotation.x = Math.PI / 2; knightStaff.add(orbRing);
        var prongCurveA = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.12, 0.66, 0), new THREE.Vector3(-0.24, 0.79, 0), new THREE.Vector3(-0.18, 1.0, 0), new THREE.Vector3(-0.04, 1.01, 0)]);
        var prongCurveB = new THREE.CatmullRomCurve3([new THREE.Vector3(0.28, 0.66, 0), new THREE.Vector3(0.4, 0.79, 0), new THREE.Vector3(0.34, 1.0, 0), new THREE.Vector3(0.2, 1.01, 0)]);
        knightStaff.add(new THREE.Mesh(new THREE.TubeGeometry(prongCurveA, 10, 0.022, 5, false), staffGold), new THREE.Mesh(new THREE.TubeGeometry(prongCurveB, 10, 0.022, 5, false), staffGold));
        knightStaff.position.set(-0.02, 0.01, 0.02); knightStaff.rotation.z = 0.19; weaponGrip.add(knightStaff);
        knightScepter = new THREE.Group();
        var scepterRod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.8, 6), goldMat3d); scepterRod.position.y = 0.12; knightScepter.add(scepterRod);
        var scepterGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), new THREE.MeshStandardMaterial({ color: 0xd17cff, emissive: 0x762ab0, emissiveIntensity: 0.75, roughness: 0.3 })); scepterGem.position.y = 0.62; knightScepter.add(scepterGem);
        knightScepter.position.set(0, 0.01, 0.02); knightScepter.rotation.z = 0.19; weaponGrip.add(knightScepter);
      }
      if (leftHand) {
        var offIron = new THREE.MeshStandardMaterial({ color: 0x8c969f, metalness: 0.68, roughness: 0.36 });
        var offGold = new THREE.MeshStandardMaterial({ color: 0xb18a52, metalness: 0.7, roughness: 0.3 });
        var offDark = new THREE.MeshStandardMaterial({ color: 0x39271d, roughness: 0.82 });
        knightOffSword = new THREE.Group();
        var osBlade = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.72, 0.024), offIron); osBlade.position.y = 0.36; knightOffSword.add(osBlade);
        var osTip = new THREE.Mesh(new THREE.ConeGeometry(0.033, 0.16, 4), offIron); osTip.rotation.z = Math.PI; osTip.position.y = 0.78; knightOffSword.add(osTip);
        var osGuard = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.045, 0.06), offGold); osGuard.position.y = 0.02; knightOffSword.add(osGuard);
        var osGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.2, 6), offDark); osGrip.position.y = -0.1; knightOffSword.add(osGrip);
        knightOffSword.position.set(0.02, 0, 0.035); knightOffSword.rotation.z = Math.PI - 0.08; leftHand.add(knightOffSword);
        knightOffShield = new THREE.Group();
        var shieldShape = new THREE.Shape(); shieldShape.moveTo(-0.3, 0.34); shieldShape.quadraticCurveTo(0, 0.43, 0.3, 0.34); shieldShape.lineTo(0.33, 0.02); shieldShape.quadraticCurveTo(0.28, -0.3, 0, -0.53); shieldShape.quadraticCurveTo(-0.28, -0.3, -0.33, 0.02); shieldShape.closePath();
        var shieldOuter = new THREE.Mesh(new THREE.ExtrudeGeometry(shieldShape, { depth: 0.055, bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: 0.028, bevelThickness: 0.02 }), offGold); knightOffShield.add(shieldOuter);
        var shieldInnerShape = new THREE.Shape(); shieldInnerShape.moveTo(-0.245, 0.29); shieldInnerShape.quadraticCurveTo(0, 0.36, 0.245, 0.29); shieldInnerShape.lineTo(0.27, 0.02); shieldInnerShape.quadraticCurveTo(0.22, -0.25, 0, -0.44); shieldInnerShape.quadraticCurveTo(-0.22, -0.25, -0.27, 0.02); shieldInnerShape.closePath();
        var shieldFace = new THREE.Mesh(new THREE.ExtrudeGeometry(shieldInnerShape, { depth: 0.04, bevelEnabled: true, bevelSegments: 1, steps: 1, bevelSize: 0.015, bevelThickness: 0.012 }), offIron); shieldFace.position.z = 0.08; knightOffShield.add(shieldFace);
        var shieldBoss = new THREE.Mesh(new THREE.SphereGeometry(0.105, 8, 6), offGold); shieldBoss.position.set(0, 0.02, 0.145); shieldBoss.scale.set(1, 1, 0.42); knightOffShield.add(shieldBoss);
        var shieldMark = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.34, 0.018), offGold); shieldMark.position.set(0, 0.02, 0.14); knightOffShield.add(shieldMark);
        knightOffShield.position.set(0, -0.04, 0.03); knightOffShield.rotation.z = -0.12; leftHand.add(knightOffShield);
        knightOffBook = new THREE.Group();
        var bookCover = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 0.09), new THREE.MeshStandardMaterial({ color: 0x573324, roughness: 0.85 })); knightOffBook.add(bookCover);
        var bookPages = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.41, 0.07), new THREE.MeshStandardMaterial({ color: 0xd4c19b, roughness: 0.9 })); bookPages.position.z = 0.045; knightOffBook.add(bookPages);
        var bookSpine = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.5, 0.1), offGold); bookSpine.position.x = -0.18; knightOffBook.add(bookSpine);
        var bookSigil = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), new THREE.MeshStandardMaterial({ color: 0xc995ff, emissive: 0x5b2688, emissiveIntensity: 0.35, roughness: 0.4 })); bookSigil.position.set(0.02, 0.02, 0.07); knightOffBook.add(bookSigil);
        knightOffBook.position.set(0.02, 0, 0.06); knightOffBook.rotation.set(0.1, 0.05, 0.2); leftHand.add(knightOffBook);
        knightOffScepter = knightScepter ? knightScepter.clone(true) : new THREE.Group(); knightOffScepter.position.set(0.02, 0, 0.035); knightOffScepter.rotation.z = Math.PI - 0.12; knightOffScepter.scale.setScalar(0.92); leftHand.add(knightOffScepter);
      }
      knightModel.traverse(function (o) { if (o.isMesh && o.material) { var mats = Array.isArray(o.material) ? o.material : [o.material]; mats.forEach(function (m) { if (m.map) {
            if (renderer.outputEncoding === THREE.LinearEncoding) m.map.encoding = THREE.LinearEncoding;
            m.emissiveMap = m.map;
            m.emissive.set(0xffffff); m.emissiveIntensity = 0.22;
            m.needsUpdate = true;
          } }); } });
      gltf.animations.forEach(function (clip) { knightClips[clip.name] = clip; });
      if (wantsWayfarer(S.path) && !S.evo) buildHero(S.path, S.look, S.tier);
    }, undefined, function (err) { console.error('Wayfarer GLB', err); });
  }
  function syncWayfarerGear() {
    var casting = knightCurrent === 'cast_a_spell';
    if (knightBow) knightBow.visible = S.wt === 3;
    if (knightSword) knightSword.visible = !casting && (S.wt === 0 || S.wt === 1);
    if (knightDagger) knightDagger.visible = !casting && S.wt === 2;
    if (knightOffDagger) knightOffDagger.visible = !!(S.dualOn && S.eq.off && S.eq.off.ot === 2);
    if (knightOffSword) knightOffSword.visible = !!(S.dualOn && S.eq.off && S.eq.off.ot === 1);
    if (knightOffShield) knightOffShield.visible = !!(S.eq.off && S.eq.off.ot === 0 && offOk(S.eq.weapon, S.eq.off));
    if (knightOffBook) knightOffBook.visible = !!(S.eq.off && S.eq.off.ot === 3 && offOk(S.eq.weapon, S.eq.off));
    if (knightOffScepter) knightOffScepter.visible = !!(S.dualOn && S.eq.off && S.eq.off.ot === 4);
    if (knightStaff) knightStaff.visible = S.wt === 4;
    if (knightScepter) knightScepter.visible = S.wt === 5;
    syncKnightSharpGlow();
  }
  function setKnightSharpMaterials(root, p) {
    if (!root) return;
    root.traverse(function(o) {
      if (!o.isMesh || !o.material) return;
      var mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach(function(m) {
        if (!m.emissive) return;
        if (!m.userData) m.userData = {};
        if (!m.userData.sharpBase) m.userData.sharpBase = { c: m.emissive.getHex(), i: m.emissiveIntensity || 0 };
        if (p) { m.emissive.setHex(sharpenColor(p)); m.emissiveIntensity = 0.4 + p * 0.1; }
        else { m.emissive.setHex(m.userData.sharpBase.c); m.emissiveIntensity = m.userData.sharpBase.i; }
        m.needsUpdate = true;
      });
    });
  }
  function syncKnightSharpGlow() {
    if (!usingWayfarer()) return;
    var w = S.eq.weapon, p = w ? Math.min(MAX_SHARPEN, w.plus || 0) : 0, owner = S.wt === 2 ? knightDagger : S.wt === 3 ? knightBow : S.wt === 4 ? knightStaff : S.wt === 5 ? knightScepter : knightSword;
    if (knightSharpOwner && knightSharpOwner !== owner) setKnightSharpMaterials(knightSharpOwner, 0);
    if (!owner || !p || !owner.visible) {
      if (owner) setKnightSharpMaterials(owner, 0);
      if (knightSharpGlow && knightSharpGlow.parent) knightSharpGlow.parent.remove(knightSharpGlow);
      if (knightSharpLight && knightSharpLight.parent) knightSharpLight.parent.remove(knightSharpLight);
      knightSharpGlow = null; knightSharpLight = null; knightSharpOwner = null; return;
    }
    setKnightSharpMaterials(owner, p);
    if (knightSharpOwner !== owner) {
      if (knightSharpGlow && knightSharpGlow.parent) knightSharpGlow.parent.remove(knightSharpGlow);
      if (knightSharpLight && knightSharpLight.parent) knightSharpLight.parent.remove(knightSharpLight);
      knightSharpGlow = weaponAura(owner, sharpenColor(p), 1.15 + p * 0.12, 0, 0.15, 0);
      knightSharpLight = new THREE.PointLight(sharpenColor(p), 0.8 + p * 0.2, 2.8 + p * 0.25, 2);
      knightSharpLight.position.set(0, 0.15, 0); owner.add(knightSharpLight);
      knightSharpOwner = owner;
    }
    knightSharpGlow.userData.sharp = p;
  }
  var pBody = null, heroLegs = null, armPivot = null, heroOrbs = [], heroTip = null;
  var auraMat = new THREE.MeshBasicMaterial({ color: 0xffc27a, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  var aura = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.74, 40), auraMat); aura.rotation.x = -Math.PI / 2; aura.position.y = 0.06; pg.add(aura);
  playerLight = new THREE.PointLight(0xffa860, 0.7, 10, 2); playerLight.position.set(0, 1.8, 0); pg.add(playerLight);
  scene.add(pg);

  function HM(c, o) {
    o = o || {};
    return new THREE.MeshStandardMaterial({ color: c, roughness: o.r !== undefined ? o.r : 0.78, metalness: o.m || 0, flatShading: false, emissive: o.e || 0x000000, emissiveIntensity: o.ei || 0 });
  }
  function hadd(g, geo, mat, x, y, z) { var m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; }
  function heroCape(g, mat) {
    mat.side = THREE.DoubleSide;
    for (var k = -1; k <= 1; k++) {
      var top = k * 0.16, bot = k * 0.24;
      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute([
        top - 0.13, 1.42, -0.27, top + 0.13, 1.42, -0.27,
        bot - 0.19, 0.43 + (k === 0 ? 0 : 0.09), -0.51,
        bot + 0.19, 0.43 + (k === 0 ? 0 : 0.09), -0.51
      ], 3));
      geo.setIndex([0, 2, 1, 1, 2, 3]); geo.computeVertexNormals();
      hadd(g, geo, mat, 0, 0, 0);
    }
  }
  function heroGlow(g, color, size, x, y, z) {
    var s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    s.scale.set(size, size, 1); s.position.set(x, y, z); g.add(s); return s;
  }
  // Цвет заточки: холодный свет в начале, фиолетовая энергия в середине,
  // золотое и бело-золотое свечение на высших уровнях.
  function sharpenColor(p) { return p >= 10 ? 0xfff4c4 : p >= 8 ? 0xffd45c : p >= 5 ? 0xb06aff : 0x6ec6ff; }
  function sharpenGlowSize(p) { return 0.34 + Math.min(MAX_SHARPEN, p) * 0.055; }
  function weaponAura(g, color, size, x, y, z) {
    var s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: color, transparent: true, opacity: 0.9, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false }));
    s.scale.set(size, size, 1); s.position.set(x, y, z); g.add(s); return s;
  }
  var wvG = null, ovG = null, gvG = null, gearSig = '', lhG = null, lhGrip = null, lhSh = null, lhArm = null, lhHand = null;
  var sharpGlow = null, sharpLight = null, knightSharpGlow = null, knightSharpLight = null, knightSharpOwner = null;
  function gearDispose(g) { if (!g) return; g.parent && g.parent.remove(g); g.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.dispose) o.material.dispose(); }); }
  function heroGearBuild() {
    if (usingWayfarer()) { syncWayfarerGear(); return; }
    if (!armPivot || typeof WT === 'undefined') return;
    var w = S.eq.weapon, o = S.eq.off, ow = o && offOk(w, o) ? o : null, wt = w ? (w.wt || 0) : 0;
    var sh = S.eq.shoulders, gl = S.eq.gloves, pn = S.eq.pants, am = S.eq.amulet;
    var sig = (w ? wt + ':' + w.tier + ':' + (w.plus || 0) : '-') + '|' + (ow ? (ow.ot || 0) + ':' + ow.tier + ':' + (ow.plus || 0) : '-') + '|' + (S.path || '') + S.tier + S.look + '|' + [sh, gl, pn, am].map(function (q) { return q ? q.tier : '-'; }).join('');
    if (sig === gearSig && wvG) return; gearSig = sig;
    gearDispose(wvG); gearDispose(ovG); gearDispose(gvG); gearDispose(lhG); wvG = ovG = gvG = lhG = lhGrip = lhArm = lhHand = null;
    armPivot.children.forEach(function (c) { if (c.userData.base) c.visible = false; }); pm.children.forEach(function (c) { if (c.userData.base) c.visible = false; });
    var tc = w ? RCOLN[w.tier] : 0xdfe3ec, sharpLv = w ? Math.min(MAX_SHARPEN, w.plus || 0) : 0, sharpCol = sharpLv ? sharpenColor(sharpLv) : 0, mt = HM(w && w.tier >= 3 ? tc : 0xdfe3ec, { r: 0.3, m: 0.8, e: sharpLv ? sharpCol : (w && w.tier >= 3 ? tc : 0), ei: sharpLv ? 0.45 + sharpLv * 0.08 : (w && w.tier >= 3 ? 0.35 : 0) }), dk = HM(0x4a3524, { r: 0.8 }), gd = HM(0xd9b04a, { r: 0.4, m: 0.7 });
    var hy = S.path === 'mage' ? 0.0 : S.path === 'warrior' ? -0.42 : -0.55, hz = S.path === 'mage' ? 0.22 : 0.06;
    wvG = new THREE.Group(); wvG.position.set(0, hy, hz); armPivot.add(wvG);
    function wb(geo, mat, x, y, z) { var m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; wvG.add(m); return m; }
    if (wt === 0 || wt === 1 || wt === 2) {
      var L = wt === 1 ? 1.5 : wt === 2 ? 0.45 : 0.95, Wd = wt === 1 ? 0.17 : wt === 2 ? 0.06 : 0.1;
      wb(new THREE.BoxGeometry(Wd, 0.026, L), mt, 0, 0, 0.15 + L / 2); var tip = wb(new THREE.ConeGeometry(Wd * 0.55, 0.14, 4), mt, 0, 0, 0.15 + L + 0.05); tip.rotation.x = Math.PI / 2; tip.scale.set(1, 1, 0.3);
      wb(new THREE.BoxGeometry(0.3 + (wt === 1 ? 0.1 : 0), 0.05, 0.05), gd, 0, 0, 0.14); wb(new THREE.CylinderGeometry(0.03, 0.03, 0.26, 6), dk, 0, 0, 0).rotation.x = Math.PI / 2;
    } else if (wt === 3) {
      wvG.rotation.set(0, 0, 0);
      for (var k = 0; k < 8; k++) { var a = -1.0 + k * 0.2857, bx = wb(new THREE.BoxGeometry(0.045, 0.2, 0.045), dk, 0, Math.sin(a) * 0.62, 0.3 + (1 - Math.cos(a)) * -0.28 + 0.28); bx.rotation.x = -a * 0.9; }
      wb(new THREE.BoxGeometry(0.012, 1.18, 0.012), HM(0xf0e8d0), 0, 0, 0.14);
      wb(new THREE.CylinderGeometry(0.035, 0.035, 0.16, 6), mt, 0, 0, 0.3).rotation.x = Math.PI / 2;
    } else if (wt === 4) {
      wb(new THREE.CylinderGeometry(0.04, 0.05, 1.8, 6), dk, 0, 0.45, 0.1); var orb = wb(new THREE.IcosahedronGeometry(0.15, 1), HM(tc, { e: tc, ei: 1, r: 0.3 }), 0, 1.4, 0.1); heroGlow(orb, tc, 1.0, 0, 0, 0);
    } else if (wt === 5) {
      wb(new THREE.CylinderGeometry(0.035, 0.04, 0.9, 6), gd, 0, 0.35, 0.1); var gm = wb(new THREE.OctahedronGeometry(0.14, 0), HM(tc, { e: tc, ei: 0.9, r: 0.3 }), 0, 0.88, 0.1); gm.scale.y = 1.4; wb(new THREE.TorusGeometry(0.1, 0.02, 5, 10), gd, 0, 0.66, 0.1).rotation.x = Math.PI / 2;
    } else {
      var glMat = HM(wt === 6 ? 0xe8e0d0 : wt === 7 ? 0xc07a3a : 0x3a9a5a, { r: 0.7 }), ge = HM(tc, { e: tc, ei: 0.5, r: 0.5 });
      wb(new THREE.IcosahedronGeometry(0.13, 0), glMat, 0, -0.05, 0.1); wb(new THREE.TorusGeometry(0.1, 0.025, 5, 8), ge, 0, 0.05, 0.1).rotation.x = Math.PI / 2;
    }
    if (w && w.plus > 0) {
      var sharp = Math.min(MAX_SHARPEN, w.plus), sy = wt === 4 ? 1.4 : wt === 5 ? 0.9 : 0.12, sz = wt <= 3 ? 0.68 : 0.1;
      sharpGlow = weaponAura(wvG, sharpenColor(sharp), 0.85 + sharp * 0.10, 0, sy, sz);
      sharpLight = new THREE.PointLight(sharpenColor(sharp), 0.65 + sharp * 0.18, 2.2 + sharp * 0.25, 2); sharpLight.position.set(0, sy, sz); wvG.add(sharpLight);
      sharpGlow.userData.sharp = sharp;
    }
    var pth = S.path || '', ax = pth === 'warrior' ? 0.5 : pth === 'mage' ? 0.42 : 0.34, ay = pth === 'warrior' ? 1.36 : pth === 'mage' ? 1.34 : 1.4;
    gvG = new THREE.Group(); pm.add(gvG);
    if (wt === 1 || wt === 4) {
      var gy = wt === 4 ? 0.3 : 0, gz = wt === 4 ? 0.1 : -0.24;
      if (wt === 1) { var hl = wb(new THREE.CylinderGeometry(0.03, 0.03, 0.34, 6), dk, 0, 0, -0.14); hl.rotation.x = Math.PI / 2; wb(new THREE.SphereGeometry(0.045, 6, 5), gd, 0, 0, -0.33); }
      lhGrip = new THREE.Object3D(); lhGrip.position.set(0, gy, gz); wvG.add(lhGrip);
      lhG = new THREE.Group(); pm.add(lhG);
      var skm = HM(0xe0b48a), slm = HM(S.path === 'warrior' ? 0x9aa3b5 : S.path === 'mage' ? 0x4a3a8a : 0x5a3820, { r: 0.6, m: S.path === 'warrior' ? 0.5 : 0 });
      lhArm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.055, 1, 6), slm); lhArm.castShadow = true; lhG.add(lhArm);
      lhHand = new THREE.Mesh(new THREE.SphereGeometry(0.075, 7, 6), skm); lhHand.castShadow = true; lhG.add(lhHand);
      lhSh = { x: -(pth === 'warrior' ? 0.5 : pth === 'mage' ? 0.42 : 0.34), y: (pth === 'warrior' ? 1.3 : pth === 'mage' ? 1.28 : 1.34) };
    }
    function tmat(q, base) { var c = RCOLN[q.tier]; return HM(q.tier >= 3 ? c : base, { r: 0.4, m: 0.6, e: q.tier >= 3 ? c : 0, ei: q.tier >= 3 ? 0.35 : 0 }); }
    function gb(geo, mat, x, y, z) { var m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; gvG.add(m); return m; }
    if (sh) { var shm = tmat(sh, 0x9aa3b5); for (var sd = -1; sd <= 1; sd += 2) { var pl = gb(new THREE.SphereGeometry(0.19, 8, 6, 0, 6.283, 0, 1.7), shm, sd * ax, ay, 0); pl.scale.set(1.05, 0.8, 1.15); pl.rotation.z = -sd * 0.35; if (sh.tier >= 4) { var spk = gb(new THREE.ConeGeometry(0.06, 0.3, 5), shm, sd * (ax + 0.1), ay + 0.18, 0); spk.rotation.z = -sd * 0.6; } } }
    if (am) { var amc = RCOLN[am.tier], amm = HM(amc, { e: amc, ei: 1, r: 0.3 }); gb(new THREE.OctahedronGeometry(0.075, 0), amm, 0, pth === 'warrior' ? 1.22 : 1.3, pth === 'warrior' ? 0.42 : pth === 'mage' ? 0.32 : 0.27).scale.y = 1.4; var ch = gb(new THREE.TorusGeometry(0.2, 0.012, 4, 14), HM(0xd9b04a, { m: 0.8, r: 0.3 }), 0, pth === 'warrior' ? 1.4 : 1.46, 0.04); ch.rotation.x = Math.PI / 2; ch.scale.y = 1.2; }
    if (pn) { var pm2 = tmat(pn, 0x4a3a2c); var bd = gb(new THREE.CylinderGeometry(0.3, 0.38, 0.2, 8), pm2, 0, pth === 'mage' ? 0.55 : 0.64, 0); if (pth !== 'mage') { gb(new THREE.BoxGeometry(0.16, 0.26, 0.04), pm2, 0, 0.46, 0.3); gb(new THREE.BoxGeometry(0.16, 0.26, 0.04), pm2, 0, 0.46, -0.3); } }
    if (gl) { var glm = tmat(gl, 0x8a6a40); var gg = wb(new THREE.CylinderGeometry(0.085, 0.07, 0.17, 7), glm, 0, 0, 0.04); gg.rotation.x = Math.PI / 2; wb(new THREE.IcosahedronGeometry(0.1, 0), glm, 0, 0, 0.16); }
    if (ow || (wt >= 6) || gl) {
      ovG = new THREE.Group(); ovG.position.set(-0.52, 1.0, 0.15); pm.add(ovG);
      function ob(geo, mat, x, y, z) { var m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; ovG.add(m); return m; }
      if (gl && !ow && wt < 6) { var glm2 = tmat(gl, 0x8a6a40); ob(new THREE.CylinderGeometry(0.085, 0.07, 0.17, 7), glm2, 0.02, -0.12, 0.1).rotation.x = Math.PI / 2; ob(new THREE.IcosahedronGeometry(0.1, 0), glm2, 0.02, -0.12, 0.2); }
      if (!ow && wt >= 6) { var gl2 = HM(wt === 6 ? 0xe8e0d0 : wt === 7 ? 0xc07a3a : 0x3a9a5a, { r: 0.7 }); ob(new THREE.IcosahedronGeometry(0.13, 0), gl2, 0.02, -0.05, 0.12); ob(new THREE.TorusGeometry(0.1, 0.025, 5, 8), HM(tc, { e: tc, ei: 0.5 }), 0.02, 0.05, 0.12).rotation.x = Math.PI / 2; }
      else if (ow) {
        var oc = RCOLN[ow.tier], k2 = otOf(ow).kind, om = HM(ow.tier >= 3 ? oc : 0xb8c0d0, { r: 0.35, m: 0.6, e: ow.tier >= 3 ? oc : 0, ei: ow.tier >= 3 ? 0.3 : 0 });
        if (k2 === 'shield') { var sh2 = ob(new THREE.CylinderGeometry(0.34, 0.34, 0.07, 10), om, 0, 0, 0.1); sh2.rotation.x = Math.PI / 2; ob(new THREE.TorusGeometry(0.33, 0.04, 5, 12), gd, 0, 0, 0.14); ob(new THREE.OctahedronGeometry(0.1, 0), HM(oc, { e: oc, ei: 0.8 }), 0, 0, 0.19); }
        else if (k2 === 'dual' && ow.ot === 4) { ovG.userData.dual = true; ob(new THREE.CylinderGeometry(0.035, 0.04, 0.8, 6), gd, 0, -0.1, 0.55).rotation.x = Math.PI / 2; ob(new THREE.OctahedronGeometry(0.12, 0), HM(oc, { e: oc, ei: 0.9 }), 0, -0.1, 1.0); }
        else if (k2 === 'dual') { ovG.userData.dual = true; var dl = (ow.ot === 2) ? 0.45 : 0.9; ob(new THREE.BoxGeometry(ow.ot === 2 ? 0.06 : 0.1, 0.026, dl), om, 0, -0.1, 0.25 + dl / 2); ob(new THREE.BoxGeometry(0.3, 0.05, 0.05), gd, 0, -0.1, 0.24); ob(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 6), dk, 0, -0.1, 0.12).rotation.x = Math.PI / 2; }
        else { ob(new THREE.BoxGeometry(0.34, 0.44, 0.08), HM(0x5a2a6a, { r: 0.6 }), 0, 0, 0.14); ob(new THREE.BoxGeometry(0.3, 0.4, 0.09), HM(0xe8dcc0, { r: 0.8 }), 0.02, 0, 0.14); ob(new THREE.OctahedronGeometry(0.07, 0), HM(oc, { e: oc, ei: 1 }), 0, 0, 0.2); }
      }
      if (ow && !lhG) {
        var k3 = otOf(ow).kind, gp = k3 === 'dual' ? [0, -0.1, 0.12] : k3 === 'shield' ? [0, 0, 0.12] : [0, 0, 0.15];
        lhGrip = new THREE.Object3D(); lhGrip.position.set(gp[0], gp[1], gp[2]); ovG.add(lhGrip);
        lhG = new THREE.Group(); pm.add(lhG);
        var skm2 = HM(0xe0b48a), slm2 = HM(S.path === 'warrior' ? 0x9aa3b5 : S.path === 'mage' ? 0x4a3a8a : 0x5a3820, { r: 0.6, m: S.path === 'warrior' ? 0.5 : 0 });
        lhArm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.055, 1, 6), slm2); lhArm.castShadow = true; lhG.add(lhArm);
        lhHand = new THREE.Mesh(new THREE.SphereGeometry(0.075, 7, 6), skm2); lhHand.castShadow = true; lhG.add(lhHand);
        lhSh = { x: -(pth === 'warrior' ? 0.5 : pth === 'mage' ? 0.42 : 0.34), y: (pth === 'warrior' ? 1.3 : pth === 'mage' ? 1.28 : 1.34) };
      }
    }
  }
  function buildHero(path, look, tier) {
    var useModel = wantsWayfarer(path);
    if (useModel && !wayfarerRequested) {
      try { loadKnightModel(); } catch (err) { console.warn('Wayfarer GLB', err); }
    }
    if (usingWayfarer() && !useModel) {
      pm.remove(knightModel);
      knightMixer.stopAllAction();
      knightCurrent = ''; knightLock = knightSwingLast = 0;
      playerLight.distance = 10;
      playerLight.intensity = P && P.b ? lerp(P.b.kind === 'island' ? 0.7 : 1.1, P.b.kind === 'island' ? 1.6 : 1.9, mix) : 0.7;
    }
    if (useModel && knightModel) {
      while (pm.children.length) { var obsolete = pm.children[0]; pm.remove(obsolete); if (obsolete !== knightModel) obsolete.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material && o !== obsolete && o.material.dispose) o.material.dispose(); }); }
      pm.add(knightModel);
      var modelScale = 1 + 0.22 * tier; pm.scale.set(modelScale, modelScale, modelScale);
      pBody = null; heroLegs = null; armPivot = null; heroOrbs = []; heroTip = null; gearSig = ''; wvG = null; ovG = null; gvG = null;
      lhG = lhGrip = lhArm = lhHand = null;
      if (!knightCurrent) { knightPlay('idle_sword', false); knightMixer.update(0.12); }
      syncWayfarerGear();
      playerLight.position.y = 1.8 * modelScale; playerLight.color.setHex(0xffd0a0); playerLight.intensity = 0.85; playerLight.distance = 5.5;
      return;
    }
    while (pm.children.length) { var old = pm.children[0]; pm.remove(old); old.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material && o !== old && o.material.dispose) o.material.dispose(); }); }
    heroOrbs = []; heroTip = null; heroLegs = null;
    var skin = HM(0xe0b48a), L = path ? LOOKS[path][look] : null, i, s;
    if (!path) {
      var CPAL = { warrior: [0x8a3a30, 0xc2c6d0, 0x4a4040, 0x8a2433], priest: [0xd8d2c0, 0xe0b84a, 0x6a5a4a, 0xe0b84a], guardian: [0x4a5a7a, 0xb0b8c8, 0x3a3a44, 0x2a3a5a], mage: [0x4a3a8a, 0xc9a6ff, 0x2a2440, 0x5a2a8a], archer: [0x3a6a3a, 0xc9b06a, 0x4a4030, 0x2f5a3a], rogue: [0x2c2c38, 0x9a5ab0, 0x2a2428, 0x3a2a4a] }[S.cls] || [0x2f5d8a, 0xd9b46a, 0x4a3a2c, 0x8a2433], fem = S.gen === 'f';
      var tunic = HM(CPAL[0], { r: 0.8 }), tun2 = HM(CPAL[1], { r: 0.7 }), pants = HM(CPAL[2], { r: 0.9 }), leath = HM(0x5a3820, { r: 0.8 }), hairM = HM(fem ? 0x5a2a18 : 0x3a2418, { r: 0.9 }), capeM = HM(CPAL[3], { r: 0.85 }), gem = HM(0x6ad0ff, { e: 0x6ad0ff, ei: 0.9 });
      pBody = new THREE.Group(); pm.add(pBody);
      hadd(pBody, new THREE.CylinderGeometry(0.28, 0.21, 0.66, 12), tunic, 0, 1.12, 0);
      hadd(pBody, new THREE.CylinderGeometry(0.22, 0.24, 0.09, 12), leath, 0, 0.82, 0);
      hadd(pBody, new THREE.BoxGeometry(0.1, 0.1, 0.04), goldMat, 0, 0.82, 0.24);
      var skirt = hadd(pBody, new THREE.CylinderGeometry(0.25, 0.33, 0.28, 12, 1, true), tunic, 0, 0.66, 0); skirt.material.side = THREE.DoubleSide;
      hadd(pBody, new THREE.CylinderGeometry(0.3, 0.3, 0.06, 12), tun2, 0, 1.4, 0);
      for (s = -1; s <= 1; s += 2) { hadd(pBody, new THREE.IcosahedronGeometry(0.12, 0), tun2, s * 0.3, 1.38, 0); var la = hadd(pBody, new THREE.CylinderGeometry(0.065, 0.055, 0.5, 6), tunic, s * 0.36, 1.1, 0.02); la.rotation.z = s * 0.12; hadd(pBody, new THREE.IcosahedronGeometry(0.07, 0), skin, s * 0.41, 0.84, 0.03); hadd(pBody, new THREE.IcosahedronGeometry(0.04, 0), HM(0x1a1210), s * 0.075, 1.58, 0.17); }
      hadd(pBody, new THREE.CylinderGeometry(0.07, 0.08, 0.1, 6), skin, 0, 1.46, 0);
      hadd(pBody, new THREE.SphereGeometry(0.19, 16, 12), skin, 0, 1.64, 0.01);
      var hair = hadd(pBody, new THREE.SphereGeometry(0.21, 14, 10), hairM, 0, 1.69, -0.04); hair.scale.set(1.05, 0.9, 1.05);
      hadd(pBody, new THREE.ConeGeometry(0.11, 0.3, 5), hairM, 0, 1.58, -0.2).rotation.x = -2.5;
             hadd(pBody, new THREE.OctahedronGeometry(0.06, 0), gem, 0, 1.33, 0.26);
       for (s = -1; s <= 1; s += 2) {
         var shoulder = hadd(pBody, new THREE.SphereGeometry(0.2, 14, 10), tun2, s * 0.31, 1.36, 0);
         shoulder.scale.set(1.05, 0.62, 1.05);
         var strap = hadd(pBody, new THREE.BoxGeometry(0.045, 0.62, 0.035), leath, s * 0.16, 1.1, 0.23);
         strap.rotation.z = s * 0.28;
       }
       hadd(pBody, new THREE.BoxGeometry(0.13, 0.11, 0.055), goldMat, 0, 0.82, 0.27);
             heroCape(pBody, capeM);
      heroLegs = [];
      for (s = -1; s <= 1; s += 2) { var lg = new THREE.Group(); lg.position.set(s * 0.12, 0.72, 0); pm.add(lg); hadd(lg, new THREE.CylinderGeometry(0.085, 0.07, 0.5, 6), pants, 0, -0.25, 0); hadd(lg, new THREE.CylinderGeometry(0.1, 0.085, 0.24, 6), leath, 0, -0.55, 0); hadd(lg, new THREE.BoxGeometry(0.17, 0.09, 0.28), leath, 0, -0.68, 0.05); heroLegs.push(lg); }
      armPivot = new THREE.Group(); armPivot.position.set(0.38, 1.3, 0.05); pm.add(armPivot);
      hadd(armPivot, new THREE.CylinderGeometry(0.065, 0.055, 0.5, 6), tunic, 0, -0.24, 0);
      hadd(armPivot, new THREE.CylinderGeometry(0.058, 0.05, 0.08, 6), leath, 0, -0.47, 0);
      hadd(armPivot, new THREE.IcosahedronGeometry(0.075, 0), skin, 0, -0.55, 0.02);
      var gr = hadd(armPivot, new THREE.CylinderGeometry(0.03, 0.03, 0.26, 6), leath, 0, -0.55, 0.02); gr.rotation.x = Math.PI / 2;
      hadd(armPivot, new THREE.SphereGeometry(0.045, 6, 5), goldMat, 0, -0.55, -0.13);
      hadd(armPivot, new THREE.BoxGeometry(0.3, 0.05, 0.05), goldMat, 0, -0.55, 0.17);
      var bl0 = hadd(armPivot, new THREE.BoxGeometry(0.09, 0.025, 0.95), HM(0xdfe3ec, { r: 0.25, m: 0.8 }), 0, -0.55, 0.68); bl0.userData.base = 1;
      var bl0t = hadd(armPivot, new THREE.ConeGeometry(0.045, 0.14, 4), HM(0xdfe3ec, { r: 0.25, m: 0.8 }), 0, -0.55, 1.2); bl0t.rotation.x = Math.PI / 2; bl0t.userData.base = 1;
      armPivot.position.set(0.4, 1.34, 0.04);
      if (fem) {
        hadd(pBody, new THREE.BoxGeometry(0.36, 0.62, 0.12), hairM, 0, 1.4, -0.2).rotation.x = 0.1;
        hadd(pBody, new THREE.IcosahedronGeometry(0.09, 0), hairM, -0.18, 1.62, 0.12); hadd(pBody, new THREE.IcosahedronGeometry(0.09, 0), hairM, 0.18, 1.62, 0.12);
        pBody.scale.set(0.9, 1, 0.92);
      } else { pBody.scale.set(1.06, 1, 1.02); }
    } else if (path === 'warrior') {
      var steel = HM(L.main, { m: 0.6, r: 0.4 }), trim = HM(L.trim, { m: 0.7, r: 0.35 }), cloak = HM(L.cloak), glowM = HM(L.glow, { e: L.glow, ei: 0.6 });
      pBody = hadd(pm, new THREE.CylinderGeometry(0.34, 0.42, 0.95, 8), steel, 0, 0.98, 0);
      hadd(pm, new THREE.ConeGeometry(0.54, 0.62, 8), cloak, 0, 0.42, 0);
      hadd(pm, new THREE.CylinderGeometry(0.43, 0.43, 0.1, 8), trim, 0, 0.72, 0);
      hadd(pm, new THREE.IcosahedronGeometry(0.2, 0), skin, 0, 1.64, 0.02);
      var helm = hadd(pm, new THREE.IcosahedronGeometry(0.25, 0), steel, 0, 1.7, 0); helm.scale.set(1, 0.85, 1.05);
      hadd(pm, new THREE.ConeGeometry(0.07, 0.38, 4), glowM, 0, 2.0, 0);
      if (tier >= 1) for (s = -1; s <= 1; s += 2) hadd(pm, new THREE.IcosahedronGeometry(0.2, 0), trim, s * 0.46, 1.34, 0);
      if (tier >= 2) {
        var cape = hadd(pm, new THREE.BoxGeometry(0.72, 1.05, 0.05), cloak, 0, 1.0, -0.32); cape.rotation.x = 0.14;
        var shield = hadd(pm, new THREE.CylinderGeometry(0.32, 0.32, 0.07, 10), steel, -0.55, 1.0, 0.18); shield.rotation.x = Math.PI / 2; shield.userData.base = 1;
        hadd(pm, new THREE.TorusGeometry(0.32, 0.04, 5, 12), trim, -0.55, 1.0, 0.22);
        hadd(pm, new THREE.OctahedronGeometry(0.1, 0), glowM, -0.55, 1.0, 0.26);
      }
      if (tier >= 3) {
        for (s = -1; s <= 1; s += 2) { var sp = hadd(pm, new THREE.ConeGeometry(0.1, 0.5, 5), trim, s * 0.56, 1.62, 0); sp.rotation.z = -s * 0.5; }
        var halo = hadd(pm, new THREE.TorusGeometry(0.34, 0.035, 6, 20), glowM, 0, 2.3, 0); halo.rotation.x = Math.PI / 2;
        heroGlow(pm, L.glow, 1.8, 0, 1.2, 0);
      }
      armPivot = new THREE.Group(); armPivot.position.set(0.48, 1.22, 0.05); pm.add(armPivot);
      hadd(armPivot, new THREE.CylinderGeometry(0.08, 0.08, 0.5, 5), steel, 0, -0.2, 0);
      var bl = hadd(armPivot, new THREE.BoxGeometry(0.1, 1.15 + 0.1 * tier, 0.035), HM(L.trim, { r: 0.25, m: 0.8, e: L.glow, ei: tier >= 3 ? 0.5 : 0 }), 0, -0.4, 0.36); bl.rotation.x = Math.PI / 2; bl.userData.base = 1;
      hadd(armPivot, new THREE.BoxGeometry(0.26, 0.06, 0.06), trim, 0, -0.42, -0.06);
    } else {
      var robe = HM(L.main), sash = HM(L.trim, { m: 0.3, r: 0.5 }), mcloak = HM(L.cloak), mglow = HM(L.glow, { e: L.glow, ei: 1.2, r: 0.3 });
      pBody = hadd(pm, new THREE.ConeGeometry(0.6, 1.65, 9), robe, 0, 0.82, 0);
      var sh = hadd(pm, new THREE.TorusGeometry(0.37, 0.05, 6, 12), sash, 0, 0.95, 0); sh.rotation.x = Math.PI / 2;
      hadd(pm, new THREE.IcosahedronGeometry(0.2, 0), skin, 0, 1.64, 0.03);
      hadd(pm, new THREE.CylinderGeometry(0.46, 0.46, 0.05, 10), robe, 0, 1.76, 0);
      hadd(pm, new THREE.ConeGeometry(0.31, 0.8, 9), robe, 0, 2.17, 0);
      var hb = hadd(pm, new THREE.TorusGeometry(0.31, 0.04, 5, 12), sash, 0, 1.82, 0); hb.rotation.x = Math.PI / 2;
      if (tier >= 1) for (s = -1; s <= 1; s += 2) hadd(pm, new THREE.SphereGeometry(0.2, 7, 6), mcloak, s * 0.4, 1.32, 0);
      if (tier >= 2) for (i = 0; i < 3; i++) { var ob = hadd(pm, new THREE.IcosahedronGeometry(0.1, 0), mglow, 0.9, 1.4, 0); heroGlow(ob, L.glow, 0.8, 0, 0, 0); heroOrbs.push(ob); }
      if (tier >= 3) {
        var mh = hadd(pm, new THREE.TorusGeometry(0.36, 0.035, 6, 20), mglow, 0, 2.75, 0); mh.rotation.x = Math.PI / 2;
        var cape2 = hadd(pm, new THREE.BoxGeometry(0.8, 1.2, 0.05), mcloak, 0, 1.0, -0.34); cape2.rotation.x = 0.12;
        heroGlow(pm, L.glow, 2.2, 0, 1.2, 0);
      }
      armPivot = new THREE.Group(); armPivot.position.set(0.52, 1.1, 0.12); pm.add(armPivot);
      hadd(armPivot, new THREE.CylinderGeometry(0.045, 0.055, 1.9 + 0.1 * tier, 6), timberMat, 0, 0.35, 0.25).userData.base = 1;
      heroTip = hadd(armPivot, new THREE.IcosahedronGeometry(0.16 + 0.03 * tier, 1), mglow, 0, 1.4 + 0.05 * tier, 0.25);
      heroGlow(heroTip, L.glow, 1.0 + 0.25 * tier, 0, 0, 0);
    }
    gearSig = ''; wvG = null; ovG = null; gvG = null; heroGearBuild();
    var sc = 1 + 0.22 * tier;
    pm.scale.set(-sc, sc, sc); playerLight.position.y = 1.8 * sc; playerLight.color.setHex(L ? L.glow : 0xffa860);
  }

  var selRing = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.78, 36), new THREE.MeshBasicMaterial({ color: 0xff4a3a, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, fog: false }));
  selRing.rotation.x = -Math.PI / 2; selRing.visible = false; scene.add(selRing);


// ===== enemies =====
// Враги, передвижение, постройки и появление противников.
  /* ================= ГОБЛИНЫ: общие геометрии и материалы ================= */
  var goblins = [], respawnQ = [], spawned = 0;
  var GG = {
    body: new THREE.CylinderGeometry(0.26, 0.34, 0.7, 12), head: new THREE.SphereGeometry(0.27, 16, 12), ear: new THREE.ConeGeometry(0.09, 0.42, 7), eye: new THREE.SphereGeometry(0.05, 10, 8),
    nose: new THREE.ConeGeometry(0.05, 0.16, 7), leg: new THREE.CylinderGeometry(0.07, 0.06, 0.36, 9), arm: new THREE.CylinderGeometry(0.055, 0.05, 0.42, 9),
    club: new THREE.CylinderGeometry(0.05, 0.12, 0.6, 9), clubB: new THREE.CylinderGeometry(0.05, 0.12, 0.8, 9), hit: new THREE.CylinderGeometry(0.6, 0.6, 1.9, 8),
    crownT: new THREE.TorusGeometry(0.2, 0.05, 5, 8), crownS: new THREE.ConeGeometry(0.04, 0.16, 4),
    cap: new THREE.SphereGeometry(0.3, 8, 6, 0, 6.283, 0, 1.5), shroom: new THREE.SphereGeometry(0.44, 8, 6, 0, 6.283, 0, 1.5), shard: new THREE.OctahedronGeometry(0.1, 0), spike: new THREE.ConeGeometry(0.06, 0.34, 4),
    horn: new THREE.ConeGeometry(0.07, 0.42, 5), fin: new THREE.ConeGeometry(0.1, 0.5, 4), hood: new THREE.ConeGeometry(0.32, 0.55, 6), lamp: new THREE.SphereGeometry(0.06, 6, 6)
  };
  var gmCache = {};
  function gm(hex, o) {
    var k = hex + (o ? 'e' + (o.e || 0) : '');
    return gmCache[k] || (gmCache[k] = o && o.basic ? new THREE.MeshBasicMaterial({ color: hex, fog: false }) : new THREE.MeshStandardMaterial({ color: hex, roughness: 0.82, flatShading: false, emissive: o ? o.e || 0 : 0, emissiveIntensity: o && o.e ? 0.8 : 0 }));
  }
  var hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  var TYPES = { grunt: { hp: 1, dmg: 1, spd: 1, sc: 1, xp: 1, label: '' }, scout: { hp: 0.7, dmg: 0.8, spd: 1.35, sc: 0.85, xp: 0.8, label: ' · разведчик' }, brute: { hp: 1.8, dmg: 1.3, spd: 0.8, sc: 1.3, xp: 1.5, label: ' · громила' } };
  function mAdd(g, geo, mat, x, y, z) { var m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; }
  function makeGoblinMesh(boss, bio) {
    var g = new THREE.Group(), G = bio.gob;
    var skin = gm(boss ? new THREE.Color(G.skin).lerp(new THREE.Color(0x8a2a20), 0.35).getHex() : G.skin), cloth = gm(boss ? 0x3a2a2a : 0x5a3b28);
    var body = mAdd(g, GG.body, cloth, 0, 0.66, 0);
    var belt = mAdd(g, new THREE.TorusGeometry(0.29, 0.045, 4, 8), gm(0x302018), 0, 0.52, 0); belt.rotation.x = Math.PI / 2;
    mAdd(g, new THREE.BoxGeometry(0.1, 0.11, 0.055), goldMat, 0, 0.53, 0.31);
    [-1, 1].forEach(function (side) {
      var pauldron = mAdd(g, new THREE.SphereGeometry(0.19, 7, 5), gm(boss ? 0x574341 : 0x544235), side * 0.31, 0.98, 0);
      pauldron.scale.set(1.25, 0.57, 0.92);
    });
    var head = mAdd(g, GG.head, skin, 0, 1.22, 0); head.scale.set(1.15, 0.95, 1);
    [-1, 1].forEach(function (s) {
      var ear = new THREE.Mesh(GG.ear, skin); ear.position.set(s * 0.36, 1.27, 0); ear.rotation.z = -s * 1.25; g.add(ear);
      var eye = new THREE.Mesh(GG.eye, gm(G.eye, { basic: true })); eye.position.set(s * 0.11, 1.26, 0.23); g.add(eye);
    });
         var nose = new THREE.Mesh(GG.nose, skin); nose.position.set(0, 1.16, 0.3); nose.rotation.x = Math.PI / 2; g.add(nose);
     var jaw = mAdd(g, new THREE.SphereGeometry(0.2, 8, 6), skin, 0, 1.02, 0.12); jaw.scale.set(1.12, 0.42, 0.85);
     [-1, 1].forEach(function (side) {
       var brow = mAdd(g, new THREE.BoxGeometry(0.17, 0.055, 0.065), gm(0x26301c), side * 0.13, 1.34, 0.245);
       brow.rotation.z = side * 0.2;
       var fang = mAdd(g, new THREE.ConeGeometry(0.042, 0.13, 5), gm(0xf1dfae), side * 0.12, 1.0, 0.285);
       fang.rotation.z = Math.PI;
     });
     var band = mAdd(g, new THREE.CylinderGeometry(0.285, 0.285, 0.12, 8), gm(0x8e3030), 0, 1.44, 0); band.scale.z = 0.95;
    var legs = [];
    [-1, 1].forEach(function (s) { var pv = new THREE.Group(); pv.position.set(s * 0.14, 0.34, 0); var leg = new THREE.Mesh(GG.leg, skin); leg.position.y = -0.17; leg.castShadow = true; pv.add(leg); g.add(pv); legs.push(pv); });
    var arm = new THREE.Group(); arm.position.set(0.36, 0.95, 0.04);
    var am = new THREE.Mesh(GG.arm, skin); am.position.y = -0.18; arm.add(am);
    var club = new THREE.Mesh(boss ? GG.clubB : GG.club, timberMat); club.position.set(0, -0.42, 0.22); club.rotation.x = Math.PI / 2 - 0.2; club.castShadow = true; arm.add(club);
    g.add(arm);
         var armL = new THREE.Mesh(GG.arm, skin); armL.position.set(-0.36, 0.77, 0.05); armL.rotation.z = 0.35; g.add(armL);
     var shield = mAdd(g, new THREE.CylinderGeometry(0.29, 0.29, 0.075, 10), gm(0x62452f), -0.47, 0.82, 0.28);
     shield.rotation.x = Math.PI / 2; shield.rotation.y = -0.22;
     var rim = mAdd(g, new THREE.TorusGeometry(0.285, 0.045, 5, 12), gm(0x747077), -0.47, 0.82, 0.33); rim.rotation.y = -0.22;
     mAdd(g, new THREE.OctahedronGeometry(0.105, 0), gm(0x9d8b63), -0.47, 0.82, 0.37);
    var acc = G.acc, i;
    if (boss && acc === 'none') acc = 'crown';
    if (acc === 'helmet') { mAdd(g, GG.cap, gm(0xe0b030), 0, 1.3, 0); mAdd(g, GG.lamp, gm(0xffe8a0, { basic: true }), 0, 1.4, 0.3); }
    else if (acc === 'shards') for (i = 0; i < 3; i++) { var sh = mAdd(g, GG.shard, gm(0x9ae8ff, { basic: true }), (i - 1) * 0.14, 1.5 + (i === 1 ? 0.1 : 0), -0.02); sh.scale.y = 2.2; sh.rotation.z = (i - 1) * 0.4; }
    else if (acc === 'cap') mAdd(g, GG.shroom, gm(0xd070ff, { e: 0x8a30c0 }), 0, 1.42, 0).scale.y = 0.55;
    else if (acc === 'spikes') for (i = 0; i < 4; i++) { var sp = mAdd(g, GG.spike, gm(0xd8f2ff), Math.cos(i * 1.57) * 0.16, 1.55, Math.sin(i * 1.57) * 0.16); sp.rotation.set(Math.sin(i * 1.57) * 0.3, 0, -Math.cos(i * 1.57) * 0.3); }
    else if (acc === 'horns') [-1, 1].forEach(function (s) { var hn = mAdd(g, GG.horn, gm(0x1e1620), s * 0.17, 1.5, 0); hn.rotation.z = -s * 0.5; });
    else if (acc === 'fin') { var fn = mAdd(g, GG.fin, gm(0x2a7a8a), 0, 1.45, -0.12); fn.rotation.x = -0.35; }
    else if (acc === 'hood') mAdd(g, GG.hood, gm(0x2a2f34), 0, 1.52, -0.02);
    else if (acc === 'crown') { var cr = mAdd(g, GG.crownT, goldMat, 0, boss ? 1.5 : 1.46, 0); cr.rotation.x = Math.PI / 2; for (i = 0; i < 5; i++) { var an = i / 5 * 6.283; mAdd(g, GG.crownS, goldMat, Math.cos(an) * 0.2, boss ? 1.6 : 1.56, Math.sin(an) * 0.2); } }
    var hit = new THREE.Mesh(GG.hit, hitMat); hit.position.y = 0.95; g.add(hit);
    g.userData.legs = legs; g.userData.arm = arm; g.userData.body = body;
    return g;
  }
  function spawnGoblin(x, z, boss, campIdx, lvl, o) {
    o = o || {}; lvl = dbgLvl(Math.max(1, lvl || 1));
    var bio = LV ? LV.b : BIOMES[0], tp = TYPES[o.type || 'grunt'], ease = o.ease !== undefined ? o.ease : 1;
    var mesh = tp.beast ? makeBeastMesh(tp.beast, bio) : makeGoblinMesh(boss, bio), inCamp = campIdx !== undefined && campIdx >= 0;
    var bs = (boss ? 1.65 : 1) * tp.sc;
    var g = {
      mesh: mesh, x: x, z: z, y: H(x, z), hx: x, hz: z, boss: boss, lvl: lvl, type: o.type || 'grunt',
      maxHp: Math.max(6, Math.round(gobHp(lvl) * ease * tp.hp * (boss ? 4 : 1) * depthHpK())), hp: 0, dmg: gobDmg(lvl) * (0.55 + 0.45 * ease) * tp.dmg * (boss ? 1.9 : 1),
      speed: ((boss ? 3.0 : 3.2) + Math.min(0.9, lvl * 0.015)) * tp.spd, aggro: (boss ? 12 : 7) + Math.min(3, lvl * 0.1),
      state: 'idle', atkCd: 1 + R(), wt: R() * 3, wx: x, wz: z, dead: false, deadT: 0, swing: 0, flash: 0, ph: R() * 6, face: R() * 6, moving: false, spawnT: 0, baseScale: bs,
      name: (boss ? bio.gob.boss : bio.gob.name + tp.label) + ' · ур. ' + lvl, camp: inCamp ? campIdx : -1, xpK: tp.xp, dropI: inCamp ? campIdx : Math.floor(campCount(LV ? LV.depth : 1) / 2)
    };
    g.hp = g.maxHp; extInit(g, o); mesh.userData.gob = g; mesh.position.set(x, g.y, z); mesh.scale.setScalar(0.2); scene.add(mesh); goblins.push(g);
    if (inCamp) camps[campIdx].goblins.push(g);
    return g;
  }
  function aliveCount() { var n = 0; for (var i = 0; i < goblins.length; i++) if (!goblins[i].dead && goblins[i].camp < 0 && !goblins[i].minion && !goblins[i].treasureKind) n++; return n; }
  var TREASURE_GOBLINS = [
    {kind:'gold', name:'Золотой казначей', color:0xffbf36, dark:0xc5791d, label:'#ffe08a'},
    {kind:'gear', name:'Фиолетовый барахольщик', color:0xc86bff, dark:0x713da5, label:'#deb1ff'},
    {kind:'xp', name:'Бирюзовый хранитель опыта', color:0x50e7df, dark:0x278e89, label:'#9bfff2'}
  ];
  function treasureGoblinVariant(depth) {
    if (depth < 4) return null;
    var hash = Math.imul(depth ^ 0x7f4a7c15, 0x45d9f3b);
    hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
    hash = (hash ^ (hash >>> 16)) >>> 0;
    return hash % 100 < 12 ? TREASURE_GOBLINS[(hash >>> 8) % TREASURE_GOBLINS.length] : null;
  }
  function spawnTreasureGoblin() {
    if (LV.treasureGoblinSpawned || !camps.length) return;
    var style = treasureGoblinVariant(LV.depth);
    if (!style) return;
    var camp = camps[Math.floor(camps.length / 2)];
    for (var i = 0; i < 12; i++) {
      var angle = i * Math.PI / 6, x = camp.x + Math.cos(angle) * 7, z = camp.z + Math.sin(angle) * 7;
      if (!canStand(x,z) || obsBlocked(x,z,0.65)) continue;
      var g = spawnGoblin(x,z,false,-1,camp.lvl,{type:'grunt'});
      LV.treasureGoblinSpawned = true;
      g.treasureKind = style.kind;
      g.treasureStyle = style;
      g.treasureCoins = 0;
      g.treasureDelay = 0;
      g.speed *= 1.12;
      g.maxHp = Math.round(g.maxHp * 1.65); g.hp = g.maxHp;
      g.name = style.name + ' · ур. ' + g.lvl;
      var bright = gm(style.color,{e:style.dark}), dark = gm(style.dark);
      g.mesh.traverse(function (part) {
        if (part.isMesh && part.material !== hitMat && part.material.isMeshStandardMaterial)
          part.material = part === g.mesh.userData.body ? dark : bright;
      });
      if (style.kind === 'gold') {
        var sack = mAdd(g.mesh,GG.head,dark,0,0.84,-0.36);
        sack.scale.set(1.45,1.58,1.05);
        mAdd(g.mesh,GG.shard,bright,0,1.21,-0.35);
      } else if (style.kind === 'gear') {
        var shield = mAdd(g.mesh,GG.crownT,bright,0,0.98,-0.43);
        shield.scale.set(1.7,1.8,1);
        mAdd(g.mesh,GG.shard,dark,0,0.98,-0.42).scale.set(2.7,3,1.5);
      } else {
        var book = mAdd(g.mesh,GG.body,dark,0,1.25,-0.4);
        book.scale.set(1,0.55,0.25);
        mAdd(g.mesh,GG.shard,bright,0,1.54,-0.4);
      }
      return;
    }
  }
  function tryMove(o, nx, nz, r) {
    var moved = true;
    if (canStand(nx, nz)) { o.x = nx; o.z = nz; }
    else if (canStand(nx, o.z)) o.x = nx;
    else if (canStand(o.x, nz)) o.z = nz;
    else moved = false;
    if (!(ctxP && o === player && (BF.phase || BF.fly))) pushOut(o, r);
    return moved;
  }

  /* ---- навигация: поиск пути по сетке, скольжение вдоль стен, выход из тупика ---- */
  var nav = null;
  function obsBlocked(x, z, r) { for (var i = 0; i < obstacles.length; i++) { var o = obstacles[i]; if (o[2] > 0 && Math.abs(x - o[0]) < o[2] + r && Math.abs(z - o[1]) < o[2] + r && Math.hypot(x - o[0], z - o[1]) < o[2] + r) return true; } return false; }
  function navBuild() {
    var cs = 0.8, n = Math.ceil(2 * HALF / cs), ok = new Uint8Array(n * n), ix, iz;
    for (iz = 0; iz < n; iz++) for (ix = 0; ix < n; ix++) { var x = -HALF + (ix + 0.5) * cs, z = -HALF + (iz + 0.5) * cs; ok[iz * n + ix] = canStand(x, z) && !obsBlocked(x, z, 0.4) ? 1 : 0; }
    nav = { cs: cs, n: n, ok: ok };
  }
  function navOk(x, z) { if (!nav) navBuild(); var ix = Math.floor((x + HALF) / nav.cs), iz = Math.floor((z + HALF) / nav.cs); return ix >= 0 && iz >= 0 && ix < nav.n && iz < nav.n && nav.ok[iz * nav.n + ix] === 1; }
  function lineClear(ax, az, bx, bz) {
    var d = Math.hypot(bx - ax, bz - az), st = Math.max(1, Math.ceil(d / 0.35));
    for (var i = 1; i <= st; i++) { var k = i / st; if (!navOk(ax + (bx - ax) * k, az + (bz - az) * k)) return false; }
    return true;
  }
  function navNearest(x, z) {
    var cs = nav.cs, n = nav.n, cx = Math.floor((x + HALF) / cs), cz = Math.floor((z + HALF) / cs), best = -1, bd = 1e9;
    for (var r = 0; r <= 12 && best < 0; r++) for (var dz = -r; dz <= r; dz++) for (var dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      var ix = cx + dx, iz = cz + dz; if (ix < 0 || iz < 0 || ix >= n || iz >= n || !nav.ok[iz * n + ix]) continue;
      var dd = dx * dx + dz * dz; if (dd < bd) { bd = dd; best = iz * n + ix; }
    }
    return best;
  }
  function findPath(sx, sz, tx, tz) {
    if (!nav) navBuild();
    var n = nav.n, cs = nav.cs, ok = nav.ok, s = navNearest(sx, sz), g = navNearest(tx, tz);
    if (s < 0 || g < 0) return null;
    var gx = g % n, gz = (g - gx) / n, open = [], gs = {}, from = {}, closed = {};
    function hf(i) { var x = i % n, z = (i - x) / n; return Math.hypot(x - gx, z - gz); }
    function push(i, f) { open.push([f, i]); var c = open.length - 1; while (c > 0) { var p = (c - 1) >> 1; if (open[p][0] <= open[c][0]) break; var t = open[p]; open[p] = open[c]; open[c] = t; c = p; } }
    function pop() { var top = open[0], last = open.pop(); if (open.length) { open[0] = last; var c = 0; for (;;) { var l = c * 2 + 1, r = l + 1, m = c; if (l < open.length && open[l][0] < open[m][0]) m = l; if (r < open.length && open[r][0] < open[m][0]) m = r; if (m === c) break; var t = open[m]; open[m] = open[c]; open[c] = t; c = m; } } return top[1]; }
    gs[s] = 0; push(s, hf(s)); var found = false, it = 0;
    while (open.length && it++ < 9000) {
      var cur = pop(); if (closed[cur]) continue; closed[cur] = 1;
      if (cur === g) { found = true; break; }
      var cx = cur % n, cz = (cur - cx) / n;
      for (var dz = -1; dz <= 1; dz++) for (var dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue; var nx = cx + dx, nz = cz + dz; if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue;
        var ni = nz * n + nx; if (!ok[ni] || closed[ni]) continue;
        if (dx && dz && (!ok[cz * n + nx] || !ok[nz * n + cx])) continue;
        var ng = gs[cur] + (dx && dz ? 1.414 : 1); if (gs[ni] === undefined || ng < gs[ni]) { gs[ni] = ng; from[ni] = cur; push(ni, ng + hf(ni)); }
      }
    }
    if (!found) return null;
    var pts = [], c2 = g; while (c2 !== s) { var px = c2 % n, pz = (c2 - px) / n; pts.push({ x: -HALF + (px + 0.5) * cs, z: -HALF + (pz + 0.5) * cs }); c2 = from[c2]; }
    pts.reverse();
    var out = [], ax = sx, az = sz, i = 0;
    while (i < pts.length) { var j = pts.length - 1; while (j > i && !lineClear(ax, az, pts[j].x, pts[j].z)) j--; out.push(pts[j]); ax = pts[j].x; az = pts[j].z; i = j + 1; }
    if (navOk(tx, tz) && !obsBlocked(tx, tz, 0.45) && lineClear(ax, az, tx, tz)) out.push({ x: tx, z: tz });
    return out;
  }
  function slideMove(o, ux, uz, step, r) {
    var ox = o.x, oz = o.z, s = o.slideS || 1, ang = [0, 0.5 * s, -0.5 * s, 1.0 * s, -1.0 * s, 1.5 * s, -1.5 * s];
    for (var k = 0; k < ang.length; k++) {
      var ca = Math.cos(ang[k]), sa = Math.sin(ang[k]); o.x = ox; o.z = oz;
      tryMove(o, ox + (ux * ca - uz * sa) * step, oz + (ux * sa + uz * ca) * step, r);
      if (Math.hypot(o.x - ox, o.z - oz) >= step * 0.45) { if (k > 0) o.slideS = ang[k] > 0 ? 1 : -1; return true; }
    }
    o.x = ox; o.z = oz; return false;
  }
  function navHead(dest, dt) {
    if (!nav) navBuild();
    player.navT = (player.navT || 0) - dt;
    var rd = player.routeD, moved = !rd || Math.hypot(dest.x - rd.x, dest.z - rd.z) > 1.2;
    if ((moved || player.stuckT > 0.5) && player.navT <= 0) {
      player.routeD = { x: dest.x, z: dest.z }; player.navT = 0.35; player.stuckT = 0;
      player.route = lineClear(player.x, player.z, dest.x, dest.z) ? null : findPath(player.x, player.z, dest.x, dest.z);
    }
    var rt = player.route;
    if (rt) { while (rt.length && Math.hypot(rt[0].x - player.x, rt[0].z - player.z) < 0.7) rt.shift(); if (rt.length) return rt[0]; player.route = null; }
    return dest;
  }
  function unstick() {
    for (var r = 1; r <= 14; r += 1) for (var a = 0; a < 6.283; a += 0.45) {
      var x = player.x + Math.cos(a) * r, z = player.z + Math.sin(a) * r;
      if (canStand(x, z) && !obsBlocked(x, z, 0.4)) { player.x = x; player.z = z; player.y = H(x, z); player.dest = null; addRing(x, player.y, z, 0x9ad0ff, 2.2, 0.5); return; }
    }
  }
  function clearEnemies() {
    goblins.forEach(function (g) { scene.remove(g.mesh); });
    goblins = []; respawnQ = []; spawned = 0; nav = null; if (player) { player.route = null; player.routeD = null; }
    drops.slice().forEach(removeDrop);
    bolts.forEach(removeBolt); bolts = []; pendingKnightHits.length = 0;
    player.target = null; extClear();
  }
  function pickType(c) {
    if (P.depth === 1 && c.idx < 2) return 'grunt';
    var r = R(); return r < 0.6 ? 'grunt' : r < 0.8 ? 'scout' : 'brute';
  }
  /* ---- хижина-спавнер: создаёт 1-2 гоблинов, пока её не разрушили ---- */
  function makeHut(c) {
    var a = c.idx * 1.7, hx = c.x, hz = c.z, k = 0;
    for (k = 0; k < 14; k++) { var ax = a + k * 0.7, px = c.x + Math.cos(ax) * 4.6, pz = c.z + Math.sin(ax) * 4.6; if (canStand(px, pz) && slopeAt(px, pz) < 0.9) { hx = px; hz = pz; break; } }
    if (hx === c.x) return null;
    var m = new THREE.Group();
    var wallMat = gm(0x725031), roofMat = gm(0x6c2f25), beamMat = gm(0x35241c);
    mAdd(m, new THREE.CylinderGeometry(1.0, 1.15, 1.0, 8), wallMat, 0, 0.5, 0);
    mAdd(m, new THREE.CylinderGeometry(1.26, 1.28, 0.16, 8), gm(0x454239), 0, 0.05, 0);
    mAdd(m, new THREE.ConeGeometry(1.55, 1.22, 8), roofMat, 0, 1.59, 0);
    mAdd(m, new THREE.ConeGeometry(1.25, 0.66, 8), gm(0x9a4930), 0, 1.86, 0);
    for (var post = 0; post < 8; post++) {
      var pa = post * Math.PI / 4, px = Math.sin(pa) * 1.02, pz = Math.cos(pa) * 1.02;
      mAdd(m, new THREE.CylinderGeometry(0.075, 0.09, 1.08, 6), beamMat, px, 0.55, pz);
      var ra = mAdd(m, new THREE.CylinderGeometry(0.035, 0.045, 1.46, 5), beamMat, px * 1.15, 1.55, pz * 1.15);
      ra.rotation.z = Math.cos(pa) * 0.61; ra.rotation.x = -Math.sin(pa) * 0.61;
    }
    mAdd(m, new THREE.BoxGeometry(0.55, 0.8, 0.08), gm(0x241914), 0, 0.45, 1.105);
    mAdd(m, new THREE.BoxGeometry(0.08, 0.82, 0.12), beamMat, -0.31, 0.45, 1.15);
    mAdd(m, new THREE.BoxGeometry(0.08, 0.82, 0.12), beamMat, 0.31, 0.45, 1.15);
    mAdd(m, new THREE.BoxGeometry(0.68, 0.08, 0.12), beamMat, 0, 0.89, 1.15);
    mAdd(m, new THREE.SphereGeometry(0.055, 6, 6), gm(0xffbb60, { e: 0xff6a20 }), 0.17, 0.45, 1.18);
    mAdd(m, new THREE.CylinderGeometry(0.055, 0.06, 1.25, 6), beamMat, 0.0, 2.74, 0);
        mAdd(m, new THREE.BoxGeometry(0.48, 0.32, 0.045), gm(0xb12f25), 0.25, 3.08, 0);
    for (var tooth = -1; tooth <= 1; tooth++) {
      var tusk = mAdd(m, new THREE.ConeGeometry(0.13, 0.72, 6), gm(0xd7c59f), tooth * 0.45, 1.5, 1.02);
      tusk.rotation.z = tooth * 0.48;
    }
    var arch = mAdd(m, new THREE.TorusGeometry(0.58, 0.12, 6, 12, Math.PI), beamMat, 0, 0.93, 1.18);
    arch.rotation.z = Math.PI;
    mAdd(m, new THREE.SphereGeometry(0.18, 8, 6), gm(0xff7a31, { e: 0xff4a16 }), 0, 2.44, 0);
    for (var plank = 0; plank < 5; plank++) {
      var board = mAdd(m, new THREE.BoxGeometry(0.18, 0.055, 0.88), beamMat, (plank - 2) * 0.23, 0.12, 1.55);
      board.rotation.y = (plank - 2) * 0.035;
    }
    var y = H(hx, hz), obs = [hx, hz, 1.5]; obstacles.push(obs);
    m.position.set(hx, y, hz); m.rotation.y = Math.atan2(c.x - hx, c.z - hz); m.scale.setScalar(1.45); scene.add(m);
    var hp = Math.round(gobHp(c.lvl) * 1.4 * Math.max(depthHpK(), 0.45));
    var h = { mesh: m, x: hx, z: hz, y: y, hx: hx, hz: hz, boss: false, lvl: c.lvl, type: 'hut', isHut: true, maxHp: hp, hp: hp, dmg: 0, speed: 0, state: 'idle', atkCd: 99, wt: 0, wx: hx, wz: hz,
      dead: false, deadT: 0, swing: 0, flash: 0, ph: 0, face: m.rotation.y, moving: false, spawnT: 1, baseScale: 1.45, name: 'Хижина гоблинов · ур. ' + c.lvl, camp: c.idx, xpK: 2, dropI: c.idx, aggro: 0, obs: obs, spawnCd: 6 + R() * 6 };
    m.userData.gob = h; goblins.push(h); c.goblins.push(h); c.hut = h; return h;
  }
  function hutTick(h, dt) {
    if (h.flash > 0) h.flash -= dt;
    h.mesh.scale.setScalar(h.baseScale);
    var c = camps[h.camp]; if (!c || c.cleared) return;
    h.spawnCd -= dt;
    if (h.spawnCd > 0) return;
    h.spawnCd = 13 + R() * 8;
    var dp = Math.hypot(player.x - h.x, player.z - h.z), alive = 0, i;
    for (i = 0; i < goblins.length; i++) if (goblins[i].owner === h && !goblins[i].dead) alive++;
    if (S.dead || dp > 50 || dp < 4 || alive >= 4 || Math.hypot(player.x - FIRE.x, player.z - FIRE.z) < SAFE_R) return;
    var n = 1 + (R() < 0.5 ? 1 : 0);
    for (i = 0; i < n; i++) {
      var a = R() * 6.283, gx = h.x + Math.cos(a) * 2.4, gz = h.z + Math.sin(a) * 2.4; if (!canStand(gx, gz)) { gx = h.x; gz = h.z; }
      var gb = spawnGoblin(gx, gz, false, c.idx, c.lvl, { type: pickType(c), ease: c.ease }); gb.owner = h; gb.state = 'chase';
      addRing(gx, gb.y, gz, 0x5a3a1a, 1.8, 0.6);
    }
    sfx('hit');
  }
  function spawnLevelEnemies() {
    if (LV.storyCleared) { spawned=0; return; }
    if (ARENA_REQ) { spawned = 0; arenaBegin(); return; }
    if (isDragonDepth(LV.depth)) { spawned = 0; spawnDragon(); return; }
    placeChests();
    camps.forEach(function (c) {
      makeHut(c);
      for (var k = 0; k < c.total; k++) {
        var a = k / c.total * 6.283 + c.idx, rr = 2.6 + c.total * 0.12, gx = c.x + Math.cos(a) * rr, gz = c.z + Math.sin(a) * rr;
        if (!canStand(gx, gz)) { gx = c.x; gz = c.z; }
        var mg = spawnGoblin(gx, gz, false, c.idx, c.lvl, { type: pickType(c), ease: c.ease });
        if (k === 0 && LV.depth >= 2 && !mg.elite) { mkElite(mg); mg.campElite = true; }
        else if (k === 0 && mg.elite) mg.campElite = true;
      }
    });
    spawnTreasureGoblin();
    spawned = 0; try { gateMaybe(); } catch (eg) {}
  }
  function readyAltar() {
    if (LV.bossSpawned) return;
    toast(S.prologueStage === 1 && LV.depth === 1 ? '<b>Лагеря очищены!</b> Активируй алтарь и одолей вожака, чтобы спасти деревню.' : '<b>Все гоблины убиты!</b> Призовите босса у алтаря', '#ff9a6a'); refreshQuest();
  }
  function useAltar() {
    if (!altar || altar.used) return;
    altar.used = true; altar.ready = false; altar.flame.visible = false; spawnBoss();
  }
  function spawnBoss() {
    if (LV.bossSpawned) return;
    LV.bossSpawned = true;
    var d = LV.depth, last = camps[camps.length - 1], lv = last.lvl + 1, bx = P.altar.x, bz = P.altar.z, a = 0, k = 0;
    while (k++ < 20 && !canStand(bx + Math.cos(a) * 5, bz + Math.sin(a) * 5)) a += 0.6;
    bx += Math.cos(a) * 5; bz += Math.sin(a) * 5;
    var bg = spawnGoblin(bx, bz, true, -1, lv, { ease: 1 });
    bg.maxHp = Math.round(gobHp(lv) * 2.3 * Math.max(depthHpK(), LV.depth === 1 ? 0.4 : 1)); bg.hp = bg.maxHp; bg.dmg = gobDmg(lv) * 1.3; bg.baseScale = 1.5; bg.lvlBoss = true; bg.aggro = 40; bg.state = 'chase';
    if (d % 10 === 0) { bg.name = 'Король гоблинов · ур. ' + lv; bg.baseScale = 2.0; bg.maxHp = Math.round(bg.maxHp * 1.6); bg.hp = bg.maxHp; }
    if (d > 3000) { bg.maxHp = Math.max(6, Math.round(bg.maxHp * bossDepthK(d))); bg.hp = bg.maxHp; }
    LV.boss = bg;
    addRing(bx, bg.y, bz, 0xff4a2a, 7, 1.2); sfx('nova');
    try { say('boss'); } catch (eS) {} toast('<b>Появился босс!</b> ' + bg.name, '#ff7a4a'); refreshQuest();
  }


// ===== combat =====
// Урон, добыча, монеты и атаки. Проверяйте однократное начисление наград.
  /* ================= УРОН, СМЕРТЬ, НАГРАДЫ ================= */
  /* HP босса на большой глубине: HP врагов растёт ~ур², урон героя ~ур, поэтому после ~3000 мягко снижаем: 8000 → ×0.80, 15000 → ×0.63 */
  function bossDepthK(d) { return 1 / (1 + Math.max(0, d - 3000) / 20000) * 1; }
  function depthHpK() { var d = LV ? LV.depth : 1; return d === 1 ? 0.8 : d === 2 ? 0.55 : d === 3 ? 0.8 : 1; }
  function baseDmg() { return artDmgK() * (6 + 1.2 * S.level + S.dmgBonus) * (1 + S.tier * 0.15) * (1 + S.setDmg) * metaDmgK() * buffDmgK(); }
  function playerDmg() { return baseDmg() * (S.wtDmg || 1) * (S.path === 'mage' ? 0.9 : 1 + 0.2 * S.warN) * (S.clsDm || 1) * (0.85 + Math.random() * 0.3) * (S.rage > 0 ? 1.5 : 1) * (S.mightT > 0 ? 1 + S.mightK : 1); }
  function hitGoblin(g, dmg, crit, byPlayer) {
    if (g.dead) return;
    g.hp -= dmg; g.state = 'chase'; g.flash = 0.12; g.hitT = 8;
    floatText(g.x, g.y + 2.1 * g.baseScale, g.z, String(Math.round(dmg)) + (crit ? '!' : ''), crit ? '#ffd95a' : '#ffffff', crit ? 19 : 15);
    sfx('hit');
    if (byPlayer && S.life > 0 && !S.dead) S.hp = Math.min(S.maxHp, S.hp + dmg * S.life / 100);
    if (g.hp <= 0) killGoblin(g);
  }
  var drops = [], bolts = [];
  var DCOL = [0xf2f2f2, 0x5aa0ff, 0xffe14a, 0x4be06a, 0xff8a2a, 0xc070ff, 0xffe9a0];
  var DG = { sack: new THREE.SphereGeometry(0.3, 10, 8), tie: new THREE.ConeGeometry(0.12, 0.26, 6), beam: new THREE.CylinderGeometry(0.1, 0.16, 3.6, 8, 1, true), hit: new THREE.SphereGeometry(1.0, 8, 6) };
  var DM = [], dropHitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  DCOL.forEach(function (c, t) {
    DM.push({
      sack: new THREE.MeshStandardMaterial({ color: 0x7a5a3a, emissive: c, emissiveIntensity: 0.45, roughness: 0.9, flatShading: true }),
      beam: new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }),
      glow: new THREE.SpriteMaterial({ map: glowTex, color: c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9, fog: false })
    });
  });
  function removeDrop(d) { scene.remove(d.g); if (d.tag) d.tag.remove(); var k = drops.indexOf(d); if (k >= 0) drops.splice(k, 1); }
  function spawnDrop(x, z, item) {
    if (false && !item.chest && !item.book && item.slot !== 'bagup' && S.pickOff[item.tier]) { var gp0 = sellPrice(item); S.gold += gp0; S.tele.skipGold = (S.tele.skipGold || 0) + gp0; saveDirty = true; return; }
    if (!item.chest && !item.book && item.slot !== 'bagup' && item.tier < 3 && drops.filter(function(q){return !q.gold && !q.chest && !q.item.book && q.item.slot !== 'bagup' && q.item.tier < 3;}).length >= 24) { var lootGold=sellPrice(item); S.gold += lootGold; S.tele.skipGold=(S.tele.skipGold||0)+lootGold; saveDirty=true; return; }
    var a = Math.random() * 6.283, r = 0.8 + Math.random() * 1.3, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    if (!canStand(px, pz)) { px = x; pz = z; }
    var t = item.tier, g = new THREE.Group(), py = H(px, pz);
    g.position.set(px, py, pz);
    var sack = new THREE.Mesh(DG.sack, DM[t].sack); sack.position.y = 0.26; sack.scale.set(1, 0.85, 1); sack.castShadow = true; g.add(sack);
    var tie = new THREE.Mesh(DG.tie, DM[t].sack); tie.position.y = 0.6; g.add(tie);
    var beam = new THREE.Mesh(DG.beam, DM[t].beam); beam.position.y = 1.9; g.add(beam);
    var glow = new THREE.Sprite(DM[t].glow); glow.scale.set(t >= 3 ? 2.6 : 1.9, t >= 3 ? 2.6 : 1.9, 1); if (item.book) { sack.scale.set(1.1, 0.45, 0.8); } glow.position.y = 0.5; g.add(glow);
    var hit = new THREE.Mesh(DG.hit, dropHitMat); hit.position.y = 0.5; hit.userData.drop = true; g.add(hit);
    scene.add(g);
    var tag = document.createElement('div'); tag.className = 'dtag'; tag.style.setProperty('--rc', RCOL[t]); tag.textContent = itemName(item);
    $('floaters').appendChild(tag);
    var d = { g: g, item: item, x: px, z: pz, y: py, tag: tag, ph: Math.random() * 6, age: 0, beam: beam, glow: glow };
    hit.userData.dropRef = d; tag.addEventListener('click', function (ev) { ev.stopPropagation(); if (S.paused || transitioning) return; sfxInit(); player.target = null; player.pending = d; player.dest = { x: d.x, z: d.z }; });
    drops.push(d);
    if (t >= 3) addRing(px, py, pz, DCOL[t], 2.4, 0.8);
    if (item.book) { tag.classList.add('book'); }
    if (drops.length > 70) { var rd = drops.filter(function (q) { return !q.gold && !q.chest && !q.item.book && q.item.slot !== 'bagup' && q.item.tier < 3; })[0]; if (rd) { var oldGold=sellPrice(rd.item); S.gold+=oldGold; S.tele.skipGold=(S.tele.skipGold||0)+oldGold; saveDirty=true; removeDrop(rd); } }
  }
  var chestGeo = null, chests = [];
  var CH_N = ['Обычный сундук', 'Редкий сундук', 'Легендарный сундук', 'Мифический сундук', 'Божественный сундук'], chestMats = {};
  function spawnChest(x, z, rar) {
    rar = rar || 0; var ti = SK_RCI[rar], cm = chestMats[rar] || (chestMats[rar] = { wood: new THREE.MeshStandardMaterial({ color: [0x8a5a30, 0x3a6a9a, 0x9a5ab0, 0xb02a2a, 0xe0c060][rar], roughness: 0.8, flatShading: true }), gold: new THREE.MeshStandardMaterial({ color: [0xb0a090, 0xd0e0f0, 0xffd060, 0xff8a40, 0xfff4c0][rar], roughness: 0.3, metalness: 0.7, flatShading: true, emissive: rar > 1 ? RCOLN[ti] : 0, emissiveIntensity: 0.35 }) });
    if (!chestGeo) chestGeo = { base: new THREE.BoxGeometry(0.9, 0.5, 0.6), lid: new THREE.CylinderGeometry(0.3, 0.3, 0.9, 8, 1, false, 0, Math.PI), band: new THREE.BoxGeometry(0.1, 0.56, 0.64), lock: new THREE.BoxGeometry(0.14, 0.16, 0.06) };
    var G = chestGeo, g = new THREE.Group(), py = H(x, z), a = Math.random() * 6.283;
    g.position.set(x, py, z); g.rotation.y = a;
    var b = new THREE.Mesh(G.base, cm.wood); b.position.y = 0.25; b.castShadow = true; g.add(b);
    var l = new THREE.Mesh(G.lid, cm.wood); l.rotation.z = Math.PI / 2; l.rotation.y = 0; l.position.y = 0.5; l.rotation.set(0, Math.PI / 2, Math.PI / 2); l.castShadow = true; g.add(l);
    [-0.3, 0.3].forEach(function (bx) { var bd = new THREE.Mesh(G.band, cm.gold); bd.position.set(bx, 0.27, 0); g.add(bd); });
    var lk = new THREE.Mesh(G.lock, cm.gold); lk.position.set(0, 0.45, 0.31); g.add(lk);
    var glow = new THREE.Sprite(DM[ti].glow); glow.scale.set(2 + rar * 0.4, 2 + rar * 0.4, 1); glow.position.y = 0.6; g.add(glow);
    var hit = new THREE.Mesh(DG.hit, dropHitMat); hit.position.y = 0.5; hit.userData.drop = true; g.add(hit);
    scene.add(g);
    var tag = document.createElement('div'); tag.className = 'dtag'; tag.style.setProperty('--rc', RCOL[ti]); tag.textContent = CH_N[rar]; $('floaters').appendChild(tag);
    var d = { g: g, item: { chest: 1, tier: ti, name: CH_N[rar] }, chest: true, rar: rar, x: x, z: z, y: py, tag: tag, ph: Math.random() * 6, age: 0, beam: { material: {} }, glow: glow };
    hit.userData.dropRef = d; tag.addEventListener('click', function (ev) { ev.stopPropagation(); if (S.paused || transitioning) return; sfxInit(); player.target = null; player.pending = d; player.dest = { x: d.x, z: d.z }; });
    drops.push(d); return d;
  }
  function openChest(d) {
    if (d.tut && window.tutChestOpen) { window.tutChestOpen(d); return; }
    var dp = LV.depth, r = d.rar || 0, n = r + 1 + (r >= 3 ? r - 2 : 0), i; try { say('chest'); } catch (eS) {}
    addRing(d.x, d.y, d.z, RCOLN[SK_RCI[r]], 2.2 + r * 0.4, 0.6); sfx('level');
    for (i = 0; i < n; i++) spawnDrop(d.x, d.z, genItem(randSlot(), dropPower(dp, 3 + r * 2) + (i === 0 ? 1 + r : 0), { luck: (dp - 1) * 0.12 + 1.5 + r * 1.2, minAff: i === 0 ? 1 + (r > 2 ? 1 : 0) + (r > 3 ? 1 : 0) : (r > 2 && i < 3 ? 1 : 0) }));
    buffDrop(0.45 + r * 0.15, 1 + r);
    spawnGoldDrop(d.x, d.z, (30 + dp * 22 + Math.random() * 35) * (1 + r * 1.5));
    if (Math.random() < 0.25 + r * 0.2) spawnDrop(d.x, d.z, skMakeBook(dp, 1 + r, Math.min(4, r)));
    if (S.slotMax < 40 && Math.random() < 0.12) spawnDrop(d.x, d.z, skillSlotBook());
    S.tele.chests[r]++;
    toast(CH_N[r] + ' открыт: ' + n + ' предм.', RCOL[SK_RCI[r]]); removeDrop(d);
  }
  function placeChests() {
    var n = isMobile ? 5 : 7, tries = 0, placed = 0;
    while (placed < n && tries++ < 400) {
      var x = (Math.random() - 0.5) * (HALF * 2 - 14), z = (Math.random() - 0.5) * (HALF * 2 - 14);
      if (!canStand(x, z) || hAt0(x, z) <= P.walkMin + 0.3 || obsBlocked(x, z, 1.2) || slopeAt(x, z) > 0.6) continue;
      if (Math.hypot(x - FIRE.x, z - FIRE.z) < 12) continue;
      var ok = true; drops.forEach(function (q) { if (q.chest && Math.hypot(q.x - x, q.z - z) < 14) ok = false; }); if (!ok) continue;
      if (navNearest && nav && !navOk(x, z)) continue;
      spawnChest(x, z, skRollRar(LV.depth, 1.5 + placed * 0.4)); placed++;
    }
  }
  function launchOrb(x, y, z, item, delay) {
    if (false && !item.book && S.pickOff[item.tier]) { var gp = sellPrice(item); S.gold += gp; S.tele.skipGold = (S.tele.skipGold || 0) + gp; saveDirty = true; return; }
    spawnDrop(x, z, item);
  }
  var dropTagTime = 0;
  function updateDrops(dt, t) {
    dropTagTime += dt;
    if (drops.length > 20 && dropTagTime < 0.05) return;
    dt = dropTagTime;
    dropTagTime = 0;
    for (var i = 0; i < drops.length; i++) {
      var d = drops[i]; d.age += dt;
      if (d.goldPile && d.age - dt < 0.48) {
        var flight = Math.min(1, d.age / 0.48);
        var trail = Math.pow(1 - flight, 2);
        var lift = flight < 0.7
          ? 0.72 * Math.sin(Math.PI * flight / 0.7)
          : 0.13 * Math.sin(Math.PI * (flight - 0.7) / 0.3);
        d.goldPile.position.set(d.goldFromX * trail, lift, d.goldFromZ * trail);
        d.goldPile.rotation.z = Math.sin(flight * Math.PI * 2) * 0.48 * trail;
      }
      var dx = d.x - player.x, dz = d.z - player.z;
      var near = dx * dx + dz * dz <= 900;
      d.g.visible = near;
      if (!near) {
        if (d.tag.style.visibility !== 'hidden') d.tag.style.visibility = 'hidden';
        continue;
      }
      d.beam.material.opacity = 0.32 + Math.sin(t * 3 + d.ph) * 0.08;
      if (!d.chest) d.g.rotation.y += dt * (d.gold ? 0.25 : 0.6); d.glow.material.opacity = 0.75 + Math.sin(t * 4 + d.ph) * 0.15;
      placeTag(d.tag, d.x, d.y + 1.7, d.z, 30);
    }
  }
  function tryPickup(d, quiet) {
    if (!d || drops.indexOf(d) < 0) return false;
    if (d.chest) { openChest(d); if (!quiet) refreshAll(); return true; }
    if (d.gold) {
      var gn = d.item.gold; S.gold += gn; saveDirty = true; sfx('gold');
      floatText(d.x, d.y + 1.2, d.z, '+' + gn + ' з.', '#f2cd6a', 16);
      addRing(d.x, d.y, d.z, 0xffcf5c, 1.5, 0.4); removeDrop(d); if (!quiet) refreshAll(); return true;
    }
    if (pickupItem(d.item)) { addRing(d.x, d.y, d.z, DCOL[d.item.tier], 1.4, 0.4); removeDrop(d); if (!quiet) refreshAll(); return true; }
    return false;
  }
  function giveGold(x, y, z, n) {
    n = Math.round(n * (1 + S.goldB / 100)); S.gold += n;
    floatText(x, y, z, '+' + n + ' з.', '#f2cd6a', 14);
  }
  /* Золото падает отдельной добычей: кучка монет светится, подбирается питомцем или вручную. */
  var goldDropGeo = null, goldDropMat = null;
  function spawnGoldDrop(x, z, n) {
    n = Math.round(n * (1 + S.goldB / 100));
    if (!(n > 0)) return null;
    var k, gd, sc0;
    for (k = drops.length - 1; k >= 0; k--) {
      gd = drops[k];
      if (gd.gold && Math.hypot(gd.x - x, gd.z - z) < 2.6) {
        gd.item.gold += n;
        gd.tag.textContent = '+' + gd.item.gold + ' з.';
        sc0 = Math.min(1.8, 0.8 + Math.sqrt(gd.item.gold) * 0.035);
        gd.g.scale.setScalar(sc0);
        sfx('goldDrop');
        return gd;
      }
    }
    if (!goldDropGeo) {
      goldDropGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.042, 12);
      goldDropMat = new THREE.MeshStandardMaterial({ color: 0xffcf54, emissive: 0x9b5800, emissiveIntensity: 0.6, metalness: 0.45, roughness: 0.36, flatShading: true });
    }
    var a = Math.random() * 6.283, r = 0.7 + Math.random() * 1.2;
    var px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    if (!canStand(px, pz)) { px = x; pz = z; }
    var py = H(px, pz), g = new THREE.Group(); g.position.set(px, py, pz);
    var pts = [[0, 0.05, 0], [-0.16, 0.04, 0.06], [0.17, 0.04, 0.04], [-0.08, 0.09, -0.13],
      [0.1, 0.09, -0.1], [0, 0.14, 0.12], [-0.12, 0.14, 0.1], [0.12, 0.14, 0.12], [0, 0.2, 0]];
    var pile = new THREE.InstancedMesh(goldDropGeo, goldDropMat, pts.length);
    var coin = new THREE.Object3D();
    pts.forEach(function (point, index) {
      coin.position.set(point[0], point[1], point[2]);
      coin.rotation.set((index % 3 - 1) * 0.28, index * 0.8, (index % 2 - 0.5) * 0.45);
      coin.updateMatrix();
      pile.setMatrixAt(index, coin.matrix);
    });
    pile.position.set(x - px, 0, z - pz);
    g.add(pile);
    var gm = new THREE.SpriteMaterial({ map: glowTex, color: 0xffcf5c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8, fog: false });
    var glow = new THREE.Sprite(gm); glow.scale.set(1.8, 1.8, 1); glow.position.y = 0.35; g.add(glow);
    var hit = new THREE.Mesh(DG.hit, dropHitMat); hit.position.y = 0.35; hit.userData.drop = true; g.add(hit);
    g.scale.setScalar(Math.min(1.8, 0.8 + Math.sqrt(n) * 0.035));
    scene.add(g);
    var tag = document.createElement('div'); tag.className = 'dtag gold'; tag.style.setProperty('--rc', '#f2cd6a');
    tag.textContent = '+' + n + ' з.'; $('floaters').appendChild(tag);
    var d = { gold: true, g: g, item: { gold: n, name: '+' + n + ' з.', tier: 2 }, x: px, z: pz, y: py,
      tag: tag, ph: Math.random() * 6, age: 0, beam: { material: {} }, glow: glow,
      goldPile: pile, goldFromX: x - px, goldFromZ: z - pz };
    hit.userData.dropRef = d;
    tag.addEventListener('click', function (ev) { ev.stopPropagation(); if (S.paused || transitioning) return; sfxInit(); player.target = null; player.pending = d; player.dest = { x: d.x, z: d.z }; });
    drops.push(d); addRing(px, py, pz, 0xffcf5c, 1.8, 0.5); sfx('goldDrop');
    return d;
  }
  function dropItem(g, luck, delay) {
    var p = dropPower(LV.depth, g.dropI), slot = randSlot();
    launchOrb(g.x, g.y + 1, g.z, genItem(slot, p, { luck: luck }), delay);
  }
  function checkCamp(g) {
    var c = g.camp >= 0 ? camps[g.camp] : null;
    if (!c || c.cleared) return;
    for (var i = 0; i < c.goblins.length; i++) if (!c.goblins[i].dead) return;
    c.cleared = true; LV.clearedN++; expeditionConquer(c); c.routeOpenAt = Date.now() + 1500; refreshQuest();
    giveGold(c.x, c.y + 2.5, c.z, 30 + c.lvl * 8);
    launchOrb(c.x, c.y + 1.2, c.z, genItem(randSlot(), dropPower(LV.depth, c.idx) + 1, { luck: (LV.depth - 1) * 0.12 + 2.5, minAff: 1 }), 0.5);
    gainXp(10 + c.lvl * 4); spawnDrop(c.x, c.z, skMakeBook(LV.depth, 1.5));
    c.flame.visible = false; c.glow.visible = false; c.flag.material.color.setHex(0x3a3a40);
    addRing(c.x, c.y, c.z, 0x8fd68a, 5, 0.9);
    toast('Место зачищено: <b>' + c.name + '</b>.' + (routeUnlocked(c) ? ' Войди в светящееся кольцо: переход на глубину ' + (LV.depth + routeStep(c)) + '.' : ''), '#8fd68a');
    if (LV.clearedN === LV.n) readyAltar();
    saveDirty = true;
  }
  function levelCleared() {
    LV.cleared = true;
    if (LV.depth >= 10 && !S.magnetUnlocked) setTimeout(function(){ try { giveMagnet(); } catch (eMag) {} }, 700); var villageSaved = S.prologueStage === 1 && LV.depth === 1, crystalMission = LV.frontierMission && !crystalFound(crystalIndexAtDepth(LV.depth)), outpostMission = LV.outpostMission && !S.firstOutpost; if (villageSaved) S.prologueStage = 2; if (GAME_MODE !== 'travel') { expeditionState().anchors[LV.depth] = true; metaDepth(LV.depth); } respawnQ = []; buffLevelGift(LV.depth); try { say('clear'); } catch (eS) {}
    var chapterClue=(S.chapter2Stage===1&&LV.depth===15)||(S.chapter2Stage===3&&LV.depth===17);
    if(chapterClue) S.chapter2Stage=LV.depth===15?2:4;
    if(crystalMission) revealFrontierCrystal(); else if(outpostMission) revealOutpost(); else activatePortal(); sfx('portal'); routeUnlockAt(LV.depth);
    var bonus = 60 + 25 * LV.depth;
    setTimeout(function () {
      giveGold(player.x, player.y + 2.6 * heroScale(), player.z, bonus);
      launchOrb(player.x, player.y + 1.5, player.z, genItem(randSlot(), dropPower(LV.depth, LV.n) + 2, { luck: (LV.depth - 1) * 0.12 + 4, minAff: 2 }), 0.2);
      toast(chapterClue ? (LV.depth===15?'<b>Печать дозора найдена!</b> На ней знак Ночного Ключа. Вернись к королю Эдгару.':'<b>Донесение найдено!</b> Путь врага через башню перекрыт. Вернись к королю Эдгару.') : villageSaved ? '<b>Деревня спасена!</b> Вожак повержен. Пролог обороны завершён — забери награду и продолжай путь.' : crystalMission ? '<b>Лагеря очищены!</b> Кристалл проявился у алтаря. Подойди и забери его.' : outpostMission ? '<b>Главарь повержен!</b> Подойди к аванпосту и подними знамя.' : '<b>Босс повержен!</b> Подберите мешки с вещами и идите в портал', '#ffe08a');
      refreshQuest();
    }, 1000);
    saveDirty = true;
    if(chapterClue) saveGame();
  }
  function treasureGoldBase(g) { return 4 + 1.2 * g.lvl + LV.depth * 2.5; }
  function rewardTreasureGoblin(g) {
    if (g.treasureKind === 'gold') {
      spawnGoldDrop(g.x,g.z,treasureGoldBase(g) * 14);
    } else if (g.treasureKind === 'gear') {
      var power = dropPower(LV.depth,g.dropI);
      for (var i = 0; i < 4; i++) {
        var tier = i === 0 ? 2 : rollTier(1.5 + LV.depth * 0.12);
        spawnDrop(g.x,g.z,genItem(randSlot(),power+1,{tier:Math.max(2,tier)}));
      }
    } else {
      gainXp((3 + 1.2 * g.lvl) * 14 * (1 + 0.25 * Math.sqrt(Math.min(LV.depth,20000))));
    }
    addRing(g.x,g.y,g.z,g.treasureStyle.color,3.8,0.6);
    toast(g.treasureStyle.name + ' повержен!',g.treasureStyle.label);
    saveDirty = true;
  }
  function killGoblin(g) {
    if (g.dead) return;
    g.dead = true; g.deadT = 0;
    if (player.target === g) player.target = null;
    if (g.treasureKind) {
      S.kills++;
      sfx('kill');
      rewardTreasureGoblin(g);
      refreshQuest();
      return;
    }
    extDie(g);
    if (g.minion) { S.kills++; sfx('kill'); if (Math.random() < 0.6) spawnGoldDrop(g.x, g.z, 2 + LV.depth); return; }
    var tk2 = g.lvlBoss ? 'уровневый босс' : g.boss ? 'босс' : (g.type || 'гоблин'); S.tele.killT[tk2] = (S.tele.killT[tk2] || 0) + 1;
    S.kills++; gainXp((3 + 1.2 * g.lvl) * (g.boss ? 4 : 1) * g.xpK * (1 + 0.25 * Math.sqrt(Math.min(LV.depth, 20000)))); sfx('kill');
    spawnGoldDrop(g.x, g.z, (4 + 1.2 * g.lvl + LV.depth * 2.5) * (g.boss ? 4 : 1));
    var luck = (LV.depth - 1) * 0.12 + (g.boss ? 3 : 0) + (g.type === 'brute' ? 0.8 : 0);
    dropItem(g, luck, 0);
    var bch = LV.depth === 1 ? 0.3 : 0.1; if (!skCount() && LV.depth === 1) bch = 0.7; if (g.boss) bch = 1; try { if (window.tutBook && window.tutBook()) bch = 1; } catch (eTb) {}
    if (Math.random() < bch) spawnDrop(g.x, g.z, skMakeBook(LV.depth, g.boss ? 2 : (g.type === 'brute' ? 0.8 : 0)));
    if (g.boss) { dropItem(g, luck + 1, 0.3); dropItem(g, luck + 1, 0.55); }
    else if (Math.random() < 0.18) dropItem(g, luck, 0.3);
    if (g.isHut) { g.obs[2] = 0; nav = null; addRing(g.x, g.y, g.z, 0xc08a4a, 5, 0.8); sfx('nova'); toast('Хижина разрушена: гоблины больше не появятся', '#ffcf8a'); }
    if (g.lvlBoss) { if (S.slotMax < 40) spawnDrop(g.x, g.z, skillSlotBook()); spawnDrop(g.x, g.z, bagUpItem()); spawnDrop(g.x, g.z, skMakeBook(LV.depth, 4)); spawnDrop(g.x, g.z, skMakeBook(LV.depth, 2)); levelCleared(); }
    if (g.campElite) { spawnGoldDrop(g.x, g.z, (4 + 1.2 * g.lvl + LV.depth * 3) * 6); dropItem(g, luck + 3, 0.1); dropItem(g, luck + 3, 0.3); if (Math.random() < 0.5) spawnDrop(g.x, g.z, skMakeBook(LV.depth, 2)); if (Math.random() < 0.6) buffBook(undefined, 1); toast('★ Элита поселения повержена!', '#ffd36a'); }
    if (g.dragon) { dragonReward(g); try { artFromDragon(g, g.firstKill); } catch (ea) {} }
    checkCamp(g); refreshQuest();
  }
  function damagePlayer(raw, lvl, pierce, magic) {
    if (S.grace > 0) return;
    if (artImmune()) return; raw *= artDefK();
    if (S.dead || S.inv > 0) return;
    if (S.blk > 0 && Math.random() < S.blk) { raw *= 0.5; floatText(player.x, player.y + 2.6 * heroScale(), player.z, 'блок', '#9ab4d0', 13); }
    var mit = S.armor * (1 - (pierce || 0)) / (S.armor * (1 - (pierce || 0)) + 60 + 12 * (lvl || 1));
    var dmg = Math.max(1, raw * (1 - mit) * (0.9 + Math.random() * 0.2) * (magic && S.mdef ? 1 - S.mdef / 100 : 1));
    if (S.shield > 0) { var ab = Math.min(S.shield, dmg); S.shield -= ab; dmg -= ab; if (S.shield <= 0) S.shieldT = 0; floatText(player.x, player.y + 2.2 * heroScale(), player.z, '🛡' + Math.round(ab), '#7db4ff', 14); if (dmg <= 0.5) return; }
    S.hp -= dmg; S.sinceHit = 0; hurtT = 0.35; hurtEl.style.opacity = 1; sfx('hurt'); try { heroHurt(); } catch (eS) {}
    floatText(player.x, player.y + 2.2 * heroScale(), player.z, '-' + Math.round(dmg), '#ff5a4a', 16);
    if (S.hp <= 0 && S.reviveF > 0) { S.hp = S.maxHp * S.reviveF; S.reviveF = 0; S.inv = 3; addRing(player.x, player.y, player.z, 0xffb04a, 6, 1.0); sfx('level'); toast('<b>Феникс воскресил вас!</b>', '#ffb04a'); return; }
    if (S.hp <= 0) { try { say('die'); } catch (eS) {} S.hp = 0; S.dead = true; S.deadT = 3.2; S.tele.deaths++; if (S.tele.deathLog.length < 60) S.tele.deathLog.push({ d: LV.depth, lvl: S.level, t: Math.round(S.tele.play) }); player.dest = null; player.target = null; goblins.forEach(function(g){if(!g.dead&&!g.isHut){g.state='return';g.pth=null;g.pathCd=0;g.stuck=0;g.stuckTot=0;}}); renderDeathChoices(); $('death').hidden = false; }
  }
  function revive() {
    S.dead = false; S.deadT = 0; pg.rotation.z = 0; $('death').hidden = true; derive(); S.hp = S.maxHp; S.mp = S.maxMp;
    player.x = HERO0.x; player.z = HERO0.z; player.y = H(HERO0.x, HERO0.z);
    goblins.forEach(function (g) { if (!g.dead) g.state = 'return'; });
  }

  function renderDeathChoices() {
    var box = $('deathChoices'), steps = [5,10,25,50].filter(function(n){return LV && LV.depth-n>=1;});
    box.innerHTML = '<button type="button" class="btn go" data-death="camp">Вернуться к костру · глубина '+(LV?LV.depth:1)+'</button>' +
      (steps.length ? '<small>Или отступить на меньшую глубину:</small><div class="deathSteps">' + steps.map(function(n){return '<button type="button" class="btn" data-death="retreat" data-step="'+n+'">−'+n+' → '+(LV.depth-n)+'</button>';}).join('') + '</div>' : '');
  }
  $('deathChoices').addEventListener('click', function(e){
    var b=e.target.closest('[data-death]'); if(!b||!S.dead||transitioning)return;
    if(b.dataset.death==='camp'){revive();S.inv=3;return;}
    var step=+b.dataset.step, dest=LV.depth-step;
    if([5,10,25,50].indexOf(step)<0||dest<1)return;
    revive(); S.inv=3; player.dest=null; player.target=null; player.pending=null;
    saveGame(); startLevel(dest,false);
  });

  /* ---- умения и атака ---- */
  var wv = new THREE.Vector3();
  function fireBolt(g) {
    var arrow = usingWayfarer() && S.wt === 3, sp;
    if (arrow) {
      sp = new THREE.Group(); sp.name = 'ArrowProjectile';
      var shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.72, 5), new THREE.MeshStandardMaterial({ color: 0x8b6238, roughness: 0.8 })); shaft.rotation.z = Math.PI / 2; sp.add(shaft);
      var tip = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.14, 5), new THREE.MeshStandardMaterial({ color: 0xb9bec4, metalness: 0.65, roughness: 0.32 })); tip.rotation.z = -Math.PI / 2; tip.position.x = 0.41; sp.add(tip);
      var featherMat = new THREE.MeshStandardMaterial({ color: 0x9b3730, roughness: 0.85 });
      for (var fi = 0; fi < 2; fi++) { var feather = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.012, 0.055), featherMat); feather.position.set(-0.31, 0, fi ? 0.025 : -0.025); sp.add(feather); }
      if (knightBowHand) { knightBowHand.updateWorldMatrix(true, false); knightBowHand.getWorldPosition(wv); wv.y -= 0.04; wv.z += 0.1; }
      else wv.set(player.x, player.y + 1.35, player.z);
    } else {
      var bowShot = S.wt === 3;
      sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: bowShot ? 0xf0e0b0 : (S.wt === 5 ? 0xff9ad0 : LOOKS.mage[S.look].glow), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      sp.scale.set(bowShot ? 0.55 : 0.9, bowShot ? 0.55 : 0.9, 1);
      if (heroTip && !bowShot) heroTip.getWorldPosition(wv); else wv.set(player.x, player.y + 1.6, player.z);
    }
    sp.position.copy(wv); scene.add(sp);
    bolts.push({ sp: sp, sx: wv.x, sy: wv.y, sz: wv.z, g: g, t: 0, dur: arrow ? 0.24 : 0.2, arrow: arrow });
  }
  function removeBolt(b) {
    scene.remove(b.sp);
    b.sp.traverse(function (o) {
      if (o.isMesh && o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
  }
  function updateBolts(dt) {
    for (var i = bolts.length - 1; i >= 0; i--) {
      var b = bolts[i]; b.t += dt; var k = Math.min(1, b.t / b.dur);
      var tx = b.g.x, ty = b.g.y + 1.1, tz = b.g.z;
      b.sp.position.set(lerp(b.sx, tx, k), lerp(b.sy, ty, k), lerp(b.sz, tz, k));
      if (b.arrow) { b.sp.lookAt(tx, ty, tz); b.sp.rotateY(-Math.PI / 2); }
      if (k >= 1) { removeBolt(b); bolts.splice(i, 1); }
    }
  }
  var ATK_RANGE = 2.3;
  function atkCast() { return S.path === 'mage' || S.cls === 'mage' || (S.wtRng || 0) > 0; }
  function atkRng() { return S.wtRng > 0 ? S.wtRng : (S.path === 'mage' || S.cls === 'mage' ? 8.5 : 0); }
  function attackRange(tg) { var r = atkRng(); return r > 0 ? r : (ATK_RANGE * tg.baseScale * 0.8 + 0.5 + (heroScale() - 1) * 1.4) * (S.wtRm || 1); }
  var pendingKnightHits = [];
  function resolveKnightHits(dt) {
    for (var i = pendingKnightHits.length - 1; i >= 0; i--) {
      var h = pendingKnightHits[i]; h.t -= dt;
      if (h.t > 0) continue;
      if (!h.g.dead) {
        hitGoblin(h.g, h.d, h.c, true);
        if (h.m === 2) { var l = foesIn(h.g.x, h.g.z, 3).filter(function (q) { return q !== h.g; }); if (l.length) hitGoblin(l[0], h.d * 0.6, false, true); }
        else if (h.m === 3) { foesIn(player.x, player.z, 2.8).forEach(function (q) { if (q !== h.g) hitGoblin(q, h.d * 0.6, false, true); }); addRing(player.x, player.y, player.z, 0xffd27a, 2.6, 0.3); }
      }
      pendingKnightHits.splice(i, 1);
    }
  }
  function doAttack(g) {
    sfxInit(); var cast = atkCast(), mage = S.path === 'mage' || S.cls === 'mage';
    player.atkCd = ((S.wtCd || 0.6) * (mage && !(S.wtRng > 0) ? 1.25 : 1)) / (S.rage > 0 ? 1.35 : 1); player.swing = cast ? 0.3 : Math.min(0.28, player.atkCd * 0.8); player.swingMax = player.swing; sfx('swing'); player.hand = S.dualOn ? ((player.hand | 0) ^ 1) : 0;
    var crit = Math.random() < S.crit / 100, d = playerDmg() * (crit ? 2 : 1);
    if (cast) fireBolt(g);
    var delayed = usingWayfarer() && (!cast || S.wt === 3);
    if (delayed) pendingKnightHits.push({ g: g, d: d, c: crit, m: S.wtMartial, t: S.wt === 3 ? 0.24 : 0.18 });
    else hitGoblin(g, d, crit, true);
    var m = S.wtMartial;
    if (!delayed) {
      if (m === 2) { var l = foesIn(g.x, g.z, 3).filter(function (q) { return q !== g; }); if (l.length) hitGoblin(l[0], d * 0.6, false, true); }
      else if (m === 3) { foesIn(player.x, player.z, 2.8).forEach(function (q) { if (q !== g) hitGoblin(q, d * 0.6, false, true); }); addRing(player.x, player.y, player.z, 0xffd27a, 2.6, 0.3); }
    }
  }


// ===== music =====
// Процедурная музыка.
  /* ================= МУЗЫКА: 10 непохожих процедурных треков ================= */
  var GEN_NAMES = ['Рассветная дымка', 'Шёпот сосен', 'Лунная колыбельная', 'Капли на листьях', 'Тихая пристань', 'Медовый полдень', 'Снежная тишина', 'Бумажные фонарики', 'Вечерний прибой', 'Тропа светлячков', 'Туман над озером', 'Старый маяк', 'Дальний костёр', 'Жемчужный залив', 'Колокольчики ветра', 'Лесная опушка', 'Сонный городок', 'Тёплый дождь', 'Янтарный закат', 'Серебряная роща', 'Мечты у камина', 'Облака над холмами', 'Ночной сад', 'Путь домой', 'Зимняя звезда', 'Утренний чай', 'Песня ручья', 'Тихие волны', 'Малиновый вечер', 'Последний свет'];
  function makeEngine(ctx) {
    var bus = ctx.createGain(), comp = ctx.createDynamicsCompressor(), echoIn = ctx.createGain(), echoDl = ctx.createDelay(2), echoFb = ctx.createGain(), echoLp = ctx.createBiquadFilter();
    comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = 0.01; comp.release.value = 0.25;
    var master = ctx.createBiquadFilter(); master.type = 'lowpass'; master.frequency.value = 3400; master.Q.value = 0.4;
    bus.connect(master); master.connect(comp); comp.connect(ctx.destination);
    echoLp.type = 'lowpass'; echoLp.frequency.value = 3200; echoFb.gain.value = 0.38; echoDl.delayTime.value = 0.3;
    echoIn.connect(echoDl); echoDl.connect(echoLp); echoLp.connect(echoFb); echoFb.connect(echoDl); echoLp.connect(bus);
    var dist = ctx.createWaveShaper(), curve = new Float32Array(1024), k;
    for (k = 0; k < 1024; k++) { var xx = k / 512 - 1; curve[k] = Math.tanh(xx * 6) * 0.9; }
    dist.curve = curve; dist.oversample = '2x'; var dg = ctx.createGain(); dg.gain.value = 0.45; dist.connect(dg); dg.connect(bus);
    var nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), nd = nb.getChannelData(0);
    for (k = 0; k < nd.length; k++) nd[k] = Math.random() * 2 - 1;
    var rs = 1;
    function rnd() { rs = (rs * 1664525 + 1013904223) >>> 0; return rs / 4294967296; }
    function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }

    function osc(type, f, t, d, v, o) {
      o = o || {};
      var os = ctx.createOscillator(), g = ctx.createGain(), node = os, a = o.a || 0.005, r = o.r || 0.06, fl;
      if (type === 'square' || type === 'sawtooth') { v *= 0.7; if (!o.lp) o.lp = 2200; }
      os.type = type; os.frequency.setValueAtTime(f, t);
      if (o.to) os.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + (o.gd || d));
      if (o.det) os.detune.value = o.det;
      if (o.vib) { var lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = o.vib[0]; lg.gain.value = o.vib[1]; lfo.connect(lg); lg.connect(os.detune); lfo.start(t); lfo.stop(t + d + r + 0.05); }
      if (o.lp) { fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = o.q || 0.7; fl.frequency.setValueAtTime(o.lp, t); if (o.lpTo) fl.frequency.exponentialRampToValueAtTime(o.lpTo, t + d); os.connect(fl); node = fl; }
      if (o.hp) { var hf = ctx.createBiquadFilter(); hf.type = 'highpass'; hf.frequency.value = o.hp; node.connect(hf); node = hf; }
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a);
      if (o.sus) { g.gain.linearRampToValueAtTime(v * o.sus, Math.max(t + a + 0.01, t + d)); g.gain.linearRampToValueAtTime(0.0001, t + d + r); }
      else g.gain.exponentialRampToValueAtTime(0.0001, t + d + r * 0.5);
      node.connect(g); g.connect(o.dist ? dist : bus);
      if (o.echo) { var sg = ctx.createGain(); sg.gain.value = o.echo; g.connect(sg); sg.connect(echoIn); }
      os.start(t); os.stop(t + d + r + 0.05);
    }
    function noise(t, d, v, o) {
      o = o || {};
      var src = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = nb; fl.type = o.type || 'highpass'; fl.frequency.setValueAtTime(o.f || 6000, t); if (o.fTo) fl.frequency.exponentialRampToValueAtTime(o.fTo, t + d); fl.Q.value = o.q || 0.7;
      if (o.rise) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + d * 0.95); g.gain.linearRampToValueAtTime(0.0001, t + d); }
      else { g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); }
      src.connect(fl); fl.connect(g); g.connect(bus);
      if (o.echo) { var sg = ctx.createGain(); sg.gain.value = o.echo; g.connect(sg); sg.connect(echoIn); }
      src.start(t, rnd() * 1.5); src.stop(t + d + 0.05);
    }
    function kick(t, v, f0) { osc('sine', f0 || 150, t, 0.2, v, { to: 42, gd: 0.13, r: 0.1 }); noise(t, 0.02, v * 0.25, { f: 3000 }); }
    function snare(t, v) { noise(t, 0.16, v, { type: 'bandpass', f: 1900, q: 0.8 }); osc('triangle', 190, t, 0.1, v * 0.6, { to: 120 }); }
    function clap(t, v) { [0, 0.012, 0.026].forEach(function (dt) { noise(t + dt, 0.09, v, { type: 'bandpass', f: 1300, q: 1.2 }); }); }
    function hat(t, v, open) { noise(t, open ? 0.2 : 0.045, v, { f: 7500 }); }
    function bell(f, t, d, v, e) { osc('sine', f, t, d, v, { echo: e, r: 0.2 }); osc('sine', f * 2.76, t, d * 0.4, v * 0.35, { r: 0.1 }); osc('sine', f * 5.4, t, d * 0.18, v * 0.12, { r: 0.05 }); }
    function box(f, t, d, v, e) { osc('sine', f, t, d, v, { echo: e }); osc('sine', f * 2, t, d * 0.6, v * 0.3); osc('sine', f * 4, t, d * 0.25, v * 0.1); }
    function phrase(pats, bar, i, fn) { var p = pats[bar % pats.length]; if (!p) return; for (var j = 0; j < p.length; j++) if (p[j][0] === i) fn(p[j][1], p[j][2]); }

    /* ---- мягкие мелодичные треки (пентатоника, арфа, колокольчики, пады) ---- */
    function inst(kind, fr, t, d, v, e) {
      if (kind === 'box') box(fr, t, d, v, e);
      else if (kind === 'bell') bell(fr, t, d, v * 0.8, e);
      else if (kind === 'kal') { osc('sine', fr, t, d * 0.55, v, { a: 0.003, r: 0.1, echo: e }); osc('sine', fr * 4.02, t, 0.06, v * 0.25, { a: 0.002, r: 0.03 }); }
      else if (kind === 'piano') { osc('triangle', fr, t, d, v, { a: 0.004, lp: 2600, r: 0.3, echo: e }); osc('sine', fr * 2, t, d * 0.6, v * 0.3, { r: 0.1 }); osc('sine', fr * 3, t, d * 0.3, v * 0.1, { r: 0.05 }); }
      else if (kind === 'pluck') { osc('triangle', fr, t, d * 0.8, v, { a: 0.004, lp: 2400, lpTo: 900, r: 0.15, echo: e }); osc('sine', fr * 2, t, d * 0.4, v * 0.2, { r: 0.05 }); }
      else { osc('triangle', fr, t, d, v, { lp: 3400, r: 0.25, echo: e }); osc('sine', fr * 2, t, d * 0.5, v * 0.25, { r: 0.1 }); }
    }
    function gentle(sp) {
      var spb = sp.spb || 16;
      return {
        name: sp.name, bpm: sp.bpm, spb: spb, bars: 8, echo: sp.echo || 0.75, swing: sp.swing || 0, mel: null,
        init: function () {
          var SCN = sp.sc.length, d = 2, A = [], b, k, T = spb === 12 ? [[0, 4, 8], [0, 3, 6, 9], [0, 6], [0, 4, 6, 8], [0, 3, 6, 8]] : [[0, 4, 8, 12], [0, 6, 8, 12], [0, 3, 6, 8, 12], [2, 6, 8, 12], [0, 4, 6, 8, 14], [0, 8], [0, 4, 8, 10, 12]];
          for (b = 0; b < 4; b++) {
            var tpl = T[Math.floor(rnd() * T.length)], bar = [];
            for (k = 0; k < tpl.length; k++) { d = Math.max(0, Math.min(SCN - 1, d + [-2, -1, -1, 0, 1, 1, 2][Math.floor(rnd() * 7)])); bar.push([tpl[k], d, (tpl[k + 1] !== undefined ? tpl[k + 1] : spb) - tpl[k]]); }
            if (b === 3) bar[bar.length - 1][1] = [0, 2, 4][Math.floor(rnd() * 3)];
            A.push(bar);
          }
          this.mel = A.concat(A.map(function (bar, bi) { return bar.map(function (n) { var dd = bi === 1 || bi === 2 ? Math.min(SCN - 1, n[1] + 1) : n[1]; return [n[0], dd, n[2]]; }); }));
        },
        step: function (i, t, sd, bar) {
          var ch = sp.prog[bar % sp.prog.length], v = (sp.vol || 1) * 1.6;
          if (i === 0) {
            ch.forEach(function (n, kk) { osc('triangle', mtof(n + 12), t, sd * spb * 0.98, 0.02 * v, { a: 0.7, r: 1.0, sus: 0.7, lp: 1600, det: kk * 5 - 5, echo: 0.25 }); });
            osc('sine', mtof(ch[0] - 12), t, sd * spb * 0.55, 0.1 * v, { a: 0.03, r: 0.35 });
          }
          if (i === spb / 2 && sp.bass2) osc('sine', mtof(ch[0] - 12 + 7), t, sd * spb * 0.3, 0.06 * v, { a: 0.03, r: 0.25 });
          if (sp.arp && i % sp.arp === 0) { var ord = sp.order || [0, 1, 2, 1], nn = ch[ord[(i / sp.arp) % ord.length] % ch.length] + (sp.oct || 12); inst(sp.arpK || sp.k, mtof(nn), t, sd * sp.arp * 1.8, 0.028 * v, 0.4); }
          if (!(sp.sparse && bar % 2 === 1)) {
            var m = this.mel[bar % 8];
            for (var q = 0; q < m.length; q++) if (m[q][0] === i) inst(sp.k, mtof(sp.sc[m[q][1]]), t, sd * m[q][2] * 0.95, 0.05 * v, 0.55);
          }
          if (sp.perc >= 1 && i % 2 === 0) hat(t, 0.006, false);
          if (sp.perc >= 2 && (i === 0 || i === spb / 2)) kick(t, 0.07, 110);
          if (sp.perc >= 2 && i === spb / 4 * 3) noise(t, 0.05, 0.012, { type: 'bandpass', f: 2200, q: 1 });
        }
      };
    }
    var GENTLE = [
      { name: 'Утро на лугу', bpm: 84, k: 'harp', arp: 2, order: [0, 1, 2, 1, 2, 1, 0, 1], prog: [[48, 55, 64], [45, 52, 60], [41, 48, 57], [43, 50, 59]], sc: [72, 74, 76, 79, 81, 84, 86, 88], perc: 0 },
      { name: 'Лунная гавань', bpm: 72, k: 'box', arp: 4, arpK: 'harp', prog: [[45, 52, 57], [41, 48, 57], [48, 55, 64], [43, 50, 59]], sc: [69, 72, 74, 76, 79, 81, 84, 86], perc: 0, echo: 1.5, sparse: true },
      { name: 'Тихий ручей', bpm: 92, k: 'harp', arp: 1, order: [0, 1, 2, 1], vol: 0.9, prog: [[50, 57, 66], [47, 54, 62], [43, 50, 59], [45, 52, 61]], sc: [74, 76, 78, 81, 83, 86, 88, 90], perc: 0, echo: 0.375 },
      { name: 'Светлячки', bpm: 100, k: 'kal', arp: 2, order: [0, 2, 1, 2], prog: [[43, 50, 59], [40, 47, 55], [48, 55, 64], [50, 57, 66]], sc: [67, 69, 71, 74, 76, 79, 81, 83], perc: 1, echo: 0.375 },
      { name: 'Домашний очаг', bpm: 96, spb: 12, k: 'pluck', arp: 2, order: [0, 1, 2], prog: [[41, 48, 57], [38, 45, 53], [46, 53, 62], [48, 55, 64]], sc: [65, 67, 69, 72, 74, 77, 79, 81], perc: 0, bass2: true },
      { name: 'Звёздная дорога', bpm: 68, k: 'bell', arp: 4, arpK: 'box', prog: [[48, 55, 59], [50, 57, 66], [45, 52, 60], [43, 50, 59]], sc: [72, 74, 76, 79, 83, 84, 86, 88], perc: 0, echo: 1.5, sparse: true },
      { name: 'Осенний сад', bpm: 80, k: 'piano', arp: 2, order: [0, 1, 2, 1], prog: [[50, 57, 65], [46, 53, 62], [41, 48, 57], [48, 55, 64]], sc: [62, 65, 67, 69, 72, 74, 77, 79], perc: 0, bass2: true },
      { name: 'Облачный остров', bpm: 76, k: 'bell', arp: 4, arpK: 'harp', vol: 0.9, prog: [[50, 57, 64], [43, 50, 57], [45, 52, 59], [48, 55, 62]], sc: [74, 76, 78, 81, 83, 86, 88, 90], perc: 0, echo: 1.5, sparse: true },
      { name: 'Путь странника', bpm: 96, k: 'pluck', arp: 2, order: [0, 2, 1, 2], prog: [[45, 52, 61], [43, 50, 59], [50, 57, 62], [45, 52, 61]], sc: [69, 71, 73, 76, 78, 81, 83, 85], perc: 2, bass2: true },
      { name: 'Тёплый вечер', bpm: 82, k: 'piano', arp: 3, order: [0, 1, 2, 3], arpK: 'piano', prog: [[51, 58, 62, 67], [48, 55, 58, 63], [44, 51, 55, 60], [46, 53, 56, 62]], sc: [63, 65, 67, 70, 72, 75, 77, 79], perc: 2, swing: 0.12, echo: 0.75 }
    ];


    /* 30 процедурных расслабляющих мелодий: разные лады, прогрессии, инструменты и темп */
    var GEN_MODES = [[0, 2, 4, 5, 7, 9, 11], [0, 2, 3, 5, 7, 9, 10], [0, 2, 4, 6, 7, 9, 11], [0, 2, 3, 5, 7, 8, 10], [0, 2, 4, 5, 7, 9, 10]];
    var GEN_PROG = [[0, 5, 3, 4], [0, 3, 5, 4], [0, 4, 5, 3], [5, 3, 0, 4], [0, 2, 3, 4], [3, 0, 4, 5], [0, 5, 1, 4], [0, 3, 0, 4]];
    var GEN_K = ['harp', 'box', 'kal', 'pluck', 'bell', 'piano'];
    function genSpecs() {
      var out = [], i, seed = 7;
      function r() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
      for (i = 0; i < 30; i++) {
        var mode = GEN_MODES[Math.floor(r() * GEN_MODES.length)], root = 41 + Math.floor(r() * 9), pr = GEN_PROG[Math.floor(r() * GEN_PROG.length)], k = GEN_K[Math.floor(r() * GEN_K.length)];
        function deg(d, oct) { return root + oct + mode[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7); }
        var prog = pr.map(function (d) { return [deg(d, 0), deg(d + 2, 0), deg(d + 4, 0)]; });
        var sc = [0, 1, 2, 3, 4, 5, 6, 7].map(function (d) { return deg(d + 1, 24); });
        var sp = { name: GEN_NAMES[i], bpm: 64 + Math.floor(r() * 38), k: k, prog: prog, sc: sc, perc: r() < 0.55 ? 0 : (r() < 0.6 ? 1 : 2), echo: r() < 0.5 ? 0.75 : 1.5, sparse: r() < 0.35, bass2: r() < 0.5, vol: 0.9 + r() * 0.15 };
        if (r() < 0.6) { sp.arp = [2, 2, 4, 1][Math.floor(r() * 4)]; sp.order = [[0, 1, 2, 1], [0, 2, 1, 2], [0, 1, 2]][Math.floor(r() * 3)]; if (r() < 0.4) sp.arpK = GEN_K[Math.floor(r() * GEN_K.length)]; }
        if (r() < 0.25) sp.spb = 12;
        out.push(sp);
      }
      return out;
    }

    var TRACKS = [
      /* 1. Закат над островом: тёплая пентатоника, пад и мягкие щипки */
      { name: 'Закат над островом', bpm: 76, spb: 16, bars: 8, echo: 0.75,
        step: function (i, t, sd, bar) {
          var CH = [[57, 61, 64], [54, 57, 61], [50, 54, 57], [52, 56, 59]], ch = CH[bar % 4], SC = [69, 71, 73, 76, 78, 81];
          if (i === 0) { ch.forEach(function (n, kk) { osc('triangle', mtof(n + 12), t, sd * 15, 0.04, { a: 0.7, r: 1.2, sus: 0.6, lp: 1700, echo: 0.3, det: kk * 4 - 4 }); }); osc('sine', mtof(ch[0] - 12), t, sd * 7, 0.11, { a: 0.05, r: 0.4 }); }
          if (i === 8) osc('sine', mtof(ch[0] - 12), t, sd * 6, 0.09, { a: 0.05, r: 0.4 });
          if (i % 2 === 0) { var idx = [0, 1, 2, 1, 2, 1, 0, 1][(i / 2) % 8]; osc('triangle', mtof(ch[idx] + 24), t, sd * 3, 0.03, { lp: 3000, echo: 0.5 }); }
          phrase([[[0, 3, 4], [6, 2, 2], [8, 1, 4]], [[0, 0, 4], [4, 1, 2], [6, 2, 6]], [[0, 4, 4], [6, 3, 2], [8, 2, 4]], [[0, 1, 8], [10, 0, 4]],
            [[0, 3, 3], [4, 4, 2], [6, 5, 6]], [[0, 4, 4], [6, 3, 2], [8, 2, 4]], [[0, 2, 4], [6, 1, 2], [8, 0, 4]], [[0, 1, 10]]], bar, i, function (dg, len) {
            var f = mtof(SC[dg]); osc('sine', f, t, sd * len * 0.9, 0.05, { a: 0.02, r: 0.25, echo: 0.5, lp: 2600 }); osc('triangle', f, t, sd * len * 0.7, 0.015, { a: 0.03 });
          });
        } },
      /* 3. Хрустальные своды: лидийский колокольчик, дрожащий пад, эхо */
      { name: 'Хрустальные своды', bpm: 88, spb: 16, bars: 8, echo: 0.75, pat: null,
        init: function () { this.pat = []; for (var b = 0; b < 8; b++) { var row = []; for (var s = 0; s < 16; s++) row.push(s % 4 === 0 ? Math.floor(rnd() * 8) : rnd() < 0.34 ? Math.floor(rnd() * 8) : -1); this.pat.push(row); } },
        step: function (i, t, sd, bar) {
          var CH = [[64, 68, 71, 75], [69, 73, 76, 80], [61, 64, 68, 71], [59, 63, 66, 71]], ch = CH[Math.floor(bar / 2) % 4], SC = [76, 78, 80, 82, 83, 85, 87, 88];
          if (bar % 2 === 0 && i === 0) {
            ch.forEach(function (n, kk) { [-9, 9].forEach(function (dt) { osc('sawtooth', mtof(n), t, sd * 30, 0.012, { a: 1.6, r: 2, sus: 0.8, lp: 800, lpTo: 1400, det: dt + kk * 2, echo: 0.3 }); }); });
            osc('sine', mtof(ch[0] - 24), t, sd * 31, 0.1, { a: 0.8, r: 1.5, sus: 0.8 });
          }
          var n = this.pat[bar % 8][i]; if (n >= 0) bell(mtof(SC[n]), t, 1.0, 0.03, 0.7);
          if (bar % 4 === 3 && i === 8) noise(t, 1.2, 0.012, { f: 6000, fTo: 12000, rise: true, echo: 0.4 });
        } },
      /* 4. Споровый грот: прыгучий фанк со свингом */
      { name: 'Споровый грот', bpm: 122, spb: 16, bars: 8, echo: 0.375, swing: 0.14,
        step: function (i, t, sd, bar) {
          var RT = [36, 33, 41, 43], r = RT[bar % 4], SC = [72, 74, 76, 79, 81], CHD = [[60, 64, 67], [57, 60, 64], [60, 65, 69], [62, 67, 71]];
          if (i === 0 || i === 6 || i === 8 || i === 11) kick(t, 0.17);
          if (i === 4 || i === 12) { snare(t, 0.08); }
          hat(t, i % 2 ? 0.014 : 0.008, i === 14);
          var bp = { 0: 0, 3: 12, 6: 0, 8: 7, 11: 12, 14: 5 }; if (bp[i] !== undefined) osc('square', mtof(r + bp[i]), t, sd * 1.6, 0.075, { lp: 760, a: 0.004, r: 0.03 });
          if (i === 0 || i === 8) CHD[bar % 4].forEach(function (n) { osc('triangle', mtof(n), t, sd * 2.4, 0.03, { lp: 2200, a: 0.004 }); });
          phrase([[[2, 0, 2], [6, 2, 2], [10, 3, 2], [14, 2, 2]], [[0, 4, 2], [4, 3, 2], [8, 2, 3], [12, 0, 2]], [[2, 2, 2], [6, 3, 2], [10, 4, 2], [13, 3, 3]], [[0, 3, 2], [3, 2, 2], [6, 1, 2], [8, 0, 6]],
            [[2, 4, 2], [6, 3, 1], [8, 4, 2], [12, 2, 2]], [[0, 3, 3], [4, 2, 2], [8, 1, 2], [12, 0, 4]], [[2, 0, 1], [3, 1, 1], [4, 2, 1], [5, 3, 1], [6, 4, 2], [10, 3, 2]], [[0, 4, 4], [6, 2, 2], [8, 0, 8]]], bar, i, function (dg, len) {
            var f = mtof(SC[dg]); osc('square', f * 0.66, t, sd * len * 0.9, 0.04, { to: f, gd: 0.06, lp: 2400, a: 0.004, r: 0.05 });
          });
          if (i % 2 === 1 && rnd() < 0.12) osc('sine', 1568, t, 0.1, 0.02, { to: 2200, echo: 0.4 });
        } },
      /* 5. Ледяной вальс: три четверти, музыкальная шкатулка */
      { name: 'Ледяной вальс', bpm: 94, spb: 12, bars: 8, echo: 0.75,
        step: function (i, t, sd, bar) {
          var CH = [[47, 54, 59, 62], [43, 50, 55, 59], [40, 47, 52, 55], [42, 49, 54, 58]], ch = CH[bar % 4];
          if (i === 0) { osc('triangle', mtof(ch[0]), t, sd * 3, 0.1, { a: 0.01, r: 0.2, lp: 700 }); ch.forEach(function (n) { osc('sine', mtof(n + 24), t, sd * 11, 0.008, { a: 0.8, r: 1, sus: 0.8, echo: 0.5 }); }); }
          if (i === 4 || i === 8) ch.slice(1).forEach(function (n) { osc('triangle', mtof(n + 12), t, sd * 2, 0.026, { lp: 2400, r: 0.05 }); });
          phrase([[[0, 78, 4], [4, 76, 2], [6, 74, 2], [8, 71, 4]], [[0, 74, 4], [4, 79, 4], [8, 78, 4]], [[0, 76, 4], [4, 79, 2], [6, 78, 2], [8, 76, 4]], [[0, 73, 4], [4, 78, 4], [8, 81, 4]],
            [[0, 83, 4], [4, 81, 2], [6, 78, 2], [8, 74, 4]], [[0, 79, 4], [4, 78, 2], [6, 76, 2], [8, 74, 4]], [[0, 76, 6], [6, 74, 2], [8, 73, 4]], [[0, 71, 4], [4, 73, 4], [8, 74, 2], [10, 73, 2]]], bar, i, function (m, len) {
            box(mtof(m), t, sd * len * 1.4, 0.05, 0.6);
          });
          if (bar % 4 === 0 && i === 0) noise(t, 4.5 * 0.8, 0.012, { type: 'bandpass', f: 500, fTo: 1500, q: 0.6, rise: true, echo: 0.3 });
        } },
      /* 7. Склеп: тёмный эмбиент, сердцебиение, колокола-тритоны */
      { name: 'Склеп забытых', bpm: 52, spb: 16, bars: 8, echo: 1.5,
        step: function (i, t, sd, bar) {
          if (i === 0 && bar % 4 === 0) {
            osc('sawtooth', mtof(36), t, sd * 62, 0.04, { a: 3, r: 3, sus: 1, lp: 220, lpTo: 110 }); osc('sawtooth', mtof(36), t, sd * 62, 0.03, { a: 3, r: 3, sus: 1, lp: 200, det: 14 }); osc('sine', mtof(24), t, sd * 62, 0.09, { a: 2, r: 3, sus: 1 });
          }
          if (i === 0 && bar % 2 === 0) [60, 63, 66, 72].forEach(function (n, kk) { osc('sawtooth', mtof(n), t, sd * 30, 0.008, { a: 3, r: 3, sus: 0.9, lp: 650, det: kk * 5 - 8, echo: 0.4 }); });
          if (i === 0 || i === 3) osc('sine', 54, t, 0.22, i === 0 ? 0.14 : 0.1, { to: 38, r: 0.1 });
          if (i % 4 === 0 && rnd() < 0.24) bell(mtof([72, 75, 78, 66][Math.floor(rnd() * 4)]), t, 2.6, 0.03, 0.85);
          if (bar % 2 === 1 && i === 8) noise(t, 3, 0.014, { type: 'bandpass', f: 900, fTo: 300, q: 1.2, rise: true, echo: 0.6 });
          if (bar === 5 && i === 0) osc('sine', 880, t, 3.5, 0.012, { to: 830, a: 1.2, r: 1.5, sus: 0.8, echo: 0.9, vib: [5, 25] });
        } },
      /* 8. Затонувшие залы: плавающий пад, пузырьки, голос кита */
      { name: 'Затонувшие залы', bpm: 66, spb: 16, bars: 8, echo: 0.75,
        step: function (i, t, sd, bar) {
          var CH = [[50, 57, 60, 64], [43, 50, 55, 59], [48, 55, 59, 62], [45, 52, 57, 60]], ch = CH[bar % 4], SC = [74, 76, 77, 79, 81, 83, 84];
          if (i === 0) {
            ch.forEach(function (n, kk) { [-7, 7].forEach(function (dt) { osc('sawtooth', mtof(n + 12), t, sd * 16, 0.011, { a: 0.9, r: 1.2, sus: 0.9, lp: 600, lpTo: 1500, det: dt + kk, echo: 0.3 }); }); });
            osc('sine', mtof(ch[0] - 12), t, sd * 14, 0.1, { a: 0.3, r: 0.8, sus: 0.8 });
          }
          if (i % 2 === 0 && rnd() < 0.32) { var f = mtof(SC[Math.floor(rnd() * SC.length)]); osc('sine', f, t, 0.22, 0.035, { to: f * 1.35, a: 0.01, r: 0.05, echo: 0.6 }); }
          if (bar % 2 === 0 && i % 4 === 0) osc('triangle', mtof(ch[(i / 4) % 4] + 24), t, sd * 4, 0.018, { echo: 0.6, lp: 2200 });
          if (i === 4 || i === 12) noise(t, 0.3, 0.008, { type: 'bandpass', f: 3000, q: 0.7 });
          if (bar % 8 === 3 && i === 0) osc('sine', 196, t, 5, 0.03, { to: 294, a: 1.5, r: 1.2, sus: 0.7, echo: 0.8, vib: [4, 14] });
        } },
      /* 9. Бездна теней: индастриал, полиритм 3 против 4 */
      { name: 'Бездна теней', bpm: 132, spb: 16, bars: 8, echo: 0.375,
        step: function (i, t, sd, bar) {
          var RT = [33, 33, 34, 33, 33, 36, 34, 33], root = RT[bar % 8], gs = bar * 16 + i;
          if (i % 4 === 0) kick(t, 0.2, 170);
          if (i === 12 || (i === 4 && bar % 2)) { snare(t, 0.09); osc('square', 520, t, 0.06, 0.02, { to: 260 }); }
          osc('sawtooth', mtof(root + (i === 10 || i === 11 ? 1 : 0)), t, sd * 0.8, 0.055, { lp: 240 + (bar % 4) * 60, dist: true, a: 0.003, r: 0.02 });
          if ((i === 2 || i === 7 || i === 11) && rnd() < 0.7) { var ff = 330 * (1 + rnd()); osc('square', ff, t, 0.12, 0.014, { hp: 800, echo: 0.3 }); osc('square', ff * 1.414, t, 0.12, 0.012, { hp: 800 }); }
          if (gs % 3 === 0) osc('square', mtof([57, 60, 63, 66][(gs / 3 | 0) % 4] + 12), t, sd * 1.5, 0.017, { lp: 2400, echo: 0.4 });
          if (bar % 8 === 7 && i === 0) noise(t, sd * 16, 0.03, { f: 2000, fTo: 9000, rise: true });
          if (rnd() < 0.06) noise(t, 0.05, 0.03, { type: 'bandpass', f: 800 + rnd() * 5000, q: 4 });
        } },
      /* 10. Золотое сердце: героический оркестр, литавры, медь */
      { name: 'Золотое сердце', bpm: 140, spb: 16, bars: 8, echo: 0.375,
        step: function (i, t, sd, bar) {
          var CH = [[50, 57, 62], [46, 53, 58], [43, 50, 55], [45, 52, 57], [50, 57, 62], [46, 53, 58], [45, 52, 57], [45, 52, 57]], ch = CH[bar % 8];
          if (i === 0 || i === 6 || i === 8 || i === 14 || (bar % 4 === 3 && (i === 10 || i === 12))) osc('sine', 105, t, 0.4, 0.17, { to: 56, gd: 0.2, r: 0.2 });
          if (i === 4 || i === 12) { snare(t, 0.07); clap(t, 0.035); }
          if (i === 0 && bar % 4 === 0) noise(t, 1.2, 0.025, { f: 5500, echo: 0.3 });
          var ci = [0, 1, 2, 1][i % 4]; osc('sawtooth', mtof(ch[ci] + 12), t, sd * 0.7, 0.02, { lp: 1500, a: 0.003, r: 0.03 });
          if (bar >= 4) osc('sawtooth', mtof(ch[ci] + 24), t, sd * 0.7, 0.012, { lp: 2400, a: 0.003, r: 0.03 });
          if (i === 0) { ch.forEach(function (n) { osc('sawtooth', mtof(n + 12), t, sd * 6, 0.026, { a: 0.02, r: 0.2, sus: 0.7, lp: 2200 }); osc('square', mtof(n), t, sd * 6, 0.015, { a: 0.02, r: 0.2, sus: 0.7, lp: 1400 }); }); osc('sine', mtof(ch[0] - 12), t, sd * 8, 0.1, { r: 0.2 }); }
          if (i === 10) ch.forEach(function (n) { osc('sawtooth', mtof(n + 12), t, sd * 2, 0.02, { lp: 2000 }); });
          if (bar >= 4 && i === 0) ch.forEach(function (n) { osc('triangle', mtof(n + 24), t, sd * 15, 0.014, { a: 0.4, r: 0.8, sus: 0.8, echo: 0.3 }); });
          phrase([null, null, null, null, [[0, 81, 6], [6, 79, 2], [8, 77, 4], [12, 74, 4]], [[0, 77, 6], [6, 79, 2], [8, 82, 4], [12, 81, 4]], [[0, 85, 6], [6, 82, 2], [8, 81, 4], [12, 79, 4]], [[0, 81, 12], [12, 85, 4]]], bar, i, function (m, len) {
            osc('sawtooth', mtof(m), t, sd * len * 0.95, 0.032, { a: 0.02, r: 0.12, sus: 0.8, lp: 3200, vib: [5.5, 14], echo: 0.25 }); osc('triangle', mtof(m), t, sd * len * 0.95, 0.03, { a: 0.02, r: 0.12, sus: 0.8 });
          });
          if (bar === 7 && i === 0) noise(t, sd * 16, 0.03, { f: 1500, fTo: 9000, rise: true });
        } }
    ].concat(GENTLE.concat(genSpecs()).map(gentle));
    return { tracks: TRACKS, bus: bus, echoDl: echoDl, seed: function (s) { rs = s; }, nextT: 0, stepN: 0, cur: 0,
      begin: function (idx, t0) {
        this.cur = idx; this.stepN = 0; this.nextT = t0; rs = 1234 + idx * 77; var tr = TRACKS[idx]; if (tr.init) tr.init();
        echoDl.delayTime.value = Math.min(1.9, 60 / tr.bpm * tr.echo);
      },
      run: function (until) {
        var tr = TRACKS[this.cur], sd = 60 / tr.bpm / 4;
        while (this.nextT < until) {
          var i = this.stepN % tr.spb, bar = Math.floor(this.stepN / tr.spb) % tr.bars;
          tr.step(i, this.nextT + (tr.swing && i % 2 ? tr.swing * sd : 0), sd, bar);
          this.nextT += sd; this.stepN++;
        }
      } };
  }

  var Music = (function () {
    var eng = null, cur = 0, wanted = true, vol = 0.9, timer = null, pendingIdx = null, started = false;
    try { if (localStorage.getItem('sunset-music') === '0') wanted = false; } catch (e) {}
    function label() {
      var tr = eng ? eng.tracks[cur] : null;
      $('trackName').textContent = '♪ ' + (cur + 1) + ' · ' + (tr ? tr.name : MUSIC_NAMES[cur]);
      $('m-tog').setAttribute('aria-pressed', String(wanted)); $('m-tog').innerHTML = wanted ? '&#10074;&#10074;' : '&#9654;'; $('m-tog').setAttribute('aria-label', wanted ? 'Пауза музыки' : 'Играть');
    }
    var MUSIC_NAMES = ['Закат над островом', 'Хрустальные своды', 'Споровый грот', 'Ледяной вальс', 'Склеп забытых', 'Затонувшие залы', 'Бездна теней', 'Золотое сердце', 'Утро на лугу', 'Лунная гавань', 'Тихий ручей', 'Светлячки', 'Домашний очаг', 'Звёздная дорога', 'Осенний сад', 'Облачный остров', 'Путь странника', 'Тёплый вечер'].concat(GEN_NAMES);
    function tick() {
      if (!eng || !wanted || !actx) return;
      var now = actx.currentTime;
      if (eng.nextT < now - 0.25) eng.nextT = now + 0.05;
      eng.run(now + 0.4);
    }
    function setGain(v, ramp) { if (!eng) return; var g = eng.bus.gain, t = actx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(v, t + ramp); }
    function launch(idx) {
      eng.begin(idx, actx.currentTime + 0.1); setGain(wanted ? vol : 0, 0.8);
      if (!timer) timer = setInterval(tick, 45);
    }
    var api = {
      ensure: function () {
        if (!actx) return;
        if (!eng) { eng = makeEngine(actx); eng.bus.gain.value = 0; }
        if (!started) { started = true; launch(pendingIdx !== null ? pendingIdx : cur); pendingIdx = null; }
        label();
      },
      play: function (idx) {
        var n = MUSIC_NAMES.length; cur = ((idx % n) + n) % n;
        if (!eng || !started) { pendingIdx = cur; label(); return; }
        setGain(0, 0.25);
        setTimeout(function () { launch(cur); }, 300);
        label();
      },
      next: function () { api.play(cur + 1); }, prev: function () { api.play(cur - 1); },
      toggle: function () {
        wanted = !wanted; try { localStorage.setItem('sunset-music', wanted ? '1' : '0'); } catch (e) {}
        if (eng && started) { setGain(wanted ? vol : 0, 0.4); if (wanted) { eng.nextT = actx.currentTime + 0.1; } }
        label();
      },
      forDepth: function (d) { api.play((d - 1) % MUSIC_NAMES.length); },
      setVol: function (v) { vol = v; if (eng && started && wanted) setGain(vol, 0.1); },
      info: function () { return { cur: cur, wanted: wanted, started: started }; }
    };
    window.__musicStart = function () { api.ensure(); };
    document.addEventListener('visibilitychange', function () { if (!actx) return; try { if (document.hidden) actx.suspend(); else actx.resume(); } catch (e) {} });
    $('m-next').addEventListener('click', function () { sfxInit(); api.next(); });
    $('m-tog').addEventListener('click', function () { sfxInit(); api.toggle(); });
    label();
    window.__renderTrack = function (idx, seconds, sr) {
      var oc = new OfflineAudioContext(1, Math.floor(seconds * sr), sr), e = makeEngine(oc);
      e.bus.gain.value = vol; e.begin(idx, 0.05); e.run(seconds - 0.1);
      return oc.startRendering().then(function (buf) { return Array.prototype.slice.call(buf.getChannelData(0)); });
    };
    return api;
  })();

// ===== skills =====
// Навыки, книги, применение и развитие. Не меняйте старые ID книг.
  /* ================= НАВЫКИ: 1000 книг, 5 редкостей ================= */
  var SK_RN = ['Обычный', 'Редкий', 'Легендарный', 'Мифический', 'Божественный'];
  var SK_RC = ['#e8e8ee', '#5aa0ff', '#ff8a2a', '#c070ff', '#ffe9a0'];
  var SK_RCI = [0, 1, 4, 5, 6];            // индекс цвета мешка у книги
  var SK_CNT = [400, 300, 180, 90, 30], SK_OFF = [0, 400, 700, 880, 970], SK_TOTAL = 1000, SK_MAX = 30;
  var SK_UPK = [1, 3, 10, 35, 120];
  var SK_EL = [
    { n: 'Сталь', a: ['стальной', 'стальная', 'стальное'], c: 0xdfe6ee },
    { n: 'Огонь', a: ['огненный', 'огненная', 'огненное'], c: 0xff7a2a },
    { n: 'Лёд', a: ['ледяной', 'ледяная', 'ледяное'], c: 0x8fd8ff },
    { n: 'Гроза', a: ['грозовой', 'грозовая', 'грозовое'], c: 0xffe45a },
    { n: 'Яд', a: ['ядовитый', 'ядовитая', 'ядовитое'], c: 0x7aff5a },
    { n: 'Свет', a: ['священный', 'священная', 'священное'], c: 0xfff0b0 },
    { n: 'Тень', a: ['теневой', 'теневая', 'теневое'], c: 0x9a6aff },
    { n: 'Кровь', a: ['кровавый', 'кровавая', 'кровавое'], c: 0xff3a4a },
    { n: 'Природа', a: ['лесной', 'лесная', 'лесное'], c: 0x5ad66a },
    { n: 'Тайна', a: ['тайный', 'тайная', 'тайное'], c: 0xff6ae0 },
    { n: 'Ветер', a: ['ураганный', 'ураганная', 'ураганное'], c: 0xbfeeff },
    { n: 'Камень', a: ['каменный', 'каменная', 'каменное'], c: 0xc9a46a }
  ];
  var SK_EFX = ['Урон на 10% выше', 'Поджигает врагов', 'Замедляет врагов', 'Молния перескакивает на соседа', 'Отравляет врагов', 'Лечит героя от урона', 'Шанс удвоить удар', 'Крадёт здоровье', 'Лечит героя при применении', 'Мана тратится на 35% меньше', 'Отбрасывает врагов', 'Оглушает на миг'];
  // [имя, род, форма, урон×, откат c, мана, a, b]
  var SK_POOL = [[
    ['Рубящий удар', 'm', 'arc', 1.9, 3, 6, 3.4, 1.0], ['Колющий выпад', 'm', 'dash', 1.7, 4, 7, 4.5], ['Круговой взмах', 'm', 'nova', 1.5, 4, 8, 3.6],
    ['Тяжёлый замах', 'm', 'arc', 2.6, 6, 10, 3.2, 0.8], ['Быстрый росчерк', 'm', 'arc', 1.3, 2, 4, 3, 1.2], ['Удар щитом', 'm', 'stun', 1.1, 7, 9, 3, 1.4],
    ['Подсечка', 'f', 'stun', 1.0, 6, 7, 3.2, 1.0], ['Бросок', 'm', 'bolt', 1.9, 3, 6, 13], ['Стрела', 'f', 'bolt', 2.1, 4, 7, 15], ['Искра', 'f', 'bolt', 1.6, 2, 4, 12],
    ['Дротик', 'm', 'bolt', 1.8, 3, 5, 14], ['Камень', 'm', 'bolt', 2.3, 5, 8, 12], ['Луч', 'm', 'beam', 2.0, 5, 9, 9, 1.2], ['Залп', 'm', 'volley', 1.3, 6, 10, 3, 13],
    ['Рой', 'm', 'volley', 1.0, 7, 11, 4, 12], ['Исцеление', 'n', 'heal', 0, 10, 12, 0.22], ['Перевязка', 'f', 'heal', 0, 8, 8, 0.15], ['Родник', 'm', 'regen', 0, 14, 12, 0.30, 6],
    ['Покров', 'm', 'shield', 0, 14, 10, 0.2, 6], ['Закалка', 'f', 'shield', 0, 12, 8, 0.15, 8], ['Бодрость', 'f', 'haste', 0, 16, 10, 6], ['Порыв', 'm', 'haste', 0, 12, 8, 4],
    ['Сосредоточение', 'n', 'mana', 0, 18, 0, 0.35], ['Вспышка', 'f', 'nova', 1.7, 5, 9, 5], ['Волна', 'f', 'nova', 1.4, 6, 9, 6.5], ['Кольцо', 'n', 'nova', 1.2, 3, 6, 4],
    ['Толчок', 'm', 'stun', 1.4, 8, 10, 4, 1.2], ['Рывок', 'm', 'dash', 1.4, 5, 6, 5.5], ['Прыжок', 'm', 'dash', 1.2, 6, 6, 6.5], ['Разряд', 'm', 'chain', 1.5, 5, 9, 2, 6],
    ['Касание', 'n', 'drain', 1.3, 6, 9, 3, 0.35], ['Поглощение', 'n', 'drain', 1.1, 8, 10, 4, 0.5], ['Хлыст', 'm', 'arc', 1.6, 3, 6, 4.4, 0.5], ['Шквал', 'm', 'spin', 0.7, 9, 12, 3.4, 2.0]
  ], [
    ['Разящий клинок', 'm', 'arc', 3.6, 5, 12, 3.8, 1.3], ['Шторм клинков', 'm', 'spin', 1.1, 12, 16, 4, 3], ['Рассекающая волна', 'f', 'beam', 4.2, 8, 14, 12, 1.8],
    ['Пронзающий луч', 'm', 'beam', 3.8, 7, 13, 14, 1.2], ['Цепная молния', 'f', 'chain', 3.2, 9, 15, 4, 7], ['Дождь стрел', 'm', 'volley', 2.2, 10, 16, 6, 15],
    ['Метеорит', 'm', 'meteor', 5.5, 12, 18, 1, 3.2], ['Падающая звезда', 'f', 'meteor', 3.6, 11, 17, 2, 2.8], ['Огненный столп', 'm', 'zone', 1.6, 12, 16, 3.2, 4],
    ['Кольцо силы', 'n', 'nova', 3.4, 9, 14, 7], ['Сокрушение', 'n', 'stun', 2.6, 12, 16, 5, 1.8], ['Землетрясение', 'n', 'zone', 1.3, 14, 18, 5, 5],
    ['Вампиризм', 'm', 'drain', 2.8, 10, 15, 6, 0.5], ['Кража жизни', 'f', 'drain', 2.4, 9, 14, 5, 0.65], ['Каменная кожа', 'f', 'shield', 0, 18, 14, 0.35, 10],
    ['Барьер', 'm', 'shield', 0, 20, 16, 0.5, 8], ['Ускорение', 'n', 'haste', 0, 20, 14, 9], ['Берсерк', 'm', 'might', 0, 22, 16, 0.5, 9], ['Ярость', 'f', 'might', 0, 18, 14, 0.35, 8],
    ['Исцеляющий свет', 'm', 'heal', 0, 16, 18, 0.45], ['Живая вода', 'f', 'regen', 0, 18, 16, 0.6, 8], ['Казнь', 'f', 'execute', 5, 12, 16, 0.3, 10], ['Расправа', 'f', 'execute', 4, 10, 14, 0.25, 12],
    ['Клеймо', 'n', 'bolt', 5.2, 8, 13, 16], ['Призрачный шаг', 'm', 'dash', 3, 8, 12, 7]
  ], [
    ['Клинок рассвета', 'm', 'arc', 8, 8, 22, 4.5, 1.6], ['Небесный меч', 'm', 'beam', 9, 10, 24, 16, 2.2], ['Падение звёзд', 'n', 'meteor', 6, 18, 30, 4, 3.4],
    ['Громовой удар', 'm', 'chain', 6.5, 14, 26, 6, 8], ['Бездна', 'f', 'zone', 3, 20, 30, 6, 6], ['Вихрь лезвий', 'm', 'spin', 2.2, 16, 28, 5, 3.5],
    ['Пожиратель душ', 'm', 'drain', 7, 16, 28, 8, 0.6], ['Дыхание дракона', 'n', 'beam', 11, 14, 30, 13, 3], ['Несокрушимость', 'f', 'shield', 0, 26, 26, 0.8, 12],
    ['Гнев предков', 'm', 'might', 0, 30, 26, 0.9, 12], ['Жизнь леса', 'f', 'regen', 0, 26, 28, 0.9, 10], ['Казнь титана', 'f', 'execute', 10, 18, 28, 0.4, 14],
    ['Ураган', 'm', 'spin', 2.6, 18, 30, 6, 3], ['Цепь гроз', 'f', 'chain', 5.5, 16, 28, 9, 9], ['Расплата', 'f', 'nova', 9, 14, 28, 9]
  ], [
    ['Дождь метеоров', 'm', 'meteor', 7, 35, 38, 8, 3.2], ['Гнев титанов', 'm', 'nova', 18, 40, 40, 12], ['Лик смерти', 'm', 'execute', 16, 40, 42, 0.5, 16],
    ['Клинок вечности', 'm', 'arc', 22, 30, 36, 6, 2.2], ['Бессмертие', 'n', 'invuln', 0, 70, 40, 6], ['Шторм душ', 'm', 'spin', 4.5, 40, 40, 7, 5],
    ['Прозрение', 'n', 'buff', 0, 60, 36, 12], ['Хор небес', 'm', 'heal', 0, 60, 44, 1.0], ['Река молний', 'f', 'chain', 10, 34, 38, 14, 10], ['Кара небесная', 'f', 'beam', 26, 36, 42, 22, 3]
  ], [
    ['Призыв Бога', 'm', 'wipe', 0, 150, 0, 1.0], ['Суд Небес', 'm', 'wipe', 0, 110, 0, 0.7], ['Слово Творца', 'm', 'wipe', 0, 90, 0, 0.5],
    ['Гнев Зевса', 'm', 'chain', 20, 70, 0, 25, 12], ['Рагнарёк', 'm', 'meteor', 12, 100, 0, 18, 4], ['Остановка времени', 'n', 'timestop', 0, 120, 0, 8, 999],
    ['Нерушимый Бог', 'm', 'invuln', 0, 120, 0, 12], ['Воскрешение Феникса', 'n', 'revive', 0, 180, 0, 0.8], ['Дыхание Творца', 'n', 'restore', 0, 100, 0, 1.0, 1.0],
    ['Молот Тора', 'm', 'stun', 30, 80, 0, 14, 5], ['Копьё Одина', 'n', 'beam', 60, 60, 0, 30, 3], ['Коса Жнеца', 'f', 'reap', 8, 90, 0, 0.5, 40],
    ['Око Ра', 'n', 'beam', 45, 70, 0, 26, 4], ['Потоп', 'm', 'zone', 6, 90, 0, 12, 8], ['Апокалипсис', 'm', 'nova', 70, 120, 0, 22],
    ['Врата Хаоса', 'n', 'meteor', 9, 80, 0, 12, 5], ['Благословение Богини', 'n', 'buff', 0, 120, 0, 25], ['Звёздная буря', 'f', 'meteor', 14, 90, 0, 25, 3.5],
    ['Клинок Бога', 'm', 'arc', 50, 60, 0, 8, 2.4], ['Песнь Сирены', 'f', 'stun', 2, 100, 0, 30, 6], ['Тень Анубиса', 'f', 'drain', 25, 80, 0, 16, 0.8],
    ['Вечный огонь', 'm', 'zone', 8, 110, 0, 10, 12], ['Крик Титана', 'm', 'stun', 40, 90, 0, 18, 4], ['Сила Олимпа', 'f', 'might', 0, 100, 0, 1.5, 30],
    ['Воля Небес', 'f', 'shield', 0, 100, 0, 2.0, 25], ['Гнев Посейдона', 'm', 'zone', 10, 100, 0, 14, 10], ['Грозовой Престол', 'm', 'chain', 14, 80, 0, 40, 14],
    ['Печать Бога Войны', 'f', 'might', 0, 110, 0, 2.5, 20], ['Свет Первого Дня', 'm', 'drain', 30, 90, 0, 25, 1.0], ['Рука Судьбы', 'f', 'reap', 15, 120, 0, 0.7, 60]
  ]];

  /* ===== НОВЫЙ КАТАЛОГ: 47 навыков. Редкость — ступень (S.skT[id]), а не отдельный навык ===== */
  // [имя, род, форма, стихия(индекс SK_EL), урон×, откат, мана, a, b, мин. редкость книги]
  var SK_CAT = [
    ['Рубящий удар', 'm', 'arc', 0, 1.9, 3, 6, 3.4, 1.0], ['Пылающий клинок', 'm', 'arc', 1, 2.0, 4, 7, 3.4, 1.0], ['Ледяной росчерк', 'm', 'arc', 2, 1.5, 3, 6, 3.6, 1.2], ['Кровавый серп', 'm', 'arc', 7, 1.7, 4, 7, 4.0, 0.9],
    ['Выпад', 'm', 'dash', 0, 1.7, 4, 7, 4.5], ['Грозовой рывок', 'm', 'dash', 3, 1.5, 5, 7, 6], ['Теневой шаг', 'm', 'dash', 6, 1.4, 5, 6, 6.5],
    ['Огненная вспышка', 'f', 'nova', 1, 1.7, 5, 9, 5], ['Морозная волна', 'f', 'nova', 2, 1.4, 6, 9, 6.5], ['Священное кольцо', 'n', 'nova', 5, 1.3, 5, 8, 5.5],
    ['Удар щитом', 'm', 'stun', 11, 1.1, 7, 9, 3, 1.4], ['Громовой толчок', 'm', 'stun', 3, 1.4, 8, 10, 4, 1.2],
    ['Огненный шар', 'm', 'bolt', 1, 2.1, 4, 7, 15], ['Ледяная стрела', 'f', 'bolt', 2, 1.9, 3, 6, 15], ['Ядовитый дротик', 'm', 'bolt', 4, 1.6, 3, 5, 14], ['Теневая стрела', 'f', 'bolt', 6, 2.0, 4, 7, 15],
    ['Луч света', 'm', 'beam', 5, 2.0, 5, 9, 9, 1.2], ['Дыхание дракона', 'n', 'beam', 1, 2.4, 7, 11, 10, 1.6], ['Ледяной луч', 'm', 'beam', 2, 1.8, 5, 9, 10, 1.2],
    ['Дождь стрел', 'm', 'volley', 0, 1.3, 6, 10, 3, 13], ['Ядовитый рой', 'm', 'volley', 4, 1.0, 7, 11, 4, 12], ['Огненный залп', 'm', 'volley', 1, 1.2, 7, 11, 3, 13],
    ['Цепная молния', 'f', 'chain', 3, 1.5, 5, 9, 3, 6],
    ['Метеорит', 'm', 'meteor', 1, 3.0, 12, 16, 1, 3.2], ['Ледяной град', 'm', 'meteor', 2, 2.2, 11, 16, 2, 2.8], ['Каменный дождь', 'm', 'meteor', 11, 2.6, 12, 17, 2, 3],
    ['Огненный столп', 'm', 'zone', 1, 1.0, 12, 14, 3.2, 4], ['Ядовитое облако', 'n', 'zone', 4, 0.9, 10, 13, 3.6, 5], ['Вечная мерзлота', 'f', 'zone', 2, 0.8, 11, 13, 4, 5],
    ['Шторм клинков', 'm', 'spin', 0, 0.7, 9, 12, 3.4, 2.0], ['Ураган', 'm', 'spin', 10, 0.7, 10, 12, 3.6, 2.4],
    ['Вампиризм', 'm', 'drain', 7, 1.3, 6, 9, 3, 0.35], ['Пожиратель душ', 'm', 'drain', 6, 1.1, 8, 10, 4, 0.5],
    ['Казнь', 'f', 'execute', 6, 3, 10, 14, 0.3, 10],
    ['Исцеление', 'n', 'heal', 5, 0, 10, 12, 0.22], ['Родник', 'm', 'regen', 8, 0, 14, 12, 0.3, 6],
    ['Каменная кожа', 'f', 'shield', 11, 0, 14, 10, 0.2, 6], ['Барьер', 'm', 'shield', 5, 0, 16, 12, 0.25, 8],
    ['Порыв', 'm', 'haste', 10, 0, 12, 8, 4], ['Ярость', 'f', 'might', 7, 0, 18, 12, 0.3, 8], ['Сосредоточение', 'n', 'mana', 9, 0, 18, 0, 0.35],
    ['Неуязвимость', 'f', 'invuln', 5, 0, 45, 26, 3, 0, 2], ['Прозрение', 'n', 'buff', 9, 0, 40, 24, 8, 0, 2],
    ['Остановка времени', 'f', 'timestop', 9, 0, 110, 0, 5, 999, 3], ['Суд Небес', 'm', 'wipe', 5, 0, 110, 0, 0.5, 0, 3],
    ['Воскрешение Феникса', 'n', 'revive', 1, 0, 180, 0, 0.5, 0, 3], ['Дыхание Творца', 'n', 'restore', 5, 0, 100, 0, 1.0, 1.0, 3]
  ];
  SK_TOTAL = SK_CAT.length;
  var SK_TM = [1, 1.8, 3.6, 7, 14], SK_CDM = [1, 0.95, 0.9, 0.85, 0.8], SK_MPM = [1, 1.3, 1.7, 2.2, 3], SK_AM = [1, 1.35, 1.8, 2.4, 3], SK_DM = [1, 1.2, 1.5, 1.9, 2.4], SK_CN = [0, 1, 2, 3, 4], SK_WP = [0.35, 0.5, 0.7, 0.85, 1], SK_RV = [0.4, 0.5, 0.6, 0.8, 1];
  var SK_PERK = ['', 'Урон ×1,8, откат −5%, больше целей у залпа, цепи и метеоритов', '20% шанс повторного удара (60% урона)', 'Стихия перескакивает на 2 соседних врагов', 'Урон ещё на 25% выше'];
  function skSw(paths, w) { return '<g fill="none" stroke-linecap="round"><path d="' + paths + '" stroke="rgba(0,0,0,.6)" stroke-width="' + (w + 1.6) + '"/><path d="' + paths + '" stroke="currentColor" stroke-width="' + w + '"/></g>'; }
  function skArrow(y, dx) { return '<g transform="translate(' + dx + ',' + y + ')"><path ' + IF + ' d="M2.5 2.1H14V3.9H2.5Z"/><path ' + IF + ' d="M13 0L20.5 3L13 6Z"/><path ' + ID + ' d="M2.5 1L5.2 3L2.5 5Z"/></g>'; }
  var SK_SHN = { arc: 'Удар по дуге', dash: 'Рывок', nova: 'Взрыв', stun: 'Оглушение', bolt: 'Снаряд', beam: 'Луч', volley: 'Залп', heal: 'Лечение', regen: 'Исцеление со временем', shield: 'Щит', haste: 'Ускорение', mana: 'Мана', chain: 'Цепная молния', meteor: 'Метеориты', zone: 'Зона', spin: 'Вихрь', drain: 'Вампиризм', might: 'Усиление урона', buff: 'Боевой клич', execute: 'Казнь', reap: 'Жатва', invuln: 'Неуязвимость', timestop: 'Остановка времени', wipe: 'Кара', revive: 'Воскрешение', restore: 'Полное исцеление' };
  var SK_SUP = ['Оружие героя бьёт сильнее 3 с', 'Обжигает врагов рядом', 'Замораживает врагов рядом на 1 с', 'Короткое ускорение 3 с', 'Отравляет врагов рядом', 'Эффект сильнее на 25%', 'Враги рядом слепнут и мажут: оглушение 0,8 с', 'Часть эффекта возвращается здоровьем', 'Исцеление со временем 4 с', 'Возвращает 10% маны', 'Отбрасывает врагов рядом', 'Щит на 15% здоровья'];
  var SK_ICO = {
    arc: '<path ' + IF + ' d="M3.5 20.5C3.5 11 10 4 21 3C15 6.5 11.5 12 10.5 21Z"/><path ' + IH + ' d="M5 18C5.5 11.5 10 6.5 16 4.6C12 8 9.5 12.5 9 18Z"/>',
    dash: '<path ' + IF + ' d="M12.5 4L21.5 12L12.5 20V15H6.5V9H12.5Z"/><path ' + IH + ' d="M13.8 7L19 11.5H13.8Z"/><path ' + IF + ' d="M2 8H5V9.6H2ZM2 14.4H5V16H2Z"/>',
    nova: '<polygon ' + IF + ' points="' + starPts(12, 12, 10, 11, 5.4, 0) + '"/><circle ' + IH + ' cx="12" cy="12" r="3.6"/><circle ' + ID + ' cx="12" cy="12" r="1.7"/>',
    stun: '<polygon ' + IF + ' points="' + starPts(7, 8, 4, 5.6, 1.7, 0.78) + '"/><polygon ' + IF + ' points="' + starPts(17, 7, 4, 4.4, 1.4, 0.78) + '"/><polygon ' + IF + ' points="' + starPts(12.5, 17, 4, 5.6, 1.7, 0.78) + '"/>',
    bolt: '<g transform="rotate(45 12 12)"><path ' + IF + ' d="M12 1.5L16.6 8.5H13.4V19H10.6V8.5H7.4Z"/><path ' + ID + ' d="M10.6 17H8L9 21H10.6ZM13.4 17H16L15 21H13.4Z"/><path ' + IH + ' d="M12 3.4L10 7H12Z"/></g>',
    beam: '<path ' + IF + ' d="M2 9.5H15V5.5L22 12L15 18.5V14.5H2Z"/><path ' + IH + ' d="M3 10.3H14V11.6H3Z"/>',
    volley: skArrow(1.5, 0) + skArrow(9, 2) + skArrow(16.5, 0),
    heal: '<path ' + IF + ' d="M12 21.5C4.5 15.8 2 11.2 2 7.8A4.9 4.9 0 0 1 12 6.2A4.9 4.9 0 0 1 22 7.8C22 11.2 19.5 15.8 12 21.5Z"/><path ' + IH + ' d="M4 8C4 6 5.4 4.8 7 4.8C5.6 5.6 5 6.8 5 8.4Z"/><path fill="#fff" fill-opacity=".92" d="M11 8.8H13V11.5H15.7V13.5H13V16.2H11V13.5H8.3V11.5H11Z"/>',
    regen: '<path ' + IF + ' d="M20.5 3C10 2.5 4 8 4 14.5C4 17 5 19 6.5 20.5C7 13.5 12 8.5 20.5 3Z"/><path d="M6.5 20.5C9 14 13 9.5 18 6" fill="none" stroke="#000" stroke-opacity=".38" stroke-width="1"/><path ' + IH + ' d="M7 11C8.5 8 11.5 5.8 16 4.6C12 6.5 9.2 8.5 7.6 12Z"/>',
    shield: '<path ' + IF + ' d="M12 1.8L20 4.8V12C20 17.2 16.4 20.6 12 22.2C7.6 20.6 4 17.2 4 12V4.8Z"/><path ' + ID + ' d="M12 5L17 6.9V12C17 15.4 14.8 17.8 12 19Z"/><path ' + IH + ' d="M12 4.6V18.8C9.2 17.6 7 15.2 7 12V6.9Z"/>',
    haste: '<path ' + IF + ' d="M2.5 4.5L11 12L2.5 19.5V15.4L6.6 12L2.5 8.6Z"/><path ' + IF + ' d="M12.5 4.5L21 12L12.5 19.5V15.4L16.6 12L12.5 8.6Z"/>',
    mana: '<path ' + IF + ' d="M12 1.5L19 9L12 22.5L5 9Z"/><path ' + IH + ' d="M12 2.8L12 20L6.4 9.2Z"/><path ' + ID + ' d="M12 9H19L12 22.5Z"/>',
    chain: '<path ' + IF + ' d="M14.5 1.5L5 13.5H10.8L8.5 22.5L19.5 9.5H13.5Z"/><path ' + IH + ' d="M13.6 3.8L7.8 11.6H10.8Z"/>',
    meteor: '<path ' + IF + ' d="M11 8.5L22.5 1.5L16.5 12.5Z"/><circle ' + IF + ' cx="9" cy="15" r="6.4"/><circle ' + ID + ' cx="7" cy="14" r="1.5"/><circle ' + ID + ' cx="11.2" cy="17.6" r="1.1"/><path ' + IH + ' d="M5.2 13.2C5.5 11 7.2 9.5 9 9.3C7 10.5 6.2 12 6.1 13.6Z"/>',
    zone: '<circle cx="12" cy="12" r="9" fill="none" stroke="rgba(0,0,0,.6)" stroke-width="3.6"/><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.2" stroke-dasharray="4 2.2"/><circle ' + IF + ' cx="12" cy="12" r="4.4"/><circle ' + IH + ' cx="10.8" cy="10.8" r="1.7"/>',
    spin: skSw('M4 7H16A3 3 0 1 0 13 4', 2.4) + skSw('M2.5 12H20A3.2 3.2 0 1 1 17 15.2', 2.4) + skSw('M6 17H13A2.6 2.6 0 1 1 10.4 19.6', 2.4),
    drain: '<path ' + IF + ' d="M12 1.8C16 7.5 19.2 11.3 19.2 15A7.2 7.2 0 0 1 4.8 15C4.8 11.3 8 7.5 12 1.8Z"/><path ' + IH + ' d="M8.2 14.4C8.2 12.6 9.3 10.6 11 8.3C9.8 11 9.7 12.6 10 14Z"/><path fill="#fff" fill-opacity=".92" d="M8.6 13.6L10 18.2L11.4 13.6ZM12.6 13.6L14 18.2L15.4 13.6Z"/>',
    might: '<path ' + IF + ' d="M12 1.5C13 6 19 8.5 19 14.5A7 7 0 0 1 5 14.5C5 11.5 6.8 9.8 8 8.5C8.5 10.5 9.5 11.5 10.5 11.5C10 8 10.5 4.5 12 1.5Z"/><path ' + IH + ' d="M12 11C12.6 13 15 14 15 16.5A3 3 0 0 1 9 16.5C9 14.5 11.4 13.5 12 11Z"/>',
    execute: '<path ' + IF + ' d="M12 2.5C7 2.5 4 6 4 10.5C4 13 5.5 14.7 7 15.7V19.5H17V15.7C18.5 14.7 20 13 20 10.5C20 6 17 2.5 12 2.5Z"/><circle ' + ID + ' cx="8.8" cy="10.5" r="2.4"/><circle ' + ID + ' cx="15.2" cy="10.5" r="2.4"/><path ' + ID + ' d="M12 12.6L10.7 15.2H13.3Z"/><path d="M9.6 17V19.5M12 17V19.5M14.4 17V19.5" stroke="#000" stroke-opacity=".38" stroke-width="1"/><path ' + IH + ' d="M5.6 9C5.6 6.4 7.6 4.4 10.2 4C8 5.4 7.2 7.2 7.2 9Z"/>',
    wipe: '<polygon ' + IF + ' points="' + starPts(12, 12, 12, 11.5, 6.6, 0) + '"/><circle ' + IF + ' cx="12" cy="12" r="5.2"/><circle fill="#fff" fill-opacity=".85" cx="12" cy="12" r="3"/>',
    invuln: '<circle ' + IF + ' cx="12" cy="12" r="9.6"/><circle ' + ID + ' cx="12" cy="12" r="6.4"/><polygon fill="#fff" fill-opacity=".9" points="' + starPts(12, 12, 5, 4.4, 1.9, 0) + '"/><path ' + IH + ' d="M5 10C5.5 7 8 4.6 11 4.1C8 5.6 6.6 7.6 6.4 10.4Z"/>',
    timestop: '<path ' + IF + ' d="M6 2.5H18V5C18 9 14 10.5 13.2 12C14 13.5 18 15 18 19V21.5H6V19C6 15 10 13.5 10.8 12C10 10.5 6 9 6 5Z"/><path fill="#fff" fill-opacity=".6" d="M8.6 5H15.4C15 7.4 13 8.6 12 10C11 8.6 9 7.4 8.6 5Z"/><path ' + ID + ' d="M8 21L12 15.4L16 21Z"/><path ' + IH + ' d="M7.4 4V5.4C7.4 8 9.6 9.4 10.2 10.6C9.2 9.4 7.4 8.2 7.4 5.4Z"/>',
    revive: '<path ' + IF + ' d="M3 20.5C3 10.5 9 4 21 3C19 9.5 15 13.4 11.5 14.4C13 14.6 14.8 14.2 16 13.6C14 17.6 9.4 20 3 20.5Z"/><path d="M3.5 20C9 13.5 13.5 9 19 5" fill="none" stroke="#000" stroke-opacity=".38" stroke-width="1"/><path ' + IH + ' d="M5.5 15C7 10.5 11 6.8 17 4.6C12 7.4 8.4 10.6 6.2 16Z"/>'
  };
  var SK_ICOM = { reap: 'execute', restore: 'heal', buff: 'might' };
  function skIcon(def) {
    return '<svg viewBox="0 0 24 24">' + (SK_ICO[def.shape] || SK_ICO[SK_ICOM[def.shape]] || SK_ICO.nova) + '</svg>';
  }
  function skHex(n) { return '#' + ('000000' + n.toString(16)).slice(-6); }
  var skCache = {};
  function skRar(id) { return (S.skT && S.skT[id]) || 0; }
  function skDef(id, tier) {
    id = +id; if (!(id >= 0 && id < SK_TOTAL)) id = 0;
    var r = tier === undefined ? skRar(id) : tier, key = id * 8 + r; if (skCache[key]) return skCache[key];
    var n = SK_CAT[id], sh = n[2], a = n[7], mul = n[4] ? n[4] * SK_TM[r] : 0;
    switch (sh) {
      case 'volley': case 'chain': case 'meteor': a += SK_CN[r]; break;
      case 'heal': case 'regen': case 'shield': case 'might': case 'mana': a *= SK_AM[r]; break;
      case 'haste': case 'buff': case 'invuln': case 'timestop': a *= SK_DM[r]; break;
      case 'wipe': a = SK_WP[r]; break;
      case 'revive': a = SK_RV[r]; break;
    }
    return (skCache[key] = { id: id, r: r, el: n[3], name: n[0], shape: sh, mul: mul, cd: n[5] * SK_CDM[r], mp: Math.round(n[6] * SK_MPM[r]), a: a, b: n[8], col: SK_EL[n[3]].c, rc: SK_RC[r], mr: n[9] || 0 });
  }
  /* рамка = стихия, свечение = редкость; значок светлый, чтобы читалась форма */
  function skFrame(def) {
    var g = ['', '0 0 7px 1px ' + SK_RC[1] + 'aa', '0 0 11px 2px ' + SK_RC[2] + 'bb', '0 0 15px 3px ' + SK_RC[3] + 'cc', '0 0 19px 4px ' + SK_RC[4] + 'dd'][def.r];
    return '--rc:' + skHex(def.col) + ';color:#f7f0e0;' + (g ? 'box-shadow:' + g + ';' : '');
  }
  /* ---- старый каталог (1000 навыков): только для переноса сохранений ---- */
  var skOldC = {};
  function skOldRar(id) { return id < 400 ? 0 : id < 700 ? 1 : id < 880 ? 2 : id < 970 ? 3 : 4; }
  function skOldDef(id) {
    var r = skOldRar(id), k = id - SK_OFF[r], pool = SK_POOL[r], n = pool[k % pool.length];
    return { r: r, el: r === 4 ? -1 : Math.floor(k / pool.length) % SK_EL.length, shape: n[2] };
  }
  function skMapOld(o) {
    var best = 0, sc = -1;
    SK_CAT.forEach(function (c, i) { var sh = c[2] === o.shape || (o.shape === 'reap' && c[2] === 'execute'); if (!sh) return; var v = 1 + (c[3] === o.el ? 2 : 0); if (v > sc) { sc = v; best = i; } });
    return best;
  }
  function skMigrate(s) {
    if (s.skV === 2) return;
    var sk = {}, tr = {}, k, mp = {}, nid, o;
    function mapId(id) { id = +id; if (!(id >= 0 && id < 1000)) return -1; if (mp[id] === undefined) mp[id] = skMapOld(skOldDef(id)); return mp[id]; }
    if (s.skills && typeof s.skills === 'object') for (k in s.skills) {
      nid = mapId(k); if (nid < 0) continue; o = skOldDef(+k); var lv = s.skills[k] | 0; if (lv < 1) continue;
      sk[nid] = Math.max(sk[nid] || 0, Math.min(30, lv)); tr[nid] = Math.max(tr[nid] || 0, o.r);
    }
    var bar = [], seen = {};
    (s.bar || []).forEach(function (x, i) { var v = typeof x === 'number' && x >= 0 ? mapId(x) : -1; if (v >= 0 && sk[v] && !seen[v]) { seen[v] = 1; bar[i] = v; } else bar[i] = -1; });
    ['auto', 'noAuto', 'lockSk'].forEach(function (key) { var src = s[key], dst = {}; if (src && typeof src === 'object') for (var q in src) { var v = mapId(q); if (v >= 0 && sk[v]) dst[v] = 1; } s[key] = dst; });
    function fixBooks(list) { if (!Array.isArray(list)) return; list.forEach(function (it) { if (it && it.book && !it.slotBook) { var v = mapId(it.sid); it.sid = v < 0 ? 0 : v; if (typeof it.rar !== 'number') it.rar = 0; it.name = 'Книга: ' + SK_CAT[it.sid][0]; } }); }
    fixBooks(s.bag); fixBooks(s.stash);
    s.skills = sk; s.skT = tr; s.bar = bar; s.skV = 2;
    if (s.tele && typeof s.tele === 'object') s.tele.skillUse = {};
  }
  function skLvK(lv) { return 1 + 0.2 * (lv - 1); }
  function skDK(lv) { return 1 + 0.06 * (lv - 1); }
  function skFK(lv) { return 1 + 0.08 * (lv - 1); }
  var SK_SUPSH = { heal: 1, regen: 1, shield: 1, haste: 1, might: 1, mana: 1 };
  function skSupport(def, lv) {
    var near = foesIn(player.x, player.z, 5), i, hot = null;
    switch (def.el) {
      case 0: S.mightK = Math.max(S.mightT > 0 ? S.mightK : 0, 0.2); S.mightT = Math.max(S.mightT, 3); break;
      case 1: for (i = 0; i < near.length; i++) { hitGoblin(near[i], baseDmg() * 1.2 * skLvK(lv), false, true); near[i].burn = { t: 3, dps: baseDmg() * 0.3, acc: 0 }; } skRing(player.x, player.y, player.z, 0xff7a2a, 5, 0.5); break;
      case 2: for (i = 0; i < near.length; i++) near[i].stun = Math.max(near[i].stun || 0, 1); skRing(player.x, player.y, player.z, 0x8fd8ff, 5, 0.5); break;
      case 3: S.rage = Math.max(S.rage, 3); break;
      case 4: for (i = 0; i < near.length; i++) near[i].psn = { t: 5, dps: baseDmg() * 0.25, acc: 0 }; skRing(player.x, player.y, player.z, 0x7aff5a, 5, 0.5); break;
      case 5: S.hp = Math.min(S.maxHp, S.hp + S.maxHp * 0.08); break;
      case 6: for (i = 0; i < near.length; i++) near[i].stun = Math.max(near[i].stun || 0, 0.8); break;
      case 7: S.hp = Math.min(S.maxHp, S.hp + S.maxHp * 0.06); break;
      case 8: if (!S.regen) S.regen = { t: 4, per: S.maxHp * 0.08 / 4 }; break;
      case 9: S.mp = Math.min(S.maxMp, S.mp + S.maxMp * 0.1); break;
      case 10: for (i = 0; i < near.length; i++) skRider({ el: 10 }, near[i], 1); break;
      case 11: if (S.shield <= 0) { S.shield = S.maxHp * 0.15; S.shieldT = 6; } break;
    }
  }
  function skCost(def, lv) { return Math.round(20 * SK_UPK[def.r] * Math.pow(lv, 1.7)); }
  function skCdOf(def, lv) { return Math.max(1, def.cd * (1 - 0.025 * (lv - 1))); }
  function skMpOf(def) { return Math.round(def.mp * (def.el === 9 ? 0.65 : 1)); }
  function skCount() { var n = 0; for (var k in S.skills) n++; return n; }

  /* ---- описание ---- */
  function fx1(v) { return (Math.round(v * 10) / 10).toString().replace('.', ','); }
  function skText(def, lv) {
    var K = skLvK(lv), D = skDK(lv), F = skFK(lv), m = fx1(def.mul * K), a = def.a, b = def.b;
    switch (def.shape) {
      case 'arc': return 'Удар по дуге перед героем: урон ×' + m + ', радиус ' + fx1(a * D) + '.';
      case 'nova': return 'Взрыв вокруг героя: урон ×' + m + ', радиус ' + fx1(a * D) + '.';
      case 'bolt': return 'Снаряд в ближайшего врага: урон ×' + m + '.';
      case 'volley': return 'Залп по ' + a + ' врагам: каждый снаряд ×' + m + '.';
      case 'beam': return 'Луч вперёд на ' + fx1(a * D) + ', пробивает всех: урон ×' + m + '.';
      case 'chain': return 'Молния прыгает по ' + a + ' врагам: урон ×' + m + '.';
      case 'meteor': return 'Обрушивает ' + a + ' метеоритов на врагов: каждый ×' + m + ', радиус ' + fx1(b) + '.';
      case 'zone': return 'Зона радиусом ' + fx1(a * D) + ' на ' + fx1(b * D) + ' с: тик каждые 0,5 с, ×' + m + '.';
      case 'dash': return 'Рывок на ' + fx1(a * D) + ', бьёт всех на пути: ×' + m + '.';
      case 'spin': return 'Вращение ' + fx1(b * D) + ' с, радиус ' + fx1(a * D) + ': ×' + m + ' за каждый удар.';
      case 'drain': return 'Взрыв радиусом ' + fx1(a * D) + ' (×' + m + ') и лечение на ' + Math.round(Math.min(1.5, b * F) * 100) + '% от урона.';
      case 'heal': return 'Лечит ' + Math.round(a * F * 100) + '% здоровья.';
      case 'regen': return 'Лечит ' + Math.round(a * F * 100) + '% здоровья за ' + fx1(b * D) + ' с.';
      case 'shield': return 'Щит на ' + Math.round(a * F * 100) + '% здоровья, ' + fx1(b * D) + ' с.';
      case 'haste': return 'Ускорение и ярость на ' + fx1(a * D) + ' с.';
      case 'might': return 'Урон +' + Math.round(a * F * 100) + '% на ' + fx1(b * D) + ' с.';
      case 'buff': return 'Ярость, щит и +40% урона на ' + fx1(a * D) + ' с.';
      case 'mana': return 'Восстанавливает ' + Math.round(a * F * 100) + '% маны.';
      case 'stun': return 'Оглушает врагов в радиусе ' + fx1(a * D) + ' на ' + fx1(b * D) + ' с, урон ×' + m + '.';
      case 'execute': return 'Добивает врага со здоровьем ниже ' + Math.round(a * 100) + '% мгновенно, иначе урон ×' + m + '.';
      case 'reap': return 'Забирает жизнь у всех врагов ниже ' + Math.round(a * 100) + '% здоровья, остальным урон ×' + m + '.';
      case 'invuln': return 'Неуязвимость на ' + fx1(a * D) + ' с.';
      case 'timestop': return 'Время останавливается: все враги замирают на ' + fx1(a * D) + ' с.';
      case 'wipe': return b === undefined || a >= 1 ? 'Убивает ВСЕХ врагов на уровне, включая босса.' : 'Убивает всех врагов на уровне, босс теряет ' + Math.round(a * 100) + '% здоровья.';
      case 'revive': return 'Если герой погибнет, он воскреснет со ' + Math.round(a * 100) + '% здоровья. Одно воскрешение.';
      case 'restore': return 'Полностью восстанавливает здоровье и ману.';
    }
    return '';
  }

  /* ---- помощники ---- */
  function skRing(x, y, z, col, r, dur) { addRing(x, y, z, col, r, dur * 1.7); }
  var skLater = [], skZones = [], skSparks = [], skMats = {};
  function later(sec, fn) { skLater.push({ t: sec, fn: fn }); }
  function foesAll() { var r = []; for (var i = 0; i < goblins.length; i++) { var g = goblins[i]; if (!g.dead && g.mesh.visible && Math.abs(g.x - player.x) < (isMobile || LITE ? 34 : 48) && Math.abs(g.z - player.z) < (isMobile || LITE ? 34 : 48)) r.push(g); } return r; }
  function foesIn(x, z, r) { var l = foesAll(), o = []; for (var i = 0; i < l.length; i++) if (Math.hypot(l[i].x - x, l[i].z - z) <= r + l[i].baseScale * 0.4) o.push(l[i]); return o; }
  function nearFoe(range, ex) {
    var t = player.target, best = null, bd = 1e9, l = foesAll();
    if (t && !t.dead && Math.hypot(t.x - player.x, t.z - player.z) <= range && !(ex && ex.indexOf(t) >= 0)) return t;
    for (var i = 0; i < l.length; i++) { if (ex && ex.indexOf(l[i]) >= 0) continue; var d = Math.hypot(l[i].x - player.x, l[i].z - player.z); if (d < bd && d <= range) { bd = d; best = l[i]; } }
    return best;
  }
  function aimDir() {
    var t = nearFoe(18);
    if (t) { var dx = t.x - player.x, dz = t.z - player.z, d = Math.hypot(dx, dz) || 1; return { x: dx / d, z: dz / d, t: t }; }
    return { x: Math.sin(player.face), z: Math.cos(player.face), t: null };
  }
  function skSpark(x, y, z, col, size, dur, vy) {
    if (NOFX) return;
    var m = skMats[col] || (skMats[col] = new THREE.SpriteMaterial({ map: glowTex, color: col, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    if (skSparks.length > (LITE ? (isMobile ? 18 : 45) : 140)) return;
    var sp = new THREE.Sprite(m.clone()); sp.scale.set(size, size, 1); sp.position.set(x, y, z); scene.add(sp);
    skSparks.push({ sp: sp, t: 0, dur: dur * 1.6, vy: vy || 0, size: size });
  }
  function skLine(x1, y1, z1, x2, y2, z2, col, n, size, dur) {
    for (var i = 0; i <= n; i++) { var k = i / n; skSpark(lerp(x1, x2, k), lerp(y1, y2, k), lerp(z1, z2, k), col, size, dur, 0); }
  }
  function skBurst(x, y, z, col, r, n) {
    for (var i = 0; i < n; i++) { var a = Math.random() * 6.283, rr = Math.random() * r; skSpark(x + Math.cos(a) * rr, y + 0.3, z + Math.sin(a) * rr, col, 0.9 + Math.random() * 0.9, 0.5 + Math.random() * 0.4, 2 + Math.random() * 3); }
  }
  function skBase(lv) { return baseDmg() * (S.skPow || 1) * skLvK(lv) * (S.rage > 0 ? 1.5 : 1) * (S.mightT > 0 ? 1 + S.mightK : 1); }
  function skRider(def, g, d) {
    if (g.dead) return;
    switch (def.el) {
      case 1: g.burn = { t: 3, dps: d * 0.18, acc: 0 }; break;
      case 2: g.slow = 2.5; break;
      case 3: var o = foesIn(g.x, g.z, 5); for (var i = 0; i < o.length; i++) if (o[i] !== g) { hitGoblin(o[i], d * 0.3, false, true); skLine(g.x, g.y + 1, g.z, o[i].x, o[i].y + 1, o[i].z, 0xffe45a, 6, 0.5, 0.25); break; } break;
      case 4: g.psn = { t: 5, dps: d * 0.1, acc: 0 }; break;
      case 5: S.hp = Math.min(S.maxHp, S.hp + d * 0.06); break;
      case 6: if (Math.random() < 0.2) hitGoblin(g, d, true, true); break;
      case 7: S.hp = Math.min(S.maxHp, S.hp + d * 0.1); break;
      case 10: if (!g.isHut) { var dx = g.x - player.x, dz = g.z - player.z, dd = Math.hypot(dx, dz) || 1, nx = g.x + dx / dd * 2.2, nz = g.z + dz / dd * 2.2; if (canStand(nx, nz)) { g.x = nx; g.z = nz; g.y = H(nx, nz); g.mesh.position.set(nx, g.y, nz); } } break;
      case 11: g.stun = Math.max(g.stun || 0, 0.7); break;
    }
  }
  function skHit(def, g, d) {
    if (!g || g.dead) return 0;
    if (def.el === 0) d *= 1.1;
    if (def.r >= 4) d *= 1.25;
    hitGoblin(g, d, false, true); skRider(def, g, d);
    if (def.r >= 2 && !g.dead && Math.random() < 0.2) hitGoblin(g, d * 0.6, false, true);
    if (def.r >= 3) { var nb = foesIn(g.x, g.z, 4), cn = 0; for (var q = 0; q < nb.length && cn < 2; q++) if (nb[q] !== g) { skRider(def, nb[q], d); cn++; } }
    return d;
  }
  function jit() { return 0.9 + Math.random() * 0.2; }
  function noTarget() { if (skQuiet) return false; floatText(player.x, player.y + 2.2 * heroScale(), player.z, 'Нет цели', '#bbbbbb', 14); return false; }

  /* ---- формы ---- */
  var SH = {
    arc: function (def, lv) {
      var D = skDK(lv), r = def.a * D, dir = aimDir(), c = Math.cos(def.b), l = foesAll(), base = skBase(lv) * def.mul;
      player.face = Math.atan2(dir.x, dir.z); player.swing = 0.3; sfx('swing');
      for (var i = 0; i < l.length; i++) {
        var dx = l[i].x - player.x, dz = l[i].z - player.z, d = Math.hypot(dx, dz);
        if (d <= r + l[i].baseScale * 0.4 && (d < 1.4 || (dx * dir.x + dz * dir.z) / d >= c)) skHit(def, l[i], base * jit());
      }
      for (var k = -3; k <= 3; k++) { var a = Math.atan2(dir.x, dir.z) + k * def.b / 3; skLine(player.x, player.y + 1, player.z, player.x + Math.sin(a) * r, player.y + 0.8, player.z + Math.cos(a) * r, def.col, 6, 0.6, 0.3); }
      skRing(player.x + dir.x * r * 0.5, player.y, player.z + dir.z * r * 0.5, def.col, r * 0.6, 0.3); return true;
    },
    nova: function (def, lv) {
      var r = def.a * skDK(lv), base = skBase(lv) * def.mul, l = foesIn(player.x, player.z, r); sfx('nova');
      skRing(player.x, player.y, player.z, def.col, r, 0.5); skRing(player.x, player.y, player.z, 0xffffff, r * 0.6, 0.35); skBurst(player.x, player.y, player.z, def.col, r * 0.8, 14);
      l.forEach(function (g) { skHit(def, g, base * jit()); }); return true;
    },
    bolt: function (def, lv) {
      var t = nearFoe(def.a * skDK(lv)); if (!t) return noTarget();
      var base = skBase(lv) * def.mul; skLine(player.x, player.y + 1.4, player.z, t.x, t.y + 1.1, t.z, def.col, 8, 0.8, 0.25);
      skRing(t.x, t.y, t.z, def.col, 1.6, 0.35); sfx('swing'); skHit(def, t, base * jit()); return true;
    },
    volley: function (def, lv) {
      var l = foesAll().filter(function (g) { return Math.hypot(g.x - player.x, g.z - player.z) <= def.b * skDK(lv); });
      if (!l.length) return noTarget();
      l.sort(function (p, q) { return Math.hypot(p.x - player.x, p.z - player.z) - Math.hypot(q.x - player.x, q.z - player.z); });
      var n = def.a, base = skBase(lv) * def.mul; sfx('swing');
      for (var i = 0; i < n; i++) (function (g, i) { later(0.07 * i, function () { if (g.dead) return; skLine(player.x, player.y + 1.4, player.z, g.x, g.y + 1.1, g.z, def.col, 7, 0.7, 0.22); skHit(def, g, base * jit()); skRing(g.x, g.y, g.z, def.col, 1.2, 0.3); }); })(l[i % l.length], i);
      return true;
    },
    beam: function (def, lv) {
      var dir = aimDir(), L = def.a * skDK(lv), w = def.b, base = skBase(lv) * def.mul, l = foesAll(); player.face = Math.atan2(dir.x, dir.z); player.swing = 0.3; sfx('nova');
      skLine(player.x, player.y + 1.3, player.z, player.x + dir.x * L, player.y + 1.3, player.z + dir.z * L, def.col, Math.round(L * 1.4), 0.9 + w * 0.3, 0.4);
      for (var i = 0; i < l.length; i++) { var dx = l[i].x - player.x, dz = l[i].z - player.z, al = dx * dir.x + dz * dir.z, pp = Math.abs(dx * dir.z - dz * dir.x); if (al >= 0 && al <= L && pp <= w + l[i].baseScale * 0.5) skHit(def, l[i], base * jit()); }
      return true;
    },
    chain: function (def, lv) {
      var cur = nearFoe(14); if (!cur) return noTarget();
      var hit = [], base = skBase(lv) * def.mul, px = player.x, py = player.y + 1.4, pz = player.z, rg = (def.b || 7) * skDK(lv);
      for (var i = 0; i < def.a && cur; i++) {
        (function (g, x0, y0, z0, i) { later(0.07 * i, function () { if (g.dead) return; skLine(x0, y0, z0, g.x, g.y + 1.1, g.z, def.col, 8, 0.6, 0.25); skHit(def, g, base * Math.max(0.4, 1 - 0.04 * i) * jit()); }); })(cur, px, py, pz, i);
        hit.push(cur); px = cur.x; py = cur.y + 1.1; pz = cur.z;
        var nx = null, bd = 1e9, l = foesAll();
        for (var j = 0; j < l.length; j++) { if (hit.indexOf(l[j]) >= 0) continue; var d = Math.hypot(l[j].x - px, l[j].z - pz); if (d < bd && d <= rg) { bd = d; nx = l[j]; } }
        cur = nx;
      }
      sfx('nova'); return true;
    },
    meteor: function (def, lv) {
      var l = foesAll().filter(function (g) { return Math.hypot(g.x - player.x, g.z - player.z) <= 22; });
      if (!l.length) return noTarget();
      l.sort(function (p, q) { return Math.hypot(p.x - player.x, p.z - player.z) - Math.hypot(q.x - player.x, q.z - player.z); });
      var base = skBase(lv) * def.mul, r = def.b * skDK(lv); sfx('nova');
      for (var i = 0; i < def.a; i++) {
        var g = l[i % l.length], jx = i >= l.length ? (Math.random() - 0.5) * 5 : 0, jz = i >= l.length ? (Math.random() - 0.5) * 5 : 0, x = g.x + jx, z = g.z + jz, y = H(x, z);
        (function (x, y, z, i) {
          later(0.1 * i, function () { skRing(x, y, z, def.col, r, 0.9); skLine(x + 6, y + 14, z + 4, x, y + 1, z, def.col, 12, 1.0, 1.0); });
          later(1.2 + 0.1 * i, function () { skRing(x, y, z, 0xffffff, r * 0.7, 0.3); skRing(x, y, z, def.col, r * 1.1, 0.5); skBurst(x, y, z, def.col, r, 10); sfx('nova'); foesIn(x, z, r).forEach(function (g2) { skHit(def, g2, base * jit()); }); });
        })(x, y, z, i);
      }
      return true;
    },
    zone: function (def, lv) {
      var t = nearFoe(18), dir = aimDir(), x = t ? t.x : player.x + dir.x * 5, z = t ? t.z : player.z + dir.z * 5, r = def.a * skDK(lv);
      skZones.push({ def: def, x: x, z: z, y: H(x, z), r: r, t: def.b * skDK(lv), acc: 0.5, dmg: skBase(lv) * def.mul }); sfx('nova'); skRing(x, H(x, z), z, def.col, r, 0.6); return true;
    },
    dash: function (def, lv) {
      var dir = aimDir(), dist = def.a * skDK(lv), x = player.x, z = player.z, base = skBase(lv) * def.mul, hit = [], sx = x, sz = z;
      for (var s = 0; s < dist; s += 0.5) {
        var nx = x + dir.x * 0.5, nz = z + dir.z * 0.5; if (!canStand(nx, nz)) break; x = nx; z = nz;
        foesIn(x, z, 1.6).forEach(function (g) { if (hit.indexOf(g) < 0) hit.push(g); });
      }
      skLine(sx, player.y + 1, sz, x, player.y + 1, z, def.col, 10, 0.8, 0.3);
      player.x = x; player.z = z; player.y = H(x, z); player.face = Math.atan2(dir.x, dir.z); player.swing = 0.3; player.dest = null; sfx('swing');
      hit.forEach(function (g) { skHit(def, g, base * jit()); }); skRing(x, player.y, z, def.col, 2.2, 0.3); return true;
    },
    spin: function (def, lv) {
      S.spin = { def: def, t: def.b * skDK(lv), acc: 0, r: def.a * skDK(lv), dmg: skBase(lv) * def.mul }; sfx('nova'); return true;
    },
    drain: function (def, lv) {
      var r = def.a * skDK(lv), base = skBase(lv) * def.mul, tot = 0; sfx('nova');
      skRing(player.x, player.y, player.z, def.col, r, 0.5); skRing(player.x, player.y, player.z, 0xff3a4a, r * 0.6, 0.4); skBurst(player.x, player.y, player.z, def.col, r * 0.8, 12);
      foesIn(player.x, player.z, r).forEach(function (g) { tot += skHit(def, g, base * jit()); });
      var h = Math.min(S.maxHp * 0.8, tot * Math.min(1.5, def.b * skFK(lv))); if (h > 0) { S.hp = Math.min(S.maxHp, S.hp + h); floatText(player.x, player.y + 2.2 * heroScale(), player.z, '+' + Math.round(h), '#7ddc7a', 16); }
      return true;
    },
    heal: function (def, lv) {
      var h = S.maxHp * Math.min(1, def.a * skFK(lv)); S.hp = Math.min(S.maxHp, S.hp + h); sfx('heal');
      skRing(player.x, player.y, player.z, 0x5ad66a, 3, 0.7); floatText(player.x, player.y + 2.2 * heroScale(), player.z, '+' + Math.round(h), '#7ddc7a', 16); return true;
    },
    regen: function (def, lv) {
      var d = def.b * skDK(lv); S.regen = { t: d, per: S.maxHp * def.a * skFK(lv) / d }; sfx('heal'); skRing(player.x, player.y, player.z, 0x5ad66a, 3, 0.7); return true;
    },
    shield: function (def, lv) {
      S.shield = S.maxHp * def.a * skFK(lv); S.shieldT = def.b * skDK(lv); sfx('heal'); skRing(player.x, player.y, player.z, 0x7db4ff, 3.2, 0.7); return true;
    },
    haste: function (def, lv) { S.rage = Math.max(S.rage, def.a * skDK(lv)); sfx('level'); skRing(player.x, player.y, player.z, 0xff3a3a, 3.4, 0.6); return true; },
    might: function (def, lv) { S.mightK = def.a * skFK(lv); S.mightT = def.b * skDK(lv); sfx('level'); skRing(player.x, player.y, player.z, 0xffa04a, 3.4, 0.6); return true; },
    buff: function (def, lv) {
      var d = def.a * skDK(lv); S.rage = Math.max(S.rage, d); S.mightK = 0.4; S.mightT = d; S.shield = S.maxHp * 0.3; S.shieldT = d; sfx('level');
      skRing(player.x, player.y, player.z, 0xffe08a, 4, 0.8); skRing(player.x, player.y, player.z, 0xff3a3a, 3, 0.6); return true;
    },
    mana: function (def, lv) { S.mp = Math.min(S.maxMp, S.mp + S.maxMp * def.a * skFK(lv)); sfx('heal'); skRing(player.x, player.y, player.z, 0x7db4ff, 3, 0.6); return true; },
    stun: function (def, lv) {
      var r = def.a * skDK(lv), d = def.b * skDK(lv), base = skBase(lv) * def.mul; sfx('nova');
      skRing(player.x, player.y, player.z, def.col, r, 0.5); skBurst(player.x, player.y, player.z, def.col, r * 0.8, 12);
      foesIn(player.x, player.z, r).forEach(function (g) { g.stun = Math.max(g.stun || 0, d); skHit(def, g, base * jit()); }); return true;
    },
    execute: function (def, lv) {
      var t = nearFoe(def.b * skDK(lv)); if (!t) return noTarget();
      skLine(player.x, player.y + 1.4, player.z, t.x, t.y + 1.1, t.z, def.col, 8, 0.8, 0.3); skRing(t.x, t.y, t.z, def.col, 2, 0.4);
      if (t.hp <= t.maxHp * def.a) { floatText(t.x, t.y + 3 * t.baseScale, t.z, 'КАЗНЬ', '#ff4a4a', 20); hitGoblin(t, t.hp + 1, true, true); }
      else skHit(def, t, skBase(lv) * def.mul * jit());
      return true;
    },
    reap: function (def, lv) {
      var l = foesAll().filter(function (g) { return Math.hypot(g.x - player.x, g.z - player.z) <= def.b; }), base = skBase(lv) * def.mul; sfx('nova');
      skRing(player.x, player.y, player.z, def.col, 14, 0.8); skRing(player.x, player.y, player.z, 0xffffff, 8, 0.5);
      l.forEach(function (g) { if (g.hp <= g.maxHp * def.a) { hitGoblin(g, g.hp + 1, true, true); } else skHit(def, g, base * jit()); }); return true;
    },
    invuln: function (def, lv) { S.inv = def.a * skDK(lv); sfx('level'); skRing(player.x, player.y, player.z, 0xffe9a0, 4, 0.9); return true; },
    timestop: function (def, lv) {
      var d = def.a * skDK(lv); foesAll().forEach(function (g) { g.stun = Math.max(g.stun || 0, d); }); sfx('portal');
      skRing(player.x, player.y, player.z, 0xbfeeff, 20, 1.0); skRing(player.x, player.y, player.z, 0xffffff, 10, 0.7); toast('<b>Время остановилось</b>', '#bfeeff'); return true;
    },
    wipe: function (def, lv) {
      var l = foesAll(); sfx('portal'); sfx('nova');
      skRing(player.x, player.y, player.z, 0xffe9a0, 40, 1.4); skRing(player.x, player.y, player.z, 0xffffff, 24, 1.0); skRing(player.x, player.y, player.z, 0xffcf5a, 12, 0.8);
      for (var i = 0; i < 40; i++) skSpark(player.x + (Math.random() - 0.5) * 30, player.y + 2, player.z + (Math.random() - 0.5) * 30, 0xffe9a0, 1.6, 1.0, 8 + Math.random() * 6);
      toast('<b>' + def.name + '</b>', '#ffe9a0');
      l.forEach(function (g, i) { later(0.05 * Math.min(i, 20), function () { if (g.dead) return; if (i < 12) skRing(g.x, g.y, g.z, 0xffe9a0, 2.4, 0.5); var dm = g.boss || g.lvlBoss ? (def.a >= 1 ? g.hp + 1 : g.maxHp * def.a * skFK(lv)) : g.hp + 1; hitGoblin(g, dm, true, true); }); });
      return true;
    },
    revive: function (def, lv) { S.reviveF = Math.min(1, def.a * skFK(lv)); sfx('level'); skRing(player.x, player.y, player.z, 0xffb04a, 4, 0.9); toast('Феникс хранит вас: одно воскрешение', '#ffb04a'); return true; },
    restore: function (def, lv) { S.hp = S.maxHp; S.mp = S.maxMp; sfx('heal'); skRing(player.x, player.y, player.z, 0xffe9a0, 5, 0.9); skRing(player.x, player.y, player.z, 0x7db4ff, 3, 0.7); return true; }
  };

  var skQuiet = false;
  function useSkill(slot, auto) {
    if (S.dead || S.paused) return false;
    if (!auto) sfxInit();
    var id = S.bar[slot];
    if (id === undefined || id < 0) { if (!auto) openPanel('skillPanel'); return false; }
    if (S.cd[slot] > 0) return false;
    if (DBG.skOff[id] || DBG.skAllOff) return false;
    var def = skDef(id), lv = DBG.skLv[id] || S.skills[id] || 1, mp = skMpOf(def);
    if (S.mp < mp) { if (!auto) floatText(player.x, player.y + 2.2, player.z, 'Мало маны', '#7db4ff', 14); return false; }
    skQuiet = !!auto;
    var _t0 = performance.now(); var ok = SH[def.shape](def, lv); skQuiet = false; dbgSkTime(id, performance.now() - _t0);
    if (ok === false) return false;
    if (usingWayfarer() && knightClips.cast_a_spell &&
        /^(nova|bolt|beam|chain|meteor|zone|drain|heal|regen|shield|haste|might|mana|invuln|buff|timestop|wipe|revive|restore)$/.test(def.shape)) {
      if (!auto || knightLock <= 0) knightPlay('cast_a_spell', true);
    }
    window.__lastSk = def.shape; S.tele.skillUse[id] = (S.tele.skillUse[id] || 0) + 1; elCombo(def);
    S.mp -= mp; S.cdMax[slot] = skCdOf(def, lv); S.cd[slot] = S.cdMax[slot];
    if (def.el === 8 && !SK_SUPSH[def.shape]) { S.hp = Math.min(S.maxHp, S.hp + S.maxHp * 0.025); }
    if (SK_SUPSH[def.shape] && def.el >= 0) skSupport(def, lv);
    floatText(player.x, player.y + 3.0 * heroScale(), player.z, def.name, def.rc, 15);
    return true;
  }

  /* ---- обновление эффектов ---- */
  function updateSkills(dt) {
    var i, g;
    skAuto(dt); autoAllTick(dt); S.tele.play += dt;
    for (i = skLater.length - 1; i >= 0; i--) { skLater[i].t -= dt; if (skLater[i].t <= 0) { var f = skLater[i].fn; skLater.splice(i, 1); try { f(); } catch (e) {} } }
    if (S.mightT > 0) S.mightT -= dt;
    if (S.shieldT > 0) { S.shieldT -= dt; if (S.shieldT <= 0) S.shield = 0; }
    if (S.inv > 0) S.inv -= dt;
    if (S.regen) { var rg = Math.min(dt, S.regen.t); S.hp = Math.min(S.maxHp, S.hp + S.regen.per * rg); S.regen.t -= dt; if (S.regen.t <= 0) S.regen = null; }
    if (S.spin) {
      S.spin.t -= dt; S.spin.acc -= dt;
      if (S.spin.acc <= 0) {
        S.spin.acc = 0.25; var sd = S.spin.def; skRing(player.x, player.y, player.z, sd.col, S.spin.r, 0.3); sfx('swing');
        for (i = 0; i < 6; i++) { var a = Math.random() * 6.283; skLine(player.x, player.y + 1, player.z, player.x + Math.cos(a) * S.spin.r, player.y + 1, player.z + Math.sin(a) * S.spin.r, sd.col, 4, 0.6, 0.25); }
        foesIn(player.x, player.z, S.spin.r).forEach(function (h) { skHit(sd, h, S.spin.dmg * jit()); });
      }
      if (S.spin.t <= 0) S.spin = null;
    }
    for (i = skZones.length - 1; i >= 0; i--) {
      var z = skZones[i]; z.t -= dt; z.acc -= dt;
      if (z.acc <= 0) {
        z.acc = 0.5; skRing(z.x, z.y, z.z, z.def.col, z.r, 0.5); skBurst(z.x, z.y, z.z, z.def.col, z.r, 5);
        foesIn(z.x, z.z, z.r).forEach(function (h) { skHit(z.def, h, z.dmg * jit()); });
      }
      if (z.t <= 0) skZones.splice(i, 1);
    }
    for (i = 0; i < goblins.length; i++) {
      g = goblins[i]; if (g.dead) continue;
      if (g.speed0 === undefined) g.speed0 = g.speed;
      if (g.stun > 0) { g.stun -= dt; g.speed = 0; if (g.atkCd < 0.4) g.atkCd = 0.4; if (Math.random() < dt * 4) skSpark(g.x, g.y + 2.2 * g.baseScale, g.z, 0xffffaa, 0.5, 0.4, 0); }
      else if (g.slow > 0) { g.slow -= dt; g.speed = g.speed0 * 0.45; }
      else g.speed = g.speed0;
      var dts = [g.burn, g.psn];
      for (var q = 0; q < 2; q++) {
        var st = dts[q]; if (!st) continue;
        st.t -= dt; st.acc += dt;
        if (st.acc >= 0.5) { st.acc -= 0.5; hitGoblin(g, Math.max(1, st.dps * 0.5), false, true); if (g.dead) break; }
        if (st.t <= 0) { if (q === 0) g.burn = null; else g.psn = null; }
      }
    }
    for (i = skSparks.length - 1; i >= 0; i--) {
      var p = skSparks[i]; p.t += dt; var k = p.t / p.dur;
      p.sp.position.y += p.vy * dt; p.sp.material.opacity = Math.max(0, 1 - k); p.sp.scale.setScalar(p.size * (1 + k * 0.4));
      if (k >= 1) { scene.remove(p.sp); p.sp.material.dispose(); skSparks.splice(i, 1); }
    }
  }
  /* ---- авто-применение: навык срабатывает сам, когда он нужен ---- */
  var skAutoT = 0;
  function skWant(def, lv, c) {
    var D = skDK(lv);
    switch (def.shape) {
      case 'arc': return c.d <= def.a * D + 0.4;
      case 'nova': case 'stun': case 'drain': case 'spin': return c.d <= def.a * D;
      case 'bolt': case 'beam': return c.d <= def.a * (def.shape === 'beam' ? D : 1);
      case 'chain': return c.d <= 14;
      case 'volley': return c.d <= def.b;
      case 'meteor': return c.d <= 20;
      case 'zone': return c.d <= 16;
      case 'execute': return c.d <= def.b;
      case 'reap': return c.n >= 2 || c.boss;
      case 'heal': return c.hp < 0.55;
      case 'regen': return c.hp < 0.75;
      case 'restore': return c.hp < 0.4;
      case 'mana': return c.mp < 0.25;
      case 'shield': return c.n > 0 && S.shield <= 0 && c.hp < 0.95;
      case 'invuln': return c.n > 0 && c.hp < 0.35;
      case 'revive': return c.n > 0 && !(S.reviveF > 0);
      case 'haste': return c.n > 0 && S.rage <= 1;
      case 'might': return c.n > 0 && S.mightT <= 1;
      case 'buff': return c.n >= 2 && S.rage <= 1;
      case 'timestop': return c.n >= 6 || c.boss;
      case 'wipe': return c.boss || c.n >= 8;
    }
    return false;
  }
  function skAuto(dt) {
    skAutoT -= dt; if (skAutoT > 0 || !autoCombat() || S.dead || S.paused) return;
    skAutoT = 0.22;
    var l = foesAll(), d = 1e9, n = 0, boss = false, i;
    for (i = 0; i < l.length; i++) { var dd = Math.hypot(l[i].x - player.x, l[i].z - player.z); if (dd < 8) { n++; if (dd < d) d = dd; if (l[i].lvlBoss) boss = true; } }
    var c = { d: d, n: n, boss: boss, hp: S.hp / S.maxHp, mp: S.mp / S.maxMp };
    for (i = 0; i < 40; i++) {
      var id = S.bar[i]; if (id === undefined || id < 0 || S.noAuto[id] || S.cd[i] > 0) continue;
      var def = skDef(id); if (S.mp < skMpOf(def) || !skWant(def, S.skills[id] || 1, c)) continue;
      if (useSkill(i, true)) return;
    }
  }
  function skFill() {
    /* лучшие 40: сначала по одному лучшему на каждый тип навыка, затем остальные по редкости и уровню */
    var all = [], k; for (k in S.skills) all.push(+k);
    function sc(id) { return skRar(id) * 3 + S.skills[id] * 0.35 + (S.tele.skillUse[id] ? 0.3 : 0); }
    all.sort(function (x, y) { return (sc(y) - sc(x)) || (y - x); });
    /* поддержка и баффы — только лучший из каждого вида (иначе повторы мешают друг другу), урон — не больше 2 одного вида */
    var UNIQ = { heal: 1, regen: 1, restore: 1, mana: 1, shield: 1, invuln: 1, revive: 1, haste: 'rage', buff: 'rage', might: 1, timestop: 1, wipe: 1, dash: 1, reap: 1 };
    var seen = {}, chosen = {}, n = 0, a, cap = {};
    all.forEach(function (id) { var oldSlot = S.bar.indexOf(id); if (S.lockSk[id] && oldSlot >= 0 && oldSlot < S.slotMax) { chosen[id] = 1; n++; var dd = skDef(id), uu = UNIQ[dd.shape]; if (uu) seen[uu === 'rage' ? 'rage' : dd.shape] = 1; else cap[dd.shape] = (cap[dd.shape] || 0) + 1; } });
    for (a = 0; a < all.length && n < S.slotMax; a++) {
      if (chosen[all[a]]) continue;
      var d0 = skDef(all[a]), u = UNIQ[d0.shape];
      if (u) { var uk = u === 'rage' ? 'rage' : d0.shape; if (seen[uk]) continue; seen[uk] = 1; chosen[all[a]] = 1; n++; }
      else { cap[d0.shape] = (cap[d0.shape] || 0); if (cap[d0.shape] >= 2) continue; cap[d0.shape]++; chosen[all[a]] = 1; n++; }
    }
    var s2, left = [];
    for (s2 = 0; s2 < 40; s2++) if (S.bar[s2] >= 0 && (s2 >= S.slotMax || !chosen[S.bar[s2]])) { S.bar[s2] = -1; S.cd[s2] = 0; }
    for (a = 0; a < all.length; a++) if (chosen[all[a]] && S.bar.indexOf(all[a]) < 0) left.push(all[a]);
    for (s2 = 0; s2 < S.slotMax && left.length; s2++) if (S.bar[s2] < 0) { S.bar[s2] = left.shift(); S.cd[s2] = 0; }
    saveDirty = true;
  }
  if (S.opt.sellBooks === undefined) S.opt.sellBooks = false;
  function autoOpt(k) { return S.opt[k] !== false; }
  function autoCombat() { return S.autoM && autoEntitled(); }
  function autoAll(quiet) {
    var k0 = S.bar.join() + '|' + S.bag.length + '|' + S.gold + '|' + S.bagMax + '|' + S.slotMax + '|' + Object.keys(S.skills).length + '|' + Object.keys(S.skills).reduce(function (a, b) { return a + S.skills[b]; }, 0);
    var n = 0, i, g0 = S.gold, bag0 = S.bag.length;
    if (!S.invAuto.configured && autoOpt('fuse')) skFuse(true);
    if (!S.invAuto.configured && autoOpt('slotbooks')) {
      for (i = S.bag.length - 1; i >= 0 && S.slotMax < 40; i--) {
        var sbk = S.bag[i]; if (!sbk || !sbk.slotBook || sbk.lock) continue;
        equipBag(i); n++;
      }
    }
    if (!S.invAuto.configured && autoOpt('books')) {
      for (i = S.bag.length - 1; i >= 0; i--) {
        var bk = S.bag[i]; if (!isSkillBook(bk) || bk.lock || bookKeptForFuse(bk)) continue;
        equipBag(i); n++;
      }
      n += sellJunk(true, true);
      if (autoOpt('sellBooks')) n += sellLearnedBooks(true);
    }
    if (!S.invAuto.configured && autoOpt('bagup')) for (i = S.bag.length - 1; i >= 0; i--) if (S.bag[i] && !S.bag[i].lock && S.bag[i].slot === 'bagup' && S.bagMax < BAG_CAP) useBagUp(i);
    if (!S.invAuto.configured) {
      if (autoOpt('equip')) equipBest(quiet);
      if (autoOpt('junk')) sellJunk(true);
    }
    if (autoOpt('fill')) skFill();
    if (autoOpt('train')) metaAutoTrain();
    var ups = 0, sh = 0, upS = autoOpt('upSk'), upG = autoOpt('upGear');
    for (var it = 0; it < 300 && (upS || upG); it++) {
      var best = null, bc = 1e9;
      if (upS) for (var kk in S.skills) { var sid = +kk; if (S.bar.indexOf(sid) < 0 || S.skills[sid] >= SK_MAX) continue; var c1 = skCost(skDef(sid), S.skills[sid]); if (c1 < bc) { bc = c1; best = { sk: sid }; } }
      if (upG) SLOTS.forEach(function (s) { var q = S.eq[s]; if (q && q.plus < (autoOpt('safe') ? 5 : 10)) { var c2 = sharpCost(q); if (c2 < bc) { bc = c2; best = { eq: s }; } } });
      if (!best || S.gold < bc) break;
      if (best.sk !== undefined) { S.gold -= bc; S.skills[best.sk]++; ups++; }
      else { var p0 = S.eq[best.eq].plus; sharpen(best.eq); if (S.eq[best.eq].plus > p0) sh++; }
    }
    if (quiet && k0 === S.bar.join() + '|' + S.bag.length + '|' + S.gold + '|' + S.bagMax + '|' + S.slotMax + '|' + Object.keys(S.skills).length + '|' + Object.keys(S.skills).reduce(function (a, b) { return a + S.skills[b]; }, 0)) return;
    S.tele.autoAll++; saveDirty = true; renderSkillBar(); refreshAll();
    if (quiet && !n && !ups && !sh && S.bag.length === bag0 && S.gold === g0) return;
    toast('Авто: книг и ячеек ' + n + ', навыков усилено ' + ups + ', заточек ' + sh + ', золото ' + (S.gold >= g0 ? '+' : '') + (S.gold - g0), '#ffe08a');
  }
  var autoAllT = 0;
  function autoAllTick(dt) { if (!S.autoM || !autoEntitled() || S.dead || S.paused) return; autoAllT += dt; if (autoAllT >= 15) { autoAllT = 0; autoAll(true); } }
  function skClear() { skLater.length = 0; skZones.length = 0; S.spin = null; S.regen = null; }

  /* ---- книги ---- */
  function skRollRar(depth, bonus) {
    var w = [100, Math.min(70, 10 + 9 * (depth - 1)), depth >= 2 ? 1.2 + 2.4 * (depth - 2) : 0.25, depth >= 4 ? 0.5 * (depth - 3) : 0, depth >= 6 ? 0.12 * (depth - 5) : 0], sum = 0, i;
    for (i = 1; i < 5; i++) w[i] *= 1 + (bonus || 0);
    for (i = 0; i < 5; i++) sum += w[i];
    var r = Math.random() * sum;
    for (i = 0; i < 5; i++) { if (r < w[i]) return i; r -= w[i]; }
    return 0;
  }
  function skillSlotBook() { return { id: ++S.itemId, book: 1, slotBook: 1, slot: 'book', val: 0, power: 0, aff: [], plus: 0, tier: 2, rar: 1, name: 'Книга новой ячейки' }; }
  function skBookOf(sid, rar) {
    var def = skDef(sid, rar);
    return { id: ++S.itemId, book: 1, slot: 'book', val: 0, power: 0, aff: [], plus: 0, sid: sid, tier: SK_RCI[rar], rar: rar, name: 'Книга: ' + def.name };
  }
  function skMakeBook(depth, bonus, forceRar) {
    var rar = forceRar !== undefined ? forceRar : skRollRar(depth, bonus), cand = [], i, id = 0;
    for (i = 0; i < SK_TOTAL; i++) if ((SK_CAT[i][9] || 0) <= rar) cand.push(i);
    var inBag = {}; S.bag.forEach(function (q) { if (isSkillBook(q)) inBag[q.sid] = 1; });
    var fresh = cand.filter(function (c) { return !S.skills[c] && !inBag[c]; });
    var up = cand.filter(function (c) { return S.skills[c] && skRar(c) < rar; });
    var pool = fresh.length && Math.random() < 0.7 ? fresh : up.length && Math.random() < 0.6 ? up : cand;
    id = pool[Math.floor(Math.random() * pool.length)];
    return skBookOf(id, rar);
  }
  function skLearn(it, quiet, deferRender) {
    var id = it.sid, rar = it.rar || 0, have = S.skills[id], cur = skRar(id), def;
    if (!S.skT) S.skT = {};
    if (have) {
      if (rar > cur) {
        S.skT[id] = rar; def = skDef(id);
        if (!quiet) { sfx('level'); skRing(player.x, player.y, player.z, def.col, 3 + def.r, 0.7); toast('Ступень выше: <b style="color:' + def.rc + '">' + def.name + '</b> — ' + SK_RN[rar], def.rc); }
      } else if (have < SK_MAX) {
        S.skills[id] = have + 1; def = skDef(id);
        if (!quiet) { sfx('level'); skRing(player.x, player.y, player.z, def.col, 3 + def.r, 0.7); toast('Книга усилила навык: <b style="color:' + def.rc + '">' + def.name + '</b> до ур. ' + (have + 1), def.rc); }
      } else { def = skDef(id); var g = 30 * SK_UPK[def.r]; S.gold += g; if (!quiet) toast('Навык уже на максимуме: книга продана за ' + g + ' з.', '#f2cd6a'); }
    } else {
      S.skills[id] = 1; S.skT[id] = rar; def = skDef(id);
      if (!quiet) { sfx('level'); skRing(player.x, player.y, player.z, def.col, 3 + def.r, 0.7); toast('Изучен новый навык: <b style="color:' + def.rc + '">' + def.name + '</b> (' + SK_RN[rar] + '). Поставьте его в ячейку: кнопка «Навыки» (K)', def.rc); }
    }
    saveDirty = true; if (!deferRender) { renderSkillBar(); if (!$('skillPanel').hidden) renderSkills(); }
  }
  /* слияние: 3 одинаковые книги (один навык, одна редкость) -> 1 книга ступенью выше */
  function skFuse(quiet) {
    var groups = {}, made = 0, k;
    S.bag.forEach(function (b) { if (isSkillBook(b) && !b.lock && b.rar < 4) { var key = b.sid + ':' + b.rar; (groups[key] = groups[key] || []).push(b); } });
    for (k in groups) {
      var g = groups[k];
      while (g.length >= 3) {
        var three = g.splice(0, 3); three.forEach(function (b) { S.bag.splice(S.bag.indexOf(b), 1); });
        S.bag.push(skBookOf(three[0].sid, three[0].rar + 1)); made++;
      }
    }
    if (quiet) { if (made) { saveDirty = true; refreshAll(); } return made; }
    if (made) { sfx('level'); toast('Слияние: получено книг — <b>' + made + '</b> (ступенью выше)', '#c8a0ff'); } else toast('Нужно 3 одинаковые книги (один навык, одна редкость) в рюкзаке', '#c9bfa8');
    saveDirty = true; refreshAll(); renderSkills();
  }

  /* ---- кнопки навыков на экране: 4 полосы по 10 (снизу, сверху, слева, справа) ---- */
  var skBtns = [], skPage = 0, skPhone = isMobile, SK_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
  (function () {
    var conts = [$('skBottom'), $('skTop'), $('skLeft'), $('skRight')];
    for (var s = 0; s < 40; s++) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'skill empty'; if (s >= 20) b.classList.add('empty-extra'); conts[Math.floor(s / 10)].appendChild(b); skBtns[s] = b;
      (function (s) { b.addEventListener('click', function () { useSkill(s); }); })(s);
    }
  })();
  function renderSkillBar() {
    for (var s = 0; s < 40; s++) {
      var id = S.bar[s], b = skBtns[s], g = Math.floor(s / 10), k = s % 10; b.hidden = s >= S.slotMax;
      var key = g === 0 ? SK_KEYS[k] : g === 1 ? '⇧' + SK_KEYS[k] : '';
      if (id === undefined || id < 0) { b.classList.add('empty'); b.innerHTML = '<span class="plus">+</span><span class="key">' + key + '</span><i class="cd"></i>'; b.style.color = ''; b.style.borderColor = ''; b.style.boxShadow = ''; b.style.background = ''; b.setAttribute('aria-label', 'Пустая ячейка навыка'); b.classList.add('empty'); continue; }
      var def = skDef(id); b.classList.remove('empty'); b.style.color = '#f7f0e0'; b.style.borderColor = skHex(def.col); b.style.boxShadow = skFrame(def).replace(/^.*?;color:#f7f0e0;/, '').replace(/^box-shadow:|;$/g, ''); b.style.background = 'radial-gradient(circle, ' + skHex(def.col) + '40 0%, rgba(0,0,0,.65) 78%)'; b.setAttribute('aria-label', def.name); b.title = def.name;
      b.innerHTML = skIcon(def, 'currentColor') + '<span class="key">' + key + '</span>' + (autoCombat() && !S.noAuto[id] && skDef(id).shape !== 'dash' ? '<span class="au">A</span>' : '') + (def.mp ? '<span class="cost">' + skMpOf(def) + '</span>' : '') + '<i class="cd"></i>';
    }
    var pb = $('skPageBtn'); if (pb) pb.innerHTML = '▤ ' + (skPage + 1) + '/4';
    var ab = $('b-auto'); if (ab) { ab.textContent = 'Авто: ' + (S.autoM ? 'вкл' : 'выкл'); ab.classList.toggle('go', !!S.autoM); }
  }
  function updateSkillBar() {
    for (var s = 0; s < 40; s++) {
      var b = skBtns[s]; if (b.style.display === 'none') continue;
      var cdEl = b.querySelector('.cd'); if (!cdEl) continue;
      cdEl.style.height = (S.cd[s] > 0 ? S.cd[s] / Math.max(1, S.cdMax[s]) * 100 : 0).toFixed(0) + '%';
      var id = S.bar[s]; b.classList.toggle('off', id >= 0 && id !== undefined && S.mp < skMpOf(skDef(id)));
    }
  }

  /* ---- панель навыков ---- */
  var skTab = -1, skSel = -1, skGrp = 0, skArm = -1, SK_GN = ['Низ', 'Верх', 'Лево', 'Право'];
  function skPerksHTML(def) {
    var h = '<div class="skperks" style="font-size:12px;margin:4px 0">';
    for (var r = 1; r <= 4; r++) h += '<div style="color:' + SK_RC[r] + ';opacity:' + (def.r >= r ? 1 : 0.4) + '">' + (def.r >= r ? '✔ ' : '🔒 ') + SK_RN[r] + ': ' + SK_PERK[r] + '</div>';
    return h + '</div>';
  }
  function skStatsHTML(def, lv) {
    var rows = '<tr><td>Откат</td><td>' + fx1(skCdOf(def, lv)) + ' с</td></tr><tr><td>Мана</td><td>' + (def.mp ? skMpOf(def) : 'нет') + '</td></tr>';
    if (def.mul) rows = '<tr><td>Урон</td><td>×' + fx1(def.mul * skLvK(lv)) + '</td></tr>' + rows;
    return '<table class="skt">' + rows + '</table>';
  }
  function skPlace(id, slot) {
    if (slot < 0 || slot >= S.slotMax) { toast('Сначала откройте эту ячейку книгой', '#c9a0ff'); return; }
    if (S.bar[slot] >= 0 && S.bar[slot] !== id && S.lockSk[S.bar[slot]]) { toast('🔒 Навык в этой ячейке закреплён', '#e07a6a'); return; }
    var cur = S.bar.indexOf(id); if (cur >= 0) S.bar[cur] = -1;
    S.bar[slot] = id; S.cd[slot] = 0; saveDirty = true;
  }
  function renderSkills() {
    var learned = [], id;
    for (id in S.skills) learned.push(+id);
    learned.sort(function (a, b) { return (skRar(b) - skRar(a)) || (S.skills[b] - S.skills[a]) || (a - b); });
    var placed = 0; S.bar.forEach(function (x) { if (x >= 0) placed++; });
    $('skCount').innerHTML = 'Изучено <b>' + learned.length + '</b> из ' + SK_TOTAL + ' · открыто ячеек <b>' + S.slotMax + ' / 40</b> · занято ' + placed;
    $('skGold').innerHTML = 'Золото <b>' + S.gold + '</b>';
    var bookCount = S.bag.filter(canLearnBook).length;
    var tools = '<button type="button" class="btn sm go" data-skact="learnall"' + (bookCount ? '' : ' disabled') + '>Изучить книги из рюкзака (' + bookCount + ')</button>' +
      '<button type="button" class="btn sm" data-skact="clear">Очистить</button>';
    $('skTools').innerHTML = tools;
    skGrp = Math.max(0, Math.min(skGrp, Math.floor((S.slotMax - 1) / 10)));
    var grp = '', maxGroups = Math.ceil(S.slotMax / 10);
    for (var gq = 0; gq < maxGroups; gq++) { var cnt0 = 0, lim0 = Math.min(10, S.slotMax - gq * 10); for (var kq = 0; kq < lim0; kq++) if (S.bar[gq * 10 + kq] >= 0) cnt0++; grp += '<button type="button" class="tab' + (skGrp === gq ? ' on' : '') + '" data-skgrp="' + gq + '">' + SK_GN[gq] + ' ' + cnt0 + '/' + lim0 + '</button>'; }
    $('skGroups').innerHTML = grp;
    var bar = '';
    for (var i = 0; i < Math.min(10, S.slotMax - skGrp * 10); i++) {
      var sl = skGrp * 10 + i, bid = S.bar[sl], arm = skArm === sl ? ' arm' : '', kl = skGrp === 0 ? SK_KEYS[i] : skGrp === 1 ? '⇧' + SK_KEYS[i] : (i + 1);
      if (bid === undefined || bid < 0) bar += '<div class="skslot empty' + arm + '" data-skslotpick="' + sl + '"><small>' + kl + '</small></div>';
      else { var bd = skDef(bid); bar += '<div class="skslot' + arm + (skSel === bid ? ' sel' : '') + '" style="' + skFrame(bd) + '" data-skslotpick="' + sl + '" draggable="true" title="' + bd.name + '">' + skIcon(bd, 'currentColor') + '<small>' + kl + '</small>' + (autoCombat() && !S.noAuto[bid] && bd.shape !== 'dash' ? '<b class="au">A</b>' : '') + (S.lockSk[bid] ? '<i class="lk">🔒</i>' : '') + '</div>'; }
    }
    $('skBar').innerHTML = bar;
    var cnt = [0, 0, 0, 0, 0]; learned.forEach(function (x) { cnt[skRar(x)]++; });
    var tabs = '<button type="button" class="tab' + (skTab < 0 ? ' on' : '') + '" data-sktab="-1">Все ' + learned.length + '</button>';
    for (var r = 4; r >= 0; r--) tabs += '<button type="button" class="tab' + (skTab === r ? ' on' : '') + '" style="color:' + SK_RC[r] + '" data-sktab="' + r + '">' + SK_RN[r].slice(0, 5) + '. ' + cnt[r] + '</button>';
    $('skTabs').innerHTML = tabs;
    var cells = '';
    learned.forEach(function (x) {
      var d = skDef(x); if (skTab >= 0 && d.r !== skTab) return;
      cells += '<div class="skcard' + (skSel === x ? ' sel' : '') + (S.bar.indexOf(x) >= 0 ? ' inbar' : '') + '" style="' + skFrame(d) + '" data-skp="' + x + '" draggable="true" title="' + d.name + '">' + skIcon(d, 'currentColor') + '<i class="lv">' + S.skills[x] + '</i></div>';
    });
    if (!cells) cells = '<p class="note" style="grid-column:1/-1">' + (learned.length ? 'В этой редкости пока пусто.' : 'Пока ни одного навыка. Подбирайте книги навыков и изучайте их в рюкзаке или кнопкой «Изучить книги из рюкзака» выше.') + '</p>';
    $('skGrid').innerHTML = cells;
    var dh = '';
    if (skSel >= 0 && S.skills[skSel]) {
      var sd = skDef(skSel), sv = S.skills[skSel], slot = S.bar.indexOf(skSel);
      dh = '<div class="skhead"><div class="skbig" style="' + skFrame(sd) + '">' + skIcon(sd, 'currentColor') + '</div><div><b style="color:' + sd.rc + '">' + sd.name + '</b><small>' + SK_SHN[sd.shape] + ' · ' + SK_RN[sd.r] + (sd.el >= 0 ? ' · ' + SK_EL[sd.el].n : '') + ' · ур. ' + sv + ' / ' + SK_MAX + '</small></div></div>' +
        '<p>' + skText(sd, sv) + '</p>' + skStatsHTML(sd, sv) + '<p class="skel">' + SK_EL[sd.el].n + ': ' + (SK_SUPSH[sd.shape] ? SK_SUP[sd.el] : SK_EFX[sd.el]) + '.</p>' + skPerksHTML(sd);
      if (sv < SK_MAX) { var cost = skCost(sd, sv); dh += '<p class="skup">Ур. ' + (sv + 1) + ': ' + (sd.mul ? 'урон ×' + fx1(sd.mul * skLvK(sv + 1)) + ', ' : '') + 'откат ' + fx1(skCdOf(sd, sv + 1)) + ' с</p><button class="btn go" type="button" data-skup="' + skSel + '"' + (S.gold < cost ? ' disabled' : '') + '>Усилить · ' + cost + ' з.</button>'; }
      else dh += '<p class="skup">Максимальный уровень</p>';
      dh += '<div class="skslots">';
      if (skArm >= 0) dh += '<button class="btn sm go" type="button" data-skact="place">В ячейку ' + (skArm + 1) + '</button>';
      if (slot >= 0) dh += '<button class="btn sm' + (S.lockSk[skSel] ? ' go' : '') + '" type="button" data-skact="lock">' + (S.lockSk[skSel] ? '🔒 Закреплён' : '🔓 Закрепить') + '</button>' + (S.lockSk[skSel] ? '' : '<button class="btn sm" type="button" data-skact="remove">Снять</button>');
      dh += '</div>';
      dh += '<p class="skup">' + (slot >= 0 ? 'Стоит в ячейке ' + (slot + 1) + ' (' + SK_GN[Math.floor(slot / 10)] + ').' : 'Выберите пустую ячейку выше и нажмите на навык, чтобы поставить.') + '</p>';
    } else dh = '<p class="note">Открыто ячеек: ' + S.slotMax + ' из 40. Начните с трёх; новые ячейки открываются книгами расширения. Выберите открытую ячейку, затем навык. Применяйте навыки вручную в бою. Всего в игре ' + SK_TOTAL + ' навыков.</p>';
    $('skDetail').innerHTML = dh;
  }
  function skNextEmpty(from) { var end = Math.min(S.slotMax, (skGrp + 1) * 10); for (var k = 1; k <= end; k++) { var s = (from + k) % end; if (S.bar[s] < 0 && Math.floor(s / 10) === skGrp) return s; } return -1; }
  $('skillPanel').addEventListener('click', function (e) {
    var t = e.target.closest('[data-skp],[data-sktab],[data-skup],[data-skact],[data-skgrp],[data-skslotpick]'); if (!t) return;
    sfxInit();
    if (t.hasAttribute('data-skp')) {
      skSel = +t.getAttribute('data-skp');
      if (skArm >= 0) { skPlace(skSel, skArm); skArm = skNextEmpty(skArm); }
    } else if (t.hasAttribute('data-sktab')) skTab = +t.getAttribute('data-sktab');
    else if (t.hasAttribute('data-skgrp')) { skGrp = +t.getAttribute('data-skgrp'); skArm = -1; }
    else if (t.hasAttribute('data-skslotpick')) { var sp = +t.getAttribute('data-skslotpick'); skArm = skArm === sp ? -1 : sp; if (S.bar[sp] >= 0) skSel = S.bar[sp]; }
    else if (t.hasAttribute('data-skup')) {
      var id = +t.getAttribute('data-skup'), def = skDef(id), lv = S.skills[id], cost = skCost(def, lv);
      if (lv < SK_MAX && S.gold >= cost) { S.gold -= cost; S.skills[id] = lv + 1; sfx('level'); skRing(player.x, player.y, player.z, def.col, 2.4, 0.5); toast('Навык усилен: <b style="color:' + def.rc + '">' + def.name + '</b> ур. ' + (lv + 1), def.rc); saveDirty = true; }
    } else {
      var a = t.getAttribute('data-skact');
      if (a === 'fuse' || a === 'auto' || a === 'autoskill' || a === 'fill') return;
      if (a === 'learnall') { learnUsefulBooks(); }
      else if (a === 'auto') { if (autoCombat()) S.autoM = false; else { S.autoM = true; S.opt.combat = true; } saveDirty = true; }
      else if (a === 'autoskill') { if (S.noAuto[skSel]) delete S.noAuto[skSel]; else S.noAuto[skSel] = 1; saveDirty = true; }
      else if (a === 'place') { if (skArm >= 0) { skPlace(skSel, skArm); skArm = skNextEmpty(skArm); } }
      else if (a === 'lock') { if (S.lockSk[skSel]) delete S.lockSk[skSel]; else S.lockSk[skSel] = 1; saveDirty = true; }
      else if (a === 'remove') { var cu = S.bar.indexOf(skSel); if (cu >= 0 && S.lockSk[skSel]) toast('🔒 Навык закреплён — сними замок', '#e07a6a'); else if (cu >= 0) { S.bar[cu] = -1; saveDirty = true; } }
      else if (a === 'clear') { for (var q = 0; q < 40; q++) if (!S.lockSk[S.bar[q]]) S.bar[q] = -1; skArm = -1; saveDirty = true; }
      else if (a === 'fill') { skFill(); }
    }
    renderSkills(); renderSkillBar();
  });
  var skDrag = null;
  $('skillPanel').addEventListener('dragstart', function (e) {
    var c = e.target.closest && e.target.closest('[data-skp],[data-skslotpick]'); if (!c) return;
    if (c.hasAttribute('data-skp')) skDrag = { id: +c.getAttribute('data-skp'), from: -1 };
    else { var sp = +c.getAttribute('data-skslotpick'); if (!(S.bar[sp] >= 0)) { e.preventDefault(); return; } skDrag = { id: S.bar[sp], from: sp }; }
    skSel = skDrag.id; try { e.dataTransfer.setData('text/plain', 'sk'); e.dataTransfer.effectAllowed = 'move'; } catch (x) {}
  });
  $('skillPanel').addEventListener('dragover', function (e) { if (skDrag && e.target.closest && e.target.closest('[data-skslotpick],.skcards,[data-skp]')) e.preventDefault(); });
  $('skillPanel').addEventListener('drop', function (e) {
    var d = skDrag; skDrag = null; if (!d) return;
    var t = e.target.closest && e.target.closest('[data-skslotpick]');
    if (t) {
      e.preventDefault(); var to = +t.getAttribute('data-skslotpick'), disp = S.bar[to];
      if (d.from === to) return;
      if (disp >= 0 && S.lockSk[disp]) { toast('🔒 Навык в этой ячейке закреплён', '#e07a6a'); return; }
      if (d.from >= 0) { S.bar[d.from] = disp >= 0 ? disp : -1; S.cd[d.from] = 0; } else { var cu = S.bar.indexOf(d.id); if (cu >= 0) S.bar[cu] = -1; }
      S.bar[to] = d.id; S.cd[to] = 0; saveDirty = true; skArm = -1;
    } else if (d.from >= 0) { e.preventDefault(); if (S.lockSk[d.id]) { toast('🔒 Навык закреплён — сними замок', '#e07a6a'); return; } S.bar[d.from] = -1; saveDirty = true; }
    else return;
    sfxInit(); renderSkills(); renderSkillBar();
  });
  $('skillPanel').addEventListener('dragend', function () { skDrag = null; });
  $('b-skills').addEventListener('click', function () { sfxInit(); togglePanel('skillPanel'); });
  function syncDepthBack() { var b = $('lvBack'), d = LV && GAME_MODE !== 'travel' ? expeditionState().back : 0; b.hidden = !d || !LV || d === LV.depth; if (!b.hidden) b.textContent = '↩ Вернуться на глубину ' + d; }
  $('b-lvl').addEventListener('click', function () { sfxInit(); var lp = $('lvPop'); lp.hidden = !lp.hidden; if (!lp.hidden) { lp.firstChild.textContent = 'Сейчас глубина ' + LV.depth + ':'; syncDepthBack(); } $('lvInput').value = ''; });
  function goDepth(nd) {
    if (RELEASE && !DEVON) { toast('Для перехода войди в портал на локации.','#c9a6ff'); return; }
    nd = Math.max(1, Math.min(100000, Math.round(nd) || 1));
    if (nd === LV.depth) return;
    if (GAME_MODE !== 'travel' && !expeditionState().anchors[nd] && nd !== expeditionState().back) { toast('Эта глубина ещё не открыта. Найдите лагерь перехода.', '#ffd36b'); return; }
    if (GAME_MODE !== 'travel') expeditionState().back = LV.depth;
    toast('Переход на глубину ' + nd, '#c9a6ff'); player.dest = null; player.target = null; startLevel(nd, false); setTimeout(function () { var lp = $('lvPop'); if (!lp.hidden) { lp.firstChild.textContent = 'Сейчас глубина ' + LV.depth + ':'; syncDepthBack(); } }, 1500);
  }
  $('lvPop').addEventListener('click', function (e) {
    if (e.target.closest('[data-lv="x"]')) { $('lvPop').hidden = true; return; }
    if (transitioning || S.paused) return;
    if (e.target.id === 'lvBack') { goDepth(expeditionState().back); return; }
    var b = e.target.closest('[data-lv]'); if (b) { goDepth(LV.depth + (+b.getAttribute('data-lv'))); return; }
    if (e.target.id === 'lvGo') goDepth(+$('lvInput').value);
  });
  $('lvInput').addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter' && !transitioning) goDepth(+$('lvInput').value); });
  var AUTO_OPTS = [['fuse', 'Сливать 3 одинаковые книги в ступень выше'], ['train', 'Тратить золото на тренировку'], ['buffs', 'Поддерживать баффы включёнными'], ['safe', 'Точить шмот только до +5 (выкл: до +10, с риском)'], ['combat', 'Навыки в бою (в 8 м от врага)'], ['books', 'Изучать книги и продавать ненужные'], ['sellBooks', 'Продавать книги уже изученных навыков'], ['slotbooks', 'Изучать расширение скиллов'], ['equip', 'Надевать лучший шмот'], ['junk', 'Продавать мусор: слабее надетого и без нового свойства'], ['bagup', 'Использовать расширения рюкзака'], ['fill', 'Расставлять и менять навыки на панели'], ['upSk', 'Усиливать навыки'], ['upGear', 'Затачивать шмот (до +5)']];
  function renderAutoPop() {
    var h = '<div class="aphead"><button type="button" class="btn' + (S.autoM ? ' go' : '') + '" data-ap="master">Авто: ' + (S.autoM ? 'ВКЛ' : 'ВЫКЛ') + '</button> <span class="note">' + autoTimeText() + '</span></div><div class="aplist">';
    if (S.invAuto.configured) h += '<div class="note">Экипировка и продажа управляются в инвентаре → Авто.</div>';
    AUTO_OPTS.forEach(function (o) { if (S.invAuto.configured && (o[0] === 'equip' || o[0] === 'junk')) return; h += '<button type="button" class="btn sm aprow' + (autoOpt(o[0]) ? ' go' : '') + '" data-ap="' + o[0] + '"><span>' + (autoOpt(o[0]) ? '✔' : '✖') + '</span> ' + o[1] + '</button>'; });
    h += '</div><div class="apact"><button type="button" class="btn sm" data-ap="now">Сделать сейчас</button><button type="button" class="btn sm" data-ap="fillnow">Расставить навыки</button><button type="button" class="btn sm warn" data-ap="clear">Снять все навыки</button><button type="button" class="btn sm go" data-ap="close">Закрыть</button></div>';
    $('autoPop').innerHTML = h;
  }
  $('b-auto').addEventListener('click', function () { sfxInit(); var ap = $('autoPop'); ap.hidden = !ap.hidden; if (!ap.hidden) renderAutoPop(); });
  $('autoPop').addEventListener('click', function (e) {
    var b = e.target.closest('[data-ap]'); if (!b) return; sfxInit(); var k = b.getAttribute('data-ap');
    if (k === 'master') { if (!S.autoM && !autoAllowed()) return; S.autoM = !S.autoM; if (S.autoM) autoAllT = 0; }
    else if (k === 'close') { $('autoPop').hidden = true; return; }
    else if (k === 'now') { autoAll(false); }
    else if (k === 'fillnow') { skFill(); }
    else if (k === 'clear') { for (var q = 0; q < 40; q++) if (!S.lockSk[S.bar[q]]) S.bar[q] = -1; skArm = -1; }
    else S.opt[k] = !autoOpt(k);
    saveDirty = true; renderSkillBar(); renderAutoPop(); if (!$('skillPanel').hidden) renderSkills();
  });
  renderSkillBar();

  /* ---- данные игры для анализа ---- */
  function teleLevel() { var T = S.tele; if (T.levels.length > 400) T.levels.shift(); T.levels.push({ d: LV ? LV.depth : 0, b: LV && LV.b ? LV.b.id : '', t: Math.round(T.play), lvl: S.level, kills: S.kills, gold: S.gold }); }
  function teleCollect() {
    var T = S.tele, sk = [], k;
    for (k in S.skills) { var df = skDef(+k); sk.push({ id: +k, n: df.name, r: df.r, shape: df.shape, el: df.el, lv: S.skills[k], used: T.skillUse[k] || 0, onBar: S.bar.indexOf(+k) >= 0, auto: autoCombat() && !S.noAuto[k] }); }
    var eq = {}; SLOTS.forEach(function (s) { var q = S.eq[s]; eq[s] = q ? { n: q.name, tier: q.tier, plus: q.plus, score: Math.round(itemScore(q)), aff: q.aff.length } : null; });
    return { game: 'Остров Заката', v: 30, at: new Date().toISOString(), device: isMobile ? 'phone' : 'desktop', depth: LV ? LV.depth : 0, biome: LV && LV.b ? LV.b.id : '',
      hero: { level: S.level, xp: S.xp, kills: S.kills, gold: S.gold, hpMax: S.maxHp, mpMax: S.maxMp, armor: S.armor, bagUsed: S.bag.length, bagMax: S.bagMax, eq: eq },
      settings: { autoMaster: !!S.autoM, autoOpt: S.opt, noAuto: Object.keys(S.noAuto).length },
      skills: sk, barFilled: S.bar.filter(function (x) { return x >= 0; }).length,
      stats: { playMin: Math.round(T.play / 6) / 10, deaths: T.deaths, deathLog: T.deathLog, chestsByRarity: T.chests, killsByType: T.killT, autoAllRuns: T.autoAll },
      art: { own: S.art ? Object.keys(S.art.own || {}).filter(function (k) { return S.art.own[k]; }) : [], eq: S.art ? S.art.eq : [], all: S.art ? !!S.art.all : false },
      skin: S.look, fxl: S.fxl ? { cur: S.fxl.cur, own: Object.keys(S.fxl.own || {}), prog: S.fxl.prog } : null,
      arena: { active: !!(typeof ARENA !== 'undefined' && ARENA), wave: typeof ARENA !== 'undefined' && ARENA ? ARENA.wave : 0, max: typeof ARENA !== 'undefined' && ARENA ? ARENA.max : 0, dif: typeof ARENA_DIF !== 'undefined' ? ARENA_DIF : 1 },
      pets: S.pets ? S.pets.length : 0, bagUsed: S.bag ? S.bag.length : 0, buffs: S.buffs ? Object.keys(S.buffs).length : 0,
      perf: perfSummary(), levels: T.levels };
  }
  (function () {
    var box = document.createElement('div'); box.id = 'dataBox'; box.hidden = true;
    box.style.cssText = 'position:fixed;inset:0;z-index:90;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center;padding:14px';
    box.innerHTML = '<div style="background:#1a120d;border:1px solid #8a6a3a;border-radius:12px;padding:14px;max-width:560px;width:100%;color:#f2e4c8;font:14px sans-serif"><b>Данные игры для анализа</b><p style="margin:6px 0">Нажми «Копировать» и вставь текст в чат с Claude. Если не скопировалось, выдели весь текст в окошке и скопируй вручную.</p><textarea id="dataTxt" readonly style="width:100%;height:150px;background:#0e0906;color:#cdbf9f;border:1px solid #5a4630;border-radius:6px;font:11px monospace"></textarea><div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap"><button class="btn sm go" type="button" id="dataCopy">Копировать</button><button class="btn sm" type="button" id="dataClose">Закрыть</button></div><small id="dataMsg" style="display:block;margin-top:6px;color:#9fd49f"></small></div>';
    document.body.appendChild(box);
    function msg(t) { $('dataMsg').textContent = t; }
    $('dataClose').addEventListener('click', function () { box.hidden = true; });
    $('dataCopy').addEventListener('click', function () {
      var ta = $('dataTxt'); ta.focus(); ta.select();
      try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(ta.value).then(function () { msg('Скопировано'); }, function () { try { document.execCommand('copy'); msg('Скопировано'); } catch (e) { msg('Выдели текст и скопируй вручную'); } }); } else { document.execCommand('copy'); msg('Скопировано'); } } catch (e) { msg('Выдели текст и скопируй вручную'); }
    });
    $('mData').addEventListener('click', function () { $('dataTxt').value = JSON.stringify(teleCollect()); box.hidden = false; msg(''); });
  })();


// ===== monsters =====
// Виды врагов, модели и поведение.
  /* ================= РАСШИРЕНИЕ ВРАГОВ: семейства, звери, элита, боссы ================= */
  var _gc = {}, _mc = {};
  function cgeo(C) { var a = Array.prototype.slice.call(arguments, 1), k = C.name + a.join(); return _gc[k] || (_gc[k] = new (Function.prototype.bind.apply(C, [null].concat(a)))()); }
  function cmat(k, f) { return _mc[k] || (_mc[k] = f()); }
  var eShots = [], eAoe = [];
  var sphG = cgeo(THREE.SphereGeometry, 0.22, 8, 6), discG = new THREE.CircleGeometry(1, 28);
  TYPES.archer = { hp: 0.7, dmg: 0.9, spd: 1.0, sc: 0.95, xp: 1.3, label: ' · лучник', sp: 'archer' };
  TYPES.bomber = { hp: 0.5, dmg: 1.0, spd: 1.55, sc: 0.85, xp: 1.2, label: ' · подрывник', sp: 'bomber' };
  TYPES.healer = { hp: 0.9, dmg: 0.5, spd: 0.95, sc: 0.95, xp: 1.6, label: ' · шаман', sp: 'healer' };
  TYPES.summoner = { hp: 1.1, dmg: 0.7, spd: 0.9, sc: 1.05, xp: 1.8, label: ' · призыватель', sp: 'summoner' };
  TYPES.tank = { hp: 3.0, dmg: 1.1, spd: 0.7, sc: 1.5, xp: 2.2, label: ' · страж', sp: 'tank' };
  TYPES.charger = { hp: 1.3, dmg: 1.2, spd: 1.0, sc: 1.2, xp: 1.6, label: ' · таран', sp: 'charger' };
  TYPES.wolf = { hp: 0.8, dmg: 0.9, spd: 1.65, sc: 1.0, xp: 1.0, label: '', beast: 'wolf', name: 'Дикий волк' };
  TYPES.slime = { hp: 1.5, dmg: 0.8, spd: 0.7, sc: 1.1, xp: 1.2, label: '', beast: 'slime', name: 'Слизень', sp: 'slime' };
  TYPES.wisp = { hp: 0.6, dmg: 1.0, spd: 1.1, sc: 1.0, xp: 1.5, label: '', beast: 'wisp', name: 'Блуждающий огонь', sp: 'wisp' };
  var SPECIALS = ['archer', 'bomber', 'healer', 'summoner', 'tank', 'charger'];
  function rnd(a) { return a[Math.floor(Math.random() * a.length)]; }
  function beastKind() {
    var b = LV.b, id = b.id;
    if (id === 'crypt' || id === 'void' || id === 'titan' || id === 'crystal' || id === 'rainbow' || id === 'amber') return 'wisp';
    return b.kind === 'cave' ? 'slime' : 'wolf';
  }
  pickType = function (c) {
    var d = LV ? LV.depth : 1;
    if (d <= 2 || (c && c.idx < 1 && d < 4)) { if (d === 1 && c.idx < 2) return 'grunt'; var r0 = R(); return r0 < 0.6 ? 'grunt' : r0 < 0.8 ? 'scout' : 'brute'; }
    var r = R(), pS = Math.min(0.4, 0.08 + d * 0.006), pB = Math.min(0.25, 0.08 + d * 0.004);
    if (r < pS) return rnd(SPECIALS);
    if (r < pS + pB) return beastKind();
    r = R(); return r < 0.5 ? 'grunt' : r < 0.75 ? 'scout' : 'brute';
  };
  function makeBeastMesh(kind, bio) {
    var g = new THREE.Group(), G = bio.gob, skin = gm(kind === 'wolf' ? 0x6a6a72 : G.skin), legs = [], bodyN;
    var arm = new THREE.Group(); arm.position.set(0, 0.9, 0); g.add(arm);
    if (kind === 'wolf') {
      bodyN = new THREE.Group(); bodyN.position.y = 0.66; g.add(bodyN);
      var bd = new THREE.Mesh(cgeo(THREE.BoxGeometry, 0.5, 0.45, 1.1), skin); bd.position.y = -0.1; bd.castShadow = true; bodyN.add(bd);
      var hd = new THREE.Mesh(cgeo(THREE.BoxGeometry, 0.4, 0.38, 0.5), skin); hd.position.set(0, 0.1, 0.7); bodyN.add(hd);
      var sn = new THREE.Mesh(cgeo(THREE.BoxGeometry, 0.2, 0.2, 0.3), gm(0x45454c)); sn.position.set(0, 0.04, 1.05); bodyN.add(sn);
      [-1, 1].forEach(function (s) { var e = new THREE.Mesh(cgeo(THREE.ConeGeometry, 0.09, 0.22, 4), skin); e.position.set(s * 0.15, 0.36, 0.62); bodyN.add(e); var ey = new THREE.Mesh(sphG, gm(0xffd040, { basic: true })); ey.scale.setScalar(0.35); ey.position.set(s * 0.12, 0.16, 0.92); bodyN.add(ey); });
      var tl = new THREE.Mesh(cgeo(THREE.ConeGeometry, 0.1, 0.6, 5), skin); tl.position.set(0, 0.0, -0.8); tl.rotation.x = -1.9; bodyN.add(tl);
      [-1, 1].forEach(function (s) { var pv = new THREE.Group(); pv.position.set(s * 0.18, 0.4, s > 0 ? 0.35 : -0.35); var lg = new THREE.Mesh(cgeo(THREE.BoxGeometry, 0.14, 0.5, 0.14), skin); lg.position.y = -0.25; pv.add(lg); g.add(pv); legs.push(pv); });
    } else if (kind === 'slime') {
      bodyN = new THREE.Mesh(cgeo(THREE.SphereGeometry, 0.62, 14, 10), cmat('slime' + G.skin, function () { return new THREE.MeshStandardMaterial({ color: new THREE.Color(G.skin).lerp(new THREE.Color(0x40ff90), 0.45), transparent: true, opacity: 0.82, roughness: 0.3, emissive: 0x104020 }); }));
      bodyN.scale.set(1, 0.8, 1); bodyN.position.y = 0.66; bodyN.castShadow = true; g.add(bodyN);
      [-1, 1].forEach(function (s) { var ey = new THREE.Mesh(sphG, gm(0x102010, { basic: true })); ey.position.set(s * 0.2, 0.86, 0.5); g.add(ey); });
      for (var k = 0; k < 2; k++) legs.push(new THREE.Group());
    } else {
      bodyN = new THREE.Group(); bodyN.position.y = 0.66; g.add(bodyN);
      var core = new THREE.Mesh(cgeo(THREE.SphereGeometry, 0.4, 12, 10), cmat('core', function () { return new THREE.MeshBasicMaterial({ color: 0x9ae8ff, fog: false }); })); core.position.y = 0.9; g.add(core);
      var halo = new THREE.Mesh(cgeo(THREE.SphereGeometry, 0.62, 12, 10), cmat('halo', function () { return new THREE.MeshBasicMaterial({ color: 0x60b8ff, transparent: true, opacity: 0.28, fog: false, depthWrite: false }); })); halo.position.y = 0.9; g.add(halo);
      g.userData.core = core; g.userData.halo = halo;
      for (var k2 = 0; k2 < 2; k2++) legs.push(new THREE.Group());
    }
    var hit = new THREE.Mesh(GG.hit, hitMat); hit.position.y = 0.95; g.add(hit);
    g.userData.legs = legs; g.userData.arm = arm; g.userData.body = bodyN; g.userData.beast = kind;
    return g;
  }
  function addDeco(mesh, tp) {
    var sp = tp.sp;
    if (sp === 'archer') { var bw = new THREE.Mesh(cgeo(THREE.TorusGeometry, 0.35, 0.03, 5, 12, 3.2), gm(0x6a4a2a)); bw.position.set(-0.45, 0.95, 0.2); bw.rotation.y = Math.PI / 2; mesh.add(bw); }
    else if (sp === 'bomber') { var br = new THREE.Mesh(cgeo(THREE.CylinderGeometry, 0.28, 0.28, 0.4, 8), gm(0x5a3a22)); br.position.set(0, 0.85, -0.35); mesh.add(br); var fu = new THREE.Mesh(sphG, gm(0xff6020, { basic: true })); fu.scale.setScalar(0.5); fu.position.set(0, 1.12, -0.35); mesh.add(fu); }
    else if (sp === 'healer') { var orb = new THREE.Mesh(sphG, gm(0x60ff90, { basic: true })); orb.scale.setScalar(1.3); orb.position.set(0.5, 1.5, 0.1); mesh.add(orb); var st = new THREE.Mesh(cgeo(THREE.CylinderGeometry, 0.03, 0.03, 1.6, 5), gm(0x6a4a2a)); st.position.set(0.5, 0.8, 0.1); mesh.add(st); }
    else if (sp === 'summoner') { var ro = new THREE.Mesh(cgeo(THREE.TorusGeometry, 0.4, 0.04, 6, 16), gm(0xc060ff, { basic: true })); ro.position.y = 1.9; ro.rotation.x = Math.PI / 2; mesh.add(ro); }
    else if (sp === 'tank') { var sh = new THREE.Mesh(cgeo(THREE.CylinderGeometry, 0.5, 0.5, 0.1, 10), gm(0x9aa0aa)); sh.position.set(-0.5, 0.85, 0.2); sh.rotation.z = Math.PI / 2; mesh.add(sh); var hm = new THREE.Mesh(cgeo(THREE.SphereGeometry, 0.36, 8, 6, 0, 6.283, 0, 1.5), gm(0x9aa0aa)); hm.position.y = 1.3; mesh.add(hm); }
    else if (sp === 'charger') { [-1, 1].forEach(function (s) { var hn = new THREE.Mesh(cgeo(THREE.ConeGeometry, 0.1, 0.5, 5), gm(0xeeeeee)); hn.position.set(s * 0.25, 1.5, 0.15); hn.rotation.z = -s * 0.7; mesh.add(hn); }); }
  }
  function mkElite(g) {
    g.elite = true; g.maxHp = Math.round(g.maxHp * 3); g.hp = g.maxHp; g.dmg *= 1.4; g.baseScale *= 1.25; g.xpK *= 3; g.pierce = (g.pierce || 0) + 0.2;
    g.name = '★ ' + g.name;
    var st = new THREE.Mesh(cgeo(THREE.OctahedronGeometry, 0.2, 0), cmat('star', function () { return new THREE.MeshBasicMaterial({ color: 0xffd040, fog: false }); })); st.position.y = 2.1; g.mesh.add(st); g.mesh.userData.star = st;
  }
  function extInit(g, o) {
    var d = LV ? LV.depth : 1, tp = TYPES[g.type];
    if (g.boss) { g.dmg *= 1 + Math.min(20, d / 250); g.maxHp = Math.round(g.maxHp * (1 + d / 600) * Math.max(1, d / 1000) * 2); g.hp = g.maxHp; }
    else { g.dmg *= 1 + Math.min(40, d / 200); g.maxHp = Math.round(g.maxHp * (1 + d / 600) * Math.max(1, d / 1000)); g.hp = g.maxHp; }
    g.pierce = Math.min(0.5, d / 1500);
    if (tp && tp.beast) g.name = tp.name + ' · ур. ' + g.lvl;
    if (tp && tp.sp) { g.ext = tp.sp; g.cd1 = 1 + R() * 2; addDeco(g.mesh, tp); }
    if (o && o.minion) { g.minion = true; g.xpK = 0.1; }
    if (g.boss) { g.ext = g.ext || 'boss'; g.phase = 0; g.cd1 = 4; g.cd2 = 7; g.bsig = LV.depth % 4; }
    else if (!g.minion && !DBG.noElite && d >= 3 && Math.random() < Math.min(0.08, 0.01 + d * 0.002)) mkElite(g);
  }
  /* --- снаряды и зоны --- */
  function eShoot(g, dmgK, pierce, spd, col) {
    var dx = player.x - g.x, dz = player.z - g.z, dd = Math.hypot(dx, dz) || 1;
    eShotAt(g.x, g.y + 1.2 * g.baseScale, g.z, dx / dd, dz / dd, g.dmg * dmgK, g.lvl, pierce, spd || 13, col);
    g.swing = 0.3;
  }
  function eShotAt(x, y, z, ux, uz, dmg, lvl, pierce, spd, col) {
    var m = new THREE.Mesh(sphG, new THREE.MeshBasicMaterial({ color: col || 0xff8040, fog: false })); m.scale.setScalar(1.3); m.position.set(x, y, z); scene.add(m);
    eShots.push({ m: m, x: x, y: y, z: z, vx: ux * spd, vz: uz * spd, dmg: dmg, lvl: lvl, pierce: pierce, life: 3 });
  }
  function telegraph(x, z, r, delay, dmg, lvl, pierce, col, stun) {
    var mat = new THREE.MeshBasicMaterial({ color: col || 0xff3020, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false, fog: false });
    var m = new THREE.Mesh(discG, mat); m.rotation.x = -Math.PI / 2; m.position.set(x, H(x, z) + 0.12, z); m.scale.setScalar(r); scene.add(m);
    eAoe.push({ m: m, x: x, z: z, r: r, t: delay, t0: delay, dmg: dmg, lvl: lvl, pierce: pierce, col: col || 0xff3020 });
  }
  function extTick(dt) {
    var i;
    for (i = eShots.length - 1; i >= 0; i--) {
      var s = eShots[i]; s.life -= dt; s.x += s.vx * dt; s.z += s.vz * dt; s.m.position.set(s.x, s.y, s.z);
      var hitP = !S.dead && Math.hypot(player.x - s.x, player.z - s.z) < 0.9 && Math.abs((player.y + 1) - s.y) < 2;
      if (hitP) damagePlayer(s.dmg, s.lvl, s.pierce, true);
      if (hitP || s.life <= 0 || !canStand(s.x, s.z)) { scene.remove(s.m); s.m.material.dispose(); eShots.splice(i, 1); }
    }
    for (i = eAoe.length - 1; i >= 0; i--) {
      var a = eAoe[i]; a.t -= dt; a.m.material.opacity = 0.18 + 0.4 * (1 - Math.max(0, a.t) / a.t0);
      if (a.t <= 0) {
        if (!S.dead && Math.hypot(player.x - a.x, player.z - a.z) < a.r) damagePlayer(a.dmg, a.lvl, a.pierce, true);
        addRing(a.x, H(a.x, a.z), a.z, a.col, a.r * 1.1, 0.5); sfx('nova');
        scene.remove(a.m); a.m.material.dispose(); eAoe.splice(i, 1);
      }
    }
  }
  function extClear() {
    eShots.forEach(function (s) { scene.remove(s.m); }); eShots = [];
    eAoe.forEach(function (a) { scene.remove(a.m); }); eAoe = [];
  }
  function minionsOf(g) { var n = 0; for (var i = 0; i < goblins.length; i++) if (goblins[i].owner2 === g && !goblins[i].dead) n++; return n; }
  function summonAt(g, type, n, lvlOff) {
    for (var k = 0; k < n; k++) {
      var a = R() * 6.283, rr = 2 + R() * 1.5, x = g.x + Math.cos(a) * rr, z = g.z + Math.sin(a) * rr;
      if (!canStand(x, z)) { x = g.x; z = g.z; }
      var m = spawnGoblin(x, z, false, -1, Math.max(1, g.lvl - (lvlOff || 3)), { type: type, minion: true, ease: 0.55 });
      m.owner2 = g; m.state = 'chase'; m.maxHp = Math.max(6, Math.round(m.maxHp * 0.6)); m.hp = m.maxHp;
      addRing(x, m.y, z, 0xc060ff, 1.6, 0.5);
    }
  }
  /* --- пассивные способности (каждый кадр, любое состояние) --- */
  function extPassive(g, dt) {
    if (g.cd1 !== undefined) g.cd1 -= dt;
    var dOff = g.ext && dbgMobOff(g);
    if (g.ext === 'healer' && g.cd1 <= 0 && !dOff) {
      g.cd1 = 3; var did = false;
      for (var i = 0; i < goblins.length; i++) {
        var o = goblins[i]; if (o.dead || o.isHut || o.hp >= o.maxHp) continue;
        if (Math.hypot(o.x - g.x, o.z - g.z) < 9) { o.hp = Math.min(o.maxHp, o.hp + o.maxHp * 0.14); floatText(o.x, o.y + 2.2 * o.baseScale, o.z, '+', '#60ff90', 14); did = true; }
      }
      if (did) addRing(g.x, g.y, g.z, 0x60ff90, 9, 0.6);
    }
    if (g.ext === 'wisp' && g.mesh.userData.core) { g.mesh.userData.core.position.y = 1.0 + Math.sin(performance.now() * 0.004 + g.ph) * 0.18; }
    if (g.mesh.userData.star) g.mesh.userData.star.rotation.y += dt * 3;
    if (g.ext === 'boss' && g.state === 'chase' && !dOff) bossTick(g, dt);
  }
  function bossTick(g, dt) {
    if (g.dragon) return dragonTick(g, dt);
    var hpK = g.hp / g.maxHp, d = LV.depth;
    if (g.phase === 0 && hpK < 0.66) { g.phase = 1; g.speed *= 1.15; toast('<b>' + g.name.split(' · ')[0] + ' ревёт!</b> Фаза 2', '#ff9a6a'); sfx('nova'); addRing(g.x, g.y, g.z, 0xff6030, 10, 0.8); summonAt(g, rnd(['grunt', 'archer', 'charger']), 3, 4); }
    if (g.phase === 1 && hpK < 0.33) { g.phase = 2; g.speed *= 1.15; g.dmg *= 1.3; toast('<b>Ярость!</b> Фаза 3', '#ff5a4a'); sfx('nova'); addRing(g.x, g.y, g.z, 0xff2020, 12, 0.9); summonAt(g, rnd(['bomber', 'healer', 'archer']), 3, 4); }
    g.cd2 -= dt;
    if (g.cd2 <= 0) {
      g.cd2 = 7 - g.phase * 1.3 + R() * 1.5;
      var pr = Math.random(), sg = g.bsig;
      if (pr < 0.4 || (sg === 0)) telegraph(g.x, g.z, 5.6, 1.0, g.dmg * 1.7, g.lvl, 0.5, 0xff3020);
      else if (sg === 1) { var n = 10 + g.phase * 3; for (var k = 0; k < n; k++) { var a = k / n * 6.283; eShotAt(g.x, g.y + 1.4, g.z, Math.cos(a), Math.sin(a), g.dmg * 0.7, g.lvl, 0.3, 9, 0xff8040); } sfx('nova'); }
      else if (sg === 2) { for (var m = 0; m < 3 + g.phase; m++) { var px = player.x + (R() - 0.5) * 9, pz = player.z + (R() - 0.5) * 9; if (canStand(px, pz)) telegraph(px, pz, 2.8, 1.2 + m * 0.25, g.dmg * 1.3, g.lvl, 0.4, 0xc060ff); } }
      else { if (minionsOf(g) < 4) summonAt(g, rnd(['grunt', 'scout', 'archer']), 2, 4); else telegraph(g.x, g.z, 5.6, 1.0, g.dmg * 1.7, g.lvl, 0.5, 0xff3020); }
    }
  }
  /* --- ИИ в состоянии chase: true = способность сама двигает/атакует --- */
  function keepDist(g, dp, dxp, dzp, lo, hi, dt) {
    g.face = Math.atan2(dxp, dzp);
    if (dp < lo) moveG(g, g.x - dxp / dp * 5, g.z - dzp / dp * 5, g.speed, dt);
    else if (dp > hi) moveG(g, player.x, player.z, g.speed, dt);
  }
  function extAI(g, dt, dp, dxp, dzp) {
    var e = g.ext; if (e && dbgMobOff(g)) return false;
    if (e === 'archer') { keepDist(g, dp, dxp, dzp, 5, 11, dt); if (dp < 16 && g.cd1 <= 0 && lineClear(g.x, g.z, player.x, player.z)) { g.cd1 = 2.2 + R() * 0.6; eShoot(g, 0.9, g.pierce + 0.2, 13, 0xffd070); } return true; }
    if (e === 'wisp') { keepDist(g, dp, dxp, dzp, 6, 11, dt); if (dp < 17 && g.cd1 <= 0) { g.cd1 = 2.6 + R() * 0.8; eShoot(g, 1.0, g.pierce + 0.45, 10, 0x80d8ff); } return true; }
    if (e === 'healer') { keepDist(g, dp, dxp, dzp, 7, 12, dt); if (dp < 14 && g.atkCd <= 0) { g.atkCd = 3; eShoot(g, 0.6, g.pierce, 11, 0x60ff90); } return true; }
    if (e === 'summoner') {
      keepDist(g, dp, dxp, dzp, 6, 10, dt);
      if (g.cd1 <= 0) { g.cd1 = 8; if (minionsOf(g) < 4) { summonAt(g, 'grunt', 2, 3); g.swing = 0.3; } }
      return true;
    }
    if (e === 'bomber') {
      if (dp < 2.4) { telegraph(g.x, g.z, 3.8, 0.55, g.dmg * 2.4, g.lvl, 0.4, 0xff7020); g.hp = 0; killGoblin(g); return true; }
      return false;
    }
    if (e === 'tank') {
      if (dp < 4.5 && g.cd1 <= 0) { g.cd1 = 5; telegraph(g.x, g.z, 4.4, 0.8, g.dmg * 1.6, g.lvl, 0.35, 0xff8030); g.swing = 0.4; }
      return false;
    }
    if (e === 'charger') {
      if (g.chg) {
        g.chg.t -= dt; g.face = Math.atan2(g.chg.tx - g.x, g.chg.tz - g.z);
        if (g.chg.t > 0.5) { g.flash = 0.05; return true; }
        var sp = 22 * dt, ux = Math.sin(g.face), uz = Math.cos(g.face);
        var mv = tryMove(g, g.x + ux * sp, g.z + uz * sp, 0.5); g.moving = true;
        if (!g.chg.hit && !S.dead && Math.hypot(player.x - g.x, player.z - g.z) < 1.8) { g.chg.hit = true; damagePlayer(g.dmg * 1.8, g.lvl, g.pierce + 0.3); }
        if (g.chg.t <= 0 || !mv) g.chg = null;
        return true;
      }
      if (dp > 5 && dp < 15 && g.cd1 <= 0 && lineClear(g.x, g.z, player.x, player.z)) { g.cd1 = 6; g.chg = { t: 0.5 + 0.7, tx: player.x, tz: player.z }; addRing(g.x, g.y, g.z, 0xff3020, 2, 0.6); }
      return false;
    }
    return false;
  }
  function extDie(g) {
    if (g.type === 'slime' && !g.minion && !dbgMobOff(g)) {
      for (var k = 0; k < 2; k++) {
        var m = spawnGoblin(g.x + (k ? 1 : -1) * 0.8, g.z, false, -1, Math.max(1, g.lvl - 2), { type: 'slime', minion: true, ease: 0.5 });
        m.ext = null; m.baseScale *= 0.6; m.maxHp = Math.max(6, Math.round(g.maxHp * 0.25)); m.hp = m.maxHp; m.state = 'chase'; m.name = 'Малый слизень';
      }
    }
    if (g.ext === 'boss' || g.lvlBoss) for (var i = 0; i < goblins.length; i++) { var o = goblins[i]; if (o.minion && !o.dead) { o.dead = true; o.deadT = 0; } }
    if (g.lvlBoss) buffBook(undefined, 2); else if (g.boss) buffBook(undefined, 1);
    if (!g.minion && !g.boss) buffDrop(g.elite ? 0.3 : 0.015, 1);
    if (g.elite) { dropItem(g, (LV.depth - 1) * 0.12 + 2.5, 0.2); spawnGoldDrop(g.x, g.z, (6 + 1.5 * g.lvl + LV.depth * 3) * 4); S.tele.elites = (S.tele.elites || 0) + 1; }
  }
/* ===== Бестиарий: скелеты, орки, огры, големы, пауки, крысы и их короли ===== */
(function () {
  function M(c, o) { return gm(c, o); }
  function box(w, h, d) { return cgeo(THREE.BoxGeometry, w, h, d); }
  function sph(r) { return cgeo(THREE.SphereGeometry, r, 10, 8); }
  function cyl(a, b, h, n) { return cgeo(THREE.CylinderGeometry, a, b, h, n || 7); }
  function cone(r, h, n) { return cgeo(THREE.ConeGeometry, r, h, n || 6); }
  function add(p, geo, mat, x, y, z) { var m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; p.add(m); return m; }
  function fin(g, legs, arm, body, kind) { var hit = new THREE.Mesh(GG.hit, hitMat); hit.position.y = 0.95; g.add(hit); g.userData.legs = legs; g.userData.arm = arm; g.userData.body = body; g.userData.beast = kind; return g; }

  /* человекоподобные: скелет, орк, огр, голем */
  function humanoid(o, kind) {
    var g = new THREE.Group(), skin = M(o.skin), cloth = M(o.cloth), legs = [];
    var body = new THREE.Group(); body.position.y = 0.66; g.add(body);
    if (o.belly) add(body, sph(0.42 * o.w), cloth, 0, 0.05, 0.05).scale.set(1, 1.05, 0.95);
    else if (o.ribs) { add(body, cyl(0.05, 0.05, 0.62), skin, 0, 0.08, -0.05); for (var r = 0; r < 4; r++) { var rb = add(body, cgeo(THREE.TorusGeometry, 0.2 - r * 0.02, 0.025, 4, 10, 3.4), skin, 0, 0.3 - r * 0.12, 0.02); rb.rotation.set(Math.PI / 2, 0, Math.PI / 2 + 0.15); } }
    else add(body, box(0.62 * o.w, 0.62, 0.42 * o.w), cloth, 0, 0.05, 0);
    var head = new THREE.Group(); head.position.set(0, 1.22 + (o.neck || 0), 0); g.add(head);
    if (o.head === 'skull') { add(head, sph(0.22), skin, 0, 0, 0).scale.set(1, 1.05, 1.1); add(head, box(0.22, 0.1, 0.14), skin, 0, -0.17, 0.08); [-1, 1].forEach(function (s) { add(head, sph(0.06), M(0x000000, { basic: true }), s * 0.08, 0.02, 0.19); add(head, sph(0.03), M(o.eye, { basic: true }), s * 0.08, 0.02, 0.22); }); }
    else if (o.head === 'golem') { add(head, box(0.42, 0.34, 0.38), skin, 0, 0, 0); [-1, 1].forEach(function (s) { add(head, box(0.09, 0.05, 0.04), M(o.eye, { basic: true }), s * 0.1, 0.03, 0.2); }); }
    else { add(head, sph(0.25 * (o.hs || 1)), skin, 0, 0, 0).scale.set(1.1, 0.95, 1); [-1, 1].forEach(function (s) { add(head, sph(0.04), M(o.eye, { basic: true }), s * 0.1, 0.04, 0.22 * (o.hs || 1)); if (o.tusk) { var t = add(head, cone(0.035, 0.16, 5), M(0xf0e8d0), s * 0.09, -0.12, 0.2 * (o.hs || 1)); t.rotation.x = -0.3; } }); if (o.ear) [-1, 1].forEach(function (s) { var e = add(head, cone(0.06, 0.2, 5), skin, s * 0.26, 0.05, 0); e.rotation.z = -s * 1.3; }); }
    if (o.helm) add(head, cgeo(THREE.SphereGeometry, 0.27 * (o.hs || 1), 10, 6, 0, 6.3, 0, 1.4), M(o.helm), 0, 0.04, 0);
    if (o.crown) { add(head, cyl(0.2, 0.22, 0.12, 8), goldMat, 0, 0.26, 0); for (var c = 0; c < 5; c++) { var an = c / 5 * 6.283; add(head, cone(0.04, 0.13, 4), goldMat, Math.cos(an) * 0.19, 0.38, Math.sin(an) * 0.19); } }
    if (o.pads) [-1, 1].forEach(function (s) { add(g, sph(0.17 * o.w), M(o.pads), s * 0.37 * o.w, 1.0, 0); });
    [-1, 1].forEach(function (s) { var pv = new THREE.Group(); pv.position.set(s * 0.15 * o.w, 0.34, 0); var lg = add(pv, o.ribs ? cyl(0.035, 0.035, 0.36) : box(0.17 * o.w, 0.36, 0.17 * o.w), skin, 0, -0.17, 0); g.add(pv); legs.push(pv); });
    var arm = new THREE.Group(); arm.position.set(0.38 * o.w, 0.95, 0.04); add(arm, o.ribs ? cyl(0.03, 0.03, 0.4) : box(0.15 * o.w, 0.42, 0.15 * o.w), skin, 0, -0.18, 0);
    if (o.wpn === 'sword') { var sw = add(arm, box(0.05, 0.75, 0.02), M(0xb8bcc4, { e: 0 }), 0, -0.5, 0.25); sw.rotation.x = Math.PI / 2 - 0.2; }
    else if (o.wpn === 'axe') { var ax = new THREE.Group(); ax.position.set(0, -0.4, 0.2); ax.rotation.x = Math.PI / 2 - 0.2; arm.add(ax); add(ax, cyl(0.03, 0.03, 0.8), timberMat, 0, 0, 0); add(ax, box(0.04, 0.3, 0.28), M(0x9aa0a8), 0, 0.32, 0.12); }
    else if (o.wpn === 'club') { var cl = add(arm, cyl(0.12, 0.05, 0.85), timberMat, 0, -0.45, 0.25); cl.rotation.x = Math.PI / 2 - 0.2; }
    else add(arm, box(0.24 * o.w, 0.22, 0.24 * o.w), skin, 0, -0.42, 0);
    g.add(arm);
    var al = add(g, o.ribs ? cyl(0.03, 0.03, 0.4) : box(0.15 * o.w, 0.42, 0.15 * o.w), skin, -0.38 * o.w, 0.77, 0.05); al.rotation.z = 0.35;
    if (o.glow) { var cr = add(body, box(0.1, 0.32, 0.02), M(o.glow, { basic: true }), 0.06, 0.1, 0.22 * o.w); cr.rotation.z = 0.4; }
    return fin(g, legs, arm, body, kind);
  }
  /* крыса */
  function rat(o, kind) {
    var g = new THREE.Group(), fur = M(o.fur), pink = M(0xd89a9a), legs = [];
    var body = new THREE.Group(); body.position.y = 0.66; g.add(body);
    add(body, sph(0.36), fur, 0, -0.22, 0).scale.set(0.95, 0.75, 1.5);
    var hd = add(body, cone(0.22, 0.5, 7), fur, 0, -0.16, 0.68); hd.rotation.x = Math.PI / 2;
    add(body, sph(0.05), pink, 0, -0.18, 0.95);
    [-1, 1].forEach(function (s) { add(body, sph(0.11), pink, s * 0.15, 0.02, 0.5).scale.set(1, 1, 0.4); add(body, sph(0.035), M(o.eye, { basic: true }), s * 0.1, -0.08, 0.72); });
    var tl = add(body, cyl(0.04, 0.012, 1.1, 5), pink, 0, -0.3, -0.95); tl.rotation.x = 1.75;
    if (o.crown) { add(body, cyl(0.15, 0.17, 0.1, 8), goldMat, 0, 0.12, 0.42); for (var c = 0; c < 5; c++) { var an = c / 5 * 6.283; add(body, cone(0.03, 0.1, 4), goldMat, Math.cos(an) * 0.14, 0.22, 0.42 + Math.sin(an) * 0.14); } }
    [-1, 1].forEach(function (s) { var pv = new THREE.Group(); pv.position.set(s * 0.2, 0.32, s > 0 ? 0.25 : -0.25); add(pv, box(0.1, 0.32, 0.1), fur, 0, -0.16, 0); g.add(pv); legs.push(pv); });
    var arm = new THREE.Group(); arm.position.set(0, 0.5, 0.6); g.add(arm);
    return fin(g, legs, arm, body, kind);
  }
  /* паук */
  function spider(o, kind) {
    var g = new THREE.Group(), ch = M(o.c), legs = [];
    var body = new THREE.Group(); body.position.y = 0.66; g.add(body);
    add(body, sph(0.45), ch, 0, -0.05, -0.45).scale.set(1, 0.85, 1.15);
    add(body, sph(0.28), ch, 0, -0.1, 0.2);
    if (o.mark) add(body, box(0.14, 0.02, 0.3), M(o.mark, { basic: true }), 0, 0.33, -0.45);
    for (var e = 0; e < 4; e++) add(body, sph(0.035), M(o.eye, { basic: true }), (e % 2 ? 1 : -1) * (0.05 + (e > 1 ? 0.07 : 0)), -0.02 + (e > 1 ? -0.04 : 0), 0.45);
    [-1, 1].forEach(function (s) {
      var pv = new THREE.Group(); pv.position.set(0, 0.56, 0.1); g.add(pv); legs.push(pv);
      for (var i = 0; i < 4; i++) { var lg = new THREE.Group(); lg.position.set(s * 0.18, 0, 0.25 - i * 0.18); lg.rotation.y = s * (0.3 - i * 0.2); pv.add(lg); var a1 = add(lg, box(0.55, 0.05, 0.05), ch, s * 0.27, 0.12, 0); a1.rotation.z = s * 0.5; var a2 = add(lg, box(0.05, 0.55, 0.05), ch, s * 0.55, -0.12, 0); a2.rotation.z = -s * 0.25; }
    });
    var arm = new THREE.Group(); arm.position.set(0, 0.55, 0.5); g.add(arm); [-1, 1].forEach(function (s) { add(arm, cone(0.04, 0.2, 4), M(0x1a1010), s * 0.07, -0.08, 0.05).rotation.x = Math.PI; });
    return fin(g, legs, arm, body, kind);
  }

  var DEF = {
    skel: { n: 'Скелет-воин', f: function () { return humanoid({ skin: 0xd8d0b8, cloth: 0xd8d0b8, eye: 0x7affd0, w: 0.9, head: 'skull', ribs: true, wpn: 'sword' }, 'skel'); }, t: { hp: 0.8, dmg: 1.0, spd: 1.0, sc: 1.0, xp: 1.1 } },
    skelK: { n: 'Скелет-рыцарь', f: function () { return humanoid({ skin: 0xd8d0b8, cloth: 0x4a4e56, eye: 0xff4a3a, w: 1, head: 'skull', ribs: true, wpn: 'sword', helm: 0x6a6e76, pads: 0x6a6e76 }, 'skelK'); }, t: { hp: 1.8, dmg: 1.3, spd: 0.9, sc: 1.15, xp: 1.8 } },
    lich: { n: 'Лич, король мёртвых', boss: 1, f: function () { return humanoid({ skin: 0xe0d8c0, cloth: 0x2a1a3a, eye: 0xb070ff, w: 1, head: 'skull', wpn: 'sword', crown: 1, glow: 0xb070ff }, 'lich'); }, t: { hp: 1.3, dmg: 1.2, spd: 0.9, sc: 1.1, xp: 3 } },
    orc: { n: 'Орк', f: function () { return humanoid({ skin: 0x4e7a2e, cloth: 0x5a3a22, eye: 0xffd040, w: 1.15, hs: 1.05, tusk: 1, ear: 1, wpn: 'axe' }, 'orc'); }, t: { hp: 1.4, dmg: 1.25, spd: 1.0, sc: 1.2, xp: 1.4 } },
    orcW: { n: 'Вождь орков', boss: 1, f: function () { return humanoid({ skin: 0x3e6a24, cloth: 0x3a2418, eye: 0xff6a2a, w: 1.25, hs: 1.1, tusk: 1, ear: 1, wpn: 'axe', helm: 0x7a5a2a, pads: 0x8a8e96 }, 'orcW'); }, t: { hp: 1.4, dmg: 1.3, spd: 1.0, sc: 1.15, xp: 3 } },
    ogre: { n: 'Огр', f: function () { return humanoid({ skin: 0xc8a070, cloth: 0x6a4a2a, eye: 0x301010, w: 1.4, hs: 1.15, belly: 1, wpn: 'club' }, 'ogre'); }, t: { hp: 3, dmg: 1.7, spd: 0.75, sc: 1.6, xp: 2.5 } },
    ogreK: { n: 'Огр-людоед', boss: 1, f: function () { return humanoid({ skin: 0xb08860, cloth: 0x4a2a1a, eye: 0xff3a2a, w: 1.5, hs: 1.2, belly: 1, wpn: 'club', crown: 1 }, 'ogreK'); }, t: { hp: 1.7, dmg: 1.4, spd: 0.8, sc: 1.3, xp: 3.5 } },
    golem: { n: 'Каменный голем', f: function () { return humanoid({ skin: 0x7a7468, cloth: 0x6a645a, eye: 0x6ae0ff, w: 1.5, head: 'golem', glow: 0x6ae0ff }, 'golem'); }, t: { hp: 3.5, dmg: 1.4, spd: 0.65, sc: 1.6, xp: 2.6 } },
    golemA: { n: 'Древний голем', boss: 1, f: function () { return humanoid({ skin: 0x5a5448, cloth: 0x4a443a, eye: 0xffb030, w: 1.7, head: 'golem', glow: 0xffb030, pads: 0x3a3630 }, 'golemA'); }, t: { hp: 2, dmg: 1.3, spd: 0.7, sc: 1.4, xp: 3.5 } },
    spider: { n: 'Пещерный паук', f: function () { return spider({ c: 0x2a2228, eye: 0xff3030 }, 'spider'); }, t: { hp: 0.8, dmg: 1.0, spd: 1.45, sc: 1.0, xp: 1.1 } },
    spiderQ: { n: 'Королева пауков', boss: 1, f: function () { return spider({ c: 0x1e141e, eye: 0xff2a6a, mark: 0xff2a2a }, 'spiderQ'); }, t: { hp: 1.3, dmg: 1.2, spd: 1.2, sc: 1.35, xp: 3 } },
    rat: { n: 'Крыса', f: function () { return rat({ fur: 0x6a5a4e, eye: 0xff3a3a }, 'rat'); }, t: { hp: 0.45, dmg: 0.6, spd: 1.5, sc: 0.8, xp: 0.6 } },
    ratB: { n: 'Большая крыса', f: function () { return rat({ fur: 0x4e4038, eye: 0xff2a2a }, 'ratB'); }, t: { hp: 1.1, dmg: 1.0, spd: 1.35, sc: 1.25, xp: 1.1 } },
    ratK: { n: 'Король крыс', boss: 1, f: function () { return rat({ fur: 0x3a2e28, eye: 0xffd040, crown: 1 }, 'ratK'); }, t: { hp: 1.2, dmg: 1.1, spd: 1.25, sc: 1.5, xp: 3 } }
  };
  for (var k in DEF) { var t = DEF[k].t; TYPES[k] = { hp: t.hp, dmg: t.dmg, spd: t.spd, sc: t.sc, xp: t.xp, label: '', beast: k, name: DEF[k].n }; }
  var _mb = makeBeastMesh;
  makeBeastMesh = function (kind, bio) { return DEF[kind] ? DEF[kind].f() : _mb(kind, bio); };
  /* семьи: обычные → сильные → король */
  var FAM = { rat: ['rat', 'rat', 'ratB', 'ratK'], spider: ['spider', 'spider', 'spider', 'spiderQ'], skel: ['skel', 'skel', 'skelK', 'lich'], orc: ['orc', 'orc', 'ogre', 'orcW'], ogre: ['ogre', 'ogre', 'ogre', 'ogreK'], golem: ['golem', 'golem', 'golem', 'golemA'] };
  window.BESTIARY = { FAM: FAM, DEF: DEF };
  function famFor(b, r) {
    var id = b ? b.id : 'island';
    if (id === 'crypt' || id === 'void') return r < 0.75 ? 'skel' : 'spider';
    if (id === 'mine' || id === 'treasure' || id === 'titan' || id === 'amber') return r < 0.4 ? 'golem' : r < 0.7 ? 'rat' : 'spider';
    if (id === 'ice' || id === 'crystal') return r < 0.5 ? 'golem' : 'skel';
    if (id === 'fungal' || id === 'garden' || id === 'flood') return r < 0.5 ? 'spider' : 'rat';
    if (id === 'lava') return r < 0.5 ? 'orc' : 'golem';
    return r < 0.35 ? 'orc' : r < 0.6 ? 'rat' : r < 0.8 ? 'spider' : 'ogre';
  }
  window.famFor = famFor;
  /* в Глубинах: часть врагов из новых семей */
  var _pt = pickType;
  pickType = function (c) {
    var d = LV ? LV.depth : 1;
    if (d >= 3 && R() < Math.min(0.45, 0.12 + d * 0.004)) { var f = FAM[famFor(LV.b, R())], r = R(); return r < 0.55 ? f[0] : r < 0.85 ? f[1] : f[2]; }
    return _pt(c);
  };
})();

// ===== dragons =====
// Арена дракона и награды.
  /* ================= ДРАКОНЫ: арена-босс на глубинах 100, 200, 300… ================= */
  var DRAGONS = [
    { n: 'Игнис', t: 'Огненный дракон', c: 0xff4a20, pat: ['breath', 'meteor', 'stomp', 'breath'] },
    { n: 'Фрост', t: 'Ледяной дракон', c: 0x7fd8ff, pat: ['ring', 'breath', 'stomp', 'ring'] },
    { n: 'Вирм', t: 'Ядовитый дракон', c: 0x6fe040, pat: ['meteor', 'summon', 'breath', 'meteor'] },
    { n: 'Громар', t: 'Грозовой дракон', c: 0xffe040, pat: ['ring', 'meteor', 'breath', 'meteor'] },
    { n: 'Нокт', t: 'Теневой дракон', c: 0x9a60e0, pat: ['summon', 'ring', 'meteor', 'breath'] },
    { n: 'Грохар', t: 'Каменный дракон', c: 0xa88a58, pat: ['stomp', 'ring', 'summon', 'stomp'] },
    { n: 'Аурум', t: 'Золотой дракон', c: 0xffc830, pat: ['breath', 'ring', 'meteor', 'stomp'] },
    { n: 'Призм', t: 'Кристальный дракон', c: 0xe070ff, pat: ['ring', 'meteor', 'summon', 'breath'] },
    { n: 'Левиафан', t: 'Морской дракон', c: 0x30b8c8, pat: ['breath', 'stomp', 'meteor', 'ring'] },
    { n: 'Эон', t: 'Древний дракон', c: 0xb0b8ff, pat: ['breath', 'ring', 'meteor', 'stomp', 'summon'] }
  ];
  var KNIGHTS = [
    { n: 'Бранд', t: 'Рыцарь-страж', c: 0x9aa4b4, pat: ['stomp', 'breath', 'ring', 'stomp'] },
    { n: 'Мордрейн', t: 'Чёрный рыцарь', c: 0x34323c, pat: ['summon', 'stomp', 'meteor', 'breath'] },
    { n: 'Сэр Аурелий', t: 'Золотой рыцарь', c: 0xe0b840, pat: ['ring', 'meteor', 'stomp', 'breath'] },
    { n: 'Ледяной Вальд', t: 'Рыцарь севера', c: 0x8cc8e8, pat: ['breath', 'ring', 'stomp', 'meteor'] },
    { n: 'Карн', t: 'Кровавый рыцарь', c: 0xb02a2a, pat: ['stomp', 'meteor', 'summon', 'ring', 'breath'] }
  ];
  function isDragonDepth(d) { return d >= 50 && d % 50 === 0; }
  function isKnightDepth(d) { return d % 100 === 50; }
  function knightDef(d) { return KNIGHTS[((d - 50) / 100) % KNIGHTS.length]; }
  function makeKnightMesh(col) {
    var g = new THREE.Group(), ar = gm(col, { m: 1 }), dk = gm(new THREE.Color(col).multiplyScalar(0.5).getHex()), gd = gm(0xe0b840), bl = gm(0xd8dce4), eye = gm(0xff4030, { basic: true });
    var body = new THREE.Group(); body.position.y = 0.66; g.add(body);
    function add(par, geo, mat, x, y, z, rx, ry, rz) { var m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0); m.castShadow = true; par.add(m); return m; }
    add(body, new THREE.BoxGeometry(0.95, 1.0, 0.6), ar, 0, 0.9, 0);
    add(body, new THREE.BoxGeometry(0.7, 0.4, 0.5), dk, 0, 0.3, 0);
    add(body, new THREE.BoxGeometry(0.5, 0.5, 0.5), ar, 0, 1.7, 0);
    add(body, new THREE.BoxGeometry(0.4, 0.07, 0.05), eye, 0, 1.72, 0.26);
    add(body, new THREE.ConeGeometry(0.1, 0.5, 5), gd, 0, 2.15, 0);
    [-1, 1].forEach(function (s) {
      add(body, new THREE.SphereGeometry(0.3, 8, 6), ar, s * 0.62, 1.3, 0);
      add(body, new THREE.ConeGeometry(0.12, 0.45, 5), dk, s * 0.78, 1.55, 0, 0, 0, -s * 0.8);
      add(body, new THREE.BoxGeometry(0.28, 0.9, 0.28), dk, s * 0.65, 0.7, 0);
    });
    add(body, new THREE.BoxGeometry(0.12, 1.5, 0.9), ar, -0.95, 0.85, 0.3); add(body, new THREE.BoxGeometry(0.14, 0.3, 0.3), gd, -1.0, 0.95, 0.3);
    add(body, new THREE.BoxGeometry(0.12, 2.2, 0.18), bl, 0.95, 1.1, 0.55, 0.5, 0, 0); add(body, new THREE.BoxGeometry(0.1, 0.12, 0.6), gd, 0.95, 0.35, 0.3, 0.5, 0, 0);
    add(body, new THREE.BoxGeometry(1.1, 0.9, 0.06), dk, 0, 0.8, -0.34);
    var legs = [];
    [-1, 1].forEach(function (s) { var lg = new THREE.Group(); g.add(lg); add(lg, new THREE.BoxGeometry(0.34, 0.9, 0.38), ar, s * 0.25, 0.45, 0); add(lg, new THREE.BoxGeometry(0.4, 0.14, 0.55), dk, s * 0.25, 0.07, 0.08); legs.push(lg); });
    var arm = new THREE.Group(); g.add(arm);
    var hit = new THREE.Mesh(new THREE.SphereGeometry(1.2, 8, 6), hitMat); hit.position.set(0, 1.4, 0); g.add(hit);
    g.userData.legs = legs; g.userData.arm = arm; g.userData.body = body;
    return g;
  }
  function dragonDef(d) { return DRAGONS[(Math.floor(d / 100) - 1) % DRAGONS.length]; }
  function makeDragonMesh(col) {
    var g = new THREE.Group(), sk = gm(col), dk = gm(new THREE.Color(col).multiplyScalar(0.55).getHex()), bn = gm(0xf0e6d0), eye = gm(0xffffff, { basic: true });
    var body = new THREE.Group(); body.position.y = 0.66; g.add(body);
    function add(par, geo, mat, x, y, z, rx, ry, rz, sx, sy, sz) { var m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0); if (sx) m.scale.set(sx, sy, sz); m.castShadow = true; par.add(m); return m; }
    add(body, new THREE.SphereGeometry(0.8, 10, 8), sk, 0, 0.55, 0, 0, 0, 0, 0.85, 0.8, 1.45);
    add(body, new THREE.SphereGeometry(0.7, 8, 6), dk, 0, 0.3, 0.15, 0, 0, 0, 0.7, 0.55, 1.3);
    add(body, new THREE.CylinderGeometry(0.28, 0.45, 1.2, 8), sk, 0, 1.15, 1.25, 0.9, 0, 0);
    add(body, new THREE.BoxGeometry(0.6, 0.5, 0.95), sk, 0, 1.75, 1.85);
    add(body, new THREE.BoxGeometry(0.4, 0.28, 0.5), dk, 0, 1.62, 2.4);
    [-1, 1].forEach(function (s) {
      add(body, new THREE.SphereGeometry(0.09, 6, 5), eye, s * 0.26, 1.88, 2.1);
      add(body, new THREE.ConeGeometry(0.1, 0.8, 5), bn, s * 0.2, 2.15, 1.55, -0.7, 0, -s * 0.25);
      var w = new THREE.Group(); w.position.set(s * 0.5, 0.95, 0.1); body.add(w);
      add(w, new THREE.BoxGeometry(2.0, 0.06, 1.4), dk, s * 1.05, 0.25, -0.1, 0, s * 0.25, s * 0.45);
      add(w, new THREE.CylinderGeometry(0.05, 0.07, 2.2, 5), bn, s * 1.0, 0.45, 0.55, 0, 0, s * 1.35);
    });
    for (var i = 0; i < 6; i++) add(body, new THREE.ConeGeometry(0.2 - i * 0.02, 0.4, 5), bn, 0, 1.2 + (i < 3 ? 0.28 : 0.1) - i * 0.1, 1.2 - i * 0.52, 0.2, 0, 0);
    for (i = 0; i < 6; i++) add(body, new THREE.SphereGeometry(0.42 - i * 0.055, 7, 5), i % 2 ? dk : sk, 0, 0.4 - i * 0.04, -1.3 - i * 0.55);
    var legs = [];
    [-1, 1].forEach(function (s) {
      var lg = new THREE.Group(); lg.position.set(0, 0, 0); g.add(lg);
      add(lg, new THREE.BoxGeometry(0.32, 0.8, 0.4), dk, s * 0.62, 0.4, 0.6); add(lg, new THREE.BoxGeometry(0.32, 0.8, 0.4), dk, s * 0.62, 0.4, -0.7);
      legs.push(lg);
    });
    var arm = new THREE.Group(); g.add(arm);
    var hit = new THREE.Mesh(new THREE.SphereGeometry(1.5, 8, 6), hitMat); hit.position.set(0, 1.1, 0.4); g.add(hit);
    g.userData.legs = legs; g.userData.arm = arm; g.userData.body = body; g.userData.dragon = true;
    return g;
  }
  function dragOk(x, z) { var r = 1.8, i, a; if (!canStand(x, z) || hAt0(x, z) <= P.walkMin + 0.2 || obsBlocked(x, z, 0.8)) return false; for (i = 0; i < 8; i++) { a = i * 0.785; if (!canStand(x + Math.cos(a) * r, z + Math.sin(a) * r)) return false; } return true; }
  function spawnDragon() {
    var d = LV.depth, kn = isKnightDepth(d), D = kn ? knightDef(d) : dragonDef(d), cyc = Math.floor(d / 1000), lv = enemyLvl(d, 5) + 2;
    var bx = HERO0.x + 14, bz = HERO0.z, best = -1, cs = 1.5, n = Math.ceil(2 * HALF / cs), seen = {}, q = [], qi = 0, k0 = Math.round((HERO0.x + HALF) / cs) + ',' + Math.round((HERO0.z + HALF) / cs);
    seen[k0] = 1; q.push([Math.round((HERO0.x + HALF) / cs), Math.round((HERO0.z + HALF) / cs)]);
    while (qi < q.length) {
      var c0 = q[qi++], wx = c0[0] * cs - HALF, wz = c0[1] * cs - HALF, dd = Math.hypot(wx - HERO0.x, wz - HERO0.z);
      if (dd > best && dd < HALF * 1.1 && Math.hypot(wx, wz) < HALF * 0.85 && dragOk(wx, wz)) { best = dd; bx = wx; bz = wz; }
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (dv) { var ax = c0[0] + dv[0], az = c0[1] + dv[1], key = ax + ',' + az; if (seen[key] || ax < 0 || az < 0 || ax > n || az > n) return; var px = ax * cs - HALF, pz = az * cs - HALF; if (canStand(px, pz) && !obsBlocked(px, pz, 0.6)) { seen[key] = 1; q.push([ax, az]); } });
    }
    var g = spawnGoblin(bx, bz, true, -1, lv, { ease: 1 });
    scene.remove(g.mesh); var m = kn ? makeKnightMesh(D.c) : makeDragonMesh(D.c); m.position.set(bx, g.y, bz); m.scale.setScalar(0.2); m.userData.gob = g; scene.add(m); g.mesh = m;
    g.dragon = true; g.knight = kn; g.dr = D; g.pi = 0; g.lvlBoss = true; g.ext = 'boss'; g.phase = 0; g.cd2 = 5; g.aggro = 60; g.state = 'chase';
    g.name = D.t + ' ' + D.n + ' · ур. ' + lv; g.baseScale = kn ? 2.9 : 3.4;
    g.maxHp = Math.round(g.maxHp * (kn ? 4.5 : 6) * (1 + cyc * 0.5)); g.hp = g.maxHp; g.dmg *= 1.5; g.xpK = 6; g.speed = Math.min(g.speed, 3.4);
    LV.boss = g; LV.bossSpawned = true;
    if (altar) { altar.used = true; altar.ready = false; if (altar.flame) altar.flame.visible = false; }
    camps.forEach(function (c) { c.cleared = true; if (c.group) c.group.visible = false; if (c.tag) c.tag.style.display = 'none'; });
    LV.clearedN = LV.n;
    addRing(bx, g.y, bz, D.c, 9, 1.4); sfx('nova');
    setTimeout(function () { try { $('lcSmall').textContent = 'Глубина ' + d; $('lcTitle').textContent = (kn ? 'Арена: ' : 'Логово: ') + D.t; $('lcSub').textContent = D.n + ' ждёт вас'; toast('<b>' + D.t + ' ' + D.n + '</b>' + (kn ? ' вызывает вас на бой!' : ' — повелитель этих земель!'), '#' + ('000000' + D.c.toString(16)).slice(-6)); refreshQuest(); } catch (e) {} }, 400);
  }
  function dragonAtk(g, p) {
    var D = g.dr, kn = g.knight, ph = g.phase, i, n, a0 = Math.atan2(player.z - g.z, player.x - g.x), y = g.y + 2.6;
    if (p === 'summon' && minionsOf(g) >= 5) p = 'meteor';
    if (p === 'breath') { n = 7 + ph * 2; for (i = 0; i < n; i++) { var a = a0 + (i / (n - 1) - 0.5) * 0.95; eShotAt(g.x, y, g.z, Math.cos(a), Math.sin(a), g.dmg * 0.8, g.lvl, 0.3, 12, D.c); } sfx('nova'); }
    else if (p === 'ring') { n = 18 + ph * 5; for (i = 0; i < n; i++) { var b = i / n * 6.283; eShotAt(g.x, y, g.z, Math.cos(b), Math.sin(b), g.dmg * 0.7, g.lvl, 0.3, 9, D.c); } sfx('nova'); }
    else if (p === 'stomp') { telegraph(g.x, g.z, 9, 1.1, g.dmg * 2, g.lvl, 0.4, D.c); addRing(g.x, g.y, g.z, D.c, 9, 1.1); }
    else if (p === 'meteor') { n = 4 + ph * 2; for (i = 0; i < n; i++) { var px = player.x + (R() - 0.5) * 10, pz = player.z + (R() - 0.5) * 10; if (canStand(px, pz)) telegraph(px, pz, 3, 1.1 + i * 0.22, g.dmg * 1.4, g.lvl, 0.4, D.c); } }
    else if (p === 'summon') { summonAt(g, rnd(['grunt', 'scout', 'archer', 'brute']), 3, 5); sfx('nova'); }
  }
  function dragonTick(g, dt) {
    var dpl = Math.hypot(player.x - g.x, player.z - g.z);
    g.stT = (g.stT || 0) + dt;
    if (g.stT >= 5) { if (dpl > 10 && g.stD !== undefined && g.stD - dpl < 1.5 && !S.dead) { for (var q = 0; q < 48; q++) { var an = q * 0.393 + R(), rr = 6 + (q % 4) * 2.5, nx = player.x + Math.cos(an) * rr, nz = player.z + Math.sin(an) * rr; if (q < 32 ? dragOk(nx, nz) : canStand(nx, nz)) { addRing(g.x, g.y, g.z, g.dr.c, 5, 0.6); g.x = nx; g.z = nz; g.y = H(nx, nz); addRing(nx, g.y, nz, g.dr.c, 8, 0.8); sfx('nova'); break; } } } g.stD = dpl; g.stT = 0; }
    var hpK = g.hp / g.maxHp;
    if (g.phase === 0 && hpK < 0.66) { g.phase = 1; g.speed *= 1.1; toast('<b>' + g.dr.n + ' в ярости!</b> Фаза 2', '#ff9a6a'); sfx('nova'); addRing(g.x, g.y, g.z, g.dr.c, 12, 0.9); summonAt(g, rnd(['archer', 'charger']), 3, 5); }
    if (g.phase === 1 && hpK < 0.33) { g.phase = 2; g.speed *= 1.1; g.dmg *= 1.25; toast('<b>Ярость!</b> Фаза 3', '#ff5a4a'); sfx('nova'); addRing(g.x, g.y, g.z, g.dr.c, 14, 1.0); summonAt(g, rnd(['bomber', 'healer']), 3, 5); }
    g.cd2 -= dt; if (g.cd2 > 0) return;
    g.cd2 = 4.4 - g.phase * 0.8 + R() * 1.2;
    dragonAtk(g, g.dr.pat[g.pi++ % g.dr.pat.length]);
  }
  function dragonReward(g) {
    try { lookProg(g.knight ? 'knight' : 'dragon', 1); } catch (e) {}
    var d = LV.depth, T = S.tele; T.dragons = T.dragons || {}; var first = !T.dragons[d]; g.firstKill = first; T.dragons[d] = (T.dragons[d] || 0) + 1;
    var mul = first ? 2 : 1, luck = (d - 1) * 0.12 + 8, i;
    spawnGoldDrop(g.x, g.z, (4 + 1.2 * g.lvl + LV.depth * 3) * 40 * mul);
    for (i = 0; i < 5 * mul; i++) dropItem(g, luck + 2, 0.2 + i * 0.18);
    for (i = 0; i < 3 * mul; i++) spawnDrop(g.x + (R() - 0.5) * 3, g.z + (R() - 0.5) * 3, skMakeBook(d, 4));
    buffBook(undefined, 5 * mul); buffBook(undefined, 5 * mul);
    if (first) { spawnDrop(g.x, g.z, bagUpItem()); toast('<b>Первая победа над ' + g.dr.n + '!</b> Награда ×2', '#ffe08a'); }
    else toast('<b>' + g.dr.t + ' повержен!</b>', '#ffe08a');
  }

// ===== progression =====
// Тренировки, перерождение, баффы и артефакты. Сохранения метапрогресса отдельные.
  /* ================= МЕТА: тренировка, перерождение, слияние, комбо стихий ================= */
  var META_KEY = GAME_MODE === 'travel' ? 'sunset-meta-travel-preview-v1' : 'sunset-meta-preview-v1', M = { stars: 0, count: 0, tr: [0, 0, 0, 0], runMax: 0 };
  try { if (!localStorage.getItem(META_KEY)) { var liveMeta = localStorage.getItem(GAME_MODE === 'travel' ? 'sunset-meta-travel' : 'sunset-meta'); if (liveMeta) localStorage.setItem(META_KEY, liveMeta); } } catch (previewMetaError) {}
  try { var mj = JSON.parse(localStorage.getItem(META_KEY) || 'null'); if (mj) { M.stars = mj.stars || 0; M.count = mj.count || 0; M.tr = mj.tr || M.tr; M.runMax = mj.runMax || 0; M.artKeeps = Array.isArray(mj.artKeeps) ? mj.artKeeps : (mj.artKeep ? [mj.artKeep] : []); M.tor = mj.tor || 0; M.torRun = mj.torRun || 0; M.torBest = mj.torBest || 0; if (mj.auto) { S.autoM = false; S.opt = mj.auto.opt || {}; M.auto = null; } } } catch (e) {}
  function metaKeepAuto() { M.auto = { m: !!S.autoM, opt: S.opt }; saveMeta(); }
  function metaWipe() { try { localStorage.setItem(META_KEY, JSON.stringify({ auto: { m: !!S.autoM, opt: S.opt } })); } catch (e) {} }
  function saveMeta() { try { localStorage.setItem(META_KEY, JSON.stringify(M)); } catch (e) {} }
  var TR_N = [['Сила', 'урон навыков и ударов'], ['Живучесть', 'здоровье'], ['Мудрость', 'мана и опыт'], ['Удача', 'золото']], TR_MAX = 100;
  function trCost(i, lv) { return Math.round(3000 * Math.pow(1.3, lv) * (i === 3 ? 1.5 : 1)); }
  function metaDmgK() { if (!M) return 1; return (1 + 0.03 * M.tr[0]) * (1 + 0.1 * M.stars); }
  function metaHpK() { if (!M) return 1; return (1 + 0.03 * M.tr[1]) * (1 + 0.1 * M.stars); }
  function metaApply() {
    if (typeof buffApply === 'function') buffApply();
    if (!M) return;
    S.maxHp = Math.round(S.maxHp * metaHpK()); S.maxMp = Math.round(S.maxMp * (1 + 0.03 * M.tr[2]));
    S.xpB += M.tr[2] * 3 + M.stars * 10; S.goldB += M.tr[3] * 3 + M.stars * 10;
  }
  function metaAutoTrain() {
    var n = 0, guard = 0;
    while (guard++ < 400) {
      var bi = -1, bc = 1e30; for (var i = 0; i < 4; i++) if (M.tr[i] < TR_MAX) { var c = trCost(i, M.tr[i]); if (c < bc) { bc = c; bi = i; } }
      if (bi < 0 || S.gold < bc) break; S.gold -= bc; M.tr[bi]++; n++;
    }
    if (n) { saveMeta(); derive(); }
    return n;
  }
  function metaDepth(d) { if (d > M.runMax) { M.runMax = d; saveMeta(); } }
  function rbGain() { return Math.floor(M.runMax / 20); }
  /* --- комбо стихий: два разных элемента подряд за 3 с --- */
  var lastEl = { el: -1, t: 0 }, comboCd = 0, COMBOS = { '1,2': ['Паровой взрыв', 0xdde8ff], '1,3': ['Огненная буря', 0xff9a40], '2,3': ['Ледяная молния', 0x9ae8ff], '4,1': ['Ядовитое пламя', 0x90ff50], '5,6': ['Затмение', 0xffe9a0], '7,5': ['Кровавая клятва', 0xff4060], '8,10': ['Вихрь листьев', 0x80ff90], '9,11': ['Тайный обвал', 0xc080ff] };
  function elCombo(def) {
    if (def.el < 0) return;
    var now = performance.now() / 1000;
    if (lastEl.el >= 0 && lastEl.el !== def.el && now - lastEl.t < 3 && now > comboCd) {
      var a = Math.min(lastEl.el, def.el), b = Math.max(lastEl.el, def.el), cb = COMBOS[a + ',' + b] || COMBOS[b + ',' + a] || ['Резонанс стихий', 0xffffff];
      comboCd = now + 2.5; lastEl.el = -1;
      var l = foesIn(player.x, player.z, 7), d = baseDmg() * 3 * (1 + 0.04 * Math.min(40, Object.keys(S.skills).length / 10));
      l.forEach(function (g) { hitGoblin(g, d, true, true); if (g.state !== undefined && !g.boss) g.atkCd = Math.max(g.atkCd, 1.2); });
      if (a === 4 || b === 4) l.forEach(function (g) { g.hp -= g.maxHp * 0.03; });
      if (a === 5 || b === 5 || a === 7 || b === 7) S.hp = Math.min(S.maxHp, S.hp + S.maxHp * 0.06);
      skRing(player.x, player.y, player.z, cb[1], 7, 0.7); skBurst(player.x, player.y, player.z, cb[1], 5, 24); sfx('nova');
      floatText(player.x, player.y + 3.6 * heroScale(), player.z, '✦ ' + cb[0], '#ffe9a0', 17);
      S.tele.combos = (S.tele.combos || 0) + 1;
    } else { lastEl.el = def.el; lastEl.t = now; }
  }
  /* перезапуск страницы; если браузер или рамка (iframe) не дают перезагрузить, показываем понятное сообщение */
  function hardReload(msg) {
    window.onbeforeunload = null;
    try { location.reload(); } catch (e) {}
    setTimeout(function () { try { location.href = location.href.split('#')[0]; } catch (e) {} }, 1200);
    setTimeout(function () {
      try { S.paused = true; } catch (e) {}
      var o = document.getElementById('hardRl'); if (o) return;
      o = document.createElement('div'); o.id = 'hardRl';
      o.style.cssText = 'position:fixed;inset:0;z-index:400;background:rgba(5,3,6,.92);display:grid;place-items:center;padding:16px;color:#f4e6cf;font:600 16px var(--font-body);text-align:center';
      o.innerHTML = '<div style="max-width:420px;line-height:1.45">' + (msg || 'Готово!') + '<br><br>Страница не перезагрузилась сама. Нажми <b>F5</b> (на телефоне обнови страницу), чтобы продолжить.<br><br><button type="button" class="btn go big">Обновить страницу</button></div>';
      o.querySelector('button').addEventListener('click', function () { try { location.reload(); } catch (e) {} try { window.top.location.reload(); } catch (e) {} });
      document.body.appendChild(o);
    }, 2500);
  }
  /* --- окно: тренировка и перерождение --- */
  (function () {
    var box = document.createElement('div'); box.id = 'metaBox'; box.hidden = true;
    box.style.cssText = 'position:fixed;inset:0;z-index:90;background:rgba(0,0,0,.72);display:flex;align-items:center;justify-content:center;padding:12px';
    document.body.appendChild(box);
    var rbArm = false, rbArtChoice = null;
    function fmt(n) { return n >= 1e9 ? (n / 1e9).toFixed(1) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(Math.round(n)); }
    function render() {
      var h = '<div style="background:#1a120d;border:1px solid #8a6a3a;border-radius:12px;padding:14px;max-width:460px;width:100%;max-height:92vh;overflow:auto;color:#f2e4c8;font:14px sans-serif"><b style="font-size:16px">Тренировка</b><span style="float:right">Золото <b>' + fmt(S.gold) + '</b></span><p style="margin:6px 0;opacity:.8">Вечные улучшения: не сбрасываются при перерождении.</p>';
      for (var i = 0; i < 4; i++) {
        var lv = M.tr[i], c = trCost(i, lv);
        h += '<div style="display:flex;align-items:center;gap:8px;margin:6px 0"><div style="flex:1"><b>' + TR_N[i][0] + '</b> ур. ' + lv + '<br><small style="opacity:.75">' + TR_N[i][1] + ' +' + (lv * 3) + '%</small></div>' + (lv >= TR_MAX ? '<small>макс.</small>' : '<button class="btn sm' + (S.gold >= c ? ' go' : '') + '" data-tr="' + i + '">' + fmt(c) + '</button>') + '</div>';
      }
      h += '<hr style="border-color:#5a4020;margin:10px 0"><b style="font-size:16px">Перерождение</b><p style="margin:6px 0">Звёзды: <b>' + M.stars + '</b> (+' + (M.stars * 10) + '% к урону, здоровью, золоту и опыту). Перерождений: ' + M.count + '.<br>Глубина этого забега: <b>' + M.runMax + '</b>. Награда сейчас: <b>+' + rbGain() + '</b> ★ (1 за каждые 20 глубин; засчитываются глубины, где побеждён босс алтаря).</p>';
      h += '<p style="margin:6px 0;opacity:.8">Сбрасывает уровень, шмот, навыки и золото. Тренировка, звёзды и выбранные артефакты остаются.</p>';
      var rbOwn = (typeof ART_LIST !== 'undefined' && S.art && S.art.own) ? ART_LIST.filter(function(a){ return S.art.own[a[0]]; }) : [];
      if (rbOwn.length) {
        h += '<div style="margin:8px 0 4px;border-top:1px solid #5a4020;padding-top:8px"><b>Артефакт перерождения</b><br><small style="opacity:.78">Выберите один найденный артефакт. Он сохранится навсегда и будет доступен в следующем забеге.</small></div>';
        h += rbOwn.map(function(a){ var sel=rbArtChoice===a[0]; return '<button type="button" class="btn sm ' + (sel?'go':'') + '" data-rb-art="' + a[0] + '" style="display:block;width:100%;text-align:left;margin:4px 0">' + (sel?'✓ ':'') + a[2] + ' ' + a[1] + '</button>'; }).join('');
        if (!rbArtChoice) h += '<small style="color:#ffcf8a">Перед подтверждением выберите артефакт.</small>';
      }

      h += rbGain() > 0 ? '<button class="btn sm ' + (rbArm ? 'warn' : 'go') + '" data-rb="1">' + (rbArm ? 'Точно? Нажмите ещё раз' : 'Переродиться') + '</button>' : '<small>Дойдите минимум до 20 уровня.</small>';
      h += ' <button class="btn sm" data-mc="1" style="float:right">Закрыть</button></div>';
      box.innerHTML = h;
    }
    box.addEventListener('click', function (e) {
      var t = e.target.closest('[data-tr],[data-rb],[data-mc],[data-rb-art]'); if (!t) { if (e.target === box) box.hidden = true; return; }
      if (t.hasAttribute('data-mc')) { box.hidden = true; rbArm = false; rbArtChoice = null; return; }
      if (t.hasAttribute('data-rb-art')) { rbArtChoice = t.getAttribute('data-rb-art'); rbArm = false; render(); return; }
      if (t.hasAttribute('data-tr')) {
        var i = +t.getAttribute('data-tr'), c = trCost(i, M.tr[i]);
        if (S.gold >= c && M.tr[i] < TR_MAX) { S.gold -= c; M.tr[i]++; saveMeta(); sfx('level'); derive(); refreshAll(); saveDirty = true; }
        render(); return;
      }
      if (!rbArm) { rbArm = true; render(); return; }
      var rbHasArts = typeof ART_LIST !== 'undefined' && S.art && Object.keys(S.art.own || {}).length > 0;
      if (rbHasArts && !rbArtChoice) { toast('Сначала выберите один артефакт для сохранения', '#ffcf8a'); rbArm = false; render(); return; }
      if (window.__rbDone) return; window.__rbDone = true; t.disabled = true; t.textContent = 'Перерождение…';
      var gain = rbGain();
      if (rbArtChoice) { if (!Array.isArray(M.artKeeps)) M.artKeeps = []; if (M.artKeeps.indexOf(rbArtChoice) < 0) M.artKeeps.push(rbArtChoice); }
      M.stars += gain; M.count++; M.runMax = 0; M.tor = 0; M.torRun = 0; saveMeta(); metaKeepAuto();
      window.__noSave = true; try { localStorage.removeItem(SAVE_KEY); } catch (er) {} hardReload('⭐ Перерождение выполнено: +' + gain + ' звёзд (всего ' + M.stars + ').');
    });
    window.__openMeta = function () { rbArm = false; render(); box.hidden = false; };
    var bt = document.createElement('div'); bt.className = 'crow'; bt.style.marginTop = '8px';
    bt.innerHTML = '<button class="btn sm go" type="button" id="mMeta">Тренировка и перерождение</button>';
    var md = $('mData'); if (md && md.parentNode) md.parentNode.parentNode.insertBefore(bt, md.parentNode.nextSibling);
    $('mMeta').addEventListener('click', function () { menuEl.hidden = true; S.paused = prePause; window.__openMeta(); });
  })();
  /* ================= БАФФЫ: 10 постоянных, прокачиваются книгами (+1 уровень), час действия ================= */
  var BF_DUR = 3600, BF_MAXLV = 1000;
  var BF_LIST = [
    ['xp', 'Мудрость', '📖', '% к опыту'], ['gold', 'Богатство', '💰', '% к золоту'],
    ['dmg', 'Атака', '⚔️', '% к урону'], ['aspd', 'Скорость атаки', '⚡', '% к скорости атаки'],
    ['arm', 'Физ. защита', '🛡️', '% к броне'], ['mdef', 'Маг. защита', '🔰', '% меньше урона от магии'],
    ['hp', 'Стойкость', '❤️', '% к здоровью'], ['mp', 'Мана', '🔮', '% к мане'],
    ['life', 'Вампиризм', '🩸', '% кражи здоровья'], ['spd', 'Скорость бега', '💨', '% к скорости бега']];
  var BF_IDX = {}; BF_LIST.forEach(function (b, i) { BF_IDX[b[0]] = i; });
  function bfDef(id) { var b = BF_LIST[BF_IDX[id]] || BF_LIST[0]; return { id: b[0], name: b[1], ic: b[2], eff: b[0], desc: b[3] }; }
  if (!S.buffs) S.buffs = {}; if (!S.bfAct) S.bfAct = {}; if (!S.bfOff) S.bfOff = {};
  try { var bsv = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); if (bsv && bsv.S) { if (bsv.S.buffs) S.buffs = bsv.S.buffs; if (bsv.S.bfAct) S.bfAct = bsv.S.bfAct; if (bsv.S.bfOff) S.bfOff = bsv.S.bfOff; } } catch (e) {}
  /* миграция старых числовых баффов в новые 10 */
  (function () {
    var old = Object.keys(S.buffs).filter(function (k) { return /^\d+$/.test(k); });
    if (old.length) {
      var oe = ['dmg', 'hp', 'arm', 'crit', 'life', 'xp', 'gold', 'mp'], nb = {};
      Object.keys(S.buffs).forEach(function (k) { if (!/^\d+$/.test(k)) nb[k] = S.buffs[k]; });
      old.forEach(function (k) { var id = +k, e = id === 3 ? 'spd' : id < 4 ? null : oe[(id - 4) % 8]; if (e === 'crit') e = 'dmg'; if (e) nb[e] = Math.min(BF_MAXLV, (nb[e] || 0) + S.buffs[k]); });
      S.buffs = nb; S.bfAct = {}; S.bfOff = {};
    }
    Object.keys(S.buffs).forEach(function (k) { if (!(k in BF_IDX)) delete S.buffs[k]; });
    Object.keys(S.bfAct).forEach(function (k) { if (!(k in BF_IDX)) delete S.bfAct[k]; });
  })();
  function bfVal(def, lv) { var e = def.eff; return e === 'life' ? lv * 0.1 : e === 'spd' || e === 'aspd' ? Math.min(100, lv * 0.5) : e === 'mdef' ? Math.min(75, lv * 0.5) : lv; }
  function buffSum(eff) { return S.bfAct[eff] > 0 && S.buffs[eff] ? bfVal(bfDef(eff), S.buffs[eff]) : 0; }
  function buffFlags() { BF.water = BF.fly = BF.phase = false; }
  function buffApply() {
    if (!S.bfAct) return;
    S.maxHp = Math.round(S.maxHp * (1 + buffSum('hp') / 100)); S.maxMp = Math.round(S.maxMp * (1 + buffSum('mp') / 100));
    S.armor = Math.round(S.armor * (1 + buffSum('arm') / 100)); S.life += buffSum('life');
    S.xpB += buffSum('xp'); S.goldB += buffSum('gold'); S.spdB += buffSum('spd') / 100;
    S.mdef = buffSum('mdef');
    var as = buffSum('aspd'); if (as) S.wtCd = Math.max(0.14, S.wtCd / (1 + as / 100));
  }
  function buffDmgK() { return S.bfAct ? 1 + buffSum('dmg') / 100 : 1; }
  function buffAct(id) { if (!S.buffs[id]) return; delete S.bfOff[id]; S.bfAct[id] = BF_DUR; derive(); saveDirty = true; }
  function buffOff(id) { S.bfOff[id] = 1; delete S.bfAct[id]; derive(); saveDirty = true; }
  var bfT = 0;
  function buffTick(dt) {
    var id, exp = false;
    for (id in S.bfAct) { S.bfAct[id] -= dt; if (S.bfAct[id] <= 0) { delete S.bfAct[id]; exp = true; } }
    if (exp) { derive(); if (!bfPop.hidden) renderBuffs(); }
    bfT += dt; if (bfT >= 1) {
      bfT = 0;
      if (S.autoM && autoOpt('buffs')) { var ch = false; for (id in S.buffs) if (S.buffs[id] && !(S.bfAct[id] > 0) && !S.bfOff[id]) { S.bfAct[id] = BF_DUR; ch = true; } if (ch) derive(); }
      if (!bfPop.hidden) renderBuffs();
      var cnt = Object.keys(S.bfAct).length; if (bfBtn.getAttribute('data-n') != cnt) { bfBtn.setAttribute('data-n', cnt); bfBtn.textContent = 'Баффы' + (cnt ? ' · ' + cnt : ''); }
    }
  }
  /* книги баффов: +1 уровень выбранному баффу */
  function buffRandId() { return BF_LIST[Math.floor(Math.random() * BF_LIST.length)][0]; }
  function buffBook(id, lvs) {
    id = id === undefined ? buffRandId() : id; lvs = lvs || 1;
    var have = S.buffs[id] || 0, nl = Math.min(BF_MAXLV, have + lvs); S.buffs[id] = nl; var d = bfDef(id);
    if (S.bfAct[id]) { derive(); }
    toast('📕 Книга баффа: <b>' + d.ic + ' ' + d.name + '</b> ' + (have ? 'ур. ' + nl : '— новый!'), '#9ad8ff'); sfx('level');
    S.tele.buffBooks = (S.tele.buffBooks || 0) + 1; saveDirty = true; if (!bfPop.hidden) renderBuffs();
  }
  function buffDrop(p, lvs) { if (Math.random() < p) buffBook(undefined, lvs); }
  function buffLevelGift(depth) {
    [[2, 'xp'], [4, 'gold'], [7, 'dmg'], [3, 'arm']].forEach(function (u) { if (depth >= u[0] && !S.buffs[u[1]]) buffBook(u[1], 1); });
    buffBook(undefined, 1 + Math.floor(depth / 50));
  }
  /* --- панель --- */
  var bfBtn = document.createElement('button'); bfBtn.className = 'btn'; bfBtn.type = 'button'; bfBtn.id = 'b-buff'; bfBtn.textContent = 'Баффы';
  var ba = $('b-auto'); ba.parentNode.insertBefore(bfBtn, ba.nextSibling);
  var bfPop = document.createElement('div'); bfPop.id = 'bfPop'; bfPop.hidden = true;
  bfPop.style.cssText = 'position:fixed;right:10px;bottom:96px;z-index:41;width:300px;max-width:calc(100vw - 20px);max-height:calc(100vh - 120px);overflow:auto;background:rgba(24,16,12,.96);border:1px solid #8a6a3a;border-radius:10px;padding:8px;color:#f2e4c8;font:13px sans-serif';
  document.body.appendChild(bfPop);
  function fmtT(s) { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
  function renderBuffs() {
    var actN = 0;
    var rows = BF_LIST.map(function (b) {
      var id = b[0], d = bfDef(id), lv = S.buffs[id] || 0, on = S.bfAct[id] > 0; if (on) actN++;
      var vs = lv ? '+' + (Math.round(bfVal(d, lv) * 10) / 10) + d.desc : 'нужна книга';
      return '<div style="display:flex;align-items:center;gap:6px;margin:2px 0;' + (lv ? '' : 'opacity:.5') + '"><span style="font-size:17px">' + d.ic + '</span><div style="flex:1;min-width:0;line-height:1.15"><b>' + d.name + '</b>' + (lv ? ' ур. ' + lv : '') + '<br><small style="opacity:.75">' + vs + '</small></div>' +
        (lv ? (on ? '<small>' + fmtT(S.bfAct[id]) + '</small><button class="btn sm" data-bo="' + id + '">Выкл</button>' : '<button class="btn sm go" data-ba="' + id + '">Вкл</button>') : '') + '</div>';
    }).join('');
    var magnetRow = '<div style="display:flex;align-items:center;gap:6px;margin:8px 0 3px;padding-top:7px;border-top:1px solid #6a5028"><span style="font-size:18px">🧲</span><div style="flex:1;line-height:1.15"><b>Королевский магнит</b><br><small style="opacity:.75">' + (S.magnetUnlocked ? 'Притягивает золото, вещи и сундуки со всей карты' : 'Получается после прохождения 10-й глубины') + '</small></div>' + (S.magnetUnlocked ? '<button class="btn sm ' + (S.magnetOn ? 'go' : '') + '" data-mag="1">' + (S.magnetOn ? 'ВКЛ' : 'ВЫКЛ') + '</button>' : '<small style="opacity:.6">недоступен</small>') + '</div>';
    bfPop.innerHTML = '<div style="display:flex;gap:6px;align-items:center"><b style="flex:1">Баффы · час</b><button class="btn sm go" data-ball="1">Все</button><button class="btn sm" data-bnone="1">Снять</button><button class="btn sm" data-bx="1">✖</button></div>' + rows + magnetRow +
      '<p style="opacity:.6;margin:4px 0 0;font-size:11px">Книги баффов падают с сундуков, элиты, боссов. Магнит выдаётся королём после 10-й глубины.</p>';
  }
  bfBtn.addEventListener('click', function () { sfxInit(); bfPop.hidden = !bfPop.hidden; if (!bfPop.hidden) renderBuffs(); });
  bfPop.addEventListener('click', function (e) {
    var t = e.target.closest('[data-ba],[data-bo],[data-bx],[data-ball],[data-bnone],[data-mag]'); if (!t) return;
    if (t.hasAttribute('data-bx')) { bfPop.hidden = true; return; }
    if (t.hasAttribute('data-mag')) { if (S.magnetUnlocked) { S.magnetOn = !S.magnetOn; saveDirty = true; try { saveGame(); } catch (eSaveMag3) {} if (typeof magnetSync === 'function') magnetSync(); toast('Магнит: <b>' + (S.magnetOn ? 'включён' : 'выключен') + '</b>', S.magnetOn ? '#9be8ff' : '#c9b79a'); renderBuffs(); } return; }
    var have = Object.keys(S.buffs).filter(function (i) { return S.buffs[i]; });
    if (t.hasAttribute('data-ba')) buffAct(t.getAttribute('data-ba'));
    else if (t.hasAttribute('data-bo')) buffOff(t.getAttribute('data-bo'));
    else if (t.hasAttribute('data-ball')) { have.forEach(function (id) { delete S.bfOff[id]; S.bfAct[id] = BF_DUR; }); derive(); }
    else { have.forEach(function (id2) { S.bfOff[id2] = 1; delete S.bfAct[id2]; }); derive(); }
    saveDirty = true; renderBuffs();
  });
  buffFlags();

  /* закрытие всплывающих окон: клик вне окна или Esc */
  function closePops(ev) {
    ['autoPop', 'bfPop'].forEach(function (id) { var el = $(id); if (!el || el.hidden) return; if (ev && ev.target && (el.contains(ev.target) || ev.target.closest('#b-lvl,#b-auto,#b-buff,#nhub,#nbar,.wkbar,.wkrs,.wkbz'))) return; el.hidden = true; });
  }
  document.addEventListener('pointerdown', closePops);
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') closePops(null); });
  /* ================= БОЖЕСТВЕННЫЕ АРТЕФАКТЫ: 10 штук, надеть можно 3 (с пером — все), не продаются ================= */
  var ART_LIST = [
    ['xp', 'Корона Мудрости', '👑', '+500% к опыту'], ['gold', 'Сердце Богатства', '💎', '+500% к золоту'],
    ['heal', 'Источник Жизни', '💚', 'лечит 5% здоровья в секунду'], ['def', 'Эгида Богов', '🛡️', 'броня ×4 и −40% получаемого урона'],
    ['dmg', 'Клинок Гнева', '⚔️', 'урон ×5'], ['spd', 'Сандалии Ветра', '👟', '+60% к скорости бега'],
    ['aspd', 'Перчатки Молнии', '⚡', '+80% к скорости атаки'], ['imm', 'Плащ Вечности', '🌀', 'полная неуязвимость 5 с каждые 20 с'],
    ['mana', 'Чаша Бездны', '🔮', 'бесконечная мана'], ['aura', 'Аура Стихий', '🌋', 'притягивает врагов, лут и сундуки со всей карты, жжёт врагов, разрушает хижины; вы теряете 1000 здоровья/с']];
  var ART_IDX = {}; ART_LIST.forEach(function (a, i) { ART_IDX[a[0]] = i; });
  if (!S.art) S.art = { own: {}, eq: [], feather: 0, all: false };
  if (!S.magnetUnlocked) S.magnetUnlocked = false;
  if (S.magnetOn === undefined) S.magnetOn = false;
  try { var asv = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); if (asv && asv.S && asv.S.art) { S.art = asv.S.art; if (!S.art.own) S.art.own = {}; if (!S.art.eq) S.art.eq = []; } } catch (e) {}
  // Артефакты, выбранные при перерождении, возвращаются в новый забег.
  if (Array.isArray(M.artKeeps)) M.artKeeps.forEach(function(id){ if (ART_IDX[id] !== undefined) S.art.own[id] = 1; });
  function artOn(id) { return S.art.eq.indexOf(id) >= 0; }
  function artSlots() { return S.art.all ? 10 : 3; }
  function artApply() {
    if (!S.art) return;
    if (artOn('xp')) S.xpB += 500;
    if (artOn('gold')) S.goldB += 500;
    if (artOn('def')) S.armor = Math.round(S.armor * 4);
    if (artOn('spd')) S.spdB += 0.6;
    if (artOn('aspd')) S.wtCd = Math.max(0.1, S.wtCd / 1.8);
  }
  function artDmgK() { return S.art && artOn('dmg') ? 5 : 1; }
  function artDefK() { return S.art && artOn('def') ? 0.6 : 1; }
  var artImmT = 0;
  function artImmune() { return S.art && artOn('imm') && artImmT % 20 < 5; }
  var artAuraT = 0, magnetT = 0, magnetIndex = -1;
  function magnetTick(dt) {
    if (!S.magnetUnlocked || !S.magnetOn || S.dead || !player || !drops.length) { magnetIndex = -1; return; }
    magnetT -= dt; if (magnetT > 0) return; magnetT = 0.08;
    var radius = 1000000, speed = 12, d, dx, dz, dd, step, picked = false;
    var budget = Math.min(18, drops.length);
    // Продолжаем с предыдущей позиции, даже если часть вещей нельзя подобрать.
    while (budget-- > 0 && drops.length) {
      if (magnetIndex < 0 || magnetIndex >= drops.length) magnetIndex = drops.length - 1;
      d = drops[magnetIndex--]; if (!d || d.fall > 0 || (!d.gold && !d.chest && !d.item)) continue;
      if (!d.gold && !d.chest && typeof bagFull === 'function' && bagFull(d)) continue;
      dx = player.x - d.x; dz = player.z - d.z; dd = Math.hypot(dx, dz);
      if (dd > radius) continue;
      if (dd <= 1.35) { if (tryPickup(d, true)) picked = true; continue; }
      step = Math.min(dd - 1.1, speed * 0.08); d.x += dx / dd * step; d.z += dz / dd * step; d.y = H(d.x, d.z);
      if (d.g) d.g.position.set(d.x, d.y, d.z);
    }
    if (picked) refreshAll();
  }
  function artTick(dt) {
    if (!S.art || !S.art.eq.length || S.dead) return;
    var i, g, d, dx, dz, dd, sp;
    if (artOn('imm')) { var was = artImmT % 20 < 5; artImmT += dt; if (!was && artImmT % 20 < 5) { addRing(player.x, player.y, player.z, 0x9ad8ff, 3, 0.8); S.inv = Math.max(S.inv || 0, 0); } }
    if (artOn('heal')) S.hp = Math.min(S.maxHp, S.hp + S.maxHp * 0.05 * dt);
    if (artOn('mana')) S.mp = S.maxMp;
    if (artOn('aura')) {
      for (i = 0; i < goblins.length; i++) {
        g = goblins[i]; if (g.dead || g.dragon) continue;
        if (g.isHut) { g.hp -= g.maxHp * 0.12 * dt; if (g.hp <= 0) { g.hp = 0; killGoblin(g); } continue; }
        dx = player.x - g.x; dz = player.z - g.z; dd = Math.hypot(dx, dz);
        if (dd > 2.2) { sp = Math.min(dd - 2, 9 * dt); var nx = g.x + dx / dd * sp, nz = g.z + dz / dd * sp; if (canStand(nx, nz)) { g.x = nx; g.z = nz; } }
        g.hp -= g.maxHp * (g.boss ? 0.004 : 0.03) * dt; g.state = 'chase';
        if (g.hp <= 0 && !g.dead) { g.hp = 0; killGoblin(g); }
      }
      // Королевский магнит обрабатывает добычу, пока он включён.
      for (i = 0; !(S.magnetUnlocked && S.magnetOn) && i < drops.length; i++) {
        d = drops[i]; dx = player.x - d.x; dz = player.z - d.z; dd = Math.hypot(dx, dz);
        if (dd > 1.2) { sp = Math.min(dd - 1, 12 * dt); var mx = d.x + dx / dd * sp, mz = d.z + dz / dd * sp; d.x = mx; d.z = mz; d.y = H(mx, mz); d.g.position.set(mx, d.y, mz); }
      }
      artAuraT += dt; if (artAuraT >= 1) { artAuraT = 0; S.hp = Math.max(1, S.hp - 1000); }
    }
  }
  /* --- выпадение: драконы несут артефакты, пёрышко — редкая тайна --- */
  function artGive(id, quiet) {
    if (S.art.own[id]) return false; S.art.own[id] = 1; var a = ART_LIST[ART_IDX[id]];
    toast('<b>✨ Божественный артефакт!</b> ' + a[2] + ' ' + a[1], '#ffe08a'); sfx('level'); saveDirty = true; if (!artPop.hidden) renderArt(); return true;
  }
  function artFromDragon(g, first) {
    var idx = Math.floor(LV.depth / 100 - 1) % 10, own = ART_LIST[idx][0], un = ART_LIST.filter(function (a) { return !S.art.own[a[0]]; });
    if (un.length && Math.random() < (first ? 0.6 : 0.3)) { var pick = S.art.own[own] ? un[Math.floor(Math.random() * un.length)][0] : own; artGive(pick); }
    if (!S.art.feather && Math.random() < (first ? 0.08 : 0.04)) { S.art.feather = 1; toast('<b>🪶 Божественное перо!</b> Откройте «Артефакты»: у пера есть тайна', '#ffe9a0'); sfx('level'); saveDirty = true; }
  }
  /* --- окно --- */
  var artBtn = document.createElement('button'); artBtn.className = 'btn'; artBtn.type = 'button'; artBtn.id = 'b-art'; artBtn.textContent = 'Артефакты';
  var bb0 = $('b-buff'); bb0.parentNode.insertBefore(artBtn, bb0.nextSibling);
  var artPop = document.createElement('div'); artPop.id = 'artPop'; artPop.hidden = true;
  artPop.style.cssText = 'position:fixed;right:10px;bottom:96px;z-index:41;width:330px;max-width:calc(100vw - 20px);max-height:calc(100vh - 120px);overflow:auto;background:rgba(24,16,12,.96);border:1px solid #c9a24a;border-radius:10px;padding:8px;color:#f2e4c8;font:13px sans-serif';
  document.body.appendChild(artPop);
  function renderArt() {
    var n = S.art.eq.length, rows = ART_LIST.map(function (a) {
      var own = !!S.art.own[a[0]], on = artOn(a[0]);
      return '<div style="display:flex;align-items:center;gap:6px;margin:3px 0;' + (own ? '' : 'opacity:.45') + '"><span style="font-size:20px">' + (own ? a[2] : '❔') + '</span><div style="flex:1;min-width:0;line-height:1.15"><b>' + (own ? a[1] : 'Неизвестный артефакт') + '</b><br><small style="opacity:.8">' + (own ? a[3] : 'падает с драконов') + '</small></div>' +
        (own ? '<button class="btn sm' + (on ? '' : ' go') + '" data-art="' + a[0] + '">' + (on ? 'Снять' : 'Надеть') + '</button>' : '') + '</div>';
    }).join('');
    var fth = S.art.feather ? (S.art.all ? '<div style="margin-top:6px;color:#ffe9a0">🪶 Перо раскрыто: надеть можно все 10.</div>' : '<div style="margin-top:6px;border-top:1px solid #6a5028;padding-top:6px"><b>🪶 Божественное перо</b><br><small style="opacity:.85">Тайна: перо раскроет себя тому, кто соберёт всех десятерых. Сейчас у вас ' + Object.keys(S.art.own).length + ' из 10.</small><br><button class="btn sm go" data-artf="1" style="margin-top:4px">Раскрыть тайну</button></div>') : '';
    artPop.innerHTML = '<div style="display:flex;gap:6px;align-items:center"><b style="flex:1">Тайник артефактов · надето ' + n + '/' + artSlots() + '</b><button class="btn sm" data-artx="1">✖</button></div><div style="opacity:.65;font-size:11px;margin:2px 0 4px">Артефакты нельзя продать, они хранятся только здесь.</div>' + rows + fth;
  }
  artBtn.addEventListener('click', function () { sfxInit(); artPop.hidden = !artPop.hidden; if (!artPop.hidden) renderArt(); });
  artPop.addEventListener('click', function (e) {
    var t = e.target.closest('[data-art],[data-artx],[data-artf]'); if (!t) return;
    if (t.hasAttribute('data-artx')) { artPop.hidden = true; return; }
    if (t.hasAttribute('data-artf')) {
      if (Object.keys(S.art.own).length >= 10) { S.art.all = true; toast('<b>🪶 Тайна раскрыта!</b> Теперь можно надеть все 10 артефактов', '#ffe9a0'); sfx('level'); saveDirty = true; }
      else toast('Перо молчит: соберите всех десятерых', '#ffcf8a');
      renderArt(); return;
    }
    var id = t.getAttribute('data-art'), k = S.art.eq.indexOf(id);
    if (k >= 0) S.art.eq.splice(k, 1);
    else if (S.art.eq.length >= artSlots()) { toast('Все слоты заняты (' + artSlots() + '). Сначала снимите другой артефакт', '#ffcf8a'); return; }
    else S.art.eq.push(id);
    derive(); saveDirty = true; renderArt();
  });
  var magnetBtn = document.createElement('button'); magnetBtn.className = 'btn'; magnetBtn.type = 'button'; magnetBtn.id = 'b-magnet';
  $('b-auto').parentNode.insertBefore(magnetBtn, $('b-auto').nextSibling);
  function magnetSync() { magnetBtn.textContent = S.magnetUnlocked ? '🧲 Магнит: ' + (S.magnetOn ? 'ВКЛ' : 'ВЫКЛ') : '🧲 Магнит: недоступен'; magnetBtn.classList.toggle('go', !!S.magnetOn); }
  function giveMagnet() { if (S.magnetUnlocked) return false; S.magnetUnlocked = true; S.magnetOn = true; saveDirty = true; try { saveGame(); } catch (eSaveMag) {} magnetSync(); toast('<b>🧲 Королевский магнит получен!</b> Он включён: притягивает золото, вещи и сундуки со всей карты. Нажмите кнопку, чтобы выключить.', '#9be8ff'); sfx('level'); return true; }
  magnetBtn.addEventListener('click', function(){ if (!S.magnetUnlocked) { toast('Магнит выдаётся после прохождения 10-й глубины.', '#ffcf8a'); return; } sfxInit(); S.magnetOn = !S.magnetOn; saveDirty = true; try { saveGame(); } catch (eSaveMag2) {} magnetSync(); toast('Магнит: <b>' + (S.magnetOn ? 'включён' : 'выключен') + '</b>', S.magnetOn ? '#9be8ff' : '#c9b79a'); });
  magnetSync();

// ===== arena =====
// Кровавые врата, волны, сбор добычи и сложность.
  /* ================= КРОВАВЫЕ ВРАТА: арена волн (1…100), каждая волна — минута ================= */
  var ARENA = null, ARENA_REQ = null, GATE = null, gateCd = 0, arenaLastFrom = -1;
  var arenaHud = document.createElement('div'); arenaHud.id = 'arenaHud'; arenaHud.hidden = true;
  arenaHud.style.cssText = 'position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:60;background:rgba(60,8,8,.88);border:1px solid #c03030;border-radius:10px;padding:6px 14px;color:#ffd8d0;font:bold 15px sans-serif;pointer-events:none;text-align:center';
  document.body.appendChild(arenaHud);
  var arenaMod = document.createElement('div'); arenaMod.id = 'arenaMod'; arenaMod.hidden = true;
  arenaMod.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:70;width:340px;max-width:calc(100vw - 24px);background:rgba(30,10,10,.97);border:2px solid #c03030;border-radius:12px;padding:14px;color:#f6dcd4;font:14px sans-serif;text-align:center';
  document.body.appendChild(arenaMod);
  var arenaCss = document.createElement('style'); arenaCss.textContent = 'body.inarena #toasts{top:164px!important}body.inarena .ctag.altar{display:none!important}'; document.head.appendChild(arenaCss);
  var arenaExitBtn = document.createElement('button'); arenaExitBtn.type = 'button'; arenaExitBtn.className = 'btn'; arenaExitBtn.textContent = 'Выйти с арены'; arenaExitBtn.hidden = true;
  arenaExitBtn.style.cssText = 'position:fixed;top:112px;left:50%;transform:translateX(-50%);z-index:50';
  document.body.appendChild(arenaExitBtn);
  arenaExitBtn.addEventListener('click', function () { sfxInit(); if (ARENA && !ARENA.over) { arenaMod.hidden = true; arenaExit(); } });
  function arenaModal(html, btns) {
    arenaMod.innerHTML = html + '<div style="display:flex;gap:8px;justify-content:center;margin-top:10px;flex-wrap:wrap">' + btns.map(function (b) { return '<button type="button" class="btn ' + (b[2] || '') + '" data-am="' + b[0] + '">' + b[1] + '</button>'; }).join('') + '</div>';
    arenaMod.hidden = false;
  }
  arenaMod.addEventListener('click', function (e) {
    var t = e.target.closest('[data-am]'); if (!t) return; var a = t.getAttribute('data-am'); sfxInit();
    if (a.indexOf('dif') === 0) { ARENA_DIF = +a.slice(3) || 1; try { localStorage.setItem('sunset-arena-dif', ARENA_DIF); } catch (e2) {} gateAsk(); return; }
    if (a.indexOf('enter') === 0) { GATE_SEEN = true; try { localStorage.setItem('sunset-gate-seen', '1'); } catch (e3) {} arenaMod.hidden = true; arenaEnter(parseInt(a.slice(5), 10) || 30); }
    else if (a === 'no') { arenaMod.hidden = true; gateCd = 25; }
    else if (a === 'next') { arenaCollect(); ARENA.wave++; ARENA.state = 'fight'; arenaWaveInit(); arenaMod.hidden = true; S.grace = 2; arenaBossWave(); toast('Волна ' + ARENA.wave + '!', '#ff7a6a'); }
    else if (a === 'stay') { arenaMod.hidden = true; toast('Соберите добычу, затем нажмите «Выйти с арены»', '#ffd36a'); }
    else if (a === 'exit') { arenaMod.hidden = true; arenaExit(); }
  });
  arenaMod.addEventListener('input', function (e) { if (e.target.id !== 'arDif') return; ARENA_DIF = Math.max(1, Math.min(100, +e.target.value || 1)); try { localStorage.setItem('sunset-arena-dif', ARENA_DIF); } catch (e2) {} var v = $('arDifV'); if (v) v.textContent = ARENA_DIF; var tn = $('arDifT'); if (tn) tn.textContent = difName(ARENA_DIF); var ti = $('arDifI'); if (ti) ti.textContent = difInfo(ARENA_DIF); var cs = arenaMod.querySelectorAll('.agc button'), q; for (q = 0; q < cs.length; q++) cs[q].classList.toggle('on', +cs[q].getAttribute('data-am').slice(3) === ARENA_DIF); });
  function gateClear() { GATE = null; try { var o = document.querySelectorAll('.gtag'); for (var i = 0; i < o.length; i++) o[i].remove(); } catch (e) {} }
  var ARENA_DIF = 1; try { ARENA_DIF = Math.max(1, Math.min(100, parseInt(localStorage.getItem('sunset-arena-dif'), 10) || 1)); } catch (e) {}
  var GATE_SEEN = false; try { GATE_SEEN = !!localStorage.getItem('sunset-gate-seen'); } catch (e) {}
  var ARENA_BEST = 0; try { ARENA_BEST = parseInt(localStorage.getItem('sunset-arena-best'), 10) || 0; } catch (e) {}
  function arenaSaveDif() { try { localStorage.setItem('sunset-arena-dif', ARENA_DIF); } catch (e) {} }
  function arenaWon(A) {
    var d = (A && A.dif) || 1;
    if (d > ARENA_BEST) { ARENA_BEST = d; try { localStorage.setItem('sunset-arena-best', d); } catch (e) {} toast('🏆 Новый рекорд сложности: <b>' + d + '</b>', '#ffd36a'); }
    if (typeof AP !== 'undefined' && AP.da && ARENA_DIF <= d) { ARENA_DIF = Math.min(100, d + 2); arenaSaveDif(); toast('Авто-сложность: следующая ' + ARENA_DIF, '#ffd36a'); }
  }
  function arenaLost() { if (typeof AP !== 'undefined' && AP.da && ARENA_DIF > 1) { ARENA_DIF = Math.max(1, ARENA_DIF - 3); arenaSaveDif(); toast('Авто-сложность: снижена до ' + ARENA_DIF, '#ff9a8a'); } }
  function difK(A) { return (((A && A.dif) || 1) - 1) * 0.5; }
  var DIF_NAMES = [[1, 'Разминка'], [6, 'Лёгкая'], [16, 'Обычная'], [31, 'Тяжёлая'], [56, 'Жёсткая'], [81, 'Адская']];
  function difName(d) { var n = DIF_NAMES[0][1], i; for (i = 0; i < DIF_NAMES.length; i++) if (d >= DIF_NAMES[i][0]) n = DIF_NAMES[i][1]; return n; }
  function difInfo(d) { var k = (d - 1) * 0.5; return 'Враги: здоровье ×' + (1 + k * 0.35).toFixed(1) + ', урон ×' + (1 + k * 0.9).toFixed(1) + ' · награды ×' + (1 + k * 0.25).toFixed(1); }
  var gateCss = document.createElement('style');
  gateCss.textContent = '#arenaMod{width:430px!important;padding:0!important;overflow:hidden;border-radius:16px!important;background:linear-gradient(180deg,#2a0d0d,#150808)!important;border:1px solid #c03030!important;box-shadow:0 0 0 3px #150808,0 0 0 4px rgba(192,48,48,.45),0 24px 70px #000!important;text-align:left!important}' +
    '#arenaMod .agh{display:flex;gap:12px;align-items:center;padding:14px 18px;background:radial-gradient(120% 140% at 0% 0%,rgba(255,60,40,.35),transparent 70%);border-bottom:1px solid rgba(192,48,48,.4)}#arenaMod .agh i{font-style:normal;font-size:34px;filter:drop-shadow(0 0 8px #ff2a1a)}#arenaMod .agh b{display:block;font:700 20px var(--font-display,serif);color:#ffd9cf}#arenaMod .agh small{display:block;color:#d9a79c;font:12.5px sans-serif;margin-top:2px}' +
    '#arenaMod .agb{margin:12px 16px 0;padding:11px 14px;border:1px solid rgba(214,120,100,.28);border-radius:12px;background:rgba(0,0,0,.28)}#arenaMod .agl{display:flex;justify-content:space-between;align-items:baseline;font:600 13px sans-serif;color:#e8c0b4;margin-bottom:6px}#arenaMod .agl b{font:700 22px var(--font-display,serif);color:#fff;margin:0 8px 0 6px}#arenaMod .agl em{font-style:normal;color:#ff9a7a;font-weight:700}' +
    '#arenaMod input[type=range]{width:100%;accent-color:#ff5a3a;margin:2px 0 6px}#arenaMod .agc{display:flex;gap:5px;flex-wrap:wrap}#arenaMod .agc button{flex:1;min-width:38px;padding:5px 0;border-radius:8px;border:1px solid #6a3a30;background:rgba(255,255,255,.05);color:#f1d4cb;font:600 13px sans-serif;cursor:pointer}#arenaMod .agc button.on{background:#ff5a3a;color:#fff;border-color:#ffd0c0}#arenaMod .agi{margin-top:7px;font:12.5px sans-serif;color:#d9a79c}' +
    '#arenaMod .agw{display:grid;grid-template-columns:repeat(4,1fr);gap:7px}#arenaMod .agw button{display:flex;flex-direction:column;align-items:center;gap:2px;padding:9px 2px;border-radius:10px;border:1px solid #c05040;background:linear-gradient(#5a1c16,#331010);color:#fff;cursor:pointer;font:inherit}#arenaMod .agw button:hover{background:linear-gradient(#7a2a1f,#4a1812)}#arenaMod .agw b{font:700 20px var(--font-display,serif)}#arenaMod .agw small{font:11.5px sans-serif;color:#f0b9ac}' +
    '#arenaMod .agr{margin:10px 16px 0;font:12.5px sans-serif;color:#ffd36a}#arenaMod .agf{display:flex;justify-content:center;padding:12px 16px 14px}#arenaMod .agf button{padding:7px 22px;border-radius:9px;border:1px solid #6a4a40;background:transparent;color:#cdb0a6;font:600 13px sans-serif;cursor:pointer}';
  document.head.appendChild(gateCss);
  function gateAsk() {
    var chips = [1, 5, 10, 25, 50, 100].map(function (v) { return '<button type="button" data-am="dif' + v + '"' + (v === ARENA_DIF ? ' class="on"' : '') + '>' + v + '</button>'; }).join('');
    var waves = [[10, 'быстро'], [30, 'обычно'], [100, 'марафон'], [1000, 'до упора']].map(function (q) { return '<button type="button" data-am="enter' + q[0] + '"><b>' + q[0] + '</b><small>' + q[1] + '</small></button>'; }).join('');
    arenaMod.innerHTML = '<div class="agh"><i>🩸</i><div><b>Кровавые врата</b><small>Волны врагов без остановки. После каждой волны дождь сундуков, в конце бонус.</small></div></div>' +
      '<div class="agr">' + (ARENA_BEST ? '🏆 Рекорд: пройдена сложность ' + ARENA_BEST + '. Попробуй ' + Math.min(100, ARENA_BEST + 3) + '.' : 'Новичку: начни со сложности 1–3 и 10 волн.') + (GATE_SEEN ? '' : ' <span style="color:#ffb0a0">Первый раз выбери сам: ползунок, потом число волн.</span>') + '</div>' +
      '<div class="agb"><div class="agl"><span>1. Сложность<b id="arDifV">' + ARENA_DIF + '</b><span style="opacity:.7">из 100</span></span><em id="arDifT">' + difName(ARENA_DIF) + '</em></div><input type="range" id="arDif" min="1" max="100" value="' + ARENA_DIF + '"><div class="agc">' + chips + '</div><div class="agi" id="arDifI">' + difInfo(ARENA_DIF) + '</div></div>' +
      '<div class="agb"><div class="agl"><span>2. Сколько волн? Нажми, чтобы войти</span></div><div class="agw">' + waves + '</div></div>' +
      '<div class="agf"><button type="button" data-am="no">Не сейчас</button></div>';
    arenaMod.hidden = false;
  }
  function gateMaybe(force) {
    gateClear(); if (!LV || LV.arena || ARENA_REQ || (!force && (LV.depth < 2 || isDragonDepth(LV.depth) || LV.depth === arenaLastFrom || Math.random() > 0.18))) return;
    for (var k = 0; k < 120; k++) {
      var x = (Math.random() - 0.5) * (HALF * 2 - 16), z = (Math.random() - 0.5) * (HALF * 2 - 16);
      if (force) { var fa = Math.random() * 6.283, fr = 16 + Math.random() * 10; x = player.x + Math.cos(fa) * fr; z = player.z + Math.sin(fa) * fr; }
      if (!canStand(x, z) || hAt0(x, z) <= P.walkMin + 0.4 || slopeAt(x, z) > 0.5 || obsBlocked(x, z, 2.5)) continue;
      if (Math.hypot(x - FIRE.x, z - FIRE.z) < 14 || Math.hypot(x - HERO0.x, z - HERO0.z) < 12) continue;
      if (navNearest && nav && !navOk(x, z)) continue;
      var g = new THREE.Group(), y = H(x, z); g.position.set(x, y, z);
      var red = new THREE.MeshStandardMaterial({ color: 0x8a1010, emissive: 0xff2010, emissiveIntensity: 0.9, roughness: 0.6, flatShading: true });
      var ring = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.22, 7, 20), red); ring.position.y = 1.7; g.add(ring);
      var disc = new THREE.Mesh(new THREE.CircleGeometry(1.4, 20), new THREE.MeshBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: 0.55, side: THREE.DoubleSide, fog: false })); disc.position.y = 1.7; g.add(disc);
      [-1, 1].forEach(function (s) { var sp = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.6, 5), new THREE.MeshStandardMaterial({ color: 0x2a1a1a, flatShading: true })); sp.position.set(s * 1.7, 0.8, 0); g.add(sp); });
      var gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff3020, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9, fog: false })); gl.scale.set(7, 7, 1); gl.position.y = 1.7; g.add(gl);
      worldRoot.add(g);
      var tag = document.createElement('div'); tag.className = 'ctag gtag'; tag.style.color = '#ff7a6a'; tag.textContent = '🩸 Кровавые врата'; $('floaters').appendChild(tag);
      GATE = { x: x, z: z, y: y, g: g, ring: ring, tag: tag, lv: LV, ask: false };
      if (force) {
        g.scale.set(0.01, 0.01, 0.01); GATE.born = 0;
        var pil = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 60, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xff3a22, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
        pil.position.y = 30; g.add(pil); GATE.pil = pil;
        try { sfx('portal'); toast('🩸 <b>Появились Кровавые врата!</b>', '#ff7a6a'); } catch (e) {}
        [0, 250, 550].forEach(function (dl, n) { setTimeout(function () { try { addRing(x, y + 0.3, z, 0xff3020, 5 + n * 4, 0.9); } catch (e) {} }, dl); });
      }
      return;
    }
  }
  function arenaEnter(mx) { if (transitioning) return; ARENA_REQ = { from: LV.depth, wave: 1, max: mx || 30, dif: ARENA_DIF }; player.dest = null; player.target = null; sfx('portal'); startLevel(LV.depth, false); }
  function arenaBegin() {
    ARENA = ARENA_REQ; ARENA_REQ = null; ARENA.state = 'fight'; ARENA.spawnT = 0; ARENA.over = false; ARENA.kills = 0; arenaWaveInit();
    LV.arena = true; LV.bossSpawned = true; LV.clearedN = LV.n; gateClear();
    camps.forEach(function (c) { c.cleared = true; if (c.group) c.group.visible = false; if (c.tag) c.tag.style.display = 'none'; });
    if (altar) { altar.used = true; altar.ready = false; if (altar.flame) altar.flame.visible = false; }
    if (portal) { portal.active = false; }
    S.hp = S.maxHp; S.mp = S.maxMp; S.grace = 3;
    setTimeout(function () { try { $('lcSmall').textContent = 'Глубина ' + LV.depth; $('lcTitle').textContent = 'Кровавая арена'; $('lcSub').textContent = 'Волна за волной. Бейте всех!'; refreshQuest(); } catch (e) {} }, 400);
    toast('<b>🩸 Кровавая арена!</b> Отбейте все волны', '#ff7a6a');
  }
  function arenaLvl() { return Math.max(enemyLvl(LV.depth, 2), Math.floor(S.level * Math.min(1, 0.4 + (ARENA ? ARENA.wave : 1) * 0.006))); }
  function arenaWaveInit() { var A = ARENA, w = A.wave; A.t = 0; A.total = Math.min(240, Math.round((10 + Math.floor(w * 2)) * (1 + difK(A) * 0.08))); A.toSpawn = A.total; A.spawnT = 0; }
  function arenaSpawn(boss) {
    var A = ARENA, i, x, z, an, r;
    for (i = 0; i < 10; i++) { an = Math.random() * 6.283; r = 15 + Math.random() * 8; x = player.x + Math.cos(an) * r; z = player.z + Math.sin(an) * r; if (canStand(x, z)) break; if (i === 9) return null; }
    var w = A.wave, ease = Math.min(1.6, 0.5 + w * 0.04), g = boss ? spawnGoblin(x, z, true, -1, arenaLvl() + 2, { ease: Math.min(1.2, 0.4 + w * 0.02) }) : spawnGoblin(x, z, false, -1, arenaLvl(), { type: pickType({ idx: 3 }), ease: ease });
    g.arenaMob = true; g.state = 'chase'; g.aggro = 80; g.xpK = (g.xpK || 1) * 0.6;
    var tpx = TYPES[g.type] || { hp: 1 };
    /* сложность привязана к силе героя: HP врага = N ударов героя, удар врага = доля HP героя после брони */
    g.maxHp = Math.max(6, Math.round(baseDmg() * (1 + w * 0.3) * (1 + difK(A) * 0.35) * tpx.hp * (boss ? 4 : 1))); g.hp = g.maxHp;
    var pw = 0.0008 + 0.0004 * w + 0.00001 * w * w, mit = S.armor / (S.armor + 60 + 12 * g.lvl);
    g.dmg = S.maxHp * pw * (1 + difK(A) * 0.9) / Math.max(0.002, 1 - mit) * (boss ? 1.9 : 1) * (0.6 + 0.4 * (tpx.dmg || 1));
    if (!boss && Math.random() < Math.min(0.6, w * 0.008 + difK(A) * 0.03)) mkElite(g);
    if (boss) g.name = '🩸 ' + g.name; return g;
  }
  function arenaBossWave() { var A = ARENA; if (A.wave % 10 === 0) { var n = A.wave % 100 === 0 ? 5 : 1; for (var i = 0; i < n; i++) arenaSpawn(true); toast('<b>Босс волны!</b>', '#ff5a4a'); } }
  function arenaCollect() {
    var changed = false;
    for (var ps = 0; ps < 3; ps++) {
      var picked = false;
      drops.slice().forEach(function (d) {
        try { if (tryPickup(d, true)) picked = true; } catch (e) {}
      });
      if (!picked) break;
      changed = true;
    }
    if (changed) refreshAll();
  }
  function arenaReward(w) {
    var d = LV.depth, lvl = arenaLvl(), i, dk = difK(ARENA), rk = 1 + dk * 0.25, n = Math.round((6 + Math.floor(w / 3)) * (1 + dk * 0.15));
    giveGold(player.x, player.y + 2.6, player.z, (4 + 1.2 * lvl) * (8 + w * 2) * rk);
    gainXp((3 + 1.2 * lvl) * (8 + w * 2) * rk);
    for (i = 0; i < n; i++) spawnDrop(player.x, player.z, genItem(randSlot(), dropPower(d, 3 + w * 0.08 + dk * 0.12) + (i === 0 ? 1 : 0), { luck: (d - 1) * 0.12 + 1.5 + w * 0.06 + dk * 0.5, minAff: w >= 50 ? 2 : w >= 15 ? 1 : 0 }));
    for (i = 0; i < 1 + Math.floor(w / 10); i++) spawnDrop(player.x, player.z, skMakeBook(d, 1 + w * 0.03, Math.min(4, Math.floor(w / 20))));
    if (w % 5 === 0) buffBook(undefined, 1 + Math.floor(w / 5));
    if (w % 10 === 0) { var nc = w % 100 === 0 ? 3 : 1; for (i = 0; i < nc; i++) { var a = Math.random() * 6.283; spawnChest(player.x + Math.cos(a) * 3, player.z + Math.sin(a) * 3, w % 100 === 0 ? 4 : Math.min(4, 1 + Math.floor(w / 30))); } }
    if (w % 100 === 0) {
      spawnDrop(player.x, player.z, bagUpItem());
      for (i = 0; i < 25; i++) spawnDrop(player.x, player.z, genItem(randSlot(), dropPower(d, 12), { luck: (d - 1) * 0.12 + 8, minAff: 2 }));
      var un = ART_LIST.filter(function (q) { return !S.art.own[q[0]]; }); if (un.length && Math.random() < 0.5) artGive(un[Math.floor(Math.random() * un.length)][0]);
    }
  }
  function arenaChestRain(w) {
    var n = Math.round((20 + Math.min(20, Math.floor(w / 5))) * (1 + difK(ARENA) * 0.1)), i;
    toast('<b>Дождь сундуков!</b>', '#ffd36a');
    for (i = 0; i < n; i++) (function (k) {
      setTimeout(function () {
        if (!ARENA) return;
        var x, z, tries = 0, an, r; do { an = Math.random() * 6.283; r = 3 + Math.random() * 8; x = player.x + Math.cos(an) * r; z = player.z + Math.sin(an) * r; } while (!canStand(x, z) && tries++ < 12);
        var rar = Math.max(Math.min(4, Math.floor(w / 25)), skRollRar(LV.depth, 1 + w * 0.08)); rar = Math.min(4, rar);
        var d = spawnChest(x, z, rar); if (d) d.fall = 14;
      }, k * 80);
    })(i);
  }
  var ARENA_MAX = 30;
  function arenaWaveEnd() {
    var A = ARENA, w = A.wave;
    goblins.forEach(function (g) { if (g.arenaMob && !g.dead) { g.dead = true; g.deadT = 0; } });
    try { lookProg('arena', w); } catch (e) {}
    arenaReward(w); arenaChestRain(w); sfx('level'); player.target = null;
    toast('<b>Волна ' + w + ' пройдена!</b>', '#ffd36a');
    if (w >= (A.max || ARENA_MAX)) { arenaReward(Math.round(w * 1.5) + 10); A.state = 'done'; A.doneT = 5; arenaWon(A); arenaModal('<b style="font-size:17px">🏆 Кровавая арена пройдена!</b><br>Волна ' + (A.max || ARENA_MAX) + ' позади. Сундуки ещё падают: соберите добычу, потом выходите.', [['stay', 'Остаться и собрать'], ['exit', 'Забрать и выйти', 'go']]); return; }
    A.wave++; A.state = 'fight'; arenaWaveInit(); S.grace = 1; arenaBossWave();
  }
  function arenaExit() { try { apDepth = -1; apIdx = 0; apT = 0; apIdle = false; } catch (e0) {} var from = ARENA ? ARENA.from : (LV ? LV.depth : 1); arenaCollect(); ARENA = null; arenaHud.hidden = true; arenaExitBtn.hidden = true; arenaLastFrom = from; S.grace = 2; saveDirty = true; startLevel(from, false); }
  var inArenaCls = false;
  function arenaTick(dt) {
    if (!LV) return;
    var wantCls = !!(ARENA && LV.arena); if (wantCls !== inArenaCls) { inArenaCls = wantCls; document.body.classList.toggle('inarena', wantCls); }
    if (ARENA && !LV.arena) { ARENA = null; arenaHud.hidden = true; arenaExitBtn.hidden = true; arenaMod.hidden = true; }
    if (GATE && GATE.lv !== LV) { gateClear(); }
    if (!ARENA) {
      if (!GATE || transitioning || S.paused || S.dead) return;
      GATE.ring.rotation.z += dt * 0.8; if (gateCd > 0) gateCd -= dt;
      if (GATE.born !== undefined) {
        GATE.born += dt; var bk = Math.min(1, GATE.born / 1.3), ek = 1 - Math.pow(1 - bk, 3), ov = ek < 1 ? 1 + Math.sin(bk * 3.14) * 0.25 : 1;
        GATE.g.scale.setScalar(Math.max(0.01, ek * ov)); GATE.ring.rotation.z += dt * 6 * (1 - bk);
        if (GATE.pil) { GATE.pil.material.opacity = Math.max(0, 0.7 * (1 - GATE.born / 5)); if (GATE.born > 5) { GATE.g.remove(GATE.pil); GATE.pil = null; } }
        if (GATE.born > 5) delete GATE.born;
      }
      try { placeTag(GATE.tag, GATE.x, GATE.y + 4.6, GATE.z, 300); } catch (e) {}
      if (gateCd <= 0 && arenaMod.hidden && Math.hypot(player.x - GATE.x, player.z - GATE.z) < 2.6) gateAsk(); 
      return;
    }
    var A = ARENA, alive = 0, i;
    for (i = 0; i < drops.length; i++) { var fd = drops[i]; if (fd.fall > 0) { fd.fall = Math.max(0, fd.fall - dt * 20); fd.g.position.y = fd.y + fd.fall; if (fd.fall === 0) { addRing(fd.x, fd.y, fd.z, 0xffd36a, 1.6, 0.4); sfx('hit'); } } }
    if (S.dead && !A.over) { A.over = true; arenaLost(); arenaMod.hidden = true; toast('Вы пали на волне ' + A.wave + '. Награды прошлых волн остаются у вас', '#ff9a8a'); }
    if (A.over) { if (!S.dead) arenaExit(); return; }
    for (i = 0; i < goblins.length; i++) if (goblins[i].arenaMob && !goblins[i].dead) alive++;
    arenaHud.hidden = false; arenaExitBtn.hidden = false;
    arenaHud.textContent = '🩸 Волна ' + A.wave + '/' + (A.max || ARENA_MAX) + ' · сл. ' + (A.dif || 1) + ' · ' + (A.state === 'fight' ? 'врагов осталось ' + (alive + A.toSpawn) : A.state === 'done' ? 'пройдена · собери добычу и нажми «Выйти»' : 'пройдена') + (typeof AP !== 'undefined' && !AP.on && A.state !== 'done' ? ' · нажми АВТО: герой будет драться сам' : '');
    if (A.state === 'done') { A.doneT -= dt; return; }
    if (A.state === 'rest') { A.rest += dt; if (!A.rc && A.rest > 4.5) { A.rc = true; arenaCollect(); } if (A.rest > 5.5) { A.wave++; A.state = 'fight'; arenaWaveInit(); S.grace = 2; arenaBossWave(); } return; }
    if (A.state !== 'fight') return;
    A.t += dt; A.col = (A.col || 0) - dt;
    if (A.col <= 0) { A.col = 0.8; for (var ci = 0; ci < drops.length; ci++) { var cd = drops[ci]; if (!(cd.fall > 0) && Math.hypot(cd.x - player.x, cd.z - player.z) < 14) { try { tryPickup(cd); } catch (ec) {} } } }
    A.stk = (A.stk || 0) - dt;
    if (A.stk <= 0) {
      A.stk = 1.5;
      for (i = 0; i < goblins.length; i++) {
        var sg = goblins[i]; if (!sg.arenaMob || sg.dead) continue;
        var sd = Math.hypot(sg.x - player.x, sg.z - player.z);
        if (sg.sx !== undefined && Math.hypot(sg.x - sg.sx, sg.z - sg.sz) < 0.6 && sd > 5) {
          sg.sc = (sg.sc || 0) + 1;
          if (sg.sc >= 2) {
            sg.sc = 0;
            for (var tr = 0; tr < 12; tr++) { var ta = Math.random() * 6.283, tr2 = 7 + Math.random() * 5, tx = player.x + Math.cos(ta) * tr2, tz = player.z + Math.sin(ta) * tr2; if (canStand(tx, tz)) { sg.x = tx; sg.z = tz; sg.y = H(tx, tz); break; } }
          }
        } else sg.sc = 0;
        sg.sx = sg.x; sg.sz = sg.z;
      }
    }
    var cap = Math.min(isMobile ? 28 : 45, 8 + A.wave) + (A.wave % 100 === 0 ? 15 : 0);
    A.spawnT -= dt;
    if (A.toSpawn > 0 && alive < cap && A.spawnT <= 0) { var burst = Math.min(3, A.toSpawn, cap - alive); for (var q = 0; q < burst; q++) { if (arenaSpawn(false)) A.toSpawn--; else A.toSpawn--; } A.spawnT = 0.35; }
    if ((A.toSpawn <= 0 && alive < 3) || A.t > 150) arenaWaveEnd();
  }

// ===== cosmetics =====
// Куб и облики персонажа.
  /* ================= КУБ: перенос свойства с вещи из рюкзака на надетую вещь ================= */
  var cubeSrc = null, cubeMod = document.createElement('div'); cubeMod.id = 'cubeMod'; cubeMod.hidden = true;
  cubeMod.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:80;width:430px;max-width:calc(100vw - 20px);max-height:calc(100vh - 40px);overflow:auto;background:rgba(22,16,30,.98);border:2px solid #9a6aff;border-radius:12px;padding:12px;color:#eadff8;font:13px sans-serif';
  document.body.appendChild(cubeMod);
  function cubeCap(t) { return t.tier >= 6 ? 4 : 3; }
  function cubeCost(src, tgt) { return Math.round(itemPrice(src) * 10 * (1 + tgt.aff.length * 0.5)); }
  function cubeTargets(src) { return SLOTS.filter(function (k) { return S.eq[k] && slotOf(k) === src.slot; }); }
  function cubeWeakest(t) { var bi = 0, bv = 1e9; t.aff.forEach(function (a, i) { var w = a.v * AFX[a.k].w; if (w < bv) { bv = w; bi = i; } }); return bi; }
  function cubeOpen(i) { var it = S.bag[i]; if (!it || it.book || !it.aff || !it.aff.length) { toast('У вещи нет свойств для переноса', '#e07a6a'); return; } cubeSrc = it; cubeRender(); }
  function cubeRender() {
    var src = cubeSrc; if (!src || S.bag.indexOf(src) < 0) { cubeMod.hidden = true; cubeSrc = null; return; }
    var tg = cubeTargets(src), h = '<div style="display:flex;align-items:center"><b style="flex:1;font-size:15px">⬡ Куб · перенос свойства</b><button class="btn sm" data-cx="1">✖</button></div>';
    h += '<div style="opacity:.8;margin:4px 0 6px">Источник: <b style="color:' + RCOL[src.tier] + '">' + itemName(src) + '</b> (будет уничтожена). Свойство переносится на надетую вещь того же слота. Заточка и основа цели не меняются.</div>';
    if (!tg.length) h += '<p class="note">Нет надетой вещи этого слота.</p>';
    tg.forEach(function (k) {
      var t = S.eq[k]; h += '<div style="border-top:1px solid #4a3a6a;padding:5px 0"><div>' + SLOTN[k] + ': <b style="color:' + RCOL[t.tier] + '">' + itemName(t) + '</b> · свойства: ' + (t.aff.map(function (a) { return AFX[a.k].n + ' ' + a.v + AFX[a.k].u; }).join(', ') || 'нет') + '</div>';
      src.aff.forEach(function (a, ai) {
        var same = null; t.aff.forEach(function (b) { if (b.k === a.k) same = b; });
        var what = same ? (same.v >= a.v ? null : 'усилит ' + AFX[a.k].n + ' до ' + a.v + AFX[a.k].u) : (t.aff.length < cubeCap(t) ? 'добавит' : 'заменит «' + AFX[t.aff[cubeWeakest(t)].k].n + '»');
        var c = cubeCost(src, t);
        h += '<div style="display:flex;gap:6px;align-items:center;margin:3px 0"><span style="flex:1">' + AFX[a.k].n + ' <b>' + a.v + AFX[a.k].u + '</b> <i style="opacity:.7">' + (what || 'у цели уже не слабее') + '</i></span>' + (what ? '<button class="btn sm go" data-cube="' + k + '|' + ai + '"' + (S.gold < c ? ' disabled' : '') + '>Перенести · ' + c + ' з.</button>' : '') + '</div>';
      });
      h += '</div>';
    });
    cubeMod.innerHTML = h; cubeMod.hidden = false;
  }
  cubeMod.addEventListener('click', function (e) {
    var t = e.target.closest('[data-cx],[data-cube]'); if (!t) return; sfxInit();
    if (t.hasAttribute('data-cx')) { cubeMod.hidden = true; cubeSrc = null; return; }
    var p = t.getAttribute('data-cube').split('|'), tgt = S.eq[p[0]], src = cubeSrc; if (!tgt || !src || src.lock) { if (src && src.lock) toast('Вещь закреплена', '#e07a6a'); return; }
    var a = src.aff[+p[1]]; if (!a) return; var c = cubeCost(src, tgt); if (S.gold < c) { toast('Не хватает золота'); return; }
    var same = null; tgt.aff.forEach(function (b) { if (b.k === a.k) same = b; });
    if (same) { if (same.v >= a.v) return; same.v = a.v; }
    else if (tgt.aff.length < cubeCap(tgt)) tgt.aff.push({ k: a.k, v: a.v });
    else tgt.aff[cubeWeakest(tgt)] = { k: a.k, v: a.v };
    S.gold -= c; S.bag.splice(S.bag.indexOf(src), 1); if (S.sel && S.sel.indexOf('b:') === 0) S.sel = null;
    cubeSrc = null; cubeMod.hidden = true; derive(); saveDirty = true; sfx('level'); addRing(player.x, player.y, player.z, 0x9a6aff, 2.4, 0.6);
    toast('<b>⬡ Куб:</b> ' + AFX[a.k].n + ' перенесено на ' + itemName(tgt), '#c9a8ff'); try { renderChar(); } catch (er) {}
  });
  /* ================= ОБЛИКИ: ауры и эффекты на герое (косметика), открываются за достижения ================= */
  var FXL = [
    { id: 'none', n: 'Обычный', ic: '🧍', need: 'всегда доступен', test: function () { return true; } },
    { id: 'fire', n: 'Огненный', ic: '🔥', need: 'всегда доступен (подарок)', test: function () { return true; }, c1: 0xff5a10, c2: 0xffd040, mode: 'rise', cnt: 46, sz: 0.34, ring: 0xff6a20, glow: 0xff5a10, cloak: true },
    { id: 'shadow', n: 'Теневой', ic: '🌑', need: 'победить дракона', test: function () { return P_().dragon >= 1; }, c1: 0x4a2a7a, c2: 0x9a6aff, mode: 'fall', cnt: 40, sz: 0.4, ring: 0x6a3aaa, glow: 0x5a2a9a, cloak: true },
    { id: 'ice', n: 'Ледяной', ic: '❄️', need: 'победить рыцаря-босса', test: function () { return P_().knight >= 1; }, c1: 0xa8e4ff, c2: 0xffffff, mode: 'orbit', cnt: 36, sz: 0.3, ring: 0x7ad0ff, glow: 0x6ac0ff },
    { id: 'storm', n: 'Грозовой', ic: '⚡', need: 'пройти 10 волн арены', test: function () { return P_().arena >= 10; }, c1: 0xfff06a, c2: 0x6ab4ff, mode: 'orbit', cnt: 30, sz: 0.28, ring: 0xfff06a, glow: 0x8ac0ff, fast: true },
    { id: 'holy', n: 'Святой', ic: '✨', need: 'собрать 3 артефакта', test: function () { return artCount() >= 3; }, c1: 0xfff0b0, c2: 0xffffff, mode: 'rise', cnt: 38, sz: 0.3, ring: 0xffe890, glow: 0xffe070, slow: true },
    { id: 'nature', n: 'Лесной', ic: '🌿', need: 'победить 3 драконов', test: function () { return P_().dragon >= 3; }, c1: 0x6aff6a, c2: 0xd8ff90, mode: 'orbit', cnt: 34, sz: 0.3, ring: 0x6adf5a, glow: 0x4adf4a, slow: true },
    { id: 'death', n: 'Аура смерти', ic: '💀', need: 'пройти 30 волн арены', test: function () { return P_().arena >= 30; }, c1: 0x300040, c2: 0xb040ff, mode: 'fall', cnt: 56, sz: 0.5, ring: 0x9a20d0, glow: 0x7010a0, cloak: true, big: true },
    { id: 'blood', n: 'Кровавый', ic: '🩸', need: 'пройти 100 волн арены', test: function () { return P_().arena >= 100; }, c1: 0xc01010, c2: 0xff6a5a, mode: 'rise', cnt: 44, sz: 0.34, ring: 0xd01818, glow: 0xc01010, cloak: true },
    { id: 'gold', n: 'Золотой', ic: '👑', need: 'накопить 1 млрд золота', test: function () { return S.gold >= 1e9; }, c1: 0xffd040, c2: 0xfff4b0, mode: 'orbit', cnt: 40, sz: 0.32, ring: 0xffc830, glow: 0xffc030 },
    { id: 'cosmic', n: 'Космический', ic: '🌌', need: 'собрать все 10 артефактов', test: function () { return artCount() >= 10 || !!S.art.all; }, c1: 0x6a8aff, c2: 0xff6aff, mode: 'orbit', cnt: 60, sz: 0.34, ring: 0xaa6aff, glow: 0x8a6aff, rainbow: true, cloak: true }
  ];
  var FXI = {}; FXL.forEach(function (l) { FXI[l.id] = l; });
  var fxlOld = null; try { fxlOld = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) {}
  if (typeof S.look !== 'number') S.look = (fxlOld && fxlOld.S && typeof fxlOld.S.look === 'number') ? fxlOld.S.look : 0;
  if (!S.fxl) S.fxl = { own: { none: 1, fire: 1 }, cur: 'none', prog: { dragon: 0, knight: 0, arena: 0 } };
  try { if (fxlOld && fxlOld.S && !fxlOld.S.fxl && fxlOld.S.look && typeof fxlOld.S.look === 'object' && fxlOld.S.look.own) fxlOld.S.fxl = fxlOld.S.look; } catch (e) {}
  try { if (fxlOld && fxlOld.S && fxlOld.S.fxl) { S.fxl = fxlOld.S.fxl; if (!S.fxl.own) S.fxl.own = { none: 1, fire: 1 }; if (!S.fxl.prog) S.fxl.prog = { dragon: 0, knight: 0, arena: 0 }; } } catch (e) {}
  function P_() { return S.fxl.prog; }
  function artCount() { var n = 0; if (S.art && S.art.own) for (var k in S.art.own) if (S.art.own[k]) n++; return n; }
  function lookProg(k, v) {
    var p = S.fxl.prog; if (k === 'arena') p.arena = Math.max(p.arena || 0, v); else p[k] = (p[k] || 0) + (v || 1);
    lookCheck(); saveDirty = true;
  }
  function lookCheck() {
    FXL.forEach(function (l) {
      if (!S.fxl.own[l.id] && l.test()) { S.fxl.own[l.id] = 1; try { toast('<b>' + l.ic + ' Новый облик:</b> ' + l.n, '#ffe08a'); sfx('level'); } catch (e) {} saveDirty = true; if (!lookWin.hidden) renderLook(); }
    });
  }
  var lookG = new THREE.Group(); lookG.scale.setScalar(1.45); pg.add(lookG);
  var lookCur = null, lookPts = null, lookPh = null, lookRing = null, lookGlow = null, lookCloak = [], lookT = 0, lookChk = 0, lookPrev = null;
  function lookClear() {
    while (lookG.children.length) { var c = lookG.children[0]; lookG.remove(c); try { if (c.geometry) c.geometry.dispose(); if (c.material) c.material.dispose(); } catch (e) {} }
    lookPts = null; lookRing = null; lookGlow = null; lookCloak = [];
  }
  function lookBuild(id) {
    lookClear(); lookCur = id; var l = FXI[id]; if (!l || !l.mode) return;
    var lite = document.body.classList.contains('lite'), n = Math.round(l.cnt * (isMobile ? 0.55 : 1) * (lite ? 0.6 : 1)), i;
    var pos = new Float32Array(n * 3), col = new Float32Array(n * 3), c1 = new THREE.Color(l.c1), c2 = new THREE.Color(l.c2), tmp = new THREE.Color();
    lookPh = [];
    for (i = 0; i < n; i++) {
      lookPh.push({ a: Math.random() * 6.283, r: 0.5 + Math.random() * 0.9, h: Math.random(), s: 0.5 + Math.random() * 0.9 });
      if (l.rainbow) tmp.setHSL(Math.random(), 0.9, 0.65); else tmp.copy(c1).lerp(c2, Math.random());
      col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
    }
    var geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    lookPts = new THREE.Points(geo, new THREE.PointsMaterial({ map: glowTex, size: l.sz * 1.5 * (l.big ? 1.3 : 1), vertexColors: true, transparent: true, depthWrite: false, blending: l.id === 'death' ? THREE.NormalBlending : THREE.AdditiveBlending, opacity: 0.95 }));
    lookPts.frustumCulled = false; lookG.add(lookPts);
    lookRing = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.25, 40), new THREE.MeshBasicMaterial({ color: l.ring, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    lookRing.rotation.x = -Math.PI / 2; lookRing.position.y = 0.07; lookG.add(lookRing);
    lookGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: l.glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.4, fog: false })); lookGlow.scale.set(3.4, 3.8, 1); lookGlow.position.y = 1.3; lookG.add(lookGlow);
    if (l.cloak && !lite) for (i = 0; i < 3; i++) { var cs = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: i % 2 ? l.c2 : l.c1, transparent: true, depthWrite: false, blending: l.id === 'death' ? THREE.NormalBlending : THREE.AdditiveBlending, opacity: 0.55, fog: false })); cs.position.set(0, 1.5 - i * 0.35, -0.35 - i * 0.12); cs.userData.i = i; lookG.add(cs); lookCloak.push(cs); }
  }
  function lookEff() { return lookPrev || S.fxl.cur || 'none'; }
  function lookTick(dt, t) {
    var id = lookEff(); if (!FXI[id] || !FXI[id].test) id = 'none';
    if (id !== lookCur) lookBuild(id);
    lookChk -= dt; if (lookChk <= 0) { lookChk = 4; lookCheck(); }
    if (!lookPts) return;
    var l = FXI[id], a = lookPts.geometry.attributes.position.array, i, p, sp = (l.fast ? 2.4 : l.slow ? 0.6 : 1), ph = lookPh, ang, y;
    lookT += dt * sp;
    for (i = 0; i < ph.length; i++) {
      p = ph[i];
      if (l.mode === 'rise') { y = ((p.h + lookT * 0.35 * p.s) % 1); ang = p.a + lookT * 0.8; a[i * 3] = Math.cos(ang) * p.r * (1 - y * 0.6); a[i * 3 + 1] = 0.1 + y * 2.8; a[i * 3 + 2] = Math.sin(ang) * p.r * (1 - y * 0.6); }
      else if (l.mode === 'fall') { y = 1 - ((p.h + lookT * 0.28 * p.s) % 1); ang = p.a + lookT * 0.5; a[i * 3] = Math.cos(ang) * p.r * (0.6 + y * 0.6); a[i * 3 + 1] = 0.1 + y * 3.0; a[i * 3 + 2] = Math.sin(ang) * p.r * (0.6 + y * 0.6); }
      else { ang = p.a + lookT * 1.4 * p.s; y = 0.4 + p.h * 2.2 + Math.sin(lookT * 2 + p.a) * 0.15; a[i * 3] = Math.cos(ang) * p.r; a[i * 3 + 1] = y; a[i * 3 + 2] = Math.sin(ang) * p.r; }
    }
    lookPts.geometry.attributes.position.needsUpdate = true;
    if (lookRing) { lookRing.rotation.z += dt * 1.2; lookRing.material.opacity = 0.38 + Math.sin(t * 3) * 0.12; }
    if (lookGlow) lookGlow.material.opacity = 0.32 + Math.sin(t * 2.4) * 0.1;
    for (i = 0; i < lookCloak.length; i++) { var cs = lookCloak[i]; cs.scale.setScalar(1.4 + Math.sin(t * 5 + i * 1.7) * 0.22 + i * 0.1); cs.position.y = 1.5 - i * 0.35 + Math.sin(t * 4 + i) * 0.06; }
    lookG.visible = !S.dead;
  }
  /* панель */
  var lookBtn = document.createElement('button'); lookBtn.className = 'btn'; lookBtn.type = 'button'; lookBtn.id = 'b-look'; lookBtn.textContent = 'Облик';
  var ab0 = $('b-art'); ab0.parentNode.insertBefore(lookBtn, ab0.nextSibling);
  var lookWin = document.createElement('div'); lookWin.id = 'lookWin'; lookWin.hidden = true;
  lookWin.style.cssText = 'position:fixed;right:10px;bottom:96px;z-index:41;width:330px;max-width:calc(100vw - 20px);min-height:140px;max-height:calc(100vh - 120px);overflow:auto;background:rgba(24,16,12,.96);border:1px solid #c9a24a;border-radius:10px;padding:8px;color:#f2e4c8;font:13px sans-serif';
  document.body.appendChild(lookWin);
  function renderLook() {
    var n = -1, rows = FXL.map(function (l) {
      var own = !!S.fxl.own[l.id]; if (own) n++;
      var on = S.fxl.cur === l.id, tr = lookPrev === l.id;
      var lab = on ? '<i style="color:#8fe28f;font-style:normal">✓ надето</i>' : tr ? '<i style="color:#ffd36a;font-style:normal">👁 примерка</i>' : own ? 'открыт' : '🔒 ' + l.need;
      var bt = on ? '' : own ? '<button class="btn sm go" data-lk="' + l.id + '">Надеть</button>' : tr ? '<button class="btn sm" data-lkp="' + l.id + '">Отмена</button>' : '<button class="btn sm" data-lkp="' + l.id + '">Примерить</button>';
      return '<div style="display:flex;gap:6px;align-items:center;padding:4px 4px;border-top:1px solid #3a2e22;border-radius:6px;' + (on ? 'background:rgba(120,200,120,.12);' : tr ? 'background:rgba(255,211,106,.1);' : '') + (own ? '' : 'opacity:.85') + '"><span style="font-size:22px;width:28px;text-align:center">' + l.ic + '</span><span style="flex:1"><b>' + l.n + '</b><br><span style="font-size:11px;opacity:.75">' + lab + '</span></span>' + bt + '</div>';
    }).join('');
    var p = S.fxl.prog;
    lookWin.innerHTML = '<div style="display:flex;gap:6px;align-items:center"><b style="flex:1">Облики · открыто ' + n + '/' + (FXL.length - 1) + '</b><button class="btn sm" data-lkx="1">✖</button></div><div style="opacity:.65;font-size:11px;margin:2px 0 4px">Это красота, силы не добавляет. Прогресс: драконов ' + (p.dragon || 0) + ', рыцарей ' + (p.knight || 0) + ', арена ' + (p.arena || 0) + ' волн. Чтобы снять облик, надень «Обычный». «Примерить» временно показывает закрытый облик, пока окно открыто.</div>' + rows;
  }
  lookBtn.addEventListener('click', function () { sfxInit(); lookWin.hidden = !lookWin.hidden; if (lookWin.hidden) lookPrev = null; else { lookCheck(); renderLook(); } });
  lookWin.addEventListener('click', function (e) {
    var t = e.target.closest('[data-lk],[data-lkp],[data-lkx]'); if (!t) return; sfxInit();
    if (t.hasAttribute('data-lkx')) { lookWin.hidden = true; lookPrev = null; return; }
    if (t.hasAttribute('data-lk')) { var id = t.getAttribute('data-lk'); if (id === 'none' || S.fxl.own[id]) { S.fxl.cur = id; lookPrev = null; saveDirty = true; } }
    else { var pid = t.getAttribute('data-lkp'); lookPrev = lookPrev === pid ? null : pid; }
    renderLook();
  });

  /* кнопка у радара: копирует данные игры (то же, что «Данные для анализа») */
  (function () {
    var cb = $('m-copy'); if (!cb) return;
    function done(ok) { var o = cb.innerHTML; cb.innerHTML = ok ? '&#10003;' : '!'; cb.style.borderColor = ok ? '#8fe28f' : '#e07a6a'; setTimeout(function () { cb.innerHTML = '&#10064;'; cb.style.borderColor = ''; }, 1500); if (!ok) { try { $('dataTxt').value = JSON.stringify(teleCollect()); $('dataBox').hidden = false; } catch (e) {} } }
    function fb(t) { var ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;left:-999px'; document.body.appendChild(ta); ta.select(); var ok = false; try { ok = document.execCommand('copy'); } catch (e) {} ta.remove(); return ok; }
    cb.addEventListener('click', function (e) {
      e.stopPropagation(); sfxInit(); var t; try { t = JSON.stringify(teleCollect()); } catch (er) { done(false); return; }
      try { navigator.clipboard.writeText(t).then(function () { done(true); }, function () { done(fb(t)); }); } catch (e2) { done(fb(t)); }
    });
  })();

// ===== performance =====
// Консоль, диагностика, графика и настройки производительности.
  /* ================= КОНСОЛЬ в меню: команды для тестов ================= */
  (function () {
    var god = false, box = document.createElement('div'); box.className = 'crow'; box.style.cssText = 'margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;align-items:center';
    box.innerHTML = '<span style="font-size:13px;width:100%">Консоль (для тестов), команда:</span><input id="conIn" type="text" placeholder="HELP" autocomplete="off" autocapitalize="characters" style="flex:1;min-width:140px;padding:6px;border-radius:6px;border:1px solid #6a5030;background:#1a120d;color:#f2e4c8"><button class="btn sm go" type="button" id="conGo">Выполнить</button><div id="conOut" style="width:100%;font-size:12px;opacity:.85;white-space:pre-wrap"></div>';
    var md = $('mData'); if (md && md.parentNode) md.parentNode.parentNode.insertBefore(box, md.parentNode.nextSibling);
    var out = box.querySelector('#conOut'), inp = box.querySelector('#conIn');
    var HELP = 'AO — все облики\nAA — все 10 артефактов + перо\nAR — убрать все артефакты\nGOLD [n] — золото (по умолч. 1 млрд)\nLVL n — уровень героя\nDEPTH n — перейти на глубину n\nARENA [волн] [сложн] — сразу на арену\nGOD — бессмертие вкл/выкл\nKILL — убить всех врагов\nHP — полное здоровье и мана\nPETS — +питомцев\nRESETLOOK — закрыть облики обратно';
    function run(c) {
      var p = c.trim().split(/\s+/), m0 = /^([A-Za-zА-Яа-я]+)(\d+)$/.exec(p[0] || ''); if (m0) p = [m0[1], m0[2]].concat(p.slice(1));
      var cmd = (p[0] || '').toUpperCase(), n = parseFloat(p[1]); if (cmd === 'D') cmd = 'DEPTH';
      switch (cmd) {
        case '': case 'HELP': case '?': return HELP;
        case 'AO': FXL.forEach(function (l) { S.fxl.own[l.id] = 1; }); saveDirty = true; if (!lookWin.hidden) renderLook(); return 'Открыто обликов: ' + (FXL.length - 1) + '. Кнопка «Облик».';
        case 'AA': ART_LIST.forEach(function (a) { S.art.own[a[0]] = 1; }); S.art.all = true; S.art.feather = 1; saveDirty = true; try { if (!artPop.hidden) renderArt(); } catch (e) {} return 'Все артефакты получены, надеть можно все 10.';
        case 'AR': S.art.eq = []; S.art.own = {}; S.art.all = false; derive(); saveDirty = true; try { if (!artPop.hidden) renderArt(); } catch (e) {} return 'Артефакты убраны.';
        case 'GOLD': S.gold += isNaN(n) ? 1e9 : n; saveDirty = true; return 'Золото: ' + Math.round(S.gold);
        case 'LVL': if (isNaN(n) || n < 1) return 'LVL n'; S.level = Math.round(n); S.xp = 0; derive(); S.hp = S.maxHp; S.mp = S.maxMp; saveDirty = true; return 'Уровень ' + S.level;
        case 'DEPTH': if (isNaN(n) || n < 1) return 'DEPTH n'; menuEl.hidden = true; S.paused = false; startLevel(Math.round(n), false); return 'Переход на глубину ' + Math.round(n);
        case 'ARENA': if (!LV) return 'нет уровня'; ARENA_DIF = isNaN(parseFloat(p[2])) ? ARENA_DIF : Math.max(1, Math.min(100, Math.round(parseFloat(p[2])))); menuEl.hidden = true; S.paused = false; arenaEnter(isNaN(n) ? 30 : Math.round(n)); return 'Арена: ' + (isNaN(n) ? 30 : Math.round(n)) + ' волн, сложность ' + ARENA_DIF;
        case 'GOD': god = !god; return 'Бессмертие: ' + (god ? 'вкл' : 'выкл');
        case 'KILL': goblins.slice().forEach(function (g) { if (!g.dead && !g.isHut) hitGoblin(g, 1e15, false, true); }); return 'Враги убиты.';
        case 'HP': S.hp = S.maxHp; S.mp = S.maxMp; return 'Здоровье и мана полные.';
        case 'PETS': try { for (var i = 0; i < 5; i++) petAdd(Math.floor(Math.random() * PET_SP.length), 0); } catch (e) { return 'ошибка: ' + e.message; } return '+5 питомцев';
        case 'RESETLOOK': S.fxl.own = { none: 1, fire: 1 }; S.fxl.cur = 'none'; saveDirty = true; if (!lookWin.hidden) renderLook(); return 'Облики сброшены.';
      }
      return 'Неизвестная команда. HELP — список.';
    }
    function go() { var v = inp.value; try { out.textContent = '> ' + v + '\n' + run(v); } catch (e) { out.textContent = 'Ошибка: ' + e.message; } inp.value = ''; }
    box.querySelector('#conGo').addEventListener('click', go);
    inp.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') go(); });
    inp.addEventListener('keyup', function (e) { e.stopPropagation(); });
    setInterval(function () { if (god && !S.dead) { S.hp = S.maxHp; } }, 150);
  })();

  /* релиз: отладка и консоль скрыты; чтобы открыть, 7 раз нажми на заголовок «Меню» */
  (function () {
    var rows = [$('mDbg') && $('mDbg').parentNode, document.querySelector('#conIn') && document.querySelector('#conIn').parentNode];
    function apply() { var hide = RELEASE && !DEVON; rows.forEach(function (r) { if (r) r.style.display = hide ? 'none' : ''; }); }
    apply();
    var h2 = document.querySelector('#menu h2'), n = 0, tt = 0;
    if (h2) h2.addEventListener('click', function () { var t = Date.now(); if (t - tt > 1500) n = 0; tt = t; if (++n >= 7) { n = 0; DEVON = !DEVON; try { localStorage.setItem('sunset-dev', DEVON ? '1' : '0'); } catch (e) {} apply(); toast(DEVON ? 'Режим разработчика включён' : 'Режим разработчика выключен'); } });
  })();
  /* ================= ЗВУК: разблокировка при первом касании и кнопка «Включить звук» ================= */
  (function () {
    var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'btn go'; btn.id = 'b-sound'; btn.hidden = true; btn.textContent = '🔊 Включить звук';
    btn.style.cssText = 'position:fixed;left:50%;bottom:120px;transform:translateX(-50%);z-index:75;padding:10px 16px;font-size:15px';
    document.body.appendChild(btn);
    function running() { try { return typeof actx !== 'undefined' && actx && actx.state === 'running'; } catch (e) { return false; } }
    function unlock() { try { sfxInit(); if (window.__musicStart) window.__musicStart(); } catch (e) {} setTimeout(check, 400); }
    function check() { btn.hidden = running() || !started; }
    var started = false;
    ['pointerdown', 'touchend', 'keydown', 'click'].forEach(function (ev) { document.addEventListener(ev, function () { if (!running()) unlock(); }, true); });
    btn.addEventListener('click', function (e) { e.stopPropagation(); unlock(); });
    setInterval(function () { var w = $('welcome'), c = $('create') || $('creation'); if (!started && w && w.hidden) started = true; if (started) check(); }, 1500);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) setTimeout(check, 500); });
  })();
  /* ================= ДИАГНОСТИКА: где тормозит, и лёгкий режим ================= */
  var perf = { t0: 0, last: 0, u: 0, r: 0, fr: 0, n: 0, acc: 0, spikes: [], longs: [], loaf: [], gpuMax: 0, worst: 0, sumFps: 0, cntFps: 0 };
  function perfCounts() {
    var gb = 0, i; for (i = 0; i < goblins.length; i++) if (!goblins[i].dead) gb++;
    var inf = renderer.info;
    return { draw: inf.render.calls, tri: inf.render.triangles, geo: inf.memory.geometries, tex: inf.memory.textures, mob: gb, fx: fxList.length, spark: skSparks.length, zone: skZones.length, flt: floaters.length, drop: drops.length, shot: eShots.length + eAoe.length, dom: document.getElementsByTagName('*').length };
  }
  perf.hid = 0; perf.hidN = 0;
  ['visibilitychange', 'blur', 'focus', 'pagehide', 'pageshow'].forEach(function (ev) { (ev === 'visibilitychange' || ev === 'pagehide' || ev === 'pageshow' ? document : window).addEventListener(ev, function () { perf.hid = performance.now(); }); });
  /* сердцебиение из отдельного потока: если оно не прерывалось, стоял только основной поток; если прервалось тоже — замерла вся страница/процесс */
  perf.wk = { last: 0, gaps: [] };
  try {
    var wsrc = 'var t=0;setInterval(function(){postMessage(Date.now())},100)';
    var wk = new Worker(URL.createObjectURL(new Blob([wsrc], { type: 'application/javascript' })));
    wk.onmessage = function (e) { var ts = e.data, w = perf.wk; if (w.last) { var g = ts - w.last; if (g > 250) { w.gaps.push([ts, g]); if (w.gaps.length > 20) w.gaps.shift(); } } w.last = ts; };
  } catch (e) {}
  function wkGap(from) { var m = 0; perf.wk.gaps.forEach(function (x) { if (x[0] >= from && x[1] > m) m = x[1]; }); return m; }
  function perfErr(w, e) { var m = w + ': ' + (e && e.message || e); perf.errN = (perf.errN || 0) + 1; if (!perf.errs) perf.errs = {}; perf.errs[m] = (perf.errs[m] || 0) + 1; if (S.tele) S.tele.errs = perf.errs; }
  function perfBegin() { perf.t0 = performance.now(); }
  function perfMid() { perf.u = performance.now() - perf.t0; }
  var gpuBuf = new Uint8Array(4), gpuT = 0, gpuF = 0;
  function perfGpu() { gpuF++; if (gpuF % 30) return; try { var gl = renderer.getContext(), t = performance.now(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, gpuBuf); gpuT = performance.now() - t; if (gpuT > perf.gpuMax) perf.gpuMax = Math.round(gpuT); } catch (e) {} }
  function perfEnd() {
    var now = performance.now(), r = now - perf.t0 - perf.u, gap = perf.last ? now - perf.last : 0; perf.last = now; perf.r = r;
    if (gap > 0) { perf.acc += gap; perf.n++; if (perf.n >= 20) { perf.fr = 1000 / (perf.acc / perf.n); perf.sumFps += perf.fr; perf.cntFps++; perf.acc = 0; perf.n = 0; } }
    if (gap > 110 && perf.hid > perf.last - gap) { perf.hidN++; perf.last = now; return; }
    if (gap > 110 && gap < 5000 && !document.hidden) {
      var ph = perf.u > gap * 0.5 ? 'логика игры' : r > gap * 0.4 ? 'отправка кадра (CPU)' : 'вне кадра: страница, звук, браузер';
      var c = perfCounts(); c.ms = Math.round(gap); c.logic = Math.round(perf.u); c.render = Math.round(r); c.why = ph; c.gpu = Math.round(gpuT); c.t = Math.round(S.tele.play); c.depth = LV.depth; var tc = {}; goblins.forEach(function (q) { if (!q.dead) { var k = (q.boss ? 'босс:' : '') + q.type; tc[k] = (tc[k] || 0) + 1; } }); c.types = Object.keys(tc).map(function (k) { return k + '×' + tc[k]; }).join(' ');
      c.vis = document.visibilityState; c.wk = wkGap(Date.now() - gap - 1500); try { c.heap = Math.round(performance.memory.usedJSHeapSize / 1048576); } catch (e3) {} c.sk = window.__lastSk || '';
      c.dbg = dbgStr(); perf.spikes.push(c); if (perf.spikes.length > 12) perf.spikes.shift(); if (gap > perf.worst) perf.worst = Math.round(gap);
    }
  }
  function perfSummary() { return { tabPauses: perf.hidN, gpuMaxMs: perf.gpuMax, geom: renderer.info.memory.geometries, avgFps: perf.cntFps ? Math.round(perf.sumFps / perf.cntFps) : 0, worstMs: perf.worst, lite: LITE, longTasks: perf.longs, loaf: perf.loaf, nofx: NOFX, spikes: perf.spikes }; }
  function lightsLite() { scene.traverse(function (o) { if (o.isPointLight && o !== playerLight) o.visible = !LITE; }); }
  function setLite(on, boot) {
    LITE = !!on; document.body.classList.toggle('lite', LITE); try { localStorage.setItem('sunset-lite', LITE ? '1' : '0'); } catch (e) {}
    renderer.shadowMap.enabled = !LITE;
    scene.traverse(function (o) { if (o.material) { var ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(function (m) { m.needsUpdate = true; }); } });
    sun.castShadow = !LITE;
    if (!boot || !gfxHad) { GFX.shadow = !LITE; GFX.lights = !LITE; GFX.near = LITE; gfxSave(); } gfxApply(); return;
    pr = LITE ? (isMobile ? Math.min(dpr, 1.25) : 1) : (isMobile ? Math.min(dpr, 2) : Math.min(Math.max(dpr, 1.25), 2)); renderer.setPixelRatio(pr); resize();
  }
  (function () {
    var box = document.createElement('div'); box.id = 'perfBox'; box.hidden = true;
    box.style.cssText = 'position:fixed;left:8px;top:48px;z-index:60;width:340px;max-width:calc(100vw - 16px);max-height:calc(100vh - 70px);overflow:auto;background:rgba(10,8,6,.9);border:1px solid #8a6a3a;border-radius:10px;padding:8px;color:#e8dcc0;font:12px/1.35 monospace';
    box.innerHTML = '<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap"><b style="flex:1;font:bold 13px sans-serif">Диагностика</b><button class="btn sm" data-pf="lite" id="pfLite"></button><button class="btn sm" data-pf="nofx" id="pfFx"></button><button class="btn sm" data-pf="x">✖</button></div><div id="pfSt"></div>';
    document.body.appendChild(box); var st = box.querySelector('#pfSt'), lb = box.querySelector('#pfLite'), fb = box.querySelector('#pfFx');
    function render() {
      var c = perfCounts(), h = '';
      h += '<div>FPS <b>' + Math.round(perf.fr) + '</b> · логика <b>' + perf.u.toFixed(1) + '</b> мс · кадр CPU <b>' + perf.r.toFixed(1) + '</b> мс</div>';
      h += '<div>вызовы ' + c.draw + ' · треуг. ' + c.tri + ' · геом. ' + c.geo + ' · тексту. ' + c.tex + '</div>';
      h += '<div>враги ' + c.mob + ' · кольца ' + c.fx + ' · искры ' + c.spark + ' · зоны ' + c.zone + ' · числа ' + c.flt + ' · снаряды ' + c.shot + ' · вещи ' + c.drop + ' · DOM ' + c.dom + '</div>';
      h += '<div style="margin-top:4px">Худший кадр: <b>' + perf.worst + '</b> мс. Лаги (>110 мс):</div>';
      h += perf.spikes.length ? perf.spikes.slice().reverse().map(function (s) { return '<div style="border-top:1px solid #3a2a1a;padding:2px 0">' + s.ms + ' мс (' + s.why + ') · уровень ' + s.depth + '<br>враги ' + s.mob + ', искры ' + s.spark + ', кольца ' + s.fx + ', зоны ' + s.zone + ', типы: ' + (s.types || '?') + ', DOM ' + s.dom + ', пульс-пауза ' + (s.wk || 0) + ' мс, память ' + (s.heap || '?') + ' МБ</div>'; }).join('') : '<div style="opacity:.6">пока нет</div>';
      h += '<div>Паузы из-за смены окна/вкладки (не считаются): ' + perf.hidN + '</div>';
      h += '<div style="margin-top:4px">Долгие задачи страницы: ' + (perf.longs.length ? perf.longs.slice().reverse().map(function (x) { return x.ms + 'мс'; }).join(', ') : 'нет') + '</div>';
      h += '<div style="opacity:.6;margin-top:4px">Эти же данные попадают в «Сохранить данные».</div>';
      st.innerHTML = h; lb.textContent = 'Лёгкий режим: ' + (LITE ? 'вкл' : 'выкл'); lb.className = 'btn sm' + (LITE ? ' go' : ''); fb.textContent = 'Без эффектов (тест): ' + (NOFX ? 'да' : 'нет'); fb.className = 'btn sm' + (NOFX ? ' go' : '');
    }
    box.addEventListener('click', function (e) { var t = e.target.closest('[data-pf]'); if (!t) return; var k = t.getAttribute('data-pf'); if (k === 'x') { box.hidden = true; return; } if (k === 'lite') setLite(!LITE); if (k === 'nofx') NOFX = !NOFX; render(); });
    setInterval(function () { if (!box.hidden) render(); }, 700);
    var bt = document.createElement('div'); bt.className = 'crow'; bt.style.marginTop = '8px';
    bt.innerHTML = '<button class="btn sm" type="button" id="mPerf">Диагностика / Лёгкий режим</button>';
    try { var cs0 = parseFloat(localStorage.getItem('sunset-camsens')); if (cs0 > 0.1 && cs0 < 5) camSens = cs0; } catch (e) {}
    var cr = document.createElement('div'); cr.className = 'crow'; cr.style.cssText = 'margin-top:8px;display:flex;align-items:center;gap:8px;flex-wrap:wrap';
    cr.innerHTML = '<span style="font-size:13px">Чувствительность камеры</span><input type="range" id="camSens" min="0.2" max="3" step="0.05" style="flex:1;min-width:120px"><b id="camSensV" style="min-width:38px"></b>';
    var csI = cr.querySelector('#camSens'), csV = cr.querySelector('#camSensV'); csI.value = camSens; csV.textContent = '×' + camSens.toFixed(2);
    csI.addEventListener('input', function () { camSens = parseFloat(csI.value) || 1; csV.textContent = '×' + camSens.toFixed(2); try { localStorage.setItem('sunset-camsens', String(camSens)); } catch (e) {} });
    var md = $('mData'); if (md && md.parentNode) { md.parentNode.parentNode.insertBefore(bt, md.parentNode.nextSibling); bt.parentNode.insertBefore(cr, bt); }
    $('mPerf').addEventListener('click', function () { menuEl.hidden = true; S.paused = prePause; render(); box.hidden = false; });
    try { var lsv = localStorage.getItem('sunset-lite'); if (lsv === '1' || (lsv === null && isMobile)) setTimeout(function () { setLite(true, true); }, 500); } catch (e) {}
    try { new PerformanceObserver(function (l) { l.getEntries().forEach(function (en) { var sc = en.scripts && en.scripts[0]; perf.loaf.push({ t: Math.round(S.tele.play), dur: Math.round(en.duration), block: Math.round(en.blockingDuration || 0), render: Math.round(en.startTime + en.duration - (en.renderStart || en.startTime)), styleLayout: Math.round(en.startTime + en.duration - (en.styleAndLayoutStart || en.startTime + en.duration)), script: sc ? Math.round(sc.duration) + ' ' + (sc.invokerType || '') + ' ' + (sc.sourceFunctionName || '') : '' }); if (perf.loaf.length > 14) perf.loaf.shift(); }); }).observe({ type: 'long-animation-frame', buffered: true }); } catch (e) {}
    try { if (window.PerformanceObserver) new PerformanceObserver(function (l) { l.getEntries().forEach(function (en) { perf.longs.push({ ms: Math.round(en.duration), t: Math.round(S.tele.play) }); if (perf.longs.length > 10) perf.longs.shift(); }); }).observe({ entryTypes: ['longtask'] }); } catch (e) {}
  })();

  /* держим шейдеры эффектов «живыми»: иначе при угасании последней искры/кольца браузер выбрасывает шейдер
     и на следующей вспышке компилирует его заново — это и давало паузы по 0.2–4 с в начале боя */
  var kaG = new THREE.Group(); kaG.position.set(0, -800, 0);
  (function () {
    var m1 = new THREE.Mesh(fxGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    var m2 = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    var m3 = new THREE.Mesh(discG, new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    var m4 = new THREE.Mesh(sphG, new THREE.MeshBasicMaterial({ color: 0xff8040, fog: false }));
    [m1, m2, m3, m4].forEach(function (m) { kaG.add(m); }); scene.add(kaG);
  })();
  /* ================= ОТЛАДКА: включать и выключать способности мобов и навыки героя ================= */
  var DBG = { master: true, mob: {}, noElite: false, lvl: 0, skOff: {}, skLv: {}, skAllOff: false, skT: {} };
  var DBG_MOBS = [
    ['archer', 'Лучник', 'стреляет с расстояния'], ['bomber', 'Подрывник', 'взрывается рядом'], ['healer', 'Шаман', 'лечит других врагов'],
    ['summoner', 'Призыватель', 'вызывает гоблинов'], ['tank', 'Страж', 'ударная волна'], ['charger', 'Таран', 'рывок'],
    ['wisp', 'Блуждающий огонь', 'стреляет'], ['slime', 'Слизень', 'делится при смерти'], ['wolf', 'Дикий волк', 'только быстрый (способностей нет)'],
    ['boss', 'Боссы', 'фазы, зоны, снаряды, призыв']
  ];
  function dbgKey(g) { return g.ext === 'boss' ? 'boss' : (g.type || 'grunt'); }
  function dbgMobOff(g) { if (!DBG.master) return true; return DBG.mob[dbgKey(g)] === 'noskill'; }
  function dbgLvl(l) { return DBG.lvl > 0 ? DBG.lvl : l; }
  (function () { var _pt = pickType; pickType = function (c) { var t = _pt(c); return DBG.mob[t] === 'nospawn' ? 'grunt' : t; }; })();
  function dbgSkTime(id, ms) { var r = DBG.skT[id] || (DBG.skT[id] = { n: 0, sum: 0, max: 0 }); r.n++; r.sum += ms; if (ms > r.max) r.max = ms; }
  function dbgStr() {
    var a = [], k;
    if (!DBG.master) a.push('способности мобов выкл');
    for (k in DBG.mob) if (DBG.mob[k] !== 'on') a.push(k + ':' + DBG.mob[k]);
    if (DBG.noElite) a.push('без элиты'); if (DBG.lvl) a.push('ур.мобов=' + DBG.lvl); if (DBG.skAllOff) a.push('все навыки выкл');
    for (k in DBG.skOff) if (DBG.skOff[k]) a.push('навык' + k + ' выкл'); for (k in DBG.skLv) if (DBG.skLv[k]) a.push('навык' + k + ' ур' + DBG.skLv[k]);
    return a.join(', ');
  }
  (function () {
    var box = document.createElement('div'); box.id = 'dbgBox'; box.hidden = true;
    box.style.cssText = 'position:fixed;left:8px;top:48px;z-index:61;width:400px;max-width:calc(100vw - 16px);max-height:calc(100vh - 70px);overflow:auto;background:rgba(10,8,6,.94);border:1px solid #8a6a3a;border-radius:10px;padding:10px;color:#e8dcc4;font:12px/1.45 sans-serif';
    document.body.appendChild(box);
    var CSS = 'padding:3px 8px;border:1px solid #6a5030;border-radius:6px;background:#2a2018;color:#e8dcc4;cursor:pointer;font:12px sans-serif;';
    function btn(act, v, label, on) { return '<button type="button" data-d="' + act + '" data-v="' + v + '" style="' + CSS + (on ? 'background:#6b4a24;border-color:#ffd36b;' : '') + '">' + label + '</button> '; }
    function render() {
      var h = '<div style="display:flex;align-items:center;gap:8px"><b style="flex:1;font:bold 14px sans-serif">Отладка</b>' + btn('close', 0, 'Закрыть') + '</div>';
      h += '<div style="opacity:.75;margin:4px 0 8px">Ищем, что именно вызывает подвисания. Выключай по одному и играй пару минут. Настройки сбрасываются при перезагрузке страницы, сохранение не трогают. Включённые пункты записываются в «Лаги» при сохранении данных.</div>';
      h += '<div style="font:bold 13px sans-serif;margin:6px 0 4px">Мобы</div>';
      h += '<div>Способности всех мобов: ' + btn('master', 1, 'Вкл', DBG.master) + btn('master', 0, 'Выкл', !DBG.master) + '</div>';
      h += '<div style="margin:4px 0">Элитные (★): ' + btn('elite', 0, 'Есть', !DBG.noElite) + btn('elite', 1, 'Не создавать', DBG.noElite) + '</div>';
      h += '<div style="margin:4px 0">Уровень мобов: <b>' + (DBG.lvl ? DBG.lvl : 'авто') + '</b> ' + btn('lvl', -5, '−5') + btn('lvl', -1, '−1') + btn('lvl', 1, '+1') + btn('lvl', 5, '+5') + btn('lvl', 0, 'Авто', !DBG.lvl) + '<div style="opacity:.7">Действует на новых мобов (после перехода на другую глубину).</div></div>';
      h += '<table style="width:100%;border-collapse:collapse;margin-top:4px">';
      DBG_MOBS.forEach(function (m) {
        var st = DBG.mob[m[0]] || 'on', nosp = m[0] === 'boss';
        h += '<tr style="border-top:1px solid #3a2a1a"><td style="padding:3px 2px"><b>' + m[1] + '</b><br><span style="opacity:.65">' + m[2] + '</span></td><td style="text-align:right">' + btn('mob', m[0] + ':on', 'Обычный', st === 'on') + btn('mob', m[0] + ':noskill', 'Без способ.', st === 'noskill') + (nosp ? '' : btn('mob', m[0] + ':nospawn', 'Не спавнить', st === 'nospawn')) + '</td></tr>';
      });
      h += '</table>';
      h += '<div style="font:bold 13px sans-serif;margin:10px 0 4px">Навыки героя</div>';
      h += '<div>Все навыки: ' + btn('skall', 0, 'Работают', !DBG.skAllOff) + btn('skall', 1, 'Выключены', DBG.skAllOff) + '</div>';
      var ids = Object.keys(S.skills).map(Number).sort(function (a, b) { return a - b; });
      if (!ids.length) h += '<div style="opacity:.7;margin-top:4px">Нет изученных навыков.</div>';
      else {
        h += '<table style="width:100%;border-collapse:collapse;margin-top:4px"><tr style="opacity:.6"><td>Навык</td><td>Время (среднее / макс., мс)</td><td></td></tr>';
        ids.forEach(function (id) {
          var def; try { def = skDef(id); } catch (e) { return; } var t = DBG.skT[id], lv = S.skills[id], ov = DBG.skLv[id];
          h += '<tr style="border-top:1px solid #3a2a1a"><td style="padding:3px 2px;color:' + (def.rc || '#fff') + '"><b>' + def.name + '</b><br><span style="opacity:.65;color:#e8dcc4">ур. ' + lv + (ov ? ' → тест ' + ov : '') + ' · ' + (S.tele.skillUse[id] || 0) + ' исп.</span></td>';
          h += '<td>' + (t ? (t.sum / t.n).toFixed(2) + ' / ' + t.max.toFixed(1) : '—') + '</td>';
          h += '<td style="text-align:right;white-space:nowrap">' + btn('sk', id, DBG.skOff[id] ? 'Выкл' : 'Вкл', !DBG.skOff[id]) + btn('skl', id + ':-5', '−5') + btn('skl', id + ':-1', '−1') + btn('skl', id + ':1', '+1') + btn('skl', id + ':5', '+5') + btn('skl', id + ':0', '×') + '</td></tr>';
        });
        h += '</table><div style="opacity:.7;margin-top:4px">«Тест ур.» меняет уровень навыка только при его применении, твоё сохранение не меняется. × убирает тест.</div>';
      }
      h += '<div style="margin-top:8px">' + btn('reset', 0, 'Сбросить всё') + btn('clrT', 0, 'Обнулить замеры') + '</div>';
      if (box._h !== h) { box._h = h; var y0 = box.scrollTop; box.innerHTML = h; box.scrollTop = y0; }
    }
    box.addEventListener('click', function (e) {
      var b = e.target.closest('[data-d]'); if (!b) return; var a = b.getAttribute('data-d'), v = b.getAttribute('data-v'), p;
      if (a === 'close') { box.hidden = true; return; }
      if (a === 'master') DBG.master = v === '1';
      else if (a === 'elite') DBG.noElite = v === '1';
      else if (a === 'lvl') { var n = +v; DBG.lvl = n === 0 ? 0 : Math.max(1, Math.min(9999, (DBG.lvl || (LV ? LV.lvMin : 1)) + n)); }
      else if (a === 'mob') { p = v.split(':'); if (p[1] === 'on') delete DBG.mob[p[0]]; else DBG.mob[p[0]] = p[1]; }
      else if (a === 'skall') DBG.skAllOff = v === '1';
      else if (a === 'sk') DBG.skOff[+v] = !DBG.skOff[+v];
      else if (a === 'skl') { p = v.split(':'); var id = +p[0], d = +p[1]; if (d === 0) delete DBG.skLv[id]; else DBG.skLv[id] = Math.max(1, Math.min(60, (DBG.skLv[id] || S.skills[id] || 1) + d)); }
      else if (a === 'reset') { DBG.master = true; DBG.mob = {}; DBG.noElite = false; DBG.lvl = 0; DBG.skOff = {}; DBG.skLv = {}; DBG.skAllOff = false; }
      else if (a === 'clrT') DBG.skT = {};
      render();
    });
    var dbgDown = false; box.addEventListener('pointerdown', function () { dbgDown = true; }); document.addEventListener('pointerup', function () { setTimeout(function () { dbgDown = false; }, 60); });
    setInterval(function () { if (!box.hidden && !dbgDown) render(); }, 2000);
    $('mDbg').addEventListener('click', function () { menuEl.hidden = true; S.paused = prePause; render(); box.hidden = false; });
  })();
  /* ---------- настройки графики ---------- */
  var GFX = { shadow: true, lights: true, fx: true, nums: true, props: true, cover: true, tone: true, near: false, res: 0, br: 0.75, sat: 0.6, v: 2 };
  var GFX_LIST = [['shadow', 'Тени'], ['lights', 'Свет от костров, окон, алтарей'], ['tone', 'Кинематографичные цвета (тонмаппинг)'], ['props', 'Деревья, камни, постройки-декор'], ['cover', 'Трава и мелкий декор'], ['fx', 'Эффекты навыков (кольца, искры)'], ['nums', 'Числа урона'], ['near', 'Не рисовать врагов дальше 30 м']];
  var gfxHad = false, GFX_RES = [0, 0.5, 0.75, 1, 1.25, 1.5, 2];
  function gfxSave() { try { localStorage.setItem('sunset-gfx', JSON.stringify(GFX)); } catch (e) {} }
  function gfxLoad() {
    var raw = null; try { raw = localStorage.getItem('sunset-gfx'); } catch (e) {}
    if (raw) { gfxHad = true; try { var o = JSON.parse(raw); for (var k in o) if (k in GFX) GFX[k] = o[k]; if (o.v !== 2) { GFX.br = 0.75; GFX.sat = 0.6; GFX.v = 2; } return; } catch (e) {} }
    GFX.shadow = !LITE; GFX.lights = !LITE; GFX.near = !!LITE;
  }
  function gfxApply() {
    NOFX = !GFX.fx; NOFLT = !GFX.nums;
    try { renderer.domElement.style.filter = GFX.sat !== 1 ? 'saturate(' + GFX.sat + ')' : ''; if (typeof setTime === 'function' && typeof mix !== 'undefined') applyState(mix); } catch (e) {}
    var sh = GFX.shadow; if (renderer.shadowMap.enabled !== sh) { renderer.shadowMap.enabled = sh; scene.traverse(function (o) { if (o.material) { var ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(function (m) { m.needsUpdate = true; }); } }); }
    sun.castShadow = sh;
    var tm = GFX.tone ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    if (renderer.toneMapping !== tm) { renderer.toneMapping = tm; scene.traverse(function (o) { if (o.material) { var ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(function (m) { m.needsUpdate = true; }); } }); }
    scene.traverse(function (o) {
      if (o.isPointLight && o !== playerLight) o.visible = GFX.lights;
      if (o.isInstancedMesh && o.userData.gk) o.visible = o.userData.gk === 'cover' ? GFX.cover : GFX.props;
    });
    var npr = GFX.res > 0 ? GFX.res : (LITE ? (isMobile ? Math.min(dpr, 1.25) : 1) : (isMobile ? Math.min(dpr, 2) : Math.min(Math.max(dpr, 1.25), 2)));
    if (Math.abs(npr - pr) > 0.01) { pr = npr; renderer.setPixelRatio(pr); resize(); }
  }
  (function () {
    var box = document.createElement('div'); box.id = 'gfxBox'; box.hidden = true;
    box.style.cssText = 'position:fixed;left:8px;top:48px;z-index:61;width:340px;max-width:calc(100vw - 16px);max-height:calc(100vh - 70px);overflow:auto;background:rgba(14,10,8,.96);border:1px solid #8a6a3a;border-radius:10px;padding:10px;color:#f2e4c8;font:13px/1.35 sans-serif';
    document.body.appendChild(box);
    function render() {
      var h = '<div style="display:flex;gap:6px;align-items:center;margin-bottom:8px"><b style="flex:1;font-size:15px">Графика</b><button class="btn sm" data-gf="x">✖</button></div>';
      h += '<div style="opacity:.7;font-size:12px;margin-bottom:6px">Выключай по одному и смотри, станет ли плавнее. Настройки запоминаются.</div>';
      GFX_LIST.forEach(function (it) { h += '<button type="button" class="btn sm aprow' + (GFX[it[0]] ? ' go' : '') + '" data-gf="' + it[0] + '" style="display:block;width:100%;text-align:left;margin-bottom:4px"><span>' + (GFX[it[0]] ? '✔' : '✖') + '</span> ' + it[1] + '</button>'; });
      h += '<div style="margin:8px 0 4px">Яркость:</div><div style="display:flex;flex-wrap:wrap;gap:4px">'; [0.55, 0.65, 0.75, 0.9, 1.1].forEach(function (r) { h += '<button type="button" class="btn sm' + (GFX.br === r ? ' go' : '') + '" data-gbr="' + r + '">' + Math.round(r * 100) + '%</button>'; });
      h += '</div><div style="margin:8px 0 4px">Насыщенность красок:</div><div style="display:flex;flex-wrap:wrap;gap:4px">'; [0.4, 0.5, 0.6, 0.75, 1].forEach(function (r) { h += '<button type="button" class="btn sm' + (GFX.sat === r ? ' go' : '') + '" data-gsat="' + r + '">' + Math.round(r * 100) + '%</button>'; });
      h += '</div><div style="margin:8px 0 4px">Разрешение картинки (чем ниже — тем легче):</div><div style="display:flex;flex-wrap:wrap;gap:4px">';
      GFX_RES.forEach(function (r) { h += '<button type="button" class="btn sm' + (GFX.res === r ? ' go' : '') + '" data-gres="' + r + '">' + (r ? '×' + r : 'авто') + '</button>'; });
      h += '</div><div style="display:flex;gap:6px;margin-top:10px"><button type="button" class="btn sm" data-gf="allon">Всё включить</button><button type="button" class="btn sm" data-gf="alloff">Всё выключить</button></div>';
      box.innerHTML = h;
    }
    box.addEventListener('click', function (e) {
      var t = e.target.closest('[data-gf],[data-gres],[data-gbr],[data-gsat]'); if (!t) return;
      if (t.hasAttribute('data-gbr')) GFX.br = parseFloat(t.getAttribute('data-gbr'));
      else if (t.hasAttribute('data-gsat')) GFX.sat = parseFloat(t.getAttribute('data-gsat'));
      else if (t.hasAttribute('data-gres')) GFX.res = parseFloat(t.getAttribute('data-gres'));
      else { var k = t.getAttribute('data-gf'); if (k === 'x') { box.hidden = true; return; }
        if (k === 'allon' || k === 'alloff') GFX_LIST.forEach(function (it) { GFX[it[0]] = (k === 'allon') !== (it[0] === 'near'); });
        else GFX[k] = !GFX[k]; }
      gfxSave(); gfxApply(); render();
    });
    gfxLoad(); setTimeout(gfxApply, 700);
    var bt = document.createElement('div'); bt.className = 'crow'; bt.style.marginTop = '8px';
    bt.innerHTML = '<button class="btn sm" type="button" id="mGfx">Графика</button>';
    var mp = $('mPerf'); if (mp && mp.parentNode) mp.parentNode.parentNode.insertBefore(bt, mp.parentNode);
    $('mGfx').addEventListener('click', function () { menuEl.hidden = true; S.paused = prePause; render(); box.hidden = false; });
    window.__gfxApply = gfxApply;
  })();

  /* ---------- поддержка автора ---------- */
  (function () {
    var CARD = '2204320300311356', MAIL = 'alexvohmin@gmail.com';
    var box = document.createElement('div'); box.id = 'supBox'; box.hidden = true;
    box.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:62;width:min(420px,calc(100vw - 20px));max-height:calc(100vh - 30px);overflow:auto;background:radial-gradient(120% 80% at 50% 0%,#2b2018 0%,#17110d 70%);border:1px solid #8a6a3a;border-radius:14px;padding:16px;color:#f2e4c8;font:14px/1.45 sans-serif;box-shadow:0 0 0 3px #17110d,0 0 0 4px rgba(214,164,92,.35),0 24px 70px rgba(0,0,0,.85)';
    box.innerHTML = '<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px"><b style="flex:1;font-size:18px;color:#ffe08a">Поддержать автора</b><button class="btn sm" type="button" data-sp="x">✖</button></div>' +
      '<p style="margin:6px 0">Спасибо, что играете! Игра <b>бесплатная</b>, и так будет всегда.</p>' +
      '<p style="margin:6px 0">Если она вам понравилась и вы захотите поддержать меня рублём — это очень меня мотивирует. Поддержка от любой суммы, даже в 1 рубль: я буду знать, что вы меня цените. А ещё я <b>создам вашего персонажа в виде босса</b> в игре.</p>' +
      '<div style="margin:10px 0;padding:10px;border:1px solid rgba(214,164,92,.35);border-radius:10px;background:rgba(0,0,0,.3)"><div style="font-size:12px;color:#b9a88a">Озон Банк, номер карты</div><div style="display:flex;gap:8px;align-items:center;margin-top:4px"><b style="flex:1;font:700 17px monospace;letter-spacing:.06em;color:#ffe9b8">2204 3203 0031 1356</b><button class="btn sm go" type="button" data-sp="copy">Копировать</button></div>' +
      '<div style="font-size:12px;color:#b9a88a;margin-top:8px">Связь и имя для босса:</div><div style="display:flex;gap:8px;align-items:center;margin-top:4px"><b style="flex:1;color:#ffe9b8;overflow-wrap:anywhere">' + MAIL + '</b><button class="btn sm" type="button" data-sp="mail">Копировать</button></div></div>' +
      '<p style="margin:6px 0;font-size:12px;color:#b9a88a">Это добровольно. Игра не станет лучше или хуже для тех, кто не платит. Напишите на почту, как должен выглядеть ваш босс.</p>';
    document.body.appendChild(box);
    function copy(t, el) {
      var done = function () { var o = el.textContent; el.textContent = 'Скопировано ✔'; setTimeout(function () { el.textContent = o; }, 1500); };
      try { navigator.clipboard.writeText(t).then(done, function () { fb(t); done(); }); } catch (e) { fb(t); done(); }
    }
    function fb(t) { var a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); } catch (e) {} a.remove(); }
    box.addEventListener('click', function (e) { var t = e.target.closest('[data-sp]'); if (!t) return; var k = t.getAttribute('data-sp'); if (k === 'x') box.hidden = true; else if (k === 'copy') copy(CARD, t); else if (k === 'mail') copy(MAIL, t); });
    var bt = document.createElement('div'); bt.className = 'crow'; bt.style.marginTop = '8px';
    bt.innerHTML = '<button class="btn sm go" type="button" id="mSup">♥ Поддержать автора</button>';
    var mg = $('mGfx'); if (mg && mg.parentNode && mg.parentNode.parentNode) mg.parentNode.parentNode.insertBefore(bt, mg.parentNode);
    $('mSup').addEventListener('click', function () { menuEl.hidden = true; S.paused = prePause; box.hidden = false; });
  })();

// ===== pets =====
// Питомцы, их развитие и интерфейс.
  /* ================= ПИТОМЦЫ ================= */
  /* Один вид = одна роль = свой цвет по умолчанию (хил зелёный, боец красный, грузчик синий). Игрок может перекрасить сам. */
  var PET_PAL = [null, 0xe0403a, 0xff8a3a, 0xffcc33, 0x6ad06a, 0x3fa070, 0x3fb8c8, 0x5ab0f0, 0x8a7af0, 0xff7ab8, 0xeeeeee, 0x555555], PET_MAXL = 100;
  /* role: heal/atk/loot, col: цвет по умолчанию, ch: шанс приручения, pw: сила роли; mods: урон / лечение / сбор / скорость */
  var PET_SP = [
    { id: 'slime', n: 'Слизь', g: 'f', ic: '💧', bs: [1.0, 0.8, 1.0], hd: 0, lh: 0, legs: 0, ear: '', tail: '', ex: 'slime', sz: 0.9, hop: 1, role: 'loot', col: 0x5ab0f0, ch: 0.9, pw: 1, mods: [0.9, 1, 1.3, 1], d: 'Грузчик: сам подбирает вещи вокруг и открывает сундуки.' },
    { id: 'rabbit', n: 'Кролик', g: 'm', ic: '🐰', bs: [0.7, 0.6, 0.9], hd: 0.32, lh: 0.2, legs: 4, ear: 'long', earL: 0.5, tail: 'puff', ex: '', sz: 0.9, hop: 1, role: 'heal', col: 0x6ad06a, ch: 0.8, pw: 1.5, mods: [0.9, 1.1, 1, 1.1], d: 'Хилер: лечит героя, когда здоровья мало.' },
    { id: 'wolf', n: 'Волк', g: 'm', ic: '🐺', bs: [0.6, 0.6, 1.2], hd: 0.3, lh: 0.4, legs: 4, ear: 'point', tail: 'long', ex: '', snout: 1, sz: 1.1, role: 'atk', col: 0xc8553a, ch: 0.5, pw: 1.5, mods: [1.15, 1, 1, 1.1], d: 'Ранний боец: быстрый, кусает врагов рядом с тобой.' },
    { id: 'owl', n: 'Сова', g: 'f', ic: '🦉', bs: [0.7, 0.8, 0.65], hd: 0.36, lh: 0.2, legs: 2, ear: 'tuft', tail: '', ex: 'wings', beak: 1, sz: 0.9, role: 'loot', col: 0x8a7af0, ch: 0.55, pw: 1, mods: [0.95, 1, 1.25, 1.2], d: 'Летающий грузчик: подбирает лут дальше и быстрее слизи.' },
    { id: 'fox', n: 'Лиса', g: 'f', ic: '🦊', bs: [0.55, 0.55, 1.0], hd: 0.28, lh: 0.32, legs: 4, ear: 'point', tail: 'fox', ex: '', snout: 1, sz: 1.0, role: 'atk', col: 0xff8a3a, ch: 0.65, pw: 1.3, mods: [1, 1, 1, 1.15], d: 'Боец: хитрая и быстрая.' },
    { id: 'turtle', n: 'Черепаха', g: 'f', ic: '🐢', bs: [0.9, 0.35, 1.0], hd: 0.22, lh: 0.12, legs: 4, ear: '', tail: 'stub', ex: 'shell', sz: 0.9, role: 'heal', col: 0x3fa070, ch: 0.7, pw: 1.7, mods: [0.8, 1.25, 1, 0.6], d: 'Хилер: медленная, зато лечит сильнее всех.' },
    { id: 'dragon', n: 'Дракончик', g: 'm', ic: '🐉', bs: [0.6, 0.55, 1.1], hd: 0.3, lh: 0.32, legs: 4, ear: 'horn', tail: 'long', ex: 'wings', spikes: 1, sz: 1.15, role: 'atk', col: 0xe0403a, ch: 0.3, pw: 2.0, mods: [1.4, 0.8, 1, 1], d: 'Главный боец: самый сильный укус. На нём можно ездить и по воде.' }
  ];
  var PET_OLD_IDS = ['slime', 'rabbit', 'frog', 'hedgehog', 'fox', 'hare', 'wolf', 'owl', 'turtle', 'cat', 'goblin', 'ghost', 'bear', 'dragon', 'rat', 'bat', 'duck', 'boar', 'deer', 'penguin', 'shroom'];
  var PET_OLD_MAP = { slime: 'slime', rabbit: 'rabbit', frog: 'slime', hedgehog: 'turtle', fox: 'fox', hare: 'rabbit', wolf: 'wolf', owl: 'owl', turtle: 'turtle', cat: 'fox', goblin: 'slime', ghost: 'owl', bear: 'wolf', dragon: 'dragon', rat: 'slime', bat: 'owl', duck: 'rabbit', boar: 'wolf', deer: 'rabbit', penguin: 'turtle', shroom: 'turtle' };
  function petSpIdx(id) { for (var i = 0; i < PET_SP.length; i++) if (PET_SP[i].id === id) return i; return 0; }
  function petHex(si, ci) { return ci > 0 && PET_PAL[ci] ? PET_PAL[ci] : PET_SP[si].col; }
  function petName(si, ci) { return PET_SP[si].n; }
  function petSpFor(depth) {
    if (depth <= 3) return Math.max(0, depth - 1);
    if (depth % 7 !== 0) return -1;
    return (Math.floor(depth / 7) + 2) % PET_SP.length;
  }
  var PET_STAGES = [{ level:20, depth:5 }, { level:40, depth:15 }, { level:60, depth:30 }];
  function petStage(p) {
    var max = PET_SP[p.s].id === 'dragon' ? 3 : 2;
    var depth = Math.max(S.cnt.maxD || 1, (LV && LV.depth) || 1);
    var stage = 0;
    while (stage < max && (p.l >= PET_MAXL ||
           (p.l >= PET_STAGES[stage].level && depth >= PET_STAGES[stage].depth))) stage++;
    return stage;
  }
  function petStageName(p) {
    return (PET_SP[p.s].id === 'dragon' ? ['Детёныш','Взрослый','Ездовой','Крылатый'] :
      ['Детёныш','Взрослый','Ездовой'])[petStage(p)];
  }
  function petRandCol() { return 0; }
  function petGrow(l) { return 0.7 + 0.9 * Math.min(1, (Math.max(1, l) - 1) / (PET_MAXL - 1)); }
  function petNeed(l) { return Math.round((30 + 20 * l + 1.2 * l * l) * 0.8); }
  function petFrac(p, kind) { var sp = PET_SP[p.s], m = sp.mods[kind === 'heal' ? 1 : 0]; return Math.min(0.6, (0.10 + 0.002 * (p.l - 1)) * sp.pw * m * (1 + petStage(p) * 0.12)); }
  function petLootR(p) { return (14 + p.l * 0.15 + petStage(p) * 2) * PET_SP[p.s].mods[2]; }

  /* ---------- модель ---------- */
  var gpSph = new THREE.IcosahedronGeometry(0.5, 1), gpCone = new THREE.ConeGeometry(0.5, 1, 5), gpBox = new THREE.BoxGeometry(1, 1, 1);
  function ppm(g, mat, x, y, z, sx, sy, sz) { var m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz === undefined ? sx : sz); m.castShadow = true; return m; }
  function petBuild(si, ci) {
    var sp = PET_SP[si], col = { c: petHex(si, ci), glow: 0 }, root = new THREE.Group(), g = new THREE.Group(), u = root.userData = { legs: [], wings: [], mats: [], sp: sp, g: g };
    root.add(g);
    var cc = new THREE.Color(col.c);
    var main = new THREE.MeshStandardMaterial({ color: col.c, roughness: 0.8, flatShading: true, emissive: col.glow ? col.c : 0x000000, emissiveIntensity: col.glow ? 0.4 : 0 });
    var acc = new THREE.MeshStandardMaterial({ color: cc.clone().lerp(new THREE.Color(0xffffff), 0.55), roughness: 0.9, flatShading: true });
    var dk = new THREE.MeshStandardMaterial({ color: 0x1a1410, roughness: 0.6, flatShading: true });
    var dm = new THREE.MeshStandardMaterial({ color: cc.clone().multiplyScalar(0.55), roughness: 0.9, flatShading: true });
    u.mats.push(main, acc, dk, dm);
    if (sp.ex === 'slime' || sp.ex === 'ghost') { main.transparent = true; main.opacity = sp.ex === 'ghost' ? 0.78 : 0.86; }
    var b = sp.bs, lh = sp.lh, by = lh + b[1] * 0.5, hr = sp.hd, hz = b[2] * 0.5, hy = by + b[1] * 0.22, i, s, e;
    var body = ppm(gpSph, main, 0, by, 0, b[0], b[1], b[2]); g.add(body); u.body = body; u.by = by;
    var ey = by + b[1] * 0.12, ez = b[2] * 0.42, ex = b[0] * 0.22, er = 0.11;
    if (hr) {
      var head = ppm(gpSph, main, 0, hy + hr * 0.3, hz, hr * 2, hr * 1.8, hr * 2); g.add(head); u.head = head;
      ey = hy + hr * 0.45; ez = hz + hr * 0.78; ex = hr * 0.45; er = Math.max(0.07, hr * 0.28);
      if (sp.snout) { g.add(ppm(gpSph, acc, 0, hy + hr * 0.15, hz + hr * 1.0, hr * 0.9, hr * 0.7, hr * 1.0)); g.add(ppm(gpSph, dk, 0, hy + hr * 0.3, hz + hr * 1.5, 0.07)); }
      if (sp.beak) { var bk = ppm(gpCone, new THREE.MeshStandardMaterial({ color: 0xf0b030, flatShading: true }), 0, hy + hr * 0.2, hz + hr * 1.05, 0.1, 0.2, 0.1); bk.rotation.x = Math.PI / 2; g.add(bk); }
      for (s = -1; s <= 1; s += 2) {
        if (sp.ear === 'long') { e = ppm(gpCone, main, s * hr * 0.5, hy + hr * 1.15 + sp.earL * 0.5, hz - 0.03, 0.15, sp.earL, 0.1); e.rotation.z = -s * 0.12; g.add(e); }
        else if (sp.ear === 'round') g.add(ppm(gpSph, main, s * hr * 0.8, hy + hr * 1.15, hz - 0.05, 0.17, 0.17, 0.1));
        else if (sp.ear === 'point') { e = ppm(gpCone, main, s * hr * 0.65, hy + hr * 1.25, hz - 0.02, 0.17, 0.3, 0.12); e.rotation.z = -s * 0.15; g.add(e); }
        else if (sp.ear === 'tuft') { e = ppm(gpCone, dm, s * hr * 0.6, hy + hr * 1.3, hz - 0.02, 0.12, 0.24, 0.1); e.rotation.z = -s * 0.3; g.add(e); }
        else if (sp.ear === 'big') { e = ppm(gpCone, main, s * (hr + 0.14), hy + hr * 0.55, hz - 0.02, 0.17, 0.42, 0.08); e.rotation.z = -s * 1.35; g.add(e); }
        else if (sp.ear === 'horn') { e = ppm(gpCone, acc, s * hr * 0.5, hy + hr * 1.15, hz - 0.05, 0.09, 0.28, 0.09); e.rotation.z = -s * 0.2; g.add(e); }
      }
    }
    if (sp.ex === 'frog') {
      for (s = -1; s <= 1; s += 2) { g.add(ppm(gpSph, main, s * b[0] * 0.28, by + b[1] * 0.55, b[2] * 0.3, 0.2)); g.add(ppm(gpSph, dk, s * b[0] * 0.28, by + b[1] * 0.6, b[2] * 0.3 + 0.1, 0.1)); }
      g.add(ppm(gpSph, acc, 0, by - b[1] * 0.05, b[2] * 0.2, b[0] * 0.8, b[1] * 0.5, b[2] * 0.55));
    } else for (s = -1; s <= 1; s += 2) g.add(ppm(gpSph, dk, s * ex, ey, ez, er));
    if (sp.ex === 'slime') g.add(ppm(gpSph, acc, -b[0] * 0.18, by + b[1] * 0.38, -b[2] * 0.1, 0.22, 0.12, 0.22));
    if (sp.ex === 'ghost') { var gt = ppm(gpCone, main, 0, by - b[1] * 0.55, 0, b[0], 0.6, b[2]); gt.rotation.x = Math.PI; g.add(gt); u.tailG = gt; }
    if (sp.ex === 'shell') { g.add(ppm(gpSph, dm, 0, by + b[1] * 0.28, 0, b[0] * 1.0, b[1] * 2.2, b[2] * 1.0)); g.add(ppm(gpSph, acc, 0, by + b[1] * 0.9, 0, 0.2, 0.1, 0.2)); }
    if (sp.ex === 'spikes' || sp.spikes) for (i = 0; i < 5; i++) g.add(ppm(gpCone, sp.ex === 'spikes' ? dm : acc, 0, by + b[1] * (sp.ex === 'spikes' ? 0.42 : 0.46), (-0.3 + 0.15 * i) * b[2] * 1.4, sp.ex === 'spikes' ? 0.16 : 0.12, sp.ex === 'spikes' ? 0.32 : 0.24, sp.ex === 'spikes' ? 0.16 : 0.12));
    if (sp.ex === 'spikes') for (i = 0; i < 4; i++) for (s = -1; s <= 1; s += 2) g.add(ppm(gpCone, dm, s * b[0] * 0.32, by + b[1] * 0.25, (-0.25 + 0.17 * i) * b[2] * 1.4, 0.14, 0.28, 0.14)).rotation.z = -s * 0.8;
    if (sp.ex === 'wings') for (s = -1; s <= 1; s += 2) {
      var wp = new THREE.Group(); wp.position.set(s * b[0] * 0.45, by + b[1] * 0.15, -0.05);
      var wing = ppm(gpBox, sp.id === 'dragon' ? dm : acc, s * 0.34, 0.05, 0, 0.7, 0.05, sp.id === 'dragon' ? 0.55 : 0.42); wp.add(wing); g.add(wp); u.wings.push(wp); wp.userData.s = s;
    }
    if (sp.tail === 'stub') g.add(ppm(gpSph, acc, 0, by + b[1] * 0.05, -b[2] * 0.5, 0.18));
    else if (sp.tail === 'puff') g.add(ppm(gpSph, acc, 0, by + b[1] * 0.1, -b[2] * 0.52, 0.26));
    else if (sp.tail === 'long') { var tl = ppm(gpCone, main, 0, by + b[1] * 0.08, -b[2] * 0.5 - 0.22, 0.16, 0.62, 0.16); tl.rotation.x = -1.35; g.add(tl); u.tail = tl; }
    else if (sp.tail === 'fox') { var tf = ppm(gpSph, main, 0, by + b[1] * 0.1, -b[2] * 0.5 - 0.22, 0.3, 0.3, 0.7); g.add(tf); g.add(ppm(gpSph, acc, 0, by + b[1] * 0.1, -b[2] * 0.5 - 0.5, 0.26, 0.26, 0.3)); u.tail = tf; }
    var lw = 0.16 + b[0] * 0.05;
    function leg(x, z) { var p = new THREE.Group(); p.position.set(x, lh, z); p.add(ppm(gpBox, sp.id === 'frog' ? main : dm, 0, -lh * 0.5, 0, lw, lh + 0.02, lw)); g.add(p); u.legs.push(p); }
    if (sp.legs === 4) { leg(-b[0] * 0.3, b[2] * 0.28); leg(b[0] * 0.3, b[2] * 0.28); leg(-b[0] * 0.3, -b[2] * 0.28); leg(b[0] * 0.3, -b[2] * 0.28); }
    else if (sp.legs === 2) { leg(-b[0] * 0.25, 0); leg(b[0] * 0.25, 0); }
    return root;
  }
  function petDispose(root) {
    if (!root) return; if (root.parent) root.parent.remove(root);
    if (root.userData && root.userData.mats) root.userData.mats.forEach(function (m) { m.dispose(); });
  }
  function petAnim(p, dt, t, moving) {
    var u = p.mesh.userData, sp = u.sp, g = u.g, ph = t * (p.run ? 12 : 8) + (p.ph || 0), i;
    var hopY = 0;
    if (moving) {
      if (sp.hop) hopY = Math.abs(Math.sin(ph * 0.7)) * 0.3; else hopY = Math.abs(Math.sin(ph)) * 0.05;
      for (i = 0; i < u.legs.length; i++) u.legs[i].rotation.x = Math.sin(ph + (i % 2 ? Math.PI : 0) + (i > 1 ? 1.4 : 0)) * 0.7;
    } else { for (i = 0; i < u.legs.length; i++) u.legs[i].rotation.x *= 0.8; if (sp.ex === 'slime') u.body.scale.y = sp.bs[1] * (1 + Math.sin(t * 2.5 + (p.ph || 0)) * 0.06); }
    if (sp.ex === 'ghost') hopY = Math.sin(t * 2 + (p.ph || 0)) * 0.12;
    g.position.y = hopY;
    for (i = 0; i < u.wings.length; i++) u.wings[i].rotation.z = u.wings[i].userData.s * (0.3 + Math.sin(t * (moving ? 14 : 4) + i) * (moving ? 0.5 : 0.12));
    if (u.tail && sp.tail === 'long') u.tail.rotation.z = Math.sin(t * 5 + (p.ph || 0)) * 0.3;
  }
  function petSize(p) { return PET_SP[p.s].sz * petGrow(p.l || 1) * (p.wild ? 1.65 : 1 + petStage(p) * 0.14); }
  function petScale(p) { p.mesh.scale.setScalar(petSize(p)); }
  function gY(x, z) { var h = H(x, z); return P && P.liqLevel > -50 ? Math.max(h, P.liqLevel - 0.15) : h; }

  /* ---------- поляна и дикие питомцы ---------- */
  var petRoot = new THREE.Group(); scene.add(petRoot);
  var wild = [], wildQ = [], glade = null, tame = null, myPet = null;
  var petBtn = $('petTame');
  function petDisposeLevel() { wild.forEach(function (w) { petDispose(w.mesh); }); wild = []; wildQ = []; glade = null; tame = null; if (petBtn) petBtn.hidden = true; }
  function petSpot() {
    var t, x, z, a, d, k, ok;
    for (t = 0; t < 700; t++) {
      a = rand() * 6.283; d = P.depth === 1 && t < 500 ? 12 + rand() * 6 : (t < 400 ? 9 : 5) + rand() * (HALF * 0.75);
      x = P.hub.x + Math.cos(a) * d; z = P.hub.z + Math.sin(a) * d;
      if (Math.abs(x) > HALF - 9 || Math.abs(z) > HALF - 9) continue;
      if (!canStand(x, z) || !reachable(P.reach, x, z) || slopeAt(x, z) > 0.5) continue;
      ok = true;
      for (k = 0; k < 8 && ok; k++) { var qx = x + Math.cos(k * 0.785) * 5, qz = z + Math.sin(k * 0.785) * 5; if (!canStand(qx, qz) || slopeAt(qx, qz) > 0.9) ok = false; }
      if (!ok) continue;
      if (Math.hypot(x - P.hub.x, z - P.hub.z) < 9 || Math.hypot(x - P.portal.x, z - P.portal.z) < 10 || (P.altar && Math.hypot(x - P.altar.x, z - P.altar.z) < 9)) continue;
      for (k = 0; k < camps.length; k++) if (Math.hypot(x - camps[k].x, z - camps[k].z) < 11) ok = false;
      if (!ok) continue;
      return { x: x, z: z };
    }
    return { x: P.hub.x - 11, z: P.hub.z - 9 };
  }
  function buildPets() {
    petDisposeLevel(); S.cnt.maxD = Math.max(S.cnt.maxD || 1, P.depth);
    var si = petSpFor(P.depth);
    if (si < 0 || petOwnedIdx(si, 0) >= 0) return;
    var sp = PET_SP[si], sp0 = petSpot(), y = H(sp0.x, sp0.z), i;
    glade = { x: sp0.x, z: sp0.z, y: y, si: si, R: 6.5 };
    var g = new THREE.Group(); g.position.set(sp0.x, y, sp0.z);
    for (i = 0; i < 12; i++) { if (i % 4 === 3) continue; var an = i / 12 * 6.283, st = new THREE.Mesh(rockGeo, rockMat); st.position.set(Math.cos(an) * 7.8, 0.1 + (H(sp0.x + Math.cos(an) * 7.8, sp0.z + Math.sin(an) * 7.8) - y), Math.sin(an) * 7.8); st.scale.set(0.35, 0.28, 0.35); st.rotation.set(i, i * 2, 0); st.receiveShadow = true; g.add(st); }
    var post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.6, 6), timberMat); post.position.set(0, 0.8, 0); g.add(post);
    var cv = document.createElement('canvas'); cv.width = 256; cv.height = 96; var cx = cv.getContext('2d');
    cx.fillStyle = '#4a2f1c'; cx.fillRect(0, 0, 256, 96); cx.strokeStyle = '#b88a4a'; cx.lineWidth = 6; cx.strokeRect(5, 5, 246, 86);
    cx.fillStyle = '#f3dfb8'; cx.font = 'bold 30px Georgia, serif'; cx.textAlign = 'center'; cx.fillText('ПОЛЯНА', 128, 42); cx.font = 'bold 26px Georgia, serif'; cx.fillStyle = '#ff9ad0'; cx.fillText(P.depth <= 3 ? 'ПИТОМЦЫ' : sp.n.toUpperCase(), 128, 74);
    var tx = new THREE.CanvasTexture(cv), mt = new THREE.MeshBasicMaterial({ map: tx });
    var sg = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.56), mt); sg.position.set(0, 1.75, 0.04); g.add(sg);
    var sg2 = sg.clone(); sg2.rotation.y = Math.PI; sg2.position.z = -0.04; g.add(sg2);
    var gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff9ad0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5, fog: false })); gl.scale.set(3, 3, 1); gl.position.y = 2.1; g.add(gl);
    W(g); worldDisposables.push(tx, mt);
    spawnWild();
    if (myPet) { myPet.x = player.x; myPet.z = player.z; }
  }
  function spawnWild() {
    if (!glade) return;
    var ci = 0, ws = glade.si, a = R() * 6.283, d = R() * glade.R * 0.8, x = glade.x + Math.cos(a) * d, z = glade.z + Math.sin(a) * d;
    if (!canStand(x, z)) { x = glade.x; z = glade.z; }
    var w = { si: ws, s: ws, c: ci, l: 1, wild: true, x: x, z: z, y: gY(x, z), tx: x, tz: z, wt: R() * 3, face: R() * 6.28, ph: R() * 6, scared: 0, run: false, mesh: petBuild(ws, ci) };
    petScale(w); w.mesh.position.set(x, w.y, z); petRoot.add(w.mesh); wild.push(w); return w;
  }
  function updateWild(dt, t) {
    var i, w, dx, dz, d, sp, spd, mv;
    for (i = wildQ.length - 1; i >= 0; i--) { wildQ[i] -= dt; if (wildQ[i] <= 0) { wildQ.splice(i, 1); if (!wild.length && glade && petOwnedIdx(glade.si, 0) < 0) spawnWild(); } }
    for (i = 0; i < wild.length; i++) {
      w = wild[i]; sp = PET_SP[w.si]; mv = false; w.run = false;
      if (w.scared > 0) {
        w.scared -= dt; dx = w.x - player.x; dz = w.z - player.z; d = Math.hypot(dx, dz) || 1;
        w.tx = glade.x + (R() - 0.5) * glade.R; w.tz = glade.z + (R() - 0.5) * glade.R; w.run = true; spd = 3.6 * sp.mods[3];
        if (d < 14) { w.tx = w.x + dx / d * 6; w.tz = w.z + dz / d * 6; }
      } else { w.wt -= dt; spd = 1.1 * sp.mods[3]; if (w.wt <= 0) { var aa = R() * 6.283, dd = R() * glade.R; w.tx = glade.x + Math.cos(aa) * dd; w.tz = glade.z + Math.sin(aa) * dd; w.wt = 2 + R() * 5; if (R() < 0.35) { w.tx = w.x; w.tz = w.z; } } }
      dx = w.tx - w.x; dz = w.tz - w.z; d = Math.hypot(dx, dz);
      if (d > 0.25) {
        var nx = w.x + dx / d * spd * dt, nz = w.z + dz / d * spd * dt;
        if (canStand(nx, nz) && Math.hypot(nx - glade.x, nz - glade.z) < glade.R + 4) { w.x = nx; w.z = nz; mv = true; w.face = angLerp(w.face, Math.atan2(dx, dz), Math.min(1, dt * 8)); } else w.wt = 0;
      }
      w.y += (gY(w.x, w.z) - w.y) * Math.min(1, dt * 10);
      w.mesh.position.set(w.x, w.y, w.z); w.mesh.rotation.y = w.face; petAnim(w, dt, t, mv);
    }
  }

  /* ---------- приручение ---------- */
  function petCatch(s, c) { return Math.max(0.08, Math.min(1, PET_SP[s].ch)); }
  var TAME_R = 9, TAME_NEAR = 4.5;
  function wildGroup() {
    var list = [], near = false, i, d;
    for (i = 0; i < wild.length; i++) { var w = wild[i]; if (w.scared > 0) continue; d = Math.hypot(w.x - player.x, w.z - player.z); if (d < TAME_R) { list.push(w); if (d < TAME_NEAR) near = true; } }
    return near ? list : [];
  }
  function petOwnedIdx(s, c) { for (var i = 0; i < S.pets.length; i++) if (S.pets[i].s === s) return i; return -1; }
  function petAdd(s, c, quiet) {
    var i = petOwnedIdx(s, c), nm = petName(s, c);
    if (i >= 0) { var p = S.pets[i]; petAddXp(p, Math.round(petNeed(p.l) * 0.5)); if (!quiet) toast('Уже есть: <b>' + nm + '</b>. Питомец получил опыт', '#9ad0ff'); return -1 - i; }
    S.pets.push({ s: s, c: 0, l: 1, x: 0, r: PET_SP[s].role });
    if (!quiet) toast('Новый питомец: <b style="color:#' + ('000000' + PET_SP[s].col.toString(16)).slice(-6) + '">' + nm + '</b> (' + ROLE_N[PET_SP[s].role] + ') · ' + S.pets.length + ' / ' + PET_SP.length, '#ffe08a');
    try { if (AP.on) { var sl0 = petSlots(); if (sl0[PET_SP[s].role] < 0) petSlotSet(PET_SP[s].role, S.pets.length - 1); } } catch (eAs) {}
    if (S.petAct < 0 && !(window.tutManual && window.tutManual())) S.petAct = S.pets.length - 1;
    return S.pets.length - 1;
  }
  function tameStart() {
    if (tame || S.dead || S.paused) return; var g = wildGroup(); if (!g.length) return;
    sfxInit(); tame = { list: g, t: 0, need: 1.3 };
  }
  function tameFinish(list) {
    var fresh = [], dup = 0, fail = 0, i, w, best = null;
    list.forEach(function (w) {
      if (wild.indexOf(w) < 0) return;
      if (true) {
        var r = petAdd(w.s, w.c, true); if (r >= 0) fresh.push(w.c); else dup++;
        addRing(w.x, w.y, w.z, 0xff9ad0, 2.0, 0.6); petDispose(w.mesh); wild.splice(wild.indexOf(w), 1);
      } else { fail++; S.cnt.tameFail = (S.cnt.tameFail || 0) + 1; w.tries = (w.tries || 0) + 1; addRing(w.x, w.y, w.z, 0xaaaaaa, 1.6, 0.4); }
    });
    var tot = PET_SP.length, parts = [];
    if (fresh.length) { var sp0 = PET_SP[petSpFor(P.depth)].n.toLowerCase(); parts.push('новых <b style="color:#ffe08a">' + fresh.length + '</b>'); }
    if (dup) parts.push('повторов ' + dup + ' (дали опыт питомцу)');
    
    if (fresh.length || dup) sfx('level'); if (fresh.length) try { say('pet'); } catch (eS) {}
    toast('Приручение: ' + (parts.join(', ') || 'никого') + (fresh.length ? ' · коллекция ' + S.pets.length + ' / ' + tot : ''), fresh.length ? '#ffe08a' : '#9ad0ff');
    saveDirty = true; renderOpen();
  }
  function tameUpdate(dt) {
    if (!petBtn) return;
    if (tame) {
      tame.list = tame.list.filter(function (w) { return wild.indexOf(w) >= 0 && w.scared <= 0 && Math.hypot(w.x - player.x, w.z - player.z) < TAME_R + 3; });
      if (!tame.list.length || S.dead) tame = null;
      else {
        tame.t += dt; tame.list.forEach(function (w) { w.tx = w.x; w.tz = w.z; w.wt = 1; });
        if (tame.t >= tame.need) { var l = tame.list; tame = null; tameFinish(l); }
      }
    }
    var show = !S.dead && !S.paused && $('petPanel').hidden && $('charPanel').hidden && $('skillPanel').hidden, grp = show ? (tame ? tame.list : wildGroup()) : [];
    if (!grp.length) { if (!petBtn.hidden) petBtn.hidden = true; return; }
    var lab, bc = '#ff9ad0';
    if (tame) lab = 'Приручаем…';
    else {
      lab = '🐾 Приручить питомца';
    }
    if (petBtn.hidden) petBtn.hidden = false;
    if (petBtn._l !== lab) { petBtn._l = lab; petBtn.textContent = lab; petBtn.style.borderColor = bc; }
    petBtn.style.setProperty('--p', tame ? Math.round(tame.t / tame.need * 100) + '%' : '0%');
  }
  if (petBtn) petBtn.addEventListener('click', function () { tameStart(); });

  /* ---------- свой питомец ---------- */
  function petAddXp(p, n) {
    if (p.l >= PET_MAXL) return;
    var before = p.l, stageBefore = petStage(p);
    p.x += n;
    while (p.l < PET_MAXL && p.x >= petNeed(p.l)) {
      p.x -= petNeed(p.l);
      p.l++;
    }
    if (p.l > before) {
      if (myPet && S.pets[S.petAct] === p) addRing(myPet.x, myPet.y, myPet.z, 0xff9ad0, 2.4, 0.6);
      toast(petName(p.s, p.c) + ': уровень <b>' + p.l + '</b>' +
        (petStage(p) > stageBefore ? ' · ' + petStageName(p) : ''), '#ff9ad0');
    }
    if (p.l >= PET_MAXL) p.x = 0; saveDirty = true;
  }
  function petGainXp(n) {
    if (!(n > 0)) return;
    var xp = Math.max(1, Math.round(n * 0.1));
    var crew = new Set([S.petAct].concat(S.petTm || []));
    crew.forEach(function (i) { if (S.pets[i]) petAddXp(S.pets[i], xp); });
  }
  function petSetActive(i) { S.petAct = i; var k = (S.petTm || []).indexOf(i); if (k >= 0) S.petTm.splice(k, 1); saveDirty = true; renderOpen(); }
  var SLOT_N = { heal: '💚 Хил', atk: '⚔ Боец', loot: '📦 Грузчик' }, SLOT_K = ['heal', 'atk', 'loot'];
  function petSlots() {
    var sl = { heal: -1, atk: -1, loot: -1 }, crew = []; if (S.petAct >= 0) crew.push(S.petAct); (S.petTm || []).forEach(function (v) { crew.push(v); });
    crew.forEach(function (i) { var p = S.pets[i]; if (p && sl[p.r] < 0) sl[p.r] = i; });
    return sl;
  }
  function petCrewSet(sl) {
    var ids = SLOT_K.map(function (k) { return sl[k]; }).filter(function (v) { return v >= 0 && S.pets[v]; });
    if (ids.indexOf(S.petAct) < 0) S.petAct = ids.length ? ids[0] : -1;
    S.petTm = ids.filter(function (v) { return v !== S.petAct; }); saveDirty = true;
  }
  function petSlotSet(role, i) {
    var p = S.pets[i], sl = petSlots(); if (!p) return;
    if (PET_SP[p.s].role !== role) { try { toast(PET_SP[p.s].n + ': ' + ROLE_N[PET_SP[p.s].role] + '. Ему место в окошке «' + SLOT_N[PET_SP[p.s].role].replace(/^\S+\s/, '') + '»', '#ffb070'); } catch (eT) {} return; }
    SLOT_K.forEach(function (k) { if (sl[k] === i) sl[k] = -1; });
    p.r = role; sl[role] = i; petCrewSet(sl);
  }
  function petSlotClear(i) { var sl = petSlots(); SLOT_K.forEach(function (k) { if (sl[k] === i) sl[k] = -1; }); petCrewSet(sl); }
  function petUse(i) { if (S.pets[i]) petSlotSet(S.pets[i].r, i); }
  var petDrag = -1;
  function myPetSync() {
    var p = S.pets[S.petAct];
    if (!p) { if (myPet) { petDispose(myPet.mesh); myPet = null; } return null; }
    var key = p.s + ':' + p.c;
    if (!myPet || myPet.key !== key) {
      if (myPet) petDispose(myPet.mesh);
      myPet = { key: key, s: p.s, si: p.s, c: p.c, l: p.l, x: player.x - 1.5, z: player.z - 1.5, y: player.y, face: 0, ph: 0, cdA: 1, cdH: 3, cdL: 0, block: 0, run: false, mesh: petBuild(p.s, p.c) };
      petRoot.add(myPet.mesh);
    }
    myPet.l = p.l; petScale(myPet); return p;
  }
  var crewX = [];
  function crewSync() {
    var want = [], i, k;
    for (i = 0; i < (S.petTm || []).length; i++) { var q = S.pets[S.petTm[i]]; if (q && S.petTm[i] !== S.petAct) want.push(q); }
    for (k = crewX.length - 1; k >= 0; k--) if (want.indexOf(crewX[k].p) < 0 || crewX[k].m.key !== crewX[k].p.s + ':' + crewX[k].p.c) { petDispose(crewX[k].m.mesh); crewX.splice(k, 1); }
    want.forEach(function (q) {
      var e = null; for (k = 0; k < crewX.length; k++) if (crewX[k].p === q) e = crewX[k];
      if (!e) { var m0 = { key: q.s + ':' + q.c, s: q.s, si: q.s, c: q.c, l: q.l, x: player.x - 2, z: player.z - 2, y: player.y, face: 0, ph: 0, cdA: 1, cdH: 3, cdL: 0, block: 0, run: false, mesh: petBuild(q.s, q.c) }; petRoot.add(m0.mesh); e = { p: q, m: m0 }; crewX.push(e); }
      e.m.l = q.l; petScale(e.m);
    });
    crewX.sort(function (a, b) { return want.indexOf(a.p) - want.indexOf(b.p); });
  }
  function updateMine(dt, t) {
    var p = myPetSync();
    if (p && myPet) { if (S.ride && mountPet()) myPet.mesh.visible = true; else mineStep(myPet, p, dt, t, 0); }
    crewSync(); for (var ci = 0; ci < crewX.length; ci++) mineStep(crewX[ci].m, crewX[ci].p, dt, t, ci + 1);
  }
  function mineStep(m, p, dt, t, slot) {
    var sp = PET_SP[p.s], tx, tz, spd, mv = false, i, d, dx, dz;
    var sd = slot === 0 ? 1.0 : slot === 1 ? -1.3 : 2.4, bk = slot === 0 ? 1.8 : slot === 1 ? 2.6 : 2.9;
    var fx = player.x - Math.sin(player.face) * bk + Math.cos(player.face) * sd, fz = player.z - Math.cos(player.face) * bk - Math.sin(player.face) * sd;
    tx = fx; tz = fz; spd = 6.5 * sp.mods[3] * (1 + S.spdB * 0.5); m.run = false;
    if (Math.hypot(m.x - player.x, m.z - player.z) > 32) { m.x = fx; m.z = fz; }
    m.cdA -= dt; m.cdH -= dt; m.cdL -= dt; if (m.block > 0) m.block -= dt;
    var role = p.r, tgt = null;
    if (role === 'atk' && !S.dead) {
      var bd = 11;
      for (i = 0; i < goblins.length; i++) { var g = goblins[i]; if (g.dead) continue; d = Math.hypot(g.x - m.x, g.z - m.z); if (d < bd && Math.hypot(g.x - player.x, g.z - player.z) < 16) { bd = d; tgt = g; } }
      if (tgt) {
        tx = tgt.x; tz = tgt.z; spd = 8.5 * sp.mods[3]; m.run = true;
        if (bd < 1.9 * m.mesh.scale.x + 0.6 && m.cdA <= 0) {
          var dmg = baseDmg() * petFrac(p, 'atk'); hitGoblin(tgt, dmg, false, false); m.cdA = 1.3; m.lunge = 0.18;
          addRing(tgt.x, tgt.y, tgt.z, 0xff9ad0, 1.0, 0.25);
        }
      }
    } else if (role === 'heal' && !S.dead) {
      if (m.cdH <= 0 && S.hp < S.maxHp * 0.85) {
        var hv = Math.round(S.maxHp * petFrac(p, 'heal')); S.hp = Math.min(S.maxHp, S.hp + hv); m.cdH = 7;
        floatText(player.x, player.y + 2.4 * heroScale(), player.z, '+' + hv, '#7aff9a', 17); addRing(player.x, player.y, player.z, 0x7aff9a, 2.4, 0.6); m.lunge = 0.1;
      }
    } else if (role === 'loot' && !S.dead && m.block <= 0 && !(window.tutManual && window.tutManual())) {
      var dr = null, lr = petLootR(p), bd2 = 1e9, cR = S.petChR | 0;
      for (i = 0; i < drops.length; i++) {
        var q = drops[i]; if (q.chest && cR <= 0) continue;
        d = Math.hypot(q.x - m.x, q.z - m.z); var dp = Math.hypot(q.x - player.x, q.z - player.z);
        if (q.chest ? dp < cR : (d < lr && dp < lr + 4)) { if (d < bd2) { bd2 = d; dr = q; } }
      }
      if (dr) {
        tx = dr.x; tz = dr.z; spd = 10 * sp.mods[3]; m.run = true;
        if (bd2 < 1.6) { if (!tryPickup(dr)) m.block = 6; }
      }
    }
    dx = tx - m.x; dz = tz - m.z; d = Math.hypot(dx, dz);
    var stopD = tgt ? 1.2 : (role === 'loot' && m.run ? 0.5 : 0.9);
    if (d > stopD) { var st = Math.min(d - stopD, spd * dt * (d > 6 ? 1.6 : 1)); m.x += dx / d * st; m.z += dz / d * st; mv = true; m.face = angLerp(m.face, Math.atan2(dx, dz), Math.min(1, dt * 10)); }
    else if (!tgt) m.face = angLerp(m.face, player.face, Math.min(1, dt * 3));
    m.y += (gY(m.x, m.z) - m.y) * Math.min(1, dt * 12);
    var lg = 0; if (m.lunge > 0) { m.lunge -= dt; lg = Math.sin(m.lunge / 0.18 * 3.14) * 0.35; }
    m.mesh.position.set(m.x + Math.sin(m.face) * lg, m.y, m.z + Math.cos(m.face) * lg); m.mesh.rotation.y = m.face; petAnim(m, dt, t, mv);
  }
  function updatePets(dt, t) {
    if (!LV) return;
    updateWild(dt, t); updateMine(dt, t); rideUpdate(dt, t); tameUpdate(dt);
    achT -= dt; if (achT <= 0) { achT = 1.5; achCheck(); }
  }

  /* ---------- езда ---------- */
  var WATER_SP = { duck: 1, penguin: 1, bat: 1, slime: 1, frog: 1, turtle: 1, ghost: 1, owl: 1, dragon: 1 }, rideLastX = 0, rideLastZ = 0, rideBtn = $('petRide'), achT = 2;
  function mountPet() { var p = S.pets[S.petAct]; return p && petStage(p) >= 2 ? p : null; }
  function rideMul() { var p = S.ride ? mountPet() : null; return p ? (1.35 + (PET_SP[p.s].mods[3] - 1) * 0.8) * (PET_SP[p.s].id === 'dragon' ? 1.25 : 1) : 1; }
  function rideWater() { var p = S.ride ? mountPet() : null; return !!(p && WATER_SP[PET_SP[p.s].id] && P && P.b.id !== 'lava'); }
  function rideSet(on) {
    var p = mountPet();
    if (on) {
      if (!p || S.dead || S.ride) return; S.ride = true; S.cnt.ridden = (S.cnt.ridden || 0) + 1; rideLastX = player.x; rideLastZ = player.z; player.dest = null; player.target = null;
      toast('В седле: <b>' + petName(p.s, p.c) + '</b> · скорость ×' + rideMul().toFixed(2) + (rideWater() ? ' · можно по воде' : ''), '#ffd36b'); addRing(player.x, player.y, player.z, 0xffd36b, 2.6, 0.5); sfx('level');
    } else {
      if (!S.ride) return;
      if (!canStand0(player.x, player.z)) { toast('Здесь нельзя слезть: вода', '#e09a7a'); return; }
      S.ride = false; buffFlags(); toast('Вы слезли с питомца', '#c9bfa8');
    }
    saveDirty = true; renderOpen();
  }
  function rideToggle() { if (S.paused || transitioning) return; sfxInit(); rideSet(!S.ride); }
  if (rideBtn) rideBtn.addEventListener('click', rideToggle);
  function rideUpdate(dt, t) {
    var p = mountPet();
    if (S.ride && (!p || S.dead)) { S.ride = false; buffFlags(); }
    if (S.ride && myPet && p) {
      var m = myPet, sp = PET_SP[p.s], mv = player.moving, dd = Math.hypot(player.x - rideLastX, player.z - rideLastZ);
      if (dd < 3) { S.cnt.km = (S.cnt.km || 0) + dd; if (!canStand0(player.x, player.z)) S.cnt.wkm = (S.cnt.wkm || 0) + dd; }
      rideLastX = player.x; rideLastZ = player.z;
      m.x = player.x; m.z = player.z; m.y = player.y; m.face = pg.rotation.y; m.run = true;
      var liftTarget = sp.id === 'dragon' && petStage(p) >= 3 && mv ? 1.5 : 0;
      m.rideLift = (m.rideLift || 0) + (liftTarget - (m.rideLift || 0)) * Math.min(1, dt * 5);
      m.mesh.position.set(m.x, m.y + m.rideLift, m.z); m.mesh.rotation.y = m.face; petAnim(m, dt, t, mv);
      var seat = m.mesh.scale.x * (sp.lh + sp.bs[1] * 0.8 + (sp.hop && mv ? 0.1 : 0));
      pg.position.y += seat + m.rideLift;
      if (heroLegs) { heroLegs[0].rotation.x = -1.35; heroLegs[1].rotation.x = -1.35; }
      if (rideWater()) BF.water = true;
    }
    if (rideBtn) {
      var show = !S.dead && !S.paused && !!p && $('petPanel').hidden && $('charPanel').hidden && $('skillPanel').hidden;
      if (rideBtn.hidden === show) rideBtn.hidden = !show;
      var lab = S.ride ? '🐾 Слезть (R)' : '🐾 Оседлать (R)'; if (rideBtn._l !== lab) { rideBtn._l = lab; rideBtn.textContent = lab; }
    }
  }

  /* ---------- достижения ---------- */
  var ACH = [];
  function achAdd(id, ic, n, d, f, r) { ACH.push({ id: id, ic: ic, n: n, d: d, f: f, r: r }); }
  function petStat() {
    var st = { tot: S.pets.length, sp: [], maxL: 0, full: 0 }, i;
    for (i = 0; i < PET_SP.length; i++) st.sp.push(0);
    S.pets.forEach(function (p) { st.sp[p.s]++; if (p.l > st.maxL) st.maxL = p.l; });
    st.sp.forEach(function (n) { if (n >= 1) st.full++; });
    return st;
  }
  (function () {
    var ps = null; function PS() { return ps; }
    [[1, 100], [3, 400], [5, 1000], [7, 4000]].forEach(function (a) {
      achAdd('col' + a[0], '🐾', a[0] === 1 ? 'Первый друг' : 'Коллекция: ' + a[0], 'Собрать питомцев: ' + a[0], function () { return [PS().tot, a[0]]; }, a[1]);
    });
    PET_SP.forEach(function (sp, i) { achAdd('sp' + i, sp.ic, 'Друг: ' + sp.n.toLowerCase(), 'Приручить: ' + sp.n, function () { return [PS().sp[i], 1]; }, 500); });
    [[7, 8000]].forEach(function (a) { achAdd('full' + a[0], '🏅', 'Весь отряд', 'Приручить всех питомцев (' + a[0] + ')', function () { return [PS().full, a[0]]; }, a[1]); });
    [[10, 500], [25, 1500], [50, 5000], [100, 20000]].forEach(function (a) { achAdd('pl' + a[0], '⭐', 'Питомец ур. ' + a[0], 'Довести питомца до уровня ' + a[0], function () { return [PS().maxL, a[0]]; }, a[1]); });
    [[10, 500], [50, 3000]].forEach(function (a) { achAdd('tf' + a[0], '💨', 'Не повезло ×' + a[0], 'Зверьки не поддавались: ' + a[0] + ' раз', function () { return [S.cnt.tameFail || 0, a[0]]; }, a[1]); });
    achAdd('ride1', '🐴', 'В седле', 'Впервые оседлать питомца на ездовой стадии', function () { return [S.cnt.ridden || 0, 1]; }, 3000);
    [[1000, 2000, '1 км'], [5000, 6000, '5 км'], [20000, 20000, '20 км']].forEach(function (a) { achAdd('km' + a[0], '🏇', 'Наездник: ' + a[2], 'Проехать верхом ' + a[2], function () { return [Math.round(S.cnt.km || 0), a[0]]; }, a[1]); });
    achAdd('wkm', '🌊', 'По воде аки по суху', 'Проехать 300 м по воде', function () { return [Math.round(S.cnt.wkm || 0), 300]; }, 5000);
    [[100, 300], [1000, 2000], [10000, 15000]].forEach(function (a) { achAdd('k' + a[0], '⚔', 'Убито: ' + a[0], 'Победить гоблинов: ' + a[0], function () { return [S.kills, a[0]]; }, a[1]); });
    [[10, 500], [30, 3000], [60, 10000], [100, 40000]].forEach(function (a) { achAdd('lv' + a[0], '🎖', 'Уровень ' + a[0], 'Достичь уровня героя ' + a[0], function () { return [S.level, a[0]]; }, a[1]); });
    [[5, 500], [10, 2000], [21, 8000]].forEach(function (a) { achAdd('d' + a[0], '🗺', 'Глубина ' + a[0], 'Дойти до глубины ' + a[0], function () { return [S.cnt.maxD || 1, a[0]]; }, a[1]); });
    ACH.refresh = function () { ps = petStat(); };
  })();
  function achCheck() {
    ACH.refresh(); var n = 0;
    ACH.forEach(function (a) {
      if (S.ach[a.id]) return; var v = a.f(); if (v[0] < v[1]) return;
      S.ach[a.id] = 1; S.gold += a.r; n++; toast('🏆 Достижение: <b>' + a.n + '</b> · +' + a.r + ' з.', '#ffd36b'); sfx('level');
    });
    if (n) { saveDirty = true; renderOpen(); }
  }
  function renderAch() {
    ACH.refresh(); var done = 0, h = '';
    var rows = ACH.map(function (a) { var v = a.f(), d = !!S.ach[a.id]; if (d) done++; return { a: a, v: v, d: d, k: d ? 2 : v[0] > 0 ? 0 : 1 }; });
    rows.sort(function (x, y) { return x.k - y.k; });
    rows.forEach(function (r) {
      var pc = r.d ? 100 : Math.min(100, Math.floor(r.v[0] / r.v[1] * 100));
      h += '<div class="ach' + (r.d ? ' done' : '') + '"><div class="ai">' + r.a.ic + '</div><div class="an">' + r.a.n + '</div><div class="ad">' + r.a.d + '</div><div class="ab"><i style="width:' + pc + '%"></i><span>' + (r.d ? 'Получено' : r.v[0] + ' / ' + r.v[1]) + '</span></div><div class="ar">Награда: ' + r.a.r + ' з.</div></div>';
    });
    $('achList').innerHTML = h; $('petCount').textContent = 'Достижения ' + done + ' / ' + ACH.length;
  }
  function petLoad(s) {
    if (!Array.isArray(s.pets)) return;
    var cur = s.petV === 3, n0 = cur ? PET_SP.length : PET_OLD_IDS.length, np = [], remap = {}, grp = {};
    var cum = function (q) { var t = q.x, l; for (l = 1; l < q.l; l++) t += petNeed(l); return t; };
    s.pets.forEach(function (p, ix) {
      if (!p || !(p.s >= 0 && p.s < n0)) return;
      var ns = cur ? p.s | 0 : petSpIdx(PET_OLD_MAP[PET_OLD_IDS[p.s | 0]]);
      var q = { s: ns, c: cur ? Math.max(0, Math.min(PET_PAL.length - 1, p.c | 0)) : 0, l: Math.max(1, Math.min(100, p.l | 0)), x: Math.max(0, +p.x || 0), r: PET_SP[ns].role };
      var g = grp[ns];
      if (!g) { grp[ns] = g = { idx: np.length, extra: 0 }; np.push(q); remap[ix] = g.idx; return; }
      var sv = np[g.idx];
      if (q.l > sv.l || (q.l === sv.l && q.x > sv.x)) { g.extra += cum(sv) * 0.3; sv.l = q.l; sv.x = q.x; } else g.extra += cum(q) * 0.3;
      remap[ix] = g.idx;
    });
    for (var gk in grp) { var gg = grp[gk], q2 = np[gg.idx]; q2.x += gg.extra; while (q2.l < PET_MAXL && q2.x >= petNeed(q2.l)) { q2.x -= petNeed(q2.l); q2.l++; } if (q2.l >= PET_MAXL) { q2.l = PET_MAXL; q2.x = 0; } q2.x = Math.round(q2.x); }
    S.pets = np;
    var act = typeof s.petAct === 'number' && remap[s.petAct] !== undefined ? remap[s.petAct] : -1;
    var tm = Array.isArray(s.petTm) ? s.petTm.map(function (v) { return remap[v]; }).filter(function (v) { return v !== undefined; }) : [];
    if (s.ach && typeof s.ach === 'object') { for (var ak in s.ach) S.ach[ak] = 1; }
    if (s.cnt && typeof s.cnt === 'object') { for (var ck in s.cnt) if (typeof s.cnt[ck] === 'number') S.cnt[ck] = s.cnt[ck]; }
    S.petAct = act >= 0 && act < S.pets.length ? act : -1;
    S.petTm = []; tm.forEach(function (v) { v = v | 0; if (v >= 0 && v < S.pets.length && v !== S.petAct && S.petTm.indexOf(v) < 0 && S.petTm.length < 2) S.petTm.push(v); });
    petCrewSet(petSlots());
    S.petChR = [0, 5, 10, 30, 50].indexOf(s.petChR) >= 0 ? s.petChR : 10;
  }

  /* ---------- окно питомцев ---------- */
  var ROLE_N = { atk: '⚔ Боевой', heal: '💚 Лекарь', loot: '📦 Грузчик' };
  var petImgC = {}, petRT = null, petIc = null, petIcCam = null, petIcSc = null;
  function petImg(si, ci) {
    var key = si * 100 + ci; if (petImgC[key] !== undefined) return petImgC[key];
    var res = '';
    try {
      var N = 96;
      if (!petRT) {
        petRT = new THREE.WebGLRenderTarget(N, N); petIc = document.createElement('canvas'); petIc.width = petIc.height = N;
        petIcSc = new THREE.Scene(); petIcSc.add(new THREE.AmbientLight(0xffffff, 0.75)); var dl = new THREE.DirectionalLight(0xffffff, 0.9); dl.position.set(2, 3, 4); petIcSc.add(dl);
        petIcCam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
      }
      var root = petBuild(si, ci); petIcSc.add(root);
      var sp0 = PET_SP[si], top = sp0.lh + sp0.bs[1] + sp0.hd * 2.1 + (sp0.ear === 'long' ? sp0.earL * 0.6 : 0.1) + (sp0.ex === 'wings' ? 0.15 : 0), c = new THREE.Vector3(0, top * 0.5, 0.0), r = Math.max(top * 0.5, sp0.bs[2] * 0.75, sp0.bs[0] * 0.8 + (sp0.ex === 'wings' ? 0.6 : 0)) + 0.18, dist = r / Math.tan(15 * Math.PI / 180) * 0.8, sz = c;
      petIcCam.position.set(c.x + dist * 0.55, c.y + dist * 0.3, c.z + dist * 0.8); petIcCam.lookAt(c);
      var oc = new THREE.Color(), oa = renderer.getClearAlpha(); renderer.getClearColor(oc);
      renderer.setRenderTarget(petRT); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(petIcSc, petIcCam);
      var buf = new Uint8Array(N * N * 4); renderer.readRenderTargetPixels(petRT, 0, 0, N, N, buf);
      renderer.setRenderTarget(null); renderer.setClearColor(oc, oa);
      petIcSc.remove(root); petDispose(root);
      var cx = petIc.getContext('2d'), im = cx.createImageData(N, N), x, y;
      for (y = 0; y < N; y++) for (x = 0; x < N * 4; x++) im.data[y * N * 4 + x] = buf[(N - 1 - y) * N * 4 + x];
      cx.putImageData(im, 0, 0); res = petIc.toDataURL('image/png');
    } catch (e) { try { renderer.setRenderTarget(null); } catch (x2) {} res = ''; }
    petImgC[key] = res; return res;
  }
  function petFace(si, ci) { var u = petImg(si, ci); return u ? '<img src="' + u + '" alt="">' : PET_SP[si].ic; }
  function petTile(p, i, cls) { return '<button type="button" class="pt ' + cls + '" data-pact="sel" data-pdrag="' + i + '" draggable="true" data-v="' + i + '" style="--c:#' + ('000000' + petHex(p.s, p.c).toString(16)).slice(-6) + '" title="' + petName(p.s, p.c) + ' · ур. ' + p.l + '">' + petFace(p.s, p.c) + '<i>' + p.l + '</i></button>'; }
  function renderPets() {
    var tb = S.petTab | 0; $('petColl').hidden = tb === 1; $('achList').hidden = tb !== 1; $('ptab0').classList.toggle('on', tb === 0); $('ptab1').classList.toggle('on', tb === 1);
    if (tb === 1) { renderAch(); return; }
    var tot = PET_SP.length, h = '', i, j;
    $('petCount').textContent = 'Коллекция ' + S.pets.length + ' / ' + tot;
    var si = S.pets[S.petSel] ? S.petSel : (S.pets[S.petAct] ? S.petAct : -1), p = S.pets[si], d = '';
    var slN = petSlots(), sh = '<div class="pslots">';
    SLOT_K.forEach(function (k) { var q = S.pets[slN[k]]; sh += '<div class="pslot' + (q ? ' on' : '') + (slN[k] === si && q ? ' sel' : '') + '" data-pact="slot" data-slot="' + k + '" data-v="' + slN[k] + '"' + (q ? ' data-pdrag="' + slN[k] + '" draggable="true"' : '') + '><b>' + SLOT_N[k] + '</b>' + (q ? '<span class="pt" style="--c:#' + ('000000' + petHex(q.s, q.c).toString(16)).slice(-6) + '">' + petFace(q.s, q.c) + '<i>' + q.l + '</i></span><small>' + PET_SP[q.s].n + '</small><button type="button" class="px" data-pact="sclr" data-v="' + slN[k] + '" title="Убрать">✕</button>' : '<span class="pe">+</span><small>перетащи или тапни</small>') + '</div>'; });
    sh += '</div>';
    var cr0 = S.petChR | 0; sh += '<div class="pchr"><span>📦 Грузчик открывает сундуки:</span>' + [[0, 'Выкл'], [5, '5 м'], [10, '10 м'], [30, '30 м'], [50, '50 м']].map(function (a) { return '<button type="button" class="btn sm' + (cr0 === a[0] ? ' go' : '') + '" data-pact="chr" data-v="' + a[0] + '">' + a[1] + '</button>'; }).join('') + '</div>';
    if (!p) d = '<div class="note">' + (S.pets.length ? 'Выберите питомца в коллекции.' : 'Ищи розовую метку на карте. На редких полянах можно встретить и приручить одного питомца.') + '</div>';
    else {
      var sp = PET_SP[p.s], col = { c: petHex(p.s, p.c) }, act = si === S.petAct, need = petNeed(p.l), pc = p.l >= PET_MAXL ? 100 : Math.round(p.x / need * 100);
      d = '<div class="pdh"><div class="pt big" style="--c:#' + ('000000' + col.c.toString(16)).slice(-6) + '">' + petFace(p.s, p.c) + '</div><div><div class="pdn" style="color:#' + ('000000' + col.c.toString(16)).slice(-6) + '">' + petName(p.s, p.c) + '</div><div class="note" style="margin:0">' + ROLE_N[sp.role] + ' · сила ×' + sp.pw + ' · уровень ' + p.l + ' / ' + PET_MAXL + '</div></div></div>';
      d += '<div class="pcol"><span>Цвет:</span>' + PET_PAL.map(function (hx, ci) { return '<button type="button" class="pcb' + ((p.c | 0) === ci ? ' on' : '') + '" data-pact="col" data-v="' + si + ':' + ci + '" title="' + (ci ? 'Перекрасить' : 'Родной цвет') + '" style="background:#' + ('000000' + (hx || sp.col).toString(16)).slice(-6) + '">' + (ci ? '' : '↺') + '</button>'; }).join('') + '</div>';
      d += '<div class="pbar"><i style="width:' + pc + '%"></i><span>' + (p.l >= PET_MAXL ? 'Максимальный уровень' : p.x + ' / ' + need + ' опыта') + '</span></div>';
      var ps = petStage(p), next = ps < (sp.id === 'dragon' ? 3 : 2) ? PET_STAGES[ps] : null;
      d += '<p class="note">' + sp.d + ' Стадия: <b>' + petStageName(p) + '</b> · размер ×' + petSize(p).toFixed(2) + '. Питомец в команде получает 10% опыта героя.' +
        (next ? ' Следующая стадия: ур. ' + p.l + '/' + next.level + ' и посещение глубины ' + next.depth + '.' : '') + '</p>';
      if (ps === 3) d += '<p class="note">Крылатый дракон взлетает при движении и опускается при остановке. Маршрут идёт над проходимой поверхностью.</p>';
      var eff = (p.r === 'atk' ? '⚔ Боец. ' : p.r === 'heal' ? '💚 Хил. ' : '📦 Грузчик. ') + (p.r === 'atk' ? 'Кусает врагов: ' + Math.round(petFrac(p, 'atk') * 100) + '% твоего урона раз в 1.3 с.' : p.r === 'heal' ? 'Лечит тебя на ' + Math.round(petFrac(p, 'heal') * 100) + '% здоровья, когда оно ниже 85% (раз в 7 с).' : 'Сам подбирает вещи в радиусе ' + Math.round(petLootR(p)) + ' м' + ((S.petChR | 0) > 0 ? ' и открывает сундуки в радиусе ' + S.petChR + ' м от тебя.' : ' (сундуки не открывает: включи ниже).'));
      d += '<p class="note"><b>' + eff + '</b></p>';
      var inTm = (S.petTm || []).indexOf(si) >= 0;
      d += '<div class="prole">' + (act ? '<button type="button" class="btn" data-pact="drop" data-v="0">Убрать питомца</button>' : inTm ? '<button type="button" class="btn go" data-pact="tmain" data-v="' + si + '">Сделать главным</button><button type="button" class="btn" data-pact="tdrop" data-v="' + si + '">Убрать из команды</button>' : '<button type="button" class="btn go" data-pact="use" data-v="' + si + '">' + (S.petAct < 0 ? 'Взять с собой' : 'В команду') + '</button>') + '</div>';
      d += '<p class="note">Команда: до <b>3 питомцев</b> сразу. Перетащи питомца в окошко «Хил», «Боец» или «Грузчик» вверху (или выбери питомца и тапни окошко). Седлать можно главного (первого в команде).</p>';
      if (ps >= 2) d += '<p class="note"><b>Верховая езда открыта:</b> скорость ×' + ((1.35 + (sp.mods[3] - 1) * 0.8) * (sp.id === 'dragon' ? 1.25 : 1)).toFixed(2) + (WATER_SP[sp.id] ? ', по воде ходит' : ', по воде не ходит') + '. ' + (act ? 'Клавиша R.' : 'Возьмите питомца с собой.') + '</p>' + (act ? '<div class="prole"><button type="button" class="btn go" data-pact="ride" data-v="0">' + (S.ride ? 'Слезть' : 'Оседлать') + '</button></div>' : '');
      else d += '<p class="note">🔒 Верховая езда откроется на 40-м уровне питомца после посещения 15-й глубины.</p>';
    }
    var map = {}; S.pets.forEach(function (q, k) { map[q.s] = k; });
    [['heal', '💚 Хилы: лечат героя'], ['atk', '⚔ Бойцы: бьют врагов'], ['loot', '📦 Грузчики: подбирают лут и открывают сундуки']].forEach(function (rl) {
      var own = 0, tt = 0, row = '';
      PET_SP.forEach(function (sp2, i2) { if (sp2.role !== rl[0]) return; tt++; var k2 = map[i2]; if (k2 !== undefined) { own++; row += petTile(S.pets[k2], k2, ((k2 === S.petAct || (S.petTm || []).indexOf(k2) >= 0) ? 'act ' : '') + (k2 === si ? 'sel' : '')); } else row += '<div class="pt un" title="' + sp2.n + ' (ещё не приручён)">?</div>'; });
      h += '<div class="prow"><div class="prh">' + rl[1] + ' <small>' + own + ' / ' + tt + '</small></div><div class="ptiles">' + row + '</div></div>';
    });
    $('petDetail').innerHTML = sh + d; $('petList').innerHTML = h;
  }
  $('petPanel').addEventListener('click', function (e) {
    var tbb = e.target.closest('[data-ptab]'); if (tbb) { S.petTab = +tbb.getAttribute('data-ptab'); renderPets(); return; }
    var b = e.target.closest('[data-pact]'); if (!b) return; sfxInit();
    var a = b.getAttribute('data-pact'), v = b.getAttribute('data-v');
    if (a === 'sel') { var i0 = +v; if (S.petSel === i0 && S.pets[i0] && S.petAct !== i0 && (S.petTm || []).indexOf(i0) < 0) { petUse(i0); renderPets(); return; } S.petSel = i0; }
    else if (a === 'use') { petUse(+v); S.petSel = +v; }
    else if (a === 'tdrop') { petSlotClear(+v); }
    else if (a === 'sclr') { petSlotClear(+v); }
    else if (a === 'chr') { S.petChR = +v; saveDirty = true; }
    else if (a === 'slot') { var sr = b.getAttribute('data-slot'), cur = S.pets[S.petSel] ? S.petSel : -1, inSl = +v; if (cur >= 0 && cur !== inSl) petSlotSet(sr, cur); else if (inSl >= 0) S.petSel = inSl; }
    else if (a === 'tmain') { var oldM = S.petAct; S.petAct = +v; S.petTm = S.petTm.filter(function (q) { return q !== +v; }); if (oldM >= 0 && oldM !== +v) S.petTm.push(oldM); S.petSel = +v; saveDirty = true; }
    else if (a === 'col') { var cp = v.split(':'), cpp = S.pets[+cp[0]]; if (cpp) { cpp.c = +cp[1] | 0; saveDirty = true; } }
    else if (a === 'ride') { rideToggle(); }
    else if (a === 'drop') { petSlotClear(S.petAct); }
    else if (a === 'role') { var pr = v.split(':'), pp = S.pets[+pr[0]]; if (pp) { if (+pr[0] === S.petAct || S.petTm.indexOf(+pr[0]) >= 0) petSlotSet(pr[1], +pr[0]); else { pp.r = pr[1]; saveDirty = true; } } }
    renderPets();
  });
  $('petPanel').addEventListener('dragstart', function (e) { var t = e.target.closest && e.target.closest('[data-pdrag]'); if (!t) return; petDrag = +t.getAttribute('data-pdrag'); try { e.dataTransfer && e.dataTransfer.setData('text/plain', 'pet'); } catch (x) {} });
  $('petPanel').addEventListener('dragover', function (e) { var t = e.target.closest && e.target.closest('.pslot'); document.querySelectorAll('.pslot.over').forEach(function (x) { if (x !== t) x.classList.remove('over'); }); if (t && petDrag >= 0) { e.preventDefault(); t.classList.add('over'); } });
  $('petPanel').addEventListener('drop', function (e) { var t = e.target.closest && e.target.closest('.pslot'); if (!t || petDrag < 0) return; e.preventDefault(); petSlotSet(t.getAttribute('data-slot'), petDrag); S.petSel = petDrag; petDrag = -1; renderPets(); });
  $('petPanel').addEventListener('dragend', function () { petDrag = -1; document.querySelectorAll('.pslot.over').forEach(function (x) { x.classList.remove('over'); }); });
  $('b-pets').addEventListener('click', function () { sfxInit(); togglePanel('petPanel'); });
  (function () {
    var src = null, timer = 0, sx = 0, sy = 0, drag = false, ghost = null, lastT = null, blockClick = 0;
    function fire(type, el) { if (!el) return; var ev = new Event(type, { bubbles: true, cancelable: true }); try { el.dispatchEvent(ev); } catch (x) {} return ev; }
    function cleanup() { clearTimeout(timer); if (ghost && ghost.parentNode) ghost.parentNode.removeChild(ghost); ghost = null; src = null; drag = false; lastT = null; }
    function srcOf(t) { return t.closest && t.closest('[data-sel^="b:"],[data-sel^="s:"],[data-skp],[data-skslotpick],[data-pdrag]'); }
    document.addEventListener('dragstart', function (e) { if (e.isTrusted && src) e.preventDefault(); }, true);
    document.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) { cleanup(); return; }
      var s = srcOf(e.target); if (!s) return;
      var t = e.touches[0]; sx = t.clientX; sy = t.clientY; src = s; drag = false;
      clearTimeout(timer);
      timer = setTimeout(function () {
        if (!src) return;
        var ev = fire('dragstart', src);
        if (ev && ev.defaultPrevented) { cleanup(); return; }
        drag = true;
        ghost = src.cloneNode(true); ghost.removeAttribute('data-sel'); ghost.removeAttribute('data-skp'); ghost.removeAttribute('data-skslotpick'); ghost.removeAttribute('data-pdrag');
        var r = src.getBoundingClientRect();
        ghost.style.cssText = 'position:fixed;z-index:99999;pointer-events:none;opacity:.85;width:' + r.width + 'px;height:' + r.height + 'px;left:' + (sx - r.width / 2) + 'px;top:' + (sy - r.height / 2) + 'px;transform:scale(1.15);box-shadow:0 0 14px #ffd36a';
        document.body.appendChild(ghost);
        try { if (navigator.vibrate) navigator.vibrate(15); } catch (x) {}
      }, 280);
    }, { passive: true, capture: true });
    document.addEventListener('touchmove', function (e) {
      if (!src) return;
      var t = e.touches[0];
      if (!drag) { if (Math.abs(t.clientX - sx) + Math.abs(t.clientY - sy) > 10) cleanup(); return; }
      if (e.cancelable) e.preventDefault();
      if (ghost) { var w = parseFloat(ghost.style.width) || 40, h = parseFloat(ghost.style.height) || 40; ghost.style.left = (t.clientX - w / 2) + 'px'; ghost.style.top = (t.clientY - h / 2) + 'px'; }
      var el = document.elementFromPoint(t.clientX, t.clientY); lastT = el; fire('dragover', el);
    }, { passive: false, capture: true });
    function end(e) {
      if (!src) return;
      if (drag) {
        if (e.type === 'touchend') { fire('drop', lastT); blockClick = Date.now(); }
        fire('dragend', src);
        if (e.cancelable) e.preventDefault();
      }
      cleanup();
    }
    document.addEventListener('touchend', end, { capture: true });
    document.addEventListener('touchcancel', end, { capture: true });
    document.addEventListener('click', function (e) { if (blockClick && Date.now() - blockClick < 500) { e.stopPropagation(); e.preventDefault(); blockClick = 0; } }, true);
    window.__touchDnD = { fire: fire };
  })();
  var autoHit = false, AH_KEY = 'sunset-ahit-v1';
  try { localStorage.setItem(AH_KEY, '0'); } catch (e) {}

// ===== controls =====
// Горячие клавиши и автоматизация действий.
  function ahitSync() { var b = $('b-ahit'); if (b) { b.textContent = 'Удар: ' + (autoHit ? 'вкл' : 'выкл') + (autoHit ? ' · ' + (ahR > 999 ? 'вся карта' : ahR + ' м') : ''); b.classList.toggle('go', autoHit); } }
  function ahitToggle() { if (!autoHit && !autoAllowed()) return; autoHit = !autoHit; try { localStorage.setItem(AH_KEY, autoHit ? '1' : '0'); } catch (e) {} ahitSync(); toast('Автоудар: ' + (autoHit ? 'включён' : 'выключен'), autoHit ? '#9be08a' : '#c9b79a'); }
  var AH_RK = 'sunset-ahit-r-v1', ahR = 10;
  try { var rv = +localStorage.getItem(AH_RK); if (rv === 5 || rv === 10 || rv === 30 || rv === 9999) ahR = rv; } catch (e) {}
  function ahitPick() {
    var l = foesAll(), best = null, bd = ahR, i, g, d;
    for (i = 0; i < l.length; i++) { g = l[i]; if (g.isHut || g.dead) continue; d = Math.hypot(g.x - player.x, g.z - player.z); if (d < bd) { bd = d; best = g; } }
    return best;
  }
  var KB_DEF = [['inv', 'Инвентарь', 'KeyC'], ['skills', 'Навыки', 'KeyK'], ['pets', 'Питомцы', 'KeyP'], ['tame', 'Приручить всех рядом', 'KeyF'], ['ride', 'Сесть / слезть с питомца', 'KeyR'], ['loot', 'Собрать вещи', 'Space'], ['music', 'Музыка вкл/выкл', 'KeyM'], ['next', 'Следующий трек', 'KeyN'], ['ahit', 'Автоудар вкл/выкл', 'KeyQ'], ['apl', 'Авто-прохождение вкл/выкл', 'KeyG']], KB = {}, KB_KEY = 'sunset-keys-v1';
  (function () { var sv = {}; try { sv = JSON.parse(localStorage.getItem(KB_KEY) || '{}'); } catch (e) {} KB_DEF.forEach(function (d) { KB[d[0]] = sv[d[0]] === undefined ? d[2] : sv[d[0]]; }); })();
  function kbAct(code) { for (var i = 0; i < KB_DEF.length; i++) if (KB[KB_DEF[i][0]] === code) return KB_DEF[i][0]; if (code === 'KeyI' && KB.inv === 'KeyC') return 'inv'; return ''; }
  function kbName(code) { if (!code) return '—'; if (code === 'Space') return 'Пробел'; if (/^Key/.test(code)) return code.slice(3); if (/^Digit/.test(code)) return code.slice(5); return code; }
  (function () {
    var KEY = 'sunset-ui-v2', cfg = { win: 100, dock: 100 };
    var smallScr = Math.min(innerWidth, innerHeight) < 520; if (smallScr) { cfg.win = 90; cfg.dock = 100; }
    try { var raw = JSON.parse(localStorage.getItem(KEY) || '{}'); if (raw.win) cfg.win = raw.win; if (raw.dock) cfg.dock = raw.dock; } catch (e) {}
    var st = document.createElement('style'); document.head.appendChild(st);
    function apply() {
      var w = cfg.win / 100, d = cfg.dock / 100;
      st.textContent = '.panel{zoom:' + w + ';max-width:calc(100vw / ' + w + ' - 12px) !important;max-height:calc(100vh / ' + w + ' - 12px) !important}' + '.dock{zoom:' + d + '}#nbar{zoom:' + d + '}';
    }
    function save() { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) {} }
    apply();
    var menu = $('mDbg') && $('mDbg').parentNode; if (!menu) return;
    var box = document.createElement('div'); box.className = 'crow'; box.style.cssText = 'margin-top:8px;flex-direction:column;align-items:stretch;gap:6px';
    box.innerHTML = '<div class="note" style="margin:0"><b>Интерфейс</b> (запоминается на этом устройстве)</div>' +
      '<label class="note" style="margin:0;display:flex;gap:8px;align-items:center">Окна и шрифт <input type="range" id="uiWin" min="55" max="140" step="5" style="flex:1"><b id="uiWinV" style="min-width:42px;text-align:right"></b></label>' +
      '<label class="note" style="margin:0;display:flex;gap:8px;align-items:center">Нижняя панель <input type="range" id="uiDock" min="50" max="150" step="5" style="flex:1"><b id="uiDockV" style="min-width:42px;text-align:right"></b></label>' +
      '<label class="note" style="margin:0;display:flex;gap:8px;align-items:center"><input type="checkbox" id="uiJoinNotify"> Уведомления о входе игроков</label>' +
      '<button class="btn sm" type="button" id="uiReset">Сбросить размеры</button>';
    menu.parentNode.insertBefore(box, menu.nextSibling);
    function sync() { $('uiWin').value = cfg.win; $('uiDock').value = cfg.dock; $('uiWinV').textContent = cfg.win + '%'; $('uiDockV').textContent = cfg.dock + '%'; try { $('uiJoinNotify').checked = localStorage.getItem('sunset-join-notify') !== '0'; } catch (e) { $('uiJoinNotify').checked = true; } }
    $('uiJoinNotify').addEventListener('change', function () { try { localStorage.setItem('sunset-join-notify', this.checked ? '1' : '0'); } catch (e) {} });
    $('uiWin').addEventListener('input', function () { cfg.win = +this.value; apply(); save(); sync(); });
    $('uiDock').addEventListener('input', function () { cfg.dock = +this.value; apply(); save(); sync(); });
    $('uiReset').addEventListener('click', function () { cfg.win = smallScr ? 90 : 100; cfg.dock = 100; apply(); save(); sync(); });
    sync();
    var ab = $('b-auto'), ah = document.createElement('button'); ah.className = 'btn'; ah.type = 'button'; ah.id = 'b-ahit'; ah.title = 'Автоматически бить ближайших мобов обычной атакой';
    if (ab) ab.parentNode.insertBefore(ah, ab); ah.addEventListener('click', function () { sfxInit(); ahitToggle(); }); ahitSync();
    var rr = document.createElement('div'); rr.className = 'crow'; rr.style.cssText = 'margin-top:8px;flex-wrap:wrap;gap:4px;justify-content:center;align-items:center';
    rr.innerHTML = '<span style="font-size:13px;margin-right:4px">Дальность автоудара:</span>' + [[5, '5 м'], [10, '10 м'], [30, '30 м'], [9999, 'Вся карта']].map(function (a) { return '<button type="button" class="btn sm" data-ahr="' + a[0] + '">' + a[1] + '</button>'; }).join('');
    function ahrSync() { rr.querySelectorAll('[data-ahr]').forEach(function (x) { x.classList.toggle('go', +x.getAttribute('data-ahr') === ahR); }); ahitSync(); }
    rr.addEventListener('click', function (e) { var x = e.target.closest('[data-ahr]'); if (!x) return; ahR = +x.getAttribute('data-ahr'); try { localStorage.setItem(AH_RK, String(ahR)); } catch (er) {} ahrSync(); });
    ahrSync();
    var kb = document.createElement('div'); kb.className = 'crow'; kb.style.cssText = 'margin-top:8px;flex-direction:column;align-items:stretch;gap:4px';
    kb.innerHTML = '<button class="btn sm" type="button" id="kbToggle">Клавиши: настроить ▸</button><div id="kbList" hidden></div>';
    box.parentNode.insertBefore(kb, box.nextSibling); kb.parentNode.insertBefore(rr, kb.nextSibling);
    var listen = null;
    function kbSave() { try { localStorage.setItem(KB_KEY, JSON.stringify(KB)); } catch (e) {} }
    function kbHints() { var m = { 'b-char': 'inv', 'b-loot': 'loot', 'b-skills': 'skills', 'b-pets': 'pets' }; for (var id in m) { var el = $(id), k = el && el.querySelector('kbd'); if (k) k.textContent = kbName(KB[m[id]]); } }
    function kbRender() {
      var h = ''; KB_DEF.forEach(function (d) { h += '<div style="display:flex;gap:8px;align-items:center;justify-content:space-between;margin:3px 0"><span class="note" style="margin:0">' + d[1] + '</span><button class="btn sm' + (listen === d[0] ? ' go' : '') + '" type="button" data-kb="' + d[0] + '" style="min-width:96px">' + (listen === d[0] ? 'нажми клавишу…' : kbName(KB[d[0]])) + '</button></div>'; });
      h += '<div class="note" style="margin:4px 0">Умения 1–0, Esc и стрелки камеры не меняются. Esc во время выбора — отмена.</div><button class="btn sm" type="button" id="kbReset">Вернуть клавиши по умолчанию</button>';
      $('kbList').innerHTML = h; kbHints();
    }
    $('kbToggle').addEventListener('click', function () { var l = $('kbList'); l.hidden = !l.hidden; this.textContent = l.hidden ? 'Клавиши: настроить ▸' : 'Клавиши: настроить ▾'; listen = null; kbRender(); });
    $('kbList').addEventListener('click', function (e) {
      if (e.target.id === 'kbReset') { KB_DEF.forEach(function (d) { KB[d[0]] = d[2]; }); kbSave(); listen = null; kbRender(); return; }
      var b = e.target.closest('[data-kb]'); if (!b) return; listen = b.getAttribute('data-kb'); kbRender();
    });
    window.addEventListener('keydown', function (e) {
      if (!listen) return; e.preventDefault(); e.stopImmediatePropagation();
      if (e.code === 'Escape') { listen = null; kbRender(); return; }
      if (/^Digit/.test(e.code) || /^Arrow/.test(e.code) || /^(Shift|Control|Alt|Meta)/.test(e.code)) { toast('Эту клавишу занять нельзя', '#e07a6a'); return; }
      KB_DEF.forEach(function (d) { if (KB[d[0]] === e.code && d[0] !== listen) KB[d[0]] = ''; });
      KB[listen] = e.code; kbSave(); listen = null; kbRender();
    }, true);
    kbHints();
    uiSetScale = function (w, d) { cfg.win = w; cfg.dock = d; apply(); save(); sync(); };
    window.__ui = cfg;
  })();
  var AP_KEY = 'sunset-ap-v1', AP_LBL = { chests: 'Собрать сундуки', loot: 'Подобрать весь лут', pets: 'Приручить всех питомцев на карте', kill: 'Убить всех мобов на карте', boss: 'Призвать и убить босса', next: 'Войти в портал (следующий уровень)', books: 'Изучить книги и продать лишние', gate: 'Кровавые врата: зайти и пройти арену' };
  /* порядок для новичка: питомцы, сундуки, лут, книги (надеваем и расставляем навыки автоматически), потом бой, врата, босс, портал */
  function apDefSteps() { return [{ id: 'pets', on: true }, { id: 'chests', on: true }, { id: 'loot', on: true }, { id: 'books', on: true }, { id: 'kill', on: true }, { id: 'gate', on: true }, { id: 'boss', on: true }, { id: 'loot', on: true }, { id: 'next', on: true }]; }
  var AP = { da: 0, gw: 30, cs: [1, 1, 1, 1, 1], on: false, loop: true, near: true, def: true, steps: apDefSteps() };
  var apIdx = 0, apT = 0, apDepth = -1, apPause = 0, apIdle = false, apWait = 0;
  (function () {
    try {
      var sv = JSON.parse(localStorage.getItem(AP_KEY) || 'null');
      if (sv) { AP.on = false; AP.loop = sv.loop !== false; AP.near = sv.near !== false; AP.da = sv.da ? 1 : 0; AP.def = sv.def !== false; if (sv.cs && sv.cs.length === 5) AP.cs = sv.cs.map(function (x) { return x ? 1 : 0; }); if (sv.steps && sv.steps.length) { var out = []; sv.steps.forEach(function (x) { if (AP_LBL[x.id] && out.length < 24) out.push({ id: x.id, on: !!x.on }); }); if (out.length) { if (!out.some(function (x) { return x.id === 'gate'; })) { var ci = -1; out.forEach(function (x, q) { if (x.id === 'chests') ci = q; }); out.splice(ci + 1, 0, { id: 'gate', on: true }); } var sig = out.map(function (x) { return x.id + (x.on ? 1 : 0); }).join(','); AP.steps = sig === 'kill1,loot1,books1,chests1,gate1,pets0,boss1,loot1,next1' ? apDefSteps() : out; } } if (sv && [10, 30, 100, 1000].indexOf(sv.gw) >= 0) AP.gw = sv.gw; }
    } catch (e) {}
  })();
  function apSave() { try { localStorage.setItem(AP_KEY, JSON.stringify({ da: AP.da, loop: AP.loop, near: AP.near, def: AP.def, cs: AP.cs, gw: AP.gw, steps: AP.steps })); } catch (e) {} }
  /* v250: local trial and rewarded-ad time; purchases require server confirmation. */
  var AUTO_TIME_KEY = 'sunset-auto-time-v250', AUTO_TRIAL = 30 * 60, AUTO_AD = 15 * 60;
  var autoTime = { left: AUTO_TRIAL, day: '', ads: 0 };
  try { var savedAutoTime = JSON.parse(localStorage.getItem(AUTO_TIME_KEY) || 'null'); if (savedAutoTime && typeof savedAutoTime.left === 'number' && isFinite(savedAutoTime.left)) autoTime = { left: Math.max(0, Math.min(24 * 3600, savedAutoTime.left)), day: String(savedAutoTime.day || ''), ads: Math.max(0, savedAutoTime.ads | 0) }; } catch (e) {}
  function autoTimeSave() { try { localStorage.setItem(AUTO_TIME_KEY, JSON.stringify(autoTime)); } catch (e) {} }
  function autoEntitled() { return autoTime.left > 0; }
  function autoTimeText() { var n = Math.ceil(autoTime.left); return Math.floor(n / 60) + ' мин ' + ('0' + n % 60).slice(-2) + ' с'; }
  function autoAllowed() { if (autoEntitled()) return true; toast('Бесплатное время автобоя закончилось. Можно играть вручную или посмотреть рекламу за 15 минут.', '#ffd58a'); var p = $('apPop'); if (p) { p.hidden = false; apRender(); } return false; }
  function stopAutoExpired() { var wasOn = AP.on || S.autoM || autoHit; AP.on = false; S.autoM = false; autoHit = false; try { localStorage.setItem(AH_KEY, '0'); } catch (e) {} ahitSync(); apSync(); renderSkillBar(); if (wasOn) toast('Время автобоя закончилось. Играйте вручную или получите ещё 15 минут за рекламу.', '#ffd58a'); }
  var autoClock = Date.now(), autoSaveClock = autoClock;
  setInterval(function () { var now = Date.now(), dt = Math.min(2, Math.max(0, (now - autoClock) / 1000)); autoClock = now; if ((AP.on || S.autoM || autoHit) && !S.paused && !S.dead && document.visibilityState === 'visible' && autoTime.left > 0) { autoTime.left = Math.max(0, autoTime.left - dt); if (autoTime.left === 0) stopAutoExpired(); } if (now - autoSaveClock > 5000) { autoSaveClock = now; autoTimeSave(); } var readout = $('autoTimeReadout'); if (readout) readout.textContent = autoTimeText(); }, 1000);
  window.addEventListener('pagehide', autoTimeSave);
  function autoReward() { var day = new Date().toISOString().slice(0, 10); if (autoTime.day !== day) { autoTime.day = day; autoTime.ads = 0; } if (autoTime.ads >= 3) { toast('Сегодня уже получены все 3 награды за рекламу', '#ffd58a'); return; } if (!window.__sunsetRewardAd) { toast('Реклама за автобой доступна только внутри ВК', '#ffd58a'); return; } window.__sunsetRewardAd(function () { autoTime.left += AUTO_AD; autoTime.ads++; autoTimeSave(); toast('Добавлено 15 минут автобоя. Осталось ' + autoTimeText(), '#9be08a'); apRender(); }); }
  var apSmall = window.matchMedia && window.matchMedia('(max-height: 520px), (max-width: 700px)').matches;
  function apSync() { var b = $('b-apl'); if (b) { b.textContent = (apSmall ? 'Прох.: ' : 'Прохождение: ') + (AP.on ? 'вкл' : 'выкл'); b.classList.toggle('go', AP.on); } if (!$('apPop').hidden) apRender(); }
  function apToggle() { if (!AP.on && !autoAllowed()) return; AP.on = !AP.on; apIdx = 0; apT = 0; apIdle = false; if (AP.on) { S.autoM = true; autoHit = true; ahitSync(); autoAllT = 0; } else { S.autoM = false; autoHit = false; ahitSync(); } try { localStorage.setItem(AH_KEY, autoHit ? '1' : '0'); } catch (e) {} saveDirty = true; renderSkillBar(); apSync(); toast('Авто-прохождение: ' + (AP.on ? 'включено' : 'выключено'), AP.on ? '#9be08a' : '#c9b79a'); }
  var bagHintT = 0;
  function bagFullHint() { var n = performance.now(); if (n - bagHintT < 15000) return; bagHintT = n; toast('<b>Нет места в рюкзаке</b> — проверь инвентарь', '#ff9a6a'); }
  function bagFull(d) {
    if (S.bag.length < S.bagMax || S.autoM) return false;
    var it = d && d.item, p = S.invAuto;
    if (!it || it.lock) return true;
    if (it.gold) return false;
    if (!p.configured && (it.slot === 'bagup' || (it.slotBook && S.slotMax >= 40))) return false;
    if (!p.on) return true;
    return !(autoSellExtra(it,p) || (p.books && canLearnBook(it)) ||
      (p.slotbooks && it.slotBook && S.slotMax < 40) ||
      (p.bagup && it.slot === 'bagup' && S.bagMax < BAG_CAP) || gearFits(it));
  }
  function apDefend() {
    if (!AP.def) return false;
    var best = null, bd = 1e9, i, g, d, hit = S.sinceHit < 2;
    for (i = 0; i < goblins.length; i++) { g = goblins[i]; if (g.dead || g.isHut) continue; d = Math.hypot(g.x - player.x, g.z - player.z); if (((g.state === 'chase' && d < 9) || (hit && d < 12)) && d < bd) { bd = d; best = g; } }
    if (!best) return false;
    if (!player.target || player.target.dead) player.target = best;
    player.pending = null; return true;
  }
  var nearT = 0;
  function apNearPick(dt) {
    nearT -= dt; if (nearT > 0) return; nearT = 0.8;
    for (var i = 0; i < drops.length; i++) { var d = drops[i]; if (d.skip || d.chest) continue; if (Math.hypot(d.x - player.x, d.z - player.z) < 5) { if (bagFull(d)) { bagFullHint(); continue; } if (!tryPickup(d)) d.skip = true; } }
  }
  function apNearDrop(chest) {
    var best = null, bd = 1e9, i, d, dd;
    for (i = 0; i < drops.length; i++) { d = drops[i]; if (d.skip || !!d.chest !== chest) continue; if (chest && !AP.cs[d.rar || 0]) continue; dd = Math.hypot(d.x - player.x, d.z - player.z); if (dd < bd) { bd = dd; best = d; } }
    return best;
  }
  function apStep(id, dt) {
    var i, g, best, bd, dd;
    if (id === 'chests' || id === 'loot') {
      var d = apNearDrop(id === 'chests'); if (!d) return true;
      if (id === 'loot' && bagFull(d)) { bagFullHint(); return true; }
      if (!player.pending && !player.target) player.pending = d; return false;
    }
    if (id === 'books') { openSkillSlotBooks(); learnAllBooks(); sellJunk(false, true); return true; }
    if (id === 'kill') {
      best = null; bd = 1e9;
      for (i = 0; i < goblins.length; i++) { g = goblins[i]; if (g.dead || g.isHut || g.apSkip) continue; dd = Math.hypot(g.x - player.x, g.z - player.z); if (dd < bd) { bd = dd; best = g; } }
      if (!best) return true;
      if (!player.target && !player.pending) player.target = best; return false;
    }
    if (id === 'boss') {
      if (!LV.bossSpawned) {
        if (!altar) return true; if (altar.used) return false;
        if (!player.pending) player.pending = altar; return false;
      }
      if (LV.cleared || !LV.boss || LV.boss.dead) return true;
      if (!player.target) player.target = LV.boss; return false;
    }
    if (id === 'pets') {
      if (tame) return false;
      var wc = null; bd = 1e9;
      for (i = 0; i < wild.length; i++) { var w = wild[i]; if ((w.tries || 0) >= 6) continue; dd = Math.hypot(w.x - player.x, w.z - player.z); if (dd < bd) { bd = dd; wc = w; } }
      if (!wc) return true;
      if (wildGroup().length) { apWait = 0; tameStart(); return false; }
      if (!player.dest && !player.target && !player.pending) player.dest = { x: wc.x, z: wc.z };
      return false;
    }
    if (id === 'gate') {
      if (!GATE || typeof ARENA === 'undefined' || ARENA) return true;
      if (!GATE_SEEN && Math.hypot(GATE.x - player.x, GATE.z - player.z) < 3.2) { AP.on = false; apSync(); toast('Кровавые врата: в первый раз настрой всё сам', '#ffd36a'); if (arenaMod.hidden) gateAsk(); return false; }
      if (Math.hypot(GATE.x - player.x, GATE.z - player.z) < 3.2) { arenaMod.hidden = true; apDepth = -1; arenaEnter(AP.gw || 30); return true; }
      if (!player.dest && !player.target && !player.pending) player.dest = { x: GATE.x, z: GATE.z }; return false;
    }
    if (id === 'next') {
      if (!portal) return true; if (!portal.active) { if (apT > 25) { goblins.forEach(function (g2) { g2.apSkip = false; }); apIdx = -1; apT = 0; return true; } return false; }
      if (Math.hypot(portal.x - player.x, portal.z - player.z) < 3) { enterPortal(); return true; }
      if (!player.dest && !player.target && !player.pending) player.dest = { x: portal.x, z: portal.z }; return false;
    }
    return true;
  }
  var stX = 0, stZ = 0, stT = 0;
  function apUnstuck(dt) {
    var tg = player.target, pd = player.pending, ds = player.dest, far = false, tx, tz;
    if (tg && !tg.dead) { tx = tg.x; tz = tg.z; far = Math.hypot(tx - player.x, tz - player.z) > 12; }
    else if (pd) { tx = pd.x; tz = pd.z; far = Math.hypot(tx - player.x, tz - player.z) > 2.5; }
    else if (ds) { tx = ds.x; tz = ds.z; far = Math.hypot(tx - player.x, tz - player.z) > 3; }
    if (!far) { stT = 0; stX = player.x; stZ = player.z; return; }
    if (Math.hypot(player.x - stX, player.z - stZ) > 1.2) { stT = 0; stX = player.x; stZ = player.z; return; }
    stT += dt; if (stT < 4) return;
    stT = 0;
    if (tg && !tg.dead) tg.apSkip = true; if (pd && pd.chest !== undefined) pd.skip = true; else if (pd) pd.skip = true;
    player.target = null; player.pending = null; player.dest = null;
    for (var q = 0; q < 12; q++) { var an = Math.random() * 6.283, nx = player.x + Math.cos(an) * 7, nz = player.z + Math.sin(an) * 7; if (canStand(nx, nz)) { player.dest = { x: nx, z: nz }; break; } }
    stX = player.x; stZ = player.z;
  }
  var apArT = 0;
  function apArena(dt) {
    var A = ARENA; apArT += dt;
    if (A.state === 'done' && !A.over) {
      /* арена пройдена: сначала собираем всю добычу (сундуки и лут падают дождём), выходим не раньше чем через 60 с */
      A.apWait = (A.apWait || 0) + dt;
      var nothing = apStep('chests', dt) && apStep('loot', dt);
      if (!nothing && A.apWait < 60) { apArT = 0; return; }
    }
    if (A.state === 'done' || A.over) { if (apArT > 3) { apArT = 0; arenaMod.hidden = true; apDepth = -1; apIdx = 0; apT = 0; apIdle = false; if (!A.over) arenaExit(); } return; }
    apArT = 0;
    var tg = player.target;
    if (!tg || tg.dead) {
      var best = null, bd = 1e9, i, g, d;
      for (i = 0; i < goblins.length; i++) { g = goblins[i]; if (!g.arenaMob || g.dead || g.apSkip) continue; d = Math.hypot(g.x - player.x, g.z - player.z); if (d < bd) { bd = d; best = g; } }
      player.target = best; if (best) player.pending = null;
    }
  }
  function apTick(dt) {
    if (!AP.on || S.dead || S.paused || transitioning || !LV) return;
    if (!autoEntitled()) { stopAutoExpired(); return; }
    if (apPause > 0) { apPause -= dt; return; }
    if (ARENA) { apArena(dt); return; }
    if (GATE && !arenaMod.hidden && !GATE_SEEN) { AP.on = false; apSync(); toast('Кровавые врата: в первый раз настрой всё сам', '#ffd36a'); return; }
    if (GATE && !arenaMod.hidden) { if (AP.steps.some(function (x) { return x.id === 'gate' && x.on; })) { arenaMod.hidden = true; apDepth = -1; arenaEnter(AP.gw || 30); return; } arenaMod.hidden = true; gateCd = 60; }
    apUnstuck(dt);
    if (AP.near) apNearPick(dt);
    var curId = AP.steps[apIdx] ? AP.steps[apIdx].id : '';
    if (curId !== 'kill' && apDefend()) return;
    if (LV.depth !== apDepth) { apDepth = LV.depth; apIdx = 0; apT = 0; apIdle = false; apWait = 0; }
    if (apIdle) return;
    while (apIdx < AP.steps.length && !AP.steps[apIdx].on) apIdx++;
    if (apIdx >= AP.steps.length) {
      apIdle = true; toast('Авто-прохождение: все шаги выполнены' + (AP.loop ? ', жду следующий уровень' : ''), '#9be08a');
      return;
    }
    apT += dt; var st = AP.steps[apIdx];
    var done = apStep(st.id, dt) || apT > (st.id === 'kill' || st.id === 'boss' || st.id === 'pets' ? 400 : st.id === 'next' ? 150 : 120);
    if (done) { apIdx++; apT = 0; apWait = 0; player.dest = null; }
  }
  function apRender() {
    var h = '<div class="aphead" style="position:sticky;top:-8px;z-index:2;background:rgba(24,16,12,.97);padding:4px 0"><button type="button" class="btn' + (AP.on ? ' go' : '') + '" data-ap="run">Авто-прохождение: ' + (AP.on ? 'ВКЛ' : 'ВЫКЛ') + '</button> <button type="button" class="btn go" data-ap="all">▶ Всё сразу</button></div><div class="note" style="margin:6px 0">Автобой: <b id="autoTimeReadout">' + autoTimeText() + '</b> · пробные 30 минут расходуются только во время работы авто. <button type="button" class="btn sm" data-ap="reward">📺 +15 минут</button><br>После пробного времени игра остаётся бесплатной и проходимой вручную.</div><div class="note" style="margin:4px 0">Шаги выполняются сверху вниз: пока шаг не завершён, к следующему не переходит.</div>';
    AP.steps.forEach(function (s, i) {
      h += '<div style="display:flex;gap:4px;align-items:center;margin:3px 0"><label style="flex:1;display:flex;gap:6px;align-items:center;font-size:13px"><input type="checkbox" data-ap="on" data-i="' + i + '"' + (s.on ? ' checked' : '') + '>' + (i + 1) + '. ' + AP_LBL[s.id] + '</label>' +
        '<button type="button" class="btn sm" data-ap="up" data-i="' + i + '"' + (i ? '' : ' disabled') + '>↑</button><button type="button" class="btn sm" data-ap="dn" data-i="' + i + '"' + (i < AP.steps.length - 1 ? '' : ' disabled') + '>↓</button><button type="button" class="btn sm" data-ap="del" data-i="' + i + '" title="Убрать шаг">✕</button></div>';
    });
    var opts = ''; for (var k in AP_LBL) opts += '<option value="' + k + '">' + AP_LBL[k] + '</option>';
    h += '<div style="display:flex;gap:4px;margin-top:6px"><select id="apAddSel" style="flex:1;background:#1a120e;color:#e8dcc4;border:1px solid #8a6a3a;border-radius:6px;padding:4px">' + opts + '</select><button type="button" class="btn sm go" data-ap="add">+ Добавить шаг</button></div>';
    h += '<div style="margin-top:6px;font-size:13px">Собирать сундуки (только отмеченные):<div style="display:flex;flex-wrap:wrap;gap:4px 10px;margin-top:3px">' + CH_N.map(function (n, q) { return '<label style="display:flex;gap:4px;align-items:center"><input type="checkbox" data-apc="' + q + '"' + (AP.cs[q] ? ' checked' : '') + '>' + n.replace(' сундук', '') + '</label>'; }).join('') + '</div></div>';
    var SS = 'background:#1a120e;color:#ffd58a;border:1px solid #c03030;border-radius:8px;padding:5px 8px;font:700 14px var(--font-body);min-width:92px';
    var DL = [1, 2, 3, 5, 10, 15, 20, 30, 40, 50, 60, 70, 80, 90, 100]; if (DL.indexOf(ARENA_DIF) < 0) DL.push(ARENA_DIF); DL.sort(function (x, y) { return x - y; });
    h += '<div style="margin-top:10px;padding:10px 12px;border:1px solid #8a2a2a;border-radius:12px;background:linear-gradient(180deg,rgba(90,16,16,.35),rgba(40,10,10,.35))">' +
      '<div style="font:700 14px var(--font-body);color:#ff8a7a;margin-bottom:8px">🩸 Кровавые врата</div>' +
      '<div style="display:grid;grid-template-columns:1fr auto;gap:8px 10px;align-items:center;font-size:13px">' +
      '<div><b>🌊 Сколько волн</b><div style="font-size:11px;color:#b9a487">длина арены</div></div><select data-apg="1" style="' + SS + '">' + [10, 30, 100, 1000].map(function (v) { return '<option value="' + v + '"' + (AP.gw === v ? ' selected' : '') + '>' + v + ' волн</option>'; }).join('') + '</select>' +
      '<div><b>💀 Какая сложность</b><div style="font-size:11px;color:#b9a487">от 1 до 100: сильнее враги и лучше награда</div></div><select data-apd="1" style="' + SS + '">' + DL.map(function (v) { return '<option value="' + v + '"' + (ARENA_DIF === v ? ' selected' : '') + '>сложность ' + v + '</option>'; }).join('') + '</select></div>' +
      '<label style="display:flex;gap:6px;align-items:center;margin-top:8px;font-size:12.5px"><input type="checkbox" data-apda="1"' + (AP.da ? ' checked' : '') + '> Сложность растёт сама (победа +2, смерть −3)</label></div>';
    h += '<label style="display:flex;gap:6px;align-items:center;font-size:13px;margin-top:6px"><input type="checkbox" data-ap="near"' + (AP.near ? ' checked' : '') + '>Подбирать лут рядом по ходу дела</label>';
    h += '<label style="display:flex;gap:6px;align-items:center;font-size:13px;margin-top:4px"><input type="checkbox" data-ap="def"' + (AP.def ? ' checked' : '') + '>Защищаться, если напали (на любом шаге)</label>';
    h += '<label style="display:flex;gap:6px;align-items:center;font-size:13px;margin-top:4px"><input type="checkbox" data-ap="loop"' + (AP.loop ? ' checked' : '') + '>Повторять на каждом новом уровне</label>';
    h += '<button type="button" class="btn sm" data-ap="reset" style="margin-top:6px">Шаги по умолчанию</button>';
    $('apPop').innerHTML = h;
  }
  (function () {
    var pop = document.createElement('div'); pop.id = 'apPop'; pop.hidden = true;
    pop.style.cssText = 'position:fixed;right:10px;bottom:96px;z-index:41;width:300px;max-width:calc(100vw - 20px);max-height:calc(100vh - 120px);overflow:auto;background:rgba(24,16,12,.96);border:1px solid #8a6a3a;border-radius:10px;padding:8px;color:#e8dcc4';
    document.body.appendChild(pop);
    var ab = $('b-ahit'), b = document.createElement('button'), gb = document.createElement('button');
    b.className = 'btn'; b.type = 'button'; b.id = 'b-apl'; gb.className = 'btn'; gb.type = 'button'; gb.id = 'b-apset'; gb.textContent = '⚙ Настроить'; gb.title = 'Настроить авто-прохождение';
    if (ab) { ab.parentNode.insertBefore(b, ab); ab.parentNode.insertBefore(gb, ab); }
    b.addEventListener('click', function () { sfxInit(); if (apSmall) { pop.hidden = !pop.hidden; if (!pop.hidden) apRender(); } else apToggle(); });
    if (apSmall) gb.style.display = 'none';
    gb.addEventListener('click', function (e) { e.stopPropagation(); sfxInit(); pop.hidden = !pop.hidden; if (!pop.hidden) apRender(); });
    pop.addEventListener('change', function (e) { if (e.target.hasAttribute('data-apda')) { AP.da = e.target.checked ? 1 : 0; apSave(); return; } if (e.target.hasAttribute('data-apg')) { AP.gw = +e.target.value; apSave(); return; } if (e.target.hasAttribute('data-apd')) { ARENA_DIF = +e.target.value; try { localStorage.setItem('sunset-arena-dif', ARENA_DIF); } catch (e3) {} return; } var c = e.target.getAttribute('data-apc'); if (c !== null) { AP.cs[+c] = e.target.checked ? 1 : 0; apSave(); } });
    pop.addEventListener('click', function (e) {
      var t = e.target.closest('[data-ap]'); if (!t) return; var a = t.getAttribute('data-ap'), i = +t.getAttribute('data-i');
      if (a === 'run') apToggle();
      else if (a === 'on') { AP.steps[i].on = t.checked; apIdx = 0; apT = 0; apIdle = false; }
      else if (a === 'loop') AP.loop = t.checked;
      else if (a === 'near') AP.near = t.checked;
      else if (a === 'def') AP.def = t.checked;
      else if (a === 'del') { AP.steps.splice(i, 1); apIdx = 0; apT = 0; apIdle = false; }
      else if (a === 'add') { var sel = $('apAddSel'); if (sel && AP.steps.length < 24) AP.steps.push({ id: sel.value, on: true }); apIdle = false; }
      else if (a === 'reward') { autoReward(); apRender(); return; }
      else if (a === 'all') {
        if (!AP.on && !autoAllowed()) return;
        AP.steps = apDefSteps();
        AP.loop = true; AP.near = true; AP.def = true; apIdx = 0; apT = 0; apIdle = false;
        if (!AP.on) apToggle();
        S.autoM = true; autoHit = true; ahitSync(); saveDirty = true; toast('Авто-прохождение: все шаги включены', '#9be08a');
        try { renderSkillBar(); } catch (eB) {}
      }
      else if (a === 'reset') { AP.steps = apDefSteps(); apIdx = 0; apT = 0; apIdle = false; }
      else if (a === 'up' && i > 0) { var x = AP.steps[i]; AP.steps[i] = AP.steps[i - 1]; AP.steps[i - 1] = x; apIdx = 0; apT = 0; apIdle = false; }
      else if (a === 'dn' && i < AP.steps.length - 1) { var y = AP.steps[i]; AP.steps[i] = AP.steps[i + 1]; AP.steps[i + 1] = y; apIdx = 0; apT = 0; apIdle = false; }
      apSave(); apRender();
    });
    document.addEventListener('pointerdown', function (e) { if (!pop.hidden && !pop.contains(e.target) && e.target.id !== 'b-apset' && !(e.target.closest && e.target.closest('.wkbar,.wkrs,#nhub,#nbar'))) pop.hidden = true; });
    apSync();
  })();

// ===== interface =====
// Нижняя панель, окна, расположение интерфейса и реплики героя.
  /* ===== Новая нижняя панель: Герой · Питомцы · АВТО ⚙ · Собрать · Меню =====
     Старые кнопки и окна остаются в DOM (скрыты), панель ими управляет. */
  (function () {
    var oldTools = document.querySelector('.tools');
    if (!oldTools) return;
    var st = document.createElement('style');
    st.textContent = '.tools{display:none!important}#layQuick{display:none!important}' +
      '#nbar{display:flex;gap:8px;align-items:flex-end;justify-content:center;pointer-events:auto;flex-wrap:wrap}' +
      '#nbar .nb{position:relative;padding:11px 18px;font-size:15px;font-weight:700;border-radius:12px}' +
      '#nbar .nbA{padding:13px 30px;font-size:18px;background:rgba(30,18,12,.92);border-color:var(--accent);color:var(--accent)}' +
      '#nbar .nbA.go{background:linear-gradient(#ffae63,#ff8a3a);color:#2a1408;box-shadow:0 0 18px rgba(255,150,60,.55)}' +
      '#nbar .nbA.lk{opacity:.45}' +
      '#nbar .nbA.pulse{animation:nbp 1.4s ease-in-out infinite}' +
      '@keyframes nbp{0%,100%{box-shadow:0 0 0 0 rgba(255,150,60,.0)}50%{box-shadow:0 0 22px 4px rgba(255,150,60,.75)}}' +
      '#nbar .nbG{width:40px;height:40px;padding:0;border-radius:50%;font-size:18px}' +
      '#nbar .nbs{display:flex;gap:6px;align-items:center}' +
      '#nbar .badge{position:absolute;top:-6px;right:-4px}' +
      '#nhub{position:fixed;z-index:60;display:flex;gap:6px;flex-wrap:wrap;justify-content:center;padding:6px;background:rgba(24,16,12,.94);border:1px solid #8a6a3a;border-radius:12px;max-width:calc(100vw - 16px)}' +
      '#nhub .nt{padding:7px 14px;border-radius:999px;border:1px solid #6f5434;background:transparent;color:#cdb48c;font:600 13px var(--font-body);cursor:pointer}' +
      '#nhub .nt.on{background:var(--accent);color:#2a1408;border-color:var(--accent)}' +
      '#nBt{position:fixed;right:10px;bottom:96px;z-index:41;width:300px;max-width:calc(100vw - 20px);background:rgba(24,16,12,.96);border:1px solid #8a6a3a;border-radius:10px;padding:10px;color:#e8dcc4}' +
      '#qmini.dpt{text-decoration:underline dotted;cursor:pointer}';
    document.head.appendChild(st);

    var bar = document.createElement('div'); bar.id = 'nbar';
    bar.innerHTML = '<button class="btn nb" id="nb-hero" type="button">⚔ Герой<span class="badge" id="nb-evo" hidden>!</span></button>' +
      '<button class="btn nb" id="nb-loot" type="button">Собрать</button>' +
       '<button class="btn nb" id="nb-back" type="button" hidden>↩ Назад</button>' +
      '<button class="btn nb" id="nb-menu" type="button">☰ Меню</button>';
    oldTools.parentNode.insertBefore(bar, oldTools);
    var hub = document.createElement('div'); hub.id = 'nhub'; hub.hidden = true; document.body.appendChild(hub);

    /* окно «Бой»: автоудар и дальность */
    var bt = document.createElement('div'); bt.id = 'nBt'; bt.hidden = true; document.body.appendChild(bt);
    function btRender() {
      bt.innerHTML = '<div style="display:flex;gap:6px;align-items:center;margin-bottom:8px"><b style="flex:1">Бой</b><button class="btn sm" data-btx="1">✖</button></div>' +
        '<button type="button" class="btn' + (autoHit ? ' go' : '') + '" data-bt="hit" style="width:100%">Автоудар: ' + (autoHit ? 'ВКЛ' : 'ВЫКЛ') + '</button>' +
        '<div style="font-size:12px;color:#c9b490;margin:6px 0 10px">Герой сам бьёт ближайших врагов обычной атакой. Это работает и без авто-прохождения: можно просто стоять и драться.</div>' +
        '<div style="font-size:13px;margin-bottom:5px">Дальность автоудара:</div><div style="display:flex;gap:5px;flex-wrap:wrap">' +
        [[5, '5 м'], [10, '10 м'], [30, '30 м'], [9999, 'Вся карта']].map(function (a) { return '<button type="button" class="btn sm' + (ahR === a[0] ? ' go' : '') + '" data-bt="r' + a[0] + '">' + a[1] + '</button>'; }).join('') + '</div>';
    }
    bt.addEventListener('click', function (e) {
      var t = e.target.closest('[data-bt],[data-btx]'); if (!t) return; sfxInit();
      if (t.hasAttribute('data-btx')) { bt.hidden = true; sync(); return; }
      var k = t.getAttribute('data-bt');
      if (k === 'hit') ahitToggle();
      else if (k.charAt(0) === 'r') { ahR = +k.slice(1); try { localStorage.setItem(AH_RK, String(ahR)); } catch (er) {} ahitSync(); }
      btRender();
    });

    /* описание окон, которыми управляют вкладки */
    function artOwned() { try { return Object.keys(S.art.own || {}).length > 0; } catch (e) { return false; } }
    var WIN = {
      inv: { n: 'Инвентарь', el: 'charPanel', open: function () { openPanel('charPanel'); }, close: function () { $('charPanel').hidden = true; } },
      sk: { n: 'Навыки', el: 'skillPanel', open: function () { openPanel('skillPanel'); }, close: function () { $('skillPanel').hidden = true; } },
      pets: { n: 'Питомцы', el: 'petPanel', open: function () { openPanel('petPanel'); }, close: function () { $('petPanel').hidden = true; } },
      art: { n: 'Артефакты', el: 'artPop', open: function () { $('b-art').click(); }, close: function () { $('artPop').hidden = true; }, show: artOwned },
      look: { n: 'Облики', el: 'lookWin', open: function () { $('b-look').click(); }, close: function () { var x = $('lookWin').querySelector('[data-lkx]'); if (x) x.click(); else $('lookWin').hidden = true; } },
      buff: { n: 'Баффы', el: 'bfPop', open: function () { $('b-buff').click(); }, close: function () { $('bfPop').hidden = true; } },
      ap: { n: 'Прохождение', el: 'apPop', open: function () { $('b-apset').click(); }, close: function () { $('apPop').hidden = true; } },
      bt: { n: 'Бой', el: 'nBt', open: function () { btRender(); bt.hidden = false; }, close: function () { bt.hidden = true; } },
      am: { n: 'Управление героем', el: 'autoPop', open: function () { $('b-auto').click(); }, close: function () { $('autoPop').hidden = true; } }
    };
    var HUBS = { hero: ['inv', 'sk', 'pets', 'art', 'look', 'buff'], auto: ['ap', 'bt', 'am'] };
    var cur = null, lastTab = { hero: 'inv', auto: 'ap' };
    function isOpen(k) { var e = $(WIN[k].el); return e && !e.hidden; }
    function closeHub(h) { HUBS[h].forEach(function (k) { if (isOpen(k)) WIN[k].close(); }); }
    function place() { if (hub.hidden) return; hub.style.top = '6px'; hub.style.bottom = 'auto'; hub.style.left = Math.max(8, (innerWidth - hub.offsetWidth) / 2) + 'px'; }
    function renderHub() {
      if (!cur) { hub.hidden = true; hub._h = ''; return; }
      var html = HUBS[cur].filter(function (k) { return !WIN[k].show || WIN[k].show() || isOpen(k); }).map(function (k) { return '<button type="button" class="nt' + (isOpen(k) ? ' on' : '') + '" data-nt="' + k + '">' + WIN[k].n + '</button>'; }).join('');
      if (hub._h !== html) { hub._h = html; hub.innerHTML = html; }
      hub.hidden = false; place();
    }
    function openTab(h, k) { HUBS[h].forEach(function (x) { if (x !== k && isOpen(x)) WIN[x].close(); }); if (!isOpen(k)) WIN[k].open(); lastTab[h] = k; cur = h; renderHub(); }
    function toggleHub(h) {
      if (cur === h && HUBS[h].some(isOpen)) { closeHub(h); cur = null; renderHub(); return; }
      if (cur && cur !== h) closeHub(cur);
      if (h === 'hero') closePanelsExceptNone();
      openTab(h, lastTab[h]);
    }
    function closePanelsExceptNone() { try { $('petPanel').hidden = true; } catch (e) {} }
    hub.addEventListener('click', function (e) {
      var t = e.target.closest('[data-nt]'); if (!t) return; sfxInit();
      var k = t.getAttribute('data-nt'), h = cur;
      if (isOpen(k)) { WIN[k].close(); cur = null; renderHub(); return; }
      openTab(h, k);
    });
    /* чтобы вкладка не терялась, если окно закрыли крестиком */
    function sync() {
      var any = cur && HUBS[cur].some(isOpen);
      if (cur && !any) { cur = null; }
      if (cur || !hub.hidden) renderHub();
      var a = $('nb-auto'); if (a) { a.classList.toggle('go', !!AP.on); a.textContent = AP.on ? '■ АВТО: ВКЛ' : '▶ АВТО'; a.classList.toggle('pulse', !AP.on && (!nbSeen || !!(LV && LV.arena)) && !(window.tutLock && window.tutLock())); a.classList.toggle('lk', !!(window.tutLock && window.tutLock() && !AP.on)); }
      var backBtn = $('nb-back'), previous = LV && GAME_MODE !== 'travel' && !LV.arena ? expeditionState().back : 0;
      if (backBtn) backBtn.hidden = true;
      var evo = $('evoBadge'), nb = $('nb-evo'); if (evo && nb) nb.hidden = evo.hidden;
    }
    var firstAuto = false; try { firstAuto = localStorage.getItem('sunset-auto-first') === '1'; } catch (e) {}
    var nbSeen = false; try { nbSeen = localStorage.getItem('sunset-auto-seen') === '1'; } catch (e) {}
    $('nb-hero').addEventListener('click', function () { sfxInit(); toggleHub('hero'); });
    $('nb-loot').addEventListener('click', function () { sfxInit(); collectNearby(); });
    $('nb-back').addEventListener('click', function () { if (!LV || S.dead || S.paused || transitioning || GAME_MODE === 'travel') return; var d = expeditionState().back; if (d && d !== LV.depth) { sfxInit(); goDepth(d); } });
    $('nb-menu').addEventListener('click', function () { sfxInit(); showMenu(true); });
    var qm = $('qmini'); if (qm) { qm.classList.add('dpt'); qm.title = 'Выбор глубины'; qm.addEventListener('click', function (e) { if (RELEASE && !DEVON) return; e.stopPropagation(); sfxInit(); $('b-lvl').click(); }); }
    $('mFull').addEventListener('click', function () { var f = $('b-full'); if (f) f.click(); });
    $('mDepth').addEventListener('click', function () { showMenu(false); if ($('lvPop').hidden) $('b-lvl').click(); });
    $('mLay').addEventListener('click', function () { showMenu(false); var q = $('layQuick'); if (q) q.click(); });
    window.addEventListener('resize', place);
    setInterval(sync, 300);
    sync();
  })();
  /* ===== v261: одно сообщение при создании героя ===== */
  (function () {
    var KEY = 'sunset-tut-v1';
    var st = { done: false, started: false };
    try {
      var old = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (old) { st.done = !!old.done; st.started = !!old.started; }
      /* Уже созданный герой не получает новое вводное окно после обновления. */
      if (localStorage.getItem(SAVE_KEY)) { st.done = true; st.started = true; }
    } catch (e) {}
    function save() {
      try { localStorage.setItem(KEY, JSON.stringify({ v: 4, i: 0, done: st.done, started: st.started, why: 'brief' })); } catch (e) {}
    }
    if (st.done) save();

    /* Начальный сундук с вещью и книгой остаётся доступен без обязательного задания. */
    var CHEST_KEY = 'sunset-starter-chest-v261', starterPending = false, starterChest = null;
    try { starterPending = localStorage.getItem(CHEST_KEY) === '1'; } catch (e) {}
    function ensureStarterChest() {
      if (starterChest && drops.indexOf(starterChest) >= 0) return;
      if (!LV || LV.arena || (GAME_MODE === 'travel' && !LV.world)) return;
      var a0 = typeof theta === 'number' ? theta : 0;
      for (var k = 0; k < 40; k++) {
        var a = a0 + (k % 2 ? 1 : -1) * Math.floor(k / 2) * .35;
        var r = 7 + k % 3, x = player.x + Math.sin(a) * r, z = player.z + Math.cos(a) * r;
        if (!canStand(x, z) || hAt0(x, z) <= P.walkMin + .3 || obsBlocked(x, z, 1.2) || slopeAt(x, z) > .6) continue;
        if (P.altar && Math.hypot(x - P.altar.x, z - P.altar.z) < 14) continue;
        try { starterChest = spawnChest(x, z, 0); if (starterChest) { starterChest.tut = true; return; } } catch (e) {}
      }
    }
    window.tutChestOpen = function (d) {
      try { addRing(d.x, d.y, d.z, 0x9be08a, 2.4, .6); sfx('level'); } catch (e) {}
      var po = S.pickOff; S.pickOff = {};
      try {
        spawnDrop(d.x + .9, d.z + .3, genItem('armor', dropPower(LV.depth, 3) + 1, { tier: 2, minAff: 1 }));
        spawnDrop(d.x - .9, d.z - .3, skMakeBook(LV.depth, 1, 0));
        spawnGoldDrop(d.x, d.z, 60);
        S.tele.chests[0]++;
        toast('Сундук открыт: <b>1 вещь и 1 книга навыка</b>', '#9be08a');
      } catch (e) {}
      S.pickOff = po; starterPending = false;
      try { localStorage.removeItem(CHEST_KEY); } catch (e) {}
      removeDrop(d);
    };

    var style = document.createElement('style');
    style.textContent =
      '#tutBrief{position:fixed;inset:0;z-index:180;display:grid;place-items:center;padding:16px;box-sizing:border-box;background:rgba(9,7,9,.78);color:#f5e5ce}' +
      '#tutBrief[hidden]{display:none}' +
      '#tutBrief .briefBox{width:min(100%,520px);max-height:calc(100vh - 32px);overflow:auto;box-sizing:border-box;padding:26px 30px 24px;background:linear-gradient(145deg,#2c1a17,#130d0d 75%);border:1px solid #bb8846;border-radius:16px;box-shadow:0 20px 70px #000d, inset 0 0 0 1px #5d3823;text-align:center}' +
      '#tutBrief .briefMark{color:#edaf60;font-size:12px;letter-spacing:.28em;text-transform:uppercase}' +
      '#tutBrief h2{margin:8px 0 16px;color:#ffdc9b;font:700 clamp(23px,5vw,32px) Georgia,serif}' +
      '#tutBrief p{margin:0 0 13px;font-size:16px;line-height:1.55;text-wrap:pretty}' +
      '#tutBrief button{display:block;min-width:190px;min-height:44px;margin:22px auto 0;padding:10px 24px;border:1px solid #ffca75;border-radius:9px;background:linear-gradient(#ffbd6b,#c76d32);box-shadow:inset 0 1px #ffe0aa,0 5px 16px #0008;color:#281307;font:700 16px var(--font-body);cursor:pointer}' +
      '#tutBrief button:hover,#tutBrief button:focus-visible{filter:brightness(1.12);outline:2px solid #ffe4a0;outline-offset:3px}' +
      '@media(max-width:600px){#tutBrief .briefBox{padding:20px 18px}#tutBrief p{font-size:14px;line-height:1.45}#tutBrief button{margin-top:16px}}';
    document.head.appendChild(style);
    var card = document.createElement('div');
    card.id = 'tutBrief';
    card.hidden = true;
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', 'tutBriefTitle');
    card.innerHTML = '<div class="briefBox"><div class="briefMark">Первые шаги</div><h2 id="tutBriefTitle">Перед выходом в путь</h2>' +
      '<p>Сначала осмотрись. Собирай сундуки и надевай снаряжение. Приручай и призывай питомцев.</p>' +
      '<p>Книги открывают и усиливают навыки — изучи их и поставь навыки в ячейки.</p>' +
      '<p>Улучшай вещи и умения, прежде чем идти к сильным врагам.</p>' +
      '<button type="button">Понятно</button></div>';
    document.body.appendChild(card);
    var openNow = false, autoOpen = false, wasPaused = false;
    function show(manual) {
      if (openNow) return;
      openNow = true; autoOpen = !manual;
      if (!manual) { st.started = true; save(); }
      wasPaused = !!S.paused; S.paused = true;
      card.hidden = false;
      card.querySelector('button').focus();
    }
    function close() {
      if (!openNow) return;
      card.hidden = true; openNow = false;
      if (autoOpen) { st.done = true; st.started = true; save(); }
      S.paused = wasPaused;
      autoOpen = false;
    }
    card.querySelector('button').addEventListener('click', close);
    document.addEventListener('keydown', function (e) {
      if (!openNow || e.key !== 'Escape') return;
      e.preventDefault(); e.stopImmediatePropagation(); close();
    }, true);
    window.tutLock = function () { return false; };
    window.tutManual = window.tutLock;
    window.tutLeft = function () { return 0; };
    window.tutBook = function () { return false; };
    window.tutIsDone = function () { return !!st.done; };

    var mt = $('mTut');
    if (mt) mt.addEventListener('click', function () { showMenu(false); show(true); });
    document.addEventListener('click', function (e) {
      if (!e.target.closest || !e.target.closest('#cGo')) return;
      st.done = false; st.started = false; save();
      starterChest = null; starterPending = true;
      try { localStorage.setItem(CHEST_KEY, '1'); } catch (e) {}
    }, true);
    setInterval(function () {
      if (starterPending && st.done && !S.paused) ensureStarterChest();
      if (openNow || st.done || S.paused || S.dead) return;
      var welcome = $('welcome'), create = $('create'), menu = $('menu');
      if (!welcome.hidden || !create.hidden || !menu.hidden || document.body.classList.contains('creating')) return;
      if (!S.cls && !S.hname) return;
      show(false);
    }, 250);

    /* Полный сброс по-прежнему удаляет сохранение героя и отметку о памятке. */
    var mw = $('mWipe'), wipeT = null;
    if (mw) mw.addEventListener('click', function () {
      if (!wipeT) { mw.textContent = 'Точно стереть всё? Нажми ещё раз'; wipeT = setTimeout(function () { wipeT = null; mw.textContent = 'Стереть всё сохранение'; }, 4000); return; }
      clearTimeout(wipeT);
      try { var keys = [], i; for (i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf('sunset') === 0 && k.indexOf('preview') >= 0) keys.push(k); } keys.forEach(function (k) { localStorage.removeItem(k); }); } catch (e) {}
      try { window.onbeforeunload = null; Storage.prototype.setItem = function () {}; } catch (e) {}
      hardReload('Сохранение стёрто.');
    });
  })();
  var layEnter = null, uiSetScale, layPreset = null;
  (function () {
    var LK = 'sunset-layout-v1', L = {}, editing = false, sel = '', drag = null;
    var hasSaved = false; try { var rawL = localStorage.getItem(LK); hasSaved = !!rawL; L = JSON.parse(rawL || '{}') || {}; } catch (e) {}
    var PC_PRESET = { toasts: { x: 720, y: 765, s: 1.15 }, targetbar: { x: 0, y: 0, s: 1 }, petRide: { x: -198, y: -40, s: 1 }, petTame: { x: 116, y: -88, s: 1 }, 'b-char': { x: 800, y: -407, s: 0.93 }, 'b-skills': { x: 509, y: -375, s: 1 }, 'b-pets': { x: 422, y: -344, s: 1 }, 'b-auto': { x: 470, y: -141, s: 1 }, 'b-apl': { x: 710, y: -91, s: 1 }, 'b-apset': { x: 705, y: -90, s: 1 }, 'b-menu': { x: -111, y: 64, s: 1 }, 'b-full': { x: -169, y: 100, s: 1.05 }, 'b-lvl': { x: 377, y: 79, s: 1 }, 'b-ahit': { x: 547, y: 110, s: 1 }, 'b-home': { x: 1140, y: 110, s: 1 }, 'b-loot': { x: 434, y: -116, s: 1 }, quest: { x: -71, y: -14, s: 1 }, light: { x: 270, y: -808, s: 1.18 }, skTop: { x: 66, y: 9, s: 1.15 }, skLeft: { x: 110, y: -245, s: 1.14 }, skRight: { x: -241, y: -247, s: 1.03 }, mini: { x: 29, y: -34, s: 0.82 }, btns: { x: -397, y: 8, s: 1.15 }, hp: { x: 93, y: 5, s: 0.72 }, mp: { x: -94, y: 4, s: 0.7 }, skills: { x: 2, y: -28, s: 0.8 } };
    /* v232: на новом ПК ставим крупный компактный пресет и сохраняем как базовый */
    if (!hasSaved && window.matchMedia && window.matchMedia('(pointer: fine)').matches) { L = JSON.parse(JSON.stringify(PC_PRESET)); try { localStorage.setItem(LK, JSON.stringify(L)); } catch (eP) {} }
    /* Перенос старой раскладки: прежний сдвиг прятал здоровье врага за краем узкого окна. */
    if (L.targetbar && L.targetbar.x === -479 && L.targetbar.y === -541 && L.targetbar.s === 1.15) { delete L.targetbar; try { localStorage.setItem(LK, JSON.stringify(L)); } catch (eL) {} }
    var PH_OLD_PRESET = { hp: { x: 6, y: 4, s: 0.7 }, mp: { x: -6, y: 4, s: 0.7 }, skills: { x: 0, y: 6, s: 0.82 }, btns: { x: 0, y: 14, s: 0.72 }, light: { x: -6, y: -4, s: 0.8 }, skTop: { x: 0, y: -26, s: 0.78 }, skLeft: { x: -4, y: 0, s: 0.72 }, skRight: { x: 4, y: 0, s: 0.72 }, mini: { x: 0, y: 0, s: 0.8 }, map: { x: 0, y: 0, s: 0.8 }, quest: { x: 0, y: 0, s: 0.85 } };
    var PH_PRESET = {};
    /* v231: если сохранена старая раскладка телефона без ручных правок, переходим на новую (компактная база без доп. масштабов) */
    if (hasSaved && JSON.stringify(L) === JSON.stringify(PH_OLD_PRESET)) { L = {}; try { localStorage.setItem(LK, '{}'); } catch (eM) {} }
    var tg = $('b-char') && $('b-char').parentNode, tools = tg && tg.parentNode, seg = tools && tools.firstElementChild;
    var T = [
      ['hp', 'Здоровье', function () { return document.querySelector('.orb.hp'); }],
      ['mp', 'Мана', function () { return document.querySelector('.orb.mp'); }],
      ['skills', 'Панель умений', function () { return document.querySelector('.dock .mid'); }],
      ['btns', 'Кнопки внизу', function () { return tg; }, true],
      ['light', 'Закат / Ночь', function () { return seg && seg.parentNode === tools ? seg : null; }],
      ['skTop', 'Верхняя панель умений', function () { return $('skTop'); }],
      ['skLeft', 'Левая панель умений', function () { return $('skLeft'); }],
      ['skRight', 'Правая панель умений', function () { return $('skRight'); }],
      ['nbar', 'Нижняя панель (все кнопки)', function () { return $('nbar'); }],
      ['mini', 'Блок справа сверху', function () { return document.querySelector('.hud .tr'); }, true],
      ['player', 'Музыка: пауза и трек', function () { return document.querySelector('.hud .tr .player'); }],
      ['stats', 'FPS', function () { return document.querySelector('.hud .tr .stats'); }],
      ['layQuick', 'Кнопка 🎛', function () { return $('layQuick'); }],
      ['toasts', 'Окно оповещений', function () { return $('toasts'); }],
      ['targetbar', 'Здоровье врага', function () { return $('targetbar'); }],
      ['petRide', 'Кнопка «Оседлать»', function () { return $('petRide'); }],
      ['petTame', 'Кнопка «Приручить»', function () { return $('petTame'); }],
      ['quest', 'Заголовок и задачи', function () { return document.querySelector('.hud .title'); }]
    ];
    [['nb-hero', 'Герой'], ['nb-auto', 'АВТО'], ['nb-ags', 'Настройки авто'], ['nb-loot', 'Собрать'], ['nb-menu', 'Меню'], ['b-char', 'Инвентарь'], ['b-loot', 'Собрать'], ['b-skills', 'Навыки'], ['b-pets', 'Питомцы'], ['b-auto', 'Авто'], ['b-ahit', 'Удар'], ['b-buff', 'Баффы'], ['b-art', 'Артефакты'], ['b-look', 'Облик'], ['b-apl', 'Прохождение'], ['b-apset', 'Настроить прохождение'], ['b-lvl', 'Уровень'], ['b-menu', 'Меню'], ['b-full', 'На весь экран']].forEach(function (q) {
      T.push([q[0], 'Кнопка «' + q[1] + '»', function () { return $(q[0]); }]);
    });
    function el(id) { for (var i = 0; i < T.length; i++) if (T[i][0] === id) return T[i][2](); return null; }
    function apply(id) { var e = el(id); if (!e) return; var o = L[id]; if (!o) { e.style.translate = ''; e.style.scale = ''; e.style.opacity = ''; return; } e.style.translate = (o.x || 0) + 'px ' + (o.y || 0) + 'px'; e.style.scale = o.s && o.s !== 1 ? o.s : ''; e.style.opacity = o.o != null && o.o < 1 ? o.o : ''; }
    function applyAll() { T.forEach(function (t) { apply(t[0]); }); }
    function save() { try { localStorage.setItem(LK, JSON.stringify(L)); } catch (e) {} }
    var DK = 'sunset-dups-v1', DUPS = null;
    try { DUPS = JSON.parse(localStorage.getItem(DK)); } catch (e) {}
    if (!Array.isArray(DUPS)) { DUPS = [{ id: 'dupA', src: 'b-full' }]; if (!L.dupA) L.dupA = { x: 0, y: 0, s: 1 }; }
    function saveDups() { try { localStorage.setItem(DK, JSON.stringify(DUPS)); } catch (e) {} }
    function srcName(id) { for (var i = 0; i < T.length; i++) if (T[i][0] === id) return T[i][1]; return id; }
    function makeDup(d) {
      var src = $(d.src); if (!src) return;
      var b = document.createElement('button'); b.type = 'button'; b.className = 'btn lay-dup'; b.id = d.id;
      b.style.cssText = 'position:fixed;right:58px;top:212px;z-index:40;padding:5px 9px;font-size:12px;border-radius:5px;pointer-events:auto';
      function sync() { b.innerHTML = src.innerHTML.replace(/ id="[^"]*"/g, ''); b.setAttribute('aria-label', src.getAttribute('aria-label') || ''); }
      sync(); try { new MutationObserver(sync).observe(src, { childList: true, subtree: true, characterData: true }); } catch (e) {}
      b.addEventListener('click', function () { src.click(); });
      document.body.appendChild(b);
      T.push([d.id, 'Копия «' + srcName(d.src).replace(/^Кнопка «|»$/g, '') + '»', function () { return b; }, false, d.src]);
    }
    DUPS.forEach(makeDup);
    applyAll();
    var bar = document.createElement('div'); bar.hidden = true;
    bar.style.cssText = 'position:fixed;left:50%;top:8px;transform:translateX(-50%);z-index:99999;background:rgba(24,16,12,.97);border:1px solid #ffd36a;border-radius:10px;padding:8px 10px;color:#f1e4c8;font-size:13px;display:flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:center;max-width:calc(100vw - 16px)';
    bar.innerHTML = '<span id="layName" style="margin-right:4px;cursor:move" title="Это окно тоже можно перетащить">Тяни элементы. Выбранный: —</span><button class="btn sm" type="button" data-l="m">−</button><button class="btn sm" type="button" data-l="p">+</button><button class="btn sm" type="button" data-l="r1">Сбросить выбранный</button><button class="btn sm" type="button" data-l="rall">Сбросить всё</button><button class="btn sm" type="button" data-l="undo" title="Ctrl+Z">↶ Отменить</button><button class="btn sm" type="button" data-l="redo" title="Ctrl+Y">↷ Вернуть</button><button class="btn sm" type="button" data-l="tool" id="layTool" title="Рамкой выделять несколько элементов и двигать группой (Shift+клик — добавить, Ctrl+A — все)">⬚ Выделять</button><span title="Прозрачность выбранного">◐</span><input id="layOp" type="range" min="5" max="100" value="100" style="width:90px"><span id="layOv" style="min-width:36px">100%</span><input id="laySc" type="range" min="10" max="600" value="100" title="Размер выбранного, %" style="width:120px"><span id="laySv" style="min-width:42px">100%</span><span style="opacity:.6">|</span><select id="laySlot" class="btn sm"><option value="1">Слот 1</option><option value="2">Слот 2</option><option value="3">Слот 3</option></select><button class="btn sm" type="button" data-l="dup" title="Создать ещё одну такую же кнопку">＋ Копия кнопки</button><button class="btn sm" type="button" data-l="ddel" title="Удалить выбранную копию">Удалить копию</button><span style="opacity:.6">|</span><button class="btn sm" type="button" data-l="sv">Сохранить</button><button class="btn sm" type="button" data-l="ld">Загрузить</button><button class="btn sm" type="button" data-l="tx">Текстом</button><button class="btn sm go" type="button" data-l="done">Готово</button><button class="btn sm" type="button" data-l="cancel" title="Выйти и вернуть всё как было до входа">✕ Отмена</button><div id="layTx" hidden style="flex-basis:100%"><textarea id="layTa" rows="3" style="width:100%;box-sizing:border-box;background:#120c08;color:#f1e4c8;border:1px solid #8a6a3a;border-radius:6px;font:11px monospace" placeholder="Раскладка в виде текста"></textarea><div style="display:flex;gap:6px;margin-top:4px"><button class="btn sm" type="button" data-l="tcp">Скопировать</button><button class="btn sm" type="button" data-l="tap">Применить из текста</button></div></div>';
    bar.className = 'laybar'; document.body.appendChild(bar);
    var bd = null;
    bar.addEventListener('pointerdown', function (e) { if (e.target.id !== 'layName') return; var r = bar.getBoundingClientRect(); bd = { dx: e.clientX - r.left, dy: e.clientY - r.top, pid: e.pointerId }; try { bar.setPointerCapture(e.pointerId); } catch (x) {} e.stopPropagation(); });
    bar.addEventListener('pointermove', function (e) { if (!bd || e.pointerId !== bd.pid) return; bar.style.transform = 'none'; bar.style.left = Math.max(0, Math.min(innerWidth - 60, e.clientX - bd.dx)) + 'px'; bar.style.top = Math.max(0, Math.min(innerHeight - 40, e.clientY - bd.dy)) + 'px'; });
    bar.addEventListener('pointerup', function () { bd = null; });
    var st = document.createElement('style'); st.textContent = 'body.layEdit .hint{display:none}body.layEdit #targetbar[hidden]{display:block !important;min-height:30px}body.layEdit #targetbar[hidden]::after{content:\"Здоровье врага\";display:block;padding:6px;color:#f1e4c8;text-align:center;font:13px sans-serif;background:rgba(24,16,12,.85)}body.layEdit #petRide:empty::before{content:\"🐾 Оседлать (R)\"}body.layEdit #petTame:empty::before{content:\"🐾 Приручить\"}body.layEdit #petRide[hidden],body.layEdit #petTame[hidden]{display:inline-block !important}body.layEdit #toasts{min-height:38px;min-width:240px}body.layEdit #toasts:empty::before{content:\"🔔 Окно оповещений\";display:block;padding:8px 12px;color:#f1e4c8;background:rgba(24,16,12,.85);border-radius:8px;font:13px sans-serif;text-align:center}body.laySelTool{cursor:crosshair}body.layEdit [data-lay]{pointer-events:auto !important;outline:2px dashed #ffd36a;outline-offset:2px;cursor:move;touch-action:none}body.layEdit [data-lay].laysel{outline:2px solid #ff9a3a;background-color:rgba(255,154,58,.12)}body.layEdit [data-lay] *{pointer-events:none}body.layEdit [data-lay].laysel{z-index:50}';
    document.head.appendChild(st);
    function mark(on) { T.forEach(function (t) { var e = t[2](); if (!e || t[3]) return; if (on) { e.setAttribute('data-lay', t[0]); } else { e.removeAttribute('data-lay'); e.classList.remove('laysel'); } }); }
    var SEL = [], tool = 'move';
    function setSel(id) { setSelMany(id ? [id] : []); }
    function setSelMany(ids) {
      SEL = ids.slice(); sel = SEL.length ? SEL[SEL.length - 1] : '';
      T.forEach(function (t) { var e = t[2](); if (e) e.classList.toggle('laysel', SEL.indexOf(t[0]) >= 0); });
      var nm = ''; T.forEach(function (t) { if (t[0] === sel) nm = t[1]; });
      $('layName').textContent = SEL.length > 1 ? 'Выбрано элементов: ' + SEL.length : 'Тяни элементы (колесо — размер). Выбранный: ' + (nm || '—'); syncSl();
    }
    function curO() { return L[sel]; }
    var SK = 'sunset-layout-slots-v1';
    function slots() { try { return JSON.parse(localStorage.getItem(SK) || '{}') || {}; } catch (e) { return {}; } }
    function syncSl() { var o = sel && L[sel]; var v = Math.round(((o && o.s) || 1) * 100); $('laySc').value = v; $('laySv').textContent = v + '%'; var ov = Math.round(((o && o.o != null) ? o.o : 1) * 100); $('layOp').value = ov; $('layOv').textContent = ov + '%'; }
    $('laySc').addEventListener('pointerdown', snap); $('laySc').addEventListener('keydown', snap);
    function eachSel(fn) { SEL.forEach(function (id) { var o = L[id] || (L[id] = { x: 0, y: 0, s: 1 }); fn(o, id); apply(id); }); save(); }
    $('laySc').addEventListener('input', function () { var v = Math.max(0.1, Math.min(8, this.value / 100)); eachSel(function (o) { o.s = v; }); $('laySv').textContent = this.value + '%'; });
    $('layOp').addEventListener('pointerdown', snap); $('layOp').addEventListener('keydown', snap);
    $('layOp').addEventListener('input', function () { var v = Math.max(0.05, Math.min(1, this.value / 100)); eachSel(function (o) { o.o = v; }); $('layOv').textContent = this.value + '%'; });
    document.addEventListener('wheel', function (ev) { if (!editing || !SEL.length || bar.contains(ev.target)) return; ev.preventDefault(); if (Date.now() - lastWh > 700) snap(); lastWh = Date.now(); var f = ev.deltaY < 0 ? 1.06 : 1 / 1.06; eachSel(function (o) { o.s = Math.max(0.1, Math.min(8, Math.round((o.s || 1) * f * 100) / 100)); }); syncSl(); }, { passive: false });
    var UNDO = [], REDO = [], baseSt = null, lastWh = 0;
    function stateNow() { return JSON.stringify({ L: L, D: DUPS }); }
    function snap() { var st = stateNow(); if (UNDO.length && UNDO[UNDO.length - 1] === st) return; UNDO.push(st); if (UNDO.length > 150) UNDO.shift(); REDO = []; }
    function restore(js) {
      var o = JSON.parse(js), i; DUPS.forEach(function (d) { var e = $(d.id); if (e) e.remove(); });
      for (i = T.length - 1; i >= 0; i--) if (T[i][4]) T.splice(i, 1);
      L = o.L || {}; DUPS = o.D || []; DUPS.forEach(makeDup); applyAll(); save(); saveDups(); if (editing) mark(true); setSel('');
    }
    function undo() { if (!UNDO.length) return; REDO.push(stateNow()); restore(UNDO.pop()); }
    function redo() { if (!REDO.length) return; UNDO.push(stateNow()); restore(REDO.pop()); }
    document.addEventListener('keydown', function (ev) { if (!editing || !(ev.ctrlKey || ev.metaKey)) return; if (ev.code === 'KeyA') { ev.preventDefault(); setSelMany(allEls().map(function (p) { return p[0]; })); return; } if (ev.code === 'KeyZ' && !ev.shiftKey) { ev.preventDefault(); undo(); } else if (ev.code === 'KeyY' || (ev.code === 'KeyZ' && ev.shiftKey)) { ev.preventDefault(); redo(); } }, true);
    var cbEnd = null;
    function enter() { editing = true; UNDO = []; REDO = []; baseSt = stateNow(); document.body.classList.add('layEdit'); mark(true); bar.hidden = false; setSel(''); }
    function leave() { var cb = cbEnd; cbEnd = null; editing = false; document.body.classList.remove('layEdit'); mark(false); bar.hidden = true; save(); if (cb) cb(); }
    function ratio(e) { var p = e.parentElement; if (!p || !p.offsetWidth) return 1; var r = p.getBoundingClientRect().width / p.offsetWidth; return r > 0.1 ? r : 1; }
    var mq = null, mqEl = null;
    function allEls() { var r = []; T.forEach(function (t) { if (t[3]) return; var e = t[2](); if (e && e.offsetWidth) r.push([t[0], e]); }); return r; }
    document.addEventListener('pointerdown', function (ev) {
      if (!editing) return;
      if (bar.contains(ev.target)) return;
      var e = ev.target.closest && ev.target.closest('[data-lay]'); ev.stopPropagation(); ev.preventDefault();
      if (!e) {
        if (tool === 'select' || ev.ctrlKey) { mq = { sx: ev.clientX, sy: ev.clientY, pid: ev.pointerId, add: ev.shiftKey }; mqEl = mqEl || document.createElement('div'); mqEl.style.cssText = 'position:fixed;z-index:99998;border:1px dashed #ffd36a;background:rgba(255,211,106,.12);pointer-events:none;left:' + ev.clientX + 'px;top:' + ev.clientY + 'px;width:0;height:0'; document.body.appendChild(mqEl); }
        else setSelMany([]);
        return;
      }
      var id = e.getAttribute('data-lay'); snap();
      if (ev.shiftKey) { var k0 = SEL.indexOf(id); var ns = SEL.slice(); if (k0 >= 0) ns.splice(k0, 1); else ns.push(id); setSelMany(ns); return; }
      if (SEL.indexOf(id) < 0) setSelMany([id]); else { sel = id; syncSl(); }
      var items = SEL.map(function (sid) { var o = L[sid] || (L[sid] = { x: 0, y: 0, s: 1 }); var ee = el(sid); return { id: sid, ox: o.x || 0, oy: o.y || 0, k: ee ? ratio(ee) : 1 }; });
      drag = { items: items, sx: ev.clientX, sy: ev.clientY, pid: ev.pointerId };
      try { e.setPointerCapture(ev.pointerId); } catch (x) {}
    }, true);
    document.addEventListener('pointermove', function (ev) {
      if (mq && ev.pointerId === mq.pid) { var x1 = Math.min(mq.sx, ev.clientX), y1 = Math.min(mq.sy, ev.clientY); mqEl.style.left = x1 + 'px'; mqEl.style.top = y1 + 'px'; mqEl.style.width = Math.abs(ev.clientX - mq.sx) + 'px'; mqEl.style.height = Math.abs(ev.clientY - mq.sy) + 'px'; ev.preventDefault(); return; }
      if (!drag || ev.pointerId !== drag.pid) return;
      drag.items.forEach(function (it) { var o = L[it.id]; o.x = Math.round(it.ox + (ev.clientX - drag.sx) / it.k); o.y = Math.round(it.oy + (ev.clientY - drag.sy) / it.k); apply(it.id); });
      ev.preventDefault();
    }, true);
    function up(ev) {
      if (mq && ev.pointerId === mq.pid) {
        var r = mqEl.getBoundingClientRect(), hit = mq.add ? SEL.slice() : []; mqEl.remove(); mq = null;
        allEls().forEach(function (p) { var b = p[1].getBoundingClientRect(); if (b.right >= r.left && b.left <= r.right && b.bottom >= r.top && b.top <= r.bottom && hit.indexOf(p[0]) < 0) hit.push(p[0]); });
        setSelMany(hit); return;
      }
      if (drag && ev.pointerId === drag.pid) { drag = null; save(); }
    }
    document.addEventListener('pointerup', up, true); document.addEventListener('pointercancel', up, true);
    document.addEventListener('click', function (ev) { if (editing && !bar.contains(ev.target)) { ev.stopPropagation(); ev.preventDefault(); } }, true);
    bar.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-l]'); if (!b) return; var a = b.getAttribute('data-l');
      if (/^(r1|rall|m|p|ld|tap|dup|ddel)$/.test(a)) snap();
      if (a === 'done') leave();
      else if (a === 'tool') { tool = tool === 'select' ? 'move' : 'select'; b.classList.toggle('go', tool === 'select'); document.body.classList.toggle('laySelTool', tool === 'select'); }
      else if (a === 'undo') undo();
      else if (a === 'redo') redo();
      else if (a === 'cancel') { if (baseSt) restore(baseSt); leave(); }
      else if (a === 'dup') {
        var cur = null, i2; for (i2 = 0; i2 < T.length; i2++) if (T[i2][0] === sel) cur = T[i2];
        var srcId = cur ? (cur[4] || (/^b-/.test(cur[0]) ? cur[0] : '')) : '';
        if (!srcId) { b.textContent = 'Выбери кнопку'; setTimeout(function () { b.textContent = '＋ Копия кнопки'; }, 1300); return; }
        var nd = { id: 'dup' + Date.now().toString(36), src: srcId }; DUPS.push(nd); saveDups(); makeDup(nd); L[nd.id] = { x: -30 * DUPS.length, y: 40, s: 1 }; apply(nd.id); save(); mark(true); setSel(nd.id);
      }
      else if (a === 'ddel') {
        var k2 = -1, i3; for (i3 = 0; i3 < DUPS.length; i3++) if (DUPS[i3].id === sel) k2 = i3;
        if (k2 < 0) { b.textContent = 'Выбери копию'; setTimeout(function () { b.textContent = 'Удалить копию'; }, 1300); return; }
        var rm = $(sel); if (rm) rm.remove(); for (i3 = 0; i3 < T.length; i3++) if (T[i3][0] === sel) { T.splice(i3, 1); break; }
        delete L[sel]; DUPS.splice(k2, 1); saveDups(); save(); setSel('');
      }
      else if (a === 'sv') { var sl = slots(); sl[$('laySlot').value] = JSON.parse(JSON.stringify(L)); try { localStorage.setItem(SK, JSON.stringify(sl)); } catch (x) {} b.textContent = 'Сохранено ✓'; setTimeout(function () { b.textContent = 'Сохранить'; }, 1200); }
      else if (a === 'ld') { var sl2 = slots(), v = sl2[$('laySlot').value]; if (!v) { b.textContent = 'Слот пуст'; setTimeout(function () { b.textContent = 'Загрузить'; }, 1200); return; } L = JSON.parse(JSON.stringify(v)); save(); applyAll(); syncSl(); }
      else if (a === 'tx') { var tb = $('layTx'); tb.hidden = !tb.hidden; $('layTa').value = JSON.stringify(L); }
      else if (a === 'tcp') { var ta = $('layTa'); ta.select(); try { navigator.clipboard.writeText(ta.value); } catch (x) { try { document.execCommand('copy'); } catch (y) {} } b.textContent = 'Скопировано ✓'; setTimeout(function () { b.textContent = 'Скопировать'; }, 1200); }
      else if (a === 'tap') { try { var nv = JSON.parse($('layTa').value); if (nv && typeof nv === 'object') { L = nv; save(); applyAll(); syncSl(); b.textContent = 'Применено ✓'; } } catch (x) { b.textContent = 'Не удалось разобрать'; } setTimeout(function () { b.textContent = 'Применить из текста'; }, 1500); }
      else if (a === 'rall') { L = {}; save(); applyAll(); }
      else if (a === 'r1') { SEL.forEach(function (id) { delete L[id]; apply(id); }); save(); syncSl(); }
      else if ((a === 'm' || a === 'p') && SEL.length) { eachSel(function (o) { o.s = Math.max(0.1, Math.min(8, Math.round(((o.s || 1) + (a === 'p' ? 0.1 : -0.1)) * 100) / 100)); }); syncSl(); }
    });
    layPreset = function (name) { L = JSON.parse(JSON.stringify(name === 'ph' ? PH_PRESET : name === 'pc' ? PC_PRESET : {})); save(); applyAll(); };
    layEnter = function (onStart, onEnd) { cbEnd = onEnd || null; if (onStart) onStart(); enter(); };
    var menu = $('mDbg') && $('mDbg').parentNode, ui = $('uiReset'); if (!ui) return;
    var rb = document.createElement('button'); rb.className = 'btn sm go'; rb.type = 'button'; rb.id = 'layBtn'; rb.textContent = '🎛 Расставить элементы на экране';
    ui.parentNode.insertBefore(rb, ui);
    rb.addEventListener('click', function () { if (typeof showMenu === 'function') showMenu(false); enter(); });
    var trE = document.querySelector('.hud .tr');
    if (trE) { var qb = document.createElement('button'); qb.type = 'button'; qb.id = 'layQuick'; qb.className = 'btn sm'; qb.textContent = '🎛'; qb.title = 'Расставить элементы на экране'; qb.setAttribute('aria-label', 'Расставить элементы на экране'); qb.style.cssText = 'pointer-events:auto;padding:3px 9px;font-size:15px;line-height:1.2'; trE.appendChild(qb); apply('layQuick'); qb.addEventListener('click', function () { if (!editing) enter(); }); }
  })();
  /* Окна: у каждого есть своя маленькая панелька ✥ (двигать), − + (размер), ⟲ (сброс), ✕ (закрыть) */
  (function () {
    var WK = 'sunset-win-v1', W = {};
    try { W = JSON.parse(localStorage.getItem(WK) || '{}') || {}; } catch (e) {}
    function wsave() { try { localStorage.setItem(WK, JSON.stringify(W)); } catch (e) {} }
    var LIST = [
      ['charPanel', 'Инвентарь', function () { closePanels(); }, ['#heroCard', '#eqList', '#statGrid', '#lookRow', '#charPanel .goldline', '#selActs', '#bagActs', '#bagFilt', '#bagGrid', '#stashHead', '#stashGrid', '#pickFilt', '#heroDetail']],
      ['skillPanel', 'Навыки', function () { closePanels(); }],
      ['petPanel', 'Питомцы', function () { closePanels(); }, ['#petDetail', '#petList']],
      ['menuBox', 'Меню', function () { var b = document.getElementById('mClose'); if (b) b.click(); }], ['evoPanel', 'Эволюция', null], ['arenaMod', 'Врата', function () { var b = document.querySelector('#arenaMod [data-am="no"]'); if (b) b.click(); else document.getElementById('arenaMod').hidden = true; }], ['supCbox', 'Поддержка', function () { var b = document.getElementById('supClose'); if (b) b.click(); }],
      ['apPop', 'Прохождение', null], ['bfPop', 'Баффы', null], ['artPop', 'Артефакты', null], ['lookWin', 'Облики', null], ['autoPop', 'Авто', null], ['nBt', 'Бой', null], ['lvPop', 'Уровень', null]
    ];
    var st = document.createElement('style');
    st.textContent = '.wkbl{outline:2px dashed #ffd36a;outline-offset:2px;cursor:move;touch-action:none}.wkbl *{pointer-events:none}.wkbl.wksel{outline:2px solid #ff9a3a;background-color:rgba(255,154,58,.1)}.wkrs{position:fixed;z-index:300;width:22px;height:22px;cursor:nwse-resize;touch-action:none;background:linear-gradient(135deg,transparent 50%,#ffd36a 50%,#ffd36a 60%,transparent 60%,transparent 72%,#ffd36a 72%,#ffd36a 82%,transparent 82%);border-radius:0 0 8px 0;opacity:.9}.wkbar{position:fixed;z-index:300;display:flex;gap:2px;padding:2px;background:rgba(24,16,12,.94);border:1px solid #8a6a3a;border-radius:8px;box-shadow:0 2px 8px #000a}.wkbar button{all:unset;cursor:pointer;min-width:24px;height:24px;line-height:24px;text-align:center;color:#f1e4c8;font:14px sans-serif;border-radius:5px}.wkbar button:hover{background:#4a3520}.wkbar .wkx{color:#ffb0a0}.wkbar .wkd{cursor:move;touch-action:none}#apPop{overflow-x:hidden !important}#apPop select{min-width:0}';
    document.head.appendChild(st);
    var items = [];
    function restoreSize(it) {
      var e = it.el, og = it.orig || {};
      ['width', 'max-width', 'max-height'].forEach(function (pn) { var v = og[pn]; if (v) e.style.setProperty(pn, v); else e.style.removeProperty(pn); });
    }
    function winKey(it) { return it.id === 'charPanel' && matchMedia('(max-width:600px)').matches ? 'charPanel:phone' : it.id; }
    function put(it) {
      var o = W[winKey(it)]; var e = it.el;
      if (!o) { e.style.translate = ''; e.style.scale = ''; if (it.id === 'charPanel') e.style.removeProperty('--invfont'); restoreSize(it); return; }
      restoreSize(it);
      if (o.w) { e.style.setProperty('width', o.w + 'px', 'important'); e.style.setProperty('max-width', 'none', 'important'); }
      if (o.h) e.style.setProperty('max-height', o.h + 'px', 'important');
      e.style.translate = (o.x || 0) + 'px ' + (o.y || 0) + 'px'; e.style.scale = o.s && o.s !== 1 ? String(o.s) : '';
      e.style.transformOrigin = 'top right'; if (it.id === 'charPanel') e.style.setProperty('--invfont', String(o.f || 1));
    }
    function addWin(d) {
      var e = document.getElementById(d[0]); if (!e) return;
      var bar = document.createElement('div'); bar.className = 'wkbar' + (d[0] === 'charPanel' ? ' invWkbar' : ''); bar.hidden = true;
      bar.innerHTML = (d[3] ? '<button type="button" data-w="b" title="Двигать блоки внутри окна (перетаскивай, колесо мыши — размер)">▦</button><button type="button" data-w="br" title="Сбросить блоки внутри окна">⟲▦</button>' : '') + '<button type="button" class="wkd" title="Двигать окно">✥</button><button type="button" data-w="m" title="Меньше">−</button><button type="button" data-w="p" title="Больше">+</button>' + (d[0] === 'charPanel' ? '<button type="button" data-w="fm" title="Уменьшить шрифт">А−</button><button type="button" data-w="fp" title="Увеличить шрифт">А+</button>' : '') + '<button type="button" data-w="r" title="Сбросить положение и размер">⟲</button><button type="button" class="wkx" data-w="x" title="Закрыть">✕</button>';
      document.body.appendChild(bar);
      var rs = document.createElement('div'); rs.className = 'wkrs'; rs.hidden = true; rs.title = 'Потяни, чтобы изменить размер окна'; document.body.appendChild(rs);
      var blks = d[3] || null, bmode = false, bsel = null;
      function bels() { var r = []; (blks || []).forEach(function (q) { var x = document.querySelector(q); if (x) r.push([q, x]); }); return r; }
      function bput(q, x) {
        var o = W['blk:' + q]; if (!o) { ['translate', 'scale', 'zoom', 'width', 'height', 'overflow'].forEach(function (pn) { x.style.removeProperty(pn); }); return; }
        var z = o.z && o.z !== 1 ? o.z : 1;
        x.style.translate = ((o.x || 0) / z) + 'px ' + ((o.y || 0) / z) + 'px'; x.style.scale = '';
        if (z !== 1) x.style.setProperty('zoom', String(z)); else x.style.removeProperty('zoom');
        if (o.w) x.style.setProperty('width', (o.w / z) + 'px', 'important'); else x.style.removeProperty('width');
        if (o.h) { x.style.setProperty('height', (o.h / z) + 'px', 'important'); x.style.setProperty('overflow', 'auto', 'important'); } else { x.style.removeProperty('height'); x.style.removeProperty('overflow'); }
      }
      function bapply() { bels().forEach(function (p2) { bput(p2[0], p2[1]); }); }
      bapply(); if (blks) setTimeout(bapply, 600);
      function bmark(on) { bmode = on; e.classList.toggle('wkbm', on); bels().forEach(function (p2) { p2[1].classList.toggle('wkbl', on); p2[1].setAttribute('data-wkq', p2[0]); if (!on) p2[1].classList.remove('wksel'); }); }
      var bh = null, brz = null;
      if (blks) {
        bh = document.createElement('div'); bh.className = 'wkrs wkbh'; bh.hidden = true; bh.title = 'Потяни, чтобы изменить размер блока'; bh.style.zIndex = 301; document.body.appendChild(bh);
        bh.addEventListener('pointerdown', function (ev) {
          if (!bsel) return; var x = document.querySelector(bsel); if (!x) return; var o = W['blk:' + bsel] || (W['blk:' + bsel] = { x: 0, y: 0, s: 1 }), rr = e.getBoundingClientRect().width / (e.offsetWidth || 1);
          var rc = x.getBoundingClientRect(), kk = rr > 0.1 ? rr : 1; brz = { q: bsel, x: x, sx: ev.clientX, sy: ev.clientY, w0: o.w || rc.width / kk, h0: o.h || rc.height / kk, k: kk, pid: ev.pointerId };
          try { bh.setPointerCapture(ev.pointerId); } catch (z) {} ev.preventDefault(); ev.stopPropagation();
        });
        bh.addEventListener('pointermove', function (ev) { if (!brz || ev.pointerId !== brz.pid) return; var o = W['blk:' + brz.q]; o.w = Math.max(40, Math.round(brz.w0 + (ev.clientX - brz.sx) / brz.k)); o.h = Math.max(30, Math.round(brz.h0 + (ev.clientY - brz.sy) / brz.k)); bput(brz.q, brz.x); bplace(); });
        bh.addEventListener('pointerup', function () { if (brz) { brz = null; wsave(); } });
      }
      var bz = null;
      if (blks) {
        bz = document.createElement('div'); bz.className = 'wkbar wkbz'; bz.hidden = true; bz.style.zIndex = 302;
        bz.innerHTML = '<button type="button" data-z="m" title="Текст и картинки меньше">А−</button><button type="button" data-z="p" title="Текст и картинки крупнее">А+</button><button type="button" data-z="r" title="Сбросить размер текста">А⟲</button>';
        document.body.appendChild(bz);
        bz.addEventListener('click', function (ev) { var b2 = ev.target.closest('[data-z]'); if (!b2) return; var a2 = b2.getAttribute('data-z'); bzoom(a2 === 'p' ? 1.1 : a2 === 'm' ? 1 / 1.1 : 0); });
      }
      function bplace() {
        if (!bh) return; if (!bmode || !bsel || e.hidden) { bh.hidden = true; if (bz) bz.hidden = true; return; }
        var x = document.querySelector(bsel); if (!x || !x.offsetWidth) { bh.hidden = true; if (bz) bz.hidden = true; return; }
        var r = x.getBoundingClientRect(); bh.hidden = false; bh.style.left = Math.max(0, Math.min(innerWidth - 22, r.right - 20)) + 'px'; bh.style.top = Math.max(0, Math.min(innerHeight - 22, r.bottom - 20)) + 'px';
        if (bz) { bz.hidden = false; var bw2 = bz.offsetWidth || 90, tp = r.top - 30; if (tp < 2) tp = r.top + 4; bz.style.left = Math.max(2, Math.min(innerWidth - bw2 - 2, r.right - bw2 - 4)) + 'px'; bz.style.top = Math.max(2, Math.min(innerHeight - 30, tp)) + 'px'; }
      }
      var bd = null;
      e.addEventListener('pointerdown', function (ev) {
        if (!bmode) return; var x = ev.target.closest && ev.target.closest('.wkbl'); if (!x) return; ev.preventDefault(); ev.stopPropagation();
        var q = x.getAttribute('data-wkq'), o = W['blk:' + q] || (W['blk:' + q] = { x: 0, y: 0, s: 1 }), rr = e.getBoundingClientRect().width / (e.offsetWidth || 1);
        bels().forEach(function (p2) { p2[1].classList.toggle('wksel', p2[1] === x); }); bsel = q;
        var pr0 = e.getBoundingClientRect(), br0 = x.getBoundingClientRect(); bd = { maxB: Math.max(pr0.bottom - 4, br0.bottom), q: q, x: x, sx: ev.clientX, sy: ev.clientY, ox: o.x || 0, oy: o.y || 0, k: rr > 0.1 ? rr : 1, pid: ev.pointerId }; try { x.setPointerCapture(ev.pointerId); } catch (z) {}
      }, true);
      e.addEventListener('pointermove', function (ev) { if (!bd || ev.pointerId !== bd.pid) return; var o = W['blk:' + bd.q]; o.x = Math.round(bd.ox + (ev.clientX - bd.sx) / bd.k); o.y = Math.round(bd.oy + (ev.clientY - bd.sy) / bd.k); bput(bd.q, bd.x);
        var pr = e.getBoundingClientRect(), br = bd.x.getBoundingClientRect(), ddx = 0, ddy = 0;
        if (br.width <= pr.width - 8) { if (br.left < pr.left + 4) ddx = pr.left + 4 - br.left; else if (br.right > pr.right - 4) ddx = pr.right - 4 - br.right; }
        if (br.top < pr.top + 4) ddy = pr.top + 4 - br.top; else if (br.bottom > bd.maxB) ddy = bd.maxB - br.bottom;
        if (ddx || ddy) { o.x = Math.round(o.x + ddx / bd.k); o.y = Math.round(o.y + ddy / bd.k); bput(bd.q, bd.x); }
        ev.preventDefault(); }, true);
      e.addEventListener('pointerup', function () { if (bd) { bd = null; wsave(); } }, true);
      e.addEventListener('click', function (ev) { if (bmode) { ev.stopPropagation(); ev.preventDefault(); } }, true);
      function bzoom(f) { if (!bsel) return; var o = W['blk:' + bsel] || (W['blk:' + bsel] = { x: 0, y: 0, s: 1 }); o.z = f === 0 ? 1 : Math.max(0.4, Math.min(3, Math.round((o.z || 1) * f * 100) / 100)); var x2 = document.querySelector(bsel); if (x2) bput(bsel, x2); wsave(); bplace(); }
      e.addEventListener('wheel', function (ev) { if (!bmode || !bsel) return; ev.preventDefault(); bzoom(ev.deltaY < 0 ? 1.06 : 1 / 1.06); }, { passive: false });
      var observer = blks ? new MutationObserver(function () { if (bmode) bmark(true); }) : null; if (observer) observer.observe(e, { childList: true, subtree: true });
      function bhook(a) { if (a === 'b') { bmark(!bmode); bsel = null; return true; } if (a === 'br') { (blks || []).forEach(function (q) { delete W['blk:' + q]; }); bapply(); wsave(); return true; } return false; }
      var it = { orig: { 'width': e.style.width, 'max-width': e.style.maxWidth, 'max-height': e.style.maxHeight }, id: d[0], el: e, rs: rs, bplace: bplace, bhook: bhook, bar: bar, close: d[2] }; items.push(it); put(it);
      var drag = null, hd = bar.querySelector('.wkd');
      hd.addEventListener('pointerdown', function (ev) { var o = W[winKey(it)] || (W[winKey(it)] = { x: 0, y: 0, s: 1 }); drag = { sx: ev.clientX, sy: ev.clientY, ox: o.x, oy: o.y, pid: ev.pointerId }; try { hd.setPointerCapture(ev.pointerId); } catch (x) {} ev.preventDefault(); });
      hd.addEventListener('pointermove', function (ev) { if (!drag || ev.pointerId !== drag.pid) return; var o = W[winKey(it)]; o.x = Math.round(drag.ox + ev.clientX - drag.sx); o.y = Math.round(drag.oy + ev.clientY - drag.sy); put(it); place(it); });
      hd.addEventListener('pointerup', function () { if (drag) { drag = null; wsave(); } });
      var rz = null;
      rs.addEventListener('pointerdown', function (ev) {
        var o = W[winKey(it)] || (W[winKey(it)] = { x: 0, y: 0, s: 1 }), r = e.getBoundingClientRect(), sc = o.s || 1;
        rz = { sx: ev.clientX, sy: ev.clientY, w0: (o.w || e.offsetWidth), h0: (o.h || e.offsetHeight), sc: sc, L: r.left, T: r.top, pid: ev.pointerId };
        try { rs.setPointerCapture(ev.pointerId); } catch (x) {} ev.preventDefault();
      });
      rs.addEventListener('pointermove', function (ev) {
        if (!rz || ev.pointerId !== rz.pid) return; var o = W[winKey(it)];
        o.w = Math.max(240, Math.round(rz.w0 + (ev.clientX - rz.sx) / rz.sc)); o.h = Math.max(160, Math.round(rz.h0 + (ev.clientY - rz.sy) / rz.sc));
        put(it); var r2 = e.getBoundingClientRect(); o.x = Math.round((o.x || 0) + rz.L - r2.left); o.y = Math.round((o.y || 0) + rz.T - r2.top); put(it); place(it);
      });
      rs.addEventListener('pointerup', function () { if (rz) { rz = null; wsave(); } });
      bar.addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-w]'); if (!b) return; var a = b.getAttribute('data-w'); if (it.bhook(a)) return; var o = W[winKey(it)] || (W[winKey(it)] = { x: 0, y: 0, s: 1 });
        if (a === 'x') { if (it.close) it.close(); else e.hidden = true; return; }
        if (a === 'r') delete W[winKey(it)];
        else if (a === 'fm' || a === 'fp') o.f = Math.max(0.75, Math.min(1.5, Math.round(((o.f || 1) + (a === 'fp' ? 0.1 : -0.1)) * 100) / 100));
        else o.s = Math.max(0.3, Math.min(4, Math.round(((o.s || 1) + (a === 'p' ? 0.1 : -0.1)) * 100) / 100));
        put(it); wsave(); place(it);
      });
    }
    LIST.forEach(addWin);
    document.addEventListener('pointerdown', function (ev) {
      if (ev.target.closest && ev.target.closest('.wkbar,.wkrs,.wkbz')) return;
      var active = null;
      for (var wi = 0; wi < items.length; wi++) if (items[wi].el.contains(ev.target)) { active = items[wi]; break; }
      items.forEach(function (q) { q.el.classList.toggle('wktools', q === active); place(q); });
    });
    window.winAdd = function (id, title, close) { addWin([id, title, close || null]); };
    function place(it) {
      if (it.el.hidden || !it.el.offsetWidth) { it.bar.hidden = true; it.rs.hidden = true; return; }
      var toolsOn = it.id === 'charPanel' || it.el.classList.contains('wktools');
      if (!toolsOn) { it.bar.hidden = true; it.rs.hidden = true; return; }
      it.bar.hidden = false; it.rs.hidden = false;
      var r = it.el.getBoundingClientRect(), bw = it.bar.offsetWidth || 120; it.rs.style.left = Math.max(0, Math.min(innerWidth - 22, r.right - 22)) + 'px'; it.rs.style.top = Math.max(0, Math.min(innerHeight - 22, r.bottom - 22)) + 'px';
      var top = it.id === 'charPanel' ? r.top + 5 : r.top - 30; if (top < 2) top = r.top + 4;
      var left = r.right - bw - (it.id === 'charPanel' ? 10 : (r.top - 30 < 2 ? 34 : 0));
      it.bar.style.top = Math.max(2, Math.min(innerHeight - 30, top)) + 'px';
      it.bar.style.left = Math.max(2, Math.min(innerWidth - bw - 2, left)) + 'px';
    }
    window.addEventListener('resize', function () { items.forEach(put); items.forEach(place); });
    setInterval(function () { for (var i = 0; i < items.length; i++) { place(items[i]); items[i].bplace(); } }, 150);
  })();
  var CLS_INFO = {
    wanderer: { n: 'Странник', d: 'Без класса: полная свобода. Чем выше уровень, тем больше опыта и золота (+1% за каждые 5 уровней). Старт: меч.' },
    warrior: { n: 'Воин', d: 'Ближний бой: +70 здоровья, +6 брони, удары сильнее на 20%. Старт: меч и щит.' },
    mage: { n: 'Маг', d: 'Бьёт издалека магией: +60 маны, навыки сильнее на 12%. Старт: посох.' },
    archer: { n: 'Лучник', d: 'Бег +8%, крит +6%, урон +5% с любым оружием; ещё +10% урона с луком. Достаёт врагов с расстояния. Старт: лук.' },
    rogue: { n: 'Разбойник', d: 'Два кинжала, очень быстрые удары: крит +9%, бег +10%. Старт: два кинжала.' },
    priest: { n: 'Жрец', d: 'Лекарь: +45 маны, сильная регенерация, а когда здоровья меньше 65%, сам лечит себя за ману. Старт: скипетр и книга.' },
    guardian: { n: 'Страж', d: 'Танк: +90 здоровья, +10 брони, 15% шанс блока (урон вдвое меньше). Старт: меч и щит.' }
  };
  var CLS_START = { wanderer: { w: 0 }, warrior: { w: 0, o: 0 }, mage: { w: 4 }, archer: { w: 3 }, rogue: { w: 2, o: 2 }, priest: { w: 5, o: 3 }, guardian: { w: 0, o: 0 } };
  var CLS_PAIR = { 'warrior+mage': 'Боевой маг', 'warrior+archer': 'Рейнджер', 'warrior+rogue': 'Дуэлянт', 'warrior+priest': 'Паладин', 'warrior+guardian': 'Рыцарь', 'mage+archer': 'Волшебный стрелок', 'mage+rogue': 'Колдун', 'mage+priest': 'Заклинатель', 'mage+guardian': 'Хранитель рун', 'archer+rogue': 'Охотник', 'archer+priest': 'Лесной жрец', 'archer+guardian': 'Дозорный', 'rogue+priest': 'Искусник', 'rogue+guardian': 'Теневой щит', 'priest+guardian': 'Хранитель' };
  function clsTitleOf(c1, c2) {
    if (!CLS_INFO[c1]) return 'Странник'; if (!c2 || !CLS_INFO[c2]) return CLS_INFO[c1].n;
    return CLS_PAIR[c1 + '+' + c2] || CLS_PAIR[c2 + '+' + c1] || (CLS_INFO[c1].n + '-' + CLS_INFO[c2].n.toLowerCase());
  }
  function clsTitle() { return clsTitleOf(S.cls, S.cls2); }
  function heroPick(gen, cls, cls2) {
    var cs = CLS_START[cls]; if (!cs) return;
    S.gen = gen === 'f' ? 'f' : 'm'; S.cls = cls; S.cls2 = cls2 && cls2 !== cls && cls !== 'wanderer' && CLS_INFO[cls2] && cls2 !== 'wanderer' ? cls2 : '';
    S.eq.weapon = genItem('weapon', 0, { tier: 0, wt: cs.w }); S.eq.off = cs.o !== undefined ? genItem('off', 0, { tier: 0, ot: cs.o }) : null;
    buildHero(S.path, S.look, S.tier); derive(); S.hp = S.maxHp; S.mp = S.maxMp; saveDirty = true;
  }
  var healCd = 0;
  function heroClassTick(dt) {
    if (healCd > 0) healCd -= dt;
    var pr = S.cls === 'priest' ? 1 : S.cls2 === 'priest' ? 0.5 : 0;
    if (!pr || S.dead || S.paused || healCd > 0 || S.hp >= S.maxHp * 0.65 || S.mp < 20) return;
    var amt = Math.round(S.maxHp * 0.1 * (pr >= 1 ? 1 : 0.6) * (S.skPow || 1)); S.mp -= 20; S.hp = Math.min(S.maxHp, S.hp + amt); healCd = 6;
    floatText(player.x, player.y + 2.4 * heroScale(), player.z, '+' + amt, '#7dff9a', 16); addRing(player.x, player.y, player.z, 0x7dff9a, 3, 0.5); sfx('level');
  }
  function voice(kind) {
    if (!actx || sfxVol <= 0) return;
    try {
      var f0 = S.gen === 'f' ? 235 : 118, t0 = actx.currentTime, n = kind === 'die' ? 1 : kind === 'hurt' ? 1 : 2, d = kind === 'die' ? 0.7 : kind === 'hurt' ? 0.2 : 0.16, k;
      for (k = 0; k < n; k++) {
        var o = actx.createOscillator(), bp = actx.createBiquadFilter(), g = actx.createGain(), ts = t0 + k * (d + 0.04), fa = f0 * (kind === 'lvl' ? 1 + 0.25 * k : 1 - 0.1 * k);
        o.type = 'sawtooth'; o.frequency.setValueAtTime(fa, ts); o.frequency.exponentialRampToValueAtTime(fa * (kind === 'hurt' || kind === 'die' ? 0.7 : 1.12), ts + d);
        bp.type = 'bandpass'; bp.frequency.value = (S.gen === 'f' ? 1000 : 700) + k * 250; bp.Q.value = 3;
        g.gain.setValueAtTime(0.0001, ts); g.gain.exponentialRampToValueAtTime(0.16 * sfxVol, ts + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, ts + d);
        o.connect(bp); bp.connect(g); g.connect(actx.destination); o.start(ts); o.stop(ts + d + 0.03);
      }
    } catch (e) {}
  }
  var SAY = {
    lvl: ['Я стал{а} сильнее!', 'Ещё один уровень!', 'Чувствую силу!'],
    boss: ['Вот и ты, босс. Я готов{а}!', 'Держись, сейчас получишь!'],
    clear: ['Босс повержен, я справил{ся|ась}!', 'Путь открыт!'],
    low: ['Ох, нужна передышка…', 'Держусь из последних сил!'],
    die: ['Нет… я ещё вернусь!'],
    chest: ['Что же там внутри?', 'Какая находка!'],
    pet: ['Ты теперь мой друг!', 'Какой славный зверёк!']
  };
  var sayT = {}, hurtT2 = 0, lowT = 0;
  function sayFix(t) { var f = S.gen === 'f'; return t.replace('{а}', f ? 'а' : '').replace('{ся|ась}', f ? 'ась' : 'ся'); }
  function say(kind) {
    var now = performance.now(), lim = kind === 'lvl' || kind === 'die' ? 0 : 5000;
    if ($('welcome') && !$('welcome').hidden) return; if (sayT[kind] && now - sayT[kind] < Math.max(lim, 1500)) return; sayT[kind] = now;
    var arr = SAY[kind]; if (!arr) return;
    toast('<i>' + sayFix(arr[Math.floor(Math.random() * arr.length)]) + '</i>', S.gen === 'f' ? '#ffb3d0' : '#b9d6ff');
    voice(kind === 'lvl' ? 'lvl' : kind === 'die' ? 'die' : 'say');
  }
  function heroHurt() {
    var now = performance.now();
    if (now - hurtT2 > 1600 && Math.random() < 0.4) { hurtT2 = now; voice('hurt'); }
    if (S.hp < S.maxHp * 0.25 && now - lowT > 25000) { lowT = now; say('low'); }
  }


// ===== movement =====
// Ввод, камера и обновление героя и врагов.
  /* ================= ВВОД И КАМЕРА ================= */
  var input = { down: false, px: 0, py: 0, mode: 'none', camDrag: false, camKey: 0, hover: null };
  var ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), pts = new Map(), pinchPrev = 0, pinchAng = 0;
  var camTarget = new THREE.Vector3(0, 1, 0);
  var theta = 0.9, phi = 0.86, radius = 25;
  var transitioning = true;
  function setRay(px, py) {
    var r = canvas.getBoundingClientRect();
    ndc.set((px - r.left) / r.width * 2 - 1, -((py - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera);
  }
  function floorY(x, z) { var h = H(x, z); return P.liqLevel > -50 ? Math.max(h, P.liqLevel) : h; }
  function groundAt(px, py) {
    setRay(px, py);
    var o = ray.ray.origin, d = ray.ray.direction, step = 0.7, lo = 0, hi = 0, hit = false, t;
    function below(tt) { var x = o.x + d.x * tt, z = o.z + d.z * tt; return o.y + d.y * tt < floorY(x, z); }
    for (t = 0; t < 240; t += step) { if (below(t)) { hit = true; hi = t; lo = Math.max(0, t - step); break; } }
    if (!hit) return null;
    for (var k = 0; k < 9; k++) { var mid = (lo + hi) / 2; if (below(mid)) hi = mid; else lo = mid; }
    return { x: o.x + d.x * hi, z: o.z + d.z * hi };
  }
  function pickAt(px, py) {
    setRay(px, py);
    var roots = [], i;
    for (i = 0; i < goblins.length; i++) if (!goblins[i].dead) roots.push(goblins[i].mesh);
    var gh = ray.intersectObjects(roots, true), gd = Infinity, g = null;
    for (i = 0; i < gh.length; i++) { var o = gh[i].object; while (o && !o.userData.gob) o = o.parent; if (o && o.userData.gob && !o.userData.gob.dead) { g = o.userData.gob; gd = gh[i].distance; break; } }
    var dr = [], k; for (k = 0; k < drops.length; k++) dr.push(drops[k].g);
    var ah = altar ? ray.intersectObject(altar.g, true) : [], ad = Infinity; for (k = 0; k < ah.length; k++) if (ah[k].object.userData.altar) { ad = ah[k].distance; break; }
    var ch = frontierCrystal && frontierCrystal.revealed && !frontierCrystal.collected ? ray.intersectObject(frontierCrystal.g, true) : [], cd = Infinity, cref = null; for(k=0;k<ch.length;k++) if(ch[k].object.userData.frontierCrystal){cd=ch[k].distance;cref=frontierCrystal;break;}
    var oh = outpost && outpost.revealed && !outpost.claimed ? ray.intersectObject(outpost.g, true) : [], od = Infinity, oref = null; for(k=0;k<oh.length;k++) if(oh[k].object.userData.outpostFlag){od=oh[k].distance;oref=outpost;break;} var fr=regionFinds.filter(function(f){return !S.grayFinds[f.index]&&f.g.visible;}).map(function(f){return f.g;}), fh=fr.length?ray.intersectObjects(fr,true):[], fd=Infinity, fref=null; for(k=0;k<fh.length;k++){var fo=fh[k].object;while(fo&&!fo.userData.regionFindRef)fo=fo.parent;if(fo&&fo.userData.regionFindRef){fd=fh[k].distance;fref=fo.userData.regionFindRef;break;}}
    var dh = ray.intersectObjects(dr, true), dd = Infinity, dref = null;
    for (k = 0; k < dh.length; k++) if (dh[k].object.userData.dropRef) { dref = dh[k].object.userData.dropRef; dd = dh[k].distance; break; }
    var vr = villageNpcs.map(function(n){return n.g;}), vh = vr.length ? ray.intersectObjects(vr,true) : [], vd = Infinity, vref = null;
    for (k = 0; k < vh.length; k++) { var vo=vh[k].object; while(vo && !vo.userData.villager) vo=vo.parent; if(vo && vo.userData.villager){ vref=villageNpcs.filter(function(n){return n.g===vo;})[0]; vd=vh[k].distance; break; } }
    if (vref && vd <= gd && vd <= dd && vd <= ad && vd <= cd && vd <= od && vd <= fd) return { v: vref }; if (fref && fd <= gd && fd <= dd && fd <= ad && fd <= cd && fd <= od) return {f:fref};
    if (oref && od <= gd && od <= dd && od <= ad && od <= cd && od <= fd) return { o: oref };
    if (cref && cd <= gd && cd <= dd && cd <= ad && cd <= od && cd <= fd) return { c: cref };
    if (g && gd <= dd && gd <= ad && gd <= cd && gd <= od && gd <= fd) return { g: g };
    if (ad < Infinity && ad <= dd && ad <= cd && ad <= od && ad <= fd) return { a: altar };
    if (dref && dd <= fd) return { d: dref }; if (fref) return {f:fref};
    return null;
  }
  var joy = { id: 0, ox: 0, oy: 0, x: 0, y: 0 }, joyEl = $('joy'), joyKnob = $('joyKnob');
  function showJoy(on) { joyEl.style.display = on ? 'block' : 'none'; if (on) { joyEl.style.left = joy.ox + 'px'; joyEl.style.top = joy.oy + 'px'; moveJoy(0, 0); } }
  function moveJoy(x, y) { joyKnob.style.transform = 'translate(' + x + 'px,' + y + 'px)'; }
  if (isMobile) {
    var attackButton = document.createElement('button'); attackButton.id = 'mobileAttack'; attackButton.type = 'button'; attackButton.textContent = '⚔ Атаковать'; attackButton.setAttribute('aria-label', 'Атаковать ближайшую цель'); attackButton.title = 'Атаковать ближайшую цель';
    attackButton.style.cssText = 'position:fixed;right:16px;bottom:150px;z-index:35;width:86px;height:68px;border-radius:20px;border:2px solid #e5aa66;background:#442417ed;color:#fff4db;font:bold 17px sans-serif;box-shadow:0 3px 14px #000a;touch-action:manipulation';
    document.body.appendChild(attackButton);
    attackButton.addEventListener('pointerdown', function(e){e.stopPropagation();});
    attackButton.addEventListener('click', function(e){
      e.stopPropagation(); if (S.paused || S.dead || transitioning) return;
      var best=null, dist=Infinity;
      for(var i=0;i<goblins.length;i++){var g=goblins[i];if(g.dead)continue;var d=Math.hypot(g.x-player.x,g.z-player.z);if(d<dist){best=g;dist=d;}}
      if(best && dist<24){player.target=best;player.dest=null;player.pending=null;input.mode='attack';}
      else toast('Рядом нет врагов', '#ffd36b');
    });
  }
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  canvas.addEventListener('pointerdown', function (e) {
    sfxInit(); try { canvas.setPointerCapture(e.pointerId); } catch (er) {}
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); input.px = e.clientX; input.py = e.clientY;
    $('hint').classList.add('gone');
    if (e.pointerType === 'mouse' && e.button !== 0) { input.camDrag = true; return; }
    if (e.pointerType === 'touch') {
      if (pts.size === 2) { var pa = Array.from(pts.values()); pinchPrev = Math.hypot(pa[0].x-pa[1].x, pa[0].y-pa[1].y); pinchAng = Math.atan2(pa[1].y-pa[0].y, pa[1].x-pa[0].x); return; }
      var rc = canvas.getBoundingClientRect(), tp = pts.get(e.pointerId);
      tp.zone = (e.clientX - rc.left) < rc.width * 0.45 ? 'L' : 'R'; tp.sx = e.clientX; tp.sy = e.clientY; tp.t0 = performance.now(); tp.moved = 0; tp.touch = true;
      if (tp.zone === 'L' && !joy.id && !S.paused && !transitioning) { joy.id = e.pointerId; joy.ox = e.clientX - rc.left; joy.oy = e.clientY - rc.top; joy.x = joy.y = 0; showJoy(true); }
      return;
    }
    if (pts.size === 2) {
      input.down = false; var a = Array.from(pts.values());
      pinchPrev = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y); pinchAng = Math.atan2(a[1].y - a[0].y, a[1].x - a[0].x); return;
    }
    if (S.paused || transitioning) return;
    input.down = true;
    doTap(e.clientX, e.clientY);
  });
  function doTap(cx, cy) {
    var pk = pickAt(cx, cy);
    if (!pk) { var gpNear = groundAt(cx, cy), nearGob = null, nearDist = 2.2; if (gpNear) for (var gi = 0; gi < goblins.length; gi++) { var foe = goblins[gi]; if (foe.dead) continue; var fd = Math.hypot(foe.x - gpNear.x, foe.z - gpNear.z); if (fd < nearDist) { nearDist = fd; nearGob = foe; } } if (nearGob) pk = { g: nearGob }; }
    if (pk && pk.v) { player.target = null; player.dest = null; player.pending = null; input.mode = 'none'; talkToVillager(pk.v); }
    else if (pk && pk.f) { input.mode="none"; player.target=null; player.pending=pk.f; player.dest={x:pk.f.x,z:pk.f.z}; } else if (pk && pk.g) { player.target = pk.g; player.dest = null; player.pending = null; input.mode = 'attack'; }
    else if (pk && pk.a) { input.mode = 'none'; player.target = null; player.pending = pk.a; player.dest = { x: pk.a.x, z: pk.a.z }; }
    else if (pk && pk.c) { input.mode = 'none'; player.target = null; player.pending = pk.c; player.dest = { x: pk.c.x, z: pk.c.z }; }
    else if (pk && pk.o) { input.mode = 'none'; player.target = null; player.pending = pk.o; player.dest = { x: pk.o.x, z: pk.o.z }; }
    else if (pk && pk.d) { input.mode = 'none'; player.target = null; player.pending = pk.d; player.dest = { x: pk.d.x, z: pk.d.z }; }
    else {
      input.mode = 'move'; player.target = null; player.pending = null;
      var gp = groundAt(cx, cy);
      if (gp) { player.dest = { x: gp.x, z: gp.z }; addRing(gp.x, floorY(gp.x, gp.z), gp.z, 0xffd36b, 0.8, 0.4); }
    }
  }
  canvas.addEventListener('pointermove', function (e) {
    var p = pts.get(e.pointerId);
    if (!p) {
      if (e.pointerType === 'mouse' && !S.paused && !transitioning) { var pk = pickAt(e.clientX, e.clientY); input.hover = pk && pk.g ? pk.g : null; canvas.style.cursor = pk ? 'pointer' : 'crosshair'; }
      return;
    }
    var dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (p.touch) {
      p.moved += Math.abs(dx) + Math.abs(dy);
      if (pts.size === 2) { var pa = Array.from(pts.values()), pd = Math.hypot(pa[0].x-pa[1].x, pa[0].y-pa[1].y); if (pinchPrev && pd > 5) radius = Math.min(42, Math.max(5, radius * pinchPrev / pd)); pinchPrev = pd; return; }
      if (joy.id === e.pointerId) {
        var rc2 = canvas.getBoundingClientRect(), jx = e.clientX - rc2.left - joy.ox, jy = e.clientY - rc2.top - joy.oy, jl = Math.hypot(jx, jy), R0 = 48;
        if (jl > R0) { jx *= R0 / jl; jy *= R0 / jl; }
        joy.x = jx / R0; joy.y = jy / R0; moveJoy(jx, jy);
      } else if (p.zone === 'R' && p.moved > 6) { theta -= dx * 0.006 * camSens; phi = Math.min(1.3, Math.max(0.45, phi - dy * 0.005 * camSens)); }
      return;
    }
    if (input.camDrag) { theta -= dx * 0.006 * camSens; phi = Math.min(1.3, Math.max(0.45, phi - dy * 0.005 * camSens)); return; }
    if (pts.size === 2) {
      var a = Array.from(pts.values()), d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y), ang = Math.atan2(a[1].y - a[0].y, a[1].x - a[0].x);
      if (pinchPrev) radius = Math.min(42, Math.max(5, radius * pinchPrev / d));
      theta -= (ang - pinchAng) * camSens; pinchPrev = d; pinchAng = ang; return;
    }
    input.px = e.clientX; input.py = e.clientY;
  });
  function endPtr(e) {
    var tp = pts.get(e.pointerId);
    if (tp && tp.touch) {
      if (joy.id === e.pointerId) { if (!player.target && !player.pending) player.dest = null; joy.id = 0; joy.x = joy.y = 0; showJoy(false); }
      if (pts.size === 2) { pts.delete(e.pointerId); pinchPrev = 0; return; }
      if (e.type === 'pointerup' && tp.moved < 12 && performance.now() - tp.t0 < 350 && !S.paused && !transitioning) doTap(e.clientX, e.clientY);
      pts.delete(e.pointerId); return;
    }
    pts.delete(e.pointerId); pinchPrev = 0;
    if (pts.size === 0) { input.down = false; input.camDrag = false; }
    else if (pts.size === 1) { var r = Array.from(pts.values())[0]; input.px = r.x; input.py = r.y; }
  }
  canvas.addEventListener('pointerup', endPtr); canvas.addEventListener('pointercancel', endPtr);
  canvas.addEventListener('wheel', function (e) { e.preventDefault(); radius = Math.min(42, Math.max(5, radius * (1 + e.deltaY * 0.001))); }, { passive: false });
  window.addEventListener('keydown', function (e) {
    if (e.repeat && e.code !== 'ArrowLeft' && e.code !== 'ArrowRight') return;
    if (S.paused) return;
    if (/^Digit[0-9]$/.test(e.code)) { var dk = +e.code.slice(5); useSkill((dk === 0 ? 9 : dk - 1) + (e.shiftKey ? 10 : 0)); }
    else if (kbAct(e.code)) {
      var ka = kbAct(e.code); if (e.code === 'Space') e.preventDefault();
      if (ka === 'skills') { sfxInit(); togglePanel('skillPanel'); } else if (ka === 'pets') { sfxInit(); togglePanel('petPanel'); } else if (ka === 'tame') tameStart(); else if (ka === 'ride') rideToggle();
      else if (ka === 'inv') { sfxInit(); var heroBtn = $('nb-hero'); if (heroBtn) heroBtn.click(); }
      else if (ka === 'loot') { e.preventDefault(); collectNearby(); }
      else if (ka === 'ahit') ahitToggle(); else if (ka === 'apl') apToggle();
      else if (ka === 'music') { sfxInit(); Music.toggle(); } else if (ka === 'next') { sfxInit(); Music.next(); }
    }
    else if (e.code === 'Escape') closePanels();
    else if (e.code === 'ArrowLeft') input.camKey = -1; else if (e.code === 'ArrowRight') input.camKey = 1;
  });
  window.addEventListener('keyup', function (e) { if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') input.camKey = 0; });
  function holdBtn(id, v) {
    var b = $(id);
    b.addEventListener('pointerdown', function () { input.camKey = v; });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (n) { b.addEventListener(n, function () { input.camKey = 0; }); });
  }
  /* время суток: на 1-й глубине всегда закат, дальше случайно (закат или ночь) */
  function setTime(n) { mixTarget = n ? 1 : 0; }

  var _lhV = new THREE.Vector3(), _lhD = new THREE.Vector3(), _lhUp = new THREE.Vector3(0, 1, 0), _lhQ = new THREE.Quaternion();
  function collectNearby() {
    if (S.paused || transitioning || S.dead) return;
    sfxInit(); var n = 0, full = false;
    drops.slice().forEach(function (d) { if (Math.hypot(d.x - player.x, d.z - player.z) < 14) { if (tryPickup(d)) n++; else full = true; } });
    if (altar && !altar.used && Math.hypot(altar.x - player.x, altar.z - player.z) < 4) { useAltar(); n++; }
    if (!n && !full) toast('Рядом нет вещей', '#9a8a80');
  }
  $('b-loot').addEventListener('click', collectNearby);
  function placeCamera() {
    camera.position.set(camTarget.x + radius * Math.sin(phi) * Math.sin(theta), camTarget.y + radius * Math.cos(phi), camTarget.z + radius * Math.sin(phi) * Math.cos(theta));
    try { var hc = H(camera.position.x, camera.position.z) + 1.6; if (camera.position.y < hc) camera.position.y = hc; } catch (e) {}
    camera.lookAt(camTarget);
  }
  function resize() {
    var w = stage.clientWidth || 1, h = stage.clientHeight || 1; VW = w; VH = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.fov = camera.aspect < 0.9 ? 62 : 45;
    if (camera.aspect < 0.9 && document.body.classList.contains('creating')) camera.setViewOffset(w, h, 0, Math.round(h * 0.27), w, h); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }
  if (window.ResizeObserver) new ResizeObserver(resize).observe(stage); else window.addEventListener('resize', resize);
  resize();

  /* ================= ОБНОВЛЕНИЕ ГЕРОЯ ================= */
  function angLerp(a, b, k) { var d = Math.atan2(Math.sin(b - a), Math.cos(b - a)); return a + d * k; }
  var depthRequested = false;
  function updatePlayer(dt, t) {
    if (S.dead) {
      S.deadT = Math.max(0, S.deadT - dt); pg.rotation.z = Math.min(1.4, (3.2 - S.deadT) * 4);
      pg.position.set(player.x, player.y, player.z); return;
    }
    var i, mage = atkCast(), hs = heroScale();
    updateSkills(dt);
    for (i = 0; i < 40; i++) if (S.cd[i] > 0) S.cd[i] = Math.max(0, S.cd[i] - dt);
    if (S.rage > 0) S.rage -= dt;
    player.atkCd -= dt; if (player.swing > 0) player.swing -= dt;
    S.sinceHit += dt;
    S.hp = Math.min(S.maxHp, S.hp + ((S.sinceHit > 5 ? 0.012 * S.maxHp : 0.004 * S.maxHp) + (S.rg || 0) * S.maxHp) * dt); S.mp = Math.min(S.maxMp, S.mp + (3 + S.maxMp * 0.01) * dt);
    var spd = 6 * (1 + S.spdB) * (S.rage > 0 ? 1.15 : 1) * (1 + 0.04 * S.tier) * rideMul();

    if (input.down && input.mode === 'move') {
      var gp = groundAt(input.px, input.py); if (gp) { player.dest = { x: gp.x, z: gp.z }; player.pending = null; }
    }
    var joyMove = false;
    if (!canStand(player.x, player.z)) unstick();
    if (joy.id && (Math.abs(joy.x) > 0.15 || Math.abs(joy.y) > 0.15)) {
      joyMove = true;
      var fx = -Math.sin(theta), fz = -Math.cos(theta), rx = Math.cos(theta), rz = -Math.sin(theta), mx = fx * -joy.y + rx * joy.x, mz = fz * -joy.y + rz * joy.x, ml = Math.hypot(mx, mz) || 1;
      player.target = null; player.pending = null; player.dest = { x: player.x + mx / ml * 3, z: player.z + mz / ml * 3 };
    } else if (joy.id && player.dest && !player.target && !player.pending) player.dest = null;
    if (autoHit && !player.target && !player.pending && !player.dest && !joyMove && !S.dead && !S.paused && !transitioning && !(input.down && input.mode === 'move')) { var ahT = ahitPick(); if (ahT) { player.target = ahT; input.mode = 'attack'; } }
    try { heroClassTick(dt); } catch (hcE) {}
    try { if (!joyMove && !(input.down && input.mode === 'move')) apTick(dt); else if (AP.on) apPause = 2.5; } catch (apE) { AP.on = false; perfErr && perfErr('ap', apE); }
    var tg = player.target;
    if (tg && tg.dead) { player.target = null; tg = null; }
    if (tg) {
      var tdx = tg.x - player.x, tdz = tg.z - player.z, td = Math.hypot(tdx, tdz);
      player.face = Math.atan2(tdx, tdz);
      if (td <= attackRange(tg)) { player.dest = null; if (player.atkCd <= 0) doAttack(tg); }
      else player.dest = { x: tg.x, z: tg.z };
    }
    if (player.pending) {
      var pdr = player.pending;
      if (pdr.isRegionFind) { if (S.grayFinds[pdr.index]) { player.pending=null; player.dest=null; } else if (Math.hypot(pdr.x-player.x,pdr.z-player.z)<2.5) collectRegionFind(pdr); else player.dest={x:pdr.x,z:pdr.z}; } else if (pdr.isAltar) {
        if (Math.hypot(pdr.x - player.x, pdr.z - player.z) < 3.0) { player.pending = null; player.dest = null; useAltar(); } else player.dest = { x: pdr.x, z: pdr.z };
      } else if (pdr.isOutpost && pdr === outpost) {
        if (!pdr.revealed || !LV.cleared) { player.pending = null; player.dest = null; }
        else if (Math.hypot(pdr.x - player.x, pdr.z - player.z) < 3.2) { player.pending = null; player.dest = null; claimOutpost(); }
        else player.dest = { x: pdr.x, z: pdr.z };
      } else if (pdr.g && pdr.shard && pdr === frontierCrystal) {
        if (!pdr.revealed || !LV.cleared) { player.pending = null; player.dest = null; }
        else if (Math.hypot(pdr.x - player.x, pdr.z - player.z) < 24.0) { player.pending = null; player.dest = null; collectFrontierCrystal(); }
        else player.dest = { x: pdr.x, z: pdr.z };
      } else if (drops.indexOf(pdr) < 0) player.pending = null;
      else if (Math.hypot(pdr.x - player.x, pdr.z - player.z) < 1.7) { player.pending = null; player.dest = null; if (!tryPickup(pdr)) { pdr.skip = true; if (S.bag.length >= S.bagMax && !S.autoM) bagFullHint(); } }
      else player.dest = { x: pdr.x, z: pdr.z };
    }
    player.moving = false;
    if (player.dest) {
      var hd = (joyMove || BF.phase || BF.fly || BF.water) ? player.dest : navHead(player.dest, dt);
      var dx = hd.x - player.x, dz = hd.z - player.z, d = Math.hypot(dx, dz), dd0 = Math.hypot(player.dest.x - player.x, player.dest.z - player.z);
      if (dd0 < 0.14) { player.dest = null; player.route = null; }
      else {
        var step = Math.min(Math.max(d, 0.05), spd * dt), px0 = player.x, pz0 = player.z;
        var moved = slideMove(player, dx / (d || 1), dz / (d || 1), step, 0.4 * hs);
        if (!tg) player.face = Math.atan2(dx, dz);
        if (moved) { player.moving = true; player.stuckT = 0; } else { player.stuckT = (player.stuckT || 0) + dt; if (!input.down && player.stuckT > 1.2) { player.dest = null; player.route = null; } }
      }
    }
    if (player.moving) {
      var pnx = player._ex === undefined ? 1 : Math.hypot(player.x - player._ex, player.z - player._ez) / Math.max(dt, 1e-3);
      player._vs = (player._vs === undefined ? spd : player._vs) * 0.8 + pnx * 0.2;
      if (player._vs < spd * 0.2) { player._slowT = (player._slowT || 0) + dt; player.moving = false; if (player._slowT > 1.2) { player._slowT = 0; player.dest = null; player.route = null; player.pending = null; if (player.target) { player.target.apSkip = true; player.target = null; } } }
      else player._slowT = 0;
    } else { player._vs = spd; player._slowT = 0; }
    player._ex = player.x; player._ez = player.z;
    var ty = H(player.x, player.z); if ((BF.water || BF.fly) && P.liqLevel !== undefined && P.b.id !== 'lava' && ty < P.liqLevel) ty = P.liqLevel; if (BF.fly) ty = Math.max(ty, P.liqLevel || 0) + 2.6 + Math.sin(t * 3) * 0.25;
    var heightDelta = ty - player.y;
    var heightFollow = heightDelta > 0 ? 48 : 18;
    player.y += heightDelta * Math.min(1, dt * heightFollow);
    pg.position.set(player.x, player.y + (!usingWayfarer() && player.moving ? Math.abs(Math.sin(t * 13)) * 0.07 * hs : 0), player.z);
    pg.rotation.y = angLerp(pg.rotation.y, player.face, Math.min(1, dt * 16));
    if (usingWayfarer()) {
      if (knightLock > 0) knightLock = Math.max(0, knightLock - dt);
      if (player.swing > 0 && knightSwingLast <= 0 && !(knightCurrent === 'cast_a_spell' && knightLock > 0.30)) knightPlay(mage && S.wt !== 3 && knightClips.cast_a_spell ? 'cast_a_spell' : (S.wt === 3 && knightClips.km_attack_thrust ? 'km_attack_thrust' : 'km_attack_slash_sword'), true);
      else if (knightLock <= 0) knightPlay(player.moving ? 'km_walk_forward_sword' : 'idle_sword', false);
      knightSwingLast = player.swing; knightMixer.update(dt);
      syncWayfarerGear();
    }
    if (pBody) pBody.rotation.x = player.moving ? 0.12 : 0;
    if (heroLegs) { var lw = player.moving ? Math.sin(t * 12) * 0.7 : 0; heroLegs[0].rotation.x = lw; heroLegs[1].rotation.x = -lw; }
    if (armPivot) {
      var idleR = mage ? Math.sin(t * 2) * 0.04 : -0.35 + Math.sin(t * 2) * 0.04 + (player.moving ? Math.sin(t * 13) * 0.25 : 0), swR = idleR, swL = idleR - (mage ? 0 : 0.05);
      if (player.swing > 0) {
        var pr2 = 1 - player.swing / (mage ? 0.3 : (player.swingMax || 0.28));
        var sv = mage ? Math.sin(pr2 * Math.PI) * 0.9 : (lhG && S.wt === 1 ? -2.2 + pr2 * 3.3 : -1.7 + pr2 * 2.7);
        if (ovG && ovG.userData.dual && player.hand === 1) swL = sv; else swR = sv;
      }
      armPivot.rotation.x = swR;
      if (ovG && ovG.userData.dual) ovG.rotation.x = swL;
      if (lhG && lhGrip) {
        pm.updateMatrixWorld(true); lhGrip.getWorldPosition(_lhV); pm.worldToLocal(_lhV);
        var sx = lhSh.x, sy = lhSh.y, dx = _lhV.x - sx, dy = _lhV.y - sy, dz = _lhV.z, dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.01;
        lhArm.position.set(sx + dx / 2, sy + dy / 2, dz / 2); lhArm.scale.set(1, dl, 1);
        _lhQ.setFromUnitVectors(_lhUp, _lhD.set(dx / dl, dy / dl, dz / dl)); lhArm.quaternion.copy(_lhQ);
        lhHand.position.copy(_lhV);
      }
    }
    auraMat.color.setHex(S.rage > 0 ? 0xff4a3a : (S.path ? LOOKS[S.path][S.look].glow : 0xffc27a)); auraMat.opacity = S.rage > 0 ? 0.9 : 0.5;
    aura.scale.setScalar((1 + Math.sin(t * 4) * 0.05 + (S.rage > 0 ? 0.25 : 0)) * hs);
    [sharpGlow, knightSharpGlow].forEach(function (sg) { if (!sg) return; var sp = sg.userData.sharp || 1, pulse = 0.86 + Math.sin(t * 4.2 + sp) * 0.14; sg.material.opacity = (0.58 + sp * 0.035) * pulse; sg.scale.setScalar((0.85 + sp * 0.10) * pulse); });
    if (sharpLight && sharpGlow) sharpLight.intensity = (0.65 + (sharpGlow.userData.sharp || 1) * 0.18) * (0.9 + Math.sin(t * 4.2) * 0.1);
    if (knightSharpLight && knightSharpGlow) knightSharpLight.intensity = (0.8 + (knightSharpGlow.userData.sharp || 1) * 0.2) * (0.9 + Math.sin(t * 4.2) * 0.1);

    /* портал */
    if (portal && !depthRequested) {
      var pd = Math.hypot(player.x - portal.x, player.z - portal.z);
      if (pd < 2.3) {
        if (portal.active) { depthRequested = true; enterPortal(); }
        else if (portal.hintT <= 0) { portal.hintT = 6; toast('Портал запечатан: зачистите все места (' + LV.clearedN + ' из ' + LV.n + ')', '#b9a6ff'); }
      }
      if (portal.hintT > 0) portal.hintT -= dt;
    }
    if (frontierCrystal && frontierCrystal.revealed && !frontierCrystal.collected && LV && LV.cleared && Math.hypot(player.x-frontierCrystal.x,player.z-frontierCrystal.z)<24.0) collectFrontierCrystal();
  }

  /* ================= ОБНОВЛЕНИЕ ГОБЛИНОВ ================= */
  function moveG(g, tx, tz, sp, dt) {
    if (!canStand(g.x, g.z) && nav) { var nn = navNearest(g.x, g.z); if (nn >= 0) { g.x = -HALF + ((nn % nav.n) + 0.5) * nav.cs; g.z = -HALF + (Math.floor(nn / nav.n) + 0.5) * nav.cs; } }
    if (g.pth) {
      g.pthT -= dt; var wp = g.pth[0];
      while (wp && Math.hypot(wp.x - g.x, wp.z - g.z) < 0.7) { g.pth.shift(); wp = g.pth[0]; }
      if (!wp || g.pthT <= 0) g.pth = null; else { tx = wp.x; tz = wp.z; }
    }
    var dx = tx - g.x, dz = tz - g.z, d = Math.hypot(dx, dz);
    if (d < 0.05) return;
    var step = Math.min(d, sp * dt), ox = g.x, oz = g.z, ux = dx / d, uz = dz / d;
    if (g.sideT > 0) { g.sideT -= dt; var ca = Math.cos(g.sideA), sa = Math.sin(g.sideA), rx = ux * ca - uz * sa, rz = ux * sa + uz * ca; ux = rx; uz = rz; }
    tryMove(g, g.x + ux * step, g.z + uz * step, 0.45);
    if (step > 0.002 && Math.hypot(g.x - ox, g.z - oz) < step * 0.4) {
      g.stuck = (g.stuck || 0) + dt; g.stuckTot = (g.stuckTot || 0) + dt; if (g.state === 'return') g.returnStuck = (g.returnStuck || 0) + dt;
      if (g.stuckTot > 0.8 && !g.pth && !(g.pathCd > 0) && performance.now() - pfLast > 100) { pfLast = performance.now(); g.stuckTot = 0; g.pathCd = 2; var pp = findPath(g.x, g.z, tx, tz); if (pp && pp.length) { g.pth = pp; g.pthT = 8; g.sideT = 0; } else g.pathCd = 1.5; }
      if (g.stuck > 0.2 && !(g.sideT > 0)) { g.sideSgn = g.sideSgn ? -g.sideSgn : (R() < 0.5 ? -1 : 1); g.sideA = g.sideSgn * 1.35; g.sideT = 0.9; g.stuck = 0; }
    } else { g.stuck = 0; g.stuckTot = Math.max(0, (g.stuckTot || 0) - dt); g.returnStuck = 0; }
    if (g.pathCd > 0) g.pathCd -= dt;
    g.face = Math.atan2(dx, dz); g.moving = true;
  }
  function disposeMesh(m) { m.traverse(function (o) { if (o.geometry && o.geometry.dispose && !isShared(o.geometry)) o.geometry.dispose(); }); }
  function isShared(geo) { for (var k in GG) if (GG[k] === geo) return true; return false; }
  var SAFE_R = 10;
  function updateGoblins(dt, t) {
    var i, j, g;
    if (!LV.cleared) for (i = respawnQ.length - 1; i >= 0; i--) {
      respawnQ[i] -= dt;
      if (respawnQ[i] <= 0 && aliveCount() < 4) {
        respawnQ.splice(i, 1); spawned++;
        var a = R() * 6.283, rr = R() * 2;
        var sp = spawnGoblin(mineFront.x + Math.cos(a) * rr, mineFront.z + Math.sin(a) * rr, false, -1, LV.midLvl, { type: pickType({ idx: 9 }) });
        addRing(sp.x, sp.y, sp.z, 0x3a2a1a, 1.8, 0.6);
      }
    }
    for (i = goblins.length - 1; i >= 0; i--) {
      g = goblins[i];
      if (g.dead) {
        g.deadT += dt; g.mesh.rotation.x = -Math.min(1.5, g.deadT * 5); g.mesh.position.y = g.y - Math.max(0, g.deadT - 0.8) * 0.9;
        if (g.deadT > 1.8) { scene.remove(g.mesh); goblins.splice(i, 1); }
        continue;
      }
      if (g.isHut) { hutTick(g, dt); continue; }
      var dxp = player.x - g.x, dzp = player.z - g.z, dp = Math.hypot(dxp, dzp), homeD = Math.hypot(g.x - g.hx, g.z - g.hz);
      if (dp > (isMobile || LITE ? 42 : 60)) { g.mesh.visible = false; if (g.state === 'chase') { g.state = 'return'; g.pth = null; g.pathCd = 0; } if (g.state !== 'return') continue; }
      else g.mesh.visible = !(GFX.near && dp > 30);
      g.moving = false; extPassive(g, dt); g.atkCd -= dt; if (g.swing > 0) g.swing -= dt; if (g.flash > 0) g.flash -= dt;
      var safe = !g.lvlBoss && Math.hypot(player.x - FIRE.x, player.z - FIRE.z) < SAFE_R; if (g.hitT > 0) g.hitT -= dt;
      if ((S.dead || safe) && g.state === 'chase') { g.state = 'return'; g.pth = null; g.pathCd = 0; }
      if (g.treasureKind && !S.dead && !safe && dp < 13) {
        var escape = Math.atan2(-dzp,-dxp);
        for (var turn = 0; turn < 3; turn++) {
          var direction = escape + (turn === 1 ? 0.9 : turn === 2 ? -0.9 : 0);
          var nx = g.x + Math.cos(direction) * 3, nz = g.z + Math.sin(direction) * 3;
          if (Math.hypot(nx-g.hx,nz-g.hz) > 15 || !canStand(nx,nz) || obsBlocked(nx,nz,0.45)) continue;
          moveG(g,nx,nz,g.speed,dt);
          break;
        }
        g.state = 'idle';
        g.treasureDelay -= dt;
        if (g.treasureKind === 'gold' && g.moving && g.treasureCoins < 4 && g.treasureDelay <= 0) {
          g.treasureCoins++;
          g.treasureDelay = 1.1;
          spawnGoldDrop(g.x,g.z,3 * treasureGoldBase(g));
        }
      } else if (g.state === 'idle') {
        if (!S.dead && !safe && dp < g.aggro) g.state = 'chase';
        else {
          g.wt -= dt;
          if (g.wt <= 0) { g.wt = 3 + R() * 4; var wa = R() * 6.283, wr = R() * (g.camp >= 0 ? 2.5 : 4); g.wx = g.hx + Math.cos(wa) * wr; g.wz = g.hz + Math.sin(wa) * wr; if (!canStand(g.wx, g.wz) || obsBlocked(g.wx, g.wz, 0.45)) { g.wx = g.hx; g.wz = g.hz; } }
          if (Math.hypot(g.wx - g.x, g.wz - g.z) > 0.4) moveG(g, g.wx, g.wz, g.speed * 0.4, dt);
        }
      } else if (g.state === 'chase') {
        if (dp > g.aggro * 2.2 || homeD > 32) { g.state = 'return'; g.pth = null; g.pathCd = 0; }
        else if (g.ext && extAI(g, dt, dp, dxp, dzp)) { }
        else if (dp <= 1.5 * g.baseScale + 0.2 + (heroScale() - 1) * 0.4) {
          g.face = Math.atan2(dxp, dzp);
          if (g.atkCd <= 0) { g.atkCd = 1.15 + R() * 0.3; g.swing = 0.3; damagePlayer(g.dmg, g.lvl, g.pierce); }
        } else moveG(g, player.x, player.z, g.speed, dt);
      } else {
        moveG(g, g.hx, g.hz, g.speed * 0.9, dt);
        if (g.returnStuck > 3 && homeD > 1.2) { var ni = navNearest(g.hx, g.hz); if (ni >= 0) { g.x = -HALF + ((ni % nav.n) + 0.5) * nav.cs; g.z = -HALF + (Math.floor(ni / nav.n) + 0.5) * nav.cs; g.pth = null; g.stuckTot = 0; g.returnStuck = 0; g.pathCd = 0; } }
        if (homeD < 1.2) { g.state = 'idle'; if (!(g.hitT > 0)) g.hp = g.maxHp; }
        else if (!S.dead && !safe && dp < g.aggro * 0.6) g.state = 'chase';
      }
      for (j = i + 1; j < goblins.length; j++) {
        var o = goblins[j]; if (o.dead || o.isHut) continue;
        var sx = g.x - o.x, sz = g.z - o.z, sd = Math.hypot(sx, sz);
        if (sd < 0.9 && sd > 0.001) { var push = (0.9 - sd) * 0.5; g.x += sx / sd * push; g.z += sz / sd * push; o.x -= sx / sd * push; o.z -= sz / sd * push; }
      }
      var minD = 0.85 * heroScale();
      if (dp < minD && dp > 0.001 && !S.dead) { g.x -= dxp / dp * (minD - dp); g.z -= dzp / dp * (minD - dp); }
      g.y = H(g.x, g.z);
      g.mesh.position.set(g.x, g.y, g.z); g.mesh.rotation.y = angLerp(g.mesh.rotation.y, g.face, Math.min(1, dt * 12));
      if (g.spawnT < 0.4) { g.spawnT += dt; g.mesh.scale.setScalar(g.baseScale * Math.max(0.2, g.spawnT / 0.4)); }
      else g.mesh.scale.setScalar(g.baseScale * (g.flash > 0 ? 1.12 : 1));
      var lg = g.mesh.userData.legs, sw = g.moving ? Math.sin(t * 12 + g.ph) * 0.7 : 0;
      lg[0].rotation.x = sw; lg[1].rotation.x = -sw;
      g.mesh.userData.arm.rotation.x = g.swing > 0 ? -1.7 + (1 - g.swing / 0.3) * 2.6 : -0.4 + (g.moving ? Math.sin(t * 12 + g.ph) * 0.3 : 0);
      g.mesh.userData.body.position.y = 0.66 + (g.moving ? Math.abs(Math.sin(t * 12 + g.ph)) * 0.05 : 0);
    }
    extTick(dt);
  }


// ===== routes =====
// Миникарта, переходы и святилище. Проверяйте возврат на открытые глубины.
  /* ================= МИНИКАРТА ================= */
  var mini = $('mini'), mctx = mini.getContext('2d'), MS = mini.width;
  function mp(x, z) { return [(x + HALF) / (HALF * 2) * MS, (z + HALF) / (HALF * 2) * MS]; }
  function dot(x, z, r, col) { var q = mp(x, z); mctx.beginPath(); mctx.arc(q[0], q[1], r, 0, 6.283); mctx.fillStyle = col; mctx.fill(); }
  function drawMini() {
    if (!LV) return;
    mctx.save(); mctx.clearRect(0, 0, MS, MS);
    mctx.beginPath(); mctx.arc(MS / 2, MS / 2, MS / 2, 0, 6.283); mctx.clip();
    mctx.fillStyle = '#10202c'; mctx.fillRect(0, 0, MS, MS);
    mctx.translate(MS / 2, MS / 2); mctx.rotate(theta); mctx.scale(1.5, 1.5); mctx.translate(-MS / 2, -MS / 2);
    mctx.imageSmoothingEnabled = true; mctx.drawImage(baseMap, 0, 0, MS, MS);
    mctx.strokeStyle = 'rgba(240,215,150,.55)'; mctx.lineWidth = 2;
    P.roads.forEach(function (r) { var a = mp(r[0].x, r[0].z), b = mp(r[1].x, r[1].z); mctx.beginPath(); mctx.moveTo(a[0], a[1]); mctx.lineTo(b[0], b[1]); mctx.stroke(); });

    dot(FIRE.x, FIRE.z, 5, '#ff9a3c'); if (glade) dot(glade.x, glade.z, 5, '#ff9ad0');
    camps.forEach(function (c) {
      var p = mp(c.x, c.z); mctx.beginPath(); mctx.arc(p[0], p[1], 5, 0, 6.283); mctx.lineWidth = 2;
      mctx.strokeStyle = c.cleared ? '#8fd68a' : '#ff6a4a'; mctx.stroke();
      if (c.cleared) { mctx.beginPath(); mctx.arc(p[0], p[1], 2.5, 0, 6.283); mctx.fillStyle = '#8fd68a'; mctx.fill(); }
    });
    if (portal && (portal.active || Math.hypot(player.x - portal.x, player.z - portal.z) < 40)) {
      var pp = mp(portal.x, portal.z), pulse = 6 + Math.sin(performance.now() / 260) * (portal.active ? 2.2 : 0.6);
      mctx.beginPath(); mctx.arc(pp[0], pp[1], pulse, 0, 6.283); mctx.fillStyle = portal.active ? '#c9a6ff' : '#5a4a7a'; mctx.fill(); mctx.lineWidth = 2; mctx.strokeStyle = '#fff'; mctx.stroke();
    }
    for (var i = 0; i < goblins.length; i++) if (!goblins[i].dead) dot(goblins[i].x, goblins[i].z, goblins[i].boss ? 7 : 4, goblins[i].boss ? '#ff4a2a' : '#e0453a');
    var q = mp(player.x, player.z); mctx.beginPath(); mctx.arc(q[0], q[1], 6, 0, 6.283); mctx.fillStyle = '#ffffff'; mctx.fill(); mctx.lineWidth = 2; mctx.strokeStyle = '#1a1a1a'; mctx.stroke();
    mctx.beginPath(); mctx.moveTo(q[0] + Math.sin(player.face) * 11, q[1] + Math.cos(player.face) * 11); mctx.lineTo(q[0] + Math.sin(player.face + 2.5) * 6, q[1] + Math.cos(player.face + 2.5) * 6);
    mctx.lineTo(q[0] + Math.sin(player.face - 2.5) * 6, q[1] + Math.cos(player.face - 2.5) * 6); mctx.closePath(); mctx.fillStyle = '#ffd36b'; mctx.fill();
    mctx.restore();
  }

  /* ================= СМЕНА УРОВНЯ ================= */
  var fadeEl = $('fade'), cardEl = $('lvlcard'), cardTimer = 0;

  /* Маршруты лагерей */
  var ROUTE_MILESTONES = { 5: 10, 10: 25, 25: 50, 50: 100, 100: 200 };
  function expeditionState() {
    if (!S.expedition) S.expedition = { anchors: {1:true}, back:1, shops:{} };
    var state = S.expedition;
    if (!state.routes) {
      state.routes = {}; state.routeSeen = {};
      // Старые сохранения не фиксировали победу над каждым контрольным боссом.
      // Новый путь открывается только при победе на нужной глубине.
      saveDirty = true;
    }
    if (!state.routeSeen) state.routeSeen = {};
    return state;
  }
  function expeditionActive() { return GAME_MODE !== 'travel' && LV && !LV.arena && !LV.world && !isDragonDepth(LV.depth); }
  var ROUTE_STEPS = [5, 10, 25, 50, 100];
  function routeStep(c) { return ROUTE_STEPS[c.idx % ROUTE_STEPS.length]; }
  function routeUnlocked(c) {
    var step = routeStep(c);
    return !!(expeditionActive() && LV.depth >= ROUTE_MILESTONES[step] && expeditionState().routes[step]);
  }
  function routeNotice(step) {
    var cover = document.createElement('div');
    cover.id = 'routeUnlockNotice'; cover.setAttribute('role', 'dialog'); cover.setAttribute('aria-modal', 'true');
    cover.style.cssText = 'position:fixed;inset:0;z-index:230;display:grid;place-items:center;padding:16px;background:rgba(7,4,8,.78)';
    cover.innerHTML = '<section style="width:min(92vw,440px);padding:22px;border:1px solid #d4a967;border-radius:16px;background:linear-gradient(145deg,#2c1b19,#130e13);box-shadow:0 20px 70px #000;color:#f8e6ca;text-align:center"><h2 style="margin:0 0 12px;color:#ffd894;font-size:clamp(20px,5vw,26px)">Открыт быстрый путь: +' + step + ' глубин</h2><p style="line-height:1.55;margin:0 0 18px;font-size:16px">Ищи лагерь с меткой → +' + step + '. Зачисти его — появится кольцо перехода. Войди в кольцо, чтобы перескочить на ' + step + ' глубин вперёд. Чтобы вернуться, открой карту кампании и выбери пройденную точку.</p><button class="btn go" type="button" style="min-width:145px">Понятно</button></section>';
    var wasPaused = S.paused; S.paused = true; document.body.appendChild(cover);
    cover.querySelector('button').addEventListener('click', function () { cover.remove(); S.paused = wasPaused; });
    cover.querySelector('button').focus();
  }
  function routeUnlockAt(depth) {
    if (GAME_MODE === 'travel' || !LV || LV.arena || LV.world) return;
    var state = expeditionState();
    ROUTE_STEPS.forEach(function (step) {
      if (ROUTE_MILESTONES[step] !== depth || state.routes[step]) return;
      state.routes[step] = true;
      if (!state.routeSeen[step]) { state.routeSeen[step] = true; routeNotice(step); }
      saveGame();
    });
  }
  function expeditionConquer(c) {
    if (!expeditionActive()) return;
    expeditionState().anchors[LV.depth] = true; metaDepth(LV.depth);
    if (window.honestDepth) window.honestDepth(LV.depth);
    saveDirty = true;
  }
  function expeditionBuild(){
    if(GAME_MODE==='travel')return;
    expeditionState();
    if(!expeditionActive())return;
    camps.forEach(function(c){
      var geo=new THREE.TorusGeometry(1.3,.12,6,20), mat=new THREE.MeshBasicMaterial({color:0x9b79ff});track(geo);track(mat);
      var ring=new THREE.Mesh(geo,mat);ring.position.set(c.x+2,c.y+1.5,c.z);worldRoot.add(ring);ring.visible=!!(routeUnlocked(c)&&c.cleared);c.routeRing=ring;
    });
  }
  function expeditionTick(){
    if(!expeditionActive())return;
    camps.forEach(function(c){if(c.routeRing){c.routeRing.visible=!!(routeUnlocked(c)&&c.cleared);c.routeRing.material.color.setHex(0x80ffc0);}var t=c.tag;if(routeUnlocked(c)&&t&&!t.textContent.includes('→')){t.appendChild(document.createTextNode(' → +'+routeStep(c)));}});
    if(transitioning||S.dead||S.paused)return;
    for(var i=0;i<camps.length;i++){var c=camps[i];if(!routeUnlocked(c)||!c.cleared||c.routeUsed||Date.now()<(c.routeOpenAt||0))continue;if(Math.hypot(player.x-(c.x+2),player.z-c.z)<1.5){c.routeUsed=true;var dest=Math.min(100000,LV.depth+routeStep(c));if(dest===LV.depth)return;expeditionState().back=LV.depth;saveGame();startLevel(dest,false);return;}}
  }

  function buildLevelNow(depth) { skClear();
    clearEnemies();
    genLevel(depth); teleLevel(); obRemember(depth); obBuild(); if (GAME_MODE === 'travel' || expeditionState().anchors[depth]) metaDepth(depth);
    if (altarTag) altarTag.remove();
    altarTag = document.createElement('div'); altarTag.className = 'ctag altar'; $('floaters').appendChild(altarTag);
    if (portalTag) portalTag.remove();
    portalTag = document.createElement('div'); portalTag.className = 'ctag portal'; portalTag.style.color = '#d8c4ff'; portalTag.style.pointerEvents = 'auto'; portalTag.style.cursor = 'pointer'; portalTag.title = 'Открыть перемещение по глубинам';
    portalTag.addEventListener('click', function (ev) {
      ev.stopPropagation();
      if (!LV || !portal) return;
      if (Math.hypot(player.x - portal.x, player.z - portal.z) <= OB_INTERACT_RANGE) obOpen();
      else toast('Подойди к святилищу ближе (' + OB_INTERACT_RANGE + ' м).', '#d8c4ff');
    });
    $('floaters').appendChild(portalTag);
    var b = LV.b;
    var nightN = depth > 1 && Math.random() < 0.5 ? 1 : 0; mix = nightN; mixTarget = nightN; applyState(nightN);
    var villagePrologue = S.prologueStage === 1 && depth === 1, castleScene = !!LV.castle;
    $('ttl').textContent = villagePrologue ? 'Пограничная деревня' : b.title;
    spawnLevelEnemies(); if(!castleScene) expeditionBuild();
    player.x = HERO0.x; player.z = HERO0.z; player.y = H(player.x, player.z); player.dest = null; player.target = null; player.pending = null; player.face = 2.4;
    camTarget.set(player.x, player.y + 1, player.z); pg.position.set(player.x, player.y, player.z);
    if (!playerLight) { playerLight = new THREE.PointLight(0xffe2b0, 1, 18, 2); playerLight.position.set(0, 2.2, 0); pg.add(playerLight); }
    applyState(0);
    $('lcSmall').textContent = castleScene ? 'Королевская резиденция' : 'Глубина ' + depth; $('lcTitle').textContent = b.title; $('lcSub').textContent = b.sub;
    $('lcTitle').textContent = villagePrologue ? 'Пограничная деревня' : b.title;
    if (villagePrologue) $('lcSub').textContent = 'Гоблины напали на поселение. Очисти лагеря и победи их вожака у алтаря.';
    if(castleScene) $('lcSub').textContent=S.barrierActivated?chapter2Objective():'Найди короля Эдгара и поговори с ним о будущем королевства.';
    cardEl.classList.add('on'); clearTimeout(cardTimer); cardTimer = setTimeout(function () { cardEl.classList.remove('on'); }, 3800);
    Music.forDepth(depth);
    S.hp = Math.max(S.hp, S.maxHp * 0.5); homeCd = 0;
    refreshAll(); saveGame(); if (kaG.parent !== scene) scene.add(kaG); try { gfxApply(); renderer.compile(scene, camera); } catch (er) {}
    depthRequested = false;
  }
  function offerFullscreenReturn(){
    if(document.fullscreenElement||document.webkitFullscreenElement)return;
    var b=document.getElementById('resumeFullscreen');
    if(!b){b=document.createElement('button');b.id='resumeFullscreen';b.type='button';b.textContent='⛶ Вернуться на весь экран';b.style.cssText='position:fixed;right:14px;bottom:68px;z-index:90;padding:9px 13px;border:1px solid #d5a35b;border-radius:10px;background:#241912;color:#ffe0a6;font:700 13px sans-serif;box-shadow:0 4px 16px #0009;cursor:pointer';document.body.appendChild(b);b.addEventListener('click',function(){var full=$('b-full');if(full)full.click();setTimeout(function(){if(document.fullscreenElement||document.webkitFullscreenElement)b.remove();},350);});}
  }
  window.__offerFullscreenReturn=offerFullscreenReturn;
  function startLevel(depth, instant) {
    var wasFullscreen=!!(document.fullscreenElement||document.webkitFullscreenElement);
    transitioning = true;
    if (instant) { buildLevelNow(depth); setTimeout(function () { transitioning = false; }, 50); return; }
    fadeEl.classList.add('on');
    setTimeout(function () {
      buildLevelNow(depth);
      setTimeout(function () { fadeEl.classList.remove('on'); transitioning = false; if(wasFullscreen&&!(document.fullscreenElement||document.webkitFullscreenElement))offerFullscreenReturn(); }, 250);
    }, 650);
  }
  function enterPortal() {
    sfx('portal'); addRing(portal.x, portal.y, portal.z, 0xc9a6ff, 5, 0.9);
    player.dest = null; player.target = null; input.down = false;
    if (GAME_MODE !== 'travel') expeditionState().back = LV.depth;
    if(S.prologueStage===2 && LV.depth===1) S.prologueStage=3;
    startLevel(LV.depth + 1, false);
  }

  /* ===== Святилище переходов v1.2.64 ===== */
  var obeliskMesh = null, obeliskTag = null, obeliskPanel = null;
  var OB_MAX_JUMP = 1000;
  var OB_INTERACT_RANGE = 50;
  var OB_HIST_KEY = 'sunset-depth-history-v1-char-' + activeCharacter;
  function obHistory(){try{var a=JSON.parse(localStorage.getItem(OB_HIST_KEY)||'[1]');return Array.isArray(a)?Array.from(new Set(a.map(Number).filter(function(n){return n>=1&&n<=100000;}))).sort(function(a,b){return a-b;}):[1];}catch(e){return [1];}}
  function obRemember(d){var a=obHistory();if(a.indexOf(d)<0)a.push(d);a.sort(function(x,y){return x-y;});try{localStorage.setItem(OB_HIST_KEY,JSON.stringify(a));}catch(e){}}
  function obRenderHistory(){var root=document.getElementById('obeliskHistory');if(!root)return;root.innerHTML='';var a=obHistory();a.reverse().forEach(function(d){var b=document.createElement('button');b.textContent='Глубина '+d;b.addEventListener('click',function(){obTravel(d);});root.appendChild(b);});}
  function sanctuaryPower(){
    var p=Math.max(1,+S.level||1)*8;
    Object.keys(S.eq||{}).forEach(function(k){var q=S.eq[k];if(q&&gearItem(q))p+=Math.max(0,itemScore(q));});
    return Math.round(p);
  }
  function sanctuaryNeed(depth){return Math.max(10,Math.round(depth*10));}
  function obTravel(d){
    d=Math.max(1,Math.min(100000,Math.round(+d||1)));
    if(!LV||transitioning)return;
    var ex=expeditionState(), hist=obHistory(), known=!!(ex.anchors[d]||ex.back===d||hist.indexOf(d)>=0);
    if(d!==LV.depth && !known){
      var jump=d-LV.depth, power=sanctuaryPower(), need=sanctuaryNeed(d);
      if(jump<1 || jump>OB_MAX_JUMP){toast('Святилище позволяет прыгать вперёд от 1 до '+OB_MAX_JUMP+' глубин.','#ffd36b');return;}
      if(power<need){toast('Слишком опасная глубина: нужна сила '+need+', а у героя '+power+'.','#ffb36b');return;}
    }
    obRemember(LV.depth); obRemember(d);
    try{ex.back=LV.depth;}catch(e){}
    saveGame(); obeliskPanel.hidden=true;
    toast('✧ Святилище переносит тебя на глубину '+d,'#d8c4ff');
    startLevel(d,false);
  }

  function obBuild(){if(obeliskMesh){scene.remove(obeliskMesh);obeliskMesh=null;}/* Отдельный обелиск убран. Святилище создаётся buildPortal и остаётся видимым. */}
  function obPowerHint(){var el=document.getElementById('obPowerHint'),n=document.getElementById('obDepthNum');if(!el||!LV)return;var d=Math.max(1,Math.round(+n.value||LV.depth)),known=obHistory().indexOf(d)>=0||d===LV.depth||d===expeditionState().back;el.textContent=known?'Эта глубина уже открыта.':'Требование силы: '+sanctuaryNeed(d)+' · твоя сила: '+sanctuaryPower()+' · максимум прыжка вперёд: +'+OB_MAX_JUMP;el.style.color=known?'#a9e3ff':sanctuaryPower()>=sanctuaryNeed(d)?'#a3ef95':'#ffb08f';}
  function obOpen(){if(!LV)return;var n=document.getElementById('obDepthNum'),r=document.getElementById('obDepthRange');n.value=LV.depth+1;r.value=1;obRenderHistory();obeliskPanel.hidden=false;obPowerHint();}
  function obUpdateTag(){if(!obeliskMesh||!obeliskTag)return;var vtmp2=new THREE.Vector3(obeliskMesh.x,obeliskMesh.y+4.8,obeliskMesh.z).project(camera);if(vtmp2.z>1){obeliskTag.style.display='none';return;}obeliskTag.style.display='block';obeliskTag.style.transform='translate(-50%,-50%) translate('+(vtmp2.x*.5+.5)*VW+'px,'+(-vtmp2.y*.5+.5)*VH+'px)';obeliskTag.style.zIndex='5';}
  function renderCharacterGate(){var root=document.getElementById('characterSlots');if(!root)return;root.innerHTML='';var list=characterList();for(var i=1;i<=10;i++){var rec=list.find(function(x){return x.id===i;});var b=document.createElement('button');b.className=i===activeCharacter?'selected':'';b.innerHTML='<span>Персонаж '+i+(rec&&rec.name?' · '+String(rec.name).replace(/[<>&]/g,''):'')+'</span><small>'+(localStorage.getItem(BASE_SAVE_KEY+'-char-'+i)?'Есть сохранение':'Пустой слот')+'</small>';b.addEventListener('click',(function(id){return function(){if(id===activeCharacter){renderCharacterGate();return;}try{localStorage.setItem(CHAR_ACTIVE_KEY,String(id));}catch(e){}location.reload();};})(i));root.appendChild(b);}}
  function initUIBindings(){
    obeliskPanel=document.getElementById('obeliskPanel');
    var n=document.getElementById('obDepthNum'),r=document.getElementById('obDepthRange');
    if(n&&r){
      function syncFromRange(){var jump=Math.max(1,Math.min(OB_MAX_JUMP,+r.value||1));n.value=Math.min(100000,(LV?LV.depth:1)+jump);obPowerHint();}
      r.addEventListener('input',syncFromRange);
      n.addEventListener('input',function(){var v=Math.max(1,Math.min(100000,+n.value||1));r.value=Math.max(1,Math.min(OB_MAX_JUMP,v-(LV?LV.depth:1)));obPowerHint();});
      document.querySelectorAll('[data-objump]').forEach(function(b){b.addEventListener('click',function(){var jump=+b.getAttribute('data-objump');n.value=Math.min(100000,(LV?LV.depth:1)+jump);r.value=jump;obPowerHint();});});
      var go=document.getElementById('obGo'),close=document.getElementById('obClose');
      if(go)go.addEventListener('click',function(){obTravel(n.value);});
      if(close)close.addEventListener('click',function(){if(obeliskPanel)obeliskPanel.hidden=true;});
    }
    var create=document.getElementById('charCreate');
    if(create)create.addEventListener('click',function(){var list=characterList(),id=0;for(var i=1;i<=10;i++)if(!list.some(function(x){return x.id===i;})&&!localStorage.getItem(BASE_SAVE_KEY+'-char-'+i)){id=i;break;}if(!id){toast('Все 10 слотов персонажей заняты.','#ffb36b');return;}var name=prompt('Имя нового персонажа:','Путник '+id);if(name===null)return;name=String(name).replace(/[<>&"]/g,'').trim().slice(0,16)||('Путник '+id);list.push({id:id,name:name});saveCharacterList(list);try{localStorage.setItem(CHAR_ACTIVE_KEY,String(id));}catch(e){}location.reload();});
    var cont=document.getElementById('charContinue');
    if(cont){cont.textContent=localStorage.getItem(SAVE_KEY)?'Продолжить игру':'Начать сюжет';cont.addEventListener('click',function(){var gate=document.getElementById('characterGate');if(gate)gate.hidden=true;});}
    var charMenuBtn=document.createElement('button');charMenuBtn.type='button';charMenuBtn.className='btn sm';charMenuBtn.textContent='Персонажи';charMenuBtn.style.marginLeft='6px';charMenuBtn.addEventListener('click',function(){renderCharacterGate();var gate=document.getElementById('characterGate');if(gate)gate.hidden=false;});var menuActions=document.querySelector('#menu .cbox');if(menuActions)menuActions.appendChild(charMenuBtn);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initUIBindings,{once:true});else initUIBindings();
  obRemember(1);


// ===== loop =====
// Главный цикл. Избегайте сетевых запросов и тяжёлых операций на каждом кадре.
  /* ================= ГЛАВНЫЙ ЦИКЛ ================= */
  var clock = new THREE.Clock(), fpsAcc = 0, fpsN = 0, statT = 0, miniT = 0, wFrame = 0, slow = 0, saveT = 0;
  var sFps = $('s-fps'), sTri = $('s-tri');
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function frame() {
    requestAnimationFrame(frame); perfBegin();
    var rawDt = clock.getDelta(), dt = Math.min(rawDt, 0.05), t = clock.elapsedTime, i;
    if (rawDt > 0.35) S.grace = 2.5; else if (S.grace > 0) S.grace -= dt;
    if (!LV) return;

    wFrame++; if (wFrame % 12 === 0) expeditionTick();
    if (liquidMesh && wFrame % 2 === 0) {
      var wpos = liquidMesh.geometry.attributes.position, amp = liquidMesh.userData.cave ? 0.06 : 0.12;
      for (i = 0; i < wpos.count; i++) {
        var x = liquidBase[i * 2], z = liquidBase[i * 2 + 1];
        wpos.setY(i, (Math.sin(x * 0.35 + t * 1.2) * 1.0 + Math.sin(z * 0.28 + t * 0.9) * 0.8 + Math.sin((x + z) * 0.6 + t * 1.7) * 0.4) * amp);
      }
      wpos.needsUpdate = true;
    }
    for (var f = 0; f < flames.length; f++) {
      var fl = flames[f], k = 1 + Math.sin(t * 11 + fl.userData.ph) * 0.14 + Math.sin(t * 23 + fl.userData.ph * 2) * 0.08;
      fl.scale.set(1 + Math.sin(t * 9 + f) * 0.08, k, 1 + Math.cos(t * 8 + f) * 0.08);
    }
    if (fireLight) fireLight.intensity = lerp(2.0, 3.2, mix) * (1 + Math.sin(t * 13) * 0.12 + Math.sin(t * 31) * 0.08 + (Math.random() - 0.5) * 0.08);
    if (emberGeo) {
      for (var e = 0; e < emberN; e++) {
        emberLife[e] += dt; if (emberLife[e] > 2.2) resetEmber(e);
        emberPos[e * 3] += emberVel[e][0] * dt + Math.sin(t * 3 + e) * 0.004; emberPos[e * 3 + 1] += emberVel[e][1] * dt; emberPos[e * 3 + 2] += emberVel[e][2] * dt;
      }
      emberGeo.attributes.position.needsUpdate = true;
    }
    if (motes) updateMotes(t, player.x, player.z);
    if (!reduce && clouds.visible) clouds.rotation.y += dt * 0.004;
    for (i = 0; i < mineGlows.length; i++) mineGlows[i].material.opacity = (0.7 + Math.sin(t * 9 + i * 2) * 0.12) * (0.75 + mix * 0.25);
    for (i = 0; i < hubLamps.length; i++) hubLamps[i].material.opacity = 0.75 + Math.sin(t * 5 + i * 2) * 0.15;
    villageNpcs.forEach(function(npc){var a=npc.g.userData.npcAnim;if(!a)return;var q=t+a.phase;a.model.position.y=0.018+Math.sin(q*2.1)*0.018;a.model.rotation.z=Math.sin(q*1.15)*0.014;if(a.kind==='elder'){a.arms[1].rotation.x=-0.92+Math.sin(q*1.45)*0.16;a.legs[0].rotation.x=Math.sin(q*0.8)*0.018;}else{a.arms[0].rotation.z=-0.12+Math.sin(q*1.3)*0.035;if(a.lantern){a.lantern.rotation.z=Math.sin(q*1.6)*0.09;a.lantern.rotation.x=Math.sin(q*1.1)*0.035;}a.model.rotation.y=Math.sin(q*0.55)*0.025;}});
    for (i = 0; i < camps.length; i++) {
      var c = camps[i]; c.flag.rotation.y = Math.sin(t * 2 + i) * 0.35;
      if (!c.cleared) { c.flame.scale.set(1, 1 + Math.sin(t * 12 + i) * 0.2, 1); c.glow.material.opacity = 0.65 + Math.sin(t * 8 + i) * 0.15; }
    }
    if (altar) {
      var at = !altar.used ? 1 : 0; altar.act += (at - altar.act) * Math.min(1, dt * 3);
      altar.runeMat.emissiveIntensity = 0.05 + altar.act * 1.4; altar.glow.material.opacity = altar.act * (0.6 + Math.sin(t * 5) * 0.15); altar.light.intensity = altar.act * 2.2;
      altar.flame.visible = altar.act > 0.2; altar.flame.scale.set(1, 1 + Math.sin(t * 12) * 0.2, 1);
    }
    if (portal) {
      var tgt = portal.active ? 1 : 0.12; portal.act += (tgt - portal.act) * Math.min(1, dt * 1.6);
      portal.discMat.uniforms.t.value = t; portal.discMat.uniforms.act.value = portal.act;
      portal.ringMat.emissiveIntensity = portal.act * 1.3; portal.runeMat.emissiveIntensity = portal.act * (1.1 + Math.sin(t * 3) * 0.3);
      portal.beamMat.opacity = portal.active ? (0.2 + Math.sin(t * 2.5) * 0.06) * portal.act : 0;
      portal.glow.material.opacity = portal.act * (0.55 + Math.sin(t * 3.1) * 0.12);
      portal.light.intensity = portal.act * (2.6 + Math.sin(t * 4) * 0.5);
    }
    for (i = 0; i < heroOrbs.length; i++) { var oa = t * 1.8 + i * 2.094; heroOrbs[i].position.set(Math.cos(oa) * 0.95, 1.2 + Math.sin(t * 2 + i) * 0.15, Math.sin(oa) * 0.95); }

    if (Math.abs(mixTarget - mix) > 0.001) { mix += Math.sign(mixTarget - mix) * Math.min(Math.abs(mixTarget - mix), dt * 0.5); applyState(mix); }

    if (!S.paused && !transitioning) { ctxP = true; try { updatePlayer(dt, t); resolveKnightHits(dt); buffTick(dt); artTick(dt); magnetTick(dt); try { arenaTick(dt); } catch (ea) {} try { lookTick(dt, t); } catch (el) {} } finally { ctxP = false; } try { updateGoblins(dt, t); } catch (eg) { perfErr('mobs', eg); } try { updatePets(dt, t); } catch (ep) { perfErr('pets', ep); } }
    updateDrops(S.paused ? 0 : dt, t); updateBolts(dt); updateFx(dt); updateFloaters(dt);
    saveT += dt; if (saveT > 5) { saveT = 0; if (saveDirty) saveGame(); }

    var rg = player.target && !player.target.dead ? player.target : (input.hover && !input.hover.dead ? input.hover : null);
    if (rg) { selRing.visible = true; selRing.position.set(rg.x, rg.y + 0.08, rg.z); selRing.scale.setScalar(rg.baseScale); selRing.material.opacity = rg === player.target ? 0.95 : 0.5; }
    else selRing.visible = false;

    if (input.camKey) theta += input.camKey * dt * 1.6;
    camTarget.x += (player.x - camTarget.x) * Math.min(1, dt * 7); camTarget.z += (player.z - camTarget.z) * Math.min(1, dt * 7); camTarget.y += (player.y + heroScale() - camTarget.y) * Math.min(1, dt * 7);
    sun.target.position.set(camTarget.x, camTarget.y, camTarget.z);
    sun.position.copy(sun.target.position).addScaledVector(sunDirNow, 120);
    if (playerLight) playerLight.position.y = 2.2 * heroScale();
    placeCamera();
    perfMid(); renderer.render(scene, camera); perfGpu();

    updateHud(dt); perfEnd();
    /* радар убран */

    fpsAcc += dt; fpsN++; statT += dt;
    if (statT > 0.5) {
      sFps.textContent = Math.round(fpsN / fpsAcc); sTri.textContent = renderer.info.render.triangles.toLocaleString('ru-RU');
      var curFps = fpsN / fpsAcc;
      if (t > 4 && curFps < 26 && pr > 1) { slow++; if (slow >= 3) { pr = Math.max(1, pr - 0.25); renderer.setPixelRatio(pr); resize(); slow = 0; } } else slow = 0;
      fpsAcc = 0; fpsN = 0; statT = 0;
    }
  }

  var qBox = $('questBox'), qTog = $('qtog'), qFold = false;
  qFold = isMobile; try { var qs = localStorage.getItem('sunset-qfold2'); if (qs !== null) qFold = qs === '1'; } catch (er) {}
  function applyFold() { qBox.classList.toggle('folded', qFold); qTog.setAttribute('aria-expanded', String(!qFold)); qTog.firstChild.nodeValue = qFold ? '\u25B8 ' : '\u25BE '; try { localStorage.setItem('sunset-qfold2', qFold ? '1' : '0'); } catch (er) {} }
  qTog.addEventListener('click', function () { qFold = !qFold; applyFold(); });
  applyFold();
  var confirmEl = $('confirm'), prePause = false;
  function askNew(show) {
    if (show) { prePause = S.paused; S.paused = true; confirmEl.hidden = false; }
    else { confirmEl.hidden = true; S.paused = prePause; }
  }
  $('cNo').addEventListener('click', function () { askNew(false); });
  $('cYes').addEventListener('click', function () { metaWipe(); window.__noSave = true; try { var beforeNew = localStorage.getItem(SAVE_KEY); if (beforeNew) keepRecovery(beforeNew); localStorage.removeItem(SAVE_KEY); } catch (er) {} hardReload('Новая игра готова.'); });
  confirmEl.addEventListener('click', function (ev) { if (ev.target === confirmEl) askNew(false); });

  /* ---- меню и громкость ---- */
  var menuEl = $('menu'), volM = $('volM'), volS = $('volS'), AKEY = 'sunset-audio';
  var aset = { m: 60, s: 100 };
  try { var ar = JSON.parse(localStorage.getItem(AKEY) || 'null'); if (ar) { aset.m = clamp(+ar.m, 0, 100); aset.s = clamp(+ar.s, 0, 100); } } catch (er) {}
  function applyAudio() {
    Music.setVol(aset.m / 100 * 0.9); sfxVol = aset.s / 100;
    volM.value = aset.m; volS.value = aset.s; $('volMv').textContent = aset.m; $('volSv').textContent = aset.s;
    try { localStorage.setItem(AKEY, JSON.stringify(aset)); } catch (er) {}
  }
  volM.addEventListener('input', function () { aset.m = +volM.value; applyAudio(); });
  volS.addEventListener('input', function () { aset.s = +volS.value; applyAudio(); sfx('coin'); });
  function showMenu(show) {
    if (show) { prePause = S.paused; S.paused = true; menuEl.hidden = false; }
    else { menuEl.hidden = true; S.paused = prePause; }
  }
  var campaignMapEl=$('campaignMap'), campaignMapPrevPause=false;
  function campaignMapNodes() {
    var doneVillage=S.prologueStage>=2, doneCastle=S.prologueStage>=4, canCastle=S.prologueStage>=3, canFrontier=S.prologueStage>=4, canOutpost=!!S.firstCrystal;
    var nodes=[
      {d:1,x:'12%',y:'74%',icon:'⌂',name:'Пограничная деревня',sub:'Пролог',done:doneVillage,open:true},
      {d:2,x:'68%',y:'62%',icon:'♜',name:'Королевский замок',sub:'Король Эдгар',done:doneCastle,open:canCastle},
      {d:3,x:'54%',y:'57%',icon:'✦',name:CRYSTAL_STAGES[0].name,sub:S.grayCaseDone?'След снятой печати раскрыт':CRYSTAL_STAGES[0].goal,done:crystalFound(0),open:canFrontier},
      {d:4,x:'39%',y:'54%',icon:'⚑',name:'Перевал Стражей',sub:'Аванпост',done:!!S.firstOutpost,open:canOutpost},
      {d:5,x:'78%',y:'47%',icon:'◇',name:CRYSTAL_STAGES[1].name,sub:CRYSTAL_STAGES[1].goal,done:crystalFound(1),open:crystalGateOpen(1)},
      {d:7,x:'92%',y:'24%',icon:'✦',name:CRYSTAL_STAGES[2].name,sub:CRYSTAL_STAGES[2].goal,done:crystalFound(2),open:crystalGateOpen(2)},
      {d:9,x:'90%',y:'70%',icon:'✧',name:CRYSTAL_STAGES[3].name,sub:CRYSTAL_STAGES[3].goal,done:crystalFound(3),open:crystalGateOpen(3)},
      {d:11,x:'71%',y:'24%',icon:'✦',name:CRYSTAL_STAGES[4].name,sub:CRYSTAL_STAGES[4].goal,done:crystalFound(4),open:crystalGateOpen(4)},
      {d:13,x:'52%',y:'74%',icon:'✧',name:CRYSTAL_STAGES[5].name,sub:CRYSTAL_STAGES[5].goal,done:crystalFound(5),open:crystalGateOpen(5)},
      {d:15,x:'62%',y:'9%',icon:'⌁',name:'Кривая гать',sub:'Печать пропавшего дозора',done:S.chapter2Stage>=2,open:S.barrierActivated&&S.chapter2Stage>=1},
      {d:17,x:'40%',y:'13%',icon:'♜',name:'Сторожевая башня',sub:'Донесение Ночного Ключа',done:S.chapter2Stage>=4,open:S.barrierActivated&&S.chapter2Stage>=3}
    ];
    return nodes;
  }
  function questTargetDepth() {
    if (!S.barrierActivated) return 0;
    if (S.chapter2Stage===1) return 15;
    if (S.chapter2Stage===3) return 17;
    if (S.chapter2Stage===0 || S.chapter2Stage===2 || S.chapter2Stage===4) return 2;
    return 0;
  }
  function campaignCanTravel(n, current) {
    return !!(n && n.open && (n.done || expeditionState().anchors[n.d] || expeditionState().back===n.d || n.d===current || n.d===questTargetDepth()));
  }
  function renderCampaignMap() {
    var nodes=campaignMapNodes(), state=expeditionState(), html='', current=LV?LV.depth:1, questDepth=questTargetDepth();
    var routeSvg=$('campaignRoutes'), routeEdges=[[1,2],[2,3],[3,4],[4,5],[5,7],[7,9],[9,11],[11,13],[13,15],[15,17]];
    if(routeSvg){var byDepth={};nodes.forEach(function(n){byDepth[n.d]=n;});var routeHtml='';routeEdges.forEach(function(edge){var from=byDepth[edge[0]],to=byDepth[edge[1]];if(!from||!to)return;var fk=from.open||from.done||!!state.anchors[from.d]||state.back===from.d||from.d===current,tk=to.open||to.done||!!state.anchors[to.d]||state.back===to.d||to.d===current;if(!fk||!tk)return;var x1=parseFloat(from.x)*10,y1=parseFloat(from.y)*4.8,x2=parseFloat(to.x)*10,y2=parseFloat(to.y)*4.8,mx=(x1+x2)/2,my=(y1+y2)/2+(y2<y1?-14:14),cls=from.done&&to.done?'done':(from.d===current||to.d===current?'active':'');routeHtml+='<path class="'+cls+'" d="M '+x1.toFixed(1)+' '+y1.toFixed(1)+' Q '+mx.toFixed(1)+' '+my.toFixed(1)+' '+x2.toFixed(1)+' '+y2.toFixed(1)+'"/>';});routeSvg.innerHTML=routeHtml;}
    nodes.forEach(function(n){var done=n.done, open=n.open, known=open||done||!!state.anchors[n.d]||state.back===n.d||n.d===current, canTravel=campaignCanTravel(n,current), status=done?'Пройдено':!known?'Неизведано':n.d===current?'Ты здесь':canTravel?'Перейти':'Через портал';
      html+='<button type="button" class="campaignNode '+(done?'done ':'')+(n.d===current?'current ':'')+(n.d===questDepth?'questTarget ':'')+(!known?'unknown':'')+'" style="--x:'+n.x+';--y:'+n.y+'" data-campaign-depth="'+n.d+'" '+(canTravel?'':'disabled')+'><span class="campaignIcon">'+(known?n.icon:'?')+'</span><strong>'+(known?n.name:'Неизведанная земля')+'</strong><span class="campaignDepth">Гл. '+n.d+'</span><small>'+(known?n.sub:'Скрыто туманом войны')+'</small><em>'+status+'</em></button>';
    });
    var barrierReady=crystalCount()===6, barrierDone=!!S.barrierActivated;
    html+='<button type="button" class="campaignNode '+(barrierDone?'done':'locked')+'" style="--x:8%;--y:24%" data-campaign-barrier '+(barrierReady&&!barrierDone?'':'disabled')+'><span class="campaignIcon">✧</span><strong>Кристальный барьер</strong><small>'+(barrierDone?'Королевство защищено':barrierReady?'Связать узлы и поднять барьер':'Нужно собрать 6 кристаллов')+'</small><em>'+crystalCount()+'/6 · '+(barrierDone?'Активен':barrierReady?'Готов':'Впереди')+'</em></button>';
    $('campaignNodes').innerHTML=html;
    var fogOpen={north:current>=2||!!state.anchors[2]||S.prologueStage>=4,east:current>=4||!!S.firstCrystal||!!state.anchors[4],frontier:current>=7||!!S.thirdCrystal||!!state.anchors[7],isles:current>=9||!!S.fourthCrystal||!!state.anchors[9]};
    campaignMapEl.querySelectorAll('.campaignFog[data-fog]').forEach(function(fog){fog.style.display=fogOpen[fog.getAttribute('data-fog')]?'none':'';});
    var mapWorld=campaignMapEl.querySelector('.campaignWorld'); if(mapWorld){mapWorld.classList.toggle('northOpen',fogOpen.north);mapWorld.classList.toggle('eastOpen',fogOpen.east);mapWorld.classList.toggle('frontierOpen',fogOpen.frontier);mapWorld.classList.toggle('islesOpen',fogOpen.isles);}
    $('campaignMapStatus').textContent='Текущая точка: '+(nodes.filter(function(n){return n.d===current})[0]||{name:'Глубина '+current}).name+' · кристаллы '+crystalCount()+'/6 · барьер '+(barrierDone?'активен':barrierReady?'можно поднять':'не готов')+(barrierDone?' · глава II: '+Math.min(S.chapter2Stage,5)+'/5':'');
    var hint='Текущая задача: '+($('nextSlot').textContent||'—'), openNext=nodes.filter(function(n){return n.d>current&&n.open&&!n.done;})[0], curCrystal=crystalIndexAtDepth(current);
    if(openNext) hint+=' Следующий открытый путь: '+openNext.name+'.';
    else if(curCrystal>=0&&!crystalFound(curCrystal)) hint+=' Найди кристалл в этой области, чтобы открыть дальнейший путь.';
    else if(current===1&&S.prologueStage<3) hint+=' Спаси деревню — после этого откроется замок.';
    else if(current===2&&S.prologueStage<4) hint+=' Поговори с королём, чтобы открыть Серый рубеж.';
    else if(current===3&&!S.firstCrystal) hint+=' Найди первый кристалл, чтобы открыть путь на Перевал Стражей.';
    else if(current===4&&!S.firstOutpost) hint+=' Освободи аванпост и подними знамя, чтобы открыть Осколочный утёс.';
    else if(barrierReady&&!barrierDone) hint+=' Все шесть кристаллов собраны — можно поднять барьер.';
    if(crystalCount()===6&&!S.barrierActivated)hint='Все 6 кристаллов собраны. Нажми «Кристальный барьер» слева на карте, чтобы поднять защиту.'; else if(S.barrierActivated)hint='Глава II · След снятой печати. '+chapter2Objective()+'. Нажми на выделенную точку задания, чтобы перейти туда.'; else if(S.grayCaseDone)hint+=' След снятия защиты найден на Сером рубеже, но имя виновника пока неизвестно.'; $('campaignMapNextHint').textContent=hint;
  }
  function activateCampaignBarrier() { if(crystalCount()!==6 || S.barrierActivated) return; S.barrierActivated=true; saveDirty=true; try{saveGame();}catch(e){} sfx('portal'); toast('<b>Барьер поднят!</b> Шесть кристаллов связаны. Королевство получило передышку от наступления тьмы.','#a9e3ff'); refreshQuest(); renderCampaignMap(); }
  function openCampaignMap() { campaignMapPrevPause=prePause; renderCampaignMap(); campaignMapEl.hidden=false; S.paused=true; }
  function closeCampaignMap() { campaignMapEl.hidden=true; S.paused=campaignMapPrevPause; }
  function travelCampaignNode(depth) {
    var node=campaignMapNodes().filter(function(n){return n.d===depth})[0];
    if(!node||!node.open)return;
    if(depth===LV.depth){$('campaignMapNextHint').textContent='Ты уже здесь: '+node.name;return;}
    if(!campaignCanTravel(node,LV.depth))return;
    if(!campaignMapEl.hidden)closeCampaignMap(); saveGame(); startLevel(depth,false);
  }
  $('mCampaign').addEventListener('click',function(){menuEl.hidden=true;openCampaignMap();});
  var questGuideEl=$('questGuide'), questGuidePrevPause=false, questGuideDest=0;
  function closeQuestGuide(){questGuideEl.hidden=true;S.paused=questGuidePrevPause;}
  function openQuestGuide(){
    if(!LV||S.dead)return;
    questGuidePrevPause=S.paused;
    questGuideDest=questTargetDepth();
    var node=campaignMapNodes().filter(function(n){return n.d===questGuideDest;})[0];
    $('questGuideChapter').textContent=S.barrierActivated?'Глава II · След снятой печати · '+Math.min(S.chapter2Stage,5)+'/5':'Путь королевства · кристаллы '+crystalCount()+'/6';
    $('questGuideGoal').textContent=(S.barrierActivated?chapter2Objective():$('nextSlot').textContent)||'Исследуй остров';
    $('questGuideRoute').textContent=node&&questGuideDest!==LV.depth?'Пункт назначения: '+node.name+' · глубина '+node.d+'. Нажми «Перейти» здесь или на точке карты.':questGuideDest===LV.depth?'Ты уже в нужной локации. Выполни цель, указанную выше.':'На карте показаны открытые и пройденные точки. Выбери доступную точку или иди к порталу вперёд.';
    var go=$('questGuideTravel');go.hidden=!(node&&questGuideDest!==LV.depth&&campaignCanTravel(node,LV.depth));
    if(!go.hidden)go.textContent='Перейти: '+node.name+' · гл. '+node.d;
    questGuideEl.hidden=false;S.paused=true;
  }
  document.body.appendChild($('b-quests'));
  document.body.appendChild($('b-rank'));
  document.body.appendChild($('b-map'));
  $('b-quests').addEventListener('click',openQuestGuide);
  $('b-map').addEventListener('click',function(){if(LV&&!S.dead)openCampaignMap();});
  $('questGuideClose').addEventListener('click',closeQuestGuide);
  $('questGuideMap').addEventListener('click',function(){closeQuestGuide();openCampaignMap();});
  $('questGuideTravel').addEventListener('click',function(){var d=questGuideDest;closeQuestGuide();travelCampaignNode(d);});
  questGuideEl.addEventListener('click',function(e){if(e.target===questGuideEl)closeQuestGuide();});
  window.addEventListener('keydown',function(e){if(e.key==='Escape'&&!questGuideEl.hidden){e.preventDefault();closeQuestGuide();}});
  window.addEventListener('keydown',function(e){if((e.key==='m'||e.key==='M'||e.key==='ь'||e.key==='Ь')&&!/INPUT|TEXTAREA/.test((e.target&&e.target.tagName)||'')&&campaignMapEl.hidden&&questGuideEl.hidden&&LV&&!S.dead){e.preventDefault();openCampaignMap();}});
  $('campaignMapClose').addEventListener('click',closeCampaignMap); $('campaignMapDone').addEventListener('click',closeCampaignMap);
  (function(){
    var view=campaignMapEl.querySelector('.campaignSurface'),world=campaignMapEl.querySelector('.campaignWorld');
    var zoom=1,panX=0,panY=0,pointers=new Map(),lastMid=null,lastDist=0;
    function draw(){var limX=view.clientWidth*(zoom-1)/2,limY=view.clientHeight*(zoom-1)/2;panX=Math.max(-limX,Math.min(limX,panX));panY=Math.max(-limY,Math.min(limY,panY));world.style.transform='translate('+panX+'px,'+panY+'px) scale('+zoom+')';}
    view.addEventListener('wheel',function(e){e.preventDefault();zoom=Math.max(1,Math.min(3.2,zoom*(e.deltaY<0?1.12:.89)));draw();},{passive:false});
    campaignMapEl.querySelectorAll('[data-mapzoom]').forEach(function(b){b.addEventListener('click',function(e){e.stopPropagation();zoom=Math.max(1,Math.min(3.2,zoom*(b.getAttribute('data-mapzoom')==='in'?1.35:1/1.35)));draw();});});
    view.addEventListener('pointerdown',function(e){if(e.target.closest('button'))return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});view.setPointerCapture(e.pointerId);});
    view.addEventListener('pointermove',function(e){if(!pointers.has(e.pointerId))return;var old=pointers.get(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});var pts=Array.from(pointers.values());if(pts.length===1){panX+=e.clientX-old.x;panY+=e.clientY-old.y;}else{var mid={x:(pts[0].x+pts[1].x)/2,y:(pts[0].y+pts[1].y)/2},dist=Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y);if(lastMid){panX+=mid.x-lastMid.x;panY+=mid.y-lastMid.y;}if(lastDist)zoom=Math.max(1,Math.min(3.2,zoom*dist/lastDist));lastMid=mid;lastDist=dist;}draw();});
    function end(e){pointers.delete(e.pointerId);lastMid=null;lastDist=0;}view.addEventListener('pointerup',end);view.addEventListener('pointercancel',end);
  })();

  campaignMapEl.addEventListener('click',function(e){if(e.target===campaignMapEl){closeCampaignMap();return;}var barrier=e.target.closest('[data-campaign-barrier]');if(barrier&&!barrier.disabled){activateCampaignBarrier();return;}var b=e.target.closest('[data-campaign-depth]');if(b&&!b.disabled)travelCampaignNode(+b.getAttribute('data-campaign-depth'));});
  window.addEventListener('keydown',function(e){if(e.key==='Escape'&&!campaignMapEl.hidden){e.preventDefault();closeCampaignMap();}});
  $('b-menu').addEventListener('click', function () { sfxInit(); showMenu(true); });
  $('mClose').addEventListener('click', function () { showMenu(false); });
  menuEl.addEventListener('click', function (ev) { if (ev.target === menuEl) showMenu(false); });
  $('mNext').addEventListener('click', function () { sfxInit(); Music.next(); });
  $('mNew').addEventListener('click', function () { menuEl.hidden = true; S.paused = prePause; askNew(true); });
  window.addEventListener('keydown', function (ev) { if (ev.code === 'Escape' && !menuEl.hidden) showMenu(false); });
  applyAudio();


// ===== start =====
// Запуск, приветствие и создание героя. Не перезаписывайте выбранный слот.
  /* ================= СТАРТ ================= */
  var noSave = false; $('cYes').addEventListener('click', function () { noSave = true; });
  function flushProgress() {
    if (LV && !noSave && !window.__noSave) saveGame();
  }
  window.addEventListener('beforeunload', flushProgress);
  window.addEventListener('pagehide', flushProgress);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') flushProgress();
  });
  var inventoryPages = document.querySelectorAll('#charPanel [data-inv-page]');
  Array.prototype.forEach.call(inventoryPages, function (button) {
    button.addEventListener('click', function () {
      var panel = document.getElementById('charPanel');
      panel.setAttribute('data-inv-current', button.getAttribute('data-inv-page'));
      Array.prototype.forEach.call(inventoryPages, function (tab) {
        tab.setAttribute('aria-pressed', tab === button ? 'true' : 'false');
      });
      panel.scrollTop = 0;
    });
  });
  var startDepth = 1;
  var hadSaveAtLaunch = false;
  try { var launchSave = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); hadSaveAtLaunch = !!(launchSave && launchSave.v === 1 && launchSave.S && launchSave.S.eq); } catch (e) {}
  try {
    startDepth = loadGame();
    hadSaveAtLaunch = saveReady;
    buildHero(S.path, S.look, S.tier);
    startLevel(startDepth, true);
    try { renderSkillBar(); } catch (eRb) {}
    try { bagUpAll(); } catch (eBu) {}
  } catch (stE) {
    try { var bad = localStorage.getItem(SAVE_KEY); if (bad && !localStorage.getItem(SAVE_KEY + '-bad')) localStorage.setItem(SAVE_KEY + '-bad', bad); } catch (e2) {}
    try { perfErr && perfErr('start', stE); } catch (e3) {}
    setTimeout(function () { throw stE; }, 0);
    return;
  }
  try { var hasAnyCharacter = !!localStorage.getItem(BASE_SAVE_KEY + '-char-' + activeCharacter) || characterList().length > 0 || !!localStorage.getItem(BASE_SAVE_KEY); if (hasAnyCharacter) { renderCharacterGate(); document.getElementById('characterGate').hidden = false; } } catch(e) {}
  if (isMobile) setTimeout(function () { toast('Слева джойстик, справа камера. Тап по мешку подбирает вещь', '#ffe08a'); }, 2500);

  (function () {
    var fb = $('b-full'); if (!fb) return;
    var de = document.documentElement;
    var rq = de.requestFullscreen || de.webkitRequestFullscreen;
    if (!rq) { fb.style.display = 'none'; return; }
    function clearResume(){if(document.fullscreenElement||document.webkitFullscreenElement){var resume=document.getElementById('resumeFullscreen');if(resume)resume.remove();}}
    document.addEventListener('fullscreenchange',clearResume);document.addEventListener('webkitfullscreenchange',clearResume);
    fb.addEventListener('click', function () {
      var on = document.fullscreenElement || document.webkitFullscreenElement;
      try {
        if (on) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); }
        else {
          var r = rq.call(de);
          if (r && r.then) r.then(function () { try { if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(function () {}); } catch (x) {} }, function () { toast('Браузер не разрешает полный экран внутри чата. Откройте игру по ссылке отдельно', '#ffb0a0'); });
        }
      } catch (x) { toast('Полный экран недоступен', '#ffb0a0'); }
    });
  })();
  setTimeout(function () { var h = $('hint'); if (h) h.classList.add('gone'); }, 20000);
  frame();
  /* ================= ПРИВЕТСТВИЕ И ПРАВИЛА ================= */
  var SUPPORT_REQ = 'Карта Ozon Банк\n2204 3203 0031 1356', SUPPORT_MAIL = 'alexvohmin@gmail.com', SUPPORT_TEL = '+79630113241'; /* реквизиты (можно в несколько строк) и почта для связи */
  var SUPPORT_URL = ''; /* сюда вставить ссылку на донаты: появится кнопка в правилах */
  (function () {
    var w = $('welcome'), main = $('wMain'), rl = $('wRulesBox'), hadSave = false, fromMenu = false, prev = false;
     hadSave = hadSaveAtLaunch;
    function welcomePlay() {}
    function welcomePause() {}
    function showRules(on) { main.hidden = on; rl.hidden = !on; if (on) welcomePause(); else if (!fromMenu) welcomePlay(); }
     function open(menuMode) { fromMenu = !!menuMode; prev = S.paused; S.paused = true; w.hidden = false; showRules(!!menuMode); $('wNew').hidden = !hadSave || !!menuMode; $('wStart').textContent = menuMode ? 'Вернуться в игру' : (hadSave ? 'Продолжить сюжет' : 'Начать сюжет'); if (menuMode) welcomePause(); else welcomePlay(); }
    function close() { w.hidden = true; welcomePause(); S.paused = fromMenu ? prev : false; sfxInit(); try { window.__musicStart && window.__musicStart(); } catch (e) {} if (!fromMenu && saveReady) document.dispatchEvent(new Event('sunset-play-started')); }
    var cr = $('create'), cg = 'm', cc = 'wanderer', c2 = '';
    function crRender() {
      $('cGen').querySelectorAll('[data-g]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-g') === cg); });
      var h = '', k; for (k in CLS_INFO) h += '<button type="button" class="btn' + (k === cc ? ' on' : '') + (k === 'wanderer' ? ' wide' : '') + '" data-c="' + k + '">' + (k === 'wanderer' ? '✦ Странник · без класса ✦<small style="display:block;font-weight:400;font-size:.78em;opacity:.85">Свободная система: любое оружие, без ограничений</small>' : CLS_INFO[k].n) + '</button>';
      $('cCls').innerHTML = h;
      var h2 = '<div class="cl2">Второй путь (даёт 50% бонусов):</div><div class="ccls2"><button type="button" class="btn' + (!c2 ? ' on' : '') + '" data-c2="">Нет</button>';
      for (k in CLS_INFO) if (k !== 'wanderer' && k !== cc) h2 += '<button type="button" class="btn' + (k === c2 ? ' on' : '') + '" data-c2="' + k + '">' + CLS_INFO[k].n + '</button>';
      $('cCls2').innerHTML = cc === 'wanderer' ? '' : h2 + '</div>';
      $('cDesc').style.borderLeft = cc === 'wanderer' ? '3px solid #ffb070' : ''; $('cDesc').style.paddingLeft = cc === 'wanderer' ? '8px' : ''; $('cDesc').innerHTML = (cc === 'wanderer' ? '<b style="color:#ffb070">БЕЗКЛАССОВАЯ СИСТЕМА</b><br>' : '') + '<b>' + clsTitleOf(cc, c2) + '</b>. ' + CLS_INFO[cc].d + (c2 && cc !== 'wanderer' ? '<br>+ ' + CLS_INFO[c2].n + ': ' + CLS_INFO[c2].d.split('. Старт')[0] + ' (вполовину).' : '');
    }
    var radius0 = 0;
    var DEV_K = 'sunset-device-v1', dev = '';
    try { dev = localStorage.getItem(DEV_K) || ''; } catch (eD) {}
    function devSet(d, apply) {
      dev = d; try { localStorage.setItem(DEV_K, d); } catch (eD) {}
      $('cDev').querySelectorAll('[data-dev]').forEach(function (x) { x.classList.toggle('on', x.getAttribute('data-dev') === d); });
      if (apply) { try { if (layPreset) layPreset(d); if (uiSetScale) uiSetScale(d === 'ph' ? 90 : 100, 100); } catch (eD) {} $('create').querySelectorAll('[data-ui]').forEach(function (x) { x.classList.remove('on'); }); }
    }
    $('cDev').addEventListener('click', function (e) { var b = e.target.closest('[data-dev]'); if (b) devSet(b.getAttribute('data-dev'), true); });
    var crStep = 1;
    function crGo(n) { crStep = Math.max(1, Math.min(3, n)); cr.setAttribute('data-step', String(crStep)); var t = $('cStepT'); if (t) t.textContent = 'Шаг ' + crStep + ' из 3 · ' + ['имя и пол', 'класс', 'устройство и интерфейс'][crStep - 1]; $('cName').blur(); }
    $('cNext').addEventListener('click', function () { crGo(crStep + 1); });
    $('cBack').addEventListener('click', function () { crGo(crStep - 1); });
    $('cName').addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') crGo(2); });
    $('cName').addEventListener('keyup', function (e) { e.stopPropagation(); });
    function crOpen() { crGo(1); w.hidden = true; cr.hidden = false; document.body.classList.add('creating'); radius0 = radius; radius = 8; try { resize(); } catch (eR) {} if (!dev) devSet(isMobile ? 'ph' : 'pc', isMobile); else devSet(dev, false); crRender(); heroPick(cg, cc, c2); }
    $('cGen').addEventListener('click', function (e) { var b = e.target.closest('[data-g]'); if (!b) return; cg = b.getAttribute('data-g'); crRender(); heroPick(cg, cc, c2); });
    $('cCls').addEventListener('click', function (e) { var b = e.target.closest('[data-c]'); if (!b) return; cc = b.getAttribute('data-c'); if (c2 === cc || cc === 'wanderer') c2 = ''; crRender(); heroPick(cg, cc, c2); });
    $('cCls2').addEventListener('click', function (e) { var b = e.target.closest('[data-c2]'); if (!b) return; c2 = b.getAttribute('data-c2'); crRender(); heroPick(cg, cc, c2); });
    $('create').querySelectorAll('.cui').forEach(function (cuiEl) { cuiEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-ui]'); if (b) { var v = +b.getAttribute('data-ui'); if (uiSetScale) uiSetScale(v, v); $('create').querySelectorAll('[data-ui]').forEach(function (x) { x.classList.toggle('on', x === b); }); return; }
      if (e.target.id === 'cLay' && layEnter) layEnter(function () { cr.hidden = true; document.body.classList.remove('creating'); }, function () { cr.hidden = false; document.body.classList.add('creating'); });
    }); });
    var storyIntro = null, storyPage = 0;
    var storyPages = [
      { tag: 'ПОСЛЕДНИЙ ВЕЧЕР В НАШЕМ МИРЕ', title: 'Ты запускаешь игру.', text: 'Обычный вечер. Ты садишься за компьютер и открываешь «Остров Заката». Но экран вдруг вспыхивает изнутри — и тянет тебя к себе.' },
      { tag: 'РИТУАЛ ПРИЗЫВА ПРЕРВАН', title: 'По ту сторону экрана', text: 'Королевский маг пытался призвать защитника. Гоблины ворвались в башню и исказили заклинание. Вместо замка ты падаешь у пограничной деревни.' },
      { tag: 'ПРОЛОГ · ГЛАВА 1', title: 'Деревня под ударом', text: 'Гоблины уже прорвали защиту. Твой белый комплект подобран под класс. Осмотрись, выбери питомцев и помоги жителям отбить нападение.' }
    ];
    function storyShow() {
      if (!storyIntro) {
        var st = document.createElement('style');
        st.textContent = '#storyIntro{position:fixed;inset:0;z-index:100000;display:grid;place-items:center;padding:18px;box-sizing:border-box;background:radial-gradient(ellipse at 50% 42%,rgba(75,35,34,.55),rgba(7,6,12,.94) 72%);color:#f5e5ce;font-family:var(--font-body,system-ui,sans-serif);animation:storyIn .45s ease-out}#storyIntro[hidden]{display:none}@keyframes storyIn{from{opacity:0}to{opacity:1}}#storyIntro .storyCard{position:relative;width:min(620px,100%);box-sizing:border-box;padding:clamp(22px,5vw,42px);border:1px solid #bd8a4c;border-radius:16px;background:linear-gradient(145deg,rgba(42,25,22,.98),rgba(14,11,15,.98));box-shadow:0 24px 90px #000b,inset 0 1px #ffe0aa24;overflow:hidden}#storyIntro .storyCard:before{content:"";position:absolute;inset:-1px auto -1px 0;width:4px;background:linear-gradient(transparent,#f59c55,#ffd894,transparent);box-shadow:0 0 24px #fa9b57}#storyIntro .storyTag{color:#ffb36b;font-size:11px;letter-spacing:.18em;font-weight:800}#storyIntro .storyTitle{margin:14px 0 10px;font:700 clamp(28px,6vw,42px)/1.08 var(--font-display,Georgia,serif);color:#ffe3b9;text-shadow:0 2px 18px #f2743544}#storyIntro .storyText{margin:0;color:#e3d3c3;font-size:clamp(15px,2.4vw,18px);line-height:1.65}#storyIntro .storyProgress{display:flex;gap:7px;margin:26px 0 20px}#storyIntro .storyProgress i{height:3px;flex:1;background:#655044;border-radius:9px;transition:background .25s,box-shadow .25s}#storyIntro .storyProgress i.on{background:#ffad64;box-shadow:0 0 12px #ff9a50}#storyIntro .storyActions{display:flex;align-items:center;justify-content:space-between;gap:12px}#storyIntro .storySkip{border:0;background:transparent;color:#c5ae96;text-decoration:underline;font:inherit;font-size:13px;cursor:pointer;padding:10px 0}#storyIntro .storyNext{border:1px solid #ffd28d;border-radius:9px;padding:12px 22px;background:linear-gradient(#ffbd78,#e7793d);color:#28150e;font:700 15px var(--font-body,system-ui,sans-serif);cursor:pointer;box-shadow:0 5px 18px #0006}#storyIntro .storyNext:hover{filter:brightness(1.08)}@media(max-width:480px){#storyIntro .storyCard{padding:24px 20px;border-radius:13px}#storyIntro .storyProgress{margin:20px 0 16px}#storyIntro .storyActions{align-items:stretch;flex-direction:column-reverse}#storyIntro .storyNext{width:100%}}@media(prefers-reduced-motion:reduce){#storyIntro{animation:none}}';
        document.head.appendChild(st);
        storyIntro = document.createElement('section'); storyIntro.id = 'storyIntro'; storyIntro.hidden = true;
        storyIntro.innerHTML = '<div class="storyCard" role="dialog" aria-modal="true" aria-labelledby="storyTitle"><div class="storyTag" id="storyTag"></div><h2 class="storyTitle" id="storyTitle"></h2><p class="storyText" id="storyText"></p><div class="storyProgress" aria-hidden="true"><i></i><i></i><i></i></div><div class="storyActions"><button class="storySkip" type="button" id="storySkip">Пропустить вступление</button><button class="storyNext" type="button" id="storyNext">Далее →</button></div></div>';
        document.body.appendChild(storyIntro);
        function finishStory() { storyIntro.hidden = true; showStarterPets(); }
        storyIntro.querySelector('#storySkip').addEventListener('click', finishStory);
        storyIntro.querySelector('#storyNext').addEventListener('click', function () { storyPage++; if (storyPage >= storyPages.length) { finishStory(); return; } renderStory(); });
        storyIntro.addEventListener('keydown', function (e) { if (e.key === 'Escape') finishStory(); });
      }
      storyPage = 0; S.paused = true; storyIntro.hidden = false; renderStory();
      storyIntro.querySelector('#storyNext').focus();
    }
    function grantStarterLoadout() {
      var slots = ['helm', 'armor', 'shoulders', 'gloves', 'pants', 'boots', 'amulet', 'ring', 'ring2', 'ring3', 'ring4'];
      slots.forEach(function (slot) { if (!S.eq[slot]) S.eq[slot] = genItem(/^ring/.test(slot) ? 'ring' : slot, Math.max(1, S.level | 0), { tier: 0 }); });
      derive(); S.hp = S.maxHp; S.mp = S.maxMp;
      try { heroGearBuild(); } catch (eG) {}
    }
    var starterPets = { atk: 'wolf', heal: 'rabbit', loot: 'slime' }, starterPetBox = null;
    function renderStarterPets() {
      var root = starterPetBox.querySelector('#starterPetOptions'); root.innerHTML = '';
      [['atk', 'wolf', 'fox'], ['heal', 'rabbit', 'turtle'], ['loot', 'slime', 'owl']].forEach(function (group) {
        var role = group[0], row = document.createElement('section'); row.className = 'starterRole';
        var heading = document.createElement('h3'); heading.textContent = SLOT_N[role]; row.appendChild(heading);
        var choices = document.createElement('div'); choices.className = 'starterChoices';
        group.slice(1).forEach(function (id) {
          var si = petSpIdx(id), spec = PET_SP[si], b = document.createElement('button');
          b.type = 'button'; b.className = 'starterPet'; b.setAttribute('data-role', role); b.setAttribute('data-species', id);
          b.setAttribute('aria-pressed', starterPets[role] === id ? 'true' : 'false');
          var icon = document.createElement('span'); icon.className = 'starterPetIcon'; icon.textContent = spec.ic; b.appendChild(icon);
          var info = document.createElement('span'); info.className = 'starterPetInfo';
          var name = document.createElement('b'); name.textContent = spec.n; info.appendChild(name);
          var desc = document.createElement('small'); desc.textContent = spec.d; info.appendChild(desc); b.appendChild(info); choices.appendChild(b);
        });
        row.appendChild(choices); root.appendChild(row);
      });
    }
    function showStarterPets() {
      if (!starterPetBox) {
        var style = document.createElement('style');
        style.textContent = '#starterPetBox{position:fixed;inset:0;z-index:100001;display:grid;place-items:center;padding:16px;box-sizing:border-box;background:radial-gradient(ellipse at 50% 40%,rgba(75,35,34,.52),rgba(7,6,12,.95) 74%);color:#f5e5ce;font-family:var(--font-body,system-ui,sans-serif)}#starterPetBox[hidden]{display:none}#starterPetBox .starterCard{width:min(760px,100%);max-height:calc(100vh - 32px);overflow:auto;box-sizing:border-box;padding:clamp(20px,4vw,32px);border:1px solid #bd8a4c;border-radius:16px;background:linear-gradient(145deg,#2c1a17,#130d0d 78%);box-shadow:0 24px 90px #000b,inset 0 1px #ffe0aa24}#starterPetBox .starterEyebrow{color:#ffb36b;font-size:11px;letter-spacing:.16em;font-weight:800}#starterPetBox h2{margin:8px 0;color:#ffe3b9;font:700 clamp(25px,5vw,36px)/1.1 var(--font-display,Georgia,serif)}#starterPetBox .starterLead{margin:0 0 16px;color:#dfcdb9;line-height:1.5}#starterPetBox .starterRole{margin:14px 0 0}#starterPetBox .starterRole h3{margin:0 0 7px;color:#e9b86f;font-size:14px}#starterPetBox .starterChoices{display:grid;grid-template-columns:1fr 1fr;gap:8px}#starterPetBox .starterPet{display:flex;align-items:center;gap:12px;min-height:74px;padding:10px 12px;text-align:left;border:1px solid #6d4a30;border-radius:10px;background:linear-gradient(145deg,#241914,#17100e);color:#f4e3cf;cursor:pointer}#starterPetBox .starterPet[aria-pressed=true]{border-color:#ffc56f;box-shadow:0 0 0 1px #ffc56f66,0 0 18px #ee9b4633;background:linear-gradient(145deg,#49301d,#241610)}#starterPetBox .starterPetIcon{font-size:29px;filter:drop-shadow(0 3px 4px #0008)}#starterPetBox .starterPetInfo{display:grid;gap:3px}#starterPetBox .starterPetInfo small{color:#cbb9a5;font-size:11px;line-height:1.3}#starterPetBox .starterFooter{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:20px;padding-top:14px;border-top:1px solid #785639}#starterPetBox .starterReady{border:1px solid #ffd28d;border-radius:9px;padding:12px 20px;background:linear-gradient(#ffbd78,#e7793d);color:#28150e;font:700 15px var(--font-body,system-ui,sans-serif);cursor:pointer}#starterPetBox .starterReady:hover{filter:brightness(1.08)}#starterPetBox .starterHint{font-size:12px;color:#b9a58a}@media(max-width:520px){#starterPetBox .starterChoices{grid-template-columns:1fr}#starterPetBox .starterFooter{align-items:stretch;flex-direction:column-reverse}#starterPetBox .starterReady{width:100%}}';
        document.head.appendChild(style);
        starterPetBox = document.createElement('section'); starterPetBox.id = 'starterPetBox'; starterPetBox.hidden = true;
        starterPetBox.innerHTML = '<div class="starterCard" role="dialog" aria-modal="true" aria-labelledby="starterPetTitle"><div class="starterEyebrow">ПОДГОТОВКА К ПРОЛОГУ</div><h2 id="starterPetTitle">Собери первую команду</h2><p class="starterLead">Белая экипировка уже надета: оружие выбрано по твоему классу. Выбери по одному питомцу каждой роли — их можно будет заменить позже.</p><div id="starterPetOptions"></div><div class="starterFooter"><span class="starterHint">Боец · лекарь · грузчик</span><button type="button" class="starterReady" id="starterPetReady">В деревню с отрядом</button></div></div>';
        document.body.appendChild(starterPetBox);
        starterPetBox.querySelector('#starterPetOptions').addEventListener('click', function (e) {
          var b = e.target.closest('.starterPet'); if (!b) return;
          starterPets[b.getAttribute('data-role')] = b.getAttribute('data-species'); renderStarterPets();
        });
        starterPetBox.querySelector('#starterPetReady').addEventListener('click', function () {
          S.pets = []; S.petAct = -1; S.petTm = [];
          var assigned = { heal: -1, atk: -1, loot: -1 };
          ['heal', 'atk', 'loot'].forEach(function (role) { var ix = petAdd(petSpIdx(starterPets[role]), 0, true); if (ix >= 0) assigned[role] = ix; });
          petCrewSet(assigned); starterPetBox.hidden = true; S.paused = false; S.prologueStage = 1; S.firstCrystal = false; S.firstOutpost = false; S.secondCrystal = false; S.thirdCrystal = false; S.fourthCrystal = false; S.fifthCrystal = false; S.sixthCrystal = false; S.barrierActivated = false; saveDirty = true;
          try { saveGame(); } catch (eS) {}
          startLevel(1, false);
          setTimeout(function () { toast('<b>На деревню напали!</b> Очисти лагеря, затем активируй алтарь и победи вожака гоблинов. Коснись жителей, если нужен совет.', '#ffd27a'); }, 900);
        });
      }
      renderStarterPets(); S.paused = true; starterPetBox.hidden = false; starterPetBox.querySelector('#starterPetReady').focus();
    }
    function renderStory() {
      var page = storyPages[storyPage];
      storyIntro.querySelector('#storyTag').textContent = page.tag;
      storyIntro.querySelector('#storyTitle').textContent = page.title;
      storyIntro.querySelector('#storyText').textContent = page.text;
      storyIntro.querySelectorAll('.storyProgress i').forEach(function (el, i) { el.classList.toggle('on', i <= storyPage); });
      storyIntro.querySelector('#storyNext').textContent = storyPage === storyPages.length - 1 ? 'Выбрать отряд' : 'Далее →';
    }
    $('cGo').addEventListener('click', function () { try { S.hname = String($('cName').value || '').replace(/[<>&"]/g, '').trim().slice(0, 16); } catch (eN) {} cr.hidden = true; document.body.classList.remove('creating'); try { resize(); } catch (eR) {} if (radius0) radius = radius0; grantStarterLoadout(); saveReady = true; saveDirty = true; close(); storyShow(); });
    var welcomeExtras = $('welcomeExtras'), welcomeMenuToggle = $('welcomeMenuToggle');
    welcomeMenuToggle.addEventListener('click', function () { welcomeExtras.hidden = !welcomeExtras.hidden; welcomeMenuToggle.setAttribute('aria-expanded', welcomeExtras.hidden ? 'false' : 'true'); });
     $('wStart').addEventListener('click', function () { welcomePause(); if (fromMenu || hadSave) { close(); return; } crOpen(); }); $('wRStart').addEventListener('click', function () { if (fromMenu) { w.hidden = true; welcomePause(); S.paused = prev; } else close(); });
     function bestRecovery() {
       var current = null, best = null;
       try { current = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) {}
       var keys = [SAVE_KEY + '-recovery', SAVE_KEY + '-before-share', SAVE_KEY + '-before-story', SAVE_KEY + '-before-restore', SAVE_KEY + '-bad'];
       var other = GAME_MODE === 'deep' ? 'sunset-travel-preview-v1' : 'sunset-deep-mine-preview-v1';
       keys.push(other, other + '-recovery', other + '-before-share', other + '-before-story', other + '-before-restore', other + '-bad');
       keys.forEach(function (key) { try {
         var raw = localStorage.getItem(key), d = JSON.parse(raw || 'null'), score = saveScore(d);
         if (score <= saveScore(current) || (best && score <= best.score)) return;
         best = { raw: raw, data: d, score: score, other: key.indexOf(other) === 0, emergency: /-bad$/.test(key) };
       } catch (e) {} });
       return best;
     }
     var recovery = bestRecovery();
     $('wRestore').hidden = !recovery;
     if (recovery) $('wRestore').textContent = '↶ Восстановить героя: ур. ' + (recovery.data.S.level || 1) + (recovery.other ? ' (другой режим)' : recovery.emergency ? ' (аварийная копия)' : ' · глубина ' + (recovery.data.depth || 1));
     $('wRestore').addEventListener('click', function () { try {
       var previous = bestRecovery(); if (!previous) { toast('Резервная копия не найдена', '#ffb0a0'); return; }
       var current = localStorage.getItem(SAVE_KEY); if (current) localStorage.setItem(SAVE_KEY + '-before-restore', current);
       var restored = previous.data;
       if (previous.other || previous.emergency) { restored = JSON.parse(previous.raw); restored.depth = 1; if (previous.other && GAME_MODE === 'deep') restored.S.expedition = {anchors:{1:true},back:1,shops:{}}; }
       localStorage.setItem(SAVE_KEY, JSON.stringify(restored));
       noSave = true; window.__noSave = true; location.reload();
     } catch (e) { toast('Не удалось восстановить сохранение', '#ffb0a0'); } });
    $('wRules').addEventListener('click', function () { welcomeExtras.hidden = true; welcomeMenuToggle.setAttribute('aria-expanded', 'false'); showRules(true); }); $('wBack').addEventListener('click', function () { if (fromMenu) { w.hidden = true; welcomePause(); S.paused = prev; } else showRules(false); });
    (function () {
      var cb = $('wAutoFs'), on = true; try { on = localStorage.getItem('sunset-autofs') !== '0'; } catch (e) {}
      if (cb) { cb.checked = on; cb.addEventListener('change', function () { try { localStorage.setItem('sunset-autofs', cb.checked ? '1' : '0'); } catch (e) {} }); }
      /* браузер разрешает полный экран только по жесту игрока: берём первое нажатие «Начать путь» */
      ['wStart', 'wRStart'].forEach(function (id) { var b = $(id); if (b) b.addEventListener('click', function () { if (cb && !cb.checked) return; var f = $('b-full'); if (f && !document.fullscreenElement && !document.webkitFullscreenElement) f.click(); }, true); });
    })();
    $('wFull').addEventListener('click', function () { var f = $('b-full'); if (f) f.click(); });
    var armed = false; $('wNew').addEventListener('click', function () { if (!armed) { armed = true; $('wNew').textContent = 'Точно? Прогресс будет удалён. Нажмите ещё раз'; setTimeout(function () { armed = false; $('wNew').textContent = 'Начать заново'; }, 4000); return; } try { var beforeNew = localStorage.getItem(SAVE_KEY); if (beforeNew) keepRecovery(beforeNew); localStorage.removeItem(SAVE_KEY); } catch (e) {} noSave = true; location.reload(); });
    $('mRules').addEventListener('click', function () { menuEl.hidden = true; S.paused = prePause; open(true); });
    var sb = $('supBox'); function supOpen() { var wasP = S.paused; S.paused = true; sb.hidden = false; sb._p = wasP; if (SUPPORT_URL) { $('supLink').href = SUPPORT_URL; $('supLink').hidden = false; }
      if (SUPPORT_REQ) { $('supReq').textContent = SUPPORT_REQ; $('supReqBox').hidden = false; }
      if (SUPPORT_MAIL) { $('supMail').textContent = SUPPORT_MAIL; $('supMail').href = 'mailto:' + SUPPORT_MAIL; $('supMailBox').hidden = false; }
      if (SUPPORT_TEL) { var tl = $('supTel'); tl.textContent = SUPPORT_TEL.replace(/^\+7(\d{3})(\d{3})(\d{2})(\d{2})$/, '+7 $1 $2-$3-$4'); tl.href = 'tel:' + SUPPORT_TEL; $('supTelBox').hidden = false; }
      $('supNone').hidden = !!(SUPPORT_URL || SUPPORT_REQ || SUPPORT_MAIL || SUPPORT_TEL); }
    $('supCopy').addEventListener('click', function () { try { navigator.clipboard.writeText(SUPPORT_REQ); $('supCopy').textContent = 'Скопировано'; setTimeout(function () { $('supCopy').textContent = 'Скопировать реквизиты'; }, 1500); } catch (e) {} });
    function supClose() { sb.hidden = true; if (w.hidden) S.paused = !!sb._p; }
    $('supClose').addEventListener('click', supClose); sb.addEventListener('click', function (e) { if (e.target === sb) supClose(); });
    $('wSupBtn').addEventListener('click', supOpen); $('mSupBtn').addEventListener('click', function () { menuEl.hidden = true; S.paused = prePause; supOpen(); });
    open(false); try { if (localStorage.getItem('sunset-start-story') === '1') { localStorage.removeItem('sunset-start-story'); crOpen(); } } catch (e) {} document.documentElement.classList.add('startup-ready');
  })();

// ===== version =====
// Версия игры и история обновлений.
/* ===== версия игры и «Что нового» ===== */
(function () {
   var VERSION = '1.2.61';
  var VK_GROUP = 'https://vk.ru/craftgamescg';
  var NEWS_SEEN_KEY = 'sunset-news-seen-dec18-2026';
  function groupLink(text) {
    return '<a href="' + VK_GROUP + '" target="_blank" rel="noopener noreferrer" style="color:#ffdc91;pointer-events:auto">' + text + '</a>';
  }
  var newsNoticeShown = false;
  document.addEventListener('sunset-play-started', function () {
    if (newsNoticeShown) return;
    newsNoticeShown = true;
    try {
      if (localStorage.getItem(NEWS_SEEN_KEY)) return;
      localStorage.setItem(NEWS_SEEN_KEY, '1');
    } catch (e) {}
    toast('<b>Большое обновление!</b> ' + groupLink('Новости игры в группе ВК'), '#ffdc91');
  });
  var LOG = [
    ['1.2.61 · Большое обновление', '18 декабря 2026', [
      'Инвентарь: настрой, что надевать, какие вещи продавать, когда изучать книги и применять расширения. Замок на надетой вещи закрепляет её в слоте.',
      'Редкие гоблины: казначей разбрасывает монеты, барахольщик роняет экипировку, хранитель даёт много опыта.',
      'Питомцы растут и меняют стадии. Крылатый дракон приподнимается над землёй на ходу.',
      'Святилище открывается с 50 метров. Сильные герои могут прыгнуть на 1000 глубин вперёд и вернуться на посещённые глубины.',
      'У монет появился отскок. Магнит и артефакт обрабатывают добычу по очереди, а массовый сбор в Кровавых вратах реже обновляет интерфейс.',
      'На телефоне у инвентаря появились вкладки. При сворачивании игры браузер получает дополнительную команду сохранить прогресс.'
    ]],
    ['1.2.60', '15 декабря 2026', ['С врагов и сундуков теперь выпадает золото отдельной светящейся кучкой монет.', 'Чем глубже глубина, тем больше золота; элиты, боссы и драконы дают больше.', 'При выпадении и подборе играет приятный перезвон монет.']],
    ['1.2.59', '15 декабря 2026', ['Кнопка «Задания» снизу стала иконкой списка заданий.', 'Рядом добавлена кнопка «Рейтинг сил» с иконкой кубка.']],
    ['1.2.58', '15 декабря 2026', ['В настройках авто инвентаря можно включить «Изучать все книги», «Изучать расширение рюкзака» и «Изучать расширение навыков».', 'После изучения расширения скиллов новая ячейка сразу появляется на панели; авто обрабатывает книги и расширения при подборе добычи.']],
    ['1.2.57', '15 декабря 2026', ['Кнопка «Всё сразу» теперь открывает ячейки, изучает книги и продаёт ненужные книги вместе с остальным авто.', 'В инвентаре появилась кнопка «Продать лишние книги»; закреплённые книги и книги, пригодные для слияния, не продаются.']],
    ['1.2.56', '15 декабря 2026', ['Справа вверху видно, сколько игроков было в игре за последние три минуты. Нажми на число, чтобы открыть список игроков и чат.', 'Под каждой вещью появился рейтинг. Зелёная стрелка показывает улучшение для того же слота.', 'В инвентаре доступно бесплатное «Авто». Можно надевать лучшее, сохранять тип оружия и продавать слабые вещи выбранных видов и редкостей. До включения видны количество и сумма продажи.']],
    ['1.2.55', '15 декабря 2026', ['У Странника без класса появился новый мужской облик с плащом и доспехами. Он виден и в сохранённой игре.', 'Странник меняет оружие вместе с экипировкой, при колдовстве поднимает правую руку. Камеру можно приблизить колесом мыши или жестом двумя пальцами.']],
    ['1.2.68', '16 декабря 2026', ['Исправлено усиленное свечение для импортированной модели героя.', 'Теперь крупный ореол и источник света применяются одинаково к обеим моделям оружия.']],
    ['1.2.67', '16 декабря 2026', ['Усилено визуальное свечение заточенного оружия: добавлен яркий ореол поверх геометрии и цветной источник света.', 'Ореол пульсирует и увеличивается вместе с уровнем заточки.']],
    ['1.2.66', '16 декабря 2026', ['Свечение заточки перенесено непосредственно на материал оружия — оно стало заметным на всех моделях героя.', 'Сохранены цветовые ступени и усиление свечения от +1 до +10.']],
    ['1.2.65', '16 декабря 2026', ['Исправлено мгновенное обновление свечения оружия после успешной заточки.', 'Аура теперь появляется сразу после изменения уровня + и корректно обновляется для разных моделей героя.']],
    ['1.2.64', '16 декабря 2026', ['Святилище позволяет выбирать прыжок вперёд от +1 до +100 глубин.', 'Дальняя глубина требует достаточной силы героя: учитываются уровень и рейтинг экипировки.', 'Уже посещённые глубины доступны для возврата без повторного требования силы.']],
    ['1.2.63', '16 декабря 2026', ['Максимальная заточка оружия ограничена уровнем +10.', 'Заточенное оружие теперь светится по ступеням: голубой свет на ранних уровнях, фиолетовый на средних и золотой/бело-золотой на высших.', 'Сила свечения и размер ауры постепенно растут от +1 до +10.']],
    ['1.2.62', '16 декабря 2026', ['Быстрые пути открываются ступенчато после зачистки глубин: +5 на 10-й, +10 на 25-й, +25 на 50-й, +50 на 100-й и +100 на 200-й.', 'Святилище переносит только на уже посещённые или открытые глубины, поэтому глубокие прыжки требуют сильного героя и не пропускают прохождение.', 'Сюжетные порталы, персонажи, кристаллы и королевская линия сохранены.']],
    ['1.2.61', '16 декабря 2026', ['Добавлено святилище переходов рядом с порталом и в королевской зоне: выбор глубины, прыжки на 10/25/50/100 и список посещённых глубин для возврата.', 'Добавлены 10 независимых слотов персонажей с сохранением прогресса отдельно; старое сохранение переносится в слот 1 без перезаписи.', 'Ползунок, числовой ввод и история переходов святилища сохраняются отдельно от старых данных.']],
    ['1.2.51', '14 декабря 2026', ['В инвентаре вещи собраны по типам, книги ячеек можно открыть отдельной быстрой кнопкой.', 'После открытия всех 40 ячеек лишние книги продаются как хлам, новые автоматически обмениваются на золото.', 'Торговец с караваном убран из локаций; быстрые переходы через лагеря сохранены.', 'При переходе на новую глубину игра остаётся в полноэкранном режиме.', 'Кнопка «Задания» показывает цель и ведёт к доступной сюжетной точке; на карте указаны глубины.', 'В замке портал отодвинут от трона, обновлён облик короля.']],
    ['1.2.50', '14 декабря 2026', ['В локациях оставлен один портал для движения вперёд. Возврат в пройденные сюжетные места доступен через карту кампании.', 'Подсказки о переходах обновлены.']],
    ['1.2.49', '14 декабря 2026', ['После поднятия барьера начата глава II «След снятой печати»: задания короля ведут через Кривую гать и Сторожевую башню.', 'На карте появились сюжетные точки и текущая цель. Найденные улики и продвижение главы сохраняются.']],
    ['1.2.48', '14 декабря 2026', ['Исправлена загрузка персонажа с перчатками и пустой левой рукой.', 'Исправлено отображение перчаток с дальнобойным оружием.']],
    ['1.2.47', '14 декабря 2026', ['Защищено сохранение при запуске и смене режимов.', 'Добавлено восстановление доступных резервных копий персонажа.']],
     ['1.2.46', '13 декабря 2026', ['Книги помечены по назначению; фолианты экипировки требуют явной кнопки.', 'Торговец показывает сравнение по одному нажатию.', 'Карта позволяет перейти к пройденным сюжетным точкам и яснее показывает кристаллы.']],
     ['1.2.45', '13 декабря 2026', ['Товары торговца получили изображения и подсказки: оружие и броня сравниваются с надетыми вещами.', 'Старые сообщения чата можно скрыть на своём устройстве и вернуть обратно.']],
     ['1.2.44', '13 декабря 2026', ['Сокращено число обычных мешков с вещами на земле: лишние превращаются в золото, книги и редкие награды сохраняются.', 'Инвентарь перестал заново загружать изображение героя при каждом обновлении.', 'В меню добавлен отчёт о проблеме: комментарий игрока и диагностика одним файлом или копированием.']],
     ['1.2.43', '13 декабря 2026', ['Кнопка «Чат» мигает, пока есть непрочитанные сообщения. Список участников поясняет, что сервер видел их за последние 3 минуты.', 'Отправка сообщений больше не делает повторную проверку готовности сервера перед каждым сообщением.']],
     ['1.2.42', '13 декабря 2026', ['Новые сообщения общего чата появляются поверх игры; счётчик на кнопке «Чат» показывает непрочитанные. Нажатие на уведомление открывает переписку.']],
     ['1.2.41', '13 декабря 2026', ['После зачистки лагерей на обычных глубинах цель ведёт к алтарю и боссу, а не пропадает.']],
     ['1.2.40', '13 декабря 2026', ['На первой глубине деревьев стало меньше. Вокруг алтаря босса оставлена свободная площадка для боя.']],
     ['1.2.39', '13 декабря 2026', ['Начата новая графика Пограничной деревни: дома с деревянным каркасом и черепичными крышами, фактура земли, осенняя палитра и более густые деревья.', 'Каменный портал на поверхности и гоблинские палатки получили новую форму. Торговец теперь стоит рядом с ослом и повозкой.', 'В дополнительных действиях инвентаря продажа белых, синих, жёлтых и всех незакреплённых вещей выполняется одним нажатием.', 'Если браузер VK сбросит полный экран при переходе или рекламе, игра покажет кнопку возврата.']],
     ['1.2.38', '13 декабря 2026', ['Кнопка «Продолжить путь» больше не сбрасывает сохранение. Добавлено восстановление прежнего прогресса после ошибочного начала сюжета.', 'Дом убран с площадки портала в деревне.', 'Кнопка карты перенесена в правый нижний угол и получила новый значок.']],
    ['1.2.37', '13 декабря 2026', ['Новая большая рельефная карта с туманом войны, метками мест, перемещением и масштабированием.', 'Возврат и продвижение через порталы; прямые кнопки перехода убраны.', 'Очищенные сюжетные земли сохраняют результат, кристаллы не появляются повторно. Торговец получил отдельную заметную метку.', 'Меню упрощено: карта открывается кнопкой в игре, автоматическое сохранение оставлено, резервная копия перенесена в дополнительные действия.']],
    ['1.2.36', '13 декабря 2026', ['Перерисованы Староста и Дозорный: лица, волосы, одежда и разные силуэты.', 'Добавлены лёгкие движения ожидания, повороты головы, жест Старосты и качание фонаря Дозорного.']],
    ['1.2.35', '13 декабря 2026', ['В инвентаре собраны четыре главных действия: изучить книги, продать хлам, надеть лучшее и заточить выбранную надетую вещь.', 'Второстепенные действия с рюкзаком убраны в раскрываемое меню.']],
    ['1.2.34', '13 декабря 2026', ['Перебалансированы первые глубины: на первой враги 1–3 уровня, босс около 4 уровня; на второй враги растут постепенно.', 'На смартфонах добавлена явная кнопка «Атаковать ближайшего».']],
    ['1.2.33', '13 декабря 2026', ['Общий герой сохраняет вещи, уровень и навыки при смене режимов.', 'На телефоне добавлена кнопка удара и исправлено масштабирование камеры двумя пальцами.', 'Доступен черновой пролог и сюжетная карта.']],
    ['1.2.31', '10 декабря 2026', ['Начать сюжет теперь запускает чистый пролог с созданием героя; прежнее сохранение остаётся в резерве.', 'На ПК добавлено движение WASD и стрелками вверх/вниз.']],
    ['1.2.30', '10 декабря 2026', ['Карта больше не предлагает прямой переход к далёкой открытой точке, которую игра ещё не разрешает посетить.', 'Такие области видны на карте и отмечены как доступные через сюжетный портал.']],
    ['1.2.29', '10 декабря 2026', ['Карта сохраняет сюжетное последствие найденных улик: на Сером рубеже раскрыт след снятой печати.', 'Подсказка кампании отмечает, что личность виновника ещё неизвестна.']],
    ['1.2.28', '10 декабря 2026', ['Три найденные улики складываются в необязательную сюжетную разгадку.', 'За завершение цепочки выдаётся разовая награда золотом; старые сохранения с уже собранными уликами тоже учитываются.']],
    ['1.2.27', '10 декабря 2026', ['Карта показывает текущую задачу и объясняет, что откроет следующий сюжетный путь.', 'Подсказка обновляется по этапам пролога, аванпоста и поиска защитных кристаллов.']],
    ['1.2.26', '10 декабря 2026', ['Карта кампании теперь показывает открытые пути между сюжетными точками.', 'Пройденные маршруты отмечены отдельно, а связи в неизвестные земли скрыты туманом войны.']],
    ['1.2.25', '10 декабря 2026', ['Исправлено отображение счётчика необязательных сюжетных находок.', 'Число найденных улик обновляется сразу после исследования.']],
    ['1.2.24', '10 декабря 2026', ['В окне целей появился компактный счётчик найденных улик Серого рубежа.', 'Улики остаются необязательными и не подменяют основную задачу региона.']],
    ['1.2.23', '10 декабря 2026', ['На Сером рубеже спрятаны три сюжетные улики, которые можно исследовать отдельно от боевых лагерей.', 'Найденные улики сохраняются и раскрывают след предательства вокруг древнего алтаря.']],
    ['1.2.22', '10 декабря 2026', ['У каждого лагеря Серого рубежа появилась короткая сюжетная сцена при приближении.', 'Истории раскрывают, что случилось у пристани, дозора, ворот и гоблинского укрепления.']],
    ['1.2.21', '10 декабря 2026', ['На Сером рубеже цель ведёт к следующему неочищенному лагерю и показывает его название.', 'Активный лагерь выделен на местности; после зачистки указатель переключается на следующий.']],
    ['1.2.20', '10 декабря 2026', ['У районов Серого рубежа появились отдельные природные акценты: сосновая чаща, каменистый берег и сухие деревья.', 'Локальные группы декора помогают ориентироваться на маршруте без тяжёлого увеличения общего числа объектов.']],
    ['1.2.19', '10 декабря 2026', ['В Сером рубеже появились разные силуэты лагерей: дозорная вышка, каменные ворота и гоблинский частокол.', 'Ориентиры помогают узнавать районы с расстояния и поддерживают маршрут к кристаллу.']],
    ['1.2.18', '10 декабря 2026', ['У Серого рубежа появились заданные районы и маршрут между лагерями к алтарю.', 'Сюжетная вылазка теперь читается как путь через остров, а не случайный набор точек.']],
    ['1.2.17', '10 декабря 2026', ['Серый рубеж стал первым крупным сюжетным регионом с берегом и причалом.', 'Лагеря и алтарь распределены по большей площади; плотность декора ограничена для сохранения производительности.']],
    ['1.2.16', '10 декабря 2026', ['На карте кампании появился настоящий туман войны: неизвестные названия и области скрыты.', 'Новые участки открываются по мере продвижения и сохраняемых точек пути; исследование не требует собирать проценты карты.']],
    ['1.2.15', '10 декабря 2026', ['Кампания расширена до шести последовательных миссий за кристаллами на глубинах 3, 5, 7, 9, 11 и 13.', 'Каждый найденный кристалл сохраняется; после всех шести на карте можно поднять защитный барьер.']],
    ['1.2.14', '10 декабря 2026', ['После освобождения аванпоста открывается новая миссия на Осколочном утёсе за вторым кристаллом.', 'Второй кристалл сохраняется, отмечается на карте кампании и добавляет прогресс к цели из шести кристаллов.']],
    ['1.2.13', '10 декабря 2026', ['Сглажено освещение рельефа и инстансных деревьев, кустов и камней: переходы между гранями стали мягче.', 'Число полигонов не увеличено, чтобы сохранить лёгкость игры на телефонах.']],
    ['1.2.12', '10 декабря 2026', ['Добавлена карта кампании с деревней, замком, Серым рубежом и аванпостом.', 'Пройденные этапы отмечаются; быстрое перемещение доступно только к открытому сюжетом или уже посещённому месту.']],
    ['1.2.11', '10 декабря 2026', ['После первого кристалла открывается миссия на Перевале Стражей.', 'Очисти лагеря, победи главаря и подними знамя аванпоста, чтобы открыть дорогу дальше.']],
    ['1.2.10', '10 декабря 2026', ['После аудиенции открывается сюжетная вылазка на Серый рубеж.', 'Очисти лагеря, победи вожака и подбери первый защитный кристалл у алтаря — после этого откроется портал дальше.']],
    ['1.2.9', '10 декабря 2026', ['После спасения деревни портал ведёт во двор отдельной безопасной сцены замка.', 'Во дворце король Эдгар открывает путь дальше и ставит цель кампании — искать защитные кристаллы для рубежей.']],
    ['1.2.8', '10 декабря 2026', ['Реплики Старосты и Дозорного открываются в удобном окне с паузой, а не исчезают как короткое уведомление.', 'После победы жители благодарят героя и сообщают, что гонец отправлен к королю.']],
    ['1.2.7', '10 декабря 2026', ['На площади появились Староста и Дозорный: кликни или коснись их, чтобы узнать о нападении и поговорить после победы.', 'Реплики меняются после спасения деревни; жители не блокируют движение и доступны на ПК и смартфоне.']],
    ['1.2.6', '10 декабря 2026', ['На первом уровне добавлена деревня из четырёх хижин вокруг стартовой площади; для лагерей гоблинов оставлено свободное пространство.', 'После выбора отряда игровая сцена перестраивается в пограничную деревню, сохраняя выбранного героя и питомцев.']],
    ['1.2.5', '10 декабря 2026', ['После выбора питомцев начинается задание пролога: очистить лагеря гоблинов, активировать алтарь и победить вожака.', 'Цель на экране показывает следующий шаг обороны; завершение боя сохраняется как спасение деревни. Это сюжетный слой поверх первой существующей локации.']],
    ['1.2.4', '10 декабря 2026', ['Для нового героя выдаётся полный белый комплект экипировки с оружием выбранного класса.', 'Перед выходом игрок выбирает стартовую команду: бойца, лекаря и грузчика; питомцы сразу назначаются в отряд.']],
    ['1.2.3', '10 декабря 2026', ['Начат графический апгрейд: более округлые и плавно освещённые модели героя и гоблинов.', 'Для нового героя добавлено короткое вступление о попадании в игру и нападении гоблинов на пограничную деревню.', 'Текущая игра сохранена отдельным файлом; старые сохранения продолжают использовать прежний формат.']],
    ['v267', '10 декабря 2026', ['Кнопка «ОЧ» переименована в «Чат». Герой автоматически подключается к общему чату после выбора ника.', 'При входе другого игрока появляется уведомление на 8 секунд. Уведомления можно отключить в карточке и снова включить в Меню → Интерфейс.']],
    ['v266', '9 декабря 2026', ['Исправлен старт новой игры: если сохранённого героя нет, открывается создание героя с выбором класса и устройства. Существующий герой продолжает сохранённую игру.','В чате убраны действия на собственных сообщениях; серверный код отклоняет жалобы на свои сообщения.']],
    ['v265', '9 декабря 2026', ['На каждой пятой глубине появился отдельный портал возврата: с 5-й — на 1-ю, с 10-й — на 5-ю и далее. Портал вперёд остаётся отдельным.']],
    ['v264', '9 декабря 2026', ['Навык с отбрасыванием больше не сдвигает гоблинские хижины.']],
    ['v263', '9 декабря 2026', ['Дорисованы иконки всех видов оружия: двуручный меч, кинжал, лук, посох, скипетр и три рукопашных стиля.', 'Левая рука теперь показывает подходящий предмет: щит, парный меч, кинжал, фолиант или скипетр. Обновлены иконки расширения рюкзака и пустых ячеек экипировки.']],
    ['v262', '9 декабря 2026', ['Убрано всплывающее мини-обучение «Поляна питомцев» при подходе к зверькам.', 'Приручение, кнопка «Приручить всех рядом» и описание питомцев в памятке сохранены.']],
    ['v261', '9 декабря 2026', ['Обязательное пошаговое обучение заменено одним коротким сообщением при создании героя.', 'Во время чтения игра ставится на паузу. Памятку можно снова открыть через меню «Первые шаги».', 'Начальный сундук с вещью и книгой сохранён. Готовые герои не проходят обучение повторно.']],
    ['v260', '9 декабря 2026', ['Перерисован инвентарь: снаряжение вокруг героя, рюкзак в центре, описание и действия справа.', 'Книги, оружие, броня и украшения получили яркие предметные иконки. Все прежние 13 ячеек экипировки сохранены.', 'Из инвентаря можно изучить все подходящие книги и продать хлам. Книги можно закреплять и перекладывать в сундук.', 'У окна инвентаря рядом с закрытием доступны перемещение, размер окна и размер текста.']],
    ['v259', '9 декабря 2026', ['Быстрые переходы открываются только после победы над боссами: +5 на глубине 10, +10 на 25, +25 на 50, +50 на 100 и +100 на 200.', 'До десятой глубины доступны обычные переходы по одной глубине. Новое направление отмечается у лагеря после победы над боссом.', 'При первом открытии каждого быстрого пути появляется короткое объяснение; достигнутые открытия сохраняются.']],
    ['v258', '8 декабря 2026', ['В окне навыков появилась кнопка «Изучить книги из рюкзака»: она разом изучает новые и усиливает уже известные навыки.', 'Закреплённые книги, книги расширения ячеек и книги для навыков максимального уровня остаются в рюкзаке.', 'Переходы между глубинами по-прежнему открываются постепенно, начиная с пятой глубины.']],
    ['v257', '8 декабря 2026', ['На первых четырёх глубинах быстрые переходы у лагерей скрыты: новичок проходит игру последовательно.', 'Переходы открываются постепенно: +5 с глубины 5, +10 с 10, +25 с 25, +50 с 50 и +100 только со 100.', 'При первом открытии появляется короткая подсказка; правила переходов добавлены в памятку игрока.']],
    ['v256', '8 декабря 2026', ['После перехода на новую глубину в нижней панели появляется кнопка возврата на прежнюю глубину: не нужно умирать или вводить номер.', 'В меню добавлены «Глубины и возврат»: там можно вернуться одной кнопкой или выбрать уже открытую глубину.', 'Кнопка «Уровень» переименована в «Глубина»; при переходах игра запоминает последнюю посещённую глубину.']],
    ['v255', '8 декабря 2026', ['Здоровье выбранного врага стало компактнее и размещено сверху по центру, в том числе в оконном режиме.', 'Старый стандартный сдвиг полоски автоматически исправляется; на маленьких экранах она уменьшается ещё сильнее.', 'В инвентаре появилась видимая кнопка «Продать белые»: обычные незакреплённые вещи продаются одним нажатием. Остальные массовые продажи по-прежнему требуют подтверждения.']],
    ['v254', '8 декабря 2026', ['Обязательное обучение сокращено до двух глав: движение, добыча, окно героя и первый бой.', 'Питомцы, хижины, врата и навыки объясняются короткими подсказками по ситуации; настройка окон остаётся в меню и памятке.', 'Главу можно пропустить после 12 секунд, а обучение закрыть в любой момент.']],
    ['v253', '8 декабря 2026', ['Переработаны силуэты героя, гоблина и хижины: у героя составной плащ и броня, у гоблина щит и выразительное лицо, у хижины крупные украшения и вход.', 'Графика остаётся лёгкой для браузера; это первая заметная ступень к новому стилю.']],
    ['v252', '8 декабря 2026', ['Первая правка 3D-графики: хижины гоблинов получили каменный цоколь, деревянные балки, многослойную крышу и освещённый вход.', 'Гоблины получили детали одежды: пояс, пряжку и наплечники.']],
    ['v251', '8 декабря 2026', ['Окно инвентаря больше не подскакивает при выборе предмета: область кнопок действий сохраняет постоянную высоту.']],
    ['v250', '8 декабря 2026', ['50 ячеек рюкзака доступны бесплатно всем, включая старые сохранения. Расширение на 5 ячеек можно добыть у босса или купить за игровое золото.', 'Автобой: 30 минут пробного времени расходуются только при включённой автоматике. После этого остаётся ручная игра; в ВК можно получить до трёх раз по 15 минут за просмотр рекламы.', 'Платный доступ пока не включён: для него требуется серверное подтверждение платежа.']],
    ['v249', '8 декабря 2026', ['На стартовом экране размещена исходная иллюстрация без видео и звука.', 'Заголовок остаётся видимым; выбор между «Глубинами острова» и «Путешествием» доступен на стартовом экране.', 'Убрана вспышка игрового интерфейса при загрузке.', 'Кнопка запуска показывает «Начать путь» без сохранения и «Продолжить путь» при наличии прогресса.', 'Правила, полноэкранный режим и поддержка собраны в дополнительном меню.']],
    ['v248', '6 декабря 2026', ['Бонусы классов отображаются в характеристиках.', 'Лучник получает +10% урона с луком. Классы не ограничивают оружие и экипировку.', 'Улучшены значки вещей и полосы здоровья хижин.']],
    ['v247', '6 декабря 2026', ['ОЧ: общий онлайн и чат. Две вкладки, площадка и версия участников, жалобы и скрытие сообщений игрока. Для подключения требуется обновление сервиса автором.']],
    ['v246', '6 декабря 2026', ['Полоски здоровья видны над ближайшими врагами. Выбранная цель выделена.']],
    ['v245', '6 декабря 2026', ['После смерти враги возвращаются к своим лагерям.', 'Враги обходят костры и постройки; застрявшие находят дорогу домой.']],
    ['v244', '6 декабря 2026', ['После смерти можно вернуться к костру или отступить на 5, 10, 25 либо 50 глубин. Недоступные варианты скрыты.']],
    ['v243', '6 декабря 2026', ['Клик или тап рядом с врагом выбирает его для обычной атаки.', 'Здоровье ближайшего врага видно и до выбора цели.']],
    ['v242', '6 декабря 2026', ['Проходы в лагерях появляются после зачистки охраны и работают при входе в кольцо.', 'Кнопка маршрутов убрана из меню.']],
    ['v241', '6 декабря 2026', ['После зачистки лагеря светящееся кольцо открывает переход на указанную глубину. Войди в него.']],
    ['v240', '6 декабря 2026', ['Питомцы перенесены во вкладку «Герой».', 'Действия с рюкзаком собраны в компактное меню.']],
    ['v239', '6 декабря 2026', ['Поддержка и обновления версии на itch.io прекращаются. Дальнейшая разработка игры продолжится во ВКонтакте.', 'В этой версии убрана автоматизация инвентаря и навыков. Вещи надеваются, книги изучаются, навыки размещаются и усиливаются вручную.']],
    ['v238', '6 декабря 2026', ['Версия itch.io: интерфейс, лагеря, переходы и торговец']],
    ['v236', '6 декабря 2026', ['Пять лагерей с переходами +5, +10, +25, +50 и +100 после победы над охраной', 'Возвращение на предыдущую и покорённые глубины через Пути глубин', 'Редкий торговец с сохраняемым ассортиментом книг и расширений']],
    ['v234', '6 декабря 2026', ['Окна компактнее и удобнее на смартфонах по умолчанию', 'Настройки размера окна и текста появляются при касании окна', 'Автозаполнение навыков учитывает только открытые ячейки']],
    ['v233', '6 декабря 2026', ['В начале открыты 3 ячейки навыков; дополнительные ячейки открываются отдельными книгами с боссов и из сундуков', 'Старые сохранения сохраняют прежние открытые ячейки']],
    ['v231', '4 декабря 2026', ['Компактный интерфейс на телефонах: мельче кнопки внизу (Герой, Питомцы, АВТО, Собрать, Меню), шапка, орбы, панель умений, ячейки по бокам и подписи. Размеры интерфейса по умолчанию пересчитаны: прежние настройки размеров сброшены, их можно задать заново в «Меню»']],
    ['v230', '9 ноября 2026', ['ВК: перед рекламой игра сама выходит из полноэкранного режима (иначе ВК не показывал рекламу); во ВК автозапуск на весь экран выключен']],
    ['v229', '9 ноября 2026', ['В инвентаре кнопка «Само одевать лучшее: ВКЛ/ВЫКЛ»: теперь автоматическое одевание легко выключить']],
    ['v228', '9 ноября 2026', ['Реклама ВК: кнопка сундука появляется, только когда реклама готова; понятнее сообщение, если рекламы нет']],
    ['v227', '9 ноября 2026', ['Во ВКонтакте: реклама за награду (воскреснуть на месте, ×2 добыча с босса, сундук раз в 10 минут) и изредка между глубинами. На других сайтах рекламы нет']],
    ['v226', '9 ноября 2026', ['На телефонах интерфейс по умолчанию мельче (окна 80%, нижняя панель 70%); настраивается в Меню → Интерфейс, теперь можно уменьшить сильнее', 'Мини-карта и строка Путешествия на телефоне компактнее']],
    ['v225', '9 ноября 2026', ['Рейтинг сил: один ник показывается один раз (лучший результат)', 'Нельзя взять ник, занятый другим игроком', 'Новая вкладка рейтинга «Путешествие»: кто дальше всех ушёл', 'Путешествие: подгрузка мира почти вдвое быстрее, ходьба плавнее']],
    ['v224', '8 ноября 2026', ['Новые враги: крысы, пауки, скелеты, орки, огры и големы, от простых до королей (Король крыс, Королева пауков, Лич, Вождь орков, Огр-людоед, Древний голем)', 'В Путешествии: группы этих врагов по краям, логова их королей, а далеко от начала Чертоги рыцарей и Гнёзда драконов', 'Руины на карте Путешествия', 'В Глубинах новые враги встречаются с 3-й глубины']],
    ['v223', '8 ноября 2026', ['🧭 Путешествие переделано: одна бесконечная карта без переходов, мир подгружается вокруг героя', 'Логова боссов прямо на карте: табличка с уровнем и цветом опасности, награда за победу', 'Чёрная карта как в Diablo 2: открывается по мере хода (кнопка «🗺 Карта» или клавиша M), круглая мини-карта справа', 'Новые края каждые 160 м, враги сильнее с удалением от начала']],
    ['v222', '8 ноября 2026', ['🧭 Новый режим «Путешествие» (выбор на стартовом экране): цепочка зон, чем дальше, тем сильнее враги', 'Входы в подземелья с табличкой уровня и цветом опасности; босс в глубине, после победы выход наружу ко входу', 'У Путешествия свой герой и своё сохранение']],
    ['v221', '8 ноября 2026', ['💀 Уникальные вещи Мучения: падают только в Мучении (босс алтаря, элиты)', 'Склеп темнеет и краснеет с каждым уровнем Мучения', 'Рекорд Мучения в Рейтинге сил', 'Звёзды и глубина в рейтинге засчитываются только там, где побеждён босс алтаря']],
    ['v220', '8 ноября 2026', ['💀 Мучение: уровни сложности без предела, открываются перерождениями (окно «Тренировка и перерождение»)', 'В Мучении карты становятся склепами, а карта открывается по мере хода', 'Враги сильнее, зато больше золота и опыта, ценнее лут и больше звёзд при перерождении', 'Подсказка-обучение, когда Мучение открывается впервые']],
    ['v219', '8 ноября 2026', ['Мелкие исправления']],
    ['v218', '8 ноября 2026', ['Убрана подсказка о выборе глубины']],
    ['v217', '8 ноября 2026', ['Исправлено: «Переродиться», «Новая игра» и «Стереть сохранение» иногда не срабатывали видимо, если страница не могла перезагрузиться сама; теперь игра подскажет нажать F5', 'Повторные нажатия «Переродиться» больше не начисляют звёзды несколько раз']],
    ['v216', '8 ноября 2026', ['Окно выбора глубины показывает особые глубины: Король гоблинов, Рыцари и Драконы, с кнопками перехода', 'Подсказки: как пройти глубину (достаточно босса алтаря) и как прыгать на любую глубину', 'Перед особой глубиной игра предупреждает, кто там ждёт']],
    ['v215', '2 ноября 2026', ['Меню стало компактнее: плитки быстрых кнопок, звук и камера, раскрывающиеся разделы', 'Кнопка «Выйти с арены» больше не закрывает меню', 'Окно «Условия» из рейтинга открывается поверх']],
    ['v214', '2 ноября 2026', ['Игра сама сообщает, если вышла новая версия и нужно обновить страницу (Ctrl+F5)']],
    ['v213', '2 ноября 2026', ['В настройках автоигры «Волны» и «Сложность» врат оформлены отдельной красной карточкой с понятными подписями']],
    ['v212', '2 ноября 2026', ['Обучение показывает, как настроить автопродажу и сохранение вещей в инвентаре', 'Кнопка «📖 Памятка игрока» в меню: коротко про инвентарь, навыки, питомцев, бой, автобой и окна']],
    ['v211', '2 ноября 2026', ['Заставка про Колдуна и твоего Двойника перед его появлением (можно пропустить)', 'Двойник появляется дальше от героя', 'Окна «Меню», «Что нового», «Рейтинг сил», «Врата», «Поддержка» и «Эволюция» теперь тоже можно двигать и менять размер (✥ и + −)']],
    ['v210', '2 ноября 2026', ['Ник теперь обязателен: это твоё имя в Рейтинге сил', 'Двойник: тень с твоим ником, вдвое выше героя, появляется в обучении перед Кровавыми вратами', 'Рейтинг игроков переименован в «Рейтинг сил»']],
    ['v209', '2 ноября 2026', ['Рейтинг игроков: топ-100 по глубине, уровню, урону, времени и рекорду врат (кнопка на стартовом экране и в меню)', 'Имя героя теперь ник для рейтинга; результаты отправляются автоматически', 'При первом запуске показываются условия игры']],
    ['v208', '2 ноября 2026', ['Номер версии в левом нижнем углу и список «Что нового» на стартовом экране и в меню']],
    ['v207', '2 ноября 2026', ['Окно обучения стало компактнее: виден только текущий шаг, есть кнопка «Свернуть», отдельная раскладка для телефона']],
    ['v185–v206', 'ноябрь 2026', ['Новое обучение из 9 глав: камера, добыча, герой и навыки, питомцы, бой, навыки в бою, свои окна, Кровавые врата, настройка автобоя', 'Кровавые врата: сложность от 1 до 100, выбор числа волн, красивое появление, новое меню', 'Приручение питомца теперь всегда удаётся с первого раза', 'Кнопка «Стереть всё сохранение» в меню', 'Игра может сама запускаться на весь экран', 'Алтарь и тихая поляна переставлены, учебный сундук лежит рядом с героем', 'Окна и счётчики на большом экране расставлены удобнее, верхние плашки больше не перекрывают друг друга']]
  ];
  window.GAME_VERSION = VERSION;
  var st = document.createElement('style');
  st.textContent = '#verTag{position:fixed;left:6px;bottom:4px;z-index:30;font:600 11px var(--font-body);color:#f4e6cf;opacity:.55;pointer-events:none;text-shadow:0 1px 2px #000}#newsBox{position:fixed;inset:0;z-index:211;display:grid;place-items:center;padding:12px;background:rgba(5,3,6,.7)}#newsBox[hidden]{display:none}#newsBox .cbox{width:min(94vw,460px);max-height:84vh;overflow:auto;background:#17110d;border:1px solid #8a6a3a;border-radius:14px;padding:16px 18px;color:#f4e6cf}#newsBox h2{margin:0 0 8px;font-size:20px}#newsBox h3{margin:12px 0 4px;font-size:14px;color:#ffd58a}#newsBox h3 span{font-weight:400;color:#9c8a70;font-size:12px;margin-left:6px}#newsBox ul{margin:0;padding-left:18px;font-size:13px;line-height:1.4}#newsBox li{margin:3px 0}';
  document.head.appendChild(st);
  var tag = document.createElement('div'); tag.id = 'verTag'; tag.textContent = VERSION; document.body.appendChild(tag);
  var box = document.createElement('div'); box.id = 'newsBox'; box.hidden = true;
  var h = '<div class="cbox"><h2>Что нового</h2><p>Анонсы обновлений и обсуждение игры — ' + groupLink('в группе «Разработка игр CG»') + '.</p>';
  LOG.forEach(function (e) { h += '<h3>' + e[0] + '<span>' + e[1] + '</span></h3><ul>' + e[2].map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>'; });
  h += '<div class="crow" style="margin-top:12px"><button class="btn sm go" type="button" id="newsClose">Закрыть</button></div></div>';
  box.innerHTML = h; document.body.appendChild(box); box.firstChild.id = 'newsCbox'; if (window.winAdd) window.winAdd('newsCbox', 'Что нового', function () { document.getElementById('newsClose').click(); });
  var was = false;
  function open() { was = S.paused; S.paused = true; box.hidden = false; try { var m = document.getElementById('menu'); } catch (e) {} }
  function close() { box.hidden = true; var w = document.getElementById('welcome'); if (!w || w.hidden) S.paused = was; }
  document.getElementById('newsClose').addEventListener('click', close);
  box.addEventListener('click', function (e) { if (e.target === box) close(); });
  var wl = document.getElementById('wSupBtn');
  if (wl) { var b = document.createElement('button'); b.type = 'button'; b.className = 'wlink'; b.id = 'wNews'; b.textContent = '✦ Что нового (' + VERSION + ')'; wl.parentNode.insertBefore(b, wl); b.addEventListener('click', open); }
  var ms = document.getElementById('mSupBtn');
  if (ms) { var r = document.createElement('div'); r.className = 'crow'; r.style.marginTop = '8px'; r.innerHTML = '<button class="btn sm" type="button" id="mNews">✦ Что нового (' + VERSION + ')</button>'; ms.parentNode.parentNode.insertBefore(r, ms.parentNode); document.getElementById('mNews').addEventListener('click', function () { var me = document.getElementById('menu'); if (me) me.hidden = true; try { S.paused = prePause; } catch (e) {} open(); }); }

  /* ===== Памятка ===== */
  var MEMO = [
    ['🎒 Инвентарь (кнопка «Герой»)', ['Нажми на вещь и надень её вручную. Стрелка ▲ у вещи значит «лучше надетой».', 'Вещи продаются вручную из рюкзака.', '«Продать белые» очищает рюкзак одним нажатием: закреплённые, заточенные вещи, книги и расширения рюкзака сохраняются. Другие массовые продажи требуют подтверждения.', 'Ценное убирай в сундук («Всё в сундук»).']],
    ['✨ Навыки', ['Книги падают из лагерей и сундуков. В окне «Герой» → «Навыки» можно изучить все подходящие книги из рюкзака одним нажатием; повторная книга усиливает навык.', 'Открой «Герой» → «Навыки», тапни пустую ячейку внизу, потом навык. В бою жми цифры 1–9.']],
    ['🐾 Питомцы', ['На некоторых глубинах есть отмеченная розовым поляна с одним питомцем. Подойди и нажми «Приручить питомца».', 'Кролик и Черепаха лечат (ставь в «Хил»), Слизень таскает добычу (ставь в «Грузчик»).']],
    ['⚔ Бой и глубины', ['Чтобы пройти глубину, не нужно зачищать всю карту: призови босса на алтаре, победи его и войди в портал. Лагеря дают лут и опыт.', 'Глубина засчитывается (для звёзд и рейтинга), когда побеждён босс алтаря.', 'Быстрые пути у лагерей открываются после победы над боссами глубин: +5 после 10, +10 после 25, +25 после 50, +50 после 100, +100 после 200. Вернуться можно кнопкой ↩ внизу.', 'Каждая 10-я глубина: 👑 Король гоблинов. 50, 150, 250…: ⚔ Рыцари (5 разных). 100, 200, 300…: 🐉 Драконы.', 'Кровавые врата: арена волнами. Сложность 1–100, чем выше, тем лучше награда.']],
    ['💀 Мучение', ['Открывается перерождениями: каждое перерождение +1 уровень, предела нет.', 'Включается в «Тренировка и перерождение». Карты становятся склепами, карта открывается по мере хода.', 'Враги сильнее, но золото, опыт и лут лучше. Победа над боссом алтаря в Мучении умножает звёзды при перерождении.', 'Только в Мучении падают уникальные вещи Мучения.']],
    ['🧭 Путешествие', ['Режим выбирается на стартовом экране, у него свой герой. Перед началом появится короткая памятка.', 'Одна бесконечная карта: чем дальше от начала, тем сильнее враги. Каждые 160 м новый край.', 'Логова боссов с табличкой уровня: 🟢 легко, 🟡 в самый раз, 🔴 опасно, 💀 почти смерть. Подойди, и выйдет хозяин логова.', 'Карта открывается по мере хода: «🗺 Карта» или клавиша M.']],
    ['🪟 Окна и рейтинг', ['У окон есть панелька ✥ (двигать), + − (размер), ▦ (блоки внутри).', 'Твой ник виден в 🏆 «Рейтинге сил». Ник важен, Двойник носит его.']]
  ];
  var mb = document.createElement('div'); mb.id = 'memoBox'; mb.hidden = true; mb.style.cssText = 'position:fixed;inset:0;z-index:211;display:grid;place-items:center;padding:12px;background:rgba(5,3,6,.7)';
  var mh = '<div class="cbox" id="memoCbox" style="width:min(94vw,480px);max-height:84vh;overflow:auto;background:#17110d;border:1px solid #8a6a3a;border-radius:14px;padding:16px 18px;color:#f4e6cf"><h2 style="margin:0 0 6px;font-size:20px">📖 Памятка игрока</h2>';
  MEMO.forEach(function (m) { mh += '<h3 style="margin:10px 0 3px;font-size:14px;color:#ffd58a">' + m[0] + '</h3><ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.4">' + m[1].map(function (x) { return '<li style="margin:3px 0">' + x + '</li>'; }).join('') + '</ul>'; });
  mh += '<div class="crow" style="margin-top:12px"><button class="btn sm go" type="button" id="memoClose">Понятно</button></div></div>';
  mb.innerHTML = mh; document.body.appendChild(mb);
  if (window.winAdd) window.winAdd('memoCbox', 'Памятка', function () { document.getElementById('memoClose').click(); });
  var mwas = false;
  function mopen() { mwas = S.paused; S.paused = true; mb.hidden = false; }
  function mclose() { mb.hidden = true; var w = document.getElementById('welcome'); if (!w || w.hidden) S.paused = mwas; }
  document.getElementById('memoClose').addEventListener('click', mclose); mb.addEventListener('click', function (e) { if (e.target === mb) mclose(); });
  window.openMemo = mopen;
  var mnb = document.getElementById('mNews');
  if (mnb) { var mr = document.createElement('div'); mr.className = 'crow'; mr.style.marginTop = '8px'; mr.innerHTML = '<button class="btn sm go" type="button" id="mMemo">📖 Памятка игрока</button>'; mnb.parentNode.parentNode.insertBefore(mr, mnb.parentNode); document.getElementById('mMemo').addEventListener('click', function () { var me = document.getElementById('menu'); if (me) me.hidden = true; try { S.paused = prePause; } catch (e) {} mopen(); }); }
})();

// ===== chat =====
// Чат и присутствие. Не меняйте формат запросов без проверки сервера.
/* Общий чат: автоматическое подключение; системное событие входа показывается отдельно от сообщений. */
(function(){
  var endpoint='https://script.google.com/macros/s/AKfycbwbowChv_XdB8qk8mhDD1q1sZGd8Zga2ol7Ah9hEjBiaVVAh44331FLe_qLSYlDdnjxzA/exec';
  var token='',joined=false,joining=false,tab='online',busy=false,reading=false,wasPaused=false,lastBeat=0,nextRead=0,nextJoinAttempt=0,blocked=[],hiddenMessages=[],pending=null,knownPlayers=null;
  function hex(n){var a=new Uint8Array(n);crypto.getRandomValues(a);return Array.from(a,function(x){return ('0'+x.toString(16)).slice(-2);}).join('');}
  try{token=localStorage.getItem('sunset-oc-token')||hex(32);localStorage.setItem('sunset-oc-token',token);joined=localStorage.getItem('sunset-oc-joined')==='1';blocked=JSON.parse(localStorage.getItem('sunset-oc-muted')||'[]');if(!Array.isArray(blocked))blocked=[];hiddenMessages=JSON.parse(localStorage.getItem('sunset-oc-hidden-messages')||'[]');if(!Array.isArray(hiddenMessages))hiddenMessages=[];}catch(e){try{token=hex(32);}catch(ignore){}}
  var platform=location.protocol==='file:'?'локально':(/[?&]vk_app_id=/.test(location.search)?'VK':'itch.io');
  var style=document.createElement('style');style.textContent='#ocBox{position:fixed;inset:0;z-index:250;background:#050306ba;display:grid;place-items:center;padding:8px;box-sizing:border-box}#ocBox[hidden]{display:none}#ocBox .ocCard{width:min(560px,100%);height:min(620px,90vh);height:min(620px,90dvh);min-height:0;box-sizing:border-box;display:flex;flex-direction:column;gap:8px;padding:12px;border:1px solid #aa804c;border-radius:14px;background:#1a130e;color:#f5e5cf;font:14px/1.4 var(--font-body, sans-serif);box-shadow:0 12px 50px #0008}#ocBox header,#ocTabs,#ocForm{display:flex;gap:8px;align-items:center}#ocBox header strong{flex:1;font-size:18px}#ocBox button{cursor:pointer;min-height:36px;font:inherit}#ocTabs .on{background:#ff9c59;color:#241609}#ocList{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;overflow-wrap:anywhere}#ocList .ocRow{padding:9px 2px;border-bottom:1px solid #76583750}#ocList small,#ocStatus,#ocNotice{font-size:12px;color:#c9b698}#ocList p{margin:4px 0;white-space:pre-wrap}#ocList .ocTools{display:flex;gap:6px;justify-content:flex-end}#ocList .ocTools button{font-size:11px;min-height:28px;padding:3px 7px}#ocText{min-width:0;flex:1;box-sizing:border-box;border:1px solid #8e6d44;background:#100c09;color:#fff;padding:9px;border-radius:8px;font:16px var(--font-body,sans-serif)}#ocConsent{padding:12px;background:#34251a;border-radius:9px}#ocConsent p{margin:0 0 10px}#ocBox [hidden]{display:none!important}@media(max-height:500px){#ocBox .ocCard{height:96dvh;gap:4px;padding:8px}#ocNotice{display:none}}';document.head.appendChild(style);
  style.textContent += `
    #ocBox .ocCard { width:min(660px,100%);height:min(690px,94vh);height:min(690px,94dvh);
      background:linear-gradient(155deg,#2c2018,#15100e 72%);box-shadow:0 12px 50px #000b; }
    #ocBox header { padding-bottom:6px;border-bottom:1px solid #87654060; }
    #ocList { background:#100c0a99;border:1px solid #8e6d4440;border-radius:10px;padding:8px; }
    #ocList .ocRow { padding:8px 10px;margin-bottom:6px;border:1px solid #8e6d4440;border-radius:8px;background:#34251d; }
    #ocList .ocMine { background:#3a2a19;border-color:#ad84576b; }
    #ocList strong { color:#ffdb9e; }
    #ocList .ocTools { justify-content:flex-start;flex-wrap:wrap;margin-top:3px; }
    #ocForm { display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:4px 8px; }
    #ocText { width:100%;min-height:64px;max-height:150px;resize:vertical;line-height:1.35; }
    #ocCountText { grid-column:1/-1;color:#c9b698;font-size:11px; }
    #ocText:focus-visible { outline:2px solid #d6a461;outline-offset:1px; }
    @media(max-width:540px) {
      #ocBox .ocCard { height:calc(100vh - 16px);height:calc(100dvh - 16px);padding:8px; }
      #ocText { max-height:105px; }
      #ocNotice { font-size:11px; }
    }`;
  var joinStyle=document.createElement('style');joinStyle.textContent='#joinToast{position:fixed;z-index:260;top:max(54px,calc(env(safe-area-inset-top,0px) + 52px));right:max(12px,env(safe-area-inset-right,0px));width:min(360px,calc(100vw - 24px));box-sizing:border-box;padding:12px 14px;border:1px solid #c39150;border-radius:12px;background:linear-gradient(145deg,rgba(42,27,19,.97),rgba(17,12,10,.97));color:#f5e5cf;font:14px/1.35 var(--font-body,sans-serif);box-shadow:0 10px 32px #0009,inset 0 1px #fff2}#joinToast[hidden]{display:none}#joinToast .jtTop{display:flex;align-items:center;gap:8px;padding-right:28px;font-weight:700;font-size:16px}#joinToast .jtDot{width:9px;height:9px;flex:none;border-radius:50%;background:#83d17c;box-shadow:0 0 10px #83d17c99}#joinToast .jtClose{position:absolute;right:7px;top:7px;min-width:30px;min-height:30px;padding:0;border:1px solid #9a7045;border-radius:7px;background:#281a13;color:#f5dfbd;cursor:pointer}#joinToast .jtCheck{display:flex;align-items:center;gap:7px;margin-top:8px;padding-top:7px;border-top:1px solid #8e693d66;color:#ead8bd;font-size:12px}#joinToast .jtFoot{display:flex;justify-content:space-between;gap:8px;margin-top:5px;color:#b9a58a;font-size:10px}@media(max-width:600px){#joinToast{top:max(10px,env(safe-area-inset-top,0px));right:max(10px,env(safe-area-inset-right,0px));width:min(340px,calc(100vw - 20px))}}';document.head.appendChild(joinStyle);
  var joinToast=document.createElement('section');joinToast.id='joinToast';joinToast.hidden=true;joinToast.setAttribute('role','status');joinToast.setAttribute('aria-live','polite');joinToast.innerHTML='<button class="jtClose" type="button" aria-label="Скрыть уведомление">✕</button><div class="jtTop"><span class="jtDot"></span><span id="jtTitle"></span></div><div class="jtCheck"><label><input id="jtDisable" type="checkbox"> Не показывать такие уведомления</label></div><div class="jtFoot"><span>Снова включить: Меню → Интерфейс</span><span>8 сек.</span></div>';document.body.appendChild(joinToast);var joinTimer=0;
  function hideJoin(){joinToast.hidden=true;if(joinTimer)clearTimeout(joinTimer);joinTimer=0;}
  function showJoin(nick){var disabled=false;try{disabled=localStorage.getItem('sunset-join-notify')==='0';}catch(e){}if(disabled||!nick)return;document.getElementById('jtTitle').textContent=nick+' вошёл в игру';document.getElementById('jtDisable').checked=false;joinToast.hidden=false;if(joinTimer)clearTimeout(joinTimer);joinTimer=setTimeout(hideJoin,8000);}
  joinToast.querySelector('.jtClose').onclick=hideJoin;document.getElementById('jtDisable').onchange=function(){if(!this.checked)return;try{localStorage.setItem('sunset-join-notify','0');var pref=document.getElementById('uiJoinNotify');if(pref)pref.checked=false;}catch(e){}hideJoin();};
  var box=document.createElement('div');box.id='ocBox';box.hidden=true;box.innerHTML='<section class="ocCard" role="dialog" aria-modal="true" aria-label="Чат игроков"><header><strong>Чат игроков</strong><button class="btn sm" id="ocClose" aria-label="Закрыть">✕</button></header><nav id="ocTabs"><button class="btn sm on" id="ocOnline">Игроки онлайн</button><button class="btn sm" id="ocChat">Чат</button><button class="btn sm" id="ocRestore" hidden>Вернуть скрытые</button></nav><div id="ocStatus" role="status">Подключение к общему чату…</div><div id="ocList"></div><form id="ocForm" hidden><input id="ocText" maxlength="280" autocomplete="off" placeholder="Сообщение, до 280 символов" aria-label="Сообщение"><button class="btn go" id="ocSend" type="submit">Отправить</button></form><div id="ocNotice">Вы подключены автоматически. Ник, площадка, версия, уровень и глубина видны участникам. Сообщения хранятся до 24 часов; скрытие действует только на этом устройстве.</div></section>';document.body.appendChild(box);
  function el(id){return document.getElementById(id);}
  var chatMax = 280, chatDraft = el('ocText');
  var editor = document.createElement('textarea');
  editor.id = chatDraft.id;
  editor.rows = 3;
  editor.placeholder = 'Напиши сообщение…';
  editor.setAttribute('aria-label','Сообщение');
  chatDraft.parentNode.replaceChild(editor,chatDraft);
  var chatCounter = document.createElement('small');
  chatCounter.id = 'ocCountText';
  el('ocForm').appendChild(chatCounter);
  editor.setAttribute('aria-describedby',chatCounter.id);
  function updateChatCounter() {
    chatCounter.textContent = editor.value.trim().length + ' / ' + chatMax + ' · Ctrl+Enter отправить';
  }
  editor.addEventListener('input',updateChatCounter);
  editor.addEventListener('keydown',function(e) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      el('ocSend').click();
    }
  });
  updateChatCounter();
  var btn=document.createElement('button');btn.className='btn nb';btn.id='nb-social';btn.textContent='Чат';btn.title='Общий чат игроков';btn.type='button';el('nbar').insertBefore(btn,el('nb-menu'));
  var blinkStyle=document.createElement('style');blinkStyle.textContent='@keyframes ocUnreadPulse{0%,100%{background:#ff9c59;color:#241609;box-shadow:0 0 0 0 #ffad63aa}50%{background:#ffe0a6;color:#241609;box-shadow:0 0 0 7px #ffad6300}}#nb-social.ocUnread{animation:ocUnreadPulse 1.4s ease-in-out infinite;border-color:#ffe0a6;font-weight:800}@media(prefers-reduced-motion:reduce){#nb-social.ocUnread{animation:none;background:#ffb56f;color:#241609;outline:3px solid #ffe0a6}}';document.head.appendChild(blinkStyle);
  var msgStyle=document.createElement('style');msgStyle.textContent='#ocToast{position:fixed;z-index:240;top:max(120px,calc(env(safe-area-inset-top,0px) + 115px));right:max(12px,env(safe-area-inset-right,0px));width:min(320px,calc(100vw - 24px));padding:10px 12px;border:1px solid #d5a35b;border-radius:10px;background:#241912f5;color:#ffe0b5;box-shadow:0 6px 22px #0009;text-align:left;cursor:pointer;font:14px/1.35 var(--font-body,sans-serif)}#ocToast[hidden]{display:none}#ocToast strong,#ocToast span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#ocToast span{color:#f5e5cf;margin-top:3px}@media(max-width:600px){#ocToast{top:max(74px,calc(env(safe-area-inset-top,0px) + 70px))}}';document.head.appendChild(msgStyle);
  var msgToast=document.createElement('button');msgToast.id='ocToast';msgToast.type='button';msgToast.hidden=true;msgToast.innerHTML='<strong></strong><span></span>';document.body.appendChild(msgToast);
  var seenMessages=null,unread=0,msgTimer=0;
  function markRead(){unread=0;btn.textContent='Чат';btn.classList.remove('ocUnread');btn.removeAttribute('aria-label');msgToast.hidden=true;if(msgTimer)clearTimeout(msgTimer);msgTimer=0;}
  function noticeMessages(messages){
    var ids=new Set(messages.map(function(m){return String(m.id||'');}).filter(Boolean));
    if(seenMessages===null){seenMessages=ids;return;}
    var fresh=messages.filter(function(m){return m.id&&!seenMessages.has(String(m.id))&&blocked.indexOf(m.player)<0&&!ownMessage(m);});
    seenMessages=ids;
    if(!fresh.length)return;
    if(!box.hidden&&tab==='chat'){markRead();return;}
    unread+=fresh.length;btn.textContent='Чат · '+unread;btn.classList.add('ocUnread');btn.setAttribute('aria-label','Чат: '+unread+' новых сообщений');
    var last=fresh[fresh.length-1];msgToast.querySelector('strong').textContent=last.nick+' · новое сообщение';msgToast.querySelector('span').textContent=last.text||'';msgToast.hidden=false;
    if(msgTimer)clearTimeout(msgTimer);msgTimer=setTimeout(function(){msgToast.hidden=true;msgTimer=0;},8000);
  }
  function status(s){el('ocStatus').textContent=s;}
  function payload(action,extra){return Object.assign({oc:1,action:action,token:token,request:hex(16),nick:S.hname||'',platform:platform,ver:window.GAME_VERSION||'v248',lvl:S.level,depth:LV&&LV.depth||1},extra||{});}
  async function get(query){var ac=new AbortController(),timer=setTimeout(function(){ac.abort();},15000);try{var r=await fetch(endpoint+'?oc=1&'+query,{signal:ac.signal,cache:'no-store',credentials:'omit'});var d=await r.json();if(d.protocol!==1)throw Error('not_ready');if(Number.isInteger(d.chatMax)&&d.chatMax>=280&&d.chatMax<=10000){chatMax=d.chatMax;updateChatCounter();}return d;}finally{clearTimeout(timer);}}
  var readyPromise=null;
  function ensureReady(){if(!readyPromise)readyPromise=get('ready=1').catch(function(e){readyPromise=null;throw e;});return readyPromise;}
  var errors={self_report:'На собственное сообщение пожаловаться нельзя.',filter:'Сообщение отклонено: ругань или ссылка.',rate:'Слишком часто. Подождите немного.',nickname:'Ник не прошёл фильтр чата.',banned:'Доступ к ОЧ ограничен модератором.',length:'Введите от 1 до 280 символов.',busy:'Сервис занят. Повторите позже.',missing:'Сообщение уже удалено.',server:'Ошибка сервиса. Попробуйте позже.'};
  async function post(data){
    await ensureReady(); // Never send a token to the legacy universal ranking writer.
    var ac=new AbortController(),timer=setTimeout(function(){ac.abort();},15000);
    try{await fetch(endpoint,{method:'POST',mode:'no-cors',credentials:'omit',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(data),signal:ac.signal});}finally{clearTimeout(timer);}
    for(var i=0;i<5;i++){if(i)await new Promise(function(resolve){setTimeout(resolve,1500);});var ack=(await get('receipt='+data.request)).receipt;if(ack){if(!ack.ok)throw Error(ack.error||'server');return ack;}}
    throw Error('unconfirmed');
  }
  function failure(e){status(e.message==='length'?'Сервер принимает до '+chatMax+' символов. Черновик сохранён.':e.message==='not_ready'?'ОЧ ещё не подключён: автору нужно обновить Apps Script.':e.message==='unconfirmed'?'Нет подтверждения доставки. Текст сохранён; повторная отправка не создаст копию.':errors[e.message]||'Нет связи с ОЧ. Игра и сохранения работают независимо.');}
  var snapshot={online:[],messages:[]}, ownId='';
  try{if(window.crypto&&crypto.subtle&&window.TextEncoder)crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)).then(function(buf){ownId=Array.from(new Uint8Array(buf),function(x){return ('0'+x.toString(16)).slice(-2);}).join('').slice(0,24);if(!box.hidden)render();}).catch(function(){});}catch(e){}
  function ownMessage(m){return !!((ownId&&m.player===ownId)||(S.hname&&m.nick===S.hname&&m.platform===platform));}
  function saveHiddenMessages(){try{localStorage.setItem('sunset-oc-hidden-messages',JSON.stringify(hiddenMessages.slice(-200)));}catch(e){}}
  function clearOwnMute(){var ids=[];if(ownId)ids.push(ownId);snapshot.messages.forEach(function(m){if(S.hname&&m.nick===S.hname&&m.platform===platform&&m.player)ids.push(m.player);});if(!ids.length)return;var before=blocked.length;blocked=blocked.filter(function(id){return ids.indexOf(id)<0;});if(blocked.length!==before)try{localStorage.setItem('sunset-oc-muted',JSON.stringify(blocked));}catch(e){}}
  function render(){
    clearOwnMute();
    var list=el('ocList'),bottom=list.scrollHeight-list.scrollTop-list.clientHeight<50,oldTop=list.scrollTop;list.textContent='';
    el('ocOnline').textContent='Недавно в игре · '+snapshot.online.length;el('ocForm').hidden=tab!=='chat'||!joined;el('ocRestore').hidden=tab!=='chat'||!hiddenMessages.length;
    el('ocOnline').classList.toggle('on',tab==='online');el('ocChat').classList.toggle('on',tab==='chat');
    var rows=tab==='online'?snapshot.online:snapshot.messages.filter(function(m){return Date.now()-(+m.at||0)<86400000&&blocked.indexOf(m.player)<0&&hiddenMessages.indexOf(String(m.id))<0;});
    if(tab==='online'){var note=document.createElement('small');note.textContent='Сервер видел этих игроков за последние 3 минуты. Список обновляется примерно каждые 10 секунд.';list.appendChild(note);}
    if(!rows.length){var empty=document.createElement('p');empty.textContent=tab==='online'?'Пока нет недавно активных игроков.':'Пока нет сообщений.';list.appendChild(empty);}
    rows.forEach(function(r){
      var row=document.createElement('div');row.className='ocRow';var title=document.createElement('strong');title.textContent=r.nick+' · #'+String(r.player||r.id).slice(-4)+(tab!=='online'?'':ownId && r.id===ownId?' · вы':arrivals.has(r.id)?' · недавно в игре':'');row.appendChild(title);
      var meta=document.createElement('small');meta.style.display='block';meta.textContent=tab==='online'?r.platform+' · '+r.ver+' · ур. '+r.lvl+' · глубина '+r.depth:r.platform+' · '+new Date(r.at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});row.appendChild(meta);
      if(tab==='chat'){
        var text=document.createElement('p');text.textContent=r.text;row.appendChild(text);
        if(ownMessage(r))row.classList.add('ocMine');
        var actions=document.createElement('div');actions.className='ocTools';
        var hide=document.createElement('button');hide.className='btn sm';hide.textContent='Скрыть у себя';hide.onclick=function(){hiddenMessages.push(String(r.id));if(hiddenMessages.length>200)hiddenMessages=hiddenMessages.slice(-200);saveHiddenMessages();render();};actions.appendChild(hide);
        if(!ownMessage(r)){
          var mute=document.createElement('button');mute.className='btn sm';mute.textContent='Скрыть игрока';mute.onclick=function(){if(blocked.indexOf(r.player)<0)blocked.push(r.player);try{localStorage.setItem('sunset-oc-muted',JSON.stringify(blocked));}catch(e){}render();};actions.appendChild(mute);
          if(joined){var report=document.createElement('button');report.className='btn sm';report.textContent='Пожаловаться';report.onclick=async function(){report.disabled=true;try{await post(payload('report',{message:r.id}));status('Жалоба отправлена автору.');}catch(e){failure(e);report.disabled=false;}};actions.appendChild(report);}row.appendChild(actions);
        }row.appendChild(actions);
      }list.appendChild(row);
    });
    list.scrollTop=tab==='chat'&&bottom?list.scrollHeight:oldTop;
  }
  // One shared snapshot for the counter, chat and join notifications.
  var presence = el('ocCount'), lastSnapshot = 0, failures = 0, focusFrom = btn;
  var READ_MS = 10000, STALE_MS = 45000, arrivals = new Map();
  function showPresence() {
    var fresh = lastSnapshot && Date.now() - lastSnapshot < STALE_MS;
    var value = fresh ? String(snapshot.online.length) : '–';
    var caption = fresh ? 'В игре за последние 3 минуты — ' + value :
      (failures ? 'Нет свежих данных об игроках' : 'Обновляем список игроков');
    presence.hidden = !S.hname;
    if (presence.textContent !== value) presence.textContent = value;
    presence.classList.toggle('waiting', !fresh);
    presence.title = caption + '. Показать список и чат';
    presence.setAttribute('aria-label', presence.title);
  }
  function acceptSnapshot(next) {
    if (!Array.isArray(next.online) || !Array.isArray(next.messages)) throw Error('snapshot');
    var ids = new Set();
    var players = next.online.filter(function(r){
      if (!r || !r.id || ids.has(r.id)) return false;
      ids.add(r.id);
      if (knownPlayers && r.id !== ownId && !knownPlayers.has(r.id)) {
        arrivals.set(r.id,Date.now());
        showJoin(r.nick);
      }
      return true;
    });
    knownPlayers = ids;
    arrivals.forEach(function(at,id){
      if (!ids.has(id) || Date.now()-at >= 180000 || id === ownId) arrivals.delete(id);
    });
    if (arrivals.size) players.sort(function(a,b){return (arrivals.get(b.id)||0) - (arrivals.get(a.id)||0);});
    noticeMessages(next.messages);
    snapshot = { online:players, messages:next.messages };
    lastSnapshot = Date.now();
    failures = 0;
    showPresence();
    if (!box.hidden) {
      render();
      status('Подключено · общий чат VK и itch.io');
    }
  }
  async function refresh(force) {
    if (reading || document.hidden || !joined || !S.hname) return;
    if (!force && Date.now() - lastSnapshot < 2500) return;
    var started = Date.now();
    reading = true;
    try {
      acceptSnapshot(await get('t=' + Date.now()));
    } catch (e) {
      failures++;
      showPresence();
      if (!box.hidden) failure(e);
    } finally {
      reading = false;
      nextRead = failures ? Date.now() + Math.min(60000, READ_MS * Math.pow(2, failures)) :
        Math.max(started + READ_MS, Date.now() + 1500);
    }
  }
  function pollPresence() {
    if (document.hidden || !S.hname) return;
    if (lastSnapshot && Date.now() - lastSnapshot >= STALE_MS && !presence.classList.contains('waiting')) showPresence();
    if (!joined) { autoJoin(); return; }
    beat();
    if (Date.now() >= nextRead) refresh();
  }
  function resumePresence() {
    if (document.hidden) return;
    nextRead = 0;
    pollPresence();
  }
  function openSocial(from) {
    if (box.hidden) {
      focusFrom = from;
      wasPaused = S.paused;
      S.paused = true;
      input.down = false;
      input.camDrag = false;
      input.camKey = 0;
      box.hidden = false;
    }
    if (from === presence) { tab = 'online'; hideJoin(); }
    else if (unread) { tab = 'chat'; markRead(); }
    render();
    if (tab === 'online') el('ocList').scrollTop = 0;
    if (joined) {
      if (lastSnapshot && !failures) status('Подключено · общий чат VK и itch.io');
      refresh();
    } else autoJoin();
    el('ocClose').focus();
  }
  presence.onclick = function(){ openSocial(presence); };
  btn.onclick = function(){ openSocial(btn); };
  el('ocClose').onclick = close;
  document.addEventListener('visibilitychange', resumePresence);
  window.addEventListener('online', resumePresence);
  async function beat(){if(!joined||!S.hname||document.hidden||Date.now()-lastBeat<60000)return;lastBeat=Date.now();try{await post(payload('beat'));}catch(e){if(!box.hidden)failure(e);}}
  async function autoJoin(){if(joined||joining||document.hidden||!S.hname||Date.now()<nextJoinAttempt)return;joining=true;showPresence();try{var first=await get('t='+Date.now());knownPlayers=new Set(first.online.map(function(r){return r.id;}).filter(Boolean));snapshot=first;noticeMessages(first.messages||[]);var hello=await post(payload('beat'));if(hello&&hello.id)ownId=hello.id;joined=true;lastBeat=Date.now();if(!box.hidden)render();refresh(true);}catch(e){failures++;showPresence();nextJoinAttempt=Date.now()+30000;if(!box.hidden)failure(e);}finally{joining=false;}}
  function close(){box.hidden=true;S.paused=wasPaused;focusFrom.focus();}

  msgToast.onclick=function(){tab='chat';btn.click();markRead();};
  box.addEventListener('keydown',function(e){e.stopPropagation();if(e.key==='Escape'){e.preventDefault();close();}if(e.key==='Tab'){var controls=Array.from(box.querySelectorAll('button,input,textarea')).filter(function(x){return !x.disabled&&x.getClientRects().length;});var first=controls[0],last=controls[controls.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}});
  box.addEventListener('keyup',function(e){e.stopPropagation();});box.addEventListener('pointerdown',function(e){e.stopPropagation();});box.addEventListener('click',function(e){if(e.target===box)close();});
  el('ocOnline').onclick=function(){tab='online';render();refresh();};el('ocChat').onclick=function(){tab='chat';markRead();render();refresh();};
  el('ocRestore').onclick=function(){hiddenMessages=[];saveHiddenMessages();render();};
  el('ocForm').onsubmit=async function(e){
    e.preventDefault();
    if(busy||!joined)return;
    var draft=editor.value,text=draft.trim();
    if(!text)return;
    busy=true;el('ocSend').disabled=true;
    try {
      await ensureReady();
      if(text.length>chatMax){failure(Error('length'));return;}
      status('Отправляем…');
      if(!pending||pending.text!==text)pending=payload('say',{text:text});
      await post(pending);pending=null;
      if(editor.value===draft)editor.value='';
      updateChatCounter();status('Отправлено');await refresh(true);
    }catch(err){
      if(errors[err.message])pending=null;
      failure(err);
    }finally{busy=false;el('ocSend').disabled=false;}
  };
  setInterval(pollPresence, 2000);
})();


// ===== ranking =====
// Соглашения, отправка результатов и рейтинг.
/* ===== условия игры, отправка результатов, рейтинг ===== */
(function () {
  var URL = 'https://script.google.com/macros/s/AKfycbwgbgSCx4WJK4-bt55_i1WUjn4l9EdJlihRPckaVDqKfqRyAZEnPONecAnh0Z_pke8i5g/exec';
  var TERMS_V = 1, KEY = 'sunset-rank-v1';
  var R = { id: '', terms: 0, maxDmg: 0, maxDepth: 0, maxLvl: 0, sent: '' };
  try { var sv = JSON.parse(localStorage.getItem(KEY) || 'null'); if (sv && typeof sv === 'object') for (var k in R) if (sv[k] !== undefined) R[k] = sv[k]; } catch (e) {}
  if (!R.id) R.id = 'p' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  function save() { try { localStorage.setItem(KEY, JSON.stringify(R)); } catch (e) {} }
  function ownH(t) { var h = 5381; for (var i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return 'o' + (h >>> 0).toString(36); }
  var OWN = ownH(R.id);
  save();
  function $$(i) { return document.getElementById(i); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  /* фильтр ников */
  var BAD = /хуй|хуе|хуи|хуя|пизд|бляд|блят|ебан|ебат|ебал|ебуч|еблан|уеб|сука|сучар|пидор|пидар|гандон|мудак|мудил|залуп|шлюх|говн|дерьм|нацист|гитлер|fuck|shit|bitch|nigg/;
  window.nickBad = function (n) { var t = String(n || '').toLowerCase().replace(/ё/g, 'е').replace(/[\s._\-*0]+/g, function (m) { return m.indexOf('0') >= 0 ? 'о' : ''; }); return BAD.test(t); };

  /* статистика: макс. урон игрока, макс. глубина и уровень */
  var _hg = hitGoblin;
  hitGoblin = function (g, dmg, crit, byPlayer) { if (byPlayer && dmg > R.maxDmg) { R.maxDmg = Math.round(dmg); R.dirty = 1; } return _hg(g, dmg, crit, byPlayer); };
  function stats() {
    try { if (S.level > R.maxLvl) R.maxLvl = S.level; } catch (e) {}
    return { id: R.id + (GAME_MODE === 'travel' ? '-t' : ''), own: OWN, mode: GAME_MODE === 'travel' ? 'путешествие' : 'глубины', zone: GAME_MODE === 'travel' && window.travelBest ? window.travelBest() : 0, nick: S.hname || '', cls: (typeof className === 'function' ? className() : ''), lvl: R.maxLvl, depth: R.maxDepth, dmg: R.maxDmg, mins: Math.round((S.tele.play || 0) / 60), gate: typeof ARENA_BEST === 'number' ? ARENA_BEST : 0, tor: (M && M.torBest) || 0, ver: window.GAME_VERSION || '', 'Устройство': /iPhone|iPad|iPod/i.test(navigator.userAgent)?'iPhone':/Android/i.test(navigator.userAgent)?'Android':'ПК' };
  }
  var lastSig = '';
  function send(force) {
    if (R.terms !== TERMS_V) return;
    var d = stats(); if (!d.nick || window.nickBad(d.nick)) return;
    var sig = [d.nick, d.cls, d.lvl, d.depth, d.dmg, d.gate, d.tor, Math.floor(d.mins / 5)].join('|'); if (!force && sig === lastSig) return; lastSig = sig; save();
    try { fetch(URL, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(d), keepalive: true }).catch(function () {}); } catch (e) {}
  }
  setTimeout(function () { send(); }, 45000);
  setInterval(function () { if (!document.hidden && !S.paused) send(); }, 150000);
  document.addEventListener('visibilitychange', function () { if (document.hidden) send(); });
  window.rankSend = send;
  window.honestDepth = function (d) { if (d > R.maxDepth) { R.maxDepth = d; save(); } };

  /* окна */
  var st = document.createElement('style');
  st.textContent = '#termsBox{z-index:214!important}#termsBox,#rankBox{position:fixed;inset:0;z-index:212;display:grid;place-items:center;padding:12px;background:rgba(5,3,6,.78)}#termsBox[hidden],#rankBox[hidden]{display:none}#termsBox .cbox,#rankBox .cbox{width:min(94vw,520px);max-height:88vh;overflow:auto;background:#17110d;border:1px solid #8a6a3a;border-radius:14px;padding:16px 18px;color:#f4e6cf}#termsBox h2,#rankBox h2{margin:0 0 8px;font-size:20px}#termsBox ul{margin:0;padding-left:18px;font-size:13.5px;line-height:1.45}#termsBox li{margin:4px 0}#termsBox label{display:block;margin:12px 0 4px;font-size:14px}' +
    '#rankTabs{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 8px}#rankTabs button{font:600 12px var(--font-body);padding:5px 9px;border-radius:8px;border:1px solid #6f5434;background:transparent;color:#cdb48c;cursor:pointer}#rankTabs button.on{background:var(--accent);color:#2a1408;border-color:var(--accent)}' +
    '#rankList{font-size:13px}#rankList .rr{display:grid;grid-template-columns:34px 1fr auto;gap:8px;padding:3px 6px;border-radius:6px;align-items:baseline}#rankList .rr:nth-child(odd){background:rgba(255,255,255,.04)}#rankList .rr.me{background:rgba(255,176,112,.22);outline:1px solid #ffb070}#rankList .rn{color:#9c8a70;text-align:right}#rankList .rc{color:#9c8a70;font-size:11px;margin-left:6px}#rankList .rv{font-weight:700;color:#ffd58a}#rankMsg{padding:14px 4px;color:#cdb48c;font-size:13px}';
  document.head.appendChild(st);

  var tb = document.createElement('div'); tb.id = 'termsBox'; tb.hidden = true;
  tb.innerHTML = '<div class="cbox"><h2>Условия игры</h2><ul>' +
    '<li>Игра бесплатная, в разработке, её делает один человек.</li>' +
    '<li>Баланс, контент, правила и сохранения могут меняться или сбрасываться в любой момент, без предупреждения. Правки будут частыми.</li>' +
    '<li>Разработчик старается быть честным и справедливым. Модерация рейтинга и ников остаётся за ним.</li>' +
    '<li>Ник (имя героя), класс, уровень, глубина, урон и время игры публичны: они попадают в общий рейтинг. Личных данных игра не собирает. Ник может стать именем босса в игре.</li>' +
    '<li>Оскорбительные ники и читерские результаты убираются из рейтинга.</li>' +
    '<li>Игра «как есть», без гарантий.</li>' +
    '<li><b>Не согласен — не играй.</b></li></ul>' +
    '<label><input type="checkbox" id="termsOk"> Я прочитал и согласен с условиями</label>' +
    '<div class="crow" style="margin-top:8px"><button class="btn go big" type="button" id="termsGo" disabled>Играть</button><button class="btn sm" type="button" id="termsClose">Закрыть</button></div></div>';
  document.body.appendChild(tb);
  var pending = null;
  $$('termsOk').addEventListener('change', function () { $$('termsGo').disabled = !this.checked; });
  $$('termsClose').addEventListener('click', function () { tb.hidden = true; pending = null; });
  $$('termsGo').addEventListener('click', function () { R.terms = TERMS_V; save(); tb.hidden = true; var p = pending; pending = null; if (p) { p._ok = 1; p.click(); } });
  ['wStart', 'wRStart'].forEach(function (id) {
    var b = $$(id); if (!b) return;
    b.addEventListener('click', function (e) { if (R.terms === TERMS_V || b._ok) { b._ok = 0; return; } e.stopImmediatePropagation(); e.preventDefault(); pending = b; $$('termsOk').checked = false; $$('termsGo').disabled = true; tb.hidden = false; }, true);
  });

  /* Занятость ника больше не блокирует игру. */
  window.nickTaken = function () { return false; };
  /* ник обязателен */
  function nickOk(v) { v = String(v || '').replace(/[<>&"]/g, '').trim(); return v.length >= 2 && v.length <= 16 && !window.nickBad(v); }
  var cn = $$('cName');
  if (cn) {
    cn.placeholder = 'Ник героя (обязательно)';
    var note = document.createElement('div'); note.id = 'nickNote'; note.style.cssText = 'font-size:12.5px;line-height:1.35;margin:6px 0 0;color:#ffd58a';
    note.innerHTML = '🏆 Ник важен: это твоё имя в <b>Рейтинге сил</b>. Его увидят все игроки, а лучшие герои попадают в топ-100. С твоим ником на острове сражается Двойник.';
    cn.parentNode.insertBefore(note, cn.nextSibling);
    function check(e) { var bad = !nickOk(cn.value); if (!bad) return; e.stopImmediatePropagation(); e.preventDefault(); note.style.color = '#ff8a7a'; note.innerHTML = 'Нужен ник: 2–16 символов, без оскорблений. Это твоё имя в Рейтинге сил.'; try { cn.focus(); } catch (x) {} }
    cn.addEventListener('input', function () { note.style.color = '#ffd58a'; });
    ['cNext', 'cGo'].forEach(function (id) { var b = $$(id); if (b) b.addEventListener('click', function (e) { if (id === 'cNext' && cn.offsetParent === null) return; check(e); }, true); });
  }
  var go = $$('cGo');
  if (go) go.addEventListener('click', function () { setTimeout(function () { send(true); }, 2000); });

  /* ник для старых сохранений */
  var nb = document.createElement('div'); nb.id = 'nickBox'; nb.hidden = true; nb.style.cssText = 'position:fixed;inset:0;z-index:213;display:grid;place-items:center;padding:12px;background:rgba(5,3,6,.8)';
  nb.innerHTML = '<div class="cbox" style="width:min(94vw,420px);background:#17110d;border:1px solid #8a6a3a;border-radius:14px;padding:16px 18px;color:#f4e6cf"><h2 style="margin:0 0 8px;font-size:20px">Как тебя зовут, герой?</h2><p style="font-size:13.5px;line-height:1.4;margin:0 0 8px">🏆 Ник важен: это твоё имя в <b>Рейтинге сил</b>. Его увидят все игроки, а лучшие герои попадают в топ-100.</p><input type="text" id="nickIn" maxlength="16" placeholder="Ник (2–16 символов)" autocomplete="off" style="width:100%;box-sizing:border-box"><div id="nickErr" style="color:#ff8a7a;font-size:12.5px;min-height:16px;margin-top:4px"></div><div class="crow" style="margin-top:6px"><button class="btn go big" type="button" id="nickOk">Сохранить ник</button></div></div>';
  document.body.appendChild(nb);
  var nbPaused = false;
  $$('nickOk').addEventListener('click', function () { var v = String($$('nickIn').value || '').replace(/[<>&"]/g, '').trim(); if (!nickOk(v)) { $$('nickErr').textContent = 'Нужен ник: 2–16 символов, без оскорблений.'; return; } S.hname = v.slice(0, 16); try { saveDirty = true; } catch (e) {} nb.hidden = true; S.paused = nbPaused; try { toast('Ник сохранён: <b>' + S.hname + '</b>. Ты в Рейтинге сил!', '#ffd36a'); } catch (e) {} send(true); });
  setInterval(function () { var w = $$('welcome'), c = $$('create'); if (R.terms === TERMS_V && !S.hname && nb.hidden && w && w.hidden && c && c.hidden && !window.__noNickAsk) { nbPaused = S.paused; S.paused = true; nb.hidden = false; try { $$('nickIn').focus(); } catch (e) {} } }, 3000);

  /* рейтинг */
  var rb = document.createElement('div'); rb.id = 'rankBox'; rb.hidden = true;
  var rankStyle = document.createElement('style');
  rankStyle.textContent = `
    #rankBox #rankCbox { box-sizing:border-box;width:min(720px,96vw);padding:16px;
      max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px);
      display:flex;flex-direction:column;overflow:hidden;
      background:linear-gradient(145deg,#322218,#17110e 65%);border:1px solid #a87c44; }
    #rankCbox h2 { margin:0 0 10px;font:700 26px Georgia,serif;color:#f5d493; }
    #rankTabs { display:flex;flex-wrap:wrap;gap:5px;margin-bottom:8px; }
    #rankTabs button { min-height:32px;border-radius:6px; }
    #rankTabs button.on { background:#eeb874;color:#26180d;border-color:#ffe0a2; }
    #rankCbox .rank-caption { margin:6px 0;color:#d9bd94;font-size:12px; }
    #rankCbox #rankList { min-height:0;overflow:auto;overscroll-behavior:contain;padding-right:4px;
      scrollbar-color:#a87c44 #251a13; }
    #rankCbox .rank-podium { display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin:6px 0 10px; }
    #rankCbox .rank-leader { min-width:0;padding:10px 8px;display:grid;gap:4px;text-align:center;
      border:1px solid #a66b49;border-radius:9px;background:linear-gradient(#493025,#281c17);overflow-wrap:anywhere; }
    #rankCbox .rank-leader.podium-1 { border-color:#d4a554;background:linear-gradient(#59401f,#302119); }
    #rankCbox .rank-leader.podium-2 { border-color:#9c9b9e;background:linear-gradient(#3f3a38,#25201d); }
    #rankCbox .rank-medal { font-size:19px; }
    #rankCbox .rank-leader strong { color:#fff1d2; }
    #rankCbox .rank-leader small { color:#d5b996; }
    #rankCbox .rank-leader b { color:#ffdc95;font-variant-numeric:tabular-nums; }
    #rankCbox .rank-foot { flex:none;margin-top:8px;padding-top:8px;border-top:1px solid #89653e70; }
    #rankList .rr { margin:4px 0;padding:7px;display:grid;grid-template-columns:2.4em minmax(0,1fr) minmax(4em,auto);
      gap:6px;align-items:center;background:#291c16;border:1px solid #7754366b;border-radius:7px;overflow-wrap:anywhere; }
    #rankList .rr.podium-1 { border-color:#d4a554;background:#4b331c; }
    #rankList .rr.podium-2 { border-color:#9c9b9e; }
    #rankList .rr.podium-3 { border-color:#a66b49; }
    #rankList .rr.me { box-shadow:inset 3px 0 #e7b365; }
    #rankList .rv { text-align:right;color:#ffd69b;font-variant-numeric:tabular-nums; }
    @media(max-width:500px) {
      #rankBox #rankCbox { padding:9px; }
      #rankCbox h2 { font-size:21px; }
      #rankTabs button { font-size:12px; }
      #rankCbox .rank-podium { gap:4px; }
      #rankCbox .rank-leader { padding:6px 3px;font-size:12px; }
    }
  `;
  document.head.appendChild(rankStyle);
  rb.innerHTML = '<div class="cbox" role="dialog" aria-modal="true" aria-labelledby="rankTitle"><h2 id="rankTitle">🏆 Рейтинг сил</h2><div id="rankTabs" aria-label="Показатели рейтинга"></div><div id="rankList"></div><div class="crow rank-foot"><button class="btn sm go" type="button" id="rankClose">Закрыть</button><button class="btn sm" type="button" id="rankTerms">Условия</button></div></div>';
  document.body.appendChild(rb); rb.firstChild.id = 'rankCbox'; if (window.winAdd) window.winAdd('rankCbox', 'Рейтинг', function () { $$('rankClose').click(); });
  var TABS = [['d', 'Глубина', function (v) { return String(v); }], ['l', 'Уровень', function (v) { return String(v); }], ['m', 'Урон', function (v) { return Number(v).toLocaleString('ru'); }], ['t', 'Время', function (v) { v = +v; return v >= 60 ? Math.floor(v / 60) + ' ч ' + (v % 60) + ' мин' : v + ' мин'; }], ['g', 'Врата', function (v) { return 'сложн. ' + v; }], ['zone', 'Путешествие', function (v) { return Math.round(+v) + ' м'; }], ['u', 'Мучение', function (v) { return '💀 ' + (window.__torm ? window.__torm.roman(+v) : v); }]];
  var tab = 'd', data = null, loadT = 0, was = false;
  TABS.push(['eff', 'Урон за час', function (v) { return Math.round(v).toLocaleString('ru'); }]);
  function rankValue(row, key) {
    if (key === 'eff') return +row.t > 0 ? (+row.m || 0) * 60 / +row.t : 0;
    return +row[key] || 0;
  }
  var tabsEl = $$('rankTabs');
  TABS.forEach(function (t) { var b = document.createElement('button'); b.type = 'button'; b.textContent = t[1]; b.setAttribute('data-k', t[0]); b.addEventListener('click', function () { tab = t[0]; draw(); }); tabsEl.appendChild(b); });
  function draw() {
    [].forEach.call(tabsEl.children, function (b) {
      var selected = b.getAttribute('data-k') === tab;
      b.classList.toggle('on', selected);
      b.setAttribute('aria-pressed',String(selected));
    });
    var el = $$('rankList');
    if (data === 'err') { el.innerHTML = '<div id="rankMsg">Рейтинг сейчас недоступен (нет сети или связь с таблицей закрыта). Попробуй позже.</div>'; return; }
    if (!data) { el.innerHTML = '<div id="rankMsg">Загрузка…</div>'; return; }
    var f = TABS.filter(function (t) { return t[0] === tab; })[0], me = (S.hname || '').toLowerCase();
    var best = Object.create(null);
    data.forEach(function (r) {
      if (!r.n || rankValue(r,tab) <= 0) return;
      var k = String(r.n).toLowerCase().trim();
      if (!best[k] || rankValue(r,tab) > rankValue(best[k],tab)) best[k] = r;
    });
    var rows = Object.keys(best).map(function (k) { return best[k]; }).sort(function (a,b) {
      return rankValue(b,tab) - rankValue(a,tab);
    }).slice(0,100);
    if (!rows.length) { el.innerHTML = '<div id="rankMsg">Пока здесь пусто. Игроков пока нет. Играй: ты можешь стать первым!</div>'; return; }
    var leaders = rows.slice(0,3).map(function(r,i) {
      return '<div class="rank-leader podium-' + (i+1) + '"><span class="rank-medal" aria-label="Место ' +
        (i+1) + '">' + ['🥇','🥈','🥉'][i] + '</span><strong>' + esc(r.n) + '</strong><small>' +
        esc(r.c || '') + ' · ур. ' + (+r.l || 0) + '</small><b>' + f[2](rankValue(r,tab)) + '</b></div>';
    }).join('');
    el.innerHTML = '<div class="rank-caption">Топ 100 · ' + f[1] +
      (tab === 'eff' ? ' · максимальный удар ÷ часы игры' : '') + '</div>' +
      '<div class="rank-podium">' + leaders + '</div>' +
      rows.slice(3).map(function (r, i) {
        var cls = 'rr' + (me && String(r.n).toLowerCase() === me ? ' me' : '');
        return '<div class="' + cls + '"><span class="rn">' + (i + 4) + '</span><span>' +
          esc(r.n) + '<span class="rc">' + esc(r.c || '') + ' · ур. ' + (+r.l || 0) +
          '</span></span><span class="rv">' + f[2](rankValue(r,tab)) + '</span></div>';
      }).join('');
    el.scrollTop = 0;
  }
  function load() {
    if (data && data !== 'err' && Date.now() - loadT < 60000) { draw(); return; }
    data = null; draw();
    try { fetch(URL).then(function (r) { return r.json(); }).then(function (j) { data = (j && j.top) || []; loadT = Date.now(); draw(); }).catch(function () { data = 'err'; draw(); }); } catch (e) { data = 'err'; draw(); }
  }
  function open() { was = S.paused; S.paused = true; rb.hidden = false; send(); load(); }
  function close() { rb.hidden = true; var w = $$('welcome'); if (!w || w.hidden) S.paused = was; }
  var rankBtn = document.getElementById('b-rank'); if (rankBtn) rankBtn.addEventListener('click', open);
  $$('rankClose').addEventListener('click', close); rb.addEventListener('click', function (e) { if (e.target === rb) close(); });
  $$('rankTerms').addEventListener('click', function () { pending = null; $$('termsOk').checked = true; $$('termsGo').disabled = true; $$('termsGo').hidden = true; tb.hidden = false; $$('termsClose').onclick = function () { tb.hidden = true; $$('termsGo').hidden = false; }; });
  var wl = $$('wNews') || $$('wSupBtn');
  if (wl) { var b1 = document.createElement('button'); b1.type = 'button'; b1.className = 'wlink'; b1.id = 'wRank'; b1.textContent = '🏆 Рейтинг сил'; wl.parentNode.insertBefore(b1, wl); b1.addEventListener('click', open); }
  var mn = $$('mNews');
  if (mn) { var r1 = document.createElement('div'); r1.className = 'crow'; r1.style.marginTop = '8px'; r1.innerHTML = '<button class="btn sm go" type="button" id="mRank">🏆 Рейтинг сил</button>'; mn.parentNode.parentNode.insertBefore(r1, mn.parentNode); $$('mRank').addEventListener('click', function () { var me = $$('menu'); if (me) me.hidden = true; try { S.paused = prePause; } catch (e) {} open(); }); }
  window.__rankData = function (d) { data = d; draw(); rb.hidden = false; };

  /* проверка: не устарела ли версия игры */
  function checkGameVersion() {
    try {
      fetch(URL).then(function (r) { return r.json(); }).then(function (j) {
        var curText=String(window.GAME_VERSION||'0.0.0'),cur=+(curText.replace(/\D/g,''))||0,last=+(j&&j.ver)||0; var latestText=String(last).length===4?String(last)[0]+'.'+String(last)[1]+'.'+String(last).slice(2):String(last);
        if (last > cur && !document.getElementById('verNew')) {
          var bn = document.createElement('div'); bn.id = 'verNew';
          bn.style.cssText = 'position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:260;max-width:min(94vw,460px);padding:9px 12px;background:rgba(24,16,12,.97);border:1px solid #ffb070;border-radius:12px;color:#f4e6cf;font:600 13px var(--font-body);line-height:1.35;box-shadow:0 6px 26px #000a;display:flex;gap:10px;align-items:center';
          bn.innerHTML = '<span>🆕 Последняя версия <b>' + latestText + '</b>. У тебя <b>' + curText + '</b>. Нажми <b>Ctrl+F5</b> (на телефоне обнови страницу).</span><button type="button" style="font:600 12px var(--font-body);padding:4px 9px;border-radius:8px;border:1px solid #6f5434;background:transparent;color:#cdb48c;cursor:pointer">Ок</button>';
          bn.querySelector('button').addEventListener('click', function () { bn.remove(); });
          document.body.appendChild(bn);
        }
      }).catch(function () {});
    } catch (e) {}
  }
  setTimeout(checkGameVersion, 8000);
  setInterval(checkGameVersion, 30 * 60 * 1000);
})();

// ===== extras =====
// Двойник, меню, отчёты, глубины и мучение.
/* ===== Двойник: тень игрока с его ником ===== */
(function () {
  var DOP = null, CIN = false;
  function tint(mesh) {
    mesh.traverse(function (o) {
      if (!o.isMesh || !o.material || o.material.transparent) return;
      var m = o.material.clone();
      if (m.isMeshBasicMaterial) m.color.setHex(0xd8a0ff);
      else { m.color.setHex(0x2a1840); if (m.emissive) { m.emissive.setHex(0x5a2a9a); m.emissiveIntensity = 0.55; } }
      o.material = m;
    });
  }
  window.spawnDoppel = function (nick) {
    if (DOP && !DOP.dead && goblins.indexOf(DOP) >= 0) return DOP;
    var a = Math.random() * 6.283, x, z, n = 0;
    do { a += 0.7; x = player.x + Math.cos(a) * 20; z = player.z + Math.sin(a) * 20; } while (!canStand(x, z) && n++ < 24);
    if (!canStand(x, z)) { x = player.x + 8; z = player.z; }
    var lv = Math.max(2, S.level | 0), g = spawnGoblin(x, z, true, -1, lv, { ease: 1 });
    g.doppel = true; g.name = 'Тень: ' + nick; g.baseScale = 2.4;
    g.maxHp = Math.round(gobHp(lv) * 2.2); g.hp = g.maxHp; g.dmg = gobDmg(lv) * 1.15; g.aggro = 40; g.state = 'chase'; g.speed *= 0.9;
    tint(g.mesh); DOP = g;
    try { addRing(x, g.y, z, 0x9a4aff, 8, 1.2); sfx('nova'); toast('🌑 Колдун украл твоё имя и вылепил из тени двойника: <b>' + g.name + '</b>', '#c9a0ff'); } catch (e) {}
    return g;
  };
  window.doppelDone = function () { return !CIN && (!DOP || DOP.dead || goblins.indexOf(DOP) < 0); };
  /* кинематографичная заставка */
  var cs = document.createElement('style');
  cs.textContent = '#dcin{position:fixed;inset:0;z-index:320;background:radial-gradient(ellipse at center,rgba(40,10,70,.9),rgba(0,0,0,.98) 75%);color:#f4e6cf;font-family:var(--font-body);overflow:hidden;animation:dcf 1s ease-out}#dcin[hidden]{display:none}@keyframes dcf{from{opacity:0}to{opacity:1}}' +
    '#dcin .bar{position:absolute;left:0;right:0;height:11vh;background:#000}#dcin .bt{top:0}#dcin .bb{bottom:0}' +
    '#dcin .ln{position:absolute;left:0;right:0;bottom:15vh;text-align:center;font-size:clamp(17px,2.6vw,28px);line-height:1.35;padding:0 6vw;text-shadow:0 2px 10px #000;animation:dcl .8s ease-out}@keyframes dcl{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}' +
    '#dcin .fig{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%);font-size:clamp(90px,20vw,190px);filter:drop-shadow(0 0 28px #9a4aff) drop-shadow(0 0 60px #6a1aff);animation:dcg 2.4s ease-in-out infinite}@keyframes dcg{0%,100%{opacity:.75;transform:translate(-50%,-50%) scale(1)}50%{opacity:1;transform:translate(-50%,-52%) scale(1.06)}}' +
    '#dcin .nm{position:absolute;left:0;right:0;top:40%;text-align:center;font-size:clamp(30px,6vw,64px);font-weight:700;color:#ffd58a;letter-spacing:.06em;text-shadow:0 0 18px #ffb04a}#dcin .nm span{display:inline-block;animation:dcn 2.4s ease-in forwards}@keyframes dcn{0%{opacity:1;transform:none}35%{opacity:1}100%{opacity:0;transform:translate(var(--dx),-38vh) rotate(var(--dr)) scale(.3);filter:blur(4px)}}' +
    '#dcin .sh{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font-size:clamp(120px,26vw,260px);color:#000;filter:drop-shadow(0 0 22px #b06aff) drop-shadow(0 0 70px #7a2aff);animation:dcs 3s ease-out forwards}@keyframes dcs{from{opacity:0;transform:translate(-50%,-30%) scale(.5)}to{opacity:1;transform:translate(-50%,-50%) scale(1)}}' +
    '#dcin .red{color:#ff8a7a;font-weight:700}#dcskip{position:absolute;right:3vw;bottom:2vh;z-index:3;font:600 13px var(--font-body);padding:6px 14px;border-radius:8px;border:1px solid #6f5434;background:rgba(0,0,0,.5);color:#cdb48c;cursor:pointer}';
  document.head.appendChild(cs);
  window.doppelCinema = function (nick) {
    if (CIN) return; CIN = true;
    var was = S.paused; S.paused = true;
    var el = document.createElement('div'); el.id = 'dcin';
    el.innerHTML = '<div class="bar bt"></div><div class="bar bb"></div><div id="dcStage"></div><button type="button" id="dcskip">Пропустить ▶</button>';
    document.body.appendChild(el);
    var st = el.querySelector('#dcStage'), tm = [], done = false;
    function line(t, extra) { st.querySelectorAll('.ln').forEach(function (x) { x.remove(); }); var d = document.createElement('div'); d.className = 'ln'; d.innerHTML = t; st.appendChild(d); }
    function fig(ch, cls) { st.querySelectorAll('.fig,.sh,.nm').forEach(function (x) { x.remove(); }); if (!ch) return; var d = document.createElement('div'); d.className = cls || 'fig'; d.textContent = ch; st.appendChild(d); }
    function at(ms, f) { tm.push(setTimeout(f, ms)); }
    function end() { if (done) return; done = true; tm.forEach(clearTimeout); el.remove(); CIN = false; S.paused = was; try { spawnDoppel(nick); } catch (e) {} }
    var safe = String(nick).replace(/[<>&"]/g, '');
    fig('🧙'); line('На острове Заката живёт <b>Колдун</b>.');
    at(3000, function () { line('Он крадёт <b>имена</b> путников. Имя — это сила.'); });
    at(6000, function () { fig(''); var d = document.createElement('div'); d.className = 'nm'; d.innerHTML = safe.split('').map(function (c) { var dx = Math.round((Math.random() - 0.5) * 60) + 'vw', dr = Math.round((Math.random() - 0.5) * 540) + 'deg'; return '<span style="--dx:' + dx + ';--dr:' + dr + ';animation-delay:' + (0.6 + Math.random() * 0.8).toFixed(2) + 's">' + (c === ' ' ? '&nbsp;' : c) + '</span>'; }).join(''); st.appendChild(d); line('Твоё имя — <b>' + safe + '</b> — уже у него…'); });
    at(9500, function () { fig('🕴', 'sh'); line('…и из него он вылепил твою <b>тень</b>.'); });
    at(13000, function () { line('<span class="red">Тень идёт за тобой. Победи её и верни имя!</span>'); });
    at(16500, end);
    el.querySelector('#dcskip').addEventListener('click', end);
  };
  var _kg = killGoblin;
  killGoblin = function (g) {
    _kg(g);
    if (g.doppel) {
      try { spawnDrop(g.x, g.z, skMakeBook(LV.depth, 3)); dropItem(g, 6, 0.2); spawnGoldDrop(g.x, g.z, 80); addRing(g.x, g.y, g.z, 0xffe49a, 8, 1); toast('✨ <b>Имя возвращено!</b> Тень рассыпалась', '#ffe49a'); } catch (e) {}
    }
  };
})();
/* ===== Меню: компактная раскладка (кнопки переносятся, обработчики сохраняются) ===== */
(function () {
  var box = document.getElementById('menuBox'); if (!box) return;
  function g(id) { return document.getElementById(id); }
  function rowOf(id) { var e = g(id); return e ? (e.closest('.crow') || e.closest('label') || e) : null; }
  var st = document.createElement('style');
  st.textContent = '#menuBox{width:min(94vw,400px)!important;padding:12px 14px!important}#menuBox h2{margin:0 0 8px!important;font-size:19px!important}' +
    '#menuBox .mtiles{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:8px}#menuBox .mtiles button{margin:0!important;width:100%;min-height:42px;padding:5px 4px!important;font-size:12px!important;line-height:1.2;white-space:normal;display:flex;align-items:center;justify-content:center;text-align:center}' +
    '#menuBox details.msec{border:1px solid #4a3a28;border-radius:10px;margin:6px 0;background:rgba(255,255,255,.03)}#menuBox details.msec>summary{cursor:pointer;padding:7px 10px;font:700 13px var(--font-body);color:#ffd58a;list-style:none}#menuBox details.msec>summary::-webkit-details-marker{display:none}#menuBox details.msec>summary::after{content:"▾";float:right;opacity:.7}#menuBox details.msec[open]>summary::after{content:"▴"}' +
    '#menuBox .mbody{padding:2px 10px 10px}#menuBox .mbody .crow{margin:6px 0!important}#menuBox .mbody .srow{margin:4px 0!important}#menuBox .mgrid{display:grid;grid-template-columns:1fr 1fr;gap:6px}#menuBox .mgrid button{margin:0!important;width:100%}' +
    '#menuBox .mfoot{display:flex;gap:6px;margin-top:8px}#menuBox .mfoot button{flex:1;margin:0!important}#menuBox .mfoot .mcont{flex:1.4}#menuBox details.mdanger>summary{color:#ff9a8a}';
  st.textContent += '#menuBox{max-height:min(90vh,620px);overflow-y:auto}#menuBox .mprimary button{width:100%;min-height:50px;margin:2px 0 10px!important;background:#ff9c5e;color:#21120c;font-weight:800}#menuBox details.msec{margin:5px 0}#menuBox .mgrid button{min-height:40px}';
  document.head.appendChild(st);
  function mk(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; }
  function sec(title, open, cls) { var d = mk('details', 'msec' + (cls ? ' ' + cls : '')); if (open) d.open = true; d.appendChild(mk('summary', '', title)); var b = mk('div', 'mbody'); d.appendChild(b); d._b = b; return d; }
  function take(dst, id, wholeRow) { var e = wholeRow ? rowOf(id) : g(id); if (e) dst.appendChild(e); }
  var anchor = box.querySelector('h2'), after = anchor ? anchor.nextSibling : box.firstChild;
  var frag = document.createDocumentFragment();
  var primary=mk('div','mprimary');take(primary,'mClose');frag.appendChild(primary);
  var settings=sec('⚙ Настройки',false);take(settings._b,'volM',1);take(settings._b,'volS',1);take(settings._b,'camSens',1);
  var controls=mk('div','mgrid');['mFull','mGfx','mLay'].forEach(function(id){take(controls,id);});settings._b.appendChild(controls);
  take(settings._b,'layBtn',1);take(settings._b,'kbToggle',1);
  var rng=[].filter.call(box.querySelectorAll('.crow'),function(r){return /Дальность автоудара/.test(r.textContent);})[0];if(rng)settings._b.appendChild(rng);frag.appendChild(settings);
  var help=sec('📖 Помощь',false),h=mk('div','mgrid');['mTut','mMemo','mNews','mRules','mRank'].forEach(function(id){take(h,id);});help._b.appendChild(h);frag.appendChild(help);
  var extra=sec('⋯ Дополнительно',false),x=mk('div','mgrid');['mData','mNext','mPerf','mSupBtn','mMeta'].forEach(function(id){take(x,id);});extra._b.appendChild(x);frag.appendChild(extra);
  var danger=sec('⚠ Новая игра и удаление',false,'mdanger'),d=mk('div','mgrid');['mNew','mWipe'].forEach(function(id){take(d,id);});danger._b.appendChild(d);frag.appendChild(danger);
  var backup=g('mData');if(backup)backup.textContent='Резервная копия';
  var oldMode=g('mMeta');if(oldMode)oldMode.style.display='none';
  var mapInMenu=g('mCampaign');if(mapInMenu){mapInMenu.style.display='none';var mr=mapInMenu.closest('.crow');if(mr)mr.style.display='none';}
  var sup=rowOf('mSup');if(sup)sup.style.display='none';
  box.insertBefore(frag, after);
  /* прячем пустые опустевшие строки */
  [].forEach.call(box.querySelectorAll(':scope > .crow'), function (r) { if (!r.children.length) r.style.display = 'none'; });
})();
/* Отчёт игрока: комментарий и краткая диагностика в одном файле. */
(function () {
  var menuBox=document.getElementById('menuBox'); if(!menuBox)return;
  var help=[].filter.call(menuBox.querySelectorAll('details.msec'),function(d){return d.querySelector('summary')&&d.querySelector('summary').textContent.indexOf('Помощь')>=0;})[0];
  if(!help)return;
  var target=help.querySelector('.mgrid')||help,openButton=document.createElement('button');openButton.type='button';openButton.className='btn sm';openButton.textContent='✉ Сообщить о проблеме';target.appendChild(openButton);
  var dialog=document.createElement('div');dialog.id='playerReport';dialog.hidden=true;dialog.style.cssText='position:fixed;inset:0;z-index:100200;display:grid;place-items:center;padding:12px;background:#050306c9;box-sizing:border-box';
  dialog.innerHTML='<section role="dialog" aria-modal="true" aria-label="Сообщить о проблеме" style="width:min(560px,100%);padding:16px;box-sizing:border-box;border:1px solid #aa804c;border-radius:12px;background:#1a130e;color:#f5e5cf;font:14px/1.4 sans-serif"><h2 style="margin:0 0 8px">Сообщить о проблеме</h2><p style="margin:0 0 8px">Опишите, что произошло. Отчёт добавит версию игры, устройство и данные о производительности. Переписка и пароли в него не входят.</p><textarea id="reportComment" maxlength="2000" placeholder="Что произошло и как повторить?" style="width:100%;height:100px;box-sizing:border-box;padding:8px;background:#100c09;color:#fff;border:1px solid #8e6d44;border-radius:8px;font:16px sans-serif"></textarea><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button type="button" class="btn go" id="reportCopy">Скопировать отчёт</button><button type="button" class="btn" id="reportFile">Скачать файл</button><button type="button" class="btn" id="reportClose">Закрыть</button></div><p id="reportStatus" role="status" style="min-height:20px;margin:8px 0 0;color:#ffd18e">Пришлите отчёт автору в комментарии или личном сообщении.</p><textarea id="reportFallback" readonly hidden style="width:100%;height:90px;box-sizing:border-box"></textarea></section>';
  document.body.appendChild(dialog);
  var reportStyle=document.createElement('style');reportStyle.textContent='#playerReport[hidden]{display:none!important}';document.head.appendChild(reportStyle);
  function reportText(){return 'Остров Заката — сообщение об ошибке\nКомментарий игрока: '+(document.getElementById('reportComment').value.trim()||'Не указан')+'\n\nДиагностика:\n'+JSON.stringify(Object.assign({version:window.GAME_VERSION||'',page:location.protocol==='file:'?'локальный файл':'сайт'},teleCollect()),null,2);}
  function status(t){document.getElementById('reportStatus').textContent=t;}
  openButton.onclick=function(){dialog.hidden=false;document.getElementById('reportComment').focus();};
  document.getElementById('reportClose').onclick=function(){dialog.hidden=true;};
  dialog.addEventListener('click',function(e){if(e.target===dialog)dialog.hidden=true;});
  document.getElementById('reportCopy').onclick=async function(){var t=reportText();try{await navigator.clipboard.writeText(t);status('Отчёт скопирован. Вставьте его в сообщение автору.');}catch(e){var f=document.getElementById('reportFallback');f.hidden=false;f.value=t;f.select();status('Копирование недоступно. Скопируйте выделенный текст или скачайте файл.');}};
  document.getElementById('reportFile').onclick=function(){var blob=new Blob([reportText()],{type:'text/plain;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='ostrov-zakata-report-'+new Date().toISOString().slice(0,10)+'.txt';document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url);},1000);status('Файл скачан. Прикрепите его к сообщению автору.');};
})();
/* ===== Глубины: особые глубины в окне выбора, подсказки о боссах ===== */
(function () {
  var pop = $('lvPop'); if (!pop) return;
  var st = document.createElement('style');
  st.textContent = '#lvSpecial{margin-top:8px;padding-top:8px;border-top:1px solid #4a3a28;font-size:12.5px}#lvSpecial b{color:#ffd58a}#lvSpecial .ls{display:flex;align-items:center;gap:8px;margin:5px 0}#lvSpecial .ls span{flex:1;line-height:1.25}#lvSpecial .ls small{color:#b9a487}#lvSpecial button{flex:none}' ;
  document.head.appendChild(st);
  var box = document.createElement('div'); box.id = 'lvSpecial'; pop.appendChild(box);
  function nextOf(d, test) { for (var x = d + 1; x < d + 400; x++) if (test(x)) return x; return 0; }
  function isKing(x) { return x % 10 === 0 && x % 50 !== 0; }
  function draw() {
    var d = (LV && LV.depth) || 1, k = nextOf(d, isKing), n = nextOf(d, function (x) { return x % 100 === 50; }), g = nextOf(d, function (x) { return x >= 100 && x % 100 === 0; });
    var kd = n ? knightDef(n) : null, dd = g ? dragonDef(g) : null;
    var row = function (ic, title, sub, depth) { return '<div class="ls"><span>' + ic + ' <b>' + title + '</b><br><small>' + sub + '</small></span><button type="button" class="btn sm go" data-lvj="' + depth + '">Глубина ' + depth + '</button></div>'; };
    box.innerHTML = '<div><b>Особые глубины</b> (ближайшие)</div>' +
      row('👑', 'Король гоблинов', 'каждая 10-я глубина, крупный босс', k) +
      (kd ? row('⚔', kd.n + ', ' + kd.t, 'глубины 50, 150, 250…: рыцари', n) : '') +
      (dd ? row('🐉', dd.n + ', ' + dd.t, 'глубины 100, 200, 300…: драконы', g) : '') +
      '<div style="margin-top:6px;color:#b9a487">Пройти глубину просто: победи босса на алтаре и войди в портал. Всю карту зачищать не нужно.</div>';
  }
  pop.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-lvj]'); if (!b) return; goDepth(+b.getAttribute('data-lvj')); setTimeout(draw, 1500); });
  var bl = $('b-lvl'); if (bl) bl.addEventListener('click', function () { if (!pop.hidden) draw(); });
  draw();
  /* подсказки перед особыми глубинами */
  var lastD = 0;
  setInterval(function () {
    if (!LV || LV.arena) return; var d = LV.depth; if (d === lastD) return; lastD = d;
    if (!pop.hidden) draw();
    var nx = d + 1;
    try {
      if (nx % 100 === 50) { var kd = knightDef(nx); toast('⚔ Следующая глубина ' + nx + ': рыцарь <b>' + kd.n + '</b>. Проверь снаряжение!', '#ffd58a'); }
      else if (nx >= 100 && nx % 100 === 0) { var dd = dragonDef(nx); toast('🐉 Следующая глубина ' + nx + ': дракон <b>' + dd.n + '</b>. Проверь снаряжение!', '#ff9a6a'); }
      else if (isKing(nx)) toast('👑 Следующая глубина ' + nx + ': <b>Король гоблинов</b>', '#ffd58a');
    } catch (e) {}
  }, 2000);
})();
/* ===== Мучение: бесконечная сложность в склепах, туман карты, лучший лут ===== */
(function () {
  if (typeof M.tor !== 'number') M.tor = 0;
  if (typeof M.torRun !== 'number') M.torRun = 0;
  if (typeof M.torBest !== 'number') M.torBest = 0;
  function T() { return (M.tor > 0 && LV && !LV.arena && !ARENA_REQ) ? M.tor : 0; }
  window.tormLv = function () { return M.tor || 0; };
  function roman(n) { if (n <= 0) return '0'; if (n > 3999) return String(n); var r = '', v = [1000, 900, 500, 400, 100, 90, 50, 40, 10, 9, 5, 4, 1], s = ['M', 'CM', 'D', 'CD', 'C', 'XC', 'L', 'XL', 'X', 'IX', 'V', 'IV', 'I']; for (var i = 0; i < v.length; i++) while (n >= v[i]) { r += s[i]; n -= v[i]; } return r; }
  function K(t) { return { hp: Math.pow(1.7, t), dmg: Math.pow(1.5, t), gx: 1 + 0.6 * t, luck: 1.2 * t, extra: Math.min(0.6, 0.12 * t), stars: 1 + 0.25 * t }; }
  function fmt(x) { return x >= 1000 ? Math.round(x).toLocaleString('ru') : x >= 10 ? x.toFixed(0) : x.toFixed(1).replace('.0', ''); }

  /* склеп вместо обычной местности */
  var CRYPT = BIOMES.filter(function (b) { return b.id === 'crypt'; })[0], _bf = biomeFor, cache = {};
  biomeFor = function (depth) {
    if (!(M.tor > 0) || !CRYPT || ARENA_REQ) return _bf(depth);
    var key = depth + ':' + M.tor; if (cache[key]) return cache[key];
    var f = Math.min(1, 0.25 + M.tor * 0.08), L = function (a, c) { return new THREE.Color(a).lerp(new THREE.Color(c), f).getHex(); };
    var env = caveEnv(L(0x050a08, 0x070103), L(0x1a3a34, 0x2e0806), L(0x9affd0, 0xff7a5a), 0.66 * (1 - 0.3 * f), L(0x5ac8a0, 0xb8443a), L(0x0a1814, 0x140404), 0.72 * (1 - 0.3 * f), 0.026 * (1 + 0.8 * f), L(0x2a6a58, 0x5a1010));
    var pal = Object.assign({}, CRYPT.pal); ['bed', 'wet', 'shore', 'a', 'b', 'rock', 'peak', 'road'].forEach(function (k) { pal[k] = L(pal[k], k === 'peak' ? 0x6a4a44 : 0x3a2622); });
    var b = Object.assign({}, CRYPT, { envA: env, envB: env, pal: pal, liquid: Object.assign({}, CRYPT.liquid, { color: L(CRYPT.liquid.color, 0x5a0606), spec: 0xff8866, emis: L(CRYPT.liquid.emis, 0x3a0200) }), mote: Object.assign({}, CRYPT.mote, { color: L(CRYPT.mote.color, 0xff6a4a) }), gob: Object.assign({}, CRYPT.gob, { eye: 0xff3a2a }), id: 'crypt', title: '💀 Мучение ' + roman(M.tor) + ' · ' + CRYPT.names[(depth - 1) % CRYPT.names.length], sub: 'Склеп Мучения: враги сильнее, лут ценнее. Карта открывается по мере хода.' });
    cache = {}; cache[key] = b; return b;
  };

  /* враги сильнее */
  var _ei = extInit;
  extInit = function (g, o) { _ei(g, o); var t = T(); if (!t || g.isHut) return; var k = K(t); g.maxHp = Math.round(g.maxHp * k.hp); g.hp = g.maxHp; g.dmg *= k.dmg; };
  /* награды */
  var _gg = giveGold; giveGold = function (x, y, z, n) { return _gg(x, y, z, T() ? n * K(T()).gx : n); };
  var _gx = gainXp; gainXp = function (n) { return _gx(T() ? n * K(T()).gx : n); };
  var _di = dropItem; dropItem = function (g, luck, delay) { return _di(g, (luck || 0) + (T() ? K(T()).luck : 0), delay); };
  var _kg = killGoblin;
  killGoblin = function (g) {
    _kg(g); var t = T(); if (!t || g.isHut) return;
    if (Math.random() < K(t).extra) _di(g, K(t).luck + 1, 0.35);
    if (g.lvlBoss) { for (var i = 0; i < Math.min(6, t); i++) _di(g, K(t).luck + 2, 0.4 + i * 0.15); if (t > M.torRun) M.torRun = t; if (t > (M.torBest || 0)) M.torBest = t; saveMeta(); if (Math.random() < Math.min(1, 0.25 + 0.05 * t)) dropUnique(g, t, 1.1); }
    else if ((g.elite || g.campElite) && Math.random() < Math.min(0.2, 0.03 * t)) dropUnique(g, t, 0.6);
  };
  /* честная глубина: засчитывается только после победы над боссом алтаря (или драконом/рыцарем) */
  metaDepth = function () {};
  var _kg2 = killGoblin;
  killGoblin = function (g) { _kg2(g); if (g.lvlBoss && LV && !LV.arena) { var d = LV.depth; if (d > M.runMax) { M.runMax = d; saveMeta(); } try { window.honestDepth && window.honestDepth(d); } catch (e) {} } };
  /* уникальные вещи Мучения */
  var TORN = { weapon: 'Клинок Мучения', helm: 'Венец Мучения', armor: 'Доспех Мучения', boots: 'Поступь Мучения', ring: 'Кольцо Мучения', off: 'Длань Мучения', shoulders: 'Наплечья Мучения', pants: 'Поножи Мучения', gloves: 'Хватка Мучения', amulet: 'Амулет Мучения' };
  function dropUnique(g, t, delay) {
    try {
      var slot = randSlot(), p = Math.round(dropPower(LV.depth, g.dropI || 0) * (1.5 + 0.1 * t));
      var it = genItem(slot, p, { tier: 6, minAff: 4 });
      it.aff.forEach(function (a) { a.v = Math.round(a.v * (1.6 + 0.05 * t) * 10) / 10; });
      it.torm = t; it.name = (TORN[slot] || 'Реликвия Мучения') + ' ' + roman(t);
      launchOrb(g.x, g.y + 1, g.z, it, delay || 0.5);
      toast('💀 <b>Уникальная вещь Мучения!</b> ' + it.name, '#ff8a7a');
    } catch (e) {}
  }
  var _isub = itemSub; itemSub = function (it) { var s0 = _isub(it); return it && it.torm ? '💀 Уникальная вещь Мучения ' + roman(it.torm) + ' · ' + s0 : s0; };
  /* звёзды за перерождение: множитель за самое высокое Мучение, где побеждён босс алтаря */
  var _rb = rbGain; rbGain = function () { return Math.floor(_rb() * K(M.torRun || 0).stars); };

  /* туман: карта склепа открывается по мере хода */
  var FN = 240, fog = document.createElement('canvas'); fog.width = fog.height = FN; var fx = fog.getContext('2d'), fogLV = null;
  function resetFog() { fx.globalCompositeOperation = 'source-over'; fx.fillStyle = '#05040a'; fx.fillRect(0, 0, FN, FN); }
  function mp(x, z) { return [(x + HALF) / (HALF * 2) * FN, (z + HALF) / (HALF * 2) * FN]; }
  function reveal() { var q = mp(player.x, player.z), r = 11 / (HALF * 2) * FN; fx.globalCompositeOperation = 'destination-out'; var g = fx.createRadialGradient(q[0], q[1], r * 0.55, q[0], q[1], r); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)'); fx.fillStyle = g; fx.beginPath(); fx.arc(q[0], q[1], r, 0, 6.283); fx.fill(); }

  /* карта Мучения (своё окно, двигается и меняет размер) */
  var st = document.createElement('style');
  st.textContent = '#tmap{position:fixed;right:12px;top:150px;z-index:40;width:190px;height:190px;border-radius:50%;border:2px solid #7a2a2a;box-shadow:0 0 18px #000c,inset 0 0 20px #000;background:#05040a;pointer-events:none}#tmap[hidden]{display:none}#tmapL{position:fixed;z-index:41;font:700 11px var(--font-body);color:#ff9a8a;text-shadow:0 1px 2px #000;pointer-events:none}' +
    '@media (max-width:620px),(max-height:520px){#tmap{width:112px;height:112px;top:120px;right:8px}}#tormBox{margin-top:12px;padding:10px 12px;border:1px solid #8a2a2a;border-radius:12px;background:linear-gradient(180deg,rgba(90,16,16,.35),rgba(30,8,8,.35))}#tormBox h3{margin:0 0 6px;color:#ff8a7a;font-size:16px}#tormBox .tr{display:flex!important;flex-direction:row!important;align-items:center;justify-content:center;gap:8px;margin:8px 0}#tormBox .tr button{display:inline-block!important;width:auto!important;margin:0!important;min-width:40px}#tormBox .tv{font:700 22px var(--font-body);color:#ffd58a;min-width:70px;text-align:center}#tormBox ul{margin:6px 0 0;padding-left:18px;font-size:12.5px;line-height:1.4}#tormBox small{color:#b9a487}' +
    'body.tmenu #tut{z-index:70!important}body.tmenu #tptr,body.tmenu #tarr{z-index:71!important}body.metaopen #tut{z-index:95!important}body.metaopen #tptr,body.metaopen #tarr{z-index:96!important}';
  document.head.appendChild(st);
  var cv = document.createElement('canvas'); cv.id = 'tmap'; cv.width = cv.height = 200; cv.hidden = true; document.body.appendChild(cv);
  var cx = cv.getContext('2d');
  function drawMap() {
    var on = !!T(); if (cv.hidden === on) cv.hidden = !on; if (!on) return;
    if (fogLV !== LV) { fogLV = LV; resetFog(); }
    reveal();
    var S2 = cv.width, q = mp(player.x, player.z), z = 1.6;
    cx.save(); cx.clearRect(0, 0, S2, S2); cx.beginPath(); cx.arc(S2 / 2, S2 / 2, S2 / 2, 0, 6.283); cx.clip();
    cx.fillStyle = '#05040a'; cx.fillRect(0, 0, S2, S2);
    cx.translate(S2 / 2, S2 / 2); cx.rotate(theta); cx.scale(z, z); cx.translate(-q[0], -q[1]);
    cx.globalAlpha = 0.95; cx.drawImage(baseMap, 0, 0, FN, FN); cx.globalAlpha = 1;
    function dot(x, zz, r, c) { var p = mp(x, zz); cx.beginPath(); cx.arc(p[0], p[1], r, 0, 6.283); cx.fillStyle = c; cx.fill(); }
    camps.forEach(function (c) { var p = mp(c.x, c.z); cx.beginPath(); cx.arc(p[0], p[1], 3.5, 0, 6.283); cx.lineWidth = 1.5; cx.strokeStyle = c.cleared ? '#8fd68a' : '#ff6a4a'; cx.stroke(); });
    if (altar) dot(altar.x, altar.z, 4, altar.used ? '#7a6a5a' : '#ffcf5a');
    if (portal) dot(portal.x, portal.z, 4, portal.active ? '#c9a6ff' : '#5a4a7a');
    for (var i = 0; i < goblins.length; i++) if (!goblins[i].dead && !goblins[i].isHut) dot(goblins[i].x, goblins[i].z, goblins[i].boss ? 4 : 2.2, goblins[i].boss ? '#ff4a2a' : '#e0453a');
    cx.drawImage(fog, 0, 0, FN, FN);
    cx.beginPath(); cx.arc(q[0], q[1], 3.2, 0, 6.283); cx.fillStyle = '#fff'; cx.fill();
    cx.restore();
    var r = cv.getBoundingClientRect(); lab.style.left = (r.left + r.width / 2 - 44) + 'px'; lab.style.top = (r.bottom + 2) + 'px'; lab.hidden = false;
    lab.textContent = '💀 Мучение ' + roman(M.tor);
  }
  var lab = document.createElement('div'); lab.id = 'tmapL'; lab.hidden = true; document.body.appendChild(lab);
  setInterval(function () { try { drawMap(); if (!T()) lab.hidden = true; } catch (e) {} }, 120);

  /* выбор Мучения в окне «Тренировка и перерождение» */
  var mb = $('metaBox'), sel = M.tor || 0;
  function block() {
    var mx = M.count || 0, k = K(sel), h = '<h3>💀 Мучение</h3>';
    if (!mx) return h + '<small>Переродись хотя бы раз, чтобы открыть Мучение I. Каждое перерождение открывает следующий уровень, предела нет.</small>';
    h += '<small>Открыто уровней: <b>' + mx + '</b> (каждое перерождение +1, предела нет). Сейчас: <b>' + (M.tor ? roman(M.tor) : 'выключено') + '</b></small>';
    h += '<div class="tr"><button class="btn sm" type="button" data-tm="-1">−</button><div class="tv">' + (sel ? roman(sel) : 'Выкл') + '</div><button class="btn sm" type="button" data-tm="1">+</button><button class="btn sm go" type="button" data-tm="go"' + (sel === M.tor ? ' disabled' : '') + '>' + (sel ? 'Войти в склеп' : 'Выключить') + '</button></div>';
    if (sel) h += '<ul><li>Карты становятся <b>склепами</b>, а карта открывается по мере хода (окно справа).</li><li>Враги: здоровье ×' + fmt(k.hp) + ', урон ×' + fmt(k.dmg) + '.</li><li>Золото и опыт ×' + fmt(k.gx) + '.</li><li>Лут ценнее: редкие вещи чаще, ' + Math.round(k.extra * 100) + '% шанс лишнего предмета, босс алтаря даёт +' + Math.min(6, sel) + ' предм.</li><li>Победа над боссом алтаря на этом уровне даёт звёзды при перерождении ×' + fmt(k.stars) + '.</li><li>Только здесь: <b>уникальные вещи Мучения</b> (босс алтаря ' + Math.round(Math.min(1, 0.25 + 0.05 * sel) * 100) + '%, элиты ' + Math.round(Math.min(0.2, 0.03 * sel) * 100) + '%).</li></ul>';
    else h += '<small>Обычная игра на острове.</small>';
    return h;
  }
  function inject() {
    if (!mb || mb.hidden) return;
    var inner = mb.firstElementChild;
    if (!inner) return;
    var b = inner.querySelector('#tormBox');
    if (!b) {
      b = document.createElement('div');
      b.id = 'tormBox';
      inner.insertBefore(b,inner.firstChild);
    }
    var h = block();
    if (b._h !== h) { b.innerHTML = h; b._h = h; }
  }
  if (mb) {
    new MutationObserver(function () { inject(); }).observe(mb, { childList: true, subtree: false, attributes: true, attributeFilter: ['hidden'] });
    mb.addEventListener('click', function (e) {
      var t = e.target.closest && e.target.closest('[data-tm]'); if (!t) return; e.stopPropagation();
      var a = t.getAttribute('data-tm'), mx = M.count || 0;
      if (a === 'go') { M.tor = sel; saveMeta(); mb.hidden = true; S.paused = false; cache = {}; toast(sel ? '💀 Мучение ' + roman(sel) + ': добро пожаловать в склеп' : 'Мучение выключено: обычная игра', sel ? '#ff9a8a' : '#cfe8a8'); startLevel((LV && LV.depth) || 1, false); return; }
      sel = Math.max(0, Math.min(mx, sel + (+a))); inject();
    }, true);
    setInterval(function () { document.body.classList.toggle('metaopen', !mb.hidden); document.body.classList.toggle('tmenu', !$('menu').hidden); if (!mb.hidden) inject(); else sel = M.tor || 0; }, 300);
  }
  window.__torm = { K: K, roman: roman };
})();

// ===== travel =====
// Путешествие и отдельный прогресс режима.
/* ===== Режим «Путешествие»: цепочка зон, подземелья с уровнем, выбор режима ===== */
(function () {
  var TRAVEL = GAME_MODE === 'travel';
  /* --- выбор режима на стартовом экране --- */
  var ws = document.createElement('style');
  ws.textContent = '#wMode{display:flex;gap:8px;justify-content:center;margin:12px 0 4px;flex-wrap:wrap}#wMode button{min-width:190px;padding:9px 12px;border-radius:12px;border:1px solid #6f5434;background:rgba(0,0,0,.35);color:#cdb48c;font:600 14px var(--font-body);cursor:pointer;line-height:1.25}#wMode button small{display:block;font-weight:400;font-size:11.5px;opacity:.85}#wMode button.on{border-color:var(--accent);background:rgba(255,160,90,.18);color:#fff;box-shadow:0 0 14px rgba(255,150,80,.35)}' +
    '#trvHud{position:fixed;left:10px;top:50px;z-index:31;padding:4px 9px;border-radius:9px;background:rgba(14,10,8,.82);border:1px solid #5a4430;display:flex;gap:6px;align-items:center;flex-wrap:wrap;font:600 12px var(--font-body);color:#f4e6cf;text-shadow:0 1px 3px #000;pointer-events:auto}#trvHud button{font:600 11px var(--font-body);padding:3px 8px;border-radius:7px;border:1px solid #6f5434;background:rgba(20,14,10,.8);color:#e8d6a8;cursor:pointer}' +
    '#trvBtn{position:fixed;left:50%;bottom:205px;transform:translateX(-50%);z-index:45;padding:10px 18px;border-radius:12px;font:700 15px var(--font-body);cursor:pointer;border:1px solid #c08a4a;background:rgba(40,20,12,.94);color:#ffe2b0;box-shadow:0 4px 18px #000a}#trvBtn[hidden]{display:none}' +
    '.ctag.dun{font:700 12px var(--font-body);padding:2px 7px;border-radius:7px;background:rgba(0,0,0,.6);border:1px solid currentColor}';
  document.head.appendChild(ws);
  var wb = $('wStart') && $('wStart').parentNode;
  if (wb) {
    var mw = document.createElement('div'); mw.id = 'wMode';
    mw.innerHTML = '<button type="button" data-mode="deep" class="on">📜 СЮЖЕТ</button><button type="button" data-mode="travel">🧭 ПУТЕШЕСТВИЕ</button>';
    wb.parentNode.insertBefore(mw, wb);
    mw.addEventListener('click', function (e) {
      var b = e.target.closest('[data-mode]'); if (!b) return; var m = b.getAttribute('data-mode');
      if ((m === 'travel') === TRAVEL) return;
      try { if (LV) saveGame(); } catch (x) {}
      try {
        var src = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
        var destKey = m === 'travel' ? 'sunset-travel-preview-v1' : 'sunset-deep-mine-preview-v1';
        var dst = JSON.parse(localStorage.getItem(destKey) || 'null');
        if (saveReady && saveScore(src) > 0) {
          var srcLevel = +src.S.level || 1, dstLevel = dst && dst.S ? (+dst.S.level || 1) : 0;
          var srcKills = +src.S.kills || 0, dstKills = dst && dst.S ? (+dst.S.kills || 0) : 0;
          var transfer = !dst || !dst.S || srcLevel > dstLevel || (srcLevel === dstLevel && (srcKills > dstKills || (srcKills === dstKills && (+src.savedAt || 0) >= (+dst.savedAt || 0))));
          if (transfer) {
            if (saveScore(dst) > 0) {
              if (!localStorage.getItem(destKey + '-before-share')) localStorage.setItem(destKey + '-before-share', JSON.stringify(dst));
              var recoveryKey = destKey + '-recovery', earlier = null;
              try { earlier = JSON.parse(localStorage.getItem(recoveryKey) || 'null'); } catch (x) {}
              if (saveScore(dst) > saveScore(earlier)) localStorage.setItem(recoveryKey, JSON.stringify(dst));
            }
            if (!dst || !dst.S) dst = {v:1, depth:1, S:{}};
            var common = ['level','xp','kills','gold','itemId','eq','tier','path','look','warN','mageN','bag','bagMax','slotMax','skills','skT','skV','bar','auto','noAuto','lockSk','stash','invAuto','pickOff','tele','autoM','opt','cls','cls2','gen','hname','pets','petAct','petTm','petChR','ach','cnt','art','fxl','buffs','bfAct','bfOff'];
            common.forEach(function(k){ if (src.S[k] !== undefined) dst.S[k] = src.S[k]; });
            if (m === 'deep' && !dst.S.expedition) dst.S.expedition = {anchors:{1:true},back:1,shops:{}};
            dst.savedAt = src.savedAt || Date.now();
            localStorage.setItem(destKey, JSON.stringify(dst));
          }
        }
        localStorage.setItem('sunset-mode-preview-v1', m);
      } catch (x) { console.warn('Сохранение при смене режима:', x); }
      window.__noSave = true; hardReload('Герой перенесён в выбранный режим.');
    });
  }
  if (!TRAVEL) return;

  /* ===== состояние мира ===== */
  var TK = 'sunset-world-preview-v1', TV = { ox: 0, oz: 0, px: 0, pz: 0, best: 0, cl: {}, lr: {}, ex: {} };
  try { var sv = JSON.parse(localStorage.getItem(TK) || 'null'); if (sv) for (var k in TV) if (sv[k] !== undefined) TV[k] = sv[k]; } catch (e) {}
  var saveT = 0; function saveTV() { try { localStorage.setItem(TK, JSON.stringify(TV)); } catch (e) {} }
  var WLD = { on: false, mapOpen: false };
  window.travelBest = function () { return Math.round(TV.best || 0); };
  function h1(x, z, s) { var n = Math.sin(x * 127.1 + z * 311.7 + (s || 0) * 74.7) * 43758.5453; return n - Math.floor(n); }
  /* высота мира: плавные холмы, без краёв */
  window.__worldH = function (x, z) { return 1.6 + (fbm(x * 0.017 + 3.1, z * 0.017 + 7.7) - 0.5) * 6.0 + (fbm(x * 0.055 + 11.3, z * 0.055 + 2.9) - 0.5) * 1.6; };
  /* уровень опасности по удалённости от начала */
  function wDepth(wx, wz) { return 1 + Math.floor(Math.hypot(wx, wz) / 22); }
  function lvAt(wx, wz, add) { var d = wDepth(wx, wz); return enemyLvl(d, 2) + (add || 0); }
  function danger(lv) { var df = lv - (S.level || 1); return df <= -3 ? ['легко', '#8fe08a', '🟢'] : df <= 3 ? ['в самый раз', '#ffd36a', '🟡'] : df <= 10 ? ['опасно', '#ff8a5a', '🔴'] : ['почти смерть', '#ff4a4a', '💀']; }
  /* регионы: каждые 160 м новая местность */
  var REG = ['island', 'garden', 'amber', 'crystal', 'fungal', 'ice', 'crypt', 'rainbow', 'treasure', 'titan', 'void', 'lava'];
  function regionAt(wx, wz) { return Math.floor(Math.hypot(wx, wz) / 160); }
  function worldBiome(wx, wz) {
    var r = regionAt(wx, wz), id = REG[r % REG.length], src = BIOMES.filter(function (b) { return b.id === id; })[0] || BIOMES[0];
    var b = Object.assign({}, src, { wall: 0, liquid: null, kind: id === 'island' ? 'island' : 'cave', hillN: 0 });
    b.title = '🧭 ' + (r === 0 ? 'Окрестности лагеря' : src.title) + ' · ' + Math.round(Math.hypot(wx, wz)) + ' м от начала';
    b.sub = 'Одна бесконечная карта. Чем дальше, тем сильнее враги.';
    b.props = (src.props || []).map(function (pr) { return [pr[0], pr[1]]; });
    return b;
  }

  /* ===== постройка куска мира вокруг (ox, oz) ===== */
  function scatterWorld(kind, count, cols) {
    var K = PK[kind](cols), spots = [], i, j, sp, cell = 4.5, n = Math.ceil((HALF * 2 - 8) / cell), area = n * n, pr = Math.min(0.9, count / area * 1.15), ki = kind.length * 13.1 + kind.charCodeAt(0);
    var hmin = Math.max(K.hr[0], P.walkMin + 0.35);
    var bx = Math.floor((P.ox - HALF + 4) / cell), bz = Math.floor((P.oz - HALF + 4) / cell);
    for (var cz = 0; cz < n; cz++) for (var cx = 0; cx < n; cx++) {
      var wx0 = (bx + cx) * cell, wz0 = (bz + cz) * cell;
      if (h1(wx0, wz0, ki) > pr) continue;
      var wx = wx0 + h1(wx0, wz0, ki + 1) * cell, wz = wz0 + h1(wx0, wz0, ki + 2) * cell, x = wx - P.ox, z = wz - P.oz;
      if (Math.abs(x) > HALF - 4 || Math.abs(z) > HALF - 4) continue;
      if (Math.hypot(wx, wz) < 9) continue;
      var y = H(x, z); if (y < hmin || y > K.hr[1]) continue;
      if (slopeAt(x, z) > (K.sl || 0.8)) continue;
      if (!reserveFree(x, z, K.gap, 0)) continue;
      var s0 = lerp(K.s[0], K.s[1], h1(wx0, wz0, ki + 3));
      sp = { x: x, y: y, z: z, s: s0, ry: h1(wx0, wz0, ki + 4) * 6.283, c: Math.floor(h1(wx0, wz0, ki + 5) * 3) };
      spots.push(sp); reserve(x, z, K.gap);
      if (K.obs && (!K.obsMin || s0 >= K.obsMin)) addObs(x, z, K.obs * s0);
      if (K.obsList) for (j = 0; j < K.obsList.length; j++) { var o = K.obsList[j], ox2 = o[0] * Math.cos(sp.ry) + o[1] * Math.sin(sp.ry), oz2 = -o[0] * Math.sin(sp.ry) + o[1] * Math.cos(sp.ry); addObs(x + ox2 * s0, z + oz2 * s0, o[2] * s0); }
    }
    if (!spots.length) return 0;
    K.parts.forEach(function (pt) {
      var geo = gGeo(pt.g, pt.a), mat = pt.glow ? new THREE.MeshBasicMaterial({ color: 0xffffff }) : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: pt.r !== undefined ? pt.r : 0.9, metalness: pt.m || 0, flatShading: true });
      var im = mkInst(geo, mat, spots.length); im.userData.gk = 'prop'; var colors = (pt.col || [0x888888]).map(colObj); im.castShadow = !pt.glow; im.receiveShadow = true;
      for (i = 0; i < spots.length; i++) {
        sp = spots[i]; var cs = Math.cos(sp.ry), sn = Math.sin(sp.ry), px = pt.x || 0, pz = pt.z || 0;
        dm.position.set(sp.x + (px * cs + pz * sn) * sp.s, sp.y - 0.05 + pt.y * sp.s, sp.z + (-px * sn + pz * cs) * sp.s);
        dm.rotation.set(pt.rx || 0, sp.ry + (pt.ry || 0), pt.rz || 0); dm.scale.set(sp.s * (pt.sx || 1), sp.s * (pt.sy || 1), sp.s * (pt.sz || pt.sx || 1));
        dm.updateMatrix(); im.setMatrixAt(i, dm.matrix); im.setColorAt(i, colors[(sp.c + (pt.ci || 0)) % colors.length]);
      }
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; W(im);
    });
    return spots.length;
  }
  /* сетка высот с переиспользованием: пересчитываются только новые полосы */
  var prevHG = null, prevOX = 0, prevOZ = 0, prevGN = 0;
  function worldHG(ox, oz) {
    GN = Math.round(HALF * 2 / GS); var N = GN + 1, A = new Float32Array(N * N), sx = Math.round((ox - prevOX) / GS), sz = Math.round((oz - prevOZ) / GS), can = prevHG && prevGN === GN && Math.abs(ox - prevOX - sx * GS) < 1e-6 && Math.abs(oz - prevOZ - sz * GS) < 1e-6;
    for (var iz = 0; iz <= GN; iz++) {
      var jz = iz + sz, rowOk = can && jz >= 0 && jz <= GN;
      for (var ix = 0; ix <= GN; ix++) {
        var jx = ix + sx;
        A[iz * N + ix] = rowOk && jx >= 0 && jx <= GN ? prevHG[jz * N + jx] : window.__worldH(ox - HALF + ix * GS, oz - HALF + iz * GS);
      }
    }
    HG = A; prevHG = A; prevOX = ox; prevOZ = oz; prevGN = GN;
    H = function (x, z) {
      var fx = (x + HALF) / GS, fz = (z + HALF) / GS;
      if (fx < 0) fx = 0; else if (fx > GN - 0.001) fx = GN - 0.001;
      if (fz < 0) fz = 0; else if (fz > GN - 0.001) fz = GN - 0.001;
      var ix = fx | 0, iz = fz | 0, tx = fx - ix, tz = fz - iz, i0 = iz * (GN + 1) + ix, i1 = i0 + GN + 1;
      return (HG[i0] * (1 - tx) + HG[i0 + 1] * tx) * (1 - tz) + (HG[i1] * (1 - tx) + HG[i1 + 1] * tx) * tz;
    };
  }
  var curReg = -1;
  function genWorld() {
    var pf = {}, pt = performance.now(); function mk(n) { var t = performance.now(); pf[n] = Math.round((t - pt) * 10) / 10; pt = t; }
    disposeLevel(); mk('dispose');
    var cx = TV.ox, cz = TV.oz, b = worldBiome(cx, cz), wd = wDepth(cx, cz);
    rand = mulberry(Math.floor(cx * 31 + cz * 17) + 777);
    HALF = 56;
    P = { totals: [], mobTotal: 0, b: b, depth: wd, nx: 13.7, nz: 71.3, hills: [], pools: [], plats: [], roads: [], sites: [], hub: { x: 0, z: 0 }, mine: null, portal: null, dock: null, walkMin: -9, liqLevel: -99, reach: null, world: true, ox: cx, oz: cz };
    P.seg = document.body.classList.contains('lite') ? 80 : isMobile ? 90 : 112;
    H = hRaw; worldHG(cx, cz); mk('hgrid');
    worldRoot = new THREE.Group(); scene.add(worldRoot);
    buildTerrain(); mk('terrain');
    FIRE = { x: -TV.ox, z: -TV.oz }; HERO0 = { x: 0, z: 0 };
    b.props.forEach(function (pr) { scatterWorld(pr[0], Math.max(2, Math.round(pr[1] * 0.21 * (HALF * HALF / 1764) * (isMobile ? 0.6 : 1.0))), paletteFor(pr[0], b)); });
    mk('props'); buildCover(); mk('cover'); buildMotes();
    clouds.visible = b.kind === 'island'; stars.visible = b.kind === 'island';
    envA = b.envA; envB = b.envB;
    var lv0 = lvAt(cx, cz);
    LV = { depth: wd, b: b, n: 1, cleared: false, clearedN: 0, mineLeft: 0, boss: null, bossSpawned: true, altarReady: false, mobTotal: 0, lvMin: lv0 - 1, lvMax: lv0 + 3, midLvl: lv0, world: true };
    nav = null; mk('mini');
    buildLairs(); buildRuins(); mk('lairs'); WLD.prof = pf;
    curReg = regionAt(cx, cz);
  }
  var _gl = genLevel;
  genLevel = function (d) { if (WLD.on && !ARENA_REQ) return genWorld(); return _gl(d); };
  var _sle = spawnLevelEnemies;
  spawnLevelEnemies = function () { if (LV && LV.world) { spawned = 0; return; } return _sle(); };
  var _bln = buildLevelNow;
  buildLevelNow = function (depth) {
    _bln(depth);
    if (LV && LV.world) {
      try {
        $('lcSmall').textContent = 'Путешествие'; $('ttl').textContent = LV.b.title;
        var x = TV.px - TV.ox, z = TV.pz - TV.oz;
        if (Math.abs(x) < HALF - 3 && Math.abs(z) < HALF - 3 && canStand(x, z)) { player.x = x; player.z = z; player.y = H(x, z); camTarget.set(x, player.y + 1, z); pg.position.set(x, player.y, z); }
        cells = {};
      } catch (e) {}
    }
  };

  /* ===== перецентровка: мир «едет» за героем ===== */
  var REC = 24;
  function recenter() {
    var dx = Math.round(player.x / 8) * 8, dz = Math.round(player.z / 8) * 8; if (!dx && !dz) return;
    TV.ox += dx; TV.oz += dz;
    var t0 = performance.now();
    genWorld();
    player.x -= dx; player.z -= dz; player.y = H(player.x, player.z); pg.position.set(player.x, player.y, player.z);
    camTarget.x -= dx; camTarget.z -= dz; camera.position.x -= dx; camera.position.z -= dz;
    player.dest = null; player.target = null; player.route = null; player.routeD = null; player.pending = null;
    goblins.forEach(function (g) { g.x -= dx; g.z -= dz; g.hx -= dx; g.hz -= dz; g.wx -= dx; g.wz -= dz; g.route = null; g.y = H(g.x, g.z); g.mesh.position.set(g.x, g.y, g.z); });
    drops.forEach(function (d) { d.x -= dx; d.z -= dz; if (d.g) { d.g.position.x -= dx; d.g.position.z -= dz; } });
    try { if (myPet) { myPet.x -= dx; myPet.z -= dz; } crewX.forEach(function (m) { if (m) { m.x -= dx; m.z -= dz; } }); } catch (e) {}
    try { gateClear(); } catch (e) {}
    try { applyState(mix); } catch (e) {}
    $('ttl').textContent = LV.b.title;
    if (regionAt(TV.ox, TV.oz) !== lastRegToast) { lastRegToast = regionAt(TV.ox, TV.oz); toast('🧭 Новый край: <b>' + LV.b.title.replace('🧭 ', '').split(' · ')[0] + '</b>', '#ffd36a'); }
    WLD.lastRec = Math.round(performance.now() - t0);
  }
  var lastRegToast = regionAt(TV.ox, TV.oz);

  /* ===== враги по клеткам мира: появляются рядом, исчезают вдали ===== */
  var CELL = 22, cells = {};
  function cellInfo(cx, cz) {
    var wx = (cx + 0.5) * CELL, wz = (cz + 0.5) * CELL;
    if (Math.hypot(wx, wz) < 16) return null;
    if (h1(cx, cz, 5) > 0.42) return null;
    var fr = h1(cx, cz, 10), fam = fr < 0.3 ? null : window.BESTIARY.FAM[window.famFor(worldBiome(wx, wz), h1(cx, cz, 11))], n0 = 2 + Math.floor(h1(cx, cz, 8) * 4);
    if (fam && fam[0] === 'rat') n0 += 2;
    return { wx: wx + (h1(cx, cz, 6) - 0.5) * 10, wz: wz + (h1(cx, cz, 7) - 0.5) * 10, n: n0, fam: fam };
  }
  function spawnCell(key, ci) {
    var lv = lvAt(ci.wx, ci.wz), c = cells[key] = { alive: 0, gobs: [] }, left = TV.cl[key] ? 0 : (c.left !== undefined ? c.left : ci.n);
    for (var i = 0; i < left; i++) {
      var a = i / Math.max(1, left) * 6.283, x = ci.wx - TV.ox + Math.cos(a) * 2.5, z = ci.wz - TV.oz + Math.sin(a) * 2.5;
      if (!canStand(x, z)) { x = ci.wx - TV.ox; z = ci.wz - TV.oz; if (!canStand(x, z)) continue; }
      var r = h1(ci.wx + i, ci.wz, 9), tp0 = ci.fam ? (r < 0.6 ? ci.fam[0] : r < 0.88 ? ci.fam[1] : ci.fam[2]) : (r < 0.6 ? 'grunt' : r < 0.82 ? 'scout' : 'brute');
      var g = spawnGoblin(x, z, false, -1, lv + Math.floor(r * 3), { type: tp0 });
      g.cellK = key; g.aggro += 2; c.gobs.push(g); c.alive++;
    }
  }
  function despawnCell(key) {
    var c = cells[key]; if (!c) return;
    c.gobs.forEach(function (g) { if (!g.dead) { scene.remove(g.mesh); var i = goblins.indexOf(g); if (i >= 0) goblins.splice(i, 1); } });
    delete cells[key];
  }
  var _kg = killGoblin;
  killGoblin = function (g) {
    _kg(g);
    if (g.cellK && cells[g.cellK]) { var c = cells[g.cellK]; c.alive--; if (c.alive <= 0) { TV.cl[g.cellK] = 1; saveTV(); } }
    if (g.lairK) { TV.lr[g.lairK] = 1; saveTV(); var L = lairs.filter(function (q) { return q.key === g.lairK; })[0]; if (L) L.boss = null;
      try { for (var i = 0; i < 4; i++) dropItem(g, 3 + i * 0.5, 0.3 + i * 0.2); spawnGoldDrop(g.x, g.z, 40 + 30 * g.lvl); spawnDrop(g.x, g.z, skMakeBook(LV.depth, 3)); addRing(g.x, g.y, g.z, 0xffd36a, 7, 1); toast('👑 <b>Логово очищено!</b> ' + (L ? L.name : ''), '#ffd36a'); } catch (e) {} }
  };
  function cellsTick() {
    if (!LV || !LV.world) return;
    var wx = player.x + TV.ox, wz = player.z + TV.oz, pcx = Math.floor(wx / CELL), pcz = Math.floor(wz / CELL), R2 = 2;
    for (var dz = -R2; dz <= R2; dz++) for (var dx = -R2; dx <= R2; dx++) {
      var cx = pcx + dx, cz = pcz + dz, key = cx + ',' + cz; if (cells[key] || TV.cl[key]) continue;
      var ci = cellInfo(cx, cz); if (!ci) continue;
      if (Math.hypot(ci.wx - wx, ci.wz - wz) > 42) continue;
      var lx = ci.wx - TV.ox, lz = ci.wz - TV.oz; if (Math.abs(lx) > HALF - 3 || Math.abs(lz) > HALF - 3) continue;
      spawnCell(key, ci);
    }
    for (var k in cells) { var p = k.split(','), cwx = (+p[0] + 0.5) * CELL, cwz = (+p[1] + 0.5) * CELL; if (Math.hypot(cwx - wx, cwz - wz) > 64) despawnCell(k); }
  }


  /* ===== руины ===== */
  function buildRuins() {
    var RC = 34, c0x = Math.floor((TV.ox - HALF) / RC), c1x = Math.floor((TV.ox + HALF) / RC), c0z = Math.floor((TV.oz - HALF) / RC), c1z = Math.floor((TV.oz + HALF) / RC);
    var stM = new THREE.MeshStandardMaterial({ color: 0x8a8070, roughness: 1, flatShading: true }), dk = new THREE.MeshStandardMaterial({ color: 0x5e584e, roughness: 1, flatShading: true });
    for (var cz = c0z; cz <= c1z; cz++) for (var cx = c0x; cx <= c1x; cx++) {
      if (h1(cx, cz, 31) > 0.34) continue;
      var wx = (cx + 0.5) * RC + (h1(cx, cz, 32) - 0.5) * 16, wz = (cz + 0.5) * RC + (h1(cx, cz, 33) - 0.5) * 16, lx = wx - TV.ox, lz = wz - TV.oz;
      if (Math.abs(lx) > HALF - 8 || Math.abs(lz) > HALF - 8 || Math.hypot(wx, wz) < 14) continue;
      if (lairs.some(function (l) { return Math.hypot(l.lx - lx, l.lz - lz) < 14; })) continue;
      var g = new THREE.Group(), rot = h1(cx, cz, 34) * 6.283; g.position.set(lx, H(lx, lz), lz); g.rotation.y = rot;
      var n = 3 + Math.floor(h1(cx, cz, 35) * 4);
      for (var i = 0; i < n; i++) {
        var t = h1(cx * 7 + i, cz, 36), px = (h1(cx, cz * 3 + i, 37) - 0.5) * 9, pz = (h1(cx * 5 + i, cz, 38) - 0.5) * 9, m;
        if (t < 0.45) { var hh = 0.6 + h1(i, cx, 39) * 2.2; m = new THREE.Mesh(new THREE.BoxGeometry(2.4, hh, 0.6), i % 2 ? stM : dk); m.position.set(px, hh / 2 - 0.1, pz); m.rotation.y = (h1(i, cz, 40) - 0.5) * 0.4; }
        else if (t < 0.8) { var ch2 = 1 + h1(i, cz, 41) * 2.6; m = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.42, ch2, 8), stM); m.position.set(px, ch2 / 2 - 0.1, pz); }
        else { m = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 2.6, 8), dk); m.rotation.z = Math.PI / 2; m.rotation.y = h1(i, cx, 42) * 3; m.position.set(px, 0.3, pz); }
        m.castShadow = true; m.receiveShadow = true; g.add(m);
        var c = Math.cos(rot), sn = Math.sin(rot); addObs(lx + px * c + pz * sn, lz - px * sn + pz * c, 0.9);
      }
      W(g);
    }
  }
  /* ===== логова боссов ===== */
  var LC = 70, lairs = [], NAMES = ['Гнилоклык', 'Кровавый Ург', 'Тёмная Мать', 'Костеглод', 'Шаман Мрака', 'Вождь Грязи', 'Ржавый Жнец', 'Каменный Тролль', 'Пожиратель', 'Безглазый'];
  function lairAt(cx, cz) {
    if (!cx && !cz) return null; if (h1(cx, cz, 21) > 0.62) return null;
    var wx = (cx + 0.5) * LC + (h1(cx, cz, 22) - 0.5) * 36, wz = (cz + 0.5) * LC + (h1(cx, cz, 23) - 0.5) * 36;
    var far = Math.hypot(wx, wz), kr = h1(cx, cz, 25), kind = 'gob', fam = null, name = NAMES[Math.floor(h1(cx, cz, 24) * NAMES.length)];
    var D = null;
    if (far > 250 && kr < 0.16) { kind = 'dragon'; D = DRAGONS[Math.floor(h1(cx, cz, 27) * DRAGONS.length)]; name = D.n; }
    else if (far > 200 && kr < 0.38) { kind = 'knight'; D = KNIGHTS[Math.floor(h1(cx, cz, 28) * KNIGHTS.length)]; name = D.n; }
    else if (kr < 0.8) { fam = window.BESTIARY.FAM[window.famFor(worldBiome(wx, wz), h1(cx, cz, 26))]; kind = 'fam'; name = window.BESTIARY.DEF[fam[3]].n; }
    return { key: 'L' + cx + ',' + cz, wx: wx, wz: wz, lvl: lvAt(wx, wz, kind === 'dragon' ? 8 : kind === 'knight' ? 6 : 3), name: name, kind: kind, fam: fam, D: D };
  }
  function buildLairs() {
    lairs.forEach(function (l) { if (l.tag) l.tag.remove(); }); lairs = [];
    var c0x = Math.floor((TV.ox - HALF) / LC), c1x = Math.floor((TV.ox + HALF) / LC), c0z = Math.floor((TV.oz - HALF) / LC), c1z = Math.floor((TV.oz + HALF) / LC);
    for (var cz = c0z; cz <= c1z; cz++) for (var cx = c0x; cx <= c1x; cx++) {
      var L = lairAt(cx, cz); if (!L) continue;
      var lx = L.wx - TV.ox, lz = L.wz - TV.oz; if (Math.abs(lx) > HALF - 6 || Math.abs(lz) > HALF - 6) continue;
      L.lx = lx; L.lz = lz; L.y = H(lx, lz);
      var g = new THREE.Group(); g.position.set(lx, L.y, lz);
      var st = new THREE.MeshLambertMaterial({ color: 0x4a423c }), bone = new THREE.MeshLambertMaterial({ color: 0xd8ccb0 });
      for (var i = 0; i < 9; i++) { var a = i / 9 * 6.283, hh = 1.6 + h1(i, cx + cz, 3) * 1.6, pil = new THREE.Mesh(new THREE.BoxGeometry(0.7, hh, 0.7), st); pil.position.set(Math.cos(a) * 6.5, hh / 2 - 0.1, Math.sin(a) * 6.5); pil.rotation.set((h1(i, cx, 4) - 0.5) * 0.3, a, (h1(i, cz, 5) - 0.5) * 0.3); g.add(pil); addObs(lx + Math.cos(a) * 6.5, lz + Math.sin(a) * 6.5, 0.5); }
      for (var j = 0; j < 7; j++) { var sk = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), bone); sk.position.set((h1(j, cx, 6) - 0.5) * 6, 0.15, (h1(j, cz, 7) - 0.5) * 6); g.add(sk); }
      var done = !!TV.lr[L.key], col = done ? 0x6a8a5a : new THREE.Color(danger(L.lvl)[1]).getHex();
      var lt = new THREE.PointLight(col, done ? 0.6 : 2.4, 13, 2); lt.position.set(0, 2.5, 0); g.add(lt);
      var fl = new THREE.MeshBasicMaterial({ color: col }); fl.toneMapped = false; var rg = new THREE.Mesh(new THREE.RingGeometry(6.0, 6.35, 40), fl); rg.rotation.x = -Math.PI / 2; rg.position.y = 0.08; g.add(rg);
      W(g);
      L.tag = document.createElement('div'); L.tag.className = 'ctag dun'; $('floaters').appendChild(L.tag);
      lairs.push(L);
    }
  }
  function lairsTick() {
    if (!LV || !LV.world) return;
    lairs.forEach(function (L) {
      var done = !!TV.lr[L.key], dg = danger(L.lvl), d = Math.hypot(player.x - L.lx, player.z - L.lz);
      L.tag.style.color = done ? '#9fd08a' : dg[1];
      L.tag.textContent = done ? '✓ Логово «' + L.name + '» очищено' : dg[2] + (L.kind === 'dragon' ? ' 🐉 Гнездо дракона «' : L.kind === 'knight' ? ' ⚔ Чертог рыцаря «' : ' Логово «') + L.name + '» · ур. ' + L.lvl + ' · ' + dg[0];
      placeTag(L.tag, L.lx, L.y + 5.2, L.lz, 80);
      if (!done && !L.boss && d < 13) {
        var g;
        if (L.kind === 'dragon' || L.kind === 'knight') {
          var kn = L.kind === 'knight', D = L.D;
          g = spawnGoblin(L.lx, L.lz, true, -1, L.lvl, { ease: 1 }); scene.remove(g.mesh); var mm = kn ? makeKnightMesh(D.c) : makeDragonMesh(D.c); mm.position.set(L.lx, g.y, L.lz); mm.scale.setScalar(0.2); mm.userData.gob = g; scene.add(mm); g.mesh = mm;
          g.dragon = true; g.knight = kn; g.dr = D; g.pi = 0; g.ext = 'boss'; g.phase = 0; g.cd2 = 5; g.aggro = 30; g.state = 'chase'; g.baseScale = kn ? 2.9 : 3.4; g.maxHp = Math.round(g.maxHp * (kn ? 4.5 : 6)); g.hp = g.maxHp; g.dmg *= 1.5; g.xpK = 6; g.speed = Math.min(g.speed, 3.4);
          g.name = (kn ? '⚔ ' : '🐉 ') + D.t + ' ' + D.n + ' · ур. ' + L.lvl;
        } else if (L.kind === 'fam') {
          g = spawnGoblin(L.lx, L.lz, true, -1, L.lvl, { type: L.fam[3] }); g.name = '👑 ' + L.name + ' · ур. ' + L.lvl;
          for (var i = 0; i < 3; i++) { var a = i * 2.1 + 1, gx = L.lx + Math.cos(a) * 3, gz = L.lz + Math.sin(a) * 3; if (canStand(gx, gz)) spawnGoblin(gx, gz, false, -1, Math.max(1, L.lvl - 2), { type: L.fam[i === 2 ? 2 : 1] }); }
        } else {
          g = spawnGoblin(L.lx, L.lz, true, -1, L.lvl, {}); g.baseScale = 1.9; g.name = '👑 ' + L.name + ' · ур. ' + L.lvl;
          for (var i2 = 0; i2 < 2; i2++) { var a2 = i2 * 3.14 + 1, gx2 = L.lx + Math.cos(a2) * 3, gz2 = L.lz + Math.sin(a2) * 3; if (canStand(gx2, gz2)) spawnGoblin(gx2, gz2, false, -1, Math.max(1, L.lvl - 2), { type: 'brute' }); }
        }
        g.lairK = L.key; g.maxHp = Math.round(g.maxHp * 1.6); g.hp = g.maxHp; g.aggro = Math.max(g.aggro, 16); L.boss = g;
        try { sfx('portal'); addRing(L.lx, L.y, L.lz, 0xff4a2a, 7, 1); toast('👑 Из логова выходит <b>' + L.name + '</b> · ур. ' + L.lvl, '#ff9a8a'); } catch (e) {}
      }
      if (L.boss && L.boss.dead === false && goblins.indexOf(L.boss) < 0) L.boss = null;
    });
  }
  window.__wld = { lairNear: function () { var b = null, bd = 1e9; lairs.forEach(function (l) { if (TV.lr[l.key]) return; var d = Math.hypot(l.lx - player.x, l.lz - player.z); if (d < bd) { bd = d; b = l; } }); return b; }, mapOpened: function () { return WLD.mapOpen || WLD.mapSeen; }, TV: TV, rec: function () { return WLD.lastRec; }, prof: function () { return WLD.prof; }, lairs: function () { return lairs; } };

  /* ===== чёрная карта как в Diablo 2 ===== */
  var EX = 6;
  function exploreTick() {
    var wx = player.x + TV.ox, wz = player.z + TV.oz, r = 3, cx0 = Math.floor(wx / EX), cz0 = Math.floor(wz / EX), ch = false;
    for (var dz = -r; dz <= r; dz++) for (var dx = -r; dx <= r; dx++) { if (dx * dx + dz * dz > r * r + 1) continue; var k = (cx0 + dx) + ',' + (cz0 + dz); if (!TV.ex[k]) { TV.ex[k] = 1; ch = true; } }
    var dist = Math.hypot(wx, wz); if (dist > TV.best) TV.best = dist;
    TV.px = wx; TV.pz = wz;
    return ch;
  }
  var st = document.createElement('style');
  st.textContent = '#wldMini{position:fixed;right:12px;top:150px;z-index:40;width:180px;height:180px;border-radius:50%;border:2px solid #6a5434;box-shadow:0 0 18px #000c;background:#000;pointer-events:none}#wldMini[hidden]{display:none}' +
    '@media (max-width:620px),(max-height:520px){#wldMini{width:112px;height:112px;top:120px;right:8px}#trvHud{font-size:10.5px;top:80px;padding:3px 7px;max-width:calc(100vw - 20px)}#trvHud button{font-size:10px;padding:2px 6px}#toasts{zoom:.8}}' +
    '#wldMap{position:fixed;inset:0;z-index:150;background:rgba(0,0,0,.92);display:flex;flex-direction:column;align-items:center;justify-content:center}#wldMap[hidden]{display:none}#wldMap canvas{max-width:96vw;max-height:80vh;border:1px solid #4a3a28;border-radius:10px;background:#000}#wldMap .wl{color:#e8d6a8;font:600 13px var(--font-body);margin:8px;text-align:center}#wldMap button{margin-top:6px}';
  document.head.appendChild(st);
  var mini = document.createElement('canvas'); mini.id = 'wldMini'; mini.width = mini.height = 180; mini.hidden = true; document.body.appendChild(mini);
  var mx = mini.getContext('2d');
  var big = document.createElement('div'); big.id = 'wldMap'; big.hidden = true;
  big.innerHTML = '<div class="wl">🗺 Карта мира · открывается по мере хода · <span id="wldLeg"></span></div><canvas width="900" height="900"></canvas><button type="button" class="btn go" id="wldClose">Закрыть (M)</button>';
  document.body.appendChild(big);
  var bc = big.querySelector('canvas'), bx = bc.getContext('2d');
  function regCol(wx, wz) { var r = regionAt(wx, wz); return ['#5a6a3a', '#4a6a4a', '#6a5a3a', '#3a5a6a', '#5a3a6a', '#7a8a9a', '#4a5a4e', '#6a4a6a', '#6a6a3a', '#5a4a3a', '#2a2a4a', '#6a2a1a'][r % 12]; }
  function drawWorld(ctx, S2, cxw, czw, scale, rot) {
    ctx.save(); ctx.clearRect(0, 0, S2, S2); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, S2, S2);
    ctx.translate(S2 / 2, S2 / 2); if (rot) ctx.rotate(theta); ctx.scale(scale, scale); ctx.translate(-cxw, -czw);
    var vr = S2 / scale * 0.75, x0 = Math.floor((cxw - vr) / EX), x1 = Math.floor((cxw + vr) / EX), z0 = Math.floor((czw - vr) / EX), z1 = Math.floor((czw + vr) / EX);
    for (var cz = z0; cz <= z1; cz++) for (var cx = x0; cx <= x1; cx++) if (TV.ex[cx + ',' + cz]) { ctx.fillStyle = regCol(cx * EX, cz * EX); ctx.fillRect(cx * EX - 0.3, cz * EX - 0.3, EX + 0.6, EX + 0.6); }
    ctx.strokeStyle = '#ffcf6a'; ctx.lineWidth = 2 / scale; ctx.beginPath(); ctx.arc(0, 0, 4, 0, 6.283); ctx.stroke();
    var lr0x = Math.floor((cxw - vr) / LC), lr1x = Math.floor((cxw + vr) / LC), lr0z = Math.floor((czw - vr) / LC), lr1z = Math.floor((czw + vr) / LC);
    for (var lz = lr0z; lz <= lr1z; lz++) for (var lx = lr0x; lx <= lr1x; lx++) { var L = lairAt(lx, lz); if (!L || !TV.ex[Math.floor(L.wx / EX) + ',' + Math.floor(L.wz / EX)]) continue; ctx.fillStyle = TV.lr[L.key] ? '#8fd08a' : danger(L.lvl)[1]; ctx.beginPath(); ctx.arc(L.wx, L.wz, 5 / scale * 2, 0, 6.283); ctx.fill(); }
    if (LV && LV.world) for (var i = 0; i < goblins.length; i++) { var g = goblins[i]; if (g.dead || !TV.ex[Math.floor((g.x + TV.ox) / EX) + ',' + Math.floor((g.z + TV.oz) / EX)]) continue; ctx.fillStyle = g.boss ? '#ff4a2a' : '#e0453a'; ctx.beginPath(); ctx.arc(g.x + TV.ox, g.z + TV.oz, (g.boss ? 3 : 1.6) / scale * 1.6, 0, 6.283); ctx.fill(); }
    var px = player.x + TV.ox, pz = player.z + TV.oz; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(px, pz, 3.2 / scale * 1.6, 0, 6.283); ctx.fill();
    ctx.restore();
  }
  function openMap(on) { WLD.mapOpen = on; big.hidden = !on; if (on) { WLD.mapSeen = true; S.paused = true; drawBig(); } else S.paused = false; }
  function drawBig() { var px = player.x + TV.ox, pz = player.z + TV.oz, ext = 120; for (var k in TV.ex) { var p = k.split(','); ext = Math.max(ext, Math.abs(+p[0] * EX - px) + 20, Math.abs(+p[1] * EX - pz) + 20); } drawWorld(bx, 900, px, pz, Math.min(6, 900 / (ext * 2)), false); $('wldLeg').textContent = '⭐ старт · белая точка: ты · кружки: логова · рекорд ' + Math.round(TV.best) + ' м'; }
  $('wldClose').addEventListener('click', function () { openMap(false); });
  document.addEventListener('keydown', function (e) { if (!LV || !LV.world) return; if ((e.key === 'm' || e.key === 'M' || e.key === 'ь' || e.key === 'Ь') && !(e.target && /INPUT|TEXTAREA/.test(e.target.tagName))) { openMap(!WLD.mapOpen); } });

  /* ===== строка состояния ===== */
  var hud = document.createElement('div'); hud.id = 'trvHud'; document.body.appendChild(hud);
  hud.addEventListener('click', function (e) { if (e.target.closest('[data-wm]')) openMap(true); });
  var lastHud = '';
  function hudTick() {
    var on = !!(LV && LV.world); hud.style.display = on ? '' : 'none'; mini.hidden = !on; var qm = $('qmini'); if (qm) qm.style.display = on ? 'none' : '';
    if (!on) return;
    var wx = player.x + TV.ox, wz = player.z + TV.oz, lv = lvAt(wx, wz), dg = danger(lv);
    var h = '🧭 ' + Math.round(Math.hypot(wx, wz)) + ' м от начала · <span style="color:' + dg[1] + '">враги ур. ' + lv + '</span> · 🏆 ' + Math.round(TV.best) + ' м <button type="button" id="wldMapBtn" data-wm="1">🗺 Карта (M)</button>';
    if (h !== lastHud) { hud.innerHTML = h; lastHud = h; }
    drawWorld(mx, 180, wx, wz, 1.6, true);
    try {
      var qb = $('questBox'), sp = qb.querySelectorAll('span'), nl = 0; for (var k2 in TV.lr) nl++;
      sp[0].textContent = 'Режим'; $('depthN').textContent = 'Путешествие';
      $('enemyLv').textContent = 'ур. ' + lv; sp[3].textContent = 'Логов очищено'; $('campsN').textContent = String(nl);
      var ln = window.__wld.lairNear(); $('nextSlot').textContent = ln ? 'Логово «' + ln.name + '» · ' + Math.round(Math.hypot(ln.lx - player.x, ln.lz - player.z)) + ' м' : 'Иди дальше, ищи логова';
    } catch (e) {}
  }

  /* ===== главный цикл режима ===== */
  setInterval(function () {
    try {
      if (WLD.on && window.tutIsDone && !window.tutIsDone() && LV && LV.world && !transitioning) { WLD.on = false; startLevel(1, false); hudTick(); return; }
      if (!WLD.on) { if (window.tutIsDone && window.tutIsDone() && LV && !LV.arena && !transitioning) startWorld(); else { hudTick(); return; } }
      if (!LV || !LV.world || transitioning) { hudTick(); return; }
      if (Math.abs(player.x) > REC || Math.abs(player.z) > REC) recenter();
      exploreTick(); cellsTick(); lairsTick(); hudTick();
      if ((saveT += 1) > 15) { saveT = 0; saveTV(); }
    } catch (e) { if (!WLD.err) { WLD.err = String(e); console.warn('world', e); } }
  }, 150);
  function startWorld() {
    WLD.on = true; try { toast('🧭 <b>Путешествие начинается!</b> Одна бесконечная карта: иди куда хочешь.', '#ffd36a'); } catch (e) {}
    startLevel(1, false);
  }
  /* сразу в мир, если обучение уже пройдено */
  try { if (window.tutIsDone && window.tutIsDone()) { WLD.on = true; startLevel(1, true); } } catch (e) {}
  window.addEventListener('beforeunload', saveTV);
})();
!function(){"use strict";var e=function(){return e=Object.assign||function(e){for(var t,n=1,o=arguments.length;n<o;n++)for(var r in t=arguments[n])Object.prototype.hasOwnProperty.call(t,r)&&(e[r]=t[r]);return e},e.apply(this,arguments)};function t(e,t,n,o){return new(n||(n=Promise))((function(r,p){function i(e){try{s(o.next(e))}catch(e){p(e)}}function a(e){try{s(o.throw(e))}catch(e){p(e)}}function s(e){var t;e.done?r(e.value):(t=e.value,t instanceof n?t:new n((function(e){e(t)}))).then(i,a)}s((o=o.apply(e,t||[])).next())}))}function n(e,t){var n,o,r,p,i={label:0,sent:function(){if(1&r[0])throw r[1];return r[1]},trys:[],ops:[]};return p={next:a(0),throw:a(1),return:a(2)},"function"==typeof Symbol&&(p[Symbol.iterator]=function(){return this}),p;function a(a){return function(s){return function(a){if(n)throw new TypeError("Generator is already executing.");for(;p&&(p=0,a[0]&&(i=0)),i;)try{if(n=1,o&&(r=2&a[0]?o.return:a[0]?o.throw||((r=o.return)&&r.call(o),0):o.next)&&!(r=r.call(o,a[1])).done)return r;switch(o=0,r&&(a=[2&a[0],r.value]),a[0]){case 0:case 1:r=a;break;case 4:return i.label++,{value:a[1],done:!1};case 5:i.label++,o=a[1],a=[0];continue;case 7:a=i.ops.pop(),i.trys.pop();continue;default:if(!(r=i.trys,(r=r.length>0&&r[r.length-1])||6!==a[0]&&2!==a[0])){i=0;continue}if(3===a[0]&&(!r||a[1]>r[0]&&a[1]<r[3])){i.label=a[1];break}if(6===a[0]&&i.label<r[1]){i.label=r[1],r=a;break}if(r&&i.label<r[2]){i.label=r[2],i.ops.push(a);break}r[2]&&i.ops.pop(),i.trys.pop();continue}a=t.call(e,i)}catch(e){a=[6,e],o=0}finally{n=r=0}if(5&a[0])throw a[1];return{value:a[0]?a[1]:void 0,done:!0}}([a,s])}}}function o(e,t,n){if(n||2===arguments.length)for(var o,r=0,p=t.length;r<p;r++)!o&&r in t||(o||(o=Array.prototype.slice.call(t,0,r)),o[r]=t[r]);return e.concat(o||Array.prototype.slice.call(t))}function r(t,n,o){var r=function(e){var t={current:0,next:function(){return++this.current}},n={};return{add:function(o,r){var p=null!=r?r:"".concat(t.next(),"_").concat(e);return n[p]=o,p},resolve:function(e,t,o){var r=n[e];r&&(o(t)?r.resolve(t):r.reject(t),n[e]=null)}}}(o);return n((function(e){if(e.detail&&e.detail.data&&"object"==typeof e.detail.data&&"request_id"in e.detail.data){var t=e.detail.data,n=t.request_id,o=function(e,t){var n={};for(var o in e)Object.prototype.hasOwnProperty.call(e,o)&&t.indexOf(o)<0&&(n[o]=e[o]);if(null!=e&&"function"==typeof Object.getOwnPropertySymbols){var r=0;for(o=Object.getOwnPropertySymbols(e);r<o.length;r++)t.indexOf(o[r])<0&&Object.prototype.propertyIsEnumerable.call(e,o[r])&&(n[o[r]]=e[o[r]])}return n}(t,["request_id"]);n&&r.resolve(n,o,(function(e){return!("error_type"in e)}))}})),function(n,o){return void 0===o&&(o={}),new Promise((function(p,i){var a=r.add({resolve:p,reject:i},o.request_id);t(n,e(e({},o),{request_id:a}))}))}}var p,i="undefined"!=typeof window,a=Boolean(i&&window.AndroidBridge),s=Boolean(i&&window.webkit&&window.webkit.messageHandlers&&window.webkit.messageHandlers.VKWebAppClose),u=Boolean(i&&window.ReactNativeWebView&&"function"==typeof window.ReactNativeWebView.postMessage),c=i&&!a&&!s,l=c&&/(^\?|&)vk_platform=mobile_web(&|$)/.test(location.search),d=c?"message":"VKWebAppEvent",b=o(["VKWebAppInit","VKWebAppGetCommunityAuthToken","VKWebAppAddToCommunity","VKWebAppAddToHomeScreenInfo","VKWebAppClose","VKWebAppCopyText","VKWebAppCreateHash","VKWebAppGetUserInfo","VKWebAppSetLocation","VKWebAppSendToClient","VKWebAppGetClientVersion","VKWebAppGetPhoneNumber","VKWebAppGetEmail","VKWebAppGetGroupInfo","VKWebAppGetGeodata","VKWebAppGetCommunityToken","VKWebAppGetConfig","VKWebAppGetLaunchParams","VKWebAppSetTitle","VKWebAppGetAuthToken","VKWebAppCallAPIMethod","VKWebAppJoinGroup","VKWebAppLeaveGroup","VKWebAppAllowMessagesFromGroup","VKWebAppDenyNotifications","VKWebAppAllowNotifications","VKWebAppOpenPayForm","VKWebAppOpenApp","VKWebAppShare","VKWebAppShowWallPostBox","VKWebAppScroll","VKWebAppShowOrderBox","VKWebAppShowLeaderBoardBox","VKWebAppShowInviteBox","VKWebAppShowRequestBox","VKWebAppAddToFavorites","VKWebAppShowStoryBox","VKWebAppStorageGet","VKWebAppStorageGetKeys","VKWebAppStorageSet","VKWebAppFlashGetInfo","VKWebAppSubscribeStoryApp","VKWebAppOpenWallPost","VKWebAppCheckAllowedScopes","VKWebAppCheckBannerAd","VKWebAppHideBannerAd","VKWebAppShowBannerAd","VKWebAppCheckNativeAds","VKWebAppShowNativeAds","VKWebAppRetargetingPixel","VKWebAppConversionHit","VKWebAppShowSubscriptionBox","VKWebAppCheckSurvey","VKWebAppShowSurvey","VKWebAppScrollTop","VKWebAppScrollTopStart","VKWebAppScrollTopStop","VKWebAppShowSlidesSheet","VKWebAppTranslate","VKWebAppRecommend","VKWebAppAddToProfile","VKWebAppGetFriends"],c&&!l?["VKWebAppResizeWindow","VKWebAppAddToMenu","VKWebAppShowInstallPushBox","VKWebAppShowCommunityWidgetPreviewBox","VKWebAppCallStart","VKWebAppCallJoin","VKWebAppCallGetStatus"]:["VKWebAppShowImages"],!0),f=i?window.AndroidBridge:void 0,A=s?window.webkit.messageHandlers:void 0,w=c?parent:void 0;var W,V,K,S,h,v,y,m,E,g;!function(e){e.REWARD="reward",e.INTERSTITIAL="interstitial"}(W||(W={})),function(e){e.RESIZE="resize",e.OVERLAY="overlay"}(V||(V={})),function(e){e.TOP="top",e.BOTTOM="bottom"}(K||(K={})),function(e){e.LEFT="left",e.RIGHT="right",e.CENTER="center"}(S||(S={})),function(e){e.COMPACT="compact",e.REGULAR="regular"}(h||(h={})),function(e){e.HORIZONTAL="horizontal",e.VERTICAL="vertical"}(v||(v={})),function(e){e.CAMERA="camera",e.LOCATION="location",e.PHOTO="photo"}(y||(y={})),function(e){e.RU="ru",e.UK="uk",e.UA="ua",e.EN="en",e.BE="be",e.KZ="kz",e.PT="pt",e.ES="es"}(m||(m={})),function(e){e.ADMIN="admin",e.EDITOR="editor",e.MEMBER="member",e.MODER="moder",e.NONE="none"}(E||(E={})),function(e){e.DESKTOP_WEB="desktop_web",e.DESKTOP_WEB_MESSENGER="desktop_web_messenger",e.DESKTOP_APP_MESSENGER="desktop_app_messenger",e.MOBILE_WEB="mobile_web",e.MOBILE_ANDROID="mobile_android",e.MOBILE_ANDROID_MESSENGER="mobile_android_messenger",e.MOBILE_IPHONE="mobile_iphone",e.MOBILE_IPHONE_MESSENGER="mobile_iphone_messenger",e.MOBILE_IPAD="mobile_ipad"}(g||(g={}));var O=function(e){var i=void 0,l=[],W=Math.random().toString(36).substring(2,5);function V(e){l.push(e)}function K(e){return a?!(!f||"function"!=typeof f[e]):s?!(!A||!A[e]||"function"!=typeof A[e].postMessage):!!c&&b.includes(e)}function S(){return s||a}function h(){return c&&window.parent!==window}function v(){return S()||h()}function y(e){if(s||a)return o([],l,!0).map((function(t){return t.call(null,e)}));var t=null==e?void 0:e.data;if(c&&t){if(u&&"string"==typeof t)try{t=JSON.parse(t)}catch(e){}var n=t.type,r=t.data,p=t.frameId;n&&("VKWebAppSettings"!==n?o([],l,!0).map((function(e){return e({detail:{type:n,data:r}})})):i=p)}}u&&/(android)/i.test(navigator.userAgent)?document.addEventListener(d,y):"undefined"!=typeof window&&"addEventListener"in window&&window.addEventListener(d,y);var m=r((function(t,n){f&&f[t]?f[t](JSON.stringify(n)):A&&A[t]&&"function"==typeof A[t].postMessage?A[t].postMessage(n):u?window.ReactNativeWebView.postMessage(JSON.stringify({handler:t,params:n})):w&&"function"==typeof w.postMessage&&w.postMessage({handler:t,params:n,type:"vk-connect",webFrameId:i,connectVersion:e},"*")}),V,W);return V((function(e){if(e.detail&&"SetSupportedHandlers"===e.detail.type)p=new Set(e.detail.data.supportedHandlers)})),{send:m,sendPromise:m,subscribe:V,unsubscribe:function(e){var t=l.indexOf(e);t>-1&&l.splice(t,1)},supports:function(e){return console.warn("bridge.supports method is deprecated. Use bridge.supportsAsync instead."),K(e)},supportsAsync:function(e){return t(this,void 0,void 0,(function(){var t;return n(this,(function(n){switch(n.label){case 0:if(a||s)return[2,K(e)];if(p)return[2,p.has(e)];n.label=1;case 1:return n.trys.push([1,3,,4]),[4,m("SetSupportedHandlers")];case 2:return t=n.sent(),p=new Set(t.supportedHandlers),[3,4];case 3:return n.sent(),p=new Set(["VKWebAppInit"]),[3,4];case 4:return[2,p.has(e)]}}))}))},isWebView:S,isIframe:h,isEmbedded:v,isStandalone:function(){return!v()}}}("2.15.11");window.vkBridge=window.vkConnect=O}();
//# sourceMappingURL=browser.min.js.map


// ===== ads =====
// Реклама ВКонтакте. Проверяйте запуск и вне ВК.
/* ===== Реклама ВК (только внутри ВКонтакте): за награду и изредка между уровнями ===== */
(function () {
  var q = location.search + location.hash, IN_VK = /vk_app_id=|vk_platform=/.test(q);
  window.IN_VK = IN_VK;
  if (!IN_VK || !window.vkBridge) return;
  var B = window.vkBridge, busy = false, lastInter = Date.now(), chestT = 0, CHEST_CD = 10 * 60 * 1000;
  try { B.send('VKWebAppInit'); } catch (e) {}
  try { localStorage.setItem('sunset-autofs', '0'); var af = document.getElementById('wAutoFs'); if (af) af.checked = false; } catch (e) {}
  var READY = { reward: false, interstitial: false }, lastErr = '';
  function why(e) { try { var d = e && (e.error_data || e.data || e); return d ? (d.error_reason || d.error_msg || d.reason || JSON.stringify(d).slice(0, 120)) : ''; } catch (x) { return ''; } }
  function pre(fmt) { try { B.send('VKWebAppCheckNativeAds', { ad_format: fmt }).then(function (d) { READY[fmt] = !!(d && d.result); }).catch(function (e) { READY[fmt] = false; lastErr = why(e); }); } catch (e) {} }
  setInterval(function () { if (!READY.reward) pre('reward'); if (!READY.interstitial) pre('interstitial'); }, 45000);
  pre('reward'); pre('interstitial');
  function mute(on) { try { if (actx) { if (on) actx.suspend(); else actx.resume(); } } catch (e) {} }
  function show(fmt, ok, fail) {
    if (busy) return; busy = true; var was = S.paused; S.paused = true; mute(true);
    var done = function (r) { busy = false; S.paused = was; mute(false); pre(fmt); if (r) ok && ok(); else fail && fail(); if(fs&&window.__offerFullscreenReturn)window.__offerFullscreenReturn(); };
    READY[fmt] = false;
    var go = function () { try { B.send('VKWebAppShowNativeAds', { ad_format: fmt }).then(function (d) { done(!!(d && d.result)); }).catch(function (e) { lastErr = why(e); done(false); }); } catch (e) { done(false); } };
    var fs = document.fullscreenElement || document.webkitFullscreenElement;
    if (fs) { try { var pr = (document.exitFullscreen || document.webkitExitFullscreen).call(document); if (pr && pr.then) pr.then(function () { setTimeout(go, 250); }, function () { go(); }); else setTimeout(go, 300); } catch (e) { go(); } }
    else go();
  }
  var st = document.createElement('style');
  st.textContent = '.vkad{padding:9px 16px;border-radius:12px;font:700 14px var(--font-body);cursor:pointer;border:1px solid #6aa0ff;background:rgba(20,30,60,.94);color:#e8f0ff;box-shadow:0 4px 18px #000a}#vkBoss{position:fixed;left:50%;bottom:250px;transform:translateX(-50%);z-index:46}#vkBoss[hidden],#vkChest[hidden]{display:none}#vkChest{position:fixed;right:10px;bottom:250px;z-index:44;font-size:12.5px;padding:7px 11px}#death .vkad{margin-top:12px;pointer-events:auto}';
  document.head.appendChild(st);
  window.__sunsetRewardAd = function (onReward) { if (!READY.reward || busy) { noAd(); return; } show('reward', function () { if (onReward) onReward(); }, noAd); };
  var noAdT = 0; function noAd() { if (Date.now() - noAdT < 4000) return; noAdT = Date.now(); toast('Реклама сейчас недоступна, попробуй позже' + (lastErr ? ' <small style="opacity:.7">(' + String(lastErr).replace(/[<>]/g, '') + ')</small>' : ''), '#ffb0a0'); }

  /* 1) воскреснуть на месте */
  var db = document.createElement('button'); db.type = 'button'; db.className = 'vkad'; db.textContent = '📺 Воскреснуть здесь (реклама)'; $('death').appendChild(db);
  db.addEventListener('click', function () {
    if (!S.dead) return; var keep = S.deadT; S.deadT = 999;
    show('reward', function () { S.dead = false; $('death').hidden = true; derive(); S.hp = S.maxHp; S.mp = S.maxMp; toast('📺 Спасибо! Ты воскрес на месте', '#9ad8ff'); }, function () { S.deadT = Math.max(1, keep); noAd(); });
  });

  /* 2) ×2 добыча с босса */
  var bb = document.createElement('button'); bb.type = 'button'; bb.id = 'vkBoss'; bb.className = 'vkad'; bb.hidden = true; document.body.appendChild(bb);
  var bossT = null, bossG = null;
  var _kg = killGoblin;
  killGoblin = function (g) {
    _kg(g);
    if ((g.lvlBoss || g.lairK || g.dragon) && !(LV && LV.arena)) {
      bossG = { x: g.x, y: g.y, z: g.z, lvl: g.lvl, dropI: g.dropI }; bb.textContent = '📺 ×2 добыча с босса (реклама)'; bb.hidden = false;
      clearTimeout(bossT); bossT = setTimeout(function () { bb.hidden = true; }, 20000);
    }
  };
  bb.addEventListener('click', function () {
    var g = bossG; if (!g) return; bb.hidden = true;
    show('reward', function () { try { for (var i = 0; i < 4; i++) dropItem({ x: player.x, y: player.y, z: player.z, lvl: g.lvl, dropI: g.dropI || 0 }, 3, 0.2 + i * 0.15); spawnGoldDrop(player.x, player.z, 30 + 20 * (g.lvl || 1)); toast('📺 Двойная добыча!', '#9ad8ff'); } catch (e) {} }, noAd);
  });

  /* 3) сундук за рекламу раз в 10 минут */
  var cb = document.createElement('button'); cb.type = 'button'; cb.id = 'vkChest'; cb.className = 'vkad'; cb.hidden = true; cb.textContent = '🎁 Сундук за рекламу'; document.body.appendChild(cb);
  try { chestT = +localStorage.getItem('sunset-vkchest') || 0; } catch (e) {}
  cb.addEventListener('click', function () {
    show('reward', function () { chestT = Date.now(); try { localStorage.setItem('sunset-vkchest', String(chestT)); } catch (e) {} try { for (var i = 0; i < 3; i++) dropItem({ x: player.x, y: player.y, z: player.z, lvl: S.level, dropI: 0 }, 2.5, 0.2 + i * 0.15); spawnGoldDrop(player.x, player.z, 40 + 15 * S.level); toast('🎁 Сундук открыт!', '#9ad8ff'); } catch (e) {} }, noAd);
  });
  setInterval(function () { var w = $('welcome'), c = $('create'); cb.hidden = !(READY.reward && Date.now() - chestT > CHEST_CD && LV && !LV.arena && !S.dead && w && w.hidden && c && c.hidden && (S.level || 1) >= 3); }, 1000);

  /* 4) Межстраничная реклама только вне полного экрана: иначе браузер принудительно сворачивает игру. */
  var _sl = startLevel;
  startLevel = function (d, instant) {
    var r = _sl(d, instant);
    if (!instant && !document.fullscreenElement && !document.webkitFullscreenElement && Date.now() - lastInter > 5 * 60 * 1000 && (S.level || 1) >= 5) {
      setTimeout(function () { if (!document.fullscreenElement && !document.webkitFullscreenElement) { lastInter = Date.now(); show('interstitial'); } }, 900);
    }
    return r;
  };
})();

})();
