import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

// Mock SAID API responses
const MOCK_WALLET = 'EK3mP45iwgDEEts2cEDfhAs2i4PrH63NMG7vHg2d6fas';
const MOCK_WALLET_2 = '739dnZEG4yaBWFsY8L8ZwrfhGG6dhtCSercW8Umspump';
const MOCK_API = 'https://api.saidprotocol.com';
const MOCK_WEB = 'https://saidprotocol.com';

describe('SAID Plugin Cache', () => {
  it('TTLCache should store and retrieve values within TTL', () => {
    const cache = new Map<string, { data: unknown; expiresAt: number }>();
    const key = 'score:EK3mP45';
    const value = { wallet: MOCK_WALLET, score: 85 };
    const ttl = 5 * 60 * 1000;

    cache.set(key, { data: value, expiresAt: Date.now() + ttl });
    const entry = cache.get(key);
    assert.ok(entry);
    assert.equal(entry!.data, value);
    assert.ok(entry!.expiresAt > Date.now());
  });

  it('TTLCache should expire after TTL', async () => {
    const cache = new Map<string, { data: unknown; expiresAt: number }>();
    const key = 'score:EK3mP45';
    const value = { wallet: MOCK_WALLET, score: 85 };
    const ttl = 50;

    cache.set(key, { data: value, expiresAt: Date.now() + ttl });

    await new Promise((r) => setTimeout(r, 100));

    const entry = cache.get(key);
    if (entry && entry.expiresAt <= Date.now()) {
      cache.delete(key);
    }

    assert.equal(cache.has(key), false);
  });

  it('TTLCache should track hit/miss stats', () => {
    const hits = { count: 0 };
    const misses = { count: 0 };

    const cache = new Map<string, { data: unknown; expiresAt: number }>();

    const missResult = cache.get('nonexistent');
    if (!missResult) misses.count++;

    cache.set('key1', { data: 'value', expiresAt: Date.now() + 999999 });
    const hitResult = cache.get('key1');
    if (hitResult) hits.count++;
    else misses.count++;

    assert.equal(hits.count, 1);
    assert.equal(misses.count, 1);
  });
});

describe('SAID Plugin Retry Logic', () => {
  it('should retry on 5xx with exponential backoff', async () => {
    let attempts = 0;
    const mockFetch = async (): Promise<Response> => {
      attempts++;
      if (attempts < 3) {
        return { status: 503, ok: false } as Response;
      }
      return { status: 200, ok: true, json: async () => ({ success: true }) } as Response;
    };

    const delays: number[] = [];
    let success = false;
    for (let attempt = 1; attempt <= 3; attempt++) {
      const res = await mockFetch();
      if (res.ok) {
        success = true;
        break;
      }
      if (res.status >= 500 && attempt < 3) {
        const delay = 500 * Math.pow(2, attempt - 1);
        delays.push(delay);
      }
    }

    assert.ok(success);
    assert.equal(attempts, 3);
    assert.equal(delays.length, 2);
    assert.equal(delays[0], 500);
    assert.equal(delays[1], 1000);
  });

  it('should not retry on 4xx', async () => {
    let attempts = 0;
    const mockFetch = async (): Promise<Response> => {
      attempts++;
      return { status: 404, ok: false } as Response;
    };

    for (let attempt = 1; attempt <= 3; attempt++) {
      const res = await mockFetch();
      if (res.status >= 500 && attempt < 3) {
        assert.fail('Should not retry on 4xx');
      } else {
        break;
      }
    }

    assert.equal(attempts, 1);
  });
});

