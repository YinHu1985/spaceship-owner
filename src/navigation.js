import { findRoute } from './routes.js';
import { getCurrentInstance } from './instances.js';
export { findRoute } from './routes.js';

function wait(milliseconds,signal){
  if(signal.aborted)return Promise.resolve(false);
  if(milliseconds<=0)return Promise.resolve(true);
  return new Promise(resolve=>{
    const finish=value=>{clearTimeout(timer);signal.removeEventListener('abort',abort);resolve(value);};
    const abort=()=>finish(false),timer=setTimeout(()=>finish(true),Math.max(0,milliseconds));
    signal.addEventListener('abort',abort,{once:true});
  });
}

/** Each committed hop uses the existing game rules once, after its visible animation. */
export function createRouteNavigator({getState,animateStep,moveStep,beforeStep=()=>null,onChange=()=>{},onStop=()=>{},delay=180}={}) {
  let run=null,destroyed=false;
  const snapshot=()=>run?{
    active:true,destinationId:run.destinationId,routeIds:[...run.routeIds],completed:run.completed,total:run.routeIds.length-1,
    hopping:run.hopping,cancelRequested:run.cancelRequested,fromId:run.fromId,toId:run.toId,
  }:{active:false,destinationId:null,routeIds:[],completed:0,total:0,hopping:false,cancelRequested:false,fromId:null,toId:null};
  const emit=()=>onChange(snapshot());
  function stop(current,reason,result){
    if(run!==current)return;
    const final={...snapshot(),active:false,hopping:false,reason,result};
    run=null;current.controller.abort();emit();onStop(final);current.resolve(final);
  }
  function interruption(state,result){
    if(state.encounter)return 'encounter';
    if(result?.campaignNotice)return 'campaign-notice';
    if(state.pendingLoot?.length||result?.loot?.length)return 'loot';
    if(getCurrentInstance(state)?.closed)return 'instance-closed';
    if(Object.entries(result?.income||{}).some(([key,value])=>key!=='fuel'&&Number(value)>0))return 'income';
    return null;
  }
  function consistent(current){
    const state=getState();
    return state===current.state&&state.map===current.map&&state.map.currentId===current.fromId;
  }
  async function advance(current){
    try{
      for(let step=1;step<current.routeIds.length&&run===current;step++){
        current.fromId=current.routeIds[step-1];current.toId=current.routeIds[step];
        if(!consistent(current)){stop(current,'state-changed');return;}
        if(current.cancelRequested){stop(current,current.cancelReason);return;}
        const state=getState();
        const blocked=interruption(state);
        if(blocked){stop(current,blocked);return;}
        const warning=beforeStep({state,fromId:current.fromId,toId:current.toId,step,routeIds:[...current.routeIds]});
        if(warning){stop(current,warning.reason||'warning',warning);return;}
        current.hopping=true;emit();
        const animated=await animateStep({fromId:current.fromId,toId:current.toId,map:current.map,signal:current.controller.signal});
        if(run!==current)return;
        if(animated===false||current.controller.signal.aborted){stop(current,'interrupted');return;}
        if(!consistent(current)){stop(current,'state-changed');return;}
        const result=moveStep(current.toId);
        if(run!==current)return;
        if(!result?.ok){stop(current,'failed',result);return;}
        current.completed=step;current.hopping=false;
        const pause=interruption(getState(),result);
        if(pause||current.cancelRequested||step===current.routeIds.length-1){stop(current,pause||(current.cancelRequested?current.cancelReason:'arrived'),result);return;}
        emit();
        await wait(delay,current.controller.signal);
      }
    }catch(error){stop(current,'error',{ok:false,error});}
  }
  function start(destinationId){
    if(destroyed)return {ok:false,reason:'destroyed'};
    if(run)return {ok:false,reason:'busy'};
    const state=getState();
    const blocked=interruption(state);
    if(blocked)return {ok:false,reason:blocked};
    const routeIds=findRoute(state.map,destinationId);
    if(!routeIds)return {ok:false,reason:'unreachable'};
    if(routeIds.length<2)return {ok:false,reason:'current'};
    let resolve;const finished=new Promise(done=>{resolve=done;});
    const current={state,map:state.map,destinationId,routeIds,completed:0,hopping:false,cancelRequested:false,cancelReason:'cancelled',fromId:routeIds[0],toId:routeIds[1],controller:new AbortController(),resolve};
    run=current;void advance(current);
    return {ok:true,finished};
  }
  function cancel(reason='cancelled',{abortCurrent=false}={}){
    if(!run)return false;
    const current=run;current.cancelRequested=true;current.cancelReason=reason;
    if(abortCurrent||!current.hopping)stop(current,reason);else emit();
    return true;
  }
  function destroy(){destroyed=true;cancel('destroyed',{abortCurrent:true});}
  return {start,cancel,snapshot,isActive:()=>!!run,destroy};
}
