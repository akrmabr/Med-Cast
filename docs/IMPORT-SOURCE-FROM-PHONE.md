# Import the MED CAST application source from an Android phone

The GitHub repository is initialized, but the application source files still need to be imported. The project ZIP is provided separately.

1. Download the MED CAST v0.12.0 ZIP from the ChatGPT conversation.
2. Extract it with the Android file manager or an archive app.
3. Open https://github.com/akrmabr/Med-Cast in Chrome and sign in.
4. Choose **Add file → Upload files**.
5. Select the extracted project contents (not the outer folder). At repository root, GitHub should receive `package.json`, `index.html`, `src/`, `public/`, `vite.config.ts`, `tsconfig.json`, `docs/`, and `.github/`.
6. Keep the already-committed `.github/workflows/deploy.yml`; if the extracted archive includes the same file, it is okay to upload it as part of the complete source.
7. Commit to the `main` branch.
8. In **Settings → Pages**, choose **GitHub Actions** as the source.
9. Open **Actions** and confirm the build-and-deploy workflow finishes successfully.

The workflow is intentionally skipped while `package.json` is absent, so the empty repository does not produce a misleading failed build. Once the application source is uploaded, the next push triggers the real build.

Do not report the site as deployed until the workflow is green and the published URL is opened and tested.
