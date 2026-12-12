// Copies the HiGHS solver (its loader highs.js and WebAssembly highs.wasm) into public/solver/ so the browser can load it —
// the cutting planner's exact search (phase 5a, 12 Dec 2026) runs it in a Web Worker as a plain script (the package's ES
// module build has Node-only imports webpack can't bundle). Runs before `npm start` and `npm run build`, so the files
// always match the installed package; public/solver/ is not committed.
const fs = require('fs');
const path = require('path');

const src = path.join(__dirname, '..', 'node_modules', 'highs', 'build');
const dir = path.join(__dirname, '..', 'public', 'solver');
fs.mkdirSync(dir, { recursive: true });
for (const f of ['highs.js', 'highs.wasm']) {
    if (!fs.existsSync(path.join(src, f))) {
        console.error(`copy-solver: node_modules/highs/build/${f} not found — run npm install`);
        process.exit(1);
    }
    fs.copyFileSync(path.join(src, f), path.join(dir, f));
}
console.log('copy-solver: public/solver/highs.js + highs.wasm ready');
