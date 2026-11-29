import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import type { Claim, NetworkStatus, Provider } from '../types/claims';
import { formatCurrency } from '../utils/format';
import { StatusTag } from './StatusTag';

interface ProvidersViewProps {
  providers: Provider[];
  claims: Claim[];
  onCreateProvider: (payload: {
    name: string;
    organization: string;
    npi: string;
    specialty: string;
    networkStatus: NetworkStatus;
    feeScheduleTier: Provider['feeScheduleTier'];
    city: string;
    state: string;
  }) => Promise<void>;
}

export function ProvidersView({ providers, claims, onCreateProvider }: ProvidersViewProps) {
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [organization, setOrganization] = useState('');
  const [npi, setNpi] = useState('');
  const [specialty, setSpecialty] = useState('Internal Medicine');
  const [networkStatus, setNetworkStatus] = useState<NetworkStatus>('In-Network');
  const [feeScheduleTier, setFeeScheduleTier] =
    useState<Provider['feeScheduleTier']>('Standard');
  const [city, setCity] = useState('Portland');
  const [stateCode, setStateCode] = useState('OR');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanNpi = npi.replace(/\D/g, '');
    if (!name.trim() || !organization.trim() || cleanNpi.length !== 10) {
      setError('Provider name, organization, and an exact 10-digit NPI are required.');
      return;
    }
    setSaving(true);
    try {
      await onCreateProvider({
        name: name.trim(),
        organization: organization.trim(),
        npi: cleanNpi,
        specialty: specialty.trim(),
        networkStatus,
        feeScheduleTier,
        city: city.trim(),
        state: stateCode.trim().toUpperCase(),
      });
      setName('');
      setOrganization('');
      setNpi('');
      setShowForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register provider.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Provider Network & NPI Registry
          </h2>
          <p className="text-xs text-slate-500">
            Contracted rendering providers, Type-1/Type-2 NPI identifiers, and assigned fee schedule tiers.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((s) => !s)}
          className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
        >
          {showForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          {showForm ? 'Close Form' : 'Register Provider'}
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-lg border border-slate-200 bg-white p-5 space-y-4"
        >
          <div className="text-sm font-semibold text-slate-900">Register Rendering Provider</div>
          {error && (
            <div className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {error}
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="prov-name" className="block text-xs font-medium text-slate-700">
                Provider / Facility Name
              </label>
              <input
                id="prov-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="prov-org" className="block text-xs font-medium text-slate-700">
                Organization / Practice
              </label>
              <input
                id="prov-org"
                type="text"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                required
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="prov-npi" className="block text-xs font-medium text-slate-700">
                10-Digit NPI
              </label>
              <input
                id="prov-npi"
                type="text"
                maxLength={10}
                value={npi}
                onChange={(e) => setNpi(e.target.value)}
                placeholder="1234567890"
                required
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 font-mono text-sm text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="prov-spec" className="block text-xs font-medium text-slate-700">
                Specialty
              </label>
              <input
                id="prov-spec"
                type="text"
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="prov-net" className="block text-xs font-medium text-slate-700">
                Network Status
              </label>
              <select
                id="prov-net"
                value={networkStatus}
                onChange={(e) => setNetworkStatus(e.target.value as NetworkStatus)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
              >
                <option value="In-Network">In-Network</option>
                <option value="Out-of-Network">Out-of-Network</option>
              </select>
            </div>
            <div>
              <label htmlFor="prov-tier" className="block text-xs font-medium text-slate-700">
                Fee Schedule Tier
              </label>
              <select
                id="prov-tier"
                value={feeScheduleTier}
                onChange={(e) => setFeeScheduleTier(e.target.value as Provider['feeScheduleTier'])}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
              >
                <option value="Standard">Standard Contracted</option>
                <option value="Tier 1">Tier 1 Preferred</option>
                <option value="Hospital Outpatient">Hospital Outpatient</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-teal-700 px-4 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Provider'}
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <th className="py-2.5 pl-4 pr-3 font-medium">NPI</th>
              <th className="py-2.5 px-3 font-medium">Provider & Organization</th>
              <th className="py-2.5 px-3 font-medium">Specialty</th>
              <th className="py-2.5 px-3 font-medium">Fee Schedule Tier</th>
              <th className="py-2.5 px-3 text-right font-medium">Claims Volume</th>
              <th className="py-2.5 px-3 text-right font-medium">Total Billed</th>
              <th className="py-2.5 pl-3 pr-4 font-medium">Network</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {providers.map((p) => {
              const provClaims = claims.filter((c) => c.providerId === p.id);
              const billedSum = provClaims.reduce((s, c) => s + c.totalBilled, 0);
              return (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="py-3 pl-4 pr-3 font-mono font-semibold text-slate-900">
                    {p.npi}
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-medium text-slate-900">{p.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {p.organization} · {p.city}, {p.state}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-slate-700">{p.specialty}</td>
                  <td className="py-3 px-3 font-medium text-slate-700">{p.feeScheduleTier}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                    {provClaims.length}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900">
                    {formatCurrency(billedSum)}
                  </td>
                  <td className="py-3 pl-3 pr-4">
                    <StatusTag status={p.networkStatus} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
