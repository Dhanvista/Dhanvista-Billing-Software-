function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.body.classList.remove('sidebar-open');
}
function hideSplash() {
  const s = document.getElementById('splashScreen');
  if (!s) return;
  s.classList.add('hidden');
  setTimeout(() => { s.style.display = 'none'; }, 600);
}
setTimeout(hideSplash, 2000);
window.addEventListener('load', () => setTimeout(hideSplash, 1500));
window.addEventListener('pageshow', () => setTimeout(hideSplash, 300));
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(hideSplash, 300); });

/* ================= FIREBASE BACKEND ================= */
let cloudLoaded = false;
let currentTenantId = 'me';
let cloudStoresMeta = { 'main': 'Main Store' };
let fdb = null, isPulling = false;

function setSyncStatus(cls, text) {
  const el = document.getElementById('syncStatus');
  if (el) { el.className = 'sync-status ' + cls; el.textContent = text; }
}

/* -------- FIREBASE EMAIL/PASSWORD LOGIN -------- */
function showAuthMessage(text, ok) {
  const message = document.getElementById('authMessage');
  message.textContent = text || '';
  message.className = 'auth-msg ' + (ok ? 'ok' : (text ? 'err' : ''));
}

function showAuthForm(isSignup) {
  const name = document.getElementById('authName');
  const confirmation = document.getElementById('authConfirmPassword');
  name.style.display = isSignup ? '' : 'none';
  confirmation.style.display = isSignup ? '' : 'none';
  name.required = isSignup;
  confirmation.required = isSignup;
  document.getElementById('authSubmit').textContent = isSignup ? 'Create Account' : 'Sign In';
  document.getElementById('authModeToggle').textContent = isSignup
    ? 'Already have an account? Sign in'
    : 'New customer? Create an account';
  document.getElementById('authForm').dataset.mode = isSignup ? 'signup' : 'signin';
  showAuthMessage('', false);
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  const form = document.getElementById('authForm');
  const button = document.getElementById('authSubmit');
  const email = document.getElementById('authEmail').value.trim().toLowerCase();
  const password = document.getElementById('authPassword').value;
  const isSignup = form.dataset.mode === 'signup';
  button.disabled = true;
  button.textContent = isSignup ? 'Creating account...' : 'Signing in...';
  showAuthMessage('', false);
  try {
    let user;
    if (isSignup) {
      const name = document.getElementById('authName').value.trim();
      const confirmation = document.getElementById('authConfirmPassword').value;
      if (name.length < 2) throw new Error('Enter your name.');
      if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
        throw new Error('Password must be at least 8 characters and include a letter and a number.');
      }
      if (password !== confirmation) throw new Error('Passwords do not match.');
      user = await Backend.signUp({ name: name, email: email, password: password });
    } else {
      user = await Backend.signIn(email, password);
    }
    localStorage.removeItem('authToken');
    localStorage.setItem('userEmail', user.email);
    localStorage.setItem('userName', user.name || 'User');
    localStorage.setItem('userId', user.uid);
    location.reload();
  } catch (e) {
    showAuthMessage(Backend.errorText(e), false);
    button.disabled = false;
    button.textContent = isSignup ? 'Create Account' : 'Sign In';
  }
}

function resetActivation() {
  if (!confirm('Sign out?')) return;
  Backend.signOut().then(function () {
    ['authToken','userName','userEmail','userId','userPhone','activeStoreId'].forEach(k => localStorage.removeItem(k));
    location.reload();
  }).catch(function (e) {
    console.error('Sign out failed:', e);
    toast(Backend.errorText(e), 'err');
  });
}

window.handleLogin = function () { showAuthForm(false); };
window.handleRegister = function () { showAuthForm(true); };
window.toggleRegister = () => {};
window.toggleLogin = () => {};
window.resetActivation = resetActivation;
window.resetActivationNew = resetActivation;
window.resetActivationOld = resetActivation;

const accountMenu = document.getElementById('accountMenu');
const accountMenuButton = document.getElementById('userAvatar');
const accountMenuPopup = document.getElementById('accountMenuPopup');
const accountLogoutButton = document.getElementById('accountLogoutButton');

function closeAccountMenu() {
  accountMenuPopup.hidden = true;
  accountMenuButton.setAttribute('aria-expanded', 'false');
}

accountMenuButton.addEventListener('click', function () {
  const isOpen = !accountMenuPopup.hidden;
  accountMenuPopup.hidden = isOpen;
  accountMenuButton.setAttribute('aria-expanded', String(!isOpen));
});
accountLogoutButton.addEventListener('click', function () {
  closeAccountMenu();
  resetActivation();
});
document.addEventListener('click', function (event) {
  if (!accountMenu.contains(event.target)) closeAccountMenu();
});
document.addEventListener('keydown', function (event) {
  if (event.key === 'Escape') {
    closeAccountMenu();
    accountMenuButton.focus();
  }
});

let accountProfileUnsubscribe = null;
let cloudStartedForAccount = false;

function publicHttpUrl(value) {
  if (!value) return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
  } catch (e) {
    return '';
  }
}

function accountMediaMarkup(type, rawUrl, uploadedData, contentType, altText) {
  const isImage = type === 'image' && contentType === 'image/jpeg';
  const isVideo = type === 'video' && (contentType === 'video/mp4' || contentType === 'video/webm');
  const dataUrl = typeof uploadedData === 'string'
    && uploadedData.length <= 850000
    && /^data:(image\/jpeg|video\/mp4|video\/webm);base64,[A-Za-z0-9+/]+={0,2}$/.test(uploadedData)
    ? uploadedData
    : '';
  const url = dataUrl && ((isImage && dataUrl.indexOf('data:image/jpeg;') === 0)
    || (isVideo && dataUrl.indexOf('data:' + contentType + ';') === 0))
    ? dataUrl
    : publicHttpUrl(rawUrl);
  if (!url) return '';
  if (type === 'image') {
    return '<img src="' + esc(url) + '" alt="' + esc(altText || 'Plan information') + '" style="display:block;max-width:100%;max-height:280px;margin:auto;border-radius:10px">';
  }
  if (type === 'video') {
    if (url.indexOf('data:video/') === 0) {
      return '<video src="' + esc(url) + '" controls playsinline style="display:block;width:100%;max-height:280px;border-radius:10px;background:#000"></video>';
    }
    const youtube = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/))([\w-]{11})/);
    if (youtube) {
      return '<iframe src="https://www.youtube-nocookie.com/embed/' + youtube[1] + '" title="Plan information video" style="display:block;width:100%;height:280px;border:0;border-radius:10px" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe>';
    }
    return '<video src="' + esc(url) + '" controls playsinline style="display:block;width:100%;max-height:280px;border-radius:10px;background:#000"></video>';
  }
  return '';
}

function configureFreeAd(settings) {
  const container = document.getElementById('freeAd');
  if (!settings.adEnabled) {
    container.style.display = 'none';
    return;
  }
  const mediaMarkup = accountMediaMarkup(
    settings.adMediaType,
    settings.adMediaUrl,
    settings.adMediaData,
    settings.adMediaContentType,
    'Advertisement'
  );
  const message = (settings.adMessage || '').trim();
  const adUrl = publicHttpUrl(settings.adUrl);
  if (!mediaMarkup && !message && !adUrl) {
    container.style.display = 'none';
    return;
  }
  document.getElementById('freeAdTitle').textContent = settings.adTitle || 'Sponsored';
  const media = document.getElementById('freeAdMedia');
  media.innerHTML = mediaMarkup;
  media.style.display = mediaMarkup ? 'block' : 'none';
  const text = document.getElementById('freeAdMessage');
  text.textContent = message;
  text.style.display = message ? 'block' : 'none';
  text.style.whiteSpace = 'pre-wrap';
  const link = document.getElementById('freeAdLink');
  link.href = adUrl || '#';
  link.style.display = adUrl ? 'inline-flex' : 'none';
  container.style.display = 'block';
}

function configureExpiredScreen(settings) {
  document.getElementById('expiredTitle').textContent = settings.planTitle || 'Your free plan has expired';
  document.getElementById('expiredMessage').textContent = settings.planMessage || 'Please contact us for payment and to restore access.';
  const details = document.getElementById('paymentDetails');
  const amount = Number.isFinite(Number(settings.planAmount)) && Number(settings.planAmount) >= 0
    ? Number(settings.planAmount)
    : 499;
  const amountText = 'Amount to pay: ₹' + amount.toLocaleString('en-IN');
  details.textContent = settings.paymentDetails ? amountText + '\n' + settings.paymentDetails : amountText;
  details.style.display = 'block';
  document.getElementById('expiredAmount').textContent = amountText;
  const media = document.getElementById('planMedia');
  media.innerHTML = accountMediaMarkup(settings.planMediaType, settings.planMediaUrl, settings.planMediaData, settings.planMediaContentType);
  media.style.display = media.innerHTML ? 'block' : 'none';
  const link = document.getElementById('paymentLink');
  const paymentUrl = publicHttpUrl(settings.paymentUrl);
  link.href = paymentUrl || '#';
  const customButtonText = (settings.paymentButtonText || '').trim();
  link.textContent = customButtonText
    ? (customButtonText.indexOf('₹') === -1
      ? customButtonText + ' · ₹' + amount.toLocaleString('en-IN')
      : customButtonText.replace(/₹\s*[\d,]+/, '₹' + amount.toLocaleString('en-IN')))
    : 'Pay ₹' + amount.toLocaleString('en-IN') + ' to unlock';
  link.style.display = paymentUrl ? 'block' : 'none';
}

function showUpdateNotice(settings, user) {
  if (!settings.updateMessage || !settings.updateMessage.trim()) return;
  const updated = settings.updatedAt && typeof settings.updatedAt.toMillis === 'function'
    ? settings.updatedAt.toMillis()
    : settings.updateMessage;
  const seenKey = 'updateNoticeSeen_' + user.uid + '_' + updated;
  if (localStorage.getItem(seenKey)) return;
  const message = esc(settings.updateMessage).replace(/\n/g, '<br>');
  const media = accountMediaMarkup(settings.updateMediaType, settings.updateMediaUrl, settings.updateMediaData, settings.updateMediaContentType);
  const updateUrl = publicHttpUrl(settings.updateUrl);
  const link = updateUrl
    ? '<a href="' + esc(updateUrl) + '" target="_blank" rel="noopener" class="btn btn-accent" style="text-decoration:none">Open update</a>'
    : '';
  openModal(
    esc(settings.updateTitle || 'App update'),
    (media ? '<div style="margin-bottom:12px">' + media + '</div>' : '') + '<p style="white-space:pre-wrap;line-height:1.6">' + message + '</p>',
    link + '<button class="btn btn-ghost" onclick="localStorage.setItem(\'' + seenKey + '\',\'1\');closeModal()">Close</button>'
  );
}

async function applyAccountProfile(profile, isInitial) {
  const authScreen = document.getElementById('authScreen');
  const mainApp = document.getElementById('mainApp');
  const expiredScreen = document.getElementById('expiredScreen');
  const blockedScreen = document.getElementById('blockedScreen');
  const freeAd = document.getElementById('freeAd');
  authScreen.style.display = 'none';
  mainApp.style.display = 'none';
  expiredScreen.style.display = 'none';
  blockedScreen.style.display = 'none';
  freeAd.style.display = 'none';

  if (profile.accessEnabled === false) {
    cloudStartedForAccount = false;
    blockedScreen.style.display = 'flex';
    return;
  }
  if (profile.freePlanExpired === true && profile.isPaid !== true) {
    cloudStartedForAccount = false;
    try { configureExpiredScreen(await Backend.getAppSettings('plan')); }
    catch (e) {
      console.error('Could not load plan payment details:', e);
      configureExpiredScreen({});
    }
    expiredScreen.style.display = 'flex';
    return;
  }

  mainApp.style.display = 'flex';
  const currentUser = firebase.auth().currentUser;
  const avatar = document.querySelector('.avatar');
  const name = localStorage.getItem('userName') || (currentUser && currentUser.email) || 'User';
  if (avatar) avatar.textContent = name.charAt(0).toUpperCase();

  if (profile.isPaid !== true) {
    try { configureFreeAd(await Backend.getAppSettings('ad')); }
    catch (e) {
      freeAd.style.display = 'none';
      console.error('Could not load free-user advertisement:', e);
    }
  }

  if (!cloudStartedForAccount) {
    cloudStartedForAccount = true;
    await initCloud();
    if (CUR === 'dashboard') drawSalesChart();
  }
  if (profile.updatesEnabled !== false) {
    try { showUpdateNotice(await Backend.getAppSettings('update'), currentUser); }
    catch (e) { console.error('Could not load app update notice:', e); }
  }
}

/* -------- CLOUD SYNC -------- */
async function initCloud() {
  try {
    const remote = await Backend.loadStore(currentStoreId);
    if (remote) {
      state = migrate(remote);
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch(e){}
    }
    if (typeof window.ensureAccountingAccounts === 'function') window.ensureAccountingAccounts();
    await Backend.saveStore(currentStoreId, state);
    cloudLoaded = true;
    renderPage(CUR);
    updateBadges();
    setSyncStatus('ok', '● Synced with Firebase');
  } catch (e) {
    console.error('Firebase load failed:', e);
    setSyncStatus('err', '● Firebase sync failed');
  }
}

let syncTimeout;
function syncToCloud() {
  if (!Backend.isSignedIn()) return;
  clearTimeout(syncTimeout);
  setSyncStatus('sync', '● Saving to Firebase...');
  syncTimeout = setTimeout(async () => {
    try {
      await Backend.saveStore(currentStoreId, state);
      setSyncStatus('ok', '● Saved to Firebase');
    } catch (e) {
      console.error('Firebase save failed:', e);
      setSyncStatus('err', '● Firebase save failed');
    }
  }, 1500);
}

function pullFromCloud() { return initCloud(); }
function attachRealtimeListener() {}

/* -------- BOOT -------- */
window.addEventListener('DOMContentLoaded', async () => {
  document.getElementById('authForm').addEventListener('submit', handleAuthSubmit);
  document.getElementById('authModeToggle').addEventListener('click', () => {
    showAuthForm(document.getElementById('authForm').dataset.mode !== 'signup');
  });
  showAuthForm(false);
  await Backend.ready;
  if (!Backend.isSignedIn()) {
    document.getElementById('authScreen').style.display = 'flex';
    document.getElementById('mainApp').style.display = 'none';
    return;
  }
  document.getElementById('authScreen').style.display = 'none';
  document.getElementById('mainApp').style.display = 'flex';
  try {
    const profile = await Backend.getUserProfile();
    await applyAccountProfile(profile, true);
    if (accountProfileUnsubscribe) accountProfileUnsubscribe();
    accountProfileUnsubscribe = Backend.watchUserProfile(function (updatedProfile) {
      applyAccountProfile(updatedProfile, false).catch(function (e) {
        console.error('Account status update failed:', e);
      });
    }, function (e) {
      console.error('Account status listener failed:', e);
    });
  } catch (e) {
    console.error('Could not verify account access:', e);
    document.getElementById('mainApp').style.display = 'none';
    document.getElementById('authScreen').style.display = 'flex';
    showAuthMessage('Could not verify your account. Check your internet connection and sign in again.', false);
  }
});

const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
const fmt = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtInt = (n) => Number(n || 0).toLocaleString('en-IN');
const dkey = (d) => { d = new Date(d); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const todayStr = () => dkey(new Date());
const uid = () => Math.random().toString(36).slice(2, 9);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const days = (iso) => Math.max(0, Math.floor((Date.now() - new Date(iso)) / 864e5));

function toast(msg, type = '') {
  const wrap = $('#toastWrap');
  if (wrap.children.length > 3) wrap.removeChild(wrap.firstChild);
  const el = document.createElement('div');
  el.className = 'toast ' + type; el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }, 3500);
}

let currentStoreId = localStorage.getItem('activeStoreId') || 'main';
let STORAGE_KEY = 'dhanvishta_v1_' + (localStorage.getItem('userEmail') || 'guest') + '_' + currentStoreId;
function nm(m) { return m === 'Credit' ? 'Credit' : (!m || m === 'Cash') ? 'Cash' : 'Bank'; }

function seedData() {
  return { settings: { name: 'My Business', address: '', gst: '', gstRate: 5, darkMode: false }, accountingSettings: {}, chartAccounts: [], journalEntries: [], locations: [{ id: 'main', name: 'Main Store' }], batches: [], stockMovements: [], ingredients: [], menu: [], bills: [], purchases: [], products: [], parties: [], expenses: [], services: [], heldBills: [] };
}

let state = loadState();
function loadState() {
  let s = null;
  try { const raw = localStorage.getItem(STORAGE_KEY); if (raw) s = JSON.parse(raw); } catch (e) {}
  return migrate(s || seedData());
}
function migrate(s) {
  s.settings = Object.assign({ name: 'Dhanvishta Business', address: '', gst: '', gstRate: 5, phone: '', prefix: 'INV', nextNo: 1001, footer: 'Thank you! Visit again.', logo: '', bank: '', autoBackup: true, darkMode: false }, s.settings || {});
  if (s.settings.gst === 'GSTIN') s.settings.gst = '';
  ['ingredients', 'menu', 'bills', 'purchases', 'products', 'parties', 'expenses', 'heldBills', 'services', 'locations', 'batches', 'stockMovements', 'chartAccounts', 'journalEntries'].forEach(k => s[k] = Array.isArray(s[k]) ? s[k] : []);
  s.accountingSettings = s.accountingSettings || {};
  if (!s.locations.length) s.locations.push({ id: 'main', name: 'Main Store' });
  if (!s.batches.length) {
    s.products.filter(p => !p.isService && Number(p.stock) > 0).forEach(p => {
      const batch = { id: 'legacy_' + p.id, productId: p.id, lotNo: 'Legacy stock', expiryDate: '', locationId: s.locations[0].id, quantity: Number(p.stock) || 0, unitCost: Number(p.cost) || 0, receivedAt: new Date().toISOString(), source: 'legacy' };
      s.batches.push(batch);
      s.stockMovements.push({ id: 'legacy_' + p.id, date: batch.receivedAt, productId: p.id, item: p.name, kind: 'Opening', batchId: batch.id, lotNo: batch.lotNo, locationId: batch.locationId, locationName: s.locations[0].name, quantity: batch.quantity, balance: batch.quantity, unit: p.unit || 'pcs', reference: 'Migrated existing stock', source: 'legacy' });
    });
  }
  s.batches.forEach(b => { b.quantity = Math.max(0, Number(b.quantity) || 0); });
  s.products.filter(p => !p.isService).forEach(p => {
    const lots = s.batches.filter(b => b.productId === p.id);
    if (lots.length) p.stock = lots.reduce((n, b) => n + b.quantity, 0);
    if (p.min == null) p.min = 0;
    if (p.reorderQty == null) p.reorderQty = p.min;
  });
  if (s.settings.darkMode) document.body.classList.add('dark-mode');
  else document.body.classList.remove('dark-mode');
  const dmToggle = document.getElementById('darkModeToggle');
  if(dmToggle) dmToggle.checked = s.settings.darkMode;
  s.bills.forEach(b => { b.mode = nm(b.mode); b.customer = b.customer || { name: '', phone: '' }; b.partyId = b.partyId || ''; if (!b.payments) b.payments = b.mode === 'Credit' ? [] : [{ id: 'pm' + uid(), date: b.date, amount: b.total, mode: b.mode }]; });
  s.purchases.forEach(p => { p.partyId = p.partyId || ''; p.mode = nm(p.mode); if (!p.payments) p.payments = p.mode === 'Credit' ? [] : [{ id: 'pm' + uid(), date: p.date, amount: p.cost || 0, mode: p.mode }]; });
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); } catch (e) {}
  return s;
}
function saveState() {
  try { 
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); 
    syncToCloud(); 
    if(state.settings.autoBackup !== false) triggerAutoBackup();
  } catch (e) { toast('Storage full! Please create a backup.', 'err'); }
}

