import { Router } from 'express';
import { FRED_INDICATORS, getAllFredIndicators, getFredSeries } from '../services/fredService.js';
import {
  compareCountries,
  getCountryHistory,
  getCountryMacroProfile,
  WORLD_BANK_COUNTRIES,
  WORLD_BANK_INDICATORS,
} from '../services/worldBankService.js';

const router = Router();

// ─── FRED Routes ──────────────────────────────────────────────────────────────

router.get('/fred/catalog', (_req, res) => {
  res.json({
    dataScope: 'macroeconomic_us',
    indicators: FRED_INDICATORS,
  });
});

router.get('/fred/indicators', async (req, res, next) => {
  try {
    const marketCountry = typeof req.query.marketCountry === 'string' ? req.query.marketCountry : undefined;
    const data = await getAllFredIndicators({ marketCountry });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get('/fred/series/:id', async (req, res, next) => {
  try {
    const start = typeof req.query.start === 'string' ? req.query.start : undefined;
    const end = typeof req.query.end === 'string' ? req.query.end : undefined;
    const limit = typeof req.query.limit === 'string' ? Number.parseInt(req.query.limit, 10) : undefined;
    const data = await getFredSeries(req.params.id, {
      start,
      end,
      limit: Number.isFinite(limit) ? limit : undefined,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

// ─── World Bank Routes (Keyless Public API) ───────────────────────────────────

router.get('/worldbank/catalog', (_req, res) => {
  res.json({
    dataScope: 'macroeconomic_country_level',
    distinctionNote:
      'Country-level macroeconomic indicators from World Bank Open Data (public, no API key). Separate from Strategen company-level industry benchmarks.',
    indicators: WORLD_BANK_INDICATORS,
    countries: WORLD_BANK_COUNTRIES,
  });
});

router.get('/worldbank/countries', async (req, res, next) => {
  try {
    const codes = typeof req.query.codes === 'string' ? req.query.codes : 'IND,USA,GBR,DEU,JPN';
    const indicator = typeof req.query.indicator === 'string' ? req.query.indicator : 'NY.GDP.MKTP.KD.ZG';
    const startYear = typeof req.query.startYear === 'string' ? Number.parseInt(req.query.startYear, 10) : undefined;
    const endYear = typeof req.query.endYear === 'string' ? Number.parseInt(req.query.endYear, 10) : undefined;
    const data = await compareCountries({
      codes,
      indicator,
      startYear: Number.isFinite(startYear) ? startYear : undefined,
      endYear: Number.isFinite(endYear) ? endYear : undefined,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get('/worldbank/history', async (req, res, next) => {
  try {
    const country = typeof req.query.country === 'string' ? req.query.country : 'IND';
    const indicator = typeof req.query.indicator === 'string' ? req.query.indicator : 'NY.GDP.MKTP.KD.ZG';
    const startYear = typeof req.query.startYear === 'string' ? Number.parseInt(req.query.startYear, 10) : undefined;
    const endYear = typeof req.query.endYear === 'string' ? Number.parseInt(req.query.endYear, 10) : undefined;
    const data = await getCountryHistory({
      country,
      indicator,
      startYear: Number.isFinite(startYear) ? startYear : undefined,
      endYear: Number.isFinite(endYear) ? endYear : undefined,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get('/worldbank/country-profile', async (req, res, next) => {
  try {
    const country = typeof req.query.country === 'string' ? req.query.country : '';
    if (!country.trim()) {
      res.status(400).json({
        error: 'Provide an ISO-3 country code via ?country=IND.',
        code: 'VALIDATION_ERROR',
        provider: 'World Bank',
      });
      return;
    }
    const startYear = typeof req.query.startYear === 'string' ? Number.parseInt(req.query.startYear, 10) : undefined;
    const endYear = typeof req.query.endYear === 'string' ? Number.parseInt(req.query.endYear, 10) : undefined;
    const data = await getCountryMacroProfile({
      country,
      startYear: Number.isFinite(startYear) ? startYear : undefined,
      endYear: Number.isFinite(endYear) ? endYear : undefined,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

export default router;