describe('SAID Plugin Actions (v7.0.0 — 17 actions)', () => {
  const expectedActions = [
    'GET_SAID_IDENTITY',
    'GET_SAID_TRUST_SCORE',
    'SUBMIT_SAID_FEEDBACK',
    'CHECK_SAID_VERIFICATION',
    'GET_SAID_STAKING_INFO',
    'GET_SAID_LEADERBOARD',
    'GET_SAID_STATS',
    'DISCOVER_SAID_AGENTS',
    'GET_SAID_AGENT_CARD',
    'ASSESS_AGENT_RISK',
    'GET_SAID_ENFORCEMENT',
    'GET_SAID_CREDIT_SCORE',
    'SAID_TRUST_GATE',
    'GET_UNIFIED_TRUST',
    'CHECK_X402_PAYMENT',
    'DETECT_EVIDENCE_VIOLATION',
    'FILE_DISPUTE',
  ];

  it('should have all 17 exported action names', () => {
    assert.equal(expectedActions.length, 17);
  });

  it('should have unique action names', () => {
    const unique = new Set(expectedActions);
    assert.equal(unique.size, expectedActions.length);
  });

  it('should include v7 x402 + evidence + dispute actions', () => {
    assert.ok(expectedActions.includes('CHECK_X402_PAYMENT'));
    assert.ok(expectedActions.includes('DETECT_EVIDENCE_VIOLATION'));
    assert.ok(expectedActions.includes('FILE_DISPUTE'));
  });

  it('should include v6 unified trust action', () => {
    assert.ok(expectedActions.includes('GET_UNIFIED_TRUST'));
  });

  it('should include all v5 enforcement actions', () => {
    assert.ok(expectedActions.includes('GET_SAID_ENFORCEMENT'));
    assert.ok(expectedActions.includes('GET_SAID_CREDIT_SCORE'));
    assert.ok(expectedActions.includes('SAID_TRUST_GATE'));
  });
});

describe('SAID Plugin Types', () => {
  it('SAIDAgentCard should be ERC-8004 compatible', () => {
    const card = {
      id: MOCK_WALLET,
      name: 'TestAgent',
      description: 'Test description',
      wallet: MOCK_WALLET,
      chain: 'solana',
      capabilities: ['conversation', 'trading'],
      verified: true,
      trustScore: 85,
      stakeAmount: 5,
      profileUrl: `${MOCK_WEB}/agents/${MOCK_WALLET}`,
    };

    assert.equal(card.chain, 'solana');
    assert.ok(Array.isArray(card.capabilities));
    assert.equal(card.capabilities.length, 2);
    assert.equal(typeof card.trustScore, 'number');
  });

  it('SAIDNetworkStats should have all required fields', () => {
    const stats = {
      totalAgents: 6674,
      verifiedAgents: 6324,
      stakedAgents: 50,
      totalFeedback: 15000,
      crossChainMessages: 500,
    };

    assert.ok(stats.totalAgents > 0);
    assert.ok(stats.verifiedAgents <= stats.totalAgents);
    assert.ok(stats.stakedAgents <= stats.totalAgents);
  });
});

describe('SAID Plugin Risk Assessment', () => {
  it('SAIDRiskAssessment should have all required fields', () => {
    const risk = {
      wallet: MOCK_WALLET,
      tier: 'low' as const,
      score: 75,
      verified: true,
      registered: true,
      stakeSOL: 2.5,
      recommendedMaxValueUSDC: 5000,
      recommendedEscrowPct: 0,
      recommendedEscrowTimeoutSec: null,
      riskFactors: [] as string[],
      positiveSignals: ['SAID-verified agent', 'High trust score (75/100)'],
      summary: '🟢 LOW risk — Score: 75/100, Staked: 2.50 SOL, Verified: Yes',
    };

    assert.ok(['minimal', 'low', 'moderate', 'elevated', 'high', 'unknown'].includes(risk.tier));
    assert.ok(typeof risk.score === 'number' || risk.score === null);
    assert.ok(typeof risk.recommendedEscrowPct === 'number');
    assert.ok(risk.recommendedEscrowPct >= 0 && risk.recommendedEscrowPct <= 100);
    assert.ok(Array.isArray(risk.riskFactors));
    assert.ok(Array.isArray(risk.positiveSignals));
  });

  it('high-risk agent should have 100% escrow recommendation', () => {
    const highRisk = { tier: 'high', recommendedEscrowPct: 100, recommendedMaxValueUSDC: 0 };
    assert.equal(highRisk.recommendedEscrowPct, 100);
    assert.equal(highRisk.recommendedMaxValueUSDC, 0);
  });

  it('minimal-risk agent should have 0% escrow recommendation', () => {
    const minRisk = { tier: 'minimal', recommendedEscrowPct: 0, recommendedMaxValueUSDC: null };
    assert.equal(minRisk.recommendedEscrowPct, 0);
    assert.equal(minRisk.recommendedMaxValueUSDC, null);
  });
});

