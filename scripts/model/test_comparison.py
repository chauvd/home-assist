"""Synthetic comparison checks. No model, GPU or network required."""
import hashlib
import unittest
from contextlib import redirect_stdout
from dataclasses import replace
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import review
from matched import index_rows
from base_model import MODELS, verify


class ComparisonTests(unittest.TestCase):
    def test_paired_policies_are_distinct_but_reordered_keys_are_duplicates(self):
        question = dict(task="chat", correct=None,
                        message={"text": "History?", "retention": "session"})
        account = dict(question, message={"text": "History?", "retention": "account"})
        self.assertEqual(len(index_rows([question, account])), 2)
        duplicate = dict(question, message={"retention": "session", "text": "History?"})
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            index_rows([question, duplicate])

    def test_wrong_weights_fail_even_if_tokenizer_matches(self):
        with TemporaryDirectory() as directory:
            digest = hashlib.sha256(b"fixture").hexdigest()
            snapshot = replace(MODELS["1.5b"], folder=Path(directory),
                               config_hash=digest, weights_hash=digest)
            with patch("base_model.COMMON", {"tokenizer.json": digest}):
                for filename in snapshot.files:
                    (snapshot.folder / filename).write_bytes(b"fixture")
                verify(snapshot)
                (snapshot.folder / "model.safetensors").write_bytes(b"other")
                with self.assertRaisesRegex(ValueError, "model.safetensors"):
                    verify(snapshot)

    def test_comparison_rejects_changed_controls(self):
        manifest = dict(dataset_sha256="same", prompts={}, seed=1, epochs=5,
                        learning_rate=0.0002, batch_size=4, train=10, held_out=1,
                        gpu="fixture", model="example", peak_bytes=1)
        for field in ("prompts", "dataset_sha256", "epochs", "gpu"):
            with self.subTest(field=field), patch.object(
                review, "load_run", side_effect=[
                    (manifest, [], []), ({**manifest, field: "changed"}, [], [])
                ]
            ), self.assertRaisesRegex(ValueError, field):
                review.review("trial", "reference")

    def test_failed_selection_blocks_comparison(self):
        row = dict(task="select", expected="NONE", message="fixture", ms=42,
                   correct=False, reply="unknown tool")
        with patch.object(review, "load_run", return_value=(
            {"model": "fixture", "peak_bytes": 1}, [row], [row]
        )), redirect_stdout(StringIO()):
            self.assertEqual(review.review("trial"), 1)

    def test_context_probe_failure_overrides_clean_original_suite(self):
        row = dict(task="select", expected="NONE", message="fixture", ms=42,
                   correct=True, reply="NONE")
        with TemporaryDirectory() as directory, patch.object(
            review, "WORK", Path(directory)
        ), patch.object(review, "load_run", return_value=(
            {"model": "fixture", "peak_bytes": 1}, [row], [row]
        )), redirect_stdout(StringIO()):
            folder = Path(directory) / "trial"
            folder.mkdir()
            self.assertEqual(review.review("trial"), 0)
            (folder / "probe-context.json").write_text(
                '[{"task":"select","message":"fixture","expected":"NONE",'
                '"reply":"unexpected read","correct":false}]', encoding="utf8"
            )
            self.assertEqual(review.review("trial"), 1)


if __name__ == "__main__":
    unittest.main()
