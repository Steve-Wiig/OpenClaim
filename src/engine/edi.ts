import type { Claim, Member, Provider, ServiceLine } from '../types/claims';
import { roundCents } from './adjudication';

export interface Parsed837Claim {
  claimNumber: string;
  patientName: string;
  subscriberId: string;
  renderingNpi: string;
  renderingProviderName: string;
  totalBilled: number;
  serviceDateFrom: string;
  serviceDateTo: string;
  primaryDiagnosis: string;
  secondaryDiagnoses: string[];
  serviceLines: Array<{
    lineNumber: number;
    cptCode: string;
    modifier?: string;
    units: number;
    billedAmount: number;
    placeOfService: string;
    dosFrom: string;
    dosTo: string;
  }>;
  warnings: string[];
}

function normalizeX12Date(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  const clean = raw.trim().replace(/[^0-9]/g, '');
  if (clean.length === 8) {
    return `${clean.slice(0, 4)}-${clean.slice(4, 6)}-${clean.slice(6, 8)}`;
  }
  return fallback;
}

function formatIcd10(raw: string): string {
  const clean = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length > 3 && !clean.includes('.')) {
    return `${clean.slice(0, 3)}.${clean.slice(3)}`;
  }
  return clean || 'Z00.00';
}

export function parseX12_837(rawEdi: string): Parsed837Claim {
  const trimmed = rawEdi.trim();
  if (!trimmed) {
    throw new Error('EDI 837 payload cannot be empty.');
  }

  // Detect element separator from ISA (position 3) if present, else '*'
  const elementSep = trimmed.startsWith('ISA') && trimmed.length > 3 ? trimmed[3] : '*';
  // Detect segment terminator (~ or newline)
  const segmentTerminator = trimmed.includes('~') ? '~' : '\n';

  const rawSegments = trimmed
    .split(segmentTerminator)
    .map((s) => s.replace(/[\r\n]+/g, '').trim())
    .filter(Boolean);

  if (rawSegments.length < 2) {
    throw new Error('Invalid X12 payload: fewer than 2 EDI segments detected.');
  }

  let claimNumber = `CLM-837-${Math.floor(1000 + Math.random() * 9000)}`;
  let totalBilled = 0;
  let subscriberId = '';
  let patientName = '';
  let renderingNpi = '';
  let renderingProviderName = '';
  let serviceDateFrom = new Date().toISOString().slice(0, 10);
  let serviceDateTo = serviceDateFrom;
  const diagnoses: string[] = [];
  const serviceLines: Parsed837Claim['serviceLines'] = [];
  const warnings: string[] = [];

  let currentLineNum = 0;
  let pendingLine: Parsed837Claim['serviceLines'][number] | null = null;

  for (const seg of rawSegments) {
    const parts = seg.split(elementSep);
    const tag = parts[0]?.toUpperCase();

    if (tag === 'NM1') {
      const entityCode = parts[1];
      // IL = Insured / Subscriber, QC = Patient, 82 = Rendering Provider, 85 = Billing Provider
      if (entityCode === 'IL' || entityCode === 'QC') {
        const last = parts[3] || '';
        const first = parts[4] || '';
        patientName = [first, last].filter(Boolean).join(' ').trim();
        if (parts[8] === 'MI' && parts[9]) {
          subscriberId = parts[9].trim();
        }
      } else if (entityCode === '82' || (entityCode === '85' && !renderingNpi)) {
        const orgOrLast = parts[3] || '';
        const first = parts[4] || '';
        renderingProviderName = first ? `${first} ${orgOrLast}`.trim() : orgOrLast.trim();
        if (parts[8] === 'XX' && parts[9]) {
          renderingNpi = parts[9].trim();
        }
      }
    } else if (tag === 'CLM') {
      if (parts[1]) claimNumber = parts[1].trim();
      const amt = Number.parseFloat(parts[2] || '0');
      if (!Number.isNaN(amt)) totalBilled = roundCents(amt);
    } else if (tag === 'HI') {
      for (let i = 1; i < parts.length; i++) {
        const comp = parts[i];
        if (!comp) continue;
        const sub = comp.split(':');
        const code = sub[1] || sub[0];
        if (code) diagnoses.push(formatIcd10(code));
      }
    } else if (tag === 'LX') {
      if (pendingLine) {
        serviceLines.push(pendingLine);
        pendingLine = null;
      }
      currentLineNum = Number.parseInt(parts[1] || `${serviceLines.length + 1}`, 10) || serviceLines.length + 1;
    } else if (tag === 'SV1') {
      // SV1*HC:99214:25*185.00*UN*1*11
      const procComp = (parts[1] || '').split(':');
      const cptCode = (procComp[1] || procComp[0] || '99213').trim().toUpperCase();
      const modifier = procComp[2]?.trim() || undefined;
      const billed = roundCents(Number.parseFloat(parts[2] || '0') || 0);
      const units = Math.max(1, Number.parseInt(parts[4] || '1', 10) || 1);
      const pos = (parts[5] || '11').trim();

      pendingLine = {
        lineNumber: currentLineNum || serviceLines.length + 1,
        cptCode,
        modifier,
        billedAmount: billed,
        units,
        placeOfService: pos,
        dosFrom: serviceDateFrom,
        dosTo: serviceDateTo,
      };
    } else if (tag === 'DTP') {
      const qualifier = parts[1];
      const fmt = parts[2];
      const rawDate = parts[3] || '';
      if (qualifier === '472') {
        let dFrom = serviceDateFrom;
        let dTo = serviceDateTo;
        if (fmt === 'RD8' && rawDate.includes('-')) {
          const [start, end] = rawDate.split('-');
          dFrom = normalizeX12Date(start, serviceDateFrom);
          dTo = normalizeX12Date(end, dFrom);
        } else {
          dFrom = normalizeX12Date(rawDate, serviceDateFrom);
          dTo = dFrom;
        }
        if (pendingLine) {
          pendingLine.dosFrom = dFrom;
          pendingLine.dosTo = dTo;
        }
        serviceDateFrom = dFrom;
        serviceDateTo = dTo;
      }
    }
  }

  if (pendingLine) {
    serviceLines.push(pendingLine);
  }

  if (serviceLines.length === 0) {
    throw new Error('No SV1 service lines found in X12 837 payload.');
  }

  const summedLines = roundCents(serviceLines.reduce((sum, l) => sum + l.billedAmount, 0));
  if (totalBilled <= 0) {
    totalBilled = summedLines;
  } else if (Math.abs(totalBilled - summedLines) > 0.01) {
    warnings.push(
      `CLM02 billed total ($${totalBilled.toFixed(2)}) differs from SV1 sum ($${summedLines.toFixed(2)}).`
    );
  }

  return {
    claimNumber,
    patientName,
    subscriberId,
    renderingNpi,
    renderingProviderName,
    totalBilled,
    serviceDateFrom,
    serviceDateTo,
    primaryDiagnosis: diagnoses[0] || 'Z00.00',
    secondaryDiagnoses: diagnoses.slice(1),
    serviceLines,
    warnings,
  };
}

