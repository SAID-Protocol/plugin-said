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
