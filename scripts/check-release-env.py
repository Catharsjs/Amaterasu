"""Regression checks for release credentials, using disposable synthetic .env files."""

import importlib.util
import os
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("release_env", Path(__file__).with_name("prepare-release-env.py"))
release_env = importlib.util.module_from_spec(spec)
spec.loader.exec_module(release_env)


class ReleaseEnvironmentTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory(prefix="amaterasu-release-test-")
        self.addCleanup(self.directory.cleanup)
        self.filename = Path(self.directory.name) / ".env"

    def test_missing_secrets_are_independent_and_other_values_unchanged(self):
        original = 'AUTH_SECRET=synthetic-preserved\nSMTP_FROM="Fixture <test@example.invalid>"\n'
        self.filename.write_text(original, encoding="utf-8")
        self.assertEqual(len(release_env.prepare(self.filename)), 2)
        result = self.filename.read_text(encoding="utf-8")
        self.assertTrue(result.startswith(original))
        values = [line.split("=", 1)[1] for line in result.splitlines() if line.startswith("BACKUP_")]
        self.assertEqual(len(values), 2)
        self.assertNotEqual(*values)
        for value in values:
            self.assertRegex(value, r"^[a-f0-9]{64}$")
        if os.name != "nt":
            self.assertEqual(self.filename.stat().st_mode & 0o777, 0o600)

    def test_repeat_preserves_existing_secrets(self):
        self.filename.write_text("AUTH_SECRET=synthetic\n", encoding="utf-8")
        release_env.prepare(self.filename)
        first = self.filename.read_bytes()
        self.assertEqual(release_env.prepare(self.filename), [])
        self.assertEqual(self.filename.read_bytes(), first)

    def test_blank_replaced_without_duplicate(self):
        self.filename.write_text('BACKUP_DB_PASSWORD=""\n', encoding="utf-8")
        release_env.prepare(self.filename)
        self.assertEqual(self.filename.read_text().count("BACKUP_DB_PASSWORD="), 1)

    def test_invalid_value_preserves_file(self):
        original = "BACKUP_DB_PASSWORD=placeholder\n"
        self.filename.write_text(original, encoding="utf-8")
        with self.assertRaises(ValueError):
            release_env.prepare(self.filename)
        self.assertEqual(self.filename.read_text(), original)

    def test_duplicate_rejected(self):
        original = "BACKUP_DB_PASSWORD=\nBACKUP_DB_PASSWORD=\n"
        self.filename.write_text(original, encoding="utf-8")
        with self.assertRaises(ValueError):
            release_env.prepare(self.filename)
        self.assertEqual(self.filename.read_text(), original)

    def test_cross_service_secret_reuse_rejected(self):
        value = "a" * 64
        original = f"BACKUP_DB_PASSWORD={value}\nAPP_DB_PASSWORD={value}\n"
        self.filename.write_text(original, encoding="utf-8")
        with self.assertRaises(ValueError):
            release_env.prepare(self.filename)
        self.assertEqual(self.filename.read_text(), original)


if __name__ == "__main__":
    unittest.main()
