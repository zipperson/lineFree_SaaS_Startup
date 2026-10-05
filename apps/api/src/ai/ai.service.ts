import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { QueueService } from '../queue/queue.service.js';
import { ReservationService } from '../reservation/reservation.service.js';
import { ACTION_TOOLS, AI_TOOLS } from './ai.tools.js';
import type { AiMessageDto } from './dto/ai.dto.js';

interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
}

interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

/** An action the AI proposed but that needs user confirmation. */
export interface PendingAction {
  tool: string; // e.g. "join_queue"
  args: Record<string, unknown>; // the raw arguments the model picked
  summary: string; // human-readable description shown to the user
}

export interface AiChatResult {
  reply: string;
  actionsUsed: number;
  actionLimit: number | null; // null = unlimited
  suggestions: {
    id: string;
    name: string;
    category: string;
    rating: number;
  }[];
  // When set, the client must show a Confirm button. The user presses it to
  // call POST /ai/confirm with this payload, which executes the action.
  pendingAction: PendingAction | null;
}

export interface AiConfirmResult {
  reply: string;
  actionsUsed: number;
  actionLimit: number | null;
}

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
  private readonly actionLimit = Number(process.env.AI_ACTION_LIMIT ?? 5);

  private readonly rate = new Map<string, { count: number; resetAt: number }>();
  private static readonly RATE_MAX = 20;
  private static readonly RATE_WINDOW_MS = 60_000;

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: QueueService,
    private readonly reservations: ReservationService,
  ) {}

  private static utcDayKey(d: Date): string {
    return d.toISOString().slice(0, 10);
  }

  private checkRate(customerId: string): void {
    const now = Date.now();
    const entry = this.rate.get(customerId);
    if (!entry || now > entry.resetAt) {
      this.rate.set(customerId, {
        count: 1,
        resetAt: now + AiService.RATE_WINDOW_MS,
      });
      return;
    }
    if (entry.count >= AiService.RATE_MAX) {
      throw new ForbiddenException(
        'Too many AI requests. Please wait a moment and try again.',
      );
    }
    entry.count += 1;
  }

  private async getCustomerLimits(customerId: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      select: {
        name: true,
        aiActionsUsed: true,
        aiActionsDate: true,
        aiUnlimited: true,
      },
    });
    if (!customer) throw new ForbiddenException('Unknown customer');
    const unlimited = customer.aiUnlimited;
    const today = AiService.utcDayKey(new Date());
    const sameDay =
      customer.aiActionsDate != null &&
      AiService.utcDayKey(customer.aiActionsDate) === today;
    const actionsUsed = sameDay ? customer.aiActionsUsed : 0;
    return { customer, unlimited, actionsUsed };
  }

  // ─── Chat (read-only tools execute; action tools become pendingAction) ───
  async chat(
    customerId: string,
    message: string,
    history: AiMessageDto[] = [],
  ): Promise<AiChatResult> {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      throw new ServiceUnavailableException(
        'The AI assistant is not configured yet. Please try again later.',
      );
    }
    this.checkRate(customerId);

    const { customer, unlimited, actionsUsed } =
      await this.getCustomerLimits(customerId);
    const suggestions = new Map<string, AiChatResult['suggestions'][number]>();

    const messages: ChatMessage[] = [
      { role: 'system', content: this.systemPrompt(customer.name) },
      ...history.slice(-8).map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: message },
    ];

    for (let turn = 0; turn < 6; turn++) {
      const data = await this.callOpenAi(apiKey, messages);
      const choice = data?.choices?.[0]?.message as ChatMessage | undefined;
      if (!choice) break;
      messages.push(choice);

      const calls = choice.tool_calls ?? [];
      if (calls.length === 0) {
        return {
          reply: choice.content?.trim() || 'Done.',
          actionsUsed,
          actionLimit: unlimited ? null : this.actionLimit,
          suggestions: [...suggestions.values()],
          pendingAction: null,
        };
      }

      for (const call of calls) {
        const toolName = call.function.name;
        let args: Record<string, unknown> = {};
        try {
          args = JSON.parse(call.function.arguments || '{}');
        } catch {
          args = {};
        }

        // ── ACTION TOOL → propose, don't execute ──────────────────────
        if (ACTION_TOOLS.has(toolName)) {
          // Check the limit BEFORE even proposing.
          if (!unlimited && actionsUsed >= this.actionLimit) {
            return {
              reply:
                "You've used all your free AI actions for today. You can " +
                'still perform this action manually in the app.',
              actionsUsed,
              actionLimit: this.actionLimit,
              suggestions: [...suggestions.values()],
              pendingAction: null,
            };
          }
          // Return the proposed action to the client for confirmation.
          return {
            reply:
              choice.content?.trim() ||
              this.summarizeAction(toolName, args),
            actionsUsed,
            actionLimit: unlimited ? null : this.actionLimit,
            suggestions: [...suggestions.values()],
            pendingAction: {
              tool: toolName,
              args,
              summary: this.summarizeAction(toolName, args),
            },
          };
        }

        // ── READ-ONLY TOOL → execute immediately ─────────────────────
        const result = await this.runTool(
          toolName,
          args,
          customerId,
          suggestions,
        );
        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: JSON.stringify(result),
        });
      }
    }

    return {
      reply: "I wasn't able to finish that. Could you rephrase or try again?",
      actionsUsed,
      actionLimit: unlimited ? null : this.actionLimit,
      suggestions: [...suggestions.values()],
      pendingAction: null,
    };
  }

  // ─── Confirm (user pressed the Confirm button → execute the action) ─────
  async confirm(
    customerId: string,
    pending: PendingAction,
  ): Promise<AiConfirmResult> {
    this.checkRate(customerId);
    if (!ACTION_TOOLS.has(pending.tool)) {
      throw new BadRequestException('Invalid action tool.');
    }

    const { unlimited, actionsUsed: usedBefore } =
      await this.getCustomerLimits(customerId);
    let actionsUsed = usedBefore;

    if (!unlimited && actionsUsed >= this.actionLimit) {
      throw new ForbiddenException(
        "You've used all your free AI actions for today.",
      );
    }

    const suggestions = new Map<string, AiChatResult['suggestions'][number]>();
    const result = await this.runTool(
      pending.tool,
      pending.args,
      customerId,
      suggestions,
    );

    if (!result.ok) {
      return {
        reply: `That didn't work: ${result.error ?? 'unknown error'}. Please try again.`,
        actionsUsed,
        actionLimit: unlimited ? null : this.actionLimit,
      };
    }

    // Count the action.
    if (!unlimited) {
      actionsUsed += 1;
      await this.prisma.customer.update({
        where: { id: customerId },
        data: { aiActionsUsed: actionsUsed, aiActionsDate: new Date() },
      });
    }

    return {
      reply: `Done! ${pending.summary}`,
      actionsUsed,
      actionLimit: unlimited ? null : this.actionLimit,
    };
  }

  // ─── Helpers ────────────────────────────────────────────────────────────

  private summarizeAction(
    tool: string,
    args: Record<string, unknown>,
  ): string {
    switch (tool) {
      case 'join_queue':
        return 'Join the queue for you.';
      case 'leave_queue':
        return 'Leave your current queue.';
      case 'create_reservation':
        return 'Book that reservation slot for you.';
      case 'cancel_reservation':
        return 'Cancel your reservation.';
      default:
        return `Perform the action: ${tool}.`;
    }
  }

  private systemPrompt(name: string | null): string {
    return [
      'You are the LineFree assistant, helping a customer find and join',
      'walk-in queues and make reservations at local businesses in the',
      'Philippines. Be concise, friendly, and practical.',
      name ? `The customer's name is ${name}.` : '',
      'Use read-only tools (search_businesses, get_my_activity,',
      'get_available_slots) freely to look up real data. Never invent',
      'business names, IDs, wait times, or slots — always call a tool first.',
      'When the user asks you to take an action (join a queue, make a',
      'reservation, cancel, etc.), call the appropriate action tool.',
      'The system will ask the user to confirm before executing it, so',
      'feel free to call action tools when the user expresses intent.',
      'For reservations, always get a real slot from get_available_slots',
      'before calling create_reservation.',
      'Keep replies short (2-4 sentences) and mention next steps.',
    ]
      .filter(Boolean)
      .join(' ');
  }

  private async callOpenAi(
    apiKey: string,
    messages: ChatMessage[],
  ): Promise<{ choices?: { message: ChatMessage }[] }> {
    let res: Response;
    try {
      res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          messages,
          tools: AI_TOOLS,
          temperature: 0.3,
        }),
      });
    } catch (e) {
      this.logger.error(`OpenAI request failed: ${String(e)}`);
      throw new ServiceUnavailableException('The AI assistant is unavailable.');
    }
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      this.logger.error(`OpenAI error ${res.status}: ${body.slice(0, 300)}`);
      throw new ServiceUnavailableException('The AI assistant is unavailable.');
    }
    return (await res.json()) as { choices?: { message: ChatMessage }[] };
  }

  private async runTool(
    name: string,
    args: Record<string, unknown>,
    customerId: string,
    suggestions: Map<string, AiChatResult['suggestions'][number]>,
  ): Promise<{ ok: boolean; [k: string]: unknown }> {
    try {
      switch (name) {
        case 'search_businesses': {
          const q = String(args.query ?? '').toLowerCase();
          const all = await this.prisma.business.findMany({
            orderBy: { rating: 'desc' },
            select: {
              id: true,
              name: true,
              category: true,
              rating: true,
              address: true,
              queues: {
                where: { active: true },
                select: { id: true, name: true, serviceId: true },
              },
              resources: {
                where: { active: true },
                select: { id: true, name: true, slotMinutes: true },
              },
              services: {
                where: { active: true },
                select: { id: true, name: true },
              },
            },
          });
          const matched = q
            ? all.filter(
                (b) =>
                  b.name.toLowerCase().includes(q) ||
                  b.category.toLowerCase().includes(q),
              )
            : all;
          for (const b of matched.slice(0, 8)) {
            suggestions.set(b.id, {
              id: b.id,
              name: b.name,
              category: b.category,
              rating: b.rating,
            });
          }
          return { ok: true, businesses: matched.slice(0, 8) };
        }
        case 'get_my_activity': {
          const [tickets, reservations] = await Promise.all([
            this.queue.getMyTickets(customerId),
            this.reservations.getMyReservations(customerId),
          ]);
          return { ok: true, tickets, reservations };
        }
        case 'get_available_slots': {
          const slots = await this.reservations.getAvailableSlots(
            String(args.resourceId),
            String(args.date),
          );
          return {
            ok: true,
            slots: slots.filter((s) => s.available).slice(0, 12),
          };
        }
        case 'join_queue': {
          const ticket = await this.queue.joinQueue(
            String(args.queueId),
            customerId,
            args.serviceId ? String(args.serviceId) : undefined,
          );
          return { ok: true, ticket };
        }
        case 'leave_queue': {
          const ticket = await this.queue.cancelTicket(
            String(args.ticketId),
            customerId,
          );
          return { ok: true, ticket };
        }
        case 'create_reservation': {
          const reservation = await this.reservations.createReservation(
            String(args.resourceId),
            String(args.startTime),
            customerId,
            args.notes ? String(args.notes) : undefined,
          );
          return { ok: true, reservation };
        }
        case 'cancel_reservation': {
          const reservation = await this.reservations.cancelReservation(
            String(args.reservationId),
            customerId,
          );
          return { ok: true, reservation };
        }
        default:
          return { ok: false, error: `Unknown tool: ${name}` };
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Tool failed';
      return { ok: false, error: msg };
    }
  }
}
