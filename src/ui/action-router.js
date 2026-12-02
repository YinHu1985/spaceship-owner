/** Named UI commands, assembled once; duplicate ownership is an integration error. */
export function createActionRouter(...groups) {
  const handlers = new Map();
  for (const group of groups) for (const [name, handler] of Object.entries(group)) {
    if (handlers.has(name)) throw new Error(`Duplicate UI action: ${name}`);
    if (typeof handler !== 'function') throw new TypeError(`Invalid UI action: ${name}`);
    handlers.set(name, handler);
  }
  return {
    dispatch(name, element, event) {
      if (!handlers.has(name)) return false;
      handlers.get(name)(element, event);
      return true;
    },
    has: name => handlers.has(name),
  };
}
