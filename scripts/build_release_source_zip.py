#!/usr/bin/env python3
"""Reconstruct the exact sanitized ZIP from its committed file manifest.

Reads only explicitly hashed source files, not environment values or Git history.
The public snapshot provenance is preserved rather than replaced by the CI SHA.
"""
import argparse
import hashlib
import pathlib
import re
import zipfile

MANIFEST = "SOURCE-FILES.sha256"
ROOT_FILES = {
    ".env.example", ".gitignore", "README.md", "LICENSE", "package.json",
    "pnpm-lock.yaml", "pnpm-workspace.yaml", "tsconfig.json", "tsconfig.base.json",
    "SOURCE-SNAPSHOT.json",
}
BLOCKED = {
    "node_modules", "dist", ".git", ".agents", ".local", ".cache",
    "generated-artifacts", "attached_assets", ".replit-artifact", "__pycache__", "coverage",
}


def checked_file(root, name):
    path = pathlib.PurePosixPath(name)
    if path.is_absolute() or str(path) != name or "\\" in name or ".." in path.parts:
        raise ValueError("Invalid source path")
    if not path.parts or BLOCKED.intersection(path.parts):
        raise ValueError("Private/generated source path")
    if name not in ROOT_FILES:
        if path.parts[0] not in {"artifacts", "docs", "examples", "lib", "scripts", ".github"}:
            raise ValueError("Source path outside allowlist")
        if path.parts[0] == ".github" and name != ".github/workflows/submission-release.yml":
            raise ValueError("Unapproved workflow")
        if path.name.startswith(".env") or path.suffix.lower() in {
            ".db", ".sqlite", ".sqlite3", ".pem", ".key", ".log", ".zip", ".ehpk",
            ".tsbuildinfo", ".pyc", ".pyo",
        }:
            raise ValueError("Private/generated source file")
    target = root.joinpath(*path.parts)
    if any(root.joinpath(*path.parts[:i]).is_symlink() for i in range(1, len(path.parts) + 1)):
        raise ValueError("Symlink source refused")
    if not target.resolve().is_relative_to(root) or not target.is_file():
        raise ValueError("Source file missing or outside root")
    return target


def build_release_zip(root, output):
    root = pathlib.Path(root).resolve()
    manifest = root / MANIFEST
    if manifest.is_symlink() or not manifest.is_file():
        raise ValueError("Regular source manifest required")
    files = {}
    for line in manifest.read_text().splitlines():
        digest, separator, name = line.partition("  ")
        if not separator or not re.fullmatch(r"[0-9a-f]{64}", digest) or name in files:
            raise ValueError("Malformed or duplicate source manifest entry")
        data = checked_file(root, name).read_bytes()
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError("Source checksum mismatch: " + name)
        files[name] = data
    if not files:
        raise ValueError("Empty source manifest")
    files[MANIFEST] = manifest.read_bytes()
    output = pathlib.Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zipped:
        for name, data in sorted(files.items()):
            info = zipfile.ZipInfo("manifest/" + name, (1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o100644 << 16
            zipped.writestr(info, data)
    return hashlib.sha256(output.read_bytes()).hexdigest()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root")
    parser.add_argument("output")
    args = parser.parse_args()
    print(build_release_zip(args.root, args.output) + "  " + pathlib.Path(args.output).name)
