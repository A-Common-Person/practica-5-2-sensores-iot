import {rules, STOP} from './config.js';
import {shakeStep} from './shake-engine.js';

// El adaptador decide si registra localmente o publica la transición por REST.
export class Controller {
  constructor(emit, config=rules) {
    this.emit = emit;
    this.config = config;
    this.held = false;
    this.reset();
  }
  reset() {
    this.active = STOP;
    this.pending = null;
    this.shake = {};
    this.shakeDetail = null;
    this.pulseEnd = null;
    this.needNeutral = false;
    this.neutralSince = null;
  }
  iniciar(ready, candidate) {
    if (this.held || !ready || candidate?.fault || candidate?.crossing || candidate?.code !== STOP) return false;
    this.reset();
    this.held = true;
    this.needNeutral = true;
    return true;
  }
  transition(code) {
    if (code === this.active) return;
    this.active = code;
    this.emit(code);
  }
  detener() {
    const wasHeld = this.held;
    this.held = false;
    this.reset();
    if (wasHeld) this.emit(STOP);
  }
  actualizar({now, candidate, vertical, motionTime, touch, ready}) {
    if (!this.held) return;
    if (!ready || candidate.fault) { this.detener(); return; }
    if (this.pulseEnd !== null) {
      if (now >= this.pulseEnd) {
        this.pulseEnd = null;
        this.transition(STOP);
        this.needNeutral = true;
        this.neutralSince = null;
      }
      return;
    }
    if (this.needNeutral) {
      if (candidate.crossing || candidate.code !== STOP || touch || Math.abs(vertical ?? 0) >= this.config.shake) this.neutralSince = null;
      else this.neutralSince ??= now;
      if (this.neutralSince !== null && now-this.neutralSince >= this.config.stable) this.needNeutral = false;
      return;
    }
    if (motionTime !== this.motionTime) {
      this.motionTime = motionTime;
      const hit = shakeStep(this.shake,vertical,motionTime,this.config);
      this.shake = hit.state;
      if (hit.detail) this.shakeDetail=hit.detail;
      if (hit.code) this.shakeDetail=hit.code===5 ? "Subida detectada · 5" : "Bajada detectada · 6";
      if (hit.blocked) {
        this.pending = null;
        if (touch) { this.detener(); return; }
        if (hit.code) { this.pulseEnd = now + this.config.pulse; this.transition(hit.code); }
        else this.transition(STOP);
        return;
      }
    }
    if (this.shake.sign || now < (this.shake.until ?? 0)) return;
    if (candidate.crossing) {
      if (touch) { this.detener(); return; }
      this.pending = null;
      this.neutralSince = null;
      if (this.pulseEnd !== null || this.shake.sign) this.needNeutral = true;
      this.pulseEnd = null;
      this.shake = {};
      this.transition(STOP);
      return;
    }
    if (touch && candidate.code !== STOP) { this.detener(); return; }
    const code = touch || candidate.code;
    if (code === STOP) { this.pending = null; this.transition(STOP); return; }
    if (this.active !== STOP && this.active !== code) this.transition(STOP);
    if (this.pending !== code) { this.pending = code; this.since = now; }
    if (now-this.since >= this.config.stable) this.transition(code);
  }
}

