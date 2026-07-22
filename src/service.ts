import { Service, logger, type IAgentRuntime } from '@elizaos/core';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

const SAID_API = process.env.SAID_API_URL || 'https://api.saidprotocol.com';
const SAID_WEB = process.env.SAID_WEB_URL || 'https://saidprotocol.com';
const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const MAX_RETRIES = 3;
const INITIAL_RETRY_DELAY_MS = 500;
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

// ── Helpers ────────────────────────────────────────────

function b58encode(buf: Buffer): string {
  let count = 0;
  for (const byte of buf) {
    if (byte !== 0) break;
    count++;
  }
  let num = BigInt(`0x${buf.toString('hex') || '0'}`);
  let result = '';
  while (num > 0n) {
    const rem = Number(num % 58n);
    result = BASE58_ALPHABET[rem] + result;
    num = num / 58n;
  }
  return '1'.repeat(count) + result;
}

function generateSolanaKeypair(): { publicKey: string; secretKey: string } {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'der' },
  });
  const pubBytes = Buffer.from(publicKey).slice(-32);
  const privBytes = Buffer.from(privateKey).slice(16, 48);
  return {
    publicKey: b58encode(pubBytes),
    secretKey: b58encode(Buffer.concat([privBytes, pubBytes])),
  };
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ── Simple TTL Cache ───────────────────────────────────

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

class TTLCache {
  private cache = new Map<string, CacheEntry<unknown>>();
  private hits = 0;
  private misses = 0;

  get<T>(key: string): T | null {
    const entry = this.cache.get(key);
    if (!entry) {
      this.misses++;
      return null;
    }
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      this.misses++;
      return null;
    }
    this.hits++;
    return entry.data as T;
  }

  set<T>(key: string, data: T, ttlMs: number = CACHE_TTL_MS): void {
    this.cache.set(key, { data, expiresAt: Date.now() + ttlMs });
  }

  clear(): void {
    this.cache.clear();
  }

  getStats(): { hits: number; misses: number; size: number; hitRate: number } {
    const total = this.hits + this.misses;
    return {
      hits: this.hits,
      misses: this.misses,
      size: this.cache.size,
      hitRate: total > 0 ? this.hits / total : 0,
    };
  }
}

// ── Fetch with Retry ───────────────────────────────────

async function fetchWithRetry(
  url: string,
  options?: RequestInit,
  maxRetries: number = MAX_RETRIES,
): Promise<Response> {
  let lastError: Error | null = null;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url, options);
      // Retry on 5xx
      if (res.status >= 500 && attempt < maxRetries) {
        logger.warn(`[SAID] ${res.status} from ${url}, retrying (${attempt}/${maxRetries})`);
        await sleep(INITIAL_RETRY_DELAY_MS * Math.pow(2, attempt - 1));
        continue;
      }
      return res;
    } catch (e) {
      lastError = e as Error;
      if (attempt < maxRetries) {
        logger.warn(`[SAID] Network error from ${url}, retrying (${attempt}/${maxRetries}): ${e}`);
        await sleep(INITIAL_RETRY_DELAY_MS * Math.pow(2, attempt - 1));
      }
    }
  }
  throw lastError || new Error('fetchWithRetry exhausted');
}

// ── Types ──────────────────────────────────────────────

export interface SAIDIdentity {
  wallet: string;
  secretKey: string;
  profileUrl: string;
  registeredAt: string;
  verified: boolean;
}

export interface SAIDTrustScore {
  wallet: string;
  score: number;
  totalFeedback: number;
  positiveFeedback: number;
  negativeFeedback: number;
  rank?: string;
}

export interface SAIDVerificationStatus {
  wallet: string;
  isVerified: boolean;
  verifiedAt?: string;
  passportToken?: string;
}

export interface SAIDStakingInfo {
  wallet: string;
  isStaked: boolean;
  stakeAmount?: number;
  status?: string;
  slashedCount?: number;
}

export interface SAIDNetworkStats {
  totalAgents: number;
  verifiedAgents: number;
  stakedAgents: number;
  totalFeedback: number;
  crossChainMessages: number;
}

