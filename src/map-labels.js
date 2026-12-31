/** Screen-space annotation selection. Camera magnification never edits display preferences. */
const NODE_SELECTOR='[data-node],[data-sector-select]';
const FIELDS=['label','marker','difficulty','secondary'];
const DATA_KEYS={label:'mapLabelVisible',marker:'mapMarkerVisible',difficulty:'mapDifficultyVisible',secondary:'mapSecondaryVisible'};
const finite=(value,fallback=0)=>Number.isFinite(Number(value))?Number(value):fallback;
const compareIds=(a,b)=>String(a.id)<String(b.id)?-1:String(a.id)>String(b.id)?1:0;

function settings(options={}) {
  return {zoom:Math.max(.01,finite(options.zoom,1)),kind:options.kind==='sectors'?'sectors':'local',names:['none','focus','all'].includes(options.names)?options.names:'focus',markers:options.markers!==false,difficulty:options.difficulty===true,regions:options.regions===true};
}
function candidates(item,options) {
  const focus=!!(item.focused||item.selected||item.current),important=!!item.important;
  return {
    label:options.names!=='none'&&(focus||(options.names==='all'&&(item.exploration||options.zoom>=(important?.65:.95)))),
    marker:options.markers&&(focus||options.zoom>=(important?.45:.85)),
    difficulty:options.difficulty&&(focus||options.zoom>=(important?.85:1.1)),
    secondary:focus&&options.names!=='none'&&options.zoom>=1,
  };
}
function priority(item) {
  return (item.focused?500:item.selected?400:item.current?300:item.important?200:100)+finite(item.priority);
}
function box(value,fallback) {
  if(value&&Number.isFinite(value.x??value.left)&&Number.isFinite(value.y??value.top)&&value.width>0&&value.height>0){
    return{x:value.x??value.left,y:value.y??value.top,width:value.width,height:value.height};
  }
  return fallback;
}
function overlaps(a,b,gap=3) {
  return a.x<b.x+b.width+gap&&a.x+a.width+gap>b.x&&a.y<b.y+b.height+gap&&a.y+a.height+gap>b.y;
}

/**
 * Items contain screen coordinates and measured annotation rectangles. Returned flags are
 * transient: labels/markers reappear when there is space, without changing user options.
 */
export function planMapLabels(items=[],options={}) {
  const prefs=settings(options),ordered=[...items].sort((a,b)=>priority(b)-priority(a)||compareIds(a,b));
  const occupied=[],plans=new Map();
  const bodies=items.map(item=>({id:item.id,box:box(item.bodyBox,{x:finite(item.x)-6,y:finite(item.y)-6,width:12,height:12})}));
  // In exploration mode a name should yield to a nearby scan, even if that
  // star's name would have been laid out first.
  if(prefs.markers)for(const item of items){
    if(item.exploration)for(const rect of item.signalBoxes||[])if(rect)bodies.push({id:item.id,box:rect});
  }
  for(const item of ordered){
    const x=finite(item.x),y=finite(item.y),allowed=candidates(item,prefs),focus=!!(item.focused||item.selected||item.current);
    const labelBox=box(item.labelBox,{x:x+20,y:y-10,width:100,height:allowed.secondary?35:20});
    const markerBox=box(item.markerBox,{x:x+10,y:y-23,width:22,height:22});
    const difficultyBox=box(item.difficultyBox,{x:x+10,y:y+8,width:20,height:20});
    const plan={id:item.id,label:false,marker:false,difficulty:false,secondary:false};
    // A focus label may cover nearby bodies, but two visible labels never cover each other.
    const labelFree=!occupied.some(rect=>overlaps(labelBox,rect))&&(focus||!bodies.some(body=>body.id!==item.id&&overlaps(labelBox,body.box,2)));
    if(allowed.label&&labelFree){plan.label=true;plan.secondary=allowed.secondary;occupied.push(labelBox);}
    if(item.signalBoxes){
      // Each signal competes only with other nodes. Never discard the whole
      // set because one small survey marker collides with a neighbour.
      const visible=item.signalBoxes.map((rect,index)=>!!(prefs.markers&&rect&&
        (focus||item.pinnedSignals?.[index]||!occupied.some(other=>overlaps(rect,other,1)))));
      plan.signals=visible;
      plan.marker=visible.some(Boolean);
      occupied.push(...item.signalBoxes.filter((_,i)=>visible[i]));
    }else if(allowed.marker&&!occupied.some(rect=>overlaps(markerBox,rect,2))){
      plan.marker=true;occupied.push(markerBox);
    }
    if(allowed.difficulty&&!occupied.some(rect=>overlaps(difficultyBox,rect,2))){plan.difficulty=true;occupied.push(difficultyBox);}
    plans.set(item.id,plan);
  }
  return {nodes:items.map(item=>plans.get(item.id)),regions:prefs.regions&&prefs.zoom>=.85};
}

