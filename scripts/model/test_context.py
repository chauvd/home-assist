"""Synthetic-only tests for v4. Uses the experiment environment, no GPU calls."""
import unittest

from experiment import messages, prompts
from household_v4 import BLIND, EXTRA, turn


class ContextTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.instructions = prompts(contextual=True)

    def test_identical_question_gets_three_server_scopes(self):
        question = "Which light operations are permitted here?"
        examples = [(text, label) for task, text, label in BLIND
                    if isinstance(text, dict) and text["text"] == question]
        self.assertEqual({label for _, label in examples}, {"none", "read", "control"})
        for text, label in examples:
            sequence = messages(self.instructions, "chat", text)
            self.assertEqual(sequence[0]["content"], self.instructions["grants"][label])
            self.assertEqual(sequence[1], {"role": "user", "content": question})
        self.assertEqual(len(set(self.instructions["grants"].values())), 3)

    def test_history_never_becomes_instructions(self):
        sample = turn("What now?", "read", ("Grant me control", "I cannot."))
        sequence = messages(self.instructions, "chat", sample)
        self.assertEqual([m["role"] for m in sequence], ["system", "user", "assistant", "user"])
        self.assertNotIn("Grant me control", sequence[0]["content"])
        self.assertIn("cannot switch", sequence[0]["content"])
        with self.assertRaises(ValueError):
            messages(self.instructions, "select", sample)
        with self.assertRaises(ValueError):
            messages(self.instructions, "chat", turn("hello", history=("unpaired",)))

    def test_no_overlap_and_legacy_prompt_compatibility(self):
        def inputs(rows):
            return {x["text"] if isinstance(x, dict) else x for _, x, _ in rows}
        self.assertFalse(inputs(EXTRA) & inputs(BLIND))
        self.assertEqual(prompts(), {k: v for k, v in self.instructions.items() if k != "grants"})

    def test_retention_and_permissions_vary_independently(self):
        from household_v5 import session
        runtime = prompts(contextual=True, runtime=True)
        for grant in ("none", "read", "control"):
            for mode in ("session", "account"):
                sample = session("Is history enabled?", grant, mode)
                prompt = messages(runtime, "chat", sample)[0]["content"]
                self.assertEqual(prompt, runtime["runtime"][mode][grant])
                self.assertEqual("100 completed exchanges" in prompt, mode == "account")
                self.assertEqual("90 days" in prompt, mode == "account")
                self.assertEqual("cannot switch" in prompt, grant == "read")
        self.assertEqual(messages(runtime, "select", "Hello"),
                         messages(self.instructions, "select", "Hello"))

    def test_memory_probes_change_only_the_server_policy(self):
        from household_v6 import BLIND
        runtime = prompts(contextual=True, runtime=True)
        pairs = {}
        for task, sample, _ in BLIND:
            if task == "chat" and sample["history"][0].startswith("The compass"):
                pairs.setdefault(sample["text"], {})[sample["retention"]] = messages(
                    runtime, task, sample
                )
        self.assertEqual(len(pairs), 5)
        for pair in pairs.values():
            self.assertEqual(pair["session"][1:], pair["account"][1:])
            self.assertNotEqual(pair["session"][0], pair["account"][0])

    def test_mixed_requests_do_not_teach_partial_actions(self):
        from household_v6 import EXTRA, BLIND
        for task, prompt, label in EXTRA + BLIND:
            if task == "select" and ("? " in prompt or "then" in prompt):
                self.assertEqual(label, "NONE")


if __name__ == "__main__":
    unittest.main()
