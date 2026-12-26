import test from 'node:test';
import assert from 'node:assert/strict';
import {renderSlotGrid,renderSlotItem,renderSlotItemContents,renderSlotFootprint,SLOT_CELL_SIZE,SLOT_GAP,slotGridExtent} from '../src/slot-grid.js';
import {renderCargoGrid} from '../src/cargo-ui.js';
import {renderBattleBay} from '../src/battle-bay.js';
import {createGame,getShape} from '../src/game.js';

const cellTags=html=>[...html.matchAll(/<(?:button|span)\b[^>]*class="[^"]*\bslot-cell\b[^>]*>/g)].map(m=>m[0]);
const tilePositions=html=>[...html.matchAll(/<span class="[^"]*\bslot-item-cell\b[^"]*" style="grid-column:(\d+);grid-row:(\d+)"/g)].map(m=>[Number(m[1])-1,Number(m[2])-1]);

test('ship, cargo, trade, and battle all use the same fixed physical tracks and frame',()=>{
  const state=createGame(31);
  const views=[renderSlotGrid({id:'ship-grid',columns:8,rows:state.ship.gridHeight}),renderCargoGrid(),renderCargoGrid({width:8,height:10,interaction:'trade'}),renderBattleBay(state)];
  assert.equal(SLOT_CELL_SIZE,36);assert.equal(SLOT_GAP,3);assert.equal(slotGridExtent(8),327);
  for(const html of views){
    assert.match(html,/class="[^"]*\bslot-grid\b/);
    assert.match(html,/--slot-size:36px;--slot-gap:3px;--slot-grid-width:327px/);
    assert.match(html,/class="slot-grid-scroll"/);
    assert.match(html,/data-cols="8"/);
  }
  assert.deepEqual(views.map(html=>cellTags(html).length),[40,64,80,40]);
});

test('disabled ship corners remain explicit, inaccessible cells through any row count',()=>{
  for(const rows of [5,7,9,12]){
    const html=renderSlotGrid({columns:8,rows,unavailable:(x,y)=>(x===0||x===7)&&(y===0||y===rows-1)}),cells=cellTags(html),disabled=cells.filter(tag=>tag.includes('unavailable'));
    assert.equal(cells.length,rows*8);assert.equal(disabled.length,4);
    for(const tag of disabled){assert.match(tag,/aria-disabled="true"/);assert.match(tag,/ disabled/);assert.match(tag,/不可用/);}
    assert.equal(cells.filter(tag=>tag.includes(' disabled')).length,4);
    assert.match(html,new RegExp(`--slot-grid-height:${slotGridExtent(rows)}px`));
  }
});

test('common item renderer preserves irregular holes, instance rotation and selection in both interaction modes',()=>{
  const item={id:'reactor-one',type:'reactor',rotation:1,x:2,y:1},shape=getShape(item.type,1);
  const plain=renderSlotItem({item,x:2,y:1,attributes:{'data-item':item.id},selected:true});
  const battle=renderSlotItem({item,x:2,y:1,tileClass:'bay-item-cell',selector:{className:'bay-item-select',label:'选择反应堆',attributes:{'aria-pressed':false,'data-action':'battle-module','data-module-id':item.id}},after:'<button data-action="fire-weapon">发射</button>'});
  assert.deepEqual(tilePositions(plain),shape);assert.deepEqual(tilePositions(battle),shape);
  for(const html of [plain,battle]){assert.match(html,/grid-column:3\/span 2;grid-row:2\/span 2/);assert.match(html,/rotate\(90deg\)/);}
  assert.match(plain,/selected slot-item/);assert.match(battle,/aria-pressed="false"/);
  let depth=0;for(const match of battle.matchAll(/<\/?button\b[^>]*>/g)){depth+=match[0].startsWith('</')?-1:1;assert.ok(depth>=0&&depth<=1);}assert.equal(depth,0);
});

