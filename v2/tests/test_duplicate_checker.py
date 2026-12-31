"""Focused tests for playlist duplicate detection and download history store."""

import os
import sys
import tempfile
import unittest

APP_DIR = os.path.join(os.path.dirname(__file__), '..', 'app')
sys.path.insert(0, os.path.abspath(APP_DIR))

from scripts.core.duplicate_checker import (
    DownloadHistoryStore,
    compute_next_copy_suffix,
    extract_video_id,
    inspect_playlist_duplicates,
)


class DuplicateCheckerTests(unittest.TestCase):
    def test_extract_video_id_variants(self):
        self.assertEqual(extract_video_id('https://www.youtube.com/watch?v=abc123XYZ&list=PL123'), 'abc123XYZ')
        self.assertEqual(extract_video_id('https://youtu.be/abc123XYZ?si=foo'), 'abc123XYZ')
        self.assertEqual(extract_video_id('https://www.youtube.com/shorts/shortID9'), 'shortID9')
        self.assertEqual(extract_video_id('https://www.bilibili.com/video/BV1xx411c7mD/'), 'BV1xx411c7mD')

    def test_exact_filename_match_avoids_prefix_false_positive(self):
        with tempfile.TemporaryDirectory() as tmp:
            existing = os.path.join(tmp, 'Demo Song_1080p.mp4')
            with open(existing, 'wb') as f:
                f.write(b'x' * 2048)

            videos = [
                {'id': 1, 'url': 'https://youtu.be/vid1', 'title': 'Demo Song', 'quality': '720p', 'format': 'mp4'},
                {'id': 2, 'url': 'https://youtu.be/vid2', 'title': 'Demo Song Extended', 'quality': '720p', 'format': 'mp4'},
                {'id': 3, 'url': 'https://youtu.be/vid1', 'title': 'Demo Song', 'quality': '320', 'format': 'mp3'},
            ]

            report = inspect_playlist_duplicates(videos, tmp, add_resolution=True)
            self.assertTrue(report['folderExists'])
            self.assertEqual(report['totalCount'], 3)
            self.assertEqual(report['duplicateCount'], 1)
            self.assertEqual(report['newCount'], 2)
            self.assertFalse(report['allDownloaded'])

            dup = report['duplicates'][0]
            self.assertEqual(dup['id'], 1)
            self.assertEqual(dup['matchSource'], 'filename')
            self.assertTrue(dup['qualityDiff'])
            self.assertEqual(dup['existingQuality'], '1080p')
            self.assertEqual(dup['targetQuality'], '720p')
            self.assertFalse(dup['formatDiff'])
            self.assertEqual(dup['existingSizeText'], '2.0 KB')

    def test_history_store_matches_renamed_file_and_detects_all_downloaded(self):
        with tempfile.TemporaryDirectory() as tmp:
            state_dir = os.path.join(tmp, 'state')
            dl_dir = os.path.join(tmp, 'playlist')
            os.makedirs(dl_dir, exist_ok=True)
            renamed_path = os.path.join(dl_dir, 'CustomRenamedFile.mkv')
            with open(renamed_path, 'wb') as f:
                f.write(b'data')

            store = DownloadHistoryStore(state_dir)
            store.record(
                url='https://www.youtube.com/watch?v=sameID01&list=PL99',
                file_path=renamed_path,
                format_type='mkv',
                quality='1080p',
                title='Original Title',
                playlist_title='Test',
            )

            videos = [
                {'id': 10, 'url': 'https://youtu.be/sameID01', 'title': 'Updated Title', 'quality': '720p', 'format': 'mp4'},
            ]
            report = inspect_playlist_duplicates(videos, dl_dir, add_resolution=False, history_store=store)
            self.assertEqual(report['duplicateCount'], 1)
            self.assertTrue(report['allDownloaded'])
            dup = report['duplicates'][0]
            self.assertEqual(dup['matchSource'], 'history')
            self.assertTrue(dup['qualityDiff'])
            self.assertTrue(dup['formatDiff'])
            self.assertEqual(dup['existingFormat'], 'MKV')
            self.assertEqual(dup['targetFormat'], 'MP4')

    def test_history_ignores_deleted_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            state_dir = os.path.join(tmp, 'state')
            dl_dir = os.path.join(tmp, 'playlist')
            os.makedirs(dl_dir, exist_ok=True)
            gone_path = os.path.join(dl_dir, 'Deleted.mp4')

            store = DownloadHistoryStore(state_dir)
            store.record(url='https://youtu.be/gone123', file_path=gone_path, format_type='mp4', quality='1080p')

            videos = [{'id': 1, 'url': 'https://youtu.be/gone123', 'title': 'Deleted', 'quality': '1080p', 'format': 'mp4'}]
            report = inspect_playlist_duplicates(videos, dl_dir, add_resolution=False, history_store=store)
            self.assertEqual(report['duplicateCount'], 0)

    def test_compute_next_copy_suffix(self):
        with tempfile.TemporaryDirectory() as tmp:
            for name in ('Track.mp4', 'Track (2).mp4', 'Track (3).mp4'):
                with open(os.path.join(tmp, name), 'wb') as f:
                    f.write(b'x')
            suffix = compute_next_copy_suffix(tmp, existing_file=os.path.join(tmp, 'Track.mp4'), ext='mp4')
            self.assertEqual(suffix, ' (4)')


if __name__ == '__main__':
    unittest.main()
