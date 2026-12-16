import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
const colors=['#388268','#cf8c53','#7986b5','#b0708c','#a4a45a','#467b9d','#937c63','#705a9b'];
const blank=()=>({version:1,people:[],contributions:[],demo:false});
const key='family-record-v1', maxBytes=2*1024*1024, lifetime=30*24*60*60, cookie='rumbo_session';
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
export function normalize(o){
  if(!o||o.version!==1||!Array.isArray(o.people)||!Array.isArray(o.contributions))throw Error('Formato inválido.');
  const ids=new Set(), cids=new Set();
  const people=o.people.map((p,i)=>{
    if(!p||typeof p.id!=='string'||!p.id||ids.has(p.id)||typeof p.name!=='string'||!p.name.trim()||p.name.length>80)throw Error('Familiar inválido.');
    ids.add(p.id);return {id:p.id,name:p.name.trim(),color:colors.includes(p.color)?p.color:colors[i%colors.length]};
  });
  const contributions=o.contributions.map(c=>{
    if(!c||typeof c.id!=='string'||!c.id||cids.has(c.id)||!ids.has(c.personId)||!Number.isSafeInteger(c.cents)||c.cents<=0||!validDate(c.date))throw Error('Aporte inválido.');
    cids.add(c.id);return {id:c.id,personId:c.personId,cents:c.cents,date:c.date};
  });
  if(!Number.isSafeInteger(contributions.reduce((a,c)=>a+c.cents,0)))throw Error('Total inválido.');
  return {version:1,people,contributions,demo:o.demo===true};
}
const reply=(status,obj,extra={})=>new Response(JSON.stringify(obj),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...extra}});
const digest=s=>createHash('sha256').update(s).digest();
const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&timingSafeEqual(digest(a),digest(b));
const sign=(expiry,password)=>createHmac('sha256',password).update('rumbo-session-v1:'+expiry).digest('hex');
const now=()=>Math.floor(Date.now()/1000);
const validSession=(req,password)=>{
  const value=(req.headers.get('cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(cookie+'='))?.slice(cookie.length+1)||'';
  const [expiry,signature,...rest]=value.split('.');
  return !rest.length&&/^\d+$/.test(expiry)&&Number(expiry)>now()&&Number(expiry)<=now()+lifetime&&equal(signature,sign(expiry,password));
};
const setCookie=(value,maxAge)=>cookie+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+maxAge;
async function readBody(req){
  const length=Number(req.headers.get('content-length')||0);
  if(length>maxBytes)throw Error('El tamaño supera 2 MB.');
  const text=await req.text();
  if(Buffer.byteLength(text)>maxBytes)throw Error('El tamaño supera 2 MB.');
  return JSON.parse(text);
}
export function makeHandler({getStore,password}){
  return async function handler(req){
    if(typeof password!=='string'||password.length<16)return reply(503,{error:'El administrador debe configurar RUMBO_PASSWORD (mínimo 16 caracteres).'});
    const path=new URL(req.url).pathname, method=req.method;
    if(method!=='GET'&&(req.headers.get('X-Rumbo-Request')!=='1'||!req.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')))return reply(403,{error:'Solicitud no permitida.'});
    if(path==='/api/login'&&method==='POST'){
      let body;try{body=await readBody(req)}catch{return reply(400,{error:'Solicitud inválida.'})}
      if(!equal(body?.password,password))return reply(401,{error:'Contraseña incorrecta.'});
      const expiry=now()+lifetime;
      return reply(200,{ok:true},{'Set-Cookie':setCookie(expiry+'.'+sign(String(expiry),password),lifetime)});
    }
    if(path==='/api/logout'&&method==='POST')return reply(200,{ok:true},{'Set-Cookie':setCookie('',0)});
    if(!validSession(req,password))return reply(401,{error:'Inicia sesión para acceder a los registros.'});
    if(path!=='/api/state'||!['GET','PUT'].includes(method))return reply(404,{error:'No encontrado.'});
    let update=null;
    if(method==='PUT'){
      try{
        const body=await readBody(req);
        if(!Number.isSafeInteger(body?.revision)||body.revision<0)throw Error('Revisión inválida.');
        update={revision:body.revision,state:normalize(body.state)};
      }catch{return reply(400,{error:'Datos inválidos o mayores de 2 MB. No se guardaron cambios.'})}
    }
    try{
      const store=getStore();
      const read=async()=>{
        const entry=await store.getWithMetadata(key,{type:'json',consistency:'strong'});
        if(!entry)return {etag:null,data:{revision:0,state:blank()}};
        if(!entry.etag||!Number.isSafeInteger(entry.data?.revision)||entry.data.revision<1)throw Error('Registro inválido');
        return {etag:entry.etag,data:{revision:entry.data.revision,state:normalize(entry.data.state)}};
      };
      const current=await read();
      if(method==='GET')return reply(200,current.data);
      if(current.data.revision!==update.revision)return reply(409,current.data);
      const next={revision:update.revision+1,state:update.state};
      const result=await store.setJSON(key,next,current.etag?{onlyIfMatch:current.etag}:{onlyIfNew:true});
      if(!result.modified)return reply(409,(await read()).data);
      return reply(200,next);
    }catch(error){console.error('Rumbo storage operation failed:',error?.name);return reply(503,{error:'No se pudo confirmar el acceso al almacenamiento. Intenta nuevamente.'})}
  };
}
