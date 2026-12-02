/* Monthly payment ledger. Local calendar months; no automatic bank transactions. */
(function(root){
  'use strict';
  const clone = x => JSON.parse(JSON.stringify(x));
  const month = (date = new Date()) => date.getFullYear() + '-' + String(date.getMonth()+1).padStart(2,'0');
  const next = m => { const [y,n] = m.split('-').map(Number); return month(new Date(y,n,1)); };
  function ensure(settings, data, current = month()) {
    if (!data.paymentBook || !/^\d{4}-\d{2}$/.test(data.paymentBook.month || '')) {
      data.paymentBook = {month:current, entries:{}, archive:{}, completed:{}};
    }
    const book=data.paymentBook;
    book.entries=book.entries||{}; book.archive=book.archive||{}; book.completed=book.completed||{};
    const ids=new Set();
    settings.payments.forEach(p=>{
      if (!/^p-[a-z0-9-]+$/i.test(p.id || '') || ids.has(p.id)) p.id='p-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
      ids.add(p.id);
      if (!/^\d{4}-\d{2}$/.test(p.startMonth || '')) p.startMonth=book.month;
    });
    return book;
  }
  function recurring(p) {return p.period==='Ежемесячно'||p.period==='Ежегодно';}
  function scheduled(p,m) {
    if(p.startMonth>m)return false;
    if(p.period==='Ежегодно')return m.slice(5)===p.startMonth.slice(5);
    if(p.period==='Ежемесячно')return true;
    if(/^\d{4}-\d{2}-\d{2}$/.test(p.period||''))return p.period.slice(0,7)<=m;
    return true;
  }
  function rows(settings,data) {
    const b=ensure(settings,data);
    return settings.payments.map((p,index)=>{
      const entry=b.entries[p.id]||{carry:0,paid:false};
      const done=!recurring(p)&&b.completed[p.id];
      const base=scheduled(p,b.month)&&!done&&(!entry.carry||recurring(p)) ? Math.max(0,Number(p.amount)||0) : 0;
      const amount=base+(Number(entry.carry)||0);
      return {id:p.id,index,name:p.name,period:p.period,include:p.include!==false,amount,carry:entry.carry||0,paid:!!entry.paid,entry};
    }).filter(p=>p.include&&(p.amount>0||p.paid));
  }
  function toggle(settings,data,id,on) {
    const b=ensure(settings,data); const r=rows(settings,data).find(p=>p.id===id);
    if(!r)return;
    b.entries[id]=Object.assign({},r.entry,{paid:!!on});
    delete b.entries[id].reviewAnswer; delete b.reviewed;
  }
  // Each answer closes one month's obligation. An unpaid monthly bill is
  // carried IN ADDITION to next month's bill. Annual bills are never /12.
  function closeMonth(settings,data,answers={}) {
    const b=ensure(settings,data), list=rows(settings,data);
    if(list.some(r=>!r.paid&&typeof answers[r.id]!=='boolean'))throw new Error('Нужно ответить по каждому платежу');
    const entries={};
    list.forEach(r=>{
      const paid=r.paid||answers[r.id]===true;
      if(paid){ if(!recurring(settings.payments[r.index]))b.completed[r.id]=true; }
      else entries[r.id]={carry:r.amount,paid:false};
    });
    // Excluded payments do not generate debt, but an existing carried debt
    // remains available if the user includes that payment again.
    settings.payments.filter(p=>p.include===false).forEach(p=>{
      if(b.entries[p.id]?.carry&&!b.entries[p.id].paid)entries[p.id]={carry:b.entries[p.id].carry,paid:false};
    });
    b.archive[b.month]=list.map(r=>({id:r.id,name:r.name,amount:r.amount,paid:r.paid||answers[r.id]===true}));
    b.month=next(b.month);b.entries=entries;delete b.reviewed;
  }
  const api={month,next,ensure,rows,toggle,closeMonth};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.PaymentLedger=api;
})(typeof window==='undefined'?globalThis:window);
