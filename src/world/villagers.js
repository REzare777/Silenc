/**
 * ============================================================================
 *  ЖИТЕЛИ ДЕРЕВНИ: МАРТА, ОЛЕГ, АНЯ
 * ============================================================================
 *
 *  Три новых человека на улице. Модели собраны из примитивов — так же,
 *  как бармен и кузнец, — но параметризованы: один конструктор делает
 *  троих разных людей, и разница видна не только в цвете:
 *
 *   * **Марта** — вдова и травница: платок, длинная юбка, корзинка в руке;
 *   * **Олег** — писарь: кафтан до пят, сумка через плечо, перо за ухом;
 *   * **Аня** — девочка: косички, короткое платье, и она вдвое ниже взрослых.
 *
 *  Модель умеет то же, что и прочие персонажи: шагать, дышать, моргать
 *  и поворачивать голову к игроку.
 *
 *  @module world/villagers
 */

import * as THREE from 'three';
import { sphere, cone, cyl, box } from './geo.js';

/**
 * Материал персонажа.
 *
 * @param {number} color цвет
 * @param {object} [opts] добавка к параметрам материала
 * @returns {THREE.MeshStandardMaterial}
 */
function mat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.02, ...opts });
}

/**
 * Меш с тенью.
 *
 * @param {THREE.BufferGeometry} geo геометрия
 * @param {THREE.Material} material материал
 * @param {number} [x] смещение X
 * @param {number} [y] смещение Y
 * @param {number} [z] смещение Z
 * @returns {THREE.Mesh}
 */
