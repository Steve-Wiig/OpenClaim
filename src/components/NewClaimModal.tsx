import { useState } from 'react';
import { FileCode2, Plus, Trash2, X } from 'lucide-react';
import { SAMPLE_837P_EDI } from '../engine/edi';
import type { ClaimType, FeeScheduleEntry, Member, Provider } from '../types/claims';

interface NewClaimModalProps {
  members: Member[];
  providers: Provider[];
  feeSchedule: FeeScheduleEntry[];
  onClose: () => void;
  onCreateManual: (payload: {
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
  }) => Promise<void>;
  onImport837: (rawEdi: string, autoAdjudicate: boolean) => Promise<void>;
}

interface DraftLine {
  cptCode: string;
  units: number;
  billedAmount: string;
  placeOfService: string;
}

export function NewClaimModal({
  members,
  providers,
  feeSchedule,
  onClose,
  onCreateManual,
  onImport837,
}: NewClaimModalProps) {
  const [mode, setMode] = useState<'manual' | 'edi'>('manual');
  const [claimType, setClaimType] = useState<ClaimType>('837P');
  const [memberId, setMemberId] = useState(members[0]?.id || '');
  const [providerId, setProviderId] = useState(providers[0]?.id || '');
  const [serviceDate, setServiceDate] = useState('2026-11-26');
  const [primaryDiagnosis, setPrimaryDiagnosis] = useState('I10');
  const [priorAuthNumber, setPriorAuthNumber] = useState('');
  const [autoAdjudicate, setAutoAdjudicate] = useState(true);
  const [lines, setLines] = useState<DraftLine[]>([
    { cptCode: '99214', units: 1, billedAmount: '215.00', placeOfService: '11' },
  ]);

  const [rawEdi, setRawEdi] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addLine = () => {
    setLines((prev) => [
      ...prev,
      { cptCode: '93000', units: 1, billedAmount: '95.00', placeOfService: '11' },
    ]);
  };

  const removeLine = (index: number) => {
    setLines((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!memberId || !providerId || !primaryDiagnosis.trim()) {
      setError('Member, provider, and primary ICD-10 diagnosis code are required.');
      return;
    }

    const parsedLines = lines.map((l) => ({
      cptCode: l.cptCode.trim().toUpperCase(),
      units: Math.max(1, Number(l.units) || 1),
      billedAmount: Number.parseFloat(l.billedAmount),
      placeOfService: l.placeOfService.trim() || '11',
    }));

    if (parsedLines.some((l) => !l.cptCode || !Number.isFinite(l.billedAmount) || l.billedAmount <= 0)) {
      setError('Every service line requires a valid CPT code and positive billed amount.');
      return;
    }

    setSubmitting(true);
    try {
      await onCreateManual({
        claimType,
        memberId,
        providerId,
        serviceDateFrom: serviceDate,
        serviceDateTo: serviceDate,
        primaryDiagnosis: primaryDiagnosis.trim().toUpperCase(),
        priorAuthNumber: priorAuthNumber.trim() || undefined,
        autoAdjudicate,
        serviceLines: parsedLines,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit claim.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdiSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!rawEdi.trim()) {
      setError('Paste an X12 837P EDI payload or load the sample transaction.');
      return;
    }
    setSubmitting(true);
    try {
      await onImport837(rawEdi, autoAdjudicate);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse EDI 837P payload.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-claim-title"
    >
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 id="new-claim-title" className="text-base font-semibold text-slate-900">
              Submit New Insurance Claim
            </h2>
            <p className="text-xs text-slate-500">
              Enter CMS-1500 / UB-04 claim lines or ingest an ANSI X12 837P transaction.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close New Claim modal"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-slate-200 bg-slate-50 px-6 py-2.5">
          <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => {
                setMode('manual');
                setError(null);
              }}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                mode === 'manual'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              CMS-1500 / UB-04 Entry
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('edi');
                setError(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                mode === 'edi'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
              X12 837P Import
            </button>
          </div>
        </div>

        {error && (
          <div className="mx-6 mt-4 rounded-md border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            {error}
          </div>
        )}

        {mode === 'manual' ? (
          <form onSubmit={handleManualSubmit} className="space-y-5 p-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="claim-member" className="block text-xs font-medium text-slate-700">
                  Member / Subscriber
                </label>
                <select
                  id="claim-member"
                  value={memberId}
                  onChange={(e) => setMemberId(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.subscriberId} — {m.firstName} {m.lastName} ({m.status})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="claim-provider" className="block text-xs font-medium text-slate-700">
                  Rendering Provider
                </label>
                <select
                  id="claim-provider"
                  value={providerId}
                  onChange={(e) => setProviderId(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                >
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.networkStatus}) — NPI {p.npi}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="claim-type" className="block text-xs font-medium text-slate-700">
                  Claim Form Type
                </label>
                <select
                  id="claim-type"
                  value={claimType}
                  onChange={(e) => setClaimType(e.target.value as ClaimType)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                >
                  <option value="837P">837P Professional (CMS-1500)</option>
                  <option value="837I">837I Institutional (UB-04)</option>
                </select>
              </div>

              <div>
                <label htmlFor="claim-dos" className="block text-xs font-medium text-slate-700">
                  Date of Service
                </label>
                <input
                  id="claim-dos"
                  type="date"
                  value={serviceDate}
                  onChange={(e) => setServiceDate(e.target.value)}
                  required
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                />
              </div>

              <div>
                <label htmlFor="claim-icd" className="block text-xs font-medium text-slate-700">
                  Primary ICD-10 Diagnosis
                </label>
                <input
                  id="claim-icd"
                  type="text"
                  value={primaryDiagnosis}
                  onChange={(e) => setPrimaryDiagnosis(e.target.value)}
                  placeholder="e.g. I10, E11.9, G43.909"
                  required
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm uppercase text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                />
              </div>

              <div>
                <label htmlFor="claim-pa" className="block text-xs font-medium text-slate-700">
                  Prior Authorization # (Optional)
                </label>
                <input
                  id="claim-pa"
                  type="text"
                  value={priorAuthNumber}
                  onChange={(e) => setPriorAuthNumber(e.target.value)}
                  placeholder="e.g. PA-2026-8891"
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                />
              </div>
            </div>

            <div className="border-t border-slate-200 pt-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Service Lines (CPT / HCPCS)
                </h3>
                <button
                  type="button"
                  onClick={addLine}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add Service Line
                </button>
              </div>

              <div className="mt-3 space-y-2.5">
                {lines.map((line, index) => (
                  <div
                    key={index}
                    className="grid grid-cols-12 items-end gap-2 rounded-md border border-slate-200 bg-slate-50 p-3"
                  >
                    <div className="col-span-12 sm:col-span-5">
                      <label className="block text-[11px] font-medium text-slate-600">
                        CPT / Procedure
                      </label>
                      <select
                        aria-label={`Service line ${index + 1} CPT code`}
                        value={line.cptCode}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((item, idx) =>
                              idx === index ? { ...item, cptCode: e.target.value } : item
                            )
                          )
                        }
                        className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
                      >
                        {feeSchedule.map((fs) => (
                          <option key={fs.cptCode} value={fs.cptCode}>
                            {fs.cptCode} — {fs.description.slice(0, 36)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-span-4 sm:col-span-2">
                      <label className="block text-[11px] font-medium text-slate-600">
                        POS
                      </label>
                      <input
                        aria-label={`Service line ${index + 1} place of service`}
                        type="text"
                        value={line.placeOfService}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((item, idx) =>
                              idx === index ? { ...item, placeOfService: e.target.value } : item
                            )
                          )
                        }
                        className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
                      />
                    </div>

                    <div className="col-span-3 sm:col-span-2">
                      <label className="block text-[11px] font-medium text-slate-600">
                        Units
                      </label>
                      <input
                        aria-label={`Service line ${index + 1} units`}
                        type="number"
                        min={1}
                        max={99}
                        value={line.units}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((item, idx) =>
                              idx === index
                                ? { ...item, units: Math.max(1, Number(e.target.value) || 1) }
                                : item
                            )
                          )
                        }
                        className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
                      />
                    </div>

                    <div className="col-span-4 sm:col-span-2">
                      <label className="block text-[11px] font-medium text-slate-600">
                        Billed ($)
                      </label>
                      <input
                        aria-label={`Service line ${index + 1} billed amount`}
                        type="number"
                        step="0.01"
                        min="1"
                        value={line.billedAmount}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((item, idx) =>
                              idx === index ? { ...item, billedAmount: e.target.value } : item
                            )
                          )
                        }
                        className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
                      />
                    </div>

                    <div className="col-span-1 flex justify-end">
                      <button
                        type="button"
                        disabled={lines.length === 1}
                        onClick={() => removeLine(index)}
                        aria-label={`Remove service line ${index + 1}`}
                        className="rounded p-1.5 text-slate-400 hover:bg-slate-200 hover:text-rose-700 disabled:opacity-30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={autoAdjudicate}
                  onChange={(e) => setAutoAdjudicate(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
                Run Auto-Adjudication Engine immediately upon submission
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {submitting ? 'Submitting...' : 'Submit Claim'}
                </button>
              </div>
            </div>
          </form>
        ) : (
          <form onSubmit={handleEdiSubmit} className="space-y-4 p-6">
            <div className="flex items-center justify-between">
              <label htmlFor="edi-837-textarea" className="text-xs font-medium text-slate-700">
                Raw ANSI X12 837P Segments (ISA through IEA)
              </label>
              <button
                type="button"
                onClick={() => {
                  setRawEdi(SAMPLE_837P_EDI);
                  setError(null);
                }}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-teal-700 hover:bg-slate-50"
              >
                Load Sample 837P
              </button>
            </div>
            <textarea
              id="edi-837-textarea"
              rows={11}
              value={rawEdi}
              onChange={(e) => setRawEdi(e.target.value)}
              placeholder="Paste X12 837P segments delimited by ~ ..."
              className="w-full rounded-md border border-slate-300 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-teal-600"
            />

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={autoAdjudicate}
                  onChange={(e) => setAutoAdjudicate(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
                Run Auto-Adjudication Engine after EDI parse
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {submitting ? 'Importing...' : 'Parse & Import Claim'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
