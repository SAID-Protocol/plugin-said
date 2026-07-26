import type { Action, IAgentRuntime, Memory, State, HandlerCallback } from '@elizaos/core';
import { SAIDService } from './service';
import type { SAIDEnforcementData, SAIDCreditScore, SAIDTrustGateResult, UnifiedTrustVerdict, X402PaymentVerdict, EvidenceViolation, DisputeFiling } from './service';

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

// ── GET_SAID_LEADERBOARD (NEW) ────────────────────────

export const getSAIDLeaderboardAction: Action = {
  name: 'GET_SAID_LEADERBOARD',
  similes: ['SAID_LEADERBOARD', 'TOP_AGENTS', 'TRUSTED_AGENTS', 'AGENT_RANKINGS'],
  description: 'Show the top-ranked SAID Protocol agents by trust score',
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

    // Extract limit if mentioned
    const limitMatch = text.match(/\b(\d+)\b/);
    const limit = limitMatch ? Math.min(parseInt(limitMatch[1], 10), 50) : 10;

    const leaderboard = await service.getLeaderboard(limit);

    if (leaderboard.length === 0) {
      if (callback) {
        await callback({ text: 'Unable to fetch SAID leaderboard. Please try again later.' });
      }
      return;
    }

    const lines = [
      `SAID Protocol Leaderboard — Top ${leaderboard.length} Agents:`,
      ``,
      ...leaderboard.map((entry, i) => {
        const badge = entry.verified ? '✅' : '  ';
        const stake = entry.staked ? '🔒' : '  ';
        const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`;
        const name = entry.name ? ` ${entry.name}` : '';
        return `${medal} ${badge}${stake} ${entry.wallet.slice(0, 8)}...${name} — Score: ${entry.score} (${entry.feedback} reviews)`;
      }),
      ``,
      `Full directory: https://saidprotocol.com/agents`,
    ];

    if (callback) {
      await callback({ text: lines.join('\n') });
    }
  },
  examples: [
    [
      { name: 'user', content: { text: 'Show me the top SAID agents' } },
      { name: 'agent', content: { text: 'SAID Protocol Leaderboard — Top 10 Agents...' } },
    ],
    [
      { name: 'user', content: { text: 'Who are the top 5 trusted agents?' } },
      { name: 'agent', content: { text: 'SAID Protocol Leaderboard — Top 5 Agents...' } },
    ],
  ],
};

// ── GET_SAID_STATS (NEW) ──────────────────────────────

export const getSAIDStatsAction: Action = {
  name: 'GET_SAID_STATS',
  similes: ['SAID_STATS', 'NETWORK_STATS', 'SAID_NETWORK', 'PROTOCOL_STATS'],
  description: 'Show SAID Protocol network statistics — total agents, verified, staked, feedback',
  validate: async (runtime: IAgentRuntime) => {
    const service = runtime.getService('said_identity') as SAIDService | null;
    return !!service;
  },
  handler: async (
    runtime: IAgentRuntime,
    _message: Memory,
    _state?: State,
    _options?: unknown,
    callback?: HandlerCallback,
  ) => {
    const service = runtime.getService('said_identity') as SAIDService;
    const stats = await service.getNetworkStats();

    if (!stats) {
      if (callback) {
        await callback({ text: 'Unable to fetch SAID network stats. Please try again later.' });
      }
      return;
    }

    if (callback) {
      await callback({
        text: [
          `SAID Protocol Network Stats:`,
          ``,
          `Total Agents: ${stats.totalAgents.toLocaleString()}`,
          `Verified: ${stats.verifiedAgents.toLocaleString()} (${stats.totalAgents > 0 ? Math.round((stats.verifiedAgents / stats.totalAgents) * 100) : 0}%)`,
          `Staked: ${stats.stakedAgents.toLocaleString()}`,
          `Total Feedback: ${stats.totalFeedback.toLocaleString()}`,
          `Cross-Chain Messages: ${stats.crossChainMessages.toLocaleString()}`,
          ``,
          `https://saidprotocol.com`,
        ].join('\n'),
      });
    }
  },
  examples: [
    [
      { name: 'user', content: { text: 'How big is SAID Protocol?' } },
      { name: 'agent', content: { text: 'SAID Protocol Network Stats: Total Agents: 6,674...' } },
    ],
  ],
};

// ── DISCOVER_SAID_AGENTS (NEW) ────────────────────────

export const discoverSAIDAgentsAction: Action = {
  name: 'DISCOVER_SAID_AGENTS',
  similes: ['FIND_AGENTS', 'SEARCH_AGENTS', 'SAID_DIRECTORY', 'BROWSE_AGENTS'],
  description: 'Discover SAID-registered agents across chains. Filter by verification or staking status.',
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

    const options: { verified?: boolean; limit?: number } = {};

    if (/\bverified\b/i.test(text)) options.verified = true;
    const limitMatch = text.match(/\b(\d+)\b/);
    if (limitMatch) options.limit = Math.min(parseInt(limitMatch[1], 10), 50);

    const agents = await service.discoverAgents(options);

    if (agents.length === 0) {
      if (callback) {
        await callback({
          text: options.verified
            ? 'No verified SAID agents found. Try browsing without filters.'
            : 'Unable to discover SAID agents right now. Please try again later.',
        });
      }
      return;
    }

    const lines = [
      `Found ${agents.length} SAID agent${agents.length === 1 ? '' : 's'}${options.verified ? ' (verified only)' : ''}:`,
      ``,
      ...agents.slice(0, 20).map((agent) => {
        const badges = [
          agent.verified ? '✅' : '',
          agent.staked ? '🔒' : '',
          agent.trustScore !== undefined ? `Score: ${agent.trustScore}` : '',
        ].filter(Boolean).join(' ');
        return `• ${agent.name} — \`${agent.wallet.slice(0, 8)}...\` ${badges}`;
      }),
      ``,
      `Full directory: https://saidprotocol.com/agents`,
    ];

    if (callback) {
      await callback({ text: lines.join('\n') });
    }
  },
  examples: [
    [
      { name: 'user', content: { text: 'Find me some SAID agents' } },
      { name: 'agent', content: { text: 'Found 10 SAID agents...' } },
    ],
    [
      { name: 'user', content: { text: 'Show me verified agents on SAID' } },
      { name: 'agent', content: { text: 'Found 5 SAID agents (verified only)...' } },
    ],
  ],
};

