# Roto Template (After Effects 2026)

One-click Roto Brush 2 rotoscoping project builder. Creates folders, comps, a four-tier matte merge, a QC harness, and README guide layers. It builds **deterministic structure only** — no Roto Brush strokes, propagation, freezing, or Levels channel dropdown are scripted. An empty "Roto Brush & Refine Edge" effect is meaningless without painted strokes and would be false automation; the Levels channel dropdown index is not stable across AE builds. Both are documented in README guide layers for the human artist.

## Quick start

You need Adobe After Effects 2026. Node 18+ is only needed to run the test harness.

1. Click **Use this template** (or download the ZIP) and unzip it anywhere.
2. In After Effects, open or create a project and select the comp that holds your plate.
3. Choose **File > Scripts > Run Script File...** and pick `Build_Roto_Template.jsx`.
4. Enter a shot name. The script builds the `<SHOT>_ROTO` folder tree and comps, sized to your footage.
5. Follow the README guide layers inside the comps to paint and refine the matte.

To build headlessly against real footage instead, set the plate path in `plate.config.json` and run `Build_On_Plate.jsx`.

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

## Verify

Two tiers, both required.

```bash
node test_roto_template.js
node test_roto_template.js control_original.jsx
```

The first command must pass all 23 checks. The second must FAIL — this proves the checks are not vacuous. For the real-AE tier, run `smoke_in_ae.jsx` via `AfterFX.exe -r` with the **8.3 short path**, because AE's `-r` silently does nothing when the script path contains a space. Both tiers matter: the Node harness caught structural bugs while only the real-AE run caught these four: an AE Collection has no `.item()` method, `addNull()` also creates a solid footage item, Source Text `.value` is a TextDocument and not a string, and README text overflowing the comp frame.

## Comp structure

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

## Gotchas

- Never force-kill `AfterFX.exe`. It leaves an unclean-shutdown flag and every later `-r` run is blocked by a modal with no log written, which looks exactly like the script hanging. Use `quit_ae.jsx`.
- After Effects cannot decode VP9 frame rate; `Build_On_Plate.jsx` fails cleanly with an explicit error rather than building a broken project.
- Work Roto Brush at 8 bpc; the builder warns if the project bit depth is higher.

Both verification tiers must pass before shipping a rotoscoped shot to downstream.

## License

MIT, see [LICENSE](LICENSE). If this template saves you a roto setup, a star helps other artists find it.
