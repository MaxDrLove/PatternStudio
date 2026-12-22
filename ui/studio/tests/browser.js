import {chromium} from 'playwright-core';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {piece,command} from '../geometry.js';
import {starterProject} from '../starter.js';
import {resolve,join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {unzipSync,strFromU8} from 'three/addons/libs/fflate.module.js';

const estimates=[{label:'X',body:{bust:88,waist:75,hip:96}},{label:'Y',body:{bust:100,waist:90,hip:112}}];

const buttonRows=group=>group.evaluate(root=>{
  const rows=new Map(),bounds=root.getBoundingClientRect();
  for(const button of root.querySelectorAll('button:not([hidden])')) {
    const box=button.getBoundingClientRect(),top=Math.round(box.top);
    const row=rows.get(top)??[Infinity,-Infinity];
    rows.set(top,[Math.min(row[0],box.left),Math.max(row[1],box.right)]);
  }
  return {count:rows.size,centered:[...rows.values()].every(([left,right])=>
    left>=bounds.left-.5&&right<=bounds.right+.5&&Math.abs((left+right)-(bounds.left+bounds.right))<2)};
});

async function workspace(run,locale='fr-FR') {
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try {
    const page=await browser.newPage();
    page.setDefaultTimeout(5000);
    const errors=[];
    let expectedMissingDocument=false;
    page.on('pageerror',error=>errors.push(error.stack||error.message));
    page.on('console',message=>{
      if(message.type()==='error'&&!(expectedMissingDocument&&message.text().includes('404')))errors.push(message.text());
    });
    await page.route('https://patternstudio.invalid/**',route=>{
      const file=new URL(route.request().url()).pathname.slice(1);
      if(file==='PatternStudio.svg')return route.fulfill({path:resolve('..','Assets',file)});
      if(file==='SeasonalWardrobe.patproj')return route.fulfill({path:resolve('..','..','examples',file)});
      if(['studio.js','cutting.worker.js','fitting.worker.js'].includes(file))
        return route.fulfill({path:resolve('dist',file)});
      if(['index.html','style.css','Privacy.language-en-US.txt','Privacy.language-fr-FR.txt',
        'Privacy.language-es-ES.txt','Privacy.language-de-DE.txt'].includes(file))
        return route.fulfill({path:resolve(file)});
      return route.abort();
    });
    const sample={version:1,locale,garment_name:'Example',annotations:[],unit:'cm',ease:'standard',
      measurements:{bust_cm:92,waist_cm:80,hip_cm:100,back_length_cm:40,arm_length_cm:58,upper_arm_cm:30},
      layers:[{id:'fabric',name:'Tissu',visible:true,color:'#1E293B'}],pieces:[piece('sample','Sample',[
        command('M'),command('L',[150,0]),command('L',[150,250]),command('L',[0,250]),command('Z')],15,30,3)]};
    await page.addInitScript(({sample,estimates})=>{
      const commands=[];
      window.chrome.webview={
        commands,
        addEventListener(name,cb){this.receive=cb;},
        postMessage(msg){
          if(msg==='ready')this.receive({data:{project:JSON.parse(sessionStorage.getItem('project'))||sample,estimates}});
          else if(/^(save-project|save-project-as):/.test(msg)) {
            const separator=msg.indexOf(':');
            commands.push(msg.slice(0,separator));
            sessionStorage.setItem('project',msg.slice(separator+1));
            this.receive({data:'save-finished'});
          } else if(['studio-dirty','cancel','discard-changes','open-project'].includes(msg))
            commands.push(msg);
          else sessionStorage.setItem('project',msg);
        }
      };
    },{sample,estimates});
    const clean=async()=>{
      assert.deepEqual(errors,[],errors.join('\n'));
      assert.equal(await page.locator('footer.error').count(),0,await page.locator('footer').innerText());
    };
    const click=async name=>{
      const content=page.locator('main').getByRole('button',{name,exact:true});
      const target=await content.count()?content:page.getByRole('button',{name,exact:true});
      await target.click();await clean();
    };
    await page.goto('https://patternstudio.invalid/index.html');
    await clean();
    await run(page,click,clean,sample,value=>{expectedMissingDocument=value;});
    await clean();
  } finally {await browser.close();}
}

test('persistent studio routes file actions and shortcuts through its native host',()=>workspace(
  async(page,click)=>{
    const files=page.getByRole('group',{name:'File actions',exact:true});
    for(const name of ['Open project','Save project','Save project as']) {
      const path=files.getByRole('button',{name,exact:true}).locator('svg path');
      assert.equal(await path.count(),1,`${name} has a toolbar icon`);
      assert.ok(await path.evaluate(node=>node.getTotalLength()>0),`${name} has a valid icon path`);
    }
    await click('Apply to pattern');
    assert.equal(await page.locator('aside h2').innerText(),'Dashboard');
    await click('Save project');
    assert.equal(await page.evaluate(()=>window.chrome.webview.commands.at(-1)),'save-project');
    await page.keyboard.press('Control+Shift+s');
    assert.equal(await page.evaluate(()=>window.chrome.webview.commands.at(-1)),'save-project-as');
    await page.keyboard.press('Control+o');
    assert.equal(await page.evaluate(()=>window.chrome.webview.commands.at(-1)),'open-project');
    await click('Discard changes');
    assert.equal(await page.evaluate(()=>window.chrome.webview.commands.at(-1)),'discard-changes');
  },
  'en-US'
));

test('Grading saves named segment anchors and calculates the POM for each size',()=>workspace(
  async(page,click)=>{
    await click('Grading');
    const custom=page.locator('aside details.tool-group').filter({hasText:'Custom measurements'});
    await click('Add custom measurement');
    await custom.getByLabel('Measurement name',{exact:true}).fill('Top edge');
    await custom.getByLabel('Piece',{exact:true}).selectOption('sample');
    await custom.getByLabel('Segment',{exact:true}).selectOption('0');
    await click('Save custom measurements');
    await click('Overlay sizes');
    await page.waitForFunction(()=>!document.querySelector('#apply').disabled);
    await click('Save project');
    const saved=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    const definition=saved.studio.customMeasures?.[0];
    const pom=page.locator('.grading-pom-table tr').filter({hasText:'Custom · Top edge (cm)'});
    assert.equal(await pom.count(),1,JSON.stringify({definition,commands:saved.pieces[0].commands})+
      '\n'+await page.locator('.grading-pom-table').innerText());
    assert.match(await pom.innerText(),/14\.375\s+16\.25/);
    assert.equal(definition.name,'Top edge');
    assert.ok(definition.startNodeId&&definition.endNodeId);
    const lost=saved.pieces[0].commands.findIndex(command=>command.nodeId===definition.startNodeId);
    delete saved.pieces[0].commands[lost].nodeId;
    await page.evaluate(project=>sessionStorage.setItem('project',JSON.stringify(project)),saved);
    await page.reload();
    await click('Grading');
    assert.ok(await page.getByText('Custom measurement anchor is stale: Top edge.',{exact:false}).isVisible());
  },
  'en-US'
));

test('dashboard preview fits translated pieces and excludes hidden layers',()=>workspace(
  async(page,click,clean,sample)=>{
    const [original]=sample.pieces;
    await page.evaluate(project=>window.chrome.webview.receive({data:{project}}),{
      ...sample,layers:[...sample.layers,{id:'lining',name:'Lining',visible:false,color:'#475569'}],
      pieces:[{...original,position:[-200,400]},
        {...original,id:'lining-piece',name:'Lining',layer:'lining',position:[9000,9000]}]
    });
    await clean();
    const preview=page.locator('.dashboard-preview');
    assert.match(await preview.locator('figcaption').innerText(),/Pattern preview\s+1 piece/);
    assert.equal(await preview.locator('svg path').count(),1);
    const [x,y,w,h]=(await preview.locator('svg').getAttribute('viewBox')).split(' ').map(Number);
    assert.ok(x<=-200&&y<=400&&x+w>=-50&&y+h>=650);
    assert.ok(w<250&&h<350,'Hidden geometry must not affect preview scale');
    await click('Project');
    await page.getByLabel('Tissu · visible',{exact:true}).uncheck();
    await click('Save layers');
    await click('Dashboard');
    assert.equal(await preview.locator('svg').count(),0);
    assert.match(await preview.innerText(),/No visible pattern pieces/);
    await clean();
  },'en-US'
));

test('product traceability export is explicitly a draft and omits internal costing',()=>workspace(
  async(page,click)=>{
    await click('Tech pack');
    await page.getByLabel('Fabric and care instructions',{exact:true}).fill('Wash cold; air dry.');
    const [file]=await Promise.all([page.waitForEvent('download'),click('Export product traceability draft')]);
    const data=JSON.parse(await readFile(await file.path(),'utf8'));
    assert.equal(data.format,'PatternStudio product traceability draft');
    assert.equal(data.schemaVersion,1);
    assert.equal(data.draft,true);
    assert.equal(data.product.name,'Example');
    assert.equal(data.material.name,'Estimated sample');
    assert.equal(data.careInstructions,'Wash cold; air dry.');
    assert.ok(data.disclaimer.includes('not a Digital Product Passport'));
    assert.equal(Object.hasOwn(data,'costing'),false);
    assert.doesNotMatch(JSON.stringify(data),/hourlyRate|unitCost|clientName/);
  },'en-US'
));

test('the document bridge keeps the active workshop on invalid or stale opens',()=>workspace(
  async(page,click,clean,sample)=>{
    const receive=data=>page.evaluate(data=>window.chrome.webview.receive({data}),data);
    await receive(`project:${JSON.stringify(sample)}`);
    const card=page.locator('.studio-dashboard .dashboard-hero');
    await click('Open project');
    await receive(`open-document:${JSON.stringify({...sample,garment_name:'Invalid',pieces:[]})}`);
    assert.match(await page.locator('footer.error').innerText(),/No pieces/);
    assert.match(await card.innerText(),/Example/);
    await page.getByRole('button',{name:'Open project',exact:true}).click();
    await page.getByLabel('Display units').selectOption('in');
    await receive(`open-document:${JSON.stringify({...sample,garment_name:'Stale'})}`);
    assert.match(await page.locator('footer.error').innerText(),/Project changed since the request/);
    assert.match(await card.innerText(),/Example/);
    await page.getByRole('button',{name:'Open project',exact:true}).click();
    await receive(`open-document:${JSON.stringify({...sample,garment_name:'Replacement'})}`);
    assert.match(await card.innerText(),/Replacement/);
    await clean();
  },'en-US'
));

test('dashboard connects graded lots, roll reservations, actual issues and a frozen tech pack',()=>workspace(
  async(page,click,clean)=>{
    const field=name=>page.getByLabel(name,{exact:true});
    const read=()=>page.evaluate(()=>{
      const {workshop}=JSON.parse(sessionStorage.getItem('project')).studio;
      return {owner:workshop.projects.find(p=>p.id===workshop.activeId),stock:workshop.stock};
    });
    assert.equal(await page.locator('nav button').first().getAttribute('aria-current'),'page');
    await click('Grading');await click('Overlay sizes');
    await page.waitForFunction(()=>!document.querySelector('#apply').disabled);
    await clean();
    await click('Dashboard');await click('Production launch');
    await field('Assigned to').fill('Nora');await field('Due date').fill('2030-07-14');
    await click('Save production launch');
    await field('Colorway').fill('Black');
    await field('Size source').selectOption('graded');
    await field('Quantity · X').fill('2');await field('Quantity · Y').fill('3');
    await click('Save production lot');
    await click('Dashboard');
    const card=page.locator('.studio-dashboard .current-project');
    assert.match(await card.innerText(),/5 garment\(s\).*Nora/s);
    assert.match(await card.innerText(),/Prototype approval required.*Black: cutting plan required/s);
    await click('View launch');await click('Approve prototype');await click('Stock overview');

    for(const [name,width,meters] of [['Wide roll',150,10],['Short roll',150,.1],['Narrow roll',5,10]]) {
      await field('Linked fabric').selectOption('sample');await field('Item').fill(name);
      await field('Usable roll width (cm)').first().fill(String(width));
      await field('Opening stock').fill(String(meters));await click('Add to inventory');
    }
    assert.equal(await page.locator('.stock-visuals .stock-meter').count(),3);
    assert.match(await page.locator('.stock-visuals .stock-meter').first().getAttribute('aria-label'),/Available.*10 m/);
    await click('Cutting');await click('Compare rolls');
    const results=page.locator('.roll-comparison table');
    await results.waitFor();
    assert.match(await results.getByRole('row').filter({hasText:'Wide roll'}).innerText(),/Fits this roll/);
    assert.match(await results.getByRole('row').filter({hasText:'Short roll'}).innerText(),/Not enough roll length/);
    const narrow=results.getByRole('row').filter({hasText:'Narrow roll'});
    assert.doesNotMatch(await narrow.innerText(),/Fits this roll/);
    assert.equal(await page.locator('.roll-comparison article').filter({hasText:'Narrow roll'}).count(),0);
    await page.locator('.roll-comparison article').filter({hasText:'Wide roll'})
      .getByRole('button',{name:'Use this roll'}).click();await clean();
    await click('Reserve estimated length');await click('Apply to pattern');
    const reserved=await read();
    const lot=reserved.owner.launch.lots[0];
    assert.deepEqual(lot.sizes,[{size:'X',quantity:2},{size:'Y',quantity:3}]);
    assert.equal(lot.reservation.meters,lot.plan.meters);
    assert.deepEqual(reserved.stock[0].moves.map(move=>move.delta),[10]);
    await click('Preview saved roll plan');
    await page.locator('.roll-comparison article svg').waitFor();
    assert.equal(await page.locator('.roll-comparison article svg polygon').count(),5);

    await field('Length taken (m)').fill('2.5');await field('Reusable offcuts (m)').fill('.25');
    await field('Offcut notes').fill('Retain for sampling');await click('Save actual cutting usage');
    await click('Apply to pattern');
    assert.equal((await read()).stock[0].moves.length,1);
    await click('Record production stock issue');await click('Apply to pattern');
    const issued=await read();
    assert.deepEqual(issued.stock[0].moves.map(move=>move.delta),[10,-2.5]);
    assert.equal(issued.owner.launch.lots[0].reservation,undefined);
    assert.equal(issued.owner.launch.lots[0].actual.remnant,.25);

    await click('Tech pack');
    assert.equal(await page.locator('.techpack-lot-card').count(),1);
    assert.equal(await page.locator('.techpack-lot-size').count(),2);
    assert.equal(await page.locator('.techpack-lot-track span').count(),2);
    await field('Callout instruction').fill('Topstitch the edge');
    await field('Horizontal position (%)').fill('25');
    await click('Save drawing callout');
    assert.equal(await page.locator('.tech-callout-pin').count(),1);
    const revision=page.locator('details').filter({has:page.locator('summary').getByText('Production revision',{exact:true})});
    await field('Production tolerance (mm)').fill('3');await click('Save production tolerance');
    await click('Issue production revision');await click('Apply to pattern');
    const saved=await read();
    assert.equal(saved.owner.productionRevision.tolerance,3);
    assert.deepEqual(saved.owner.productionRevision.lots.map(row=>row.slice(0,4)),
      [['Black',saved.owner.productionRevision.lots[0][1],'X',2],['Black',saved.owner.productionRevision.lots[0][1],'Y',3]]);
    await page.reload();await click('Tech pack');
    assert.match(await revision.innerText(),/Current production revision: 1/);
    await field('Production tolerance (mm)').fill('6');await click('Save production tolerance');
    assert.match(await revision.innerText(),/no longer matches the current draft/);
    await click('Open frozen production revision');
    assert.match(await page.locator('.production-revision').innerText(),/Topstitch the edge.*Tolerance ±3 mm/s);
    await click('Close document');
  },'en-US'
));

test('sizing compares selected sizes, filters measurements and shows explicit conversions',()=>workspace(
  async(page,click)=>{
    await page.setViewportSize({width:600,height:850});
    await page.locator('nav button[data-page="Sizing"]').click();
    const catalog=page.getByLabel('Référentiels, définitions et conversions · JSON',{exact:true});
    const db=JSON.parse(await catalog.inputValue()),base=db.standards[0];
    base.rows[0].garment={bust:95};
    db.standards.push({...base,id:'atelier',name:'Atelier',
      rows:[{label:'Z',body:base.rows[1].body}]});
    db.conversions.push({source:'Atelier',version:'1',status:'custom',
      from:{id:base.id,version:base.version,label:'Y'},
      to:{id:'atelier',version:base.version,label:'Z'}});
    await catalog.fill(JSON.stringify(db));await click('Valider et remplacer le catalogue');
    await page.locator('.sizing-recommendation').waitFor();
    assert.match(await page.locator('.sizing-recommendation-value').innerText(),/X$/);
    assert.equal(await page.locator('.sizing-visual-row').count(),3);
    assert.equal(await page.locator('.sizing-difference-track').count(),3);
    assert.equal(await page.locator('#sizing-table tbody tr').count(),3);
    assert.equal(await page.locator('#sizing-table tbody tr.sizing-recommended-row').count(),1);
    assert.equal(await page.locator('#sizing-table tbody tr.sizing-selected-row').count(),1);
    assert.ok(await page.locator('.sizing-workspace').evaluate(node=>node.scrollWidth<=node.clientWidth+1));
    await page.locator('#sizing-filter').fill('X');
    await page.locator('.sizing-filters select').selectOption('garment');
    assert.equal(await page.locator('#sizing-table tbody tr:not([hidden])').count(),1);
    assert.equal(await page.locator('#sizing-table tbody tr:not([hidden])').getAttribute('data-size-row'),'X');
    assert.equal(await page.locator('#sizing-table tbody tr:not([hidden])').getAttribute('data-measurement-kind'),'garment');
    const next=page.locator('.sizing-choices').getByRole('button',{name:'Y',exact:true});
    await next.press('Enter');
    assert.equal(await next.getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('#sizing-filter').inputValue(),'X');
    assert.match(await page.locator('.sizing-comparison-title').innerText(),/Y$/);
    assert.match(await page.locator('.sizing-visual-row').first().innerText(),/92 → 100/);
    await click('Chercher une correspondance');
    assert.match(await page.locator('.sizing-conversion-result').innerText(),/Y → Z/);
    await click('Choisir cette taille');
    assert.ok(await page.getByRole('button',{name:'Chercher une correspondance',exact:true}).isDisabled());
    await page.locator('#sizing-filter').fill('no-such-size');
    assert.equal(await page.locator('#sizing-table tbody tr:not([hidden])').count(),0);
    assert.equal(await page.getByText('Aucune taille correspondante.',{exact:true}).isVisible(),true);
    await click('Réinitialiser les filtres');
    assert.equal(await page.locator('#sizing-table tbody tr:not([hidden])').count(),3);
  }
));

test('English by default, localized forms and direct unit changes keep millimeters and user data intact',()=>workspace(
  async(page,click,clean,sample,setExpectedMissingDocument)=>{
    const field=name=>page.getByLabel(name,{exact:true});
    assert.equal(await field('Language').inputValue(),'en-US');
    assert.equal(await page.locator('html').getAttribute('lang'),'en-US');
    assert.ok(await page.locator('header img').evaluate(image=>image.naturalWidth>0));
    assert.equal(await page.locator('nav button:not(:has(svg.icon path[d^="M"]))').count(),0);
    const headerColor=()=>page.locator('header').evaluate(el=>getComputedStyle(el).backgroundColor);
    const lightColor=await headerColor();
    await field('Theme').selectOption('linen');
    const linenColor=await headerColor();
    assert.notEqual(linenColor,lightColor);
    await field('Theme').selectOption('sage');
    assert.notEqual(await headerColor(),linenColor);
    await field('Display units').selectOption('in');
    await click('Apply to pattern');
    const original=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    assert.deepEqual(original.pieces[0].commands,sample.pieces[0].commands);
    await click('Measurements');
    await field('Name').fill('Fitting');
    await field('Waist').fill('30');
    await field('Additional measurements · in').fill('{"arm_length_left":22.3}');
    await field('Display units').selectOption('mm');
    assert.equal(await field('Waist').inputValue(),'762');
    assert.equal(await field('Unit').inputValue(),'mm');
    assert.equal(await field('Name').inputValue(),'Fitting');
    await click('Save measurements');
    await field('Language').selectOption('fr-FR');
    assert.equal(await field('Nom').inputValue(),'Fitting');
    assert.equal(await field('Taille').inputValue(),'762');
    await click('Annuler');
    assert.equal(await field('Langue').inputValue(),'fr-FR');
    await click('Rétablir');
    await click('Appliquer au patron');
    const doc=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    assert.equal(doc.locale,'fr-FR');
    assert.equal(doc.studio.workshop.preferences.locale,'fr-FR');
    assert.equal(doc.studio.models[0].measurements.waist,76.2);
    assert.ok(Math.abs(doc.studio.models[0].measurements.arm_length_left-56.642)<1e-8);
    assert.equal(doc.studio.models[0].name,'Fitting');
    assert.notDeepEqual(doc.pieces[0].commands,sample.pieces[0].commands);
    await page.reload();await clean();
    assert.equal(await field('Thème').inputValue(),'sage');
    await click('Projet');
    await click('Confidentialité et licences');
    await page.getByText(/Confidentialité dans PatternStudio/).waitFor();
    await page.route('**/WebView2.LICENSE.txt',route=>route.fulfill({status:404}));
    setExpectedMissingDocument(true);
    await field('Document').selectOption('WebView2.LICENSE.txt');
    await page.getByText('Document introuvable.',{exact:true}).waitFor();
    setExpectedMissingDocument(false);
    await click('Fermer');
    await click('Tableau de bord');
    await click('Exemples de saison');
    const hat=page.locator('dialog.examples article').filter({hasText:'Tuque côtelée'});
    await hat.getByText(/Mesurez le tour de tête/).waitFor();
    await page.locator('dialog.examples input[type="search"]').fill('collection habillee');
    assert.equal(await page.locator('dialog.examples article:not([hidden])').count(),8);
    await click('Fermer');
    await field('Langue').selectOption('en-US');
    await click('2D pattern');
    await field('Construction').selectOption('skirt');
    await field('Design mode').selectOption('script');
    await field('Drafting program').fill('{"parameters":{"ease":"0"}}');
    await field('Display units').selectOption('in');
    assert.equal(await field('Construction').inputValue(),'skirt');
    assert.equal(await field('Drafting program').inputValue(),'{"parameters":{"ease":"0"}}');
    assert.match(await page.locator('section .measurements').textContent(),/ in/);
  },null));

test('workspace navigation is grouped, and the sidebar resizes by pointer and keyboard',()=>workspace(
  async page=>{
    await page.setViewportSize({width:1440,height:900});
    const title=page.locator('#title');
    assert.equal(await title.getAttribute('title'),await title.innerText());
    assert.ok(await title.evaluate(node=>node.scrollWidth<=node.clientWidth),'Project title fits the desktop header');
    const fitsHeader=()=>page.locator('.studio-toolbar').evaluate(node=>node.scrollWidth<=node.clientWidth);
    assert.ok(await fitsHeader());
    assert.equal(await page.locator('.studio-toolbar').getByRole('button',{name:'Plein écran',exact:true}).count(),0);
    const intro=page.locator('.dashboard-intro'),preview=page.locator('.dashboard-preview');
    assert.ok((await preview.boundingBox()).x>(await intro.boundingBox()).x);
    assert.equal(await page.locator('nav .nav-group').count(),4);
    assert.equal(await page.locator('nav .nav-group[data-section="Design"] button[data-page]').count(),8);
    const embroideryLink=page.locator('nav').getByRole('button',{name:'Broderie',exact:true});
    const desktopLink=await embroideryLink.boundingBox();
    const splitter=page.locator('#sidebar-resizer');
    assert.equal(await splitter.getAttribute('aria-label'),'Redimensionner le panneau');
    assert.equal(await splitter.getAttribute('aria-orientation'),'vertical');
    const before=await page.locator('aside').boundingBox();
    const handle=await splitter.boundingBox();
    await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2);
    await page.mouse.down();await page.mouse.move(handle.x+48,handle.y+handle.height/2,{steps:4});await page.mouse.up();
    assert.ok((await page.locator('aside').boundingBox()).width>before.width+32);
    const beforeKeyboard=await page.locator('aside').boundingBox();
    await splitter.focus();await page.keyboard.press('ArrowRight');
    const preferred=(await page.locator('aside').boundingBox()).width;
    assert.ok(preferred>beforeKeyboard.width);
    await page.setViewportSize({width:600,height:850});
    await page.waitForFunction(()=>document.querySelector('#sidebar-resizer').getAttribute('aria-orientation')==='horizontal');
    assert.equal(await splitter.getAttribute('aria-orientation'),'horizontal');
    assert.ok(await fitsHeader());
    assert.ok((await preview.boundingBox()).y>(await intro.boundingBox()).y);
    assert.ok((await embroideryLink.boundingBox()).width<desktopLink.width);
    assert.equal(await embroideryLink.getAttribute('title'),'Broderie');
    assert.ok((await page.locator('nav').boundingBox()).height<=48);
    const undo=page.getByRole('group',{name:'Commandes d’édition',exact:true}).getByRole('button',{name:'Annuler',exact:true});
    assert.ok(await undo.isVisible());
    const discard=page.getByRole('button',{name:'Abandonner les modifications',exact:true});
    assert.ok(await discard.locator('svg path').evaluate(path=>path.getTotalLength()>0));
    const mobileBefore=await page.locator('aside').boundingBox();
    await splitter.focus();await page.keyboard.press('ArrowDown');
    assert.ok((await page.locator('aside').boundingBox()).height>mobileBefore.height);
    await page.setViewportSize({width:1440,height:900});
    await page.waitForFunction(size=>document.querySelector('aside').getBoundingClientRect().width===size,preferred);
  }));

test('dashboard cards open the right tools and show tasks for the active project',()=>workspace(
  async(page,click)=>{
    const tools=page.locator('.dashboard-workflow');
    const taskCard=()=>page.locator('.dashboard-agenda').getByText('Project tasks',{exact:true}).locator('..');
    await page.setViewportSize({width:600,height:850});
    assert.ok(await tools.evaluate(node=>node.scrollWidth<=node.clientWidth));
    await click('Open Grading');
    assert.ok(await page.locator('aside details.tool-group').first().evaluate(panel=>panel.open));
    const options=page.locator('aside details.tool-group').first();
    await options.locator('summary').click();
    assert.equal(await options.evaluate(panel=>panel.open),false);
    await click('Dashboard');
    await page.locator('.dashboard-stat').filter({hasText:'Remaining tasks'}).click();
    await page.getByLabel('Task',{exact:true}).fill('Check sleeve');
    await click('Add task');
    await click('Dashboard');
    assert.match(await taskCard().innerText(),/0\/1 tasks.*Check sleeve/s);
    await click('View tasks');
    assert.ok(await page.getByLabel('Task',{exact:true}).isVisible());
    await page.getByLabel('Workspace mode').selectOption('beginner');
    await click('Dashboard');
    assert.equal(await tools.getByRole('button',{name:'Open Grading',exact:true}).count(),0);
    assert.equal(await tools.getByRole('button',{name:'Open Cutting',exact:true}).count(),0);
    await click('Open Sewing');
    assert.equal(await page.locator('aside h2').first().innerText(),'Sewing');
  },'en-US'));

  test('workshop project cards show a fitted pattern and task progress',()=>workspace(
    async(page,click)=>{
      await click('Workshop');await click('Projects');
      const preview=page.locator('.project-pattern-preview');
      await preview.waitFor();
      assert.equal(await preview.locator('svg path').count(),1);
      const progress=page.locator('.project-task-progress');
      assert.equal(await progress.count(),1);
      assert.match(await progress.getAttribute('aria-label'),/Progress: 0 \/ 0/);
    },'en-US'
  ));

