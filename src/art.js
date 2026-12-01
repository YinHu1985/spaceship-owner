/** Lightweight, self-contained vector art. No external assets or fonts. */
import { CATALOG } from './catalog.js';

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
    case 'missile':
      art = body('M23 25h54v51l-9 11H32l-9-11Z')+line('M26 47h48M26 66h48','#152832',3)+[34,50,66].map((x)=>`<path d="m${x} 13 6 13v45h-12V26Z" fill="${steel}" stroke="${edge}"/><path d="m${x} 13 6 13h-12Z" fill="${gold}"/><path d="M${x-5} 57h10v8h-10Z" fill="#d28657"/><path d="m${x-6} 67-4 11h20l-4-11" fill="#4f6770" stroke="${edge}"/>`).join('');
      break;
    case 'drone':
      art = body('M40 35h20l7 19-8 23H41l-8-23Z')+body('m34 35-19 8v18l19 5 6-13Zm32 0 19 8v18l-19 5-6-13Z')+line('M28 43v17m44-17v17',teal,3)+`<circle cx="50" cy="49" r="8" fill="#112832" stroke="${edge}"/><circle cx="50" cy="49" r="4" fill="${teal}"/>`+body('M47 18h6v15h-6Z')+line('M45 70h10',gold,3)+line('M16 48v8m68-8v8',teal,2);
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

