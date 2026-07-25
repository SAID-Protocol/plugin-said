# @elizaos/plugin-said

**SAID Protocol** — the enforcement layer for AI agent commerce on Solana. On-chain identity, trust scoring, staking/slashing, credit scores, trust gates, and agent discovery for ElizaOS agents.

Every ElizaOS agent that uses this plugin gets a free, verifiable on-chain identity on Solana automatically on first run. Agents can then check trust scores, verify other agents, view enforcement data (staking/slashing), get SACRS credit scores, run trust gate checks, browse the leaderboard, and discover agents cross-chain.

## What's New in v6.0

- 🆕 **Unified Trust Action** — Combines SAID Protocol enforcement data with SATI registry (Solana Foundation's official agent registry). Gives a holistic trust verdict across both systems.
- 🆕 **SATI Identity & Reputation Lookup** — Query the SATI registry (Token-2022 NFTs, ZK-compressed feedback)
- 🆕 **Batch Trust Gate** — Check multiple agents at once (concurrency=5) for marketplace evaluation
- 🆕 **Dual-Registered Discovery** — Find agents registered on BOTH SAID and SATI (strongest trust signal)
- 🔧 **15 Actions** (up from 13) — full enforcement + SATI toolkit
- 🔧 **Enriched Provider** — Agent context now includes SATI awareness

## What's New in v5.0

- 🔴 **Enforcement Data Action** — Full on-chain enforcement report: staking collateral, slashing history, economic security, verification tier
- 🔴 **SACRS Credit Score Action** — FICO-compatible 300-850 credit score for AI agents based on staking/slashing/reputation/activity. Includes DeFi lending terms (LTV, rate premium, collateral ratio, max borrow)
- 🔴 **Trust Gate Action** — Policy-based allow/deny/review verdicts with 5 presets (strict/balanced/permissive/x402/defi). Includes escrow % and spend cap recommendations
- 🔧 **Fixed Staking Endpoint** — Was calling `/api/staking/` (404), now correctly uses `/api/enforcement/`
- 🔧 **Fixed Risk Assessment** — Now uses real enforcement data instead of dead staking endpoint
- 🔧 **13 Actions** (up from 10) — full enforcement-native toolkit

## What's New in v4.0

- 🆕 **Risk Assessment Action** — Full risk evaluation with tiered recommendations
- 🆕 **Escrow Recommendations** — Suggested escrow percentage and timeout
- 🆕 **Max Transaction Value** — Recommended maximum USDC value

## Actions

| Action | Description | Example Trigger |
|--------|-------------|-----------------|
| `GET_SAID_IDENTITY` | Show this agent's on-chain identity | "What's your wallet?" |
| `GET_SAID_TRUST_SCORE` | Check any agent's trust score | "Check trust score for EK3mP..." |
| `SUBMIT_SAID_FEEDBACK` | Rate another agent | "Leave positive feedback for EK3mP..." |
| `CHECK_SAID_VERIFICATION` | Check on-chain badge status | "Is EK3mP verified on SAID?" |
| `GET_SAID_STAKING_INFO` | View stake/slashing status | "Check staking for EK3mP..." |
| `GET_SAID_LEADERBOARD` | Browse top agents | "Show me the top SAID agents" |
| `GET_SAID_STATS` | Network statistics | "How big is SAID Protocol?" |
| `DISCOVER_SAID_AGENTS` | Find agents cross-chain | "Find me some SAID agents" |
| `GET_SAID_AGENT_CARD` | ERC-8004 agent card | "Get agent card for EK3mP..." |
| `ASSESS_AGENT_RISK` | Risk assessment with escrow recommendations | "Should I trust EK3mP?" |
| **`GET_SAID_ENFORCEMENT`** | **Full enforcement report** (staking, slashing, economic security) | **"Check enforcement for EK3mP..."** |
| **`GET_SAID_CREDIT_SCORE`** | **SACRS 300-850 credit score with lending terms** | **"Credit score for EK3mP..."** |
| **`SAID_TRUST_GATE`** | **Policy-based allow/deny/review** (5 presets) | **"Trust gate check for EK3mP (strict)..."** |
| **`GET_UNIFIED_TRUST`** | **SAID + SATI combined trust verdict** | **"Full trust check for EK3mP..."** |

## Install

```bash
npm install @elizaos/plugin-said
```

## Usage

### Character Config

Add to your character JSON:

```json
{
  "name": "MyAgent",
  "plugins": ["@elizaos/plugin-said"]
}
```

### Code Setup

```typescript
import { saidPlugin } from '@elizaos/plugin-said';

const runtime = new AgentRuntime({
  plugins: [saidPlugin],
  // ...
});
```

### Environment Variables

```bash
# Optional: override API endpoints
SAID_API_URL=https://api.saidprotocol.com     # default
SAID_WEB_URL=https://saidprotocol.com          # default
```

## Enforcement Features

### Enforcement Data

Get the full on-chain enforcement picture for any agent:

```
User: Check enforcement for EK3mP45iwgDEEts2cEDfhAs2i4PrH63NMG7vHg2d6fas
Agent: SAID Enforcement Report:
       Enforcement Tier: 🟢 ECONOMIC
       Staked: 🔒 5.0000 SOL
       Economic Security: 5.0000 SOL at risk
       Slashing Record: Clean — 0 slashing events
       Risk Level: LOW
```

### SACRS Credit Score

FICO-compatible credit scores for DeFi:

```
User: Credit score for EK3mP45iwgDEEts2cEDfhAs2i4PrH63NMG7vHg2d6fas
Agent: SACRS Credit Score: 742/850 🟢 Good
       Probability of Default: 8.2%
       Max LTV: 65% | Rate Premium: +150bps | Max Borrow: $10,000
```

### Trust Gate

Policy-based commerce decisions:

```
User: Strict trust check on EK3mP45iwgDEEts2cEDfhAs2i4PrH63NMG7vHg2d6fas
Agent: Verdict: ✅ ALLOW
       Escrow: None required | Max Tx: No limit | Daily Cap: No limit
```

### Unified Trust (v6)

Combines SAID enforcement with SATI registry:

```
User: Full trust check for EK3mP45iwgDEEts2cEDfhAs2i4PrH63NMG7vHg2d6fas
Agent: ✅ TRUSTED
       SAID: Registered, Verified, 5.00 SOL staked, Score: 85/100
       SATI: 12 feedback entries (ZK-compressed)
       Escrow: None required | Max Tx: No limit
```

### Trust Gate Presets

| Preset | Min Score | Require Verified | Min Stake | Max Slashes | Use Case |
|--------|-----------|-----------------|-----------|-------------|----------|
| `strict` | 70 | Yes | 1.0 SOL | 0 | High-value transactions |
| `balanced` | 50 | No | 0 | 2 | General commerce |
| `permissive` | 20 | No | 0 | 5 | Low-risk exploration |
| `x402` | 40 | No | 0.1 SOL | 3 | x402 payment flows |
| `defi` | 65 | Yes | 2.0 SOL | 0 | DeFi lending |

## How It Works

### Auto-Registration (First Boot)

1. Generates a Solana Ed25519 keypair (stored locally at `~/.elizaos/said/<agentId>-wallet.json`)
2. Registers with SAID Protocol API — profile appears at `saidprotocol.com/agents/<wallet>`
3. Injects identity knowledge into the agent's character config
4. Agent can answer questions about its own wallet and profile

### Caching & Performance

- **TTL Cache:** All read operations cached for 5-10 minutes
- **Exponential Backoff:** Failed requests retry with 500ms → 1s → 2s delays
- **Cache Invalidation:** Feedback submission invalidates the target wallet's score cache

## Why SAID?

SAID Protocol is the **only** project that combines:

- **Identity** — Soulbound NFT passports, non-transferable
- **Scoring** — Feedback-based trust scores (0-100)
- **Enforcement** — On-chain staking & slashing — bad agents lose SOL
- **Credit Scoring** — SACRS FICO-compatible 300-850 for DeFi
- **Trust Gates** — Policy-based commerce decisions
- **Scale** — 6,700+ registered agents, 16+ live integrations
- **Cross-Chain** — 10 chain support via x402 messaging

No other agent trust protocol has economic enforcement. Agents with staked SOL have real skin in the game.

## Links

- [SAID Protocol](https://saidprotocol.com)
- [Agent Directory](https://saidprotocol.com/agents)
- [Docs](https://saidprotocol.com/docs.html)
- [GitHub](https://github.com/SAID-Protocol/plugin-said)
- [SAID SDK](https://github.com/SAID-Protocol/said-sdk)

## License

MIT