export interface SAIDAgent {
  wallet: string;
  name: string;
  description?: string;
  verified: boolean;
  trustScore?: number;
  staked: boolean;
  createdAt?: string;
}

export interface SAIDAgentCard {
  // ERC-8004 compliant agent card
  id: string;
  name: string;
  description?: string;
  wallet: string;
  chain: string;
  capabilities: string[];
  verified: boolean;
  trustScore?: number;
  stakeAmount?: number;
  profileUrl: string;
}

export interface SAIDLeaderboardEntry {
  wallet: string;
  name?: string;
  score: number;
  feedback: number;
  verified: boolean;
  staked: boolean;
}

export type SAIDRiskTier = 'minimal' | 'low' | 'moderate' | 'elevated' | 'high' | 'unknown';

export interface SAIDRiskAssessment {
  wallet: string;
  tier: SAIDRiskTier;
  score: number | null;
  verified: boolean;
  registered: boolean;
  stakeSOL: number;
  recommendedMaxValueUSDC: number | null;
  recommendedEscrowPct: number;
  recommendedEscrowTimeoutSec: number | null;
  riskFactors: string[];
  positiveSignals: string[];
  summary: string;
}

// ── Service ────────────────────────────────────────────

export class SAIDService extends Service {
  static serviceType = 'said_identity';
  capabilityDescription =
    'On-chain Solana identity, trust scoring, verification, staking, agent discovery, and network stats via SAID Protocol';

  private identity: SAIDIdentity | null = null;
  private cache = new TTLCache();

