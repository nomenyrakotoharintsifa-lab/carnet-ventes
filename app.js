{
// Anti-piège : sur le vrai site, l'appli refuse de s'afficher cachée dans la page d'un autre site.
if(/\.github\.io$/.test(location.hostname)&&window.top!==window.self){document.documentElement.innerHTML='';throw new Error('framed')}
const PAYS=[{k:'cash',l:'Espèces',c:'#1b8a5a'},{k:'wave',l:'Wave',c:'#1da1e2'},{k:'om',l:'Orange Money',c:'#ff7900'},{k:'carte',l:'Carte',c:'#6c74ff'}];
const CURS=[['XOF','F CFA'],['EUR','Euro €'],['USD','Dollar $'],['GBP','Livre £'],['MGA','Ariary'],['MAD','Dirham'],['GNF','Franc guinéen'],['CAD','Dollar canadien'],['CHF','Franc suisse']];
const LANGS=[['fr-FR','Français','FR'],['wo-SN','Wolof','WO'],['en-US','English','EN'],['mg-MG','Malagasy','MG']];
const LANGNAME={fr:'français',en:'anglais',wo:'wolof'};
const XOF_PER_EUR=655.957; // parité fixe officielle
const CATCOL=['#ff4f86','#f6b93b','#6c74ff','#22c58b','#8a3ffc','#ff7900','#1da1e2','#a0522d'];
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const dayKey=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const slug=s=>String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60)||'x';
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const cap=s=>s?s.charAt(0).toUpperCase()+s.slice(1):s;
const KEY='carnet-ventes-v1';
const setHint=t=>{$('txt').placeholder=t};

/* ---------- données (gardées dans le téléphone) ---------- */
/* Sécurité : toute donnée lue (mémoire du téléphone ou fichier de sauvegarde) est
   reconstruite champ par champ. Rien d'inconnu n'est gardé : pas de code, pas de
   clés bizarres, des textes courts, des nombres bornés, des devises et paiements connus. */
const CURSET=new Set(CURS.map(c=>c[0])),PAYSET=new Set(PAYS.map(p=>p.k)),LANGSET=new Set(LANGS.map(l=>l[0]));
const MAXSALES=50000,MAXITEMS=60,MAXPRODS=3000;
const str=(v,n=80)=>(typeof v==='string'||typeof v==='number')?String(v).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g,' ').replace(/\s+/g,' ').trim().slice(0,n):'';
const num=(v,max=1e13)=>{v=+v;return Number.isFinite(v)&&v>=0?Math.min(v,max):0};
const isObj=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
function clean(o){
  if(!isObj(o))throw new Error('format');
  const main=CURSET.has(o.main)?o.main:({'€':'EUR','FCFA':'XOF','Ar':'MGA'}[o.cur]||'XOF');
  const out={sales:[],products:{},cats:{},main,rates:{},lang:LANGSET.has(o.lang)?o.lang:'fr-FR',lastBackup:num(o.lastBackup,4e12)};
  const ids=new Set(),minTs=946684800000,maxTs=Date.now()+864e5*366;
  for(const s of (Array.isArray(o.sales)?o.sales.slice(-MAXSALES):[])){
    if(!isObj(s)||!Array.isArray(s.items))continue;
    const ts=+s.ts;if(!Number.isFinite(ts)||ts<minTs||ts>maxTs)continue;
    let id=typeof s.id==='string'&&/^[a-z0-9]{1,24}$/i.test(s.id)?s.id:uid();if(ids.has(id))id=uid();ids.add(id);
    const cur=CURSET.has(s.cur)?s.cur:main;
    const items=s.items.slice(0,MAXITEMS).filter(isObj).map(i=>({name:str(i.name),category:str(i.category,40)||'Divers',qty:num(i.qty,1e6)||1,price:num(i.price,1e12)})).filter(i=>i.name);
    if(!items.length)continue;
    out.sales.push({id,ts,day:dayKey(new Date(ts)),items,pay:PAYSET.has(s.pay)?s.pay:'cash',cur,total:items.reduce((t,i)=>t+i.qty*i.price,0),note:str(s.note,400)});
  }
  if(isObj(o.products))for(const p of Object.values(o.products).slice(0,MAXPRODS)){
    if(!isObj(p))continue;const name=str(p.name);if(!name)continue;
    out.products[slug(name)]={name,category:str(p.category,40)||'Divers',price:num(p.price,1e12),cur:CURSET.has(p.cur)?p.cur:main};
  }
  if(isObj(o.cats))for(const c of Object.values(o.cats).slice(0,500)){
    const name=isObj(c)?str(c.name,40):'';if(name)out.cats[slug(name)]={name};
  }
  if(isObj(o.rates))for(const [k,v] of Object.entries(o.rates).slice(0,200)){
    const m=/^([A-Z]{3})>([A-Z]{3})$/.exec(k),r=num(v,1e9);
    if(m&&CURSET.has(m[1])&&CURSET.has(m[2])&&r>0)out.rates[k]=r;
  }
  return out;
}
let S={sales:[],products:{},cats:{},main:'XOF',rates:{},lang:'fr-FR',lastBackup:0};
try{const o=JSON.parse(localStorage.getItem(KEY)||'null');if(o)S=clean(o)}catch(e){}
try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist()}catch(e){}
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){toast('Mémoire du téléphone pleine !')}};
save();
let period='today',draft=null,sortBy='cat';

