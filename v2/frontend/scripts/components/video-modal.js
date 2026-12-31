/**
 * Video Modal Module
 * Handles video download modal, quality/format selection, and download confirmation
 */

// Custom select dropdown variables
let currentQuality = '';
let currentFormat = '';
let isQualitySelectOpen = false;
let isFormatSelectOpen = false;

/**
 * Show video detail modal
 */
function showVideoModal(url) {
    // Record current URL for download confirmation
    try { currentUrl = (url || '').trim(); } catch(e) { currentUrl = ''; }
    
    // Check if playlist URL
    if (url && (url.includes('list=') || url.includes('/playlist'))) {
        console.log('[前端] Detected playlist URL, showing playlist modal directly');
        if (typeof showPlaylistModal === 'function') showPlaylistModal(url);
        return;
    }
    
    const videoModalBg = document.getElementById('video-modal-bg');
    if (typeof openPopupOverlay === 'function') openPopupOverlay(videoModalBg);
    
    document.getElementById('video-modal-loading').style.display = '';
    document.getElementById('video-modal-content').style.display = 'none';
    
    // Use requestAnimationFrame to ensure style update before showing, avoiding sync blocking repaint
    requestAnimationFrame(() => {
        if (typeof showLoading === 'function') showLoading();
    });
    
    // Background fetch video info, frontend receives via callback to avoid blocking
    setTimeout(function(){
        window.__videoInfoCallback = function(info) {
            console.log('[前端] showVideoModal received info callback', info);
            // Check if playlist info
            if (info && info.is_playlist) {
                console.log('[前端] Detected playlist info, switching to playlist modal');
                if (typeof closeVideoModal === 'function') closeVideoModal();
                if (typeof showPlaylistModal === 'function') showPlaylistModal(url, info);
                return;
            }
            try { lastVideoInfo = info; } catch(e) {}

            // Quality options (sorted high to low)
            var qualityOptions = document.getElementById('quality-options');
            qualityOptions.innerHTML = '';
            var qualities = (info.qualities || []).slice();
            // Filter qualities below 360p
            qualities = qualities.filter(function(q) {
                function getValue(q) {
                    if (q.label.endsWith('K')) return parseInt(q.label) * 1000;
                    var m = q.label.match(/(\d+)p/);
                    return m ? parseInt(m[1]) : 0;
                }
                return getValue(q) >= 360;
            });
            qualities.sort(function(a, b) {
                // Parse number in label (e.g., 4K, 1080p, 720p, 480p, 360p)
                function getValue(q) {
                    if (q.label.endsWith('K')) return parseInt(q.label) * 1000;
                    var m = q.label.match(/(\d+)p/);
                    return m ? parseInt(m[1]) : 0;
                }
                return getValue(b) - getValue(a);
            });
            qualities.forEach(function(q) {
                var optionDiv = document.createElement('div');
                optionDiv.className = 'custom-select-option';
                optionDiv.textContent = q.label + (q.ratio ? ' ' + q.ratio : '');
                optionDiv.onclick = () => selectOption('quality-select', q.label, q.label + (q.ratio ? ' ' + q.ratio : ''));
                if (q.label === '1080p') {
                    optionDiv.classList.add('selected');
                    const qualitySelectText = document.querySelector('#quality-select .custom-select-text');
                    if (qualitySelectText) {
                        qualitySelectText.textContent = q.label + (q.ratio ? ' ' + q.ratio : '');
                    }
                    currentQuality = q.label;
                }
                qualityOptions.appendChild(optionDiv);
            });

            // Format options (mp4 and mp3 priority)
            var formatOptions = document.getElementById('format-options');
            formatOptions.innerHTML = '';
            var formats = (info.formats || []).slice();
            formats.sort(function(a, b) {
                var priority = {"影片+音訊": 3, "影片": 2, "音訊": 1};
                var pa = priority[a.desc] || 0;
                var pb = priority[b.desc] || 0;
                if (pa !== pb) return pb - pa;
                return a.value.localeCompare(b.value);
            });
            formats.forEach(function(f) {
                var optionDiv = document.createElement('div');
                optionDiv.className = 'custom-select-option';
                optionDiv.textContent = f.label + (f.desc ? ' (' + f.desc + ')' : '');
                optionDiv.onclick = () => selectOption('format-select', f.value, f.label + (f.desc ? ' (' + f.desc + ')' : ''));
                if (f.value === 'mp4') {
                    optionDiv.classList.add('selected');
                    const formatSelectText = document.querySelector('#format-select .custom-select-text');
                    if (formatSelectText) {
                        formatSelectText.textContent = f.label + (f.desc ? ' (' + f.desc + ')' : '');
                    }
                    currentFormat = f.value;
                }
                formatOptions.appendChild(optionDiv);
            });

            // Set defaults
            if (!currentQuality && qualities.length > 0) {
                currentQuality = qualities[0].label;
                const qualitySelectText = document.querySelector('#quality-select .custom-select-text');
                if (qualitySelectText) {
                    qualitySelectText.textContent = qualities[0].label + (qualities[0].ratio ? ' ' + qualities[0].ratio : '');
                }
            }
            if (!currentFormat && formats.length > 0) {
                currentFormat = formats[0].value;
                const formatSelectText = document.querySelector('#format-select .custom-select-text');
                if (formatSelectText) {
                    formatSelectText.textContent = formats[0].label + (formats[0].desc ? ' (' + formats[0].desc + ')' : '');
                }
            }

            // Thumbnail handling: if info.thumb doesn't exist or load fails, show text
            const thumbElement = document.getElementById('video-modal-thumb');
            if (info.thumb) {
                thumbElement.src = info.thumb;
                thumbElement.style.display = '';
                thumbElement.alt = "影片縮圖";
                const existingNoThumbText = thumbElement.parentNode.querySelector('.video-modal-thumb-text');
                if (existingNoThumbText) { existingNoThumbText.remove(); }
            } else {
                thumbElement.src = '';
                thumbElement.style.display = 'none';
                let noThumbText = thumbElement.parentNode.querySelector('.video-modal-thumb-text');
                if (!noThumbText) {
                    noThumbText = document.createElement('div');
                    noThumbText.classList.add('video-modal-thumb-text');
                    noThumbText.innerText = "找不到縮圖";
                    noThumbText.style.width = '100%';
                    noThumbText.style.height = '100%';
                    noThumbText.style.display = 'flex';
                    noThumbText.style.alignItems = 'center';
                    noThumbText.style.justifyContent = 'center';
                    noThumbText.style.backgroundColor = 'var(--of-bg-elevated)';
                    noThumbText.style.borderRadius = '8px';
                    noThumbText.style.color = 'var(--of-text-muted)';
                    noThumbText.style.fontSize = '12px';
                    noThumbText.style.textAlign = 'center';
                    noThumbText.style.lineHeight = '1.2';
                    noThumbText.style.padding = '5px';
                    thumbElement.parentNode.insertBefore(noThumbText, thumbElement.nextSibling);
                }
            }

            document.getElementById('video-modal-title').innerText = info.title || '';
            const uploader = info.uploader || '未知上傳者';
            const duration = info.duration || '未知時長';
            document.getElementById('video-modal-meta').innerText = `${uploader} · ${duration}`;
            document.getElementById('video-modal-loading').style.display = 'none';
            document.getElementById('video-modal-content').style.display = '';
            if (typeof hideLoading === 'function') hideLoading();
        };
        
        window.__videoInfoErrorCallback = function(error) {
            console.error('獲取影片資訊時出錯:', error);
            if (typeof showModal === 'function') showModal('錯誤', '找不到影片，請確認網址是否輸入正確');
            if (typeof closeVideoModal === 'function') closeVideoModal();
            if (typeof hideLoading === 'function') hideLoading();
        };
        
        const backend = (typeof __getBackendApi === 'function') ? __getBackendApi() : (window.api || (window.pywebview && window.pywebview.api));
        if (backend && backend.start_get_video_info) {
            backend.start_get_video_info(url);
        }
    }, 0);
}