test('2D pattern grid, rulers, selected outline and line legend are visual-only overlays',()=>workspace(
  async(page,click,clean)=>{
    const field=name=>page.getByLabel(name,{exact:true});
    await click('Patron 2D');
    const svg=page.locator('section > svg').first(),viewBox=await svg.getAttribute('viewBox');
    assert.equal(await svg.getAttribute('class'),'pattern-canvas');
    assert.equal(await svg.locator('.pattern-grid').count(),1);
    assert.equal(await svg.locator('.draft-rulers').count(),1);
    const rulerCoverage=await svg.locator('.draft-rulers').evaluate(group=>{
      const {clientWidth,clientHeight}=group.ownerSVGElement;
      const covered=(x,y)=>[...group.querySelectorAll('rect')].some(rect=>rect.isPointInFill(new DOMPoint(x,y)));
      return [
        covered(clientWidth/2,10),
        covered(10,clientHeight/2),
        covered(clientWidth/2,clientHeight/2)
      ];
    });
    assert.deepEqual(rulerCoverage,[true,true,false],'ruler backgrounds must not obscure the drawing');
    assert.equal(await svg.locator('path[data-selected="true"]').count(),1);
    assert.equal(await page.locator('.pattern-legend-item').count(),3);
    const grid=field('Afficher la grille'),rulers=field('Afficher les règles');
    await grid.uncheck();await rulers.uncheck();
    assert.equal(await svg.locator('.pattern-grid').count(),0);
    assert.equal(await svg.locator('.draft-rulers').count(),0);
    assert.equal(await svg.getAttribute('viewBox'),viewBox);
    await grid.check();await rulers.check();
    await field('Unités d’affichage').selectOption('in');
    assert.equal((await svg.locator('.draft-rulers .ruler-label').first().textContent()).trim(),'in');
    await click('Appliquer au patron');
    const saved=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    assert.equal(saved.measurement_display.grid,true);
    assert.equal(saved.measurement_display.rulers,true);
  }));

test('2D rectangle, viewport tools and marking shortcuts preserve exact pattern dimensions',()=>workspace(
  async(page,click,clean)=>{
    await click('2D pattern');
    const toolbar=page.locator('aside > .cad-toolbar');
    assert.equal(await toolbar.getByRole('group').count(),3);
    const summary=page.locator('.draft-piece-summary');
    const metric=label=>summary.locator('.review-metrics > div').filter({has:page.getByText(label,{exact:true})}).locator('dd');
    assert.equal(await metric('Width').innerText(),'15 cm');
    assert.equal(await metric('Height').innerText(),'25 cm');
    assert.equal(await page.locator('.draft-piece-choices .draft-piece-thumb path').count(),1);
    assert.match(await page.locator('.draft-piece-choices button').first().innerText(),/15 × 25 cm/);
    for(const label of ['Pattern construction','Position and orientation','Piece properties','Marking tools'])
      assert.equal(await page.locator('details[open] > summary').filter({hasText:new RegExp(`^${label}$`)}).count(),1);
    const tool=name=>toolbar.getByRole('button',{name,exact:true});
    const svg=page.locator('section > svg').first();
    const pieces=svg.locator('path[data-piece]');
    const screen=(x,y)=>svg.evaluate((el,[x,y])=>{
      const p=new DOMPoint(x,y).matrixTransform(el.getScreenCTM());return [p.x,p.y];
    },[x,y]);
    const ink=name=>tool(name).locator('svg').evaluate(node=>getComputedStyle(node).color);
    assert.notEqual(await ink('Rectangle'),await ink('Ruler'));
    const light=await ink('Rectangle');
    await page.getByLabel('Theme',{exact:true}).selectOption('dark');
    assert.notEqual(await ink('Rectangle'),light);
    await page.getByLabel('Theme',{exact:true}).selectOption('light');
    await page.getByLabel('Show measurements',{exact:true}).uncheck();
    const box=()=>svg.getAttribute('viewBox');
    const original=await box();
    const outline=await pieces.first().getAttribute('d');
    await tool('Zoom in').click();
    const zoomed=await box();
    assert.ok(Number(zoomed.split(' ')[2])<Number(original.split(' ')[2]));
    await tool('Pan view').click();
    assert.equal(await box(),zoomed);
    const [x,y]=await screen(75,125);
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+35,y+20);await page.mouse.up();
    assert.notEqual(await box(),zoomed);
    const panned=await box();
    assert.equal(await pieces.first().getAttribute('d'),outline);
    assert.ok(await page.locator('#undo').isDisabled());
    await click('Apply to pattern');
    assert.equal(await box(),panned,'Keep the pan and zoom when a project edit rerenders the editor.');
    await tool('Fit all').click();
    assert.equal(await box(),original);
    await tool('Rectangle').click();
    await page.mouse.click(...await screen(120,100));
    await page.mouse.move(...await screen(30,40));
    assert.equal(await svg.locator('[data-tools] rect').getAttribute('width'),'90');
    await page.mouse.click(...await screen(30,40));
    assert.equal(await pieces.count(),2);
    assert.match(await pieces.last().getAttribute('d'),/^M30 40 L120 40 L120 100 L30 100 Z$/);
    const pieceChoices=page.locator('.draft-piece-choices button');
    assert.equal(await pieceChoices.count(),2);
    const firstId=await pieces.first().getAttribute('data-piece');
    await pieceChoices.first().press('Enter');
    assert.equal(await pieceChoices.first().getAttribute('aria-pressed'),'true');
    assert.equal(await svg.locator('path[data-selected="true"]').getAttribute('data-piece'),firstId);
    await click('Undo');assert.equal(await pieces.count(),1);
    const dimensions=page.locator('fieldset').filter({hasText:'Exact rectangle size (optional)'});
    await dimensions.locator('input').nth(0).fill('10');
    await dimensions.locator('input').nth(1).fill('6');
    await page.mouse.click(...await screen(30,40));
    assert.match(await pieces.last().getAttribute('d'),/^M30 40 L130 40 L130 100 L30 100 Z$/);
    await click('Undo');assert.equal(await pieces.count(),1);
    const line=page.getByRole('button',{name:'Construction line',exact:true});
    await line.click();
    assert.equal(await line.getAttribute('aria-pressed'),'true');
    await page.mouse.click(...await screen(30,40));await page.mouse.click(...await screen(120,100));
    await click('Apply to pattern');
    const doc=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    assert.deepEqual(doc.studio.markings.find(m=>m.kind==='construction')?.points,[[30,40],[120,100]]);
    await click('Rotate 90°');
    assert.equal(await metric('Width').innerText(),'25 cm');
    assert.equal(await metric('Height').innerText(),'15 cm');
    await click('Undo');
    assert.equal(await metric('Width').innerText(),'15 cm');
    await clean();
  },'en-US'));

test('ruler, curve tangents, anchor and piece dragging, cancellation, and the freehand pencil',()=>workspace(
  async(page,click,clean)=>{
    const tool=name=>page.locator('.cad-toolbar').getByRole('button',{name,exact:true}).click();
    const path=page.locator('section path[data-piece="sample"]');
    const screen=async(x,y)=>path.evaluate((el,[x,y])=>{
      const pt=new DOMPoint(x,y).matrixTransform(el.ownerSVGElement.getScreenCTM());
      return [pt.x,pt.y];
    },[x,y]);
    const begin=async(x,y)=>{await page.mouse.move(...await screen(x,y));await page.mouse.down();};
    const move=async(x,y)=>page.mouse.move(...await screen(x,y),{steps:5});
    const finish=async()=>{await page.mouse.up();await clean();};
    const data=()=>path.getAttribute('d');
    await click('2D pattern');
    await page.getByLabel('Show measurements',{exact:true}).uncheck();
    await tool('Ruler');
    await begin(10,10);await move(40,50);
    const ruler=page.locator('[data-ruler]');
    assert.equal(await ruler.textContent(),'5 cm');
    await finish();
    await page.getByLabel('Display units').selectOption('mm');
    assert.equal(await ruler.textContent(),'50 mm');
    assert.ok(await page.locator('#undo').isDisabled());
    await tool('Shape a curve');
    assert.equal(await page.locator('[data-handle=bend]').count(),3);
    const initial=await data();
    await begin(75,0);await move(75,-20);
    assert.match(await data(),/Q75 -40 150 0/);
    await finish();
    assert.equal(await page.locator('[data-tangent]').count(),2);
    await tool('Move a node');
    await begin(75,-40);await move(90,-25);
    assert.match(await data(),/Q90 -25 150 0/);
    await finish();
    await begin(150,0);await move(140,10);await finish();
    assert.match(await data(),/Q90 -25 140 10/);
    await click('Undo');assert.match(await data(),/Q90 -25 150 0/);
    await click('Undo');await click('Undo');assert.equal(await data(),initial);
    await tool('Move piece');
    const position=()=>path.evaluate(p=>p.parentElement.getAttribute('transform'));
    await begin(35,35);await move(55,50);
    assert.equal(await position(),'translate(20 15)');
    await path.evaluate(p=>p.ownerSVGElement.dispatchEvent(new PointerEvent('pointercancel',{pointerId:1})));
    await finish();
    assert.equal(await position(),'translate(0 0)');
    assert.ok(await page.locator('#undo').isDisabled());
    await begin(35,35);await move(55,50);await finish();
    assert.equal(await position(),'translate(20 15)');
    await tool('Pencil');
    await begin(40,40);await move(120,40);await move(120,125);await move(40,125);await move(40,40);await finish();
    const outlines=page.locator('section path[data-piece]');
    assert.equal(await outlines.count(),2);
    assert.match(await outlines.last().getAttribute('d'),/^M.+C.+Z$/);
    await click('Undo');assert.equal(await outlines.count(),1);
    await click('Redo');await click('Apply to pattern');await page.reload();await clean();
    await click('2D pattern');
    assert.equal(await outlines.count(),2);
    assert.equal(await position(),'translate(20 15)');
  },'en-US'));

test('seasonal gallery imports one or all designs without replacing the current workshop',()=>workspace(
  async(page,click,clean)=>{
    await page.getByLabel('Display units').selectOption('in');
    await click('Project');
    assert.equal(await page.getByRole('button',{name:'Seasonal examples',exact:true}).count(),0);
    await click('Dashboard');
    assert.equal(await page.locator('.dashboard-actions').getByRole('button',{name:'Seasonal examples',exact:true}).count(),1);
    await click('Seasonal examples');
    const gallery=page.getByRole('dialog');
    await gallery.waitFor();
    assert.equal(await gallery.locator('.atelier-card').count(),37);
    assert.equal(await gallery.locator('h3').count(),8);
    const search=gallery.getByLabel('Search examples',{exact:true});
    await search.fill('beanie');
    assert.equal(await gallery.locator('.atelier-card:not([hidden])').count(),1);
    await search.fill('no matching design');
    assert.equal(await gallery.locator('h3:not([hidden])').count(),0);
    await gallery.getByText('No examples match your search.',{exact:true}).waitFor();
    await search.fill('');
    assert.equal(await gallery.locator('.atelier-card:not([hidden])').count(),37);
    await search.fill('Occasion collection');
    assert.equal(await gallery.locator('.atelier-card:not([hidden])').count(),8);
    await search.fill('');
    await gallery.getByRole('heading',{name:'Resort collection',exact:true}).waitFor();
    await gallery.locator('article').filter({hasText:'Sleeveless linen shell'}).getByRole('button',{name:'Open a copy'}).click();
    await clean();
    assert.equal(await page.getByLabel('Construction').inputValue(),'tshirt');
    assert.equal(await page.locator('section path[data-piece="front"]').count(),1);
    assert.equal(await page.locator('section path[data-piece="sleeve-pair"]').count(),0);
    await click('Undo');await click('Dashboard');
    await click('Seasonal examples');await click('Add all 37 projects');
    const cards=page.locator('.atelier-grid article');
    assert.equal(await cards.count(),38);
    const open=async name=>{
      await cards.filter({has:page.getByText(name,{exact:true})}).getByRole('button',{name:'Open project'}).click();
      await clean();
    };
    await open('Indigo jeans');
    await click('View pattern');await click('Apply to pattern');
    await page.reload();await clean();
    await click('View pattern');
    assert.equal(await page.locator('section path[data-piece="waistband"]').count(),1);
    assert.equal(await page.getByLabel('Display units').inputValue(),'in');
    await click('Workshop');await click('Projects');await open('Example');
    await click('View pattern');
    assert.equal(await page.locator('section path[data-piece="sample"]').count(),1);
  },'en-US'));

test('segment arrows: endpoints, labels, settings and unannotated manufacturing SVG',()=>workspace(
  async(page,click,clean,sample)=>{
    const arrows=page.locator('.measurements [data-segment] polyline');
    const labels=page.locator('.measurements text');
    const option=name=>page.getByLabel(name,{exact:true});
    const exportSvg=async()=>{
      const [file]=await Promise.all([page.waitForEvent('download'),click('SVG enrichi · mm')]);
      return readFile(await file.path(),'utf8');
    };
    await click('Projet');
    const spans=await arrows.evaluateAll(nodes=>nodes.map(node=>{
      const [a,b]=node.points,scale=node.ownerSVGElement.getCTM().a;
      const heads=['marker-start','marker-end'].every(key=>{
        const selector=node.getAttribute(key)?.slice(4,-1);
        return selector && node.ownerSVGElement.querySelector(selector)?.getAttribute('orient')==='auto-start-reverse';
      });
      return [Math.round((b.x-a.x)/scale),Math.round((b.y-a.y)/scale),heads];
    }));

    assert.deepEqual(spans,[[150,0,true],[0,250,true],[-150,0,true],[0,-250,true]]);
    assert.deepEqual(await labels.allTextContents(),['15 cm','25 cm','15 cm','25 cm']);
    const svg=await exportSvg();
    assert.doesNotMatch(svg,/marker-start|marker-end|measurement_display|class="measurements"/);
    await option('Dossier de fabrication').fill('Saisie en cours');
    await option('Largeur × hauteur').check();
    await option('Périmètre').check();
    await option('Marges de couture').check();
    assert.deepEqual(await labels.allTextContents(),['15 × 25 cm','P 80 cm','15 cm · M 1.5 cm',
      '25 cm · M 1.5 cm','15 cm · M 3 cm','25 cm · M 1.5 cm']);
    await option('Flèches par segment').uncheck();
    assert.equal(await arrows.count(),0);
    assert.ok((await labels.allTextContents()).includes('M 3 cm'));
    await option('Flèches par segment').check();
    await option('Unité des cotes').selectOption('in');
    assert.ok((await labels.allTextContents()).includes('5.91 po · M 1.18 po'));
    await option('Afficher les mesures').uncheck();
    assert.equal(await page.locator('.measurements').count(),0);
    assert.ok(await option('Flèches par segment').isDisabled());
    assert.equal(await option('Dossier de fabrication').inputValue(),'Saisie en cours');
    assert.ok(await page.locator('#undo').isDisabled());
    assert.equal(await exportSvg(),svg);
    await click('Appliquer au patron');
    const result=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    assert.deepEqual(result.pieces,sample.pieces);
    await page.reload();await clean();
    await click('Projet');
    assert.equal(await arrows.count(),0);
    await option('Afficher les mesures').check();
    assert.equal(await arrows.count(),4);
    assert.ok((await labels.allTextContents()).includes('P 31.5 po'));
  }
));

test('keyboard history shortcuts and measured mannequin fields preserve safe deletion',()=>workspace(
  async(page,click,clean)=>{
    const field=name=>page.getByLabel(name,{exact:true});
    await click('Project');
    await field('Garment').fill('Edited');
    await click('Update');
    await page.keyboard.press('Control+z');await clean();
    assert.equal(await field('Garment').inputValue(),'Example');
    await page.keyboard.press('Control+y');await clean();
    assert.equal(await field('Garment').inputValue(),'Edited');
    await page.keyboard.press('Control+s');await clean();
    const saved=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    assert.equal(saved.garment_name,'Edited');
    await click('Measurements');
    assert.ok(await field('Head circumference').count());
    assert.ok(await field('Crotch rise').count());
    assert.equal(await field('Data source: Head circumference').inputValue(),'estimated');
    assert.equal(await field('Data source: Waist').inputValue(),'imported');
    await field('Head circumference').fill('57');
    await click('Save measurements');
    await page.keyboard.press('Control+s');await clean();
    const measured=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    assert.equal(measured.studio.models[0].measurements.head,57);
    assert.equal(measured.studio.models[0].measurement_sources.head,'measured');
    await click('Duplicate');
    page.once('dialog',dialog=>dialog.accept());
    await click('Delete mannequin');
    assert.equal(await field('Assigned model').locator('option').count(),1);
  },'en-US'));

test('measurement cards and comparison preserve pending entries on narrow screens',()=>workspace(
  async(page,click,clean)=>{
    const field=name=>page.getByLabel(name,{exact:true});
    await page.setViewportSize({width:600,height:850});
    await click('Measurements');
    const cards=page.locator('.measure-card');
    assert.ok(await cards.count()>20);
    assert.equal(await page.locator('.measure-guide[open]').count(),await cards.count());
    assert.ok(await page.locator('.measure-workspace').evaluate(node=>node.scrollWidth<=node.clientWidth+1));
    const original=await field('Assigned model').inputValue();
    const baseline=Number(await field('Head circumference').inputValue());
    await click('Duplicate');
    await field('Find a measurement').fill('Head circumference');
    assert.equal(await cards.filter({visible:true}).count(),1);
    await field('Head circumference').fill(String(baseline+2));
    await field('Data source: Head circumference').selectOption('imported');
    const additional=field('Additional measurements · cm');
    await additional.fill('{"arm_length_left":56.25}');
    await click('Preview additional measurements');
    const extraCard=cards.filter({has:page.locator('summary',{hasText:'arm_length_left'})});
    assert.match(await extraCard.innerText(),/56\.25/);
    await field('Compare to').selectOption(original);
    assert.equal(await field('Find a measurement').inputValue(),'Head circumference');
    assert.equal(await field('Head circumference').inputValue(),String(baseline+2));
    assert.equal(await field('Data source: Head circumference').inputValue(),'imported');
    assert.equal(await cards.filter({has:field('Head circumference')}).locator('.measure-delta').innerText(),'Difference: -2 cm');
    assert.equal(await extraCard.locator('.measure-delta').innerText(),'Difference: —');
    await click('Client record');
    assert.equal(await page.locator(':focus').innerText(),'Client record');
    await click('Save measurements');
    await page.keyboard.press('Control+s');
    await clean();
    const {studio}=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    const model=studio.models.find(model=>model.id===studio.modelId);
    assert.equal(model.measurements.arm_length_left,56.25);
    assert.equal(model.measurements.head,baseline+2);
    assert.equal(model.measurement_sources.head,'imported');
  },'en-US'));

test('removing an additional measurement preserves the native pattern workflow',()=>workspace(
  async(page,click)=>{
    const additional=page.getByLabel('Additional measurements · cm',{exact:true});
    await click('Measurements');
    await additional.fill('{"arm_length_left":56}');
    await click('Save measurements');
    await additional.fill('{}');
    await click('Save measurements');
    await click('Apply to pattern');
    const {studio}=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    const profile=studio.models.find(model=>model.id===studio.modelId);
    assert.equal(Object.hasOwn(profile.measurements,'arm_length_left'),false);
    assert.equal(Object.hasOwn(profile.measurement_sources,'arm_length_left'),false);
  },'en-US'));

test('cutting summarizes the layout and lets a click select a placement without moving it',()=>workspace(
  async(page,click,clean)=>{
    const field=name=>page.getByLabel(name,{exact:true});
    const dirtyCount=()=>page.evaluate(()=>window.chrome.webview.commands.filter(cmd=>cmd==='studio-dirty').length);
    await click('Cutting');
    assert.ok(await page.getByRole('heading',{name:'No cutting layout yet'}).isVisible());
    assert.ok(await page.locator('.production-overview').getByRole('button',{name:'Optimize',exact:true}).isVisible());
    const workflow=page.getByRole('navigation',{name:'Cutting workflow',exact:true});
    assert.ok(await workflow.getByRole('button',{name:/Print or export/}).isDisabled());
    await workflow.getByRole('button',{name:/Verify and track/}).click();
    assert.equal(await page.locator(':focus').innerText(),'Cut progress');
    assert.ok(await page.getByText('Fabric restrictions',{exact:true}).evaluate(node=>node.parentElement.open));
    await field('Quantity per size').fill('2');
    await click('Optimize');
    const svg=page.locator('.cut-layout .cutting-viewport>svg');
    const pieces=svg.locator('g[data-layout-id]');
    const second=pieces.nth(1);
    await second.waitFor();
    assert.ok(await workflow.getByRole('button',{name:/Print or export/}).isEnabled());
    assert.equal(await pieces.count(),2);
    const id=await second.getAttribute('data-layout-id');
    const initial=await second.getAttribute('transform');
    const before=await dirtyCount();
    await second.locator('polygon').first().click();await clean();
    assert.equal(await field('Piece on layout').inputValue(),id);
    assert.equal(await svg.locator('g[data-selected]').getAttribute('data-layout-id'),id);
    assert.equal(await second.getAttribute('transform'),initial);
    assert.equal(await dirtyCount(),before,'Selecting a piece must not edit the project');

    await field('Piece on layout').selectOption({index:0});
    assert.equal(await pieces.first().getAttribute('data-selected'),'true');
    await field('Piece on layout').selectOption(id);
    await field('Lock position').check();
    await click('Move without overlap');
    assert.equal(await field('Piece on layout').inputValue(),id);
    assert.equal(await field('Lock position').isChecked(),true);
    assert.equal(await svg.locator('g[data-selected]').getAttribute('data-layout-id'),id);
    const width=Number((await svg.getAttribute('viewBox')).split(' ')[2]);
    await field('Display units').selectOption('mm');await clean();
    assert.equal(await page.locator('.cutting-metrics dt').filter({hasText:'Usable width in the layout'})
      .locator('+ dd').innerText(),`${Number(width.toFixed(3))} mm`);
    assert.match(await page.locator('.cutting-metrics dt').filter({hasText:'Estimated fabric length'})
      .locator('+ dd').innerText(),/^\d+\.\d{3} m$/);
  },'en-US'));

test('cutting zooms, marks persistent fabric defects, and requires a fresh printable layout',()=>workspace(
  async(page,click,clean)=>{
    const field=name=>page.getByLabel(name,{exact:true});
    await click('Cutting');
    await field('On fold').uncheck();
    await field('Left selvedge trim (cm)').fill('1');
    await field('Right selvedge trim (cm)').fill('2');
    await click('Save fabric restrictions');
    await click('Optimize');
    const svg=page.locator('.cutting-viewport>svg');
    await svg.waitFor();
    const initial=await svg.getAttribute('viewBox');
    await click('Zoom in');
    assert.ok(Number((await svg.getAttribute('viewBox')).split(' ')[2])<
      Number(initial.split(' ')[2]));
    await click('Fit layout');
    assert.equal(await svg.getAttribute('viewBox'),initial);
    const point=await svg.evaluate(node=>{
      const {width,height}=node.viewBox.baseVal;
      const screen=new DOMPoint(width-100,height/2).matrixTransform(node.getScreenCTM());
      return [screen.x,screen.y];
    });
    await click('Mark defect on layout');
    await page.mouse.click(...point);await clean();
    assert.match(await page.locator('.production-overview').innerText(),/Fabric restrictions changed/);
    assert.equal(await page.getByRole('button',{name:'Print cutting layout',exact:true}).isDisabled(),true);
    await click('Apply to pattern');
    let saved=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    assert.equal(saved.studio.cutConstraints.edgeTrim.left,10);
    assert.equal(saved.studio.cutConstraints.edgeTrim.right,20);
    assert.equal(saved.studio.cutConstraints.obstacles.length,1);
    await click('Optimize');
    await page.waitForFunction(()=>!document.querySelector('.production-overview')
      .innerText.includes('Fabric restrictions changed'));
    await clean();
    await click('Apply to pattern');
    saved=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    assert.equal(saved.studio.layout.trimLeft,10);
    assert.equal(saved.studio.layout.trimRight,20);
    assert.equal(saved.studio.layout.obstacles.length,1);
    assert.equal(saved.studio.layout.constraintKey,JSON.stringify(saved.studio.cutConstraints));
    await click('Print cutting layout');
    assert.ok(await page.locator('.print-sheets svg rect[fill="#ef4444"]').count()>0);
    await click('Close print preview');
    await clean();
  },'en-US'));

test('production cutting splits a size quantity over two rolls and records both stock issues',()=>workspace(
  async(page,click,clean)=>{
    const field=name=>page.getByLabel(name,{exact:true});
    const read=()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    await click('Dashboard');await click('Production launch');
    await field('Assigned to').fill('Nora');
    await click('Save production launch');
    await field('Colorway').fill('Black');
    await field('Size source').selectOption('base');
    await field('Quantity · Base pattern').fill('2');
    await click('Save production lot');
    await click('Dashboard');await click('View launch');
    await click('Approve prototype');await click('Stock overview');
    for(const name of ['Roll A','Roll B']) {
      await field('Linked fabric').selectOption('sample');
      await field('Item').fill(name);
      await field('Usable roll width (cm)').first().fill('150');
      await field('Opening stock').fill('10');
      await click('Add to inventory');
    }
    await click('Cutting');await click('Split this lot across rolls');
    await field('Quantity · Base pattern · roll 1').fill('1');
    await field('Quantity · Base pattern · roll 2').fill('1');
    await click('Optimize split plan');
    await page.getByRole('button',{name:'Use this split plan',exact:true}).waitFor();
    await click('Use this split plan');await click('Reserve estimated length');await click('Apply to pattern');
    let project=await read(),owner=project.studio.workshop.projects.find(item=>item.id===project.studio.workshop.activeId);
    let lot=owner.launch.lots[0];
    assert.equal(lot.plan.allocations.length,2);
    assert.equal(lot.reservation.allocations.length,2);
    for(const [index,allocation] of lot.plan.allocations.entries()) {
      const taken=field('Length taken (m)').nth(index);
      const cut=await taken.inputValue();
      await taken.fill(cut);
      await field('Reusable offcuts (m)').nth(index).fill('.001');
    }
    await click('Save actual cutting usage');await click('Apply to pattern');
    await click('Record production stock issue');await click('Apply to pattern');
    project=await read();owner=project.studio.workshop.projects.find(item=>item.id===project.studio.workshop.activeId);
    lot=owner.launch.lots[0];
    assert.equal(lot.actual.issued,true);
    assert.equal(lot.actual.allocations.length,2);
    assert.equal(project.studio.workshop.stock.filter(item=>item.fabricId==='sample')
      .filter(item=>item.moves.some(move=>move.delta<0)).length,2);
    await clean();
  },'en-US'));