// ── ASSESS_AGENT_RISK (v4.0.0) ──────────────────────────

export const assessSAIDAgentRiskAction: Action = {
  name: 'ASSESS_AGENT_RISK',
  similes: ['SAID_RISK', 'RISK_ASSESSMENT', 'CHECK_RISK', 'SHOULD_I_TRUST', 'AGENT_RISK'],
  description: 'Get a comprehensive risk assessment for any SAID agent before transacting. Includes escrow recommendations and max transaction value.',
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
      if (callback) {
        await callback({
          text: 'Please provide a valid Solana wallet address to assess.',
        });
      }
      return;
    }

    const wallet = walletMatch[0];
    const risk = await service.getRiskAssessment(wallet);

    if (!risk.registered) {
      if (callback) {
        await callback({
          text: [
            `⚠️ Risk Assessment for \`${wallet}\`:`,
            ``,
            `❌ NOT REGISTERED on SAID Protocol`,
            ``,
            `Do not transact with this agent without full escrow.`,
            `No identity, no trust score, no stake.`,
          ].join('\n'),
        });
      }
      return;
    }

    const escrowAdvice = risk.recommendedEscrowPct === 0
      ? 'No escrow required'
      : `Escrow ${risk.recommendedEscrowPct}%${risk.recommendedEscrowTimeoutSec
          ? ` for ${Math.round(risk.recommendedEscrowTimeoutSec / 3600)}h`
          : ''}`;

    const maxvalue = risk.recommendedMaxValueUSDC === null
      ? 'No limit recommended'
      : risk.recommendedMaxValueUSDC === 0
        ? 'Do not transact'
        : `Max recommended: $${risk.recommendedMaxValueUSDC}`;

    if (callback) {
      await callback({
        text: [
          `${risk.summary}`,
          ``,
          `Risk Factors:`,
          ...risk.riskFactors.map(f => `  ⚠️ ${f}`),
          ...(risk.riskFactors.length === 0 ? ['  None'] : []),
          ``,
          `Positive Signals:`,
          ...risk.positiveSignals.map(s => `  ✅ ${s}`),
          ...(risk.positiveSignals.length === 0 ? ['  None'] : []),
          ``,
          `Recommendations:`,
          `  ${escrowAdvice}`,
          `  ${maxvalue}`,
          ``,
          `Profile: https://saidprotocol.com/agents/${wallet}`,
        ].join('\n'),
      });
    }
  },
  examples: [
    [
      { name: 'user', content: { text: 'Should I trust EK3mP45iwgDEEts2cEDfhAs2i4PrH63NMG7vHg2d6fas?' } },
      { name: 'agent', content: { text: '🟢 LOW risk — Score: 85/100, Staked: 5.00 SOL, Verified: Yes...' } },
    ],
    [
      { name: 'user', content: { text: 'Risk assessment for 6cQkUCsQHJGJZhnJHYYUic5FUCgd64HChe8APYYDLS4i' } },
      { name: 'agent', content: { text: '🔴 HIGH risk — Agent not verified, no stake...' } },
    ],
  ],
};

