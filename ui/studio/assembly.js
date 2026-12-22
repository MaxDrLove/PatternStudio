import * as T from 'three';
import {tr} from './i18n.js';
import {check} from './library.js';
import {edges,edgeLength,atLength,bounds} from './geometry.js';
import {cutSpec} from './cutting.js';

const limit=40000;
const capacity=()=>tr('Too many vertices for this preview');
const turn=([x,y],[a,b],[c,d])=>(a-x)*(d-y)-(b-y)*(c-x);

// Improve the interior diagonals without ever flipping an authored boundary.
function relaxTriangles(pts,tris) {
  const cot=(a,b,c)=>((a[0]-c[0])*(b[0]-c[0])+(a[1]-c[1])*(b[1]-c[1]))/turn(a,b,c);
  const faces=new Map(),pending=[];
  function register(tri,i) {
    tris[i]=tri;
    for(let j=0;j<3;j++) {
      const a=tri[j],b=tri[(j+1)%3];
      faces.set(a*limit+b,{i,c:tri[(j+2)%3]});
      if(faces.has(b*limit+a))pending.push(a*limit+b);
    }
  }
  tris.forEach(register);
  while(pending.length) {
    const key=pending.pop(),a=Math.floor(key/limit),b=key%limit,other=b*limit+a;
    const left=faces.get(key),right=faces.get(other);
    if(!left||!right)continue;
    const c=left.c,d=right.c;
    if(turn(pts[c],pts[d],pts[b])<=1e-7||turn(pts[d],pts[c],pts[a])<=1e-7)continue;
    if(cot(pts[a],pts[b],pts[c])+cot(pts[b],pts[a],pts[d])>=-1e-7)continue;
    faces.delete(key);faces.delete(other);
    register([c,d,b],left.i);register([d,c,a],right.i);
  }
}

// Fill the flat pattern, not its bounding box. Interior samples prevent long
// triangles from cutting straight through a curved sleeve, leg or body.
function tessellate(source,pitch,budget) {
  const pts=[];
  for(const edge of source.edges) {
    edge.start=pts.length;
    const n=edge.count;
    check(pts.length+n<=budget,capacity());
    for(let i=0;i<n;i++)pts.push(atLength(edge.path,edge.length*i/n)[0]);
  }
  const perimeter=pts.length,boundary=pts.slice();
  const tris=T.ShapeUtils.triangulateShape(pts.map(([x,y])=>new T.Vector2(x,y)),[]);
  check(tris.length>0,tr('Triangulation failed'));
  const box=source.box;
  for(let row=1;row*pitch*.866<box.h;row++) {
    const y=box.y+row*pitch*.866;
    for(let x=box.x+pitch*(row%2?.5:1);x<box.x+box.w;x+=pitch) {
      const q=[x,y];
      if(boundary.some(([u,v])=>(x-u)**2+(y-v)**2<.5*pitch**2))continue;
      const index=tris.findIndex(([a,b,c])=>turn(pts[a],pts[b],q)>1e-7&&
        turn(pts[b],pts[c],q)>1e-7&&turn(pts[c],pts[a],q)>1e-7);
      if(index<0)continue;
      check(pts.length<budget,capacity());
      const [a,b,c]=tris[index],i=pts.push(q)-1;
      tris[index]=[a,b,i];tris.push([b,c,i],[c,a,i]);
    }
  }
  relaxTriangles(pts,tris);
  return {pts,perimeter,tris};
}

