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
  const result = calc(input,row.budget);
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

test('빈칸·명시한 0원·실제 항아리 잔액은 구분한다',()=>{
 const ui=form();
 ui.set({year:2026,s:'5억 6천만 원',q:'2억 4천만 원',jar:'9000만 원'});
 assert.equal(ui.submit().orders['항아리에 남겨 둔 연간 생활비'],'1,800만 원');
 for(const key of ['s0','q0','s','q','jar','initial']){
  const previous=ui.dom[key].value;
  ui.fill(key,'  ');const invalid=ui.submit();
  assert.equal(invalid.visible,false);assert.match(invalid.error,/입력/);ui.fill(key,previous);
 }
 ui.fill('jar','0원');const result=ui.submit();
 assert.match(result.orders['즉시 (순매매 포함)'],/450만 원/);
});
test('주식이 생긴 경우 연초 주식이나 연중 추가 투자가 있어야 한다',()=>{
 const ui=form();ui.set({year:2026,s0:'0',q0:'0',s:'7천만 원',q:'3천만 원',jar:'0'});
 assert.equal(ui.submit().visible,false);
 ui.click('addflow');const row=ui.dom.flowrows.children[0];
 row.children[0].value='2026-06-30';row.children[1].value='in';row.children[2].value='1억';
 const paid=ui.submit();assert.equal(paid.visible,true);assert.match(paid.gain,/총투자손익 0 원/);
});
test('새 결산 연도에는 실제 여행비를 새로 입력한다',()=>{
 const ui=form();ui.fill('year',2026);ui.submit();ui.fill('travel','600만 원');
 assert.equal(ui.snapshot().orders['실제 여행비'],'600만 원');
 ui.fill('year',2026);assert.equal(ui.submit().orders['실제 여행비'],'600만 원');
 ui.fill('year',2027);assert.equal(ui.submit().orders['실제 여행비'],'0 원');
});
test('월별 항아리 인출과 연말 배정은 별도로 표시한다',()=>{
 const ui=form();ui.set({year:2026,s:'7억',q:'3억',jar:'1800만'});
 let r=ui.submit();assert.equal(r.orders['결산 직후 항아리 (생활비 몫 포함)'],'1,800만 원');
 assert.equal(r.orders['첫 달 생활비 사용 후 예상 항아리'],'1,650만 원');
 assert.equal(r.orders['연간 생활비 몫을 모두 쓴 후 항아리 (이월 전)'],'0 원');
 assert.equal(r.orders['SPY (2026년 결산 순매매)'],'매매 없음');
 ui.set({s:'0',q:'0',jar:'300만'});r=ui.submit();
 assert.equal(r.orders['첫 달 생활비 사용 후 예상 항아리'],'150만 원');
 assert.equal(r.orders['예상 연간 미확보 생활비'],'1,500만 원');
 ui.set({s:'200만',q:'100만',jar:'0'});r=ui.submit();
 assert.match(r.advice.join(' '),/즉시 매도 후 생활비 확보액 300만 원/);
 assert.match(r.advice.join(' '),/연간 목표까지 남은 금액 1,500만 원/);
});
test('월별 항아리 인출은 먼저 확보한 생활비를 소진한 뒤 시작한다',()=>{
 const ui=form();ui.set({year:2026,s:'7억 1,190만',q:'3억 510만',jar:'5천만 원'});
 const r=ui.submit();assert.equal(r.orders['항아리에 남겨 둔 연간 생활비'],'100만 원');
 assert.equal(r.orders['첫 달 생활비 사용 후 예상 항아리'],'5,000만 원');
 assert.equal(r.orders['연간 생활비 몫을 모두 쓴 후 항아리 (이월 전)'],'4,900만 원');
});
for(const version of ['v1','v3']){
 test('자료 가져오기와 원금 보호 '+version,async()=>{
  const ui=form('?import='+version);assert.equal(ui.dom.importpanel.hidden,false);
  assert.equal(ui.submit().visible,false);
  const data={schema:'chilljoe-settlement-v1',mode:'actual',currency:'KRW',values:{s0:910000000,q0:390000000,s:1071000000,q:459000000,jar:90000000}};
  ui.dom.importfile.files=[{name:'fixture.json',size:200,text:async()=>JSON.stringify(data)}];
  await ui.dom.importfile.onchange();
  ui.set({year:2026,initial:'15억'});const r=ui.submit();
  assert.equal(r.visible,true);assert.equal(r.travelCap,'0 원');
  assert.equal(ui.dom.demobtn.hidden,version!=='v3');
  if(version==='v3'){ui.click('demobtn');assert.equal(ui.dom.initial.value,'10억');assert.equal(ui.submit().visible,true);}
 });
}

