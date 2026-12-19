/* Smart menu management — scheduled visibility, featured dishes and timed offers. */
const SMART_DAYS=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const SMART_PRESETS={breakfast:['07:00','11:00'],lunch:['11:00','15:00'],dinner:['17:00','23:00'],happy:['16:00','19:00'],all:['','']};
const smartFormatters=new Map();
function smartZone(value){
 if(typeof value!=='string'||value.length>80||!value)return '';
 try{new Intl.DateTimeFormat('en',{timeZone:value});return value}catch{return ''}
}
function smartDate(value){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value||''))return '';
 const d=new Date(value+'T00:00:00Z');return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===value?value:'';
}
function smartTime(value){return typeof value==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(value)?value:''}
function normalizeSmartWindow(raw){
 if(!raw||typeof raw!=='object')return null;
 const days=Array.isArray(raw.days)?[...new Set(raw.days.filter(d=>Number.isInteger(d)&&d>=0&&d<=6))].sort((a,b)=>a-b):[];
 const start=smartTime(raw.start),end=smartTime(raw.end),from=smartDate(raw.from),to=smartDate(raw.to);
 if(!days.length||!!start!==!!end||(start&&start===end)||(from&&to&&from>to))return null;
 if((raw.start&&!start)||(raw.end&&!end)||(raw.from&&!from)||(raw.to&&!to))return null;
 return {days,start,end,from,to};
}
function normalizeSmartItem(item){
 const out={};if(item?.featured===true)out.featured=true;
 const schedule=normalizeSmartWindow(item?.schedule);if(schedule)out.schedule=schedule;
 const o=item?.offer;if(o&&typeof o.price==='number'&&Number.isFinite(o.price)&&o.price>=0&&o.price<item.price){const window=normalizeSmartWindow(o.window);if(window)out.offer={price:o.price,label:typeof o.label==='string'?o.label.trim().slice(0,40):'',window}}
 return out;
}
function smartClock(date,zone){
 zone=smartZone(zone)||'UTC';let f=smartFormatters.get(zone);
 if(!f){f=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});if(smartFormatters.size>=40)smartFormatters.clear();smartFormatters.set(zone,f)}
 const p=Object.fromEntries(f.formatToParts(date).map(x=>[x.type,x.value])),day=p.year+'-'+p.month+'-'+p.day;
 return {date:day,weekday:new Date(day+'T00:00:00Z').getUTCDay(),time:p.hour+':'+p.minute};
}
function smartPrevious(day){const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-1);return d.toISOString().slice(0,10)}
function smartWindowActive(window,clock){
 if(!window)return true;let day=clock.date,weekday=clock.weekday;
 if(window.start&&window.end){
  if(window.start<window.end){if(clock.time<window.start||clock.time>=window.end)return false}
  else{if(clock.time>=window.start){}else if(clock.time<window.end){day=smartPrevious(day);weekday=(weekday+6)%7}else return false}
 }
 return window.days.includes(weekday)&&(!window.from||day>=window.from)&&(!window.to||day<=window.to);
}
function smartItemState(item,clock){
 const window=normalizeSmartWindow(item.schedule),visible=smartWindowActive(window,clock),offer=item.offer,validOffer=offer&&typeof offer.price==='number'&&Number.isFinite(offer.price)&&offer.price>=0&&offer.price<item.price&&normalizeSmartWindow(offer.window);
 const activeOffer=visible&&item.available&&validOffer&&smartWindowActive(validOffer,clock);
 return {visible,offer:activeOffer?offer:null,price:activeOffer?offer.price:item.price,featured:item.featured===true&&item.available&&visible};
}
function smartPriceMarkup(item,state,r,lang){
 if(!state.offer)return '<strong>'+esc(formatPrice(item.price,r.currency,lang))+'</strong>';
 return '<span class="smart-offer-price"><del>'+esc(formatPrice(item.price,r.currency,lang))+'</del><strong>'+esc(formatPrice(state.price,r.currency,lang))+'</strong></span>';
}
const SMART_COPY={en:['Featured','Special offer'],es:['Destacado','Oferta especial'],fr:['À découvrir','Offre spéciale'],de:['Empfohlen','Sonderangebot'],it:['In evidenza','Offerta speciale'],pt:['Destaque','Oferta especial'],ar:['مميز','عرض خاص'],ja:['おすすめ','特別価格'],zh:['推荐','特惠'],hi:['विशेष','विशेष ऑफ़र'],si:['විශේෂ','විශේෂ මිල'],ta:['சிறப்பு','சிறப்பு சலுகை'],nl:['Uitgelicht','Speciale aanbieding']};
function smartBadges(state,lang){const t=SMART_COPY[lang]||SMART_COPY.en;return (state.featured?'<span class="smart-featured-badge">'+esc(t[0])+'</span>':'')+(state.offer?'<span class="smart-sale-badge">'+esc(state.offer.label||t[1])+'</span>':'')}
function smartWindowSummary(w){if(!w)return 'Always shown';return (w.days.length===7?'Every day':w.days.map(d=>SMART_DAYS[d]).join(', '))+' · '+(w.start?w.start+'–'+w.end+(w.end<w.start?' (overnight)':''):'All day')+(w.from||w.to?' · '+(w.from||'Any date')+' to '+(w.to||'Any date'):'')}
let smartFilter='',smartCategory='all',smartSelection=new Set(),smartPreviewTime='',smartAdminTimer=null;
function smartPreviewClock(value){if(typeof value!=='string')return null;const [date,time]=value.split('T');if(!smartDate(date)||!smartTime(time))return null;return {date,weekday:new Date(date+'T00:00:00Z').getUTCDay(),time}}
function smartZoneOptions(zone){
 const list=typeof Intl.supportedValuesOf==='function'?Intl.supportedValuesOf('timeZone'):['Asia/Colombo','Asia/Kolkata','Asia/Dubai','Asia/Singapore','Asia/Tokyo','Europe/London','Europe/Paris','America/New_York','America/Los_Angeles','Australia/Sydney'];
 return [...new Set(['UTC',zone,...list].filter(Boolean))].map(z=>'<option value="'+esc(z)+'" '+(z===zone?'selected':'')+'>'+esc(z.replace(/_/g,' '))+'</option>').join('')
}
function smartScreen(){
 const r=data.restaurant,zone=smartZone(r.timeZone),suspended=ownerRest.suspended;
 smartSelection.clear();smartFilter='';smartCategory='all';smartPreviewTime='';
 $('#content').innerHTML=heading('Smart menu management','Automate when dishes and offers appear on your QR menu.','<a class="btn secondary" href="#preview">Preview guest menu</a>')+
 '<section class="panel smart-zone"><div><h2>Restaurant time zone</h2><p>Every schedule uses the restaurant’s local time, independent of the guest’s location.</p><p class="hint" id="smartClock"></p></div><form id="smartZoneForm" class="formgrid"><label>Time zone<select name="zone" required><option value="" '+(!zone?'selected':'')+'>Choose a time zone</option>'+smartZoneOptions(zone)+'</select></label><button class="btn secondary" '+(suspended||workspaceRole==='editor'?'disabled':'')+'>Save time zone</button></form></section>'+
 (!zone?'<div class="menu-banner smart-notice">Choose your restaurant time zone to create schedules. Existing dishes remain unchanged.</div>':'')+
 '<section class="panel smart-preview-clock"><div><h2>Preview another time</h2><p class="hint">Simulate how rules behave at a future restaurant-local date and time. No changes are saved.</p></div><div class="actions"><label><span class="hint">Restaurant-local time</span><input id="smartPreviewTime" type="datetime-local" aria-label="Preview restaurant local date and time"></label><button id="smartClearTime" class="btn secondary small">Use current time</button></div></section><div class="smart-summary" id="smartSummary"></div><section class="panel smart-table-panel"><div class="heading"><div><h2>Menu rules</h2><p>Use one daily time window, repeat on selected weekdays, and optionally set start and end dates.</p></div></div><div class="smart-toolbar"><input class="search" id="smartSearch" placeholder="Search dishes" aria-label="Search dishes"><select class="search" id="smartCategory" aria-label="Filter category"><option value="all">All categories</option>'+data.categories.map((c,i)=>'<option value="'+i+'">'+esc(c)+'</option>').join('')+'</select><button class="btn secondary small" id="smartBulk" disabled onclick="editSmartRule(null)">Edit selected</button></div>'+
 '<label class="check smart-select-all"><input type="checkbox" id="smartSelectAll"> Select visible dishes</label><div id="smartRows"></div><p class="hint">Manual sold-out status always takes precedence. Time-limited dishes are hidden outside their window; discounts never activate while a dish is sold out.</p></section>';
 const form=$('#smartZoneForm');form.onsubmit=async e=>{e.preventDefault();if(busy||ownerRest.suspended||workspaceRole==='editor')return;const next=smartZone(new FormData(form).get('zone'));if(!next){toast('Select a valid time zone');return}if(zone&&next!==zone&&!confirm('Change time zone? All existing time-based rules will use the new time zone.'))return;data.restaurant.timeZone=next;if(await save()){toast('Time zone saved');render()}};
 $('#smartPreviewTime').oninput=e=>{smartPreviewTime=e.target.value;drawSmartRows()};$('#smartClearTime').onclick=()=>{smartPreviewTime='';$('#smartPreviewTime').value='';drawSmartRows()};
 $('#smartSearch').oninput=e=>{smartFilter=e.target.value.toLowerCase();drawSmartRows()};
 $('#smartCategory').onchange=e=>{smartCategory=e.target.value;drawSmartRows()};
 $('#smartSelectAll').onchange=e=>{for(const i of smartVisibleRows()){if(e.target.checked)smartSelection.add(i.id);else smartSelection.delete(i.id)}drawSmartRows()};
 drawSmartRows();clearTimeout(smartAdminTimer);const refresh=()=>{if(location.hash!=='#smart')return;if(!busy&&!modal.open&&!smartPreviewTime)drawSmartRows();smartAdminTimer=setTimeout(refresh,30000)};smartAdminTimer=setTimeout(refresh,30000);
}
function smartVisibleRows(){return data.items.filter(i=>(smartCategory==='all'||i.category===data.categories[Number(smartCategory)])&&(i.name+' '+i.category).toLowerCase().includes(smartFilter))}
function drawSmartRows(){
 const zone=smartZone(data.restaurant.timeZone),clock=smartPreviewClock(smartPreviewTime)||smartClock(new Date(),zone||'UTC'),rows=smartVisibleRows(),stats=data.items.map(i=>smartItemState(i,clock)),blocked=ownerRest.suspended;
 $('#smartClock').textContent=zone?(smartPreviewTime?'Preview time: ':'Local time: ')+clock.date+' · '+clock.time+' ('+zone+')':'No time zone configured';
 $('#smartSummary').innerHTML=[['Scheduled dishes',data.items.filter(i=>i.schedule).length],['Featured dishes',data.items.filter(i=>i.featured).length],['Active offers',stats.filter(s=>s.offer).length],[smartPreviewTime?'Visible at preview':'Visible now',stats.filter(s=>s.visible).length]].map(([a,b])=>'<div class="metric"><label>'+a+'</label><strong>'+b+'</strong></div>').join('');
 $('#smartBulk').disabled=blocked||!smartSelection.size;$('#smartBulk').textContent=smartSelection.size?'Edit '+smartSelection.size+' selected':'Edit selected';$('#smartSelectAll').checked=!!rows.length&&rows.every(i=>smartSelection.has(i.id));$('#smartSelectAll').disabled=blocked||!rows.length;
 $('#smartRows').innerHTML=rows.length?'<div class="billing-table"><table><thead><tr><th>Select</th><th>Dish</th><th>Schedule</th><th>Offer</th><th>Status</th><th></th></tr></thead><tbody>'+rows.map(i=>{const st=smartItemState(i,clock);return '<tr><td><input type="checkbox" aria-label="Select '+esc(i.name)+'" '+(smartSelection.has(i.id)?'checked':'')+' '+(blocked?'disabled':'')+' onchange="selectSmartDish('+i.id+',this.checked)"></td><td><b>'+esc(i.name)+'</b><p class="hint">'+esc(i.category)+' · '+esc(money(i.price))+'</p>'+(i.featured?'<span class="smart-featured-badge">Featured</span>':'')+'</td><td>'+esc(smartWindowSummary(i.schedule))+'</td><td>'+(i.offer?'<b>'+esc(money(i.offer.price))+'</b><p class="hint">'+esc(smartWindowSummary(i.offer.window))+'</p>':'<span class="muted">—</span>')+'</td><td><span class="status '+(st.visible&&i.available?'':'off')+'">'+(!st.visible?'Hidden':!i.available?'Sold out':st.offer?'Offer active':'Visible')+'</span></td><td><button class="iconbtn" '+(blocked?'disabled':'')+' onclick="editSmartRule('+i.id+')">Edit rules</button></td></tr>'}).join('')+'</tbody></table></div>':'<div class="empty">No matching dishes. <a href="#items">Add menu items</a>.</div>';
}
function selectSmartDish(id,value){if(value)smartSelection.add(id);else smartSelection.delete(id);drawSmartRows()}
function smartWindowForm(prefix,w){
 w=w||{days:[0,1,2,3,4,5,6],start:'',end:'',from:'',to:''};
 return '<div class="smart-window"><div class="smart-presets"><button type="button" class="btn secondary small" onclick="applySmartPreset(\''+prefix+'\',\'breakfast\')">Breakfast</button><button type="button" class="btn secondary small" onclick="applySmartPreset(\''+prefix+'\',\'lunch\')">Lunch</button><button type="button" class="btn secondary small" onclick="applySmartPreset(\''+prefix+'\',\'dinner\')">Dinner</button><button type="button" class="btn secondary small" onclick="applySmartPreset(\''+prefix+'\',\'happy\')">Happy hour</button><button type="button" class="btn secondary small" onclick="applySmartPreset(\''+prefix+'\',\'all\')">All day</button></div><div class="smart-days">'+SMART_DAYS.map((d,i)=>'<label class="check"><input type="checkbox" name="'+prefix+'-day" value="'+i+'" '+(w.days.includes(i)?'checked':'')+'>'+d+'</label>').join('')+'</div><div class="settings-two"><label>Start time<input type="time" name="'+prefix+'-start" value="'+esc(w.start)+'"></label><label>End time<input type="time" name="'+prefix+'-end" value="'+esc(w.end)+'"></label></div><p class="hint">Leave both times blank for all day. An earlier end time means overnight; the selected day/date is the start of the window.</p><div class="settings-two"><label>From date (optional)<input type="date" name="'+prefix+'-from" value="'+esc(w.from)+'"></label><label>Through date (optional)<input type="date" name="'+prefix+'-to" value="'+esc(w.to)+'"></label></div></div>';
}
function applySmartPreset(prefix,preset){const f=modal.querySelector('form'),p=SMART_PRESETS[preset];if(!f||!p)return;f.elements[prefix+'-start'].value=p[0];f.elements[prefix+'-end'].value=p[1]}
function readSmartWindow(f,prefix){
 const raw={days:f.getAll(prefix+'-day').map(Number),start:f.get(prefix+'-start')||'',end:f.get(prefix+'-end')||'',from:f.get(prefix+'-from')||'',to:f.get(prefix+'-to')||''};
 const w=normalizeSmartWindow(raw);if(!w)throw new Error('Choose at least one weekday, both times or neither, and a valid date range. Start and end must differ.');return w;
}
function editSmartRule(id){
 if(!ownerRest||ownerRest.suspended||busy)return;
 const items=id==null?data.items.filter(i=>smartSelection.has(i.id)):data.items.filter(i=>i.id===id);if(!items.length)return;
 const bulk=id==null,item=items[0],zone=smartZone(data.restaurant.timeZone);
 showModal(bulk?'Edit '+items.length+' dishes':'Rules for '+esc(item.name),'<form class="formgrid smart-rule-form"><p class="hint">'+(bulk?'Bulk changes apply only to fields you explicitly select.':'Manage how this dish appears in the customer menu.')+'</p><label>Featured dish<select name="featured">'+(bulk?'<option value="keep">Keep existing</option>':'')+'<option value="yes" '+(!bulk&&item.featured?'selected':'')+'>Featured</option><option value="no" '+(!bulk&&!item.featured?'selected':'')+'>Not featured</option></select></label><label>Visibility schedule<select id="smartScheduleMode" name="schedule">'+(bulk?'<option value="keep">Keep existing</option>':'')+'<option value="clear" '+(!bulk&&!item.schedule?'selected':'')+'>Always show (manual availability still applies)</option><option value="set" '+(!bulk&&item.schedule?'selected':'')+'>Set a schedule</option></select></label><div id="smartScheduleDetails">'+smartWindowForm('schedule',bulk?null:item.schedule)+'</div>'+
 '<label>Special offer<select id="smartOfferMode" name="offer">'+(bulk?'<option value="keep">Keep existing</option>':'')+'<option value="clear" '+(!bulk&&!item.offer?'selected':'')+'>No special offer</option><option value="set" '+(!bulk&&item.offer?'selected':'')+'>Set a discounted price</option></select></label><div id="smartOfferDetails"><label>Offer price ('+esc(data.restaurant.currency)+')<input type="number" name="offerPrice" min="0" max="999999" step="'+currencyStep(data.restaurant.currency)+'" value="'+(!bulk&&item.offer?item.offer.price:'')+'"></label><label>Offer badge (optional)<input name="offerLabel" maxlength="40" placeholder="e.g. Happy hour" value="'+esc(!bulk&&item.offer?item.offer.label:'')+'"></label>'+smartWindowForm('offer',bulk?null:item.offer?.window)+'</div><p class="hint">'+(zone?'Time zone: '+esc(zone):'Set a restaurant time zone before enabling schedules or offers.')+'</p><div id="smartRuleError" class="warning-text" role="alert"></div><div class="modal-actions"><button class="btn secondary" type="button" onclick="modal.close()">Cancel</button><button class="btn">Save rules</button></div></form>',async e=>{
 e.preventDefault();if(busy||ownerRest.suspended)return;const f=new FormData(e.target),err=$('#smartRuleError');err.textContent='';
 try{const feature=f.get('featured'),scheduleMode=f.get('schedule'),offerMode=f.get('offer');if((scheduleMode==='set'||offerMode==='set')&&!zone)throw new Error('Save your restaurant time zone first.');
 const schedule=scheduleMode==='set'?readSmartWindow(f,'schedule'):null;let offer=null;
 if(offerMode==='set'){const raw=String(f.get('offerPrice')||'').trim(),price=Number(raw),step=Number(currencyStep(data.restaurant.currency));if(!raw||!Number.isFinite(price)||price<0||Math.abs(price/step-Math.round(price/step))>1e-6||items.some(i=>price>=i.price))throw new Error('The offer price must be valid and lower than every selected dish’s original price.');offer={price,label:String(f.get('offerLabel')||'').trim(),window:readSmartWindow(f,'offer')}}
 const ids=new Set(items.map(i=>i.id));data.items=data.items.map(i=>{if(!ids.has(i.id))return i;const next={...i};if(feature!=='keep'){if(feature==='yes')next.featured=true;else delete next.featured}if(scheduleMode==='set')next.schedule=schedule;else if(scheduleMode==='clear')delete next.schedule;if(offerMode==='set')next.offer=offer;else if(offerMode==='clear')delete next.offer;return next});
 if(await save()){modal.close();toast('Menu rules saved');render()}
 }catch(error){err.textContent=error.message||'Could not save rules'}});
 const sync=()=>{for(const [id,mode] of [['smartScheduleDetails','smartScheduleMode'],['smartOfferDetails','smartOfferMode']]){const el=$('#'+id);el.hidden=$('#'+mode).value!=='set';el.querySelectorAll('input,button').forEach(x=>x.disabled=el.hidden)}};$('#smartScheduleMode').onchange=sync;$('#smartOfferMode').onchange=sync;sync();
}
let publicSmartTimer=null;
function scheduleGuestRefresh(update){
 const hash=location.hash;
 const refresh=()=>{if(location.hash!==hash||!$('#foodList'))return;update();publicSmartTimer=setTimeout(refresh,30000)};
 publicSmartTimer=setTimeout(refresh,30000);
}
