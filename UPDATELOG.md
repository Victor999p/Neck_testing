# Update Log

All notable changes to the **Cervical ROM & Posture Assessment Suite** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to Semantic Versioning.

---

## [Unreleased]

### Added
- Planned: Optional multi-session CSV/JSON report export for clinical longitudinal tracking.
- Planned: Audio voice cues during the 3-second neutral calibration and 1.2-second endpoint dwell lock.

---

## [2.0.0] - 2026-12-09

### Added
- **Head-to-Hip Framing Support (`1.0m – 1.5m` Seated / Standing)**: Enabled close-range seated and standing assessments requiring only cranial landmarks (nose, eyes, ears) down to hips (`23`, `24`), eliminating the need for ankle/foot visibility.
- **Head-to-Hip Centimeter Scale Calibration (`pxToCm`)**: Added anthropometric upper-body scaling via `upperBodyCm = subjectHeightCm * 0.48` and `pxToCm = upperBodyCm / headToHipPixelHeightAtNeutral` in `src/utils/kinematics.ts`.
- **Two-Tier Side-View Visibility Enforcement**: Added explicit `visibility > 0.60` gate for both near-side ear (`7`/`8`) and near-side hip (`23`/`24`), alongside bilateral midpoint visibility (`> 0.50`) with automatic single near-side shoulder/hip fallback.
- **Axial Rotation Far-Ear Occlusion Clamp**: Added smooth distance attenuation when the far-turning ear drops below `visibility < 0.40` so deep axial turns remain jitter-free.
- **Clinical Evidence Citations on Red-Tier Prescriptions**: Added structured peer-reviewed clinical references (`Apti et al. 2023`, `Satpute et al. 2024`, `Quek et al. 2014`, `Severinsson et al. 2012`) to all 6 exercise modules, displayed strictly when a locked module scores `Red`.
- **Expanded Biomechanical Telemetry**: Added `upperBodyCm`, `headToHipPx`, `nearHipVisibility`, `axialScore`, `degLeft`, `degRight`, and `farEarOcclusionClamped` to `DebugTelemetryPanel`.
- **Project Documentation Suite**: Added `UPDATELOG.md`, `CHANGES_DESCRIPTION.md`, and `README.md`.

### Changed
- **Axial Rotation Kinematics & Cut-Offs (`src/modules/exercises/axialRotation.ts`)**:
  - Replaced `asin()` yaw ratio with the baseline-normalized score formula:
    - `score = (d_R - d_L) / (d_R + d_L)`
    - `degLeft = clamp(90 * (score_end - score_neutral) / (1 - score_neutral), 0, 90)`
    - `degRight = clamp(90 * (score_neutral - score_end) / (1 + score_neutral), 0, 90)`
  - Updated per-side clinical cut-offs to **Green `≥ 75°`**, **Yellow `56° to < 75°`**, **Red `< 56°`**.
  - Verified all Red-tier rotation exercises explicitly target C1–C2 and cervical axial rotation (no side-flexion crossover).
- **Framing & Calibration UI (`ExerciseSelectorDashboard.tsx`, `LiveCameraOverlay.tsx`, `useAssessmentEngine.ts`)**:
  - Updated framing checklist chips, setup cues, canvas skeleton overlay, and auto-recalibration notices from full-body (head-to-ankles) to Head-to-Hip (`1.0m – 1.5m`).
- **Biomechanical Simulator (`src/utils/poseSimulator.ts`)**:
  - Updated synthetic 33-landmark framing to emulate a `1.0m – 1.5m` Head-to-Hip camera view (ankles intentionally off-frame) and realistic far-ear visibility attenuation past `72°` rotation.

### Fixed
- **Deep Axial Rotation Compression & Far-Ear Jitter**: Smooth far-ear occlusion clamping (`visibility < 0.40`) and normalized score scaling prevent angle under-reporting and landmark jitter at deep left/right head turns (`> 70°`).
- **Seated Assessment Blocking**: Users performing seated desk or clinic assessments are no longer blocked by missing ankle/knee landmarks during `IDLE_ALIGNMENT` or auto-recalibration.

### Removed
- **Full-Body Ankle Framing Gate**: Removed ankle visibility checks (`LEFT_ANKLE` / `RIGHT_ANKLE`) from `evaluateFraming()` and lower-limb leg/ankle rendering from the primary upper-body canvas overlay.
- **Full-Body Stature Pixel Height Calibration**: Replaced `computeFullBodyPixelHeight()` (head-to-ankle span) with `computeHeadToHipPixelHeight()` (ear/eye level to `HipMid`).

---

## [1.0.0] - 2026-12-09

### Added
- Initial standalone React + TypeScript + Vite application using `@mediapipe/tasks-vision` (`PoseLandmarker` WASM/GPU at `1280×720` / `30 fps`).
- Six independent single-exercise modules (`flexion.ts`, `extension.ts`, `protraction.ts`, `retraction.ts`, `sideFlexion.ts`, `axialRotation.ts`) with per-module anti-cheating guardrails and conditional Red-tier exercise cards.
- 4-step Standardized Assessment Protocol (SOP) engine (`IDLE_ALIGNMENT` → `CALIBRATING_NEUTRAL` → `ACTIVE_EXECUTION` → `ENDPOINT_LOCKED`) with 12-frame rolling landmark smoothing and 1.2s dwell lock.
- Interactive Biomechanical Demo Simulator and toggleable Debug Telemetry panel.
- Vitest unit test suite covering kinematics, cut-offs, and anti-cheating guardrails.
