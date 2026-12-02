const test=require('node:test');
const assert=require('node:assert/strict');
const E=require('../engine.js');
const data=require('../data.js');
const state=(extra={})=>({...E.defaultState(),current:'none',weekdays:[1,2,3,4,5,6],...extra});
const trip=(date,time='08:00',base=9000,count=1)=>({date,time,stamp:E.dateMs(date,time),base,old:18600,count,seasonal:true,direction:'outbound'});

test('agreed default expiry and campaign end remain editable; blank expiry needs a date',()=>{
  const s=E.defaultState();assert.equal(s.currentEnd,'2026-12-10');assert.equal(s.start,'2026-12-11');assert.equal(s.end,'2027-03-05');
  assert.deepEqual(s.weekdays,[1,2,3,4,5]);assert.equal(s.outboundTime,'07:30');assert.equal(s.inboundTime,'17:00');
  assert.ok(E.calculate(data,s).comparison);
  s.currentEnd='';assert.equal(E.calculate(data,s).comparison,undefined);
  assert.ok(E.calculate(data,s).errors[0].includes('когда заканчивается'));
});
test('30 calendar days include the first date across months, years and leap February',()=>{
  for(const [start,end] of [['2026-12-11','2027-01-09'],['2026-12-18','2027-01-16'],['2027-01-31','2027-03-01'],['2028-02-01','2028-03-01'],['2026-12-05','2027-01-03']]){
    assert.equal(E.periodEnd(start),end);assert.equal(E.dateRange(start,end).length,30);
  }
  assert.equal(E.periodEnd(''), '');assert.equal(E.periodEnd('2027-02-30'),'');
});
test('all four options, official fees, 24 directed seasonal changes',()=>{
  assert.deepEqual(data.options.map(o=>[o.id,o.fee]),[['10',250],['25',1600],['50',3800],['100',9000]]);
  assert.equal(Object.values(data.matrix).filter(r=>r.changed).length,24);
  assert.equal(data.matrix['shkip>shuval'].newDay,90);
  assert.equal(data.matrix['shuval>shkip'].oldDay,186);
  assert.equal(data.matrix['south>blago'].oldNight,55,'official source supplies missing northern row');
  assert.equal(Object.keys(data.matrix).length,158);
});
test('source snapshots match the recorded official PDF hashes',()=>{
  const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
  const dir=path.join(__dirname,'../sources'),manifest=require('../sources/manifest.json');
  for(const item of manifest.files){
    assert.ok(item.url.startsWith('https://whsd.ru/assets/disclosure/70/'));
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(dir,item.file))).digest('hex'),item.sha256,item.file);
  }
});
test('conditional turnaround is free only when explicitly confirmed on an eligible route',()=>{
  const s=state({start:'2026-12-06',end:'2026-12-06'});
  const t={from:'prim',to:'bogat',time:'08:00',count:1};s.overrides[s.start]={trips:[t]};
  assert.ok(E.calculate(data,s).trips[0].base>0);
  t.turnaround=true;assert.equal(E.calculate(data,s).comparison.rows[0].result.total,0);
  t.from='bogat';t.to='prim';assert.equal(E.calculate(data,s).trips[0].base,0);
  t.to='shuval';assert.ok(E.calculate(data,s).errors[0].includes('льгота разворота'));
});
test('Moscow calendar is independent of process timezone, strict dates, bounded periods',()=>{
  assert.equal(E.dateMs('2026-12-05','00:00'),Date.parse('2026-12-04T21:00:00Z'));
  assert.equal(E.dateKey(E.dateMs('2026-12-05','23:59')),'2026-12-05');
  assert.ok(Number.isNaN(E.dateMs('2027-02-30')));
  assert.ok(Number.isNaN(E.dateMs('2026-12-05','24:00')));
  assert.equal(E.dateRange('2026-12-31','2027-01-01').length,2);
  assert.equal(E.dateRange('2026-12-05','2026-12-04').length,0);
  assert.equal(E.dateRange('2026-01-17','2027-02-28').length,0);
});
test('Monday to Saturday with holiday exceptions and explicit overrides',()=>{
  const s=state();
  assert.equal(E.daySettings(s,'2026-12-05').outboundCount,1);
  assert.equal(E.daySettings(s,'2026-12-06').outboundCount,0);
  assert.equal(E.daySettings(s,'2026-12-31').outboundCount,0);
  assert.equal(E.daySettings(s,'2027-01-09').outboundCount,0);
  assert.equal(E.daySettings(s,'2027-02-23').outboundCount,0);
  s.overrides['2027-01-01']={outboundCount:2,inboundCount:0,outboundTime:'05:59'};
  assert.equal(E.daySettings(s,'2027-01-01').outboundCount,2);
  assert.equal(E.daySettings(s,'2027-01-01').inboundCount,0);
});
test('day itinerary replaces the template; a Sunday can have several different routes',()=>{
  const s=state({start:'2026-12-05',end:'2026-12-07'});
  const ordinary=E.dayTrips(s,'2026-12-05');assert.equal(ordinary.length,2);
  s.overrides['2026-12-06']={trips:[
    {from:'shkip',to:'south',time:'06:10',count:1},
    {from:'south',to:'shkip',time:'07:20',count:1},
    {from:'shkip',to:'shuval',time:'12:00',count:1}
  ]};
  assert.equal(E.dayTrips(s,'2026-12-06').length,3);
  assert.deepEqual(E.dayTrips(s,'2026-12-05'),ordinary,'another day unchanged');
  s.from='makar';
  assert.equal(E.dayTrips(s,'2026-12-06')[0].from,'shkip','explicit routes stay fixed when template changes');
  assert.equal(E.dayTrips(s,'2026-12-07')[0].from,'makar');
});
test('per-day mixed routes use their own directed day and night prices exactly once',()=>{
  const s=state({start:'2026-12-06',end:'2026-12-06'});
  s.overrides['2026-12-06']={trips:[
    {from:'shkip',to:'south',time:'05:50',count:1},
    {from:'south',to:'shkip',time:'07:20',count:1},
    {from:'shkip',to:'shuval',time:'12:00',count:2}
  ]};
  s.customRates['shkip>south']={oldDay:340,oldNight:170,newDay:340,newNight:170};
  s.customRates['south>shkip']={oldDay:350,oldNight:175,newDay:350,newNight:175};
  const r=E.calculate(data,s);
  assert.equal(r.totalPassages,4);assert.equal(r.nightPassages,1);assert.equal(r.tripDays,1);
  assert.equal(r.comparison.rows[0].result.total,(170+340+90*2)*100,'legacy custom rates cannot replace official tariffs');
  assert.equal(r.trips.length,3,'normal template not appended');
  assert.deepEqual(r.trips.map(t=>[t.from,t.to]),[['shkip','south'],['south','shkip'],['shkip','shuval']]);
  assert.equal(r.comparison.rows[0].result.months['2026-12'].passages,4);
});
test('new routes participate in option coverage and optimization across the whole calendar',()=>{
  const s=state({start:'2026-12-05',end:'2026-12-06',current:'10',currentEnd:'2026-12-05'});
  s.overrides['2026-12-05']={trips:[{from:'shkip',to:'south',time:'08:00',count:1}]};
  s.overrides['2026-12-06']={trips:[{from:'shkip',to:'south',time:'08:00',count:8},{from:'south',to:'shkip',time:'19:00',count:8}]};
  s.customRates['shkip>south']={oldDay:1000,newDay:1000};s.customRates['south>shkip']={oldDay:900,newDay:900};
  const r=E.calculate(data,s);
  assert.equal(r.comparison.rows[0].result.total,30600+544000);
  assert.equal(r.comparison.best.coveredPassages,1);
  assert.equal(r.comparison.best.purchases[0].option,'10');
  assert.equal(r.comparison.best.total,30600+25000+489600);
});
test('empty custom itinerary removes even a normal working day; legacy day overrides still work',()=>{
  const s=state({start:'2026-12-05',end:'2026-12-05'});
  s.overrides['2026-12-05']={trips:[]};
  assert.equal(E.calculate(data,s).totalPassages,0);
  s.overrides['2026-12-05']={outboundCount:3,inboundCount:0,outboundTime:'09:00'};
  assert.equal(E.calculate(data,s).totalPassages,3);
  delete s.overrides['2026-12-05'];assert.equal(E.calculate(data,s).totalPassages,2);
});
test('custom southern route is fully priced, invalid directions are rejected',()=>{
  const s=state({start:'2026-12-06',end:'2026-12-06'});
  s.overrides['2026-12-06']={trips:[{from:'south',to:'shkip',time:'06:10',count:1}]};
  const r=E.calculate(data,s);assert.equal(r.comparison.rows[0].result.total,34000);
  assert.equal(r.missing.length,0);
  s.overrides['2026-12-06'].trips[0].to='south';assert.ok(E.calculate(data,s).errors[0].includes('должны отличаться'));
  s.overrides['2026-12-06'].trips[0].to='bogus';assert.ok(E.calculate(data,s).errors.length);
});
test('current option fee is sunk, date inclusive; exact expiry exclusive',()=>{
  const s=state({current:'100',currentEnd:'2026-12-17'});
  const ts=[trip('2026-12-17','23:59'),trip('2026-12-18','00:00')];
  const r=E.solve(data,s,ts,'stack',[]);
  assert.equal(r.coveredPassages,1);assert.equal(r.total,9000);assert.equal(r.fees,0);
  s.currentTime='23:59';assert.equal(E.solve(data,s,ts,'stack',[]).coveredPassages,0);
  s.current='10';s.currentTime='';assert.equal(E.solve(data,s,ts,'stack',[]).total,17100);
});
test('new option is 30 * 24 hours, not a calendar month; boundary to the minute',()=>{
  const tiny={...data,options:[{id:'100',fee:1,discount:100,label:'test'}]};
  const ts=[trip('2027-01-31','08:00'),trip('2027-03-02','07:59'),trip('2027-03-02','08:00')];
  const r=E.solve(tiny,state(),ts,'stack',['100']);
  assert.equal(E.dateKey(r.purchases[0].expiry),'2027-03-02');
  assert.equal(r.purchases.length,2);assert.equal(r.total,200);
});
test('winter transition follows date and direction, not a symmetric guess',()=>{
  const s=state({from:'leninsky',to:'bogat',start:'2026-12-04',end:'2026-12-05',weekdays:[0,1,2,3,4,5,6]});
  const out=E.makeTrips(data,s,'new');
  assert.equal(out.trips[0].base,47800);assert.equal(out.trips[2].base,40000);
  assert.ok(out.missing.some(x=>x.from==='bogat'&&x.to==='leninsky'),'reverse route not invented');
});
test('night boundary 05:59 / 06:00 uses exact official prices without manual input',()=>{
  const s=state({start:'2026-12-05',end:'2026-12-05',outboundTime:'05:59',inboundTime:'06:00'});
  const r=E.calculate(data,s);
  assert.equal(r.missing.length,0);assert.equal(r.comparison.rows[0].result.total,13500);
  s.customRates['shkip>shuval']={newNight:45};
  const done=E.calculate(data,s);assert.equal(done.nightPassages,1);
  assert.equal(done.comparison.rows[0].result.total,13500);
});
test('unavailable / same route and invalid counts are explicit errors',()=>{
  const s=state({from:'shkip',to:'shkip'});assert.ok(E.calculate(data,s).errors.length);
  s.to='shuval';s.outboundCount=-1;assert.ok(E.calculate(data,s).errors.length);
  s.outboundCount=1;s.overrides[s.start]={outboundCount:100};assert.ok(E.calculate(data,s).errors.length);
});
test('official campaign combines with options; percentages are not ride quotas',()=>{
  const t=trip('2026-12-05','08:00',9000,100),opt=data.options[0];
  assert.equal(E.charge(t,opt,'stack'),810000);
  assert.equal(E.charge(t,opt,'separate'),810000,'legacy hypothetical scenario is ignored');
  assert.equal(E.charge({...t,count:3,base:9300,old:9300,seasonal:false},opt,'stack'),25110);
});
test('no trips and all trips under current unlimited require no new purchases',()=>{
  let r=E.calculate(data,state({weekdays:[]}));assert.equal(r.comparison.best.total,0);
  assert.equal(r.comparison.best.purchases.length,0);
  r=E.calculate(data,state({start:'2027-02-01',end:'2027-02-28',current:'100',currentEnd:'2027-02-28'}));
  assert.equal(r.comparison.best.total,0);assert.equal(r.comparison.best.purchases.length,0);
});
test('existing option covers only its 30 days, never an arbitrary long prefix',()=>{
  const s=state({current:'100',currentEnd:'2027-02-28'});
  const ts=[trip('2026-12-05'),trip('2027-01-29'),trip('2027-01-30'),trip('2027-02-28')];
  const r=E.solve(data,s,ts,'stack',[]);
  assert.equal(r.coveredPassages,2);assert.equal(r.total,18000);
  const fixed=E.solve(data,state({current:'100',currentEnd:'2027-02-28'}),[trip('2027-01-29')],'stack',['10'],true);
  assert.equal(fixed.unavailable,true);
});
test('unknown night tariff does not block a passage already paid by active unlimited',()=>{
  const s=state({start:'2026-12-05',end:'2026-12-05',current:'100',currentEnd:'2026-12-17',outboundTime:'05:59'});
  const r=E.calculate(data,s);assert.equal(r.missing.length,0);assert.equal(r.comparison.best.total,0);
});
test('full option price counted even when most validity lies after calculation end',()=>{
  const s=state(),ts=[trip('2027-02-28')];
  const r=E.solve(data,s,ts,'stack',['100'],true);
  assert.equal(r.total,900000);assert.equal(r.purchases.length,1);
  assert.equal(E.dateKey(r.purchases[0].expiry),'2027-03-30');
});
test('December 18 through January 18: holiday gap can delay connection',()=>{
  const s=state({start:'2026-12-18',end:'2027-01-18'});
  const r=E.calculate(data,s);assert.equal(r.comparison.rows[0].result.total,324000);
  for(const group of [r.comparison])for(const result of [group.best,...group.rows.map(x=>x.result)]){
    assert.equal(result.total,result.fees+result.tolls);
    assert.equal(result.total,Object.values(result.months).reduce((sum,m)=>sum+m.fees+m.trips,0));
  }
});

