import {tr,localized} from './i18n.js';
import {check} from './library.js';

// Installed by trusted, bundled adapters before the WebView receives its first project.
const providers=new Map();
const capabilities=['sketchToPattern','texture','embroidery','render','mannequin','cloth',
  'industrialImport','industrialExport','sync','publish','permissions'];

export function registerProvider(capability,handler) {
  check(capabilities.includes(capability)&&typeof handler==='function',tr('Unknown adapter'));
  providers.set(capability,handler);
  return ()=>{
    if(providers.get(capability)===handler)providers.delete(capability);
  };
}

export const available=name=>providers.has(name);
export function provide(name,payload) {
  check(available(name),tr('Adapter not installed: {0}',name));
  return providers.get(name)(payload);
}

export const roles=localized(()=>({view:tr('View'),comment:tr('Comment'),factory:tr('Factory'),edit:tr('Edit')}));
export function roleOf(s) {
  const w=s.workshop;
  const role=available('permissions')?provide('permissions',{projectId:w?.activeId}):
    w?.managed?'view':w?.role??'edit';
  check(typeof role==='string'&&Object.hasOwn(roles,role),tr('Unknown role'));
  return role;
}

export function roleCan(role,action,restricted=false) {
  if(action==='open')return true;
  if(action==='comment')return role!=='view';
  if(action==='export')return !restricted&&(role==='edit'||role==='factory');
  if(action==='production')return role==='edit'||role==='factory';
  if(action==='edit')return role==='edit';
  return false;
}

export function allowed(s,action) {
  return roleCan(roleOf(s),action,!!s.restricted);
}