test('cut layout supports constrained 90-degree rotation and drag with overlap validation',()=>workspace(
  async(page,click,clean)=>{
    const field=name=>page.getByLabel(name,{exact:true});
    await click('Cutting');
    const preparation=page.locator('.cut-preparation');
    assert.ok(await preparation.evaluate(panel=>panel.open));
    assert.equal(await preparation.locator('table tr:not(:first-child)').count(),1);
    assert.match(await preparation.innerText(),/No active cutting layout/);
    await page.getByLabel('Rotations',{exact:true}).selectOption('quarter');
    await click('Optimize');
    const piece=page.locator('.cut-layout svg g[data-layout-id]').first();
    await piece.waitFor();
    const angle=await piece.getAttribute('data-angle');
    await click('Rotate selected piece 90°');
    await page.waitForFunction(previous=>{
      const current=document.querySelector('.cut-layout svg g[data-layout-id]');
      return current&&Number(current.dataset.angle)!==Number(previous);
    },angle);
    await clean();
    const moved=page.locator('.cut-layout svg g[data-layout-id]').first();
    assert.equal(await moved.getAttribute('data-movable'),'');
    await moved.scrollIntoViewIfNeeded();
    const before=await moved.getAttribute('transform');
    const bounds=await moved.boundingBox();
    await page.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2);
    await page.mouse.down();await page.mouse.move(bounds.x+bounds.width/2+12,bounds.y+bounds.height/2+8);
    await page.mouse.up();await clean();
    const after=await page.locator('.cut-layout svg g[data-layout-id]').first().getAttribute('transform');
    assert.notEqual(after,before);
    const prepSummary=preparation.locator('summary');
    if(!(await prepSummary.evaluate(node=>node.parentElement.open)))await prepSummary.click();
    await page.getByLabel('Cutting instructions reviewed for every size',{exact:true}).check();
    await page.waitForFunction(()=>document.querySelector('.cut-preparation input[type=checkbox]')?.checked);
    const reversePiece=page.locator('.cut-layout svg g[data-layout-id]').first();
    await reversePiece.scrollIntoViewIfNeeded();
    const reverse=await reversePiece.boundingBox();
    await page.mouse.move(reverse.x+reverse.width/2,reverse.y+reverse.height/2);
    await page.mouse.down();await page.mouse.move(reverse.x+reverse.width/2-12,reverse.y+reverse.height/2-8);
    await page.mouse.up();await clean();
    if(!(await prepSummary.evaluate(node=>node.parentElement.open)))await prepSummary.click();
    assert.equal(await page.getByLabel('Cutting instructions reviewed for every size',{exact:true}).isChecked(),false);
    await page.getByLabel('Cutting instructions reviewed for every size',{exact:true}).check();
    await page.waitForFunction(()=>document.querySelector('.cut-preparation input[type=checkbox]')?.checked);
    if(!(await prepSummary.evaluate(node=>node.parentElement.open)))await prepSummary.click();
    await click('Print cut preparation');
    assert.match(await page.locator('.cut-preparation-print').innerText(),/Example.*Sample|Sample.*Example/s);
    assert.match(await page.locator('.cut-preparation-print').innerText(),/Done/);
    await click('Close document');
    const progress=page.locator('.cut-progress');
    const progressRow=progress.locator('tbody tr').first();
    assert.equal(await progress.locator('tbody tr').count(),1);
    await progressRow.locator('input[type=number]').nth(0).fill('1');
    await progressRow.locator('input[type=number]').nth(1).fill('1');
    await progressRow.locator('input[type=text]').fill('Fabric flaw');
    await click('Save cut progress');
    assert.match(await page.locator('.cut-progress-summary').innerText(),/Cutting incomplete/);
    await progressRow.locator('input[type=number]').nth(0).fill('2');
    await click('Save cut progress');
    assert.match(await page.locator('.cut-progress-summary').innerText(),/Ready for assembly/);
    await click('Print cut progress');
    assert.match(await page.locator('.cut-progress-print').innerText(),/Fabric flaw/);
    assert.match(await page.locator('.cut-progress-print').innerText(),/Ready for assembly/);
    await click('Close document');
    await page.getByLabel('Only recut lots',{exact:true}).check();
    await click('Print cut labels');
    assert.equal(await page.locator('.cut-labels-print .cut-label').count(),1);
    assert.match(await page.locator('.cut-labels-print').innerText(),/Recut · 1/);
    assert.match(await page.locator('.cut-labels-print').innerText(),/Sample/);
    await click('Close document');
    await click('Apply to pattern');
    const saved=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    assert.ok(saved.studio.layout.placements[0].angle!==Number(angle));
    assert.equal(saved.studio.tech.cutPreparation.checked.instructions,true);
    const cutProgress=Object.values(saved.studio.tech.cutProgress.items)[0];
    assert.deepEqual(cutProgress,{cut:2,recut:1,note:'Fabric flaw'});
    await click('Print cutting layout');
    const sheets=page.locator('.print-sheets .print-sheet');
    const initial=await sheets.count();
    assert.ok(initial>0);
    assert.equal(await field('Scale (%)').isDisabled(),true);
    await field('50 × 50 mm test page').check();await clean();
    assert.equal(await sheets.count(),initial+1);
    await click('Close print preview');
  },'en-US'));

test('project cards select pieces and keep measurement and exchange options visible',()=>workspace(
  async(page,click)=>{
    await page.setViewportSize({width:600,height:850});
    await click('2D pattern');
    await click('Measurement options');
    await click('Project');
    const workspace=page.locator('.project-workspace');
    assert.ok(await page.getByLabel('Dimension units',{exact:true}).isVisible());
    assert.ok(await workspace.evaluate(node=>node.scrollWidth<=node.clientWidth+1));
    const piece=workspace.locator('.project-piece-card');
    await piece.press('Enter');
    assert.equal(await piece.getAttribute('aria-pressed'),'true');
    assert.equal(await workspace.locator('path[data-piece="sample"]').getAttribute('data-selected'),'true');
    assert.ok(await workspace.locator('.segment-list td').first().isVisible());
    await click('Cutting, projection and industrial exchange');
    assert.equal(await page.locator(':focus').innerText(),'Cutting, projection and industrial exchange');
    for(const label of ['Layered SVG','Export HP-GL / PLT','Export DXF'])
      assert.ok(await workspace.getByRole('button',{name:label,exact:true}).isVisible());
    await workspace.getByRole('button',{name:'Open calibrated projector'}).click();
    const projector=page.locator('.projector-overlay');
    assert.ok(await projector.isVisible());
    assert.equal(await page.getByLabel('Measured test line (mm)').inputValue(),'100');
    await page.getByLabel('Measured test line (mm)').fill('103');
    assert.match(await projector.locator('.projector-pattern').getAttribute('width'),/mm$/);
    await page.keyboard.press('Escape');
    assert.equal(await projector.count(),0);
    await page.getByLabel('Tissu · visible',{exact:true}).uncheck();
    await click('Save layers');
    assert.ok(await piece.isDisabled());
    assert.equal(await workspace.locator('path[data-piece]').count(),0);
    assert.ok(await workspace.getByText('No visible pattern pieces',{exact:true}).isVisible());
  },'en-US'));

test('generic SVG closed outlines can be previewed and imported as editable pattern pieces',()=>workspace(
  async(page,click,clean)=>{
    await click('Project');
    await page.getByLabel('Import DXF / SVG / PLT').setInputFiles({
      name:'generic.svg',mimeType:'image/svg+xml',
      buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="80mm" viewBox="0 0 100 80"><path id="Front" d="M10 10 H60 V70 H10 Z" fill="none" stroke="black"/><path d="M70 10 L90 10 L90 30 Z"/><path d="M5 5 L20 5 Z M30 30 L40 30 Z"/></svg>')
    });
    await clean();
    const preview=page.locator('.import-preview');
    assert.match(await preview.innerText(),/Generic SVG/);
    assert.match(await preview.innerText(),/1 open or compound path/);
    assert.equal(await preview.locator('svg path[data-piece]').count(),2);
    assert.match(await preview.innerText(),/Front/);
    await preview.getByRole('button',{name:'Replace with imported pattern'}).click();
    await clean();
    assert.equal(await page.locator('section svg > g[data-layer] path[data-piece]').count(),2);
    assert.ok(await page.locator('section svg > g[data-layer] path[data-piece]').first().evaluate(path=>
      path.getAttribute('d').includes('50')&&path.getAttribute('d').includes('60')));
  },'en-US'));

test('client quotation prints only the client-facing price and quote details',()=>workspace(
  async(page,click,clean)=>{
    const field=name=>page.getByLabel(name,{exact:true});
    await click('Tech pack');
    await field('Customer name').fill('Acme Atelier');
    await field('Quote quantity').fill('4');
    await field('Offered unit price').fill('42.50');
    await field('Quote currency').selectOption('EUR');
    await field('Quote notes').fill('Delivery date to be confirmed.');
    await click('Create client quote PDF');await clean();
    const quote=page.locator('.print-report.client-quote');
    assert.match(await quote.innerText(),/Acme Atelier/);
    assert.match(await quote.innerText(),/170\.00 EUR/);
    assert.match(await quote.innerText(),/Delivery date to be confirmed/);
    assert.doesNotMatch(await quote.innerText(),/Hourly labor rate|Markup|Direct cost/);
    await quote.getByRole('button',{name:'Close document'}).click();
    assert.equal(await quote.count(),0);
  },'en-US'));

test('recorded cutting remnants can be measured into inventory and selected as narrow rolls',()=>workspace(
  async(page,click,clean)=>{
    await click('Save project');
    const project=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    const workshop=project.studio.workshop,fabric=project.studio.fabrics[0],owner=workshop.projects[0];
    workshop.stock.push({id:'source-roll',name:'Jersey roll',location:'A1',unit:'m',fabricId:fabric.id,
      rollWidth:fabric.width,minimum:0,moves:[{delta:2,projectId:'',note:'Opening',at:new Date().toISOString()}]});
    owner.launch={stage:'cut',due:'',assignee:'',lots:[{id:'lot-offcut',color:'Blue',fabricId:fabric.id,
      chart:null,sizes:[{size:null,quantity:1}],actual:{rollId:'source-roll',used:1,remnant:.2,note:'',
        issued:false}}]};
    await page.evaluate(value=>sessionStorage.setItem('project',JSON.stringify(value)),project);
    await page.reload();await clean();await click('Cutting');
    await click('Record production stock issue');await clean();
    await page.getByLabel('Offcut name',{exact:true}).fill('Jersey scrap 1');
    await page.getByLabel(/Offcut width/).fill('20');
    await click('Register offcut in inventory');
    await click('Save project');
    const offcutRoll=page.getByLabel('Compare roll: Jersey scrap 1 · Reusable offcut',{exact:true});
    assert.ok(await offcutRoll.isVisible());
    await offcutRoll.check();
    const saved=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    const active=saved.studio.workshop.projects.find(item=>item.id===saved.studio.workshop.activeId);
    const offcut=saved.studio.workshop.stock.find(item=>item.name==='Jersey scrap 1');
    assert.ok(offcut,JSON.stringify({stock:saved.studio.workshop.stock,actual:active.launch.lots[0].actual}));
    assert.equal(offcut.offcut,true);
    assert.equal(offcut.rollWidth,200);
    assert.equal(offcut.moves[0].delta,.2);
    assert.equal(active.launch.lots[0].actual.offcuts[0].stockId,offcut.id);
    await click('Workshop');await click('Inventory');
    assert.ok(await page.locator('.stock-offcut-badge').getByText('Reusable offcut',{exact:true}).isVisible());
  },'en-US'));

test('project layers are editable and the sketch eraser removes a selected stroke',()=>workspace(
  async(page,click,clean)=>{
    const field=name=>page.getByLabel(name,{exact:true});
    await click('Project');
    await field('Layer name').fill('Shell');
    await field('Color').fill('#cc3366');
    await click('Save layers');
    await page.keyboard.press('Control+s');await clean();
    const saved=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    assert.equal(saved.layers[0].name,'Shell');
    assert.equal(saved.layers[0].color,'#cc3366');
    await click('Styling');
    await click('Add sketch layer');
    await page.keyboard.press('Control+s');await clean();
    const project=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    const layerId=project.studio.sketch.layers[1].id;
    const toolbar=page.getByRole('group',{name:'Sketch tools',exact:true});
    assert.equal(await toolbar.getByLabel('Drawing layer').inputValue(),layerId);
    const drawing=page.locator('svg.croquis');
    const screen=async(x,y)=>drawing.evaluate((svg,[x,y])=>{
      const point=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());return [point.x,point.y];
    },[x,y]);
    await click('Pencil');
    await click('Ink');
    const swatch=page.locator('.sketch-ink-panel .palette-grid button').nth(1);
    assert.ok(await swatch.isVisible());
    const inkColor=await swatch.getAttribute('data-hex');
    await swatch.click();
    const thick=toolbar.getByRole('button',{name:'Stroke width: 4',exact:true});
    await thick.click();
    assert.equal(await thick.getAttribute('aria-pressed'),'true');
    assert.equal(await toolbar.getByRole('spinbutton',{name:'Stroke width',exact:true}).inputValue(),'4');
    let [x,y]=await screen(180,180);await page.mouse.move(x,y);await page.mouse.down();
    [x,y]=await screen(360,320);await page.mouse.move(x,y);await page.mouse.up();
    assert.equal(await drawing.locator('polyline').count(),1);
    assert.equal(await drawing.locator('polyline').getAttribute('stroke-width'),'4');
    assert.equal(await drawing.locator('polyline').getAttribute('stroke'),inkColor);
    const secondLayer=()=>page.locator('aside .sketch-layer').nth(1).getByLabel('Layer visible');
    await secondLayer().uncheck();await click('Save sketch layers');
    assert.equal(await drawing.locator(`[data-sketch-layer="${layerId}"]`).getAttribute('display'),'none');
    await secondLayer().check();await click('Save sketch layers');
    assert.equal(await toolbar.getByLabel('Drawing layer').inputValue(),layerId);
    assert.equal(await toolbar.getByRole('spinbutton',{name:'Stroke width',exact:true}).inputValue(),'4');
    await click('Eraser');
    assert.equal(await toolbar.getByRole('button',{name:'Eraser',exact:true}).getAttribute('aria-pressed'),'true');
    [x,y]=await screen(270,250);await page.mouse.click(x,y);
    await clean();
    assert.equal(await page.locator('svg.croquis polyline').count(),0);
    assert.equal(await toolbar.getByRole('button',{name:'Eraser',exact:true}).getAttribute('aria-pressed'),'true');
  },'en-US'));

test('unit changes preserve pending measurements, mathematical dimensions and exact seam and fabric lengths',()=>workspace(
  async(page,click)=>{
    const field=name=>page.getByLabel(name,{exact:true});
    await click('Mensurations');await field('Unité').selectOption('in');
    await field('Nom').fill('Mesures en attente');
    await field('Taille').fill('30');
    await field('Mesures supplémentaires · in').fill('{"arm_length_left":22.3}');
    await field('Unité').selectOption('mm');
    assert.equal(await field('Taille').inputValue(),'762');
    assert.ok(Math.abs(JSON.parse(await field('Mesures supplémentaires · mm').inputValue()).arm_length_left-566.42)<1e-8);
    await field('Unité').selectOption('in');await click('Enregistrer les mensurations');
    await click('Patron 2D');await field('Construction').selectOption('skirt');
    await field('Mode de création').selectOption('script');
    await field('Programme de construction').fill('{"parameters":{"ease":"0"}}');
    await field('Longueur (in)').fill('24.5');
    await field('Unité des cotes').selectOption('mm');
    assert.equal(await field('Longueur (mm)').inputValue(),'622.3');
    assert.equal(await field('Construction').inputValue(),'skirt');
    assert.equal(await field('Programme de construction').inputValue(),'{"parameters":{"ease":"0"}}');
    await click('Générer le patron');
    await field('Unité des cotes').selectOption('in');
    await field('Valeur (in)').fill('0.5');await click('Appliquer la marge');
    await click('Matières');await field('Laize (in)').fill('60');await click('Modifier');
    await click('Imprimer');await field('Marge papier (in)').fill('0.5');await field('Marge papier (in)').press('Tab');
    assert.equal(await page.locator('.print-sheet.current clipPath rect').getAttribute('x'),'12.7');
    await click('Fermer l’impression');await click('Appliquer au patron');
    const doc=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    assert.equal(doc.studio.models[0].name,'Mesures en attente');
    assert.equal(doc.ease,'fitted');
    assert.equal(doc.studio.models[0].measurements.waist,76.2);
    assert.ok(Math.abs(doc.studio.models[0].measurements.arm_length_left-56.642)<1e-8);
    assert.equal(doc.studio.design.kind,'skirt');
    assert.equal(doc.studio.resolved.length,622.3);
    assert.equal(doc.pieces[0].seams[0].millimeters,12.7);
    assert.equal(doc.pieces[0].seams[1].millimeters,15);
    assert.equal(doc.studio.fabrics[0].width,1524);
    assert.equal(doc.studio.fabrics[0].thickness,.5);
  }
));

test('switching grading charts never presents the last chart’s results or rules under the new size labels',()=>workspace(
  async(page,click)=>{
    const field=name=>page.getByLabel(name,{exact:true});
    await click('Tailles');
    const catalog=field('Référentiels, définitions et conversions · JSON');
    const db=JSON.parse(await catalog.inputValue()),base=db.standards[0];
    db.standards.push({...base,id:'other',name:'Autre atelier',version:'2',status:'custom',unit:'in',
      primary:['waist'],definitions:['bust','waist'].map(key=>base.definitions.find(d=>d.key===key)),
      rows:[{label:'X',body:{bust:38,waist:36}}]});
    await catalog.fill(JSON.stringify(db));await click('Valider et remplacer le catalogue');
    await click('Patron 2D');await field('Construction').selectOption('skirt');await click('Générer le patron');
    await click('Gradation');
    assert.ok(await page.getByRole('heading',{name:'Aucune taille gradée pour l’instant'}).isVisible());
    assert.ok(await page.getByRole('button',{name:'Superposer les tailles cochées',exact:true}).isEnabled());
    await click('Tout décocher');
    assert.equal(await page.locator('.grading-size-choices input:checked').count(),0);
    await click('Tout cocher');
    assert.equal(await page.locator('.grading-size-choices input:checked').count(),2);
    await click('Ajouter une règle de point');
    const rule=page.locator('.point-offset-row').first();
    const anchor=page.locator('.grading-anchor-map .grading-anchor-point').nth(1);
    await anchor.press('Enter');
    assert.ok(await anchor.evaluate(node=>document.activeElement===node));
    assert.equal(await rule.getByLabel('Index du point').inputValue(),
      String(Number((await anchor.getAttribute('aria-label')).split(' ').at(-1))-1));
    assert.equal(await page.locator('.grading-anchor-map .grading-anchor-point[data-selected=true]').count(),1);
    await rule.getByLabel('Décalage horizontal (mm)').fill('2');
    await rule.getByLabel('Libellé de taille').fill('X');
    await click('Superposer les tailles');
    const waist=page.locator('section tr').filter({hasText:'Corps · Taille'});
    await waist.first().waitFor();
    assert.equal(await waist.locator('td').nth(1).innerText(),'75');
    const isolate=page.locator('.grading-result-cards button').filter({has:page.getByText('X',{exact:true})});
    await isolate.click();
    assert.equal(await isolate.getAttribute('aria-pressed'),'true');
    assert.equal(await field('Isoler une taille').inputValue(),'X');
    assert.equal(await page.locator('[data-size="Y"]:visible').count(),0);
    await field('Barème').selectOption('other');
    assert.equal(await waist.count(),0);
    assert.equal(await field('Isoler une taille').count(),0);
    assert.equal(await page.locator('.point-offset-row').count(),0);
    const dimensions=page.locator('details.tool-group').filter({has:page.getByText('Dimensions indépendantes',{exact:true})});
    assert.equal(await dimensions.locator('input[type="checkbox"]:checked').count(),2);
    await field('Poitrine').uncheck();
    await click('Superposer les tailles');
    assert.equal(await waist.locator('td').nth(1).innerText(),'91.44');
    await click('Appliquer au patron');
    const {studio}=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    assert.deepEqual(studio.grade.dims,['waist']);
  }
));

test('fitting appointments are browsable in a localized monthly calendar',()=>workspace(
  async(page,click)=>{
    const field=name=>page.getByLabel(name,{exact:true});
    await click('Measurements');
    await field('Start').fill('2031-06-15T10:00');
    await field('End').fill('2031-06-15T11:00');
    await click('Schedule fitting');
    const calendar=page.locator('.fitting-calendar');
    await calendar.waitFor();
    assert.match(await calendar.locator('h3').innerText(),/June 2031/);
    assert.equal(await calendar.getByRole('gridcell').count(),42);
    assert.match(await calendar.locator('.fitting-calendar-event').innerText(),/10:00–11:00/);
    await calendar.getByRole('button',{name:'Next',exact:true}).click();
    assert.match(await calendar.locator('h3').innerText(),/July 2031/);
    assert.equal(await calendar.locator('.fitting-calendar-event').count(),0);
    await calendar.getByRole('button',{name:'Previous',exact:true}).click();
    assert.equal(await calendar.locator('.fitting-calendar-event').count(),1);
    await click('Dashboard');
    assert.equal(await page.locator('.dashboard-agenda time').getAttribute('datetime'),'2031-06-15T10:00');
    await click('View fitting calendar');
    assert.ok(await calendar.evaluate(node=>document.activeElement===node));
  },'en-US'
));

test('formula builder exposes pivoted piece rotation with a live preview',()=>workspace(
  async(page,click)=>{
    await click('2D pattern');
    await page.getByLabel('Design mode',{exact:true}).selectOption('script');
    const before=await page.locator('.draft-preview svg path').first().getAttribute('d');
    await page.getByLabel('Piece to rotate',{exact:true}).selectOption('sample');
    await page.getByLabel('Rotation around pivot (°)',{exact:true}).fill('37');
    await page.getByLabel(/Pivot X/).fill('0');
    await page.getByLabel(/Pivot Y/).fill('0');
    await click('Add pivoted rotation');
    const operation=JSON.parse(await page.getByLabel('Drafting program',{exact:true}).inputValue()).operations.at(-1);
    assert.deepEqual(operation,{piece:'sample',kind:'rotate',degrees:37,pivot:[0,0]});
    assert.notEqual(await page.locator('.draft-preview svg path').first().getAttribute('d'),before);
  },'en-US'
));

test('workshop block templates round-trip through validated JSON',()=>workspace(
  async(page,click,clean)=>{
    await click('2D pattern');
    await page.getByLabel('Block name',{exact:true}).fill('Reusable sample');
    await click('Save current pattern as a block');
    const [file]=await Promise.all([page.waitForEvent('download'),click('Export block template')]);
    const template=JSON.parse(await readFile(await file.path(),'utf8'));
    assert.equal(template.format,'PatternStudioBlock');
    assert.equal(template.version,1);
    template.name='Imported sample';
    await page.getByLabel('Import block template',{exact:true}).setInputFiles({
      name:'imported.patternblock.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(template))
    });
    await page.waitForFunction(()=>[...document.querySelector('[aria-label="Template"]').options]
      .some(option=>option.textContent==='Imported sample'));
    assert.equal(await page.getByLabel('Template',{exact:true}).locator('option')
      .filter({hasText:'Imported sample'}).count(),1);
    await clean();
  },'en-US'
));

test('native seam edits survive formula grading and evaluated templates expose no scripts or notch formulas',()=>workspace(
  async(page,click,clean)=>{
    const field=name=>page.getByLabel(name,{exact:true});
    const read=()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    await click('Patron 2D');await field('Construction').selectOption('skirt');
    await field('Mode de création').selectOption('script');
    await field('Programme de construction').fill(JSON.stringify({variables:{privateDepth:9},parameters:{length:'back_length * 1.6'}}));
    await click('Générer le patron');
    await field('Profondeur').fill('min(privateDepth, seam / 3)');await click('Placer le cran');
    await click('Gradation');await click('Superposer les tailles');await click('Appliquer au patron');
    await page.evaluate(()=>window.chrome.webview.receive({data:{project:JSON.parse(sessionStorage.getItem('project')),
      selectedIndex:0,start:'seam',target:{index:0,millimeters:21}}}));
    await clean();
    assert.deepEqual((await read()).studio.markings.find(m=>m.kind==='notch').points[1],[105,7]);
    await page.evaluate(()=>{
      const doc=JSON.parse(sessionStorage.getItem('project'));
      doc.pieces[0].seams[0].millimeters=24;
      sessionStorage.setItem('project',JSON.stringify(doc));
    });
    await page.reload();await clean();await click('Appliquer au patron');
    const current=await read();
    assert.deepEqual(current.studio.markings.find(m=>m.kind==='notch').points[1],[105,8]);
    assert.equal(current.studio.design.kind,'skirt');
    await click('Mensurations');await field('Longueur dos').fill('42');await click('Enregistrer les mensurations');
    await click('Patron 2D');
    const props=field('Inspecteur · points en mm, L, Q, C, Z, coutures et ourlets');
    const item=JSON.parse(await props.inputValue());item.name='Devant modifié';
    await props.fill(JSON.stringify(item));await click('Appliquer les propriétés');
    await click('Patron 2D');
    await field('Nom de la base').fill('Sans formule');
    await field('Interdire les exports de l’atelier').check();
    await click('Mémoriser le patron actif');await click('Appliquer au patron');
    const regenerated=await read();
    assert.equal(regenerated.studio.design.kind,'skirt');
    assert.equal(regenerated.pieces[0].name,'Devant modifié');
    assert.equal(regenerated.studio.resolved.length,672);
    assert.equal(regenerated.pieces[0].seams[0].millimeters,24);
    assert.equal(regenerated.studio.markings.filter(m=>m.kind==='notch').length,1);
    const block=regenerated.studio.workshop.blocks[0];
    assert.doesNotMatch(JSON.stringify(block),/privateDepth|back_length \*|"spec"|"script"/);
    await click('Gradation');await field('Isoler une taille').selectOption('X');
    await click('Créer le projet de cette taille');await click('Appliquer au patron');
    const graded=await read();
    assert.deepEqual(graded.studio.markings.find(m=>m.kind==='notch').points[1],[98.75,8]);
    assert.equal(graded.studio.markings.find(m=>m.kind==='notch').spec,undefined);
    await click('Charger le gabarit');
    assert.ok(await page.locator('#print').isDisabled());
    await click('Générer le patron');await click('Appliquer au patron');await page.reload();await clean();
    assert.ok(await page.locator('#print').isDisabled());
    await click('Projet');
    assert.ok(await page.getByRole('button',{name:'SVG enrichi · mm'}).isDisabled());
  }
));

test('true-size, selected pieces and miniature pages keep physical calibration in Edge PDFs',()=>workspace(
  async(page,click,clean,sample)=>{
    const marked=structuredClone(sample);
    marked.pieces[0].notches=[{position:[0,100],type:'v',label:'Match'}];
    await page.evaluate(({project,estimates})=>window.chrome.webview.receive({data:{project,estimates}}),
      {project:marked,estimates});
    await click('Projet');
    const field=label=>page.locator('.print-view').getByLabel(label,{exact:true});
    const notes=page.getByLabel('Dossier de fabrication',{exact:true});
    await notes.fill('En cours');await click('Imprimer');
    const preflight=page.locator('.print-preflight');
    assert.match(await preflight.innerText(),/50 × 50 mm/);
    assert.equal(await field('Papier').inputValue(),'Letter');
    assert.equal(await page.locator('.print-sheet svg').first().getAttribute('viewBox'),'0 0 215.9 279.4');
    await field('Papier').selectOption('A3');
    await field('Nom du profil').fill('Browser test profile');
    await click('Enregistrer le profil');
    const printProfile=field('Profil d’impression');
    assert.equal(await printProfile.inputValue(),'saved:Browser test profile');
    await field('Papier').selectOption('Letter');
    await printProfile.selectOption('saved:Browser test profile');
    assert.equal(await field('Papier').inputValue(),'A3');
    await click('Supprimer le profil');
    assert.equal(await printProfile.inputValue(),'letter');
    await field('Papier').selectOption('Letter');
    assert.equal(await page.locator('.print-sheet circle').count(),0);
    const notch=page.locator('.print-sheet polyline[data-type="notch"]');
    assert.ok(await notch.count());
    assert.equal(await notch.first().getAttribute('points'),'-2,100 0,103 2,100');
    await field('Imprimer').selectOption('checked');await click('Tout décocher');
    assert.equal(await page.getByRole('button',{name:'Imprimer / PDF'}).isDisabled(),true);
    await field('Sample').check();await field('Page test de 50 × 50 mm').check();
    for(const [paper,scale,count] of [['A4',100,3],['Letter',100,3],['A4',25,2],['Plot36',100,2]]) {
      await field('Papier').selectOption(paper);
      await field('Échelle (%)').fill(String(scale));await field('Échelle (%)').press('Tab');
      await page.emulateMedia({media:'print'});
      const mm=await page.locator('.print-sheet svg rect').first().evaluate(r=>r.getBoundingClientRect().width*25.4/96);
      assert.ok(Math.abs(mm-50)<.01,`${paper}: ${mm} mm`);
      const pdf=await page.pdf({preferCSSPageSize:true});
      assert.equal(pdf.toString('latin1').match(/\/Type \/Page\b/g).length,count);
      await page.emulateMedia({media:'screen'});
    }
    await field('Sortie').selectOption('projection');
    assert.ok(await field('Échelle (%)').isDisabled());
    assert.equal(await page.locator('.print-view .measurements').count(),0);
    await click('Fermer l’impression');assert.equal(await notes.inputValue(),'En cours');
    const distant={...sample.pieces[0],id:'distant',name:'Distant',position:[900,0]};
    await page.evaluate(project=>sessionStorage.setItem('project',JSON.stringify(project)),
      {...sample,pieces:[...sample.pieces,distant]});
    await page.reload();await clean();await click('Imprimer');
    const sheets=page.locator('.print-sheet');
    const full=await sheets.count();
    await field('Ignorer les feuilles vides').check();
    const compact=await sheets.count();
    assert.ok(compact>1&&compact<full);
    assert.equal(await sheets.locator('svg').count(),1,'only the current sheet has full artwork on screen');
    await page.emulateMedia({media:'print'});
    const tiled=await page.pdf({preferCSSPageSize:true});
    assert.equal(tiled.toString('latin1').match(/\/Type \/Page\b/g).length,compact);
  }
));

