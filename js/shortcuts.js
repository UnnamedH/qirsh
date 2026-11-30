/* Home-screen shortcuts: frata.cc/#add and frata.cc/#income open a new entry straight away. */
import { newTxForm } from './sheets/entry.js';
import { openSheet, setForm, sheetKind } from './sheets/sheet.js';

const LINKS = /** @type {Record<string, 'expense' | 'income'>} */ ({
  '#add': 'expense',
  '#income': 'income',
});

/**
 * Opens a new entry if the address asks for one. The link is cleared first, so reloading the app doesn't
 * open the sheet again. Nothing is opened over a sheet that is already showing (the "What's new" card).
 * @returns {boolean} whether an entry was opened
 */
export function openFromLink() {
  const type = LINKS[location.hash];
  if (!type) return false;
  history.replaceState(null, '', location.pathname + location.search);
  if (sheetKind) return false;
  setForm(newTxForm(type, {}));
  openSheet('tx');
  return true;
}
