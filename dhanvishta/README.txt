DHANVISHTA – PROJECT STRUCTURE
index.html            -> app ka dhancha (frontend)
admin.html            -> Admin Panel web app (sirf authorized Firebase admin account)
frontend/css/         -> design
frontend/js/app.js    -> billing, stock, reports (frontend logic)
frontend/js/session.js-> purana Firebase login helper (ab istemal nahi hota)
backend/firebase.js   -> login + database (Firebase) - sirf yahi Firebase se baat karta hai
backend/firebase-config.js -> aapke Firebase ki chabi
backend/firestore.rules    -> Firestore ke rules (Firebase Console mein already lage hain)

FIREBASE LOGIN / DATA:
Firebase Console > Authentication > Sign-in method mein Email/Password enable karein.
Firestore Database bhi enable hona chahiye. Netlify use karte hain to uska domain Firebase
Console > Authentication > Settings > Authorized domains mein add karein.
Naye accounts Firebase Authentication mein banenge; profile aur business data Firestore mein save honge.

FIREBASE HOSTING PAR PUBLISH:
Project root folder (jahan firebase.json hai) se chalayein:
  npm install -g firebase-tools
  firebase login
  firebase deploy --project software-dff38 --only hosting,firestore:rules
Ismein Cloud Functions/Blaze plan nahi chahiye. Hosting par app
https://software-dff38.web.app par aur admin page https://software-dff38.web.app/admin.html par
khulega. Billing login screen par Admin Panel ka link nahi hai; admin ke liye ADMIN-APK alag app
hai. Admin page ka direct URL khul sakta hai, lekin customer data/settings sirf authorized Firebase
admin account aur Firestore rules se protected hain. Local use ke liye launcher.py
local HTTP server kholta hai; Firebase login ke liye HTML file ko file:// se open na karein.

INVENTORY + ACCOUNTING UPDATE:
- Inventory mein stock locations/warehouses, batch-lot aur expiry details,
  expiry-date ke hisaab se billing (expired batches block), stock transfer,
  reorder suggestion aur complete naya movement register hai.
- Purchase record mein invoice number, input GST, batch, expiry aur destination
  location save hoti hai. Purane stock ko pehli login par Main Store ke
  "Legacy stock" batch mein convert kiya jata hai; purani bills/purchases
  overwrite nahi hoti.
- Accounting menu mein Chart of Accounts, opening balances, balanced manual
  journal entries, Trial Balance, Profit & Loss, Balance Sheet aur Journal
  Register available hain.
- Accounting tab mein start date set karein aur us date se pehle ki opening
  balances enter karein. Start date se purani transactions ko reports current
  period mein include nahi karti. Opening Balance Equity balancing account
  automatically adjust hota hai.
- Naye stock movements, batches, locations aur journal entries Firebase
  Firestore mein signed-in user ke store data ke saath save hote hain.
  Update sab devices par laane ke liye repository root se Hosting deploy karein:
    firebase deploy --project software-dff38 --only hosting,firestore:rules

ADMIN LOGIN / CUSTOMER LIST:
Firebase Console > Authentication mein Email/Password enable karein aur
abhiks239@gmail.com ko admin account ke roop mein add karein. Firebase Console >
Firestore Database > Rules mein admin email wali rule publish honi chahiye
(ya root folder se upar wali deploy command chalayein). Uske baad admin.html mein
isi email/password se sign in karein. Browser mein admin password store nahi hota.

ADMIN CONTROLS:
Alag Admin Panel se per-user app access allow/block, free plan expired/restore, aur update notice
on/off kiya ja sakta hai. Customer list mein Paid aur Free ke alag sections hain. Payment milne par
admin customer ko Paid mark kar sakta hai; Paid users ko admin ka promo ad nahi dikhega. Free users
ko ad tab dikhega jab Admin Panel mein ad enable karke text/image/video/link save kiya ho.
Expired customer ko default ₹499 plan amount, payment/bank details,
payment link, aur expiry image/video dikhte hain. Amount aur payment details Admin Panel se badle
ja sakte hain. Images are compressed to at most 500 KB; MP4/WebM files can be uploaded up to 600 KB.
Larger videos can still be added using a public HTTPS URL. Uploads use Firestore rather than
Firebase Storage, so this avoids enabling paid Storage billing but uses the project's free
Firestore storage and transfer quota. An optional app update notice can also include a media URL
or a small uploaded file.
Update notice toggle sirf update message/notice ko control karta hai. Web app ka deployed code sab
users ko ek saath milta hai; kisi ek user ke liye purana code freeze karna is setup mein possible nahi.

PYTHON LAUNCHER:
launcher.py local desktop use ke liye ab bhi available hai.

MIGRATION NOTE:
Purane OTP accounts aur unka server/ngrok data apne aap Firebase mein transfer nahi hota.
Firebase login ke liye customer ko Firebase account banana hoga; purana business data local device
par maujood ho to pehli Firebase sync use upload karegi. Sirf purane server par maujood data ke liye
us server se alag export/import zaroori hai.
