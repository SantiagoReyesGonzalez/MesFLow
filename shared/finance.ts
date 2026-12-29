import type {
  Category,
  CategoryLeak,
  ChecklistItem,
  GoalsProgress,
  GoalsSetting,
  MonthSummary,
  MonthlyHistoryPoint,
  PocketSummary,
  RecurringTemplate,
  SavingsPocket,
  Subcategory,
  SubcategoryLeak,
  TransactionRecord,
} from './types';

export const DEFAULT_GOALS: GoalsSetting = {
  chia_target_cop: 531_440_000,
  emergency_target_cop: 20_000_000,
  plan_start_ym: '2027-01',
  plan_end_ym: '2031-12',
  monthly_savings_target_cop: 2_500_000,
};

const MONTH_NAMES_ES = [
  'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun',
  'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic',
];

const MONTH_NAMES_FULL_ES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

export function shiftPeriod(periodYm: string, deltaMonths: number): string {
  const [yStr, mStr] = periodYm.split('-');
  const total = Number(yStr) * 12 + (Number(mStr) - 1) + deltaMonths;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function formatPeriodLabel(periodYm: string, full = true): string {
  const [yStr, mStr] = periodYm.split('-');
  const idx = Math.max(0, Math.min(11, Number(mStr) - 1));
  return full ? `${MONTH_NAMES_FULL_ES[idx]} ${yStr}` : `${MONTH_NAMES_ES[idx]} ${yStr.slice(2)}`;
}

export function getLastNPeriods(endPeriodYm: string, count: number): string[] {
  const result: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    result.push(shiftPeriod(endPeriodYm, -i));
  }
  return result;
}

export function currentBogotaDate(): string {
  // America/Bogota is always UTC-5 (no daylight saving time)
  const now = new Date(Date.now() - 5 * 60 * 60 * 1000);
  return now.toISOString().slice(0, 10);
}

export function currentBogotaPeriod(): string {
  return currentBogotaDate().slice(0, 7);
}

/**
 * Returns the default month MesFlow should open on:
 * if today is still before `plan_start_ym` (e.g. late Dec 2026 before Jan 2027),
 * open directly on `plan_start_ym`; otherwise open on the current Bogotá month.
 */
export function defaultActivePeriod(
  planStartYm = DEFAULT_GOALS.plan_start_ym,
  currentPeriod = currentBogotaPeriod()
): string {
  return currentPeriod < planStartYm ? planStartYm : currentPeriod;
}

export function formatCop(amount: number): string {
  const rounded = Math.round(amount);
  const abs = Math.abs(rounded);
  const formatted = new Intl.NumberFormat('es-CO', {
    maximumFractionDigits: 0,
  }).format(abs);
  return rounded < 0 ? `-$ ${formatted}` : `$ ${formatted}`;
}

export function computeAlertLevel(
  projectedCop: number,
  budgetCop: number | null,
  kind: 'base_expense' | 'variable_expense' = 'variable_expense'
): { budgetPct: number | null; alertLevel: 'ok' | 'warning' | 'over' } {
  if (budgetCop === null || budgetCop <= 0) {
    return { budgetPct: null, alertLevel: 'ok' };
  }
  const pct = Math.round((projectedCop / budgetCop) * 100);
  if (kind === 'base_expense') {
    // Fixed base bills sitting at 80–100% of their own planned budget are normal, not a leak.
    // Only alert when actual + pending strictly exceeds the monthly budget.
    return { budgetPct: pct, alertLevel: projectedCop > budgetCop ? 'over' : 'ok' };
  }
  if (projectedCop >= budgetCop) {
    return { budgetPct: pct, alertLevel: 'over' };
  }
  if (pct >= 80) {
    return { budgetPct: pct, alertLevel: 'warning' };
  }
  return { budgetPct: pct, alertLevel: 'ok' };
}

/**
 * Semáforo del Mes Actual:
 * Descuenta desde el día 1 los gastos base pendientes de la plantilla mensual,
 * evitando contar dos veces un gasto cuando pasa de Pendiente a Pagado.
 */
