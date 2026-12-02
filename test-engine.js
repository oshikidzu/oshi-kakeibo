const E = require('./engine.js');
let fails = 0;
function eq(name, got, want) {
  const ok = Math.abs(got - want) < 1e-6;
  if (!ok) { fails++; console.log('FAIL', name, 'got', got, 'want', want); }
  else console.log('ok  ', name, '=', got);
}

// --- как в таблице (активные копилки из листа) ---
const r = E.compute({ earnings: [], accumulators: {tax: 900, pharma: 1500, care: 0, debt: 4500} });
const row6 = E.calcRow(r.data, r.settings, 6000);
eq('6000 → поступление', row6.b, 5790);
eq('6000 → налог', row6.tax, 300);
eq('6000 → фарма', row6.pharma, 0);
eq('6000 → уход', row6.care, 600);
eq('6000 → долг', row6.debt, 1500);
eq('6000 → свободные', row6.free, 2790);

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
eq('15500 свежие → свободные (целые ₽)', f11.free, 8157);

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
const freeAfter = checkGoal.free - E.sumPayments(r.settings, 'incl');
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

// Непредвиденные вычитаются из свободных в таблице ровно один раз.
{
  const data = {earnings:[{payment:'Тест',amount:10000,date:'2025-01-01',split:false}],accumulators:{tax:0,pharma:0,care:0,debt:0},extraPayments:[]};
  const on = E.compute(data, {payments:[], enabled:{unforeseen:true}});
  const off = E.compute(data, {payments:[], enabled:{unforeseen:false}});
  eq('непредвиденные в таблице включены', E.calcRow(on.data,on.settings,10000).unforeseen,1000);
  eq('непредвиденные выключены', E.calcRow(off.data,off.settings,10000).unforeseen,0);
  eq('разница свободных в таблице', E.calcRow(off.data,off.settings,10000).free - E.calcRow(on.data,on.settings,10000).free,1000);
  const withPayment = E.compute(data, {payments:[{name:'Пример',amount:300,include:true}], enabled:{unforeseen:true}});
  eq('реальные свободные = таблица, платежи отдельно', withPayment.free, E.calcRow(withPayment.data,withPayment.settings,10000).free);
  eq('отложенные = все категории без платежей', withPayment.deferred,4500);
  eq('сохранение поступления: отложенные + свободные', withPayment.deferred+withPayment.free,9650);
  eq('доля целей без повторного вычитания', withPayment.goalsSharePct, E.effectiveGoalShare(withPayment.data,withPayment.settings));
  eq('отложенные отличаются на непредвиденные', on.deferred - off.deferred,1000);
  eq('свободные реальные отличаются на непредвиденные', off.free - on.free,1000);
  if (off.goalsSharePct <= on.goalsSharePct) { fails++; console.log('FAIL непредвиденные и цели'); }
  else console.log('ok   исключение непредвиденных учтено в целях');
  if (E.normalizeSettings({enabled:{tax:true}}).enabled.unforeseen !== true) { fails++; console.log('FAIL совместимость старых настроек'); }
  else console.log('ok   старые настройки сохраняют включённые непредвиденные');
}

// Режим карты не начисляет комиссию и сохраняет остальные настройки.
{
  const data = {earnings:[{payment:'Тест',amount:10000,date:'2025-01-01',split:false}],accumulators:{tax:0,pharma:0,care:0,debt:0},extraPayments:[]};
  const normal = E.compute(data, {payments:[],fees:{feePct:0.035,feeMin:40,roundStep:100}});
  const card = E.compute(data, {payments:[],fees:{feePct:0.035,feeMin:40,roundStep:100,cardNoFee:true}});
  const normalRow = E.calcRow(normal.data,normal.settings,10000);
  const cardRow = E.calcRow(card.data,card.settings,10000);
  eq('обычная комиссия', normalRow.fee,350);
  eq('карта: комиссия', cardRow.fee,0);
  eq('карта: поступление равно заработку', cardRow.b,10000);
  eq('карта: свободные выросли на комиссию', cardRow.free-normalRow.free,350);
  eq('карта: реальные свободные выросли на комиссию', card.free-normal.free,350);
  eq('карта: округление сохранено', card.settings.fees.roundStep,100);
  if (card.settings.fees.cardNoFee !== true || E.normalizeSettings({fees:{enabled:false}}).fees.cardNoFee !== false || card.goalsSharePct <= normal.goalsSharePct) {
    fails++; console.log('FAIL режим карты / совместимость / цели');
  } else console.log('ok   режим карты, старые настройки и расчёт целей');
}

// Новые пользователи не видят копилки на главной, свой выбор сохраняется.
{
  const fresh = E.normalizeSettings({});
  const saved = E.normalizeSettings({mainBlocks:{kopilki:true}});
  if (fresh.mainBlocks.kopilki !== false || saved.mainBlocks.kopilki !== true) {
    fails++; console.log('FAIL копилки на главной по умолчанию');
  } else console.log('ok   копилки по умолчанию выключены, свой выбор сохранён');
}

// Тема сохраняется при нормализации настроек; старые данные остаются светлыми.
{
  if (E.normalizeSettings({theme:'dark'}).theme !== 'dark' || E.normalizeSettings({}).theme !== 'light') {
    fails++; console.log('FAIL сохранение темы');
  } else console.log('ok   тема и совместимость прежних настроек');
}

// Примеры предназначены только для первого запуска; сохранённые записи не заменяются.
{
  const sample = E.compute();
  if (!sample.data.earnings.every(e => e.payment.startsWith('Пример:')) ||
      !sample.data.extraPayments.every(p => p.note.startsWith('Пример:')) ||
      !sample.settings.goals.every(g => g.title.startsWith('Пример:')) ||
      !sample.settings.payments.every(p => p.name.startsWith('Пример:'))) {
    fails++; console.log('FAIL примеры первого запуска');
  } else console.log('ok   примеры первого запуска помечены');
  const saved = E.compute({ earnings: [{ payment: 'Своя запись', amount: 1234, date: '2025-01-01', split: false }],
    extraPayments: [{date:'2025-01-01',amount:-10,note:'Свой комментарий'}],
    accumulators: {tax:11,pharma:22,care:33,debt:44} },
    { goals: [{title:'Своя цель',cost:500}], payments: [{name:'Свой платёж',amount:100}] });
  if (saved.data.earnings[0].payment !== 'Своя запись' || saved.data.extraPayments[0].note !== 'Свой комментарий' ||
      saved.data.accumulators.tax !== 11 || saved.settings.goals[0].title !== 'Своя цель' || saved.settings.payments[0].name !== 'Свой платёж') {
    fails++; console.log('FAIL сохранённые данные');
  } else console.log('ok   сохранённые данные не заменены примерами');
}

console.log(fails === 0 ? '\nВСЕ ТЕСТЫ ПРОЙДЕНЫ' : '\nЕСТЬ ОШИБКИ: ' + fails);
process.exit(fails ? 1 : 0);
