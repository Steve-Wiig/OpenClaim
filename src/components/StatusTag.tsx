import { AlertTriangle, Check, Clock, CreditCard, X } from 'lucide-react';
import type { ClaimStatus, LineStatus } from '../types/claims';

interface StatusTagProps {
  status: ClaimStatus | LineStatus | 'Active' | 'Terminated' | 'COBRA' | 'In-Network' | 'Out-of-Network';
}

export function StatusTag({ status }: StatusTagProps) {
  switch (status) {
    case 'Approved':
    case 'Active':
    case 'In-Network':
      return (
        <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800 whitespace-nowrap shrink-0">
          <Check className="h-3 w-3" aria-hidden="true" />
          {status}
        </span>
      );
    case 'Paid':
      return (
        <span className="inline-flex items-center gap-1 rounded border border-teal-200 bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-800 whitespace-nowrap shrink-0">
          <CreditCard className="h-3 w-3" aria-hidden="true" />
          {status}
        </span>
      );
    case 'Pended':
    case 'COBRA':
    case 'Out-of-Network':
      return (
        <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 whitespace-nowrap shrink-0">
          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
          {status}
        </span>
      );
    case 'Denied':
    case 'Terminated':
      return (
        <span className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-800 whitespace-nowrap shrink-0">
          <X className="h-3 w-3" aria-hidden="true" />
          {status}
        </span>
      );
    case 'Voided':
      return (
        <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 whitespace-nowrap shrink-0">
          {status}
        </span>
      );
    case 'Submitted':
    case 'Pending':
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded border border-sky-200 bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800 whitespace-nowrap shrink-0">
          <Clock className="h-3 w-3" aria-hidden="true" />
          {status}
        </span>
      );
  }
}
