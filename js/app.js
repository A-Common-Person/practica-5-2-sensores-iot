import {labels, manualCodes, STOP, rules} from './config.js';
import {relative,orientation,calibrate,fresh,neutralPreparado} from './orientation-engine.js';
import {vertical} from './shake-engine.js';
import {Controller} from './command-controller.js';
import {Api} from './api-client.js';
import {Publication} from './publication.js';
import {monitor} from './ws-client.js';
import {sensorManager,portrait} from './sensor-manager.js';
import {el,put,log,nameOf,renderPose} from './ui.js';

const api=new Api();
let pose=null,motion=null,base=null,history=[],touch=null,simShake=null;
let wsReady=false,remote=false,pendingStop=false,fault='',loginVersion=0;
let lastGesture=null,sensorStarted=0,healthVersion=0;
const simulation=()=>el('source').value==='sim';
const note=message=>{put('hint',message); log(message);};
const publication=new Publication(api, message=>{put('http',message); log(message);}, error=>{
  pendingStop=false;
  disarm(error,true);
}, e=>{
  if (e.codigo!==STOP) put('match',nameOf(e.codigo)+' · '+e.id_evento);
  log('WSS propio · '+nameOf(e.codigo)+' · '+e.id_evento);
}, (code,message)=>{if(code!==STOP){put('moveHttp',nameOf(code)+' · '+message); log(nameOf(code)+' · '+message);}});
const control=new Controller(code=>{
  put('command',nameOf(code)); log((remote?'AWS':'Local')+' · '+nameOf(code));
  if (!remote) return;
  if (code===STOP) pendingStop=true;
  publication.send(code).finally(()=>{if (code===STOP) pendingStop=false;});
});
function disarm(reason,error=false) {
  const active=control.held;
  touch=null; simShake=null;
  control.detener();
  if(error) fault=reason;
  if(active || error) note(reason);
  el('hold').setAttribute('aria-pressed','false');
  showState();
}
function showState(){
  put('holdHelp',fault || (control.held ? (control.needNeutral ? 'Mantén el teléfono en neutral' : 'Listo para inclinar') : 'Mantén presionado al inclinar'));
  put('state',fault?'ERROR':control.held?(remote?(publication.busy?'ENVIANDO':'ARMADO'):'LOCAL'):'DESARMADO');
}
function resetReadings(){
  pose=null; motion=null; base=null; history=[]; lastGesture=null; simShake=null;
}
function acceptPose(p){
  if (!p || (pose && (p.t<pose.t || p.t-pose.t>rules.stale))) {
    if(control.held) disarm('Pérdida de orientación',true);
    history=[]; if (!p || (pose && p.t<pose.t)) {pose=null; return;}
  }
  pose=p; history.push(p); history=history.filter(s=>s.t>=p.t-700);
}
function acceptMotion(m){
  const delayed=motion && (m.t<motion.t || m.t-motion.t>rules.stale);
  if(delayed && control.held && (control.shake.sign || control.pulseEnd!==null)) disarm('Pérdida de acelerómetro durante la sacudida',true);
  if(delayed && m.t<motion.t) {motion=null; return;}
  motion=m;
  if (control.held) evaluate(performance.now());
}
const sensors=sensorManager(acceptPose,acceptMotion);
const ws=monitor((message,ok)=>{put('ws',message); wsReady=ok;},e=>{
  const line=[e.evento,e.comando,e.codigo,e.id_evento,e.timestamp].filter(v=>v!=null).join(' · ');
  put('event',JSON.stringify(e)); log('WSS · '+line); publication.event(e);
},reason=>{wsReady=false; if(remote && control.held) disarm(reason,true);},()=>api.token);
function canRead(now){
  return (simulation() || (sensors.enabled && portrait())) && fresh(pose,now) && base;
}
function candidate(){
  return orientation(pose,base,lastGesture);
}
function evaluate(now) {
  const armSwipe=touch===5 || touch===6;
  const c=armSwipe ? {code:STOP} : candidate();
  const ok=canRead(now) && (!remote || (!simulation() && wsReady && api.token));
  if(control.held && (!ok || c.fault)) { disarm(c.fault ?? 'Faltan lecturas recientes o se perdió la conexión.',true); return; }
  const held=control.held;
  if (held && remote && pendingStop && control.active===STOP) {
    control.pending=null;
    return;
  }
  const accel=el('armMode').value==='shake' && fresh(motion,now) ? motion : null;
  if ((control.shake.sign || control.pulseEnd!==null) && !accel?.linear) {
    disarm('Aceleración perdida durante la sacudida',true); return;
  }
  control.actualizar({now,candidate:c,vertical:vertical(accel?.linear,pose),motionTime:accel?.t,touch,ready:ok});
  if(held && !control.held) {disarm('Conflicto entre mecanismo y gesto.',true);return;}
  lastGesture=c.code;
}
function simulate(now){
  const p={alpha:(Number(el('sa').value)+360)%360,beta:Number(el('sb').value),gamma:Number(el('sg').value),t:now};
  acceptPose(p);
  let z=0;
  if(simShake) {
    const dt=now-simShake.start;
    if(dt<90) z=8*simShake.sign;
    else if(dt>=170 && dt<280) z=-8*simShake.sign;
    else if(dt>=280) simShake=null;
  }
  motion={linear:{x:0,y:0,z},gravity:{x:0,y:0,z:z+9.81},t:now};
}
function tick(){
  const now=performance.now();
  if(simulation()) simulate(now);
  evaluate(now);
  const c=candidate();
  const live=fresh(pose,now),moving=fresh(motion,now);
  renderPose(live?pose:null,moving?motion:null,live?relative(pose,base):null);
  const sensorLabel=simulation()?'Simulador local':!sensors.enabled?'Sin sensores':!portrait()?'Usar en vertical':!live?'Esperando orientación':!moving || !motion?.linear?'Inclinación disponible · pala sin datos':'Sensores activos';
  put('sourceBadge',sensorLabel);
  if(sensors.enabled && now-sensorStarted>3500 && !live && !base && !fault) put('hint','El navegador concedió acceso pero aún no entrega orientación válida.');
  put('gesture',!live || !base?'Pendiente de calibración':c.fault || (control.pulseEnd!==null?nameOf(control.active):touch?nameOf(touch):c.code===STOP?'Neutral':nameOf(c.code)));
  if(control.held && !fault) {
    const guidance=c.crossing?'Cambio de dirección · mantén la nueva inclinación en un solo eje.':control.needNeutral?'Vuelve al centro y mantén neutral 250 ms.':'Listo para mover · mantén la habilitación y luego inclina el teléfono.';
    put('hint',guidance);
    if(c.crossing) put('gesture','Cambio de dirección · en pausa');
  }
  showState();
}
async function check(){
  const version=++healthVersion;
  put('api','Consultando…'); put('rds','Sin verificar');
  try {
    const {data}=await api.request('/health',{token:null});
    if(version!==healthVersion)return;
    put('api',data.api==='ok'?'Disponible':'Respuesta inesperada');
    put('rds',data.database==='ok'?'Disponible':data.database==='error'?'Error':'Sin verificar');
  } catch(e){if(version===healthVersion){put('api','Sin respuesta legible'); log('Diagnóstico · '+e.message);}}
}
el('connect').onclick=()=>{if(control.held)disarm('Reconexión manual');ws.start();check();};
function arm(){
  if(control.held) return;
  const now=performance.now(), c=candidate();
  if(pendingStop || !canRead(now) || (remote && (!api.token || !wsReady || simulation())) || !control.iniciar(true,c)){
    note(c.fault && base ? c.fault : 'Se requiere calibración, posición neutral y lecturas recientes. En AWS, también sesión y WSS.'); return;
  }
  fault=''; el('hold').setAttribute('aria-pressed','true');
  if(neutralPreparado(history,base,now) && (el('armMode').value!=='shake' || Math.abs(vertical(motion?.linear,pose) ?? 0)<rules.shake)) control.needNeutral=false;
  note(control.needNeutral?'Mantén neutral hasta que aparezca Listo para inclinar.':'Listo para inclinar.'); showState();
}
function endHold(){if(control.held) disarm('Habilitación liberada · DETENER');}
function bindHold(button,down,up,move){
  let pointer=null, key=null, startY=0;
  button.onpointerdown=e=>{
    if(e.button!==0 || pointer!==null) return;
    pointer=e.pointerId;startY=e.clientY;button.setPointerCapture(pointer);e.preventDefault();down();
  };
  button.onpointermove=e=>{if(pointer===e.pointerId && move) move(e.clientY-startY);};
  function release(e){if(e.pointerId===pointer){pointer=null;up();}}
  button.onpointerup=button.onpointercancel=button.onlostpointercapture=release;
  button.onkeydown=e=>{if([' ','Enter'].includes(e.key)){e.preventDefault();if(!e.repeat){key=e.key;down();}}};
  button.onkeyup=e=>{if(e.key===key){key=null;up();}};
  button.onblur=()=>{if(key){key=null;up();}};
}
bindHold(el('hold'),arm,endHold,dy=>{
  if(!control.held || control.needNeutral || el('armMode').value!=='drive') return;
  const code=dy<=-28 ? 5 : dy>=28 ? 6 : null;
  if(touch!==null && touch!==5 && touch!==6) return;
  if(code===touch) return;
  if(!code && Math.abs(dy)>14) return;
  control.pending=null;
  control.transition(STOP);
  touch=code;
  if(!code){control.needNeutral=true;control.neutralSince=null;}
});
let hotkey=false;
window.addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.preventDefault();el('stop').click();return;}
  if(e.key.toLowerCase()==='h' && simulation() && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat){
    hotkey=true;arm();
  }
});
window.addEventListener('keyup',e=>{if(hotkey && e.key.toLowerCase()==='h'){hotkey=false;endHold();}});
el('armMode').onchange=()=>{
  disarm('Cambio de control del brazo');lastGesture=null;
  const mode=el('armMode').value;
  put('hold',mode==='drive'?'Mantener · deslizar ↕':'Mantener habilitado');
  for(const id of ['up','down']) el(id).disabled=mode!=='shake';
  put('armGuide',mode==='shake'?'Eleva o baja el teléfono y frena el gesto.':'Sin soltar la habilitación, desliza el dedo hacia arriba para subir el brazo o hacia abajo para bajarlo. Suelta para detener.');
};
el('armMode').onchange();
for(const code of manualCodes) {
  const b=document.createElement('button'); b.textContent=nameOf(code);b.dataset.code=code;
  bindHold(b,()=>{
    if(!control.held){note('Primero mantén la habilitación en neutral.');return;}
    if(touch!==null && touch!==code){disarm('Dos mandos simultáneos',true);return;}
    touch=code;
  },()=>{if(touch===code){touch=null;control.pending=null;control.transition(STOP);}});
  el('manual').append(b);
}
el('stop').onclick=()=>{
  const active=control.held; disarm('DETENER manual'); fault='';
  if(!active && !pendingStop && remote && api.token) {pendingStop=true;put('command',nameOf(STOP));publication.send(STOP).finally(()=>pendingStop=false);}
  if(!active && !remote) put('command',nameOf(STOP));
  note('Control desarmado · DETENER manual');showState();
};
el('calibrate').onclick=()=>{
  disarm('Calibración solicitada');base=null;fault='';
  try{
    if(!simulation() && !portrait())throw Error('Coloca la pantalla en vertical.');
    base=calibrate(history,performance.now());
    note('Neutral guardado. Mantén habilitado para comenzar.');
  }catch(e){note(e.message);}
};
el('activate').onclick=async()=>{
  disarm('Cambio de sensores');resetReadings();fault='';
  if(sensors.enabled){sensors.stop();put('activate','Activar sensores');note('Sensores desactivados.');return;}
  el('activate').disabled=true;
  try{await sensors.start();if(sensors.enabled){sensorStarted=performance.now();put('activate','Desactivar sensores');note('Sostén el teléfono en reposo y pulsa Calibrar neutral.');}}
  catch(e){note(e.message);}
  finally{el('activate').disabled=simulation();}
};
function clearSession(){
  loginVersion++;api.clear();el('password').value='';el('submit').disabled=false;
  ws.start();
  el('login').hidden=false;el('logout').hidden=true;put('account','Sesión pendiente');
  put('catalog','El catálogo de la unidad se consulta al iniciar sesión.');
  for(const b of el('manual').children) b.disabled=false;
}
function changeMode(){
  disarm('Cambio de destino');fault='';clearSession();
  remote=el('mode').value==='aws' && !simulation();
  el('session').hidden=!remote; put('http','Sin envío');showState();
}
el('mode').onchange=changeMode;
el('source').onchange=()=>{
  disarm('Cambio de fuente');sensors.stop();resetReadings();fault='';el('mode').value='local';
  changeMode();el('sim').hidden=!simulation();el('mode').disabled=simulation();el('activate').disabled=simulation();
  put('activate','Activar sensores');note(simulation()?'Simulación local. Espera medio segundo y calibra.':'Activa los sensores del teléfono.');
};
el('center').onclick=()=>{for(const id of ['sa','sb','sg']) el(id).value='0';};
el('up').onclick=()=>{simShake={start:performance.now(),sign:1};};
el('down').onclick=()=>{simShake={start:performance.now(),sign:-1};};
el('login').onsubmit=async e=>{
  e.preventDefault();const version=++loginVersion,session=new Api();
  el('submit').disabled=true;put('account','Consultando sesión, unidad y catálogo…');
  try{
    const name=await session.login(el('email').value.trim(),el('password').value);
    if(version!==loginVersion)return;
    api.token=session.token;api.catalog=session.catalog;fault='';ws.start();
    put('account','Sesión activa · '+name);el('login').hidden=true;el('logout').hidden=false;
    put('catalog','Catálogo habilitado · '+[...api.catalog].map(([k,v])=>k+' '+v).join(' / '));
    const labOnly=[...labels.keys()].filter(code=>!api.catalog.has(code));
    if(labOnly.length) el('catalog').append(' · Fuera del catálogo físico habilitado; el registro requiere un comando activo en RDS: '+labOnly.join(', '));
    note('Sesión iniciada. Comprueba el indicador WSS antes de habilitar.');
  }catch(error){if(version===loginVersion){put('account',error.message);log('Sesión · '+error.message);}}
  finally{if(version===loginVersion){el('password').value='';el('submit').disabled=false;}}
};
el('logout').onclick=()=>{disarm('Cierre de sesión');clearSession();};
function invalidate(reason){
  disarm(reason);base=null;history=[];hotkey=false;
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)invalidate('Página oculta');});
window.addEventListener('blur',()=>{if(control.held)disarm('Pérdida de foco');});
window.addEventListener('pagehide',()=>invalidate('Salida de la página'));
window.addEventListener('offline',()=>{if(remote)disarm('Red desconectada',true);});
window.addEventListener('online',()=>{ws.start();check();});
screen.orientation?.addEventListener('change',()=>invalidate('Orientación de pantalla cambiada. Vuelve a calibrar.'));
window.addEventListener('orientationchange',()=>invalidate('Orientación de pantalla cambiada. Vuelve a calibrar.'));
setInterval(tick,40);ws.start();check();tick();