export function computeMonthSummary(
  transactions: Pick<TransactionRecord, 'kind' | 'amount_cop' | 'pocket_direction'>[],
  checklistItems: Pick<ChecklistItem, 'status' | 'expected_amount_cop'>[]
): MonthSummary {
  let incomeCop = 0;
  let basePaidCop = 0;
  let variableCop = 0;
  let savingsNetCop = 0;

  for (const tx of transactions) {
    if (tx.kind === 'income') {
      incomeCop += tx.amount_cop;
    } else if (tx.kind === 'base_expense') {
      basePaidCop += tx.amount_cop;
    } else if (tx.kind === 'variable_expense') {
      variableCop += tx.amount_cop;
    } else if (tx.kind === 'savings') {
      savingsNetCop += tx.amount_cop * tx.pocket_direction;
    }
  }

  let basePendingCop = 0;
  for (const item of checklistItems) {
    if (item.status === 'pending') {
      basePendingCop += item.expected_amount_cop;
    }
  }

  const savingsDepositsCop = Math.max(0, savingsNetCop);
  const committedCop = basePaidCop + basePendingCop + variableCop + savingsDepositsCop;
  const freeMoneyCop = incomeCop - committedCop;

  let semaphoreStatus: 'green' | 'yellow' | 'red' = 'green';
  if (freeMoneyCop < 0) {
    semaphoreStatus = 'red';
  } else if (freeMoneyCop < 500_000) {
    semaphoreStatus = 'yellow';
  }

  return {
    incomeCop,
    basePaidCop,
    basePendingCop,
    variableCop,
    savingsNetCop,
    savingsDepositsCop,
    committedCop,
    freeMoneyCop,
    semaphoreStatus,
  };
}

export function computeEffectiveCategoryBudget(
  cat: Pick<Category, 'id' | 'monthly_budget_cop'>,
  subcategories: Pick<Subcategory, 'category_id' | 'monthly_budget_cop' | 'is_archived'>[]
): { budgetCop: number | null; fromSubcategories: boolean } {
  let subSum = 0;
  let budgetedCount = 0;
  for (const sub of subcategories) {
    if (sub.category_id === cat.id && sub.is_archived === 0 && sub.monthly_budget_cop !== null && sub.monthly_budget_cop > 0) {
      subSum += sub.monthly_budget_cop;
      budgetedCount++;
    }
  }
  if (budgetedCount > 0) {
    return { budgetCop: subSum, fromSubcategories: true };
  }
  return { budgetCop: cat.monthly_budget_cop, fromSubcategories: false };
}

/**
 * Detector de Fugas y Topes por Categoría y Subcategoría vs. Mes Anterior.
 */
export function computeCategoryLeaks(
  categories: Category[],
  subcategories: Subcategory[],
  currentMonthTx: TransactionRecord[],
  prevMonthTx: TransactionRecord[],
  currentChecklist: ChecklistItem[],
  templates: RecurringTemplate[] = []
): CategoryLeak[] {
  const expenseCats = categories.filter(
    (c) => (c.kind === 'base_expense' || c.kind === 'variable_expense') && c.is_archived === 0
  );
  const templateById = new Map(templates.map((t) => [t.id, t]));

  const curCat = new Map<string, number>();
  const prevCat = new Map<string, number>();
  const curSub = new Map<string, number>();
  const prevSub = new Map<string, number>();
  const pendingCat = new Map<string, number>();

  for (const tx of currentMonthTx) {
    if (tx.kind === 'base_expense' || tx.kind === 'variable_expense') {
      curCat.set(tx.category_id, (curCat.get(tx.category_id) ?? 0) + tx.amount_cop);
      if (tx.subcategory_id) {
        curSub.set(tx.subcategory_id, (curSub.get(tx.subcategory_id) ?? 0) + tx.amount_cop);
      }
    }
  }

  for (const tx of prevMonthTx) {
    if (tx.kind === 'base_expense' || tx.kind === 'variable_expense') {
      prevCat.set(tx.category_id, (prevCat.get(tx.category_id) ?? 0) + tx.amount_cop);
      if (tx.subcategory_id) {
        prevSub.set(tx.subcategory_id, (prevSub.get(tx.subcategory_id) ?? 0) + tx.amount_cop);
      }
    }
  }

  for (const item of currentChecklist) {
    if (item.status === 'pending') {
      const catId = item.category_id ?? templateById.get(item.template_id)?.category_id;
      if (catId) {
        pendingCat.set(catId, (pendingCat.get(catId) ?? 0) + item.expected_amount_cop);
      }
    }
  }

  const results: CategoryLeak[] = expenseCats.map((cat) => {
    const spentCop = curCat.get(cat.id) ?? 0;
    const pendingCop = cat.kind === 'base_expense' ? (pendingCat.get(cat.id) ?? 0) : 0;
    const projectedCop = spentCop + pendingCop;
    const prevMonthSpentCop = prevCat.get(cat.id) ?? 0;
    const deltaVsPrevCop = spentCop - prevMonthSpentCop;
    const catKind = cat.kind as 'base_expense' | 'variable_expense';
    const effective = computeEffectiveCategoryBudget(cat, subcategories);
    const { budgetPct, alertLevel } = computeAlertLevel(projectedCop, effective.budgetCop, catKind);

    const catSubs: SubcategoryLeak[] = subcategories
      .filter((s) => s.category_id === cat.id && s.is_archived === 0)
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((sub) => {
        const sSpent = curSub.get(sub.id) ?? 0;
        const sPrev = prevSub.get(sub.id) ?? 0;
        const sAlert = computeAlertLevel(sSpent, sub.monthly_budget_cop, catKind);
        return {
          id: sub.id,
          name: sub.name,
          spentCop: sSpent,
          prevMonthSpentCop: sPrev,
          deltaVsPrevCop: sSpent - sPrev,
          budgetCop: sub.monthly_budget_cop,
          budgetPct: sAlert.budgetPct,
          alertLevel: sAlert.alertLevel,
        };
      });

    return {
      id: cat.id,
      name: cat.name,
      kind: cat.kind as 'base_expense' | 'variable_expense',
      color: cat.color,
      icon: cat.icon,
      spentCop,
      pendingCop,
      projectedCop,
      prevMonthSpentCop,
      deltaVsPrevCop,
      budgetCop: effective.budgetCop,
      budgetPct,
      alertLevel,
      subcategories: catSubs,
    };
  });

  // Sort: over-budget first, then warning, then variable expenses with biggest leak
  const rank = { over: 0, warning: 1, ok: 2 };
  return results.sort((a, b) => {
    if (rank[a.alertLevel] !== rank[b.alertLevel]) return rank[a.alertLevel] - rank[b.alertLevel];
    if (a.kind !== b.kind) return a.kind === 'variable_expense' ? -1 : 1;
    return b.deltaVsPrevCop - a.deltaVsPrevCop;
  });
}

