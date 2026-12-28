-- MesFlow Idempotent Seed (Santiago & Laura Household)
-- All values are editable from the app UI.

-- Initial Admin User
INSERT OR IGNORE INTO allowed_users (id, email, display_name, role, is_active)
VALUES ('usr_santiago', 'blenderparatodos@gmail.com', 'Santiago', 'admin', 1);

-- Categories: Income
INSERT OR IGNORE INTO categories (id, name, kind, icon, color, monthly_budget_cop, sort_order) VALUES
  ('cat_inc_salarios', 'Salarios del Hogar', 'income', 'Briefcase', '#10b981', NULL, 10),
  ('cat_inc_prestaciones', 'Primas y Cesantías', 'income', 'Landmark', '#059669', NULL, 20),
  ('cat_inc_extra', 'Ingresos Extra / Consultoría', 'income', 'Sparkles', '#14b8a6', NULL, 30);

-- Categories: Base Expenses (fixed/essential)
INSERT OR IGNORE INTO categories (id, name, kind, icon, color, monthly_budget_cop, sort_order) VALUES
  ('cat_base_servicios', 'Servicios y Vivienda', 'base_expense', 'Home', '#3b82f6', 650000, 100),
  ('cat_base_mercado', 'Alimentación Base', 'base_expense', 'ShoppingCart', '#2563eb', 1200000, 110),
  ('cat_base_hijos', 'Hijos (Emmanuel y Bebé)', 'base_expense', 'Baby', '#6366f1', 1100000, 120),
  ('cat_base_educacion', 'Educación y Carrera', 'base_expense', 'GraduationCap', '#8b5cf6', 600000, 130),
  ('cat_base_transporte', 'Transporte y Trabajo', 'base_expense', 'Bus', '#0ea5e9', 350000, 140);

-- Categories: Variable / Leak Expenses
INSERT OR IGNORE INTO categories (id, name, kind, icon, color, monthly_budget_cop, sort_order) VALUES
  ('cat_var_comida_fuera', 'Domicilios y Salidas a Comer', 'variable_expense', 'UtensilsCrossed', '#f59e0b', 350000, 200),
  ('cat_var_ocio_compras', 'Compras, Ocio y Suscripciones', 'variable_expense', 'ShoppingBag', '#f97316', 300000, 210),
  ('cat_var_otros', 'Imprevistos y Otros', 'variable_expense', 'AlertCircle', '#ef4444', 200000, 220);

-- Categories: Savings
INSERT OR IGNORE INTO categories (id, name, kind, icon, color, monthly_budget_cop, sort_order) VALUES
  ('cat_sav_aportes', 'Aportes a Bolsillos de Ahorro', 'savings', 'PiggyBank', '#0d9488', NULL, 300);

-- Subcategories: Income
INSERT OR IGNORE INTO subcategories (id, category_id, name, monthly_budget_cop, sort_order) VALUES
  ('sub_sueldo_santiago', 'cat_inc_salarios', 'Sueldo Santiago', NULL, 10),
  ('sub_sueldo_laura', 'cat_inc_salarios', 'Sueldo Laura', NULL, 20),
  ('sub_primas', 'cat_inc_prestaciones', 'Prima Junio / Diciembre', NULL, 10),
  ('sub_cesantias_ingreso', 'cat_inc_prestaciones', 'Cesantías e Intereses', NULL, 20),
  ('sub_b2b_sql', 'cat_inc_extra', 'Consultoría SQL / Automatización', NULL, 10),
  ('sub_otros_ingresos', 'cat_inc_extra', 'Otros Ingresos', NULL, 20);

-- Subcategories: Base Expenses
INSERT OR IGNORE INTO subcategories (id, category_id, name, monthly_budget_cop, sort_order) VALUES
  ('sub_enel', 'cat_base_servicios', 'Energía Enel', 150000, 10),
  ('sub_vanti', 'cat_base_servicios', 'Gas Vanti', 60000, 20),
  ('sub_acueducto', 'cat_base_servicios', 'Acueducto', 100000, 30),
  ('sub_claro', 'cat_base_servicios', 'Internet y Móvil Claro', 130000, 40),
  ('sub_admin_soacha', 'cat_base_servicios', 'Administración San Carlos', 110000, 50),
  ('sub_predial_mant', 'cat_base_servicios', 'Predial y Mantenimiento', 100000, 60),
  ('sub_mercado_mes', 'cat_base_mercado', 'Mercado Principal', 900000, 10),
  ('sub_fruver_carnes', 'cat_base_mercado', 'Carnes, Fruver y Panadería', 300000, 20),
  ('sub_emmanuel_col', 'cat_base_hijos', 'Jardín / Colegio Emmanuel', 400000, 10),
  ('sub_emmanuel_otros', 'cat_base_hijos', 'Salud y Ropa Emmanuel', 150000, 20),
  ('sub_segundo_bebe', 'cat_base_hijos', 'Segundo Bebé (Controles / Pañales / Alimento)', 550000, 30),
  ('sub_areandina', 'cat_base_educacion', 'Universidad Areandina (Laura)', 500000, 10),
  ('sub_formacion_ti', 'cat_base_educacion', 'Certificaciones Datos y Nube', 100000, 20),
  ('sub_transporte_pub', 'cat_base_transporte', 'Transporte / Combustible', 350000, 10);

