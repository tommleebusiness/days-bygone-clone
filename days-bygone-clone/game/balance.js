// =====================
//  БАЛАНС (в духе оригинала)
//  Врагов HP растёт экспоненциально от дня, золото чуть медленнее,
//  апгрейды дорожают экспоненциально, сила растёт линейно-экспоненциально.
// =====================

export const BAL = {
  // --- Волны и дни ---
  wavesPerDay: 5,               // волн в игровых сутках
  waveBreakSec: 3.0,            // пауза между волнами
  enemiesBase: 4,               // врагов в первой волне
  enemiesPerDay: 2.0,           // +врагов за день (было 1.6)
  enemiesCap: 32,               // потолок численности волны (было 26)
  enemyGapSec: 0.9,             // базовый интервал появления
  enemyGapPerDay: 0.05,         // сжатие интервала за день (мин 0.45)
  enemyGapMin: 0.40,

  // --- Враги ---
  // Сложность v4.5: круче рост HP/урона, меньше золота и сжатее интервал.
  enemyHp(day, waveInDay) {
    const dayMult = Math.pow(1.68, day - 1);        // было 1.55
    const waveMult = 1 + waveInDay * 0.18;          // было 0.15
    return Math.ceil(22 * dayMult * waveMult);      // было 18
  },
  enemySpeed(day) {           // px/сек (пиксельное поле 640 шириной)
    return Math.min(74, 21 + day * 2.6);            // было 68 / 20+2.4
  },
  enemyGold(day, isBoss) {
    const g = Math.ceil(5 * Math.pow(1.38, day - 1));  // было 6 / 1.42
    return isBoss ? g * 12 : g;
  },
  enemyDmg(day) {             // урон по стене за контакт
    return Math.ceil(5 * Math.pow(1.56, day - 1));   // было 4 / 1.5
  },
  bossEveryWaves: 5,          // каждый 5-й день — босс-огр в конце дня

  // --- Замок ---
  castleHp: 100,
  castleRegenPerDay: 10,      // ремонт между днями (было 15)

  // --- Лучник ---
  bowBaseDmg: 8,
  bowDmgPerLvl: 1.38,         // множитель урона за уровень (было 1.45 — игра была лёгкой)
  bowBaseCost: 12,
  bowCostGrowth: 1.38,
  fireRateBase: 1.6,          // выстрелов/сек
  fireRatePerLvl: 0.25,
  fireRateCap: 6,
  fireRateBaseCost: 20,
  fireRateCostGrowth: 1.5,
  multishotBaseCost: 120,     // доп. стрелы (веером)
  multishotCostGrowth: 4.2,
  multishotMax: 3,            // итого до 4 стрел
  critChanceBase: 0.05,
  critPerLvl: 0.03,
  critCap: 0.5,
  critBaseCost: 60,
  critCostGrowth: 1.7,
  arrowSpeed: 380,   // замедлены: были слишком быстрыми, полёт не читался
  pierceBaseCost: 400,        // пробитие: стрела летит сквозь врагов
  pierceCostGrowth: 6,

  // --- Эпоха (престиж) ---
  eraLegacy: (era) => ({
    startDmgMult: Math.pow(1.6, era),      // начальный урон растёт
    startGold: 50 * (era + 1),
  }),
};

// Форматирование больших чисел
export function fmt(n) {
  if (n < 1000) return Math.floor(n).toString();
  const units = ['K', 'M', 'B', 'T', 'Qa', 'Qi'];
  let u = -1;
  while (n >= 1000 && u < units.length - 1) { n /= 1000; u++; }
  return n.toFixed(n < 10 ? 2 : 1) + units[u];
}

export function bowCost(lvl) { return Math.ceil(BAL.bowBaseCost * Math.pow(BAL.bowCostGrowth, lvl)); }
export function fireRateCost(lvl) { return Math.ceil(BAL.fireRateBaseCost * Math.pow(BAL.fireRateCostGrowth, lvl)); }
export function multishotCost(lvl) { return Math.ceil(BAL.multishotBaseCost * Math.pow(BAL.multishotCostGrowth, lvl)); }
export function critCost(lvl) { return Math.ceil(BAL.critBaseCost * Math.pow(BAL.critCostGrowth, lvl)); }
export function pierceCost(lvl) { return Math.ceil(BAL.pierceBaseCost * Math.pow(BAL.pierceCostGrowth, lvl)); }
export function enemyGap(day) { return Math.max(BAL.enemyGapMin, BAL.enemyGapSec - (day - 1) * BAL.enemyGapPerDay); }
export function waveCount(day) { return Math.min(BAL.enemiesCap, Math.round(BAL.enemiesBase + (day - 1) * BAL.enemiesPerDay)); }
export function bowDmg(lvl, era) { return BAL.bowBaseDmg * Math.pow(BAL.bowDmgPerLvl, lvl) * BAL.eraLegacy(era).startDmgMult; }
