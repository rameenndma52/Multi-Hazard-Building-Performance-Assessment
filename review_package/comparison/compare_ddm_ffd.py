#!/usr/bin/env python
"""
DDM versus FFD comparison for OpenSees Example 4.

Compares DDM sensitivity recorders against forward finite differences
computed from independent perturbed analyses.

Data used (all raw, no smoothing):
  DDM  : outputs/Example4/ddmCore{9,14,19}epsco.out
         outputs/Example4/ddmSteel{9,14,19}E.out
  base : outputs/Example4/node.out
  FFD  : outputs/Example4/node1.out ... node4.out       (core epsc0 perturbed)
         outputs/Example4/nodeE1.out ... nodeE4.out      (steel E perturbed)

FFD parameters and steps exactly follow the supplied Tcl scripts and
Example4_cmp.m:
  core concrete epsc0 : epsc0 = -0.005*(1+eps),  delta = -0.005*eps
  steel E             : E     =  2.1e8*(1+eps),  delta = +2.1e8*eps
with eps in {0.01, 0.001, 0.0001, 0.00001}.

The finite-difference estimator is
    du/dp ~= (u(p+delta) - u_base) / delta
using node.out (the DDM baseline run) as u_base, exactly as Example4_cmp.m does.
Rows with recorder time < 3.0 s (the three gravity steps) are excluded,
also as Example4_cmp.m does with a(3:end,:).

Outputs:
  results/error_table.csv
  results/summary_by_parameter_perturbation.csv
  results/method_and_definitions.txt
  plots/*.svg   (pure-Python SVG; converted to PNG separately)

This script deliberately does not use matplotlib: the matplotlib build in the
project Conda environment crashes at figure draw time with a native exception
on this machine (recorded in MANIFEST.txt). The SVG writer below has no
external dependencies beyond NumPy.
"""

from __future__ import print_function

import csv
import math
import os
from collections import OrderedDict
from xml.sax.saxutils import escape

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.abspath(os.path.join(HERE, "..", "outputs", "Example4"))
RESULTS = os.path.join(HERE, "results")
PLOTS = os.path.join(HERE, "plots")
os.makedirs(RESULTS, exist_ok=True)
os.makedirs(PLOTS, exist_ok=True)

PERTURBATIONS = [0.01, 0.001, 0.0001, 0.00001]
NODES = [9, 14, 19]
NODE_RANK = {9: 0, 14: 1, 19: 2}

PARAMS = OrderedDict()
PARAMS["core concrete epsc0 (material 1)"] = {
    "ddm_prefix": "ddmCore{}epsco.out",
    "ffd_prefix": "node{}.out",
    "delta": lambda eps: -0.005 * eps,
    "nominal": -0.005,
}
PARAMS["steel E (material 3)"] = {
    "ddm_prefix": "ddmSteel{}E.out",
    "ffd_prefix": "nodeE{}.out",
    "delta": lambda eps: 2.1e8 * eps,
    "nominal": 2.1e8,
}


def load(path):
    a = np.loadtxt(path)
    if a.ndim == 1:
        a = a.reshape(1, -1)
    return a


def col_for(node, dof):
    # node.out layout: time, node 9 dof1..6, node 14 dof1..6, node 19 dof1..6
    return 1 + 6 * NODE_RANK[node] + (dof - 1)


# ---------------------------- numeric comparison ----------------------------
base = load(os.path.join(OUT, "node.out"))
t = base[:, 0]
mask = t >= 3.0 - 1e-9

rows = []
summary_rows = []

