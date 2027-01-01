"""下載進度終端輸出的測試。"""

import io
import os
import sys
import unittest
from contextlib import redirect_stdout

APP_DIR = os.path.join(os.path.dirname(__file__), '..', 'app')
sys.path.insert(0, os.path.abspath(APP_DIR))

from scripts.utils import logger


class ProgressConsoleTests(unittest.TestCase):
    def test_updates_reuse_one_line_and_finish_once(self):
        output = io.StringIO()
        original_level = logger.get_log_level()
        logger.set_log_level(logger.LogLevel.INFO)
        try:
            with redirect_stdout(output):
                logger.progress_console('Downloading 100% - Remaining 1 minute')
                logger.progress_console('Done')
                logger.end_progress_line()
                logger.end_progress_line()
        finally:
            logger.set_log_level(original_level)

        previous_message = 'Downloading 100% - Remaining 1 minute'
        expected = (
            f'\r{previous_message}\rDone'
            + (' ' * (len(previous_message) - len('Done')))
            + '\n'
        )
        self.assertEqual(output.getvalue(), expected)


if __name__ == '__main__':
    unittest.main()
