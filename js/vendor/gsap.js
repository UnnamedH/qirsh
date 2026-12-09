/* GSAP for the app's modules. gsap.min.js (copied by `npm run vendor`) is GSAP's browser build: index.html loads
   it as a plain deferred script, before the app's module, and it puts gsap on the window. It can't be imported
   itself: as a module it runs in strict mode and fails setting window.window. */

/** @type {any} */
export const gsap = /** @type {any} */ (self).gsap;
