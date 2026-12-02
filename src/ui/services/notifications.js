import { icon } from '../../art.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
export function createNotifications({ document, audio, schedule = setTimeout, cancel = clearTimeout }) {
  let timer;
  function clear() {
    cancel(timer);
    timer = undefined;
    document.querySelector('#toast-root').className = '';
  }
  function notify(message, bad = false) {
    if (bad) audio.play('error');
    const root = document.querySelector('#toast-root');
    root.innerHTML = `${icon(bad ? 'close' : 'check',18)}<span>${escape(message)}</span>`;
    root.className = `visible ${bad ? 'bad' : ''}`;
    cancel(timer);
    timer = schedule(() => { root.className = ''; timer = undefined; }, 3600);
  }
  return { notify, clear, destroy: clear };
}
