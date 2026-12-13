import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/knex';
import { requireRole } from '../middleware/auth';
import { getActiveRule, mapRule } from '../services/rules';

export const rulesRouter = Router();

const RuleBody = z.object({
  name: z.string().trim().min(1).max(120),
  dailyThresholdMin: z.number().int().min(1).max(1440),
  weeklyThresholdMin: z.number().int().min(1).max(10080),
  multiplier: z.number().min(1).max(5).default(1.5),
});

rulesRouter.get('/active', async (_req, res) => {
  res.json({ rule: await getActiveRule() });
});

// Rules are versioned: publishing a new one retires the old one rather than editing it.
rulesRouter.put('/active', requireRole('admin'), async (req, res) => {
  const b = RuleBody.parse(req.body);
  const row = await db.transaction(async (trx) => {
    await trx('overtime_rules').where({ is_active: true }).update({ is_active: false });
    const [created] = await trx('overtime_rules')
      .insert({
        name: b.name,
        daily_threshold_min: b.dailyThresholdMin,
        weekly_threshold_min: b.weeklyThresholdMin,
        multiplier: b.multiplier,
        is_active: true,
      })
      .returning('*');
    return created;
  });
  res.json({ rule: mapRule(row) });
});
