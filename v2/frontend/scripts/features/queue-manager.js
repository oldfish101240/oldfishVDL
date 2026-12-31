/**
 * Queue Manager Module
 * Handles download queue rendering and management
 */

// Queue render debounce timer
let queueRenderTimer = null;
// Collapse state for playlist cards
const collapsedState = {};

function getQueueStatusCounts(tasks) {
    const counts = { downloading: 0, waiting: 0, failed: 0, completed: 0 };
    (tasks || []).forEach(task => {
        const status = typeof task.status === 'string' ? task.status : '';
        if (status === '已完成') {
            counts.completed++;
        } else if (status === '等待中') {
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
    const failedSummary = document.getElementById('queue-summary-failed');
    const completedSummary = document.getElementById('queue-summary-completed');
    if (downloadingSummary) downloadingSummary.textContent = `下載中 ${counts.downloading}`;
    if (waitingSummary) waitingSummary.textContent = `等待中 ${counts.waiting}`;
    if (failedSummary) failedSummary.textContent = `失敗 ${counts.failed}`;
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

    function renderThumbnailContent(thumbnail) {
        const isRemoteThumbnail = /^https?:\/\//i.test(thumbnail);
        const isCachedThumbnail = /^\.\.\/runtime\/thumb_cache\/[a-f0-9]{32}\.jpg$/i.test(thumbnail);
        if (thumbnail && (isRemoteThumbnail || isCachedThumbnail)) {
            return `<img src="${esc(thumbnail)}" alt="縮圖" referrerpolicy="no-referrer" onerror="console.warn('[佇列縮圖] 載入失敗:', this.src); this.parentElement.innerHTML='<div class=\\'queue-item-thumbnail-text\\'>找不到縮圖</div>'">`;
        }
        return `<div class="queue-item-thumbnail-text">找不到縮圖</div>`;
    }

    function renderOneTask(task, isNested) {
        const displayUrl = task.url.length > 50 ? task.url.substring(0, 47) + '...' : task.url;
        const thumbnailContent = renderThumbnailContent(task.thumbnail);
        const isCompleted = task.status === '已完成';
        const progressContent = isCompleted
            ? `<div class="progress-bar-container"><div class="progress-bar" style="width: 100%;"></div></div><div class="progress-text"><span class="completed-badge">下載完成</span> (${task.progress.toFixed(1)}%)</div>`
            : `<div class="progress-bar-container"><div class="progress-bar" style="width: ${task.progress}%;"></div></div><div class="progress-text">${esc(task.status)} (${task.progress.toFixed(1)}%)</div>`;
        const itemClass = isNested ? 'queue-playlist-video-item' : 'queue-item';
        const thumbClass = isNested ? 'queue-playlist-video-thumb' : 'queue-item-thumbnail';
        return `
            <div class="${thumbClass}">${thumbnailContent}</div>
            <div class="queue-item-info">
                <div class="queue-item-title">${esc(task.title)}</div>
                <div class="queue-item-meta">${esc(task.uploader)} · ${esc(task.duration)} · ${esc(task.quality)} · ${esc(task.format).toUpperCase()}</div>
                <div class="queue-item-url">
                    <a href="${esc(task.url)}" class="queue-item-link" data-url="${esc(task.url)}" title="${esc(task.url)}">${esc(displayUrl)}</a>
                </div>
                ${progressContent}
            </div>
            <div class="queue-item-actions">
                <button class="queue-item-action-btn" onclick="openFileLocation(${task.id})" ${isCompleted ? '' : 'disabled'}>
                    <img src="assets/folder.png" alt="開啟檔案位置">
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

    groups.forEach((group, groupIndex) => {
        if (group.single) {
            const task = group.single;
            const itemDiv = document.createElement('div');
            itemDiv.classList.add('queue-item');
            itemDiv.setAttribute('data-task-id', task.id);
            const isCompleted = task.status === '已完成';
            if (isCompleted) itemDiv.classList.add('completed');
            itemDiv.innerHTML = renderOneTask(task, false);
            queueList.appendChild(itemDiv);
            attachLinkHandler(itemDiv);
        } else {
            const cardId = 'playlist-card-' + group.id;
            const cardDiv = document.createElement('div');
            cardDiv.className = 'queue-playlist-card';
            cardDiv.setAttribute('data-playlist-id', group.id);
            const allDone = group.tasks.every(t => t.status === '已完成');
            const hasCompletedTask = group.tasks.some(t => t.status === '已完成');
            if (allDone) cardDiv.classList.add('completed');
            const totalProgress = group.tasks.length ? (group.tasks.reduce((s, t) => s + (t.progress || 0), 0) / group.tasks.length) : 0;
            const playlistUrl = group.url || group.tasks[0]?.playlistUrl || '';
            const playlistUploader = group.uploader || group.tasks[0]?.playlistUploader || '未知作者';
            const playlistThumb = group.thumbnail || group.tasks[0]?.playlistThumbnail || group.tasks[0]?.thumbnail || '';
            const playlistDisplayUrl = playlistUrl.length > 50 ? playlistUrl.substring(0, 47) + '...' : playlistUrl;
            const playlistThumbContent = renderThumbnailContent(playlistThumb);
            cardDiv.innerHTML = `
                <div class="queue-playlist-card-header" onclick="togglePlaylistCard('${cardId}')" role="button" tabindex="0" aria-expanded="true">
                    <div class="queue-playlist-card-header-main">
                        <div class="queue-item-thumbnail">${playlistThumbContent}</div>
                        <div class="queue-item-info">
                            <div class="queue-item-title">${esc(group.title)}</div>
                            <div class="queue-item-meta">${esc(playlistUploader)} · ${group.tasks.length} 部影片</div>
                            ${playlistUrl ? `<div class="queue-item-url"><a href="${esc(playlistUrl)}" class="queue-item-link" data-url="${esc(playlistUrl)}" title="${esc(playlistUrl)}">${esc(playlistDisplayUrl)}</a></div>` : ''}
                        </div>
                        <div class="queue-item-actions">
                            <button class="queue-item-action-btn" onclick="event.stopPropagation(); openPlaylistFileLocation('${group.id}')" ${hasCompletedTask ? '' : 'disabled'}>
                                <img src="assets/folder.png" alt="開啟檔案位置">
                            </button>
                        </div>
                        <span class="queue-playlist-card-chevron" id="${cardId}-chevron" style="transform: rotate(0deg);">▲</span>
                    </div>
                    <div class="queue-playlist-card-total-progress" id="${cardId}-total">
                        <span class="queue-playlist-badge">播放清單</span>
                        <div class="queue-playlist-total-bar-wrap">
                            <div class="progress-bar-container">
                                <div class="progress-bar" style="width: ${totalProgress}%;"></div>
                            </div>
                        </div>
                        <span class="queue-playlist-total-pct">${totalProgress.toFixed(1)}%</span>
                    </div>
                </div>
                <div class="queue-playlist-card-body" id="${cardId}-body">
                    ${group.tasks.map(t => {
                        const isCompleted = t.status === '已完成';
                        return `<div class="queue-playlist-video-item ${isCompleted ? 'completed' : ''}" data-task-id="${t.id}">${renderOneTask(t, true)}</div>`;
                    }).join('')}
                </div>
            `;
            queueList.appendChild(cardDiv);
            const headerMainEl = cardDiv.querySelector('.queue-playlist-card-header-main');
            if (headerMainEl) attachLinkHandler(headerMainEl);
            const bodyEl = cardDiv.querySelector('.queue-playlist-card-body');
            const chevronEl = cardDiv.querySelector('.queue-playlist-card-chevron');
            if (bodyEl) {
                bodyEl.querySelectorAll('.queue-playlist-video-item').forEach((row) => {
                    attachLinkHandler(row);
                });
            }
            // Restore collapse state
            if (collapsedState[group.id]) {
                bodyEl.classList.add('queue-playlist-card-body-collapsed');
                if (chevronEl) chevronEl.textContent = '▶';
            }
        }

        if (groupIndex < groups.length - 1) {
            const separatorDiv = document.createElement('div');
            separatorDiv.classList.add('queue-separator');
            queueList.appendChild(separatorDiv);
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
    
    // Extract playlist ID from cardId
    const playlistId = cardId.replace('playlist-card-', '');
    const isCollapsed = body.classList.toggle('queue-playlist-card-body-collapsed');
    collapsedState[playlistId] = isCollapsed;
    
    // Expand: arrow up; Collapse: arrow down with rotation animation
    chevron.textContent = '▲';
    chevron.style.transform = isCollapsed ? 'rotate(180deg)' : 'rotate(0deg)';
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

    // 尋找 DOM 中對應此任務的元素
    const itemDiv = document.querySelector(`[data-task-id="${task.id}"]`);
    if (itemDiv) {
        const progressBar = itemDiv.querySelector('.progress-bar');
        const progressText = itemDiv.querySelector('.progress-text');
        const openFolderBtn = itemDiv.querySelector('.queue-item-action-btn');

        if (progressBar) {
            progressBar.style.width = `${mergedProgress}%`;
        }

        if (isCompleted) {
            itemDiv.classList.add('completed');
            if (progressText) {
                progressText.innerHTML = '<span class="completed-badge">下載完成</span> (100.0%)';
            }
            if (openFolderBtn) {
                openFolderBtn.disabled = false;
                openFolderBtn.style.opacity = '1';
                openFolderBtn.style.cursor = 'pointer';
            }
        } else {
            itemDiv.classList.remove('completed');
            if (progressText) {
                const pct = mergedProgress.toFixed(1);
                progressText.textContent = `${status} (${pct}%)`;
            }
            if (openFolderBtn) {
                openFolderBtn.disabled = true;
                openFolderBtn.style.opacity = '0.5';
                openFolderBtn.style.cursor = 'not-allowed';
            }
        }

        // 若屬於播放清單，同步更新該播放清單卡片的總體進度條及狀態
        if (task.playlistGroupId) {
            const playlistTasks = downloadQueue.filter(t => String(t.playlistGroupId) === String(task.playlistGroupId));
            const totalProgress = playlistTasks.length
                ? (playlistTasks.reduce((s, t) => s + (Number(t.progress) || 0), 0) / playlistTasks.length)
                : 0;
            const allDone = playlistTasks.length > 0 && playlistTasks.every(t => t.status === '已完成');
            const hasAnyDone = playlistTasks.some(t => t.status === '已完成');

            const cardId = 'playlist-card-' + task.playlistGroupId;
            const cardEl = document.querySelector(`[data-playlist-id="${task.playlistGroupId}"]`) || document.getElementById(cardId);
            if (cardEl) {
                if (allDone) {
                    cardEl.classList.add('completed');
                } else {
                    cardEl.classList.remove('completed');
                }
                const plFolderBtn = cardEl.querySelector('.queue-playlist-card-header .queue-item-action-btn');
                if (plFolderBtn) {
                    plFolderBtn.disabled = !hasAnyDone;
                    plFolderBtn.style.opacity = hasAnyDone ? '1' : '0.5';
                    plFolderBtn.style.cursor = hasAnyDone ? 'pointer' : 'not-allowed';
                }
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
    const btn = document.querySelector(`[data-task-id="${taskId}"] .queue-item-action-btn`);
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
