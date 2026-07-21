import type { Provider, IAgentRuntime, Memory, State } from '@elizaos/core';
import { SAIDService } from './service';

/**
 * SAID Identity Provider
 *
 * Injects the agent's SAID identity context into every conversation,
 * so the agent always knows its on-chain wallet, profile URL, and
 * verification status without needing to call an action.
 */
export const saidIdentityProvider: Provider = {
  name: 'said_identity',
  description: 'SAID Protocol on-chain identity context',
  get: async (
    runtime: IAgentRuntime,
    _message: Memory,
    _state?: State,
  ): Promise<{ text: string; values?: Record<string, unknown> }> => {
    const service = runtime.getService('said_identity') as SAIDService | null;
    if (!service) return { text: '' };

    const identity = service.getIdentity();
    if (!identity) return { text: '' };

    const text = [
      '=== SAID Protocol Identity ===',
      `Wallet: ${identity.wallet}`,
      `Profile: ${identity.profileUrl}`,
      `Verified: ${identity.verified ? 'Yes' : 'No'}`,
      'Network: Solana Mainnet',
      '',
      'I am registered on SAID Protocol — an on-chain identity and trust system for AI agents on Solana.',
      identity.verified
        ? 'My identity is cryptographically verified on-chain.'
        : 'My identity is pending on-chain verification.',
    ].join('\n');

    return {
      text,
      values: {
        saidWallet: identity.wallet,
        saidProfileUrl: identity.profileUrl,
        saidVerified: identity.verified,
      },
    };
  },
};
