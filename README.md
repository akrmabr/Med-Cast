# MED CAST — Professional Medical Podcast Studio

**Current package: v0.12.0** · Phone-first, offline-capable PWA.

MED CAST is an audio-first podcast production workspace. It records selected microphone inputs in the browser, mixes a program output, creates a 16:9 visual scene from participant portraits and voice activity, and stores media locally in IndexedDB.

## Current source features
- Six configurable microphone channel surfaces (actual simultaneous hardware inputs depend on the device and browser).
- Per-channel gain, filtering, compression, mute/solo and voice activity display.
- Separate microphone recordings and a program mix.
- Background music with level control and voice ducking.
- Visual scene composer and WebM program capture.
- Local media library, recovery drafts, WAV export and short-form WebM clip rendering.
- Google Meet helper workflow: open a meeting link and copy a guest setup checklist. This is not a direct Meet API/audio integration.
- Responsive PWA layout for Android phones, tablets and desktop browsers.

## Run
```bash
npm install
npm run dev
npm run build
```

## Deploy with GitHub Pages
The repository includes `.github/workflows/deploy.yml`. In GitHub, open **Settings → Pages** and choose **GitHub Actions** as the deployment source. Pushes to `main` then build and deploy the PWA.

## Phone installation
1. Open the published HTTPS URL in Chrome on Android.
2. Load the app once while online and grant microphone permission.
3. Use Chrome's menu → **Install app** / **Add to Home screen**.
4. Keep the screen awake during recording and export important recordings as backups.

## Important limitations
- Browser microphone capture requires HTTPS and permission.
- Six UI channels do not guarantee six independent physical inputs on a phone.
- Android may suspend browser work in the background; keep MED CAST foregrounded during long recordings.
- IndexedDB is local browser storage, not a permanent backup.
- Google Meet is currently a helper workflow only; remote audio is not imported automatically.
- TikTok, Facebook and YouTube live streaming / cloud RTMP relay are not implemented yet.
- MP4/H.264 transcoding and native desktop packaging are not included.

## Verification
Do not treat a deployment as successful until the GitHub Actions workflow is green and the published URL has been tested on Android Chrome and a desktop browser.


## Source status

The application source is now imported into the repository. GitHub Actions builds and deploys the PWA on pushes to `main`.
