import test from 'node:test';
import assert from 'node:assert/strict';
import {ENEMY_MODELS,WILD_MODELS,ENEMY_RANKS,getEnemyModel,getEnemyRank} from '../src/enemy-types.js';
import {renderEnemyGuide} from '../src/enemy-guide.js';

test('six patrol and six command hulls retain roles alongside supply, ground defense and major bosses',()=>{
  const models=Object.values(ENEMY_MODELS);
  assert.equal(models.filter(m=>!m.boss&&!m.supply&&!m.surface&&!m.object&&!m.support).length,6);assert.equal(models.filter(m=>m.boss&&!m.major).length,6);
  assert.equal(models.filter(m=>m.supply).length,1);assert.equal(models.filter(m=>m.major).length,3);
  assert.deepEqual(models.filter(m=>m.surface).map(m=>m.id),['turret','crawler']);
  assert.equal(new Set(models.map(m=>m.name)).size,23);
  for(const model of models){
    assert.equal(getEnemyModel(model.id),model);
    assert.ok(model.role&&model.description);
    assert.ok(['beam','kinetic','missile'].includes(model.attackType));
    if(model.boss)assert.ok(['beam','kinetic','missile'].includes(model.defenseType));
    else assert.equal(model.defenseType,null,'ordinary hulls have no innate specialized reduction');
  }
  assert.equal(new Set(models.filter(m=>m.boss).map(m=>m.pattern)).size,9);
});

test('embedded encyclopedia separates ground defense and includes collapsible tactical information',()=>{
  const guide=renderEnemyGuide(2,{embedded:true});
  assert.equal((guide.match(/<article /g)||[]).length,23+Object.keys(WILD_MODELS).length);
  assert.match(guide,/data-enemy-model="courier"/);assert.match(guide,/data-enemy-model="siege"/);assert.match(guide,/data-enemy-model="warden"/);assert.match(guide,/最终 Boss/);
  assert.match(guide,/<summary>掉落规则<\/summary>/);assert.match(guide,/战斗胜利/);
  assert.match(guide,/<summary>攻击阶段<\/summary>/);assert.match(guide,/锁定航道/);assert.match(guide,/冷却/);
  assert.match(guide,/<summary>地面行为<\/summary>/);assert.match(guide,/横向移动/);
  const groundGroup=guide.match(/<section[^>]+aria-label="地面防御"[\s\S]*?<\/section>/)?.[0];
  assert.ok(groundGroup);assert.match(groundGroup,/data-enemy-model="turret"/);assert.match(groundGroup,/data-enemy-model="crawler"/);
  assert.doesNotMatch(groundGroup,/data-enemy-model="dart"/);
  const airGroup=guide.match(/<section[^>]+aria-label="普通敌机"[\s\S]*?<\/section>/)?.[0];
  assert.ok(airGroup);assert.doesNotMatch(airGroup,/data-enemy-model="(?:turret|crawler)"/);
});

test('six paint grades follow numerical encounter strength independently of weapon roles',()=>{
  assert.equal(ENEMY_RANKS.length,6);
  assert.equal(new Set(ENEMY_RANKS.map(r=>r.color)).size,6);
  assert.equal(getEnemyRank(1,1).index,0);assert.equal(getEnemyRank(10,1).index,5);
  for(let danger=1;danger<=5;danger++)for(let sector=1;sector<=10;sector++){
    const rank=getEnemyRank(sector,danger);
    assert.ok(rank.index>=0&&rank.index<6);
    if(sector>1)assert.ok(rank.index>=getEnemyRank(sector-1,danger).index);
    if(danger>1)assert.ok(rank.index>=getEnemyRank(sector,danger-1).index);
  }
  assert.equal(getEnemyRank(undefined,NaN),getEnemyRank(1,1));
});
