# Sketch Your City

[View the project poster](https://henryhoou.github.io/SketchYourCity/) · [Editor code](https://github.com/HenryHoou/SketchYourCity) · [Any2Building reconstruction code](https://github.com/HenryHoou/Any2Building)

This sketching course project turns building geometry into editable 3D line drawings. On the poster, drag the stadium roof, play the [30-second overview](assets/showcase/OverviewSketch.mp4) and three case studies, or explore 13 image pairs. Enlarge the architecture diagram and editor captures to inspect the individual strokes. The [A2 poster](assets/poster/SketchYourCity_Poster_A2.pdf) is ready to print. Drag the sketch in a study to orbit it. Select **Open editor** to enter the [3D workspace](https://henryhoou.github.io/SketchYourCity/#editor) directly. Use **City blocks** to explore Adelaide, Wellington or Tokyo.

## Sketching

- Switch between the original wireframe and the structural sketch. Both display lines only.
- Drag the background to orbit. Use the wheel or pinch to zoom. Shift-drag, right-drag or use two fingers to pan.
- Select a vertex or edge, choose an axis with X, Y or Z and drag. The inspector accepts numeric offsets. Use B to select several vertices.
- Use L to join two existing vertices or P to draw a freehand stroke. The inspector offers a plane facing the camera and three axis-aligned planes through the selection. Use V to return to selection mode.
- Use Delete, Ctrl/⌘ Z and Ctrl/⌘ Shift Z to delete, undo and redo.
- Export OBJ lines or JSON for 3D editing, or save the projected line art as SVG or PNG. JSON uses zero-based vertex indices. OBJ uses one-based indices. Neither export contains faces.

## Geometry and sources

The 23 scenes include ten precomputed [Any2Building](https://henryhoou.github.io/Any2Building/) reconstructions, ten individual reference buildings and three reference neighborhoods. Each sample identifies its source. The image-only and prior-assisted examples use paired reference geometry for sketching. The app does not run model inference.

Source triangles serve as a read-only depth reference. The editor computes adjacency, preserves boundaries and creases, removes coplanar diagonals, and clips hidden line intervals against projected triangles. The editable graph and its 3D exports contain only vertices and edges. Show hidden lines for a see-through view. Reimported line drawings have no occluding surface. Sample coordinates use relative model units.

## Local demo and development

Select **Overview** to return to the poster. Returning to the editor in the same tab preserves the current scene, imports and undo history. Sample edits persist in local browser storage, including those in the previously selected workspace. Export any changes to imported files before reloading or closing the tab.

Serve the repository root with `python3 -m http.server 8000 --bind 127.0.0.1` and open [the local site](http://127.0.0.1:8000/). Run `node tests/sketch.mjs` with Node 22 to check geometry, clipping, all sample views and line exports.

See the [license](LICENSE) and [third-party notices](THIRD_PARTY.md).