const prod = (id) => state.products.find(p => p.id === id);
const party = (id) => state.parties.find(p => p.id === id);
const locationById = (id) => state.locations.find(x => x.id === id);
function stockAtLocation(productId, locationId) {
  const today = todayStr();
  return sum(state.batches.filter(b => b.productId === productId && b.locationId === locationId && (!b.expiryDate || b.expiryDate >= today)), b => b.quantity);
}
function syncProductStock(productId) {
  const p = prod(productId);
  if (p && !p.isService) p.stock = r2(sum(state.batches.filter(b => b.productId === productId), b => b.quantity));
}
function recordStockMovement(product, batch, kind, quantity, locationId, reference, note, source) {
  const location = locationById(locationId);
  state.stockMovements.push({
    id: 'sm' + uid(), date: new Date().toISOString(), productId: product.id, item: product.name,
    kind, batchId: batch ? batch.id : '', lotNo: batch ? batch.lotNo || '' : '',
    locationId, locationName: location ? location.name : 'Unknown',
    quantity: r2(quantity), balance: r2(sum(state.batches.filter(b => b.productId === product.id && b.locationId === locationId), b => b.quantity)),
    unit: product.unit || 'pcs', reference: reference || '', note: note || '', source: source || 'manual',
    unitCost: batch ? Number(batch.unitCost) || 0 : Number(product.cost) || 0
  });
}
function receiveBatch(product, quantity, details) {
  const batch = {
    id: 'bt' + uid(), productId: product.id, lotNo: details.lotNo || '', expiryDate: details.expiryDate || '',
    locationId: details.locationId, quantity: r2(quantity), unitCost: Number(details.unitCost) || 0,
    receivedAt: details.receivedAt || new Date().toISOString(), source: details.source || 'purchase'
  };
  state.batches.push(batch);
  syncProductStock(product.id);
  recordStockMovement(product, batch, details.kind || 'Purchase', quantity, details.locationId, details.reference, details.note, details.source);
  return batch;
}
function consumeBatches(product, quantity, locationId, kind, reference, note, allowExpired) {
  const today = todayStr();
  const available = state.batches.filter(b => b.productId === product.id && b.locationId === locationId && b.quantity > 0
    && (allowExpired || !b.expiryDate || b.expiryDate >= today))
    .sort((a, b) => (a.expiryDate || '9999-12-31').localeCompare(b.expiryDate || '9999-12-31') || new Date(a.receivedAt) - new Date(b.receivedAt));
  if (sum(available, b => b.quantity) + 0.0001 < quantity) return false;
  let remaining = r2(quantity), allocations = [];
  available.forEach(batch => {
    if (remaining <= 0) return;
    const used = Math.min(batch.quantity, remaining);
    batch.quantity = r2(batch.quantity - used);
    remaining = r2(remaining - used);
    allocations.push({ batchId: batch.id, quantity: r2(used), unitCost: Number(batch.unitCost) || 0 });
    recordStockMovement(product, batch, kind, -used, locationId, reference, note, kind === 'Sale' ? 'sale' : 'adjustment');
  });
  syncProductStock(product.id);
  return allocations;
}
let cart = [], discountPct = 0, paymentMode = 'Cash', activeCategory = 'All', activeReport = null, lastReport = null, outTab = 'r', CUR = 'dashboard', lastPosLocation = '';

let reportStoreFilter = 'current';
let reportState = null;
let allStoresDataCache = null;
let allStoresDataCacheTime = 0;

function rData() { return reportState || state; }

async function getAllStoresData(forceRefresh = false) {
  if (!forceRefresh && allStoresDataCache && Date.now() - allStoresDataCacheTime < 30000) return allStoresDataCache;
  if (!fdb || !currentTenantId) return { [currentStoreId]: state };
  try {
    const snap = await fdb.ref('users/' + currentTenantId + '/stores').once('value');
    const stores = snap.val() || {};
    const result = {};
    Object.keys(stores).forEach(sid => { if (stores[sid] && stores[sid].appData) result[sid] = stores[sid].appData; });
    if (currentStoreId) result[currentStoreId] = state;
    allStoresDataCache = result;
    allStoresDataCacheTime = Date.now();
    return result;
  } catch (e) { console.error('Fetch stores failed', e); return { [currentStoreId]: state }; }
}

function migrateForReport(s) {
  s.settings = Object.assign({ name: 'Business', gstRate: 5 }, s.settings || {});
  ['bills', 'purchases', 'products', 'parties', 'expenses'].forEach(k => s[k] = s[k] || []);
  s.bills.forEach(b => { b.mode = nm(b.mode); b.customer = b.customer || { name: '', phone: '' }; b.partyId = b.partyId || ''; if (!b.payments) b.payments = b.mode === 'Credit' ? [] : [{ id: 'pm' + uid(), date: b.date, amount: b.total, mode: b.mode }]; });
  s.purchases.forEach(p => { p.partyId = p.partyId || ''; p.mode = nm(p.mode); if (!p.payments) p.payments = p.mode === 'Credit' ? [] : [{ id: 'pm' + uid(), date: p.date, amount: p.cost || 0, mode: p.mode }]; });
  return s;
}

function aggregateStores(allData) {
  const agg = { settings: state.settings, products: [], parties: [], bills: [], purchases: [], expenses: [], products: [], parties: [], expenses: [], services: [], heldBills: [] };
  Object.entries(allData).forEach(([sid, raw]) => {
    if (!raw) return;
    const s = migrateForReport(JSON.parse(JSON.stringify(raw)));
    const sname = cloudStoresMeta[sid] || sid;
    s.products.forEach(p => { p._store = sname; p._sid = sid; agg.products.push(p); });
    s.parties.forEach(p => { p._store = sname; p._sid = sid; agg.parties.push(p); });
    s.bills.forEach(b => { b._store = sname; b._sid = sid; agg.bills.push(b); });
    s.purchases.forEach(p => { p._store = sname; p._sid = sid; agg.purchases.push(p); });
    s.expenses.forEach(e => { e._store = sname; e._sid = sid; agg.expenses.push(e); });
  });
  return agg;
}

window.onReportStoreChange = async (val) => {
  reportStoreFilter = val;
  if (val === 'current') {
    reportState = null;
  } else if (val === 'all') {
    toast('Sabhi stores ka data load ho raha hai...', 'ok');
    const allData = await getAllStoresData(true);
    reportState = aggregateStores(allData);
  } else {
    const allData = await getAllStoresData();
    if (allData[val]) {
      reportState = migrateForReport(JSON.parse(JSON.stringify(allData[val])));
      const sname = cloudStoresMeta[val] || val;
      reportState.products.forEach(p => p._store = sname);
      reportState.parties.forEach(p => p._store = sname);
      reportState.bills.forEach(b => b._store = sname);
      reportState.purchases.forEach(p => p._store = sname);
      reportState.expenses.forEach(e => e._store = sname);
    } else {
      reportState = null;
      toast('Is store ka data nahi mila', 'err');
    }
  }
  renderReportPartyDropdown();
  if (activeReport) showReport();
};

window.refreshStoreReports = async () => {
  allStoresDataCache = null;
  if (reportStoreFilter !== 'current') await onReportStoreChange(reportStoreFilter);
  toast('Reports refreshed', 'ok');
};

function rDocs(side) { return (side === 'r' ? rData().bills : rData().purchases).map(d => rInfo(side, d)); }
function rDueDocs(side, pid) { return rDocs(side).filter(x => x.due > 0.009 && (!pid || x.pid === pid)); }
function rInfo(side, d) {
  const total = side === 'r' ? d.total : (d.cost || 0), paid = paidOf(d);
  const pa = rData().parties.find(p => p.id === d.partyId);
  return { d, id: d.id, date: d.date, total, paid, due: r2(total - paid), pid: d.partyId || '', pname: pa ? pa.name : (side === 'r' ? (d.customer && d.customer.name) || 'Walk-in' : d.vendor || '-'), ref: side === 'r' ? d.id : 'PUR · ' + d.name, store: d._store || '' };
}
function rBookEntries(mode) {
  const rd = rData(), e = [];
  rd.bills.forEach(b => (b.payments || []).forEach(p => p.mode === mode && e.push({ d: p.date, t: 'Receipt – ' + b.id, p: rInfo('r', b).pname, i: p.amount, o: 0, store: b._store || '' })));
  rd.purchases.forEach(x => (x.payments || []).forEach(p => p.mode === mode && e.push({ d: p.date, t: 'Payment – ' + x.name, p: rInfo('p', x).pname, i: 0, o: p.amount, store: x._store || '' })));
  rd.expenses.forEach(x => x.mode === mode && e.push({ d: x.date, t: 'Expense – ' + x.cat, p: x.note || '', i: 0, o: x.amount, store: x._store || '' }));
  return e.sort((a, b) => new Date(a.d) - new Date(b.d));
}
function rLedgerRows(side, pid) {
  const ev = [];
  rDocs(side).filter(x => x.pid === pid).forEach(x => {
    ev.push({ d: x.date, t: x.ref, dr: x.total, cr: 0 });
    (x.d.payments || []).forEach(p => ev.push({ d: p.date, t: (side === 'r' ? 'Receipt' : 'Payment') + ' (' + p.mode + ')' + (p.note ? ' – ' + p.note : ''), dr: 0, cr: p.amount }));
  });
  ev.sort((a, b) => new Date(a.d) - new Date(b.d) || b.dr - a.dr);
  let bal = 0;
  return ev.map(e => { bal = r2(bal + e.dr - e.cr); return [e.d, e.t, e.dr, e.cr, bal]; });
}

const paidOf = (d) => r2(sum(d.payments || [], p => p.amount));
function info(side, d) {
  const total = side === 'r' ? d.total : (d.cost || 0), paid = paidOf(d), pa = party(d.partyId);
  return { d, id: d.id, date: d.date, total, paid, due: r2(total - paid), pid: d.partyId || '', pname: pa ? pa.name : (side === 'r' ? (d.customer && d.customer.name) || 'Walk-in' : d.vendor || '-'), ref: side === 'r' ? d.id : 'PUR · ' + d.name };
}
const docs = (side) => (side === 'r' ? state.bills : state.purchases).map(d => info(side, d));
const dueDocs = (side, pid) => docs(side).filter(x => x.due > 0.009 && (!pid || x.pid === pid));
function addPay(doc, amt, mode, date, note) {
  (doc.payments = doc.payments || []).push({ id: 'pm' + uid(), date: date ? new Date(date + 'T12:00:00').toISOString() : new Date().toISOString(), amount: r2(amt), mode, note: note || '' });
}
const statusTag = (x) => x.due <= 0.009 ? '<span class="tag tag-ok">Paid</span>' : x.paid > 0 ? `<span class="tag tag-low">Part · Due ${fmt(x.due)}</span>` : `<span class="tag tag-out">Due ${fmt(x.due)}</span>`;

const PAGE_META = { dashboard: ['Dashboard', 'Overview'], billing: ['Billing', 'POS'], inventory: ['Inventory', 'Stock'], purchases: ['Purchases', 'Inwards'], parties: ['Parties', 'Customers & Vendors'], outstanding: ['Outstanding', 'Receivables & Payables'], expenses: ['Expenses', 'Day-to-day costs'], reports: ['Reports', 'Analytics'], bills: ['History', 'Bills'], settings: ['Settings', 'Config'] };

$$('.nav-item').forEach(btn => {
  btn.addEventListener('click', () => {
    $$('.nav-item').forEach(b => b.classList.remove('active')); btn.classList.add('active');
    $$('.page').forEach(p => p.classList.remove('active')); $('#page-' + btn.dataset.page).classList.add('active');
    $('#pageTitle').textContent = PAGE_META[btn.dataset.page][0];
    $('#pageSub').textContent = PAGE_META[btn.dataset.page][1];
    closeSidebar();
    renderPage(btn.dataset.page);
  });
});
$('#hamburger').addEventListener('click', () => {
  const sb = $('#sidebar');
  sb.classList.toggle('open');
  const isOpen = sb.classList.contains('open');
  document.body.classList.toggle('sidebar-open', isOpen);
  if (isOpen) history.pushState({ sidebar: 1 }, '');
});

function renderPage(page) {
  CUR = page;
  ({ dashboard: renderDashboard, billing: renderBilling, inventory: renderInventory, purchases: renderPurchases, parties: renderParties, outstanding: renderOutstanding, expenses: renderExpenses, reports: renderReportsPage, bills: renderBillHistory, settings: renderSettings })[page]();
  updateBadges();
}

let db;
const DB_NAME = 'InvBillAutoBackupDB';
const DB_VERSION = 1;
const STORE_NAME = 'backups';
function initAutoBackupDB() {
  const req = indexedDB.open(DB_NAME, DB_VERSION);
  req.onerror = (e) => console.log("DB Error", e);
  req.onsuccess = (e) => { db = e.target.result; };
  req.onupgradeneeded = (e) => {
    db = e.target.result;
    if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: 'timestamp' });
  };
}
let abTimer;
function triggerAutoBackup() { clearTimeout(abTimer); abTimer = setTimeout(() => putBackup('auto'), 4000); }
function putBackup(kind) {
  return new Promise(res => {
    if (!db) return res(false);
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite'), st = tx.objectStore(STORE_NAME), rq = st.getAll();
      rq.onsuccess = () => {
        const all = rq.result, today = todayStr(), desc = (a, b) => b.timestamp.localeCompare(a.timestamp);
        const autos = all.filter(b => b.kind !== 'manual'), mans = all.filter(b => b.kind === 'manual');
        if (kind === 'auto') {
          autos.filter(b => dkey(b.timestamp) === today).forEach(b => st.delete(b.timestamp));
          autos.filter(b => dkey(b.timestamp) !== today).sort(desc).slice(6).forEach(b => st.delete(b.timestamp));
        } else mans.sort(desc).slice(9).forEach(b => st.delete(b.timestamp));
        st.put({ timestamp: new Date().toISOString(), kind, data: JSON.stringify(state) });
      };
      tx.oncomplete = () => { if (kind === 'auto') { localStorage.setItem('lastAutoBackup', new Date().toISOString()); if (CUR === 'settings') renderSettings(); } res(true); };
      tx.onerror = tx.onabort = () => res(false);
    } catch (e) { res(false); }
  });
}
async function manualBackup() {
  const ok = await putBackup('manual'), name = 'invbill_backup_' + todayStr() + '_' + new Date().toTimeString().slice(0, 5).replace(':', '') + '.json';
  window._bk = { json: JSON.stringify(state), name };
  openModal('💾 Manual Backup', `<p style="font-size:13px;line-height:1.7">${ok ? '✅ Backup saved inside the app.' : '⚠️ Could not save inside the app — save the file instead.'}<br>Also save the file somewhere safe.</p>`, '<button class="btn btn-accent" onclick="backupShare()">📤 Share / Save File</button><button class="btn btn-ghost" onclick="backupDownload()">⬇ Download</button>');
}
window.backupShare = async () => { const k = window._bk, f = new File([k.json], k.name, { type: 'application/json' }); if (!(await shareFile(f))) backupDownload(); };
window.backupDownload = () => { download(window._bk.name, window._bk.json, 'application/json'); toast('Downloading backup file…', 'ok'); };

function toggleAutoBackup(checkbox) {
  state.settings.autoBackup = checkbox.checked;
  saveState();
  toast(checkbox.checked ? "Auto-Backup ON" : "Auto-Backup OFF", checkbox.checked ? "ok" : "err");
}
window.toggleDarkMode = (checkbox) => {
  state.settings.darkMode = checkbox.checked;
  if(checkbox.checked) document.body.classList.add('dark-mode');
  else document.body.classList.remove('dark-mode');
  saveState();
};

function showAutoBackups() {
  if (!db) { toast('Database initializing, please try again', 'err'); return; }
  const req = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).getAll();
  req.onsuccess = () => {
    const list = req.result.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    if (!list.length) return toast('No backups found', 'err');
    const html = '<div style="display:flex;flex-direction:column;gap:10px;max-height:340px;overflow-y:auto">' + list.map(b => {
      let c = ''; try { const d = JSON.parse(b.data); c = `Bills ${(d.bills || []).length} · Items ${(d.products || []).length} · Parties ${(d.parties || []).length}`; } catch (e) {}
      const man = b.kind === 'manual';
      return `<div style="border:1px solid var(--line);padding:12px;border-radius:8px;display:flex;justify-content:space-between;align-items:center;gap:8px"><div><span class="tag ${man ? 'tag-blue' : 'tag-ok'}">${man ? 'Manual' : 'Auto'}</span> <b style="font-size:13px">${new Date(b.timestamp).toLocaleString('en-IN')}</b><div style="font-size:11px;color:var(--muted);margin-top:3px">${c} · ${(b.data.length / 1024).toFixed(0)} KB</div></div><button class="btn btn-accent btn-sm" onclick="restoreAutoBackup('${b.timestamp}')">Restore</button></div>`;
    }).join('') + '</div>';
    openModal('Select a backup to restore', html, '<button class="btn btn-ghost" onclick="closeModal()">Cancel</button>');
  };
}

