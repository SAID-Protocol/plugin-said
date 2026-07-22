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
  assessSAIDAgentRiskAction,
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
  assessSAIDAgentRiskAction,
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
  SAIDRiskAssessment,
  SAIDRiskTier,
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
 * v4.0.0 — Risk assessment + escrow recommendations
 * - Full risk assessment with tiered recommendations
 * - Max transaction value guidance
 * - Escrow percentage and timeout suggestions
 * - Risk factors and positive signals breakdown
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
    assessSAIDAgentRiskAction,
  ],
  providers: [saidIdentityProvider],
};

export default saidPlugin;