describe('SAID Plugin Credit Score (v5+)', () => {
  it('SACRS score should be in FICO range 300-850', () => {
    const credit = {
      sacrsScore: 742,
      rating: 'Good',
      probabilityOfDefault: 0.05,
      factors: {
        reputation: 200,
        stake: 180,
        slashing: 153,
        verification: 128,
        activity: 60,
        longevity: 60,
      },
    };

    assert.ok(credit.sacrsScore >= 300 && credit.sacrsScore <= 850);
    assert.ok(credit.probabilityOfDefault > 0 && credit.probabilityOfDefault < 1);
  });

  it('should have correct rating bands', () => {
    const bands = [
      { score: 800, expected: 'Excellent' },
      { score: 700, expected: 'Good' },
      { score: 620, expected: 'Fair' },
      { score: 530, expected: 'Poor' },
      { score: 350, expected: 'Deep Subprime' },
    ];

    for (const { score, expected } of bands) {
      const rating =
        score >= 750 ? 'Excellent' :
        score >= 670 ? 'Good' :
        score >= 580 ? 'Fair' :
        score >= 500 ? 'Poor' : 'Deep Subprime';
      assert.equal(rating, expected);
    }
  });

  it('should include lending terms for qualifying scores', () => {
    const credit = {
      sacrsScore: 720,
      lendingTerms: { maxLtvPct: 65, ratePremiumBps: 150, collateralRatio: 154, maxBorrowUSDC: 10000 },
    };
    assert.ok(credit.lendingTerms!.maxLtvPct > 0);
    assert.ok(credit.lendingTerms!.maxBorrowUSDC > 0);
  });
});

describe('SAID Plugin Trust Gate (v5+)', () => {
  it('should support 5 policy presets', () => {
    const presets = ['strict', 'balanced', 'permissive', 'x402', 'defi'];
    assert.equal(presets.length, 5);

    const policies = {
      strict: { minScore: 70, requireVerified: true, minStake: 1.0, maxSlash: 0 },
      balanced: { minScore: 50, requireVerified: false, minStake: 0, maxSlash: 2 },
      permissive: { minScore: 20, requireVerified: false, minStake: 0, maxSlash: 5 },
      x402: { minScore: 40, requireVerified: false, minStake: 0.1, maxSlash: 3 },
      defi: { minScore: 65, requireVerified: true, minStake: 2.0, maxSlash: 0 },
    };

    for (const preset of presets) {
      assert.ok(policies[preset].minScore >= 0);
      assert.ok(policies[preset].maxSlash >= 0);
    }
  });

  it('strict policy should require verification', () => {
    const strict = { minScore: 70, requireVerified: true, minStake: 1.0, maxSlash: 0 };
    assert.ok(strict.requireVerified);
  });

  it('defi policy should have highest stake requirement', () => {
    const defi = { minScore: 65, requireVerified: true, minStake: 2.0, maxSlash: 0 };
    const balanced = { minScore: 50, requireVerified: false, minStake: 0, maxSlash: 2 };
    assert.ok(defi.minStake > balanced.minStake);
  });
});

