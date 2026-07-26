import type { Provider, IAgentRuntime, Memory, State } from '@elizaos/core';
import { SAIDService } from './service';

/**
 * SAID Identity Provider
 *
 * Injects the agent's SAID identity context into every conversation,
 * so the agent always knows its on-chain wallet, profile URL, and
 * enforcement status without needing to call an action.
 *
 * v7.0.0 — Now includes x402 payment trust checks, evidence violation detection, and dispute filing
 */
export const saidIdentityProvider: Provider = {
  name: 'said_identity',
  description: 'SAID Protocol on-chain identity, enforcement status, and network context',
  get: async (
    runtime: IAgentRuntime,
    _message: Memory,
    _state?: State,
  ): Promise<{ text: string; values?: Record<string, unknown> }> => {
    const service = runtime.getService('said_identity') as SAIDService | null;
    if (!service) return { text: '' };

    const identity = service.getIdentity();
    if (!identity) return { text: '' };

    const lines = [
      '=== SAID Protocol Identity ===',
      `Wallet: ${identity.wallet}`,
      `Profile: ${identity.profileUrl}`,
      `Verified: ${identity.verified ? 'Yes' : 'No'}`,
      'Network: Solana Mainnet',
      '',
      'I am registered on SAID Protocol — the enforcement layer for AI agent commerce on Solana.',
      identity.verified
        ? 'My identity is cryptographically verified on-chain.'
        : 'My identity is pending on-chain verification.',
      '',
      'I can check trust scores, verify agents, browse the leaderboard, discover other agents, submit feedback,',
      'assess risk, check enforcement status (staking/slashing), get SACRS credit scores, run trust gate checks,',
      'perform unified trust checks across SAID + SATI registries, verify x402 payments before sending,',
      'detect evidence violations (AEP), and file disputes against bad agents.',
      '',
      'SAID enforcement features:',
      '• Staking — agents lock SOL as economic backing (slashable if they misbehave)',
      '• Slashing — bad actors lose staked SOL (verifiable on-chain)',
      '• SACRS Credit Score — FICO-compatible 300-850 for DeFi lending',
      '• Trust Gate — policy-based allow/deny/review for agent commerce',
      '• 5 policy presets: strict, balanced, permissive, x402, defi',
      '• Batch trust gate — check multiple agents at once (concurrency=5)',
      '',
      'x402 Payment Trust (v7):',
      '• Pre-payment trust checks — verify before facilitating agent-to-agent payments',
      '• Two-sided checks — evaluates both payer and payee',
      '• Returns HTTP headers for x402 facilitators (X-SAID-Action, X-SAID-Score, etc.)',
      '• Batch payment screening for marketplace operations',
      '',
      'Evidence & Disputes (v7):',
      '• Evidence violation detection (8 types per A-Comm Evidence Protocol)',
      '• Severity tiers with graduated slash recommendations (5-75%)',
      '• Dispute filing with ERC-8183 reason mapping',
      '• Automated verdict suggestions (warning → full slash)',
      '',
      'SATI integration (v6):',
      '• SATI is the Solana Foundation official agent registry (Token-2022 NFTs)',
      '• Unified Trust combines SAID enforcement + SATI registry data',
      '• Dual-registered agents (SAID + SATI) have stronger trust signals',
      '• ZK-compressed feedback from SATI enriches reputation data', 
    ];

    return {
      text: lines.join('\n'),
      values: {
        saidWallet: identity.wallet,
        saidProfileUrl: identity.profileUrl,
        saidVerified: identity.verified,
      },
    };
  },
};