/**
 * Bolsillos de Ahorro y Progreso hacia Meta Fondo de Emergencia + Casa Chía 2031.
 */
export function computeGoalsAndPockets(
  pockets: SavingsPocket[],
  allSavingsTransactions: Pick<TransactionRecord, 'kind' | 'pocket_id' | 'amount_cop' | 'pocket_direction'>[],
  goalsSetting: GoalsSetting
): GoalsProgress {
  const movementTotals = new Map<string, number>();
  for (const tx of allSavingsTransactions) {
    if (tx.kind === 'savings' && tx.pocket_id) {
      movementTotals.set(
        tx.pocket_id,
        (movementTotals.get(tx.pocket_id) ?? 0) + tx.amount_cop * tx.pocket_direction
      );
    }
  }

  const summaries: PocketSummary[] = pockets
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((p) => {
      const movementsNetCop = movementTotals.get(p.id) ?? 0;
      const currentBalanceCop = p.initial_balance_cop + movementsNetCop;
      const progressPct =
        p.target_amount_cop > 0
          ? Math.min(999, Math.round((currentBalanceCop / p.target_amount_cop) * 100))
          : 0;
      return {
        id: p.id,
        name: p.name,
        targetAmountCop: p.target_amount_cop,
        initialBalanceCop: p.initial_balance_cop,
        movementsNetCop,
        currentBalanceCop,
        progressPct,
        isPropertyEquity: p.is_property_equity === 1,
        notes: p.notes,
        isArchived: p.is_archived === 1,
      };
    });

  let liquidSavingsCop = 0;
  let propertyEquityCop = 0;
  let emergencyPocketCop = 0;

  for (const s of summaries) {
    if (s.isArchived) continue;
    if (s.isPropertyEquity) {
      propertyEquityCop += s.currentBalanceCop;
    } else {
      liquidSavingsCop += s.currentBalanceCop;
    }
    if (s.id === 'pock_emergencia' || s.name.toLowerCase().includes('emergencia')) {
      emergencyPocketCop += s.currentBalanceCop;
    }
  }

  const totalPatrimonyChiaCop = liquidSavingsCop + propertyEquityCop;
  const chiaProgressPct =
    goalsSetting.chia_target_cop > 0
      ? Math.min(999, Math.round((totalPatrimonyChiaCop / goalsSetting.chia_target_cop) * 1000) / 10)
      : 0;
  const chiaRemainingCop = Math.max(0, goalsSetting.chia_target_cop - totalPatrimonyChiaCop);
  const emergencyProgressPct =
    goalsSetting.emergency_target_cop > 0
      ? Math.min(999, Math.round((emergencyPocketCop / goalsSetting.emergency_target_cop) * 1000) / 10)
      : 0;

  return {
    pockets: summaries,
    liquidSavingsCop,
    propertyEquityCop,
    totalPatrimonyChiaCop,
    chiaTargetCop: goalsSetting.chia_target_cop,
    chiaProgressPct,
    chiaRemainingCop,
    emergencyPocketCop,
    emergencyTargetCop: goalsSetting.emergency_target_cop,
    emergencyProgressPct,
    monthlySavingsTargetCop: goalsSetting.monthly_savings_target_cop,
    planStartYm: goalsSetting.plan_start_ym,
    planEndYm: goalsSetting.plan_end_ym,
  };
}

