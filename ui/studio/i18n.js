import french from './fr-FR.json' with {type:'json'};
import spanish from './es-ES.json' with {type:'json'};
import german from './de-DE.json' with {type:'json'};

// Language names are shown in their own language. To add a language, add its catalog here,
// in the WinUI host and PatternStudio.rc, and include its privacy notice.
export const languages={'en-US':'English','fr-FR':'Français','es-ES':'Español','de-DE':'Deutsch'};
const catalogs={'en-US':{},'fr-FR':french,'es-ES':spanish,'de-DE':german};
let language='en-US';
const refresh=[];

// Only translate source strings. User names, size codes and pattern IDs are data.
export function tr(message,...values) {
  const catalog=catalogs[language];
  const text=Object.hasOwn(catalog,message)?catalog[message]:message;
  return values.length?text.replace(/\{(\d+)\}/g,(_,i)=>String(values[i])):text;
}

// Module-level option lists keep their identity when the language changes.
export function localized(create) {
  const labels=create();
  refresh.push(()=>Object.assign(labels,create()));
  return labels;
}

export function setLocale(locale) {
  if(!Object.hasOwn(languages,locale))throw new Error(tr('Invalid preference: {0}','locale'));
  if(language===locale)return;
  language=locale;
  for(const update of refresh)update();
}
