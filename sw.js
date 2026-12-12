const C='counter-log-v1', B='https://www.gstatic.com/firebasejs/10.12.2/firebase-';
const FILES=['./','index.html','app.js','config.js','manifest.json','icon-192.png','icon-512.png',
  B+'app.js',B+'auth.js',B+'firestore.js','https://fonts.googleapis.com/css2?family=Inconsolata&display=swap'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(clients.claim()));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url), own=u.origin===location.origin;
  const lib=['www.gstatic.com','fonts.gstatic.com','fonts.googleapis.com'].includes(u.hostname);
  if(e.request.method!=='GET'||!(own||lib)) return;
  const net=()=>fetch(e.request).then(r=>{
    if(r.ok){const copy=r.clone();caches.open(C).then(c=>c.put(e.request,copy))}
    return r;
  });
  // own files: newest first, cache when offline. libraries and fonts: cache first.
  e.respondWith(own?net().catch(()=>caches.match(e.request,{ignoreSearch:true}))
                   :caches.match(e.request).then(hit=>hit||net()));
});
