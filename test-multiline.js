const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(require('node:path').join(__dirname,'index.html'),'utf8');
const helpers=html.slice(html.indexOf('function growTextField('),html.indexOf("window.addEventListener('resize',resizeTextFields)"));
let added=0,blurred=0,prevented=0;
const ctx={getComputedStyle:()=>({borderTopWidth:'1',borderBottomWidth:'1',paddingTop:'8',paddingBottom:'8',lineHeight:'20'}),document:{querySelectorAll:()=>[]},earnAdd:()=>added++};
vm.createContext(ctx);vm.runInContext(helpers,ctx);
const field={style:{},scrollHeight:36,getClientRects:()=>[{}],blur:()=>blurred++};
ctx.growTextField(field);assert.equal(field.style.height,'38px');assert.equal(field.style.overflowY,'hidden');
field.scrollHeight=56;ctx.growTextField(field);assert.equal(field.style.height,'58px');
field.scrollHeight=200;ctx.growTextField(field);assert.equal(field.style.height,'78px');assert.equal(field.style.overflowY,'auto');
field.scrollHeight=36;ctx.growTextField(field);assert.equal(field.style.height,'38px');assert.equal(field.style.overflowY,'hidden');
const key={key:'Enter',ctrlKey:false,preventDefault:()=>prevented++};ctx.multilineKey(key,field);assert.equal(blurred,0);assert.equal(prevented,0);
key.ctrlKey=true;ctx.multilineKey(key,field);assert.equal(blurred,1);ctx.multilineKey(key,field,true);assert.equal(added,1);
key.isComposing=true;ctx.multilineKey(key,field,true);assert.equal(added,1);
// Поля заработка, истории покупок, долга и его погашения.
assert.equal((html.match(/<textarea class="inp auto-text"/g)||[]).length,5);
console.log('Multiline fields: grow/shrink, 3-line cap, scrolling, Enter, Ctrl+Enter, IME — OK');
