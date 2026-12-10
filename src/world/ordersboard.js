/**
 * ============================================================================
 *  ДОСКА ЗАКАЗОВ
 * ============================================================================
 *
 *  На площади стоит широкий щит, а на нём — записки жителей: кому что
 *  нужно и сколько за это платят. Записки меняются каждый день: утром на
 *  доске одни заказы, к вечеру другие.
 *
 *  Сама надпись рисуется на canvas и натягивается на плоскость — как
 *  записка на старой доске у дома игрока. Так текст виден с любого
 *  расстояния и не мигает.
 *
 *  @module world/ordersboard
 */

import * as THREE from 'three';
import { Builder, box, cyl, mat } from './geo.js';
import { t } from '../i18n.js';

/** Ширина полоски бумаги. */
const PAPER_W = 0.64;
/** Высота полоски бумаги. */
const PAPER_H = 0.46;

/**
 * Нарисовать записку на canvas.
 *
 * @param {HTMLCanvasElement} canvas холст
 * @param {object} offer заказ: { who, title, need, reward }
 * @param {number} index номер записки (для лёгкого разброса бумаги)
 */
function drawPaper(canvas, offer, index) {
  const c = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  c.clearRect(0, 0, w, h);
  // бумага
  const shades = ['#e7dcc0', '#dfd3b4', '#e9e0c8', '#dcd0ae'];
  c.fillStyle = shades[index % shades.length];
  c.fillRect(0, 0, w, h);
  // пятна и складка
  c.fillStyle = 'rgba(120,96,58,.08)';
  for (let i = 0; i < 26; i++) {
    c.fillRect(Math.random() * w, Math.random() * h, 4 + Math.random() * 26, 2 + Math.random() * 6);
  }
  c.strokeStyle = 'rgba(90,70,40,.35)';
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(w * 0.5, 0);
  c.lineTo(w * 0.5 + 6, h);
  c.stroke();
  // край
  c.strokeStyle = 'rgba(70,54,30,.55)';
  c.lineWidth = 4;
  c.strokeRect(2, 2, w - 4, h - 4);

  c.textAlign = 'center';
  // кто
  c.fillStyle = 'rgba(38,28,18,.92)';
  c.font = 'italic 30px Georgia, serif';
  c.fillText(t(String(offer.who || '')), w / 2, 44);
  // что
  c.font = 'italic 25px Georgia, serif';
  c.fillStyle = 'rgba(38,28,18,.82)';
  c.fillText(t(String(offer.title || '')), w / 2, 84);
  // сколько
  c.font = '25px Georgia, serif';
  c.fillStyle = 'rgba(30,22,14,.9)';
  c.fillText(t(String(offer.need || '')), w / 2, 126);
  // награда
  c.font = 'italic 26px Georgia, serif';
  c.fillStyle = 'rgba(112,62,28,.95)';
  c.fillText(String(offer.reward) + ' ' + t('зол.'), w / 2, 166);
}

/**
 * Портрет доски для окна разговора.
 *
 * Рисуется на canvas: лист пергамента с булавкой и двумя строками
 * «рукописи» — чтобы окно не зияло пустым квадратом.
 *
 * @param {number} px сторона картинки в пикселях
 * @returns {HTMLCanvasElement|null} портрет или null вне браузера
 */
