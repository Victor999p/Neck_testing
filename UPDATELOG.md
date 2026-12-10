# Update Log

All notable engineering changes to the **Cervical ROM & Posture Assessment Suite (`dresio_pose_js`)** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to Semantic Versioning.

---

## [Unreleased]

### Added
- Planned: Optional JSON/CSV kinematic telemetry export for downstream analytics pipelines.
- Planned: Web Audio cues for 3-second neutral calibration and 1.2-second endpoint dwell lock.

---

## [2.8.0] - 2026-12-10

### Added
- **New Side-View Module — `extension_NE` (`src/modules/exercises/extensionNE.js`, Module `1.6`)**: Computes cervical extension using the 2D dot-product angle (`Math.acos`) between calibrated neutral Nose-to-NearEar vector `NE1` and live `NE2` in raw stream pixels, with screen Y-down directional filtering (`crossZ * facingSign < 0` so upward extension is positive and accidental downward flexion clamps to `0.0°`).
- **Guardrails, Simulator & Canvas Overlay (`src/utils/poseSimulator.js`, `src/components/LiveCameraOverlay.jsx`)**: Enforces backward trunk lean (`<= 10°`), shoulder shrug (`<= 8%`), lateral profile alignment (`<= 0.35 * L_trunk`), and `1.2s` dwell hold; renders dashed `NE1` and solid `NE2` vectors on canvas; supports `0°–80°` simulated upward head pitch; and exposes `NE1`, `NE2`, `crossZ`, `facingSign`, and `extensionDeg` in Debug Telemetry.

---

## [2.7.0] - 2026-12-10

### Added
- **New Side-View Module — `flexion_NE` (`src/modules/exercises/flexionNE.js`, Module `1.4`)**: Computes cervical flexion using the 2D dot-product angle (`Math.acos`) between the calibrated neutral Nose-to-NearEar vector `NE1` and live `NE2` in raw stream pixels, with `facingSign * cross(NE1, NE2)` directional clamping (`>= 0`), trunk sway (`<= 10°`) and lateral alignment (`<= 0.35 * L_trunk`) guardrails, `1.2s` dwell hold, `NE1`/`NE2` canvas vectors, and `NE1`/`NE2`/`dotProduct`/`angleDeg` Debug Telemetry.
- **New Side-View Module — `flexion_EP` (`src/modules/exercises/flexionEP.js`, Module `1.5`)**: Computes cervical flexion in bottom-origin pixel coordinates (`x = landmark.x * videoWidth`, `y = (1 - landmark.y) * videoHeight`) using the dot-product angle between calibrated vertical baseline `EP1 = [0, y]` and projected vector `EP2 = [x1 - x, y1]`, with `(x1 - x) * facingSign >= 0` directional clamping, trunk sway (`<= 10°`), shoulder horizontal shift (`<= 10%` of neutral trunk length), and lateral alignment guardrails, `EP1`/`EP2` bottom-origin canvas rendering, and `neutralXY`/`liveX1Y1`/`EP1`/`EP2`/`angleDeg` Debug Telemetry.
- **Kinematics & Simulator Support (`src/utils/kinematics.js`, `src/utils/poseSimulator.js`, `src/components/ExerciseSelectorDashboard.jsx`)**: Added `neVectorPx` and `nearEarBottomPx` snapshot/baseline tracking, rigid nose pitch rotation and bottom-origin `flexion_EP` trajectory simulation, and dynamic Side-View module count (`5 Independent Modules`).

---

## [2.6.0] - 2026-12-10

### Added
- **Decoupled CSS Visual Mirroring (`src/components/LiveCameraOverlay.jsx`, `src/styles.css`)**: Added `.viewport-mirrored { transform: scaleX(-1); }` to both `<video>` and `<canvas>` during live webcam capture (while counter-flipping canvas anchor labels so text stays legible), keeping all underlying MediaPipe landmark math unmirrored.

