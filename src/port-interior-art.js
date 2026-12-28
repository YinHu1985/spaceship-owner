/** Local backplates. Both trading areas look onto the same freight deck.
 * Only the currently visited scene is sent to the browser. */
const plates = { overview:'port', shop:'market', market:'market', yard:'yard', arena:'yard', gate:'gate' };

export function facilityArt(facility) {
  const plate = Object.hasOwn(plates, facility) ? plates[facility] : plates.overview;
  return `<img class="facility-art" src="./src/assets/scenes/${plate}.webp" alt="" draggable="false" decoding="async">`;
}
