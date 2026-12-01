import { icon } from './art.js';
const percent=value=>Math.round(Math.max(0,Math.min(1,Number(value)||0))*100);

export function renderAudioSettings(settings){
 return `<div class="settings-section audio-settings"><div class="audio-settings-heading"><h3>声音</h3><div class="audio-settings-actions"><button type="button" class="btn ${settings.muted?'subtle':'primary'}" data-action="audio-mute" aria-pressed="${settings.muted}">${settings.muted?'已静音 · 开启声音':'声音已开启 · 静音'}</button><button type="button" class="context-help" data-action="context-help" data-topic="audio" aria-label="声音说明">${icon('help',15)}</button></div></div>${[['music','背景音乐'],['effects','音效']].map(([key,label])=>`<label class="audio-volume" for="audio-${key}"><span>${label}</span><input id="audio-${key}" data-audio-setting="${key}" type="range" min="0" max="100" step="1" value="${percent(settings[key])}" aria-label="${label}音量"><output for="audio-${key}">${percent(settings[key])}%</output></label>`).join('')}</div>`;
}
