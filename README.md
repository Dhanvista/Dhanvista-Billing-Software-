# Dhanvishta downloads

The three build folders are `EXE`, `APK`, and `ADMIN-APK`.

- `EXE` contains the Windows app and its build instructions.
- `APK` is the Android billing app.
- `ADMIN-APK` is the Android admin panel.

After a push, open **Actions** and download the Windows executable, billing APK,
and admin APK from the latest **Build Dhanvishta apps** run. The Android apps
open the Firebase-hosted website, so its URL must remain available.

The APKs are debug-signed APKs for direct installation/testing, not Play Store
release builds.

## Web inventory and accounting app

The browser app lives in `dhanvishta/` and is configured for Firebase Hosting,
Firebase Authentication, and Cloud Firestore. Once deployed, it is available at
`https://software-dff38.web.app`; sign in with the same Firebase account on each
device to use that account's cloud data.

The interface uses a layered 3D-depth theme with responsive layouts and respects
the device's reduced-motion preference.

Inventory includes stock locations, batch/lot and expiry tracking, FEFO
selection during billing, stock transfers, reorder suggestions, and a stock
movement register. Accounting includes a configurable chart of accounts,
opening balances, balanced manual journals, trial balance, profit and loss,
balance sheet, and a journal register. Set the accounting start date and enter
opening balances before relying on reports; transactions dated before that
start date are intentionally treated as prior-period history.

To publish the web app, run these commands from the repository root after
installing the Firebase CLI and signing in to the Firebase project:

```powershell
firebase login
firebase deploy --project software-dff38 --only hosting,firestore:rules
```

The hosting target is the `dhanvishta/` folder. This deploy updates the shared
web app for all users; it does not deploy Cloud Functions or build the Android
and Windows packages.
