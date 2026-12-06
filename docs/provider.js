import {collection,doc,getDocFromServer,getDocsFromServer,setDoc,deleteDoc,query,limit,orderBy,startAt,endAt,writeBatch} from 'https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js';
const h=v=>String(v??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const allowed=s=>s.owner||s.profile?.role==='staff'||s.profile?.role==='provider';
const ops=s=>s.owner||s.profile?.role==='staff';
const dir='providerDirectory';
export async function syncMember(db,uid,profile){
 if(profile?.role==='customer') await setDoc(doc(db,dir,uid),{displayName:profile.displayName});
}
export async function syncDirectory(db,s){
 if(!ops(s)) throw Error('Staff access required.');
 const [users,entries,removed]=await Promise.all([getDocsFromServer(collection(db,'users')),getDocsFromServer(collection(db,dir)),getDocsFromServer(collection(db,'removedAccounts'))]);
 const blocked=new Set(removed.docs.map(d=>d.id));
 const customers=new Map(users.docs.filter(d=>d.data().role==='customer'&&!blocked.has(d.id)).map(d=>[d.id,d.data()]));
 const jobs=[...customers].map(([id,p])=>[id,p]);
 for(const d of entries.docs) if(!customers.has(d.id)) jobs.push([d.id,null]);
 for(let i=0;i<jobs.length;i+=10){
  const b=writeBatch(db);
  for(const [id,p] of jobs.slice(i,i+10)) {const ref=doc(db,dir,id);if(p)b.set(ref,{displayName:p.displayName});else b.delete(ref);}
  await b.commit();
 }
 return customers.size;
}
export async function lookup(db,s,value,mode){
 if(!allowed(s))throw Error('Provider access required.');
 const v=String(value).trim();
 if(v.length<2||v.length>128)throw Error('Enter a valid name or customer number.');
 let rows=[];
 if(mode==='number'){
  if(v.includes('/'))throw Error('Invalid customer number.');
  const d=await getDocFromServer(doc(db,dir,v));if(d.exists())rows=[{id:d.id,...d.data()}];
 }else{
  // Prefix search is case sensitive; try the supplied spelling and title case.
  const terms=[...new Set([v,v.toLowerCase().replace(/\b\w/g,c=>c.toUpperCase())])];
  const found=new Map();
  for(const term of terms){
   const result=await getDocsFromServer(query(collection(db,dir),orderBy('displayName'),startAt(term),endAt(term+'\uf8ff'),limit(25)));
   for(const d of result.docs)found.set(d.id,{id:d.id,...d.data()});
  }
  rows=[...found.values()].slice(0,25);
 }
 return rows;
}
export async function memberDetails(db,s,id){
 if(!allowed(s))throw Error('Provider access required.');
 const member=await getDocFromServer(doc(db,dir,id));
 if(!member.exists())throw Error('Customer not found.');
 const policy=await getDocFromServer(doc(db,'policies',id));
 const p=policy.exists()?policy.data():null;
 const plan=p?.plan?await getDocFromServer(doc(db,'plans',p.plan)):null;
 return {id,name:member.data().displayName,policy:p,plan:plan?.exists()?plan.data():null};
}
const date=v=>v?.toDate?.().toLocaleDateString('en-US')||'Not recorded';
const cash=v=>typeof v==='number'?'$'+v.toLocaleString('en-US'):'Not recorded';
const row=(a,b)=>'<div class="info-row"><span>'+h(a)+'</span><strong>'+h(b)+'</strong></div>';
const initials=name=>String(name||'Customer').trim().split(/\s+/).slice(0,2).map(v=>v[0]||'').join('').toUpperCase();
const money=v=>typeof v==='number'?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(v):'Not recorded';
function renderMatches(s){
 if(!s.providerResults)return '';
 const results=s.providerResults,m=s.providerMember;
 return '<section class="pv-results"><div class="pv-section-head"><div><span class="eyebrow">MEMBER DIRECTORY</span><h2>Search results</h2><p class="muted small">'+results.length+(results.length===25?' matches shown · refine search for more':' matching customer'+(results.length===1?'':'s'))+' for “'+h(s.providerQuery||'')+'”</p></div></div>'+
 (results.length?'<div class="pv-match-list">'+results.map(r=>'<article class="pv-match'+(m?.id===r.id?' pv-selected':'')+'"><div class="pv-avatar" aria-hidden="true">'+h(initials(r.displayName))+'</div><div class="pv-match-identity"><strong>'+h(r.displayName)+'</strong><span>Customer / member number</span><code>'+h(r.id)+'</code></div><button class="btn btn-secondary btn-small" data-action="provider-open" data-uid="'+h(r.id)+'">'+(m?.id===r.id?'Refresh profile':'View coverage')+' <span aria-hidden="true">›</span></button></article>').join('')+'</div>':'<div class="card card-pad pv-empty"><h3>No customers found</h3><p>Try the beginning of the customer’s full name or their exact member number.</p></div>')+'</section>';
}
function renderMember(s){
 const m=s.providerMember;if(!m)return '';
 const status=m.policy?.status||'none',active=status==='active',plan=m.plan;
 const rate=typeof plan?.coverage==='number'&&Number.isFinite(plan.coverage)&&plan.coverage>=0&&plan.coverage<=100?plan.coverage:null;
 const statusText=({active:'Active coverage',pending:'Pending approval',suspended:'Suspended coverage',cancelled:'Cancelled coverage',none:'No policy on file'})[status]||'Unknown coverage status';
 return '<section class="pv-member card" id="pv-member-profile" tabindex="-1"><div class="pv-member-head"><div class="pv-avatar pv-avatar-lg" aria-hidden="true">'+h(initials(m.name))+'</div><div class="pv-match-identity"><span class="eyebrow">MEMBER PROFILE</span><h2>'+h(m.name)+'</h2><code>'+h(m.id)+'</code></div><span class="pv-status" data-status="'+h(status)+'">'+h(statusText)+'</span></div><div class="pv-member-body"><div class="pv-plan-title"><span class="eyebrow">INSURANCE PLAN</span><h3>'+h(plan?.name||m.policy?.plan||'No plan assigned')+'</h3></div><div class="pv-benefits"><div><span>Plan coverage</span><strong>'+(rate===null?'—':rate+'%')+'</strong></div><div><span>Member share before adjustments</span><strong>'+(rate===null?'—':(100-rate)+'%')+'</strong></div><div><span>Plan deductible</span><strong>'+h(money(plan?.deductible))+'</strong></div></div>'+
 (rate!==null?'<div class="pv-coverage-track"><progress max="100" value="'+rate+'" aria-label="Plan coverage percentage"></progress><small>'+rate+'% plan coverage · '+(100-rate)+'% member share before deductible or other adjustments</small></div>':'')+
 (!active?'<p class="pv-warning">Coverage is not active. Do not treat this plan as eligible for a new claim.</p>':'')+
 '<div class="pv-details">'+row('Policy requested',date(m.policy?.createdAt))+row('Last policy update',date(m.policy?.updatedAt))+'</div><p class="pv-description">'+h(plan?.description||'No plan description recorded.')+'</p><p class="muted small">Fictional plan terms only. Coverage percentages do not guarantee claim approval or payment.</p><div class="pv-actions"><button class="btn btn-secondary" data-action="provider-copy">Copy customer number</button><button class="btn btn-outline" data-action="provider-open" data-uid="'+h(m.id)+'">Refresh coverage</button>'+(s.profile?.role==='provider'&&active?'<button class="btn btn-primary" data-action="provider-claim">Submit claim</button>':'')+'</div></div></section>';
}
export function renderProvider(s){
 if(!allowed(s))return '';
 const m=s.providerMember;
 return '<section class="hero-banner"><span class="eyebrow">PROVIDER SERVICES · GENERATION 4.7</span><h1>Provider workspace</h1><p>Verify member coverage and manage fictional medical claims.</p></section>'+ (s.profile?.role==='provider'?'<div class="grid-3" style="margin-top:18px"><div class="card stat"><div class="stat-label">Submitted claims</div><div class="stat-number">'+(s.claims||[]).length+'</div></div><div class="card stat"><div class="stat-label">Pending review</div><div class="stat-number">'+(s.claims||[]).filter(c=>c.status==='pending').length+'</div></div><div class="card stat"><div class="stat-label">Approved claims</div><div class="stat-number">'+(s.claims||[]).filter(c=>['approved','partially_approved'].includes(c.status)).length+'</div></div></div><div class="section-heading"><h2>Coverage verification</h2><button class="btn btn-secondary" data-action="tab" data-tab="claims">View provider claims</button></div>':'')+''+
 '<div class="card card-pad pv-search" style="margin-top:18px"><form data-form="provider-search"><div class="field"><label class="label" for="provider-mode">Search by</label><select class="input" id="provider-mode" name="mode"><option value="name">Customer name (starts with)</option><option value="number" '+(s.providerMode==='number'?'selected':'')+'>Customer number / Member ID</option></select></div><div class="field"><label class="label" for="provider-query">Name or customer number</label><input class="input" id="provider-query" name="query" required minlength="2" maxlength="128" value="'+h(s.providerQuery||'')+'" placeholder="Enter full or partial name"></div><button class="btn btn-primary">Search customers</button></form>'+
 (ops(s)?'<button class="btn btn-outline" style="margin-top:12px" data-action="provider-sync">Sync existing customer directory</button>':'')+
 '<p class="muted small" style="margin-top:12px">RP records only. Names are prefix matched; customer numbers are exact. No login emails are exposed.</p></div>'+
 renderMatches(s)+renderMember(s);
}
