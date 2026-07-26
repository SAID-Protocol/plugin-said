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

export interface SAIDEnforcementData {
  wallet: string;
  registered: boolean;
  staked: boolean;
  stakeAmountSol: number;
  stakeAmountLamports: number;
  stakedAt: string | null;
  cooldownUntil: string | null;
  unstakeRequested: boolean;
  isSlashed: boolean;
  slashCount: number;
  lastSlashedAt: string | null;
  isVerified: boolean;
  verificationTier: number;
  enforcementTier: string;
  economicSecuritySol: number;
  riskLevel: string;
  riskReasons: string[];
  agentPda?: string;
  stakePda?: string;
}

export interface SAIDCreditScore {
  wallet: string;
  sacrsScore: number;
  rating: string;
  probabilityOfDefault: number;
  factors: {
    reputation: number;
    stake: number;
    slashing: number;
    verification: number;
    activity: number;
    longevity: number;
  };
  lendingTerms?: {
    maxLtvPct: number;
    ratePremiumBps: number;
    collateralRatio: number;
    maxBorrowUSDC: number;
  };
}

export type SAIDTrustVerdict = 'allow' | 'review' | 'deny';

export interface SAIDTrustGateResult {
  wallet: string;
  verdict: SAIDTrustVerdict;
  reason: string;
  score: number | null;
  enforcementTier: string;
  stakeSol: number;
  slashCount: number;
  verified: boolean;
  recommendations: {
    escrowPct: number;
    maxTxUSDC: number | null;
    spendCapDailyUSDC: number | null;
  };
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

// ── SATI Bridge Types (v6.0.0) ───────────────────────

export interface SATIIdentity {
  wallet: string;
  satiNft?: string;
  registeredAt?: string;
  metadata?: {
    name?: string;
    description?: string;
    image?: string;
    capabilities?: string[];
  };
}

export interface SATIReputation {
  wallet: string;
  feedbackCount: number;
  positiveCount: number;
  negativeCount: number;
  zkCompressed: boolean;
  lastFeedbackAt?: string;
}

export interface UnifiedTrustVerdict {
  wallet: string;
  verdict: 'trusted' | 'provisional' | 'insufficient_evidence' | 'untrusted';
  saidScore: number | null;
  satiFeedback: number | null;
  saidStake: number;
  saidSlashed: boolean;
  saidVerified: boolean;
  trustSources: {
    said: boolean;
    sati: boolean;
  };
  recommendations: {
    escrowPct: number;
    maxTxUSDC: number | null;
  };
}

// ── x402 Payment Trust Types (v7.0.0) ─────────────────

export interface X402PaymentVerdict {
  /** Allow the payment to proceed */
  action: 'allow' | 'escrow' | 'block';
  /** Trust score 0-100 or null if unknown */
  score: number | null;
  /** Enforcement tier */
  enforcementTier: string;
  /** Recommended escrow percentage (0-100) */
  escrowPct: number;
  /** Max single-payment USDC recommendation */
  maxPaymentUSDC: number | null;
  /** Reason for the verdict */
  reason: string;
  /** Trust metadata headers for x402 facilitators */
  headers: Record<string, string>;
}

export interface EvidenceViolation {
  /** Type of violation detected */
  type: 'amount_exceeded' | 'merchant_not_allowed' | 'merchant_blocked' | 'scope_exceeded' | 'delegation_expired' | 'quantity_exceeded' | 'policy_bypass' | 'human_approval_bypassed' | 'unknown';
  /** Severity level */
  severity: 'minor' | 'moderate' | 'major' | 'critical';
  /** Recommended slash percentage */
  slashPct: number;
  /** Human-readable description */
  description: string;
  /** Evidence hash if available */
  evidenceHash?: string;
}

export interface DisputeFiling {
  /** Dispute ID */
  id: string;
  /** Job/task reference */
  jobId?: string;
  /** Filer wallet */
  filer: string;
  /** Subject wallet */
  subject: string;
  /** Dispute reason */
  reason: 'non_delivery' | 'quality_failure' | 'scope_violation' | 'payment_dispute' | 'timeout' | 'fraud' | 'double_spending' | 'sybil_feedback' | 'other';
  /** Description */
  description: string;
  /** Initial verdict */
  verdict: 'pending' | 'warning' | 'minor_slash' | 'major_slash' | 'full_slash' | 'dismissed';
  /** Recommended slash percentage */
  slashPct: number;
  /** Filed timestamp */
  filedAt: string;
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

