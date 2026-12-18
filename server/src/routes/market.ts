import { Router } from 'express';
import {
  getDailySeries,
  getGlobalQuote,
  getRateLimitStatus,
  MARKET_PRESETS,
  searchSymbols,
} from '../services/alphaVantageService.js';

const router = Router();

router.get('/presets', (_req, res) => {
  res.json({
    source: 'Curated market reference tickers',
    presets: MARKET_PRESETS,
    rateLimit: getRateLimitStatus(),
  });
});

router.get('/daily', async (req, res, next) => {
  try {
    const symbol = String(req.query.symbol || 'SPY');
    const data = await getDailySeries(symbol);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get('/quote', async (req, res, next) => {
  try {
    const symbol = String(req.query.symbol || 'SPY');
    const data = await getGlobalQuote(symbol);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get('/search', async (req, res, next) => {
  try {
    const keywords = String(req.query.keywords || '');
    const data = await searchSymbols(keywords);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

export default router;
