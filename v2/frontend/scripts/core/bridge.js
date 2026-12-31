/**
 * Qt WebChannel Bridge Module
 * Initializes QWebChannel, exposes window.api / window.pywebview.api,
 * and registers global video info callbacks from the Python backend.
 */
(function () {
    function initChannel() {
        if (typeof QWebChannel === 'undefined' || !window.qt || !qt.webChannelTransport) {
            setTimeout(initChannel, 50);
            return;
        }

        new QWebChannel(qt.webChannelTransport, function (channel) {
            window.api = channel.objects.api;
            window.pywebview = { api: window.api };

            window.__videoInfoCallback = null;
            window.__videoInfoErrorCallback = null;

            window.__onVideoInfo = function (info) {
                if (typeof window.__videoInfoCallback === 'function') {
                    try {
                        window.__videoInfoCallback(info);
                    } catch (e) {
                        console.error('[前端] 專用回調執行出錯:', e);
                    }
                } else if (info && info.is_playlist) {
                    console.warn('[前端] 檢測到播放清單資訊，但沒有專用回調');
                }
            };

            window.__onVideoInfoError = function (error) {
                console.error('[前端] __onVideoInfoError 被調用:', error);
                if (typeof window.__videoInfoErrorCallback === 'function') {
                    try {
                        window.__videoInfoErrorCallback(error);
                    } catch (e) {
                        console.error('[前端] 錯誤回調執行出錯:', e);
                    }
                }
            };

            if (typeof ThemeManager !== 'undefined' && typeof ThemeManager.loadThemeFromApi === 'function') {
                ThemeManager.loadThemeFromApi();
            }
        });
    }

    initChannel();
})();
