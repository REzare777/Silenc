import { DIFFICULTIES } from './monsters.js';

/**
 * ============================================================================
 *  Настройки: качество, свечение, звук, чувствительность
 * ============================================================================
 *
 *  Все настройки живут в одном окне (Esc или O) — отдельного «режима
 *  свободного курсора» в игре нет.
 *
 *  Громкость и её состояние разделены:
 *   * тумблер «Звук» включает и выключает звук;
 *   * ползунок задаёт уровень 0…100 %;
 *   * выключение тумблером **не сбрасывает** выбранный уровень;
 *   * уровень сохраняется в `localStorage['wv.volume']` и восстанавливается
 *     при следующем запуске.
 *
 *  @module game/settings
 */

/**
 * Прочитать сохранённую сложность и отметить её в настройках.
 *
 * Сложность влияет на монстров подземелья: их здоровье, урон, скорость и
 * количество. Хранится в `localStorage['wv.difficulty']`.
 *
 * @param {object} ctx контекст игры
 * @returns {string} идентификатор сложности
 */
export function loadDifficulty(ctx) {
  let id = 'normal';
  try {
    const v = localStorage.getItem('wv.difficulty');
    if (v && DIFFICULTIES.some((d) => d.id === v)) id = v;
  } catch (e) { /* без localStorage — «Обычно» */ }
  if (ctx.ui) ctx.ui.setDifficulty(id);
  return id;
}

/**
 * Сохранить сложность и пересобрать монстров (если игрок в пещере).
 *
 * @param {object} ctx контекст игры
 * @param {string} id идентификатор сложности
 */
export function setDifficulty(ctx, id) {
  if (!DIFFICULTIES.some((d) => d.id === id)) return;
  try {
    localStorage.setItem('wv.difficulty', id);
  } catch (e) { /* localStorage недоступен — работаем без сохранения */ }
  if (ctx.ui) ctx.ui.setDifficulty(id);
  const d = DIFFICULTIES.find((x) => x.id === id);
  if (ctx.ui) ctx.ui.toast(`Сложность: ${d.name}`, 2200);
  // монстры пересобираются, чтобы новая сложность применилась сразу
  if (ctx.systems && ctx.systems.monsters && ctx.loc === 'dungeon') {
    ctx.systems.monsters.respawn();
  }
}

/**
 * Прочитать сохранённую громкость и применить её.
 *
 * @param {object} ctx контекст игры
 * @returns {number} громкость от 0 до 1
 */
export function loadVolume(ctx) {
  let v = 0.8;
  try {
    const raw = localStorage.getItem('wv.volume');
    if (raw !== null && raw !== '') {
      const n = Number(raw);
      if (Number.isFinite(n)) v = Math.max(0, Math.min(1, n));
    }
  } catch (e) { /* localStorage недоступен — просто берём значение по умолчанию */ }
  ctx.ambience.volume = v;
  ctx.ui.setVolume(v);
  if (ctx.ui.el.tSound) ctx.ui.el.tSound.classList.toggle('on', v > 0);
  return v;
}

/**
 * Прочитать сохранённую громкость музыки и применить её.
 *
 * @param {object} ctx контекст игры
 * @returns {number} громкость от 0 до 1
 */
export function loadMusicVolume(ctx) {
  let v = 0.55;
  try {
    const raw = localStorage.getItem('wv.music');
    if (raw !== null && raw !== '') {
      const n = Number(raw);
      if (Number.isFinite(n)) v = Math.max(0, Math.min(1, n));
    }
  } catch (e) { /* без localStorage — просто значение по умолчанию */ }
  if (ctx.music) ctx.music.setVolume(v);
  if (ctx.ui) ctx.ui.setMusicVolume(v);
  return v;
}

/**
 * Применить уровень качества графики.
 *
 * @param {object} ctx контекст игры
 * @param {'low'|'med'|'high'} q уровень качества
 */
export function setQuality(ctx, q) {
  const shadows = q !== 'low';
  ctx.setBasePixelRatio(
    q === 'low' ? Math.min(devicePixelRatio, 1)
      : q === 'med' ? Math.min(devicePixelRatio, 1.5)
        : Math.min(devicePixelRatio, 2),
  );
  ctx.renderer.shadowMap.enabled = shadows;
  ctx.bloom.enabled = q !== 'low';
  if (ctx.scene.userData.flowers) ctx.scene.userData.flowers.visible = q !== 'low';
  ctx.scene.traverse((o) => {
    if (o.isMesh) o.castShadow = shadows;
    if (o.isMesh && o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) m.needsUpdate = true;
    }
  });
  ctx.composer.setSize(innerWidth, innerHeight);
}

/**
 * Уровень качества графики по умолчанию — по возможностям компьютера.
 *
 * Слабый ноутбук (мало оперативной памяти или всего четыре ядра) получает
 * «низкий» уровень сразу: без теней, без свечения, без цветов. На обычной
 * машине — «средний», как и раньше.
 *
 * @returns {'low'|'med'|'high'} уровень качества
 */
export function autoQuality() {
  const mem = Number(navigator.deviceMemory) || 0;      // ГБ, есть не у всех браузеров
  const cores = Number(navigator.hardwareConcurrency) || 0;
  if (mem && mem <= 4) return 'low';
  if (cores && cores <= 4) return 'low';
  return 'med';
}

/**
 * Подписать интерфейс на настройки и применить сохранённые значения.
 *
 * @param {object} ctx контекст игры
 */
export function bindSettings(ctx) {

  ctx.ui.onTime = (t) => ctx.env.setTimeOfDay(t);
  ctx.ui.onQuality = (q) => setQuality(ctx, q);
  ctx.ui.onBloom = (on) => { ctx.bloom.enabled = on; };
  ctx.ui.onSound = (on) => {
    ctx.ambience.start();
    ctx.ambience.setMuted(!on);
    // музыка молчит вместе со звуком
    if (ctx.music) ctx.music.setMuted(!on);
  };
  ctx.ui.onVol = (v) => {
    ctx.ambience.start();
    ctx.ambience.setVolume(v);
    try { localStorage.setItem('wv.volume', String(v)); } catch (e) { /* без localStorage — просто не сохраняем */ }
  };
  ctx.ui.onMus = (v) => {
    if (ctx.music) ctx.music.setVolume(v);
    try { localStorage.setItem('wv.music', String(v)); } catch (e) { /* без localStorage */ }
  };
  ctx.ui.onDifficulty = (id) => setDifficulty(ctx, id);
  ctx.ui.onSens = (v) => { ctx.player.sensitivity = v; };
  ctx.ui.onBob = (v) => { ctx.player.bobScale = v; };
  ctx.ui.onRes = (v) => {
    ctx.setBasePixelRatio(Math.min(devicePixelRatio, 1.5) * v);
  };
}
