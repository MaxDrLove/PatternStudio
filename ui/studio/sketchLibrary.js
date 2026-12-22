const teeOutline='L79 -91L132 -34L93 4L73 -17V96Q0 104 -73 96V-17L-93 4L-132 -34L-79 -91Z';
const teeFinish='M-121 -43L-85 -5M121 -43L85 -5M-73 87Q0 95 73 87';
const shirtOutline='M-29 -115L-73 -99L-113 -18L-134 103L-100 112L-69 15L-73 121Q0 144 73 121L69 15L100 112L134 103L113 -18L73 -99L29 -115Z';
const dressOutline='L54 -152L59 -119Q55 -79 75 -58L51 -6Q46 27 70 67L126 165Q0 190 -126 165L-70 67Q-46 27 -51 -6L-75 -58Q-55 -79 -59 -119L-54 -152Z';
const dressFinish='M-49 14Q0 20 49 14M-118 151Q0 174 118 151';
const skirtOutline='M-56 -90Q0 -82 56 -90L63 -62L110 103Q0 121 -110 103L-63 -62Z';
const skirtFinish='M-63 -62Q0 -52 63 -62M-106 90Q0 108 106 90';
const trousersOutline='M-61 -147Q0 -138 61 -147L74 -81L62 157H17L0 4L-17 157H-62L-74 -81Z';
const trousersFinish='M-62 145H-18M62 145H18';

export const sketchGroups={
  garments:{label:'Garment outlines',items:{
    tee:['T-shirt',`M-33 -104Q0 -62 33 -104${teeOutline} ${teeFinish}`,284,228,274],
    shirt:['Shirt',`${shirtOutline} M-29 -115L0 -82L29 -115L35 -79L13 -59L0 -82L-13 -59L-35 -79Z M0 -82V133M-132 93L-98 103M132 93L98 103`,288,292,300],
    dress:['Dress',`M-25 -160Q0 -113 25 -160${dressOutline} ${dressFinish}`,272,380,338],
    skirt:['Skirt',`${skirtOutline} ${skirtFinish}`,240,250,450],
    trousers:['Pants',`${trousersOutline} M-66 -124Q0 -113 66 -124M0 -117V-58Q19 -63 19 -112M-66 -112Q-43 -105 -34 -80M66 -112Q43 -105 34 -80${trousersFinish}`,170,340,492],
    jacket:['Jacket','M-24 -113L-76 -97L-113 -14L-131 111L-94 121L-67 22L-73 105L-26 116L0 86L26 116L73 105L67 22L94 121L131 111L113 -14L76 -97L24 -113Z M-24 -113L0 -15L24 -113M-42 -107L-55 -63L-35 -57L-42 -40L0 -15L42 -40L35 -57L55 -63L42 -107M0 -15V86M-56 49L-28 46M56 49L28 46',282,264,291]
  }},
  details:{label:'Garment details',items:{
    collar:['Collar','M-52 -20L-17 -32L0 -2L17 -32L52 -20L31 25L0 0L-31 25Z',122,80],
    sleeve:['Sleeve','M-31 -15Q0 -66 31 -15L24 40H-24Z M-24 30H24',84,102],
    pocket:['Pocket','M-28 -32H28V20L0 35L-28 20Z M-28 -22H28',76,88],
    zip:['Closure','M-5 -45V45M5 -45V45M-5 -32H5M-5 -18H5M-5 -4H5M-5 10H5M-5 24H5M-5 38H5',52,110],
    seam:['Seam','M-65 0H65M-65 6h12m8 0h12m8 0h12m8 0h12m8 0h12m8 0h12m8 0h10',148,54],
    vNeck:['V neckline','M-42 -24Q-24 -19 0 34Q24 -19 42 -24',104,88],
    roundNeck:['Round neckline','M-44 -28Q-35 33 0 33Q35 33 44 -28M-34 -27Q-25 23 0 23Q25 23 34 -27',108,88],
    hood:['Hood','M-48 38Q-44 -33 -14 -49Q21 -59 47 -15L50 37Q0 53 -48 38Z M-40 24Q7 -31 36 -10L40 34',120,124],
    cuff:['Cuff','M-37 -18H37L32 19H-32Z M-32 10H32 M17 -3h6',94,57],
    welt:['Welt pocket','M-43 -10H43V10H-43Z M-37 0H37',106,45],
    flap:['Flap pocket','M-33 -24H33V28L0 40L-33 28Z M-36 -30H36V-10L0 0L-36 -10Z M0 -16a3 3 0 1 0 .01 0Z',92,100],
    button:['Button','M0 -14a14 14 0 1 0 .01 0Z M-4 -4h1m6 0h1m-8 8h1m6 0h1',46,46],
    buttonhole:['Buttonhole','M-22 0a6 6 0 0 1 6 -6h32a6 6 0 0 1 0 12h-32a6 6 0 0 1 -6 -6Z M-13 0h26',64,36],
    belt:['Belt buckle','M-54 -11H-17M17 -11H54V11H17M-17 11H-54V-11 M-17 -17H17V17H-17Z M-11 0H8M29 0h1m8 0h1m8 0h1',128,54],
    bow:['Bow','M-7 -7Q-44 -35 -42 -10L-40 13Q-32 23 -7 7M7 -7Q44 -35 42 -10L40 13Q32 23 7 7M-7 -8H7V8H-7Z M-4 8L-26 40L-7 32L-2 42L4 9L25 40L27 27L40 28L7 5',106,100],
    dart:['Dart','M-26 32L0 -34L26 32Z M0 -23V31',74,88],
    pleat:['Pleat','M-36 35L-20 -35L-8 35M-9 35L7 -35L19 35M18 35L34 -35L46 35',112,90]
  }},
  shapes:{label:'Basic shapes',items:{
    rectangle:['Rectangle','M-52 -36H52V36H-52Z',124,92],
    ellipse:['Ellipse','M-52 0a52 34 0 1 0 104 0a52 34 0 1 0 -104 0Z',124,88],
    triangle:['Triangle','M0 -48L50 38H-50Z',120,116],
    diamond:['Diamond','M0 -51L45 0L0 51L-45 0Z',110,122],
    straightLine:['Straight line','M-55 0H55',130,48],
    curvedLine:['Curved line','M-55 20Q0 -46 55 20',130,72]
  }}
};