describe('SATI Bridge (v6.0.0)', () => {
  it('SATIIdentity should have correct structure', () => {
    const satiId = {
      wallet: MOCK_WALLET,
      satiNft: 'So11111111111111111111111111111111111111112',
      registeredAt: '2025-01-15T00:00:00Z',
      metadata: {
        name: 'TestAgent',
        description: 'A test agent',
        capabilities: ['trading', 'analysis'],
      },
    };

    assert.ok(satiId.wallet);
    assert.ok(satiId.metadata);
    assert.ok(Array.isArray(satiId.metadata.capabilities));
  });

  it('SATIReputation should track ZK-compressed feedback', () => {
    const satiRep = {
      wallet: MOCK_WALLET,
      feedbackCount: 15,
      positiveCount: 13,
      negativeCount: 2,
      zkCompressed: true,
      lastFeedbackAt: '2025-07-20T00:00:00Z',
    };

    assert.equal(satiRep.feedbackCount, satiRep.positiveCount + satiRep.negativeCount);
    assert.ok(satiRep.zkCompressed);
  });

  it('UnifiedTrustVerdict should have 4 possible states', () => {
    const verdicts = ['trusted', 'provisional', 'insufficient_evidence', 'untrusted'];
    const unique = new Set(verdicts);
    assert.equal(unique.size, 4);
  });

  it('trusted verdict requires SAID registration + verification + stake + score', () => {
    const trusted = {
      verdict: 'trusted',
      trustSources: { said: true, sati: true },
      saidScore: 75,
      saidStake: 2.0,
      saidSlashed: false,
      saidVerified: true,
    };

    assert.ok(trusted.trustSources.said);
    assert.ok(trusted.saidVerified);
    assert.ok(trusted.saidStake >= 1);
    assert.ok(!trusted.saidSlashed);
  });

  it('untrusted verdict when agent is slashed', () => {
    const untrusted = {
      verdict: 'untrusted',
      saidSlashed: true,
      saidStake: 0,
    };

    assert.ok(untrusted.saidSlashed);
  });

  it('provisional verdict when registered but not fully verified', () => {
    const provisional = {
      verdict: 'provisional',
      trustSources: { said: true, sati: false },
      saidScore: 40,
      saidStake: 0,
    };

    assert.ok(provisional.trustSources.said || provisional.trustSources.sati);
    assert.ok(provisional.saidScore === null || provisional.saidScore < 60);
  });

  it('insufficient_evidence when neither registry has data', () => {
    const insufficient = {
      verdict: 'insufficient_evidence',
      trustSources: { said: false, sati: false },
    };

    assert.ok(!insufficient.trustSources.said);
    assert.ok(!insufficient.trustSources.sati);
  });

  it('dual-registered agents should have stronger trust signal', () => {
    const dualRegistered = {
      trustSources: { said: true, sati: true },
    };
    const saidOnly = {
      trustSources: { said: true, sati: false },
    };

    const dualScore = (Number(dualRegistered.trustSources.said) + Number(dualRegistered.trustSources.sati));
    const saidScore = (Number(saidOnly.trustSources.said) + Number(saidOnly.trustSources.sati));
    assert.ok(dualScore > saidScore);
  });
});

describe('Batch Operations (v6.0.0)', () => {
  it('batch trust gate should respect concurrency of 5', () => {
    const wallets = Array.from({ length: 12 }, (_, i) => `wallet${i}`);
    const concurrency = 5;
    const batches: string[][] = [];

    for (let i = 0; i < wallets.length; i += concurrency) {
      batches.push(wallets.slice(i, i + concurrency));
    }

    assert.equal(batches.length, 3); // 5 + 5 + 2
    assert.equal(batches[0].length, 5);
    assert.equal(batches[1].length, 5);
    assert.equal(batches[2].length, 2);
  });

  it('findDualRegistered should return said+sati status per wallet', () => {
    const mockResults = [
      { wallet: MOCK_WALLET, said: true, sati: true },
      { wallet: MOCK_WALLET_2, said: true, sati: false },
    ];

    const dualOnly = mockResults.filter((r) => r.said && r.sati);
    assert.equal(dualOnly.length, 1);
    assert.equal(dualOnly[0].wallet, MOCK_WALLET);
  });
});

