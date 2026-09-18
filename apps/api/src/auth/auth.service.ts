import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service.js';
import { OtpService } from './otp/otp.service.js';
import type {
  CustomerJwtPayload,
  StaffJwtPayload,
} from './auth.types.js';

export interface AuthResult {
  accessToken: string;
  account: {
    id: string;
    type: 'staff' | 'customer';
    name: string | null;
    role?: string;
    businessId?: string;
    email?: string;
    phone?: string;
  };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly otp: OtpService,
  ) {}

  // --- Business staff (owner/staff) email + password -----------------------
  async staffLogin(email: string, password: string): Promise<AuthResult> {
    const staff = await this.prisma.staff.findUnique({ where: { email } });
    if (!staff) {
      throw new UnauthorizedException('Invalid email or password');
    }
    const ok = await bcrypt.compare(password, staff.passwordHash);
    if (!ok) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const payload: StaffJwtPayload = {
      sub: staff.id,
      type: 'staff',
      businessId: staff.businessId,
      role: staff.role,
      email: staff.email,
    };
    return {
      accessToken: await this.jwt.signAsync(payload),
      account: {
        id: staff.id,
        type: 'staff',
        name: staff.name,
        role: staff.role,
        businessId: staff.businessId,
        email: staff.email,
      },
    };
  }

  // --- Customer phone + mocked OTP -----------------------------------------
  async requestOtp(phone: string): Promise<{ sent: true }> {
    await this.otp.requestOtp(phone);
    return { sent: true };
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

    // Find-or-create the customer (first verify = signup).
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
    return {
      accessToken: await this.jwt.signAsync(payload),
      account: {
        id: customer.id,
        type: 'customer',
        name: customer.name,
        phone: customer.phone,
      },
    };
  }
}
