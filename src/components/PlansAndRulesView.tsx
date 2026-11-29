import { useState } from 'react';
import type { AdjudicationRule, BenefitPlan, FeeScheduleEntry } from '../types/claims';
import { formatCurrency } from '../utils/format';

interface PlansAndRulesViewProps {
  plans: BenefitPlan[];
  rules: AdjudicationRule[];
  feeSchedule: FeeScheduleEntry[];
  onUpdateRule: (
    ruleId: string,
    patch: Partial<Pick<AdjudicationRule, 'enabled' | 'thresholdValue' | 'action'>>
  ) => Promise<void>;
  onUpdateFeeEntry: (
    cptCode: string,
    patch: Partial<Pick<FeeScheduleEntry, 'standardAllowed' | 'requiresPriorAuth'>>
  ) => Promise<void>;
}

export function PlansAndRulesView({
  plans,
  rules,
  feeSchedule,
  onUpdateRule,
  onUpdateFeeEntry,
}: PlansAndRulesViewProps) {
  const [editingCpt, setEditingCpt] = useState<string | null>(null);
  const [draftRate, setDraftRate] = useState<string>('');

  return (
    <div className="space-y-8">
      {/* Benefit Plans Matrix */}
      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Benefit Plans & Cost-Sharing Matrix</h2>
          <p className="text-xs text-slate-500">
            Active plan designs governing deductibles, out-of-pocket caps, coinsurance splits, and copayments.
          </p>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <th className="py-2.5 pl-4 pr-3 font-medium">Plan Name & Code</th>
                <th className="py-2.5 px-3 font-medium">Type</th>
                <th className="py-2.5 px-3 text-right font-medium">In-Net Deductible</th>
                <th className="py-2.5 px-3 text-right font-medium">In-Net OOP Max</th>
                <th className="py-2.5 px-3 text-right font-medium">Plan Coinsurance</th>
                <th className="py-2.5 px-3 text-right font-medium">PCP / Spec Copay</th>
                <th className="py-2.5 pl-3 pr-4 text-right font-medium">Timely Filing</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {plans.map((plan) => (
                <tr key={plan.id} className="hover:bg-slate-50">
                  <td className="py-3 pl-4 pr-3">
                    <div className="font-semibold text-slate-900">{plan.name}</div>
                    <div className="font-mono text-[11px] text-slate-500">{plan.code}</div>
                  </td>
                  <td className="py-3 px-3 font-mono font-medium text-slate-700">{plan.planType}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">
                    {formatCurrency(plan.inNetworkDeductible)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">
                    {formatCurrency(plan.inNetworkOopMax)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">
                    {plan.inNetworkCoinsurancePct}% / {100 - plan.inNetworkCoinsurancePct}%
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">
                    {formatCurrency(plan.primaryCareCopay)} / {formatCurrency(plan.specialistCopay)}
                  </td>
                  <td className="py-3 pl-3 pr-4 text-right font-mono tabular-nums">
                    {plan.timelyFilingDays} days
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Adjudication Rules Engine */}
      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Adjudication Rules Engine</h2>
          <p className="text-xs text-slate-500">
            Configure automated claim scrubbing edits, prior authorization enforcement, and audit thresholds.
          </p>
        </div>

        <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {rules.map((rule) => (
            <div
              key={rule.id}
              className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
            >
              <div className="max-w-xl">
                <div className="flex items-center gap-2.5">
                  <span className="text-sm font-semibold text-slate-900">{rule.name}</span>
                  <span className="font-mono text-[11px] text-slate-500">{rule.ruleType}</span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">{rule.description}</p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {(rule.ruleType === 'HIGH_DOLLAR_PEND' || rule.ruleType === 'TIMELY_FILING') && (
                  <label className="flex items-center gap-1.5 text-xs text-slate-600">
                    <span>
                      {rule.ruleType === 'HIGH_DOLLAR_PEND' ? 'Threshold ($):' : 'Days:'}
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={rule.thresholdValue}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val) && val >= 0) {
                          void onUpdateRule(rule.id, { thresholdValue: val });
                        }
                      }}
                      className="w-24 rounded border border-slate-300 px-2 py-1 font-mono text-xs text-slate-900 tabular-nums"
                    />
                  </label>
                )}

                <select
                  aria-label={`Action for ${rule.name}`}
                  value={rule.action}
                  onChange={(e) =>
                    void onUpdateRule(rule.id, {
                      action: e.target.value as AdjudicationRule['action'],
                    })
                  }
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800"
                >
                  <option value="PEND">Pend for Review</option>
                  <option value="DENY">Auto-Deny</option>
                  <option value="WARN">Warning Only</option>
                </select>

                <button
                  type="button"
                  onClick={() => void onUpdateRule(rule.id, { enabled: !rule.enabled })}
                  className={`rounded-md border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    rule.enabled
                      ? 'border-teal-700 bg-teal-700 text-white hover:bg-teal-800'
                      : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {rule.enabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* CPT Fee Schedule */}
      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">CPT / HCPCS Fee Schedule</h2>
          <p className="text-xs text-slate-500">
            Contracted maximum allowable unit rates by provider tier and prior authorization requirements.
          </p>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <th className="py-2.5 pl-4 pr-3 font-medium">CPT</th>
                <th className="py-2.5 px-3 font-medium">Description & Category</th>
                <th className="py-2.5 px-3 text-right font-medium">Standard Allowed</th>
                <th className="py-2.5 px-3 text-right font-medium">Tier 1 Allowed</th>
                <th className="py-2.5 px-3 text-right font-medium">Hospital Outpt.</th>
                <th className="py-2.5 px-3 text-center font-medium">Prior Auth</th>
                <th className="py-2.5 pl-3 pr-4 text-right font-medium">Edit Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {feeSchedule.map((entry) => {
                const isEditing = editingCpt === entry.cptCode;
                return (
                  <tr key={entry.cptCode} className="hover:bg-slate-50">
                    <td className="py-2.5 pl-4 pr-3 font-mono font-semibold text-slate-900">
                      {entry.cptCode}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="text-slate-900">{entry.description}</div>
                      <div className="text-[11px] text-slate-500">{entry.category}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {isEditing ? (
                        <input
                          type="number"
                          step="1"
                          min="1"
                          aria-label={`Standard allowed rate for ${entry.cptCode}`}
                          value={draftRate}
                          onChange={(e) => setDraftRate(e.target.value)}
                          className="w-24 rounded border border-teal-600 px-2 py-1 text-right font-mono text-xs"
                        />
                      ) : (
                        formatCurrency(entry.standardAllowed)
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                      {formatCurrency(entry.tier1Allowed)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                      {formatCurrency(entry.hospitalAllowed)}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateFeeEntry(entry.cptCode, {
                            requiresPriorAuth: !entry.requiresPriorAuth,
                          })
                        }
                        className={`rounded border px-2 py-0.5 text-[11px] font-medium ${
                          entry.requiresPriorAuth
                            ? 'border-amber-200 bg-amber-50 text-amber-800'
                            : 'border-slate-200 bg-slate-50 text-slate-500'
                        }`}
                      >
                        {entry.requiresPriorAuth ? 'PA Required' : 'No PA'}
                      </button>
                    </td>
                    <td className="py-2.5 pl-3 pr-4 text-right">
                      {isEditing ? (
                        <div className="inline-flex gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              const parsed = Number.parseFloat(draftRate);
                              if (Number.isFinite(parsed) && parsed > 0) {
                                await onUpdateFeeEntry(entry.cptCode, {
                                  standardAllowed: parsed,
                                });
                              }
                              setEditingCpt(null);
                            }}
                            className="rounded bg-teal-700 px-2 py-1 text-[11px] font-medium text-white hover:bg-teal-800"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingCpt(null)}
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-600"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCpt(entry.cptCode);
                            setDraftRate(String(entry.standardAllowed));
                          }}
                          className="text-xs font-medium text-teal-700 hover:underline"
                        >
                          Edit Rate
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
