/**
 * Queue Manager Module
 * Handles download queue rendering and management
 */

// Queue render debounce timer
let queueRenderTimer = null;
// Collapse state for playlist cards
const collapsedState = {};

function getQueueStatusCounts(tasks) {
    const counts = { downloading: 0, waiting: 0, paused: 0, failed: 0, cancelled: 0, completed: 0 };
    (tasks || []).forEach(task => {
        const status = typeof task.status === 'string' ? task.status : '';
        if (status === '已完成') {
            counts.completed++;
        } else if (status === '已取消') {
            counts.cancelled++;
        } else if (status === '已暫停') {
            counts.paused++;
        } else if (status.startsWith('等待')) {
            counts.waiting++;
        } else if (
            status.startsWith('下載中') ||
            status.includes('合併中') ||
            status.includes('轉碼中')
        ) {
            counts.downloading++;
        } else if (status) {
            counts.failed++;
        } else {
            counts.waiting++;
        }
    });
    return counts;
}

function updateQueueSummary() {
    const counts = getQueueStatusCounts(downloadQueue);
    const downloadingSummary = document.getElementById('queue-summary-downloading');
    const waitingSummary = document.getElementById('queue-summary-waiting');
    const pausedSummary = document.getElementById('queue-summary-paused');
    const failedSummary = document.getElementById('queue-summary-failed');
    const cancelledSummary = document.getElementById('queue-summary-cancelled');
    const completedSummary = document.getElementById('queue-summary-completed');
    if (downloadingSummary) downloadingSummary.textContent = `下載中 ${counts.downloading}`;
    if (waitingSummary) waitingSummary.textContent = `等待中 ${counts.waiting}`;
    if (pausedSummary) pausedSummary.textContent = `已暫停 ${counts.paused}`;
    if (failedSummary) failedSummary.textContent = `失敗 ${counts.failed}`;
    if (cancelledSummary) cancelledSummary.textContent = `已取消 ${counts.cancelled}`;
    if (completedSummary) completedSummary.textContent = `已完成 ${counts.completed}`;
}

/**
 * Schedule a debounced queue render
 */
function scheduleRenderQueue() {
    if (queueRenderTimer) {
        clearTimeout(queueRenderTimer);
    }
    queueRenderTimer = setTimeout(() => {
        queueRenderTimer = null;
        renderQueue();
    }, 300);
}

/**
 * Render the download queue
 */
