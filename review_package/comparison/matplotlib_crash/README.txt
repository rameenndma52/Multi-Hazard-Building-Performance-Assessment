MATPLOTLIB / BLAS NATIVE CRASH ON THIS MACHINE
==============================================

Purpose
-------
This folder preserves a reproducible failure, not a workaround claim. The
first version of compare_ddm_ffd.py used matplotlib and numpy.corrcoef. It
died with a Windows native exception and produced no outputs. The failure was
reproduced with the two minimal scripts in this folder.

Environment
-----------
  OS        : Windows (win32, x64)
  Python    : 3.8.20 (conda-forge), _tools\Miniconda\envs\pyoccenv\python.exe
  NumPy     : 1.24.4
  Matplotlib: 3.7.3

Observed failures
-----------------
1. Original comparison run (with matplotlib + np.corrcoef):
     cmd /c "...python.exe -X faulthandler -u review_package\comparison\compare_ddm_ffd.py"
     exit code: -1066598273  (0xC06D007F)
     stderr: "Windows fatal exception: code 0xc06d007f"
     stack: numpy.corrcoef -> numpy.cov -> numpy.dot

2. Matplotlib figure draw/save (reproduce_savefig.py):
     exit code: -1066598273  (0xC06D007F)
     stdout: "about to savefig"
     stderr: Windows fatal exception at numpy dot inside
             matplotlib.transforms.get_affine during figure.draw
     A 0-byte reproduce_savefig.svg is left behind.

3. NumPy only (reproduce_corrcoef.py):
     exit code: -1066598273  (0xC06D007F)
     stdout: "about to call np.corrcoef"
     stderr: Windows fatal exception at numpy.dot via numpy.cov/corrcoef

Raw logs in this folder:
  reproduce_savefig.stdout.log
  reproduce_savefig.stderr.log
  reproduce_corrcoef.stdout.log
  reproduce_corrcoef.stderr.log

How the comparison was completed anyway
---------------------------------------
The final compare_ddm_ffd.py:
  - does not import matplotlib;
  - computes Pearson correlation from sums (mean-centred products) instead of
    np.corrcoef, avoiding the crashing BLAS dot path;
  - writes plots as dependency-free SVG from pure Python.

The SVGs were rasterized to PNG with headless Chrome:
  C:\Program Files\Google\Chrome\Application\chrome.exe
  --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1
  --window-size=1000,540 --user-data-dir=<fresh temp profile>
  --screenshot=<png> file:///<svg>

The PNGs in ../plots/ are therefore renderings of the SVG files in the same
folder. The numeric CSVs do not depend on matplotlib or on the rendering step.

Reproduction commands
---------------------
  cd review_package\comparison\matplotlib_crash
  "..\..\..\_tools\Miniconda\envs\pyoccenv\python.exe" -X faulthandler reproduce_savefig.py
  "..\..\..\_tools\Miniconda\envs\pyoccenv\python.exe" -X faulthandler reproduce_corrcoef.py

Both commands are expected to exit with -1066598273 on this machine.