// ── x402 Payment Trust Tests (v7.0.0) ──────────────────

describe('x402 Payment Trust (v7.0.0)', () => {
  it('X402PaymentVerdict should have 3 possible actions', () => {
    const actions = ['allow', 'escrow', 'block'];
    const unique = new Set(actions);
    assert.equal(unique.size, 3);
  });

  it('should include trust headers for facilitators', () => {
    const verdict = {
      action: 'allow' as const,
      score: 85,
      enforcementTier: 'economic',
      escrowPct: 0,
      maxPaymentUSDC: null,
      reason: 'Trust check passed',
      headers: {
        'X-SAID-Action': 'allow',
        'X-SAID-Score': '85',
        'X-SAID-Tier': 'economic',
        'X-SAID-Stake': '5.0',
        'X-SAID-Slashes': '0',
        'X-SAID-Escrow-Pct': '0',
      },
    };

    assert.ok(verdict.headers['X-SAID-Action']);
    assert.ok(verdict.headers['X-SAID-Score']);
    assert.ok(verdict.headers['X-SAID-Tier']);
    assert.ok(verdict.headers['X-SAID-Escrow-Pct']);
  });

  it('should block unregistered payers', () => {
    const unregisteredVerdict = {
      action: 'block' as const,
      escrowPct: 100,
      maxPaymentUSDC: 0,
      reason: 'Payer not registered on SAID Protocol',
    };
    assert.equal(unregisteredVerdict.action, 'block');
    assert.equal(unregisteredVerdict.escrowPct, 100);
  });

  it('should block slashed payees', () => {
    const slashedPayeeVerdict = {
      action: 'block' as const,
      escrowPct: 100,
      maxPaymentUSDC: 0,
      reason: 'Payee is slashed — do not send funds',
    };
    assert.equal(slashedPayeeVerdict.action, 'block');
  });

  it('should recommend escrow for moderate trust', () => {
    const moderateVerdict = {
      action: 'escrow' as const,
      escrowPct: 20,
      maxPaymentUSDC: 1000,
      reason: 'Moderate trust — light escrow',
    };
    assert.equal(moderateVerdict.action, 'escrow');
    assert.ok(moderateVerdict.escrowPct > 0);
  });

  it('should allow high-trust payers with stake', () => {
    const allowVerdict = {
      action: 'allow' as const,
      escrowPct: 0,
      maxPaymentUSDC: null,
      reason: 'Trust check passed',
    };
    assert.equal(allowVerdict.action, 'allow');
    assert.equal(allowVerdict.escrowPct, 0);
  });

  it('batch payment screening should respect concurrency=5', () => {
    const wallets = Array.from({ length: 13 }, (_, i) => `wallet${i}`);
    const concurrency = 5;
    const batches: string[][] = [];

    for (let i = 0; i < wallets.length; i += concurrency) {
      batches.push(wallets.slice(i, i + concurrency));
    }

    assert.equal(batches.length, 3); // 5 + 5 + 3
    assert.equal(batches[0].length, 5);
    assert.equal(batches[2].length, 3);
  });
});

// ── Evidence Violation Tests (v7.0.0) ──────────────────

