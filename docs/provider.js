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
export function renderProvider(s){
 if(!allowed(s))return '';
 const m=s.providerMember;
 return '<section class="hero-banner"><span class="eyebrow">PROVIDER SERVICES · GENERATION 4.5</span><h1>Provider workspace</h1><p>Verify member coverage and manage fictional medical claims.</p></section>'+ (s.profile?.role==='provider'?'<div class="grid-3" style="margin-top:18px"><div class="card stat"><div class="stat-label">Submitted claims</div><div class="stat-number">'+(s.claims||[]).length+'</div></div><div class="card stat"><div class="stat-label">Pending review</div><div class="stat-number">'+(s.claims||[]).filter(c=>c.status==='pending').length+'</div></div><div class="card stat"><div class="stat-label">Approved claims</div><div class="stat-number">'+(s.claims||[]).filter(c=>['approved','partially_approved'].includes(c.status)).length+'</div></div></div><div class="section-heading"><h2>Coverage verification</h2><button class="btn btn-secondary" data-action="tab" data-tab="claims">View provider claims</button></div>':'')+''+
 '<div class="card card-pad" style="margin-top:18px"><form data-form="provider-search"><div class="field"><label class="label" for="provider-mode">Search by</label><select class="input" id="provider-mode" name="mode"><option value="name">Customer name (starts with)</option><option value="number" '+(s.providerMode==='number'?'selected':'')+'>Customer number / Member ID</option></select></div><div class="field"><label class="label" for="provider-query">Name or customer number</label><input class="input" id="provider-query" name="query" required minlength="2" maxlength="128" value="'+h(s.providerQuery||'')+'" placeholder="Enter full or partial name"></div><button class="btn btn-primary">Search customers</button></form>'+
 (ops(s)?'<button class="btn btn-outline" style="margin-top:12px" data-action="provider-sync">Sync existing customer directory</button>':'')+
 '<p class="muted small" style="margin-top:12px">RP records only. Names are prefix matched; customer numbers are exact. No login emails are exposed.</p></div>'+
 (s.providerResults?'<div class="section-heading"><h2>Search results</h2></div><div class="card card-pad"><div class="table-wrap"><table><thead><tr><th>Customer name</th><th>Customer number</th><th>Action</th></tr></thead><tbody>'+ (s.providerResults.map(r=>'<tr><td>'+h(r.displayName)+'</td><td>'+h(r.id)+'</td><td><button class="btn btn-secondary btn-small" data-action="provider-open" data-uid="'+h(r.id)+'">View profile</button></td></tr>').join('')||'<tr><td colspan="3">No matching customers.</td></tr>')+'</tbody></table></div></div>':'')+
 (m?'<div class="section-heading"><h2>Insurance profile</h2><button class="btn btn-outline" data-action="provider-open" data-uid="'+h(m.id)+'">Refresh coverage</button></div><div class="grid-2"><div class="card card-pad"><h3>'+h(m.name)+'</h3><div class="info-rows">'+row('Customer number',m.id)+row('Coverage status',m.policy?.status||'No policy')+row('Policy requested',date(m.policy?.createdAt))+row('Last policy update',date(m.policy?.updatedAt))+'</div><button class="btn btn-secondary" data-action="provider-copy">Copy customer number</button></div><div class="card card-pad"><h3>'+h(m.plan?.name||m.policy?.plan||'No plan')+'</h3><div class="info-rows">'+row('Coverage',m.plan?m.plan.coverage+'%':'Not recorded')+row('Deductible',cash(m.plan?.deductible))+row('Description',m.plan?.description||'Not recorded')+'</div></div></div>'+(s.profile?.role==='provider'&&m.policy?.status==='active'?'<button class="btn btn-primary" style="margin-top:16px" data-action="provider-claim">Submit claim for this customer</button>':''):'');
}
