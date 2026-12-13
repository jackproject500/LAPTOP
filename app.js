'use strict';
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const app=$('#app');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const naira=n=>n?'₦'+Number(n).toLocaleString('en-NG'):'No price yet';
const num=v=>{const n=parseFloat(String(v??'').replace(/,/g,''));return Number.isFinite(n)&&n>=0?n:''};
const ghz=n=>Number(n).toFixed(n*10%1?2:1);
const gb=n=>n>=1024?+(n/1024).toFixed(1)+'TB':n+'GB';
const ord=n=>n+(['th','st','nd','rd'][(n%100>>3^1)&&n%10]||'th');
const today=()=>new Date().toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
const STATUS={Available:'Available',Borrowed:'Borrowed',Repair:'Needs repair',Sold:'Sold'};
const LAPTOP_SVG='<svg viewBox="0 0 48 36"><rect x="9" y="5" width="30" height="21" rx="2"/><path d="M3 31h42"/></svg>';

/* ---------- storage ---------- */
let db,items=[];
const openDB=()=>new Promise((ok,no)=>{const r=indexedDB.open('laptop-storekeeper',1);r.onupgradeneeded=()=>{r.result.createObjectStore('laptops',{keyPath:'id'});r.result.createObjectStore('photos',{keyPath:'id'})};r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const tx=(stores,mode,fn)=>new Promise((ok,no)=>{const t=db.transaction(stores,mode);const out=fn(t);t.oncomplete=()=>ok(out&&out.result);t.onerror=t.onabort=()=>no(t.error)});
const getAll=s=>tx([s],'readonly',t=>t.objectStore(s).getAll());
const getOne=(s,id)=>tx([s],'readonly',t=>t.objectStore(s).get(id));
const load=async()=>{items=await getAll('laptops')};
const meta=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v)}catch(e){return null}};
async function save(l){l.updated=Date.now();await tx(['laptops'],'readwrite',t=>t.objectStore('laptops').put(l));await load()}
function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(toast.h);toast.h=setTimeout(()=>t.classList.remove('on'),2600)}

