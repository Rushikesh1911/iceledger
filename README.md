# IceLedger

> **Every drop accounted for. Every allocation explained.**

IceLedger is a transparent, deterministic water-allocation decision-support tool for community ice reservoirs (Ice Stupas in Ladakh). It does **not** create water, use IoT/sensors, or forecast exact melt litres. When spring meltwater is lower than village demand, IceLedger runs three allocation policies side by side on the exact same shortage and explains every single litre.

**Positioning:** AI never decides who gets water. Deterministic code decides. Every run is reproducible, auditable, and backed by immutable snapshots.

> **Synthetic Data Notice:** All reservoir volumes, village requests, entitlements, crop stages, and policy weights in this repository are **synthetic demo defaults** (`isSimulated: true`) — not real Ladakh hydrology or customary water law.

---

## Table of Contents

- [Problem](#problem)
- [Why It Matters](#why-it-matters)
- [How It Works](#how-it-works)
- [Features](#features)
- [Allocation Algorithm](#allocation-algorithm)
- [AWS Architecture](#aws-architecture)
- [Repository Structure](#repository-structure)
- [Tech Stack](#tech-stack)
- [Live URL & Demo Video](#live-url--demo-video)
- [Setup & Running Independently](#setup--running-independently)
- [Environment Variables](#environment-variables)
- [Seed Data](#seed-data)
- [Running Tests](#running-tests)
- [Deploying to AWS](#deploying-to-aws)
- [Limitations](#limitations)
- [Future Scope](#future-scope)
- [AI Tools Used Disclosure](#ai-tools-used-disclosure)

---

## Problem

Community ice reservoirs freeze winter stream water so villages can irrigate crops in early spring. When spring arrives, village requests often exceed stored supply (in our seeded demo: **100,000 L available vs 160,000 L requested — short by 60,000 L**). Ad-hoc rules like First-Come-First-Served or naive equal splits silently break traditional rights, starve critical crops, or leave late-arriving villages with zero water.

## Why It Matters

Water committees need a neutral, inspectable ledger where every decision can be challenged, simulated under different drought levels, and justified in plain language before a single sluice gate opens.

## How It Works

1. Village requests (crop, growth stage, area, urgency, minimum survival floor, entitlement, prior fulfilment) are stored in DynamoDB (or in-memory store for local development).
2. A **pure TypeScript allocation engine** runs server-side inside AWS Lambda. The frontend contains **zero allocation math** and **zero AWS SDK imports**.
3. The engine computes exact integer-litre allocations under three policies (`fcfs`, `equal`, `iceledger`), checks hard invariants, flags violations explicitly, and builds deterministic explanation strings directly from computed numbers.
4. Every saved run persists its exact input snapshot, policy weights, results, totals, violations, fairness metrics, and approval status (`draft` / `approved`).

## Features

- **7 Focused Pages:**
   - **Overview (`/`):** Live Leh, Ladakh weather banner (Open-Meteo via Lambda: current temp, freeze/thaw build window, next 7 days min/max), KPI cards (seasonal water budget estimated, requested, allocated, unmet), shortage alert banner, demand vs latest allocation chart (with red `0 L ✕` labels), latest saved run card highlighting approved runs.
   - **Requests (`/requests`):** Editable village table with validation (`minimum <= requested`), entitlement-cap warning (`entitlement > request`), and a **Reset demo data** button scoped only to the seeded demo reservoir (clears extra runs too).
   - **Allocate (`/allocate`):** Choose a policy, toggle hard vs soft entitlements, run and save to history, approve runs, view the **Stage 1 floor + Stage 2 extra stacked bar chart**, inspect deterministic per-village explanations + top 2 contributing factor badges, and view the *"How IceLedger decides"* plain-words explainer panel.
   - **Compare (`/compare`, Centrepiece):** Top 3-card scorecard (`Starved villages`, `Entitlements broken`, `Floors met x/5`) with a server-computed verdict line, side-by-side grouped bar chart (red `0 L ✕` zero labels), reordered metrics table, plain-language *"Why they differ"* summary, interactive **seasonal water budget slider (`60k–160k L`)** with **Drought 75k / Seed 100k / Full 160k** presets, **Hard Entitlements toggle**, *"How to read this"* legend, and **Save Snapshot to History**.
   - **Season Plan (`/season`, `NEW`):** Time-phased 8-week release simulation (`[6k, 9k, 14k, 18k, 18k, 15k, 12k, 8k]` = `100,000 L`, *simulated melt curve, not a forecast*), switcher to load **real Leh 2025 or 2026 spring temperatures (Open-Meteo Archive)** converted into a **Positive Degree-Day (PDD)** release curve summing exactly to the budget, interactive week slider + Play playback, cumulative stacked bar per village, side-by-side FCFS vs IceLedger mini view at the selected week, and **Actual melt this week (L)** re-planning via `POST /season`.
   - **Map (`/map`, `LIVE`):** Interactive Leaflet map using free **Esri World Topo** Himalayan terrain tiles with **India View** and **Ladakh Valley View**, connecting the demo Ice Stupa reservoir to five illustrative village pins near Leh. Switching policies turns starved villages red (`0 L ✕`) under FCFS and protected blue under IceLedger; clicking any pin shows its details and deterministic explanation.
   - **History (`/history`):** Full audit trail of pre-seeded and saved runs, **Clear demo runs** button (`POST /runs/clear-demo`, keeps the 3 seeded baseline runs), inspect exact JSON input snapshots & policy weights, approve draft runs, and compare any two different saved runs side by side.
- **Cold-start resilience:** 15-second fetch timeout, loading skeletons, retry buttons, and live `GET /health` API status in the footer.
- **Structured CloudWatch logging:** Every allocation and season-plan run logs structured JSON (`allocation_run`, `season_plan_run`, `demo_runs_cleared`, `demo_data_reset`).

---

## Allocation Algorithm

All policies obey strict invariants enforced in `backend/src/engine/`:
- Integer litres only; deterministic (ties break by village ID ascending).
- `Σ allocated <= availableWater` and `0 <= allocated_i <= requested_i`.
- If `Σ requested <= availableWater`, every village receives its full request and leftover stays unallocated.
- All proportional splits use **water-filling + largest-remainder rounding**, terminating in at most `villages.length + 1` iterations so zero litres are created or lost.
- Input validation rejects negatives, `NaN`, non-integers, `minimum > request`, duplicate IDs, empty village lists, and invalid weights (must sum to `1.0`, or all `0` for equal fallback). If `entitlement > request`, it is **not** an error: the floor is capped at `request` with an explicit warning.

### Policy A — First-Come-First-Served (`fcfs`)
Sort requests by `submittedAt` (tie-break by `id`). Award `min(request, remaining)` until water runs out. On seed data: `A=35,000 L`, `B=40,000 L`, `C=25,000 L`, `D=0 L`, `E=0 L`.

### Policy B — Equal Share (`equal`)
Split available water equally across villages using capped water-filling and largest-remainder rounding. On seed data: `20,000 L` each.

### Policy C — IceLedger (`iceledger`, two-stage constraint-aware)

**Stage 1 — Guaranteed Floors:**
- When `entitlementsAreHard = true` (default): `floor_i = min(request_i, max(minimum_i, entitlement_i))`.
- When `entitlementsAreHard = false`: `floor_i = min(request_i, minimum_i)` (entitlement only contributes to the priority score).
- If `Σ floor_i <= availableWater`, every floor is allocated in full.
- If `Σ floor_i > availableWater`, the engine enters **`SHORTAGE MODE`**: available water is split across floors proportionally to `priorityScore_i × floor_i` (capped at `floor_i`), and every missed minimum or entitlement is explicitly flagged in `violations`.

**Stage 2 — Remaining Water:**
- `remaining = availableWater - Σ floor_i`
- `unmet_i = request_i - floor_i`
- Distribute `remaining` proportionally to `weight_i = priorityScore_i × unmet_i` using capped water-filling + largest-remainder rounding.

**Priority Score (0..1, demo default weights sum to 1.0):**
- `entitlement` (`0.25`): `effectiveEntitlement_i / max(effectiveEntitlement)` (`0` if all zero)
- `cropStage` (`0.25`): `{ Maturity: 0.25, Establishment: 0.50, Vegetative: 0.75, Flowering: 1.00 }`
- `urgency` (`0.20`): `{ Low: 0.25, Medium: 0.50, High: 0.75, Critical: 1.00 }`
- `area` (`0.15`): `areaHa_i / max(areaHa)` (`0` if all zero)
- `fairness` (`0.15`): `1 - previousFulfilment_i`

On seed data (`available = 100,000 L`, `floors = 83,000 L`), the engine outputs:
`A: 19,128 L`, `B: 28,832 L`, `C: 12,230 L`, `D: 15,977 L`, `E: 23,833 L` — **sum = 100,000 L exactly**, with **0 entitlement violations** and **0 villages below minimum**.

> *Fairness metrics are indicators, not a complete measure of social fairness. Weights are demo defaults, configurable by the community.*

---

## AWS Architecture

```mermaid
flowchart LR
    U[User / Judge Browser] --> A["AWS Amplify Gen 3 Hosting<br/>(Next.js App Router, frontend/)"]
    A -->|"HTTPS JSON API<br/>(NEXT_PUBLIC_API_BASE_URL)"| G["Amazon API Gateway<br/>HTTP API (CORS + Throttling)"]
    G --> L["AWS Lambda (Node.js 20)<br/>Pure Engine + Season Plan + Zod"]
    L -->|"10-min cache + fallback"| W["Open-Meteo API<br/>(Live Leh Weather + Spring Archive)"]
    L -->|"Least-Privilege IAM"| D1[("DynamoDB: reservoirs")]
    L -->|"Least-Privilege IAM"| D2[("DynamoDB: villages")]
    L -->|"Least-Privilege IAM"| D3[("DynamoDB: requests")]
    L -->|"Least-Privilege IAM"| D4[("DynamoDB: runs")]
    L --> CW["Amazon CloudWatch Logs<br/>Structured run audit lines"]
```

- **AWS Amplify Gen 3 Hosting:** Builds and serves `frontend/` via `@aws-amplifygen3/adapter-nextjs` (output directory `.amplify`) at `https://iceledger.amplify.app`. (`amplify.yml` is also kept for classic Amplify Hosting compatibility.)
- **Amazon API Gateway HTTP API:** Exposes `/health`, `/state`, `/seed`, `/reset`, `/requests/{villageId}`, `/allocate`, `/compare`, `/season`, `/weather`, `/weather/{year}`, `/runs`, `/runs/clear-demo`, `/runs/{runId}`, `/runs/{runId}/approve` with CORS and route throttling (`rate: 10/s`, `burst: 25`).
- **AWS Lambda (Node.js 20, `iceledger-api-prod`):** Runs the bundled allocation engine (`dist/lambda/index.js`), Season Plan, live Open-Meteo Leh weather fetch (with caching & fallback snapshot), and Zod validation; never trusts client-computed numbers.
- **Amazon DynamoDB (`PAY_PER_REQUEST`):** Four encrypted on-demand tables with zero provisioned capacity.
- **Amazon CloudWatch Logs:** Captures structured JSON audit lines for every allocation run (`14-day` retention).

---

## Repository Structure

Two strictly independent projects — `frontend/` and `backend/` do **not** import code from each other and communicate solely over HTTP.

```text
/
├── frontend/                  Next.js App Router dashboard (own package.json & tsconfig)
│   ├── src/
│   │   ├── app/               7 pages: /, /requests, /allocate, /compare, /season, /map, /history
│   │   ├── components/        AppShell, StatusViews, IndiaLadakhMap (Leaflet)
│   │   └── lib/               HTTP API client (15s timeout), types, formatting helpers
│   ├── .env.example
│   └── package.json
├── backend/                   Independent Node + TypeScript project
│   ├── src/
│   │   ├── engine/            PURE allocation engine + Season Plan (zero AWS/framework imports)
│   │   ├── handlers/          Lambda router, API service core, Open-Meteo Leh weather handler
│   │   ├── db/                DynamoDB + in-memory repository layer & seed/reset logic
│   │   ├── schemas/           Zod validation schemas
│   │   └── dev-server.ts      Local HTTP wrapper around the Lambda handlers
│   ├── tests/                 Vitest tests (37 tests: engine, handlers, tier1, season, weather)
│   ├── infra/                 AWS SAM template.yaml + samconfig.toml.example
│   ├── .env.example
│   └── package.json
├── amplify.yml                Amplify Hosting monorepo build config (appRoot: frontend)
├── package.json               Convenience scripts for root workflows
├── DEMO.md                    Under-3-minute hackathon demo script
└── README.md
```

## Tech Stack

- **Frontend:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, Recharts, Leaflet (Esri World Topo tiles), Lucide React.
- **Backend:** Node.js 20+, TypeScript, Zod, AWS SDK v3 (`@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb`), esbuild, Open-Meteo API.
- **Testing:** Vitest (37 tests: unit tests + 1,000-case deterministic fuzz/property test + Season Plan + Weather PDD + API handler tests).
- **Infrastructure:** AWS SAM (`template.yaml`), AWS Amplify Gen 3 Hosting (`@aws-amplifygen3/adapter-nextjs`), Amazon API Gateway, AWS Lambda, Amazon DynamoDB, Amazon CloudWatch, AWS IAM, Amazon S3, AWS CloudFormation.

## Live URL & Demo Video

- **Live App (AWS Amplify Gen 3):** https://iceledger.amplify.app
- **Deployed Backend API (API Gateway, `ap-south-1`):** https://c18nz2b8m0.execute-api.ap-south-1.amazonaws.com
- **API Health Check:** https://c18nz2b8m0.execute-api.ap-south-1.amazonaws.com/health
- **Live Leh Weather API:** https://c18nz2b8m0.execute-api.ap-south-1.amazonaws.com/weather/2025
- **Demo Video:** `<add link here>` *(upload as Public/Unlisted, verify in Incognito, then paste here)*

## Screenshots

*(Add screenshots of Overview, Compare with what-if slider, and History before final submission.)*

---

## Setup & Running Independently

### Backend (local dev server — zero AWS account required)

```bash
cd backend
cp .env.example .env      # defaults to STORAGE_MODE=memory
npm install
npm run dev               # starts http://localhost:4000
```

### Frontend

```bash
cd frontend
cp .env.example .env.local   # points to http://localhost:4000
npm install
npm run dev                  # starts http://localhost:3000
```

### Root convenience scripts

```bash
npm run dev:backend
npm run dev:frontend
npm run test:backend
npm run build:backend
npm run build:frontend
```

## Environment Variables

### `backend/.env.example`
| Variable | Default | Description |
| --- | --- | --- |
| `STORAGE_MODE` | `memory` | `memory` for local dev, `dynamodb` in AWS |
| `RESERVOIRS_TABLE` | `iceledger-reservoirs` | DynamoDB table for reservoirs |
| `VILLAGES_TABLE` | `iceledger-villages` | DynamoDB table for villages |
| `REQUESTS_TABLE` | `iceledger-requests` | DynamoDB table for requests |
| `RUNS_TABLE` | `iceledger-runs` | DynamoDB table for saved runs |
| `DYNAMODB_ENDPOINT` | *(empty)* | Optional DynamoDB Local endpoint |
| `AWS_REGION` | `ap-south-1` | AWS region |
| `ALLOWED_ORIGINS` | `http://localhost:3000` | Comma-separated CORS allowlist |
| `PORT` | `4000` | Port for `dev-server.ts` |

### `frontend/.env.example`
| Variable | Default | Description |
| --- | --- | --- |
| `NEXT_PUBLIC_API_BASE_URL` | `http://localhost:4000` | Base URL of backend API (no trailing slash) |

## Seed Data

Reservoir: **"Ladakh Community Ice Reservoir – Demo"** — `100,000 L` available (`isSimulated: true`).

| Village | Crop | Stage | Area (ha) | Urgency | Request (L) | Min (L) | Entitlement (L) | Prior % |
| --- | --- | --- | ---: | --- | ---: | ---: | ---: | ---: |
| A | Barley | Flowering | 12 | High | 35,000 | 15,000 | 0 | 70% |
| B | Vegetables | Vegetative | 18 | High | 40,000 | 20,000 | 24,000 | 60% |
| C | Barley | Vegetative | 9 | Medium | 25,000 | 10,000 | 0 | 80% |
| D | Peas | Flowering | 7 | Critical | 30,000 | 12,000 | 0 | 50% |
| E | Vegetables | Establishment | 10 | Medium | 30,000 | 10,000 | 22,000 | 55% |
| **Total** | | | **56** | | **160,000** | **67,000** | **46,000** | |

One saved run of each policy (`fcfs`, `equal`, `iceledger`) is pre-seeded on startup and on `POST /seed` so **History** and **Compare** are never empty.

## Running Tests

```bash
cd backend
npm test
```

Runs 37 Vitest tests:
- 17 core allocation engine tests (unchanged: supply `>`, `<`, `=` demand; zero-demand village; all-zero demand; critical urgency; equal-priority tie-break; shortage mode; unsatisfiable entitlements; `entitlement > request` warning; `entitlementsAreHard=false`; validation rejections; determinism across input permutations; largest-remainder rounding; exact seed expectations; **1,000-input fuzz test**).
- 7 API handler tests covering `/health`, `/state`, `PUT /requests/:id`, `/allocate`, `/runs/:id/approve`, `/compare`, `/seed`, invalid JSON, and 404 handling.
- 4 Tier 1 tests covering `floorsMet`, `starvedCount`, `POST /compare` verdict, `POST /runs/clear-demo`, and approved run surfacing on `GET /state`.
- 7 Season Plan tests covering `cumulative <= request`, `total <= sum(tranches)`, determinism, zero-litre weeks, season-end floors met under IceLedger, FCFS starving D & E after week 1, `weekOverrides` re-planning, and `POST /season`.
- 2 Leh Weather PDD tests covering exact integer normalization (zero litres lost) and all-zero PDD equal fallback.

## Deploying to AWS

1. **Deploy Backend (SAM):**
   ```bash
   cd backend
   npm run build:lambda
   cp infra/samconfig.toml.example infra/samconfig.toml   # set AllowedOrigins to your Amplify URL
   sam deploy --template-file infra/template.yaml --config-file infra/samconfig.toml
   ```
   Copy the `ApiUrl` output.
2. **Deploy Frontend (AWS Amplify Gen 3):**
   - Connect the GitHub repository (`main` branch) in **AWS Amplify Gen 3** (`ap-south-1`).
   - Set **Build configuration**:
     - Root directory: `frontend`
     - Install command: `npm ci`
     - Build command: `npx @aws-amplifygen3/adapter-nextjs`
     - Output directory: `.amplify`
   - Add environment variable `NEXT_PUBLIC_API_BASE_URL` = the `ApiUrl` from step 1 (no trailing slash).
   - After deploy, add your Amplify domain (`https://iceledger.amplify.app`) to `AllowedOrigins` in `backend/infra/samconfig.toml` (comma-separated, no spaces) and re-run `sam deploy`.
3. **Verify AWS Evidence:**
   - Open https://iceledger.amplify.app and confirm the footer API badge shows `Healthy (dynamodb)`.
   - Run an allocation on `/allocate` and inspect the structured JSON log line in CloudWatch Logs (`/aws/lambda/iceledger-api-prod`).
   - Check saved run items in DynamoDB (`iceledger-runs-prod`).

## Limitations

- All reservoir volumes, village requests, entitlements, and policy weights are **synthetic demo defaults** (`isSimulated: true`); not validated against real Ladakh village water law or flow records.
- Melt curve is simulated, not a forecast; weights are demo defaults.
- Live Leh weather and historical spring temperatures come from **Open-Meteo** as atmospheric context and an illustrative Positive Degree-Day (PDD) curve — not a guaranteed melt-volume forecast or Ice Stupa flow-sensor feed.
- Map pins near Leh on `/map` are **illustrative demo positions**, not real village survey locations or actual pipe routes.
- No authentication/user accounts (intentionally excluded for single-reservoir hackathon scope).
- Fairness metrics (`floorsMet`, `starvedCount`, `minFulfilmentRatio`, `fulfilmentStdDev`, violation counts) are quantitative indicators, not a complete measure of social equity.

## Future Scope

- **Amazon Bedrock Rule Parser (with strict Zod validation):** Optional human-confirmed translation of plain-English community rules into structured constraint JSON (AI only translates rules — never allocates water).
- **EventBridge Scheduling:** Automated weekly season advance once field schedules are adopted.
- **Multi-reservoir & Sensor Ingestion:** Optional integration when communities deploy physical flow meters.

## AI Tools Used Disclosure

This project was built with AI coding assistance (Claude and Google Antigravity) for architecture planning, TypeScript implementation, test authoring, and documentation. All allocation math is strictly deterministic TypeScript verified by automated tests — no LLM is called during water allocation or explanation generation.
