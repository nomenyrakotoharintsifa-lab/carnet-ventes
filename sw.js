// Garde l'appli dans le téléphone pour qu'elle s'ouvre sans réseau.
const C='carnet-v10';
const FILES=['./','index.html','app.js','parse.js','manifest.webmanifest','icon-192.png','icon-512.png','fonts/jakarta-latin.woff2','fonts/jakarta-latin-ext.woff2'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(FILES)));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))));self.clients.claim()});
// réseau d'abord (pour les mises à jour), sinon la copie gardée
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  // on ne garde que des réponses saines venant de notre propre site
  e.respondWith(fetch(e.request).then(r=>{if(r.ok&&r.type==='basic'&&!r.redirected){const cp=r.clone();caches.open(C).then(c=>c.put(e.request,cp))}return r}).catch(()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||caches.match('index.html'))));
});
