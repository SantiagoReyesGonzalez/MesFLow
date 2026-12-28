import { z } from 'zod';

export const ENTRY_KINDS = ['income', 'base_expense', 'variable_expense', 'savings'] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];

export const PAYMENT_METHODS = ['Banco', 'Nequi', 'Daviplata', 'Efectivo', 'Cesantías', 'Otro'] as const;

export const PeriodSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Formato de mes inválido (YYYY-MM)');
export const DateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato de fecha inválido (YYYY-MM-DD)');
export const CopAmountSchema = z.number().int('El monto debe ser en pesos enteros').nonnegative();
export const PositiveCopAmountSchema = z.number().int('El monto debe ser en pesos enteros').positive('El monto debe ser mayor a $0');

export interface HouseholdUser {
  id: string;
  email: string;
  display_name: string;
  role: 'admin' | 'member';
  is_active: number;
  created_at: string;
}

export interface Category {
  id: string;
  name: string;
  kind: EntryKind;
  icon: string;
  color: string;
  monthly_budget_cop: number | null;
  sort_order: number;
  is_archived: number;
  created_at: string;
}

export interface Subcategory {
  id: string;
  category_id: string;
  name: string;
  monthly_budget_cop: number | null;
  sort_order: number;
  is_archived: number;
  created_at: string;
}

export interface RecurringTemplate {
  id: string;
  category_id: string;
  subcategory_id: string | null;
  title: string;
  default_amount_cop: number;
  due_day: number;
  default_paid_by: string;
  is_active: number;
  sort_order: number;
  created_at: string;
}

export interface ChecklistItem {
  id: string;
  period_ym: string;
  template_id: string;
  expected_amount_cop: number;
  status: 'pending' | 'paid' | 'skipped';
  transaction_id: string | null;
  updated_at: string;
  // Joined template details
  title?: string;
  category_id?: string;
  subcategory_id?: string | null;
  due_day?: number;
  default_paid_by?: string;
  paid_amount_cop?: number | null;
  paid_date?: string | null;
  paid_by_name?: string | null;
}

export interface SavingsPocket {
  id: string;
  name: string;
  target_amount_cop: number;
  initial_balance_cop: number;
  is_property_equity: number;
  notes: string;
  sort_order: number;
  is_archived: number;
  created_at: string;
}

export interface TransactionRecord {
  id: string;
  period_ym: string;
  tx_date: string;
  kind: EntryKind;
  category_id: string;
  subcategory_id: string | null;
  pocket_id: string | null;
  pocket_direction: 1 | -1;
  amount_cop: number;
  description: string;
  payment_method: string | null;
  registered_by_user_id: string | null;
  registered_by_name: string;
  created_at: string;
  updated_at: string;
}

export interface GoalsSetting {
  chia_target_cop: number;
  emergency_target_cop: number;
  plan_start_ym: string;
  plan_end_ym: string;
  monthly_savings_target_cop: number;
}

export interface DriveStatus {
  connected: boolean;
  google_email: string | null;
  drive_folder_id: string | null;
  last_backup_at: string | null;
  last_backup_status: string | null;
  last_backup_error: string | null;
}

export interface MonthSummary {
  incomeCop: number;
  basePaidCop: number;
  basePendingCop: number;
  variableCop: number;
  savingsNetCop: number;
  savingsDepositsCop: number;
  committedCop: number;
  freeMoneyCop: number;
  semaphoreStatus: 'green' | 'yellow' | 'red';
}

export interface SubcategoryLeak {
  id: string;
  name: string;
  spentCop: number;
  prevMonthSpentCop: number;
  deltaVsPrevCop: number;
  budgetCop: number | null;
  budgetPct: number | null;
  alertLevel: 'ok' | 'warning' | 'over';
}

export interface CategoryLeak {
  id: string;
  name: string;
  kind: 'base_expense' | 'variable_expense';
  color: string;
  icon: string;
  spentCop: number;
  pendingCop: number;
  projectedCop: number;
  prevMonthSpentCop: number;
  deltaVsPrevCop: number;
  budgetCop: number | null;
  budgetPct: number | null;
  alertLevel: 'ok' | 'warning' | 'over';
  subcategories: SubcategoryLeak[];
}

export interface PocketSummary {
  id: string;
  name: string;
  targetAmountCop: number;
  initialBalanceCop: number;
  movementsNetCop: number;
  currentBalanceCop: number;
  progressPct: number;
  isPropertyEquity: boolean;
  notes: string;
  isArchived: boolean;
}