/* ---------- search ---------- */
const blank=()=>({lo:'',hi:'',price:'',ram:'',type:'',brand:'',gen:''});
let state={q:'',tab:'All',f:blank(),open:false};
function parse(text){
  let s=' '+text.toLowerCase().replace(/(\d),(?=\d)/g,'$1').replace(/₦/g,'')+' ';
  const c={words:[]};
  const take=(re,fn)=>{s=s.replace(re,(...m)=>fn(m)===false?m[0]:' ')};
  const money=(n,u)=>+n*(u==='m'?1e6:u==='k'?1e3:1);
  take(/\b(under|below|max|budget|less than)\s*(\d+(?:\.\d+)?)\s*(k|m)?\b/g,m=>{c.priceMax=money(m[2],m[3])});
  take(/\b(above|over|from)\s*(\d+(?:\.\d+)?)\s*(k|m)\b/g,m=>{c.priceMin=money(m[2],m[3])});
  take(/\b(\d+(?:\.\d+)?)\s*(k|m)\b/g,m=>{c.priceMax=money(m[1],m[2])});
  take(/\b(\d(?:\.\d+)?)\s*(?:-|to)\s*(\d(?:\.\d+)?)\s*(?:ghz|gh)\b/g,m=>{c.lo=+m[1];c.hi=+m[2]});
  take(/\b(\d(?:\.\d+)?)\s*(?:ghz|gh|hz)\b/g,m=>{c.lo=c.hi=+m[1]});
  take(/\b(\d\.\d{1,2})\s*(?:-|to)\s*(\d\.\d{1,2})\b/g,m=>{c.lo=+m[1];c.hi=+m[2]});
  take(/(?<![\w.-])(\d\.\d{1,2})(?![\w.])/g,m=>{c.lo=c.hi=+m[1]});
  take(/\b(\d{1,2})\s*(?:st|nd|rd|th)?\s*gen(?:eration)?\b/g,m=>{c.gen=+m[1]});
  take(/\bgen(?:eration)?\s*(\d{1,2})\b/g,m=>{c.gen=+m[1]});
  take(/\b(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)\b/g,m=>{c.batt=+m[1]});
  take(/\b(\d+)\s*(?:gb)?\s*ram\b|\bram\s*(\d+)\s*(?:gb)?\b/g,m=>{c.ram=+(m[1]||m[2])});
  take(/\b(\d+)\s*(gb|tb)?\s*(ssd|hdd|nvme|emmc)\b/g,m=>{const n=+m[1]*(m[2]==='tb'?1024:1);if(n<=64)c.ram=n;else c.size=n;c.type=m[3]});
  take(/\b(\d+)\s*(gb|tb)\b/g,m=>{const n=+m[1]*(m[2]==='tb'?1024:1);if(n<=64)c.ram=n;else c.size=n});
  take(/\b(ssd|hdd|nvme|emmc)\b/g,m=>{c.type=m[1]});
  take(/\b(back ?lit|back ?light|keyboard ?light|light)\b/g,()=>{c.light=true});
  take(/\btouch(screen)?\b/g,()=>{c.touch=true});
  take(/\bshelf\s*(\w+)/g,m=>{c.shelf=m[1]});
  c.words=s.split(/\s+/).filter(w=>w&&!['laptop','laptops','with','and','a','the','speed','core','processor','intel'].includes(w));
  return c;
}
function criteria(){
  const c=parse(state.q),f=state.f;
  if(f.lo!==''||f.hi!==''){c.lo=num(f.lo!==''?f.lo:f.hi);c.hi=num(f.hi!==''?f.hi:f.lo)}
  if(c.lo>c.hi)[c.lo,c.hi]=[c.hi,c.lo];
  if(f.price!=='')c.priceMax=num(f.price);
  if(f.ram!=='')c.ram=+f.ram;
  if(f.type)c.type=f.type.toLowerCase();
  if(f.brand)c.brand=f.brand;
  if(f.gen!=='')c.gen=+f.gen;
  return c;
}
const typeOK=(l,t)=>{const all=[l.type,l.type2].map(x=>String(x||'').toLowerCase());return t==='ssd'?all.some(x=>x==='ssd'||x==='nvme'):all.includes(t)};
function matches(l,c,skipRam){
  if(c.brand&&l.brand.toLowerCase()!==c.brand.toLowerCase())return false;
  if(c.gen!==undefined&&+l.gen!==c.gen)return false;
  if(c.ram&&!skipRam&&+l.ram!==c.ram)return false;
  if(c.type&&!typeOK(l,c.type))return false;
  if(c.size&&![+l.size,+l.size2].some(x=>x&&Math.abs(x-c.size)<=c.size*.07))return false;
  if(c.priceMax&&!(l.price&&l.price<=c.priceMax))return false;
  if(c.priceMin&&!(l.price>=c.priceMin))return false;
  if(c.batt&&!(l.battery>=c.batt))return false;
  if(c.light&&l.light!=='Yes')return false;
  if(c.touch&&l.touch!=='Yes')return false;
  if(c.shelf&&String(l.shelf).toLowerCase()!==c.shelf)return false;
  const hay=[l.brand,l.model,l.modelNo,l.cpu,l.notes,l.serial,l.borrower,STATUS[l.status]].join(' ').toLowerCase();
  const tight=hay.replace(/[-\s]/g,'');
  return c.words.every(w=>hay.includes(w)||tight.includes(w.replace(/-/g,'')));
}
const speedOf=l=>l.base!==''?l.base:l.turbo;
const gap=(l,c)=>{const v=speedOf(l);if(v==='')return Infinity;return v<c.lo?v-c.lo:v>c.hi?v-c.hi:0};
const order=(a,b)=>['Available','Borrowed','Repair','Sold'].indexOf(a.status)-['Available','Borrowed','Repair','Sold'].indexOf(b.status)||b.updated-a.updated;
function search(){
  const c=criteria();
  const inTab=items.filter(l=>state.tab==='All'||l.status===state.tab);
  let list=inTab.filter(l=>matches(l,c)),note='';
  if(!list.length&&c.ram){list=inTab.filter(l=>matches(l,c,true)&&+l.ram>c.ram);if(list.length)note=`No ${c.ram}GB RAM match. These have more RAM.`}
  if(c.lo===undefined)return{c,note,groups:[['',list.sort(order)]]};
  const by=(a,b)=>Math.abs(gap(a,c))-Math.abs(gap(b,c))||order(a,b);
  const known=list.filter(l=>speedOf(l)!=='').sort(by),d=l=>Math.abs(gap(l,c));
  const exact=known.filter(l=>d(l)<.049),close=known.filter(l=>d(l)>=.049&&d(l)<=.301),far=known.filter(l=>d(l)>.301);
  const want=c.lo===c.hi?ghz(c.lo)+' GHz':ghz(c.lo)+' to '+ghz(c.hi)+' GHz';
  const groups=[];
  if(exact.length)groups.push([`Exactly ${want}`,exact]);
  if(close.length)groups.push([exact.length?'Also close':`No exact ${want}. Close enough`,close]);
  if(!exact.length&&!close.length&&far.length)groups.push([`Nothing near ${want}. Nearest in the shop`,far.slice(0,5)]);
  return{c,note,groups};
}

