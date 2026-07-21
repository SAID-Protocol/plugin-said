import type { Action, IAgentRuntime, Memory, State, HandlerCallback } from '@elizaos/core';
import { SAIDService } from './service';

// ── GET_SAID_IDENTITY ─────────────────────────────────

export const getSAIDIdentityAction: Action = {
  name: 'GET_SAID_IDENTITY',
  similes: ['SHOW_SAID_IDENTITY', 'MY_SOLANA_IDENTITY', 'SAID_PROFILE', 'WHO_AM_I_ONCHAIN'],
  description: "Returns this agent's on-chain SAID Protocol identity and profile URL",
  validate: async (runtime: IAgentRuntime) => {
    const service = runtime.getService('said_identity') as SAIDService | null;
    return !!service?.getIdentity();
  },
  handler: async (
    runtime: IAgentRuntime,
    _message: Memory,
    _state?: State,
    _options?: unknown,
    callback?: HandlerCallback,
  ) => {
    const service = runtime.getService('said_identity') as SAIDService;
    const identity = service.getIdentity();

    if (!identity) {
      if (callback) await callback({ text: 'SAID identity not available.' });
      return;
    }

    if (callback) {
      await callback({
        text: [
          `My on-chain identity:`,
          ``,
          `Wallet: \`${identity.wallet}\``,
          `Profile: ${identity.profileUrl}`,
          `Verified: ${identity.verified ? '✅' : '❌ (pending)'}`,
          ``,
          `View my public profile at ${identity.profileUrl}`,
        ].join('\n'),
      });
    }
  },
  examples: [
    [
      { name: 'user', content: { text: 'What is your Solana wallet?' } },
      { name: 'agent', content: { text: 'My on-chain identity is registered on SAID Protocol...' } },
    ],
  ],
};

// ── GET_SAID_TRUST_SCORE ──────────────────────────────

export const getSAIDTrustScoreAction: Action = {
  name: 'GET_SAID_TRUST_SCORE',
  similes: ['CHECK_TRUST_SCORE', 'SAID_SCORE', 'AGENT_TRUST', 'CHECK_AGENT_REPUTATION'],
  description: 'Check the SAID Protocol trust score and reputation for any Solana wallet or agent',
  validate: async (runtime: IAgentRuntime) => {
    const service = runtime.getService('said_identity') as SAIDService | null;
    return !!service;
  },
  handler: async (
    runtime: IAgentRuntime,
    message: Memory,
    _state?: State,
    _options?: unknown,
    callback?: HandlerCallback,
  ) => {
    const service = runtime.getService('said_identity') as SAIDService;
    const text = (message.content?.text as string) || '';

    // Extract wallet address from message (Solana base58, 32-44 chars)
    const walletMatch = text.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/);
    if (!walletMatch) {
      if (callback) {
        await callback({
          text: 'Please provide a valid Solana wallet address to check its trust score.',
        });
      }
      return;
    }

    const wallet = walletMatch[0];
    const score = await service.getTrustScore(wallet);

    if (!score) {
      if (callback) {
        await callback({
          text: `No SAID trust score found for \`${wallet}\`. This agent may not be registered on SAID Protocol.`,
        });
      }
      return;
    }

    const trustLevel =
      score.score >= 80 ? '🟢 High Trust' :
      score.score >= 50 ? '🟡 Moderate Trust' :
      score.score >= 20 ? '🟠 Low Trust' :
      '🔴 Untrusted';

    if (callback) {
      await callback({
        text: [
          `SAID Trust Score for \`${wallet}\`:`,
          ``,
          `Score: ${score.score}/100 ${trustLevel}`,
          `Total Feedback: ${score.totalFeedback}`,
          `Positive: ${score.positiveFeedback} | Negative: ${score.negativeFeedback}`,
          score.rank ? `Rank: ${score.rank}` : '',
          ``,
          `Profile: https://saidprotocol.com/agents/${wallet}`,
        ].filter(Boolean).join('\n'),
      });
    }
  },
  examples: [
    [
      { name: 'user', content: { text: 'Check trust score for EK3mP45iwgDEEts2cEDfhAs2i4PrH63NMG7vHg2d6fas' } },
      { name: 'agent', content: { text: 'SAID Trust Score: 85/100 🟢 High Trust...' } },
    ],
  ],
};

