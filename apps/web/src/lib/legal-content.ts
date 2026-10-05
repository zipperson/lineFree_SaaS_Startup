// Shared legal copy for the web dashboard. Mirrors the mobile app's
// legal_content.dart (kept in sync manually for the MVP). Plain-language
// placeholder content — NOT legal advice.

export const LEGAL_UPDATED = 'Last updated: October 2026';

export interface LegalDoc {
  slug: string;
  title: string;
  body: string;
}

export const PRIVACY: LegalDoc = {
  slug: 'privacy',
  title: 'Privacy Policy',
  body: `LineFree ("we", "us") helps customers join walk-in queues and make reservations at local businesses, and helps businesses manage them. This policy explains what we collect and why.

WHAT WE COLLECT
• Business accounts: email, hashed password, business profile and operating details.
• Customer accounts: phone number and, optionally, a name.
• Usage data: queues, tickets, reservations, services, and complaints created in the app.
• AI assistant: messages a customer sends to the in-app assistant, used only to answer the request and take actions the customer asks for.

HOW WE USE IT
• To operate queues and reservations and notify customers about their turn and bookings.
• To show businesses the information needed to serve a customer (e.g. a name for a walk-in ticket).
• To provide analytics to the business that owns the data.
• To improve the service and keep it secure.

WHAT WE DO NOT DO
• We do not sell personal information.
• A business only sees data for its own queues, reservations, and customers.

YOUR CHOICES
• Customers can leave a queue or cancel a reservation at any time.
• You may request account deletion by contacting support; some records may be retained where required.`,
};

export const TERMS: LegalDoc = {
  slug: 'terms',
  title: 'Terms of Service',
  body: `By creating an account or using LineFree, you agree to these terms.

USING LINEFREE
• Provide accurate information and keep your account secure.
• LineFree is a tool for queues and reservations. Businesses are responsible for the service they provide.
• Wait-time estimates are approximate and not guaranteed.

ACCEPTABLE USE
• Do not misuse the service, disrupt queues, make fraudulent bookings, or hold multiple active tickets to game a line.
• The customer AI assistant may take actions (joining a queue, booking, cancelling) only when asked. The user is responsible for actions they request.

AI ASSISTANT LIMITS
• Standard customer accounts may use a limited number of AI-performed actions per day. Actions can always be done manually.

AVAILABILITY
• The service is provided "as is" for this MVP. Features may change and availability is not guaranteed.

TERMINATION
• We may suspend accounts that violate these terms. You may stop using the service at any time.`,
};

export const DATA: LegalDoc = {
  slug: 'data',
  title: 'How Your Data Is Stored',
  body: `Here is how data is stored and handled.

WHERE IT LIVES
• Accounts and activity are stored in a managed PostgreSQL database hosted by our cloud provider (Railway).
• Data is transmitted over encrypted connections (HTTPS/TLS) between the apps and our servers.

STORED ON DEVICE / BROWSER
• A secure login token is kept in your browser (dashboard) or device (mobile app) so you stay signed in.
• Accessibility preferences (dyslexia-friendly font, text size) are stored locally only.

RETENTION
• Active queue and reservation records are kept while relevant and for a reasonable period afterward for history and analytics.
• On account deletion, personal identifiers are removed; some anonymized/aggregate records may remain.

SECURITY
• Business passwords are hashed (bcrypt). Customer sign-in uses a one-time phone code (mocked in this demo build).
• We apply least-privilege access and standard safeguards, though no system can be guaranteed 100% secure.

AI DATA
• Messages sent to the AI assistant are processed to fulfill the request and are not used to build advertising profiles.`,
};

export const LEGAL_DOCS: Record<string, LegalDoc> = {
  privacy: PRIVACY,
  terms: TERMS,
  data: DATA,
};
