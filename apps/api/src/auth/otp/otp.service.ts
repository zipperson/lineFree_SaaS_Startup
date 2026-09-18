import { Injectable, Logger } from '@nestjs/common';

/**
 * OTP verification abstraction.
 *
 * MVP uses a MOCKED implementation that accepts a single fixed code (MOCK_OTP_CODE,
 * default "123456") for any phone number. A real PH SMS provider (Semaphore, Movider,
 * Twilio, etc.) can be dropped in later by replacing this provider without touching
 * the auth flow.
 */
export abstract class OtpService {
  /** Trigger sending an OTP to the given phone. Mock impl just logs it. */
  abstract requestOtp(phone: string): Promise<void>;
  /** Verify a code for a phone. Returns true when valid. */
  abstract verifyOtp(phone: string, code: string): Promise<boolean>;
}

@Injectable()
export class MockOtpService extends OtpService {
  private readonly logger = new Logger(MockOtpService.name);

  private get fixedCode(): string {
    return process.env.MOCK_OTP_CODE ?? '123456';
  }

  async requestOtp(phone: string): Promise<void> {
    // In the real provider this would send an SMS. For the demo we log it.
    this.logger.log(
      `[MOCK OTP] Code for ${phone} is ${this.fixedCode} (accepts fixed code).`,
    );
  }

  async verifyOtp(_phone: string, code: string): Promise<boolean> {
    return code === this.fixedCode;
  }
}
