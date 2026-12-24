// Amounts in test fixtures are in 10,000 KRW.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const {test} = require('node:test');
const source = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const imports = fs.readFileSync(path.join(__dirname, '..', 'settlement-import.js'), 'utf8');
const engine = vm.createContext({});
const start = source.indexOf('function amount(');
const end = source.indexOf('let years=0,submitted=false');
assert(start >= 0 && end > start);
vm.runInContext(source.slice(start, end), engine);
const {calc} = engine;
function legacyBudget(years=0){const f=1.025**years;return {N:12*Math.round(2500000*f),T:12*Math.round(1500000*f),travelLimit:Math.round(10000000*f)}}
const w = x => Math.round(x * 1e4);
const fit = (total) => ({s:Math.round(total*.7), q:total-Math.round(total*.7)});

// Fixture amounts are 만 원; unspecified data are examples for testing, not an account statement.
function build({start=100000, gain=0, end, endSplit, jar=9000, initial=100000, years=0, flows=[], year=2026,
  dividend=0, interest=0, cashSpent=0, extra=0, rollover=0, travel=0}={}) {
  const opening=fit(w(start)), closing=fit(w(end??(start+gain)));
  return {s0:opening.s,q0:opening.q,s:endSplit?w(endSplit[0]):closing.s,q:endSplit?w(endSplit[1]):closing.q,
    jar:w(jar),initial:w(initial),years,year,dividend:w(dividend),interest:w(interest),cashSpent:w(cashSpent),
    extra:w(extra),rollover:w(rollover),travel:w(travel),flows:flows.map(([kind,date,amt])=>({kind,date,amount:w(amt)}))};
}
function project(r) {
  const x={};
  for(const [key,val] of Object.entries(r)) {
    if(typeof val==='number') x[key]=val/1e4;
    else if(typeof val==='boolean') x[key]=val;
  }
  x.months=r.schedule.map(s=>s.month);
  x.sales=r.schedule.map(s=>s.amount/1e4);
  x.firstSpy=(r.schedule[0]?.spy??0)/1e4;
  x.firstQqq=(r.schedule[0]?.qqq??0)/1e4;
  x.futureMonths=r.schedule.filter(s=>!s.included).map(s=>s.month);
  x.cashUsed=r.cashLiving+r.cashTravel;
  x.cashUsed/=1e4;
  return x;
}
function invariants(v,r) {
 const fair=r.rem+r.jar+r.funded+r.dream+r.initialEmergency;
 const entering=r.stock+v.jar+v.rollover+v.dividend+v.interest-v.cashSpent;
 const e=[];
 if(fair!==entering)e.push('결산 재산 합계');
 if(r.spy+r.qqq!==r.rem||Math.abs(r.spy-.7*r.rem)>.50001)e.push('70:30 합계');
 if(r.ds+r.dq!==r.rem-r.stock)e.push('순매매 합계');
 if(r.upper!==3*r.N||r.jar<0||r.jar>r.upper)e.push('항아리 한도');
 if(r.dream>r.cap||r.cap>r.travelLimit||r.dream>v.travel)e.push('여행 한도');
 if(!r.normal&&(r.stockRefill||r.cashRefill||r.cap))e.push('긴축 배분');
 if(r.available<=0&&r.stockLiving)e.push('손실 시 일반매도');
 if(r.emergency){
   const sales=r.schedule.reduce((s,x)=>s+x.amount,0);
   if(r.funded+sales+r.unfunded-r.carry!==r.living)e.push('비상 연간 현금');
   if(r.schedule.some(s=>s.spy+s.qqq!==s.amount||s.amount>r.quarter||s.amount<=0))e.push('분할 매도');
 }
 return e;
}

