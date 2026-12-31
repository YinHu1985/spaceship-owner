import { createGame } from '../voyage.js';
import { createBrowserSaveLibrary } from '../platform/browser-saves.js';
import { createBrowserFiles } from '../platform/browser-files.js';
import { createGameAudio } from '../audio.js';
import { createFlightSettings } from '../flight-settings.js';
import { createMapPreferences } from '../map-view.js';
import { createGameApplication } from './application.js';

const applications=new WeakMap();
/** Browser composition only; reusable UI modules never create global services on import. */
export function mountBrowserGame({document,window}) {
  applications.get(document)?.destroy();
  let storage,locks;
  try{storage=window.localStorage;}catch{storage=null;}
  try{locks=window.navigator?.locks;}catch{locks=null;}
  const application=createGameApplication({
    document,window,state:createGame(),library:createBrowserSaveLibrary(storage,locks),
    files:createBrowserFiles({document,window}),
    audio:createGameAudio({storage,document,timers:window}),
    flightSettings:createFlightSettings({storage}),mapPreferences:createMapPreferences(storage),
  });
  applications.set(document,application);application.mount();return application;
}
