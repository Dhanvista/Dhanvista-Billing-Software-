/* FRONTEND: Sign in / Sign up screen + cloud sync. Firebase se baat sirf `Backend` object ke through. */
(function () {
  'use strict';
  var KEYS = ['authToken', 'userName', 'userEmail', 'userPhone', 'userId', 'activeStoreId'];
  var $id = function (i) { return document.getElementById(i); };
  var clearSession = function () { KEYS.forEach(function (k) { localStorage.removeItem(k); }); };
  var isEmail = function (v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v); };
  var normPhone = function (v) { var d = String(v || '').replace(/\D/g, ''); if (d.length === 12 && d.indexOf('91') === 0) d = d.slice(2); if (d.length === 11 && d[0] === '0') d = d.slice(1); return d; };
  function setErr(form, field, t) { var f = form.querySelector('[data-f="' + field + '"]'); if (!f) return; f.classList.toggle('bad', !!t); f.querySelector('.err').textContent = t || ''; }
  function clearErrs(form) { form.querySelectorAll('.f').forEach(function (f) { f.classList.remove('bad'); }); }
  function setMsg(id, t) { var m = $id(id); m.textContent = t || ''; m.className = 'msg ' + (t ? 'err' : ''); }
  function busy(form, on, label) { var b = form.querySelector('.submit'); b.disabled = on; b.textContent = on ? 'Please wait…' : label; }
  function fresh(id) { var f = $id(id), c = f.cloneNode(true); f.parentNode.replaceChild(c, f); return c; }
  function startSession(u) {
    localStorage.setItem('authToken', 'firebase');
    localStorage.setItem('userEmail', u.email); localStorage.setItem('userName', u.name || 'User');
    localStorage.setItem('userPhone', u.phone || ''); localStorage.setItem('userId', u.uid);
    location.reload();
  }

  var fIn = fresh('formIn'), fUp = fresh('formUp');
  [fIn, fUp].forEach(function (f) {
    f.querySelectorAll('[data-toggle]').forEach(function (b) {
      b.onclick = function () { var i = $id(b.dataset.toggle), s = i.type === 'password'; i.type = s ? 'text' : 'password'; b.textContent = s ? 'Hide' : 'Show'; };
    });
  });
  function showTab(up) {
    $id('tabIn').classList.toggle('active', !up); $id('tabUp').classList.toggle('active', up);
    fIn.classList.toggle('active', !up); fUp.classList.toggle('active', up);
    setMsg('msgIn', ''); setMsg('msgUp', '');
  }
  $id('tabIn').onclick = function () { showTab(false); };
  $id('tabUp').onclick = function () { showTab(true); };
  $id('inId').placeholder = 'you@gmail.com';
  var lbl = fIn.querySelector('label[for="inId"]'); if (lbl) lbl.textContent = 'Email';

  fIn.addEventListener('submit', async function (e) {
    e.preventDefault(); clearErrs(fIn); setMsg('msgIn', '');
    var id = $id('inId').value.trim().toLowerCase(), pw = $id('inPw').value, ok = true;
    if (!isEmail(id)) { setErr(fIn, 'identifier', 'Enter your registered email address'); ok = false; }
    if (!pw) { setErr(fIn, 'password', 'Enter your password'); ok = false; }
    if (!ok) return;
    busy(fIn, true);
    try { startSession(await Backend.signIn(id, pw)); }
    catch (err) { setMsg('msgIn', Backend.errorText(err)); busy(fIn, false, 'Sign In'); }
  });

  fUp.addEventListener('submit', async function (e) {
    e.preventDefault(); clearErrs(fUp); setMsg('msgUp', ''); var ok = true;
    var name = $id('upName').value.trim().replace(/\s+/g, ' '), biz = $id('upBiz').value.trim(),
        email = $id('upEmail').value.trim().toLowerCase(), phone = normPhone($id('upPhone').value),
        pw = $id('upPw').value, pw2 = $id('upPw2').value;
    if (name.length < 2) { setErr(fUp, 'name', 'Enter your full name'); ok = false; }
    if (!isEmail(email)) { setErr(fUp, 'email', 'Enter a valid email address'); ok = false; }
    if (!/^[6-9]\d{9}$/.test(phone)) { setErr(fUp, 'phone', 'Enter a valid 10-digit Indian mobile number'); ok = false; }
    if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) { setErr(fUp, 'password', 'At least 8 characters with a letter and a number'); ok = false; }
    if (pw2 !== pw) { setErr(fUp, 'confirm', 'Passwords do not match'); ok = false; }
    if (!ok) return;
    busy(fUp, true);
    try { startSession(await Backend.signUp({ name: name, business: biz, email: email, phone: phone, password: pw })); }
    catch (err) { setMsg('msgUp', Backend.errorText(err)); busy(fUp, false, 'Create Account'); }
  });

  window.resetActivation = async function () {
    if (!confirm('Sign out?')) return;
    try { await Backend.signOut(); } catch (e) {}
    clearSession(); location.reload();
  };

  var timer;
  window.syncToCloud = function () {
    if (!Backend.isSignedIn()) return;
    clearTimeout(timer); setSyncStatus('sync', '● Saving…');
    timer = setTimeout(async function () {
      try { await Backend.saveStore(currentStoreId, state); setSyncStatus('ok', '● Saved to cloud'); }
      catch (e) { console.error(e); setSyncStatus('err', '● Save failed'); }
    }, 1200);
  };
  document.addEventListener('visibilitychange', function () { if (document.hidden && Backend.isSignedIn()) Backend.saveStore(currentStoreId, state).catch(function () {}); });

  window.initCloud = async function () {
    var u = await Backend.ready;
    if (!u) { clearSession(); location.reload(); return; }
    try {
      var remote = await Backend.loadStore(currentStoreId);
      if (remote) { state = migrate(remote); localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
      else await Backend.saveStore(currentStoreId, state);   // pehli baar: local data cloud par
      setSyncStatus('ok', '● Synced with cloud');
    } catch (e) { console.error(e); setSyncStatus('err', '● Offline – using local copy'); }
    renderPage(CUR); updateBadges();
  };
})();