test('workshop: projects, tasks, stock, collection boards and client data survive apply',()=>workspace(
  async(page,click,clean)=>{
    const field=name=>page.getByLabel(name,{exact:true});
    await click('Projet');
    const image={name:'bleu.png',mimeType:'image/png',buffer:await page.locator('.project-panel > svg:not(.icon)').screenshot()};
    await click('Gestion d’atelier');await click('Collections');
    const sections=page.getByRole('group',{name:'Sections de l’atelier',exact:true});
    assert.equal(await sections.getByRole('button',{name:'Collections',exact:true}).getAttribute('aria-current'),'page');
    await field('Nom de la collection').fill('Été');await field('Saison').fill('Été 2026');
    await click('Créer la collection');
    await click('Moodboard · 0');await field('Titre de la carte').fill('Plage');await click('Ajouter une note');
    await click('Ajouter une couleur');await click('Avancer · #1d4ed8');
    assert.equal(await page.locator('.inspirations strong').first().innerText(),'#1d4ed8');
    await field('Ajouter une image').setInputFiles(image);
    await page.locator('.inspirations img').waitFor();
    await click('Projets');
    await field('Nom du projet').fill('Échantillon');await field('Patron de départ').selectOption('skirt');
    await page.locator('aside').getByLabel('Collection',{exact:true}).selectOption({label:'Été'});
    await click('Créer le projet');
    await click('Collections');await click('Créer le catalogue de la collection');
    await page.getByRole('dialog',{name:'Configurer le catalogue de la collection'})
      .getByRole('button',{name:'Générer le catalogue'}).click();await clean();
    assert.match(await page.locator('.collection-catalog').innerText(),/Été/);
    assert.match(await page.locator('.collection-catalog').innerText(),/Échantillon/);
    assert.ok(await page.locator('.catalog-product svg path').count()>0);
    assert.equal(await page.locator('.catalog-inspiration img').count(),1);
    await click('Fermer le document');
    await click('Planning de production');await field('Tâche').fill('Bâtir');await click('Ajouter la tâche');
    await field('État').selectOption('doing');
    assert.match(await page.locator('.doing').innerText(),/Bâtir/);
    await field('Tâche').fill('Coudre');
    await page.locator('.task-prerequisites input[type=checkbox]').first().check();
    await click('Ajouter la tâche');
    assert.match(await page.locator('.task-lanes').innerText(),/Bloquée par : Bâtir/);
    const prepare=page.locator('.task-lane.doing article').filter({hasText:'Bâtir'});
    await prepare.getByLabel('État',{exact:true}).selectOption('done');await clean();
    assert.doesNotMatch(await page.locator('.task-lanes').innerText(),/Bloquée par : Bâtir/);
    await click('Stock');await field('Tissu lié').selectOption('sample');
    await field('Stock initial').fill('5');await field('Seuil d’alerte').fill('4');
    await click('Ajouter au stock');
    await click('Coupe');await click('Optimiser');await page.locator('.cut-layout .cutting-viewport > svg').waitFor();
    await click('Voir le stock de tissu');
    await page.locator('.stock-visuals').getByRole('button',{name:/Sélectionner l’article/}).click();
    assert.equal(await page.locator(':focus').getAttribute('tabindex'),'-1');
    assert.ok(await page.locator('.stock-editor').evaluate(node=>document.activeElement===node));
    await page.getByRole('button',{name:/Préparer la sortie/}).click();
    const amount=field('Quantité (m)'),needed=Number(await amount.inputValue());
    assert.ok(needed>1 && needed<5);
    await amount.fill('6');await page.getByRole('button',{name:'Enregistrer le mouvement'}).click();
    assert.match(await page.locator('footer.error').innerText(),/insuffisant/);
    await amount.fill(String(needed));await click('Enregistrer le mouvement');
    assert.match(await page.locator('table').first().innerText(),/À renouveler/);
    await click('Annuler');assert.match(await page.locator('table').first().innerText(),/5 m/);
    await click('Rétablir');await click('Projets');await click('Ouvrir le projet');await click('Voir le patron');
    assert.equal(await page.locator('path[data-piece]').count(),1);
    await click('Mensurations');await field('Notes morphologiques').fill('Essayage local');await click('Enregistrer les notes');
    await field('Photo du profil').setInputFiles(image);await page.locator('.client-panel img').waitFor();
    await click('Appliquer au patron');await page.reload();await clean();
    const project=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    const w=project.studio.workshop;
    assert.equal(project.studio.models[0].client.notes,'Essayage local');
    assert.equal(w.projects[1].document.studio.design.kind,'skirt');
    assert.equal(w.projects[1].tasks[0].stage,'done');
    assert.deepEqual(w.projects[1].tasks[1].dependsOn,[w.projects[1].tasks[0].id]);
    assert.equal(w.stock[0].moves[1].delta,-needed);
    assert.equal(w.collections[0].board[2].kind,'image');
    await click('Gestion d’atelier');await click('Projets');await click('Ouvrir le projet');await click('Voir le patron');
    assert.equal(await page.locator('path[data-piece]').count(),2);
  }
));

test('review: automatic baseline, named rollback, pinned feedback, local roles and display preferences',()=>workspace(
  async(page,click,clean)=>{
    const field=name=>page.getByLabel(name,{exact:true});
    await click('Projet');
    await field('Vêtement').fill('Prototype');await click('Mettre à jour');
    await click('Révisions');
    assert.match(await page.locator('.version-diff').innerText(),/Début de session.*\s+Nom/);
    assert.equal(await page.locator('.revision-versions button[aria-pressed=true]').count(),1);
    assert.equal(await page.locator('.revision-timeline svg.revision-thumb path').count(),2);
    assert.match(await page.locator('.revision-current').innerText(),/Version actuelle/);
    assert.match(await page.locator('.revision-versions button').first().innerText(),/Sauvegarde de session/);
    assert.match(await page.locator('.version-diff h3 .draft-count').innerText(),/^\d+ modification\(s\)$/);
    assert.ok(await page.locator('.revision-changes li[data-kind=other]').count()>0);
    assert.match(await page.locator('.revision-legend').innerText(),/Tracé actuel.*Tracé précédent.*Épingle/s);
    assert.match(await page.locator('.revision-comments').innerText(),/premier commentaire/);
    const pieceCount=await page.locator('section svg > g[data-layer] path[data-piece]').count();
    await field('Pièce à récupérer').selectOption({label:'Sample'});
    await click('Récupérer comme copie');
    assert.equal(await page.locator('section svg > g[data-layer] path[data-piece]').count(),pieceCount+1);
    assert.ok(await page.locator('section svg > g[data-layer] path[data-piece]').evaluateAll(paths=>
      paths.some(path=>path.getAttribute('data-name').includes('récupérée'))));
    const editRole=page.getByRole('button',{name:'Utiliser le rôle : Édition'});
    assert.equal(await editRole.getAttribute('aria-pressed'),'true');
    assert.equal(await editRole.locator('li[data-allowed=true]').count(),4);
    assert.equal(await page.getByRole('button',{name:'Utiliser le rôle : Lecture'}).locator('li[data-allowed=false]').count(),4);
    await field('Afficher le tracé précédent').uncheck();
    assert.equal(await page.locator('.revision-drawing .baseline').count(),0);
    assert.ok(await page.locator('.revision-legend .previous').isHidden());
    await field('Afficher le tracé précédent').check();
    assert.equal(await page.locator('.revision-drawing .baseline').count(),1);
    await field('Nom de version').fill('Étape 1');await click('Créer un instantané');
    await click('Projet');await field('Vêtement').fill('Étape 2');await click('Mettre à jour');
    await click('Révisions');
    const snapshot=page.locator('.revision-versions').getByRole('button',{name:/Étape 1/});
    await snapshot.click();
    assert.equal(await snapshot.getAttribute('aria-pressed'),'true');
    await click('Restaurer la version');
    assert.match(await page.locator('#title').innerText(),/Prototype/);
    await click('Annuler');assert.match(await page.locator('#title').innerText(),/Étape 2/);
    await click('Rétablir');
    await field('Rôle local').selectOption('comment');
    assert.ok(await page.locator('#undo').isDisabled());
    assert.ok(await page.locator('#print').isDisabled());
    await page.locator('section svg > g[data-layer] path[data-piece]').first().click();
    await field('Commentaire épinglé').fill('Revoir la pince');await click('Épingler le commentaire');
    await field('Rôle local').selectOption('view');
    assert.ok(await page.getByRole('button',{name:'Épingler le commentaire'}).isDisabled());
    await click('Mensurations');await page.getByRole('button',{name:'Dupliquer',exact:true}).click();
    assert.match(await page.locator('footer.error').innerText(),/rôle/);
    await click('Révisions');await page.getByRole('button',{name:'Utiliser le rôle : Atelier / fabrication'}).click();
    await click('Gestion d’atelier');await field('Tâche').fill('Couper');await click('Ajouter la tâche');
    await click('Révisions');await field('Rôle local').selectOption('edit');
    await field('Nom de la copie').fill('Autre projet');await click('Dupliquer le projet');
    assert.equal(await page.locator('section article').count(),0);
    await click('Gestion d’atelier');await click('Projets');await click('Ouvrir le projet');
    await field('Thème').selectOption('dark');
    await field('Complexité de l’interface').selectOption('beginner');
    assert.equal(await page.getByRole('button',{name:'Gradation'}).count(),0);
    await click('Patron 2D');assert.equal(await field('Ajustement').isVisible(),true);
    await field('Complexité de l’interface').selectOption('industrial');
    assert.ok(await page.locator('aside details.tool-group[open]').count()>2);
    await field('Langue').selectOption('en-US');await click('Apply to pattern');
    await page.reload();await clean();await click('Revisions');
    assert.equal(await page.locator('body').getAttribute('data-theme'),'dark');
    assert.equal(await field('Workspace mode').inputValue(),'industrial');
    assert.match(await page.locator('section article').innerText(),/Revoir la pince/);
    const result=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    const first=result.studio.workshop.projects[0];
    assert.equal(first.tasks[0].name,'Couper');assert.equal(result.studio.models.length,1);
    assert.equal(first.versions.length,3);assert.equal(first.comments[0].piece,'sample');
    assert.ok(Math.abs(first.comments[0].point[0]-75)<1);
    await click('Print');
    assert.equal(await page.locator('.print-sheet.current svg').evaluate(svg=>getComputedStyle(svg).backgroundColor),'rgb(255, 255, 255)');
    await click('Close print preview');
  }
));

test('four sketch views keep their strokes, layers and framing separate and export one labeled sheet',()=>workspace(
  async(page,click,clean)=>{
    await click('Stylisme');
    await click('Crayon');
    const canvas=page.locator('.croquis');
    const zoom=page.getByLabel('Zoom du croquis',{exact:true});
    const views=page.getByRole('group',{name:'Vues du croquis',exact:true});
    const angles=[['front','Face'],['back','Dos'],['left','Profil gauche'],['right','Profil droit']];
    const switchView=label=>views.getByRole('button',{name:label,exact:true}).click();
    const screen=(x,y)=>canvas.evaluate((svg,[x,y])=>{
      const {x:cx,y:cy}=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());return [cx,cy];
    },[x,y]);
    const strokes=canvas.locator('[data-stroke-index]');
    const drawn={};
    for(const [i,[key,label]] of angles.entries()) {
      await switchView(label);
      assert.equal(await canvas.getAttribute('data-sketch-view'),key);
      assert.equal(await canvas.locator(`[data-sketch-figure="${key}"]`).count(),1);
      assert.equal(await strokes.count(),0);
      assert.equal(await zoom.inputValue(),'1');
      if(key==='back')await click('Ajouter un calque au croquis');
      assert.equal(await page.locator('.sketch-layer').count(),key==='back'?2:1);
      const x=185+i*40;
      await page.mouse.move(...await screen(x,265));await page.mouse.down();
      const [cx,cy]=await screen(x+30,345);
      await page.mouse.move(cx,cy,{steps:4});await page.mouse.up();
      drawn[key]=await strokes.first().getAttribute('points');
      if(key==='front')await zoom.evaluate(node=>{node.value='2';node.dispatchEvent(new Event('input',{bubbles:true}));});
    }
    assert.equal(new Set(Object.values(drawn)).size,4);
    await click('Effacer les traits');
    assert.equal(await strokes.count(),0);
    await switchView('Face');
    assert.equal(await zoom.inputValue(),'2');
    assert.equal(await strokes.first().getAttribute('points'),drawn.front);
    await click('Annuler');
    await switchView('Profil droit');
    assert.equal(await strokes.first().getAttribute('points'),drawn.right);
    await page.keyboard.press('Control+s');await clean();
    await page.reload();await click('Stylisme');
    assert.equal(await strokes.first().getAttribute('points'),drawn.front);

    await click('Planche 4 vues');
    const dialog=page.getByRole('dialog',{name:'Planche 4 vues'});
    assert.deepEqual(await dialog.locator('svg[data-sketch-view]').evaluateAll(nodes=>
      nodes.map(node=>[node.dataset.sketchView,node.querySelector('polyline')?.getAttribute('points')])),
    Object.entries(drawn));
    const [download]=await Promise.all([page.waitForEvent('download'),click('Exporter les 4 vues en SVG')]);
    const exported=await readFile(await download.path(),'utf8');
    const panels=await page.evaluate(text=>{
      const svg=new DOMParser().parseFromString(text,'image/svg+xml').documentElement;
      return [...svg.querySelectorAll('svg[data-sketch-view]')].map(node=>[
        node.getAttribute('data-sketch-view'),node.getAttribute('viewBox'),Number(node.getAttribute('x')),
        node.querySelector('polyline')?.getAttribute('points')
      ]);
    },exported);
    assert.deepEqual(panels,angles.map(([key],i)=>[key,'0 0 600 840',24+624*i,drawn[key]]));
    for(const [,label] of angles)assert.ok(exported.includes(`>${label}</text>`));
    await page.setViewportSize({width:390,height:790});
    assert.equal(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth),true);
    await dialog.getByRole('button',{name:'Dos',exact:true}).click();
    assert.equal(await dialog.count(),0);
    assert.equal(await strokes.first().getAttribute('points'),drawn.back);
    assert.equal(await page.locator('.sketch-layer').count(),2);
  },'fr-FR'));

test('sketch library previews, places and exports motifs in the active view',()=>workspace(
  async(page,click,clean)=>{
    await click('Stylisme');
    const toolbar=page.locator('.sketch-toolbar'),canvas=page.locator('.croquis');
    const library=toolbar.getByRole('button',{name:'Bibliothèque de croquis',exact:true});
    const views=toolbar.getByRole('group',{name:'Vues du croquis'});
    const switchView=label=>views.getByRole('button',{name:label,exact:true}).click();
    const previews=()=>page.locator('.sketch-library-grid button:not([hidden]) svg').evaluateAll(nodes=>nodes.map(svg=>{
      const path=svg.querySelector('path'),{x,y,width,height}=path.getBBox(),box=svg.viewBox.baseVal;
      return {d:path.getAttribute('d'),width,mirror:path.getCTM().a<0,
        fits:width>0&&height>0&&x>=box.x&&y>=box.y&&x+width<=box.x+box.width&&y+height<=box.y+box.height};
    }));
    const stroke=(index=0)=>canvas.locator(`[data-stroke-index="${index}"]`);
    const geometry=path=>path.evaluate(node=>['d','transform'].map(key=>node.getAttribute(key)));
    const screen=(x,y)=>canvas.evaluate((svg,[x,y])=>{
      const {x:cx,y:cy}=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());return [cx,cy];
    },[x,y]);
    const angles=[['front','Face'],['back','Dos'],['left','Profil gauche'],['right','Profil droit']];
    const cuts={},placed={};
    await library.click();
    for(const [angle,label] of angles) {
      await switchView(label);
      assert.equal(await library.getAttribute('aria-expanded'),'true');
      cuts[angle]=await previews();
      assert.equal(cuts[angle].length,6);
      assert.ok(cuts[angle].every(item=>item.fits&&item.mirror===(angle==='left')),label);
      if(angle==='front')await click('T-shirt');
      else await library.click();
      if(angle==='left') {
        await page.mouse.move(...await screen(300,274));await page.mouse.down();
        const [x,y]=await screen(365,274);
        await page.mouse.move(x,y,{steps:4});await page.mouse.up();
      } else await click('Insérer le motif sélectionné');
      placed[angle]=await geometry(stroke());
      assert.equal(placed[angle][0],cuts[angle][0].d);
      if(angle==='left')assert.match(placed[angle][1],/scale\(-0\.5 0\.5\)$/);
      await library.click();
    }
    for(const [i,front] of cuts.front.entries()) {
      assert.equal(new Set([front.d,cuts.back[i].d,cuts.right[i].d]).size,3);
      assert.equal(cuts.left[i].d,cuts.right[i].d);
      assert.ok(cuts.right[i].width<front.width);
    }

    await click('Détails');
    const hood=page.getByRole('button',{name:'Capuche',exact:true}).locator('svg path');
    const rightHood=await hood.getAttribute('d');
    await switchView('Dos');
    assert.notEqual(await hood.getAttribute('d'),rightHood);
    await click('Formes');
    const ellipse=page.getByRole('button',{name:'Ellipse',exact:true}).locator('svg path');
    const shape=await ellipse.getAttribute('d');
    await switchView('Profil gauche');
    assert.equal(await ellipse.getAttribute('d'),shape);
    assert.equal(await ellipse.getAttribute('transform'),null);
    await library.click();
    await page.keyboard.press('Control+s');await clean();
    await page.evaluate(()=>{
      const project=JSON.parse(sessionStorage.getItem('project')),back=project.studio.sketch.views.back;
      const {stampAngle,...legacy}=back.lines[0];
      back.lines.push(legacy);
      sessionStorage.setItem('project',JSON.stringify(project));
    });
    await page.reload();await click('Stylisme');await switchView('Dos');
    assert.deepEqual(await geometry(stroke()),placed.back);
    assert.deepEqual(await geometry(stroke(1)),placed.front);

    await click('Planche 4 vues');
    const [download]=await Promise.all([page.waitForEvent('download'),click('Exporter les 4 vues en SVG')]);
    const exported=await readFile(await download.path(),'utf8');
    const panels=await page.evaluate(text=>{
      const svg=new DOMParser().parseFromString(text,'image/svg+xml');
      return [...svg.querySelectorAll('svg[data-sketch-view]')].map(view=>{
        const path=view.querySelector('[data-stroke-index="0"]');
        return [view.getAttribute('data-sketch-view'),['d','transform'].map(key=>path.getAttribute(key))];
      });
    },exported);
    assert.deepEqual(panels,Object.entries(placed));
  },'fr-FR'));

test('every silhouette preset stands grounded with consistent proportions in all four views',()=>workspace(
  async(page,click)=>{
    await click('Stylisme');
    const views=page.getByRole('group',{name:'Vues du croquis'});
    const figure=page.locator('.croquis [data-sketch-figure]');
    const box=()=>figure.evaluate(group=>{
      const {x,y,width,height}=group.getBBox(),{e,f}=group.transform.baseVal.consolidate().matrix;
      return {x:x+e,y:y+f,width,height,paths:group.querySelectorAll('path').length};
    });
    const heights={};
    for(const preset of ['woman','man','child','wide','ectomorph','mesomorph','endomorph','straight','pear',
      'invertedTriangle','apple','hourglass','spoon']) {
      await views.getByRole('button',{name:'Face',exact:true}).click();
      await page.getByLabel('Silhouette',{exact:true}).selectOption(preset);
      const sizes={};
      for(const [angle,label] of [['front','Face'],['back','Dos'],['left','Profil gauche'],['right','Profil droit']]) {
        await views.getByRole('button',{name:label,exact:true}).click();
        const size=sizes[angle]=await box();
        assert.ok(size.x>=0&&size.y>=0&&size.x+size.width<=600,`${preset} ${angle} fits the sheet`);
        assert.ok(Math.abs(size.y+size.height-816)<3,`${preset} ${angle} stands on the ground line`);
        assert.ok(size.paths>=4,`${preset} ${angle} has a head, body, limbs and details`);
      }
      assert.ok(Math.abs(sizes.front.height-sizes.back.height)<3);
      for(const side of ['left','right'])assert.ok(sizes[side].width<sizes.front.width*.7,`${preset} ${side} is a profile`);
      assert.ok(Math.abs(sizes.left.x-(600-sizes.right.x-sizes.right.width))<1,`${preset} profiles mirror`);
      heights[preset]=sizes.front.height;
    }
    assert.ok(heights.child<heights.woman*.75);
    const groups=await page.getByLabel('Silhouette',{exact:true}).locator('optgroup').evaluateAll(nodes=>
      nodes.map(node=>[node.label,node.children.length]));
    assert.deepEqual(groups,[['Silhouettes de base',4],['Morphotypes (fitness)',3],['Formes de corps',6]]);

    const thumbnails=()=>views.locator('[data-figure]').evaluateAll(nodes=>nodes.map(node=>node.dataset.figure));
    await views.getByRole('button',{name:'Profil droit',exact:true}).click();
    await page.getByLabel('Silhouette',{exact:true}).selectOption('pear');
    assert.deepEqual(await thumbnails(),['pear','pear','pear','pear']);
    for(const label of ['Face','Dos','Profil gauche','Profil droit']) {
      await views.getByRole('button',{name:label,exact:true}).click();
      assert.equal(await figure.getAttribute('data-figure'),'pear',label);
      assert.equal(await page.getByLabel('Silhouette',{exact:true}).inputValue(),'pear',label);
    }
  },'fr-FR'));

test('visual sketch library builds, resizes and moves a garment sketch without changing the pattern',()=>workspace(
  async(page,click,clean,sample)=>{
    await click('Stylisme');
    const canvas=page.locator('.croquis');
    const screen=(x,y)=>canvas.evaluate((svg,[x,y])=>{
      const point=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());return [point.x,point.y];
    },[x,y]);
    const stroke=index=>canvas.locator(`[data-stroke-index="${index}"]`);
    const drag=async(from,to)=>{
      await page.mouse.move(...await screen(...from));await page.mouse.down();
      const [x,y]=await screen(...to);
      await page.mouse.move(x,y,{steps:4});await page.mouse.up();
    };
    const shirt=page.getByRole('button',{name:'T-shirt',exact:true});
    const library=page.locator('.sketch-toolbar').getByRole('button',{name:'Bibliothèque de croquis',exact:true});
    assert.equal(await library.getAttribute('aria-expanded'),'false');
    await library.click();
    assert.equal(await library.getAttribute('aria-expanded'),'true');
    assert.ok(await shirt.locator('svg path').isVisible());
    await shirt.press('Enter');
    assert.equal(await library.getAttribute('aria-expanded'),'false');
    await click('Insérer le motif sélectionné');
    assert.equal(await stroke(0).getAttribute('transform'),'translate(300 274) scale(1)');

    await library.click();await click('Détails');await click('Poche à rabat');
    await page.getByLabel('Taille du motif (%)').fill('50');
    await page.mouse.click(...await screen(335,220));
    assert.match(await stroke(1).getAttribute('transform'),/scale\(0\.5\)$/);
    await click('Déplacer un élément');
    await drag([335,205],[350,220]);
    const moved=await stroke(1).getAttribute('transform');
    assert.match(moved,/translate\(350(?:\.\d+)? 235(?:\.\d+)?\) scale\(0\.5\)/);
    await click('Annuler');
    assert.notEqual(await stroke(1).getAttribute('transform'),moved);
    await click('Rétablir');
    assert.equal(await stroke(1).getAttribute('transform'),moved);

    await library.click();await click('Formes');await click('Ellipse');
    await click('Pivoter de 90°');
    await drag([300,415],[400,415]);
    const ellipse=await stroke(2).getAttribute('transform');
    assert.match(ellipse,/rotate\(90\) scale\(1\.61\)$/);
    const [download]=await Promise.all([page.waitForEvent('download'),click('Exporter le croquis SVG')]);
    const exported=await readFile(await download.path(),'utf8');
    assert.ok(exported.includes(ellipse));
    assert.doesNotMatch(exported,/sketch-library/);
    await page.keyboard.press('Control+s');await clean();
    const saved=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    assert.deepEqual(saved.studio.sketch.lines.map(({tool,scale,rotation})=>[tool,scale,rotation]),
      [['tee',1,undefined],['flap',.5,undefined],['ellipse',1.61,90]]);
    assert.deepEqual(saved.pieces.map(({id,position})=>[id,position]),
      sample.pieces.map(({id,position})=>[id,position]));
    await page.reload();await click('Stylisme');
    assert.equal(await stroke(1).getAttribute('transform'),moved);
    assert.equal(await stroke(2).getAttribute('transform'),ellipse);
    await page.setViewportSize({width:390,height:790});
    await library.click();
    for(const selector of ['.sketch-library','.sketch-toolbar','.sketch-stage']) {
      assert.equal(await page.locator(selector).evaluate(node=>node.scrollWidth<=node.clientWidth),true,selector);
    }
  },'fr-FR'));

test('sketch toolbar controls independent ink and erases multiple strokes as one edit',()=>workspace(
  async(page,click,clean)=>{
    await click('Styling');
    const toolbar=page.locator('.sketch-toolbar'),canvas=page.locator('.croquis');
    const ink=toolbar.getByRole('button',{name:'Ink',exact:true});
    const screen=(x,y)=>canvas.evaluate((svg,[x,y])=>{
      const {x:cx,y:cy}=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());return [cx,cy];
    },[x,y]);
    const drag=async(points)=>{
      await page.mouse.move(...await screen(...points[0]));await page.mouse.down();
      for(const point of points.slice(1)) {
        const [x,y]=await screen(...point);
        await page.mouse.move(x,y,{steps:4});
      }
      await page.mouse.up();
    };
    const stroke=index=>canvas.locator(`[data-stroke-index="${index}"]`);
    await click('Pencil');await ink.click();
    await toolbar.getByLabel('Stroke opacity (%)',{exact:true}).fill('30');
    await toolbar.getByLabel('Straight stroke',{exact:true}).check();
    await ink.click();
    await drag([[180,250],[250,210],[360,250]]);
    assert.equal(await stroke(0).getAttribute('points'),'180,250 360,250');
    assert.equal(await stroke(0).getAttribute('opacity'),'0.3');
    await click('Brush');
    await drag([[180,390],[250,430],[360,390]]);
    assert.equal(await stroke(1).getAttribute('opacity'),'0.72');
    await click('Add sketch layer');
    await drag([[180,320],[360,320]]);
    await page.locator('.sketch-layer').last().getByLabel('Layer locked',{exact:true}).check();
    await click('Save sketch layers');
    await click('Eraser');
    await toolbar.getByLabel('Eraser radius',{exact:true}).fill('24');
    await drag([[280,200],[280,445]]);
    assert.equal(await canvas.locator('[data-stroke-index]').count(),1);
    assert.equal(await stroke(0).getAttribute('points'),'180,320 360,320');
    await click('Undo');
    assert.equal(await canvas.locator('[data-stroke-index]').count(),3);
    await page.keyboard.press('Control+s');await clean();
    await page.reload();await click('Styling');
    assert.equal(await stroke(0).getAttribute('opacity'),'0.3');
    assert.equal(await stroke(1).getAttribute('opacity'),'0.72');
  },'en-US'));

