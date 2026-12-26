import { renderDockedDrone } from '../../player-art.js';
import { ink, dark, steel, alloy, light, white, edge, amber, coral, mint, cyan, path, line, disk, group, collar, lamp } from './industrial-metal.js';

// 60 units per cell, including the cutouts in L and T shapes. A cell can
// shrink to 24 CSS pixels, so identify a part by silhouette and large facets.
// Function accents are independent of the tier-colored enamel inlays.
const enamel = 'currentColor';
const shell = (d, fill = steel) => path(d, fill, ink, 3);
const part = (cols, rows, body) => ({ cols, rows, body });

// A common flight profile links the launcher, side rails and salvo controller.
const missile = shell('M0 0 11 21V55L17 72 0 67 -17 72 -11 55V21Z', alloy)
  + path('M-10 21H10V58H-10Z', light)
  + path('M4 21H10V58L4 62Z', steel)
  + path('M0 1 11 22H-11ZM-11 45H11V54H-11Z', coral)
  + path('M0 1 0 16 -10 21ZM-10 55H-5L-14 69Z', '#ffbb78')
  + path('M0 2 10 21H4ZM2 45H11V54H2Z', '#ad3929')
  + path('M6 58 11 55 15 70 7 67ZM-6 58 -11 55 -15 70 -7 67Z', steel)
  + line('M-7 25V41M-7 47V52', white, 3) + line('M-9 22H9M-9 57H9', ink, 2)
  + line('M-2 29H3M-2 33H3M-2 37H3', steel, 1.6)
  + line('M-8 19 -2 7', edge, 1.5);

// The first three emitters are named after their spectrum (red, blue, UV).
// Keep the paired lenses visible even when the preview is just one cell wide.
const beamSpectra = { white: '#ff5264', green: '#449fff', blue: '#b969ff',
  purple: '#58e8ff', orange: '#66ffc4', red: '#ffe37e' };
const beamHead = hue => part(1, 3,
    shell('M10 4H21L24 22V68H36V22L39 4H50L55 76 48 94H12L5 76Z')
    + path('M10 5H18L15 65 6 76ZM40 5H49L45 64 37 68Z', light)
    + path('M20 16 30 3 40 16V77L30 84 20 77Z', hue)
    + line('M30 7V81', dark, 4)
    + line('M25 18V70M35 18V70', white, 4)
    + line('M13 33 11 51M44 33 43 51', enamel, 6)
    + shell('M6 77 19 66 30 83 41 66 54 77V146L44 161V174H16V161L6 146Z', dark)
    + path('M7 77 19 68 14 112V143L7 146ZM53 77 41 68 46 112V143L53 146Z', alloy)
    + path('M14 84 30 94 46 84V139L30 149 14 139Z', dark, ink)
    + path('M30 89 42 114 30 141 18 114Z', hue)
    + path('M30 94 35 114 30 134 25 114Z', white)
    + line('M16 153H44', enamel, 7) + line('M21 168H39', amber, 4)
    + path('M6 76 19 65 15 84 7 93ZM41 66 54 76 53 92 45 84Z', steel)
    + path('M7 77 19 66 12 79 7 80ZM43 69 53 77 48 78Z', edge)
    + path('M47 89 54 94V145L48 146ZM17 115 30 141 19 137Z', '#162238')
    + line('M10 6H17M40 6H47M8 20 13 18M39 20 44 18M16 150H30', edge, 2)
    + line('M10 100V123M49 100V123M19 160H41', ink, 3)
    + line('M9 92H14M46 92H51M9 103H14M46 103H51M9 127H14M46 127H51', steel, 2)
    + line('M6 64 16 59M40 64 51 59M7 134 14 131M46 131 53 134', enamel, 3));
const beams = Object.fromEntries(Object.entries(beamSpectra).map(([tier, hue]) => [tier, beamHead(hue)]));