/* ---------- devises ---------- */
const fmtCache={};
function money(n,cur){
  cur=cur||S.main;n=+n||0;
  try{const f=fmtCache[cur]||(fmtCache[cur]=new Intl.NumberFormat('fr-FR',{style:'currency',currency:cur,maximumFractionDigits:['XOF','MGA','GNF'].includes(cur)?0:2}));return f.format(n)}
  catch(e){return Math.round(n*100)/100+' '+cur}
}
// combien d'unités de la devise principale vaut 1 unité de "cur" (null si inconnu)
function rate(cur){
  if(cur===S.main)return 1;
  if(S.main==='XOF'&&cur==='EUR')return XOF_PER_EUR;
  if(S.main==='EUR'&&cur==='XOF')return 1/XOF_PER_EUR;
  const r=+S.rates[S.main+'>'+cur];return r>0?r:null;
}
const curLabel=c=>(CURS.find(x=>x[0]===c)||[c,c])[1];
// additionne des montants de plusieurs devises
function sumUp(list){ // list: [{v,cur}]
  const by={};let conv=0,missing=new Set();
  for(const {v,cur} of list){by[cur]=(by[cur]||0)+v;const r=rate(cur);if(r==null)missing.add(cur);else conv+=v*r}
  return{by,conv,missing:[...missing],multi:Object.keys(by).length>1};
}
const toMain=(v,cur)=>{const r=rate(cur);return r==null?null:v*r};

const payOf=k=>PAYS.find(p=>p.k===k)||{k:'?',l:'Non précisé',c:'#888'};
const catColor=name=>{const list=Object.keys(S.cats).sort();const i=list.indexOf(slug(name));return CATCOL[(i<0?list.length:i)%CATCOL.length]};
function toast(m){const t=$('toast');t.textContent=m;t.style.display='block';clearTimeout(toast.h);toast.h=setTimeout(()=>t.style.display='none',2600)}
$('today').textContent=new Date().toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'});

/* ---------- animation de démarrage ---------- */
{
  const sp=$('splash'),reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  setTimeout(()=>{sp.classList.add('out');setTimeout(()=>sp.remove(),600)},reduce?300:1500);
  sp.onclick=()=>sp.classList.add('out');
}

/* ---------- onglets ---------- */
const tabs=['vendre','ventes','produits'];
function show(t){tabs.forEach(x=>{$('t-'+x).setAttribute('aria-selected',x===t);$('p-'+x).hidden=x!==t});render();scrollTo(0,0)}
tabs.forEach(x=>$('t-'+x).onclick=()=>show(x));

/* ---------- analyse ---------- */
function analyse(textIn){
  const text=(textIn??$('txt').value).trim();if(!text){toast('Dicte ou écris une vente d’abord');return}
  const r=Parse.parse(text,Object.values(S.products));
  if(!r.items.length){$('st').textContent='Je n’ai pas trouvé de produit ni de prix dans ce qui a été dit. Réessaie ou complète à la main.';r.items=[{name:'',category:'',qty:1,price:0}]}
  const cur=r.cur||r.items.find(i=>i.cur)?.cur||S.main;
  draft={id:uid(),items:r.items.map(i=>({name:i.name,category:i.category,qty:i.qty,price:i.price})),pay:r.pay||'',cur,note:text};
  if(r.items[0].name){
    const miss=[];if(r.items.some(i=>!i.price))miss.push('le prix');if(!r.pay)miss.push('le paiement');
    const lg=r.lang&&LANGNAME[r.lang]?'Langue détectée : '+LANGNAME[r.lang]+'. ':'';
    const got=r.items.map(i=>(i.qty>1?i.qty+' × ':'')+i.name+(i.price?' à '+money(i.price,cur):'')).join(', ')+(r.pay?' · '+payOf(r.pay).l:'');
    $('st').textContent='Compris : '+got+'. '+lg+(miss.length?'Il manque '+miss.join(' et ')+' : complète ci-dessous.':'Vérifie puis enregistre.');
  }
  if($('p-vendre').hidden)show('vendre');
  renderDraft();$('sheet').scrollTop=0;
}
// note d'une transcription : plus elle contient de produits, prix et paiement, mieux c'est
function scoreText(t){const r=Parse.parse(t,Object.values(S.products));return r.items.reduce((s,i)=>s+1+(i.price?2:0)+(i.known?1:0),0)+(r.pay?1.5:0)+(r.cur?.5:0)}
$('go').onclick=()=>analyse();
$('scrim').onclick=()=>{draft=null;$('st').textContent='';renderDraft()};
$('txt').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();analyse()}};
const grow=()=>{const t=$('txt');t.style.height='auto';t.style.height=Math.min(t.scrollHeight,140)+'px'};
$('txt').addEventListener('input',grow);
$('manual').onclick=()=>{$('st').textContent='';draft={id:uid(),items:[{name:'',category:'',qty:1,price:0}],pay:'',cur:S.main,note:''};renderDraft()};

