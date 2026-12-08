# Experimental IFC-to-OpenSees earthquake workflow

This package is separate from the original OpenBIMtoFEM repository. It does not overwrite or modify that repository.

## Purpose

Prepare an IFC-derived tetrahedral solid model for OpenSees earthquake time-history analysis, while preserving IFC GlobalIds in audit tables and explicitly flagging missing engineering data.

## Important limitations

- The supplied STEP writer labels solids by **material name**, not by IFC GlobalId. Analytical elements therefore map to material groups and candidate GlobalIds, not one-to-one to a single IFC element.
- The IFC model is a linear-elastic `FourNodeTetrahedron` continuum with `-ndm 3 -ndf 3`. It has no rotational DOFs, beam/section forces, reinforcement, joint stiffness or diaphragm model.
- No damping ratio is present in the IFC. Damping must be supplied in the configuration; the bundled diagnostic explicitly uses no damping and is not an engineering result.
- The bundled acceleration file is a synthetic numerical pulse, not an earthquake record.
- Example 4 validates the dynamic **procedure** only. Its RC frame response is not comparable with this masonry/timber IFC aggregate.

## Files

- `ifc_to_earthquake.py` — workflow module and CLI.
- `verify_ifc_earthquake_outputs.py` — output verifier.
- `experimental_config.json` — diagnostic configuration.
- `test_acceleration_mm_s2.txt` — documented synthetic acceleration pulse.
- `validation/` — Example 4 procedure validation output.
- `outputs/` — IFC-derived diagnostic output.
- `..\..\03_IFC_TO_EARTHQUAKE_TEST_REPORT.md` — final test report.

## Commands

Run from any directory using the `pyoccenv` Python:

```powershell
$py = "C:\Rameen\Multi-Hazard Building Performance Assessment\_tools\Miniconda\envs\pyoccenv\python.exe"
$script = "C:\Rameen\Multi-Hazard Building Performance Assessment\03_RESULTS\IFC_to_Earthquake\ifc_to_earthquake.py"
```

IFC audit only:

```powershell
& $py -u $script audit
```

Example 4 procedure validation:

```powershell
& $py -u $script validate-example4
```

Full diagnostic run:

```powershell
& $py -u $script run --config "C:\Rameen\Multi-Hazard Building Performance Assessment\03_RESULTS\IFC_to_Earthquake\experimental_config.json" --out "C:\Rameen\Multi-Hazard Building Performance Assessment\03_RESULTS\IFC_to_Earthquake\outputs"
```

Verify outputs:

```powershell
& $py -u "C:\Rameen\Multi-Hazard Building Performance Assessment\03_RESULTS\IFC_to_Earthquake\verify_ifc_earthquake_outputs.py"
```

## Required user inputs for an engineering run

Before using this workflow for engineering demand estimation, supply:

1. A documented acceleration record with time and acceleration units, dt, and scale factor.
2. A damping model and ratio.
3. Confirmation of which IFC classes should be structural solids.
4. Confirmation or correction of unusual IFC densities such as `Stone = 255000 kg/m³` and `TimberBoard = 5600 kg/m³`.
5. Any reinforcement, connection, diaphragm or section data needed for a different element formulation.

Do not silently assign these values.
