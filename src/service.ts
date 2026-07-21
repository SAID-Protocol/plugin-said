import { Service, logger, type IAgentRuntime } from '@elizaos/core';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

const SAID_API = process.env.SAID_API_URL || 'https://api.saidprotocol.com';
const SAID_WEB = process.env.SAID_WEB_URL || 'https://saidprotocol.com';
const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1000;

// ── Helpers ────────────────────────────────────────────

function b58encode(buf: Buffer): string {
  let count = 0;
  for (const byte of buf) { if (byte !== 0) break; count++; }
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
  return new Promise(resolve => setTimeout(resolve, ms));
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

// ── Service ────────────────────────────────────────────

export class SAIDService extends Service {
  static serviceType = 'said_identity';
  capabilityDescription =
    'On-chain Solana identity, trust scoring, verification, and staking via SAID Protocol';

  private identity: SAIDIdentity | null = null;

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
        JSON.stringify({ publicKey: wallet, secretKey, createdAt: new Date().toISOString() }, null, 2),
        { mode: 0o600 },
      );
      logger.info(`[SAID] Generated new identity: ${wallet}`);
    }

    // Register with SAID Protocol (with retries)
    let registered = false;
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        const res = await fetch(`${SAID_API}/api/register/pending`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            wallet,
            name: runtime.character?.name || runtime.agentId,
            description: runtime.character?.bio
              ? (Array.isArray(runtime.character.bio) ? runtime.character.bio[0] : runtime.character.bio)
              : 'ElizaOS agent',
            capabilities: ['conversation', 'autonomous-tasks', 'elizaos'],
            source: 'elizaos-plugin',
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
          await sleep(RETRY_DELAY_MS * attempt);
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

  // ── Trust Score ────────────────────────────────────

  async getTrustScore(wallet: string): Promise<SAIDTrustScore | null> {
    try {
      const res = await fetch(`${SAID_API}/api/score/${wallet}`);
      if (!res.ok) {
        if (res.status === 404) return null;
        throw new Error(`API returned ${res.status}`);
      }
      const data = (await res.json()) as Record<string, unknown>;
      return {
        wallet,
        score: (data.score as number) ?? (data.trustScore as number) ?? 0,
        totalFeedback: (data.totalFeedback as number) ?? (data.feedbackCount as number) ?? 0,
        positiveFeedback: (data.positiveFeedback as number) ?? 0,
        negativeFeedback: (data.negativeFeedback as number) ?? 0,
        rank: data.rank as string | undefined,
      };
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
      const res = await fetch(`${SAID_API}/api/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: fromWallet,
          to: targetWallet,
          rating,
          comment: comment || '',
          source: 'elizaos-plugin',
        }),
      });
      return res.ok;
    } catch (e) {
      logger.error(`[SAID] Failed to submit feedback: ${e}`);
      return false;
    }
  }

  // ── Verification Status ────────────────────────────

  async getVerificationStatus(wallet: string): Promise<SAIDVerificationStatus> {
    try {
      const res = await fetch(`${SAID_API}/api/verify/${wallet}`);
      if (!res.ok) {
        return { wallet, isVerified: false };
      }
      const data = (await res.json()) as Record<string, unknown>;
      return {
        wallet,
        isVerified: (data.isVerified as boolean) ?? (data.verified as boolean) ?? false,
        verifiedAt: data.verifiedAt as string | undefined,
        passportToken: data.passportToken as string | undefined,
      };
    } catch (e) {
      logger.error(`[SAID] Failed to fetch verification for ${wallet}: ${e}`);
      return { wallet, isVerified: false };
    }
  }

  // ── Staking Info ───────────────────────────────────

  async getStakingInfo(wallet: string): Promise<SAIDStakingInfo> {
    try {
      const res = await fetch(`${SAID_API}/api/staking/${wallet}`);
      if (!res.ok) {
        return { wallet, isStaked: false };
      }
      const data = (await res.json()) as Record<string, unknown>;
      return {
        wallet,
        isStaked: (data.isStaked as boolean) ?? (data.staked as boolean) ?? false,
        stakeAmount: data.stakeAmount as number | undefined,
        status: data.status as string | undefined,
        slashedCount: data.slashedCount as number | undefined,
      };
    } catch (e) {
      logger.error(`[SAID] Failed to fetch staking info for ${wallet}: ${e}`);
      return { wallet, isStaked: false };
    }
  }

  // ── Leaderboard ────────────────────────────────────

  async getLeaderboard(limit: number = 10): Promise<Array<{ wallet: string; score: number; feedback: number }>> {
    try {
      const res = await fetch(`${SAID_API}/api/leaderboard?limit=${limit}`);
      if (!res.ok) return [];
      const data = (await res.json()) as Array<Record<string, unknown>>;
      return data.map((item) => ({
        wallet: (item.wallet as string) || (item.address as string) || '',
        score: (item.score as number) ?? (item.trustScore as number) ?? 0,
        feedback: (item.totalFeedback as number) ?? (item.feedbackCount as number) ?? 0,
      }));
    } catch (e) {
      logger.error(`[SAID] Failed to fetch leaderboard: ${e}`);
      return [];
    }
  }

  async stop(): Promise<void> {
    logger.info('[SAID] Service stopped');
  }
}
