import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  ClipboardList,
  Download,
  FileCode2,
  Menu,
  Plus,
  RotateCcw,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { ClaimsWorkbench } from './components/ClaimsWorkbench';
import { EdiExchangeView } from './components/EdiExchangeView';
import { MembersView } from './components/MembersView';
import { NewClaimModal } from './components/NewClaimModal';
import { PlansAndRulesView } from './components/PlansAndRulesView';
import { ProvidersView } from './components/ProvidersView';
import type { Parsed837Claim } from './engine/edi';
import type {
  AdjudicationRule,
  ClaimStatus,
  ClaimType,
  FeeScheduleEntry,
  NetworkStatus,
  Provider,
  WorkspaceState,
} from './types/claims';
import { exportClaimsToCsv } from './utils/format';

type NavTab = 'claims' | 'members' | 'providers' | 'plans' | 'edi';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof ClipboardList }> = [
  { id: 'claims', label: 'Claims Queue', icon: ClipboardList },
  { id: 'members', label: 'Members', icon: Users },
  { id: 'providers', label: 'Providers', icon: Building2 },
  { id: 'plans', label: 'Plans & Rules', icon: Shield },
  { id: 'edi', label: 'EDI 837 / 835', icon: FileCode2 },
];

export default function App() {
  const [workspace, setWorkspace] = useState<WorkspaceState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('claims');
  const [selectedClaimId, setSelectedClaimId] = useState<string | null>('clm-101');
  const [showNewClaimModal, setShowNewClaimModal] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/workspace');
      if (!res.ok) throw new Error('Failed to load workspace data.');
      const data = (await res.json()) as WorkspaceState;
      setWorkspace(data);
      setSelectedClaimId((prev) =>
        prev && data.claims.some((c) => c.id === prev) ? prev : data.claims[0]?.id || null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach OpenClaim server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const apiRequest = async <T,>(url: string, options?: RequestInit): Promise<T> => {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    });
    const body = await res.json();
    if (!res.ok) {
      throw new Error(body.error || `Request failed (${res.status})`);
    }
    return body as T;
  };

  const handleCreateManualClaim = async (payload: {
    claimType: ClaimType;
    memberId: string;
    providerId: string;
    serviceDateFrom: string;
    serviceDateTo: string;
    primaryDiagnosis: string;
    priorAuthNumber?: string;
    autoAdjudicate: boolean;
    serviceLines: Array<{
      cptCode: string;
      units: number;
      billedAmount: number;
      placeOfService: string;
    }>;
  }) => {
    const res = await apiRequest<{ claim: { id: string }; workspace: WorkspaceState }>(
      '/api/claims',
      { method: 'POST', body: JSON.stringify(payload) }
    );
    setWorkspace(res.workspace);
    setSelectedClaimId(res.claim.id);
    setActiveTab('claims');
  };

  const handleImport837 = async (rawEdi: string, autoAdjudicate: boolean) => {
    const res = await apiRequest<{ claim: { id: string }; workspace: WorkspaceState }>(
      '/api/edi/ingest-837',
      {
        method: 'POST',
        body: JSON.stringify({ rawEdi, commit: true, autoAdjudicate }),
      }
    );
    setWorkspace(res.workspace);
    setSelectedClaimId(res.claim.id);
  };

  const handlePreview837 = async (rawEdi: string) => {
    const res = await apiRequest<{ parsed: Parsed837Claim }>('/api/edi/ingest-837', {
      method: 'POST',
      body: JSON.stringify({ rawEdi, commit: false }),
    });
    return res.parsed;
  };

  const handleAdjudicateClaim = async (claimId: string) => {
    const res = await apiRequest<{ workspace: WorkspaceState }>(
      `/api/claims/${claimId}/adjudicate`,
      { method: 'POST' }
    );
    setWorkspace(res.workspace);
  };

  const handleBatchAdjudicate = async () => {
    const res = await apiRequest<{ workspace: WorkspaceState }>(
      '/api/claims/batch-adjudicate',
      { method: 'POST' }
    );
    setWorkspace(res.workspace);
  };

  const handleDecision = async (
    claimId: string,
    payload: { status: ClaimStatus; note: string; priorAuthNumber?: string }
  ) => {
    const res = await apiRequest<{ workspace: WorkspaceState }>(
      `/api/claims/${claimId}/decision`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
    setWorkspace(res.workspace);
  };

  const handleCreateMember = async (payload: {
    firstName: string;
    lastName: string;
    dob: string;
    gender: 'F' | 'M' | 'X';
    planId: string;
    groupName: string;
    email: string;
  }) => {
    const res = await apiRequest<{ workspace: WorkspaceState }>('/api/members', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setWorkspace(res.workspace);
  };

  const handleCreateProvider = async (payload: {
    name: string;
    organization: string;
    npi: string;
    specialty: string;
    networkStatus: NetworkStatus;
    feeScheduleTier: Provider['feeScheduleTier'];
    city: string;
    state: string;
  }) => {
    const res = await apiRequest<{ workspace: WorkspaceState }>('/api/providers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setWorkspace(res.workspace);
  };

  const handleUpdateRule = async (
    ruleId: string,
    patch: Partial<Pick<AdjudicationRule, 'enabled' | 'thresholdValue' | 'action'>>
  ) => {
    const res = await apiRequest<{ workspace: WorkspaceState }>(`/api/rules/${ruleId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    setWorkspace(res.workspace);
  };

  const handleUpdateFeeEntry = async (
    cptCode: string,
    patch: Partial<Pick<FeeScheduleEntry, 'standardAllowed' | 'requiresPriorAuth'>>
  ) => {
    const res = await apiRequest<{ workspace: WorkspaceState }>(
      `/api/fee-schedule/${cptCode}`,
      { method: 'PATCH', body: JSON.stringify(patch) }
    );
    setWorkspace(res.workspace);
  };

  const handleGenerate835 = async (markPaid: boolean) => {
    const res = await apiRequest<{ x12: string; workspace: WorkspaceState }>(
      '/api/edi/generate-835',
      { method: 'POST', body: JSON.stringify({ markPaid }) }
    );
    setWorkspace(res.workspace);
    return res.x12;
  };

  const handleResetDemo = async () => {
    const res = await apiRequest<WorkspaceState>('/api/workspace/reset', { method: 'POST' });
    setWorkspace(res);
    setSelectedClaimId(res.claims[0]?.id || null);
    setConfirmReset(false);
  };

  const handleExportCsv = () => {
    if (!workspace) return;
    const csv = exportClaimsToCsv(workspace.claims);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `openclaim_ledger_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const currentSectionLabel = NAV_ITEMS.find((i) => i.id === activeTab)?.label || 'Claims Queue';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar (240px) */}
      <aside className="hidden md:flex md:w-60 md:flex-col md:border-r md:border-slate-200 md:bg-white shrink-0">
        <div className="flex h-14 items-center border-b border-slate-200 px-5">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            OpenClaim
          </span>
        </div>

        <nav aria-label="Primary workspace navigation" className="flex-1 space-y-1 px-3 py-4">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-4 space-y-2">
          <div className="text-[11px] text-slate-500">
            Apache-2.0 Open-Source Claims Engine
          </div>
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset Sample Dataset
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleResetDemo()}
                className="rounded bg-rose-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-rose-800"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-600"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 flex w-64 flex-col bg-white border-r border-slate-200">
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
              <span className="font-display text-lg font-bold text-slate-900">OpenClaim</span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className="rounded p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 p-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2.5 text-xs font-medium ${
                      active
                        ? 'bg-teal-50 text-teal-800'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 md:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 truncate">
              <span className="font-semibold text-slate-900 md:hidden">OpenClaim</span>
              <span className="hidden md:inline text-slate-400">OpenClaim</span>
              <span aria-hidden="true">/</span>
              <h1 className="font-display text-sm font-semibold text-slate-900 truncate">
                {currentSectionLabel}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {workspace && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export CSV
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowNewClaimModal(true)}
              disabled={!workspace}
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              New Claim
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          {loading ? (
            <div className="space-y-4" aria-label="Loading claims workspace">
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-24 animate-pulse rounded-lg border border-slate-200 bg-white"
                  />
                ))}
              </div>
              <div className="h-80 animate-pulse rounded-lg border border-slate-200 bg-white" />
            </div>
          ) : error || !workspace ? (
            <div className="rounded-lg border border-rose-200 bg-white p-8 text-center">
              <p className="text-sm font-semibold text-rose-800">
                {error || 'Unable to load workspace.'}
              </p>
              <button
                type="button"
                onClick={() => void loadWorkspace()}
                className="mt-4 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800"
              >
                Retry Connection
              </button>
            </div>
          ) : (
            <>
              {activeTab === 'claims' && (
                <ClaimsWorkbench
                  claims={workspace.claims}
                  members={workspace.members}
                  providers={workspace.providers}
                  plans={workspace.plans}
                  selectedClaimId={selectedClaimId}
                  onSelectClaim={setSelectedClaimId}
                  onAdjudicateClaim={handleAdjudicateClaim}
                  onBatchAdjudicate={handleBatchAdjudicate}
                  onDecision={handleDecision}
                  onOpenNewClaim={() => setShowNewClaimModal(true)}
                />
              )}
              {activeTab === 'members' && (
                <MembersView
                  members={workspace.members}
                  plans={workspace.plans}
                  claims={workspace.claims}
                  onCreateMember={handleCreateMember}
                />
              )}
              {activeTab === 'providers' && (
                <ProvidersView
                  providers={workspace.providers}
                  claims={workspace.claims}
                  onCreateProvider={handleCreateProvider}
                />
              )}
              {activeTab === 'plans' && (
                <PlansAndRulesView
                  plans={workspace.plans}
                  rules={workspace.rules}
                  feeSchedule={workspace.feeSchedule}
                  onUpdateRule={handleUpdateRule}
                  onUpdateFeeEntry={handleUpdateFeeEntry}
                />
              )}
              {activeTab === 'edi' && (
                <EdiExchangeView
                  claims={workspace.claims}
                  onPreview837={handlePreview837}
                  onCommit837={async (rawEdi, autoAdj) => {
                    await handleImport837(rawEdi, autoAdj);
                  }}
                  onGenerate835={handleGenerate835}
                />
              )}
            </>
          )}
        </main>
      </div>

      {showNewClaimModal && workspace && (
        <NewClaimModal
          members={workspace.members}
          providers={workspace.providers}
          feeSchedule={workspace.feeSchedule}
          onClose={() => setShowNewClaimModal(false)}
          onCreateManual={handleCreateManualClaim}
          onImport837={handleImport837}
        />
      )}
    </div>
  );
}
