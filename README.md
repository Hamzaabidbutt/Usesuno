# UseSuno · Astro browser utilities

Responsive independent Suno companion built on Astro 5. The reference site was used to map routes, navigation and visible tool behavior; the website's implementation, content changes, illustrations/icons and CSS are independent. No reference site tracking, advertisements, badges, product claims or private APIs are copied.

## Run locally

```sh
npm ci
npm run dev
npm run build
```

The default build targets the existing GitHub Pages project path `/Usesuno`; the static output is `dist/`. This does not deploy the website on its own. Do not point metadata at a domain you do not own.

## Scope

- All 175 reference sitemap routes mapped, plus privacy and terms: 177 pages.
- 36 tool pages grouped into 18 audio/tempo/art tools, 12 lyrics/video tools, four prompt tools and two inspection tools.
- Responsive navigation, tool dropdown, light/dark/system themes, task-based homepage, searchable tool hub, and searchable style library.
- Local input and browser export; MP3/WAV encoding, timed lyric files, tag editing, waveform/audio utilities, and browser-capability-dependent video recording.
- Song Inspector and Creator Insights parse user-supplied public metadata or local files; they do not claim working live URL lookup without an authorized metadata API. No protected external audio is downloaded. Extension pages are educational, not extension installers.
- Musical key/BPM/loudness are estimates; browser support determines audio decoding, AAC/M4R and MP4/WebM recording. Metadata preservation covers common fields, not all container-specific features.
- No feedback is sent to a third party; the contact page saves a local draft until the site owner configures a real inbox.

## Tests

```sh
npm run build
node --check src/scripts/tools.js
```

For browser smoke tests, install Playwright and Chromium in your test environment, build the site, then run `node test/browser-smoke.mjs`. A compatible Chromium binary may be passed via `CHROMIUM_PATH`. The test intercepts only the local build, avoiding any remote deployment.
