import { investigate, isResourceActivity } from '../../investigation.js';
import { visitEvent } from '../../visit-events.js';
import { renderEvent } from '../views/events.js';

/** Only explicit player actions open events. Rendering or resuming a page cannot trigger one. */
export function createEventController({getState,getUI,map,host,act,render,catalog}) {
  let pending = null;

  function run(context, selection = null) {
    const state = getState(), ui = getUI();
    const survey = context.trigger === 'investigation';
    const result = survey
      ? investigate(state, context.nodeId, selection, catalog)
      : visitEvent(state, context, selection, catalog);
    if (result.event) {
      pending = {context, key:result.event.key};
      host.show(renderEvent(result.event,state.ship,{collecting:survey && isResourceActivity(state)}),'event-modal');
      return true;
    }
    if (!survey && !selection) return false;
    if (!act(result,{quiet:!result.contractId})) return false;
    pending = null;
    if (selection) host.close();
    if (survey) ui.node = context.nodeId;
    render();
    return true;
  }

  function visit(trigger, npcId) {
    const ui = getUI();
    if (ui.modal && ui.modal !== 'npc-dialogue-modal') return false;
    return run({trigger, npcId, nodeId:getState().map.currentId, facility:ui.facility});
  }
  return {
    visit,
    actions:{
      investigate(button) {
        const ui = getUI(), nodeId = button.dataset.site;
        if (ui.page !== 'map' || ui.mapView !== 'local' || map.isActive() || ui.modal || !nodeId) return;
        run({trigger:'investigation',nodeId});
      },
      'event-choice'(button) {
        const choiceId = button.dataset.choice;
        if (getUI().modal !== 'event-modal' || !pending || !choiceId) return;
        run(pending.context, {key:pending.key,choiceId});
      },
    },
  };
}
