import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { GeminiTaskType, runGeminiAnalysis } from '../services/geminiService.js';

const router = Router();

const analysisSchema = z.object({
  company: z.object({
    name: z.string().min(1).max(120),
    industry: z.string().min(1).max(40),
    market: z.string().max(120).default('Domestic'),
    country: z.string().max(80).optional(),
    countryCode: z.string().max(8).optional(),
    region: z.string().max(80).optional(),
    city: z.string().max(80).optional(),
    currency: z.string().min(1).max(10),
    period: z.string().max(60),
  }),
  benchmarks: z
    .object({
      summaryNote: z.string().max(400).optional(),
      countrySpecificCount: z.number().int().min(0),
      regionSpecificCount: z.number().int().min(0),
      industryFallbackCount: z.number().int().min(0),
      anyFallbackUsed: z.boolean(),
      records: z
        .array(
          z.object({
            metric: z.string().max(80),
            displayName: z.string().max(120),
            low: z.number().finite(),
            mid: z.number().finite(),
            high: z.number().finite(),
            unit: z.string().max(40),
            matchedScope: z.string().max(24),
            fallbackUsed: z.boolean(),
            fallbackReason: z.string().max(300).nullable().optional(),
            source: z.string().max(240),
            observationPeriod: z.string().max(40),
            currency: z.string().max(10).nullable().optional(),
            confidence: z.string().max(20).optional(),
            geographicCoverage: z.string().max(200).optional(),
          })
        )
        .max(20),
    })
    .optional(),
  baseline: z.object({
    revenue: z.number().finite(),
    orders: z.number().finite(),
    customers: z.number().finite(),
    marketingCost: z.number().finite(),
    deliveryCost: z.number().finite(),
    variableCost: z.number().finite(),
    contribution: z.number().finite(),
    fixedCost: z.number().finite(),
    operatingProfit: z.number().finite(),
    grossMargin: z.number().finite(),
    operatingMargin: z.number().finite(),
  }),
  scenario: z
    .object({
      id: z.string().max(64),
      name: z.string().max(120),
      description: z.string().max(400),
      type: z.string().max(40),
      caseType: z.string().max(24),
      variableChanges: z
        .array(
          z.object({
            displayName: z.string().max(80),
            baselineValue: z.number().finite(),
            newValue: z.number().finite(),
            percentChange: z.number().finite(),
          })
        )
        .max(20),
      result: z.object({
        revenue: z.number().finite(),
        orders: z.number().finite(),
        customers: z.number().finite(),
        operatingProfit: z.number().finite(),
        grossMargin: z.number().finite(),
        operatingMargin: z.number().finite(),
        breakEvenPeriod: z.number().finite(),
        deltas: z.object({
          revenue: z.number().finite(),
          orders: z.number().finite(),
          customers: z.number().finite(),
          profit: z.number().finite(),
          margin: z.number().finite(),
        }),
      }),
      score: z
        .object({
          verdict: z.string().max(40),
          total: z.number().finite(),
          confidenceAdjustedTotal: z.number().finite(),
          confidencePenalty: z.number().finite(),
          financialReturn: z.number().finite(),
          growthPotential: z.number().finite(),
          riskScore: z.number().finite(),
        })
        .optional(),
      sensitivity: z
        .object({
          mostImpactful: z
            .object({
              displayName: z.string().max(80),
              impact: z.number().finite(),
              impactPercent: z.number().finite(),
            })
            .optional(),
          topVariables: z
            .array(
              z.object({
                displayName: z.string().max(80),
                impact: z.number().finite(),
                impactPercent: z.number().finite(),
              })
            )
            .max(12),
        })
        .optional(),
      risks: z
        .array(
          z.object({
            title: z.string().max(160),
            severity: z.string().max(20),
            description: z.string().max(600),
            confidence: z.string().max(20),
          })
        )
        .max(10)
        .optional(),
    })
    .optional(),
  scenariosSummary: z
    .array(
      z.object({
        name: z.string().max(120),
        type: z.string().max(40),
        caseType: z.string().max(24),
        revenueDelta: z.number().finite(),
        profitDelta: z.number().finite(),
        marginDelta: z.number().finite(),
        verdict: z.string().max(40).optional(),
        score: z.number().finite().optional(),
      })
    )
    .max(20)
    .optional(),
  macroContext: z
    .object({
      primaryCountry: z.string().max(80).optional(),
      geography: z.string().max(120).optional(),
      note: z.string().max(400).optional(),
      indicators: z
        .array(
          z.object({
            label: z.string().max(120),
            value: z.union([z.number().finite(), z.string().max(60)]),
            unit: z.string().max(40),
            date: z.string().max(30),
            source: z.string().max(160),
            geography: z.string().max(80).optional(),
          })
        )
        .max(12)
        .optional(),
      globalComparisonNote: z.string().max(400).optional(),
      globalComparisonIndicators: z
        .array(
          z.object({
            label: z.string().max(120),
            value: z.union([z.number().finite(), z.string().max(60)]),
            unit: z.string().max(40),
            date: z.string().max(30),
            source: z.string().max(160),
            geography: z.string().max(80).optional(),
          })
        )
        .max(12)
        .optional(),
    })
    .optional(),
});

function createTaskHandler(task: GeminiTaskType) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = analysisSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid request payload for AI analysis.',
          code: 'VALIDATION_ERROR',
          details: parsed.error.issues.slice(0, 5),
        });
        return;
      }
      const result = await runGeminiAnalysis(task, parsed.data);
      res.json(result);
    } catch (err) {
      next(err);
    }
  };
}

router.post('/recommendations', createTaskHandler('recommendations'));
router.post('/strategy-analysis', createTaskHandler('strategy_analysis'));
router.post('/scenario-interpretation', createTaskHandler('scenario_interpretation'));
router.post('/risk-opportunity', createTaskHandler('risk_opportunity'));
router.post('/business-report', createTaskHandler('business_report'));

export default router;
