/* BACKEND: Login + Database (Firebase). Is file mein koi screen/UI ka code nahi hai.
   Data: users/{uid}/stores/{storeId}/data/settings, bills__0, bills__1 ... (150 items per doc, 1MB limit ke liye) */
const Backend = (function () {
  'use strict';
  firebase.initializeApp(FIREBASE_CONFIG);
  var auth = firebase.auth(), fdb = firebase.firestore();
  fdb.enablePersistence({ synchronizeTabs: true }).catch(function () {});

  var CHUNK = 150, ARR = ['ingredients', 'menu', 'bills', 'purchases', 'products', 'parties', 'expenses', 'services', 'heldBills', 'locations', 'batches', 'stockMovements', 'chartAccounts', 'journalEntries'], last = {};
  var col = function (sid) { return fdb.collection('users').doc(auth.currentUser.uid).collection('stores').doc(sid).collection('data'); };
  var ready = new Promise(function (res) { var off = auth.onAuthStateChanged(function (u) { off(); res(u); }); });

  var MSG = {
    'auth/invalid-credential': 'Incorrect email or password.', 'auth/wrong-password': 'Incorrect email or password.',
    'auth/user-not-found': 'No account found with this email.', 'auth/invalid-email': 'Enter a valid email address.',
    'auth/email-already-in-use': 'An account with this email already exists. Please sign in.',
    'auth/weak-password': 'Password is too weak.', 'auth/too-many-requests': 'Too many attempts. Try again later.',
    'auth/network-request-failed': 'No internet connection.', 'auth/operation-not-allowed': 'Email/Password sign-in is not enabled in Firebase.'
  };

  return {
    ready: ready,
    isSignedIn: function () { return !!auth.currentUser; },
    errorText: function (e) { return MSG[e.code] || e.message || 'Something went wrong'; },

    async signUp(d) {
      var c = await auth.createUserWithEmailAndPassword(d.email, d.password);
      await fdb.collection('users').doc(c.user.uid).set({
        name: d.name, business: d.business || '', email: d.email, phone: d.phone || '',
        accessEnabled: true, updatesEnabled: true, freePlanExpired: false, isPaid: false,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      return { uid: c.user.uid, email: d.email, name: d.name, phone: d.phone || '' };
    },
    async signIn(email, password) {
      var c = await auth.signInWithEmailAndPassword(email, password);
      var ref = fdb.collection('users').doc(c.user.uid);
      var p = await ref.get(), d = p.exists ? p.data() : {};
      if (!p.exists) {
        d = {
          name: c.user.displayName || 'User', business: '', email: c.user.email,
          phone: c.user.phoneNumber || '', accessEnabled: true,
          updatesEnabled: true, freePlanExpired: false, isPaid: false,
          createdAt: firebase.firestore.FieldValue.serverTimestamp()
        };
        await ref.set(d);
      }
      return { uid: c.user.uid, email: c.user.email, name: d.name, phone: d.phone };
    },
    signOut: function () { return auth.signOut(); },
    getUserProfile: async function () {
      if (!auth.currentUser) throw new Error('You must sign in first.');
      var doc = await fdb.collection('users').doc(auth.currentUser.uid).get();
      return doc.exists ? doc.data() : {};
    },
    watchUserProfile: function (onChange, onError) {
      if (!auth.currentUser) throw new Error('You must sign in first.');
      return fdb.collection('users').doc(auth.currentUser.uid).onSnapshot(function (doc) {
        onChange(doc.exists ? doc.data() : {});
      }, onError);
    },
    getAppSettings: async function (mediaKind) {
      var doc = await fdb.collection('appConfig').doc('public').get();
      if (!doc.exists) return {};
      var settings = doc.data();
      if (mediaKind === 'plan' || mediaKind === 'update' || mediaKind === 'ad') {
        if (settings[mediaKind + 'MediaSource'] === 'upload') {
          var media = await fdb.collection('appConfig').doc(mediaKind + 'Media').get();
          if (media.exists) {
            var data = media.data();
            settings[mediaKind + 'MediaData'] = data.data;
            settings[mediaKind + 'MediaContentType'] = data.contentType;
          }
        }
      }
      return settings;
    },
    adminUserProfiles: function () {
      return fdb.collection('users').orderBy('createdAt', 'desc').get();
    },
    updateUserAccess: function (uid, changes) {
      return fdb.collection('users').doc(uid).update(changes);
    },
    saveAppSettings: function (settings) {
      return fdb.collection('appConfig').doc('public').set(
        Object.assign({}, settings, { updatedAt: firebase.firestore.FieldValue.serverTimestamp() }),
        { merge: true }
      );
    },

    async loadStore(sid) {
      var snap = await col(sid).get(); if (snap.empty) return null;
      var docs = {}; last = {};
      snap.forEach(function (d) { docs[d.id] = d.data(); last[d.id] = JSON.stringify(d.data()); });
      var s = { settings: docs.settings ? docs.settings.v : {}, accountingSettings: docs.accountingSettings ? docs.accountingSettings.v : {} };
      ARR.forEach(function (k) { s[k] = []; for (var i = 0; docs[k + '__' + i]; i++) s[k] = s[k].concat(docs[k + '__' + i].items); });
      return s;
    },
    async saveStore(sid, st) {
      var c = col(sid), batch = fdb.batch(), upd = {}, del = [];
      function put(id, obj) { var j = JSON.stringify(obj); if (last[id] === j) return; batch.set(c.doc(id), JSON.parse(j)); upd[id] = j; }
      put('settings', { v: st.settings });
      put('accountingSettings', { v: st.accountingSettings || {} });
      ARR.forEach(function (k) {
        var a = st[k] || [], n = Math.max(1, Math.ceil(a.length / CHUNK));
        for (var i = 0; i < n; i++) put(k + '__' + i, { items: a.slice(i * CHUNK, (i + 1) * CHUNK) });
        for (var j = n; last[k + '__' + j] !== undefined; j++) { batch.delete(c.doc(k + '__' + j)); del.push(k + '__' + j); }
      });
      if (!Object.keys(upd).length && !del.length) return;
      await batch.commit();
      Object.assign(last, upd); del.forEach(function (id) { delete last[id]; });
    }
  };
})();