const cases = require('./examples.json');
assert.equal(new Set(cases.filter(row=>typeof row.id==='number').flatMap(row=>[row.id,...(row.alsoCovers||[])])).size,75);
for (const [index, row] of cases.entries()) {
 test('사례 '+row.id+' ('+index+')',()=>{
  const input = build(row.input);
  const result = calc(input,row.budget??legacyBudget(input.years));
  const actual = project(result);
  for(const [key,value] of Object.entries(row.expected)){
   assert.deepEqual(JSON.parse(JSON.stringify(actual[key])),value,key);
  }
  assert.deepEqual(invariants(input,result),[]);
 });
}
function readAttr(tag,key) {
  const hit=tag.match(new RegExp('(?:^|\\s)'+key+'="([^"]*)"'));
  return hit?hit[1]:'';
}
// Offline DOM adapter. All field defaults, event listeners, calculations and result text are from index.html.
class Element {
  constructor(tag,src=''){
    this.tagName=tag;this.value=readAttr(src,'value');this.hidden=/\shidden(?:\s|>|=)/.test(src);this.children=[];this.handlers={};this.attributes={};this.dataset={};this.textContent='';
  }
  addEventListener(kind,fn){(this.handlers[kind]??=[]).push(fn);}
  dispatch(kind){for(const fn of this.handlers[kind]??[])fn({preventDefault(){}});if(kind==='click')this.onclick?.();}
  setAttribute(k,v){this.attributes[k]=v;}
  append(...items){for(const el of items){this.children.push(el);el.parent=this;}}
  replaceChildren(...items){this.children=[];this.append(...items);}
  remove(){this.parent.children=this.parent.children.filter(el=>el!==this);}
  scrollIntoView(){}
}
function form(mode=""){
  const dom={};
  for(const m of source.matchAll(/<([a-z][a-z0-9]*)\b[^>]*\bid="([^"]+)"[^>]*>/gi))dom[m[2]]=new Element(m[1],m[0]);
  const c=vm.createContext({document:{getElementById:k=>dom[k],body:new Element('body'),createElement:k=>new Element(k)},URLSearchParams,window:{location:{search:mode},matchMedia:()=>({matches:true,addEventListener(){}})}});
  for(const s of source.matchAll(/<script>([\s\S]*?)<\/script>/g))vm.runInContext(s[1],c);
  vm.runInContext(imports,c);
  function fill(k,v){dom[k].value=String(v);dom[k].dispatch('input');}
  function snapshot(){
    return {year:dom.year.value,visible:!dom.result.hidden,error:dom.error.hidden?'':dom.error.textContent,headline:dom.headline.textContent,gain:dom.gain.textContent,monthly:dom.monthly.textContent,travelCap:dom.travelcap.textContent,travelInput:dom.travel.value,hint:dom.travelhint.textContent,advice:dom.advice.children.map(x=>x.textContent),orders:Object.fromEntries(dom.orders.children.map(p=>p.children.map(x=>x.textContent)))};
  }
  return {c,dom,fill,set(kvs){for(const [k,v] of Object.entries(kvs))fill(k,v);},click(k){dom[k].dispatch('click');},submit(){dom.form.dispatch('submit');return snapshot();},snapshot};
}

