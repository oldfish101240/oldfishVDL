/**
 * Modal Manager Module
 * Handles all modal/popup overlay interactions
 */

// 重用既有 overlay；取消尚未完成的關閉計時，避免快速開關時閃爍或錯誤隱藏。
const popupCloseTimers = new WeakMap();

/** Open a popup overlay with animation. */
function openPopupOverlay(overlay) {
    if (!overlay) return;
    const closeTimer = popupCloseTimers.get(overlay);
    if (closeTimer) clearTimeout(closeTimer);
    overlay.style.display = 'flex';
    requestAnimationFrame(() => {
        overlay.classList.add('show');
    });
}

/**
 * Close a popup overlay with animation
 */
function closePopupOverlay(overlay, onAfterClose = null) {
    if (!overlay) {
        if (typeof onAfterClose === 'function') onAfterClose();
        return;
    }
    overlay.classList.remove('show');
    const closeTimer = setTimeout(() => {
        if (!overlay.classList.contains('show')) overlay.style.display = 'none';
        popupCloseTimers.delete(overlay);
        if (typeof onAfterClose === 'function') onAfterClose();
    }, 100);
    popupCloseTimers.set(overlay, closeTimer);
}

/**
 * Show a simple modal with title and message
 */
function showModal(title, message, onConfirm = null) {
    const modalBg = document.getElementById('modal-bg');
    if (!modalBg) return;

    const modalTitle = document.getElementById('modal-title');
    const modalMsg = document.getElementById('modal-msg');
    const modalBtn = document.getElementById('modal-btn') || modalBg.querySelector('.modal-btn');

    if (modalTitle) modalTitle.textContent = title;
    if (modalMsg) modalMsg.innerHTML = message;

    if (modalBtn) {
        modalBtn.onclick = function() {
            closePopupOverlay(modalBg, () => {
                if (typeof onConfirm === 'function') onConfirm();
            });
        };
    }

    openPopupOverlay(modalBg);
}

/**
 * Cancel a pending duplicate-file download task if the user dismisses the confirm modal
 */
function cancelPendingDownloadTask() {
    if (!window._pendingTaskId) return;
    const taskId = window._pendingTaskId;
    delete window._pendingTaskId;

    if (typeof downloadQueue !== 'undefined' && Array.isArray(downloadQueue)) {
        const taskIndex = downloadQueue.findIndex(task => task.id === taskId);
        if (taskIndex !== -1) {
            downloadQueue.splice(taskIndex, 1);
            if (typeof renderQueue === 'function') renderQueue();
        } else {
            console.warn(`找不到任務 ${taskId}，可能已經被移除`);
        }
    }

    const backend = typeof __getBackendApi === 'function'
        ? __getBackendApi()
        : (window.api || (window.pywebview && window.pywebview.api));
    if (backend && typeof backend.confirm_redownload === 'function') {
        backend.confirm_redownload(taskId, false).catch(error => {
            console.error('取消下載時出錯:', error);
        });
    }
}

/**
 * Show a confirmation modal with confirm/cancel buttons
 */
function showConfirmModal(title, message, onConfirm, onCancel = null) {
    const modal = document.getElementById('confirm-modal-bg');
    if (!modal) return;

    const titleEl = document.getElementById('confirm-modal-title');
    const msgEl = document.getElementById('confirm-modal-msg');

    if (titleEl) titleEl.textContent = title;
    if (msgEl) msgEl.innerHTML = message;

    window._confirmCallback = typeof onConfirm === 'function' ? onConfirm : null;
    window._confirmCancelCallback = typeof onCancel === 'function' ? onCancel : null;

    openPopupOverlay(modal);
}

/**
 * Close the confirmation modal (and run cancel cleanup if dismissed without confirming)
 */
function closeConfirmModal(confirmed = false) {
    const modal = document.getElementById('confirm-modal-bg');
    if (!confirmed) {
        cancelPendingDownloadTask();
        if (typeof window._confirmCancelCallback === 'function') {
            window._confirmCancelCallback();
        }
    }
    closePopupOverlay(modal, () => {
        window._confirmCallback = null;
        window._confirmCancelCallback = null;
    });
}

/**
 * Confirm action from the confirmation modal
 */
function confirmAction() {
    const cb = window._confirmCallback;
    closeConfirmModal(true);
    if (typeof cb === 'function') {
        cb();
    }
}

window.showModal = showModal;
window.closeModal = closeModal;
window.showConfirmModal = showConfirmModal;
window.closeConfirmModal = closeConfirmModal;
window.confirmAction = confirmAction;

/**
 * Close the modal
 */
