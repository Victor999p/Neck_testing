# Changes Description — Engineering Breakdown (Before vs. After)

This document compares **Before vs. After** across resource lifecycle management, coordinate normalization, Head-to-Hip framing, kinematic formulas, and per-exercise anti-cheating guardrails in **`dresio_pose_js`**.

---

## 1. Idle Camera Auto-Stop & Inference Pause Mechanics (`useIdleCameraGuard.js`, `usePoseLandmarker.js`)

| Mechanism | Before | After |
| :--- | :--- | :--- |
| **Inactivity Detection** | Webcam stream and `requestAnimationFrame` inference ran indefinitely even if the user walked away | `useIdleCameraGuard` tracks webpage interactions (`click`, `pointerdown`, `keydown`, `touchstart`, and exercise module selection) with a configurable timeout (default **3 minutes / `180,000 ms`**, adjustable via UI selector) |
| **Hardware Shutoff (`MediaStreamTrack.stop()`)** | Camera LED stayed on continuously until the browser tab closed | On idle timeout, `stopCamera('idle_paused')` calls `stream.getTracks().forEach(track => track.stop())` and sets `video.srcObject = null`, immediately turning off the webcam hardware indicator light |
| **Inference Pause & CPU/GPU Relief** | Continuous 30 fps WASM/GPU pose inference | Cancels `requestAnimationFrame` (`cancelAnimationFrame`) on both idle timeout and tab switch (`document.hidden === true`), resuming cleanly on tab focus (unless already stopped by the idle timer) |
| **Recovery UX & Session Persistence** | N/A | Displays overlay banner (*"Camera paused due to inactivity — Click anywhere or press 'Resume Camera' to restart"*) with a one-click **Resume Camera** button that re-initializes the stream while preserving all completed session `results` |

---

## 2. Pixel Denormalization & Orientation Sign Normalization (`src/utils/kinematics.js`)

| Capability | Before | After |
| :--- | :--- | :--- |
| **Aspect-Ratio Denormalization** | Normalized `[0.0, 1.0]` coordinates distort angles and distances in 16:9 (`1280×720`) frames | All 33 MediaPipe Pose landmarks are scaled by `videoWidth` and `videoHeight` (`x_px = x * videoWidth`, `y_px = y * videoHeight`) in `denormalizeLandmarks()` before every angular or Euclidean computation |
| **Facing Sign (`facingSign`)** | Orientation-dependent sagittal angle signs flipped between left-facing and right-facing profiles | `isLeftFacing = nose.x < nearEar.x`; `facingSign = isLeftFacing ? -1 : 1`, guaranteeing positive flexion and negative extension gravity angles regardless of profile side |
| **Temporal Smoothing** | 12-frame buffer with higher phase lag during rapid head turns | Low-latency `5`-frame `SMOOTHING_WINDOW_FRAMES` and tuned `LandmarkOneEuroFilter` (`minCutoff = 1.5`, `beta = 0.015`) filtering denormalized `(x, y)` coordinates prior to `atan2`, paired with 20–30 frame baseline averaging (`theta0Deg`) in `buildNeutralBaseline()` |
| **Visual Mirroring vs. Math** | Coupling selfie mirroring to landmark coordinates risks inverting flexion/extension or swapping Left/Right rotation | CSS-only `transform: scaleX(-1)` applied to `<video>` and `<canvas>` during live webcam mode (with locally counter-flipped canvas labels); all kinematics (`facingSign`, `LEFT_EAR [7]` vs `RIGHT_EAR [8]`) operate strictly on unmirrored raw `videoWidth`/`videoHeight` coordinates |
| **MediaPipe Model & Thresholds** | `0.5` detection/presence/tracking confidence thresholds | `pose_landmarker_full` with `minPoseDetectionConfidence: 0.6`, `minPosePresenceConfidence: 0.6`, and `minTrackingConfidence: 0.6` |

---

## 3. Head-to-Hip Framing & Bilateral Midpoint Fallback (`src/utils/kinematics.js`)

