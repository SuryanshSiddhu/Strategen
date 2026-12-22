import type { Currency } from '../types/index.js';

// ─── Canonical Market & Country Catalog ──────────────────────────────────────
// Single source of truth for country selection, ISO-3 World Bank mapping,
// geographic regions, currency defaults, and FRED applicability.

export interface CountryInfo {
  code: string;        // ISO-3 code used by World Bank API v2
  iso2: string;        // ISO-2 code
  name: string;
  region: string;      // Documented macro region
  defaultCurrency: Currency;
  supportsFredLocal: boolean; // True only for United States (FRED is a U.S. Fed dataset)
  aliases: string[];
  exampleCities: string[];
}

export const SUPPORTED_COUNTRIES: CountryInfo[] = [
  {
    code: 'IND',
    iso2: 'IN',
    name: 'India',
    region: 'South Asia',
    defaultCurrency: 'INR',
    supportsFredLocal: false,
    aliases: ['india', 'in', 'ind', 'bharat', 'mumbai', 'delhi', 'new delhi', 'bengaluru', 'bangalore', 'hyderabad', 'chennai', 'pune', 'kolkata', 'gurugram', 'gurgaon', 'noida', 'ahmedabad'],
    exampleCities: ['Mumbai', 'Bengaluru', 'New Delhi', 'Hyderabad'],
  },
  {
    code: 'USA',
    iso2: 'US',
    name: 'United States',
    region: 'North America',
    defaultCurrency: 'USD',
    supportsFredLocal: true,
    aliases: ['united states', 'united states of america', 'usa', 'us', 'u.s.', 'u.s.a.', 'america', 'new york', 'nyc', 'san francisco', 'sf', 'los angeles', 'chicago', 'austin', 'seattle', 'boston', 'miami', 'atlanta'],
    exampleCities: ['New York', 'San Francisco', 'Chicago', 'Austin'],
  },
  {
    code: 'GBR',
    iso2: 'GB',
    name: 'United Kingdom',
    region: 'Europe',
    defaultCurrency: 'GBP',
    supportsFredLocal: false,
    aliases: ['united kingdom', 'uk', 'u.k.', 'gbr', 'gb', 'britain', 'great britain', 'england', 'scotland', 'wales', 'london', 'manchester', 'edinburgh', 'birmingham', 'bristol'],
    exampleCities: ['London', 'Manchester', 'Edinburgh', 'Bristol'],
  },
  {
    code: 'DEU',
    iso2: 'DE',
    name: 'Germany',
    region: 'Europe',
    defaultCurrency: 'EUR',
    supportsFredLocal: false,
    aliases: ['germany', 'deutschland', 'deu', 'de', 'berlin', 'munich', 'hamburg', 'frankfurt', 'cologne'],
    exampleCities: ['Berlin', 'Munich', 'Frankfurt', 'Hamburg'],
  },
  {
    code: 'FRA',
    iso2: 'FR',
    name: 'France',
    region: 'Europe',
    defaultCurrency: 'EUR',
    supportsFredLocal: false,
    aliases: ['france', 'fra', 'fr', 'paris', 'lyon', 'marseille'],
    exampleCities: ['Paris', 'Lyon', 'Marseille'],
  },
  {
    code: 'NLD',
    iso2: 'NL',
    name: 'Netherlands',
    region: 'Europe',
    defaultCurrency: 'EUR',
    supportsFredLocal: false,
    aliases: ['netherlands', 'holland', 'nld', 'nl', 'amsterdam', 'rotterdam', 'utrecht'],
    exampleCities: ['Amsterdam', 'Rotterdam', 'Utrecht'],
  },
  {
    code: 'IRL',
    iso2: 'IE',
    name: 'Ireland',
    region: 'Europe',
    defaultCurrency: 'EUR',
    supportsFredLocal: false,
    aliases: ['ireland', 'irl', 'ie', 'dublin', 'cork'],
    exampleCities: ['Dublin', 'Cork'],
  },
  {
    code: 'ESP',
    iso2: 'ES',
    name: 'Spain',
    region: 'Europe',
    defaultCurrency: 'EUR',
    supportsFredLocal: false,
    aliases: ['spain', 'esp', 'es', 'madrid', 'barcelona'],
    exampleCities: ['Madrid', 'Barcelona'],
  },
  {
    code: 'SGP',
    iso2: 'SG',
    name: 'Singapore',
    region: 'Southeast Asia',
    defaultCurrency: 'USD',
    supportsFredLocal: false,
    aliases: ['singapore', 'sgp', 'sg'],
    exampleCities: ['Singapore'],
  },
  {
    code: 'JPN',
    iso2: 'JP',
    name: 'Japan',
    region: 'East Asia',
    defaultCurrency: 'USD',
    supportsFredLocal: false,
    aliases: ['japan', 'jpn', 'jp', 'tokyo', 'osaka', 'kyoto'],
    exampleCities: ['Tokyo', 'Osaka'],
  },
  {
    code: 'CHN',
    iso2: 'CN',
    name: 'China',
    region: 'East Asia',
    defaultCurrency: 'USD',
    supportsFredLocal: false,
    aliases: ['china', 'chn', 'cn', 'prc', 'beijing', 'shanghai', 'shenzhen', 'guangzhou'],
    exampleCities: ['Shanghai', 'Beijing', 'Shenzhen'],
  },
  {
    code: 'AUS',
    iso2: 'AU',
    name: 'Australia',
    region: 'Oceania',
    defaultCurrency: 'USD',
    supportsFredLocal: false,
    aliases: ['australia', 'aus', 'au', 'sydney', 'melbourne', 'brisbane'],
    exampleCities: ['Sydney', 'Melbourne'],
  },
  {
    code: 'CAN',
    iso2: 'CA',
    name: 'Canada',
    region: 'North America',
    defaultCurrency: 'USD',
    supportsFredLocal: false,
    aliases: ['canada', 'can', 'ca', 'toronto', 'vancouver', 'montreal'],
    exampleCities: ['Toronto', 'Vancouver', 'Montreal'],
  },
  {
    code: 'BRA',
    iso2: 'BR',
    name: 'Brazil',
    region: 'Latin America',
    defaultCurrency: 'USD',
    supportsFredLocal: false,
    aliases: ['brazil', 'brasil', 'bra', 'br', 'sao paulo', 'são paulo', 'rio de janeiro'],
    exampleCities: ['São Paulo', 'Rio de Janeiro'],
  },
  {
    code: 'ARE',
    iso2: 'AE',
    name: 'United Arab Emirates',
    region: 'Middle East',
    defaultCurrency: 'USD',
    supportsFredLocal: false,
    aliases: ['united arab emirates', 'uae', 'are', 'ae', 'dubai', 'abu dhabi'],
    exampleCities: ['Dubai', 'Abu Dhabi'],
  },
];