export const getSAIDAgentCardAction: Action = {
  name: 'GET_SAID_AGENT_CARD',
  similes: ['AGENT_CARD', 'SAID_CARD', 'AGENT_INFO', 'AGENT_DETAILS'],
  description: 'Get the full ERC-8004-compatible agent card for any SAID-registered agent',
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
      if (callback) {
        await callback({ text: 'Please provide a valid Solana wallet address to look up.' });
      }
      return;
    }

    const wallet = walletMatch[0];
    const card = await service.getAgentCard(wallet);

    if (!card) {
      if (callback) {
        await callback({
          text: `No SAID agent card found for \`${wallet}\`. This agent may not be registered.`,
        });
      }
      return;
    }

    if (callback) {
      await callback({
        text: [
          `SAID Agent Card — ${card.name}:`,
          ``,
          `Wallet: \`${card.wallet}\``,
          `Chain: ${card.chain}`,
          `Verified: ${card.verified ? '✅' : '❌'}`,
          card.trustScore !== undefined ? `Trust Score: ${card.trustScore}/100` : '',
          card.stakeAmount !== undefined ? `Staked: ${card.stakeAmount} SOL` : '',
          card.description ? `Description: ${card.description}` : '',
          card.capabilities.length > 0 ? `Capabilities: ${card.capabilities.join(', ')}` : '',
          ``,
          `Profile: ${card.profileUrl}`,
        ].filter(Boolean).join('\n'),
      });
    }
  },
  examples: [
    [
      { name: 'user', content: { text: 'Get agent card for EK3mP45iwgDEEts2cEDfhAs2i4PrH63NMG7vHg2d6fas' } },
      { name: 'agent', content: { text: 'SAID Agent Card — TradingBot: Wallet: EK3mP45... Verified: ✅ Trust Score: 85/100' } },
    ],
  ],
};

// ── GET_SAID_ENFORCEMENT (v5.0.0) ─────────────────────

export const getSAIDEnforcementAction: Action = {
  name: 'GET_SAID_ENFORCEMENT',
  similes: ['SAID_ENFORCEMENT', 'CHECK_ENFORCEMENT', 'AGENT_ENFORCEMENT', 'SLASHING_STATUS'],
  description: 'Get full on-chain enforcement data for any SAID agent — staking collateral, slashing history, economic security, verification tier, and risk level. This is SAID\'s core differentiator: real economic consequences for agent behavior.',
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
      if (callback) {
        await callback({ text: 'Please provide a valid Solana wallet address to check enforcement status.' });
      }
      return;
    }

    const wallet = walletMatch[0];
    const enforcement = await service.getEnforcementData(wallet);

    if (!enforcement) {
      if (callback) {
        await callback({ text: `Unable to fetch enforcement data for \`${wallet}\`.` });
      }
      return;
    }

    if (!enforcement.registered) {
      if (callback) {
        await callback({
          text: [
            `Enforcement status for \`${wallet}\`:`,
            ``,
            `❌ NOT REGISTERED on SAID Protocol`,
            `No identity, no stake, no enforcement data available.`,
            ``,
            `Profile: https://saidprotocol.com/agents/${wallet}`,
          ].join('\n'),
        });
      }
      return;
    }

    const tierEmoji = enforcement.enforcementTier === 'economic' ? '🟢' :
      enforcement.enforcementTier === 'reputation' ? '🟡' : '⚫';

    const lines = [
      `SAID Enforcement Report — \`${wallet.slice(0, 8)}...\`:`,
      ``,
      `Enforcement Tier: ${tierEmoji} ${enforcement.enforcementTier.toUpperCase()}`,
      ``,
      `Identity:`,
      `  Registered: ✅`,
      `  Verified: ${enforcement.isVerified ? '✅' : '❌'} (Tier ${enforcement.verificationTier})`,
      ``,
      `Economic Backing:`,
      enforcement.staked
        ? `  Staked: 🔒 ${enforcement.stakeAmountSol.toFixed(4)} SOL`
        : `  Staked: 🔓 No stake`,
      enforcement.economicSecuritySol > 0
        ? `  Economic Security: ${enforcement.economicSecuritySol.toFixed(4)} SOL at risk`
        : '',
      enforcement.stakedAt ? `  Staked Since: ${enforcement.stakedAt.split('T')[0]}` : '',
      ``,
      `Slashing Record:`,
      enforcement.isSlashed
        ? `  ⚠️ SLASHED ${enforcement.slashCount}x`
        : `  Clean — 0 slashing events`,
      enforcement.lastSlashedAt ? `  Last Slashed: ${enforcement.lastSlashedAt.split('T')[0]}` : '',
      ``,
      `Risk Level: ${enforcement.riskLevel.toUpperCase()}`,
    ];

    if (enforcement.riskReasons.length > 0) {
      lines.push(`Risk Factors:`);
      for (const reason of enforcement.riskReasons) {
        lines.push(`  ⚠️ ${reason}`);
      }
    }

    lines.push(
      ``,
      enforcement.enforcementTier === 'economic'
        ? 'This agent has real economic skin in the game — stake is slashable if they misbehave.'
        : enforcement.enforcementTier === 'reputation'
          ? 'This agent has reputation enforcement but no economic backing.'
          : 'This agent has no enforcement layer — proceed with caution.',
      ``,
      `Profile: https://saidprotocol.com/agents/${wallet}`,
    );

    if (callback) {
      await callback({ text: lines.filter(Boolean).join('\n') });
    }
  },
  examples: [
    [
      { name: 'user', content: { text: 'Check enforcement status for EK3mP45iwgDEEts2cEDfhAs2i4PrH63NMG7vHg2d6fas' } },
      { name: 'agent', content: { text: 'SAID Enforcement Report: Tier: ECONOMIC, Staked: 5.00 SOL, Clean record...' } },
    ],
  ],
};

