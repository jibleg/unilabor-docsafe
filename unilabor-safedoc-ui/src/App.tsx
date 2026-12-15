import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { RhHomeRedirect } from './components/RhHomeRedirect';
import { AdminHomeRedirect } from './components/AdminHomeRedirect';
import { ToastContainer, Slide } from 'react-toastify';
import { ModuleGuard } from './components/ModuleGuard';
import { RoleGate } from './components/RoleGate';
import { PermissionGate } from './components/PermissionGate';
import { ConfirmHost } from './components/ConfirmHost';
import { RouteErrorBoundary } from './components/RouteErrorBoundary';
import { QualityLayout } from './layouts/QualityLayout';
import { RhLayout } from './layouts/RhLayout';
import { HelpdeskLayout } from './layouts/HelpdeskLayout';
import { AdminLayout } from './layouts/AdminLayout';
import { ProvidersLayout } from './layouts/ProvidersLayout';
import { AttendanceLayout } from './layouts/AttendanceLayout';
import { AnalyticalLayout } from './layouts/AnalyticalLayout';
import 'react-toastify/dist/ReactToastify.css';

const IndicatorRoutes = lazy(() => import('./pages/quality-indicators/IndicatorRoutes'));
const AnalyticalBranchesPage = lazy(() => import('./pages/analytical/AnalyticalBranchesPage'));
const AnalyticalAnalytesPage = lazy(() => import('./pages/analytical/AnalyticalAnalytesPage'));
const AnalyticalAnalystsPage = lazy(() => import('./pages/analytical/AnalyticalAnalystsPage'));
const AnalyticalCaptureWindowsPage = lazy(() => import('./pages/analytical/AnalyticalCaptureWindowsPage'));
const AnalyticalCapturePage = lazy(() => import('./pages/analytical/AnalyticalCapturePage'));
const AnalyticalResultsPage = lazy(() => import('./pages/analytical/AnalyticalResultsPage'));
const AnalyticalFollowupsPage = lazy(() => import('./pages/analytical/AnalyticalFollowupsPage'));
const AnalyticalClosuresPage = lazy(() => import('./pages/analytical/AnalyticalClosuresPage'));
const AnalyticalDashboardPage = lazy(() => import('./pages/analytical/AnalyticalDashboardPage'));
const AttendanceDashboardPage = lazy(() =>
  import('./pages/attendance/AttendanceDashboardPage').then((module) => ({ default: module.AttendanceDashboardPage })),
);
const AttendanceCommitmentPage = lazy(() =>
  import('./pages/attendance/AttendanceCommitmentPage').then((module) => ({ default: module.AttendanceCommitmentPage })),
);
const AttendanceSchedulePage = lazy(() =>
  import('./pages/attendance/AttendanceSchedulePage').then((module) => ({ default: module.AttendanceSchedulePage })),
);
const AttendanceShiftsPage = lazy(() =>
  import('./pages/attendance/AttendanceShiftsPage').then((module) => ({ default: module.AttendanceShiftsPage })),
);
const AttendanceDaysPage = lazy(() =>
  import('./pages/attendance/AttendanceDaysPage').then((module) => ({ default: module.AttendanceDaysPage })),
);
const AttendancePunchesPage = lazy(() =>
  import('./pages/attendance/AttendancePunchesPage').then((module) => ({ default: module.AttendancePunchesPage })),
);
const AttendanceIncidentsPage = lazy(() =>
  import('./pages/attendance/AttendanceIncidentsPage').then((module) => ({ default: module.AttendanceIncidentsPage })),
);
const AttendanceEmployeesPage = lazy(() =>
  import('./pages/attendance/AttendanceEmployeesPage').then((module) => ({ default: module.AttendanceEmployeesPage })),
);
const AttendanceEmployeeDetailPage = lazy(() =>
  import('./pages/attendance/AttendanceEmployeeDetailPage').then((module) => ({ default: module.AttendanceEmployeeDetailPage })),
);
const AttendanceDevicesPage = lazy(() =>
  import('./pages/attendance/AttendanceDevicesPage').then((module) => ({ default: module.AttendanceDevicesPage })),
);
const AttendanceSettingsPage = lazy(() =>
  import('./pages/attendance/AttendanceSettingsPage').then((module) => ({ default: module.AttendanceSettingsPage })),
);
const AttendanceVacationsPage = lazy(() =>
  import('./pages/attendance/AttendanceVacationsPage').then((module) => ({ default: module.AttendanceVacationsPage })),
);
const MyVacationsPage = lazy(() => import('./pages/MyVacationsPage').then((module) => ({ default: module.MyVacationsPage })));
const AuditPage = lazy(() => import('./pages/AuditPage').then((module) => ({ default: module.AuditPage })));
const RolesPage = lazy(() => import('./pages/RolesPage').then((module) => ({ default: module.RolesPage })));
const CategoriesPage = lazy(() =>
  import('./pages/CategoriesPage').then((module) => ({ default: module.CategoriesPage })),
);
const ChangePasswordPage = lazy(() =>
  import('./pages/ChangePassword').then((module) => ({ default: module.ChangePasswordPage })),
);
const DashboardHome = lazy(() =>
  import('./pages/DashboardHome').then((module) => ({ default: module.DashboardHome })),
);
const DocumentSectionsPage = lazy(() =>
  import('./pages/DocumentSectionsPage').then((module) => ({ default: module.DocumentSectionsPage })),
);
const DocumentsPage = lazy(() =>
  import('./pages/DocumentsPage').then((module) => ({ default: module.DocumentsPage })),
);
const DocumentTypesPage = lazy(() =>
  import('./pages/DocumentTypesPage').then((module) => ({ default: module.DocumentTypesPage })),
);
const EmployeeExpedientPage = lazy(() =>
  import('./pages/EmployeeExpedientPage').then((module) => ({ default: module.EmployeeExpedientPage })),
);
const ForgotPasswordPage = lazy(() =>
  import('./pages/ForgotPassword').then((module) => ({ default: module.ForgotPasswordPage })),
);
const HelpdeskAssetsPage = lazy(() =>
  import('./pages/HelpdeskAssetsPage').then((module) => ({ default: module.HelpdeskAssetsPage })),
);
const HelpdeskAssetExpedientPage = lazy(() =>
  import('./pages/HelpdeskAssetExpedientPage').then((module) => ({ default: module.HelpdeskAssetExpedientPage })),
);
const HelpdeskLifecycleEventPage = lazy(() =>
  import('./pages/HelpdeskLifecycleEventPage').then((module) => ({ default: module.HelpdeskLifecycleEventPage })),
);
const HelpdeskDashboardPage = lazy(() =>
  import('./pages/HelpdeskDashboardPage').then((module) => ({ default: module.HelpdeskDashboardPage })),
);
const HelpdeskCatalogsPage = lazy(() =>
  import('./pages/HelpdeskCatalogsPage').then((module) => ({ default: module.HelpdeskCatalogsPage })),
);
const HelpdeskCalibrationPage = lazy(() =>
  import('./pages/HelpdeskCalibrationPage').then((module) => ({ default: module.HelpdeskCalibrationPage })),
);
const HelpdeskServiceCalendarPage = lazy(() =>
  import('./pages/HelpdeskServiceCalendarPage').then((module) => ({ default: module.HelpdeskServiceCalendarPage })),
);
const HelpdeskProgramCalendarPage = lazy(() =>
  import('./pages/HelpdeskProgramCalendarPage').then((module) => ({ default: module.HelpdeskProgramCalendarPage })),
);
const HelpdeskAssetProgramPage = lazy(() =>
  import('./pages/HelpdeskAssetProgramPage').then((module) => ({ default: module.HelpdeskAssetProgramPage })),
);
const HelpdeskMaintenanceTemplatesPage = lazy(() =>
  import('./pages/HelpdeskMaintenanceTemplatesPage').then((module) => ({ default: module.HelpdeskMaintenanceTemplatesPage })),
);
const HelpdeskOrgStructurePage = lazy(() =>
  import('./pages/HelpdeskOrgStructurePage').then((module) => ({ default: module.HelpdeskOrgStructurePage })),
);
const HelpdeskHandoversPage = lazy(() =>
  import('./pages/HelpdeskHandoversPage').then((module) => ({ default: module.HelpdeskHandoversPage })),
);
const HelpdeskMovementsPage = lazy(() =>
  import('./pages/HelpdeskMovementsPage').then((module) => ({ default: module.HelpdeskMovementsPage })),
);
const HelpdeskMyPortalPage = lazy(() =>
  import('./pages/HelpdeskMyPortalPage').then((module) => ({ default: module.HelpdeskMyPortalPage })),
);
const HelpdeskTicketsPage = lazy(() =>
  import('./pages/HelpdeskTicketsPage').then((module) => ({ default: module.HelpdeskTicketsPage })),
);
const HelpdeskTicketDetailPage = lazy(() =>
  import('./pages/HelpdeskTicketDetailPage').then((module) => ({ default: module.HelpdeskTicketDetailPage })),
);
const LoginPage = lazy(() => import('./pages/Login').then((module) => ({ default: module.LoginPage })));
const ModuleSelectorPage = lazy(() =>
  import('./pages/ModuleSelectorPage').then((module) => ({ default: module.ModuleSelectorPage })),
);
const MyExpedientPage = lazy(() =>
  import('./pages/MyExpedientPage').then((module) => ({ default: module.MyExpedientPage })),
);
const MyEvaluationsPage = lazy(() =>
  import('./pages/MyEvaluationsPage').then((module) => ({ default: module.MyEvaluationsPage })),
);
const MyAcknowledgementsPage = lazy(() =>
  import('./pages/MyAcknowledgementsPage').then((module) => ({
    default: module.MyAcknowledgementsPage,
  })),
);
const RhInstitutionalDocumentsPage = lazy(() =>
  import('./pages/RhInstitutionalDocumentsPage').then((module) => ({
    default: module.RhInstitutionalDocumentsPage,
  })),
);
const RhPositionsPage = lazy(() =>
  import('./pages/RhPositionsPage').then((module) => ({
    default: module.RhPositionsPage,
  })),
);
const RhInductionPage = lazy(() =>
  import('./pages/RhInductionPage').then((module) => ({
    default: module.RhInductionPage,
  })),
);
const RhCompetencyEvaluationsPage = lazy(() =>
  import('./pages/RhCompetencyEvaluationsPage').then((module) => ({
    default: module.RhCompetencyEvaluationsPage,
  })),
);
const RhSupervisionChecklistsPage = lazy(() =>
  import('./pages/RhSupervisionChecklistsPage').then((module) => ({
    default: module.RhSupervisionChecklistsPage,
  })),
);
const RhInductionDashboardPage = lazy(() =>
  import('./pages/RhInductionDashboardPage').then((module) => ({
    default: module.RhInductionDashboardPage,
  })),
);
const RhAssignmentLettersPage = lazy(() =>
  import('./pages/RhAssignmentLettersPage').then((module) => ({
    default: module.RhAssignmentLettersPage,
  })),
);
const RhMySupervisionsPage = lazy(() =>
  import('./pages/RhMySupervisionsPage').then((module) => ({
    default: module.RhMySupervisionsPage,
  })),
);
const RhSignatureInboxPage = lazy(() =>
  import('./pages/RhSignatureInboxPage').then((module) => ({
    default: module.RhSignatureInboxPage,
  })),
);
const RhMyNotificationsPage = lazy(() =>
  import('./pages/RhMyNotificationsPage').then((module) => ({
    default: module.RhMyNotificationsPage,
  })),
);
const RhMyInductionPage = lazy(() =>
  import('./pages/RhMyInductionPage').then((module) => ({
    default: module.RhMyInductionPage,
  })),
);
const QualityMyReadingsPage = lazy(() =>
  import('./pages/QualityMyReadingsPage').then((module) => ({
    default: module.QualityMyReadingsPage,
  })),
);
const QualityReadingRoomPage = lazy(() =>
  import('./pages/QualityReadingRoomPage').then((module) => ({
    default: module.QualityReadingRoomPage,
  })),
);
const RhAcknowledgementsPage = lazy(() =>
  import('./pages/RhAcknowledgementsPage').then((module) => ({
    default: module.RhAcknowledgementsPage,
  })),
);
const TakeEvaluationPage = lazy(() =>
  import('./pages/TakeEvaluationPage').then((module) => ({ default: module.TakeEvaluationPage })),
);
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage').then((module) => ({ default: module.ProfilePage })),
);
const RhAlertsPage = lazy(() =>
  import('./pages/RhAlertsPage').then((module) => ({ default: module.RhAlertsPage })),
);
const RhAuditPage = lazy(() =>
  import('./pages/RhAuditPage').then((module) => ({ default: module.RhAuditPage })),
);
const RhDashboardPage = lazy(() =>
  import('./pages/RhDashboardPage').then((module) => ({ default: module.RhDashboardPage })),
);
const RhEmployeesPage = lazy(() =>
  import('./pages/RhEmployeesPage').then((module) => ({ default: module.RhEmployeesPage })),
);
const RhTrainingsPage = lazy(() =>
  import('./pages/RhTrainingsPage').then((module) => ({ default: module.RhTrainingsPage })),
);
const RhGradingPage = lazy(() =>
  import('./pages/RhGradingPage').then((module) => ({ default: module.RhGradingPage })),
);
const RhNotificationsPage = lazy(() =>
  import('./pages/RhNotificationsPage').then((module) => ({ default: module.RhNotificationsPage })),
);
const RhLateRequestsPage = lazy(() =>
  import('./pages/RhLateRequestsPage').then((module) => ({ default: module.RhLateRequestsPage })),
);
const RhAuthorizedPersonnelPage = lazy(() =>
  import('./pages/RhAuthorizedPersonnelPage').then((module) => ({ default: module.RhAuthorizedPersonnelPage })),
);
const RhSignatureRegistryPage = lazy(() =>
  import('./pages/RhSignatureRegistryPage').then((module) => ({ default: module.RhSignatureRegistryPage })),
);
const RhCompetencyDashboardPage = lazy(() =>
  import('./pages/RhCompetencyDashboardPage').then((module) => ({ default: module.RhCompetencyDashboardPage })),
);
const RhTrainingDashboardPage = lazy(() =>
  import('./pages/RhTrainingDashboardPage').then((module) => ({ default: module.RhTrainingDashboardPage })),
);
const RhPracticalCapturePage = lazy(() =>
  import('./pages/RhPracticalCapturePage').then((module) => ({ default: module.RhPracticalCapturePage })),
);
const UsersPage = lazy(() => import('./pages/UsersPage').then((module) => ({ default: module.UsersPage })));
const ProvidersListPage = lazy(() =>
  import('./pages/ProvidersListPage').then((module) => ({ default: module.ProvidersListPage })),
);
const ProvidersDashboardPage = lazy(() =>
  import('./pages/ProvidersDashboardPage').then((module) => ({ default: module.ProvidersDashboardPage })),
);
const ProviderDetailPage = lazy(() =>
  import('./pages/ProviderDetailPage').then((module) => ({ default: module.ProviderDetailPage })),
);
const ProvidersCatalogPage = lazy(() =>
  import('./pages/ProvidersCatalogPage').then((module) => ({ default: module.ProvidersCatalogPage })),
);
const ProviderCategoriesPage = lazy(() =>
  import('./pages/ProviderCategoriesPage').then((module) => ({ default: module.ProviderCategoriesPage })),
);
const ProviderConfigPage = lazy(() =>
  import('./pages/ProviderConfigPage').then((module) => ({ default: module.ProviderConfigPage })),
);
const ClientsListPage = lazy(() =>
  import('./pages/ClientsListPage').then((module) => ({ default: module.ClientsListPage })),
);
const ClientDetailPage = lazy(() =>
  import('./pages/ClientDetailPage').then((module) => ({ default: module.ClientDetailPage })),
);
const ClientsCatalogPage = lazy(() =>
  import('./pages/ClientsCatalogPage').then((module) => ({ default: module.ClientsCatalogPage })),
);
const ClientCategoriesPage = lazy(() =>
  import('./pages/ClientCategoriesPage').then((module) => ({ default: module.ClientCategoriesPage })),
);
const ClientConfigPage = lazy(() =>
  import('./pages/ClientConfigPage').then((module) => ({ default: module.ClientConfigPage })),
);
const ClassificationsPage = lazy(() =>
  import('./pages/ClassificationsPage').then((module) => ({ default: module.ClassificationsPage })),
);

