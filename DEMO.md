# IceLedger — Hackathon Demo Script (Under 3 Minutes)

**Goal:** Show judges a working, honest, deterministic water-allocation tool with clear AWS architecture and zero hype.

**Before recording:**
- Open the app on **Overview** (`/`).
- Confirm the `SIMULATED DEMO DATA` badge is visible in the top bar and the footer API indicator says `Healthy`.
- Reset to exact seed data (`Requests` → `Reset demo data`) so every number matches the script.

---

### 0:00 – 0:20 · Problem
> "In Ladakh, Ice Stupas freeze winter water so villages can irrigate crops in spring. When meltwater falls short of demand, someone has to decide who gets water — and why. IceLedger is a decision-support tool built on AWS that runs three policies on the same shortage and explains every single drop."

### 0:20 – 0:40 · Overview Dashboard (`/` )
- Point to the KPI cards: **100,000 L available**, **160,000 L requested**, **60,000 L shortage**.
- Point to the amber **SHORTAGE** banner and the **SIMULATED DEMO DATA** badge.
> "First, notice we're completely honest: all data is synthetic demo data, and IceLedger doesn't create water or use IoT sensors. Right here we see a 60,000-litre shortfall across five villages."

### 0:40 – 1:00 · First-Come-First-Served (`/allocate` → FCFS)
- Select **First-Come-First-Served** and run (or open the pre-seeded FCFS run in History).
- Highlight Village D (**Critical urgency, Flowering peas**) = **0 L** and Village E (**22,000 L entitlement**) = **0 L**.
> "Under First-Come-First-Served, villages A, B, and C drain all 100,000 litres. Village D — our most critical crop — and Village E — with a historical entitlement — get literally zero."

### 1:00 – 1:20 · Equal Share (`/compare` → Equal column)
- Switch to **Compare** and point to the **Equal Share** bar/column (`20,000 L` each).
- Highlight the red violation cells: **B (24k entitlement) gets 20k**, **E (22k entitlement) gets 20k**.
> "Equal sharing gives everyone 20,000 litres, which looks neat — until you see it violates both Village B's and Village E's historical entitlements."

### 1:20 – 1:50 · IceLedger Two-Stage Policy (`/allocate` → IceLedger)
- Point to **"How IceLedger decides"** panel (Stage 1 floors: `83,000 L`, Stage 2 priority-weighted extra: `17,000 L`).
- Read one village's deterministic explanation out loud (e.g., **Village D** or **Village B**).
> "IceLedger secures every hard floor first — 83,000 litres total — then splits the remaining 17,000 litres by priority score using exact largest-remainder rounding. Zero litres created, zero lost, zero entitlement violations. And every explanation is built deterministically from computed numbers — AI never decides who gets water."

### 1:50 – 2:20 · Compare Page + What-If Slider (`/compare`)
- Drag the **What-If Available Water** slider from `100,000 L` down to **`75,000 L`**.
- Point to the red **SHORTAGE MODE ACTIVE** banner (`floors 83,000 L > supply 75,000 L`).
- Toggle **Hard Entitlements** off and back on to show policy transparency.
> "When supply drops below the sum of hard floors, IceLedger never silently breaks a rule — it enters Shortage Mode, scales proportionally, and flags every shortfall. Communities can also toggle whether entitlements are hard floors or soft priority weights."

### 2:20 – 2:45 · AWS Evidence
- Show the **footer API status** (`Healthy`), **History** page with saved runs & JSON inputs snapshot.
- In AWS Console (after deploy), briefly show:
  1. **Amplify Hosting** public URL.
  2. **CloudWatch Logs** line from `/aws/lambda/iceledger-api-prod`:
     `{"level":"INFO","event":"allocation_run","runId":"...","policy":"iceledger","totals":{...}}`
  3. **DynamoDB** table `iceledger-runs-prod` showing persisted run items.

### 2:45 – 2:55 · Closing Line
> "IceLedger does not create more water. It helps communities make better, more transparent decisions about the water they already have."
