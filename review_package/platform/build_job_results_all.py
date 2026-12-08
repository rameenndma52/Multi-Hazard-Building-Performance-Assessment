#!/usr/bin/env python
"""Assemble the raw job artifacts into one JSON file.

Reads platform/job_artifacts/<job_id>/job.json and its sibling files without
altering anything, and writes platform/job_results_all.json. Values are the
raw artifact contents; nothing is recalculated or tidied.
"""

import io
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.join(HERE, "job_artifacts")
OUT = os.path.join(HERE, "job_results_all.json")


def read_json(path):
    with io.open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def read_text(path):
    with io.open(path, "r", encoding="utf-8", errors="replace") as f:
        return f.read()


jobs = []
for name in sorted(os.listdir(ART)):
    d = os.path.join(ART, name)
    if not os.path.isdir(d):
        continue
    job_path = os.path.join(d, "job.json")
    if not os.path.isfile(job_path):
        continue
    rec = {"job_id": name, "job": read_json(job_path), "files_present": sorted(os.listdir(d))}
    for key, fname in (("run_inputs", "run_inputs.json"),
                       ("web_results", "web_results.json"),
                       ("outputs_web_results", "outputs_web_results.json"),
                       ("workflow_config", "workflow_config.json")):
        p = os.path.join(d, fname)
        if os.path.isfile(p):
            rec[key] = read_json(p)
    p = os.path.join(d, "failure_traceback.txt")
    if os.path.isfile(p):
        rec["failure_traceback"] = read_text(p)
    jobs.append(rec)

doc = {
    "source": "platform/job_artifacts/*/  (raw web-app run artifacts, copied verbatim)",
    "note": "One entry per job directory. 'job' is the verbatim job.json. "
            "Failed jobs are included. No values are recomputed.",
    "job_count": len(jobs),
    "jobs": jobs,
}

with io.open(OUT, "w", encoding="utf-8") as f:
    json.dump(doc, f, indent=2, ensure_ascii=False)
    f.write(u"\n")

print("wrote", OUT, "jobs:", len(jobs))