export interface GoalsProgress {
  pockets: PocketSummary[];
  liquidSavingsCop: number;
  propertyEquityCop: number;
  totalPatrimonyChiaCop: number;
  chiaTargetCop: number;
  chiaProgressPct: number;
  chiaRemainingCop: number;
  emergencyPocketCop: number;
  emergencyTargetCop: number;
  emergencyProgressPct: number;
  monthlySavingsTargetCop: number;
  planStartYm: string;
  planEndYm: string;
}

export interface MonthlyHistoryPoint {
  periodYm: string;
  label: string;
  incomeCop: number;
  baseExpenseCop: number;
  variableExpenseCop: number;
  savingsNetCop: number;
}

export interface DashboardData {
  periodYm: string;
  prevPeriodYm: string;
  summary: MonthSummary;
  leaks: CategoryLeak[];
  goals: GoalsProgress;
  history: MonthlyHistoryPoint[];
}

export interface BootstrapPayload {
  user: HouseholdUser;
  periodYm: string;
  oauthConfigured: boolean;
  driveStatus: DriveStatus;
  categories: Category[];
  subcategories: Subcategory[];
  templates: RecurringTemplate[];
  pockets: SavingsPocket[];
  goalsSetting: GoalsSetting;
  householdUsers: HouseholdUser[];
  checklist: ChecklistItem[];
  transactions: TransactionRecord[];
  dashboard: DashboardData;
}

// Validation schemas for API payloads
export const CreateTransactionSchema = z.object({
  tx_date: DateSchema,
  kind: z.enum(ENTRY_KINDS),
  category_id: z.string().min(1),
  subcategory_id: z.string().nullable().optional(),
  pocket_id: z.string().nullable().optional(),
  pocket_direction: z.union([z.literal(1), z.literal(-1)]).optional().default(1),
  amount_cop: PositiveCopAmountSchema,
  description: z.string().max(300).optional().default(''),
  payment_method: z.string().max(50).nullable().optional(),
});

export const UpdateTransactionSchema = CreateTransactionSchema.partial().refine(
  (d) => Object.keys(d).length > 0,
  'No hay campos para actualizar'
);

export const PayChecklistSchema = z.object({
  amount_cop: PositiveCopAmountSchema,
  tx_date: DateSchema,
  payment_method: z.string().max(50).nullable().optional(),
  description: z.string().max(300).optional(),
});

export const CreateCategorySchema = z.object({
  name: z.string().min(2).max(80),
  kind: z.enum(ENTRY_KINDS),
  icon: z.string().min(1).max(40).optional().default('Wallet'),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().default('#3b82f6'),
  monthly_budget_cop: CopAmountSchema.nullable().optional(),
  sort_order: z.number().int().optional().default(500),
  force: z.boolean().optional().default(false),
  add_to_checklist: z.boolean().optional().default(false),
  due_day: z.number().int().min(1).max(31).optional().default(10),
});

export const UpdateCategorySchema = z.object({
  name: z.string().min(2).max(80).optional(),
  kind: z.enum(ENTRY_KINDS).optional(),
  icon: z.string().min(1).max(40).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  monthly_budget_cop: CopAmountSchema.nullable().optional(),
  sort_order: z.number().int().optional(),
  is_archived: z.union([z.literal(0), z.literal(1)]).optional(),
});

export const CreateSubcategorySchema = z.object({
  category_id: z.string().min(1),
  name: z.string().min(2).max(80),
  monthly_budget_cop: CopAmountSchema.nullable().optional(),
  sort_order: z.number().int().optional().default(100),
  force: z.boolean().optional().default(false),
});

export const UpdateSubcategorySchema = z.object({
  name: z.string().min(2).max(80).optional(),
  monthly_budget_cop: CopAmountSchema.nullable().optional(),
  sort_order: z.number().int().optional(),
  is_archived: z.union([z.literal(0), z.literal(1)]).optional(),
});

export const CreateTemplateSchema = z.object({
  category_id: z.string().min(1),
  subcategory_id: z.string().nullable().optional(),
  title: z.string().min(2).max(100),
  default_amount_cop: CopAmountSchema,
  due_day: z.number().int().min(1).max(31).optional().default(1),
  default_paid_by: z.string().max(50).optional().default('Hogar'),
  is_active: z.union([z.literal(0), z.literal(1)]).optional().default(1),
  sort_order: z.number().int().optional().default(100),
});

export const UpdateTemplateSchema = CreateTemplateSchema.partial();

