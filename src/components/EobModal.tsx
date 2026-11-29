import { Printer, X } from 'lucide-react';
import type { BenefitPlan, Claim, Member, Provider } from '../types/claims';
import { formatCurrency } from '../utils/format';

interface EobModalProps {
  claim: Claim;
  member: Member | undefined;
  provider: Provider | undefined;
  plan: BenefitPlan | undefined;
  onClose: () => void;
}

export function EobModal({ claim, member, provider, plan, onClose }: EobModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="eob-title"
    >
      <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl">
        <div className="no-print flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 id="eob-title" className="text-base font-semibold text-slate-900">
              Explanation of Benefits — {claim.claimNumber}
            </h2>
            <p className="text-xs text-slate-500">
              {claim.sourceFormat} · Adjudicated {claim.adjudicatedDate || 'Pending'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              Print EOB
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Explanation of Benefits"
              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="space-y-6 p-8 text-sm text-slate-800">
          <div className="flex flex-wrap items-start justify-between gap-6 border-b border-slate-200 pb-6">
            <div>
              <p className="text-xs font-semibold text-teal-700">
                OpenClaim Health Plan Administration
              </p>
              <h3 className="mt-1 text-xl font-bold text-slate-900">
                Explanation of Benefits (EOB)
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                This is not a bill. Retain for your healthcare tax and HSA/FSA records.
              </p>
            </div>
            <div className="text-right font-mono text-xs tabular-nums">
              <div className="text-slate-500">Claim Reference</div>
              <div className="text-sm font-semibold text-slate-900">{claim.claimNumber}</div>
              <div className="mt-1 text-slate-500">
                Status: <span className="font-semibold text-slate-900">{claim.status}</span>
              </div>
              {claim.checkEftNumber && (
                <div className="text-slate-500">Payment Ref: {claim.checkEftNumber}</div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-3 border-b border-slate-200 pb-6">
            <div>
              <div className="text-xs font-medium text-slate-500">Subscriber / Member</div>
              <div className="mt-1 font-semibold text-slate-900">
                {member ? `${member.firstName} ${member.lastName}` : claim.memberId}
              </div>
              <div className="font-mono text-xs text-slate-600">
                ID: {member?.subscriberId || '—'} · DOB: {member?.dob || '—'}
              </div>
              <div className="text-xs text-slate-600">{member?.groupName}</div>
            </div>

            <div>
              <div className="text-xs font-medium text-slate-500">Benefit Plan</div>
              <div className="mt-1 font-semibold text-slate-900">{plan?.name || claim.planId}</div>
              <div className="font-mono text-xs text-slate-600">
                {plan?.code} · {plan?.planType}
              </div>
              <div className="text-xs text-slate-600">
                Primary ICD-10: <span className="font-mono">{claim.primaryDiagnosis}</span>
              </div>
            </div>

            <div>
              <div className="text-xs font-medium text-slate-500">Rendering Provider</div>
              <div className="mt-1 font-semibold text-slate-900">
                {provider?.name || claim.providerId}
              </div>
              <div className="text-xs text-slate-600">{provider?.organization}</div>
              <div className="font-mono text-xs text-slate-600">
                NPI: {provider?.npi} · {provider?.networkStatus}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium whitespace-nowrap">DOS</th>
                  <th className="py-2 pr-3 font-medium">Procedure</th>
                  <th className="py-2 pr-3 text-right font-medium">Billed</th>
                  <th className="py-2 pr-3 text-right font-medium">Allowed</th>
                  <th className="py-2 pr-3 text-right font-medium">Copay</th>
                  <th className="py-2 pr-3 text-right font-medium">Deductible</th>
                  <th className="py-2 pr-3 text-right font-medium">Coinsurance</th>
                  <th className="py-2 pr-3 text-right font-medium whitespace-nowrap">Plan Paid</th>
                  <th className="py-2 text-right font-medium whitespace-nowrap">You Owe</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                {claim.serviceLines.map((line) => (
                  <tr key={line.lineNumber}>
                    <td className="py-2.5 pr-3 text-slate-600 whitespace-nowrap">{line.dosFrom}</td>
                    <td className="py-2.5 pr-3 font-sans">
                      <span className="font-mono font-medium text-slate-900">{line.cptCode}</span>{' '}
                      <span className="text-slate-600">{line.description}</span>
                      <div className="text-[11px] text-slate-500">
                        Reason: {line.carcCode} — {line.carcDescription}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 text-right">{formatCurrency(line.billedAmount)}</td>
                    <td className="py-2.5 pr-3 text-right">{formatCurrency(line.allowedAmount)}</td>
                    <td className="py-2.5 pr-3 text-right">{formatCurrency(line.copayAmount)}</td>
                    <td className="py-2.5 pr-3 text-right">{formatCurrency(line.deductibleAmount)}</td>
                    <td className="py-2.5 pr-3 text-right">{formatCurrency(line.coinsuranceAmount)}</td>
                    <td className="py-2.5 pr-3 text-right font-semibold text-teal-800">
                      {formatCurrency(line.netPayAmount)}
                    </td>
                    <td className="py-2.5 text-right font-semibold text-slate-900">
                      {formatCurrency(line.memberResponsibility)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-300 bg-slate-50 font-mono font-semibold tabular-nums">
                  <td colSpan={2} className="py-3 pl-2 font-sans text-slate-900">
                    Claim Totals
                  </td>
                  <td className="py-3 pr-3 text-right">{formatCurrency(claim.totalBilled)}</td>
                  <td className="py-3 pr-3 text-right">{formatCurrency(claim.totalAllowed)}</td>
                  <td className="py-3 pr-3 text-right">{formatCurrency(claim.totalCopay)}</td>
                  <td className="py-3 pr-3 text-right">{formatCurrency(claim.totalDeductible)}</td>
                  <td className="py-3 pr-3 text-right">{formatCurrency(claim.totalCoinsurance)}</td>
                  <td className="py-3 pr-3 text-right text-teal-800">
                    {formatCurrency(claim.totalNetPay)}
                  </td>
                  <td className="py-3 pr-2 text-right text-slate-900">
                    {formatCurrency(claim.totalMemberResponsibility)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
