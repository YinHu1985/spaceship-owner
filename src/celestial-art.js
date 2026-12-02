/** Shared, static stellar portraits. Geography and gameplay remain independent of stellar type. */
import { hash } from './random.js';
import { getCelestialBody } from './celestial-data.js';
export { CELESTIAL_TYPES, getCelestialBody } from './celestial-data.js';

const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

let renderSequence=0;
const number=value=>Number(value.toFixed(2));
function point(angle,radius){return [number(60+Math.cos(angle)*radius),number(60+Math.sin(angle)*radius)];}
function glow(id,{x=60,y=60,radius=42,opacity=1}={}){return `<circle cx="${x}" cy="${y}" r="${radius}" fill="url(#${id}-halo)" opacity="${opacity}"/>`;}
function core(id,{x=60,y=60,radius=14,opacity=1}={}){return `<circle cx="${x}" cy="${y}" r="${radius}" fill="url(#${id}-core)" opacity="${opacity}"/>`;}

/** A few bright stars exhibit a restrained optical spike; most remain simple light sources. */
function diffraction(body,id,{radius=30,opacity=.2,angle=0}={}) {
  return `<g class="celestial-diffraction" transform="rotate(${angle} 60 60)" opacity="${opacity}"><ellipse cx="60" cy="60" rx="${radius}" ry=".8" fill="url(#${id}-spike)"/><ellipse cx="60" cy="60" rx=".65" ry="${number(radius*.83)}" fill="url(#${id}-spike)"/></g>`;
}

function star(body,id,detail) {
  const variation=.87+body.variant*.035;
  const luminosity={'red-dwarf':.58,'orange-dwarf':.76,'yellow-star':.93,'blue-giant':1.1,'red-giant':.86}[body.type]||1;
  const radius=number((body.type==='red-giant'?49:body.radius*1.5)*variation);
  const kernel=number((body.type==='red-dwarf'?9:body.type==='blue-giant'?17:body.type==='red-giant'?14:12)*variation);
  const bright=body.type==='blue-giant'||body.type==='yellow-star'&&body.variant===5;
  return `${glow(id,{radius,opacity:luminosity})}${detail?`<ellipse cx="61" cy="60" rx="${number(radius*.8)}" ry="${number(radius*.68)}" fill="url(#${id}-halo)" opacity=".22"/>`:''}${bright?diffraction(body,id,{radius:body.type==='blue-giant'?34:26,opacity:body.type==='blue-giant'?.23:.14,angle:body.variant%2?6:0}):''}${core(id,{radius:kernel,opacity:luminosity})}<circle cx="60" cy="60" r="${number(body.type==='blue-giant'?1.6:1.05)}" fill="#fffdf5" opacity="${number(luminosity*.83)}"/>`;
}

function whiteDwarf(body,id,detail) {
  return `${glow(id,{radius:31,opacity:.5})}${detail||body.variant===4?diffraction(body,id,{radius:24,opacity:.16}):''}${core(id,{radius:10})}<circle cx="60" cy="60" r="1.15" fill="#f9fdff"/>`;
}

function binary(body,id,detail) {
  const separation=detail?17:15;
  return `<g transform="rotate(${body.rotation} 60 60)">${glow(id,{x:60-separation,y:62,radius:36,opacity:.54})}${glow(id,{x:60+separation,y:57,radius:29,opacity:.35})}${core(id,{x:60-separation,y:62,radius:13,opacity:.95})}<circle cx="${60+separation}" cy="57" r="10" fill="url(#${id}-companion)"/><circle cx="${60-separation}" cy="62" r="1.25" fill="#fffdf4"/><circle cx="${60+separation}" cy="57" r=".9" fill="#f3f8ff"/></g>`;
}

function neutron(body,id,pulsar=false,detail=false) {
  const axis=body.rotation-24;
  const structure=pulsar?`<g class="celestial-structure"><path d="M60 9 62 52 60 60 58 52ZM60 111 62 68 60 60 58 68Z" fill="url(#${id}-jet)"/><path d="M60 19V101" stroke="#dce8f2" stroke-width=".45" opacity=".24"/></g>`:`<g class="celestial-structure"><ellipse cx="60" cy="60" rx="19" ry="7" fill="none" stroke="${body.color}" stroke-width=".65" opacity=".3"/>${detail?`<ellipse cx="60" cy="60" rx="25" ry="11" fill="none" stroke="${body.color}" stroke-width=".4" opacity=".13"/>`:''}</g>`;
  return `${glow(id,{radius:pulsar?36:29,opacity:.48})}<g transform="rotate(${axis} 60 60)">${structure}${core(id,{radius:pulsar?11:9})}<circle cx="60" cy="60" r="1.2" fill="#f3fbff"/></g>`;
}

function blackHole(body,id,detail) {
  const disk=detail?43:36;
  return `${glow(id,{radius:48,opacity:.24})}<g transform="rotate(${body.rotation*.45} 60 60)"><g class="celestial-structure"><ellipse cx="60" cy="61" rx="${disk}" ry="9" fill="url(#${id}-disk)"/><ellipse cx="60" cy="61" rx="${disk-4}" ry="8" fill="none" stroke="${body.color}" stroke-width="1" opacity=".24"/><path d="M${60-disk+3} 61C38 49 82 49 ${60+disk-3} 61" fill="none" stroke="#e6dfcd" stroke-width=".8" opacity=".4"/></g><circle cx="60" cy="59" r="17" fill="url(#${id}-lensing)"/><circle cx="60" cy="59" r="12" fill="#03070c"/><g class="celestial-structure"><path d="M27 63C42 72 78 72 93 63" fill="none" stroke="#e5dcc7" stroke-width=".8" opacity=".53"/>${detail?'<path d="M31 67C49 74 74 73 90 66" fill="none" stroke="#aaa294" stroke-width=".45" opacity=".25"/>':''}</g></g>`;
}

