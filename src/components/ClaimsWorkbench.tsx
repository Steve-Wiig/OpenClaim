import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Play,
  Search,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import type {
  BenefitPlan,
  Claim,
  ClaimStatus,
  Member,
  Provider,
} from '../types/claims';
import { formatCurrency } from '../utils/format';
import { EobModal } from './EobModal';
import { StatusTag } from './StatusTag';

interface ClaimsWorkbenchProps {
  claims: Claim[];
  members: Member[];
  providers: Provider[];
  plans: BenefitPlan[];
  selectedClaimId: string | null;
  onSelectClaim: (claimId: string | null) => void;
  onAdjudicateClaim: (claimId: string) => Promise<void>;
  onBatchAdjudicate: () => Promise<void>;
  onDecision: (
    claimId: string,
    payload: { status: ClaimStatus; note: string; priorAuthNumber?: string }
  ) => Promise<void>;
  onOpenNewClaim: () => void;
}

const STATUS_TABS: Array<'All' | ClaimStatus> = [
  'All',
  'Submitted',
  'Pended',
  'Approved',
  'Paid',
  'Denied',
];

export function ClaimsWorkbench({
  claims,
  members,
  providers,
  plans,
  selectedClaimId,
  onSelectClaim,
  onAdjudicateClaim,
  onBatchAdjudicate,
  onDecision,
  onOpenNewClaim,
}: ClaimsWorkbenchProps) {
  const [statusFilter, setStatusFilter] = useState<'All' | ClaimStatus>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [examinerNote, setExaminerNote] = useState('');
  const [paInput, setPaInput] = useState('');
  const [showEobForId, setShowEobForId] = useState<string | null>(null);

  const memberMap = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const providerMap = useMemo(() => new Map(providers.map((p) => [p.id, p])), [providers]);
  const planMap = useMemo(() => new Map(plans.map((p) => [p.id, p])), [plans]);

  const metrics = useMemo(() => {
    const submittedCount = claims.filter((c) => c.status === 'Submitted').length;
    const pendedClaims = claims.filter((c) => c.status === 'Pended');
    const pendedBilled = pendedClaims.reduce((s, c) => s + c.totalBilled, 0);
    const approvedPayable = claims
      .filter((c) => c.status === 'Approved')
      .reduce((s, c) => s + c.totalNetPay, 0);
    const paidYtd = claims
      .filter((c) => c.status === 'Paid')
      .reduce((s, c) => s + c.totalNetPay, 0);

    return {
      submittedCount,
      pendedCount: pendedClaims.length,
      pendedBilled,
      approvedPayable,
      paidYtd,
    };
  }, [claims]);

  const filteredClaims = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return claims.filter((c) => {
      if (statusFilter !== 'All' && c.status !== statusFilter) return false;
      if (!q) return true;
      const member = memberMap.get(c.memberId);
      const provider = providerMap.get(c.providerId);
      const haystack = [
        c.claimNumber,
        c.primaryDiagnosis,
        c.status,
        member ? `${member.firstName} ${member.lastName} ${member.subscriberId}` : '',
        provider ? `${provider.name} ${provider.organization} ${provider.npi}` : '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [claims, statusFilter, searchQuery, memberMap, providerMap]);

  const selectedClaim = useMemo(
    () => claims.find((c) => c.id === selectedClaimId) || null,
    [claims, selectedClaimId]
  );

  const eobClaim = useMemo(
    () => claims.find((c) => c.id === showEobForId) || null,
    [claims, showEobForId]
  );

  const runAction = async (key: string, fn: () => Promise<void>) => {
    setBusyAction(key);
    try {
      await fn();
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <section
        aria-label="Claims queue summary"
        className="grid grid-cols-1 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-2 sm:divide-x lg:grid-cols-4 lg:divide-y-0"
      >
        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Ready for Auto-Adjudication</div>
          <div className="mt-1.5 flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between">
            <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {metrics.submittedCount}
            </span>
            <span className="text-xs text-slate-500 whitespace-nowrap">Submitted queue</span>
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Pended Examiner Review</div>
          <div className="mt-1.5 flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between">
            <span className="font-mono text-2xl font-semibold text-amber-700 tabular-nums">
              {metrics.pendedCount}
            </span>
            <span className="font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
              {formatCurrency(metrics.pendedBilled)} billed
            </span>
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Approved Payable (835 Ready)</div>
          <div className="mt-1.5 flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between">
            <span className="font-mono text-2xl font-semibold text-teal-700 tabular-nums">
              {formatCurrency(metrics.approvedPayable)}
            </span>
            <span className="text-xs text-slate-500 whitespace-nowrap">Awaiting EFT</span>
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Disbursed Paid YTD</div>
          <div className="mt-1.5 flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between">
            <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {formatCurrency(metrics.paidYtd)}
            </span>
            <span className="text-xs text-slate-500 whitespace-nowrap">Settled claims</span>
          </div>
        </div>
      </section>

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-md border border-slate-200 bg-white p-1">
          {STATUS_TABS.map((tab) => {
            const count =
              tab === 'All'
                ? claims.length
                : claims.filter((c) => c.status === tab).length;
            const active = statusFilter === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`rounded px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {tab} <span className="ml-1 font-mono opacity-75 tabular-nums">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search claim #, member, NPI, ICD-10..."
              aria-label="Search claims queue"
              className="w-60 sm:w-64 rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
            />
          </div>

          <button
            type="button"
            disabled={metrics.submittedCount === 0 || busyAction === 'batch'}
            onClick={() => runAction('batch', onBatchAdjudicate)}
            className="inline-flex items-center gap-1.5 rounded-md border border-teal-700 bg-white px-3 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            {busyAction === 'batch'
              ? 'Adjudicating...'
              : `Auto-Adjudicate Submitted (${metrics.submittedCount})`}
          </button>
        </div>
      </div>

      {/* Claims Table + Adjudication Detail Split */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
        <div
          className={`rounded-lg border border-slate-200 bg-white overflow-hidden ${
            selectedClaim ? 'xl:col-span-7' : 'xl:col-span-12'
          }`}
        >
          {filteredClaims.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-sm font-medium text-slate-900">No matching claims found</p>
              <p className="mt-1 text-xs text-slate-500">
                Adjust your status filter or search query, or submit a new CMS-1500 / X12 837P claim.
              </p>
              <div className="mt-4 flex justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('All');
                    setSearchQuery('');
                  }}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Reset Filters
                </button>
                <button
                  type="button"
                  onClick={onOpenNewClaim}
                  className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
                >
                  New Claim
                </button>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                    <th className="py-2.5 pl-3 pr-1.5 sm:pl-4 sm:pr-2.5 font-medium whitespace-nowrap">Claim #</th>
                    <th className="py-2.5 px-1.5 sm:px-2.5 font-medium whitespace-nowrap">Member</th>
                    {!selectedClaim && (
                      <th className="hidden md:table-cell py-2.5 px-2.5 font-medium whitespace-nowrap">
                        Provider
                      </th>
                    )}
                    <th className="hidden sm:table-cell py-2.5 px-2.5 font-medium whitespace-nowrap">
                      DOS / ICD-10
                    </th>
                    <th className="hidden sm:table-cell py-2.5 px-2.5 text-right font-medium whitespace-nowrap">
                      Billed
                    </th>
                    {!selectedClaim && (
                      <th className="hidden lg:table-cell py-2.5 px-2.5 text-right font-medium whitespace-nowrap">
                        Allowed
                      </th>
                    )}
                    <th className="py-2.5 px-1.5 sm:px-2.5 text-right font-medium whitespace-nowrap">
                      Net Pay
                    </th>
                    <th className="py-2.5 pl-1.5 pr-3 sm:pl-2.5 sm:pr-4 font-medium whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredClaims.map((claim) => {
                    const member = memberMap.get(claim.memberId);
                    const provider = providerMap.get(claim.providerId);
                    const isSelected = claim.id === selectedClaimId;
                    return (
                      <tr
                        key={claim.id}
                        className={`transition-colors ${
                          isSelected ? 'bg-teal-50/60' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-2.5 pl-3 pr-1.5 sm:pl-4 sm:pr-2.5 font-mono font-medium text-slate-900 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              onSelectClaim(claim.id);
                              setPaInput(claim.priorAuthNumber || '');
                              setExaminerNote('');
                            }}
                            className="text-left hover:text-teal-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 rounded"
                          >
                            {claim.claimNumber}
                          </button>
                          <div className="text-[11px] font-normal text-slate-500">
                            {claim.claimType} · {claim.serviceLines.length}L
                          </div>
                        </td>
                        <td className="py-2.5 px-1.5 sm:px-2.5">
                          <div className="font-medium text-slate-900">
                            {member ? `${member.firstName} ${member.lastName}` : claim.memberId}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {member?.subscriberId || '—'}
                          </div>
                        </td>
                        {!selectedClaim && (
                          <td className="hidden md:table-cell py-2.5 px-2.5">
                            <div className="font-medium text-slate-800">
                              {provider?.name || '—'}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {provider?.networkStatus}
                            </div>
                          </td>
                        )}
                        <td className="hidden sm:table-cell py-2.5 px-2.5 font-mono text-slate-600 whitespace-nowrap">
                          <div>{claim.serviceDateFrom}</div>
                          <div className="text-[11px] text-slate-500">{claim.primaryDiagnosis}</div>
                        </td>
                        <td className="hidden sm:table-cell py-2.5 px-2.5 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                          {formatCurrency(claim.totalBilled)}
                        </td>
                        {!selectedClaim && (
                          <td className="hidden lg:table-cell py-2.5 px-2.5 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                            {claim.totalAllowed > 0 ? formatCurrency(claim.totalAllowed) : '—'}
                          </td>
                        )}
                        <td className="py-2.5 px-1.5 sm:px-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          {claim.adjudicatedDate ? formatCurrency(claim.totalNetPay) : '—'}
                        </td>
                        <td className="py-2.5 pl-1.5 pr-3 sm:pl-2.5 sm:pr-4 whitespace-nowrap">
                          <StatusTag status={claim.status} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Claim Detail & Adjudication Workbench Inspector */}
        {selectedClaim && (
          <aside
            aria-label={`Adjudication workbench for ${selectedClaim.claimNumber}`}
            className="xl:col-span-5 rounded-lg border border-slate-200 bg-white flex flex-col"
          >
            {(() => {
              const member = memberMap.get(selectedClaim.memberId);
              const provider = providerMap.get(selectedClaim.providerId);
              const plan = planMap.get(selectedClaim.planId);
              const dedLimit =
                provider?.networkStatus === 'Out-of-Network'
                  ? plan?.outOfNetworkDeductible || 2500
                  : plan?.inNetworkDeductible || 1000;
              const dedUsed =
                provider?.networkStatus === 'Out-of-Network'
                  ? member?.oonDeductibleUsedYtd || 0
                  : member?.deductibleUsedYtd || 0;
              const oopLimit =
                provider?.networkStatus === 'Out-of-Network'
                  ? plan?.outOfNetworkOopMax || 8000
                  : plan?.inNetworkOopMax || 4500;
              const oopUsed =
                provider?.networkStatus === 'Out-of-Network'
                  ? member?.oonOopUsedYtd || 0
                  : member?.oopUsedYtd || 0;

              return (
                <>
                  <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <h2 className="font-mono text-base font-bold text-slate-900">
                          {selectedClaim.claimNumber}
                        </h2>
                        <StatusTag status={selectedClaim.status} />
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {selectedClaim.sourceFormat} · Received {selectedClaim.receivedDate} · ICD-10{' '}
                        <span className="font-mono text-slate-700">
                          {selectedClaim.primaryDiagnosis}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectClaim(null)}
                      aria-label="Close claim inspector"
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="space-y-5 p-5 text-xs">
                    {/* Member & Provider Summary */}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 border-b border-slate-200 pb-4">
                      <div>
                        <div className="font-medium text-slate-500">Member & Plan</div>
                        <div className="mt-1 text-sm font-semibold text-slate-900">
                          {member ? `${member.firstName} ${member.lastName}` : selectedClaim.memberId}
                        </div>
                        <div className="font-mono text-slate-600">
                          {member?.subscriberId} · {member?.status}
                        </div>
                        <div className="mt-0.5 text-slate-600">{plan?.name}</div>
                      </div>

                      <div>
                        <div className="font-medium text-slate-500">Rendering Provider</div>
                        <div className="mt-1 text-sm font-semibold text-slate-900">
                          {provider?.name}
                        </div>
                        <div className="text-slate-600">{provider?.organization}</div>
                        <div className="font-mono text-slate-600">
                          NPI {provider?.npi} · {provider?.networkStatus}
                        </div>
                      </div>
                    </div>

                    {/* Accumulators */}
                    <div className="space-y-3 border-b border-slate-200 pb-4">
                      <div>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                          <span>YTD Deductible ({provider?.networkStatus || 'In-Network'})</span>
                          <span className="font-mono tabular-nums">
                            {formatCurrency(dedUsed)} / {formatCurrency(dedLimit)}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded bg-slate-100">
                          <div
                            className="h-full bg-teal-700"
                            style={{
                              width: `${Math.min(100, (dedUsed / Math.max(1, dedLimit)) * 100)}%`,
                            }}
                          />
                        </div>
                      </div>
                      <div>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                          <span>YTD Out-of-Pocket Maximum</span>
                          <span className="font-mono tabular-nums">
                            {formatCurrency(oopUsed)} / {formatCurrency(oopLimit)}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded bg-slate-100">
                          <div
                            className="h-full bg-slate-700"
                            style={{
                              width: `${Math.min(100, (oopUsed / Math.max(1, oopLimit)) * 100)}%`,
                            }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Edit Flags */}
                    {selectedClaim.editFlags.length > 0 && (
                      <div className="space-y-2 border-b border-slate-200 pb-4">
                        <div className="font-semibold text-slate-700">
                          Adjudication Edits & Rule Flags
                        </div>
                        {selectedClaim.editFlags.map((flag) => (
                          <div
                            key={flag.id}
                            className={`flex items-start gap-2 rounded border px-3 py-2 ${
                              flag.resolved
                                ? 'border-slate-200 bg-slate-50 text-slate-500'
                                : flag.severity === 'Error'
                                ? 'border-rose-200 bg-rose-50 text-rose-800'
                                : 'border-amber-200 bg-amber-50 text-amber-800'
                            }`}
                          >
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <div>
                              <span className="font-mono font-semibold">{flag.code}</span> —{' '}
                              {flag.message}
                              {flag.resolved && <span className="ml-2 font-medium">(Resolved)</span>}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Service Lines Financial Grid */}
                    <div>
                      <div className="mb-2 font-semibold text-slate-700">
                        Service Line Pricing & Cost-Sharing
                      </div>
                      <div className="overflow-x-auto rounded border border-slate-200">
                        <table className="w-full border-collapse text-left text-[11px]">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                              <th className="py-2 pl-2.5 pr-2 font-medium">CPT</th>
                              <th className="py-2 px-2 text-right font-medium">Billed</th>
                              <th className="py-2 px-2 text-right font-medium">Allowed</th>
                              <th className="py-2 px-2 text-right font-medium">Ded/Copay</th>
                              <th className="py-2 px-2 text-right font-medium">Coins.</th>
                              <th className="py-2 pl-2 pr-2.5 text-right font-medium">Net Pay</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                            {selectedClaim.serviceLines.map((line) => (
                              <tr key={line.lineNumber}>
                                <td className="py-2 pl-2.5 pr-2">
                                  <div className="font-semibold text-slate-900">
                                    {line.cptCode}
                                    {line.modifier ? `:${line.modifier}` : ''}
                                  </div>
                                  <div className="font-sans text-[10px] text-slate-500">
                                    {line.carcCode}
                                  </div>
                                </td>
                                <td className="py-2 px-2 text-right">
                                  {formatCurrency(line.billedAmount)}
                                </td>
                                <td className="py-2 px-2 text-right">
                                  {formatCurrency(line.allowedAmount)}
                                </td>
                                <td className="py-2 px-2 text-right">
                                  {formatCurrency(line.deductibleAmount + line.copayAmount)}
                                </td>
                                <td className="py-2 px-2 text-right">
                                  {formatCurrency(line.coinsuranceAmount)}
                                </td>
                                <td className="py-2 pl-2 pr-2.5 text-right font-semibold text-teal-800">
                                  {formatCurrency(line.netPayAmount)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr className="border-t border-slate-200 bg-slate-50 font-mono font-semibold tabular-nums">
                              <td className="py-2 pl-2.5 pr-2 font-sans text-slate-900">Totals</td>
                              <td className="py-2 px-2 text-right">
                                {formatCurrency(selectedClaim.totalBilled)}
                              </td>
                              <td className="py-2 px-2 text-right">
                                {formatCurrency(selectedClaim.totalAllowed)}
                              </td>
                              <td className="py-2 px-2 text-right">
                                {formatCurrency(
                                  selectedClaim.totalDeductible + selectedClaim.totalCopay
                                )}
                              </td>
                              <td className="py-2 px-2 text-right">
                                {formatCurrency(selectedClaim.totalCoinsurance)}
                              </td>
                              <td className="py-2 pl-2 pr-2.5 text-right text-teal-800">
                                {formatCurrency(selectedClaim.totalNetPay)}
                              </td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </div>

                    {/* Examiner Workbench Controls */}
                    <div className="space-y-3 rounded-md border border-slate-200 bg-slate-50 p-3.5">
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <div>
                          <label htmlFor="examiner-pa" className="block text-[11px] font-medium text-slate-600">
                            Prior Auth Reference
                          </label>
                          <input
                            id="examiner-pa"
                            type="text"
                            value={paInput}
                            onChange={(e) => setPaInput(e.target.value)}
                            placeholder="Attach PA # (e.g. PA-2026-104)"
                            className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
                          />
                        </div>
                        <div>
                          <label htmlFor="examiner-note" className="block text-[11px] font-medium text-slate-600">
                            Examiner Audit Note
                          </label>
                          <input
                            id="examiner-note"
                            type="text"
                            value={examinerNote}
                            onChange={(e) => setExaminerNote(e.target.value)}
                            placeholder="Reason for approval, pend, or denial..."
                            className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() =>
                              runAction('adjudicate', () => onAdjudicateClaim(selectedClaim.id))
                            }
                            className="inline-flex items-center gap-1 rounded bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                          >
                            <Play className="h-3.5 w-3.5" aria-hidden="true" />
                            Run Auto-Adjudicate
                          </button>

                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() =>
                              runAction('approve', () =>
                                onDecision(selectedClaim.id, {
                                  status: 'Approved',
                                  note: examinerNote || 'Approved following examiner review.',
                                  priorAuthNumber: paInput || undefined,
                                })
                              )
                            }
                            className="inline-flex items-center gap-1 rounded border border-emerald-700 bg-white px-2.5 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-50 disabled:opacity-50 whitespace-nowrap shrink-0"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Approve
                          </button>

                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() =>
                              runAction('deny', () =>
                                onDecision(selectedClaim.id, {
                                  status: 'Denied',
                                  note: examinerNote || 'Denied upon examiner review.',
                                })
                              )
                            }
                            className="inline-flex items-center gap-1 rounded border border-rose-300 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50 whitespace-nowrap shrink-0"
                          >
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            Deny
                          </button>

                          {selectedClaim.status === 'Approved' && (
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() =>
                                runAction('pay', () =>
                                  onDecision(selectedClaim.id, {
                                    status: 'Paid',
                                    note: examinerNote || 'Disbursed via EFT payment run.',
                                  })
                                )
                              }
                              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0"
                            >
                              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                              Mark Paid
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => setShowEobForId(selectedClaim.id)}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
                        >
                          <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                          View EOB
                        </button>
                      </div>
                    </div>

                    {/* Audit Chronology */}
                    <div>
                      <div className="mb-2 font-semibold text-slate-700">Audit Trail</div>
                      <ul className="space-y-2 border-t border-slate-200 pt-2">
                        {selectedClaim.auditTrail.map((entry) => (
                          <li key={entry.id} className="text-[11px] text-slate-600">
                            <span className="font-medium text-slate-900">{entry.action}</span>{' '}
                            <span>· {entry.actor}</span>{' '}
                            <span className="font-mono text-slate-400">
                              ({entry.timestamp.slice(0, 16).replace('T', ' ')})
                            </span>
                            <div className="text-slate-500">{entry.note}</div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </>
              );
            })()}
          </aside>
        )}
      </div>

      {eobClaim && (
        <EobModal
          claim={eobClaim}
          member={memberMap.get(eobClaim.memberId)}
          provider={providerMap.get(eobClaim.providerId)}
          plan={planMap.get(eobClaim.planId)}
          onClose={() => setShowEobForId(null)}
        />
      )}
    </div>
  );
}
