import test from 'node:test';
import assert from 'node:assert/strict';
import {presentScene} from '../src/ui/services/scene-motion.js';

// Supply the nodes a render would create, and let the test finish animations
// explicitly so it can also exercise navigation during a crossfade.
function sceneHost({reduced=false,animation=true}={}){
  const window={matchMedia:query=>({matches:reduced && query==='(prefers-reduced-motion: reduce)'})};
  function element(){
    const node={animations:[],classList:new Set(),remove(){this.removed=true;}};
    if(animation)node.animate=frames=>{
      const effect={frames};
      node.animations.push(effect);
      return effect;
    };
    return node;
  }
  let current;
  const root={
    querySelector:selector=>selector==='.game-shell'?current:null,
    set innerHTML(shell){current=shell;},
  };
  return (scene,page='commercial',{tool=false,overview=false,sector=1}={})=>{
    const sky=element(),content=element(),chart=element(),workArea=element(),weapons=element();
    sky.dataset={scene,sector:String(sector)};
    sky.after=node=>{sky.outgoing=node;};
    const nodes={'.world-backdrop':sky,'.content':content,'.chart-layout':chart,
      '.sector-overview-layout':overview?chart:null};
    if(page==='hangar'||page==='upgrade'){
      nodes['.ship-inspector']=element();
      nodes['.weapon-list']=weapons;
      nodes['.hangar-layout>.equipment-panel,.hangar-layout>.hull-services']=workArea;
    }
    const className='game-shell page-'+page+(tool?' tool-open':' has-launchers');
    const shell={className,classList:{contains:name=>className.split(' ').includes(name)},
      querySelector:selector=>nodes[selector]??null};
    presentScene(root,shell,window);
    assert.equal(current,shell,'the new screen is immediately usable');
    return {sky,content,chart,workArea,weapons};
  };
}

test('facility changes fade only outgoing artwork, even across rapid navigation',()=>{
  const show=sceneHost();
  const port=show('overview'),shop=show('shop');
  assert.equal(shop.sky.outgoing,port.sky);
  assert.equal(port.sky.animations.at(-1).frames.at(-1).opacity,0);
  assert.ok(shop.sky.animations.length);
  const yard=show('yard');
  assert.equal(yard.sky.outgoing,shop.sky);
  port.sky.animations.at(-1).onfinish();
  assert.ok(port.sky.removed);
  assert.ok(!shop.sky.removed);
  shop.sky.animations.at(-1).onfinish();
  assert.ok(shop.sky.removed);
  assert.ok(!yard.sky.removed);
});

test('opening and closing a tool animate the foreground while inventory redraws stay still',()=>{
  const show=sceneHost();
  show('shop');
  const open=show('shop','hangar',{tool:true});
  const redraw=show('shop','hangar',{tool:true});
  const close=show('shop');
  assert.ok(open.content.animations.length && close.content.animations.length);
  assert.equal(redraw.content.animations.length,0);
  for(const {sky} of [open,redraw,close])assert.equal(sky.animations.length,0);
});

test('switching ship tabs keeps weapon details open and only fades the changing controls',()=>{
  const show=sceneHost();
  const bays=show('yard','hangar',{tool:true});
  bays.weapons.open=true;
  for(const page of ['upgrade','hangar']){
    const tab=show('yard',page,{tool:true});
    assert.equal(tab.weapons.open,true);
    assert.equal(tab.content.animations.length,0);
    assert.equal(tab.workArea.animations.length,1);
  }
});

test('chart level switches animate the chart only, while sector travel changes the sky',()=>{
  const show=sceneHost();
  show('flight','map');
  const inspect=show('flight','map');
  const overview=show('flight','map',{overview:true});
  const local=show('flight','map');
  assert.equal(inspect.chart.animations.length,0);
  for(const {sky,content,chart} of [overview,local]){
    assert.ok(chart.animations.length);
    assert.equal(content.animations.length,0);
    assert.equal(sky.animations.length,0);
  }
  assert.equal(show('flight','map',{sector:2}).sky.outgoing,local.sky);
});

test('reduced motion and browsers without animation swap screens without retaining artwork',()=>{
  for(const options of [{reduced:true},{animation:false}]){
    const show=sceneHost(options);
    const port=show('overview'),shop=show('shop');
    assert.equal(shop.sky.outgoing,undefined);
    for(const node of [port.sky,port.content,shop.sky,shop.content])assert.equal(node.animations.length,0);
  }
});