test('10,000개 조합의 배분 및 잔액 보존',()=>{
let state=571321;
function random(max){state=(Math.imul(state,1664525)+1013904223)>>>0;return Math.floor(state/4294967296*max);}
const NTRIALS=10000, errors=[],freq={normal:0,austere:0,emergency:0,travel:0};
for(let i=0;i<NTRIALS;i++){
 const start=random(500001),deposit=random(70001),withdraw=random(Math.min(start+deposit,90000)+1);
 const d=random(12001),intr=random(3501),en=random(500001);
 const f={start,end:en,jar:random(25001),initial:1+random(400000),years:random(8),dividend:d,interest:intr,cashSpent:random(d+intr+1),extra:random(9001),rollover:random(2501),travel:random(2401),
   flows:[['in','2026-01-15',deposit],['out','2026-09-20',withdraw]].filter(x=>x[2]>0)};
 const v=build(f),r=calc(v),e=invariants(v,r);
 if(r.normal)freq.normal++;else freq.austere++;
 if(r.emergency)freq.emergency++; if(r.cap>0)freq.travel++;
 if(e.length)errors.push({i,e});
}
assert.deepEqual(errors,[]);
});

test('결산 결과에 맞게 계기판 바늘·명판·예산이 함께 바뀐다',()=>{
 const ui=form();
 const scenarios=[
  [{s:'7억',q:'3억',jar:'9000만'},'lean','긴축 생활','150만 원'],
  [{s:'200만',q:'100만',jar:'0'},'shortfall','생활비 부족','150만 원'],
  [{s:'5억',q:'2억',jar:'150만'},'emergency','비상 생존','150만 원'],
  [{s:'7억 4,200만',q:'3억 1,800만',jar:'9000만'},'normal','정상 생활','250만 원'],
  [{s:'8억',q:'4억',jar:'9000만'},'travel','세계 여행 가능','250만 원']
 ];
 for(const [fields,state,label,monthly] of scenarios){
  ui.set({year:2030,...fields});
  const output=ui.submit();
  assert.equal(output.visible,true);
  assert.equal(ui.dom.settlementGauge.dataset.state,state);
  assert.equal(output.headline,'2031년 · '+label);
  assert.equal(ui.dom.dialBudget.textContent,'월 생활비 목표 '+monthly);
 }
 ui.fill('travel','600만');
 assert.equal(ui.snapshot().headline,'2031년 · 여행비 배정');
 assert.equal(ui.dom.settlementGauge.dataset.state,'travel');
 ui.fill('travel','');assert.equal(ui.snapshot().headline,'2031년 · 세계 여행 가능');
 ui.click('inflate');assert.equal(ui.dom.dialBudget.textContent,'월 생활비 목표 256만 2,500 원');
 ui.fill('year',2031);assert.equal(ui.submit().headline,'2032년 · 세계 여행 가능');
 ui.fill('jar','');assert.equal(ui.submit().visible,false);
});
test('모든 판정은 같은 계기판 위에서 다른 위치를 가리킨다',()=>{
 const angles=new Map([...source.matchAll(/data-state="(\w+)"\] \{--angle:(-?\d+)deg/g)].map(m=>[m[1],Number(m[2])]));
 assert.equal(angles.size,5);
 const positions=['shortfall','emergency','lean','normal','travel'].map(k=>angles.get(k));
 assert(positions.every((v,i)=>i===0||positions[i-1]<v));
 assert(positions[2]<0 && positions[3]===0 && positions[4]>0);
 assert(fs.existsSync(path.join(__dirname,'..','assets','settlement-dial.webp')));
});
