/* Whether the app is running on the developer's own computer, where tests and debugging may look inside it. */

/**
 * True for the addresses `npm start` and the tests use. On the real site (and any preview) it's false, so the
 * live data can't be read or changed from the browser console through the app's own hook. That is tidiness, not
 * a lock: the person at the console can still read their own saved data.
 * @param {string} hostname `location.hostname`
 */
export const isDevHost = (hostname) => ['localhost', '127.0.0.1', '[::1]', '::1'].includes(hostname);
