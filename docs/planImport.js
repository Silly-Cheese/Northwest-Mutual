import {collection,doc,getDocsFromServer,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js';
const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const normalize=s=>s.trim().normalize('NFKC').toLowerCase();
export function parseCSV(source){
 const rows=[];let row=[],field='',quoted=false,closed=false;
 source=source.replace(/^\uFEFF/,'');
 for(let i=0;i<source.length;i++){
  const c=source[i];
  if(quoted){if(c==='"'){if(source[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}else field+=c;continue;}
  if(closed&&c!==','&&c!=='\n'&&c!=='\r')throw Error('Unexpected characters after quoted CSV field.');
  if(c==='"'){if(field)throw Error('Unexpected quote in CSV field.');quoted=true;continue;}
  if(c===','){row.push(field);field='';closed=false;continue;}
  if(c==='\n'||c==='\r'){if(c==='\r'&&source[i+1]==='\n')i++;row.push(field);if(row.some(x=>x.trim()))rows.push(row);row=[];field='';closed=false;continue;}
  field+=c;
 }
 if(quoted)throw Error('Unclosed quoted CSV field.');
 row.push(field);if(row.some(x=>x.trim()))rows.push(row);return rows;
}
export function validatePlans(source,existing=[]){
 if(source.length>500000)throw Error('CSV exceeds 500 KB.');
 const [header,...rows]=parseCSV(source);
 if(!header||!rows.length)throw Error('Provide a header and at least one plan.');
 if(rows.length>200)throw Error('Import up to 200 plans per batch.');
 const keys=header.map(x=>x.trim().toLowerCase()),required=['name','price','coverage','deductible'];
 if(new Set(keys).size!==keys.length||required.some(k=>!keys.includes(k))||keys.some(k=>![...required,'description','active'].includes(k)))throw Error('Use the template headers: name, price, coverage, deductible, description, active.');
 const seen=new Set(existing.map(p=>normalize(p.name||'')));
 return rows.map((cells,i)=>{
  const error=[];const v=k=>String(cells[keys.indexOf(k)]??'').trim();
  const name=v('name'),description=v('description'),price=Number(v('price')),coverage=Number(v('coverage')),deductible=Number(v('deductible')),raw=v('active').toLowerCase();
  if(cells.length!==keys.length)error.push('Wrong number of columns');
  if(!name||name.length>70)error.push('Name must be 1–70 characters');
  if(description.length>400)error.push('Description exceeds 400 characters');
  for(const k of ['price','deductible'])if(!/^\d+(\.\d{1,2})?$/.test(v(k))||Number(v(k))>1000000)error.push(k+' must be 0–1000000 with up to two decimals');
  if(!/^\d+$/.test(v('coverage'))||coverage>100)error.push('Coverage must be an integer 0–100');
  if(!['','true','false','1','0','yes','no'].includes(raw))error.push('Active must be true or false');
  const key=normalize(name);if(seen.has(key))error.push('Duplicate plan name');
  if(!error.length)seen.add(key);
  return {row:i+2,plan:{name,description,price,coverage,deductible,active:!['false','0','no'].includes(raw)},error};
 });
}
export function renderPlanImport(s){
 if(!s.owner)return '';
 const rows=s.planImportRows||[],valid=rows.filter(r=>!r.error.length);
 return '<section class="card card-pad" style="margin-top:20px"><span class="eyebrow">BULK OPERATIONS</span><h3>Import insurance plans (CSV)</h3><p class="muted">Upload or paste up to 200 new plans. Preview validation before publishing. Existing plans are never overwritten.</p><a class="btn btn-outline btn-small" href="insurance-plans-template.csv" download>Download CSV template</a><form data-form="plan-import-preview" style="margin-top:12px"><div class="field"><label class="label">CSV file<input class="input" name="file" type="file" accept=".csv,text/csv"></label></div><div class="field"><label class="label">Or paste/edit CSV<textarea class="input area" name="source" rows="5" maxlength="500000">'+h(s.planImportSource||'')+'</textarea></label></div><button class="btn btn-secondary">Validate & preview</button></form>'+
 (rows.length?'<div class="section-heading"><h3>'+valid.length+' ready · '+(rows.length-valid.length)+' invalid</h3></div><div class="table-wrap"><table><thead><tr><th>Row</th><th>Plan</th><th>Premium</th><th>Coverage</th><th>Deductible</th><th>Status</th><th>Validation</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+r.row+'</td><td>'+h(r.plan.name)+'</td><td>'+h(r.plan.price)+'</td><td>'+h(r.plan.coverage)+'%</td><td>'+h(r.plan.deductible)+'</td><td>'+(r.plan.active?'Active':'Retired')+'</td><td>'+h(r.error.join('; ')||'Ready')+'</td></tr>').join('')+'</tbody></table></div><form data-form="plan-import-publish" style="margin-top:14px"><label><input type="checkbox" name="confirm" required> Confirm creation of all '+valid.length+' valid plans; invalid rows will be skipped.</label><div style="margin-top:10px"><button class="btn btn-primary" '+(!valid.length?'disabled':'')+'>Import valid plans</button></div></form>':'')+'</section>';
}
export async function publishPlans(db,s){
 if(!s.owner||!s.planImportSource)throw Error('Owner access and validated CSV required.');
 const existing=(await getDocsFromServer(collection(db,'plans'))).docs.map(d=>d.data());
 const rows=validatePlans(s.planImportSource,existing).filter(r=>!r.error.length);
 if(!rows.length)throw Error('No new valid plans remain. Revalidate the CSV.');
 const refs=await Promise.all(rows.map(async r=>{const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(normalize(r.plan.name)));return doc(db,'plans','csv-'+Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join(''));}));
 await runTransaction(db,async tx=>{
  const snaps=await Promise.all(refs.map(ref=>tx.get(ref)));
  if(snaps.some(x=>x.exists()))throw Error('A plan was imported concurrently. Revalidate before retrying.');
  rows.forEach((r,i)=>tx.set(refs[i],{...r.plan,createdAt:serverTimestamp(),updatedAt:serverTimestamp()}));
 });
 return rows.length;
}
