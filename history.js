/* Bounded, in-memory undo/redo for complete application state. */
(function(root){
  'use strict';
  const encode=x=>JSON.stringify(x);
  class ActionHistory {
    constructor(limit=10){this.limit=limit;this.past=[];this.future=[];this.current=null;}
    reset(state){this.current=encode(state);this.past=[];this.future=[];}
    record(state){const next=encode(state);if(this.current===null){this.reset(state);return;}if(next===this.current)return;this.past.push(this.current);if(this.past.length>this.limit)this.past.shift();this.current=next;this.future=[];}
    undo(){if(!this.past.length)return null;this.future.push(this.current);this.current=this.past.pop();return JSON.parse(this.current);}
    redo(){if(!this.future.length)return null;this.past.push(this.current);this.current=this.future.pop();return JSON.parse(this.current);}
    static label(before,after){
      if(!before||!after)return 'изменение';
      const a=JSON.parse(before),b=JSON.parse(after),keys=['earnings','extraPayments','goalPurchases','debts','debtRepayments'];
      const labels={earnings:'удаление транзакции',extraPayments:'удаление операции',goalPurchases:'удаление покупки',debts:'удаление долга',debtRepayments:'удаление погашения'};
      if((a.data.goalPurchases||[]).length<(b.data.goalPurchases||[]).length){
        const oldIds=new Set((a.data.goalPurchases||[]).map(p=>p.id));
        const added=(b.data.goalPurchases||[]).find(p=>!oldIds.has(p.id));
        if(added&&added.legacyExtra&&(a.data.extraPayments||[]).length>(b.data.extraPayments||[]).length)return 'перенос операции в историю покупок';
        return added&&added.sourceCategory?'добавление покупки':'перенос цели в историю';
      }
      for(const key of keys)if((a.data[key]||[]).length>(b.data[key]||[]).length)return labels[key];
      if((a.data.debts||[]).length<(b.data.debts||[]).length)return 'добавление долга';
      if((a.data.debtRepayments||[]).length<(b.data.debtRepayments||[]).length)return 'добавление погашения';
      for(const key of ['payments','goals'])if((a.settings[key]||[]).length>(b.settings[key]||[]).length)return key==='payments'?'удаление платежа':'удаление цели';
      if(encode(a.data.paymentBook)!==encode(b.data.paymentBook))return 'отметки платежей / месяц';
      if(encode(a.data.earnings)!==encode(b.data.earnings))return 'изменение транзакций';
      if(encode(a.settings)!==encode(b.settings))return 'изменение настроек';
      return 'изменение данных';
    }
  }
  if(typeof module!=='undefined'&&module.exports)module.exports=ActionHistory;else root.ActionHistory=ActionHistory;
})(typeof window==='undefined'?globalThis:window);
