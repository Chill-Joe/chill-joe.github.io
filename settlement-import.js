// Legacy import URLs open the same USD calculator as the main page.
(function () {
 const mode=new URLSearchParams(window.location.search).get('import');
 if(mode!=='v1'&&mode!=='v3')return;
 $('importpanel').hidden=false;$('importpanel').open=true;$('demobtn').hidden=mode!=='v3';
 for(const key of Object.keys(requiredBalances))$(key).value='';
 hints();
 function normalizeImport(d){
  if(!d||d.schema!=='chilljoe-settlement-v1'||!['demo','actual'].includes(d.mode)||!d.values||typeof d.values!=='object')throw Error('ChillJoe 결산자료 형식이 아닙니다.');
  if(d.currency!=='USD')throw Error('달러(USD) 자료만 지원합니다. 원화 자료는 원본 달러 금액으로 다시 준비하세요.');
  const ids=['s0','q0','s','q','jar'],values={};
  for(const k of ids){const x=d.values[k];if(x==null){values[k]='';continue}if(typeof x!=='number'||!Number.isFinite(x)||x<0||!Number.isSafeInteger(Math.round(x*100)))throw Error('잘못된 금액: '+k);values[k]=(Math.round(x*100)/100).toFixed(2);}
  return values;
 }
 let importedFilename='';
 function showImport(d){
  const values=normalizeImport(d);
  for(const k of Object.keys(values))$(k).value=values[k];
  for(const key of ['dividend','interest','cashSpent','extra','rollover'])$(key).value='0';
  $('flowrows').replaceChildren();$('jar0').value='';$('jarReason').value='';$('initial').value='';$('travel').value='';years=0;submitted=false;$('result').hidden=true;$('error').hidden=true;hints();
  const names={s0:'연초 SPY',q0:'연초 QQQ',s:'현재 SPY',q:'현재 QQQ',jar:'항아리'};
  const missing=Object.keys(values).filter(k=>values[k]==='').map(k=>names[k]);
  let msg=(importedFilename?'파일 불러오기 완료: '+importedFilename+'\n':'')+(d.mode==='demo'?'가상 시험자료':'실제 조회자료 · SPY/QQQ만 포함')+' / USD / '+(5-missing.length)+'개 항목 입력 완료';
  msg+='\n최초 은퇴 원금과 결산 연도, 별도 현금 및 연중 입출금을 확인해 주세요.';
  if(d.asOf)msg+='\n기준: '+String(d.asOf);
  if(missing.length)msg+='\n미입력: '+missing.join(', ');
  if(d.mode==='actual')msg+='\n다른 보유 종목은 포함되지 않았습니다. 실제 연말 결산이 아닌 자동 입력 시험입니다.';
  $('importstatus').textContent=msg;$('importstatus').hidden=false;
 }
 $('demobtn').onclick=()=>{importedFilename='';$('importfile').value='';$('selectedname').hidden=true;showImport({schema:'chilljoe-settlement-v1',mode:'demo',currency:'USD',values:{s0:490000,q0:210000,s:534100,q:241500,jar:62328.60}});$('initial').value='700000';hints();};
 $('importfile').onchange=async()=>{const file=$('importfile').files[0];if(!file)return;const previousFilename=importedFilename;try{if(file.size>1000000)throw Error('파일이 너무 큽니다.');const d=JSON.parse(await file.text());normalizeImport(d);importedFilename=file.name;showImport(d);$('selectedname').textContent='선택한 파일: '+file.name;$('selectedname').hidden=false;}catch(e){importedFilename=previousFilename;$('importstatus').textContent='불러오기 실패: '+e.message+' (기존 입력값 유지)';$('importstatus').hidden=false;$('importfile').value='';$('selectedname').textContent=previousFilename?'이전에 불러온 파일: '+previousFilename:'';$('selectedname').hidden=!previousFilename;}};
})();
