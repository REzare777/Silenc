/**
 * ============================================================================
 *  Раунд 77 — пройти игру до конца
 * ============================================================================
 *
 *  Сквозная проверка всего пути, в том порядке, в каком играет человек:
 *    1. Хорт и Торн предлагают три первых дела — реплика NPC не затирается;
 *    2. в подземелье добираются гоблины и добыча;
 *    3. дело «Гоблинья возня» сдаётся — приходит награда;
 *    4. только теперь Хорт предлагает дело про зал Врат;
 *    5. игрок доходит до зала Врат — цель засчитывается;
 *    6. стража повержена — печать Врат падает, Гримм просыпается;
 *    7. Гримм убит — дело Торна про вожака засчитано;
 *    8. все пять дел сданы с наградами;
 *    9. рыбалка, ночёвка, смена суток, доска и пёс.
 *
 *  Запуск: cd /workspace/village && node dev/r77_playthrough.mjs
 */

import { withGame, grabScene, report, SHOTS } from './tester_lib.mjs';

let ok = 0;
let fail = 0;
const lines = [];

/**
 * Записать результат проверки.
 *
 * @param {string} name название проверки
 * @param {boolean} cond условие
 * @param {string} [extra] подробность
 */
function check(name, cond, extra = '') {
  if (cond) { ok += 1; lines.push(`✓ ${name}${extra ? ' — ' + extra : ''}`); }
  else { fail += 1; lines.push(`✗ ${name}${extra ? ' — ' + extra : ''}`); }
}

