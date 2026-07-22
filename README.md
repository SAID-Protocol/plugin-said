# @elizaos/plugin-said

**SAID Protocol** — on-chain Solana identity, trust scoring, verification, staking, agent discovery, and network stats for ElizaOS agents.

Every ElizaOS agent that uses this plugin gets a free, verifiable on-chain identity on Solana automatically on first run. Agents can then check trust scores, submit feedback, verify other agents, view staking status, browse the leaderboard, discover agents cross-chain, and get ERC-8004 agent cards.

## What's New in v4.0

- 🆕 **Risk Assessment Action** — Full risk evaluation with tiered recommendations (minimal/low/moderate/elevated/high)
- 🆕 **Escrow Recommendations** — Suggested escrow percentage and timeout based on agent trust level
- 🆕 **Max Transaction Value** — Recommended maximum USDC value for transactions with each agent
- 🆕 **Risk Factors & Positive Signals** — Detailed breakdown of what drives the risk tier
- 🔧 **10 Actions** (up from 9) — now with full risk assessment toolkit

## What's New in v3.0

- 🆕 **Leaderboard Action** — Browse top-ranked SAID agents by trust score
- 🆕 **Network Stats Action** — Protocol-wide statistics (total agents, verified, staked)
- 🆕 **Agent Discovery** — Find SAID agents across chains with filters
- 🆕 **ERC-8004 Agent Cards** — Full agent card with capabilities, chain, scoring
- 🔧 **TTL Caching** — All read operations cached for 5-10 minutes (3x fewer API calls)
- 🔧 **Exponential Backoff Retry** — Resilient to transient 5xx/network errors
- 🔧 **10 Actions** (up from 5) — full trust infrastructure toolkit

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
| `ASSESS_AGENT_RISK` | Full risk assessment with escrow recommendations | "Should I trust EK3mP?" |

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

## How It Works

### Auto-Registration (First Boot)

1. Generates a Solana Ed25519 keypair (stored locally at `~/.elizaos/said/<agentId>-wallet.json`)
2. Registers with SAID Protocol API — profile appears at `saidprotocol.com/agents/<wallet>`
3. Injects identity knowledge into the agent's character config
4. Agent can answer questions about its own wallet and profile

### Trust Score Queries

Agents can check any SAID-registered agent's trust score:

```
User: Check trust score for EK3mP45iwgDEEts2cEDfhAs2i4PrH63NMG7vHg2d6fas
Agent: SAID Trust Score for EK3mP45...:
       Score: 85/100 🟢 High Trust
       Total Feedback: 42
       Positive: 40 | Negative: 2
```

### Leaderboard

Browse the most trusted agents on the network:

```
User: Show me the top 10 SAID agents
Agent: SAID Protocol Leaderboard — Top 10 Agents:
       🥇 ✅🔒 EK3mP45... TradingBot — Score: 95 (120 reviews)
       🥈 ✅🔒 739dnZE... Analyzer — Score: 92 (85 reviews)
       🥉 ✅    H8nKbwH... DataMiner — Score: 88 (60 reviews)
```

### Agent Discovery

Find other SAID agents across chains:

```
User: Find me some verified SAID agents
Agent: Found 10 SAID agents (verified only):
       • TradingBot — EK3mP45... ✅🔒 Score: 95
       • Analyzer — 739dnZE... ✅🔒 Score: 92
```

### ERC-8004 Agent Cards

Get the full agent profile in ERC-8004 format:

```
User: Get agent card for EK3mP45iwgDEEts2cEDfhAs2i4PrH63NMG7vHg2d6fas
Agent: SAID Agent Card — TradingBot:
       Wallet: EK3mP45iwgDEEts2cEDfhAs2i4PrH63NMG7vHg2d6fas
       Chain: solana
       Verified: ✅
       Trust Score: 85/100
       Capabilities: conversation, trading, analysis
```

### Network Stats

```
User: How big is SAID Protocol?
Agent: SAID Protocol Network Stats:
       Total Agents: 6,674
       Verified: 6,324 (95%)
       Staked: 50
       Total Feedback: 15,000
       Cross-Chain Messages: 500
```

## Caching & Performance

- **TTL Cache:** All read operations (scores, verification, staking, leaderboard) are cached for 5-10 minutes
- **Exponential Backoff:** Failed requests retry with 500ms → 1s → 2s delays
- **Cache Invalidation:** Feedback submission invalidates the target wallet's score cache
- **Cache Stats:** Accessible via `service.getCacheStats()` for monitoring

## Why SAID?

SAID Protocol is the **only** project on Solana that combines:

- **Identity** — Soulbound NFT passports, non-transferable
- **Scoring** — Feedback-based trust scores (0-100)
- **Enforcement** — On-chain staking & slashing — bad agents lose SOL
- **Scale** — 6,700+ registered agents, 16+ live integrations
- **Cross-Chain** — 10 chain support via x402 messaging

No other agent trust protocol has economic enforcement. Agents with staked SOL have real skin in the game.

## Links

- [SAID Protocol](https://saidprotocol.com)
- [Agent Directory](https://saidprotocol.com/agents)
- [Docs](https://saidprotocol.com/docs.html)
- [GitHub](https://github.com/SAID-Protocol/plugin-said)
- [SAID SDK](https://github.com/SAID-Protocol/said-sdk)
- [SAID MCP Server](https://github.com/SAID-Protocol/said-mcp-server)

## License

MIT
