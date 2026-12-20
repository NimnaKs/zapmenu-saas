/* V6 Business Suite: select owned and explicitly assigned workspaces. */
const STAFF_ROLES={manager:'Manager',editor:'Menu editor',viewer:'Viewer'};
let workspaceRows=[],workspaceSelected=null,workspaceActor=null,workspaceRoot=null,workspaceRole='owner',workspaceInvites=[],workspaceAssignments=[];
function resetBusinessWorkspace(){workspaceRows=[];workspaceSelected=null;workspaceActor=null;workspaceRoot=null;workspaceRole='owner';workspaceInvites=[];workspaceAssignments=[]}
function normalizeWorkspaceRow(row){return row?{...row,suspended:!!row.suspended||!!row.group_suspended}:null}
function ownerWorkspace(){return workspaceRole==='owner'}
function canEditWorkspace(){return workspaceRole==='owner'||workspaceRole==='manager'||workspaceRole==='editor'}
function canPublishWorkspace(){return workspaceRole==='owner'||workspaceRole==='manager'}
function workspaceFrozen(){return !!ownerRest?.suspended||(workspaceRole==='owner'&&!!ownerRest?.branch_of&&effectivePlan()!=='business')}
function canUseBusiness(){return ownerWorkspace()&&workspaceRoot&&!workspaceRoot.suspended&&effectivePlan()==='business'}
function billingRestaurantId(){return ownerRest?.branch_of||ownerRest?.id}
function staffRoutes(role){return role==='owner'?null:role==='manager'?['admin','business','items','categories','import','smart','qr','settings','preview']:role==='editor'?['admin','business','items','categories','import','smart','qr','preview']:['admin','business','qr','preview']}
async function loadBusinessOwner(){
 if(workspaceActor!==user.id){resetBusinessWorkspace();workspaceActor=user.id}
 const [owned,assigned,pending]=await Promise.all([
 sb.from(restaurantTable).select(cols).eq('owner_id',user.id).order('created_at',{ascending:true}),
 sb.from('menutap_staff').select('id,restaurant_id,email,user_id,role').eq('user_id',user.id),
 sb.from('menutap_staff').select('id,restaurant_id,email,user_id,role,created_at').is('user_id',null)
 ]);
 for(const x of [owned,assigned,pending])if(x.error)throw x.error;
 const ownedRows=(owned.data||[]).map(normalizeWorkspaceRow);workspaceRoot=ownedRows.find(x=>!x.branch_of)||null;workspaceAssignments=assigned.data||[];
 workspaceInvites=(pending.data||[]).filter(x=>x.email===(user.email||'').toLowerCase());
 const active=[];await Promise.all(workspaceAssignments.map(async m=>{const {data:role,error}=await sb.rpc('menutap_my_staff_role',{p_id:m.restaurant_id});if(error)throw error;if(role)active.push({...m,role})}));
 let staffRows=[];if(active.length){const {data:rows,error}=await sb.from(restaurantTable).select(cols).in('id',active.map(m=>m.restaurant_id));if(error)throw error;staffRows=(rows||[]).filter(r=>!ownedRows.some(x=>x.id===r.id)).map(r=>({...normalizeWorkspaceRow(r),workspaceRole:active.find(m=>m.restaurant_id===r.id).role}))}
 workspaceRows=[...ownedRows.map(r=>({...r,workspaceRole:'owner'})),...staffRows];
 const selected=workspaceRows.find(x=>x.id===workspaceSelected)||workspaceRows.find(x=>x.id===workspaceRoot?.id)||workspaceRows[0]||null;
 ownerRest=selected?normalizeWorkspaceRow(selected):null;workspaceRole=selected?.workspaceRole||'owner';workspaceSelected=selected?.id||null;
 if(ownerRest){if(ownerWorkspace())await loadSubscription(billingRestaurantId());else subscription={plan:'business',expires_at:null};}else subscription=null;
 return ownerRest
}
function switchWorkspace(id,route='admin'){if(!workspaceRows.some(x=>x.id===id))return;workspaceSelected=id;go('#'+route)}
function businessLobby(){
 app.innerHTML='<div class="container"><header class="topnav">'+brand+'<button class="btn secondary small" onclick="logout()">Sign out</button></header><main class="panel" style="margin:30px auto;max-width:760px"><h1>Your restaurant workspaces</h1><p>You can accept invitations sent to your verified account or create your own restaurant.</p><div id="businessLobbyBody"></div><div class="actions" style="margin-top:20px"><a class="btn secondary" href="#newrestaurant">Create my own restaurant</a></div></main></div>';
 $('#businessLobbyBody').innerHTML=invitationMarkup()
}
function invitationMarkup(){
 let html='<section class="business-invites"><h2>Staff invitations</h2>';
 html+=workspaceInvites.length?workspaceInvites.map(m=>'<div class="business-invite"><div><b>'+esc(STAFF_ROLES[m.role]||m.role)+'</b><p class="hint">Invitation to '+esc(m.email)+' · Location '+esc(m.restaurant_id.slice(0,8))+'</p></div><button class="btn small" onclick="acceptStaff(\''+m.id+'\')">Accept</button></div>').join(''):'<p class="hint">No pending invitations for your verified email.</p>';
 if(workspaceAssignments.length&&!workspaceRows.some(r=>r.workspaceRole!=='owner'))html+='<p class="hint">Your existing staff assignments are currently inactive. The owner may need to restore the Business subscription or location.</p>';
 return html+'</section>'
}
async function acceptStaff(id){
 if(!user||busy||!workspaceInvites.some(x=>x.id===id))return;const row=workspaceInvites.find(x=>x.id===id);
 try{const {data:result,error}=await sb.from('menutap_staff').update({user_id:user.id}).eq('id',id).is('user_id',null).select('id').maybeSingle();if(error)throw error;if(!result)throw new Error('Invitation is no longer available');workspaceSelected=row.restaurant_id;toast('Staff invitation accepted');go('#business')}catch(e){toast(e.message||'Unable to accept invitation')}
}
function businessScreen(){
 const owned=workspaceRows.filter(r=>r.workspaceRole==='owner'),allowed=canUseBusiness(),selected=ownerRest;
 $('#content').innerHTML=heading('Restaurant Business Suite','Manage locations, staff access and business-wide activity.')+
 '<div class="business-hero panel"><div><h2>'+esc(workspaceRoot?.menu?.restaurant?.name||'Your workspaces')+'</h2><p>'+owned.length+' owned location'+(owned.length===1?'':'s')+' · '+workspaceRows.filter(r=>r.workspaceRole!=='owner').length+' staff workspace(s)</p></div>'+(workspaceRoot?(allowed?'<button class="btn" onclick="createBranch()">Add branch</button>':'<a class="btn" href="/pricing">Upgrade to Advanced (7-day trial)</a>'):'<a class="btn secondary" href="#newrestaurant">Create own restaurant</a>')+'</div>'+
 (workspaceRoot&&!allowed?'<div class="menu-banner business-notice">An active Advanced subscription is required to add branches or invite staff. <a href="/pricing" style="font-weight:700;text-decoration:underline">Start your 7-day free trial →</a></div>':'')+
 '<section class="panel business-locations"><div class="heading"><div><h2>Your locations</h2><p>Each location has its own menu, prices, publishing status and permanent QR link.</p></div></div><div class="business-location-grid">'+workspaceRows.map(r=>'<article class="business-location '+(r.id===selected?.id?'selected':'')+'"><div class="business-location-head"><span class="status '+(r.suspended||!r.published?'off':'')+'">'+(r.suspended?'Suspended':r.published?'Published':'Draft')+'</span><span class="hint">'+(r.workspaceRole==='owner'?(r.branch_of?'Branch':'Primary'):(STAFF_ROLES[r.workspaceRole]||r.workspaceRole))+'</span></div><h3>'+esc(r.menu?.restaurant?.name||r.slug)+'</h3><p>'+esc(r.menu?.restaurant?.location||r.slug)+'</p><div class="actions"><button class="btn '+(r.id===selected?.id?'secondary':'')+' small" onclick="switchWorkspace(\''+r.id+'\',\'admin\')">'+(r.id===selected?.id?'Open current':'Switch workspace')+'</button><button class="btn secondary small" onclick="switchWorkspace(\''+r.id+'\',\'qr\')">QR codes</button>'+(r.workspaceRole==='owner'?'<button class="btn secondary small" onclick="switchWorkspace(\''+r.id+'\',\'business\')">Staff</button>':'')+'</div></article>').join('')+'</div></section>'+
 '<div class="business-panels"><section class="panel"><h2>Staff · '+esc(data.restaurant.name)+'</h2><p class="hint">'+(ownerWorkspace()?'Invite by email. Share the ZapMenu link with staff; they must register or sign in with that verified address and accept. No invitation email is sent automatically.':'You have '+esc(STAFF_ROLES[workspaceRole]||workspaceRole)+' access to this location.')+'</p>'+(ownerWorkspace()?'<button class="btn small" '+(!allowed||workspaceFrozen()?'disabled':'')+' onclick="inviteStaff()">Invite staff</button><div id="staffList">Loading…</div>':'<div class="business-role-note">'+esc(STAFF_ROLES[workspaceRole]||workspaceRole)+'</div>')+'<div class="role-guide"><p><b>Manager:</b> menu and restaurant settings, publish/unpublish.</p><p><b>Menu editor:</b> dishes, categories, imports and item schedules; no publishing or profile changes.</p><p><b>Viewer:</b> read-only menu preview and QR Studio.</p><p class="hint">Only the owner can manage staff, billing, feedback and business analytics.</p></div></section><section class="panel">'+invitationMarkup()+'</section></div>'+
 (workspaceRoot&&ownerWorkspace()?'<section class="panel business-analytics"><h2>Group menu activity</h2><p>Menu opens and QR-linked opens for owned locations over the last 30 UTC days.</p><div id="groupAnalytics">Loading…</div></section>':'');
 if(ownerWorkspace())loadStaff();if(workspaceRoot&&ownerWorkspace())loadGroupAnalytics()
}
function createBranch(){
 if(!canUseBusiness()||workspaceRows.filter(x=>x.workspaceRole==='owner').length>=10){toast('An active Business plan allows up to 10 locations.');return}
 const r=workspaceRoot.menu.restaurant;showModal('Create a branch','<form class="formgrid"><label>Branch name<input name="name" maxlength="60" required placeholder="e.g. Olive & Ember — Downtown"></label><label>Permanent branch slug<input name="slug" minlength="3" maxlength="64" required pattern="[a-z0-9]+(-[a-z0-9]+)*"></label><label>Location<input name="location" maxlength="90"></label><label>Country<select name="country" required>'+countryOptions(r.country||'')+'</select></label><label>Currency<select name="currency">'+currencyOptions(r.currency||'USD')+'</select></label><label class="check"><input name="copy" type="checkbox"> Copy dishes and categories from primary menu</label><p class="hint">The branch starts unpublished. Its menu, prices and QR codes are independent. Copied prices are not converted.</p><p id="branchError" class="warning-text"></p><div class="modal-actions"><button type="button" class="btn secondary" onclick="modal.close()">Cancel</button><button class="btn">Create branch</button></div></form>',async ev=>{
 ev.preventDefault();const f=new FormData(ev.target),name=String(f.get('name')||'').trim(),slug=String(f.get('slug')||'').trim(),err=$('#branchError'),button=ev.target.querySelector('button:not([type=button])');if(!name||!profileSlugValid(slug)){err.textContent='Choose a valid branch name and slug.';return}
 if(busy||!canUseBusiness())return;setBusy(true);try{const base=normalizeGlobal(workspaceRoot.menu),menu={restaurant:{...base.restaurant,name,location:String(f.get('location')||'').trim(),country:f.get('country'),currency:f.get('currency'),translations:{},engagement:null},categories:f.has('copy')?base.categories:['Mains','Drinks'],categoryTranslations:f.has('copy')?base.categoryTranslations:[],items:f.has('copy')?base.items:[],visits:0,setup:{version:1,brandReviewed:false,qrReady:false}};
 const {data:row,error}=await sb.from(restaurantTable).insert({branch_of:workspaceRoot.id,slug,menu}).select(cols).single();if(error)throw error;workspaceSelected=row.id;modal.close();toast('Branch created');go('#setup')}catch(e){err.textContent=e.code==='23505'?'That menu slug is already taken.':e.message||'Unable to create branch'}finally{setBusy(false);button.disabled=false}});
 const form=modal.querySelector('form');form.elements.name.oninput=()=>{if(!form.elements.slug.dataset.edited)form.elements.slug.value=makeRestaurantSlug(form.elements.name.value)};form.elements.slug.oninput=()=>form.elements.slug.dataset.edited='yes'
}
async function loadStaff(){
 if(!ownerWorkspace()||!ownerRest)return;const rid=ownerRest.id,el=$('#staffList');if(!el)return;
 const {data:members,error}=await sb.from('menutap_staff').select('id,email,role,user_id,created_at').eq('restaurant_id',rid).order('created_at',{ascending:false});
 if(location.hash!=='#business'||ownerRest?.id!==rid)return;if(error){el.textContent=error.message;return}
 el.innerHTML=members.length?'<div class="billing-table"><table><thead><tr><th>Email</th><th>Role</th><th>Status</th><th>Action</th></tr></thead><tbody>'+members.map(m=>'<tr><td>'+esc(m.email)+'</td><td>'+esc(STAFF_ROLES[m.role])+'</td><td><span class="status '+(!m.user_id?'off':'')+'">'+(m.user_id?'Accepted':'Pending')+'</span></td><td><button class="iconbtn" '+(!canUseBusiness()||workspaceFrozen()?'disabled':'')+' onclick="changeStaffRole(\''+m.id+'\',\''+m.role+'\')">Role</button> <button class="iconbtn" onclick="revokeStaff(\''+m.id+'\')">Revoke</button></td></tr>').join('')+'</tbody></table></div>':'<p class="empty">No staff yet.</p>'
}
function roleOptions(role){return Object.entries(STAFF_ROLES).map(([k,label])=>'<option value="'+k+'" '+(k===role?'selected':'')+'>'+label+'</option>').join('')}
function inviteStaff(){
 if(!canUseBusiness()||workspaceFrozen())return;
 showModal('Invite staff to '+esc(data.restaurant.name),'<form class="formgrid"><label>Staff email<input name="email" type="email" required maxlength="254"></label><label>Role<select name="role">'+roleOptions('editor')+'</select></label><p class="hint">They must use this exact verified email. Share the site link with them manually.</p><p id="staffError" class="warning-text"></p><div class="modal-actions"><button type="button" class="btn secondary" onclick="modal.close()">Cancel</button><button class="btn">Create invitation</button></div></form>',async ev=>{ev.preventDefault();const f=new FormData(ev.target),email=String(f.get('email')||'').trim().toLowerCase();if(email===user.email?.toLowerCase()){$('#staffError').textContent='You already own this workspace.';return}const btn=ev.target.querySelector('button:not([type=button])');btn.disabled=true;try{const {error}=await sb.from('menutap_staff').insert({restaurant_id:ownerRest.id,email,role:f.get('role')});if(error)throw error;modal.close();toast('Invitation created. Share the ZapMenu link manually.');loadStaff()}catch(e){$('#staffError').textContent=e.code==='23505'?'That email already has an invitation or membership.':e.message}finally{btn.disabled=false}})
}
function changeStaffRole(id,role){
 if(!canUseBusiness()||workspaceFrozen())return;showModal('Change staff role','<form class="formgrid"><label>Role<select name="role">'+roleOptions(role)+'</select></label><p class="hint">The new permissions apply on the next database request.</p><div class="modal-actions"><button class="btn secondary" type="button" onclick="modal.close()">Cancel</button><button class="btn">Save role</button></div></form>',async e=>{e.preventDefault();const {data:row,error}=await sb.from('menutap_staff').update({role:new FormData(e.target).get('role')}).eq('id',id).eq('restaurant_id',ownerRest.id).select('id').maybeSingle();if(error||!row){toast(error?.message||'Update denied');return}modal.close();toast('Role updated');loadStaff()})
}
async function revokeStaff(id){if(!ownerWorkspace()||!confirm('Revoke this invitation or staff access immediately?'))return;const {data:row,error}=await sb.from('menutap_staff').delete().eq('id',id).eq('restaurant_id',ownerRest.id).select('id').maybeSingle();if(error||!row){toast(error?.message||'Unable to revoke');return}toast('Access revoked');loadStaff()}
async function loadGroupAnalytics(){
 const el=$('#groupAnalytics');if(!el)return;const rid=ownerRest.id;
 if(!isPaid()){el.innerHTML='<p style="margin-bottom:12px">Group analytics requires an active Pro or Advanced plan.</p><a class="btn small" href="/pricing">Start 7-day free trial</a>';return}
 try{const owned=workspaceRows.filter(r=>r.workspaceRole==='owner'),rows=await Promise.all(owned.map(async r=>{const {data:points,error}=await sb.rpc('menutap_view_summary',{p_slug:r.slug});if(error)throw error;return {r,opens:(points||[]).reduce((n,x)=>n+Number(x.opens),0),qr:(points||[]).reduce((n,x)=>n+Number(x.qr_opens),0)}}));if(location.hash!=='#business'||ownerRest?.id!==rid)return;
 el.innerHTML='<div class="metrics"><div class="metric"><label>Total menu opens</label><strong>'+rows.reduce((n,x)=>n+x.opens,0)+'</strong></div><div class="metric"><label>QR-linked opens</label><strong>'+rows.reduce((n,x)=>n+x.qr,0)+'</strong></div></div><div class="billing-table"><table><thead><tr><th>Location</th><th>Menu opens</th><th>QR-linked</th></tr></thead><tbody>'+rows.map(x=>'<tr><td>'+esc(x.r.menu?.restaurant?.name||x.r.slug)+'</td><td>'+x.opens+'</td><td>'+x.qr+'</td></tr>').join('')+'</tbody></table></div><p class="hint">Counts are menu opens, not unique guests or verified scans.</p>';
 }catch(e){el.textContent=e.message||'Unable to load group activity'}
}
function staffDashboard(){
 $('#content').innerHTML=heading('Welcome, '+esc(data.restaurant.name),'Your assigned restaurant workspace.')+'<div class="panel"><h2>'+esc(ownerWorkspace()?'Read-only location':STAFF_ROLES[workspaceRole]||workspaceRole)+' access</h2><p>'+data.items.length+' menu items · '+data.categories.length+' categories</p><div class="actions" style="margin-top:15px"><a class="btn" href="#business">Switch workspace</a>'+(canEditWorkspace()&&!workspaceFrozen()?'<a class="btn secondary" href="#items">Manage dishes</a>':'')+'<a class="btn secondary" href="#preview">Preview menu</a><a class="btn secondary" href="#qr">QR Studio</a></div></div>'
}
