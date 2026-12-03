(function(){
'use strict';

var CONFIG_URL = 'https://raw.githubusercontent.com/Abhiks239/DhanviRetails/main/dhanvishta-config.json';

function isAdmin(){ return false; }
try { localStorage.removeItem('admin_pwd'); localStorage.removeItem('isAdmin'); } catch(e){}

var remoteCfg = null;

function fetchRemoteConfig() {
  return fetch(CONFIG_URL + '?t=' + Date.now(), {cache:'no-store'})
    .then(function(r){ if (!r.ok) throw 0; return r.json(); })
    .then(function(cfg){
      remoteCfg = cfg;
      try { localStorage.setItem('remoteCfg', JSON.stringify(cfg)); } catch(e){}
      applyRemoteConfig(cfg);
      return cfg;
    })
    .catch(function(){
      try { remoteCfg = JSON.parse(localStorage.getItem('remoteCfg') || 'null'); } catch(e){}
      return remoteCfg;
    });
}

function applyRemoteConfig(cfg) {
  if (!cfg) return;
  var myEmail = (localStorage.getItem('userEmail') || '').toLowerCase();
  var amAdmin = isAdmin();

  if (!amAdmin && myEmail && Array.isArray(cfg.blocked) &&
      cfg.blocked.map(function(x){return String(x).toLowerCase();}).indexOf(myEmail) !== -1) {
    if (!document.getElementById('blockedScreen')) {
      var d = document.createElement('div');
      d.id = 'blockedScreen';
      d.style.cssText = 'position:fixed;inset:0;background:#12103a;z-index:999999;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;text-align:center;color:#fff;font-family:system-ui,sans-serif';
      d.innerHTML =
        '<div style="font-size:52px;margin-bottom:16px">🚫</div>' +
        '<h2 style="font-size:20px;margin-bottom:10px;font-weight:800">Account Suspended</h2>' +
        '<p style="color:#a5b4fc;font-size:13px;margin-bottom:22px;max-width:340px;line-height:1.7">Your account has been blocked by the administrator. Please contact support to restore access.</p>' +
        '<a href="tel:9555613854" style="display:block;width:100%;max-width:300px;padding:13px;border-radius:10px;background:#4f46e5;color:#fff;text-decoration:none;font-weight:700;margin-bottom:10px">📞 Call Support</a>' +
        '<a href="https://wa.me/919555613854" target="_blank" style="display:block;width:100%;max-width:300px;padding:13px;border-radius:10px;background:#059669;color:#fff;text-decoration:none;font-weight:700">💬 WhatsApp Support</a>';
      document.body.appendChild(d);
    }
    return;
  }

  if (cfg.broadcast && !amAdmin) {
    var key = 'bcSeen_' + (cfg.updated || 'x');
    if (!localStorage.getItem(key)) {
      setTimeout(function(){
        try {
          if (window.openModal && window.closeModal) {
            openModal('📢 Announcement',
              '<p style="font-size:14px;line-height:1.7;white-space:pre-wrap">' + cfg.broadcast + '</p>',
              '<button class="btn btn-accent" onclick="localStorage.setItem(\'' + key + '\',\'1\');closeModal()">Got it</button>');
          } else if (window.toast) toast(cfg.broadcast, 'ok');
        } catch(e){}
      }, 1800);
    }
  }
}

var DEFAULT_ACCOUNTS = [
  {id:'cash',name:'Cash in Hand',type:'asset'}, {id:'bank',name:'Bank / UPI',type:'asset'},
  {id:'receivable',name:'Accounts Receivable',type:'asset'}, {id:'inventory',name:'Inventory',type:'asset'},
  {id:'input-gst',name:'Input GST Receivable',type:'asset'}, {id:'payable',name:'Accounts Payable',type:'liability'},
  {id:'output-gst',name:'Output GST Payable',type:'liability'}, {id:'opening-equity',name:'Opening Balance Equity',type:'equity'},
  {id:'sales',name:'Sales Revenue',type:'income'}, {id:'stock-gain',name:'Stock Adjustment Gain',type:'income'},
  {id:'cogs',name:'Cost of Goods Sold',type:'expense'}, {id:'operating-expense',name:'Operating Expenses',type:'expense'},
  {id:'stock-loss',name:'Stock Adjustment Loss',type:'expense'}
];
var ACC_TYPES = ['asset','liability','equity','income','expense'];
function ensureAccounts() {
  if (!Array.isArray(state.chartAccounts)) state.chartAccounts = [];
  var changed = false;
  DEFAULT_ACCOUNTS.forEach(function(a) {
    if (!state.chartAccounts.some(function(x){return x.id === a.id;})) {
      state.chartAccounts.push({id:a.id,name:a.name,type:a.type,openingDebit:0,openingCredit:0,system:true});
      changed = true;
    }
  });
  if (!state.accountingSettings) state.accountingSettings = {};
  if (!state.accountingSettings.startDate) {
    state.accountingSettings.startDate = accDate(new Date());
    changed = true;
  }
  if (!Array.isArray(state.journalEntries)) state.journalEntries = [];
  if (changed && typeof saveState === 'function') {
    if (typeof cloudLoaded !== 'undefined' && cloudLoaded) saveState();
    else {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
      catch (e) { console.error('Could not save accounting defaults locally:', e); }
    }
  }
}
function accEscape(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});
}
function accFmt(value) {
  return '₹' + Number(value || 0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
}
function accRound(value) {
  return Math.round((Number(value||0)+Number.EPSILON)*100)/100;
}
function accDate(value) {
  if (!value) return '';
  var d = new Date(value);
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
}
function injectAccounting() {
  if (document.getElementById('page-accounting')) return;
  var nav = document.querySelector('.nav');
  if (nav && !document.querySelector('[data-page="accounting"]')) {
    var lbl = document.createElement('div'); lbl.className = 'nav-label'; lbl.textContent = 'Accounting'; nav.appendChild(lbl);
    var b = document.createElement('button'); b.className = 'nav-item'; b.dataset.page = 'accounting'; b.innerHTML = '<span class="nav-ico">▩</span> Accounting'; nav.appendChild(b);
  }
  var content = document.querySelector('.content');
  if (!content) return;
  var sec = document.createElement('section'); sec.className = 'page'; sec.id = 'page-accounting';
  sec.innerHTML =
    '<div class="panel"><div class="panel-head"><div><h3>Double-entry accounting</h3><p>Set an accounting start date, enter opening balances, and review balanced reports. Opening balances are the position immediately before that date.</p></div><div class="btn-row"><label>Start date <input type="date" id="accStart" class="search-in"></label><label>From <input type="date" id="accFrom" class="search-in"></label><label>As of / To <input type="date" id="accTo" class="search-in"></label></div></div></div>' +
    '<div class="report-grid" id="accTabs">' +
      '<button class="rep-btn active" data-acc="trial">Trial Balance</button><button class="rep-btn" data-acc="pl">Profit & Loss</button>' +
      '<button class="rep-btn" data-acc="bs">Balance Sheet</button><button class="rep-btn" data-acc="journal">Journal Register</button>' +
      '<button class="rep-btn" data-acc="daybook">Day Book</button><button class="rep-btn" data-acc="accounts">Chart & Opening Balances</button>' +
    '</div>' +
    '<div class="panel"><div class="panel-head"><div><h3 id="accTitle">Trial Balance</h3></div><div class="btn-row"><button class="btn btn-ghost btn-sm" onclick="accPrint()">Print</button><button class="btn btn-ghost btn-sm" onclick="accExport()">Export CSV</button></div></div><div id="accOutput"></div></div>' +
    '<div class="panel" id="manualJournalPanel"><div class="panel-head"><div><h3>Manual journal entry</h3><p>Debits and credits must balance before saving</p></div></div><div class="panel-body"><div class="form-row"><div class="field"><label>Date</label><input id="journalDate" type="date"></div><div class="field"><label>Narration / reference</label><input id="journalNarration" maxlength="160"></div></div><div id="journalLines"></div><div class="btn-row"><button class="btn btn-ghost btn-sm" onclick="addAccLine()">Add line</button><button class="btn btn-accent btn-sm" onclick="saveAccJournal()">Save journal entry</button></div><div id="journalBalance" class="account-note"></div></div></div>';
  content.appendChild(sec);
  ensureAccounts();
}
window.ensureAccountingAccounts = ensureAccounts;

function accountOptions(selected) {
  return state.chartAccounts.map(function(a){return '<option value="'+accEscape(a.id)+'" '+(a.id===selected?'selected':'')+'>'+accEscape(a.name)+' · '+accEscape(a.type)+'</option>';}).join('');
}
function addAccLine(accountId) {
  var wrap = document.getElementById('journalLines'), row = document.createElement('div');
  row.className = 'account-journal-line';
  row.innerHTML = '<select class="acc-line-account">'+accountOptions(accountId || 'cash')+'</select><input class="acc-line-dr" type="number" min="0" step="0.01" placeholder="Debit"><input class="acc-line-cr" type="number" min="0" step="0.01" placeholder="Credit"><button type="button" class="btn btn-danger btn-sm" aria-label="Remove line">×</button>';
  row.querySelector('button').onclick = function(){if(wrap.children.length>2){row.remove();updateJournalBalance();}};
  row.querySelectorAll('input').forEach(function(input){input.addEventListener('input',updateJournalBalance);});
  wrap.appendChild(row); updateJournalBalance();
}
function updateJournalBalance() {
  var dr = 0, cr = 0;
  document.querySelectorAll('.acc-line-dr').forEach(function(x){dr += Number(x.value)||0;});
  document.querySelectorAll('.acc-line-cr').forEach(function(x){cr += Number(x.value)||0;});
  var el = document.getElementById('journalBalance');
  if (el) el.textContent = 'Debit: '+accFmt(dr)+' · Credit: '+accFmt(cr)+' · Difference: '+accFmt(Math.abs(dr-cr));
}
function saveAccJournal() {
  var date = document.getElementById('journalDate').value, narration = document.getElementById('journalNarration').value.trim(), lines = [];
  document.querySelectorAll('#journalLines .account-journal-line').forEach(function(row){
    lines.push({accountId:row.querySelector('.acc-line-account').value,debit:Number(row.querySelector('.acc-line-dr').value)||0,credit:Number(row.querySelector('.acc-line-cr').value)||0});
  });
  lines.forEach(function(l){l.debit=accRound(l.debit);l.credit=accRound(l.credit);});
  var debit = accRound(lines.reduce(function(n,l){return n+l.debit;},0)), credit = accRound(lines.reduce(function(n,l){return n+l.credit;},0));
  if (!date || date < state.accountingSettings.startDate || !narration || lines.length < 2 || lines.some(function(l){return l.debit<0||l.credit<0||(l.debit>0)===(l.credit>0);}) || Math.abs(debit-credit)>0.001) {
    return toast('Enter a valid date, narration and at least two balanced debit/credit lines', 'err');
  }
  state.journalEntries.push({id:'je'+Date.now(),date:new Date(date+'T12:00:00').toISOString(),narration:narration,lines:lines});
  saveState(); document.getElementById('journalNarration').value=''; document.getElementById('journalLines').innerHTML=''; addAccLine('cash'); addAccLine('opening-equity'); accShow(); toast('Journal entry saved', 'ok');
}
function saveAccountSettings() {
  var start = document.getElementById('accStart').value;
  if (!start) return toast('Choose an accounting start date', 'err');
  var pending = [], changes = [], names = [];
  document.querySelectorAll('#accAccountsBody tr').forEach(function(row) {
    var debit = Number(row.querySelector('.acc-opening-dr').value)||0, credit = Number(row.querySelector('.acc-opening-cr').value)||0;
    var acct = state.chartAccounts.find(function(a){return a.id===row.dataset.accountId;});
    var name = row.querySelector('.acc-name').value.trim();
    if (!name || names.indexOf(name.toLowerCase()) !== -1) changes.push(name || 'Account name');
    names.push(name.toLowerCase());
    if (debit < 0 || credit < 0 || (debit > 0 && credit > 0) || (acct && (acct.type==='income'||acct.type==='expense') && (debit>0||credit>0))) changes.push(name);
    pending.push({row:row,debit:debit,credit:credit,name:name});
  });
  if (changes.length) return toast('Account names must be unique; use one non-negative opening side and balance-sheet accounts only: '+changes.join(', '), 'err');
  if (state.journalEntries.some(function(e){return accDate(e.date)<start;})) return toast('Start date cannot be after a saved manual journal entry', 'err');
  pending.forEach(function(entry) {
    var acct = state.chartAccounts.find(function(a){return a.id===entry.row.dataset.accountId;});
    if (!acct) return;
    acct.openingDebit = entry.debit; acct.openingCredit = entry.credit;
    acct.name = entry.name;
  });
  state.accountingSettings.startDate = start;
  saveState(); accShow(); toast('Chart and opening balances saved', 'ok');
}
function saveAccountingStartDate() {
  var start = document.getElementById('accStart').value;
  if (!start) return;
  if (state.journalEntries.some(function(e){return accDate(e.date)<start;})) {
    document.getElementById('accStart').value = state.accountingSettings.startDate;
    return toast('Start date cannot be after a saved manual journal entry', 'err');
  }
  state.accountingSettings.startDate = start;
  if (document.getElementById('accFrom').value < start) document.getElementById('accFrom').value = start;
  saveState(); accShow();
}
function addChartAccount() {
  var name = document.getElementById('newAccName').value.trim(), type = document.getElementById('newAccType').value;
  if (!name) return toast('Enter an account name', 'err');
  if (state.chartAccounts.some(function(a){return a.name.toLowerCase()===name.toLowerCase();})) return toast('Account name already exists', 'err');
  state.chartAccounts.push({id:'custom_'+Date.now(),name:name,type:type,openingDebit:0,openingCredit:0});
  document.getElementById('newAccName').value = '';
  document.getElementById('journalLines').innerHTML = '';
  addAccLine('cash'); addAccLine('opening-equity');
  saveState(); accShow();
}
function makeAccountingEntries(cutoff) {
  var entries = [], start = state.accountingSettings.startDate;
  function push(date, reference, narration, lines) {
    var day = accDate(date);
    if (day < start || day > cutoff || !lines.length) return;
    entries.push({date:date,reference:reference||'',narration:narration||'',lines:lines});
  }
  (state.bills||[]).forEach(function(b) {
    var tax = Number(b.tax)||0, net = Math.max(0,(Number(b.total)||0)-tax), customer = b.customer && b.customer.name || 'Walk-in';
    push(b.date,b.id,'Sales invoice · '+customer,[{accountId:'receivable',debit:Number(b.total)||0},{accountId:'sales',credit:Math.max(0,net)},{accountId:'output-gst',credit:tax}]);
    var cogs = (b.items||[]).reduce(function(n,i){return n+(Number(i.cost)||0)*(Number(i.qty)||0);},0);
    if (cogs > 0) push(b.date,b.id,'Cost of goods sold · '+customer,[{accountId:'cogs',debit:cogs},{accountId:'inventory',credit:cogs}]);
    (b.payments||[]).forEach(function(p) {
      var cashAccount = p.mode === 'Bank' ? 'bank' : 'cash';
      push(p.date,b.id,'Sales receipt · '+customer,[{accountId:cashAccount,debit:Number(p.amount)||0},{accountId:'receivable',credit:Number(p.amount)||0}]);
    });
  });
  (state.purchases||[]).forEach(function(p) {
    var total = Number(p.cost)||0, tax = Number(p.tax)||0, inventory = Number(p.inventoryCost);
    if (!Number.isFinite(inventory)) inventory = Math.max(0,total-tax);
    push(p.date,p.invoiceNo||p.id,'Purchase invoice · '+(p.vendor||p.name||''),[
      {accountId:'inventory',debit:inventory},{accountId:'input-gst',debit:tax},{accountId:'payable',credit:total}
    ]);
    (p.payments||[]).forEach(function(pay) {
      push(pay.date,p.invoiceNo||p.id,'Supplier payment · '+(p.vendor||p.name||''),[
        {accountId:'payable',debit:Number(pay.amount)||0},{accountId:pay.mode==='Bank'?'bank':'cash',credit:Number(pay.amount)||0}
      ]);
    });
  });
  (state.expenses||[]).forEach(function(e) {
    push(e.date,e.id,'Expense · '+(e.cat||'Expense')+(e.note?' · '+e.note:''),[
      {accountId:'operating-expense',debit:Number(e.amount)||0},{accountId:e.mode==='Bank'?'bank':'cash',credit:Number(e.amount)||0}
    ]);
  });
  (state.stockMovements||[]).forEach(function(m) {
    var amount = Math.abs(Number(m.quantity)||0)*(Number(m.unitCost)||0);
    if (!amount || (m.source!=='opening' && m.source!=='adjustment')) return;
    if (m.source==='opening') push(m.date,m.reference,'Opening stock · '+(m.item||''),[{accountId:'inventory',debit:amount},{accountId:'opening-equity',credit:amount}]);
    else if (m.quantity>0) push(m.date,m.reference,'Stock increase · '+(m.item||''),[{accountId:'inventory',debit:amount},{accountId:'stock-gain',credit:amount}]);
    else push(m.date,m.reference,'Stock loss / adjustment · '+(m.item||''),[{accountId:'stock-loss',debit:amount},{accountId:'inventory',credit:amount}]);
  });
  (state.journalEntries||[]).forEach(function(e){push(e.date,e.id,e.narration,e.lines||[]);});
  return entries.sort(function(a,b){return new Date(a.date)-new Date(b.date);});
}
function openingBalances() {
  var balances = {};
  state.chartAccounts.forEach(function(a){balances[a.id]=accRound((Number(a.openingDebit)||0)-(Number(a.openingCredit)||0));});
  var difference = accRound(Object.keys(balances).reduce(function(n,id){return n+balances[id];},0));
  balances['opening-equity'] = accRound((balances['opening-equity']||0)-difference);
  return balances;
}
function accBalances(entries) {
  var balances = openingBalances();
  entries.forEach(function(e){(e.lines||[]).forEach(function(l){balances[l.accountId]=accRound((balances[l.accountId]||0)+(Number(l.debit)||0)-(Number(l.credit)||0));});});
  return balances;
}
function renderAccountsTab() {
  var openingDifference = state.chartAccounts.reduce(function(n,a){return n+(Number(a.openingDebit)||0)-(Number(a.openingCredit)||0);},0);
  var plug = -accRound(openingDifference);
  var rows = state.chartAccounts.map(function(a) {
    return '<tr data-account-id="'+accEscape(a.id)+'"><td><input class="search-in acc-name" value="'+accEscape(a.name)+'" '+(a.system?'':'')+'></td><td>'+accEscape(a.type)+'</td><td><input class="search-in acc-opening-dr" type="number" min="0" step="0.01" value="'+(Number(a.openingDebit)||0)+'"></td><td><input class="search-in acc-opening-cr" type="number" min="0" step="0.01" value="'+(Number(a.openingCredit)||0)+'"></td></tr>';
  }).join('');
  return '<div class="panel-body"><p class="account-note">Enter opening balances as of the day before the accounting start date. Opening Balance Equity is automatically adjusted to keep the opening trial balance balanced.</p><div class="account-note">Opening balance equity adjustment: '+accFmt(Math.abs(plug))+' '+(plug<0?'credit':'debit')+'</div><div class="table-wrap"><table><thead><tr><th>Account name</th><th>Type</th><th class="num">Opening debit</th><th class="num">Opening credit</th></tr></thead><tbody id="accAccountsBody">'+rows+'</tbody></table></div><div class="btn-row" style="padding-top:12px"><button class="btn btn-accent btn-sm" onclick="saveAccountSettings()">Save chart / balances</button></div><hr style="margin:18px 0;border-color:var(--line)"><div class="form-row"><div class="field"><label>New account name</label><input id="newAccName"></div><div class="field"><label>Account type</label><select id="newAccType">'+ACC_TYPES.map(function(t){return '<option value="'+t+'">'+t+'</option>';}).join('')+'</select></div><div class="field" style="align-self:end"><button class="btn btn-ghost" onclick="addChartAccount()">Add account</button></div></div></div>';
}
function accShow() {
  if (typeof state === 'undefined' || !document.getElementById('accOutput')) return;
  ensureAccounts();
  var from = document.getElementById('accFrom').value, to = document.getElementById('accTo').value, start = state.accountingSettings.startDate;
  var activeBtn = document.querySelector('#accTabs .rep-btn.active'), type = activeBtn ? activeBtn.dataset.acc : 'trial';
  if (from && from < start) from = start;
  var entries = makeAccountingEntries(to || '9999-12-31'), inPeriod = entries.filter(function(e){var d=accDate(e.date);return (!from||d>=from)&&(!to||d<=to);});
  var balances = accBalances(entries), html = '', title = activeBtn ? activeBtn.textContent : 'Trial Balance';
  var account = function(id){return state.chartAccounts.find(function(a){return a.id===id;})||{id:id,name:id,type:'expense'};};
  function totalsFor(list, accountType, startDate, endDate) {
    var result = {};
    list.forEach(function(e){var date=accDate(e.date);if((startDate&&date<startDate)||(endDate&&date>endDate))return;(e.lines||[]).forEach(function(l){var a=account(l.accountId);if(a.type!==accountType)return;result[a.id]=accRound((result[a.id]||0)+(Number(l.credit)||0)-(Number(l.debit)||0));});});
    return result;
  }
  if (type === 'accounts') {
    html = renderAccountsTab();
    document.getElementById('manualJournalPanel').style.display='none';
  } else if (type === 'trial') {
    document.getElementById('manualJournalPanel').style.display='block';
    var rows = state.chartAccounts.map(function(a){var bal=balances[a.id]||0;return {name:a.name,dr:Math.max(0,bal),cr:Math.max(0,-bal)};}).filter(function(r){return r.dr>0.005||r.cr>0.005;});
    var debit=rows.reduce(function(n,r){return n+r.dr;},0),credit=rows.reduce(function(n,r){return n+r.cr;},0);
    html='<div class="account-note">Balances include opening balances and all posted transactions from '+accEscape(start)+' through '+accEscape(to||'today')+'.</div><div class="table-wrap"><table><thead><tr><th>Account</th><th class="num">Debit</th><th class="num">Credit</th></tr></thead><tbody>'+rows.map(function(r){return '<tr><td>'+accEscape(r.name)+'</td><td class="num">'+(r.dr?accFmt(r.dr):'—')+'</td><td class="num">'+(r.cr?accFmt(r.cr):'—')+'</td></tr>';}).join('')+'</tbody><tfoot><tr><td>Total</td><td class="num">'+accFmt(debit)+'</td><td class="num">'+accFmt(credit)+'</td></tr></tfoot></table></div><div class="account-note">Difference: '+accFmt(debit-credit)+'</div>';
  } else if (type === 'pl') {
    document.getElementById('manualJournalPanel').style.display='block';
    var income=totalsFor(inPeriod,'income',from,to), expenses=totalsFor(inPeriod,'expense',from,to);
    var rows=[];
    state.chartAccounts.filter(function(a){return a.type==='income';}).forEach(function(a){if(income[a.id])rows.push([a.name,income[a.id]]);});
    state.chartAccounts.filter(function(a){return a.type==='expense';}).forEach(function(a){if(expenses[a.id])rows.push([a.name,expenses[a.id]]);});
    var net=rows.reduce(function(n,r){return n+r[1];},0);
    html='<div class="table-wrap"><table><thead><tr><th>Particulars</th><th class="num">Amount</th></tr></thead><tbody>'+rows.map(function(r){return '<tr><td>'+accEscape(r[0])+'</td><td class="num">'+(r[1]<0?'('+accFmt(-r[1])+')':accFmt(r[1]))+'</td></tr>';}).join('')+'<tr><td><b>Net Profit / (Loss)</b></td><td class="num"><b>'+accFmt(net)+'</b></td></tr></tbody></table></div>';
  } else if (type === 'bs') {
    document.getElementById('manualJournalPanel').style.display='block';
    var inc=totalsFor(entries,'income',null,to), exp=totalsFor(entries,'expense',null,to), profit=Object.keys(inc).reduce(function(n,id){return n+inc[id];},0)+Object.keys(exp).reduce(function(n,id){return n+exp[id];},0);
    var assets=state.chartAccounts.filter(function(a){return a.type==='asset';}).map(function(a){return [a.name,balances[a.id]||0];});
    var liabilities=state.chartAccounts.filter(function(a){return a.type==='liability';}).map(function(a){return [a.name,-(balances[a.id]||0)];});
    var equity=state.chartAccounts.filter(function(a){return a.type==='equity';}).map(function(a){return [a.name,-(balances[a.id]||0)];});
    equity.push(['Current earnings',profit]);
    var assetTotal=assets.reduce(function(n,r){return n+r[1];},0), leTotal=liabilities.concat(equity).reduce(function(n,r){return n+r[1];},0);
    function section(name,rows,total){return '<h4>'+name+'</h4><table class="account-summary"><tbody>'+rows.map(function(r){return '<tr><td>'+accEscape(r[0])+'</td><td class="num">'+accFmt(r[1])+'</td></tr>';}).join('')+'<tr><td><b>Total</b></td><td class="num"><b>'+accFmt(total)+'</b></td></tr></tbody></table>';}
    html='<div class="account-columns">'+section('Assets',assets,assetTotal)+section('Liabilities & equity',liabilities.concat(equity),leTotal)+'</div><div class="account-note">Balance check (Assets − Liabilities & Equity): '+accFmt(assetTotal-leTotal)+'</div>';
  } else if (type === 'journal' || type === 'daybook') {
    document.getElementById('manualJournalPanel').style.display='block';
    var shown = inPeriod.slice().reverse();
    html='<div class="table-wrap"><table><thead><tr><th>Date</th><th>Reference</th><th>Narration</th><th>Account</th><th class="num">Debit</th><th class="num">Credit</th></tr></thead><tbody>'+shown.map(function(e){return e.lines.map(function(l){return '<tr><td>'+new Date(e.date).toLocaleDateString('en-IN')+'</td><td>'+accEscape(e.reference)+'</td><td>'+accEscape(e.narration)+'</td><td>'+accEscape(account(l.accountId).name)+'</td><td class="num">'+(l.debit?accFmt(l.debit):'—')+'</td><td class="num">'+(l.credit?accFmt(l.credit):'—')+'</td></tr>';}).join('');}).join('')+'</tbody></table></div>';
  }
  document.getElementById('accOutput').innerHTML=html;
  document.getElementById('accTitle').textContent=title;
  if (type==='trial' && document.getElementById('journalLines').children.length===0) { addAccLine('cash'); addAccLine('opening-equity'); }
}

window.accShow = accShow;
window.addAccLine = addAccLine;
window.saveAccJournal = saveAccJournal;
window.saveAccountSettings = saveAccountSettings;
window.addChartAccount = addChartAccount;
window.saveAccountingStartDate = saveAccountingStartDate;
window.accPrint = function(){
  if (typeof printDoc !== 'function') return;
  var nm = (typeof state !== 'undefined' && state.settings) ? state.settings.name : '';
  var title = (document.getElementById('accTitle') || {}).textContent || 'Accounting';
  var body = (document.getElementById('accOutput') || {}).innerHTML || '';
  var h = '<!DOCTYPE html><html><head><title>'+accEscape(title)+'</title><style>body{font-family:Arial;margin:20px;font-size:12px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #ccc;padding:6px}.num{text-align:right}h2{margin-bottom:4px}</style></head><body><h2>'+accEscape(nm)+'</h2><b>'+accEscape(title)+'</b>'+body+'</body></html>';
  printDoc(h);
};
window.accExport = function() {
  var table = document.querySelector('#accOutput table');
  if (!table) return toast('No accounting report to export', 'err');
  var csv = Array.prototype.map.call(table.querySelectorAll('tr'),function(row){
    return Array.prototype.map.call(row.querySelectorAll('th,td'),function(cell){
      var value=cell.innerText.replace(/\s+/g,' ').trim();
      if (/^[\s]*[=+\-@]/.test(value)) value="'"+value;
      return '"'+value.replace(/"/g,'""')+'"';
    }).join(',');
  }).join('\r\n');
  var link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));
  link.download = 'dhanvishta-accounting.csv';
  link.click(); URL.revokeObjectURL(link.href);
};

