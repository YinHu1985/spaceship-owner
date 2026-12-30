export function createBattleActions({getUI,battle,dialogs}) {
  function refreshFlightControls(action) {
    const ui=getUI();
    if(ui.page==='commercial'&&ui.facility==='arena')battle.refreshArenaControls(action);
    else dialogs.openEncounter();
  }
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
    'escort-ability': button => battle.useEscortAbility(Number(button.dataset.escortIndex)),
    'escort-ability-mode': button => battle.setEscortAbilityMode(Number(button.dataset.escortIndex),button.dataset.mode),
    'hotkey-fire': button => battle.fireBoundWeapon(button.dataset.slot),
    'fire-weapon': button => battle.manualFire(button.dataset.moduleId),
    'flight-mode'(button) {
      const ui=getUI(),mode=button.dataset.mode;
      if(!['auto','manual'].includes(mode))return;
      ui.autoPreferred=mode==='auto';
      if(!ui.autoPreferred)ui.battleSpeed=1;
      refreshFlightControls('flight-mode');
    },
    'flight-speed'(button) {
      const ui=getUI(),speed=Number(button.dataset.speed);
      if(!ui.autoPreferred||![1,2,4].includes(speed))return;
      ui.battleSpeed=speed;
      refreshFlightControls('flight-speed');
    },
    'toggle-auto': () => battle.toggleAutopilot(),
    'power-priority': button => battle.setPowerPriority(button.dataset.priority),
    'manual-escort-policy': button => battle.setManualEscortPolicy(button.dataset.policy),
    'battle-speed': button => battle.setSpeed(Number(button.dataset.speed)),
    'battle-report': button => battle.openReport(button?.dataset.reportSource),
    'battle-report-back': () => battle.closeReport(),
    fight: () => battle.launch(), escape: () => battle.escape(),
    rescue: () => battle.requestRescue(), 'confirm-rescue': () => battle.confirmRescue(),
    pause: () => battle.pause(), resume: () => battle.resume(), retreat: () => battle.retreat(),
  };
}
