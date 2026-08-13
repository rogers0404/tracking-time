export type Coordinates = {
  latitude: number;
  longitude: number;
};

const KNOWN_LOCATIONS: Array<{ patterns: string[]; coordinates: Coordinates }> = [
  { patterns: ["isletas de piritu", "islas piritu", "piritu islets"], coordinates: { latitude: 10.16277, longitude: -64.95936 } },
  { patterns: ["playa de puerto piritu", "playa puerto piritu"], coordinates: { latitude: 10.06713, longitude: -65.04078 } },
  { patterns: ["faro de puerto piritu", "faro puerto piritu", "puerto piritu lighthouse"], coordinates: { latitude: 10.06562, longitude: -65.04391 } },
  { patterns: ["piritu pueblo", "piritu municipio piritu"], coordinates: { latitude: 10.04562, longitude: -65.02977 } },
  { patterns: ["puerto piritu"], coordinates: { latitude: 10.05672, longitude: -65.03826 } }
];

export async function geocodeAddress(address: string): Promise<Coordinates | null> {
  const known = findKnownLocation(address);
  if (known) return known;
  return geocodeWithNominatim(address);
}

function findKnownLocation(address: string): Coordinates | null {
  const normalized = normalize(address);
  const match = KNOWN_LOCATIONS.find((location) => location.patterns.some((pattern) => normalized.includes(pattern)));
  return match?.coordinates ?? null;
}

async function geocodeWithNominatim(address: string): Promise<Coordinates | null> {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "1");
  url.searchParams.set("q", address);

  try {
    const response = await fetch(url, {
      headers: {
        "accept": "application/json",
        "user-agent": "tracking-time-mvp/0.1 local-development"
      },
      signal: AbortSignal.timeout(5000)
    });
    if (!response.ok) return null;
    const results = await response.json() as Array<{ lat?: string; lon?: string }>;
    const first = results[0];
    if (!first) return null;
    const latitude = Number(first.lat);
    const longitude = Number(first.lon);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
    return { latitude, longitude };
  } catch {
    return null;
  }
}

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
