import {mkdir,writeFile} from 'node:fs/promises';
import {initialStudio,applyRow,nativeFields,validateCatalog} from '../library.js';
import {construct,defaultsFor,pack} from '../construction.js';
import {geometryKey} from '../grading.js';
import {sampleFabric,validateFabric} from '../cutting.js';
import {validateWorkshop,snapshot} from '../workshop.js';
import {seamReport,validateMarkings} from '../geometry.js';

// This generator only uses fictional teaching data. Never start from a saved client project.
const swatches=[
  ['poplin','Cotton poplin','Cotton',125,1500,.28,2,3,'#3a86a0'],
  ['linen','Washed linen','Linen',185,1500,.45,1,2,'#ad7b4f'],
  ['jersey','Cotton jersey','Cotton',190,1600,.55,15,32,'#249a87'],
  ['denim','Indigo denim','Denim',360,1550,.87,1,3,'#274568'],
  ['swim','Swim knit','Elastane blend',205,1550,.47,48,60,'#db5268'],
  ['active','Active stretch knit','Elastane blend',245,1600,.68,40,55,'#7454a6'],
  ['canvas','Cotton twill','Cotton',310,1550,.82,1,2,'#836044'],
  ['fleece','Sweatshirt fleece','Cotton',300,1600,1.5,8,22,'#3f6354'],
  ['wool','Wool coating','Wool',425,1600,2.2,2,4,'#59647f'],
  ['rib','Stretch rib knit','Elastane blend',260,1500,.98,25,58,'#ac523e']
];
const tips={
  Spring:'Try a light woven fabric. Transfer grainlines before adding details.',
  Summer:'Compare woven and stretch blocks. Check shrinkage and recovery on a swatch.',
  Autumn:'Practice topstitching and check pocket positions before assembly.',
  Winter:'Test bulk at seams and check ease over the intended base layers.'
};
const seasons={
  Spring:[
    ['Poplin shirt','shirt','poplin',{collar:'stand',cuff:'band',pocket:'patch'},'Baste the shoulder seams first. Check the neck opening against the stand before interfacing.'],
    ['A-line skirt','skirt','linen',{},'Cut both centers on the fold. Check the waist and hip balance before marking the hem.'],
    ['Light jacket','jacket','canvas',{ease:100,pocket:'patch'},'Check shoulder reach over a shirt. Mark the opening and decide on a fastening before cutting.'],
    ['Straight trousers','pants','linen',{},'Measure the rise and inside leg separately. Mark both knees before joining the legs.'],
    ['Jersey tank top','tshirt','jersey',{sleeveStyle:'none',neckShape:'v',ease:0,seam:8},'Stabilize the V point. Test a binding strip on the neckline and armholes.']
  ],
  Summer:[
    ['Everyday T-shirt','tshirt','jersey',{seam:10,hem:22},'Match the sleeve cap to the front and back armholes. Try a twin needle on a scrap before hemming.'],
    ['Walking shorts','shorts','linen',{hem:35},'Sit in the test garment. Adjust rise and leg opening before adding a waistband or casing.'],
    ['One-piece swimsuit','swimsuit','swim',{},'Test both directions of stretch. Baste the crotch and shoulders, check torso length and fit the elastic separately.'],
    ['Summer dress','dress','poplin',{sleeveStyle:'none',ease:60},'Mark the waist on the test garment and let the skirt hang before leveling the hem.'],
    ['Training top','sportswear','active',{ease:-20,seam:8},'Raise both arms during fitting. Test stretch seams before sewing the sleeve and side seams.']
  ],
  Autumn:[
    ['Indigo jeans','jeans','denim',{ease:20},'Transfer the back pocket guides. Test the fly shield, waistband length and topstitching on spare denim.'],
    ['Pocket hoodie','hoodie','fleece',{},'Attach the pouch before joining the sides. Join the hood center seam and match the neck segments at the shoulders.'],
    ['Workshop jacket','workwear','canvas',{ease:100,cut:'straight'},'Reinforce the pocket corners. Check that the wearer can reach forward comfortably.'],
    ['Stretch briefs','underwear','jersey',{ease:-20,seam:7,hem:12},'Check coverage and leg opening on a sample. Draft a lining and test the elastic length separately.'],
    ['Everyday leggings','leggings','active',{},'Match the waist notches. Fit the stretch waistband and check the rise and knee when bending.']
  ],
  Winter:[
    ['Long coat','coat','wool',{ease:160,pocket:'patch'},'Fit over winter layers. Check sleeve mobility and allow for the thickness of the facing and lining.'],
    ['Ribbed beanie','beanie','rib',{},'Measure head circumference at the brow and enter head in Additional measurements. Join four crown panels, then match the band notches to the seams.'],
    ['Double-layer scarf','scarf','wool',{seam:10},'Cut two panels. Stitch right sides together, leave a turning gap, trim the corners and close the gap.'],
    ['Crewneck sweatshirt','tshirt','fleece',{sleeveStyle:'long',cut:'straight',cuff:'band',ease:140},'Check the neck opening over the head. Fold the cuff bands before joining them to the sleeve hems.'],
    ['Pajama pants','pants','poplin',{ease:90,hem:40},'Add a casing sized to your elastic. Check sitting comfort and floor clearance with the hem pinned.']
  ]
};
const capsules=[
  ['weekend','Weekend layers','Autumn','Check that layers fit together before finishing cuffs and hems.',[
    ['Boxy pocket tee','tshirt','jersey',{cut:'straight',ease:120,pocket:'patch',seam:8,hem:20},'Position the patch pocket on the test garment before stitching.'],
    ['Oversized pullover hoodie','hoodie','fleece',{ease:180,length:700},'Check the hood opening and sleeve reach over a base layer.'],
    ['Tapered jeans','jeans','denim',{ease:12,hem:18,seam:10},'Baste the legs and check knee mobility before topstitching.']
  ]],
  ['resort','Resort collection','Summer','Check the drape and opacity of light fabrics before cutting.',[
    ['Sleeveless linen shell','tshirt','linen',{sleeveStyle:'none',neckShape:'square',ease:100,seam:10},'Check that the neck opening passes over the head before finishing.'],
    ['Midi resort skirt','skirt','linen',{length:760,seam:10,hem:20},'Let the skirt hang before evening the hem.'],
    ['Short-sleeve camp shirt','shirt','poplin',{sleeveStyle:'short',collar:'flat',cut:'straight',ease:100},'Fit the front opening before choosing buttons and their spacing.']
  ]],
  ['movement','Movement collection','Spring','Test stretch and recovery in both directions before fitting.',[
    ['Capri leggings','leggings','active',{length:700,seam:8},'Check the knee and calf openings while bending.'],
    ['Long-sleeve training top','sportswear','active',{sleeveStyle:'long',ease:0,seam:8,hem:15},'Check reach and wrist comfort during movement.'],
    ['Stretch training shorts','shorts','active',{length:450,ease:5,seam:8,hem:16},'Check the rise and leg opening in a seated position.']
  ]],
  ['occasion','Occasion collection','Winter','Fit the outfit over the intended underlayers and verify the finished lengths.',[
    ['Flared evening dress','dress','poplin',{length:1260,cut:'flare',sleeveStyle:'none',neckShape:'v',ease:45,seam:10,hem:20},'Let the skirt hang and level the hem with the intended shoes.'],
    ['Cropped occasion jacket','jacket','wool',{length:490,cut:'straight',collar:'flat',ease:110,seam:10,hem:20},'Check that the jacket hem sits above the dress flare.'],
    ['Long evening scarf','scarf','wool',{length:1900,seam:8},'Check bulk at the corners before trimming the allowances and turning.'],
    ['Square-neck cocktail dress','dress','poplin',{length:990,cut:'flare',sleeveStyle:'short',neckShape:'square',ease:35,seam:10,hem:25},'Staystitch the neckline and test the corners before drafting a facing.'],
    ['Tailored evening trousers','pants','wool',{length:1030,ease:35,seam:12,hem:40},'Press the crease on the grainline and pin the hem with the intended shoes.'],
    ['Tea-length occasion skirt','skirt','linen',{length:820,ease:30,seam:12,hem:30},'Let the panels hang before leveling the hem and measure for a separate waistband.'],
    ['Dress shirt with stand collar','shirt','poplin',{sleeveStyle:'long',collar:'stand',cuff:'band',ease:100,seam:10},'Baste the collar stand and test the cuff overlap before placing buttons.'],
    ['Long evening coat','coat','wool',{length:1150,cut:'straight',collar:'flat',ease:150,seam:12,hem:35},'Fit over the finished outfit and check the armholes before drafting the lining.']
  ]]
];
const fabrics=swatches.map(([id,name,category,gsm,width,thickness,stretchWarp,stretchWeft,color])=>
  validateFabric({...sampleFabric,id:`wardrobe-${id}`,name:`${name} (estimate)`,category,
    composition:category==='Elastane blend'?'Stretch blend with elastane':name,gsm,width,thickness,stretchWarp,stretchWeft,color}));