window.restoreAutoBackup = async (timestamp) => {
  if (!db) return;
  if (!confirm("Are you sure you want to restore this backup?")) return;
  await putBackup('manual');
  const tx = db.transaction(STORE_NAME, 'readonly');
  const req = tx.objectStore(STORE_NAME).get(timestamp);
  req.onsuccess = () => {
    if (!req.result) return toast("Backup not found", "err");
    try {
      state = migrate(JSON.parse(req.result.data));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      toast("Data restored successfully!", "ok");
      closeModal(); location.reload();
    } catch (e) { toast("Corrupt backup file", "err"); }
  };
};
initAutoBackupDB();

function openModal(title, body, foot, wide) {
  $('#modalBox').style.maxWidth = wide ? '760px' : '460px';
  $('#modalBox').innerHTML = `<div class="modal-head"><h3>${title}</h3><button class="modal-close" onclick="closeModal()" title="Close">×</button></div><div class="modal-body">${body}</div><div class="modal-foot">${foot || ''}</div>`;
  $('#modalBackdrop').classList.add('open');
  document.body.classList.add('modal-open');
  $('#modalBox').scrollTop = 0;
}
function closeModal() { $('#modalBackdrop').classList.remove('open'); document.body.classList.remove('modal-open'); }
$('#modalBackdrop').addEventListener('mousedown', (e) => { if (e.target.id === 'modalBackdrop') closeModal(); });

function renderDashboard() {
  const B = state.bills, today = todayStr(), month = today.slice(0, 7);
  const tb = B.filter(b => dkey(b.date) === today), mb = B.filter(b => dkey(b.date).slice(0, 7) === month);
  const rec = dueDocs('r'), payb = dueDocs('p');
  const net = sum(mb, b => (b.subtotal ?? b.total) - (b.discount || 0) - sum(b.items, i => (i.cost || 0) * i.qty)) - sum(state.expenses.filter(e => dkey(e.date).slice(0, 7) === month), e => e.amount);
  const low = state.products.filter(i => !i.isService && sum(state.locations, l => stockAtLocation(i.id, l.id)) <= i.min);
  const K = (c, ico, l, v, f) => `<div class="kpi ${c}"><div class="kpi-ico">${ico}</div><div><div class="kpi-label">${l}</div><div class="kpi-value">${v}</div><div class="kpi-foot">${f}</div></div></div>`;
  $('#kpiGrid').innerHTML =
    K('', '₹', "Today's Sales", fmt(sum(tb, b => b.total)), tb.length + ' bills today') +
    K('g', '▲', 'Month Sales', fmt(sum(mb, b => b.total)), mb.length + ' bills') +
    K('r', '⇩', 'Receivable (Udhaar)', fmt(sum(rec, x => x.due)), rec.length + ' open bills') +
    K('a', '⇧', 'Payable (Vendors)', fmt(sum(payb, x => x.due)), payb.length + ' open purchases') +
    K('g', '★', 'Month Net Profit', fmt(net), 'After expenses') +
    K('b', '▦', 'Stock Value', fmt(sum(state.products.filter(i => !i.isService), i => i.stock * i.cost)), fmtInt(state.products.filter(i => !i.isService).length) + ' items') +
    K('r', '!', 'Low Stock', low.length, 'Needs reorder');
  drawSalesChart();
  $('#lowStockList').innerHTML = low.length ? low.map(i => { const available = sum(state.locations, l => stockAtLocation(i.id, l.id)); return `<div style="padding:13px 20px;border-bottom:1px solid var(--line)"><b>${esc(i.name)}</b><br><span style="font-size:11.5px;color:var(--muted)">${fmtInt(available)} ${esc(i.unit)} sellable (min ${fmtInt(i.min)})</span></div>`; }).join('') : `<div class="empty-state"><div class="ico">✓</div><div>All stock healthy</div></div>`;
  const from = dkey(Date.now() - 29 * 864e5), agg = {};
  B.filter(b => dkey(b.date) >= from).forEach(b => b.items.forEach(it => { const a = agg[it.name] = agg[it.name] || { q: 0, v: 0 }; a.q += it.qty; a.v += it.price * it.qty; }));
  $('#topItemsBody').innerHTML = Object.entries(agg).sort((a, b) => b[1].v - a[1].v).slice(0, 5).map(([n, a]) => `<tr><td>${esc(n)}</td><td class="num">${fmtInt(a.q)}</td><td class="num">${fmt(a.v)}</td></tr>`).join('') || `<tr><td colspan="3"><div class="empty-state" style="padding:24px">No sales yet</div></td></tr>`;
  const g = {}; rec.forEach(x => { const a = g[x.pid] = g[x.pid] || { pid: x.pid, n: x.pname, due: 0 }; a.due += x.due; });
  $('#debtorBody').innerHTML = Object.values(g).sort((a, b) => b.due - a.due).slice(0, 5).map(a => `<tr><td>${esc(a.n)}</td><td class="num"><b>${fmt(a.due)}</b></td><td>${a.pid ? `<button class="btn btn-green btn-sm" onclick="partyPayModal('r','${a.pid}')">Receive</button>` : ''}</td></tr>`).join('') || `<tr><td colspan="3"><div class="empty-state" style="padding:24px">No outstanding 🎉</div></td></tr>`;
}

function drawSalesChart() {
  const canvas = $('#salesChart'); if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width = canvas.getBoundingClientRect().width || 400, H = canvas.height = 200;
  ctx.clearRect(0, 0, W, H);
  const ds = [];
  for (let i = 6; i >= 0; i--) { const d = new Date(Date.now() - i * 864e5); ds.push({ k: dkey(d), l: d.toLocaleDateString('en-IN', { weekday: 'short' }), v: 0 }); }
  state.bills.forEach(b => { const d = ds.find(x => x.k === dkey(b.date)); if (d) d.v += b.total; });
  const max = Math.max(...ds.map(d => d.v), 1), bw = (W - 20) / 7, base = H - 28;
  ctx.font = '11px sans-serif'; ctx.textAlign = 'center';
  ds.forEach((d, i) => {
    const h = (d.v / max) * (base - 24), x = 10 + i * bw + bw * 0.2;
    const gr = ctx.createLinearGradient(0, base - h, 0, base); gr.addColorStop(0, '#7c3aed'); gr.addColorStop(1, '#4f46e5');
    ctx.fillStyle = gr; ctx.fillRect(x, base - h, bw * 0.6, h);
    ctx.fillStyle = '#6b7280'; ctx.fillText(d.l, x + bw * 0.3, H - 10);
    if (d.v) { ctx.fillStyle = document.body.classList.contains('dark-mode') ? '#f8fafc' : '#111827'; ctx.fillText(fmtInt(Math.round(d.v)), x + bw * 0.3, base - h - 5); }
  });
  ctx.strokeStyle = document.body.classList.contains('dark-mode') ? '#334155' : '#e5e7eb'; ctx.beginPath(); ctx.moveTo(10, base); ctx.lineTo(W - 10, base); ctx.stroke();
}

function partyOpts(kind, sel) {
  const L = state.parties.filter(p => p.type === 'Both' || p.type === (kind === 'c' ? 'Customer' : 'Vendor'));
  return `<option value="">${kind === 'c' ? 'Walk-in Customer' : '— No vendor —'}</option>` + L.map(p => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(p.name)}${p.phone ? ' · ' + esc(p.phone) : ''}</option>`).join('');
}
function fillPartySel() {
  const c = $('#custSel'), v = $('#poVendor');
  const cv = c.value, vv = v.value;
  c.innerHTML = partyOpts('c', cv); v.innerHTML = partyOpts('v', vv);
}
function fillLocationSelect(selector, selected) {
  const el = $(selector);
  if (!el) return;
  const value = selected || el.value;
  el.innerHTML = state.locations.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('');
  el.value = state.locations.some(x => x.id === value) ? value : (state.locations[0] ? state.locations[0].id : '');
}
function selectedPosLocation() {
  return $('#posLocation').value || (state.locations[0] && state.locations[0].id) || '';
}

function renderBilling() {
  fillPartySel();
  fillLocationSelect('#posLocation', $('#posLocation').value);
  const locationId = selectedPosLocation();
  if (!lastPosLocation) lastPosLocation = locationId;
  const cats = ['All', ...new Set(state.products.map(m => m.cat || 'General'))];
  $('#catTabs').innerHTML = cats.map(c => `<button class="cat-tab ${c === activeCategory ? 'active' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
  $$('#catTabs .cat-tab').forEach(tab => tab.addEventListener('click', () => { activeCategory = tab.dataset.cat; renderBilling(); }));
  const q = ($('#posSearch').value || '').toLowerCase();
  const items = state.products.filter(m => (activeCategory === 'All' || (m.cat || 'General') === activeCategory) && (!q || (m.name + ' ' + (m.sku || '')).toLowerCase().includes(q)));
  const qWrap = $('#quickAddWrap');
  if (items.length === 0 && q.length > 0) { qWrap.style.display = 'block'; $('#quickAddName').textContent = q; } else { qWrap.style.display = 'none'; }
  $('#menuGrid').innerHTML = items.map(m => { const available = m.isService ? 999999 : stockAtLocation(m.id, locationId); return `<div class="menu-card ${available > 0 ? '' : 'unavailable'}" data-id="${m.id}"><div class="menu-emoji">📦</div><div class="menu-name">${esc(m.name)}</div><div class="menu-price">${fmt(custRate(m.id, $('#custSel').value))}</div><div class="menu-cat">${m.isService ? 'Service' : fmtInt(available) + ' ' + esc(m.unit) + ' at location'}</div></div>`; }).join('') || `<div class="empty-state" style="display:${q ? 'none' : 'block'}">No items.</div>`;
  $$('.menu-card').forEach(card => card.addEventListener('click', () => addToCart(card.dataset.id)));
  renderCart();
}
$('#posSearch').addEventListener('input', renderBilling);
$('#posLocation').addEventListener('change', function() {
  const next = selectedPosLocation();
  if (cart.length && lastPosLocation && next !== lastPosLocation) {
    if (!confirm('Changing stock location will clear the current cart. Continue?')) { this.value = lastPosLocation; return; }
    cart = []; renderCart();
  }
  lastPosLocation = next; renderBilling();
});
$('#posSearch').addEventListener('keydown', e => { if (e.key !== 'Enter') return; const q = e.target.value.trim().toLowerCase(); if (!q) return; const m = state.products.find(p => p.sku && p.sku.toLowerCase() === q) || (() => { const l = state.products.filter(p => p.name.toLowerCase().includes(q) && p.stock > 0); return l.length === 1 ? l[0] : null; })(); if (m) { addToCart(m.id); e.target.value = ''; renderBilling(); } else toast('Item not found', 'err'); });

window.quickAddFromPOS = () => { const name = $('#posSearch').value.trim(); if(!name) return; itemForm('', name); };
window.holdBill = () => {
  if (!cart.length) return toast('Cart is empty', 'err');
  const b = { id: 'hold_' + uid(), date: new Date().toISOString(), locationId: selectedPosLocation(), items: JSON.parse(JSON.stringify(cart)), discountPct: discountPct, customerId: $('#custSel').value, paymentMode: paymentMode };
  state.heldBills.push(b);
  cart = []; discountPct = 0; $('#discountInput').value = 0; $('#custSel').value = '';
  saveState(); renderBilling(); toast('Bill held successfully', 'ok');
};
window.showHeldBills = () => {
  if (!state.heldBills.length) return toast('No held bills', 'err');
  const html = state.heldBills.map((b, i) => {
    const t = b.items.reduce((s, x) => s + (x.rate * x.qty), 0);
    const location = locationById(b.locationId);
    return `<div style="display:flex; justify-content:space-between; align-items:center; border:1px solid var(--line); padding:10px; border-radius:8px; margin-bottom:10px;"><div><b style="font-size:14px;">Held Bill #${i + 1}</b><div style="font-size:12px; color:var(--muted);">${new Date(b.date).toLocaleTimeString()} • ${b.items.length} items • ${esc(location ? location.name : 'Main Store')} • ₹${t.toFixed(2)}</div></div><div class="btn-row"><button class="btn btn-accent btn-sm" onclick="resumeHeldBill('${b.id}')">Resume</button><button class="btn btn-danger btn-sm" onclick="delHeldBill('${b.id}')">✕</button></div></div>`;
  }).join('');
  openModal('⏸ Held Bills', html, '<button class="btn btn-ghost" onclick="closeModal()">Close</button>');
};
window.resumeHeldBill = (id) => {
  const b = state.heldBills.find(x => x.id === id); if(!b) return;
  cart = b.items; discountPct = b.discountPct; $('#custSel').value = b.customerId; $('#discountInput').value = b.discountPct;
  if (b.locationId && locationById(b.locationId)) { $('#posLocation').value = b.locationId; lastPosLocation = b.locationId; }
  paymentMode = b.paymentMode;
  $$('.pay-mode').forEach(x => x.classList.remove('active'));
  $(`button.pay-mode[data-mode="${paymentMode}"]`).classList.add('active');
  state.heldBills = state.heldBills.filter(x => x.id !== id);
  saveState(); closeModal(); renderBilling();
};
window.delHeldBill = (id) => {
  if(!confirm('Delete this held bill?')) return;
  state.heldBills = state.heldBills.filter(x => x.id !== id);
  saveState(); showHeldBills();
};

function addToCart(id) {
  const m = prod(id); if (!m) return;
  const ex = cart.find(x => x.id === id), have = ex ? ex.qty : 0;
  if (!m.isService && stockAtLocation(id, selectedPosLocation()) < have + 1) return toast('Insufficient unexpired stock at this location', 'err');
  if (ex) ex.qty++; else cart.push({ id, qty: 1, rate: custRate(id, $('#custSel').value), manual: false });
  renderCart();
}
function custRate(pid, partyId) { const pa = party(partyId), p = prod(pid); return (pa && pa.rates && pa.rates[pid] != null) ? pa.rates[pid] : p.price; }
window.setRate = (id, v) => {
  const it = cart.find(x => x.id === id), p = prod(id); if (!it || !p) return;
  const r = Number(v);
  if (isNaN(r) || r < 0) { toast('Enter a valid rate', 'err'); return renderCart(); }
  it.rate = r2(r); it.manual = true;
  if (r < p.cost) toast('⚠️ Rate, cost price (' + fmt(p.cost) + ') se kam hai!', 'err');
  renderCart();
};
function saveRates(pa) {
  if (!pa || !$('#saveRate').checked) return;
  cart.forEach(c => { if (!c.manual) return; const p = prod(c.id); pa.rates = pa.rates || {}; if (c.rate === p.price) delete pa.rates[c.id]; else pa.rates[c.id] = c.rate; });
}
$('#custSel').addEventListener('change', () => {
  const pid = $('#custSel').value;
  cart.forEach(c => { c.rate = custRate(c.id, pid); c.manual = false; });
  renderBilling();
  const pa = party(pid);
  if (pa && pa.rates && Object.keys(pa.rates).length) toast('Special rates applied for this customer', 'ok');
});
function calc() {
  let sub = 0, tax = 0; const d = discountPct / 100;
  cart.forEach(c => { const p = prod(c.id); if (!p) return; const l = c.rate * c.qty; sub += l; tax += l * (1 - d) * (p.gst ?? state.settings.gstRate) / 100; });
  const disc = sub * d;
  return { sub: r2(sub), disc: r2(disc), tax: r2(tax), total: r2(sub - disc + tax) };
}
window.setQty = (id) => {
  const it = cart.find(x => x.id === id), p = prod(id); if (!it || !p) return;
  const v = Number(prompt(`Quantity (${p.unit}):`, it.qty));
  if (!v || v < 0) return;
  if (!p.isService && v > stockAtLocation(id, selectedPosLocation())) return toast('Insufficient unexpired stock at this location', 'err');
  it.qty = v; renderCart();
};
function renderCart() {
  cart = cart.filter(c => prod(c.id));
  $('#cartList').innerHTML = cart.length ? cart.map(c => { const it = prod(c.id), custom = c.rate !== it.price; return `<div class="cart-item"><div class="cart-item-info"><div class="cart-item-name">${esc(it.name)}</div><div class="cart-item-price">₹<input type="number" class="rate-in ${custom ? 'custom' : ''}" value="${c.rate}" min="0" step="0.01" inputmode="decimal" onchange="setRate('${c.id}',this.value)"> × <span class="qty-val" style="cursor:pointer;text-decoration:underline dotted" onclick="setQty('${c.id}')">${c.qty}</span> = <b>${fmt(c.rate * c.qty)}</b></div>${custom ? `<div class="rate-note">Standard rate: ${fmt(it.price)}</div>` : ''}</div><div class="qty-ctrl"><button class="qty-btn" onclick="updateQty('${c.id}', -1)">−</button><span class="qty-val">${c.qty}</span><button class="qty-btn" onclick="updateQty('${c.id}', 1)">+</button></div></div>`; }).join('') : `<div class="cart-empty">No items yet</div>`;
  const t = calc();
  $('#sumSubtotal').textContent = fmt(t.sub); $('#sumDiscount').textContent = '− ' + fmt(t.disc); $('#sumTax').textContent = fmt(t.tax); $('#sumTotal').textContent = fmt(t.total);
  $('#cartCount').textContent = cart.reduce((s, x) => s + x.qty, 0) + ' items';
  $('#checkoutBtn').disabled = cart.length === 0;
  updateCartBar();
}
window.updateQty = (id, change) => {
  const it = cart.find(x => x.id === id); if (!it) return;
  if (change > 0) return addToCart(id);
  it.qty += change; if (it.qty <= 0) cart = cart.filter(x => x.id !== id);
  renderCart();
};
$('#discountInput').addEventListener('input', (e) => { discountPct = Math.min(100, Math.max(0, Number(e.target.value) || 0)); renderCart(); });
$('#clearCartBtn').addEventListener('click', () => { cart = []; renderCart(); });
$('#holdBillBtn').addEventListener('click', holdBill);
$$('.pay-mode').forEach(b => b.addEventListener('click', () => {
  $$('.pay-mode').forEach(x => x.classList.remove('active')); b.classList.add('active'); paymentMode = b.dataset.mode;
  $('#creditBox').style.display = paymentMode === 'Credit' ? 'block' : 'none';
}));
$('#checkoutBtn').addEventListener('click', () => {
  if (!cart.length) return;
  const locationId = selectedPosLocation(), location = locationById(locationId);
  if (cart.some(c => { const p = prod(c.id); return p && !p.isService && stockAtLocation(c.id, locationId) < c.qty; })) return toast('Some items no longer have enough unexpired stock at this location', 'err');
  const cid = $('#custSel').value, pa = party(cid), t = calc(), s = state.settings;
  if (paymentMode === 'Credit' && !pa) return toast('Select a customer for credit bills', 'err');
  const items = cart.map(c => { const p = prod(c.id); return { id: p.id, name: p.name, unit: p.unit, cat: p.cat || 'General', price: c.rate, cost: p.cost, gst: p.gst ?? s.gstRate, qty: c.qty }; });
  const bill = { id: s.prefix + '-' + (s.nextNo++), date: new Date().toISOString(), locationId, locationName: location ? location.name : '', partyId: cid, customer: { name: pa ? pa.name : '', phone: pa ? pa.phone : '', gst: pa ? pa.gst : '', address: pa ? pa.address : '' }, items, subtotal: t.sub, discountPct, discount: t.disc, tax: t.tax, total: t.total, mode: paymentMode, payments: [] };
  if (paymentMode !== 'Credit') addPay(bill, t.total, paymentMode);
  else { const adv = Math.min(r2(Number($('#advAmt').value) || 0), t.total); if (adv > 0) addPay(bill, adv, $('#advMode').value, '', 'Advance'); }
  cart.forEach(c => {
    const p = prod(c.id);
    if (!p || p.isService) return;
    const allocations = consumeBatches(p, c.qty, locationId, 'Sale', bill.id, '', false);
    const item = bill.items.find(i => i.id === p.id);
    if (item && allocations) item.cost = r2(sum(allocations, a => a.quantity * a.unitCost) / c.qty);
  });
  state.bills.push(bill); saveRates(pa); saveState();
  cart = []; $('#custSel').value = ''; $('#advAmt').value = 0; $('#discountInput').value = 0; discountPct = 0;
  renderPage('billing');
  const x = info('r', bill);
  openModal('✅ Bill Generated', `<div style="text-align:center"><div style="font-size:13px;color:var(--muted)">${esc(bill.id)} · ${esc(bill.mode)}</div><div style="font-size:30px;font-weight:800;margin:6px 0">${fmt(bill.total)}</div>${statusTag(x)}</div>`,
    `<button class="btn btn-accent" onclick="closeModal();openInvoice('${bill.id}')">👁 View / Share</button>
     <button class="btn btn-primary" onclick="printBill('${bill.id}')">🖨 Print / PDF</button>
     <button class="btn btn-ghost" onclick="closeModal()">Close</button>`);
});

