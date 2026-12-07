#!/usr/bin/env node
/**
 *  Раунд 79: разбор английского словаря — где канцелярит и где ASCII-апостроф.
 */
import fs from 'node:fs';

const files = fs.readdirSync('src/i18n').filter((n) => /^en.*\.js$/.test(n)).sort();
const out = {};
for (const f of files) {
  const src = fs.readFileSync('src/i18n/' + f, 'utf8');
  const re = /^\s*(['"`])([\s\S]*?)\1\s*:\s*(['"`])([\s\S]*?)\3\s*,?\s*$/gm;
  let m;
  while ((m = re.exec(src))) out[m[2]] = m[4];
}
console.log('ключей:', Object.keys(out).length);

const pats = [
  ['do not', /\bdo not\b/i], ['does not', /\bdoes not\b/i], ['is not', /\bis not\b/i],
  ['are not', /\bare not\b/i], ['was not', /\bwas not\b/i], ['were not', /\bwere not\b/i],
  ['it is', /\bit is\b/i], ['that is', /\bthat is\b/i], ['there is', /\bthere is\b/i],
  ['there are', /\bthere are\b/i], ['you will', /\byou will\b/i], ['you are', /\byou are\b/i],
  ['you have', /\byou have\b/i], ['will not', /\bwill not\b/i], ['would not', /\bwould not\b/i],
  ['cannot', /\bcannot\b/i], ['can not', /\bcan not\b/i], ['could not', /\bcould not\b/i],
  ['I am', /\bI am\b/i], ['he is', /\bhe is\b/i], ['she is', /\bshe is\b/i],
  ['they are', /\bthey are\b/i], ['we are', /\bwe are\b/i],
  ['would have', /\bwould have\b/i], ['has been', /\bhas been\b/i], ['have been', /\bhave been\b/i],
  ['shall', /\bshall\b/i], ['ought to', /\bought to\b/i],
];
const hits = [];
for (const [k, v] of Object.entries(out)) {
  const bad = pats.filter((p) => p[1].test(v)).map((p) => p[0]);
  if (bad.length) hits.push({ key: k, val: v, bad });
}
console.log('канцелярских значений:', hits.length);
const ascii = Object.entries(out).filter(([, v]) => v.includes("'")).length;
console.log('значений с ASCII-апострофом:', ascii);
console.log('значений с типографским апострофом:', Object.values(out).filter((v) => v.includes('\u2019')).length);
fs.writeFileSync('dev/r79_en_stiff.json', JSON.stringify(hits, null, 1));
console.log('список — dev/r79_en_stiff.json');
