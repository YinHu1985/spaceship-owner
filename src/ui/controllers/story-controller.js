import { createEventScope } from '../lifecycle.js';
import { renderStoryFrame } from '../views/story.js';

// A story owns the browser's top layer, leaving both the scene and any
// in-progress game dialog (including its draft, focus and scroll) in place.
export function createStoryController({document,window,getUI,map,battle,inventory,audio}) {
  const root=document.querySelector('#story-root');
  const events=createEventScope();
  let destroyed=false,session=null,timer=null;

  function stopTimer(){
    if(timer!==null)window.clearTimeout(timer);
    timer=null;
  }
  function finish(skipped){
    const {resume,focus,onEnd,choices}=session;
    session=null;
    events.clear();
    stopTimer();
    root.close();
    root.innerHTML='';
    root.classList.remove('is-typing');
    if(destroyed)return;
    if(focus?.isConnected&&document.activeElement!==focus)focus.focus({preventScroll:true});
    if(resume&&battle.isActive()&&getUI().screen==='game'&&!getUI().modal&&!document.hidden)battle.resume();
    onEnd?.({skipped,choices});
  }
  const current=()=>session.script.lines[session.index];
  const branching=line=>!!line.choices?.length;
  const next=(line,index)=>line.next===undefined?index+1:line.next;

  // One timer owns either the next character or the reading pause. Never run
  // an auto-advance while the page is hidden or while a choice is pending.
  function schedule(){
    stopTimer();
    if(document.hidden)return;
    if(session.typing)timer=window.setTimeout(type,32);
    else if(session.auto)timer=window.setTimeout(advance,Math.max(1500,session.chars.length*65));
  }
  function reveal(){
    session.typing=false;
    session.text.textContent=current().text;
    root.classList.remove('is-typing');
    schedule();
  }
  function type(){
    if(++session.position>=session.chars.length)return reveal();
    session.text.textContent+=session.chars[session.position-1];
    schedule();
  }
  function setAuto(enabled){
    const button=root.querySelector('[data-action="story-auto"]');
    button.disabled=branching(current());
    session.auto=enabled&&!button.disabled;
    button.setAttribute('aria-pressed',String(session.auto));
  }
  function show(index,instant=false){
    const {script}=session;
    if(index===null||!script.lines[index])return finish(false);
    session.index=index;
    root.innerHTML=renderStoryFrame(script,index);
    setAuto(session.auto);
    session.chars=Array.from(current().text);
    session.position=0;
    session.text=root.querySelector('.story-text');
    session.typing=!instant&&session.chars.length>1&&!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    root.classList.toggle('is-typing',session.typing);
    if(session.typing)session.text.textContent='';
    if(!root.open)root.showModal();
    root.querySelector('[data-action="story-next"]').focus({preventScroll:true});
    if(session.typing)type();else schedule();
  }
  function advance(){
    if(session.typing)return reveal();
    if(!branching(current()))show(next(current(),session.index));
  }
  function choose(index){
    const choice=current().choices?.[index];
    if(session.typing||!choice)return;
    session.choices.push({line:session.index,choice:index});
    show(choice.next);
  }
  function skip(){
    // Follow explicit jumps, but never choose for the player. A loop must
    // also be skippable even if it has no last line.
    const visited=new Set();
    let i=session.index;
    while(i!==null&&!visited.has(i)&&session.script.lines[i]){
      visited.add(i);
      const line=session.script.lines[i];
      if(branching(line)&&!line.optional){
        if(i!==session.index)return show(i,true);
        if(session.typing)reveal();
        return;
      }
      i=next(line,i);
    }
    finish(true);
  }
  function click(event){
    event.stopImmediatePropagation();
    if(!root.contains(event.target))return;
    const button=event.target.closest('[data-action]');
    if(button?.disabled)return;
    audio.play('click');
    switch(button?.dataset.action){
      case 'story-skip':return skip();
      case 'story-choice':return choose(Number(button.dataset.choice));
      case 'story-auto':
        setAuto(!session.auto);
        schedule();
        return;
      default:advance();
    }
  }
  function keydown(event){
    // Keep native Tab and keyboard activation of focused choice buttons.
    event.stopImmediatePropagation();
    if(event.key==='Escape'){event.preventDefault();if(!event.repeat)skip();return;}
    if(event.key==='Enter'||event.key===' '){
      if(event.repeat){event.preventDefault();return;}
      const button=event.target.closest?.('[data-action]');
      if(button&&button.dataset.action!=='story-next')return;
      event.preventDefault();
      return advance();
    }
    if(!session.typing&&branching(current())&&['ArrowUp','ArrowDown'].includes(event.key)){
      event.preventDefault();
      const choices=[...root.querySelectorAll('[data-action="story-choice"]')];
      const position=choices.indexOf(document.activeElement);
      const i=event.key==='ArrowDown'?position+1:position<0?choices.length-1:position-1;
      choices[(i+choices.length)%choices.length].focus();
    }
  }
  function play(script,onEnd){
    if(destroyed||session||!script?.lines?.length)return false;
    inventory.cancelDrag();
    map.stop('story');
    const resume=getUI().screen==='game'&&battle.isActive()&&!battle.getHud()?.paused;
    session={script,onEnd,choices:[],focus:document.activeElement,resume,auto:false};
    if(resume)battle.pause();
    events.listen(document,'click',click,true);
    events.listen(document,'keydown',keydown,true);
    events.listen(document,'visibilitychange',schedule);
    events.listen(root,'pointerdown',event=>event.stopPropagation());
    events.listen(root,'cancel',event=>{event.preventDefault();skip();});
    events.listen(window,'blur',()=>{session.resume=false;});
    show(0);
    return true;
  }
  return {play,isActive:()=>!!session,destroy(){destroyed=true;if(session)finish(true);}};
}
