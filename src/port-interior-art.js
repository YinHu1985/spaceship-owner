/** Panoramas for the concourse. The centre remains visible on narrow screens. */
import { rng } from './random.js';

const horizons = {
  mining: ['#ffcf95','#9f6246'],
  research: ['#c6d3ff','#515e99'],
  industrial: ['#b6e4f2','#37637b'],
  energy: ['#a6f2de','#307368'],
};

const repeat = (count, paint) => Array.from({length:count}, (_, i) => paint(i)).join('');
const use = (name, transform, color = '#708692') =>
  `<use href="#deck-${name}" transform="${transform}" color="${color}"/>`;
const glow = (x,y,rx,ry,light='amber') =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="url(#deck-${light})"/>`;

function definitions([sun, atmosphere]) {
  return `<defs>
    <radialGradient id="deck-sky" cx=".58" cy=".68" r=".6">
      <stop stop-color="${sun}"/><stop offset=".38" stop-color="${atmosphere}"/>
      <stop offset="1" stop-color="#081421"/>
    </radialGradient>
    <linearGradient id="deck-planet" x2=".13" y2="1">
      <stop stop-color="#ecf6ef"/><stop offset=".035" stop-color="${sun}"/>
      <stop offset=".32" stop-color="${atmosphere}"/><stop offset="1" stop-color="#172637"/>
    </linearGradient>
    <linearGradient id="deck-steel">
      <stop stop-color="#213545"/><stop offset=".18" stop-color="#4a606e"/><stop offset=".4" stop-color="#a0b3b8"/>
      <stop offset=".51" stop-color="#687c85"/><stop offset=".83" stop-color="#2c424e"/><stop offset="1" stop-color="#121e29"/>
    </linearGradient>
    <linearGradient id="deck-floor" x2="0" y2="1">
      <stop stop-color="#799097"/><stop offset=".15" stop-color="#40525c"/><stop offset="1" stop-color="#0b151d"/>
    </linearGradient>
    <radialGradient id="deck-amber">
      <stop stop-color="#fff3c2"/><stop offset=".18" stop-color="#ffcd82" stop-opacity=".66"/>
      <stop offset="1" stop-color="#f98233" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="deck-arc">
      <stop stop-color="#deffff"/><stop offset=".16" stop-color="#97eafa" stop-opacity=".78"/>
      <stop offset="1" stop-color="#46c5e6" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="deck-edge" r=".7">
      <stop offset=".36" stop-color="#03101b" stop-opacity="0"/><stop offset="1" stop-color="#020611" stop-opacity=".78"/>
    </radialGradient>
    <g id="deck-case">
      <path fill="#131f27" d="M0 0V-41L9-48H68V-6L59 0Z"/>
      <path fill="currentColor" d="M1-40H58V-1H1Z"/>
      <path fill="#162531" opacity=".6" d="M6-35H53V-7H6ZM60-39L67-46V-7L60-2Z"/>
      <path fill="#a3b3ae" d="M0-41L9-48H68L59-41ZM2-40H10V-37H2ZM49-40H57V-37H49Z"/>
      <path stroke="currentColor" stroke-width="4" d="M10-33V-9M18-33V-9M26-33V-9M35-33V-9M43-33V-9M50-33V-9"/>
      <path fill="#e0d3b4" d="M8-30H21V-23H8Z"/>
      <path stroke="#ffcc71" stroke-width="2" d="M39-32H51"/>
    </g>
    <g id="deck-truss">
      <path fill="#0d1924" d="M0 0H960V21H0Z"/>
      <path stroke="#455664" stroke-width="4" fill="none" d="M0 2H960M0 19H960M0 2${'l20 16 20-16'.repeat(24)}"/>
      <path stroke="#92a4a7" d="M0 1H960"/>
      <path stroke="#ffe2a2" stroke-width="3" stroke-dasharray="8 32 3 77" d="M20 20H960"/>
    </g>
  </defs>`;
}

function outlook() {
  const random = rng('panorama');
  const stars = repeat(104, () => `M${Math.round(random()*960)} ${Math.round(random()*208)}h.25`);
  return `<rect width="960" height="360" fill="url(#deck-sky)"/>
    <path d="${stars}" stroke="#ecf6ff" stroke-width="1.3" stroke-linecap="round" opacity=".65"/>
    <g transform="rotate(-9 480 165)">
      <path fill="url(#deck-planet)" d="M-80 250Q450 1 1040 218V420H-80Z"/>
      <path fill="none" stroke="#dfe5ea" opacity=".45" d="M-80 242Q450-7 1040 210M-80 233Q450-16 1040 201"/>
      <path fill="none" stroke="#f0ffff" opacity=".25" stroke-width="6" stroke-dasharray="52 16 5 25 150 31" d="M-80 269Q450 20 1040 237M-80 302Q450 60 1040 293"/>
    </g>
    ${glow(535,119,225,90)}
    ${glow(535,119,276,4)}
    <circle cx="535" cy="119" r="16" fill="#fff5ce"/>
    <g fill="#1e3443" opacity=".86">
      ${repeat(24,i => {
        const h = Math.floor(random()*80)+24;
        return `<g transform="translate(${i*42} ${270-h})">
          <path d="M0 132V0H23V132ZM4 0V-8H20V0ZM15 0V-25H16V0Z"/>
          <path stroke="#e8cfa0" stroke-dasharray="3 2 7 4" stroke-width="2" d="M2 8H22M2 13H15M7 32H20"/>
        </g>`;
      })}
    </g>`;
}

function floor() {
  return `<path fill="url(#deck-floor)" d="M0 237H960V360H0Z"/>
    <path stroke="#0d202c" fill="none" stroke-width="2" d="M0 240H960M0 255H960M0 282H960M0 331H960
      ${repeat(17,i => `M${480+(i-8)*37} 237l${(i-8)*75} 123`)}"/>
    <path stroke="#a8c0c5" opacity=".45" d="M0 256H960M0 283H960M0 332H960"/>
    <path stroke="#e8bf82" stroke-width="3" d="M423 238L300 360M537 238L660 360"/>
    <path stroke="#ffdf9e" stroke-width="5" stroke-dasharray="5 8 2 13" d="M413 238L267 360M547 238L693 360"/>`;
}

function shop() {
  // A suspended drive core above the supply counter, framed by loaded racks.
  const racks = `<g>
    <path fill="#192934" d="M0 0H305V280H0Z"/>
    ${repeat(3,i=>`<g transform="translate(0 ${86*i+40})">
      <path fill="#0b171e" d="M0 0H301V77H0Z"/>
      <path stroke="#ffd387" stroke-width="3" d="M20 4H290"/>
      ${glow(165,7,160,40)}
      ${repeat(4,j=>use('case',`translate(${70*j+10} 76)`,['#846245','#817f74','#3e6267','#a3764a'][(i+j)%4]))}
      <path stroke="#536e7a" stroke-width="3" d="M0 79H300"/>
    </g>`)}
    <path stroke="#15222e" stroke-width="16" d="M25 0V300M160 0V300M300 0V300"/>
    <path stroke="#677e82" stroke-width="3" d="M31 0V300M166 0V300M306 0V300"/>
  </g>`;
  return `<rect width="960" height="360" fill="#1c313b"/>
    <path fill="#10222b" stroke="#425d67" stroke-width="4" d="M280 0H680V288H280Z"/>
    <path stroke="#243d4a" stroke-width="5" stroke-dasharray="4 5" d="M315 0V245M645 0V245"/>
    ${racks}<g transform="translate(960) scale(-1 1)">${racks}</g>
    ${use('truss','translate(0 12)')}
    <path stroke="#889ca0" stroke-width="2" d="M415 0V109M545 0V109M320 0V71M640 0V71"/>
    <path fill="#61757c" d="M380 69L397 43H563L580 69Z"/>
    <path fill="#ddeceb" d="M386 69H574V73H386Z"/>
    ${glow(480,74,178,44,'arc')}
    <path fill="#8cdeff" opacity=".08" d="M390 74H570L681 239H279Z"/>
    <g transform="translate(480 158)">
      <circle r="91" fill="#0b1721" stroke="#617680" stroke-width="3"/>
      <circle r="85" fill="none" stroke="#657a80" stroke-width="4" stroke-dasharray="1 6"/>
      <circle r="76" fill="none" stroke="#78dbde" stroke-width="2" stroke-dasharray="46 19 10 4"/>
      ${repeat(8,i=>`<g transform="rotate(${i*45})">
        <path fill="#506778" stroke="#182531" stroke-width="3" d="M-26-66L-15-74H19L26-55L11-36H-12Z"/>
        <path fill="#adbdbb" d="M-25-66L-16-73H18L8-63H-13L-18-56Z"/>
        <path fill="#ba7844" d="M-7-60H12L8-47H-5Z"/>
      </g>`)}
      <circle r="42" fill="#0a1822" stroke="#95a5a4" stroke-width="5"/>
      <circle r="32" fill="#193643" stroke="#a9f4f2" stroke-width="4" stroke-dasharray="23 2"/>
      <path stroke="#70c4d7" fill="none" d="M-24 0L-12-21H12L24 0L12 21H-12ZM-13 0L-6-11H6L13 0L6 11H-6Z"/>
      ${glow(0,0,64,64,'arc')}${glow(0,0,163,3,'arc')}
    </g>
    <path fill="#162832" d="M0 252H314L343 226H617L646 252H960V360H0Z"/>
    <path fill="#7f9090" d="M0 252H314L343 226H617L646 252H960V270H0Z"/>
    <path fill="#304654" d="M292 265L347 231H615L674 265Z"/>
    ${glow(480,244,120,16,'arc')}
    <path stroke="#f2b568" stroke-width="4" d="M0 276H960"/>
    <path stroke="#273e4a" stroke-width="48" stroke-dasharray="77 7" d="M0 316H960"/>
    <path stroke="#10202a" stroke-width="8" stroke-dasharray="46 38" d="M15 307H960"/>
    <path stroke="#687e85" stroke-width="2" stroke-dasharray="46 38" d="M15 311H960"/>
    <path stroke="#ffd18a" stroke-width="2" stroke-dasharray="7 245" d="M54 306H960"/>
    <g transform="translate(584 262)">
      <path fill="#12212b" stroke="#829496" stroke-width="3" d="M0 0L13-58H104L119 0Z"/>
      <path fill="#235563" d="M10-9L19-49H98L107-9Z"/>
      <path stroke="#bceee6" stroke-width="3" d="M25-39H76M24-32H55M22-25H63M74-15V-30M82-15V-39M90-15V-24"/>
    </g>
    ${use('case','translate(200 266) scale(1.33)','#ab734a')}
    ${use('case','translate(61 314) scale(1.7)')}
    ${use('case','translate(155 358) scale(1.4)','#956044')}
    ${use('case','translate(746 269) scale(1.3)','#6f807d')}
    ${use('case','translate(706 366) scale(1.9)','#956044')}
    ${use('case','translate(837 363) scale(2.25)')}`;
}

function market() {
  // Stalls are projected toward the vanishing point at the back of the arcade.
  const arcade = `
    <path fill="#111f2b" d="M0 0H264L427 160V236L0 360Z"/>
    <path fill="#263c49" d="M0 0H218L425 170V182L0 22Z"/>
    <path fill="#425460" d="M0 20L425 180V185L0 32ZM282 0L433 150L430 156L250 0Z"/>
    <path fill="#0c1822" d="M0 0H138L421 170L0 12Z"/>
    <path stroke="#fcd796" stroke-width="5" stroke-dasharray="6 4 14 6 2 15" d="M50 19L385 151"/>
    <path stroke="#9dc1c8" stroke-width="3" stroke-dasharray="2 6 14 5" d="M140 71L418 191"/>
    <path fill="#152b3b" d="M177 0L205 16L219 160H187ZM288 60L302 75L313 178H292Z"/>
    <path stroke="#789ca6" stroke-width="2" d="M205 16L219 160M302 75L313 178"/>
    <path fill="none" stroke="#0b1721" stroke-width="3" d="M0 39Q227 207 396 186"/>
    <path fill="#2d5160" stroke="#82c4c9" stroke-width="2" d="M151 51L177 62V128L151 123Z"/>
    <path fill="none" stroke="#99eeed" stroke-width="3" d="M156 71L171 77V96L156 92ZM156 103L171 107M156 111L171 115"/>
    ${['#487f8d','#ab5941','#627d74','#ae623d'].map((cloth,i)=>`
      <g transform="translate(${404-i*i*23} ${244+i*i*10}) scale(${.23+i*i*.12})">
        <path fill="#192532" d="M-179 0V-212L-27-142V-32Z"/>
        <path fill="#9c663f" d="M-150-56V-143L-36-115V-69Z"/>
        <path stroke="#ffe89c" stroke-width="4" d="M-158-138L-34-112"/>
        ${glow(-100,-115,83,56)}
        <path fill="#2c3438" d="M-141-57V-98H-127V-68H-113V-93H-100V-61H-88V-89H-72V-62H-62V-93H-53V-59Z"/>
        <path fill="${cloth}" d="M-177-164L-136-204L-18-150L0-121V-99L-177-133Z"/>
        <path fill="#fff2c1" opacity=".38" d="M-177-164L-136-204L-128-200L-160-160ZM-105-147L-93-184L-84-180L-92-144ZM-45-132L-44-162L-37-159L-33-129Z"/>
        <path fill="#17121b" opacity=".36" d="M-177-164L0-121V-99L-177-133Z"/>
        <path stroke="#ffcd79" stroke-width="2" stroke-dasharray="3 7" d="M-177-136L0-103"/>
        <path fill="#183040" stroke="#445963" stroke-width="2" d="M-152-66L-26-70V-28L-152 0Z"/>
        <path fill="#b3ac91" d="M-152-66L-170-77L-51-75L-26-70Z"/>
        <path stroke="#1c2832" stroke-width="7" d="M-154-135V0M-26-114V-27"/>
        <path stroke="#8da3a5" stroke-width="2" d="M-151-135V-1M-23-110V-27"/>
        <path fill="${cloth}" d="M-24-72H-18V-28L-24-26Z"/>
        ${use('case','translate(-132 -63) scale(.63)','#925d36')}
        ${use('case','translate(-84 -17) scale(.64)')}
      </g>`).join('')}`;
  return `${outlook()}${floor()}
    <path fill="#243c4d" d="M0 0H960V24H0Z"/>
    <path fill="none" stroke="#233442" stroke-width="9" d="M120 0L400 184M840 0L560 184M370 0L450 173M590 0L510 173"/>
    <path fill="none" stroke="#0d2531" stroke-width="10" d="M0 168Q455-121 960 168M210 182Q480-3 750 182M349 195Q480 67 611 195"/>
    <path stroke="#182b38" stroke-width="9" d="M412 196H548M410 190V240M550 190V240"/>
    <path fill="none" stroke="#ddf6f3" stroke-width="2" d="M0 175Q455-114 960 175M210 189Q480 4 750 189"/>
    ${arcade}<g transform="translate(960) scale(-1 1)">${arcade}</g>
    <path fill="none" stroke="#121923" stroke-width="2" d="M130 12Q480 164 830 12M215 9Q375 120 694 96"/>
    ${repeat(11,i=>{
      const t=(i+1)/12,x=130+700*t,y=12+304*t*(1-t);
      return `<g transform="translate(${x} ${y}) scale(${i%2?.58:.93})">
        <path stroke="#2e3840" stroke-width="2" d="M0 0V18M-6 16H6M-6 37H6"/>
        <path fill="#ffbe69" d="M-6 17H6L10 26L5 36H-5L-10 26Z"/>
        <path fill="#fff5cd" d="M-3 18H3V35H-3Z"/>
        ${glow(0,27,47,47)}
      </g>`;
    })}
    <path fill="none" stroke="#cbdece" stroke-width="2" stroke-dasharray="4 6 15 4" d="M180 207L345 212M795 209L613 215"/>
    ${glow(478,262,66,49)}
    ${use('case','translate(144 344) scale(1.3)','#795035')}
    ${use('case','translate(720 341) scale(1.16)','#466379')}
    ${use('case','translate(781 362) scale(1.4)','#aa7745')}`;
}

function yard() {
  return `${outlook()}
    <g fill="none" stroke-linejoin="bevel">
      <path stroke="#172735" stroke-width="52" d="M108 270V82L208-12H773L865 81V270"/>
      <path stroke="#506676" stroke-width="13" d="M115 270V83L207-4H770L859 81V270"/>
      <path stroke="#bee2dc" stroke-width="3" stroke-dasharray="27 4 4 35" d="M130 241V89L209 17H760L841 91V241"/>
    </g>
    ${use('truss','translate(0 12)')}
    ${floor()}
    <ellipse cx="493" cy="269" rx="302" ry="34" fill="#0c1821" opacity=".85"/>
    <path fill="#172936" stroke="#617382" stroke-width="3" d="M202 285L251 255H691L747 285V300H202Z"/>
    <path stroke="#ffbf72" stroke-width="4" stroke-dasharray="19 18 3 6" d="M204 291H743"/>
    <path fill="#232b2f" stroke="#a07643" stroke-width="5" d="M305 278L337 211H383L410 278ZM529 278L535 213H580L615 278Z"/>
    <path stroke="#4f5d5d" stroke-width="10" d="M338 270L367 222M379 271L352 222M548 271L572 224M580 271L547 224"/>
    <path stroke="#d2a059" stroke-width="5" stroke-dasharray="4 5" d="M315 268H399M533 268H603"/>
    <g transform="translate(485 178) rotate(-4)">
      <path fill="#1b3143" stroke="#152634" stroke-width="4" d="M-229-29L-122-33L-49-53H57L120-23L220-1L268 23L197 42H-87L-111 27H-226Z"/>
      <path fill="#466077" d="M-173-19L-218-105L-199-100L-110-53L-43-32Z"/>
      <path fill="#c6cdc7" d="M-208-92L-179-78L-135-47L-174-39Z"/>
      <path fill="#819198" d="M-129-28L-48-57H54L132-21L219-4L268 23L62 16Z"/>
      <path fill="#d8d5c0" d="M-119-30L-41-56H57L81-43L-29-40ZM85-10L210-3L264 21L149 13Z"/>
      <path fill="#101f2c" stroke="#afbfbd" stroke-width="3" d="M-11-45L26-77H66L125-28L54-21Z"/>
      <path fill="#7fbece" d="M3-46L30-72H44L33-46ZM48-72H63L103-39L83-34L39-45Z"/>
      <path fill="#c4e3dd" d="M3-46L29-71H65L73-64H30Z"/>
      <path fill="#d89045" d="M-10-27L15-20L-9 12H-36ZM-212-101L-194-96L-176-76L-206-88ZM163 0H180L208 13L188 11Z"/>
      <path fill="#1a3345" d="M-116-13L14 9L-52 36L-237 64L-258 52Z"/>
      <path fill="#92a3ab" d="M-115-11L-4 9L-34 23L-240 56L-252 51Z"/>
      <path fill="#31465b" d="M-116-6L-38 9L-138 17L-181 40L-208 44Z"/>
      <path fill="#c68848" d="M-241 47L-186 32L-197 48L-239 55Z"/>
      <path fill="#14232f" stroke="#627a84" stroke-width="2" d="M-230-41H-117L-75-17L-111 0H-230Z"/>
      <path fill="#bac7c5" d="M-219-40H-117L-83-20H-219Z"/>
      <path stroke="#2c3f4a" stroke-width="19" stroke-dasharray="5 4" d="M-209-29H-165"/>
      <path stroke="#91e1ed" stroke-width="5" d="M-228-37V-3M-220 5V23"/>
      ${glow(-231,-16,64,40,'arc')}
      <path stroke="#ffda8e" stroke-width="3" stroke-dasharray="10 3 3 4" d="M49 15L113 19M191 26H232"/>
      <path fill="#526878" d="M-4 39L37 18L110 22L137 37ZM142 25H181L203 34L157 38Z"/>
      <path stroke="#1e3242" stroke-width="6" stroke-dasharray="3 4" d="M42 28H102"/>
    </g>
    ${use('truss','translate(0 315)')}
    ${[0,1].map(side=>`<g transform="translate(${side*960} ${side?0:13}) scale(${side?-1:1} 1)">
      <path stroke="#223849" stroke-width="8" d="M74 0V312M123 0V312"/>
      <path fill="url(#deck-steel)" d="M82 0H113V311H82Z"/>
      <path fill="#152636" d="M0 283H105L174 316V360H0Z"/>
      <path fill="none" stroke="#122332" stroke-width="34" d="M115 270L175 134L239 113"/>
      <path fill="none" stroke="#b88045" stroke-width="21" d="M116 270L175 134L239 113"/>
      <path fill="none" stroke="#e5c69b" stroke-width="4" d="M105 268L165 126L233 104"/>
      <circle cx="175" cy="134" r="22" fill="#213342" stroke="#bc8f5e" stroke-width="5"/>
      <circle cx="175" cy="134" r="8" fill="#8d9fa4"/>
      <path fill="#192836" d="M218 107L239 95L269 112L275 130L261 133L239 116L233 131Z"/>
    </g>`).join('')}
    ${glow(688,130,74,56,'arc')}${glow(688,130,157,4,'arc')}
    <path stroke="#edfbff" stroke-width="2" d="M686 130l-9-20m10 22l11 16m-15-14l-32 12m31-16l-18-12m25 14l27-10"/>
    ${use('case','translate(85 353) scale(1.5)','#795b40')}
    ${use('case','translate(180 350) scale(1.1)')}
    ${use('case','translate(756 349) scale(1.4)','#72563e')}`;
}

const scenes = { shop, market, yard };
export function facilityArt(node = {}, facility = 'shop') {
  const type = Object.hasOwn(horizons, node.stationType) ? node.stationType : 'industrial';
  const scene = Object.hasOwn(scenes, facility) ? facility : 'shop';
  const svg = `<svg class="facility-art" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%"
      viewBox="0 0 960 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
    ${definitions(horizons[type])}
    ${scenes[scene]()}
    <rect width="960" height="360" fill="url(#deck-edge)"/>
  </svg>`;
  return svg.replaceAll('deck-', `interior-${type}-${scene}-`);
}
