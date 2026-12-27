# Perspective Homography Calibration Plan

## Should the input camera be skewed/flattened?

**Yes — for the visual calibration preview and coordinate mapping, using a 3×3 projective homography (perspective transform), while keeping MediaPipe's input unwarped.**

1. **Why Homography > Affine Skew:** A laptop or tripod webcam views the piano at an angle, causing perspective foreshortening (the back edge of the keys appears narrower than the front edge). A 2-point affine transform cannot correct this, causing pitch drift on keys near the edges. A 3×3 homography `H` computed from 4 corners maps any trapezoid in camera space into an exact `[0, 1] × [0, 1]` flat rectangle.
2. **Important Constraint — Keep MediaPipe on the Raw Frame:** Do **not** feed the warped/flattened image into MediaPipe Hands. Perspective stretching distorts hand proportions and hurts landmark detection. Instead:
   - Run **MediaPipe Hands** on the **raw camera frame**.
   - Transform the 21 returned `(x, y)` landmarks through `H` into flattened keyboard space.
   - Use the flattened view **visually** during calibration so the user can verify that physical keys are straight and aligned with the virtual key grid.

## 3-Step Calibration Workflow

1. **Mark the Four Corners (Raw Camera View):** User clicks `Top Left`, `Top Right`, `Bottom Right`, `Bottom Left` on the live unwarped camera feed. Compute 3×3 homography `H` (camera → normalized `[0, 1] × [0, 1]` keyboard space) and `H⁻¹` (keyboard → camera space).
2. **Perspective-Corrected (Flattened) Preview:** Render a rectified top-down preview of the calibrated keyboard region using `H⁻¹` so the user sees their physical piano flattened horizontally, overlaid with the virtual white/black key grid.
3. **Fine-Adjust Markers to Finalize Location:** User drags the 4 corner handles (or switches between Raw + Flattened view) until the physical black-key groups snap cleanly onto the virtual black-key slots, then confirms.
