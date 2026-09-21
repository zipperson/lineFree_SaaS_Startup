/** Emitted whenever a queue's ticket set changes (join/cancel/call/serve/done). */
export const QUEUE_UPDATED = 'queue.updated';

export interface QueueUpdatedEvent {
  queueId: string;
  /** The ticket that triggered the change, if any (for targeted notifications). */
  ticketId?: string;
}