/* ---------- views ---------- */
function cardHTML(l,c){
  const sp=speedOf(l),g=c&&c.lo!==undefined?gap(l,c):0;
  const diff=g&&Number.isFinite(g)?`, ${ghz(Math.round(Math.abs(g)*100)/100)} ${g>0?'faster':'slower'}`:'';
  const specs=[l.cpu,l.gen&&ord(+l.gen)+' gen',l.ram&&l.ram+'GB RAM',l.size&&gb(l.size)+' '+l.type].filter(Boolean).join(', ');
  const where=[l.shelf&&'Shelf '+l.shelf,l.row&&'row '+l.row,l.col&&'column '+l.col].filter(Boolean).join(', ');
  return `<button class="card" data-id="${esc(l.id)}"><div class="row">
  ${l.thumb?`<img class="thumb" src="${esc(l.thumb)}" alt="">`:`<div class="thumb">${LAPTOP_SVG}</div>`}
  <div><div class="name">${esc(l.brand)} ${esc(l.model)}</div><div class="spec">${esc(specs)}</div>
  ${sp!==''?`<span class="ghz">${ghz(sp)} GHz${l.turbo!==''&&l.turbo>sp?`, turbo ${ghz(l.turbo)}`:''}${diff}</span>`:''}</div></div>
  <div class="foot"><div><div class="price">${naira(l.price)}</div><div class="where">${esc(where||'No location')}</div></div>
  <span class="st ${l.status}">${STATUS[l.status]}${l.status==='Borrowed'&&l.borrower?' by '+esc(l.borrower):''}</span></div></button>`;
}
function ruler(c,shown){
  const vals=shown.map(speedOf).filter(v=>v!=='');
  const min=Math.max(0,Math.floor(Math.min(c.lo,...vals,1)*2)/2),max=Math.ceil(Math.max(c.hi,...vals,3)*2)/2;
  const x=v=>20+(v-min)/(max-min)*560;
  let t='';for(let v=min;v<=max+.01;v+=.5)t+=`<line x1="${x(v)}" x2="${x(v)}" y1="54" y2="68" stroke="#8d99d0" stroke-width="2"/><text x="${x(v)}" y="96" fill="#c5ccec" font-size="24" text-anchor="middle">${v.toFixed(1)}</text>`;
  const w=Math.max(x(c.hi)-x(c.lo),0);
  return `<div class="ruler"><div class="big">Customer wants ${c.lo===c.hi?ghz(c.lo):ghz(c.lo)+' to '+ghz(c.hi)} GHz</div>
  <svg viewBox="0 0 600 104" role="img" aria-label="Speed scale showing the laptops against the requested speed">
  <rect x="${x(c.lo)-14}" y="12" width="${w+28}" height="56" rx="14" fill="#ffb000" opacity=".28"/>
  <line x1="20" x2="580" y1="54" y2="54" stroke="#8d99d0" stroke-width="3"/>${t}
  <line x1="${x(c.lo)}" x2="${x(c.lo)}" y1="8" y2="68" stroke="#ffb000" stroke-width="4"/>${c.hi>c.lo?`<line x1="${x(c.hi)}" x2="${x(c.hi)}" y1="8" y2="68" stroke="#ffb000" stroke-width="4"/>`:''}
  ${[...new Set(vals)].map(v=>`<circle cx="${x(v)}" cy="38" r="12" fill="#fff" stroke="#111a3d" stroke-width="3"/>`).join('')}</svg></div>`;
}
function results(){
  const{c,note,groups}=search(),shown=groups.flatMap(g=>g[1]);
  let h=c.lo!==undefined&&shown.length?ruler(c,shown):'';
  if(note)h+=`<p class="warn">${note}</p>`;
  if(!items.length)h+=`<div class="empty"><h3>Your shelf is empty here</h3><p>Add your first laptop with the button below. To bring records from another phone, open Backup and import the file.</p></div>`;
  else if(!shown.length)h+=`<div class="empty"><h3>No laptop matches</h3><p>Try fewer words, or remove a filter.</p></div>`;
  else h+=groups.map(([t,l])=>`${t?`<div class="sect">${t}</div>`:`<div class="hint" style="margin:0 2px 8px">${l.length} laptop${l.length===1?'':'s'}</div>`}${l.map(x=>cardHTML(x,c)).join('')}`).join('');
  $('#results').innerHTML=h;
}
const opts=(list,sel,first)=>(first!==undefined?`<option value="">${first}</option>`:'')+list.map(o=>{const[v,t]=Array.isArray(o)?o:[o,o];return`<option value="${esc(v)}" ${String(sel)===String(v)?'selected':''}>${esc(t)}</option>`}).join('');
const uniq=k=>[...new Set(items.map(l=>l[k]).filter(v=>v!==''&&v!=null))].sort((a,b)=>String(a).localeCompare(String(b),undefined,{numeric:true}));
function home(){
  const count=s=>s==='All'?items.length:items.filter(l=>l.status===s).length;
  const f=state.f,active=Object.values(f).filter(v=>v!=='').length;
  const last=+meta('lastBackup')||0,stale=items.length>=3&&Date.now()-last>7*864e5;
  app.innerHTML=`<header><div class="top"><h1>Laptop Storekeeper</h1><button data-go="#backup">Backup</button></div>
  <div class="search"><input id="q" type="search" placeholder="Try: hp i5 8gb 1.8ghz" aria-label="Search laptops" value="${esc(state.q)}" autocomplete="off">
  <button id="ftoggle" aria-expanded="${state.open}">Filters${active?' ('+active+')':''}</button></div></header>
  <div class="tabs">${['All','Available','Borrowed','Repair','Sold'].map(s=>`<button data-tab="${s}" aria-pressed="${state.tab===s}">${s==='All'?'All':STATUS[s]} ${count(s)}</button>`).join('')}</div>
  <div class="pad">
  ${state.open?`<form class="panel grid" id="filters">
  <label>Speed from (GHz)<input name="lo" inputmode="decimal" value="${esc(f.lo)}"></label><label>Speed to (GHz)<input name="hi" inputmode="decimal" value="${esc(f.hi)}"></label>
  <label>Brand<select name="brand">${opts(uniq('brand'),f.brand,'Any')}</select></label><label>Generation<select name="gen">${opts(uniq('gen'),f.gen,'Any')}</select></label>
  <label>RAM<select name="ram">${opts(uniq('ram').map(r=>[r,r+'GB']),f.ram,'Any')}</select></label><label>Storage<select name="type">${opts(['SSD','HDD','NVMe','eMMC'],f.type,'Any')}</select></label>
  <label class="full">Highest price (₦)<input name="price" inputmode="numeric" value="${esc(f.price)}"></label>
  <button type="button" id="clear" class="full">Clear filters</button></form>`:''}
  ${stale?`<p class="warn">${last?'Your last backup is over a week old.':'You have not made a backup yet.'} <button data-go="#backup">Back up now</button></p>`:''}
  <div id="results"></div></div><button class="primary fab" data-go="#add">Add laptop</button>`;
  results();
  $('#q').oninput=e=>{state.q=e.target.value;results()};
  $('#q').onkeydown=e=>{if(e.key==='Enter')e.target.blur()};
  $('#ftoggle').onclick=()=>{state.open=!state.open;home()};
  $$('[data-tab]').forEach(b=>b.onclick=()=>{state.tab=b.dataset.tab;home()});
  const fm=$('#filters');
  if(fm){fm.oninput=()=>{Object.assign(state.f,Object.fromEntries(new FormData(fm)));results()};fm.onsubmit=e=>e.preventDefault();$('#clear').onclick=()=>{state.f=blank();state.q='';home()}}
}
const bar=t=>`<header><div class="top" style="margin:0"><button data-back>Back</button><h1>${t}</h1><span style="width:70px"></span></div></header>`;