for pname, meta in PARAMS.items():
    for eps in PERTURBATIONS:
        delta = meta["delta"](eps)
        ffd_path = os.path.join(OUT, meta["ffd_prefix"].format(PERTURBATIONS.index(eps) + 1))
        ffd_all = load(ffd_path)
        if ffd_all.shape != base.shape:
            raise RuntimeError("shape mismatch: %s %s vs %s" % (ffd_path, ffd_all.shape, base.shape))
        if not np.allclose(ffd_all[:, 0], base[:, 0], rtol=0, atol=1e-9):
            raise RuntimeError("time column mismatch: %s" % ffd_path)

        per_param = []
        for node in NODES:
            ddm_path = os.path.join(OUT, meta["ddm_prefix"].format(node))
            ddm_all = load(ddm_path)
            if ddm_all.shape[0] != base.shape[0]:
                raise RuntimeError("row mismatch: %s" % ddm_path)
            if not np.allclose(ddm_all[:, 0], base[:, 0], rtol=0, atol=1e-9):
                raise RuntimeError("time column mismatch: %s" % ddm_path)
            for dof in range(1, 7):
                col = col_for(node, dof)
                ddm = ddm_all[mask, dof]
                ffd = (ffd_all[mask, col] - base[mask, col]) / delta
                diff = ddm - ffd

                ddm_peak = float(np.max(np.abs(ddm)))
                ffd_peak = float(np.max(np.abs(ffd)))
                max_abs = float(np.max(np.abs(diff)))
                rms = float(np.sqrt(np.mean(diff ** 2)))
                ddm_l2 = float(np.sqrt(np.sum(ddm ** 2)))
                diff_l2 = float(np.sqrt(np.sum(diff ** 2)))
                rel_l2 = diff_l2 / ddm_l2 if ddm_l2 > 0 else float("nan")
                norm_max = max_abs / ddm_peak if ddm_peak > 0 else float("nan")
                if ddm_peak > 0:
                    peak_diff_pct = (ffd_peak - ddm_peak) / ddm_peak * 100.0
                else:
                    peak_diff_pct = float("nan")
                # Pearson correlation computed with sums rather than
                # np.corrcoef/np.dot: this NumPy build crashes in BLAS dot().
                dm = ddm - np.mean(ddm)
                fm = ffd - np.mean(ffd)
                denom = math.sqrt(float(np.sum(dm * dm)) * float(np.sum(fm * fm)))
                corr = float(np.sum(dm * fm)) / denom if denom > 0 else float("nan")

                rec = OrderedDict([
                    ("parameter", pname),
                    ("perturbation", eps),
                    ("delta", delta),
                    ("node", node),
                    ("dof", dof),
                    ("ddm_peak_abs", ddm_peak),
                    ("ffd_peak_abs", ffd_peak),
                    ("max_abs_error", max_abs),
                    ("rms_error", rms),
                    ("relative_l2_error", rel_l2),
                    ("max_abs_error_over_ddm_peak", norm_max),
                    ("peak_difference_percent", peak_diff_pct),
                    ("correlation", corr),
                ])
                rows.append(rec)
                per_param.append(rec)

        worst_rel = max(per_param, key=lambda r: (-1 if np.isnan(r["relative_l2_error"]) else r["relative_l2_error"]))
        worst_norm = max(per_param, key=lambda r: (-1 if np.isnan(r["max_abs_error_over_ddm_peak"]) else r["max_abs_error_over_ddm_peak"]))
        finite_max_abs = [r["max_abs_error"] for r in per_param if np.isfinite(r["max_abs_error"])]
        dof1 = [r for r in per_param if r["dof"] == 1]
        dof12 = [r for r in per_param if r["dof"] in (1, 2)]
        summary_rows.append(OrderedDict([
            ("parameter", pname),
            ("perturbation", eps),
            ("delta", delta),
            # All six DOFs, all three nodes: dominated by rotational DOFs whose
            # DDM peak is near zero, so read together with the DOF-1 columns.
            ("max_relative_l2_error_over_nodes_dofs", worst_rel["relative_l2_error"]),
            ("worst_node_rel_l2", worst_rel["node"]),
            ("worst_dof_rel_l2", worst_rel["dof"]),
            ("max_normalized_max_abs_error_over_nodes_dofs", worst_norm["max_abs_error_over_ddm_peak"]),
            ("worst_node_norm_max", worst_norm["node"]),
            ("worst_dof_norm_max", worst_norm["dof"]),
            ("max_abs_error_over_nodes_dofs", max(finite_max_abs) if finite_max_abs else float("nan")),
            # Primary comparison DOF used by Example4_cmp.m figures 1-3.
            ("max_relative_l2_error_dof1_over_nodes",
             max(r["relative_l2_error"] for r in dof1)),
            ("max_normalized_max_abs_error_dof1_over_nodes",
             max(r["max_abs_error_over_ddm_peak"] for r in dof1)),
            # Translational DOFs 1 and 2 only.
            ("max_relative_l2_error_dof1_2_over_nodes",
             max(r["relative_l2_error"] for r in dof12)),
            ("max_normalized_max_abs_error_dof1_2_over_nodes",
             max(r["max_abs_error_over_ddm_peak"] for r in dof12)),
        ]))

