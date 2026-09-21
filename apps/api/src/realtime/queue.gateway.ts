import { Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { PrismaService } from '../prisma/prisma.service.js';
import { TicketStatus } from '../generated/prisma/enums.js';
import { QUEUE_UPDATED, type QueueUpdatedEvent } from './queue-events.js';
import type { JwtPayload } from '../auth/auth.types.js';

function room(queueId: string): string {
  return `queue:${queueId}`;
}

@WebSocketGateway({
  cors: { origin: true, credentials: true },
})
export class QueueGateway implements OnGatewayConnection {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(QueueGateway.name);

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  // Authenticate the socket on connect. Reject if the token is missing/invalid.
  handleConnection(client: Socket): void {
    const token =
      (client.handshake.auth?.token as string | undefined) ??
      (client.handshake.query?.token as string | undefined);
    if (!token) {
      this.logger.warn('Socket rejected: no token');
      client.emit('unauthorized', { message: 'Missing token' });
      client.disconnect(true);
      return;
    }
    try {
      const payload = this.jwt.verify<JwtPayload>(token);
      // Stash identity on the socket for later authorization if needed.
      (client.data as { user?: JwtPayload }).user = payload;
    } catch {
      this.logger.warn('Socket rejected: invalid token');
      client.emit('unauthorized', { message: 'Invalid token' });
      client.disconnect(true);
    }
  }

  @SubscribeMessage('subscribeQueue')
  async subscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { queueId: string },
  ) {
    if (!body?.queueId) return { ok: false, error: 'queueId required' };
    await client.join(room(body.queueId));
    // Send an immediate snapshot to the newly subscribed client.
    const state = await this.getQueueState(body.queueId);
    client.emit('queueState', state);
    return { ok: true };
  }

  @SubscribeMessage('unsubscribeQueue')
  async unsubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { queueId: string },
  ) {
    if (body?.queueId) await client.leave(room(body.queueId));
    return { ok: true };
  }

  // React to queue mutations emitted by QueueService.
  @OnEvent(QUEUE_UPDATED)
  async onQueueUpdated(event: QueueUpdatedEvent): Promise<void> {
    const state = await this.getQueueState(event.queueId);
    this.server.to(room(event.queueId)).emit('queueState', state);
  }

  /** Fetch a compact live view of a queue for broadcasting. */
  private async getQueueState(queueId: string) {
    const tickets = await this.prisma.ticket.findMany({
      where: {
        queueId,
        status: {
          in: [
            TicketStatus.WAITING,
            TicketStatus.CALLED,
            TicketStatus.SERVING,
          ],
        },
      },
      orderBy: [{ status: 'asc' }, { position: 'asc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        number: true,
        position: true,
        status: true,
        customerId: true,
      },
    });
    const waiting = tickets.filter((t) => t.status === TicketStatus.WAITING);
    return {
      queueId,
      waitingCount: waiting.length,
      tickets,
      at: new Date().toISOString(),
    };
  }
}
