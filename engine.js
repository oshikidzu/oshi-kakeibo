/*
 * engine.js — «мозг» приложения «Финансы».
 * Портирует 1:1 формулы Google-таблицы:
 *   лист «Главная таблица» (строки 2–11, блок A14:H24, B23/B24)
 *   лист «Настройки» (A1:D5, F2:G3, A8:D11, A19:D25)
 *
 * Ключевая идея таблицы: у каждой категории есть ПРОЦЕНТ, ЛИМИТ НАКОПЛЕНИЯ
 * (копилка) и МАКСИМУМ ЗА ТРАНЗАКЦИЮ. С каждой суммы откладывается
 * минимум из «процент от суммы», «максимум за транзакцию» и
 * «сколько осталось до заполнения копилки». Остальное — свободные финансы.
 *
 * Округления как в Google Sheets: CEILING(x, 100) — вверх до 100 ₽,
 * ROUND(x, 2) — обычное округление до копеек.
 *
 * Работает и в браузере (window.FinEngine), и в Node (module.exports).
 */
(function (root) {
  'use strict';

  /* ================= Округления как в Google Sheets ================= */

  function round2(x) {
    var sign = x < 0 ? -1 : 1;
    return sign * (Math.round(Math.abs(x) * 100 + 1e-9) / 100);
  }

  function sign(x) { return x < 0 ? -1 : (x > 0 ? 1 : 0); }

  function ceiling(x, significance) {
    if (!significance) return x;
    var q = Math.abs(x) / significance;
    return sign(x) * Math.ceil(q - 1e-9) * significance;
  }

  /* ================= Числа и валюта ================= */

  /** "15 500 ₽" / "15500,5" / "1.234,5" → число (или null) */
  function num(v) {
    if (v === null || v === undefined) return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var s = String(v).replace(/\u00a0/g, ' ').replace(/\s/g, '').replace(/₽/g, '').replace(/\u2212/g, '-');
    if (!s) return null;
    var hasComma = s.indexOf(',') >= 0;
    var hasDot = s.indexOf('.') >= 0;
    if (hasComma && hasDot) s = s.replace(/\./g, '').replace(',', '.');
    else if (hasComma) s = s.replace(',', '.');
    var n = Number(s);
    return isFinite(n) ? n : null;
  }

  function toNum(v) { var n = num(v); return n === null ? 0 : n; }

  /** 14957.5 → "14 957,50 ₽" */
  function money(n) {
    if (n === null || n === undefined || !isFinite(n)) return '—';
    var neg = n < 0;
    var parts = Math.abs(Math.round(n * 100) / 100).toFixed(2).split('.');
    var int = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
    var res = int + (parts[1] !== '00' ? ',' + parts[1] : '');
    return (neg ? '\u2212' : '') + res + '\u00a0₽';
  }

  /** 0.05 → "5%", 0.055 → "5,5%" */
  function pct(v) {
    var p = Math.round(v * 1000) / 10;
    return String(p).replace('.', ',') + '%';
  }

  /* ================= Устройство настроек ================= */

  // {pct: доля, limit: лимит копилки, max: максимум за транзакцию}
  var DEFAULT_SETTINGS = {
    tax:        { pct: 0.05, limit: null,  max: null  }, // Настройки B2/C2/D2
    pharma:     { pct: 0.10, limit: 1500,  max: 500   }, // B3/C3/D3
    care:       { pct: 0.10, limit: 2500,  max: 1000  }, // B4/C4/D4
    debt:       { pct: 0.25, limit: 15000, max: null  }, // B5/C5/D5
    unforeseen: { pct: 0.10 },                            // F2/G2 — непредвиденные
    names: { tax:'Налог', pharma:'Фарма', care:'Уход/косметика', debt:'Долг', unforeseen:'Непредвиденные' },
    enabled: { tax: true, pharma: true, care: true, debt: true, unforeseen: true },
    mainBlocks: { debt: true, kopilki: false },
    fees: { feePct: 0.035, feeMin: 40, roundStep: 100, enabled: true, cardNoFee: false },  // B2 — комиссия, шаг округления
    accent: '#2f6f6d',
    theme: 'light',
    // Список сумм в автоматическом расчёте (можно менять в настройках)
    sumPresets: [1000, 2000, 3000, 4000, 5000, 6000, 8000, 10000, 25000],
    // «Нужно заработать» в целях
    goalsConfig: {
      autoCalc: true,     // считать автоматически по текущим настройкам
      pct: 30,            // ручной процент от заработка на цели (если авто выключено)
      tags: ['Важное', 'Хотелки', 'Для работы'],
      levels: [
        { label: '2 из 10',  color: '#bcd9f2' },
        { label: '4 из 10',  color: '#a6d99a' },
        { label: '6 из 10',  color: '#f5d78e' },
        { label: '8 из 10',  color: '#f5b48e' },
        { label: '10 из 10', color: '#f09999' }
      ]
    },
    payments: [ { name: 'Пример: подписка', amount: 300, period: 'Ежемесячно', include: true } ], // A19:D25
    goals: [ // A8:D11
      { tags: ['Важное'],          tag: 'Важное',          priority: '8 из 10',  title: 'Пример: новый телефон',       cost: 18000 },
      { tags: ['Важное'],          tag: 'Важное',          priority: '6 из 10',  title: 'Пример: обновить компьютер',   cost: 65000 },
      { tags: ['Для работы'],      tag: 'Для работы',      priority: '4 из 10',  title: 'Пример: рабочее оборудование', cost: 12000 }
    ]
  };

  // Поля процентов/лимитов, которые пользователь меняет в «Настройках»
  var SETTING_FIELDS = [
    { cat: 'tax',        label: 'Налог',                pct: true, limit: true, max: true },
    { cat: 'pharma',     label: 'Фарма',                pct: true, limit: true, max: true },
    { cat: 'care',       label: 'Уход/косметика',       pct: true, limit: true, max: true },
    { cat: 'debt',       label: 'Долг',                 pct: true, limit: true, max: true },
    { cat: 'unforeseen', label: 'Непредвиденные',       pct: true, limit: false, max: false }
  ];

  var CATS = {
    tax:    { key: 'tax',    label: 'Налог',          col: 'C' },
    pharma: { key: 'pharma', label: 'Фарма',          col: 'D' },
    care:   { key: 'care',   label: 'Уход/косметика', col: 'E' },
    debt:   { key: 'debt',   label: 'Долг',           col: 'F' }
  };

  /* ================= Примеры данных для первого запуска ================= */

  function seedEarnings() {
    return [
      { payment: 'Пример: выполненный заказ', amount: 3500, date: '2025-04-01', split: true, applied: null },
      { payment: 'Пример: новый заказ', amount: 12000, date: '2025-04-05', split: false, applied: null }
    ];
  }

  var DEFAULT_DATA = {
    customSum: 12000,       // A11 — кастомная сумма
    moneyOnAccount: null,   // B18 «Денег на счету» (в таблице пусто)
    earnings: null,         // → seedEarnings()
    extraPayments: [        // A27:B29
      { date: '2025-04-02', amount: 650, note: 'Пример: дополнительное поступление' },
      { date: '2025-04-03', amount: -1200, note: 'Пример: дополнительный расход' }
    ],
    accumulators: { tax: 0, pharma: 0, care: 0, debt: 0 } // B19:B22 — копилки
  };

  /* ================= Нормализация ================= */

  function normalizeCategory(c, def) {
    c = c || {};
    return {
      pct: typeof c.pct === 'number' ? c.pct : def.pct,
      limit: ('limit' in c) ? (c.limit === null || c.limit === '' ? null : toNum(c.limit)) : def.limit,
      max: ('max' in c) ? (c.max === null || c.max === '' ? null : toNum(c.max)) : def.max
    };
  }

  function normalizeSettings(s) {
    s = s || {};
    var base = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    ['tax', 'pharma', 'care', 'debt'].forEach(function (k) {
      base[k] = normalizeCategory(s[k], DEFAULT_SETTINGS[k]);
    });
    base.unforeseen = { pct: (s.unforeseen && typeof s.unforeseen.pct === 'number') ? s.unforeseen.pct : DEFAULT_SETTINGS.unforeseen.pct };
    if (s.fees) {
      base.fees.feePct = typeof s.fees.feePct === 'number' ? s.fees.feePct : base.fees.feePct;
      base.fees.feeMin = typeof s.fees.feeMin === 'number' ? s.fees.feeMin : base.fees.feeMin;
      base.fees.roundStep = typeof s.fees.roundStep === 'number' && s.fees.roundStep > 0 ? s.fees.roundStep : base.fees.roundStep;
      if (typeof s.fees.enabled === 'boolean') base.fees.enabled = s.fees.enabled;
      if (typeof s.fees.cardNoFee === 'boolean') base.fees.cardNoFee = s.fees.cardNoFee;
    }
    if (s.theme === 'dark' || s.theme === 'light') base.theme = s.theme;
    if (typeof s.accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(s.accent)) base.accent = s.accent;
    if (Array.isArray(s.sumPresets) && s.sumPresets.length) {
      base.sumPresets = s.sumPresets.map(toNum).filter(function (x) { return x > 0; });
    }
    if (s.goalsConfig) {
      var gc = s.goalsConfig;
      if (typeof gc.autoCalc === 'boolean') base.goalsConfig.autoCalc = gc.autoCalc;
      if (typeof gc.pct === 'number') base.goalsConfig.pct = gc.pct;
      if (Array.isArray(gc.tags)) base.goalsConfig.tags = gc.tags.map(String);
      if (Array.isArray(gc.levels)) base.goalsConfig.levels = gc.levels.map(function (l) {
        return { label: String(l.label || ''), color: /^#[0-9a-fA-F]{6}$/.test(l.color) ? l.color : '#e8b33f' };
      });
    }
    if (s.names) Object.keys(base.names).forEach(function (k) {
      if (typeof s.names[k] === 'string' && s.names[k].trim()) base.names[k] = s.names[k].trim();
    });
    if (s.enabled) Object.keys(base.enabled).forEach(function (k) {
      if (typeof s.enabled[k] === 'boolean') base.enabled[k] = s.enabled[k];
    });
    if (s.mainBlocks) {
      Object.keys(s.mainBlocks).forEach(function (k) {
        if (typeof s.mainBlocks[k] === 'boolean') base.mainBlocks[k] = s.mainBlocks[k];
      });
      if (Array.isArray(s.mainBlocks.kopilkiTarget)) {
        base.mainBlocks.kopilkiTarget = s.mainBlocks.kopilkiTarget.filter(function (k) {
          return ['tax', 'pharma', 'care', 'debt'].indexOf(k) >= 0;
        });
      }
    }
    if (Array.isArray(s.payments)) base.payments = s.payments.map(function (p) {
      return { name: p.name || '', amount: toNum(p.amount), period: p.period || '', include: p.include !== false };
    });
    if (Array.isArray(s.goals)) base.goals = s.goals.map(function (g) {
      var tags = [];
      if (Array.isArray(g.tags)) tags = g.tags.map(String);
      else if (typeof g.tag === 'string' && g.tag) tags = g.tag.split(',').map(function (t) { return t.trim(); }).filter(Boolean);
      return { tags: tags, tag: tags.join(', '), priority: g.priority || '', title: g.title || '', cost: toNum(g.cost) };
    });
    return base;
  }

  function normalizeData(d) {
    d = d || {};
    var base = JSON.parse(JSON.stringify(DEFAULT_DATA));
    base.earnings = Array.isArray(d.earnings) ? d.earnings : null;
    if (typeof d.customSum !== 'undefined') base.customSum = d.customSum === null ? null : toNum(d.customSum);
    if (typeof d.moneyOnAccount !== 'undefined') base.moneyOnAccount = num(d.moneyOnAccount);
    if (Array.isArray(d.extraPayments)) base.extraPayments = d.extraPayments.map(function (p) {
      return { date: p.date || '', amount: num(p.amount), note: p.note || '' };
    });
    var acc = d.accumulators || {};
    base.accumulators = {
      tax: toNum(acc.tax), pharma: toNum(acc.pharma),
      care: toNum(acc.care), debt: toNum(acc.debt)
    };
    if (base.earnings === null) {
      // примеры для первого запуска создаются в compute()
    } else {
      base.earnings = base.earnings.map(function (e) {
        return {
          payment: e.payment || '',
          amount: num(e.amount),
          date: e.date || '',
          split: !!e.split,
          applied: e.applied || null
        };
      });
    }
    return base;
  }

  /* ================= Расчёт ================= */

  function limitTerm(limit, accVal) {
    if (limit === null || limit === undefined) return Infinity;
    return Math.max(0, limit - toNum(accVal));
  }

  function savePartAny(b, cat, s, accVal) {
    var c = s[cat];
    if (!c || c.pct <= 0) return 0;
    return Math.min(
      c.max === null ? Infinity : c.max,
      ceiling(b * c.pct, s.fees.roundStep),
      limitTerm(c.limit, accVal)
    );
  }

  function savePart(b, cat, s, accVal) {
    var c = s[cat];
    if (!c || c.pct <= 0) return 0;
    if (s.enabled && s.enabled[cat] === false) return 0;   // категория выключена в расчёте
    return Math.min(
      c.max === null ? Infinity : c.max,
      ceiling(b * c.pct, s.fees.roundStep),
      limitTerm(c.limit, accVal)
    );
  }

  /**
   * Расчёт одной строки автоматической таблицы (A2..A11).
   * d — данные (нужны accumulators), s — настройки, A — сумма транзакции.
   */
  function unforeseenAmount(a, s) {
    return s.enabled && s.enabled.unforeseen === false ? 0 : ceiling(a * s.unforeseen.pct, s.fees.roundStep);
  }

  function calcRow(d, s, A) {
    if (A === '' || A === null || A === undefined) return null;
    var a = num(A);
    if (a === null) return null;

    // B: сумма поступления = A − MAX(40, ROUND(A × 3,5%, 2))
    // Без комиссии при получении на карту; обычный переключатель только скрывает столбец.
    var fee = s.fees.cardNoFee ? 0 : Math.max(s.fees.feeMin, Math.round(a * s.fees.feePct));   // комиссия в целых рублях
    var b = Math.round(a) - fee;   // поступление — целые рубли, без копеек
    if (b === 0) return { a: a, b: 0, fee: fee, tax: 0, pharma: 0, care: 0, debt: 0, unforeseen: unforeseenAmount(a, s), free: -unforeseenAmount(a, s), applied: { tax: 0, pharma: 0, care: 0, debt: 0 } };

    var acc = d.accumulators || { tax: 0, pharma: 0, care: 0, debt: 0 };

    // C: налог — считается всегда, галочка только скрывает столбец
    // ВАЖНО: все категории считаются от СУММЫ ТРАНЗАКЦИИ (a, первый столбец),
    // а не от поступления b. Комиссия уменьшает только «Сумма поступления»
    // и «Свободные».
    var tax = savePartAny(a, 'tax', s, acc.tax);

    // D: фарма
    var pharma = savePart(a, 'pharma', s, acc.pharma);

    // E: уход/косметика — не начисляется, пока копилка фармы не заполнена до лимита
    // пока копилка фармы не упёрлась в лимит — уход/косметика не считается вовсе
    var careBlocked = (s.pharma.limit !== null && s.pharma.limit > 0 &&
                       toNum(acc.pharma) < s.pharma.limit) ||
                      (s.pharma.limit === null && s.pharma.max !== null &&
                       toNum(acc.pharma) < s.pharma.max);
    var care = careBlocked ? 0 : savePart(a, 'care', s, acc.care);

    // F: долг
    var debt = savePart(a, 'debt', s, acc.debt);

    // G: свободные финансы
    var free = b - tax - pharma - care - debt - unforeseenAmount(a, s);

    return {
      a: a, b: b, fee: fee,
      tax: tax, pharma: pharma, care: care, debt: debt, unforeseen: unforeseenAmount(a, s), free: free,
      careBlocked: careBlocked,
      careBlockedBy: 'pharma',
      applied: { tax: tax, pharma: pharma, care: care, debt: debt }
    };
  }

  /**
   * Долг с одного заработка — ровно то же число, что в столбце «Долг»
   * автоматического расчёта для этой суммы. Использует ту же формулу:
    * CEILING(сумма транзакции × %, шаг), с учётом максимума и остатка лимита копилки.
   */
  function debtPartOfRow(d, s, A) {
    var row = calcRow(d, s, A);
    return row ? row.debt : 0;
  }

  /** Внутренняя: зачислить заработок в копилки d (мутирует d.accumulators). */
  function applyEarning(d, s, amount) {
    var row = calcRow(d, s, amount);
    if (!row) return null;
    ['tax', 'pharma', 'care', 'debt'].forEach(function (k) {
      var limit = s[k].limit === null ? Infinity : s[k].limit;
      d.accumulators[k] = Math.min(limit, toNum(d.accumulators[k]) + row.applied[k]);
    });
    return row.applied;
  }

  function unapplyEarning(d, applied) {
    if (!applied) return;
    ['tax', 'pharma', 'care', 'debt'].forEach(function (k) {
      d.accumulators[k] = Math.max(0, toNum(d.accumulators[k]) - toNum(applied[k]));
    });
  }

  function sumPayments(s, mode) {
    var t = 0;
    (s.payments || []).forEach(function (p) {
      if (mode === 'all') { t += toNum(p.amount); return; }
      if (p.include !== false) t += toNum(p.amount);
    });
    return t;
  }

  /**
   * Полный расчёт состояния — всё, что нужно интерфейсу.
   */
  function compute(dataIn, settingsIn) {
    var s = normalizeSettings(settingsIn);
    var d = normalizeData(dataIn);
    if (d.earnings === null) {
      // Первый запуск: добавляем примеры и зачисляем
      // уже отмеченные заработки в копилки.
      d.earnings = seedEarnings();
      d.accumulators = { tax: 0, pharma: 0, care: 0, debt: 0 };
      d.earnings.forEach(function (e) {
        if (e.split) e.applied = applyEarning(d, s, e.amount);
      });
    }

    var STD = (s.sumPresets && s.sumPresets.length) ? s.sumPresets : [1000, 2000, 3000, 4000, 5000, 6000, 8000, 10000, 25000];
    var rows = STD.map(function (a) { return calcRow(d, s, a); });
    var custom = calcRow(d, s, d.customSum); // A11
    rows.push(custom);

    // Активный заработок: последний, где есть сумма и не отмечен «разобрала»
    var earnings = d.earnings;
    var activeIdx = -1;
    for (var i = earnings.length - 1; i >= 0; i--) {
      if (earnings[i].amount && !earnings[i].split) { activeIdx = i; break; }
    }
    var active = activeIdx >= 0 ? earnings[activeIdx] : null;
    var last = earnings.length ? earnings[earnings.length - 1] : null;
    var allDone = !!(last && last.split);

    // Подсветка строки: та, что совпадает с активной суммой
    var highlightRow = -1;
    if (active) {
      for (var r = 0; r < rows.length; r++) {
        if (rows[r] && rows[r].a === active.amount) { highlightRow = r; break; }
      }
    }

    // если последняя строка отмечена — подсветку убираем
    if (allDone) highlightRow = -1;

    // B23 / B24
    var deferred = 0, free = 0, deferredFormula = '', freeFormula = '';
    if (!allDone && active) {
      var actRow = null;
      for (var k = 0; k < rows.length; k++) if (rows[k] && rows[k].a === active.amount) { actRow = rows[k]; break; }
      if (!actRow) actRow = calcRow(d, s, active.amount);
      // «Отложено» считается от СУММЫ ТРАНЗАКЦИИ (первый столбец), как и все проценты
      var baseForDeferred = toNum(active.amount);
      deferred = unforeseenAmount(baseForDeferred, s) + sumPayments(s, 'incl');
      free = actRow ? actRow.free - sumPayments(s, 'incl') : 0;
      deferredFormula = money(baseForDeferred) + ' × ' + pct(s.enabled.unforeseen === false ? 0 : s.unforeseen.pct) + ' + ' + money(sumPayments(s, 'incl'));
      freeFormula = 'свободные из расчёта (уже за вычетом непредвиденных) ' + money(actRow ? actRow.free : 0) + ' − учитываемые платежи ' + money(sumPayments(s, 'incl'));
    }

    // Блок «Расчет долга»
    var debtLimit = s.debt.limit;
    var realDebt = Math.max(0, (debtLimit === null ? 0 : debtLimit) - toNum(d.accumulators.debt)); // A15
    var toEarn = realDebt === 0 ? 0 : (s.debt.pct > 0 ? ceiling(realDebt / s.debt.pct, s.fees.roundStep) : 0); // B15

    var earnRows = earnings.map(function (e) {
      var amt = toNum(e.amount);
      return {
        payment: e.payment,
        amount: e.amount,
        // F15:F24 — та же база, что и в автоматическом расчёте:
                // F15:F24 — та же база, что и в автоматическом расчёте:
        // процент берётся от полной суммы транзакции, до вычета комиссии.
        // Иначе «Уйдёт на долг» в блоке заработков расходится со столбцом «Долг» в таблице.
        debtPart: debtPartOfRow(d, s, amt),
        date: e.date,
        split: !!e.split
      };
    });
    var totalDebtPart = earnRows.reduce(function (acc2, r2) { return acc2 + r2.debtPart; }, 0);

    // Цели и обратный расчёт «сколько нужно заработать, чтобы хватило»
    // заблокирован ли уход копилкой фармы (для подписи в интерфейсе)
    var careBlockedNow = (s.pharma.limit !== null && s.pharma.limit > 0 &&
                          toNum(d.accumulators.pharma) < s.pharma.limit) ||
                         (s.pharma.limit === null && s.pharma.max !== null &&
                          toNum(d.accumulators.pharma) < s.pharma.max);

    // заполненные копилки (достигнут лимит → категория сама перестаёт откладывать)
    var filled = {};
    ['tax','pharma','care','debt'].forEach(function (k) {
      var lim = s[k].limit;
      filled[k] = lim !== null && lim !== undefined && lim > 0 && toNum(d.accumulators[k]) >= lim;
    });

    var goalsSum = (s.goals || []).reduce(function (acc3, g) { return acc3 + toNum(g.cost); }, 0);
    var gc = s.goalsConfig || {};
    var manualPct = typeof gc.pct === 'number' ? gc.pct : 0;
    var goalsSharePctPre = effectiveGoalShare(d, s);
    var goals = (s.goals || []).map(function (g) {
      var cost = toNum(g.cost);
      var need = null;
      if (cost > 0) {
        if (gc.autoCalc === false) {
          // ручной режим: делим стоимость на заданный процент
          need = manualPct > 0 ? ceiling(cost / (manualPct / 100), s.fees.roundStep) : null;
        } else {
          // авто: делим стоимость на реальную долю, которая доходит до цели
          var share = goalsSharePctPre / 100;
          need = share > 0 ? ceiling(cost / share, s.fees.roundStep) : null;
        }
      }
      return { tags: g.tags || [], tag: (g.tags || []).join(', '), priority: g.priority, title: g.title, cost: cost, need: need };
    });

    // показываем, какая доля заработка реально доходит до цели (для подписи)
    var goalsSharePct = (gc.autoCalc === false) ? manualPct : goalsSharePctPre;

    // сводка платежей по периодам (для блока на главной и вкладки «Платежи»)
    var payByPeriod = { monthly: 0, yearly: 0, once: 0, other: 0 };
    (s.payments || []).forEach(function (p) {
      if (p.include === false) return;
      var amt = toNum(p.amount);
      var per = String(p.period || '').trim().toLowerCase();
      if (per === 'ежемесячно' || per === '') payByPeriod.monthly += amt;
      else if (per === 'ежегодно') payByPeriod.yearly += amt;
      else if (per === 'единоразово') payByPeriod.once += amt;
      else payByPeriod.other += amt;
    });
    payByPeriod.monthlyTotal = payByPeriod.monthly + payByPeriod.other + payByPeriod.yearly / 12;

    return {
      settings: s,
      data: d,
      names: s.names,
      enabled: s.enabled,
      filled: filled,
      careBlocked: careBlockedNow,
      mainBlocks: s.mainBlocks,
      rows: rows,
      sumPresets: STD,
      highlightRow: highlightRow,
      activeIndex: activeIdx,
      active: active,
      allDone: allDone,
      deferred: deferred,
      free: free,
      deferredFormula: deferredFormula,
      freeFormula: freeFormula,
      earnings: earnRows,
      totalDebtPart: totalDebtPart,
      extraPayments: d.extraPayments,
      accumulators: d.accumulators,
      debt: {
        limit: debtLimit,
        realDebt: realDebt,      // A15
        toEarn: toEarn,          // B15
        pct: s.debt.pct,
        saved: toNum(d.accumulators.debt)
      },
      payments: s.payments,
      paymentsSum: sumPayments(s, 'all'),
      payByPeriod: payByPeriod,
      paymentsIncluded: sumPayments(s, 'incl'),
      goals: goals,
      goalsSum: goalsSum,
      goalsSharePct: goalsSharePct,
      goalsConfig: s.goalsConfig,
      accent: s.accent,
      moneyOnAccount: d.moneyOnAccount,
      customSum: d.customSum
    };
  }

  /**
   * Какая примерно доля заработка остаётся на цели (после комиссии,
   * категорий, непредвиденных и платежей). Для подписи в интерфейсе.
   */
  function effectiveGoalShare(d, s) {
    var ref = 100000;
    var r = calcRow(d, s, ref);
    if (!r) return 0;
    // и отложенные, и база доли — от СУММЫ ТРАНЗАКЦИИ (первый столбец)
    var payments = sumPayments(s, 'incl');
    return Math.max(0, r.a > 0 ? Math.round((r.free - payments) / r.a * 1000) / 10 : 0);
  }

  /**
   * Сколько должна быть сумма заработка, чтобы после отложений
   * на руках осталось не меньше cost (для «Целей»).
   */
  function solveForGoal(cost, dataIn, settingsIn) {
    var s = normalizeSettings(settingsIn);
    var d = normalizeData(dataIn);
    var lo = 0, hi = 2000000;
    for (var i = 0; i < 80; i++) {
      var mid = Math.round((lo + hi) / 2);
      var r = calcRow(d, s, mid);
      if (!r) { lo = mid; continue; }
      var payments = sumPayments(s, 'incl');
      if (r.free - payments >= cost) hi = mid; else lo = mid;
    }
    return ceiling(hi, s.fees.roundStep);
  }

  var api = {
    round2: round2, ceiling: ceiling, num: num, toNum: toNum, money: money, pct: pct,
    calcRow: calcRow, compute: compute, solveForGoal: solveForGoal,
    applyEarning: applyEarning, unapplyEarning: unapplyEarning, effectiveGoalShare: effectiveGoalShare,
    normalizeSettings: normalizeSettings, normalizeData: normalizeData,
    sumPayments: sumPayments, seedEarnings: seedEarnings,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS, DEFAULT_DATA: DEFAULT_DATA,
    SETTING_FIELDS: SETTING_FIELDS, CATS: CATS
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FinEngine = api;
})(typeof window !== 'undefined' ? window : this);