export function shipArt() {
  const id = `ship-${++svgId}`;
  const mirrored = (markup) => `${markup}<g transform="translate(460 0) scale(-1 1)">${markup}</g>`;
  const wing = `<path d="m173 224-37 51-23 53-66 81-19 91 27 28 49-16 44-76 30 12Z" fill="url(#${id}-wing)" stroke="#69818b" stroke-width="1.5"/>
    <path d="m146 298-24 52-57 70-17 73 12 12 32-13 44-76 29 12" fill="#243642" stroke="#526b75"/>
    <path d="m146 323-20 42-47 59-12 55 13-4 38-71 28-12Z" fill="#516871"/>
    <path d="m119 383-31 44-8 32m42-83 13-27" stroke="#99d5d5" stroke-width="3" fill="none"/>
    <path d="m49 490 9 10 35-15M72 418l20 6m-30 22 18 5m-24 20 17 5" stroke="#172b36" stroke-width="3" fill="none"/>
    <path d="m115 429 9 24-27 46-9-12Z" fill="#738990" stroke="#9aacac"/>
    <path d="M123 300h13v84h-13Z" fill="#1d303c" stroke="#78929a"/>
    <path d="M127 270h5v60h-5Z" fill="#95aeaf"/><path d="M128 266h3v28h-3Z" fill="#76ded3"/>
    <path d="m148 454-25 52v94l16 31h38l13-33-1-109Z" fill="url(#${id}-metal)" stroke="#718a91" stroke-width="1.5"/>
    <path d="M135 518h42v65h-42Z" fill="#213340" stroke="#637b84"/>
    <path d="M141 526h30m-30 9h30m-30 9h30m-30 9h30m-30 9h30m-30 9h30" stroke="#55727c" stroke-width="3"/>
    <path d="m133 592 44 0-5 30h-33Z" fill="#182f3d" stroke="#76969e"/><path d="M140 601h30v10h-30Z" fill="#73e5dc"/>
    <path d="m142 625 26 0-4 34-9 22-9-22Z" fill="url(#${id}-flame)"/>
    <path d="M145 625h20l-7 36h-6Z" fill="#b6ffed" opacity=".7"/>
    <path d="M132 490h8v16h-8Z" fill="#db9d68"/><path d="m147 470 8-12 18 32-1 19h-16Z" fill="#4e6872" stroke="#82999e"/>
    <circle cx="144" cy="596" r="2" fill="#bacaca"/><circle cx="169" cy="596" r="2" fill="#bacaca"/>`;
  return `<svg class="ship-art" viewBox="0 0 460 720" fill="none" aria-label="游隼级探索舰俯视图" role="img"><defs>
    <linearGradient id="${id}-metal" x1="125" y1="200" x2="310" y2="500" gradientUnits="userSpaceOnUse"><stop stop-color="#a9babe"/><stop offset=".3" stop-color="#8299a1"/><stop offset=".31" stop-color="#627b86"/><stop offset=".7" stop-color="#3c5360"/><stop offset="1" stop-color="#718894"/></linearGradient>
    <linearGradient id="${id}-wing" x1="40" y1="310" x2="180" y2="420" gradientUnits="userSpaceOnUse"><stop stop-color="#324a57"/><stop offset=".6" stop-color="#617a83"/><stop offset="1" stop-color="#344b58"/></linearGradient>
    <linearGradient id="${id}-center" x1="197" y1="290" x2="263" y2="290" gradientUnits="userSpaceOnUse"><stop stop-color="#405969"/><stop offset=".48" stop-color="#93abb3"/><stop offset=".5" stop-color="#aec1c4"/><stop offset=".52" stop-color="#687f8b"/><stop offset="1" stop-color="#304b5d"/></linearGradient>
    <linearGradient id="${id}-glass" x1="211" y1="100" x2="246" y2="254" gradientUnits="userSpaceOnUse"><stop stop-color="#a8d9dd"/><stop offset=".2" stop-color="#2e6a7b"/><stop offset=".6" stop-color="#132e42"/><stop offset="1" stop-color="#48999f"/></linearGradient>
    <linearGradient id="${id}-flame" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#75f7e5" stop-opacity=".8"/><stop offset="1" stop-color="#3b93c8" stop-opacity="0"/></linearGradient>
  </defs>
  <ellipse cx="230" cy="388" rx="155" ry="255" fill="#07121b" opacity=".35"/>
  ${mirrored(wing)}
  <path d="m230 40 20 71 18 99 32 87-12 151-26 98-32 41-32-41-26-98-12-151 32-87 18-99Z" fill="url(#${id}-metal)" stroke="#9bb1b6" stroke-width="1.5"/>
  <path d="m230 51 12 64 13 100 25 88-12 139-21 92-17 27-17-27-21-92-12-139 25-88 13-100Z" fill="url(#${id}-center)" stroke="#405e70"/>
  <path d="m230 104 13 76 6 51-19 27-19-27 6-51Z" fill="url(#${id}-glass)" stroke="#9cb7bd" stroke-width="1.5"/>
  <path d="m230 113 0 134m-14-43 28 0m-24-28 20 0" stroke="#70afb7" opacity=".45"/>
  <path d="m230 43 3 55h-6Z" fill="#c9d7d7"/>
  <path d="m198 215-18 81 14 16 12-84m56-13 18 81-14 16-12-84" fill="#223c4e" stroke="#77959f"/>
  <path d="m195 241-10 49m80-49 10 49" stroke="#75dfd0" stroke-width="3"/>
  <path d="m210 273 20-11 20 11 15 63-13 58h-44l-13-58Z" fill="#2c4759" stroke="#91aab1"/>
  <path d="m216 285 14-8 14 8 9 43-9 40h-28l-9-40Z" fill="#152e40" stroke="#66848f"/>
  <path d="M222 290h16v47h-16Z" fill="#5e7b88"/><path d="M227 294h6v34h-6Z" fill="#8ae3d4"/>
  <path d="M216 347h28m-26 8h24m-22 8h20" stroke="#a8bec1" stroke-width="2"/>
  <path d="M202 402h56l-7 39h-42Z" fill="#233d4f" stroke="#758f9a"/><path d="M211 412h38m-36 8h34m-33 8h32" stroke="#526d7a" stroke-width="4"/>
  <path d="m210 452 20 6 20-6-8 60-12 17-12-17Z" fill="#152f40" stroke="#809ba4"/><path d="M224 467h12v37h-12Z" fill="#d79d66"/><path d="M228 472h4v27h-4Z" fill="#f0c290"/>
  <path d="m213 531 17 25 17-25-5 32-12 16-12-16Z" fill="#132c3d" stroke="#7e9ba7"/><path d="M222 546h16v7h-16Z" fill="#85e5d4"/>
  <path d="m221 570 18 0-5 46-4 16-4-16Z" fill="url(#${id}-flame)"/>
  <path d="m168 322 15 10-3 50-12 19m124-79-15 10 3 50 12 19" stroke="#8da5ad" stroke-width="2"/>
  <path d="M176 339h8m-8 8h8m-8 8h8m92-16h8m-8 8h8m-8 8h8" stroke="#263e50" stroke-width="3"/>
  <path d="m191 398 9 45 6 2m63-47-9 45-6 2M206 463l6 40m42-40-6 40" stroke="#a0b4b7" stroke-width="1.3"/>
  <path d="M190 317h8m64 0h8M206 388h8m32 0h8M217 447h7m12 0h7" stroke="#e0b082" stroke-width="2"/>
  <g fill="#c2d2d1">${[[196,325],[264,325],[199,379],[261,379],[207,408],[253,408],[215,449],[245,449],[219,518],[241,518],[183,302],[277,302]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="1.5"/>`).join('')}</g>
  <path d="M101 353v-23m-6 6 6-6 6 6M359 353v-23m-6 6 6-6 6 6" stroke="#8ba6af" stroke-width="1" opacity=".55"/>
  </svg>`;
}

export function portraitArt(kind = 'captain') {
  const id = `portrait-${++svgId}`;
  const accent = kind === 'blackmarket' ? '#bb8ede' : kind === 'traveler' ? '#dcaa73' : '#80cfc4';
  return `<svg class="portrait-art" viewBox="0 0 100 100" role="img" aria-label="${kind === 'captain' ? '舰长' : '交易员'}头像"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#203e4a"/><stop offset="1" stop-color="#101e2b"/></linearGradient></defs><rect width="100" height="100" rx="16" fill="url(#${id})"/><path d="M0 78 23 69l15-8h24l15 8 23 9v22H0Z" fill="#435e69"/><path d="m26 70 12-9h24l12 9-7 30H33Z" fill="#263e4c"/><path d="M30 40c0-19 8-29 20-29s20 10 20 29v18l-8 17H38l-8-17Z" fill="#6c8791" stroke="#92aab0"/><path d="M31 38h38v19l-9 9H40l-9-9Z" fill="#102b3e" stroke="${accent}"/><path d="M36 43h28v7H36Z" fill="${accent}" opacity=".5"/><path d="M37 43h12v2H37Z" fill="#cae6df"/><path d="M24 38h7v22h-7Zm45 0h7v22h-7Z" fill="#384f5d" stroke="#829ca6"/><path d="M43 72h14v9H43Z" fill="#829aa0"/><path d="M13 83h14m46 0h14" stroke="${accent}" stroke-width="3"/><path d="M42 88h16m-16 5h16" stroke="#77949e" stroke-width="2"/><circle cx="73" cy="55" r="2" fill="${accent}"/></svg>`;
}

