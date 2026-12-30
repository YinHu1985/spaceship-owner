import test from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { createGame, buyShip, pilotShip, moveTo, completeBattle, investigate, HULL_TYPES } from '../src/domain.js';
import { campaignTravelNotice } from '../src/campaign-operations.js';
import { getCampaignPressureInfo } from '../src/campaign-pressure.js';
import { EVENT_CATALOG } from '../src/event-catalog.js';
import { contactsAt } from '../src/location-access.js';
import { renderMainMenu, renderShipSetup } from '../src/main-menu.js';
import { renderNpcDialogue } from '../src/npc-dialogue.js';
import { getOfficer } from '../src/officers.js';
import { createEventController } from '../src/ui/controllers/event-controller.js';
import { renderBattleOutcome } from '../src/ui/views/battle-outcome.js';
import { renderCampaignNotice, renderEncounter } from '../src/ui/views/dialogs.js';
import { renderEvent } from '../src/ui/views/events.js';
import { renderFleetPage } from '../src/ui/views/fleet.js';
import { officerDialogue, campaignIntro, trainingDialogue } from '../src/ui/views/officer.js';
import { renderStoryFrame } from '../src/ui/views/story.js';
import { renderCommercialPage } from '../src/ui/views/port.js';
import { renderShell } from '../src/ui/views/shell.js';

function checkIllustrations(html) {
  const images = [...html.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/g)];
  assert.ok(images.length);
  for (const [,src] of images) {
    assert.match(src, /^\.\/src\/assets\/(?:(officers(?:\/thumbs)?|ships|scenes)\/[\w-]+\.webp|fleet\/[\w-]+\.png)$/);
    assert.ok(statSync(new URL('../' + src, import.meta.url)).size > 0, src);
  }
}

function checkVoice(html, hullType, cue) {
  const officer = getOfficer(hullType);
  assert.ok(html.includes(`data-speaker="${hullType}"`));
  assert.ok(html.includes(officer.name));
  assert.ok(html.includes(cue === 'intro' ? officer.intro : officer.lines[cue]), `${hullType} / ${cue}`);
  assert.ok(html.includes(`src="${officer.portrait}"`));
  checkIllustrations(html);
}