// Independent oracle: enumerate complete nonoverlapping purchase schedules,
test('all 158 official directions have complete day/night prices before/during/after campaign',()=>{
  let cases=0;
  for(const [key,prices] of Object.entries(data.matrix)){
    const [from,to]=key.split('>');
    for(const [date,field] of [['2026-12-04','old'],['2026-12-05','new'],['2027-03-05','new'],['2027-03-06','old']]){
      for(const [time,band] of [['05:59','Night'],['06:00','Day']]){
        const s=state({start:date,end:date,weekdays:[],outboundCount:0,inboundCount:0});
        s.overrides[date]={trips:[{from,to,time,count:1}]};
        const r=E.calculate(data,s);
        assert.deepEqual(r.errors,[],key+' '+date);assert.deepEqual(r.missing,[],key+' '+time);
        assert.equal(r.comparison.rows[0].result.total,prices[field+band]*100,key+' '+date+' '+time);
        for(const opt of data.options)assert.equal(E.charge(r.trips[0],opt),prices[field+band]*(100-opt.discount));
        cases++;
      }
    }
  }
  assert.equal(cases,1264);
});
test('connector fees are included once, and official zero fares remain zero',()=>{
  const r=data.matrix['shkip>shuval'];
  assert.equal(r.baseDay,146);assert.equal(r.promoDay,50);assert.equal(r.newDay,90);
  assert.equal(r.baseNight,74);assert.equal(r.promoNight,26);assert.equal(r.newNight,45);
  assert.deepEqual([data.matrix['south>shkip'].newDay,data.matrix['south>shkip'].newNight],[340,170]);
  assert.deepEqual([data.matrix['leninsky>shkip'].newDay,data.matrix['leninsky>shkip'].newNight],[235,117]);
  assert.deepEqual([data.matrix['shuval>north'].newDay,data.matrix['shuval>north'].newNight],[60,30]);
  for(const pair of ['shkip>makar','makar>shkip']){
    assert.equal(data.matrix[pair].newDay,0);assert.equal(data.matrix[pair].newNight,0);
    assert.equal(data.matrix[pair].fees.length,0);
  }
});
test('a one-way template can specify a different return route without fabricating a fare',()=>{
  const s=state({from:'leninsky',to:'shuval',start:'2026-12-05',end:'2026-12-05'});
  assert.ok(E.calculate(data,s).errors.some(e=>e.includes('обратный маршрут')));
  s.returnSame=false;s.returnFrom='shuval';s.returnTo='auto';
  const r=E.calculate(data,s);assert.equal(r.missing.length,0);assert.deepEqual(r.errors,[]);
  assert.equal(r.comparison.rows[0].result.total,40000+53100);
});
// then price each passage by finding its covering interval. No cost recurrence.
function brute(trips, options, force=false) {
  let minimum=Infinity;
  function visit(purchases) {
    if(!force||purchases.length) {
      let sum=purchases.reduce((n,p)=>n+p.opt.fee*100,0);
      for(const t of trips){const p=purchases.find(p=>p.start<=t.stamp&&t.stamp<p.end);sum+=Math.round(t.base*(p?100-p.opt.discount:100)/100)*t.count;}
      minimum=Math.min(minimum,sum);
    }
    const after=purchases.length?purchases.at(-1).end:-Infinity;
    for(const t of trips)if(t.stamp>=after)for(const opt of options)visit([...purchases,{start:t.stamp,end:t.stamp+30*86400000,opt}]);
  }
  visit([]);return minimum;
}
test('optimizer matches exhaustive schedules, including mixed options and pauses',()=>{
  let seed=1717;const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
  for(let run=0;run<35;run++) {
    const opts=[{id:'10',fee:40,discount:10},{id:'50',fee:160,discount:50},{id:'100',fee:480,discount:100}];
    const testData={...data,options:opts};
    const days=[...new Set(Array.from({length:7},()=>Math.floor(rand()*95)))].sort((a,b)=>a-b);
    const ts=days.map((n,i)=>{const ms=E.dateMs('2026-12-01','08:00')+n*E.DAY;return {...trip(E.dateKey(ms),'08:00',Math.round(rand()*50000)+3000,1+i%3),seasonal:false};});
    const actual=E.solve(testData,state(),ts,'stack',opts.map(o=>o.id));
    assert.equal(actual.total,brute(ts,opts),`mixed run ${run}`);
    for(const opt of opts)assert.equal(E.solve(testData,state(),ts,'stack',[opt.id],true).total,brute(ts,[opt],true),`forced ${opt.id} run ${run}`);
  }
});