// USD UI tests use explicit round-dollar budgets to make expected outputs easy to audit.
function usdForm(mode=""){
 const ui=form(mode);
 ui.set({baseNormal:'2500',baseTight:'1500',baseTravel:'10000'});
 if(!mode)ui.set({initial:'1000000',s0:'700000',q0:'300000',s:'763000',q:'345000',jar:'90000'});
 return ui;
}
test('USD input parsing and currency isolation',()=>{
 assert.equal(engine.amount('$1,731.35'),173135);
 assert.equal(engine.amount('1,731.35 USD'),173135);
 assert.equal(engine.amount('1731.35 달러'),173135);
 for(const x of ['9000만','9천','100원','1.001','-1','', 'abc'])assert(Number.isNaN(engine.amount(x)),x);
 assert.equal(engine.usd(173135),'$1,731.35');
 assert.equal(engine.valuation('7.7% 상승',1000000),1077000);
});
test('기존 생활비 기준을 한 번만 달러로 환산하고 물가만 반영한다',()=>{
 const ui=form();
 assert.equal(ui.dom.baseNormal.value,'1731.35');
 assert.equal(ui.dom.baseTight.value,'1038.81');
 assert.equal(ui.dom.baseTravel.value,'6925.40');
 ui.click('inflate');
 assert.equal(ui.dom.livingbase.textContent,'정상 $1,774.63 / 긴축 $1,064.78');
 ui.set({baseNormal:'2000',baseTight:'1000',baseTravel:'8000'});
 assert.equal(ui.dom.livingbase.textContent,'정상 $2,050.00 / 긴축 $1,025.00');
 ui.fill('baseTight','3000');assert.equal(ui.submit().visible,false);
});
test('빈칸과 명시한 0달러는 구분한다',()=>{
 const ui=usdForm();
 ui.set({year:2026,s:'560000',q:'240000',jar:'90000'});
 assert.equal(ui.submit().orders['항아리에 남겨 둔 연간 생활비'],'$18,000.00');
 for(const key of ['s0','q0','s','q','jar','initial']){
  const previous=ui.dom[key].value;ui.fill(key,'  ');const invalid=ui.submit();
  assert.equal(invalid.visible,false);assert.match(invalid.error,/입력/);ui.fill(key,previous);
 }
 ui.fill('jar','0');assert.equal(ui.submit().orders['즉시 (순매매 포함)'],'SPY $4,500.00 / QQQ $0.00');
});
test('연초 주식 없이 주식이 생기면 추가 투자 필요',()=>{
 const ui=usdForm();ui.set({year:2026,s0:'0',q0:'0',s:'70000',q:'30000',jar:'0'});
 assert.equal(ui.submit().visible,false);
 ui.click('addflow');const row=ui.dom.flowrows.children[0];
 row.children[0].value='2026-06-30';row.children[1].value='in';row.children[2].value='100000';
 const paid=ui.submit();assert.equal(paid.visible,true);assert.match(paid.gain,/총투자손익 \$0\.00/);
});
test('새 결산 연도에 여행비 초기화',()=>{
 const ui=usdForm();ui.fill('year',2026);ui.submit();ui.fill('travel','6000');
 assert.equal(ui.snapshot().orders['실제 여행비'],'$6,000.00');
 ui.fill('year',2026);assert.equal(ui.submit().orders['실제 여행비'],'$6,000.00');
 ui.fill('year',2027);assert.equal(ui.submit().orders['실제 여행비'],'$0.00');
});
test('항아리 현재 잔액과 생활비 배정 후 잔액 분리',()=>{
 const ui=usdForm();ui.set({year:2026,s:'700000',q:'300000',jar:'18000'});
 let r=ui.submit();assert.equal(r.orders['결산 직후 항아리 (생활비 몫 포함)'],'$18,000.00');
 assert.equal(r.orders['첫 달 생활비 사용 후 예상 항아리'],'$16,500.00');
 assert.equal(r.orders['연간 생활비 몫을 모두 쓴 후 항아리 (이월 전)'],'$0.00');
 ui.set({s:'0',q:'0',jar:'3000'});r=ui.submit();
 assert.equal(r.orders['첫 달 생활비 사용 후 예상 항아리'],'$1,500.00');
 assert.equal(r.orders['예상 연간 미확보 생활비'],'$15,000.00');
 ui.set({s:'2000',q:'1000',jar:'0'});r=ui.submit();assert(r.advice.some(x=>x.includes('즉시 매도 후 생활비 확보액 $3,000.00')));
});
test('현금과 주식 수익 소진 후 항아리 사용',()=>{
 const ui=usdForm();ui.set({year:2026,s:'711900',q:'305100',jar:'50000'});
 let r=ui.submit();assert.equal(r.orders['항아리에 남겨 둔 연간 생활비'],'$1,000.00');
 assert.equal(r.orders['첫 달 생활비 사용 후 예상 항아리'],'$50,000.00');
 assert.equal(r.orders['연간 생활비 몫을 모두 쓴 후 항아리 (이월 전)'],'$49,000.00');
});
for(const version of ['v1','v3']){
 test('USD 자료 가져오기 및 잘못된 KRW 자료 차단 '+version,async()=>{
  const ui=usdForm('?import='+version);assert.equal(ui.dom.importpanel.hidden,false);assert.equal(ui.submit().visible,false);
  const data={schema:'chilljoe-settlement-v1',mode:'actual',currency:'USD',values:{s0:910000,q0:390000,s:1071000.25,q:459000,jar:90000}};
  ui.dom.importfile.files=[{name:'fixture.json',size:200,text:async()=>JSON.stringify(data)}];await ui.dom.importfile.onchange();
  assert.equal(ui.dom.s.value,'1071000.25');
  ui.set({year:2026,initial:'1800000'});const r=ui.submit();assert.equal(r.visible,true);assert.equal(r.travelCap,'$0.00');
  ui.dom.importfile.files=[{name:'bad.json',size:200,text:async()=>JSON.stringify({...data,currency:'KRW'})}];await ui.dom.importfile.onchange();
  assert.match(ui.dom.importstatus.textContent,/USD/);assert.equal(ui.dom.s.value,'1071000.25');
  assert.equal(ui.dom.demobtn.hidden,version!=='v3');
  if(version==='v3'){ui.click('demobtn');assert.equal(ui.dom.initial.value,'700000');assert.equal(ui.submit().visible,true);}
 });
}
test('2026년 12월 23일 동일 조건 달러 결산',()=>{
 const ui=form();
 ui.set({year:2026,initial:'505554.20',s0:'353887.94',q0:'151666.26',s:'381143.63',q:'167207.91',jar:'62291.34',dividend:'2427.55',interest:'2277.47'});
 ui.click('inflate');const r=ui.submit();
 assert.equal(r.visible,true);assert.equal(r.monthly,'$1,774.63');assert.equal(r.travelCap,'$4,389.29');
 assert.equal(r.orders['결산 후 주식자산'],'$530,165.66');
 assert.equal(r.orders['결산 직후 항아리 (생활비 몫 포함)'],'$63,886.68');
 assert.equal(ui.dom.settlementGauge.dataset.state,'travel');
});
test('10,000개 조합의 배분 및 잔액 보존',()=>{
let state=571321;
function random(max){state=(Math.imul(state,1664525)+1013904223)>>>0;return Math.floor(state/4294967296*max);}
const NTRIALS=10000, errors=[],freq={normal:0,austere:0,emergency:0,travel:0};
for(let i=0;i<NTRIALS;i++){
 const start=random(500001),deposit=random(70001),withdraw=random(Math.min(start+deposit,90000)+1);
 const d=random(12001),intr=random(3501),en=random(500001);
 const f={start,end:en,jar:random(25001),initial:1+random(400000),years:random(8),dividend:d,interest:intr,cashSpent:random(d+intr+1),extra:random(9001),rollover:random(2501),travel:random(2401),
   flows:[['in','2026-01-15',deposit],['out','2026-09-20',withdraw]].filter(x=>x[2]>0)};
 const v=build(f),r=calc(v,legacyBudget(v.years)),e=invariants(v,r);
 if(r.normal)freq.normal++;else freq.austere++;
 if(r.emergency)freq.emergency++; if(r.cap>0)freq.travel++;
 if(e.length)errors.push({i,e});
}
assert.deepEqual(errors,[]);
});