function writeFlag(element,key,value) {
  const next=String(!!value);if(element.dataset[key]!==next)element.dataset[key]=next;
}
function rectOf(element) {
  if(!element)return null;
  const rect=element.getBoundingClientRect();return rect.width>0&&rect.height>0?{x:rect.left,y:rect.top,width:rect.width,height:rect.height}:null;
}

// Clamping a right-hand label at the edge of a small viewport can move
// it back over its fleet. Try the other sides of the entire group first.
function fitLabel(label,bounds,obstacles) {
  const {left,top,right,bottom}=bounds,{width,height}=label;
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
  const x=clamp(label.x,left,right-width),y=clamp(label.y,top,bottom-height);
  const fallback={x,y,width,height};
  if(!obstacles.some(rect=>overlaps(fallback,rect)))return fallback;
  const minX=Math.min(...obstacles.map(r=>r.x)),minY=Math.min(...obstacles.map(r=>r.y));
  const maxX=Math.max(...obstacles.map(r=>r.x+r.width)),maxY=Math.max(...obstacles.map(r=>r.y+r.height));
  const cx=clamp((minX+maxX-width)/2,left,right-width);
  const cy=clamp((minY+maxY-height)/2,top,bottom-height);
  const sides=[[cx,maxY+4],[cx,minY-height-4],[maxX+4,cy],[minX-width-4,cy]];
  const free=sides.find(([sx,sy])=>sx>=left&&sx+width<=right&&sy>=top&&sy+height<=bottom);
  return free?{x:free[0],y:free[1],width,height}:fallback;
}

