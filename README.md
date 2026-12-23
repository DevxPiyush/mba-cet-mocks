# CET 150 Mock Lab

Open index.html in a fullscreen-capable desktop browser or serve dist on a static host. No server code or installation is required. Progress stays in browser storage. Use the same browser and address to keep existing progress.

Start or resume a mock in fullscreen. Exiting fullscreen pauses the timer and saves the answers. Review and extra practice work outside fullscreen.

For AI analysis, set GROQ_API_KEY in the root .env file. Run `node server.mjs` with Node 24.2+ and open http://127.0.0.1:8080. The server reads the key on each request. Analyse my mock sends section statistics and up to 25 incorrect items to Groq. Copy prompt works offline.

After editing dist/data JSON files, regenerate papers.js with `node scripts/bundle.cjs`.
# mba-cet-mocks

## Vercel

Deploy the repository root with the Other preset. Set GROQ_API_KEY in Vercel project environment variables for Production and redeploy. The build copies only browser files and figures into public. The serverless function handles POST /api/coach. Configure rate limits or deployment protection before sharing access to your Groq quota.
