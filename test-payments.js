const assert=require('node:assert/strict');
const L=require('./payments'),E=require('./engine');
function fixture(period='Ежемесячно'){
 const s=E.normalizeSettings({payments:[{name:'Яндекс',amount:450,period,include:true},{name:'Интернет',amount:600,period,include:true}]});
 const d=E.normalizeData({earnings:[]});L.ensure(s,d,'2026-12');return {s,d};
}
let {s,d}=fixture();let r=L.rows(s,d);assert.equal(r.reduce((a,p)=>a+p.amount,0),1050);
L.toggle(s,d,r[0].id,true);assert.equal(L.rows(s,d).filter(p=>!p.paid).reduce((a,p)=>a+p.amount,0),600);
// Normalization, serialization, export/import retain stable identities and flags.
let ids=s.payments.map(p=>p.id);s=E.normalizeSettings(JSON.parse(JSON.stringify(s)));d=E.normalizeData(JSON.parse(JSON.stringify(d)));
assert.deepEqual(s.payments.map(p=>p.id),ids);assert.equal(L.rows(s,d)[0].paid,true);
assert.throws(()=>L.closeMonth(s,d,{}));L.closeMonth(s,d,{[ids[1]]:false});
r=L.rows(s,d);assert.equal(d.paymentBook.month,'2027-01');assert.equal(r[0].amount,450);assert.equal(r[0].paid,false);assert.equal(r[1].amount,1200);
L.toggle(s,d,ids[1],true);assert.equal(L.rows(s,d)[1].paid,true);L.toggle(s,d,ids[1],false);assert.equal(L.rows(s,d)[1].amount,1200);
L.closeMonth(s,d,Object.fromEntries(ids.map(id=>[id,false])));assert.equal(L.rows(s,d)[1].amount,1800);
// Annual obligations are due in their anniversary month, not divided by 12.
({s,d}=fixture('Ежегодно'));ids=s.payments.map(p=>p.id);L.closeMonth(s,d,Object.fromEntries(ids.map(id=>[id,true])));assert.equal(L.rows(s,d).length,0);
// One-off transfer must not add a second principal.
({s,d}=fixture('Единоразово'));ids=s.payments.map(p=>p.id);L.closeMonth(s,d,Object.fromEntries(ids.map(id=>[id,false])));assert.equal(L.rows(s,d)[0].amount,450);
L.closeMonth(s,d,Object.fromEntries(ids.map(id=>[id,true])));assert.equal(L.rows(s,d).length,0);
// Excluded bills create no new debt; deletion/reordering does not move flags.
({s,d}=fixture());r=L.rows(s,d);L.toggle(s,d,r[1].id,true);s.payments.reverse();assert.equal(L.rows(s,d)[0].paid,true);s.payments[1].include=false;assert.equal(L.rows(s,d).length,1);
// Renaming must not reset payment state; changing paid back to due clears review answer.
s.payments[0].name='Сеть';assert.equal(L.rows(s,d)[0].paid,true);d.paymentBook.entries[s.payments[0].id].reviewAnswer=true;L.toggle(s,d,s.payments[0].id,false);assert.equal(L.rows(s,d)[0].entry.reviewAnswer,undefined);
// Same names are allowed; duplicate/unsafe imported identities are repaired.
s.payments[1].id=s.payments[0].id;L.ensure(s,d);assert.notEqual(s.payments[0].id,s.payments[1].id);
assert.equal(L.next('2026-12'),'2027-01');assert.equal(L.month(new Date(2027,0,1)),'2027-01');
console.log('Payment ledger: separate answers, persistence, month/year rollover, arrears, annual and one-off bills, exclusions, identities — OK');
