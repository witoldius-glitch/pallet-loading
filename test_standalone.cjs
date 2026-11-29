const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8');
const ctx={TextDecoder,Uint8Array,atob,console};vm.createContext(ctx);
vm.runInContext(html.match(/<script id="packing">([\s\S]*?)<\/script>/)[1],ctx);
const P={length:1200,width:800,max_height:1800,max_weight:1000};
const item=o=>({id:'a',name:'Сок',length:400,width:300,height:250,weight:12,quantity:10,is_fragile:false,...o});
let tests=0;function test(name,fn){fn();tests++;console.log('OK '+name);}
function validate(r){
 let total=0;
 for(const pallet of r.pallets){let weight=0;const boxes=pallet.boxes;for(let i=0;i<boxes.length;i++){
 const a=boxes[i];total++;weight+=a.weight;const original=r.order.items.find(x=>x.id===a.id);
 assert.equal(a.height,original.height);assert(a.length===original.length&&a.width===original.width||a.length===original.width&&a.width===original.length);
 assert(a.x>=0&&a.y>=0&&a.z>=0);assert(a.x+a.length<=r.pallet.length+1e-6&&a.y+a.width<=r.pallet.width+1e-6&&a.z+a.height<=r.pallet.max_height+1e-6);
 let area=0,center=a.z===0;
 for(let j=0;j<boxes.length;j++){if(i===j)continue;const b=boxes[j];const dx=Math.min(a.x+a.length,b.x+b.length)-Math.max(a.x,b.x),dy=Math.min(a.y+a.width,b.y+b.width)-Math.max(a.y,b.y);if(dx<=1e-7||dy<=1e-7)continue;
 assert(Math.min(a.z+a.height,b.z+b.height)-Math.max(a.z,b.z)<=1e-7,'intersection');
 if(b.is_fragile)assert(a.z<b.z+b.height-1e-7,'load above fragile');
 if(Math.abs(b.z+b.height-a.z)<1e-7){assert(j<i,'support appears later');assert(!b.is_fragile);assert(a.weight<=b.weight+1e-7);area+=dx*dy;center ||= a.x+a.length/2>=b.x-1e-7&&a.x+a.length/2<=b.x+b.length+1e-7&&a.y+a.width/2>=b.y-1e-7&&a.y+a.width/2<=b.y+b.width+1e-7;}}
 const ratio=a.z===0?1:area/(a.length*a.width);assert(ratio>=.75-1e-7,'unsupported');assert(center);assert(Math.abs(a.support_ratio-ratio)<1e-6);}
 assert(Math.abs(weight-pallet.total_weight)<1e-6);if(r.pallet.max_weight!==null)assert(weight<=r.pallet.max_weight+1e-6);}
 assert.equal(total,r.packed_count);
}
const solve=items=>ctx.solveOrder({pallet:P,items});
test('demo heterogeneous and fragile',()=>{const r=solve([item(),item({id:'b',length:600,width:400,height:400,weight:3,quantity:4,is_fragile:true})]);assert.equal(r.packed_count,14);validate(r);console.log('sample pallets: '+r.pallets.length);});
test('weight splits pallets',()=>{const r=ctx.solveOrder({pallet:{...P,max_weight:15},items:[item({quantity:3})]});assert.equal(r.pallets.length,3);validate(r);});
test('rotation only horizontal',()=>{const r=solve([item({length:700,width:1100,quantity:1})]);assert(r.pallets[0].boxes[0].rotated);validate(r);});
test('cannot tip tall box',()=>{const r=solve([item({height:2000})]);assert.equal(r.packed_count,0);assert.equal(r.unplaced[0].quantity,10);});
test('fragile gets its own clear column',()=>{const r=solve([item({length:1200,width:800,quantity:3,is_fragile:true})]);assert.equal(r.pallets.length,3);validate(r);});
test('unknown weight and unlimited',()=>{const r=ctx.solveOrder({pallet:{...P,max_weight:null},items:[item({weight:0})]});validate(r);});
test('duplicate IDs merge',()=>assert.equal(solve([item(),item()]).packed_count,20));
test('conflicting duplicates rejected',()=>assert.throws(()=>solve([item(),item({height:100})])));
for(const v of [0,-1,NaN,Infinity])test('reject dimension '+v,()=>assert.throws(()=>solve([item({length:v})])));
test('quantity integer',()=>assert.throws(()=>solve([item({quantity:1.2})])));
test('500 limit',()=>assert.throws(()=>solve([item({quantity:501})])));
test('CSV quotes and decimals',()=>{const rows=ctx.parseTableText('Артикул;Название;Длина;Ширина;Высота;Вес;Количество;Хрупкое\na;"Сок; новый";400;300;250;12,5;2;Нет\nb;Чипсы;400;300;200;1;1;Да');assert.equal(rows[0].weight,12.5);assert.equal(rows[0].name,'Сок; новый');validate(solve(rows));});
test('TSV 7 columns',()=>assert.equal(ctx.parseTableText('a\t400\t300\t250\t0\t2\tДа')[0].is_fragile,true));
test('invalid CSV rejected',()=>assert.throws(()=>ctx.parseTableText('a;400;300')));
test('UTF8 base64',()=>{const source={pallet:P,items:[item({name:'Краска Ёж 中文'})]},b64=Buffer.from(JSON.stringify(source)).toString('base64');assert.equal(ctx.decodeOrder(b64).items[0].name,source.items[0].name);assert.equal(ctx.decodeOrder(b64.replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'' )).items[0].name,source.items[0].name);});
test('random support geometry',()=>{let state=42;const rnd=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);const items=Array.from({length:16},(_,i)=>item({id:String(i),length:[200,300,400,600][Math.floor(rnd()*4)],width:[200,300,400][Math.floor(rnd()*3)],height:[150,250,400][Math.floor(rnd()*3)],weight:[0,1,5,15][Math.floor(rnd()*4)],quantity:4,is_fragile:i%5===0}));const r=solve(items);assert.equal(r.packed_count,64);validate(r);});
test('CSV comma delimiter and quoted decimal',()=>{const rows=ctx.parseTableText('Name,Length,Width,Height,Weight,Quantity,Fragile\na,400,300,250,"12,5",2,false');assert.equal(rows[0].weight,12.5);assert.equal(rows[0].id,'a');});
test('semicolon CSV ignores embedded tab',()=>{const rows=ctx.parseTableText('Товар;Название;Длина;Ширина;Высота;Вес;Количество;Хрупкое\na;"Сок\tновый";400;300;250;0;2;нет');assert.equal(rows[0].name,'Сок\tновый');});
for(const header of ['Номенклатура','Товар','Name'])test('header '+header,()=>assert.equal(ctx.parseTableText(header+';Длина;Ширина;Высота;Вес;Количество;Хрупкое\na;400;300;250;0;2;Нет')[0].id,'a'));
test('rounded output and warnings',()=>{const r=ctx.solveOrder({pallet:{...P,max_weight:null},items:[item({weight:0.1,quantity:3})]});assert.equal(r.pallets[0].total_weight,0.3);assert.equal(r.pallets[0].volume_utilization,5.21);assert.equal(r.warnings.length,1);assert.equal(solve([item()]).warnings.length,0);});
test('fractional coordinates remain nonnegative',()=>{const r=ctx.solveOrder({pallet:{...P,length:0.3,width:0.2},items:[item({length:0.1,width:0.2,quantity:6})]});validate(r);});

