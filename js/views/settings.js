/* Settings view. */
import { APP_VERSION } from '../changelog.js';
import { MAIN, MAX_ACCOUNTS, MAX_NAME, accounts } from '../accounts.js';
import { PROTECTED, REPO_URL } from '../config.js';
import { COLOUR_NAMES } from '../core/colors.js';
import { feedbackButtons } from '../sheets/feedback.js';
import { supportButtons } from '../sheets/support.js';
import { plusStatus } from '../sheets/plus.js';
import { hasPlus, plusOffered } from '../plus.js';
import { recAmount, recEvery, recName } from '../recurring.js';
import { ICON } from '../icons.js';
import { catName } from '../ledger.js';
import { toInput } from '../money.js';
import { reminderHour, reminderStatus } from '../reminders.js';
import { rescuedData, state } from '../state.js';
import { ACCENTS, DEFAULT_ACCENT } from '../theme.js';
import { thousandsInput } from '../ui/amount.js';
import { txGlyph } from '../ui/format.js';
import { armed, pendingImport, setUi, showOpening } from '../ui/ui-state.js';
import { $, dayLabel, esc } from '../util.js';

export function renderSettings() {
  if (setUi.page) {
    $('#v-settings').innerHTML =
      '<button class="link back-link" data-act="setPage" data-v="">' +
      ICON.left +
      'Settings</button>' +
      (PAGES[setUi.page] || accountsPage)();
    return;
  }
  const s = state.settings;
  let h =
    '<section class="sec"><h2>Exchange rate</h2><div class="card"><div class="set-row"><label class="field"><span>LL for 1 USD</span><input id="rate" class="num" inputmode="numeric" autocomplete="off" value="' +
    (armed && armed.startsWith('rate:')
      ? (+armed.slice(5)).toLocaleString('en-US')
      : state.rate.toLocaleString('en-US')) +
    '"></label></div>' +
    (armed && armed.startsWith('rate:')
      ? '<div class="banner bad" style="flex-direction:column;align-items:stretch"><p>That’s a big change from ' +
        state.rate.toLocaleString('en-US') +
        ' LL. Entries you add while it’s set keep this rate, so check it isn’t a typo.</p><div class="btn-row"><button class="btn sm primary" data-act="rateConfirm" data-v="' +
        esc(armed.slice(5)) +
        '">Use ' +
        (+armed.slice(5)).toLocaleString('en-US') +
        ' LL</button><button class="btn sm" data-act="rateCancel">Keep ' +
        state.rate.toLocaleString('en-US') +
        '</button></div></div>'
      : '') +
    '</div></section>';
  h +=
    '<section class="sec"><h2>Display</h2><div class="card"><div class="set-row"><span>Show totals in</span><div class="seg">' +
    [
      ['USD', 'USD'],
      ['LBP', 'LL'],
    ]
      .map(
        ([k, l]) =>
          '<button data-act="setDisplay" data-v="' +
          k +
          '" aria-pressed="' +
          (s.display === k) +
          '">' +
          l +
          '</button>',
      )
      .join('') +
    '</div></div>' +
    '<div class="set-row"><span>Week starts on</span><div class="seg">' +
    [
      [1, 'Mon'],
      [6, 'Sat'],
      [0, 'Sun'],
    ]
      .map(
        ([k, l]) =>
          '<button data-act="setWeek" data-v="' +
          k +
          '" aria-pressed="' +
          (s.weekStart === k) +
          '">' +
          l +
          '</button>',
      )
      .join('') +
    '</div></div>' +
    '<div class="set-row"><span>Adding an expense</span><div class="seg">' +
    [
      ['price', 'Price first'],
      ['paid', 'Paid + change'],
    ]
      .map(
        ([k, l]) =>
          '<button data-act="setEntryStyle" data-v="' +
          k +
          '" aria-pressed="' +
          ((s.entryStyle || 'paid') === k) +
          '">' +
          l +
          '</button>',
      )
      .join('') +
    '</div></div>' +
    '</div></section>';
  const acc = (s.accent || DEFAULT_ACCENT).toUpperCase(),
    preset = ACCENTS.some(([c]) => c === acc);
  const check =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  h +=
    '<section class="sec"><h2>Appearance</h2><div class="card"><div class="set-row"><span>Theme</span><div class="seg">' +
    [
      ['system', 'System'],
      ['light', 'Light'],
      ['dark', 'Dark'],
    ]
      .map(
        ([k, l]) =>
          '<button data-act="setTheme" data-v="' +
          k +
          '" aria-pressed="' +
          ((s.theme || 'system') === k) +
          '">' +
          l +
          '</button>',
      )
      .join('') +
    '</div></div>' +
    '<p class="label">Colour</p><div class="swatches" role="group" aria-label="Accent colour">' +
    ACCENTS.map(
      ([c, n]) =>
        '<button class="swatch" style="--c:' +
        c +
        '" data-act="setAccent" data-v="' +
        c +
        '" aria-pressed="' +
        (acc === c) +
        '" aria-label="' +
        n +
        '" title="' +
        n +
        '">' +
        (acc === c ? check : '') +
        '</button>',
    ).join('') +
    '<label class="swatch custom" style="--c:' +
    (preset ? 'transparent' : esc(acc)) +
    '"' +
    (preset ? '' : ' aria-pressed="true"') +
    ' title="Custom colour"><input type="color" id="accentPick" value="' +
    esc(acc.toLowerCase()) +
    '" aria-label="Custom colour">' +
    (preset ? '' : check) +
    '</label></div>' +
    '</div></section>';
  // Accounts and categories are long lists, so each has its own page (setUi.page) behind a row here.
  // Its own wrapper: the answer about reminders arrives later, and must not redraw fields being used.
  h += '<div id="remindWrap">' + remindersSection() + '</div>';
  h += settingsLinks();
  // Frata itself: Plus, feedback and support, together so they take one section, not three.
  h +=
    '<section class="sec" id="frataSec"><h2>Frata</h2><div class="card frata-card">' +
    (plusOffered() ? '<div id="plusSec"><h3>Frata Plus</h3>' + plusStatus() + '</div>' : '') +
    '<div id="feedbackSec"><h3>Feedback &amp; bugs</h3>' +
    feedbackButtons() +
    '</div><div id="supportSec"><h3>Support Frata</h3>' +
    supportButtons() +
    '</div></div></section>';
  h +=
    '<section class="sec" id="backupSec"><h2>Backup</h2><div class="card"><p class="note">Everything stays on this phone. Export a file when you want a spare copy, or to move to another phone.' +
    (state.lastExport ? ' Last export: ' + dayLabel(state.lastExport.slice(0, 10)) + '.' : '') +
    '</p>' +
    // Two choices; each shows its ways to do it, so the section isn't a wall of buttons.
    '<div class="btn-row"><button class="btn" data-act="backupMode" data-v="out" aria-controls="backupOut" aria-expanded="' +
    (setUi.backup === 'out') +
    '">Back up</button><button class="btn" data-act="backupMode" data-v="in" aria-controls="backupIn" aria-expanded="' +
    (setUi.backup === 'in') +
    '">Restore</button></div>' +
    (setUi.backup === 'out'
      ? '<div class="btn-row" id="backupOut"><button class="btn sm" data-act="exportShare">Share</button><button class="btn sm" data-act="exportSave">Save file</button><button class="btn sm" data-act="exportCopy">Copy JSON</button></div>'
      : '') +
    '<div id="exportOut"></div>' +
    (rescuedData()
      ? '<div class="banner bad" style="flex-direction:column;align-items:stretch"><p>Saved data that couldn’t be read was kept on this device. Download it to keep it safe, or discard it once you no longer need it.</p><div class="btn-row"><button class="btn sm" data-act="exportRescued">Download it</button><button class="btn sm danger' +
        (armed === 'rescue' ? ' armed' : '') +
        '" data-act="discardRescued">' +
        (armed === 'rescue' ? 'Tap again to discard' : 'Discard') +
        '</button></div></div>'
      : '') +
    (setUi.backup === 'in'
      ? '<div class="btn-row" id="backupIn"><button class="btn sm" data-act="importPick">Import file</button><button class="btn sm ghost" data-act="importPaste">Paste JSON</button></div>'
      : '') +
    '<div id="importArea"></div>' +
    (pendingImport
      ? '<div class="banner" style="flex-direction:column;align-items:stretch"><p>This backup has <strong>' +
        pendingImport.tx.length +
        '</strong> entries and <strong>' +
        pendingImport.budgets.length +
        '</strong> budgets. Importing replaces everything on this phone.</p><div class="btn-row"><button class="btn primary sm" data-act="importConfirm">Replace my data</button><button class="btn sm" data-act="importCancel">Cancel</button></div></div>'
      : '') +
    '</div></section>';
  h +=
    '<section class="sec"><h2>Privacy</h2><div class="card">' +
    '<p class="note">Your data stays on this phone. Frata never sends it anywhere. Only if you turn on Reminders, the hour to send it, your time zone and the date of your last entry are shared; see Privacy &amp; terms.</p>' +
    '<div class="links"><button class="link" data-act="termsOpen">Privacy &amp; terms</button></div>' +
    '</div></section>';
  // Deleting everything sits last, out of the way of everyday settings.
  h +=
    '<section class="sec"><h2>Reset</h2><div class="card"><div class="btn-row"><button class="btn danger' +
    (armed === 'wipe' ? ' armed' : '') +
    '" data-act="wipe">' +
    (armed === 'wipe' ? 'Tap again to delete everything' : 'Clear all data') +
    '</button></div></div></section>';
  h +=
    '<p class="note" style="text-align:center">Frata · version ' +
    APP_VERSION +
    ' · ' +
    state.tx.length +
    (state.tx.length === 1 ? ' entry' : ' entries') +
    ' saved on this device<br><button class="link" data-act="showNews">What’s new</button> · <a class="link" href="' +
    REPO_URL +
    '" target="_blank" rel="noopener">Source on GitHub</a></p>';
  $('#v-settings').innerHTML = h;
}

