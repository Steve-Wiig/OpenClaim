export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  return iso;
}

export function exportClaimsToCsv(
  claims: Array<{
    claimNumber: string;
    claimType: string;
    status: string;
    serviceDateFrom: string;
    receivedDate: string;
    primaryDiagnosis: string;
    totalBilled: number;
    totalAllowed: number;
    totalNetPay: number;
    totalMemberResponsibility: number;
  }>
): string {
  const headers = [
    'Claim Number',
    'Type',
    'Status',
    'Service Date',
    'Received Date',
    'Primary ICD-10',
    'Total Billed',
    'Total Allowed',
    'Plan Net Pay',
    'Member Responsibility',
  ];
  const rows = claims.map((c) => [
    c.claimNumber,
    c.claimType,
    c.status,
    c.serviceDateFrom,
    c.receivedDate,
    c.primaryDiagnosis,
    c.totalBilled.toFixed(2),
    c.totalAllowed.toFixed(2),
    c.totalNetPay.toFixed(2),
    c.totalMemberResponsibility.toFixed(2),
  ]);
  return [headers, ...rows]
    .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    .join('\n');
}
