/**
 * Main Application Logic
 * Handles page navigation, settings, and core application functionality
 */

// Page cache for dynamic content loading
const pageCache = {};
const modalPageLoadPromises = {};
let activePageName = null;
let pageTransitionId = 0;

function getCanonicalPageName(pageName) {
    return (pageName === 'home' || pageName === 'queue') ? 'queue' : pageName;
}

function isQueueWorkspacePage(pageName) {
    return getCanonicalPageName(pageName) === 'queue';
}

/**
 * Load page content from external HTML file
 */
async function loadPageContent(pageName) {
    const pageContent = document.getElementById('page-content');
    
    // Return cached content if available
    if (pageCache[pageName]) {
        return pageCache[pageName];
    }
    
    // Load page content from file
    try {
        const response = await fetch(`pages/${pageName}.html`);
        if (!response.ok) throw new Error(`Failed to load ${pageName}`);
        const html = await response.text();
        pageCache[pageName] = html;
        return html;
    } catch (error) {
        console.error('Error loading page:', error);
        return `<div style="padding: 40px; text-align: center; color: var(--of-text-muted);">載入失敗</div>`;
    }
}

/**
 * Show a specific page with animation
 */
async function showPage(pageName) {
    const pageContent = document.getElementById('page-content');
    if (!pageContent || (activePageName === pageName && pageContent.children.length)) return;
    if (pageName === 'settings') {
        await openSettingsModal();
        return;
    }
    if (pageName === 'about') {
        await openAboutModal();
        return;
    }

    const previousPageName = activePageName;
    if (previousPageName &&
        isQueueWorkspacePage(previousPageName) &&
        isQueueWorkspacePage(pageName) &&
        pageContent.children.length) {
        activePageName = pageName;
        if (typeof renderQueue === 'function') renderQueue();
        const queueBottom = document.querySelector('.queue-bottom');
        if (queueBottom) queueBottom.classList.add('visible');
        return;
    }
    activePageName = pageName;
    const canonicalPageName = getCanonicalPageName(pageName);
    const transitionId = ++pageTransitionId;

    // Fade out current content
    pageContent.classList.add('fade-out');
    
    // Wait for fade-out animation
    await new Promise(resolve => setTimeout(resolve, 80));
    if (transitionId !== pageTransitionId) return;
    
    // Load new page content
    const html = await loadPageContent(canonicalPageName);
    if (transitionId !== pageTransitionId) return;
    pageContent.innerHTML = html;
    
    // Fade in new content
    pageContent.classList.remove('fade-out');
    pageContent.classList.add('fade-in');
    
    // Remove fade-in class after animation
    setTimeout(() => {
        pageContent.classList.remove('fade-in');
    }, 80);

    // Page-specific initialization
    if (canonicalPageName === 'queue') {
        if (typeof renderQueue === 'function') renderQueue();
        // Show queue page bottom bar animation
        setTimeout(() => {
            const queueBottom = document.querySelector('.queue-bottom');
            if (queueBottom) queueBottom.classList.add('visible');
        }, 20);
    }

    // Bind page-specific events
    if (typeof bindPageEvents === 'function') bindPageEvents(pageName);

    // Reinitialize dev command hints (since page content is dynamically loaded)
    requestAnimationFrame(() => {
        try { 
            if (typeof initDevCommandInputHints === 'function') initDevCommandInputHints(); 
        } catch (eDevReinit) { 
            console.warn('重新初始化 dev command hints 失敗:', eDevReinit); 
        }
    });
}

async function ensureModalPageContent(pageName, containerId) {
    const container = document.getElementById(containerId);
    if (!container) throw new Error(`Missing modal content container: ${containerId}`);
    if (container.dataset.pageLoaded === 'true') return container;

    if (!modalPageLoadPromises[pageName]) {
        modalPageLoadPromises[pageName] = loadPageContent(pageName).then(html => {
            container.innerHTML = html;
            container.dataset.pageLoaded = 'true';
            return container;
        }).catch(error => {
            delete modalPageLoadPromises[pageName];
            throw error;
        });
    }
    await modalPageLoadPromises[pageName];
    return container;
}

async function openSettingsModal() {
    const overlay = document.getElementById('settings-modal-bg');
    if (!overlay) return;
    openPopupOverlay(overlay);

    try {
        await ensureModalPageContent('settings', 'settings-modal-content');
        if (typeof loadSettings === 'function') loadSettings();
    } catch (error) {
        console.error('開啟設定失敗:', error);
        showModal('載入失敗', '設定頁面載入失敗，請稍後再試。');
    }
}