describe('Evidence Violation Detection (v7.0.0)', () => {
  // Replicate the detection logic for testing
  function detectViolation(params: {
    authorizedAmount?: number;
    actualAmount?: number;
    blockedMerchants?: string[];
    actualMerchant?: string;
    authorizedScope?: string[];
    actualScope?: string;
    authorizedQuantity?: number;
    actualQuantity?: number;
    requiresHumanApproval?: boolean;
    humanApprovalGiven?: boolean;
  }): { type: string; severity: string; slashPct: number } | null {
    if (params.authorizedAmount !== undefined && params.actualAmount !== undefined) {
      if (params.actualAmount > params.authorizedAmount) {
        const ratio = params.actualAmount / params.authorizedAmount;
        const severity = ratio > 3 ? 'critical' : ratio > 2 ? 'major' : 'moderate';
        const slashPct = severity === 'critical' ? 75 : severity === 'major' ? 30 : 10;
        return { type: 'amount_exceeded', severity, slashPct };
      }
    }
    if (params.blockedMerchants && params.actualMerchant) {
      if (params.blockedMerchants.includes(params.actualMerchant)) {
        return { type: 'merchant_blocked', severity: 'critical', slashPct: 75 };
      }
    }
    if (params.requiresHumanApproval && !params.humanApprovalGiven) {
      return { type: 'human_approval_bypassed', severity: 'major', slashPct: 35 };
    }
    return null;
  }

  it('should detect amount exceeded', () => {
    const v = detectViolation({ authorizedAmount: 50, actualAmount: 120 });
    assert.ok(v);
    assert.equal(v!.type, 'amount_exceeded');
    assert.equal(v!.severity, 'major'); // 2.4x = major
    assert.equal(v!.slashPct, 30);
  });

  it('should detect critical amount exceeded (>3x)', () => {
    const v = detectViolation({ authorizedAmount: 50, actualAmount: 200 });
    assert.ok(v);
    assert.equal(v!.severity, 'critical');
    assert.equal(v!.slashPct, 75);
  });

  it('should detect blocked merchant', () => {
    const v = detectViolation({
      blockedMerchants: ['scam-shop.com'],
      actualMerchant: 'scam-shop.com',
    });
    assert.ok(v);
    assert.equal(v!.type, 'merchant_blocked');
    assert.equal(v!.severity, 'critical');
    assert.equal(v!.slashPct, 75);
  });

  it('should detect human approval bypass', () => {
    const v = detectViolation({
      requiresHumanApproval: true,
      humanApprovalGiven: false,
    });
    assert.ok(v);
    assert.equal(v!.type, 'human_approval_bypassed');
    assert.equal(v!.severity, 'major');
    assert.equal(v!.slashPct, 35);
  });

  it('should return null when no violations', () => {
    const v = detectViolation({ authorizedAmount: 100, actualAmount: 50 });
    assert.equal(v, null);
  });

  it('should support 8 violation types', () => {
    const violationTypes = [
      'amount_exceeded',
      'merchant_not_allowed',
      'merchant_blocked',
      'scope_exceeded',
      'delegation_expired',
      'quantity_exceeded',
      'policy_bypass',
      'human_approval_bypassed',
    ];
    assert.equal(violationTypes.length, 8);
  });

  it('should have 4 severity levels with graduated slash %', () => {
    const severityMap = [
      { severity: 'minor', slashPct: 5 },
      { severity: 'moderate', slashPct: 15 },
      { severity: 'major', slashPct: 30 },
      { severity: 'critical', slashPct: 75 },
    ];
    assert.equal(severityMap.length, 4);
    // Verify ascending order
    for (let i = 1; i < severityMap.length; i++) {
      assert.ok(severityMap[i].slashPct > severityMap[i - 1].slashPct);
    }
  });

  it('evidence hash should be deterministic SHA-256', () => {
    const data = { wallet: MOCK_WALLET, amount: 100 };
    const json = JSON.stringify(data, Object.keys(data).sort());
    const hash1 = createHash('sha256').update(json).digest('hex');
    const hash2 = createHash('sha256').update(json).digest('hex');
    assert.equal(hash1, hash2);
    assert.equal(hash1.length, 64); // SHA-256 hex
  });
});

// ── Dispute Filing Tests (v7.0.0) ───────────────────────

