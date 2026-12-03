Dhanvishta Admin Android app

Separate manager app for customer access, plan, announcement, and advertisement
controls. The billing app no longer displays an Admin Panel link.

This app opens:
https://software-dff38.web.app/admin.html

Sign in with the Firebase admin account already configured for the web app.
After pushing the repository to GitHub, download the APK-Admin artifact from
Actions > Build Dhanvishta apps. This APK is debug-signed for direct install.

To build locally with Gradle 8.10.2 and Android SDK 35:
  gradle -p ADMIN-APK assembleDebug
The APK is written to:
  ADMIN-APK/app/build/outputs/apk/debug/app-debug.apk