function closeSettingsModal() {
    closePopupOverlay(document.getElementById('settings-modal-bg'));
}

async function openAboutModal() {
    const overlay = document.getElementById('about-modal-bg');
    if (!overlay) return;
    openPopupOverlay(overlay);

    try {
        await ensureModalPageContent('about', 'about-modal-content');
        const version = document.getElementById('about-version');
        if (version) version.textContent = window.__APP_VERSION || '未知';

        const link = document.getElementById('about-github');
        if (link) {
            link.onclick = function(event) {
                event.preventDefault();
                try {
                    window.api.open_external_link('https://github.com/oldfish101240/oldfish-Video-Downloader');
                } catch (error) {
                    console.error('無法開啟外部連結:', error);
                    window.open('https://github.com/oldfish101240/oldfish-Video-Downloader', '_blank');
                }
            };
        }
    } catch (error) {
        console.error('開啟關於頁面失敗:', error);
        showModal('載入失敗', '關於頁面載入失敗，請稍後再試。');
    }
}

function closeAboutModal() {
    closePopupOverlay(document.getElementById('about-modal-bg'));
}

/**
 * Load settings from backend
 */
function loadSettings() {
    if (window.pywebview && window.pywebview.api) {
        window.pywebview.api.load_settings()
            .then(settings => {
                console.log('設定已載入:', settings);
                // Update UI
                const notificationCheckbox = document.getElementById('enable-notifications');
                if (notificationCheckbox) {
                    notificationCheckbox.checked = settings.enableNotifications !== false;
                }
                
                const resolutionCheckbox = document.getElementById('add-resolution-to-filename');
                if (resolutionCheckbox) {
                    resolutionCheckbox.checked = settings.addResolutionToFilename === true;
                }

                const maxConcInput = document.getElementById('max-concurrent-downloads');
                if (maxConcInput) {
                    let v = Number(settings.maxConcurrentDownloads || 3);
                    if (!isFinite(v)) v = 3;
                    v = Math.max(1, Math.min(10, Math.round(v)));
                    maxConcInput.value = String(v);
                }
                
                const downloadPathInput = document.getElementById('custom-download-path');
                if (downloadPathInput) {
                    downloadPathInput.value = settings.customDownloadPath || '';
                }

                if (typeof ThemeManager !== 'undefined') {
                    ThemeManager.loadThemeFromSettings(settings);
                    ThemeManager.initThemePickerEvents();
                }

                window.__ofDevCommandsEnabled = settings.enableDevCommands === true;
                window.__ofHideDevCommandEnableWarn = settings.hideDevCommandEnableWarning === true;
                const devCmdCheckbox = document.getElementById('enable-dev-commands');
                if (devCmdCheckbox) {
                    devCmdCheckbox.checked = settings.enableDevCommands === true;
                }
                
                // Add auto-save event listeners for settings
                setupAutoSaveListeners();
            })
            .catch(error => {
                console.error('載入設定失敗:', error);
            });
    }
}

async function validateCustomDownloadPath(path) {
    const customPath = (path || '').trim();
    if (!customPath || !window.pywebview?.api?.is_download_path_valid) return true;

    try {
        const exists = await window.pywebview.api.is_download_path_valid(customPath);
        if (!exists && typeof showModal === 'function') {
            showModal('下載路徑不存在', `指定的下載路徑目前不存在或不是資料夾：<br><strong>${escapeHtml(customPath)}</strong>`);
        }
        return exists;
    } catch (error) {
        console.error('檢查自訂下載路徑失敗：', error);
        return false;
    }
}

function checkSavedCustomDownloadPath() {
    const check = () => {
        const api = window.pywebview?.api;
        if (!api?.load_settings) return;
        api.load_settings()
            .then(settings => validateCustomDownloadPath(settings.customDownloadPath || ''))
            .catch(error => console.error('載入下載路徑設定失敗：', error));
    };

    if (window.pywebview?.api) check();
    else window.addEventListener('pywebviewready', check, { once: true });
}

/**
 * Setup auto-save event listeners for settings
 */
