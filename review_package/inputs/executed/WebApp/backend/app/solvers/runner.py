"""Controlled subprocess execution helpers.

Only fixed, server-owned command lines are executed.  No shell is used and no
user-supplied string ever reaches a command line.  Every process has a timeout
and a captured log.
"""

from __future__ import annotations

import os
import subprocess
import time
from collections import deque
from pathlib import Path
from typing import Dict, List, Optional


class SolverError(RuntimeError):
    """A solver process failed, timed out, or produced no usable output."""

    def __init__(self, message: str, log_tail: str = "", details: Optional[dict] = None):
        super().__init__(message)
        self.log_tail = log_tail
        self.details = details or {}


def read_tail(path: Path, max_lines: int = 100) -> str:
    if not path or not Path(path).is_file():
        return ""
    try:
        with Path(path).open("r", encoding="utf-8", errors="replace") as handle:
            return "\n".join(deque(handle, maxlen=max_lines))
    except OSError:
        return ""


def _kill_tree(process: subprocess.Popen) -> None:
    if process.poll() is not None:
        return
    try:
        if os.name == "nt":
            subprocess.run(
                ["taskkill", "/F", "/T", "/PID", str(process.pid)],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=15,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
        else:  # pragma: no cover - this app targets Windows
            process.kill()
    except Exception:
        try:
            process.kill()
        except Exception:
            pass


def run_process(
    command: List[str],
    cwd: Path,
    timeout_s: int,
    log_path: Path,
    env_extra: Optional[Dict[str, str]] = None,
) -> dict:
    """Run a fixed command, stream its output to a log, enforce a timeout."""

    cwd = Path(cwd)
    log_path = Path(log_path)
    cwd.mkdir(parents=True, exist_ok=True)
    log_path.parent.mkdir(parents=True, exist_ok=True)

    env = os.environ.copy()
    env.update(
        {
            "PYTHONIOENCODING": "utf-8",
            "PYTHONUNBUFFERED": "1",
            "OMP_NUM_THREADS": "1",
            "MKL_NUM_THREADS": "1",
            "OPENBLAS_NUM_THREADS": "1",
        }
    )
    if env_extra:
        env.update(env_extra)

    creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    started = time.monotonic()
    timed_out = False

    with log_path.open("w", encoding="utf-8", errors="replace") as log_handle:
        log_handle.write("COMMAND (fixed by server): %s\n" % " ".join(command))
        log_handle.write("CWD: %s\n" % cwd)
        log_handle.write("-" * 70 + "\n")
        log_handle.flush()
        try:
            process = subprocess.Popen(
                command,
                cwd=str(cwd),
                stdin=subprocess.DEVNULL,
                stdout=log_handle,
                stderr=subprocess.STDOUT,
                env=env,
                creationflags=creationflags,
            )
        except OSError as exc:
            raise SolverError("Could not start the solver process: %s" % exc)

        try:
            returncode = process.wait(timeout=timeout_s)
        except subprocess.TimeoutExpired:
            timed_out = True
            _kill_tree(process)
            try:
                returncode = process.wait(timeout=15)
            except subprocess.TimeoutExpired:
                returncode = -1

    duration = time.monotonic() - started
    tail = read_tail(log_path, 120)
    result = {
        "command": command,
        "returncode": returncode,
        "duration_s": round(duration, 3),
        "timed_out": timed_out,
        "log_path": str(log_path),
        "log_tail": tail,
    }
    if timed_out:
        raise SolverError(
            "Solver timed out after %d seconds." % timeout_s, log_tail=tail, details=result
        )
    if returncode != 0:
        raise SolverError(
            "Solver exited with code %s." % returncode, log_tail=tail, details=result
        )
    return result