function hookNav() {
  var accBtn = document.querySelector('[data-page="accounting"]');
  if (accBtn && !accBtn.dataset.hooked) {
    accBtn.dataset.hooked = '1';
    accBtn.addEventListener('click', function(e){
      e.stopImmediatePropagation();
      var pages = document.querySelectorAll('.page');
      for (var i=0;i<pages.length;i++) pages[i].classList.remove('active');
      var pg = document.getElementById('page-accounting');
      if (pg) pg.classList.add('active');
      var nis = document.querySelectorAll('.nav-item');
      for (var j=0;j<nis.length;j++) nis[j].classList.remove('active');
      accBtn.classList.add('active');
      var t = document.getElementById('pageTitle'); if (t) t.textContent = 'Accounting';
      var s = document.getElementById('pageSub'); if (s) s.textContent = 'Advanced reports';
      try { if (typeof closeSidebar === 'function') closeSidebar(); } catch(x){}
      ensureAccounts();
      document.getElementById('accStart').value = state.accountingSettings.startDate;
      document.getElementById('accFrom').value = document.getElementById('accFrom').value || state.accountingSettings.startDate;
      document.getElementById('accTo').value = document.getElementById('accTo').value || new Date().toISOString().slice(0,10);
      document.getElementById('journalDate').value = document.getElementById('journalDate').value || accDate(new Date());
      accShow();
    }, true);
  }
  var tabs = document.querySelectorAll('#accTabs .rep-btn');
  for (var k=0;k<tabs.length;k++) {
    (function(b){
      if (b.dataset.hooked) return;
      b.dataset.hooked = '1';
      b.addEventListener('click', function(){
        var all = document.querySelectorAll('#accTabs .rep-btn');
        for (var i=0;i<all.length;i++) all[i].classList.remove('active');
        b.classList.add('active');
        accShow();
      });
    })(tabs[k]);
  }
  ['accFrom','accTo'].forEach(function(id){
    var el = document.getElementById(id);
    if (el && !el.dataset.hooked) { el.dataset.hooked='1'; el.addEventListener('change', accShow); }
  });
  var startEl = document.getElementById('accStart');
  if (startEl && !startEl.dataset.hooked) { startEl.dataset.hooked='1'; startEl.addEventListener('change', saveAccountingStartDate); }
}

function boot() {
  fetchRemoteConfig();
  setInterval(fetchRemoteConfig, 30*60*1000);
  setTimeout(function(){
    injectAccounting();
    hookNav();
    if (window.CUR === 'accounting') accShow();
  }, 800);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}

var _rp = window.renderPage;
if (typeof _rp === 'function') {
  window.renderPage = function(p){
    _rp.apply(this, arguments);
    if (p === 'accounting') setTimeout(accShow, 50);
    setTimeout(function(){ injectAccounting(); hookNav(); }, 80);
  };
}

})();
