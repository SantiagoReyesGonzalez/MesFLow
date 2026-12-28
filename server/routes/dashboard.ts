import {
  DEFAULT_GOALS,
  buildMonthlyHistory,
  computeCategoryLeaks,
  computeGoalsAndPockets,
  computeMonthSummary,
  getLastNPeriods,
  shiftPeriod,
} from '@shared/finance';
import type {
  Category,
  ChecklistItem,
  DashboardData,
  GoalsSetting,
  RecurringTemplate,
  SavingsPocket,
  Subcategory,
  TransactionRecord,
} from '@shared/types';
import { ensureChecklistForPeriod } from './checklist';

export async function loadGoalsSetting(env: Env): Promise<GoalsSetting> {
  const row = await env.DB.prepare(`SELECT value_json FROM app_settings WHERE key = 'goals' LIMIT 1`).first<{
    value_json: string;
  }>();
  if (!row) return DEFAULT_GOALS;
  try {
    return { ...DEFAULT_GOALS, ...(JSON.parse(row.value_json) as Partial<GoalsSetting>) };
  } catch {
    return DEFAULT_GOALS;
  }
}

export async function buildDashboardData(env: Env, periodYm: string): Promise<{
  dashboard: DashboardData;
  categories: Category[];
  subcategories: Subcategory[];
  templates: RecurringTemplate[];
  pockets: SavingsPocket[];
  goalsSetting: GoalsSetting;
  checklist: ChecklistItem[];
  transactions: TransactionRecord[];
}> {
  const goalsSetting = await loadGoalsSetting(env);
  await ensureChecklistForPeriod(env, periodYm, goalsSetting.plan_start_ym);
  const prevPeriodYm = shiftPeriod(periodYm, -1);
  const historyPeriods = getLastNPeriods(periodYm, 12);
  const startHistoryYm = historyPeriods[0];

  const [
    catRes,
    subRes,
    tplRes,
    pocketRes,
    curTxRes,
    prevTxRes,
    allSavingsRes,
    checklistRes,
    historyRes,
  ] = await Promise.all([
    env.DB.prepare(`SELECT * FROM categories ORDER BY sort_order, name`).all<Category>(),
    env.DB.prepare(`SELECT * FROM subcategories ORDER BY category_id, sort_order, name`).all<Subcategory>(),
    env.DB.prepare(`SELECT * FROM recurring_templates ORDER BY sort_order, title`).all<RecurringTemplate>(),
    env.DB.prepare(`SELECT * FROM savings_pockets ORDER BY sort_order, name`).all<SavingsPocket>(),
    env.DB.prepare(`SELECT * FROM transactions WHERE period_ym = ? ORDER BY tx_date DESC, created_at DESC`)
      .bind(periodYm)
      .all<TransactionRecord>(),
    env.DB.prepare(`SELECT * FROM transactions WHERE period_ym = ?`)
      .bind(prevPeriodYm)
      .all<TransactionRecord>(),
    env.DB.prepare(`SELECT kind, pocket_id, amount_cop, pocket_direction FROM transactions WHERE kind = 'savings' AND pocket_id IS NOT NULL`)
      .all<Pick<TransactionRecord, 'kind' | 'pocket_id' | 'amount_cop' | 'pocket_direction'>>(),
    env.DB.prepare(
      `SELECT mc.id, mc.period_ym, mc.template_id, mc.expected_amount_cop, mc.status, mc.transaction_id, mc.updated_at,
              rt.title, rt.category_id, rt.subcategory_id, rt.due_day, rt.default_paid_by,
              tx.amount_cop AS paid_amount_cop, tx.tx_date AS paid_date, tx.registered_by_name AS paid_by_name
       FROM monthly_checklist mc
       INNER JOIN recurring_templates rt ON rt.id = mc.template_id
       LEFT JOIN transactions tx ON tx.id = mc.transaction_id
       WHERE mc.period_ym = ?
       ORDER BY mc.status = 'paid', mc.status = 'skipped', rt.due_day ASC, rt.sort_order ASC`
    )
      .bind(periodYm)
      .all<ChecklistItem>(),
    env.DB.prepare(
      `SELECT period_ym, kind, SUM(CASE WHEN kind = 'savings' THEN amount_cop * pocket_direction ELSE amount_cop END) AS total_cop
       FROM transactions
       WHERE period_ym >= ? AND period_ym <= ?
       GROUP BY period_ym, kind`
    )
      .bind(startHistoryYm, periodYm)
      .all<{ period_ym: string; kind: string; total_cop: number }>(),
  ]);

  const summary = computeMonthSummary(curTxRes.results, checklistRes.results);
  const leaks = computeCategoryLeaks(
    catRes.results,
    subRes.results,
    curTxRes.results,
    prevTxRes.results,
    checklistRes.results,
    tplRes.results
  );
  const goals = computeGoalsAndPockets(pocketRes.results, allSavingsRes.results, goalsSetting);
  const history = buildMonthlyHistory(periodYm, 12, historyRes.results);

  return {
    dashboard: {
      periodYm,
      prevPeriodYm,
      summary,
      leaks,
      goals,
      history,
    },
    categories: catRes.results,
    subcategories: subRes.results,
    templates: tplRes.results,
    pockets: pocketRes.results,
    goalsSetting,
    checklist: checklistRes.results,
    transactions: curTxRes.results,
  };
}
