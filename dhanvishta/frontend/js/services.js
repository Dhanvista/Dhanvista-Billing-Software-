window.__dvGstOn=true;window.__dvKey="";
(function(){
if(window.__dvPatch)return;window.__dvPatch=true;
var ST={"01":"Jammu & Kashmir","02":"Himachal Pradesh","03":"Punjab","04":"Chandigarh","05":"Uttarakhand","06":"Haryana","07":"Delhi","08":"Rajasthan","09":"Uttar Pradesh","10":"Bihar","11":"Sikkim","12":"Arunachal Pradesh","13":"Nagaland","14":"Manipur","15":"Mizoram","16":"Tripura","17":"Meghalaya","18":"Assam","19":"West Bengal","20":"Jharkhand","21":"Odisha","22":"Chhattisgarh","23":"Madhya Pradesh","24":"Gujarat","26":"Dadra & Nagar Haveli and Daman & Diu","27":"Maharashtra","29":"Karnataka","30":"Goa","32":"Kerala","33":"Tamil Nadu","34":"Puducherry","35":"Andaman & Nicobar","36":"Telangana","37":"Andhra Pradesh","38":"Ladakh"};
function q(s,r){return (r||document).querySelector(s)}
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function say(m,t){try{toast(m,t)}catch(e){alert(m)}}
function save(){try{localStorage.setItem(STORAGE_KEY,JSON.stringify(state))}catch(e){}try{syncToCloud()}catch(e){}}
function validG(g){
  g=(g||'').trim().toUpperCase();
  if(!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g))return false;
  var cs='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ',sum=0;
  for(var i=0;i<14;i++){var p=cs.indexOf(g[i])*(i%2===0?1:2);sum+=Math.floor(p/36)+(p%36)}
  return cs[(36-(sum%36))%36]===g[14];
}
window.dvValidGSTIN=validG;

/* ---------- GSTIN lookup in party form ---------- */
function hookGst(){
  var box=q('#modalBox');if(!box)return;
  var labels=box.querySelectorAll('.field label');
  labels.forEach(function(l){
    if(!/gst/i.test(l.textContent))return;
    var f=l.parentNode;if(f.dataset.dvGst)return;
    var inp=f.querySelector('input');if(!inp)return;
    f.dataset.dvGst='1';
    var row=document.createElement('div');row.className='dv-gst-row';
    row.innerHTML='<button type="button" class="btn btn-ghost btn-sm">Fetch GST Details</button>';
    var msg=document.createElement('div');msg.className='dv-gst-msg';
    f.appendChild(row);f.appendChild(msg);
    inp.addEventListener('input',function(){
      inp.value=inp.value.toUpperCase();msg.textContent='';
      if(inp.value.length===15&&validG(inp.value)&&(window.__dvKey||localStorage.getItem('dv_appyflow_key')))fetchGst2(inp,box,msg,row.firstChild);
    });
    row.firstChild.onclick=function(){fetchGst2(inp,box,msg,row.firstChild)};
  });
}
function setVal(box,re,val){
  if(!val)return;
  var ls=box.querySelectorAll('.field label');
  for(var i=0;i<ls.length;i++){
    if(re.test(ls[i].textContent)&&!/gst/i.test(ls[i].textContent)){
      var el=ls[i].parentNode.querySelector('input,textarea');
      if(el&&!el.value){el.value=val;el.dispatchEvent(new Event('input',{bubbles:true}))}
      return;
    }
  }
}
async function fetchGst(inp,box,msg,btn){
  var g=inp.value.trim().toUpperCase();
  msg.className='dv-gst-msg err';
  if(!validG(g)){msg.textContent='Invalid GSTIN. Please check the number.';return}
  var stName=ST[g.substr(0,2)]||'Unknown';
  var url=localStorage.getItem('dv_gst_proxy')||'';
  if(!url){
    msg.className='dv-gst-msg ok';
    msg.innerHTML='Valid GSTIN. State: '+stName+' | PAN: '+g.substr(2,10)+'<br><a href="https://razorpay.com/gst-number-search/'+g+'" target="_blank" rel="noopener">View full details online</a> &middot; <a href="https://services.gst.gov.in/services/searchtp" target="_blank" rel="noopener">Official GST Portal</a> &middot; <a href="#" id="dvSetApi">Set up API</a>';
    var sa=msg.querySelector('#dvSetApi');
    if(sa)sa.onclick=function(e){e.preventDefault();var u=prompt('Paste your GST lookup API URL:','');if(u){localStorage.setItem('dv_gst_proxy',u.trim());say('API saved. Tap Fetch again.','ok')}};
    return;
  }
  btn.disabled=true;btn.textContent='Fetching...';
  try{
    var tok=await firebase.auth().currentUser.getIdToken();
    var r=await fetch(url+(url.indexOf('?')>-1?'&':'?')+'gstin='+g,{headers:{Authorization:'Bearer '+tok}});
    if(!r.ok)throw new Error('Lookup failed ('+r.status+')');
    var d=await r.json();
    setVal(box,/name/i,d.tradeName||d.legalName);
    setVal(box,/address/i,d.address);
    msg.className='dv-gst-msg ok';
    msg.textContent=(d.legalName||'')+' | Status: '+(d.status||'Unknown')+' | State: '+stName;
  }catch(e){msg.className='dv-gst-msg err';msg.textContent=e.message||'Lookup failed'}
  btn.disabled=false;btn.textContent='Fetch GST Details';
}
async function fetchGst2(inp,box,msg,btn){
  var g=inp.value.trim().toUpperCase();
  msg.className='dv-gst-msg err';
  if(!validG(g)){msg.textContent='Invalid GSTIN. Please check the number.';return}
  var stName=ST[g.substr(0,2)]||'Unknown';
  var key=window.__dvKey||localStorage.getItem('dv_appyflow_key')||'';
  if(!key){
    msg.className='dv-gst-msg ok';
    msg.innerHTML='Valid GSTIN ('+stName+'). To auto-fill this form, add a free API key: <a href="https://appyflow.in/verify-gst/" target="_blank" rel="noopener">Get free key</a> &middot; <a href="#" id="dvSetKey">Enter key</a>';
    msg.querySelector('#dvSetKey').onclick=function(e){e.preventDefault();var k=prompt('Paste your AppyFlow key_secret:','');if(k){localStorage.setItem('dv_appyflow_key',k.trim());fetchGst2(inp,box,msg,btn)}};
    return;
  }
  btn.disabled=true;btn.textContent='Fetching...';msg.className='dv-gst-msg';msg.textContent='Fetching details...';
  function put(re,val){
    if(!val)return;
    var ls=box.querySelectorAll('.field label');
    for(var i=0;i<ls.length;i++){
      if(re.test(ls[i].textContent)&&!/gst/i.test(ls[i].textContent)){
        var el=ls[i].parentNode.querySelector('input,textarea');
        if(el){el.value=val;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))}
        return;
      }
    }
  }
  try{
    var r=await fetch('https://appyflow.in/api/verifyGST?gstNo='+g+'&key_secret='+encodeURIComponent(key));
    var d=await r.json();
    if(d.error||d.flag===false)throw new Error(d.message||'GST number not found or API key is invalid');
    var t=d.taxpayerInfo||d.data||d;
    if(t.gstin&&String(t.gstin).toUpperCase()!==g)throw new Error('The API returned details for a different GSTIN ('+t.gstin+'), so nothing was filled. Your free key may only return sample data.');
    var a=t.pradr&&t.pradr.addr?t.pradr.addr:null;
    var addr=(t.pradr&&t.pradr.adr)||(a?[a.bno,a.flno,a.bnm,a.st,a.loc,a.city,a.dst,a.stcd,a.pncd].filter(Boolean).join(', '):'');
    var nm=t.tradeNam||t.lgnm||'';
    if(!nm&&!addr)throw new Error('No details found for this GSTIN');
    put(/name/i,nm);
    put(/address/i,addr);
    var act=/active/i.test(t.sts||'');
    msg.className='dv-gst-msg '+(act?'ok':'err');
    msg.innerHTML=esc((t.lgnm||nm)+' | Status: '+(t.sts||'Unknown')+' | State: '+stName)+' &middot; <a href="#" id="dvResetKey">Change API key</a>';
    msg.querySelector('#dvResetKey').onclick=function(e){e.preventDefault();localStorage.removeItem('dv_appyflow_key');msg.textContent='API key removed. Tap Fetch again to enter a new one.'};
  }catch(e){
    msg.className='dv-gst-msg err';
    msg.textContent=(e instanceof TypeError)?'Could not reach the GST API. Check your internet connection or API key.':(e.message||'Lookup failed');
  }
  btn.disabled=false;btn.textContent='Fetch GST Details';
}
if(window.__dvGstOn){
  var mb=q('#modalBox');
  if(mb)new MutationObserver(hookGst).observe(mb,{childList:true,subtree:true});
}

