import type { Plugin } from '@elizaos/core';
import { SAIDService } from './service';
import {
  getSAIDIdentityAction,
  getSAIDTrustScoreAction,
  submitSAIDFeedbackAction,
  checkSAIDVerificationAction,
  getSAIDStakingInfoAction,
  getSAIDLeaderboardAction,
  getSAIDStatsAction,
  discoverSAIDAgentsAction,
  getSAIDAgentCardAction,
} from './actions';
import { saidIdentityProvider } from './provider';

export { SAIDService } from './service';
export {
  getSAIDIdentityAction,
  getSAIDTrustScoreAction,
  submitSAIDFeedbackAction,
  checkSAIDVerificationAction,
  getSAIDStakingInfoAction,
  getSAIDLeaderboardAction,
  getSAIDStatsAction,
  discoverSAIDAgentsAction,
  getSAIDAgentCardAction,
} from './actions';
export { saidIdentityProvider } from './provider';
export type {
  SAIDIdentity,
  SAIDTrustScore,
  SAIDVerificationStatus,
  SAIDStakingInfo,
  SAIDNetworkStats,
  SAIDAgent,
  SAIDAgentCard,
  SAIDLeaderboardEntry,
} from './service';

/**
 * SAID Protocol Plugin for ElizaOS
 *
 * v3.0.0 — Complete trust infrastructure + agent discovery
 * - Auto-registers every agent with a free on-chain identity
 * - Query trust scores for any SAID agent
 * - Submit feedback after interactions
 * - Check on-chain verification badges
 * - View staking/slashing status
 * - Browse agent leaderboard
 * - Network-wide stats
 * - Cross-chain agent discovery
 * - ERC-8004 agent cards
 * - Identity provider for conversation context
 * - TTL caching with exponential backoff retry
 */
export const saidPlugin: Plugin = {
  name: 'said',
  description:
    'SAID Protocol — on-chain Solana identity, trust scoring, verification, staking, agent discovery, and network stats for ElizaOS agents',
  services: [SAIDService],
  actions: [
    getSAIDIdentityAction,
    getSAIDTrustScoreAction,
    submitSAIDFeedbackAction,
    checkSAIDVerificationAction,
    getSAIDStakingInfoAction,
    getSAIDLeaderboardAction,
    getSAIDStatsAction,
    discoverSAIDAgentsAction,
    getSAIDAgentCardAction,
  ],
  providers: [saidIdentityProvider],
};

export default saidPlugin;
