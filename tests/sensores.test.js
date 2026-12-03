import {test} from 'node:test';
import assert from 'node:assert/strict';
import {orientation,relative,calibrate,fresh,neutralPreparado} from '../js/orientation-engine.js';
import {vertical,shakeStep} from '../js/shake-engine.js';
import {Controller} from '../js/command-controller.js';
import {Api} from '../js/api-client.js';
import {Publication} from '../js/publication.js';
import {labels} from '../js/config.js';
const p={alpha:0,beta:0,gamma:0}, STOP=9;
test('Al presionar se reconoce el neutral estable anterior, con lecturas válidas',()=>{
  const history=[0,80,160,240,320].map(t=>({...p,t}));
  assert.equal(neutralPreparado(history,p,320),true);
  assert.equal(neutralPreparado(history.slice(2),p,320),false);
  assert.equal(neutralPreparado(history,p,2000),false);
  history[2].beta=20;
  assert.equal(neutralPreparado(history,p,320),false);
});
for(const [axis,value,code] of [['beta',-11,1],['beta',10,2],['gamma',10,11],['gamma',-12,10],['alpha',4,9]]) {
  test('Orientación '+axis+' '+value,()=>assert.equal(orientation({...p,[axis]:value},p).code,code));
}
test('Cruce de norte y calibración en reposo',()=>{
  assert.equal(relative({...p,alpha:1},{...p,alpha:359}).alpha,2);
  const a=[{...p,alpha:359,t:0},{...p,alpha:0,t:200},{...p,alpha:1,t:400}];
  assert.equal(relative(p,calibrate(a,400)).alpha,0);
  assert.throws(()=>calibrate([...a,{...p,beta:9,t:450}],450));
});
test('Ruido, histéresis, conflicto, cabina y datos obsoletos',()=>{
  assert.equal(orientation({...p,gamma:9.5},p).code,9);
  assert.equal(orientation({...p,gamma:8},p,11).code,11);
  assert.equal(orientation({...p,gamma:12,beta:15},p).crossing,true);
  assert.equal(orientation({...p,alpha:18},p).code,4);
  assert.equal(orientation({...p,alpha:342},p).code,3);
  assert.equal(orientation({...p,beta:null},p).code,STOP);
  assert.equal(fresh({t:0},901),false);
  assert.equal(fresh({t:201},200),false);
});
test('Proyección vertical de aceleración lineal',()=>{
  assert.equal(vertical({x:5,y:7,z:2},p),2);
  assert.ok(Math.abs(vertical({x:0,y:7,z:0},{...p,beta:90})-7)<1e-6);
  assert.ok(Math.abs(vertical({x:6,y:0,z:0},{...p,gamma:90})+6)<1e-6);
  assert.equal(vertical({x:null,y:0,z:9},p),null);
});
for(const [sign,code] of [[1,5],[-1,6]]) test('Sacudida y frenado '+code,()=>{
  const hit=shakeStep({},sign*7,1000);
  assert.equal(hit.code,undefined);
  const brake=shakeStep(hit.state,-sign*6,1150);
  assert.equal(brake.code,code);
  assert.equal(shakeStep(brake.state,-sign*6,1200).code,undefined);
  assert.equal(shakeStep(hit.state,-sign*6,1050).code,undefined);
  assert.equal(shakeStep(hit.state,-sign*6,1310).code,undefined);
});
function rig(){
  const output=[],control=new Controller(c=>output.push(c));
  const tick=(now,code=9,extra={})=>control.actualizar({now,motionTime:now,vertical:0,candidate:{code},ready:true,...extra});
  control.iniciar(true,{code:9});tick(0);tick(250);
  return {output,control,tick};
}
test('Estabilidad de 250 ms, cambio de dirección y STOP inmediato',()=>{
  const {tick,output}=rig();
  tick(300,1);tick(549,1);assert.deepEqual(output,[]);
  tick(550,1);tick(570,1);tick(600,2);tick(850,2);tick(900);
  assert.deepEqual(output,[1,9,2,9]);
});
test('Pulso de pala, frenado y neutral para rearmar',()=>{
  const {tick,output}=rig();
  tick(400,9,{vertical:6});tick(560,9,{vertical:-6});
  tick(1059,2);tick(1060,2);tick(1400,2);tick(1700,2);
  assert.deepEqual(output,[5,9]);
});
test('Liberación, pérdida de datos o cambio de pantalla desarman',()=>{
  const {control,tick,output}=rig();
  tick(300,1);tick(570,1);tick(620,1,{ready:false});tick(1000,1);
  assert.equal(control.held,false);assert.deepEqual(output,[1,9]);
  assert.equal(control.iniciar(true,{code:1}),false);
});
test('Conflicto táctil durante movimiento',()=>{
  const {control,tick,output}=rig();tick(310,3,{touch:12});
  assert.equal(control.held,false);assert.deepEqual(output,[9]);
});
test('Los 12 códigos del laboratorio funcionan con un catálogo físico reducido',async()=>{
  const id=crypto.randomUUID();
  const api=new Api(async(url,opts)=>{
    const path=new URL(url).pathname;
    if(path==='/auth/login')return Response.json({access_token:'ensayo'});
    assert.equal(opts.headers.Authorization,'Bearer ensayo');
    if(path.endsWith('/comandos'))return Response.json([{id_vehiculo:1,activo:true,codigo:9,nombre:'DETENER'}]);
    if(path.endsWith('/sensores/movimientos')){
      assert.equal(opts.method,'POST');
      const msg=JSON.parse(opts.body);
      assert.deepEqual(Object.keys(msg).sort(),['codigo','id_evento']);
      return Response.json({evento:'movimiento',id_vehiculo:1,...msg},{status:201});
    }
    return Response.json({id_vehiculo:1,activo:true,nombre:'Ensayo'});
  });
  await api.login('ensayo','ensayo');
  for(const c of labels.keys()) assert.equal((await api.publish(c,id)).status,201);
  await assert.rejects(api.publish(7,id));
});
test('HTTP 422, acuse ajeno y JSON inválido son errores',async()=>{
  for(const response of [Response.json({detail:'No autorizado'},{status:422}),Response.json({},{status:201}),new Response('texto')]){
    const api=new Api(async()=>response);api.token='ensayo';
    await assert.rejects(api.publish(2,crypto.randomUUID()));
  }
});
test('STOP invalida acuse tardío y distingue WSS ajeno o de otra unidad',async()=>{
  const calls=[],logs=[],matched=[];
  const api={publish(code,id){return new Promise(resolve=>calls.push({code,id,resolve}));}};
  const pub=new Publication(api,m=>logs.push(m),assert.fail,e=>matched.push(e.codigo));
  const move=pub.send(2),stop=pub.send(9);
  for(const vehicle of [2,1]) pub.event({evento:'movimiento',id_vehiculo:vehicle,codigo:2,id_evento:calls[0].id});
  calls[1].resolve();await stop;calls[0].resolve();await move;
  assert.deepEqual(matched,[2]);assert.match(logs.at(-1),/HTTP 201 · 9/);
  assert.ok(!logs.some(msg=>msg.startsWith('HTTP 201 · 2')));pub.clear();
});


