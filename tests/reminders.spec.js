import { test, expect, openApp, appState, pickCat } from './helpers.js';

/** A phone that can do push, with a stand-in for the browser's push service. */
async function pushPhone(page, { server = 'ok', iphone = false } = {}) {
  await page.addInitScript((iphone) => {
    if (iphone)
      Object.defineProperty(navigator, 'userAgent', {
        get: () => 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
      });
    const sub = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/test',
      unsubscribe: async () => ((window.__sub = null), true),
    };
    window.__sub = null;
    PushManager.prototype.getSubscription = async () => window.__sub;
    PushManager.prototype.subscribe = async () => (window.__sub = sub);
    // CI's browser may report notifications as blocked; a normal phone starts at 'default'.
    Object.defineProperty(Notification, 'permission', { get: () => 'default', configurable: true });
    Notification.requestPermission = async () => 'granted';
  }, iphone);
  const sent = [];
  await page.route('**/api/reminders**', async (route) => {
    const r = route.request();
    if (server !== 'ok') return route.fulfill({ status: 503, body: '{}' });
    if (r.method() === 'GET') return route.fulfill({ json: { key: 'BAUQ' + 'A'.repeat(83) } });
    sent.push({ method: r.method(), url: r.url(), body: r.postDataJSON() });
    return route.fulfill({ json: { ok: true, status: 201 } });
  });
  return sent;
}

const settings = (page) => page.click('.tabs [data-act=nav][data-v=settings]');

test('turning reminders on and off, with the hour chosen by Frata', async ({ page }) => {
  const sent = await pushPhone(page);
  await openApp(page);
  await settings(page);
  await expect(page.locator('#remindSec')).toBeVisible();
  await page.click('[data-act=remindToggle]');
  await expect(page.locator('[data-act=remindSmart]')).toBeVisible();
  await expect(page.locator('#remindSec')).toContainText('about 8 pm');
  await expect(page.locator('#remindHour')).toHaveCount(0); // there is no hour to pick
  expect((await appState(page)).settings.reminders).toBe(true);
  expect(sent.at(-1).method).toBe('PUT');
  expect(sent.at(-1).body).toMatchObject({ endpoint: 'https://fcm.googleapis.com/fcm/send/test', hour: 20 });
  expect(sent.at(-1).body.tz).toBeTruthy();

  await page.click('[data-act=remindToggle]');
  await expect(page.locator('[data-act=remindSmart]')).toHaveCount(0);
  expect((await appState(page)).settings.reminders).toBe(false);
  await expect.poll(() => sent.at(-1).method).toBe('DELETE');
});

