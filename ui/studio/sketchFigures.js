import {svgElement} from './exchange.js';

export const sketchAngles={front:'Front view',back:'Back view',left:'Left profile',right:'Right profile'};

// Half-widths (front/back) and depths from the plumb line (profiles), in sheet units (about 4.7 per cm).
// Optional: muscle scales limb mass; highHip sets the high-hip half-width (the "shelf" of a spoon shape).
export const figureGroups={reference:'Reference figures',somatotype:'Somatotypes',shape:'Body shapes'};
export const figures={
  woman:['Woman',{s:74,bust:64,waist:50,hip:80,female:true,
    depth:{chest:30,bust:52,waist:26,belly:30,seat:50,back:40}},'reference'],
  man:['Man',{s:92,bust:84,waist:66,hip:74,
    depth:{chest:42,bust:45,waist:32,belly:33,seat:41,back:46}},'reference'],
  child:['Child',{s:58,bust:54,waist:52,hip:56,stature:560,heads:5.8,
    depth:{chest:28,bust:30,waist:31,belly:34,seat:34,back:30}},'reference'],
  wide:['Full figure',{s:90,bust:88,waist:86,hip:106,female:true,
    depth:{chest:40,bust:64,waist:46,belly:56,seat:62,back:48}},'reference'],
  ectomorph:['Ectomorph (lean and long)',{s:80,bust:70,waist:56,hip:64,muscle:.82,
    depth:{chest:34,bust:36,waist:25,belly:25,seat:34,back:38}},'somatotype'],
  mesomorph:['Mesomorph (athletic)',{s:102,bust:94,waist:66,hip:74,muscle:1.22,
    depth:{chest:48,bust:55,waist:30,belly:30,seat:45,back:52}},'somatotype'],
  endomorph:['Endomorph (rounded)',{s:92,bust:92,waist:90,hip:94,muscle:1.06,
    depth:{chest:46,bust:54,waist:52,belly:62,seat:54,back:50}},'somatotype'],
  straight:['Rectangle (straight)',{s:74,bust:66,waist:60,hip:72,female:true,
    depth:{chest:30,bust:45,waist:30,belly:32,seat:44,back:40}},'shape'],
  pear:['Pear (triangle)',{s:68,bust:62,waist:50,hip:94,female:true,
    depth:{chest:29,bust:48,waist:26,belly:31,seat:58,back:38}},'shape'],
  invertedTriangle:['Inverted triangle',{s:90,bust:80,waist:56,hip:70,female:true,
    depth:{chest:35,bust:56,waist:28,belly:29,seat:43,back:43}},'shape'],
  apple:['Apple (round middle)',{s:80,bust:84,waist:82,hip:80,female:true,muscle:.92,
    depth:{chest:38,bust:62,waist:50,belly:56,seat:46,back:44}},'shape'],
  hourglass:['Hourglass',{s:78,bust:76,waist:50,hip:86,female:true,
    depth:{chest:32,bust:60,waist:26,belly:30,seat:57,back:41}},'shape'],
  spoon:['Spoon (hip shelf)',{s:70,bust:64,waist:48,hip:90,highHip:88,female:true,
    depth:{chest:30,bust:50,waist:26,belly:33,seat:58,back:39}},'shape']
};

// Landmarks in head heights from the crown.
const adult={neck:1.18,shoulder:1.5,armpit:1.92,bust:2.12,under:2.42,waist:3,highHip:3.42,hip:3.85,
  crotch:4.02,thigh:4.75,knee:5.75,calf:6.35,ankle:7.62,elbow:3.02,wrist:3.98,finger:4.78};
const young={neck:1.12,shoulder:1.33,armpit:1.62,bust:1.78,under:1.95,waist:2.35,highHip:2.6,hip:2.85,
  crotch:2.95,thigh:3.4,knee:4,calf:4.38,ankle:5.42,elbow:2.36,wrist:2.98,finger:3.5};
const ground=816;

const round=value=>Math.round(value*10)/10;
// Catmull-Rom spline; points flagged with a third truthy value stay sharp.
function smooth(points,closed=true) {
  const n=points.length,at=i=>points[closed?(i+n)%n:Math.max(0,Math.min(n-1,i))];
  let d=`M${round(points[0][0])} ${round(points[0][1])}`;
  for(let i=0;i<(closed?n:n-1);i++) {
    const p0=at(i-1),p1=at(i),p2=at(i+1),p3=at(i+2);
    const c1=p1[2]?p1:[p1[0]+(p2[0]-p0[0])/6,p1[1]+(p2[1]-p0[1])/6];
    const c2=p2[2]?p2:[p2[0]-(p3[0]-p1[0])/6,p2[1]-(p3[1]-p1[1])/6];
    d+=`C${round(c1[0])} ${round(c1[1])} ${round(c2[0])} ${round(c2[1])} ${round(p2[0])} ${round(p2[1])}`;
  }
  return closed?d+'Z':d;
}
const mirror=points=>points.map(([x,y,c])=>[-x,y,c]);
const symmetric=half=>smooth([...half,...mirror(half).reverse()]);

