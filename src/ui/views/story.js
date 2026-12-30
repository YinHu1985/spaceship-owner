import { icon } from '../../art.js';
import { esc } from '../view-helpers.js';

// The script supplies plain text. A line can replace the current speaker,
// including an explicit null for narration, or change just the portrait.
export function renderStoryFrame(script,index) {
  const line=script.lines[index];
  const source=line.source??script.source,title=line.title??script.title;
  const speaker=line.speaker===undefined?script.speaker:line.speaker;
  const portrait=line.portrait??speaker?.portrait;
  const color=/^#[\da-f]{6}$/i.test(speaker?.color)?speaker.color:'#edcf94';
  const choices=line.choices?.length?line.choices:null;
  const last=line.next===null||(line.next===undefined&&index===script.lines.length-1);
  const prompt=choices?'请选择':last?'结束':'继续';
  return `<div class="story-frame" style="--voice:${color}" data-speaker="${esc(speaker?.id)}"
      data-expression="${esc(line.expression||'default')}" data-pose="${esc(line.pose||'default')}">
    ${portrait?`<img class="story-portrait" src="${esc(portrait)}" alt="" draggable="false">`:''}
    ${line.illustration?`<img class="story-illustration" src="${esc(line.illustration)}" alt="${esc(title)}" draggable="false">`:''}
    <header class="story-heading">
      <div class="story-channel">
        ${source?`<span>${icon('scan',17)}<b>${esc(source)}</b></span>`:''}
        ${title?`<strong>${esc(title)}</strong>`:''}
      </div>
      <div class="story-controls">
        <button type="button" data-action="story-auto" aria-pressed="false">${icon('play',17)}自动</button>
        <button type="button" data-action="story-skip">${icon('fast',17)}跳过</button>
      </div>
    </header>
    <button type="button" class="story-box" data-action="story-next" aria-label="${esc(speaker?.name)} ${esc(line.text)} · ${prompt}">
      ${speaker?.name?`<span class="story-speaker">
        <span class="story-signal" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
        <strong>${esc(speaker.name)}</strong>${speaker.role?`<span>${esc(speaker.role)}</span>`:''}
      </span>`:''}
      <span class="story-text">${esc(line.text)}</span>
      <span class="story-prompt" aria-hidden="true">${prompt}${icon('chevron',16)}</span>
    </button>
    ${choices?`<div class="story-choices" role="group" aria-label="对话选项">
      ${choices.map(({label},i)=>`<button type="button" data-action="story-choice" data-choice="${i}">
        <span>${esc(label)}</span>${icon('chevron',18)}</button>`).join('')}
    </div>`:''}
  </div>`;
}
