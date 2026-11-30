-- =============================================================================
-- Control de Asistencias - Gestion de vacaciones (REH-INS-001 art. 14, REH-INS-002,
-- REH-REG-014 Calendarizacion y REH-REG-016 Solicitud).
--
--   * vacation_semesters      semestres (ene-jun / jul-dic) con su ventana de solicitud
--   * vacation_allotments     cupo de cada colaborador por semestre (foto al abrir la ventana)
--   * vacation_calendar_days  catalogo de dias del REH-REG-014 (colectivos, bloqueados...)
--   * vacation_requests       solicitudes y cambios (REH-REG-016) con su resolucion
--   * vacation_request_days   dias de cada solicitud (agregar / quitar) y su decision
--   * vacation_privileges     privilegio individual de anticipacion corta
--   * vacation_position_quotas cupo de ausencias simultaneas por puesto y sucursal
--   * vacation_notices        avisos al colaborador en la aplicacion (entrega = aceptacion)
--   * vacation_documents      REH-REG-014 del semestre y sus adendas, firmados por el DG
--   * vacation_accounting_reports relacion quincenal para Contabilidad (prima vacacional)
--
-- Tambien: columna incidents.vacation_request_id, tipo de incidencia
-- "Descanso concedido", 3 permisos nuevos, festivos de ley 2027 y los dias
-- colectivos 2027 que definio RH. Nada se borra: los registros se cancelan.
-- Aditiva e idempotente. Compatible con PostgreSQL 10.
-- =============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS attendance.vacation_semesters (
  id                   BIGSERIAL PRIMARY KEY,
  year                 SMALLINT NOT NULL CHECK (year BETWEEN 2020 AND 2100),
  half                 SMALLINT NOT NULL CHECK (half IN (1, 2)),
  start_date           DATE NOT NULL,
  end_date             DATE NOT NULL,
  share_percent        NUMERIC(5,2) NOT NULL DEFAULT 50 CHECK (share_percent > 0 AND share_percent <= 100),
  window_opens_on      DATE NULL,
  window_closes_on     DATE NULL,
  window_status        TEXT NOT NULL DEFAULT 'draft' CHECK (window_status IN ('draft', 'open', 'closed')),
  window_published_at  TIMESTAMPTZ NULL,
  window_published_by  UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  window_closed_at     TIMESTAMPTZ NULL,
  window_closed_by     UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  collective_applied_at TIMESTAMPTZ NULL,
  notes                TEXT NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ux_vacation_semesters UNIQUE (year, half),
  CONSTRAINT ck_vacation_semesters_dates CHECK (end_date > start_date),
  CONSTRAINT ck_vacation_semesters_window CHECK (
    window_opens_on IS NULL OR window_closes_on IS NULL OR window_closes_on >= window_opens_on)
);

CREATE TABLE IF NOT EXISTS attendance.vacation_allotments (
  id                   BIGSERIAL PRIMARY KEY,
  semester_id          BIGINT NOT NULL REFERENCES attendance.vacation_semesters(id),
  employee_id          BIGINT NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  eligible             BOOLEAN NOT NULL,
  seniority_years      SMALLINT NOT NULL DEFAULT 0,
  annual_entitlement   NUMERIC(5,1) NOT NULL DEFAULT 0,
  quota_days           NUMERIC(5,1) NOT NULL DEFAULT 0,
  carried_in_days      NUMERIC(5,1) NOT NULL DEFAULT 0,
  adjustment_days      NUMERIC(5,1) NOT NULL DEFAULT 0,
  adjustment_reason    TEXT NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ux_vacation_allotments UNIQUE (semester_id, employee_id)
);
CREATE INDEX IF NOT EXISTS idx_vacation_allotments_employee ON attendance.vacation_allotments (employee_id);

