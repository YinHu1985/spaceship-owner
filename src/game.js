/** Legacy entry point. New hosts use domain.js and inject their own storage adapter. */
export * from './domain.js';
export { SAVE_KEY, saveGame, loadGame } from './platform/save-storage.js';