### Changed
- **MediaPipe `pose_landmarker_full` Confidence Upgrade (`src/hooks/usePoseLandmarker.js`)**: Raised `minPoseDetectionConfidence`, `minPosePresenceConfidence`, and `minTrackingConfidence` from `0.5` to `0.6` on both GPU and CPU delegates for tighter ear (`7`, `8`) and nose (`0`) tracking.
- **Low-Latency Smoothing Tuning (`src/utils/kinematics.js`)**: Reduced `SMOOTHING_WINDOW_FRAMES` from `12` to `5` frames and tuned `LandmarkOneEuroFilter` defaults to `minCutoff = 1.5`, `beta = 0.015` for responsive live head movement tracking.
- **Strict Raw Stream Denormalization**: Verified all normalized `[0.0, 1.0]` coordinates scale strictly by `videoElement.videoWidth` and `videoElement.videoHeight` with unmirrored `facingSign` and anatomical `LEFT_EAR [7]` / `RIGHT_EAR [8]` indexing.

---

## [2.5.0] - 2026-12-10

### Added
- **AAOS Unilateral Side-Profile Goniometry (`src/utils/kinematics.js`, `flexion.js`, `extension.js`)**:
  - Switched `90°` side-profile tracking to unilateral near-side landmarks (`nearEar` = `7` or `8` with higher visibility, `nearShoulder` = `11` or `12`, `nearHip` = `23` or `24`), matching the AAOS acromion-to-tragus moving-arm definition and eliminating occluded far-side midpoint jitter.
  - Replaced torso-relative flexion/extension angle math with an absolute vertical gravity reference axis `(0, -1)`: `rawAngleDeg = atan2(sign * dx, -dy) * 180 / Math.PI` (`+°` Flexion, `-°` Extension).
- **One Euro Coordinate Filter (`LandmarkOneEuroFilter`)**: Filters denormalized `(x, y)` pixel coordinates prior to `atan2` and distance calculations (`minCutoff = 1.0`, `beta = 0.007`, `dCutoff = 1.0`).
- **Zero-Point Neutral Baseline (`theta_0`)**: Captures 20–30 stable frames (`samples.slice(-25)`) during the 3-second neutral calibration to compute `theta0Deg` and outputs `deltaAngle = rawAngleDeg - theta0Deg`, removing natural forward-head posture offset.
- **Gravity Crosshair & Pivot Visualization (`LiveCameraOverlay.jsx`, `DebugTelemetryPanel.jsx`)**: Draws vertical/horizontal gravity reference lines and angle arc through the `nearShoulder` pivot (`Pivot (Acromion)`), highlights `nearShoulder -> nearEar`, and displays `AAOS Gravity Angle` (`Raw · θ₀ · Δ`) and `Near-Side Profile` coordinates in Debug Telemetry.

### Changed
- **Protraction & Retraction (`protractionRetraction.js`)**: Anchored horizontal translation to unilateral `nearShoulder -> Nose (0)` and updated the nodding substitution guard to use gravity-referenced `|rawNeckGravityAngleDeg - theta0Deg| <= 15°`.
- **Pose Simulator (`poseSimulator.js`)**: Placed near-side landmarks directly at true kinematic coordinates with occluded far-side visibility (`0.38–0.42`) and added `neutralForwardHeadDeg` for zero-point calibration testing.

---

## [2.4.0] - 2026-12-10

### Added
- **Unified `EarMid` / `ShoulderMid` / `HipMid` Bilateral Midpoint Architecture (`src/utils/kinematics.js`)**:
  - Added `EarMid = (P[7] + P[8]) / 2` when both ears satisfy `visibility > 0.50` and near-side ear satisfies `visibility > 0.60`, with automatic occlusion fallback to the single near-side ear (`P[7]` or `P[8]`) when far-side `visibility < 0.50`.
  - Added bilateral ear X-spread profile alignment verification (`earXSpreadPx / trunkLengthPx <= 0.25` when `!usedEarFallback`) to `flexion.js` and `extension.js`.
  - Added secondary `earMidShiftCm` tracking (`ShoulderMid` → `EarMid`) in `protractionRetraction.js` telemetry alongside primary `ShoulderMid` → `Nose (0)` translation (`X_cm`).
  - Added `EarMid`, `ShoulderMid`, and `HipMid` anchor rendering (`HipMid -> ShoulderMid -> EarMid`) on the canvas overlay (`LiveCameraOverlay.jsx`) and `Anchors (px)` + `Ear` fallback status in `DebugTelemetryPanel.jsx`.

