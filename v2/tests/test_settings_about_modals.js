const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

const source = fs.readFileSync(
    'v2/frontend/scripts/core/app.js',
    'utf8'
);
const start = source.indexOf('async function ensureModalPageContent');
const end = source.indexOf('function loadSettings()', start);
assert(start >= 0 && end > start, 'Modal page functions should exist');

const elements = {
    'settings-modal-bg': {},
    'settings-modal-content': { dataset: {}, innerHTML: '' },
    'about-modal-bg': {},
    'about-modal-content': { dataset: {}, innerHTML: '' },
    'about-version': { textContent: '' },
    'about-github': { onclick: null }
};
const pageLoads = [];
const openedOverlays = [];
const closedOverlays = [];
const externalLinks = [];
let settingsLoads = 0;
const context = vm.createContext({
    document: {
        getElementById(id) {
            return elements[id] || null;
        }
    },
    window: {
        __APP_VERSION: '1.2.3',
        api: {
            open_external_link(url) {
                externalLinks.push(url);
            }
        }
    },
    loadPageContent: async pageName => {
        pageLoads.push(pageName);
        return `<div>${pageName}</div>`;
    },
    loadSettings() {
        settingsLoads += 1;
    },
    openPopupOverlay: overlay => openedOverlays.push(overlay),
    closePopupOverlay: overlay => closedOverlays.push(overlay),
    showModal() {
        assert.fail('Unexpected modal error');
    },
    console
});

vm.runInContext(
    `const modalPageLoadPromises = {}; ${source.slice(start, end)}`,
    context
);

(async () => {
    await context.openSettingsModal();
    await context.openSettingsModal();
    assert.strictEqual(pageLoads.filter(name => name === 'settings').length, 1);
    assert.strictEqual(settingsLoads, 2);
    assert.strictEqual(elements['settings-modal-content'].innerHTML, '<div>settings</div>');
    context.closeSettingsModal();
    assert.strictEqual(closedOverlays[0], elements['settings-modal-bg']);

    await context.openAboutModal();
    await context.openAboutModal();
    assert.strictEqual(pageLoads.filter(name => name === 'about').length, 1);
    assert.strictEqual(elements['about-version'].textContent, '1.2.3');
    let prevented = false;
    elements['about-github'].onclick({ preventDefault() { prevented = true; } });
    assert.strictEqual(prevented, true);
    assert.strictEqual(
        externalLinks[0],
        'https://github.com/oldfish101240/oldfish-Video-Downloader'
    );
    context.closeAboutModal();
    assert.strictEqual(closedOverlays[1], elements['about-modal-bg']);
    assert.strictEqual(openedOverlays.length, 4);

    console.log('Settings and about modal behavior OK');
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