// Exercise actual UI handlers with a minimal DOM, without loading WebGL/CDNs.
function uiContext(workerMode, search='') {
 const elements=new Map(),timers=[];
 const element=()=>({children:[],dataset:{},style:{},value:'',checked:false,textContent:'',
   append(...children){this.children.push(...children);},replaceChildren(){this.children=[];},
   setAttribute(){},addEventListener(){},close(){this.closed=true;},
   querySelectorAll(){return this.children.flatMap(td=>td.children).filter(el=>el.dataset.key);}});
 const get=id=>{if(!elements.has(id))elements.set(id,element());return elements.get(id);};
 const sandbox={TextDecoder,Uint8Array,atob,console,Blob,URL,URLSearchParams,
   location:{search},document:{getElementById:get,createElement:element,createTextNode:text=>text},
   setTimeout:fn=>timers.push(fn),Worker:class {
     constructor(){if(workerMode==='throw')throw Error('CSP');sandbox.activeWorker=this;}
     terminate(){this.terminated=true;}postMessage(){}
   }};
 sandbox.window=sandbox;vm.createContext(sandbox);
 vm.runInContext(html.match(/<script id="packing">([\s\S]*?)<\/script>/)[1],sandbox);
 const ui=html.match(/<script>\s*const \$=id[\s\S]*?<\/script>/)[0].replace(/^<script>|<\/script>$/g,'');
 vm.runInContext(ui,sandbox);
 sandbox.flush=()=>{while(timers.length)timers.shift()();};
 sandbox.get=get;return sandbox;
}
test('Worker construction failure falls back',()=>{const ui=uiContext('throw');ui.flush();assert.match(ui.get('status').textContent,/Коробок: 33/);assert.equal(ui.get('calculate').disabled,false);});
test('Worker asynchronous failure falls back',()=>{const ui=uiContext('async');let prevented=false;ui.activeWorker.onerror({preventDefault(){prevented=true;}});ui.flush();assert(prevented);assert.match(ui.get('status').textContent,/Коробок: 33/);});
test('cancel pending fallback',()=>{const ui=uiContext('throw');ui.get('cancel').onclick();ui.flush();assert.equal(ui.get('status').textContent,'Расчёт остановлен.');});
test('editing cancels pending fallback',()=>{const ui=uiContext('throw');ui.markDirty();ui.flush();assert.match(ui.get('status').textContent,/Заказ изменён/);assert.equal(ui.get('calculate').disabled,false);});
test('optional fields render defaults',()=>{const ui=uiContext('async');ui.row({id:'optional',length:400,width:300,height:250,quantity:1});const fields=Object.fromEntries(ui.get('items').children.at(-1).querySelectorAll().map(el=>[el.dataset.key,el]));assert.equal(fields.name.value,'optional');assert.equal(fields.weight.value,0);assert.equal(fields.is_fragile.checked,false);});
test('import uses merged normalized order',()=>{const ui=uiContext('async');ui.get('replaceRows').checked=true;ui.get('pasteText').value='a;400;300;250;0;2;Нет\na;400;300;250;0;3;Нет';ui.get('importApply').onclick();assert.equal(ui.get('importError').textContent,'');assert.equal(ui.get('items').children.length,1);assert.equal(ui.readOrder().items[0].quantity,5);});
test('leading empty records for every delimiter',()=>{
 for(const delimiter of ['\t',';',',']) {
  const text='\r\n  \r\n'+['a','400','300','250','0','2','Нет'].join(delimiter);
  assert.equal(ctx.parseTableText(text)[0].id,'a');
 }
});
test('literal quote inside unquoted name',()=>{
 const rows=ctx.parseTableText('a;Коробка 12";400;300;250;0;2;Нет');
 assert.equal(rows[0].name,'Коробка 12"');
});
test('escaped quotes and multiline first record',()=>{
 const rows=ctx.parseTableText('\n\n'+'a;"Сок ""новый"";\nвкус";400;300;250;0;2;Нет');
 assert.equal(rows[0].name,'Сок "новый";\nвкус');
});
test('unclosed quote is rejected',()=>assert.throws(()=>ctx.parseTableText('a;"Сок;400;300;250;0;2;Нет'),/Незакрытая кавычка/));
const dataURL=order=>'?data='+Buffer.from(JSON.stringify(order)).toString('base64url');
test('URL validates and merges before rendering',()=>{
 const ui=uiContext('throw',dataURL({pallet:P,items:[item({id:' a ',name:undefined,quantity:2}),item({id:'a',name:undefined,quantity:3})]}));
 assert.equal(ui.get('items').children.length,1);
 assert.equal(ui.readOrder().items[0].id,'a');assert.equal(ui.readOrder().items[0].name,'a');
 assert.equal(ui.readOrder().items[0].quantity,5);ui.flush();assert.match(ui.get('status').textContent,/Коробок: 5/);
});
test('invalid URL leaves empty form and reports error',()=>{
 const ui=uiContext('throw',dataURL({pallet:P,items:[item({id:undefined})]}));
 assert.equal(ui.get('items').children.length,0);assert.match(ui.get('message').textContent,/Не удалось прочитать заказ из URL/);
});
test('row missing id renders empty string',()=>{
 const ui=uiContext('async');ui.row({});
 const id=ui.get('items').children.at(-1).querySelectorAll().find(el=>el.dataset.key==='id');assert.equal(id.value,'');
});
test('warnings display alongside unplaced errors',()=>{
 const ui=uiContext('throw',dataURL({pallet:{...P,max_weight:null},items:[item({height:2000})]}));ui.flush();
 assert.match(ui.get('message').textContent,/не размещено/);assert.match(ui.get('message').textContent,/Вес не ограничен/);assert.equal(ui.get('message').className,'error');
});
test('warnings alone do not mark result as error',()=>{
 const ui=uiContext('throw',dataURL({pallet:{...P,max_weight:null},items:[item()]}));ui.flush();
 assert.match(ui.get('message').textContent,/Вес не ограничен/);assert.equal(ui.get('message').className,'');
});
for(const [i,m] of [...html.matchAll(/<script(?: id="packing")?>([\s\S]*?)<\/script>/g)].entries())new vm.Script(m[1],{filename:'inline'+i});
console.log(tests+' tests passed');
