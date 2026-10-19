import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  CustomerJwtPayload,
  StaffJwtPayload,
} from './auth.types.js';

// Read an env var but fall back when it's missing OR blank. `??` alone doesn't
// catch an empty string, and an empty `ACCESS_TOKEN_TTL` crashes jsonwebtoken
// ("expiresIn" should be a number or timespan) — so we treat ""/whitespace as
// unset. A non-finite/non-positive numeric env likewise falls back.
function envStr(name: string, fallback: string): string {
  const v = process.env[name];
  return v !== undefined && v.trim() !== '' ? v.trim() : fallback;
}
function envNum(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Access token lifetime (short-lived; refreshed via the refresh token). */
const ACCESS_TTL: string = envStr('ACCESS_TOKEN_TTL', '15m');
/** Access TTL expressed in seconds, for the client `expiresIn` hint. */
const ACCESS_TTL_SECONDS = envNum('ACCESS_TOKEN_TTL_SECONDS', 900);
/** Refresh token lifetime in days. */
const REFRESH_TTL_DAYS = envNum('REFRESH_TOKEN_TTL_DAYS', 30);

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  /** Seconds until the access token expires (hint for clients). */
  expiresIn: number;
}

@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  // High-entropy opaque tokens are stored only as a SHA-256 hash. (bcrypt is
  // for low-entropy human passwords; these are 256-bit random so a fast hash
  // is appropriate and lets us look them up by hash.)
  static hash(raw: string): string {
    return createHash('sha256').update(raw).digest('hex');
  }

  private static randomToken(): string {
    return randomBytes(32).toString('hex');
  }

  /** A 6-digit numeric OTP as a zero-padded string. */
  static randomOtp(): string {
    return randomInt(0, 1_000_000).toString().padStart(6, '0');
  }

  private signAccess(
    payload: StaffJwtPayload | CustomerJwtPayload,
  ): Promise<string> {
    return this.jwt.signAsync(
      { ...payload, tokenKind: 'access' } as object,
      // @nestjs/jwt types expiresIn as ms.StringValue | number; a plain env
      // string is fine at runtime, so we widen it here.
      { expiresIn: ACCESS_TTL as unknown as number },
    );
  }

  /** Issue a fresh access+refresh pair and persist the (hashed) refresh. */
  async issuePair(
    payload: StaffJwtPayload | CustomerJwtPayload,
  ): Promise<TokenPair> {
    const accessToken = await this.signAccess(payload);
    const raw = TokenService.randomToken();
    const expiresAt = new Date(
      Date.now() + REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000,
    );
    await this.prisma.refreshToken.create({
      data: {
        tokenHash: TokenService.hash(raw),
        accountType: payload.type,
        subjectId: payload.sub,
        expiresAt,
      },
    });
    return {
      accessToken,
      refreshToken: raw,
      expiresIn: ACCESS_TTL_SECONDS,
    };
  }

  /**
   * Rotate a refresh token: validate it, revoke the old row, and issue a new
   * pair. Rebuilds the access payload from the live account so role/branch
   * changes take effect on refresh.
   */
  async rotate(rawRefresh: string): Promise<TokenPair> {
    const tokenHash = TokenService.hash(rawRefresh);
    const row = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
    });
    if (!row || row.revokedAt || row.expiresAt < new Date()) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const payload = await this.payloadForSubject(
      row.accountType,
      row.subjectId,
    );
    if (!payload) {
      throw new UnauthorizedException('Account no longer exists');
    }

    // Revoke the used token (rotation) then issue a new pair.
    await this.prisma.refreshToken.update({
      where: { id: row.id },
      data: { revokedAt: new Date() },
    });
    return this.issuePair(payload);
  }

  /** Revoke a single refresh token (logout of one session). */
  async revoke(rawRefresh: string): Promise<void> {
    const tokenHash = TokenService.hash(rawRefresh);
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Revoke every active refresh token for an account (logout everywhere). */
  async revokeAllForSubject(subjectId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { subjectId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async payloadForSubject(
    accountType: string,
    subjectId: string,
  ): Promise<StaffJwtPayload | CustomerJwtPayload | null> {
    if (accountType === 'staff') {
      const staff = await this.prisma.staff.findUnique({
        where: { id: subjectId },
      });
      if (!staff) return null;
      return {
        sub: staff.id,
        type: 'staff',
        businessId: staff.businessId,
        role: staff.role,
        email: staff.email,
      };
    }
    const customer = await this.prisma.customer.findUnique({
      where: { id: subjectId },
    });
    if (!customer) return null;
    return { sub: customer.id, type: 'customer', phone: customer.phone };
  }
}
