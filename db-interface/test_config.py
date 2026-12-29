"""Exercise startup in a separate process without connecting to MySQL."""
import os
from pathlib import Path
import subprocess
import sys
import unittest


class ConfigTest(unittest.TestCase):
    def test_missing_environment(self):
        env = {key: value for key, value in os.environ.items() if not key.startswith("MYSQL_")}
        env["MYSQL_PASSWORD"] = "test-only-value"
        result = subprocess.run(
            [sys.executable, "-c", "import app", "debug"],
            cwd=Path(__file__).parent,
            env=env,
            capture_output=True,
            text=True,
            timeout=30,
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("MYSQL_HOST", result.stderr)
        self.assertIn("MYSQL_LABELER_QUALITY_COLUMN", result.stderr)
        self.assertIn(".env", result.stderr)
        self.assertNotIn("MYSQL_PASSWORD", result.stderr)
        self.assertNotIn("test-only-value", result.stderr)
        self.assertNotIn("Traceback", result.stderr)
