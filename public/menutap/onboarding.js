/* V5.2 onboarding. Progress is tenant-scoped and saved with the existing menu version. */
const SETUP_STEPS=['Profile','Branding','Menu','Publish','QR code'];
const COUNTRY_DEFAULT_CURRENCY={US:'USD',GB:'GBP',LK:'LKR',IN:'INR',AU:'AUD',NZ:'NZD',CA:'CAD',SG:'SGD',AE:'AED',SA:'SAR',JP:'JPY',KR:'KRW',CN:'CNY',HK:'HKD',MY:'MYR',TH:'THB',ID:'IDR',PH:'PHP',VN:'VND',ZA:'ZAR',CH:'CHF',NO:'NOK',SE:'SEK',DK:'DKK',PL:'PLN',CZ:'CZK',HU:'HUF',MX:'MXN',BR:'BRL',PK:'PKR',BD:'BDT',NP:'NPR',QA:'QAR',KW:'KWD',OM:'OMR',BH:'BHD',TR:'TRY',KE:'KES',NG:'NGN',EG:'EGP',AT:'EUR',BE:'EUR',CY:'EUR',DE:'EUR',EE:'EUR',ES:'EUR',FI:'EUR',FR:'EUR',GR:'EUR',HR:'EUR',IE:'EUR',IT:'EUR',LT:'EUR',LU:'EUR',LV:'EUR',MT:'EUR',NL:'EUR',PT:'EUR',SI:'EUR',SK:'EUR'};
function suggestCurrency(country){const c=COUNTRY_DEFAULT_CURRENCY[country];return currencyList.includes(c)?c:null}
function makeRestaurantSlug(name){return String(name||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,64).replace(/-+$/,'')}
function profileSlugValid(slug){return typeof slug==='string'&&slug.length>=3&&slug.length<=64&&slug!=='demo'&&/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)}
function normalizeSetup(raw){return raw?.version===1?{version:1,brandReviewed:raw.brandReviewed===true,qrReady:raw.qrReady===true}:null}
function onboardingStatus(menu,rest){
 const meta=normalizeSetup(menu?.setup),hasMenu=Array.isArray(menu?.items)&&menu.items.some(i=>i.available&&i.name&&Number.isFinite(i.price)&&i.price>=0),published=!!rest?.published&&!rest?.suspended;
 const reviewed=meta?.brandReviewed===true||!meta&&!!menu?.restaurant?.name;
 const ready=meta?.qrReady===true;
 const done=[!!rest,reviewed,hasMenu,published,ready&&published&&hasMenu&&reviewed];
 const current=done.findIndex(x=>!x);return{done,current:current<0?5:current,count:done.filter(Boolean).length,complete:current<0,hasMenu,published,reviewed,ready,tracked:!!meta}
}
function setupStepper(status){
 return '<ol class="setup-stepper" aria-label="Setup progress">'+SETUP_STEPS.map((name,i)=>'<li class="'+(status.done[i]?'done':i===status.current?'current':'')+'" '+(i===status.current?'aria-current="step"':'')+'><span class="setup-step-dot">'+(status.done[i]?'✓':i+1)+'</span><span>'+name+'</span></li>').join('')+'</ol>'
}
function setupInitial(){
 app.innerHTML='<div class="container setup-profile-page"><header class="topnav">'+brand+'<button class="btn secondary small" onclick="logout()">Sign out</button></header><main class="setup-profile-grid"><section class="setup-profile-aside"><div class="setup-profile-copy"><span class="setup-kicker">Restaurant setup</span><h1>Make your menu yours.</h1><p>Set up your restaurant, add your dishes and create the QR code your guests will scan.</p><ol><li><b>Restaurant profile</b><small>Name, location and permanent menu link</small></li><li><b>Menu & appearance</b><small>Brand colours, template and dishes</small></li><li><b>Publish & print</b><small>Share your live menu on every table</small></li></ol></div></section><section class="panel setup-profile-form"><div class="setup-account-status"><span class="status">Signed in</span><span>Step 1 of 5</span></div><h2>Tell us about your restaurant</h2><p>Start with a free workspace. Your menu is private until you publish.</p><form id="onboardForm" class="formgrid"><label>Restaurant name<input required name="name" maxlength="60" placeholder="e.g. Olive & Ember" autocomplete="organization"></label><div class="settings-two"><label>Country<select name="country" required>'+countryOptions('')+'</select></label><label>Menu currency<select name="currency">'+currencyOptions('USD')+'</select></label></div><label>Location or city (optional)<input name="location" maxlength="90" placeholder="e.g. Brooklyn, New York" autocomplete="address-level2"></label><label>Permanent menu URL slug<input required name="slug" minlength="3" maxlength="64" pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="olive-and-ember" autocomplete="off" autocapitalize="none"><span class="hint">Lowercase letters, numbers and hyphens. Your slug cannot be changed later.</span></label><div class="setup-link-preview"><b>Menu link preview</b><span id="setupLinkPreview">'+esc(siteBase())+'#menu/your-restaurant</span></div><p class="hint">Currency sets how prices display; it does not convert price amounts. Confirm your slug before continuing.</p><button class="btn" type="submit">Create restaurant & continue</button><p id="authError" role="alert" class="warning-text"></p></form></section></main></div>';
 const form=$('#onboardForm'),fields=form.elements,preview=$('#setupLinkPreview');let creating=false;const signedInUser=user?.id;const showLink=()=>{preview.textContent=siteBase()+'#menu/'+(fields.slug.value||'your-restaurant')};
 fields.name.oninput=()=>{if(!fields.slug.dataset.edited)fields.slug.value=makeRestaurantSlug(fields.name.value);showLink()};
 fields.slug.oninput=()=>{fields.slug.dataset.edited='yes';showLink()};
 fields.currency.onchange=()=>fields.currency.dataset.changed='yes';
 fields.country.onchange=()=>{const suggested=suggestCurrency(fields.country.value);if(suggested&&!fields.currency.dataset.changed)fields.currency.value=suggested};
 form.onsubmit=async e=>{e.preventDefault();if(creating||!user||user.id!==signedInUser)return;const f=new FormData(form),name=String(f.get('name')).trim(),slug=String(f.get('slug')).trim(),country=f.get('country'),currency=f.get('currency');const errorEl=$('#authError');
 if(!name||!profileSlugValid(slug)||!ISO.includes(country)||!currencyList.includes(currency)){errorEl.textContent='Choose a restaurant name, valid menu slug, country and currency.';return}
 creating=true;const button=form.querySelector('button[type=submit]');button.disabled=true;errorEl.textContent='';
 try{const menu={restaurant:{name,description:'',location:String(f.get('location')).trim(),hours:'',accent:'#023a29',country,currency,template:'modern',languages:['en'],defaultLanguage:'en',translations:{},logo:'',cover:''},categories:['Mains','Drinks'],categoryTranslations:[],items:[],visits:0,setup:{version:1,brandReviewed:false,qrReady:false}};
 const {data:row,error}=await sb.from(restaurantTable).insert({slug,menu}).select(cols).single();if(error)throw error;if(!user||user.id!==signedInUser)return;if($('#onboardForm')!==form)return;resumeSetupOnLogin=false;ownerRest=normalizeWorkspaceRow(row);workspaceSelected=row.id;subscription={plan:'starter',expires_at:null};data=validatedMenu(row.menu);toast('Restaurant created. Let’s set up your menu.');go('#setup');
 }catch(e){errorEl.textContent=e.code==='23505'?'That menu URL is already in use, or this account already has a restaurant. Choose another URL or reload your workspace.':e.message||'Unable to create restaurant.'}finally{creating=false;button.disabled=false}};
}
function setupDashboardBanner(){
 if(ownerRest.suspended)return;const st=onboardingStatus(data,ownerRest);
 if(st.complete||!st.tracked&&st.published&&st.hasMenu)return;
 const html='<section class="panel setup-dashboard-banner"><div><span class="setup-kicker">Your setup checklist</span><h2>'+st.count+' of 5 steps complete</h2><p>Finish your restaurant setup and get your menu ready for guests.</p><div class="setup-progress"><span style="width:'+st.count*20+'%"></span></div></div><a class="btn" href="#setup">Continue setup</a></section>';
 const content=$('#content');content.insertAdjacentHTML('afterbegin',html)
}
function appendSetupReturn(route){
 const st=onboardingStatus(data,ownerRest);
 if(!st.tracked||st.complete||ownerRest.suspended||!['settings','items','categories','import','qr','smart'].includes(route))return;
 $('#content').insertAdjacentHTML('afterbegin','<div class="setup-return"><span><b>Restaurant setup</b> · '+st.count+' of 5 complete</span><a href="#setup">Return to checklist</a></div>')
}
function setupScreen(){
 const st=onboardingStatus(data,ownerRest),r=data.restaurant,blocked=ownerRest.suspended,current=st.current;
 const doneLabel=(i)=>st.done[i]?'<span class="status">Complete</span>':'<span class="status off">'+(i===current?'Next step':'Pending')+'</span>';
 const cards=[
 {title:'Restaurant profile',desc:esc(r.name)+' · '+esc(r.country?dn.of(r.country):'Country not set')+' · '+esc(r.currency),actions:'<a href="#settings" class="btn secondary small">Edit profile</a>'},
 {title:'Make it your brand',desc:effectivePlan()==='starter'?'Set the look of your menu. Starter includes the Studio template and accent colour.':'Choose your template, brand colours, logo and languages.',actions:'<a href="#settings" class="btn secondary small">Brand & settings</a>'+(st.reviewed?'':'<button class="btn small" onclick="reviewSetupBrand()">Use current style</button>')},
 {title:'Add your dishes',desc:data.items.length+' menu item'+(data.items.length===1?'':'s')+' · '+data.items.filter(i=>i.available).length+' available. Add at least one available dish before publishing.',actions:'<button class="btn small" onclick="editItem()">Add a dish</button><a href="#import" class="btn secondary small">Import Excel / CSV</a><a href="#items" class="btn secondary small">Manage menu</a>'},
 {title:'Publish your digital menu',desc:st.published?'Your menu is published. Open the live link to verify it.':'Preview your menu first; publish when it is ready for guests.',actions:'<a href="#preview" class="btn secondary small">Preview menu</a>'+(st.published?'<a href="'+esc(menuUrl(''))+'" class="btn secondary small" target="_blank" rel="noopener">Open live menu</a>':'<button class="btn small" '+(!st.hasMenu||blocked?'disabled':'')+' onclick="setupPublish()">Publish menu</button>')},
 {title:'Create and test your QR',desc:st.ready?'QR testing marked complete by you.':'Design your first QR card, print or download it, and test with a phone camera.',actions:'<a class="btn secondary small" href="#qr">Open QR Studio</a>'+(st.ready?'': '<button class="btn small" '+(!st.published||!st.hasMenu||!st.reviewed||blocked?'disabled':'')+' onclick="finishRestaurantSetup()">Mark QR tested</button>')}
 ];
 $('#content').innerHTML=heading('Restaurant setup','An easy path from your restaurant profile to your first guest scan.','<a class="btn secondary" href="#admin">Dashboard</a>')+
 '<section class="panel setup-hero"><div><span class="setup-kicker">'+(st.complete?'Ready to welcome guests':'Your launch checklist')+'</span><h2>'+(st.complete?'Your menu is ready!':'Let’s get '+esc(r.name)+' ready.')+'</h2><p>'+(st.complete?'Your QR setup is complete. Keep your menu up to date from the dashboard.':'Complete these five steps at your own pace. Your progress is saved with your restaurant.')+'</p><div class="setup-progress"><span style="width:'+st.count*20+'%"></span></div><strong>'+st.count+' of 5 steps complete</strong></div><div class="setup-hero-mark">'+(st.complete?'✓':icon('qr'))+'</div></section>'+
 setupStepper(st)+(blocked?'<div class="menu-banner">Your restaurant is suspended. Setup actions are disabled until it is restored.</div>':'')+
 '<div class="setup-task-list">'+cards.map((card,i)=>'<section class="panel setup-task '+(i===current?'next':'')+'"><div class="setup-task-icon">'+(st.done[i]?'✓':icon(['settings','eye','menu','phone','qr'][i]))+'</div><div class="setup-task-body"><div class="setup-task-title"><h2>'+card.title+'</h2>'+doneLabel(i)+'</div><p>'+card.desc+'</p><div class="actions">'+(blocked?'':card.actions)+'</div></div></section>').join('')+'</div>'+
 (st.complete?'<div class="actions setup-finish"><a class="btn" href="#admin">Go to dashboard</a><a class="btn secondary" href="'+esc(menuUrl(''))+'" target="_blank" rel="noopener">Open your live menu</a></div>':'')
}
async function reviewSetupBrand(){
 if(busy||!ownerRest||ownerRest.suspended||!user)return;
 const prev=normalizeSetup(data.setup);data.setup={version:1,brandReviewed:true,qrReady:prev?.qrReady===true};
 if(await save()){toast('Branding step complete');render()}
}
async function setupPublish(){if(busy||!ownerRest||ownerRest.published||ownerRest.suspended)return;const st=onboardingStatus(data,ownerRest);if(!st.hasMenu){toast('Add an available dish first.');return}if(!confirm('Publish your restaurant menu now? Anyone with your menu link can view it.'))return;await togglePublish()}
async function finishRestaurantSetup(){
 if(busy||!ownerRest||ownerRest.suspended||!user)return;const st=onboardingStatus(data,ownerRest);
 if(!st.published||!st.hasMenu||!st.reviewed)return;
 if(!confirm('Confirm that you have opened or printed your QR code and tested it with a phone camera.'))return;
 data.setup={version:1,brandReviewed:true,qrReady:true};
 if(await save()){toast('Restaurant setup complete!');render()}
}