const rows=[-1,0,1].map(delta=>({label:`Demo ${delta+2}`,body:{bust:92+delta*6,waist:76+delta*6,
  hip:100+delta*6,arm_length:58+delta,upper_arm:30+delta*2,back_length:40+delta,head:56+delta}}));
const measurements=Object.fromEntries(nativeFields.map(key=>[`${key}_cm`,rows[1].body[key]]));
const seed=initialStudio({measurements},rows);
const chart=seed.catalog.standards[0];
Object.assign(chart,{id:'seasonal-demo',name:'Seasonal teaching chart',source:'PatternStudio seasonal examples'});
chart.definitions.push({key:'head',name:'Head circumference',method:'Measure around the head at the brow.'});
validateCatalog(seed.catalog);
const model=applyRow(seed.models[0],chart,'Demo 2');
model.name='Practice model (estimated)';seed.models=[model];
const workshop={schema:1,projects:[],collections:[],stock:[],blocks:[],role:'edit',
  preferences:{locale:'en-US',mode:'atelier',theme:'light'}};
let active;
const collections=[...Object.entries(seasons).map(([season,items])=>
  [season.toLowerCase(),`${season} essentials`,season,tips[season],items]),...capsules];
for(const [key,title,season,tip,items] of collections) {
  const collectionId=`wardrobe-${key}`;
  const board=[];
  workshop.collections.push({id:collectionId,name:title,season,description:tip,board});
  for(const [name,kind,fabric,overrides,instruction] of items) {
    const id=`wardrobe-${name.toLowerCase().replaceAll(' ','-')}`;
    const material=fabrics.find(f=>f.id===`wardrobe-${fabric}`);
    if(!board.some(card=>card.color===material.color))
      board.push({id:material.id,kind:'color',name:material.name,color:material.color,note:tip,tags:[season]});
    const design={kind,mode:'visual',options:{...defaultsFor(kind),...overrides}};
    const {pieces,markings,seams,resolved}=construct(model,design);
    pack(pieces);validateMarkings(pieces,markings);
    if(seamReport(pieces,seams).some(link=>Math.abs(link.difference)>.001))throw new Error(name);
    const notes=`${season} · ${material.name}\n${instruction}\nTeaching block, not a production pattern. Verify all dimensions, finishing pieces and allowances on a test garment before cutting.`;
    const studio={...structuredClone(seed),fabricId:material.id,design,resolved,markings,seams,notes,
      baseMeasurements:model.measurements,selectedPiece:pieces[0].id,
      grade:{chart:chart.id,version:chart.version,labels:rows.map(r=>r.label),dims:chart.definitions.map(d=>d.key)},
      tech:{steps:[{id:'prepare',title:'Check fit and materials',note:tip},
        {id:'assemble',title:'Make a test garment',note:instruction}]}};
    const root={version:1,garment_name:name,unit:'cm',locale:'en-US',measurement_display:{visible:true,edges:true,
      dimensions:false,perimeter:false,allowances:false,selected_only:false},measurements,pieces,annotations:[],
      layers:[{id:'fabric',name:'Main fabric',visible:true,color:'#1E293B'}],
      reference_image:'',reference_position:[0,0],reference_opacity:.35,reference_millimeters_per_pixel:1,
      reference_locked:false,ease:resolved.ease===0?'fitted':resolved.ease>=100?'loose':'standard',history:[],studio};
    studio.geometry=geometryKey(root);
    const project={id,name,collectionId,due:'',stage:'pattern',board:[],
      tasks:[{id:'fit',name:'Check fit on a test garment',stage:'todo',assignee:'',due:''}]};
    if(name==='Everyday T-shirt') {active=root;workshop.activeId=id;}
    else project.document=snapshot(root);
    workshop.projects.push(project);
  }
}
validateWorkshop(workshop,fabrics);
Object.assign(active.studio,{workshop,fabrics});
const path=new URL('../../../examples/SeasonalWardrobe.patproj',import.meta.url);
await mkdir(new URL('.',path),{recursive:true});
await writeFile(path,JSON.stringify(active)+'\n');
console.log(`${workshop.projects.length} projects, ${workshop.collections.length} collections, ${fabrics.length} fabrics`);
