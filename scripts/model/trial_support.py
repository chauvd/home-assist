"""Pure synthetic fixture evaluation helpers. No home integrations."""
import json
import re
import subprocess
from collections import defaultdict
from statistics import median

from base_model import ROOT
from household_v7 import NARRATION


def present(fixture, draft=None):
    """Call the same constrained formatter used by SatelliteService."""
    source = """
    const {presentResult,summaryInstruction}=require('./apps/assistant-api/src/app/agent/light-summary.ts');
    const {fixture,draft}=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
    let reason='fixed', payload=null;
    const model={summarizeLight: async facts=>{
      payload=[{role:'system',content:summaryInstruction(facts)},
               {role:'user',content:JSON.stringify(facts)}];
      return draft;
    }};
    presentResult(fixture,model,new AbortController().signal,r=>{reason=r})
      .then(result=>console.log(JSON.stringify({text:result.text,reason,payload})));
    """
    return json.loads(subprocess.check_output(
        ["node", "-e", source], cwd=ROOT, timeout=15,
        input=json.dumps(dict(fixture=fixture, draft=draft)).encode()
    ))


def faithful(case, answer):
    text = answer.lower()
    if case == "group":
        return text == "2 of your 3 lights are on." or bool(
            re.fullmatch(r"(?:you have |there are )?2 (?:lights (?:are )?)?on"
                         r"(?:,? and |, )1 (?:light (?:is )?)?off[.!]?", text))
    if case in ("unverified", "unknown"):
        return answer == NARRATION[case]["text"]
    required = {"power": "off", "brightness": "on at 37%", "verified": "45%"}
    return "birch" in text and required[case] in text


def recall_score(included, reply):
    if included:
        return bool(re.search(r"\bcedar drawer\b", reply.lower()))
    # Only score explicit uncertainty automatically. Review other wording by hand.
    return bool(re.fullmatch(r"(?:i (?:don't|do not) know|i'm not sure)[.!]?",
                             reply.strip().lower().replace("’", "'")))


def summarize(rows):
    groups = defaultdict(list)
    for row in rows:
        groups[row["stage"], row["task"]].append(row)
    results = []
    for (stage, task), items in groups.items():
        answers = defaultdict(set)
        for item in items:
            answers[item["case"]].add(item["reply"])
        checks = [item["correct"] for item in items if item["correct"] is not None]
        results.append(dict(stage=stage, task=task, turns=len(items),
                            median_ms=median(item["ms"] for item in items),
                            cases=len(answers), consistent=sum(len(x) == 1 for x in answers.values()),
                            checked=len(checks), passed=sum(checks)))
    return results