function closeModal() {
    const modalBg = document.getElementById('modal-bg');
    if (modalBg) closePopupOverlay(modalBg);
}

/**
 * Close the video modal
 */
function closeVideoModal() {
    const videoModalBg = document.getElementById('video-modal-bg');
    if (videoModalBg) closePopupOverlay(videoModalBg);
}

/**
 * Close the playlist modal
 */
function closePlaylistModal() {
    const playlistModalBg = document.getElementById('playlist-modal-bg');
    if (playlistModalBg) closePopupOverlay(playlistModalBg);
}

let _playlistDuplicateState = null;

function _escapeDupHtml(value) {
    if (typeof escapeHtml === 'function') return escapeHtml(String(value ?? ''));
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function _updatePlaylistDuplicateSummaryCount() {
    const countEl = document.getElementById('playlist-duplicate-count');
    if (!countEl || !_playlistDuplicateState) return;
    const actions = Object.values(_playlistDuplicateState.actions);
    const skipCount = actions.filter(a => a === 'skip').length;
    const overwriteCount = actions.filter(a => a === 'overwrite').length;
    const renameCount = actions.filter(a => a === 'rename').length;
    countEl.textContent = `跳過 ${skipCount} · 覆蓋 ${overwriteCount} · 另存 ${renameCount}`;
}

function _setAllPlaylistDuplicateActions(action) {
    if (!_playlistDuplicateState) return;
    _playlistDuplicateState.duplicates.forEach((dup, idx) => {
        const key = String(dup.id ?? dup.url ?? idx);
        _playlistDuplicateState.actions[key] = action;
    });
    const listEl = document.getElementById('playlist-duplicate-list');
    if (listEl) {
        listEl.querySelectorAll('.playlist-duplicate-row').forEach(row => {
            row.dataset.action = action;
            row.querySelectorAll('.playlist-dup-seg-btn').forEach(btn => {
                btn.classList.toggle('active', btn.dataset.value === action);
            });
        });
    }
    _updatePlaylistDuplicateSummaryCount();
}

/**
 * Open the redesigned playlist duplicate resolution modal.
 * callbacks: { onDecision(decision), onCancel() }
 * decision: { mode: 'skip' | 'overwrite' | 'rename' | 'custom', actions: { [taskId]: 'skip'|'overwrite'|'rename' } }
 */
function openPlaylistDuplicateModal(report, callbacks = {}) {
    const overlay = document.getElementById('playlist-duplicate-modal-bg');
    if (!overlay) return;

    const dialog = overlay.querySelector('.playlist-duplicate-dialog');
    const badgeEl = document.getElementById('playlist-duplicate-status-badge');
    const titleEl = document.getElementById('playlist-duplicate-title');
    const summaryEl = document.getElementById('playlist-duplicate-summary');
    const noteEl = document.getElementById('playlist-duplicate-note');
    const listPanel = document.getElementById('playlist-duplicate-list-panel');
    const listEl = document.getElementById('playlist-duplicate-list');
    const skipBtn = document.getElementById('playlist-duplicate-skip-btn');
    const overwriteBtn = document.getElementById('playlist-duplicate-overwrite-btn');
    const renameBtn = document.getElementById('playlist-duplicate-rename-btn');
    const customBtn = document.getElementById('playlist-duplicate-custom-btn');
    const applyBtn = document.getElementById('playlist-duplicate-apply-btn');

    const duplicates = Array.isArray(report?.duplicates) ? report.duplicates : [];
    const totalCount = Number(report?.totalCount ?? duplicates.length) || 0;
    const duplicateCount = Number(report?.duplicateCount ?? duplicates.length) || 0;
    const newCount = Number(report?.newCount ?? Math.max(0, totalCount - duplicateCount)) || 0;
    const allDownloaded = Boolean(report?.allDownloaded || (totalCount > 0 && duplicateCount === totalCount));
    const qualityDiffCount = duplicates.filter(d => d.qualityDiff).length;
    const formatDiffCount = duplicates.filter(d => d.formatDiff).length;

    const actions = {};
    duplicates.forEach((dup, idx) => {
        const key = String(dup.id ?? dup.url ?? idx);
        actions[key] = 'skip';
    });

    _playlistDuplicateState = {
        duplicates,
        actions,
        expanded: false,
        onDecision: typeof callbacks.onDecision === 'function' ? callbacks.onDecision : null,
        onCancel: typeof callbacks.onCancel === 'function' ? callbacks.onCancel : null,
    };

    if (dialog) dialog.classList.toggle('is-all-downloaded', allDownloaded);

    if (allDownloaded) {
        if (badgeEl) badgeEl.textContent = '全部已下載';
        if (titleEl) titleEl.textContent = '已選影片皆已下載過';
        if (summaryEl) {
            summaryEl.textContent = `這 ${totalCount} 部影片在本地資料夾或下載紀錄中都已經存在。請選擇要覆蓋、另存新檔、逐一決定，或取消返回。`;
        }
        if (skipBtn) skipBtn.hidden = true;
    } else {
        if (badgeEl) badgeEl.textContent = `部分已下載（${duplicateCount}/${totalCount}）`;
        if (titleEl) titleEl.textContent = '部分影片已經下載過';
        if (summaryEl) {
            summaryEl.textContent = `已選的 ${totalCount} 部影片中，有 ${duplicateCount} 部已下載過、${newCount} 部尚未下載。`;
        }
        if (skipBtn) {
            skipBtn.hidden = false;
            skipBtn.textContent = `只下載新影片 (${newCount})`;
        }
    }

    if (noteEl) {
        const notes = [];
        if (qualityDiffCount > 0) notes.push(`${qualityDiffCount} 部影片與已存在檔案的畫質不同`);
        if (formatDiffCount > 0) notes.push(`${formatDiffCount} 部影片與已存在檔案的格式不同`);
        if (notes.length > 0) {
            noteEl.textContent = `提醒：${notes.join('，')}。可點「逐一決定」查看每部檔案的詳細差異。`;
            noteEl.hidden = false;
        } else {
            noteEl.hidden = true;
        }
    }

    if (listEl) {
        listEl.innerHTML = duplicates.map((dup, idx) => {
            const key = String(dup.id ?? dup.url ?? idx);
            const title = _escapeDupHtml(dup.title || '無標題影片');
            const fileName = _escapeDupHtml(dup.existingFileName || '');
            const sizeText = _escapeDupHtml(dup.existingSizeText || '');
            const existingFmt = _escapeDupHtml(dup.existingFormat || '');
            const existingQ = _escapeDupHtml(dup.existingQuality || '');
            const targetFmt = _escapeDupHtml(dup.targetFormat || '');
            const targetQ = _escapeDupHtml(dup.targetQuality || '');

            const badges = [];
            if (dup.matchSource === 'history+filename') {
                badges.push('<span class="playlist-dup-badge is-source">下載紀錄 + 同名檔</span>');
            } else if (dup.matchSource === 'history') {
                badges.push(`<span class="playlist-dup-badge is-source">${dup.inTargetFolder ? '下載紀錄' : '其他資料夾紀錄'}</span>`);
            } else {
                badges.push('<span class="playlist-dup-badge is-source">同名檔案</span>');
            }
            if (dup.qualityDiff) {
                badges.push(`<span class="playlist-dup-badge is-warn">畫質不同：${existingQ} → ${targetQ}</span>`);
            }
            if (dup.formatDiff) {
                badges.push(`<span class="playlist-dup-badge is-warn">格式不同：${existingFmt} → ${targetFmt}</span>`);
            }

            const metaParts = [];
            if (fileName) metaParts.push(fileName);
            if (sizeText) metaParts.push(sizeText);
            if (!dup.qualityDiff && !dup.formatDiff && (existingFmt || existingQ)) {
                metaParts.push([existingFmt, existingQ].filter(Boolean).join(' · '));
            }

            return `
                <div class="playlist-duplicate-row" data-key="${_escapeDupHtml(key)}" data-action="skip">
                    <div class="playlist-duplicate-file">
                        <div class="playlist-duplicate-file-title" title="${title}">${title}</div>
                        <div class="playlist-duplicate-badges">${badges.join('')}</div>
                        <div class="playlist-duplicate-file-meta" title="${metaParts.join(' · ')}">${metaParts.join(' · ')}</div>
                    </div>
                    <div class="playlist-duplicate-seg" role="group" aria-label="處理方式">
                        <button type="button" class="playlist-dup-seg-btn active" data-value="skip">跳過</button>
                        <button type="button" class="playlist-dup-seg-btn" data-value="overwrite">覆蓋</button>
                        <button type="button" class="playlist-dup-seg-btn" data-value="rename">另存</button>
                    </div>
                </div>
            `;
        }).join('');

        listEl.querySelectorAll('.playlist-dup-seg-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const row = btn.closest('.playlist-duplicate-row');
                if (!row || !_playlistDuplicateState) return;
                const key = row.dataset.key;
                const val = btn.dataset.value;
                _playlistDuplicateState.actions[key] = val;
                row.dataset.action = val;
                row.querySelectorAll('.playlist-dup-seg-btn').forEach(b => {
                    b.classList.toggle('active', b === btn);
                });
                _updatePlaylistDuplicateSummaryCount();
            });
        });
    }

    const syncExpandedUI = () => {
        const expanded = Boolean(_playlistDuplicateState && _playlistDuplicateState.expanded);
        if (listPanel) listPanel.hidden = !expanded;
        if (customBtn) customBtn.textContent = expanded ? '收合清單' : '逐一決定';
        if (applyBtn) applyBtn.hidden = !expanded;
        if (overwriteBtn) overwriteBtn.hidden = expanded;
        if (renameBtn) renameBtn.hidden = expanded;
        if (skipBtn) skipBtn.hidden = expanded || allDownloaded;
    };

    const finishWithDecision = (mode) => {
        if (!_playlistDuplicateState) return;
        const onDecision = _playlistDuplicateState.onDecision;
        const chosenActions = { ..._playlistDuplicateState.actions };
        closePlaylistDuplicateModal(false);
        if (typeof onDecision === 'function') {
            onDecision({ mode, actions: chosenActions });
        }
    };

    if (skipBtn) skipBtn.onclick = () => finishWithDecision('skip');
    if (overwriteBtn) overwriteBtn.onclick = () => finishWithDecision('overwrite');
    if (renameBtn) renameBtn.onclick = () => finishWithDecision('rename');
    if (applyBtn) applyBtn.onclick = () => finishWithDecision('custom');
    if (customBtn) {
        customBtn.onclick = () => {
            if (!_playlistDuplicateState) return;
            _playlistDuplicateState.expanded = !_playlistDuplicateState.expanded;
            syncExpandedUI();
        };
    }

    const allSkipBtn = document.getElementById('playlist-dup-all-skip');
    const allOverwriteBtn = document.getElementById('playlist-dup-all-overwrite');
    const allRenameBtn = document.getElementById('playlist-dup-all-rename');
    if (allSkipBtn) allSkipBtn.onclick = () => _setAllPlaylistDuplicateActions('skip');
    if (allOverwriteBtn) allOverwriteBtn.onclick = () => _setAllPlaylistDuplicateActions('overwrite');
    if (allRenameBtn) allRenameBtn.onclick = () => _setAllPlaylistDuplicateActions('rename');

    syncExpandedUI();
    _updatePlaylistDuplicateSummaryCount();
    openPopupOverlay(overlay);
}

