import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/voyage.js';
import { createSaveLibrary, SAVE_KEY } from '../src/platform/save-storage.js';

function memoryStorage() {
  const values = new Map();
  return {
    values,
    get length() { return values.size; },
    key: i => [...values.keys()][i] ?? null,
    getItem: key => values.get(key) ?? null,
    setItem: (key,value) => values.set(key,String(value)),
    removeItem: key => values.delete(key),
  };
}

test('manual saves, independent autosaves and the original voyage share newest-first ordering', () => {
  const storage = memoryStorage();
  const before = JSON.stringify(createGame(1));
  storage.setItem(SAVE_KEY, before);
  storage.setItem('frontier-quality','high');
  const frozen = {now:() => 12345};
  const library = createSaveLibrary(storage, frozen);
  const legacy = library.latest();
  assert.equal(legacy.kind,'legacy');
  assert.equal(legacy.savedAt,0);
  assert.equal(legacy.ruleset,'invasion');
  const state = createGame(2,{ruleset:'open',sectorSize:200});
  const original = JSON.stringify(state);
  const auto = library.write(state);
  const manual = library.write(state,{kind:'manual',name:'  星门前  '});
  assert.equal(JSON.stringify(state), original);
  assert.notEqual(auto.state,state);
  assert.equal(manual.name,'星门前');
  assert.equal(manual.ruleset,'open');
  state.credits += 900;
  const fresh = createSaveLibrary(storage, frozen);
  const continued = fresh.write(state,{id:auto.id});
  const other = fresh.write(createGame(3));
  assert.equal(continued.id,auto.id);
  assert.ok(auto.savedAt < manual.savedAt && manual.savedAt < continued.savedAt && continued.savedAt < other.savedAt);
  assert.equal(other.ruleset,'invasion');
  assert.equal(library.latest().id,other.id);
  assert.deepEqual(fresh.list().map(entry => entry.id),[other.id,auto.id,manual.id,legacy.id]);
  assert.equal(library.read(auto.id).state.credits,state.credits);
  const loaded = library.read(manual.id).state;
  assert.equal(loaded.map,loaded.sectorMaps[1]);
  assert.equal(loaded.credits,manual.state.credits);
  loaded.credits = 0;
  assert.equal(library.read(manual.id).state.credits,manual.state.credits);
  const revised = fresh.write(other.state,{kind:'manual',id:manual.id,name:'替换后'});
  assert.equal(revised.ruleset,'invasion');
  assert.equal(library.latest().name,'替换后');
  assert.equal(library.list().length,4);
  assert.equal(storage.getItem(SAVE_KEY),before);
  assert.equal(library.remove(manual.id),true);
  assert.equal(library.latest().id,other.id);
  assert.equal(library.remove(manual.id),false);
  assert.equal(storage.getItem('frontier-quality'),'high');
});

test('corrupt and unsupported saves remain visible, deletable and ineligible for Continue or overwrite', () => {
  const storage = memoryStorage();
  const library = createSaveLibrary(storage);
  assert.deepEqual(library.list(),[]);
  assert.equal(library.latest(),null);
  const earlier = library.write(createGame(19));
  const latest = library.write(createGame(20,{ruleset:'open'}),{kind:'manual',name:'勘探'});
  const key = [...storage.values.keys()].find(key => key.endsWith(latest.id));
  const envelope = JSON.parse(storage.getItem(key));
  envelope.state.version = 999;
  storage.setItem(key,JSON.stringify(envelope));
  storage.setItem(SAVE_KEY,'{bad-json');
  const before = new Map(storage.values);
  assert.deepEqual(library.list().map(e => [e.kind,e.status,e.ruleset]),[
    ['manual','invalid','open'],['auto','loaded','invasion'],['legacy','invalid',null],
  ]);
  assert.equal(library.read(latest.id).state,null);
  assert.equal(library.latest().id,earlier.id);
  assert.equal(library.write(earlier.state,{kind:'manual',id:latest.id}),null);
  assert.equal(library.write(earlier.state,{id:'legacy'}),null);
  assert.deepEqual(storage.values,before);
  storage.setItem(SAVE_KEY,JSON.stringify({...earlier.state,version:999}));
  assert.equal(library.read('legacy').ruleset,'invasion');
  assert.equal(library.read('legacy').status,'invalid');
  storage.setItem(key,'');
  assert.equal(library.read(latest.id).status,'invalid');
  assert.equal(library.remove(earlier.id),true);
  assert.equal(library.latest(),null);
  assert.equal(library.remove(latest.id),true);
  assert.equal(library.remove('legacy'),true);
  assert.equal(storage.length,0);
});

test('bad input, missing slots, type mismatches and unrelated keys cannot destroy a save', () => {
  const storage = memoryStorage(), library = createSaveLibrary(storage);
  const state = createGame(12);
  const valid = library.write(state);
  storage.setItem('frontier-audio','volume');
  const before = new Map(storage.values);
  for (const id of ['frontier-audio','',SAVE_KEY,'../frontier-audio','manual-missing','__proto__',{}]) {
    assert.equal(library.read(id),null);
    assert.equal(library.remove(id),false);
    assert.equal(library.write(state,{id}),null);
  }
  assert.equal(library.write(state,{kind:'legacy'}),null);
  assert.equal(library.write(state,{kind:'manual',id:valid.id}),null);
  assert.equal(library.write({...state,version:3},{id:valid.id}),null);
  const circular = {};
  circular.self = circular;
  assert.equal(library.write(circular,{id:valid.id}),null);
  assert.deepEqual(storage.values,before);
});

test('quota and host-access failures leave the last readable save intact', () => {
  const storage = memoryStorage(), library = createSaveLibrary(storage);
  const state = createGame(15), saved = library.write(state);
  const before = new Map(storage.values);
  storage.setItem = () => { throw Error('quota'); };
  storage.removeItem = () => { throw Error('denied'); };
  state.credits += 100;
  assert.equal(library.write(state,{id:saved.id}),null);
  assert.equal(library.write(state,{kind:'manual'}),null);
  assert.equal(library.remove(saved.id),false);
  assert.deepEqual(storage.values,before);
  assert.equal(library.latest().state.credits,saved.state.credits);
  storage.getItem = () => { throw Error('denied'); };
  for (const denied of [library,createSaveLibrary(null),createSaveLibrary({get length(){throw Error('denied');}})]) {
    assert.deepEqual(denied.list(),[]);
    assert.equal(denied.unavailable(),true);
    assert.equal(denied.read(saved.id),null);
    assert.equal(denied.latest(),null);
    assert.equal(denied.write(state),null);
    assert.equal(denied.remove(saved.id),false);
  }
  assert.deepEqual(storage.values,before);
});
