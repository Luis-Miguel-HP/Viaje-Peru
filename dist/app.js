'use strict';
const $=id=>document.getElementById(id), colors=['#388268','#cf8c53','#7986b5','#b0708c','#a4a45a','#467b9d','#937c63','#705a9b'];
const icons={grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',ledger:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',users:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-4M16 3a4 4 0 0 1 0 8"/><circle cx="9" cy="7" r="4"/>',download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>',plus:'<path d="M12 5v14M5 12h14"/>',wallet:'<rect x="3" y="5" width="18" height="15" rx="3"/><path d="M3 8V6l14-3v2m4 6h-5a2 2 0 0 0 0 4h5"/>',edit:'<path d="m14 5 5 5M4 20l4-1 12-12a2 2 0 0 0-3-3L5 16Z"/>',trash:'<path d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'};
const icon=name=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(icons[name]||'')+'</svg>';
document.querySelectorAll('[data-icon]').forEach(e=>e.innerHTML=icon(e.dataset.icon));
const escapeHtml=(s)=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const key='rumbo-peru-v1', blank=()=>({version:1,people:[],contributions:[],demo:false});
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const uid=()=>crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2);
const money=c=>'RD$ '+(c/100).toLocaleString('es-DO',{minimumFractionDigits:2,maximumFractionDigits:2});
const dateText=d=>new Date(d+'T12:00:00').toLocaleDateString('es-DO',{day:'numeric',month:'short',year:'numeric'});
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
function normalize(o){if(!o||o.version!==1||!Array.isArray(o.people)||!Array.isArray(o.contributions))throw Error('El archivo no tiene el formato de Rumbo a Perú.');const ids=new Set(), cids=new Set();const people=o.people.map((p,i)=>{if(!p||typeof p.id!=='string'||!p.id||ids.has(p.id)||typeof p.name!=='string'||!p.name.trim()||p.name.length>80)throw Error('Hay familiares inválidos o duplicados.');ids.add(p.id);return{id:p.id,name:p.name.trim(),color:colors.includes(p.color)?p.color:colors[i%colors.length]}});const contributions=o.contributions.map(c=>{if(!c||typeof c.id!=='string'||!c.id||cids.has(c.id)||!ids.has(c.personId)||!Number.isSafeInteger(c.cents)||c.cents<=0||!validDate(c.date))throw Error('Hay aportes inválidos o sin familiar asociado.');cids.add(c.id);return{id:c.id,personId:c.personId,cents:c.cents,date:c.date}});if(!Number.isSafeInteger(contributions.reduce((a,c)=>a+c.cents,0)))throw Error('El total excede el límite admitido.');return{version:1,people,contributions,demo:o.demo===true}}
let state=blank(), revision=null, saving=false, refreshing=false, modalRevision=null, legacy=null, signedIn=false, signingIn=false, signingOut=false;
try{const saved=localStorage.getItem(key);if(saved){const old=normalize(JSON.parse(saved));if(old.people.length||old.contributions.length)legacy=old}}catch(e){/* El registro anterior no se modifica. */}
function syncStatus(text,kind='ok'){$('syncText').textContent=text;$('syncBar').dataset.status=kind}
function showMigration(){
  const offer=!!legacy&&revision===0&&!state.people.length&&!state.contributions.length;
  $('migrationNotice').hidden=!offer;
  let imported=false;try{imported=localStorage.getItem(key+'-migrated')==='yes'}catch{}
  $('migrationWarning').hidden=!(legacy&&revision>0&&!imported&&JSON.stringify(legacy)!==JSON.stringify(state));
}
function applyServer(data){
  if(!Number.isSafeInteger(data.revision)||data.revision<0)throw Error('Respuesta del servidor inválida.');
  const next=normalize(data.state);
  if(revision!==null&&data.revision<revision)return;
  revision=data.revision;state=next;render();showMigration();
}
async function request(path,options={}){
  const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),15000);
  try{return await fetch(path,{cache:'no-store',credentials:'same-origin',...options,signal:controller.signal})}
  finally{clearTimeout(timeout)}
}
function showLogin(){
  signedIn=false;revision=null;state=blank();render();
  $('loginPanel').hidden=false;$('mainContent').hidden=true;$('mainContent').inert=true;
  $('globalAdd').disabled=true;$('logout').hidden=true;
  if($('modal').open)$('modal').close();
  syncStatus('Inicia sesión para acceder a tus ahorros.','saving');
}
function showContent(){
  signedIn=true;$('loginPanel').hidden=true;$('mainContent').hidden=false;$('mainContent').inert=false;
  $('globalAdd').disabled=false;$('logout').hidden=false;
}
const jsonOptions=(method,body)=>({method,headers:{'Content-Type':'application/json','X-Rumbo-Request':'1'},body:JSON.stringify(body)});
$('loginForm').onsubmit=async e=>{
  e.preventDefault();if(signingIn)return;signingIn=true;$('loginSubmit').disabled=true;$('loginError').textContent='';
  try{
    const resp=await request('/api/login',jsonOptions('POST',{password:$('loginPassword').value}));
    const data=await resp.json();
    if(!resp.ok)throw Error(data.error||'No se pudo iniciar sesión.');
    $('loginPassword').value='';await refresh(true);
  }catch(e){$('loginError').textContent=e.message||'No se pudo iniciar sesión.'}
  finally{signingIn=false;$('loginSubmit').disabled=false}
};
$('logout').onclick=async()=>{
  if(saving||refreshing||signingOut)return;signingOut=true;
  try{const response=await request('/api/logout',jsonOptions('POST',{}));if(!response.ok)throw Error('No se pudo cerrar la sesión.');showLogin()}
  catch(e){toast('No se pudo cerrar la sesión. Intenta nuevamente.')}finally{signingOut=false}
};
async function refresh(force=false){
  if(saving||refreshing||signingOut||(!force&&(!signedIn||$('modal').open)))return;
  refreshing=true;
  try{
    const response=await request('/api/state');
    if(response.status===401){showLogin();return}
    if(!response.ok){const data=await response.json();throw Error(data.error||'Servidor no disponible.')}
    const data=await response.json();
    if(!saving&&!$('modal').open){applyServer(data);syncStatus('Datos sincronizados · guardado automático');showContent()}
  }catch(e){syncStatus(revision===null?(e.message||'No se pudo conectar al servidor. Reintentar.'):'Sin conexión · se muestran los últimos datos consultados.','error')}
  finally{refreshing=false}
}
async function save(next){
  if(saving||signingOut||revision===null){toast('Espera a que se conecte el servidor.');return false}
  const expected=$('modal').open?modalRevision:revision;
  if(expected!==revision){toast('Los datos cambiaron. Cierra el formulario y vuelve a abrirlo.');return false}
  saving=true;$('submitModal').disabled=true;$('cancelModal').disabled=true;$('closeModal').disabled=true;syncStatus('Guardando en el servidor…','saving');
  try{
    const response=await request('/api/state',jsonOptions('PUT',{revision:expected,state:next}));
    if(response.status===401){showLogin();toast('La sesión expiró. Inicia sesión y vuelve a intentar.');return false}
    const data=await response.json();
    if(response.status===409){applyServer(data);syncStatus('Datos actualizados desde otro dispositivo.');toast('Otro dispositivo modificó los datos. Cierra el formulario y vuelve a intentar.');return false}
    if(!response.ok)throw Error(data.error||'No se pudo confirmar el guardado.');
    applyServer(data);syncStatus('Guardado en el servidor · '+new Date().toLocaleTimeString('es-DO',{hour:'2-digit',minute:'2-digit'}));return true;
  }catch(e){syncStatus('No se pudo confirmar el guardado. Verifica la conexión.','error');toast(e.message||'No se pudo confirmar el guardado.');return false}
  finally{saving=false;$('submitModal').disabled=false;$('cancelModal').disabled=false;$('closeModal').disabled=false}
}
$('retrySync').onclick=()=>refresh(true);
$('migrateLegacy').onclick=()=>{
  if(!legacy||revision!==0)return;
  confirmation('Recuperar datos de este navegador','Se copiarán '+legacy.people.length+' familiares y '+legacy.contributions.length+' aportes al servidor compartido. Los datos originales del navegador se conservarán.','Recuperar datos',async()=>{if(!await save(legacy))return false;try{localStorage.setItem(key+'-migrated','yes')}catch{}showMigration();toast('Datos recuperados en el servidor.');return true});
};
let timer;function toast(t){$('toast').textContent=t;$('toast').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,4500)}
const person=id=>state.people.find(p=>p.id===id), sum=cs=>cs.reduce((a,c)=>a+c.cents,0), sorted=cs=>[...cs].sort((a,b)=>b.date.localeCompare(a.date)||state.contributions.indexOf(b)-state.contributions.indexOf(a)), initials=name=>name.trim().split(/\s+/).slice(0,2).map(x=>x.charAt(0).toUpperCase()).join('');
const stats=()=>state.people.map(p=>{const contributions=state.contributions.filter(c=>c.personId===p.id);return{...p,total:sum(contributions),count:contributions.length}}).sort((a,b)=>b.total-a.total);
const avatar=p=>'<span class="avatar" style="background:'+p.color+'">'+escapeHtml(initials(p.name))+'</span>';
const empty=(name,desc)=>'<div class="empty"><span class="empty-icon">'+icon(name)+'</span>'+escapeHtml(desc)+'</div>';
const button=(name,action,id,label)=>'<button class="icon-btn" data-action="'+action+'" data-id="'+escapeHtml(id)+'" aria-label="'+label+'" title="'+label+'">'+icon(name)+'</button>';
function render(){
const total=sum(state.contributions), ss=stats(), sortedC=sorted(state.contributions);
$('total').textContent=money(total);$('peopleCount').textContent=state.people.length;$('contributionCount').textContent=state.contributions.length;$('lastContribution').textContent=sortedC.length?'Último aporte: '+dateText(sortedC[0].date):'Sin aportes todavía';$('donutTotal').textContent=money(total);
let offset=0;const segments=ss.filter(p=>p.total>0).map(p=>{const start=offset;offset+=p.total/total*100;return p.color+' '+start+'% '+offset+'%'});
$('donut').style.background=segments.length?'conic-gradient('+segments.join(',')+')':'#e4ebe3';
$('breakdown').innerHTML=ss.length?ss.map(p=>{const per=total?p.total/total*100:0;return '<div class="person-line"><div class="person-line-top"><span class="person-name"><i class="color-dot" style="background:'+p.color+'"></i><span>'+escapeHtml(p.name)+'</span></span><strong>'+money(p.total)+'</strong></div><div class="track"><div style="width:'+per+'%;background:'+p.color+'"></div></div><span class="share">'+per.toLocaleString('es-DO',{maximumFractionDigits:1})+'% del total</span></div>'}).join(''):empty('users','Agrega familiares para ver aquí sus ahorros.');
$('recentList').innerHTML=sortedC.length?sortedC.slice(0,5).map(c=>{const p=person(c.personId);return '<div class="activity-row">'+avatar(p)+'<div class="activity-info"><strong>'+escapeHtml(p.name)+'</strong><small>'+dateText(c.date)+'</small></div><span class="amount">+'+money(c.cents)+'</span></div>'}).join(''):empty('ledger','Todavía no hay aportes registrados.');
$('welcome').hidden=state.people.length>0;$('demoBanner').hidden=!state.demo;
$('personCards').innerHTML=ss.length?ss.map(p=>'<article class="panel person-card">'+avatar(p)+'<h3>'+escapeHtml(p.name)+'</h3><span class="muted">'+p.count+' aporte'+(p.count===1?'':'s')+'</span><div class="metric-value">'+money(p.total)+'</div><span class="muted">Ahorro acumulado</span><div class="actions"><button class="primary" data-action="person-contribution" data-id="'+escapeHtml(p.id)+'">'+icon('plus')+' Aporte</button>'+button('edit','edit-person',p.id,'Editar familiar')+button('trash','delete-person',p.id,'Eliminar familiar')+'</div></article>').join(''):'<article class="panel">'+empty('users','Aún no hay familiares. Agrega el primero para comenzar.')+'</article>';
const selected=$('filterPerson').value;$('filterPerson').innerHTML='<option value="">Todos</option>'+state.people.map(p=>'<option value="'+escapeHtml(p.id)+'">'+escapeHtml(p.name)+'</option>').join('');$('filterPerson').value=state.people.some(p=>p.id===selected)?selected:'';renderHistory();
}
function renderHistory(){const who=$('filterPerson').value,from=$('filterFrom').value,to=$('filterTo').value;const list=sorted(state.contributions.filter(c=>(!who||c.personId===who)&&(!from||c.date>=from)&&(!to||c.date<=to)));$('historyCount').textContent=list.length+' aporte'+(list.length===1?'':'s');$('historyTotal').textContent=money(sum(list));$('historyRows').innerHTML=list.length?list.map(c=>{const p=person(c.personId);return '<tr><td><div class="person-name">'+avatar(p)+'<span>'+escapeHtml(p.name)+'</span></div></td><td>'+dateText(c.date)+'</td><td class="amount">'+money(c.cents)+'</td><td><div class="actions">'+button('edit','edit-contribution',c.id,'Editar aporte')+button('trash','delete-contribution',c.id,'Eliminar aporte')+'</div></td></tr>'}).join(''):'<tr><td colspan="4">'+empty('ledger','No hay aportes que mostrar.')+'</td></tr>'}
const pages={inicio:'Resumen',aportes:'Aportes',familia:'Familiares',datos:'Datos y respaldo'};
function navigate(page){if(!pages[page])page='inicio';document.querySelectorAll('.page').forEach(e=>e.hidden=e.id!==page);document.querySelectorAll('.nav').forEach(e=>{e.classList.toggle('active',e.dataset.page===page);if(e.dataset.page===page)e.setAttribute('aria-current','page');else e.removeAttribute('aria-current')});$('crumb').textContent=pages[page];if(location.hash!=='#'+page)location.hash=page;window.scrollTo(0,0)}
document.querySelectorAll('[data-page],[data-go]').forEach(e=>e.addEventListener('click',()=>navigate(e.dataset.page||e.dataset.go)));window.addEventListener('hashchange',()=>navigate(location.hash.slice(1)));['filterPerson','filterFrom','filterTo'].forEach(id=>$(id).addEventListener('change',renderHistory));$('clearFilters').onclick=()=>{['filterPerson','filterFrom','filterTo'].forEach(id=>$(id).value='');renderHistory()};
let submitAction=null;function openModal(title,subtitle,fields,submit,onSubmit){if(revision===null||saving){toast('Espera a que se conecte el servidor.');return}modalRevision=revision;$('modalTitle').textContent=title;$('modalSubtitle').textContent=subtitle;$('modalFields').innerHTML=fields;$('submitModal').textContent=submit;$('submitModal').classList.remove('danger');$('formError').textContent='';submitAction=onSubmit;$('modal').showModal()}
function confirmation(title,description,submit,onConfirm){openModal(title,description,'',submit,()=>onConfirm());$('submitModal').classList.add('danger');$('cancelModal').focus()}
const field=(label,input)=>'<div class="field"><label for="modal-'+label.id+'">'+label.text+'</label>'+input+'</div>';
function personModal(p=null,after=null){openModal(p?'Editar familiar':'Agregar familiar','Registra a una persona que participará en el viaje.',field({id:'name',text:'Nombre'},'<input id="modal-name" name="name" required maxlength="80" value="'+escapeHtml(p?.name||'')+'" placeholder="Ej. María" autocomplete="off">'),p?'Guardar cambios':'Agregar familiar',async fd=>{const name=String(fd.get('name')).trim();if(!name)throw Error('Escribe el nombre.');if(state.people.some(x=>x.id!==p?.id&&x.name.toLocaleLowerCase()===name.toLocaleLowerCase()))throw Error('Ya existe un familiar con ese nombre.');const newP={id:p?.id||uid(),name,color:p?.color||colors[state.people.length%colors.length]};const next={...state,people:p?state.people.map(x=>x.id===p.id?newP:x):[...state.people,newP]};if(await save(next)){toast(p?'Familiar actualizado.':'Familiar agregado.');if(after)setTimeout(()=>after(newP.id),0);return true}return false})}
function contributionModal(c=null,preselect=''){if(!state.people.length){personModal(null,id=>contributionModal(null,id));return}const options=state.people.map(p=>'<option value="'+escapeHtml(p.id)+'" '+((c?.personId||preselect)===p.id?'selected':'')+'>'+escapeHtml(p.name)+'</option>').join('');openModal(c?'Editar aporte':'Registrar aporte','Añade un nuevo monto al ahorro familiar.',field({id:'amount',text:'Monto (RD$)'},'<input required name="amount" id="modal-amount" type="number" min="0.01" max="999999999.99" step="0.01" inputmode="decimal" placeholder="0.00" value="'+(c?(c.cents/100).toFixed(2):'')+'">')+field({id:'person',text:'Familiar'},'<select required id="modal-person" name="person"><option value="">Selecciona una persona</option>'+options+'</select>')+field({id:'date',text:'Fecha del aporte'},'<input required type="date" name="date" id="modal-date" value="'+(c?.date||today())+'">'),c?'Guardar cambios':'Registrar aporte',async fd=>{const raw=String(fd.get('amount')),who=String(fd.get('person')),date=String(fd.get('date'));if(!/^\d+(\.\d{1,2})?$/.test(raw))throw Error('Introduce un monto positivo con hasta dos decimales.');const cents=Math.round(Number(raw)*100);if(!Number.isSafeInteger(cents)||cents<=0||cents>99999999999||!person(who)||!validDate(date))throw Error('Verifica el monto, el familiar y la fecha.');const item={id:c?.id||uid(),personId:who,cents,date};const next={...state,contributions:c?state.contributions.map(x=>x.id===c.id?item:x):[...state.contributions,item]};if(!Number.isSafeInteger(sum(next.contributions)))throw Error('El total excede el límite admitido.');if(await save(next)){toast(c?'Aporte actualizado.':'Aporte registrado correctamente.');return true}return false})}
$('modalForm').addEventListener('submit',async e=>{e.preventDefault();if(saving)return;try{if(await submitAction(new FormData(e.currentTarget)))$('modal').close()}catch(err){$('formError').textContent=err.message}});$('closeModal').onclick=$('cancelModal').onclick=()=>$('modal').close();['globalAdd','heroAdd','addFromHistory'].forEach(id=>$(id).onclick=()=>contributionModal());['addPerson','addPersonDash','firstPerson'].forEach(id=>$(id).onclick=()=>personModal());
document.addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(!b)return;const id=b.dataset.id,c=state.contributions.find(x=>x.id===id),p=person(id);switch(b.dataset.action){case'person-contribution':contributionModal(null,id);break;case'edit-person':personModal(p);break;case'edit-contribution':contributionModal(c);break;case'delete-contribution':if(c)confirmation('Eliminar aporte', '¿Eliminar el aporte de '+money(c.cents)+' de '+person(c.personId).name+' del '+dateText(c.date)+'? Se actualizará el total acumulado.','Eliminar aporte',async()=>{if(!await save({...state,contributions:state.contributions.filter(x=>x.id!==id)}))return false;toast('Aporte eliminado.');return true});break;case'delete-person':if(!p)break;if(state.contributions.some(x=>x.personId===id)){toast('Elimina primero los aportes de este familiar para conservar la integridad del historial.');break}confirmation('Eliminar familiar','¿Eliminar a '+p.name+' de la lista de familiares?','Eliminar familiar',async()=>{if(!await save({...state,people:state.people.filter(x=>x.id!==id)}))return false;toast('Familiar eliminado.');return true});break}});
$('loadDemo').onclick=async()=>{if(state.people.length||state.contributions.length)return;const names=['Fulana','Fulano','Fulano 3'];const ps=names.map((name,i)=>({name,id:uid(),color:colors[i]}));await save({version:1,demo:true,people:ps,contributions:[250000,50000,200000].map((cents,i)=>({id:uid(),personId:ps[i].id,cents,date:today()}))})};
$('clearDemo').onclick=()=>{confirmation('Empezar desde cero','Se eliminarán todos los datos actuales de ejemplo y podrás comenzar un registro vacío.','Empezar desde cero',async()=>{if(!await save(blank()))return false;toast('Registro nuevo listo.');return true})};
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000)}
$('exportLegacy').onclick=()=>{if(legacy)download(new Blob([JSON.stringify(legacy,null,2)],{type:'application/json'}),'rumbo-peru-datos-anteriores-'+today()+'.json')};
$('exportJson').onclick=()=>download(new Blob([JSON.stringify(state,null,2)],{type:'application/json'}),'rumbo-peru-respaldo-'+today()+'.json');$('importJson').onclick=()=>$('fileInput').click();$('fileInput').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>2*1024*1024)throw Error('El archivo supera 2 MB.');const next=normalize(JSON.parse(await file.text()));confirmation('Restaurar respaldo','¿Restaurar '+next.people.length+' familiares y '+next.contributions.length+' aportes? Se reemplazarán todos los datos actuales.','Restaurar respaldo',async()=>{if(!await save(next))return false;toast('Respaldo restaurado correctamente.');return true})}catch(err){toast('No se pudo importar: '+err.message)}finally{e.target.value=''}};
// Minimal standards-compliant Excel workbook (ZIP store + Office Open XML).
const encoder=new TextEncoder(), xml=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c])).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'');
function zip(files){const out=[], central=[];let offset=0,cSize=0;const crc=data=>{let r=0xFFFFFFFF;for(const b of data){r^=b;for(let i=0;i<8;i++)r=(r>>>1)^((r&1)?0xEDB88320:0)}return (r^0xFFFFFFFF)>>>0};for(const [name,content] of Object.entries(files)){const n=encoder.encode(name),data=encoder.encode(content),check=crc(data),h=new Uint8Array(30+n.length),v=new DataView(h.buffer);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint32(14,check,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,n.length,true);h.set(n,30);out.push(h,data);const ch=new Uint8Array(46+n.length),cv=new DataView(ch.buffer);cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint32(16,check,true);cv.setUint32(20,data.length,true);cv.setUint32(24,data.length,true);cv.setUint16(28,n.length,true);cv.setUint32(42,offset,true);ch.set(n,46);central.push(ch);cSize+=ch.length;offset+=h.length+data.length}const end=new Uint8Array(22),ev=new DataView(end.buffer);ev.setUint32(0,0x06054b50,true);ev.setUint16(8,central.length,true);ev.setUint16(10,central.length,true);ev.setUint32(12,cSize,true);ev.setUint32(16,offset,true);return new Blob([...out,...central,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})}
const xhead='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
function sheet(rows){return xhead+'<worksheet xmlns="'+ns+'"><cols><col min="1" max="1" width="30" customWidth="1"/><col min="2" max="4" width="20" customWidth="1"/></cols><sheetData>'+rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>{const ref=String.fromCharCode(65+j)+(i+1);return typeof v==='number'?'<c r="'+ref+'" s="'+((j===1||j===2)&&i>0?1:0)+'"><v>'+v+'</v></c>':'<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+xml(v)+'</t></is></c>'}).join('')+'</row>').join('')+'</sheetData></worksheet>'}
function makeWorkbook(){const total=sum(state.contributions);return zip({'[Content_Types].xml':xhead+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>','_rels/.rels':xhead+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>','xl/workbook.xml':xhead+'<workbook xmlns="'+ns+'" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Resumen" sheetId="1" r:id="rId1"/><sheet name="Aportes" sheetId="2" r:id="rId2"/></sheets></workbook>','xl/_rels/workbook.xml.rels':xhead+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>','xl/styles.xml':xhead+'<styleSheet xmlns="'+ns+'"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>','xl/worksheets/sheet1.xml':sheet([['Familiar','Ahorro acumulado (DOP)','Aportes'],...stats().map(p=>[p.name,p.total/100,p.count]),['GRAN TOTAL',total/100,state.contributions.length]]),'xl/worksheets/sheet2.xml':sheet([['Familiar','Fecha','Monto (DOP)'],...sorted(state.contributions).map(c=>[person(c.personId).name,c.date,c.cents/100])])})}
['exportExcel','exportTop'].forEach(id=>$(id).onclick=()=>{download(makeWorkbook(),'rumbo-peru-ahorros-'+today()+'.xlsx');toast('Archivo Excel preparado.')});
render();navigate(location.hash.slice(1));$('modal').addEventListener('cancel',e=>{if(saving)e.preventDefault()});
$('modal').addEventListener('close',()=>refresh());
refresh(true);setInterval(()=>{if(!document.hidden)refresh()},60000);
window.addEventListener('focus',()=>refresh());window.addEventListener('online',()=>refresh(true));
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
