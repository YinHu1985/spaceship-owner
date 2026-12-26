/** Titles and subtitles are text. Only the explicitly named HTML slots accept markup. */
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function renderPageHeading(eyebrow,title,actionsHtml='',selectorHtml='') {
  return `<div class="page-heading"><div><span class="eyebrow">${escape(eyebrow)}</span><h1>${escape(title)}</h1></div>${selectorHtml}<div class="page-actions">${actionsHtml}</div></div>`;
}
export function renderPanelHeading(title,subtitle='',actionsHtml='') {
  return `<div class="panel-heading"><div><h2>${escape(title)}</h2>${subtitle?`<span>${escape(subtitle)}</span>`:''}</div>${actionsHtml}</div>`;
}
