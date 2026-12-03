import {rules, STOP} from './config.js';

export const circular = degrees => ((degrees + 540) % 360) - 180;
export const validPose = p => p && ['alpha','beta','gamma'].every(k => Number.isFinite(p[k]));
export const fresh = (sample, now) => sample && Number.isFinite(sample.t) && now >= sample.t && now - sample.t <= rules.stale;

export function relative(p, base) {
  if (!validPose(p) || !validPose(base)) return null;
  return {alpha: circular(p.alpha-base.alpha), beta: circular(p.beta-base.beta), gamma: p.gamma-base.gamma};
}

export function armTilt(pose, base, previous) {
  const d=relative(pose,base);
  if (!d) return {code:STOP,fault:'Orientación inválida'};
  const code=d.beta<0 ? 5 : 6;
  return {code:Math.abs(d.beta)>=(previous===code ? 5 : 8) ? code : STOP};
}

export function orientation(pose, base, previous = STOP, config = rules) {
  const d = relative(pose, base);
  if (!d) return {code: STOP, fault: 'Orientación inválida'};
  const axes = [
    [d.beta, 1, 2, config.tilt], [d.gamma, 10, 11, config.tilt],
    [d.alpha, 3, 4, config.yaw]
  ];
  const candidates = [];
  for (const [angle, negative, positive, threshold] of axes) {
    const code = angle < 0 ? negative : positive;
    if (Math.abs(angle) >= threshold - (previous === code ? config.hysteresis : 0)) candidates.push(code);
  }
  if (candidates.length > 1) return {code: STOP, crossing:true};
  return {code: candidates[0] ?? STOP};
}

// Media circular de una ventana en reposo. El rango impide calibrar durante una maniobra.
export function neutralPreparado(samples, base, now, config=rules) {
  const first=samples.findLastIndex(s=>s.t<=now-config.stable);
  if(first<0 || !fresh(samples.at(-1),now)) return false;
  const recent=samples.slice(first);
  return recent.length>=2 && recent.every(s=>{
    const c=orientation(s,base,STOP,config);
    return fresh(s,now) && c.code===STOP && !c.fault && !c.crossing;
  });
}

export function calibrate(samples, now) {
  const window = samples.filter(s => fresh(s,now) && now - s.t <= 650);
  if (window.length < 3 || !window.every(validPose) || window.at(-1).t-window[0].t < 350)
    throw Error('Sostén el teléfono quieto medio segundo y vuelve a calibrar.');
  const result = {};
  for (const key of ['alpha','beta','gamma']) {
    const start = window[0][key];
    const offsets = window.map(s => circular(s[key]-start));
    if (Math.max(...offsets)-Math.min(...offsets) > 4) throw Error('Hubo movimiento durante la calibración.');
    result[key] = start + offsets.reduce((a,b) => a+b,0)/offsets.length;
  }
  return result;
}

