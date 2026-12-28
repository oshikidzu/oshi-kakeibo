// Проверка единого вида интерфейса: правила и примеры — docs/ui-kit.md
// Скрипт не даёт вернуть в index.html старые конструкции, которые уже заменены
// общими элементами (.pick, .switch, .iconbtn).
const fs = require('node:fs');
const path = require('node:path');

const file = path.join(__dirname, '..', 'index.html');
const lines = fs.readFileSync(file, 'utf8').split('\n');

const rules = [
  {
    id: 'native-select',
    re: /<select[^>]*class="[^"]*\binp\b/,
    hint: 'родной select в стиле поля — собери через .pick-wrap / .pick и меню #pickPop'
  },
  {
    id: 'delete-pill',
    re: /class="btn x/,
    hint: 'старая красная плашка удаления — используй deleteButton() (.iconbtn danger)'
  },
  {
    id: 'iconbtn-legacy',
    re: /\bicobtn\b|\binline-edit-btn\b|class="pen\b/,
    hint: 'старая иконочная кнопка — используй editButton() / deleteButton() (.iconbtn)'
  },
  {
    id: 'popover-legacy',
    re: /id="(periodPop|priorityPop|dependencyPop)"|els\('(periodPop|priorityPop|dependencyPop)(List)?'\)/,
    hint: 'своё меню вместо общего — открой openPickPop() или pickOpen()'
  },
  {
    id: 'dependency-picker-legacy',
    re: /\b(dependency-picker|dependency-native|dependency-select-wrap|dependency-option)\b/,
    hint: 'старая обёртка пикера зависимости — хватает data-picker на select'
  },
  {
    id: 'question-mark-header',
    re: /Разобрано\?/,
    hint: 'колонка называется «Разобрано», без знака вопроса'
  },
  {
    id: 'radius-literal',
    re: /border-radius\s*:\s*(?!var\(--r-|0(?:px)?\b|50%|inherit)/,
    hint: 'закругление только токеном var(--r-pill|--r-block|--r-menu|--r-row|--r-icon), 0 или 50% — см. docs/ui-kit.md'
  },
  {
    id: 'heading-legacy-class',
    re: /class="[^"]*\b(section-heading|history-heading|goals-heading|debt-repayments-title|purchase-history-title)\b/,
    hint: 'свой класс заголовка — блок это .block-title/.block-sub, подраздел .sub-title/.sub-note, мелкий .subhead'
  },
  {
    id: 'heading-inline-size',
    re: /<h[1-3][^>]*style="[^"]*font-size/,
    hint: 'размер заголовка задаёт класс, а не инлайновый стиль — см. docs/ui-kit.md, раздел 5'
  },
  {
    id: 'inline-cell-align',
    re: /<t[dh][^>]*style="[^"]*text-align/,
    hint: 'выравнивание ячейки — классом .c (по центру) или .r (справа), а не инлайн-стилем — см. docs/ui-kit.md, раздел 6'
  },
  {
    id: 'card-padding-literal',
    re: /\.card\{[^}]*padding:(?!var\(--pad-card)/,
    hint: 'отступ карточки — только токенами --pad-card-y / --pad-card-x, см. docs/ui-kit.md, раздел 7'
  },
  {
    id: 'num-token',
    re: /\.(kpi-sum|debt-total b|kopilki-total strong)\{[^}]*font-size:(?!var\(--num)/,
    hint: 'размер акцентного числа — токеном --num-lg / --num-md / --num-sm, см. docs/ui-kit.md, раздел 8'
  },
  {
    id: 'glyph-icons',
    re: /[\u2715\u270E\u2611\u2610\u21B6\u21B7\u263E\u2600]/,
    hint: 'символьные иконки — используй SVG (ICON_PEN / ICON_CLOSE / ICON_MOON / ICON_SUN)'
  }
];

const problems = [];
lines.forEach((line, index) => {
  rules.forEach(rule => {
    if (rule.re.test(line)) problems.push({ line: index + 1, id: rule.id, hint: rule.hint, text: line.trim().slice(0, 120) });
  });
});

// Структура страницы: у каждого раздела есть имя блока и его описание.
const source = lines.join('\n');
const lineOf = index => source.slice(0, index).split('\n').length;
const sectionRe = /<section class="sec[\s\S]*?<\/section>/g;
let section;
while ((section = sectionRe.exec(source))) {
  const line = lineOf(section.index);
  const text = (source.slice(section.index).match(/<section[^>]*>/) || ['<section>'])[0];
  if (!/class="block-title"/.test(section[0])) {
    problems.push({ line, id: 'block-title', hint: 'у раздела нет имени блока <h1 class="block-title"> — см. docs/ui-kit.md, раздел 5', text });
  }
  if (!/class="block-sub"/.test(section[0])) {
    problems.push({ line, id: 'block-sub', hint: 'у имени блока нет описания <p class="block-sub"> — см. docs/ui-kit.md, раздел 5', text });
  }
}

if (problems.length) {
  problems.sort((a, b) => a.line - b.line);
  problems.forEach(p => console.log('index.html:' + p.line + '  [' + p.id + '] ' + p.hint + '\n    ' + p.text));
  console.log('\nСтандарт интерфейса: docs/ui-kit.md');
  process.exit(1);
}

console.log('UI kit: меню, переключатели и кнопки собраны по стандарту — ок');