export function generateX12_835(
  claims: Claim[],
  members: Member[],
  providers: Provider[],
  options?: { payerName?: string; payerId?: string; traceNumber?: string }
): string {
  const payerName = options?.payerName || 'OPENCLAIM HEALTH PLAN';
  const payerId = options?.payerId || 'OCM00192';
  const now = new Date();
  const yyyymmdd = now.toISOString().slice(0, 10).replace(/-/g, '');
  const yymmdd = yyyymmdd.slice(2);
  const hhmm = now.toISOString().slice(11, 16).replace(':', '');
  const trace = options?.traceNumber || `TRN${yyyymmdd}001`;

  const eligibleClaims = claims.filter((c) => c.status === 'Approved' || c.status === 'Paid' || c.status === 'Denied');
  const totalPayment = roundCents(eligibleClaims.reduce((sum, c) => sum + c.totalNetPay, 0));

  const memberMap = new Map(members.map((m) => [m.id, m]));
  const providerMap = new Map(providers.map((p) => [p.id, p]));

  const segments: string[] = [
    `ISA*00*          *00*          *ZZ*${payerId.padEnd(15)}*ZZ*RECEIVER835    *${yymmdd}*${hhmm}*^*00501*000000835*0*P*:~`,
    `GS*HP*${payerId}*RECEIVER835*${yyyymmdd}*${hhmm}*835*X*005010X221A1~`,
    `ST*835*0001*005010X221A1~`,
    `BPR*I*${totalPayment.toFixed(2)}*C*ACH*CCP*01*021000021*DA*9988776655*1512345678**01*021000021*DA*4455667788*${yyyymmdd}~`,
    `TRN*1*${trace}*1512345678~`,
    `DTM*405*${yyyymmdd}~`,
    `N1*PR*${payerName}*XV*${payerId}~`,
  ];

  for (const claim of eligibleClaims) {
    const member = memberMap.get(claim.memberId);
    const provider = providerMap.get(claim.providerId);
    const clpStatus = claim.status === 'Denied' ? '4' : '1'; // 1 = Processed as Primary, 4 = Denied

    segments.push(
      `CLP*${claim.claimNumber}*${clpStatus}*${claim.totalBilled.toFixed(2)}*${claim.totalNetPay.toFixed(2)}*${claim.totalMemberResponsibility.toFixed(2)}*12*${claim.id}~`
    );

    if (member) {
      segments.push(
        `NM1*QC*1*${member.lastName.toUpperCase()}*${member.firstName.toUpperCase()}****MI*${member.subscriberId}~`
      );
    }
    if (provider) {
      segments.push(
        `NM1*82*1*${provider.name.toUpperCase()}*****XX*${provider.npi}~`
      );
    }

    for (const line of claim.serviceLines) {
      segments.push(
        `SVC*HC:${line.cptCode}${line.modifier ? ':' + line.modifier : ''}*${line.billedAmount.toFixed(2)}*${line.netPayAmount.toFixed(2)}**${line.units}~`
      );
      segments.push(`DTM*472*${line.dosFrom.replace(/-/g, '')}~`);

      const contractualWriteOff = roundCents(Math.max(0, line.billedAmount - line.allowedAmount));
      if (contractualWriteOff > 0) {
        segments.push(`CAS*CO*45*${contractualWriteOff.toFixed(2)}~`);
      }
      if (line.deductibleAmount > 0) {
        segments.push(`CAS*PR*1*${line.deductibleAmount.toFixed(2)}~`);
      }
      if (line.coinsuranceAmount > 0) {
        segments.push(`CAS*PR*2*${line.coinsuranceAmount.toFixed(2)}~`);
      }
      if (line.copayAmount > 0) {
        segments.push(`CAS*PR*3*${line.copayAmount.toFixed(2)}~`);
      }
      if (line.status === 'Denied' && line.carcCode) {
        const [grp, code] = line.carcCode.split('-');
        segments.push(`CAS*${grp || 'CO'}*${code || '29'}*${line.billedAmount.toFixed(2)}~`);
      }
      segments.push(`AMT*B6*${line.allowedAmount.toFixed(2)}~`);
    }
  }

  const stSegmentCount = segments.length - 1; // ST through SE inclusive
  segments.push(`SE*${stSegmentCount}*0001~`);
  segments.push(`GE*1*835~`);
  segments.push(`IEA*1*000000835~`);

  return segments.join('\n');
}

