# CET 150 Mock Lab

Open index.html in a fullscreen-capable desktop browser or serve dist on a static host. No server code or installation is required. Progress stays in browser storage. Use the same browser and address to keep existing progress.

Start or resume a mock in fullscreen. Exiting fullscreen pauses the timer and saves the answers. Review and extra practice work outside fullscreen.

For AI coaching, set provider keys in the root `.env` file and run `node server.mjs` with Node 24.2+. Explanation requests try Groq first, then OpenAI, then Gemini, with short provider timeouts. Set `OPENAI_API_KEY` and `GEMINI_API_KEY` to enable those fallbacks. Full-test analysis uses Groq. The server reads keys on each request.

After editing dist/data JSON files, regenerate papers.js with `node scripts/bundle.cjs`.
# mba-cet-mocks

## Vercel

Deploy the repository root with the Other preset. Set `GROQ_API_KEY`, `OPENAI_API_KEY`, and `GEMINI_API_KEY` in Vercel project environment variables for Production and redeploy. The build copies browser files and figures into public. The serverless function handles POST /api/coach.
