import { useState } from 'react';
import { Check, Copy, Download, FileCode2, Play } from 'lucide-react';
import { SAMPLE_837P_EDI, type Parsed837Claim } from '../engine/edi';
import type { Claim } from '../types/claims';
import { formatCurrency } from '../utils/format';

interface EdiExchangeViewProps {
  claims: Claim[];
  onPreview837: (rawEdi: string) => Promise<Parsed837Claim>;
  onCommit837: (rawEdi: string, autoAdjudicate: boolean) => Promise<void>;
  onGenerate835: (markPaid: boolean) => Promise<string>;
}

export function EdiExchangeView({
  claims,
  onPreview837,
  onCommit837,
  onGenerate835,
}: EdiExchangeViewProps) {
  const [raw837, setRaw837] = useState(SAMPLE_837P_EDI);
  const [parsedPreview, setParsedPreview] = useState<Parsed837Claim | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [autoAdj, setAutoAdj] = useState(true);
  const [busy837, setBusy837] = useState(false);

  const [generated835, setGenerated835] = useState('');
  const [markPaid, setMarkPaid] = useState(false);
  const [busy835, setBusy835] = useState(false);
  const [copied, setCopied] = useState(false);

  const approvedCount = claims.filter((c) => c.status === 'Approved').length;
  const approvedTotal = claims
    .filter((c) => c.status === 'Approved')
    .reduce((sum, c) => sum + c.totalNetPay, 0);

  const handleValidate = async () => {
    setParseError(null);
    setImportSuccess(null);
    setBusy837(true);
    try {
      const parsed = await onPreview837(raw837);
      setParsedPreview(parsed);
    } catch (err) {
      setParsedPreview(null);
      setParseError(err instanceof Error ? err.message : 'Unable to parse X12 837 payload.');
    } finally {
      setBusy837(false);
    }
  };

  const handleCommit = async () => {
    setParseError(null);
    setImportSuccess(null);
    setBusy837(true);
    try {
      await onCommit837(raw837, autoAdj);
      setImportSuccess('X12 837P claim imported into the claims queue.');
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setBusy837(false);
    }
  };

  const handleGenerate835 = async () => {
    setBusy835(true);
    try {
      const x12 = await onGenerate835(markPaid);
      setGenerated835(x12);
    } finally {
      setBusy835(false);
    }
  };

  const handleDownload835 = () => {
    if (!generated835) return;
    const blob = new Blob([generated835], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `openclaim_remittance_${new Date().toISOString().slice(0, 10)}.835`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      {/* X12 837P Intake & Validator */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Inbound X12 837P Claim Intake
            </h2>
            <p className="text-xs text-slate-500">
              Parse and validate ANSI X12 5010 837P segments (NM1, CLM, HI, LX, SV1, DTP) before queue ingestion.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setRaw837(SAMPLE_837P_EDI);
              setParseError(null);
            }}
            className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-teal-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            Load Sample 837P
          </button>
        </div>

        <textarea
          aria-label="X12 837P EDI payload"
          rows={11}
          value={raw837}
          onChange={(e) => setRaw837(e.target.value)}
          className="w-full rounded-md border border-slate-300 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-teal-600"
        />

        {parseError && (
          <div className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            {parseError}
          </div>
        )}
        {importSuccess && (
          <div className="rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            {importSuccess}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={autoAdj}
              onChange={(e) => setAutoAdj(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-teal-700"
            />
            Auto-adjudicate upon import
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy837}
              onClick={handleValidate}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Validate Segments
            </button>
            <button
              type="button"
              disabled={busy837}
              onClick={handleCommit}
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Import to Queue
            </button>
          </div>
        </div>

        {parsedPreview && (
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-2">
            <div className="font-semibold text-slate-900">
              Parsed Transaction Preview — {parsedPreview.claimNumber}
            </div>
            <div className="grid grid-cols-2 gap-2 font-mono text-[11px] text-slate-600">
              <div>Subscriber: {parsedPreview.subscriberId || 'Unmatched'}</div>
              <div>Rendering NPI: {parsedPreview.renderingNpi || 'Unmatched'}</div>
              <div>Primary ICD-10: {parsedPreview.primaryDiagnosis}</div>
              <div>Total Billed: {formatCurrency(parsedPreview.totalBilled)}</div>
            </div>
            <div className="border-t border-slate-200 pt-2">
              {parsedPreview.serviceLines.map((l) => (
                <div key={l.lineNumber} className="flex justify-between font-mono text-[11px]">
                  <span>
                    L{l.lineNumber}: CPT {l.cptCode}
                    {l.modifier ? `:${l.modifier}` : ''} (x{l.units}) · {l.dosFrom}
                  </span>
                  <span>{formatCurrency(l.billedAmount)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Outbound X12 835 Electronic Remittance Advice */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Outbound X12 835 Remittance Batch
          </h2>
          <p className="text-xs text-slate-500">
            Generate ANSI X12 5010 835 Electronic Remittance Advice (CLP, SVC, CAS) for adjudicated claims.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-slate-200 bg-slate-50 p-3.5 text-xs">
          <div>
            <div className="text-slate-500">Approved Claims Pending Disbursement</div>
            <div className="mt-0.5 font-mono text-base font-semibold text-slate-900 tabular-nums">
              {approvedCount} claim(s) · {formatCurrency(approvedTotal)}
            </div>
          </div>

          <label className="inline-flex items-center gap-2 font-medium text-slate-700">
            <input
              type="checkbox"
              checked={markPaid}
              onChange={(e) => setMarkPaid(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-teal-700"
            />
            Disburse & mark Approved claims Paid
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy835}
            onClick={handleGenerate835}
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800"
          >
            <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
            {busy835 ? 'Generating...' : 'Generate X12 835 Batch'}
          </button>

          {generated835 && (
            <>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(generated835);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy 835'}
              </button>
              <button
                type="button"
                onClick={handleDownload835}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                Download .835
              </button>
            </>
          )}
        </div>

        <textarea
          aria-label="Generated X12 835 Remittance Advice"
          readOnly
          rows={13}
          value={
            generated835 ||
            'Click "Generate X12 835 Batch" to compile CLP, SVC, and CAS segments for all adjudicated claims.'
          }
          className="w-full rounded-md border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-100"
        />
      </section>
    </div>
  );
}