function printDoc(html) {
  let w = null;
  try { w = window.open('', '_blank'); } catch (e) {}
  if (!w || w.closed || typeof w.document === 'undefined') {
    toast('❌ Popup blocked! Allow popups in the browser or use the Share button to send the PDF.', 'err');
    return;
  }
  try {
    w.document.open();
    w.document.write(html);
    w.document.close();
    const fire = () => { try { w.focus(); w.print(); } catch (e) { console.warn('print err', e); } };
    if (w.document.readyState === 'complete') setTimeout(fire, 400);
    else {
      w.addEventListener('load', () => setTimeout(fire, 400), { once: true });
      setTimeout(fire, 1400);
    }
    toast('Opening print / PDF dialog…', 'ok');
  } catch (e) {
    toast('Could not open print: ' + e.message, 'err');
  }
}

function inWords(n) {
  n = Math.round(n); if (!n) return 'Zero';
  const a = 'One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen'.split(' '), b = 'Twenty Thirty Forty Fifty Sixty Seventy Eighty Ninety'.split(' ');
  const t = x => x < 20 ? (a[x - 1] || '') : b[Math.floor(x / 10) - 2] + (x % 10 ? ' ' + a[x % 10 - 1] : '');
  const h = x => (x > 99 ? a[Math.floor(x / 100) - 1] + ' Hundred' + (x % 100 ? ' ' : '') : '') + t(x % 100);
  let s = ''; [[1e7, 'Crore'], [1e5, 'Lakh'], [1e3, 'Thousand']].forEach(([d, w]) => { if (n >= d) { s += h(Math.floor(n / d)) + ' ' + w + ' '; n %= d; } });
  return (s + h(n)).trim();
}
function billHtml(b) {
  const s = state.settings, x = info('r', b), c = b.customer || {};
  const rows = b.items.map((it, i) => `<tr><td>${i + 1}</td><td>${esc(it.name)}</td><td class="r">${it.qty} ${esc(it.unit || '')}</td><td class="r">${fmt(it.price)}</td><td class="r">${it.gst}%</td><td class="r">${fmt(it.price * it.qty)}</td></tr>`).join('');
  const stamp = x.due <= 0.009 ? ['PAID', '#059669'] : [x.paid > 0 ? 'PART PAID' : 'CREDIT / UNPAID', '#dc2626'];
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${esc(b.id)}</title><style>
  body{font-family:Arial,sans-serif;color:#111;margin:0;padding:26px;font-size:13px}
  .hd{display:flex;align-items:center;gap:16px;padding-bottom:14px;margin-bottom:14px;border-bottom:3px solid #4f46e5}
  .hd img{max-height:80px;max-width:150px;object-fit:contain}.hd h1{font-size:23px;margin-bottom:3px;color:#1e1b4b}.hd p{font-size:12px;color:#444;line-height:1.5}
  .inv{margin-left:auto;text-align:right}.inv b{font-size:20px;color:#4f46e5;letter-spacing:1px}
  .meta{display:flex;justify-content:space-between;gap:20px;margin-bottom:14px;line-height:1.6}.meta>div{flex:1;background:#f5f6fb;padding:10px 12px;border-radius:8px}
  table{width:100%;border-collapse:collapse}th{background:#1e1b4b;color:#fff;text-align:left;padding:8px;font-size:12px}td{padding:8px;border-bottom:1px solid #e5e7eb}.r{text-align:right}
  .bot{display:flex;justify-content:space-between;gap:20px;margin-top:14px}.words{flex:1;font-size:12px;color:#444;line-height:1.6}
  .tot{width:270px}.tot div{display:flex;justify-content:space-between;padding:4px 0}.tot .g{font-size:17px;font-weight:bold;border-top:2px solid #1e1b4b;margin-top:6px;padding-top:8px}
  .stamp{display:inline-block;border:2px solid ${stamp[1]};color:${stamp[1]};font-weight:bold;padding:3px 10px;border-radius:6px;margin-top:6px;transform:rotate(-4deg)}
  .sig{margin-top:40px;text-align:right;font-size:12px}.ft{text-align:center;margin-top:24px;color:#555;font-size:12px;border-top:1px dashed #aaa;padding-top:10px}
  @media print { body { padding: 0; } @page { margin: 10mm; } }
  </style></head><body>
  <div class="hd">${s.logo ? `<img src="${s.logo}">` : ''}<div><h1>${esc(s.name)}</h1><p>${esc(s.address)}${s.phone ? '<br>Ph: ' + esc(s.phone) : ''}${s.gst ? '<br>GSTIN: ' + esc(s.gst) : ''}</p></div><div class="inv"><b>TAX INVOICE</b><br><span style="font-size:12px">${esc(b.id)}</span></div></div>
  <div class="meta"><div><b>Bill To</b><br>${esc(c.name || 'Walk-in Customer')}${c.address ? '<br>' + esc(c.address) : ''}${c.phone ? '<br>Ph: ' + esc(c.phone) : ''}${c.gst ? '<br>GSTIN: ' + esc(c.gst) : ''}</div><div><b>Date:</b> ${new Date(b.date).toLocaleString('en-IN')}<br><b>Payment:</b> ${esc(b.mode)}<br><span class="stamp">${stamp[0]}</span></div></div>
  <table><thead><tr><th>#</th><th>Item</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">GST</th><th class="r">Amount</th></tr></thead><tbody>${rows}</tbody></table>
  <div class="bot"><div class="words"><b>Amount in words:</b><br>Rupees ${inWords(b.total)} Only${s.bank ? '<br><br><b>Bank / UPI:</b><br>' + esc(s.bank) : ''}</div>
  <div class="tot"><div><span>Subtotal</span><span>${fmt(b.subtotal)}</span></div>${b.discount ? `<div><span>Discount (${b.discountPct}%)</span><span>− ${fmt(b.discount)}</span></div>` : ''}<div><span>CGST</span><span>${fmt(b.tax / 2)}</span></div><div><span>SGST</span><span>${fmt(b.tax / 2)}</span></div><div class="g"><span>TOTAL</span><span>${fmt(b.total)}</span></div>${x.paid > 0 && x.due > 0.009 ? `<div><span>Received</span><span>${fmt(x.paid)}</span></div>` : ''}${x.due > 0.009 ? `<div style="color:#dc2626;font-weight:bold"><span>Balance Due</span><span>${fmt(x.due)}</span></div>` : ''}</div></div>
  <div class="sig">For <b>${esc(s.name)}</b><br><br><br>Authorised Signatory</div>
  <div class="ft">${esc(s.footer || 'Thank you! Visit again.')}</div></body></html>`;
}
function thermalBillHtml(b) {
  const s = state.settings, x = info('r', b), c = b.customer || {};
  const rows = b.items.map(it => `<tr><td>${esc(it.name)}<br>${it.qty} x ${it.price}</td><td class="r">${(it.qty * it.price).toFixed(2)}</td></tr>`).join('');
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Thermal Bill ${b.id}</title><style>
    @page { margin: 0; }
    body { font-family: 'Courier New', Courier, monospace; margin: 0; padding: 5px; width: 72mm; font-size: 11px; color: #000; line-height: 1.3; }
    .tc { text-align: center; } .tr { text-align: right; }
    .b { font-weight: bold; }
    .hd { margin-bottom: 5px; border-bottom: 1px dashed #000; padding-bottom: 5px; text-align: center; }
    .hd h2 { margin: 0 0 2px 0; font-size: 14px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 5px; }
    th { border-bottom: 1px solid #000; text-align: left; font-size: 10px; padding: 2px 0; }
    td { padding: 2px 0; vertical-align: top; }
    .tot { border-top: 1px dashed #000; margin-top: 5px; padding-top: 5px; }
    .tot div { display: flex; justify-content: space-between; margin-bottom: 2px; }
    .tot .g { font-weight: bold; font-size: 13px; }
    .ft { text-align: center; margin-top: 10px; font-size: 10px; }
  </style></head><body>
    <div class="hd"><h2 class="b">${esc(s.name)}</h2><div>${esc(s.address || '')}</div>${s.phone ? `<div>Ph: ${esc(s.phone)}</div>` : ''}${s.gst ? `<div>GST: ${esc(s.gst)}</div>` : ''}</div>
    <div><div>Bill: ${esc(b.id)}</div><div>Date: ${new Date(b.date).toLocaleDateString('en-IN')} ${new Date(b.date).toLocaleTimeString('en-IN', {hour:'2-digit',minute:'2-digit'})}</div><div>Cust: ${esc(c.name || 'Walk-in')}</div></div>
    <table><tr><th>Item</th><th class="tr">Amt</th></tr>${rows}</table>
    <div class="tot"><div><span>Subtotal:</span><span>${b.subtotal.toFixed(2)}</span></div>${b.discount ? `<div><span>Discount:</span><span>-${b.discount.toFixed(2)}</span></div>` : ''}<div><span>GST:</span><span>${b.tax.toFixed(2)}</span></div><div class="g"><span>TOTAL:</span><span>${b.total.toFixed(2)}</span></div>${x.due > 0.009 ? `<div class="b"><span>DUE:</span><span>${x.due.toFixed(2)}</span></div>` : ''}</div>
    <div class="ft"><div>${esc(s.footer || 'Thank you!')}</div><div>Powered by Dhanvishta</div></div>
  </body></html>`;
}
const billFile = (b) => 'Invoice_' + b.id.replace(/[^\w-]/g, '_') + '.pdf';
const findBill = (id) => state.bills.find(x => x.id === id);

function buildPdf(b) {
  const J = window.jspdf && window.jspdf.jsPDF;
  if (!J) { toast('PDF library failed to load', 'err'); return null; }
  const s = state.settings, x = info('r', b), c = b.customer || {}, doc = new J({ unit: 'mm', format: 'a4' });
  const W = 210, L = 14, R = 196;
  const P = (n) => 'Rs. ' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const T = (t, px, py, o) => doc.text(String(t), px, py, o);
  const B = () => doc.setFont('helvetica', 'bold'), N = () => doc.setFont('helvetica', 'normal');
  doc.setFillColor(79, 70, 229); doc.rect(0, 0, W, 5, 'F');
  let y = 16, tx = L;
  if (s.logo) { try { const pr = doc.getImageProperties(s.logo), sc = Math.min(36 / pr.width, 22 / pr.height); doc.addImage(s.logo, 'PNG', L, y - 4, pr.width * sc, pr.height * sc); tx = L + pr.width * sc + 5; } catch (e) {} }
  B(); doc.setFontSize(17); doc.setTextColor(30, 27, 75); T(s.name, tx, y + 2);
  N(); doc.setFontSize(9); doc.setTextColor(80, 80, 80);
  let ly = y + 8;
  [s.address, s.phone && 'Ph: ' + s.phone, s.gst && 'GSTIN: ' + s.gst].filter(Boolean).forEach(t => doc.splitTextToSize(t, 100).forEach(l => { T(l, tx, ly); ly += 4.5; }));
  B(); doc.setFontSize(15); doc.setTextColor(79, 70, 229); T('TAX INVOICE', R, y + 2, { align: 'right' });
  doc.setFontSize(10); doc.setTextColor(60, 60, 60); T(b.id, R, y + 8, { align: 'right' });
  y = Math.max(ly, y + 24) + 2; doc.setDrawColor(79, 70, 229); doc.setLineWidth(0.6); doc.line(L, y, R, y); y += 6;
  doc.setFillColor(245, 246, 251); doc.roundedRect(L, y, 88, 28, 2, 2, 'F'); doc.roundedRect(L + 94, y, 88, 28, 2, 2, 'F');
  B(); doc.setFontSize(9); doc.setTextColor(30, 27, 75); T('BILL TO', L + 3, y + 5); T('INVOICE DETAILS', L + 97, y + 5);
  N(); doc.setTextColor(40, 40, 40);
  let by = y + 10;
  [c.name || 'Walk-in Customer', c.address, c.phone && 'Ph: ' + c.phone, c.gst && 'GSTIN: ' + c.gst].filter(Boolean).slice(0, 4).forEach(t => { T(doc.splitTextToSize(t, 80)[0], L + 3, by); by += 4.5; });
  T('Date: ' + new Date(b.date).toLocaleString('en-IN'), L + 97, y + 10); T('Payment: ' + b.mode, L + 97, y + 14.5);
  const st = x.due <= 0.009 ? ['PAID', [5, 150, 105]] : [x.paid > 0 ? 'PART PAID' : 'UNPAID / CREDIT', [220, 38, 38]];
  B(); doc.setTextColor(st[1][0], st[1][1], st[1][2]); T('Status: ' + st[0], L + 97, y + 19.5);
  y += 34;
  const cols = [[L + 2, '#', 'left'], [L + 11, 'Item', 'left'], [L + 104, 'Qty', 'right'], [L + 128, 'Rate', 'right'], [L + 146, 'GST', 'right'], [R - 2, 'Amount', 'right']];
  const head = () => { doc.setFillColor(30, 27, 75); doc.rect(L, y, R - L, 8, 'F'); doc.setTextColor(255, 255, 255); B(); doc.setFontSize(9); cols.forEach(([cx, t, a]) => T(t, cx, y + 5.3, { align: a })); y += 8; N(); doc.setTextColor(40, 40, 40); };
  head();
  b.items.forEach((it, i) => {
    doc.setFontSize(9);
    const nl = doc.splitTextToSize(it.name, 78), h = Math.max(7, nl.length * 4.5 + 2.5);
    if (y + h > 262) { doc.addPage(); y = 16; head(); doc.setFontSize(9); }
    T(i + 1, cols[0][0], y + 5); nl.forEach((l, k) => T(l, cols[1][0], y + 5 + k * 4.5));
    T(it.qty + ' ' + (it.unit || ''), cols[2][0], y + 5, { align: 'right' }); T(P(it.price), cols[3][0], y + 5, { align: 'right' });
    T(it.gst + '%', cols[4][0], y + 5, { align: 'right' }); T(P(it.price * it.qty), cols[5][0], y + 5, { align: 'right' });
    doc.setDrawColor(229, 231, 235); doc.setLineWidth(0.2); doc.line(L, y + h, R, y + h); y += h;
  });
  y += 7; if (y > 218) { doc.addPage(); y = 20; }
  const rows = [['Subtotal', P(b.subtotal)]]; if (b.discount) rows.push(['Discount (' + b.discountPct + '%)', '- ' + P(b.discount)]); rows.push(['CGST', P(b.tax / 2)]); rows.push(['SGST', P(b.tax / 2)]);
  let ty = y; N(); doc.setFontSize(10); doc.setTextColor(60, 60, 60);
  rows.forEach(([k, v]) => { T(k, 126, ty); T(v, R - 2, ty, { align: 'right' }); ty += 6; });
  doc.setDrawColor(30, 27, 75); doc.setLineWidth(0.5); doc.line(126, ty - 3, R, ty - 3);
  B(); doc.setFontSize(12); doc.setTextColor(30, 27, 75); T('TOTAL', 126, ty + 3); T(P(b.total), R - 2, ty + 3, { align: 'right' }); ty += 10;
  doc.setFontSize(10);
  if (x.paid > 0 && x.due > 0.009) { N(); doc.setTextColor(60, 60, 60); T('Received', 126, ty); T(P(x.paid), R - 2, ty, { align: 'right' }); ty += 6; }
  if (x.due > 0.009) { B(); doc.setTextColor(220, 38, 38); T('Balance Due', 126, ty); T(P(x.due), R - 2, ty, { align: 'right' }); ty += 6; }
  doc.setFontSize(9); B(); doc.setTextColor(60, 60, 60); T('Amount in words:', L, y); N();
  doc.splitTextToSize('Rupees ' + inWords(b.total) + ' Only', 100).forEach((l, k) => T(l, L, y + 5 + k * 4.5));
  if (s.bank) { B(); T('Bank / UPI:', L, y + 19); N(); doc.splitTextToSize(s.bank, 100).forEach((l, k) => T(l, L, y + 24 + k * 4.5)); }
  y = Math.max(ty, y + 34) + 10; if (y > 255) { doc.addPage(); y = 20; }
  doc.setFontSize(10); doc.setTextColor(40, 40, 40); N(); T('For ' + s.name, R, y, { align: 'right' }); T('Authorised Signatory', R, y + 16, { align: 'right' });
  doc.setFontSize(9); doc.setTextColor(110, 110, 110); T(s.footer || 'Thank you! Visit again.', W / 2, 287, { align: 'center' });
  return doc;
}

let pdfInProgress = false;
window.pdfBill = async (id) => {
  if (pdfInProgress) return;
  pdfInProgress = true;
  try {
    const b = findBill(id);
    if (!b) return toast('Bill not found', 'err');
    const fname = billFile(b);

    let doc = null;
    try { doc = buildPdf(b); } catch (e) { console.error('buildPdf:', e); }
    if (!doc) return toast('Could not generate PDF', 'err');

    const blob = doc.output('blob');
    const file = new File([blob], fname, { type: 'application/pdf' });

    // 1. Best for APK: Share Sheet (Users can save to Files or send via WhatsApp)
    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: fname });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
        console.warn('Share failed:', e);
      }
    }

    // 2. doc.save (FileSaver fallback)
    try {
      doc.save(fname);
      toast('Saving PDF…', 'ok');
      return;
    } catch (e) { console.warn('doc.save failed:', e); }

    // 3. Data URI (Browser fallback)
    try {
      const dataUri = doc.output('datauristring').replace(/;filename=[^;]+/, '');
      const a = document.createElement('a');
      a.href = dataUri;
      a.download = fname;
      a.rel = 'noopener';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => a.remove(), 1000);
      toast('PDF download started — check Files / Downloads', 'ok');
      return;
    } catch (e) { console.warn('datauri failed:', e); }

    toast('❌ Direct download is not supported in this app. Please use Share to save the file.', 'err');
  } finally {
    pdfInProgress = false;
  }
};

const waNum = (v) => { let d = String(v || '').replace(/\D/g, ''); if (d.length === 11 && d[0] === '0') d = d.slice(1); return d.length === 10 ? '91' + d : d; };
function waText(b) {
  const x = info('r', b);
  return `Hello ${(b.customer && b.customer.name) || ''},\n${state.settings.name} your bill from ${b.id} (${new Date(b.date).toLocaleDateString('en-IN')})\nTotal: ${fmt(b.total)}` + (x.due > 0.009 ? `\nBalance Due: ${fmt(x.due)}` : '\nStatus: PAID ✅') + `\n${state.settings.footer || 'Thank you!'}`;
}
function waSavePhone(b) {
  const el = $('#waPhone'), raw = ((el && el.value) || (b.customer && b.customer.phone) || '').trim(), n = waNum(raw);
  if (n.length < 11) { toast('Sahi WhatsApp number daalo (10 digit)', 'err'); return null; }
  b.customer = b.customer || {}; b.customer.phone = raw;
  const pa = party(b.partyId); if (pa && !pa.phone) pa.phone = raw;
  saveState(); return n;
}
window.shareBill = (id) => {
  const b = findBill(id); if (!b) return; const c = b.customer || {}, x = info('r', b);
  openModal('📲 Send bill via WhatsApp',
    `<div class="summary-strip" style="box-shadow:none;background:var(--bg)"><div class="ss-item">${esc(b.id)}<b>${esc(x.pname)}</b></div><div class="ss-item">Total<b>${fmt(b.total)}</b></div>${x.due > 0.009 ? `<div class="ss-item">Due<b style="color:var(--red)">${fmt(x.due)}</b></div>` : ''}</div>
     <div class="field"><label>Customer WhatsApp number</label><input id="waPhone" type="tel" value="${esc(c.phone || '')}" placeholder="10 digit mobile number"></div>
     <p style="font-size:12px;color:var(--muted);line-height:1.7"><b>📎 Send with PDF</b> — bill PDF attach hoke share sheet khulega (WhatsApp, FB, Insta, sab).<br><b>💬 Open chat</b> — customer ki chat seedhi khulegi message ke saath.</p>`,
    `<button class="btn btn-accent" onclick="waShare('${id}')">📎 Send with PDF</button><button class="btn btn-ghost" onclick="waChat('${id}')">💬 Open chat</button>`);
};

window.waShare = async (id) => {
  const b = findBill(id); 
  if (!b) return;
  const n = waSavePhone(b); 
  if (!n) return;
  closeModal();
  shareInvoice(id);
};

window.waChat = async (id) => {
  const b = findBill(id); 
  if (!b) return;
  const n = waSavePhone(b); 
  if (!n) return;

  let doc = null;
  try { doc = buildPdf(b); } catch (e) { console.error('buildPdf:', e); }
  if (!doc) return toast('Could not generate PDF', 'err');

  const fname = billFile(b);

  try {
    const blob = doc.output('blob');
    const file = new File([blob], fname, { type: 'application/pdf' });
    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], text: waText(b) });
      return;
    }
  } catch (e) { if (e.name === 'AbortError') return; }

  try {
    doc.save(fname);
    toast('PDF downloaded…', 'ok');
  } catch (e) { console.error('Download:', e); }

  window.open('https://wa.me/' + n + '?text=' + encodeURIComponent(waText(b)), '_blank');
};
window.printBill = (id) => { const b = findBill(id); if (b) printDoc(billHtml(b)); };
window.printThermal = (id) => { const b = findBill(id); if (b) printDoc(thermalBillHtml(b)); };