const weapons = {
  beam: beams.white,
  cannon: part(1, 3,
    shell('M12 5H48V23L42 31V96H18V31L12 23Z')
    + path('M13 6H24V23L27 31V89H19V30L13 23Z', light)
    + path('M35 7H47V24L41 30V88H35Z', dark)
    + line('M16 10H44', ink, 6) + line('M18 36H42M18 47H42M18 58H42', amber, 5)
    + shell('M10 72H50L56 89V148L44 162V175H16V162L4 148V89Z', dark)
    + path('M11 73H49L54 88H6Z', enamel)
    + path('M6 93H18L22 147 15 155 6 146ZM54 93H42L38 147 45 155 54 146Z', alloy)
    + path('M7 94H14V143L7 136ZM44 94H53L44 132Z', light)
    + path('M23 102 30 92 37 102V146H23Z', '#c46e26')
    + path('M24 102 30 94V146H24Z', amber)
    + line('M25 112H35M25 124H35M25 136H35', ink, 5) + line('M20 164H40', enamel, 6)
    + path('M11 74H50L52 79H10ZM7 94H14V133L7 140Z', light)
    + line('M9 81H29M21 34V60M19 162H26', edge, 2)
    + line('M14 20H46M20 66H40M10 107H17M43 107H50M10 135H17M43 135H50', steel, 3)
    + line('M17 15H43M18 152H42M20 173H40', ink, 3)
    + line('M43 95V129M17 97V121', white, 1.8)),

  railgun: part(1, 4,
    shell('M6 16 22 4V121H38V4L54 16V203L45 217V235H15V217L6 203Z', dark)
    + path('M8 17 20 8V126H8ZM40 8 52 17V126H40Z', alloy)
    + path('M9 18 14 12V115H9ZM41 10 46 15V115H41Z', light)
    + path('M23 17H37V130H23Z', '#7b421d')
    + line('M30 20V135', '#ffe782', 6)
    + [36, 64, 92, 120].map(y => group(`translate(0 ${y})`,
      shell('M4 0H56V14H4Z', '#a34624') + path('M5 1H55V7H5Z', amber)
      + line('M11 3H20', '#fff1ae', 4))).join('')
    + shell('M4 143H56V199L43 211H17L4 199Z')
    + path('M6 144H19V196L29 209H18L6 198ZM41 144H54V198L41 209Z', light)
    + path('M19 144H41V194L30 206 19 194Z', ink)
    + line('M30 151V191', amber, 9)
    + line('M10 167H18M42 167H50M19 221H41', enamel, 8)
    + line('M20 12V118M38 12V118', dark, 1.8)
    + line('M7 17 20 6M8 146H48M9 175V191M18 215H38', edge, 2)
    + line('M9 154H17M9 161H17M43 154H51M43 161H51M20 229H40', dark, 3)
    + line('M28 151V184M9 26H14', white, 2)),

  missile: part(2, 2,
    shell('M5 39 20 24H100L115 39V93L99 111H21L5 93Z', dark)
    + path('M7 40 20 26H100L113 40Z', alloy)
    + path('M7 44H113V87H7Z', ink)
    + group('translate(25 23)', missile) + group('translate(95 23)', missile)
    + group('translate(60 5) scale(1.18)', missile)
    + shell('M5 84H115V96L103 107H17L5 96Z')
    + path('M8 86H112L101 93H19Z', light)
    + path('M36 93H84L76 105H44Z', dark) + line('M47 99H73', enamel, 6)
    + line('M9 85H47M8 39 19 27M88 85H104', edge, 2)
    + line('M17 100H31M89 100H103M42 95H78', ink, 3)
    + line('M13 87H18M102 87H107', white, 2)),

  drone: part(3, 2,
    shell('M5 14 15 5H165L175 14V42L164 52H112V103L102 115H78L68 103V52H16L5 42Z', dark)
    + path('M7 15 17 7H163L173 15 145 19H35ZM70 62H79V104L70 101ZM101 62H110V101L101 104Z', alloy)
    + path('M39 18H141V49H102V99H78V49H39Z', ink)
    + path('M7 16H34L43 25V44H14L7 38ZM173 16H146L137 25V44H166L173 38Z', steel)
    + path('M8 16H33L24 25H8ZM172 16H147L156 25H172Z', light)
    + line('M16 32H33M147 32H164M83 90H97', enamel, 7)
    + line('M83 81H97M84 104H96', amber, 4)
    + line('M10 13 17 7H56M140 7H164M72 65V91', edge, 2)
    + line('M16 40H31M149 40H164M46 12H61M119 12H134M87 96H93', dark, 3)
    + group('translate(90 43) scale(3.4)', renderDockedDrone())),

  siegebeam: part(2, 3,
    shell('M4 25 16 4H23V73H37V4H44L56 25V70H103L116 83V102L103 114H54V149L41 175H19L4 149Z', dark)
    + path('M6 26 18 6 14 62 6 71ZM44 8 54 26V71L46 62Z', light)
    + path('M20 13 30 2 40 13V104H20Z', '#e03868')
    + line('M30 10V90', '#fff1e9', 8)
    + path('M57 72H102L113 83H64L55 105ZM67 101H114L101 112H57Z', alloy)
    + line('M66 92H106', enamel, 9) + line('M72 92H99', '#ffe1b6', 4)
    + shell('M4 67 30 84 56 67V143L40 165H20L4 143Z')
    + path('M5 70 16 79V137L6 142ZM55 70 44 79V137L54 142Z', enamel)
    + path('M30 74 49 112 30 154 11 112Z', '#7f244e', ink)
    + path('M30 79 44 112 30 146 16 112Z', '#ff547d')
    + path('M30 86 35 106 43 112 35 118 30 140 25 118 17 112 25 106Z', white)
    + line('M22 163H38', amber, 5)
    + line('M6 26 18 6M59 73H99M7 71 17 78M22 156H29', edge, 2)
    + line('M7 87H13M7 98H13M7 109H13M7 120H13M47 87H53M47 98H53M47 109H53M47 120H53M78 77H97', steel, 3)),
};