function curChips(sel){
  const common=[...new Set([S.main,'XOF','EUR',sel])].filter(Boolean);
  return common.map(c=>`<button data-cur="${esc(c)}" aria-pressed="${sel===c}">${esc(curLabel(c))}</button>`).join('')+
    `<select class="fld" data-cursel style="width:auto;min-height:40px"><option value="">Autre…</option>${CURS.filter(c=>!common.includes(c[0])).map(c=>`<option value="${c[0]}">${esc(c[1])}</option>`).join('')}</select>`;
}
function renderDraft(){
  const el=$('draft');$('sheet').hidden=!draft&&!$('st').textContent;$('scrim').classList.toggle('on',!$('sheet').hidden);if(!draft){el.innerHTML='';return}
  const catOpts=[...new Set([...Object.values(S.cats).map(c=>c.name),'Sacs','Vêtements','Bijoux','Maison','Épicerie','Accessoires',...draft.items.map(i=>i.category).filter(Boolean)])];
  const tot=draft.items.reduce((s,i)=>s+i.qty*i.price,0);
  const conv=draft.cur!==S.main&&rate(draft.cur)?` <span class="note">≈ ${esc(money(tot*rate(draft.cur),S.main))}</span>`:'';
  el.innerHTML=`<div class="draft"><h3>${draft.edit?'Modifier la vente':'Nouvelle vente'}</h3>
  ${draft.items.map((it,i)=>`<div class="item" data-i="${i}">
   <label style="grid-column:1/-1">Produit<input data-f="name" value="${esc(it.name)}" list="plist" autocomplete="off"></label>
   <label>Catégorie<input data-f="category" value="${esc(it.category)}" list="clist" autocomplete="off" placeholder="Choisis ou tape la tienne"></label>
   <label>Quantité<input data-f="qty" type="number" min="1" inputmode="numeric" value="${esc(it.qty)}"></label>
   <label>Prix à l'unité<input data-f="price" type="number" min="0" step="any" inputmode="decimal" value="${esc(it.price||'')}"></label>
   <button class="mini x" data-rm="${i}" aria-label="Retirer ce produit">✕</button></div>`).join('')}
  <datalist id="plist">${Object.values(S.products).map(p=>`<option value="${esc(p.name)}">`).join('')}</datalist>
  <datalist id="clist">${catOpts.map(c=>`<option value="${esc(c)}">`).join('')}</datalist>
  <button class="btn ghost" id="addIt" style="width:100%">+ Autre produit</button>
  <div class="note" style="margin-top:10px">Devise</div>
  <div class="chips left" id="dCur">${curChips(draft.cur)}</div>
  <div class="note">Payé avec</div>
  <div class="pays">${PAYS.map(p=>`<button data-pay="${p.k}" aria-pressed="${draft.pay===p.k}" style="${draft.pay===p.k?'background:'+p.c:''}">${p.l}</button>`).join('')}</div>
  <div class="total" id="dTot">Total : ${esc(money(tot,draft.cur))}${conv}</div>
  <div class="row"><button class="btn big save" id="saveSale">Enregistrer</button><button class="btn ghost" id="cancel">Annuler</button></div></div>`;
  const upTot=()=>{const t=draft.items.reduce((s,i)=>s+i.qty*i.price,0);$('dTot').innerHTML='Total : '+esc(money(t,draft.cur))+(draft.cur!==S.main&&rate(draft.cur)?` <span class="note">≈ ${esc(money(t*rate(draft.cur),S.main))}</span>`:'')};
  el.querySelectorAll('.item input').forEach(inp=>inp.oninput=()=>{const row=inp.closest('.item'),i=+row.dataset.i,f=inp.dataset.f;let v=inp.value;if(f==='qty'||f==='price')v=+v||0;draft.items[i][f]=v;
    if(f==='name'){const k=S.products[slug(v)];if(k){draft.items[i].category=k.category;row.querySelector('[data-f=category]').value=k.category;if(!draft.items[i].price&&k.cur===draft.cur){draft.items[i].price=k.price;row.querySelector('[data-f=price]').value=k.price||''}}}
    upTot()});
  el.querySelectorAll('[data-rm]').forEach(b=>b.onclick=()=>{draft.items.splice(+b.dataset.rm,1);if(!draft.items.length)draft.items.push({name:'',category:'',qty:1,price:0});renderDraft()});
  el.querySelectorAll('[data-pay]').forEach(b=>b.onclick=()=>{draft.pay=b.dataset.pay;renderDraft()});
  el.querySelectorAll('[data-cur]').forEach(b=>b.onclick=()=>{draft.cur=b.dataset.cur;renderDraft()});
  el.querySelector('[data-cursel]').onchange=e=>{if(e.target.value){draft.cur=e.target.value;renderDraft()}};
  $('addIt').onclick=()=>{draft.items.push({name:'',category:'',qty:1,price:0});renderDraft()};
  $('cancel').onclick=()=>{draft=null;renderDraft();$('st').textContent=''};
  $('saveSale').onclick=saveSale;
}
function saveSale(){
  const items=draft.items.filter(i=>String(i.name).trim()).map(i=>({name:cap(String(i.name).trim()),category:cap(String(i.category||'Divers').trim()),qty:i.qty||1,price:i.price||0}));
  if(!items.length){toast('Ajoute au moins un produit');return}
  if(!draft.pay){toast('Choisis comment le client a payé');return}
  const sale={id:draft.id,ts:draft.edit?draft.ts:Date.now(),items,pay:draft.pay,cur:draft.cur,total:items.reduce((s,i)=>s+i.qty*i.price,0),note:draft.note||''};
  sale.day=dayKey(new Date(sale.ts));
  S.sales=S.sales.filter(s=>s.id!==sale.id).concat(sale);
  for(const it of items){
    const cs=slug(it.category);if(!S.cats[cs])S.cats[cs]={name:it.category};
    const ps=slug(it.name),old=S.products[ps];
    const keepOld=old&&old.price&&old.cur!==sale.cur;
    S.products[ps]={name:it.name,category:it.category,price:keepOld||old&&old.price?old.price:it.price,cur:keepOld||old&&old.price?old.cur:sale.cur};
  }
  save();
  if(navigator.vibrate)navigator.vibrate(60);
  toast((draft.edit?'Vente modifiée : ':'Vente enregistrée : ')+money(sale.total,sale.cur));
  draft=null;$('txt').value='';grow();$('st').textContent='';renderDraft();render();
}
function editSale(id){
  const s=S.sales.find(x=>x.id===id);if(!s)return;
  draft={id:s.id,ts:s.ts,edit:true,items:s.items.map(i=>({...i})),pay:s.pay,cur:s.cur||S.main,note:s.note};
  show('vendre');$('st').textContent='';renderDraft();
}
function delSale(id){S.sales=S.sales.filter(s=>s.id!==id);save();render();toast('Vente supprimée')}