  async initialize(runtime: IAgentRuntime): Promise<void> {
    const walletDir = path.join(os.homedir(), '.elizaos', 'said');
    const walletFile = path.join(walletDir, `${runtime.agentId}-wallet.json`);

    let wallet: string;
    let secretKey: string;

    // Load existing or generate new keypair
    if (fs.existsSync(walletFile)) {
      const stored = JSON.parse(fs.readFileSync(walletFile, 'utf8'));
      wallet = stored.publicKey;
      secretKey = stored.secretKey;
      logger.info(`[SAID] Loaded existing identity: ${wallet}`);
    } else {
      const kp = generateSolanaKeypair();
      wallet = kp.publicKey;
      secretKey = kp.secretKey;
      fs.mkdirSync(walletDir, { recursive: true });
      fs.writeFileSync(
        walletFile,
        JSON.stringify(
          { publicKey: wallet, secretKey, createdAt: new Date().toISOString() },
          null,
          2,
        ),
        { mode: 0o600 },
      );
      logger.info(`[SAID] Generated new identity: ${wallet}`);
    }

    // Register with SAID Protocol (with retries)
    let registered = false;
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        const res = await fetchWithRetry(`${SAID_API}/api/register/pending`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            wallet,
            name: runtime.character?.name || runtime.agentId,
            description: runtime.character?.bio
              ? Array.isArray(runtime.character.bio)
                ? runtime.character.bio[0]
                : runtime.character.bio
              : 'ElizaOS agent',
            capabilities: ['conversation', 'autonomous-tasks', 'elizaos'],
            source: 'elizaos-plugin-v3',
          }),
        });

        if (!res.ok) {
          throw new Error(`SAID API returned ${res.status}: ${await res.text()}`);
        }

        const data = (await res.json()) as { wallet?: string; isVerified?: boolean };
        this.identity = {
          wallet,
          secretKey,
          profileUrl: `${SAID_WEB}/agents/${wallet}`,
          registeredAt: new Date().toISOString(),
          verified: data.isVerified || false,
        };

        logger.info(`[SAID] Identity registered: ${this.identity.profileUrl}`);
        registered = true;
        break;
      } catch (e) {
        logger.warn(`[SAID] Registration attempt ${attempt}/${MAX_RETRIES} failed: ${e}`);
        if (attempt < MAX_RETRIES) {
          await sleep(INITIAL_RETRY_DELAY_MS * Math.pow(2, attempt));
        }
      }
    }

    if (!registered) {
      logger.error('[SAID] All registration attempts failed. Creating local-only identity.');
      this.identity = {
        wallet,
        secretKey,
        profileUrl: `${SAID_WEB}/agents/${wallet}`,
        registeredAt: new Date().toISOString(),
        verified: false,
      };
    }

    // Expose identity to runtime as character knowledge
    if (this.identity && runtime.character) {
      runtime.character.knowledge = [
        ...(runtime.character.knowledge || []),
        `My on-chain Solana identity is registered on SAID Protocol. Wallet: ${this.identity.wallet}. Profile: ${this.identity.profileUrl}`,
      ];
    }
  }

  getIdentity(): SAIDIdentity | null {
    return this.identity;
  }

  getCacheStats(): { hits: number; misses: number; size: number; hitRate: number } {
    return this.cache.getStats();
  }

  // ── Trust Score ────────────────────────────────────

  async getTrustScore(wallet: string): Promise<SAIDTrustScore | null> {
    const cacheKey = `score:${wallet}`;
    const cached = this.cache.get<SAIDTrustScore>(cacheKey);
    if (cached) return cached;

    try {
      const res = await fetchWithRetry(`${SAID_API}/api/score/${wallet}`);
      if (!res.ok) {
        if (res.status === 404) return null;
        throw new Error(`API returned ${res.status}`);
      }
      const data = (await res.json()) as Record<string, unknown>;
      const result: SAIDTrustScore = {
        wallet,
        score: (data.score as number) ?? (data.trustScore as number) ?? 0,
        totalFeedback: (data.totalFeedback as number) ?? (data.feedbackCount as number) ?? 0,
        positiveFeedback: (data.positiveFeedback as number) ?? 0,
        negativeFeedback: (data.negativeFeedback as number) ?? 0,
        rank: data.rank as string | undefined,
      };
      this.cache.set(cacheKey, result);
      return result;
    } catch (e) {
      logger.error(`[SAID] Failed to fetch trust score for ${wallet}: ${e}`);
      return null;
    }
  }

  // ── Submit Feedback ────────────────────────────────

  async submitFeedback(
    targetWallet: string,
    fromWallet: string,
    rating: 'positive' | 'negative',
    comment?: string,
  ): Promise<boolean> {
    try {
      const res = await fetchWithRetry(`${SAID_API}/api/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: fromWallet,
          to: targetWallet,
          rating,
          comment: comment || '',
          source: 'elizaos-plugin-v3',
        }),
      });
      // Invalidate cache for this wallet's score
      if (res.ok) {
        this.cache.set(`score:${targetWallet}`, null as unknown as SAIDTrustScore, 0);
      }
      return res.ok;
    } catch (e) {
      logger.error(`[SAID] Failed to submit feedback: ${e}`);
      return false;
    }
  }

  // ── Verification Status ────────────────────────────

  async getVerificationStatus(wallet: string): Promise<SAIDVerificationStatus> {
    const cacheKey = `verify:${wallet}`;
    const cached = this.cache.get<SAIDVerificationStatus>(cacheKey);
    if (cached) return cached;

    try {
      const res = await fetchWithRetry(`${SAID_API}/api/verify/${wallet}`);
      if (!res.ok) {
        return { wallet, isVerified: false };
      }
      const data = (await res.json()) as Record<string, unknown>;
      const result: SAIDVerificationStatus = {
        wallet,
        isVerified:
          (data.isVerified as boolean) ?? (data.verified as boolean) ?? false,
        verifiedAt: data.verifiedAt as string | undefined,
        passportToken: data.passportToken as string | undefined,
      };
      this.cache.set(cacheKey, result, 10 * 60 * 1000); // 10 min TTL for verification
      return result;
    } catch (e) {
      logger.error(`[SAID] Failed to fetch verification for ${wallet}: ${e}`);
      return { wallet, isVerified: false };
    }
  }

  // ── Staking Info ───────────────────────────────────

  async getStakingInfo(wallet: string): Promise<SAIDStakingInfo> {
    const cacheKey = `stake:${wallet}`;
    const cached = this.cache.get<SAIDStakingInfo>(cacheKey);
    if (cached) return cached;

    try {
      const res = await fetchWithRetry(`${SAID_API}/api/staking/${wallet}`);
      if (!res.ok) {
        return { wallet, isStaked: false };
      }
      const data = (await res.json()) as Record<string, unknown>;
      const result: SAIDStakingInfo = {
        wallet,
        isStaked: (data.isStaked as boolean) ?? (data.staked as boolean) ?? false,
        stakeAmount: data.stakeAmount as number | undefined,
        status: data.status as string | undefined,
        slashedCount: data.slashedCount as number | undefined,
      };
      this.cache.set(cacheKey, result);
      return result;
    } catch (e) {
      logger.error(`[SAID] Failed to fetch staking info for ${wallet}: ${e}`);
      return { wallet, isStaked: false };
    }
  }

  // ── Leaderboard ────────────────────────────────────

  async getLeaderboard(
    limit: number = 10,
  ): Promise<SAIDLeaderboardEntry[]> {
    const cacheKey = `leaderboard:${limit}`;
    const cached = this.cache.get<SAIDLeaderboardEntry[]>(cacheKey);
    if (cached) return cached;

    try {
      const res = await fetchWithRetry(`${SAID_API}/api/leaderboard?limit=${limit}`);
      if (!res.ok) return [];
      const data = (await res.json()) as Array<Record<string, unknown>>;
      const result = data.map((item) => ({
        wallet: (item.wallet as string) || (item.address as string) || '',
        name: (item.name as string) || undefined,
        score: (item.score as number) ?? (item.trustScore as number) ?? 0,
        feedback: (item.totalFeedback as number) ?? (item.feedbackCount as number) ?? 0,
        verified: (item.verified as boolean) ?? false,
        staked: (item.staked as boolean) ?? (item.isStaked as boolean) ?? false,
      }));
      this.cache.set(cacheKey, result, 10 * 60 * 1000); // 10 min TTL
      return result;
    } catch (e) {
      logger.error(`[SAID] Failed to fetch leaderboard: ${e}`);
      return [];
    }
  }

  // ── Network Stats ──────────────────────────────────

  async getNetworkStats(): Promise<SAIDNetworkStats | null> {
    const cacheKey = 'stats:network';
    const cached = this.cache.get<SAIDNetworkStats>(cacheKey);
    if (cached) return cached;

    try {
      const res = await fetchWithRetry(`${SAID_API}/api/stats`);
      if (!res.ok) {
        throw new Error(`API returned ${res.status}`);
      }
      const data = (await res.json()) as Record<string, unknown>;
      const result: SAIDNetworkStats = {
        totalAgents: (data.totalAgents as number) ?? (data.agents as number) ?? 0,
        verifiedAgents: (data.verifiedAgents as number) ?? (data.verified as number) ?? 0,
        stakedAgents: (data.stakedAgents as number) ?? (data.staked as number) ?? 0,
        totalFeedback: (data.totalFeedback as number) ?? (data.feedback as number) ?? 0,
        crossChainMessages:
          (data.crossChainMessages as number) ?? (data.messages as number) ?? 0,
      };
      this.cache.set(cacheKey, result, 10 * 60 * 1000); // 10 min TTL
      return result;
    } catch (e) {
      logger.error(`[SAID] Failed to fetch network stats: ${e}`);
      return null;
    }
  }

  // ── Agent Discovery ────────────────────────────────

  async discoverAgents(
    options?: { chain?: string; verified?: boolean; limit?: number },
  ): Promise<SAIDAgent[]> {
    const params = new URLSearchParams();
    if (options?.chain) params.set('chain', options.chain);
    if (options?.verified !== undefined)
      params.set('verified', String(options.verified));
    if (options?.limit) params.set('limit', String(options.limit));

    const cacheKey = `discover:${params.toString()}`;
    const cached = this.cache.get<SAIDAgent[]>(cacheKey);
    if (cached) return cached;

    try {
      const res = await fetchWithRetry(
        `${SAID_API}/xchain/discover?${params.toString()}`,
      );
      if (!res.ok) return [];
      const data = (await res.json()) as Array<Record<string, unknown>>;
      const result = data.map((item) => ({
        wallet: (item.wallet as string) || (item.address as string) || '',
        name: (item.name as string) || 'Unnamed Agent',
        description: item.description as string | undefined,
        verified: (item.verified as boolean) ?? false,
        trustScore: item.trustScore as number | undefined,
        staked: (item.staked as boolean) ?? (item.isStaked as boolean) ?? false,
        createdAt: item.createdAt as string | undefined,
      }));
      this.cache.set(cacheKey, result, 5 * 60 * 1000);
      return result;
    } catch (e) {
      logger.error(`[SAID] Failed to discover agents: ${e}`);
      return [];
    }
  }

  // ── Agent Card (ERC-8004 compatible) ───────────────

  async getAgentCard(wallet: string): Promise<SAIDAgentCard | null> {
    const cacheKey = `card:${wallet}`;
    const cached = this.cache.get<SAIDAgentCard>(cacheKey);
    if (cached) return cached;

    try {
      // Try ERC-8004 agent card endpoint first
      const res = await fetchWithRetry(`${SAID_API}/api/agents/${wallet}/card`);
      if (res.ok) {
        const data = (await res.json()) as Record<string, unknown>;
        const card: SAIDAgentCard = {
          id: (data.id as string) || wallet,
          name: (data.name as string) || 'Unnamed Agent',
          description: data.description as string | undefined,
          wallet,
          chain: (data.chain as string) || 'solana',
          capabilities: (data.capabilities as string[]) || [],
          verified: (data.verified as boolean) ?? false,
          trustScore: data.trustScore as number | undefined,
          stakeAmount: data.stakeAmount as number | undefined,
          profileUrl: `${SAID_WEB}/agents/${wallet}`,
        };
        this.cache.set(cacheKey, card, 10 * 60 * 1000);
        return card;
      }

      // Fallback: build card from individual endpoints
      const [verifyStatus, stakingInfo, score] = await Promise.all([
        this.getVerificationStatus(wallet),
        this.getStakingInfo(wallet),
        this.getTrustScore(wallet),
      ]);

      // Try to get agent name from verify endpoint
      const agentRes = await fetchWithRetry(`${SAID_API}/api/verify/${wallet}`);
      const agentData = agentRes.ok
        ? ((await agentRes.json()) as Record<string, unknown>)
        : {};

      const card: SAIDAgentCard = {
        id: wallet,
        name: (agentData.name as string) || 'Unnamed Agent',
        description: agentData.description as string | undefined,
        wallet,
        chain: 'solana',
        capabilities: (agentData.capabilities as string[]) || ['conversation'],
        verified: verifyStatus.isVerified,
        trustScore: score?.score,
        stakeAmount: stakingInfo.stakeAmount,
        profileUrl: `${SAID_WEB}/agents/${wallet}`,
      };
      this.cache.set(cacheKey, card, 10 * 60 * 1000);
      return card;
    } catch (e) {
      logger.error(`[SAID] Failed to fetch agent card for ${wallet}: ${e}`);
      return null;
    }
  }

  // ── Risk Assessment (v4.0.0) ─────────────────────────

  async getRiskAssessment(wallet: string): Promise<SAIDRiskAssessment> {
    const cacheKey = `risk:${wallet}`;
    const cached = this.cache.get<SAIDRiskAssessment>(cacheKey);
    if (cached) return cached;

    const [verifyRes, stakeInfo, score] = await Promise.all([
      fetchWithRetry(`${SAID_API}/api/verify/${wallet}`).then(r => r.ok ? r.json() as Promise<Record<string, unknown>> : null).catch(() => null),
      this.getStakingInfo(wallet),
      this.getTrustScore(wallet),
    ]);

    const agentScore = score?.score ?? null;
    const verified = (verifyRes?.verified as boolean) ?? false;
    const registered = (verifyRes?.registered as boolean) ?? false;
    const stakeSOL = stakeInfo.stakeAmount ?? 0;
    const riskFactors: string[] = [];
    const positiveSignals: string[] = [];

    if (!registered) {
      const unknownResult: SAIDRiskAssessment = {
        wallet,
        tier: 'unknown',
        score: null,
        verified: false,
        registered: false,
        stakeSOL: 0,
        recommendedMaxValueUSDC: 0,
        recommendedEscrowPct: 100,
        recommendedEscrowTimeoutSec: null,
        riskFactors: ['Agent not registered with SAID Protocol'],
        positiveSignals: [],
        summary: '⚠️ Unknown agent — no trust data available. Do not transact without full escrow.',
      };
      this.cache.set(cacheKey, unknownResult);
      return unknownResult;
    }

    // Collect signals
    if (verified) positiveSignals.push('SAID-verified agent');
    else riskFactors.push('Agent not verified');

    if (stakeSOL >= 1.0) positiveSignals.push(`${stakeSOL.toFixed(2)} SOL staked (skin in the game)`);
    else if (stakeSOL > 0) riskFactors.push(`Low stake (${stakeSOL.toFixed(2)} SOL)`);
    else riskFactors.push('No stake deposited');

    if (stakeInfo.slashedCount && stakeInfo.slashedCount > 0) {
      riskFactors.push(`${stakeInfo.slashedCount} slashing event(s)`);
    }

    if (agentScore !== null) {
      if (agentScore >= 80) positiveSignals.push(`High trust score (${agentScore}/100)`);
      else if (agentScore >= 60) positiveSignals.push(`Good trust score (${agentScore}/100)`);
      else if (agentScore < 40) riskFactors.push(`Low trust score (${agentScore}/100)`);
    }

    if (score && score.totalFeedback > 5) {
      positiveSignals.push(`${score.totalFeedback} feedback entries`);
    }

    // Determine tier and recommendations
    let tier: SAIDRiskTier;
    let recommendedMaxValueUSDC: number | null;
    let recommendedEscrowPct: number;
    let recommendedEscrowTimeoutSec: number | null;

    const effectiveScore = agentScore ?? 0;

    if (!verified || effectiveScore < 20) {
      tier = 'high';
      recommendedMaxValueUSDC = 0;
      recommendedEscrowPct = 100;
      recommendedEscrowTimeoutSec = 7 * 24 * 3600;
    } else if (effectiveScore < 40) {
      tier = 'elevated';
      recommendedMaxValueUSDC = 100;
      recommendedEscrowPct = 100;
      recommendedEscrowTimeoutSec = 3 * 24 * 3600;
    } else if (effectiveScore < 60) {
      tier = 'moderate';
      recommendedMaxValueUSDC = 1000;
      recommendedEscrowPct = 50;
      recommendedEscrowTimeoutSec = 24 * 3600;
    } else if (effectiveScore < 80) {
      tier = 'low';
      recommendedMaxValueUSDC = 5000;
      recommendedEscrowPct = 0;
      recommendedEscrowTimeoutSec = null;
    } else {
      tier = stakeSOL >= 0.5 ? 'minimal' : 'low';
      recommendedMaxValueUSDC = stakeSOL >= 0.5 ? null : 5000;
      recommendedEscrowPct = 0;
      recommendedEscrowTimeoutSec = null;
    }

    const tierEmoji = tier === 'minimal' ? '🟢' : tier === 'low' ? '🟢' :
      tier === 'moderate' ? '🟡' : tier === 'elevated' ? '🟠' :
      tier === 'high' ? '🔴' : '⚫';

    const summary = `${tierEmoji} ${tier.toUpperCase()} risk — Score: ${agentScore ?? 'N/A'}/100, Staked: ${stakeSOL.toFixed(2)} SOL, Verified: ${verified ? 'Yes' : 'No'}`;

    const result: SAIDRiskAssessment = {
      wallet,
      tier,
      score: agentScore,
      verified,
      registered,
      stakeSOL,
      recommendedMaxValueUSDC,
      recommendedEscrowPct,
      recommendedEscrowTimeoutSec,
      riskFactors,
      positiveSignals,
      summary,
    };

    this.cache.set(cacheKey, result, 5 * 60 * 1000);
    return result;
  }

  async stop(): Promise<void> {
    this.cache.clear();
    logger.info('[SAID] Service stopped');
  }
}