async function detail(id){
  const l=items.find(x=>x.id===id);if(!l)return go('#');
  const photos=(await Promise.all((l.photos||[]).map(p=>getOne('photos',p)))).filter(Boolean);
  const rows=[['Model number',l.modelNo],['Processor',l.cpu],['Generation',l.gen&&ord(+l.gen)],['Normal speed',l.base!==''&&ghz(l.base)+' GHz'],['Turbo speed',l.turbo!==''&&ghz(l.turbo)+' GHz'],['RAM',l.ram&&l.ram+'GB'],['Storage',l.size&&gb(l.size)+' '+l.type],['Second drive',l.size2&&gb(l.size2)+' '+l.type2],['Screen',l.screen&&l.screen+' inches'],['Touchscreen',l.touch],['Keyboard light',l.light],['Battery lasts',l.battery!==''&&l.battery+' hours'],['Serial number',l.serial],['Shelf',l.shelf],['Row',l.row],['Column',l.col]].filter(r=>r[1]);
  const acts=l.status==='Available'?[['lend','Lend out','primary'],['sell','Mark sold',''],['repair','Needs repair','']]
    :l.status==='Borrowed'?[['back','Mark returned','primary'],['sell','Mark sold',''],['repair','Needs repair','']]
    :l.status==='Repair'?[['back','Repaired, back in stock','primary'],['lend','Give to technician','']]:[['back','Sale cancelled','']];
  app.innerHTML=bar('Laptop')+`<div class="pad">
  ${photos.length?`<div class="gallery">${photos.map(p=>`<img src="${esc(p.data)}" alt="Photo of ${esc(l.brand+' '+l.model)}">`).join('')}</div>`:''}
  <div class="panel"><h2>${esc(l.brand)} ${esc(l.model)}</h2><div class="price" style="margin:10px 0">${naira(l.price)}</div>
  <span class="st ${l.status}">${STATUS[l.status]}</span>${l.borrower?` <strong>${esc(l.borrower)}</strong>, since ${esc(l.since)}`:''}</div>
  <div class="acts">${acts.map(a=>`<button class="${a[2]}" data-act="${a[0]}">${a[1]}</button>`).join('')}<button id="edit">Edit details</button><button id="dup">Add another like this</button></div>
  <div class="panel"><dl>${rows.map(r=>`<dt>${r[0]}</dt><dd>${esc(r[1])}</dd>`).join('')}</dl></div>
  ${l.notes?`<div class="panel"><h3>Other details</h3><p style="white-space:pre-wrap">${esc(l.notes)}</p></div>`:''}
  ${l.history?.length?`<div class="panel"><h3>History</h3>${[...l.history].reverse().map(h=>`<p style="margin-bottom:8px"><strong>${esc(h.date)}</strong><br>${esc(h.text)}</p>`).join('')}</div>`:''}
  <button class="danger" id="del">Delete this record</button></div>`;
  $('#edit').onclick=()=>go('#edit/'+id);
  $('#dup').onclick=()=>go('#copy/'+id);
  $('#del').onclick=async()=>{if(!await ask('Delete this laptop?','This removes its record and photos from this phone.','Delete'))return;
    await tx(['laptops','photos'],'readwrite',t=>{t.objectStore('laptops').delete(id);(l.photos||[]).forEach(p=>t.objectStore('photos').delete(p))});await load();toast('Deleted');go('#')};
  $$('[data-act]').forEach(b=>b.onclick=()=>act(l,b.dataset.act));
}
function dialog(html,ok){
  return new Promise(res=>{const d=document.createElement('dialog');
    d.innerHTML=`<form method="dialog">${html}<div class="acts" style="margin:14px 0 0"><button value="no" formnovalidate>Cancel</button><button class="primary" value="yes">${ok}</button></div></form>`;
    document.body.append(d);d.onclose=()=>{const data=Object.fromEntries(new FormData($('form',d)));d.remove();res(d.returnValue==='yes'?data:null)};d.showModal()});
}
const ask=(t,m,ok)=>dialog(`<h3>${t}</h3><p>${m}</p>`,ok);
async function act(l,a){
  let v,text;
  if(a==='lend'){v=await dialog(`<h3>Lend out</h3><label>Name<input name="who" required list="who" placeholder="Mr. Johnson"></label><datalist id="who">${[...new Set(items.flatMap(x=>(x.history||[]).map(h=>h.who)).filter(Boolean))].map(n=>`<option value="${esc(n)}">`).join('')}</datalist><label>Who are they?<select name="kind">${opts(['Technician','Customer','Another shop','Other'])}</select></label><label>Reason or note<input name="note"></label>`,'Lend out');if(!v||!v.who.trim())return;
    l.status='Borrowed';l.borrower=v.who.trim();l.since=today();text=`Borrowed by ${l.borrower} (${v.kind})${v.note?': '+v.note:''}`;l.history.push({date:today(),text,who:l.borrower})}
  else{
    if(a==='sell'){v=await dialog(`<h3>Mark sold</h3><label>Sold for (₦)<input name="amt" inputmode="numeric" value="${l.price||''}"></label><label>Buyer (optional)<input name="buyer"></label>`,'Mark sold');if(!v)return;l.status='Sold';text=`Sold${num(v.amt)?' for '+naira(num(v.amt)):''}${v.buyer?' to '+v.buyer:''}`}
    else if(a==='repair'){v=await dialog(`<h3>Needs repair</h3><label>What is wrong?<textarea name="note" rows="3"></textarea></label>`,'Save');if(!v)return;l.status='Repair';text='Needs repair'+(v.note?': '+v.note:'')}
    else{text=l.status==='Borrowed'?`Returned by ${l.borrower}`:l.status==='Repair'?'Repaired and back in stock':'Sale cancelled';l.status='Available'}
    l.borrower='';l.since='';l.history.push({date:today(),text})}
  await save(l);toast('Saved');detail(l.id);
}

