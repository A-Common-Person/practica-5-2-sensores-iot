import {labels} from './config.js';
export const el=id=>document.getElementById(id);
export const put=(id,value)=>{const node=el(id); if(node.textContent!==value) node.textContent=value;};
export const nameOf=code=>(labels.get(code) ?? 'Sin código')+' · '+code;
export function log(message) {
  const line=document.createElement('li');
  line.textContent=new Date().toLocaleTimeString('es-MX')+'   '+message;
  const box=el('log'); box.prepend(line);
  while(box.children.length>100) box.lastChild.remove();
}
export function renderPose(p,m,d) {
  for (const key of ['alpha','beta','gamma']) put(key,Number.isFinite(p?.[key]) ? p[key].toFixed(1)+'°' : '—');
  for (const key of ['x','y','z']) put(key,Number.isFinite(m?.linear?.[key]) ? m.linear[key].toFixed(1) : '—');
  put('gravity', m?.gravity ? ['x','y','z'].map(k=>m.gravity[k].toFixed(1)).join(' / ')+' m/s²' : '—');
  put('heading',d ? Math.round(d.alpha)+'°' : '—');
  el('phone').style.transform='perspective(430px) rotateZ('+(-(d?.alpha??0))+'deg) rotateX('+(d?.beta??0)+'deg) rotateY('+(d?.gamma??0)+'deg)';
  put('tilt',d ? 'β '+d.beta.toFixed(1)+'°  /  γ '+d.gamma.toFixed(1)+'°' : 'Pendiente de calibración');
}

