import {test} from 'node:test';
import assert from 'node:assert/strict';
import {monitor} from '../js/ws-client.js';
test('Pages abre WSS con sesión, autentica y espera telemetría de la unidad correcta',()=>{
  const Native=globalThis.WebSocket, sockets=[],states=[],events=[],errors=[];
  class Fake {
    constructor(url){this.url=url;sockets.push(this);}
    send(text){this.first=JSON.parse(text);}
    close(){}
  }
  globalThis.WebSocket=Fake;
  let token=null;
  const w=monitor((status,ready)=>states.push([status,ready]),m=>events.push(m),e=>errors.push(e),()=>token);
  try {
    w.start();assert.equal(sockets.length,0);
    token='sesion-de-ensayo';w.start();
    const s=sockets[0];s.onopen();assert.deepEqual(s.first,{tipo:'autenticar',token});
    assert.equal(states.at(-1)[1],false);
    s.onmessage({data:JSON.stringify({evento:'movimiento',id_vehiculo:2,codigo:1})});
    assert.equal(events.length,0);
    s.onmessage({data:JSON.stringify({evento:'estado_actual',id_vehiculo:1,codigo:9})});
    assert.equal(states.at(-1)[1],true);assert.equal(events.length,1);
    s.onclose({code:4403});assert.equal(states.at(-1)[1],false);
    assert.match(errors.at(-1),/4403/);
  }finally{w.close();globalThis.WebSocket=Native;}
});

