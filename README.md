# Cervical ROM & Posture Assessment Suite

A standalone, browser-based clinical assessment application built with **React**, **TypeScript**, **Vite**, and **MediaPipe Pose Landmarker** (`@mediapipe/tasks-vision`) running locally via WASM/GPU at `1280×720` / `30 fps`.

Designed around **six independent, single-exercise modules** with **Head-to-Hip (`1.0m – 1.5m`) seated or standing framing**, a **4-step Standardized Assessment Protocol (SOP)**, dedicated real-time **anti-cheating guardrails**, clinical **Green / Yellow / Red** cut-off classification, and **evidence-based corrective exercise prescriptions displayed exclusively when a module scores Red**.

---

## Key Features

- **Independent Single-Exercise Architecture**: Launch any of the 6 cervical assessment modules directly in any order—no forced continuous sequence.
- **Head-to-Hip Framing (`1.0m – 1.5m`, Seated or Standing)**: Captures cranial landmarks through hips (`23`, `24`) without requiring ankle or lower-limb visibility, maximizing facial/neck pixel precision for clinic or desk assessments.
- **Two-Tier Visibility Gate & Automatic Fallback**:
  - Primary side-view landmarks (near-side ear `7`/`8` and near-side hip `23`/`24`) require `visibility > 0.60`.
  - Bilateral midpoints (`ShoulderMid`, `HipMid`) average left/right pairs when both satisfy `visibility > 0.50`, automatically falling back to the near-side landmark when the far side drops below `0.50`.
  - Front-view Side Flexion automatically falls back from ears (`7`, `8`) to eyes (`2`, `5`) when ear visibility drops below `0.60`.
- **Head-to-Hip Scale Calibration (`pxToCm`)**: Uses user height (default `170 cm`) with `upperBodyCm = subjectHeightCm * 0.48` divided by `headToHipPixelHeightAtNeutral` during the 3-second neutral calibration for accurate centimeter (`cm`) tracking in Protraction and Retraction.
- **4-Step SOP State Machine**:
  1. `IDLE_ALIGNMENT` — Verifies Head-to-Hip framing, two-tier visibility, and `90°` side / `0°` front orientation.
  2. `CALIBRATING_NEUTRAL` — 3-second neutral upright hold capturing a 10–15 frame rolling baseline (`relativeAngle_neutral`, `trunkAngle_neutral`, `pxToCm`, `facingSign`, `axialScoreNeutral`, etc.).
  3. `ACTIVE_EXECUTION` — Real-time excursion tracking, active anti-cheating guardrails, auto-recalibration triggers, and a `1.2s` steady endpoint dwell & velocity gate.
  4. `ENDPOINT_LOCKED` — Locks endpoint value, classifies `GREEN` / `YELLOW` / `RED`, and reveals targeted exercise prescriptions **only on `RED`**.
- **Built-In Biomechanical Demo Simulator**: Toggle **Demo Simulator** in any module to generate synthetic Head-to-Hip 33-landmark poses and test every angle/cm threshold, guardrail violation, far-ear occlusion clamp, and Red-tier prescription without a webcam.
- **Toggleable Biomechanical Debug Telemetry**: Inspect live FPS, inference latency, `facingSign`, `upperBodyCm`, `headToHipPx`, `pxToCm`, trunk/neck/relative angles, velocity, dwell variance, visibility scores, and fallback/occlusion flags.

---

## Independent Exercise Modules & Clinical Thresholds

### Side-View Modules (`90°` Lateral Profile)

| Code | Module | Formula | Green | Yellow | Red | Anti-Cheating Guardrails |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1.1** | **Cervical Flexion** | `facingSign * (rel_end - rel_neut)` | `≥ 60°` | `45° – < 60°` | `< 45°` | Trunk sway `≤ 10°`; neck length ratio `0.80–1.15`; shoulder X-spread `≤ 0.35·L_trunk`; shoulder shrug `≤ 8%`; dwell `1.2s` (`< 3°`, `≤ 120°/s`) |
| **1.2** | **Cervical Extension** | `facingSign * (rel_neut - rel_end)` | `≥ 60°` | `45° – < 60°` | `< 45°` | Backward trunk lean `≤ 10°`; shoulder shrug `≤ 8%`; shoulder X-spread `≤ 0.35·L_trunk`; dwell `1.2s` (`< 3°`, `≤ 120°/s`) |
| **1.3** | **Cervical Protraction** | `X_protraction - X_neutral` (`cm`) | `> 7.0 cm` | `6.0 – 7.0 cm` | `< 6.0 cm` | Nodding substitution (`neckAngle` shift `≤ 15°`); trunk sway `≤ 10°`; scale lock `≤ 12%`; lateral alignment; dwell `1.2s` (`< 0.5 cm`) |
| **1.4** | **Cervical Retraction** | `X_neutral - X_retraction` (`cm`) | `≥ 4.5 cm` | `3.0 – < 4.5 cm` | `< 3.0 cm` | Downward nodding (`≤ 15°`); backward trunk lean `≤ 10°`; shoulder shrug `≤ 8%`; lateral alignment; dwell `1.2s` (`< 0.5 cm`) |