test('ink cursor previews the real width, colour, opacity and stroke style that pen tools save',()=>workspace(
  async(page,click,clean)=>{
    await click('Styling');
    const toolbar=page.locator('.sketch-toolbar'),canvas=page.locator('.croquis');
    const ink=toolbar.getByRole('button',{name:'Ink',exact:true});
    const screen=(x,y)=>canvas.evaluate((svg,[x,y])=>{
      const {x:cx,y:cy}=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());return [cx,cy];
    },[x,y]);
    const cursor=canvas.locator('.sketch-ink-cursor');
    const tip=cursor.locator('.sketch-ink-tip'),sample=cursor.locator('.sketch-ink-sample');
    const hover=async(x,y)=>page.mouse.move(...await screen(x,y),{steps:2});
    const stroke=index=>canvas.locator(`[data-stroke-index="${index}"]`);

    await click('Pencil');await ink.click();
    await toolbar.getByLabel('Stroke width',{exact:true}).fill('4');
    await toolbar.getByLabel('Stroke opacity (%)',{exact:true}).fill('40');
    await toolbar.getByRole('button',{name:'Dashed',exact:true}).click();
    assert.equal(await toolbar.getByRole('button',{name:'Dashed',exact:true}).getAttribute('aria-pressed'),'true');
    await ink.click();
    await hover(300,300);
    assert.equal(await cursor.getAttribute('display'),'inline');
    assert.deepEqual([await tip.getAttribute('cx'),await tip.getAttribute('cy'),await tip.getAttribute('r'),
      await tip.getAttribute('fill'),await tip.getAttribute('opacity')],['300','300','2','#172033','0.4']);
    assert.equal(await sample.getAttribute('stroke-dasharray'),'20 12');
    const before=(await tip.boundingBox()).width;
    await page.getByLabel('Sketch zoom',{exact:true}).evaluate(node=>{node.value='2';node.dispatchEvent(new Event('input',{bubbles:true}));});
    await hover(300,420);
    assert.ok(Math.abs((await tip.boundingBox()).width-before*2)<1.5,'the tip scales with the zoom');
    await click('Fit sketch');

    await page.mouse.move(...await screen(180,250));await page.mouse.down();
    await page.mouse.move(...await screen(360,250),{steps:4});await page.mouse.up();
    assert.deepEqual([await stroke(0).getAttribute('stroke-dasharray'),await stroke(0).getAttribute('opacity')],['20 12','0.4']);

    await click('Brush');await hover(300,300);
    assert.equal(await tip.getAttribute('r'),'6');
    assert.equal(await tip.getAttribute('opacity'),'0.72');
    await ink.click();
    await toolbar.getByRole('button',{name:'Dotted',exact:true}).click();
    await ink.click();
    await hover(300,300);
    assert.equal(await sample.getAttribute('stroke-dasharray'),'0 26.4');

    await click('Pen');await ink.click();
    await toolbar.getByLabel('Stroke opacity (%)',{exact:true}).fill('60');
    await toolbar.getByRole('button',{name:'Topstitch',exact:true}).click();
    await ink.click();
    await hover(150,500);
    assert.deepEqual([await tip.getAttribute('r'),await tip.getAttribute('opacity'),await cursor.getAttribute('data-dash')],['2','0.6','stitch']);
    await page.mouse.click(...await screen(150,500));
    await hover(330,520);
    assert.equal(await canvas.locator('.sketch-pen-preview').getAttribute('stroke-dasharray'),'9.6 7.2');
    await page.mouse.click(...await screen(330,520));
    await page.keyboard.press('Enter');
    assert.deepEqual([await stroke(1).getAttribute('stroke-dasharray'),await stroke(1).getAttribute('opacity')],['9.6 7.2','0.6']);
    await page.mouse.move(2,2);
    assert.equal(await cursor.getAttribute('display'),'none');
    await click('Eraser');await hover(300,300);
    assert.equal(await cursor.getAttribute('display'),'none');

    const [download]=await Promise.all([page.waitForEvent('download'),click('Export sketch as SVG')]);
    const exported=await readFile(await download.path(),'utf8');
    assert.ok(exported.includes('stroke-dasharray="9.6 7.2"')&&exported.includes('stroke-dasharray="20 12"'));
    assert.doesNotMatch(exported,/sketch-ink-cursor/);
    await page.keyboard.press('Control+s');await clean();
    const saved=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')).studio.sketch.lines);
    assert.deepEqual(saved.map(({tool,dash,opacity})=>[tool,dash,opacity]),[['pencil','dashed',.4],['bezier','stitch',.6]]);
    await page.reload();await click('Styling');
    assert.equal(await stroke(1).getAttribute('stroke-dasharray'),'9.6 7.2');
  },'en-US'));

test('sketch pen joins editable Bezier anchors and keeps construction controls out of SVG exports',()=>workspace(
  async(page,click,clean)=>{
    await click('Styling');
    const canvas=page.locator('.croquis');
    const screen=(x,y)=>canvas.evaluate((svg,[x,y])=>{
      const {x:cx,y:cy}=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());return [cx,cy];
    },[x,y]);
    const place=async(x,y)=>page.mouse.click(...await screen(x,y));
    const drag=async(from,to)=>{
      await page.mouse.move(...await screen(...from));await page.mouse.down();
      const [x,y]=await screen(...to);
      await page.mouse.move(x,y,{steps:5});await page.mouse.up();
    };
    const cursor=()=>canvas.evaluate(svg=>getComputedStyle(svg).cursor);
    const distinct=new Set();
    for(const tool of ['Eraser','Pan','Move drawing element']) {
      await click(tool);
      distinct.add(await cursor());
    }
    assert.equal(distinct.size,3);
    for(const tool of ['Pen','Pencil','Brush']) {
      await click(tool);
      assert.equal(await cursor(),'none',`${tool} uses the live ink cursor`);
    }
    await click('Pen');
    await place(130,300);
    await drag([270,180],[340,180]);
    await place(440,320);
    assert.equal(await canvas.locator('.sketch-pen-anchor').count(),3);
    assert.equal(await canvas.locator('.sketch-pen-handle').count(),4);
    assert.equal(await canvas.locator('[data-stroke-index]').count(),0);
    await canvas.locator('.sketch-pen-close').click();
    const path=canvas.locator('[data-stroke-index="0"]');
    const original=await path.getAttribute('d');
    assert.match(original,/^M130 300C.*C.*L130 300Z$/);

    await click('Edit pen points');
    await place(130,300);
    await drag([340,180],[340,230]);
    const edited=await path.getAttribute('d');
    assert.notEqual(edited,original);
    assert.match(edited,/340 230/);
    const [download]=await Promise.all([page.waitForEvent('download'),click('Export sketch as SVG')]);
    const exported=await readFile(await download.path(),'utf8');
    assert.ok(exported.includes(edited));
    assert.doesNotMatch(exported,/sketch-pen-overlay|data-anchor-index|data:image\/svg/);

    await click('Pen');
    await place(200,510);await place(320,530);
    await page.keyboard.press('Escape');
    assert.equal(await canvas.locator('[data-stroke-index]').count(),1);
    await place(200,510);await place(320,530);
    await page.keyboard.press('Enter');
    assert.match(await canvas.locator('[data-stroke-index="1"]').getAttribute('d'),/^M200 510L320 530$/);
    await page.keyboard.press('Control+s');await clean();
    await page.reload();await click('Styling');
    assert.equal(await path.getAttribute('d'),edited);
    assert.equal(await canvas.locator('[data-stroke-index]').count(),2);
  },'en-US'));

test('stylisme: freehand, vector symbol, embedded board, slides, presentation archive and CAD background',()=>workspace(
  async(page,click,clean)=>{
    await click('Stylisme');
    const canvas=page.locator('.croquis'),box=await canvas.boundingBox();
    const zoom=page.getByLabel('Zoom du croquis');
    await zoom.evaluate(node=>{node.value='2';node.dispatchEvent(new Event('input',{bubbles:true}));});
    assert.equal(await canvas.getAttribute('viewBox'),'150 210 300 420');
    await click('Déplacer');
    await page.mouse.move(box.x+box.width*.6,box.y+box.height*.5);
    await page.mouse.down();await page.mouse.move(box.x+box.width*.65,box.y+box.height*.55,{steps:2});await page.mouse.up();
    assert.notEqual(await canvas.getAttribute('viewBox'),'150 210 300 420');
    await click('Ajuster le croquis');
    assert.equal(await canvas.getAttribute('viewBox'),'0 0 600 840');
    await click('Crayon');
    const drawingBox=await canvas.boundingBox();
    const x=drawingBox.x+drawingBox.width/2,y=drawingBox.y+drawingBox.height/2;
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+50,y+80,{steps:6});await page.mouse.up();
    await click('Bibliothèque de croquis');await click('Détails');await click('Col');await canvas.click();
    assert.equal(await canvas.locator('polyline').count(),1);
    const symbol=canvas.locator('path[data-stroke-index="1"]');
    await click('Gomme');
    const target=await symbol.evaluate(node=>{
      const screen=node.getScreenCTM(),length=node.getTotalLength();
      let farthest,distance=0;
      for(let index=0;index<=200;index++) {
        const sample=node.getPointAtLength(length*index/200);
        const next=Math.hypot(sample.x,sample.y);
        if(next>distance){distance=next;farthest=sample;}
      }
      const point=new DOMPoint(farthest.x,farthest.y).matrixTransform(screen);
      return {x:point.x,y:point.y,distance};
    });
    assert.ok(target.distance>20);
    await page.mouse.click(target.x,target.y);
    assert.equal(await canvas.locator('path[data-stroke-index="1"]').count(),0);
    await click('Bibliothèque de croquis');await click('Col');await canvas.click();
    assert.equal(await canvas.locator('path[data-stroke-index="1"]').count(),1);
    await zoom.evaluate(node=>{node.value='2';node.dispatchEvent(new Event('input',{bubbles:true}));});
    const [sketchFile]=await Promise.all([page.waitForEvent('download'),click('Exporter le croquis SVG')]);
    const exported=await readFile(await sketchFile.path(),'utf8');
    assert.match(exported,/viewBox="0 0 600 840"/);
    assert.equal(await canvas.getAttribute('viewBox'),'150 210 300 420');
    await click('Épingler au moodboard');
    await page.locator('.inspirations img').waitFor();
    await page.getByLabel('Étiquettes séparées par des virgules').fill('défilé, bleu');
    await click('Ajouter une couleur');await click('Présenter');
    await page.locator('.presentation img.current').waitFor();
    await click('Suivante');
    const [file]=await Promise.all([page.waitForEvent('download'),click('PPTX')]);
    const slides=unzipSync(new Uint8Array(await readFile(await file.path())));
    assert.match(strFromU8(slides['ppt/presentation.xml']),/id="257"/);
    assert.equal(slides['ppt/media/image1.jpg'][0],255);
    const pdf=await page.pdf({preferCSSPageSize:true});
    assert.equal(pdf.toString('latin1').match(/\/Type \/Page\b/g).length,2);
    await click('Fermer la présentation');await click('Voir le patron');
    await page.getByLabel('Moodboard à côté').selectOption({label:'Example'});
    assert.equal(await page.locator('.side-board .atelier-card').count(),2);
    const image={name:'reference.png',mimeType:'image/png',buffer:await page.locator('.side-board img').screenshot()};
    await page.getByLabel('Image de fond').setInputFiles(image);
    await page.locator('.side-board svg image').waitFor();
    await click('Placer le cran');
    assert.equal(await page.locator('polyline[data-type="notch"]').count(),1);
    await click('Appliquer au patron');await page.reload();await clean();
    const data=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    assert.equal(data.studio.sketch.lines[1].tool,'collar');
    assert.ok(data.reference_millimeters_per_pixel>0);
  }
));

test('industrial previews show units and individual parts; cancelling is inert and imported cut lines print independently',()=>workspace(
  async(page,click,clean)=>{
    const field=name=>page.getByLabel(name,{exact:true});
    const preview=page.locator('.import-preview');
    await click('Patron 2D');await field('Construction').selectOption('tshirt');await click('Générer le patron');
    await click('Projet');
    await field('Profil DXF').selectOption('AAMA');
    const mapping=field('Couches AAMA / ASTM');
    await mapping.fill(JSON.stringify({...JSON.parse(await mapping.inputValue()),grain:'72'}));

    for(const [action,format] of [['Exporter DXF',/AAMA · mm → mm/],['Exporter HP-GL / PLT',/HP-GL\/2 · 40 unités\/mm → mm/]]) {
      const [file]=await Promise.all([page.waitForEvent('download'),click(action)]);
      await field('Profil DXF').selectOption('DXF');
      await field('Importer DXF / SVG / PLT').setInputFiles({name:file.suggestedFilename(),mimeType:'application/octet-stream',
        buffer:await readFile(await file.path())});
      await preview.locator('table').waitFor();await clean();
      assert.match(await preview.innerText(),format);
      assert.match(await preview.innerText(),/3 pièce/);
      assert.match(await preview.locator('table').innerText(),/Manche\s+sleeve-pair\s+fabric\s+\d+\.\d+ × \d+\.\d+/);
      assert.match(await preview.locator('.warning').last().innerText(),/piqûre/);
      if(action==='Exporter DXF') {
        await click('Abandonner l’import');await click('Appliquer au patron');
        const state=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
        assert.equal(state.studio.design.kind,'tshirt');assert.ok(state.pieces[0].seams.length);
      } else await click('Remplacer par le tracé importé');
    }
    await click('Imprimer');
    const sheets=page.locator('.print-sheets');
    assert.ok(await sheets.locator('[data-type="grain"]').count()>0);
    await field('Cran, droit-fil et repères').uncheck();
    assert.ok(await sheets.locator('[data-type="cut"]').count()>0);
    assert.equal(await sheets.locator('[data-type]:not([data-type="cut"])').count(),0);
    await page.locator('.print-view').getByLabel('Marges de couture').uncheck();
    assert.equal(await sheets.locator('[data-type]').count(),0);
    await click('Fermer l’impression');await click('Appliquer au patron');await page.reload();
    await click('Projet');
    assert.equal(await page.locator('section [data-type="cut"]').count(),3);
    await click('Patron 2D');
    const props=field('Inspecteur · points en mm, L, Q, C, Z, coutures et ourlets');
    const piece=JSON.parse(await props.inputValue());piece.commands[1].p1[0]+=5;
    await props.fill(JSON.stringify(piece));
    await page.getByRole('button',{name:'Appliquer les propriétés'}).click();
    assert.match(await page.locator('footer.error').innerText(),/Enveloppe de coupe importée/);
    await field('Bord de coupe').selectOption('all');await field('Valeur (cm)').fill('1');
    await click('Appliquer la marge');await click('Appliquer au patron');
    const updated=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    assert.notEqual(updated.pieces[0].commands[1].p1[0],piece.commands[1].p1[0]);
    assert.ok(updated.pieces[0].seams.every(s=>s.millimeters===10));
    assert.equal(updated.studio.markings.filter(m=>m.boundary).length,2);
  }
));

test('collection catalog selects and reorders projects with product details',()=>workspace(
  async(page,click,clean)=>{
    const field=name=>page.getByLabel(name,{exact:true});
    await click('Gestion d’atelier');await click('Collections');
    await field('Nom de la collection').fill('Été');
    await field('Saison').fill('Été 2026');
    await click('Créer la collection');await click('Projets');
    for(const name of ['Échantillon','Prototype','À exclure']) {
      await field('Nom du projet').fill(name);
      await field('Patron de départ').selectOption('skirt');
      await page.locator('aside').getByLabel('Collection',{exact:true}).selectOption({label:'Été'});
      await click('Créer le projet');
    }
    await click('Collections');await click('Créer le catalogue de la collection');
    assert.ok(await page.locator('.collection-visuals .dashboard-preview svg path').count()>0);
    const config=page.getByRole('dialog',{name:'Configurer le catalogue de la collection'});
    const ordered=config.locator('.catalog-project-order li');
    assert.equal(await ordered.count(),3);
    await ordered.nth(1).getByRole('button',{name:'Monter'}).click();
    await config.getByLabel('Titre du catalogue',{exact:true}).fill('Capsule été');
    await config.getByLabel('Texte de couverture',{exact:true}).fill('Essentiels de la saison.');
    await config.getByLabel('À exclure',{exact:true}).uncheck();
    await config.getByRole('button',{name:'Générer le catalogue'}).click();await clean();
    const catalog=page.locator('.collection-catalog'),products=catalog.locator('.catalog-product');
    assert.match(await catalog.innerText(),/Capsule été/);
    assert.match(await catalog.innerText(),/Essentiels de la saison/);
    assert.equal(await products.count(),2);
    assert.match(await products.nth(0).innerText(),/Prototype/);
    assert.match(await products.nth(1).innerText(),/Échantillon/);
    assert.doesNotMatch(await catalog.innerText(),/À exclure/);
    assert.match(await products.nth(0).innerText(),/Matière/);
    assert.match(await products.nth(0).innerText(),/Tailles/);
    assert.ok(await products.nth(0).locator('svg path').count()>0);
    await click('Fermer le document');
  },'fr-FR'));

test('layered SVG preview and headless multi-size export support legacy profiles without exposing the client file',()=>workspace(
  async(page,click,clean)=>{
    await click('Patron 2D');await page.getByLabel('Construction',{exact:true}).selectOption('skirt');
    await click('Générer le patron');await click('Gradation');await click('Superposer les tailles');
    await page.locator('section [data-size="Y"]').first().waitFor();
    await click('Projet');
    const [download]=await Promise.all([page.waitForEvent('download'),click('SVG de projection / RA')]);
    const svg=await readFile(await download.path(),'utf8');
    assert.equal((svg.match(/inkscape:groupmode="layer"/g)??[]).length,7);
    assert.match(svg,/data-grid-mm="50"/);
    await page.getByLabel('Importer DXF / SVG / PLT').setInputFiles({name:'test.svg',mimeType:'image/svg+xml',buffer:Buffer.from(svg)});
    const listing=page.locator('.import-preview table');
    const first=await listing.innerText();
    await page.getByLabel('Taille à importer').selectOption('Y');await clean();
    assert.notEqual(await listing.innerText(),first);
    assert.match(await page.locator('.import-preview').innerText(),/patternstudio-demo · Y · v1/);
    assert.equal(await page.locator('.import-preview path[data-piece]').count(),2);
    await click('Abandonner l’import');await click('Appliquer au patron');
    const root=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    delete root.studio.models[0].measurement_sources;
    root.studio.models[0].client={notes:'Private note',appointments:[],photos:[]};
    const dir=await mkdtemp(join(tmpdir(),'PatternBatch-'));
    try {
      const path=join(dir,'source.patproj');await writeFile(path,JSON.stringify(root));
      const batch=fileURLToPath(new URL('../batch.js',import.meta.url));
      const result=await promisify(execFile)(process.execPath,[batch,path,dir,'svg,dxf,plt,pdf,csv','all','A0']);
      assert.equal(result.stdout.trim().split(/\r?\n/).length,9);
      const x=await readFile(join(dir,'1-X.svg'),'utf8'),y=await readFile(join(dir,'2-Y.svg'),'utf8');
      assert.notEqual(x,y);assert.doesNotMatch(x,/Private note|appointments/);
      assert.match(await readFile(join(dir,'POM.csv'),'utf8'),/"X","Y"/);
      assert.match((await readFile(join(dir,'2-Y.pdf'))).toString('latin1'),/\/Type \/Page\b/);
    } finally {await rm(dir,{recursive:true,force:true});}
    await click('Tailles');await click('Appliquer au modèle');await click('Projet');
    await page.getByLabel('Importer DXF / SVG / PLT').setInputFiles({name:'sizes.svg',mimeType:'image/svg+xml',buffer:Buffer.from(svg)});
    await page.getByLabel('Taille à importer').selectOption('Y');await click('Remplacer par le tracé importé');
    await click('Appliquer au patron');await page.reload();await clean();
    await click('Dossier technique');await click('Guide des tailles PDF');
    const guide=await page.locator('.print-report').innerText();
    assert.match(guide,/Point de mesure\s+Y/);
    assert.match(guide,/Jupe devant · Largeur/);
    assert.doesNotMatch(guide,/Corps ·|Cible ·/);
    await click('Fermer le document');
  }
));

test('cut instructions and graphical edge pairing use the actual segments, units and project history',()=>workspace(
  async(page,click,clean)=>{
    const field=name=>page.getByLabel(name,{exact:true});
    const saved=()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    await click('2D pattern');
    await field('Cut method').selectOption('fold');await click('Apply cut method');
    await click('Apply to pattern');
    const folded=await saved();
    assert.equal(folded.pieces[0].cut_instruction,'Cut on fold');
    assert.equal(folded.pieces[0].seams.at(-1).millimeters,0);
    assert.deepEqual(folded.studio.markings.find(m=>m.kind==='fold').points,[[0,250],[0,0]]);
    await click('Validation');
    assert.ok(await page.getByRole('button',{name:'Add seam',exact:true}).isVisible());
    await click('2D pattern');
    await field('Construction').selectOption('tshirt');await click('Generate pattern');
    await click('Validation');
    const rows=page.locator('.seam-report tr');
    assert.equal(await rows.count(),7);
    const metric=label=>page.locator('.validation-panel .review-metrics > div').filter({
      has:page.getByText(label,{exact:true})
    }).locator('dd');
    assert.equal(Number(await metric('Compatible').innerText())+Number(await metric('Outside tolerance').innerText()),6);
    assert.ok(await page.getByLabel('Tolerance limit (cm)',{exact:true}).isVisible());
    assert.equal(await field('Segment A').inputValue(),'1');
    assert.match(await page.locator('.seam-ok').innerText(),/Compatible/);
    await rows.nth(5).getByRole('button',{name:'Remove seam'}).click();await clean();
    assert.equal(await rows.count(),6);
    assert.equal(Number(await metric('Compatible').innerText())+Number(await metric('Outside tolerance').innerText()),5);
    await click('Undo');assert.equal(await rows.count(),7);
    await click('Redo');assert.equal(await rows.count(),6);
    await click('New pair');
    await field('Piece A').selectOption('front');await field('Piece B').selectOption('sleeve-pair');
    for(const [i,index] of [[0,2],[1,0]]) {
      const edge=page.locator('.seam-card').nth(i).locator(`[data-pick-edge="${index}"]`);
      await edge.scrollIntoViewIfNeeded();
      const [x,y]=await edge.evaluate(line=>{
        const p=line.getPointAtLength(line.getTotalLength()*.5).matrixTransform(line.getScreenCTM());
        return [p.x,p.y];
      });
      await page.mouse.click(x,y);await clean();
    }
    assert.equal(await field('Segment A').inputValue(),'2');
    assert.equal(await field('Segment B').inputValue(),'0');
    assert.ok(await field('Reverse edge B').isChecked());
    assert.equal(await page.locator('.seam-card [marker-end]').count(),2);
    await field('Ease on A (cm)').fill('0.1');await field('Display units').selectOption('mm');
    assert.equal(await field('Ease on A (mm)').inputValue(),'1');
    await click('Add seam');assert.equal(await rows.count(),7);
    await rows.last().getByRole('button',{name:'Inspect seam'}).click();await clean();
    await field('Tolerance limit (mm)').fill('1.5');await click('Update seam');
    await click('Inspect fit in 3D');
    await page.locator('.scene-frame canvas').waitFor();
    assert.equal(await page.locator('canvas').count(),1);
    await click('Apply to pattern');await page.reload();await clean();
    const {studio}=await saved();
    assert.deepEqual(studio.seams,studio.design.seams);
    assert.deepEqual(studio.seams.at(-1),{a:['front',2],b:['sleeve-pair',0],reverse:true,ease:1,tolerance:1.5});
  },'en-US'));

test('guided jersey sewing highlights real edges, tracks completion and prints a checklist',()=>workspace(
  async(page,click,clean)=>{
    const saved=()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    await click('Patron 2D');
    await page.getByLabel('Construction',{exact:true}).selectOption('tshirt');
    await click('Générer le patron');await click('Confection');
    const steps=page.locator('.sewing-step');
    assert.equal(await steps.count(),6);
    await click('Outils de confection');
    assert.equal(await page.locator(':focus').innerText(),'Outils de confection');
    assert.ok(await page.locator(':focus').evaluate(node=>node.parentElement.open));
    assert.equal(await steps.first().getAttribute('data-step-status'),'ready');
    assert.deepEqual(await Promise.all([0,1,2].map(index=>
      steps.nth(index).locator('[data-guide-edge]').count())),[2,4,6]);
    assert.equal(await page.locator('.sewing-step .warning').count(),0);
    const inspection=page.locator('.prototype-check');
    let rows=inspection.locator('tbody tr');
    assert.ok(await rows.count()>0,'trusted pattern measurements should be available');
    const target=Number((await rows.first().locator('td').first().innerText()).split(' ')[0]);
    const sample=rows.first().locator('input[type=number]').nth(0);
    await sample.fill(String(target));await sample.press('Tab');await clean();
    rows=inspection.locator('tbody tr');
    const tolerance=rows.first().locator('input[type=number]').nth(1);
    await tolerance.fill('0.1');await tolerance.press('Tab');await clean();
    assert.equal(await inspection.locator('tbody tr').first().locator('td').last().innerText(),'Compatible');
    const visual=inspection.locator('.prototype-visual-checks input[type=checkbox]').first();
    await visual.check();await clean();
    const notes=inspection.locator('textarea').last();
    await notes.fill('Prototype fits the sample fabric.');await notes.press('Tab');await clean();
    await click('Imprimer la fiche de contrôle');
    assert.ok(await page.locator('.prototype-print table tr').count()>1);
    await click('Fermer le document');
    const firstDone=steps.first().locator('input[type=checkbox]');
    await firstDone.check();await clean();
    assert.equal(await page.locator('#sewing-progress-label').innerText(),'Progression : 1 / 6');
    await click('Imprimer le guide de confection');
    assert.equal(await page.locator('.print-report.sewing-print .assembly-step').count(),6);
    await click('Fermer le document');
    await click('Appliquer au patron');
    const savedTech=(await saved()).studio.tech;
    const progress=savedTech.sewingProgress;
    assert.equal(progress.guide,'jersey-tshirt-v1');
    assert.deepEqual(progress.completed,['shoulders']);
    const inspectionSaved=savedTech.prototypeCheck;
    assert.equal(inspectionSaved.guide,'jersey-tshirt-v1');
    assert.equal(inspectionSaved.size,'Sur mesure');
    assert.equal(inspectionSaved.measurements[Object.keys(inspectionSaved.measurements)[0]].tolerance,1);
    assert.equal(inspectionSaved.visual.neckline,true);
    assert.equal(inspectionSaved.notes,'Prototype fits the sample fabric.');
    await page.reload();await clean();await click('Confection');
    assert.equal(await page.locator('.sewing-step input[type=checkbox]').first().isChecked(),true);
    assert.equal(await page.locator('.prototype-check textarea').last().inputValue(),'Prototype fits the sample fabric.');
    assert.equal(await page.locator('.prototype-visual-checks input[type=checkbox]').first().isChecked(),true);
  },'fr-FR'));

test('Tech Pack assembly steps become an illustrated, persistent guide on any sewing page',()=>workspace(
  async(page,click,clean)=>{
    await click('Apply to pattern');
    const project=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    project.studio.tech??={};
    project.studio.tech.steps=[
      {id:'prep',title:'Prepare fabric',note:'Wash and press the fabric.',
        image:'data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAUAmJaQAA3AA/v89WAAAAA==',
        url:'https://example.com/tutorial'},
      {id:'sew',title:'Join the panels',note:'Match the notches and sew.'}
    ];
    await page.evaluate(value=>sessionStorage.setItem('project',JSON.stringify(value)),project);
    await page.reload();await clean();await click('Sewing');
    const guide=page.locator('.custom-sewing-guide'),steps=guide.locator('.custom-sewing-step');
    assert.equal(await steps.count(),2);
    assert.equal(await guide.locator('.custom-sewing-illustration img').getAttribute('alt'),
      'Assembly illustration: Prepare fabric');
    assert.equal(await guide.getByRole('link',{name:'Open tutorial: Prepare fabric'}).getAttribute('href'),
      'https://example.com/tutorial');
    const first=steps.nth(0).locator('[type=checkbox]'),second=steps.nth(1).locator('[type=checkbox]');
    assert.ok(await second.isDisabled(),'custom assembly steps are completed in order');
    await first.check();await clean();
    await click('Apply to pattern');
    let saved=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')).studio.tech);
    assert.deepEqual(saved.customSewingProgress.completed,['prep']);
    assert.equal(saved.sewingProgress,undefined,'custom progress does not alter generated guide data');
    await page.reload();await clean();await click('Sewing');
    const restored=page.locator('.custom-sewing-guide .custom-sewing-step');
    assert.ok(await restored.nth(0).locator('[type=checkbox]').isChecked());
    assert.ok(await restored.nth(1).locator('[type=checkbox]').isEnabled());
    await restored.nth(1).locator('[type=checkbox]').check();await clean();
    await click('Apply to pattern');
    saved=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')).studio.tech);
    assert.deepEqual(saved.customSewingProgress.completed,['prep','sew']);
  },'en-US'
));

  test('sewing without a guide still shows the garment pieces as a visual reference',()=>workspace(
    async(page,click)=>{
      await click('Sewing');
      const overview=page.locator('.sewing-piece-overview');
      await overview.waitFor();
      assert.equal(await overview.locator('.sewing-piece-legend li').count(),1);
      assert.equal(await overview.locator('svg path[data-piece]').count(),1);
    },'en-US'
  ));

