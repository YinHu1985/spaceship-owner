import test from 'node:test';
import assert from 'node:assert/strict';
import {createStoryController} from '../src/ui/controllers/story-controller.js';

function fixture({motion=false,combat=false,paused=false}={}){
  const listeners=new Set(),timers=new Map(),calls=[];
  function surface(){
    return {
      addEventListener(type,listener){listeners.add({target:this,type,listener});},
      removeEventListener(type,listener){
        for(const row of listeners)if(row.target===this&&row.type===type&&row.listener===listener)listeners.delete(row);
      },
      emit(type,event={}){
        for(const row of [...listeners])if(row.target===this&&row.type===type)
          row.listener({stopImmediatePropagation(){},preventDefault(){},...event});
      },
    };
  }
  const document=surface(),window={
    ...surface(),matchMedia:()=>({matches:!motion}),
    setTimeout(fn){const id=Symbol();timers.set(id,fn);return id;},
    clearTimeout(id){timers.delete(id);},
  };
  function control(action){
    return {dataset:{action},focus(){document.activeElement=this;},closest(){return this;},
      setAttribute(key,value){this[key]=value;}};
  }
  const focus={...control('original'),isConnected:true},auto=control('story-auto'),next=control('story-next');
  const choices=[control('story-choice'),control('story-choice')],text={};
  const root={
    ...surface(),classList:{toggle(){},remove(){}},
    showModal(){this.open=true;},close(){this.open=false;},
    contains:()=>true,
    querySelector:q=>q==='.story-text'?text:q.includes('story-auto')?auto:next,
    querySelectorAll:()=>choices,
  };
  focus.focus();
  document.querySelector=q=>q==='#story-root'?root:null;
  const ui={screen:'game',modal:null};
  const story=createStoryController({window,document,getUI:()=>ui,audio:{play(){}},
    inventory:{cancelDrag:()=>calls.push('cancel-drag')},map:{stop:()=>calls.push('stop')},
    battle:{isActive:()=>combat,getHud:()=>({paused}),pause:()=>calls.push('pause'),resume:()=>calls.push('resume')},
  });
  const click=(action='story-next',choice)=>document.emit('click',{target:{closest:()=>({dataset:{action,choice}})}});
  const key=(key,repeat=false)=>document.emit('keydown',{target:document.activeElement,key,repeat});
  function tick(){
    assert.equal(timers.size,1);
    const [id,callback]=timers.entries().next().value;
    timers.delete(id);callback();
  }
  return {story,root,auto,text,focus,choices,click,key,document,window,timers,tick,listeners,calls,ui};
}

test('one tap reveals the current line, the next advances, and ending restores the opener',()=>{
  const f=fixture({motion:true,combat:true}),results=[];
  f.story.play({lines:[{text:'重力信号。'},{text:'抵达。'}]},result=>results.push(result));
  assert.deepEqual(f.calls,['cancel-drag','stop','pause']);
  assert.equal(f.text.textContent,'重');
  f.tick();
  assert.equal(f.text.textContent,'重力');
  f.key('Enter',true);
  assert.equal(f.text.textContent,'重力');
  f.key('Enter');
  assert.equal(f.text.textContent,'重力信号。');
  assert.equal(f.timers.size,0);
  f.click();
  assert.equal(f.text.textContent,'抵');
  f.key(' ');
  assert.equal(f.text.textContent,'抵达。');
  f.key(' ');
  assert.deepEqual(results,[{skipped:false,choices:[]}]);
  assert.equal(f.calls.at(-1),'resume');
  assert.equal(f.document.activeElement,f.focus);
  assert.equal(f.timers.size+f.listeners.size,0);
});

test('auto pauses in the background and stops at choices, including optional ones',()=>{
  const f=fixture(),results=[];
  f.story.play({lines:[{text:'准备。'},{text:'回应？',optional:true,choices:[
    {label:'确认',next:2},{label:'离开',next:null},
  ]},{text:'确认收到。',next:null},{text:'不应出现。'}]},r=>results.push(r));
  f.click('story-auto');
  assert.equal(f.auto['aria-pressed'],'true');
  f.document.hidden=true;f.document.emit('visibilitychange');
  assert.equal(f.timers.size,0);
  f.document.hidden=false;f.document.emit('visibilitychange');
  f.tick();
  assert.match(f.root.innerHTML,/回应？/);
  assert.equal(f.auto['aria-pressed'],'false');
  assert.equal(f.auto.disabled,true);
  assert.equal(f.timers.size,0);
  f.click();f.key('ArrowUp');
  assert.equal(f.document.activeElement,f.choices[1]);
  f.key('ArrowDown');
  assert.equal(f.document.activeElement,f.choices[0]);
  f.click('story-choice','0');
  assert.match(f.root.innerHTML,/确认收到。/);
  assert.equal(f.auto.disabled,false);
  f.click();
  assert.deepEqual(results,[{skipped:false,choices:[{line:1,choice:0}]}]);
});

test('skip respects jumps and stops at a required decision even on native cancel',()=>{
  const f=fixture({motion:true}),results=[];
  const script={lines:[
    {text:'出发。',next:2},
    {text:'支线。',choices:[{label:'确认',next:null}]},
    {text:'必须选择。',choices:[{label:'拒绝',next:null},{label:'接受',next:3}]},
    {text:'可选回答。',optional:true,choices:[{label:'返回',next:null}]},
  ]};
  f.story.play(script,r=>results.push(r));
  assert.equal(f.story.play(script),false);
  f.click('story-skip');
  assert.match(f.root.innerHTML,/必须选择。/);
  assert.equal(f.timers.size,0);
  f.root.emit('cancel');f.key('Escape');f.click();f.click('story-choice','99');
  assert.equal(results.length,0);
  f.click('story-choice','1');
  f.key('Escape');
  assert.deepEqual(results,[{skipped:true,choices:[{line:2,choice:1}]}]);
});

test('paused combat, menu previews, blur and teardown never resume a fight',()=>{
  const script={lines:[{text:'保持。'}]};
  for(const state of ['paused','menu','blur','destroy']){
    const f=fixture({motion:true,combat:true,paused:state==='paused'});
    if(state==='menu')f.ui.screen='new';
    let ended=false;
    f.story.play(script,()=>{ended=true;});
    if(state==='blur')f.window.emit('blur');
    if(state==='destroy')f.story.destroy();else f.click('story-skip');
    assert.equal(ended,state!=='destroy');
    assert.equal(f.calls.includes('pause'),state==='blur'||state==='destroy');
    assert.ok(!f.calls.includes('resume'));
    assert.equal(f.root.open,false);
    assert.equal(f.timers.size+f.listeners.size,0);
  }
});