| Dimension | Before (Full-Body Framing) | After (Head-to-Hip Framing · `1.0m – 1.5m`) |
| :--- | :--- | :--- |
| **Framing Requirement** | Required head (`0`) through ankles (`27`/`28`) visible (~2.5m–3.5m standing only) | Requires **Head-to-Hip** visibility (top of head/ears down to hips `23`/`24`, `headToHipHeightPx > 0.25 * videoHeight`), supporting seated or standing assessments at `1.0m – 1.5m` |
| **Tier-1 Primary Gate** | Near-side ear `visibility > 0.60` only | **Near-side ear (`7`/`8`) AND near-side hip (`23`/`24`) both require `visibility > 0.60`** in side view |
| **Tier-2 Midpoints & Unilateral Side Profile** | Bilateral midpoint averaging corrupted by occluded far-side jitter in `90°` side view | **`90°` Side Profile:** Strictly unilateral near-side landmarks (`nearEar` `7`/`8`, `nearShoulder` `11`/`12`, `nearHip` `23`/`24`, no midpoints). **`0°` Front View:** Bilateral `ShoulderMid` and `HipMid` (`> 0.50`) with near-side fallback |
| **Front-View Cranial Fallback** | Ears (`7`, `8`) | Automatic fallback to eyes (`2`, `5`) if either ear visibility drops below `0.60` |
| **Pixel-to-CM Scale (`pxToCm`)** | `subjectHeightCm / fullBodyPixelHeightAtNeutral` | **`upperBodyCm = subjectHeightCm * 0.48`** (default `170 cm` → `81.6 cm`); **`pxToCm = upperBodyCm / headToHipPixelHeightAtNeutral`** (`\|y_nearHip - y_nearEar\|` in side view) |

---

## 4. Kinematic Formulas & Red / Yellow / Green Thresholds (`src/modules/exercises/`)

| Code | Module File | View | Kinematic Equation | Green | Yellow | Red |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1.1** | `flexion.js` | Side (`90°`) | `rawAngle = atan2(sign * dx, -dy) * 180 / Math.PI` (`nearShoulder -> nearEar` vs vertical `(0, -1)`); `deltaAngle = rawAngle - theta0Deg` (`+°`) | `≥ 60°` | `45° – < 60°` | `< 45°` |
| **1.2** | `extension.js` | Side (`90°`) | `deltaAngle = rawAngle - theta0Deg` (`-°`); `extensionROM = -deltaAngle` | `≥ 60°` | `45° – < 60°` | `< 45°` |
| **1.3** | `protractionRetraction.js` | Side (`90°`, Two-Phase) | `X_cm = facingSign * (x_nose[0] - x_nearShoulder) * videoWidth * pxToCm` (plus `nearEar` secondary tracking); **Protraction:** `X_protraction - X_neutral`; **Retraction:** `X_neutral - X_retraction` | **P:** `> 7.0 cm` · **R:** `≥ 4.5 cm` | **P:** `6.0–7.0 cm` · **R:** `3.0–<4.5 cm` | **P:** `< 6.0 cm` · **R:** `< 3.0 cm` |
| **1.4** | `flexionNE.js` (`flexion_NE`) | Side (`90°`) | Raw px `NE1 = nearEar_neutral - nose_neutral`, `NE2 = nearEar_live - nose_live`; `angleDeg = acos(clamp(dot(NE1, NE2) / (\|NE1\|\|NE2\|), -1, 1))`; clamped to `0°` if `facingSign * cross(NE1, NE2) < 0` | `≥ 60°` | `45° – < 60°` | `< 45°` |
| **1.5** | `flexionEP.js` (`flexion_EP`) | Side (`90°`) | Bottom-origin px (`y = (1 - lm.y) * videoHeight`): `EP1 = [0, y]`, `EP2 = [x1 - x, y1]`; `angleDeg = acos(clamp(dot(EP1, EP2) / (\|EP1\|\|EP2\|), -1, 1))`; clamped to `0°` if `(x1 - x) * facingSign < 0` | `≥ 60°` | `45° – < 60°` | `< 45°` |
| **1.6** | `extensionNE.js` (`extension_NE`) | Side (`90°`) | Raw px `NE1 = nearEar_neutral - nose_neutral`, `NE2 = nearEar_live - nose_live`; `extensionDeg = acos(clamp(dot(NE1, NE2) / (\|NE1\|\|NE2\|), -1, 1))`; clamped to `0°` unless `crossZ * facingSign < 0` (upward extension in screen Y-down coordinates) | `≥ 60°` | `45° – < 60°` | `< 45°` |
| **2.1** | `sideFlexion.js` | Front (`0°`, L & R) | `v_head = earR - earL` (eye `2`/`5` fallback `< 0.60`); `v_shoulder = shR - shL`; `signedDelta = atan2(cross(v_shoulder, v_head), dot(v_shoulder, v_head)) - neutral`; clamped `[0°, 90°]` | `≥ 45°` | `30° – < 45°` | `< 30°` |
| **2.2** | `axialRotation.js` | Front (`0°`, L & R) | 2D pixel distances `d_L`, `d_R` (smooth far-ear occlusion clamp when `visibility < 0.40`); `score = (d_R - d_L) / (d_R + d_L)`; `degLeft = clamp(90 * (score_end - score_neutral) / (1 - score_neutral), 0, 90)`; `degRight = clamp(90 * (score_neutral - score_end) / (1 + score_neutral), 0, 90)` | `≥ 75°` | `56° – < 75°` | `< 56°` |

