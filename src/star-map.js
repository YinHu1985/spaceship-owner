import { icon } from './art.js';
import { getLocationInfo } from './campaign.js';
import { getCelestialBody, renderCelestialBody } from './celestial-art.js';

const LABELS={station:'贸易空间站',combat:'敌对巡逻',salvage:'残骸打捞',anomaly:'异常信号',gate:'跨区跃迁'};
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const overlaps=(a,b)=>Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));

/** Pick label sides by available space, instead of stacking every name underneath. */
function labelSides(nodes,currentId,selectedId,width,height) {
  const boxes=[],result=new Map();
  const order=[...nodes].sort((a,b)=>(b.id===currentId?5:b.id===selectedId?4:b.type==='station'?3:0)-(a.id===currentId?5:a.id===selectedId?4:a.type==='station'?3:0));
  for(const n of order) {
    const x=n.x*width/100,y=n.y*height/100,w=110,h=34,offset=32;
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
  // Most background stars trace a distant stellar band; they never rival selectable suns.
  return Array.from({length:460},(_,i)=>{
    const x=rand()*1100-50,band=540-x*.46+Math.sin(x/150)*38;
    const y=i<180?rand()*700:band+(rand()+rand()+rand()-1.5)*150;
    const bright=i%47===0,r=bright?.9+rand()*.3:.3+rand()*.5;
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="${rand()>.7?'#b2bfce':'#dddcd4'}" opacity="${(bright?.45:.1+rand()*.24).toFixed(2)}"/>`;
  }).join('');
}
let backgroundSequence=0;
function interstellarBackground(seed){
  const id=`starfield-${++backgroundSequence}`;
  return `<svg class="starmap-stars" viewBox="0 0 1000 700" preserveAspectRatio="none" aria-hidden="true"><defs>
    <radialGradient id="${id}-haze"><stop stop-color="#a1a9b5" stop-opacity=".11"/><stop offset=".45" stop-color="#748a9e" stop-opacity=".055"/><stop offset="1" stop-color="#536577" stop-opacity="0"/></radialGradient>
    <radialGradient id="${id}-warm"><stop stop-color="#a49d8e" stop-opacity=".09"/><stop offset=".4" stop-color="#9696a0" stop-opacity=".045"/><stop offset="1" stop-color="#61748b" stop-opacity="0"/></radialGradient>
    <radialGradient id="${id}-dust"><stop stop-color="#02050a" stop-opacity=".62"/><stop offset=".4" stop-color="#02050a" stop-opacity=".38"/><stop offset=".72" stop-color="#02050a" stop-opacity=".14"/><stop offset="1" stop-color="#02050a" stop-opacity="0"/></radialGradient>
    </defs>
    <g transform="rotate(-25 500 350)"><ellipse cx="475" cy="350" rx="730" ry="165" fill="url(#${id}-haze)"/><ellipse cx="250" cy="340" rx="270" ry="100" fill="url(#${id}-warm)"/><ellipse cx="610" cy="360" rx="265" ry="105" fill="url(#${id}-haze)"/><ellipse cx="825" cy="320" rx="230" ry="90" fill="url(#${id}-warm)"/></g>
    ${stars(seed)}
    <g fill="url(#${id}-dust)"><ellipse cx="180" cy="493" rx="210" ry="32" transform="rotate(-29 180 493)"/><ellipse cx="390" cy="425" rx="168" ry="29" transform="rotate(-12 390 425)"/><ellipse cx="588" cy="327" rx="197" ry="40" transform="rotate(-31 588 327)"/><ellipse cx="795" cy="231" rx="178" ry="28" transform="rotate(-36 795 231)"/><ellipse cx="289" cy="536" rx="165" ry="40" transform="rotate(-57 289 536)" opacity=".55"/></g>
  </svg>`;
}
const MARKER_ICONS={station:'home',combat:'target',salvage:'scrap',anomaly:'scan',gate:'map'};

/** Functional overlays are independent of the astronomical appearance and remain optional. */
export function renderStarMap(state,selectedId=state.map.currentId,options={}) {
  const {routeIds=[],travel=null,names='focus',markers=true,difficulty=false,routes:showRoutes=true,regions=false}=options;
  const map=state.map,currentId=map.currentId,selected=map.nodes.some(n=>n.id===selectedId)?selectedId:currentId;
  const expanded=map.nodes.length>16,chartWidth=Math.max(950,Math.ceil(Math.sqrt(map.nodes.length)*135)),chartHeight=Math.round(chartWidth*.72);
  const neighbors=new Set(map.edges.flatMap(([a,b])=>a===currentId?[b]:b===currentId?[a]:[]));
  const byId=new Map(map.nodes.map(n=>[n.id,n])),sides=labelSides(map.nodes,currentId,selected,chartWidth,chartHeight);
  const regionLabels=(map.regions||[]).filter(r=>r.id!=='inner');
  const planned=new Set(routeIds.slice(1).map((id,index)=>[routeIds[index],id].sort().join('\0')));
  const routes=map.edges.map(([a,b])=>{
    const start=byId.get(a),end=byId.get(b);if(!start||!end)return '';
    const active=a===currentId||b===currentId,chosen=planned.size?planned.has([a,b].sort().join('\0')):active&&(a===selected||b===selected)&&selected!==currentId,visited=start.visited&&end.visited;
    return `<line class="starmap-route ${active?'reachable':''} ${chosen?'chosen':''} ${visited?'travelled':''}" x1="${start.x}" y1="${start.y}" x2="${end.x}" y2="${end.y}"/>`;
  }).join('');
  return `<div class="starmap-frame"><div class="starmap-backdrop" aria-hidden="true"><div class="starmap-nebula nebula-teal"></div><div class="starmap-nebula nebula-violet"></div><div class="starmap-dust"></div>${interstellarBackground(`${state.seed}:${state.sector}`)}</div>
    <div class="starmap-viewport${expanded?' expanded-map':''}" data-map-viewport="local" aria-label="星系地图视窗"><div class="map-surface" data-map-surface><div class="star-map-stage${expanded?' dense-map':''}${travel?' is-traveling':''}" id="galaxy" data-map-stage data-map-width="${chartWidth}" data-map-height="${chartHeight}" data-map-names="${['focus','all','none'].includes(names)?names:'focus'}" data-map-markers="${!!markers}" data-map-difficulty="${!!difficulty}" data-map-routes="${!!showRoutes}" data-map-regions="${!!regions}" style="width:${chartWidth}px;height:${chartHeight}px" role="group" aria-label="自由航行星图，所有航道均可双向往返">
    ${regionLabels.map(r=>`<span class="starmap-region" style="left:${r.x}%;top:${r.y}%">${escape(r.name)}</span>`).join('')}
    <svg class="starmap-routes" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${routes}</svg>
    ${map.nodes.map(n=>{
      const level=getLocationInfo(state,n).difficulty,body=getCelestialBody(state,n);
      const current=n.id===currentId,reachable=neighbors.has(n.id),active=n.id===selected;
      const label=`${n.name}，${body.name}，${n.finalBoss?'最终目标':LABELS[n.type]}，难度 ${level}${current?'，当前位置':reachable?'，可直接抵达':''}`;
      return `<button class="starmap-node ${n.type}${n.finalBoss?' final-boss':''}${current?' current':''}${active?' selected':''}${reachable?' reachable':''}${n.visited?' visited':''}" style="left:${n.x}%;top:${n.y}%;--node-difficulty:${level};--body-color:${body.color}" data-node="${escape(n.id)}" data-celestial-type="${body.type}" data-label="${sides.get(n.id)}" data-mobile-label="${sides.get(n.id)}" aria-pressed="${active}" aria-label="${escape(label)}" title="${escape(label)}">
        <span class="starmap-body">${renderCelestialBody(state,n,{instance:`map-${n.id}`})}</span><span class="map-node-hud"><span class="starmap-selection" aria-hidden="true"></span>
        <span class="starmap-marker" aria-hidden="true">${icon(n.finalBoss?'target':MARKER_ICONS[n.type],14)}</span>
        <span class="starmap-label"><strong>${escape(n.name)}</strong><small>${escape(body.name)}</small></span>
        <span class="starmap-level" aria-hidden="true">${level}</span>${current?'<span class="starmap-player-pip" aria-hidden="true"></span>':''}</span>
      </button>`;
    }).join('')}
    ${travel?travelerMarkup(map,travel):''}
    <span class="starmap-coordinate">NAV / ${String(state.sector||1).padStart(2,'0')} · ${String(state.seed>>>0).slice(-6).padStart(6,'0')}</span>
  </div></div></div></div>`;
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
  return `<div class="starmap-legend" data-map-legend>${[['station','港口'],['combat','巡逻'],['salvage','残骸'],['anomaly','异常'],['gate','星门']].map(([kind,label])=>`<span>${icon(MARKER_ICONS[kind],12)}${label}</span>`).join('')}<span class="starmap-legend-route"><b></b>双向航道</span></div>`;
}
