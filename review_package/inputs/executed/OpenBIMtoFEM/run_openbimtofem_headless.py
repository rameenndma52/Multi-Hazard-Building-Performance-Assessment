"""Headless compatibility driver for reproducing OpenBIMtoFEM.

This driver does not edit the original repository files. It applies only
runtime compatibility patches required by the current Python/Gmsh/ifcopenshell
versions, then executes Code.py from this results-copy directory.
"""

import os
import runpy
import sys

RESULTS_DIR = os.path.dirname(os.path.abspath(__file__))
os.chdir(RESULTS_DIR)
if RESULTS_DIR not in sys.path:
    sys.path.insert(0, RESULTS_DIR)

# 1. Matplotlib must not try to open a GUI backend on this headless run.
import matplotlib

matplotlib.use("Agg", force=True)

# 2. Gmsh visualization calls are optional inspection steps, not analysis
#    inputs. Replace only the blocking GUI event loop.
import gmsh


def _no_gui_run(*_args, **_kwargs):
    return None


if hasattr(gmsh, "fltk") and hasattr(gmsh.fltk, "run"):
    gmsh.fltk.run = _no_gui_run

# 3. Older ifcopenshell builds exposed USE_PYTHON_OPENCASCADE as a real
#    setting. Current builds may expose it as an invalid sentinel (-1) or not
#    at all. The original script only requires it to be accepted so that
#    create_shape() returns an OCC TopoDS geometry object.
import ifcopenshell.geom

_settings_probe = ifcopenshell.geom.settings()
if not hasattr(_settings_probe, "USE_PYTHON_OPENCASCADE"):
    type(_settings_probe).USE_PYTHON_OPENCASCADE = -1

# 4. If this ifcopenshell build returns a BRep string instead of a TopoDS
#    shape, convert it with pythonocc-core so the original STEP writer works.
try:
    from OCC.Core.BRepTools import breptools

    _original_create_shape = ifcopenshell.geom.create_shape

    def _compat_create_shape(settings, *args, **kwargs):
        product = _original_create_shape(settings, *args, **kwargs)
        geometry = getattr(product, "geometry", None)
        if isinstance(geometry, str):
            product.geometry = breptools.ReadFromString(geometry)
        return product

    ifcopenshell.geom.create_shape = _compat_create_shape
except Exception as exc:  # pragma: no cover - only used if OCC is unavailable
    print("BRep-to-TopoDS fallback disabled: {0}: {1}".format(type(exc).__name__, exc))

# 5. The original Code.py passes True to Gmsh helper functions to open the
#    GUI. Their GUI loops are already disabled above; also pass runGmsh=False
#    so no visualization state is created by those calls.
import ifc2ops_meshing as meshing

for _name in ("mesh_physical_groups", "fix_boundaries", "applyLoad", "meshing"):
    _original = getattr(meshing, _name, None)
    if _original is None:
        continue

    def _make_no_gui_wrapper(func):
        def _wrapper(*args, **kwargs):
            # The original scripts pass runGmsh as the third positional
            # argument. Replace it instead of adding a duplicate keyword.
            args = list(args)
            if len(args) >= 3:
                args[2] = False
            kwargs.pop("runGmsh", None)
            return func(*args, **kwargs)

        return _wrapper

    setattr(meshing, _name, _make_no_gui_wrapper(_original))

# 6. Gmsh 4.x get_boundary() defaults to oriented=False, while the original
#    fix_boundaries() logic depends on the oriented (signed) tags used by the
#    author's Gmsh version. Without signed tags, no downward-normal footing
#    surfaces are found and the "Fix" physical group is never created.
def _compat_fix_boundaries(gmshmodel, runGmsh=True):
    footing_tags = []
    for dim, tag in gmshmodel.getPhysicalGroups():
        name = gmshmodel.getPhysicalName(dim, tag)
        if "Footing" in name:
            footing_tags.extend(gmshmodel.getEntitiesForPhysicalGroup(3, tag))

    if not footing_tags:
        raise RuntimeError("No footing physical group found for fixed boundary creation")

    boundary = gmshmodel.getBoundary(
        [(3, tag) for tag in footing_tags], oriented=True, recursive=False
    )
    real_boundary = [tag for _dim, tag in boundary if tag < 0]

    to_fix = []
    for surface in real_boundary:
        normal = gmshmodel.getNormal(abs(surface), [1, 0, 0, 1])
        if normal[2] == -1 and normal[5] == -1:
            to_fix.append(abs(surface))

    if not to_fix:
        raise RuntimeError("No downward-normal footing surfaces found for Fix group")

    gmshmodel.addPhysicalGroup(dim=2, tags=to_fix, name="Fix")
    print("Fix surfaces: {0}".format(len(to_fix)))
    return gmsh.model


meshing.fix_boundaries = _compat_fix_boundaries

# 7. Optional diagnostic-only mode override. The original Code.py requests
#    300 eigen modes. Setting OPENBIMTOFEM_NMODES runs a smaller, explicitly
#    non-authoritative diagnostic without editing any original source file.
_mode_override = os.environ.get("OPENBIMTOFEM_NMODES")
if _mode_override:
    import openseespy.opensees as _ops

    _requested_modes = int(_mode_override)
    _original_eigen = _ops.eigen

    def _diagnostic_eigen(nmodes, *_args, **_kwargs):
        print(
            "DIAGNOSTIC eigen override: {0} -> {1} modes".format(
                nmodes, _requested_modes
            )
        )
        return _original_eigen(_requested_modes, *_args, **_kwargs)

    _ops.eigen = _diagnostic_eigen

print("OpenBIMtoFEM headless compatibility driver active")
print("Working directory: {0}".format(os.getcwd()))
print("Executing original Code.py from results copy")
runpy.run_path(os.path.join(RESULTS_DIR, "Code.py"), run_name="__main__")