### Front-View Bilateral Modules (`0°` Facing Camera — Left & Right)

| Code | Module | Formula | Green | Yellow | Red | Anti-Cheating Guardrails |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **2.1** | **Side Flexion** | `\|corrected_end - corrected_neut\|` (`headAngle - shoulderAngle`) | `≥ 45°` | `30° – < 45°` | `< 30°` | Shoulder hiking `≤ 8%`; lateral trunk lean `≤ 8°`; head yaw substitution `≤ 10°`; eye fallback if ear vis `< 0.60`; dwell `1.2s` (`< 3°`, `≤ 120°/s`) |
| **2.2** | **Axial Rotation** | `score = (d_R - d_L)/(d_R + d_L)` (far-ear occlusion clamp `< 0.40`); `degLeft = clamp(90*(score_end - score_neut)/(1 - score_neut), 0, 90)`; `degRight = clamp(90*(score_neut - score_end)/(1 + score_neut), 0, 90)` | `≥ 75°` | `56° – < 75°` | `< 56°` | Torso/shoulder twist width drop `≤ 15%`; side-bending substitution `≤ 10°`; shoulder shrug `≤ 8%`; dwell `1.2s` (`< 3°`, `≤ 120°/s`) |

---

## Project Structure

```text
├── index.html
├── package.json
├── README.md
├── UPDATELOG.md
├── CHANGES_DESCRIPTION.md
└── src/
    ├── App.tsx
    ├── main.tsx
    ├── styles.css
    ├── types/
    │   └── assessment.ts              # Landmark, SOP, guardrail, tier & telemetry types
    ├── utils/
    │   ├── kinematics.ts              # Denormalization, Head-to-Hip framing, pxToCm, smoothing
    │   └── poseSimulator.ts           # 1.0m-1.5m Head-to-Hip synthetic 33-landmark generator
    ├── modules/
    │   └── exercises/
    │       ├── index.ts               # Independent module registry
    │       ├── flexion.ts             # Module 1.1
    │       ├── extension.ts           # Module 1.2
    │       ├── protraction.ts         # Module 1.3
    │       ├── retraction.ts          # Module 1.4
    │       ├── sideFlexion.ts         # Module 2.1 (Left & Right)
    │       ├── axialRotation.ts       # Module 2.2 (Left & Right)
    │       └── __tests__/
    │           └── kinematicsAndModules.test.ts
    ├── hooks/
    │   ├── usePoseLandmarker.ts       # MediaPipe PoseLandmarker (WASM/GPU) + 1280x720 webcam
    │   └── useAssessmentEngine.ts     # 4-step SOP state machine & auto-recalibration engine
    └── components/
        ├── ExerciseSelectorDashboard.tsx
        ├── ModuleWorkspace.tsx
        ├── LiveCameraOverlay.tsx
        ├── GuardrailBanner.tsx
        ├── RedPrescriptionCard.tsx    # Conditional Red-tier exercise cards + clinical citations
        └── DebugTelemetryPanel.tsx
```

---

## Getting Started

### Prerequisites
- Node.js `>= 20` and npm `>= 10`
- A webcam (or use the built-in **Demo Simulator** toggle directly inside any module)

### Installation & Local Development
```bash
npm install
npm run dev
```

Open the local URL printed by Vite (default `http://localhost:5173` or `http://localhost:5174`).

### Unit Tests & Production Build
```bash
# Run biomechanical, cut-off, occlusion & guardrail unit tests
npm run test

# Type-check & build production bundle
npm run build
```

> **Windows Note**: `package.json` maps `rollup` to `@rollup/wasm-node` via npm `overrides` so Vite and Vitest run cleanly on Windows 11 systems with Smart App Control / WDAC policies enabled.

---

## Clinical Evidence References

Red-tier corrective exercise cards incorporate protocols informed by peer-reviewed cervical spine rehabilitation literature:
- **Apti et al. (2023)** — Cervical range of motion, stretching, and deep cervical flexor outcomes.
- **Satpute et al. (2024)** — Mulligan sustained natural apophyseal glide (SNAG) mobilization for cervical rotation (C1–C2) and extension restoration.
- **Quek et al. (2014)** — Thoracic kyphosis, forward head posture (protraction/retraction), and upper cervical mobility relationships.
- **Severinsson et al. (2012)** — Isometric and active cervical stabilization protocols for neck mobility and motor control.

> *Disclaimer: This software is intended for posture screening, movement tracking, and educational clinical support. It does not replace an in-person medical diagnosis; users experiencing radiating pain, numbness, dizziness, or sharp symptoms should stop immediately and consult a licensed clinician.*
