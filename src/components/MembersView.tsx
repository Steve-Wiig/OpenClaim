import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import type { BenefitPlan, Claim, Member } from '../types/claims';
import { formatCurrency } from '../utils/format';
import { StatusTag } from './StatusTag';

interface MembersViewProps {
  members: Member[];
  plans: BenefitPlan[];
  claims: Claim[];
  onCreateMember: (payload: {
    firstName: string;
    lastName: string;
    dob: string;
    gender: 'F' | 'M' | 'X';
    planId: string;
    groupName: string;
    email: string;
  }) => Promise<void>;
}

export function MembersView({ members, plans, claims, onCreateMember }: MembersViewProps) {
  const [showForm, setShowForm] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [dob, setDob] = useState('1988-04-15');
  const [gender, setGender] = useState<'F' | 'M' | 'X'>('F');
  const [planId, setPlanId] = useState(plans[0]?.id || '');
  const [groupName, setGroupName] = useState('Cascade Civic Trust');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const planMap = new Map(plans.map((p) => [p.id, p]));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!firstName.trim() || !lastName.trim()) {
      setError('First and last name are required.');
      return;
    }
    setSaving(true);
    try {
      await onCreateMember({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        dob,
        gender,
        planId,
        groupName: groupName.trim() || 'Direct Enrollment',
        email: email.trim() || `${firstName.toLowerCase()}.${lastName.toLowerCase()}@example.org`,
      });
      setFirstName('');
      setLastName('');
      setEmail('');
      setShowForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to enroll member.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Member Eligibility & Benefit Accumulators
          </h2>
          <p className="text-xs text-slate-500">
            Active subscriber roster, plan assignments, and real-time YTD deductible and out-of-pocket balances.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((s) => !s)}
          className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
        >
          {showForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          {showForm ? 'Close Enrollment Form' : 'Enroll Member'}
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-lg border border-slate-200 bg-white p-5 space-y-4"
        >
          <div className="text-sm font-semibold text-slate-900">New Member Enrollment</div>
          {error && (
            <div className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {error}
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="mem-first" className="block text-xs font-medium text-slate-700">
                First Name
              </label>
              <input
                id="mem-first"
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                required
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="mem-last" className="block text-xs font-medium text-slate-700">
                Last Name
              </label>
              <input
                id="mem-last"
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                required
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="mem-dob" className="block text-xs font-medium text-slate-700">
                Date of Birth
              </label>
              <input
                id="mem-dob"
                type="date"
                value={dob}
                onChange={(e) => setDob(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 font-mono text-sm text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="mem-plan" className="block text-xs font-medium text-slate-700">
                Benefit Plan
              </label>
              <select
                id="mem-plan"
                value={planId}
                onChange={(e) => setPlanId(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.planType})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="mem-group" className="block text-xs font-medium text-slate-700">
                Employer / Group
              </label>
              <input
                id="mem-group"
                type="text"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="mem-gender" className="block text-xs font-medium text-slate-700">
                Gender
              </label>
              <select
                id="mem-gender"
                value={gender}
                onChange={(e) => setGender(e.target.value as 'F' | 'M' | 'X')}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
              >
                <option value="F">Female</option>
                <option value="M">Male</option>
                <option value="X">Non-binary / X</option>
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
              {saving ? 'Enrolling...' : 'Save Enrollment'}
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <th className="py-2.5 pl-4 pr-3 font-medium">Subscriber ID</th>
              <th className="py-2.5 px-3 font-medium">Member Name</th>
              <th className="py-2.5 px-3 font-medium">Benefit Plan</th>
              <th className="py-2.5 px-3 font-medium">Coverage Window</th>
              <th className="py-2.5 px-3 font-medium">In-Net Deductible YTD</th>
              <th className="py-2.5 px-3 font-medium">In-Net OOP Max YTD</th>
              <th className="py-2.5 px-3 text-right font-medium">Claims</th>
              <th className="py-2.5 pl-3 pr-4 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {members.map((m) => {
              const plan = planMap.get(m.planId);
              const dedLimit = plan?.inNetworkDeductible || 1000;
              const oopLimit = plan?.inNetworkOopMax || 4000;
              const claimCount = claims.filter((c) => c.memberId === m.id).length;
              return (
                <tr key={m.id} className="hover:bg-slate-50">
                  <td className="py-3 pl-4 pr-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                    {m.subscriberId}
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-medium text-slate-900">
                      {m.firstName} {m.lastName}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      DOB {m.dob} · {m.groupName}
                    </div>
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-medium text-slate-800">{plan?.name}</div>
                    <div className="font-mono text-[11px] text-slate-500">{plan?.code}</div>
                  </td>
                  <td className="py-3 px-3 font-mono text-slate-600 whitespace-nowrap">
                    {m.effectiveDate} → {m.terminationDate || 'Active'}
                  </td>
                  <td className="py-3 px-3 min-w-[160px]">
                    <div className="flex justify-between font-mono text-[11px] tabular-nums">
                      <span>{formatCurrency(m.deductibleUsedYtd)}</span>
                      <span className="text-slate-400">{formatCurrency(dedLimit)}</span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded bg-slate-100">
                      <div
                        className="h-full bg-teal-700"
                        style={{
                          width: `${Math.min(100, (m.deductibleUsedYtd / Math.max(1, dedLimit)) * 100)}%`,
                        }}
                      />
                    </div>
                  </td>
                  <td className="py-3 px-3 min-w-[160px]">
                    <div className="flex justify-between font-mono text-[11px] tabular-nums">
                      <span>{formatCurrency(m.oopUsedYtd)}</span>
                      <span className="text-slate-400">{formatCurrency(oopLimit)}</span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded bg-slate-100">
                      <div
                        className="h-full bg-slate-700"
                        style={{
                          width: `${Math.min(100, (m.oopUsedYtd / Math.max(1, oopLimit)) * 100)}%`,
                        }}
                      />
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                    {claimCount}
                  </td>
                  <td className="py-3 pl-3 pr-4">
                    <StatusTag status={m.status} />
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
