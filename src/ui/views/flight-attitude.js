const clamp=x=>Math.min(1,Math.max(-1,x));
const TAU=Math.PI*2;
const angleDelta=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));

export function enemyHeading(e) {
  if(!e.boss&&!e.surface&&Number.isFinite(e.heading))return e.heading;
  return e.modelId==='warhead'&&e.speed>0?Math.atan2(-(e.vx||0),e.speed):0;
}

// A render-only estimate in each craft's own axes. Sample simulation time so
// pause, an extra draw or high frame rates never add motion to a stopped ship.
export function createFlightAttitudes() {
  const previous=new Map();
  function sample(key,body,tick,heading=0,kind='pilot') {
    let last=previous.get(key);
    if(last?.tick===tick)return last;
    if(!last || tick<last.tick || tick-last.tick>24){
      last={tick:tick-1,x:body.x,y:body.y,heading,bank:0,rise:0};
    }
    const dt=(tick-last.tick)/60;
    const dx=(body.x-last.x)/dt,dy=(body.y-last.y)/dt;
    const s=Math.sin(heading),c=Math.cos(heading);
    const lateral=dx*c+dy*s,forward=dx*s-dy*c;
    const turning=angleDelta(heading,last.heading)/dt;
    const flight=kind==='pilot',heavy=kind==='boss';
    const bankTarget=kind==='drone'?clamp((body.bank||0)*c):
      clamp(lateral/(flight?240:190)+(flight?0:turning*.18));
    const riseTarget=clamp(forward/250);
    const response=1-Math.exp(-dt*(heavy?5:11));
    const bank=last.bank+(bankTarget-last.bank)*response;
    const rise=last.rise+(riseTarget-last.rise)*response;
    const sway=Math.sin(tick*.041+(typeof body.id==='number'?body.id:0)%TAU);
    const pose={
      tick,x:body.x,y:body.y,heading,bank,rise,
      roll:bank*(heavy?.13:flight?.45:.39)+sway*(flight?.028:.012),
      pitch:.215*c+rise*(heavy?.065:.185)+Math.cos(tick*.033)*.018,
      lean:flight?bank*.088:kind==='drone'?bank*.18:0,
    };
    previous.set(key,pose);
    return pose;
  }
  return {
    sample,
    prune(tick){for(const [key,entry] of previous)if(tick-entry.tick>30)previous.delete(key);},
  };
}
