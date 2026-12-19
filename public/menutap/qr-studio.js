/* QR Studio — local rendering and printing, using permanent restaurant menu links. */
const QR_DESIGNS={
 classic:{label:'Classic table card',w:900,h:1200,sub:'Portrait · 9 × 12 cm',paper:'#fffdf7',font:'Georgia'},
 sticker:{label:'Minimal sticker',w:1000,h:1000,sub:'Square · 7 × 7 cm',paper:'#ffffff',font:'Arial'},
 poster:{label:'Restaurant poster',w:900,h:1273,sub:'A4 portrait · margins',paper:'#f5f8f4',font:'Georgia'}
};
let qrStudio=null,qrToolsPromise=null;
function loadQRTools(){if(window.MenuTapQRTools)return Promise.resolve();if(qrToolsPromise)return qrToolsPromise;qrToolsPromise=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='/menutap/qr-tools.js';script.onload=resolve;script.onerror=()=>{script.remove();qrToolsPromise=null;reject(new Error('Unable to load QR export tools. Refresh to retry.'))};document.head.append(script)});return qrToolsPromise}
function qrLuminance(hex){if(!/^#[0-9a-f]{6}$/i.test(hex))return NaN;const rgb=hex.slice(1).match(/../g).map(s=>parseInt(s,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]}
function qrContrast(fg,bg){const a=qrLuminance(fg),b=qrLuminance(bg);return (b+.05)/(a+.05)}
function qrSafeColors(fg,bg){return qrLuminance(bg)>=.8&&qrContrast(fg,bg)>=7}
function qrStudioUrl(table){return menuUrl(table)+(table?'&':'?')+'source=qr'}
function qrMatrix(url){const code=new QRCode(-1,QRLevel.H);code.addData(url);code.make();const n=code.getModuleCount();return Array.from({length:n},(_,y)=>Array.from({length:n},(_,x)=>code.isDark(y,x)))}
function qrRenderRaw(matrix,fg,bg,pixels=1000){
 const canvas=document.createElement('canvas'),n=matrix.length,unit=Math.max(1,Math.floor(pixels/(n+8)));canvas.width=canvas.height=(n+8)*unit;const ctx=canvas.getContext('2d',{willReadFrequently:true});
 ctx.fillStyle=bg;ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle=fg;
 for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(matrix[y][x])ctx.fillRect((x+4)*unit,(y+4)*unit,unit,unit);
 return canvas;
}
function qrSvg(matrix,fg,bg){
 if(!qrSafeColors(fg,bg))throw new Error('Choose high-contrast QR colors.');
 const n=matrix.length,sz=n+8;let path='';
 for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(matrix[y][x])path+='M'+(x+4)+' '+(y+4)+'h1v1h-1z';
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+sz+' '+sz+'" width="1000" height="1000" shape-rendering="crispEdges"><rect width="'+sz+'" height="'+sz+'" fill="'+bg+'"/><path fill="'+fg+'" d="'+path+'"/></svg>';
}
function qrVerified(canvas,url){
 const decoder=window.MenuTapQRTools?.decode;if(!decoder)return false;const ctx=canvas.getContext('2d'),image=ctx.getImageData(0,0,canvas.width,canvas.height);return decoder(image.data,image.width,image.height,{inversionAttempts:'dontInvert'})?.data===url;
}
function qrFitText(ctx,text,maxWidth,maxSize,minSize,font,weight='bold'){
 let size=maxSize;ctx.font=weight+' '+size+'px '+font;while(size>minSize&&ctx.measureText(text).width>maxWidth){size-=2;ctx.font=weight+' '+size+'px '+font}
 if(ctx.measureText(text).width>maxWidth){while(text.length>1&&ctx.measureText(text+'…').width>maxWidth)text=Array.from(text).slice(0,-1).join('');text+='…'}return text
}
function qrDrawCard(raw,s,table){
 const d=QR_DESIGNS[s.design],canvas=document.createElement('canvas');canvas.width=d.w;canvas.height=d.h;const c=canvas.getContext('2d');const w=d.w,h=d.h,sticker=s.design==='sticker',poster=s.design==='poster';
 c.fillStyle=d.paper;c.fillRect(0,0,w,h);
 c.fillStyle=s.fg;c.fillRect(0,0,w,sticker?16:24);
 if(!sticker){c.strokeStyle=s.fg;c.lineWidth=3;c.strokeRect(24,24,w-48,h-48)}
 c.textAlign='center';c.textBaseline='middle';c.fillStyle=s.fg;
 if(s.logoImage){const im=s.logoImage,max=sticker?84:125,ratio=Math.min(max/im.naturalWidth,max/im.naturalHeight);if(ratio>0)c.drawImage(im,(w-im.naturalWidth*ratio)/2,(sticker?68:85)-im.naturalHeight*ratio/2,im.naturalWidth*ratio,im.naturalHeight*ratio)}
 const name=qrFitText(c,s.restaurant,w-90,poster?62:sticker?52:62,26,d.font);c.fillText(name,w/2,sticker?151:187);
 const headline=qrFitText(c,s.headline,w-100,sticker?42:49,22,'Arial');c.fillText(headline,w/2,sticker?211:269);
 // Integer scaling maintains crisp modules and the four-module quiet zone.
 const moduleCount=s.matrixSize+8,maxQR=sticker?570:poster?635:620,unit=Math.max(1,Math.floor(maxQR/moduleCount)),qrSize=unit*moduleCount;const posY=sticker?267:poster?340:333;
 c.imageSmoothingEnabled=false;c.drawImage(raw,Math.round((w-qrSize)/2),posY,qrSize,qrSize);c.imageSmoothingEnabled=true;
 const label=table?'TABLE '+table:(s.footer||'YOUR MENU, ONE SCAN AWAY');
 c.fillStyle=s.fg;const labelText=qrFitText(c,label,w-100,sticker?40:47,20,'Arial');c.fillText(labelText,w/2,sticker?885:poster?1058:1040);
 if(!sticker){c.fillStyle='#42534b';c.font='24px Arial';const sub=table?s.footer:'Open your phone camera to scan';c.fillText(qrFitText(c,sub,w-110,26,16,'Arial','normal'),w/2,poster?1127:1105)}
 c.fillStyle='#52655b';c.font='20px Arial';c.fillText('ZapMenu',w/2,h-34);
 return canvas;
}
function qrRenderBundle(s,table,validate=true){
 const url=qrStudioUrl(table);if(!qrSafeColors(s.fg,s.bg))throw new Error('QR colors need at least 7:1 contrast and a light background.');
 const matrix=qrMatrix(url),raw=qrRenderRaw(matrix,s.fg,s.bg);const card=qrDrawCard(raw,{...s,matrixSize:matrix.length},table);
 if(validate&&(!qrVerified(raw,url)||!qrVerified(card,url)))throw new Error('Scan validation failed. Try darker colors or a shorter table label.');
 return {url,matrix,raw,card};
}
function qrStudioDownload(url,filename){const a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove()}
function qrFileStem(table){return 'zapmenu-'+(ownerRest?.slug||'restaurant')+(table?'-table-'+table.replace(/[^a-z0-9-]/gi,'-').slice(0,40):'-menu')}
function qrRange(start,end,prefix='',pad=false){
 start=Number(start);end=Number(end);if(!Number.isInteger(start)||!Number.isInteger(end)||start<1||end<start||end>9999||end-start>=100)throw new Error('Choose up to 100 tables, numbered from 1 to 9999.');
 prefix=String(prefix).trim();const width=pad?Math.max(2,String(end).length):0;const tables=Array.from({length:end-start+1},(_,i)=>prefix+String(start+i).padStart(width,'0'));if(tables.some(t=>t.length>20))throw new Error('Table labels must be 20 characters or fewer.');return tables
}
function qrPage(){
 qrStudio={rid:ownerRest.id,design:'classic',fg:qrSafeColors(data.restaurant.accent,'#ffffff')?data.restaurant.accent:'#023a29',bg:'#ffffff',restaurant:data.restaurant.name,headline:'SCAN TO VIEW MENU',footer:'Enjoy your meal',logoImage:null,current:null,token:0,working:false};
 const s=qrStudio;
 $('#content').innerHTML=heading('QR Studio','Design branded QR codes and print-ready menu cards for your restaurant.')+
 '<div class="qr-studio-layout"><div class="qr-studio-controls"><section class="panel"><h2>Menu link</h2><p class="hint">Your restaurant URL stays the same, even when your menu changes.</p><div class="formgrid"><label>QR destination<select id="studioType"><option value="general">Restaurant menu</option><option value="table">Specific table</option></select></label><label id="studioTableField" hidden>Table label<input id="studioTable" maxlength="20" placeholder="e.g. 04"></label><label>Permanent QR link<input id="qrLink" readonly></label><div class="actions"><button class="btn secondary small" id="studioCopy" onclick="copyQR()">Copy link</button><a class="btn secondary small" id="studioOpen" target="_blank" rel="noopener">Open menu</a></div></div></section>'+
 '<section class="panel"><h2>Design</h2><div class="qr-designs">'+Object.entries(QR_DESIGNS).map(([id,d])=>'<button type="button" data-design="'+id+'" class="qr-design '+(id==='classic'?'selected':'')+'"><span class="qr-mini qr-mini-'+id+'"><span></span><i></i><span></span></span><b>'+d.label+'</b><small>'+d.sub+'</small></button>').join('')+'</div><div class="formgrid"><div class="studio-colors"><label>QR & branding color<input id="studioFg" type="color" value="'+s.fg+'"></label><label>QR background<input id="studioBg" type="color" value="#ffffff"></label></div><label>Restaurant name<input id="studioName" maxlength="80" value="'+esc(s.restaurant)+'"></label><label>Headline<input id="studioHeadline" maxlength="45" value="'+s.headline+'"></label><label>Footer message<input id="studioFooter" maxlength="60" value="'+s.footer+'"></label><label>Logo (optional)<input id="studioLogo" type="file" accept="image/jpeg,image/png,image/webp"></label><div class="actions">'+(safePhoto(data.restaurant.logo)?'<button class="btn secondary small" onclick="studioUseBrandLogo()">Use saved logo</button>':'')+'<button class="btn secondary small" onclick="studioRemoveLogo()">Remove logo</button></div><p class="hint">Logos sit above the QR, never over its modules. Local logo selections are used for this design only.</p></div></section>'+
 '<section class="panel"><h2>Bulk table codes</h2><p class="hint">Generate a multi-page PDF of up to 100 numbered table cards.</p><div class="studio-colors"><label>First table<input id="studioFirst" type="number" min="1" max="9999" step="1" value="1"></label><label>Last table<input id="studioLast" type="number" min="1" max="9999" step="1" value="12"></label></div><div class="formgrid"><label>Optional prefix<input id="studioPrefix" maxlength="12" placeholder="e.g. Patio-"></label><label class="check"><input id="studioPad" type="checkbox" checked> Use padded numbers (01, 02…)</label><button id="studioBulk" class="btn" onclick="studioPDF(true)">Download table cards PDF</button><p id="studioBulkStatus" class="hint" role="status"></p></div></section></div>'+
 '<aside class="qr-studio-side"><section class="studio-preview"><div class="studio-preview-title"><h2>Live preview</h2><span id="studioStatus" class="status off">Checking…</span></div><div class="studio-canvas-wrap"><canvas id="studioCanvas" aria-label="Preview of printable QR card"></canvas></div><p class="hint" id="studioCheck" role="status"></p></section><section class="panel studio-downloads"><h2>Downloads</h2><div class="studio-download-grid"><button class="btn" data-qr-download onclick="studioDownload(\'card\')">Card PNG</button><button class="btn secondary" data-qr-download onclick="studioDownload(\'png\')">QR PNG</button><button class="btn secondary" data-qr-download onclick="studioDownload(\'svg\')">QR SVG</button><button class="btn secondary" data-qr-download onclick="studioPDF(false)">Print PDF</button></div><p class="hint">PNG is ready to share; SVG is a scalable QR for designers. PDFs place high-resolution card images on A4 paper; SVG is the vector QR. Print a test and scan it before mass printing.</p></section></aside></div>';
 $('#studioType').value=tableNum?'table':'general';$('#studioTable').value=tableNum;
 for(const id of ['studioType','studioTable','studioFg','studioBg','studioName','studioHeadline','studioFooter'])$('#'+id).oninput=studioQueue;
 $('#studioLogo').onchange=e=>{const file=e.target.files[0];if(file){if(file.size>5000000||!/^image\/(jpeg|png|webp)$/.test(file.type)){toast('Choose JPG, PNG or WebP under 5 MB.');return}const url=URL.createObjectURL(file);studioLoadLogo(url,true)}};
 document.querySelectorAll('.qr-design').forEach(el=>el.onclick=()=>{s.design=el.dataset.design;document.querySelectorAll('.qr-design').forEach(x=>x.classList.toggle('selected',x===el));studioQueue()});
 document.querySelectorAll('[data-qr-download]').forEach(x=>x.disabled=true);$('#studioBulk').disabled=true;loadQRTools().then(()=>{if(qrStudio===s&&location.hash==='#qr')studioUpdate()}).catch(e=>{if(qrStudio===s&&location.hash==='#qr'){$('#studioStatus').textContent='Unavailable';$('#studioCheck').textContent=e.message}});
}
function studioQueue(){const s=qrStudio;if(!s||s.working)return;clearTimeout(s.timer);$('#studioStatus').textContent='Checking…';$('#studioStatus').className='status off';s.current=null;document.querySelectorAll('[data-qr-download]').forEach(x=>x.disabled=true);$('#studioBulk').disabled=true;s.timer=setTimeout(()=>{if(qrStudio===s&&location.hash==='#qr')studioUpdate()},120)}
function studioRead(){const s=qrStudio;const isTable=$('#studioType').value==='table';$('#studioTableField').hidden=!isTable;tableNum=isTable?$('#studioTable').value.trim():'';s.fg=$('#studioFg').value;s.bg=$('#studioBg').value;s.restaurant=$('#studioName').value.trim()||data.restaurant.name;s.headline=$('#studioHeadline').value.trim()||'SCAN TO VIEW MENU';s.footer=$('#studioFooter').value.trim();return isTable}
function studioUpdate(){const s=qrStudio;if(!s||s.working||location.hash!=='#qr'||!window.MenuTapQRTools)return;const isTable=studioRead(),status=$('#studioStatus'),info=$('#studioCheck');s.current=null;const url=qrStudioUrl(tableNum);$('#qrLink').value=url;$('#studioOpen').href=url;$('#studioCopy').disabled=isTable&&!tableNum;if(isTable&&!tableNum)$('#studioOpen').removeAttribute('href');let ready=false;
 try{if(isTable&&!tableNum)throw new Error('Enter a table label.');const b=qrRenderBundle(s,tableNum);s.current=b;const c=$('#studioCanvas');c.width=b.card.width;c.height=b.card.height;c.getContext('2d').drawImage(b.card,0,0);ready=true;status.textContent='Scan check passed';status.className='status';info.textContent=(ownerRest.published&&!ownerRest.suspended?'QR decodes to your live menu.':'QR decodes correctly, but your menu is not publicly available yet.')+' Contrast '+qrContrast(s.fg,s.bg).toFixed(1)+':1.'}
 catch(e){status.textContent='Check needed';status.className='status off';info.textContent=e.message||'Unable to generate QR.';const c=$('#studioCanvas');c.width=600;c.height=600;const ctx=c.getContext('2d');ctx.fillStyle='#f4f6f2';ctx.fillRect(0,0,600,600);ctx.fillStyle='#42534b';ctx.font='26px Arial';ctx.textAlign='center';ctx.fillText('Adjust the design to preview',300,300)}
 document.querySelectorAll('[data-qr-download]').forEach(x=>x.disabled=!ready);$('#studioBulk').disabled=!ready;
}
function studioLoadLogo(url,revoke=false){const s=qrStudio,token=++s.token;const im=new Image();if(!revoke)im.crossOrigin='anonymous';im.onload=()=>{if(revoke)URL.revokeObjectURL(url);if(qrStudio!==s||s.token!==token||location.hash!=='#qr')return;s.logoImage=im;studioQueue()};im.onerror=()=>{if(revoke)URL.revokeObjectURL(url);if(qrStudio===s&&s.token===token)toast('Logo could not be loaded. Try a local image.')};im.src=url}
function studioUseBrandLogo(){const url=safePhoto(data.restaurant.logo);if(url)studioLoadLogo(url)}
function studioRemoveLogo(){if(!qrStudio)return;qrStudio.token++;qrStudio.logoImage=null;$('#studioLogo').value='';studioQueue()}
function studioDownload(kind){const s=qrStudio;if(!s?.current||s.working)return;const b=s.current,stem=qrFileStem(tableNum);if(kind==='svg'){const url=URL.createObjectURL(new Blob([qrSvg(b.matrix,s.fg,s.bg)],{type:'image/svg+xml'}));qrStudioDownload(url,stem+'.svg');setTimeout(()=>URL.revokeObjectURL(url),1000)}else qrStudioDownload((kind==='card'?b.card:b.raw).toDataURL('image/png'),stem+(kind==='card'?'-card':'-qr')+'.png');toast('Download ready')}
async function studioPDF(bulk){
 const s=qrStudio;if(!s?.current||s.working)return;const PDF=window.MenuTapQRTools?.PDF;if(!PDF){toast('PDF export unavailable. Try refreshing.');return}
 let tables;try{tables=bulk?qrRange($('#studioFirst').value,$('#studioLast').value,$('#studioPrefix').value,$('#studioPad').checked):[tableNum]}catch(e){toast(e.message);return}
 const status=$('#studioBulkStatus');s.working=true;setBusy(true);status.textContent='Preparing '+tables.length+' card(s)…';
 try{const doc=new PDF({unit:'mm',format:'a4',orientation:'portrait',compress:true});let perPage,cols,cardW,cardH;
 const d=QR_DESIGNS[s.design];if(s.design==='poster'){perPage=1;cols=1;cardW=190;cardH=cardW*d.h/d.w}else if(s.design==='sticker'){perPage=6;cols=2;cardW=70;cardH=70}else{perPage=4;cols=2;cardW=90;cardH=120}
 if(!bulk){perPage=1;cols=1}const gap=5,marginX=(210-(cols*cardW+(cols-1)*gap))/2;const rows=Math.ceil(perPage/cols),marginY=(297-(rows*cardH+(rows-1)*gap))/2;
 for(let i=0;i<tables.length;i++){if(qrStudio!==s||location.hash!=='#qr'||ownerRest?.id!==s.rid)throw new Error('Export cancelled because the workspace changed.');if(i&&i%perPage===0)doc.addPage();const b=bulk?qrRenderBundle(s,tables[i]):s.current,pos=i%perPage,x=marginX+(pos%cols)*(cardW+gap),y=marginY+Math.floor(pos/cols)*(cardH+gap);doc.addImage(b.card.toDataURL('image/png'),'PNG',x,y,cardW,cardH);doc.setDrawColor(180);doc.setLineWidth(.15);doc.rect(x,y,cardW,cardH);status.textContent='Prepared '+(i+1)+' of '+tables.length+' cards';if(i%3===0)await new Promise(r=>setTimeout(r,0))}
 doc.save(qrFileStem(bulk?'':tableNum)+(bulk?'-table-cards':'-print')+'.pdf');status.textContent='PDF downloaded.';toast('Print PDF ready')
 }catch(e){status.textContent=e.message||'PDF export failed.';toast(e.message||'PDF export failed.')}finally{s.working=false;setBusy(false);if(qrStudio===s&&location.hash==='#qr')studioUpdate()}
}