const TEXT=['brand','model','modelNo','cpu','type','type2','shelf','row','col','light','touch','serial','notes'];
const NUMS=['gen','base','turbo','ram','size','size2','screen','battery','price'];
const EMPTY=()=>({id:uid(),...Object.fromEntries([...TEXT,...NUMS].map(k=>[k,''])),type:'SSD',status:'Available',borrower:'',since:'',history:[],photos:[],thumb:'',updated:0});
function shrink(file,max,q){return new Promise((ok,no)=>{const u=URL.createObjectURL(file),i=new Image();i.onload=()=>{const k=Math.min(1,max/Math.max(i.width,i.height)),c=document.createElement('canvas');c.width=Math.round(i.width*k);c.height=Math.round(i.height*k);const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(i,0,0,c.width,c.height);URL.revokeObjectURL(u);ok(c.toDataURL('image/jpeg',q))};i.onerror=no;i.src=u})}
const blobOf=d=>{const[h,b]=d.split(',');return new Blob([Uint8Array.from(atob(b),c=>c.charCodeAt(0))],{type:h.slice(5,h.indexOf(';'))})};

async function form(mode,id){
  const src=items.find(x=>x.id===id);if(mode!=='add'&&!src)return go('#');
  const l=mode==='edit'?{...src}:mode==='copy'?{...src,id:uid(),serial:'',shelf:'',row:'',col:'',status:'Available',borrower:'',since:'',history:[]}:EMPTY();
  let pics=(await Promise.all((l.photos||[]).map(p=>getOne('photos',p)))).filter(Boolean).map(p=>({id:mode==='copy'?uid():p.id,data:p.data,fresh:mode==='copy'}));
  const F=(k,label,extra='',cls='')=>`<label class="${cls}">${label}<input name="${k}" value="${esc(l[k])}" ${extra}></label>`;
  const S=(k,label,list,first)=>`<label>${label}<select name="${k}">${opts(list,l[k],first)}</select></label>`;
  const DL=(id,list)=>`<datalist id="${id}">${[...new Set(list.map(String))].map(v=>`<option value="${esc(v)}">`).join('')}</datalist>`;
  const dec='inputmode="decimal"',nm='inputmode="numeric"';
  app.innerHTML=bar(mode==='edit'?'Edit laptop':mode==='copy'?'Another unit':'Add laptop')+`<form class="pad" id="f" autocomplete="off">
  ${mode==='copy'?'<p class="warn">Details copied. Enter where this unit is kept.</p>':''}
  <div class="panel"><h3>Where it is kept</h3><div class="grid">${F('shelf','Shelf','list="shelves" placeholder="A"','full')}${F('row','Row','placeholder="2"')}${F('col','Column','placeholder="3"')}</div></div>
  <div class="panel"><h3>Photos</h3><div class="pics" id="pics"></div><div class="acts" style="margin:0"><label class="btn" style="text-align:center">Take photo<input type="file" accept="image/*" capture="environment" hidden data-pick></label><label class="btn" style="text-align:center">From gallery<input type="file" accept="image/*" multiple hidden data-pick></label></div></div>
  <div class="panel"><h3>Laptop</h3><div class="grid">${F('brand','Brand','required list="brands" placeholder="HP"','full')}${F('model','Model name','placeholder="EliteBook 840 G5"','full')}${F('modelNo','Model number','','full')}${F('price','Selling price (₦)',nm,'full')}</div></div>
  <div class="panel"><h3>Processor</h3><div class="grid">${F('cpu','Processor','list="cpus" placeholder="i5-8250U"','full')}<p class="full hint" id="cpuhint">Type a common Intel number such as i5-8250U and the generation and speeds fill in.</p>${F('gen','Generation',nm,'full')}${F('base','Normal speed (GHz)',dec)}${F('turbo','Turbo speed (GHz)',dec)}</div></div>
  <div class="panel"><h3>Memory and storage</h3><div class="grid">${F('ram','RAM (GB)',nm+' list="rams"','full')}${F('size','Storage size (GB)',nm+' list="sizes"')}${S('type','Storage type',['SSD','HDD','NVMe','eMMC'])}${F('size2','Second drive (GB)',nm+' list="sizes"')}${S('type2','Second drive type',['SSD','HDD','NVMe','eMMC'],'None')}</div></div>
  <div class="panel"><h3>Features</h3><div class="grid">${S('light','Keyboard light',['Yes','No'],'Not checked')}${F('battery','Battery lasts (hours)',dec)}${F('screen','Screen (inches)',dec)}${S('touch','Touchscreen',['Yes','No'],'Not checked')}${F('serial','Serial number','','full')}<label class="full">Other details<textarea name="notes" rows="4">${esc(l.notes)}</textarea></label></div></div>
  ${DL('brands',['HP','Dell','Lenovo','Apple','Asus','Acer','Toshiba','Microsoft',...uniq('brand')])}${DL('cpus',Object.keys(CPUS))}${DL('shelves',uniq('shelf'))}${DL('rams',[4,8,16,32])}${DL('sizes',[128,256,320,500,512,1024])}
  </form><div class="savebar"><button type="button" data-back>Cancel</button><button class="primary" form="f">Save laptop</button></div>`;
  const fm=$('#f'),drawPics=()=>{$('#pics').innerHTML=pics.map((p,i)=>`<div><img src="${esc(p.data)}" alt="Photo ${i+1}"><button type="button" data-rm="${i}" aria-label="Remove photo ${i+1}">✕</button></div>`).join('');$$('[data-rm]').forEach(b=>b.onclick=()=>{pics.splice(+b.dataset.rm,1);drawPics()})};
  drawPics();
  $$('[data-pick]').forEach(inp=>inp.onchange=async()=>{for(const f of inp.files){try{pics.push({id:uid(),data:await shrink(f,1280,.78),fresh:true})}catch(e){toast('That photo could not be read')}}inp.value='';drawPics()});
  let auto={};
  fm.elements.cpu.oninput=e=>{
    for(const[k,v]of Object.entries(auto))if(fm.elements[k].value===v)fm.elements[k].value='';
    auto={};
    const key=Object.keys(CPUS).find(k=>e.target.value.toLowerCase().replace(/\s/g,'').endsWith(k.toLowerCase()));
    if(!key)return;
    CPUS[key].forEach((v,i)=>{const k=['gen','base','turbo'][i],el=fm.elements[k];if(!el.value){el.value=i?ghz(v):v;auto[k]=el.value}});
    $('#cpuhint').textContent='Generation and speeds filled in. Check them against the laptop.'};
  fm.onsubmit=async e=>{e.preventDefault();
    const d=Object.fromEntries(new FormData(fm));
    for(const k of TEXT)l[k]=(d[k]||'').trim();
    for(const k of NUMS){l[k]=num(d[k]);if(String(d[k]).trim()&&l[k]===''){toast('Use numbers only in '+fm.elements[k].closest('label').textContent.trim());fm.elements[k].focus();return}}
    try{
      const old=mode==='edit'?src.photos||[]:[];
      l.photos=pics.map(p=>p.id);l.thumb=pics.length?await shrink(blobOf(pics[0].data),240,.7):'';l.updated=Date.now();
      await tx(['laptops','photos'],'readwrite',t=>{t.objectStore('laptops').put(l);pics.filter(p=>p.fresh).forEach(p=>t.objectStore('photos').put({id:p.id,data:p.data}));old.filter(x=>!l.photos.includes(x)).forEach(x=>t.objectStore('photos').delete(x))});
    }catch(err){toast('Could not save. Check the phone storage.');return}
    await load();navigator.storage?.persist?.();toast('Saved');
    if(mode==='edit'&&depth>0){depth--;history.back()}else{history.replaceState(null,'','#view/'+l.id);route()}};
}

