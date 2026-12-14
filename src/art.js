/** Lightweight, self-contained vector art. No external assets or fonts. */
import { CATALOG } from './catalog.js';
import { renderDockedDrone, renderPlayerShip } from './player-art.js';

let svgId = 0;

export function icon(name, size = 20) {
  const paths = {
    cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4m6-4v4M9 18v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4"/><path d="M10 10h4v4h-4Z"/>',
    catalog: '<path d="M4 3h16v18H4Zm4 0v18M11 7h6m-6 5h6m-6 5h4"/>',
    fast: '<path d="m3 5 8 7-8 7Zm9 0 8 7-8 7ZM22 5v14"/>',
    ship: '<path d="m12 2 4 8 4 7-5-1-3 6-3-6-5 1 4-7Z"/><path d="M12 7v8m-4 4-1 3m9-3 1 3"/>',
    map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3Z"/><path d="M9 3v15m6-12v15"/><circle cx="15" cy="11" r="2"/>',
    trade: '<path d="M4 8h16m-4-4 4 4-4 4M20 16H4m4-4-4 4 4 4"/>',
    upgrade: '<path d="m6 11 6-7 6 7M12 4v16M5 20h14"/>',
    settings: '<path d="m10 3-1 3-3 1-3-1-1 3 2 2v3l-2 2 2 3 3-1 2 2 1 3h4l1-3 2-2 3 1 2-3-2-2v-3l2-2-2-3-3 1-3-1-1-3Z" transform="translate(0 -1) scale(1 .96)"/><circle cx="12" cy="12" r="3"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 8.5a2.5 2.5 0 0 1 5 .5c0 2-2.5 2-2.5 4m0 3h.01"/>',
    chevron: '<path d="m8 4 8 8-8 8"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    rotate: '<path d="M4 11a8 8 0 1 1 2 7M4 4v7h7"/>',
    cargo: '<path d="m3 7 9-4 9 4v11l-9 4-9-4Z"/><path d="m3 7 9 4 9-4M12 11v11M7 5l10 4"/>',
    bolt: '<path d="m13 2-9 12h7l-1 8 10-13h-8Z"/>',
    shield: '<path d="M12 2 3 6v6c0 5 9 10 9 10s9-5 9-10V6Z"/><path d="m8 12 3 3 5-6"/>',
    target: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/>',
    engine: '<path d="M8 3h8l2 12H6ZM8 15l-2 5m6-5v7m4-7 2 5M9 7h6m-5 4h4"/>',
    credits: '<path d="m12 2 9 5v10l-9 5-9-5V7Z"/><path d="M15 8h-4a4 4 0 0 0 0 8h4"/>',
    scrap: '<path d="m4 7 6-4 10 6-2 10-7 2-8-7Z"/><path d="m4 7 7 5 9-3m-9 3v9m-6-7 5 3m3-12 4 4"/>',
    fuel: '<path d="M5 3h10v18H5Zm0 7h10m-7-4h4m3 7h3v5a2 2 0 0 0 4 0V8l-4-4M3 21h14"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
    pause: '<path d="M8 5v14m8-14v14" stroke-width="4"/>',
    play: '<path d="m8 4 12 8-12 8Z"/>',
    home: '<path d="m3 10 9-7 9 7M5 9v12h14V9m-10 12v-8h6v8"/>',
    volume: '<path d="M4 9h4l5-5v16l-5-5H4Zm12-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
    save: '<path d="M4 3h13l4 4v14H3V3Zm3 0v6h9V3M7 21v-8h10v8"/>',
    reset: '<path d="M3 11a9 9 0 1 1 3 8M3 4v7h7"/>',
    beam: '<path d="M12 2v20M7 7v10m10-10v10M3 10v4m18-4v4"/>',
    missile: '<path d="M14 3c4-1 7 0 7 0s1 3 0 7L10 18l-4-4Z"/><path d="m14 3-6 1-4 5 5 1m12 0-1 6-5 4-1-5m-6 1-5 5m2-8-3 3m10 3-3 3"/><circle cx="16" cy="8" r="2"/>',
    kinetic: '<path d="M9 9 12 2l3 7v12H9Zm0 9h6M5 9v12M19 9v12"/>',
    armor: '<path d="m12 2 9 5v10l-9 5-9-5V7Z"/><path d="m12 6 5 3v6l-5 3-5-3V9Zm0 0v12M7 9l10 6m0-6L7 15"/>',
    antiAir: '<path d="m4 20 4-7 4 7m-7-3h6m1-10 5-5 5 5M17 2v11M3 5l2 2m4-5v3m10 12 2 2m-7 0v3"/>',
    expand: '<path d="M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6M3 3l6 6m12-6-6 6M3 21l6-6m12 6-6-6"/>',
    scan: '<path d="M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M3 12h18"/><circle cx="12" cy="12" r="4"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
    upload: '<path d="M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5"/>',
  };
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.cargo}</svg>`;
}

export function moduleArt(type) {
  const definition = CATALOG[type];
  type = definition?.family || type;
  const id = `mod-${++svgId}`;
  const steel = `url(#${id}-steel)`;
  const dark = '#24343d';
  const edge = '#6d858c';
  const teal = definition?.rarity && definition.rarity !== 'white' ? definition.color : '#75dfd0';
  const gold = '#e3b378';
  const body = (d) => `<path d="${d}" fill="${steel}" stroke="${edge}" stroke-width="1.2"/>`;
  const line = (d, color = '#80969a', w = 1.2) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round"/>`;
  const bolt = (x,y) => `<circle cx="${x}" cy="${y}" r="1.8" fill="#b2c6c7"/><circle cx="${x}" cy="${y}" r=".7" fill="#26373e"/>`;
  const ribs = (x,y,n,dx=0,dy=5) => Array.from({length:n},(_,i)=>line(`M${x+i*dx} ${y+i*dy}h12`,'#17282f',2)).join('');
  let viewBox = '0 0 100 100';
  let shadow = '<ellipse cx="50" cy="86" rx="30" ry="5" fill="#000" opacity=".2"/>';
  let art = '';
  switch (type) {
    case 'refit_conductor':
      art = body('M22 22h56v56H22Z')+`<path d="M30 32h40v10H39v15h31v11H30V47h31v-5H30Z" fill="#c1a56c" stroke="#ecd5a1" stroke-width="2"/>`+line('M32 14v8m18-8v8m18-8v8M32 78v8m18-8v8m18-8v8',gold,4);
      break;
    case 'refit_optics':
      art = `<path d="m50 14 32 19v35L50 87 18 68V33Z" fill="#183e50" stroke="#a9d8df" stroke-width="3"/><path d="m50 23 24 14v27L50 78 26 64V37Z" fill="#448294"/><path d="m50 23 2 28 22 13-24 14-24-14 22-13Z" fill="#9cddd7" opacity=".65"/>`+line('m27 38 22-12m-22 18 14-8','#dbf9f2',3);
      break;
    case 'refit_actuator':
      art = body('M16 39h11l6-12h34l6 12h11v22H73L67 73H33L27 61H16Z')+`<circle cx="50" cy="50" r="19" fill="#1a2b35" stroke="#b9b08f" stroke-width="7"/><circle cx="50" cy="50" r="9" fill="#708c99" stroke="#d3dfd9" stroke-width="3"/>`+line('M50 20v9m0 42v9M20 50h9m42 0h9',gold,5);
      break;
    case 'refit_weave':
      art = `<path d="m25 20 55 10-10 51-55-10Z" fill="#304347" stroke="#b1c6b2" stroke-width="3"/><path d="m32 22-9 50m22-48-9 51m22-48-9 50m22-47-9 49M22 33l55 10M20 46l54 10M17 59l54 10" stroke="#8ca994" stroke-width="4"/>`+line('m26 21 53 10','#e0dbc2',3);
      break;
    case 'refit_core':
      art = body('m27 17 46 0 13 33-13 33H27L14 50Z')+`<path d="m50 24 18 26-18 27-18-27Z" fill="#5989ac" stroke="#c0e1ef" stroke-width="3"/><path d="M50 24v53L41 50Z" fill="#d0edf3"/><path d="m20 50 8 0m44 0h8" stroke="#a4cde0" stroke-width="4"/>`;
      break;
    case 'emp':
      art = body('M26 18h48l10 15v42L68 88H32L16 75V33Z')+`<circle cx="50" cy="51" r="24" fill="#122832" stroke="${edge}" stroke-width="5"/><circle cx="50" cy="51" r="15" fill="#1f454c" stroke="${teal}" stroke-width="3"/><circle cx="50" cy="51" r="6" fill="${teal}"/>`+line('M50 18v15m0 36v17M16 51h16m36 0h16',teal,3)+ribs(27,22,2)+ribs(61,76,2);
      break;
    case 'siegebeam':
      viewBox='0 0 60 200';shadow='';
      art=body('M20 7h20v100l10 21v53l-10 12H20l-10-12v-53l10-21Z')+body('M12 55h10v76H12Zm26 0h10v76H38Z')+`<path d="M26 11h8v99h-8Z" fill="#eaa1b4"/><path d="M25 130h10v45H25Z" fill="#601b3d" stroke="${teal}" stroke-width="2"/><circle cx="30" cy="153" r="9" fill="#e99fbb"/>`+line('M20 12h20M17 139h26m-26 39h26',teal,3)+ribs(8,64,11)+ribs(40,64,11)+bolt(16,135)+bolt(44,135)+bolt(16,183)+bolt(44,183);
      break;
    case 'ore_titanium':
      art = body('m24 29 28-13 25 12 10 29-14 25-38 4-22-23Z')
        +`<path d="m24 29 27 11 1-24 25 12-8 23 18 6-29 9 15 16-38 4 7-26-29 3Z" fill="#526a76"/><path d="m27 36 11 5 5 16-12-4Zm30 13 10 3-6 12-11-6Zm2-24 9 5-6 10-8-6Z" fill="#9bb5bb"/>`
        +line('m25 30 27 10 18-10M52 40l-8 20-10 25m10-25 15 7 14 15','#293f4a',2)+line('m27 36 10 6m20 8 9 3','#d8dcd0',2);
      break;
    case 'superconducting_coil':
      art = body('M23 17h54l9 11v47l-9 9H23l-9-9V28Z')+`<ellipse cx="50" cy="49" rx="28" ry="24" fill="#17323d" stroke="#899fa7" stroke-width="7"/><ellipse cx="50" cy="49" rx="16" ry="13" fill="#10212e" stroke="#547b85" stroke-width="3"/>`
        +[0,1,2,3,4,5,6,7,8,9,10,11].map(i=>{const a=i*Math.PI/6;return line(`M${50+Math.cos(a)*20} ${49+Math.sin(a)*17}L${50+Math.cos(a)*29} ${49+Math.sin(a)*25}`,teal,3);}).join('')
        +body('M32 75h36v10H32Z')+line('M37 79h26','#203c48',3)+bolt(23,25)+bolt(77,25);
      break;
    case 'nav_chip':
      art = body('M24 18h52l8 9v49l-8 8H24l-8-8V27Z')+`<path d="M31 29h38v42H31Z" fill="#1b2b42" stroke="${teal}"/><path d="m50 34 13 13-13 19-13-19Z" fill="#596e92" stroke="#abb9d4"/><path d="m50 34 0 24 13-11Z" fill="${teal}"/>`
        +line('M20 36h8m-8 9h8m-8 9h8m-8 9h8m44-27h8m-8 9h8m-8 9h8m-8 9h8M36 22v5m9-5v5m10-5v5m9-5v5',teal,2)+bolt(24,76)+bolt(76,76);
      break;
    case 'antimatter_catalyst':
      art = body('M31 17h38l9 12v47L67 87H33L22 76V29Z')+body('M34 11h32v14H34Zm0 64h32v10H34Z')
        +`<path d="M31 30h38v40H31Z" fill="#152e3b" stroke="#748a9d"/><ellipse cx="50" cy="50" rx="14" ry="18" fill="#514878" stroke="#c0a7e0"/><ellipse cx="50" cy="50" rx="7" ry="11" fill="#dcc4f0"/><path d="M31 41h38m-38 18h38" stroke="#344c62" stroke-width="4"/>`
        +line('M25 33v34m50-34v34',teal,2)+line('M39 17h22m-22 67h22','#a5b8bd',2);
      break;
    case 'helium3':
      art = body('M32 22c0-11 36-11 36 0v54c0 13-36 13-36 0Z')+body('M41 10h18v12H41Z')
        +`<path d="M38 29h24v40H38Z" fill="#2d5e70"/><path d="M38 29h8v40h-8Z" fill="#568da0"/><path d="M32 33h36v7H32Zm0 22h36v7H32Z" fill="#839ba4"/>`
        +line('M46 10V6h10v4','#d2d5c4',3)+body('M25 70h50v12H25Z')+line('M36 77h28','#28414d',3)+`<circle cx="54" cy="47" r="4" fill="${teal}"/>`;
      break;
    case 'quantum_processor':
      art = body('M24 19h52l8 10v44L74 84H26L16 73V29Z')+`<path d="M29 29h42v43H29Z" fill="#1b2a3d" stroke="${teal}"/><path d="m50 33 16 9v17l-16 9-16-9V42Z" fill="#645c4c" stroke="#c7b895"/><path d="m50 33 0 18 16-9m-32 0 16 9 16 8m-16-8v17" fill="none" stroke="${teal}" stroke-width="2"/><circle cx="50" cy="51" r="4" fill="#f3dbb0"/>`
        +line('M18 35h8m-8 10h8m-8 10h8m-8 10h8m48-30h8m-8 10h8m-8 10h8m-8 10h8M35 21v5m10-5v5m10-5v5m10-5v5',teal,2)+bolt(24,75)+bolt(76,75);
      break;
    case 'ai_basic': case 'ai_tactical': case 'ai_advanced': {
      const level = type === 'ai_basic' ? 1 : type === 'ai_tactical' ? 2 : 3;
      const glow = ['','#86d9b9','#85c4e5','#b4a2ed'][level];
      art = body('M24 19h52l9 10v44L74 84H26L15 73V29Z')
        + `<path d="M29 28h42v46H29Z" fill="#122c38" stroke="${glow}" stroke-width="1.5"/>`
        + [33,44,55,66].map(y=>line(`M17 ${y}h9m48 0h9`,glow,2)).join('')
        + [34,45,56,67].map(x=>line(`M${x} 20v6m0 50v7`,glow,2)).join('')
        + `<path d="m50 34 13 8v16l-13 8-13-8V42Z" fill="#244452" stroke="${glow}"/>`
        + line('M40 44h8v9h12m-12 0v10m0-10-8 6m8-6 11-10',glow,1.7)
        + `<circle cx="48" cy="53" r="3.5" fill="${glow}"/>`
        + Array.from({length:level},(_,i)=>`<rect x="${45-(level-1)*5+i*10}" y="88" width="8" height="4" rx="1" fill="${glow}"/>`).join('')
        + bolt(22,27)+bolt(78,27)+bolt(22,74)+bolt(78,74);
      if(level===2){viewBox='0 0 100 180';shadow='';art+=body('M24 100h52l8 10v53l-8 9H24l-8-9v-53Z')+`<path d="M29 110h42v47H29Z" fill="#183440" stroke="${glow}"/>`+line('M35 119h30m-30 9h20m-20 9h30m-30 9h20',glow,2)+line('M36 84v16m28-16v16','#849fa9',3);}
      break;
    }
    case 'beam': case 'laser':
      viewBox = '0 0 60 180'; shadow = '';
      art = body('M14 101h32l9 18v42l-9 12H14L5 161v-42Z')
        +body('M19 47h22l7 57-5 22H17l-5-22Z')
        +body('M22 8h16v74H22Z')
        +`<path d="M27 5h6v83h-6Z" fill="#193842"/><path d="M29 7h2v78h-2Z" fill="${teal}"/>`
        +body('M17 41h26v10H17Zm-2 17h30v9H15Zm-2 16h34v9H13Z')
        +line('M23 44h14m-16 17h18m-20 16h22',teal,2)
        +`<path d="M20 92h20v31H20Z" fill="#17313c"/>`
        +ribs(24,96,5)+line('M16 92v27m28-27v27','#a6c1c1',2)
        +body('M13 132h34v28H13Z')+line('M20 139h20m-20 7h20m-20 7h20','#20353f',3)
        +line('M18 167h24',teal,3)+bolt(10,123)+bolt(50,123)+bolt(11,163)+bolt(49,163);
      break;
    case 'cannon': case 'kinetic':
      viewBox = '0 0 60 180'; shadow = '';
      art = body('M13 95h34l9 18v46l-11 14H15L4 159v-46Z')
        +body('M20 8h20v110H20Z')+body('M17 7h26v17H17Z')
        +`<path d="M21 8h18v7H21Z" fill="#10212a"/><path d="M25 26h10v80H25Z" fill="#8ca4a7"/><path d="M30 26h5v80h-5Z" fill="#56747d"/>`
        +body('M17 43h26v9H17Zm0 31h26v9H17Z')
        +line('M23 46h14m-14 31h14','#1d343e',3)
        +body('M11 117h38v34H11Z')
        +line('M17 125h26m-26 8h26m-26 8h26','#182a32',3)
        +line('M15 160h30',gold,4)+body('M20 165h20v8H20Z')
        +bolt(10,111)+bolt(50,111)+bolt(10,154)+bolt(50,154);
      break;
    case 'railgun':
      viewBox = '0 0 60 240'; shadow = '';
      art = body('M14 155h32l9 18v40l-12 19H17L5 213v-40Z')
        +body('M12 9h14v166H12Zm22 0h14v166H34Z')
        +`<path d="M26 17h8v157h-8Z" fill="#102934"/><path d="M16 12h5v149h-5Zm23 0h5v149h-5Z" fill="#6d8c96"/>`
        +line('M25 13v155m10-155v155',teal,2)
        +[34,61,88,115,142].map(y=>body(`M9 ${y}h42v9H9Z`)+line(`M14 ${y+4}h9m14 0h9`,'#1b3742',3)).join('')
        +body('M15 177h30v36H15Z')
        +line('M21 184h18m-18 7h18m-18 7h18','#1c333f',3)
        +line('M20 206h20',teal,3)+line('M19 222h22',gold,3)
        +bolt(11,173)+bolt(49,173)+bolt(12,215)+bolt(48,215);
      break;
    case 'beam_ripple':
      viewBox = '0 0 60 120'; shadow = '';
      art = body('M13 7h34l8 10v88l-8 8H13l-8-8V17Z')
        + `<path d="M12 18h36v61H12Z" fill="#102630" stroke="${edge}"/><path d="M24 72h12v26H24Z" fill="#1e3f4a" stroke="${teal}"/><circle cx="30" cy="76" r="5" fill="${teal}"/>`
        + line('M22 67q8-9 16 0M18 53q12-13 24 0M14 38q16-17 32 0M12 23q18-17 36 0',teal,3)
        + line('M30 73V34',teal,1)+line('M22 102h16m-19-8h5m12 0h5',gold,2)
        + bolt(12,13)+bolt(48,13)+bolt(12,106)+bolt(48,106);
      break;
    case 'kinetic_spread':
      viewBox = '0 0 60 120'; shadow = '';
      art = body('M13 7h34l8 10v88l-8 8H13l-8-8V17Z')
        + `<path d="M12 18h36v61H12Z" fill="#102630" stroke="${edge}"/>`
        + line('M30 72 16 35M30 72V28M30 72 44 35',gold,4)
        + [16,30,44].map((x,i)=>`<path d="m${x} ${i===1?17:25}-3 5v8h6v-8Z" fill="${teal}" stroke="#d6e3df" stroke-width=".8"/>`).join('')
        + body('M22 65h16l6 10v23H16V75Z')+line('M22 81h16m-16 7h16m-16 7h16','#162e39',3)
        + line('M20 103h20',gold,3)+bolt(12,13)+bolt(48,13)+bolt(12,106)+bolt(48,106);
      break;
    case 'missile_side':
      viewBox = '0 0 60 120'; shadow = '';
      art = body('M13 7h34l8 10v88l-8 8H13l-8-8V17Z')
        + `<path d="M12 18h36v61H12Z" fill="#102630" stroke="${edge}"/><path d="m30 34 8 20-3 12H25l-3-12Z" fill="#809aa4" stroke="#c0d6d7"/>`
        + line('M24 56H17q-4 0-4-7V32m23 24h7q4 0 4-7V32',teal,2.4)
        + `<path d="m13 22 4 9v11h-8V31Zm34 0 4 9v11h-8V31Z" fill="${teal}" stroke="#d2dfd6" stroke-width=".8"/>`
        + line('M21 55h-7m3-3-3 3 3 3m22-3h7m-3-3 3 3-3 3',gold,1.5)
        + body('M21 86h18v15H21Z')+line('M30 87V72m-5 22h10m-17 10h24',teal,2)
        + bolt(12,13)+bolt(48,13)+bolt(12,106)+bolt(48,106);
      break;
    case 'missile_salvo':
      viewBox = '0 0 60 120'; shadow = '';
      art = body('M13 7h34l8 10v88l-8 8H13l-8-8V17Z')
        + `<path d="M12 19h36v57H12Z" fill="#102630" stroke="${edge}"/><path d="M20 85h20v17H20Z" fill="#18343e" stroke="${teal}"/>`
        + line('M30 86V65m0 4L18 56V43m12 22V35m0 34 12-13V43',teal,2)
        + [18,30,42].map((x,i)=>{const y=i===1?24:32;return `<path d="m${x} ${y-8} 4 8v12l2 4-6-2-6 2 2-4V${y}Z" fill="${teal}" stroke="#d2dfd6" stroke-width=".8"/>`;}).join('')
        + line('M26 91h8m-8 5h8M8 83h8m-8 9h8m28-9h8m-8 9h8',gold,2)
        + bolt(12,13)+bolt(48,13)+bolt(12,106)+bolt(48,106);
      break;
    case 'missile':
      art = body('M23 25h54v51l-9 11H32l-9-11Z')+line('M26 47h48M26 66h48','#152832',3)+[34,50,66].map((x)=>`<path d="m${x} 13 6 13v45h-12V26Z" fill="${steel}" stroke="${edge}"/><path d="m${x} 13 6 13h-12Z" fill="${gold}"/><path d="M${x-5} 57h10v8h-10Z" fill="#d28657"/><path d="m${x-6} 67-4 11h20l-4-11" fill="#4f6770" stroke="${edge}"/>`).join('');
      break;
    case 'drone':
      viewBox = '0 0 180 120'; shadow = '';
      art = body('M13 8h154l8 8v29l-9 9H115v48l-9 11H74l-9-11V54H14L5 45V16Z')
        + `<path d="M47 13h86v36h-24v51H71V49H47Z" fill="#102430" stroke="${edge}"/>`
        + [0,1].map(side=>`<g transform="translate(${side*180} 0) scale(${side?-1:1} 1)">`
          + body('M12 16h27l9 8v15l-9 7H12Z')+ribs(22,22,4)
          + line('M15 21v18',teal,3)+line('M42 26v9',gold,3)+bolt(38,13)+bolt(38,49)+'</g>').join('')
        + line('M78 65v30m24-30v30','#8199a3',3)+line('M85 82h10m-10 6h10m-10 6h10',teal,2.5)
        + line('M79 105h22',gold,3)+bolt(72,101)+bolt(108,101)
        + `<g transform="translate(90 42) scale(3.4)">${renderDockedDrone()}</g>`;
      break;
    case 'battery': case 'capacitor':
      art = body('M31 22h38l6 9v50l-8 7H33l-8-7V31Z')+body('M42 13h16v9H42Z')+`<path d="M35 34h30v41H35Z" fill="#172d35" stroke="#607981"/>`+[0,1,2,3].map(i=>`<rect x="39" y="${38+i*9}" width="22" height="5" rx="1" fill="${type==='capacitor'?'#c4a2ef':teal}" opacity="${1-i*.13}"/>`).join('')+line('M28 40h3m-3 9h3m38-9h3m-3 9h3','#b5c7c9',2)+bolt(33,29)+bolt(67,29)+bolt(33,80)+bolt(67,80);
      break;
    case 'reactor':
      art = body('M29 18h42l13 20v31L69 84H31L16 69V38Z')+`<circle cx="50" cy="51" r="25" fill="#172931" stroke="#8aa1a5" stroke-width="3"/><circle cx="50" cy="51" r="18" fill="#25414a" stroke="${gold}" stroke-width="4"/><circle cx="50" cy="51" r="9" fill="#e3b378"/><circle cx="50" cy="51" r="4" fill="#fce2bd"/>`+line('M50 25v9m0 34v9M24 51h9m34 0h9','#c4d3d2',3)+line('M38 19h24M38 83h24',teal,2)+bolt(27,32)+bolt(73,32)+bolt(26,71)+bolt(74,71);
      break;
    case 'armor':
      viewBox = '0 0 180 60'; shadow = '';
      art = body('M13 8h154l9 11v23l-9 10H13L4 42V19Z')
        +body('M18 13h42l9 17-9 17H18L10 38V22Z')
        +body('M120 13h42l8 9v16l-8 9h-42l-9-17Z')
        +body('M68 5h44l15 25-15 25H68L53 30Z')
        +body('M73 13h34l10 17-10 17H73L63 30Z')
        +line('M72 15l18 15 18-15m-36 30 18-15 18 15M15 30h37m76 0h37','#1c2e37',2)
        +line('M21 19h29m-29 22h29m80-22h29m-29 22h29','#8ba0a5',1.5)
        +line('M84 9h12m-12 42h12',gold,2)
        +bolt(16,17)+bolt(16,43)+bolt(164,17)+bolt(164,43)
        +bolt(69,30)+bolt(111,30);
      break;
    case 'shield':
      art = body('M50 15 80 29v26L69 74 50 87 31 74 20 55V29Z')+`<path d="m50 24 22 10v19L63 69 50 78 37 69 28 53V34Z" fill="#173e46" stroke="${teal}" stroke-width="2"/><path d="m50 32 14 7v13l-5 11-9 7-9-7-5-11V39Z" fill="#2f5d64" stroke="#83b6ba"/>`+line('M50 34v35M37 43l13 8 13-8',teal,1.5)+bolt(25,32)+bolt(75,32)+line('M42 83h16','#8aa1a5',2);
      break;
    case 'thruster':
      art = body('M36 17h28l7 34-5 11H34l-5-11Z')+body('M28 61h44l5 18H23Z')+`<path d="M31 79h38l-8 14H39Z" fill="#1d6b78"/><path d="M38 79h24l-5 13H43Z" fill="${teal}"/><path d="M43 79h14l-3 9h-8Z" fill="#d3fff5"/>`+ribs(44,29,5)+line('M35 23h30M32 56h36','#b0c4c6',2)+line('M29 68h42m-44 5h46','#182d36',2)+bolt(34,66)+bolt(66,66);
      break;
    case 'booster':
      art = body('M20 36h60v28H20Z')+body('M27 17h14l6 44-4 16H23l-4-16Zm32 0h14l8 44-4 16H57l-4-16Z')+body('M41 28h18v33H41Z')+line('M28 26h12m-13 7h14m-14 7h14m18-14h12m-13 7h14m-14 7h14','#1c303a',3)+line('M48 35h4v17h-4',gold,3)+`<path d="M25 77h16l-3 13-5 6-5-6Zm34 0h16l-3 13-5 6-5-6Z" fill="#d58e5c"/><path d="M29 77h8l-4 14Zm34 0h8l-4 14Z" fill="#ffe1ac"/>`+line('M24 68h18m16 0h18','#a6b9ba',3);
      break;
    case 'pointdefense':
      art = body('M32 52h36l13 17-10 15H29L19 69Z')+body('M38 32h24l8 15-7 22H37l-7-22Z')+body('M25 14h12v37H25Zm38 0h12v37H63Z')+line('M28 15h6m32 0h6','#d6e1de',3)+ribs(25,24,4)+ribs(63,24,4)+`<circle cx="50" cy="49" r="9" fill="#16323a" stroke="#819b9f"/><circle cx="50" cy="49" r="4" fill="${teal}"/>`+line('M35 77h30',gold,2);
      break;
    case 'scanner':
      art = body('M36 66h28l8 20H28Z')+body('M45 43h10v27H45Z')+`<path d="M21 31a30 30 0 0 0 58 0Z" fill="${steel}" stroke="${edge}" stroke-width="2"/><path d="M28 34a23 23 0 0 0 44 0" fill="none" stroke="#243c46" stroke-width="4"/><path d="M50 18v20" stroke="${teal}" stroke-width="3"/><circle cx="50" cy="17" r="4" fill="${teal}"/>`+line('M22 15a40 40 0 0 1 56 0M30 22a28 28 0 0 1 40 0',teal,1)+line('M38 77h24','#19333e',3);
      break;
    case 'repairbot':
      art = body('M35 26h30l8 11v29L62 79H38L27 66V37Z')+body('M28 39H17v30h8l9-12Zm44 0h11v30h-8l-9-12Z')+body('M38 79h10v9H34Zm14 0h10l4 9H52Z')+`<path d="M34 36h32v17H34Z" fill="#14303c" stroke="#8da6ac"/><circle cx="42" cy="44" r="3" fill="${teal}"/><circle cx="58" cy="44" r="3" fill="${teal}"/><path d="M47 56h6v7h7v6h-7v7h-6v-7h-7v-6h7Z" fill="${teal}"/>`+line('M50 26v-9m-3 0h6',gold,2)+line('M17 71v8m66-8v8','#8ba4ad',3)+bolt(31,59)+bolt(69,59);
      break;
    case 'repairkit':
      art = body('M27 29h46l7 9v39l-9 9H29l-9-9V38Z')+body('M38 19h24v10H38Z')+`<path d="M45 40h10v11h11v10H55v11H45V61H34V51h11Z" fill="${teal}"/>`+line('M26 40v26m48-26v26','#afc0c1',2)+bolt(28,36)+bolt(72,36)+bolt(28,78)+bolt(72,78);
      break;
    case 'prism':
      art = body('M29 23h42l13 25-13 28H29L16 48Z')+`<path d="m50 20 24 29-24 31-24-31Z" fill="#274c59" stroke="#8cbec5" stroke-width="2"/><path d="m50 20 8 29-8 31-8-31Z" fill="#a6e5e0"/><path d="m26 49 24-9 24 9-24 9Z" fill="#79c4cb" opacity=".75"/>`+line('M16 49H7m77 0h9',teal,3)+bolt(31,28)+bolt(69,28)+bolt(31,71)+bolt(69,71);
      break;
    default:
      art = body('M28 22h44l9 12v40l-9 9H28l-9-9V34Z')+body('M33 36h34v32H33Z')+line('M39 43h22m-22 7h22m-22 7h14',teal,2)+bolt(28,31)+bolt(72,31)+bolt(28,74)+bolt(72,74);
  }
  return `<svg class="module-art" viewBox="${viewBox}" fill="none" aria-hidden="true"><defs><linearGradient id="${id}-steel" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#8ba0a3"/><stop offset=".38" stop-color="#60777f"/><stop offset=".42" stop-color="#40565f"/><stop offset="1" stop-color="#253a44"/></linearGradient></defs>${shadow}${art}</svg>`;
}

