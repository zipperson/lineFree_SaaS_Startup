import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service.js';
import { OtpService } from './otp/otp.service.js';
import { MailService } from './mail/mail.service.js';
import { TokenService, type TokenPair } from './token.service.js';
import { allocateUniqueSlug } from '../common/slug.js';
import type {
  CustomerJwtPayload,
  StaffJwtPayload,
} from './auth.types.js';

export interface AccountSummary {
  id: string;
  type: 'staff' | 'customer';
  name: string | null;
  role?: string;
  businessId?: string;
  email?: string;
  phone?: string;
  emailVerified?: boolean;
}

export interface AuthResult extends TokenPair {
  account: AccountSummary;
}

/** Minimum acceptable password: 8+ chars with letters and numbers. */
function assertStrongPassword(password: string): void {
  if (
    password.length < 8 ||
    !/[A-Za-z]/.test(password) ||
    !/[0-9]/.test(password)
  ) {
    throw new BadRequestException(
      'Password must be at least 8 characters and include a letter and a number.',
    );
  }
}

const APP_URL = process.env.APP_URL ?? 'http://localhost:3000';
const VERIFY_TTL_MS = 24 * 60 * 60 * 1000; // 24h
const RESET_TTL_MS = 60 * 60 * 1000; // 1h

// --- OTP request rate limiting (anti-abuse + SMS-cost protection) ----------
// Three dimensions, all tunable via env (0 disables that dimension):
//   - a minimum COOLDOWN between consecutive requests for the same phone
//     (default 100s), so codes can't be rapid-fired;
//   - a MAX number of requests per phone within a rolling window (default 3);
//   - a coarser per-IP cap to blunt bulk abuse from one source.
function otpEnvInt(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}
const OTP_COOLDOWN_SECONDS = otpEnvInt('OTP_REQUEST_COOLDOWN_SECONDS', 100);
const OTP_MAX_PER_PHONE_PER_HOUR = otpEnvInt('OTP_REQUEST_MAX_PER_HOUR', 3);
const OTP_MAX_PER_IP_PER_HOUR = otpEnvInt('OTP_REQUEST_MAX_PER_IP_PER_HOUR', 20);
const OTP_WINDOW_MS = 60 * 60 * 1000; // 1 hour

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly otp: OtpService,
    private readonly mail: MailService,
  ) {}

  private staffPayload(staff: {
    id: string;
    businessId: string;
    role: string;
    email: string;
  }): StaffJwtPayload {
    return {
      sub: staff.id,
      type: 'staff',
      businessId: staff.businessId,
      role: staff.role as StaffJwtPayload['role'],
      email: staff.email,
    };
  }

  // ===== Business signup =====================================================
  async businessSignup(input: {
    businessName: string;
    ownerName: string;
    email: string;
    password: string;
  }): Promise<AuthResult> {
    const email = input.email.trim().toLowerCase();
    assertStrongPassword(input.password);

    const existing = await this.prisma.staff.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('An account with that email already exists.');
    }

    const passwordHash = await bcrypt.hash(input.password, 10);

    // Create the brand, its primary branch, and the owner account together.
    const { staff } = await this.prisma.$transaction(async (tx) => {
      const businessName = input.businessName.trim();
      // Allocate a frozen, URL-safe public slug (checked against the tx so
      // concurrent signups don't collide; the @unique constraint is the final
      // backstop). Never regenerated on later renames.
      const slug = await allocateUniqueSlug(
        businessName,
        async (candidate) =>
          (await tx.business.count({ where: { slug: candidate } })) > 0,
      );
      const business = await tx.business.create({
        data: { name: businessName, slug },
      });
      await tx.branch.create({
        data: {
          name: 'Main Branch',
          isPrimary: true,
          businessId: business.id,
        },
      });
      const staff = await tx.staff.create({
        data: {
          email,
          passwordHash,
          name: input.ownerName.trim(),
          role: 'OWNER',
          businessId: business.id,
        },
      });
      return { staff };
    });

    await this.sendVerificationEmail(staff.id, staff.email);

    const pair = await this.tokens.issuePair(this.staffPayload(staff));
    return {
      ...pair,
      account: {
        id: staff.id,
        type: 'staff',
        name: staff.name,
        role: staff.role,
        businessId: staff.businessId,
        email: staff.email,
        emailVerified: staff.emailVerified,
      },
    };
  }

  // ===== Business staff login ===============================================
  async staffLogin(email: string, password: string): Promise<AuthResult> {
    const staff = await this.prisma.staff.findUnique({
      where: { email: email.trim().toLowerCase() },
    });
    if (!staff) throw new UnauthorizedException('Invalid email or password');
    const ok = await bcrypt.compare(password, staff.passwordHash);
    if (!ok) throw new UnauthorizedException('Invalid email or password');

    const pair = await this.tokens.issuePair(this.staffPayload(staff));
    return {
      ...pair,
      account: {
        id: staff.id,
        type: 'staff',
        name: staff.name,
        role: staff.role,
        businessId: staff.businessId,
        email: staff.email,
        emailVerified: staff.emailVerified,
      },
    };
  }

  // ===== Email verification =================================================
  private async sendVerificationEmail(staffId: string, email: string) {
    const raw = `${staffId}.${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
    await this.prisma.emailVerificationToken.create({
      data: {
        tokenHash: TokenService.hash(raw),
        staffId,
        expiresAt: new Date(Date.now() + VERIFY_TTL_MS),
      },
    });
    const link = `${APP_URL}/verify-email?token=${raw}`;
    return this.mail.sendEmailVerification(email, link);
  }

  async resendVerification(staffId: string): Promise<{ sent: true; devLink?: string }> {
    const staff = await this.prisma.staff.findUnique({
      where: { id: staffId },
    });
    if (!staff) throw new UnauthorizedException('Unknown account');
    if (staff.emailVerified) {
      throw new BadRequestException('Email is already verified.');
    }
    const sent = await this.sendVerificationEmail(staff.id, staff.email);
    return { sent: true, devLink: sent.devLink };
  }

  async verifyEmail(rawToken: string): Promise<{ verified: true }> {
    const row = await this.prisma.emailVerificationToken.findUnique({
      where: { tokenHash: TokenService.hash(rawToken) },
    });
    if (!row || row.usedAt || row.expiresAt < new Date()) {
      throw new BadRequestException('Invalid or expired verification link.');
    }
    await this.prisma.$transaction([
      this.prisma.staff.update({
        where: { id: row.staffId },
        data: { emailVerified: true },
      }),
      this.prisma.emailVerificationToken.update({
        where: { id: row.id },
        data: { usedAt: new Date() },
      }),
    ]);
    return { verified: true };
  }

  // ===== Password reset =====================================================
  async requestPasswordReset(
    email: string,
  ): Promise<{ sent: true; devLink?: string }> {
    const staff = await this.prisma.staff.findUnique({
      where: { email: email.trim().toLowerCase() },
    });
    // Always report success so we don't reveal which emails exist.
    if (!staff) return { sent: true };

    const raw = `${staff.id}.${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
    await this.prisma.passwordResetToken.create({
      data: {
        tokenHash: TokenService.hash(raw),
        staffId: staff.id,
        expiresAt: new Date(Date.now() + RESET_TTL_MS),
      },
    });
    const link = `${APP_URL}/reset-password?token=${raw}`;
    const sent = await this.mail.sendPasswordReset(staff.email, link);
    return { sent: true, devLink: sent.devLink };
  }

  async resetPassword(
    rawToken: string,
    newPassword: string,
  ): Promise<{ reset: true }> {
    assertStrongPassword(newPassword);
    const row = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash: TokenService.hash(rawToken) },
    });
    if (!row || row.usedAt || row.expiresAt < new Date()) {
      throw new BadRequestException('Invalid or expired reset link.');
    }
    const passwordHash = await bcrypt.hash(newPassword, 10);
    await this.prisma.$transaction([
      this.prisma.staff.update({
        where: { id: row.staffId },
        data: { passwordHash },
      }),
      this.prisma.passwordResetToken.update({
        where: { id: row.id },
        data: { usedAt: new Date() },
      }),
    ]);
    // Resetting the password logs out every existing session.
    await this.tokens.revokeAllForSubject(row.staffId);
    return { reset: true };
  }

  // ===== Customer phone + OTP ===============================================
  async requestOtp(
    phone: string,
    ip?: string,
  ): Promise<{ sent: true; devCode?: string }> {
    await this.enforceOtpRateLimit(phone.trim(), ip);
    return this.otp.requestOtp(phone);
  }

  // Throttle request-otp per phone and per IP within a rolling window, backed
  // by the OtpRequestLog table (OtpCode is wiped per request and can't measure
  // frequency). Logs this request, prunes old rows, then counts. Throws 429 on
  // breach so a caller can't fire unlimited (SMS-costing) requests.
  private async enforceOtpRateLimit(phone: string, ip?: string): Promise<void> {
    const since = new Date(Date.now() - OTP_WINDOW_MS);

    // Cooldown: enforce a minimum gap since this phone's last request so codes
    // can't be rapid-fired (also curbs SMS cost once real delivery is on).
    if (OTP_COOLDOWN_SECONDS > 0) {
      const last = await this.prisma.otpRequestLog.findFirst({
        where: { phone },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      });
      if (last) {
        const elapsedMs = Date.now() - last.createdAt.getTime();
        const remainingS = Math.ceil(
          (OTP_COOLDOWN_SECONDS * 1000 - elapsedMs) / 1000,
        );
        if (remainingS > 0) {
          throw new HttpException(
            `Please wait ${remainingS} second(s) before requesting another code.`,
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
      }
    }

    if (OTP_MAX_PER_PHONE_PER_HOUR > 0) {
      const perPhone = await this.prisma.otpRequestLog.count({
        where: { phone, createdAt: { gte: since } },
      });
      if (perPhone >= OTP_MAX_PER_PHONE_PER_HOUR) {
        throw new HttpException(
          'Too many code requests for this number. Please try again later.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    if (ip && OTP_MAX_PER_IP_PER_HOUR > 0) {
      const perIp = await this.prisma.otpRequestLog.count({
        where: { ip, createdAt: { gte: since } },
      });
      if (perIp >= OTP_MAX_PER_IP_PER_HOUR) {
        throw new HttpException(
          'Too many code requests from this device. Please try again later.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    // Record this request, then opportunistically prune rows older than the
    // window so the table stays small (best-effort; ignore failures).
    await this.prisma.otpRequestLog.create({ data: { phone, ip: ip ?? null } });
    void this.prisma.otpRequestLog
      .deleteMany({ where: { createdAt: { lt: since } } })
      .catch(() => undefined);
  }

  async verifyOtp(
    phone: string,
    code: string,
    name?: string,
  ): Promise<AuthResult> {
    const valid = await this.otp.verifyOtp(phone, code);
    if (!valid) {
      throw new UnauthorizedException('Invalid or expired code');
    }

    const customer = await this.prisma.customer.upsert({
      where: { phone },
      update: name ? { name } : {},
      create: { phone, name: name ?? null },
    });

    const payload: CustomerJwtPayload = {
      sub: customer.id,
      type: 'customer',
      phone: customer.phone,
    };
    const pair = await this.tokens.issuePair(payload);
    return {
      ...pair,
      account: {
        id: customer.id,
        type: 'customer',
        name: customer.name,
        phone: customer.phone,
      },
    };
  }

  // ===== Sessions ===========================================================
  async refresh(refreshToken: string): Promise<TokenPair> {
    return this.tokens.rotate(refreshToken);
  }

  async logout(refreshToken: string): Promise<{ ok: true }> {
    await this.tokens.revoke(refreshToken);
    return { ok: true };
  }
}
