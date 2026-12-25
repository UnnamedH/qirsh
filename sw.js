/*
 * Offline-first service worker.
 *
 * Every file the app needs is stored on the phone when this worker installs, and the app is always
 * opened from that stored copy, so it starts instantly with no connection or a very slow one.
 *
 * Updates: the browser checks this file for changes when the app opens. BUILD is a fingerprint of
 * every file in APP, so publishing any change produces a new BUILD; the new version is downloaded
 * in full in the background and only replaces the old one once every file has arrived. The page
 * then offers to reload. Run `npm run stamp` after changing app files; tests/precache.spec.js
 * fails if BUILD is out of date or a file is missing from APP.
 */
const BUILD = 'a26ff9dda0b5';
const CACHE = 'qirsh-' + BUILD;
const APP = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/styles.css',
  'js/accounts.js',
  'js/advances.js',
  'js/backup.js',
  'js/changelog.js',
  'js/config.js',
  'js/core/accounts.js',
  'js/core/advances.js',
  'js/core/colors.js',
  'js/core/dev-host.js',
  'js/core/hints.js',
  'js/core/ledger.js',
  'js/core/money.js',
  'js/core/plus.js',
  'js/core/recurring.js',
  'js/core/trends.js',
  'js/core/types.js',
  'js/events.js',
  'js/feedback.js',
  'js/handoff.js',
  'js/icons.js',
  'js/ledger.js',
  'js/main.js',
  'js/money.js',
  'js/plus.js',
  'js/recurring.js',
  'js/reminders.js',
  'js/shortcuts.js',
  'js/pwa.js',
  'js/report/monthly.js',
  'js/report/xlsx.js',
  'js/sample.js',
  'js/sheets/adjust.js',
  'js/sheets/budget.js',
  'js/sheets/demo.js',
  'js/sheets/entry.js',
  'js/sheets/feedback.js',
  'js/sheets/news.js',
  'js/sheets/payback.js',
  'js/sheets/sheet.js',
  'js/sheets/plus.js',
  'js/sheets/recurring.js',
  'js/sheets/support.js',
  'js/sheets/terms.js',
  'js/state.js',
  'js/templates.js',
  'js/theme.js',
  'js/ui/amount.js',
  'js/ui/format.js',
  'js/ui/motion.js',
  'js/ui/render.js',
  'js/ui/swipe.js',
  'js/ui/toast.js',
  'js/ui/ui-state.js',
  'js/util.js',
  'js/vendor/gsap.js',
  'js/vendor/gsap.min.js',
  'js/views/budgets.js',
  'js/views/history.js',
  'js/views/home.js',
  'js/views/settings.js',
  'fonts/geist-latin.woff2',
  'fonts/geist-latin-ext.woff2',
  'fonts/geist-mono-latin.woff2',
  'fonts/geist-mono-latin-ext.woff2',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'icons/favicon.png',
  'icons/shortcut-expense.png',
  'icons/shortcut-income.png',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' skips the browser's HTTP cache so the new version gets the current files.
  // addAll is all or nothing: if any file fails, this version is not installed and the old one stays.
  // The half-filled cache is then removed so it doesn't take up space on the phone.
  const requests = APP.map((url) => new Request(url, { cache: 'reload' }));
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(requests))
      .then(
        () => self.skipWaiting(),
        (err) =>
          caches.delete(CACHE).then(() => {
            throw err;
          }),
      ),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE && k !== 'frata-hints').map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  // The server's own answers (/api/, for reminders) always come live from the network, never from the stored copy.
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // Every page load is answered with the stored app page; everything else with its stored copy.
  // Only a file that is not stored (which should not happen) goes to the network.
  // The page is stored as './', not 'index.html': some hosts (Cloudflare) redirect index.html to the
  // folder, and a browser refuses a page load answered with a redirected response.
  const key = req.mode === 'navigate' ? './' : req;
  e.respondWith(
    caches
      .open(CACHE)
      .then((c) => c.match(key))
      .then((hit) => hit || fetch(req)),
  );
});

/* Daily reminder. The server's push carries no words (so nothing about anyone passes through the push
   service); the wording is chosen here, and a day's notification replaces the last one instead of piling up. */
const NUDGES = [
  'Psst… has your wallet been up to anything today? 🐹',
  'Tiny coins, big story. Add today’s spending? 🪙',
  'That coffee deserves a place in the books ☕ Two taps, promise.',
  'Knock knock! Any pennies to note down? 🐿️',
  'Future you says thanks for logging today’s spending 💛',
  'Frata misses you! Got any expenses to add? 🌱',
  'A quick note now saves a mystery later 🔍 What did you spend today?',
];

/* Smart reminders: the page leaves today's usual-but-missing spending in the 'frata-hints' cache. */
const SMART = [
  (n) => 'You usually add ' + n + ' around now. Forgot today’s? 🐹',
  (n) => 'Psst… no ' + n + ' in the books yet today. Add it? 🪙',
  (n) => 'Did ' + n + ' sneak by today? Two taps and it’s noted 🔍',
];

async function reminderText() {
  try {
    const hit = await (await caches.open('frata-hints')).match('hints');
    const h = hit && (await hit.json());
    const d = new Date();
    const ymd = (x) =>
      x.getFullYear() +
      '-' +
      String(x.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(x.getDate()).padStart(2, '0');
    // A hint from an earlier day of the past week: the app hasn't been opened since, so nothing is in yet.
    const weekAgo = ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 7));
    const items = !h ? [] : h.day === ymd(d) ? h.items : h.day >= weekAgo && h.day < ymd(d) ? h.usual : [];
    if (items && items.length) {
      const names = items.map((i) => (i.icon ? i.icon + ' ' : '') + i.name);
      return SMART[Math.floor(Math.random() * SMART.length)](names.join(' or '));
    }
  } catch (e) {}
  return NUDGES[Math.floor(Math.random() * NUDGES.length)];
}

self.addEventListener('push', (e) => {
  e.waitUntil(
    reminderText().then((body) =>
      self.registration.showNotification('Frata', {
        body,
        icon: 'icons/icon-192.png',
        badge: 'icons/favicon.png',
        tag: 'frata-reminder',
        data: { url: './#add' },
      }),
    ),
  );
});

/* Tapping it opens a new expense, in the open app if there is one. */
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((all) => {
      const open = all.find((c) => c.url.startsWith(self.registration.scope));
      return open ? open.navigate(url).then((c) => c && c.focus()) : self.clients.openWindow(url);
    }),
  );
});
