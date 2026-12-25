# Setting up the daily reminders

Reminders are a Cloudflare Worker (`worker/`) that keeps each opted-in phone's push address in a KV store and, every
hour, sends an empty push to phones whose hour it is. The words of the nudge live in `sw.js`. Until the keys
below exist, `/api/` answers 503 and the app doesn't show the Reminders section, so merging this early is safe.

1. `node scripts/vapid-keys.mjs` prints a key pair.
2. Put the public one in `wrangler.jsonc` under `vars` as `"VAPID_PUBLIC": "..."`.
3. Save the private one as a secret: `npx wrangler secret put VAPID_PRIVATE_JWK` and paste the JSON line. Never commit it.
4. Deploy. Wrangler creates the `REMINDERS` KV namespace on the first deploy (it needs Wrangler 4.45 or newer; if the
   Cloudflare build is older, create a namespace in the dashboard and add its `id` to `kv_namespaces`).

The cron is `0 * * * *` (hourly). A push is skipped when the phone said it added an entry today or was already nudged today.
Cloudflare runs the cron only on the deployed (live) version, never on a branch preview. To check delivery, on a
preview or live, use Settings → Reminders → **Send a test**, which pushes to that phone straight away.

## A test copy with a real timer

`node scripts/deploy-test.mjs` (after `npx wrangler login`) deploys `wrangler.test.jsonc` as a separate Worker,
`frata-reminder-test`, with its own storage, keys and hourly cron, so a scheduled reminder really fires without
touching frata.cc. It prints the address to open on the phone. When finished, remove it with
`npx wrangler delete -c wrangler.test.jsonc`.

iPhone only receives push when Frata is on the Home Screen.