test('결산 결과에 맞게 계기판 바늘·명판·예산이 함께 바뀐다',()=>{
 const ui=usdForm();
 const scenarios=[
  [{s:'700000',q:'300000',jar:'90000'},'lean','긴축 생활','$1,500.00'],
  [{s:'2000',q:'1000',jar:'0'},'shortfall','생활비 부족','$1,500.00'],
  [{s:'500000',q:'200000',jar:'1500'},'emergency','비상 생존','$1,500.00'],
  [{s:'742000',q:'318000',jar:'90000'},'normal','정상 생활','$2,500.00'],
  [{s:'800000',q:'400000',jar:'90000'},'travel','세계 여행 가능','$2,500.00']
 ];
 for(const [fields,state,label,monthly] of scenarios){
  ui.set({year:2030,...fields});const output=ui.submit();
  assert.equal(output.visible,true);assert.equal(ui.dom.settlementGauge.dataset.state,state);
  assert.equal(output.headline,'2031년 · '+label);assert.equal(ui.dom.dialBudget.textContent,'월 생활비 목표 '+monthly);
 }
 ui.fill('travel','6000');assert.equal(ui.snapshot().headline,'2031년 · 여행비 배정');
 ui.fill('travel','');assert.equal(ui.snapshot().headline,'2031년 · 세계 여행 가능');
 ui.click('inflate');assert.equal(ui.dom.dialBudget.textContent,'월 생활비 목표 $2,562.50');
 ui.fill('year',2031);assert.equal(ui.submit().headline,'2032년 · 세계 여행 가능');
 ui.fill('jar','');assert.equal(ui.submit().visible,false);
});
test('모든 판정은 같은 계기판 위에서 다른 위치를 가리킨다',()=>{
 const angles=new Map([...source.matchAll(/data-state="(\w+)"\] \{--angle:(-?\d+)deg/g)].map(m=>[m[1],Number(m[2])]));
 assert.equal(angles.size,5);
 const positions=['shortfall','emergency','lean','normal','travel'].map(k=>angles.get(k));
 assert(positions.every((v,i)=>i===0||positions[i-1]<v));
 assert(positions[2]<0 && positions[3]===0 && positions[4]>0);
 assert(source.includes('assets/settlement-dial.webp'));
});

