import { isLocationServiceAvailable } from '../../campaign-pressure.js';
import { isReadonlyChart } from '../chart-mode.js';
import { currentNode } from '../view-helpers.js';
import { tutorialScript } from '../views/tutorial.js';

// A route preview, an intermediate hop and an actual stop have different
// controls. Only explain actions that the player can take on this screen.
function sceneTopics(state,ui) {
  const node=currentNode(state);
  if(ui.modal==='encounter-modal'&&state.encounter?.phase==='preparation'){
    const encounter=state.encounter;
    const place=encounter.occupation?'occupation':
      node.type==='combat'&&!encounter.finalBoss&&!encounter.investigation?'combat':null;
    return [place,'battleBefore'].filter(Boolean);
  }
  if(ui.modal==='loot-modal')return ['loot'];
  if(ui.modal==='contract-modal')return [node.type==='gate'?'gateBounty':'contracts'];
  if(ui.modal||ui.page==='battle')return [];
  if(ui.page==='commercial')return [ui.facility||'port'];
  if(ui.page==='map'){
    if(ui.mapView==='sectors')return ['sectors'];
    if(isReadonlyChart(state,ui)||state.encounter)return [];
    const topics=['map'];
    if(isLocationServiceAvailable(state)&&
      (['salvage','anomaly','gate'].includes(node.type)||(node.type==='station'&&state.day>1)))topics.push(node.type);
    return topics;
  }
  return ['trade','hangar','fleet','upgrade','refit'].includes(ui.page)?[ui.page]:[];
}

const flag=topic=>'tutorial:'+topic;

// Tutorial progress travels with the voyage, while the opt-out is a local
// preference. Declined or pre-empted playback must not consume a first visit.
export function createTutorialController({getState,getUI,story,map,battle,persist}) {
  let scheduled=false,destroyed=false;
  function play(topics,{intro,context,onEnd}={}) {
    if(destroyed||story.isActive()||getUI().screen!=='game'||battle.isActive()||map.isActive())return false;
    const state=getState(),flags=state.campaign.storyFlags;
    const lessons=[];
    if(getUI().tutorials){
      for(const topic of topics){
        if(flags[flag(topic)])continue;
        const script=tutorialScript(state,topic,context);
        if(script)lessons.push({topic,script});
      }
    }
    const first=intro||lessons[0]?.script;
    if(!first)return false;
    // An introduction or briefing and the related lesson share one Skip action.
    const lines=[...(intro?.lines||[])];
    for(const {script} of lessons){
      lines.push(...script.lines.map(line=>({title:script.title,source:script.source,...line})));
    }
    if(!story.play({...first,lines},onEnd))return false;
    if(lessons.length){
      for(const {topic} of lessons)flags[flag(topic)]=true;
      persist();
    }
    return true;
  }
  function schedule(){
    if(scheduled||destroyed||!getUI().tutorials||getUI().screen!=='game')return;
    scheduled=true;
    // Navigation can open an event after drawing a facility. Likewise a
    // settlement can replace the loot dialog in the same turn. Inspect only
    // the final surface and never replace an unresolved decision.
    queueMicrotask(()=>{
      scheduled=false;
      if(destroyed||getUI().screen!=='game'||map.isActive()||battle.isActive()||story.isActive())return;
      const topics=sceneTopics(getState(),getUI());
      if(topics.length)play(topics);
    });
  }
  return {
    schedule,
    playIntro:intro=>play(['port'],{intro}),
    invasion:onEnd=>play(['invasion'],{onEnd}),
    afterBattle:(topic,context)=>play([topic],{context}),
    destroy(){destroyed=true;},
  };
}
