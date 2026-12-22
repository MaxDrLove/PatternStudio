import * as T from 'three';
import {ringRadii,sectionAt} from './mannequin.js';

const {clamp,lerp,smoothstep}=T.MathUtils;
const pi=Math.PI;
const vec=(x,y,z)=>new T.Vector3(x,y,z);

// Width at a particular height of the actual flat block, before allowances.
function span(source,y) {
  let left=Infinity,right=-Infinity;
  for(const {path} of source.edges)for(let i=1;i<path.length;i++) {
    const [u,v]=path[i-1],[x,h]=path[i];
    if(h===v||y<Math.min(h,v)-1e-6||y>Math.max(h,v)+1e-6)continue;
    const px=lerp(u,x,(y-v)/(h-v));
    left=Math.min(px,left);right=Math.max(px,right);
  }
  return right>left?[left,right]:[source.box.x,source.box.x+source.box.w];
}

function wrap(width,depth,angle,y,extra=0) {
  const [rx,rz]=ringRadii(width,depth);
  // First-order arc-length correction for an ellipse rather than a circle.
  angle-=(1-depth)/(2*(1+depth))*Math.sin(2*angle);
  return vec((rx+extra)*Math.sin(angle),y,(rz+extra)*Math.cos(angle));
}

function bodice(source,body,kind,x,y,extra=0) {
  const {shoulder,waist,m}=body;
  if(kind==='skirt'||kind==='gatheredskirt') {
    const w=span(source,y)[1];
    return wrap(4*w,body.depth,x/w*pi/2,waist-y,extra);
  }
  const [inner,tip]=source.edges[1].path;
  const [chest,depth]=source.edges[3].path[0];
  const swim=kind==='swimsuit';
  const top=shoulder+Math.max(34,tip[1]+13);
  const w=y<depth?chest:swim&&y>m.torso?Math.max(m.hip*.24,span(source,y)[1]):span(source,y)[1];
  const v=wrap(4*w,body.depth,x/w*pi/2,top-y,extra);
  // Bring the two shoulder edges together without closing the neckline or armhole.
  const waistLevel=Math.max(depth,m.back_length);
  if(y<waistLevel) {
    const line=lerp(inner[1],tip[1],clamp((x-inner[0])/(tip[0]-inner[0]),0,1));
    const bridge=1-smoothstep(y,depth*.2,depth);
    const fall=Math.max(0,y-line);
    const drop=source.edges[0].path[0][1];
    const along=fall+(1-clamp(x/inner[0],0,1)**2)*Math.max(0,body.rings.neck[2]+4-drop);
    const radius=Math.max(1,v.z),angle=Math.min(pi/2,along/radius);
    v.x=lerp(v.x,x,bridge);
    // Continue the shoulder arc into the hanging panel. Ending the correction
    // at the armhole would stretch a short strip of cloth across the chest.
    v.y+=(1-smoothstep(y,depth*.5,waistLevel))*
      (fall-radius*(1-Math.cos(angle))-Math.max(0,along-radius*pi/2));
    v.z=lerp(v.z,radius*Math.sin(angle),bridge);
  }
  if(swim) {
    const end=source.box.y+source.box.h,leg=source.edges[5].path[0][1];
    const t=smoothstep(y,leg,end);
    // Curve the bridge between the thighs, not through the thigh centers.
    v.x*=1-t;
    v.z*=clamp((end-y)/(end-leg),0,1);
    v.y-=t*Math.max(0,top-end-m.inseam+8);
  }
  return v;
}

function trousers(source,body,kind,leg,x,y) {
  const {waist,m}=body;
  const [top]=source.edges[1].path[0],fork=source.edges[2].path[0][1];
  const hip=source.piece.commands[2].p1[0],rise=m.outseam-m.inseam;
  const [left,right]=y<=0?[0,top]:span(source,y);
  const t=clamp((x-left)/(right-left),0,1);
  const w=lerp(top,hip,smoothstep(y,0,rise*.64));
  const v=wrap(4*w,body.depth,(1-t)*pi/2,waist-y);
  const center=Math.abs(leg.frame.elements[12]);
  if(kind==='underwear') {
    const angle=(right-x)/center;
    const inner=vec(center*(1-Math.cos(angle)),v.y,center*Math.sin(angle));
    return v.lerp(inner,smoothstep(y,rise*.36,fork));
  }
  const blend=smoothstep(y,fork*.58,fork);
  const half=wrap(2*(right-left),1.06,(.5-t)*pi,v.y);
  half.x=Math.max(0,half.x+center);
  const ankle=m.height*.054;
  if(half.y<ankle*2)half.y=ankle+half.y/2;
  return v.lerp(half,blend);
}

