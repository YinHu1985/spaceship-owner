import { icon } from './art.js';
import { getLocationInfo, getCampaignConfig } from './campaign.js';

const LABELS={station:'贸易空间站',combat:'敌对巡逻',salvage:'残骸打捞',anomaly:'异常信号',gate:'跨区跃迁'};
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const overlaps=(a,b)=>Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));

/** Pick label sides by available space, instead of stacking every name underneath. */
function labelSides(nodes,currentId,selectedId,mobile=false) {
  const boxes=[],result=new Map();
  const width=mobile?360:850,height=mobile?465:590;
  const order=[...nodes].sort((a,b)=>(b.id===currentId?5:b.id===selectedId?4:b.type==='station'?3:0)-(a.id===currentId?5:a.id===selectedId?4:a.type==='station'?3:0));
  for(const n of order) {
    const x=n.x*width/100,y=n.y*height/100,w=mobile?65:n.type==='station'?100:90,h=mobile?22:32,offset=mobile?19:25;
    const preferred=n.x<27?'right':n.x>73?'left':n.y<27?'bottom':'top';
    const candidates={right:{x:x+offset,y:y-h/2,w,h},left:{x:x-offset-w,y:y-h/2,w,h},bottom:{x:x-w/2,y:y+offset,w,h},top:{x:x-w/2,y:y-offset-h,w,h}};
    let best=preferred,score=Infinity;
    for(const [side,box]of Object.entries(candidates)) {
      let cost=(side===preferred?0:20)+(box.x<7||box.x+box.w>width-7||box.y<18||box.y+box.h>height-20?9000:0);
      for(const placed of boxes)cost+=overlaps(box,placed)*3;
      for(const other of nodes)if(other!==n)cost+=overlaps(box,{x:other.x*width/100-offset,y:other.y*height/100-offset,w:offset*2,h:offset*2})*5;
      if(cost<score){best=side;score=cost;}
    }
    result.set(n.id,best);boxes.push(candidates[best]);
  }
  return result;
}
function stars(seed) {
  let value=0;for(const c of String(seed))value=(value*31+c.charCodeAt(0))>>>0;
  const rand=()=>{value=(Math.imul(value,1664525)+1013904223)>>>0;return value/4294967296;};
  return Array.from({length:95},()=>{const x=rand()*1000,y=rand()*700,r=rand()<.12?1.5:.5+rand()*.6;return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="${rand()>.7?'#92ccdc':'#d2e6e8'}" opacity="${(.2+rand()*.5).toFixed(2)}"/>`;}).join('');
}
function nodeCore(type) {
  if(type==='station')return `<span class="starmap-core">${icon('home',16)}</span>`;
  if(type==='gate')return `<span class="starmap-core">${icon('scan',17)}</span>`;
  if(type==='salvage')return `<span class="starmap-core">${icon('scrap',13)}</span>`;
  if(type==='anomaly')return '<span class="starmap-core"><i></i></span>';
  return '<span class="starmap-core"><i></i></span>';
}

/** The map stage only; the caller owns the panel heading and destination actions. */
export function renderStarMap(state,selectedId=state.map.currentId,{routeIds=[],travel=null}={}) {
  const map=state.map,currentId=map.currentId,selected=map.nodes.some(n=>n.id===selectedId)?selectedId:currentId;
  const expanded=map.nodes.length>16,chartWidth=Math.max(900,Math.ceil(Math.sqrt(map.nodes.length)*120)),single=getCampaignConfig(state).mode==='single';
  const neighbors=new Set(map.edges.flatMap(([a,b])=>a===currentId?[b]:b===currentId?[a]:[]));
  const byId=new Map(map.nodes.map(n=>[n.id,n])),sides=labelSides(map.nodes,currentId,selected),mobileSides=labelSides(map.nodes,currentId,selected,true);
  const regionLabels=(map.regions||[]).filter(r=>r.id!=='inner');
  const planned=new Set(routeIds.slice(1).map((id,index)=>[routeIds[index],id].sort().join('\0')));
  const routes=map.edges.map(([a,b])=>{
    const start=byId.get(a),end=byId.get(b);if(!start||!end)return '';
    const active=a===currentId||b===currentId,chosen=planned.size?planned.has([a,b].sort().join('\0')):active&&(a===selected||b===selected)&&selected!==currentId,visited=start.visited&&end.visited;
    return `<line class="starmap-route ${active?'reachable':''} ${chosen?'chosen':''} ${visited?'travelled':''}" x1="${start.x}" y1="${start.y}" x2="${end.x}" y2="${end.y}"/>`;
  }).join('');
  return `<div class="starmap-viewport${expanded?' expanded-map':''}"><div class="star-map-stage${expanded?' dense-map':''}${travel?' is-traveling':''}" id="galaxy" ${expanded?`style="--chart-width:${chartWidth}px;--chart-height:${Math.round(chartWidth*.72)}px"`: ''} role="group" aria-label="自由航行星图，所有航道均可双向往返">
    <div class="starmap-nebula nebula-teal"></div><div class="starmap-nebula nebula-violet"></div><div class="starmap-dust"></div>
    <svg class="starmap-stars" viewBox="0 0 1000 700" preserveAspectRatio="none" aria-hidden="true">${stars(`${state.seed}:${state.sector}`)}</svg>
    <svg class="starmap-orbits" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><ellipse cx="50" cy="50" rx="19" ry="25"/><ellipse cx="50" cy="50" rx="34" ry="44"/><path d="M50 4v92M4 50h92"/><path d="M8 8h7m-7 0v7m77-7h7v7M8 85v7h7m70 0h7v-7" class="starmap-corners"/></svg>
    ${regionLabels.map(r=>`<span class="starmap-region" style="left:${r.x}%;top:${r.y}%">${escape(r.name)}</span>`).join('')}
    <svg class="starmap-routes" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${routes}</svg>
    ${map.nodes.map(n=>{
      const difficulty=getLocationInfo(state,n).difficulty;
      const current=n.id===currentId,reachable=neighbors.has(n.id),active=n.id===selected;
      return `<button class="starmap-node ${n.type}${n.finalBoss?' final-boss':''}${current?' current':''}${active?' selected':''}${reachable?' reachable':''}${n.visited?' visited':''}" style="left:${n.x}%;top:${n.y}%;--node-difficulty:${difficulty}" data-node="${escape(n.id)}" data-label="${sides.get(n.id)}" data-mobile-label="${mobileSides.get(n.id)}" aria-pressed="${active}" aria-label="${escape(n.name)}，${n.finalBoss?'最终目标':LABELS[n.type]}，难度 ${difficulty}${current?'，当前位置':reachable?'，可直接抵达':''}"><span class="starmap-node-ring">${n.finalBoss?`<span class="starmap-core">${icon('target',20)}</span>`:nodeCore(n.type)}</span><span class="starmap-label"><strong>${escape(n.name)}</strong><small>${current?'当前位置':reachable?'可直接抵达':n.type==='station'?'贸易港口':n.type==='gate'?`${n.targetSector<state.sector?'返程':'前进'} · ${String(n.targetSector).padStart(2,'0')} 星区`:n.visited?'已探索':LABELS[n.type]}</small></span>${single?`<span class="starmap-level">${difficulty}</span>`:''}${current?'<span class="starmap-player-pip"></span>':''}</button>`;
    }).join('')}
    ${travel?travelerMarkup(map,travel):''}
    <div class="starmap-topnote"><span>星区 ${String(state.sector||1).padStart(2,'0')}</span><button type="button" class="context-help" data-action="context-help" data-topic="map" aria-label="星图说明">${icon('help',15)}</button></div>
    <div class="starmap-scale"><i></i><span>2.4 LY</span></div><span class="starmap-coordinate">NAV / ${String(state.sector||1).padStart(2,'0')} · ${String(state.seed>>>0).slice(-6).padStart(6,'0')}</span>
  </div></div>`;
}

const TRAVELER_ART='<svg viewBox="0 0 32 40" aria-hidden="true"><path class="map-ship-exhaust" d="M12 28h8l-4 12z"/><path class="map-ship-hull" d="M16 2 23 20l7 10-10-3-4 5-4-5-10 3 7-10z"/><path class="map-ship-cockpit" d="m16 9 3 11h-6z"/></svg>';

/** Center the rendered marker, including chart margins; keep small charts fully visible. */
export function centerStarMapNode(view,node) {
  if(!view||!node)return;
  const frame=view.getBoundingClientRect(),marker=node.getBoundingClientRect();
  const left=view.scrollLeft+marker.left+marker.width/2-frame.left-view.clientLeft-view.clientWidth/2;
  const top=view.scrollTop+marker.top+marker.height/2-frame.top-view.clientTop-view.clientHeight/2;
  view.scrollLeft=Math.max(0,Math.min(view.scrollWidth-view.clientWidth,left));
  view.scrollTop=Math.max(0,Math.min(view.scrollHeight-view.clientHeight,top));
}

function travelerMarkup(map,{fromId,toId,progress=0}){
  const from=map.nodes.find(n=>n.id===fromId),to=map.nodes.find(n=>n.id===toId);
  if(!from||!to)return '';
  const p=Math.max(0,Math.min(1,Number(progress)||0));
  return `<span class="starmap-traveler" aria-hidden="true" data-from="${escape(fromId)}" data-to="${escape(toId)}" style="left:${from.x+(to.x-from.x)*p}%;top:${from.y+(to.y-from.y)*p}%">${TRAVELER_ART}</span>`;
}

/** Animate only the ship marker; the caller commits game state after resolution. */
export function animateMapHop(stage,map,fromId,toId,{duration=650,signal}={}) {
  const from=map?.nodes.find(n=>n.id===fromId),to=map?.nodes.find(n=>n.id===toId);
  if(!stage||stage.isConnected===false||!from||!to||signal?.aborted)return Promise.resolve(false);
  let ship=stage.querySelector('.starmap-traveler');
  if(!ship){stage.insertAdjacentHTML('beforeend',travelerMarkup(map,{fromId,toId}));ship=stage.querySelector('.starmap-traveler');}
  if(!ship)return Promise.resolve(false);
  stage.classList.add('is-traveling');
  const rect=stage.getBoundingClientRect(),angle=Math.atan2((to.y-from.y)*rect.height,(to.x-from.x)*rect.width)*180/Math.PI+90;
  ship.style.transform=`translate(-50%,-50%) rotate(${angle}deg)`;
  ship.style.left=`${from.x}%`;ship.style.top=`${from.y}%`;
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const length=reduced?Math.min(180,duration):Math.max(180,duration);
  return new Promise(resolve=>{
    let settled=false,animation=null,frame=null,start=null;
    const finish=arrived=>{
      if(settled)return;settled=true;
      signal?.removeEventListener('abort',abort);
      if(frame!==null)cancelAnimationFrame(frame);
      if(animation){animation.onfinish=null;animation.oncancel=null;animation.cancel();}
      if(arrived){ship.style.left=`${to.x}%`;ship.style.top=`${to.y}%`;}
      else {ship.remove();stage.classList.remove('is-traveling');}
      resolve(arrived);
    };
    const abort=()=>finish(false);signal?.addEventListener('abort',abort,{once:true});
    if(typeof ship.animate==='function'){
      animation=ship.animate([{left:`${from.x}%`,top:`${from.y}%`,opacity:.5},{left:`${to.x}%`,top:`${to.y}%`,opacity:1}],{duration:length,easing:'cubic-bezier(.35,0,.25,1)',fill:'forwards'});
      animation.onfinish=()=>finish(true);animation.oncancel=()=>finish(false);
    }else{
      const tick=time=>{
        if(stage.isConnected===false){finish(false);return;}
        start??=time;const p=Math.min(1,(time-start)/length),ease=p*p*(3-2*p);
        ship.style.left=`${from.x+(to.x-from.x)*ease}%`;ship.style.top=`${from.y+(to.y-from.y)*ease}%`;
        if(p>=1)finish(true);else frame=requestAnimationFrame(tick);
      };
      frame=requestAnimationFrame(tick);
    }
  });
}
export function renderMapLegend() {
  return `<div class="starmap-legend">${[['station','贸易港口'],['combat','敌对巡逻'],['salvage','残骸'],['anomaly','异常'],['gate','跃迁门']].map(([kind,label])=>`<span><i class="${kind}"></i>${label}</span>`).join('')}<span class="starmap-legend-route"><b></b>双向航道</span></div>`;
}
