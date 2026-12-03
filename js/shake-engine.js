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
  const sign = Math.abs(acceleration) >= config.shake ? Math.sign(acceleration) : 0;
  if (state.sign) {
    const elapsed = time - state.start;
    if (elapsed > config.brakeMax || elapsed < 0) return {state:{until:time+config.cooldown}, blocked:true};
    if (sign === -state.sign) {
      return {state:{until:time+config.cooldown}, blocked:true,
        code: elapsed >= config.brakeMin ? (state.sign > 0 ? 5 : 6) : undefined};
    }
    return {state, blocked:true};
  }
  return sign ? {state:{start:time,sign}, blocked:true} : {state:{}, blocked:false};
}

