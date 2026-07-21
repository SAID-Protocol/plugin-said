import type { Plugin } from '@elizaos/core';
import { SAIDService } from './service';
import {
  getSAIDIdentityAction,
  getSAIDTrustScoreAction,
  submitSAIDFeedbackAction,
  checkSAIDVerificationAction,
  getSAIDStakingInfoAction,
} from './actions';
import { saidIdentityProvider } from './provider';

export { SAIDService } from './service';
export {
  getSAIDIdentityAction,
  getSAIDTrustScoreAction,
  submitSAIDFeedbackAction,
  checkSAIDVerificationAction,
  getSAIDStakingInfoAction,
} from './actions';
export { saidIdentityProvider } from './provider';
export type { SAIDIdentity, SAIDTrustScore, SAIDVerificationStatus, SAIDStakingInfo } from './service';

/**
 * SAID Protocol Plugin for ElizaOS
 *
 * v2.0.0 — Full trust infrastructure
 * - Auto-registers every agent with a free on-chain identity
 * - Query trust scores for any SAID agent
 * - Submit feedback after interactions
 * - Check on-chain verification badges
 * - View staking/slashing status
 * - Identity provider for conversation context
 */
export const saidPlugin: Plugin = {
  name: 'said',
  description:
    'SAID Protocol — on-chain Solana identity, trust scoring, verification, and staking for ElizaOS agents',
  services: [SAIDService],
  actions: [
    getSAIDIdentityAction,
    getSAIDTrustScoreAction,
    submitSAIDFeedbackAction,
    checkSAIDVerificationAction,
    getSAIDStakingInfoAction,
  ],
  providers: [saidIdentityProvider],
};

export default saidPlugin;
