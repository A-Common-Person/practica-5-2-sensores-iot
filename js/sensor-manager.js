import {validPose} from './orientation-engine.js';
import {validVector} from './shake-engine.js';

export function portrait() {
  const angle=screen.orientation?.angle ?? window.orientation ?? 0;
  return angle%360===0 && !matchMedia('(orientation: landscape) and (pointer: coarse)').matches;
}
function vector(v) { return validVector(v) ? {x:v.x,y:v.y,z:v.z} : null; }
function time(e) {
  return e.timeStamp>1e12 ? e.timeStamp-performance.timeOrigin : e.timeStamp;
}
export function sensorManager(onPose,onMotion) {
  let enabled=false,version=0;
  const pose=e=>{
    const p={alpha:e.alpha,beta:e.beta,gamma:e.gamma,t:time(e)};
    onPose(validPose(p) ? p : null);
  };
  const motion=e=>onMotion({linear:vector(e.acceleration),gravity:vector(e.accelerationIncludingGravity),t:time(e)});
  function stop() {
    version++; enabled=false;
    window.removeEventListener('deviceorientation',pose);
    window.removeEventListener('devicemotion',motion);
  }
  return {stop,get enabled(){return enabled;},async start(){
    stop(); const run=version;
    if (!isSecureContext) throw Error('Abre la práctica mediante HTTPS.');
    const apis=[window.DeviceOrientationEvent,window.DeviceMotionEvent];
    if (apis.some(api=>!api)) throw Error('Este navegador carece de sensores compatibles. Puedes usar el simulador local.');
    const results=await Promise.all(apis.map(api=>typeof api.requestPermission==='function' ? api.requestPermission() : 'granted'));
    if (run!==version) return;
    if (results.some(r=>r!=='granted')) throw Error('Permiso denegado. Revisa los permisos de movimiento del navegador.');
    window.addEventListener('deviceorientation',pose);
    window.addEventListener('devicemotion',motion);
    enabled=true;
  }};
}

