"""Reproduce the NumPy/BLAS dot crash observed on this machine.

Run with:
    _tools\\Miniconda\\envs\\pyoccenv\\python.exe -X faulthandler reproduce_corrcoef.py

Expected on the project machine: the process dies inside
numpy.corrcoef -> numpy.cov -> numpy.dot with a Windows native exception,
exit code -1066598273 (0xC06D007F).
"""

import numpy as np

a = np.array([1.0, 2.0, 3.0, 4.0, 5.0])
b = np.array([2.0, 1.0, 4.0, 3.0, 6.0])
print("about to call np.corrcoef", flush=True)
print(np.corrcoef(a, b)[0, 1])
print("returned", flush=True)