export const sketchStamps=Object.assign({},...Object.values(sketchGroups).map(group=>group.items));

const backs={
  tee:`M-33 -104Q0 -87 33 -104${teeOutline} M-30 -98Q0 -82 30 -98${teeFinish}`,
  shirt:`${shirtOutline} M-29 -115Q0 -104 29 -115L32 -94Q0 -81 -32 -94Z M-81 -82Q0 -47 81 -82M-9 -66L-7 -26M9 -66L7 -26M-132 93L-98 103M132 93L98 103`,
  dress:`M-25 -160Q0 -136 25 -160${dressOutline} M0 -148V62M-37 -45L-26 13M37 -45L26 13${dressFinish}`,
  skirt:`${skirtOutline} ${skirtFinish} M0 -86V58L-12 104M0 58V112`,
  trousers:`${trousersOutline} M-66 -124Q0 -113 66 -124M-68 -113L0 -97L68 -113M0 -120V4
    M-57 -92L-15 -85L-19 -52L-36 -43L-55 -55Z M57 -92L15 -85L19 -52L36 -43L55 -55Z${trousersFinish}`,
  jacket:'M-24 -113L-76 -97L-113 -14L-131 111L-94 121L-67 22L-73 105Q0 130 73 105L67 22L94 121L131 111L113 -14L76 -97L24 -113Z M-24 -113Q0 -105 24 -113L29 -91Q0 -80 -29 -91Z M0 -85V68L-14 113M0 68V117M-67 22Q-69 -20 -84 -62M67 22Q69 -20 84 -62M-129 100L-91 110M129 100L91 110',
  collar:'M-52 -20Q0 -9 52 -20L39 19Q0 34 -39 19Z M-49 -11Q0 1 49 -11',
  pocket:'M-28 -29H28L24 25L0 35L-24 25Z M-26 -21H26M-20 1Q0 19 20 1',
  vNeck:'M-42 -24Q-24 -21 0 7Q24 -21 42 -24',
  roundNeck:'M-44 -28Q-33 10 0 10Q33 10 44 -28M-34 -27Q-22 2 0 2Q22 2 34 -27',
  hood:'M-50 37Q-50 10 -38 -24Q-25 -53 0 -52Q25 -53 38 -24Q50 10 50 37Q0 59 -50 37Z M0 -52Q-8 -8 0 48M-49 29Q0 49 49 29'
};