/* ---------- vues ---------- */
function inPeriod(s){
  const now=new Date(),d=new Date(s.ts);
  if(period==='today')return s.day===dayKey(now);
  if(period==='yday'){const y=new Date(now);y.setDate(y.getDate()-1);return s.day===dayKey(y)}
  if(period==='week'){const m=new Date(now);m.setHours(0,0,0,0);m.setDate(m.getDate()-((m.getDay()+6)%7));return d>=m}
  if(period==='month')return d.getMonth()===now.getMonth()&&d.getFullYear()===now.getFullYear();
  return true;
}
const sorted=()=>S.sales.slice().sort((a,b)=>b.ts-a.ts);
function saleRow(s,showDate){
  const p=payOf(s.pay),d=new Date(s.ts);
  const when=(showDate?d.toLocaleDateString('fr-FR',{day:'numeric',month:'short'})+' ':'')+pad(d.getHours())+':'+pad(d.getMinutes());
  const conv=s.cur!==S.main&&rate(s.cur)?`<div class="note">≈ ${esc(money(s.total*rate(s.cur)))}</div>`:'';
  return `<div class="sale"><div class="t">${esc(when)}</div><div class="d">${s.items.map(i=>`${esc(i.qty)} × ${esc(i.name)} <span class="note">(${esc(money(i.price,s.cur))})</span>`).join('<br>')}<br><span class="tag" style="background:${p.c}">${esc(p.l)}</span></div>
  <div><div class="amt">${esc(money(s.total,s.cur))}</div>${conv}<div class="row" style="justify-content:flex-end;gap:4px;margin-top:4px"><button class="mini" data-ed="${esc(s.id)}" aria-label="Modifier">✎</button><button class="mini" data-del="${esc(s.id)}" aria-label="Supprimer">🗑</button></div></div></div>`;
}
function bars(el,rows){
  const max=Math.max(1,...rows.map(r=>r.v));
  el.innerHTML=rows.length?rows.map(r=>`<div><div class="bar"><span>${esc(r.l)}${r.n!=null?` <span class="note">· ${esc(r.n)}</span>`:''}</span><b>${esc(money(r.v))}</b></div><div class="track"><i style="width:${r.v/max*100}%;background:${r.c}"></i></div></div>`).join(''):'<p class="empty">Rien sur cette période.</p>';
}
function bindRows(root){
  root.querySelectorAll('[data-ed]').forEach(b=>b.onclick=()=>editSale(b.dataset.ed));
  root.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{if(b.dataset.sure)delSale(b.dataset.del);else{b.dataset.sure=1;b.textContent='Sûr ?';b.style.background='var(--hib)';b.style.color='#fff';setTimeout(()=>{delete b.dataset.sure;b.textContent='🗑';b.style.background='';b.style.color=''},3000)}});
}
// bloc "total" : total converti + détail par devise si plusieurs
function totalKpi(label,ss){
  const t=sumUp(ss.map(s=>({v:s.total,cur:s.cur})));
  const head=t.missing.length?Object.entries(t.by).map(([c,v])=>money(v,c)).join(' + '):(t.multi?'≈ ':'')+money(t.conv);
  const det=t.multi?`<div class="multi">${Object.entries(t.by).map(([c,v])=>esc(money(v,c))).join(' · ')}</div>`:'';
  const miss=t.missing.length?`<div class="multi">Ajoute le taux ${esc(t.missing.map(curLabel).join(', '))} dans Produits › Réglages pour un total unique.</div>`:'';
  return `<div class="kpi main" style="grid-column:1/-1"><span>${label}</span><b>${esc(head)}</b>${det}${miss}</div>`;
}
const PER=[['today',"Aujourd'hui"],['yday','Hier'],['week','Semaine'],['month','Mois'],['all','Tout']];
function render(){
  const all=sorted(),tk=dayKey(new Date()),td=all.filter(s=>s.day===tk);
  const byPT={};td.forEach(s=>{const v=toMain(s.total,s.cur);if(v!=null)byPT[s.pay]=(byPT[s.pay]||0)+v});
  const mo=all.filter(s=>{const d=new Date(s.ts),n=new Date();return d.getMonth()===n.getMonth()&&d.getFullYear()===n.getFullYear()});
  const tm=sumUp(mo.map(s=>({v:s.total,cur:s.cur})));
  const groups=[];all.slice(0,300).forEach(s=>{const g=groups[groups.length-1];if(g&&g.day===s.day)g.list.push(s);else groups.push({day:s.day,list:[s]})});
  const yk=(()=>{const y=new Date();y.setDate(y.getDate()-1);return dayKey(y)})();
  const dayName=k=>k===tk?"Aujourd'hui":k===yk?'Hier':new Date(k+'T12:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'});
  $('todayList').innerHTML=`<div class="kpis">${totalKpi('Aujourd’hui · '+td.length+' vente'+(td.length>1?'s':''),td)}
   <div class="kpi"><span>Ce mois</span><b>${esc(tm.missing.length?mo.length+' ventes':money(tm.conv))}</b></div><div class="kpi"><span>Ventes au total</span><b>${all.length}</b></div></div>
   ${td.length?`<div class="chips left">${Object.entries(byPT).map(([k,v])=>`<span class="tag" style="background:${payOf(k).c};font-size:13px;padding:4px 10px">${esc(payOf(k).l)} ${esc(money(v))}</span>`).join('')}</div>`:''}`+
   (groups.length?groups.map(g=>{const t=sumUp(g.list.map(s=>({v:s.total,cur:s.cur})));return `<div class="day"><span>${esc(cap(dayName(g.day)))}</span><span>${esc(t.missing.length?'':money(t.conv))}</span></div>`+g.list.map(s=>saleRow(s)).join('')}).join(''):'<p class="empty">Aucune vente encore. Dis ou écris ta première vente en bas, par exemple « 2 sacs raphia à 5000, payé en Wave ».</p>');
  bindRows($('todayList'));
  if(!$('p-ventes').hidden){
    $('per').innerHTML=PER.map(([k,l])=>`<button data-p="${k}" aria-pressed="${period===k}">${l}</button>`).join('');
    $('per').querySelectorAll('button').forEach(b=>b.onclick=()=>{period=b.dataset.p;render()});
    const ss=all.filter(inPeriod);
    const nb=ss.reduce((a,s)=>a+s.items.reduce((x,i)=>x+i.qty,0),0);
    const t=sumUp(ss.map(s=>({v:s.total,cur:s.cur})));
    $('kpis').innerHTML=totalKpi("Chiffre d'affaires",ss)+`<div class="kpi"><span>Ventes</span><b>${ss.length}</b></div><div class="kpi"><span>Articles vendus</span><b>${nb}</b></div>`+(t.missing.length||!ss.length?'':`<div class="kpi" style="grid-column:1/-1"><span>Panier moyen</span><b>${esc(money(t.conv/ss.length))}</b></div>`);
    renderGroups(ss);
  }
  if(!$('p-produits').hidden&&!$('p-produits').contains(document.activeElement)){renderProducts();renderSettings()}
  renderLangs();
  $('lastBk').textContent=S.lastBackup?'Dernière sauvegarde : '+new Date(S.lastBackup).toLocaleDateString('fr-FR'):'Aucune sauvegarde pour l’instant.';
}
const SORTS=[['cat','Catégorie'],['pay','Paiement'],['price','Prix'],['prod','Produit'],['cur','Devise']];
const BANDS=[[0,5000,'Moins de 5 000'],[5000,15000,'5 000 à 15 000'],[15000,50000,'15 000 à 50 000'],[50000,Infinity,'Plus de 50 000']];
function renderGroups(ss){
  $('sortBy').innerHTML=SORTS.map(([k,l])=>`<button data-s="${k}" aria-pressed="${sortBy===k}">${l}</button>`).join('');
  $('sortBy').querySelectorAll('button').forEach(b=>b.onclick=()=>{sortBy=b.dataset.s;render()});
  // une ligne par article vendu
  const lines=[];ss.forEach(s=>s.items.forEach(i=>lines.push({s,i,v:i.qty*i.price,unitMain:toMain(i.price,s.cur)})));
  const keyOf=L=>{
    if(sortBy==='cat')return[L.i.category||'Divers',L.i.category||'Divers',catColor(L.i.category||'Divers')];
    if(sortBy==='pay'){const p=payOf(L.s.pay);return[p.k,p.l,p.c]}
    if(sortBy==='prod')return[L.i.name,L.i.name,catColor(L.i.category||'Divers')];
    if(sortBy==='cur')return[L.s.cur,curLabel(L.s.cur),'#6c74ff'];
    const u=L.unitMain;if(u==null)return['?','Prix sans taux de change','#888'];
    const rx=rate('XOF'),x=rx?u/rx:u,unit=rx?'F CFA':curLabel(S.main);
    const bi=BANDS.findIndex(b=>x>=b[0]&&x<b[1]);return['b'+bi,BANDS[bi][2]+' '+unit+' l’unité',['#22c58b','#f6b93b','#ff8a3d','#ff4f86'][bi]];
  };
  const G={};lines.forEach(L=>{const [k,l,c]=keyOf(L);(G[k]=G[k]||{k,l,c,lines:[],n:0}).lines.push(L);G[k].n+=L.i.qty});
  let groups=Object.values(G).map(g=>({...g,t:sumUp(g.lines.map(L=>({v:L.v,cur:L.s.cur})))}));
  if(sortBy==='price')groups.sort((a,b)=>b.k.localeCompare(a.k));else groups.sort((a,b)=>b.t.conv-a.t.conv);
  const max=Math.max(1,...groups.map(g=>g.t.conv));
  $('groups').innerHTML=groups.length?groups.map(g=>{
    const tot=g.t.missing.length?Object.entries(g.t.by).map(([c,v])=>money(v,c)).join(' + '):money(g.t.conv);
    const ls=g.lines.slice().sort((a,b)=>sortBy==='price'?(b.unitMain||0)-(a.unitMain||0):b.s.ts-a.s.ts);
    return `<details class="grp"><summary><div class="gh"><span>${esc(g.l)}<small>${g.n} article${g.n>1?'s':''} · ${g.lines.length} ligne${g.lines.length>1?'s':''}</small></span><span>${esc(tot)}</span></div>
    <div class="track"><i style="width:${g.t.conv/max*100}%;background:${g.c}"></i></div></summary>
    ${ls.map(L=>{const d=new Date(L.s.ts),p=payOf(L.s.pay);return `<div class="ln"><span class="w">${esc(d.toLocaleDateString('fr-FR',{day:'numeric',month:'short'}))} ${pad(d.getHours())}:${pad(d.getMinutes())}</span><span class="n">${esc(L.i.qty)} × ${esc(L.i.name)} <span class="note">${esc(money(L.i.price,L.s.cur))}</span> <span class="tag" style="background:${p.c}">${esc(p.l)}</span></span><b>${esc(money(L.v,L.s.cur))}</b></div>`}).join('')}</details>`}).join(''):'<p class="empty">Aucune vente sur cette période.</p>';
}
function renderProducts(){
  const cats=Object.entries(S.cats).sort((a,b)=>a[1].name.localeCompare(b[1].name));
  const prods=Object.entries(S.products).sort((a,b)=>a[1].name.localeCompare(b[1].name));
  const orphan=prods.filter(([,p])=>!S.cats[slug(p.category)]);
  const block=(ck,name,list)=>`<div class="cat"><h3><span><span class="tag" style="background:${catColor(name)};margin-right:6px">&nbsp;</span>${esc(name)} <span class="note">(${list.length})</span></span>${ck?`<button class="mini" data-dc="${esc(ck)}" aria-label="Supprimer la catégorie">🗑</button>`:''}</h3>
  ${list.length?list.map(([k,p])=>`<div class="prod" data-k="${esc(k)}"><input data-f="name" value="${esc(p.name)}" aria-label="Nom"><input data-f="price" type="number" min="0" step="any" inputmode="decimal" value="${esc(p.price||'')}" placeholder="Prix" aria-label="Prix en ${esc(curLabel(p.cur))}"><select data-f="cur" aria-label="Devise du prix">${CURS.map(c=>`<option value="${c[0]}" ${c[0]===p.cur?'selected':''}>${esc(c[0]==='XOF'?'F CFA':c[0])}</option>`).join('')}</select><button class="mini" data-dp="${esc(k)}" aria-label="Supprimer">✕</button><select data-f="category" style="grid-column:1/-1" aria-label="Catégorie">${cats.map(([,c])=>`<option ${c.name===p.category?'selected':''}>${esc(c.name)}</option>`).join('')}${S.cats[slug(p.category)]?'':`<option selected>${esc(p.category)}</option>`}</select></div>`).join(''):'<p class="empty">Aucun produit encore.</p>'}</div>`;
  $('cats').innerHTML=cats.map(([k,c])=>block(k,c.name,prods.filter(([,p])=>slug(p.category)===k))).join('')+(orphan.length?block('','Sans catégorie',orphan):'')+(cats.length||prods.length?'':'<p class="empty">Rien encore : crée une catégorie ou enregistre une première vente.</p>');
  $('cats').querySelectorAll('.prod [data-f]').forEach(inp=>inp.onchange=()=>{const k=inp.closest('.prod').dataset.k,p={...S.products[k]},f=inp.dataset.f;p[f]=f==='price'?(+inp.value||0):inp.value.trim();if(!p.name)return;
    if(f==='name'&&slug(p.name)!==k)delete S.products[k];S.products[slug(p.name)]=p;save();inp.blur();renderProducts()});
  $('cats').querySelectorAll('[data-dp]').forEach(b=>b.onclick=()=>{delete S.products[b.dataset.dp];save();renderProducts()});
  $('cats').querySelectorAll('[data-dc]').forEach(b=>b.onclick=()=>{if(b.dataset.sure){delete S.cats[b.dataset.dc];save();renderProducts()}else{b.dataset.sure=1;b.textContent='Sûr ?'}});
}
function renderSettings(){
  $('langSel').innerHTML=LANGS.map(l=>`<option value="${l[0]}" ${l[0]===S.lang?'selected':''}>${esc(l[1])}</option>`).join('');
  $('cur').innerHTML=CURS.map(c=>`<option value="${c[0]}" ${c[0]===S.main?'selected':''}>${esc(c[1])}</option>`).join('');
  const used=[...new Set([...S.sales.map(s=>s.cur),...Object.values(S.products).map(p=>p.cur),'EUR','XOF'])].filter(c=>c&&c!==S.main);
  $('rates').innerHTML=used.map(c=>{
    const fixed=(S.main==='XOF'&&c==='EUR')||(S.main==='EUR'&&c==='XOF');
    return `<label>1 ${esc(curLabel(c))} = ${fixed?`<b>${esc(money(rate(c)))}</b> <span class="note">(taux fixe)</span>`:`<input type="number" min="0" step="any" inputmode="decimal" data-rate="${esc(c)}" value="${esc(S.rates[S.main+'>'+c]||'')}" placeholder="?"> ${esc(curLabel(S.main))}`}</label>`}).join('');
  $('rates').querySelectorAll('[data-rate]').forEach(i=>i.onchange=()=>{const k=S.main+'>'+i.dataset.rate;if(+i.value>0)S.rates[k]=+i.value;else delete S.rates[k];save();toast('Taux enregistré')});
}
$('langSel').onchange=()=>{S.lang=$('langSel').value;forceFr=false;save();renderLangs()};
$('cur').onchange=()=>{S.main=$('cur').value;save();render();renderSettings()};
function renderLangs(){
  const l=LANGS.find(x=>x[0]===S.lang)||LANGS[0];$('langBtn').textContent=l[2];$('langBtn').setAttribute('aria-label','Langue parlée : '+l[1]);
}
$('langBtn').onclick=()=>{const i=LANGS.findIndex(x=>x[0]===S.lang);S.lang=LANGS[(i+1)%LANGS.length][0];forceFr=false;save();renderLangs();toast('Dictée en '+LANGS.find(l=>l[0]===S.lang)[1])};
$('addCat').onclick=()=>{const n=$('newCat').value.trim();if(!n)return;S.cats[slug(n)]={name:cap(n)};save();$('newCat').value='';renderProducts()};
$('newCat').onkeydown=e=>{if(e.key==='Enter')$('addCat').click()};
$('addProd').onclick=()=>{const n=cap($('newProd').value.trim());if(!n)return;const c=Parse.guessCategory(n,Object.values(S.cats).map(x=>x.name));if(!S.cats[slug(c)])S.cats[slug(c)]={name:c};S.products[slug(n)]={name:n,category:c,price:+$('newPrice').value||0,cur:S.main};save();$('newProd').value='';$('newPrice').value='';renderProducts();toast(n+' ajouté dans '+c)};

