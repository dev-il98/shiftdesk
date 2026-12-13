import { db } from '../db/knex';
import { HttpError } from '../lib/errors';
import type { OvertimeRule } from './overtime';

export interface StoredRule extends OvertimeRule {
  id: number;
  name: string;
}

export function mapRule(r: any): StoredRule {
  return {
    id: r.id,
    name: r.name,
    dailyThresholdMin: r.daily_threshold_min,
    weeklyThresholdMin: r.weekly_threshold_min,
    multiplier: Number(r.multiplier),
  };
}

export async function getActiveRule(): Promise<StoredRule> {
  const row = await db('overtime_rules').where({ is_active: true }).first();
  if (!row) throw new HttpError(500, 'NO_ACTIVE_RULE', 'No active overtime rule is configured');
  return mapRule(row);
}