function setupAutoSaveListeners() {
    // Prevent duplicate event listeners
    if (window._listenersSetup) {
        return;
    }
    window._listenersSetup = true;
    
    // Add change listener for notification setting
    const notificationCheckbox = document.getElementById('enable-notifications');
    if (notificationCheckbox && !notificationCheckbox.hasAttribute('data-listener-added')) {
        notificationCheckbox.addEventListener('change', function() {
            console.log('通知設定已變更，自動儲存中...');
            if (typeof saveSettings === 'function') saveSettings(true); // Silent save
        });
        notificationCheckbox.setAttribute('data-listener-added', 'true');
    }

    // Add change listener for resolution setting
    const resolutionCheckbox = document.getElementById('add-resolution-to-filename');
    if (resolutionCheckbox && !resolutionCheckbox.hasAttribute('data-listener-added')) {
        resolutionCheckbox.addEventListener('change', function() {
            console.log('解析度設定已變更，自動儲存中...');
            if (typeof saveSettings === 'function') saveSettings(true);
        });
        resolutionCheckbox.setAttribute('data-listener-added', 'true');
    }

    // Add change listener for max concurrent downloads
    const maxConcInput = document.getElementById('max-concurrent-downloads');
    if (maxConcInput && !maxConcInput.hasAttribute('data-listener-added')) {
        maxConcInput.addEventListener('change', function() {
            let v = Number(this.value);
            if (!isFinite(v)) v = 3;
            v = Math.max(1, Math.min(10, Math.round(v)));
            this.value = String(v);
            console.log('最大並發下載數已變更，自動儲存中...');
            if (typeof saveSettings === 'function') saveSettings(true);
        });
        maxConcInput.setAttribute('data-listener-added', 'true');
    }

    // Add change listener for custom download path
    const downloadPathInput = document.getElementById('custom-download-path');
    if (downloadPathInput && !downloadPathInput.hasAttribute('data-listener-added')) {
        downloadPathInput.addEventListener('change', function() {
            console.log('自訂下載路徑已變更，自動儲存中...');
            validateCustomDownloadPath(this.value);
            if (typeof saveSettings === 'function') saveSettings(true);
        });
        downloadPathInput.setAttribute('data-listener-added', 'true');
    }

    // Add change listener for dev commands
    const devCmdCheckbox = document.getElementById('enable-dev-commands');
    if (devCmdCheckbox && !devCmdCheckbox.hasAttribute('data-listener-added')) {
        devCmdCheckbox.addEventListener('change', function() {
            if (this.checked && !window.__ofHideDevCommandEnableWarn) {
                if (typeof openDevCommandEnableWarningModal === 'function') {
                    openDevCommandEnableWarningModal();
                } else {
                    this.checked = false;
                }
            } else if (this.checked) {
                window.__ofDevCommandsEnabled = true;
                console.log('Dev Commands 已啟用，自動儲存中...');
                if (typeof saveSettings === 'function') saveSettings(true);
                try { 
                    if (typeof refreshAllDevCommandHints === 'function') refreshAllDevCommandHints(); 
                } catch (eDw) {}
            } else {
                window.__ofDevCommandsEnabled = false;
                console.log('Dev Commands 已停用，自動儲存中...');
                if (typeof saveSettings === 'function') saveSettings(true);
                try { 
                    if (typeof refreshAllDevCommandHints === 'function') refreshAllDevCommandHints(); 
                } catch (eDw) {}
            }
        });
        devCmdCheckbox.setAttribute('data-listener-added', 'true');
    }
}

/**
 * Save settings to backend
 */
function saveSettings(silent = false) {
    const settings = {
        enableNotifications: document.getElementById('enable-notifications')?.checked !== false,
        addResolutionToFilename: document.getElementById('add-resolution-to-filename')?.checked || false,
        maxConcurrentDownloads: Number(document.getElementById('max-concurrent-downloads')?.value) || 3,
        customDownloadPath: document.getElementById('custom-download-path')?.value || '',
        playlistNotificationMode: 'complete',
        enableDevCommands: window.__ofDevCommandsEnabled,
        hideDevCommandEnableWarning: window.__ofHideDevCommandEnableWarn
    };

    if (typeof ThemeManager !== 'undefined') {
        const themeSettings = ThemeManager.getThemeSettings();
        settings.themeMode = themeSettings.themeMode;
        settings.themeAccent = themeSettings.themeAccent;
    }

    if (window.pywebview && window.pywebview.api) {
        window.pywebview.api.save_settings(settings)
            .then(() => {
                if (!silent) {
                    console.log('設定已儲存');
                }
            })
            .catch(error => {
                console.error('儲存設定失敗:', error);
                if (!silent) {
                    if (typeof showModal === 'function') {
                        showModal('錯誤', '儲存設定失敗');
                    }
                }
            });
    }
}

