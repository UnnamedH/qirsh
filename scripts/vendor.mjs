/* Copies GSAP's browser build from node_modules into js/vendor/, where the app serves it itself (the CSP
   allows no other site). Run after updating the gsap package, then `npm run stamp`. */
import fs from 'node:fs';

fs.copyFileSync('node_modules/gsap/dist/gsap.min.js', 'js/vendor/gsap.min.js');
const { version } = JSON.parse(fs.readFileSync('node_modules/gsap/package.json', 'utf8'));
console.log('js/vendor/gsap.min.js is GSAP ' + version);
