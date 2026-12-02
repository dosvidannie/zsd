/* Browser-only UI. No network requests, tracking, credentials, or remote storage. */
(() => {
  'use strict';
  const E = window.ZSD, data = window.ZSD_DATA, $ = id => document.getElementById(id);
  const STORE = 'zsd-winter-calculator-1';
  const fmt = new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
  const rub = cents => fmt.format(cents/100)+' ₽';
  const shortDate = date => new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short',timeZone:'Europe/Moscow'}).format(E.dateMs(date));
  const fullDate = date => new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Moscow'}).format(E.dateMs(date));
  const monthName = date => new Intl.DateTimeFormat('ru-RU',{month:'long',timeZone:'Europe/Moscow'}).format(E.dateMs(date));
  const datetime = ms => shortDate(E.dateKey(ms))+' '+new Date(ms+3*3600000).getUTCFullYear()+', '+E.timeKey(ms);
  const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const point = id => data.points.find(p=>p.id===id)?.label || 'неизвестная точка';
  const optLabel = id => id==='none' ? 'оплата проездов' : data.options.find(o=>o.id===id)?.label || '';
  const optionLabel = result => {
    const ids=[...new Set(result.purchases.map(p=>p.option))];
    if(!ids.length)return result.futurePassages ? 'без новых опций' : 'новая опция не нужна';
    return ids.length===1 ? optLabel(ids[0])+(ids[0]==='100'?' · безлимит':'') : 'сочетание опций';
  };
  let storageOK=true;
  let state=load(), latest=null, selectedDay=state.start, detailsSelection='best', lastFocus=null, dayDraft=[], browseVisible=false, sharedUpdatePending=false;
  function load() {
    try {return normalise(JSON.parse(localStorage.getItem(STORE)));}
    catch {storageOK=false;return E.defaultState();}
  }
  function normalise(saved) {
    const defaults=E.defaultState();
      if(!saved || saved.version!==1)return defaults;
      const safe={...defaults};
      for(const k of Object.keys(defaults))if(typeof saved[k]===typeof defaults[k] && !['overrides','customRates','weekdays','compareRoutes'].includes(k))safe[k]=saved[k];
      // Apply the newly agreed dates once to the old starting values. Later edits persist.
      if(typeof saved.defaultsRevision!=='number' || saved.defaultsRevision<2){
        if(!safe.currentEnd || safe.currentEnd==='2026-12-17')safe.currentEnd=defaults.currentEnd;
        if(safe.start==='2026-12-05' && safe.end==='2027-02-28')safe.end=defaults.end;
      }
      if(saved.defaultsRevision!==defaults.defaultsRevision && safe.start==='2026-12-05' && safe.end===defaults.end)safe.start=defaults.start;
      safe.defaultsRevision=defaults.defaultsRevision;
      if(Array.isArray(saved.compareRoutes))safe.compareRoutes=saved.compareRoutes.slice(0,32).map(t=>{
        const from=typeof t?.from==='string'&&Object.keys(data.matrix).some(k=>k.startsWith(t.from+'>'))?t.from:'';
        return {from,to:typeof t?.to==='string'&&data.matrix[from+'>'+t.to]?t.to:''};
      });
      safe.weekdays=Array.isArray(saved.weekdays)?[...new Set(saved.weekdays.filter(x=>Number.isInteger(x)&&x>=0&&x<=6))]:defaults.weekdays;
      if(saved.defaultsRevision!==defaults.defaultsRevision){
        if(safe.outboundTime==='08:00')safe.outboundTime=defaults.outboundTime;
        if(safe.inboundTime==='19:00')safe.inboundTime=defaults.inboundTime;
        if(safe.weekdays.length===6 && [1,2,3,4,5,6].every(d=>safe.weekdays.includes(d)))safe.weekdays=[...defaults.weekdays];
      }
      if(!data.points.some(p=>p.id===safe.from))safe.from=defaults.from;
      if(!data.points.some(p=>p.id===safe.to))safe.to=defaults.to;
      if(!['none',...data.options.map(o=>o.id)].includes(safe.current))safe.current=defaults.current;
      for(const date of Object.keys(saved.overrides || {}).slice(0,500)) {
        if(!Number.isFinite(E.dateMs(date)))continue;
        const v=saved.overrides[date];
        if(!v || typeof v!=='object')continue;
        const o={};
        for(const k of ['outboundCount','inboundCount'])if(Number.isInteger(v[k])&&v[k]>=0&&v[k]<=8)o[k]=v[k];
        for(const k of ['outboundTime','inboundTime'])if(typeof v[k]==='string'&&Number.isFinite(E.dateMs(date,v[k])))o[k]=v[k];
        if(Array.isArray(v.trips))o.trips=v.trips.slice(0,32).map(t=>({
          from:typeof t?.from==='string'?t.from.slice(0,60):'',to:typeof t?.to==='string'?t.to.slice(0,60):'',
          time:typeof t?.time==='string'?t.time.slice(0,5):'',count:typeof t?.count==='number'?t.count:-1,turnaround:t?.turnaround===true
        }));
        safe.overrides[date]=o;
      }
      for(const [key,values] of Object.entries(saved.customRates || {}).slice(0,250)) {
        const pair=key.split('>');
        if(pair.length!==2 || pair.some(x=>!data.points.some(p=>p.id===x)) || !values || typeof values!=='object')continue;
        const record={};
        for(const k of ['oldDay','oldNight','newDay','newNight'])if(typeof values[k]==='number'&&Number.isFinite(values[k])&&values[k]>=0&&values[k]<=100000)record[k]=values[k];
        safe.customRates[key]=record;
      }
      return safe;
  }
  function save() {
    try {localStorage.setItem(STORE,JSON.stringify(state));storageOK=true;}catch{storageOK=false;}
    $('saveStatus').textContent=storageOK?'настройки сохраняются только в этом браузере':'браузер не разрешил сохранение. расчёт работает до закрытия страницы.';
  }
  const countOptions=Array.from({length:9},(_,i)=>`<option value="${i}">${i} ${i===1?'проезд':i>=2&&i<=4?'проезда':'проездов'}</option>`).join('');
  function routeOptions(value,from=null){
    const points=data.points.filter(p=>from!==null?!!data.matrix[from+'>'+p.id]:Object.keys(data.matrix).some(k=>k.startsWith(p.id+'>')));
    return '<option value="" disabled'+(!value?' selected':'')+'>выбери точку</option>'+(!points.some(p=>p.id===value)&&value?`<option selected disabled value="${esc(value)}">${esc(point(value))} · выбери направление</option>`:'')+points.map(p=>`<option value="${p.id}"${p.id===value?' selected':''}>${esc(p.label)}</option>`).join('');
  }
  function syncRoutes(){
    $('from').innerHTML=routeOptions(state.from);$('to').innerHTML=routeOptions(state.to,state.from);
    $('returnSame').checked=state.returnSame!==false;
    $('returnRouteFields').hidden=state.returnSame!==false;
    $('returnFrom').innerHTML=routeOptions(state.returnFrom);$('returnTo').innerHTML=routeOptions(state.returnTo,state.returnFrom);
  }
  for(const id of ['outboundCount','inboundCount'])$(id).innerHTML=countOptions;
  for(const id of ['from','to'])$(id).innerHTML=data.points.map(p=>`<option value="${p.id}">${esc(p.label)}</option>`).join('');
  $('sourcesList').innerHTML=data.sources.map(s=>`<div class="source-item"><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.label)}</a><p>${esc(s.status)}</p></div>`).join('');
  function syncForm() {
    syncRoutes();
    for(const key of ['from','to','start','end','current','currentEnd','currentTime','outboundCount','inboundCount','outboundTime','inboundTime'])$(key).value=state[key];
    $('excludeHolidays').checked=state.excludeHolidays;
    $('expiryFields').hidden=state.current==='none';
    renderWeekdays();
  }
  function renderWeekdays() {
    $('weekdays').innerHTML=['пн','вт','ср','чт','пт','сб','вс'].map((label,i)=>{
      const n=(i+1)%7;
      return `<button type="button" class="weekday-button" data-weekday="${n}" aria-pressed="${state.weekdays.includes(n)}" aria-label="${['понедельник','вторник','среда','четверг','пятница','суббота','воскресенье'][i]}">${label}</button>`;
    }).join('');
  }
  function updateSettingsNotes() {
    $('periodLabel').textContent=E.dateRange(state.start,state.end).length?shortDate(state.start)+' — '+shortDate(state.end):'проверь даты';
    $('expiryFields').hidden=state.current==='none';
    const end=E.periodEnd(state.start),available=!!end && state.start>=$('start').min && end<=data.verifiedThrough;
    $('thirtyDayHint').textContent=end?`30 дней с выбранной даты — по ${fullDate(end)} включительно, считая день начала.${available?'':' этот период выходит за доступные даты калькулятора.'}`:'выбери дату начала — предложим период на 30 дней.';
    $('chooseThirtyDays').disabled=!available;
    const days=E.dateRange(state.start,state.end).length;
    $('calendarPeriodSummary').textContent=days?`${fullDate(state.start)} — ${fullDate(state.end)} включительно · ${days} ${days%10===1&&days%100!==11?'день':days%10>=2&&days%10<=4&&(days%100<12||days%100>14)?'дня':'дней'}`:'укажи корректные даты периода выше.';
  }
  function renderPrices() {
    const out=E.rateRecord(data,state,state.from,state.to), back=E.rateRecord(data,state,state.returnSame===false?state.returnFrom:state.to,state.returnSame===false?state.returnTo:state.from);
    const price=(r,key)=>typeof r[key]==='number'?rub(r[key]*100):'выбери маршрут';
    $('routePrices').innerHTML=[['туда · день',out,'newDay'],['туда · ночь',out,'newNight'],['обратно · день',back,'newDay'],['обратно · ночь',back,'newNight']].map(([label,r,key])=>`<div class="rate-preview"><span>${label}</span><strong>${price(r,key)}</strong></div>`).join('')+'<p class="price-caption">за один проезд · с транспондером<br>5 декабря — 5 марта · до скидки опции · развязки включены</p>';
    $('swap').disabled=!data.matrix[state.to+'>'+state.from];
  }
  function ratePairs() {
    const pairs=new Map();
    function add(label,from,to){if(data.points.some(p=>p.id===from)&&data.points.some(p=>p.id===to))pairs.set(from+'>'+to,[label,from,to]);}
    add('обычный маршрут · туда',state.from,state.to);add('обычный маршрут · обратно',state.returnSame===false?state.returnFrom:state.to,state.returnSame===false?state.returnTo:state.from);
    for(const date of E.dateRange(state.start,state.end))for(const t of E.dayTrips(state,date))if(!pairs.has(t.from+'>'+t.to))add('отдельные поездки',t.from,t.to);
    return [...pairs.values()];
  }
  function renderRates() {
    $('ratesEditor').innerHTML=ratePairs().map(([direction,from,to])=>{
      const r=E.rateRecord(data,state,from,to);
      if(typeof r.oldDay!=='number')return `<div class="rate-direction"><h3>${esc(point(from))} — ${esc(point(to))}</h3><p class="field-help">этой пары нет в официальной таблице прямых проездов. выбери другое направление.</p></div>`;
      return `<div class="rate-direction" data-price-route="${from}>${to}"><h3>${esc(direction)}: ${esc(point(from))} — ${esc(point(to))}</h3>${tariffHTML(r)}</div>`;
    }).join('');
  }
  function tariffHTML(r){
    const row=(title,oldValue,newValue)=>`<tr><th scope="row">${title}</th><td>${rub(oldValue*100)}</td><td><strong>${rub(newValue*100)}</strong></td></tr>`;
    const parts=(base,band)=>[rub(base*100),...r.fees.map(f=>`${rub(f[band]*100)} (${esc(f.label)})`)].join(' + ');
    const formula=(label,day,night,totalDay,totalNight)=>`<p><strong>${label}</strong><br>день: ${parts(day,'day')} = ${rub(totalDay*100)}<br>ночь: ${parts(night,'night')} = ${rub(totalNight*100)}</p>`;
    return `<div class="table-wrap"><table class="detail-table tariff-table"><thead><tr><th scope="col">время въезда</th><th scope="col">до 5 декабря</th><th scope="col">5 декабря — 5 марта</th></tr></thead><tbody>${row('день · 06:00–23:59',r.oldDay,r.newDay)}${row('ночь · 00:00–05:59',r.oldNight,r.newNight)}</tbody></table></div><p class="rate-status">${r.changed?'направление включено в сезонную программу.':'сезонного изменения нет: прежняя цена сохраняется.'} ${r.fees.length?'платежи за развязки уже включены.':'дополнительных платежей за развязки нет.'}</p><details class="tariff-breakdown"><summary>из чего складывается цена</summary><p>первое слагаемое — основной участок, затем платежи за развязки.</p>${formula('до 5 декабря',r.baseDay,r.baseNight,r.oldDay,r.oldNight)}${formula('5 декабря — 5 марта',r.promoDay,r.promoNight,r.newDay,r.newNight)}</details>${r.turnaroundCondition?`<p class="field-help">льгота для разворота: ${esc(r.turnaroundCondition)} цены выше — без этой условной льготы.</p>`:''}`;
  }
  function renderBrowse(){
    $('browseRoutes').innerHTML=state.compareRoutes.map((t,i)=>{
      const r=data.matrix[t.from+'>'+t.to];
      return `<article class="browse-card" data-browse-card="${i}" aria-labelledby="browse-title-${i}"><div class="browse-card-heading"><h3 id="browse-title-${i}">маршрут ${i+1}</h3><button type="button" class="text-button" data-remove-comparison="${i}" aria-label="удалить маршрут ${i+1} из сравнения">удалить</button></div><div class="browse-fields"><div><label for="browse-${i}-from">откуда · въезд</label><select id="browse-${i}-from" data-compare-index="${i}" data-compare-field="from">${routeOptions(t.from)}</select></div><div><label for="browse-${i}-to">куда · выезд</label><select id="browse-${i}-to" data-compare-index="${i}" data-compare-field="to"${t.from?'':' disabled'}>${routeOptions(t.to,t.from)}</select></div></div><div class="browse-price" aria-live="polite">${r?tariffHTML(r):'<p class="field-help">выбери въезд и выезд — здесь появятся дневные и ночные цены для обоих периодов.</p>'}</div></article>`;
    }).join('') || '<p class="browse-empty">маршрутов для сравнения пока нет. добавь первый.</p>';
    $('addCompareRoute').disabled=state.compareRoutes.length>=32;
    $('browseStatus').textContent=state.compareRoutes.length>=32?'можно сравнивать до 32 маршрутов одновременно.':'';
  }
  function statsHTML() {
    if(!latest?.comparison)return '';
    const best=latest.comparison.best;
    return `<div class="summary-stats"><div class="stat"><strong>${latest.tripDays}</strong><span>дней с поездками</span></div><div class="stat"><strong>${latest.totalPassages}</strong><span>проездов по ЗСД</span></div><div class="stat"><strong>${best.coveredPassages}</strong><span>с текущей опцией</span></div></div>`;
  }
  function renderResult() {
    if(latest.errors.length) {
      const expiry=state.current!=='none'&&!Number.isFinite(E.dateMs(state.currentEnd,state.currentTime||'00:00'));
      $('result').innerHTML=`<div class="result-card result-empty"><div class="result-eyebrow">персональный расчёт</div><h3>${expiry?'начнём с даты<br>окончания абонемента':'проверь настройки расчёта'}</h3><p>${latest.errors.map(esc).join('<br>')}</p><div class="empty-controls">${expiry?'<button type="button" class="empty-button" data-action="expiry">указать дату</button><button type="button" class="light-button" data-action="none">посмотреть без абонемента</button>':''}</div></div>`;
      return;
    }
    if(latest.missing.length) {
      $('result').innerHTML='<div class="result-card result-empty"><h3>проверь направление поездки</h3><p>все опубликованные прямые направления загружены. выбери доступные въезд и выезд в настройках или в календаре.</p></div>';
      return;
    }
    const model=latest.comparison;
    const result=model.best, baseline=model.rows[0].result, saving=baseline.total-result.total;
    const unlimited=model.rows.find(r=>r.id==='100').result;
    const noTrips=latest.totalPassages===0, allCovered=latest.totalPassages>0&&!result.futurePassages;
    const savingText=noTrips?'нет поездок — нет новых расходов':allCovered?'весь период в сроке текущей опции':saving>0?`на ${rub(saving)} дешевле оплаты без новых опций`:'покупка новой опции не уменьшает расходы';
    const first=result.purchases[0];
    const plan=first?`первое подключение — ${shortDate(E.dateKey(first.stamp))}, ${E.timeKey(first.stamp)}. ${result.purchases.length>1?`всего подключений: ${result.purchases.length}.`:'срок — 30 суток.'}`:'плати за отдельные проезды после окончания текущей опции.';
    $('result').innerHTML=`<div class="result-card"><div class="result-eyebrow"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m4 10 4 4 8-8" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>лучший вариант · по твоему календарю</div><h3>${noTrips?'новые расходы не нужны':optionLabel(result)}</h3><div class="result-amount">${rub(result.total)}<small>за весь период</small></div><div class="saving-pill">${savingText}</div><div class="result-bottom"><p>${noTrips?'добавь дни поездок в календаре, чтобы сравнить варианты.':allCovered?'цена уже купленного абонемента не включена повторно.':plan}</p><button type="button" class="light-button" data-action="bestDetails">как получилась сумма</button></div></div><p class="projection-note">сезонная программа: 5 декабря 2026 — 5 марта 2027 включительно. скидки опций применяются вместе с ней. ${unlimited.total>result.total?`экономия относительно варианта с безлимитом — ${rub(unlimited.total-result.total)}.`:''}</p>${statsHTML()}`;
  }
  function renderComparison() {
    if(!latest.comparison) {
      $('comparison').innerHTML=`<div class="table-empty">${latest.errors.length?'заполни настройки — здесь появятся суммы<br>для оплаты проездов и четырёх опций.':'выбери доступное направление поездки,<br>чтобы сравнить варианты.'}</div>`;
      $('detailsPanel').hidden=true;return;
    }
    const model=latest.comparison, rows=model.rows;
    const min=Math.min(...rows.filter(r=>!r.result.unavailable).map(r=>r.result.total)), max=Math.max(...rows.map(r=>r.result.total),1), baseline=rows[0].result.total;
    $('comparison').innerHTML=`<div class="table-wrap"><table class="comparison-table"><thead><tr><th scope="col">вариант</th><th scope="col" class="old-column">старые тарифы</th><th scope="col">сезонные тарифы</th><th scope="col">разница с оплатой<br>без новых опций</th></tr></thead><tbody>${rows.map(r=>{
      const isBest=!r.result.unavailable&&r.result.total===min, saving=baseline-r.result.total;
      const feeText=r.id==='none'?'только проезды':`${rub(Math.round(r.fee*100))} за подключение · −${r.discount}%`;
      return `<tr class="${isBest?'best-row':''}" data-option="${r.id}"><td><button class="option-title" type="button" data-detail="${r.id}">${r.label}</button>${isBest?'<span class="best-tag">минимум</span>':''}<small>${feeText}</small><span class="cost-bar"><i style="width:${Math.max(1,100*r.result.total/max)}%"></i></span></td><td class="old-column">${r.old.unavailable?'—':rub(r.old.total)}</td><td><strong>${r.result.unavailable?'недоступно':rub(r.result.total)}</strong><small>${r.result.unavailable?'нет свободных 30 суток':r.result.purchases.length?`подключений: ${r.result.purchases.length}`:'без покупок'}</small></td><td>${r.result.unavailable?'—':saving>0?'−'+rub(saving):saving<0?'+'+rub(-saving):'одинаково'}</td></tr>`;
    }).join('')}</tbody></table></div><p class="table-note">нажми на вариант, чтобы посмотреть даты покупок и проезды. для каждой опции подобраны даты хотя бы одного подключения, если есть непокрытые поездки. вне срока её действия — оплата проездов. лучший общий план также может сочетать разные опции. «без новых опций» сохраняет уже действующий абонемент до его окончания.</p>`;
  }
  function renderCalendar() {
    const dates=E.dateRange(state.start,state.end);
    if(!dates.length){$('calendar').innerHTML='<p class="field-help">календарь появится после выбора корректного периода.</p>';$('calendarStats').innerHTML='';return;}
    if(selectedDay<state.start||selectedDay>state.end)selectedDay=state.start;
    const months=[...new Set(dates.map(d=>d.slice(0,7)))];
    const expiry=state.current==='none'?-Infinity:state.currentTime?E.dateMs(state.currentEnd,state.currentTime):E.dateMs(state.currentEnd)+E.DAY;
    $('calendar').innerHTML=`<div class="months">${months.map(month=>{
      const first=month+'-01', d=new Date(E.dateMs(first)+3*3600000), offset=(d.getUTCDay()+6)%7;
      const count=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
      return `<div class="month"><h3 class="month-title">${monthName(first)} <span>${month.slice(0,4)}</span></h3><div class="month-weekdays" aria-hidden="true">${['пн','вт','ср','чт','пт','сб','вс'].map(w=>`<span>${w}</span>`).join('')}</div><div class="month-grid">${'<span></span>'.repeat(offset)}${Array.from({length:count},(_,i)=>{
        const date=month+'-'+String(i+1).padStart(2,'0');
        if(date<state.start||date>state.end)return '<span></span>';
        const ds=E.dayTrips(state,date), n=ds.reduce((sum,t)=>sum+t.count,0), custom=!!state.overrides[date], night=ds.some(t=>t.time<'06:00');
        const covers=time=>E.dateMs(date,time)>=expiry-E.DURATION && E.dateMs(date,time)<expiry;
        const covered=ds.some(t=>covers(t.time));
        const label=`${shortDate(date)}: ${n} проездов${covered?', действует текущая опция':''}${custom?', изменено вручную':''}. нажать, чтобы изменить маршруты и время`;
        return `<button type="button" class="calendar-day${n?' has-trips':''}${covered?' covered':''}${custom?' is-custom':''}${E.holiday(date)?' is-holiday':''}${night?' has-night':''}" data-day="${date}" aria-pressed="${!!n}" aria-label="${esc(label)}" title="${esc(label)}">${i+1}</button>`;
      }).join('')}</div></div>`;
    }).join('')}</div><div class="day-picker"><span>изменить день</span><label class="sr-only" for="editDate">дата для подробных настроек</label><input id="editDate" type="date" min="${state.start}" max="${state.end}" value="${selectedDay}"><button type="button" class="edit-day-link" data-action="editDay">маршруты и время</button></div><div id="dayPreview" class="day-preview"></div>`;
    const all=dates.map(date=>E.dayTrips(state,date));
    const trips=all.flat().reduce((sum,t)=>sum+t.count,0), days=all.filter(d=>d.length).length;
    const nights=all.flat().reduce((sum,t)=>sum+(t.time<'06:00'?t.count:0),0);
    $('calendarStats').innerHTML=`<span><strong>${days}</strong> дней с поездками</span><span><strong>${trips}</strong> проездов</span><span><strong>${nights}</strong> ночью</span>`;
    renderDayPreview();
  }
  function renderDayPreview(){
    if(!$('dayPreview'))return;
    if(!E.dateRange(state.start,state.end).includes(selectedDay)){$('dayPreview').textContent='выбери дату в пределах расчёта.';return;}
    const trips=E.dayTrips(state,selectedDay);
    $('dayPreview').innerHTML=`<h3>${shortDate(selectedDay)} · ${Array.isArray(state.overrides[selectedDay]?.trips)?'свой план':'обычный график'}</h3>${trips.length?trips.map(t=>`<div class="day-preview-trip"><strong>${esc(t.time)}</strong><span>${esc(point(t.from))} — ${esc(point(t.to))}${t.count>1?' · × '+t.count:''}</span></div>`).join(''):'<p class="field-help">поездок нет. нажми на дату, чтобы добавить маршрут.</p>'}`;
  }
  function renderDetails() {
    if(!latest.comparison){$('detailsPanel').hidden=true;return;}
    const model=latest.comparison;
    const r=detailsSelection==='best'?model.best:model.rows.find(r=>r.id===detailsSelection)?.result;
    if(!r)return;
    if(r.unavailable){$('detailsLabel').textContent=optLabel(detailsSelection);$('detailsDescription').textContent='в выбранном периоде не осталось свободного интервала для новой опции без пересечения с уже оплаченной.';$('detailsContent').innerHTML='<p class="field-help">досрочная замена текущей опции не моделируется. расширь период расчёта за дату её окончания.</p>';return;}
    $('detailsLabel').textContent=detailsSelection==='best'?'как получился лучший план':detailsSelection==='none'?'оплата без новых опций':optLabel(detailsSelection);
    $('detailsDescription').textContent='официальные тарифы · сезонная скидка и действующая опция';
    const purchases=r.purchases.map(p=>`<div class="purchase"><strong>${optLabel(p.option)} · ${rub(p.fee)}</strong><p>подключить ${datetime(p.stamp)}<br>действует до ${datetime(p.expiry)}, не включая этот момент</p></div>`).join('');
    $('detailsContent').innerHTML=`<div class="detail-summary"><div><small>новые опции</small><strong>${rub(r.fees)}</strong></div><div><small>проезды</small><strong>${rub(r.tolls)}</strong></div><div><small>итого</small><strong>${rub(r.total)}</strong></div></div>${r.coveredPassages?`<p class="field-help">${r.coveredPassages} проездов в срок текущей опции. её стоимость уже оплачена и повторно не включена. скидка на сами проезды учтена.</p>`:''}<div class="purchase-list">${purchases||'<p class="field-help">новые опции не подключаются.</p>'}</div><h3>по месяцам</h3><div class="table-wrap"><table class="detail-table"><thead><tr><th>месяц</th><th>новые опции</th><th>проезды</th><th>всего</th></tr></thead><tbody>${Object.entries(r.months).sort(([a],[b])=>a.localeCompare(b)).map(([m,v])=>`<tr><td>${monthName(m+'-01')}</td><td>${rub(v.fees)}</td><td>${rub(v.trips)}</td><td>${rub(v.fees+v.trips)}</td></tr>`).join('')||'<tr><td colspan="4">нет расходов</td></tr>'}</tbody></table></div><p class="field-help">стоимость опции относится к месяцу покупки целиком. остаток её действия после конца расчёта не вычитается.</p><details class="ledger-details"><summary>каждый проезд и списание</summary><div class="table-wrap"><table class="detail-table"><thead><tr><th>дата и время</th><th>событие</th><th>опция</th><th>сумма</th></tr></thead><tbody>${[...r.ledger].sort((a,b)=>a.stamp-b.stamp||(a.type==='purchase'?-1:1)).map(item=>`<tr><td>${shortDate(item.date)} ${item.type==='trip'?item.time:E.timeKey(item.stamp)}</td><td>${item.type==='purchase'?'подключение':`${esc(point(item.from))} — ${esc(point(item.to))}<small class="ledger-route-meta">× ${item.count}${item.night?' · ночь':''}${item.exemption?' · '+esc(item.exemption):''}</small>`}</td><td>${item.option==='none'?'—':optLabel(item.option)}${item.current?' · текущая':''}</td><td>${rub(item.cost)}</td></tr>`).join('')}</tbody></table></div></details>`;
    document.querySelectorAll('[data-option]').forEach(row=>row.classList.toggle('selected-row',row.dataset.option===detailsSelection));
  }
  function renderAll({rates=true,calendar=true}={}) {
    updateSettingsNotes();renderPrices();
    latest=E.calculate(data,state);
    renderResult();renderComparison();
    $('mobileResultLink').hidden=!latest.comparison||browseVisible;
    if(latest.comparison)$('mobileResultLink').textContent='твой результат · '+rub(latest.comparison.best.total);
    if(calendar)renderCalendar();
    if(rates)renderRates();
    if(!$('detailsPanel').hidden)renderDetails();
    save();
  }
  function showDetails(id) {
    detailsSelection=id;$('detailsPanel').hidden=false;renderDetails();
    $('detailsPanel').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});
  }
  function showDay(date) {
    if(!E.dateRange(state.start,state.end).includes(date))return;
    selectedDay=date;dayDraft=E.dayTrips(state,date).map(({from,to,time,count,turnaround})=>({from,to,time,count,turnaround:!!turnaround}));
    $('dayTitle').textContent=shortDate(date)+' '+date.slice(0,4);
    $('dayError').textContent='';renderDayDraft();
    if($('editDate'))$('editDate').value=date;renderDayPreview();
    lastFocus=document.activeElement;$('dayDialog').showModal();
  }
  function renderDayDraft(){
    const pointOptions=routeOptions;
    $('dayTrips').innerHTML=dayDraft.length?dayDraft.map((t,i)=>`<fieldset class="trip-card" data-trip-row="${i}"><legend>маршрут ${i+1}</legend><div class="trip-route-fields"><div><label for="trip-${i}-from">въезд</label><select required id="trip-${i}-from" data-trip-index="${i}" data-trip-field="from">${pointOptions(t.from)}</select></div><div><label for="trip-${i}-to">выезд</label><select required id="trip-${i}-to" data-trip-index="${i}" data-trip-field="to">${pointOptions(t.to,t.from)}</select></div></div><div class="trip-time-fields"><div><label for="trip-${i}-time">время въезда</label><input type="time" required id="trip-${i}-time" value="${esc(t.time)}" data-trip-index="${i}" data-trip-field="time"></div><div><label for="trip-${i}-count">проездов</label><select id="trip-${i}-count" data-trip-index="${i}" data-trip-field="count">${countOptions.replace(`value="${t.count}"`,`value="${t.count}" selected`)}</select></div></div>${data.matrix[t.from+'>'+t.to]?.turnaroundCondition?`<label class="check-label turnaround-check"><input type="checkbox" data-trip-index="${i}" data-trip-field="turnaround"${t.turnaround?' checked':''}>льгота разворота: условия 15 минут соблюдены</label><p class="field-help">${esc(data.matrix[t.from+'>'+t.to].turnaroundCondition)}</p>`:''}<div class="trip-card-actions"><button type="button" class="text-button" data-reverse-trip="${i}">добавить обратный маршрут</button><button type="button" class="text-button" data-remove-trip="${i}" aria-label="удалить маршрут ${i+1}">удалить</button></div></fieldset>`).join(''):'<div class="empty-day"><strong>в этот день поездок нет</strong><p>можно добавить любой маршрут — в том числе в выходной.</p></div>';
    $('addDayTrip').disabled=dayDraft.length>=32;
    $('emptyDay').disabled=!dayDraft.length;
  }
  function readDayDraft(){
    for(const el of $('dayTrips').querySelectorAll('[data-trip-field]')){
      const row=dayDraft[Number(el.dataset.tripIndex)];
      if(row)row[el.dataset.tripField]=el.type==='checkbox'?el.checked:el.dataset.tripField==='count'?Number(el.value):el.value;
    }
  }
  function syncSharedState(){state=load();syncForm();renderBrowse();renderAll();}
  function closeDay(){
    $('dayDialog').close();
    if(sharedUpdatePending){sharedUpdatePending=false;syncSharedState();}
    if(lastFocus?.isConnected)lastFocus.focus();
  }
  $('chooseThirtyDays').addEventListener('click',()=>{
    const end=E.periodEnd(state.start);
    if(!end || state.start<$('start').min || end>data.verifiedThrough)return;
    state.end=end;$('end').value=end;renderAll();
  });
  $('addCompareRoute').addEventListener('click',()=>{
    if(state.compareRoutes.length>=32)return;
    state.compareRoutes.push({from:'',to:''});renderBrowse();save();
    $('browse-'+(state.compareRoutes.length-1)+'-from').focus();
  });
  $('browseRoutes').addEventListener('change',event=>{
    const el=event.target,i=Number(el.dataset.compareIndex),key=el.dataset.compareField;
    if(!['from','to'].includes(key)||!state.compareRoutes[i])return;
    const t=state.compareRoutes[i];t[key]=el.value;
    if(!data.matrix[t.from+'>'+t.to])t.to='';
    renderBrowse();save();$('browse-'+i+'-to').focus();
  });
  $('browseRoutes').addEventListener('click',event=>{
    const button=event.target.closest('[data-remove-comparison]');if(!button)return;
    const i=Number(button.dataset.removeComparison);state.compareRoutes.splice(i,1);renderBrowse();save();
    const next=document.querySelector(`[data-remove-comparison="${Math.min(i,state.compareRoutes.length-1)}"]`);
    (next||$('addCompareRoute')).focus();
    $('browseStatus').textContent='маршрут удалён из сравнения.';
  });
  function changeSetting(event){
    const el=event.target,key=el.name;if(!key)return;
    state[key]=el.type==='checkbox'?el.checked:['outboundCount','inboundCount'].includes(key)?Number(el.value):el.value;
    if(key==='from'&&!data.matrix[state.from+'>'+state.to])state.to='';
    if(key==='returnSame'&&!state.returnSame){state.returnFrom=state.to;state.returnTo=data.matrix[state.to+'>'+state.from]?state.from:'';}
    if(key==='returnFrom'&&!data.matrix[state.returnFrom+'>'+state.returnTo])state.returnTo='';
    if(['from','to'].includes(key)&&state.returnSame&&state.to&&!data.matrix[state.to+'>'+state.from]){state.returnSame=false;state.returnFrom=state.to;state.returnTo='';}
    if(['from','to','returnSame','returnFrom','returnTo'].includes(key))syncRoutes();
    renderAll();
  }
  $('settingsForm').addEventListener('change',changeSetting);
  $('tripSettingsForm').addEventListener('change',changeSetting);
  $('weekdays').addEventListener('click',event=>{
    const button=event.target.closest('[data-weekday]');if(!button)return;
    const n=Number(button.dataset.weekday);state.weekdays=state.weekdays.includes(n)?state.weekdays.filter(x=>x!==n):[...state.weekdays,n];
    renderWeekdays();renderAll();$('weekdays').querySelector(`[data-weekday="${n}"]`).focus();
  });
  $('swap').addEventListener('click',()=>{[state.from,state.to]=[state.to,state.from];syncForm();renderAll();});
  document.addEventListener('click',event=>{
    const detail=event.target.closest('[data-detail]');if(detail){showDetails(detail.dataset.detail);return;}
    const day=event.target.closest('[data-day]');
    if(day){showDay(day.dataset.day);return;}
    const action=event.target.closest('[data-action]')?.dataset.action;
    if(action==='bestDetails')showDetails('best');
    if(action==='expiry'){$('currentEnd').scrollIntoView({block:'center',behavior:'smooth'});$('currentEnd').focus();try{$('currentEnd').showPicker();}catch{}}
    if(action==='none'){state.current='none';syncForm();renderAll();}
    if(action==='editDay')showDay($('editDate').value);
  });
  $('calendar').addEventListener('change',event=>{if(event.target.id==='editDate'){selectedDay=event.target.value;renderDayPreview();}});
  $('clearOverrides').addEventListener('click',()=>{state.overrides={};renderAll();});
  $('dayTrips').addEventListener('click',event=>{
    const remove=event.target.closest('[data-remove-trip]'),reverse=event.target.closest('[data-reverse-trip]');
    if(!remove&&!reverse)return;
    readDayDraft();
    if(remove)dayDraft.splice(Number(remove.dataset.removeTrip),1);
    else if(dayDraft.length<32){const t=dayDraft[Number(reverse.dataset.reverseTrip)];dayDraft.push({from:t.to,to:t.from,time:state.inboundTime,count:1});}
    renderDayDraft();
  });
  $('dayTrips').addEventListener('change',event=>{
    const el=event.target;
    if(['from','to'].includes(el.dataset.tripField)){
      readDayDraft();const i=Number(el.dataset.tripIndex),t=dayDraft[i];
      if(!data.matrix[t.from+'>'+t.to])t.to='';
      if(!data.matrix[t.from+'>'+t.to]?.turnaroundCondition)t.turnaround=false;
      renderDayDraft();document.getElementById('trip-'+i+'-'+(el.dataset.tripField==='from'?'to':'time'))?.focus();
    }
  });
  $('addDayTrip').addEventListener('click',()=>{readDayDraft();if(dayDraft.length>=32)return;dayDraft.push({from:state.from,to:state.to,time:state.outboundTime,count:1});renderDayDraft();$('dayTrips').querySelector(`[data-trip-row="${dayDraft.length-1}"] select`)?.focus();});
  $('emptyDay').addEventListener('click',()=>{dayDraft=[];renderDayDraft();$('dayError').textContent='';});
  $('dayForm').addEventListener('submit',event=>{
    event.preventDefault();
    readDayDraft();const errors=E.validateDayTrips(data,dayDraft,selectedDay);
    if(errors.length){$('dayError').textContent=errors[0];return;}
    if(sharedUpdatePending){state=load();sharedUpdatePending=false;syncForm();renderBrowse();}
    state.overrides[selectedDay]={trips:dayDraft.map(t=>({...t})).filter(t=>t.count>0)};
    closeDay();renderAll();document.querySelector(`[data-day="${selectedDay}"]`)?.focus();
  });
  $('restoreDay').addEventListener('click',()=>{if(sharedUpdatePending){state=load();sharedUpdatePending=false;syncForm();renderBrowse();}delete state.overrides[selectedDay];closeDay();renderAll();document.querySelector(`[data-day="${selectedDay}"]`)?.focus();});
  $('closeDay').addEventListener('click',closeDay);
  $('dayDialog').addEventListener('click',event=>{if(event.target===$('dayDialog')){const r=$('dayDialog').getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)closeDay();}});
  $('reset').addEventListener('click',()=>$('resetDialog').showModal());
  $('cancelReset').addEventListener('click',()=>$('resetDialog').close());
  $('confirmReset').addEventListener('click',()=>{state=E.defaultState();selectedDay=state.start;detailsSelection='best';$('detailsPanel').hidden=true;$('resetDialog').close();syncForm();renderBrowse();renderAll();});
  syncForm();renderBrowse();renderAll();
  window.addEventListener('storage',event=>{
    if(event.key!==STORE&&event.key!==null)return;
    if($('dayDialog').open){sharedUpdatePending=true;return;}
    syncSharedState();
  });
  window.ZSD_SETTINGS={
    export:()=>JSON.stringify(state,null,2),
    restore:incoming=>{
      if(!incoming||incoming.version!==1||typeof incoming.from!=='string'||typeof incoming.start!=='string'||!Array.isArray(incoming.weekdays))throw new Error('это не копия настроек ЗСД.');
      state=normalise(incoming);selectedDay=state.start;sharedUpdatePending=false;
      syncForm();renderBrowse();renderAll();
    }
  };
  const panelsInView=new Set();
  const browseObserver=new IntersectionObserver(entries=>{
    for(const entry of entries){if(entry.isIntersecting)panelsInView.add(entry.target);else panelsInView.delete(entry.target);}
    browseVisible=panelsInView.size>0;
    $('mobileResultLink').hidden=browseVisible||!latest?.comparison;
  });
  browseObserver.observe($('browsePanel'));
  browseObserver.observe(document.querySelector('.app-notice'));
  browseObserver.observe($('usageGuide'));
})();