/**
 * Reset all settings to defaults and persist to backend
 */
function resetSettings() {
    const defaults = {
        enableNotifications: true,
        addResolutionToFilename: false,
        maxConcurrentDownloads: 3,
        customDownloadPath: '',
        playlistNotificationMode: 'complete',
        enableDevCommands: false,
        hideDevCommandEnableWarning: false,
        themeMode: 'dark',
        themeAccent: 'green',
    };

    const applyDefaults = () => {
        const notificationCheckbox = document.getElementById('enable-notifications');
        if (notificationCheckbox) notificationCheckbox.checked = defaults.enableNotifications;

        const resolutionCheckbox = document.getElementById('add-resolution-to-filename');
        if (resolutionCheckbox) resolutionCheckbox.checked = defaults.addResolutionToFilename;

        const maxConcInput = document.getElementById('max-concurrent-downloads');
        if (maxConcInput) maxConcInput.value = String(defaults.maxConcurrentDownloads);

        const downloadPathInput = document.getElementById('custom-download-path');
        if (downloadPathInput) downloadPathInput.value = defaults.customDownloadPath;

        window.__ofDevCommandsEnabled = defaults.enableDevCommands;
        window.__ofHideDevCommandEnableWarn = defaults.hideDevCommandEnableWarning;

        if (typeof ThemeManager !== 'undefined' && typeof ThemeManager.loadThemeFromSettings === 'function') {
            ThemeManager.loadThemeFromSettings(defaults);
        }

        if (typeof saveSettings === 'function') {
            saveSettings(true);
        }

        if (typeof __ofShowToast === 'function') {
            __ofShowToast('已重設', '所有設定已還原為預設值');
        } else if (typeof showModal === 'function') {
            showModal('已重設', '所有設定已還原為預設值。');
        }
    };

    if (typeof showConfirmModal === 'function') {
        showConfirmModal(
            '重設為預設值',
            '確定要將所有設定還原為預設值嗎？',
            applyDefaults
        );
    } else {
        applyDefaults();
    }
}

window.resetSettings = resetSettings;

/**
 * Bind page-specific events
 */
function bindPageEvents(pageName) {
    if (isQueueWorkspacePage(pageName)) {
        const urlInput = document.getElementById('queue-video-url');
        if (urlInput) {
            urlInput.addEventListener('keypress', function(e) {
                if (e.key === 'Enter') {
                    if (typeof downloadVideoFromQueue === 'function') downloadVideoFromQueue();
                }
            });
        }
    }
}

/**
 * Handle queue input Enter key press
 */
function handleQueueInputKeyPress(event) {
    if (event.key === 'Enter') {
        if (typeof downloadVideoFromQueue === 'function') downloadVideoFromQueue();
    }
}

/**
 * Check critical functions on startup
 */
function checkCriticalFunctions() {
    const functions = ['showPage', 'renderQueue', 'showModal', 'showConfirmModal', 'closeConfirmModal'];
    const missing = [];
    functions.forEach(func => {
        if (typeof window[func] !== 'function') {
            missing.push(func);
            console.error('[函數檢查] 函數未定義:', func);
        } else {
            console.log('[函數檢查] 函數已定義:', func);
        }
    });
    if (missing.length > 0) {
        console.error('[函數檢查] 缺少以下函數:', missing.join(', '));
    }
}

// Run critical function check when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', checkCriticalFunctions);
} else {
    checkCriticalFunctions();
}

// The page-content container starts empty.  Render the selected home page once
// the static shell has been parsed, instead of waiting for the user to switch
// away and back.
function initializeInitialPage() {
    checkSavedCustomDownloadPath();
    showPage('home').catch(error => {
        console.error('初始主頁載入失敗:', error);
    }).finally(() => {
        const revealWhenReady = () => {
            const themeReady = typeof ThemeManager === 'undefined' || ThemeManager.isStartupReady();
            if (themeReady) {
                window.__ofInitialPageReady = true;
            } else {
                setTimeout(revealWhenReady, 25);
            }
        };
        // 等待初始頁面的淡入和設定檔主題套用完成，再顯示原生視窗內容。
        setTimeout(revealWhenReady, 100);
    });
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeInitialPage, { once: true });
} else {
    initializeInitialPage();
}