/* Rename, mark as savings or remove each account in use, add more, and bring back removed ones. */
function accountRows() {
  const list = accounts();
  let h = list
    .map((a) => {
      const main = a.id === MAIN,
        sure = armed === 'acc:' + a.id;
      return (
        '<div class="acct-row"><input class="input" autocomplete="off" data-accname="' +
        esc(a.id) +
        '" value="' +
        esc(a.name) +
        '" maxlength="' +
        MAX_NAME +
        '" aria-label="Name of ' +
        esc(a.name) +
        '">' +
        (main
          ? '<span class="muted acct-main">Main</span>'
          : '<label class="acct-save"><input type="checkbox" data-accsave="' +
            esc(a.id) +
            '"' +
            (a.savings ? ' checked' : '') +
            '> Savings</label><button class="btn sm danger' +
            (sure ? ' armed' : '') +
            '" data-act="accRemove" data-v="' +
            esc(a.id) +
            '">' +
            (sure ? 'Tap again' : 'Remove') +
            '</button>') +
        '</div>'
      );
    })
    .join('');
  if (list.length < MAX_ACCOUNTS)
    h += '<div class="btn-row"><button class="btn sm" data-act="accAdd">+ Add account</button></div>';
  const gone = state.accounts.filter((a) => a.hidden);
  if (gone.length)
    h +=
      '<p class="note">Removed: ' +
      gone
        .map(
          (a) =>
            esc(a.name) +
            ' <button class="link" data-act="accRestore" data-v="' +
            esc(a.id) +
            '">Restore</button>',
        )
        .join(' · ') +
      '</p>';
  return h;
}