// Banked plates read as one continuous piece when the armor is rotated.
const plate = shell('M0 12 10 2H46L54 12 47 46 39 52H10L2 45Z')
  + path('M1 12 11 4H45L35 13 25 39 5 44Z', alloy)
  + path('M2 12 11 4H44L34 11 15 12 5 38Z', light)
  + path('M35 14 50 13 43 45 27 41Z', dark)
  + path('M35 14H48L45 25H32Z', enamel)
  + path('M9 36 15 13 26 12Z', '#cacbc0')
  + path('M12 38 26 22 34 19 27 39Z', '#728a9c')
  + line('M3 12 11 4H31M9 41H23', edge, 2)
  + line('M10 45H36M15 18H21', dark, 3);

const chargeCell = shell('M0 5 4 0H15L20 5V56L15 62H4L0 56Z', '#175752')
  + path('M2 6H17V56H2Z', '#24966a')
  + path('M2 6H8V55H2Z', '#7bed94')
  + path('M2 6H17V16L2 29Z', '#56d990')
  + line('M4 10V21M4 37V48', '#d0ffb7', 2.2)
  + line('M0 4H18M0 57H18', alloy, 4)
  + line('M1 3H9M1 56H8', edge, 1.6);

const systems = {
  battery: part(2, 2,
    shell('M7 26 20 13H36V5H84V13H99L112 26V99L96 114H23L7 99Z')
    + path('M9 27 21 15H98L108 25H20V95L10 101ZM38 6H82V12H38Z', light)
    + path('M104 27H110V99L96 112H23L17 105 96 98ZM65 7H83V14H65Z', dark)
    + path('M23 27H98V99H23Z', ink)
    + [26,50,74].map(x => group(`translate(${x} 32)`,chargeCell)).join('')
    + path('M8 46H23V83H8ZM95 46H110V83H95Z', alloy, ink, 3)
    + line('M14 53V69M101 53V69M30 20H49', steel, 4)
    + path('M66 36 42 66H55L52 89 77 57H63Z', '#ffd065', ink, 4)
    + path('M65 38 45 64H53ZM71 60 54 83 59 60Z', white)
    + line('M45 105H75', enamel, 6)
    + line('M11 27 21 16H61M12 48H21M38 7H55', edge, 2)
    + line('M26 105H35M85 105H94M69 20H79M85 20H90', dark, 3)),

  capacitor: part(1, 2,
    shell('M17 5H43V14L54 24V99L43 113H17L6 99V24L17 14Z', dark)
    + path('M18 7H42V15H18ZM8 24 18 15H42L52 24ZM8 97H52L42 110H18Z', alloy)
    + path('M10 31H50V92H10Z', '#6845a8')
    + path('M11 32H21V91H11Z', '#b093ff')
    + path('M25 32H39V91H25Z', '#e5baff')
    + line('M8 46H52M8 60H52M8 74H52', ink, 7)
    + line('M11 44H49M11 58H49M11 72H49', light, 3)
    + line('M18 25H42M20 103H40', enamel, 6)
    + path('M11 32H34L11 56ZM26 63H40L26 79Z', '#fffbec54')
    + line('M8 25 18 16H32M20 8H29M8 96H25M11 44H24M11 58H23M11 72H21', edge, 2)
    + line('M45 28V90M16 111H36', steel, 2)),

  reactor: part(2, 2,
    shell('M5 17 17 5H40L53 17V67H103L115 79V101L102 114H21L5 98Z', dark)
    + path('M7 18 17 7H40L51 18V27H7ZM94 69H102L113 80V101L103 111H94Z', alloy)
    + path('M8 17 18 8H40L32 16ZM96 70H103L112 80H96Z', light)
    + path('M11 31H47V61H11ZM65 73H91V108H65Z', '#a45319')
    + line('M14 35H44M14 46H44M14 57H44M69 76V104M78 76V104M87 76V104', amber, 5)
    + line('M17 23H41M101 83V100', enamel, 6)
    + line('M9 19 18 8H36M9 29V57M60 70H93M97 72H103', edge, 2)
    + line('M16 36H28M16 47H26M16 58H31M71 77V91M79 77V88', white, 2)
    + line('M100 77H105M99 105H104M43 34V55', steel, 2)
    + collar(34,84,31)
    + disk(34,84,22,dark)
    + path('M34 84 15 74Q21 63 33 63ZM34 84 53 74Q59 86 51 96ZM34 84 36 105Q22 106 17 97Z', amber)
    + line('M22 69Q27 65 33 65M54 79V87M24 101 30 103', edge, 2)
    + lamp(34, 84, 13, '#ff8e2e')),

  armor: part(3, 1,
    shell('M5 11H161L175 23V45L165 54H18L5 44Z', dark)
    + group('translate(5 4)', plate) + group('translate(44 4)', plate)
    + group('translate(83 4)', plate) + group('translate(122 4)', plate)
    + path('M138 16H144L134 38H128ZM149 16H155L145 38H139Z', amber)),

  shield: part(2, 2,
    shell('M60 4 110 22 106 65 91 90 60 116 29 90 14 65 10 22Z')
    + path('M60 6 108 23 95 34 60 21 25 34 21 65 15 65 12 24Z', light)
    + path('M108 24 104 65 89 90 60 113 31 90 59 101 95 62 96 34Z', dark)
    + path('M60 17 98 32 94 62 82 83 60 100 38 83 26 62 22 32Z', '#103466', ink, 4)
    + path('M60 21 94 34 60 54 26 34Z', '#218ad2')
    + path('M26 36 60 54V96L41 79 30 61Z', '#1662a5')
    + path('M26 35 60 21 42 45Z', cyan)
    + line('M26 36 60 54 94 35M60 54V92M48 27 48 46 32 55M72 27V46L88 55M43 80 60 69 77 80', '#83d6ff', 1.8)
    + line('M60 26 84 36 81 58 72 74 60 83 48 74 39 58 36 36Z', '#8ff7ff', 2)
    + line('M13 26 60 8 86 17M15 29 17 48M37 93 58 111', edge, 2)
    + path('M12 28 22 36 25 59 17 65ZM107 28 98 36 95 59 103 65Z', alloy)
    + path('M17 65 26 61 46 87 42 94 29 87ZM103 65 94 61 74 87 78 94 91 87Z', enamel, ink, 2.5)
    + line('M22 68 28 76M92 76 98 68M48 15 60 11 72 15M59 109 69 100', steel, 3)
    + collar(60,53,17) + lamp(60,53,13,cyan)),

  pointdefense: part(2, 2,
    shell('M5 7H87L113 32V103L101 115H80L69 103V52H5V36H65V23H5Z')
    + path('M7 8H79L85 14H7ZM7 37H68V43H7ZM71 61H80V108L71 101Z', light)
    + line('M13 9V21M13 38V50M27 9V21M27 38V50', dark, 6)
    + line('M42 9V21M42 38V50', amber, 7)
    + path('M81 54H109V101L100 111H81Z', dark)
    + line('M86 75H104M86 84H104M86 93H104', enamel, 5)
    + shell('M61 9 76 4H100L115 20V50L101 63H74L61 50Z', alloy)
    + path('M63 11 77 6H98L81 13 63 29Z', light)
    + path('M114 27V49L100 61H76L97 52Z', steel)
    + collar(88,33,22) + lamp(88, 33, 17, '#55e9b4')
    + line('M88 9V18M88 48V57M64 33H73M103 33H112', ink, 4)
    + line('M6 8H29M6 37H28M66 11 76 6H86M72 70V94', edge, 2)
    + line('M16 20H23M16 48H23M86 102H99M85 110H97', steel, 2)),

  thruster: part(2, 2,
    path('M23 80H97L90 103 79 96 60 118 41 96 30 103Z', '#348efc', ink)
    + path('M30 83H90L87 97 78 90 60 114 42 90 33 97Z', cyan)
    + path('M43 82H77L60 103Z', white)
    + shell('M31 7H89L100 19V48L89 59 103 77V86H17V77L31 59 20 48V19Z', dark)
    + path('M22 20 32 9H88L98 20V43L89 56H31L22 43Z', alloy)
    + path('M24 20 33 10H70L36 20V44L31 52 24 42Z', light)
    + path('M39 18H81V58H39Z', ink)
    + line('M46 24H74M46 34H74M46 44H74', cyan, 5)
    + path('M32 59H88L100 76H20Z', enamel)
    + path('M30 60H42L36 76H20ZM78 60H90L100 76H84Z', steel)
    + line('M23 82H97', mint, 4)
    + path('M83 18H97V41L84 54ZM62 61H77L82 76H66Z', steel)
    + path('M24 20 33 11H66L48 16H37L32 28 29 47 25 40Z', white)
    + line('M25 20 33 10H70M26 74 33 60H49M22 80H50', edge, 2)
    + line('M34 31V42M89 31V42M36 56H83M41 62 37 75M52 62 50 75M68 62 70 75M79 62 83 75', dark, 3)
    + line('M46 24H58M46 34H52M46 44H64M46 89 60 104 72 89', white, 2)),

  booster: part(1, 3,
    path('M3 126H57L48 164 40 155 30 177 20 155 12 164Z', '#ec5333', ink)
    + path('M7 130H53L46 154 37 141 30 170 23 141 14 154Z', amber)
    + path('M10 130H24L15 149ZM36 130H50L45 149Z', white)
    + shell('M5 26 13 6H22L30 26 38 6H47L55 26V100L48 111 56 131H4L12 111 5 100Z')
    + path('M7 27 14 8H21L15 28V95H7ZM32 27 39 8H46L40 28V95H32Z', light)
    + path('M21 26H28V96H21ZM46 26H53V96H46Z', dark)
    + path('M6 30H54V45H6ZM6 89H54V102H6Z', enamel, ink)
    + line('M17 52V80M42 52V80', amber, 7)
    + path('M12 110H48L54 129H6Z', dark)
    + line('M30 48V88M30 104V130', ink, 5)
    + line('M9 126H23M37 126H51', amber, 5)
    + line('M7 24 13 7H20M32 25 40 8H47M9 33H21M9 92H21M12 111H28', edge, 2)
    + line('M13 116 10 121M46 116 49 121M17 39H22M37 39H42M16 96H21M37 96H42', steel, 3)),

  emp: part(2, 2,
    collar(60,60,54)
    + disk(60, 60, 33, '#30245e')
    + [0, 90, 180, 270].map(angle => group(`rotate(${angle} 60 60)`,
      shell('M40 9 50 4H70L80 9 72 25H48Z', enamel)
      + path('M42 10 51 6H70L77 10Z', light)
      + path('M46 17H74L71 24H49Z', dark)
      + line('M52 12H67', edge, 2)
      + line('M24 29 32 21', '#c888ff', 8)
      + line('M22 28 28 23', white, 2)
      + line('M31 40 40 31', '#e6c1ff', 4))).join('')
    + line('M49 35A27 27 0 0 0 39 76M78 40A27 27 0 0 1 67 86', '#805aad', 2)
    + path('M64 27 36 65H54L47 98 85 53H65L74 27Z', '#c778ff', ink)
    + path('M66 32 45 61H60L55 84 76 57H60L69 32Z', white)),
};

