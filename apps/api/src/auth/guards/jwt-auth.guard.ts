import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/** Requires a valid JWT. Attaches the decoded payload to req.user. */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {}