/* Starting balances change every balance back to the first entry, so they sit behind a link. */
function openingFields() {
  return accounts()
    .map(
      (a) =>
        '<div class="grid2"><label class="field"><span>' +
        esc(a.name) +
        ' USD</span><input class="num" autocomplete="off" data-open="' +
        esc(a.id) +
        '" data-cur="USD" inputmode="decimal" value="' +
        ((state.opening[a.id] || {}).USD || 0) +
        '"></label><label class="field"><span>' +
        esc(a.name) +
        ' LL</span>' +
        thousandsInput(
          ' data-open="' + esc(a.id) + '" data-cur="LBP"',
          toInput((state.opening[a.id] || {}).LBP || 0, 'LBP'),
          a.name + ' LL',
        ) +
        '</label></div>',
    )
    .join('');
}

/* A category's move up, move down and delete buttons, shown while the categories are being edited. */
function catTools(c, i, list) {
  return (
    '<button class="icon-btn" data-act="catMove" data-id="' +
    esc(c.id) +
    '" data-v="-1" aria-label="Move ' +
    esc(c.name) +
    ' up"' +
    (i === 0 ? ' disabled' : '') +
    '>' +
    ICON.up +
    '</button>' +
    '<button class="icon-btn" data-act="catMove" data-id="' +
    esc(c.id) +
    '" data-v="1" aria-label="Move ' +
    esc(c.name) +
    ' down"' +
    (i === list.length - 1 ? ' disabled' : '') +
    '>' +
    ICON.down +
    '</button>' +
    (PROTECTED.includes(c.id)
      ? '<span class="icon-btn" aria-hidden="true"></span>'
      : '<button class="icon-btn' +
        (armed === 'cat:' + c.id ? ' armed' : '') +
        '" data-act="delCat" data-id="' +
        esc(c.id) +
        '" aria-label="Delete ' +
        esc(c.name) +
        '">' +
        ICON.trash +
        '</button>')
  );
}