function renderQueue() {
    const queueList = document.getElementById('queue-list');
    if (!queueList) return;

    updateQueueSummary();

    // Save scroll position to reduce visual jump
    const savedScrollTop = queueList.scrollTop;
    queueList.innerHTML = '';

    if (downloadQueue.length === 0) {
        queueList.innerHTML = `
            <div class="queue-empty-state">
                <div class="queue-empty-icon" aria-hidden="true">↓</div>
                <h2>佇列目前沒有任務</h2>
                <p>貼上影片或播放清單網址即可開始下載。</p>
            </div>
        `;
        return;
    }

    // Group tasks by playlist
    const groups = [];
    const processedIds = new Set();

    downloadQueue.forEach(task => {
        if (processedIds.has(task.id)) return;
        
        if (task.playlistGroupId) {
            // Find all tasks in this playlist
            const playlistTasks = downloadQueue.filter(t => t.playlistGroupId === task.playlistGroupId);
            playlistTasks.forEach(t => processedIds.add(t.id));
            
            if (playlistTasks.length > 0) {
                groups.push({
                    id: task.playlistGroupId,
                    url: task.playlistUrl,
                    uploader: task.playlistUploader,
                    thumbnail: task.playlistThumbnail,
                    title: task.playlistTitle || '播放清單',
                    tasks: playlistTasks
                });
            }
        } else {
            // Single task
            processedIds.add(task.id);
            groups.push({ single: task });
        }
    });

    const esc = escapeHtml;

    const FOLDER_ICON_SVG = `
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h4.2l2 2H18.5A2.5 2.5 0 0 1 21 9.5v7A2.5 2.5 0 0 1 18.5 19h-13A2.5 2.5 0 0 1 3 16.5v-9z"/>
        </svg>
    `;

    const CHEVRON_ICON_SVG = `
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="m6 9 6 6 6-6"/>
        </svg>
    `;

    const EXTERNAL_LINK_SVG = `
        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M14 4h6v6"/>
            <path d="M10 14 20 4"/>
            <path d="M19 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4"/>
        </svg>
    `;

    const CHECK_ICON_SVG = `
        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="m5 12.5 4.5 4.5L19 7.5"/>
        </svg>
    `;

    function getStatusMeta(status) {
        const s = typeof status === 'string' && status.trim() ? status.trim() : '等待中';
        if (s === '已完成') {
            return { key: 'completed', label: '已完成' };
        }
        if (s === '已取消') {
            return { key: 'cancelled', label: '已取消' };
        }
        if (s === '已暫停') {
            return { key: 'paused', label: '已暫停' };
        }
        if (s.startsWith('等待')) {
            return { key: 'waiting', label: '等待中' };
        }
        if (s.startsWith('下載中') || s.includes('合併中') || s.includes('轉碼中')) {
            return { key: 'downloading', label: s };
        }
        return { key: 'failed', label: s };
    }

    function formatShortLinkLabel(url) {
        if (!url) return '';
        try {
            const parsed = new URL(url);
            return parsed.hostname.replace(/^www\./i, '');
        } catch (_) {
            return url.length > 28 ? url.substring(0, 25) + '...' : url;
        }
    }

    function renderThumbnailContent(thumbnail) {
        const isRemoteThumbnail = /^https?:\/\//i.test(thumbnail);
        const isCachedThumbnail = /^\.\.\/runtime\/thumb_cache\/[a-f0-9]{32}\.jpg$/i.test(thumbnail);
        if (thumbnail && (isRemoteThumbnail || isCachedThumbnail)) {
            return `<img src="${esc(thumbnail)}" alt="縮圖" referrerpolicy="no-referrer" onerror="console.warn('[佇列縮圖] 載入失敗:', this.src); this.parentElement.innerHTML='<div class=\\'queue-item-thumbnail-text\\'>無縮圖</div>'">`;
        }
        return `<div class="queue-item-thumbnail-text">無縮圖</div>`;
    }

    function renderStatusPill(statusMeta) {
        if (statusMeta.key === 'completed') {
            return `<span class="queue-status-pill is-completed">${CHECK_ICON_SVG}<span>${esc(statusMeta.label)}</span></span>`;
        }
        return `<span class="queue-status-pill is-${statusMeta.key}"><span class="queue-status-dot" aria-hidden="true"></span><span>${esc(statusMeta.label)}</span></span>`;
    }

    function renderOneTask(task, isNested, indexNumber) {
        const statusMeta = getStatusMeta(task.status);
        const isCompleted = statusMeta.key === 'completed';
        const isControllable = ['downloading', 'waiting', 'paused'].includes(statusMeta.key);
        const isPaused = statusMeta.key === 'paused';
        const isCancelled = statusMeta.key === 'cancelled';
        const pctValue = isCompleted ? 100 : (Number.isFinite(Number(task.progress)) ? Number(task.progress) : 0);
        const pctText = `${pctValue.toFixed(1)}%`;
        const thumbnailContent = renderThumbnailContent(task.thumbnail);
        const linkLabel = formatShortLinkLabel(task.url);
        const durationBadge = task.duration ? `<span class="queue-thumb-badge">${esc(task.duration)}</span>` : '';
        const qualityChip = task.quality ? `<span class="queue-chip">${esc(task.quality)}</span>` : '';
        const formatChip = task.format ? `<span class="queue-chip">${esc(String(task.format).toUpperCase())}</span>` : '';
        const thumbClass = isNested ? 'queue-playlist-video-thumb' : 'queue-item-thumbnail';
        const indexHtml = isNested ? `<span class="queue-playlist-video-index">${String(indexNumber).padStart(2, '0')}</span>` : '';

        return `
            ${indexHtml}
            <div class="${thumbClass}">
                ${thumbnailContent}
                ${durationBadge}
            </div>
            <div class="queue-item-info">
                <div class="queue-item-title" title="${esc(task.title)}">${esc(task.title)}</div>
                <div class="queue-item-meta">
                    ${task.uploader ? `<span class="queue-item-uploader">${esc(task.uploader)}</span>` : ''}
                    ${(qualityChip || formatChip) ? `<span class="queue-chip-group">${qualityChip}${formatChip}</span>` : ''}
                    ${task.url ? `<a href="${esc(task.url)}" class="queue-item-link" data-url="${esc(task.url)}" title="${esc(task.url)}">${EXTERNAL_LINK_SVG}<span>${esc(linkLabel)}</span></a>` : ''}
                </div>
                <div class="queue-item-progress-row">
                    <div class="progress-text">${renderStatusPill(statusMeta)}</div>
                    <span class="queue-progress-pct">${pctText}</span>
                </div>
                <div class="progress-bar-container">
                    <div class="progress-bar" style="width: ${pctValue}%;"></div>
                </div>
            </div>
            <div class="queue-item-actions">
                <button type="button" class="queue-item-action-btn queue-download-toggle" data-control="toggle" title="${isPaused ? '繼續下載' : '暫停下載'}" aria-label="${isPaused ? '繼續下載' : '暫停下載'}" onclick="${isPaused ? 'resumeDownload' : 'pauseDownload'}(${task.id})" ${isControllable ? '' : 'hidden'}>
                    ${isPaused
                        ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m8 5 11 7-11 7z"/></svg>'
                        : '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>'}
                </button>
                <button type="button" class="queue-item-action-btn queue-download-cancel" data-control="cancel" title="取消下載" aria-label="取消下載" onclick="cancelDownload(${task.id})" ${isControllable ? '' : 'hidden'}>
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
                </button>
                <button type="button" class="queue-item-action-btn queue-download-retry" data-control="retry" title="重新下載" aria-label="重新下載" onclick="retryCancelledDownload(${task.id})" ${isCancelled ? '' : 'hidden'}>
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 7v5h-5"/><path d="M19 12a7 7 0 1 1-2.05-4.95L20 12"/></svg>
                </button>
                <button type="button" class="queue-item-action-btn" data-control="open-folder" title="開啟檔案位置" aria-label="開啟檔案位置" onclick="openFileLocation(${task.id})" ${isCompleted ? '' : 'disabled'}>
                    ${FOLDER_ICON_SVG}
                </button>
            </div>
        `;
    }

    function attachLinkHandler(container) {
        const linkElement = container.querySelector('.queue-item-link');
        if (linkElement) {
            linkElement.addEventListener('click', function(ev) {
                ev.preventDefault();
                ev.stopPropagation();
                const url = this.getAttribute('data-url') || this.getAttribute('href');
                if (url) {
                    try {
                        if (window.api && window.api.open_external_link) {
                            window.api.open_external_link(url);
                        } else {
                            window.open(url, '_blank');
                        }
                    } catch(e) {
                        try { window.open(url, '_blank'); } catch(_) {}
                    }
                }
            });
        }
    }

    groups.forEach((group) => {
        if (group.single) {
            const task = group.single;
            const statusMeta = getStatusMeta(task.status);
            const itemDiv = document.createElement('div');
            itemDiv.classList.add('queue-item', `status-${statusMeta.key}`);
            itemDiv.setAttribute('data-task-id', task.id);
            if (statusMeta.key === 'completed') itemDiv.classList.add('completed');
            itemDiv.innerHTML = renderOneTask(task, false, 0);
            queueList.appendChild(itemDiv);
            attachLinkHandler(itemDiv);
        } else {
            const cardId = 'playlist-card-' + group.id;
            const cardDiv = document.createElement('div');
            const isCollapsed = Boolean(collapsedState[group.id]);
            const completedCount = group.tasks.filter(t => t.status === '已完成').length;
            const allDone = group.tasks.length > 0 && completedCount === group.tasks.length;
            const hasCompletedTask = completedCount > 0;
            cardDiv.className = `queue-playlist-card${allDone ? ' completed status-completed' : ''}${isCollapsed ? ' is-collapsed' : ''}`;
            cardDiv.setAttribute('data-playlist-id', group.id);
            const totalProgress = group.tasks.length ? (group.tasks.reduce((s, t) => s + (Number(t.progress) || 0), 0) / group.tasks.length) : 0;
            const playlistUrl = group.url || group.tasks[0]?.playlistUrl || '';
            const playlistUploader = group.uploader || group.tasks[0]?.playlistUploader || '未知作者';
            const playlistThumb = group.thumbnail || group.tasks[0]?.playlistThumbnail || group.tasks[0]?.thumbnail || '';
            const playlistLinkLabel = formatShortLinkLabel(playlistUrl);
            const playlistThumbContent = renderThumbnailContent(playlistThumb);

            cardDiv.innerHTML = `
                <div class="queue-playlist-card-header" onclick="togglePlaylistCard('${cardId}')" role="button" tabindex="0" aria-expanded="${isCollapsed ? 'false' : 'true'}">
                    <div class="queue-playlist-card-header-main">
                        <div class="queue-playlist-thumb-wrap">
                            <div class="queue-item-thumbnail">
                                ${playlistThumbContent}
                                <span class="queue-thumb-badge">${group.tasks.length} 部影片</span>
                            </div>
                        </div>
                        <div class="queue-item-info">
                            <div class="queue-playlist-title-row">
                                <span class="queue-playlist-badge">播放清單</span>
                                <div class="queue-item-title" title="${esc(group.title)}">${esc(group.title)}</div>
                            </div>
                            <div class="queue-item-meta">
                                <span class="queue-item-uploader">${esc(playlistUploader)}</span>
                                ${playlistUrl ? `<a href="${esc(playlistUrl)}" class="queue-item-link" data-url="${esc(playlistUrl)}" title="${esc(playlistUrl)}">${EXTERNAL_LINK_SVG}<span>${esc(playlistLinkLabel)}</span></a>` : ''}
                            </div>
                        </div>
                        <div class="queue-playlist-header-controls">
                            <button type="button" class="queue-item-action-btn" title="開啟檔案位置" aria-label="開啟檔案位置" onclick="event.stopPropagation(); openPlaylistFileLocation('${group.id}')" ${hasCompletedTask ? '' : 'disabled'}>
                                ${FOLDER_ICON_SVG}
                            </button>
                            <span class="queue-playlist-card-chevron${isCollapsed ? ' is-collapsed' : ''}" id="${cardId}-chevron" aria-hidden="true">
                                ${CHEVRON_ICON_SVG}
                            </span>
                        </div>
                    </div>
                    <div class="queue-playlist-card-total-progress" id="${cardId}-total">
                        <span class="queue-playlist-count-label" id="${cardId}-count">已完成 ${completedCount} / ${group.tasks.length}</span>
                        <div class="queue-playlist-total-bar-wrap">
                            <div class="progress-bar-container">
                                <div class="progress-bar" style="width: ${totalProgress}%;"></div>
                            </div>
                        </div>
                        <span class="queue-playlist-total-pct">${totalProgress.toFixed(1)}%</span>
                    </div>
                </div>
                <div class="queue-playlist-card-body${isCollapsed ? ' queue-playlist-card-body-collapsed' : ''}" id="${cardId}-body">
                    ${group.tasks.map((t, idx) => {
                        const statusMeta = getStatusMeta(t.status);
                        const isCompleted = statusMeta.key === 'completed';
                        return `<div class="queue-playlist-video-item status-${statusMeta.key}${isCompleted ? ' completed' : ''}" data-task-id="${t.id}">${renderOneTask(t, true, idx + 1)}</div>`;
                    }).join('')}
                </div>
            `;
            queueList.appendChild(cardDiv);
            const headerMainEl = cardDiv.querySelector('.queue-playlist-card-header-main');
            if (headerMainEl) attachLinkHandler(headerMainEl);
            const bodyEl = cardDiv.querySelector('.queue-playlist-card-body');
            if (bodyEl) {
                bodyEl.querySelectorAll('.queue-playlist-video-item').forEach((row) => {
                    attachLinkHandler(row);
                });
            }
        }
    });

    // Restore scroll position to reduce visual jump
    if (savedScrollTop > 0) {
        requestAnimationFrame(() => { queueList.scrollTop = savedScrollTop; });
    }
}