// Offset a limb centre line [x,y,halfWidth] into its two contours.
function limb(centers) {
  const left=[],right=[];
  centers.forEach(([x,y,r],i)=>{
    const [ax,ay]=centers[Math.max(0,i-1)],[bx,by]=centers[Math.min(centers.length-1,i+1)];
    const length=Math.hypot(bx-ax,by-ay)||1,nx=-(by-ay)/length,ny=(bx-ax)/length;
    left.push([x+nx*r,y+ny*r]);right.push([x-nx*r,y-ny*r]);
  });
  const [x,y,r]=centers.at(-1),[px,py]=centers.at(-2),length=Math.hypot(x-px,y-py)||1;
  return {left,right,tip:[x+(x-px)/length*r*1.4,y+(y-py)/length*r*1.4]};
}

function body(key) {
  const [,f]=figures[key];
  const stature=f.stature??800,hd=stature/(f.heads??8),L=f.heads?young:adult,k=hd/100;
  const y=Object.fromEntries(Object.entries(L).map(([name,value])=>[name,value*hd]));
  const muscle=f.muscle??1,leg=(f.hip+.85*f.s)/2*(1+(muscle-1)*.6);
  return {f,hd,y,k,leg,sole:stature,depth:f.depth,
    neck:hd*(f.female?.2:f.heads?.22:.25)*Math.sqrt(muscle),head:hd*(f.female?.34:f.heads?.4:.37),
    upperArm:hd*(f.female?.16:.19)*(1+Math.max(0,f.waist-60)/100)*muscle};
}

function legs({y,hd,leg,f},back) {
  const L=v=>v*leg,shin=y.ankle-y.knee;
  const foot=back?
    [[L(.6),y.ankle+.14*hd],[L(.52),y.ankle+.3*hd],[L(.42),y.ankle+.38*hd],[L(.22),y.ankle+.38*hd],
      [L(.14),y.ankle+.3*hd],[L(.16),y.ankle+.14*hd]]:
    [[L(.63),y.ankle+.2*hd],[L(.62),y.ankle+.33*hd],[L(.52),y.ankle+.38*hd],[L(.18),y.ankle+.38*hd],
      [L(.1),y.ankle+.32*hd],[L(.14),y.ankle+.18*hd]];
  return [[f.hip*.98,y.crotch+.12*hd],[Math.min(L(.95),f.hip*.98),y.thigh],[L(.76),y.knee-.4*hd],[L(.74),y.knee],
    [L(.76),y.knee+.25*shin],[L(.6),y.ankle-.27*shin],[L(.58),y.ankle],...foot,
    [L(.17),y.ankle],[L(.15),y.ankle-.27*shin],[L(.04),y.knee+.22*shin],[L(.1),y.knee],[L(.08),y.knee-.4*hd],
    [L(.06),y.thigh],[0,y.crotch,1]];
}

