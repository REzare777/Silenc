import * as THREE from 'three';

/** Библиотека материалов, собирается один раз из набора текстур. */
export function buildMaterials(T) {
  const std = (map, opts = {}) => new THREE.MeshStandardMaterial({
    map, roughness: 0.92, metalness: 0.0, ...opts,
  });
  // стены и кровля — двухсторонние: изнутри здания видно и стену, и крышу
  const two = (map, opts = {}) => std(map, { side: THREE.DoubleSide, ...opts });

  const M = {
    grass: std(T.grass, { color: 0xffffff }),
    grassFar: std(T.grassFar, { color: 0x9fbb7a }),
    // сезонные варианты газона (подменяются календарём)
    grassSpring: std(T.grassSpring, { color: 0xffffff }),
    grassFarSpring: std(T.grassFarSpring, { color: 0x9fbb7a }),
    grassWinter: std(T.grassWinter, { color: 0xffffff }),
    grassFarWinter: std(T.grassFarWinter, { color: 0xb8c2cb }),
    grassAutumn: std(T.grassAutumn, { color: 0xffffff }),
    grassFarAutumn: std(T.grassFarAutumn, { color: 0xb59a5c }),
    dirt: std(T.dirt),
    cobble: std(T.cobble, { roughness: 0.95 }),
    plaster: two(T.plaster),
    plasterWarm: two(T.plasterWarm),
    plasterGrey: two(T.plasterGrey),
    // стены трактира: заметно теплее и насыщеннее, чем у остальных домов,
    // чтобы фасад не терялся среди серых фахверковых стен
    tavernWall: two(T.plasterWarm, { color: 0xe6c79b }),
    timber: two(T.wood),
    timberLight: two(T.woodLight),
    // горизонтальный брус: волокна вдоль длины, а не поперёк
    timberH: two(T.woodH),
    oakDoor: std(T.wood, { color: 0xd0a670, roughness: 0.72, metalness: 0.05 }),
    plank: two(T.plank),
    thatch: two(T.thatch, { roughness: 1.0 }),
    tile: two(T.tile),
    tileSlate: two(T.tileSlate),
    stone: two(T.stone),
    bone: std(T.bone, { color: 0xe8e0c8, roughness: 0.75 }),
    cave: two(T.cave),
    caveWall: std(T.caveWall, { roughness: 1.0 }),
    // глыба, в которой открыт вход в пещеру: тёплый светлый камень вместо
    // щебня — иначе скала читалась чёрной кляксой. Лёгкое собственное
    // свечение: фасад глыбы смотрит на северо-восток, а на закате солнце
    // там за горизонтом — без подсветки порода тонет в тени.
    cliff: two(T.cliff, { color: 0xe4dccc, roughness: 1.0, emissive: 0x3f382e, emissiveIntensity: 0.62 }),
    cliffDark: two(T.cliff, { color: 0xb5ac9c, roughness: 1.0, emissive: 0x2c2822, emissiveIntensity: 0.62 }),
    stoneDark: two(T.stone, { color: 0x9a958c }),
    fabric: std(T.fabric, { side: THREE.DoubleSide, roughness: 0.85, emissive: 0x2a1a10, emissiveIntensity: 0.5 }),
    fabric2: std(T.fabric2, { side: THREE.DoubleSide, roughness: 0.85, emissive: 0x2a1a10, emissiveIntensity: 0.5 }),
    leaf: std(T.leaf, { roughness: 0.95 }),
    leafSpring: std(T.leafSpring, { roughness: 0.95 }),
    leafAutumn: std(T.leafAutumn, { roughness: 0.95 }),
    // зимняя листва: почти белизна — кроны будто припорошены снегом.
    // Хвоя (leafPine) остаётся зелёной круглый год.
    leafWinter: std(T.leafWinter, { roughness: 0.95 }),
    leafPine: std(T.leafPine, { roughness: 0.95 }),
    bark: std(T.bark, { roughness: 0.98 }),
    barkBirch: std(T.barkBirch, { roughness: 0.9 }),
    forestFloor: std(T.forestFloor, { roughness: 1.0 }),

    // безтекстурные
    windowLit: new THREE.MeshStandardMaterial({
      map: T.windowLit, emissiveMap: T.windowLit, emissive: 0xffb055, emissiveIntensity: 2.6,
      roughness: 0.4, metalness: 0,
      // двустороннее стекло: иначе окно с «не той» стороны выглядит пустой рамой
      side: THREE.DoubleSide,
    }),
    windowDark: std(T.windowDark, { roughness: 0.35, metalness: 0.1, side: THREE.DoubleSide }),
    // витражи храма: цветное стекло со своим свечением.
    // Цвет даёт сама текстура, поэтому material.color белый, а эмиссия
    // берётся из emissiveMap — иначе стекло снова стало бы однотонным.
    stainedRed: new THREE.MeshStandardMaterial({
      map: T.stainedRed, emissiveMap: T.stainedRed, color: 0xffffff,
      emissive: 0xffffff, emissiveIntensity: 1.15, roughness: 0.55, side: THREE.DoubleSide,
    }),
    stainedBlue: new THREE.MeshStandardMaterial({
      map: T.stainedBlue, emissiveMap: T.stainedBlue, color: 0xffffff,
      emissive: 0xffffff, emissiveIntensity: 1.1, roughness: 0.55, side: THREE.DoubleSide,
    }),
    stainedGold: new THREE.MeshStandardMaterial({
      map: T.stainedGold, emissiveMap: T.stainedGold, color: 0xffffff,
      emissive: 0xffffff, emissiveIntensity: 1.05, roughness: 0.55, side: THREE.DoubleSide,
    }),
    stainedGreen: new THREE.MeshStandardMaterial({
      map: T.stainedGreen, emissiveMap: T.stainedGreen, color: 0xffffff,
      emissive: 0xffffff, emissiveIntensity: 1.0, roughness: 0.55, side: THREE.DoubleSide,
    }),
    glass: new THREE.MeshStandardMaterial({
      color: 0x9fc4cf, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.45,
    }),
    iron: new THREE.MeshStandardMaterial({ color: 0x2e2b28, roughness: 0.62, metalness: 0.75 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xb8863c, roughness: 0.4, metalness: 0.85 }),
    rope: new THREE.MeshStandardMaterial({ color: 0xa89066, roughness: 1 }),
    ember: new THREE.MeshStandardMaterial({
      color: 0xff6a1e, emissive: 0xff5a12, emissiveIntensity: 2.2, roughness: 0.9,
    }),
    lampGlass: new THREE.MeshStandardMaterial({
      // при 3.4 свеча превращалась в белое пятно от bloom — стало теплее
      color: 0xffd9a0, emissive: 0xff9a3a, emissiveIntensity: 1.9, roughness: 0.3,
      transparent: true, opacity: 0.92,
    }),
    wheat: new THREE.MeshStandardMaterial({ color: 0xd8bd6a, roughness: 1, side: THREE.DoubleSide }),
    hay: new THREE.MeshStandardMaterial({ color: 0xc9ab5c, roughness: 1 }),
    water: new THREE.MeshStandardMaterial({
      map: T.water, color: 0x9fd0dc, roughness: 0.14, metalness: 0.25,
      transparent: true, opacity: 0.86,
    }),
    cloth: new THREE.MeshStandardMaterial({ color: 0xc9b79a, roughness: 1 }),
    redCloth: new THREE.MeshStandardMaterial({ color: 0x9c4034, roughness: 1 }),
    greenCloth: new THREE.MeshStandardMaterial({ color: 0x5c7245, roughness: 1 }),
    skin: new THREE.MeshStandardMaterial({ color: 0xd8a887, roughness: 0.8 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x2a231d, roughness: 0.9 }),
    foliageInstanced: std(T.tuft, { color: 0xa9c47d, roughness: 1 }),
    // сезонные варианты травы-кустиков (подменяются календарём)
    foliageWinter: std(T.tuftWinter, { color: 0xdfe6ee, roughness: 1 }),
    foliageAutumn: std(T.tuftAutumn, { color: 0xd8b878, roughness: 1 }),
    flowerWhite: new THREE.MeshStandardMaterial({ color: 0xf6efd8, roughness: 0.9, side: THREE.DoubleSide }),
    flowerYellow: new THREE.MeshStandardMaterial({ color: 0xf3c743, roughness: 0.9, side: THREE.DoubleSide }),
    flowerViolet: new THREE.MeshStandardMaterial({ color: 0xa482c9, roughness: 0.9, side: THREE.DoubleSide }),
  };
  // имя материала — по ключу: так его видно в отладчике и в автотестах
  // («какой это кирпич?» — по названию, а не по цвету)
  for (const key of Object.keys(M)) {
    if (M[key] && !M[key].name) M[key].name = key;
  }
  return M;
}