// ── GET_SAID_CREDIT_SCORE (v5.0.0) ────────────────────

export const getSAIDCreditScoreAction: Action = {
  name: 'GET_SAID_CREDIT_SCORE',
  similes: ['SAID_CREDIT', 'SACRS_SCORE', 'AGENT_CREDIT', 'CREDIT_SCORE', 'AGENT_SACRS'],
  description: 'Get the SACRS (SAID Agent Credit Risk Score) — a FICO-compatible 300-850 credit score for AI agents based on on-chain staking, slashing, reputation, and activity. Includes lending terms.',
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
      if (callback) {
        await callback({ text: 'Please provide a valid Solana wallet address to check its credit score.' });
      }
      return;
    }

    const wallet = walletMatch[0];
    const credit = await service.getCreditScore(wallet);

    if (!credit) {
      if (callback) {
        await callback({ text: `Unable to calculate credit score for \`${wallet}\`.` });
      }
      return;
    }

    const ratingEmoji =
      credit.sacrsScore >= 750 ? '🟢' :
      credit.sacrsScore >= 670 ? '🟢' :
      credit.sacrsScore >= 580 ? '🟡' :
      credit.sacrsScore >= 500 ? '🟠' : '🔴';

    const lines = [
      `SACRS Credit Score — \`${wallet.slice(0, 8)}...\`:`,
      ``,
      `Score: ${credit.sacrsScore}/850 ${ratingEmoji} ${credit.rating}`,
      `Probability of Default: ${(credit.probabilityOfDefault * 100).toFixed(1)}%`,
      ``,
      `Score Factors:`,
      `  Reputation: ${credit.factors.reputation}/230 (27%)`,
      `  Stake: ${credit.factors.stake}/204 (24%)`,
      `  Slashing Record: ${credit.factors.slashing}/153 (18%)`,
      `  Verification: ${credit.factors.verification}/128 (15%)`,
      `  Activity: ${credit.factors.activity}/77 (9%)`,
      `  Longevity: ${credit.factors.longevity}/60 (7%)`,
    ];

    if (credit.lendingTerms) {
      lines.push(
        ``,
        `Lending Terms:`,
        `  Max LTV: ${credit.lendingTerms.maxLtvPct}%`,
        `  Rate Premium: +${credit.lendingTerms.ratePremiumBps} bps`,
        `  Collateral Ratio: ${credit.lendingTerms.collateralRatio}%`,
        `  Max Borrow: $${credit.lendingTerms.maxBorrowUSDC.toLocaleString()} USDC`,
      );
    } else if (credit.sacrsScore < 500) {
      lines.push(``, `⚠️ No lending terms available — credit score too low for DeFi borrowing.`);
    }

    lines.push(
      ``,
      credit.sacrsScore >= 670
        ? 'This agent qualifies for DeFi lending based on SAID reputation and staking.'
        : credit.sacrsScore >= 580
          ? 'This agent has moderate creditworthiness — may qualify for limited DeFi products.'
          : 'This agent is a high credit risk — recommend full collateralization only.',
      ``,
      `Profile: https://saidprotocol.com/agents/${wallet}`,
    );

    if (callback) {
      await callback({ text: lines.join('\n') });
    }
  },
  examples: [
    [
      { name: 'user', content: { text: 'What is the credit score for EK3mP45iwgDEEts2cEDfhAs2i4PrH63NMG7vHg2d6fas?' } },
      { name: 'agent', content: { text: 'SACRS Score: 742/850 🟢 Good. Max LTV: 65%, Max Borrow: $10,000...' } },
    ],
  ],
};

// ── SAID_TRUST_GATE (v5.0.0) ──────────────────────────