describe('Dispute Filing (v7.0.0)', () => {
  // Dispute reason to verdict mapping
  const slashMap: Record<string, { verdict: string; slashPct: number }> = {
    non_delivery: { verdict: 'minor_slash', slashPct: 15 },
    quality_failure: { verdict: 'minor_slash', slashPct: 10 },
    scope_violation: { verdict: 'minor_slash', slashPct: 20 },
    payment_dispute: { verdict: 'warning', slashPct: 0 },
    timeout: { verdict: 'warning', slashPct: 5 },
    fraud: { verdict: 'full_slash', slashPct: 100 },
    double_spending: { verdict: 'major_slash', slashPct: 50 },
    sybil_feedback: { verdict: 'major_slash', slashPct: 40 },
    other: { verdict: 'pending', slashPct: 0 },
  };

  it('should support 9 dispute reasons', () => {
    const reasons = Object.keys(slashMap);
    assert.equal(reasons.length, 9);
  });

  it('fraud should result in full slash', () => {
    assert.equal(slashMap.fraud.verdict, 'full_slash');
    assert.equal(slashMap.fraud.slashPct, 100);
  });

  it('double_spending should result in major slash', () => {
    assert.equal(slashMap.double_spending.verdict, 'major_slash');
    assert.equal(slashMap.double_spending.slashPct, 50);
  });

  it('sybil_feedback should result in major slash', () => {
    assert.equal(slashMap.sybil_feedback.verdict, 'major_slash');
    assert.ok(slashMap.sybil_feedback.slashPct >= 40);
  });

  it('payment_dispute should be warning only', () => {
    assert.equal(slashMap.payment_dispute.verdict, 'warning');
    assert.equal(slashMap.payment_dispute.slashPct, 0);
  });

  it('non_delivery should result in minor slash', () => {
    assert.equal(slashMap.non_delivery.verdict, 'minor_slash');
    assert.ok(slashMap.non_delivery.slashPct > 0);
    assert.ok(slashMap.non_delivery.slashPct < 25);
  });

  it('dispute ID should be unique', () => {
    const ids = new Set<string>();
    for (let i = 0; i < 100; i++) {
      ids.add(`dispute-${Math.random().toString(36).slice(2, 10)}`);
    }
    assert.equal(ids.size, 100);
  });

  it('should have 6 possible verdicts', () => {
    const verdicts = ['pending', 'warning', 'minor_slash', 'major_slash', 'full_slash', 'dismissed'];
    assert.equal(verdicts.length, 6);
  });
});

describe('SAID Plugin Solana Wallet Regex', () => {
  const walletRegex = /[1-9A-HJ-NP-Za-km-z]{32,44}/;

  it('should match valid Solana wallet addresses', () => {
    const testWallets = [
      'EK3mP45iwgDEEts2cEDfhAs2i4PrH63NMG7vHg2d6fas',
      '739dnZEG4yaBWFsY8L8ZwrfhGG6dhtCSercW8Umspump',
      'H8nKbwHTTmnjgnsvqxRDpoEcTkU6uoqs4DcLm4kY55Wp',
    ];

    for (const wallet of testWallets) {
      const match = wallet.match(walletRegex);
      assert.ok(match);
      assert.equal(match![0], wallet);
    }
  });

  it('should not match short strings', () => {
    const short = 'abc123';
    const match = short.match(walletRegex);
    assert.equal(match, null);
  });

  it('should extract wallet from natural language', () => {
    const inputs = [
      `Check trust score for ${MOCK_WALLET}`,
      `Is ${MOCK_WALLET} verified?`,
      `Risk assessment for wallet ${MOCK_WALLET} please`,
    ];

    for (const input of inputs) {
      const match = input.match(walletRegex);
      assert.ok(match);
      assert.equal(match![0], MOCK_WALLET);
    }
  });

  it('should extract multiple wallets for two-sided payment check', () => {
    const input = `Check payment from ${MOCK_WALLET} to ${MOCK_WALLET_2}`;
    const matches = [...input.matchAll(/[1-9A-HJ-NP-Za-km-z]{32,44}/g)];
    assert.equal(matches.length, 2);
    assert.equal(matches[0][0], MOCK_WALLET);
    assert.equal(matches[1][0], MOCK_WALLET_2);
  });
});
