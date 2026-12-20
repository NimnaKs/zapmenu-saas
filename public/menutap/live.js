const cfg=window.MENUTAP_CONFIG;
const initialAuthHash=new URLSearchParams(location.hash.slice(1)),initialAuthQuery=new URLSearchParams(location.search);
const authCallback=initialAuthHash.has('access_token')||initialAuthQuery.has('code');
const authCallbackError=initialAuthHash.has('error')||initialAuthQuery.has('error');
const sb=window.supabase.createClient(cfg.url,cfg.key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storageKey:'menutap-auth-v1'}});
const guest=window.supabase.createClient(cfg.url,cfg.key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'menutap-guest'}});
let user=null, ownerRest=null, busy=false, seq=0, authMode='login',resumeSetupOnLogin=false;
const restaurantTable='menutap_restaurants', cols='id,slug,menu,published,version,suspended,branch_of,group_suspended,owner_id,created_at';
const siteBase=()=>location.origin+location.pathname;
function validatedMenu(m){return normalizeGlobal(m)}
menuUrl=table=>siteBase()+'#menu'+(ownerRest?'/'+encodeURIComponent(ownerRest.slug):'')+(table?'?table='+encodeURIComponent(table):'');
function setBusy(v){busy=v;const main=$('.workspace');if(main)main.inert=v;const f=modal.querySelector('form');if(f) f.querySelectorAll('button,input,textarea,select').forEach(el=>el.disabled=v);if(v)app.setAttribute('aria-busy','true');else app.removeAttribute('aria-busy')}
function showError(title,message){app.innerHTML='<main class="container" style="padding-top:36px">'+brand+'<div class="panel" style="max-width:540px;margin:45px auto;text-align:center"><h1 style="font-size:30px;margin-bottom:12px">'+esc(title)+'</h1><p>'+esc(message)+'</p><div class="actions" style="justify-content:center;margin-top:20px"><button class="btn" onclick="render()">Try again</button><a class="btn secondary" href="#">Home</a></div></div></main>'}
function loading(label='Loading…'){app.innerHTML='<main class="container loading-shell"><div class="loading-card">'+brand+'<div class="loading-bar" aria-hidden="true"><span></span></div><p>'+esc(label)+'</p></div></main>'}
async function loadOwner(){return loadBusinessOwner()}
save=async()=>{
 if(busy||!ownerRest||!user||!canEditWorkspace()||workspaceFrozen())return false;
 const rid=ownerRest.id,version=ownerRest.version,snapshot=workspaceRole==="editor"?{...ownerRest.menu,items:structuredClone(data.items),categories:structuredClone(data.categories),categoryTranslations:structuredClone(data.categoryTranslations)}:structuredClone(data);
 setBusy(true);
 try{
 const {data:row,error}=await sb.from(restaurantTable).update({menu:snapshot,version:version+1}).eq('id',rid).eq('version',version).select(cols).maybeSingle();
 if(error)throw error;if(!row)throw new Error('Another session changed this menu. Your latest edit was not saved.');
 ownerRest=normalizeWorkspaceRow(row);data=validatedMenu(row.menu);return true;
 }catch(e){toast(e.message||'Unable to save changes. Try again.');try{await loadOwner();if(ownerRest)data=validatedMenu(ownerRest.menu)}catch{}if(modal.open)modal.close();render();return false}
 finally{setBusy(false)}
};
async function uploadFoodPhoto(file){
 if(!user||!ownerRest)throw new Error('Sign in first');const uid=user.id;const compressed=await compressPhoto(file);const blob=await (await fetch(compressed)).blob();const path=uid+'/'+crypto.randomUUID()+'.jpg';const {error}=await sb.storage.from('menutap-food').upload(path,blob,{contentType:'image/jpeg',upsert:false});if(error)throw error;return sb.storage.from('menutap-food').getPublicUrl(path).data.publicUrl;
}
function authScreen(mode='login',notice=''){
 authMode=mode;const signup=mode==='signup';const reset=mode==='reset';app.innerHTML='<div class="site-header"><header class="container topnav">'+brand+'<div class="actions"><a class="btn ghost small" href="/pricing">Pricing</a><a class="btn secondary small" href="#menu">View demo menu</a></div></header></div><div class="container"><main class="auth-layout"><section class="auth-visual"><div class="auth-visual-inner"><div class="auth-badge">'+brandIcon+'<span>ZapMenu · 7-day free trial</span></div><h2>Good food deserves a great menu.</h2><p>Manage dishes, prices, and table QR codes from one clean workspace—live across every guest phone in seconds.</p></div></section><section class="panel auth-panel"><div><h1>'+(reset?'Reset password':signup?'Create your account':'Welcome back')+'</h1><p class="auth-sub">'+(reset?'Enter your email and we’ll send a reset link.':signup?'Create your ZapMenu workspace—upgrade anytime with a 7-day free trial.':'Sign in to your ZapMenu workspace.')+'</p></div>'+(notice?'<div class="menu-banner" role="status">'+esc(notice)+'</div>':'')+'<form id="authForm" class="formgrid"><label>Email address<input type="email" name="email" autocomplete="email" required placeholder="you@restaurant.com"></label>'+(!reset?'<label>Password<input type="password" name="password" minlength="8" autocomplete="'+(signup?'new-password':'current-password')+'" required placeholder="At least 8 characters"></label>':'')+'<button class="btn" type="submit">'+(reset?'Send reset email':signup?'Create account':'Sign in')+'</button></form><p id="authError" role="alert" class="auth-error"></p><div class="auth-links">'+(signup?'<button class="linkbtn" onclick="go(\'#login\')">Already registered? Sign in</button>':reset?'<button class="linkbtn" onclick="go(\'#login\')">Back to sign in</button>':'<button class="linkbtn" onclick="go(\'#signup\')">Create an account</button><button class="linkbtn" onclick="go(\'#reset\')">Forgot password?</button>')+'</div></section></main></div>';
 $('#authForm').onsubmit=async e=>{e.preventDefault();const form=e.target,button=form.querySelector('button');button.disabled=true;const f=new FormData(form),email=f.get('email').trim(),password=f.get('password');$('#authError').textContent='';
 try{if(reset){const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:siteBase()});if(error)throw error;authScreen('login','If your account exists, check your email for the reset link.');return}
 const result=signup?await sb.auth.signUp({email,password,options:{emailRedirectTo:siteBase()}}):await sb.auth.signInWithPassword({email,password});
 if(result.error)throw result.error;
 if(!result.data.session){authScreen('login','Check your inbox to confirm your email address, then return here and sign in.');return}
 user=result.data.session.user;resumeSetupOnLogin=true;go('#admin');
 }catch(err){$('#authError').textContent=err.message||'Unable to complete request.'}finally{button.disabled=false}};
}
function recoveryScreen(){app.innerHTML='<main class="container" style="padding-top:30px">'+brand+'<section class="panel auth-panel" style="margin:40px auto;max-width:480px"><h1>Choose a new password</h1><form id="recoveryForm" class="formgrid"><label>New password<input name="password" type="password" minlength="8" autocomplete="new-password" required></label><button class="btn">Save password</button></form><p id="authError" role="alert"></p></section></main>';$('#recoveryForm').onsubmit=async e=>{e.preventDefault();const {error}=await sb.auth.updateUser({password:new FormData(e.target).get('password')});if(error)$('#authError').textContent=error.message;else{recovering=false;go('#admin');toast('Password updated')}}}
function onboarding(){setupInitial()}
async function logout(){const {error}=await sb.auth.signOut();if(error){toast(error.message);return}user=null;ownerRest=null;subscription=null;isPlatformAdmin=false;resumeSetupOnLogin=false;resetBusinessWorkspace();go('#login')}
async function togglePublish(){if(busy||!ownerRest||!canPublishWorkspace()||workspaceFrozen())return;const next=!ownerRest.published;if(next&&!data.items.length){toast('Add at least one menu item before publishing.');return}if(!next&&!confirm('Unpublish your menu? Existing QR links will temporarily stop displaying it.'))return;setBusy(true);try{const {data:row,error}=await sb.from(restaurantTable).update({published:next,version:ownerRest.version+1}).eq('id',ownerRest.id).eq('version',ownerRest.version).select(cols).maybeSingle();if(error)throw error;if(!row)throw new Error('Menu changed elsewhere. Reload and try again.');ownerRest=normalizeWorkspaceRow(row);toast(next?'Menu published. Your QR links are live.':'Menu unpublished.');}catch(e){toast(e.message)}finally{setBusy(false);render()}}
const originalAdmin=admin;
admin=function(route){
 originalAdmin(route);
 const side=$('.sidebar-foot'), header=$('.workspace-top .actions');
 side.innerHTML='<span class="status '+(ownerRest.published?'':'off')+'">'+(ownerRest.published?'Published':'Draft')+'</span>'+(!isPaid()?'<a class="btn small" href="/pricing">Start 7-day trial</a>':'<a class="btn secondary small" href="/account">Manage billing</a>')+'<button class="btn secondary small" onclick="logout()">Sign out</button>';
 header.innerHTML='<label class="workspace-picker"><span>Location</span><select id="workspacePicker" aria-label="Switch restaurant workspace">'+workspaceRows.map(r=>'<option value="'+r.id+'" '+(r.id===ownerRest.id?'selected':'')+'>'+esc(r.menu?.restaurant?.name||r.slug)+' · '+(r.workspaceRole==='owner'?(r.branch_of?'Branch':'Owner'):STAFF_ROLES[r.workspaceRole])+'</option>').join('')+'</select></label>'+
 (canPublishWorkspace()&&!workspaceFrozen()?'<button class="btn small" onclick="togglePublish()">'+(ownerRest.published?'Unpublish menu':'Publish menu')+'</button>':'')+'<a class="btn secondary small" href="#preview">'+icon('eye')+' Preview</a><button class="btn secondary small" onclick="logout()">Sign out</button>';
 $('#workspacePicker').onchange=e=>switchWorkspace(e.target.value);
 if(isPlatformAdmin)header.insertAdjacentHTML('afterbegin','<a class="btn secondary small" href="#platform">Platform admin</a>');
 const allowed=workspaceFrozen()?['admin','business','qr','billing']:staffRoutes(workspaceRole);
 if(allowed)document.querySelectorAll('.sidenav button').forEach((el,i)=>{if(!allowed.includes(nav[i][2]))el.hidden=true});
 if(workspaceFrozen())$('#content').insertAdjacentHTML('afterbegin','<div class="menu-banner business-notice">'+(ownerRest.suspended?'Restaurant suspended. Public menu access and edits are disabled.':'Business subscription inactive. Published menu remains live; editing this branch is paused.')+'</div>');
 if(!ownerWorkspace()||workspaceFrozen())return;
 if(route==='settings')appendMenuExport();appendSetupReturn(route);
 if(route==='admin'){const content=$('#content');const block=document.createElement('div');block.className='panel';block.style.marginBottom='18px';block.innerHTML='<div class="heading" style="margin:0"><div><h2>Your digital menu</h2><p>'+esc(ownerRest.published?'Visible to customers':'Draft — publish when ready')+'</p><p class="hint">'+esc(menuUrl(''))+'</p></div><a class="btn secondary small" href="#qr">Get QR code</a></div>';content.insertBefore(block,content.children[1]||null);setupDashboardBanner();if(!isPaid()){content.insertAdjacentHTML('afterbegin','<section class="panel upgrade-cta-banner"><div><span class="badge-lime">7-day free trial</span><h2>Unlock unlimited dishes, 4 themes &amp; analytics</h2><p>Upgrade to ZapMenu Pro or Advanced in seconds—try free for 7 days, cancel anytime.</p></div><div class="actions"><a class="btn light" href="/pricing">Start 7-day free trial</a></div></section>')}content.insertAdjacentHTML('beforeend','<div class="panel" style="margin-top:18px"><div class="heading" style="margin:0"><div><h2>'+planName(effectivePlan())+' plan</h2><p>'+esc(planStatus(subscription))+'</p></div><div class="actions"><a href="/pricing" class="btn small">'+(isPaid()?'Change plan':'Start 7-day trial')+'</a><a href="/account" class="btn secondary small">Billing portal</a><a href="#analytics" class="btn secondary small">Analytics</a></div></div></div>')}
};
let recovering=false;
render=async function(){
 clearTimeout(publicSmartTimer);clearTimeout(smartAdminTimer);if(guestEngage){guestEngage=null;if(modal.open)modal.close()}const token=++seq,h=location.hash.slice(1);if(!h.startsWith('menu/'))lastViewEvent='';if(recovering){recoveryScreen();return}if(h==='platform'||h==='operations'){await platformScreen();return}
 if(h==='login'||h==='signup'||h==='reset'){if(user&&!ownerRest&&h!=='reset'){go('#admin');return}if(user&&h!=='reset'){go('#admin');return}authScreen(h);return}
 if(h.startsWith('menu/')){
   loading('Opening menu…');const slug=h.split('?')[0].slice(5);try{const {data:row,error}=await guest.from(restaurantTable).select('slug,menu,published').eq('slug',decodeURIComponent(slug)).eq('published',true).maybeSingle();if(token!==seq)return;if(error)throw error;if(!row){showError('Menu unavailable','This restaurant has not published a menu, or the link is incorrect.');return}data=validatedMenu(row.menu);selectedCat='All';publicMenu(h);recordMenuView(row.slug,h)}catch(e){if(token===seq)showError('Unable to load menu','Please check your connection and try again.')}return
 }
 if(h==='menu'||h.startsWith('menu?')){data=structuredClone(defaultData);selectedCat='All';publicMenu(h);return}
 if(nav.some(n=>n[2]===h)||h==='preview'||h==='newrestaurant'){
  if(!user){go('#login');return}loading('Loading your restaurant…');
  try{await checkAdmin();const row=await loadOwner();if(token!==seq)return;
  if(h==='newrestaurant'&&!workspaceRoot){resumeSetupOnLogin=false;onboarding();return}
  if(!row){resumeSetupOnLogin=false;if(h==='business'||workspaceInvites.length||workspaceAssignments.length){businessLobby();return}if(isPlatformAdmin){go('#platform');return}onboarding();return}
  if(h==='newrestaurant'){switchWorkspace(workspaceRoot.id);return}
  const allowed=workspaceFrozen()?['admin','business','qr','preview','billing']:staffRoutes(workspaceRole);if(allowed&&!allowed.includes(h)){go('#admin');return}
  data=validatedMenu(row.menu);if(resumeSetupOnLogin){resumeSetupOnLogin=false;if(ownerWorkspace()&&h==='admin'&&data.setup&&!workspaceFrozen()&&!onboardingStatus(data,row).complete){go('#setup');return}}
  if(h==='preview'){selectedCat='All';publicMenu('menu');$('.menu-top').insertAdjacentHTML('beforeend','<a href="#admin" class="btn secondary small">Back to dashboard</a>');return}
  if(!data.categories.includes(filterCat)&&filterCat!=='All')filterCat='All';admin(h)
  }catch(e){if(token===seq)showError('Unable to load workspace',e.message||'Please try again.')}return
 }
 const saved=ownerRest;ownerRest=null;landing();ownerRest=saved;if(['pricing','features','templates'].includes(h))requestAnimationFrame(()=>document.getElementById(h)?.scrollIntoView());
};
window.addEventListener('hashchange',()=>{window.scrollTo(0,0);render()});
sb.auth.onAuthStateChange((event,session)=>{const before=user?.id;user=session?.user||null;if(!user){ownerRest=null;subscription=null;isPlatformAdmin=false;resetBusinessWorkspace();}if(event==='PASSWORD_RECOVERY'){recovering=true;setTimeout(render,0)}else if(event==='SIGNED_OUT'||(event==='SIGNED_IN'&&before!==user?.id)){setTimeout(()=>{if(user&&['#login','#signup'].includes(location.hash)){resumeSetupOnLogin=true;go('#admin')}else render()},0)}});
(async()=>{loading('Opening ZapMenu…');const {data:sessionData,error}=await sb.auth.getSession();user=sessionData?.session?.user||null;if(error)toast('Your session expired. Sign in again.');if(authCallbackError&&!user){authScreen('login','This email link is invalid or expired. Request a new password reset or sign in.');return}if(recovering){recoveryScreen();return}if(user&&authCallback){resumeSetupOnLogin=true;go('#admin')}else render()})();
