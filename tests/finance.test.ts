import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GOALS,
  buildMonthlyHistory,
  computeCategoryLeaks,
  computeEffectiveCategoryBudget,
  computeGoalsAndPockets,
  computeMonthSummary,
  defaultActivePeriod,
  generateMovementsCsv,
  shiftPeriod,
} from '../shared/finance';
import {
  BackupPayloadSchema,
  type Category,
  type ChecklistItem,
  type SavingsPocket,
  type Subcategory,
  type TransactionRecord,
} from '../shared/types';

const nowIso = '2027-01-15T12:00:00Z';

function makeCat(partial: Partial<Category> & Pick<Category, 'id' | 'name' | 'kind'>): Category {
  return {
    icon: 'Wallet',
    color: '#3b82f6',
    monthly_budget_cop: null,
    sort_order: 1,
    is_archived: 0,
    created_at: nowIso,
    ...partial,
  };
}

function makeSub(partial: Partial<Subcategory> & Pick<Subcategory, 'id' | 'category_id' | 'name'>): Subcategory {
  return {
    monthly_budget_cop: null,
    sort_order: 1,
    is_archived: 0,
    created_at: nowIso,
    ...partial,
  };
}

function makeTx(
  partial: Partial<TransactionRecord> & Pick<TransactionRecord, 'id' | 'kind' | 'category_id' | 'amount_cop'>
): TransactionRecord {
  return {
    period_ym: '2027-01',
    tx_date: '2027-01-10',
    subcategory_id: null,
    pocket_id: null,
    pocket_direction: 1,
    description: '',
    payment_method: 'Banco',
    registered_by_user_id: 'usr_santiago',
    registered_by_name: 'Santiago',
    created_at: nowIso,
    updated_at: nowIso,
    ...partial,
  };
}

