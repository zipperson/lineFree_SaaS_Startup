import { Injectable, Logger } from '@nestjs/common';

/**
 * Transactional email abstraction.
 *
 * The MVP uses a MOCKED implementation that logs the message (and, in dev,
 * returns the link so the client/tests can proceed without a real inbox). Swap
 * in a real provider (Resend, SendGrid, SES, SMTP) later by binding a different
 * implementation in AuthModule — the auth flow doesn't change.
 */
export interface SentMail {
  to: string;
  subject: string;
  /** Dev-only convenience: the actionable link embedded in the email body. */
  devLink?: string;
}

export abstract class MailService {
  abstract sendEmailVerification(to: string, link: string): Promise<SentMail>;
  abstract sendPasswordReset(to: string, link: string): Promise<SentMail>;
}

@Injectable()
export class MockMailService extends MailService {
  private readonly logger = new Logger(MockMailService.name);

  // In production we never leak the link in the API response. In dev it's
  // convenient (and there's no real mailbox), so we expose it then only.
  private get isDev(): boolean {
    return (process.env.NODE_ENV ?? 'development') !== 'production';
  }

  async sendEmailVerification(to: string, link: string): Promise<SentMail> {
    this.logger.log(`[MOCK MAIL] Verify email for ${to}: ${link}`);
    return { to, subject: 'Verify your LineFree email', devLink: this.isDev ? link : undefined };
  }

  async sendPasswordReset(to: string, link: string): Promise<SentMail> {
    this.logger.log(`[MOCK MAIL] Password reset for ${to}: ${link}`);
    return { to, subject: 'Reset your LineFree password', devLink: this.isDev ? link : undefined };
  }
}