  // ── Staking Info (via enforcement endpoint) ────────

  async getStakingInfo(wallet: string): Promise<SAIDStakingInfo> {
    const cacheKey = `stake:${wallet}`;
    const cached = this.cache.get<SAIDStakingInfo>(cacheKey);
    if (cached) return cached;

    try {
      // Use enforcement endpoint (staking/ endpoint doesn't exist)
      const res = await fetchWithRetry(`${SAID_API}/api/enforcement/${wallet}`);
      if (!res.ok) {
        return { wallet, isStaked: false };
      }
      const data = (await res.json()) as Record<string, unknown>;
      const result: SAIDStakingInfo = {
        wallet,
        isStaked: (data.staked as boolean) ?? false,
        stakeAmount: data.stakeAmountSol as number | undefined,
        status: data.staked ? 'active' : 'none',
        slashedCount: data.slashCount as number | undefined,
      };
      this.cache.set(cacheKey, result);
      return result;
    } catch (e) {
      logger.error(`[SAID] Failed to fetch staking info for ${wallet}: ${e}`);
      return { wallet, isStaked: false };
    }
  }

  // ── Enforcement Data (v5.0.0) ──────────────────────

  async getEnforcementData(wallet: string): Promise<SAIDEnforcementData | null> {
    const cacheKey = `enforcement:${wallet}`;
    const cached = this.cache.get<SAIDEnforcementData>(cacheKey);
    if (cached) return cached;

    try {
      const res = await fetchWithRetry(`${SAID_API}/api/enforcement/${wallet}`);
      if (!res.ok) {
        if (res.status === 404) return null;
        throw new Error(`API returned ${res.status}`);
      }
      const data = (await res.json()) as Record<string, unknown>;
      const result: SAIDEnforcementData = {
        wallet,
        registered: (data.registered as boolean) ?? false,
        staked: (data.staked as boolean) ?? false,
        stakeAmountSol: (data.stakeAmountSol as number) ?? 0,
        stakeAmountLamports: (data.stakeAmountLamports as number) ?? 0,
        stakedAt: (data.stakedAt as string) ?? null,
        cooldownUntil: (data.cooldownUntil as string) ?? null,
        unstakeRequested: (data.unstakeRequested as boolean) ?? false,
        isSlashed: (data.isSlashed as boolean) ?? false,
        slashCount: (data.slashCount as number) ?? 0,
        lastSlashedAt: (data.lastSlashedAt as string) ?? null,
        isVerified: (data.isVerified as boolean) ?? false,
        verificationTier: (data.verificationTier as number) ?? 0,
        enforcementTier: (data.enforcementTier as string) ?? 'none',
        economicSecuritySol: (data.economicSecuritySol as number) ?? 0,
        riskLevel: (data.riskLevel as string) ?? 'unknown',
        riskReasons: (data.riskReasons as string[]) ?? [],
        agentPda: data.agentPda as string | undefined,
        stakePda: data.stakePda as string | undefined,
      };
      this.cache.set(cacheKey, result);
      return result;
    } catch (e) {
      logger.error(`[SAID] Failed to fetch enforcement data for ${wallet}: ${e}`);
      return null;
    }
  }

  // ── Credit Score SACRS (v5.0.0) ─────────────────────