/**
 * Toggle playlist card collapse state
 */
function togglePlaylistCard(cardId) {
    const body = document.getElementById(cardId + '-body');
    const chevron = document.getElementById(cardId + '-chevron');
    if (!body || !chevron) return;

    const playlistId = cardId.replace('playlist-card-', '');
    const card = body.closest('.queue-playlist-card');
    const header = card ? card.querySelector('.queue-playlist-card-header') : null;
    const isCollapsed = body.classList.toggle('queue-playlist-card-body-collapsed');
    collapsedState[playlistId] = isCollapsed;

    chevron.classList.toggle('is-collapsed', isCollapsed);
    if (card) card.classList.toggle('is-collapsed', isCollapsed);
    if (header) header.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
}

/**
 * Update download progress for a specific task
 * Called by Python backend via pywebview.api.update_progress
 */
window.updateDownloadProgress = function(taskId, progress, status = '下載中', message = '', filePath = '', format = '') {
    const tid = Number(taskId);
    if (!Number.isFinite(tid)) return;
    
    let taskIndex = downloadQueue.findIndex(task => task.id === tid);
    if (taskIndex === -1) {
        taskIndex = downloadQueue.findIndex(task => String(task.id) === String(taskId));
        if (taskIndex === -1) {
            console.warn(`Task ID ${taskId} not found in queue`);
            return;
        }
    }
    
    const task = downloadQueue[taskIndex];
    const oldStatus = task.status;
    
    // 如果任務已完成，不應被非完成狀態覆蓋（避免重試或延遲事件回溯）
    if (oldStatus === '已完成' && status !== '已完成') {
        return;
    }
    if (oldStatus === '已取消' && status !== '已取消') {
        return;
    }
    
    // 進度數值處理（單調遞增）
    const incomingProgress = Number(progress);
    const safeIncomingProgress = Number.isFinite(incomingProgress) ? incomingProgress : 0;
    const currentProgress = Number.isFinite(Number(task.progress)) ? Number(task.progress) : 0;
    const isCompleted = (status === '已完成');
    const mergedProgress = isCompleted ? 100 : Math.max(currentProgress, safeIncomingProgress);

    task.progress = mergedProgress;
    task.status = status;
    if (message) task.eta = message;
    if (filePath) task.filePath = filePath;
    updateQueueSummary();

    const s = typeof status === 'string' && status.trim() ? status.trim() : '等待中';
    let statusKey = 'waiting';
    if (isCompleted) statusKey = 'completed';
    else if (s === '已暫停') statusKey = 'paused';
    else if (s === '已取消') statusKey = 'cancelled';
    else if (s.startsWith('等待')) statusKey = 'waiting';
    else if (s.startsWith('下載中') || s.includes('合併中') || s.includes('轉碼中')) statusKey = 'downloading';
    else statusKey = 'failed';

    // 尋找 DOM 中對應此任務的元素
    const itemDiv = document.querySelector(`[data-task-id="${task.id}"]`);
    if (itemDiv) {
        const progressBar = itemDiv.querySelector('.progress-bar');
        const progressText = itemDiv.querySelector('.progress-text');
        const progressPct = itemDiv.querySelector('.queue-progress-pct');
        const openFolderBtn = itemDiv.querySelector('[data-control="open-folder"]');

        itemDiv.classList.remove(
            'status-completed',
            'status-downloading',
            'status-waiting',
            'status-paused',
            'status-failed',
            'status-cancelled',
            'completed'
        );
        itemDiv.classList.add(`status-${statusKey}`);
        if (isCompleted) itemDiv.classList.add('completed');

        if (progressBar) {
            progressBar.style.width = `${mergedProgress}%`;
        }
        if (progressPct) {
            progressPct.textContent = `${mergedProgress.toFixed(1)}%`;
        }
        if (progressText) {
            if (isCompleted) {
                progressText.innerHTML = `<span class="queue-status-pill is-completed"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg><span>已完成</span></span>`;
            } else {
                progressText.innerHTML = `<span class="queue-status-pill is-${statusKey}"><span class="queue-status-dot" aria-hidden="true"></span><span>${escapeHtml(s)}</span></span>`;
            }
        }
        if (openFolderBtn) {
            openFolderBtn.disabled = !isCompleted;
            openFolderBtn.style.opacity = '';
            openFolderBtn.style.cursor = '';
        }
        const toggleBtn = itemDiv.querySelector('[data-control="toggle"]');
        const cancelBtn = itemDiv.querySelector('[data-control="cancel"]');
        const retryBtn = itemDiv.querySelector('[data-control="retry"]');
        const canControl = ['downloading', 'waiting', 'paused'].includes(statusKey);
        const isPaused = statusKey === 'paused';
        if (toggleBtn) {
            toggleBtn.hidden = !canControl;
            toggleBtn.title = isPaused ? '繼續下載' : '暫停下載';
            toggleBtn.setAttribute('aria-label', toggleBtn.title);
            toggleBtn.setAttribute('onclick', `${isPaused ? 'resumeDownload' : 'pauseDownload'}(${task.id})`);
            toggleBtn.innerHTML = isPaused
                ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m8 5 11 7-11 7z"/></svg>'
                : '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>';
        }
        if (cancelBtn) cancelBtn.hidden = !canControl;
        if (retryBtn) retryBtn.hidden = statusKey !== 'cancelled';

        // 若屬於播放清單，同步更新該播放清單卡片的總體進度條及狀態
        if (task.playlistGroupId) {
            const playlistTasks = downloadQueue.filter(t => String(t.playlistGroupId) === String(task.playlistGroupId));
            const completedCount = playlistTasks.filter(t => t.status === '已完成').length;
            const totalProgress = playlistTasks.length
                ? (playlistTasks.reduce((s, t) => s + (Number(t.progress) || 0), 0) / playlistTasks.length)
                : 0;
            const allDone = playlistTasks.length > 0 && completedCount === playlistTasks.length;
            const hasAnyDone = completedCount > 0;

            const cardId = 'playlist-card-' + task.playlistGroupId;
            const cardEl = document.querySelector(`[data-playlist-id="${task.playlistGroupId}"]`) || document.getElementById(cardId);
            if (cardEl) {
                cardEl.classList.toggle('completed', allDone);
                cardEl.classList.toggle('status-completed', allDone);
                const plFolderBtn = cardEl.querySelector('.queue-playlist-card-header .queue-item-action-btn');
                if (plFolderBtn) {
                    plFolderBtn.disabled = !hasAnyDone;
                    plFolderBtn.style.opacity = '';
                    plFolderBtn.style.cursor = '';
                }
            }

            const countEl = document.getElementById(cardId + '-count');
            if (countEl) {
                countEl.textContent = `已完成 ${completedCount} / ${playlistTasks.length}`;
            }

            const totalWrap = document.getElementById(cardId + '-total');
            if (totalWrap) {
                const totalBar = totalWrap.querySelector('.progress-bar');
                const totalPct = totalWrap.querySelector('.queue-playlist-total-pct');
                if (totalBar) totalBar.style.width = `${totalProgress}%`;
                if (totalPct) totalPct.textContent = `${totalProgress.toFixed(1)}%`;
            }
        }
    } else {
        // 如果目前不在佇列頁，或者 DOM 尚未建立，觸發防抖渲染
        scheduleRenderQueue();
    }
};