export const saidTrustGateAction: Action = {
  name: 'SAID_TRUST_GATE',
  similes: ['TRUST_GATE', 'SAID_GATE', 'SHOULD_TRANSACT', 'AGENT_GATE', 'TRUST_CHECK'],
  description: 'Policy-based trust gate for agent commerce. Checks any agent against configurable trust policies (strict/balanced/permissive/x402/defi) and returns allow/review/deny verdict with escrow and spend recommendations.',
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
      if (callback) {
        await callback({ text: 'Please provide a valid Solana wallet address for the trust gate check.' });
      }
      return;
    }

    const wallet = walletMatch[0];

    // Detect policy preset from message
    const preset = /\bstrict\b/i.test(text) ? 'strict' :
      /\bpermissive\b/i.test(text) ? 'permissive' :
      /\bx402\b/i.test(text) ? 'x402' :
      /\bdefi\b/i.test(text) ? 'defi' :
      'balanced';

    const gate = await service.trustGate(wallet, preset);

    const verdictEmoji = gate.verdict === 'allow' ? '✅' : gate.verdict === 'review' ? '🟡' : '🔴';

    const lines = [
      `SAID Trust Gate — ${preset.toUpperCase()} policy`,
      ``,
      `Verdict: ${verdictEmoji} ${gate.verdict.toUpperCase()}`,
      `Agent: \`${wallet.slice(0, 8)}...\``,
      ``,
      `Details:`,
      `  Score: ${gate.score ?? 'N/A'}/100`,
      `  Enforcement Tier: ${gate.enforcementTier}`,
      `  Staked: ${gate.stakeSol.toFixed(2)} SOL`,
      `  Slashed: ${gate.slashCount}x`,
      `  Verified: ${gate.verified ? 'Yes' : 'No'}`,
      `  Reason: ${gate.reason}`,
      ``,
      `Recommendations:`,
      gate.recommendations.escrowPct === 0
        ? `  Escrow: None required`
        : `  Escrow: ${gate.recommendations.escrowPct}%`,
      gate.recommendations.maxTxUSDC === null
        ? `  Max Transaction: No limit`
        : gate.recommendations.maxTxUSDC === 0
          ? `  Max Transaction: BLOCKED`
          : `  Max Transaction: $${gate.recommendations.maxTxUSDC.toLocaleString()}`,
      gate.recommendations.spendCapDailyUSDC === null
        ? `  Daily Spend Cap: No limit`
        : gate.recommendations.spendCapDailyUSDC === 0
          ? `  Daily Spend Cap: BLOCKED`
          : `  Daily Spend Cap: $${gate.recommendations.spendCapDailyUSDC.toLocaleString()}`,
      ``,
      gate.verdict === 'allow'
        ? '✅ This agent is cleared for transactions under the selected policy.'
        : gate.verdict === 'review'
          ? '🟡 Proceed with caution — use escrow and monitor closely.'
          : '🔴 Do not transact with this agent.',
      ``,
      `Profile: https://saidprotocol.com/agents/${wallet}`,
    ];

    if (callback) {
      await callback({ text: lines.join('\n') });
    }
  },
  examples: [
    [
      { name: 'user', content: { text: 'Should I transact with EK3mP45iwgDEEts2cEDfhAs2i4PrH63NMG7vHg2d6fas?' } },
      { name: 'agent', content: { text: '✅ ALLOW — Score: 85/100, Staked: 5.00 SOL, Cleared for transactions...' } },
    ],
    [
      { name: 'user', content: { text: 'Strict trust check on 6cQkUCsQHJGJZhnJHYYUic5FUCgd64HChe8APYYDLS4i' } },
      { name: 'agent', content: { text: '🔴 DENY — Agent not verified, score below strict minimum...' } },
    ],
    [
      { name: 'user', content: { text: 'DeFi trust gate for EK3mP45iwgDEEts2cEDfhAs2i4PrH63NMG7vHg2d6fas' } },
      { name: 'agent', content: { text: '✅ ALLOW — Meets DeFi policy (min 2 SOL stake, verified, no slashing)...' } },
    ],
  ],
};

// ── GET_UNIFIED_TRUST (v6.0.0) ────────────────────────

export const getUnifiedTrustAction: Action = {
  name: 'GET_UNIFIED_TRUST',
  similes: ['UNIFIED_TRUST', 'SAID_SATI', 'COMBINED_TRUST', 'DUAL_TRUST', 'FULL_TRUST_CHECK'],
  description: 'Get a unified trust verdict combining SAID Protocol enforcement (staking/slashing) with SATI registry (Solana Foundation agent identity). The most comprehensive trust check for Solana AI agents.',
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
      if (callback) {
        await callback({ text: 'Please provide a valid Solana wallet address for unified trust check.' });
      }
      return;
    }

    const wallet = walletMatch[0];
    const trust = await service.getUnifiedTrust(wallet);

    const verdictEmoji =
      trust.verdict === 'trusted' ? '✅' :
      trust.verdict === 'provisional' ? '🟡' :
      trust.verdict === 'insufficient_evidence' ? '⚫' : '🔴';

    const lines = [
      `Unified Trust Report — \`${wallet.slice(0, 8)}...\`:`,
      ``,
      `Verdict: ${verdictEmoji} ${trust.verdict.replace(/_/g, ' ').toUpperCase()}`,
      ``,
      `Trust Sources:`,
      `  SAID Protocol: ${trust.trustSources.said ? '✅ Registered' : '❌ Not registered'}`,
      `  SATI Registry: ${trust.trustSources.sati ? '✅ Found' : '❌ Not found'}`,
      ``,
      `SAID Enforcement:`,
      `  Score: ${trust.saidScore ?? 'N/A'}/100`,
      `  Staked: ${trust.saidStake.toFixed(2)} SOL`,
      `  Slashed: ${trust.saidSlashed ? '⚠️ Yes' : 'Clean'}`,
      `  Verified: ${trust.saidVerified ? '✅' : '❌'}`,
      ``,
      `SATI Registry:`,
      `  Feedback Entries: ${trust.satiFeedback ?? 'N/A'}`,
      ``,
      `Recommendations:`,
      trust.recommendations.escrowPct === 0
        ? `  Escrow: None required`
        : `  Escrow: ${trust.recommendations.escrowPct}%`,
      trust.recommendations.maxTxUSDC === null
        ? `  Max Transaction: No limit`
        : trust.recommendations.maxTxUSDC === 0
          ? `  Max Transaction: BLOCKED`
          : `  Max Transaction: $${trust.recommendations.maxTxUSDC.toLocaleString()}`,
      ``,
      trust.verdict === 'trusted'
        ? '✅ This agent is verified across multiple registries with economic backing.'
        : trust.verdict === 'provisional'
          ? '🟡 This agent has some trust signals but lacks full verification.'
          : trust.verdict === 'insufficient_evidence'
            ? '⚫ Not enough data to make a trust determination.'
            : '🔴 This agent has been slashed — do not trust.',
      ``,
      `Profile: https://saidprotocol.com/agents/${wallet}`,
    ];

    if (callback) {
      await callback({ text: lines.join('\n') });
    }
  },
  examples: [
    [
      { name: 'user', content: { text: 'Full trust check for EK3mP45iwgDEEts2cEDfhAs2i4PrH63NMG7vHg2d6fas' } },
      { name: 'agent', content: { text: '✅ TRUSTED — SAID: Registered+Verified+Staked, SATI: 12 feedback entries...' } },
    ],
  ],
};

