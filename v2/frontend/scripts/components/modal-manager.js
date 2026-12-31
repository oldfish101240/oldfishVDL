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

/**
 * Close the playlist duplicate modal
 */
function closePlaylistDuplicateModal() {
    const playlistDuplicateOverlay = document.getElementById('playlist-duplicate-modal-bg') || document.getElementById('playlist-duplicate-overlay');
    if (playlistDuplicateOverlay) closePopupOverlay(playlistDuplicateOverlay);
}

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
                } else {
                    closePopupOverlay(overlay);
                }
            }
        });
    });
    
    // Close modals on Escape key
    document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape') {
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