function runQueueTaskAction(taskId, actionName) {
    const backend = (typeof __getBackendApi === 'function')
        ? __getBackendApi()
        : (window.api || (window.pywebview && window.pywebview.api));
    if (!backend || typeof backend[actionName] !== 'function') {
        if (typeof showModal === 'function') showModal('錯誤', '下載控制功能目前無法使用。');
        return;
    }
    Promise.resolve(backend[actionName](String(taskId))).then(result => {
        if (typeof result === 'string' && (result.includes('失敗') || result.includes('找不到'))) {
            if (typeof showModal === 'function') showModal('錯誤', result);
        }
    }).catch(error => {
        console.error(`下載任務 ${taskId} 控制失敗:`, error);
        if (typeof showModal === 'function') showModal('錯誤', `控制下載任務失敗：${error}`);
    });
}

function pauseDownload(taskId) {
    runQueueTaskAction(taskId, 'pause_download');
}

function resumeDownload(taskId) {
    runQueueTaskAction(taskId, 'resume_download');
}

function cancelDownload(taskId) {
    runQueueTaskAction(taskId, 'cancel_download');
}

function retryCancelledDownload(taskId) {
    const taskIndex = downloadQueue.findIndex(task => String(task.id) === String(taskId));
    const cancelledTask = taskIndex >= 0 ? downloadQueue[taskIndex] : null;
    if (!cancelledTask || cancelledTask.status !== '已取消') {
        if (typeof showModal === 'function') showModal('錯誤', '找不到可重新下載的已取消任務。');
        return;
    }

    const backend = (typeof __getBackendApi === 'function')
        ? __getBackendApi()
        : (window.api || (window.pywebview && window.pywebview.api));
    if (!backend || typeof backend.add_to_queue !== 'function') {
        if (typeof showModal === 'function') showModal('錯誤', '重新下載功能目前無法使用。');
        return;
    }

    const retryTask = {
        ...cancelledTask,
        id: nextTaskId++,
        retryOf: cancelledTask.id,
        status: '等待中',
        progress: 0,
        filePath: '',
        eta: ''
    };
    downloadQueue[taskIndex] = retryTask;
    renderQueue();

    const restoreCancelledTask = () => {
        const retryIndex = downloadQueue.findIndex(task => String(task.id) === String(retryTask.id));
        if (retryIndex !== -1) downloadQueue[retryIndex] = cancelledTask;
        renderQueue();
    };
    const showStartError = error => {
        restoreCancelledTask();
        console.error(`重新下載任務 ${taskId} 失敗:`, error);
        if (typeof showModal === 'function') {
            showModal('錯誤', `重新下載失敗：${error && error.message ? error.message : error}`);
        }
    };

    let enqueueResult;
    try {
        enqueueResult = backend.add_to_queue(JSON.stringify(retryTask));
    } catch (error) {
        showStartError(error);
        return;
    }

    Promise.resolve(enqueueResult).then(result => {
        if (typeof result === 'string' && result.startsWith('FILE_EXISTS:')) {
            const existingFile = result.substring('FILE_EXISTS:'.length);
            const fileName = existingFile.split(/[/\\]/).pop();
            if (typeof showConfirmModal !== 'function') {
                backend.confirm_redownload(retryTask.id, false).catch(error => {
                    console.error(`取消重新下載任務 ${retryTask.id} 失敗:`, error);
                });
                restoreCancelledTask();
                return;
            }

            window._pendingTaskId = retryTask.id;
            showConfirmModal(
                '檔案已存在',
                '下載資料夾中已存在同名檔案：<br><strong>' +
                    (typeof escapeHtml === 'function' ? escapeHtml(fileName) : fileName) +
                    '</strong><br><br>是否要刪除舊檔案並重新下載？',
                () => {
                    delete window._pendingTaskId;
                    Promise.resolve(backend.confirm_redownload(retryTask.id, true))
                        .then(confirmResult => {
                            if (typeof confirmResult === 'string' &&
                                (confirmResult.includes('失敗') || confirmResult.includes('找不到'))) {
                                showStartError(confirmResult);
                                return;
                            }
                            delete retryTask.retryOf;
                            renderQueue();
                        })
                        .catch(showStartError);
                },
                restoreCancelledTask
            );
            return;
        }

        if (typeof result === 'string' &&
            (result.includes('失敗') || result.includes('錯誤') || result.includes('缺少'))) {
            showStartError(result);
            return;
        }
        delete retryTask.retryOf;
        renderQueue();
    }).catch(showStartError);
}

