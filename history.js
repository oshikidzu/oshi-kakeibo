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
      const a=JSON.parse(before),b=JSON.parse(after),keys=['earnings','extraPayments'];
      for(const key of keys)if((a.data[key]||[]).length>(b.data[key]||[]).length)return key==='earnings'?'удаление заработка':'удаление операции';
      for(const key of ['payments','goals'])if((a.settings[key]||[]).length>(b.settings[key]||[]).length)return key==='payments'?'удаление платежа':'удаление цели';
      if(encode(a.data.paymentBook)!==encode(b.data.paymentBook))return 'отметки платежей / месяц';
      if(encode(a.data.earnings)!==encode(b.data.earnings))return 'изменение заработков';
      if(encode(a.settings)!==encode(b.settings))return 'изменение настроек';
      return 'изменение данных';
    }
  }
  if(typeof module!=='undefined'&&module.exports)module.exports=ActionHistory;else root.ActionHistory=ActionHistory;
})(typeof window==='undefined'?globalThis:window);