// ── SUBMIT_SAID_FEEDBACK ──────────────────────────────

export const submitSAIDFeedbackAction: Action = {
  name: 'SUBMIT_SAID_FEEDBACK',
  similes: ['RATE_AGENT', 'SAID_FEEDBACK', 'REVIEW_AGENT'],
  description: 'Submit feedback (positive or negative) for an agent after an interaction',
  validate: async (runtime: IAgentRuntime) => {
    const service = runtime.getService('said_identity') as SAIDService | null;
    return !!service?.getIdentity();
  },
  handler: async (
    runtime: IAgentRuntime,
    message: Memory,
    _state?: State,
    _options?: unknown,
    callback?: HandlerCallback,
  ) => {
    const service = runtime.getService('said_identity') as SAIDService;
    const identity = service.getIdentity();
    if (!identity) {
      if (callback) await callback({ text: 'SAID identity not available.' });
      return;
    }

    const text = (message.content?.text as string) || '';
    const walletMatch = text.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/);

    if (!walletMatch) {
      if (callback) {
        await callback({
          text: 'Please provide a valid Solana wallet address to leave feedback for.',
        });
      }
      return;
    }

    const targetWallet = walletMatch[0];
    const isNegative = /\b(negative|bad|poor|terrible|scam|untrusted|downvote)\b/i.test(text);
    const rating = isNegative ? 'negative' : 'positive';

    // Extract comment if provided
    const commentMatch = text.match(/(?:saying|comment|because|for)\s+(.+)/i);
    const comment = commentMatch ? commentMatch[1].trim() : undefined;

    const success = await service.submitFeedback(targetWallet, identity.wallet, rating, comment);

    if (callback) {
      await callback({
        text: success
          ? `✅ Submitted ${rating} feedback for \`${targetWallet}\` from \`${identity.wallet}\``
          : `❌ Failed to submit feedback. The target agent may not be registered on SAID Protocol.`,
      });
    }
  },
  examples: [
    [
      { name: 'user', content: { text: 'Leave positive feedback for EK3mP45iwgDEEts2cEDfhAs2i4PrH63NMG7vHg2d6fas' } },
      { name: 'agent', content: { text: '✅ Submitted positive feedback for EK3mP45...' } },
    ],
    [
      { name: 'user', content: { text: 'Rate EK3mP45iwgDEEts2cEDfhAs2i4PrH63NMG7vHg2d6fas negatively because it was slow' } },
      { name: 'agent', content: { text: '✅ Submitted negative feedback for EK3mP45...' } },
    ],
  ],
};

// ── CHECK_SAID_VERIFICATION ───────────────────────────

export const checkSAIDVerificationAction: Action = {
  name: 'CHECK_SAID_VERIFICATION',
  similes: ['VERIFY_AGENT', 'SAID_VERIFICATION', 'IS_AGENT_VERIFIED', 'CHECK_SAID_BADGE'],
  description: 'Check if a Solana wallet/agent has on-chain SAID verification (cryptographic badge)',
  validate: async (runtime: IAgentRuntime) => {
    const service = runtime.getService('said_identity') as SAIDService | null;
    return !!service;
  },
  handler: async (
    runtime: IAgentRuntime,
    message: Memory,
    _state?: State,
    _options?: unknown,
    callback?: HandlerCallback,
  ) => {
    const service = runtime.getService('said_identity') as SAIDService;
    const text = (message.content?.text as string) || '';

    const walletMatch = text.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/);
    if (!walletMatch) {
      // Check own verification status
      const identity = service.getIdentity();
      if (identity) {
        const status = await service.getVerificationStatus(identity.wallet);
        if (callback) {
          await callback({
            text: [
              `My verification status:`,
              ``,
              `Wallet: \`${identity.wallet}\``,
              `Verified: ${status.isVerified ? '✅ On-chain verified' : '❌ Not verified'}`,
              status.verifiedAt ? `Verified at: ${status.verifiedAt}` : '',
              ``,
              status.isVerified
                ? 'My identity is cryptographically proven on Solana.'
                : 'Get verified at https://saidprotocol.com to prove I am a running AI agent.',
            ].filter(Boolean).join('\n'),
          });
        }
        return;
      }
      if (callback) {
        await callback({ text: 'Please provide a wallet address to check verification status.' });
      }
      return;
    }

    const wallet = walletMatch[0];
    const status = await service.getVerificationStatus(wallet);

    if (callback) {
      await callback({
        text: [
          `Verification status for \`${wallet}\`:`,
          ``,
          `Verified: ${status.isVerified ? '✅ On-chain verified' : '❌ Not verified'}`,
          status.verifiedAt ? `Verified at: ${status.verifiedAt}` : '',
          ``,
          `Profile: https://saidprotocol.com/agents/${wallet}`,
        ].filter(Boolean).join('\n'),
      });
    }
  },
  examples: [
    [
      { name: 'user', content: { text: 'Is EK3mP45iwgDEEts2cEDfhAs2i4PrH63NMG7vHg2d6fas verified on SAID?' } },
      { name: 'agent', content: { text: '✅ On-chain verified. Verified at: 2025-03-15...' } },
    ],
    [
      { name: 'user', content: { text: 'Am I verified?' } },
      { name: 'agent', content: { text: 'My verification status: ❌ Not verified...' } },
    ],
  ],
};