/* ---------- backup: one JSON object per line ---------- */
async function makeBackup(){
  const parts=[JSON.stringify({app:'laptop-storekeeper',version:1,count:items.length})+'\n'];
  for(const l of items){const photos=(await Promise.all(l.photos.map(p=>getOne('photos',p)))).filter(Boolean);parts.push(JSON.stringify({laptop:l,photos})+'\n')}
  return new File(parts,`storekeeper-backup-${new Date().toISOString().slice(0,10)}.json`,{type:'application/json'});
}
async function eachLine(file,fn){
  const rd=file.stream().pipeThrough(new TextDecoderStream()).getReader();let buf=[];
  for(;;){const{value,done}=await rd.read();if(done)break;
    const seg=value.split('\n');buf.push(seg[0]);
    for(let i=1;i<seg.length;i++){const line=buf.join('');buf=[seg[i]];if(line.trim())await fn(JSON.parse(line))}}
  const last=buf.join('');if(last.trim())await fn(JSON.parse(last));
}
const isImg=s=>typeof s==='string'&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s);
function clean(o){
  const s=o.laptop,l=EMPTY();
  if(!s||typeof s.id!=='string')throw new Error('bad record');
  l.id=s.id;for(const k of[...TEXT,'borrower','since'])l[k]=String(s[k]??'');for(const k of NUMS)l[k]=num(s[k]);
  l.status=STATUS[s.status]?s.status:'Available';l.updated=+s.updated||0;l.thumb=isImg(s.thumb)?s.thumb:'';
  l.history=(Array.isArray(s.history)?s.history:[]).map(h=>({date:String(h.date??''),text:String(h.text??''),who:String(h.who??'')}));
  const photos=(o.photos||[]).filter(p=>p&&typeof p.id==='string'&&isImg(p.data)).map(p=>({id:p.id,data:p.data}));
  l.photos=photos.map(p=>p.id);return{l,photos};
}
async function restore(file,replace){
  let n=0,expected=null;
  await eachLine(file,o=>{if(expected===null){if(o.app!=='laptop-storekeeper')throw new Error('not a backup');expected=o.count}else{clean(o);n++}});
  if(expected===null||n!==expected)throw new Error('incomplete');
  if(replace)await tx(['laptops','photos'],'readwrite',t=>{t.objectStore('laptops').clear();t.objectStore('photos').clear()});
  await load();const have=new Map(items.map(l=>[l.id,l]));let added=0,head=true;
  await eachLine(file,async o=>{if(head){head=false;return}
    const{l,photos}=clean(o),cur=have.get(l.id);if(cur&&cur.updated>=l.updated)return;
    await tx(['laptops','photos'],'readwrite',t=>{(cur?.photos||[]).filter(p=>!l.photos.includes(p)).forEach(p=>t.objectStore('photos').delete(p));t.objectStore('laptops').put(l);photos.forEach(p=>t.objectStore('photos').put(p))});added++});
  await load();return added;
}
function download(f){const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=f.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)}
function backup(){
  const last=+meta('lastBackup');
  app.innerHTML=bar('Backup')+`<div class="pad">
  <div class="panel"><h3>Save a backup</h3><p style="margin-bottom:14px">One file with all ${items.length} laptops and their photos. Keep a copy outside this phone, for example on WhatsApp, Google Drive or a computer.</p>
  <p class="hint" style="margin-bottom:14px">${last?'Last backup: '+new Date(last).toLocaleDateString('en-GB'):'No backup yet.'}</p>
  <div class="acts" style="margin:0"><button class="primary" id="dl">Download file</button><button id="share">Share file</button></div></div>
  <div class="panel"><h3>Import a backup</h3><label style="margin-bottom:14px">How to import<select id="how"><option value="merge">Add to what is here (newer record wins)</option><option value="replace">Replace everything on this phone</option></select></label>
  <label class="btn primary" style="text-align:center;padding-top:12px">Choose backup file<input type="file" id="imp" accept=".json,application/json" hidden></label></div></div>`;
  const done=()=>{meta('lastBackup',Date.now());toast('Backup made');backup()};
  $('#dl').onclick=async()=>{download(await makeBackup());done()};
  let ready;makeBackup().then(f=>ready=f);
  $('#share').onclick=async()=>{const f=ready;if(!f)return toast('Still preparing, tap again');
    const t=new File([f],f.name.replace(/json$/,'txt'),{type:'text/plain'});
    if(!navigator.canShare?.({files:[t]}))return toast('Sharing is not supported here. Use Download.');
    try{await navigator.share({files:[t]});done()}catch(e){}};
  $('#imp').accept='.json,.txt,application/json,text/plain';
  $('#imp').onchange=async e=>{const f=e.target.files[0];if(!f)return;const rep=$('#how').value==='replace';
    if(rep&&!await ask('Replace everything?','All laptops now on this phone will be removed and the file loaded.','Replace')){e.target.value='';return}
    try{const n=await restore(f,rep);toast(`Imported ${n} laptop${n===1?'':'s'}`);go('#')}catch(err){toast('Import failed. That file is damaged or is not a Storekeeper backup.');e.target.value=''}};
}

/* ---------- routing ---------- */
let depth=0;
const go=h=>{if(location.hash===h||(h==='#'&&!location.hash))route();else{depth++;location.hash=h}};
function route(){
  $$('dialog').forEach(d=>d.close('no'));
  const[v,id]=location.hash.slice(1).split('/');scrollTo(0,0);
  if(v==='view')detail(id);else if(v==='add'||v==='edit'||v==='copy')form(v,id);else if(v==='backup')backup();else home();
}
document.addEventListener('click',e=>{
  const g=e.target.closest('[data-go]'),c=e.target.closest('.card');
  if(g)go(g.dataset.go);else if(c)go('#view/'+c.dataset.id);
  else if(e.target.closest('[data-back]')){if(depth>0){depth--;history.back()}else go('#')}
});
addEventListener('hashchange',route);
openDB().then(async d=>{db=d;await load();route()}).catch(()=>{app.innerHTML='<div class="empty"><h3>Storage is blocked</h3><p>Open this app in Chrome, outside private or incognito mode.</p></div>'});
if('serviceWorker'in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('sw.js');
