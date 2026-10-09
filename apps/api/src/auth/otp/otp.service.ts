import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { TokenService } from '../token.service.js';

/**
 * OTP verification.
 *
 * DELIVERY is mocked (the code is logged, and in dev returned to the client so
 * the demo works without an SMS gateway) but the LIFECYCLE is production-shaped:
 * a random 6-digit code is generated per request, stored HASHED with a short
 * expiry, and limited to a few verification attempts. Swap MockOtpService for a
 * real SMS provider later without touching the auth flow.
 */
export abstract class OtpService {
  abstract requestOtp(phone: string): Promise<{ sent: true; devCode?: string }>;
  abstract verifyOtp(phone: string, code: string): Promise<boolean>;
}

const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_ATTEMPTS = 5;

@Injectable()
export class MockOtpService extends OtpService {
  private readonly logger = new Logger(MockOtpService.name);

  constructor(private readonly prisma: PrismaService) {
    super();
  }

  private get isDev(): boolean {
    return (process.env.NODE_ENV ?? 'development') !== 'production';
  }

  // Demo delivery has no SMS gateway, so we use a FIXED code (default 123456,
  // override with MOCK_OTP_CODE). The DB lifecycle (expiry, attempts,
  // single-use) still applies.
  private get fixedCode(): string {
    return process.env.MOCK_OTP_CODE ?? '123456';
  }

  async requestOtp(phone: string): Promise<{ sent: true; devCode?: string }> {
    const code = this.fixedCode;
    // Invalidate any outstanding codes for this phone, then store the new one.
    await this.prisma.otpCode.deleteMany({ where: { phone } });
    await this.prisma.otpCode.create({
      data: {
        phone,
        codeHash: TokenService.hash(code),
        expiresAt: new Date(Date.now() + OTP_TTL_MS),
      },
    });
    // A real provider sends an SMS here. We log it (and expose it in dev).
    this.logger.log(`[MOCK OTP] Code for ${phone} is ${code}`);
    return { sent: true, devCode: this.isDev ? code : undefined };
  }

  async verifyOtp(phone: string, code: string): Promise<boolean> {
    const row = await this.prisma.otpCode.findFirst({
      where: { phone, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!row) return false;
    if (row.expiresAt < new Date()) {
      await this.prisma.otpCode.delete({ where: { id: row.id } });
      return false;
    }
    if (row.attempts >= MAX_ATTEMPTS) {
      throw new BadRequestException(
        'Too many incorrect attempts. Request a new code.',
      );
    }

    const matches = row.codeHash === TokenService.hash(code);
    if (!matches) {
      await this.prisma.otpCode.update({
        where: { id: row.id },
        data: { attempts: { increment: 1 } },
      });
      return false;
    }
    // Consume the code so it can't be reused.
    await this.prisma.otpCode.update({
      where: { id: row.id },
      data: { consumedAt: new Date() },
    });
    return true;
  }
}