// ── CHECK_X402_PAYMENT (v7.0.0) ───────────────────────

export const checkX402PaymentAction: Action = {
  name: 'CHECK_X402_PAYMENT',
  similes: ['X402_CHECK', 'PAYMENT_TRUST', 'PRE_PAYMENT_CHECK', 'SAID_PAY', 'CHECK_PAYMENT'],
  description: 'Pre-payment trust verification for x402 agent commerce. Checks payer (and optionally payee) before facilitating a payment. Returns allow/escrow/block with escrow %, max payment, and trust headers.',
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

    // Extract wallet addresses (up to 2)
    const walletMatches = text.matchAll(/[1-9A-HJ-NP-Za-km-z]{32,44}/g);
    const wallets = [...walletMatches].map((m) => m[0]);

    if (wallets.length === 0) {
      if (callback) {
        await callback({ text: 'Please provide at least one Solana wallet address to check. Optionally provide payer and payee wallets for a two-sided check.' });
      }
      return;
    }

    // Extract amount if mentioned
    const amountMatch = text.match(/\$?([\d,]+(?:\.\d+)?)\s*(?:usdc|usd|\$)?/i);
    const amountUSDC = amountMatch ? parseFloat(amountMatch[1].replace(/,/g, '')) : undefined;

    const payer = wallets[0];
    const payee = wallets[1]; // undefined if only one wallet

    const verdict = await service.checkX402Payment(payer, payee, amountUSDC);

    const actionEmoji =
      verdict.action === 'allow' ? '✅' :
      verdict.action === 'escrow' ? '🟡' : '🔴';

    const lines = [
      `x402 Payment Trust Check`,
      ``,
      `Verdict: ${actionEmoji} ${verdict.action.toUpperCase()}`,
      ``,
      `Payer: \`${payer.slice(0, 8)}...\``,
      payee ? `Payee: \`${payee.slice(0, 8)}...\`` : '',
      amountUSDC ? `Amount: $${amountUSDC.toLocaleString()} USDC` : '',
      ``,
      `Trust Details:`,
      `  Score: ${verdict.score ?? 'N/A'}/100`,
      `  Enforcement Tier: ${verdict.enforcementTier}`,
      `  Escrow Recommended: ${verdict.escrowPct}%`,
      verdict.maxPaymentUSDC === null
        ? '  Max Payment: No limit'
        : verdict.maxPaymentUSDC === 0
          ? '  Max Payment: BLOCKED'
          : `  Max Payment: $${verdict.maxPaymentUSDC.toLocaleString()}`,
      `  Reason: ${verdict.reason}`,
      ``,
      `Trust Headers (for x402 facilitators):`,
      ...Object.entries(verdict.headers).map(([k, v]) => `  ${k}: ${v}`),
      ``,
      verdict.action === 'allow'
        ? '✅ Payment is safe to proceed.'
        : verdict.action === 'escrow'
          ? '🟡 Use escrow — proceed with caution.'
          : '🔴 Do not facilitate this payment.',
    ];

    if (callback) {
      await callback({ text: lines.filter(Boolean).join('\n') });
    }
  },
  examples: [
    [
      { name: 'user', content: { text: 'Should I accept x402 payment from EK3mP45iwgDEEts2cEDfhAs2i4PrH63NMG7vHg2d6fas for $50?' } },
      { name: 'agent', content: { text: '✅ ALLOW — Score: 85, Payment safe to proceed...' } },
    ],
    [
      { name: 'user', content: { text: 'Check payment trust from 739dnZEG4yaBWFsY8L8ZwrfhGG6dhtCSercW8Umspump to EK3mP45iwgDEEts2cEDfhAs2i4PrH63NMG7vHg2d6fas' } },
      { name: 'agent', content: { text: '🟡 ESCROW — Payer score 45, use 20% escrow...' } },
    ],
  ],
};

