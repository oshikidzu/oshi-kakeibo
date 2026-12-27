const E = require('./engine.js');
let fails = 0;
function eq(name, got, want) {
  const ok = Math.abs(got - want) < 1e-6;
  if (!ok) { fails++; console.log('FAIL', name, 'got', got, 'want', want); }
  else console.log('ok  ', name, '=', got);
}

// --- как в таблице (активные копилки из листа) ---
const r = E.compute({ earnings: [], accumulators: {tax: 900, pharma: 1500, care: 0, debt: 4500}, debts: [{ id:'base-debt', amount:15000 }] });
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
const fresh = { accumulators:{tax:0,pharma:0,care:0,debt:0}, earnings: [], debts: [{ id:'fresh-debt', amount:15000 }] };
const f11 = E.calcRow(fresh, E.normalizeSettings(), 15500);
eq('15500 свежие → фарма', f11.pharma, 500);
eq('15500 свежие → уход 0 (фарма не полна)', f11.care, 0);
eq('15500 свежие → долг', f11.debt, 3900);
eq('15500 свежие → свободные (целые ₽)', f11.free, 8157);

// --- копилки заполняются пошагово ---
let d = { accumulators:{tax:0,pharma:0,care:0,debt:0}, earnings: [], debts: [{ id:'step-debt', amount:15000 }] };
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
    earnings: [{ payment: 'x', amount: 16000, date: '2026-12-01', split: false }],
    debts: [{ id:'bug-debt', amount:15000 }]
  };
  const rBug = E.compute(dBug, sBug);
  const rowBug = E.calcRow(dBug, sBug, 16000);
  eq('долг: заработки = таблица (16000)', rBug.earnings[0].debtPart, rowBug.debt);
  console.log('ok   долг 16000: таблица =', rowBug.debt, ', заработки =', rBug.earnings[0].debtPart);
}

// Непредвиденные вычитаются из свободных в таблице ровно один раз.
{
  const data = {earnings:[{payment:'Тест',amount:10000,date:'2025-01-01',split:false}],accumulators:{tax:0,pharma:0,care:0,debt:0},extraPayments:[],debts:[{id:'unforeseen-debt',amount:15000}]};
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
      !sample.data.goalPurchases.some(p => p.legacyExtra && p.title.startsWith('Пример:')) ||
      !sample.settings.goals.every(g => g.title.startsWith('Пример:')) ||
      !sample.settings.payments.every(p => p.name.startsWith('Пример:'))) {
    fails++; console.log('FAIL примеры первого запуска');
  } else console.log('ok   примеры первого запуска помечены');
  const saved = E.compute({ earnings: [{ payment: 'Своя запись', amount: 1234, date: '2025-01-01', split: false }],
    extraPayments: [{date:'2025-01-01',amount:-10,note:'Свой комментарий'}],
    accumulators: {tax:11,pharma:22,care:33,debt:44} },
    { goals: [{title:'Своя цель',cost:500}], payments: [{name:'Свой платёж',amount:100}] });
  if (saved.data.earnings[0].payment !== 'Своя запись' || !saved.data.goalPurchases.some(p => p.legacyExtra && p.title === 'Свой комментарий' && p.cost === 10) ||
      saved.data.extraPayments.length !== 0 || saved.data.accumulators.tax !== 11 || saved.settings.goals[0].title !== 'Своя цель' || saved.settings.payments[0].name !== 'Свой платёж') {
    fails++; console.log('FAIL сохранённые данные');
  } else console.log('ok   сохранённые данные не заменены примерами');
}

