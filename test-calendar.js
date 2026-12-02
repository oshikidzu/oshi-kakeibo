// Проверяем закрытие календаря без браузерных зависимостей.
// Важно: при смене месяца кнопка удаляется до того, как клик дойдёт до document.
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const html = fs.readFileSync('index.html', 'utf8');
const script = html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
const match = script.match(/document\.addEventListener\('click', e => \{\s*const pop = els\('calendarPop'\);[\s\S]*?\n\}\);/);
assert(match, 'Обработчик календаря не найден');
let onClick;
let open = true;
const pop = { classList: {
  contains: name => name === 'open' && open,
  remove: name => { if (name === 'open') open = false; }
} };
const context = {
  document: { addEventListener: (name, fn) => { assert.strictEqual(name, 'click'); onClick = fn; } },
  els: id => { assert.strictEqual(id, 'calendarPop'); return pop; },
  calendarState: { month: 1 }
};
vm.runInNewContext(match[0], context);
const detachedButton = { closest: () => null };
onClick({ target: detachedButton, composedPath: () => [detachedButton, pop, context.document] });
assert.strictEqual(open, true, 'Смена месяца не должна закрывать календарь');
assert.notStrictEqual(context.calendarState, null, 'Состояние месяца должно сохраниться');
onClick({ target: { closest: () => null }, composedPath: () => [context.document] });
assert.strictEqual(open, false, 'Клик снаружи должен закрывать календарь');
assert.strictEqual(context.calendarState, null, 'При закрытии состояние должно очищаться');
open = true; context.calendarState = {};
onClick({ target: { closest: selector => selector === '.date-button' }, composedPath: () => [context.document] });
assert.strictEqual(open, true, 'Клик по кнопке даты не должен сразу закрывать календарь');
console.log('Календарь: переход по месяцам и закрытие — OK');
