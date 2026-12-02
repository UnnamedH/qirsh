/* The accounts and categories a new user starts with. */
import { DEFAULT_COLOURS } from './core/colors.js';

/* Where feedback and bug reports go (Settings → Feedback & bugs). */
export const CONTACT = { email: 'support@frata.cc' };

/* Whish payment link for "Buy me a coffee" (Settings → Support Frata): the person picks the amount in
   Whish. It's the link inside the maker's Whish QR code. */
export const SUPPORT_URL = 'https://whish.money/app/pay/ynLO2j39h';

/* What Frata Plus costs, paid once through Whish (the Support Frata link above). */
export const PLUS_PRICE = '$5';

/* Frata Plus: the public half of the key that signs unlock codes (scripts/unlock-codes.mjs makes the pair).
   It can check a code but never make one, so it's safe to publish. While it's null, Plus isn't offered and
   its features are open to everyone. npm run plus:setup fills it in. */
export const UNLOCK_KEY = {
  kty: 'EC',
  crv: 'P-256',
  x: '7fzobHDtIuW6TABaF9oHhW_rYZZCq1jBXzaPkyUTnZg',
  y: 'hRyvtx6imfwSN5pwgozuGlNI4Dp33QMkrXIEJ3dBh5w',
};

/* More public keys whose codes are accepted too, for a second device that makes codes (tools/code-maker.html)
   so the main private key never has to leave the computer. Each is a public JWK like the one above. Take
   one out and every code made with it stops working. */
export const EXTRA_UNLOCK_KEYS = [];

/* Frata's code is public, so anyone can check what it does with their data (Settings, at the bottom). */
export const REPO_URL = 'https://github.com/UnnamedH/qirsh';

/* People can rename these, add more and remove all but the first (see js/accounts.js). */
export const DEFAULT_ACCOUNTS = [
  { id: 'wallet', name: 'Wallet' },
  { id: 'savings', name: 'Savings', savings: true },
  { id: 'whish', name: 'Whish' },
];

export const DEFAULT_CATS = [
  ['food', 'Food', 'expense', '🍽️'],
  ['coffee', 'Coffee', 'expense', '☕'],
  ['groceries', 'Groceries', 'expense', '🛒'],
  ['transport', 'Transport', 'expense', '🚌'],
  ['bills', 'Bills & generator', 'expense', '⚡'],
  ['phone', 'Phone & internet', 'expense', '📱'],
  ['uni', 'University', 'expense', '🎓'],
  ['outing', 'Going out', 'expense', '🎉'],
  ['shopping', 'Shopping', 'expense', '🛍️'],
  ['health', 'Health', 'expense', '💊'],
  ['gifts', 'Gifts', 'expense', '🎁'],
  ['other', 'Other', 'expense', '📦'],
  ['salary', 'Salary', 'income', '💼'],
  ['side', 'Side work', 'income', '🛠️'],
  ['gift-in', 'Gift', 'income', '💝'],
  ['other-in', 'Other income', 'income', '💰'],
].map(([id, name, type, icon]) => ({ id, name, type, icon, color: DEFAULT_COLOURS[id] }));

export const PROTECTED = ['other', 'other-in'];
