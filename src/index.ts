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
  getSAIDEnforcementAction,
  getSAIDCreditScoreAction,
  saidTrustGateAction,
  getUnifiedTrustAction,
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
  getSAIDEnforcementAction,
  getSAIDCreditScoreAction,
  saidTrustGateAction,
} from './actions';
export { saidIdentityProvider } from './provider';
export { getUnifiedTrustAction } from './actions';
export type {
  SAIDIdentity,
  SAIDTrustScore,
  SAIDVerificationStatus,
  SAIDStakingInfo,
  SAIDEnforcementData,
  SAIDCreditScore,
  SAIDTrustGateResult,
  SAIDTrustVerdict,
  SAIDNetworkStats,
  SAIDAgent,
  SAIDAgentCard,
  SAIDLeaderboardEntry,
  SAIDRiskAssessment,
  SAIDRiskTier,
  SATIIdentity,
  SATIReputation,
  UnifiedTrustVerdict,
} from './service';

/**
 * SAID Protocol Plugin for ElizaOS
 *
 * v6.0.0 — SATI integration + unified trust
 * - NEW: Unified Trust action (combines SAID enforcement + SATI registry data)
 * - NEW: SATI identity/reputation lookup methods
 * - NEW: Batch trust gate (concurrency=5)
 * - NEW: Dual-registered agent discovery (SAID + SATI)
 * - 15 actions (up from 13)
 *
 * v5.0.0 — Enforcement-native trust toolkit
 * - NEW: Enforcement data action (staking collateral, slashing history, economic security)
 * - NEW: SACRS Credit Score action (FICO-compatible 300-850 for DeFi lending)
 * - NEW: Trust Gate action (policy-based allow/deny/review with 5 presets)
 * - FIXED: Staking endpoint now correctly calls /api/enforcement/ (was /api/staking/ which 404s)
 * - FIXED: Risk assessment now uses enforcement data instead of dead staking endpoint
 * - Upgraded provider with enforcement context
 *
 * v4.0.0 — Risk assessment + escrow recommendations
 * v3.0.0 — Agent discovery, leaderboard, stats, caching
 * v2.0.0 — Trust scoring, feedback, staking actions
 * v1.0.0 — Initial release
 */
export const saidPlugin: Plugin = {
  name: 'said',
  description:
    'SAID Protocol — on-chain enforcement layer for AI agent commerce on Solana. Identity, trust scoring, staking/slashing, credit scores, trust gates, and agent discovery for ElizaOS agents.',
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
    getSAIDEnforcementAction,
    getSAIDCreditScoreAction,
    saidTrustGateAction,
    getUnifiedTrustAction,
  ],
  providers: [saidIdentityProvider],
};

export default saidPlugin;