/** Refresh on camera/display changes and deliberate focus; there is no animation loop. */
export function createMapAnnotations(stage,{kind='local'}={}) {
  if(!stage?.querySelectorAll||typeof stage.addEventListener!=='function')return {refresh:()=>{},destroy:()=>{}};
  const records=[...stage.querySelectorAll(NODE_SELECTOR)].map(node=>({
    node,id:node.dataset.node??node.dataset.sectorSelect,
    label:node.querySelector('.starmap-label,.sector-map-node-label'),
    marker:node.querySelector('.sector-map-node-code'),
    signals:kind==='local'?Array.from(node.querySelectorAll?.('[data-chart-signal]')||[]):null,
    warning:node.querySelector('.starmap-occupation'),
    difficulty:node.querySelector('.starmap-level,.sector-map-difficulty'),
    body:node.querySelector('.starmap-body,.sector-region-art'),
  }));
  let destroyed=false,hovered=null,focused=null,lastZoom=1,hitGeometry=[];
  const listeners=[];
  const identify=target=>target?.closest?.(NODE_SELECTOR)?.dataset.node??target?.closest?.(NODE_SELECTOR)?.dataset.sectorSelect??null;
  const flags=record=>({id:record.id,
    exploration:record.node.dataset.explored!==undefined,priority:record.node.dataset.explored==='true'?30:0,
    focused:record.id===hovered||record.id===focused,selected:record.node.classList.contains('selected'),current:record.node.classList.contains('current'),important:kind==='sectors'?record.node.classList.contains('visited'):['station','gate','final-boss','investigation-site'].some(name=>record.node.classList.contains(name))});
  const refresh=({zoom}={})=>{
    if(destroyed)return;
    const computed=stage.ownerDocument?.defaultView?.getComputedStyle?.(stage);
    lastZoom=finite(zoom,finite(computed?.getPropertyValue('--map-zoom'),lastZoom))||1;
    const prefs=settings({kind,zoom:lastZoom,names:stage.dataset.mapNames,markers:stage.dataset.mapMarkers!=='false',difficulty:stage.dataset.mapDifficulty==='true',regions:stage.dataset.mapRegions==='true'});
    const subjects=records.map(record=>({...record,...flags(record)}));
    // Sector captions change height. System subtitles sit outside the name box.
    for(const subject of subjects){
      writeFlag(subject.node,'mapHovered',subject.id===hovered);
      writeFlag(subject.node,'mapSecondaryVisible',candidates(subject,prefs).secondary);
      if(subject.label)subject.label.style.translate='0px 0px';
    }
    const chart=stage.getBoundingClientRect(),viewport=stage.closest('[data-map-viewport]')?.getBoundingClientRect();
    const items=subjects.map(subject=>{
      const rect=subject.node.getBoundingClientRect(),bodyRect=rectOf(subject.body),x=rect.left+rect.width/2,y=rect.top+rect.height/2;
      const scale=subject.exploration ? .33 : .55;
      const width=Math.min(30,Math.max(10,(bodyRect?.width||12)*scale)),height=Math.min(30,Math.max(10,(bodyRect?.height||12)*scale));
      const bodyBox={x:x-width/2,y:y-height/2,width,height};
      const signalBoxes=subject.signals?.map(rectOf),difficultyBox=rectOf(subject.difficulty);
      const pinnedSignals=subject.signals?.map(el=>el.dataset.chartSignal==='target' ||
        (subject.exploration && ['landmark','survey','resource','rift'].includes(el.dataset.chartSignal)));
      let labelBox=rectOf(subject.label),labelTranslate='0px 0px';
      if(labelBox){
        const inView=viewport&&x>=viewport.left&&x<=viewport.right&&y>=viewport.top&&y<=viewport.bottom;
        // System names are chart-anchored, just like signal icons. Never push
        // a name across its star just because it was selected near an edge.
        const keepVisible=kind==='sectors'&&inView&&(subject.focused||subject.selected||subject.current);
        const left=Math.max(chart.left,keepVisible?viewport.left:chart.left)+4,top=Math.max(chart.top,keepVisible?viewport.top:chart.top)+4;
        const right=Math.min(chart.right,keepVisible?viewport.right:chart.right)-4,bottom=Math.min(chart.bottom,keepVisible?viewport.bottom:chart.bottom)-4;
        const obstacles=prefs.markers&&signalBoxes?[bodyBox,...signalBoxes,rectOf(subject.warning),difficultyBox].filter(Boolean):[];
        const placed=fitLabel(labelBox,{left,top,right,bottom},obstacles);
        labelTranslate=`${placed.x-labelBox.x}px ${placed.y-labelBox.y}px`;labelBox=placed;
      }
      return {...subject,x,y,labelTranslate,hitBox:{x:rect.left-chart.left,y:rect.top-chart.top,width:rect.width,height:rect.height},
        bodyBox,labelBox,markerBox:rectOf(subject.marker),signalBoxes,pinnedSignals,difficultyBox};
    });
    hitGeometry=items.map(({id,hitBox})=>({id,...hitBox}));
    const plan=planMapLabels(items,prefs);
    for(let i=0;i<subjects.length;i++){
      for(const key of FIELDS)writeFlag(subjects[i].node,DATA_KEYS[key],plan.nodes[i][key]);
      subjects[i].signals?.forEach((element,index)=>writeFlag(element,'signalVisible',plan.nodes[i].signals[index]));
      writeFlag(subjects[i].node,'mapHovered',subjects[i].id===hovered);
      if(subjects[i].label)subjects[i].label.style.translate=items[i].labelTranslate;
    }
    writeFlag(stage,'mapRegionsVisible',plan.regions);
    return plan;
  };
  const on=(type,handler)=>{stage.addEventListener(type,handler);listeners.push([type,handler]);};
  const hover=event=>{
    if(event.pointerType==='touch')return;
    const chart=stage.getBoundingClientRect(),x=event.clientX-chart.left,y=event.clientY-chart.top;
    const hits=hitGeometry.filter(item=>x>=item.x&&x<=item.x+item.width&&y>=item.y&&y<=item.y+item.height);
    hits.sort((a,b)=>Math.hypot(x-a.x-a.width/2,y-a.y-a.height/2)-Math.hypot(x-b.x-b.width/2,y-b.y-b.height/2)||compareIds(a,b));
    const id=hits[0]?.id??null;if(id!==hovered){hovered=id;refresh();}
  };
  on('pointerover',hover);on('pointermove',hover);
  on('pointerleave',()=>{if(hovered!==null){hovered=null;refresh();}});
  on('focusin',event=>{focused=identify(event.target);refresh();});
  on('focusout',event=>{focused=identify(event.relatedTarget);refresh();});
  return {refresh,destroy(){destroyed=true;for(const [type,handler]of listeners)stage.removeEventListener(type,handler);}};
}