describe('MesFlow shared finance calculations', () => {
  it('shifts YYYY-MM periods correctly across year boundaries', () => {
    expect(shiftPeriod('2027-01', -1)).toBe('2026-12');
    expect(shiftPeriod('2026-12', 1)).toBe('2027-01');
    expect(shiftPeriod('2027-03', 12)).toBe('2028-03');
  });

  it('defaults active period to plan_start_ym when today is before plan start', () => {
    expect(defaultActivePeriod('2027-01', '2026-12')).toBe('2027-01');
    expect(defaultActivePeriod('2027-01', '2027-01')).toBe('2027-01');
    expect(defaultActivePeriod('2027-01', '2027-05')).toBe('2027-05');
  });

  it('computes Semáforo del Mes accurately without double-counting paid checklist bills', () => {
    const txsBefore = [
      makeTx({ id: 't1', kind: 'income', category_id: 'inc', amount_cop: 5_152_000 }),
      makeTx({ id: 't2', kind: 'variable_expense', category_id: 'var', amount_cop: 250_000 }),
      makeTx({ id: 't3', kind: 'savings', category_id: 'sav', pocket_id: 'p1', amount_cop: 1_000_000 }),
    ];
    const checklistBefore: Pick<ChecklistItem, 'status' | 'expected_amount_cop'>[] = [
      { status: 'pending', expected_amount_cop: 130_000 }, // Enel
      { status: 'pending', expected_amount_cop: 900_000 }, // Mercado
    ];

    const s1 = computeMonthSummary(txsBefore, checklistBefore);
    expect(s1.incomeCop).toBe(5_152_000);
    expect(s1.basePaidCop).toBe(0);
    expect(s1.basePendingCop).toBe(1_030_000);
    expect(s1.variableCop).toBe(250_000);
    expect(s1.savingsNetCop).toBe(1_000_000);
    expect(s1.freeMoneyCop).toBe(5_152_000 - (1_030_000 + 250_000 + 1_000_000));
    expect(s1.semaphoreStatus).toBe('green');

    // Now Enel arrives for exact $130.000 and is marked paid
    const txsAfter = [
      ...txsBefore,
      makeTx({ id: 't4', kind: 'base_expense', category_id: 'base', amount_cop: 130_000 }),
    ];
    const checklistAfter: Pick<ChecklistItem, 'status' | 'expected_amount_cop'>[] = [
      { status: 'paid', expected_amount_cop: 130_000 },
      { status: 'pending', expected_amount_cop: 900_000 },
    ];
    const s2 = computeMonthSummary(txsAfter, checklistAfter);
    expect(s2.basePaidCop).toBe(130_000);
    expect(s2.basePendingCop).toBe(900_000);
    expect(s2.freeMoneyCop).toBe(s1.freeMoneyCop); // Zero double-counting!
  });

  it('switches semaphore to yellow and red when free money drops', () => {
    const yellow = computeMonthSummary(
      [
        makeTx({ id: '1', kind: 'income', category_id: 'i', amount_cop: 1_000_000 }),
        makeTx({ id: '2', kind: 'variable_expense', category_id: 'v', amount_cop: 600_000 }),
      ],
      []
    );
    expect(yellow.semaphoreStatus).toBe('yellow');

    const red = computeMonthSummary(
      [
        makeTx({ id: '1', kind: 'income', category_id: 'i', amount_cop: 1_000_000 }),
        makeTx({ id: '2', kind: 'variable_expense', category_id: 'v', amount_cop: 1_100_000 }),
      ],
      []
    );
    expect(red.freeMoneyCop).toBe(-100_000);
    expect(red.semaphoreStatus).toBe('red');
  });

  it('detects category leaks with 80% warning, 100%+ over alert, and previous month delta', () => {
    const categories = [
      makeCat({ id: 'c_food', name: 'Domicilios', kind: 'variable_expense', monthly_budget_cop: 300_000 }),
      makeCat({ id: 'c_ocio', name: 'Ocio', kind: 'variable_expense', monthly_budget_cop: 200_000 }),
      makeCat({ id: 'c_base', name: 'Servicios', kind: 'base_expense', monthly_budget_cop: 400_000 }),
    ];
    const subcategories = [
      makeSub({ id: 's_dom', category_id: 'c_food', name: 'Rappi', monthly_budget_cop: 100_000 }),
    ];
    const curTx = [
      makeTx({ id: '1', kind: 'variable_expense', category_id: 'c_food', subcategory_id: 's_dom', amount_cop: 350_000 }),
      makeTx({ id: '2', kind: 'variable_expense', category_id: 'c_ocio', amount_cop: 165_000 }),
      makeTx({ id: '3', kind: 'base_expense', category_id: 'c_base', amount_cop: 200_000 }),
    ];
    const prevTx = [
      makeTx({ id: 'p1', period_ym: '2026-12', kind: 'variable_expense', category_id: 'c_food', subcategory_id: 's_dom', amount_cop: 170_000 }),
      makeTx({ id: 'p2', period_ym: '2026-12', kind: 'variable_expense', category_id: 'c_ocio', amount_cop: 200_000 }),
    ];
    const checklist: ChecklistItem[] = [
      {
        id: 'ck1',
        period_ym: '2027-01',
        template_id: 'tpl1',
        expected_amount_cop: 100_000,
        status: 'pending',
        transaction_id: null,
        updated_at: nowIso,
        category_id: 'c_base',
      },
    ];

    const leaks = computeCategoryLeaks(categories, subcategories, curTx, prevTx, checklist);
    const food = leaks.find((l) => l.id === 'c_food')!;
    const ocio = leaks.find((l) => l.id === 'c_ocio')!;
    const base = leaks.find((l) => l.id === 'c_base')!;

    expect(food.alertLevel).toBe('over');
    expect(food.deltaVsPrevCop).toBe(180_000);
    expect(food.subcategories[0].alertLevel).toBe('over');
    expect(ocio.alertLevel).toBe('warning');
    expect(ocio.deltaVsPrevCop).toBe(-35_000);
    expect(base.projectedCop).toBe(300_000); // 200k paid + 100k pending
    expect(base.alertLevel).toBe('ok');
    expect(leaks[0].id).toBe('c_food'); // Over-budget sorted first
  });

  it('derives category monthly budget automatically as the sum of active budgeted subcategories', () => {
    const transport = makeCat({ id: 'c_tr', name: 'Transporte', kind: 'base_expense', monthly_budget_cop: 350_000 });
    const subs = [
      makeSub({ id: 's1', category_id: 'c_tr', name: 'GPS', monthly_budget_cop: 45_000 }),
      makeSub({ id: 's2', category_id: 'c_tr', name: 'Transmilenio', monthly_budget_cop: 160_000 }),
      makeSub({ id: 's3', category_id: 'c_tr', name: 'Archivada', monthly_budget_cop: 999_000, is_archived: 1 }),
    ];
    const eff = computeEffectiveCategoryBudget(transport, subs);
    expect(eff.fromSubcategories).toBe(true);
    expect(eff.budgetCop).toBe(205_000);

    // Category without budgeted subcategories keeps its manual budget
    const noSubBudget = computeEffectiveCategoryBudget(transport, [
      makeSub({ id: 's4', category_id: 'c_tr', name: 'Sin tope', monthly_budget_cop: null }),
    ]);
    expect(noSubBudget.fromSubcategories).toBe(false);
    expect(noSubBudget.budgetCop).toBe(350_000);
  });

  it('does not trigger false warning alerts for planned base expenses within 100% of budget', () => {
    const edu = makeCat({ id: 'c_edu', name: 'Educación', kind: 'base_expense', monthly_budget_cop: 600_000 });
    const pendingChecklist: ChecklistItem[] = [
      {
        id: 'ck_edu',
        period_ym: '2027-01',
        template_id: 'tpl_edu',
        expected_amount_cop: 500_000, // 83% planned base expense
        status: 'pending',
        transaction_id: null,
        updated_at: nowIso,
        category_id: 'c_edu',
      },
    ];
    const leaksOk = computeCategoryLeaks([edu], [], [], [], pendingChecklist);
    expect(leaksOk[0].budgetPct).toBe(83);
    expect(leaksOk[0].alertLevel).toBe('ok');

    // Only triggers 'over' if projected strictly exceeds 600k
    const leaksOver = computeCategoryLeaks(
      [edu],
      [],
      [makeTx({ id: 'tx_extra', kind: 'base_expense', category_id: 'c_edu', amount_cop: 150_000 })],
      [],
      pendingChecklist
    );
    expect(leaksOver[0].projectedCop).toBe(650_000);
    expect(leaksOver[0].alertLevel).toBe('over');
  });

  it('computes liquid vs property equity pockets and Chía 2031 progress', () => {
    const pockets: SavingsPocket[] = [
      {
        id: 'pock_emergencia',
        name: 'Fondo de Emergencia Familiar',
        target_amount_cop: 20_000_000,
        initial_balance_cop: 0,
        is_property_equity: 0,
        notes: '',
        sort_order: 1,
        is_archived: 0,
        created_at: nowIso,
      },
      {
        id: 'pock_cdts_chia',
        name: 'CDTs Casa Chía',
        target_amount_cop: 400_000_000,
        initial_balance_cop: 5_000_000,
        is_property_equity: 0,
        notes: '',
        sort_order: 2,
        is_archived: 0,
        created_at: nowIso,
      },
      {
        id: 'pock_apto_soacha',
        name: 'Apartamento San Carlos',
        target_amount_cop: 93_730_000,
        initial_balance_cop: 93_730_000,
        is_property_equity: 1,
        notes: '',
        sort_order: 3,
        is_archived: 0,
        created_at: nowIso,
      },
    ];

    const txs = [
      makeTx({ id: 's1', kind: 'savings', category_id: 'sav', pocket_id: 'pock_emergencia', pocket_direction: 1, amount_cop: 5_000_000 }),
      makeTx({ id: 's2', kind: 'savings', category_id: 'sav', pocket_id: 'pock_emergencia', pocket_direction: -1, amount_cop: 1_000_000 }),
      makeTx({ id: 's3', kind: 'savings', category_id: 'sav', pocket_id: 'pock_cdts_chia', pocket_direction: 1, amount_cop: 10_000_000 }),
    ];

    const progress = computeGoalsAndPockets(pockets, txs, DEFAULT_GOALS);
    expect(progress.emergencyPocketCop).toBe(4_000_000);
    expect(progress.emergencyProgressPct).toBe(20);
    expect(progress.liquidSavingsCop).toBe(19_000_000);
    expect(progress.propertyEquityCop).toBe(93_730_000);
    expect(progress.totalPatrimonyChiaCop).toBe(112_730_000);
    expect(progress.chiaRemainingCop).toBe(531_440_000 - 112_730_000);
  });

  it('builds continuous 12-month history series filling empty months with zero', () => {
    const history = buildMonthlyHistory('2027-03', 3, [
      { period_ym: '2027-01', kind: 'income', total_cop: 5_600_000 },
      { period_ym: '2027-03', kind: 'variable_expense', total_cop: 300_000 },
    ]);
    expect(history).toHaveLength(3);
    expect(history[0].periodYm).toBe('2027-01');
    expect(history[0].incomeCop).toBe(5_600_000);
    expect(history[1].periodYm).toBe('2027-02');
    expect(history[1].incomeCop).toBe(0);
    expect(history[2].variableExpenseCop).toBe(300_000);
  });

  it('generates UTF-8 BOM CSV with escaped quotes and formula-injection neutralization', () => {
    const txs = [
      makeTx({
        id: 'tx_1',
        kind: 'variable_expense',
        category_id: 'c_food',
        subcategory_id: 's_dom',
        amount_cop: 48_500,
        description: '=SUM(A1:A2), pizza "especial"',
        payment_method: 'Nequi',
      }),
    ];
    const csv = generateMovementsCsv(
      txs,
      new Map([['c_food', 'Domicilios y Salidas']]),
      new Map([['s_dom', 'Domicilios']]),
      new Map()
    );
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('Categoria,Subcategoria');
    expect(csv).toContain(`"'=SUM(A1:A2), pizza ""especial"""`);
    expect(csv).toContain('48500');
  });

  it('validates backup JSON payload round-trip cleanly with Zod', () => {
    const payload = {
      schema_version: 1,
      app: 'MesFlow',
      exported_at: nowIso,
      allowed_users: [
        {
          id: 'usr_santiago',
          email: 'blenderparatodos@gmail.com',
          display_name: 'Santiago',
          role: 'admin',
          is_active: 1,
          created_at: nowIso,
        },
      ],
      categories: [makeCat({ id: 'c1', name: 'Mercado', kind: 'base_expense', monthly_budget_cop: 900_000 })],
      subcategories: [makeSub({ id: 's1', category_id: 'c1', name: 'Supermercado' })],
      recurring_templates: [],
      savings_pockets: [],
      transactions: [makeTx({ id: 't1', kind: 'base_expense', category_id: 'c1', amount_cop: 100_000 })],
      monthly_checklist: [],
      app_settings: [{ key: 'goals', value_json: JSON.stringify(DEFAULT_GOALS), updated_at: nowIso }],
    };

    const parsed = BackupPayloadSchema.safeParse(payload);
    expect(parsed.success).toBe(true);
    expect(() => BackupPayloadSchema.parse({ ...payload, schema_version: 2 })).toThrow();
  });
});
