import {doc,collection,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js';
const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
export function removalPanel(s){
 if(!s.owner||!s.removeUid)return '';
 const u=s.adminUsers.find(x=>x.id===s.removeUid);if(!u)return '';
 return '<section class="card card-pad" style="margin:18px 0"><h3>Remove account</h3><p><strong>'+h(u.displayName)+'</strong> · '+h(u.id)+'</p><p class="muted">This removes the account from active operations, blocks portal data access, cancels coverage and retains historical claims. Registered Firebase Authentication credentials must be deleted separately in Firebase Console.</p><form data-form="remove-account"><input type="hidden" name="uid" value="'+h(u.id)+'"><div class="field"><label class="label">Reason<input class="input" name="reason" required maxlength="240"></label></div><div class="field"><label class="label">Type REMOVE to confirm<input class="input" name="confirm" required pattern="REMOVE" autocomplete="off"></label></div><button class="btn btn-danger" type="submit">Remove account</button> <button class="btn btn-outline" type="button" data-action="remove-cancel">Cancel</button></form></section>';
}
export async function removeAccount(db,s,data){
 if(!s.owner)throw Error('Owner access required.');
 const uid=String(data.get('uid')||''),reason=String(data.get('reason')||'').trim();
 if(!uid||uid.includes('/')||uid===s.user.uid||!reason||reason.length>240||data.get('confirm')!=='REMOVE')throw Error('Select an account, enter a reason and type REMOVE.');
 await runTransaction(db,async tx=>{
  const user=doc(db,'users',uid),policy=doc(db,'policies',uid),change=doc(db,'planChangeRequests',uid),blocked=doc(db,'removedAccounts',uid);
  const [u,p,c,b]=await Promise.all([tx.get(user),tx.get(policy),tx.get(change),tx.get(blocked)]);
  if(!u.exists()||b.exists()||!['customer','staff','provider'].includes(u.data().role))throw Error('Account is unavailable or protected.');
  // Keep the profile for historical display; rules deny removed users access.
  tx.set(blocked,{uid,displayName:u.data().displayName||'',role:u.data().role,reason,removedBy:s.user.uid,removedAt:serverTimestamp()});
  tx.delete(doc(db,'providerDirectory',uid));
  if(p.exists())tx.update(policy,{status:'cancelled',updatedAt:serverTimestamp()});
  if(c.exists()&&c.data().status==='pending')tx.update(change,{status:'denied',decisionNote:'Account removed.',reviewedBy:s.user.uid,reviewedAt:serverTimestamp(),updatedAt:serverTimestamp()});
  // Managed customers have no authentication account and can be removed entirely from users.
  if(u.data().accountType==='managed'&&uid.startsWith('RP-'))tx.delete(user);
 });
}
