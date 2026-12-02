import { createGame } from '../voyage.js';
import { createSaveRepository } from '../platform/save-storage.js';
import { createBrowserFiles } from '../platform/browser-files.js';
import { createGameAudio } from '../audio.js';
import { createFlightSettings } from '../flight-settings.js';
import { createMapPreferences } from '../map-view.js';
import { createGameApplication } from './application.js';

const applications=new WeakMap();
/** Browser composition only; reusable UI modules never create global services on import. */
export function mountBrowserGame({document,window}) {
  applications.get(document)?.destroy();
  let storage;try{storage=window.localStorage;}catch{storage=null;}
  const repository=createSaveRepository(storage),loaded=repository.load();
  const application=createGameApplication({
    document,window,state:loaded||createGame(),hasSave:!!loaded,repository,
    files:createBrowserFiles({document,window}),
    audio:createGameAudio({storage,document,timers:window}),
    flightSettings:createFlightSettings({storage}),mapPreferences:createMapPreferences(storage),
  });
  applications.set(document,application);application.mount();return application;
}
