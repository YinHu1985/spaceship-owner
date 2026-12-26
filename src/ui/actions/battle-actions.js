export function createBattleActions({getUI,battle,dialogs}) {
  return {
    'arena-select': button => battle.selectOpponent(button.dataset.opponent),
    'arena-start': button => battle.challenge(button.dataset.opponent),
    'encounter-loadout': () => dialogs.prepareLoadout(),
    'encounter-open': () => dialogs.openEncounter(),
    'battle-bay': () => battle.toggleBay(),
    'battle-module': button => battle.selectModule(button.dataset.moduleId),
    'module-mode': button => battle.changeModuleMode(button.dataset.moduleId,button.dataset.mode),
    'bind-weapon': button => battle.changeWeaponBinding(button.dataset.slot,button.dataset.moduleId),
    'activate-ability': () => battle.useAbility(),
    'hotkey-fire': button => battle.fireBoundWeapon(button.dataset.slot),
    'fire-weapon': button => battle.manualFire(button.dataset.moduleId),
    'flight-mode'(button) { const ui=getUI();ui.autoPreferred=button.dataset.mode==='auto';if(!ui.autoPreferred)ui.battleSpeed=1;dialogs.openEncounter(); },
    'flight-speed'(button) { getUI().battleSpeed=Number(button.dataset.speed);dialogs.openEncounter(); },
    'toggle-auto': () => battle.toggleAutopilot(),
    'battle-speed': button => battle.setSpeed(Number(button.dataset.speed)),
    'battle-report': button => battle.openReport(button?.dataset.reportSource),
    'battle-report-back': () => battle.closeReport(),
    fight: () => battle.launch(), escape: () => battle.escape(),
    rescue: () => battle.requestRescue(), 'confirm-rescue': () => battle.confirmRescue(),
    pause: () => battle.pause(), resume: () => battle.resume(), retreat: () => battle.retreat(),
  };
}
