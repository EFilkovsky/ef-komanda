# EF Komanda map proxy — Cloudflare Worker

One file, `worker.js`. It pastes straight into the Cloudflare dashboard: no command
line, no build step, no npm.

## What it does

The desktop app holds no Google key. It asks this Worker, the Worker asks Google with a
key that never leaves Cloudflare, and the answer comes back. Anything shipped inside a
.exe can be read back out of it, so this is the only arrangement that actually hides a
key from the people running the app.

| Endpoint                | What it is for                                   |
| ----------------------- | ------------------------------------------------ |
| `GET /health`           | Is it alive                                      |
| `POST /v1/autocomplete` | Address suggestions as you type                  |
| `POST /v1/place`        | The full address behind a suggestion             |
| `POST /v1/geocode`      | An address typed in full, turned into a point    |
| `POST /v1/route`        | Distance and driving time between two places     |
| `GET /map.html`         | The map itself, shown in a window inside the app |

## Three secrets

Set in the Worker's **Settings → Variables and Secrets**, each marked **Secret**:

- `GOOGLE_MAPS_SERVER_KEY` — Geocoding, Places, Routes. Application restriction **None**
  (Cloudflare has no fixed IP to allow), locked instead to those APIs only.
- `GOOGLE_MAPS_BROWSER_KEY` — goes into `/map.html`, which is a public page, so anyone
  who opens it can read this key. That is why it must be restricted by **HTTP referrer**
  to this Worker's own address, and to the Maps JavaScript API only.
- `GOOGLE_MAPS_MAP_ID` — optional, for a styled map.

Two optional plain variables: `RATE_PER_MINUTE` (120) and `RATE_PER_DAY` (500). They
apply to one copy of the app; one network address gets four times as much, so that a caller
who sends a new made-up install id with every request is still limited.

## Where the real spending limit lives

Not here. The limits in this file are per isolate, and Cloudflare runs many, so they are
a speed bump that stops one copy of the app looping — not a wall.

The wall goes in the Google Cloud console, under **Quotas**, as requests per day on each
API. Google enforces that one and nothing gets past it. A billing _budget_ only sends an
email; a _quota_ actually stops the requests.

## What keeps the bill down

- **Field masks.** Places (New) prices a call by the most expensive field asked for, so
  every mask here is the smallest that answers the question.
- **Session tokens.** Keystrokes plus the one lookup that follows are billed as a single
  session instead of one charge per letter typed.
- **The edge cache.** A location looked up by one person is free for everyone after that,
  for 29 days — a day inside Google's 30-day limit on storing coordinates.
