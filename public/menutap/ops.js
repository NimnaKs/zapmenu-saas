/* V4: manual checkout intent, exports and admin-only operations. */
function requestUpgrade(plan){
 if(!ownerRest||busy||ownerRest.suspended||!['pro','business'].includes(plan))return;
 const v=PLANS[plan],renewal=effectivePlan()===plan;
 showModal(renewal?'Request plan renewal':'Review your plan',
 '<div class="checkout-summary"><div><h2>'+esc(v.name)+'</h2><p>'+esc(v.description)+'</p></div><div class="billing-price">'+usd(v.price)+'<small>/mo</small></div></div><form class="formgrid"><div class="menu-banner">Manual payment · no automatic charge</div><p>Submit your request for administrator review. Payment instructions and activation are arranged separately. No card details are collected by MenuTap.</p><label class="check"><input type="checkbox" required> I understand this request does not activate my plan or charge me.</label><div class="modal-actions"><button type="button" class="btn secondary" onclick="modal.close()">Cancel</button><button class="btn">Submit '+(renewal?'renewal':'request')+'</button></div></form>',async e=>{e.preventDefault();modal.close();await submitPlanRequest(plan)});
}
function downloadJson(filename,value){
 const blob=new Blob([JSON.stringify(value,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function appendMenuExport(){
 $('#content').insertAdjacentHTML('beforeend','<section class="panel" style="margin-top:20px"><h2>Export your menu</h2><p>Download your saved menu, branding, categories and item prices as JSON. Images are referenced by URL, not included as files.</p><button class="btn secondary" onclick="exportOwnMenu()">Download menu JSON</button></section>');
}
async function exportOwnMenu(){
 if(!ownerRest||!user)return;const rid=ownerRest.id;
 try{const {data:row,error}=await sb.from(restaurantTable).select('slug,menu,published,version').eq('id',rid).eq('owner_id',user.id).single();if(error)throw error;downloadJson('menutap-'+row.slug+'-menu.json',{schema_version:1,exported_at:new Date().toISOString(),...row});toast('Menu export downloaded')}catch(e){toast(e.message||'Could not export menu')}
}
const priorPlatformShell=platformShell;
platformShell=function(){priorPlatformShell();const navEl=$('.sidenav');navEl.children[0].classList.toggle('active',location.hash==='#platform');navEl.insertAdjacentHTML('beforeend','<button class="'+(location.hash==='#operations'?'active':'')+'" onclick="go(\'#operations\')">'+icon('settings')+' Launch & operations</button>')};
function operationsScreen(){
 $('#content').innerHTML=heading('Launch & operations','Review launch readiness, database access and administrative changes.')+
 '<div class="ops-grid"><section class="panel"><h2>Database connectivity</h2><div id="opsHealth" class="muted">Checking authorized access…</div><button class="btn secondary small" onclick="loadOps()">Refresh check</button></section>'+
 '<section class="panel"><h2>Data export</h2><p>Download a sensitive snapshot of restaurants, plan records, requests, receipts, guest feedback and audit events. Store securely. Not a full database or image backup.</p><button id="exportPlatform" class="btn secondary" onclick="exportPlatform()">Export platform JSON</button><p id="exportStatus" class="hint"></p></section></div>'+
 '<section class="panel" style="margin-top:18px"><h2>Launch readiness</h2><div class="ops-list">'+
 [['Payments','Manual checkout requests enabled','Merchant account and signed webhooks needed'],['Transactional email','Confirmation and password reset UI enabled','Configure custom SMTP and redirect URLs'],['Website domain','Current public URL retained','Custom domain optional'],['Legal and privacy','Drafts pending business identity','Publish reviewed notices before public launch'],['Monitoring & recovery','In-app audit and manual read check','External uptime alerts and scheduled backups needed']].map(([label,state,next])=>'<div><div><b>'+label+'</b><p>'+state+'</p><small>'+next+'</small></div><span class="status off">Setup needed</span></div>').join('')+
 '</div><div class="actions" style="margin-top:18px"><a class="btn secondary small" href="https://supabase.com/dashboard/project/cxtnsnenrpeyqgbupysu" target="_blank" rel="noopener">Open Supabase dashboard</a></div></section>'+
 '<section class="panel" style="margin-top:18px"><h2>Recent operations</h2><p>Latest 50 server-recorded events since V4 deployment.</p><div id="opsAudit">Loading…</div></section>';
 loadOps();
}
async function loadOps(){
 if(!isPlatformAdmin||location.hash!=='#operations')return;const health=$('#opsHealth'),audit=$('#opsAudit');health.textContent='Checking…';
 try{const start=performance.now();const {data:rows,error}=await sb.from('menutap_audit_log').select('action,restaurant_id,details,created_at').order('created_at',{ascending:false}).limit(50);if(error)throw error;if(location.hash!=='#operations'||!isPlatformAdmin)return;health.innerHTML='<p><span class="status">Connected</span> · '+Math.round(performance.now()-start)+' ms</p><p class="hint">Authenticated audit query · '+esc(new Date().toLocaleString())+'</p>';audit.innerHTML=rows.length?'<div class="billing-table"><table><thead><tr><th>Time (local)</th><th>Action</th><th>Restaurant ID</th><th>Details</th></tr></thead><tbody>'+rows.map(x=>'<tr><td>'+esc(new Date(x.created_at).toLocaleString())+'</td><td>'+esc(x.action)+'</td><td>'+esc(x.restaurant_id)+'</td><td>'+esc(JSON.stringify(x.details))+'</td></tr>').join('')+'</tbody></table></div>':'<p>No operations recorded yet.</p>'}catch(e){health.textContent='Database read check failed';audit.textContent=e.message||'Unable to read operations'}
}
async function exportPlatform(){
 if(!user||!isPlatformAdmin||!confirm('Export sensitive restaurant and billing data? Keep this file private.'))return;
 const b=$('#exportPlatform'),status=$('#exportStatus');b.disabled=true;status.textContent='Preparing export…';
 try{if(!await checkAdmin())throw new Error('Access denied');const spec=[[restaurantTable,'id'],['menutap_subscriptions','restaurant_id'],['menutap_upgrade_requests','id'],['menutap_payments','id'],['menutap_audit_log','id'],['menutap_feedback','id']];const out={schema_version:1,exported_at:new Date().toISOString()};for(const [name,key] of spec)out[name]=await allPages(name,'*',q=>q.order(key));if(!user||!await checkAdmin())throw new Error('Admin session expired');downloadJson('menutap-platform-'+new Date().toISOString().slice(0,10)+'.json',out);status.textContent='Export downloaded. Keep it private.'}catch(e){status.textContent=e.message||'Export failed'}finally{b.disabled=false}
}