---

## 5. Per-Exercise Anti-Cheating Guardrails, Trigger Conditions & UI Prompts

| Module | Guardrail | Trigger Condition | Real-Time UI Prompt |
| :--- | :--- | :--- | :--- |
| **1.1 Flexion** | Trunk Sway | `\|trunkAngle - trunkAngle_neutral\| > 10°` | *"Keep your back straight"* |
| **1.1 Flexion** | Head Protraction | `L_neck(t) / L_neck_neutral < 0.80` or `> 1.15` | *"Tuck your chin downward without jutting your head forward"* |
| **1.1 Flexion** | Lateral Alignment | `\|x_11 - x_12\| * videoWidth > 0.35 * L_trunk` | *"Stay in full side view"* |
| **1.1 Flexion** | Shoulder Shrug | `\|L_trunk - L_trunk_neutral\| / L_trunk_neutral > 8%` | *"Relax your shoulders"* |
| **1.2 Extension** | Backward Trunk Lean | `\|trunkAngle - trunkAngle_neutral\| > 10°` | *"Keep your upper back straight"* |
| **1.2 Extension** | Shoulder Shrug | `L_trunk` shift `> 8%` from neutral | *"Relax your shoulders downward"* |
| **1.2 Extension** | Lateral Alignment | `\|x_11 - x_12\| * videoWidth > 0.35 * L_trunk` | *"Stay in full side view"* |
| **1.3 Protraction & Retraction** | Nodding Substitution | `\|neckAngle - neckAngle_neutral\| > 15°` (both phases) | *"Slide your chin straight forward, do not nod"* / *"Pull your head straight back into a gentle chin tuck, do not nod down"* |
| **1.3 Protraction & Retraction** | Trunk Sway | `\|trunkAngle - trunkAngle_neutral\| > 10°` (both phases) | *"Keep your torso upright — do not lean forward or backward"* |
| **1.3 Protraction & Retraction** | Scale / Distance Drift | `L_trunk` shift `> 12%` from neutral (both phases) | *"Maintain a constant distance from the camera"* |
| **1.3 Protraction & Retraction** | Lateral Alignment | `\|x_11 - x_12\| * videoWidth > 0.35 * L_trunk` (both phases) | *"Stay in full side view"* |
| **1.4 Flexion (NE)** | Trunk Sway | `\|trunkAngle - trunkAngle_neutral\| > 10°` | *"Keep your back straight"* |
| **1.4 Flexion (NE)** | Lateral Alignment | `\|x_11 - x_12\| * videoWidth > 0.35 * L_trunk` | *"Stay in full side view"* |
| **1.5 Flexion (EP)** | Trunk Sway | `\|trunkAngle - trunkAngle_neutral\| > 10°` | *"Keep your back straight"* |
| **1.5 Flexion (EP)** | Shoulder Horizontal Shift | `\|x_nearShoulder - x_nearShoulder_neutral\| / L_trunk_neutral > 10%` | *"Keep your shoulders stationary — do not lean your body forward"* |
| **1.5 Flexion (EP)** | Lateral Alignment | `\|x_11 - x_12\| * videoWidth > 0.35 * L_trunk` | *"Stay in full side view"* |
| **1.6 Extension (NE)** | Backward Trunk Lean | `\|trunkAngle - trunkAngle_neutral\| > 10°` | *"Keep your upper back straight — do not lean backward"* |
| **1.6 Extension (NE)** | Shoulder Shrug | `L_trunk` shift `> 8%` from neutral | *"Relax your shoulders downward"* |
| **1.6 Extension (NE)** | Lateral Alignment | `\|x_11 - x_12\| * videoWidth > 0.35 * L_trunk` | *"Stay in full 90° side view"* |
| **2.1 Side Flexion** | Shoulder Hiking | Either shoulder Y hikes upward `> 8%` of torso length | *"Keep both shoulders down and relaxed"* |
| **2.1 Side Flexion** | Lateral Trunk Lean | Hip-to-shoulder lateral tilt `> 8°` from vertical | *"Keep your torso upright"* |
| **2.1 Side Flexion** | Head Yaw Substitution | Axial yaw delta `> 10°` | *"Tilt ear toward shoulder without turning your face"* |
| **2.2 Axial Rotation** | Torso / Shoulder Twist | Shoulder pixel width drops `> 15%` (`< 85%` of neutral) | *"Keep your shoulders facing straight ahead"* |
| **2.2 Axial Rotation** | Side-Bending Substitution | Head roll delta `> 10°` | *"Keep your chin level — turn horizontally without tilting your head"* |
| **2.2 Axial Rotation** | Shoulder Shrug | Either shoulder Y hikes upward `> 8%` of torso length | *"Keep both shoulders down and relaxed"* |
| **All Modules** | Dwell & Velocity Gate | Variance `≥ 3°` (or `≥ 0.5 cm`) over `1.2s` hold, or velocity `> 120°/s` | Pauses/resets endpoint dwell lock until held smoothly |