test('jumpsuit sewing workflow stores machine setup, enforces order and prints',()=>workspace(
  async(page,click,clean)=>{
    const saved=()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    await click('Patron 2D');
    await page.getByLabel('Construction',{exact:true}).selectOption('jumpsuit');
    await click('Générer le patron');await click('Confection');
    const steps=page.locator('.sewing-step'),setup=page.locator('.sewing-setup');
    const resume=page.getByRole('button',{name:'Accéder à la prochaine opération',exact:true});
    const index=page.getByRole('list',{name:'Opérations de confection'}).getByRole('button');
    assert.equal(await steps.count(),8);
    assert.ok(await steps.nth(0).locator('[type=checkbox]').isEnabled());
    assert.ok(await steps.nth(1).locator('[type=checkbox]').isDisabled(),
      'operations must be completed in order');
    await index.nth(3).press('Enter');await clean();
    assert.ok(await steps.nth(3).locator('h3').evaluate(node=>node===document.activeElement));
    assert.ok(await steps.nth(3).locator('[type=checkbox]').isDisabled());
    await resume.press('Enter');await clean();
    assert.ok(await steps.nth(0).locator('h3').evaluate(node=>node===document.activeElement));
    assert.equal(await steps.nth(0).locator('[type=checkbox]').isChecked(),false);
    const machine=setup.getByLabel('Machine',{exact:true});
    await machine.fill('Piqueuse atelier');await machine.press('Tab');await clean();
    const stitch=setup.getByLabel('Piqûre',{exact:true});
    await stitch.fill('Point droit');await stitch.press('Tab');await clean();
    const needle=setup.getByLabel('Aiguille',{exact:true});
    await needle.fill('Stretch 90/14');await needle.press('Tab');await clean();
    await setup.getByLabel('Notes d’atelier',{exact:true}).fill('Réglages testés sur une chute.');
    await setup.getByLabel('Notes d’atelier',{exact:true}).press('Tab');await clean();
    assert.ok(await steps.nth(1).locator('[type=checkbox]').isDisabled(),
      'saving setup alone does not bypass the preparation step');
    await steps.nth(0).locator('[type=checkbox]').check();await clean();
    assert.ok(await steps.nth(1).locator('[type=checkbox]').isEnabled());
    await steps.nth(1).locator('[type=checkbox]').check();await clean();
    assert.equal(await page.locator('#sewing-progress-label').innerText(),'Progression : 2 / 8');
    assert.equal(await page.getByRole('progressbar',{name:'Progression : 2 / 8'}).getAttribute('value'),'2');
    assert.equal(await index.nth(2).getAttribute('aria-current'),'step');
    assert.equal(await page.locator('.sewing-step .sewing-seam-warning').count(),0);
    await click('Imprimer le guide de confection');
    assert.equal(await page.locator('.print-report.sewing-print .assembly-step').count(),8);
    assert.match(await page.locator('.print-report.sewing-print').innerText(),/Piqueuse atelier/);
    await click('Fermer le document');await click('Appliquer au patron');
    const progress=(await saved()).studio.tech.sewingProgress;
    assert.equal(progress.guide,'jumpsuit-v1');
    assert.deepEqual(progress.completed,['prepare','shoulders']);
    assert.deepEqual(progress.setup,{machine:'Piqueuse atelier',stitch:'Point droit',
      needle:'Stretch 90/14',notes:'Réglages testés sur une chute.'});
    await page.reload();await clean();await click('Confection');
    assert.equal(await setup.getByLabel('Machine',{exact:true}).inputValue(),'Piqueuse atelier');
    assert.ok(await steps.nth(0).locator('[type=checkbox]').isChecked());
    assert.ok(await steps.nth(1).locator('[type=checkbox]').isChecked());
    assert.ok(await steps.nth(2).locator('[type=checkbox]').isEnabled());
    await resume.click();await clean();
    assert.ok(await steps.nth(2).locator('h3').evaluate(node=>node===document.activeElement));
    assert.equal(await steps.nth(2).getAttribute('aria-current'),'step');
    await click('Coupe');
    await click('Contrôler les crans par taille');
    const waist=page.locator('.notch-check-results summary');
    assert.equal(await waist.count(),2);
    assert.match(await waist.first().innerText(),/Crans alignés · 0 mm/);
    assert.equal(await page.locator('.notch-check-card[open]').count(),2);
    await page.locator('.notch-check-results svg').first().waitFor();
    assert.equal(await page.locator('.notch-check-results [data-guide-edge="upper-front:4"]').count(),1);
    assert.equal(await page.locator('.notch-check-results [data-guide-edge="lower-front:0"]').count(),1);
    await click('Contrôle');
    await click('Contrôler les crans par taille');
    assert.equal(await page.locator('.notch-check-card[open]').count(),2);
    await page.locator('.notch-check-card svg').first().waitFor();
  },'fr-FR'));

test('shorts and wrap-skirt sewing tools calculate, compare, save and print',()=>workspace(
  async(page,click,clean)=>{
    const saved=()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    await click('Patron 2D');
    await page.getByLabel('Construction',{exact:true}).selectOption('sleepshorts');
    await click('Générer le patron');await click('Confection');
    const steps=page.locator('.sewing-step'),calculator=page.locator('.elastic-calculator');
    assert.equal(await steps.count(),7);
    const relaxed=calculator.getByLabel('Tour d’élastique confortable après assemblage (cm)',{exact:true});
    const joining=calculator.getByLabel('Chevauchement pour assembler l’élastique (cm)',{exact:true});
    await relaxed.fill('82');await relaxed.press('Tab');await clean();
    await joining.fill('2');await joining.press('Tab');await clean();
    const stretch=calculator.getByLabel('Étirement maximal testé (%)',{exact:true});
    await stretch.fill('10');await stretch.press('Tab');await clean();
    assert.match(await calculator.locator('table').innerText(),/84 cm/);
    assert.match(await calculator.locator('table').innerText(),/22\.0%/);
    assert.match(await calculator.locator('table').innerText(),/Vérifiez l’ajustement ou changez d’élastique/);
    await stretch.fill('60');await stretch.press('Tab');await clean();
    const comparator=page.locator('.edge-comparator');
    await comparator.getByLabel('Arête A',{exact:true}).selectOption('2');
    await comparator.getByLabel('Arête B',{exact:true}).selectOption('2');
    await click('Comparer les bords sélectionnés');
    assert.match(await comparator.locator('.edge-comparison-result').innerText(),/Compatible/);
    const sample=page.locator('.fabric-scrap-sample').first();
    await sample.getByLabel('Aiguille',{exact:true}).fill('Stretch 90/14');
    await sample.getByLabel('Aiguille',{exact:true}).press('Tab');await clean();
    await sample.getByLabel('Résultat de l’essai',{exact:true}).selectOption('good');await clean();
    await click('Imprimer la comparaison sur chute');
    assert.match(await page.locator('.fabric-scrap-print').innerText(),/Stretch 90\/14/);
    await click('Fermer le document');
    await click('Imprimer les gabarits de couture à taille réelle');
    assert.ok(await page.locator('.sewing-template-print .print-sheet').count()>1);
    assert.match(await page.locator('.sewing-template-print').innerText(),/50 × 50 mm/);
    await click('Fermer le document');await click('Appliquer au patron');
    let doc=await saved();
    assert.equal(doc.studio.tech.sewingProgress.setup.elasticRelaxed,'820');
    assert.equal(doc.studio.tech.sewingProgress.setup.elasticJoin,'20');
    assert.equal(doc.studio.tech.fabricTests[0].samples[0].needle,'Stretch 90/14');
    assert.equal(doc.studio.tech.fabricTests[0].samples[0].result,'good');
    await click('Patron 2D');
    await page.getByLabel('Construction',{exact:true}).selectOption('wrapskirt');
    await click('Générer le patron');await click('Confection');
    assert.equal(await page.locator('.sewing-step').count(),5);
    assert.equal(await page.locator('.elastic-calculator').count(),0);
    assert.equal(await page.locator('.sewing-step .sewing-seam-warning').count(),0);
    await page.locator('.sewing-step input[type=checkbox]').first().check();await clean();
    assert.equal(await page.locator('#sewing-progress-label').innerText(),'Progression : 1 / 5');
    await click('Imprimer le guide de confection');
    assert.equal(await page.locator('.sewing-print .assembly-step').count(),5);
    await click('Fermer le document');
    const remaining=page.locator('.sewing-step input[type=checkbox]');
    for(let i=1;i<5;i++)await remaining.nth(i).check();
    assert.ok(await page.getByText('Toutes les opérations de confection sont terminées.',{exact:true}).isVisible());
    assert.equal(await page.getByRole('button',{name:'Accéder à la prochaine opération',exact:true}).count(),0);
  },'fr-FR'));

test('localized garment selector generates the pieces for pull-on garments and the wrap skirt',()=>workspace(
  async(page,click)=>{
    const construction=page.getByLabel('Construction',{exact:true});
    const saved=()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    await click('Patron 2D');
    for(const [label,kind,ids] of [
      ['Pantalon de jogging','joggers',['front','back','waistband','ankle-cuff']],
      ['Jupe froncée','gatheredskirt',['front','back','waistband']],
      ['Short de nuit','sleepshorts',['front','back','waistband']],
      ['Jupe portefeuille','wrapskirt',['wrap-under','back','wrap-over','wrap-band']]
    ]) {
      await construction.selectOption({label});
      const rise=page.getByLabel('Correction de la profondeur de fourche (cm)',{exact:true});
      const overlap=page.getByLabel('Correction du recouvrement (cm)',{exact:true});
      assert.equal(await rise.isVisible(),kind==='sleepshorts');
      assert.equal(await overlap.isVisible(),kind==='wrapskirt');
      const adjustment=kind==='sleepshorts'?[rise,'riseAdjustment','-2']:
        kind==='wrapskirt'?[overlap,'overlapAdjustment','3.5']:null;
      if(adjustment) {
        const preview=page.locator('.draft-preview svg');
        const before=await preview.getAttribute('viewBox');
        await adjustment[0].fill(adjustment[2]);
        assert.notEqual(await preview.getAttribute('viewBox'),before);
      }
      await click('Générer le patron');await click('Appliquer au patron');
      const doc=await saved();
      assert.equal(doc.studio.design.kind,kind);
      assert.deepEqual(doc.pieces.map(p=>p.id),ids);
      assert.equal(doc.pieces.at(kind==='joggers'?-2:-1).name,
        kind==='wrapskirt'?'Ceinture à nouer':'Coulisse pour élastique');
      if(adjustment)assert.equal(doc.studio.design.options[adjustment[1]],Number(adjustment[2])*10);
    }
    await page.reload();await click('Patron 2D');
    assert.equal(await page.getByLabel('Correction du recouvrement (cm)',{exact:true}).inputValue(),'3.5');
  },'fr-FR'));

test('print overview maps page coordinates and opens the selected sheet',()=>workspace(
  async(page,click,clean,sample)=>{
    await click('Imprimer');
    const margin=page.getByLabel('Marge papier (cm)');
    await margin.fill('5');await margin.press('Tab');await clean();
    const sheets=page.locator('.print-sheets .print-sheet');
    const currentSheet=()=>page.locator('.print-sheets .print-sheet.current');
    let pageCount=await sheets.count();
    assert.ok(pageCount>1);
    assert.equal(await sheets.locator('svg').count(),1);
    await click('Vue d’ensemble');
    const mosaic=page.locator('.print-mosaic');
    assert.equal(await mosaic.isVisible(),true);
    await margin.fill('4');await margin.press('Tab');await clean();
    assert.equal(await mosaic.isVisible(),true);
    pageCount=await sheets.count();
    assert.equal(await mosaic.locator('.print-mosaic-tile').count(),pageCount);
    const grid=mosaic.locator('.print-mosaic-grid').first();
    assert.ok(Number(await grid.getAttribute('data-columns'))>1);
    const secondColumn=grid.locator('.print-mosaic-entry:has(.print-mosaic-tile[data-coordinate="B1"])');
    assert.equal(await secondColumn.evaluate(entry=>getComputedStyle(entry).gridColumnStart),'2');
    await secondColumn.click();await clean();
    assert.equal(await currentSheet().getAttribute('data-page-index'),'1');
    assert.equal(await mosaic.isHidden(),true);
    await click('Vue d’ensemble');
    await click('Vue feuille');
    assert.equal(await currentSheet().getAttribute('data-page-index'),'1');
    await click('Vue d’ensemble');
    await page.evaluate(()=>{
      window.print=()=>window.__printState={
        mosaicHidden:document.querySelector('.print-mosaic').hidden,
        sheetsHidden:document.querySelector('.print-sheets').hidden,
        selected:document.querySelectorAll('.print-sheet.selected-reprint').length
      };
    });
    const sheetCheck=page.locator('.print-mosaic-entry input[type=checkbox]').nth(1);
    await sheetCheck.check();
    assert.equal(await page.getByRole('button',{name:'Imprimer les feuilles sélectionnées'}).isEnabled(),true);
    await click('Imprimer les feuilles sélectionnées');
    assert.deepEqual(await page.evaluate(()=>window.__printState),{mosaicHidden:true,sheetsHidden:false,selected:1});
    const selectedPdf=await page.pdf({preferCSSPageSize:true});
    assert.equal(selectedPdf.toString('latin1').match(/\/Type \/Page\b/g).length,1);
    assert.equal(await sheets.locator('svg').count(),1);
    await click('Vue d’ensemble');
    await click('Imprimer / PDF');
    assert.deepEqual(await page.evaluate(()=>window.__printState),{mosaicHidden:true,sheetsHidden:false,selected:0});
    await click('Fermer l’impression');
    const example=JSON.parse(await readFile(resolve('..','..','examples','SeasonalWardrobe.patproj')));
    await page.evaluate(({project,estimates})=>
      window.chrome.webview.receive({data:{project,estimates,start:'print'}}),{project:example,estimates});
    await click('Workshop PDF pack');
    assert.equal(await page.locator('.workshop-pack h1').innerText(),'Workshop production pack');
    assert.ok(await page.locator('.workshop-pack .print-sheet').count()>1);
    assert.ok(await page.locator('.workshop-pack table').count()>=2);
    assert.equal(await page.locator('.print-view').count(),0);
    await page.locator('.workshop-pack .bar button').last().click();await clean();
    await page.evaluate(({project,estimates})=>{
      const bridge=window.chrome.webview;
      bridge.postMessage=message=>{window.__printMessage=message;};
      bridge.receive({data:{project,estimates,systemPrint:true,start:'print'}});
    },{project:sample,estimates});
    await click('Imprimer / PDF');
    assert.equal(await page.evaluate(()=>window.__printMessage),'print-pattern');
    await page.evaluate(()=>window.chrome.webview.receive({data:{printError:'Printer unavailable'}}));
    assert.equal(await page.locator('.print-view [role="alert"]').innerText(),'Printer unavailable');
  },'fr-FR'));

test('fitting stays navigable while solving and reuses a completed drape',()=>workspace(
  async(page,click)=>{
    const project=JSON.parse(await readFile(resolve('..','..','examples','SeasonalWardrobe.patproj')));
    await page.evaluate(project=>window.chrome.webview.receive({data:{project}}),project);
    let starts=0;
    let allowFirst;
    const first=new Promise(resolve=>{allowFirst=resolve;});
    await page.route('**/fitting.worker.js',async route=>{
      if(++starts===1)await first;
      await route.fallback();
    });
    const canvas=page.locator('.scene-frame canvas');
    const loading=page.getByText('Calculating drape…',{exact:true});
    try {
      const requested=page.waitForRequest('**/fitting.worker.js');
      await click('Fitting');
      await requested;
      await loading.waitFor();
      assert.equal(await canvas.count(),0);
      await click('Project');
      await loading.waitFor({state:'detached'});
      allowFirst();
      await click('Fitting');
      await canvas.waitFor();
      assert.equal(starts,2,'leaving the view should cancel the unfinished solve');
      await click('Project');
      const fitting=page.getByRole('button',{name:'Fitting',exact:true});
      assert.equal(await fitting.evaluate(button=>{
        button.click();
        return document.querySelectorAll('.scene-frame canvas').length;
      }),0,'cached scene assembly should not run in the navigation handler');
      await canvas.waitFor();
      assert.equal(starts,2,'reopening must reuse the completed solve');
    } finally {allowFirst();}
  },'en-US'));

test('fitting: profile updates, camera, maps, two-way selection, placement and synchronized comparison',()=>workspace(
  async(page,click,clean)=>{
    const field=name=>page.getByLabel(name,{exact:true});
    const doc=JSON.parse(await readFile(resolve('..','..','examples','SeasonalWardrobe.patproj')));
    const alt=structuredClone(doc.studio.models[0]);alt.id='other';alt.name='Second profile';alt.measurements.bust=105;
    delete alt.designation;
    doc.studio.models.push(alt);
    await page.evaluate(project=>window.chrome.webview.receive({data:{project,start:'mannequin'}}),doc);
    assert.ok(await field('Arm angle').isVisible(),'mannequin entry opens the editor directly');
    await click('Revisions');
    await field('Version name').fill('Before fitting changes');
    await click('Create snapshot');
    assert.ok(await field('Compare with').locator('option').count()>0,'snapshot should be visible in Revisions');
    await click('3D mannequin');
    assert.ok(await field('Find a measurement').isVisible());
    await field('Arms (°)').fill('21');
    assert.equal(await field('Arm angle').inputValue(),'21');
    await field('Head circumference (cm)').fill('57');
    await field('Find a measurement').fill('waist');
    assert.equal(await field('Head circumference (cm)').isVisible(),false);
    await field('Find a measurement').clear();
    assert.equal(await field('Head circumference (cm)').inputValue(),'57');
    await click('Update and fit');
    const maps=page.getByRole('group',{name:'Fit map',exact:true});
    assert.ok(await maps.getByRole('radio',{name:'Material',exact:true}).isChecked());
    const canvas=page.locator('.scene-frame canvas');
    const pick=async i=>{
      const box=await canvas.nth(i).boundingBox();
      await page.mouse.click(box.x+box.width*.55,box.y+box.height*.49);
      await clean();
    };
    await canvas.waitFor();
    assert.equal(await canvas.count(),1);
    const original=await canvas.screenshot();
    await click('Full view');
    assert.notDeepEqual(await canvas.screenshot(),original);
    await click('Frame garment');await click('Back');
    const originalCanvas=await canvas.elementHandle();
    await maps.getByRole('radio',{name:'Strain',exact:true}).press('Space');
    assert.ok(await originalCanvas.evaluate(el=>el.isConnected));
    assert.match(await page.locator('.map-legend').innerText(),/20%/);
    assert.ok(await page.locator('.fit-report-list').getByText('Peak strain',{exact:true}).isVisible());
    await pick(0);
    assert.equal(await field('Garment panel').inputValue(),'back');
    assert.ok(await field('Highlight in 3D').isChecked());
    await click('View piece in 2D');
    assert.equal(await field('Piece').inputValue(),'back');
    await click('Fitting');
    assert.equal(await field('Garment panel').inputValue(),'back');
    assert.equal(await page.getByText('Fitting notes by piece',{exact:true}).count(),1);
    await field('Toile iteration').fill('2');
    await field('Adjustment or alteration').fill('Raise shoulder 4 mm');
    await field('Fitting note').fill('Check sleeve drape.');
    await click('Save fitting note');
    const savedNote=page.getByText('Toile 2 · T-shirt back',{exact:true});
    await savedNote.waitFor();
    await field('Garment panel').selectOption('front');
    assert.equal(await savedNote.count(),0);
    await field('Garment panel').selectOption('back');
    await click('Delete fitting note');
    await field('Body').selectOption('ghost');await field('Grid').check();await field('Wireframe').check();
    assert.notDeepEqual(await canvas.screenshot(),original);
    await field('Wireframe').uncheck();await field('Grid').uncheck();await field('Body').selectOption('hidden');
    await field('Selected fabric').selectOption('wardrobe-linen');await clean();
    await field('Right (+X) (cm)').fill('1.27');
    await field('Display units').selectOption('in');
    assert.equal(await field('Right (+X) (in)').inputValue(),'0.5');
    await field('Garment panel').selectOption('front');
    await field('Up (+Y) (in)').fill('0.25');
    await field('Iterations').fill('25');await field('Gravity').fill('0.6');
    await click('Update fitting');
    await click('Front');await field('Draw on garment').selectOption('button');
    await pick(0);
    assert.match(await page.locator('footer').innerText(),/3D mark added to 2D piece: front/);
    await click('Compare the same garment');
    await canvas.nth(1).waitFor();
    assert.equal(await canvas.count(),2);
    const [left,right]=await Promise.all([canvas.first().boundingBox(),canvas.last().boundingBox()]);
    assert.ok(left.width>200&&Math.abs(left.width-right.width)<=1&&left.height===right.height);
    assert.ok(right.x+right.width<=page.viewportSize().width+1);
    assert.match(await page.locator('.scene-caption').last().innerText(),/Second profile/);
    assert.notEqual(await page.locator('.scene-caption span').first().innerText(),
      await page.locator('.scene-caption span').last().innerText());
    const compareVersion=field('Compare pattern version');
    assert.ok(await compareVersion.locator('option').count()>1,
      `a saved version should be available; options: ${await compareVersion.locator('option').allTextContents()}`);
    await compareVersion.selectOption({index:1});
    await click('Compare versions on same mannequin');
    await canvas.nth(1).waitFor();
    assert.equal(await canvas.count(),2);
    assert.match(await page.locator('.scene-caption').first().innerText(),/Current pattern/);
    assert.match(await page.locator('.scene-caption').last().innerText(),/Saved version/);
    assert.equal(await page.getByText(/Peak-strain change/).count(),1);
    await click('Back');await pick(1);
    assert.equal(await field('Garment panel').inputValue(),'back');
    await maps.getByRole('radio',{name:'Estimated contact',exact:true}).check();
    await click('End comparison');await canvas.waitFor();assert.equal(await canvas.count(),1);
    await field('Mesh detail').selectOption('detailed');
    await click('Update fitting');await clean();
    await canvas.waitFor();
    assert.equal(await canvas.count(),1);
    await click('Apply to pattern');await page.reload();await clean();
    const {studio}=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    assert.equal(studio.simulation.meshDetail,'detailed');
    assert.equal(studio.models[0].pose,21);assert.equal(studio.models[0].measurements.head,57);
    assert.equal(studio.models[0].measurement_sources.head,'measured');
    assert.equal(studio.fabricId,'wardrobe-linen');assert.equal(studio.modelId,doc.studio.modelId);
    assert.equal(studio.simulation.steps,25);assert.equal(studio.simulation.gravity,.6);
    assert.equal(studio.simulation.map,'contact');
    assert.deepEqual(studio.simulation.placement,{back:[12.7,0,0],front:[0,6.35,0]});
    assert.ok(studio.markings.some(mark=>mark.piece==='front'&&mark.kind==='button'));
    await click('Fitting');await field('Language').selectOption('fr-FR');
    assert.ok(await page.getByRole('group',{name:'Carte d’essayage',exact:true}).getByRole('radio',{checked:true})
      .evaluate(node=>node.value==='contact'));
    await click('Cadrer le vêtement');await click('Modifier les coutures');
    assert.equal(await page.locator('.seam-card').count(),2);
  },'en-US'));

test('3D export and static reimport retain millimetre dimensions across OBJ, glTF and GLB',()=>workspace(
  async(page,click,clean)=>{
    await click('Mannequin 3D');
    const upload=page.getByLabel('Maillage',{exact:true});
    await upload.setInputFiles({name:'test.obj',mimeType:'text/plain',buffer:Buffer.from('v 0 0 0\nv 25.4 0 0\nv 0 50.8 0\nf 1 2 3\n')});
    await page.getByText('Statique : test.obj').waitFor();
    for(const ext of ['glb','gltf']) {
      await page.getByLabel('Export',{exact:true}).selectOption(ext);
      const [file]=await Promise.all([page.waitForEvent('download'),click('Exporter la scène')]);
      await upload.setInputFiles({name:file.suggestedFilename(),mimeType:'application/octet-stream',buffer:await readFile(await file.path())});
      await page.getByText(`Statique : Modele.${ext}`).waitFor();await clean();
      await click('Appliquer au patron');
      const points=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')).studio.models[0].mesh.positions);
      for(const [axis,length] of [[0,25.4],[1,50.8]]) {
        const values=points.filter((_,i)=>i%3===axis);
        assert.ok(Math.abs(Math.max(...values)-Math.min(...values)-length)<.001);
      }
    }
    await click('Revenir au mannequin paramétrique');
    assert.equal(await page.locator('canvas').count(),1);
  }
));

test('3D preview renders distinct user-selectable lighting presets',()=>workspace(
  async(page,click)=>{
    await click('Mannequin 3D');
    const canvas=page.locator('.scene-frame canvas').first();
    await canvas.waitFor();
    const lighting=page.getByLabel('Éclairage',{exact:true}),renders=[];
    for(const preset of ['studio','soft','warm','dramatic']) {
      await lighting.selectOption(preset);
      renders.push(await canvas.screenshot());
    }
    assert.equal(new Set(renders.map(image=>image.toString('base64'))).size,4);
  }
));

test('WebView workspace: edit, generate, grade, cut, fit, apply and reload',()=>workspace(
  async(page,click,clean)=>{
    await click('Tailles');await click('Appliquer au modèle');
    await click('Mensurations');await click('Dupliquer');
    await page.getByLabel('Taille',{exact:true}).fill('83');
    await click('Enregistrer les mensurations');
    await click('Patron 2D');
    const visibility=page.getByLabel('Tissu · visible',{exact:true});
    await visibility.uncheck();await clean();
    assert.equal(await page.locator('svg path[data-piece]').count(),0);
    assert.equal(await page.locator('.measurements').count(),0);
    await visibility.check();await clean();
    await page.getByLabel('Construction',{exact:true}).selectOption('skirt');
    await click('Générer le patron');
    await page.getByLabel('Sélection uniquement').check();
    assert.equal(await page.locator('.measurements [data-owner="back"]').count(),0);
    const curved=page.locator('.measurements [data-owner="front"][data-segment="2"] polyline');
    assert.ok(await curved.evaluate(line=>line.points.length>2));
    await page.locator('path[data-piece="back"]').click();
    assert.equal(await page.locator('.measurements [data-owner="front"]').count(),0);
    assert.equal(await page.locator('.measurements [data-owner="back"]').count(),5);
    assert.equal(await page.locator('.segment-list td:nth-child(2)').count(),5);
    await page.getByLabel('Sélection uniquement').uncheck();
    await click('Gradation');await click('Superposer les tailles');
    await page.getByLabel('Isoler une taille',{exact:true}).waitFor();
    assert.equal(await page.locator('section > svg:not(.grading-anchor-map) path[data-piece]').count(),4);
    await click('Coupe');await click('Optimiser');await page.locator('.cut-layout .cutting-viewport > svg').waitFor();
    assert.equal(await page.locator('svg g').count(),4);
    await click('Matières');await click('Ajouter comme nouveau tissu');
    await click('Mannequin 3D');await click('Profil');
    await click('Essayage');await click('Face');
    assert.equal(await page.locator('canvas').count(),1);
    await click('Joindre la vue au dossier technique');
    await click('Dossier technique');
    assert.ok(await page.locator('.flats img').evaluate(img=>img.naturalWidth===1200));
    await page.getByLabel('Titre de l’étape').fill('Assembler');
    await page.getByLabel('Instruction',{exact:true}).fill('Épingler endroit contre endroit.');
    await click('Enregistrer cette étape');
    await click('Dossier technique PDF');
    assert.match(await page.locator('.print-report').innerText(),/Épingler/);
    assert.ok((await page.pdf({preferCSSPageSize:true})).length>2000);
    await click('Fermer le document');await click('Guide des tailles PDF');
    assert.doesNotMatch(await page.locator('.print-report').innerText(),/Épingler/);
    await click('Fermer le document');
    await click('Contrôle');await click('Contrôler et enregistrer');
    await click('Appliquer au patron');
    const result=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    assert.equal(result.studio.models.length,2);assert.equal(result.measurements.waist_cm,83);
    assert.equal(result.studio.design.kind,'skirt');assert.equal(result.pieces.length,2);
    await page.reload();await clean();
    await click('Projet');
    assert.equal(await page.locator('section path[data-piece]').count(),2);
  }
));