test('De avance a derecha pasando por dos ejes, sin soltar la habilitación',()=>{
  const {control,tick,output}=rig();
  tick(300,1);tick(550,1);
  const diagonal={candidate:orientation({...p,beta:-18,gamma:15},p)};
  tick(600,9,diagonal);tick(800,9,diagonal);
  assert.equal(control.held,true);
  assert.deepEqual(output,[1,9]);
  tick(850,3);tick(1099,3);assert.deepEqual(output,[1,9]);
  tick(1100,3);assert.deepEqual(output,[1,9,3]);
  control.detener();assert.deepEqual(output,[1,9,3,9]);
});

for(const [sign,code] of [[-1,6],[1,5]]) test('Frenado suave con cruce de ejes · '+code,()=>{
  const {tick,output}=rig();
  const crossing={code:9,crossing:true};
  tick(360,9,{vertical:0.8});
  for(const [t,a] of [[400,3.2],[440,3.7],[475,0.5],[520,-2.7],[550,-2.9]])
    tick(t,9,{candidate:crossing,vertical:sign*a});
  tick(1050);
  assert.deepEqual(output,[code,9]);
});
test('Una sola muestra leve seguida de frenado fuerte no invierte el gesto',()=>{
  const onset=shakeStep({},-3.2,500);
  const brake=shakeStep(onset.state,7,630);
  assert.equal(brake.code,undefined);
  assert.equal(shakeStep(brake.state,-6,660).code,undefined);
});
