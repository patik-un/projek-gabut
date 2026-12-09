import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


class InstanceLockTest(unittest.TestCase):
    def test_duplicate_backend_startup_reports_conflict_without_traceback(self):
        from instance_lock import acquire_instance_lock

        with tempfile.TemporaryDirectory() as folder, acquire_instance_lock(folder):
            env = os.environ.copy()
            env.pop("EVENT_BOOTH_PARENT_PID", None)
            env["EVENT_BOOTH_BACKEND_DATA_DIR"] = folder
            result = subprocess.run(
                [sys.executable, str(Path(__file__).with_name("main.py"))],
                env=env,
                capture_output=True,
                text=True,
                timeout=15,
            )

        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertEqual(result.stderr.strip(), "Backend sudah berjalan untuk folder data ini")

    def test_second_instance_is_rejected_and_lock_released_after_close(self):
        from instance_lock import acquire_instance_lock
        with tempfile.TemporaryDirectory() as folder:
            first = acquire_instance_lock(folder)
            with self.assertRaises(RuntimeError):
                acquire_instance_lock(folder)
            first.close()
            acquire_instance_lock(folder).close()