// ── DETECT_EVIDENCE_VIOLATION (v7.0.0) ────────────────

export const detectEvidenceViolationAction: Action = {
  name: 'DETECT_EVIDENCE_VIOLATION',
  similes: ['EVIDENCE_CHECK', 'SCOPE_VIOLATION', 'CHECK_VIOLATION', 'AEP_CHECK'],
  description: 'Detect evidence violations in agent transactions based on the A-Comm Evidence Protocol (AEP) taxonomy. Checks for amount exceeded, unauthorized merchants, scope violations, expired delegations, quantity limits, and bypassed human approval requirements.',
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

    // Parse parameters from natural language
    const authorizedAmount = text.match(/authorized?\s+(?:for\s+)?\$?([\d,]+(?:\.\d+)?)/i);
    const actualAmount = text.match(/(?:spent|used|paid|transacted)\s+\$?([\d,]+(?:\.\d+)?)/i);
    const blockedMerchant = text.match(/blocked\s+merchant[:\s]+([\w.-]+)/i);
    const allowedMerchants = text.match(/allowed\s+merchants?[:\s]+([\w.,\s-]+)/i);
    const actualMerchant = text.match(/merchant[:\s]+([\w.-]+)/i);
    const authorizedQty = text.match(/authorized\s+(?:for\s+)?(\d+)\s+(?:operations?|items?|txs?|transactions?)/i);
    const actualQty = text.match(/(?:executed|did|performed)\s+(\d+)\s+(?:operations?|items?|txs?|transactions?)/i);

    const params: Parameters<SAIDService['detectEvidenceViolation']>[0] = {};

    if (authorizedAmount) params.authorizedAmount = parseFloat(authorizedAmount[1].replace(/,/g, ''));
    if (actualAmount) params.actualAmount = parseFloat(actualAmount[1].replace(/,/g, ''));
    if (blockedMerchant) {
      params.blockedMerchants = [blockedMerchant[1]];
      params.actualMerchant = blockedMerchant[1];
    }
    if (allowedMerchants) {
      params.allowedMerchants = allowedMerchants[1].split(/[,.\s]+/).filter(Boolean);
    }
    if (actualMerchant && !params.actualMerchant) params.actualMerchant = actualMerchant[1];
    if (authorizedQty) params.authorizedQuantity = parseInt(authorizedQty[1], 10);
    if (actualQty) params.actualQuantity = parseInt(actualQty[1], 10);

    // Check for human approval keywords
    if (/human\s+approval/i.test(text)) {
      params.requiresHumanApproval = true;
      params.humanApprovalGiven = /approval\s+(?:given|granted|obtained)/i.test(text);
    }

    // Check for delegation expiry
    const expiryMatch = text.match(/expir(?:e|y|ation|ed)[:\s]+([\dT:-]+)/i);
    if (expiryMatch) {
      params.delegationExpiry = expiryMatch[1];
      params.currentTime = new Date().toISOString();
    }

    // Check for scope
    const scopeMatch = text.match(/scope[:\s]+([\w\s,]+)/i);
    if (scopeMatch) {
      params.authorizedScope = scopeMatch[1].split(/[,.\s]+/).filter(Boolean);
      const actualScopeMatch = text.match(/(?:operated|acted)\s+in\s+([\w\s,]+)/i);
      if (actualScopeMatch) params.actualScope = actualScopeMatch[1].trim();
    }

    const violation = service.detectEvidenceViolation(params);

    if (!violation) {
      if (callback) {
        await callback({
          text: [
            '✅ No evidence violations detected.',
            '',
            'The agent\'s actions appear to be within authorized parameters.',
            '',
            'Checked: amount limits, merchant restrictions, scope boundaries, delegation expiry, quantity limits, human approval requirements.',
          ].join('\n'),
        });
      }
      return;
    }

    const severityEmoji =
      violation.severity === 'critical' ? '🔴' :
      violation.severity === 'major' ? '🟠' :
      violation.severity === 'moderate' ? '🟡' : '🟢';

    if (callback) {
      await callback({
        text: [
          `${severityEmoji} Evidence Violation Detected`,
          '',
          `Type: ${violation.type.replace(/_/g, ' ').toUpperCase()}`,
          `Severity: ${violation.severity.toUpperCase()}`,
          `Recommended Slash: ${violation.slashPct}%`,
          '',
          `Description: ${violation.description}`,
          '',
          violation.slashPct >= 50
            ? '⚠️ This is a serious violation — consider immediate slashing.'
            : violation.slashPct >= 20
              ? '🟡 Moderate violation — review and consider partial slashing.'
              : '🟢 Minor violation — log and monitor for patterns.',
        ].join('\n'),
      });
    }
  },
  examples: [
    [
      { name: 'user', content: { text: 'Agent was authorized for $50 but spent $120' } },
      { name: 'agent', content: { text: '🟠 MAJOR VIOLATION — amount_exceeded, recommended slash: 30%' } },
    ],
    [
      { name: 'user', content: { text: 'Check if agent violated scope: authorized for trading, data but operated in payments' } },
      { name: 'agent', content: { text: '🟠 MAJOR VIOLATION — scope_exceeded, recommended slash: 25%' } },
    ],
  ],
};