function mesh(geo, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/**
 * Полусфера (шапка волос, платок, колпак).
 *
 * @param {number} r радиус
 * @param {number} phi доля по высоте
 * @param {number} y высота центра
 * @returns {THREE.Mesh}
 */
function cap(r, phi, y, material) {
  const g = new THREE.SphereGeometry(r, 12, 8, 0, Math.PI * 2, 0, Math.PI * phi);
  return mesh(g, material, 0, y, 0);
}

/**
 * Собрать модель жителя.
 *
 * @param {object} spec описание внешности:
 *   - `scale` — общий размер (Аня ниже взрослых);
 *   - `hat` — 'scarf' | 'cap' | 'hood' | null;
 *   - `skirt`, `cloak`, `apron`, `basket`, `satchel`, `braids`, `bun`, `beard`;
 *   - цвета: `skin`, `hair`, `cloth`, `legs`, `boots`, `accent`, `hatColor`.
 * @returns {{group: THREE.Group, update: Function}} модель
 */
export function villager(spec = {}) {
  const s = withDefaults(spec);

  const M = {
    skin: mat(s.skin),
    skinShade: mat(s.skinShade),
    hair: mat(s.hair),
    cloth: mat(s.cloth),
    clothShade: mat(s.clothShade),
    legs: mat(s.legs),
    boots: mat(s.boots),
    accent: mat(s.accent),
    hat: mat(s.hatColor),
    dark: mat(0x231b15),
  };

  const root = new THREE.Group();
  root.name = spec.name || 'villager';
  root.scale.setScalar(s.scale);

  /* ---------------- таз и ноги ---------------- */
  const hips = new THREE.Group();
  hips.position.y = 0.86;
  root.add(hips);
  hips.add(mesh(box(0.32, 0.2, 0.24), M.legs, 0, 0.02, 0));

  // юбка: широкая книзу, ног почти не видно
  if (s.skirt) {
    hips.add(mesh(cyl(0.19, 0.33, 0.6, 14), M.clothShade, 0, -0.26, 0));
  }

  const legs = [];
  for (const sx of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(sx * 0.11, 0, 0);
    hips.add(leg);
    leg.add(mesh(cyl(0.1, 0.09, 0.4, 8), M.legs, 0, -0.2, 0));
    const knee = new THREE.Group();
    knee.position.set(0, -0.4, 0);
    leg.add(knee);
    knee.add(mesh(cyl(0.088, 0.072, 0.36, 8), M.legs, 0, -0.18, 0));
    const boot = new THREE.Group();
    boot.position.set(0, -0.38, 0);
    knee.add(boot);
    boot.add(mesh(cyl(0.092, 0.088, 0.18, 8), M.boots, 0, 0.05, 0));
    boot.add(mesh(box(0.11, 0.05, 0.2), M.boots, 0, -0.06, 0.03));
    leg.userData.knee = knee;
    leg.userData.boot = boot;
    legs.push(leg);
  }

  /* ---------------- корпус ---------------- */
  const torso = new THREE.Group();
  torso.position.y = 0.1;
  hips.add(torso);
  const chest = mesh(box(0.32, 0.42, 0.21), M.cloth, 0, 0.21, 0);
  torso.add(chest);

  // плащ или шаль: конус на плечах
  if (s.cloak) {
    const c = mesh(cone(0.25, 0.4, 12), M.accent, 0, 0.19, 0);
    c.rotation.x = Math.PI;
    torso.add(c);
    // воротник
    torso.add(mesh(cyl(0.13, 0.15, 0.07, 10), M.accent, 0, 0.44, 0));
  }
  // фартук
  if (s.apron) {
    torso.add(mesh(box(0.22, 0.34, 0.03), M.clothShade, 0, 0.14, 0.115));
  }
  // сумка через плечо
  if (s.satchel) {
    const strap = mesh(box(0.05, 0.46, 0.03), M.accent, 0.06, 0.26, 0.11);
    strap.rotation.z = 0.5;
    torso.add(strap);
    torso.add(mesh(box(0.16, 0.13, 0.08), M.accent, -0.19, 0.08, 0.02));
  }

  /* ---------------- руки ---------------- */
  const arms = [];
  for (const sx of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(sx * 0.19, 0.36, 0);
    torso.add(arm);
    arm.add(mesh(cyl(0.055, 0.05, 0.3, 8), M.cloth, 0, -0.15, 0));
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.3, 0);
    arm.add(elbow);
    elbow.add(mesh(cyl(0.048, 0.042, 0.28, 8), M.skin, 0, -0.14, 0));
    const hand = new THREE.Group();
    hand.position.set(0, -0.28, 0);
    elbow.add(hand);
    hand.add(mesh(sphere(0.055, 8, 6), M.skin, 0, -0.03, 0));
    arm.userData.elbow = elbow;
    arm.userData.hand = hand;
    arms.push(arm);
  }

  /* ---------------- голова ---------------- */
  const head = new THREE.Group();
  head.position.set(0, 0.54, 0);
  torso.add(head);
  head.add(mesh(cyl(0.07, 0.08, 0.1, 8), M.skinShade, 0, -0.02, 0));
  head.add(mesh(sphere(0.185, 12, 10), M.skin, 0, 0.12, 0));

  // глаза
  for (const sx of [-1, 1]) {
    head.add(mesh(sphere(0.032, 8, 6), M.dark, sx * 0.063, 0.145, 0.176));
  }
  // нос
  const nose = mesh(cone(0.032, 0.08, 6), M.skinShade, 0, 0.1, 0.168);
  nose.rotation.x = Math.PI / 2;
  head.add(nose);
  // рот
  head.add(mesh(box(0.07, 0.014, 0.012), M.skinShade, 0, 0.055, 0.178));

  /* ---------------- волосы и головные уборы ---------------- */
  if (s.hat === 'scarf') {
    // платок: купол и завязка сзади. Платок не закрывает лицо:
    // его край проходит чуть выше глаз.
    head.add(cap(0.192, 0.42, 0.12, M.hat));
    const knot = mesh(cone(0.1, 0.2, 8), M.hat, 0, -0.01, -0.17);
    knot.rotation.x = -0.55;
    head.add(knot);
  } else if (s.hat === 'cap') {
    head.add(cap(0.193, 0.42, 0.12, M.hat));
    head.add(mesh(box(0.24, 0.025, 0.15), M.hat, 0, 0.15, 0.15));
  } else if (s.hat === 'hood') {
    const h = mesh(sphere(0.215, 12, 10), M.accent, 0, 0.1, -0.02);
    head.add(h);
  } else {
    head.add(cap(0.192, 0.45, 0.12, M.hair));
    if (s.bun) {
      head.add(mesh(sphere(0.08, 8, 6), M.hair, 0, 0.19, -0.14));
    }
    if (s.braids) {
      for (const sx of [-1, 1]) {
        const b = mesh(cyl(0.045, 0.028, 0.26, 6), M.hair, sx * 0.165, 0.0, 0.02);
        b.rotation.z = sx * 0.14;
        head.add(b);
      }
    }
  }
  if (s.beard) {
    head.add(mesh(cone(0.13, 0.16, 8), M.hair, 0, 0.02, 0.07));
  }

  /* ---------------- корзинка в руке ---------------- */
  if (s.basket) {
    const b = new THREE.Group();
    b.position.set(0, -0.06, 0);
    arms[0].userData.hand.add(b);
    b.add(mesh(cyl(0.11, 0.085, 0.16, 10), M.clothShade, 0, 0, 0));
    b.add(mesh(cyl(0.115, 0.115, 0.02, 10), M.accent, 0, 0.08, 0));
    const handle = mesh(new THREE.TorusGeometry(0.09, 0.012, 6, 12, Math.PI), M.clothShade, 0, 0.08, 0);
    handle.rotation.y = Math.PI / 2;
    b.add(handle);
  }

  /* ================================================================
   *  АНИМАЦИЯ
   * ================================================================ */
  let phase = 0;
  let breath = 0;
  let blinkTimer = 1.6 + Math.random() * 3;
  let blink = 0;

  /**
   * Анимация персонажа.
   *
   * @param {number} dt кадр в секундах
   * @param {number} t мировое время
   * @param {object} st состояние: { speed, moving, talking, lookYaw }
   */
  function update(dt, t, st = {}) {
    const moving = !!st.moving;
    const speed = st.speed || 0;
    const talking = !!st.talking;

    if (moving) phase += dt * (5.2 + speed * 1.6);
    breath += dt;

    const sw = moving ? Math.min(1, speed / 0.9) : 0;
    const sn = Math.sin(phase);
    const cs = Math.cos(phase);

    /* ноги */
    legs[0].rotation.x = sn * 0.5 * sw;
    legs[1].rotation.x = -sn * 0.5 * sw;
    legs[0].userData.knee.rotation.x = Math.max(0, -sn) * 0.7 * sw;
    legs[1].userData.knee.rotation.x = Math.max(0, sn) * 0.7 * sw;
    legs[0].userData.boot.rotation.x = -legs[0].rotation.x - legs[0].userData.knee.rotation.x;
    legs[1].userData.boot.rotation.x = -legs[1].rotation.x - legs[1].userData.knee.rotation.x;

    /* корпус */
    hips.position.y = 0.86 + (moving ? Math.abs(cs) * 0.025 * sw : Math.sin(breath * 1.4) * 0.005);
    chest.scale.set(1, 1 + Math.sin(breath * 1.7) * 0.015, 1);
    torso.rotation.z = moving ? sn * 0.03 * sw : 0;
    torso.rotation.x = talking ? 0.04 + Math.sin(t * 1.8) * 0.012 : (moving ? 0.03 * sw : 0);

    /* руки */
    const swing = moving ? -sn * 0.32 * sw : 0;
    arms[0].rotation.x = swing;
    arms[0].rotation.z = 0.06;
    arms[0].userData.elbow.rotation.x = -0.18;
    arms[1].rotation.x = swing - 0.08;
    arms[1].rotation.z = -0.05;
    arms[1].userData.elbow.rotation.x = -0.3;
    if (talking) {
      arms[1].rotation.x = -0.35 + Math.sin(t * 2.4) * 0.2;
      arms[1].rotation.z = -0.16;
      arms[1].userData.elbow.rotation.x = -0.75 + Math.sin(t * 2.4) * 0.14;
      arms[0].rotation.x = swing + Math.sin(t * 2.8) * 0.14;
    }

    /* моргание */
    blinkTimer -= dt;
    if (blinkTimer <= 0) { blinkTimer = 2.6 + Math.random() * 4; blink = 0.14; }
    if (blink > 0) {
      blink -= dt;
      const k = Math.min(1, blink / 0.07);
      for (const sx of [-1, 1]) {
        const e = head.children[2 + (sx > 0 ? 1 : 0)];
        if (e) e.scale.y = 0.25 + k * 0.75;
      }
    } else {
      for (const sx of [-1, 1]) {
        const e = head.children[2 + (sx > 0 ? 1 : 0)];
        if (e) e.scale.y = 1;
      }
    }

    /* голова */
    head.rotation.y = st.lookYaw || 0;
    head.rotation.x = talking ? Math.sin(t * 3.2) * 0.045 : (moving ? -0.025 * sw : 0);
    head.rotation.z = talking ? Math.sin(t * 1.4) * 0.03 : 0;
  }

  return { group: root, update };
}