err_path = os.path.join(RESULTS, "error_table.csv")
with open(err_path, "w", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
    w.writeheader()
    for r in rows:
        w.writerow(r)

sum_path = os.path.join(RESULTS, "summary_by_parameter_perturbation.csv")
with open(sum_path, "w", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(summary_rows[0].keys()))
    w.writeheader()
    for r in summary_rows:
        w.writerow(r)


# ---------------------------- minimal SVG plotting ----------------------------
W, H = 1000.0, 540.0
ML, MR, MT, MB = 95.0, 25.0, 55.0, 65.0
PW = W - ML - MR
PH = H - MT - MB


def nice_ticks(vmin, vmax, n=6):
    if not np.isfinite(vmin) or not np.isfinite(vmax) or vmin == vmax:
        return [vmin]
    span = vmax - vmin
    raw = span / float(n)
    mag = 10.0 ** math.floor(math.log10(raw))
    norm = raw / mag
    if norm < 1.5:
        step = 1.0 * mag
    elif norm < 3.0:
        step = 2.0 * mag
    elif norm < 7.0:
        step = 5.0 * mag
    else:
        step = 10.0 * mag
    start = math.ceil(vmin / step) * step
    out = []
    v = start
    while v <= vmax + 1e-12:
        out.append(0.0 if abs(v) < 1e-15 else v)
        v += step
    return out


def fmt(v):
    if v == 0:
        return "0"
    a = abs(v)
    if a >= 1e4 or a < 1e-3:
        return "%.2e" % v
    if a >= 100:
        return "%.0f" % v
    if a >= 1:
        return "%.2f" % v
    return "%.3g" % v


def svg_header():
    return ('<?xml version="1.0" encoding="UTF-8"?>\n'
            '<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" '
            'viewBox="0 0 %d %d">\n'
            '<rect width="100%%" height="100%%" fill="white"/>\n' % (W, H, W, H))


def text(x, y, s, size=12, anchor="start", weight="normal", rotate=None):
    tr = ' transform="rotate(%s %s %s)"' % (rotate, x, y) if rotate is not None else ""
    return ('<text x="%.1f" y="%.1f" font-family="Segoe UI, Arial, sans-serif" '
            'font-size="%d" font-weight="%s" text-anchor="%s"%s>%s</text>\n'
            % (x, y, size, weight, anchor, tr, escape(str(s))))


def draw_line_plot(path, title, xlabel, ylabel, series,
                   xlim=None, ylim=None, logx=False, logy=False,
                   xticks=None, yticks=None):
    allx = np.concatenate([np.asarray(s["x"]) for s in series])
    ally = np.concatenate([np.asarray(s["y"]) for s in series])
    if logx:
        allx = allx[allx > 0]
    if logy:
        ally = ally[np.isfinite(ally) & (ally > 0)]

    if xlim is None:
        x0, x1 = float(np.min(allx)), float(np.max(allx))
        if x0 == x1:
            x0, x1 = x0 - 1, x1 + 1
        if not logx:
            pad = 0.03 * (x1 - x0)
            x0, x1 = x0 - pad, x1 + pad
    else:
        x0, x1 = xlim
    if ylim is None:
        y0, y1 = float(np.min(ally)), float(np.max(ally))
        if y0 == y1:
            y0, y1 = y0 - 1, y1 + 1
        if not logy:
            pad = 0.08 * (y1 - y0)
            y0, y1 = y0 - pad, y1 + pad
    else:
        y0, y1 = ylim

    if xticks is None:
        xticks = ([10 ** k for k in range(int(math.floor(math.log10(x0))),
                                           int(math.ceil(math.log10(x1))) + 1)]
                  if logx else nice_ticks(x0, x1))
    if yticks is None:
        yticks = ([10 ** k for k in range(int(math.floor(math.log10(y0))),
                                           int(math.ceil(math.log10(y1))) + 1)]
                  if logy else nice_ticks(y0, y1))

    def sx(x):
        if logx:
            return ML + (math.log10(x) - math.log10(x0)) / (math.log10(x1) - math.log10(x0)) * PW
        return ML + (x - x0) / (x1 - x0) * PW

    def sy(y):
        if logy:
            return MT + PH - (math.log10(y) - math.log10(y0)) / (math.log10(y1) - math.log10(y0)) * PH
        return MT + PH - (y - y0) / (y1 - y0) * PH

    out = [svg_header()]
    out.append('<rect x="%.1f" y="%.1f" width="%.1f" height="%.1f" fill="none" stroke="#333" stroke-width="1"/>\n'
               % (ML, MT, PW, PH))

    for tv in xticks:
        if tv < x0 - 1e-12 or tv > x1 + 1e-12:
            continue
        X = sx(tv)
        out.append('<line x1="%.1f" y1="%.1f" x2="%.1f" y2="%.1f" stroke="#e6e6e6" stroke-width="1"/>\n'
                   % (X, MT, X, MT + PH))
        out.append(text(X, MT + PH + 20, fmt(tv), 12, "middle"))
    for tv in yticks:
        if tv < y0 - 1e-12 or tv > y1 + 1e-12:
            continue
        Y = sy(tv)
        out.append('<line x1="%.1f" y1="%.1f" x2="%.1f" y2="%.1f" stroke="#e6e6e6" stroke-width="1"/>\n'
                   % (ML, Y, ML + PW, Y))
        out.append(text(ML - 10, Y + 4, fmt(tv), 12, "end"))

    if not logy and y0 <= 0 <= y1:
        Y = sy(0)
        out.append('<line x1="%.1f" y1="%.1f" x2="%.1f" y2="%.1f" stroke="#888" stroke-width="1"/>\n'
                   % (ML, Y, ML + PW, Y))

    dash_map = {None: "", "dash": ' stroke-dasharray="10,5"',
                "dot": ' stroke-dasharray="2,4"',
                "dashdot": ' stroke-dasharray="10,4,2,4"'}

    for s in series:
        x = np.asarray(s["x"], dtype=float)
        y = np.asarray(s["y"], dtype=float)
        keep = np.isfinite(y)
        if logx:
            keep &= (x > 0)
        if logy:
            keep &= (y > 0)
        x, y = x[keep], y[keep]
        if x.size > 2600:
            stride = int(math.ceil(x.size / 2600.0))
            x, y = x[::stride], y[::stride]
        pts = " ".join("%.1f,%.1f" % (sx(a), sy(b)) for a, b in zip(x, y))
        out.append('<polyline fill="none" stroke="%s" stroke-width="%.1f"%s points="%s"/>\n'
                   % (s["color"], s.get("width", 1.4), dash_map.get(s.get("dash")), pts))

    # legend, top-left inside the axes
    lx, ly = ML + 12, MT + 12
    out.append('<rect x="%.1f" y="%.1f" width="230" height="%d" fill="white" '
               'fill-opacity="0.88" stroke="#bbb"/>\n' % (lx, ly, 20 * len(series) + 8))
    for i, s in enumerate(series):
        yy = ly + 17 + 20 * i
        out.append('<line x1="%.1f" y1="%.1f" x2="%.1f" y2="%.1f" stroke="%s" stroke-width="%.1f"%s/>\n'
                   % (lx + 8, yy - 4, lx + 48, yy - 4, s["color"], s.get("width", 1.4),
                      dash_map.get(s.get("dash"))))
        out.append(text(lx + 56, yy, s["label"], 11))

    out.append(text(ML + PW / 2.0, 28, title, 15, "middle", "bold"))
    out.append(text(ML + PW / 2.0, H - 18, xlabel, 13, "middle"))
    out.append(text(18, MT + PH / 2.0, ylabel, 13, "middle", rotate=-90))
    out.append("</svg>\n")

    with open(path, "w", encoding="utf-8") as f:
        f.write("".join(out))


# Curves: DDM and the four FFD estimates, nodes 9/14/19, DOF 1 and 2.
styles = [
    ("#000000", None, 1.8, "DDM"),
    ("#d62728", "dash", 1.3, "FFD eps=0.01"),
    ("#2ca02c", "dash", 1.3, "FFD eps=0.001"),
    ("#1f77b4", "dash", 1.3, "FFD eps=0.0001"),
    ("#ff7f0e", "dot", 1.5, "FFD eps=0.00001"),
]

for pname, meta in PARAMS.items():
    for node in NODES:
        for dof in (1, 2):
            col = col_for(node, dof)
            ddm_all = load(os.path.join(OUT, meta["ddm_prefix"].format(node)))
            ddm = ddm_all[mask, dof]
            series = [{"x": t[mask] - 3.0, "y": ddm, "color": styles[0][0],
                       "dash": styles[0][1], "width": styles[0][2], "label": styles[0][3]}]
            for k, eps in enumerate(PERTURBATIONS):
                ffd_all = load(os.path.join(OUT, meta["ffd_prefix"].format(k + 1)))
                ffd = (ffd_all[mask, col] - base[mask, col]) / meta["delta"](eps)
                series.append({"x": t[mask] - 3.0, "y": ffd, "color": styles[k + 1][0],
                               "dash": styles[k + 1][1], "width": styles[k + 1][2],
                               "label": styles[k + 1][3]})
            safe = pname.split(" (")[0].replace(" ", "_")
            draw_line_plot(
                os.path.join(PLOTS, "%s_node%d_dof%d.svg" % (safe, node, dof)),
                "%s - node %d - DOF %d" % (pname, node, dof),
                "Time after gravity steps [s]",
                "Sensitivity of u (DOF %d)" % dof,
                series,
            )

# Summary error-versus-perturbation plots (log-log, worst over nodes/DOFs).
for pname in PARAMS:
    for metric, mlabel in (("max_relative_l2_error_over_nodes_dofs", "max relative L2 error"),
                           ("max_normalized_max_abs_error_over_nodes_dofs", "max |error| / peak |DDM|")):
        sel = [r for r in summary_rows if r["parameter"] == pname]
        series = [{"x": [r["perturbation"] for r in sel],
                   "y": [r[metric] for r in sel],
                   "color": "#000000", "dash": None, "width": 1.6,
                   "label": mlabel}]
        safe = pname.split(" (")[0].replace(" ", "_")
        draw_line_plot(
            os.path.join(PLOTS, "error_vs_perturbation_%s_%s.svg" % (safe, metric)),
            "%s: %s versus perturbation" % (pname, mlabel),
            "Perturbation size (relative)",
            mlabel,
            series, logx=True, logy=True,
            xticks=PERTURBATIONS,
        )

with open(os.path.join(RESULTS, "method_and_definitions.txt"), "w") as f:
    f.write(__doc__)

print("rows written:", len(rows))
print("summary rows:", len(summary_rows))
print("error table:", err_path)
print("summary:", sum_path)
for r in summary_rows:
    print("%-38s eps=%-9g dof1_rel_l2=%.6g dof1_norm_max=%.6g all_dof_rel_l2=%.6g" % (
        r["parameter"], r["perturbation"],
        r["max_relative_l2_error_dof1_over_nodes"],
        r["max_normalized_max_abs_error_dof1_over_nodes"],
        r["max_relative_l2_error_over_nodes_dofs"]))