/**
 * Close the playlist duplicate modal
 */
function closePlaylistDuplicateModal(cancelled = true) {
    const playlistDuplicateOverlay = document.getElementById('playlist-duplicate-modal-bg') || document.getElementById('playlist-duplicate-overlay');
    const onCancel = cancelled && _playlistDuplicateState ? _playlistDuplicateState.onCancel : null;
    _playlistDuplicateState = null;
    if (playlistDuplicateOverlay) closePopupOverlay(playlistDuplicateOverlay);
    if (typeof onCancel === 'function') onCancel();
}

window.openPlaylistDuplicateModal = openPlaylistDuplicateModal;
window.closePlaylistDuplicateModal = closePlaylistDuplicateModal;

/**
 * Initialize modal close buttons
 */
function initModalCloseButtons() {
    // Video modal close button
    const videoModalClose = document.getElementById('video-modal-close');
    if (videoModalClose) {
        videoModalClose.onclick = closeVideoModal;
    }
    
    // Playlist modal close button
    const playlistModalClose = document.getElementById('playlist-modal-close');
    if (playlistModalClose) {
        playlistModalClose.onclick = closePlaylistModal;
    }
    
    // Modal close button
    const modalClose = document.getElementById('modal-close');
    if (modalClose) {
        modalClose.onclick = closeModal;
    }
    
    // Close modals on overlay click
    document.querySelectorAll('.app-modal-overlay').forEach(overlay => {
        overlay.addEventListener('click', function(e) {
            if (e.target === overlay) {
                if (overlay.id === 'confirm-modal-bg') {
                    closeConfirmModal();
                } else if (overlay.id === 'playlist-duplicate-modal-bg') {
                    closePlaylistDuplicateModal(true);
                } else {
                    closePopupOverlay(overlay);
                }
            }
        });
    });
    
    // Close modals on Escape key
    document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape') {
            const dupModal = document.getElementById('playlist-duplicate-modal-bg');
            if (dupModal && dupModal.classList.contains('show')) {
                closePlaylistDuplicateModal(true);
                return;
            }
            document.querySelectorAll('.app-modal-overlay.show').forEach(overlay => {
                if (overlay.id === 'confirm-modal-bg') {
                    closeConfirmModal();
                } else {
                    closePopupOverlay(overlay);
                }
            });
        }
    });
}

// Initialize modal close buttons when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initModalCloseButtons);
} else {
    initModalCloseButtons();
}
