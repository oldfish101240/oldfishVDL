/**
 * Main Application Logic
 * Handles page navigation, settings, and core application functionality
 */

// Page cache for dynamic content loading
const pageCache = {};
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
    const previousPageName = activePageName;
    if (previousPageName &&
        isQueueWorkspacePage(previousPageName) &&
        isQueueWorkspacePage(pageName) &&
        pageContent.children.length) {
        activePageName = pageName;
        document.getElementById('nav-queue').classList.add('selected');
        if (typeof renderQueue === 'function') renderQueue();
        const queueBottom = document.querySelector('.queue-bottom');
        if (queueBottom) queueBottom.classList.add('visible');
        return;
    }
    activePageName = pageName;
    const canonicalPageName = getCanonicalPageName(pageName);
    const transitionId = ++pageTransitionId;
    // Update navigation selection state
    document.getElementById('nav-queue').classList.remove('selected');
    document.getElementById('nav-settings').classList.remove('selected');
    const navAbout = document.getElementById('nav-about');
    if (navAbout) navAbout.classList.remove('selected');

    // Set current page navigation as selected
    if (canonicalPageName === 'queue') {
        document.getElementById('nav-queue').classList.add('selected');
    } else if (pageName === 'settings') {
        document.getElementById('nav-settings').classList.add('selected');
    } else if (pageName === 'about') {
        const navA = document.getElementById('nav-about');
        if (navA) navA.classList.add('selected');
    }

    const mainEl = document.querySelector('.main');

    // Set scroll behavior
    if (mainEl) {
        if (pageName === 'settings') {
            mainEl.style.overflowY = 'auto';
        } else {
            mainEl.style.overflowY = 'hidden';
        }
    }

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
    } else if (pageName === 'settings') {
        if (typeof loadSettings === 'function') loadSettings();
        // Show settings page bottom bar animation
        setTimeout(() => {
            const settingsBottom = document.querySelector('.settings-fixed-bottom');
            if (settingsBottom) settingsBottom.classList.add('visible');
        }, 100);
    } else if (pageName === 'about') {
        // Inject version number and GitHub link
        try { document.getElementById('about-version').textContent = (window.__APP_VERSION || '未知'); } catch(e) {}
        try {
            var link = document.getElementById('about-github');
            if (link) {
                link.addEventListener('click', function(ev){
                    ev.preventDefault();
                    // Open with system default browser
                    try {
                        window.api.open_external_link('https://github.com/oldfish101240/oldfish-Video-Downloader');
                    } catch(e) {
                        console.error('無法開啟外部連結:', e);
                        // Fallback
                        try { window.open('https://github.com/oldfish101240/oldfish-Video-Downloader', '_blank'); } catch(_) {}
                    }
                });
            }
        } catch(e) {}
    }

    // Hide bottom bars that do not belong to the active page.  Previously this
    // also hid the queue/settings bar immediately after scheduling it to show.
    const queueBottom = document.querySelector('.queue-bottom');
    const settingsBottom = document.querySelector('.settings-fixed-bottom');
    if (canonicalPageName !== 'queue' && queueBottom) queueBottom.classList.remove('visible');
    if (pageName !== 'settings' && settingsBottom) settingsBottom.classList.remove('visible');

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

/**
 * Load settings from backend
 */
function loadSettings() {
    if (window.pywebview && window.pywebview.api) {
        window.pywebview.api.load_settings()
            .then(settings => {
                console.log('設定已載入:', settings);
                window.__ofNotificationsEnabled = settings.enableNotifications !== false;
                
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
            window.__ofNotificationsEnabled = !!this.checked;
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
        enableNotifications: window.__ofNotificationsEnabled,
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
