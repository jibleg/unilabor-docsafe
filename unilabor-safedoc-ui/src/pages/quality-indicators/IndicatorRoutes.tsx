import { Navigate, Route, Routes } from 'react-router-dom';
import { PermissionGate } from '../../components/PermissionGate';
import IndicatorBoardPage from './IndicatorBoardPage';
import IndicatorCapturePage from './IndicatorCapturePage';
import IndicatorComparisonPage from './IndicatorComparisonPage';
import IndicatorConfigurationPage from './IndicatorConfigurationPage';

/** Rutas de /quality/indicators; cada una pide el mismo permiso que su opción del sidebar. */
const IndicatorRoutes = () => (
  <Routes>
    <Route
      path="board"
      element={
        <PermissionGate permission="QUALITY.INDICATORS.READ" redirectTo="/quality/profile">
          <IndicatorBoardPage />
        </PermissionGate>
      }
    />
    <Route
      path="comparison"
      element={
        <PermissionGate permission="QUALITY.INDICATORS.READ" redirectTo="/quality/profile">
          <IndicatorComparisonPage />
        </PermissionGate>
      }
    />
    <Route
      path="capture"
      element={
        <PermissionGate permission={['QUALITY.INDICATORS.CAPTURE', 'QUALITY.INDICATORS.MANAGE', 'QUALITY.INDICATORS.UNLOCK']} redirectTo="/quality/profile">
          <IndicatorCapturePage />
        </PermissionGate>
      }
    />
    <Route
      path="configuration"
      element={
        <PermissionGate permission="QUALITY.INDICATORS.MANAGE" redirectTo="/quality/profile">
          <IndicatorConfigurationPage />
        </PermissionGate>
      }
    />
    <Route path="*" element={<Navigate to="/quality/indicators/board" replace />} />
  </Routes>
);

export default IndicatorRoutes;
