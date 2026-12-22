import {tr} from './i18n.js';
import {check,text,unique} from './library.js';
import {validateImage,thumbnail} from './media.js';
import {el,editor,input,button,upload,note} from './controls.js';

function localDate(value) {
  check(typeof value==='string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value+'Z')) && new Date(value+'Z').toISOString().slice(0,16)===value,
    tr('Invalid fitting date or time'));
  return value.replace(/[-:]/g,'')+'00';
}

export function validateClient(client) {
  check(typeof client.notes==='string',tr('Invalid body shape notes'));
  unique(client.photos,'id');unique(client.appointments,'id');
  for(const photo of client.photos) {
    text(photo.name,'Photo');validateImage(photo.image);
  }
  check(client.photos.reduce((sum,photo)=>sum+photo.image.length,0)<=8*1024*1024,tr('Photos: 8 MB limit per profile'));
  for(const visit of client.appointments) {
    localDate(visit.start);localDate(visit.end);
    check(visit.end>visit.start,tr('The appointment must end after it starts'));
  }
  const sorted=[...client.appointments].sort((a,b)=>a.start.localeCompare(b.start));
  for(let i=1;i<sorted.length;i++)check(sorted[i].start>=sorted[i-1].end,tr('Conflicting appointment for this profile'));
}

export function calendar(client) {
  validateClient(client);
  check(client.appointments.length,tr('No fittings to export'));
  const stamp=new Date().toISOString().replace(/[-:]|\.\d{3}/g,'');
  return ['BEGIN:VCALENDAR','VERSION:2.0',tr('PRODID:-//PatternStudio//Fittings//EN'),
    ...client.appointments.flatMap(a=>['BEGIN:VEVENT',`UID:${encodeURIComponent(a.id)}@patternstudio.invalid`,
      `DTSTAMP:${stamp}`,`DTSTART:${localDate(a.start)}`,`DTEND:${localDate(a.end)}`,
      tr('SUMMARY:PatternStudio fitting'),'END:VEVENT']),'END:VCALENDAR',''].join('\r\n');
}

export function clientPanel(parent,model,edit,download) {
  const client=model.client??{notes:'',photos:[],appointments:[]};
  const update=fn=>edit(next=>{next.client??=structuredClone(client);fn(next.client);});
  const panel=el('div',null,parent,'client-panel');
  el('h2',tr('Client record'),panel);
  const notes=editor(tr('Body shape notes'),client.notes,panel);
  button(tr('Save notes'),()=>update(c=>{c.notes=notes.value;}),panel);
  note(tr('Local photos are embedded in the project. Calendar exports omit names, photos and notes.'),false,panel);
  upload(tr('Profile photo'),'image/png,image/jpeg,image/webp',async file=>{
    const image=await thumbnail(file);
    check(panel.isConnected,tr('Profile changed. Select the photo again.'));
    update(c=>c.photos.push({id:crypto.randomUUID(),name:file.name,image}));
  },panel);
  const photos=el('div',null,panel,'atelier-grid inspirations');
  for(const photo of client.photos) {
    const box=el('div',null,photos,'atelier-card'),img=el('img',null,box);
    img.src=photo.image;img.alt=photo.name;
    button(tr('Remove photo'),()=>update(c=>{c.photos=c.photos.filter(p=>p.id!==photo.id);}),box);
  }
  el('h3',tr('Fittings · local time'),panel);
  const start=input(tr('Start'),'','datetime-local',panel),end=input(tr('End'),'','datetime-local',panel);
  button(tr('Schedule fitting'),()=>update(c=>c.appointments.push({
    id:crypto.randomUUID(),start:start.value,end:end.value})),panel);
  const calendar=el('section',null,panel,'fitting-calendar');
  const monthHeader=el('div',null,calendar,'fitting-calendar-header');
  const monthLabel=el('h3',null,monthHeader);
  const grid=el('div',null,calendar,'fitting-calendar-grid');
  const locale=document.documentElement.lang||'en-US';
  let shownMonth=client.appointments.length?
    new Date(`${[...client.appointments].sort((a,b)=>a.start.localeCompare(b.start))[0].start.slice(0,7)}-01T12:00:00`):
    new Date();
  shownMonth.setDate(1);
  const renderCalendar=()=>{
    grid.replaceChildren();
    const weekdayStart=locale==='en-US'?0:1;
    const weekdayDate=new Date(Date.UTC(2023,0,1+weekdayStart));
    for(let i=0;i<7;i++) {
      const date=new Date(weekdayDate);date.setUTCDate(date.getUTCDate()+i);
      const weekday=el('span',new Intl.DateTimeFormat(locale,{weekday:'short',timeZone:'UTC'}).format(date),
        grid,'fitting-weekday');
      weekday.setAttribute('role','columnheader');
    }
    const first=new Date(shownMonth.getFullYear(),shownMonth.getMonth(),1);
    const offset=(first.getDay()-weekdayStart+7)%7;
    for(let i=0;i<42;i++) {
      const date=new Date(shownMonth.getFullYear(),shownMonth.getMonth(),1-offset+i);
      const key=[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),
        String(date.getDate()).padStart(2,'0')].join('-');
      const cell=el('div',null,grid,`fitting-calendar-day${date.getMonth()===shownMonth.getMonth()?'':' outside-month'}`);
      cell.setAttribute('role','gridcell');
      cell.setAttribute('aria-label',date.toLocaleDateString(locale,{dateStyle:'full'}));
      el('span',String(date.getDate()),cell,'fitting-day-number');
      for(const visit of client.appointments.filter(item=>
        item.start.slice(0,10)<=key&&item.end.slice(0,10)>=key)) {
        const event=el('div',null,cell,'fitting-calendar-event');
        const startTime=visit.start.slice(0,10)===key?visit.start.slice(11):'';
        const endTime=visit.end.slice(0,10)===key?visit.end.slice(11):'';
        el('span',`${startTime||'…'}–${endTime||'…'}`,event);
      }
    }
  };
  const shiftMonth=amount=>{
    shownMonth=new Date(shownMonth.getFullYear(),shownMonth.getMonth()+amount,1);
    monthLabel.textContent=shownMonth.toLocaleDateString(locale,{month:'long',year:'numeric'});
    grid.setAttribute('aria-label',monthLabel.textContent);
    renderCalendar();
  };
  button(tr('Previous'),()=>shiftMonth(-1),monthHeader);
  monthLabel.textContent=shownMonth.toLocaleDateString(locale,{month:'long',year:'numeric'});
  button(tr('Next'),()=>shiftMonth(1),monthHeader);
  grid.setAttribute('role','grid');
  grid.setAttribute('aria-label',monthLabel.textContent);
  renderCalendar();
  for(const a of [...client.appointments].sort((x,y)=>x.start.localeCompare(y.start))) {
    const row=el('div',null,panel,'bar');
    el('span',`${a.start.replace('T',' ')} → ${a.end.replace('T',' ')}`,row);
    button(tr('Remove appointment'),()=>update(c=>{c.appointments=c.appointments.filter(item=>item.id!==a.id);}),row);
  }
  if(client.appointments.length)button(tr('Export ICS calendar'),()=>download(tr('Fittings.ics'),calendar(client)),panel);
  return panel;
}