// The navigation computers grow around the same optic. Unoccupied corners
// stay empty so another component can nest beside an installed computer.
const optic = shell('M5 15 15 5H45L55 15V45L45 55H15L5 45Z')
  + path('M7 16 16 7H44L36 13H18L7 25ZM8 39 14 47 30 53H16L8 45Z', light)
  + path('M54 21V44L44 54H31L44 45Z', dark)
  + line('M23 9H37M23 51H37', enamel, 6)
  + line('M7 18 16 7H23M8 24V38M40 49 47 45', edge, 1.6)
  + path('M8 30Q30 2 52 30Q30 58 8 30Z', enamel, ink, 2)
  + collar(30,30,17) + lamp(30, 30, 13, mint);

const support = {
  scanner: part(2, 1,
    shell('M47 35H73L89 55H31Z', dark)
    + path('M45 45H75L82 52H38Z', enamel)
    + shell('M9 13 60 22 111 13 101 29 81 40H39L19 29Z', alloy)
    + path('M15 17 60 24 105 17 92 25 60 31 23 24Z', light)
    + path('M60 31 92 25 102 22 81 37H60Z', steel)
    + line('M60 14V30', ink, 7) + lamp(60, 13, 10, mint)
    + line('M33 6 40 13M87 6 80 13M15 6 22 9M105 6 98 9', mint, 4)
    + line('M12 15 42 20M46 45H58', edge, 2)
    + line('M29 20 39 37M43 22 49 38M77 22 71 38M91 20 81 37M48 50H72', dark, 2)),

  repairbot: part(1, 2,
    shell('M9 53H51L57 72V93H49L43 79V110H17V79L11 93H3V72Z')
    + path('M5 72 14 54H46L55 72 46 67H14Z', amber)
    + line('M30 10V27', alloy, 6) + lamp(30, 10, 8, amber)
    + shell('M5 32 16 21H44L55 32V52L44 64H16L5 52Z', enamel)
    + path('M7 32 17 23H43L35 30H15L7 45Z', light)
    + path('M11 37H49V50L42 55H18L11 50Z', ink)
    + line('M22 42V48M38 42V48', mint, 6)
    + path('M14 67H46V106H14Z', dark)
    + line('M30 76V95M21 85H39', mint, 8)
    + line('M12 111H24M36 111H48', light, 7)
    + line('M6 34 16 23H35M6 71 14 56H26M11 109H20', edge, 2)
    + line('M14 33H33M19 101H39M10 78V83M49 78V83', steel, 2)
    + line('M23 43H24M38 43H39', white, 2)),

  prism: part(1, 1,
    line('M3 31H24', white, 6)
    + line('M31 27 55 15', '#ff755f', 5) + line('M34 31H56', mint, 5)
    + line('M33 35 55 46', '#799bff', 5)
    + shell('M9 49 27 5 46 49Z', '#8a64dd')
    + path('M27 9 28 35 13 46Z', '#b0f2ff')
    + path('M28 35 27 9 42 46Z', '#e5c1ff')
    + path('M13 47 28 35 41 47Z', '#5c3da6')
    + line('M17 31H29', white, 4)
    + path('M27 10 29 34 36 30ZM17 45 27 34 22 44Z', '#fffce6')
    + shell('M7 47H47L42 56H12Z', steel)
    + line('M11 49H42', edge, 2) + line('M19 53H35', enamel, 3)),

  ai_basic: part(1, 1, optic),
  ai_tactical: part(1, 2,
    shell('M7 34H53V103L42 114H18L7 103Z', dark)
    + path('M10 51H18V103L10 98ZM42 51H50V98L42 103Z', alloy)
    + line('M17 77 30 65 43 77M17 96 30 84 43 96', enamel, 7)
    + line('M24 107H36', amber, 5)
    + line('M11 62V86M17 73 27 65M17 92 27 84', edge, 2)
    + line('M11 94H17M43 94H49M11 99H17M43 99H49', dark, 2) + optic),
  ai_advanced: part(2, 2,
    shell('M8 26H52V68H104L115 79V103L104 114H20L8 102Z', dark)
    + path('M10 51H20V100L10 96ZM52 70H103L111 78H52Z', alloy)
    + line('M23 51V83L40 99H91M37 50V78L45 86H89', enamel, 6)
    + line('M12 57V89M54 71H87M47 91H61',edge,2)
    + collar(30,91,19) + lamp(30, 91, 14, mint)
    + group('translate(64 64) scale(.9)', optic) + optic),
};

