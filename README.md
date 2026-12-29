# MED CAST — Professional Medical Podcast Studio

**Current package: v0.12.0** · Phone-first, offline-capable PWA.

MED CAST is an audio-first podcast production workspace. It records selected microphone inputs in the browser, mixes a program output, creates a 9:16 vertical visual scene (720×1280 canvas) from participant portraits and real microphone voice activity, and stores media locally in IndexedDB.

## Current source features
- Six configurable microphone channel surfaces (actual simultaneous hardware inputs depend on the device and browser).
- Per-channel gain, filtering, compression, mute/solo and voice activity display.
- Separate microphone recordings and a program mix.
- Background music with level control and voice ducking.
- Vertical 9:16 visual scene composer and local program capture (browser-supported WebM; MP4 is not guaranteed).
- Local media library, recovery drafts, WAV export and short-form WebM clip rendering.
- Google Meet helper workflow: open a meeting link and copy a guest setup checklist. This is not a direct Meet API/audio integration.
- Responsive PWA layout for Android phones, tablets and desktop browsers.
- Initial LiveKit token API: server-side short-lived room tokens protected by a studio passphrase.

## Run
```bash
npm install
npm run dev
npm run build
```

## Vercel LiveKit setup
Configure these environment variables for **Production and Preview** in Vercel:
- `LIVEKIT_URL`: the LiveKit project URL, e.g. `wss://your-project.livekit.cloud`.
- `LIVEKIT_API_KEY`: LiveKit API key.
- `LIVEKIT_API_SECRET`: LiveKit API secret (server-side only; never use a `VITE_` prefix).
- `MEDCAST_STUDIO_PASSWORD`: a separate, strong studio passphrase (at least 24 random characters). This is required to authorize token requests and must not be the LiveKit API secret.

After changing environment variables, redeploy the project. Check `/api/livekit/token` with GET: it reports configuration booleans only and never returns credentials. POST requires the `x-medcast-studio-password` header and a JSON body with `room`, `identity`, and optional `name`. Tokens expire after 10 minutes and grant publish/subscribe only to the requested room.

**Security:** keep all LiveKit credentials and the studio passphrase in Vercel server-side environment variables. Never commit them, put them in frontend code, or share them in chat. Rotate any credential that is exposed.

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
- The repository includes a LiveKit-based RTMP Egress workflow and a multi-destination broadcast panel. Actual platform delivery still depends on valid platform RTMP credentials, account eligibility, LiveKit Egress availability/limits, and an end-to-end test for each destination; do not treat configured fields as proof of a successful public stream.
- Guaranteed MP4/H.264 transcoding and native desktop packaging are not included. Browser recording currently selects supported WebM codecs for local capture.

## Verification
Do not treat a deployment as successful until the Vercel deployment is READY, the token endpoint health check is configured, and room connection/publishing is tested on Android Chrome and a desktop browser.

## Source status
The application source is imported into this repository. Vercel deploys the web app and serverless API functions from pushes to `main`.
