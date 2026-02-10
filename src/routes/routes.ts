import { Router, type Request, type Response } from 'express';
import { getRates } from '../services/rate-service';
import { CarrierError, isCarrierError } from '../errors';
import { rateRequestSchema } from '../domain/rates';

const router = Router();

/** POST /rates — body: RateRequest (origin, destination, packages, optional serviceLevel). */
router.post('/rates', async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = rateRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: parsed.error.message,
        details: parsed.error.flatten(),
      });
      return;
    }

    const carrierId = typeof req.query.carrier === 'string' ? req.query.carrier : undefined;
    const result = await getRates(parsed.data, carrierId);
    res.json(result);
  } catch (e) {
    if (isCarrierError(e)) {
      const status = e.statusCode && e.statusCode >= 400 && e.statusCode < 600
        ? e.statusCode
        : e.code === 'VALIDATION_ERROR'
          ? 400
          : e.code === 'AUTH_FAILURE'
            ? 401
            : e.code === 'RATE_LIMITED'
              ? 429
              : 502;
      res.status(status).json(e.toJSON());
      return;
    }
    res.status(500).json({
      error: 'UNKNOWN',
      message: e instanceof Error ? e.message : 'Internal server error',
    });
  }
});

/** GET /health — for readiness. */
router.get('/health', (_req: Request, res: Response): void => {
  res.json({ status: 'ok' });
});

export default router;