window.shareInvoice = async (id) => {
  id = id || currentInvoiceId;
  const b = findBill(id); 
  if (!b) return;
  const fname = billFile(b);
  const text = waText(b);

  let doc = null;
  try { doc = buildPdf(b); } catch (e) { console.error('buildPdf:', e); }
  if (!doc) return toast('Could not generate PDF', 'err');

  try {
    const blob = doc.output('blob');
    const file = new File([blob], fname, { type: 'application/pdf' });
    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Invoice ' + b.id, text });
      return;
    }
  } catch (e) {
    if (e.name === 'AbortError') return;
    console.warn('File share failed:', e);
  }

  if (navigator.share) {
    try {
      await navigator.share({ title: 'Invoice ' + b.id, text });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
      console.warn('Text share failed:', e);
    }
  }

  try {
    doc.save(fname);
    toast('PDF downloaded — please share via WhatsApp', 'ok');
    return;
  } catch (e) { console.error('Download:', e); }

  const n = waNum((b.customer && b.customer.phone) || '');
  const waUrl = (n && n.length >= 11)
    ? 'https://wa.me/' + n + '?text=' + encodeURIComponent(text)
    : 'https://wa.me/?text=' + encodeURIComponent(text);
  window.open(waUrl, '_blank');
};

window.shareWhatsApp = (id) => {
  id = id || currentInvoiceId;
  const b = findBill(id); if (!b) return;
  const n = waNum((b.customer && b.customer.phone) || '');
  const txt = waText(b);
  const url = n && n.length >= 11 ? 'https://wa.me/' + n + '?text=' + encodeURIComponent(txt)
                                  : 'https://wa.me/?text=' + encodeURIComponent(txt);
  window.open(url, '_blank');
};

let currentInvoiceId = null;

function renderInvoiceContent(b) {
  const x = info('r', b);
  $('#invHeaderTitle').textContent = b.id;
  $('#invDocumentBody').innerHTML = `<iframe class="inv-iframe" title="Invoice ${esc(b.id)}" srcdoc="${esc(billHtml(b))}"></iframe>`;
  const dueBtn = x.due > 0.009 ? `<button class="btn btn-green" onclick="payModal('r','${b.id}')">Receive</button>` : '';
  $('#invFooter').innerHTML = `
    <button class="btn btn-accent" onclick="shareInvoice('${b.id}')">📤 Share</button>
    <button class="btn btn-primary" onclick="shareWhatsApp('${b.id}')">💬 WhatsApp</button>
    <button class="btn btn-primary" onclick="printBill('${b.id}')">🖨 Print / PDF</button>
    <button class="btn btn-ghost" onclick="pdfBill('${b.id}')">⬇ Download PDF</button>
    ${dueBtn}
  `;
}

window.openInvoice = (id) => {
  const b = findBill(id); if (!b) return;
  currentInvoiceId = id;
  renderInvoiceContent(b);
  $('#invoiceScreen').classList.add('open');
  document.body.classList.add('modal-open');
  if (window._pushInvoiceState) window._pushInvoiceState();
};

window.closeInvoice = () => {
  if (!$('#invoiceScreen').classList.contains('open')) return;
  $('#invoiceScreen').classList.remove('open');
  document.body.classList.remove('modal-open');
  currentInvoiceId = null;
  if (window._popInvoiceState) window._popInvoiceState();
};

window.refreshInvoice = () => {
  if (!currentInvoiceId) return;
  const b = findBill(currentInvoiceId);
  if (!b) { closeInvoice(); return; }
  renderInvoiceContent(b);
};

window.viewBill = (id) => window.openInvoice(id);

window.printModal = () => printDoc(`<html><head><title>Statement</title><style>body{font-family:Arial;margin:24px;font-size:12px}table{width:100%;border-collapse:collapse;margin:8px 0}th,td{border:1px solid #ccc;padding:6px;text-align:left}th{background:#eee}.num{text-align:right}</style></head><body><h2>${esc(state.settings.name)}</h2>${$('#modalBox .modal-head h3').innerHTML}${$('#modalBox .modal-body').innerHTML}</body></html>`);

function renderParties() {
  const q = ($('#partySearch').value || '').toLowerCase(), t = $('#partyType').value;
  const L = state.parties.filter(p => (!t || p.type === t || p.type === 'Both') && (!q || (p.name + ' ' + p.phone + ' ' + p.gst).toLowerCase().includes(q)));
  $('#partyBody').innerHTML = L.map(p => {
    const r = sum(dueDocs('r', p.id), x => x.due), v = sum(dueDocs('p', p.id), x => x.due);
    const waBtn = r > 0 ? `<button class="btn btn-green btn-sm" onclick="remindUdhaar('${p.id}')" title="WhatsApp Reminder">💬 Remind</button>` : '';
    return `<tr><td><b>${esc(p.name)}</b>${p.address ? `<br><span style="font-size:11px;color:var(--muted)">${esc(p.address)}</span>` : ''}</td><td><span class="tag tag-blue">${p.type}</span></td><td>${esc(p.phone || '-')}</td><td>${esc(p.gst || '-')}</td><td class="num" style="color:${r > 0 ? 'var(--red)' : ''}">${fmt(r)}</td><td class="num">${fmt(v)}</td><td><div class="btn-row">${waBtn}<button class="btn btn-ghost btn-sm" onclick="stmt('${p.id}')">Statement</button><button class="btn btn-ghost btn-sm" onclick="partyRates('${p.id}')">Rates</button><button class="btn btn-ghost btn-sm" onclick="partyForm('${p.id}')">Edit</button><button class="btn btn-danger btn-sm" onclick="delParty('${p.id}')">✕</button></div></td></tr>`;
  }).join('') || `<tr><td colspan="7"><div class="empty-state"><div class="ico">☻</div>No parties yet. Click "+ Add Party" to add a customer or vendor.</div></td></tr>`;
}
$('#partySearch').addEventListener('input', renderParties); $('#partyType').addEventListener('change', renderParties);

window.remindUdhaar = (pid) => {
  const p = party(pid); if(!p) return;
  if(!p.phone) return toast('Customer has no phone number on file', 'err');
  const due = sum(dueDocs('r', pid), x => x.due);
  if(due <= 0) return toast('No pending dues', 'err');
  const n = waNum(p.phone);
  const txt = `Hello *${p.name}*,\nYou have a pending balance of *${state.settings.name}* at *${due.toFixed(2)} ka udhaar (pending balance) hai.\nKripya jaldi bhugtan karein.\nThank you!`;
  window.open(`https://wa.me/${n}?text=${encodeURIComponent(txt)}`, '_blank');
};