// Ручные долги: общий остаток уменьшается только на связанные погашения.
{
  const data = {
    earnings: [],
    debts: [
      { id:'debt-a', date:'2026-01-01', amount:10000, note:'Маме' },
      { id:'debt-b', date:'2026-01-02', amount:5000, note:'За покупку' }
    ],
    debtRepayments: [
      { id:'repay-a', debtId:'debt-a', date:'2026-01-03', amount:2500, note:'Частично' },
      { id:'repay-b', debtId:'debt-b', date:'2026-01-04', amount:1000, note:'' }
    ],
    goalPurchases: [{ id:'purchase-a', title:'Телефон', cost:20000, paymentMethod:'Долг', tags:['Хотелки'], priority:'8 из 10' }]
  };
  const result = E.compute(data, {});
  eq('ручные долги: исходная сумма', result.debt.original, 15000);
  eq('ручные долги: погашено', result.debt.repaid, 3500);
  eq('ручные долги: общий остаток', result.debt.total, 11500);
  eq('ручные долги: остаток первой строки', result.debts[0].remaining, 7500);
  eq('лимит копилки равен остатку долгов', result.debt.limit, 11500);
  eq('ручные долги не меняют процент копилки', E.calcRow(result.data, result.settings, 10000).debt, 2500);
  eq('остаток до динамического лимита', result.debt.realDebt, 11500);
  E.applyEarning(result.data, result.settings, 10000);
  eq('заработок 10000 добавляет 2500 в копилку долга', result.data.accumulators.debt, 2500);
  const afterDebtSaving = E.compute(result.data, result.settings);
  eq('остаток копилки после заработка', afterDebtSaving.debt.realDebt, 9000);
  E.adjustDebtAccumulator(result.data, -2000);
  eq('погашение 2000 вычитает из копилки', result.data.accumulators.debt, 500);
  E.adjustDebtAccumulator(result.data, 2000);
  eq('удаление погашения возвращает в копилку', result.data.accumulators.debt, 2500);
  E.adjustDebtAccumulator(result.data, -10000);
  eq('копилка не становится отрицательной', result.data.accumulators.debt, 0);
  if (result.goalPurchases[0].paymentMethod !== 'Долг' || result.goalPurchases[0].tags[0] !== 'Хотелки' || !result.data.debts[0].id) {
    fails++; console.log('FAIL сохранение истории покупок и идентификаторов долгов');
  } else console.log('ok   история покупок и идентификаторы долгов сохраняются');
  const empty = E.normalizeData({});
  if (!Array.isArray(empty.goalPurchases) || !Array.isArray(empty.debts) || !Array.isArray(empty.debtRepayments)) {
    fails++; console.log('FAIL совместимость старых данных');
  } else console.log('ok   старые данные получают пустые новые массивы');
}

// Нулевой и небольшой остаток долга управляют расчётом, но не стирают накопления.
{
  const capped = E.compute({ earnings: [], debts: [{ id:'small', amount:1000 }],
    accumulators: { tax:0, pharma:0, care:0, debt:0 } }, {});
  eq('небольшой долг задаёт лимит', capped.debt.total, 1000);
  eq('начисление ограничено остатком долга', E.calcRow(capped.data, capped.settings, 10000).debt, 1000);
  E.applyEarning(capped.data, capped.settings, 10000);
  eq('копилка долга заполняется до остатка', capped.data.accumulators.debt, 1000);
  eq('после заполнения остаток до лимита равен нулю', E.compute(capped.data, capped.settings).debt.realDebt, 0);

  const noDebt = E.compute({ earnings: [], debts: [],
    accumulators: { tax:0, pharma:0, care:0, debt:500 } }, {});
  eq('при нулевом долге лимит равен нулю', noDebt.debt.total, 0);
  eq('при нулевом долге долг не вычитается', E.calcRow(noDebt.data, noDebt.settings, 10000).debt, 0);
  if (!noDebt.debt.empty) { fails++; console.log('FAIL нулевой долг должен быть помечен пустым'); }
  E.applyEarning(noDebt.data, noDebt.settings, 10000);
  eq('нулевой долг не стирает ранее накопленное', noDebt.data.accumulators.debt, 500);

  const settled = E.compute({ earnings: [], debts: [{ id:'settled', amount:100 }],
    debtRepayments: [{ id:'settled-repayment', debtId:'settled', amount:100 }],
    accumulators: { tax:0, pharma:0, care:0, debt:0 } }, {});
  eq('полностью погашенный долг имеет нулевой остаток', settled.debt.total, 0);
  eq('полностью погашенный долг не вычитается', E.calcRow(settled.data, settled.settings, 10000).debt, 0);
}