/**
 * Open downloaded file location
 * Backend returns immediately, actual opening runs in background to avoid blocking UI
 */
function openFileLocation(taskId) {
    console.log("[DBG-Frontend] Open folder button clicked taskId=" + taskId);
    if (window.api && window.api.log_from_js) {
        try { window.api.log_from_js("info", "[DBG-Frontend] Open folder button clicked taskId=" + taskId); } catch (e) {}
    }
    const task = downloadQueue.find(t => t.id === taskId);
    if (!task) {
        if (typeof showModal === 'function') showModal("錯誤", "找不到指定的下載任務。");
        return;
    }
    const btn = document.querySelector(`[data-task-id="${taskId}"] [data-control="open-folder"]`);
    if (btn) {
        btn.disabled = true;
        btn.style.opacity = '0.5';
        setTimeout(function() {
            btn.disabled = false;
            btn.style.opacity = '1';
        }, 1500);
    }
    if (!window.api) {
        if (typeof showModal === 'function') showModal("錯誤", "API 未初始化");
        return;
    }
    window.api.open_file_location_by_task(taskId)
        .then(function(result) {
            if (result && (result.includes("失敗") || result.includes("錯誤"))) {
                if (typeof showModal === 'function') showModal("錯誤", result);
            }
        })
        .catch(function(error) {
            console.error("Error opening file location:", error);
            if (typeof showModal === 'function') showModal("錯誤", "無法開啟檔案位置。");
        });
}

/**
 * Open playlist file location
 */
function openPlaylistFileLocation(playlistGroupId) {
    const targetTask = downloadQueue.find(t => String(t.playlistGroupId) === String(playlistGroupId) && t.status === '已完成');
    if (!targetTask) {
        if (typeof showModal === 'function') showModal("錯誤", "此播放清單尚未有可開啟資料夾的已完成影片。");
        return;
    }
    openFileLocation(targetTask.id);
}
