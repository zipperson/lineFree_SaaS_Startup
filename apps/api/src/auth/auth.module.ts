import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { TokenService } from './token.service.js';
import { MockOtpService, OtpService } from './otp/otp.service.js';
import { MailService, MockMailService } from './mail/mail.service.js';
import { JwtStrategy } from './strategies/jwt.strategy.js';
import { RolesGuard } from './guards/roles.guard.js';

@Global()
@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    // Access-token lifetime is set per-sign in TokenService; this is a
    // fallback default.
    JwtModule.register({
      secret: process.env.JWT_SECRET ?? 'dev-secret-change-me',
      signOptions: {
        expiresIn: (process.env.ACCESS_TOKEN_TTL ?? '15m') as unknown as number,
      },
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    TokenService,
    JwtStrategy,
    RolesGuard,
    // Bind the abstract services to their mocked implementations.
    { provide: OtpService, useClass: MockOtpService },
    { provide: MailService, useClass: MockMailService },
  ],
  exports: [AuthService, TokenService, RolesGuard, JwtModule, PassportModule],
})
export class AuthModule {}
