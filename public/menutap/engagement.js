/* V5.4: owner opt-in, private feedback, public WhatsApp handoff. */
function engagementPhone(value){
 const s=String(value??'').trim();if(!s)return '';if(!/^\+?[0-9 ()-]+$/.test(s))return '';
 const n=s.replace(/\D/g,'');return /^[1-9]\d{7,14}$/.test(n)?n:'';
}
function engagementEmail(value){const s=String(value??'').trim();return s.length<=100&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s)&&!/[?#%]/.test(s)?s:''}
function engagementWebsite(value){const s=String(value??'').trim();if(s.length>250)return '';try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password&&u.hostname.includes('.')?u.href:''}catch{return ''}}
function normalizeEngagement(raw){
 if(!raw||typeof raw!=='object')return null;const whatsapp=engagementPhone(raw.whatsapp),phone=engagementPhone(raw.phone);
 return {whatsapp,phone,email:engagementEmail(raw.email),website:engagementWebsite(raw.website),orderingEnabled:raw.orderingEnabled===true&&!!whatsapp,feedbackEnabled:raw.feedbackEnabled===true};
}
let feedbackPage=0,feedbackRange=30,engagementRequest=0;
function engagementScreen(){
 const r=data.restaurant,e=normalizeEngagement(r.engagement)||normalizeEngagement({}),blocked=ownerRest.suspended;
 feedbackPage=0;feedbackRange=30;
 $('#content').innerHTML=heading('Customer engagement','Enable direct WhatsApp orders, share contact information and collect private guest feedback.','<a class="btn secondary" href="#preview">Preview guest menu</a>')+
 '<div class="engage-grid"><section class="panel"><h2>Ordering & contact</h2><form id="engagementForm" class="formgrid"><label class="check"><input name="ordering" type="checkbox" '+(e.orderingEnabled?'checked':'')+'> Enable WhatsApp ordering</label><label>WhatsApp business number<input name="whatsapp" type="tel" maxlength="30" placeholder="+1 212 555 0100" value="'+(e.whatsapp?'+'+esc(e.whatsapp):'')+'"><span class="hint">Include international country code, no leading zero. Guests send the order themselves in WhatsApp.</span></label><label>Contact telephone (optional)<input name="phone" type="tel" maxlength="30" placeholder="+94 11 234 5678" value="'+(e.phone?'+'+esc(e.phone):'')+'"></label><label>Contact email (optional)<input name="email" type="email" maxlength="100" value="'+esc(e.email)+'"></label><label>Website (optional)<input name="website" type="url" maxlength="250" placeholder="https://restaurant.example" value="'+esc(e.website)+'"></label><label class="check"><input name="feedback" type="checkbox" '+(e.feedbackEnabled?'checked':'')+'> Allow guests to submit private feedback</label><p class="hint">Contact details are public when your menu is published. Feedback is visible only to restaurant owners and platform administrators.</p><button class="btn" '+(blocked?'disabled':'')+'>Save engagement settings</button><p id="engagementError" class="warning-text" role="alert"></p></form></section>'+
 '<section class="panel engagement-explain"><h2>How it works</h2><div><b>Guest builds a cart</b><p>Available dishes and active offers appear at their current menu price.</p></div><div><b>WhatsApp handoff</b><p>The guest opens WhatsApp with an itemized message and table label. They still need to send it and wait for staff confirmation.</p></div><div><b>Private feedback</b><p>Guests rate their visit from 1–5 stars and optionally leave a comment. No guest account is required.</p></div><div class="menu-banner">No payments or order confirmation are processed by MenuTap in this workflow.</div></section></div>'+
 '<section class="panel feedback-panel"><div class="heading"><div><h2>Customer feedback</h2><p>Private ratings and comments for your restaurant.</p></div><select id="feedbackRange" aria-label="Feedback date range"><option value="30">Last 30 days</option><option value="7">Last 7 days</option><option value="90">Last 90 days</option></select></div><div id="feedbackSummary">Loading…</div><div id="feedbackRows"></div></section>';
 const form=$('#engagementForm');form.onsubmit=async ev=>{ev.preventDefault();if(busy||ownerRest.suspended)return;const f=new FormData(form),raw={whatsapp:String(f.get('whatsapp')||'').trim(),phone:String(f.get('phone')||'').trim(),email:String(f.get('email')||'').trim(),website:String(f.get('website')||'').trim(),orderingEnabled:f.has('ordering'),feedbackEnabled:f.has('feedback')},n=normalizeEngagement(raw),err=$('#engagementError');
 if((raw.whatsapp&&!n.whatsapp)||(raw.phone&&!n.phone)||(raw.email&&!n.email)||(raw.website&&!n.website)){err.textContent='Enter valid international phone numbers, an email address and an HTTPS website.';return}if(raw.orderingEnabled&&!n.whatsapp){err.textContent='Add a valid WhatsApp number before enabling ordering.';return}data.restaurant.engagement=n;if(await save()){toast('Customer engagement settings saved');render()}};
 $('#feedbackRange').onchange=ev=>{feedbackRange=Number(ev.target.value);feedbackPage=0;loadFeedback()};loadFeedback();
}
async function loadFeedback(){
 const token=++engagementRequest,rid=ownerRest.id,slug=ownerRest.slug,from=new Date(Date.now()-feedbackRange*86400000).toISOString(),summary=$('#feedbackSummary'),rowsEl=$('#feedbackRows');summary.textContent='Loading feedback…';rowsEl.innerHTML='';
 try{const [a,b]=await Promise.all([sb.rpc('menutap_feedback_summary',{p_slug:slug,p_since:from}),sb.from('menutap_feedback').select('id,rating,comment,table_label,created_at',{count:'exact'}).eq('slug',slug).gte('created_at',from).order('created_at',{ascending:false}).range(feedbackPage*20,feedbackPage*20+19)]);if(a.error)throw a.error;if(b.error)throw b.error;if(token!==engagementRequest||ownerRest?.id!==rid||location.hash!=='#engagement')return;
 const bins=Array.from({length:5},(_,i)=>Number((a.data||[]).find(x=>Number(x.rating)===i+1)?.total||0)),total=bins.reduce((n,x)=>n+x,0),avg=total?bins.reduce((n,x,i)=>n+x*(i+1),0)/total:0;
 summary.innerHTML='<div class="feedback-summary"><div class="metric"><label>Average rating</label><strong>'+(total?avg.toFixed(1)+' / 5':'—')+'</strong><small>'+total+' submissions</small></div><div class="feedback-bars">'+bins.map((n,i)=>'<div><span>'+(i+1)+' ★</span><span class="feedback-track"><span style="width:'+(total?n/total*100:0)+'%"></span></span><b>'+n+'</b></div>').reverse().join('')+'</div></div>';
 rowsEl.innerHTML=(b.data.length?'<div class="feedback-list">'+b.data.map(x=>'<article><div class="heading"><div><b class="feedback-stars" aria-label="'+x.rating+' out of 5">'+('★'.repeat(x.rating)+'☆'.repeat(5-x.rating))+'</b><p class="hint">'+esc(new Date(x.created_at).toLocaleString())+(x.table_label?' · Table '+esc(x.table_label):'')+'</p></div><button class="iconbtn" onclick="deleteFeedback(\''+x.id+'\')">Remove</button></div><p>'+esc(x.comment||'No written comment.')+'</p></article>').join('')+'</div>':'<p class="empty">No feedback for this period.</p>')+'<div class="actions" style="justify-content:space-between;margin-top:12px"><button class="btn secondary small" '+(!feedbackPage?'disabled':'')+' onclick="feedbackPage--;loadFeedback()">Previous</button><span class="hint">'+(b.count?feedbackPage*20+1:0)+'–'+Math.min((feedbackPage+1)*20,b.count||0)+' of '+(b.count||0)+'</span><button class="btn secondary small" '+((feedbackPage+1)*20>=(b.count||0)?'disabled':'')+' onclick="feedbackPage++;loadFeedback()">Next</button></div>';
 }catch(e){if(token===engagementRequest&&location.hash==='#engagement')summary.textContent=e.message||'Unable to load feedback'}
}
async function deleteFeedback(id){if(!user||!ownerRest||!confirm('Permanently remove this customer feedback?'))return;const {data:row,error}=await sb.from('menutap_feedback').delete().eq('id',id).eq('slug',ownerRest.slug).select('id').maybeSingle();if(error||!row){toast(error?.message||'Feedback not found');return}toast('Feedback removed');feedbackPage=0;loadFeedback()}
function feedbackContext(route){const path=route.split('?')[0],q=new URLSearchParams(route.split('?')[1]||'');if(!path.startsWith('menu/'))return null;try{return {slug:decodeURIComponent(path.slice(5)),table:(q.get('table')||'').slice(0,20)}}catch{return null}}
function cartSnapshot(cart,menu,date=new Date()){
 const clock=smartClock(date,menu.restaurant.timeZone||'UTC'),rows=[];let total=0,qty=0,invalid=false;
 for(const [id,count] of cart){const item=menu.items.find(i=>i.id===id),state=item?smartItemState(item,clock):null;
 const valid=!!item&&item.available&&state.visible&&Number.isInteger(count)&&count>=1&&count<=20;
 const price=valid?state.price:0;rows.push({id,count,item,valid,price,subtotal:price*count});if(!valid)invalid=true;else{total+=price*count;qty+=count}}
 return {rows,total,qty,invalid};
}
function whatsappOrderText(menu,snapshot,table,notes,lang='en'){
 const r=menu.restaurant,fmt=n=>formatPrice(n,r.currency,lang);
 const parts=['Hello '+r.name+', I would like to order:'];if(table)parts.push('Table: '+table);
 for(const row of snapshot.rows){if(row.valid)parts.push(row.count+' × '+(row.item.translations?.[lang]?.name||row.item.name)+' — '+fmt(row.subtotal))}
 parts.push('Estimated total: '+fmt(snapshot.total)+' ('+r.currency+')');if(notes?.trim())parts.push('Notes: '+notes.trim().slice(0,150));parts.push('Please confirm availability and the final total.');return parts.join('\n')
}
function whatsappOrderUrl(number,message){const n=engagementPhone(number);return n?'https://wa.me/'+n+'?text='+encodeURIComponent(message):''}
let guestEngage=null;
function startGuestEngagement(route,restaurant){
 const context=feedbackContext(route),settings=normalizeEngagement(restaurant.engagement);
 guestEngage={context,settings,cart:new Map(),notes:'',feedbackId:null,submitting:false,submitted:false,route,preview:location.hash==='#preview'};
 return guestEngage
}
function guestEngagementMarkup(e){
 const s=e.settings;if(!s)return '';
 return '<section class="guest-engagement">'+(s.phone||s.email||s.website?'<div class="guest-contact"><h3>Contact restaurant</h3><div class="actions">'+(s.phone?'<a class="btn secondary small" href="tel:+'+esc(s.phone)+'">Call restaurant</a>':'')+(s.email?'<a class="btn secondary small" href="mailto:'+esc(s.email)+'">Email</a>':'')+(s.website?'<a class="btn secondary small" href="'+esc(s.website)+'" target="_blank" rel="noopener noreferrer">Website</a>':'')+'</div></div>':'')+(s.feedbackEnabled?'<div class="guest-feedback"><h3>How was your visit?</h3><p>Share a private rating and optional comment with the restaurant.</p><button class="btn secondary small" onclick="guestFeedback()">Leave feedback</button><p id="guestFeedbackStatus" role="status">'+(e.submitted?'Thank you for your feedback.':'')+'</p></div>':'')+'</section>'+(s.orderingEnabled?'<div class="guest-cart-bar" id="guestCartBar" hidden><button class="btn" onclick="showGuestCart()"><span id="guestCartCount">0 items</span><span>View order · <b id="guestCartTotal"></b></span></button></div>':'')
}
function guestAddButton(item,st,e){return e?.settings?.orderingEnabled&&item.available&&st.visible?'<button class="guest-add" type="button" onclick="addGuestItem('+item.id+')">+ Add to order</button>':''}
function updateGuestCartBar(){const e=guestEngage,bar=$('#guestCartBar');if(!e?.settings?.orderingEnabled||!bar)return;const snap=cartSnapshot(e.cart,data);bar.hidden=!e.cart.size;$('#guestCartCount').textContent=[...e.cart.values()].reduce((a,b)=>a+b,0)+' item(s)';$('#guestCartTotal').textContent=formatPrice(snap.total,data.restaurant.currency,guestLanguage)}
function addGuestItem(id){
 const e=guestEngage;if(!e?.settings?.orderingEnabled)return;const item=data.items.find(i=>i.id===id);if(!item||!item.available||!smartItemState(item,smartClock(new Date(),data.restaurant.timeZone||'UTC')).visible){toast('This dish is not currently available');return}
 if(!e.cart.has(id)&&e.cart.size>=30){toast('Use up to 30 different dishes per order');return}const count=e.cart.get(id)||0;if(count>=20){toast('Maximum 20 portions per dish');return}e.cart.set(id,count+1);updateGuestCartBar();toast('Added to your order')
}
function changeGuestQty(id,delta){const e=guestEngage;if(!e||!e.cart.has(id))return;const next=e.cart.get(id)+delta;if(next<=0)e.cart.delete(id);else if(next<=20)e.cart.set(id,next);updateGuestCartBar();drawGuestCart()}
function removeGuestItem(id){guestEngage?.cart.delete(id);updateGuestCartBar();drawGuestCart()}
function showGuestCart(){if(!guestEngage?.settings?.orderingEnabled)return;showModal('Your order','<div id="guestCartBody"></div>',null);drawGuestCart()}
function drawGuestCart(){
 const e=guestEngage,el=$('#guestCartBody');if(!e||!el)return;const snap=cartSnapshot(e.cart,data),r=data.restaurant;e.reviewedPrices=snap.rows.map(x=>x.id+':'+x.price+':'+x.count).join('|');
 el.innerHTML=(snap.rows.length?'<div class="guest-order-list">'+snap.rows.map(row=>'<div><div><b>'+esc(row.item?.translations?.[guestLanguage]?.name||row.item?.name||'Unavailable item')+'</b><p class="hint">'+(row.valid?esc(formatPrice(row.subtotal,r.currency,guestLanguage)):'No longer available — remove this item')+'</p></div><div class="guest-qty"><button class="iconbtn" onclick="changeGuestQty('+row.id+',-1)">−</button><b>'+row.count+'</b><button class="iconbtn" '+(!row.valid||row.count>=20?'disabled':'')+' onclick="changeGuestQty('+row.id+',1)">+</button><button class="iconbtn" onclick="removeGuestItem('+row.id+')">Remove</button></div></div>').join('')+'</div>':'<p>Your order is empty.</p>')+
 '<div class="guest-order-total"><b>Estimated total</b><strong>'+esc(formatPrice(snap.total,r.currency,guestLanguage))+'</strong></div>'+(e.context?.table?'<p class="hint">Table '+esc(e.context.table)+'</p>':'')+'<label>Order notes (optional)<textarea id="guestOrderNotes" maxlength="150" placeholder="e.g. No onions">'+esc(e.notes)+'</textarea></label><p class="hint">Your order is not sent until you send the message in WhatsApp. The restaurant confirms availability and the final price; taxes or service charges may apply.</p>'+(e.preview?'<p class="menu-banner">Preview only — ordering is disabled here.</p>':'')+'<div class="modal-actions"><button class="btn secondary" onclick="modal.close()">Continue browsing</button><button class="btn" '+(!snap.rows.length||snap.invalid||e.preview||!e.context?'disabled':'')+' onclick="sendGuestOrder()">Open WhatsApp</button></div>';
 $('#guestOrderNotes').oninput=ev=>e.notes=ev.target.value;
}
function sendGuestOrder(){
 const e=guestEngage;if(!e?.context||e.preview||!e.settings?.orderingEnabled)return;
 const snap=cartSnapshot(e.cart,data);if(!snap.rows.length||snap.invalid){toast('Remove unavailable items before continuing.');drawGuestCart();return}
 if(e.reviewedPrices!==snap.rows.map(x=>x.id+':'+x.price+':'+x.count).join('|')){toast('Menu prices changed. Review your updated total before continuing.');drawGuestCart();return}const url=whatsappOrderUrl(e.settings.whatsapp,whatsappOrderText(data,snap,e.context.table,e.notes,guestLanguage));if(!url)return;
 if(url.length>7500){toast('Order message is too long. Remove some items.');return}
 // A new tab opens from the click; never claim the restaurant received the order.
 const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener noreferrer';document.body.append(a);a.click();a.remove();toast('Review and send your message in WhatsApp.');
}
function guestFeedback(){
 const e=guestEngage;if(!e?.settings?.feedbackEnabled)return;
 if(e.preview||!e.context){toast('Feedback can only be sent from a published menu.');return}
 if(e.submitted){toast('Thank you — feedback already submitted.');return}
 showModal('Rate your experience','<form class="formgrid"><fieldset><legend>Rating</legend><div class="feedback-rating">'+[1,2,3,4,5].map(i=>'<label><input type="radio" name="rating" value="'+i+'" required><span>'+i+' ★</span></label>').join('')+'</div></fieldset><label>Comment (optional)<textarea name="comment" maxlength="500" placeholder="Tell the restaurant about your experience."></textarea></label><p class="hint">Please do not include personal, payment or contact details. Your rating, comment and table label are visible to the restaurant and platform administrators.</p><p id="guestFeedbackError" role="alert" class="warning-text"></p><div class="modal-actions"><button type="button" class="btn secondary" onclick="modal.close()">Cancel</button><button class="btn">Submit feedback</button></div></form>',async ev=>{
 ev.preventDefault();if(e.submitting||e.submitted||guestEngage!==e)return;const f=new FormData(ev.target),rating=Number(f.get('rating')),comment=String(f.get('comment')||'').trim(),err=$('#guestFeedbackError'),button=ev.target.querySelector('button:not([type=button])');if(!Number.isInteger(rating)||rating<1||rating>5||comment.length>500){err.textContent='Select a rating from 1 to 5.';return}
 e.submitting=true;button.disabled=true;e.feedbackId=e.feedbackId||crypto.randomUUID();
 try{const {error}=await guest.from('menutap_feedback').insert({id:e.feedbackId,slug:e.context.slug,rating,comment,table_label:e.context.table||null});if(error&&error.code!=='23505')throw error;e.submitted=true;if(guestEngage!==e)return;modal.close();const status=$('#guestFeedbackStatus');if(status)status.textContent='Thank you for your feedback.';toast('Feedback submitted');}
 catch(x){err.textContent=x.message||'Unable to submit feedback. Try again.'}finally{e.submitting=false;button.disabled=false}
 });
}
