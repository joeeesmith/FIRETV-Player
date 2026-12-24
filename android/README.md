# Halo Play for Android phones and tablets

The same interface as the iPhone app: `app/src/main/assets/www` is made from `../ios/www` by `node sync-www.js`, which changes
only the wording and how the page talks to the phone. The Kotlin side matches the Swift side file for file:

- `MainActivity.kt`: hosts the interface, answers its requests, Back button, updates
- `Storage.kt`, `Net.kt`: saved login (Android Keystore), files, network
- `PlayerActivity.kt`, `Engines.kt`: player (Media3, with VLC 3.7 for what the phone can't decode; LGPL 2.1)

GitHub Actions (`.github/workflows/android.yml`) builds it, uses it in an emulator and publishes it.
This is separate from `../app`, which is the Firestick app.

