import test from 'node:test';
import assert from 'node:assert/strict';
import {ENEMY_MODELS,ENEMY_RANKS,getEnemyModel,getEnemyRank} from '../src/enemy-types.js';

test('six patrol hulls and six command hulls describe different functional silhouettes',()=>{
  const models=Object.values(ENEMY_MODELS);
  assert.equal(models.filter(m=>!m.boss).length,6);assert.equal(models.filter(m=>m.boss).length,6);
  assert.equal(new Set(models.map(m=>m.name)).size,12);
  for(const model of models){
    assert.equal(getEnemyModel(model.id),model);
    assert.ok(model.role&&model.description);
    assert.ok(['beam','kinetic','missile'].includes(model.attackType));
    if(model.boss)assert.ok(['beam','kinetic','missile'].includes(model.defenseType));
    else assert.equal(model.defenseType,null,'ordinary hulls have no innate specialized reduction');
  }
  assert.equal(new Set(models.filter(m=>m.boss).map(m=>m.pattern)).size,6);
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
