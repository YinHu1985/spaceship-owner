import { getActiveContract, acceptContract, deliverContract, surveySite, cancelContract } from '../../contracts.js';
import { renderContractBoard, renderCancellation, renderTaskJournal } from '../views/contracts.js';

export function createContractActions({ getState, getUI, host, act, render, navigate }) {
  function showJournal(button) {
    const ui = getUI();
    if (ui.page === 'battle') return;
    const pendingTrade = !!(ui.buy.length || ui.sell.length);
    host.show(renderTaskJournal(getState(),button?.dataset.section,{pendingTrade}), 'contract-modal');
  }

  function showBoard() {
    if (!getState().encounter) host.show(renderContractBoard(getState()), 'contract-modal');
  }

  function run(command, id, follow = false) {
    if (!act(command(getState(), id), { quiet:follow, showIncome:!follow })) return;
    host.close();
    getUI().selected = null;
    render();
    if (follow) showJournal();
  }

  function showRoute() {
    const state = getState(), job = getActiveContract(state);
    if (!job || state.encounter) return;
    const gate = state.sector + Math.sign(job.sector - state.sector);
    const local = job.sector === state.sector;
    const target = local ? job.target : state.map.nodes.find(n => n.type === 'gate' && n.targetSector === gate);
    if (!target) return;
    host.close();
    navigate('map', target.id);
  }

  return {
    contracts:showBoard,
    'task-journal':showJournal,
    'accept-contract': button => run(acceptContract, button.dataset.contract, true),
    'track-contract':showRoute,
    'survey-site': button => run(surveySite, button.dataset.contract, true),
    'deliver-contract': button => run(deliverContract, button.dataset.contract),
    'cancel-contract'(button) {
      const job = getActiveContract(getState());
      if (job && job.id === button.dataset.contract) host.show(renderCancellation(job), 'contract-cancel-modal');
    },
    'confirm-cancel-contract': button => run(cancelContract, button.dataset.contract),
    'dispatch-market'() { host.close(); navigate('commercial','shop'); },
    'dispatch-bay'() { host.close(); navigate('hangar', undefined, { fromContracts:true }); },
  };
}
