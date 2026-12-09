# SHA-3 (FIPS 202) — 3D Voxel Prism & 5×5 Lane Inspector

**Audit:** [SHA-3 educational accuracy review (2026-12-09)](audits/astra-2026-12-09.md)

[![CI & Pages](https://github.com/RichardSlater/sha3/actions/workflows/ci.yml/badge.svg)](https://github.com/RichardSlater/sha3/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](../LICENSE)

**Live Demo:** [https://richardslater.github.io/sha3/](https://richardslater.github.io/sha3/) · **Source:** [github.com/RichardSlater/sha3](https://github.com/RichardSlater/sha3)

An interactive 3D visualiser and cryptographic inspector for the **NIST FIPS 202 SHA-3 & SHAKE** family (`Keccak-f[1600]`), built with **TypeScript**, **Vite**, **Three.js**, and **Tailwind CSS v4**.

> [!NOTE]
> **Educational Simulation:** This project is an interactive visualisation of the FIPS 202 specification and is **not** a NIST/FIPS-validated cryptographic module. Do not use its custom visualisation engine for production security. Digest outputs are cross-checked live in the browser against [`@noble/hashes/sha3`](https://github.com/paulmillr/noble-hashes).

Inspect every bit of the 1,600-bit internal state (`5 × 5` array of 64-bit lanes) across the two phases of the sponge construction — **Absorption** (XORing padded message blocks into the rate lanes, applying the full 24-round `Keccak-f[1600]` permutation of five mathematical transformations `θ`, `ρ`, `π`, `χ`, `ι` after each block) and **Squeezing** (extracting fixed-length SHA-3 digests or deterministic extendable-output SHAKE streams from the rate lanes, applying further permutations when additional output is required).

---

## Features

- **Exact NIST FIPS 202 Engine (`BigInt`):**
  - Supports all 6 standard variants: `SHA3-224`, `SHA3-256`, `SHA3-384`, `SHA3-512`, `SHAKE128`, and `SHAKE256`.
  - Full `pad10*1` + domain-separation padding (`0x06` for SHA-3, `0x1F` for SHAKE) with boundary-accurate handling.
  - Multi-block message absorption and **true multi-block XOF squeezing** for `SHAKE128` / `SHAKE256` (configurable `1–512` output bytes; strictly reads from Rate lanes and re-applies `Keccak-f[1600]` between squeeze blocks).
  - Live in-browser output cross-checking against [`@noble/hashes/sha3`](https://github.com/paulmillr/noble-hashes) on every input and XOF length, plus known-answer test (KAT) matching for published NIST test vectors.
- **Interactive Guide & Video-Subtitle Narration:**
  - Built-in **"What is SHA-3?"** explainer modal (opens on first visit, remembered in `localStorage`, always reopenable via `?` or **Guide**), covering the two-phase sponge construction, internal state / rate / capacity allocation, the five mathematical transformations, distinctions between Keccak, SHA-3, SHAKE, and FIPS 202, SHA-3 vs. SHA-2 comparison, and authoritative NIST/RFC references.
  - Video-subtitle step narration directly beneath the 3D prism with a fixed-height panel (keeping the 3D viewport steady), guided stepping through Absorption and Round 0, and a single contextual CTA (`Continue Animation` / `Pause Animation`).
- **3D Voxel Prism (`5 × 5 × 64`):**
  - Renders all 1,600 state bits via `THREE.InstancedMesh` with directional faceted shading, bevelled cube seams, per-instance HDR self-emission (`aGlow`), `HalfFloatType` `UnrealBloomPass`, and subtle radial chromatic aberration (toggleable via **Bloom + CA**).
  - Smooth continuous forward and backward step animations: modular Z-rotation with wrap-around arcs for `ρ`, HSL colour-blended arched lane rearrangements for `π`, and choreographed bit-value transitions for `θ`, `χ`, `ι`, `Absorb`, and `Squeeze`.
  - Camera presets (`Iso`, `XY Front`, `XZ Top`, `YZ Side`, `Reset`), interactive Z-slice plane (`z = 0..63`), dormant zero-bit toggle, and raycasted hover/click lane selection.
- **5×5 Lane Inspector:**
  - Displays all 25 64-bit lanes simultaneously with live `8 × 8` bit matrices, `R` / `C` / `OUT` badges, ρ rotation offsets, full 16-character lane hex, binary bit breakdown (`MSB → LSB`), and exact per-lane step equations.
  - Collapsible drawer for full-viewport 3D inspection.
- **Analysis Modes & Input Flexibility:**
  - **Raw State:** Cyan Rate (`r`) and amber Capacity (`c`) state visualisation, highlighting extracted output bits during Squeezing.
  - **Avalanche (1-bit):** Flips a single bit strictly inside the raw message bytes before padding (never corrupting domain/padding bits), showing exact byte mutation (`B[i]·b: 0x61 → 0x60`), live 1,600-bit state Hamming distance, and Digest A vs. Digest B bit diff.
  - **Step Delta:** Highlights bits flipped between consecutive sub-steps (`S[t] ⊕ S[t-1]`).
  - **UTF-8 / HEX Input:** Switch between UTF-8 text and raw hexadecimal byte input, with quick presets including a 200-byte multi-block message.

---

## Supported FIPS 202 Algorithms

| Variant    | Rate (`r`) | Capacity (`c`) | Rate Lanes / Bytes | Capacity Lanes | Domain + Pad Byte | Output Length |
|------------|-----------:|---------------:|-------------------:|---------------:|------------------:|---------------|
| `SHA3-224` | 1152 bits  | 448 bits       | 18 lanes (144 B)   | 7 lanes        | `0x06`            | 224 bits (28 B) |
| `SHA3-256` | 1088 bits  | 512 bits       | 17 lanes (136 B)   | 8 lanes        | `0x06`            | 256 bits (32 B) |
| `SHA3-384` | 832 bits   | 768 bits       | 13 lanes (104 B)   | 12 lanes       | `0x06`            | 384 bits (48 B) |
| `SHA3-512` | 576 bits   | 1024 bits      | 9 lanes (72 B)     | 16 lanes       | `0x06`            | 512 bits (64 B) |
| `SHAKE128` | 1344 bits  | 256 bits       | 21 lanes (168 B)   | 4 lanes        | `0x1F`            | Configurable XOF (`1–512 B`, default 32 B) |
| `SHAKE256` | 1088 bits  | 512 bits       | 17 lanes (136 B)   | 8 lanes        | `0x1F`            | Configurable XOF (`1–512 B`, default 64 B) |

---

## Quick Start

### Prerequisites

- **Node.js** 20+
- **pnpm** 10+

### Install & Run

```bash
pnpm install
pnpm dev
```

Open [http://localhost:5173](http://localhost:5173) in your browser.

### Scripts

| Command          | Description                                      |
|------------------|--------------------------------------------------|
| `pnpm dev`       | Start the Vite development server with HMR       |
| `pnpm test`      | Run the Vitest FIPS 202 cryptographic test suite |
| `pnpm typecheck` | Run strict TypeScript checking (`tsc --noEmit`)  |
| `pnpm build`     | Typecheck and build the production bundle (`dist/`) |
| `pnpm preview`   | Preview the production build locally             |

---

## Keyboard Shortcuts

| Key       | Action                                    |
|-----------|-------------------------------------------|
| `Space`   | Play / Pause timeline                     |
| `←` / `→` | Step Backward / Forward                   |
| `Home`    | Reset to Initial State                    |
| `1`       | Switch to **Raw State** mode              |
| `2`       | Switch to **Avalanche** mode              |
| `3`       | Switch to **Step Delta** mode             |
| `?`       | Open / close the **About SHA-3** guide    |
| `Esc`     | Close the **About SHA-3** guide when open |

---

## Project Structure

```text
├── .github/
│   ├── dependabot.yml           # Automated weekly dependency & Actions updates
│   └── workflows/ci.yml         # Typecheck, Vitest, and Vite build CI pipeline
├── index.html                   # App shell & font imports
├── src/
│   ├── main.ts                  # Application bootstrap & keyboard shortcuts
│   ├── crypto/
│   │   ├── types.ts             # Variant, Snapshot, and KeccakResult types
│   │   ├── constants.ts         # Variant params, FIPS 202 ρ offsets, RC[0..23], NIST vectors
│   │   ├── keccak.ts            # Pure FIPS 202 sponge & Keccak-f[1600] engine
│   │   ├── reference.ts         # Live independent cross-check via @noble/hashes/sha3
│   │   └── keccak.test.ts       # Vitest suite (NIST KATs, padding, multi-block, @noble/hashes cross-check)
│   ├── state/
│   │   └── store.ts             # Typed topic-based reactive AppStore
│   ├── scene/
│   │   ├── palette.ts           # Cyan & amber color grade and HDR glow constants
│   │   ├── shaders.ts           # Radial Chromatic Aberration + cinematic grade ShaderPass
│   │   └── VoxelPrismScene.ts   # Three.js InstancedMesh prism, smooth animations, HalfFloat Bloom
│   ├── ui/
│   │   ├── ExplainerModal.ts    # First-visit & `?`-triggered SHA-3 technical primer + references
│   │   ├── StepSubtitleBar.ts   # Fixed-height video-subtitle step narration & guided CTA
│   │   ├── TopBar.ts            # Brand emblem, input/encoding, variant/XOF, mode, digest bar
│   │   ├── SceneOverlay.ts      # Floating camera, Z-slice, FX toggles, hover tooltip, legend
│   │   ├── LaneInspector.ts     # 5×5 8×8 canvas lane grid & selected lane telemetry card
│   │   └── TimelineDock.ts      # Transport controls, speed, dynamic multi-block scrubber
│   └── styles/
│       └── main.css             # Tailwind CSS v4 + glassmorphic surfaces & custom sliders
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## Cryptographic Verification

The unit test suite ([src/crypto/keccak.test.ts](../src/crypto/keccak.test.ts)) verifies:

- All 12 official NIST FIPS 202 test vectors (`""` and `"abc"`) across `SHA3-224`, `SHA3-256`, `SHA3-384`, `SHA3-512`, `SHAKE128`, and `SHAKE256`.
- `pad10*1` block boundary cases (`rateBytes - 1`, `rateBytes`, and `rateBytes + 1`).
- Multi-block XOF squeezing (`SHAKE128` at 200 bytes and `SHAKE256` at 160 bytes) against OpenSSL reference outputs.
- Message-only 1-bit flipping for Avalanche mode without mutating domain separation or padding bytes.
- Live cross-check against `@noble/hashes/sha3` across all 6 variants, 14 message boundary lengths (`0`–`300` bytes), and multi-block XOF output lengths (`1`–`200` bytes).
- Multi-block absorption snapshot integrity and verifying that capacity lanes are not directly modified during absorption.

---

## Authoritative References

- [NIST FIPS 202 — SHA-3 Standard](https://csrc.nist.gov/pubs/fips/202/final)
- [NIST FIPS 180-4 — Secure Hash Standard](https://csrc.nist.gov/pubs/fips/180-4/upd1/final)
- [NIST SP 800-185 — SHA-3 Derived Functions](https://csrc.nist.gov/pubs/sp/800/185/final)
- [NIST FIPS 203 — Module-Lattice-Based Key-Encapsulation Mechanism (ML-KEM)](https://csrc.nist.gov/pubs/fips/203/final)
- [NIST FIPS 204 — Module-Lattice-Based Digital Signature Standard (ML-DSA)](https://csrc.nist.gov/pubs/fips/204/final)
- [Keccak Team Official Documentation](https://keccak.team/)
- [RFC 9106 — Argon2 Memory-Hard Function](https://www.rfc-editor.org/rfc/rfc9106.html)

---

## License

Licensed under the [Apache License, Version 2.0](../LICENSE).
