import { getActiveContract, acceptContract, deliverContract, surveySite, cancelContract } from '../../contracts.js';
import { isLocationServiceAvailable } from '../../campaign-pressure.js';
import { contractRouteTarget, renderContractBoard, renderCancellation, renderTaskJournal } from '../views/contracts.js';

export function createContractActions({ getState, getUI, host, act, render, navigate, closeJournal = () => host.close() }) {
  const tradePending = () => !!(getUI?.().buy?.length || getUI?.().sell?.length);
  const blocked = () => tradePending() || getState().encounter || getState().pendingLoot?.length;
  let selectedId;
  function showJournal(section='contracts',id) {
    const ui = getUI();
    if (ui.page === 'battle') return;
    if (id || ui.modal !== 'contract-modal journal-modal') selectedId = id ?? ui.trackedContract;
    host.show(renderTaskJournal(getState(),section,{pendingTrade:tradePending(),selectedId,ui}), 'contract-modal journal-modal');
  }

  function showBoard() {
    if (!blocked() && isLocationServiceAvailable(getState(),'contracts'))
      host.show(renderContractBoard(getState()), 'contract-modal');
  }

  function run(command,id,follow=false) {
    if (blocked() || !act(command(getState(), id), { quiet:follow, showIncome:!follow })) return;
    host.close();
    getUI().selected = null;
    if (follow) getUI().trackedContract = id;
    else if (getUI().trackedContract === id) getUI().trackedContract = null;
    render();
    if (follow) showJournal('contracts',id);
  }

  function showRoute(button) {
    const state = getState(), job = getActiveContract(state,button?.dataset.contract ?? selectedId);
    if (!job || blocked()) return;
    const targetId = contractRouteTarget(state,job)?.id ?? (state.map.instanceId ? state.map.currentId : null);
    if (!targetId) return;
    const ui = getUI?.();
    if (ui) ui.trackedContract = job.id;
    // Marking a destination while docked leaves the underlying page in place.
    closeJournal();
    navigate('map', targetId);
  }

  return {
    contracts:showBoard,
    'voyage-log':()=>showJournal('records'),
    'task-journal':button=>showJournal(button?.dataset.section,button?.dataset.contract),
    'accept-contract': button => run(acceptContract, button.dataset.contract, true),
    'track-contract':showRoute,
    'survey-site': button => run(surveySite, button.dataset.contract, true),
    'deliver-contract': button => run(deliverContract, button.dataset.contract),
    'cancel-contract'(button) {
      const job = getActiveContract(getState(),button.dataset.contract);
      if (job && !blocked()) host.show(renderCancellation(job), 'contract-cancel-modal');
    },
    'confirm-cancel-contract': button => run(cancelContract, button.dataset.contract),
    'dispatch-market'(button) {
      const job = getActiveContract(getState(),button.dataset.contract);
      if (blocked() || !job?.present || !job.sourcing || !isLocationServiceAvailable(getState(),'trade')) return;
      host.close();
      navigate('commercial','shop');
    },
    'dispatch-bay'() {
      if (blocked()) return;
      host.close();
      navigate('hangar', undefined, { fromContracts:true });
    },
  };
}
