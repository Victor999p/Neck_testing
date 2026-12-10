# Cervical ROM & Posture Assessment Suite

## Project Overview & Features

A standalone browser-based computer-vision application built with **JavaScript**, **React**, **Vite**, and **MediaPipe Pose Landmarker** (`@mediapipe/tasks-vision`) for real-time cervical range-of-motion (ROM) measurement, kinematic tracking, anti-cheating guardrail validation, resource lifecycle management, and Red / Yellow / Green threshold scoring.

- **Real-Time Browser Pose Tracking**: Runs MediaPipe Pose Landmarker locally via WASM/GPU (automatic CPU fallback) at `1280×720` / `30 fps` with a Canvas skeletal & vector overlay.
- **5 Independent Single-Exercise JS Modules**: Run any cervical movement standalone without a mandatory sequence—3 side-view modules (`flexion.js`, `extension.js`, unified two-phase `protractionRetraction.js`) and 2 bilateral front-view modules (`sideFlexion.js`, `axialRotation.js`).
- **Head-to-Hip Framing (`1.0m – 1.5m`)**: Supports seated or standing capture from ears/head down to hips (`23`, `24`) with aspect-ratio pixel denormalization, `facingSign` normalization, two-tier visibility gates (`> 0.60` / `> 0.50` with near-side fallback), and `upperBodyCm = height * 0.48` centimeter scaling (`pxToCm`).
- **Per-Exercise Anti-Cheating Guardrails**: Real-time trunk sway, shoulder shrug/hiking, nodding substitution, lateral alignment, scale drift, torso twist, head yaw/tilt, and endpoint dwell/velocity (`1.2s`) enforcement with canvas segment highlighting.
- **Idle Camera Auto-Stop & Tab Visibility Guard**: Automatically stops all active `MediaStreamTrack` hardware streams (turning off the webcam LED) and cancels `requestAnimationFrame` inference after configurable webpage inactivity (default `3 min` / `180,000 ms`), pauses inference on tab switch (`document.hidden === true`), and resumes cleanly via click-anywhere or **Resume Camera** without losing session results.
- **Kinematic Debug Telemetry & Pose Simulator**: Toggleable telemetry drawer (`FPS`, latency, `facingSign`, `upperBodyCm`, `headToHipPx`, `pxToCm`, angles, dwell variance, visibility scores, fallback/occlusion flags, and camera lifecycle state) plus a built-in Head-to-Hip pose simulator for testing without a webcam.

---

## Quick install & Run

> **Prerequisites**: Node.js `>= 20` and npm `>= 10`.

```bash
git clone https://github.com/Victor999p/Neck_testing.git
cd Neck_testing
npm ci
npm install
```

**Run**

```bash
npx vite
```

Open the local URL printed by Vite (default `http://localhost:5173`).

### Additional Scripts
```bash
npm run test    # Run Vitest kinematics, framing, occlusion & guardrail unit tests
npm run build   # Build production bundle with Vite
```

---

## Assessment Protocol (SOP)

### Camera Setup & Lifecycle
- **Video Stream**: `1280×720` resolution at `30 fps` (local WASM/GPU inference).
- **Framing Distance**: `1.0m – 1.5m` seated or standing with **Head-to-Hip** landmarks visible (top of head/ears down to hips `23`, `24`; ankles not required).
- **Visibility Gate**: Near-side ear (`7`/`8`) and near-side hip (`23`/`24`) require `visibility > 0.60`; bilateral shoulders (`11`, `12`) and hips (`23`, `24`) average midpoints when `> 0.50` with automatic single near-side fallback.
- **Auto-Stop on Inactivity**: Webpage interactions (`click`, `pointerdown`, `keydown`, `touchstart`, module switch) reset the idle timer (default `3 min`). On timeout, all `MediaStreamTrack` instances stop and inference halts until the user clicks anywhere or presses **Resume Camera**. Switching browser tabs (`document.hidden === true`) automatically pauses `requestAnimationFrame` inference.

### 4-Step Single-Exercise Workflow
1. **`IDLE_ALIGNMENT`**: Verifies Head-to-Hip framing, two-tier visibility gates, and `90°` side profile or `0°` frontal orientation.
2. **`CALIBRATING_NEUTRAL`**: 3-second neutral upright hold capturing a 10–15 frame rolling baseline (`relativeAngle_neutral`, `trunkAngle_neutral`, `facingSign`, `upperBodyCm = height * 0.48`, `pxToCm`, `axialScoreNeutral`).
3. **`ACTIVE_EXECUTION`**: Tracks live excursion while enforcing dedicated anti-cheating guardrails and a `1.2s` steady endpoint dwell gate (`< 3°` variance & `≤ 120°/s`, or `< 0.5 cm` horizontal drift).
4. **`ENDPOINT_LOCKED`**: Locks final ROM score (and both phases/sides for `protractionRetraction.js`, `sideFlexion.js`, and `axialRotation.js`) and classifies into **Green / Yellow / Red**.

### ROM Classification Threshold Table

| Code | Exercise Module | View | Green | Yellow | Red |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1.1** | Cervical Flexion (`flexion.js`) | Side (`90°`) | `≥ 60°` | `45° – < 60°` | `< 45°` |
| **1.2** | Cervical Extension (`extension.js`) | Side (`90°`) | `≥ 60°` | `45° – < 60°` | `< 45°` |
| **1.3** | Cervical Protraction (`protractionRetraction.js`) | Side (`90°`) | `> 7.0 cm` | `6.0 – 7.0 cm` | `< 6.0 cm` |
| **1.3** | Cervical Retraction (`protractionRetraction.js`) | Side (`90°`) | `≥ 4.5 cm` | `3.0 – < 4.5 cm` | `< 3.0 cm` |
| **2.1** | Side Flexion (`sideFlexion.js`, L & R) | Front (`0°`) | `≥ 45°` | `30° – < 45°` | `< 30°` |
| **2.2** | Axial Rotation (`axialRotation.js`, L & R) | Front (`0°`) | `≥ 75°` | `56° – < 75°` | `< 56°` |

### Auto-Recalibration Triggers
During `ACTIVE_EXECUTION`, the SOP engine automatically resets to `IDLE_ALIGNMENT` with a status notice when:
- Head-to-Hip framing or shoulder/hip visibility is lost continuously for `> 2.5s`.
- Trunk pixel length (`L_trunk`) drifts by `> 25%` continuously for `> 2.0s` (major camera distance change).
- Side-view `facingSign` flips continuously for `> 1.0s`.

---

## Attributions
- MediaPipe
- Antigravity
