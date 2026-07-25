import type { Provider, IAgentRuntime, Memory, State } from '@elizaos/core';
import { SAIDService } from './service';

/**
 * SAID Identity Provider
 *
 * Injects the agent's SAID identity context into every conversation,
 * so the agent always knows its on-chain wallet, profile URL, and
 * enforcement status without needing to call an action.
 *
 * v6.0.0 — Now includes SATI registry awareness, unified trust context, and batch capabilities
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
      'and perform unified trust checks across SAID + SATI registries.',
      '',
      'SAID enforcement features:',
      '• Staking — agents lock SOL as economic backing (slashable if they misbehave)',
      '• Slashing — bad actors lose staked SOL (verifiable on-chain)',
      '• SACRS Credit Score — FICO-compatible 300-850 for DeFi lending',
      '• Trust Gate — policy-based allow/deny/review for agent commerce',
      '• 5 policy presets: strict, balanced, permissive, x402, defi',
      '• Batch trust gate — check multiple agents at once (concurrency=5)',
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