export function shipArt(ship = {}) { return renderPlayerShip(ship); }

export function portraitArt(kind = 'captain') {
  const id = `portrait-${++svgId}`;
  const accent = kind === 'blackmarket' ? '#bb8ede' : kind === 'traveler' ? '#dcaa73' : '#80cfc4';
  return `<svg class="portrait-art" viewBox="0 0 100 100" role="img" aria-label="${kind === 'captain' ? '舰长' : '交易员'}头像"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#203e4a"/><stop offset="1" stop-color="#101e2b"/></linearGradient></defs><rect width="100" height="100" rx="16" fill="url(#${id})"/><path d="M0 78 23 69l15-8h24l15 8 23 9v22H0Z" fill="#435e69"/><path d="m26 70 12-9h24l12 9-7 30H33Z" fill="#263e4c"/><path d="M30 40c0-19 8-29 20-29s20 10 20 29v18l-8 17H38l-8-17Z" fill="#6c8791" stroke="#92aab0"/><path d="M31 38h38v19l-9 9H40l-9-9Z" fill="#102b3e" stroke="${accent}"/><path d="M36 43h28v7H36Z" fill="${accent}" opacity=".5"/><path d="M37 43h12v2H37Z" fill="#cae6df"/><path d="M24 38h7v22h-7Zm45 0h7v22h-7Z" fill="#384f5d" stroke="#829ca6"/><path d="M43 72h14v9H43Z" fill="#829aa0"/><path d="M13 83h14m46 0h14" stroke="${accent}" stroke-width="3"/><path d="M42 88h16m-16 5h16" stroke="#77949e" stroke-width="2"/><circle cx="73" cy="55" r="2" fill="${accent}"/></svg>`;
}

export { npcPortrait } from './npc-portrait.js';
