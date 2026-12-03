// The legacy import URLs open the same calculator as the main page.
(function () {
 const mode = new URLSearchParams(window.location.search).get('import');
 if (mode !== 'v1' && mode !== 'v3') return;
 $('importpanel').hidden=false;
 $('importpanel').open=true;
 $('demobtn').hidden=mode!=='v3';
 for (const key of Object.keys(requiredBalances)) $(key).value='';
 hints();
function normalizeImport(d,fx){
 if(!d||d.schema!=='chilljoe-settlement-v1'||!['demo','actual'].includes(d.mode)||!['KRW','USD'].includes(d.currency)||!d.values||typeof d.values!=='object')throw Error('ChillJoe 결산자료 형식이 아닙니다.');
 const ids=['s0','q0','s','q','jar'],values={};
 for(const k of ids){const x=d.values[k];if(x==null){values[k]='';continue}if(typeof x!=='number'||!Number.isFinite(x)||x<0||x>Number.MAX_SAFE_INTEGER)throw Error('잘못된 금액: '+k);const rate=d.currency==='KRW'?1:fx;if(!Number.isFinite(rate)||rate<=0){values[k]='';continue}const n=Math.round(x*rate);if(!Number.isSafeInteger(n))throw Error('금액 범위 초과');values[k]=String(n);}
 if(d.currency==='USD'&&(d.values.s0!=null||d.values.q0!=null||d.values.jar!=null))throw Error('USD 자료는 현재 종목 평가액만 지원합니다. 연초 및 항아리는 해당 기준일의 원화로 별도 입력하세요.');
 return values;
}
let imported=null, importedFilename='';
function showImport(d,fx){
 const values=normalizeImport(d,fx);
 for(const k of Object.keys(values))$(k).value=values[k];
 if (!Number.isFinite(fx)) {
  for (const key of ['dividend','interest','cashSpent','extra','rollover']) $(key).value='0';
  $('flowrows').replaceChildren();
  $('initial').value='';
 }
 $('travel').value='';years=0;submitted=false;$('result').hidden=true;$('error').hidden=true;hints();
 const names={s0:'연초 SPY',q0:'연초 QQQ',s:'현재 SPY',q:'현재 QQQ',jar:'항아리'};
 const missing=Object.keys(values).filter(k=>values[k]==='').map(k=>names[k]);
 const count=5-missing.length;
 let msg=(d.mode==='demo'?'가상 시험자료':'실제 조회자료 · SPY/QQQ만 포함')+' / '+count+'개 항목 입력 완료';
 if(importedFilename)msg='파일 불러오기 완료: '+importedFilename+'\n'+msg;
 msg+='\n최초 은퇴 원금과 결산 연도, 별도 현금 및 연중 입출금을 확인해 주세요.';
 if(d.asOf)msg+='\n기준: '+String(d.asOf);
 if(d.currency==='USD')msg+='\n조회 원본: SPY USD '+String(d.values.s??'미확인')+' / QQQ USD '+String(d.values.q??'미확인')+(fx?'\n환율: 1 USD = '+fx+'원':'\n원화 환율을 입력하면 현재 평가액이 채워집니다.');
 if(missing.length)msg+='\n미입력: '+missing.join(', ');
 if(d.mode==='actual')msg+='\n다른 보유 종목은 포함되지 않았습니다. 실제 연말 결산이 아닌 자동 입력 시험입니다.';
 $('importstatus').textContent=msg;$('importstatus').hidden=false;$('fxbox').hidden=d.currency!=='USD';imported=d;
}
$('demobtn').onclick=()=>{importedFilename='';$('importfile').value='';$('selectedname').hidden=true;showImport({schema:'chilljoe-settlement-v1',mode:'demo',currency:'KRW',values:{s0:700000000,q0:300000000,s:763000000,q:345000000,jar:90000000}},NaN);$('initial').value='10억';hints();};
$('importfile').onchange=async()=>{const file=$('importfile').files[0];if(!file)return;const previousFilename=importedFilename;try{if(file.size>1000000)throw Error('파일이 너무 큽니다.');const d=JSON.parse(await file.text());normalizeImport(d,NaN);importedFilename=file.name;showImport(d,NaN);$('fx').value='';$('selectedname').textContent='선택한 파일: '+file.name;$('selectedname').hidden=false;}catch(e){importedFilename=previousFilename;$('importstatus').textContent='불러오기 실패: '+e.message+' (기존 입력값 유지)';$('importstatus').hidden=false;$('importfile').value='';$('selectedname').textContent=previousFilename?'이전에 불러온 파일: '+previousFilename:'';$('selectedname').hidden=!previousFilename;}};
$('applyfx').onclick=()=>{const fx=Number($('fx').value.replace(/[,\s]/g,''));if(!Number.isFinite(fx)||fx<=0){$('importstatus').textContent='유효한 원/달러 환율을 입력하세요.';return}if(imported){try{showImport(imported,fx)}catch(e){$('importstatus').textContent=e.message;}}};
})();
