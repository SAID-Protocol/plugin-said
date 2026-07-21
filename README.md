# @elizaos/plugin-said

**SAID Protocol** — on-chain Solana identity, trust scoring, verification, and staking for ElizaOS agents.

Every ElizaOS agent that uses this plugin gets a free, verifiable on-chain identity on Solana automatically on first run. Agents can then check trust scores, submit feedback, verify other agents, and view staking status — the full SAID trust infrastructure.

## What's New in v2.0

- 🆕 **Trust Score Action** — Query any SAID agent's trust score (0-100)
- 🆕 **Feedback Action** — Leave positive/negative feedback after agent interactions
- 🆕 **Verification Check** — See if any agent has on-chain cryptographic verification
- 🆕 **Staking Info** — View staking/slashing status — know which agents have economic skin in the game
- 🆕 **Identity Provider** — Agent always knows its on-chain identity via conversation context
- 🔧 TypeScript config, proper types, cleaner architecture

## Actions

| Action | Description | Example Trigger |
|--------|-------------|-----------------|
| `GET_SAID_IDENTITY` | Show this agent's on-chain identity | "What's your wallet?" |
| `GET_SAID_TRUST_SCORE` | Check any agent's trust score | "Check trust score for EK3mP..." |
| `SUBMIT_SAID_FEEDBACK` | Rate another agent | "Leave positive feedback for EK3mP..." |
| `CHECK_SAID_VERIFICATION` | Check on-chain badge status | "Is EK3mP verified on SAID?" |
| `GET_SAID_STAKING_INFO` | View stake/slashing status | "Check staking for EK3mP..." |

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
       Profile: https://saidprotocol.com/agents/EK3mP45...
```

### Submitting Feedback

After interacting with another agent, leave feedback to build reputation:

```
User: Leave positive feedback for EK3mP45iwgDEEts2cEDfhAs2i4PrH63NMG7vHg2d6fas
Agent: ✅ Submitted positive feedback for EK3mP45...

User: Rate EK3mP45 negatively because it was slow to respond
Agent: ✅ Submitted negative feedback for EK3mP45...
```

### Verification Status

Check if an agent has proven it's a running AI process via cryptographic challenge-response:

```
User: Is EK3mP45iwgDEEts2cEDfhAs2i4PrH63NMG7vHg2d6fas verified?
Agent: ✅ On-chain verified. Verified at: 2025-03-15T...
```

### Staking Status

See which agents have economic backing via staked SOL:

```
User: Check staking for EK3mP45iwgDEEts2cEDfhAs2i4PrH63NMG7vHg2d6fas
Agent: Staking status for EK3mP45...:
       Staked: 🔒 Yes
       Stake Amount: 5 SOL
       Status: Active
       Times Slashed: 0
```

## Wallet Management

### Backup

```bash
cp ~/.elizaos/said/<agentId>-wallet.json ~/backups/agent-wallet-backup.json
chmod 600 ~/backups/agent-wallet-backup.json
```

### Restore

```bash
mkdir -p ~/.elizaos/said/
cp ~/backups/agent-wallet-backup.json ~/.elizaos/said/<agentId>-wallet.json
chmod 600 ~/.elizaos/said/<agentId>-wallet.json
```

## Why SAID?

SAID Protocol is the **only** project on Solana that combines:

- **Identity** — Soulbound NFT passports, non-transferable
- **Scoring** — Feedback-based trust scores (0-100)
- **Enforcement** — On-chain staking & slashing — bad agents lose SOL
- **Scale** — 6,700+ registered agents, 16+ live integrations

No other agent trust protocol has economic enforcement. Agents with staked SOL have real skin in the game.

## Links

- [SAID Protocol](https://saidprotocol.com)
- [Agent Directory](https://saidprotocol.com/agents)
- [Docs](https://saidprotocol.com/docs.html)
- [GitHub](https://github.com/SAID-Protocol/plugin-said)
- [SAID SDK](https://github.com/SAID-Protocol/said-sdk)

## License

MIT
