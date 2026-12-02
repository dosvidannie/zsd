(function (root) {
  'use strict';
  const DAY = 86400000;
  const MSK = 3 * 3600000;
  const DURATION = 30 * DAY;
  const money = value => Math.round(value * 100);
  const option = (data, id) => data.options.find(o => o.id === id);
  function dateMs(date, time = '00:00') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return NaN;
    const [y, m, d] = date.split('-').map(Number), [h, min] = time.split(':').map(Number);
    const stamp = Date.UTC(y, m - 1, d, h, min) - MSK;
    const check = new Date(stamp + MSK);
    return h < 24 && min < 60 && check.getUTCFullYear() === y && check.getUTCMonth() === m - 1 && check.getUTCDate() === d ? stamp : NaN;
  }
  const dateKey = ms => new Date(ms + MSK).toISOString().slice(0, 10);
  const timeKey = ms => new Date(ms + MSK).toISOString().slice(11, 16);
  function periodEnd(start, days = 30) {
    const stamp = dateMs(start);
    return Number.isFinite(stamp) && Number.isInteger(days) && days > 0 ? dateKey(stamp + (days - 1) * DAY) : '';
  }
  function dateRange(start, end) {
    const a = dateMs(start), b = dateMs(end);
    if (!Number.isFinite(a) || !Number.isFinite(b) || a > b || (b-a)/DAY > 179) return [];
    return Array.from({ length: Math.round((b-a)/DAY)+1 }, (_, i) => dateKey(a + i*DAY));
  }
  const holiday = date => (date >= '2026-12-31' && date <= '2027-01-10') || (date >= '2027-02-21' && date <= '2027-02-23');
  function defaultState() {
    return { version: 1, defaultsRevision: 4, from: 'shkip', to: 'shuval', start: '2026-12-11', end: '2027-03-05',
      weekdays: [1,2,3,4,5], excludeHolidays: true,
      returnSame: true, returnFrom: 'shuval', returnTo: 'shkip',
      outboundCount: 1, inboundCount: 1, outboundTime: '07:30', inboundTime: '17:00',
      current: '100', currentEnd: '2026-12-10', currentTime: '', overrides: {}, customRates: {}, compareRoutes: [{from:'',to:''}] };
  }
  function daySettings(state, date) {
    const weekday = new Date(dateMs(date)+MSK).getUTCDay();
    const active = state.weekdays.includes(weekday) && !(state.excludeHolidays && holiday(date));
    const base = { outboundCount: active ? state.outboundCount : 0, inboundCount: active ? state.inboundCount : 0,
      outboundTime: state.outboundTime, inboundTime: state.inboundTime };
    return { ...base, ...(state.overrides[date] || {}) };
  }
  function dayTrips(state, date) {
    const d=daySettings(state,date);
    // Explicit itineraries replace this day's template, never append to it.
    if(Array.isArray(d.trips))return d.trips.map(t=>({...t,direction:'custom'})).filter(t=>t.count!==0);
    return [
      {from:state.from,to:state.to,count:d.outboundCount,time:d.outboundTime,direction:'outbound'},
      {from:state.returnSame===false?state.returnFrom:state.to,to:state.returnSame===false?state.returnTo:state.from,count:d.inboundCount,time:d.inboundTime,direction:'inbound'}
    ].filter(t=>t.count!==0);
  }
  function validateDayTrips(data,trips,date) {
    if(!Array.isArray(trips) || trips.length>32)return ['на один день можно задать до 32 маршрутов.'];
    const errors=[];
    trips.forEach((t,i)=>{
      const prefix=`маршрут ${i+1}: `;
      if(!t || !data.points.some(p=>p.id===t.from) || !data.points.some(p=>p.id===t.to))errors.push(prefix+'выбери точки въезда и выезда.');
      else if(t.from===t.to)errors.push(prefix+'точки въезда и выезда должны отличаться.');
      else if(!data.matrix[t.from+'>'+t.to])errors.push(prefix+'этого прямого направления нет в официальной таблице. выбери другой въезд или выезд.');
      if(!t || !Number.isInteger(t.count) || t.count<0 || t.count>8)errors.push(prefix+'количество проездов — от 0 до 8.');
      if(!t || !Number.isFinite(dateMs(date,t.time || '')))errors.push(prefix+'укажи корректное время въезда.');
      if(t?.turnaround&&!data.matrix[t.from+'>'+t.to]?.turnaroundCondition)errors.push(prefix+'льгота разворота не применяется к этому направлению.');
    });
    return errors;
  }
  function rateRecord(data, state, from, to) {return data.matrix[from+'>'+to] || {};}
  function validation(data, state) {
    const errors = [];
    if (!data.points.some(p => p.id === state.from) || !data.points.some(p => p.id === state.to)) errors.push('выбери точки маршрута.');
    if (state.from === state.to) errors.push('точки въезда и выезда должны отличаться.');
    else if(!data.matrix[state.from+'>'+state.to])errors.push('для выбранного направления в официальной матрице нет прямого проезда. выбери другой въезд или выезд.');
    if (!dateRange(state.start, state.end).length) errors.push('выбери период от 1 до 180 дней; начало должно быть раньше окончания.');
    if (state.start < '2026-01-17' || state.end > data.verifiedThrough) errors.push('эта версия поддерживает даты с 17 января 2026 по 4 апреля 2027.');
    if (!['none', ...data.options.map(o=>o.id)].includes(state.current)) errors.push('выбери текущую опцию.');
    if (state.current !== 'none' && !Number.isFinite(dateMs(state.currentEnd, state.currentTime || '00:00'))) errors.push('укажи, когда заканчивается текущий абонемент, или выбери «нет абонемента».');
    for (const key of ['outboundCount','inboundCount']) if (!Number.isInteger(state[key]) || state[key] < 0 || state[key] > 8) errors.push('количество проездов в каждом направлении — от 0 до 8.');
    for (const key of ['outboundTime','inboundTime']) if (!Number.isFinite(dateMs(state.start,state[key]))) errors.push('укажи корректное время проездов.');
    for (const date of dateRange(state.start, state.end)) {
      const d = daySettings(state,date);
      if(Object.hasOwn(d,'trips')){
        const issues=validateDayTrips(data,d.trips,date);
        if(issues.length){errors.push(date+': '+issues[0]);break;}
        for(const t of d.trips)if(t.count && !data.matrix[t.from+'>'+t.to])errors.push(date+': выбранного прямого направления нет в официальной матрице. выбери другой въезд или выезд.');
        continue;
      }
      if (['outboundCount','inboundCount'].some(k=>!Number.isInteger(d[k]) || d[k]<0 || d[k]>8) ||
          ['outboundTime','inboundTime'].some(k=>!Number.isFinite(dateMs(date,d[k])))) {
        errors.push('проверь число проездов и время в настройках отдельных дней.'); break;
      }
      if(d.inboundCount){
        const from=state.returnSame===false?state.returnFrom:state.to,to=state.returnSame===false?state.returnTo:state.from;
        if(!data.matrix[from+'>'+to])errors.push('выбери доступный обратный маршрут в настройках или задай отдельные поездки в календаре.');
      }
    }
    return [...new Set(errors)];
  }
  function makeTrips(data, state, regime) {
    const trips = [], missing = new Map();
    for (const date of dateRange(state.start, state.end)) {
      for (const {direction,from,to,count,time,turnaround} of dayTrips(state,date)) {
        if (!count) continue;
        const night = time < '06:00', record = rateRecord(data,state,from,to);
        const seasonal = regime === 'new' && date >= data.effectiveAt && date <= data.promoThrough;
        const baseKey = night ? 'oldNight' : 'oldDay', newKey = night ? 'newNight' : 'newDay';
        const oldValue = record[baseKey], value = record[seasonal ? newKey : baseKey];
        const expiry=state.currentTime?dateMs(state.currentEnd,state.currentTime):dateMs(state.currentEnd)+DAY;
        const alreadyFree=state.current==='100' && dateMs(date,time)>=expiry-DURATION && dateMs(date,time)<expiry;
        for (const key of [...new Set([baseKey, seasonal ? newKey : baseKey])]) {
          const r = record[key];
          if (!alreadyFree && (typeof r !== 'number' || !Number.isFinite(r) || r < 0 || r > 100000)) missing.set(from+'>'+to+':'+key,{from,to,key});
        }
        trips.push({ stamp:dateMs(date,time), date, time, direction, from, to, count, night,
          old:turnaround?0:money(oldValue || 0), base:turnaround?0:money(value || 0), seasonal,
          exemption:turnaround?'разворот по правилу 15 минут':'' });
      }
    }
    trips.sort((a,b)=>a.stamp-b.stamp || a.direction.localeCompare(b.direction));
    return { trips, missing:[...missing.values()] };
  }
  function charge(trip, opt) {
    if (!opt) return trip.base * trip.count;
    const multiplier = 100 - opt.discount;
    // Campaign §4.4 permits tariff options; connector orders §3 apply the
    // option there too. All published components are whole-ruble amounts,
    // so these integer percentages produce exact kopecks.
    const price = Math.round(trip.base * multiplier / 100);
    return price * trip.count;
  }
  function lowerBound(trips, stamp, from) {
    let lo=from, hi=trips.length;
    while(lo<hi) { const mid=(lo+hi)>>>1; if(trips[mid].stamp<stamp)lo=mid+1;else hi=mid; }
    return lo;
  }
  function materialize(trips, actions, scenario) {
    const purchases = [], ledger = [];
    for(const action of actions) {
      if(action.opt && !action.current) {
        const first=trips[action.start], expiry=first.stamp+DURATION;
        purchases.push({option:action.opt.id,stamp:first.stamp,expiry,fee:money(action.opt.fee)});
        ledger.push({type:'purchase',stamp:first.stamp,date:first.date,cost:money(action.opt.fee),option:action.opt.id});
      }
      for(let k=action.start;k<action.end;k++) ledger.push({...trips[k],type:'trip',cost:charge(trips[k],action.opt,scenario),option:action.opt?.id || 'none',current:!!action.current});
    }
    const months = {};
    for(const item of ledger) {
      const key=item.date.slice(0,7);
      months[key] ||= { fees:0, trips:0, passages:0 };
      if(item.type==='purchase') months[key].fees+=item.cost;
      else { months[key].trips+=item.cost; months[key].passages+=item.count; }
    }
    const fees=purchases.reduce((a,p)=>a+p.fee,0), tolls=ledger.filter(x=>x.type==='trip').reduce((a,x)=>a+x.cost,0);
    return {total:fees+tolls,fees,tolls,purchases,ledger,months};
  }
  function solve(data, state, allTrips, scenario, allowedIds, forcePurchase=false) {
    const currentOpt=option(data,state.current);
    // Without an exact time the entire entered last day is covered. With a
    // time, expiry is exclusive. All instants use fixed Moscow time, not the host timezone.
    const expiry = !currentOpt ? -Infinity : state.currentTime ? dateMs(state.currentEnd,state.currentTime) : dateMs(state.currentEnd)+DAY;
    const activation=expiry-DURATION, trips=allTrips, n=trips.length;
    const covered=trips.map(t=>!!currentOpt && t.stamp>=activation && t.stamp<expiry);
    const opts=data.options.filter(o=>allowedIds.includes(o.id));
    const dp=new Float64Array(n+1), required=new Float64Array(n+1);
    const count=new Uint16Array(n+1), requiredCount=new Uint16Array(n+1);
    const choices=new Array(n), forcedChoices=new Array(n);
    required[n]=Infinity;
    const jumps=trips.map((t,i)=>lowerBound(trips,t.stamp+DURATION,i+1));
    const sums=new Map(opts.map(opt=>{
      const prefix=new Float64Array(n+1);
      for(let i=0;i<n;i++)prefix[i+1]=prefix[i]+charge(trips[i],opt,scenario);
      return [opt.id,prefix];
    }));
    for(let i=n-1;i>=0;i--) {
      const ordinary=charge(trips[i],covered[i]?currentOpt:null,scenario);
      const plain={start:i,end:i+1,opt:covered[i]?currentOpt:null,current:covered[i]};
      dp[i]=ordinary+dp[i+1]; count[i]=count[i+1]; choices[i]=plain;
      required[i]=ordinary+required[i+1]; requiredCount[i]=requiredCount[i+1];
      forcedChoices[i]=plain;
      for(const opt of opts) {
        if(covered[i] || (currentOpt && trips[i].stamp<activation && trips[i].stamp+DURATION>activation))continue;
        const j=jumps[i], prefix=sums.get(opt.id), candidate=money(opt.fee)+prefix[j]-prefix[i]+dp[j], buys=1+count[j];
        const action={start:i,end:j,opt};
        if(candidate<dp[i] || (candidate===dp[i] && buys<count[i])) { dp[i]=candidate;count[i]=buys;choices[i]=action; }
        if(candidate<required[i] || (candidate===required[i] && buys<requiredCount[i])) { required[i]=candidate;requiredCount[i]=buys;forcedChoices[i]=action; }
      }
    }
    const actions=[];
    const needsPurchase=forcePurchase && covered.some(value=>!value);
    const unavailable=needsPurchase && !Number.isFinite(required[0]);
    let need=needsPurchase && !unavailable;
    for(let i=0;i<n;) {
      const action=need ? forcedChoices[i] : choices[i];
      actions.push(action); i=action.end;
      if(action.opt&&!action.current)need=false;
    }
    return { ...materialize(trips,actions,scenario), unavailable, futurePassages:trips.reduce((a,t,i)=>a+(covered[i]?0:t.count),0),
      coveredPassages:trips.reduce((a,t,i)=>a+(covered[i]?t.count:0),0) };
  }
  function calculate(data,state) {
    const errors=validation(data,state);
    if(errors.length)return {errors,missing:[]};
    const newer=makeTrips(data,state,'new'), older=makeTrips(data,state,'old');
    const missing=new Map([...newer.missing,...older.missing].map(x=>[x.from+'>'+x.to+':'+x.key,x]));
    if(missing.size)return {errors:[],missing:[...missing.values()]};
    let comparison;
    for(const scenario of ['official']) {
      const best=solve(data,state,newer.trips,scenario,data.options.map(o=>o.id));
      const oldBest=solve(data,state,older.trips,'stack',data.options.map(o=>o.id));
      const rows=[{id:'none',label:'без новых опций',result:solve(data,state,newer.trips,scenario,[]),old:solve(data,state,older.trips,'stack',[])}];
      for(const o of data.options)rows.push({...o,result:solve(data,state,newer.trips,scenario,[o.id],true),old:solve(data,state,older.trips,'stack',[o.id],true)});
      comparison={best,oldBest,rows};
    }
    return {errors:[],missing:[],comparison,trips:newer.trips,totalPassages:newer.trips.reduce((a,t)=>a+t.count,0),
      tripDays:new Set(newer.trips.map(t=>t.date)).size,nightPassages:newer.trips.filter(t=>t.night).reduce((a,t)=>a+t.count,0)};
  }
  const api={DAY,DURATION,dateMs,dateKey,timeKey,periodEnd,dateRange,holiday,defaultState,daySettings,dayTrips,validateDayTrips,rateRecord,validation,makeTrips,charge,solve,calculate};
  if(typeof module!=='undefined' && module.exports)module.exports=api;else root.ZSD=api;
})(typeof globalThis!=='undefined'?globalThis:this);
