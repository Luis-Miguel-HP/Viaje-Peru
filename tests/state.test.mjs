import test from 'node:test';
import assert from 'node:assert/strict';
import {makeHandler} from '../lib/state.mjs';
const password='testing-password-not-for-production';
const headers={'Content-Type':'application/json','X-Rumbo-Request':'1'};
const req=(path,method='GET',cookie='',body)=>new Request('https://example.netlify.app'+path,{method,headers:{...headers,...(cookie?{cookie}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
const initial={version:1,people:[{id:'p1',name:'Ana',color:'#388268'}],contributions:[{id:'c1',personId:'p1',date:'2026-12-16',cents:150000}],demo:false};
function fixture(){
  let entry=null,counter=0;
  const store={
    async getWithMetadata(){return entry?structuredClone(entry):null},
    async setJSON(key,value,options){
      if(options.onlyIfNew&&entry||options.onlyIfMatch&&entry?.etag!==options.onlyIfMatch)return {modified:false};
      entry={etag:String(++counter),data:structuredClone(value)};return {modified:true,etag:entry.etag};
    }
  };
  const handler=()=>makeHandler({password,getStore:()=>store});
  return {handler};
}
async function login(handle){const res=await handle(req('/api/login','POST','',{password}));assert.equal(res.status,200);const raw=res.headers.get('set-cookie');assert.match(raw,/HttpOnly; Secure; SameSite=Strict/);return raw.split(';')[0]}
test('access control, wrong password and signed session',async()=>{
  const h=fixture().handler();assert.equal((await h(req('/api/state'))).status,401);
  assert.equal((await h(req('/api/login','POST','',{password:'incorrecta'}))).status,401);
  const cookie=await login(h);
  assert.equal((await h(req('/api/state','GET',cookie+'x'))).status,401);
  assert.equal((await h(req('/api/state','GET',cookie))).status,200);
  assert.match((await h(req('/api/logout','POST',cookie,{}))).headers.get('set-cookie'),/Max-Age=0/);
});
test('write, open in another device, new function invocation, delete',async()=>{
  const f=fixture(), h=f.handler(), c1=await login(h);
  assert.equal((await (await h(req('/api/state','GET',c1))).json()).revision,0);
  const write=await h(req('/api/state','PUT',c1,{revision:0,state:initial}));assert.equal(write.status,200);
  const newHandler=f.handler(), c2=await login(newHandler);
  assert.deepEqual(await (await newHandler(req('/api/state','GET',c2))).json(),{revision:1,state:initial});
  const deleted={...initial,contributions:[]};
  assert.equal((await newHandler(req('/api/state','PUT',c2,{revision:1,state:deleted}))).status,200);
  assert.deepEqual((await (await h(req('/api/state','GET',c1))).json()).state,deleted);
});
test('two independent requests cannot overwrite each other',async()=>{
  const h=fixture().handler(),c1=await login(h),c2=await login(h);
  const results=await Promise.all([h(req('/api/state','PUT',c1,{revision:0,state:initial})),h(req('/api/state','PUT',c2,{revision:0,state:{...initial,contributions:[]}}))]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  assert.equal((await h(req('/api/state','PUT',c2,{revision:0,state:initial}))).status,409);
});
test('invalid dates, missing family and unauthorized write rejected',async()=>{
  const h=fixture().handler(),cookie=await login(h);
  const invalid={...initial,contributions:[{...initial.contributions[0],date:'2026-02-30'}]};
  assert.equal((await h(req('/api/state','PUT',cookie,{revision:0,state:invalid}))).status,400);
  assert.equal((await h(req('/api/state','PUT',cookie,{revision:0,state:{...initial,people:[]}}))).status,400);
  assert.equal((await h(req('/api/state','PUT','',{revision:0,state:initial}))).status,401);
  const missing=new Request('https://example.netlify.app/api/state',{method:'PUT',headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify({revision:0,state:initial})});
  assert.equal((await h(missing)).status,403);
  assert.equal((await (await h(req('/api/state','GET',cookie))).json()).revision,0);
});
test('misconfigured password and storage outage fail closed',async()=>{
  const bad=makeHandler({password:'',getStore:()=>{throw Error()}});
  assert.equal((await bad(req('/api/state'))).status,503);
  const h=makeHandler({password,getStore:()=>{throw Error('test failure')}});
  const cookie=await login(h);assert.equal((await h(req('/api/state','PUT',cookie,{revision:0,state:initial}))).status,503);
});