-- Subcategories: Variable / Leak Expenses
INSERT OR IGNORE INTO subcategories (id, category_id, name, monthly_budget_cop, sort_order) VALUES
  ('sub_domicilios', 'cat_var_comida_fuera', 'Domicilios', 120000, 10),
  ('sub_restaurantes', 'cat_var_comida_fuera', 'Restaurantes Fin de Semana', 150000, 20),
  ('sub_antojos', 'cat_var_comida_fuera', 'Cafés, Helados y Antojos', 80000, 30),
  ('sub_suscripciones', 'cat_var_ocio_compras', 'Suscripciones Digitales', 80000, 10),
  ('sub_ropa_gustos', 'cat_var_ocio_compras', 'Ropa y Compras Ocasionales', 120000, 20),
  ('sub_paseos', 'cat_var_ocio_compras', 'Salidas y Recreación Familiar', 100000, 30),
  ('sub_hormiga', 'cat_var_otros', 'Gastos Hormiga Varios', 100000, 10),
  ('sub_imprevistos', 'cat_var_otros', 'Imprevistos Menores', 100000, 20);

-- Subcategories: Savings
INSERT OR IGNORE INTO subcategories (id, category_id, name, monthly_budget_cop, sort_order) VALUES
  ('sub_aporte_emergencia', 'cat_sav_aportes', 'Abono Fondo de Emergencia', NULL, 10),
  ('sub_aporte_chia', 'cat_sav_aportes', 'Abono CDTs / Casa Chía', NULL, 20),
  ('sub_aporte_cesantias', 'cat_sav_aportes', 'Abono Cesantías', NULL, 30);

-- Recurring Fixed Expense Templates (Monthly Checklist)
INSERT OR IGNORE INTO recurring_templates (id, category_id, subcategory_id, title, default_amount_cop, due_day, default_paid_by, is_active, sort_order) VALUES
  ('tpl_mercado', 'cat_base_mercado', 'sub_mercado_mes', 'Mercado Principal', 900000, 2, 'Hogar', 1, 10),
  ('tpl_admin', 'cat_base_servicios', 'sub_admin_soacha', 'Administración San Carlos', 100000, 5, 'Santiago', 1, 20),
  ('tpl_emmanuel', 'cat_base_hijos', 'sub_emmanuel_col', 'Jardín / Colegio Emmanuel', 350000, 5, 'Hogar', 1, 30),
  ('tpl_enel', 'cat_base_servicios', 'sub_enel', 'Energía Enel', 130000, 10, 'Santiago', 1, 40),
  ('tpl_vanti', 'cat_base_servicios', 'sub_vanti', 'Gas Vanti', 45000, 12, 'Santiago', 1, 50),
  ('tpl_acueducto', 'cat_base_servicios', 'sub_acueducto', 'Acueducto', 85000, 15, 'Santiago', 1, 60),
  ('tpl_claro', 'cat_base_servicios', 'sub_claro', 'Internet y Móvil Claro', 110000, 18, 'Santiago', 1, 70),
  ('tpl_areandina', 'cat_base_educacion', 'sub_areandina', 'Provisión Semestre Areandina', 500000, 25, 'Laura', 1, 80);

-- Savings Pockets & Property Equity (5-Year Chia 2031 Plan)
INSERT OR IGNORE INTO savings_pockets (id, name, target_amount_cop, initial_balance_cop, is_property_equity, notes, sort_order) VALUES
  ('pock_emergencia', 'Fondo de Emergencia Familiar', 20000000, 0, 0, 'Colchón líquido prioritario antes del nacimiento del segundo bebé.', 10),
  ('pock_cdts_chia', 'CDTs y Ahorro Líquido Casa Chía', 386610000, 0, 0, 'Ahorro mensual + primas de junio y diciembre + aumentos salariales.', 20),
  ('pock_cesantias_santiago', 'Cesantías Acumuladas Santiago', 51100000, 0, 0, 'Retiro permitido para compra de vivienda de contado en 2031.', 30),
  ('pock_cesantias_laura', 'Cesantías Laura (Universidad / Ahorro)', 15000000, 0, 0, 'Apoyo de matrícula Areandina Virtual o aporte a la meta familiar.', 40),
  ('pock_apto_soacha', 'Apartamento San Carlos, Soacha (valor neto estimado)', 93730000, 93730000, 1, 'Estimado sobre $100M comerciales menos gastos de venta y sustitución de patrimonio de familia.', 50);

-- Household 5-Year Goals
INSERT OR IGNORE INTO app_settings (key, value_json) VALUES
  ('goals', '{"chia_target_cop":531440000,"emergency_target_cop":20000000,"plan_start_ym":"2027-01","plan_end_ym":"2031-12","monthly_savings_target_cop":2500000}');