// Controllers share a dark readout and a tier-colored connector. The diagram
// remains above the plug and price label both in trade and in the live bay.
const controller = diagram => part(1, 2,
  shell('M5 17 16 5H44L55 17V98L42 113H18L5 98Z')
  + path('M7 17 17 7H43L52 17H14V94L7 98Z', light)
  + path('M40 7 54 18V97L41 112H20L44 87H48V17Z', dark)
  + path('M12 19H48V85H12Z', ink)
  + path('M13 21H47L13 49Z', '#122838')
  + path('M7 86H53V101H7Z', enamel, ink)
  + line('M8 17 18 7H38M9 85H34M9 24V55', edge, 2)
  + line('M26 12H39M9 67V76M14 94H19M22 94H27M30 94H35', dark, 3)
  + line('M42 94H46', white, 4)
  + line('M18 106V112M30 106V112M42 106V112', amber, 6)
  + diagram);

const attachments = {
  beam_ripple: controller(
    line('M30 55V78', coral, 10) + line('M30 54V77', white, 4)
    + path('M10 34a20 9 0 1 0 40 0 20 9 0 1 0 -40 0Z', ink, '#ff806f', 5)
    + path('M15 53a15 7 0 1 0 30 0 15 7 0 1 0 -30 0Z', ink, '#ffc3ad', 4)),
  kinetic_spread: controller(
    line('M30 76V27M30 74 11 37M30 74 49 37', amber, 6)
    + line('M30 26V32M9 35 12 41M51 35 48 41', white, 7)
    + path('M20 81V66H40V81Z', alloy, ink)),
  missile_side: controller(
    line('M38 36H46M22 66H14', amber, 5)
    + group('translate(4 36) rotate(-90) scale(.52)', missile)
    + group('translate(56 66) rotate(90) scale(.52)', missile)),
  missile_salvo: controller(
    line('M30 79V50M14 55 30 71 46 55', coral, 5)
    + group('translate(14 34) scale(.39)', missile)
    + group('translate(30 18) scale(.39)', missile)
    + group('translate(46 34) scale(.39)', missile)),
  beam_charge: controller(
    line('M30 28V78', coral, 12) + line('M30 28V78', white, 4)
    + path('M13 32H47L40 43H20ZM17 51H43L38 59H22Z', amber, ink, 3)
    + lamp(30, 28, 10, coral)),
  missile_cluster: controller(
    group('translate(30 43) scale(.5)', missile)
    + line('M30 45 13 28M30 45V20M30 45 47 28', amber, 5)
    + disk(13, 28, 4, white) + disk(30, 20, 4, white) + disk(47, 28, 4, white)
    + lamp(30, 45, 9, amber)),
  swing_mount: controller(
    line('M12 35Q30 19 48 35', mint, 5)
    + path('M8 38 14 23 23 36ZM52 38 46 23 37 36Z', mint)
    + line('M30 69 17 46', alloy, 10) + line('M30 69 17 46', white, 3)
    + disk(30, 67, 14, steel) + lamp(30, 67, 9, amber)),
  linked_fire: controller(
    line('M19 31 41 52 19 73', cyan, 6)
    + lamp(19, 31, 10, cyan) + lamp(41, 52, 10, mint) + lamp(19, 73, 10, cyan)),
  drone_autonomy: controller(
    line('M23 23H17V31M37 23H43V31M17 36V42H23M43 36V42H37', amber, 4)
    + disk(30, 32, 5, coral) + disk(30, 32, 2, white)
    + group('translate(30 65) scale(2)', renderDockedDrone())),
};

