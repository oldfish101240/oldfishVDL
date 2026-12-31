#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
播放清單重複偵測與本地下載紀錄模組
以檔名、檔案詳細資料（副檔名、畫質/位元率、大小）與本地下載紀錄（video_id / URL）
多方比對，不讀取或雜湊影片內容。
"""

import json
import os
import re
import threading
import time
from urllib.parse import parse_qs, urlencode, urlparse, urlunparse

VIDEO_EXTS = {'mp4', 'mkv', 'webm', 'flv', 'avi', 'mov'}
AUDIO_EXTS = {'mp3', 'aac', 'flac', 'wav', 'm4a', 'ogg', 'opus'}
_ILLEGAL_CHARS_RE = re.compile(r'[<>:"/\\|?*]')
_TRAILING_RES_RE = re.compile(r'[_\-\s]*(\d{3,4})p$', re.IGNORECASE)
_TRAILING_BR_RE = re.compile(r'[_\-\s]*(\d{2,4})kbps$', re.IGNORECASE)
_TRAILING_COPY_RE = re.compile(r'\s*\(\d+\)$')
_NON_ALNUM_CJK_RE = re.compile(r'[^0-9a-zA-Z\u4e00-\u9fff]+')


def media_category(fmt):
    """將副檔名或類型字串歸類為 'audio' 或 'video'。"""
    val = str(fmt or '').strip().lower().lstrip('.')
    if val in AUDIO_EXTS or val in ('audio', '音訊'):
        return 'audio'
    return 'video'


def media_label(cat):
    """取得媒體類型中文標籤。"""
    return '音訊' if cat == 'audio' else '影片'


def normalize_ext(fmt):
    """規範化副檔名（小寫、不含點）。"""
    val = str(fmt or '').strip().lower().lstrip('.')
    if val in VIDEO_EXTS or val in AUDIO_EXTS:
        return val
    return 'mp3' if val in ('audio', '音訊') else 'mp4'


def normalize_quality_number(quality, cat='video'):
    """從畫質或位元率字串抽出純數字（例如 '1080p' -> '1080', '320kbps' -> '320'）。"""
    m = re.search(r'(\d+)', str(quality or ''))
    if m:
        return m.group(1)
    return '320' if cat == 'audio' else '1080'


def format_quality_display(quality, cat='video'):
    """統一格式化畫質顯示文字。"""
    raw = str(quality or '').strip()
    if not raw:
        return ''
    num = normalize_quality_number(raw, cat)
    if cat == 'audio':
        return f'{num}kbps'
    return f'{num}p'


def sanitize_filename_title(title):
    """套用與下載器一致的標題字元過濾。"""
    cleaned = _ILLEGAL_CHARS_RE.sub('', str(title or '')).strip()
    return cleaned if cleaned else '無標題影片'


def normalize_stem_exact(stem_text):
    """用於精準同名比對的檔名主體正規化（移除尾端畫質/碼率/(2)後綴與符號差異，不做模糊前綴比對）。"""
    s = str(stem_text or '').strip()
    # 移除常見的重複副本後綴，例如 " (2)"
    s = _TRAILING_COPY_RE.sub('', s)
    s = _TRAILING_RES_RE.sub('', s)
    s = _TRAILING_BR_RE.sub('', s)
    s = _NON_ALNUM_CJK_RE.sub('', s).lower()
    return s


def extract_video_id(url):
    """從常見影音網址擷取影片 ID（無網路請求）。"""
    raw = str(url or '').strip()
    if not raw:
        return ''
    try:
        parsed = urlparse(raw)
        host = (parsed.netloc or '').lower()
        path = parsed.path or ''
        qs = parse_qs(parsed.query or '')

        if 'youtu.be' in host:
            vid = path.strip('/').split('/')[0]
            return vid if vid else ''
        if 'youtube.com' in host or 'music.youtube.com' in host:
            if qs.get('v'):
                return qs['v'][0]
            parts = [p for p in path.split('/') if p]
            for marker in ('shorts', 'embed', 'live', 'v'):
                if marker in parts:
                    idx = parts.index(marker)
                    if idx + 1 < len(parts):
                        return parts[idx + 1]
        if 'bilibili.com' in host:
            m = re.search(r'(BV[0-9A-Za-z]+)', path)
            if m:
                return m.group(1)
        if 'vimeo.com' in host:
            m = re.search(r'/(\d+)', path)
            if m:
                return f'vimeo:{m.group(1)}'
    except Exception:
        return ''
    return ''


def normalize_url_key(url):
    """正規化 URL 供歷史紀錄比對（忽略追蹤參數與 playlist list/index）。"""
    raw = str(url or '').strip()
    if not raw:
        return ''
    try:
        parsed = urlparse(raw)
        scheme = (parsed.scheme or 'https').lower()
        netloc = (parsed.netloc or '').lower()
        qs = parse_qs(parsed.query or '')
        if 'v' in qs and ('youtube.com' in netloc or 'youtu.be' in netloc):
            kept = [('v', qs['v'][0])]
            return urlunparse((scheme, 'www.youtube.com', '/watch', '', urlencode(kept), ''))
        drop_keys = {'list', 'index', 'start_radio', 'pp', 'si', 'feature', 'utm_source', 'utm_medium'}
        kept = sorted((k, v[0]) for k, v in qs.items() if k not in drop_keys and v)
        return urlunparse((scheme, netloc, parsed.path.rstrip('/'), '', urlencode(kept), ''))
    except Exception:
        return raw


def detect_quality_from_filename(filename, cat='video'):
    """從檔名後綴解析畫質或位元率（若未標註則回傳空字串）。"""
    stem = os.path.splitext(os.path.basename(str(filename or '')))[0]
    stem = _TRAILING_COPY_RE.sub('', stem)
    if cat == 'audio':
        m = re.search(r'_(\d{2,4})kbps$', stem, re.IGNORECASE)
        return f'{m.group(1)}kbps' if m else ''
    m = re.search(r'_(\d{3,4})p$', stem, re.IGNORECASE)
    return f'{m.group(1)}p' if m else ''


def format_file_size(num_bytes):
    """將位元組數格式化為易讀字串。"""
    try:
        size = float(num_bytes)
    except (TypeError, ValueError):
        return ''
    if size < 0:
        return ''
    if size < 1024:
        return f'{int(size)} B'
    for unit in ('KB', 'MB', 'GB', 'TB'):
        size /= 1024.0
        if size < 1024.0 or unit == 'TB':
            return f'{size:.1f} {unit}'
    return ''


class DownloadHistoryStore:
    """線程安全的本地下載紀錄 JSON 儲存區（僅記錄檔名與中繼資料）。"""

    def __init__(self, state_dir, filename='download_history.json'):
        self.state_dir = state_dir
        self.file_path = os.path.join(state_dir, filename)
        self._lock = threading.Lock()
        self._records = None

    def _load_unlocked(self):
        if self._records is not None:
            return self._records
        if not os.path.exists(self.file_path):
            self._records = []
            return self._records
        try:
            with open(self.file_path, 'r', encoding='utf-8') as f:
                data = json.load(f)
            self._records = data if isinstance(data, list) else []
        except Exception:
            self._records = []
        return self._records

    def _save_unlocked(self):
        try:
            os.makedirs(self.state_dir, exist_ok=True)
            tmp_path = self.file_path + '.tmp'
            with open(tmp_path, 'w', encoding='utf-8') as f:
                json.dump(self._records or [], f, ensure_ascii=False, indent=2)
            os.replace(tmp_path, self.file_path)
        except Exception:
            pass

    def record(self, *, url, file_path, format_type='', quality='', title='', playlist_title=''):
        """記錄一筆已完成的下載。"""
        if not file_path:
            return
        norm_path = os.path.normpath(os.path.abspath(file_path))
        ext = normalize_ext(os.path.splitext(norm_path)[1] or format_type)
        cat = media_category(ext or format_type)
        file_size = 0
        try:
            if os.path.isfile(norm_path):
                file_size = os.path.getsize(norm_path)
        except OSError:
            file_size = 0

        video_id = extract_video_id(url)
        url_key = normalize_url_key(url)
        entry = {
            'video_id': video_id,
            'url_key': url_key,
            'url': str(url or '').strip(),
            'title': str(title or '').strip(),
            'filename': os.path.basename(norm_path),
            'file_path': norm_path,
            'media_type': cat,
            'ext': ext,
            'quality': format_quality_display(quality, cat) or detect_quality_from_filename(norm_path, cat),
            'file_size': file_size,
            'playlist_title': str(playlist_title or '').strip(),
            'downloaded_at': int(time.time()),
        }

        with self._lock:
            records = self._load_unlocked()
            # 同一路徑覆蓋更新，避免重複累積
            records = [
                r for r in records
                if os.path.normcase(os.path.normpath(str(r.get('file_path', '')))) != os.path.normcase(norm_path)
            ]
            records.append(entry)
            # 避免歷史檔無限膨脹
            if len(records) > 5000:
                records = records[-5000:]
            self._records = records
            self._save_unlocked()

    def find_matches(self, *, url, cat, target_folder=None):
        """找出與指定 URL / video_id 與媒體類型相符、且檔案仍存在磁碟上的紀錄。"""
        video_id = extract_video_id(url)
        url_key = normalize_url_key(url)
        if not video_id and not url_key:
            return []

        folder_norm = os.path.normcase(os.path.normpath(os.path.abspath(target_folder))) if target_folder else ''

        with self._lock:
            records = list(self._load_unlocked())

        matches = []
        for rec in records:
            if rec.get('media_type') != cat:
                continue
            rec_vid = str(rec.get('video_id') or '')
            rec_url_key = str(rec.get('url_key') or '')
            matched = False
            if video_id and rec_vid and video_id == rec_vid:
                matched = True
            elif url_key and rec_url_key and url_key == rec_url_key:
                matched = True
            if not matched:
                continue

            rec_path = str(rec.get('file_path') or '')
            if not rec_path or not os.path.isfile(rec_path):
                continue

            in_target_folder = False
            if folder_norm:
                rec_dir = os.path.normcase(os.path.normpath(os.path.dirname(os.path.abspath(rec_path))))
                in_target_folder = (rec_dir == folder_norm)

            matches.append((0 if in_target_folder else 1, -int(rec.get('downloaded_at') or 0), rec, in_target_folder))

        matches.sort(key=lambda item: (item[0], item[1]))
        return [(item[2], item[3]) for item in matches]


def _scan_folder_files(folder_path):
    """掃描目標資料夾並建立檔名詳細資訊索引。"""
    files = []
    if not folder_path or not os.path.isdir(folder_path):
        return files
    try:
        for name in os.listdir(folder_path):
            full_path = os.path.join(folder_path, name)
            if not os.path.isfile(full_path):
                continue
            stem, ext = os.path.splitext(name)
            ext_clean = ext.lower().lstrip('.')
            if ext_clean not in VIDEO_EXTS and ext_clean not in AUDIO_EXTS:
                continue
            try:
                size = os.path.getsize(full_path)
            except OSError:
                size = 0
            files.append({
                'name': name,
                'stem': stem,
                'stem_norm': normalize_stem_exact(stem),
                'ext': ext_clean,
                'media_type': media_category(ext_clean),
                'path': os.path.normpath(full_path),
                'size': size,
            })
    except OSError:
        return []
    return files


def compute_next_copy_suffix(target_dir, title='', existing_file='', cat='video', ext='', quality='', add_resolution=False):
    """計算不撞名的副本後綴（例如 ' (2)'、' (3)'）。"""
    if not target_dir or not os.path.isdir(target_dir):
        return ' (2)'

    base_stem = ''
    if existing_file:
        raw_stem = os.path.splitext(os.path.basename(existing_file))[0]
        base_stem = _TRAILING_COPY_RE.sub('', raw_stem)
    if not base_stem:
        safe_title = sanitize_filename_title(title)
        qnum = normalize_quality_number(quality, cat)
        if add_resolution:
            suffix = f'_{qnum}kbps' if cat == 'audio' else f'_{qnum}p'
            base_stem = f'{safe_title}{suffix}'
        else:
            base_stem = safe_title

    ext_clean = normalize_ext(ext) if ext else ''
    existing_lower = set()
    try:
        for name in os.listdir(target_dir):
            existing_lower.add(name.lower())
    except OSError:
        return ' (2)'

    for n in range(2, 1000):
        copy_suffix = f' ({n})'
        candidate_stem = f'{base_stem}{copy_suffix}'.lower()
        if ext_clean:
            if f'{candidate_stem}.{ext_clean}' not in existing_lower:
                return copy_suffix
        else:
            collision = any(os.path.splitext(name)[0].lower() == candidate_stem for name in existing_lower)
            if not collision:
                return copy_suffix
    return f' ({int(time.time())})'


def inspect_playlist_duplicates(videos, playlist_folder, add_resolution=False, history_store=None):
    """多方比對播放清單影片是否已下載過（僅依檔名、檔案詳細資料與本地下載紀錄判定）。"""
    folder_exists = bool(playlist_folder and os.path.isdir(playlist_folder))
    folder_files = _scan_folder_files(playlist_folder) if folder_exists else []
    duplicates = []
    valid_count = 0

    for idx, video in enumerate(videos or []):
        if not isinstance(video, dict):
            continue
        url = str(video.get('url') or '').strip()
        if not url:
            continue
        valid_count += 1

        title = str(video.get('title') or '未知影片').strip()
        raw_format = str(video.get('format') or 'mp4').strip().lower()
        target_ext = normalize_ext(raw_format)
        target_cat = media_category(target_ext)
        target_quality = format_quality_display(video.get('quality') or '', target_cat)
        task_id = video.get('id')

        # 1. 先比對本地下載紀錄（依 video_id / URL + 媒體類型，確認檔案仍存在）
        history_rec = None
        history_in_folder = False
        if history_store is not None:
            hist_matches = history_store.find_matches(url=url, cat=target_cat, target_folder=playlist_folder)
            if hist_matches:
                history_rec, history_in_folder = hist_matches[0]

        # 2. 再比對目標資料夾內的檔名（精準正規化主體比對，移除舊版 startswith 模糊誤判）
        file_match = None
        safe_title = sanitize_filename_title(title)
        safe_title_norm = normalize_stem_exact(safe_title)
        qnum = normalize_quality_number(target_quality, target_cat)

        if folder_files:
            preferred_names = []
            if target_cat == 'audio':
                preferred_names.append(f'{safe_title}.{target_ext}'.lower())
                preferred_names.append(f'{safe_title}_{qnum}kbps.{target_ext}'.lower())
            elif add_resolution:
                preferred_names.append(f'{safe_title}_{qnum}p.{target_ext}'.lower())
                preferred_names.append(f'{safe_title}.{target_ext}'.lower())
            else:
                preferred_names.append(f'{safe_title}.{target_ext}'.lower())

            # 2a. 精準檔名完全命中（優先同副檔名）
            for pref in preferred_names:
                for f in folder_files:
                    if f['name'].lower() == pref:
                        file_match = f
                        break
                if file_match:
                    break

            # 2b. 同媒體類型、精準正規化標題主體完全相等（可捕捉不同畫質/副檔名/符號差異）
            if not file_match and safe_title_norm:
                same_ext_candidates = []
                other_ext_candidates = []
                for f in folder_files:
                    if f['media_type'] != target_cat:
                        continue
                    if f['stem_norm'] and f['stem_norm'] == safe_title_norm:
                        if f['ext'] == target_ext:
                            same_ext_candidates.append(f)
                        else:
                            other_ext_candidates.append(f)
                if same_ext_candidates:
                    file_match = same_ext_candidates[0]
                elif other_ext_candidates:
                    file_match = other_ext_candidates[0]

        if not history_rec and not file_match:
            continue

        # 彙整比對來源與檔案詳細資料
        reasons = []
        if history_rec and file_match:
            match_source = 'history+filename'
            reasons.append('下載紀錄吻合（同影片 ID）')
            reasons.append('播放清單資料夾已有同名檔')
        elif history_rec:
            match_source = 'history'
            reasons.append('下載紀錄吻合（同影片 ID）' if history_in_folder else '曾在其他資料夾下載過')
        else:
            match_source = 'filename'
            reasons.append('資料夾內已有同名檔案')

        chosen_path = file_match['path'] if file_match else history_rec['file_path']
        chosen_name = os.path.basename(chosen_path)
        chosen_ext = normalize_ext(file_match['ext'] if file_match else (history_rec.get('ext') or os.path.splitext(chosen_name)[1]))
        chosen_size = file_match['size'] if file_match else int(history_rec.get('file_size') or 0)
        if not chosen_size and os.path.isfile(chosen_path):
            try:
                chosen_size = os.path.getsize(chosen_path)
            except OSError:
                chosen_size = 0

        existing_quality = ''
        if file_match:
            existing_quality = detect_quality_from_filename(chosen_name, target_cat)
        if not existing_quality and history_rec:
            existing_quality = str(history_rec.get('quality') or '').strip()

        # 若無明確紀錄畫質但來自歷史檔名再試一次
        if not existing_quality:
            existing_quality = detect_quality_from_filename(chosen_name, target_cat)

        norm_existing_q = normalize_quality_number(existing_quality, target_cat) if existing_quality else ''
        norm_target_q = normalize_quality_number(target_quality, target_cat) if target_quality else ''
        quality_diff = bool(norm_existing_q and norm_target_q and norm_existing_q != norm_target_q)
        format_diff = bool(chosen_ext and target_ext and chosen_ext != target_ext)

        if quality_diff:
            reasons.append(f'畫質不同（已存在 {existing_quality} → 這次 {target_quality}）')
        if format_diff:
            reasons.append(f'格式不同（已存在 {chosen_ext.upper()} → 這次 {target_ext.upper()}）')

        duplicates.append({
            'index': video.get('index', idx),
            'id': task_id,
            'url': url,
            'title': title,
            'existingFile': chosen_path,
            'existingFileName': chosen_name,
            'existingDir': os.path.dirname(chosen_path),
            'inTargetFolder': bool(file_match or history_in_folder),
            'existingSize': chosen_size,
            'existingSizeText': format_file_size(chosen_size),
            'existingFormat': chosen_ext.upper(),
            'existingQuality': existing_quality or '未知畫質',
            'targetFormat': target_ext.upper(),
            'targetQuality': target_quality or '未知畫質',
            'mediaType': media_label(target_cat),
            'qualityDiff': quality_diff,
            'formatDiff': format_diff,
            'matchSource': match_source,
            'matchReasons': reasons,
            'filePath': chosen_path,  # 相容舊欄位
            'format': chosen_ext,
            'quality': existing_quality or target_quality,
        })

    duplicate_count = len(duplicates)
    new_count = max(0, valid_count - duplicate_count)
    return {
        'folderExists': folder_exists,
        'playlistFolder': playlist_folder or '',
        'totalCount': valid_count,
        'duplicateCount': duplicate_count,
        'newCount': new_count,
        'allDownloaded': valid_count > 0 and duplicate_count == valid_count,
        'duplicates': duplicates,
    }
