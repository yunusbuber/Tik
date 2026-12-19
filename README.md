# Ek İşler — Monad Edition

**[English](#english) · [Türkçe](#türkçe)**

Built for **Monad Blitz Kayseri 2026** (Monad Testnet · Chain ID `10143` · `https://testnet-rpc.monad.xyz` · [MonadVision](https://testnet.monadvision.com)).

> **Prior Work Disclosure (Gate #1):**
> The product concept, anti-fraud rules, and Code 1 / Code 2 / End-of-Day QR workflow originate from our earlier hackathon project [`altunbaymirac/Ek-isler-stellar-hackathon`](https://github.com/altunbaymirac/Ek-isler-stellar-hackathon) (Stellar / Soroban / Trustless Work / TR Mock Anchor).
> **Built fresh at Monad Blitz Kayseri:** Full EVM architecture rewrite in Solidity (`EkIsler.sol`, `JobEscrow.sol`, `MockUSDC.sol`), isolated per-job escrow factory for parallel execution, atomic single-transaction close (removing Soroban's 16 KB event-limit batching), MIP-8 contiguous storage packing, `eth_sendRawTransactionSync` integration with live latency telemetry, simplified on-chain TRY ⇄ USDC ramp (`faucet`/`burn`), Hardhat test suite + E2E script, and a refreshed Monad Blitz Kayseri UI.

---

<a id="english"></a>

## English

**Safe payment splitting for short-term gigs where funds sit in an isolated per-job `JobEscrow` contract instead of with a middleman. Every worker signs off on their own share, and on-site steps are proven with codes and a QR.**

### Why Monad Fits Better Than Before

| Dimension | Earlier Stellar Build | Monad Blitz Build (Today) |
|---|---|---|
| **Escrow custody** | External Trustless Work WASM (0.3% fee) | Dedicated `JobEscrow.sol` per job (**0% fee**, zero custody in `EkIsler`) |
| **Parallelism** | Shared ledger state | Isolated `JobEscrow` per job → **no cross-job storage contention** |
| **Job closing** | Batched (`Closing` + `continue_close`, max 3/tx due to 16 KB event cap) | **One atomic transaction** (`completeAndSplit` / `releaseAfterDeadline`) |
| **Confirmation UX** | Async poll loop | **`eth_sendRawTransactionSync`** synchronous receipt (~0.6s on Monad) + live ms telemetry |
| **Storage layout** | Generic persistent keys | **MIP-8 friendly struct packing** (`Stakeholder`, `LocationProof`, `Alert`) |
| **Auth model** | Soroban `require_auth` | Pure `msg.sender` (no hard-coded `ecrecover`, smart-account & PQ-ready) |
| **Fiat ramp** | External SEP-1/10/12/38/6 mock anchor | Simplified 1-click on-chain `MockUSDC` (`faucet` / `burn`) + TR IBAN check |

### Rules Enforced On-Chain

1. **No share fraud:** Employer **cannot** call `deposit(jobId)` (`NotAllAccepted`) until every worker signs `acceptJob(jobId)` with their own wallet.
2. **Code 1 (`checkIn`) · Arrival proof:** 12-char Crockford Base32 code given in person. Only its `sha256` hash sits on-chain. **Moves zero money.**
3. **Code 2 (`confirmPresenceAll`) · Mid-shift roll call:** Enforced on-chain to the 15-minute window starting at the midpoint of `[workStart, workEnd]`. **Moves zero money.**
4. **End-of-Day QR (`claim`) · Full payout:** 256-bit random secret scanned at the end of the job releases the worker's full share immediately (**0% fee**).
5. **Location proof (`submitLocation`) · Privacy-first:** Only distance (meters) and salted `sha256` hash go on-chain; raw GPS stays on the worker's device.
6. **Safety valves:** If the contractor withholds Code 1, the arbiter calls `arbiterConfirmArrival` or `arbiterRelease`. After `deadline`, anyone can call `releaseAfterDeadline`: arrived workers get paid atomically and no-shows move to `disputed` for `JobEscrow.resolveDispute`. Mutual cancellation (`refund`) requires both employer and contractor.

### Run Locally

```bash
# 1. Contracts: install, compile, test, E2E
cd contracts
npm install
npx hardhat compile
npx hardhat test
npx hardhat run scripts/e2e.ts

# 2. Local node + deploy (writes frontend/src/lib/deployments.json automatically)
npx hardhat node
# in another terminal:
cd contracts && npm run deploy:local

# 3. Frontend
cd frontend
npm install
npm run dev   # http://localhost:5173
```

### Deploy to Monad Testnet (`10143`)

1. Copy `contracts/.env.example` to `contracts/.env` and set your funded testnet `PRIVATE_KEY` (get MON from `https://faucet.monad.xyz`).
2. Deploy:
   ```bash
   cd contracts
   npm run deploy:monad
   ```
   This deploys `MockUSDC` and `EkIsler` to Monad Testnet and updates `frontend/src/lib/deployments.json`.
3. Build or deploy `frontend/` (ready for Vercel via `vercel.json`).

### 90-Second Demo Script

1. **0:00–0:15 (Problem & Monad fit):** Show isolated `JobEscrow` architecture, 0% fee, and `eth_sendRawTransactionSync` latency badge.
2. **0:15–0:30 (Create job + anti-fraud):** Contractor creates a 20 USDC job (40/30/30, Erciyes Teknopark, Kayseri). Employer tries to fund → blocked on-chain with `NotAllAccepted`.
3. **0:30–0:50 (Approve + fund + codes):** Workers call `acceptJob`. Employer funds `JobEscrow` (`EkIsler` balance stays `0`). Contractor creates SHA-256 commitments.
4. **0:50–1:10 (Code 1 + End-of-Day QR):** Worker enters Code 1 (balance stays `0`), then scans End-of-Day QR → full 6.00 USDC arrives instantaneously with MonadVision link + ms telemetry.
5. **1:10–1:30 (Close + Ramp):** Employer closes job atomically in 1 tx; worker withdraws USDC → TRY to a TR IBAN via `MockUSDC.burn()`.

---

<a id="türkçe"></a>

## Türkçe

**Kısa süreli işlerde paranın aracıda değil, her iş için ayrı açılan izole `JobEscrow` akıllı kontratında durduğu güvenli ödeme paylaşımı. Her çalışan kendi payını cüzdanıyla onaylar; saha adımları kodlar ve QR ile kanıtlanır.**

### Önceki Çalışma Bildirimi (Gate #1)

Ürün fikri ve Kod 1 / Kod 2 / Gün Sonu QR kuralları önceki Stellar hackathon projemizden ([`altunbaymirac/Ek-isler-stellar-hackathon`](https://github.com/altunbaymirac/Ek-isler-stellar-hackathon)) gelmektedir. **Bugün Monad Blitz Kayseri'de sıfırdan yapılanlar:** Solidity (`EkIsler.sol`, `JobEscrow.sol`, `MockUSDC.sol`) mimarisi, paralel yürütmeye uygun iş başına izole escrow, tek işlemde atomik kapanış, MIP-8 storage paketleme, `eth_sendRawTransactionSync` gecikme telemetrisi, sadeleştirilmiş TL ⇄ USDC ramp ve yeni Monad Blitz Kayseri arayüzü.

### Hızlı Kurulum

```bash
cd contracts
npm install
npx hardhat test
npx hardhat run scripts/e2e.ts

# Monad Testnet'e deploy (.env içinde PRIVATE_KEY gerekir):
npm run deploy:monad

cd ../frontend
npm install
npm run dev
```
