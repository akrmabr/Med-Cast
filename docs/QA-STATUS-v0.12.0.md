# MED CAST v0.12.0 — QA status

## Implemented in source
- Google Meet URL field and `meet.google.com` URL validation.
- Open Google Meet action in a separate tab.
- Copyable remote guest setup checklist with status feedback.
- Desktop and mobile navigation links to the Meet section.
- Responsive layout and PWA cache version update.

## Not implemented / not claimed
- No Google Meet API/OAuth integration.
- No automatic extraction of remote participant audio from Meet.
- No automatic Meet recording or meeting control.
- No cloud RTMP relay or TikTok/Facebook/YouTube live output in this release.
- No hardware/browser end-to-end test has been performed.

## Verification
- `package.json` parses as JSON.
- Service worker passes Node syntax check.
- Full TypeScript/Vite production build remains unverified because dependencies are not installed in this working directory.
- Manual testing is still required on Android Chrome and desktop Chrome, including clipboard permissions and popup behavior.