function frontBack(g,b,back) {
  const {f,hd,y,neck,head,leg,upperArm}=b;
  const torso=[[neck,.78*hd],[neck*1.06,y.neck-.05*hd],[neck+(f.s*.85-neck)*.5,y.neck+.1*hd],
    [f.s*.85,y.shoulder-.03*hd],[f.bust,y.armpit],[f.bust,y.bust],[f.bust*(f.female?.92:.94),y.under],
    [f.waist,y.waist],[f.highHip??f.waist+(f.hip-f.waist)*.62,y.highHip],[f.hip,y.hip],...legs(b,back)];
  g.append(svgElement('path',{d:symmetric(torso)}));

  const elbow=Math.max(f.s*.98,f.waist+.2*hd),wrist=Math.max(f.hip+.14*hd,elbow+.06*hd);
  const centers=[[f.s-.04*hd,y.shoulder+.2*hd,upperArm],[(f.s+elbow)/2-.02*hd,(y.shoulder+y.elbow)/2+.1*hd,upperArm*.82],
    [elbow,y.elbow,.095*hd],[(elbow+wrist)/2+.01*hd,(y.elbow+y.wrist)/2,.115*hd],[wrist,y.wrist,.07*hd],
    [wrist+.01*hd,y.wrist+.35*(y.finger-y.wrist),.085*hd],[wrist+.02*hd,y.finger,.045*hd]];
  const {left,right,tip}=limb(centers);
  const outline=[[f.s*.85,y.shoulder-.03*hd],[f.s+.08*hd,y.shoulder+.06*hd],...right.slice(1),tip,
    ...left.slice(1).reverse()];
  for(const sign of [-1,1]) {
    const arm=svgElement('g',{transform:`scale(${sign} 1)`});
    arm.append(svgElement('path',{d:smooth(outline,false)+'Z',stroke:'none'}));
    arm.append(svgElement('path',{d:smooth(outline,false),fill:'none'}));
    g.append(arm);
  }

  const skull=[[0,0],[head*.62,.06*hd],[head,.38*hd],[head*.94,.64*hd],[head*.62,.9*hd],[head*.22,hd],
    [-head*.22,hd],[-head*.62,.9*hd],[-head*.94,.64*hd],[-head,.38*hd],[-head*.62,.06*hd]];
  g.append(svgElement('path',{d:smooth(skull)}));
  const ear=[[head*.97,.4*hd],[head+.07*hd,.42*hd],[head+.06*hd,.6*hd],[head*.94,.64*hd]];
  for(const side of [ear,mirror(ear)])g.append(svgElement('path',{d:smooth(side,false)}));

  const details=[];
  const pair=points=>details.push(smooth(points,false),smooth(mirror(points),false));
  if(back) {
    pair([[f.bust*.18,y.shoulder+.28*hd],[f.bust*.22,y.bust],[f.bust*.42,y.under+.05*hd],[f.bust*.7,y.bust-.06*hd]]);
    pair([[leg*.06,y.crotch+.14*hd],[f.hip*.42,y.crotch+.22*hd],[f.hip*.82,y.crotch+.08*hd]]);
    pair([[leg*.24,y.knee+.06*hd],[leg*.42,y.knee+.1*hd],[leg*.6,y.knee+.05*hd]]);
    details.push(smooth([[0,y.neck+.12*hd],[0,y.waist]],false),smooth([[0,y.hip-.3*hd],[0,y.crotch+.1*hd]],false));
    details.push(smooth([[-head*.5,.92*hd],[0,.96*hd],[head*.5,.92*hd]],false));
  } else {
    pair([[neck*1.15,y.neck+.17*hd],[(neck+f.s)/2,y.neck+.2*hd],[f.s*.78,y.shoulder+.02*hd]]);
    if(f.female)pair([[f.bust*.12,y.under-.08*hd],[f.bust*.32,y.under+.02*hd],[f.bust*.64,y.under],[f.bust*.9,y.bust-.05*hd]]);
    else pair([[f.bust*.08,y.under-.08*hd],[f.bust*.5,y.under-.02*hd],[f.bust*.86,y.armpit+.12*hd]]);
    pair([[f.hip*.7,y.highHip+.12*hd],[f.hip*.36,y.hip],[leg*.06,y.crotch-.02*hd]]);
    pair([[leg*.27,y.knee+.02*hd],[leg*.42,y.knee+.12*hd],[leg*.57,y.knee+.02*hd]]);
    if((f.muscle??1)>1.1) {
      details.push(smooth([[0,y.under],[0,y.waist+.3*hd]],false));
      for(const at of [y.under+.2*hd,y.under+.48*hd,y.waist-.1*hd])
        pair([[f.waist*.08,at],[f.waist*.3,at+.03*hd],[f.waist*.42,at-.02*hd]]);
      pair([[f.s*.95,y.shoulder+.3*hd],[f.s*.9,y.armpit+.05*hd]]);
    }
    const navel=y.waist+.14*hd,r=.025*hd;
    details.push(`M${round(-r)} ${round(navel)}a${round(r)} ${round(r)} 0 1 0 ${round(2*r)} 0a${round(r)} ${round(r)} 0 1 0 ${round(-2*r)} 0`);
  }
  g.append(svgElement('path',{d:details.join(' '),fill:'none','stroke-width':1.3}));
  return `M0 ${round(.05*hd)}V${round(y.crotch)}M${-f.s} ${round(y.shoulder)}H${f.s}`+
    `M${-f.waist} ${round(y.waist)}H${f.waist}M${-f.hip} ${round(y.hip)}H${f.hip}`;
}

