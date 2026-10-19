import { Body, Controller, Get, Ip, Post, UseGuards } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { CurrentUser } from './decorators/current-user.decorator.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import {
  BusinessSignupDto,
  LogoutDto,
  RefreshDto,
  RequestOtpDto,
  RequestPasswordResetDto,
  ResetPasswordDto,
  StaffLoginDto,
  VerifyEmailDto,
  VerifyOtpDto,
} from './dto/auth.dto.js';
import type { AuthUser } from './auth.types.js';
import { isStaff } from './auth.types.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  // ----- Business -----------------------------------------------------------

  // Self-service business signup: creates a Business + OWNER + Main Branch.
  @Post('business/signup')
  businessSignup(@Body() dto: BusinessSignupDto) {
    return this.auth.businessSignup(dto);
  }

  // Business owner/staff login.
  @Post('staff/login')
  staffLogin(@Body() dto: StaffLoginDto) {
    return this.auth.staffLogin(dto.email, dto.password);
  }

  // Email verification (link opened from the mock email).
  @Post('verify-email')
  verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.auth.verifyEmail(dto.token);
  }

  // Resend the verification email to the signed-in staff account.
  @UseGuards(JwtAuthGuard)
  @Post('resend-verification')
  resendVerification(@CurrentUser() user: AuthUser) {
    if (!isStaff(user)) return null;
    return this.auth.resendVerification(user.sub);
  }

  // Password reset request (always 200 so emails aren't enumerable).
  @Post('password/request-reset')
  requestPasswordReset(@Body() dto: RequestPasswordResetDto) {
    return this.auth.requestPasswordReset(dto.email);
  }

  // Password reset confirm.
  @Post('password/reset')
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.auth.resetPassword(dto.token, dto.password);
  }

  // ----- Customer -----------------------------------------------------------

  @Post('customer/request-otp')
  requestOtp(@Body() dto: RequestOtpDto, @Ip() ip: string) {
    return this.auth.requestOtp(dto.phone, ip);
  }

  @Post('customer/verify-otp')
  verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.auth.verifyOtp(dto.phone, dto.code, dto.name);
  }

  // ----- Sessions -----------------------------------------------------------

  // Exchange a refresh token for a fresh access+refresh pair (rotation).
  @Post('refresh')
  refresh(@Body() dto: RefreshDto) {
    return this.auth.refresh(dto.refreshToken);
  }

  // Revoke a refresh token (logout of this session).
  @Post('logout')
  logout(@Body() dto: LogoutDto) {
    return this.auth.logout(dto.refreshToken);
  }

  // Any authenticated account: returns the decoded token payload.
  @UseGuards(JwtAuthGuard)
  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return user;
  }
}