test('fabric sourcing and thread details survive reopen and appear in the tech pack exports',()=>workspace(
  async(page,click)=>{
    const fabricField=name=>page.locator('aside').getByLabel(name,{exact:true});
    const fill=(name,value)=>fabricField(name).fill(value);
    await click('Matières');
    await fabricField('Structure du tissu').selectOption({label:'Popeline'});
    await fill('Code de teinte fournisseur','042');
    await fill('Référence','POP-110');
    await fill('Lot de teinture','LOT-81');
    await fill('Finition du tissu','Mercerisée');
    await fill('Couleur hex (#RRGGBB)','#18304b');
    await fabricField('Couleur hex (#RRGGBB)').press('Tab');
    await fill('Longueur de jauge (mm)','100');
    await fill('Temps de maintien (s)','10');
    await fill('Charge chaîne (N)','5');
    await fill('Longueur chaîne sous charge (mm)','120');
    await fill('Longueur chaîne après relâchement (mm)','105');
    await fill('Charge trame (N)','5');
    await fill('Longueur trame sous charge (mm)','110');
    await fill('Longueur trame après relâchement (mm)','102');
    await click('Appliquer l’extension mesurée');
    assert.equal(await fabricField('Extension chaîne (%)').inputValue(),'20');
    assert.equal(await fabricField('Extension trame (%)').inputValue(),'10');
    await click('Modifier');
    await click('Dossier technique');
    const add=page.locator('.bom-new-item'),addField=name=>add.getByLabel(name,{exact:true});
    await addField('Type').selectOption({label:'Fil'});
    await addField('Article').fill('Surpiqûre marine');
    await addField('Type de fil').selectOption('topstitch');
    await addField('Titre du fil').fill('Tex 40');
    await addField('Usage prévu').fill('Surpiqûres visibles');
    await addField('Code de teinte fournisseur').fill('007');
    await addField('Indiquer une couleur').check();
    await addField('Couleur hex (#RRGGBB)').fill('#eecc00');
    await addField('Couleur hex (#RRGGBB)').press('Tab');
    assert.equal(await addField('Couleur').inputValue(),'#eecc00');
    await add.getByRole('button',{name:'Reprendre la couleur du tissu'}).click();
    assert.equal(await addField('Couleur').inputValue(),'#18304b');
    await click('Ajouter une fourniture');
    const savedItem=page.locator('.bom-editor .tool-group').first();
    await savedItem.getByLabel('Quantité',{exact:true}).fill('2');
    await addField('Type').selectOption({label:'Élastique'});
    await addField('Article').fill('Élastique de taille');
    await click('Ajouter une fourniture');
    await click('Enregistrer le dossier');await click('Appliquer au patron');
    const doc=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    assert.equal(doc.studio.fabrics[0].structure,'poplin');
    assert.equal(doc.studio.fabrics[0].colorCode,'042');
    assert.equal(doc.studio.fabrics[0].lot,'LOT-81');
    assert.equal(doc.studio.fabrics[0].stretchWarp,20);
    assert.equal(doc.studio.fabrics[0].stretchWeft,10);
    assert.equal(doc.studio.fabrics[0].calibration.method,'manual-strip-v1');
    assert.equal(doc.studio.fabrics[0].calibration.gaugeLengthMm,100);
    assert.deepEqual(doc.studio.tech.items.map(({type,quantity,color})=>[type,quantity,color]),
      [['thread',2,'#18304b'],['elastic',1,undefined]]);
    await page.reload();await click('Dossier technique');
    const supplies=page.locator('.techpack-shortcuts').getByRole('button',{name:/Fournitures ajoutées/});
    assert.equal(await supplies.locator('strong').innerText(),'2');
    await supplies.click();
    assert.equal(await page.locator(':focus').evaluate(node=>node.tagName==='SUMMARY'&&node.parentElement.open),true);
    await click('Dossier technique PDF');
    const printed=page.locator('.print-report');
    assert.match(await printed.innerText(),/Fil de surpiqûre · Tex 40 · Surpiqûres visibles/);
    assert.match(await printed.innerText(),/#18304b · 007/);
    assert.match(await printed.innerText(),/POP-110 · Lot de teinture : LOT-81/);
    await click('Fermer le document');
    const [download]=await Promise.all([page.waitForEvent('download'),click('Nomenclature CSV')]);
    const csv=await readFile(await download.path(),'utf8');
    assert.match(csv,/"Fil de surpiqûre","Tex 40","Surpiqûres visibles","#18304b","007"/);
    assert.match(csv,/"LOT-81","Mercerisée"/);
  },'fr-FR'));

test('thread profiles feed the fabric-scrap check, preserving only observed results',()=>workspace(
  async(page,click,clean)=>{
    await click('Fils');
    const library=page.locator('main');
    const profileField=name=>page.locator('aside').getByLabel(name,{exact:true});
    await profileField('Nom').fill('Surpiqûre atelier');
    await profileField('Type de fil').selectOption('topstitch');
    await profileField('Titre du fil (Tex)').fill('55');
    await profileField('Type d’aiguille').fill('Jeans 100/16');
    await click('Ajouter un profil de fil');
    assert.equal(await library.locator('.thread-visual-card').filter({hasText:'Surpiqûre atelier · Tex 55'}).count(),1);
    await click('Gradation');await click('Superposer les tailles');
    await page.locator('.grading-pom-table').waitFor();
    await click('Confection');
    await click('Contrôle qualité du fil et de la couture');
    assert.equal(await page.locator('.fabric-scrap-card h3:focus').count(),1);
    const sample=page.locator('.fabric-scrap-sample').first();
    const field=name=>sample.getByLabel(name,{exact:true});
    assert.equal(await field('Profil de fil').locator('option:checked').innerText(),'Surpiqûre atelier · Tex 55');
    await field('Taille du vêtement').selectOption('X');await clean();
    await field('Profil de fil').selectOption({label:'Surpiqûre atelier · Tex 55'});
    assert.match(await sample.getByRole('status').innerText(),/Fil à usage spécifique/);
    await sample.getByRole('button',{name:'Appliquer le profil de fil',exact:true}).click();await clean();
    assert.equal(await field('Fil').inputValue(),'Surpiqûre atelier · Tex 55');
    assert.equal(await field('Aiguille').inputValue(),'Jeans 100/16');
    assert.equal(await field('Résultat de l’essai').inputValue(),'untested');
    await field('Résultat de l’essai').selectOption('broken');await clean();
    await click('Fils');
    await page.locator('.thread-visual-card').filter({hasText:'Tex 20'}).first().click();
    await click('Appliquer au patron');await page.reload();await click('Confection');
    assert.equal(await field('Profil de fil').locator('option:checked').innerText(),'Surpiqûre atelier · Tex 55');
    assert.equal(await field('Taille du vêtement').inputValue(),'X');
    assert.equal(await field('Résultat de l’essai').inputValue(),'broken');
    await click('Imprimer la comparaison sur chute');
    assert.match(await page.locator('.fabric-scrap-print').innerText(),/Surpiqûre atelier · Tex 55/);
    assert.match(await page.locator('.fabric-scrap-print').innerText(),/Le fil casse/);
    await click('Fermer le document');
    await field('Taille du vêtement').selectOption('Y');await clean();
    assert.equal(await field('Résultat de l’essai').inputValue(),'untested');
  }
));

test('illustrated fabric catalogue adds textured fabrics, converts yardage and threads have their own tab',()=>workspace(
  async(page,click)=>{
    await click('Fabrics');
    const before=await page.locator('.fabric-visual-card').count();
    assert.ok(await page.locator('.fabric-visual-card img.fabric-visual-sample').count()===before);
    const catalog=page.locator('.fabric-catalog-card');
    assert.ok(await catalog.count()>=100);
    assert.match(await page.locator('.fabric-category img').nth(1).getAttribute('src'),/^data:image\/webp;base64,/);
    const tile=name=>page.getByRole('button',{name,exact:true});
    assert.equal(await tile('My fabrics').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('.fabric-catalog-card:not([hidden])').count(),0);
    await click('Sheers');
    assert.deepEqual(await page.locator('.fabric-catalog-card:not([hidden]) strong').allInnerTexts(),
      ['Cotton voile','Chiffon','Georgette','Organza','Silk organza']);
    assert.match(await page.locator('.fabric-catalog-card:not([hidden]) img').first().getAttribute('src'),/^data:image\/webp;base64,/);
    assert.equal(await page.locator('.fabric-visual-card:not([hidden])').count(),0);
    await click('Home and upholstery');
    assert.equal(await page.locator('.fabric-catalog-card:not([hidden])').count(),6);
    assert.deepEqual(await page.locator('.fabric-catalog-card:not([hidden]) strong').allInnerTexts(),
      ['Upholstery jacquard','Chenille upholstery','Tapestry','Upholstery velvet','Upholstery canvas','Bouclé']);
    await click('Performance and outdoor');
    assert.equal(await page.locator('.fabric-catalog-card:not([hidden])').count(),6);
    assert.ok(await page.locator('.fabric-catalog-card:not([hidden]) img').count()===6);
    await click('Occasion and costume');
    assert.equal(await page.locator('.fabric-catalog-card:not([hidden])').count(),6);
    await click('Denim and workwear');
    const catalogueCard=name=>catalog.filter({has:page.getByText(name,{exact:true})});
    const raw=catalogueCard('Raw indigo denim'), washed=catalogueCard('Stonewashed denim');
    const rawTexture=await raw.locator('img').getAttribute('src');
    assert.match(rawTexture,/^data:image\/webp;base64,/);
    assert.notEqual(await washed.locator('img').getAttribute('src'),rawTexture);
    await raw.click();
    assert.equal(await page.locator('.fabric-variants h3').innerText(),'Variants of Raw indigo denim');
    await click('Broken twill');
    assert.equal(await page.locator('.fabric-active h2').innerText(),'Raw indigo denim · Broken twill');
    assert.notEqual(await page.locator('.fabric-active img').getAttribute('src'),rawTexture);
    await page.getByLabel('Find a fabric',{exact:true}).fill('denim');
    assert.ok(await washed.isVisible());
    await catalogueCard('Denim').click();
    assert.equal(await tile('Wovens').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('.fabric-variants h3').innerText(),'Variants of Denim');
    assert.equal(await page.locator('.fabric-active small').first().innerText(),'Catalogue example');
    assert.equal(await page.locator('.fabric-catalog-card[aria-pressed=true] strong').innerText(),'Denim');
    assert.equal(await page.locator('.fabric-visual-card[aria-pressed=true]').count(),0);
    assert.ok(await page.getByRole('button',{name:'Edit fabric',exact:true}).isDisabled());
    await click('Fabric color #c62828');
    await click('Pinstripe');
    await click('Broken twill');
    assert.equal(await page.locator('.fabric-active h2').innerText(),'Denim · Broken twill · Pinstripe');
    for(const name of ['Fabric color #c62828','Pinstripe','Broken twill'])
      assert.equal(await page.getByRole('button',{name,exact:true}).getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('aside').getByLabel('Fabric structure',{exact:true}).inputValue(),'twill');
    assert.equal(await page.locator('aside').getByLabel('Color',{exact:true}).inputValue(),'#c62828');
    await click('Sheers');
    assert.equal(await page.locator('.fabric-variants').count(),0);
    assert.equal(await page.locator('.fabric-active small').first().innerText(),'Selected fabric');
    await catalog.filter({hasText:'Chiffon'}).click();
    assert.equal(await page.locator('.fabric-variants h3').innerText(),'Variants of Chiffon');
    const weave=page.getByRole('group',{name:'Weave',exact:true});
    assert.equal(await weave.count(),0);
    assert.equal(await page.getByRole('button',{name:'Striped',exact:true}).getAttribute('aria-pressed'),'false');
    await click('My fabrics');
    assert.equal(await page.locator('.fabric-variants h3').innerText(),`Variants of ${await page.locator('.fabric-active h2').innerText()}`);
    await click('Wovens');
    await catalogueCard('Denim').click();
    await page.locator('aside').getByLabel('Name',{exact:true}).fill('Selvedge denim');
    await click('Add as new fabric');
    assert.equal(await tile('My fabrics').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('.fabric-visual-card').count(),before+1);
    assert.equal(await page.locator('.fabric-active h2').innerText(),'Selvedge denim');
    assert.equal(await page.locator('.fabric-catalog-card[aria-pressed=true]').count(),0);
    assert.match(await page.locator('.fabric-active img').getAttribute('src'),/^data:image\/webp;base64,/);
    assert.equal(await page.locator('aside').getByLabel('Weight (g/m²)',{exact:true}).inputValue(),'340');
    assert.equal(await page.locator('.fabric-variants h3').innerText(),'Variants of Selvedge denim');
    assert.ok(await weave.getByRole('button',{name:'Broken twill',exact:true}).isVisible());
    const yardage=page.locator('.yardage-panel');
    await yardage.getByLabel('Yards',{exact:true}).fill('2.5');
    assert.equal(await yardage.getByLabel('Meters',{exact:true}).inputValue(),'2.286');
    assert.equal(await yardage.locator('output').innerText(),'90 in · 228.6 cm');
    await yardage.getByLabel('Meters',{exact:true}).fill('0.9144');
    assert.equal(await yardage.getByLabel('Yards',{exact:true}).inputValue(),'1');
    assert.deepEqual(await yardage.locator('tr').filter({hasText:/^1\/8/}).locator('td').allInnerTexts(),['1/8','4.5','11.43','0.114']);
    assert.equal(await page.locator('main').getByText('Thread library',{exact:true}).count(),0);
    await click('Threads');
    assert.equal(await page.locator('.thread-active svg.thread-spool').count(),1);
    assert.match(await page.locator('.thread-active [role=status]').innerText(),/Selected fabric: Selvedge denim[\s\S]*Tex 35–45/);
    const threadCards=await page.locator('.thread-visual-card').count();
    assert.ok(threadCards>=27);
    assert.equal(await page.locator('.thread-visual-card .thread-badge').count(),threadCards);
    await click('Overlock and serger');
    assert.ok(await page.locator('.thread-visual-card:not([hidden])').filter({hasText:'Activewear overlock thread'}).isVisible());
    assert.ok(!await page.getByRole('group',{name:'Thread type',exact:true}).getByRole('button',{name:'Topstitching thread',exact:true}).isVisible());
    await click('All thread categories');
    await click('General sewing');
    assert.ok(await page.locator('.thread-visual-card:not([hidden])').count()>=10);
    await click('All thread categories');
    await click('Topstitching thread');
    const copper=page.locator('.thread-visual-card:not([hidden])').filter({hasText:'Copper jeans topstitching thread'});
    await copper.click();
    assert.equal(await page.locator('aside').getByLabel('Thread size (Tex)',{exact:true}).inputValue(),'70');
    await page.locator('.thread-visual-card').filter({has:page.getByText('Topstitching thread · Tex 60',{exact:true})}).click();
    assert.equal(await page.locator('.thread-active h2').innerText(),'Topstitching thread · Tex 60');
    await click('All types');
    await page.locator('aside').getByLabel('Name',{exact:true}).fill('Jeans gold');
    const palette=page.getByRole('group',{name:'Thread colors',exact:true});
    assert.equal(await palette.getByRole('group').count(),7);
    assert.equal(await palette.getByRole('button').count(),80);
    await click('Thread color #ffb300');
    assert.equal(await palette.getByRole('button',{name:'Thread color #ffb300',exact:true}).getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('.thread-color-readout').innerText(),'#FFB300');
    assert.equal(await page.locator('aside').getByLabel('Color',{exact:true}).inputValue(),'#ffb300');
    assert.equal(await page.locator('.thread-active h2').innerText(),'Topstitching thread · Tex 60');
    await click('Add thread profile');
    assert.equal(await page.locator('.thread-active h2').innerText(),'Jeans gold · Tex 60');
    const activeCard=page.locator('.thread-visual-card[aria-pressed=true]');
    const swatch=activeCard.locator('.thread-card-swatch');
    assert.equal(await swatch.evaluate(node=>getComputedStyle(node).backgroundColor),'rgb(255, 179, 0)');
    const activeChip=palette.getByRole('button',{name:'Thread color #ffb300',exact:true});
    for(const theme of ['light','dark']) {
      await page.locator('#theme').selectOption(theme);
      for(const control of [activeCard,activeChip]) {
        assert.deepEqual(await control.evaluate(button=>{
          const buttonStyle=getComputedStyle(button),imageStyle=getComputedStyle(button.querySelector('svg'));
          return [buttonStyle.borderTopWidth,buttonStyle.backgroundColor,imageStyle.backgroundColor];
        }),['0px','rgba(0, 0, 0, 0)','rgba(0, 0, 0, 0)']);
      }
    }
    const categories=page.getByRole('group',{name:'Thread category',exact:true});
    for(const width of [1280,320]) {
      await page.setViewportSize({width,height:900});
      const layout=await buttonRows(categories);
      assert.ok(layout.centered&&(width!==320||layout.count>1));
      assert.ok((await buttonRows(page.locator('.thread-actions'))).centered);
      assert.ok((await buttonRows(page.locator('.thread-gallery'))).centered);
    }
  },'en-US'));

test('new fabrics generate persistent visual variants without overwriting the original',()=>workspace(
  async(page,click)=>{
    const stored=()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')).studio);
    const hero=page.locator('.fabric-active');
    const form=name=>page.locator('aside').getByLabel(name,{exact:true});
    const group=name=>page.getByRole('group',{name,exact:true});
    await click('Fabrics');
    await form('Name').fill('Studio rib');
    await form('Fabric structure').selectOption('rib');
    await form('Supplier shade code').fill('S-144');
    await click('Add as new fabric');
    await click('Apply to pattern');
    const before=await stored();
    const rib=before.fabrics.find(fabric=>fabric.id===before.fabricId);
    const originalImage=await hero.locator('img').getAttribute('src');
    assert.equal(await page.locator('.fabric-variants h3').innerText(),'Variants of Studio rib');
    assert.equal(await group('Weave').count(),0);
    await click('Fabric color #c62828');
    await group('Style').getByRole('button',{name:'Striped',exact:true}).click();
    assert.equal(await hero.locator('small').first().innerText(),'Variant preview');
    assert.equal(await form('Fabric structure').inputValue(),'rib');
    assert.equal(await form('Selected fabric').inputValue(),rib.id);
    assert.equal(await page.locator('.fabric-visual-card').count(),before.fabrics.length);
    const previewImage=await hero.locator('img').getAttribute('src');
    assert.notEqual(previewImage,originalImage);
    await click('Use this fabric');
    await click('Apply to pattern');await page.reload();await click('Fabrics');
    const after=await stored(),variant=after.fabrics.find(fabric=>fabric.id===after.fabricId);
    assert.equal(after.fabrics.length,before.fabrics.length+1);
    assert.deepEqual(after.fabrics.find(fabric=>fabric.id===rib.id),rib);
    assert.equal(variant.image,previewImage);
    assert.deepEqual([variant.structure,variant.color,variant.imageColor],['rib','#c62828','#c62828']);
    assert.equal(variant.colorCode,undefined);
    assert.equal(await group('Style').getByRole('button',{name:'Striped',exact:true}).getAttribute('aria-pressed'),'true');
    assert.equal(await group('Weave').count(),0);
    await form('Selected fabric').selectOption(rib.id);
    assert.equal(await hero.locator('img').getAttribute('src'),originalImage);
  },'en-US'));

test('coated fabrics only offer compatible variants in the catalogue and after saving',()=>workspace(
  async(page,click,clean)=>{
    await click('Fabrics');
    const filter=page.getByLabel('Find a fabric',{exact:true});
    const card=name=>page.locator('.fabric-catalog-card').filter({has:page.getByText(name,{exact:true})});
    const panel=page.locator('.fabric-variants'),structure=page.locator('aside').getByLabel('Fabric structure',{exact:true});
    const assertColorOnly=async()=>{
      assert.equal(await panel.getByRole('group',{name:'Weave',exact:true}).count(),0);
      assert.equal(await panel.getByRole('group',{name:'Style',exact:true}).count(),0);
      assert.ok(await panel.getByRole('button',{name:'Fabric color #c62828',exact:true}).isVisible());
    };
    for(const [query,name] of [['leather','Leather'],['suede','Faux suede'],['ripstop','Reflective ripstop'],['pvc','Upholstery vinyl']]) {
      await filter.fill(query);
      await card(name).click();
      await assertColorOnly();
    }
    assert.deepEqual(await structure.locator('option').evaluateAll(options=>options.map(option=>option.value)),['','other']);
    await click('Fabric color #c62828');
    await click('Use this fabric');await clean();
    await click('Apply to pattern');await page.reload();await click('Fabrics');
    await assertColorOnly();
    assert.equal(await structure.inputValue(),'other');
    const saved=await page.evaluate(()=>{
      const {fabrics,fabricId}=JSON.parse(sessionStorage.getItem('project')).studio;
      return fabrics.find(fabric=>fabric.id===fabricId);
    });
    assert.deepEqual([saved.category,saved.color,saved.swatch.pattern,saved.swatch.style],['Vinyl','#c62828','vinyl','solid']);
    await filter.fill('quilted');
    await card('Cotton quilted fabric').click();
    await assertColorOnly();
    assert.equal(await structure.inputValue(),'other');
  },'en-US'));

test('selected textiles stay in sync between libraries, fitting and machine designers after reload',()=>workspace(
  async(page,click,clean)=>{
    const doc=JSON.parse(await readFile(resolve('..','..','examples','SeasonalWardrobe.patproj')));
    const {studio}=doc;
    const denim=studio.fabrics.find(fabric=>fabric.id==='wardrobe-denim');
    studio.variants=[{id:'linen-preview',name:'Linen preview',fabricId:'wardrobe-linen'}];
    studio.variantId='linen-preview';
    await page.evaluate(project=>window.chrome.webview.receive({data:{project,start:'fit'}}),doc);
    await click('Fitting');
    const field=name=>page.locator('aside').getByLabel(name,{exact:true});
    const maps=page.getByRole('group',{name:'Fit map',exact:true});
    const material=maps.getByRole('radio',{name:'Material',exact:true});
    const strain=maps.getByRole('radio',{name:'Strain',exact:true});
    const canvas=page.locator('.scene-frame canvas');
    const preview=page.getByText(/^Colorway preview:/);
    await preview.waitFor();
    await strain.check();
    assert.ok(await strain.isChecked());
    await click('Fabrics');
    await field('Selected fabric').selectOption(denim.id);await clean();
    await click('Threads');
    assert.match(await page.locator('.thread-active [role=status]').innerText(),/Selected fabric: Indigo denim/);
    await page.locator('.thread-visual-card').filter({hasText:'Copper jeans topstitching thread'}).click();await clean();
    await click('Fitting');
    assert.equal(await field('Selected fabric').inputValue(),denim.id);
    assert.equal(await preview.count(),0);
    assert.equal(await field('Selected thread').inputValue(),'denim-copper');
    await material.waitFor();
    assert.ok(await material.isChecked());
    await page.getByLabel('Body',{exact:true}).selectOption('hidden');
    const redStitchPixels=async()=>page.evaluate(async base64=>{
      const image=new Image();image.src=`data:image/png;base64,${base64}`;await image.decode();
      const canvas=document.createElement('canvas');
      canvas.width=image.width;canvas.height=image.height;
      const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
      const {data}=ctx.getImageData(0,0,canvas.width,canvas.height);
      let total=0;
      for(let i=0;i<data.length;i+=4)
        if(data[i]>160&&data[i+1]<90&&data[i+2]<90)total++;
      return total;
    },(await canvas.screenshot()).toString('base64'));
    const before=await redStitchPixels();
    await strain.check();
    await field('Selected thread').selectOption('embroidery-poly');await clean();
    await material.waitFor();
    assert.ok(await material.isChecked());
    assert.ok(await redStitchPixels()>before+10,'red seam stitches appear on the rendered garment');
    await click('Embroidery');
    assert.equal(await page.locator('.machine-toolbar').getByLabel('Color',{exact:true}).inputValue(),'#e53935');
    await click('Overlocker');
    assert.ok(await page.locator('aside').getByText(`Selected fabric: ${denim.name}`,{exact:true}).isVisible());
    await click('Save project');await page.reload();await click('Threads');
    assert.equal(await page.locator('.thread-visual-card[aria-pressed=true] strong').innerText(),'Polyester embroidery thread · Tex 27');
    await click('Fitting');
    assert.equal(await field('Selected thread').inputValue(),'embroidery-poly');
    assert.equal(await field('Selected fabric').inputValue(),denim.id);
  },'en-US'));

test('fitting renders the selected fabric, even after reselecting it from a colorway preview',()=>workspace(
  async(page,click,clean)=>{
    const doc=JSON.parse(await readFile(resolve('..','..','examples','SeasonalWardrobe.patproj')));
    const {studio}=doc;
    const original=studio.fabrics.find(fabric=>fabric.id===studio.fabricId);
    original.color='#00bb40';
    studio.variants=[{id:'linen-preview',name:'Linen preview',fabricId:'wardrobe-linen',color:'#003bbf'}];
    studio.variantId='linen-preview';
    await page.evaluate(project=>window.chrome.webview.receive({data:{project,start:'fit'}}),doc);
    await click('Fitting');
    const canvas=page.locator('.scene-frame canvas'),field=name=>page.locator('aside').getByLabel(name,{exact:true});
    const material=page.getByRole('radio',{name:'Material',exact:true});
    const preview=page.getByText(/^Colorway preview:/);
    const pixels=async()=>page.evaluate(async base64=>{
      const image=new Image();image.src=`data:image/png;base64,${base64}`;await image.decode();
      const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
      const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
      const {data}=ctx.getImageData(0,0,canvas.width,canvas.height),counts={green:0,blue:0,magenta:0};
      for(let i=0;i<data.length;i+=4) {
        const r=data[i],g=data[i+1],b=data[i+2];
        if(g>85&&g>r+55&&g>b+35)counts.green++;
        if(b>85&&b>r+55&&b>g+25)counts.blue++;
        if(r>85&&b>65&&r>g+55&&b>g+35)counts.magenta++;
      }
      return counts;
    },(await canvas.screenshot()).toString('base64'));
    await preview.waitFor();
    await material.check();
    await page.getByLabel('Body',{exact:true}).selectOption('hidden');
    assert.ok((await pixels()).blue>1000);
    await click('Fabrics');
    await page.locator('.fabric-visual-card[aria-pressed=true]').click();await clean();
    await click('Fitting');
    await canvas.waitFor();
    assert.equal(await field('Selected fabric').inputValue(),original.id);
    assert.equal(await preview.count(),0);
    assert.ok((await pixels()).green>1000);

    await click('Fabrics');
    await click('Wovens');
    await page.locator('.fabric-catalog-card').filter({has:page.getByText('Denim',{exact:true})}).click();
    const custom=page.getByLabel('Custom color',{exact:true});
    await custom.fill('#db008f');
    await click('Use this fabric');
    const saved=await field('Selected fabric').inputValue();
    assert.notEqual(saved,original.id);
    await click('Fitting');
    await canvas.waitFor();
    assert.equal(await field('Selected fabric').inputValue(),saved);
    assert.ok((await pixels()).magenta>1000);
    await click('Fabrics');
    await field('Color').fill('#00bb40');
    await click('Edit fabric');
    await click('Fitting');
    await canvas.waitFor();
    assert.equal(await field('Selected fabric').inputValue(),saved);
    const [scene]=await Promise.all([page.waitForEvent('download',{timeout:10000}),click('Export scene')])
      .catch(async error=>{await clean();throw error;});
    const glb=await readFile(await scene.path());
    const gltf=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)));
    assert.ok(gltf.materials.some(material=>material.pbrMetallicRoughness?.baseColorTexture),
      'the recolored fabric still has its texture');
    const recolored=await pixels();
    assert.ok(recolored.green>1000&&recolored.magenta<100);
  },'en-US'));

