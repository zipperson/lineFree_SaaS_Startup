// Shared legal copy for the mobile app. The web dashboard mirrors this text
// at /legal/* (kept in sync manually for the MVP).
//
// This is plain-language placeholder content for a student/MVP project and is
// NOT legal advice. Replace with counsel-reviewed terms before production.

const String kDataUpdated = 'Last updated: October 2026';

const String kPrivacyPolicy = '''
LineFree ("we", "us") helps you join walk-in queues and make reservations at
local businesses. This policy explains what we collect and why.

WHAT WE COLLECT
• Account info: your phone number and, optionally, your name.
• Usage data: the queues you join, reservations you make, and tickets you hold.
• Device data: a push-notification token (if you enable notifications) so we
  can alert you when it is your turn.
• AI assistant: the messages you send to the in-app assistant, used only to
  answer your request and take actions you ask for.

HOW WE USE IT
• To place you in queues and manage your reservations.
• To notify you about your position, turn, and booking status.
• To show businesses the information needed to serve you (e.g. your name or
  phone for a walk-in ticket).
• To improve the service and keep it secure.

WHAT WE DO NOT DO
• We do not sell your personal information.
• We do not share your data with other businesses beyond what is needed to
  fulfill a queue or reservation you requested.

YOUR CHOICES
• You can leave a queue or cancel a reservation at any time in the app.
• You can request deletion of your account and associated data by contacting
  support. Some records may be retained where required for legitimate business
  or legal reasons.

CONTACT
• Questions? Reach us through the app's support option.
''';

const String kTermsOfService = '''
By creating an account or using LineFree, you agree to these terms.

USING LINEFREE
• You must provide accurate information and keep your account secure.
• LineFree is a tool to join queues and make reservations. The businesses you
  interact with are responsible for the actual service they provide.
• Wait-time estimates are approximate and not guaranteed.

ACCEPTABLE USE
• Do not misuse the service, attempt to disrupt queues, make fraudulent
  bookings, or hold multiple active tickets to game a line.
• The AI assistant may take actions on your behalf (such as joining a queue or
  booking) only when you ask it to. You are responsible for actions you request.

AI ASSISTANT LIMITS
• Standard accounts may use a limited number of AI-performed actions per day.
  You can always perform actions manually in the app.

AVAILABILITY
• The service is provided "as is" for this MVP. Features may change, and
  availability is not guaranteed.

TERMINATION
• We may suspend accounts that violate these terms. You may stop using the
  service at any time.
''';

const String kDataStorage = '''
Here is how your data is stored and handled.

WHERE IT LIVES
• Your account and activity are stored in a managed PostgreSQL database hosted
  by our cloud provider.
• Data is transmitted over encrypted connections (HTTPS/TLS) between the app
  and our servers.

WHAT IS STORED ON YOUR DEVICE
• A secure login token is kept on your device so you stay signed in.
• Your accessibility preferences (dyslexia-friendly font, text size) are stored
  locally on your device only.

RETENTION
• Active queue and reservation records are kept while they are relevant and for
  a reasonable period afterward for history and analytics.
• If you delete your account, personal identifiers are removed; some anonymized
  or aggregate records may be retained.

SECURITY
• Passwords for business accounts are hashed. Customer sign-in uses a one-time
  code sent to your phone (mocked in this demo build).
• We apply least-privilege access and standard safeguards, though no system can
  be guaranteed 100% secure.

AI DATA
• Messages sent to the AI assistant are processed to fulfill your request and
  are not used to build advertising profiles.
''';