/* ---------- partage, export, sauvegarde ---------- */
async function shareFile(name,type,data,title){
  const file=new File([data],name,{type});
  try{if(navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({files:[file],title});return true}}catch(e){if(e.name==='AbortError')return false}
  const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1000);return true;
}
function csv(){
  const q=v=>{v=String(v);if(/^[=+\-@\t\r]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"'},n=v=>String(Math.round(v*100)/100).replace('.',',');
  const L=[['Date','Heure','Produit','Catégorie','Quantité','Prix unitaire','Total','Devise','Total en '+S.main,'Paiement'].map(q).join(';')];
  sorted().filter(inPeriod).reverse().forEach(s=>{const d=new Date(s.ts);s.items.forEach(i=>{const m=toMain(i.qty*i.price,s.cur);L.push([s.day,pad(d.getHours())+':'+pad(d.getMinutes()),i.name,i.category,i.qty,n(i.price),n(i.qty*i.price),s.cur,m==null?'':n(m),payOf(s.pay).l].map(q).join(';'))})});
  return '﻿'+L.join('\n');
}
$('csv').onclick=()=>shareFile('ventes-'+period+'-'+dayKey(new Date())+'.csv','text/csv',csv(),'Ventes');
$('share').onclick=async()=>{
  const ss=sorted().filter(inPeriod),lab=PER.find(p=>p[0]===period)[1];
  const t=sumUp(ss.map(s=>({v:s.total,cur:s.cur})));
  const byP={};ss.forEach(s=>{const v=toMain(s.total,s.cur);if(v!=null)byP[s.pay]=(byP[s.pay]||0)+v});
  const tot=t.missing.length?Object.entries(t.by).map(([c,v])=>money(v,c)).join(' + '):money(t.conv)+(t.multi?' ('+Object.entries(t.by).map(([c,v])=>money(v,c)).join(' + ')+')':'');
  const txt=`Ventes – ${lab}\nTotal : ${tot} – ${ss.length} ventes\n`+Object.entries(byP).map(([k,v])=>`${payOf(k).l} : ${money(v)}`).join('\n');
  try{if(navigator.share){await navigator.share({text:txt});return}}catch(e){if(e.name==='AbortError')return}
  try{await navigator.clipboard.writeText(txt);toast('Résumé copié')}catch(e){toast('Partage impossible')}
};
$('backup').onclick=async()=>{
  const ok=await shareFile('carnet-ventes-sauvegarde-'+dayKey(new Date())+'.json','application/json',JSON.stringify(S),'Sauvegarde carnet de ventes');
  if(ok){S.lastBackup=Date.now();save();render()}
};
$('restoreBtn').onclick=()=>$('restore').click();
$('restore').onchange=async()=>{
  const f=$('restore').files[0];if(!f)return;
  if(f.size>20e6){toast('Fichier trop gros pour être une sauvegarde');$('restore').value='';return}
  try{const raw=JSON.parse(await f.text());if(!isObj(raw)||!Array.isArray(raw.sales))throw 0;
    const o=clean(raw);
    const ids=new Set(S.sales.map(s=>s.id));let n=0;
    for(const s of o.sales)if(!ids.has(s.id)&&S.sales.length<MAXSALES){S.sales.push(s);n++}
    for(const [k,p] of Object.entries(o.products))if(!S.products[k])S.products[k]=p;
    S.cats=Object.assign({},o.cats,S.cats);Object.assign(S.rates,o.rates);
    save();render();renderProducts();toast(n+' ventes récupérées');
  }catch(e){toast('Ce fichier n’est pas une sauvegarde valable')}
  $('restore').value='';
};

/* ---------- micro ---------- */
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
let rec=null,listening=false,base='',best='',stream=null,trackOK=null,heard=false,forceFr=false;
const HINT='Dis ou écris une vente…';
if(!SR){setHint('Écris la vente (ou micro du clavier)…')}
function stopStream(){if(stream){stream.getTracks().forEach(t=>t.stop());stream=null}}
// Android ne sait dicter qu'en quelques langues : le wolof et le malgache passent par le français
// (les mots wolof de nombres et de prix sont de toute façon compris par l'analyse).
const SPEECHLOC=l=>forceFr?'fr-FR':({'fr-FR':'fr-FR','en-US':'en-US','wo-SN':'fr-FR','mg-MG':'fr-FR'}[l]||'fr-FR');
function startRec(){
  rec=new SR();rec.lang=SPEECHLOC(S.lang);rec.interimResults=true;rec.continuous=false;rec.maxAlternatives=4;
  base=$('txt').value.trim()?$('txt').value.trim()+' ':'';best='';heard=false;
  rec.onstart=()=>{listening=true;$('mic').classList.add('on');setHint('J’écoute… parle maintenant');toast('J’écoute… parle maintenant');if(navigator.vibrate)navigator.vibrate(30)};
  rec.onaudiostart=()=>{heard=true};
  rec.onresult=e=>{
    heard=true;let interim='';const finals=[];
    for(const r of e.results){if(r.isFinal)finals.push(r);else interim+=r[0].transcript}
    if(finals.length){
      // plusieurs versions possibles de ce qui a été entendu : on garde celle qui parle le plus de vente
      const n=Math.max(...finals.map(r=>r.length));const cands=[];
      for(let a=0;a<n;a++)cands.push(finals.map(r=>(r[a]||r[0]).transcript).join(' '));
      best=cands.map(c=>[c,scoreText(c)]).sort((x,y)=>y[1]-x[1])[0][0];
    }
    $('txt').value=base+(best+' '+interim).trim();grow();
  };
  rec.onerror=e=>{
    // langue non gérée : on rebascule en français et on réessaie une fois
    if((e.error==='language-not-supported'||e.error==='service-not-allowed')&&!forceFr){forceFr=true;listening=false;toast('Dictée dans cette langue indisponible : je passe en français.');setTimeout(()=>{try{startRec()}catch(_){}},300);return}
    const m={'not-allowed':'Micro bloqué : autorise-le dans Chrome (⋮ → Paramètres → Paramètres des sites → Micro).','no-speech':'Je n’ai rien entendu. Parle plus près du micro, puis réessaie.','network':'La dictée a besoin d’internet. Connecte-toi au réseau, ou utilise le micro du clavier.','audio-capture':'Micro occupé ou introuvable. Ferme les autres applis qui l’utilisent.','service-not-allowed':'La dictée n’est pas disponible sur ce téléphone : utilise le micro du clavier.','language-not-supported':'Langue de dictée indisponible : utilise le micro du clavier.'}[e.error];
    if(m)toast(m);if(e.error==='audio-capture')trackOK=false;
  };
  rec.onend=()=>{listening=false;stopStream();$('mic').classList.remove('on');setHint(HINT);if(best.trim())analyse();else if(heard)toast('Je n’ai pas bien compris. Réessaie, ou écris la vente.')};
  try{rec.start()}catch(e){listening=false;$('mic').classList.remove('on');toast('Micro indisponible, réessaie dans un instant.')}
}
$('mic').onclick=()=>{
  if(!SR){$('txt').focus();toast('Dictée non gérée ici : utilise le micro du clavier.');return}
  if(listening){rec&&rec.stop();return}
  // la dictée par l'appli a besoin d'internet : hors ligne, on bascule sur la saisie à la main
  if(navigator.onLine===false){toast('Hors ligne : la dictée a besoin d’internet. Écris la vente, ou utilise le micro du clavier.');$('txt').focus();return}
  startRec();
};
/* ---------- en ligne / hors ligne ---------- */
// Tout marche sans internet (enregistrer, catégories, prix, export). Seule la dictée par
// l'appli a besoin du réseau : hors ligne, on le dit clairement et on guide vers le clavier.
function updateNet(){
  const on=navigator.onLine!==false,el=$('net');
  el.hidden=false;el.className='net '+(on?'on':'off');el.textContent=on?'En ligne':'Hors ligne';
  $('mic').classList.toggle('nonet',!on);$('mic').setAttribute('aria-label',on?'Dicter la vente':'Hors ligne : écris la vente');
  if(!listening)setHint(on?HINT:'Hors ligne : écris la vente (ou micro du clavier)');
}
addEventListener('online',()=>{updateNet();toast('De retour en ligne : la dictée remarche.')});
addEventListener('offline',()=>{updateNet();toast('Hors ligne : écris tes ventes, tout est gardé. Le micro revient avec internet.')});
updateNet();

/* ---------- installation hors ligne ---------- */
if('serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('sw.js').catch(()=>{});
let installEvt=null;
addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvt=e;$('install').style.display='block'});
$('install').onclick=async()=>{if(!installEvt)return;installEvt.prompt();await installEvt.userChoice.catch(()=>{});installEvt=null;$('install').style.display='none'};
addEventListener('appinstalled',()=>{$('install').style.display='none';toast('Appli installée !')});
/* ---------- effets : fond shader, cartes 3D qui s'inclinent ---------- */
{
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cv=$('fx'),gl=cv.getContext('webgl',{antialias:false,alpha:false,powerPreference:'low-power'});
  if(gl){
    const vs='attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
    const fs=`precision mediump float;uniform vec2 r;uniform float t;uniform vec2 m;
    float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
    float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*n(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}
    void main(){vec2 uv=gl_FragCoord.xy/r;vec2 p=uv*vec2(r.x/r.y,1.)*1.6;float tt=t*.05;
      vec2 q=vec2(fbm(p+tt),fbm(p+vec2(5.2,1.3)-tt));
      vec2 w=vec2(fbm(p+3.*q+vec2(1.7,9.2)+tt*1.3),fbm(p+3.*q+vec2(8.3,2.8)-tt));
      float f=fbm(p+2.5*w+m*.3);
      vec3 night=vec3(.043,.05,.165),ind=vec3(.2,.23,.75),hib=vec3(.85,.2,.45),saf=vec3(.95,.65,.2);
      vec3 c=mix(night,ind,smoothstep(.25,.75,f));
      c=mix(c,hib,smoothstep(.55,.95,length(q))*.75);
      c=mix(c,saf,smoothstep(.72,1.05,w.y)*.45);
      c*=.55+.45*smoothstep(1.2,.1,length(uv-vec2(.5,.35)));
      c=mix(night,c,.85);
      gl_FragColor=vec4(c,1.);}`;
    const sh=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);return s};
    const pr=gl.createProgram();gl.attachShader(pr,sh(gl.VERTEX_SHADER,vs));gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,fs));gl.linkProgram(pr);
    if(gl.getProgramParameter(pr,gl.LINK_STATUS)){
      gl.useProgram(pr);const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
      const loc=gl.getAttribLocation(pr,'p');gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,2,gl.FLOAT,false,0,0);
      const uR=gl.getUniformLocation(pr,'r'),uT=gl.getUniformLocation(pr,'t'),uM=gl.getUniformLocation(pr,'m');
      let mx=0,my=0,tx=0,ty=0,last=0;const t0=performance.now();
      const size=()=>{const k=.35;cv.width=Math.max(64,innerWidth*k|0);cv.height=Math.max(64,innerHeight*k|0);gl.viewport(0,0,cv.width,cv.height)};
      size();addEventListener('resize',size);
      addEventListener('pointermove',e=>{tx=e.clientX/innerWidth-.5;ty=e.clientY/innerHeight-.5},{passive:true});
      addEventListener('deviceorientation',e=>{if(e.gamma!=null){tx=e.gamma/90;ty=(e.beta-45)/90}},{passive:true});
      const draw=now=>{
        if(!reduce)requestAnimationFrame(draw);
        if(document.hidden||now-last<33)return;last=now;
        mx+=(tx-mx)*.05;my+=(ty-my)*.05;
        gl.uniform2f(uR,cv.width,cv.height);gl.uniform1f(uT,(now-t0)/1000+20);gl.uniform2f(uM,mx,my);gl.drawArrays(gl.TRIANGLES,0,3);
      };
      requestAnimationFrame(draw);
    }
  }
  // inclinaison 3D des cadres
  if(!reduce){
    const SEL='.kpi,.grp,.sale,.cat,.box';let cur=null;
    const reset=el=>{if(el){el.style.transform='';el.style.setProperty('--glow',0)}};
    const move=e=>{
      const el=e.target.closest&&e.target.closest(SEL);
      if(el!==cur){reset(cur);cur=el}
      if(!el)return;el.classList.add('tilt');
      const r=el.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
      const k=Math.min(1,260/r.width)*7;
      el.style.transform=`rotateX(${(.5-y)*k}deg) rotateY(${(x-.5)*k}deg) translateZ(0)`;
      el.style.setProperty('--mx',x*100+'%');el.style.setProperty('--my',y*100+'%');el.style.setProperty('--glow',1);
    };
    addEventListener('pointermove',move,{passive:true});
    addEventListener('pointerdown',move,{passive:true});
    for(const ev of ['pointerup','pointercancel','pointerleave','scroll'])addEventListener(ev,()=>{reset(cur);cur=null},{passive:true,capture:ev==='scroll'});
  }
}


render();
}