test('each registration opens its own officer file with a local portrait and ship illustration', () => {
  for (const hullType of Object.keys(HULL_TYPES)) {
    const setup = renderShipSetup({hullType});
    assert.ok(setup.includes(`data-officer="${hullType}"`));
    assert.ok(setup.includes(getOfficer(hullType).thumbnail));
    checkIllustrations(setup);
    const script = officerDialogue(hullType);
    const profile = renderStoryFrame(script,0);
    assert.doesNotMatch(profile,/class="transmission|modal-backdrop/);
    assert.match(profile,/class="story-box"/);
    assert.equal(script.lines[0].choices.at(-1).next,null);
    assert.equal(script.lines[0].optional,true);
    const detail = renderStoryFrame(script,script.lines[0].choices[0].next);
    checkIllustrations(detail);
    assert.ok(detail.includes(HULL_TYPES[hullType].description));
    checkVoice(profile, hullType, 'intro');
    assert.ok(detail.includes(`src="./src/assets/ships/${hullType}.webp"`));
    assert.ok(profile.includes(HULL_TYPES[hullType].abilityName));
    assert.doesNotMatch(profile, /旗舰通讯/);
  }
});

test('all eight officers thank the captain in their own voice at every training level', () => {
  const seen=new Set();
  for(const hullType of Object.keys(HULL_TYPES))for(let ability=1;ability<=5;ability++){
    const script=trainingDialogue({name:'凌波',hullType,upgrades:{ability}});
    const frame=renderStoryFrame(script,0);
    checkVoice(frame,hullType,'training'+ability);
    assert.ok(frame.includes('凌波号')&&frame.includes(HULL_TYPES[hullType].abilityName+' Lv.'+ability));
    assert.equal(script.lines.length,1);
    assert.match(script.lines[0].text,/谢/);
    seen.add(script.lines[0].text);
  }
  assert.equal(seen.size,40);
  assert.match(getOfficer('phase').lines.training5,/四个我/);
});

test('the bridge uses the current location, while hull previews keep the personal introduction', () => {
  const state = createGame(42, undefined, { hullType:'energy' });
  for (const [type,cue] of Object.entries({station:'station',salvage:'wreck',anomaly:'signal',combat:'hazard',gate:'intro'})) {
    const script=officerDialogue('energy',state.ship,{type});
    checkVoice(renderStoryFrame(script,0), 'energy', cue);
    const choices=script.lines[0].choices;
    assert.equal(choices.length,cue==='intro'?2:3);
    if(cue!=='intro')checkVoice(renderStoryFrame(script,choices[1].next),'energy','intro');
    checkVoice(renderStoryFrame(officerDialogue('phase',null,{type}),0), 'phase', 'intro');
  }
});

test('previewing a reserve leaves the bridge and campaign voice alone until a real flagship change', () => {
  const state = createGame(42, undefined, {hullType:'guardian'});
  const original = state.ship.id;
  state.credits = 50000;
  state.scrap = 500;
  state.fleet.parts.phase = 8;
  const reserve = buyShip(state, 'phase');
  assert.ok(reserve.ok);
  state.fleet.ships[0].ship.upgrades.ability=5;
  const before = structuredClone(state);
  const preview = renderFleetPage({state,ui:{page:'fleet',shipId:reserve.shipId}});
  assert.match(preview, /相位投影 Lv\.5[^]*冷却 11 秒[^]*70%[^]*可储备 3 次[^]*data-officer="phase" data-level="5"/);
  checkVoice(renderStoryFrame(officerDialogue('phase'),0), 'phase', 'intro');
  assert.deepEqual(state, before);

  function checkFlagship(hullType) {
    const shell = renderShell({state,ui:{page:'map',shipId:reserve.shipId},content:''});
    assert.ok(shell.includes(getOfficer(hullType).portrait));
    assert.match(shell, /联系旗舰副官/);
    assert.doesNotMatch(shell, /data-officer=/);
    checkVoice(renderStoryFrame(campaignIntro(state),0), hullType, 'start');
    const call = renderStoryFrame(officerDialogue(state.ship.hullType,state.ship),0);
    checkVoice(call, hullType, 'intro');
    assert.ok(call.includes(state.ship.name + '号'));
  }
  checkFlagship('guardian');
  assert.ok(pilotShip(state, reserve.shipId).ok);
  checkFlagship('phase');
  assert.match(officerDialogue('phase',state.ship).lines[1].text,/70%.*可储备 3 次/);
  assert.ok(pilotShip(state, original).ok);
  checkFlagship('guardian');
});

test('campaign advances and the final encounter and settlement use the current flagship officer', () => {
  const state = createGame(27, {mode:'single',sectorCount:1,sectorSize:50}, {hullType:'carrier'});
  const {graceSteps, intervalSteps, restSteps, maxWaves} = getCampaignPressureInfo(state);
  for (const [wave, cue] of [[1,'warning'],[Math.ceil(maxWaves / 2),'advance'],[maxWaves,'core']]) {
    state.npcs.steps = graceSteps + (wave - 1) * intervalSteps + Math.floor((wave-1)/3)*restSteps;
    const notice = campaignTravelNotice(state);
    assert.ok(notice);
    const html = renderCampaignNotice(notice, state);
    checkVoice(html, 'carrier', cue);
    assert.ok(html.includes(notice.message));
  }
  const boss = state.map.nodes.find(node => node.finalBoss);
  const edge = state.map.edges.find(pair => pair.includes(boss.id));
  state.map.currentId = edge.find(id => id !== boss.id);
  assert.ok(moveTo(state,boss.id).ok);
  const preflight = renderEncounter({state, ui:{autoPreferred:true,battleSpeed:1}});
  checkVoice(preflight, 'carrier', 'final');
  assert.match(preflight, /data-action="encounter-loadout"/);
  const before = {credits:state.credits,scrap:state.scrap};
  const result = {victory:true,hull:100,kills:20,bosses:1};
  const settlement = completeBattle(state,result);
  assert.ok(settlement.campaignCompleted);
  checkVoice(renderBattleOutcome({state,result,settlement,before}), 'carrier', 'victory');
});

test('the controller pairs each investigation with its own line and artwork, retaining the original choices', () => {
  for (const definition of EVENT_CATALOG.filter(event => event.trigger === 'investigation')) {
    // These two seeded sites roll choices, not automatic salvage or an ambush.
    const salvage = definition.nodeType === 'salvage';
    const state = createGame(salvage ? 40 : 2, undefined, {hullType:'interceptor'});
    const site = salvage ? 'n1' : 'n3';
    assert.ok(moveTo(state,site).ok);
    const before = structuredClone(state);
    const {event} = investigate(state,site,null,[definition]);
    let html;
    const controller = createEventController({
      getState:() => state, getUI:() => ({page:'map',mapView:'local'}),
      map:{isActive:() => false}, catalog:[definition],
      host:{show(markup,modal) { assert.equal(modal,'event-modal'); html = markup; }},
    });
    controller.actions.investigate({dataset:{site}});
    checkVoice(html,'interceptor',definition.id);
    assert.match(html, /src="\.\/src\/assets\/scenes\/[\w-]+\.webp"/);
    assert.ok(html.includes(definition.description));
    const choices = [...html.matchAll(/data-action="event-choice" data-choice="([^"]+)"/g)];
    assert.deepEqual(choices.map(match => match[1]),event.choices.map(choice => choice.id));
    assert.deepEqual(state,before);
  }
});

test('the main menu and port overview reference available local scene assets', () => {
  const state = createGame(42);
  checkIllustrations(renderMainMenu(state));
  const ui={page:'commercial'};
  checkIllustrations(renderShell({state,ui,content:renderCommercialPage({state,ui})}));
});

test('location events, contact events and both merchants retain their original interactions', () => {
  const state = createGame(42,undefined,{hullType:'energy'});
  const noOfficer = /data-speaker=|assets\/officers\/|class="transmission/;
  for (const trigger of ['npc-dialogue','location-enter']) {
    const event = {trigger,id:'black_box',title:'港口通知',description:'收到消息。',choices:[{id:'ok',label:'确认'}]};
    const html = renderEvent(event,state.ship);
    assert.doesNotMatch(html,noOfficer);
    assert.equal(html,renderEvent(event));
    assert.match(html, /data-choice="ok"/);
  }
  const merchants = contactsAt(state,'shop');
  assert.equal(merchants.length,2);
  for (const npc of merchants) {
    const html = renderNpcDialogue(npc,{player:state.ship});
    assert.doesNotMatch(html,noOfficer);
    assert.ok(html.includes(npc.name));
    assert.match(html, /npc-contact-portrait/);
    assert.match(html, /data-action="npc-trade"/);
    assert.match(html, /data-action="npc-chat"/);
  }
});

test('story lines can switch portrait, expression and speaker without injecting markup',()=>{
  const script={
    title:'<alert>',source:'A & B',
    speaker:{id:'crew',name:'<name>',role:'Pilot',color:'red;display:none',portrait:'first.webp'},
    lines:[
      {text:'<old>',portrait:'second.webp',expression:'smile',pose:'wave',choices:[{label:'<reply>',next:1}]},
      {text:'<next>',speaker:{id:'visitor',name:'Visitor',portrait:'other.webp'}},
      {text:'Narration',speaker:null},
    ],
  };
  const frame=renderStoryFrame(script,0);
  assert.match(frame,/data-expression="smile" data-pose="wave"/);
  assert.match(frame,/src="second.webp"/);
  assert.doesNotMatch(frame,/<alert>|<name>|<old>|<reply>|display:none|first.webp|other.webp/);
  assert.match(frame,/&lt;reply&gt;/);
  assert.match(frame,/data-action="story-skip"/);
  assert.match(frame,/data-action="story-auto"/);
  const next=renderStoryFrame(script,1);
  assert.match(next,/data-speaker="visitor"/);
  assert.match(next,/src="other.webp"/);
  assert.doesNotMatch(next,/story-choices|first.webp|second.webp/);
  assert.doesNotMatch(renderStoryFrame(script,2),/story-speaker|story-portrait/);
});