// Each physical half keeps its source coordinates. Only the 3D positions are
// joined, so a pick on either side maps back to the same editable flat piece.
export function assemble(pieces,seams,{kind,markings=[],meshDetail='standard'}) {
  check(pieces.length,tr('Import or draw a piece in the native editor first'));
  check(meshDetail==='standard'||meshDetail==='detailed',tr('Invalid mesh detail'));
  const detailed=meshDetail==='detailed';
  const sources=new Map(),panels=[],joins=[];
  let area=0;
  for(const piece of pieces) {
    const spec=cutSpec(piece,markings);
    const paths=edges(piece,detailed?.01:.05).map(path=>({path,length:edgeLength(path),neighbors:[]}));
    const box=bounds(paths.flatMap(e=>e.path));
    const fold=spec.foldEdge;
    check(!spec.fold||fold>=0,tr('{0}: the cutting fold must match a straight edge.',piece.name));
    const source={id:piece.id,piece,edges:paths,box,fold,instances:[]};
    sources.set(piece.id,source);
    const count=spec.copies*(spec.fold?2:1);
    check(panels.length+count<=500,tr('Batch limit: 500 pieces'));
    area+=box.w*box.h*count;
    for(let index=0;index<count;index++) {
      const mirrored=(spec.fold||spec.mirrored)&&index%2===1;
      const panel={source,index,mirrored,side:mirrored?-1:1};
      panels.push(panel);source.instances.push(panel);
    }
  }
  const front=sources.get('front');
  if(!kind||kind==='custom') {
    if(sources.has('crown')&&sources.has('band'))kind='beanie';
    else if(sources.has('hood'))kind='hoodie';
    else if(sources.has('scarf'))kind='scarf';
    else if(front?.instances.length===2&&sources.has('back'))
      kind=({5:'skirt',6:'pants',7:'tshirt',8:'swimsuit'})[front.edges.length];
  }
  const lower=['pants','jeans','leggings','shorts','underwear','joggers','sleepshorts'].includes(kind);
  function join(left,i,right,j,reverse=false,fold=false) {
    const a=left?.source.edges[i],b=right?.source.edges[j];
    check(a?.length>1e-7&&b?.length>1e-7,tr('Missing 3D seam'));
    check(typeof reverse==='boolean',tr('Invalid seam orientation'));
    a.neighbors.push(b);b.neighbors.push(a);
    joins.push({left,a,right,b,reverse,fold});
  }
  for(const {instances,fold,id,edges} of sources.values()) {
    if(fold>=0)for(let i=0;i<instances.length;i+=2)join(instances[i],fold,instances[i+1],fold,false,true);
    if(instances.length!==2||!instances[1].mirrored)continue;
    // Center seams implicit in the mirrored blocks, not a stitch across one copy.
    const onePiece=['jumpsuit','romper'].includes(kind);
    const trouserCenter=(lower&&['front','back'].includes(id)||
      onePiece&&['lower-front','lower-back'].includes(id))&&edges.length===6;
    const center=trouserCenter?[1]:onePiece&&id==='upper-back'&&fold<0&&edges.length===6?[5]:
      id==='hood'&&edges.length===5?[3,4]:id==='waistband'&&edges.length===5?[2]:[];
    for(const i of center)join(instances[0],i,instances[1],i);
  }
  for(const {a,b,reverse=true} of seams) {
    const left=sources.get(a[0])?.instances,right=sources.get(b[0])?.instances;
    check(left&&right,tr('Missing 3D seam'));
    const crownA=kind==='beanie'&&a[0]==='crown',crownB=kind==='beanie'&&b[0]==='crown';
    for(let i=0;i<Math.max(left.length,right.length);i++) {
      const next=crownA&&crownB?(i+1)%left.length:i;
      const ia=a[1]+(crownB&&a[0]==='band'?i:0),ib=b[1]+(crownA&&b[0]==='band'?i:0);
      join(left[next%left.length],ia,right[i%right.length],ib,reverse);
    }
  }
  // All stitched edges in a component receive the same fractional arc-length
  // samples, even when one is a line and the other has many Bezier spans.
  // Small openings need enough samples to wrap a limb, even on infant blocks.
  const hem=lower&&front?.edges.length===6?front.edges[3].length:Infinity;
  const pitch=Math.max(detailed?4:6,Math.min(kind==='beanie'?(detailed?7:10):(detailed?12:18),
    hem/(detailed?9:6)),Math.sqrt(area/(detailed?19000:9500)));
  let total=0;
  for(const source of sources.values()) {
    for(const edge of source.edges)if(edge.count===undefined) {
      const connected=new Set([edge]);
      let count=0;
      for(const e of connected) {
        count=Math.max(count,e.length<1e-7?0:Math.ceil(e.length/(e.path.length>2?pitch*.75:pitch)));
        for(const other of e.neighbors)connected.add(other);
      }
      for(const e of connected)e.count=count;
    }
    Object.assign(source,tessellate(source,pitch,Math.floor((limit-total)/source.instances.length)));
    for(const panel of source.instances) {
      panel.offset=total;total+=source.pts.length;
    }
  }
  const stitches=[];
  const at=(panel,e,i)=>panel.offset+(e.start+i)%panel.source.perimeter;
  for(const {left,a,right,b,reverse,fold} of joins) {
    for(let i=0;i<=a.count;i++)stitches.push([at(left,a,i),at(right,b,reverse?a.count-i:i)]);
    if(!fold)(left.stitchEdges??=new Map()).set(a.start,a.count);
  }
  return {panels,sources,stitches,kind,lower};
}