export function buildMonthlyHistory(
  endPeriodYm: string,
  monthCount: number,
  rows: Array<{ period_ym: string; kind: string; total_cop: number }>
): MonthlyHistoryPoint[] {
  const periods = getLastNPeriods(endPeriodYm, monthCount);
  const bucket = new Map<string, MonthlyHistoryPoint>();
  for (const p of periods) {
    bucket.set(p, {
      periodYm: p,
      label: formatPeriodLabel(p, false),
      incomeCop: 0,
      baseExpenseCop: 0,
      variableExpenseCop: 0,
      savingsNetCop: 0,
    });
  }
  for (const row of rows) {
    const pt = bucket.get(row.period_ym);
    if (!pt) continue;
    if (row.kind === 'income') pt.incomeCop += row.total_cop;
    else if (row.kind === 'base_expense') pt.baseExpenseCop += row.total_cop;
    else if (row.kind === 'variable_expense') pt.variableExpenseCop += row.total_cop;
    else if (row.kind === 'savings') pt.savingsNetCop += row.total_cop;
  }
  return periods.map((p) => bucket.get(p)!);
}

/**
 * Escapes a single CSV field per RFC 4180 and neutralizes Excel formula injection.
 */
function escapeCsvCell(value: string | number | null | undefined, neutralizeFormula = true): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (neutralizeFormula && typeof value === 'string' && /^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const KIND_LABELS: Record<string, string> = {
  income: 'Ingreso',
  base_expense: 'Gasto Base',
  variable_expense: 'Gasto Variable',
  savings: 'Ahorro Bolsillo',
};

/**
 * Generates an Excel-ready UTF-8 BOM CSV with all MesFlow movements.
 */
export function generateMovementsCsv(
  transactions: TransactionRecord[],
  categoriesMap: Map<string, string>,
  subcategoriesMap: Map<string, string>,
  pocketsMap: Map<string, string>
): string {
  const header = [
    'ID',
    'Fecha',
    'Mes',
    'Tipo',
    'Categoria',
    'Subcategoria',
    'Bolsillo',
    'DireccionBolsillo',
    'MontoCOP',
    'Descripcion',
    'MedioPago',
    'RegistradoPor',
    'CreadoEn',
  ].join(',');

  const lines = transactions.map((tx) => {
    const dirLabel = tx.kind === 'savings' ? (tx.pocket_direction === 1 ? 'Abono' : 'Retiro') : '';
    return [
      escapeCsvCell(tx.id, false),
      escapeCsvCell(tx.tx_date, false),
      escapeCsvCell(tx.period_ym, false),
      escapeCsvCell(KIND_LABELS[tx.kind] ?? tx.kind, false),
      escapeCsvCell(categoriesMap.get(tx.category_id) ?? tx.category_id, true),
      escapeCsvCell(tx.subcategory_id ? (subcategoriesMap.get(tx.subcategory_id) ?? tx.subcategory_id) : '', true),
      escapeCsvCell(tx.pocket_id ? (pocketsMap.get(tx.pocket_id) ?? tx.pocket_id) : '', true),
      escapeCsvCell(dirLabel, false),
      escapeCsvCell(tx.amount_cop, false),
      escapeCsvCell(tx.description, true),
      escapeCsvCell(tx.payment_method ?? '', true),
      escapeCsvCell(tx.registered_by_name, true),
      escapeCsvCell(tx.created_at, false),
    ].join(',');
  });

  return '\uFEFF' + [header, ...lines].join('\r\n');
}
