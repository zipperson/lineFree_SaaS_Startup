# Screenshots

Images referenced by the root `README.md`. Save each capture in this folder using
the exact filename below (PNG).

| File | What it shows | Where |
| --- | --- | --- |
| `01-login.png` | Business sign-in | `/login` |
| `02-dashboard-live.png` | Live dashboard with the daily briefing | `/dashboard/live` |
| `03-live-queue.png` | Live Queue Manager | `/dashboard/live/queues` |
| `04-services-manager.png` | Services Manager overview | `/dashboard/services` |
| `05-complaints.png` | Complaints | `/dashboard/complaints` |
| `06-statistics.png` | Daily Statistics with AI Insights & Forecast | `/dashboard/statistics` |
| `07-ticket-monitor.png` | Full-screen ticket monitor | `/monitor` |
| `08-scan-to-join-qr.png` | "Scan to join" QR modal | Live Queues, **Show QR** |
| `09-customer-queue-join.png` | Customer join page (phone width) | `/q/<token>` |
| `10-business-profile-link.png` | Business Profile public link and QR | `/dashboard/business` |
| `11-csv-export.png` | Exported ticket CSV opened in Excel | Statistics, **Export CSV** |
| `logo.png` | LineFree logo used in the README header | n/a |

## Before you capture

Make sure the demo data is fresh, or the numbers look wrong. Waiting tickets and
history are generated relative to the day the seed was run, so a database seeded
weeks ago shows huge wait times and an empty statistics page. Reseed first:

```bash
cd apps/api
# PowerShell
$env:SEED_RESET="1"; npm run db:seed; Remove-Item Env:SEED_RESET
# macOS / Linux
SEED_RESET=1 npm run db:seed
```

Capture the customer join page while the business is open (hours are seeded in
Philippine time), otherwise it shows a "closed" banner.

## Optional extras

Not in the README yet, but worth adding if you capture them: the reservations
timetable (`/dashboard/live/reservations`, Timetable toggle), the customer web
app (`/go`), and the Flutter app
(`flutter run --dart-define=API_URL=http://10.0.2.2:3001`).
