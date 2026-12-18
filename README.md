# Layer Cutter Studio 4.0

Extract a design element from an image, correct its edges and arrange the result on a new artboard. All image processing runs in your browser. The included AI model works on the device. No account, external AI service, API key or database is required.

**New in this release** — [Review and changes](REVIEW.md) · [Verification](TESTING.md) · [Hosting instructions](HOSTING.md) · [Design research](RESEARCH.md)

## Try it in one minute

1. Extract the whole ZIP. Open **portable/Layer-Cutter.html** in a current desktop version of Chrome or Edge. It already contains the model.
2. On the practice label choose **Cutout → Compare**. Move the divider, try the black and white preview dots, then choose **Layout**. Drag the lotus and rotate it using the circular handle. **Source** still shows its original position.
3. Choose **Open → examples/Ivory-Label.layercut** for a finished 1080 × 1350 design. Select “Small batch” in the layer list, change the words in **Arrange** and watch the preview. Click outside the field to finish. Try **Export → Layout SVG** and compare it with **Layout PNG**.
4. Open your own PNG, JPG or WebP. Draw a box around the detail or use the **+** beside Layers for the full image. Follow the table below.

**Hosting** is ready. Publish the **docs/** folder. See [HOSTING.md](HOSTING.md) for exact GitHub Pages, cPanel, web server and local preview steps. The other folders are for your computer or repository.

On a phone or tablet up to 935 CSS pixels wide, tap **Layers** to add elements or choose **Edit** or **Arrange** for the selected layer. Tap **Canvas** to dismiss a panel. Swipe across the tool strip or use its arrow. Two fingers pan and zoom. Use the half-circle in the top bar for dark mode. On a desktop, **F** toggles side panels and **Escape** restores them. The theme is stored in the browser where available.

## Choose the right extraction method

| Reference | First pass | How to improve it |
|---|---|---|
| A sheet of decorative elements | Auto split | Pick the background in the preview. Reduce grouping for nearby items. Lower minimum area to keep small dots. |
| One solid ink on a flat colour | Box → Background → Single-ink logo or text | Sample the backdrop with the eyedropper. Choose Sample ink and click the solid interior of a stroke. Check fine edges over black and white. |
| Multicolour logo or icon | Box, then Auto pick | Choose Remove all matches to open gaps in lettering. Sample additional shades if the background varies. |
| Plate of food, person or product photo | Box, then Select subject · AI | Leave breathing room around the subject. Check Compare over black and white. Adjust Follow source edges, then use Erase and Restore. |
| Object blends into its surroundings | Guided | Paint green inside the subject and red over the unwanted areas. Keep strokes away from the edge. Add marks for missed tones. |
| Product centred on a simple backdrop | Guide from centre | The automatic marks assume the centre should stay and the rim should go. Correct either set of marks manually. |
| Straight-edged packaging | Polygon | Click each corner, then Enter. Adjust moves individual points. Hold M to inspect source pixels. |
| Organic shape | Lasso | Draw around it, release and use Adjust to move the resulting points. |
| Many product images | Batch | Choose up to 50 images. Use edge colour on studio shots or AI subject for varied backgrounds. Inspect the ZIP before delivery. |

## Finish the mask

- **Source** changes the crop and anchors all brush strokes to the original pixels. Moving this box changes what gets extracted. Select **Layout** to move a finished cutout.
- **Cutout** shows final transparency. Compare places the reference on the left of the divider. Turn Compare off for brush work. Preview dots change the inspection background only.
- **Mask** shows retained pixels in white and removed pixels in black. Click **B&W** to toggle the red overlay. Set the overlay strength to see the photo through it. The Wand operates on a connected area. Erase and Restore accept size, hardness and strength. Two separate 50% erase passes leave about one quarter of an opaque region.
- **Clear mask** removes colour keys, AI, guided marks, split boundaries, local brush and wand edits, and edge adjustments. It keeps your crop geometry, colour grading and placement. Undo restores your prior selection.
- **Refine edges** can shrink or expand the selection, feather it, increase contrast, remove isolated specks or invert the mask within the crop. Check fine dots and thin strokes before increasing speck removal. The cleaner can remove genuine details.
- AI, colour keys, guided marks and geometry can intersect. If a result looks unexpectedly empty, undo or clear unused methods. The additional sampled shades use the main tolerance. Fringe cleanup uses the main key colour.
- **Colour** changes brightness, contrast, saturation and tint after masking. Solid tint is handy for turning a decorative border into a single brand colour. Click any source swatch to copy its HEX value or save the palette as CSS.

## Arrange and reuse

1. Use **Artboard** to choose a square, portrait, story, wide, 4 × 3 in card, A4, A3 or custom size. Choose a background colour or transparency. Proportional fit scales the whole composition, including locked layers. New blank project starts fresh.
2. In **Layout**, drag a visible layer. Drag a corner for proportional scaling or the top circle to rotate. The X and Y fields refer to the top left of the original layer before rotation and scaling. Transforms occur around the centre.
3. Use **Snap**, **Thirds**, **Safe 5%** and **Preview**. The guides stay out of exports. Hold Alt to bypass snap or Shift for 15° rotation. Arrow keys move by 1 px and Shift + arrow by 10 px. Use the six alignment buttons for exact artboard alignment.
4. **Image** places one or more photos as layers. Select a placed photo and choose **Extract** to mask it at its own pixel resolution, then **Arrange** to reposition it. **Open**, a file drop or pasting an image starts another project. Save first.
5. Add editable multiline text and shapes including a star, seal, ellipse, rectangle and diamond. Fonts are local. Install the same fonts on a second computer for consistent typography. Inspect Bengali and other complex scripts on the target machine.
6. A drop shadow under **Arrange** has its own offset, colour, blur and opacity. Shadows appear in the layout. The individual source PNG stays clean.\n7. Search, duplicate, hide or lock layers. Drag a row onto another to reorder it or use the arrows. Lock protects direct edits. Visibility controls the layout and multi-layer PNG export.

## Prepare a product batch

1. Open **Layers → Batch** and select up to 50 pictures. Choose **Connected edges** for consistent studio backgrounds, **All matches** for gaps in simple graphics, **AI subject** for mixed scenes or **Keep background** for resizing.
2. Keep **Trim transparent borders** on for close subject framing. Choose **Native size** to preserve the cutout pixels or select a square, 4∶5, 3∶4, story, landscape, wide or 2000 × 2000 product preset. Choose transparent, white or a solid background.
3. **Padding** adds space on each side at native size. With a preset, it specifies the minimum margin. Content is centred and fitted proportionally. Small sources may be enlarged.
4. The fast preview is approximate. **Check first cutout at export settings** processes the first original with the same pipeline as the download, then scales it to fit the preview. With AI this button loads and runs the model. Inspect other files after export.
5. Choose **Download PNGs as ZIP**. Files are processed one at a time. A failed item appears in Skipped.txt when other files succeed. Cancellation leaves the active project alone.

## Save your work

**Ctrl+S** downloads a .layercut project with the reference, placed images, edits and artboard. Studio 4 reads version 2, 3 and 4 projects. It saves version 4. Older brush strokes retain their earlier strength behaviour. Keep the old file if you still use the older editor. Text, shapes and transforms remain editable in the project.

The history icon opens **Local recovery**. It is off initially. When enabled, one browser-local copy is replaced after about 1.7 seconds without edits. A new design can overwrite the prior draft. Private windows, clearing site data or a storage quota can remove it. Use Save project for important work.

## Pick an export

| Format | What the file contains |
|---|---|
| PNG | Selected layer before layout transforms, including its colour changes. Optional trim, padding and 1×, 2× or 4× scale. |
| ZIP | Visible layers as numbered PNGs, ordered from bottom to top. Enable **Align each PNG** for layout positions, transforms, shadows and layer opacity. Optional Layers.json records positions, dimensions, colours and text. |
| Mask | Selected layer’s final pixel opacity in greyscale before layout opacity. |
| SVG trace | One editable, solid-colour silhouette with inner holes. Start with a transparent cutout. Change threshold or simplification to refine the path. |
| Layout SVG | Every visible layer in a named group. New type stays as live SVG text, geometric shapes stay vectors, and cutouts, placed photos and shadows are embedded PNGs. Fonts are referenced by name. |\n| Layout PNG | Full arrangement with rotation, scaling, opacity, blends and artboard background. |
| JPEG | Finished layout with quality control. Transparent areas appear white. |
| WebP | Finished layout with quality control and optional transparency. |
| PSD | Artboard with named pixel layers, visibility, opacity and blends. Cutouts and placed photos can retain editable masks after rotation, scaling and flipping. Shadows are separate pixel layers. Type and shapes are rasterized. The editor exports PSD and opens its own .layercut files. |
| Print PDF | One lossless raster RGB page sized by the artboard pixels and chosen ppi. White paper shows through transparent areas. |

**To reassemble a design in a different editor**, choose ZIP with **Align each PNG to the full artboard**. Stack files with equal dimensions at the same origin, starting with 01 at the bottom. Add the background separately. Each PNG already contains the layer’s opacity and any shadow. Apply non-normal blend modes manually. Aligned files clip at the board boundary. If you export individual source crops with **Full source for crops**, the art stays at the reference position. Placed photos, text and shapes use their own size in this source mode.

**Output resolution**\n\nLayout PNG, JPEG, WebP and aligned PNGs at 2× or 4× redraw new shapes and type at the output size. Photos are sampled from the working cutout. Single-layer PNG, mask and unaligned ZIP enlargements use Lanczos interpolation in premultiplied alpha. Start at 1× for clean extraction. Layout SVG is useful if the recipient needs to change type. Font substitution and blend support can change the look, so supply a Layout PNG proof for comparison.

At 300 ppi, 1200 × 900 px produces a 4 × 3 inch PDF. Confirm the print shop’s bleed and colour requirements. The PDF has no crop marks, bleed generation, ICC profile, vector text or CMYK conversion. SVG trace does not recreate gradients. A larger interpolated PNG cannot reconstruct missing detail.

**Privacy when sharing** — A project contains its source. PSD masks and the hidden reference may reveal removed pixels. SVG can contain off-board content and editable text, and a ZIP manifest can contain layer names and text. Send a flattened Layout PNG when the recipient should see only the visible design.

## Shortcuts and limits

| Action | Shortcut |
|---|---|
| Open, save, export | Ctrl+O, Ctrl+S, Ctrl+Enter |
| Undo, redo, duplicate | Ctrl+Z, Ctrl+Shift+Z, Ctrl+D |
| Box, oval, polygon, lasso | B, O, P, L |
| Adjust, layout, add text | V, A, T |
| Guided, wand, sample colour | G, W, I |
| Erase, restore, brush size | E, R, [ and ] |
| Zoom, fit, 100%, pan | Wheel, 0, 1, hold Space and drag |
| Toggle side panels, exit focus mode | F, Esc |\n| Complete path, cancel, help | Enter, Esc, ? |

The main image and artboard each support 32 MP and 12,000 px per side. Projects support 100 layers, 50 undo steps and up to 48 MP of placed image assets including retained copies during a session. PNG and web exports are capped at 36 MP and 16,000 px per side. Budget 82 MP total for PSD layer bounds, including shadows, background and reference. Batch ZIP output is limited to about 400 MB before overhead. Available device RAM can impose smaller practical limits. Use a desktop for large projects.

A flattened image contains the visible result. Studio estimates masks and samples colours. It cannot reveal hidden artwork, recover an exact font file or reconstruct the original creator’s editable document. Use a source you have permission to reuse and keep the original design file when available.

See [RESEARCH.md](RESEARCH.md) for the design decisions and technical references, and [TESTING.md](TESTING.md) for reproducible checks.
