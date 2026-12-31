/** Permanent charts can be documented without an active scan, or vice versa.
 * Missing settings retain the original defaults for each campaign. */
export function getChartRules(source) {
  const config=source?.campaign?.config??source?.config??source;
  const open=config?.ruleset==='open';
  return {
    fullExploration:typeof config?.fullExploration==='boolean'?config.fullExploration:!open,
    fogOfWar:typeof config?.fogOfWar==='boolean'?config.fogOfWar:open,
  };
}
