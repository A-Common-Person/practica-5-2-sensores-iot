import {rules} from './config.js';
import {validPose} from './orientation-engine.js';
export const validVector = v => v && ['x','y','z'].every(k => Number.isFinite(v[k]));

export function vertical(linear, pose) {
  if (!validVector(linear) || !validPose(pose)) return null;
  const b = pose.beta*Math.PI/180, g = pose.gamma*Math.PI/180;
  return -Math.cos(b)*Math.sin(g)*linear.x + Math.sin(b)*linear.y + Math.cos(b)*Math.cos(g)*linear.z;
}

export function shakeStep(state, acceleration, time, config = rules) {
  if (!Number.isFinite(acceleration) || !Number.isFinite(time)) return {state: {}, blocked: false};
  if (time < (state.until ?? 0)) return {state, blocked:true};
  const magnitude = Math.abs(acceleration);
  const sign = Math.sign(acceleration);
  const onset = config.shake * 0.55;
  const brake = config.shake * 0.45;
  if (!state.sign) {
    if (magnitude < onset) return {state:{}, blocked:false};
    return {state:{start:time,onsetSince:time,sign,strong:magnitude >= config.shake}, blocked:true};
  }
  const elapsed = time - state.start;
  const lock = {until:time+config.cooldown};
  if (elapsed > config.brakeMax || elapsed < 0)
    return {state:lock, blocked:true, detail:'Faltó el frenado contrario'};
  if (sign === state.sign && magnitude >= onset) {
    const onsetSince=state.onsetSince ?? time;
    return {state:{...state, onsetSince, strong:state.strong || magnitude >= config.shake || time-onsetSince >= 35,
      braking:undefined}, blocked:true};
  }
  if (sign === -state.sign && magnitude >= brake) {
    if (!state.strong) return {state:lock,blocked:true,detail:'Impulso inicial demasiado corto'};
    const braking=state.braking ?? time;
    if (elapsed >= config.brakeMin && (magnitude >= config.shake || time-braking >= 20)) {
      return {state:lock,blocked:true,code:state.sign>0 ? 5 : 6};
    }
    return {state:{...state,braking},blocked:true};
  }
  return {state:{...state,onsetSince:undefined,braking:undefined},blocked:true};
}