function supernova(body,id,detail) {
  const filaments=Array.from({length:detail?12:6},(_,i)=>{
    const angle=i*2.39996+body.variant,r=28+(i%4)*5,[x,y]=point(angle,r),[a,b]=point(angle-.19,r-3),[c,d]=point(angle+.25,r+1);
    return `<path d="M${a} ${b}Q${x} ${y} ${c} ${d}" fill="none" stroke="${i%3?body.color:'#c4b6ad'}" stroke-width="${i%2?.65:.9}" opacity="${i%3?'.3':'.2'}"/>`;
  }).join('');
  return `${glow(id,{radius:50,opacity:.25})}<g class="celestial-structure"><ellipse cx="60" cy="60" rx="39" ry="34" fill="url(#${id}-remnant)" transform="rotate(${body.rotation} 60 60)"/>${filaments}</g>${core(id,{radius:9,opacity:.77})}<circle cx="60" cy="60" r=".85" fill="#eef6ff" opacity=".85"/>`;
}

/** Each insertion owns its gradients; map and dossier can coexist without SVG id collisions. */
export function renderCelestialBody(state,node,{detail=false,instance=''}={}) {
  const body=getCelestialBody(state,node),id=`celestial-${hash(instance)}-${++renderSequence}`;
  const gradients={
    halo:`<radialGradient id="${id}-halo"><stop stop-color="${body.color}" stop-opacity=".32"/><stop offset=".15" stop-color="${body.color}" stop-opacity=".14"/><stop offset=".36" stop-color="${body.color}" stop-opacity=".065"/><stop offset=".67" stop-color="${body.color}" stop-opacity=".017"/><stop offset="1" stop-color="${body.color}" stop-opacity="0"/></radialGradient>`,
    core:`<radialGradient id="${id}-core"><stop stop-color="#fffefa"/><stop offset=".12" stop-color="#fffefa"/><stop offset=".25" stop-color="${body.light}" stop-opacity=".94"/><stop offset=".43" stop-color="${body.light}" stop-opacity=".54"/><stop offset=".67" stop-color="${body.color}" stop-opacity=".14"/><stop offset="1" stop-color="${body.color}" stop-opacity="0"/></radialGradient>`,
    spike:`<radialGradient id="${id}-spike"><stop stop-color="#f7f9f5"/><stop offset=".2" stop-color="#f7f9f5" stop-opacity=".62"/><stop offset=".6" stop-color="${body.color}" stop-opacity=".15"/><stop offset="1" stop-color="${body.color}" stop-opacity="0"/></radialGradient>`,
    companion:`<radialGradient id="${id}-companion"><stop stop-color="#f7fcff"/><stop offset=".15" stop-color="#eff8ff"/><stop offset=".4" stop-color="#d4e1ef" stop-opacity=".56"/><stop offset=".7" stop-color="#a3bacf" stop-opacity=".12"/><stop offset="1" stop-color="#a3bacf" stop-opacity="0"/></radialGradient>`,
    jet:`<linearGradient id="${id}-jet" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${body.color}" stop-opacity="0"/><stop offset=".4" stop-color="${body.color}" stop-opacity=".55"/><stop offset=".6" stop-color="${body.color}" stop-opacity=".55"/><stop offset="1" stop-color="${body.color}" stop-opacity="0"/></linearGradient>`,
    disk:`<radialGradient id="${id}-disk"><stop stop-color="${body.light}" stop-opacity=".06"/><stop offset=".5" stop-color="${body.color}" stop-opacity=".13"/><stop offset=".76" stop-color="${body.color}" stop-opacity=".2"/><stop offset="1" stop-color="${body.color}" stop-opacity="0"/></radialGradient>`,
    lensing:`<radialGradient id="${id}-lensing"><stop offset=".62" stop-color="#03070c" stop-opacity="0"/><stop offset=".7" stop-color="${body.light}" stop-opacity=".72"/><stop offset=".76" stop-color="${body.color}" stop-opacity=".44"/><stop offset="1" stop-color="${body.color}" stop-opacity="0"/></radialGradient>`,
    remnant:`<radialGradient id="${id}-remnant"><stop offset=".42" stop-color="${body.color}" stop-opacity="0"/><stop offset=".68" stop-color="${body.color}" stop-opacity=".015"/><stop offset=".82" stop-color="${body.color}" stop-opacity=".07"/><stop offset="1" stop-color="${body.color}" stop-opacity="0"/></radialGradient>`,
  };
  const art=body.type==='black-hole'?blackHole(body,id,detail):body.type==='supernova'?supernova(body,id,detail):body.type==='binary'?binary(body,id,detail):body.type==='white-dwarf'?whiteDwarf(body,id,detail):['neutron-star','pulsar'].includes(body.type)?neutron(body,id,body.type==='pulsar',detail):star(body,id,detail);
  const used=new Set([...art.matchAll(/url\(#[^)]*-(halo|core|spike|companion|jet|disk|lensing|remnant)\)/g)].map(match=>match[1]));
  const defs=`<defs>${[...used].map(key=>gradients[key]).join('')}</defs>`;
  return `<svg class="celestial-body${detail?' celestial-body--detail':''}" data-celestial-type="${body.type}" viewBox="0 0 120 120" ${detail?`role="img" aria-label="${escape(body.name)}"`:'aria-hidden="true"'} focusable="false">${defs}${art}</svg>`;
}