// Draw profiles facing right like the figure; the opposite profile mirrors the same paths.
const profiles={
  tee:['M-18 -120Q-2 -107 15 -119Q28 -111 30 -92Q29 -68 43 -49Q49 -38 38 -21Q28 21 29 91Q-7 102 -42 89Q-33 42 -37 2L-46 -59Q-47 -96 -30 -112Z M-25 -108Q-4 -113 10 -97Q18 -76 16 -45L-30 -41Q-40 -78 -25 -108Z M-32 -50Q-7 -54 16 -54M-41 80Q-7 91 29 82',110,260],
  shirt:['M-18 -139Q0 -148 17 -135L21 -125Q36 -103 39 -80L45 -58Q43 -43 34 -35Q24 3 26 33L38 116Q8 143 -42 121L-56 95Q-32 19 -38 -24Q-43 -72 -41 -98Q-34 -126 -18 -139Z M-18 -139Q1 -128 17 -135L26 -110L13 -109L-17 -126Z M-24 -120Q-3 -124 10 -103Q18 -75 16 -41L19 104L-10 110L-28 25Q-38 -45 -36 -85Q-35 -110 -24 -120Z M-13 95L18 89M-44 113Q3 132 36 109',132,304],
  dress:['M-18 -180Q-6 -162 14 -176L25 -165Q25 -139 34 -126Q47 -112 40 -90Q28 -58 27 -21Q35 36 58 79L79 161Q24 182 -79 161Q-60 105 -50 62Q-41 13 -34 -19Q-44 -52 -51 -103Q-44 -128 -36 -150L-30 -170Z M-25 -164Q-3 -178 11 -153Q21 -127 9 -107Q-5 -94 -21 -112Q-41 -137 -25 -164Z M-35 -19Q-4 -10 27 -21M-74 148Q4 168 73 149',178,384],
  skirt:['M-31 -86Q-4 -78 32 -88Q32 -65 41 -38Q49 22 65 96Q13 117 -71 103Q-53 40 -53 -13Q-52 -48 -31 -86Z M-42 -63Q-8 -54 34 -65M-26 -59Q-36 -27 -36 38L-39 108M-66 89Q8 104 62 84',162,250],
  trousers:['M-36 -144Q0 -133 37 -146L42 -116Q49 -94 43 -61L35 12Q35 68 24 155H-23Q-32 108 -26 55L-26 -1Q-47 -58 -50 -96Q-50 -120 -36 -144Z M-44 -123Q-4 -111 42 -125M-16 -116Q-30 -76 -11 -34L2 16L-2 154M29 -115Q14 -103 12 -79M-25 143H26',120,336],
  jacket:['M-18 -132Q1 -141 18 -130L24 -117Q37 -102 41 -74Q47 -55 44 -40Q27 -4 30 32L42 106Q9 127 -44 112L-42 71Q-45 26 -49 -18Q-51 -63 -42 -100Q-36 -120 -18 -132Z M-18 -132L-21 -114L10 -101L24 -117L38 -92L26 -61L18 -64L20 -46L35 -44 M-27 -110Q-6 -124 9 -97Q18 -70 15 -36L18 105L-11 110L-22 45Q-37 -23 -40 -65Q-41 -94 -27 -110Z M-14 96L18 91M-43 92L-34 91M28 34L34 33',122,294],
  collar:['M-39 -19Q-7 -5 33 -22L45 -9L32 20Q2 12 -39 -1Z M-33 -14Q1 2 40 -15',108,62],
  sleeve:['M-36 37Q-38 9 -29 -15Q-22 -41 -9 -43Q17 -53 29 -19Q33 3 21 37Z M-36 28Q-10 33 23 28',86,114],
  pocket:['M-21 -39Q-2 -29 18 -36Q7 -16 -12 23L-26 15Z M-13 -29Q-9 -8 -19 13',66,96],
  vNeck:['M-35 -22Q-5 -8 20 34L35 20',92,88],
  roundNeck:['M-39 -26Q-1 -33 17 10Q24 30 39 29M-29 -22Q-1 -24 12 13Q21 39 38 36',98,92],
  hood:['M-42 38Q-48 18 -42 -11Q-36 -52 -5 -52Q14 -51 38 -22L26 1Q20 21 39 35Q0 55 -42 38Z M-5 -52Q1 -30 28 -18M-42 30Q-3 44 31 30',106,124],
  cuff:['M-35 -15Q-5 -26 33 -15L28 17Q-1 25 -32 18Z M-8 -12L-7 21M-32 10Q-2 17 29 9',90,62],
  welt:['M-35 3L30 -17L33 -3L-32 17Z M-28 9L25 -8',90,54],
  flap:['M-27 -19L22 -29L26 23L6 36L-22 29Z M-32 -26L25 -36L27 -17L4 -4L-30 -9Z M1 -18a3 3 0 1 0 .01 0Z',80,94],
  belt:['M-44 -11Q-18 -9 12 -13M22 -13L43 -17L44 5L22 9M-44 -11V11Q-15 13 13 8 M12 -17L22 -18L23 14L13 16Z',106,58]
};

export function sketchStamp(tool,angle) {
  const [,front,w,h]=sketchStamps[tool];
  if(angle==='back'&&Object.hasOwn(backs,tool))return {path:backs[tool],w,h,angle};
  if((angle==='left'||angle==='right')&&Object.hasOwn(profiles,tool)) {
    const [path,w,h]=profiles[tool];
    return {path,w,h,angle,mirror:angle==='left'};
  }
  return {path:front,w,h};
}
