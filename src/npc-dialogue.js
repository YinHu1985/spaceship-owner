/** Presentation only: conversation choices never change money or relationships. */
import { icon } from './art.js';
import { npcPortrait, captainPortrait } from './npc-portrait.js';
import { getNpcDialogue } from './npcs.js';
import { normalizeShipIdentity, SHIP_COLORS } from './player-art.js';

const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function renderNpcDialogue(npc,{player={},topic='greeting',rumor}={}) {
  const dialogue=getNpcDialogue(npc,{topic});
  if(!dialogue)return '';
  const ship=normalizeShipIdentity(player),chatting=dialogue.topic==='rumor';
  const accent=/^#[\da-f]{3,8}$/i.test(npc.accent||'')?npc.accent:'#8bbfd3';
  const hail=npc.scene==='wild'?'这里是短波频道，能收到我的信号吗？':'刚靠上泊位，方便核对一下货单吗？';
  const playerLine=chatting?'最近航路上有什么消息？':hail;
  const lead=chatting && rumor;
  const reply=lead ? `给你传个坐标。${lead.message}` : dialogue.text;
  const note=lead ? `<small class="muted">已记入航行日志 · 第 ${escape(lead.expiresDay)} 周失效 · 到访后可查地点详情</small>` : '';
  const options=dialogue.actions.map(action=>{
    const isTrade=action.id==='trade',isChat=action.id==='chat';
    const event=isTrade?'npc-trade':isChat?(chatting?'npc-talk':'npc-chat'):'close-modal';
    const label=isChat&&chatting?'回到正题':isTrade&&npc.stockLabel?action.label+' · '+npc.stockLabel:action.label;
    const glyph=isTrade?'trade':isChat?'scan':'close';
    return `<button type="button" class="npc-conversation-option${isTrade?' is-trade':''}${action.id==='leave'?' is-leave':''}" data-action="${event}" data-npc="${escape(npc.id)}"><span class="npc-option-icon" aria-hidden="true">${icon(glyph,18)}</span><span class="npc-option-label">${escape(label)}</span><span class="npc-option-arrow" aria-hidden="true">›</span></button>`;
  }).join('');
  return `<div class="npc-conversation" style="--npc-accent:${accent};--captain-accent:${SHIP_COLORS[ship.color].light}">
    <header class="npc-conversation-channel"><span>${icon('scan',16)}${npc.scene==='wild'?'近距通讯':'站内频道'}</span><span>${escape(npc.locationName||'本地通讯')}</span></header>
    <div class="npc-conversation-layout">
      <aside class="npc-contact">
        <div class="npc-contact-portrait">${npcPortrait(npc)}<span class="npc-contact-corner" aria-hidden="true"></span></div>
        <div class="npc-contact-identity"><span class="npc-contact-role">${escape(npc.role)}</span><h2>${escape(npc.name)}</h2><span class="npc-contact-relation"><i aria-hidden="true"></i>友好</span></div>
      </aside>
      <div class="npc-conversation-body">
        <ol class="npc-conversation-lines" aria-label="双方对话">
          <li class="npc-conversation-turn is-player"><span class="npc-captain-portrait">${captainPortrait(SHIP_COLORS[ship.color].light)}</span><div><span class="npc-speaker">你 <small>· ${escape(ship.name)}号舰长</small></span><p>${escape(playerLine)}</p></div></li>
          <li class="npc-conversation-turn is-contact"><span class="npc-speaker">${escape(npc.name)}</span><p>${escape(reply)}</p>${note}</li>
        </ol>
        <div class="npc-conversation-choices" role="group" aria-label="对话选项">${options}</div>
      </div>
    </div>
  </div>`;
}