/* ------------------------------------------------------------------
 *  Описания жителей
 * ------------------------------------------------------------------ */

/**
 * Значения по умолчанию для внешности.
 *
 * @type {object}
 */
const DEFAULTS = {
  scale: 1,
  skin: 0xd9a97c,
  skinShade: 0xb5855b,
  hair: 0x46301c,
  cloth: 0x8d7c5b,
  clothShade: 0x665838,
  legs: 0x4b4135,
  boots: 0x2a211a,
  accent: 0x7d3b32,
  hatColor: 0x8c4a3c,
  hat: null,
  skirt: false,
  cloak: false,
  apron: false,
  basket: false,
  satchel: false,
  braids: false,
  bun: false,
  beard: false,
};

/**
 * Дописать значения по умолчанию.
 *
 * @param {object} spec описание
 * @returns {object} полное описание
 */
function withDefaults(spec) {
  return Object.assign({}, DEFAULTS, spec || {});
}

/**
 * Описания трёх деревенских жителей.
 *
 * Ими пользуются и модель, и портрет в диалоге — поэтому внешность
 * у них одна и та же.
 *
 * @type {Record<string, object>}
 */
export const VILLAGER_SPECS = {
  /* вдова и травница: платок, юбка, корзинка */
  marta: {
    name: 'Марта',
    scale: 0.97,
    skin: 0xd9a97c,
    skinShade: 0xb5855b,
    hair: 0x9a9184,
    cloth: 0x7d6a52,
    clothShade: 0x5b4d3b,
    legs: 0x453b30,
    boots: 0x2a211a,
    accent: 0x8c4a3c,
    hatColor: 0x9a5546,
    hat: 'scarf',
    skirt: true,
    apron: true,
    basket: true,
  },
  /* писарь: кафтан, колпак, сумка через плечо */
  oleg: {
    name: 'Олег',
    scale: 1,
    skin: 0xdfb087,
    skinShade: 0xbb8b64,
    hair: 0x3a2a1a,
    cloth: 0x6a7889,
    clothShade: 0x4d5866,
    legs: 0x453b30,
    boots: 0x241c15,
    accent: 0x8a5a33,
    hatColor: 0x6a5138,
    hat: 'cap',
    cloak: true,
    satchel: true,
  },
  /* девочка: косички, короткое платье, вдвое ниже взрослых */
  anya: {
    name: 'Аня',
    scale: 0.72,
    skin: 0xe7bd94,
    skinShade: 0xc79a72,
    hair: 0x8a5a2c,
    cloth: 0xb45a55,
    clothShade: 0x8d4340,
    legs: 0xb08a5e,
    boots: 0x4a3320,
    accent: 0xe0c07a,
    hatColor: 0xe0c07a,
    hat: null,
    braids: true,
    skirt: true,
  },
};

