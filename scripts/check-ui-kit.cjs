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
    id: 'glyph-icons',
    re: /[\u2715\u270E\u2611\u2610]/,
    hint: 'символьные иконки — используй SVG ICON_PEN / ICON_CLOSE'
  }
];

const problems = [];
lines.forEach((line, index) => {
  rules.forEach(rule => {
    if (rule.re.test(line)) problems.push({ line: index + 1, id: rule.id, hint: rule.hint, text: line.trim().slice(0, 120) });
  });
});

if (problems.length) {
  problems.forEach(p => console.log('index.html:' + p.line + '  [' + p.id + '] ' + p.hint + '\n    ' + p.text));
  console.log('\nСтандарт интерфейса: docs/ui-kit.md');
  process.exit(1);
}

console.log('UI kit: меню, переключатели и кнопки собраны по стандарту — ок');