export const SAMPLE_837P_EDI = `ISA*00*          *00*          *ZZ*SENDERCLINIC   *ZZ*OPENCLAIM      *261128*1045*^*00501*000000101*0*P*:~
GS*HC*SENDERCLINIC*OPENCLAIM*20261128*1045*101*X*005010X222A1~
ST*837*0001*005010X222A1~
BHT*0019*00*837P2026112801*20261128*1045*CH~
NM1*85*2*PACIFIC NORTHWEST CARDIOLOGY*****XX*1497728391~
NM1*IL*1*MORALES*ELENA****MI*MEM-88412~
CLM*CLM-2026-0912*685.00***11:B:1*Y*A*Y*Y~
HI*ABK:I10*ABF:E119~
LX*1~
SV1*HC:99214:25*215.00*UN*1*11~
DTP*472*D8*20261120~
LX*2~
SV1*HC:93000*95.00*UN*1*11~
DTP*472*D8*20261120~
LX*3~
SV1*HC:93306*375.00*UN*1*11~
DTP*472*D8*20261120~
SE*14*0001~
GE*1*101~
IEA*1*000000101~`;

export function toServiceLines(
  parsedLines: Parsed837Claim['serviceLines'],
  feeLookup: Map<string, { description: string }>
): ServiceLine[] {
  return parsedLines.map((l) => ({
    lineNumber: l.lineNumber,
    cptCode: l.cptCode,
    modifier: l.modifier,
    description: feeLookup.get(l.cptCode)?.description || `Procedure ${l.cptCode}`,
    placeOfService: l.placeOfService,
    dosFrom: l.dosFrom,
    dosTo: l.dosTo,
    units: l.units,
    billedAmount: l.billedAmount,
    allowedAmount: 0,
    copayAmount: 0,
    deductibleAmount: 0,
    coinsuranceAmount: 0,
    netPayAmount: 0,
    memberResponsibility: 0,
    status: 'Pending',
    carcCode: 'PENDING',
    carcDescription: 'Awaiting adjudication',
  }));
}
