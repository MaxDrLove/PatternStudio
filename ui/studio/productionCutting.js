import {tr} from './i18n.js';
import {check,units} from './library.js';
import {el,button,input,select,note,table,status,lengthInput} from './controls.js';
import {svgElement} from './exchange.js';
import {fabricMeters,nestInWorker} from './cutting.js';
import {activeProject,availableRoll,issueProductionStock,moveStock} from './workshop.js';
import {allocationPlanKey,currentLotPlan,effectiveRollWidth,lotPlanKey,metersUp,validLotSizes} from './production.js';

let selectedLot;

export function productionCutting(doc,{parent,view,place,navigate,canProduce,canExport,print,requestRows,getOptions}) {
  const {workshop:w,fabrics}=doc.studio,owner=activeProject(w),lots=owner.launch?.lots??[];
  const panel=el('div',null,parent,'production-cutting');
  el('h3',tr('Production cutting'),panel);
  button(tr('View launch'),()=>navigate('Workshop','Production launch'),panel);
  if(!lots.length) {
    note(tr('Add a production lot to compare stock rolls.'),false,panel);
    return;
  }
  const choose=select(tr('Production lot'),Object.fromEntries(lots.map((lot,i)=>[lot.id,
    `${i+1}. ${lot.color} · ${fabrics.find(fabric=>fabric.id===lot.fabricId).name}`])),
    lots.find(lot=>lot.id===selectedLot)?.id??lots[0].id,null,panel);
  const controls=el('div',null,panel),report=el('div',null,view,'roll-comparison');
  let running;
  const cancel=()=>{
    running?.task?.cancel();
    if(running?.button)running.button.disabled=false;
    running=null;
  };
  const update=action=>place(state=>{
    const project=activeProject(state.workshop);
    action(project.launch.lots.find(lot=>lot.id===choose.value),state.workshop,project);
  });
  const redraw=()=>{
    selectedLot=choose.value;
    cancel();controls.replaceChildren();report.replaceChildren();
    const lot=lots.find(item=>item.id===choose.value),fabric=fabrics.find(item=>item.id===lot.fabricId);
    const plan=currentLotPlan(doc,lot,fabrics,w.stock),valid=validLotSizes(doc,lot);
    const rolls=w.stock.filter(item=>item.fabricId===lot.fabricId);
    const byId=id=>rolls.find(roll=>roll.id===id);
    note(`${fabric.name} · ${lot.sizes.map(row=>`${row.size??tr('Base pattern')}: ${row.quantity}`).join(' · ')}`,false,controls);
    if(!valid)note(tr('{0}: review the size breakdown.',lot.color),true,controls);
    if(!rolls.length)note(tr('No stock rolls are linked to this fabric.'),true,controls);
    if(lot.plan&&!plan)note(tr('The saved roll plan is out of date. Compare the rolls again.'),true,controls);
    const fields=rolls.map((roll,i)=>{
      const field=input(tr('Compare roll: {0}',roll.offcut?`${roll.name} · ${tr('Reusable offcut')}`:roll.name),i<3,'checkbox',controls);
      return {roll,field};
    });
    const splitArea=el('div',null,controls,'production-split');
    let splitGrid=[];
    const splitButton=button(tr('Split this lot across rolls'),()=>{
      const selected=fields.filter(({field})=>field.checked);
      check(selected.length>=2,tr('Select at least two rolls for a split plan.'));
      splitGrid=[];
      splitArea.replaceChildren();
      el('h4',tr('Allocate quantities by size'),splitArea);
      note(tr('Each size quantity must be assigned exactly once across the selected rolls.'),false,splitArea);
      const heading=[tr('Size'),...selected.map(({roll})=>roll.name)];
      const rows=lot.sizes.map(size=>{
        const values=selected.map((_,column)=>input(
          tr('Quantity · {0} · roll {1}',size.size??tr('Base pattern'),column+1),
          column===0?size.quantity:0,'number'));
        for(const value of values){value.min=0;value.step=1;}
        splitGrid.push({size,values});
        return [size.size??tr('Base pattern'),...values];
      });
      table(heading,rows,splitArea);
      const optimizeSplit=button(tr('Optimize split plan'),()=>optimizeAllocation(selected,splitGrid),splitArea);
      optimizeSplit.disabled=!canProduce||!valid;
    },controls);
    splitButton.disabled=!canProduce||!valid;
    const compare=button(tr('Compare rolls'),()=>run(fields.filter(({field})=>field.checked).map(({roll})=>roll),getOptions()),controls);
    compare.disabled=!valid||!canProduce||!rolls.length;
    const stop=button(tr('Cancel optimization'),()=>{
      cancel();compare.disabled=false;splitButton.disabled=!canProduce||!valid;
      stop.hidden=true;status(tr('Optimization cancelled'));
    },controls);
    stop.hidden=true;

    async function optimizeAllocation(selected,grid) {
      const allocations=selected.map(({roll},column)=>({
        roll,sizes:grid.map(({size,values})=>({size:size.size,quantity:values[column].valueAsNumber}))
          .filter(row=>row.quantity>0)
      })).filter(allocation=>allocation.sizes.length);
      for(const size of lot.sizes) {
        const assigned=allocations.reduce((sum,allocation)=>
          sum+(allocation.sizes.find(row=>row.size===size.size)?.quantity??0),0);
        check(assigned===size.quantity,tr('Assign exactly {0} units of size {1}.',size.quantity,
          size.size??tr('Base pattern')));
      }
      check(allocations.length>=2,tr('Select at least two rolls for a split plan.'));
      cancel();report.replaceChildren();splitButton.disabled=true;stop.hidden=false;
      const work={button:splitButton};running=work;
      try {
        const planned=[];
        for(const allocation of allocations) {
          if(running!==work)return;
          const portion={...lot,sizes:allocation.sizes};
          work.task=requestRows(portion);
          const rows=await work.task.promise;
          if(running!==work)return;
          const rollFabric={...fabric,width:effectiveRollWidth(allocation.roll,fabric)};
          status(tr('Planning roll: {0}',allocation.roll.name));
          work.task=nestInWorker(rows,rollFabric,getOptions(),undefined,doc.locale);
          const layout=await work.task.promise;
          if(running!==work)return;
          const meters=metersUp(fabricMeters(layout,rollFabric));
          planned.push({roll:allocation.roll,sizes:allocation.sizes,layout,meters,
            waste:Math.max(0,Math.min(100,layout.waste*100)),key:lotPlanKey(doc,portion,fabric,allocation.roll),
            options:getOptions()});
        }
        if(running!==work)return;
        const allocationsForPlan=planned.map(({roll,sizes,meters,waste,key,options})=>
          ({rollId:roll.id,sizes,meters,waste,key,options}));
        const totalMeters=allocationsForPlan.reduce((sum,item)=>sum+item.meters,0);
        const plan={rollId:allocationsForPlan[0].rollId,key:allocationPlanKey(allocationsForPlan),
          meters:totalMeters,waste:allocationsForPlan.reduce((sum,item)=>sum+item.waste*item.meters,0)/totalMeters,
          options:allocationsForPlan[0].options,allocations:allocationsForPlan};
        el('h3',tr('Split plan'),report);
        table([tr('Stock item'),tr('Assigned sizes'),tr('Consumption (m)'),tr('Waste (%)'),tr('Available')],
          planned.map(item=>[item.roll.name,item.sizes.map(row=>
            `${row.size??tr('Base pattern')}: ${row.quantity}`).join(' · '),item.meters,item.waste.toFixed(1),
            `${availableRoll(w,item.roll,lot.id)} m`]),report);
        const previews=el('div',null,report,'atelier-grid');
        for(const item of planned) {
          const card=el('article',null,previews,'atelier-card');
          el('h4',item.roll.name,card);
          const svg=svgElement('svg',{viewBox:`0 0 ${item.layout.width} ${item.layout.length}`,role:'img',
            'aria-label':item.roll.name});
          for(const piece of item.layout.placements)svg.append(svgElement('polygon',{points:piece.cut.join(' '),
            transform:`translate(${piece.x} ${piece.y})`,fill:'#dbeafe',stroke:'#1e40af','stroke-width':2}));
          card.append(svg);
          if(canExport)button(tr('Print cutting layout'),()=>print(item.layout),card);
        }
        button(tr('Use this split plan'),()=>update(item=>{
          check(!item.reservation&&!item.actual,tr('Release the roll reservation before changing the lot.'));
          item.plan=plan;
        }),report).disabled=!canProduce||!!lot.reservation||!!lot.actual;
        status(tr('Roll comparison complete.'));
      } catch(error) {
        if(running===work)status(error.message,true);
      } finally {
        if(running===work){running=null;splitButton.disabled=!canProduce||!valid;stop.hidden=true;}
      }
    }

    async function run(candidates,options) {
      check(candidates.length,tr('Select stock rolls to compare.'));
      cancel();report.replaceChildren();
      compare.disabled=true;stop.hidden=false;
      const work={};running=work;
      try {
        status(tr('Optimizing cutting layout...'));
        work.task=requestRows(lot);
        const sizes=await work.task.promise;
        if(running!==work)return;
        const results=[];
        for(const roll of candidates) {
          if(running!==work)return;
          status(tr('Planning roll: {0}',roll.name));
          try {
            const rollFabric={...fabric,width:effectiveRollWidth(roll,fabric)};
            work.task=nestInWorker(sizes,rollFabric,options,undefined,doc.locale);
            const layout=await work.task.promise;
            results.push({roll,layout,meters:metersUp(fabricMeters(layout,rollFabric))});
          } catch(error) {
            if(running!==work) return;
            results.push({roll,error:error.message});
          }
        }
        if(running!==work)return;
        drawResults(results,options);
        status(tr('Roll comparison complete.'));
      } catch(error) {
        if(running===work)status(error.message,true);
      } finally {
        if(running===work) {running=null;compare.disabled=false;stop.hidden=true;}
      }
    }

    function drawResults(results,options) {
      el('h2',tr('Roll comparison'),report);
      note(tr('Each scenario uses one roll for the entire lot. Length and waste are estimates.'),false,report);
      table([tr('Stock item'),tr('Usable roll width'),tr('Available'),tr('Consumption (m)'),tr('Waste (%)'),tr('Status')],
        results.map(({roll,layout,meters,error})=>[
          roll.name,`${+(effectiveRollWidth(roll,fabric)/(10*units[doc.unit])).toFixed(3)} ${doc.unit}`,`${availableRoll(w,roll,lot.id)} m`,
          meters,layout?+(layout.waste*100).toFixed(1):null,
          error??(meters>availableRoll(w,roll,lot.id)?tr('Not enough roll length'):tr('Fits this roll'))
        ]),report);
      const previews=el('div',null,report,'atelier-grid');
      for(const {roll,layout,meters} of results)if(layout) {
        const card=el('article',null,previews,'atelier-card');
        el('h3',roll.name,card);
        const svg=svgElement('svg',{viewBox:`0 0 ${layout.width} ${layout.length}`,role:'img','aria-label':roll.name});
        for(const p of layout.placements)svg.append(svgElement('polygon',{points:p.cut.join(' '),
          transform:`translate(${p.x} ${p.y})`,fill:'#dbeafe',stroke:'#1e40af','stroke-width':2}));
        card.append(svg);
        if(canExport)button(tr('Print cutting layout'),()=>print(layout),card);
        button(tr('Use this roll'),()=>update(item=>{
          check(!item.reservation&&!item.actual,tr('Release the roll reservation before changing the lot.'));
          item.plan={rollId:roll.id,key:lotPlanKey(doc,lot,fabric,roll),meters,
            waste:Math.max(0,Math.min(100,layout.waste*100)),options};
        }),card).disabled=!canProduce||!!lot.reservation||!!lot.actual;
      }
    }

    if(plan) {
      const allocations=plan.allocations??[{rollId:plan.rollId,meters:plan.meters,options:plan.options}];
      note(tr('Estimated total across {0} roll(s): {1} m',allocations.length,plan.meters),false,controls);
      const preview=button(tr('Preview saved roll plan'),()=>{
        if(!plan.allocations)return run([byId(plan.rollId)],plan.options);
        cancel();report.replaceChildren();
        const work={button:preview};running=work;preview.disabled=true;stop.hidden=false;
        (async()=>{
          try {
            for(const allocation of plan.allocations) {
              const roll=byId(allocation.rollId),portion={...lot,sizes:allocation.sizes};
              work.task=requestRows(portion);
              const rows=await work.task.promise;
              if(running!==work)return;
              work.task=nestInWorker(rows,{...fabric,width:effectiveRollWidth(roll,fabric)},
                allocation.options,undefined,doc.locale);
              const layout=await work.task.promise;
              if(running!==work)return;
              const card=el('article',null,el('div',null,report,'atelier-grid'),'atelier-card');
              el('h3',`${roll.name} · ${allocation.sizes.map(row=>
                `${row.size??tr('Base pattern')}: ${row.quantity}`).join(' · ')}`,card);
              const svg=svgElement('svg',{viewBox:`0 0 ${layout.width} ${layout.length}`,role:'img',
                'aria-label':roll.name});
              for(const piece of layout.placements)svg.append(svgElement('polygon',{points:piece.cut.join(' '),
                transform:`translate(${piece.x} ${piece.y})`,fill:'#dbeafe',stroke:'#1e40af','stroke-width':2}));
              card.append(svg);
              if(canExport)button(tr('Print cutting layout'),()=>print(layout),card);
            }
          } catch(error) {
            if(running===work)status(error.message,true);
          } finally {
            if(running===work){running=null;preview.disabled=!canProduce;stop.hidden=true;}
          }
        })();
      },controls);
      preview.disabled=!canProduce;
      if(!lot.reservation&&!lot.actual)button(tr('Reserve estimated length'),()=>update((item,workshop)=>{
        const parts=plan.allocations??[{rollId:plan.rollId,meters:plan.meters}];
        for(const allocation of parts) {
          const roll=byId(allocation.rollId);
          check(roll&&availableRoll(workshop,roll,item.id)>=allocation.meters,
            tr('Insufficient unreserved stock on this roll.'));
        }
        item.reservation={rollId:parts[0].rollId,meters:plan.meters,
          ...(plan.allocations?{allocations:parts.map(({rollId,meters})=>({rollId,meters}))}:{})};
      }),controls).disabled=!canProduce;
    }
    if(lot.reservation) {
      const reserved=lot.reservation.allocations??[lot.reservation];
      note(tr('Reserved stock: {0}',reserved.map(item=>
        `${byId(item.rollId).name} · ${item.meters} m`).join(' · ')),false,controls);
      button(tr('Release reservation'),()=>update(item=>{delete item.reservation;}),controls).disabled=!canProduce;
    }
    if(lot.actual?.issued) {
      note(tr('Stock issue recorded'),false,controls);
      note(tr('{0} m taken · {1} m reusable offcuts',lot.actual.used,lot.actual.remnant),false,controls);
      const allocations=lot.actual.allocations??[{rollId:lot.actual.rollId,remnant:lot.actual.remnant}];
      const registered=new Set((lot.actual.offcuts??[]).map(item=>item.rollId));
      const rows=allocations.filter(item=>item.remnant>0&&!registered.has(item.rollId)).map(allocation=>{
        const source=byId(allocation.rollId);
        const box=el('fieldset',null,controls,'production-offcut');
        el('legend',tr('Reusable offcut'),box);
        const name=input(tr('Offcut name'),`${source.name} · ${tr('Offcut')}`,'text',box);
        const width=lengthInput(tr('Offcut width'),source.rollWidth??fabric.width,doc.unit,box);
        width.node.min=1;width.node.max=fabric.width;
        const save=button(tr('Register offcut in inventory'),()=>{
          check(name.value.trim()&&Number.isFinite(width.mm)&&width.mm>0&&width.mm<=fabric.width,
            tr('Enter a valid offcut name and width.'));
          place(state=>{
            const owner=activeProject(state.workshop);
            const current=owner.launch?.lots.find(item=>item.id===lot.id);
            check(current?.actual?.issued&&current.actual.remnant>0,tr('Record the production stock issue first.'));
            current.actual.offcuts??=[];
            check(!current.actual.offcuts.some(item=>item.rollId===allocation.rollId),tr('This offcut is already in inventory.'));
            const item={id:crypto.randomUUID(),name:name.value.trim(),location:source.location,unit:'m',
              fabricId:fabric.id,rollWidth:width.mm,offcut:true,minimum:0,moves:[]};
            check(!state.workshop.stock.some(stock=>stock.name===item.name),tr('Stock item name already exists.'));
            moveStock(item,'in',allocation.remnant,owner.id,tr('Production offcut · {0}',lot.color));
            state.workshop.stock.push(item);
            current.actual.offcuts.push({rollId:allocation.rollId,stockId:item.id});
          });
        },box);
        save.disabled=!canProduce;
      });
      if(rows.length)note(tr('Register each measured offcut after recording the stock issue; it will be available in the next cutting plan.'),false,controls);
      else if(lot.actual.offcuts?.length)note(tr('{0} reusable offcut(s) registered in inventory.',lot.actual.offcuts.length),false,controls);
    } else if(plan?.allocations||lot.actual?.allocations) {
      const allocations=lot.actual?.allocations??plan.allocations.map(item=>
        ({rollId:item.rollId,used:item.meters,remnant:0,note:''}));
      const inputs=allocations.map((allocation,index)=>{
        const roll=byId(allocation.rollId),box=el('fieldset',null,controls,'production-split-actual');
        el('legend',`${roll.name} · ${tr('Roll {0}',index+1)}`,box);
        const used=input(tr('Length taken (m)'),allocation.used,'number',box);
        const remnant=input(tr('Reusable offcuts (m)'),allocation.remnant,'number',box);
        const notes=input(tr('Offcut notes'),allocation.note??'','text',box);
        for(const field of [used,remnant]){field.min=0;field.step=.001;field.disabled=!canProduce;}
        notes.disabled=!canProduce;
        return {rollId:allocation.rollId,used,remnant,notes};
      });
      note(tr('Include reusable offcuts in the length taken. Saving these figures does not deduct stock.'),false,controls);
      const readAllocations=()=>inputs.map(({rollId,used,remnant,notes})=>({
        rollId,used:used.valueAsNumber,remnant:remnant.valueAsNumber,note:notes.value.trim()
      }));
      button(tr('Save actual cutting usage'),()=>update(item=>{
        const records=readAllocations();
        item.actual={rollId:records[0].rollId,used:records.reduce((sum,row)=>sum+row.used,0),
          remnant:records.reduce((sum,row)=>sum+row.remnant,0),note:'',allocations:records,issued:false};
      }),controls).disabled=!canProduce;
      if(lot.actual) {
        const issue=button(tr('Record production stock issue'),()=>update((item,workshop,project)=>{
          issueProductionStock(workshop,project,item);
        }),controls);
        const sync=()=>{issue.disabled=!canProduce||JSON.stringify(readAllocations())!==
          JSON.stringify(lot.actual.allocations);};
        for(const {used,remnant,notes} of inputs)used.oninput=remnant.oninput=notes.oninput=sync;
        sync();
      }
    } else if(plan||lot.actual) {
      const rollId=lot.actual?.rollId??plan.rollId;
      const used=input(tr('Length taken (m)'),lot.actual?.used??plan.meters,'number',controls);
      const remnant=input(tr('Reusable offcuts (m)'),lot.actual?.remnant??0,'number',controls);
      for(const field of [used,remnant]) {field.min=0;field.step=.001;field.disabled=!canProduce;}
      const notes=input(tr('Offcut notes'),lot.actual?.note??'','text',controls);
      notes.disabled=!canProduce;
      note(tr('Include reusable offcuts in the length taken. Saving these figures does not deduct stock.'),false,controls);
      button(tr('Save actual cutting usage'),()=>update(item=>{
        item.actual={rollId,used:used.valueAsNumber,remnant:remnant.valueAsNumber,note:notes.value.trim(),issued:false};
      }),controls).disabled=!canProduce;
      if(lot.actual) {
        const issue=button(tr('Record production stock issue'),()=>update((item,workshop,project)=>{
          issueProductionStock(workshop,project,item);
        }),controls);
        const sync=()=>{issue.disabled=!canProduce||used.valueAsNumber!==lot.actual.used||
          remnant.valueAsNumber!==lot.actual.remnant||notes.value.trim()!==lot.actual.note;};
        used.oninput=remnant.oninput=notes.oninput=sync;sync();
      }
    }
  };
  choose.onchange=redraw;redraw();
  return cancel;
}