// Покупки из формы сохраняют ключ категории и фактически списанную сумму.
{
  const normalized = E.normalizeData({ goalPurchases: [{
    id:'category-purchase', title:'Монитор', cost:300, paymentMethod:'Накоплено',
    sourceCategory:'pharma', balanceApplied:300
  }] });
  if (normalized.goalPurchases[0].sourceCategory !== 'pharma' || normalized.goalPurchases[0].balanceApplied !== 300) {
    fails++; console.log('FAIL источник покупки из копилки');
  } else console.log('ok   источник покупки из копилки сохраняется');
  if (normalized.goalPurchases[0].paymentMethod !== 'Накоплено') {
    fails++; console.log('FAIL пометка не-денежного источника стёрта');
  } else console.log('ok   «Накоплено» остаётся отдельным источником, а не «Долгом»');

  const legacyMethods = E.normalizeData({ earnings: [], extraPayments: [], goalPurchases: [
    { id:'cash', title:'Наличные', cost:10, paymentMethod:'cash' },
    { id:'saved', title:'Накоплено', cost:20, payment:'saved' },
    { id:'debt', title:'Долг', cost:30, paymentMethod:'debt', debtId:'d1' }
  ] });
  if (legacyMethods.goalPurchases[0].paymentMethod !== 'Наличные' ||
      legacyMethods.goalPurchases[1].paymentMethod !== 'Накоплено' ||
      legacyMethods.goalPurchases[2].paymentMethod !== 'Долг' ||
      legacyMethods.goalPurchases[2].debtId !== 'd1') {
    fails++; console.log('FAIL legacy payment methods');
  } else console.log('ok   legacy источники сохранены и не смешиваются с долгом');
}


// Перенос «Прочих платежей» сохраняет балансы и делает суммы положительными.
{
  const accumulators = { tax:11, pharma:22, care:33, debt:44, unforeseen:55 };
  const migrated = E.normalizeData({
    earnings: [], accumulators,
    extraPayments: [
      { date:'2026-01-02', amount:-1200, note:'Старый расход' },
      { date:'2026-01-01', amount:650, note:'Старое поступление' }
    ]
  });
  if (JSON.stringify(migrated.accumulators) !== JSON.stringify(accumulators) || migrated.extraPayments.length !== 0) {
    fails++; console.log('FAIL миграция не должна менять балансы');
  } else console.log('ok   миграция не меняет балансы копилок');
  if (migrated.goalPurchases.length !== 2 || migrated.goalPurchases[0].cost !== 1200 ||
      migrated.goalPurchases[0].title !== 'Старый расход' || migrated.goalPurchases[0].date !== '2026-01-02' ||
      migrated.goalPurchases[0].balanceApplied !== 0) {
    fails++; console.log('FAIL поля перенесённой операции');
  } else console.log('ok   дата, заметка и положительная сумма сохранены');
  const repeated = E.normalizeData(migrated);
  if (repeated.goalPurchases.length !== 2 || JSON.stringify(repeated.accumulators) !== JSON.stringify(accumulators)) {
    fails++; console.log('FAIL повторная миграция');
  } else console.log('ok   миграция идемпотентна');
  const nullEarnings = E.compute({ earnings:null, extraPayments:[{date:'2026-01-02',amount:-10,note:'Старый'}], accumulators });
  if (JSON.stringify(nullEarnings.data.accumulators) !== JSON.stringify(accumulators)) {
    fails++; console.log('FAIL миграция с null earnings изменила балансы');
  } else console.log('ok   миграция с null earnings не списывает балансы повторно');

  const withExisting = E.normalizeData({
    earnings: [], accumulators,
    goalPurchases: [{ id:'existing', note:'Моя старая покупка', amount:700, payment:'Наличные', customField:'keep' }],
    extraPayments: [{ date:'2026-01-03', amount:-1200, note:'Перенесённый расход' }]
  });
  if (withExisting.goalPurchases.length !== 2 || withExisting.goalPurchases[0].title !== 'Моя старая покупка' ||
      withExisting.goalPurchases[0].cost !== 700 || withExisting.goalPurchases[0].customField !== 'keep' ||
      withExisting.goalPurchases[1].title !== 'Перенесённый расход' || withExisting.goalPurchases[1].cost !== 1200 ||
      JSON.stringify(withExisting.accumulators) !== JSON.stringify(accumulators)) {
    fails++; console.log('FAIL миграция заменила или исказила существующую историю');
  } else console.log('ok   миграция сохраняет старые записи и добавляет перенос');
  const legacyHistory = E.normalizeData({ earnings:[], purchaseHistory:[{ note:'Из старого экспорта', amount:50 }] });
  if (legacyHistory.goalPurchases.length !== 1 || legacyHistory.goalPurchases[0].title !== 'Из старого экспорта' || legacyHistory.goalPurchases[0].cost !== 50) {
    fails++; console.log('FAIL старое поле истории не прочитано');
  } else console.log('ok   старое поле истории сохраняется');
}

