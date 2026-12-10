# Update Log

All notable engineering changes to the **Cervical ROM & Posture Assessment Suite (`dresio_pose_js`)** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to Semantic Versioning.

---

## [Unreleased]

### Added
- Planned: Optional JSON/CSV kinematic telemetry export for downstream analytics pipelines.
- Planned: Web Audio cues for 3-second neutral calibration and 1.2-second endpoint dwell lock.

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