window.partyForm = (id, ctx) => {
  const p = id ? party(id) : { type: ctx === 'po' ? 'Vendor' : 'Customer', name: '', phone: '', gst: '', address: '' };
  openModal(id ? 'Edit Party' : 'Add Party', `
    <div class="field"><label>Type</label><select id="fpType">${['Customer', 'Vendor', 'Both'].map(t => `<option ${t === p.type ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <div class="field"><label>Name *</label><input id="fpName" value="${esc(p.name)}"></div>
    <div class="form-row"><div class="field"><label>Mobile No.</label><input id="fpPhone" type="tel" value="${esc(p.phone)}"></div>
    <div class="field"><label>GST No.</label><input id="fpGst" maxlength="15" value="${esc(p.gst)}" style="text-transform:uppercase"></div></div>
    <div class="field"><label>Address</label><input id="fpAddr" value="${esc(p.address)}"></div>`,
    `<button class="btn btn-accent" onclick="saveParty('${id || ''}','${ctx || ''}')">Save</button><button class="btn btn-ghost" onclick="closeModal()">Cancel</button>`);
};
window.saveParty = (id, ctx) => {
  const d = { type: $('#fpType').value, name: $('#fpName').value.trim(), phone: $('#fpPhone').value.trim(), gst: $('#fpGst').value.trim().toUpperCase(), address: $('#fpAddr').value.trim() };
  if (!d.name) return toast('Name is required', 'err');
  if (d.gst && !/^\d{2}[A-Z]{5}\d{4}[A-Z]\d[A-Z0-9]Z[A-Z0-9]$/.test(d.gst) && !confirm('The GST number format looks invalid. Save anyway?')) return;
  let pid = id;
  if (id) Object.assign(party(id), d); else { pid = 'pt' + uid(); state.parties.push({ id: pid, ...d }); }
  saveState(); closeModal(); toast('Party saved', 'ok');
  if (ctx === 'bill') { fillPartySel(); $('#custSel').value = pid; $('#custSel').dispatchEvent(new Event('change')); } else if (ctx === 'po') { fillPartySel(); $('#poVendor').value = pid; } else renderPage(CUR);
};
window.partyRates = (pid) => {
  const p = party(pid); if (!p) return;
  const R = Object.entries(p.rates || {}).filter(([id]) => prod(id));
  openModal('Special Rates — ' + esc(p.name),
    R.length ? `<div class="table-wrap"><table style="min-width:320px"><thead><tr><th>Item</th><th class="num">Standard</th><th class="num">Special</th><th></th></tr></thead><tbody>${R.map(([id, r]) => `<tr><td>${esc(prod(id).name)}</td><td class="num">${fmt(prod(id).price)}</td><td class="num"><b>${fmt(r)}</b></td><td><button class="btn btn-danger btn-sm" onclick="delRate('${pid}','${id}')">✕</button></td></tr>`).join('')}</tbody></table></div>`
      : '<div class="empty-state">No special rates yet. Change the rate during billing and it will be saved automatically.</div>',
    '<button class="btn btn-ghost" onclick="closeModal()">Close</button>');
};
window.delRate = (pid, id) => { const p = party(pid); if (p && p.rates) { delete p.rates[id]; saveState(); partyRates(pid); } };
window.delParty = (id) => {
  if (state.bills.some(b => b.partyId === id) || state.purchases.some(p => p.partyId === id)) return toast('This party has transactions and cannot be deleted', 'err');
  const p = party(id); if (p && confirm(`Delete "${p.name}"?`)) { state.parties = state.parties.filter(x => x.id !== id); saveState(); renderParties(); }
};

const payFields = (amt) => `<div class="form-row"><div class="field"><label>Amount (₹)</label><input type="number" id="payAmt" value="${amt}" min="0" step="0.01"></div><div class="field"><label>Received / Paid In</label><select id="payMode"><option>Cash</option><option>Bank</option></select></div></div><div class="form-row"><div class="field"><label>Date</label><input type="date" id="payDate" value="${todayStr()}"></div><div class="field"><label>Note</label><input id="payNote" placeholder="Ref no. / UTR"></div></div>`;
window.payModal = (side, id) => {
  const x = docs(side).find(z => z.id === id); if (!x) return;
  openModal(side === 'r' ? 'Receive Payment' : 'Make Payment', `<div class="summary-strip" style="box-shadow:none;background:var(--bg)"><div class="ss-item">${esc(x.ref)}<b>${esc(x.pname)}</b></div><div class="ss-item">Total<b>${fmt(x.total)}</b></div><div class="ss-item">Due<b style="color:var(--red)">${fmt(x.due)}</b></div></div>` + payFields(x.due),
    `<button class="btn btn-accent" onclick="savePay('${side}','${id}')">Save Payment</button><button class="btn btn-ghost" onclick="closeModal()">Cancel</button>`);
};
window.savePay = (side, id) => {
  if (reportState) return toast('Please switch to that store before recording the payment', 'err');
  const x = docs(side).find(z => z.id === id), a = r2(Number($('#payAmt').value) || 0);
  if (!x || a <= 0) return toast('Enter amount', 'err');
  if (a > x.due + 0.01) return toast('Amount exceeds the due amount', 'err');
  addPay(x.d, a, $('#payMode').value, $('#payDate').value, $('#payNote').value);
  saveState(); closeModal(); renderPage(CUR); toast(a >= x.due - 0.01 ? 'Fully paid ✓' : 'Part payment recorded', 'ok');
  if (currentInvoiceId) refreshInvoice();
};
window.partyPayModal = (side, pid) => {
  const p = party(pid), D = dueDocs(side, pid); if (!p || !D.length) return;
  openModal((side === 'r' ? 'Receive from ' : 'Pay to ') + esc(p.name), `<div class="summary-strip" style="box-shadow:none;background:var(--bg)"><div class="ss-item">Open bills<b>${D.length}</b></div><div class="ss-item">Total Due<b style="color:var(--red)">${fmt(sum(D, x => x.due))}</b></div></div><p style="font-size:12px;color:var(--muted);margin-bottom:12px">Payment will be adjusted against the oldest bill first (FIFO).</p>` + payFields(r2(sum(D, x => x.due))),
    `<button class="btn btn-accent" onclick="savePartyPay('${side}','${pid}')">Save Payment</button><button class="btn btn-ghost" onclick="closeModal()">Cancel</button>`);
};
window.savePartyPay = (side, pid) => {
  if (reportState) return toast('Please switch to that store before recording the payment', 'err');
  let a = r2(Number($('#payAmt').value) || 0);
  const D = dueDocs(side, pid).sort((x, y) => new Date(x.date) - new Date(y.date));
  if (a <= 0 || a > sum(D, x => x.due) + 0.01) return toast('Amount sahi daalo', 'err');
  const mode = $('#payMode').value, dt = $('#payDate').value, nt = $('#payNote').value;
  for (const x of D) { if (a <= 0.009) break; const u = Math.min(a, x.due); addPay(x.d, u, mode, dt, nt); a = r2(a - u); }
  saveState(); closeModal(); renderPage(CUR); toast('Payment recorded', 'ok');
  if (currentInvoiceId) refreshInvoice();
};

function ledgerRows(side, pid) {
  const ev = [];
  docs(side).filter(x => x.pid === pid).forEach(x => {
    ev.push({ d: x.date, t: x.ref, dr: x.total, cr: 0 });
    (x.d.payments || []).forEach(p => ev.push({ d: p.date, t: (side === 'r' ? 'Receipt' : 'Payment') + ' (' + p.mode + ')' + (p.note ? ' – ' + p.note : ''), dr: 0, cr: p.amount }));
  });
  ev.sort((a, b) => new Date(a.d) - new Date(b.d) || b.dr - a.dr);
  let bal = 0; return ev.map(e => { bal = r2(bal + e.dr - e.cr); return [e.d, e.t, e.dr, e.cr, bal]; });
}
window.stmt = (pid) => {
  const p = party(pid); if (!p) return;
  let body = `<div style="font-size:12px;color:var(--muted);margin-bottom:6px">${esc(p.phone)} ${p.gst ? '· GSTIN ' + esc(p.gst) : ''}</div>`, foot = '';
  ['r', 'p'].forEach(s => {
    const rows = ledgerRows(s, pid); if (!rows.length) return;
    const bal = rows[rows.length - 1][4];
    body += `<h4 style="margin:12px 0 4px">${s === 'r' ? 'Sales Ledger' : 'Purchase Ledger'} — Balance: <span style="color:${bal > 0 ? 'var(--red)' : 'var(--green)'}">${fmt(bal)}</span></h4><div class="table-wrap"><table style="min-width:420px"><thead><tr><th>Date</th><th>Particulars</th><th class="num">Debit</th><th class="num">Credit</th><th class="num">Balance</th></tr></thead><tbody>${rows.map(r => `<tr><td>${new Date(r[0]).toLocaleDateString('en-IN')}</td><td>${esc(r[1])}</td><td class="num">${r[2] ? fmt(r[2]) : ''}</td><td class="num">${r[3] ? fmt(r[3]) : ''}</td><td class="num">${fmt(r[4])}</td></tr>`).join('')}</tbody></table></div>`;
    if (bal > 0.009) foot += `<button class="btn btn-green" onclick="partyPayModal('${s}','${pid}')">${s === 'r' ? 'Receive' : 'Pay'} ${fmt(bal)}</button>`;
  });
  openModal('Statement — ' + esc(p.name), body.includes('Ledger') ? body : body + '<div class="empty-state">No transactions</div>', foot + `<button class="btn btn-ghost" onclick="printModal()">🖨 Print</button>`, true);
};

function renderOutstanding() {
  $('#outTabs').innerHTML = [['r', 'Receivable — from Customers'], ['p', 'Payable — to Vendors']].map(([k, l]) => `<button class="cat-tab ${k === outTab ? 'active' : ''}" data-s="${k}">${l}</button>`).join('');
  $$('#outTabs .cat-tab').forEach(b => b.onclick = () => { outTab = b.dataset.s; renderOutstanding(); });
  const D = dueDocs(outTab).sort((a, b) => new Date(a.date) - new Date(b.date)), lbl = outTab === 'r' ? 'Receive' : 'Pay';
  const all = docs(outTab), billed = sum(all, x => x.total), got = sum(all, x => x.paid);
  $('#outSummary').innerHTML = `<div class="ss-item">Total Billed<b>${fmt(billed)}</b></div><div class="ss-item">${outTab === 'r' ? 'Recovered' : 'Paid'}<b style="color:var(--green)">${fmt(got)}</b></div><div class="ss-item">Outstanding<b style="color:var(--red)">${fmt(sum(D, x => x.due))}</b></div><div class="ss-item">Overdue &gt; 30 days<b>${fmt(sum(D.filter(x => days(x.date) > 30), x => x.due))}</b></div>`;
  const g = {}; D.forEach(x => { const a = g[x.pid] = g[x.pid] || { pid: x.pid, n: x.pname, due: 0, c: 0, old: 0 }; a.due += x.due; a.c++; a.old = Math.max(a.old, days(x.date)); });
  $('#outParty').innerHTML = Object.values(g).sort((a, b) => b.due - a.due).map(a => { const p = party(a.pid); return `<tr><td><b>${esc(a.n)}</b></td><td>${esc(p ? p.phone : '')}</td><td class="num">${a.c}</td><td class="num">${a.old} d</td><td class="num"><b>${fmt(a.due)}</b></td><td>${a.pid ? `<div class="btn-row"><button class="btn btn-green btn-sm" onclick="partyPayModal('${outTab}','${a.pid}')">${lbl}</button><button class="btn btn-ghost btn-sm" onclick="stmt('${a.pid}')">Statement</button></div>` : '<span style="font-size:11px;color:var(--muted)">Bill-wise lo</span>'}</td></tr>`; }).join('') || `<tr><td colspan="6"><div class="empty-state" style="padding:28px">No outstanding 🎉</div></td></tr>`;
  $('#outBills').innerHTML = D.map(x => { const d = days(x.date); return `<tr><td>${esc(x.ref)}</td><td>${esc(x.pname)}</td><td>${new Date(x.date).toLocaleDateString('en-IN')}</td><td class="num"><span class="tag ${d > 60 ? 'tag-out' : d > 30 ? 'tag-low' : 'tag-ok'}">${d} d</span></td><td class="num">${fmt(x.total)}</td><td class="num">${fmt(x.paid)}</td><td class="num"><b>${fmt(x.due)}</b></td><td><button class="btn btn-green btn-sm" onclick="payModal('${outTab}','${x.id}')">${lbl}</button></td></tr>`; }).join('') || `<tr><td colspan="8"><div class="empty-state" style="padding:28px">All clear</div></td></tr>`;
}

function renderInventory() {
  const q = ($('#invSearch').value || '').toLowerCase();
  const list = state.products.filter(i => !i.isService && (!q || (i.name + ' ' + (i.sku || '') + ' ' + (i.cat || '')).toLowerCase().includes(q)));
  const expiring = state.batches.filter(b => b.quantity > 0 && b.expiryDate && b.expiryDate <= dkey(Date.now() + 30 * 864e5)).length;
  $('#invSummary').innerHTML = `<div class="ss-item">Items<b>${fmtInt(state.products.filter(i => !i.isService).length)}</b></div><div class="ss-item">Stock Value (Cost)<b>${fmt(sum(state.products.filter(i => !i.isService), i => i.stock * i.cost))}</b></div><div class="ss-item">Retail Value<b>${fmt(sum(state.products.filter(i => !i.isService), i => i.stock * i.price))}</b></div><div class="ss-item">Lots expiring in 30 days<b>${fmtInt(expiring)}</b></div>`;
  $('#invBody').innerHTML = list.map(i => { const available = sum(state.locations, l => stockAtLocation(i.id, l.id)); const st = available <= 0 ? ['tag-out', 'Out'] : available <= i.min ? ['tag-low', 'Low'] : ['tag-ok', 'OK'];
    const reorder = Math.max(Number(i.reorderQty) || 0, Number(i.min) - available);
    const locationStock = state.locations.map(l => `${esc(l.name)}: ${fmtInt(sum(state.batches.filter(b => b.productId === i.id && b.locationId === l.id), b => b.quantity))}`).join(' · ');
    return `<tr><td><b>${esc(i.name)}</b>${i.sku ? `<br><span style="font-size:11px;color:var(--muted)">${esc(i.sku)}</span>` : ''}</td><td>${esc(i.cat || 'General')}</td><td>${esc(i.unit)}</td><td class="num">${fmtInt(i.stock)} total<br><small>${fmtInt(available)} sellable · ${locationStock}</small></td><td class="num">${fmtInt(i.min)}</td><td class="num">${fmt(i.cost)}</td><td class="num">${fmt(i.price)}</td><td class="num">${fmt(i.stock * i.cost)}</td><td><span class="tag ${st[0]}">${st[1]}</span>${reorder > 0 ? `<br><small>Suggest order ${fmtInt(reorder)}</small>` : ''}</td><td><div class="btn-row"><button class="btn btn-ghost btn-sm" onclick="itemForm('${i.id}')">Edit</button><button class="btn btn-ghost btn-sm" onclick="adjustStock('${i.id}')">±Stock</button><button class="btn btn-danger btn-sm" onclick="delItem('${i.id}')">✕</button></div></td></tr>`; }).join('') || `<tr><td colspan="10"><div class="empty-state">Add items</div></td></tr>`;
  renderLocations();
  renderBatchRegister();
  renderMovementRegister();
  $('#transferProduct').innerHTML = state.products.filter(p => !p.isService).map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
  fillLocationSelect('#transferFrom', $('#transferFrom').value);
  fillLocationSelect('#transferTo', $('#transferTo').value || (state.locations[1] && state.locations[1].id));
}
$('#invSearch').addEventListener('input', renderInventory);
$('#batchSearch').addEventListener('input', renderBatchRegister);
$('#movementSearch').addEventListener('input', renderMovementRegister);
$('#movementType').addEventListener('change', renderMovementRegister);

function renderLocations() {
  $('#locationList').innerHTML = state.locations.map(l => {
    const quantity = sum(state.batches.filter(b => b.locationId === l.id), b => b.quantity);
    return `<span class="location-chip"><b>${esc(l.name)}</b><small>${fmtInt(quantity)} units</small>${l.id === 'main' ? '' : `<button class="btn btn-danger btn-sm" onclick="deleteLocation('${esc(l.id)}')">Remove</button>`}</span>`;
  }).join('');
  ['#posLocation', '#poLocation', '#fLocation', '#transferFrom', '#transferTo'].forEach(sel => fillLocationSelect(sel, $(sel) && $(sel).value));
}
window.deleteLocation = (id) => {
  if (state.batches.some(b => b.locationId === id && b.quantity > 0)) return toast('Move all stock out of this location before removing it', 'err');
  if (state.locations.length < 2) return toast('Keep at least one stock location', 'err');
  const location = locationById(id);
  if (!location || !confirm(`Remove location "${location.name}"?`)) return;
  state.locations = state.locations.filter(l => l.id !== id);
  state.stockMovements.forEach(m => { if (m.locationId === id) m.locationName = location.name + ' (removed)'; });
  saveState(); renderInventory();
};
$('#addLocationBtn').addEventListener('click', () => {
  const name = $('#locationName').value.trim().replace(/\s+/g, ' ');
  if (!name) return toast('Enter a location name', 'err');
  if (state.locations.some(l => l.name.toLowerCase() === name.toLowerCase())) return toast('Location already exists', 'err');
  state.locations.push({ id: 'loc' + uid(), name });
  $('#locationName').value = ''; saveState(); renderInventory(); renderBilling(); renderPurchases();
});
function renderBatchRegister() {
  const q = ($('#batchSearch').value || '').toLowerCase(), today = todayStr();
  const rows = state.batches.filter(b => b.quantity > 0).filter(b => {
    const p = prod(b.productId), l = locationById(b.locationId);
    return !q || ((p ? p.name : b.productId) + ' ' + (b.lotNo || '') + ' ' + (l ? l.name : b.locationName || '')).toLowerCase().includes(q);
  }).sort((a, b) => (a.expiryDate || '9999-12-31').localeCompare(b.expiryDate || '9999-12-31'));
  $('#batchBody').innerHTML = rows.map(b => {
    const p = prod(b.productId), l = locationById(b.locationId), expired = b.expiryDate && b.expiryDate < today, soon = b.expiryDate && !expired && b.expiryDate <= dkey(Date.now() + 30 * 864e5);
    return `<tr><td>${esc(p ? p.name : b.productId)}</td><td>${esc(b.lotNo || '—')}</td><td>${esc(l ? l.name : 'Removed location')}</td><td>${b.receivedAt ? new Date(b.receivedAt).toLocaleDateString('en-IN') : '—'}</td><td>${b.expiryDate ? new Date(b.expiryDate + 'T12:00:00').toLocaleDateString('en-IN') : '—'}</td><td class="num">${fmtInt(b.quantity)}</td><td class="num">${fmt(b.unitCost)}</td><td><span class="tag ${expired ? 'tag-out' : soon ? 'tag-low' : 'tag-ok'}">${expired ? 'Expired' : soon ? 'Expiring soon' : 'Available'}</span></td></tr>`;
  }).join('') || `<tr><td colspan="8"><div class="empty-state">No active batches</div></td></tr>`;
}
function renderMovementRegister() {
  if (!$('#movementBody')) return;
  const q = ($('#movementSearch').value || '').toLowerCase(), type = $('#movementType').value;
  const rows = state.stockMovements.filter(m => (!type || m.kind === type)
    && (!q || ((m.item || '') + ' ' + (m.reference || '') + ' ' + (m.note || '') + ' ' + (m.lotNo || '') + ' ' + (m.locationName || '')).toLowerCase().includes(q)))
    .slice().sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 250);
  $('#movementBody').innerHTML = rows.map(m => `<tr><td>${new Date(m.date).toLocaleString('en-IN')}</td><td>${esc(m.item)}</td><td>${esc(m.kind)}</td><td>${esc(m.lotNo || '—')}</td><td>${esc(m.locationName || (locationById(m.locationId) || {}).name || '—')}</td><td>${esc(m.reference || m.note || '—')}</td><td class="num" style="color:${m.quantity < 0 ? 'var(--red)' : 'var(--green)'}">${m.quantity > 0 ? '+' : ''}${fmtInt(m.quantity)}</td><td class="num">${fmtInt(m.balance)}</td></tr>`).join('') || `<tr><td colspan="8"><div class="empty-state">No stock movements yet</div></td></tr>`;
}

window.itemForm = (id, defaultName = '') => {
  const p = id ? prod(id) : { name: defaultName, sku: '', cat: '', unit: 'pcs', stock: 0, min: 0, cost: 0, price: 0, gst: state.settings.gstRate };
  const units = ['pcs', 'kg', 'g', 'ltr', 'ml', 'box', 'pack', 'dozen', 'mtr'], cats = [...new Set(state.products.map(x => x.cat).filter(Boolean))];
  openModal(id ? 'Edit Item' : 'Add Item', `
    <div class="field"><label>Item Name *</label><input id="fName" value="${esc(p.name)}"></div>
    <div class="form-row"><div class="field"><label>SKU / Barcode</label><input id="fSku" value="${esc(p.sku)}"></div>
    <div class="field"><label>Category</label><input id="fCat" list="catList" value="${esc(p.cat)}"><datalist id="catList">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist></div></div>
    <div class="form-row"><div class="field"><label>Unit</label><select id="fUnit">${units.map(u => `<option ${u === p.unit ? 'selected' : ''}>${u}</option>`).join('')}</select></div>
    <div class="field"><label>GST %</label><input type="number" id="fGst" value="${p.gst}" min="0" max="28"></div></div>
    <div class="form-row"><div class="field"><label>${id ? 'Current stock (use adjustment)' : 'Opening stock'}</label><input type="number" id="fStock" value="${id ? fmtInt(p.stock) : 0}" min="0" step="0.01" ${id ? 'readonly' : ''}></div>
    <div class="field"><label>Min Stock Alert</label><input type="number" id="fMin" value="${p.min}" min="0" step="0.01"></div></div>
    <div class="form-row"><div class="field"><label>Suggested reorder quantity</label><input type="number" id="fReorder" value="${p.reorderQty || p.min}" min="0" step="0.01"></div><div class="field"><label>Opening stock location</label><select id="fLocation">${state.locations.map(l => `<option value="${esc(l.id)}">${esc(l.name)}</option>`).join('')}</select></div></div>
    <div class="form-row"><div class="field"><label>Cost Price (₹)</label><input type="number" id="fCost" value="${p.cost}" min="0"></div>
    <div class="field"><label>Selling Price (₹) *</label><input type="number" id="fPrice" value="${p.price}" min="0"></div></div>`,
    `<button class="btn btn-accent" onclick="saveItem('${id || ''}')">Save</button><button class="btn btn-ghost" onclick="closeModal()">Cancel</button>`);
};
window.saveItem = (id) => {
  const name = $('#fName').value.trim(); if (!name) return toast('Item name required', 'err');
  const opening = id ? 0 : Math.max(0, Number($('#fStock').value) || 0);
  const d = { name, sku: $('#fSku').value.trim(), cat: $('#fCat').value.trim() || 'General', unit: $('#fUnit').value, gst: Math.max(0, Number($('#fGst').value) || 0), min: Math.max(0, Number($('#fMin').value) || 0), reorderQty: Math.max(0, Number($('#fReorder').value) || 0), cost: Math.max(0, Number($('#fCost').value) || 0), price: Math.max(0, Number($('#fPrice').value) || 0) };
  if (d.sku && state.products.some(p => p.sku && p.sku.toLowerCase() === d.sku.toLowerCase() && p.id !== id)) return toast('SKU already exists', 'err');
  let product;
  if (id) { product = prod(id); Object.assign(product, d); }
  else { product = { id: 'p' + uid(), stock: 0, ...d }; state.products.push(product); }
  if (opening > 0) receiveBatch(product, opening, { locationId: $('#fLocation').value, unitCost: d.cost, lotNo: 'Opening', kind: 'Opening', reference: 'Opening stock', source: 'opening' });
  saveState(); closeModal(); renderInventory(); updateBadges(); toast('Item saved', 'ok');
  if(CUR === 'billing') renderBilling();
};
window.adjustStock = (id) => {
  const p = prod(id); if (!p) return;
  const locationId = state.locations[0] && state.locations[0].id;
  openModal('Adjust stock — ' + esc(p.name), `<div class="field"><label>Location</label><select id="adjustLocation">${state.locations.map(l => `<option value="${esc(l.id)}" ${l.id === locationId ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></div><div class="field"><label>Quantity change (+/-)</label><input id="adjustQty" type="number" step="0.01" placeholder="e.g. 10 or -2"></div><div class="field"><label>Reason</label><input id="adjustReason" placeholder="Damage, count correction, etc."></div>`,
    `<button class="btn btn-accent" onclick="saveStockAdjustment('${esc(id)}')">Save adjustment</button><button class="btn btn-ghost" onclick="closeModal()">Cancel</button>`);
};
window.saveStockAdjustment = (id) => {
  const p = prod(id), locationId = $('#adjustLocation').value, qty = Number($('#adjustQty').value), note = $('#adjustReason').value.trim();
  if (!p || !Number.isFinite(qty) || qty === 0 || !note) return toast('Enter a non-zero quantity and reason', 'err');
  if (qty > 0) receiveBatch(p, qty, { locationId, unitCost: p.cost, lotNo: 'Adjustment', kind: 'Adjustment', note, source: 'adjustment' });
  else if (!consumeBatches(p, -qty, locationId, 'Adjustment', '', note, true)) return toast('Adjustment is greater than stock at this location', 'err');
  saveState(); closeModal(); renderInventory(); updateBadges(); toast('Stock adjustment saved', 'ok');
};
window.delItem = (id) => { const p = prod(id); if (p && p.stock > 0) return toast('Move or adjust all stock to zero before removing this item', 'err'); if (p && confirm(`Remove "${p.name}" from the item list? Historical movements will remain.`)) { state.products = state.products.filter(x => x.id !== id); saveState(); renderInventory(); updateBadges(); } };
$('#addIngredientBtn').addEventListener('click', () => itemForm());
$('#transferStockBtn').addEventListener('click', () => {
  const id = $('#transferProduct').value, qty = Number($('#transferQty').value), from = $('#transferFrom').value, to = $('#transferTo').value, p = prod(id);
  if (!p || !Number.isFinite(qty) || qty <= 0 || !from || !to || from === to) return toast('Choose item, quantity, and two different locations', 'err');
  const candidates = state.batches.filter(b => b.productId === id && b.locationId === from && b.quantity > 0).sort((a, b) => (a.expiryDate || '9999-12-31').localeCompare(b.expiryDate || '9999-12-31'));
  if (sum(candidates, b => b.quantity) < qty) return toast('Not enough stock to transfer', 'err');
  let remaining = r2(qty);
  candidates.forEach(source => {
    if (remaining <= 0) return;
    const moved = Math.min(source.quantity, remaining); source.quantity = r2(source.quantity - moved); remaining = r2(remaining - moved);
    recordStockMovement(p, source, 'Transfer out', -moved, from, locationById(to).name, '', 'transfer');
    const target = { ...source, id: 'bt' + uid(), locationId: to, quantity: moved, receivedAt: source.receivedAt, source: 'transfer' };
    state.batches.push(target);
    recordStockMovement(p, target, 'Transfer in', moved, to, locationById(from).name, '', 'transfer');
  });
  syncProductStock(id); $('#transferQty').value = ''; saveState(); renderInventory(); renderBilling(); renderPurchases(); toast('Stock transferred', 'ok');
});

function renderPurchases() {
  if (!$('#poDate').value) $('#poDate').value = todayStr();
  $('#poIngredient').innerHTML = state.products.filter(i => !i.isService).map(i => `<option value="${i.id}">${esc(i.name)}</option>`).join('');
  fillLocationSelect('#poLocation', $('#poLocation').value);
  fillPartySel();
  $('#purchaseLogBody').innerHTML = docs('p').reverse().slice(0, 100).map(x => `<tr><td>${new Date(x.date).toLocaleDateString('en-IN')}<br><small>${esc(x.d.invoiceNo || '')}</small></td><td>${esc(x.d.name)}</td><td>${esc(x.pname)}</td><td class="num">${fmtInt(x.d.qty)}</td><td class="num">${fmt(x.total)}<br><small>Input GST ${fmt(x.d.tax || 0)}</small></td><td>${statusTag(x)}</td><td>${x.due > 0.009 ? `<button class="btn btn-green btn-sm" onclick="payModal('p','${x.id}')">Pay</button>` : ''}</td></tr>`).join('') || `<tr><td colspan="7"><div class="empty-state" style="padding:24px">No purchases yet</div></td></tr>`;
}
$('#recordPurchaseBtn').addEventListener('click', () => {
  const id = $('#poIngredient').value, qty = Number($('#poQty').value), cost = Number($('#poCost').value) || 0, tax = Number($('#poTax').value) || 0, vid = $('#poVendor').value, mode = $('#poMode').value, v = party(vid), invoiceDate = $('#poDate').value;
  if (!id || !qty || qty <= 0) return toast('Select an item and a quantity', 'err');
  if (!invoiceDate) return toast('Enter the invoice date', 'err');
  if (cost <= 0 || tax < 0 || tax > cost) return toast('Enter a valid invoice total and GST amount', 'err');
  if (mode === 'Credit' && !v) return toast('Select a vendor for credit purchases', 'err');
  const p = prod(id); if (!p) return;
  const inventoryCost = r2(cost - tax), unitCost = r2(inventoryCost / qty), oldQuantity = p.stock, oldCost = Number(p.cost) || 0;
  const locationId = $('#poLocation').value, invoiceNo = $('#poInvoice').value.trim(), receivedAt = new Date().toISOString(), transactionDate = new Date(invoiceDate + 'T12:00:00').toISOString();
  const po = { id: 'po' + uid(), date: transactionDate, receivedAt, pid: id, name: p.name, qty, cost, inventoryCost, tax, invoiceNo, partyId: vid, vendor: v ? v.name : '', mode, locationId, payments: [] };
  const batch = receiveBatch(p, qty, { locationId, unitCost, lotNo: $('#poBatch').value.trim(), expiryDate: $('#poExpiry').value, receivedAt, kind: 'Purchase', reference: invoiceNo || po.id, source: 'purchase' });
  po.batchId = batch.id;
  if (oldQuantity + qty > 0) p.cost = r2((oldQuantity * oldCost + inventoryCost) / (oldQuantity + qty));
  if (mode !== 'Credit' && cost > 0) addPay(po, cost, mode, invoiceDate);
  state.purchases.push(po); saveState();
  ['#poQty', '#poCost', '#poTax', '#poInvoice', '#poBatch', '#poExpiry'].forEach(sel => $(sel).value = '');
  $('#poTax').value = '0'; $('#poDate').value = todayStr(); renderPurchases(); renderInventory(); updateBadges(); toast('Purchase and batch recorded', 'ok');
});

function renderExpenses() {
  if (!$('#expDate').value) $('#expDate').value = todayStr();
  const m = todayStr().slice(0, 7), L = [...state.expenses].reverse();
  $('#expMonth').textContent = 'This month: ' + fmt(sum(state.expenses.filter(e => dkey(e.date).slice(0, 7) === m), e => e.amount));
  $('#expBody').innerHTML = L.slice(0, 100).map(e => `<tr><td>${new Date(e.date).toLocaleDateString('en-IN')}</td><td>${esc(e.cat)}${e.note ? `<br><span style="font-size:11px;color:var(--muted)">${esc(e.note)} · ${e.mode}</span>` : ` <span style="font-size:11px;color:var(--muted)">· ${e.mode}</span>`}</td><td class="num">${fmt(e.amount)}</td><td><button class="btn btn-danger btn-sm" onclick="delExp('${e.id}')">✕</button></td></tr>`).join('') || `<tr><td colspan="4"><div class="empty-state" style="padding:24px">No expenses</div></td></tr>`;
}
$('#addExpBtn').addEventListener('click', () => {
  const amount = Number($('#expAmt').value), cat = $('#expCat').value.trim();
  if (!amount || amount <= 0 || !cat) return toast('Enter a category and amount', 'err');
  state.expenses.push({ id: 'ex' + uid(), date: new Date(($('#expDate').value || todayStr()) + 'T12:00:00').toISOString(), cat, amount: r2(amount), mode: $('#expMode').value, note: $('#expNote').value.trim() });
  saveState(); $('#expAmt').value = ''; $('#expNote').value = ''; renderExpenses(); toast('Expense added', 'ok');
});
window.delExp = (id) => { if (confirm('Delete this expense?')) { state.expenses = state.expenses.filter(e => e.id !== id); saveState(); renderExpenses(); } };

const REPORTS = { sales: 'Sales Summary', daily: 'Day-wise Sales & Profit', items: 'Item-wise Sales', category: 'Category-wise Sales', payment: 'Payment Modes', gst: 'GST Summary', recv: 'Receivable (Outstanding)', pay: 'Payable (Outstanding)', ledger: 'Party Ledger', cash: 'Cash Book', bank: 'Bank Book', expense: 'Expense Report', pnl: 'Profit & Loss', stock: 'Stock Valuation', low: 'Low Stock', purchase: 'Purchase Report' };

function renderStoreSelector() {
  const storeSel = $('#repStore'); if (!storeSel) return;
  let opts = `<option value="current">Current Store (${esc(cloudStoresMeta[currentStoreId] || 'Main')})</option>`;
  opts += `<option value="all">All Stores (Overall)</option>`;
  Object.entries(cloudStoresMeta).forEach(([sid, name]) => {
    opts += `<option value="${sid}" ${reportStoreFilter === sid ? 'selected' : ''}>${esc(name)}</option>`;
  });
  storeSel.innerHTML = opts;
  storeSel.value = reportStoreFilter;
  storeSel.dataset.lastMeta = JSON.stringify(cloudStoresMeta);
  storeSel.dataset.lastCur = currentStoreId;
}

function renderReportPartyDropdown() {
  const rp = rData();
  const pv = $('#repParty').value;
  $('#repParty').innerHTML = '<option value="">All Parties</option>' + rp.parties.map(p => {
    const suffix = reportStoreFilter === 'all' && p._store ? ` (${esc(p._store)})` : '';
    return `<option value="${p.id}" ${p.id === pv ? 'selected' : ''}>${esc(p.name)}${suffix}</option>`;
  }).join('');
}

function renderReportsPage() {
  if (!$('#repFrom').value) { $('#repFrom').value = todayStr().slice(0, 8) + '01'; $('#repTo').value = todayStr(); }
  const storeSel = $('#repStore');
  const metaChanged = !storeSel
    || storeSel.dataset.lastMeta !== JSON.stringify(cloudStoresMeta)
    || storeSel.dataset.lastCur !== currentStoreId;
  if (metaChanged) renderStoreSelector();
  renderReportPartyDropdown();
  if (!activeReport) activeReport = 'sales';
  $('#reportGrid').innerHTML = Object.entries(REPORTS).map(([k, v]) => `<button class="rep-btn ${k === activeReport ? 'active' : ''}" data-r="${k}">${v}</button>`).join('');
  $$('.rep-btn').forEach(b => b.addEventListener('click', () => { activeReport = b.dataset.r; renderReportsPage(); }));
  if (activeReport) showReport();
}
['#repFrom', '#repTo', '#repParty'].forEach(s => $(s).addEventListener('change', () => activeReport && showReport()));

function showReport() {
  const from = $('#repFrom').value, to = $('#repTo').value, rp = $('#repParty').value;
  const inR = (iso) => { const d = dkey(iso); return d >= from && d <= to; }, pf = (pid) => !rp || pid === rp;
  const rd = rData();
  const bills = rd.bills.filter(b => inR(b.date) && pf(b.partyId));
  const showStoreCol = reportStoreFilter === 'all';
  let head = [], rows = [], money = [], foot = null;
  const T = (arr, idx) => idx.map(i => i === 0 ? 'Total' : sum(arr, r => r[i]));
  const grp = (keyFn) => { const m = {}; bills.forEach(b => b.items.forEach(it => { const k = keyFn(it), a = m[k] = m[k] || { q: 0, v: 0, p: 0 }; a.q += it.qty; a.v += it.price * it.qty; a.p += (it.price - (it.cost || 0)) * it.qty; })); return Object.entries(m); };
  const A = activeReport;

  if (A === 'sales') {
    if (showStoreCol) {
      head = ['Store', 'Bill No', 'Date', 'Customer', 'Mode', 'Subtotal', 'Discount', 'GST', 'Total', 'Received', 'Due']; money = [5, 6, 7, 8, 9, 10];
      rows = bills.map(b => { const x = rInfo('r', b); return [b._store || '', b.id, new Date(b.date).toLocaleDateString('en-IN'), x.pname, b.mode, b.subtotal ?? b.total, b.discount || 0, b.tax || 0, b.total, x.paid, x.due]; });
      foot = ['', 'Total', '', '', '', ...[5, 6, 7, 8, 9, 10].map(i => sum(rows, r => r[i]))];
    } else {
      head = ['Bill No', 'Date', 'Customer', 'Mode', 'Subtotal', 'Discount', 'GST', 'Total', 'Received', 'Due']; money = [4, 5, 6, 7, 8, 9];
      rows = bills.map(b => { const x = rInfo('r', b); return [b.id, new Date(b.date).toLocaleDateString('en-IN'), x.pname, b.mode, b.subtotal ?? b.total, b.discount || 0, b.tax || 0, b.total, x.paid, x.due]; });
      foot = ['Total', '', '', '', ...[4, 5, 6, 7, 8, 9].map(i => sum(rows, r => r[i]))];
    }
  } else if (A === 'daily') {
    head = ['Date', 'Bills', 'Sales', 'Cost of Goods', 'Gross Profit']; money = [2, 3, 4];
    const m = {}; bills.forEach(b => { const k = dkey(b.date), a = m[k] = m[k] || [0, 0, 0]; a[0]++; a[1] += b.total; a[2] += sum(b.items, i => (i.cost || 0) * i.qty); });
    rows = Object.keys(m).sort().map(k => [k, m[k][0], m[k][1], m[k][2], m[k][1] - m[k][2]]); foot = T(rows, [0, 1, 2, 3, 4]);
  } else if (A === 'items' || A === 'category') {
    head = [A === 'items' ? 'Item' : 'Category', 'Qty Sold', 'Sales', 'Profit']; money = [2, 3];
    rows = grp(it => A === 'items' ? it.name : (it.cat || 'General')).sort((a, b) => b[1].v - a[1].v).map(([k, a]) => [k, a.q, a.v, a.p]); foot = T(rows, [0, 1, 2, 3]);
  } else if (A === 'payment') {
    head = ['Mode', 'Bills', 'Billed', 'Received', 'Outstanding']; money = [2, 3, 4];
    const m = {}; bills.forEach(b => { const x = rInfo('r', b), a = m[b.mode] = m[b.mode] || [0, 0, 0, 0]; a[0]++; a[1] += b.total; a[2] += x.paid; a[3] += x.due; });
    rows = Object.entries(m).map(([k, a]) => [k, ...a]); foot = T(rows, [0, 1, 2, 3, 4]);
  } else if (A === 'gst') {
    head = ['GST Rate', 'Taxable Value', 'GST Amount', 'Total']; money = [1, 2, 3];
    const m = {}; bills.forEach(b => b.items.forEach(it => { const t = it.price * it.qty * (1 - (b.discountPct || 0) / 100), a = m[it.gst] = m[it.gst] || [0, 0]; a[0] += t; a[1] += t * it.gst / 100; }));
    rows = Object.keys(m).sort((a, b) => a - b).map(k => [k + '%', m[k][0], m[k][1], m[k][0] + m[k][1]]); foot = T(rows, [0, 1, 2, 3]);
  } else if (A === 'recv' || A === 'pay') {
    const s = A === 'recv' ? 'r' : 'p';
    if (showStoreCol) {
      head = ['Store', 'Party', 'Ref', 'Date', 'Age (days)', 'Total', 'Paid', 'Due']; money = [5, 6, 7];
      rows = rDueDocs(s).filter(x => pf(x.pid)).sort((a, b) => new Date(a.date) - new Date(b.date)).map(x => [x.store || '', x.pname, x.ref, new Date(x.date).toLocaleDateString('en-IN'), days(x.date), x.total, x.paid, x.due]);
      foot = ['', 'Total', '', '', '', ...[5, 6, 7].map(i => sum(rows, r => r[i]))];
    } else {
      head = ['Party', 'Ref', 'Date', 'Age (days)', 'Total', 'Paid', 'Due']; money = [4, 5, 6];
      rows = rDueDocs(s).filter(x => pf(x.pid)).sort((a, b) => new Date(a.date) - new Date(b.date)).map(x => [x.pname, x.ref, new Date(x.date).toLocaleDateString('en-IN'), days(x.date), x.total, x.paid, x.due]);
      foot = ['Total', '', '', '', ...[4, 5, 6].map(i => sum(rows, r => r[i]))];
    }
  } else if (A === 'ledger') {
    if (!rp) { $('#reportTitle').textContent = REPORTS[A]; lastReport = null; $('#reportOutput').innerHTML = `<div class="empty-state"><div class="ico">☻</div><div>Select a party above</div></div>`; return; }
    head = ['Date', 'Type', 'Particulars', 'Debit', 'Credit', 'Balance']; money = [3, 4, 5];
    ['r', 'p'].forEach(s => rLedgerRows(s, rp).filter(r => inR(r[0])).forEach(r => rows.push([new Date(r[0]).toLocaleDateString('en-IN'), s === 'r' ? 'Sales' : 'Purchase', r[1], r[2], r[3], r[4]])));
    foot = ['Total', '', '', sum(rows, r => r[3]), sum(rows, r => r[4]), ''];
  } else if (A === 'cash' || A === 'bank') {
    const E = rBookEntries(A === 'cash' ? 'Cash' : 'Bank');
    if (showStoreCol) {
      head = ['Store', 'Date', 'Particulars', 'Party / Note', 'Money In', 'Money Out', 'Balance']; money = [4, 5, 6];
      let bal = sum(E.filter(e => dkey(e.d) < from), e => e.i - e.o);
      rows = [['', '', 'Opening Balance', '', 0, 0, bal]];
      E.filter(e => inR(e.d)).forEach(e => { bal = r2(bal + e.i - e.o); rows.push([e.store || '', new Date(e.d).toLocaleDateString('en-IN'), e.t, e.p, e.i, e.o, bal]); });
      foot = ['', 'Total', '', '', sum(rows, r => r[4]), sum(rows, r => r[5]), bal];
    } else {
      head = ['Date', 'Particulars', 'Party / Note', 'Money In', 'Money Out', 'Balance']; money = [3, 4, 5];
      let bal = sum(E.filter(e => dkey(e.d) < from), e => e.i - e.o);
      rows = [['', 'Opening Balance', '', 0, 0, bal]];
      E.filter(e => inR(e.d)).forEach(e => { bal = r2(bal + e.i - e.o); rows.push([new Date(e.d).toLocaleDateString('en-IN'), e.t, e.p, e.i, e.o, bal]); });
      foot = ['Total', '', '', sum(rows, r => r[3]), sum(rows, r => r[4]), bal];
    }
  } else if (A === 'expense') {
    if (showStoreCol) {
      head = ['Store', 'Date', 'Category', 'Note', 'Mode', 'Amount']; money = [5];
      rows = rd.expenses.filter(e => inR(e.date)).map(e => [e._store || '', new Date(e.date).toLocaleDateString('en-IN'), e.cat, e.note, e.mode, e.amount]);
      foot = ['', 'Total', '', '', '', sum(rows, r => r[5])];
    } else {
      head = ['Date', 'Category', 'Note', 'Mode', 'Amount']; money = [4];
      rows = rd.expenses.filter(e => inR(e.date)).map(e => [new Date(e.date).toLocaleDateString('en-IN'), e.cat, e.note, e.mode, e.amount]);
      foot = ['Total', '', '', '', sum(rows, r => r[4])];
    }
  } else if (A === 'pnl') {
    head = ['Particulars', 'Amount']; money = [1];
    const all = rd.bills.filter(b => inR(b.date)), sales = sum(all, b => (b.subtotal ?? b.total) - (b.discount || 0)), cogs = sum(all, b => sum(b.items, i => (i.cost || 0) * i.qty)), ex = sum(rd.expenses.filter(e => inR(e.date)), e => e.amount);
    rows = [['Sales (excl. GST)', sales], ['Less: Cost of Goods Sold', cogs], ['Gross Profit', sales - cogs], ['Less: Expenses', ex], ['NET PROFIT', sales - cogs - ex]];
  } else if (A === 'stock') {
    if (showStoreCol) {
      head = ['Store', 'Item', 'SKU', 'Category', 'Stock', 'Unit', 'Cost', 'Value']; money = [6, 7];
      rows = rd.products.map(p => [p._store || '', p.name, p.sku || '', p.cat || 'General', p.stock, p.unit, p.cost, p.stock * p.cost]);
      foot = ['', 'Total', '', '', '', '', '', sum(rows, r => r[7])];
    } else {
      head = ['Item', 'SKU', 'Category', 'Stock', 'Unit', 'Cost', 'Value']; money = [5, 6];
      rows = rd.products.map(p => [p.name, p.sku || '', p.cat || 'General', p.stock, p.unit, p.cost, p.stock * p.cost]);
      foot = ['Total', '', '', '', '', '', sum(rows, r => r[6])];
    }
  } else if (A === 'low') {
    if (showStoreCol) {
      head = ['Store', 'Item', 'Stock', 'Min', 'Unit', 'Short By'];
      rows = rd.products.filter(p => p.stock <= p.min).map(p => [p._store || '', p.name, p.stock, p.min, p.unit, Math.max(0, p.min - p.stock)]);
    } else {
      head = ['Item', 'Stock', 'Min', 'Unit', 'Short By'];
      rows = rd.products.filter(p => p.stock <= p.min).map(p => [p.name, p.stock, p.min, p.unit, Math.max(0, p.min - p.stock)]);
    }
  } else if (A === 'purchase') {
    if (showStoreCol) {
      head = ['Store', 'Date', 'Item', 'Vendor', 'Qty', 'Cost', 'Paid', 'Due']; money = [5, 6, 7];
      rows = rDocs('p').filter(x => inR(x.date) && pf(x.pid)).map(x => [x.store || '', new Date(x.date).toLocaleDateString('en-IN'), x.d.name, x.pname, x.d.qty, x.total, x.paid, x.due]);
      foot = ['', 'Total', '', '', sum(rows, r => r[4]), sum(rows, r => r[5]), sum(rows, r => r[6]), sum(rows, r => r[7])];
    } else {
      head = ['Date', 'Item', 'Vendor', 'Qty', 'Cost', 'Paid', 'Due']; money = [4, 5, 6];
      rows = rDocs('p').filter(x => inR(x.date) && pf(x.pid)).map(x => [new Date(x.date).toLocaleDateString('en-IN'), x.d.name, x.pname, x.d.qty, x.total, x.paid, x.due]);
      foot = ['Total', '', '', sum(rows, r => r[3]), sum(rows, r => r[4]), sum(rows, r => r[5]), sum(rows, r => r[6])];
    }
  }
  const cell = (v, i) => money.includes(i) ? `<td class="num">${fmt(v)}</td>` : typeof v === 'number' ? `<td class="num">${fmtInt(v)}</td>` : `<td>${esc(v)}</td>`;
  lastReport = { title: REPORTS[A], head, rows, foot, from, to };
  $('#reportTitle').textContent = REPORTS[A] + (reportStoreFilter === 'all' ? ' — All Stores' : '');
  if (rows.length) {
    $('#reportOutput').innerHTML = `<div class="table-wrap"><table><thead><tr>${head.map((h, i) => `<th class="${money.includes(i) || (rows[0] && typeof rows[0][i] === 'number') ? 'num' : ''}">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(cell).join('')}</tr>`).join('')}</tbody>${foot ? `<tfoot><tr>${foot.map(cell).join('')}</tr></tfoot>` : ''}</table></div>`;
    applyMobileTableToReports();
  } else {
    $('#reportOutput').innerHTML = `<div class="empty-state"><div class="ico">▥</div><div>No data for this period</div></div>`;
  }
}

function applyMobileTableToReports() {
  const tables = document.querySelectorAll('#reportOutput table');
  tables.forEach(t => {
    t.classList.add('mc');
    const hs = [...t.querySelectorAll('thead th')].map(h => h.textContent.trim());
    ['tbody', 'tfoot'].forEach(section => {
      t.querySelectorAll(section + ' tr').forEach(tr => {
        [...tr.children].forEach((td, i) => {
          if (!td.hasAttribute('colspan')) td.setAttribute('data-label', hs[i] || '');
        });
      });
    });
  });
}

$('#exportBtn').addEventListener('click', () => {
  if (!lastReport || !lastReport.rows.length) return toast('Select a report first', 'err');
  const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const csv = [lastReport.head, ...lastReport.rows, ...(lastReport.foot ? [lastReport.foot] : [])].map(r => r.map(q).join(',')).join('\n');
  download(lastReport.title.replace(/\W+/g, '_') + '_' + todayStr() + '.csv', '\ufeff' + csv, 'text/csv');
});
$('#printRepBtn').addEventListener('click', () => {
  if (!lastReport || !lastReport.rows.length) return toast('Select a report first', 'err');
  printDoc(`<html><head><title>${esc(lastReport.title)}</title><style>body{font-family:Arial;margin:24px;font-size:12px}h2{margin-bottom:4px}table{width:100%;border-collapse:collapse;margin-top:12px}th,td{border:1px solid #ccc;padding:6px;text-align:left}th{background:#eee}.num{text-align:right}tfoot td{font-weight:bold}</style></head><body><h2>${esc(state.settings.name)}</h2><b>${esc(lastReport.title)}</b> (${lastReport.from} to ${lastReport.to})${$('#reportOutput').innerHTML}</body></html>`);
});

function download(name, data, type) {
  try {
    const blob = (data instanceof Blob) ? data : new Blob([data], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.appendChild(a); a.click();
    setTimeout(() => { try { URL.revokeObjectURL(url); a.remove(); } catch(e){} }, 5000);
  } catch (e) { toast('Download nahi ho paya: ' + e.message, 'err'); }
}
async function shareFile(file, text) {
  if (!(navigator.canShare && navigator.canShare({ files: [file] }))) return false;
  try { await navigator.share(text ? { files: [file], text } : { files: [file] }); return true; }
  catch (e) { return !!(e && e.name === 'AbortError'); }
}

function renderBillHistory() {
  const q = ($('#billSearch').value || '').toLowerCase(), f = $('#billFilter').value, fr = $('#billFrom').value, to = $('#billTo').value;
  const list = docs('r').reverse().filter(x => (!q || (x.id + ' ' + x.pname + ' ' + ((x.d.customer && x.d.customer.phone) || '')).toLowerCase().includes(q)) && (!f || (f === 'due') === (x.due > 0.009)) && (!fr || dkey(x.date) >= fr) && (!to || dkey(x.date) <= to));
  $('#billSummary').innerHTML = `<div class="ss-item">Bills<b>${fmtInt(list.length)}</b></div><div class="ss-item">Total<b>${fmt(sum(list, x => x.total))}</b></div><div class="ss-item">Received<b style="color:var(--green)">${fmt(sum(list, x => x.paid))}</b></div><div class="ss-item">Outstanding<b style="color:var(--red)">${fmt(sum(list, x => x.due))}</b></div>`;
  $('#billHistoryBody').innerHTML = list.map(x => `<tr><td><b>${esc(x.id)}</b></td><td>${new Date(x.date).toLocaleString('en-IN')}</td><td>${esc(x.pname)}</td><td class="num">${x.d.items.length}</td><td class="num">${fmt(x.total)}</td><td>${esc(x.d.mode)}</td><td>${statusTag(x)}</td><td><div class="btn-row"><button class="btn btn-primary btn-sm" onclick="viewBill('${x.id}')">View</button><button class="btn btn-ghost btn-sm" onclick="pdfBill('${x.id}')">PDF</button><button class="btn btn-ghost btn-sm" onclick="shareBill('${x.id}')">WhatsApp</button><button class="btn btn-primary btn-sm" onclick="printThermal('${x.id}')">80mm</button>${x.due > 0.009 ? `<button class="btn btn-green btn-sm" onclick="payModal('r','${x.id}')">Receive</button>` : ''}<button class="btn btn-danger btn-sm" onclick="delBill('${x.id}')">✕</button></div></td></tr>`).join('') || `<tr><td colspan="8"><div class="empty-state" style="padding:24px">No bills match this filter</div></td></tr>`;
}
['#billSearch', '#billFrom', '#billTo'].forEach(k => $(k).addEventListener('input', renderBillHistory));
$('#billFilter').addEventListener('change', renderBillHistory);
window.delBill = (id) => {
  if (reportState) return toast('Please switch to that store before deleting', 'err');
  const b = state.bills.find(x => x.id === id); if (!b || !confirm(`Delete bill ${id}? Stock will be restored and its payments will be removed.`)) return;
  b.items.forEach(it => { const p = prod(it.id); if (p) p.stock = r2(p.stock + it.qty); });
  state.bills = state.bills.filter(x => x.id !== id); saveState(); renderBillHistory(); updateBadges(); toast('Bill deleted — stock restored', 'ok');
};

function renderSettings() {
  const s = state.settings;
  $('#setName').value = s.name; $('#setAddress').value = s.address; $('#setPhone').value = s.phone; $('#setPrefix').value = s.prefix;
  $('#setGst').value = s.gst; $('#setGstRate').value = s.gstRate; $('#setFooter').value = s.footer; $('#setBank').value = s.bank;
  $('#logoPrev').innerHTML = s.logo ? `<img src="${s.logo}">` : 'No logo';
  const dmToggle = $('#darkModeToggle'); if(dmToggle) dmToggle.checked = s.darkMode;
  const toggle = $('#autoBackupToggle'); if (toggle) toggle.checked = s.autoBackup !== false;
  const lb = localStorage.getItem('lastAutoBackup'), el = $('#lastBackupTime');
  if(el) el.textContent = lb ? `Last Auto-Backup: ${new Date(lb).toLocaleString('en-IN')}` : 'Last Auto-Backup: Never';
}
$('#saveSettingsBtn').addEventListener('click', () => {
  const s = state.settings;
  s.name = $('#setName').value.trim() || 'Dhanvishta Business'; s.address = $('#setAddress').value.trim(); s.phone = $('#setPhone').value.trim();
  s.prefix = ($('#setPrefix').value.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '')) || 'INV'; s.gst = $('#setGst').value.trim().toUpperCase(); s.gstRate = Number($('#setGstRate').value) || 0; s.footer = $('#setFooter').value.trim(); s.bank = $('#setBank').value.trim();
  saveState(); toast('Saved', 'ok');
});
$('#logoUpBtn').addEventListener('click', () => $('#logoFile').click());
$('#logoFile').addEventListener('change', (e) => {
  const f = e.target.files[0]; if (!f) return;
  const rd = new FileReader();
  rd.onload = () => {
    const img = new Image();
    img.onload = () => {
      const sc = Math.min(1, 400 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      state.settings.logo = c.toDataURL('image/png'); saveState(); renderSettings(); toast('Logo saved — it will now print on your bills', 'ok');
    };
    img.onerror = () => toast('Invalid image file', 'err'); img.src = rd.result;
  };
  rd.readAsDataURL(f); e.target.value = '';
});
$('#logoDelBtn').addEventListener('click', () => { state.settings.logo = ''; saveState(); renderSettings(); });
$('#backupBtn').addEventListener('click', manualBackup);
$('#restoreBtn').addEventListener('click', () => $('#restoreFile').click());
$('#restoreFile').addEventListener('change', (e) => {
  const f = e.target.files[0]; if (!f) return;
  const rd = new FileReader();
  rd.onload = () => { try { const d = JSON.parse(rd.result); if (!d.settings || !Array.isArray(d.bills)) throw 0; if (!confirm('Current data will be replaced. Continue?')) return; putBackup('manual').then(() => { state = migrate(d); localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); location.reload(); }); } catch (x) { toast('Invalid backup file', 'err'); } };
  rd.readAsText(f); e.target.value = '';
});
$('#resetBtn').addEventListener('click', () => { if (confirm('Reset all local data?') && prompt('Type RESET to confirm') === 'RESET') { state = seedData(); saveState(); location.reload(); } });

window.goPage = (p) => { const b = $('.nav-item[data-page="' + p + '"]'); if (b) b.click(); };
let cartSeen = false;
try { new IntersectionObserver(es => { cartSeen = es[0].isIntersecting; updateCartBar(); }).observe($('.cart-actions')); } catch (e) {}
function updateCartBar() {
  const bar = $('#cartBar'); if (!bar) return;
  const n = cart.reduce((s, x) => s + x.qty, 0);
  $('#cbInfo').textContent = n + ' item' + (n > 1 ? 's' : '') + ' · ' + fmt(calc().total);
  bar.classList.toggle('show', CUR === 'billing' && n > 0 && !cartSeen);
}
['#invBody', '#partyBody', '#outParty', '#outBills', '#billHistoryBody', '#purchaseLogBody', '#expBody', '#topItemsBody', '#debtorBody'].forEach(sel => {
  const tb = $(sel); if (!tb) return; const t = tb.closest('table'); t.classList.add('mc');
  const hs = [...t.querySelectorAll('thead th')].map(h => h.textContent.trim());
  const lab = () => tb.querySelectorAll('tr').forEach(tr => [...tr.children].forEach((td, i) => { if (!td.hasAttribute('colspan')) td.setAttribute('data-label', hs[i] || ''); }));
  new MutationObserver(lab).observe(tb, { childList: true }); lab();
});
window.addEventListener('resize', () => { if (CUR === 'dashboard') drawSalesChart(); });

function updateBadges() {
  $$('.bn-item').forEach(b => b.classList.toggle('active', b.dataset.page === CUR));
  updateCartBar();
  const low = state.products.filter(i => !i.isService && sum(state.locations, l => stockAtLocation(i.id, l.id)) <= i.min).length, b = $('#stockBadge');
  if (low > 0) { b.textContent = low; b.style.display = 'inline-block'; } else b.style.display = 'none';
  const due = dueDocs('r').length, d = $('#dueBadge');
  if (due > 0) { d.textContent = due; d.style.display = 'inline-block'; } else d.style.display = 'none';
  const d2 = $('#dueBadge2'); if (d2) { d2.textContent = due; d2.style.display = due > 0 ? 'inline-block' : 'none'; }
}

function tickClock() { $('#clock').textContent = new Date().toLocaleString('en-IN', { weekday: 'short', hour: '2-digit', minute: '2-digit' }); }
setInterval(tickClock, 30000);

(function () {
  const stack = [];
  let ignoreNextPop = false;

  const _om = openModal, _cm = closeModal;

  openModal = function () {
    _om.apply(this, arguments);
    stack.push('modal');
    history.pushState({ ui: stack.length }, '');
  };

  function goBackSilently() {
    ignoreNextPop = true;
    history.back();
  }

  closeModal = function () {
    _cm();
    if (stack[stack.length - 1] === 'modal') {
      stack.pop();
      goBackSilently();
    }
  };

  window._pushInvoiceState = function () {
    stack.push('invoice');
    history.pushState({ ui: stack.length }, '');
  };

  window._popInvoiceState = function () {
    if (stack[stack.length - 1] === 'invoice') {
      stack.pop();
      goBackSilently();
    }
  };

  window.addEventListener('popstate', () => {
    if (ignoreNextPop) { ignoreNextPop = false; return; }

    const top = stack.pop();

    if (top === 'invoice') {
      $('#invoiceScreen').classList.remove('open');
      document.body.classList.remove('modal-open');
      currentInvoiceId = null;
      return;
    }

    if (top === 'modal') {
      _cm();
      return;
    }

    const sb = document.getElementById('sidebar');
    if (sb && sb.classList.contains('open')) closeSidebar();
  });
})();

/*DHANVI_PATCH_V2*/
(function () {
  const C = window.Capacitor; if (!C || !C.isNativePlatform || !C.isNativePlatform()) return;
  const P = C.Plugins || {};
  if (P.App) P.App.addListener('backButton', () => {
    if ($('#modalBackdrop').classList.contains('open')) return closeModal();
    if ($('#invoiceScreen').classList.contains('open')) return closeInvoice();
    if ($('#sidebar').classList.contains('open')) return closeSidebar();
    if (CUR !== 'dashboard') return goPage('dashboard');
    P.App.exitApp();
  });
  if (P.StatusBar) { P.StatusBar.setBackgroundColor({ color: '#12103a' }).catch(() => {}); P.StatusBar.setStyle({ style: 'DARK' }).catch(() => {}); }
  async function shareUri(fname, data, title, text, enc) {
    const o = { path: fname, data, directory: 'CACHE' }; if (enc) o.encoding = enc;
    await P.Filesystem.writeFile(o);
    const r = await P.Filesystem.getUri({ path: fname, directory: 'CACHE' });
    await P.Share.share({ title, text, url: r.uri, dialogTitle: title });
  }
  const fail = (e) => { if (!/cancel/i.test((e && e.message) || '')) toast('Share nahi hua: ' + (e && e.message), 'err'); };
  window.shareInvoice = async (id) => {
    id = id || currentInvoiceId; const b = findBill(id); if (!b) return;
    const doc = buildPdf(b); if (!doc) return toast('Could not generate PDF', 'err');
    try { await shareUri(billFile(b), doc.output('datauristring').split(',')[1], 'Invoice ' + b.id, waText(b)); } catch (e) { fail(e); }
  };
  window.pdfBill = window.shareInvoice;
  window.waChat = (id) => window.shareInvoice(id);
  window.printBill = (id) => window.shareInvoice(id);
  download = async function (name, data) {
    try { const t = data instanceof Blob ? await data.text() : data; await shareUri(name, t, name, '', 'utf8'); } catch (e) { fail(e); }
  };
})();

tickClock(); renderPage('dashboard');
