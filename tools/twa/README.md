# BakulanKu TWA (Android APK)

A Trusted Web Activity that opens the same PWA as the browser, as an APK downloaded from a link on the web (PO decision,
11 Dec 2026). Not uploaded to Play Store. It is **not** a workspace package and has no code: only the Bubblewrap config.
Plan: `docs/ANDROID-APK-PLAN.md` (A-31 to A-37).

## Rules

- Package id `dev.zuhd.bakulanku`. Never change it: a new id is a different app.
- The keystore stays **outside the repo** (default path in `twa-manifest.json`: `../../../bakulanku-keystore/`, next to the
  repo folder). The owner keeps it with a separate backup. If it is lost, users must uninstall and install again.
  Never put the keystore or its passwords in git, logs, or tickets (the public SHA-256 fingerprint is fine and is needed for `assetlinks.json`).
- Claims in the app stay honest (CLAUDE.md rule 16): no offline transactions.
- Each new APK raises `appVersion` (integer) and is signed with the **same** key.

## Build (needs JDK 17+, Android SDK, and the domain live with HTTPS)

```bash
cd tools/twa
npx @bubblewrap/cli@latest build        # asks for the keystore passwords in the terminal
```

Bubblewrap reads `twa-manifest.json`, fetches the manifest from `webManifestUrl`, and writes `app-release-signed.apk`
(ignored by git). Print the fingerprint of the signing key for `/.well-known/assetlinks.json` (A-31):

```bash
keytool -list -v -keystore <path-to-keystore> -alias bakulanku | grep "SHA256:"
```

Without a matching `assetlinks.json` the app opens with an address bar instead of full screen. Check on a real phone
before sharing the link (A-36).

## Not done yet

- A-30 domain `bakulanku.bolinggo.org` live (owner).
- A-33 keystore made by the owner.
- A-31 `assetlinks.json`, A-34 hosting the APK. Update procedure: `docs/ANDROID-APK-UPDATE.md`.