CREATE TABLE IF NOT EXISTS attendance.vacation_calendar_days (
  id                   BIGSERIAL PRIMARY KEY,
  day_date             DATE NOT NULL,
  kind                 TEXT NOT NULL CHECK (kind IN ('collective', 'blocked', 'position_blocked', 'evaluation')),
  label                TEXT NOT NULL,
  -- Solo para position_blocked: puestos (texto normalizado del expediente) a los que aplica.
  position_keys        TEXT[] NULL,
  -- Sucursales a las que aplica (NULL = todas).
  branch_ids           BIGINT[] NULL,
  is_active            BOOLEAN NOT NULL DEFAULT TRUE,
  created_by_user_id   UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  updated_by_user_id   UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_vacation_calendar_days_active
  ON attendance.vacation_calendar_days (day_date, kind) WHERE is_active;
CREATE INDEX IF NOT EXISTS idx_vacation_calendar_days_date ON attendance.vacation_calendar_days (day_date);

CREATE SEQUENCE IF NOT EXISTS attendance.vacation_request_folio_seq;

CREATE TABLE IF NOT EXISTS attendance.vacation_requests (
  id                     BIGSERIAL PRIMARY KEY,
  folio                  TEXT NULL UNIQUE,
  employee_id            BIGINT NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  semester_id            BIGINT NULL REFERENCES attendance.vacation_semesters(id),
  kind                   TEXT NOT NULL CHECK (kind IN (
                           'request', 'privileged_change', 'force_majeure', 'authority_move',
                           'direct_assignment', 'collective')),
  status                 TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN (
                           'submitted', 'approved', 'partially_approved', 'rejected', 'cancelled', 'applied')),
  parent_request_id      BIGINT NULL REFERENCES attendance.vacation_requests(id),
  is_extemporaneous      BOOLEAN NOT NULL DEFAULT FALSE,
  is_privileged          BOOLEAN NOT NULL DEFAULT FALSE,
  captured_on_behalf     BOOLEAN NOT NULL DEFAULT FALSE,
  submitted_by_user_id   UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  submitted_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  employee_signature_path TEXT NULL,
  employee_signature_sha256 TEXT NULL,
  reason                 TEXT NULL,
  substitute_employee_id BIGINT NULL REFERENCES public.employees(id) ON DELETE SET NULL,
  requested_days         NUMERIC(5,1) NOT NULL DEFAULT 0,
  approved_days          NUMERIC(5,1) NULL,
  evaluation             JSONB NULL,
  resolved_by_user_id    UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  resolved_at            TIMESTAMPTZ NULL,
  resolution_notes       TEXT NULL,
  advance_authorized     BOOLEAN NOT NULL DEFAULT FALSE,
  cancelled_at           TIMESTAMPTZ NULL,
  cancelled_by_user_id   UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  addendum_document_id   BIGINT NULL,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_vacation_requests_employee ON attendance.vacation_requests (employee_id, semester_id);
CREATE INDEX IF NOT EXISTS idx_vacation_requests_status ON attendance.vacation_requests (status, submitted_at);

CREATE TABLE IF NOT EXISTS attendance.vacation_request_days (
  id              BIGSERIAL PRIMARY KEY,
  request_id      BIGINT NOT NULL REFERENCES attendance.vacation_requests(id) ON DELETE CASCADE,
  day_date        DATE NOT NULL,
  operation       TEXT NOT NULL CHECK (operation IN ('add', 'remove')),
  is_working_day  BOOLEAN NOT NULL DEFAULT TRUE,
  decision        TEXT NOT NULL DEFAULT 'pending' CHECK (decision IN ('pending', 'approved', 'rejected')),
  CONSTRAINT ux_vacation_request_days UNIQUE (request_id, day_date, operation)
);
CREATE INDEX IF NOT EXISTS idx_vacation_request_days_date ON attendance.vacation_request_days (day_date);

CREATE TABLE IF NOT EXISTS attendance.vacation_privileges (
  id                   BIGSERIAL PRIMARY KEY,
  employee_id          BIGINT NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  reason               TEXT NOT NULL,
  valid_until          DATE NULL,
  granted_by_user_id   UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  granted_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at           TIMESTAMPTZ NULL,
  revoked_by_user_id   UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  revoke_reason        TEXT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_vacation_privileges_active
  ON attendance.vacation_privileges (employee_id) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS attendance.vacation_position_quotas (
  id                   BIGSERIAL PRIMARY KEY,
  position_key         TEXT NOT NULL,
  branch_id            BIGINT NULL REFERENCES public.helpdesk_asset_units(id) ON DELETE CASCADE,
  max_simultaneous     SMALLINT NOT NULL CHECK (max_simultaneous BETWEEN 1 AND 50),
  updated_by_user_id   UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_vacation_position_quotas
  ON attendance.vacation_position_quotas (position_key, COALESCE(branch_id, 0));

CREATE TABLE IF NOT EXISTS attendance.vacation_notices (
  id              BIGSERIAL PRIMARY KEY,
  employee_id     BIGINT NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  request_id      BIGINT NULL REFERENCES attendance.vacation_requests(id) ON DELETE SET NULL,
  semester_id     BIGINT NULL REFERENCES attendance.vacation_semesters(id),
  kind            TEXT NOT NULL,
  title           TEXT NOT NULL,
  body            TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Primera vez que la aplicacion se lo mostro (en una asignacion directa = aceptacion).
  delivered_at    TIMESTAMPTZ NULL,
  read_at         TIMESTAMPTZ NULL,
  email_sent_at   TIMESTAMPTZ NULL
);
CREATE INDEX IF NOT EXISTS idx_vacation_notices_employee ON attendance.vacation_notices (employee_id, created_at DESC);

CREATE TABLE IF NOT EXISTS attendance.vacation_documents (
  id                     BIGSERIAL PRIMARY KEY,
  semester_id            BIGINT NOT NULL REFERENCES attendance.vacation_semesters(id),
  doc_type               TEXT NOT NULL CHECK (doc_type IN ('calendar', 'addendum')),
  sequence               SMALLINT NOT NULL DEFAULT 0,
  folio                  TEXT NOT NULL UNIQUE,
  status                 TEXT NOT NULL DEFAULT 'in_signature'
                         CHECK (status IN ('in_signature', 'signed', 'cancelled')),
  snapshot               JSONB NOT NULL,
  director_employee_id   BIGINT NOT NULL REFERENCES public.employees(id),
  requested_by_user_id   UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  requested_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  signed_at              TIMESTAMPTZ NULL,
  signed_by_user_id      UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  signed_on_behalf       BOOLEAN NOT NULL DEFAULT FALSE,
  signature_path         TEXT NULL,
  signature_sha256       TEXT NULL,
  cancelled_at           TIMESTAMPTZ NULL,
  cancelled_by_user_id   UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  cancel_reason          TEXT NULL,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_vacation_documents_semester ON attendance.vacation_documents (semester_id, doc_type, sequence);
CREATE INDEX IF NOT EXISTS idx_vacation_documents_director ON attendance.vacation_documents (director_employee_id, status);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
     WHERE constraint_schema = 'attendance' AND constraint_name = 'fk_vacation_requests_addendum'
  ) THEN
    ALTER TABLE attendance.vacation_requests
      ADD CONSTRAINT fk_vacation_requests_addendum
      FOREIGN KEY (addendum_document_id) REFERENCES attendance.vacation_documents(id);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS attendance.vacation_accounting_reports (
  id                   BIGSERIAL PRIMARY KEY,
  period_from          DATE NOT NULL,
  period_to            DATE NOT NULL,
  snapshot             JSONB NOT NULL,
  generated_by_user_id UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  generated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at              TIMESTAMPTZ NULL,
  sent_to              TEXT NULL,
  sent_by_user_id      UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  CONSTRAINT ck_vacation_accounting_period CHECK (period_to >= period_from)
);

ALTER TABLE attendance.incidents ADD COLUMN IF NOT EXISTS vacation_request_id BIGINT NULL;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
     WHERE constraint_schema = 'attendance' AND constraint_name = 'fk_incidents_vacation_request'
  ) THEN
    ALTER TABLE attendance.incidents
      ADD CONSTRAINT fk_incidents_vacation_request
      FOREIGN KEY (vacation_request_id) REFERENCES attendance.vacation_requests(id);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_incidents_vacation_request ON attendance.incidents (vacation_request_id)
  WHERE vacation_request_id IS NOT NULL;

-- Dias colectivos para quien aun no tiene derecho: descanso pagado que no descuenta vacaciones.
INSERT INTO attendance.incident_types
  (code, name, requires_attachment, is_paid, deducts_vacation, counts_as_attendance, is_hourly, is_system, sort_order)
VALUES ('company_rest', 'Descanso concedido', FALSE, TRUE, FALSE, TRUE, FALSE, TRUE, 15)
ON CONFLICT (code) DO NOTHING;

-- Permisos
INSERT INTO public.permissions (code, module_id, resource, action, description)
SELECT src.code, m.id, split_part(src.code, '.', 2), split_part(src.code, '.', 3), src.description
FROM (
  VALUES
    ('ATTENDANCE.VACATIONS.MANAGE', 'Control total de vacaciones: ventanas, resolucion de solicitudes, cambios, calendarizacion, catalogo y reportes'),
    ('ATTENDANCE.VACATIONS.READ',   'Consultar el tablero de vacaciones sin acciones'),
    ('ATTENDANCE.SELF.VACATIONS',   'Consultar mis vacaciones y enviar mi solicitud (REH-REG-016)')
) AS src(code, description)
INNER JOIN public.modules m ON UPPER(m.code) = 'ATTENDANCE'
WHERE NOT EXISTS (SELECT 1 FROM public.permissions p WHERE UPPER(p.code) = UPPER(src.code));

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM (
  VALUES
    ('ATTENDANCE_ADMIN',  'ATTENDANCE.VACATIONS.MANAGE'),
    ('ATTENDANCE_ADMIN',  'ATTENDANCE.VACATIONS.READ'),
    ('ATTENDANCE_EDITOR', 'ATTENDANCE.VACATIONS.READ'),
    ('ATTENDANCE_VIEWER', 'ATTENDANCE.VACATIONS.READ'),
    ('RH_VIEWER',         'ATTENDANCE.SELF.VACATIONS'),
    ('RH_EDITOR',         'ATTENDANCE.SELF.VACATIONS'),
    ('RH_ADMIN',          'ATTENDANCE.SELF.VACATIONS')
) AS src(role_code, permission_code)
INNER JOIN public.roles r ON UPPER(r.code) = src.role_code
INNER JOIN public.permissions p ON UPPER(p.code) = src.permission_code
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Festivos de ley 2027 (LFT art. 74). No pisa los que RH ya haya capturado.
INSERT INTO attendance.holidays (holiday_date, name)
VALUES
  ('2027-01-01', 'Año nuevo'),
  ('2027-02-01', 'Día de la Constitución'),
  ('2027-03-15', 'Natalicio de Benito Juárez'),
  ('2027-05-01', 'Día del Trabajo'),
  ('2027-09-16', 'Día de la Independencia'),
  ('2027-11-15', 'Día de la Revolución'),
  ('2027-12-25', 'Navidad')
ON CONFLICT (holiday_date) DO NOTHING;

-- Semestres 2027 (la ventana la abre RH).
INSERT INTO attendance.vacation_semesters (year, half, start_date, end_date)
VALUES (2027, 1, '2027-01-01', '2027-06-30'), (2027, 2, '2027-07-01', '2027-12-31')
ON CONFLICT (year, half) DO NOTHING;

-- Dias colectivos 2027 que definio RH: Semana Santa y 24 / 31 de diciembre (laboratorio cerrado).
INSERT INTO attendance.vacation_calendar_days (day_date, kind, label)
SELECT v.day_date, 'collective', v.label
FROM (
  VALUES
    ('2027-03-25'::date, 'Jueves Santo'),
    ('2027-03-26'::date, 'Viernes Santo'),
    ('2027-03-27'::date, 'Sábado de Gloria'),
    ('2027-12-24'::date, 'Nochebuena'),
    ('2027-12-31'::date, 'Fin de año')
) AS v(day_date, label)
WHERE NOT EXISTS (
  SELECT 1 FROM attendance.vacation_calendar_days d
   WHERE d.day_date = v.day_date AND d.kind = 'collective' AND d.is_active
);

COMMENT ON TABLE attendance.vacation_requests IS
  'Solicitudes de vacaciones (REH-REG-016) y sus cambios. No se borran: se cancelan o se resuelven.';
COMMENT ON TABLE attendance.vacation_documents IS
  'REH-REG-014 del semestre y sus adendas firmadas por la Direccion General (Buzon de firmas).';

COMMIT;