/**
 * Портрет жителя для окна разговора.
 *
 * Рисуется на canvas — как рыбы в инвентаре: без внешних файлов.
 *
 * @param {object} spec описание внешности (как у villager)
 * @param {number} px сторона картинки в пикселях
 * @returns {HTMLCanvasElement|null} портрет или null вне браузера
 */
export function villagerIcon(spec = {}, px = 96) {
  if (typeof document === 'undefined') return null;
  const s = withDefaults(spec);
  const size = Math.max(24, Math.round(px || 96));
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d');
  const u = size / 96;

  const hex = (v) => '#' + v.toString(16).padStart(6, '0');

  /* фон */
  const bg = c.createLinearGradient(0, 0, 0, size);
  bg.addColorStop(0, '#4a3a28');
  bg.addColorStop(1, '#1d150e');
  c.fillStyle = bg;
  c.fillRect(0, 0, size, size);
  const glow = c.createRadialGradient(size * 0.5, size * 0.24, 2, size * 0.5, size * 0.3, size * 0.72);
  glow.addColorStop(0, 'rgba(255,196,120,.26)');
  glow.addColorStop(1, 'rgba(255,196,120,0)');
  c.fillStyle = glow;
  c.fillRect(0, 0, size, size);

  /* плечи */
  c.fillStyle = hex(s.cloth);
  c.beginPath();
  c.moveTo(6 * u, size);
  c.quadraticCurveTo(14 * u, 62 * u, 48 * u, 58 * u);
  c.quadraticCurveTo(82 * u, 62 * u, 90 * u, size);
  c.closePath();
  c.fill();

  /* плащ поверх плеч */
  if (s.cloak) {
    c.fillStyle = hex(s.accent);
    c.beginPath();
    c.moveTo(18 * u, size);
    c.quadraticCurveTo(26 * u, 64 * u, 48 * u, 62 * u);
    c.quadraticCurveTo(70 * u, 64 * u, 78 * u, size);
    c.closePath();
    c.fill();
  }
  /* фартук */
  if (s.apron) {
    c.fillStyle = hex(s.clothShade);
    c.fillRect(38 * u, 72 * u, 20 * u, size - 72 * u);
  }

  /* шея */
  c.fillStyle = hex(s.skinShade);
  c.fillRect(41 * u, 50 * u, 14 * u, 12 * u);

  /* голова */
  c.fillStyle = hex(s.skin);
  c.beginPath();
  c.ellipse(48 * u, 36 * u, 18 * u, 21 * u, 0, 0, Math.PI * 2);
  c.fill();

  /* волосы, платок, колпак */
  if (s.hat === 'scarf') {
    c.fillStyle = hex(s.hatColor);
    c.beginPath();
    c.ellipse(48 * u, 32 * u, 21 * u, 20 * u, 0, Math.PI, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.moveTo(66 * u, 36 * u);
    c.quadraticCurveTo(78 * u, 42 * u, 72 * u, 60 * u);
    c.lineTo(62 * u, 46 * u);
    c.closePath();
    c.fill();
  } else if (s.hat === 'cap') {
    c.fillStyle = hex(s.hatColor);
    c.beginPath();
    c.ellipse(48 * u, 26 * u, 20 * u, 13 * u, 0, Math.PI, Math.PI * 2);
    c.fill();
    c.fillRect(30 * u, 25 * u, 36 * u, 4 * u);
  } else {
    c.fillStyle = hex(s.hair);
    c.beginPath();
    c.ellipse(48 * u, 30 * u, 19 * u, 19 * u, 0, Math.PI, Math.PI * 2);
    c.fill();
    if (s.braids) {
      for (const sx of [-1, 1]) {
        c.beginPath();
        c.ellipse(48 * u + sx * 20 * u, 42 * u, 6 * u, 12 * u, sx * 0.2, 0, Math.PI * 2);
        c.fill();
      }
    }
    if (s.bun) {
      c.beginPath();
      c.ellipse(48 * u, 16 * u, 8 * u, 7 * u, 0, 0, Math.PI * 2);
      c.fill();
    }
  }

  /* борода */
  if (s.beard) {
    c.fillStyle = hex(s.hair);
    c.beginPath();
    c.moveTo(34 * u, 44 * u);
    c.quadraticCurveTo(48 * u, 66 * u, 62 * u, 44 * u);
    c.closePath();
    c.fill();
  }

  /* глаза, нос, рот */
  c.fillStyle = '#2a2018';
  for (const sx of [-1, 1]) {
    c.beginPath();
    c.ellipse(48 * u + sx * 7 * u, 35 * u, 2.6 * u, 3.2 * u, 0, 0, Math.PI * 2);
    c.fill();
  }
  c.strokeStyle = hex(s.skinShade);
  c.lineWidth = 2 * u;
  c.beginPath();
  c.moveTo(48 * u, 40 * u);
  c.lineTo(46.5 * u, 44 * u);
  c.stroke();
  c.strokeStyle = '#7a3b32';
  c.lineWidth = 1.8 * u;
  c.beginPath();
  c.moveTo(43 * u, 49 * u);
  c.quadraticCurveTo(48 * u, 52 * u, 53 * u, 49 * u);
  c.stroke();

  return canvas;
}
