export const apiBase = 'https://vehiculo-iot-erik.duckdns.org';
export const vehicle = 1;
export const unit = '/vehiculos/' + vehicle;
export const wsUrl = apiBase.replace('https:', 'wss:') + '/ws' + unit;
export const STOP = 9;
export const rules = Object.freeze({
  tilt: 10, yaw: 15, hysteresis: 3, stable: 250, stale: 900,
  shake: 5, brakeMin: 100, brakeMax: 300, cooldown: 800, pulse: 500
});
export const labels = new Map([
  [1,'Avanzar'], [2,'Retroceder'], [3,'Girar cabina a la derecha'], [4,'Girar cabina a la izquierda'],
  [5,'Subir pala'], [6,'Bajar pala'], [9,'DETENER'], [10,'Diagonal izquierda'],
  [11,'Diagonal derecha'], [12,'Velocidad'], [13,'Sonido'], [15,'Luz']
]);
export const manualCodes = [10,11,12,13,15];