// Пользовательские копилки участвуют в расчёте и имеют toggled зависимости.
{
  const settings = E.normalizeSettings({
    piggyBanks:['tax','pharma','care','debt','unforeseen','vacation'],
    names:{ vacation:'на отпуск' },
    vacation:{ pct:0.10, limit:10000, max:1000, dependsOn:'debt' }
  });
  if (settings.vacation.dependencyEnabled !== true) { fails++; console.log('FAIL зависимость по умолчанию'); }
  const withDebt = E.compute({ earnings:[], debts:[{id:'d',amount:5000}], accumulators:{vacation:0} }, settings);
  eq('копилка, зависимая от активного долга, не пополняется', withDebt.rows[0].vacation, 0);
  if (!withDebt.blocked.vacation) { fails++; console.log('FAIL блокировка зависимости'); }
  const withoutDebt = E.compute({ earnings:[], debts:[], accumulators:{vacation:0} }, settings);
  if (!(withoutDebt.rows[0].vacation > 0)) { fails++; console.log('FAIL копилка не пополняется после долга'); }
  else console.log('ok   после погашения долга копилка пополняется');
  const offSettings = E.normalizeSettings({ ...settings, vacation:{ ...settings.vacation, dependencyEnabled:false } });
  const off = E.compute({ earnings:[], debts:[{id:'d',amount:5000}], accumulators:{vacation:0} }, offSettings);
  if (!(off.rows[0].vacation > 0)) { fails++; console.log('FAIL отключение зависимости'); }
  else console.log('ok   зависимость можно отключить');
  const deleted = E.normalizeSettings({ piggyBanks:['tax','debt','unforeseen'] });
  if (deleted.piggyBanks.includes('pharma') || deleted.piggyBanks.includes('care')) { fails++; console.log('FAIL удаляемые категории вернулись'); }
  else console.log('ok   фарма и уход можно удалить из списка копилок');

  const independentSettings = E.normalizeSettings({
    ...settings,
    unforeseen: { ...settings.unforeseen, dependsOn:'pharma', dependencyEnabled:true }
  });
  const independentData = { earnings:[], debts:[{ id:'d', amount:5000 }], accumulators:{ unforeseen:0, pharma:0 } };
  if (independentSettings.unforeseen.dependsOn !== null || independentSettings.unforeseen.dependencyEnabled !== false ||
      E.categoryBlocked(independentData, independentSettings, 'unforeseen') || !(E.calcRow(independentData, independentSettings, 10000).unforeseen > 0)) {
    fails++; console.log('FAIL непредвиденные расходы остались зависимыми');
  } else console.log('ok   непредвиденные расходы не зависят от других копилок');

  const taxSettings = E.normalizeSettings({
    tax: { pct:0.05, dependsOn:'pharma', dependencyEnabled:true },
    enabled: { tax:false }
  });
  const taxData = { earnings:[], accumulators:{ tax:0, pharma:0 }, debts:[] };
  eq('налог не блокируется зависимостью', E.calcRow(taxData, taxSettings, 10000).tax, 500);
  if (E.categoryBlocked(taxData, taxSettings, 'tax') || E.normalizeSettings(taxSettings).enabled.tax !== true) {
    fails++; console.log('FAIL налог нельзя заблокировать или отключить');
  } else console.log('ok   налог остаётся всегда включённым');
}

// Непредвиденные расходы не имеют лимита, максимума и зависимости.
{
  const settings = E.normalizeSettings({ unforeseen: { pct:0.2, limit:123, max:45, dependsOn:'pharma', dependencyEnabled:true } });
  if (settings.unforeseen.limit !== null || settings.unforeseen.max !== null || settings.unforeseen.dependsOn !== null || settings.unforeseen.dependencyEnabled !== false) {
    fails++; console.log('FAIL непредвиденные расходы должны быть без лимита, максимума и зависимости');
  } else console.log('ok   непредвиденные расходы: только процент');
}

