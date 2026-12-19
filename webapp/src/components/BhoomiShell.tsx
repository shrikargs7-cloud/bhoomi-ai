import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  FileText,
  FileSearch,
  GitBranch,
  MapPin,
  Calculator,
  ChevronDown,
  Plus,
  Globe,
  LogIn,
  LogOut,
  X,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  Sprout,
  Search,
  Check,
  FileCheck,
  Cpu,
  Target,
  TrendingUp,
  Mic,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { useBhoomi } from '../context/BhoomiContext';
import { DocumentEvidenceModal } from './DocumentEvidenceModal';
import { KisanVoiceAssistantModal } from './KisanVoiceAssistantModal';

const AUDIT_SUB_ITEMS = [
  { to: '/lyzr', label: 'Lyzr Agent Hub', icon: Sparkles },
  { to: '/gis', label: 'Satellite Map', icon: MapPin },
  { to: '/evidence-studio', label: 'OCR Studio', icon: FileSearch },
  { to: '/documents', label: 'Documents & OCR', icon: FileText },
  { to: '/title-report', label: 'Title Audit (R1–R16)', icon: FileCheck },
  { to: '/ownership', label: 'Ownership Tree', icon: GitBranch },
  { to: '/resolve', label: 'Fix Issues', icon: Target },
  { to: '/overview', label: 'Executive Overview', icon: LayoutDashboard },
  { to: '/landing', label: 'Public Site', icon: Globe },
];

const AI_SECURITY_SUB_ITEMS = [
  { to: '/adversarial', label: 'Fraud Sandbox', icon: ShieldAlert },
  { to: '/lab', label: 'AI Model Lab', icon: Cpu },
];

