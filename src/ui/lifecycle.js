/** Own event subscriptions explicitly; importing a controller never installs listeners. */
export function createEventScope() {
  const removers = [];
  return {
    listen(target, type, handler, options) {
      if (!target?.addEventListener) return;
      target.addEventListener(type, handler, options);
      removers.push(() => target.removeEventListener(type, handler, options));
    },
    clear() {
      for (const remove of removers.splice(0).reverse()) remove();
    },
  };
}
