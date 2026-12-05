# EF Komanda map proxy

The desktop app holds no Google key. It asks this server; this server asks Google with a
key that never leaves the machine. That is the only arrangement that works for an app
people install, because anything shipped inside a `.exe` can be read out of it.

## What you must turn on in Google Cloud Console

Create a project, attach a billing account, then **APIs & Services → Enable APIs**:

| API                     | What uses it                                              |
| ----------------------- | --------------------------------------------------------- |
| **Places API (New)**    | the address box in the location editor, and place details |
| **Geocoding API**       | turning a saved address into a pin                        |
| **Maps JavaScript API** | the map itself, drawn in the app                          |
| **Routes API**          | distance and driving time (only if you use Directions)    |

Do **not** enable the legacy Places API or Directions API. They are the old endpoints and
this server does not call them.

## The two keys

They do different jobs and must be restricted differently. Make both under
**APIs & Services → Credentials**.

**1. Server key** — `GOOGLE_MAPS_SERVER_KEY`

- Application restriction: **IP addresses**. Enter this server's public IPv4 (and IPv6 if
  it has one). If you host somewhere with changing IPs, put the server behind a static IP
  or a NAT gateway first.
- API restriction: Places API (New), Geocoding API, Routes API.
- Never appears in the app, in the browser, or in this repository.

**2. Browser key** — `GOOGLE_MAPS_BROWSER_KEY`

- Application restriction: **HTTP referrers**. Add exactly your domain:
  `https://maps.example.com/*`
- API restriction: Maps JavaScript API **only**.
- This one is written into `/map.html` and is visible to anyone who opens that page.
  That is expected and fine — the referrer restriction is what makes it safe, so the
  restriction is not optional.

There is no iOS bundle ID or Android package name to set: nothing here is a mobile app.
And there is no referrer restriction that helps a Windows `.exe`, which is the whole
reason this server exists.

## Stop it costing you money

Set these before you announce the app:

1. **Billing → Budgets & alerts**: a budget with email alerts at 50%, 90%, 100%.
2. **APIs & Services → each API → Quotas**: a hard daily cap per API. A budget alert only
   emails you; a quota actually stops the spending.
3. `GLOBAL_PER_DAY` in `.env` is the same idea one layer earlier, and it answers without
   calling Google at all.

Since March 2025 there is no pooled $200 credit. Each SKU has its own free monthly
allowance — roughly 10,000 calls for Essentials SKUs, which Dynamic Maps, Geocoding and
Autocomplete all sit in. Past that you are billed, and there is no hard stop unless you
set the quotas above.

Three things in this server exist to keep you inside that allowance:

- **Session tokens on autocomplete.** Keystrokes and the Place Details that follows are
  billed as one session instead of one request per letter. This is the single biggest
  saving.
- **Field masks.** Places (New) prices a request by the dearest field you ask for. The
  masks here are the smallest that answer the question.
- **A shared cache.** The same location is in many people's books; only the first lookup
  is paid for. Coordinates are dropped after 29 days because Google's terms allow caching
  them for at most 30.

## Running it

```
cp .env.example .env     # then fill in both keys and PUBLIC_ORIGIN
npm start
```

No dependencies — Node 20 or newer only. Put it behind a reverse proxy that terminates
HTTPS (Caddy or nginx); the app will not talk to a plain `http://` origin.

Health check: `GET /health`.

## Endpoints

All take `POST` with JSON, and an `X-Komanda-Install` header the app generates once.
That header is a random string, not an account, and says nothing about who the person is;
it is only so one copy of the app cannot use up everyone else's allowance.

| Path               | Body                        | Cost                          |
| ------------------ | --------------------------- | ----------------------------- |
| `/v1/autocomplete` | `{ input, sessionToken }`   | 1                             |
| `/v1/place`        | `{ placeId, sessionToken }` | 2                             |
| `/v1/geocode`      | `{ address }`               | 2                             |
| `/v1/route`        | `{ from, to, mode }`        | 4                             |
| `/map.html`        | —                           | the map page the app displays |

"Cost" is how much of a user's daily allowance the call uses, set so a route does not
count the same as a keystroke.

## What your users should be told

Addresses typed into the app now travel to your server and on to Google. That is a change
from how EF Komanda worked before, and the About page says so. Google's terms also require
the app to have a published privacy policy and terms of use — a link on eyalf.com is enough,
but it has to exist.