/**
 * Confirm download
 */
function confirmDownload() {
    try {
        let url = (currentUrl || '').trim();
        if (!url) {
            const homeInput = document.getElementById('video-url');
            const queueInput = document.getElementById('queue-video-url');
            url = (homeInput && homeInput.value ? homeInput.value.trim() : '') ||
                  (queueInput && queueInput.value ? queueInput.value.trim() : '');
        }

        if (!url) {
            if (typeof showModal === 'function') showModal('錯誤', '沒有影片網址');
            return;
        }
        
        if (!currentQuality) {
            if (typeof showModal === 'function') showModal('錯誤', '請選擇畫質');
            return;
        }
        
        if (!currentFormat) {
            if (typeof showModal === 'function') showModal('錯誤', '請選擇格式');
            return;
        }

        const quality = currentQuality;
        const format = currentFormat;
        const info = lastVideoInfo;

        if (typeof closeVideoModal === 'function') {
            closeVideoModal();
        }

        const taskId = nextTaskId++;
        const task = {
            id: taskId,
            url: url,
            title: (info && info.title) ? info.title : '未知影片',
            uploader: (info && info.uploader) ? info.uploader : '未知上傳者',
            duration: (info && info.duration) ? info.duration : '未知時長',
            quality: quality,
            format: format,
            thumbnail: (info && info.thumb) ? info.thumb : '',
            status: '等待中',
            progress: 0,
            filePath: '',
            eta: ''
        };

        downloadQueue.unshift(task);

        // 清空輸入框
        try {
            const homeInput = document.getElementById('video-url');
            if (homeInput) homeInput.value = '';
        } catch (_) {}
        try {
            const queueInput = document.getElementById('queue-video-url');
            if (queueInput) queueInput.value = '';
        } catch (_) {}
        currentUrl = '';

        // 立即切換至佇列頁面（若已在佇列頁則直接重繪）
        if (typeof activePageName !== 'undefined' &&
            typeof isQueueWorkspacePage === 'function' &&
            isQueueWorkspacePage(activePageName)) {
            if (typeof renderQueue === 'function') renderQueue();
        } else if (typeof showPage === 'function') {
            showPage('queue');
        } else if (typeof renderQueue === 'function') {
            renderQueue();
        }

        // 通知後端開始下載
        const backend = (typeof __getBackendApi === 'function') ? __getBackendApi() : (window.api || (window.pywebview && window.pywebview.api));
        if (backend) {
            if (typeof backend.start_download === 'function') {
                backend.start_download(taskId, url, quality, format)
                    .then(result => {
                        console.log(`[confirmDownload] 任務 ${taskId} 啟動結果:`, result);
                        if (result && result.startsWith('FILE_EXISTS:')) {
                            const existingFile = result.substring('FILE_EXISTS:'.length);
                            const fileName = existingFile.split(/[/\\]/).pop();
                            window._pendingTaskId = taskId;
                            if (typeof showConfirmModal === 'function') {
                                showConfirmModal(
                                    '檔案已存在',
                                    '下載資料夾中已存在同名檔案：<br><strong>' + (typeof escapeHtml === 'function' ? escapeHtml(fileName) : fileName) + '</strong><br><br>是否要刪除舊檔案並重新下載？',
                                    () => {
                                        delete window._pendingTaskId;
                                        const b2 = (typeof __getBackendApi === 'function') ? __getBackendApi() : (window.api || (window.pywebview && window.pywebview.api));
                                        if (b2 && typeof b2.confirm_redownload === 'function') {
                                            b2.confirm_redownload(taskId, true)
                                                .then(r => console.log(`[confirm_redownload] 任務 ${taskId} 確認結果:`, r))
                                                .catch(err => console.error(`[confirm_redownload] 任務 ${taskId} 失敗:`, err));
                                        }
                                    }
                                );
                            }
                        }
                    })
                    .catch(error => {
                        console.error(`[confirmDownload] 任務 ${taskId} 啟動失敗:`, error);
                        if (typeof showModal === 'function') showModal('錯誤', '啟動下載任務時發生錯誤：' + error);
                    });
            } else if (typeof backend.add_to_queue === 'function') {
                backend.add_to_queue(JSON.stringify(task))
                    .then(result => console.log(`[confirmDownload] 任務 ${taskId} 加入佇列結果:`, result))
                    .catch(error => console.error(`[confirmDownload] 任務 ${taskId} 加入佇列失敗:`, error));
            }
        }
    } catch (e) {
        console.error('[confirmDownload] 執行出錯:', e);
        if (typeof showModal === 'function') showModal('錯誤', '下載確認時發生錯誤：' + e.message);
    }
}

