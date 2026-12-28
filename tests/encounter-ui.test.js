import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/voyage.js';
import { computeStats } from '../src/ship-stats.js';
import { ENEMY_MODELS } from '../src/enemy-types.js';
import { getEncounterPlan } from '../src/encounter-plan.js';
import { renderEncounter } from '../src/ui/views/dialogs.js';
import { renderEncounterIntel } from '../src/ui/views/encounter-intel.js';
import { renderHangar } from '../src/ui/views/hangar.js';
import { renderBattlePage } from '../src/ui/views/battle.js';
import { createDialogController } from '../src/ui/controllers/dialog-controller.js';
import { createBattleActions } from '../src/ui/actions/battle-actions.js';

function fixture(type = 'balanced') {
  const state = createGame(562);
  state.encounter = { seed: 84, danger: 3, difficulty: 1, bossCount: 2, battleType: type, phase: 'preparation', majorBoss: false };
  const ui = { page: 'map', modal: null, selected: null, rotation: 0, autoPreferred: true, battleSpeed: 1, preparingEncounter: false };
  return { state, ui };
}
const defenseLabel = { beam: '护盾', kinetic: '装甲', missile: '防空' };

test('preflight, hangar and combat show the same immutable encounter role and boss defense plan', () => {
  for (const type of ['balanced', 'swarm', 'fortified']) {
    const { state, ui } = fixture(type), before = structuredClone(state), plan = getEncounterPlan(state.encounter);
    const dialog = renderEncounter({state,ui});
    const hangar = renderHangar({state,ui:{...ui,page:'hangar',preparingEncounter:true},stats:computeStats(state)});
    for (const html of [dialog, hangar]) {
      assert.ok(html.includes(plan.label));
      assert.match(html, /首领防护情报/);
      for (const boss of plan.bosses) {
        assert.ok(html.includes(ENEMY_MODELS[boss.modelId].name));
        assert.ok(html.includes(defenseLabel[boss.defenseType] + (type === 'fortified' ? '特化' : '防护')));
      }
      assert.doesNotMatch(html, /推荐配装|建议使用|你应该/);
    }
    assert.match(dialog, /data-action="encounter-loadout"/);
    assert.match(hangar, /data-action="service-return" aria-label="关闭，返回战斗准备"/);
    assert.doesNotMatch(hangar, /data-action="encounter-open"|class="ship-tools"/);
    assert.doesNotMatch(hangar, /维修 \/ 改装/);
    assert.ok(renderBattlePage({state,ui,stats:computeStats(state)}).includes(plan.label));
    assert.deepEqual(state, before);
  }
});

test('final defense intelligence retains the bespoke ending and combat has no loadout entry', () => {
  const {state,ui} = fixture('swarm');state.encounter.finalBoss=true;
  const html=renderEncounter({state,ui});
  assert.match(html, /最终决战/);assert.match(html, /归零者/);assert.match(html, /复合防御/);
  state.encounter.phase='combat';
  assert.doesNotMatch(renderEncounter({state,ui}), /data-action="encounter-loadout"/);
  assert.doesNotMatch(renderHangar({state,ui,stats:computeStats(state)}), /data-action="encounter-open"|返回战斗准备/);
  assert.equal(renderEncounterIntel(null), '');
});

function controllerFixture() {
  const { state, ui } = fixture('fortified');
  let active = false, renders = 0, html = '';
  const controller = createDialogController({
    getState: () => state, getUI: () => ui,
    document: { querySelector: () => null },
    host: {
      show(body, modal) { html = body; ui.modal = modal; },
      close() { html = ''; ui.modal = null; },
    },
    battle: { isActive: () => active },
    flightSettings: { getSettings: () => ({testAutopilot:false}) },
    render: () => renders++,
  });
  return {state,ui,controller,get html(){return html;},get renders(){return renders;},set active(value){active=value;}};
}

test('loadout entry and close button return to hangar without resolving or rerolling the encounter', () => {
  for (const close of [false, true]) {
    const f=controllerFixture(),before=structuredClone(f.state.encounter);
    f.controller.openEncounter();assert.equal(f.ui.modal,'encounter-modal');
    if(close)f.controller.requestClose();else assert.equal(f.controller.prepareLoadout(),true);
    assert.equal(f.ui.modal,null);assert.equal(f.ui.page,'hangar');assert.equal(f.ui.preparingEncounter,true);
    assert.equal(f.renders,1);assert.deepEqual(f.state.encounter,before);
    f.controller.openEncounter();assert.equal(f.ui.preparingEncounter,false);assert.equal(f.ui.modal,'encounter-modal');
    assert.deepEqual(f.state.encounter,before);
  }
});

test('reopening preparation recalculates escape chance from the current loadout', () => {
  const f=controllerFixture();f.controller.openEncounter();
  const chanceBefore=Math.round(computeStats(f.state).escapeChance*100);
  assert.ok(f.html.includes(`<strong>${chanceBefore}%</strong>`));
  f.controller.prepareLoadout();
  f.state.items.find(item=>item.type==='thruster').mode='off';
  const chanceAfter=Math.round(computeStats(f.state).escapeChance*100);
  assert.notEqual(chanceAfter,chanceBefore);
  f.controller.openEncounter();
  assert.ok(f.html.includes(`<strong>${chanceAfter}%</strong>`));
  assert.equal(f.ui.preparingEncounter,false);
});

test('preparation actions cannot switch an active battle into movable inventory', () => {
  const f=controllerFixture(),actions=createBattleActions({getUI:()=>f.ui,battle:{},dialogs:f.controller});
  actions['encounter-open']();assert.equal(f.ui.modal,'encounter-modal');
  f.active=true;
  assert.equal(actions['encounter-loadout'](),false);
  assert.equal(f.ui.page,'map');assert.equal(f.ui.preparingEncounter,false);
  assert.equal(actions['encounter-open'](),false);
  f.active=false;f.state.encounter.phase='combat';
  assert.equal(actions['encounter-loadout'](),false);assert.equal(f.renders,0);
  f.state.encounter=null;assert.equal(actions['encounter-loadout'](),false);
});
