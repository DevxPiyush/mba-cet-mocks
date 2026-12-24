# MBA CET Sectional Add-on

This ZIP contains only the drop-in sectional module and **populated question data** for the existing mock platform. There is no replacement website, PDF, or embedded PDF page.

## Insert into your existing app

Copy `sectionals.mjs`, `sectionals.css` and the complete `sectional-data/` folder into your existing site's public or dist directory. In your existing navigation, create a Sectionals page or tab and add a mount point:

```html
<div id="cet-sectionals"></div>
<script type="module">
  import { mountSectionals } from "./sectionals.mjs";
  await mountSectionals("#cet-sectionals");
</script>
```

If using a JS router, call `mountSectionals(element)` when entering that route, and call the returned object's `destroy()` on leaving it. Serve over HTTP (e.g. your existing development server), not by double-clicking a file:// URL. The module derives the data URL from its own location; alternatively pass `{ dataUrl: "/sectional-data/" }`.

For a pre-existing test runner, simply import `loadSectionalCatalog` and `loadSectional` from the module. The catalog lists all tests and metadata; `loadSectional("lr-01")` returns `{ meta, questions }`. The question objects include `prompt`, `choiceTexts` keyed by A–E, `answer`, `explanation`, `s` (LR/QA/VA/AR), `topic`, `difficulty`, `contextText` where needed, `tables` (headers and rows), `figures` and `choiceFigures` (relative SVG paths), and source/key provenance. The data uses the existing platform's VA section code for VARC.

You can optionally provide an `onComplete(report)` callback to connect your existing analysis/AI endpoint. The callback receives per-topic timing, accuracy and correct/attempted counts. The add-on itself does not need an API key and does not send answers to any remote service.

## Timers and scoring

LR 42 minutes, QA 34 minutes, VA/RC 30 minutes, AR 8 minutes. A full-mock review allowance is not added to separate sectional timers. Tests have +1 for correct, 0 for incorrect or unanswered. The fullscreen request occurs only after the instruction checkbox and Start button. The user may exit fullscreen through normal browser controls. Progress, timer deadline and submission are stored locally in the browser.

## Data and validation

`sectional-data/manifest.json` gives the actual and target topic/difficulty composition of each test, completion status and detected previous-mock overlap. `VALIDATION.json` contains the overall count, source coverage, rejection reasons and limitations. Use `node validate.mjs` to run structural checks.

Every question has a source answer label. This is **not** a claim that every coaching answer has been independently mathematically re-solved, or that all OCR wording/visuals have been manually cross-checked. Some source explanations were not recoverable as editable text. Complexity levels are estimated, not empirically calibrated. Exact duplicates have been excluded, and same-option near duplicates checked; new paraphrases and figure overlap across different publications cannot be guaranteed absent. Source questions used in existing full mocks may be reused where the fresh source pool is insufficient; these are marked. PDF scans and ambiguous/incomplete visual items have been excluded rather than inserting placeholders. Reconstructed figures are monochrome SVG traces of isolated diagram material, not whole PDF pages. The original source tables/diagrams that could not be cleanly transcribed were not guaranteed to be recovered.

This package is a study resource, not an official 2027 CET examination or official blueprint.