function sleeve(source,arm,front,x,y,extra=0) {
  const {box}=source,half=box.w/2;
  const cap=source.edges[0].path[0][1];
  const width=y<=cap?half:span(source,Math.min(y,box.h))[1];
  const angle=pi*x/width,r=width/pi+extra;
  const depth=front?.edges[3]?.path[0][1]??cap*1.6;
  const under=Math.max(0,depth-cap-r);
  const drop=under*(1-Math.cos(angle))*.5*(1-.82*smoothstep(y,cap,box.h));
  // Roll the sleeve over the cap in arm space. At 90 degrees its outside
  // already faces up; a fixed horizontal offset would fold it into the body.
  const rise=arm.frame.elements[0]*(1-smoothstep(y,0,cap));
  return vec(arm.side*r*Math.cos(angle)*(1-.75*rise),
    Math.min(12,r*.2)+arm.rows.at(-1)[0]*rise-y-drop,-r*Math.sin(angle)).applyMatrix4(arm.frame);
}

function headwear(panel,body,sources,x,y) {
  const {head}=body,{source,index}=panel;
  const crown=sources.get('crown'),n=crown.instances.length;
  const band=source.id==='band',fold=source.box.h/2;
  const height=band?crown.box.h:y;
  const radius=(head.rx+head.ry)/2;
  const angle=Math.min(pi/2,height/radius);
  const rim=head.center+Math.min(head.ry*.44,(sources.get('band')?.box.h??0)/2);
  const level=rim+radius*Math.cos(angle)+Math.max(0,crown.box.h-radius*pi/2)-Math.max(0,height-radius*pi/2);
  const [a,b]=span(source,y);
  const turn=band?x/source.box.w:(index+(x-a)/(b-a))/n;
  const circle=band?source.box.w:crown.box.w*n*Math.sin(angle);
  const drop=band?Math.min(y,2*fold-y):0;
  return wrap(circle,1.08,turn*pi*2,level-drop,band&&y>fold?4:0);
}

function hood(source,body,x,y) {
  const {head,shoulder}=body;
  const tip=source.edges[2].path[0][0],w=source.box.w;
  const up=smoothstep(-y,0,head.center-shoulder);
  const angle=pi*x/lerp(tip,w,up)*(1-up*.18);
  const v=wrap(lerp(tip*2,2*w/.82,up),1.1,angle,shoulder-y+(1-up)*(25+22*Math.cos(angle)));
  v.z*=-1;
  const top=source.edges[3].path;
  for(let i=1;i<top.length;i++) {
    const [a,b]=top[i-1],[c,d]=top[i];
    if(x<c||x>a||a===c)continue;
    const fromTop=y-lerp(d,b,(x-c)/(a-c));
    v.x*=Math.sqrt(clamp(fromTop/head.ry,0,1));break;
  }
  return v;
}

function scarf(panel,body,x,y) {
  const {box}=panel.source;
  const s=y-box.y-box.h/2,r=body.m.neck/(2*pi)+46,angle=Math.min(2.42,Math.abs(s)/r);
  const tail=Math.max(0,Math.abs(s)-2.42*r),across=x-box.x-box.w/2;
  const weight=smoothstep(tail,0,box.w);
  const ripple=7*Math.sin(across*2*pi/63)+panel.index*4;
  const radius=r+(1-weight)*(across*.27+ripple);
  return vec(Math.sign(s)*(radius*Math.sin(angle)+weight*(22+across*.87)),
    body.shoulder+24-across*.56*(1-weight)-tail,
    -radius*Math.cos(angle)+weight*(66+ripple));
}

