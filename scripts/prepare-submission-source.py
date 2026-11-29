#!/usr/bin/env python3
"""Export source only; never read environment values, databases, or Git history."""
import hashlib
import json
import pathlib
import shutil
import subprocess
import zipfile

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / "generated-artifacts/manifest-source-current"
TREE = OUT / "manifest"


def allowed(name):
    path = pathlib.PurePosixPath(name)
    if path.parts[0] not in {
        ".github", "artifacts", "docs", "examples", "lib", "scripts",
        "README.md", "LICENSE", "package.json", "pnpm-lock.yaml",
        "pnpm-workspace.yaml", "tsconfig.json", "tsconfig.base.json", ".gitignore",
    }:
        return False
    if path.parts[0] == ".github" and name != ".github/workflows/submission-release.yml":
        return False
    blocked = {
        "node_modules", "dist", ".git", ".agents", ".local", ".cache",
        ".replit-artifact", "generated-artifacts", "attached_assets", "coverage", "__pycache__",
    }
    if blocked.intersection(path.parts):
        return False
    if path.name.startswith(".env") or path.suffix.lower() in {
        ".db", ".sqlite", ".sqlite3", ".log", ".tsbuildinfo", ".pem", ".key",
        ".ehpk", ".zip", ".pyc", ".pyo",
    }:
        return False
    return True


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    # Restrict cleanup to this script's generated staging tree.
    if TREE.exists():
        shutil.rmtree(TREE)
    TREE.mkdir()
    names = subprocess.check_output(
        ["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z"], cwd=ROOT
    ).decode().split("\0")
    # Include this reproducible exporter when run before its first commit.
    names.extend([
        "scripts/prepare-submission-source.py",
        "docs/SOURCE-SETUP.md",
        "docs/SOURCE-DELIVERY-VERIFICATION.md",
    ])
    files = []
    for name in sorted(set(filter(None, names))):
        if not allowed(name):
            continue
        source = ROOT / name
        if source.is_symlink() or not source.is_file():
            raise RuntimeError(f"Refusing nonregular source: {name}")
        target = TREE / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, target)
        files.append(name)

    # This is a literal template, never copied from the running environment.
    (TREE / ".env.example").write_text("""# Local placeholders only; never commit .env.
DATABASE_URL=postgresql://manifest_user:replace_me@localhost:5432/manifest
NODE_ENV=development
BASE_PATH=/
LOG_LEVEL=info
CLERK_PUBLISHABLE_KEY=pk_test_REPLACE_ME
CLERK_SECRET_KEY=sk_test_REPLACE_ME
VITE_CLERK_PUBLISHABLE_KEY=pk_test_REPLACE_ME
AI_INTEGRATIONS_OPENAI_BASE_URL=https://example.invalid/v1
AI_INTEGRATIONS_OPENAI_API_KEY=REPLACE_ME
# Optional personal Google Calendar OAuth. Each person must connect separately.
GOOGLE_CALENDAR_CLIENT_ID=REPLACE_ME
GOOGLE_CALENDAR_CLIENT_SECRET=REPLACE_ME
GOOGLE_CALENDAR_REDIRECT_URI=http://localhost:5000/api/manifest/calendar/callback
CALENDAR_TOKEN_ENCRYPTION_KEY=REPLACE_WITH_BASE64_ENCODED_32_RANDOM_BYTES
# Intentionally fail closed: enabling real generation/transcription may cost money.
MANIFEST_BETA_TESTER_IDS=
MANIFEST_BETA_BILLABLES_ENABLED=false
MANIFEST_BETA_DAILY_CREDITS=0
MANIFEST_BETA_GLOBAL_DAILY_CREDITS=0
RUN_LIVE_INTEGRATION_TESTS=0
RUN_LIVE_AUDIO_TEST=0
""")
    (TREE / ".gitignore").write_text(
        (TREE / ".gitignore").read_text()
        + "\n# Private local configuration and data\n.env\n.env.*\n!.env.example\n"
        + "*.sqlite\n*.sqlite3\n*.db\n*.pem\n*.key\n"
    )
    base = subprocess.check_output(
        ["git", "rev-parse", "HEAD"], cwd=ROOT, text=True
    ).strip()
    changes = subprocess.check_output(
        ["git", "status", "--porcelain"], cwd=ROOT, text=True
    ).splitlines()
    changes = [line for line in changes if allowed(line[3:].split(" -> ")[-1])]
    (TREE / "SOURCE-SNAPSHOT.json").write_text(json.dumps({
        "workspaceBaseCommit": base,
        "workingTreeChanges": changes,
        "sourceFilesCopied": len(files),
        "gitHistoryIncluded": False,
        "privateUserDataIncluded": False,
        "note": "Source-only snapshot with placeholder .env.example and hardened public ignore rules.",
    }, indent=2) + "\n")
    # Check every copied byte and use stable ZIP metadata for a repeatable export.
    source_files = sorted(p for p in TREE.rglob("*") if p.is_file())
    (TREE / "SOURCE-FILES.sha256").write_text("".join(
        f"{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.relative_to(TREE).as_posix()}\n"
        for p in source_files
    ))
    archive = OUT / "Manifest-source-code.zip"
    with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zipped:
        for p in sorted(p for p in TREE.rglob("*") if p.is_file()):
            info = zipfile.ZipInfo("manifest/" + p.relative_to(TREE).as_posix(), (1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o100644 << 16
            zipped.writestr(info, p.read_bytes())
    digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    (OUT / "SHA256SUMS.txt").write_text(f"{digest}  {archive.name}\n")
    metadata = {
        "archive": archive.name, "sha256": digest, "bytes": archive.stat().st_size,
        "files": len(source_files) + 1, "workspaceCommit": base,
        "gitHistoryIncluded": False, "privateUserDataIncluded": False,
    }
    (OUT / "archive-metadata.json").write_text(json.dumps(metadata, indent=2) + "\n")
    print(json.dumps(metadata))


if __name__ == "__main__":
    main()
