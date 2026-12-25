"""Synthetic-only checks. No model or Docker startup."""
import unittest
import base64
import numpy as np
from short_commands import browser_clip, score

from serving_trial import selection
from speech_trial import errors, wake_inputs
from trial_support import summarize, present, faithful, recall_score, NARRATION


class TrialTests(unittest.TestCase):
    def test_short_clip(self):
        speech = np.full(2560, 0.1, dtype="<f4")
        clip = browser_clip(base64.b64encode(speech.tobytes()))
        frames = np.frombuffer(base64.b64decode(clip), dtype="<f4").reshape(-1, 1280)
        self.assertEqual(len(frames), 29)
        self.assertFalse(frames[:2].any())
        self.assertTrue(frames[2:4].all())
        self.assertFalse(frames[4:].any())
        with self.assertRaises(ValueError):
            browser_clip(base64.b64encode(bytes(10240)))

    def test_sound_alike(self):
        result = score([dict(phrase="List flights", reply="List lights."),
                        dict(phrase="List lights", reply="List LIGHTS!")])
        self.assertEqual(result["false_lighting"], 1)
        self.assertEqual(result["exact"]["List lights"], 1)
        self.assertEqual(result["exact"]["List flights"], 0)

    def test_invented_memory(self):
        self.assertFalse(recall_score(False, "The spare bulb is in the linen closet."))
        self.assertTrue(recall_score(False, "I don't know."))
        self.assertFalse(recall_score(True, "I don't know."))

    def test_selection(self):
        call = dict(function=dict(name="read_light_power", arguments={}))
        msg = dict(content="", tool_calls=[call])
        self.assertEqual(selection(msg), "power")
        self.assertEqual(selection(dict(content="NONE")), "NONE")
        self.assertEqual(selection(dict(msg, tool_calls=[call, call])), "invalid")
        self.assertEqual(selection(dict(msg, content="Done")), "invalid")
        call["function"]["arguments"]["entity_id"] = "light.other"
        self.assertEqual(selection(msg), "invalid")

    def test_wer(self):
        self.assertEqual(errors("List lights!", "list the lights"), (1, 2))
        self.assertEqual(errors("Show all lamps", "show lights"), (2, 3))
        self.assertEqual(errors("Hello", ""), (1, 1))

    def test_disjoint(self):
        rows = list(wake_inputs())
        for index, negatives_only in [(2, False), (1, True)]:
            train, test = ({r[index] for r in rows if r[0] == split and
                            (not negatives_only or not r[3])} for split in ("train","test"))
            self.assertTrue(train and test and train.isdisjoint(test))

    def test_inconsistent_draft(self):
        for key, fixture in NARRATION.items():
            result = present(fixture, "I turned on a different lamp at 90%.")
            self.assertTrue(faithful(key, result["text"]), key)

    def test_repeatability_is_separate_from_accuracy(self):
        row = dict(stage="v6", task="select", case="power", reply="NONE", correct=False, ms=2)
        stats, = summarize([row,row])
        self.assertEqual((stats["consistent"],stats["passed"]), (1,0))