export function boardIcon(px = 96) {
  if (typeof document === 'undefined') return null;
  const size = Math.max(24, Math.round(px || 96));
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d');
  const u = size / 96;

  const bg = c.createLinearGradient(0, 0, 0, size);
  bg.addColorStop(0, '#4a3a28');
  bg.addColorStop(1, '#1d150e');
  c.fillStyle = bg;
  c.fillRect(0, 0, size, size);

  // лист
  c.fillStyle = '#e0d3ae';
  c.beginPath();
  c.moveTo(20 * u, 16 * u);
  c.lineTo(76 * u, 16 * u);
  c.lineTo(76 * u, 80 * u);
  c.lineTo(20 * u, 80 * u);
  c.closePath();
  c.fill();
  c.strokeStyle = 'rgba(90,70,40,.5)';
  c.lineWidth = 2 * u;
  c.stroke();
  // строки «рукописи»
  c.strokeStyle = 'rgba(60,44,26,.65)';
  c.lineWidth = 2.2 * u;
  for (let i = 0; i < 4; i++) {
    const y = (32 + i * 13) * u;
    c.beginPath();
    c.moveTo(28 * u, y);
    c.lineTo(i === 3 ? 56 * u : 68 * u, y);
    c.stroke();
  }
  // булавка
  c.fillStyle = '#9c3b2c';
  c.beginPath();
  c.arc(48 * u, 16 * u, 6 * u, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = 'rgba(255,255,255,.45)';
  c.beginPath();
  c.arc(46 * u, 14 * u, 2 * u, 0, Math.PI * 2);
  c.fill();
  // перо
  c.strokeStyle = '#c9b79a';
  c.lineWidth = 3 * u;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(84 * u, 74 * u);
  c.lineTo(66 * u, 34 * u);
  c.stroke();
  c.fillStyle = '#e6dcc2';
  c.beginPath();
  c.moveTo(66 * u, 34 * u);
  c.lineTo(60 * u, 44 * u);
  c.lineTo(66 * u, 42 * u);
  c.closePath();
  c.fill();

  return canvas;
}

/**
 * Доска заказов.
 *
 * @param {object} M материалы мира
 * @param {{w?: number, h?: number, postH?: number, max?: number}} [opts] параметры
 * @returns {{group: THREE.Group, setOffers: Function}} доска
 */
export function ordersBoard(M, opts = {}) {
  const { w = 2.7, h = 1.35, postH = 1.5, max = 6 } = opts;

  const B = new Builder();
  // столбы
  for (const s of [-1, 1]) {
    B.add(cyl(0.09, 0.12, postH, 8), 'timber',
      mat(s * (w / 2 - 0.14), postH / 2, 0, 0, 0, 0, 1));
  }
  // щит
  B.add(box(w, h, 0.07, 1.2), 'plank', mat(0, postH, -0.03));
  // рама
  B.add(box(w + 0.14, 0.1, 0.12, 1), 'timber', mat(0, postH + h / 2 + 0.06, 0.01));
  B.add(box(w + 0.14, 0.1, 0.12, 1), 'timber', mat(0, postH - h / 2 - 0.06, 0.01));
  for (const s of [-1, 1]) {
    B.add(box(0.1, h + 0.2, 0.12, 1), 'timber', mat(s * (w / 2 + 0.02), postH, 0.01));
  }
  // двускатная крыша над щитом
  const roofW = w + 0.5;
  const slope = 0.52;
  const len = Math.hypot(roofW / 2, slope);
  for (const s of [-1, 1]) {
    const m = new THREE.Matrix4();
    m.makeRotationX(s * 0.42);
    m.setPosition(0, postH + h / 2 + 0.16, s * 0.24);
    B.add(box(len, 0.06, 0.72, 1), 'thatch', m);
  }
  const group = B.build(M, null, { name: 'ordersBoard' });

  /* --- записки --- */
  const papers = [];
  const cols = 3;
  for (let i = 0; i < max; i++) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 192;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const p = new THREE.Mesh(
      new THREE.PlaneGeometry(PAPER_W, PAPER_H),
      new THREE.MeshStandardMaterial({
        map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.22,
        roughness: 0.95, metalness: 0, transparent: true,
      }),
    );
    const col = i % cols;
    const row = Math.floor(i / cols);
    p.position.set(
      (col - (cols - 1) / 2) * (w / cols) * 0.94,
      postH + (row === 0 ? h * 0.2 : -h * 0.2),
      0.02,
    );
    p.rotation.z = (Math.random() - 0.5) * 0.12;
    p.castShadow = false;
    p.receiveShadow = true;
    p.visible = false;
    p.userData.canvas = canvas;
    p.userData.tex = tex;
    group.add(p);
    papers.push(p);
  }

  /**
   * Показать на доске сегодняшние заказы.
   *
   * @param {Array<object>} offers заказы: { who, title, need, reward }
   */
  function setOffers(offers) {
    const list = Array.isArray(offers) ? offers : [];
    for (let i = 0; i < papers.length; i++) {
      const p = papers[i];
      const offer = list[i];
      if (!offer) {
        p.visible = false;
        continue;
      }
      drawPaper(p.userData.canvas, offer, i);
      p.userData.tex.needsUpdate = true;
      p.visible = true;
    }
  }

  return { group, setOffers };
}
