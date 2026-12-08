"""Read-only verification of the OpenBIMtoFEM reproduction outputs."""

import re
from pathlib import Path

BASE = Path(__file__).resolve().parent
LOG = BASE / "logs" / "openbimtofem_reduced_modes_5_run5.log"

required = ["Facade.step", "model.msh", "ReportFinal_reduced5.txt"]
print("BASE=" + str(BASE))
for name in required:
    path = BASE / name
    ok = path.is_file() and path.stat().st_size > 0
    size = path.stat().st_size if path.is_file() else -1
    print("FILE {0}: exists={1} bytes={2}".format(name, ok, size))

if LOG.is_file():
    text = LOG.read_text(encoding="utf-8", errors="replace")
    lines = text.splitlines()
    print("LOG={0} bytes={1} lines={2}".format(LOG.name, LOG.stat().st_size, len(lines)))
    exit_lines = [line for line in lines if line.startswith("EXIT_CODE=")]
    print("EXIT_CODE_LINE=" + (exit_lines[-1] if exit_lines else "MISSING"))
    traceback_lines = [i + 1 for i, line in enumerate(lines) if "Traceback (most recent call last)" in line]
    print("TRACEBACK_COUNT=" + str(len(traceback_lines)))
    if traceback_lines:
        print("TRACEBACK_LINES=" + str(traceback_lines[:10]))
    print("DRIVER_ACTIVE_COUNT=" + str(text.count("OpenBIMtoFEM headless compatibility driver active")))
    print("LAMBDA_LINE_COUNT=" + str(sum(1 for line in lines if line.startswith("lamda="))))
    mode_lines = [line for line in lines if re.match(r"^mode=\d+ omega=", line)]
    print("MODE_LINE_COUNT=" + str(len(mode_lines)))
    if mode_lines:
        print("FIRST_MODE=" + mode_lines[0])
        print("LAST_MODE=" + mode_lines[-1])
    disp_lines = [line for line in lines if line.startswith("node #")]
    print("NODE_DISPLACEMENT_LINE_COUNT=" + str(len(disp_lines)))
    if disp_lines:
        print("FIRST_NODE_DISP=" + disp_lines[0])
        print("LAST_NODE_DISP=" + disp_lines[-1])
else:
    print("LOG missing: " + str(LOG))

report = BASE / "ReportFinal.txt"
if report.is_file():
    print("REPORT_FINAL_FIRST_LINES:")
    for line in report.read_text(encoding="utf-8", errors="replace").splitlines()[:20]:
        print("  " + line)

step = BASE / "Facade.step"
if step.is_file():
    with step.open("rb") as handle:
        head = handle.read(40)
    print("STEP_HEADER=" + repr(head))

msh = BASE / "model.msh"
if msh.is_file():
    print("MSH_FIRST_LINES:")
    for line in msh.read_text(encoding="utf-8", errors="replace").splitlines()[:12]:
        print("  " + line)
