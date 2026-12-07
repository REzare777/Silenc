/**
 * ============================================================================
 *  ЯРУСЫ ПОДЗЕМЕЛЬЯ: процедурные комнаты между входом и залом Врат
 * ============================================================================
 *
 *  Подземелье разбито на пять уровней:
 *
 *      I.   Входная падь     — процедурный ярус, мелочь
 *      II.  Костяной зал     — процедурный ярус, другая мелочь
 *      III. Слизевой зал     — процедурный ярус, обычные звери
 *      IV.  Склеп големов    — процедурный ярус, крепкие звери
 *      V.   Зал Врат          — нынешнее подземелье, босс и стража
 *
 *  Первые четыре яруса строятся процедурно: каждый зал — другой формы,
 *  с другим рельефом, другими врагами и своим проёмом вниз. Генератор
 *  берёт зерно от номера яруса, поэтому один и тот же ярус всегда
 *  одинаков, а соседние — разные.
 *
 *  Сгенерированный ярус всегда МЕНЬШЕ зала Врат: это небольшая каменная
 *  камера с одним проёмом вниз, а не второе подземелье. Размеры яруса —
 *  19..26 м в ширину и 15..21 м вглубь; зал Врат занимает 30 × 70.
 *
 *  Каждый ярус отдаёт наружу всё, что нужно игре:
 *    · сцену со своим туманом и своим светом,
 *    · коллайдеры, полы и платформы,
 *    · точку входа (куда игрок попадает сверху) и точку спуска (проём вниз),
 *    · печать спуска: барьер, который падает, когда ярус зачищен,
 *    · точки для осмотра, факелы, которые можно снять,
 *    · анимацию (огни, кристаллы, пыль) и подвижный фонарь игрока.
 *
 *  @module world/dungeonLevel
 */

import * as THREE from 'three';
import { Builder, box, cyl, sphere, cone, mat } from './geo.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeGlow } from './props.js';

/* ------------------------------------------------------------------
 *  Описания ярусов
 *
 *  `kinds` — породы, которые водятся на ярусе. Это и есть «свой тип
 *  врагов» у каждого уровня: на первом ярусе гоблины с мечом и пауки,
 *  на втором — лучники, змеи и грибы, и так далее.
 * ------------------------------------------------------------------ */

export const DUNGEON_LEVELS = [
  {
    id: 'L1', num: 1, name: 'Входная падь',
    kinds: ['goblin_sword', 'spider'],
    line: 'Первый ярус — входная падь. Тесная каменная падь: гоблины с тесаком и пауки в потолке. Лестница у входа ведёт на поверхность.',
    weight: 1.0,
  },
  {
    id: 'L2', num: 2, name: 'Костяной зал',
    kinds: ['goblin_bow', 'snake', 'shroom'],
    line: 'Второй ярус — костяной зал. По стенам — старые кости: гоблины-лучники держат проход, из-под камня ползут змеи. Наверху лестница на первый ярус.',
    weight: 1.15,
  },
  {
    id: 'L3', num: 3, name: 'Слизевой зал',
    kinds: ['slime_blue', 'slime_red'],
    line: 'Третий ярус — слизевой зал. Пол вязкий от слизи: синие и красные слизни ползут от стен к стенам. Наверху лестница на второй ярус.',
    weight: 1.25,
  },
  {
    id: 'L4', num: 4, name: 'Склеп големов',
    kinds: ['golem_small', 'ghost'],
    line: 'Четвёртый ярус — склеп големов. Каменные големи и призраки: факел их не удерживает. Наверху лестница на третий ярус.',
    weight: 1.35,
  },
];

/**
 * Генератор случайных чисел (mulberry32): зерно задаёт всю форму яруса.
 *
 * @param {number} seed зерно
 * @returns {Function} функция random() — число от 0 до 1
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Собрать процедурный ярус подземелья.
 *
 * @param {object} M материалы проекта
 * @param {THREE.Texture} glowTex мягкая текстура свечения
 * @param {object} def описание яруса (см. DUNGEON_LEVELS)
 * @param {number} [seedBase] зерно мира — чтобы ярусы не совпадали
 * @returns {object} готовая локация яруса
 */
