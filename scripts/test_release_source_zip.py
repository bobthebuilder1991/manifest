import hashlib
import pathlib
import tempfile
import unittest
import zipfile
from build_release_source_zip import build_release_zip


class SourceZipTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = pathlib.Path(self.temp.name)
        (self.root / "README.md").write_text("Synthetic source only.\n")
        self.digest = hashlib.sha256((self.root / "README.md").read_bytes()).hexdigest()
        self.manifest = self.root / "SOURCE-FILES.sha256"
        self.manifest.write_text(self.digest + "  README.md\n")
        self.output = self.root / "output.zip"

    def test_exact_stable_archive(self):
        first = build_release_zip(self.root, self.output)
        self.assertEqual(first, build_release_zip(self.root, self.output))
        with zipfile.ZipFile(self.output) as archive:
            self.assertEqual(archive.namelist(), ["manifest/README.md", "manifest/SOURCE-FILES.sha256"])
            self.assertEqual(archive.read("manifest/README.md"), b"Synthetic source only.\n")
            self.assertEqual(archive.getinfo("manifest/README.md").date_time, (1980, 1, 1, 0, 0, 0))

    def test_checksum_mismatch(self):
        (self.root / "README.md").write_text("Changed source.\n")
        with self.assertRaisesRegex(ValueError, "checksum mismatch"):
            build_release_zip(self.root, self.output)

    def test_traversal(self):
        self.manifest.write_text(self.digest + "  ../README.md\n")
        with self.assertRaisesRegex(ValueError, "Invalid source path"):
            build_release_zip(self.root, self.output)

    def test_private_configuration(self):
        (self.root / ".env").write_text("SYNTHETIC_PLACEHOLDER=true\n")
        digest = hashlib.sha256((self.root / ".env").read_bytes()).hexdigest()
        self.manifest.write_text(digest + "  .env\n")
        with self.assertRaises(ValueError):
            build_release_zip(self.root, self.output)

    def test_symlink(self):
        (self.root / "README.md").unlink()
        target = self.root / "target"
        target.write_text("Synthetic source only.\n")
        try:
            (self.root / "README.md").symlink_to(target)
        except OSError:
            self.skipTest("Platform requires additional symlink privileges")
        with self.assertRaisesRegex(ValueError, "Symlink"):
            build_release_zip(self.root, self.output)

    def test_duplicate_entry(self):
        self.manifest.write_text((self.digest + "  README.md\n") * 2)
        with self.assertRaisesRegex(ValueError, "duplicate"):
            build_release_zip(self.root, self.output)


if __name__ == "__main__":
    unittest.main()
