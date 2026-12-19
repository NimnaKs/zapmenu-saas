/* V5 spreadsheet menu import: files are parsed locally, writes use existing RLS and optimistic version checks. */
const IMPORT_FIELDS=['Item ID','Item name','Category','Description','Price','Available','Image URL','Image filename','Dietary labels','Currency'];
const IMPORT_ALIASES={
 id:['itemid','id','sku'],name:['itemname','name','dishname','dish','productname'],category:['category','categoryname'],description:['description','details'],price:['price','amount'],available:['available','availability','status'],image:['imageurl','photourl','image'],filename:['imagefilename','photofilename','filename'],labels:['dietarylabels','labels','dietary'],currency:['currency','currencycode']
};
const headerKey=x=>String(x??'').replace(/^\uFEFF/,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const importKey=(name,category)=>JSON.stringify([String(name).trim().toLowerCase(),String(category).trim().toLowerCase()]);
function publicImageUrl(value){
 if(typeof value!=='string'||value.length>500)return '';
 try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||!u.hostname.includes('.')||u.hostname.endsWith('.localhost')||u.hostname.endsWith('.local')||u.hostname.endsWith('.internal')||/^\d+(\.\d+){3}$/.test(u.hostname)||u.port)return '';return u.href.length<=500?u.href:''}catch{return ''}
}
function parseCSV(text){
 text=text.replace(/^\uFEFF/,'');const rows=[];let row=[],field='',quoted=false,closed=false;
 const first=text.split(/\r?\n/,1)[0],delimiter=first.includes(',')?',':first.includes(';')?';':first.includes('\t')?'\t':',';
 const next=()=>{row.push(field);field='';closed=false};
 const finish=()=>{next();rows.push(row);row=[];if(rows.length>2002)throw new Error('Import at most 2,000 rows at a time.')};
 for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++}else{quoted=false;closed=true}}else field+=c;continue}
 if(c===delimiter){next();continue}if(c==='\r'||c==='\n'){if(c==='\r'&&text[i+1]==='\n')i++;finish();continue}
 if(closed)throw new Error('Invalid CSV: unexpected text after closing quote.');
 if(c==='"'){if(field)throw new Error('Invalid CSV quote.');quoted=true}else field+=c;
 }
 if(quoted)throw new Error('Invalid CSV: unclosed quote.');if(row.length||field||closed)finish();return rows;
}
function spreadsheetRows(matrix){
 const start=matrix.findIndex(r=>r.some(v=>String(v??'').trim()));if(start<0)throw new Error('The spreadsheet is empty.');
 const headers=matrix[start].map(headerKey),mapping={};
 for(const [field,aliases] of Object.entries(IMPORT_ALIASES)){const matches=headers.map((h,i)=>aliases.includes(h)?i:-1).filter(i=>i>=0);if(matches.length>1)throw new Error('Multiple columns match '+field+'.');mapping[field]=matches[0]??-1}
 for(const f of ['name','category','price'])if(mapping[f]<0)throw new Error('Required columns: Item name, Category and Price.');
 const rows=[];for(let i=start+1;i<matrix.length;i++){if(!matrix[i].some(v=>String(v??'').trim()))continue;
 const r={row:i+1};for(const [f,col] of Object.entries(mapping)){r[f]=col<0?'':String(matrix[i][col]??'').trim()}rows.push(r)}
 if(!rows.length)throw new Error('No menu items found.');if(rows.length>2000)throw new Error('Import at most 2,000 rows at a time.');return rows;
}
function validateImport(rows,menu,mode,files,paid){
 const existing=new Map(),ids=new Map(menu.items.map(i=>[String(i.id),i])),categories=new Map(menu.categories.map(c=>[c.toLowerCase(),c])),seen=new Set(),used=new Set(),result=[];let adds=0,updates=0;
 for(const i of menu.items){const k=importKey(i.name,i.category);existing.set(k,existing.has(k)?null:i)}
 const labelNames=new Map(Object.entries(LABELS).flatMap(([k,v])=>[[headerKey(k),k],[headerKey(v),k]]));
 for(const r of rows){
 const errors=[],warnings=[];let matched=null;const k=importKey(r.name,r.category);
 if(mode==='update'){if(r.id){matched=ids.get(r.id);if(!matched)errors.push('Item ID not found in your menu')}else if(existing.has(k)){matched=existing.get(k);if(!matched)errors.push('Multiple existing dishes match; use Item ID')}}
 else if(existing.has(k))errors.push('Already exists; choose add/update mode');
 if(seen.has(k))errors.push('Duplicate dish in file');seen.add(k);if(matched&&used.has(matched.id))errors.push('Same item selected twice');if(matched)used.add(matched.id);
 if(!r.name||r.name.length>80)errors.push('Name required (1–80 characters)');
 if(!r.category||r.category.length>40||r.category.toLowerCase()==='all')errors.push('Valid category required (1–40 characters)');
 if(r.description.length>240)errors.push('Description exceeds 240 characters');
 const price=Number(r.price),step=Number(currencyStep(menu.restaurant.currency));
 if(!/^\d+(?:\.\d+)?$/.test(r.price)||!Number.isFinite(price)||price<0||price>999999||Math.abs(price/step-Math.round(price/step))>1e-6)errors.push('Enter a valid numeric price in '+menu.restaurant.currency);
 if(r.currency&&r.currency.toUpperCase()!==menu.restaurant.currency)errors.push('Currency differs from restaurant setting');
 const av=r.available.toLowerCase(),yes=['yes','true','1','available'],no=['no','false','0','unavailable','sold out','soldout'];
 if(av&&!yes.includes(av)&&!no.includes(av))errors.push('Available must be Yes or No');
 let image=matched?.image||'';if(r.image&&r.filename)errors.push('Use either URL or filename, not both');
 if(r.image){image=publicImageUrl(r.image);if(!image)errors.push('Image URL must be a public HTTPS link')}
 if(r.filename){const file=files.get(r.filename.toLowerCase());if(!file)warnings.push('Matching photo not selected; existing image kept or left blank');else if(file.size>5000000||!/^image\/(jpeg|png|webp)$/.test(file.type))errors.push('Photo must be JPG, PNG or WebP under 5 MB')}
 let labels=matched?.labels||[];if(r.labels){const parts=r.labels.split(/[|;,]/).map(s=>s.trim()).filter(Boolean);labels=parts.map(x=>labelNames.get(headerKey(x)));if(labels.some(x=>!x))errors.push('Unknown dietary label');labels=[...new Set(labels.filter(Boolean))]}
 const category=categories.get(r.category.toLowerCase())||r.category;if(!errors.length&&!categories.has(r.category.toLowerCase()))categories.set(r.category.toLowerCase(),category);
 if(matched?.offer&&Number.isFinite(price)&&price<=matched.offer.price)warnings.push('Regular price is not above the offer price; the offer will be removed');if(!errors.length){if(matched)updates++;else adds++}
 result.push({r,errors,warnings,matched,item:{...normalizeSmartItem(matched?{...matched,price}:null),name:r.name,category,description:r.description,price,available:av?yes.includes(av):matched?.available??true,image,labels,translations:matched?.translations||{}}});
 }
 // Prevent rename collisions with other existing menu items, even when using IDs.
 for(const x of result){if(x.errors.length)continue;const same=menu.items.filter(i=>importKey(i.name,i.category)===importKey(x.item.name,x.item.category)&&i.id!==x.matched?.id);if(same.length)x.errors.push('Name/category conflicts with another item')}
 adds=result.filter(x=>!x.errors.length&&!x.matched).length;updates=result.filter(x=>!x.errors.length&&x.matched).length;const globalErrors=[];const cap=paid?2000:Math.max(menu.items.length,10);if(menu.items.length+adds>cap)globalErrors.push('This import would exceed your '+cap+' item limit.');if(categories.size>100)globalErrors.push('Maximum 100 categories.');
 return {result,adds,updates,globalErrors,categories:[...categories.values()]};
}
// Quote every field and prevent spreadsheet formula interpretation on export.
function csvCell(value){let s=String(value??'');if(/^[\s]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'}
function csvDocument(rows){return '\uFEFF'+rows.map(r=>r.map(csvCell).join(',')).join('\r\n')}
function downloadCSV(filename,rows){const url=URL.createObjectURL(new Blob([csvDocument(rows)],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function downloadImportTemplate(){downloadCSV('menutap-menu-template.csv',[IMPORT_FIELDS,['','Chicken Burger','Mains','Grilled chicken and lettuce','12.00','Yes','','chicken.jpg','',''],['','Iced Coffee','Drinks','Espresso over ice','4.50','Yes','','','','']])}
function exportMenuCSV(){if(!ownerRest||!user)return;downloadCSV('menutap-'+ownerRest.slug+'.csv',[IMPORT_FIELDS,...data.items.map(i=>[i.id,i.name,i.category,i.description,i.price,i.available?'Yes':'No',publicImageUrl(i.image),'',i.labels.join('|'),data.restaurant.currency])]);}
let importState=null;
function importScreen(){
 importState={rows:[],files:new Map(),mode:'add',rid:ownerRest.id,version:ownerRest.version,loading:false,name:''};
 $('#content').innerHTML=heading('Bulk menu import','Upload a spreadsheet, review your dishes and import them together.','<button class="btn secondary" onclick="exportMenuCSV()">Export menu CSV</button>')+
 '<div class="import-intro panel"><div><h2>1. Choose your menu file</h2><p>CSV or Excel (.xlsx), first worksheet, up to 2,000 rows and 5 MB. Use the template to get started.</p><button class="btn secondary small" onclick="downloadImportTemplate()">Download CSV template</button> <a class="btn secondary small" href="assets/menu-import-template.xlsx" download>Excel template</a></div><label class="import-drop" id="importDrop"><b>Choose CSV or Excel file</b><span>or drop your file here</span><input id="importFile" type="file" accept=".csv,.xlsx"></label></div>'+
 '<div class="panel import-photos"><h2>2. Attach dish photos (optional)</h2><p>Use <b>Image URL</b> for links to publicly accessible HTTPS photos, or <b>Image filename</b> (e.g. chicken.jpg) and select matching photos here. Links load from third-party hosts; use your own uploaded images for privacy and reliability. No picture is required. Embedded Excel pictures are not imported. Up to 100 photos per import.</p><label>Choose matching photos<input id="importPhotos" type="file" multiple accept="image/jpeg,image/png,image/webp"></label><p id="photoCount" class="hint">No photos selected.</p></div>'+
 '<div class="panel"><h2>3. Review & import</h2><label>Import mode<select id="importMode"><option value="add">Add new dishes only</option><option value="update">Add or update matching dishes</option></select></label><p class="hint">Updates match Item ID first, otherwise name + category. Existing translations and photos are kept unless a replacement is supplied. Blank description clears it; blank availability retains the existing value. Dietary labels must be verified.</p><p id="importMessage" class="hint" role="status">Select a spreadsheet to start.</p><div id="importReview"></div></div>';
 const file=$('#importFile'),drop=$('#importDrop');file.onchange=()=>file.files[0]&&readMenuSpreadsheet(file.files[0]);drop.ondragover=e=>{e.preventDefault();drop.classList.add('dragging')};drop.ondragleave=()=>drop.classList.remove('dragging');drop.ondrop=e=>{e.preventDefault();drop.classList.remove('dragging');if(e.dataTransfer.files[0])readMenuSpreadsheet(e.dataTransfer.files[0])};
 $('#importPhotos').onchange=e=>{const list=[...e.target.files];if(list.length>100||list.reduce((n,f)=>n+f.size,0)>100000000){e.target.value='';importState.files=new Map();$('#photoCount').textContent='Select up to 100 photos, with a combined limit of 100 MB.';drawImportReview();return}const m=new Map();for(const f of list){const k=f.name.toLowerCase();if(m.has(k)){e.target.value='';importState.files=new Map();$('#photoCount').textContent='Photo filenames must be unique. Select again.';drawImportReview();return}m.set(k,f)}importState.files=m;$('#photoCount').textContent=m.size+' photos selected.';drawImportReview()};
 $('#importMode').onchange=e=>{importState.mode=e.target.value;drawImportReview()};
 if(ownerRest.suspended){file.disabled=true;$('#importPhotos').disabled=true;$('#importMessage').textContent='Your restaurant is suspended. Imports are disabled.'}
}
async function readMenuSpreadsheet(file){
 const state=importState;if(!state||state.loading||busy||ownerRest?.suspended)return;state.loading=true;state.rows=[];$('#importReview').innerHTML='';$('#importMessage').textContent='Reading spreadsheet…';
 try{if(file.size>5000000)throw new Error('Choose a spreadsheet under 5 MB.');let matrix;
 if(/\.csv$/i.test(file.name))matrix=parseCSV(await file.text());else if(/\.xlsx$/i.test(file.name)){if(!window.readMenuXlsx)throw new Error('Excel reader unavailable. Save your workbook as CSV and try again.');matrix=await window.readMenuXlsx(file)}else throw new Error('Choose a CSV or XLSX file.');
 if(importState!==state||location.hash!=='#import')return;state.rows=spreadsheetRows(matrix);state.name=file.name;$('#importMessage').textContent=state.name+' · '+state.rows.length+' rows';drawImportReview();
 }catch(e){if(importState===state&&location.hash==='#import')$('#importMessage').textContent=e.message||'Could not open spreadsheet.'}finally{state.loading=false}
}
function drawImportReview(){
 const s=importState,el=$('#importReview');if(!s||!el||!s.rows.length)return;
 const v=validateImport(s.rows,data,s.mode,s.files,isPaid()),bad=v.result.filter(x=>x.errors.length).length;
 el.innerHTML='<div class="import-stats"><div><b>'+s.rows.length+'</b><small>Rows</small></div><div><b>'+v.adds+'</b><small>New</small></div><div><b>'+v.updates+'</b><small>Updates</small></div><div><b>'+bad+'</b><small>Invalid</small></div></div>'+v.globalErrors.map(x=>'<p class="warning-text">'+esc(x)+'</p>').join('')+
 '<div class="billing-table import-table"><table><thead><tr><th>Row</th><th>Dish</th><th>Category</th><th>Price</th><th>Photo</th><th>Validation</th><th>Action</th></tr></thead><tbody>'+v.result.map((x,i)=>'<tr><td>'+x.r.row+'</td><td>'+esc(x.r.name)+'</td><td>'+esc(x.r.category)+'</td><td>'+esc(x.r.price)+'</td><td>'+esc(x.r.filename|| (x.r.image?'HTTPS link':x.matched?.image?'Existing':'None'))+'</td><td>'+ (x.errors.length?'<span class="warning-text">'+esc(x.errors.join('; '))+'</span>':x.warnings.length?'<span class="hint">'+esc(x.warnings.join('; '))+'</span>':'<span class="status">Ready</span>')+'</td><td><button class="iconbtn" onclick="editImportRow('+i+')">Edit</button> <button class="iconbtn" onclick="removeImportRow('+i+')">Remove</button></td></tr>').join('')+'</tbody></table></div><div class="actions import-bottom"><p class="hint">Existing QR links will remain unchanged. If your menu is published, saved updates are immediately visible.</p><button id="commitImport" class="btn" '+(bad||v.globalErrors.length||ownerRest.suspended?'disabled':'')+' onclick="commitMenuImport()">Import '+s.rows.length+' dishes</button></div>';
}
function editImportRow(i){const s=importState,r=s?.rows[i];if(!r)return;const labels={id:'Item ID (optional)',name:'Dish name',category:'Category',description:'Description',price:'Price',available:'Available (Yes/No)',image:'Public HTTPS image URL',filename:'Matching filename',labels:'Dietary labels separated by |',currency:'Currency (optional)'};
 showModal('Edit spreadsheet row '+r.row,'<form class="formgrid">'+Object.entries(labels).map(([key,label])=>'<label>'+label+'<input name="'+key+'" value="'+esc(r[key])+'"></label>').join('')+'<div class="modal-actions"><button type="button" class="btn secondary" onclick="modal.close()">Cancel</button><button class="btn">Apply</button></div></form>',e=>{e.preventDefault();const f=new FormData(e.target);for(const k of Object.keys(labels))r[k]=String(f.get(k)||'').trim();modal.close();drawImportReview()})
}
function removeImportRow(i){importState.rows.splice(i,1);if(!importState.rows.length)$('#importReview').innerHTML='<p>No rows remaining. Choose another file.</p>';else drawImportReview()}
async function commitMenuImport(){
 const s=importState;if(!s||busy||s.loading||!ownerRest||!canEditWorkspace()||workspaceFrozen()||s.rid!==ownerRest.id||s.version!==ownerRest.version)return;
 const v=validateImport(s.rows,data,s.mode,s.files,isPaid());if(!v.result.length||v.globalErrors.length||v.result.some(x=>x.errors.length))return;
 if(!confirm('Import '+v.adds+' new and '+v.updates+' updated dishes? '+(ownerRest.published?'Your live menu will change immediately.':'Your menu stays unpublished.')))return;
 const b=$('#commitImport');b.disabled=true;s.loading=true;setBusy(true);
 const snapshot=structuredClone(data);let maxId=Math.max(Date.now(),...snapshot.items.map(i=>i.id));const uploaded=new Map(),creation=[];let writeAttempted=false;
 try{
 for(const x of v.result){const filename=x.r.filename.toLowerCase(),file=s.files.get(filename);if(file){$('#importMessage').textContent='Uploading '+file.name+'…';if(!uploaded.has(filename))uploaded.set(filename,await uploadFoodPhoto(file));x.item.image=uploaded.get(filename)}
 const item={id:x.matched?.id??++maxId,...x.item};if(x.matched){snapshot.items=snapshot.items.map(i=>i.id===item.id?item:i)}else creation.push(item)}
 snapshot.items.push(...creation);snapshot.categories=v.categories;
 if(new TextEncoder().encode(JSON.stringify(snapshot)).length>500000)throw new Error('Menu size limit reached. Import fewer items.');
 if(!user||ownerRest?.id!==s.rid||ownerRest.version!==s.version||location.hash!=='#import')throw new Error('Workspace changed; reload and retry.');
 writeAttempted=true;const {data:row,error}=await sb.from(restaurantTable).update({menu:workspaceRole==="editor"?{...ownerRest.menu,items:snapshot.items,categories:snapshot.categories,categoryTranslations:snapshot.categoryTranslations}:snapshot,version:s.version+1}).eq('id',s.rid).eq('version',s.version).select(cols).maybeSingle();
 if(error)throw error;if(!row)throw new Error('Menu changed in another session. Reload before importing again.');
 ownerRest=normalizeWorkspaceRow(row);data=validatedMenu(row.menu);toast('Imported '+v.adds+' new and '+v.updates+' updated dishes.');go('#items');
 }catch(e){if(!writeAttempted&&uploaded.size&&user&&ownerRest?.id===s.rid){try{await sb.storage.from('menutap-food').remove([...uploaded.values()].map(url=>url.slice(storagePrefix.length)))}catch{}}if(location.hash==='#import'&&importState===s)$('#importMessage').textContent=e.message||'Import failed. No menu rows were saved.';toast(e.message||'Import failed');}
 finally{setBusy(false);s.loading=false;b.disabled=false}
}
