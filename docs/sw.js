'use strict';
// The scope is part of the key so two Pages projects on the same origin can coexist.
const ROOT=self.registration.scope;
const PREFIX='layercutter-app:'+ROOT+':';
const CACHE=PREFIX+'587b272845257455';
const urls=["LUCIDE-LICENSE.txt", "assets/actions.js", "assets/base.css", "assets/config.js", "assets/detail.js", "assets/engine.js", "assets/handoff.js", "assets/icons.js", "assets/init.js", "assets/interface.css", "assets/interface.js", "assets/io.js", "assets/layout.js", "assets/masking.js", "assets/model.js", "assets/production.js", "assets/projects.js", "assets/refine.js", "assets/sample.js", "assets/smart.js", "assets/studio.css", "assets/studio.js", "assets/workspace.js", "icon-192.png", "icon-512.png", "icon.svg", "index.html", "manifest.webmanifest"].map(path=>new URL(path,ROOT).href);
// Fetch model files lazily. Only these four public paths are eligible.
const ai=['ort.wasm.min.js','ort-wasm-simd-threaded.mjs','ort-wasm-simd-threaded.wasm','u2netp.onnx'].map(file=>new URL('ai/'+file,ROOT).href);
const home=new URL('index.html',ROOT).href;
self.addEventListener('install',e=>{
 e.waitUntil(caches.open(CACHE).then(store=>store.addAll(urls.map(u=>new Request(u,{cache:'reload'})))))
});
self.addEventListener('activate',e=>{
 e.waitUntil((async()=>{
  let keys=await caches.keys();
  await Promise.all(keys.filter(k=>k.startsWith(PREFIX)&&k!==CACHE).map(k=>caches.delete(k)));
  await self.clients.claim()
 })())
});
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET')return;
 let url=new URL(e.request.url);
 if(url.origin!==self.location.origin)return;
 url.hash='';url.search='';
 let key=url.href===ROOT?home:url.href;
 if(ai.includes(key)){
  e.respondWith((async()=>{
    const store=await caches.open(CACHE),hit=await store.match(key);
    if(hit)return hit;
    const response=await fetch(e.request);
    if(response.ok&&response.status===200&&response.type==='basic'){
     try{await store.put(key,response.clone())}catch(ignore){}
    }
    return response
  })());return
 }
 if(!urls.includes(key))return;
 e.respondWith(caches.open(CACHE).then(store=>store.match(key)).then(file=>file||fetch(e.request)))
});