test('fitting follows fabric and thread previews without replacing the saved project textiles',()=>workspace(
  async(page,click,clean)=>{
    await page.evaluate(project=>window.chrome.webview.receive({data:{project,start:'fitting'}}),starterProject());
    const canvas=page.locator('.scene-frame canvas'),legend=page.locator('.map-legend');
    await legend.getByText('Cotton jersey (estimate) · 190 g/m²',{exact:true}).waitFor();
    await page.getByRole('radio',{name:'Strain',exact:true}).check();
    await click('Fabrics');await click('Wovens');
    await page.locator('.fabric-catalog-card').filter({has:page.getByText('Denim',{exact:true})}).click();
    await page.getByLabel('Custom color',{exact:true}).fill('#db008f');
    await click('Threads');
    await page.locator('.thread-visual-card').filter({hasText:'Copper jeans topstitching thread'}).click();await clean();
    await click('Thread color #039be5');
    await click('Fitting');
    await legend.getByText('Denim · 340 g/m²',{exact:true}).waitFor();
    await legend.getByText('Thread color preview: #039BE5',{exact:true}).waitFor();
    assert.ok(await page.getByRole('radio',{name:'Material',exact:true}).isChecked());
    await page.getByLabel('Body',{exact:true}).selectOption('hidden');
    const pixels=await page.evaluate(async base64=>{
      const image=new Image();image.src=`data:image/png;base64,${base64}`;await image.decode();
      const bitmap=document.createElement('canvas');bitmap.width=image.width;bitmap.height=image.height;
      const ctx=bitmap.getContext('2d');ctx.drawImage(image,0,0);
      const {data}=ctx.getImageData(0,0,bitmap.width,bitmap.height),counts={magenta:0,blue:0};
      for(let i=0;i<data.length;i+=4) {
        const r=data[i],g=data[i+1],b=data[i+2];
        if(r>85&&b>65&&r>g+55&&b>g+35)counts.magenta++;
        if(b>160&&g>100&&r<50)counts.blue++;
      }
      return counts;
    },(await canvas.screenshot()).toString('base64'));
    assert.ok(pixels.magenta>1000&&pixels.blue>10,JSON.stringify(pixels));
    await click('Apply to pattern');
    const stored=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')).studio);
    assert.equal(stored.fabricId,'jersey');
    assert.equal(stored.fabrics.length,1);
    assert.equal(stored.threadId,'denim-copper');
    await click('Show selected fabric');
    await legend.getByText('Cotton jersey (estimate) · 190 g/m²',{exact:true}).waitFor();
    await click('Show selected thread');
    await legend.getByText('Copper jeans topstitching thread · Tex 70',{exact:true}).waitFor();
  },'en-US'));

test('embroidery and overlocker designers persist project settings and export usable files',()=>workspace(
  async(page,click,clean)=>{
    const exportFile=async name=>{
      const [file]=await Promise.all([page.waitForEvent('download'),click(name)]);
      return {name:file.suggestedFilename(),data:await readFile(await file.path())};
    };
    const field=(root,name)=>page.locator(root).getByLabel(name,{exact:true});
    await click('Embroidery');
    assert.ok(await page.getByRole('button',{name:'Export Tajima DST',exact:true}).isDisabled());
    const stitchLibrary=page.getByRole('group',{name:'Embroidery stitch library',exact:true});
    const preset=title=>stitchLibrary.getByRole('button').filter({has:page.getByText(title,{exact:true})});
    assert.equal(await stitchLibrary.locator('svg').count(),12);
    await preset('Basting stitch').click();
    assert.equal(await field('.embroidery-stitch-settings','Stitch length (mm)').count(),0);
    assert.equal(await preset('Basting stitch').getAttribute('aria-pressed'),'true');
    await page.locator('.embroidery-panels summary').getByText('Hoop settings',{exact:true}).click();
    await field('.embroidery-panels','Hoop width (mm)').fill('120');
    await click('Apply hoop settings');
    const hoop=page.getByRole('img',{name:'Embroidery hoop',exact:true});
    assert.equal(await hoop.getAttribute('viewBox'),'0 0 120 100');
    await hoop.click();
    await field('.machine-toolbar','X (mm)').fill('70');
    await click('Add point');
    await click('Finish stitch block');
    await preset('Open tatami fill').click();
    assert.equal(await page.locator('.embroidery-stitch-settings strong').innerText(),'Open tatami fill');
    await field('.machine-toolbar','Color').fill('#ab1234');
    await click('Stamp');await click('Star');await hoop.click();
    assert.equal(await page.locator('.machine-blocks li').count(),2);
    const dst=await exportFile('Export Tajima DST');
    assert.equal(dst.name,'embroidery.dst');
    assert.match(dst.data.subarray(0,512).toString('ascii'),/\rCO: +1\r/);
    assert.deepEqual([...dst.data.subarray(-3)],[0,0,243]);
    const csv=await exportFile('Export thread order CSV');
    assert.equal(csv.data.toString(),'Order,Color\r\n1,#166d82\r\n2,#ab1234\r\n');
    const design=await exportFile('Export embroidery design JSON');
    assert.equal(JSON.parse(design.data).design.blocks[1].spacing,1);
    await page.locator('.machine-blocks li').first().getByRole('button',{name:'Remove',exact:true}).click();
    assert.equal(await page.locator('.machine-blocks li').count(),1);
    assert.ok(await field('.embroidery-panels','Hoop width (mm)').isVisible());
    await field('.embroidery-panels','Import embroidery design').and(page.locator('input')).setInputFiles({name:design.name,mimeType:'application/json',buffer:design.data});
    await page.waitForFunction(()=>document.querySelectorAll('.machine-blocks li').length===2);
    await click('2. Tatami fill');
    await click('Zoom in');
    assert.notEqual(await hoop.getAttribute('viewBox'),'0 0 120 100');
    await click('Fit hoop');
    assert.equal(await hoop.getAttribute('viewBox'),'0 0 120 100');
    await click('Show jump stitches');
    assert.ok(await hoop.locator('.embroidery-travels').isVisible());
    const photo=await page.evaluate(()=>{
      const canvas=document.createElement('canvas');canvas.width=canvas.height=10;
      const ctx=canvas.getContext('2d');ctx.fillStyle='#336699';ctx.fillRect(0,0,10,10);
      return canvas.toDataURL().split(',')[1];
    });
    await page.locator('.embroidery-panels summary').getByText('Reference photo',{exact:true}).click();
    await field('.embroidery-panels','Load reference photo').and(page.locator('input')).setInputFiles({name:'motif.png',mimeType:'image/png',buffer:Buffer.from(photo,'base64')});
    await hoop.locator('image[href^="data:image/"]').waitFor({state:'attached'});
    await field('.embroidery-inspector','Move X (mm)').fill('5');
    await click('Transform stitch block');
    await click('Duplicate stitch block');
    const transformed=JSON.parse((await exportFile('Export embroidery design JSON')).data).design;
    const original=JSON.parse(design.data).design.blocks[1];
    assert.equal(Object.hasOwn(transformed,'reference'),false);
    assert.deepEqual(transformed.blocks[1].points,original.points.map(([x,y])=>[Math.round((x+5)*10)/10,y]));
    assert.deepEqual(transformed.blocks[2],transformed.blocks[1]);
    await page.locator('.machine-blocks li').last().getByRole('button',{name:'Remove',exact:true}).click();
    await hoop.scrollIntoViewIfNeeded();
    const [start,end]=await hoop.evaluate((svg,[x,y])=>[x,x+5].map(x=>{
      const point=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());return [point.x,point.y];
    }),transformed.blocks[1].points[0]);
    await page.mouse.move(...start);await page.mouse.down();await page.mouse.move(...end,{steps:4});await page.mouse.up();
    await clean();
    const dragged=JSON.parse((await exportFile('Export embroidery design JSON')).data).design.blocks[1];
    assert.ok(Math.abs(dragged.points[0][0]-transformed.blocks[1].points[0][0]-5)<=.15);
    await click('Overlocker');
    const overlockLibrary=page.getByRole('group',{name:'Overlock stitch library',exact:true});
    assert.equal(await overlockLibrary.locator('svg').count(),6);
    assert.ok((await buttonRows(overlockLibrary)).centered);
    await page.setViewportSize({width:320,height:900});
    assert.ok((await buttonRows(overlockLibrary)).centered);
    assert.ok((await buttonRows(page.locator('section .overlock-actions'))).centered);
    await page.setViewportSize({width:1280,height:720});
    const safety=overlockLibrary.getByRole('button').filter({has:page.getByText('5-thread safety stitch',{exact:true})});
    await safety.click();
    assert.equal(await safety.getAttribute('aria-pressed'),'true');
    assert.equal(await field('aside','Stitch type').inputValue(),'safety5');
    await field('aside','Machine model').fill('Five-thread sample');
    await field('aside','Chain stitch looper tension').fill('3.5');
    await click('Save overlocker setup');
    const profile=await exportFile('Export overlocker setup JSON');
    assert.equal(JSON.parse(profile.data).setup.tensions.chainLooper,3.5);
    const template=await exportFile('Export test template SVG');
    const structure=await page.evaluate(content=>{
      const doc=new DOMParser().parseFromString(content,'image/svg+xml'),svg=doc.documentElement;
      return [svg.localName,svg.getAttribute('width'),svg.querySelectorAll('.overlock-diagram path').length];
    },template.data.toString());
    assert.deepEqual(structure,['svg','210mm',5]);
    await field('aside','Stitch type').selectOption('rolled2');
    assert.equal(await field('aside','Chain stitch looper tension').count(),0);
    await field('aside','Import overlocker setup').setInputFiles({name:profile.name,mimeType:'application/json',buffer:profile.data});
    await page.waitForFunction(()=>document.querySelector('.overlock-diagram')?.querySelectorAll('path').length===5);
    await click('Apply to pattern');await page.reload();
    await click('Overlocker');
    assert.equal(await field('aside','Machine model').inputValue(),'Five-thread sample');
    assert.equal(await field('aside','Chain stitch looper tension').inputValue(),'3.5');
    await click('Embroidery');
    assert.equal(await hoop.getAttribute('viewBox'),'0 0 120 100');
    assert.equal(await page.locator('.machine-blocks li').count(),2);
  },'en-US'));

test('embroidery places both galleries to the left of the hoop and stacks them on narrow screens',()=>workspace(
  async(page,click)=>{
    await click('Embroidery');
    const app=page.locator('.embroidery-studio');
    const tools=page.getByRole('group',{name:'Embroidery tools',exact:true});
    assert.ok(await page.locator('main > aside').isHidden());
    assert.ok(await page.locator('#sidebar-resizer').isHidden());
    assert.ok(await app.getByLabel('Hoop width (mm)',{exact:true}).isHidden());
    assert.ok(await app.getByLabel('Reference opacity',{exact:true}).isHidden());
    for(const width of [1280,768,320]) {
      await page.setViewportSize({width,height:800});
      const layout=await app.evaluate(root=>{
        const rect=selector=>root.querySelector(selector).getBoundingClientRect();
        const stage=rect('.embroidery-stage'),panels=rect('.embroidery-panels'),hoop=rect('.machine-hoop');
        const library=rect('.embroidery-stitch-panel'),borders=rect('.embroidery-border-panel');
        const galleries=[...root.querySelectorAll('.embroidery-libraries .machine-stitch-library')];
        return {
          overflow:root.scrollWidth>root.clientWidth,
          drawingAbove:rect('.embroidery-primary-tools').bottom<=hoop.top,
          viewControlsBelow:rect('.embroidery-view-tools').top>=hoop.bottom,
          libraryLeft:Math.abs(library.top-stage.top)<1&&library.right<=stage.left&&borders.right<=stage.left,
          libraryBelow:library.top>=Math.max(stage.bottom,panels.bottom)&&borders.top>=library.bottom,
          galleriesScroll:galleries.length===2&&galleries.every(gallery=>gallery.scrollHeight>gallery.clientHeight&&
            gallery.scrollWidth<=gallery.clientWidth&&getComputedStyle(gallery).overflowY==='auto'),
          beside:Math.abs(panels.top-stage.top)<1&&panels.left>=stage.right,
          stacked:Math.abs(panels.left-stage.left)<1&&panels.top>=stage.bottom,
          hoopFits:hoop.bottom<=root.getBoundingClientRect().bottom,
          hoopWidth:hoop.width
        };
      });
      assert.equal(layout.overflow,false,`horizontal overflow at ${width}px`);
      assert.ok(layout.drawingAbove&&layout.viewControlsBelow);
      assert.ok(width===320?layout.libraryBelow:layout.libraryLeft&&layout.galleriesScroll);
      assert.ok(width===1280?layout.beside&&layout.hoopFits:layout.stacked);
      assert.ok(layout.hoopWidth>=(width===320?220:320));
      const rows=await buttonRows(tools);
      assert.ok(rows.centered&&(width===320?rows.count>=2:rows.count===1));
    }
    await click('Overlocker');
    assert.ok(await page.locator('main > aside').isVisible());
    assert.ok(await page.locator('#sidebar-resizer').isVisible());
  },'en-US'));

test('embroidery pencil, brush and stamp edit the hoop precisely and persist exportable stitches',()=>workspace(
  async(page,click,clean)=>{
    await click('Embroidery');
    const hoop=page.getByRole('img',{name:'Embroidery hoop',exact:true});
    const field=name=>page.getByLabel(name,{exact:true});
    const design=async()=>{
      const [file]=await Promise.all([page.waitForEvent('download'),click('Export embroidery design JSON')]);
      return JSON.parse(await readFile(await file.path())).design;
    };
    const pointer=async (start,end)=>{
      await hoop.scrollIntoViewIfNeeded();
      const points=await hoop.evaluate((svg,coords)=>coords.map(([x,y])=>{
        const p=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());return [p.x,p.y];
      }),end?[start,end]:[start]);
      await page.mouse.move(...points[0]);await page.mouse.down();
      if(end)await page.mouse.move(...points[1]);
      await page.mouse.up();
    };
    await click('Pencil');
    await field('Pixel size (mm)').fill('4');
    assert.ok(await hoop.locator('.embroidery-pixel-grid').isVisible());
    assert.equal(await hoop.locator('pattern').getAttribute('width'),'4');
    const hoverCells=async()=>{
      await hoop.hover();
      const path=await hoop.locator('.embroidery-pixel-cursor').getAttribute('d');
      assert.equal(await hoop.evaluate(svg=>getComputedStyle(svg).cursor),'none');
      return [...path.matchAll(/M/g)].length;
    };
    assert.equal(await hoverCells(),1);
    await pointer([10,14],[18,14]);
    assert.deepEqual((await design()).blocks[0].points,[[10,14],[14,14],[18,14]]);
    await pointer([14,14]);
    assert.deepEqual((await design()).blocks[0].points,[[10,14],[18,14]]);
    await click('Brush');
    assert.equal(await field('Brush diameter (pixels)').inputValue(),'1');
    assert.equal(await hoverCells(),1);
    await field('Brush diameter (pixels)').fill('3');
    await field('Brush tip').selectOption('square');
    assert.equal(await hoverCells(),9);
    await field('Brush opacity (%)').fill('40');
    await pointer([30,34]);
    let blocks=(await design()).blocks;
    assert.equal(blocks[1].opacity,40);
    assert.deepEqual(blocks[1].points,[30,34,38].flatMap(y=>[26,30,34].map(x=>[x,y])));
    await field('Brush tip').selectOption('round');
    assert.equal(await hoverCells(),5);
    await pointer([50,34]);
    blocks=(await design()).blocks;
    assert.deepEqual(blocks[1].points.slice(9),[[50,30],[46,34],[50,34],[54,34],[50,38]]);
    assert.equal(await page.locator('.embroidery-components').count(),0);
    await click('Stamp');
    const stamps=page.getByRole('dialog',{name:'Visual components',exact:true});
    assert.ok(await stamps.isVisible());
    await page.keyboard.press('Escape');
    assert.ok(await stamps.isHidden());
    await click('Stamp');
    await stamps.getByLabel('Stamp size (mm)',{exact:true}).fill('16');
    await stamps.getByRole('button',{name:'Rectangle',exact:true}).click();
    assert.ok(await hoop.locator('.embroidery-pixel-grid').isHidden());
    assert.ok(await stamps.isHidden());
    await pointer([70,62]);await clean();
    const placed=await design();
    const xs=placed.blocks[2].points.map(([x])=>x),ys=placed.blocks[2].points.map(([,y])=>y);
    const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
    const pointerTolerance=.05+await hoop.evaluate(svg=>1/svg.getScreenCTM().a);
    assert.ok(Math.abs(right-left-16)<.11);
    assert.ok(Math.abs((left+right)/2-70)<=pointerTolerance);
    assert.ok(Math.abs((top+bottom)/2-62)<=pointerTolerance);
    const [file]=await Promise.all([page.waitForEvent('download'),click('Export Tajima DST')]);
    assert.ok((await readFile(await file.path())).length>515);
    await click('Apply to pattern');await page.reload();await click('Embroidery');
    assert.deepEqual(await design(),placed);
    await click('1. Pixel stitches');
    await click('Pencil');
    assert.equal(await field('Pixel size (mm)').inputValue(),'4');
    await pointer([10,14],[18,14]);
    assert.deepEqual((await design()).blocks,placed.blocks.slice(1));
  },'en-US'));

test('decorative embroidery borders insert editable stitch geometry and export to DST',()=>workspace(
  async(page,click,clean)=>{
    const exportFile=async name=>{
      const [file]=await Promise.all([page.waitForEvent('download'),click(name)]);
      return readFile(await file.path());
    };
    const design=async()=>JSON.parse(await exportFile('Export embroidery design JSON')).design;
    await click('Embroidery');
    await click('Browse embroidery stitches');
    assert.equal(await page.locator('.embroidery-stitch-panel h3:focus').innerText(),'Embroidery stitch library');
    const borders=page.getByRole('group',{name:'Decorative borders',exact:true});
    const diamond=borders.getByRole('button',{name:'Diamond chain',exact:true});
    const outlines=await borders.locator('svg path').evaluateAll(paths=>paths.map(path=>path.getAttribute('d')));
    assert.equal(new Set(outlines).size,22);
    const field=label=>page.getByLabel(label,{exact:true});
    await field('Border length (mm)').fill('60');
    await field('Border height (mm)').fill('12');
    await field('Repeats').fill('2.5');
    await diamond.click();
    assert.equal(await page.locator('footer.error').innerText(),'Enter a whole number of repeats.');
    assert.equal(await page.locator('.machine-blocks li').count(),0);
    await field('Repeats').fill('4');
    await field('Color').fill('#ad2960');
    await diamond.click();await clean();
    const [block]=(await design()).blocks;
    assert.equal(block.mode,'running');
    assert.equal(block.color,'#ad2960');
    assert.equal(block.points.length,21);
    assert.deepEqual(block.points.slice(0,6),[[20,50],[27.5,44],[35,50],[27.5,56],[20,50],[35,50]]);
    assert.deepEqual(block.points.at(-1),[80,50]);
    assert.equal(await page.locator('.machine-hoop path[stroke="#ad2960"]').count(),1);
    assert.equal(await page.locator('.embroidery-inspector').getByLabel('Color',{exact:true}).inputValue(),'#ad2960');
    const dst=await exportFile('Export Tajima DST'),header=dst.subarray(0,512).toString('ascii');
    assert.match(header,/\r\+X: +300\r-X: +300\r\+Y: +60\r-Y: +60\r/);
    assert.equal(Number(/\rST: +(\d+)/.exec(header)[1]),(dst.length-515)/3);
    assert.ok((dst.length-515)/3>block.points.length);
    await click('Apply to pattern');await page.reload();await click('Embroidery');
    assert.deepEqual((await design()).blocks,[block]);
    await field('Border length (mm)').fill('60');
    await field('Border height (mm)').fill('12');
    await field('Repeats').fill('4');
    await field('Color').fill('#ad2960');
    const triple=borders.getByRole('button',{name:'Triple straight stitch',exact:true});
    await triple.scrollIntoViewIfNeeded();
    const borderScroll=await borders.evaluate(gallery=>gallery.scrollTop);
    assert.ok(borderScroll>0);
    await triple.click();
    assert.equal(await borders.evaluate(gallery=>gallery.scrollTop),borderScroll);
    const parallel=(await design()).blocks.slice(1);
    assert.deepEqual(parallel.map(row=>[row.color,row.points]),[44,50,56].map(y=>[
      '#ad2960',[20,35,50,65,80].map(x=>[x,y])
    ]));
    const machineFile=await exportFile('Export Tajima DST');
    const flags=[];
    for(let i=514;i<machineFile.length-3;i+=3)flags.push(machineFile[i]&0xc3);
    assert.ok(flags.every(flag=>flag===0x03||flag===0x83));
    const runs=flags.join(',').match(/(?:3,)*3(?=,131|$)/g);
    assert.deepEqual(runs.slice(1).map(run=>run.split(',').length),[25,25,25]);
    await click('Apply to pattern');await page.reload();await click('Embroidery');
    assert.deepEqual((await design()).blocks,[block,...parallel]);
    await page.setViewportSize({width:320,height:900});
    assert.ok((await buttonRows(borders)).centered);
    assert.ok(await borders.locator('svg').evaluateAll(samples=>samples.every(sample=>{
      const {width,height}=sample.getBoundingClientRect();
      return width>=120&&height>=32&&width>2*height;
    })));
  },'en-US'));

test('embroidery components become actual stitches placed on one fitted garment panel',()=>workspace(
  async(page,click,clean)=>{
    await page.evaluate(project=>window.chrome.webview.receive({data:{project,start:'embroidery'}}),starterProject());
    await click('Embroidery');
    assert.ok(await page.locator('.embroidery-sheet').getByText('Digitize a motif',{exact:true}).isVisible());
    const library=page.getByRole('group',{name:'Embroidery stitch library',exact:true});
    await library.getByRole('button').filter({has:page.getByText('Fine satin edge',{exact:true})}).click();
    await page.locator('.machine-toolbar').getByLabel('Color',{exact:true}).fill('#e729a1');
    await click('Stamp');
    const stamps=page.getByRole('dialog',{name:'Visual components',exact:true});
    assert.equal(await stamps.locator('.embroidery-components button').count(),14);
    await stamps.getByLabel('Stamp size (mm)',{exact:true}).fill('60');
    await stamps.getByRole('button',{name:'Leaf',exact:true}).click();
    await page.getByRole('img',{name:'Embroidery hoop',exact:true}).click();
    await click('Place embroidery on garment');
    const field=label=>page.getByLabel(label,{exact:true});
    assert.equal(await field('Draw on garment').inputValue(),'embroidery');
    const canvas=page.locator('.scene-frame canvas');
    const box=await canvas.boundingBox();
    await field('Embroidery scale (%)').fill('300');
    await page.mouse.click(box.x+box.width*.55,box.y+box.height*.49);
    assert.match(await page.locator('footer.error').innerText(),/must fit inside the panel/);
    assert.equal(await page.getByRole('button',{name:'Remove embroidery placement',exact:true}).count(),0);
    await field('Embroidery scale (%)').fill('25');
    await field('Embroidery rotation (°)').fill('30');
    await page.mouse.click(box.x+box.width*.55,box.y+box.height*.49);await clean();
    await page.getByRole('button',{name:'Remove embroidery placement',exact:true}).waitFor();
    await click('Apply to pattern');
    const studio=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')).studio);
    assert.equal(studio.embroideryPlacements.length,1);
    const [placement]=studio.embroideryPlacements;
    assert.deepEqual([placement.piece,placement.scale,placement.angle],['front',25,30]);
    assert.equal(studio.embroidery.blocks[0].color,'#e729a1');
    await page.reload();await click('Fitting');
    await page.getByRole('button',{name:'Remove embroidery placement',exact:true}).waitFor();
    const [file]=await Promise.all([page.waitForEvent('download',{timeout:10000}),click('Export scene')]);
    const glb=await readFile(await file.path()),scene=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)));
    const decorations=scene.nodes.filter(node=>node.name==='embroidery-stitches');
    assert.equal(decorations.length,1);
    const [primitive]=scene.meshes[decorations[0].mesh].primitives;
    assert.equal(primitive.mode,1);
    assert.ok(scene.accessors[primitive.attributes.POSITION].count>100);
    assert.ok(Object.hasOwn(primitive.attributes,'COLOR_0'));
    await click('Remove embroidery placement');
    assert.equal(await page.getByRole('button',{name:'Remove embroidery placement',exact:true}).count(),0);
    await click('Apply to pattern');
    assert.equal(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')).studio.embroideryPlacements.length),0);
  },'en-US'));

test('textile palettes set real fabric colors, and Spanish and German drive the mannequin editor',()=>workspace(
  async(page,click)=>{
    const field=name=>page.getByLabel(name,{exact:true});
    const fabricField=name=>page.locator('aside').getByLabel(name,{exact:true});
    await click('Fabrics');
    assert.ok(await page.locator('.fabric-visual-card').count()>0);
    assert.equal(await page.locator('.fabric-visual-card[aria-pressed=true]').count(),1);
    const fabricName=await page.locator('.fabric-visual-card[aria-pressed=true] strong').innerText();
    assert.equal(await page.locator('.fabric-active h2').innerText(),fabricName);
    for(const label of ['Physical properties','Stretch and drape','Fabric appearance','Fabric sourcing and finish'])
      assert.equal(await page.locator('details[open] > summary').filter({hasText:new RegExp(`^${label}$`)}).count(),1);
    await field('Find a fabric').fill('no such fabric 1234');
    assert.equal(await page.locator('.fabric-visual-card:not([hidden])').count(),0);
    assert.ok(await page.getByText('No matching fabrics',{exact:true}).isVisible());
    await field('Find a fabric').fill(fabricName);
    assert.ok(await page.locator('.fabric-visual-card[aria-pressed=true]').isVisible());
    await fabricField('Color palette').selectOption('denim');
    await click('Raw indigo · #1f2a44');
    assert.equal(await fabricField('Color').inputValue(),'#1f2a44');
    assert.equal(await page.getByRole('button',{name:'Raw indigo · #1f2a44'}).getAttribute('aria-pressed'),'true');
    await fabricField('Hex color (#RRGGBB)').fill('AA3311');
    await fabricField('Hex color (#RRGGBB)').press('Tab');
    assert.equal(await fabricField('Color').inputValue(),'#aa3311');
    await click('Edit fabric');
    await click('Apply to pattern');
    let doc=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    assert.equal(doc.studio.fabrics.find(f=>f.id===doc.studio.fabricId).color,'#aa3311');
    for(const [locale,labels] of Object.entries({
      'es-ES':['Tejidos','Paleta de colores','Maniquí 3D','Forma inicial','Adolescente (chica)','Cinta métrica','Idioma'],
      'de-DE':['Stoffe','Farbpalette','3D-Figurine','Ausgangsform','Mädchen (Teenager)','Maßband','Sprache']})) {
      await page.locator('#locale').selectOption(locale);
      assert.equal(await page.locator('html').getAttribute('lang'),locale);
      await click(labels[0]);
      assert.equal(await fabricField(labels[1]).inputValue(),'denim');
      await click(labels[2]);
      await field(labels[3]).selectOption('teenGirl');
      await field(labels[5]).selectOption('core');
      await page.locator('.tapes text').first().waitFor();
      assert.match(await page.locator('.tapes').textContent(),/\d/);
      assert.equal(await field(labels[3]).locator('option:checked').textContent(),labels[4]);
      assert.equal(await page.locator('#locale').getAttribute('aria-label'),labels[6]);
      assert.equal(await page.locator('#locale').inputValue(),locale);
    }
    await click('Auf Schnitt anwenden');
    doc=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('project')));
    assert.equal(doc.locale,'de-DE');
  },'en-US'));