const RouteFallback = () => (
  <div className="flex min-h-screen items-center justify-center bg-slate-50 px-6 text-center text-sm text-slate-600">
    Cargando modulo...
  </div>
);

function App() {
  return (
  <BrowserRouter>
    <RouteErrorBoundary>
    <Suspense fallback={<RouteFallback />}>
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/change-password" element={<ChangePasswordPage />} />
      <Route path="/select-module" element={<ModuleSelectorPage />} />

      {/* Todas estas rutas tendrán el Sidebar automático */}
      <Route
        path="/quality"
        element={
          <ModuleGuard moduleCode="QUALITY">
            <QualityLayout />
          </ModuleGuard>
        }
      >
        {/* Dashboard y repositorio exigen el permiso que ya filtra el sidebar y
            que el backend pide en sus endpoints. Sin esto, un lector de la sala
            de lectura (que entra a Calidad con solo QUALITY.SELF.READING) las
            abriria y las veria rotas: el backend le responde 403.
            El redirectTo es explicito a proposito: el destino por defecto de
            Calidad es /quality/dashboard, o sea esta misma ruta, y con el gate
            puesto eso seria un bucle de redireccion. */}
        <Route index element={<Navigate to="/quality/dashboard" replace />} />
        <Route
          path="dashboard"
          element={
            <PermissionGate permission="QUALITY.DOCUMENTS.READ" redirectTo="/quality/profile">
              <DashboardHome />
            </PermissionGate>
          }
        />
        <Route path="profile" element={<ProfilePage />} />
        <Route
          path="documents"
          element={
            <PermissionGate permission="QUALITY.DOCUMENTS.READ" redirectTo="/quality/profile">
              <DocumentsPage />
            </PermissionGate>
          }
        />
        <Route
          path="categories"
          element={
            <PermissionGate permission="QUALITY.CATEGORIES.WRITE" redirectTo="/quality/dashboard">
              <CategoriesPage />
            </PermissionGate>
          }
        />
        <Route
          path="reading-room"
          element={
            <PermissionGate permission="QUALITY.READING.MANAGE" redirectTo="/quality/profile">
              <QualityReadingRoomPage />
            </PermissionGate>
          }
        />
        <Route
          path="my-readings"
          element={
            <PermissionGate permission="QUALITY.SELF.READING" redirectTo="/quality/profile">
              <QualityMyReadingsPage />
            </PermissionGate>
          }
        />
        <Route path="indicators/*" element={<IndicatorRoutes />} />
      </Route>

      {/* Módulo Administración del sistema (usuarios, roles y auditoría) */}
      <Route
        path="/admin"
        element={
          <ModuleGuard moduleCode="ADMIN">
            <AdminLayout />
          </ModuleGuard>
        }
      >
        <Route index element={<AdminHomeRedirect />} />
        <Route
          path="users"
          element={
            <PermissionGate permission="ADMIN.USERS.READ" redirectTo="/admin">
              <UsersPage />
            </PermissionGate>
          }
        />
        <Route
          path="roles"
          element={
            <PermissionGate permission="ADMIN.ROLES.MANAGE" redirectTo="/admin">
              <RolesPage />
            </PermissionGate>
          }
        />
        <Route
          path="audit"
          element={
            <PermissionGate permission="ADMIN.AUDIT.READ" redirectTo="/admin">
              <AuditPage />
            </PermissionGate>
          }
        />
        <Route path="profile" element={<ProfilePage />} />
      </Route>

      <Route
        path="/rh"
        element={
          <ModuleGuard moduleCode="RH">
            <RhLayout />
          </ModuleGuard>
        }
      >
        <Route index element={<RhHomeRedirect />} />
        <Route
          path="dashboard"
          element={
            <RoleGate allowedRoles={['ADMIN', 'EDITOR']} redirectTo="/rh">
              <RhDashboardPage />
            </RoleGate>
          }
        />
        <Route
          path="employees"
          element={
            <RoleGate allowedRoles={['ADMIN', 'EDITOR']} redirectTo="/rh">
              <RhEmployeesPage />
            </RoleGate>
          }
        />
        <Route
          path="expedients"
          element={
            <RoleGate allowedRoles={['ADMIN', 'EDITOR']} redirectTo="/rh">
              <EmployeeExpedientPage />
            </RoleGate>
          }
        />
        <Route
          path="trainings"
          element={
            <RoleGate allowedRoles={['ADMIN', 'EDITOR']} redirectTo="/rh">
              <RhTrainingsPage />
            </RoleGate>
          }
        />
        <Route
          path="grading"
          element={
            <RoleGate allowedRoles={['ADMIN', 'EDITOR']} redirectTo="/rh">
              <RhGradingPage />
            </RoleGate>
          }
        />
        <Route
          path="practical-capture"
          element={
            <RoleGate allowedRoles={['ADMIN', 'EDITOR']} redirectTo="/rh">
              <RhPracticalCapturePage />
            </RoleGate>
          }
        />
        <Route
          path="notifications"
          element={
            <RoleGate allowedRoles={['ADMIN', 'EDITOR']} redirectTo="/rh">
              <RhNotificationsPage />
            </RoleGate>
          }
        />
        <Route
          path="late-requests"
          element={
            <RoleGate allowedRoles={['ADMIN', 'EDITOR']} redirectTo="/rh">
              <RhLateRequestsPage />
            </RoleGate>
          }
        />
        <Route
          path="training-dashboard"
          element={
            <RoleGate allowedRoles={['ADMIN', 'EDITOR']} redirectTo="/rh">
              <RhTrainingDashboardPage />
            </RoleGate>
          }
        />
        <Route
          path="alerts"
          element={
            <RoleGate allowedRoles={['ADMIN', 'EDITOR']} redirectTo="/rh">
              <RhAlertsPage />
            </RoleGate>
          }
        />
        <Route
          path="audit"
          element={
            <RoleGate allowedRoles={['ADMIN', 'EDITOR']} redirectTo="/rh">
              <RhAuditPage />
            </RoleGate>
          }
        />
        <Route
          path="my-expedient"
          element={
            <RoleGate allowedRoles={['ADMIN', 'EDITOR', 'VIEWER']} redirectTo="/rh">
              <MyExpedientPage />
            </RoleGate>
          }
        />
        {/* Acuses: el guard va por permiso RBAC, el mismo que exige el backend
            (requirePermission). Con RoleGate la pagina abria y el backend luego
            rechazaba, dejando al usuario frente a un error sin explicacion. */}
        <Route
          path="institutional-documents"
          element={
            <PermissionGate permission="RH.ACKNOWLEDGEMENTS.MANAGE" redirectTo="/rh">
              <RhInstitutionalDocumentsPage />
            </PermissionGate>
          }
        />
        <Route
          path="positions"
          element={
            <PermissionGate permission="RH.INDUCTION.MANAGE" redirectTo="/rh">
              <RhPositionsPage />
            </PermissionGate>
          }
        />
        <Route
          path="induction"
          element={
            <PermissionGate permission="RH.INDUCTION.MANAGE" redirectTo="/rh">
              <RhInductionPage />
            </PermissionGate>
          }
        />
        <Route
          path="induction/dashboard"
          element={
            <PermissionGate permission="RH.INDUCTION.MANAGE" redirectTo="/rh">
              <RhInductionDashboardPage />
            </PermissionGate>
          }
        />
        <Route
          path="authorized-personnel"
          element={
            <PermissionGate permission="RH.COMPETENCY.MANAGE" redirectTo="/rh">
              <RhAuthorizedPersonnelPage />
            </PermissionGate>
          }
        />
        <Route
          path="signature-registry"
          element={
            <PermissionGate permission="RH.SIGNATURE_REGISTRY.MANAGE" redirectTo="/rh">
              <RhSignatureRegistryPage />
            </PermissionGate>
          }
        />
        <Route
          path="competency-dashboard"
          element={
            <PermissionGate permission="RH.COMPETENCY.MANAGE" redirectTo="/rh">
              <RhCompetencyDashboardPage />
            </PermissionGate>
          }
        />
        <Route
          path="assignment-letters"
          element={
            <PermissionGate permission="RH.COMPETENCY.MANAGE" redirectTo="/rh">
              <RhAssignmentLettersPage />
            </PermissionGate>
          }
        />
        <Route
          path="competency-evaluations"
          element={
            <PermissionGate permission="RH.COMPETENCY.MANAGE" redirectTo="/rh">
              <RhCompetencyEvaluationsPage />
            </PermissionGate>
          }
        />
        <Route
          path="supervision-checklists"
          element={
            <PermissionGate permission="RH.SUPERVISION.MANAGE" redirectTo="/rh">
              <RhSupervisionChecklistsPage />
            </PermissionGate>
          }
        />
        <Route
          path="acknowledgements"
          element={
            <PermissionGate permission="RH.ACKNOWLEDGEMENTS.MANAGE" redirectTo="/rh">
              <RhAcknowledgementsPage />
            </PermissionGate>
          }
        />
        <Route
          path="my-vacations"
          element={
            <PermissionGate permission="ATTENDANCE.SELF.VACATIONS" redirectTo="/rh">
              <MyVacationsPage />
            </PermissionGate>
          }
        />
        <Route
          path="my-acknowledgements"
          element={
            <PermissionGate permission="RH.SELF.ACKNOWLEDGEMENTS" redirectTo="/rh">
              <MyAcknowledgementsPage />
            </PermissionGate>
          }
        />
        <Route
          path="my-supervisions"
          element={
            <PermissionGate permission="RH.SELF.INDUCTION" redirectTo="/rh">
              <RhMySupervisionsPage />
            </PermissionGate>
          }
        />
        <Route
          path="signature-inbox"
          element={
            <PermissionGate permission="RH.SELF.INDUCTION" redirectTo="/rh">
              <RhSignatureInboxPage />
            </PermissionGate>
          }
        />
        <Route path="my-notifications" element={<RhMyNotificationsPage />} />
        <Route
          path="my-induction"
          element={
            <PermissionGate permission="RH.SELF.INDUCTION" redirectTo="/rh">
              <RhMyInductionPage />
            </PermissionGate>
          }
        />
        <Route
          path="my-evaluations"
          element={
            <RoleGate allowedRoles={['ADMIN', 'EDITOR', 'VIEWER']} redirectTo="/rh">
              <MyEvaluationsPage />
            </RoleGate>
          }
        />
        <Route
          path="my-evaluations/:id"
          element={
            <RoleGate allowedRoles={['ADMIN', 'EDITOR', 'VIEWER']} redirectTo="/rh">
              <TakeEvaluationPage />
            </RoleGate>
          }
        />
        <Route
          path="document-sections"
          element={
            <RoleGate allowedRoles={['ADMIN', 'EDITOR']} redirectTo="/rh">
              <DocumentSectionsPage />
            </RoleGate>
          }
        />
        <Route
          path="document-types"
          element={
            <RoleGate allowedRoles={['ADMIN', 'EDITOR']} redirectTo="/rh">
              <DocumentTypesPage />
            </RoleGate>
          }
        />
        <Route path="profile" element={<ProfilePage />} />
      </Route>

      <Route
        path="/helpdesk"
        element={
          <ModuleGuard moduleCode="HELPDESK">
            <HelpdeskLayout />
          </ModuleGuard>
        }
      >
        <Route index element={<Navigate to="/helpdesk/dashboard" replace />} />
        <Route path="dashboard" element={<HelpdeskDashboardPage />} />
        <Route path="my-portal" element={<HelpdeskMyPortalPage />} />
        <Route
          path="assets"
          element={
            <RoleGate allowedRoles={['ADMIN', 'EDITOR']} redirectTo="/helpdesk/my-portal">
              <HelpdeskAssetsPage />
            </RoleGate>
          }
        />
        <Route
          path="assets/:id/expedient"
          element={
            <RoleGate allowedRoles={['ADMIN', 'EDITOR']} redirectTo="/helpdesk/my-portal">
              <HelpdeskAssetExpedientPage />
            </RoleGate>
          }
        />
        <Route
          path="assets/:id/events/:eventId"
          element={
            <RoleGate allowedRoles={['ADMIN', 'EDITOR']} redirectTo="/helpdesk/my-portal">
              <HelpdeskLifecycleEventPage />
            </RoleGate>
          }
        />
        <Route
          path="tickets"
          element={
            <RoleGate allowedRoles={['ADMIN', 'EDITOR']} redirectTo="/helpdesk/my-portal">
              <HelpdeskTicketsPage />
            </RoleGate>
          }
        />
        <Route
          path="tickets/:id"
          element={
            <RoleGate allowedRoles={['ADMIN', 'EDITOR']} redirectTo="/helpdesk/my-portal">
              <HelpdeskTicketDetailPage />
            </RoleGate>
          }
        />
        {/* La pagina clasica de planes se retiro: su listado vive en el panel "Planes" del calendario. */}
        <Route path="maintenance" element={<Navigate to="/helpdesk/maintenance-program" replace />} />
        <Route
          path="calibration"
          element={
            <RoleGate allowedRoles={['ADMIN', 'EDITOR']} redirectTo="/helpdesk/my-portal">
              <HelpdeskCalibrationPage />
            </RoleGate>
          }
        />
        <Route
          path="service-calendar"
          element={
            <RoleGate allowedRoles={['ADMIN', 'EDITOR']} redirectTo="/helpdesk/my-portal">
              <HelpdeskServiceCalendarPage />
            </RoleGate>
          }
        />
        <Route
          path="maintenance-program"
          element={
            <RoleGate allowedRoles={['ADMIN', 'EDITOR']} redirectTo="/helpdesk/my-portal">
              <HelpdeskProgramCalendarPage />
            </RoleGate>
          }
        />
        <Route
          path="assets/:id/program"
          element={
            <RoleGate allowedRoles={['ADMIN', 'EDITOR']} redirectTo="/helpdesk/my-portal">
              <HelpdeskAssetProgramPage />
            </RoleGate>
          }
        />
        <Route
          path="maintenance-templates"
          element={
            <RoleGate allowedRoles={['ADMIN']} redirectTo="/helpdesk/dashboard">
              <HelpdeskMaintenanceTemplatesPage />
            </RoleGate>
          }
        />
        <Route
          path="handovers"
          element={
            <RoleGate allowedRoles={['ADMIN', 'EDITOR']} redirectTo="/helpdesk/my-portal">
              <HelpdeskHandoversPage />
            </RoleGate>
          }
        />
        <Route
          path="movements"
          element={
            <RoleGate allowedRoles={['ADMIN', 'EDITOR']} redirectTo="/helpdesk/my-portal">
              <HelpdeskMovementsPage />
            </RoleGate>
          }
        />
        <Route
          path="catalogs"
          element={
            <RoleGate allowedRoles={['ADMIN']} redirectTo="/helpdesk/dashboard">
              <HelpdeskCatalogsPage />
            </RoleGate>
          }
        />
        <Route
          path="org-structure"
          element={
            <RoleGate allowedRoles={['ADMIN']} redirectTo="/helpdesk/dashboard">
              <HelpdeskOrgStructurePage />
            </RoleGate>
          }
        />
        <Route path="profile" element={<ProfilePage />} />
      </Route>

      <Route
        path="/attendance"
        element={
          <ModuleGuard moduleCode="ATTENDANCE">
            <AttendanceLayout />
          </ModuleGuard>
        }
      >
        <Route index element={<Navigate to="/attendance/dashboard" replace />} />
        <Route path="dashboard" element={<PermissionGate permission="ATTENDANCE.RECORDS.READ" redirectTo="/attendance/profile"><AttendanceDashboardPage /></PermissionGate>} />
        <Route path="commitment" element={<PermissionGate permission="ATTENDANCE.RECORDS.READ" redirectTo="/attendance/profile"><AttendanceCommitmentPage /></PermissionGate>} />
        <Route path="days" element={<PermissionGate permission="ATTENDANCE.RECORDS.READ" redirectTo="/attendance/profile"><AttendanceDaysPage /></PermissionGate>} />
        <Route path="punches" element={<PermissionGate permission="ATTENDANCE.RECORDS.READ" redirectTo="/attendance/profile"><AttendancePunchesPage /></PermissionGate>} />
        <Route path="incidents" element={<PermissionGate permission="ATTENDANCE.RECORDS.READ" redirectTo="/attendance/profile"><AttendanceIncidentsPage /></PermissionGate>} />
        <Route path="vacations" element={<PermissionGate permission={['ATTENDANCE.VACATIONS.READ', 'ATTENDANCE.VACATIONS.MANAGE']} redirectTo="/attendance/profile"><AttendanceVacationsPage /></PermissionGate>} />
        <Route path="schedule" element={<PermissionGate permission="ATTENDANCE.RECORDS.READ" redirectTo="/attendance/profile"><AttendanceSchedulePage /></PermissionGate>} />
        <Route path="shifts" element={<PermissionGate permission="ATTENDANCE.SCHEDULES.WRITE" redirectTo="/attendance/dashboard"><AttendanceShiftsPage /></PermissionGate>} />
        <Route path="employees" element={<PermissionGate permission="ATTENDANCE.RECORDS.READ" redirectTo="/attendance/profile"><AttendanceEmployeesPage /></PermissionGate>} />
        <Route path="employees/:id" element={<PermissionGate permission="ATTENDANCE.RECORDS.READ" redirectTo="/attendance/profile"><AttendanceEmployeeDetailPage /></PermissionGate>} />
        <Route path="devices" element={<PermissionGate permission="ATTENDANCE.DEVICES.MANAGE" redirectTo="/attendance/dashboard"><AttendanceDevicesPage /></PermissionGate>} />
        <Route path="settings" element={<PermissionGate permission="ATTENDANCE.SETTINGS.MANAGE" redirectTo="/attendance/dashboard"><AttendanceSettingsPage /></PermissionGate>} />
        <Route path="profile" element={<ProfilePage />} />
      </Route>

      <Route
        path="/analytical"
        element={
          <ModuleGuard moduleCode="ANALYTICAL">
            <AnalyticalLayout />
          </ModuleGuard>
        }
      >
        <Route index element={<Navigate to="/analytical/results" replace />} />
        <Route path="results" element={<PermissionGate permission="ANALYTICAL.RECORDS.READ" redirectTo="/analytical/profile"><AnalyticalResultsPage /></PermissionGate>} />
        <Route path="capture" element={<PermissionGate permission="ANALYTICAL.RESULTS.CAPTURE" redirectTo="/analytical/results"><AnalyticalCapturePage /></PermissionGate>} />
        <Route path="followups" element={<PermissionGate permission="ANALYTICAL.RECORDS.READ" redirectTo="/analytical/profile"><AnalyticalFollowupsPage /></PermissionGate>} />
        <Route path="closures" element={<PermissionGate permission="ANALYTICAL.RECORDS.READ" redirectTo="/analytical/profile"><AnalyticalClosuresPage /></PermissionGate>} />
        <Route path="dashboard" element={<PermissionGate permission="ANALYTICAL.RECORDS.READ" redirectTo="/analytical/profile"><AnalyticalDashboardPage /></PermissionGate>} />
        <Route path="branches" element={<PermissionGate permission="ANALYTICAL.RECORDS.READ" redirectTo="/analytical/profile"><AnalyticalBranchesPage /></PermissionGate>} />
        <Route path="analytes" element={<PermissionGate permission="ANALYTICAL.RECORDS.READ" redirectTo="/analytical/profile"><AnalyticalAnalytesPage /></PermissionGate>} />
        <Route path="analysts" element={<PermissionGate permission="ANALYTICAL.CATALOG.MANAGE" redirectTo="/analytical/branches"><AnalyticalAnalystsPage /></PermissionGate>} />
        <Route path="capture-windows" element={<PermissionGate permission={['ANALYTICAL.CATALOG.MANAGE', 'ANALYTICAL.CAPTURE.UNLOCK']} redirectTo="/analytical/results"><AnalyticalCaptureWindowsPage /></PermissionGate>} />
        <Route path="profile" element={<ProfilePage />} />
      </Route>

      <Route
        path="/providers"
        element={
          <ModuleGuard moduleCode="PROVIDERS">
            <ProvidersLayout />
          </ModuleGuard>
        }
      >
        <Route index element={<ProvidersListPage />} />
        <Route
          path="dashboard"
          element={
            <PermissionGate permission={['PROVIDERS.DOCUMENTS.READ', 'PROVIDERS.CLIENTS.DOCUMENTS.READ']} redirectTo="/providers">
              <ProvidersDashboardPage />
            </PermissionGate>
          }
        />
        <Route path=":id" element={<ProviderDetailPage />} />
        <Route
          path="catalog"
          element={
            <PermissionGate permission="PROVIDERS.CATALOG.MANAGE" redirectTo="/providers">
              <ProvidersCatalogPage />
            </PermissionGate>
          }
        />
        <Route
          path="categories"
          element={
            <PermissionGate permission="PROVIDERS.CATALOG.MANAGE" redirectTo="/providers">
              <ProviderCategoriesPage />
            </PermissionGate>
          }
        />
        <Route
          path="config"
          element={
            <PermissionGate permission="PROVIDERS.CONFIG.MANAGE" redirectTo="/providers">
              <ProviderConfigPage />
            </PermissionGate>
          }
        />
        <Route
          path="clients"
          element={
            <PermissionGate permission="PROVIDERS.CLIENTS.CATALOG.READ" redirectTo="/providers">
              <ClientsListPage />
            </PermissionGate>
          }
        />
        <Route
          path="clients/:id"
          element={
            <PermissionGate permission="PROVIDERS.CLIENTS.DOCUMENTS.READ" redirectTo="/providers/clients">
              <ClientDetailPage />
            </PermissionGate>
          }
        />
        <Route
          path="clients/catalog"
          element={
            <PermissionGate permission="PROVIDERS.CLIENTS.CATALOG.MANAGE" redirectTo="/providers/clients">
              <ClientsCatalogPage />
            </PermissionGate>
          }
        />
        <Route
          path="clients/categories"
          element={
            <PermissionGate permission="PROVIDERS.CLIENTS.CATALOG.MANAGE" redirectTo="/providers/clients">
              <ClientCategoriesPage />
            </PermissionGate>
          }
        />
        <Route
          path="clients/config"
          element={
            <PermissionGate permission="PROVIDERS.CLIENTS.CONFIG.MANAGE" redirectTo="/providers/clients">
              <ClientConfigPage />
            </PermissionGate>
          }
        />
        <Route
          path="classifications"
          element={
            <PermissionGate permission="PROVIDERS.CLASSIFICATIONS.MANAGE" redirectTo="/providers">
              <ClassificationsPage />
            </PermissionGate>
          }
        />
        <Route path="profile" element={<ProfilePage />} />
      </Route>

      <Route path="/dashboard" element={<Navigate to="/quality/dashboard" replace />} />
      <Route path="/profile" element={<Navigate to="/quality/profile" replace />} />
      <Route path="/documents" element={<Navigate to="/quality/documents" replace />} />
      <Route path="/categories" element={<Navigate to="/quality/categories" replace />} />
      <Route path="/users" element={<Navigate to="/admin/users" replace />} />
      <Route path="/audit" element={<Navigate to="/admin/audit" replace />} />

      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
    </Suspense>
    </RouteErrorBoundary>
    <ToastContainer
      position="bottom-right"
      autoClose={4000}
      hideProgressBar={false}
      closeOnClick
      pauseOnHover
      draggable={false}
      newestOnTop
      theme="light"
      transition={Slide}
      className="unilabor-toast-container"
      toastClassName="unilabor-toast"
      progressClassName="unilabor-toast-progress"
    />
    <ConfirmHost />
  </BrowserRouter>
  );
}

export default App;
