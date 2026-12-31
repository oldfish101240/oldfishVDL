const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

const html = fs.readFileSync('v2/frontend/index.html', 'utf8');
const queueHtml = fs.readFileSync('v2/frontend/pages/queue.html', 'utf8');
const queueCss = fs.readFileSync('v2/frontend/styles/pages/queue.css', 'utf8');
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
assert.doesNotMatch(html, /class="sidebar"/);
assert.doesNotMatch(html, /id="nav-(?:queue|settings|about)"/);
assert.match(queueHtml, /id="queue-search-row">[\s\S]*aria-label="設定"[\s\S]*aria-label="關於"[\s\S]*class="dev-cmd-input-shell/);
assert.doesNotMatch(queueHtml, /queue-page-actions/);
assert.match(queueHtml, /class="queue-page-action-btn"[^>]*>[\s\S]*?<img/);
assert.match(queueCss, /\.queue-bottom\s*\{[^}]*left:\s*160px/);
assert.doesNotMatch(queueCss, /left:\s*50%/);
assert.match(queueCss, /@media \(max-width: 500px\)[\s\S]*?\.queue-search-row \.dev-cmd-input-shell--queue\s*\{[^}]*min-width:\s*0/);
assert.match(html, /id="settings-modal-bg"[\s\S]*?role="dialog"/);
assert.match(html, /id="about-modal-bg"[\s\S]*?role="dialog"/);
assert.match(source, /function closeSettingsModal\(\)/);
assert.match(source, /function closeAboutModal\(\)/);

console.log('Queue route and download-page modal entries OK');