/** Distinct station contacts, drawn as small vector busts to keep the market lightweight. */
export function npcPortrait(npc = {}) {
  if (typeof npc === 'string') npc = { portrait: npc };
  const kind = ['vendor','smuggler','pilot','mechanic','scout'].includes(npc.portrait) ? npc.portrait : 'vendor';
  const profiles = {
    vendor: {accent:'#8bbfd3',skin:'#c2947c',shade:'#986f5f',coat:'#334c5d',hair:'#b9c2c1'},
    smuggler: {accent:'#bc9ae5',skin:'#b08b7e',shade:'#87685f',coat:'#393747',hair:'#202b36'},
    pilot: {accent:'#d7b47b',skin:'#bb8b65',shade:'#93674e',coat:'#786044',hair:'#70462e'},
    mechanic: {accent:'#c39271',skin:'#a47b66',shade:'#775748',coat:'#4b5b54',hair:'#323035'},
    scout: {accent:'#8fbbd9',skin:'#bfaa9a',shade:'#8c7d74',coat:'#425c6a',hair:'#c2c8c7'},
  };
  const p = profiles[kind];
  const accent = /^#[\da-f]{3,8}$/i.test(npc.accent || '') ? npc.accent : p.accent;
  const name = String(npc.name || '空间站联系人').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const id = `npc-${++svgId}`;
  const seam = (d, color='#83969d', width=1.3) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const skin = `<path d="M132 188h57l5 49-34 31-38-31Z" fill="${p.skin}"/><path d="m132 193 57-6-6 32-32 15-20-16Z" fill="${p.shade}"/>
    <path d="M112 130c-11-8-18 1-13 18l12 14m90-32c11-8 18 1 13 18l-12 14" fill="${p.skin}" stroke="${p.shade}" stroke-width="2"/>
    <path d="M109 108c0-37 23-52 51-52s50 18 50 54l-9 65-18 29-24 13-25-14-18-29Z" fill="${p.skin}"/>
    <path d="M160 61c29 0 50 16 50 49l-9 65-18 29-24 13-7-13 17-17 7-32-6-39Z" fill="${p.shade}" opacity=".56"/>
    <path d="m114 146 20 13-15 17Zm85 0-21 13 14 17Z" fill="${p.shade}" opacity=".45"/>
    ${seam('m122 132 12-4 11 3m29 0 12-3 12 4','#443d3c',3)}
    <path d="m124 141 11-3 10 3m28 0 11-3 11 3" fill="none" stroke="#4d4442" stroke-width="1.6"/>
    <ellipse cx="135" cy="141" rx="3" ry="2.4" fill="#1c2c34"/><ellipse cx="184" cy="141" rx="3" ry="2.4" fill="#1c2c34"/>
    ${seam('m159 143-4 20 8 3',p.shade,2)}${seam('m148 181 13-2 13 2m-21 8h15','#664f4a',1.5)}
    <path d="m121 115 16-5 13 3m22 0 18-3 10 5" fill="none" stroke="#e5c4ac" stroke-width="2" opacity=".3"/>`;
  let outer = '', hair = '', gear = '', details = '';
  if (kind === 'vendor') {
    outer = `<path d="m38 360 8-81 38-34 44-18 30 31 36-31 43 18 38 34 11 81Z" fill="${p.coat}" stroke="#758a95"/>
      <path d="m126 226-25 13 16 50 39-32Zm67 0 25 13-17 50-43-32Z" fill="#667d88"/><path d="m143 260 15 18 17-18 6 100h-45Z" fill="#233948"/>`;
    hair = `<path d="m106 124-7-23 6-35 22-21 31-8 35 9 22 24 1 35-9 24-8-34-20-8-21 9-30-5-15 15Z" fill="${p.hair}"/>
      <path d="m113 92 19-23 27-8 29 7 17 17M122 66l22-10 24-1m-51 25 27-10 29-1" stroke="#e1e2d6" stroke-width="2" fill="none" opacity=".5"/>
      <path d="m109 120 8 7v28l-8-10m97-25-7 7v28l8-10" fill="#8a989d"/>`;
    gear = `<path d="M118 132h31v21h-31Zm51 0h31v21h-31Z" fill="#284758" fill-opacity=".26" stroke="#8ca3ab" stroke-width="2"/>${seam('M149 140h20m-51 0-10-4m92 4 8-5','#8ca3ab',2)}
      <path d="M224 265h24v30h-24Z" fill="#1b313e" stroke="#8197a0"/><path d="M229 271h14v3h-14Zm0 8h14v3h-14Z" fill="${accent}"/>`;
    details = seam('M73 288v72m178-72v72M85 312h34m-34 7h34M201 312h34', '#8296a0',1.5)+`<circle cx="153" cy="298" r="2" fill="${accent}"/><circle cx="154" cy="319" r="2" fill="${accent}"/>`;
  } else if (kind === 'smuggler') {
    outer = `<path d="m29 360 17-84 31-34 46-25 35 42 38-42 46 25 31 34 20 84Z" fill="${p.coat}" stroke="#777582"/>
      <path d="m122 218-29-6-10 48 36 35 38-36Zm74 0 28-6 14 48-36 35-43-36Z" fill="#52505f"/><path d="M150 264h17v96h-17Z" fill="#252c38"/>`;
    hair = `<path d="m99 183-7-69 10-45 23-27 39-12 34 14 24 34 0 55-16 64-16-35 7-52-35-30-33 23-14 24 1 40Z" fill="${p.hair}"/>
      <path d="m106 105 17-36 40-20 28 9m-72 40 29-26 37-10m14 38 9 29-9 44" fill="none" stroke="#657382" stroke-width="2" opacity=".55"/>
      <path d="m177 47 23 20 10 35-29-15-30 17-20 8 13-31Z" fill="#2a3541"/>`;
    gear = `<path d="m178 131 22 0 3 18-25 3-5-11Z" fill="#263241" stroke="#83909b"/><path d="M180 139h17" stroke="${accent}" stroke-width="3"/>
      <path d="M126 211h67l11 24-43 26-47-25Z" fill="#272f3d" stroke="#69717e"/>${seam('m132 220 28 13 29-13','#71808e',2)}
      <path d="m200 277 49 16-5 17-47-15Z" fill="#212c38" stroke="#7f818a"/><path d="m214 285 21 7" stroke="${accent}" stroke-width="3"/>`;
    details = seam('m80 263-18 97m180-97 20 97m-178-63 27 10M95 318l26 10','#747c8a',1.4)+`<path d="M155 276h6v17h-6Z" fill="${accent}"/>`;
  } else if (kind === 'pilot') {
    outer = `<path d="m30 360 13-82 36-30 47-19 34 32 36-32 46 19 35 30 13 82Z" fill="${p.coat}" stroke="#9a8e79"/>
      <path d="m129 225-24 13 10 37 45 11 45-11 10-37-22-13-33 28Z" fill="#aa9474"/>
      <path d="M99 253h15v107H99Zm107 0h15v107h-15Z" fill="#2a3d47"/><path d="M148 286h24v74h-24Z" fill="#2e424b"/>`;
    hair = `<path d="m106 119-5-24 6-28 28-26 40-8 31 23 11 27-10 42-7-34-23-8-16 8-35-2-14 13Z" fill="${p.hair}"/>
      <path d="m117 69 26-18 35-3 17 9-34-1-24 19Zm-6 20 31-17 40-8" fill="#a77848"/>
      <path d="m109 115 8 8v29l-9-13m91-24 7 12-4 20-7 7" fill="#674838"/>`;
    gear = `<path d="m111 91 39-9 12 3 42 6-2 25-37-4-9-10-9 10-34 4Z" fill="#263e4c" stroke="#a0a89e" stroke-width="2"/>
      <path d="m119 95 27-6 1 15-27 6Zm49-6 28 6-1 15-27-6Z" fill="#72979d"/><path d="m123 96 14-3m36 0 15 3" stroke="#d6ebe1" stroke-width="2"/>
      <path d="M93 132h10v30H93Z" fill="#536774"/><path d="M97 159v17l21 8" fill="none" stroke="#82969d" stroke-width="3"/><rect x="115" y="180" width="13" height="6" rx="2" fill="#334955"/>
      <path d="M142 301h37v25h-37Z" fill="#142c39" stroke="#9daba7"/><path d="M149 308h24v4h-24Z" fill="${accent}"/>`;
    details = seam('M59 292h27m-27 7h27M234 293h26m-26 7h26M76 331h38m91 0h38','#b1a184',2)+`<path d="M100 279h13v8h-13Zm107 0h13v8h-13Z" fill="#acb1a2"/>`;
  } else if (kind === 'mechanic') {
    outer = `<path d="m28 360 14-83 38-32 44-17 36 28 35-28 47 17 35 32 15 83Z" fill="${p.coat}" stroke="#82948c"/>
      <path d="m126 225-28 20 24 31 37-19 38 19 23-31-27-20-34 23Z" fill="#77897a"/>
      <path d="M105 251h19v109h-19Zm94 0h19v109h-19Z" fill="#2a3439"/>`;
    hair = `<path d="m105 113-3-31 14-26 23-11 36-4 25 17 16 24-7 35-11-25-15-1-11 5-18-7-17 4-20-3Z" fill="${p.hair}"/>
      <path d="m119 164 15 11 11-3 15 6 16-6 11 4 13-12-8 31-21 19h-24l-22-18Z" fill="#443a39"/>
      <path d="m135 180 12 5 14-2 14 2 12-5m-39 18h26" fill="none" stroke="#796255" stroke-width="1.8"/>`;
    gear = `<path d="M105 80c0-30 18-45 53-45s54 13 54 45l-14 6h-79Z" fill="#4a5d61" stroke="#869494"/>
      <path d="M98 79h123v12H98Z" fill="#718079"/><path d="M145 46h30v26h-30Z" fill="#263c44" stroke="#90a09b"/><path d="M152 51h16v14h-16Z" fill="${accent}"/>
      <path d="M75 283h33v38H75Z" fill="#2a3e43" stroke="#81958d"/><path d="M84 280v28m13-28v28" stroke="#b4b8a5" stroke-width="5"/>
      <path d="M221 288h22v45h-22Z" fill="#2c4144" stroke="#81958d"/><path d="M226 296h12m-12 7h12" stroke="${accent}" stroke-width="2"/>`;
    details = seam('M49 310h22m-22 7h22m198-7h22m-22 7h22M125 340h73','#94a395',2)+`<path d="M105 274h19v10h-19Zm94 0h19v10h-19Z" fill="#9daea3"/><path d="M143 286h35v14h-35Z" fill="#687b73"/>`;
  } else {
    outer = `<path d="m23 360 13-83 47-40 42-13 35 31 36-31 42 13 47 40 13 83Z" fill="${p.coat}" stroke="#839ca6"/>
      <path d="M86 237 80 174l9-91 31-43 40-17 40 17 31 43 9 91-6 63-37 28-37-9-37 9Z" fill="#3b5261" stroke="#7c94a3"/>
      <path d="m112 80 11-24 37-17 34 16 15 25 15 79-15 58-25 32h-48l-29-32-12-58Z" fill="#243b4b"/>`;
    hair = `<path d="m105 130-2-29 14-34 27-16 36 3 24 21 8 31-11 24-7-26-18 0-16-12-21 17-20 3-7 20Z" fill="${p.hair}"/>
      <path d="m119 101 20-27 25-10m-30 37 30-30 22 3m-33 24 21-21" fill="none" stroke="#edf0e3" stroke-width="2" opacity=".65"/>`;
    gear = `<path d="m103 132 42-3 8 8-4 16-44 3Z" fill="#263f51" stroke="#a2bdc6"/><path d="M112 138h28v7h-28Z" fill="${accent}"/><path d="M116 139h12v2h-12Z" fill="#e0fbef"/>
      <path d="m117 207 43 19 42-19 13 26-54 37-56-37Z" fill="#687e88" stroke="#91a3a9"/><path d="m127 223 34 17 34-17" fill="none" stroke="#aebfc1" stroke-width="2"/>
      <path d="m207 269 17 9-20 82h-17Z" fill="#293f4d" stroke="#738d9c"/><path d="M214 281h8v22h-8Z" fill="${accent}"/>`;
    details = seam('M69 278v82m183-82v82m-164-59 35 10m-35 1 35 10m0 37h57','#7c9aa8',1.6)+`<path d="M137 278h47v37h-47Z" fill="#263f4f" stroke="#7895a3"/><circle cx="160" cy="297" r="10" fill="#193241" stroke="${accent}"/><path d="M160 288v18m-9-9h18" stroke="${accent}"/>`;
  }
  const lowerBody = kind === 'scout' ? '' : outer;
  return `<svg class="npc-portrait-svg" viewBox="0 0 320 360" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${name}"><defs>
    <linearGradient id="${id}-bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#213c4c"/><stop offset="1" stop-color="#0b1a26"/></linearGradient>
    <radialGradient id="${id}-light"><stop stop-color="${accent}" stop-opacity=".24"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient>
    <linearGradient id="${id}-fade" x1="0" y1="0" x2="0" y2="1"><stop offset=".65" stop-color="#0a1823" stop-opacity="0"/><stop offset="1" stop-color="#0a1823" stop-opacity=".8"/></linearGradient>
  </defs><path fill="url(#${id}-bg)" d="M0 0h320v360H0Z"/><circle cx="160" cy="126" r="164" fill="url(#${id}-light)"/>
    <g fill="none" stroke="${accent}" opacity=".12"><path d="M0 65h320M0 133h320M0 201h320M0 269h320M58 0v360M126 0v360M194 0v360M262 0v360"/><circle cx="160" cy="134" r="108"/><circle cx="160" cy="134" r="117" stroke-dasharray="3 12"/></g>
    <path d="M20 39V20h35m210 0h35v19M20 292v-19m280 19v-19" fill="none" stroke="${accent}" opacity=".45"/>
    <path d="M23 126h4v43h-4Zm270 0h4v43h-4Z" fill="${accent}" opacity=".35"/>
    ${kind === 'scout' ? outer : ''}${lowerBody}${skin}${hair}${gear}${details}
    <path fill="url(#${id}-fade)" d="M0 0h320v360H0Z"/>
    <path d="M22 337h21m6 0h5m211 0h13m5 0h15" stroke="${accent}" stroke-width="2" opacity=".6"/>
  </svg>`;
}