### Changed
- **Sagittal Neck Vector & Scale Anchoring (`src/utils/kinematics.js`)**:
  - Anchored `neckAngle` and `L_neck` to `ShoulderMid -> EarMid`.
  - Anchored `facingSign` to `Nose (0)` vs. `EarMid` (`+1` if `x_nose >= x_EarMid`, `-1` if `x_nose < x_EarMid`).
  - Anchored Head-to-Hip `pxToCm` calibration to `|y_EarMid - y_HipMid|` (`upperBodyCm / headToHipPixelHeight`).
- **Pose Simulator (`src/utils/poseSimulator.js`)**: Rendered symmetric bilateral ears (`7`, `8`) around the side-view head center so `EarMid` tracks cleanly during simulated sagittal assessments.

---

## [2.3.0] - 2026-12-10

### Added
- **Unified Two-Phase Protraction & Retraction Module (`src/modules/exercises/protractionRetraction.js`)**:
  - Merged Protraction and Retraction into a single side-view module (`1.3`) sharing one 3-second Neutral Calibration (`X_neutral`).
  - Phase-specific cut-offs (`Protraction`: Green `> 7.0 cm`, Yellow `6.0–7.0 cm`, Red `< 6.0 cm`; `Retraction`: Green `>= 4.5 cm`, Yellow `3.0–<4.5 cm`, Red `< 3.0 cm`) with `1.2s` steady dwell locks (`< 0.5 cm` drift).
  - Shared anti-cheating guardrails enforced across both phases (nodding substitution `<= 15°`, trunk sway `<= 10°`, camera scale lock `<= 12%`, lateral alignment `<= 0.35 * L_trunk`).
  - Combined summary card in `OutcomeSummaryCard.jsx` displaying both `Protraction (cm)` and `Retraction (cm)` with individual Red/Yellow/Green badges.

### Changed
- **Generic Multi-Phase SOP Engine (`src/hooks/useAssessmentEngine.js`)**: Generalized bilateral state tracking to iterate any `moduleConfig.sides` array (`['LEFT', 'RIGHT']` or `['PROTRACTION', 'RETRACTION']`) with per-phase `classifyTier`, `sideLabels`, and unit formatting.

### Fixed
- **Side Flexion `180°` Wrap-Around (`src/utils/kinematics.js`, `src/modules/exercises/sideFlexion.js`)**: Replaced heading subtraction with denormalized 2D vector cross/dot signed angle (`atan2(cross(v_shoulder, v_head), dot(v_shoulder, v_head))`), neutral baseline subtraction, and `[0°, 90°]` clamping so crossing vertical never wraps around to `101.9°`.
- **Pose Simulator Rigid-Body Head Rotation (`src/utils/poseSimulator.js`)**: Rotated `nose (0)`, `left_eye (2)`, `right_eye (5)`, `left_ear (7)`, `right_ear (8)`, and mouth landmarks rigidly around the neck pivot `(shoulderMidX, shoulderMidY)` so `±45°` / `±75°` slider inputs yield exact matching tilt angles.

### Removed
- Removed separate `src/modules/exercises/protraction.js` and `src/modules/exercises/retraction.js` modules.

---

## [2.2.0] - 2026-12-09

### Added
- **Idle Camera Auto-Stop & Resource Lifecycle (`src/hooks/useIdleCameraGuard.js`)**:
  - Tracks webpage user interactions (`click`, `pointerdown`, `keydown`, `touchstart`, and exercise module selection) against a configurable inactivity timeout (default **3 minutes / `180,000 ms`**, selectable in header UI: `15s`, `1 min`, `3 min`, `5 min`, `10 min`).
  - Automatically invokes `stream.getTracks().forEach(track => track.stop())` and clears `video.srcObject` on timeout so the webcam hardware indicator light turns off.
  - Cancels the active `requestAnimationFrame` MediaPipe Pose inference loop to release CPU/GPU resources.
  - Displays a click-anywhere inactivity overlay banner (*"Camera paused due to inactivity — Click anywhere or press 'Resume Camera' to restart"*) with a one-click **Resume Camera** button that restarts capture without losing previous session results.
