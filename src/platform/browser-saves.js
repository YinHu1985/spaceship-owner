import { createSaveLibrary } from './save-storage.js';

// localStorage has no atomic compare-and-swap. Only one live tab may update
// an existing autosave in place. Other tabs keep playing in their own copy.
// The version check in the storage adapter also covers old or unlocked tabs.
export function createBrowserSaveLibrary(storage,locks) {
  if(!locks?.request)return createSaveLibrary(storage);

  let active=null;
  const library=createSaveLibrary(storage,{
    canUpdateAuto:id=>active?.id===id && active.writable,
  });
  function activate(id,created=false) {
    if(active?.id===id)return;
    active?.release?.();
    active=null;
    if(!id)return;
    // A fresh random key is already ours. Opening an existing checkpoint
    // must wait for the lock decision, even for an immediate tutorial save.
    const claim=active={id,pending:!created,writable:created};
    function ready(writable) {
      if(active!==claim)return;
      claim.writable=writable;
      claim.pending=false;
      claim.retry?.();
      claim.retry=null;
    }
    try {
      locks.request('starhold-slot:'+id,{ifAvailable:true},lock=>{
        if(active!==claim)return;
        const held=lock && new Promise(resolve=>{claim.release=resolve;});
        ready(!!lock);
        return held;
      }).catch(()=>ready(true));
    } catch { ready(true); }
  }
  return {
    ...library,activate,
    write(state,options) {
      if(active?.pending && options?.id===active.id)return null;
      return library.write(state,options);
    },
    retryWhenReady(retry) {
      if(!active?.pending)return false;
      active.retry=retry;
      return true;
    },
  };
}
