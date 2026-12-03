import {STOP,vehicle} from './config.js';

// Cada transición tiene un UUID. Una parada invalida respuestas HTTP antiguas.
// El historial del monitor sigue mostrando también los eventos anteriores a la parada.
export class Publication {
  constructor(api, report, fail, confirmed, movementStatus=()=>{}) {
    Object.assign(this,{api,report,fail,confirmed,movementStatus});
    this.epoch=0; this.awaiting=new Map(); this.busy=false;
  }
  clear() {
    this.epoch++; this.busy=false;
    for (const row of this.awaiting.values()) clearTimeout(row.timer);
    this.awaiting.clear();
  }
  event(e) {
    const row=this.awaiting.get(e.id_evento);
    if (!row || e.evento!=='movimiento' || e.id_vehiculo!==vehicle || row.code!==e.codigo) return;
    row.ws=true; this.confirmed(e);
    if (row.http) this.finish(e.id_evento);
  }
  finish(id) {
    clearTimeout(this.awaiting.get(id)?.timer);
    this.awaiting.delete(id);
  }
  async send(code) {
    if (code===STOP) {
      // Conservar por unos segundos la correlación de movimientos anteriores.
      this.epoch++; this.busy=false;
    } else if (this.busy) { this.fail('La petición anterior sigue pendiente.'); return; }
    const epoch=this.epoch, id=crypto.randomUUID();
    const row={code,http:false,ws:false};
    this.awaiting.set(id,row);
    this.busy=true; this.report('Enviando · '+code+' · '+id);
    this.movementStatus(code,'Enviando · '+id);
    row.timer=setTimeout(()=>{
      this.finish(id);
      if (this.epoch===epoch) this.fail('Falta acuse HTTP o evento WSS para '+code+' · '+id);
    },9500);
    try {
      await this.api.publish(code,id);
      this.movementStatus(code,'HTTP 201 · '+id);
      row.http=true;
      if (row.ws) this.finish(id);
      if (this.epoch===epoch) this.report('HTTP 201 · '+code+' · '+id);
    } catch(error) {
      this.movementStatus(code,error.message+' · '+id);
      this.finish(id);
      if (this.epoch===epoch) this.fail(error.message);
    } finally {
      if (this.epoch===epoch) this.busy=false;
    }
  }
}

