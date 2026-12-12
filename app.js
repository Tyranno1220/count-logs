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

function render(){
  const n={};
  lines=entries.map(e=>{
    const c=counters[e.key]||{name:e.key,base:0};
    n[e.key]=(n[e.key]||0)+1;
    return {e,text:`${stamp(e.t)} ${c.name} counting: ${c.base+n[e.key]}${e.note?' '+e.note:''}`};
  });
  const rows=Object.entries(counters).map(([k,c])=>{
    const count=c.base+(n[k]||0), row=document.createElement('div');
    row.className='c';
    row.append(
      button(`${c.name} counting: ${count}  [${k}]`,()=>{$('in').value=k+' ';$('in').focus()}),
      button('edit',()=>editCounter(k,c.name,count)));
    return row;
  });
  $('chips').replaceChildren(...rows,button('+ new counter',newCounter));
  const q=$('q').value.toLowerCase().split(/\s+/);
  $('log').replaceChildren(...lines.filter(l=>q.every(w=>(l.text+' '+l.e.device).toLowerCase().includes(w)))
    .reverse().map(l=>{
      const d=document.createElement('div');
      d.className='e'; d.textContent=l.text+(l.e.pending?' *':'');
      d.ondblclick=()=>editEntry(l.e);
      return d;
    }));
}
$('q').oninput=render;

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
  const words=$('in').value.trim().split(/\s+/);
  let key=words.shift().toLowerCase();
  if(!key) return;
  if(key==='new'){ // new <key> <current count> <name>
    const [k,num,...name]=words, id=(k||'').toLowerCase();
    if(!id||id.includes('/')||!/^\d+$/.test(num)) return say('use: new key count name');
    const logged=entries.filter(e=>e.key===id).length;
    save('counters',id,{name:name.join(' ')||counters[id]?.name||id,base:num-logged});
  } else {
    if(!counters[key]) return say(`no counter "${key}". make it: new ${key} 0 name`);
    F.addDoc(col('entries'),{key,note:words.join(' '),t:Date.now(),device}).catch(e=>say(e.message));
  }
  $('in').value=''; say('');
};

$('exp').onclick=()=>{
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([lines.map(l=>l.text).join('\n')],{type:'text/plain'}));
  a.download='counter-log.txt'; a.click();
};
