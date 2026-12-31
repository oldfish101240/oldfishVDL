const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

const html = fs.readFileSync('v2/frontend/index.html', 'utf8');
const source = fs.readFileSync(
    'v2/frontend/scripts/core/app.js',
    'utf8'
);

const start = source.indexOf('function getCanonicalPageName');
const end = source.indexOf('/**', start);
assert(start >= 0 && end > start, 'Queue route merge helpers should exist');
const helpers = source.slice(start, end);

const context = vm.createContext({});
vm.runInContext(helpers, context);

assert.strictEqual(vm.runInContext("getCanonicalPageName('home')", context), 'queue');
assert.strictEqual(vm.runInContext("getCanonicalPageName('queue')", context), 'queue');
assert.strictEqual(vm.runInContext("getCanonicalPageName('settings')", context), 'settings');
assert.strictEqual(vm.runInContext("getCanonicalPageName('about')", context), 'about');
assert.strictEqual(vm.runInContext("isQueueWorkspacePage('home')", context), true);
assert.strictEqual(vm.runInContext("isQueueWorkspacePage('queue')", context), true);
assert.strictEqual(vm.runInContext("isQueueWorkspacePage('settings')", context), false);
assert.match(html, /id="nav-queue"[\s\S]*?<span class="nav-text">下載<\/span>/);
assert.doesNotMatch(html, /id="nav-home"/);

console.log('Queue route and sidebar labels OK');
