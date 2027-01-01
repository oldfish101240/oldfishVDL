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
    "  { status: '已暫停' },\n" +
    "  { status: '已取消' },\n" +
    "  { status: '等待同名影片下載完成' },\n" +
    "  { status: '已完成' }\n" +
    "])",
    context
);

assert.strictEqual(counts.waiting, 2);
assert.strictEqual(counts.downloading, 3);
assert.strictEqual(counts.failed, 1);
assert.strictEqual(counts.paused, 1);
assert.strictEqual(counts.cancelled, 1);
assert.strictEqual(counts.completed, 1);

let submittedRetry = null;
vm.runInContext(
    "downloadQueue = [{\n" +
    "  id: 21,\n" +
    "  status: '已取消',\n" +
    "  url: 'https://example.invalid/video',\n" +
    "  title: 'Cancelled task',\n" +
    "  quality: '720p',\n" +
    "  format: 'mp4',\n" +
    "  progress: 13\n" +
    "}]; nextTaskId = 22",
    context
);
context.__getBackendApi = () => ({
    add_to_queue: payload => {
        submittedRetry = JSON.parse(payload);
        return Promise.resolve('已加入下載佇列');
    }
});

vm.runInContext('retryCancelledDownload(21)', context);
assert.strictEqual(vm.runInContext('downloadQueue.length', context), 1);
assert.strictEqual(vm.runInContext('downloadQueue[0].id', context), 22);
assert.strictEqual(vm.runInContext('downloadQueue[0].status', context), '等待中');
assert.strictEqual(vm.runInContext('downloadQueue[0].progress', context), 0);

setImmediate(() => {
    assert.strictEqual(submittedRetry.retryOf, 21);
    assert.strictEqual(vm.runInContext('downloadQueue[0].retryOf', context), undefined);
    console.log('Queue status summary and cancelled-task retry OK');
});
