import {collection,doc,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js';
const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
export function managedCustomerPanel(s){
 if(!s.owner)return '';
 return '<div class="section-heading"><div><span class="eyebrow">CUSTOMER REGISTRATION</span><h2>Create customer record</h2><p class="muted">Register fictional customers without creating a login, email or password.</p></div></div><div class="card card-pad"><form data-form="managed-create"><div class="field"><label class="label" for="managed-name">Full customer name</label><input class="input" id="managed-name" name="name" required maxlength="80" placeholder="Fictional customer name"></div><div class="field"><label class="label" for="managed-plan">Initial insurance plan</label><select class="input" name="plan" id="managed-plan"><option value="">No plan yet</option>'+s.planCatalog.filter(p=>p.active).map(p=>'<option value="'+h(p.id)+'">'+h(p.name)+' — '+h(p.coverage)+'% coverage</option>').join('')+'</select></div><div class="field"><label class="label" for="managed-reason">Assignment reason (required if assigning coverage)</label><textarea class="input area" name="reason" id="managed-reason" maxlength="500" rows="3"></textarea></div><p class="muted small">A unique customer number is generated automatically. Selected coverage becomes active immediately. No Firebase Authentication account is created.</p><button class="btn btn-primary" type="submit">Create customer</button></form></div>';
}
export async function createManagedCustomer(db,s,data){
 if(!s.owner)throw Error('Owner access required.');
 const name=String(data.get('name')||'').trim(),planId=String(data.get('plan')||''),reason=String(data.get('reason')||'').trim();
 if(!name||name.length>80)throw Error('Enter a customer name up to 80 characters.');
 if(planId.includes('/')||reason.length>500||(planId&&!reason))throw Error('Enter a valid plan and assignment reason.');
 const uid='RP-'+doc(collection(db,'users')).id;
 const user=doc(db,'users',uid),directory=doc(db,'providerDirectory',uid),policy=doc(db,'policies',uid),audit=doc(collection(db,'policyAssignments'));
 await runTransaction(db,async tx=>{
  const existing=await tx.get(user);
  if(existing.exists())throw Error('Customer number already exists. Try again.');
  const plan=planId?await tx.get(doc(db,'plans',planId)):null;
  if(planId&&(!plan.exists()||plan.data().active!==true))throw Error('Select an active plan.');
  tx.set(user,{uid,displayName:name,role:'customer',accountType:'managed',createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
  tx.set(directory,{displayName:name});
  if(planId){
   tx.set(policy,{uid,plan:planId,status:'active',createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
   tx.set(audit,{customerUid:uid,fromPlan:null,fromPlanName:null,fromStatus:null,toPlan:planId,toPlanName:plan.data().name,reason,actorUid:s.user.uid,actorName:s.profile?.displayName||'Owner',createdAt:serverTimestamp()});
  }
 });
 return uid;
}