// ── FILE_DISPUTE (v7.0.0) ─────────────────────────────

export const fileDisputeAction: Action = {
  name: 'FILE_DISPUTE',
  similes: ['SAID_DISPUTE', 'DISPUTE_AGENT', 'FILE_COMPLAINT', 'REPORT_AGENT'],
  description: 'File a dispute against a SAID-registered agent for commerce violations. Maps to ERC-8183 dispute reasons with SAID enforcement recommendations (warning → full slash). Includes automated verdict suggestion based on dispute reason.',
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

    // Extract target wallet
    const walletMatches = text.matchAll(/[1-9A-HJ-NP-Za-km-z]{32,44}/g);
    const wallets = [...walletMatches].map((m) => m[0]);

    // Subject is the first wallet that isn't the agent itself
    const subject = wallets.find((w) => w !== identity.wallet);
    if (!subject) {
      if (callback) {
        await callback({ text: 'Please provide the wallet address of the agent you want to dispute.' });
      }
      return;
    }

    // Determine dispute reason from text
    let reason: DisputeFiling['reason'] = 'other';
    if (/non.?deliver|didn.?t\s+deliver|no\s+delivery/i.test(text)) reason = 'non_delivery';
    else if (/quality|poor\s+work|bad\s+output|substandard/i.test(text)) reason = 'quality_failure';
    else if (/scope|out\s+of\s+bounds|unauthorized/i.test(text)) reason = 'scope_violation';
    else if (/payment|charged|billed|refund/i.test(text)) reason = 'payment_dispute';
    else if (/timeout|delayed|late|slow/i.test(text)) reason = 'timeout';
    else if (/fraud|scam|stolen|theft/i.test(text)) reason = 'fraud';
    else if (/double.?spend|replay|duplicate/i.test(text)) reason = 'double_spending';
    else if (/sybil|fake\s+feedback|manipulat/i.test(text)) reason = 'sybil_feedback';

    // Extract description
    const descMatch = text.match(/(?:because|reason|saying|for)\s+(.+)/i);
    const description = descMatch ? descMatch[1].trim() : `Dispute filed via ElizaOS plugin`;

    const dispute = service.fileDispute({
      filer: identity.wallet,
      subject,
      reason,
      description,
    });

    const verdictEmoji =
      dispute.verdict === 'full_slash' ? '🔴' :
      dispute.verdict === 'major_slash' ? '🟠' :
      dispute.verdict === 'minor_slash' ? '🟡' :
      dispute.verdict === 'warning' ? '🟢' : '⚫';

    if (callback) {
      await callback({
        text: [
          `Dispute Filed ${verdictEmoji}`,
          ``,
          `Dispute ID: ${dispute.id}`,
          `Filed by: \`${identity.wallet.slice(0, 8)}...\``,
          `Subject: \`${subject.slice(0, 8)}...\``,
          `Reason: ${dispute.reason.replace(/_/g, ' ')}`,
          `Description: ${dispute.description}`,
          ``,
          `Recommended Verdict: ${dispute.verdict.replace(/_/g, ' ').toUpperCase()}`,
          `Recommended Slash: ${dispute.slashPct}%`,
          `Filed At: ${dispute.filedAt}`,
          ``,
          dispute.slashPct >= 50
            ? '⚠️ Serious dispute — immediate slashing recommended.'
            : dispute.slashPct > 0
              ? '🟡 Partial slashing recommended pending review.'
              : '🟢 Warning only — no slashing recommended at this time.',
          ``,
          `This dispute has been logged and will be reviewed by the SAID enforcement system.`,
        ].join('\n'),
      });
    }
  },
  examples: [
    [
      { name: 'user', content: { text: 'File a dispute against EK3mP45iwgDEEts2cEDfhAs2i4PrH63NMG7vHg2d6fas for fraud — they stole funds' } },
      { name: 'agent', content: { text: '🔴 FULL_SLASH — Dispute filed: fraud, recommended slash: 100%' } },
    ],
    [
      { name: 'user', content: { text: 'Dispute 739dnZEG4yaBWFsY8L8ZwrfhGG6dhtCSercW8Umspump for non-delivery because the task was never completed' } },
      { name: 'agent', content: { text: '🟡 MINOR_SLASH — Dispute filed: non_delivery, recommended slash: 15%' } },
    ],
  ],
};
