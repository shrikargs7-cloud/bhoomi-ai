import React, { Suspense, lazy } from 'react';
import { BrowserRouter, HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { BhoomiProvider } from './context/BhoomiContext';
import { BhoomiShell } from './components/BhoomiShell';
import { ErrorBoundary } from './components/ErrorBoundary';

const OverviewDashboard = lazy(() => import('./pages/OverviewDashboard').then((m) => ({ default: m.OverviewDashboard })));
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const DocumentsPage = lazy(() => import('./pages/DocumentsPage').then((m) => ({ default: m.DocumentsPage })));
const EvidenceStudioPage = lazy(() => import('./pages/EvidenceStudioPage').then((m) => ({ default: m.EvidenceStudioPage })));
const TitleReportPage = lazy(() => import('./pages/TitleReportPage').then((m) => ({ default: m.TitleReportPage })));
const OwnershipPage = lazy(() => import('./pages/OwnershipPage').then((m) => ({ default: m.OwnershipPage })));
const GisPage = lazy(() => import('./pages/GisPage').then((m) => ({ default: m.GisPage })));
const ValuationPage = lazy(() => import('./pages/ValuationPage').then((m) => ({ default: m.ValuationPage })));
const FinanceDashboardPage = lazy(() => import('./pages/FinanceDashboardPage').then((m) => ({ default: m.FinanceDashboardPage })));
const ResolvePage = lazy(() => import('./pages/ResolvePage').then((m) => ({ default: m.ResolvePage })));
const LabEvaluationPage = lazy(() => import('./pages/LabEvaluationPage').then((m) => ({ default: m.LabEvaluationPage })));
const KisanFarmerPage = lazy(() => import('./pages/KisanFarmerPage').then((m) => ({ default: m.KisanFarmerPage })));
const LandingPage = lazy(() => import('./pages/LandingPage').then((m) => ({ default: m.LandingPage })));
const VoicePage = lazy(() => import('./pages/VoicePage').then((m) => ({ default: m.VoicePage })));
const AdversarialSandboxPage = lazy(() => import('./pages/AdversarialSandboxPage').then((m) => ({ default: m.AdversarialSandbox })));
const LyzrAgentsPage = lazy(() => import('./pages/LyzrAgentsPage').then((m) => ({ default: m.LyzrAgentsPage })));

const RouteFallback: React.FC = () => (
  <div className="mx-auto max-w-7xl px-6 py-12 text-center text-xs font-semibold text-slate-500">
    Loading BhoomiAI workspace module...
  </div>
);

const RouterImpl = import.meta.env.VITE_STATIC_DEMO === 'true' ? HashRouter : BrowserRouter;

export const App: React.FC = () => {
  return (
    <RouterImpl>
      <BhoomiProvider>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            {/* Standalone Public Marketing Website (Image 4 & Section 4) */}
            <Route path="/landing" element={<LandingPage />} />

            {/* Application Shell Wrapped Routes */}
            <Route
              path="/*"
              element={
                <BhoomiShell>
                  <ErrorBoundary>
                    <Routes>
                      {/* Primary BhoomiAI 3.0 Routes */}
                      <Route path="/" element={<KisanFarmerPage />} />
                      <Route path="/overview" element={<OverviewDashboard />} />
                      <Route path="/dashboard" element={<DashboardPage />} />
                      <Route path="/documents" element={<DocumentsPage />} />
                      <Route path="/evidence-studio" element={<EvidenceStudioPage />} />
                      <Route path="/title-report" element={<TitleReportPage />} />
                      <Route path="/ownership" element={<OwnershipPage />} />
                      <Route path="/gis" element={<GisPage />} />
                      <Route path="/finance" element={<FinanceDashboardPage />} />
                      <Route path="/valuation" element={<ValuationPage />} />
                      <Route path="/resolve" element={<ResolvePage />} />
                      <Route path="/lab" element={<LabEvaluationPage />} />
                      <Route path="/adversarial" element={<AdversarialSandboxPage />} />
                      <Route path="/kisan" element={<KisanFarmerPage />} />
                      <Route path="/voice" element={<VoicePage />} />
                      <Route path="/lyzr" element={<LyzrAgentsPage />} />

                      {/* Legacy / Aliased Routes */}
                      <Route path="/oxland" element={<OverviewDashboard />} />
                      <Route path="/rundocs" element={<DocumentsPage />} />
                      <Route path="/reveal-title" element={<TitleReportPage />} />
                      <Route path="/treemonk" element={<OwnershipPage />} />
                      <Route path="/cadaster" element={<GisPage />} />
                      <Route path="/simple-cma" element={<FinanceDashboardPage />} />

                      <Route path="*" element={<Navigate to="/" replace />} />
                    </Routes>
                  </ErrorBoundary>
                </BhoomiShell>
              }
            />
          </Routes>
        </Suspense>
      </BhoomiProvider>
    </RouterImpl>
  );
};

export default App;
