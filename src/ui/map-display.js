/** Map display values and HTML controls; independent of storage and viewport events. */
export const MAP_VIEW_STORAGE_KEY='frontier-map-preferences';
export const MAP_ZOOM_LIMITS=Object.freeze({min:.15,max:2.4,step:.2});
export const MAP_DISPLAY_PRESETS=Object.freeze({
  clean:Object.freeze({names:'none',markers:false,difficulty:false,routes:false,regions:false}),
  simple:Object.freeze({names:'focus',markers:true,difficulty:false,routes:true,regions:false}),
  full:Object.freeze({names:'all',markers:true,difficulty:true,routes:true,regions:true}),
});
export const MAP_KINDS=Object.freeze(['local','sectors']);
export const CHART_LAYERS=Object.freeze(['ports','gates','surveys','resources','rifts']);
export const DEFAULT_SECTOR_PREFERENCES=Object.freeze({zoom:1,autoFit:true,...MAP_DISPLAY_PRESETS.simple});
export const DEFAULT_MAP_PREFERENCES=Object.freeze({...DEFAULT_SECTOR_PREFERENCES,names:'all',
  ...Object.fromEntries(CHART_LAYERS.map(key=>[key,true]))});
export const localPreferenceKey=state=>state.map?.instanceId?'instance':'local';
export const legendLayers=instance=>instance?['surveys']:CHART_LAYERS;
const OPTIONS=['markers','difficulty','routes','regions'];
export const validMapKind=kind=>MAP_KINDS.includes(kind)?kind:'local';
const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

export function clampMapZoom(value) {
  const number=Number(value);
  return Number.isFinite(number)?Math.round(Math.max(MAP_ZOOM_LIMITS.min,Math.min(MAP_ZOOM_LIMITS.max,number))*1000)/1000:1;
}
export function normalizeMapPreferences(value={},kind='local') {
  const result={...(kind==='sectors'?DEFAULT_SECTOR_PREFERENCES:DEFAULT_MAP_PREFERENCES)};
  if(!value||typeof value!=='object'||Array.isArray(value))return result;
  if(typeof value.zoom==='number'&&Number.isFinite(value.zoom))result.zoom=clampMapZoom(value.zoom);
  if(typeof value.autoFit==='boolean')result.autoFit=value.autoFit;
  if(['none','focus','all'].includes(value.names))result.names=value.names;
  for(const key of OPTIONS)if(typeof value[key]==='boolean')result[key]=value[key];
  if(kind!=='sectors')for(const key of CHART_LAYERS)if(typeof value[key]==='boolean')result[key]=value[key];
  return result;
}
export function matchesMapPreset(settings,preset){return Object.entries(preset).every(([key,value])=>settings[key]===value);}

/** Menus use separate data-map-* actions so normal game actions remain untouched. */
export function renderMapControls(kind,preferences,{showDifficulty=true}={}) {
  kind=validMapKind(kind);const prefs=normalizeMapPreferences(preferences,kind),kindLabel=kind==='sectors'?'星区总览':'本区星图';
  const attributes=`data-map-kind="${kind}"`;
  return `<div class="map-toolbar" data-map-controls="${kind}" role="group" aria-label="${kindLabel}显示控制">
    <div class="map-zoom-controls" role="group" aria-label="地图缩放">
      <button type="button" data-map-action="zoom-out" ${attributes} aria-label="缩小地图" data-hint="缩小地图"${prefs.zoom<=MAP_ZOOM_LIMITS.min?' disabled':''}>−</button>
      <button type="button" class="map-zoom-value" data-map-action="zoom-reset" ${attributes} aria-label="恢复地图原始比例" data-hint="恢复 100%"><output data-map-zoom-value>${Math.round(prefs.zoom*100)}%</output></button>
      <button type="button" data-map-action="zoom-in" ${attributes} aria-label="放大地图" data-hint="放大地图"${prefs.zoom>=MAP_ZOOM_LIMITS.max?' disabled':''}>＋</button>
      <button type="button" class="map-fit-control" aria-pressed="${prefs.autoFit}" data-map-action="fit" ${attributes}>适应</button>
    </div>
    <details class="map-display-menu"><summary aria-label="地图显示设置"><svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14M7 3v4m6 1v4m-6 1v4" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>显示</summary>
      <div class="map-display-popover">
        <div class="map-display-presets" role="group" aria-label="地图信息预设">${[['clean','纯净'],['simple','简洁'],['full','详细']].map(([key,label])=>`<button type="button" data-map-action="preset" data-map-preset="${key}" ${attributes} aria-pressed="${matchesMapPreset(prefs,MAP_DISPLAY_PRESETS[key])}">${label}</button>`).join('')}</div>
        <label class="map-name-option"><span>名称</span><select data-map-option="names" ${attributes} aria-label="地图名称显示">${[['none','隐藏'],['focus','选中 / 悬停'],['all','全部']].map(([value,label])=>`<option value="${value}"${prefs.names===value?' selected':''}>${label}</option>`).join('')}</select></label>
        ${[['markers',kind==='sectors'?'编号与位置':'功能标记'],['difficulty','难度'],['routes',kind==='sectors'?'星门连线':'航路'],['regions',kind==='sectors'?'区域注记':'区域名称']].filter(([key])=>key!=='difficulty'||showDifficulty).map(([key,label])=>`<label class="map-display-option"><span>${escape(label)}</span><input type="checkbox" data-map-option="${key}" ${attributes}${prefs[key]?' checked':''}></label>`).join('')}
      </div>
    </details>
  </div>`;
}