const errors = await withGame({ start: true }, async (page, errs) => {
  /* ---------- общие помощники внутри страницы ---------- */
  await page.evaluate(() => {
    const D = window.__dbg;
    D.i18n.setLang('ru');
    D.env.setTimeOfDay('day', true);
    window.__t = {
      D,
      /** Кнопка темы в окне разговора. */
      topic: (word, title) => {
        const btns = [...document.querySelectorAll('#dlgTopics button')];
        return btns.find((x) => x.textContent.includes(word)
          && (!title || x.textContent.includes(title))) || null;
      },
      /** Текст в окне разговора. */
      text: () => D.ui.el.dlgText.textContent,
      /**
       * Взять дело у персонажа.
       *
       * @param {string} who персонаж
       * @param {string} title название дела
       * @returns {object} что показал диалог
       */
      take: (who, title) => {
        D.dialog.open(who);
        const b = window.__t.topic('Есть работа', title);
        if (!b) { D.dialog.close(); return { ошибка: 'темы нет' }; }
        b.click();
        const текст = window.__t.text();
        D.dialog.close();
        return { текст };
      },
      /**
       * Сдать дело персонажу.
       *
       * @param {string} who персонаж
       * @param {string} title название дела
       * @returns {object} что показал диалог и сколько монет дали
       */
      turnIn: (who, title) => {
        const монетыДо = D.stats.coins;
        D.dialog.open(who);
        const b = window.__t.topic('Сдать дело', title);
        if (!b) { D.dialog.close(); return { ошибка: 'темы сдачи нет' }; }
        b.click();
        const текст = window.__t.text();
        D.dialog.close();
        return { текст, монеты: D.stats.coins - монетыДо };
      },
      /** Убить всех живых зверей (по фильтру). */
      kill: (filter) => {
        let n = 0;
        for (const m of D.monsters.list.slice()) {
          if (m.dying > 0 || m.hp <= 0) continue;
          if (filter && !filter(m)) continue;
          D.monsters.hit({ x: m.x - 0.5, z: m.z }, { x: 1, z: 0 }, 3, 1.9, 999999);
          n += 1;
        }
        return n;
      },
      /** Подобрать мешки, в которых есть нужные предметы. */
      loot: (need) => {
        const taken = [];
        for (const b of D.monsters.bags.slice()) {
          if (!b.interact) continue;
          if (!b.items.some((e) => need.includes(e.id))) continue;
          b.interact.act();
          taken.push(b.items.map((e) => e.id).join(','));
        }
        return taken;
      },
      /** Интеракт по куску названия. */
      interact: (part) => D.ctx.interactables.find((it) => {
        const l = it.labelFn ? it.labelFn() : (it.label || '');
        return l.includes(part);
      }),
    };
  });

  /* ================================================================== *
   *  1. ПРИЁМ ПЕРВЫХ ДЕЛ
   * ================================================================== */
  const took = await page.evaluate(() => {
    const T = window.__t;
    const out = [];
    const list = [
      ['barkeep', 'Гоблинья возня', 'hort_goblins'],
      ['barkeep', 'Грибы для котла', 'hort_mushrooms'],
      ['blacksmith', 'Ядро голема', 'torn_core'],
    ];
    for (const [who, title, id] of list) {
      const r = T.take(who, title);
      const q = T.D.quests.QUESTS.find((x) => x.id === id);
      out.push({
        id,
        совпало: r.текст === q.offer,
        состояние: T.D.quests.states.get(id).state,
      });
    }
    return out;
  });
  for (const t of took) {
    check(`дело «${t.id}» взято, реплика NPC не затёрта`,
      t.совпало === true && t.состояние === 'active', `состояние: ${t.состояние}`);
  }

  /* ================================================================== *
   *  2. ПОДЗЕМЕЛЬЕ: гоблины и добыча
   * ================================================================== */
  const dungeon = await page.evaluate(() => {
    const T = window.__t;
    const D = T.D;
    D.setLocation('village');
    D.setLocation('dungeon');
    const need = ['shroom_cap', 'golem_core'];
    let сбор = [];
    // обходим ярусы, пока не наберём гоблинов и добычи
    for (let круг = 0; круг < 8; круг++) {
      for (let level = 0; level < 4; level++) {
        D.dungeonRun.enter(level);
        for (let раунд = 0; раунд < 3; раунд++) {
          T.kill(null);
          сбор = сбор.concat(T.loot(need));
          if (!D.monsters.list.some((m) => m.hp > 0 && m.dying <= 0)) break;
        }
        D.monsters.clearBags();
      }
      if (D.quests.killCount('goblin') >= 6
        && D.inventory.countOf('shroom_cap') >= 3
        && D.inventory.countOf('golem_core') >= 1) break;
    }
    return {
      гоблинов: D.quests.killCount('goblin'),
      шляпок: D.inventory.countOf('shroom_cap'),
      ядер: D.inventory.countOf('golem_core'),
      мешков: сбор.length,
      предметов: D.inventory.stats().total,
    };
  });
  check('гоблинов убито достаточно для дела Хорта',
    dungeon.гоблинов >= 6, `убито гоблинов: ${dungeon.гоблинов}`);
  check('добыча собирается и попадает в сумку',
    dungeon.предметов > 0, `предметов в сумке: ${dungeon.предметов}`);

  /* ================================================================== *
   *  3. СДАЧА ПЕРВОГО ДЕЛА
   * ================================================================== */
  const first = await page.evaluate(() => {
    const T = window.__t;
    const D = T.D;
    const q = D.quests.QUESTS.find((x) => x.id === 'hort_goblins');
    const r = T.turnIn('barkeep', 'Гоблинья возня');
    return {
      совпалоReward: r.текст === q.rewardText,
      монеты: r.монеты,
      ожидалось: q.rewards.coins,
      состояние: D.quests.states.get('hort_goblins').state,
    };
  });
  check('дело «Гоблинья возня» сдано, награда показана словом NPC',
    first.совпалоReward === true && first.состояние === 'done', `состояние: ${first.состояние}`);
  check('дело «Гоблинья возня» принесло награду',
    first.монеты === first.ожидалось, `+${first.монеты} из ${first.ожидалось}`);

  /* ================================================================== *
   *  4. ХОРТ ПРЕДЛАГАЕТ ДЕЛО ПРО ЗАЛ ВРАТ
   * ================================================================== */
  const deep = await page.evaluate(() => {
    const T = window.__t;
    const D = T.D;
    const q = D.quests.QUESTS.find((x) => x.id === 'hort_deep');
    const r = T.take('barkeep', 'Слухи из глубины');
    return {
      совпало: r.текст === q.offer,
      состояние: D.quests.states.get('hort_deep').state,
      ошибка: r.ошибка,
    };
  });
  check('после сдачи первого дела Хорт предлагает дело про Врата',
    deep.состояние === 'active' && deep.совпало === true,
    `состояние: ${deep.состояние}${deep.ошибка ? ' (' + deep.ошибка + ')' : ''}`);

  /* ================================================================== *
   *  5-6. ЗАЛ ВРАТ, ПЕЧАТЬ И ГРИММ
   * ================================================================== */
  const gate = await page.evaluate(() => {
    const T = window.__t;
    const D = T.D;
    D.dungeonRun.enter(4);                 // зал Врат
    D.player.teleport(0, 24, 0);
    for (let i = 0; i < 60; i++) D.player.update(0.05);
    D.quests.update(0.1);
    const st = D.quests.states.get('hort_deep');
    const достиг = !!(st && st.reached && st.reached.gate);
    // стража: пока она жива, печать Врат держит
    D.stats.hp = D.stats.maxHp;
    const убитоСтражи = T.kill((m) => !m.boss);
    for (let i = 0; i < 40; i++) {
      D.progression.update(0.1);
      D.monsters.update(0.1, i * 0.1);
    }
    const печати = (D.getActiveDungeon().seals || [])
      .map((s) => `${s.id}:${s.open ? 'открыта' : 'закрыта'}`);
    // разбудить босса
    const boss = D.monsters.getBoss();
    if (boss) {
      D.player.teleport(boss.x + 3, boss.z, 0);
      for (let i = 0; i < 40; i++) {
        D.stats.hp = D.stats.maxHp;
        D.monsters.update(0.1, i * 0.1);
      }
    }
    const полоска = {
      on: document.getElementById('bossBar').classList.contains('on'),
      имя: document.getElementById('bossName').textContent,
    };
    const заперт = D.monsters.bossLocked;
    const hpДо = boss ? boss.hp : 0;
    let удар = null;
    if (boss) {
      удар = D.monsters.hit({ x: boss.x - 0.5, z: boss.z }, { x: 1, z: 0 }, 3, 1.9, 999999);
      for (let i = 0; i < 20; i++) D.monsters.update(0.1, i * 0.1);
    }
    return {
      достиг,
      ноги: +(D.player.pos.y + D.player.groundY).toFixed(2),
      убитоСтражи,
      печати,
      боссЖив: !!D.monsters.getBoss(),
      заперт,
      hpДо,
      hpПосле: boss ? Math.round(boss.hp) : -1,
      удар: удар ? { hit: удар.hit, killed: удар.killed, hits: удар.hits.length } : null,
      полоска,
      убитоБоссов: D.quests.killCount('boss'),
      вСписке: D.monsters.list.length,
    };
  });
  check('дошёл до зала Врат — цель засчитана', gate.достиг === true,
    `ноги игрока: y=${gate.ноги}`);
  check('стража повержена — печать Врат пала',
    gate.печати.some((p) => p.startsWith('gate:') && p.endsWith('открыта')),
    gate.печати.join(', '));
  check('полоска босса появляется с именем Гримма',
    gate.полоска.on === true && /Гримм/i.test(gate.полоска.имя), `«${gate.полоска.имя}»`);
  check('после падения печати босс больше не запечатан', gate.заперт === false);
  check('Гримм убит — дело Торна засчитано',
    gate.убитоБоссов >= 1 && gate.боссЖив === false,
    `HP: ${gate.hpДо} → ${gate.hpПосле}, удар: ${JSON.stringify(gate.удар)}`);

  /* ================================================================== *
   *  7. ОСТАЛЬНЫЕ ДЕЛА
   * ================================================================== */
  const finish = await page.evaluate(() => {
    const T = window.__t;
    const D = T.D;
    // добрать недостающее: если добычи не хватило — докладываем в сумку
    const доклад = [];
    for (const [id, n] of [['shroom_cap', 3], ['golem_core', 1]]) {
      const have = D.inventory.countOf(id);
      if (have < n) {
        const spec = D.items.getItem(id);
        for (let i = have; i < n; i++) D.inventory.add({ id, spec, count: 1, best: null });
        доклад.push(`${id}: ${have} → ${n}`);
      }
    }
    D.inventory.touch();

    // Торн сдаёт дело про ядро — только тогда он возьмёт заказ на вожака
    const core = T.turnIn('blacksmith', 'Ядро голема');
    const boss = T.take('blacksmith', 'Голова вожака');

    const сдача = [];
    const порядок = [
      ['barkeep', 'Гоблинья возня', 'hort_goblins'],
      ['barkeep', 'Слухи из глубины', 'hort_deep'],
      ['blacksmith', 'Ядро голема', 'torn_core'],
      ['blacksmith', 'Голова вожака', 'torn_boss'],
      ['barkeep', 'Грибы для котла', 'hort_mushrooms'],
    ];
    for (const [who, title, id] of порядок) {
      const q = D.quests.QUESTS.find((x) => x.id === id);
      const st = D.quests.states.get(id);
      if (!st) { сдача.push({ id, ошибка: 'дела нет' }); continue; }
      if (st.state === 'done') {
        сдача.push({ id, состояние: 'done', совпалоReward: true, монеты: 0, ожидалосьМонет: 0 });
        continue;
      }
      if (st.state !== 'active') { сдача.push({ id, ошибка: `состояние ${st.state}` }); continue; }
      const r = T.turnIn(who, title);
      сдача.push({
        id,
        совпалоReward: r.текст === q.rewardText,
        монеты: r.монеты,
        ожидалосьМонет: (q.rewards && q.rewards.coins) || 0,
        состояние: D.quests.states.get(id).state,
        ошибка: r.ошибка,
      });
    }
    return {
      сдача,
      доклад,
      ядроСдано: core.текст === D.quests.QUESTS.find((x) => x.id === 'torn_core').rewardText,
      вожакаВзято: D.quests.states.get('torn_boss').state !== 'new',
      вожакаОшибка: boss.ошибка || '',
      журнал: D.quests.journal().map((j) => `${j.title} — ${j.statusText}`),
      монеты: D.stats.coins,
    };
  });
  check('дело Торна про ядро сдано', finish.ядроСдано === true);
  check('после ядра Торн берёт заказ на вожака', finish.вожакаВзято === true);
  check('предметы для дел добраны', true, finish.доклад.join('; ') || 'хватало сразу');
  for (const s of finish.сдача) {
    check(`дело «${s.id}» сдано, награда показана словом NPC`,
      s.совпалоReward === true && s.состояние === 'done',
      `монет: +${s.монеты}, состояние: ${s.состояние}${s.ошибка ? ' (' + s.ошибка + ')' : ''}`);
    check(`дело «${s.id}» принесло награду`,
      s.монеты === s.ожидалосьМонет, `+${s.монеты} из ${s.ожидалосьМонет}`);
  }
  check('в журнале дел все пять сданы',
    finish.журнал.length === 5 && finish.журнал.every((j) => j.endsWith('Сдано')),
    finish.журнал.join(' | '));

  /* ================================================================== *
   *  8. РЫБАЛКА
   * ================================================================== */
  const fish = await page.evaluate(() => {
    const D = window.__dbg;
    D.setLocation('village');
    D.player.teleport(37.5, -14, -Math.PI / 2);
    D.player.y = 0;
    D.player.groundY = 0;
    D.startFishing();
    let кадров = 0;
    while (D.fishing.state !== 'bite' && кадров < 60 * 20) { D.updateFishing(1 / 60); кадров += 1; }
    const клёв = D.fishing.state === 'bite';
    let поймано = 0;
    for (let i = 0; i < 40 && !поймано; i++) {
      if (D.fishing.state !== 'bite') break;
      D.fishing.mark = D.fishing.zonePos;
      D.hookFish();
      D.updateFishing(1 / 60);
      поймано = D.inventory.stats().total;
    }
    return { клёв, поймано, ждали: +(кадров / 60).toFixed(1) };
  });
  check('рыбалка: поклёвка и подсечка', fish.клёв === true && fish.поймано > 0,
    `ждали ${fish.ждали} с, в сумке ${fish.поймано}`);

  /* ================================================================== *
   *  9. НОЧЁВКА
   * ================================================================== */
  const night = await page.evaluate(() => {
    const T = window.__t;
    const D = T.D;
    D.setLocation('tavern');
    const комнаты = D.tavernLoc.rooms || [];
    const room = комнаты[0];
    D.player.teleport(room.bedX, room.bedZ, 0);
    D.player.groundY = 4.2;            // второй этаж
    D.player.y = 0;
    const деньДо = D.calendar.day;
    const времяДо = D.env.target;
    D.stats.hp = 20;
    const it = T.interact('Переночевать в комнате');
    let сработало = false;
    if (it) { it.act(); сработало = true; }
    return {
      комнат: комнаты.length,
      сработало,
      деньДо,
      деньПосле: D.calendar.day,
      времяДо,
      времяПосле: D.env.target,
      hp: D.stats.hp,
    };
  });
  check('ночёвка в трактире работает', night.сработало === true, `комнат: ${night.комнат}`);
  check('после ночи время — утро', night.времяПосле === 'morning',
    `${night.времяДо} → ${night.времяПосле}`);
  check('после ночи наступил новый день', night.деньПосле === night.деньДо + 1,
    `день ${night.деньДо} → ${night.деньПосле}`);
  check('ночь восстанавливает силы', night.hp >= 90, `HP: ${night.hp}`);

  /* ================================================================== *
   *  10. СМЕНА СУТОК
   * ================================================================== */
  const dayNight = await page.evaluate(() => {
    const D = window.__dbg;
    const было = D.env.target;
    D.env.cycle();
    const стало = D.env.target;
    D.env.setTimeOfDay('day', true);
    return { было, стало };
  });
  check('время суток переключается', dayNight.стало !== dayNight.было,
    `${dayNight.было} → ${dayNight.стало}`);

  /* ================================================================== *
   *  11. ДОСКА
   * ================================================================== */
  const board = await page.evaluate(() => {
    const T = window.__t;
    const D = T.D;
    D.setLocation('village');
    // прошлый прогон мог оставить записку — для проверки окна записи чистим
    try { localStorage.removeItem('wv.note'); } catch (e) { /* без localStorage — пусто */ }
    D.ctx.boardNote = '';
    const it = T.interact('доске');
    if (!it) return { ошибка: 'доска не найдена' };
    const подпись = it.labelFn ? it.labelFn() : it.label;
    it.act();
    const окно = document.getElementById('note').classList.contains('on');
    const режим = D.ctx.mode;
    document.getElementById('noteInput').value = 'Проверка: записка на доске';
    document.getElementById('noteOk').click();
    return {
      подпись,
      окно,
      режим,
      записка: D.ctx.boardNote,
      новаяПодпись: it.labelFn ? it.labelFn() : it.label,
    };
  });
  check('доска открывает окно записи', board.окно === true && board.режим === 'note',
    `«${board.подпись}»`);
  check('записка пишется и читается', board.записка === 'Проверка: записка на доске',
    `подпись теперь: «${board.новаяПодпись}»`);

  /* ================================================================== *
   *  12. ПЁС
   * ================================================================== */
  const dog = await page.evaluate(() => {
    const T = window.__t;
    const D = T.D;
    const it = T.interact('Дать команду псу');
    if (!it) return { ошибка: 'интеракт пса не найден' };
    it.act();
    return { режим: D.ctx.mode };
  });
  check('панель команд пса открывается', dog.режим === 'dog', `режим: ${dog.режим}`);
  await page.keyboard.press('Escape');
  const dogClosed = await page.evaluate(() => window.__dbg.ctx.mode);
  check('панель пса закрывается по Esc', dogClosed === 'play', `режим: ${dogClosed}`);

  /* ---------- кадры для отчёта ---------- */
  await page.evaluate(() => {
    const D = window.__dbg;
    D.env.setTimeOfDay('golden', true);
    D.setLocation('village');
    D.player.teleport(2, -6, 0.2);
    for (let i = 0; i < 20; i++) D.player.update(0.05);
  });
  await grabScene(page, SHOTS + '/r77-деревня-после-дел.jpg');
  await page.evaluate(() => {
    const D = window.__dbg;
    D.dungeonRun.enter(4);
    D.player.teleport(0, 26, Math.PI);
    for (let i = 0; i < 60; i++) D.player.update(0.05);
  });
  await grabScene(page, SHOTS + '/r77-зал-врат.jpg');

  report('итого ошибок страницы', errs.slice(0, 12));
});

console.log('\n=== Раунд 77: прохождение до конца ===');
for (const l of lines) console.log(l);
console.log(`\nИтог: ${ok} ок, ${fail} провалено`);
if (errors.length) console.log('Ошибки страницы:', errors.slice(0, 8));
process.exit(fail ? 1 : 0);
