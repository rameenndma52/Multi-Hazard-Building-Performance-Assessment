"""Reproduce the matplotlib figure-draw crash observed on this machine.

Run with:
    _tools\\Miniconda\\envs\\pyoccenv\\python.exe -X faulthandler reproduce_savefig.py

Expected on the project machine: the process dies with a native exception,
exit code -1066598273 (0xC06D007F), before savefig() returns.
"""

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

fig = plt.figure()
ax = fig.add_subplot(111)
ax.plot([1, 2], [1, 2])
ax.set_title("reproduction")
print("about to savefig", flush=True)
fig.savefig("reproduce_savefig.svg")
print("saved", flush=True)