// Explicitly ambiguous city/token names that must NOT be guessed silently
const AMBIGUOUS_TOKENS: Record<string, string[]> = {
  london: ['GBR', 'CAN'],       // London, UK vs London, Ontario
  cambridge: ['GBR', 'USA'],    // Cambridge, UK vs Cambridge, MA
  portland: ['USA', 'AUS'],
  manchester: ['GBR', 'USA'],
  georgia: ['USA'],             // Country vs U.S. state (only USA is in catalog)
  paris: ['FRA', 'USA'],
  dublin: ['IRL', 'USA'],
  birmingham: ['GBR', 'USA'],
};

export function getCountryByCode(code?: string | null): CountryInfo | undefined {
  if (!code) return undefined;
  const clean = code.trim().toUpperCase();
  return SUPPORTED_COUNTRIES.find((c) => c.code === clean || c.iso2 === clean);
}

export function getCountryByName(name?: string | null): CountryInfo | undefined {
  if (!name) return undefined;
  const clean = name.trim().toLowerCase();
  return SUPPORTED_COUNTRIES.find(
    (c) => c.name.toLowerCase() === clean || c.code.toLowerCase() === clean || c.iso2.toLowerCase() === clean
  );
}

export interface MarketResolutionResult {
  status: 'exact' | 'ambiguous' | 'unknown';
  country?: CountryInfo;
  city?: string;
  candidates: CountryInfo[];
  reason: string;
}

/**
 * Parses a free-text market string (e.g. "Mumbai, India", "Singapore", "London")
 * into a deterministic country resolution. Never silently guesses when ambiguous.
 */
