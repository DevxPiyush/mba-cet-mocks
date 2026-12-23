# CET 150 Mock Lab

Open dist/index.html in a fullscreen-capable desktop browser or serve dist on a static host. No server code or installation is required. Progress stays in browser storage. Use the same browser and address to keep existing progress.

Start or resume a mock in fullscreen. Exiting fullscreen pauses the timer and saves the answers. Review and extra practice work outside fullscreen.

After submission, enter your own Groq key on the results screen to request analysis. The browser sends section statistics and up to 25 incorrect items directly to Groq. Only enter a key on a trusted copy. The app clears the input on submission and does not save the key. Copy prompt works without an API key.

After editing dist/data JSON files, regenerate dist/papers.js with `node scripts/bundle.cjs`. Node is only needed to rebuild the data.
# mba-cet-mocks
