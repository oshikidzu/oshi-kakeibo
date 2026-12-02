const assert=require('node:assert/strict'),History=require('./history');
const h=new History(10);h.reset({n:0});for(let n=1;n<=15;n++)h.record({n});assert.equal(h.past.length,10);
for(let n=14;n>=5;n--)assert.deepEqual(h.undo(),{n});assert.equal(h.undo(),null);
for(let n=6;n<=15;n++)assert.deepEqual(h.redo(),{n});assert.equal(h.redo(),null);
h.undo();h.record({n:99});assert.equal(h.redo(),null);h.record({n:99});assert.equal(h.past.length,10);
let state={settings:{payments:[{id:'a',amount:450}],goals:[]},data:{earnings:[],paymentBook:{month:'2026-12',entries:{a:{paid:false}}}}};
h.reset(state);const before=JSON.parse(JSON.stringify(state));state.settings.payments.splice(0,1);h.record(state);assert.deepEqual(h.undo(),before);h.redo();assert.equal(JSON.parse(h.current).settings.payments.length,0);
console.log('History: 10 actions, undo/redo, branch reset, immutable snapshots, deletion restore — OK');