/* Settings → Accounts: names, savings, removing, and the starting balances. */
function accountsPage() {
  return (
    '<section class="sec" id="accountsSec"><h2>Accounts</h2><div class="card">' +
    accountRows() +
    '<div class="links"><button class="link" data-act="toggleOpening" aria-controls="openingFields" aria-expanded="' +
    showOpening +
    '">' +
    (showOpening ? 'Hide starting balances' : 'Edit starting balances') +
    '</button></div>' +
    (showOpening ? '<div class="opening" id="openingFields">' + openingFields() + '</div>' : '') +
    '</div></section>'
  );
}

/* The twelve colours to choose from for one category. One another category of the same kind already has is marked,
   so it is easy to avoid, but nothing stops two sharing. */
function colourChoices(c, list) {
  return (
    '<div class="swatches cat-swatches" id="colours-' +
    esc(c.id) +
    '" role="group" aria-label="Colour for ' +
    esc(c.name) +
    '">' +
    COLOUR_NAMES.map((name, slot) => {
      const other = list.find((x) => x.id !== c.id && x.color === slot);
      return (
        '<button class="swatch' +
        (other ? ' shared' : '') +
        '" style="--c:var(--cat-' +
        slot +
        ')" data-act="setCatColour" data-id="' +
        esc(c.id) +
        '" data-v="' +
        slot +
        '" aria-pressed="' +
        (c.color === slot) +
        '" aria-label="' +
        name +
        (other ? ', also used by ' + esc(other.name) : '') +
        '"></button>'
      );
    }).join('') +
    '</div>'
  );
}

/* Settings → Categories: names and emojis, and with Edit, the order and deleting. */
function categoriesPage() {
  const used = (id) => state.tx.filter((t) => t.categoryId === id).length;
  return (
    '<section class="sec"><div class="sec-head"><h2>Categories</h2><button class="link" data-act="catEdit" aria-pressed="' +
    setUi.catEdit +
    '">' +
    (setUi.catEdit ? 'Done' : 'Edit') +
    '</button></div><div class="card">' +
    ['expense', 'income']
      .map((type) => {
        const list = state.categories.filter((c) => c.type === type);
        return (
          '<p class="label">' +
          (type === 'expense' ? 'Spending' : 'Income') +
          '</p>' +
          list
            .map(
              (c, i) =>
                '<div class="cat-row"><button class="cat-dot" data-act="catColour" data-id="' +
                esc(c.id) +
                '" aria-controls="colours-' +
                esc(c.id) +
                '" style="--c:var(--cat-' +
                c.color +
                ')" aria-expanded="' +
                (setUi.colourFor === c.id) +
                '" aria-label="Colour for ' +
                esc(c.name) +
                ': ' +
                COLOUR_NAMES[c.color] +
                '"></button><input class="input emoji" data-caticon="' +
                esc(c.id) +
                '" value="' +
                esc(c.icon || '') +
                '" placeholder="' +
                esc(c.name.charAt(0)) +
                '" autocomplete="off" aria-label="Emoji for ' +
                esc(c.name) +
                '">' +
                '<input class="input" autocomplete="off" data-cat="' +
                esc(c.id) +
                '" value="' +
                esc(c.name) +
                '" aria-label="Category name">' +
                // Moving and deleting only show while editing, so the list is just the names.
                (setUi.catEdit ? catTools(c, i, list) : '') +
                '</div>' +
                (setUi.colourFor === c.id ? colourChoices(c, list) : '') +
                (armed === 'cat:' + c.id
                  ? '<p class="note" style="color:var(--bad)">Tap the bin again to delete.' +
                    (used(c.id)
                      ? ' Its ' +
                        used(c.id) +
                        ' entries move to “' +
                        esc(catName(type === 'expense' ? 'other' : 'other-in')) +
                        '”.'
                      : '') +
                    '</p>'
                  : ''),
            )
            .join('')
        );
      })
      .join('') +
    '<p class="label">New category</p><div class="cat-row"><input class="input emoji" id="newCatIcon" placeholder="+" autocomplete="off" aria-label="Emoji for new category"><input class="input" id="newCatName" placeholder="Name…" aria-label="New category name">' +
    '<select class="input" id="newCatType" style="flex:0 0 auto;width:auto" aria-label="Type"><option value="expense">Spending</option><option value="income">Income</option></select></div>' +
    '<div class="btn-row"><button class="btn sm" data-act="addCat">Add category</button></div></div></section>'
  );
}