/* ---------- Services module ---------- */
function svcs(){if(!Array.isArray(state.services))state.services=[];return state.services}
function show(){
  document.querySelectorAll('.page').forEach(function(p){p.classList.remove('active')});
  q('#page-services').classList.add('active');
  document.querySelectorAll('.nav-item,.bn-item').forEach(function(n){n.classList.toggle('active',n.dataset.page==='services')});
  var t=q('#pageTitle');if(t)t.textContent='Services';
  var s=q('#pageSub');if(s)s.textContent='Manage the services you sell';
  try{closeSidebar()}catch(e){}
  render();
}
function render(){
  var b=q('#svcBody');if(!b)return;
  var k=(q('#svcSearch').value||'').toLowerCase();
  var list=svcs().filter(function(s){return !k||(s.name+' '+(s.sac||'')).toLowerCase().indexOf(k)>-1});
  if(!list.length){b.innerHTML='<tr><td colspan="6"><div class="empty-state"><div class="ico">◐</div><div>No services yet</div></div></td></tr>';return}
  b.innerHTML=list.map(function(s){
    return '<tr><td data-label="Service"><b>'+esc(s.name)+'</b></td><td data-label="SAC">'+esc(s.sac||'-')+'</td><td class="num" data-label="Rate">₹'+Number(s.rate).toFixed(2)+'</td><td class="num" data-label="GST">'+Number(s.gst)+'%</td><td data-label="Billing">'+(s.inBilling?'<span class="tag tag-ok">In billing</span>':'<span class="tag tag-low">Not added</span>')+'</td><td><div class="btn-row"><button class="btn btn-ghost btn-sm" onclick="dvSvc.bill(\''+s.id+'\')">Add to Billing</button><button class="btn btn-ghost btn-sm" onclick="dvSvc.edit(\''+s.id+'\')">Edit</button><button class="btn btn-danger btn-sm" onclick="dvSvc.del(\''+s.id+'\')">Delete</button></div></td></tr>';
  }).join('');
}
function reset(){q('#svcId').value='';q('#svcName').value='';q('#svcSac').value='';q('#svcRate').value='';q('#svcGst').value='18';q('#svcSaveBtn').textContent='Save Service'}
window.dvSvc={
  save:function(){
    var name=q('#svcName').value.trim(),rate=parseFloat(q('#svcRate').value);
    if(!name||isNaN(rate)||rate<0){say('Enter a service name and a valid rate','err');return}
    var id=q('#svcId').value,o=id?svcs().find(function(x){return x.id===id}):null;
    if(!o){o={id:'s'+Date.now(),inBilling:false};svcs().push(o)}
    o.name=name;o.sac=q('#svcSac').value.trim();o.rate=rate;o.gst=parseFloat(q('#svcGst').value)||0;
    if(o.inBilling)dvSvc.bill(o.id,true);
    save();reset();render();say('Service saved','ok');
  },
  edit:function(id){
    var s=svcs().find(function(x){return x.id===id});if(!s)return;
    q('#svcId').value=s.id;q('#svcName').value=s.name;q('#svcSac').value=s.sac||'';q('#svcRate').value=s.rate;q('#svcGst').value=String(s.gst);
    q('#svcSaveBtn').textContent='Update Service';window.scrollTo({top:0,behavior:'smooth'});
  },
  del:function(id){
    if(!confirm('Delete this service?'))return;
    state.services=svcs().filter(function(x){return x.id!==id});
    if(Array.isArray(state.products))state.products=state.products.filter(function(i){return i.serviceId!==id});
    save();render();
  },
  bill:function(id,silent){
    var s=svcs().find(function(x){return x.id===id});if(!s)return;
    if(!Array.isArray(state.products))state.products=[];
    var ex=state.products.find(function(i){return i.serviceId===id});
    var it=Object.assign({},ex||{},{id:ex?ex.id:'svc_'+id,serviceId:id,name:s.name,sku:'',cat:'Services',unit:'service',stock:999999,min:0,cost:0,price:s.rate,gst:s.gst,sac:s.sac,isService:true});
    if(!ex)state.products.push(it);else Object.assign(ex,it);
    s.inBilling=true;save();render();
    try{renderPage(CUR)}catch(e){}
    if(!silent)say('Added to billing','ok');
  }
};
var nav=q('.nav [data-page="purchases"]')||q('.nav [data-page="inventory"]');
if(nav&&!q('#navServices')){
  nav.insertAdjacentHTML('afterend','<button class="nav-item" id="navServices" data-page="services"><span class="nav-ico">◐</span> Services</button>');
  q('#navServices').addEventListener('click',function(e){e.stopImmediatePropagation();show()},true);
}
var c=q('.content');
if(c&&!q('#page-services')){
  c.insertAdjacentHTML('beforeend','<section class="page" id="page-services"><div class="panel"><div class="panel-head"><div><h3>Add Service</h3><p>Services are billed like items but have no stock.</p></div></div><div class="panel-body"><input type="hidden" id="svcId"><div class="dv-svc-grid"><div class="field"><label>Service Name</label><input id="svcName" placeholder="e.g. Installation"></div><div class="field"><label>SAC Code</label><input id="svcSac" placeholder="e.g. 9987"></div><div class="field"><label>Rate (₹)</label><input type="number" id="svcRate" min="0"></div><div class="field"><label>GST %</label><select id="svcGst"><option>0</option><option>5</option><option>12</option><option selected>18</option><option>28</option></select></div></div><button class="btn btn-accent" id="svcSaveBtn" onclick="dvSvc.save()">Save Service</button></div></div><div class="panel"><div class="panel-head"><div><h3>Service List</h3></div><input type="text" id="svcSearch" class="search-in" placeholder="Search name / SAC…" oninput="dvSvc.render()"></div><div class="table-wrap"><table class="mc"><thead><tr><th>Service</th><th>SAC</th><th class="num">Rate</th><th class="num">GST</th><th>Billing</th><th>Action</th></tr></thead><tbody id="svcBody"></tbody></table></div></div></section>');
  window.dvSvc.render=render;
  var sac=q('#svcSac');
  if(sac){
    var hint=document.createElement('div');
    hint.style.cssText='font-size:11.5px;color:var(--muted);margin-top:4px';
    sac.parentNode.appendChild(hint);
    sac.addEventListener('change',async function(){
      var k=window.__dvKey||localStorage.getItem('dv_appyflow_key'),cd=sac.value.trim();
      hint.textContent='';
      if(!k||!/^[0-9]{4,8}$/.test(cd))return;
      try{
        var r=await fetch('https://appyflow.in/api/hsn_code_details?hsn_code='+cd+'&key_secret='+encodeURIComponent(k));
        var d=await r.json();
        if(d.error)return;
        hint.textContent=(d.description||'')+' | GST: '+String(d.rate_revision||d.rate||'-').replace(/\s+/g,' ');
      }catch(e){}
    });
  }
}
})();