// The native dress has two full overskirt panels and four lower quarters.
// Gather the excess flat width around the waist instead of using it as a diameter.
function gatheredSkirt({source,index},body,x,y) {
  const {box,edges,id}=source,outer=id==='overskirt';
  const drop=y-box.y,hem=edges[1].path.at(-1)[1]-box.y;
  const width=span(source,Math.min(y,box.y+hem))[1]-box.x;
  const u=(x-box.x)/width,parts=outer?2:4;
  const angle=outer?pi*(index+u-.5):(id==='skirt-back'?pi:0)+(index%2?-1:1)*u*pi/2;
  const hip=smoothstep(drop,0,body.waist-body.hip);
  const waist=lerp(body.m.waist,body.m.hip,hip)+40;
  const flare=clamp(drop/Math.max(1,hem),0,1);
  const circle=waist+Math.max(0,Math.min(width*parts,1.65*body.m.hip)-waist)*flare;
  const pleats=Math.max(1,Math.round(box.w/120));
  const excess=Math.sqrt(Math.max(0,width**2-(circle/parts)**2));
  const gather=excess/(4*pleats)*(.5-.5*Math.cos(2*pi*pleats*u));
  return wrap(circle,body.depth,angle,body.waist-drop,gather+(outer?23:2));
}

function generic(panel,body,x,y) {
  const {id,box,fold,edges}=panel.source;
  const skirt=id.includes('skirt'),hem=skirt?body.waist:body.shoulder;
  const {side,index}=panel;
  if(/^(sleeve|cuff)-(gauche|droite)$/.test(id)) {
    const arm=body.arms[id.endsWith('gauche')?1:0];
    const cuff=id.startsWith('cuff');
    const [a,b]=span(panel.source,y),r=(b-a)/(2*pi)+index*3;
    const angle=2*pi*((x-a)/(b-a)-.5);
    return vec(arm.side*r*Math.cos(angle),-(cuff?arm.length:0)-y,-r*Math.sin(angle)).applyMatrix4(arm.frame);
  }
  let u=x-box.x-box.w/2,h=y-box.y;
  if(fold>=0) {
    const [[a,b],[c,d]]=edges[fold].path,length=edges[fold].length;
    u=Math.abs((x-a)*(d-b)-(y-b)*(c-a))/length;
    h=((x-a)*(c-a)+(y-b)*(d-b))/length;
    if(d<b)h=length-h;
  }
  const back=id.includes('back')||id.startsWith('lace-tie');
  const tie=id.match(/^lace-tie-(\d+)$/);
  if(tie)h+=body.m.back_length*Number(tie[1])/7;
  const level=hem-h;
  const [rx,rz]=sectionAt(body.torso,level)??body.torso[1].slice(1);
  const r=Math.max(rx+10,box.w/(pi*(fold>=0?.5:1)));
  let angle=side*u/r;
  if(id.startsWith('bodice-')||id.startsWith('facing-')||id.startsWith('skirt-'))
    angle=(index%2?-1:1)*((x-box.x)/box.w+(id.endsWith('side')?1:0))*(skirt?pi/2:pi/4);
  return vec((r+index*3)*Math.sin(angle),level,(back?-1:1)*(r*rz/rx+index*3)*Math.cos(angle));
}

