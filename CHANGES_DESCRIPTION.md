# Changes Description (v1.0.0 → v2.0.0 Upgrade)

This document explains the architectural, biomechanical, and clinical rationale behind upgrading the **Cervical ROM & Posture Assessment Suite** from full-body framing (`v1.0.0`) to **Head-to-Hip (`1.0m – 1.5m`) seated/standing framing (`v2.0.0`)**, including exact formula updates, visibility gates, guardrail thresholds, and affected source files.

---

## 1. Transition from Full-Body Framing to Head-to-Hip Framing (`1.0m – 1.5m`)

### Why This Changed
Requiring full-body (head-to-ankle) visibility forced users to stand `2.5m – 3.5m` away from a webcam, which:
1. Reduced cranial landmark resolution (ears, eyes, nose occupied fewer pixels, degrading cervical angle and horizontal `cm` precision).
2. Prevented seated clinical or desk-side assessments where knees and ankles are occluded by a desk or chair.

### What Changed
| Dimension | v1.0.0 (Previous) | v2.0.0 (Upgraded) |
| :--- | :--- | :--- |
| **Target Distance** | Full-body (~2.5m–3.5m standing only) | **Head-to-Hip (`1.0m – 1.5m`, seated or standing)** |
| **Framing Requirement** | Head (`0`) + Ankles (`27`/`28`) visible | Cranial landmarks (`0`, `7`/`8`) + Hips (`23`/`24`) visible (`headToHipHeightPx > 0.25 * videoHeight`) |
| **Tier-1 Primary Gate** | Near-side ear `visibility > 0.60` | **Near-side ear (`7`/`8`) AND near-side hip (`23`/`24`) `visibility > 0.60`** |
| **Tier-2 Midpoint Gate** | Bilateral shoulders/hips `> 0.50` w/ near-side fallback | Preserved: `ShoulderMid = (P[11]+P[12])/2`, `HipMid = (P[23]+P[24])/2` when bilateral `> 0.50`, automatic near-side fallback when far-side `< 0.50` |
| **Scale Calibration (`pxToCm`)** | `subjectHeightCm / fullBodyPixelHeightAtNeutral` | **`upperBodyCm = subjectHeightCm * 0.48`**; **`pxToCm = upperBodyCm / headToHipPixelHeightAtNeutral`** |

### Mathematical Details (`src/utils/kinematics.ts`)
- **Aspect-Ratio Denormalization**: Every MediaPipe normalized coordinate `[0.0, 1.0]` is converted to pixel space before geometry calculations:
  - `x_px = x * videoWidth`
  - `y_px = y * videoHeight`
- **Head-to-Hip Pixel Span**:
  - `cranialY` = mean Y of visible near-side ear and eyes (`visibility > 0.45`), falling back to nose Y.
  - `headToHipPixelHeightAtNeutral = max(1, hipMid.y - cranialY)` averaged over the final 10–15 frames of the 3-second neutral calibration window.
- **Scale Factor**:
  - `upperBodyCm = subjectHeightCm * 0.48` (default `170 cm` → `81.6 cm`)
  - `pxToCm = upperBodyCm / headToHipPixelHeightAtNeutral`
- **Facing Sign Normalization**:
  - `facingSign = +1` when `x_nose[0] >= x_ear_near` (facing right), `-1` when `x_nose[0] < x_ear_near` (facing left).

---

## 2. Axial Rotation Formula, Far-Ear Occlusion Clamp & Updated Cut-Offs

### Why This Changed
At deep cervical axial rotation (`> 65°`), the ear rotating away from the camera becomes partially or fully occluded behind the skull (`visibility < 0.40`). Raw landmark jitter on an occluded ear causes unstable distance spikes, and clinical norms for full axial rotation place normal healthy range at `≥ 75°` with actionable deficit `< 56°`.

### Before vs. After (`src/utils/kinematics.ts` & `src/modules/exercises/axialRotation.ts`)
- **Far-Ear Occlusion Clamp**:
  - Compute 2D pixel distances `d_L = dist(nose[0], ear[7])` and `d_R = dist(nose[0], ear[8])`.
  - When one ear drops below `visibility < 0.40` while the opposite ear remains visible (`>= 0.40`), smoothly attenuate the occluded ear distance by `w = clamp(visibility / 0.40, 0, 1)` (`d_occluded *= w`), flagging `farEarOcclusionClamped = true` in debug telemetry.
- **Baseline-Normalized Axial Rotation Degrees**:
  - `score = (d_R - d_L) / (d_R + d_L)`
  - `degLeft = clamp(90 * (score_end - score_neutral) / (1 - score_neutral), 0, 90)`
  - `degRight = clamp(90 * (score_neutral - score_end) / (1 + score_neutral), 0, 90)`
- **Clinical Cut-Offs (Per Side)**:
  - **Green**: `≥ 75°` (upgraded from `≥ 70°`)
  - **Yellow**: `56° to < 75°` (upgraded from `50° to < 70°`)
  - **Red**: `< 56°` (upgraded from `< 50°`)
- **Guardrails**:
  - Torso/Shoulder Twist: shoulder pixel width drop `≤ 15%` (`shoulderWidthPx / shoulderWidthNeutralPx >= 0.85`).
  - Side-Bending Substitution: `|correctedHeadAngle - correctedHeadAngleNeutral| <= 10°`.
  - Shoulder Shrug: vertical hike `≤ 8%` of neutral trunk length.
  - Dwell Hold: `1.2s` (`1.0–1.5s`) with variance `< 3°` and velocity `≤ 120°/s`.

---

## 3. Complete Per-Module Cut-Offs, Guardrails & Evidence Citations