- **Tab Visibility Guard (`document.hidden`)**: Automatically pauses `requestAnimationFrame` Pose inference when the user switches browser tabs and resumes cleanly upon returning (unless already stopped by the idle timer).
- **Lifecycle Telemetry**: Added live `IDLE AUTO-STOP` countdown badge in the viewport HUD and `Camera Lifecycle` status (`ACTIVE`, `TAB PAUSED`, `IDLE STOPPED`) in `DebugTelemetryPanel.jsx`.

---

## [2.1.0] - 2026-12-09

### Added
- **Pure JavaScript + Vite Codebase**: Standardized all vision hooks, kinematics utilities, exercise modules, simulator, UI components, and tests into ES modules (`.js` / `.jsx`).
- **`OutcomeSummaryCard.jsx`**: Locked-endpoint ROM score card displaying excursion (`°` or `cm`), bilateral breakdown, Red/Yellow/Green threshold band, and neutral calibration scale metadata (`pxToCm`, Head-to-Hip pixel height, sample count).

### Changed
- Focused application architecture and documentation purely on computer-vision tracking, kinematic calculations, anti-cheating guardrails, resource lifecycle management, and ROM threshold classification.

### Removed
- **Clinical Exercise/Stretch Recommendations**: Removed all Red-tier stretch/exercise prescription UI cards and configuration payloads across all 6 exercise modules.
- **Academic & Medical Citations**: Removed all medical literature references from source code, UI, tests, and documentation.
- **TypeScript Build Layer**: Removed `tsconfig*.json` and TypeScript compilation dependencies.

---

## [2.0.0] - 2026-12-09

### Added
- **Head-to-Hip Framing (`1.0m – 1.5m` Seated / Standing)**: Replaced full-body ankle framing with Head-to-Hip visibility (top of head/ears down to hips `23`, `24`).
- **Head-to-Hip Pixel-to-CM Calibration (`pxToCm`)**: Implemented `upperBodyCm = subjectHeightCm * 0.48` and `pxToCm = upperBodyCm / headToHipPixelHeightAtNeutral` in `src/utils/kinematics.js`.
- **Two-Tier Visibility Gate**: Enforced `visibility > 0.60` on primary side-view landmarks (near-side ear `7`/`8` and near-side hip `23`/`24`), plus bilateral midpoint averaging (`> 0.50`) with single near-side fallback.
- **Six Independent Single-Exercise JS Modules (`src/modules/exercises/`)**: `flexion.js`, `extension.js`, `protraction.js`, `retraction.js`, `sideFlexion.js`, and `axialRotation.js`, each with dedicated anti-cheating guardrails.
- **Axial Rotation Far-Ear Occlusion Clamp**: Added smooth distance attenuation when either ear drops below `visibility < 0.40`.

### Changed
- **Axial Rotation Scoring & Cut-Offs (`src/modules/exercises/axialRotation.js`)**:
  - Updated to baseline-normalized score equations (`score = (d_R - d_L) / (d_R + d_L)`, `degLeft`, `degRight`) and per-side cut-offs: Green `>= 75°`, Yellow `56° to < 75°`, Red `< 56°`.
- **Pose Simulator (`src/utils/poseSimulator.js`)**: Re-framed synthetic 33-landmark output for `1.0m – 1.5m` Head-to-Hip capture (ankles off-frame) with deep-rotation far-ear visibility attenuation.

### Fixed
- **Deep Axial Rotation Jitter**: Far-ear occlusion clamping (`visibility < 0.40`) eliminates erratic distance jumps at end-range rotation.
- **Seated Framing Failures**: Removed ankle visibility dependencies so seated subjects pass alignment reliably.

### Removed
- **Ankle Framing Requirement & Full-Body Height Scaling**: Removed lower-limb visibility checks and full-body stature calibration.
