if('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
import config from './config.js';
const B='https://www.gstatic.com/firebasejs/10.12.2/firebase-';
const [{initializeApp},A,F]=await Promise.all([import(B+'app.js'),import(B+'auth.js'),import(B+'firestore.js')]);
const app=initializeApp(config), auth=A.getAuth(app);
const db=F.initializeFirestore(app,{localCache:F.persistentLocalCache({tabManager:F.persistentMultipleTabManager()})});
const $=id=>document.getElementById(id);
const device=/Android/i.test(navigator.userAgent)?'phone':'laptop';
let uid, counters={}, entries=[], lines=[];

$('login').onclick=()=>A.signInWithPopup(auth,new A.GoogleAuthProvider()).catch(e=>alert(e.message));
const col=n=>F.collection(db,'users',uid,n);
const save=(n,id,data)=>F.setDoc(F.doc(db,'users',uid,n,id),data).catch(e=>say(e.message));
const say=t=>$('msg').textContent=t;

A.onAuthStateChanged(auth,user=>{
  $('login').hidden=!!user; $('app').hidden=!user;
  if(!user) return;
  uid=user.uid;
  let seeded=false;
  F.onSnapshot(col('counters'),{includeMetadataChanges:true},s=>{
    // seed only once the server confirms there is nothing, so a new offline device can't overwrite
    if(s.empty && !s.metadata.fromCache && !seeded){
      seeded=true;
      [['tetris','tetris 40 lines',967],['1d20','1d20 sessions',89],['2d20','2d20 sessions',45],['25m','25m sessions',5]]
        .forEach(([k,name,base])=>save('counters',k,{name,base}));
    }
    if(!s.empty) seeded=true; // never re-add deleted defaults mid-session
    counters={}; s.forEach(d=>counters[d.id]=d.data()); render();
  },e=>say(e.message));
  F.onSnapshot(col('entries'),{includeMetadataChanges:true},s=>{
    entries=s.docs.map(d=>({id:d.id,pending:d.metadata.hasPendingWrites,...d.data()}))
      .sort((a,b)=>a.t-b.t||a.id.localeCompare(b.id));
    render();
  },e=>say(e.message));
});

const stamp=t=>{const d=new Date(t),p=n=>String(n).padStart(2,'0');
  return `${d.getFullYear()}.${p(d.getMonth()+1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`};

const made=[], taps={};
let focus=null, all=false; // counter being viewed; show every entry
const words=v=>v.toLowerCase().split(/\s+/).filter(Boolean);
const has=(text,q)=>q.every(w=>text.toLowerCase().includes(w));

function entryLine(l){
  const d=document.createElement('div');
  d.className='e'; d.textContent=l.short+(l.e.pending?' *':'');
  d.ondblclick=()=>editEntry(l.e);
  return d;
}
// date headings, oldest first
function grouped(list){
  let day; const out=[];
  for(const l of list){
    const d=stamp(l.e.t).slice(0,10);
    if(d!==day){ out.push({head:(day?'\n':'')+d}); day=d; }
    out.push(l);
  }
  return out;
}
function add(key,note=''){
  const ref=F.doc(col('entries'));
  made.push(ref.id);
  F.setDoc(ref,{key,note,t:Date.now(),device}).catch(e=>say(e.message));
  say(`+1 ${counters[key].name}`);
}
function undo(){
  const id=made.pop();
  if(!id) return say('nothing to undo');
  F.deleteDoc(F.doc(db,'users',uid,'entries',id)).catch(e=>say(e.message));
  say('undone');
}
// one tap: history. two quick taps: +1
function tap(k){
  if(taps[k]){ clearTimeout(taps[k]); delete taps[k]; return add(k); }
  taps[k]=setTimeout(()=>{delete taps[k]; focus=focus===k?null:k; render()},300);
}

function render(){
  const n={};
  lines=entries.map(e=>{
    const c=counters[e.key]||{name:e.key,base:0};
    n[e.key]=(n[e.key]||0)+1;
    const body=`${c.name} counting: ${c.base+n[e.key]}${e.note?' '+e.note:''}`;
    return {e,text:`${stamp(e.t)} ${body}`,short:`${stamp(e.t).slice(11)}    ${body}`};
  });
  const q=words($('q').value), typed=words($('in').value)[0];
  if(focus&&!counters[focus]) focus=null;
  const pool=focus?lines.filter(l=>l.e.key===focus):lines;
  const found=q.length?pool.filter(l=>has(l.text+' '+l.e.device,q)):(focus||all?pool:pool.slice(-5));
  const rows=Object.entries(counters).map(([k,c])=>({k,c,
    hit:k===typed,match:has(k+' '+c.name,q)}))
    .filter(r=>focus?r.k===focus:(!q.length||r.match||found.some(l=>l.e.key===r.k)))
    .sort((x,y)=>y.hit-x.hit||x.c.name.localeCompare(y.c.name));
  $('chips').replaceChildren(...rows.map(({k,c,hit})=>{
    const count=c.base+(n[k]||0), row=document.createElement('div');
    row.className='c';
    const main=button('',()=>tap(k));
    if(hit){const m=document.createElement('b');m.textContent='> ';main.append(m)}
    main.append(`${c.name}: ${count}`);
    main.title=k;
    row.append(main,button('✎',()=>editCounter(k,c.name,count)));
    return row;
  }));
  $('back').hidden=$('del').hidden=!focus;
  $('all').hidden=!!(focus||q.length);
  $('all').textContent=all?'show last 5':'show all entries';
  $('log').replaceChildren(...grouped(found).map(l=>{
    if(!l.head) return entryLine(l);
    const h=document.createElement('div'); h.className='e'; h.textContent=l.head; return h;
  }));
}
$('back').onclick=()=>{focus=null;render()};
$('del').onclick=()=>{
  const k=focus, own=entries.filter(e=>e.key===k);
  if(!confirm(`Delete "${counters[k].name}" and its ${own.length} entries for good?`)) return;
  for(let i=0;i<own.length;i+=400){
    const batch=F.writeBatch(db);
    own.slice(i,i+400).forEach(e=>batch.delete(F.doc(db,'users',uid,'entries',e.id)));
    batch.commit().catch(x=>say(x.message));
  }
  F.deleteDoc(F.doc(db,'users',uid,'counters',k)).catch(x=>say(x.message));
  focus=null; say('counter deleted'); render();
};
$('all').onclick=()=>{all=!all;render()};
$('q').oninput=render;
$('in').oninput=render;
$('new').onclick=newCounter;
$('undo').onclick=undo;
document.addEventListener('keydown',ev=>{
  if((ev.ctrlKey||ev.metaKey)&&!ev.shiftKey&&ev.key.toLowerCase()==='z'&&!ev.target.value){
    ev.preventDefault(); undo();
  }
});

function button(text,fn){
  const b=document.createElement('button');
  b.textContent=text; b.onclick=fn; return b;
}
// count = the number done so far; base absorbs the difference from logged entries
function editCounter(k,oldName,oldCount){
  const name=prompt('full name (without "counting")',oldName);
  if(name===null) return;
  const num=prompt('count now',oldCount);
  if(num===null) return;
  if(!/^\d+$/.test(num.trim())) return say('the count must be a whole number');
  save('counters',k,{name:name.trim()||oldName,base:Number(num)-entries.filter(e=>e.key===k).length});
}
function newCounter(){
  const k=(prompt('short name to type, one word')||'').trim().toLowerCase();
  if(!k) return;
  if(counters[k]||k==='new'||/[\s\/]/.test(k)) return say('pick an unused single word');
  editCounter(k,k,0);
}
function editEntry(e){
  const ref=F.doc(db,'users',uid,'entries',e.id);
  const when=prompt('date and time (clear it to delete)',stamp(e.t));
  if(when===null) return;
  if(!when.trim()){ if(confirm('delete this entry?')) F.deleteDoc(ref).catch(x=>say(x.message)); return; }
  const m=when.trim().match(/^(\d{4})\.(\d\d)\.(\d\d) (\d\d):(\d\d)$/);
  if(!m) return say('use the form 2026.12.12 19:31');
  const note=prompt('note',e.note);
  if(note===null) return;
  const t=when.trim()===stamp(e.t)?e.t:new Date(+m[1],m[2]-1,+m[3],+m[4],+m[5]).getTime();
  F.updateDoc(ref,{t,note:note.trim()}).catch(x=>say(x.message));
}

$('in').onkeydown=ev=>{
  if(ev.key!=='Enter') return;
  const parts=$('in').value.trim().split(/\s+/);
  let key=parts.shift().toLowerCase();
  if(!key) return;
  if(key==='new'){ // new <key> <current count> <name>
    const [k,num,...name]=parts, id=(k||'').toLowerCase();
    if(!id||id.includes('/')||!/^\d+$/.test(num)) return say('use: new key count name');
    const logged=entries.filter(e=>e.key===id).length;
    save('counters',id,{name:name.join(' ')||counters[id]?.name||id,base:num-logged});
    say('saved');
  } else {
    if(!counters[key]) return say(`no counter "${key}". make it: new ${key} 0 name`);
    add(key,parts.join(' '));
  }
  $('in').value=''; render();
};

function download(name,text){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([text+'\n'],{type:'text/plain'}));
  a.download=`${name} ${stamp(Date.now()).replace(':','-')}.txt`; a.click();
}
$('expcounts').onclick=()=>download('counts',Object.entries(counters).map(([k,c])=>
  `${c.name}: ${c.base+entries.filter(e=>e.key===k).length}`).join('\n'));
$('explogs').onclick=()=>{
  if(!lines.length) return say('no entries to export');
  const gone=lines.map(l=>l.e);
  download('logs',grouped(lines).map(l=>l.head??l.short).join('\n'));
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
      batch.delete(F.doc(db,'users',uid,'entries',e.id));
      if(!counters[e.key]) continue;
      base[e.key]=(base[e.key]??counters[e.key].base)+1; touched.add(e.key);
    }
    for(const k of touched) batch.update(F.doc(db,'users',uid,'counters',k),{base:base[k]});
    batch.commit().catch(x=>say(x.message));
  }
  made.length=0; say('entries cleared');
}
