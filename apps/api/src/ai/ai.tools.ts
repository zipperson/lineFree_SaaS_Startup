// OpenAI tool (function-calling) definitions for the LineFree AI assistant.
// Kept separate from the service so the schema is easy to read and extend.

export interface OpenAiTool {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

// Tools that only READ data (never count against the action limit).
export const READ_TOOLS: ReadonlySet<string> = new Set([
  'search_businesses',
  'get_my_activity',
  'get_available_slots',
]);

// Tools that TAKE an action (count against the per-customer action limit).
export const ACTION_TOOLS: ReadonlySet<string> = new Set([
  'join_queue',
  'leave_queue',
  'create_reservation',
  'cancel_reservation',
]);

export const AI_TOOLS: OpenAiTool[] = [
  {
    type: 'function',
    function: {
      name: 'search_businesses',
      description:
        'Search businesses the customer can join a queue at or reserve. ' +
        'Returns names, categories, ratings, queues, and bookable resources. ' +
        'Use this to answer questions about where to go and to get the IDs ' +
        'needed for other tools.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description:
              'Optional free-text filter matched against business name or category.',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_my_activity',
      description:
        "Get the customer's current queue tickets and reservations.",
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_available_slots',
      description:
        'List available reservation time slots for a resource on a date.',
      parameters: {
        type: 'object',
        properties: {
          resourceId: { type: 'string' },
          date: {
            type: 'string',
            description: 'Calendar date as YYYY-MM-DD.',
          },
        },
        required: ['resourceId', 'date'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'join_queue',
      description:
        'Join a walk-in queue for the customer. Prefer passing the exact ' +
        'queueId from search_businesses. If you only know the names (e.g. the ' +
        'user said a route code or business name), also pass queueName and ' +
        'businessName so the server can resolve them.',
      parameters: {
        type: 'object',
        properties: {
          queueId: {
            type: 'string',
            description: 'Exact queue id from search_businesses (preferred).',
          },
          queueName: {
            type: 'string',
            description:
              'The queue name the user referred to, e.g. a bus route code ' +
              'like "04L" or "Consultation Queue". Used to resolve the queue ' +
              'when queueId is unknown.',
          },
          businessName: {
            type: 'string',
            description:
              'The business name the user referred to, e.g. "Ayala Terminal ' +
              'Commute Hub". Used to disambiguate the queue.',
          },
          serviceId: {
            type: 'string',
            description: 'Optional service the customer is queueing for.',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'leave_queue',
      description: 'Cancel/leave one of the customer\'s active queue tickets.',
      parameters: {
        type: 'object',
        properties: { ticketId: { type: 'string' } },
        required: ['ticketId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_reservation',
      description:
        'Create a reservation for the customer at an available slot. The slot ' +
        'start time must come from get_available_slots.',
      parameters: {
        type: 'object',
        properties: {
          resourceId: { type: 'string' },
          startTime: {
            type: 'string',
            description: 'ISO-8601 slot start time from get_available_slots.',
          },
          notes: { type: 'string' },
        },
        required: ['resourceId', 'startTime'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'cancel_reservation',
      description: "Cancel one of the customer's reservations.",
      parameters: {
        type: 'object',
        properties: { reservationId: { type: 'string' } },
        required: ['reservationId'],
      },
    },
  },
];