export function resolveCountryFromMarketInput(rawMarket?: string | null): MarketResolutionResult {
  const input = (rawMarket || '').trim();
  if (!input || input.toLowerCase() === 'domestic' || input.toLowerCase() === 'global') {
    return {
      status: 'unknown',
      candidates: [],
      reason: 'No specific country was provided.',
    };
  }

  // Split "City, Country" style inputs
  const parts = input.split(',').map((p) => p.trim()).filter(Boolean);
  const lastPart = parts[parts.length - 1];
  const cityPart = parts.length > 1 ? parts.slice(0, -1).join(', ') : undefined;

  // 1) Try exact country name / ISO-2 / ISO-3 match on the trailing segment first
  const exactCountry = getCountryByName(lastPart);
  if (exactCountry) {
    return {
      status: 'exact',
      country: exactCountry,
      city: cityPart,
      candidates: [exactCountry],
      reason: `Matched country "${exactCountry.name}" (${exactCountry.code}) directly.`,
    };
  }

  // 2) Try exact match on whole string
  const wholeMatch = SUPPORTED_COUNTRIES.find(
    (c) =>
      c.name.toLowerCase() === input.toLowerCase() ||
      c.code.toLowerCase() === input.toLowerCase() ||
      c.iso2.toLowerCase() === input.toLowerCase()
  );
  if (wholeMatch) {
    return {
      status: 'exact',
      country: wholeMatch,
      candidates: [wholeMatch],
      reason: `Matched country "${wholeMatch.name}" (${wholeMatch.code}) directly.`,
    };
  }

  // 3) Check explicitly ambiguous city tokens when no country was given
  const normalized = input.toLowerCase();
  if (parts.length === 1 && AMBIGUOUS_TOKENS[normalized]) {
    const candidates = AMBIGUOUS_TOKENS[normalized]
      .map((code) => getCountryByCode(code))
      .filter((c): c is CountryInfo => Boolean(c));
    if (candidates.length > 1) {
      return {
        status: 'ambiguous',
        city: input,
        candidates,
        reason: `"${input}" exists in multiple countries (${candidates.map((c) => c.name).join(', ')}). Please select the country explicitly.`,
      };
    }
  }

  // 4) Check aliases across all countries
  const matches = SUPPORTED_COUNTRIES.filter((c) =>
    c.aliases.some((alias) => {
      if (normalized === alias) return true;
      // Word-boundary match for longer alias names
      if (alias.length >= 4) {
        const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`\\b${escaped}\\b`, 'i').test(input);
      }
      return false;
    })
  );

  if (matches.length === 1) {
    const matched = matches[0];
    const inferredCity =
      cityPart ||
      (matched.name.toLowerCase() !== normalized && matched.code.toLowerCase() !== normalized
        ? input
        : undefined);
    return {
      status: 'exact',
      country: matched,
      city: inferredCity,
      candidates: [matched],
      reason: `Matched "${input}" to ${matched.name} (${matched.code}).`,
    };
  }

  if (matches.length > 1) {
    return {
      status: 'ambiguous',
      city: cityPart || input,
      candidates: matches,
      reason: `"${input}" matches multiple countries (${matches.map((c) => c.name).join(', ')}). Please select the country explicitly.`,
    };
  }

  return {
    status: 'unknown',
    city: cityPart || input,
    candidates: [],
    reason: `Could not map "${input}" to a supported country code. Please select a country manually.`,
  };
}

export function formatPrimaryMarket(city?: string, countryName?: string, fallbackMarket?: string): string {
  const cleanCity = (city || '').trim();
  const cleanCountry = (countryName || '').trim();
  if (cleanCity && cleanCountry) {
    // Avoid duplicating "Singapore, Singapore"
    if (cleanCity.toLowerCase() === cleanCountry.toLowerCase()) return cleanCountry;
    return `${cleanCity}, ${cleanCountry}`;
  }
  if (cleanCountry) return cleanCountry;
  if (cleanCity) return cleanCity;
  return (fallbackMarket || '').trim() || 'Unspecified Market';
}

export function isUnitedStatesCountry(countryCode?: string | null): boolean {
  return (countryCode || '').trim().toUpperCase() === 'USA';
}

export function validatePrimaryMarketInput(opts: {
  companyName: string;
  countryCode: string;
  city?: string;
}): { valid: boolean; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  if (!opts.companyName.trim()) {
    errors.companyName = 'Company name is required.';
  } else if (opts.companyName.trim().length > 120) {
    errors.companyName = 'Company name must be 120 characters or fewer.';
  }
  if (!opts.countryCode.trim()) {
    errors.countryCode = 'Please select a country for the primary market.';
  } else if (!getCountryByCode(opts.countryCode)) {
    errors.countryCode = `Unsupported country code: ${opts.countryCode}`;
  }
  if (opts.city && opts.city.trim().length > 80) {
    errors.city = 'City or region must be 80 characters or fewer.';
  }
  return { valid: Object.keys(errors).length === 0, errors };
}