const materials = {
  refit_conductor: part(1, 1,
    shell('M5 17 16 6H54V43L43 54H5Z', '#754128')
    + path('M7 18 17 8H52L44 16H14V45L7 52Z', '#e68031')
    + path('M12 14 18 8H45L40 12ZM7 18 11 14V35L7 39Z', '#ffd380')
    + path('M50 27V42L41 51H30L44 46Z', '#482f25')
    + line('M45 20H20V30H40V42H14', '#ffcb51', 6)
    + line('M21 18H39M21 28H38M19 40H39', white, 1.5)
    + disk(45, 20, 5, '#fff3b5') + disk(14, 42, 5, '#fff3b5')
    + disk(45,20,2.5,ink) + disk(14,42,2.5,ink)),

  refit_optics: part(1, 1,
    shell('M5 16 30 3 55 16V44L30 57 5 44Z', '#2699ca')
    + path('M7 17 30 5 53 17 30 29Z', '#afffff')
    + path('M7 18 30 30V54L7 43Z', '#57d7e3')
    + path('M30 30 53 18V43L30 54Z', '#276ebd')
    + path('M30 31 52 19V29L30 42Z', '#43b3ea')
    + line('M9 37 42 13M19 43 51 20', white, 4)
    + line('M9 18 30 30 50 19M30 31V52', '#124e89', 2)
    + line('M7 14 30 5 49 15M8 19V40', white, 2)),

  refit_actuator: part(1, 1,
    shell('M22 4H38L40 12 49 10 56 23 49 30 56 37 49 50 40 48 38 56H22L20 48 11 50 4 37 11 30 4 23 11 10 20 12Z', '#c67539')
    + path('M23 6H37L40 13 48 12 52 19 30 28 9 44 6 37 13 30 6 23 12 12 21 15Z', '#ffc074')
    + path('M14 12 20 14 13 18 9 24 6 23ZM25 6H36L34 10H25Z', '#ffefbe')
    + collar(30,30,18)
    + disk(30, 30, 12, light)
    + path('M41 24A13 13 0 0 1 19 36Z', steel)
    + path('M22 25 30 20 38 25V35L30 40 22 35Z', dark)),

  refit_weave: part(1, 1,
    group('rotate(10 30 30)',
      shell('M7 8H53V52H7Z', '#2a5358')
      + path('M11 10H19V50H11ZM26 10H34V50H26ZM41 10H49V50H41Z', '#58b394')
      + path('M9 11H51V19H9ZM9 26H51V34H9ZM9 41H51V49H9Z', '#d0eec1')
      + path('M11 9H19V22H11ZM41 9H49V22H41ZM26 24H34V37H26ZM11 39H19V51H11ZM41 39H49V51H41Z', '#58b394')
      + line('M13 11V18M43 11V18M28 26V33M13 41V48M43 41V48', '#94edc1', 3))),

  refit_core: part(1, 1,
    shell('M30 2 50 22V37L30 58 10 37V22Z', '#3058a6')
    + path('M30 5 47 23 30 29 12 23Z', cyan)
    + path('M30 29 47 23V36L30 55Z', '#198fbb')
    + path('M30 5 38 25 30 54 22 25Z', mint)
    + path('M30 6 30 36 22 25Z', white)
    + line('M6 31 16 41M54 31 44 41', amber, 6)
    + line('M7 30 17 40M46 40 54 30M14 23 29 6', edge, 2)
    + line('M12 35 24 29 47 24M36 29 47 34', '#1e629b', 2)),
};

const fallback = part(1, 1,
  shell('M5 16 16 5H44L55 16V44L44 55H16L5 44Z', dark)
  + line('M18 19H42M18 30H42M18 41H31', enamel, 5));

const pictures = {
  ...weapons, ...systems, ...support, ...attachments, ...materials,
  laser: weapons.beam, kinetic: weapons.cannon,
  repairkit: part(1, 1, shell('M5 15H19V7H41V15H55V52H5Z') + line('M30 24V43M20 33H40', mint, 8)),
};

export function equipmentArt(family, definition) {
  const name = Object.hasOwn(pictures, family) ? family : 'unknown';
  const drawing = name === 'beam' ? beams[definition?.rarity] ?? weapons.beam : pictures[name];
  const { cols, rows, body } = drawing || fallback;
  return `<svg class="module-art" data-equipment="${name}" data-cells="${definition?.shape?.length ?? cols * rows}" viewBox="0 0 ${60 * cols} ${60 * rows}" fill="none" color="${definition?.color || mint}" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${body}</svg>`;
}
