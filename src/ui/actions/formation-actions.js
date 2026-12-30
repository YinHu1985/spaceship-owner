import {
  TACTICS, validPolicy, deployedShips, getBattleFormation, getManualEscortPolicy, setBattleFormation,
} from '../../fleet-formation.js';
import { deployEscortAt, getEscortInfo } from '../../fleet.js';
import { renderFormationEditor } from '../views/formation-editor.js';

// Capture on the button so taps and keyboard clicks still use the normal
// action router. On touch, leave the roster text available for scrolling.
function bindDrag(document,root,drop,rosterStatus) {
  if(!root)return;
  let drag=null,dragged=null;
  function cellAt(event) {
    const cell=document.elementFromPoint(event.clientX,event.clientY)?.closest('.formation-map [data-cell]');
    return drag.reserve&&cell?.dataset.member!==undefined?null:cell;
  }
  root.addEventListener('pointerdown',event=>{
    if(drag||event.button!==0)return;
    dragged=null;
    const source=event.target.closest('[data-member],.fleet-roster [data-action="fleet"]');
    if(!source)return;
    const roster=source.dataset.member===undefined;
    if(roster&&event.pointerType==='touch'&&!event.target.closest('.fleet-mini'))return;
    const status=roster?rosterStatus?.(source.dataset.shipId):'deployed';
    if(!status)return;
    source.setPointerCapture(event.pointerId);
    drag={source,roster,reserve:status==='reserve',id:event.pointerId,x:event.clientX,y:event.clientY};
  });
  root.addEventListener('pointermove',event=>{
    if(event.pointerId!==drag?.id)return;
    const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
    if(!drag.piece){
      if(Math.hypot(dx,dy)<5)return;
      if(drag.roster){
        drag.piece=drag.source.querySelector('.fleet-mini').cloneNode(true);
        Object.assign(drag.piece.style,{position:'fixed',pointerEvents:'none',width:'64px',height:'64px',
          left:drag.x-32+'px',top:drag.y-32+'px',zIndex:'9999'});
        root.append(drag.piece);
      }else drag.piece=drag.source.querySelector('.formation-piece');
    }
    drag.piece.style.transform=`translate(${dx}px,${dy}px)`;
    drag.target?.classList.remove('drop-here');
    drag.target=cellAt(event);
    drag.target?.classList.add('drop-here');
  });
  function end(event) {
    if(event.pointerId!==drag?.id)return;
    const {target,source,piece,roster}=drag;
    const destination=event.type==='pointerup'&&piece&&cellAt(event);
    drag=null;
    if(!piece)return;
    if(roster)piece.remove();
    else piece.style.transform='';
    target?.classList.remove('drop-here');
    dragged=source;
    if(destination&&destination!==source)drop(source.dataset.shipId,Number(destination.dataset.cell));
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture'])root.addEventListener(type,end);
  root.addEventListener('click',event=>{
    if(event.detail&&dragged?.contains(event.target))event.stopPropagation();
  });
}

export function createFormationController({getState,getUI,dialogs,host,act,render,document}) {
  let ships,orders,selected,policy;
  function onFleetPage() {
    const ui=getUI();
    return ui.screen==='game'&&ui.page==='fleet'&&!ui.modal&&!ui.fleetOffer&&!getState().encounter;
  }
  const briefing=()=>getState().encounter?.phase==='preparation'&&getUI().modal==='formation-modal';
  function read() {
    const state=getState(),id=getUI().shipId;
    ships=deployedShips(state);
    orders=getBattleFormation(state).map((o,i)=>({...o,shipId:ships[i].id}));
    policy=getManualEscortPolicy(state);
    selected=ships.findIndex(ship=>ship.id===id);
    if(selected<0&&(state.encounter||!state.fleet.ships.some(entry=>entry.ship.id===id)))selected=0;
  }
  // Only the briefing owns a draft. On the fleet page a roster action may
  // have changed the lineup or its order since the previous click.
  function editing() {
    if(!onFleetPage())return briefing()&&!!orders;
    read();
    return true;
  }
  function show(focus,revealPolicy=false) {
    const selector=focus||`[data-member="${selected}"]`;
    if(onFleetPage()){
      const state=getState();
      const changed=policy!==getManualEscortPolicy(state)||getBattleFormation(state).some((old,i)=>
        old.cell!==orders[i].cell||old.tactic!==orders[i].tactic||old.abilityMode!==orders[i].abilityMode);
      if(changed&&!act(setBattleFormation(state,orders,policy),{quiet:true}))return;
      if(selected>=0)getUI().shipId=ships[selected].id;
      render();
      document.querySelector('.page-fleet '+selector)?.focus({preventScroll:true});
      return;
    }
    const scrollTop=focus?document.querySelector('.formation-modal')?.scrollTop||0:0;
    host.show(renderFormationEditor(ships,orders,selected,policy),'formation-modal');
    const modal=document.querySelector('.formation-modal');
    if(!modal)return;
    modal.scrollTop=revealPolicy?modal.scrollHeight:scrollTop;
    bindDrag(document,modal.querySelector('.formation-map'),drop);
    modal.querySelector(selector)?.focus({preventScroll:true});
  }
  function move(id,cell) {
    if(!Number.isInteger(cell)||cell<0||cell>=9)return;
    const index=ships.findIndex(ship=>ship.id===id);
    const other=orders.find(o=>o.cell===cell);
    if(index<0){
      if(other||!onFleetPage()||!act(deployEscortAt(getState(),id,cell),{quiet:true}))return;
      getUI().shipId=id;
      read();
    }else{
      if(other)other.cell=orders[index].cell;
      orders[index].cell=cell;
      selected=index;
    }
    show();
  }
  function drop(id,cell) {
    if(editing())move(id,cell);
  }
  function bind() {
    if(!onFleetPage())return;
    bindDrag(document,document.querySelector('.page-fleet'),drop,id=>{
      const state=getState();
      if(state.ship.id===id||state.fleet.wingIds.includes(id))return 'deployed';
      return getEscortInfo(state,id).ok?'reserve':null;
    });
  }
  const actions={
    'fleet-tactics'() {
      if(getUI().modal!=='encounter-modal'||getState().encounter?.phase!=='preparation')return;
      read();
      show();
    },
    'formation-cell'({dataset}) {
      if(!editing())return;
      const cell=Number(dataset.cell),index=orders.findIndex(o=>o.cell===cell);
      if(index<0)return move(ships[selected]?.id||getUI().shipId,cell);
      selected=index;
      show();
    },
    'formation-tactic'({dataset:{tactic}}) {
      if(!editing()||selected<0||!Object.hasOwn(TACTICS,tactic))return;
      orders[selected].tactic=tactic;
      show(`[data-tactic="${tactic}"]`);
    },
    'formation-mode'({dataset:{mode}}) {
      if(!editing()||selected<=0||!['auto','manual'].includes(mode))return;
      orders[selected].abilityMode=mode;
      show(`[data-mode="${mode}"]`);
    },
    'formation-policy'({dataset}) {
      if(!editing()||!validPolicy(dataset.policy))return;
      policy=dataset.policy;
      show(`[data-policy="${policy}"]`,true);
    },
    'formation-guard'() {
      if(!editing()||orders.length<2)return;
      const guardian=ships.findIndex((ship,i)=>i&&ship.hullType==='guardian');
      selected=guardian>0?guardian:selected>0?selected:1;
      let rear=orders.length===2?4:3;
      orders.forEach((order,i)=>{
        order.cell=i===selected?1:rear++;
        order.tactic=i===selected?'guard':i&&['arsenal','carrier'].includes(ships[i].hullType)?'hold':'free';
      });
      show(onFleetPage()?'[data-action="formation-guard"]':undefined);
    },
    'formation-free'() {
      if(!editing())return;
      for(const order of orders)order.tactic='free';
      show('[data-action="formation-free"]');
    },
    'formation-save'() {
      if(!briefing()||!orders||!act(setBattleFormation(getState(),orders,policy)))return;
      dialogs.requestClose();
    },
  };
  return {actions,bind};
}
