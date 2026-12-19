if('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
import config from './config.js';
const B='https://www.gstatic.com/firebasejs/10.12.2/firebase-';
const [{initializeApp},A,F]=await Promise.all([import(B+'app.js'),import(B+'auth.js'),import(B+'firestore.js')]);
const app=initializeApp(config), auth=A.getAuth(app);
const db=F.initializeFirestore(app,{localCache:F.persistentLocalCache({tabManager:F.persistentMultipleTabManager()})});
const $=id=>document.getElementById(id);
const device=/Android/i.test(navigator.userAgent)?'phone':'laptop';
let uid, counters={}, entries=[], lines=[], focus=null, all=false, sortMode=0, seeded=false, showArch=false;
const made=[], undone=[], taps={}, SORTS=['name','recent','count'];

const say=t=>$('msg').textContent=t;
const col=n=>F.collection(db,'users',uid,n);
const ref=(n,id)=>F.doc(db,'users',uid,n,id);
const save=(n,id,data)=>F.setDoc(ref(n,id),data).catch(e=>say(e.message));
const words=v=>v.toLowerCase().split(/\s+/).filter(Boolean);
const has=(text,q)=>q.every(w=>text.toLowerCase().includes(w));
const stamp=t=>{const d=new Date(t),p=n=>String(n).padStart(2,'0');
  return `${d.getFullYear()}.${p(d.getMonth()+1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`};
function button(text,fn,title){const b=document.createElement('button');b.textContent=text;b.onclick=fn;if(title)b.title=title;return b}

$('login').onclick=()=>A.signInWithPopup(auth,new A.GoogleAuthProvider()).catch(e=>alert(e.message));
A.onAuthStateChanged(auth,user=>{
  $('login').hidden=!!user; $('app').hidden=!user;
  if(!user) return;
  uid=user.uid;
  F.onSnapshot(col('counters'),{includeMetadataChanges:true},s=>{
    // seed only once the server confirms there is nothing, so a new offline device can't overwrite
    if(s.empty && !s.metadata.fromCache && !seeded){
      seeded=true;
      [['tetris','tetris 40 lines',967],['1d20','1d20 sessions',89],['2d20','2d20 sessions',45],['25m','25m sessions',5]]
        .forEach(([k,name,base])=>save('counters',k,{name,base}));
    }
    if(!s.empty) seeded=true;
    counters={}; s.forEach(d=>counters[d.id]=d.data()); render();
  },e=>say(e.message));
  F.onSnapshot(col('entries'),{includeMetadataChanges:true},s=>{
    entries=s.docs.map(d=>({id:d.id,pending:d.metadata.hasPendingWrites,...d.data()}))
      .sort((a,b)=>a.t-b.t||a.id.localeCompare(b.id));
    render();
  },e=>say(e.message));
});

// closest counters for a typed word: exact key, key prefix, name prefix, name contains
function candidates(w){
  if(!w) return [];
  const ks=Object.keys(counters), nm=k=>counters[k].name.toLowerCase();
  for(const test of [k=>k===w,k=>k.startsWith(w),k=>nm(k).startsWith(w),k=>nm(k).includes(w)]){
    const r=ks.filter(test); if(r.length) return r;
  }
  return [];
}
const put=x=>F.setDoc(ref('entries',x.id),{key:x.key,note:x.note,t:x.t,device:x.device}).catch(e=>say(e.message));
function add(key,note='',times=1){
  const group=[];
  for(let i=0;i<times;i++){
    const x={id:F.doc(col('entries')).id,key,note,t:Date.now(),device}; group.push(x); put(x);
  }
  made.push(group); undone.length=0; render();
}
function undo(){const g=made.pop(); if(!g) return;
  g.forEach(x=>F.deleteDoc(ref('entries',x.id)).catch(e=>say(e.message))); undone.push(g); render()}
function redo(){const g=undone.pop(); if(!g) return; g.forEach(put); made.push(g); render()}
function tap(k){ // one tap: entries. two quick taps: +1
  if(taps[k]){ clearTimeout(taps[k]); delete taps[k]; return add(k); }
  taps[k]=setTimeout(()=>{delete taps[k]; focus=focus===k?null:k; render()},300);
}

function entryLine(l){
  const d=document.createElement('div');
  d.className='e'; d.textContent=l.short+(l.e.pending?' *':'');
  d.ondblclick=()=>editEntry(l.e); return d;
}
function grouped(list){ // date headings, oldest first
  let day; const out=[];
  for(const l of list){
    const d=stamp(l.e.t).slice(0,10);
    if(d!==day){ out.push({head:(day?'\n':'')+d}); day=d; }
    out.push(l);
  }
  return out;
}

function render(){
  const n={}, last={};
  lines=entries.map(e=>{
    const c=counters[e.key]||{name:e.key,base:0};
    n[e.key]=(n[e.key]||0)+1; last[e.key]=e.t;
    const body=`${c.name} counting: ${c.base+n[e.key]}${e.note?' '+e.note:''}`;
    return {e,text:`${stamp(e.t)} ${body}`,short:`${stamp(e.t).slice(11)}    ${body}`};
  });
  const count=k=>counters[k].base+(n[k]||0);
  const q=words($('q').value), hits=candidates(words($('in').value)[0]);
  if(focus&&!counters[focus]) focus=null;
  const pool=focus?lines.filter(l=>l.e.key===focus):lines;
  const found=q.length?pool.filter(l=>has(l.text+' '+l.e.device,q)):(focus||all?pool:pool.slice(-5));
  const cmp={name:(a,b)=>counters[a].name.localeCompare(counters[b].name),
    recent:(a,b)=>(last[b]||0)-(last[a]||0), count:(a,b)=>count(b)-count(a)}[SORTS[sortMode]];
  const keys=Object.keys(counters)
    .filter(k=>focus?k===focus:q.length?(has(k+' '+counters[k].name,q)||found.some(l=>l.e.key===k)):(hits.includes(k)||!!counters[k].archived===showArch))
    .sort((a,b)=>hits.includes(b)-hits.includes(a)||!!counters[b].pinned-!!counters[a].pinned||cmp(a,b));
  $('chips').replaceChildren(...keys.map(k=>{
    const c=counters[k], row=document.createElement('div'), main=button('',()=>tap(k),k);
    row.className='c';
    if(hits.includes(k)){const m=document.createElement('b');m.textContent='> ';main.append(m)}
    main.append(`${c.pinned?'^ ':''}${c.name}: ${count(k)}`);
    row.append(main,button('+',()=>add(k),'+1'),button('✎',()=>editCounter(k,c.name,count(k))));
    return row;
  }));
  $('back').hidden=$('del').hidden=$('archive').hidden=$('pin').hidden=!focus;
  if(focus){
    $('archive').textContent=counters[focus].archived?'unarchive':'archive';
    $('pin').textContent=counters[focus].pinned?'unpin':'pin';
  }
  const na=Object.values(counters).filter(c=>c.archived).length;
  $('archview').hidden=!!focus||(!na&&!showArch);
  $('archview').textContent=showArch?'← counts':`archive (${na})`;
  $('all').hidden=!!(focus||q.length);
  $('all').textContent=all?'show last 5':'show all entries';
  $('sort').textContent=SORTS[sortMode];
  $('undo').disabled=!made.length; $('redo').disabled=!undone.length;
  $('log').replaceChildren(...grouped(found).map(l=>{
    if(!l.head) return entryLine(l);
    const h=document.createElement('div'); h.className='e'; h.textContent=l.head; return h;
  }));
}

// count = number done so far; base absorbs the difference from logged entries
function editCounter(k,oldName,oldCount){
  const name=prompt('full name (without "counting")',oldName); if(name===null) return;
  const short=prompt('short phrase to type',k); if(short===null) return;
  const num=prompt('count now',oldCount); if(num===null) return;
  if(!/^\d+$/.test(num.trim())) return say('the count must be a whole number');
  const nk=short.trim().toLowerCase()||k;
  const own=entries.filter(e=>e.key===k);
  const data={...counters[k],name:name.trim()||oldName,base:Number(num)-own.length};
  if(nk===k) return save('counters',k,data);
  if(counters[nk]||/[\s\/]/.test(nk)) return say('pick an unused single word');
  // rename: new counter doc, re-file every entry under it, then remove the old one
  for(let i=0;i<Math.max(own.length,1);i+=400){
    const batch=F.writeBatch(db);
    if(i===0) batch.set(ref('counters',nk),data);
    own.slice(i,i+400).forEach(e=>batch.update(ref('entries',e.id),{key:nk}));
    if(i+400>=own.length) batch.delete(ref('counters',k));
    batch.commit().catch(x=>say(x.message));
  }
  if(focus===k) focus=nk;
  made.length=0; undone.length=0; render();
}
function newCounter(){
  const name=prompt('full name of the new counter',$('in').value.trim()); if(!name||!name.trim()) return;
  const k=(prompt('short phrase to type',name.trim().split(/\s+/)[0])||'').trim().toLowerCase();
  if(!k) return;
  if(counters[k]||/[\s\/]/.test(k)) return say('pick an unused single word');
  const num=prompt('count so far','0'); if(num===null||!/^\d+$/.test(num.trim())) return;
  save('counters',k,{name:name.trim(),base:Number(num)}); $('in').value=''; render();
}
function editEntry(e){
  const when=prompt('date and time (clear it to delete)',stamp(e.t)); if(when===null) return;
  if(!when.trim()){ if(confirm('delete this entry?')) F.deleteDoc(ref('entries',e.id)).catch(x=>say(x.message)); return; }
  const m=when.trim().match(/^(\d{4})\.(\d\d)\.(\d\d) (\d\d):(\d\d)$/);
  if(!m) return say('use the form 2026.12.12 19:31');
  const note=prompt('note',e.note); if(note===null) return;
  const t=when.trim()===stamp(e.t)?e.t:new Date(+m[1],m[2]-1,+m[3],+m[4],+m[5]).getTime();
  F.updateDoc(ref('entries',e.id),{t,note:note.trim()}).catch(x=>say(x.message));
}

$('in').onkeydown=ev=>{
  if(ev.key==='Escape') return ev.target.blur();
  if(ev.key!=='Enter') return;
  const parts=$('in').value.trim().split(/\s+/);
  if(!parts[0]) return;
  let times=1;
  const m=parts.length>1&&parts[parts.length-1].match(/^\+(\d+)$/);
  if(m){ times=Math.min(+m[1],50); parts.pop(); }
  const w=parts.shift().toLowerCase(), c=candidates(w);
  if(c.length!==1) return say(c.length?`which one? ${c.join(', ')}`:`no counter "${w}"`);
  add(c[0],parts.join(' '),times);
  $('in').value=''; say(''); render();
};
$('in').oninput=()=>{say('');render()};
$('q').oninput=render;
$('q').onkeydown=ev=>{if(ev.key==='Escape') ev.target.blur()};
$('undo').onclick=undo; $('redo').onclick=redo; $('new').onclick=newCounter;
$('sort').onclick=()=>{sortMode=(sortMode+1)%SORTS.length;render()};
$('back').onclick=()=>{focus=null;render()};
$('archive').onclick=()=>{
  const k=focus;
  F.updateDoc(ref('counters',k),{archived:!counters[k].archived}).catch(e=>say(e.message));
  focus=null; render();
};
$('pin').onclick=()=>{
  const k=focus;
  F.updateDoc(ref('counters',k),{pinned:!counters[k].pinned}).catch(e=>say(e.message));
};
$('archview').onclick=()=>{showArch=!showArch;render()};
$('all').onclick=()=>{all=!all;render()};
$('del').onclick=()=>{
  const k=focus, own=entries.filter(e=>e.key===k);
  if(!confirm(`Delete "${counters[k].name}" and its ${own.length} entries for good?`)) return;
  for(let i=0;i<own.length;i+=400){
    const batch=F.writeBatch(db);
    own.slice(i,i+400).forEach(e=>batch.delete(ref('entries',e.id)));
    batch.commit().catch(x=>say(x.message));
  }
  F.deleteDoc(ref('counters',k)).catch(x=>say(x.message));
  focus=null; say('counter deleted'); render();
};
document.addEventListener('keydown',ev=>{
  const tag=ev.target.tagName, typing=/INPUT|TEXTAREA/.test(tag);
  if((ev.ctrlKey||ev.metaKey)&&ev.key.toLowerCase()==='z'&&!ev.target.value){
    ev.preventDefault(); ev.shiftKey?redo():undo(); return;
  }
  if((ev.ctrlKey||ev.metaKey)&&ev.key.toLowerCase()==='y'&&!ev.target.value){ev.preventDefault(); redo(); return}
  if(typing||/BUTTON/.test(tag)||ev.ctrlKey||ev.metaKey||ev.altKey) return;
  if(ev.key==='Enter'){ev.preventDefault();$('in').focus()}
  if(ev.key==='/'){ev.preventDefault();$('q').focus()}
});

// export
const logsText=()=>grouped(lines).map(l=>l.head??l.short).join('\n');
const countsText=()=>Object.entries(counters).map(([k,c])=>`${c.name}: ${c.base+entries.filter(e=>e.key===k).length}`).join('\n');
const flash=(b,t)=>{const o=b.textContent;b.textContent=t;setTimeout(()=>b.textContent=o,1200)};
const copy=(b,t)=>navigator.clipboard.writeText(t+'\n').then(()=>flash(b,'copied'),()=>flash(b,'failed'));
function download(name,text){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([text+'\n'],{type:'text/plain'}));
  a.download=`${name} ${stamp(Date.now()).replace(':','-')}.txt`; a.click();
}
$('exp').onclick=()=>$('menu').hidden=!$('menu').hidden;
$('copylogs').onclick=ev=>copy(ev.target,logsText());
$('copycounts').onclick=ev=>copy(ev.target,countsText());
$('savecounts').onclick=()=>download('counts',countsText());
$('savelogs').onclick=()=>{
  if(!lines.length) return say('no entries to export');
  const gone=lines.map(l=>l.e);
  download('logs',logsText());
  setTimeout(()=>{
    if(!confirm(`Check the file saved. Delete these ${gone.length} entries for good? Counts stay.`)) return;
    clearEntries(gone);
  },1500);
};
// deleting entries moves them into each counter's base, in the same batch
function clearEntries(gone){
  const base={};
  for(let i=0;i<gone.length;i+=400){
    const batch=F.writeBatch(db), touched=new Set();
    for(const e of gone.slice(i,i+400)){
      batch.delete(ref('entries',e.id));
      if(!counters[e.key]) continue;
      base[e.key]=(base[e.key]??counters[e.key].base)+1; touched.add(e.key);
    }
    for(const k of touched) batch.update(ref('counters',k),{base:base[k]});
    batch.commit().catch(x=>say(x.message));
  }
  made.length=0; undone.length=0; say('entries cleared'); render();
}