---

## 6. Unified Protraction & Retraction + Side Flexion Vector Angle Fix (v2.3.0)

| Area | Before | After |
| :--- | :--- | :--- |
| **Protraction & Retraction** | Separate `protraction.js` and `retraction.js` modules requiring two separate 3s neutral calibrations | Merged into unified two-phase `protractionRetraction.js` (`1.3`) sharing one 3s `X_neutral`, locking `Protraction (cm)` then `Retraction (cm)` under shared nodding (`≤ 15°`), trunk sway (`≤ 10°`), and scale lock (`≤ 12%`) guardrails, and rendering both scores + badges in `OutcomeSummaryCard.jsx` |
| **Side Flexion Vector Math** | `atan2` heading-angle subtraction (`headAngle - shoulderAngle`) could wrap near `180°` and output `48°` / `101.9°` at `±75°` | Uses denormalized 2D vectors `v_head = earR - earL` (or eyes `2`/`5`) and `v_shoulder = shR - shL` with `atan2(cross(v_shoulder, v_head), dot(v_shoulder, v_head))`, subtracts `neutralSignedAngle`, and clamps each side cleanly to `[0°, 90°]` |
| **Pose Simulator Head Rigidity** | Frontal eyes and ears used non-rigid offsets around separate head center points | `nose (0)`, `left_eye (2)`, `right_eye (5)`, `left_ear (7)`, `right_ear (8)`, and mouth landmarks rotate rigidly around the neck pivot `(shoulderMidX, shoulderMidY)` by the exact `sideFlexionExcursionDeg` angle |

---

## 7. Pure JS & Scope Cleanup
- Migrated all source files from TypeScript to pure JavaScript (`.js` / `.jsx`) with Vite (`vite.config.js`).
- Removed all clinical stretch/exercise prescription components and academic research citations from source code, tests, and documentation; locked endpoints render `OutcomeSummaryCard.jsx` exclusively for ROM values, threshold classification, and calibration telemetry.
