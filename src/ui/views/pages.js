import { renderFleetPage } from './fleet.js';
import { renderHangar } from './hangar.js';
import { renderMapPage, renderSectorPage } from './map.js';
import { renderCommercialPage } from './port.js';
import { renderTradePage, renderRefitPage, renderUpgradePage } from './commerce.js';
import { renderBattlePage } from './battle.js';
import { renderCatalogPage } from './catalog.js';

/** Page selection is data-driven; individual views do not navigate or bind events. */
const pages = {
  hangar: renderHangar, fleet: renderFleetPage,
  map: props => props.ui.mapView === 'sectors' ? renderSectorPage(props) : renderMapPage(props),
  commercial: renderCommercialPage, trade: renderTradePage, refit: renderRefitPage,
  upgrade: renderUpgradePage, catalog: renderCatalogPage, battle: renderBattlePage,
};
export function renderPage(props) {
  const view = pages[props.ui.page];
  if (!view) throw new Error(`Unknown page: ${props.ui.page}`);
  return view(props);
}
export const isPage = name => Object.hasOwn(pages, name);
