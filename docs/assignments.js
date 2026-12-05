import {collection,doc,query,where,getDocsFromServer,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js';
const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
export function assignmentPanel(s){
 if(!s.owner)return '';
 const customers=s.adminUsers.filter(u=>u.role==='customer');
 const plans=s.planCatalog.filter(p=>p.active);
 const uid=s.assignmentUid||'';
 const current=s.adminPolicies.find(p=>p.id===uid);
 const person=customers.find(u=>u.id===uid);
 const history=s.assignmentHistory||[];
 return '<div class="section-heading"><div><span class="eyebrow">OWNER OVERRIDE</span><h2>Manual plan assignment</h2><p class="muted">Assign or replace fictional medical coverage without a customer request.</p></div></div><div class="card card-pad"><form data-form="assign-select"><div class="field"><label class="label" for="assign-customer">Customer</label><select class="input" id="assign-customer" name="uid" required><option value="">Select customer</option>'+customers.map(u=>'<option value="'+h(u.id)+'" '+(u.id===uid?'selected':'')+'>'+h(u.displayName)+' — '+h(u.id)+'</option>').join('')+'</select></div><button class="btn btn-secondary">Load customer</button></form>'+
 (person?'<hr><h3>'+h(person.displayName)+'</h3><p>Current plan: <strong>'+h(s.planCatalog.find(p=>p.id===current?.plan)?.name||current?.plan||'No plan')+'</strong> · '+h(current?.status||'No coverage')+'</p><form data-form="assign-save"><input type="hidden" name="uid" value="'+h(uid)+'"><div class="field"><label class="label" for="assign-plan">New plan</label><select class="input" name="plan" id="assign-plan" required><option value="">Select active plan</option>'+plans.filter(p=>p.id!==current?.plan||current?.status!=='active').map(p=>'<option value="'+h(p.id)+'">'+h(p.name)+' — '+h(p.coverage)+'% coverage</option>').join('')+'</select></div><div class="field"><label class="label" for="assign-reason">Reason for assignment (required)</label><textarea class="input area" id="assign-reason" name="reason" rows="3" maxlength="500" required placeholder="Explain the fictional coverage decision"></textarea></div><p class="muted small">The new policy becomes active immediately. The prior plan is retained in the audit history. Any pending plan change request is closed.</p><label><input type="checkbox" name="confirm" required> I authorize this replacement.</label><div style="margin-top:12px"><button class="btn btn-primary">Assign plan</button></div></form><h3 style="margin-top:24px">Assignment history</h3>'+ (history.length?history.map(a=>'<div class="info-row"><div><strong>'+h(a.fromPlanName||'No plan')+' → '+h(a.toPlanName)+'</strong><p>'+h(a.reason)+'</p><small>'+h(a.createdAt?.toDate?.().toLocaleString()||'')+' · '+h(a.actorName)+'</small></div></div>').join(''):'<p class="muted">No manual assignments recorded.</p>'):'')+'</div>';
}
export async function assignmentHistory(db,uid){
 const r=await getDocsFromServer(query(collection(db,'policyAssignments'),where('customerUid','==',uid)));
 return r.docs.map(d=>d.data()).sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
}
export async function assignPolicy(db,s,data){
 if(!s.owner)throw Error('Owner access required.');
 const uid=String(data.get('uid')||''), planId=String(data.get('plan')||''),reason=String(data.get('reason')||'').trim();
 if(!uid||uid.includes('/')||!planId||planId.includes('/')||!reason||reason.length>500||!data.get('confirm'))throw Error('Select a customer and plan, enter a reason and confirm.');
 const user=doc(db,'users',uid),policy=doc(db,'policies',uid),plan=doc(db,'plans',planId),change=doc(db,'planChangeRequests',uid),audit=doc(collection(db,'policyAssignments'));
 await runTransaction(db,async tx=>{
  const [u,p,n,c]=await Promise.all([tx.get(user),tx.get(policy),tx.get(plan),tx.get(change)]);
  if(!u.exists()||u.data().role!=='customer')throw Error('Customer account not found.');
  if(!n.exists()||!n.data().active)throw Error('Select an active plan.');
  const old=p.exists()?p.data():null;
  if(old?.plan===planId&&old.status==='active')throw Error('This plan is already active.');
  const oldPlan=old?.plan?await tx.get(doc(db,'plans',old.plan)):null;
  const expected=s.adminPolicies.find(x=>x.id===uid);
  if((expected?.plan||null)!==(old?.plan||null)||(expected?.status||null)!==(old?.status||null))throw Error('Policy changed. Refresh the Owner Desk and try again.');
  tx.set(policy,{uid,plan:planId,status:'active',createdAt:old?.createdAt||serverTimestamp(),updatedAt:serverTimestamp()});
  tx.set(audit,{customerUid:uid,fromPlan:old?.plan||null,fromPlanName:oldPlan?.exists()?oldPlan.data().name:old?.plan||null,fromStatus:old?.status||null,toPlan:planId,toPlanName:n.data().name,reason,actorUid:s.user.uid,actorName:s.profile?.displayName||'Owner',createdAt:serverTimestamp()});
  if(c.exists()&&c.data().status==='pending')tx.update(change,{status:'denied',decisionNote:'Superseded by manual owner assignment.',reviewedBy:s.user.uid,reviewedAt:serverTimestamp(),updatedAt:serverTimestamp()});
 });
}