function profile(g,b) {
  const {f,hd,y,k,leg,depth:d,sole,upperArm}=b,m=leg/71.5,shin=y.ankle-y.knee;
  const bust=f.female?[[d.chest,y.armpit-.08*hd],[(d.chest+d.bust)/2+2,(y.armpit+y.bust)/2],
    [d.bust,y.bust+.08*hd],[d.bust*.95,y.bust+.2*hd],[d.bust*.74,y.under+.02*hd]]:
    [[d.chest,y.armpit],[d.bust,y.bust],[d.chest*.95,y.under]];
  const outline=[[12*k,.8*hd],[19*k,y.neck],[d.chest*.66,y.neck+.18*hd],...bust,
    [d.waist,y.waist],[d.belly,y.highHip+.12*hd],[d.belly*.85,y.crotch-.05*hd],
    [Math.max(28*m,d.belly*.8),y.thigh-.2*hd],[24*m,y.knee-.45*hd],[22*m,y.knee],[17*m,y.knee+.18*shin],
    [16*m,y.knee+.32*shin],[11*m,y.ankle-.16*shin],[12*m,y.ankle],
    [26*m,y.ankle+.2*hd],[46*m,sole-.12*hd],[62*m,sole-.05*hd],[66*m,sole-.01*hd,1],[20*m,sole],
    [-14*m,sole-.02*hd],[-19*m,sole-.12*hd],[-14*m,y.ankle+.12*hd],
    [-11*m,y.ankle-.1*shin],[-20*m,y.knee+.6*shin],[-29*m,y.knee+.3*shin],[-23*m,y.knee+.12*shin],[-21*m,y.knee],
    [-30*m,y.thigh],[-d.seat*.82,y.crotch+.12*hd],[-d.seat,y.hip-.05*hd],[-d.seat*.7,y.highHip-.1*hd],
    [-d.back*.6,y.waist],[-d.back,y.under],[-d.back*.95,y.armpit],[-d.back*.78,y.shoulder],
    [-28*k,y.neck],[-20*k,.74*hd]];
  g.append(svgElement('path',{d:smooth(outline)}));

  const face=[[-4,0],[28,.08],[40,.28],[43,.42,1],[40,.5],[52,.64,1],[43,.7,1],[45,.77],[41,.81,1],[44,.85],
    [37,.92,1],[39,.98],[30,1.02],[8,.97],[-12,.82,1],[-24,.86],[-42,.68],[-46,.42],[-36,.14]]
    .map(([x,v,c])=>[x*k,v*hd,c]);
  const centers=[[-4*k,y.shoulder+.2*hd,upperArm*.95],[-9*k,(y.shoulder+y.elbow)/2+.1*hd,upperArm*.8],
    [-12*k,y.elbow,.1*hd],[-6*k,(y.elbow+y.wrist)/2,.13*hd],[0,y.wrist,.075*hd],
    [3*k,y.wrist+.4*(y.finger-y.wrist),.16*hd],[6*k,y.finger,.06*hd]];
  const {left,right,tip}=limb(centers);
  const arm=[[-4*k,y.shoulder-.02*hd],...right,tip,...left.reverse()];
  g.append(svgElement('path',{d:smooth(arm)}));
  g.append(svgElement('path',{d:smooth(face)}));
  g.append(svgElement('path',{fill:'none','stroke-width':1.3,d:[
    smooth([[-8*k,.42*hd],[-18*k,.44*hd],[-19*k,.58*hd],[-9*k,.66*hd]],false),
    smooth([[30*k,.47*hd],[36*k,.46*hd]],false),
    smooth([[-d.seat*.86,y.crotch+.12*hd],[-d.seat*.5,y.crotch+.16*hd],[-d.seat*.25,y.crotch+.12*hd]],false),
    smooth([[-7*m,y.ankle+.02*hd],[-2*m,y.ankle+.06*hd],[-6*m,y.ankle+.1*hd]],false),
    ...(f.female?[smooth([[d.bust*.74,y.under+.02*hd],[d.bust*.5,y.under+.03*hd]],false)]:[])
  ].join(' ')}));
  const level=(at,front,back)=>`M${round(-back)} ${round(at)}H${round(front)}`;
  return `M${round(-4*k)} ${round(.05*hd)}V${round(y.crotch)}`+level(y.bust,d.bust,d.back)+
    level(y.waist,d.waist,d.back*.6)+level(y.hip,d.belly*.9,d.seat);
}

export function sketchFigure(key,angle) {
  const b=body(key);
  const group=svgElement('g',{transform:`translate(300 ${ground-b.sole})`,stroke:'#8797aa','data-figure':key,
    'stroke-width':2,fill:'#f1f5f9','stroke-linejoin':'round','stroke-linecap':'round'});
  const figure=svgElement('g',angle==='left'?{transform:'scale(-1 1)'}:{});
  group.append(figure);
  const guides=angle==='front'||angle==='back'?frontBack(figure,b,angle==='back'):profile(figure,b);
  figure.append(svgElement('path',{d:guides,fill:'none',stroke:'#9baabc','stroke-width':1.4,'stroke-dasharray':'7 6'}));
  return group;
}