test('승인된 여행 가능 결산 보고서: 항아리 변화와 1월 자금 합계',()=>{
 const ui=form();
 ui.set({year:2026,initial:'505554.20',s0:'353887.94',q0:'151666.26',s:'381143.63',q:'167207.91',jar:'62291.34',jar0:'62328.60',jarReason:'SGOV',dividend:'2427.55',interest:'2277.47'});
 ui.click('inflate');const r=ui.submit();
 const text=id=>ui.dom[id].children.map(x=>x.textContent).join(' ');
 assert.equal(ui.dom.reportTitle.textContent,'🎉 2026년 결산을 축하드립니다!');
 assert.match(text('reportIntro'),/\$47,502\.36/);
 assert.match(text('reportLiving'),/물가상승률 2\.5%를 반영하여 매달 \$1,774\.63/);
 assert.match(text('reportTravel'),/\$4,389\.29/);
 assert.match(text('reportJar'),/SGOV 가격 변동으로 \$37\.26 줄어/);
 assert.match(text('reportJar'),/\$1,595\.34를 추가로 채웁니다/);
 assert.match(text('reportJar'),/\$63,886\.68/);
 assert.match(text('reportTasks'),/\$22,890\.90/);
 assert.match(text('reportTasks'),/\$18,185\.88/);
 const items=ui.dom.reportTasks.children.filter(x=>x.tagName==='ul').flatMap(x=>x.children.map(y=>y.textContent));
 assert(items.includes('SPY $10,027.67 매도'));
 assert(items.includes('QQQ $8,158.21 매도'));
 assert(items.includes('1년 치 생활비 $21,295.56 별도 보관'));
 assert(items.includes('항아리에 $1,595.34 충전'));
 assert.equal(r.orders['결산 후 주식자산'],'$530,165.66');
 ui.set({jar0:'',jarReason:''});ui.submit();
 assert.doesNotMatch(text('reportJar'),/가격 변동|시작한 항아리/);
 ui.set({jar0:'oops'});assert.equal(ui.submit().visible,false);
});
test('다섯 시나리오별 보고서와 비상 상황 수치, 무단 추정 없음',()=>{
 const ui=usdForm();
 const cases=[
  [{s:'800000',q:'400000',jar:'90000'},'축하드립니다','여행비',''],
  [{s:'742000',q:'318000',jar:'90000'},'축하드립니다','정상 생활비',''],
  [{s:'630000',q:'270000',jar:'90000'},'마쳤습니다','항아리 덕분에',''],
  [{s:'500000',q:'200000',jar:'1500'},'비상 생존','항아리에 남은 돈을 합쳐도',''],
  [{s:'2000',q:'1000',jar:'0'},'생활비 부족','모두 매도해도','$15,000.00']
 ];
 for(const [values,title,phrase,shortfall] of cases){
  ui.set({year:2026,...values});assert(ui.submit().visible);
  assert(ui.dom.reportTitle.textContent.includes(title));
  assert(ui.dom.reportIntro.children.map(x=>x.textContent).join(' ').includes(phrase));
  if(shortfall)assert(ui.dom.reportLiving.children.map(x=>x.textContent).join(' ').includes(shortfall));
  assert(!ui.dom.reportJar.children.map(x=>x.textContent).join(' ').includes('가격 변동'));
 }
});
test('긴축 시나리오 내년 항아리 사용액과 남은 잔액',()=>{
 const ui=form();ui.set({year:2026,initial:'505554.20',s0:'353887.94',q0:'151666.26',s:'318499.15',q:'136499.63',jar:'62291.34',jar0:'62328.60',jarReason:'SGOV',dividend:'2427.55',interest:'2277.47'});
 ui.click('inflate');const r=ui.submit();assert.equal(r.monthly,'$1,064.78');assert.equal(r.travelCap,'$0.00');
 const jar=ui.dom.reportJar.children.map(x=>x.textContent).join(' ');
 assert.match(jar,/\$8,072\.34/);assert.match(jar,/\$54,219\.00/);assert.match(jar,/추가 주식 매도를 하지 않습니다/);
 assert.match(ui.dom.reportIntro.children.map(x=>x.textContent).join(' '),/\$45,850\.40의 손실/);
});

test('잭팟 계기판은 여행 가능 상태에만 표시된다',()=>{
 assert.match(source,/class="jackpot-face" src="assets\/settlement-jackpot\.webp"/);
 assert.match(source,/\.jackpot-face\{display:none;/);
 assert.match(source,/\.settlement-gauge\[data-state="travel"\] \.jackpot-face\{display:block\}/);
 assert.match(source,/\.settlement-gauge\[data-state="travel"\] \.dial-hub\{display:none\}/);
 assert(fs.statSync(path.join(__dirname,'..','assets','settlement-jackpot.webp')).size>0);
});

test('네 가지 추가 결산 이미지는 해당 상태에서만 표시된다',()=>{
 for(const state of ['normal','lean','emergency','shortfall']){
  assert(source.includes('class="outcome-face '+state+'-face" src="assets/settlement-'+state+'.webp"'));
  assert(source.includes('.settlement-gauge[data-state="'+state+'"] .'+state+'-face{display:block}'));
  assert(fs.statSync(path.join(__dirname,'..','assets','settlement-'+state+'.webp')).size>0);
 }
 assert(source.includes('.outcome-face{display:none;'));
});
