# Layer Cutter Studio 4.0

Release review · 18 December 2026

**The quickest way to try the upgrade** is to open the portable editor and load [Ivory-Label.layercut](examples/Ivory-Label.layercut). The label uses eight editable layers. Click Saffron, choose Extract and inspect its single-colour mask. Then choose the lotus and open Arrange to adjust the shadow. Compare the [PNG proof](examples/Ivory-Label.png) and [SVG layout](examples/Ivory-Label.svg).

## What the review uncovered

| Earlier behaviour | Change in Studio 4 | How to check |
|---|---|---|
| Passing the 50% eraser twice over the same pixel could leave it at 50%. | Separate strokes now build up. Overlapping points within one stroke use the strongest coverage once. | On an opaque area, apply two separate half-strength strokes. About 25% opacity remains. |
| Reopening a project in Mask could leave Box active. | Reopened Mask and Cutout views start with Pan. | Save a project while viewing its mask. Reopen and drag. |
| Placed photos needed a second project to remove a background. | Each placed photo has its own on-device subject, colour, wand, guided and brush controls. | Add an Image, choose Extract, then return to Arrange. Move it and check the mask again. |
| The colour tolerance control could remove fine, pale lettering. | Single-ink separation estimates fractional coverage when the background and foreground are known. | Sample both colours, then view over white, black and the red mask overlay. |
| A resized or rotated source cut could lose its separate PSD mask. | Source alpha and editable mask channels are emitted at the transformed position. Shadows have separate layers. | Export PSD with masks enabled. Toggle a mask in a supporting editor to see the retained pixels. |
| Enlarging a finished layout softened newly drawn shapes and type. | 2× and 4× layout exports redraw text and geometry at the requested resolution and resample photo layers from their native cutouts. | Export a small circle at 4× and view it at actual size. |
| Individual PNGs could lose their placement in another editor. | Optional aligned PNGs share an artboard. A JSON file can list coordinates, text, colours and blend settings. | Stack the PNGs at the same origin in ascending numerical order. |
| The fast batch preview omitted trim and padding. AI mode showed only the source. | A scaled preview shows framing. A separate first-file check runs the exact export pipeline including AI. | Try 1080 × 1350 with 40 px padding and a solid backdrop. |
| The layer stack was below the working screen on a phone. | A bottom bar switches panels. Pinch to zoom. Swipe or use the arrow to reach more tools. | Try Layers, Canvas and Edit or Arrange. |

## Other changes worth trying

- **Layout SVG** preserves live type and vector shapes created in Studio. A separate **SVG trace** converts one cutout silhouette into a path.
- **Live text editing** groups changes during one editing session. **Undo** can revert the whole session after the field loses focus.
- **Mask review** offers a red removal overlay, greyscale view, before-and-after comparison, clickable sampling and an active mask summary.
- **Export checks** cover empty selections, off-board positions, zero opacity and PSD size limits. An otherwise successful PNG ZIP reports omitted empty layers in Skipped.txt.
- **Dark appearance** and **focus mode** give two ways to reduce visual distraction. Press F to toggle panels.
- **Local processing** works in both builds. The hosted AI downloads model and runtime files from your host on first use. The portable copy includes them.

## What still needs a designer

A photo contains only the visible composite. Automatic splitting works best on separated elements over simple backdrops. For overlapping artwork, select one subject at a time and inspect the result at 100%. Rebuild any concealed content separately. The AI uses a compact 320 × 320 subject estimate and can miss delicate hair, translucent objects, text or multiple competing subjects.

Studio cannot infer the original font file, hidden design layers or exact vector paths from a screenshot. Use the original editable file when available. Adding new text manually keeps it editable in the project and in Layout SVG. PSD type and shapes are raster layers. Print PDF is a single RGB image page. Arrange separate prepress work when a printer requires CMYK, bleed or crop marks.

## Before you publish

Use only [the website folder](docs/) as the public site. Save client files outside any public repository. Follow [the hosting guide](HOSTING.md) and check the site on the devices you plan to support. The [research](RESEARCH.md) compares documented workflows. The [test report](TESTING.md) covers release-specific evidence and remaining limits. There is no universal accuracy ranking against other editors.

