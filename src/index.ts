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
  checkX402PaymentAction,
  detectEvidenceViolationAction,
  fileDisputeAction,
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
  checkX402PaymentAction,
  detectEvidenceViolationAction,
  fileDisputeAction,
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
  X402PaymentVerdict,
  EvidenceViolation,
  DisputeFiling,
} from './service';

/**
 * SAID Protocol Plugin for ElizaOS
 *
 * v7.0.0 — x402 + Evidence + Dispute layer
 * - NEW: CHECK_X402_PAYMENT action — pre-payment trust check (allow/escrow/block)
 * - NEW: DETECT_EVIDENCE_VIOLATION action — AEP violation detection (8 types)
 * - NEW: FILE_DISPUTE action — ERC-8183 dispute filing with SAID enforcement
 * - NEW: Two-sided payment checks (payer + payee)
 * - NEW: Batch payment screening for marketplaces
 * - NEW: Evidence hash generation (SHA-256, tamper-evident)
 * - 17 actions (up from 14)
 *
 * v6.0.0 — SATI integration + unified trust
 * v5.0.0 — Enforcement-native trust toolkit
 * v4.0.0 — Risk assessment + escrow recommendations
 * v3.0.0 — Agent discovery, leaderboard, stats, caching
 * v2.0.0 — Trust scoring, feedback, staking actions
 * v1.0.0 — Initial release
 */
export const saidPlugin: Plugin = {
  name: 'said',
  description:
    'SAID Protocol — on-chain enforcement layer for AI agent commerce on Solana. Identity, trust scoring, staking/slashing, credit scores, trust gates, x402 payment checks, evidence violations, dispute filing, and agent discovery for ElizaOS agents.',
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
    checkX402PaymentAction,
    detectEvidenceViolationAction,
    fileDisputeAction,
  ],
  providers: [saidIdentityProvider],
};

export default saidPlugin;
