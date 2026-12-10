"""Add missing release 1.1 backup credentials without changing existing secrets."""

import os
from pathlib import Path
import re
import secrets
import stat
import sys
import tempfile


def prepare(filename):
    filename = Path(filename)
    if filename.is_symlink() or not stat.S_ISREG(filename.stat().st_mode):
        raise ValueError("Expected a regular, existing .env file")
    text = filename.read_text(encoding="utf-8-sig")
    original = text
    added = []
    values = []
    for key in ("BACKUP_DB_PASSWORD", "BACKUP_RESTORE_PASSWORD"):
        pattern = re.compile(r"^\s*(?:export\s+)?" + key + r"\s*=(.*)$", re.MULTILINE)
        matches = list(pattern.finditer(text))
        if len(matches) > 1:
            raise ValueError(f"Duplicate {key}; resolve before deployment")
        value = matches[0].group(1).strip().strip("\"'") if matches else ""
        if value and not re.fullmatch(r"[a-fA-F0-9]{64}", value):
            raise ValueError(f"{key} must contain 64 hex characters; existing value preserved")
        if not value:
            value = secrets.token_hex(32)
            if matches:
                text = text[:matches[0].start()] + f"{key}={value}" + text[matches[0].end():]
            else:
                text = text.rstrip("\n") + f"\n{key}={value}\n"
            added.append(key)
        values.append(value)
    # Do not rotate a configured credential or accept cross-service reuse.
    if values[0] == values[1]:
        raise ValueError("Backup dump and restore passwords must differ")
    for key in ("POSTGRES_PASSWORD", "APP_DB_PASSWORD", "AUDIT_DB_PASSWORD", "MONITOR_DB_PASSWORD"):
        match = re.search(r"^\s*(?:export\s+)?" + key + r"\s*=(.*)$", text, re.MULTILINE)
        if match and match.group(1).strip().strip("\"'") in values:
            raise ValueError(f"Backup credentials must differ from {key}")
    if text != original:
        descriptor, temporary = tempfile.mkstemp(prefix=".env.release-", dir=filename.parent)
        try:
            with os.fdopen(descriptor, "w", encoding="utf-8", newline="\n") as stream:
                stream.write(text)
                stream.flush()
                os.fsync(stream.fileno())
            os.chmod(temporary, 0o600)
            os.replace(temporary, filename)
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)
    os.chmod(filename, 0o600)
    return added


if __name__ == "__main__":
    try:
        added = prepare(sys.argv[1] if len(sys.argv) > 1 else ".env")
        print("Release credentials prepared: " + (", ".join(added) if added else "existing values preserved"))
    except (OSError, ValueError) as error:
        print(f"Environment preparation failed: {error}", file=sys.stderr)
        sys.exit(1)