export function buildDungeonLevel(M, glowTex, def, seedBase = 1) {
  const rnd = mulberry32((seedBase * 2654435761 + def.num * 40503) >>> 0);
  const rr = (a, b) => a + (b - a) * rnd();

  const group = new THREE.Group();
  group.name = 'dungeonLevel_' + def.id;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0a1024, 0.016);
  scene.background = new THREE.Color(0x05070e);
  scene.add(group);

  /* ---------------- материалы ---------------- */
  const rock = new THREE.MeshStandardMaterial({ map: M.caveWall.map, roughness: 1.0, metalness: 0.0 });
  rock.color.setRGB(1.5, 1.46, 1.66);
  const rockDark = new THREE.MeshStandardMaterial({ map: M.caveWall.map, roughness: 1.0 });
  rockDark.color.setRGB(0.98, 0.97, 1.14);
  const rockWarm = new THREE.MeshStandardMaterial({ map: M.caveWall.map, roughness: 1.0 });
  rockWarm.color.setRGB(1.4, 1.26, 1.32);
  const floorMat = new THREE.MeshStandardMaterial({
    map: M.cave.map, color: 0x74674f, roughness: 0.97, metalness: 0.0,
    emissive: 0x3d2c1c, emissiveIntensity: 0.5,
  });
  const crystalMat = new THREE.MeshStandardMaterial({
    color: 0x14266a, emissive: 0x3a6bf0, emissiveIntensity: 0.24, roughness: 0.42,
    metalness: 0.0, flatShading: true,
  });
  const crystalViolet = new THREE.MeshStandardMaterial({
    color: 0x261c60, emissive: 0x6a46e8, emissiveIntensity: 0.22, roughness: 0.44,
    metalness: 0.0, flatShading: true,
  });
  const rotWood = new THREE.MeshStandardMaterial({ map: M.timber.map, roughness: 1.0 });
  rotWood.color.setRGB(0.4, 0.35, 0.31);
  const rotIron = new THREE.MeshStandardMaterial({ color: 0x4a443d, roughness: 0.68, metalness: 0.35 });
  const boneMat = new THREE.MeshStandardMaterial({ map: M.bone.map, color: 0xc9c0a4, roughness: 0.82 });
  const voidMat = new THREE.MeshBasicMaterial({ color: 0x04060c, side: THREE.DoubleSide });
  const torchFlame = new THREE.MeshStandardMaterial({
    color: 0xffb04a, emissive: 0xff8a28, emissiveIntensity: 3.4, roughness: 0.9,
  });
  const torchCore = new THREE.MeshStandardMaterial({
    color: 0xfff0c0, emissive: 0xffd070, emissiveIntensity: 4.2, roughness: 0.9,
  });

  const colliders = { boxes: [], circles: [] };
  const platforms = [];
  const climbs = [];
  const floors = [];
  const lights = {};
  const glowSprites = [];
  const flames = [];
  const torchLights = [];
  const torchBrackets = [];

  /* ---------------- размеры яруса ---------------- */
  const W = Math.round(rr(19, 26) * 2) / 2;      // ширина
  const D = Math.round(rr(15, 21) * 2) / 2;      // глубина
  const X0 = -W / 2, X1 = W / 2;
  const Z0 = -D / 2, Z1 = D / 2;
  const WALL_T = 0.9;
  const H = 5.4;                                 // высота стен
  const CEIL = 6.1;                              // свод
  const GAP_IN = 3.2;                            // проём входа (с юга)
  const GAP_OUT = 2.6;                           // проём спуска (на север)
  const entryX = Math.round(rr(-2.5, 2.5) * 2) / 2;
  const exitX = Math.round(rr(-3.5, 3.5) * 2) / 2;

  /* ================================================================
   *  СТЕНЫ
   * ================================================================ */
  const walls = new Builder();

  /**
   * Стена с проёмами: панели скалы + коллайдер по видимому участку.
   *
   * @param {'x'|'z'} axis вдоль какой оси лежит стена
   * @param {number} coord координата стены по другой оси
   * @param {number} from начало вдоль оси
   * @param {number} to конец вдоль оси
   * @param {number[][]} gaps проёмы [от, до]
   * @param {number} h высота
   * @param {number} base отметка пола
   */
  const wall = (axis, coord, from, to, gaps, h, base = 0) => {
    const pieces = [];
    let cur = from;
    const sorted = [...gaps].sort((a, b) => a[0] - b[0]);
    for (const [g0, g1] of sorted) {
      if (g0 > cur) pieces.push([cur, g0]);
      cur = Math.max(cur, g1);
    }
    if (cur < to) pieces.push([cur, to]);

    for (const [p0, p1] of pieces) {
      const len = p1 - p0;
      if (len < 0.2) continue;
      const n = Math.max(1, Math.round(len / 3));
      const step = len / n;
      for (let i = 0; i < n; i++) {
        const mid = p0 + step * (i + 0.5);
        const jx = axis === 'x' ? rr(-0.22, 0.22) : 0;
        const jz = axis === 'x' ? 0 : rr(-0.22, 0.22);
        const rot = rr(-0.05, 0.05);
        const key = rnd() > 0.55 ? 'rockWarm' : 'rock';
        if (axis === 'x') {
          walls.add(box(step + 0.08, h, WALL_T, 1.2), key,
            mat(mid + jx, base + h / 2, coord + jz, rot, 0, rr(-0.035, 0.035)));
        } else {
          walls.add(box(WALL_T, h, step + 0.08, 1.2), key,
            mat(coord + jx, base + h / 2, mid + jz, rot, 0, rr(-0.035, 0.035)));
        }
      }
      if (axis === 'x') {
        colliders.boxes.push({
          cx: (p0 + p1) / 2, cz: coord, hx: len / 2 + 0.1, hz: WALL_T / 2,
          ang: 0, y0: base, y1: base + h,
        });
      } else {
        colliders.boxes.push({
          cx: coord, cz: (p0 + p1) / 2, hx: WALL_T / 2, hz: len / 2 + 0.1,
          ang: 0, y0: base, y1: base + h,
        });
      }
      // карниз над стеной
      const mid = (p0 + p1) / 2;
      if (axis === 'x') {
        walls.add(box(len, 0.45, WALL_T + 0.45, 1.2), 'rockDark',
          mat(mid, base + h + 0.18, coord, 0, 0, rr(-0.03, 0.03)));
      } else {
        walls.add(box(WALL_T + 0.45, 0.45, len, 1.2), 'rockDark',
          mat(coord, base + h + 0.18, mid, 0, 0, rr(-0.03, 0.03)));
      }
    }
  };

  // южная стена — вход сверху; северная — проём вниз
  wall('x', Z0, X0, X1, [[entryX - GAP_IN / 2, entryX + GAP_IN / 2]], H);
  wall('x', Z1, X0, X1, [[exitX - GAP_OUT / 2, exitX + GAP_OUT / 2]], H);
  wall('z', X0, Z0, Z1, [], H);
  wall('z', X1, Z0, Z1, [], H);

  // стены собираем здесь: без этого в ярусе вместо камня была чёрная
  // пустота со звёздами (сборщик лежал в памяти и никогда не строился)
  group.add(walls.build({ rock, rockDark, rockWarm }, null, { name: 'levelWalls' }));

  /* ================================================================
   *  ПОЛ И СВОД
   * ================================================================ */
  {
    const g = new THREE.PlaneGeometry(W, D);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (W / 3), uv.getY(i) * (D / 3));
    uv.needsUpdate = true;
    const f = new THREE.Mesh(g, floorMat);
    f.rotation.x = -Math.PI / 2;
    f.position.set(0, 0, 0);
    f.receiveShadow = true;
    group.add(f);
    floors.push({ x0: X0, x1: X1, z0: Z0, z1: Z1, y: 0 });

    // уступ у проёма вниз: пол продолжается в нишу
    const lg = new THREE.PlaneGeometry(GAP_OUT + 0.6, 2.2);
    const luv = lg.attributes.uv;
    for (let i = 0; i < luv.count; i++) luv.setXY(i, luv.getX(i), luv.getY(i) * 0.7);
    luv.needsUpdate = true;
    const ledge = new THREE.Mesh(lg, floorMat);
    ledge.rotation.x = -Math.PI / 2;
    ledge.position.set(exitX, 0, Z1 + 1.0);
    ledge.receiveShadow = true;
    group.add(ledge);
    floors.push({ x0: exitX - GAP_OUT / 2 - 0.3, x1: exitX + GAP_OUT / 2 + 0.3, z0: Z1, z1: Z1 + 2.1, y: 0 });
  }

  // свод: плита + рёбра
  {
    const ceil = new Builder();
    ceil.add(box(W + 1.2, 0.6, D + 1.2, 1.2), 'rockDark', mat(0, CEIL + 0.3, 0));
    const ribs = Math.max(3, Math.round(D / 4));
    for (let i = 0; i < ribs; i++) {
      const z = Z0 + 1.5 + (i * (D - 3)) / Math.max(1, ribs - 1);
      ceil.add(box(W - 0.4, 0.42, 0.55, 1.2), 'rock', mat(0, CEIL - 0.18, z, 0, 0, rr(-0.02, 0.02)));
    }
    group.add(ceil.build({ rock, rockDark }, null, { name: 'levelCeil' }));
  }

  /* ================================================================
   *  ПРОЁМЫ: вход сверху и спуск вниз
   * ================================================================ */
  const props = new Builder();

  /** Тёмная ниша за проёмом — «никуда» смотрит игрок. */
  const voidNiche = (x, z, w, h, axis) => {
    const m = new THREE.Mesh(
      axis === 'x' ? new THREE.PlaneGeometry(w, h) : new THREE.PlaneGeometry(w, h),
      voidMat,
    );
    if (axis === 'x') {
      m.position.set(x, h / 2, z);
      m.rotation.y = Math.PI;
    } else {
      m.position.set(x, h / 2, z);
    }
    group.add(m);
  };

  // ниша входа (на юге) — за ней подъём на верхний ярус
  voidNiche(entryX, Z0 - 0.5, GAP_IN, 3.4, 'x');
  walls.add(box(GAP_IN + 1.0, 0.5, WALL_T + 0.4, 1.2), 'rockDark',
    mat(entryX, 3.6, Z0, 0, 0, 0));
  for (const sx of [-1, 1]) {
    walls.add(box(0.5, 3.6, WALL_T + 0.3, 1.2), 'rockDark',
      mat(entryX + sx * (GAP_IN / 2 + 0.25), 1.8, Z0, 0, 0, rr(-0.02, 0.02)));
  }
  // проём входа закрыт iron решёткой: игрок сюда не выходит, а поднимается
  // по отдельному действию. Иначе он шагнул бы в пустоту за стеной.
  {
    const bars = 7;
    for (let i = 0; i < bars; i++) {
      const bx = entryX - GAP_IN / 2 + 0.2 + (i * (GAP_IN - 0.4)) / (bars - 1);
      props.add(box(0.09, 3.2, 0.09, 1), 'iron', mat(bx, 1.6, Z0 - 0.18));
    }
    props.add(box(GAP_IN, 0.12, 0.12, 1), 'iron', mat(entryX, 0.6, Z0 - 0.18));
    props.add(box(GAP_IN, 0.12, 0.12, 1), 'iron', mat(entryX, 2.6, Z0 - 0.18));
    colliders.boxes.push({
      cx: entryX, cz: Z0 - 0.18, hx: GAP_IN / 2, hz: 0.16, ang: 0, y0: 0, y1: 3.2,
    });
  }

  // ниша спуска (на севере) — за ней следующий ярус
  voidNiche(exitX, Z1 + 1.4, GAP_OUT, 3.4, 'x');
  walls.add(box(GAP_OUT + 1.0, 0.5, WALL_T + 0.4, 1.2), 'rockDark',
    mat(exitX, 3.6, Z1, 0, 0, 0));
  for (const sx of [-1, 1]) {
    walls.add(box(0.5, 3.6, WALL_T + 0.3, 1.2), 'rockDark',
      mat(exitX + sx * (GAP_OUT / 2 + 0.25), 1.8, Z1, 0, 0, rr(-0.02, 0.02)));
  }
  // парапет по краю проёма — за него не свалишься, пока печать держит
  for (const sx of [-1, 1]) {
    const px = exitX + sx * (GAP_OUT / 2 + 0.25);
    colliders.boxes.push({
      cx: px, cz: Z1 - 0.1, hx: 0.25, hz: 0.45, ang: 0, y0: 0, y1: 1.05,
    });
    props.add(box(0.5, 1.05, 0.9, 1.2), 'rockDark', mat(px, 0.52, Z1 - 0.1, 0, 0, rr(-0.02, 0.02)));
  }

  /* ================================================================
   *  КОЛОННЫ
   * ================================================================ */
  {
    const pillars = new Builder();
    const cols = rnd() > 0.5 ? 2 : 3;
    const rows = rnd() > 0.5 ? 2 : 3;
    const spots = [];
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const x = X0 + 2.6 + (i * (W - 5.2)) / Math.max(1, cols - 1) + rr(-0.5, 0.5);
        const z = Z0 + 2.6 + (j * (D - 5.2)) / Math.max(1, rows - 1) + rr(-0.5, 0.5);
        // не ставить колонну прямо у входа или спуска
        if (Math.hypot(x - entryX, z - Z0) < 3.2) continue;
        if (Math.hypot(x - exitX, z - Z1) < 3.2) continue;
        spots.push([x, z]);
      }
    }
    for (const [x, z] of spots) {
      const r = rr(0.34, 0.52);
      const h = H - rr(0.1, 0.6);
      pillars.add(cyl(r, r * 1.12, h, 9), 'rock', mat(x, h / 2, z));
      pillars.add(cyl(r * 1.4, r * 1.4, 0.34, 9), 'rockDark', mat(x, 0.17, z));
      pillars.add(cyl(r * 1.3, r * 1.3, 0.4, 9), 'rockDark', mat(x, h - 0.2, z));
      colliders.circles.push({ x, z, r: r + 0.16, y0: 0, y1: h });
    }
    group.add(pillars.build({ rock, rockDark }, null, { name: 'levelPillars' }));
  }

  /* ================================================================
   *  ФАКЕЛЫ, ЖАРОВНИ, СВЕТ
   * ================================================================ */
  /**
   * Факел на стене: крепление, древко, живой огонь.
   *
   * @param {number} x где по X
   * @param {number} y высота
   * @param {number} z где по Z
   * @param {number} ry поворот от стены
   * @returns {object} язычок огня и источник света
   */
  const torch = (x, y, z, ry) => {
    const dir = Math.cos(ry);
    props.add(box(0.1, 0.34, 0.1, 1), 'iron', mat(x, y, z, 0, 0, 0));
    props.add(box(0.08, 0.08, 0.42, 1), 'iron',
      mat(x + dir * 0.16, y + 0.14, z + Math.sin(ry) * 0.16, ry));
    const hx = x + dir * 0.34, hz = z + Math.sin(ry) * 0.34;
    props.add(cyl(0.05, 0.07, 0.62, 5), 'wood', mat(hx, y + 0.4, hz, 0, 0, -0.34 * dir));
    const f = new THREE.Group();
    f.position.set(hx + dir * 0.12, y + 0.72, hz + Math.sin(ry) * 0.12);
    const c1 = new THREE.Mesh(cone(0.16, 0.46, 6), torchFlame);
    c1.position.y = 0.18;
    const c2 = new THREE.Mesh(cone(0.09, 0.28, 5), torchCore);
    c2.position.y = 0.14;
    f.add(c1, c2);
    group.add(f);
    flames.push(f);
    const glow = makeGlow(glowTex, 1.9, 0xffa254, 0.5);
    glow.position.copy(f.position);
    group.add(glow);
    const l = new THREE.PointLight(0xff8a3c, 2.7, 14, 1.6);
    l.position.set(f.position.x, f.position.y + 0.2, f.position.z);
    l.userData.base = 2.7;
    group.add(l);
    torchLights.push(l);
    return { flame: f, light: l };
  };

  /**
   * Напольная жаровня.
   *
   * @param {number} x где по X
   * @param {number} y отметка пола
   * @param {number} z где по Z
   */
  const brazier = (x, y, z) => {
    props.add(cyl(0.42, 0.3, 0.34, 9), 'iron', mat(x, y + 0.92, z));
    props.add(cyl(0.46, 0.42, 0.09, 9), 'iron', mat(x, y + 1.11, z));
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4;
      props.add(box(0.09, 0.95, 0.09, 1), 'iron',
        mat(x + Math.cos(a) * 0.24, y + 0.47, z + Math.sin(a) * 0.24, 0, 0, Math.cos(a) * 0.16));
    }
    props.add(cyl(0.3, 0.34, 0.1, 9), 'rockDark', mat(x, y + 1.0, z));
    const f = new THREE.Group();
    f.position.set(x, y + 1.16, z);
    const c1 = new THREE.Mesh(cone(0.24, 0.5, 6), torchFlame);
    c1.position.y = 0.2;
    const c2 = new THREE.Mesh(cone(0.13, 0.3, 5), torchCore);
    c2.position.y = 0.16;
    f.add(c1, c2);
    group.add(f);
    flames.push(f);
    const glow = makeGlow(glowTex, 2.6, 0xff9a48, 0.46);
    glow.position.copy(f.position);
    group.add(glow);
    const l = new THREE.PointLight(0xff7f30, 3.2, 17, 1.65);
    l.position.set(x, y + 1.4, z);
    l.userData.base = 3.2;
    group.add(l);
    torchLights.push(l);
    colliders.circles.push({ x, z, r: 0.55, y0: y, y1: y + 1.2 });
  };

  // факелы вдоль длинных стен
  const wallTorches = [];
  const torchN = 2 + Math.floor(rnd() * 2);
  for (let i = 0; i < torchN; i++) {
    const z = Z0 + 2.5 + (i * (D - 5)) / Math.max(1, torchN - 1) + rr(-0.8, 0.8);
    wallTorches.push([X0 + 0.62, 2.5, z, Math.PI / 2]);
    wallTorches.push([X1 - 0.62, 2.5, z, -Math.PI / 2]);
  }
  wallTorches.forEach((t, i) => {
    const made = torch(t[0], t[1], t[2], t[3]);
    // два факела на ярусе можно снять — забрать свет себе
    if (i === 0 || i === wallTorches.length - 1) {
      torchBrackets.push({
        x: t[0], y: t[1], z: t[2], flame: made.flame, light: made.light, taken: false,
      });
    }
  });

  // жаровня у середины зала
  const bx = rr(X0 + 3, X1 - 3), bz = rr(Z0 + 3, Z1 - 3);
  brazier(bx, 0, bz);

  // реквизит тоже собираем: без этого жаровни и кронштейны не видны
  group.add(props.build({ iron: rotIron, wood: rotWood, rockDark }, null, { name: 'levelProps' }));

  /* ================================================================
   *  КРИСТАЛЛЫ
   * ================================================================ */
  const crystals = new Builder();
  let lightBudget = 2;

  /**
   * Пучок кристаллов в стене или на полу.
   *
   * @param {number} x где
   * @param {number} y высота
   * @param {number} z где
   * @param {number} s размер
   * @param {number} ry поворот
   * @param {number} rz наклон
   * @param {boolean} violet фиолетовый ли
   * @param {boolean} lit даёт ли свет
   */
  const addCrystal = (x, y, z, s, ry, rz, violet, lit) => {
    const key = violet ? 'violet' : 'blue';
    crystals.add(shardGeo(s, s * 3.4), key, mat(x, y, z, ry, 0, rz));
    const shards = 3 + Math.floor(rnd() * 3);
    for (let i = 0; i < shards; i++) {
      const ss = s * (0.3 + rnd() * 0.34);
      const m = mat(x, y, z, ry + rr(-1.2, 1.2), 0, rz + rr(-0.55, 0.55));
      m.multiply(new THREE.Matrix4().makeTranslation(
        rr(-0.16, 0.16) * s * 3, rr(-0.5, 0.5) * s * 2, rr(-0.16, 0.16) * s * 3));
      crystals.add(shardGeo(ss, ss * 2.7), key, m);
    }
    for (let i = 0; i < 3; i++) {
      const ss = s * (0.14 + rnd() * 0.16);
      crystals.add(shardGeo(ss, ss * 1.8), key,
        mat(x + rr(-0.4, 0.4), y + ss * 0.8, z + rr(-0.4, 0.4), rr(0, 3), 0, rr(-0.5, 0.5)));
    }
    if (s > 0.28) {
      const g = makeGlow(glowTex, s * 2.8, violet ? 0x7a5fff : 0x4f86ff, 0.16);
      g.position.set(x, y, z);
      group.add(g);
      glowSprites.push(g);
    }
    if (lit && lightBudget > 0) {
      lightBudget--;
      const l = new THREE.PointLight(violet ? 0x8a6cff : 0x6c9cff, 2.8, 18, 1.7);
      l.position.set(x, y, z);
      group.add(l);
    }
  };

  for (let i = 0; i < 12; i++) {
    const s = rr(0.16, 0.32);
    const side = Math.floor(rnd() * 4);
    const violet = rnd() > 0.72;
    if (side === 0) addCrystal(rr(X0 + 2, X1 - 2), rr(1.0, 3.2), Z0 + 0.55, s, 0, rr(-0.3, 0.3), violet, true);
    else if (side === 1) addCrystal(rr(X0 + 2, X1 - 2), rr(1.0, 3.2), Z1 - 0.55, s, 0, rr(-0.3, 0.3), violet, true);
    else if (side === 2) addCrystal(X0 + 0.55, rr(1.0, 3.2), rr(Z0 + 2, Z1 - 2), s, Math.PI / 2, rr(-0.3, 0.3), violet, true);
    else addCrystal(X1 - 0.55, rr(1.0, 3.2), rr(Z0 + 2, Z1 - 2), s, Math.PI / 2, rr(-0.3, 0.3), violet, true);
  }
  // кристаллы на полу
  for (let i = 0; i < 6; i++) {
    const x = rr(X0 + 2, X1 - 2), z = rr(Z0 + 2, Z1 - 2);
    const s = rr(0.18, 0.38);
    addCrystal(x, s * 1.2, z, s, rr(0, 6.28), rr(-0.18, 0.18), rnd() > 0.75, false);
  }
  // сосульки под сводом
  for (let i = 0; i < 10; i++) {
    const x = rr(X0 + 1.5, X1 - 1.5), z = rr(Z0 + 1.5, Z1 - 1.5);
    const s = rr(0.12, 0.24);
    crystals.add(shardGeo(s, s * 2.6), 'blue',
      mat(x, CEIL - 0.4, z, rr(0, 6.28), Math.PI, rr(-0.15, 0.15)));
  }
  group.add(crystals.build({ blue: crystalMat, violet: crystalViolet }, null, { name: 'levelCrystals' }));

  /* ================================================================
   *  МЕЛОЧЬ: ящики, кости, грибы, обвалы
   * ================================================================ */
  {
    const bits = new Builder();
    const junk = 5 + Math.floor(rnd() * 4);
    for (let i = 0; i < junk; i++) {
      const x = rr(X0 + 1.5, X1 - 1.5), z = rr(Z0 + 1.5, Z1 - 1.5);
      const kind = rnd();
      if (kind < 0.4) {
        // ящик
        const s = rr(0.55, 0.85);
        bits.add(box(s, s * 0.85, s, 1), 'wood', mat(x, s * 0.42, z, rr(0, 3), 0, rr(-0.05, 0.05)));
        colliders.circles.push({ x, z, r: s * 0.72, y0: 0, y1: s * 0.85 });
      } else if (kind < 0.7) {
        // кости
        bits.add(cyl(0.05, 0.06, rr(0.5, 0.9), 5), 'bone', mat(x, 0.05, z, rr(0, 3), 0, Math.PI / 2));
        bits.add(sphere(rr(0.12, 0.18), 7, 5), 'bone', mat(x + rr(-0.2, 0.2), 0.14, z + rr(-0.2, 0.2)));
      } else {
        // обвал: камешки
        const n = 3 + Math.floor(rnd() * 3);
        for (let k = 0; k < n; k++) {
          bits.add(sphere(rr(0.12, 0.28), 6, 4), 'rockDark',
            mat(x + rr(-0.5, 0.5), 0.1, z + rr(-0.5, 0.5), rr(0, 3), 0, rr(0, 3)));
        }
        colliders.circles.push({ x, z, r: 0.42, y0: 0, y1: 0.4 });
      }
    }
    // грибы у стен — светятся слабым зелёным
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x6f8f4a, emissive: 0x3f7a2c, emissiveIntensity: 0.85, roughness: 0.9,
    });
    const stemMat = new THREE.MeshStandardMaterial({ color: 0xcfc7ae, roughness: 0.95 });
    for (let i = 0; i < 10; i++) {
      const side = Math.floor(rnd() * 4);
      const x = side === 0 ? rr(X0 + 2, X1 - 2) : side === 1 ? rr(X0 + 2, X1 - 2) : (side === 2 ? X0 + 0.8 : X1 - 0.8);
      const z = side === 0 ? Z0 + 0.8 : side === 1 ? Z1 - 0.8 : rr(Z0 + 2, Z1 - 2);
      const s = rr(0.12, 0.26);
      bits.add(cyl(s * 0.22, s * 0.3, s * 1.1, 6), 'stem', mat(x, s * 0.55, z));
      const cap = new THREE.Mesh(cone(s, s * 0.7, 7), capMat);
      cap.position.set(x, s * 1.1, z);
      group.add(cap);
    }
    group.add(bits.build({ wood: rotWood, bone: boneMat, rockDark, stem: stemMat }, null,
      { name: 'levelJunk' }));
  }

  /* ================================================================
   *  ПЫЛЬ И ТУМАН
   * ================================================================ */
  const DUST_N = 90;
  const dustPos = new Float32Array(DUST_N * 3);
  const dustSeed = new Float32Array(DUST_N);
  for (let i = 0; i < DUST_N; i++) {
    dustPos[i * 3] = rr(X0, X1);
    dustPos[i * 3 + 1] = rr(0.2, CEIL - 0.4);
    dustPos[i * 3 + 2] = rr(Z0, Z1);
    dustSeed[i] = rnd() * 6.28;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xbcd0ff, size: 0.06, sizeAttenuation: true,
    transparent: true, opacity: 0.45, depthWrite: false,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  group.add(dustPoints);

  /* ================================================================
   *  ПЕЧАТЬ СПУСКА
   *
   *  Пока в ярусе живы звери — проём вниз закрыт завесой. Зачистил ярус —
   * печать падает, и открывается дорога на следующий, более глубокий ярус.
   * ================================================================ */
  const veilMat = new THREE.MeshBasicMaterial({
    color: 0x5fb4ff, transparent: true, opacity: 0.07,
    side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const strandMat = new THREE.MeshStandardMaterial({
    color: 0x2b5f99, emissive: 0x74c4ff, emissiveIntensity: 1.15,
    transparent: true, opacity: 0.42, roughness: 0.4, metalness: 0,
    depthWrite: false,
  });
  const sealGroup = new THREE.Group();
  sealGroup.name = 'seal_descent';
  const sealH = 3.4;
  const sealVeil = new THREE.Mesh(new THREE.PlaneGeometry(GAP_OUT, sealH), veilMat);
  sealVeil.position.set(exitX, sealH / 2, Z1 - 0.05);
  sealGroup.add(sealVeil);
  {
    const strands = new Builder();
    const n = Math.max(3, Math.round(GAP_OUT / 0.72));
    for (let i = 0; i <= n; i++) {
      const sx = exitX - GAP_OUT / 2 + (GAP_OUT * i) / n;
      strands.add(box(0.03, sealH * 0.94, 0.03, 1), 'strand',
        mat(sx, sealH / 2, Z1 - 0.05, 0, 0, rr(-0.02, 0.02)));
    }
    const ringR = Math.min(GAP_OUT, sealH) * 0.3;
    strands.add(new THREE.TorusGeometry(ringR, 0.05, 6, 40), 'strand',
      mat(exitX, sealH * 0.5, Z1 - 0.03));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      strands.add(box(0.05, 0.26, 0.05, 1), 'strand',
        mat(exitX + Math.cos(a) * ringR, sealH * 0.5 + Math.sin(a) * ringR, Z1 - 0.03, 0, 0, a));
    }
    sealGroup.add(strands.build({ strand: strandMat }, null,
      { name: 'sealStrands', castShadow: false, receiveShadow: false }));
  }
  const sealGlow = makeGlow(glowTex, Math.min(GAP_OUT, 7) * 0.6, 0x7fc8ff, 0.2);
  sealGlow.position.set(exitX, sealH * 0.45, Z1 - 0.05);
  sealGroup.add(sealGlow);
  glowSprites.push(sealGlow);
  group.add(sealGroup);

  const sealCollider = {
    cx: exitX, cz: Z1 - 0.05, hx: GAP_OUT / 2, hz: 0.18,
    ang: 0, y0: 0, y1: sealH, seal: 'descent',
  };
  colliders.boxes.push(sealCollider);

  const seals = [{
    id: 'descent',
    title: `Печать спуска (ярус ${def.num})`,
    zone: 'level' + def.num,
    need: 'ярусе',
    hud: `Ярус ${def.num}: в зале осталось врагов — {n}`,
    group: sealGroup,
    mats: [veilMat, strandMat],
    colliders: [sealCollider],
    open: false,
    openT: 0,
    parts: [{ x: exitX, z: Z1 - 0.05, w: GAP_OUT, h: sealH }],
    pos: { x: exitX, z: Z1 - 0.6 },
  }];

  /**
   * Открыть печать спуска: завеса рассыпается, коллайдер уходит.
   *
   * @param {string} id идентификатор печати
   * @returns {boolean} открылась ли
   */
  function openSeal(id) {
    const seal = seals.find((s) => s.id === id);
    if (!seal || seal.open) return false;
    seal.open = true;
    seal.openT = 0;
    for (let i = colliders.boxes.length - 1; i >= 0; i--) {
      if (colliders.boxes[i].seal === id) colliders.boxes.splice(i, 1);
    }
    return true;
  }

  /**
   * Закрыть печать заново — ярус начинают сначала.
   */
  function resetSeals() {
    for (const seal of seals) {
      seal.open = false;
      seal.openT = 0;
      seal.group.visible = true;
      seal.group.scale.set(1, 1, 1);
      for (const c of seal.colliders) {
        if (!colliders.boxes.includes(c)) colliders.boxes.push(c);
      }
      seal.mats[0].opacity = 0.07;
      seal.mats[1].opacity = 0.42;
    }
  }

  /* ================================================================
   *  ОСВЕЩЕНИЕ
   *
   *  Свет в ярусе трёхуровневый, как в зале Врат: холодная заливка
   *  сверху (свод), тёплые факелы у стен и мягкий свет вокруг игрока.
   *  Без заливки камень остаётся чёрным, а зал — пустым.
   * ================================================================ */
  {
    const amb = new THREE.AmbientLight(0x54608a, 4.2);
    group.add(amb);
    lights.ambient = amb;
    const hemi = new THREE.HemisphereLight(0x7e91c8, 0x3a445c, 2.8);
    group.add(hemi);
    lights.hemi = hemi;
    const key = new THREE.DirectionalLight(0x9fb6ff, 1.05);
    key.position.set(-W / 3, 14, -D / 3);
    group.add(key);
    lights.key = key;
    // «отражённый» снизу луч: подсвечивает свод, иначе верх зала чёрный
    const roof = new THREE.DirectionalLight(0x7f95d8, 0.5);
    roof.position.set(W / 3, -12, D / 3);
    group.add(roof);
    lights.roof = roof;
    // мягкий отсвет в середине зала
    const bounce = new THREE.PointLight(0x5a7ce0, 2.4, 40, 1.4);
    bounce.position.set(0, 1.1, 0);
    group.add(bounce);
    lights.bounce = bounce;
  }

  /* ================================================================
   *  ФОНАРЬ ИГРОКА
   * ================================================================ */
  const lantern = new THREE.PointLight(0xffc487, 2.0, 16, 1.3);
  const lanternDir = new THREE.Vector3();
  lantern.position.set(0, 1.4, Z0 + 2);
  group.add(lantern);
  lights.lantern = lantern;

  /* ================================================================
   *  ТОЧКИ ДЛЯ ОСМОТРА
   * ================================================================ */
  const spotLines = [
    'Кто-то считал на камне стёртые риски. Потом счёт сбился.',
    'Под камнем что-то шуршит и тут же затихает.',
    'Сюда вели клетки: на камне кольца от цепей, вмёрзшие в породу.',
    'Стены испещрены царапинами — будто кто-то считал дни.',
    'На полу темнеет круг: то ли кровь, то ли смола.',
  ];
  const spots = [];
  {
    const n = 2 + Math.floor(rnd() * 2);
    for (let i = 0; i < n; i++) {
      const side = Math.floor(rnd() * 4);
      let x, z;
      if (side === 0) { x = rr(X0 + 2, X1 - 2); z = Z0 + 0.9; }
      else if (side === 1) { x = rr(X0 + 2, X1 - 2); z = Z1 - 0.9; }
      else if (side === 2) { x = X0 + 0.9; z = rr(Z0 + 2, Z1 - 2); }
      else { x = X1 - 0.9; z = rr(Z0 + 2, Z1 - 2); }
      spots.push({ pos: new THREE.Vector3(x, 1.5, z), line: spotLines[i % spotLines.length] });
    }
  }

  /* ================================================================
   *  АНИМАЦИЯ
   * ================================================================ */
  /**
   * Огни, кристаллы, пыль и фонарь игрока.
   *
   * @param {number} dt кадр в секундах
   * @param {number} t мировое время
   * @param {THREE.Vector3} [eye] положение камеры
   */
  function update(dt, t, eye) {
    for (let i = 0; i < flames.length; i++) {
      const f = flames[i];
      const ph = i * 2.7;
      const k = 0.86 + Math.sin(t * 8.3 + ph) * 0.09 + Math.sin(t * 19.7 + ph * 1.7) * 0.05;
      f.scale.set(0.9 + k * 0.16, k, 0.9 + k * 0.16);
      f.rotation.y = Math.sin(t * 1.6 + ph) * 0.22;
    }
    const flick = 0.88 + Math.sin(t * 7.1) * 0.08 + Math.sin(t * 17.3) * 0.05;
    torchFlame.emissiveIntensity = 3.4 * flick;
    torchCore.emissiveIntensity = 4.2 * flick;
    for (let i = 0; i < torchLights.length; i++) {
      const l = torchLights[i];
      const ph = i * 1.9;
      l.intensity = l.userData.base * (0.82 + Math.sin(t * 9.2 + ph) * 0.12 + Math.sin(t * 21.1 + ph) * 0.06);
    }
    crystalMat.emissiveIntensity = 1.1 + Math.sin(t * 1.3) * 0.14;
    crystalViolet.emissiveIntensity = 1.0 + Math.cos(t * 1.1) * 0.14;

    // печать: барьер мерцает, а когда падает — рассыпается
    for (const s of seals) {
      if (s.open) {
        if (s.openT < 1.5) {
          s.openT = Math.min(1.5, s.openT + dt);
          const k = s.openT / 1.5;
          const fade = 1 - k;
          s.mats[0].opacity = 0.07 * fade;
          s.mats[1].opacity = 0.42 * fade;
          s.group.scale.y = 1 - k * 0.6;
        }
      } else {
        const pulse = 0.5 + Math.sin(t * 1.7) * 0.5;
        s.mats[0].opacity = 0.05 + pulse * 0.045;
        s.mats[1].opacity = 0.3 + pulse * 0.18;
      }
    }

    // пылинки медленно плывут
    const dp = dustGeo.attributes.position;
    for (let i = 0; i < DUST_N; i++) {
      const sd = dustSeed[i];
      dp.setX(i, dp.getX(i) + Math.sin(t * 0.22 + sd) * dt * 0.08);
      dp.setZ(i, dp.getZ(i) + Math.cos(t * 0.17 + sd * 1.3) * dt * 0.06);
      dp.setY(i, dp.getY(i) + Math.sin(t * 0.3 + sd * 0.7) * dt * 0.04);
    }
    dp.needsUpdate = true;

    // фонарь идёт перед камерой
    if (eye) {
      if (eye.isCamera && eye.getWorldDirection) {
        eye.getWorldDirection(lanternDir);
        lantern.position.set(
          eye.position.x + lanternDir.x * 0.7,
          eye.position.y - 0.35 + lanternDir.y * 0.7,
          eye.position.z + lanternDir.z * 0.7,
        );
      } else {
        lantern.position.set(eye.x, eye.y - 0.5, eye.z);
      }
      lantern.intensity = 2.0 + Math.sin(t * 5.3) * 0.1;
    }
  }

  /* ================================================================
   *  ИТОГ
   * ================================================================ */
  const zone = {
    id: 'level' + def.num,
    name: def.name,
    x0: X0 + 1.6, x1: X1 - 1.6, z0: Z0 + 1.6, z1: Z1 - 1.6,
    y: 0,
    tier: 'trash',
    weight: def.weight,
  };

  return {
    id: def.id,
    key: def.id,
    index: def.num - 1,
    num: def.num,
    name: def.name,
    line: def.line,
    kinds: def.kinds.slice(),
    procedural: true,
    scene,
    group,
    colliders,
    platforms,
    climbs,
    floors,
    lights,
    seals,
    openSeal,
    resetSeals,
    update,
    /** Точка входа: игрок падает сверху, лицом вглубь яруса. */
    spawn: { x: entryX, z: Z0 + 2.6, yaw: Math.PI },
    /** Место появления игрока: рядом с ним звери не появляются. */
    safe: { x: entryX, z: Z0 + 2.6, r: 7.0 },
    /** Проём вниз: сюда игрок уходит на следующий ярус. */
    exit: { x: exitX, y: 0, z: Z1 - 0.9 },
    /** Проём наверх: отсюда игрок поднимается на предыдущий ярус. */
    up: { x: entryX, y: 0, z: Z0 + 0.9 },
    /** Границы яруса — в них зажаты звери. */
    bounds: { x0: X0 + 0.6, x1: X1 - 0.6, z0: Z0 + 0.6, z1: Z1 - 0.6 },
    zone,
    /** Зоны яруса: у процедурного яруса она одна — весь зал. */
    zones: [zone],
    spots,
    torchBrackets,
    /** Габариты яруса — для диагностики и тестов. */
    rooms: { hall: { x: 0, z: 0, w: W, d: D, y: 0 } },
    W,
    D,
    H: CEIL,
  };
}

/**
 * Гранёный самоцвет: шестигранная призма с пирамидальной вершиной.
 *
 * @param {number} r радиус основания
 * @param {number} h полная высота
 * @returns {THREE.BufferGeometry} геометрия
 */
function shardGeo(r, h) {
  const body = h * 0.72;
  const g = cyl(r * 0.88, r, body, 6);
  const tip = cone(r * 0.88, h - body, 6);
  tip.translate(0, body / 2 + (h - body) / 2, 0);
  const merged = mergeGeometries([g, tip], false);
  return merged || g;
}