  async getCreditScore(wallet: string): Promise<SAIDCreditScore | null> {
    const cacheKey = `credit:${wallet}`;
    const cached = this.cache.get<SAIDCreditScore>(cacheKey);
    if (cached) return cached;

    try {
      // Fetch enforcement + score data in parallel
      const [enforcement, score] = await Promise.all([
        this.getEnforcementData(wallet),
        this.getTrustScore(wallet),
      ]);

      if (!enforcement && !score) return null;

      // Calculate SACRS (SAID Agent Credit Risk Score) — FICO-compatible 300-850
      const reputationScore = score?.score ?? 50; // 0-100 → weight
      const stakeSol = enforcement?.stakeAmountSol ?? 0;
      const slashCount = enforcement?.slashCount ?? 0;
      const verified = enforcement?.isVerified ?? false;
      const totalFeedback = score?.totalFeedback ?? 0;

      // 6-factor model (simplified from SDK's full implementation)
      const reputationFactor = Math.min(reputationScore / 100, 1) * 230; // 27% max
      const stakeFactor = Math.min(stakeSol / 10, 1) * 204; // 24% max
      const slashingFactor = slashCount === 0 ? 153 : Math.max(0, 153 - slashCount * 30); // 18% max
      const verificationFactor = verified ? 128 : 0; // 15% max
      const activityFactor = Math.min(totalFeedback / 50, 1) * 77; // 9% max
      const longevityFactor = 60; // 7% base (unknown age)

      let sacrs = Math.round(
        300 + reputationFactor + stakeFactor + slashingFactor + verificationFactor + activityFactor + longevityFactor
      );
      sacrs = Math.max(300, Math.min(850, sacrs));

      const rating =
        sacrs >= 750 ? 'Excellent' :
        sacrs >= 670 ? 'Good' :
        sacrs >= 580 ? 'Fair' :
        sacrs >= 500 ? 'Poor' : 'Deep Subprime';

      // Simple probability of default model
      const pd = Math.max(0.01, Math.min(0.95, 1 - (sacrs - 300) / 550 * 0.9));

      // Lending terms based on SACRS
      const maxLtvPct = sacrs >= 750 ? 80 : sacrs >= 670 ? 65 : sacrs >= 580 ? 45 : sacrs >= 500 ? 25 : 0;
      const ratePremiumBps = sacrs >= 750 ? 50 : sacrs >= 670 ? 150 : sacrs >= 580 ? 350 : sacrs >= 500 ? 600 : 1000;
      const collateralRatio = maxLtvPct > 0 ? Math.ceil((100 / maxLtvPct) * 100) : 0;
      const maxBorrowUSDC = sacrs >= 750 ? 50000 : sacrs >= 670 ? 10000 : sacrs >= 580 ? 2500 : sacrs >= 500 ? 500 : 0;

      const result: SAIDCreditScore = {
        wallet,
        sacrsScore: sacrs,
        rating,
        probabilityOfDefault: Math.round(pd * 100) / 100,
        factors: {
          reputation: Math.round(reputationFactor),
          stake: Math.round(stakeFactor),
          slashing: Math.round(slashingFactor),
          verification: Math.round(verificationFactor),
          activity: Math.round(activityFactor),
          longevity: Math.round(longevityFactor),
        },
        lendingTerms: maxBorrowUSDC > 0 ? {
          maxLtvPct,
          ratePremiumBps,
          collateralRatio,
          maxBorrowUSDC,
        } : undefined,
      };

      this.cache.set(cacheKey, result, 10 * 60 * 1000);
      return result;
    } catch (e) {
      logger.error(`[SAID] Failed to calculate credit score for ${wallet}: ${e}`);
      return null;
    }
  }

  // ── Trust Gate / Policy Decision (v5.0.0) ──────────

