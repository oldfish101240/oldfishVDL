const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

const source = fs.readFileSync(
    'v2/frontend/scripts/features/queue-manager.js',
    'utf8'
);

const context = vm.createContext({
    window: {},
    document: {
        getElementById: () => null
    },
    console,
    setTimeout,
    clearTimeout
});

vm.runInContext(source, context);

const counts = vm.runInContext(
    "getQueueStatusCounts([\n" +
    "  { status: '等待中' },\n" +
    "  { status: '下載中 (預估)' },\n" +
    "  { status: '下載中 - 剩餘 00:10' },\n" +
    "  { status: '合併中' },\n" +
    "  { status: '啟動失敗' },\n" +
    "  { status: '已完成' }\n" +
    "])",
    context
);

assert.strictEqual(counts.waiting, 1);
assert.strictEqual(counts.downloading, 3);
assert.strictEqual(counts.failed, 1);
assert.strictEqual(counts.completed, 1);

console.log('Queue status summary OK');
