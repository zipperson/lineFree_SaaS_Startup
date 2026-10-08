import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { AuthUser, JwtPayload } from '../auth.types.js';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor() {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_SECRET ?? 'dev-secret-change-me',
    });
  }

  // Passport puts the return value on req.user.
  validate(payload: JwtPayload & { tokenKind?: string }): AuthUser {
    if (!payload?.sub || !payload?.type) {
      throw new UnauthorizedException('Invalid token payload');
    }
    // Only access tokens are accepted on protected routes. (Refresh is a
    // random opaque token, never a JWT, so this mainly guards future changes.)
    if (payload.tokenKind && payload.tokenKind !== 'access') {
      throw new UnauthorizedException('Wrong token type');
    }
    return payload;
  }
}
