# Neuron Quest

CEG2003 study game (`index.html`) plus a small Node server (`server.js`, no dependencies) that:

- asks for a site password (`SITE_PASSWORD`; 10 wrong tries lock an address out for 15 minutes);
- saves progress per account in the Deployer project's MariaDB (table `nq_progress`, created automatically);
- proxies the AI tutor so the Claude key stays on the server;
- takes itself down at `EXPIRES_AT` (default 3 Dec 2026, 2 pm Singapore time): every page then shows a "taken down" notice.

Run the checks with `npm test`. Run locally with `AUTH_DISABLED=1 npm start`.

## Environment variables (set in Deployer → app → Settings → Environment)

| Variable | Secret? | What |
|---|---|---|
| `SITE_PASSWORD` | **yes** | the password that opens the site |
| `ANTHROPIC_API_KEY` | **yes** | server-held Claude key |
| `PROGRESS_SOURCE_ID` | no | the MariaDB data source id in the Deployer project |
| `EXPIRES_AT` | no, optional | takedown time (ISO 8601) |

`DEPLOYER_URL`, `DEPLOYER_API_KEY` and `DEPLOYER_PROJECT_ID` are injected by Deployer when the project's service key is attached to the app.

The game's source of truth is `ANN-Minigame.html` in the course folder; copy it here as `index.html` before pushing.