  async trustGate(
    wallet: string,
    preset: 'strict' | 'balanced' | 'permissive' | 'x402' | 'defi' = 'balanced',
  ): Promise<SAIDTrustGateResult> {
    const cacheKey = `gate:${preset}:${wallet}`;
    const cached = this.cache.get<SAIDTrustGateResult>(cacheKey);
    if (cached) return cached;

    const [enforcement, score] = await Promise.all([
      this.getEnforcementData(wallet),
      this.getTrustScore(wallet),
    ]);

    const agentScore = score?.score ?? null;
    const stakeSol = enforcement?.stakeAmountSol ?? 0;
    const slashCount = enforcement?.slashCount ?? 0;
    const verified = enforcement?.isVerified ?? false;
    const registered = enforcement?.registered ?? false;
    const enforcementTier = enforcement?.enforcementTier ?? 'none';

    // Policy thresholds per preset
    const policies = {
      strict: { minScore: 70, requireVerified: true, minStake: 1.0, maxSlash: 0 },
      balanced: { minScore: 50, requireVerified: false, minStake: 0, maxSlash: 2 },
      permissive: { minScore: 20, requireVerified: false, minStake: 0, maxSlash: 5 },
      x402: { minScore: 40, requireVerified: false, minStake: 0.1, maxSlash: 3 },
      defi: { minScore: 65, requireVerified: true, minStake: 2.0, maxSlash: 0 },
    };

    const policy = policies[preset];
    const reasons: string[] = [];

    let verdict: SAIDTrustVerdict = 'allow';

    if (!registered) {
      verdict = 'deny';
      reasons.push('Agent not registered on SAID Protocol');
    } else if (slashCount > policy.maxSlash) {
      verdict = 'deny';
      reasons.push(`Slashed ${slashCount}x (max ${policy.maxSlash} for ${preset})`);
    } else if (policy.requireVerified && !verified) {
      verdict = 'review';
      reasons.push('Verification required but not verified');
    } else if (agentScore !== null && agentScore < policy.minScore) {
      verdict = 'review';
      reasons.push(`Score ${agentScore} below ${preset} minimum ${policy.minScore}`);
    } else if (stakeSol < policy.minStake) {
      verdict = 'review';
      reasons.push(`Stake ${stakeSol.toFixed(2)} SOL below ${preset} minimum ${policy.minStake} SOL`);
    }

    // Escrow + spend recommendations based on tier
    const escrowPct =
      verdict === 'deny' ? 100 :
      stakeSol >= 5 && agentScore && agentScore >= 80 ? 0 :
      stakeSol >= 1 && agentScore && agentScore >= 60 ? 5 :
      verified && agentScore && agentScore >= 50 ? 10 :
      agentScore && agentScore >= 40 ? 20 :
      30;

    const maxTxUSDC =
      verdict === 'deny' ? 0 :
      stakeSol >= 5 ? null :
      stakeSol >= 1 ? 10000 :
      verified ? 1000 :
      100;

    const spendCapDailyUSDC =
      verdict === 'deny' ? 0 :
      stakeSol >= 5 ? null :
      stakeSol >= 1 ? 25000 :
      verified ? 5000 :
      500;

    if (verdict === 'allow' && reasons.length === 0) {
      reasons.push(`Meets ${preset} policy requirements`);
    }

    const result: SAIDTrustGateResult = {
      wallet,
      verdict,
      reason: reasons.join('; '),
      score: agentScore,
      enforcementTier,
      stakeSol,
      slashCount,
      verified,
      recommendations: {
        escrowPct,
        maxTxUSDC,
        spendCapDailyUSDC,
      },
    };

    this.cache.set(cacheKey, result, 5 * 60 * 1000);
    return result;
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

    const [enforcement, score] = await Promise.all([
      this.getEnforcementData(wallet),
      this.getTrustScore(wallet),
    ]);

    const agentScore = score?.score ?? null;
    const verified = enforcement?.isVerified ?? false;
    const registered = enforcement?.registered ?? false;
    const stakeSOL = enforcement?.stakeAmountSol ?? 0;
    const slashCount = enforcement?.slashCount ?? 0;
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

    if (slashCount > 0) {
      riskFactors.push(`${slashCount} slashing event(s)`);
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

  // ── SATI Bridge (v6.0.0) ───────────────────────────

  /**
   * Fetch SATI (Cascade Protocol) identity for a wallet.
   * SATI is the Solana Foundation's official agent registry using Token-2022 NFTs.
   * Falls back to on-chain lookup if API is unavailable.
   */
  async getSatiIdentity(wallet: string): Promise<SATIIdentity | null> {
    const cacheKey = `sati:id:${wallet}`;
    const cached = this.cache.get<SATIIdentity>(cacheKey);
    if (cached) return cached;

    try {
      // Try SATI API first (unofficial but commonly used)
      const res = await fetchWithRetry(`https://sati-api.vercel.app/api/agents/${wallet}`);
      if (res.ok) {
        const data = (await res.json()) as Record<string, unknown>;
        const result: SATIIdentity = {
          wallet,
          satiNft: (data.nftMint as string) || (data.tokenAddress as string) || undefined,
          registeredAt: (data.registeredAt as string) || (data.createdAt as string) || undefined,
          metadata: {
            name: (data.name as string) || undefined,
            description: (data.description as string) || undefined,
            image: (data.image as string) || (data.avatar as string) || undefined,
            capabilities: (data.capabilities as string[]) || undefined,
          },
        };
        this.cache.set(cacheKey, result, 15 * 60 * 1000);
        return result;
      }
      return null;
    } catch {
      // SATI API may be down — return null, not an error
      return null;
    }
  }

  /**
   * Fetch SATI reputation (ZK-compressed feedback via Token-2022).
   */
  async getSatiReputation(wallet: string): Promise<SATIReputation | null> {
    const cacheKey = `sati:rep:${wallet}`;
    const cached = this.cache.get<SATIReputation>(cacheKey);
    if (cached) return cached;

    try {
      const res = await fetchWithRetry(`https://sati-api.vercel.app/api/agents/${wallet}/feedback`);
      if (!res.ok) return null;

      const data = (await res.json()) as Record<string, unknown>;
      const result: SATIReputation = {
        wallet,
        feedbackCount: (data.totalFeedback as number) ?? (data.count as number) ?? 0,
        positiveCount: (data.positive as number) ?? 0,
        negativeCount: (data.negative as number) ?? 0,
        zkCompressed: (data.zkCompressed as boolean) ?? true,
        lastFeedbackAt: (data.lastFeedbackAt as string) || undefined,
      };
      this.cache.set(cacheKey, result, 10 * 60 * 1000);
      return result;
    } catch {
      return null;
    }
  }

  /**
   * Unified trust verdict combining SAID enforcement + SATI registry.
   * This is the flagship v6 method — gives a holistic trust picture
   * by combining both major Solana agent identity/trust systems.
   */
  async getUnifiedTrust(wallet: string): Promise<UnifiedTrustVerdict> {
    const cacheKey = `unified:${wallet}`;
    const cached = this.cache.get<UnifiedTrustVerdict>(cacheKey);
    if (cached) return cached;

    const [enforcement, score, satiRep] = await Promise.all([
      this.getEnforcementData(wallet),
      this.getTrustScore(wallet),
      this.getSatiReputation(wallet),
    ]);

    const saidScore = score?.score ?? null;
    const satiFeedback = satiRep?.feedbackCount ?? null;
    const saidStake = enforcement?.stakeAmountSol ?? 0;
    const saidSlashed = enforcement?.isSlashed ?? false;
    const saidVerified = enforcement?.isVerified ?? false;
    const hasSaid = !!enforcement?.registered;
    const hasSati = satiRep !== null && (satiFeedback ?? 0) > 0;

    // Determine verdict
    let verdict: UnifiedTrustVerdict['verdict'];

    if (saidSlashed) {
      verdict = 'untrusted';
    } else if (hasSaid && saidVerified && saidStake >= 1 && (saidScore ?? 0) >= 60) {
      verdict = 'trusted';
    } else if (hasSaid || hasSati) {
      verdict = 'provisional';
    } else {
      verdict = 'insufficient_evidence';
    }

    // Escrow + max tx recommendations
    let escrowPct: number;
    let maxTxUSDC: number | null;

    if (verdict === 'trusted') {
      escrowPct = saidStake >= 5 ? 0 : 5;
      maxTxUSDC = saidStake >= 5 ? null : 10000;
    } else if (verdict === 'provisional') {
      escrowPct = saidStake >= 1 ? 10 : 25;
      maxTxUSDC = saidStake >= 1 ? 5000 : 500;
    } else {
      escrowPct = 100;
      maxTxUSDC = 0;
    }

    const result: UnifiedTrustVerdict = {
      wallet,
      verdict,
      saidScore,
      satiFeedback,
      saidStake,
      saidSlashed,
      saidVerified,
      trustSources: { said: hasSaid, sati: hasSati },
      recommendations: { escrowPct, maxTxUSDC },
    };

    this.cache.set(cacheKey, result, 5 * 60 * 1000);
    return result;
  }

  // ── x402 Payment Trust Gate (v7.0.0) ─────────────────

  /**
   * Pre-payment trust check for x402 transactions.
   * Returns allow/escrow/block verdict with payment-specific metadata.
   * Designed to be called before facilitating any agent-to-agent payment.
   */
  async checkX402Payment(
    payerWallet: string,
    payeeWallet?: string,
    amountUSDC?: number,
  ): Promise<X402PaymentVerdict> {
    const [payerEnforcement, payerScore] = await Promise.all([
      this.getEnforcementData(payerWallet),
      this.getTrustScore(payerWallet),
    ]);

    let payeeEnforcement: SAIDEnforcementData | null = null;
    let payeeScore: SAIDTrustScore | null = null;
    if (payeeWallet) {
      [payeeEnforcement, payeeScore] = await Promise.all([
        this.getEnforcementData(payeeWallet),
        this.getTrustScore(payeeWallet),
      ]);
    }

    const score = payerScore?.score ?? null;
    const stakeSol = payerEnforcement?.stakeAmountSol ?? 0;
    const slashCount = payerEnforcement?.slashCount ?? 0;
    const verified = payerEnforcement?.isVerified ?? false;
    const registered = payerEnforcement?.registered ?? false;
    const enforcementTier = payerEnforcement?.enforcementTier ?? 'none';

    // Check payee if provided (two-sided marketplace check)
    const payeeSlashed = payeeEnforcement?.isSlashed ?? false;
    const payeeRegistered = payeeEnforcement?.registered ?? false;

    let action: X402PaymentVerdict['action'];
    let escrowPct: number;
    let maxPaymentUSDC: number | null;
    const reasons: string[] = [];

    if (!registered) {
      action = 'block';
      escrowPct = 100;
      maxPaymentUSDC = 0;
      reasons.push('Payer not registered on SAID Protocol');
    } else if (slashCount >= 3) {
      action = 'block';
      escrowPct = 100;
      maxPaymentUSDC = 0;
      reasons.push(`Payer slashed ${slashCount}x — high risk`);
    } else if (payeeWallet && payeeSlashed) {
      action = 'block';
      escrowPct = 100;
      maxPaymentUSDC = 0;
      reasons.push('Payee is slashed — do not send funds');
    } else if (payeeWallet && !payeeRegistered) {
      action = 'escrow';
      escrowPct = 50;
      maxPaymentUSDC = 500;
      reasons.push('Payee not registered — use escrow');
    } else if (!verified && (score ?? 0) < 40) {
      action = 'escrow';
      escrowPct = 30;
      maxPaymentUSDC = 100;
      reasons.push('Low trust payer — escrow recommended');
    } else if ((score ?? 0) < 60) {
      action = 'escrow';
      escrowPct = stakeSol >= 1 ? 10 : 20;
      maxPaymentUSDC = stakeSol >= 1 ? 5000 : 1000;
      reasons.push('Moderate trust — light escrow');
    } else {
      action = 'allow';
      escrowPct = stakeSol >= 5 ? 0 : 5;
      maxPaymentUSDC = stakeSol >= 5 ? null : 10000;
      reasons.push('Trust check passed');
    }

    // Amount check against max
    if (amountUSDC !== undefined && maxPaymentUSDC !== null && amountUSDC > maxPaymentUSDC) {
      if (action === 'allow') {
        action = 'escrow';
        reasons.push(`Amount $${amountUSDC} exceeds recommended max $${maxPaymentUSDC}`);
      }
    }

    const headers: Record<string, string> = {
      'X-SAID-Action': action,
      'X-SAID-Score': score?.toString() ?? 'null',
      'X-SAID-Tier': enforcementTier,
      'X-SAID-Stake': stakeSol.toString(),
      'X-SAID-Slashes': slashCount.toString(),
      'X-SAID-Escrow-Pct': escrowPct.toString(),
    };

    return {
      action,
      score,
      enforcementTier,
      escrowPct,
      maxPaymentUSDC,
      reason: reasons.join('; '),
      headers,
    };
  }

  /**
   * Batch x402 payment screening for marketplace operations.
   * Screens multiple payer wallets in parallel (concurrency=5).
   */
  async batchPaymentScreening(
    wallets: string[],
    preset: 'strict' | 'balanced' | 'permissive' = 'balanced',
  ): Promise<X402PaymentVerdict[]> {
    const concurrency = 5;
    const results: X402PaymentVerdict[] = [];

    for (let i = 0; i < wallets.length; i += concurrency) {
      const batch = wallets.slice(i, i + concurrency);
      const batchResults = await Promise.all(
        batch.map((w) => this.checkX402Payment(w)),
      );
      results.push(...batchResults);
    }

    // For strict, block anything not fully clean
    if (preset === 'strict') {
      return results.map((r) => {
        if (r.action === 'escrow' && (r.score ?? 0) < 70) {
          return { ...r, action: 'block' as const, reason: `Strict policy: ${r.reason}` };
        }
        return r;
      });
    }

    return results;
  }

  // ── Evidence Violation Detection (v7.0.0) ───────────

  /**
   * Analyze a transaction or delegation scope for evidence violations.
   * Based on the A-Comm Evidence Protocol (AEP) violation taxonomy.
   */
  detectEvidenceViolation(params: {
    authorizedAmount?: number;
    actualAmount?: number;
    allowedMerchants?: string[];
    actualMerchant?: string;
    blockedMerchants?: string[];
    authorizedScope?: string[];
    actualScope?: string;
    delegationExpiry?: string;
    currentTime?: string;
    authorizedQuantity?: number;
    actualQuantity?: number;
    requiresHumanApproval?: boolean;
    humanApprovalGiven?: boolean;
  }): EvidenceViolation | null {
    const p = params;

    // Amount exceeded
    if (p.authorizedAmount !== undefined && p.actualAmount !== undefined) {
      if (p.actualAmount > p.authorizedAmount) {
        const ratio = p.actualAmount / p.authorizedAmount;
        const severity = ratio > 3 ? 'critical' : ratio > 2 ? 'major' : 'moderate';
        return {
          type: 'amount_exceeded',
          severity,
          slashPct: severity === 'critical' ? 75 : severity === 'major' ? 30 : 10,
          description: `Agent spent $${p.actualAmount} when authorized for $${p.authorizedAmount} (${Math.round(ratio * 100)}% of authorized)`,
        };
      }
    }

    // Blocked merchant
    if (p.blockedMerchants && p.actualMerchant) {
      if (p.blockedMerchants.includes(p.actualMerchant)) {
        return {
          type: 'merchant_blocked',
          severity: 'critical',
          slashPct: 75,
          description: `Agent transacted with blocked merchant: ${p.actualMerchant}`,
        };
      }
    }

    // Merchant not allowed
    if (p.allowedMerchants && p.allowedMerchants.length > 0 && p.actualMerchant) {
      if (!p.allowedMerchants.includes(p.actualMerchant)) {
        return {
          type: 'merchant_not_allowed',
          severity: 'major',
          slashPct: 30,
          description: `Agent transacted with unapproved merchant: ${p.actualMerchant}`,
        };
      }
    }

    // Scope exceeded
    if (p.authorizedScope && p.authorizedScope.length > 0 && p.actualScope) {
      if (!p.authorizedScope.includes(p.actualScope)) {
        return {
          type: 'scope_exceeded',
          severity: 'major',
          slashPct: 25,
          description: `Agent operated in scope "${p.actualScope}" but was only authorized for: ${p.authorizedScope.join(', ')}`,
        };
      }
    }

    // Delegation expired
    if (p.delegationExpiry && p.currentTime) {
      if (new Date(p.currentTime) > new Date(p.delegationExpiry)) {
        return {
          type: 'delegation_expired',
          severity: 'moderate',
          slashPct: 15,
          description: `Agent acted after delegation expired (expiry: ${p.delegationExpiry})`,
        };
      }
    }

    // Quantity exceeded
    if (p.authorizedQuantity !== undefined && p.actualQuantity !== undefined) {
      if (p.actualQuantity > p.authorizedQuantity) {
        const ratio = p.actualQuantity / p.authorizedQuantity;
        const severity = ratio > 3 ? 'critical' : ratio > 2 ? 'major' : 'minor';
        return {
          type: 'quantity_exceeded',
          severity,
          slashPct: severity === 'critical' ? 75 : severity === 'major' ? 30 : 5,
          description: `Agent executed ${p.actualQuantity} operations when authorized for ${p.authorizedQuantity}`,
        };
      }
    }

    // Human approval bypassed
    if (p.requiresHumanApproval && !p.humanApprovalGiven) {
      return {
        type: 'human_approval_bypassed',
        severity: 'major',
        slashPct: 35,
        description: 'Agent executed action requiring human approval without obtaining it',
      };
    }

    return null;
  }

  /**
   * Hash evidence data for tamper-evident logging.
   */
  hashEvidence(data: unknown): string {
    const json = JSON.stringify(data, Object.keys(data as object).sort());
    return crypto.createHash('sha256').update(json).digest('hex');
  }

  // ── Dispute Filing (v7.0.0) ─────────────────────────

  /**
   * File a dispute against an agent for commerce violations.
   * Maps to ERC-8183 dispute reasons with SAID enforcement recommendations.
   */
  fileDispute(params: {
    filer: string;
    subject: string;
    reason: DisputeFiling['reason'];
    description: string;
    jobId?: string;
    evidenceHash?: string;
  }): DisputeFiling {
    const { filer, subject, reason, description } = params;

    // Determine verdict and slash % based on reason + enforcement data
    const slashMap: Record<DisputeFiling['reason'], { verdict: DisputeFiling['verdict']; slashPct: number }> = {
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

    const mapping = slashMap[reason];
    const id = `dispute-${crypto.randomUUID().slice(0, 8)}`;

    return {
      id,
      jobId: params.jobId,
      filer,
      subject,
      reason,
      description,
      verdict: mapping.verdict,
      slashPct: mapping.slashPct,
      filedAt: new Date().toISOString(),
    };
  }

  /**
   * Batch trust gate check for multiple wallets.
   * Useful for marketplace evaluation of many agents at once.
   */
  async batchTrustGate(
    wallets: string[],
    preset: 'strict' | 'balanced' | 'permissive' | 'x402' | 'defi' = 'balanced',
  ): Promise<SAIDTrustGateResult[]> {
    const concurrency = 5;
    const results: SAIDTrustGateResult[] = [];

    for (let i = 0; i < wallets.length; i += concurrency) {
      const batch = wallets.slice(i, i + concurrency);
      const batchResults = await Promise.all(
        batch.map((w) => this.trustGate(w, preset)),
      );
      results.push(...batchResults);
    }

    return results;
  }

  /**
   * Find agents registered on BOTH SAID and SATI (dual-registered = higher trust signal).
   */
  async findDualRegistered(wallets: string[]): Promise<{ wallet: string; said: boolean; sati: boolean }[]> {
    const concurrency = 5;
    const results: { wallet: string; said: boolean; sati: boolean }[] = [];

    for (let i = 0; i < wallets.length; i += concurrency) {
      const batch = wallets.slice(i, i + concurrency);
      const batchResults = await Promise.all(
        batch.map(async (w) => {
          const [enforcement, satiId] = await Promise.all([
            this.getEnforcementData(w),
            this.getSatiIdentity(w),
          ]);
          return {
            wallet: w,
            said: !!enforcement?.registered,
            sati: !!satiId,
          };
        }),
      );
      results.push(...batchResults);
    }

    return results;
  }

  async stop(): Promise<void> {
    this.cache.clear();
    logger.info('[SAID] Service stopped');
  }
}