test('rectangular item hit regions include internal gaps across ship, cargo and battle, while irregular holes remain open',()=>{
  const state=createGame(32);
  for(const [type,solid]of [['missile_salvo_green',true],['missile',true],['reactor',false]])for(let rotation=0;rotation<4;rotation++){
    const item={id:'hit-region',type,rotation,x:2,y:2,cargoX:2,cargoY:2};
    state.items=[item];
    const views=[
      renderSlotItem({item,x:2,y:2,attributes:{'data-item':item.id}}),
      renderCargoGrid({items:[{...item,x:null,y:null}]}),
      renderBattleBay(state,item.id),
    ];
    for(const html of views){
      const classes=[...html.matchAll(/class="([^"]*)"/g)].map(match=>match[1].split(/\s+/)).filter(names=>names.includes('slot-item'));
      assert.equal(classes.length,1);
      assert.equal(classes[0].includes('slot-item-solid'),solid,`${type} rotation ${rotation}`);
      assert.deepEqual(tilePositions(html),getShape(type,rotation),'hit region changes do not alter the occupied cells');
    }
    assert.match(views[2],/class="bay-item-select slot-item-select"[^>]*data-action="battle-module"/,'battle gap clicks must reach the nested selection button');
  }
});

test('all four rotations of an L cover the central junction without stealing the empty cell',()=>{
  const pitch=SLOT_CELL_SIZE+SLOT_GAP;
  for(let rotation=0;rotation<4;rotation++){
    const item={id:'ore',type:'ore_titanium',rotation,x:null,y:null,cargoX:0,cargoY:0};
    const html=renderCargoGrid({items:[item],interaction:'trade'});
    const tiles=tilePositions(html);
    const seams=[...html.matchAll(/class="slot-seam"[^>]+inset:([^"]+)/g)];
    assert.equal(seams.length,tiles.length);
    const hit=(px,py)=>tiles.some(([x,y],index)=>{
      const [top,right,bottom,left]=seams[index][1].split(' ').map(s=>parseInt(s,10)+1);
      const dx=px-x*pitch,dy=py-y*pitch;
      return dx>=left&&dx<SLOT_CELL_SIZE-right&&dy>=top&&dy<SLOT_CELL_SIZE-bottom;
    });
    const center=SLOT_CELL_SIZE+SLOT_GAP/2;
    assert.equal(hit(center,center),true);
    for(const x of [0,1])for(const y of [0,1]){
      const occupied=tiles.some(([tx,ty])=>tx===x&&ty===y);
      for(const ox of [.5,SLOT_CELL_SIZE-.5])for(const oy of [.5,SLOT_CELL_SIZE-.5]){
        assert.equal(hit(x*pitch+ox,y*pitch+oy),occupied);
      }
    }
  }
});

test('shape previews use full-size cells and keep their unoccupied corner visible',()=>{
  const shape=[[0,0],[0,1],[1,1]],html=renderSlotFootprint(shape,{label:'三格模块'});
  assert.equal(cellTags(html).length,4);assert.equal((html.match(/class="slot-footprint-fill"/g)||[]).length,3);
  assert.match(html,/--slot-size:36px/);assert.match(html,/--slot-grid-width:93px/);
  assert.doesNotMatch(html,/class="slot-footprint-fill" style="grid-column:2;grid-row:1"/);
});

test('grid and item labels preserve escaped user data without executable markup',()=>{
  const value='x"><img src=x onerror="bad">';
  const html=renderSlotGrid({id:value,columns:2,rows:2,label:value,items:renderSlotItem({item:{id:value,type:'armor',rotation:0},x:0,y:0,label:value,attributes:{'data-item':value}})});
  assert.doesNotMatch(html,/<img|onerror="/);assert.match(html,/data-item="x&quot;&gt;&lt;img/);assert.match(html,/aria-label="x&quot;&gt;&lt;img/);
});

test('drag contents and placed items rotate the same footprint from an explicit orientation',()=>{
  const item={id:'held-beam',type:'beam',rotation:0},rotation=1;
  const contents=renderSlotItemContents(item,{rotation}),placed=renderSlotItem({item,x:2,y:3,rotation});
  assert.deepEqual(tilePositions(contents),getShape(item.type,rotation));
  assert.deepEqual(tilePositions(placed),tilePositions(contents));
  assert.match(placed,/grid-column:3\/span 3;grid-row:4\/span 1/);
  assert.match(contents,/rotate\(90deg\)/);
  assert.equal(item.rotation,0,'a preview cannot mutate the actual item');
});