// Зависимость зависит от фактического accumulator, а не от галочки Фармы.
{
  const settings = E.normalizeSettings({
    enabled:{ pharma:false, care:true },
    care:{ pct:0.1, limit:2500, max:1000, dependsOn:'pharma', dependencyEnabled:true }
  });
  const data = { earnings:[], accumulators:{ pharma:0, care:0 }, debts:[] };
  let result = E.compute(data, settings);
  eq('Фарма выключена и не заполнена: Уход ждёт', Number(result.blocked.care), 1);
  eq('выключенная и незаполненная Фарма не включает Уход', E.calcRow(result.data,result.settings,10000).care, 0);
  data.accumulators.pharma = 1500;
  result = E.compute(data, settings);
  eq('Фарма заполнена: зависимость снята', Number(result.blocked.care), 0);
  eq('Уход может начисляться после заполнения Фармы', E.calcRow(result.data,result.settings,10000).care, 1000);
  data.accumulators.pharma = 0;
  result = E.compute(data, settings);
  eq('после обнуления Фармы Уход снова ждёт', Number(result.blocked.care), 1);
  eq('обнулённая Фарма снова блокирует Уход', E.calcRow(result.data,result.settings,10000).care, 0);
  if (result.settings.enabled.pharma !== false || result.settings.enabled.care !== true) {
    fails++; console.log('FAIL расчёт не должен менять ручные галочки');
  } else console.log('ok   ручные галочки сохраняются при изменении accumulator');
}

// Долг также может быть источником зависимости, а не только категорией расчёта.
{
  const settings = E.normalizeSettings({
    debt:{ pct:0.25, dependsOn:'pharma', dependencyEnabled:true },
    pharma:{ pct:0.1, limit:1500, max:500 }
  });
  const data = { earnings:[], debts:[{id:'debt-dependent',amount:1000}], accumulators:{pharma:0,debt:0} };
  if (!E.categoryBlocked(data,settings,'debt')) { fails++; console.log('FAIL зависимый долг должен ждать Фарму'); }
  else console.log('ok   зависимость долга поддерживается');
  data.accumulators.pharma = 1500;
  if (E.categoryBlocked(data,settings,'debt')) { fails++; console.log('FAIL зависимый долг не должен ждать заполненную Фарму'); }
  else console.log('ok   заполненная Фарма снимает зависимость долга');
}

// Поля транзакции сохраняются вместе с неизвестными старыми полями.
{
  const data = E.normalizeData({ earnings:[{ payment:'Заказ', amount:'1 200', date:'2026-12-01', split:false,
    customField:'keep', legacyField:'keep' }] });
  const e = data.earnings[0];
  if (e.amount !== 1200 || e.date !== '2026-12-01' || e.customField !== 'keep' || e.legacyField !== 'keep') {
    fails++; console.log('FAIL нормализация полей транзакции');
  } else console.log('ok   поля транзакции и неизвестные поля сохранены');
  const computedTransaction = E.compute(data, {}).earnings[0];
  if (computedTransaction.customField !== 'keep' || computedTransaction.legacyField !== 'keep') {
    fails++; console.log('FAIL расчётный результат потерял поля транзакции');
  } else console.log('ok   расчётный результат сохраняет поля транзакции');
  const legacySettings = E.normalizeSettings({mainBlocks:{transactionMode:true}});
  if ('transactionMode' in legacySettings.mainBlocks || 'transactionMode' in E.normalizeSettings({}).mainBlocks) {
    fails++; console.log('FAIL удалённый режим работы ещё сохраняется');
  } else console.log('ok   режим работы удалён и старое значение игнорируется');
}

// Общая сумма отложений — реальные балансы копилок без налога и долга.
{
  const settings = E.normalizeSettings({ payments: [] });
  const data = { earnings:[{ payment:'Тест', amount:10000, date:'2026-01-01', split:false }],
    accumulators:{ tax:100, pharma:200, care:300, debt:400, unforeseen:500 }, extraPayments:[], debts:[] };
  let result = E.compute(data, settings);
  eq('общая сумма без налога и долга', result.deferredTotal, 1000);
  eq('неразобранная транзакция не меняет копилки', result.accumulators.pharma, 200);
  eq('удалённая копилка не входит в общую сумму',
    E.compute({ ...data, accumulators: { ...data.accumulators, vacation: 999 } }, settings).deferredTotal, 1000);

  const applied = E.applyEarning(result.data, result.settings, 10000);
  result.data.earnings[0].split = true;
  result.data.earnings[0].applied = applied;
  result = E.compute(result.data, result.settings);
  const expected = ['pharma', 'care', 'unforeseen'].reduce((sum, k) => sum + E.toNum(applied[k]), 0) + 1000;
  eq('после разборки общая сумма обновляется', result.deferredTotal, expected);
}

console.log(fails === 0 ? '\nВСЕ ТЕСТЫ ПРОЙДЕНЫ' : '\nЕСТЬ ОШИБКИ: ' + fails);
process.exit(fails ? 1 : 0);