| Module | View | Primary Formula | Green / Yellow / Red | Dedicated Guardrails | Clinical Citations (Red-Only Card) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1.1 Flexion** | Side (90°) | `facingSign * (rel_end - rel_neut)` | `≥ 60°` / `45–<60°` / `< 45°` | Trunk sway `≤ 10°`, `L_neck` ratio `0.80–1.15`, shoulder X-spread `≤ 0.35 * L_trunk`, shrug `≤ 8%`, dwell `1.2s` (`< 3°`, `≤ 120°/s`) | Apti et al. (2023); Quek et al. (2014) |
| **1.2 Extension** | Side (90°) | `facingSign * (rel_neut - rel_end)` | `≥ 60°` / `45–<60°` / `< 45°` | Backward trunk lean `≤ 10°`, shrug `≤ 8%`, shoulder X-spread `≤ 0.35 * L_trunk`, dwell `1.2s` (`< 3°`, `≤ 120°/s`) | Satpute et al. (2024); Quek et al. (2014) |
| **1.3 Protraction** | Side (90°) | `X_protraction - X_neutral` (`cm`) | `> 7.0` / `6.0–7.0` / `< 6.0 cm` | Nodding pitch `≤ 15°`, trunk sway `≤ 10°`, scale lock `≤ 12%`, lateral alignment `≤ 0.35 * L_trunk`, dwell `1.2s` (`< 0.5 cm`) | Quek et al. (2014); Apti et al. (2023) |
| **1.4 Retraction** | Side (90°) | `X_neutral - X_retraction` (`cm`) | `≥ 4.5` / `3.0–<4.5` / `< 3.0 cm` | Downward nodding `≤ 15°`, backward trunk lean `≤ 10°`, shoulder shrug `≤ 8%`, lateral alignment `≤ 0.35 * L_trunk`, dwell `1.2s` (`< 0.5 cm`) | Quek et al. (2014); Severinsson et al. (2012) |
| **2.1 Side Flexion** | Front (0°) | `\|corrected_end - corrected_neut\|` (L & R) | `≥ 45°` / `30–<45°` / `< 30°` | Shoulder hike `≤ 8%`, lateral trunk lean `≤ 8°`, head yaw `≤ 10°`, eye fallback if ear vis `< 0.60`, dwell `1.2s` (`< 3°`, `≤ 120°/s`) | Apti et al. (2023); Severinsson et al. (2012) |
| **2.2 Axial Rotation** | Front (0°) | `degLeft` / `degRight` from normalized `score` (L & R) | `≥ 75°` / `56–<75°` / `< 56°` | Torso twist width drop `≤ 15%`, side-bend `≤ 10°`, shrug `≤ 8%`, far-ear occlusion clamp `< 0.40`, dwell `1.2s` (`< 3°`, `≤ 120°/s`) | Satpute et al. (2024); Quek et al. (2014); Severinsson et al. (2012) |

---

## 4. Conditional Red-Tier Prescription Behavior
- `src/components/RedPrescriptionCard.tsx` strictly gates prescription rendering on `result.overallTier === 'RED'` (for bilateral modules, `overallTier` takes the worst tier across Left and Right so a Red deficit on either side surfaces the targeted protocol).
- `GREEN` and `YELLOW` locked outcomes display the clinical score and cut-off summary without displaying Red-tier corrective exercise protocols.
- Module `2.2` Axial Rotation prescriptions strictly reference C1–C2 and horizontal cervical rotation exercises (`C1–C2 Towel-Assisted Cervical Rotation Self-SNAG`, `Active Seated Cervical Rotation with Horizon Gaze Tracking`, `Isometric Cervical Rotation Stabilization Holds`) with zero side-flexion references.

---

## 5. Summary of Modified Files
- `src/types/assessment.ts` — Updated `FramingStatus`, `KinematicsSnapshot`, `NeutralBaseline`, `ExercisePrescription` (`citations`), and `TelemetryDebugState` for Head-to-Hip framing and axial occlusion telemetry.
- `src/utils/kinematics.ts` — Implemented `computeHeadToHipPixelHeight()`, `UPPER_BODY_HEIGHT_RATIO = 0.48`, Head-to-Hip `evaluateFraming()` with near-ear & near-hip `> 0.60` gate, and axial far-ear occlusion clamping (`< 0.40`).
- `src/utils/poseSimulator.ts` — Updated synthetic landmark geometry to `1.0m – 1.5m` Head-to-Hip seated/standing proportions (ankles off-frame) and realistic deep-rotation far-ear visibility drop.
- `src/modules/exercises/axialRotation.ts` — Implemented normalized `score` → `degLeft`/`degRight` formula, `75° / 56°` cut-offs, updated guardrails, and rotation-specific Red-tier prescriptions with citations.
- `src/modules/exercises/{flexion,extension,protraction,retraction,sideFlexion}.ts` — Updated Head-to-Hip setup cues and added peer-reviewed citations to each Red-tier prescription.
- `src/hooks/useAssessmentEngine.ts` — Switched auto-recalibration framing check to `headToHipVisible` and exposed Head-to-Hip & occlusion fields in live telemetry.
- `src/components/{ExerciseSelectorDashboard,LiveCameraOverlay,RedPrescriptionCard,DebugTelemetryPanel}.tsx` & `src/styles.css` — Updated HUD checklist chips, upper-body skeleton connections, `upperBodyCm` calibration labels, telemetry readouts, and clinical citation block styling.
- `src/modules/exercises/__tests__/kinematicsAndModules.test.ts` — Expanded automated Vitest tests to verify Head-to-Hip framing without ankles, `upperBodyCm = 0.48 * height` scaling, far-ear occlusion clamping, updated Axial Rotation `75° / 56°` cut-offs, and Red-tier prescription citations.
