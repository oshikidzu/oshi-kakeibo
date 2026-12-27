/*
 * engine.js — расчётная модель «Финансов».
 *
 * Категории копилок хранятся не только как фиксированные поля: налог, фарма,
 * уход, долг и непредвиденные расходы — это начальный набор, а пользователь
 * может добавлять свои категории. Ключи категорий сохраняются в данных, поэтому
 * переименование не меняет историю покупок и связанные погашения.
 */
(function (root) {
  'use strict';

  /* ================= Числа и валюта ================= */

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
  function money(n) {
    if (n === null || n === undefined || !isFinite(n)) return '—';
    var neg = n < 0;
    var parts = Math.abs(Math.round(n * 100) / 100).toFixed(2).split('.');
    var int = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
    var res = int + (parts[1] !== '00' ? ',' + parts[1] : '');
    return (neg ? '\u2212' : '') + res + '\u00a0₽';
  }
  function pct(v) {
    var p = Math.round(v * 1000) / 10;
    return String(p).replace('.', ',') + '%';
  }

  /* ================= Категории и настройки ================= */

  var BASE_CATEGORY_KEYS = ['tax', 'pharma', 'care', 'debt', 'unforeseen'];
  var PROTECTED_CATEGORY_KEYS = ['tax', 'debt', 'unforeseen'];
  var DEFAULT_SETTINGS = {
    tax:        { pct: 0.05, limit: null, max: null, dependsOn: null, dependencyEnabled: false },
    pharma:     { pct: 0.10, limit: 1500, max: 500, dependsOn: null, dependencyEnabled: false },
    care:       { pct: 0.10, limit: 2500, max: 1000, dependsOn: 'pharma', dependencyEnabled: true },
    debt:       { pct: 0.25, limit: null, max: null, dependsOn: null, dependencyEnabled: false },
    unforeseen: { pct: 0.10, limit: null, max: null, dependsOn: null, dependencyEnabled: false },
    piggyBanks: BASE_CATEGORY_KEYS.slice(),
    customCategories: [],
    names: {
      tax: 'Налог', pharma: 'Фарма', care: 'Уход/косметика', debt: 'Долг',
      unforeseen: 'Непредвиденные расходы'
    },
    enabled: { tax: true, pharma: true, care: true, debt: true, unforeseen: true },
    mainBlocks: { debt: true, kopilki: false, kopilkiTarget: [] },
    fees: { feePct: 0.035, feeMin: 40, roundStep: 100, enabled: true, cardNoFee: false },
    accent: '#2f6f6d',
    theme: 'light',
    sumPresets: [1000, 2000, 3000, 4000, 5000, 6000, 8000, 10000, 25000],
    goalsConfig: {
      autoCalc: true,
      pct: 30,
      tags: ['Важное', 'Хотелки', 'Для работы'],
      levels: [
        { label: '2 из 10', color: '#bcd9f2' },
        { label: '4 из 10', color: '#a6d99a' },
        { label: '6 из 10', color: '#f5d78e' },
        { label: '8 из 10', color: '#f5b48e' },
        { label: '10 из 10', color: '#f09999' }
      ]
    },
    payments: [{ name: 'Пример: подписка', amount: 300, period: 'Ежемесячно', include: true }],
    goals: [
      { tags: ['Важное'], tag: 'Важное', priority: '8 из 10', title: 'Пример: новый телефон', cost: 18000 },
      { tags: ['Важное'], tag: 'Важное', priority: '6 из 10', title: 'Пример: обновить компьютер', cost: 65000 },
      { tags: ['Для работы'], tag: 'Для работы', priority: '4 из 10', title: 'Пример: рабочее оборудование', cost: 12000 }
    ]
  };

  // these exports remain useful to older integrations; the UI uses categoryKeys.
  var SETTING_FIELDS = [
    { cat: 'tax', label: 'Налог', pct: true, limit: false, max: false },
    { cat: 'pharma', label: 'Фарма', pct: true, limit: true, max: true },
    { cat: 'care', label: 'Уход/косметика', pct: true, limit: true, max: true },
    { cat: 'debt', label: 'Долг', pct: true, limit: false, max: true },
    { cat: 'unforeseen', label: 'Непредвиденные расходы', pct: true, limit: false, max: false }
  ];
  var CATS = {
    tax: { key: 'tax', label: 'Налог', col: 'C' },
    pharma: { key: 'pharma', label: 'Фарма', col: 'D' },
    care: { key: 'care', label: 'Уход/косметика', col: 'E' },
    debt: { key: 'debt', label: 'Долг', col: 'F' },
    unforeseen: { key: 'unforeseen', label: 'Непредвиденные расходы', col: 'G' }
  };

  function seedEarnings() {
    return [
      { payment: 'Пример: выполненный заказ', amount: 3500, date: '2025-04-01', split: true, applied: null },
      { payment: 'Пример: новый заказ', amount: 12000, date: '2025-04-05', split: false, applied: null }
    ];
  }

  var DEFAULT_DATA = {
    customSum: 12000,
    moneyOnAccount: null,
    earnings: null,
    // Старые разовые операции переносятся в историю при первой нормализации.
    extraPayments: [
      { date: '2025-04-02', amount: 650, note: 'Пример: дополнительное поступление' },
      { date: '2025-04-03', amount: -1200, note: 'Пример: дополнительный расход' }
    ],
    accumulators: { tax: 0, pharma: 0, care: 0, debt: 0, unforeseen: 0 },
    goalPurchases: [],
    debts: [],
    debtRepayments: []
  };

  function normalizeCategory(c, def) {
    c = c || {};
    def = def || {};
    var dependsOn = def.dependsOn || null;
    if ('dependsOn' in c) dependsOn = c.dependsOn ? String(c.dependsOn) : null;
    else if (typeof c.dependency === 'string' && c.dependency) dependsOn = c.dependency;
    return {
      pct: typeof c.pct === 'number' && isFinite(c.pct) ? c.pct : (typeof def.pct === 'number' ? def.pct : 0),
      limit: ('limit' in c) ? (c.limit === null || c.limit === '' ? null : toNum(c.limit)) : (def.limit === undefined ? null : def.limit),
      max: ('max' in c) ? (c.max === null || c.max === '' ? null : toNum(c.max)) : (def.max === undefined ? null : def.max),
      dependsOn: dependsOn,
      dependencyEnabled: typeof c.dependencyEnabled === 'boolean' ? c.dependencyEnabled : (dependsOn ? true : def.dependencyEnabled !== false)
    };
  }

  function validCategoryKey(k) {
    var reserved = { fees:true, names:true, enabled:true, piggyBanks:true, customCategories:true, categoryOrder:true,
      mainBlocks:true, goals:true, goalsConfig:true, payments:true, sumPresets:true, theme:true, accent:true,
      __proto__:true, constructor:true, prototype:true };
    return typeof k === 'string' && /^[a-zA-Z0-9_-]+$/.test(k) && !reserved[k];
  }
  function uniqueCategoryKeys(keys) {
    var seen = {};
    return (keys || []).filter(function (k) {
      if (!validCategoryKey(k) || seen[k]) return false;
      seen[k] = true;
      return true;
    });
  }
  function categoryKeys(s) {
    return (s && Array.isArray(s.piggyBanks) ? s.piggyBanks : BASE_CATEGORY_KEYS).slice();
  }
  // Единый порядок для главной и настроек. Пользовательские копилки
  // сохраняют относительный порядок, а не превращаются в фиксированный набор.
  function orderedCategoryKeys(s) {
    var keys = categoryKeys(s);
    var fixed = ['tax', 'unforeseen', 'debt'];
    var ordered = fixed.filter(function (k) { return keys.indexOf(k) >= 0; });
    keys.forEach(function (k) { if (ordered.indexOf(k) < 0) ordered.push(k); });
    return ordered;
  }

  function normalizeSettings(s) {
    s = s || {};
    var base = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    var keys;
    if (Array.isArray(s.piggyBanks)) {
      keys = uniqueCategoryKeys(s.piggyBanks);
    } else {
      keys = BASE_CATEGORY_KEYS.slice();
      if (Array.isArray(s.customCategories)) keys = keys.concat(uniqueCategoryKeys(s.customCategories));
      // Также читаем старый/импортированный вариант categoryOrder.
      if (Array.isArray(s.categoryOrder)) keys = keys.concat(uniqueCategoryKeys(s.categoryOrder));
      keys = uniqueCategoryKeys(keys);
    }
    // Эти категории нельзя удалить из интерфейса. Фарма и уход, наоборот,
    // остаются удаляемыми, если их отсутствует в явном списке piggyBanks.
    PROTECTED_CATEGORY_KEYS.forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); });
    base.piggyBanks = keys;
    base.customCategories = keys.filter(function (k) { return BASE_CATEGORY_KEYS.indexOf(k) < 0; });

    keys.forEach(function (k) {
      var def = DEFAULT_SETTINGS[k] || { pct: 0, limit: null, max: null, dependsOn: null, dependencyEnabled: false };
      base[k] = normalizeCategory(s[k], def);
      if (k === 'tax' || k === 'debt' || k === 'unforeseen') {
        base[k].limit = null;
      }
      if (k === 'tax' || k === 'unforeseen') {
        base[k].max = null;
        base[k].dependsOn = null;
        base[k].dependencyEnabled = false;
      }
      var fallbackName = (DEFAULT_SETTINGS.names && DEFAULT_SETTINGS.names[k]) || CATS[k] && CATS[k].label || k;
      base.names[k] = s.names && typeof s.names[k] === 'string' && s.names[k].trim() ? s.names[k].trim() : fallbackName;
      base.enabled[k] = s.enabled && typeof s.enabled[k] === 'boolean' ? s.enabled[k] : true;
    });
    keys.forEach(function (k) {
      if (base[k].dependsOn && (base[k].dependsOn === k || keys.indexOf(base[k].dependsOn) < 0
        || base[k].dependsOn === 'tax' || base[k].dependsOn === 'unforeseen')) {
        base[k].dependsOn = null;
        base[k].dependencyEnabled = false;
      }
    });
    // Сохраняем старые поля для совместимости, но они не участвуют в расчёте,
    // если категория исключена из piggyBanks.
    BASE_CATEGORY_KEYS.forEach(function (k) {
      if (!base[k]) base[k] = normalizeCategory(s[k], DEFAULT_SETTINGS[k]);
      if (!base.names[k]) base.names[k] = DEFAULT_SETTINGS.names[k];
      if (typeof base.enabled[k] !== 'boolean') base.enabled[k] = true;
    });
    base.enabled.tax = true;

    if (s.fees) {
      base.fees.feePct = typeof s.fees.feePct === 'number' ? s.fees.feePct : base.fees.feePct;
      base.fees.feeMin = typeof s.fees.feeMin === 'number' ? s.fees.feeMin : base.fees.feeMin;
      base.fees.roundStep = typeof s.fees.roundStep === 'number' && s.fees.roundStep > 0 ? s.fees.roundStep : base.fees.roundStep;
      if (typeof s.fees.enabled === 'boolean') base.fees.enabled = s.fees.enabled;
      if (typeof s.fees.cardNoFee === 'boolean') base.fees.cardNoFee = s.fees.cardNoFee;
    }
    if (s.theme === 'dark' || s.theme === 'light') base.theme = s.theme;
    if (typeof s.accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(s.accent)) base.accent = s.accent;
    if (Array.isArray(s.sumPresets) && s.sumPresets.length) base.sumPresets = s.sumPresets.map(toNum).filter(function (x) { return x > 0; });
    if (s.goalsConfig) {
      var gc = s.goalsConfig;
      if (typeof gc.autoCalc === 'boolean') base.goalsConfig.autoCalc = gc.autoCalc;
      if (typeof gc.pct === 'number') base.goalsConfig.pct = gc.pct;
      if (Array.isArray(gc.tags)) base.goalsConfig.tags = gc.tags.map(String);
      if (Array.isArray(gc.levels)) base.goalsConfig.levels = gc.levels.map(function (l) {
        return { label: String(l.label || ''), color: /^#[0-9a-fA-F]{6}$/.test(l.color) ? l.color : '#e8b33f' };
      });
    }
    if (s.mainBlocks) {
      Object.keys(s.mainBlocks).forEach(function (k) {
        // transactionMode удалён из интерфейса; старое сохранённое значение
        // больше не должно включать дополнительные колонки.
        if (k !== 'kopilkiTarget' && k !== 'transactionMode' && typeof s.mainBlocks[k] === 'boolean') base.mainBlocks[k] = s.mainBlocks[k];
      });
      if (Array.isArray(s.mainBlocks.kopilkiTarget)) {
        base.mainBlocks.kopilkiTarget = uniqueCategoryKeys(s.mainBlocks.kopilkiTarget).filter(function (k) { return keys.indexOf(k) >= 0; });
      } else {
        base.mainBlocks.kopilkiTarget = base.mainBlocks.kopilkiTarget.filter(function (k) { return keys.indexOf(k) >= 0; });
      }
    }
    if (Array.isArray(s.payments)) base.payments = s.payments.map(function (p) {
      return { id: p.id || '', startMonth: p.startMonth || '', name: p.name || '', amount: toNum(p.amount), period: p.period || '', include: p.include !== false };
    });
    if (Array.isArray(s.goals)) base.goals = s.goals.map(function (g) {
      var tags = [];
      if (Array.isArray(g.tags)) tags = g.tags.map(String);
      else if (typeof g.tag === 'string' && g.tag) tags = g.tag.split(',').map(function (t) { return t.trim(); }).filter(Boolean);
      return { tags: tags, tag: tags.join(', '), priority: g.priority || '', title: g.title || '', cost: toNum(g.cost) };
    });
    return base;
  }

  function recordId(value, prefix, index, used) {
    var id = value === null || value === undefined ? '' : String(value);
    if (!id || used[id]) {
      id = prefix + '-' + (index + 1);
      while (used[id]) id += '-x';
    }
    used[id] = true;
    return id;
  }
  function normalizeTags(value, legacyTag) {
    var tags = [];
    if (Array.isArray(value)) tags = value.map(String);
    else if (typeof legacyTag === 'string' && legacyTag) tags = legacyTag.split(',').map(function (t) { return t.trim(); }).filter(Boolean);
    return tags;
  }
  function normalizeSource(value) {
    if (value === null || value === undefined || value === '') return null;
    var key = String(value).replace(/^category:/, '');
    // «Долг» больше не является источником покупки из копилки.
    if (key === 'debt' || key === 'Наличные' || key === 'cash') return null;
    return validCategoryKey(key) ? key : null;
  }
  function normalizePurchase(p, i, used, legacyExtra) {
    p = p || {};
    var sourceValue = p.sourceCategory !== undefined ? p.sourceCategory : (p.source || p.category);
    var source = normalizeSource(sourceValue);
    var method = String(p.paymentMethod || p.payment || p.method || '').trim();
    // Старые пометки источника — часть истории. Они не становятся новыми
    // вариантами в форме покупки, но не должны стираться при миграции.
    // Алиасы сохраняем как «Наличные»/«Накоплено», а долг — отдельно.
    if (method === 'cash') method = 'Наличные';
    else if (method === 'saved') method = 'Накоплено';
    else if (method === 'debt') method = 'Долг';
    // В старых записях могли использовать note/amount вместо title/cost.
    var rawAmount = p.cost !== undefined && p.cost !== null ? p.cost : p.amount;
    var amount = num(rawAmount);
    if (legacyExtra && amount !== null) amount = Math.abs(amount);
    var balanceApplied = source ? Math.max(0, toNum(p.balanceApplied == null ? amount : p.balanceApplied)) : 0;
    // Не вычёркиваем неизвестные поля старых записей: история должна
    // переживать нормализацию и миграцию без потери данных.
    var result = Object.assign({}, p);
    result.id = recordId(p.id, legacyExtra ? 'extra-purchase' : 'purchase', i, used);
    result.debtId = p.debtId ? String(p.debtId) : null;
    result.date = p.date || '';
    result.title = legacyExtra ? (p.note || p.title || '') : (p.title || p.note || p.name || p.description || '');
    result.tags = legacyExtra ? [] : normalizeTags(p.tags, p.tag);
    result.priority = legacyExtra ? '' : (p.priority || '');
    result.cost = amount;
    result.paymentMethod = legacyExtra ? '' : method;
    result.sourceCategory = source;
    result.balanceApplied = balanceApplied;
    // false у старых разовых операций: их не нужно повторно списывать
    // с копилки при выборе источника после миграции.
    result.balanceTracked = legacyExtra ? false : (source ? p.balanceTracked !== false : false);
    result.legacyExtra = !!legacyExtra || !!p.legacyExtra;
    return result;
  }

  function normalizeData(d) {
    d = d || {};
    var base = JSON.parse(JSON.stringify(DEFAULT_DATA));
    if (d.paymentBook && typeof d.paymentBook === 'object') base.paymentBook = JSON.parse(JSON.stringify(d.paymentBook));
    base.earnings = Array.isArray(d.earnings) ? d.earnings : null;
    if (typeof d.customSum !== 'undefined') base.customSum = d.customSum === null ? null : toNum(d.customSum);
    if (typeof d.moneyOnAccount !== 'undefined') base.moneyOnAccount = num(d.moneyOnAccount);

    var purchaseIds = {};
    var hasGoalPurchases = Array.isArray(d.goalPurchases);
    // Читаем также старые названия поля истории, если основного поля ещё нет.
    var legacyPurchases = !hasGoalPurchases && Array.isArray(d.purchaseHistory) ? d.purchaseHistory
      : (!hasGoalPurchases && Array.isArray(d.purchases) ? d.purchases : null);
    var existingPurchases = hasGoalPurchases ? d.goalPurchases : (legacyPurchases || []);
    var hasSavedPurchases = hasGoalPurchases || !!legacyPurchases;
    base.goalPurchases = existingPurchases.map(function (p, i) {
      return normalizePurchase(p, i, purchaseIds, false);
    });

    // Миграция «Прочих платежей» не трогает accumulators и не заменяет
    // существующую историю: перенесённые операции просто добавляются к ней.
    var hasExtras = Array.isArray(d.extraPayments);
    var firstRun = !hasExtras && (typeof d.earnings === 'undefined' || d.earnings === null) && !hasSavedPurchases;
    var extras = hasExtras ? d.extraPayments : (firstRun ? DEFAULT_DATA.extraPayments : []);
    base.extraPayments = [];
    var migratedPurchases = (extras || []).map(function (p, i) {
      p = p || {};
      return normalizePurchase({
        id: p.id || '',
        date: p.date || '',
        note: p.note || '',
        cost: p.amount,
        paymentMethod: '',
        sourceCategory: null,
        balanceApplied: 0,
        balanceTracked: false
      }, existingPurchases.length + i, purchaseIds, true);
    });
    base.goalPurchases = base.goalPurchases.concat(migratedPurchases);

    if (Array.isArray(d.debts)) {
      var debtIds = {};
      base.debts = d.debts.map(function (p, i) {
        return { id: recordId(p.id, 'debt', i, debtIds), date: p.date || '', amount: num(p.amount), note: p.note || '' };
      });
    }
    if (Array.isArray(d.debtRepayments)) {
      var repaymentIds = {};
      base.debtRepayments = d.debtRepayments.map(function (p, i) {
        return {
          id: recordId(p.id, 'repayment', i, repaymentIds), debtId: p.debtId ? String(p.debtId) : '',
          date: p.date || '', amount: num(p.amount), kopilkaApplied: Math.max(0, toNum(p.kopilkaApplied)), note: p.note || ''
        };
      });
    }
    var acc = d.accumulators || {};
    base.accumulators = {};
    Object.keys(acc).forEach(function (k) { if (validCategoryKey(k)) base.accumulators[k] = toNum(acc[k]); });
    ['tax', 'pharma', 'care', 'debt', 'unforeseen'].forEach(function (k) {
      if (typeof base.accumulators[k] !== 'number') base.accumulators[k] = 0;
    });
    if (base.earnings === null) {
      // примеры создаются в compute()
    } else {
      base.earnings = base.earnings.map(function (e) {
        // Неизвестные поля старых записей сохраняются через Object.assign,
        // но удалённый режим работы больше не использует их.
        return Object.assign({}, e, {
          payment: e.payment || '', amount: num(e.amount), date: e.date || '', split: !!e.split, applied: e.applied || null
        });
      });
    }
    return base;
  }

  /* ================= Зависимости и расчёт ================= */

  function limitTerm(limit, accVal) {
    if (limit === null || limit === undefined) return Infinity;
    return Math.max(0, limit - toNum(accVal));
  }
  function debtTotals(d) {
    d = d || {};
    var debts = Array.isArray(d.debts) ? d.debts : [];
    var repayments = Array.isArray(d.debtRepayments) ? d.debtRepayments : [];
    var usedIds = {};
    var rows = debts.map(function (debt, index) {
      var id = recordId(debt.id, 'debt', index, usedIds);
      var amount = Math.max(0, toNum(debt.amount));
      var paid = repayments.reduce(function (sum, payment) {
        if (String(payment.debtId || '') !== id) return sum;
        return sum + Math.max(0, toNum(payment.amount));
      }, 0);
      return { id: id, date: debt.date || '', amount: amount, note: debt.note || '', paid: paid, remaining: Math.max(0, amount - paid) };
    });
    return {
      rows: rows,
      original: rows.reduce(function (sum, debt) { return sum + debt.amount; }, 0),
      repaid: rows.reduce(function (sum, debt) { return sum + debt.paid; }, 0),
      total: rows.reduce(function (sum, debt) { return sum + debt.remaining; }, 0)
    };
  }

  /**
   * Зависимая копилка ждёт, пока зависимая категория заполнится. Для долга
   * заполнение означает отсутствие активного остатка, поэтому новая копилка,
   * связанная с долгом, не начинает пополняться, пока есть долги.
   */
  function dependencyBlocked(d, s, k, seen) {
    // Налог и непредвиденные расходы независимы. У долга может быть своя
    // зависимость, но отсутствие активного долга обрабатывается categoryBlocked.
    if (k === 'tax' || k === 'unforeseen') return false;
    if (!s || !s[k] || categoryKeys(s).indexOf(k) < 0) return false;
    var c = s[k];
    if (!c.dependsOn || c.dependencyEnabled === false) return false;
    var dep = c.dependsOn;
    if (!dep || dep === k || categoryKeys(s).indexOf(dep) < 0) return false;
    seen = seen || {};
    // Циклическая настройка не должна приводить к рекурсии или к
    // неожиданному автоматическому включению зависимых категорий.
    if (seen[k]) return true;
    seen[k] = true;
    if (dep === 'debt') return debtTotals(d).total > 0;
    var dc = s[dep];
    if (!dc) return false;
    // Сначала проверяем зависимость самой категории-источника. Галочка
    // enabled не участвует: она меняет только пользовательский расчёт.
    if (dependencyBlocked(d, s, dep, seen)) return true;
    var acc = toNum(d.accumulators && d.accumulators[dep]);
    if (dc.limit !== null && dc.limit !== undefined && dc.limit > 0) return acc < dc.limit;
    if ((dc.limit === null || dc.limit === undefined) && dc.max !== null && dc.max !== undefined && dc.max > 0) return acc < dc.max;
    // У категории без лимита нет состояния «заполнена»; зависимость не
    // должна навсегда блокировать новую копилку.
    return false;
  }
  function categoryBlocked(d, s, k) {
    if (k === 'tax' || k === 'unforeseen') return false; // Эти категории независимы.
    if (k === 'debt' && debtTotals(d).total === 0) return true;
    return dependencyBlocked(d, s, k);
  }
  function savePart(b, cat, s, accVal, limitOverride, d, ignoreEnabled) {
    var c = s[cat];
    if (!c || c.pct <= 0) return 0;
    if (!ignoreEnabled && s.enabled && s.enabled[cat] === false) return 0;
    if (d && dependencyBlocked(d, s, cat)) return 0;
    var limit = limitOverride === undefined ? c.limit : limitOverride;
    return Math.max(0, Math.min(
      c.max === null || c.max === undefined ? Infinity : c.max,
      ceiling(b * c.pct, s.fees.roundStep),
      limitTerm(limit, accVal)
    ));
  }
  function savePartAny(b, cat, s, accVal, d) {
    // Налог всегда считается независимо от зависимости и выключателя.
    return savePart(b, cat, s, accVal, undefined, null, true);
  }
  function unforeseenAmount(a, s, d) {
    return savePart(a, 'unforeseen', s, toNum(d && d.accumulators && d.accumulators.unforeseen), undefined, d, false);
  }
  function sumApplied(applied) {
    return Object.keys(applied || {}).reduce(function (sum, k) { return sum + toNum(applied[k]); }, 0);
  }

  function calcRow(d, s, A) {
    if (A === '' || A === null || A === undefined) return null;
    var a = num(A);
    if (a === null) return null;
    s = s || normalizeSettings({});
    d = d || {};
    var keys = categoryKeys(s);
    var acc = d.accumulators || {};
    var fee = s.fees.cardNoFee ? 0 : Math.max(s.fees.feeMin, Math.round(a * s.fees.feePct));
    var b = Math.round(a) - fee;
    var applied = {};
    var row = { a: a, b: b, fee: fee };

    if (b === 0) {
      keys.forEach(function (k) { applied[k] = 0; row[k] = 0; });
      var zeroUnforeseen = unforeseenAmount(a, s, d);
      applied.unforeseen = zeroUnforeseen;
      row.unforeseen = zeroUnforeseen;
      row.free = -zeroUnforeseen;
      row.applied = applied;
      row.blocked = {};
      keys.forEach(function (k) { row.blocked[k] = categoryBlocked(d, s, k); });
      return row;
    }

    keys.forEach(function (k) {
      var value;
      if (k === 'tax') value = savePartAny(a, k, s, toNum(acc[k]), d);
      else if (k === 'debt') {
        var debtLimit = debtTotals(d).total;
        var debtAcc = Math.max(0, Math.min(toNum(acc.debt), debtLimit));
        value = debtLimit === 0 ? 0 : savePart(a, k, s, debtAcc, debtLimit, d);
      } else value = savePart(a, k, s, toNum(acc[k]), undefined, d, false);
      applied[k] = value;
      row[k] = value;
    });
    // Для совместимости с старыми вызовами.calcRow всегда возвращает поля
    // начальных категорий, даже если категория удалена из копилок.
    ['tax', 'pharma', 'care', 'debt', 'unforeseen'].forEach(function (k) {
      if (typeof row[k] !== 'number') { row[k] = 0; applied[k] = 0; }
    });
    row.unforeseen = applied.unforeseen;
    row.free = b - sumApplied(applied);
    row.applied = applied;
    row.blocked = {};
    keys.forEach(function (k) { row.blocked[k] = categoryBlocked(d, s, k); });
    row.careBlocked = !!row.blocked.care;
    row.careBlockedBy = 'pharma';
    return row;
  }

  function debtPartOfRow(d, s, A) {
    var row = calcRow(d, s, A);
    return row ? row.debt : 0;
  }
  function ensureAccumulators(d, s) {
    if (!d.accumulators) d.accumulators = {};
    categoryKeys(s).forEach(function (k) { if (typeof d.accumulators[k] !== 'number') d.accumulators[k] = 0; });
    return d.accumulators;
  }
  function applyEarning(d, s, amount) {
    s = s || normalizeSettings({});
    var row = calcRow(d, s, amount);
    if (!row) return null;
    var acc = ensureAccumulators(d, s);
    var manualDebtInfo = debtTotals(d);
    categoryKeys(s).forEach(function (k) {
      var c = s[k];
      var manualDebt = k === 'debt';
      var limit = manualDebt ? manualDebtInfo.total : (c.limit === null || c.limit === undefined ? Infinity : c.limit);
      var current = toNum(acc[k]);
      if (manualDebt && limit === 0) return;
      if (manualDebt) current = Math.max(0, Math.min(current, limit));
      acc[k] = Math.max(0, Math.min(limit, current + toNum(row.applied[k])));
    });
    return row.applied;
  }
  function unapplyEarning(d, applied) {
    if (!applied) return;
    if (!d.accumulators) d.accumulators = {};
    Object.keys(applied).forEach(function (k) {
      d.accumulators[k] = Math.max(0, toNum(d.accumulators[k]) - toNum(applied[k]));
    });
  }
  function adjustDebtAccumulator(d, delta) {
    if (!d.accumulators) d.accumulators = {};
    d.accumulators.debt = Math.max(0, toNum(d.accumulators.debt) + toNum(delta));
    return d.accumulators.debt;
  }
  function sumPayments(s, mode) {
    var t = 0;
    (s.payments || []).forEach(function (p) {
      if (mode === 'all') { t += toNum(p.amount); return; }
      if (p.include !== false) t += toNum(p.amount);
    });
    return t;
  }

  function compute(dataIn, settingsIn) {
    var s = normalizeSettings(settingsIn);
    var hasExplicitAccumulators = !!(dataIn && dataIn.accumulators && typeof dataIn.accumulators === 'object');
    var d = normalizeData(dataIn);
    ensureAccumulators(d, s);
    if (d.earnings === null) {
      d.earnings = seedEarnings();
      if (hasExplicitAccumulators) {
        // Не пересчитываем уже сохранённые балансы при миграции старых
        // данных. Примерный заработок остаётся, но не списывается повторно.
        d.earnings.forEach(function (e) { if (e.split) e.applied = {}; });
      } else {
        categoryKeys(s).forEach(function (k) { d.accumulators[k] = 0; });
        d.earnings.forEach(function (e) { if (e.split) e.applied = applyEarning(d, s, e.amount); });
      }
    }

    // Общая сумма реальных отложений: все текущие копилки, кроме налога
    // и долга. Неразобранная транзакция здесь не участвует.
    var deferredTotal = categoryKeys(s).reduce(function (sum, k) {
      return k === 'tax' || k === 'debt' ? sum : sum + toNum(d.accumulators[k]);
    }, 0);

    var STD = (s.sumPresets && s.sumPresets.length) ? s.sumPresets : [1000, 2000, 3000, 4000, 5000, 6000, 8000, 10000, 25000];
    var rows = STD.map(function (a) { return calcRow(d, s, a); });
    rows.push(calcRow(d, s, d.customSum));
    var earnings = d.earnings;
    var activeIdx = -1;
    for (var i = earnings.length - 1; i >= 0; i--) if (earnings[i].amount && !earnings[i].split) { activeIdx = i; break; }
    var active = activeIdx >= 0 ? earnings[activeIdx] : null;
    var last = earnings.length ? earnings[earnings.length - 1] : null;
    var allDone = !!(last && last.split);
    var highlightRow = -1;
    if (active && !allDone) {
      for (var r = 0; r < rows.length; r++) if (rows[r] && rows[r].a === active.amount) { highlightRow = r; break; }
    }

    var deferred = 0, free = 0, deferredFormula = '', freeFormula = '';
    if (!allDone && active) {
      var actRow = null;
      for (var k = 0; k < rows.length; k++) if (rows[k] && rows[k].a === active.amount) { actRow = rows[k]; break; }
      if (!actRow) actRow = calcRow(d, s, active.amount);
      deferred = actRow ? sumApplied(actRow.applied) : 0;
      free = actRow ? actRow.free : 0;
      deferredFormula = 'Сумма отложений по категориям';
      freeFormula = 'Поступление минус отложения, до платежей';
    }
    var debtInfo = debtTotals(d);
    var hasManualDebts = debtInfo.rows.length > 0;
    var debtLimit = debtInfo.total;
    var savedDebt = Math.max(0, Math.min(toNum(d.accumulators.debt), debtLimit));
    var realDebt = Math.max(0, debtLimit - savedDebt);
    var toEarn = realDebt === 0 ? 0 : (s.debt.pct > 0 ? ceiling(realDebt / s.debt.pct, s.fees.roundStep) : 0);
    var earnRows = earnings.map(function (e) {
      var amt = toNum(e.amount);
      return Object.assign({}, e, { payment: e.payment, amount: e.amount, debtPart: debtPartOfRow(d, s, amt), date: e.date, split: !!e.split });
    });
    var totalDebtPart = earnRows.reduce(function (sum, r) { return sum + r.debtPart; }, 0);

    var careBlockedNow = categoryKeys(s).indexOf('care') >= 0 && dependencyBlocked(d, s, 'care');
    var filled = {};
    var blocked = {};
    categoryKeys(s).forEach(function (k) {
      var lim = k === 'debt' ? debtLimit : s[k].limit;
      filled[k] = lim !== null && lim !== undefined && lim > 0 && toNum(d.accumulators[k]) >= lim;
      blocked[k] = categoryBlocked(d, s, k);
    });

    var goalsSum = (s.goals || []).reduce(function (sum, g) { return sum + toNum(g.cost); }, 0);
    var gc = s.goalsConfig || {};
    var manualPct = typeof gc.pct === 'number' ? gc.pct : 0;
    var goalsSharePctPre = effectiveGoalShare(d, s);
    var goals = (s.goals || []).map(function (g) {
      var cost = toNum(g.cost), need = null;
      if (cost > 0) {
        if (gc.autoCalc === false) need = manualPct > 0 ? ceiling(cost / (manualPct / 100), s.fees.roundStep) : null;
        else {
          var share = goalsSharePctPre / 100;
          need = share > 0 ? ceiling(cost / share, s.fees.roundStep) : null;
        }
      }
      return { tags: g.tags || [], tag: (g.tags || []).join(', '), priority: g.priority, title: g.title, cost: cost, need: need };
    });
    var goalsSharePct = gc.autoCalc === false ? manualPct : goalsSharePctPre;

    var payByPeriod = { monthly: 0, yearly: 0, once: 0, other: 0 };
    (s.payments || []).forEach(function (p) {
      if (p.include === false) return;
      var amt = toNum(p.amount), per = String(p.period || '').trim().toLowerCase();
      if (per === 'ежемесячно' || per === '') payByPeriod.monthly += amt;
      else if (per === 'ежегодно') payByPeriod.yearly += amt;
      else if (per === 'единоразово') payByPeriod.once += amt;
      else payByPeriod.other += amt;
    });
    payByPeriod.monthlyTotal = payByPeriod.monthly + payByPeriod.other + payByPeriod.yearly / 12;

    return {
      settings: s, data: d, names: s.names, enabled: s.enabled, filled: filled, blocked: blocked,
      categoryKeys: categoryKeys(s), orderedCategoryKeys: orderedCategoryKeys(s), customCategories: s.customCategories,
      careBlocked: careBlockedNow, mainBlocks: s.mainBlocks, rows: rows, sumPresets: STD,
      highlightRow: highlightRow, activeIndex: activeIdx, active: active, allDone: allDone,
      deferred: deferred, free: free, deferredFormula: deferredFormula, freeFormula: freeFormula,
      deferredTotal: deferredTotal,
      earnings: earnRows, totalDebtPart: totalDebtPart, extraPayments: d.extraPayments,
      goalPurchases: d.goalPurchases, debts: debtInfo.rows, debtRepayments: d.debtRepayments,
      debtInfo: debtInfo, accumulators: d.accumulators,
      debt: { limit: debtLimit, realDebt: realDebt, toEarn: toEarn, pct: s.debt.pct, saved: savedDebt, total: debtInfo.total, original: debtInfo.original, repaid: debtInfo.repaid, hasManual: hasManualDebts, empty: debtInfo.total === 0 },
      payments: s.payments, paymentsSum: sumPayments(s, 'all'), payByPeriod: payByPeriod,
      paymentsIncluded: sumPayments(s, 'incl'), goals: goals, goalsSum: goalsSum,
      goalsSharePct: goalsSharePct, goalsConfig: s.goalsConfig, accent: s.accent,
      moneyOnAccount: d.moneyOnAccount, customSum: d.customSum
    };
  }

  function effectiveGoalShare(d, s) {
    var ref = 100000;
    var r = calcRow(d, s, ref);
    if (!r) return 0;
    var payments = sumPayments(s, 'incl');
    return Math.max(0, r.a > 0 ? Math.round((r.free - payments) / r.a * 1000) / 10 : 0);
  }
  function solveForGoal(cost, dataIn, settingsIn) {
    var s = normalizeSettings(settingsIn), d = normalizeData(dataIn);
    var lo = 0, hi = 2000000;
    for (var i = 0; i < 80; i++) {
      var mid = Math.round((lo + hi) / 2), r = calcRow(d, s, mid);
      if (!r) { lo = mid; continue; }
      var payments = sumPayments(s, 'incl');
      if (r.free - payments >= cost) hi = mid; else lo = mid;
    }
    return ceiling(hi, s.fees.roundStep);
  }

  var api = {
    round2: round2, ceiling: ceiling, num: num, toNum: toNum, money: money, pct: pct,
    calcRow: calcRow, compute: compute, solveForGoal: solveForGoal,
    applyEarning: applyEarning, unapplyEarning: unapplyEarning, adjustDebtAccumulator: adjustDebtAccumulator, effectiveGoalShare: effectiveGoalShare,
    normalizeSettings: normalizeSettings, normalizeData: normalizeData, categoryKeys: categoryKeys, orderedCategoryKeys: orderedCategoryKeys, categoryBlocked: categoryBlocked,
    sumPayments: sumPayments, seedEarnings: seedEarnings, debtTotals: debtTotals,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS, DEFAULT_DATA: DEFAULT_DATA, SETTING_FIELDS: SETTING_FIELDS, CATS: CATS
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FinEngine = api;
})(typeof window !== 'undefined' ? window : this);