/* The rows that open Accounts and Categories, each with a short summary of what's inside. */
/* Daily push reminder. Hidden where the phone or the server can't do it; on iPhone it explains the Home Screen step. */
const hourLabel = (n) => (n % 12 || 12) + (n < 12 ? ' am' : ' pm');

export function remindersSection() {
  const st = reminderStatus;
  if (['checking', 'unsupported', 'unavailable'].includes(st)) return '';
  const on = st === 'on';
  let body;
  if (st === 'install')
    body =
      '<p class="note">iPhone only sends reminders to apps on the Home Screen. Tap Share, then Add to Home Screen, and open Frata from there.</p>';
  else if (st === 'blocked')
    body =
      '<p class="note">Notifications are blocked for Frata. Allow them in your phone’s settings, then come back here.</p>';
  else
    body =
      '<p class="note">A friendly nudge once a day to add what you spent. It stays quiet on days you’ve already added something.</p>' +
      '<div class="set-row"><span>Remind me</span><button class="btn sm' +
      (on ? '' : ' primary') +
      '" data-act="remindToggle" aria-pressed="' +
      on +
      '"' +
      (st === 'busy' ? ' disabled' : '') +
      '>' +
      (on ? 'Turn off' : 'Turn on') +
      '</button></div>' +
      (on
        ? '<p class="note">Comes at about ' +
          hourLabel(reminderHour()) +
          ', an hour after you usually add your entries. Frata learns this on your phone, and uses 8 pm until it has seen a few days of entries.</p>' +
          '<div class="set-row"><span>Mention usual spending</span><button class="btn sm" data-act="remindSmart" aria-pressed="' +
          state.settings.reminderSmart +
          '">' +
          (state.settings.reminderSmart ? 'On' : 'Off') +
          '</button></div><p class="note">Nudges like “You usually add ☕ Coffee around now”, for things you often spend on and haven’t added today. Worked out on your phone and never sent anywhere.</p>' +
          '<div class="set-row"><span>Check it works</span><button class="btn sm" data-act="remindTest">Send a test</button></div>'
        : '');
  return (
    '<section class="sec" id="remindSec"><h2>Reminders</h2><div class="card">' + body + '</div></section>'
  );
}

function settingsLinks() {
  const accs = accounts();
  const n = (type) => state.categories.filter((c) => c.type === type).length;
  const row = (page, title, sub) =>
    '<button class="row nav-row" data-act="setPage" data-v="' +
    page +
    '"><span class="row-main"><span class="row-title">' +
    title +
    '</span><span class="row-sub">' +
    sub +
    '</span></span>' +
    ICON.right +
    '</button>';
  return (
    '<section class="sec"><div class="list">' +
    row('accounts', 'Accounts', esc(accs.map((a) => a.name).join(', '))) +
    row('categories', 'Categories', n('expense') + ' spending · ' + n('income') + ' income') +
    row(
      'recurring',
      'Recurring',
      state.recurring.length ? state.recurring.length + ' set up' : 'Rent, salary and other regular entries',
    ) +
    '</div></section>'
  );
}

/* Settings → Recurring: entries that repeat. Existing ones can always be changed; setting up a new one is Plus. */
function recurringPage() {
  const list = state.recurring;
  return (
    '<section class="sec" id="recurringSec"><h2>Recurring</h2><div class="card">' +
    '<p class="note">Entries that repeat, like rent or a salary. When one is due it shows on Home, ready to add with a tap.</p>' +
    (list.length
      ? '<div class="list">' +
        list
          .map(
            (r) =>
              '<div class="row"><button class="row-btn" data-act="recEdit" data-id="' +
              esc(r.id) +
              '">' +
              txGlyph(r) +
              '<span class="row-main"><span class="row-title">' +
              esc(recName(r)) +
              '</span><span class="row-sub">' +
              recEvery(r) +
              ' · next ' +
              esc(dayLabel(r.next)) +
              '</span></span><span class="amt priv' +
              (r.type === 'income' ? ' in' : '') +
              '">' +
              recAmount(r) +
              '</span></button></div>',
          )
          .join('') +
        '</div>'
      : '') +
    (hasPlus()
      ? '<div class="btn-row"><button class="btn" data-act="recNew">Add a recurring entry</button></div>'
      : '<p class="note">Setting up a new one is part of Frata Plus.</p><div class="btn-row"><button class="btn primary" data-act="plusOpen">Get Frata Plus</button></div>') +
    '</div></section>'
  );
}

const PAGES = { accounts: accountsPage, categories: categoriesPage, recurring: recurringPage };
