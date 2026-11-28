// Run: /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc protocol.js test.js
var E = this.TendonEngine;
let n=0, fails=[];
const comps=['high','moderate','low'], ages=['child','adult','older'];
for (const system of ['flexor','extensor']) for (const dt of ['finger','thumb']) {
  for (const z of E.ZONES[system][dt]) for (const rep of E.repairOptions(system, dt, z.id)) for (const c of comps) for (const age of ages) for (const strands of [2,4,6]) {
    const inp={system,digitType:dt,fingers:dt==='finger'?['index','long']:[],side:'L',zone:z.id,repair:rep.id,strands,tendons:'both',avulsionFix:'button',
      compliance:c,age,assoc:{dnerve:true,dnerveTension:true,dartery:true,revasc:c==='moderate',median:z.id==='V',pulley:true},risks:{smoker:true,diabetes:age==='older'},approachOverride:'auto',surgeryDate:'2026-11-20'};
    try {
      const p=E.generate(inp); n++;
      if (p.errors) { fails.push([inp, p.errors]); continue; }
      if (!p.items.length || !p.phases.length) fails.push([inp,'empty']);
      p.items.forEach(it=>{ if(!(it.f<=it.u)) fails.push([z.id,rep.id,'bad range',it]); if(/undefined|NaN/.test(it.t)) fails.push([z.id,rep.id,it.t]); });
      p.phases.forEach(ph=>{ if(isNaN(ph.f)||isNaN(ph.u)) fails.push([z.id,rep.id,'phase NaN']); });
      // phase coverage: every week 0..lastWeek in a phase
      for (let w=0; w<=p.lastWeek; w++) if(!E.phaseFor(p,w)) fails.push([system,dt,z.id,rep.id,p.approach,c,age,'no phase wk '+w]);
      const o=E.therapyOrder(p,{today:'2026-11-27'}); if(/undefined|NaN/.test(o)) fails.push([z.id,rep.id,'order undefined', o.match(/.*(undefined|NaN).*/)[0]]);
      const h=JSON.stringify(E.handout(p,{})); if(/undefined|NaN/.test(h)) fails.push([z.id,rep.id,'handout undefined']);
      // overrides
      for (const ov of p.options) { const q=E.generate({...inp,approachOverride:ov}); if(q.errors||q.approach!==ov) fails.push([z.id,rep.id,'override',ov]); 
        for (let w=0; w<=q.lastWeek; w++) if(!E.phaseFor(q,w)) fails.push([system,dt,z.id,rep.id,ov,'ovr no phase wk '+w]); }
    } catch(e){ fails.push([system,dt,z.id,rep.id,c,age,e.stack.split('\n').slice(0,2).join(' ')]); }
  }
}
const uniq=[...new Set(fails.map(f=>JSON.stringify(f)))];
print('plans',n,'fails',uniq.length); print(uniq.slice(0,25).join('\n'));