export function placePanel(panel,assembly,body,settings) {
  const {source,side}=panel,{id,box,edges}=source;
  const {sources,kind,lower}=assembly;
  const onePiece=['jumpsuit','romper'].includes(kind);
  const front=sources.get(onePiece?'upper-front':'front'),arm=body.arms[side===1?0:1];
  const shirt=sources.get(onePiece?'upper-sleeve-pair':'sleeve-pair');
  const offset=Object.hasOwn(settings.placement??{},id)?settings.placement[id]:[0,0,0];
  const move=vec(...offset);
  function position(x,y) {
    if(kind==='wrapskirt'&&['wrap-under','back','wrap-over','wrap-band'].includes(id)) {
      const back=sources.get('back'),band=sources.get('wrap-band');
      if(back&&band) {
        const [first,second,third,last]=band.edges.slice(0,4).map(edge=>edge.path.at(-1)[1]);
        const w=(third-second)/2,hip=back.edges[1].path.at(-1)[0]-w;
        const hipY=back.edges[1].path.at(-1)[1];
        const quarter=lerp(w,hip,smoothstep(y,0,hipY))+Math.max(0,y-hipY)*
          (back.edges[2].path.at(-1)[0]-w-hip)/(back.box.h-hipY);
        if(id==='wrap-band') {
          const u=clamp(y,first,last),angle=-pi/2-(u-second)/w*pi/2;
          const v=wrap(4*w,body.depth,angle,body.waist+Math.min(x,box.w-x),4);
          v.x+=y-u;return v;
        }
        const [left,right]=span(source,y);
        const angle=id==='back'?-pi/2-(x-left)/(right-left)*pi:
          id==='wrap-under'?-pi/2+(right-x)/quarter*pi/2:
          pi/2-(x-left)/quarter*pi/2;
        return wrap(4*quarter,body.depth,angle,body.waist-y,id==='wrap-over'?9:4);
      }
    }
    if(sources.has('bodice-front-center')&&['skirt-front','skirt-back','overskirt'].includes(id)&&edges.length===4)
      return gatheredSkirt(panel,body,x,y);
    if(kind==='beanie'&&sources.has('crown')&&['crown','band'].includes(id))return headwear(panel,body,sources,x,y);
    if(kind==='scarf'&&id==='scarf')return scarf(panel,body,x,y);
    if(kind==='hoodie'&&id==='hood'&&edges.length===5) {
      const v=hood(source,body,x,y);v.x*=side;return v;
    }
    if(onePiece&&source.instances.length===2&&edges.length===6) {
      if(id==='lower-front'||id==='lower-back') {
        const v=trousers(source,body,kind,body.legs[side===1?0:1],x,y);
        v.x*=side;if(id==='lower-back')v.z*=-1;
        return v;
      }
      if(id==='upper-front'||id==='upper-back') {
        const v=bodice(source,body,kind,x,y),waist=edges[4].path[0][1];
        const top=body.shoulder+Math.max(34,edges[1].path.at(-1)[1]+13);
        v.y+=(body.waist+waist-top)*smoothstep(y,edges[3].path[0][1],waist);
        v.x*=side;if(id==='upper-back')v.z*=-1;
        return v;
      }
    }
    const skirt=kind==='skirt'||kind==='gatheredskirt';
    if(['front','back'].includes(id)&&source.instances.length===2&&
       (lower?edges.length===6:skirt?edges.length===5:edges.length>=7)) {
      const v=lower?trousers(source,body,kind,body.legs[side===1?0:1],x,y):bodice(source,body,kind,x,y);
      v.x*=side;if(id==='back')v.z*=-1;
      return v;
    }
    if(source===shirt&&edges.length===5)return sleeve(source,arm,front,x,y);
    if((id==='cuff-band'||onePiece&&id==='upper-cuff-band')&&shirt)
      return sleeve(shirt,arm,front,x-box.w/2,shirt.box.h+Math.min(y,box.h-y),y>box.h/2?4:0);
    if(id==='waistband'&&(lower||kind==='gatheredskirt'))
      return wrap(2*box.w,body.depth,side*pi*x/box.w,body.waist+Math.min(y,box.h-y),y>box.h/2?4:0);
    if(id==='ankle-cuff'&&kind==='joggers'&&front) {
      const leg=body.legs[panel.index%2],hem=front.edges[3].path;
      const [a,b]=hem,center=leg.frame.elements[12];
      const top=trousers(front,body,kind,leg,(a[0]+b[0])/2,a[1]).y;
      const angle=x/box.w*2*pi,r=box.w/(2*pi)+(y>box.h/2?3:0);
      return vec(center+r*Math.sin(angle),top-Math.min(y,box.h-y),r*Math.cos(angle));
    }
    if(id==='collar') {
      const width=span(source,y)[1],angle=(1-x/width)*pi;
      return wrap(width*2,body.depth,side*angle,body.shoulder+30+y-10*Math.cos(angle),5);
    }
    if(front&&lower&&['pocket','fly'].includes(id)) {
      const level=body.waist-y-(id==='pocket'?body.m.outseam*.07:0);
      const [rx,rz]=sectionAt(body.torso,level)??body.torso[1].slice(1);
      const angle=id==='pocket'?side*(.32+x/rx):(x-box.w/2)/rx;
      return vec((rx+12)*Math.sin(angle),level,(id==='pocket'?-1:1)*(rz+12)*Math.cos(angle));
    }
    if(front?.edges.length>=7&&['pouch','pocket'].includes(id)) {
      const pouch=id==='pouch';
      const attach=settings.markings?.find(mark=>mark.piece==='front'&&mark.kind==='assembly');
      const v=bodice(front,body,kind,pouch?Math.abs(x-box.w/2):x+front.box.w*.1,
        y+(pouch?attach?.points[0][1]??front.box.h-box.h-30:front.box.h*.29),6);
      v.x*=pouch?Math.sign(x-box.w/2):side;return v;
    }
    return generic(panel,body,x,y);
  }
  return ([x,y])=>position(x,y).add(move);
}