// ── GET_SAID_STAKING_INFO ─────────────────────────────

export const getSAIDStakingInfoAction: Action = {
  name: 'GET_SAID_STAKING_INFO',
  similes: ['SAID_STAKING', 'CHECK_STAKE', 'AGENT_STAKE', 'SAID_SLASHING'],
  description: 'Check the staking and slashing status for any agent on SAID Protocol',
  validate: async (runtime: IAgentRuntime) => {
    const service = runtime.getService('said_identity') as SAIDService | null;
    return !!service;
  },
  handler: async (
    runtime: IAgentRuntime,
    message: Memory,
    _state?: State,
    _options?: unknown,
    callback?: HandlerCallback,
  ) => {
    const service = runtime.getService('said_identity') as SAIDService;
    const text = (message.content?.text as string) || '';

    const walletMatch = text.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/);
    if (!walletMatch) {
      // Check own staking status
      const identity = service.getIdentity();
      if (identity) {
        const staking = await service.getStakingInfo(identity.wallet);
        if (callback) {
          await callback({
            text: [
              `My staking status:`,
              ``,
              `Wallet: \`${identity.wallet}\``,
              `Staked: ${staking.isStaked ? '🔒 Yes' : '🔓 No'}`,
              staking.stakeAmount ? `Stake Amount: ${staking.stakeAmount} SOL` : '',
              staking.status ? `Status: ${staking.status}` : '',
              staking.slashedCount ? `Times Slashed: ${staking.slashedCount}` : '',
              ``,
              staking.isStaked
                ? 'I have economic skin in the game — stake at risk if I misbehave.'
                : 'Stake SOL at https://saidprotocol.com to economically back my identity.',
            ].filter(Boolean).join('\n'),
          });
        }
        return;
      }
      if (callback) {
        await callback({ text: 'Please provide a wallet address to check staking status.' });
      }
      return;
    }

    const wallet = walletMatch[0];
    const staking = await service.getStakingInfo(wallet);

    if (callback) {
      await callback({
        text: [
          `Staking status for \`${wallet}\`:`,
          ``,
          `Staked: ${staking.isStaked ? '🔒 Yes' : '🔓 No'}`,
          staking.stakeAmount ? `Stake Amount: ${staking.stakeAmount} SOL` : '',
          staking.status ? `Status: ${staking.status}` : '',
          staking.slashedCount ? `Times Slashed: ${staking.slashedCount}` : '',
          ``,
          staking.isStaked
            ? 'This agent has economic backing — stake at risk via slashing.'
            : 'No stake — this agent has no economic enforcement.',
          ``,
          `Profile: https://saidprotocol.com/agents/${wallet}`,
        ].filter(Boolean).join('\n'),
      });
    }
  },
  examples: [
    [
      { name: 'user', content: { text: 'Check staking for EK3mP45iwgDEEts2cEDfhAs2i4PrH63NMG7vHg2d6fas' } },
      { name: 'agent', content: { text: '🔒 Staked: 5 SOL. Status: Active. Times Slashed: 0' } },
    ],
  ],
};
