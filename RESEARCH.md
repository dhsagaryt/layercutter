# Design research and implementation choices

## Studio 4 review · 18 December 2026

I reviewed documented workflows from four tools and checked where the prior editor made those tasks difficult. This is a feature comparison. No common dataset was scored across these products.

| Workflow and official reference | Gap in the previous release | Studio 4 implementation |
|---|---|---|
| [Photoshop selection and mask refinement](https://helpx.adobe.com/photoshop/desktop/make-selections/refine-modify-selections/refine-your-selection-and-mask.html) | Bright backgrounds could conceal small missing areas. | A variable red overlay on the original joins greyscale and the comparison divider. |
| [Photoshop layer export](https://helpx.adobe.com/photoshop/desktop/save-and-export/export-files-to-different-formats/export-layers-as-files.html) | A source crop could be reused, but rebuilding positions took another manual step. | Export a stack of equal-size transparent artboards. A separate optional JSON file records geometry and layer settings. |
| [Photopea masks](https://www.photopea.com/learn/masks) and [layer styles](https://www.photopea.com/learn/layer-styles) | Placed images required a separate extraction session. PSD masks disappeared after a transform. | A placed image has an independent mask. The PSD stores the transformed mask separately from source alpha. A shadow is an editable setting in the project and a separate raster layer in the PSD. |
| [remove.bg Magic Brush](https://www.remove.bg/help/a/how-to-use-magic-brush) | A second light correction could leave the first result unchanged. | A continuous stroke uses the highest local coverage once. Lifting the brush and painting again builds on the prior alpha. Guided marks and ordinary brushes are separate tools. |
| [Photoroom batch editing](https://help.photoroom.com/en/articles/14178650-how-to-edit-a-batch-of-images-workflow-web-app) | Batch cutouts varied in size and the preview omitted trim, padding and the AI result. | A common canvas, consistent margins, backdrop and on-demand first-file check support product catalogues and social posts. |

### Why solid lettering gets its own mode

A known foreground colour F over a known background B gives a simple estimate of fractional pixel coverage. For source colour C, project C − B onto F − B, divide by the squared length of F − B and clamp the result to [0, 1]. The cutout uses F as the new RGB and the estimate as its alpha. Calculations use the browser’s 8-bit channel values. This fits a simple, single-colour antialiased graphic. Distinct inks, paper textures, unknown gamma, JPEG ringing, shadows and gradients violate that assumption. A wrong ink sample can recolour the whole graphic. Switch to ordinary colour removal for multicolour art.

### What stays editable

[SVG text](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Element/text) can retain typed content even when the reader lacks the font. Matching typography still requires matching installed fonts. Rasterised lettering from a reference remains pixels. PSD source alpha and mask are resampled at the final transform. The project keeps original assets and placement for further changes. The [verification notes](TESTING.md) explain the controlled cases and the limits of the results.

## Foundation from Studio 3

| Workflow | Finding | Studio 3 decision |
|---|---|---|
| Extracting a graphic | Changing source coordinates also changes which pixels are sampled. | Keep a fixed source and a separate transform for placing a cutout. |
| Cutting out a photograph | A colour key works poorly when foreground and background share tones. | Add a local subject estimate, edge-aware upsampling and brush correction. Preserve the original reference. |
| Checking accuracy | A white preview hides light fringes. A black one hides dark fringes. | Combine checkerboard, white, black, grey and pink preview backgrounds with a comparison divider and greyscale inspection. |
| Reusing an ornament | Raster enlargement cannot give an editable outline. | Trace opaque contours, retain holes and simplify the path. Offer single-colour SVG alongside the native PNG. |
| Production work | Designers often need the same operation on many product images. | Batch-process up to 50 files, bundle as a ZIP and report failures. Keep the active design separate. |
| Revising a design | A layered document can be edited beyond the original extraction session. | Save the full project, restore a local draft and export named PSD layers, cutouts, layout images and a size-controlled PDF. |
| Hosting publicly | A static host cannot securely store a secret API key in JavaScript. | Serve model files locally. Run inference, project saving and export in the visitor’s browser. |

## References used for decisions

- [Adobe on fine-tuning layer masks](https://helpx.adobe.com/lt/photoshop/how-to/fine-tune-layer-masks.html) informed the reversible brush corrections. [Adobe on smart guides](https://helpx.adobe.com/photoshop/desktop/use-grids-measurement-guides/alignment-grids-guides/work-efficiently-with-smart-guides.html) informed alignment feedback and snapping.
- [GIMP’s fuzzy selection guide](https://docs.gimp.org/3.0/en/gimp-tool-fuzzy-select.html) explains connected colour selection. Studio separates connected edges, all matching pixels and a local wand.
- [Inkscape tracing guidance](https://inkscape-manuals.readthedocs.io/en/1.3/tracing-an-image.html) helps distinguish tracing a silhouette from reconstructing source artwork. Studio traces the final alpha boundary with one fill colour.
- [Photoshop file format](https://www.adobe.com/devnet-apps/photoshop/fileformatashtml/) informed the 8-bit RGB writer, named pixel layers, opacity, PackBits data and optional masks. Test a sample in your specific editor before a print handoff.
- [U²-Net](https://github.com/xuebinqin/U-2-Net), [the rembg U2NetP implementation](https://github.com/danielgatis/rembg/blob/main/rembg/sessions/u2netp.py) and [published model checksum](https://huggingface.co/nfa04/u2netp-onnx) informed the compact saliency model and input normalisation. It estimates a prominent subject at 320 × 320 and applies that mask at source size. A colour-aware upsampling step can improve edge placement. It can lose fine text, transparent items, hair or small secondary subjects. Use the colour key for flat graphics and inspect the result at 100%.
- [ONNX Runtime web deployment](https://onnxruntime.ai/docs/tutorials/web/deploy.html) and [runtime flags](https://onnxruntime.ai/docs/tutorials/web/env-flags-and-session-options.html) informed the single-threaded, same-origin Wasm runtime. This avoids a dependency on external inference services.
- [MDN service workers](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers), [IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API) and [clipboard writing](https://developer.mozilla.org/en-US/docs/Web/API/Clipboard/write) cover the browser features used for caching, recovery and copying. Browser permissions affect availability.
- [GitHub Pages deployment settings](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) and [usage limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) informed the docs directory, project-relative asset paths and commercial-hosting guidance.

## Practical boundaries

The model predicts which pixels probably belong to the main subject. It does not identify every object as a separate semantic layer, perform OCR, rebuild a font, reveal covered artwork or generate a clean background behind an object. Auto split uses spatial grouping on a plain or transparent background. Use multiple crops for overlapping objects. The layered project preserves user edits and can reproduce a composition made in Studio.

## Bundled components

The icon paths use Lucide. See docs/LUCIDE-LICENSE.txt. The AI runtime is Microsoft ONNX Runtime Web 1.22.0. The U²-Net model by Xuebin Qin and colleagues is distributed in ONNX format through rembg. See docs/ai/SOURCES.txt and the included licence and third-party notice files. The portable HTML embeds the same notices. Preserve the notices when redistributing these components.
