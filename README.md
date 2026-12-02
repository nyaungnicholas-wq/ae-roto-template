# AE Roto Template: Roto Brush 2 rotoscoping project builder for After Effects

An ExtendScript script for Adobe After Effects 2026 that builds a complete rotoscoping project (folders, comps, a four-tier matte merge, a QC comp and on-screen guide layers) in one run, ready for Roto Brush 2.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![After Effects 2026](https://img.shields.io/badge/After%20Effects-2026-9999FF.svg)](#install-and-use)
[![test](https://github.com/nyaungnicholas-wq/ae-roto-template/actions/workflows/test.yml/badge.svg)](https://github.com/nyaungnicholas-wq/ae-roto-template/actions/workflows/test.yml)

## What the script builds

```
<SHOT>_ROTO/
  00_FOOTAGE/          PLATES, REFERENCE, ELEMENTS
  01_COMPS/            SOURCE, PREP, PREP_CLEAN, GARBAGE, ROTO_CORE,
                      ROTO_EDGE, PROBLEM, ROTO_MASTER, QC, COMP
  02_TRACK/            <SHOT>_TRACK with a TRK_NULL_A null
  03_BAKED/            rendered matte sequences
  99_SOLIDS/
```

ROTO_MASTER stacks GARBAGE_DOWN using Stencil Alpha, then PROBLEM_FIX and ROTO_EDGE using Alpha Add, over ROTO_CORE. Every placeholder layer in the `_COMP` comp ships disabled so the template can never render a black frame.

## Features

- One script run creates the `<SHOT>_ROTO` folder tree and ten comps, sized from your active comp (width, height, pixel aspect, frame rate, duration).
- ROTO_MASTER merges garbage, core, edge and problem-fix mattes with Stencil Alpha and Alpha Add.
- A QC comp for difference and hole/leak checks, plus README guide layers inside the comps that walk the artist through each step.
- Placeholder layers ship disabled, so the template never renders a black frame.
- Warns when the project is above 8 bpc.
- Headless mode (`Build_On_Plate.jsx`) imports real footage from `plate.config.json` and saves an `.aep`.
- Retrofit scripts add the guide layers to comps that were not built from the template.
- A Node mock-DOM test harness (23 checks) and a real-AE smoke script.

It builds deterministic structure only. It does not paint Roto Brush strokes, propagate, freeze, or set the Levels channel dropdown. An empty Roto Brush & Refine Edge effect does nothing without painted strokes, and the Levels channel index is not stable across AE builds, so both are left to the artist and documented in the guide layers.

## Install and use

You need Adobe After Effects 2026. Node 18+ is only needed to run the tests.

1. Click **Use this template** (or download the ZIP) and unzip it anywhere. No install step; the `.jsx` files run from wherever they are.
2. In After Effects, open or create a project and select the comp that holds your plate.
3. Choose **File > Scripts > Run Script File...** and pick `Build_Roto_Template.jsx`.
4. Enter a shot name. The script builds the `<SHOT>_ROTO` tree shown above and shows a next-steps alert.
5. Then work in Roto Brush:
   1. Replace `SOURCE_PLACEHOLDER` in `<SHOT>_SOURCE` with your plate.
   2. Prep in `_PREP` (denoise, rolling shutter, contrast lift) and `_PREP_CLEAN` (denoise only).
   3. Draw garbage mattes in `_GARBAGE`.
   4. Paint Roto Brush 2 on `ROTO_CORE_TORSO` in `_ROTO_CORE` (duplicate it per body part), then refine in `_ROTO_EDGE` and fix trouble frames in `_PROBLEM`.
   5. Check the merge in `_ROTO_MASTER` and run QC in `_QC`.
   6. Bake approved mattes to `03_BAKED`, then composite in `_COMP` (relink `ROTO_SUBJECT` to the baked sequence).

Work Roto Brush at 8 bpc. To build headlessly against real footage, set the plate path in `plate.config.json` and run `Build_On_Plate.jsx`.

## Files

| File | What it does |
|------|-------------|
| `Build_Roto_Template.jsx` | The builder. Run via File > Scripts > Run Script File..., enter a shot name. Inherits width/height/pixelAspect/frameRate/duration from the active comp. |
| `Build_On_Plate.jsx` | Headless. Reads `plate.config.json`, imports real footage, runs the builder against it, wires the plate into the `_SOURCE` comp, saves an `.aep`. |
| `Retrofit_Readme_RotoCore.jsx` | Adds the ROTO_CORE README to an existing comp that was not built from the template. Idempotent. |
| `Retrofit_Readme_QC.jsx` | Adds the QC README to an existing comp. Idempotent. |
| `smoke_in_ae.jsx` | Full assertion run inside real After Effects. Quits cleanly when done. |
| `inspect_open.jsx` | Read-only report on the currently open project. |
| `quit_ae.jsx` | Closes AE without triggering a save prompt. |
| `test_roto_template.js` | 23-check Node harness with a mock After Effects DOM. |
| `control_original.jsx` | The pre-fix draft, kept as a regression fixture; the harness must keep FAILING it. |

## Running the tests

```bash
node test_roto_template.js                       # must print: ALL 23 CHECKS PASSED
node test_roto_template.js control_original.jsx  # must FAIL (15 of 23 checks fail)
```

The second command proves the checks are not vacuous: `control_original.jsx` is the pre-fix draft and the harness must keep rejecting it. CI runs both on every push.

For the real-AE tier, run `smoke_in_ae.jsx` via `AfterFX.exe -r` with the **8.3 short path**, because AE's `-r` silently does nothing when the script path contains a space. The Node harness caught structural bugs, but only the real-AE run caught these four: an AE Collection has no `.item()` method, `addNull()` also creates a solid footage item, Source Text `.value` is a TextDocument and not a string, and README text overflowing the comp frame. Run both tiers before shipping a rotoscoped shot downstream.

## How it works

`Build_Roto_Template.jsx` reads the active comp's settings, asks for a shot name, and inside one undo group creates the folders, comps, null, placeholder layers and text guide layers. `test_roto_template.js` loads the same `.jsx` into a Node `vm` sandbox with a mock After Effects DOM (CompItem, FolderItem, FootageItem, layers, blending modes) and asserts on the structure it builds.

## Troubleshooting

- Never force-kill `AfterFX.exe`. It leaves an unclean-shutdown flag and every later `-r` run is blocked by a modal with no log written, which looks exactly like the script hanging. Use `quit_ae.jsx`.
- After Effects cannot decode VP9 frame rate; `Build_On_Plate.jsx` fails cleanly with an explicit error rather than building a broken project.
- Work Roto Brush at 8 bpc; the builder warns if the project bit depth is higher.
- `AfterFX.exe -r` does nothing: the script path contains a space. Use the 8.3 short path.

## Contributing

Issues and pull requests are welcome. Before opening a PR, run both test commands above; the first must pass and the second must still fail. If you touch AE-specific behaviour, also run `smoke_in_ae.jsx` in real After Effects and say so in the PR.

## License

MIT, see [LICENSE](LICENSE). If this template saves you a roto setup, a star helps other artists find it.