export const BhoomiShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    activeCaseId,
    activeCase,
    casesList,
    selectCase,
    createCase,
    lang,
    setLang,
    t,
    user,
    loginUser,
    registerUser,
    logoutUser,
    toast,
    apiStatus,
    checkApiHealth,
    refreshCase,
  } = useBhoomi();

  const [caseMenuOpen, setCaseMenuOpen] = useState(false);
  const [caseSearch, setCaseSearch] = useState('');
  const [showGlobalVoice, setShowGlobalVoice] = useState(false);
  const caseMenuRef = useRef<HTMLDivElement>(null);

  const [showNewCaseModal, setShowNewCaseModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');

  const [ncName, setNcName] = useState('');
  const [ncSurvey, setNcSurvey] = useState('');
  const [ncVillage, setNcVillage] = useState('');
  const [ncHobli, setNcHobli] = useState('');
  const [ncTaluk, setNcTaluk] = useState('');
  const [ncDistrict, setNcDistrict] = useState('');
  const [ncConsent, setNcConsent] = useState(false);

  const [authEmail, setAuthEmail] = useState('');
  const [authPass, setAuthPass] = useState('');
  const [authName, setAuthName] = useState('');
  const [authRole, setAuthRole] = useState<'farmer' | 'reviewer'>('farmer');

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (caseMenuRef.current && !caseMenuRef.current.contains(e.target as Node)) {
        setCaseMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCaseMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const handleCreateCaseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const created = await createCase({
      case_name: ncName,
      survey_number: ncSurvey,
      village: ncVillage,
      hobli: ncHobli,
      taluk: ncTaluk,
      district: ncDistrict,
      external_llm_consent: ncConsent,
    });
    if (created) {
      setShowNewCaseModal(false);
      setNcName('');
      setNcSurvey('');
      setNcVillage('');
      setNcHobli('');
      setNcTaluk('');
      setNcDistrict('');
      setNcConsent(false);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    let ok = false;
    if (authMode === 'login') {
      ok = await loginUser(authEmail, authPass);
    } else {
      ok = await registerUser(authName, authEmail, authPass, authRole);
    }
    if (ok) {
      setShowAuthModal(false);
      setAuthPass('');
    }
  };

  const path = location.pathname;
  const isFarmerMode = path === '/' || path === '/kisan';
  const isBankerMode = path === '/finance' || path === '/valuation' || path === '/simple-cma';
  const isAiSecurityMode = path === '/adversarial' || path === '/lab';
  const isAuditMode = !isFarmerMode && !isBankerMode && !isAiSecurityMode;

  const pendingDiscs = activeCase?.discrepancies.filter((d) => d.review_status !== 'resolved').length || 0;

  const filteredCases = casesList.filter((c) => {
    if (!caseSearch.trim()) return true;
    const q = caseSearch.toLowerCase();
    return (
      c.case_id.toLowerCase().includes(q) ||
      c.case_name.toLowerCase().includes(q) ||
      (c.survey_number && c.survey_number.toLowerCase().includes(q)) ||
      (c.village && c.village.toLowerCase().includes(q))
    );
  });

  return (
    <div className="min-h-screen bg-[#f8fafc] flex flex-col font-sans text-slate-900 antialiased">
      {/* CALM, AIRY ROLE-FIRST TOP NAVIGATION BAR */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Left: Brand Logo */}
          <NavLink to="/" className="flex items-center gap-2.5 shrink-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-700 text-white shadow-xs">
              <Sprout className="h-5 w-5" />
            </div>
            <div className="hidden sm:block">
              <span className="text-base font-extrabold tracking-tight text-slate-900 block leading-none">
                Bhoomi<span className="text-emerald-700">AI</span>
              </span>
              <span className="text-[10px] font-medium text-slate-500 block mt-0.5">
                Direct Land &amp; Credit Intelligence
              </span>
            </div>
          </NavLink>

          {/* Center: 4 Clear Role & Intelligence Mode Pills */}
          <nav className="flex items-center gap-1 bg-slate-100 p-1 rounded-2xl border border-slate-200/80 overflow-x-auto">
            <button
              type="button"
              onClick={() => navigate('/kisan')}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                isFarmerMode ? 'bg-emerald-700 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Farmer</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('/finance')}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                isBankerMode ? 'bg-emerald-700 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Calculator className="w-3.5 h-3.5" />
              <span>Banker</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('/gis')}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                isAuditMode ? 'bg-emerald-700 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>Map &amp; AI Audit</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('/adversarial')}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                isAiSecurityMode ? 'bg-emerald-700 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>AI &amp; Fraud Lab</span>
            </button>
          </nav>

          {/* Right: Compact Parcel Switcher, Language, Voice AI, API Status & Auth */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Compact Parcel Switcher */}
            <div ref={caseMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setCaseMenuOpen((o) => !o)}
                className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 transition cursor-pointer"
              >
                <span className="truncate max-w-[90px] sm:max-w-[130px]">
                  {activeCase?.survey_number ? `Sy ${activeCase.survey_number}` : 'No File'}
                </span>
                <ChevronDown className={`w-3.5 h-3.5 text-slate-500 transition-transform ${caseMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {caseMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-72 rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl overflow-hidden z-50">
                  <div className="border-b border-slate-100 p-2.5 bg-slate-50">
                    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
                      <Search className="h-3.5 w-3.5 text-slate-400" />
                      <input
                        autoFocus
                        value={caseSearch}
                        onChange={(e) => setCaseSearch(e.target.value)}
                        placeholder="Search survey or case..."
                        className="w-full text-xs text-slate-800 placeholder-slate-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 text-xs">
                    {filteredCases.map((c) => {
                      const isSel = c.case_id === activeCaseId;
                      return (
                        <button
                          key={c.case_id}
                          type="button"
                          onClick={() => {
                            selectCase(c.case_id);
                            setCaseMenuOpen(false);
                            setCaseSearch('');
                          }}
                          className={`flex w-full items-start justify-between p-2.5 text-left transition cursor-pointer ${
                            isSel ? 'bg-emerald-50 text-emerald-950 font-bold' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div>
                            <span className="font-mono text-[11px] block">
                              Sy {c.survey_number || 'N/A'} · {c.case_id}
                            </span>
                            <span className="text-[10px] text-slate-500 font-normal">{c.case_name}</span>
                          </div>
                          {isSel && <Check className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />}
                        </button>
                      );
                    })}
                  </div>

                  <div className="border-t border-slate-100 p-2 bg-slate-50">
                    <button
                      type="button"
                      onClick={() => {
                        setCaseMenuOpen(false);
                        setShowNewCaseModal(true);
                      }}
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-700 py-2 text-xs font-bold text-white hover:bg-emerald-800 transition cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Create New Case</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Lyzr Agent Orchestration Trigger */}
            <button
              type="button"
              onClick={() => navigate('/lyzr')}
              className={`hidden sm:inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                path === '/lyzr'
                  ? 'bg-amber-400 border-amber-500 text-slate-950 shadow-xs'
                  : 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-900'
              }`}
              title="Open Lyzr Multi-Agent Orchestration Hub"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Lyzr AI</span>
            </button>

            {/* Voice AI Trigger */}
            <button
              type="button"
              onClick={() => setShowGlobalVoice(true)}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3 py-1.5 text-xs font-bold text-emerald-800 transition cursor-pointer"
              title="Open BhoomiAI Free Voice Assistant"
            >
              <Mic className="w-3.5 h-3.5" />
              <span>Voice</span>
            </button>

            {/* EN / ಕನ್ನಡ Switch */}
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'kn' : 'en')}
              className="hidden md:inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700 transition cursor-pointer"
              title="Switch Language"
            >
              <Globe className="w-3.5 h-3.5 text-emerald-700" />
              <span>{lang === 'en' ? 'ಕನ್ನಡ' : 'EN'}</span>
            </button>

            {/* Subtle API Health Dot / Reconnect */}
            {apiStatus === 'online' ? (
              <span
                className="hidden lg:inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-semibold text-emerald-800"
                title="Backend API Connected"
              >
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>Live</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  const ok = await checkApiHealth();
                  if (ok) await refreshCase();
                }}
                className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-1 text-[11px] font-bold text-rose-800 hover:bg-rose-100 transition cursor-pointer"
              >
                <RefreshCw className={`h-3 w-3 ${apiStatus === 'checking' ? 'animate-spin' : ''}`} />
                <span>Reconnect</span>
              </button>
            )}

            {/* Auth Toggle */}
            {user ? (
              <button
                type="button"
                onClick={logoutUser}
                className="hidden md:inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-rose-700 hover:border-rose-200 transition cursor-pointer"
                title={`Signed in as ${user.name}`}
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="hidden md:inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5 text-emerald-700" />
                <span>Sign in</span>
              </button>
            )}
          </div>
        </div>

        {/* CONTEXTUAL SUB-NAV: SHOWN FOR "Map & AI Audit" OR "AI & Fraud Lab" */}
        {(isAuditMode || isAiSecurityMode) && (
          <div className="bg-slate-50 border-t border-slate-200">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex items-center gap-1.5 overflow-x-auto">
              {(isAiSecurityMode ? AI_SECURITY_SUB_ITEMS : AUDIT_SUB_ITEMS).map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) =>
                      `inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition ${
                        isActive
                          ? 'bg-white text-emerald-800 border border-emerald-200 shadow-2xs font-bold'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                      }`
                    }
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                    {item.to === '/title-report' && pendingDiscs > 0 && (
                      <span className="rounded-full bg-amber-400 px-1.5 text-[10px] font-extrabold text-slate-900">
                        {pendingDiscs}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* Main Content Area */}
      <main className="flex-1 px-4 sm:px-6 py-6 md:py-8 max-w-7xl w-full mx-auto">
        {children}
      </main>

      {/* Global Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-[110] flex items-center gap-2 rounded-xl px-4 py-3 text-xs font-semibold text-white shadow-2xl ring-1 ${
            toast.type === 'err'
              ? 'bg-rose-800 ring-rose-500'
              : toast.type === 'warn'
                ? 'bg-amber-800 ring-amber-400'
                : 'bg-emerald-900 ring-emerald-500'
          }`}
        >
          {toast.type === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          ) : (
            <AlertTriangle className="h-4 w-4 text-amber-300" />
          )}
          <span>{toast.msg}</span>
        </div>
      )}

      <DocumentEvidenceModal />
      <KisanVoiceAssistantModal isOpen={showGlobalVoice} onClose={() => setShowGlobalVoice(false)} />

      {/* Create New Case Modal */}
      {showNewCaseModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          onClick={() => setShowNewCaseModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl ring-1 ring-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">{t('new_case_full')}</h3>
              <button
                type="button"
                onClick={() => setShowNewCaseModal(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateCaseSubmit} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700">Case Name *</label>
                <input
                  required
                  value={ncName}
                  onChange={(e) => setNcName(e.target.value)}
                  placeholder="e.g. Doddaballapur Survey 45/2 Purchase Check"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-emerald-600 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700">Survey Number *</label>
                  <input
                    required
                    value={ncSurvey}
                    onChange={(e) => setNcSurvey(e.target.value)}
                    placeholder="e.g. 45/2"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-emerald-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700">Village</label>
                  <input
                    value={ncVillage}
                    onChange={(e) => setNcVillage(e.target.value)}
                    placeholder="Village name"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="font-semibold text-slate-700">Hobli</label>
                  <input
                    value={ncHobli}
                    onChange={(e) => setNcHobli(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 focus:border-emerald-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700">Taluk</label>
                  <input
                    value={ncTaluk}
                    onChange={(e) => setNcTaluk(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 focus:border-emerald-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700">District</label>
                  <input
                    value={ncDistrict}
                    onChange={(e) => setNcDistrict(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>
              <label className="flex items-start gap-2 rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-700 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ncConsent}
                  onChange={(e) => setNcConsent(e.target.checked)}
                  className="mt-0.5 accent-emerald-600"
                />
                <span>
                  I grant informed consent (DPDP Act 2023) if external Vision-LLM extraction is needed; otherwise keep all parsing 100% local.
                </span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewCaseModal(false)}
                  className="rounded-lg px-3 py-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-700 px-4 py-1.5 font-bold text-white hover:bg-emerald-800 cursor-pointer"
                >
                  Create Case
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Auth Modal */}
      {showAuthModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          onClick={() => setShowAuthModal(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl ring-1 ring-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {authMode === 'login' ? t('sign_in') : 'Register Account'}
              </h3>
              <button
                type="button"
                onClick={() => setShowAuthModal(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAuthSubmit} className="mt-4 space-y-3 text-xs">
              {authMode === 'register' && (
                <div>
                  <label className="font-semibold text-slate-700">Full Name</label>
                  <input
                    required
                    value={authName}
                    onChange={(e) => setAuthName(e.target.value)}
                    placeholder="Your name"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              )}
              <div>
                <label className="font-semibold text-slate-700">Email Address</label>
                <input
                  required
                  type="email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-emerald-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700">Password</label>
                <input
                  required
                  type="password"
                  value={authPass}
                  onChange={(e) => setAuthPass(e.target.value)}
                  placeholder="Password"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-emerald-600 focus:outline-none"
                />
              </div>
              {authMode === 'register' && (
                <div>
                  <label className="font-semibold text-slate-700">Role</label>
                  <select
                    value={authRole}
                    onChange={(e) => setAuthRole(e.target.value as any)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-emerald-600 focus:outline-none"
                  >
                    <option value="farmer">Farmer / Landowner</option>
                    <option value="reviewer">Field Reviewer</option>
                  </select>
                </div>
              )}
              <button
                type="submit"
                className="mt-2 w-full rounded-lg bg-emerald-700 py-2 font-bold text-white hover:bg-emerald-800 cursor-pointer"
              >
                {authMode === 'login' ? t('sign_in') : 'Create Account'}
              </button>
            </form>
            <div className="mt-3 text-center text-[11px] text-slate-500">
              {authMode === 'login' ? (
                <button
                  type="button"
                  onClick={() => setAuthMode('register')}
                  className="font-semibold text-emerald-700 hover:underline cursor-pointer"
                >
                  Need an account? Register here
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setAuthMode('login')}
                  className="font-semibold text-emerald-700 hover:underline cursor-pointer"
                >
                  Already have an account? Sign in
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
