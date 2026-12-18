import { app } from './app.js';
import { config } from './config.js';

app.listen(config.port, '127.0.0.1', () => {
  console.log(`Strategen API server listening on http://127.0.0.1:${config.port}`);
  console.log(
    `Providers configured — Gemini: ${Boolean(config.geminiApiKey)} (${config.geminiModel}), Alpha Vantage: ${Boolean(config.alphaVantageApiKey)}, FRED: ${Boolean(config.fredApiKey)}, World Bank: true (keyless)`
  );
});
