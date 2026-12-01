const E = require('./engine.js');
let fails = 0;
function eq(name, got, want) {
  const ok = Math.abs(got - want) < 1e-6;
  if (!ok) { fails++; console.log('FAIL', name, 'got', got, 'want', want); }
  else console.log('ok  ', name, '=', got);
}

// --- как в таблице (активные копилки из листа) ---
const r = E.compute();
const row6 = E.calcRow(r.data, r.settings, 6000);
eq('6000 → поступление', row6.b, 5790);
eq('6000 → налог', row6.tax, 300);
eq('6000 → фарма', row6.pharma, 0);
eq('6000 → уход', row6.care, 600);
eq('6000 → долг', row6.debt, 1500);
eq('6000 → свободные', row6.free, 3390);

eq('1000 → комиссия мин 40', E.calcRow(r.data, r.settings, 1000).b, 960);
eq('25000 → налог', E.calcRow(r.data, r.settings, 25000).tax, 1300);
eq('15500 → поступление (целые ₽)', E.calcRow(r.data, r.settings, 15500).b, 14957);
eq('15500 → налог', E.calcRow(r.data, r.settings, 15500).tax, 800);

// --- при нулевых копилках: как в таблице (E11 должно быть 0!) ---
const fresh = { accumulators:{tax:0,pharma:0,care:0,debt:0}, earnings: [] };
const f11 = E.calcRow(fresh, E.normalizeSettings(), 15500);
eq('15500 свежие → фарма', f11.pharma, 500);
eq('15500 свежие → уход 0 (фарма не полна)', f11.care, 0);
eq('15500 свежие → долг', f11.debt, 3900);
eq('15500 свежие → свободные (целые ₽)', f11.free, 9757);

// --- копилки заполняются пошагово ---
let d = { accumulators:{tax:0,pharma:0,care:0,debt:0}, earnings: [] };
E.applyEarning(d, E.normalizeSettings(), 6000);
E.applyEarning(d, E.normalizeSettings(), 4000);
E.applyEarning(d, E.normalizeSettings(), 6000);
E.applyEarning(d, E.normalizeSettings(), 2000);
eq('копилка налога', d.accumulators.tax, 900);
eq('копилка фармы', d.accumulators.pharma, 1500);
eq('копилка ухода', d.accumulators.care, 0);
eq('копилка долга', d.accumulators.debt, 4500);

// --- цели ---
const need = E.solveForGoal(20000, r.data, r.settings);
const checkGoal = E.calcRow(r.data, r.settings, need);
const freeAfter = checkGoal.free - (checkGoal.a * r.settings.unforeseen.pct + E.sumPayments(r.settings, 'incl'));
if (freeAfter < 20000) { fails++; console.log('FAIL цель: свободно', freeAfter); } else console.log('ok   цель 20000 → нужно', need, 'свободно останется', Math.round(freeAfter));

// --- комиссия с копейками ---
eq('3333 → поступление (целые ₽)', E.calcRow(r.data, r.settings, 3333).b, 3333 - 117);
eq('1100 → поступление (38.5 → мин 40)', E.calcRow(r.data, r.settings, 1100).b, 1060);

// --- normalizeSettings сохраняет лимиты из частичного объекта ---
const s2 = E.normalizeSettings({ pharma: { max: 700 } });
eq('pharma.max из частичного', s2.pharma.max, 700);
eq('pharma.limit дефолт', s2.pharma.limit, 1500);
eq('pharma.pct дефолт', s2.pharma.pct, 0.1);


// --- новое: комиссия/налог считаются даже при выключенных галочках ---
const sOff = E.normalizeSettings({ enabled: { tax: false }, fees: { enabled: false } });
const rowOff = E.calcRow(r.data, sOff, 6000);
eq('налог считается при выключенном флаге', rowOff.tax, 300);
eq('комиссия считается при выключенном флаге', rowOff.fee, 210);

// --- новое: свой список сумм ---
const sPres = E.normalizeSettings({ sumPresets: [5000, 12000, 20000] });
const rPres = E.compute({}, sPres);
eq('свой список сумм: строк', rPres.sumPresets.length, 3);

// --- новое: цели через долю ---
const rGoals = E.compute();
const share = rGoals.goalsSharePct;
if (share > 0) {
  const need = rGoals.goals[0].need;
  const cost = rGoals.goals[0].cost;
  console.log('ok   цель: стоимость', cost, '→ нужно', need, 'при доле', share + '%');
  if (need * share / 100 < cost) { fails++; console.log('FAIL цель: не хватает'); }
}

// --- новое: «Уйдёт на долг» в заработках = столбец «Долг» в авторасчёте ---
// Раньше долг в блоке заработков считался от валовой суммы (16000 × 25% = 4000),
// а в таблице — от поступления (15440 × 25% = 3860 → 3900). Числа расходились.
{
  const sBug = E.normalizeSettings({});
  const dBug = {
    accumulators: { tax: 0, pharma: 1500, care: 0, debt: 0 },
    earnings: [{ payment: 'x', amount: 16000, date: '2026-12-01', split: false }]
  };
  const rBug = E.compute(dBug, sBug);
  const rowBug = E.calcRow(dBug, sBug, 16000);
  eq('долг: заработки = таблица (16000)', rBug.earnings[0].debtPart, rowBug.debt);
  console.log('ok   долг 16000: таблица =', rowBug.debt, ', заработки =', rBug.earnings[0].debtPart);
}

console.log(fails === 0 ? '\nВСЕ ТЕСТЫ ПРОЙДЕНЫ' : '\nЕСТЬ ОШИБКИ: ' + fails);
process.exit(fails ? 1 : 0);