export const CreatePocketSchema = z.object({
  name: z.string().min(2).max(100),
  target_amount_cop: CopAmountSchema.optional().default(0),
  initial_balance_cop: CopAmountSchema.optional().default(0),
  is_property_equity: z.union([z.literal(0), z.literal(1)]).optional().default(0),
  notes: z.string().max(300).optional().default(''),
  sort_order: z.number().int().optional().default(100),
});

export const UpdatePocketSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  target_amount_cop: CopAmountSchema.optional(),
  initial_balance_cop: CopAmountSchema.optional(),
  is_property_equity: z.union([z.literal(0), z.literal(1)]).optional(),
  notes: z.string().max(300).optional(),
  sort_order: z.number().int().optional(),
  is_archived: z.union([z.literal(0), z.literal(1)]).optional(),
});

export const GoalsSettingSchema = z.object({
  chia_target_cop: PositiveCopAmountSchema,
  emergency_target_cop: PositiveCopAmountSchema,
  plan_start_ym: PeriodSchema,
  plan_end_ym: PeriodSchema,
  monthly_savings_target_cop: CopAmountSchema,
});

export const AddHouseholdUserSchema = z.object({
  email: z.string().email('Correo inválido').transform((v) => v.trim().toLowerCase()),
  display_name: z.string().min(2).max(60),
  role: z.enum(['admin', 'member']).optional().default('member'),
});

export const UpdateHouseholdUserSchema = z.object({
  display_name: z.string().min(2).max(60).optional(),
  role: z.enum(['admin', 'member']).optional(),
  is_active: z.union([z.literal(0), z.literal(1)]).optional(),
});

// Full Backup Schema (versioned for 5-10+ year portability)
export const BackupPayloadSchema = z.object({
  schema_version: z.literal(1),
  app: z.literal('MesFlow').optional().default('MesFlow'),
  exported_at: z.string(),
  allowed_users: z.array(
    z.object({
      id: z.string(),
      email: z.string().email(),
      display_name: z.string(),
      role: z.enum(['admin', 'member']),
      is_active: z.number().int().min(0).max(1),
      created_at: z.string(),
    })
  ),
  categories: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      kind: z.enum(ENTRY_KINDS),
      icon: z.string(),
      color: z.string(),
      monthly_budget_cop: z.number().int().nullable(),
      sort_order: z.number().int(),
      is_archived: z.number().int().min(0).max(1),
      created_at: z.string(),
    })
  ),
  subcategories: z.array(
    z.object({
      id: z.string(),
      category_id: z.string(),
      name: z.string(),
      monthly_budget_cop: z.number().int().nullable(),
      sort_order: z.number().int(),
      is_archived: z.number().int().min(0).max(1),
      created_at: z.string(),
    })
  ),
  recurring_templates: z.array(
    z.object({
      id: z.string(),
      category_id: z.string(),
      subcategory_id: z.string().nullable(),
      title: z.string(),
      default_amount_cop: z.number().int().nonnegative(),
      due_day: z.number().int().min(1).max(31),
      default_paid_by: z.string(),
      is_active: z.number().int().min(0).max(1),
      sort_order: z.number().int(),
      created_at: z.string(),
    })
  ),
  savings_pockets: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      target_amount_cop: z.number().int(),
      initial_balance_cop: z.number().int(),
      is_property_equity: z.number().int().min(0).max(1),
      notes: z.string(),
      sort_order: z.number().int(),
      is_archived: z.number().int().min(0).max(1),
      created_at: z.string(),
    })
  ),
  transactions: z.array(
    z.object({
      id: z.string(),
      period_ym: PeriodSchema,
      tx_date: DateSchema,
      kind: z.enum(ENTRY_KINDS),
      category_id: z.string(),
      subcategory_id: z.string().nullable(),
      pocket_id: z.string().nullable(),
      pocket_direction: z.union([z.literal(1), z.literal(-1)]),
      amount_cop: PositiveCopAmountSchema,
      description: z.string(),
      payment_method: z.string().nullable(),
      registered_by_user_id: z.string().nullable(),
      registered_by_name: z.string(),
      created_at: z.string(),
      updated_at: z.string(),
    })
  ),
  monthly_checklist: z.array(
    z.object({
      id: z.string(),
      period_ym: PeriodSchema,
      template_id: z.string(),
      expected_amount_cop: z.number().int().nonnegative(),
      status: z.enum(['pending', 'paid', 'skipped']),
      transaction_id: z.string().nullable(),
      updated_at: z.string(),
    })
  ),
  app_settings: z.array(
    z.object({
      key: z.string(),
      value_json: z.string(),
      updated_at: z.string(),
    })
  ),
});

export type BackupPayload = z.infer<typeof BackupPayloadSchema>;
