'use strict';
// Every call out to Google lives here, so there is one place to look when a bill or a
// deprecation turns up.
//
// Field masks are not optional. Places (New) prices a request by the most expensive
// field you ask for, so asking for everything turns an Essentials call into an
// Enterprise one. Each mask below is the smallest that answers the question.

const KEY = () => process.env.GOOGLE_MAPS_SERVER_KEY || '';

async function call(url, { method = 'GET', body, headers = {}, timeout = 8000 } = {}) {
  if (!KEY()) throw Object.assign(new Error('The server has no Google Maps key set.'), { status: 503 });
  const res = await fetch(url, {
    method,
    headers: { 'X-Goog-Api-Key': KEY(), 'Content-Type': 'application/json', ...headers },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeout),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* Google returned something that is not JSON */
  }
  if (!res.ok) {
    const msg = (json && json.error && json.error.message) || `Google answered ${res.status}`;
    throw Object.assign(new Error(msg), { status: res.status === 429 ? 429 : 502, google: res.status });
  }
  return json;
}

// ---- Places API (New): autocomplete ------------------------------------------------
// A session token ties the keystrokes and the one Place Details that follows into a
// single billed session. Without it every keystroke is its own billable request, which
// is the usual way a maps bill gets out of hand.
async function autocomplete({ input, sessionToken, country = 'us', origin }) {
  const body = {
    input,
    sessionToken,
    includedRegionCodes: country ? [country] : undefined,
    ...(origin ? { origin: { latitude: origin.lat, longitude: origin.lon } } : {}),
  };
  const j = await call('https://places.googleapis.com/v1/places:autocomplete', {
    method: 'POST',
    body,
    headers: { 'X-Goog-FieldMask': 'suggestions.placePrediction.placeId,suggestions.placePrediction.structuredFormat' },
  });
  return (j.suggestions || [])
    .map((s) => s.placePrediction)
    .filter(Boolean)
    .map((p) => ({
      placeId: p.placeId,
      main: (p.structuredFormat && p.structuredFormat.mainText && p.structuredFormat.mainText.text) || '',
      secondary: (p.structuredFormat && p.structuredFormat.secondaryText && p.structuredFormat.secondaryText.text) || '',
    }));
}

// ---- Places API (New): details -----------------------------------------------------
// Closes the session the autocomplete opened. The mask is the Essentials set plus
// formattedAddress and addressComponents, which is what fills the address boxes.
async function placeDetails({ placeId, sessionToken }) {
  const u = new URL(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`);
  if (sessionToken) u.searchParams.set('sessionToken', sessionToken);
  const j = await call(u.toString(), {
    headers: { 'X-Goog-FieldMask': 'id,location,formattedAddress,addressComponents,displayName,shortFormattedAddress' },
  });
  return shapePlace(j);
}

const comp = (list, type) => {
  const c = (list || []).find((x) => (x.types || []).includes(type));
  return c ? { long: c.longText || '', short: c.shortText || '' } : { long: '', short: '' };
};

function shapePlace(j) {
  const a = j.addressComponents || [];
  const num = comp(a, 'street_number').long;
  const route = comp(a, 'route').long;
  return {
    placeId: j.id || '',
    name: (j.displayName && j.displayName.text) || '',
    street: [num, route].filter(Boolean).join(' '),
    city:
      comp(a, 'locality').long || comp(a, 'postal_town').long || comp(a, 'sublocality').long || comp(a, 'administrative_area_level_3').long,
    state: comp(a, 'administrative_area_level_1').short,
    zip: comp(a, 'postal_code').long,
    country: comp(a, 'country').short,
    formatted: j.formattedAddress || '',
    lat: j.location ? j.location.latitude : null,
    lon: j.location ? j.location.longitude : null,
    // Whether Google matched a building number or only the street. The app says so on
    // screen rather than letting a pin that is a street away look exact.
    exact: !!num,
  };
}

// ---- Geocoding API -----------------------------------------------------------------
async function geocode({ address, region = 'us' }) {
  const u = new URL('https://maps.googleapis.com/maps/api/geocode/json');
  u.searchParams.set('address', address);
  if (region) u.searchParams.set('region', region);
  u.searchParams.set('key', KEY()); // this endpoint still takes the key in the query
  const res = await fetch(u, { signal: AbortSignal.timeout(8000) });
  const j = await res.json();
  if (j.status === 'ZERO_RESULTS') return null;
  if (j.status !== 'OK')
    throw Object.assign(new Error(j.error_message || j.status), { status: j.status === 'OVER_QUERY_LIMIT' ? 429 : 502 });
  const r = j.results[0];
  const num = comp(r.address_components, 'street_number').long;
  return {
    placeId: r.place_id,
    formatted: r.formatted_address,
    lat: r.geometry.location.lat,
    lon: r.geometry.location.lng,
    // ROOFTOP means Google put the point on the building. Anything else is an
    // interpolation or the middle of a road, and the app should say so.
    exact: r.geometry.location_type === 'ROOFTOP' || !!num,
    precision: r.geometry.location_type || '',
  };
}

// ---- Routes API --------------------------------------------------------------------
// Replaces the Directions API. The mask keeps it to the cheapest tier: distance and
// duration only, no polyline, no per-step directions.
async function route({ from, to, mode = 'DRIVE' }) {
  const j = await call('https://routes.googleapis.com/directions/v2:computeRoutes', {
    method: 'POST',
    headers: { 'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration' },
    body: {
      origin: placeOrPoint(from),
      destination: placeOrPoint(to),
      travelMode: mode,
      routingPreference: mode === 'DRIVE' ? 'TRAFFIC_AWARE' : undefined,
    },
  });
  const r = (j.routes || [])[0];
  if (!r) return null;
  return { meters: r.distanceMeters || 0, seconds: Number(String(r.duration || '0s').replace('s', '')) };
}

const placeOrPoint = (x) => (x && x.placeId ? { placeId: x.placeId } : { location: { latLng: { latitude: x.lat, longitude: x.lon } } });

module.exports = { autocomplete, placeDetails, geocode, route, shapePlace };
