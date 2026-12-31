"""Focused tests for playlist queue batching and notifications."""

import json
import os
import sys
import threading
import unittest
from types import SimpleNamespace

APP_DIR = os.path.join(os.path.dirname(__file__), '..', 'app')
sys.path.insert(0, os.path.abspath(APP_DIR))

from scripts.core.api import Api


class PlaylistBatchingTests(unittest.TestCase):
    def test_batch_registers_all_playlist_tasks_before_starting_workers(self):
        state = SimpleNamespace(
            _lock=threading.Lock(),
            playlist_titles={},
            playlist_notified=set(),
            task_playlist_groups={},
        )
        observed_groups = []

        class FakeExecutor:
            def submit(self, target, *args):
                observed_groups.append(dict(state.task_playlist_groups))
                return None

        state._playlist_start_executor = FakeExecutor()

        payload = {
            'playlistTitle': 'Test playlist',
            'playlistGroupId': 'group-1',
            'videos': [
                {'id': 1, 'url': 'https://example.test/1'},
                {'id': 2, 'url': 'https://example.test/2'},
            ],
        }

        Api.start_batch_download(state, json.dumps(payload))

        expected = {'1': 'group-1', '2': 'group-1'}
        self.assertEqual(len(observed_groups), 2)
        self.assertEqual(observed_groups, [expected, expected])

    def test_playlist_completion_notification_waits_for_all_successes(self):
        state, notifications = self._notification_state()

        Api._notify_download_complete_safely(state, 1, 'url-1')
        self.assertEqual(notifications, [])

        Api._notify_download_complete_safely(state, 2, 'url-2')
        self.assertEqual(len(notifications), 1)
        self.assertEqual(notifications[0], ('播放清單下載完成', '"Test playlist"已下載完成'))
        self.assertFalse(any(call[0] == 'window.__ofShowToast' for call in state.js_calls))
        self.assertEqual(state.playlist_notified, {'group-1'})

    def test_failed_playlist_task_prevents_completion_notification(self):
        state, notifications = self._notification_state()

        Api._notify_download_complete_safely(state, 1, 'url-1', error='failed')
        Api._notify_download_complete_safely(state, 2, 'url-2')

        self.assertEqual(notifications, [])

    @staticmethod
    def _notification_state():
        notifications = []
        js_calls = []

        class Dispatcher:
            def flush(self, task_id):
                pass

        class SettingsManager:
            def load_settings(self):
                return {
                    'enableNotifications': True,
                    'playlistNotificationMode': 'each',
                }

        state = SimpleNamespace(
            _progress_dispatcher=Dispatcher(),
            _lock=threading.Lock(),
            completed_tasks=set(),
            failed_tasks=set(),
            task_download_paths={},
            task_formats={},
            _last_progress_percent={},
            task_playlist_groups={'1': 'group-1', '2': 'group-1'},
            playlist_notified=set(),
            playlist_titles={'group-1': 'Test playlist'},
            downloading_urls=set(),
            settings_manager=SettingsManager(),
            _safe_eval_js=lambda *args: js_calls.append(args),
            _process_pending_tasks_for_url=lambda url: None,
            _send_notification=lambda *args: notifications.append(args),
        )
        state.js_calls = js_calls
        return state, notifications


if __name__ == '__main__':
    unittest.main()