test('adding an expense today tells the server, so today’s nudge is skipped', async ({ page }) => {
  const sent = await pushPhone(page);
  await openApp(page);
  await settings(page);
  await page.click('[data-act=remindToggle]');
  await expect(page.locator('[data-act=remindSmart]')).toBeVisible();
  expect(sent.at(-1).body.loggedOn).toBeNull();
  await page.click('.tabs [data-act=nav][data-v=home]');
  await page.click('#fab');
  await page.fill('#f-pay0', '3');
  await pickCat(page, 'coffee');
  await page.click('[data-act=fsave]');
  const today = await page.evaluate(() => {
    const d = new Date();
    return (
      d.getFullYear() +
      '-' +
      String(d.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(d.getDate()).padStart(2, '0')
    );
  });
  await expect.poll(() => sent.at(-1).body.loggedOn).toBe(today);
});

test('reminders aren’t offered when the server can’t send them', async ({ page }) => {
  await pushPhone(page, { server: 'down' });
  await openApp(page);
  await settings(page);
  await page.waitForTimeout(300);
  await expect(page.locator('#remindSec')).toHaveCount(0);
});

test('on an iPhone in Safari, it explains the Home Screen step instead', async ({ page }) => {
  await pushPhone(page, { iphone: true });
  await openApp(page);
  await settings(page);
  await expect(page.locator('#remindSec')).toContainText('Add to Home Screen');
  await expect(page.locator('[data-act=remindToggle]')).toHaveCount(0);
});

test('the reminder settings survive bad saved data', async ({ page }) => {
  await pushPhone(page);
  await openApp(page);
  const s = await page.evaluate(() => {
    const n = window.__qirsh.normalize({ tx: [], settings: { reminders: 'yes', reminderSmart: 1 } });
    return n.settings;
  });
  expect(s.reminders).toBe(false);
  expect(s.reminderSmart).toBe(false);
  expect(s).not.toHaveProperty('reminderHour');
});

test('a push shows a friendly notification that opens a new expense', async ({ page, context }) => {
  await pushPhone(page);
  await openApp(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'));
  const result = await sw.evaluate(async () => {
    let got = null;
    const orig = self.registration.showNotification.bind(self.registration);
    self.registration.showNotification = (title, opts) => (
      (got = { title, ...opts }), orig(title, opts).catch(() => {})
    );
    let waiting;
    const ev = new Event('push');
    ev.waitUntil = (p) => (waiting = p);
    self.dispatchEvent(ev);
    await waiting;
    return got;
  });
  expect(result.title).toBe('Frata');
  expect(result.body.length).toBeGreaterThan(10);
  expect(result.data.url).toBe('./#add');
  expect(result.tag).toBe('frata-reminder');
});

/** Four coffees over the last two weeks, none today: a habit. */
const coffeeHabit = () => {
  const ymd = (d) =>
    d.getFullYear() +
    '-' +
    String(d.getMonth() + 1).padStart(2, '0') +
    '-' +
    String(d.getDate()).padStart(2, '0');
  const tx = [2, 4, 7, 9].map((back, i) => {
    const d = new Date();
    d.setDate(d.getDate() - back);
    return {
      id: 'c' + i,
      type: 'expense',
      amount: 2,
      currency: 'USD',
      categoryId: 'coffee',
      account: 'wallet',
      note: '',
      date: ymd(d),
      rate: 89500,
    };
  });
  return JSON.stringify({ tx });
};

test('smart reminders are opt in and name a usual expense that is still missing', async ({
  page,
  context,
}) => {
  await pushPhone(page);
  await openApp(page, { storage: { 'qirsh.v1': coffeeHabit() } });
  await settings(page);
  await expect(page.locator('[data-act=remindSmart]')).toHaveCount(0); // only once reminders are on
  await page.click('[data-act=remindToggle]');
  await expect(page.locator('[data-act=remindSmart]')).toHaveAttribute('aria-pressed', 'false');
  const hints = () =>
    page.evaluate(async () => {
      const hit = await (await caches.open('frata-hints')).match('hints');
      return hit ? hit.json() : null;
    });
  expect(await hints()).toBeNull(); // off: nothing is prepared

  await page.click('[data-act=remindSmart]');
  await expect(page.locator('[data-act=remindSmart]')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await hints())?.items.map((i) => i.name)).toEqual(['Coffee']);

  await page.evaluate(() => navigator.serviceWorker.ready);
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'));
  const body = () =>
    sw.evaluate(async () => {
      let got = null;
      const orig = self.registration.showNotification.bind(self.registration);
      self.registration.showNotification = (t, o) => ((got = o.body), orig(t, o).catch(() => {}));
      let waiting;
      const ev = new Event('push');
      ev.waitUntil = (p) => (waiting = p);
      self.dispatchEvent(ev);
      await waiting;
      return got;
    });
  expect(await body()).toContain('Coffee');

  await page.click('[data-act=remindSmart]'); // back off: the hint is removed and the push is generic again
  await expect.poll(hints).toBeNull();
  expect(await body()).not.toContain('Coffee');
});

test('the reminder hour follows when entries are usually added', async ({ page }) => {
  const sent = await pushPhone(page);
  const tx = [1, 2, 3, 4, 5].map((back, i) => {
    const d = new Date();
    d.setDate(d.getDate() - back);
    d.setHours(12, 10, 0, 0);
    return {
      id: 'h' + i,
      type: 'expense',
      amount: 2,
      currency: 'USD',
      categoryId: 'coffee',
      account: 'wallet',
      note: '',
      date: '2026-01-01',
      rate: 89500,
      createdAt: d.getTime(),
    };
  });
  await openApp(page, { storage: { 'qirsh.v1': JSON.stringify({ tx }) } });
  await settings(page);
  await page.click('[data-act=remindToggle]');
  await expect(page.locator('#remindSec')).toContainText('about 1 pm');
  expect(sent.at(-1).body.hour).toBe(13);
});

test('a late answer from the server doesn’t wipe what is being typed in Settings', async ({ page }) => {
  await pushPhone(page);
  let answer;
  const held = new Promise((r) => (answer = r));
  await page.route('**/api/reminders/key', async (route) => {
    await held;
    await route.fulfill({ json: { key: 'BAUQ' + 'A'.repeat(83) } });
  });
  await openApp(page);
  await settings(page);
  await page.locator('#rate').fill('90');
  answer();
  await expect(page.locator('#remindSec')).toBeVisible();
  await expect(page.locator('#rate')).toHaveValue('90');
});

test('importing an old backup keeps reminders on and moves them to its usual hour', async ({ page }) => {
  const sent = await pushPhone(page);
  await openApp(page);
  await settings(page);
  await page.click('[data-act=remindToggle]');
  await expect(page.locator('[data-act=remindSmart]')).toBeVisible();
  // A backup from before reminders existed: no reminder settings, but each entry says when it was added.
  const tx = [1, 2, 3, 4, 5].map((back, i) => {
    const d = new Date();
    d.setDate(d.getDate() - back);
    d.setHours(12, 10, 0, 0);
    return {
      id: 'b' + i,
      type: 'expense',
      amount: 2,
      currency: 'USD',
      date: '2026-01-01',
      createdAt: d.getTime(),
    };
  });
  await page.click('[data-act=backupMode][data-v=in]');
  await page.click('[data-act=importPaste]');
  await page.fill('#importTxt', JSON.stringify({ tx, settings: { theme: 'system' } }));
  await page.click('[data-act=importLoad]');
  await page.click('[data-act=importConfirm]');
  expect((await appState(page)).settings.reminders).toBe(true);
  await expect.poll(() => sent.at(-1).body.hour).toBe(13);
});

test('a test reminder can be sent straight away once reminders are on', async ({ page }) => {
  const sent = await pushPhone(page);
  await openApp(page);
  await settings(page);
  await page.click('[data-act=remindToggle]');
  await page.click('[data-act=remindTest]');
  await expect(page.locator('#toast')).toContainText('Test sent');
  expect(sent.at(-1).method).toBe('POST');
  expect(sent.at(-1).url).toContain('/api/reminders/test');
  expect(sent.at(-1).body).toEqual({ endpoint: 'https://fcm.googleapis.com/fcm/send/test' });
});

test('the usual spending is still named on a day the app isn’t opened', async ({ page, context }) => {
  await pushPhone(page);
  await openApp(page, { storage: { 'qirsh.v1': coffeeHabit() } });
  await settings(page);
  await page.click('[data-act=remindToggle]');
  await page.click('[data-act=remindSmart]');
  const hint = () =>
    page.evaluate(async () => {
      const hit = await (await caches.open('frata-hints')).match('hints');
      return hit ? hit.json() : null;
    });
  await expect.poll(async () => (await hint())?.usual.map((i) => i.name)).toEqual(['Coffee']);
  // As it would be found the next day: written yesterday, after coffee had been added that day.
  await page.evaluate(async () => {
    const c = await caches.open('frata-hints');
    const h = await (await c.match('hints')).json();
    const d = new Date();
    d.setDate(d.getDate() - 1);
    h.day =
      d.getFullYear() +
      '-' +
      String(d.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(d.getDate()).padStart(2, '0');
    h.items = [];
    await c.put('hints', new Response(JSON.stringify(h)));
  });
  await page.evaluate(() => navigator.serviceWorker.ready);
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'));
  const body = await sw.evaluate(async () => {
    let got = null;
    const orig = self.registration.showNotification.bind(self.registration);
    self.registration.showNotification = (t, o) => ((got = o.body), orig(t, o).catch(() => {}));
    let waiting;
    const ev = new Event('push');
    ev.waitUntil = (p) => (waiting = p);
    self.dispatchEvent(ev);
    await waiting;
    return got;
  });
  expect(body).toContain('Coffee');
});