/**
 * Download video from queue page
 */
function downloadVideoFromQueue() {
    const urlInput = document.getElementById('queue-video-url');
    const url = urlInput.value.trim();
    
    if (!url) {
        if (typeof showModal === 'function') showModal('錯誤', '請輸入影片網址');
        return;
    }

    if (typeof tryHandleDevCommand === 'function' && tryHandleDevCommand(url, urlInput)) {
        return;
    }

    // Consistent with home page: show loading overlay first, then open video/playlist info modal
    requestAnimationFrame(() => {
        if (typeof showLoading === 'function') showLoading();
    });
    
    try { currentUrl = (url || '').trim(); } catch(e) { currentUrl = ''; }
    showVideoModal(url);
    
    // Clear input
    urlInput.value = '';
}

/**
 * Download video from home page
 */
function downloadVideo() {
    var url = document.getElementById('video-url').value;
    const hint = document.getElementById('download-workspace-hint');
    const setHint = (text, type) => {
        if (!hint) return;
        hint.textContent = text;
        hint.classList.toggle('is-error', type === 'error');
        hint.classList.toggle('is-ready', type === 'ready');
    };
    if (!url.trim()) {
        setHint('請先貼上影片網址', 'error');
        if (typeof showModal === 'function') showModal("提醒", "請輸入影片網址！");
        return;
    }
    
    const homeInput = document.getElementById('video-url');
    if (typeof tryHandleDevCommand === 'function' && tryHandleDevCommand(url.trim(), homeInput)) {
        return;
    }
    
    if (!isYoutubeUrl(url)) {
        setHint('網址格式不正確，請貼上 YouTube 影片或播放清單網址', 'error');
        if (typeof showModal === 'function') showModal("網址格式錯誤", "</div><div style='text-align:left;'><br>正確格式範例：<br>https://www.youtube.com/watch?v=xxxx<br>https://youtu.be/xxxx</div>");
        return;
    }

    setHint('正在取得影片資訊...', 'ready');
    
    // Immediately show loading to avoid previous layer blocking render
    requestAnimationFrame(() => {
        if (typeof showLoading === 'function') showLoading();
    });
    
    try { currentUrl = (url || '').trim(); } catch(e) { currentUrl = ''; }
    showVideoModal(url);
}
