import type {
  AdjudicationRule,
  AuditEntry,
  BenefitPlan,
  Claim,
  EditFlag,
  FeeScheduleEntry,
  Member,
  Provider,
  ServiceLine,
} from '../types/claims';

export function roundCents(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function daysBetween(fromIso: string, toIso: string): number {
  const from = new Date(fromIso + 'T00:00:00Z').getTime();
  const to = new Date(toIso + 'T00:00:00Z').getTime();
  if (Number.isNaN(from) || Number.isNaN(to)) {
    return 0;
  }
  return Math.floor((to - from) / (1000 * 60 * 60 * 24));
}

export function isMemberEligibleOnDate(member: Member, serviceDate: string): boolean {
  if (member.status === 'Terminated' && !member.terminationDate) {
    return false;
  }
  if (serviceDate < member.effectiveDate) {
    return false;
  }
  if (member.terminationDate && serviceDate > member.terminationDate) {
    return false;
  }
  return true;
}

export function getFeeScheduleAllowed(
  entry: FeeScheduleEntry | undefined,
  provider: Provider,
  billedAmount: number,
  units: number
): number {
  if (!entry) {
    // Fallback UCR calculation when CPT is unlisted: 65% of billed for OON, 80% for In-Network
    const ratio = provider.networkStatus === 'In-Network' ? 0.8 : 0.65;
    return roundCents(billedAmount * ratio);
  }

  let unitRate = entry.standardAllowed;
  if (provider.feeScheduleTier === 'Tier 1') {
    unitRate = entry.tier1Allowed;
  } else if (provider.feeScheduleTier === 'Hospital Outpatient') {
    unitRate = entry.hospitalAllowed;
  }

  // Out-of-network allowed is capped at 85% of standard fee schedule
  if (provider.networkStatus === 'Out-of-Network') {
    unitRate = roundCents(entry.standardAllowed * 0.85);
  }

  const contractedTotal = roundCents(unitRate * Math.max(1, units));
  // Allowed never exceeds billed charge
  return Math.min(roundCents(billedAmount), contractedTotal);
}

export function findDuplicateClaims(
  claim: Claim,
  existingClaims: Claim[]
): Claim[] {
  return existingClaims.filter((other) => {
    if (other.id === claim.id || other.status === 'Voided' || other.status === 'Denied') {
      return false;
    }
    if (other.memberId !== claim.memberId || other.providerId !== claim.providerId) {
      return false;
    }
    if (other.serviceDateFrom !== claim.serviceDateFrom) {
      return false;
    }
    const otherCpts = new Set(other.serviceLines.map((l) => l.cptCode));
    return claim.serviceLines.some((l) => otherCpts.has(l.cptCode));
  });
}

export interface AdjudicationResult {
  claim: Claim;
  updatedMember: Member;
}

export function adjudicateClaim(
  claim: Claim,
  context: {
    member: Member;
    provider: Provider;
    plan: BenefitPlan;
    feeSchedule: FeeScheduleEntry[];
    rules: AdjudicationRule[];
    existingClaims: Claim[];
    actor?: string;
    nowIso?: string;
  }
): AdjudicationResult {
  const {
    member,
    provider,
    plan,
    feeSchedule,
    rules,
    existingClaims,
    actor = 'Auto-Adjudicator Engine',
    nowIso = new Date().toISOString().slice(0, 10),
  } = context;

  const isInNetwork = provider.networkStatus === 'In-Network';
  const editFlags: EditFlag[] = [];
  const feeMap = new Map(feeSchedule.map((f) => [f.cptCode.trim().toUpperCase(), f]));

  // 1. Eligibility check
  const eligible = isMemberEligibleOnDate(member, claim.serviceDateFrom);
  if (!eligible) {
    editFlags.push({
      id: `flag-elig-${claim.id}`,
      code: 'ELIG-01',
      severity: 'Error',
      message: `Member ${member.subscriberId} is not eligible on DOS ${claim.serviceDateFrom}.`,
      resolved: false,
    });
  }

  // 2. Timely filing rule
  const timelyRule = rules.find((r) => r.enabled && r.ruleType === 'TIMELY_FILING');
  const filingLimit = timelyRule ? timelyRule.thresholdValue : plan.timelyFilingDays;
  const filingAge = daysBetween(claim.serviceDateFrom, claim.receivedDate);
  const timelyFilingExceeded = filingAge > filingLimit;
  if (timelyFilingExceeded) {
    editFlags.push({
      id: `flag-timely-${claim.id}`,
      code: 'EDIT-29',
      severity: timelyRule?.action === 'PEND' ? 'Warning' : 'Error',
      message: `Received ${filingAge} days after DOS (limit ${filingLimit} days).`,
      ruleId: timelyRule?.id,
      resolved: false,
    });
  }

  // 3. Duplicate check
  const dupRule = rules.find((r) => r.enabled && r.ruleType === 'DUPLICATE_CHECK');
  const duplicates = findDuplicateClaims(claim, existingClaims);
  if (dupRule && duplicates.length > 0) {
    editFlags.push({
      id: `flag-dup-${claim.id}`,
      code: 'EDIT-18',
      severity: dupRule.action === 'DENY' ? 'Error' : 'Warning',
      message: `Potential duplicate of ${duplicates.map((d) => d.claimNumber).join(', ')} (same member, provider, DOS, CPT).`,
      ruleId: dupRule.id,
      resolved: false,
    });
  }

  // 4. Out-of-network review rule
  const oonRule = rules.find((r) => r.enabled && r.ruleType === 'OON_REVIEW');
  if (oonRule && !isInNetwork) {
    editFlags.push({
      id: `flag-oon-${claim.id}`,
      code: 'EDIT-OON',
      severity: 'Warning',
      message: `Out-of-network provider (${provider.name}) requires manual pricing verification.`,
      ruleId: oonRule.id,
      resolved: false,
    });
  }

  // Track running accumulators for this adjudication pass
  let dedRemaining = Math.max(
    0,
    roundCents(
      (isInNetwork ? plan.inNetworkDeductible : plan.outOfNetworkDeductible) -
        (isInNetwork ? member.deductibleUsedYtd : member.oonDeductibleUsedYtd)
    )
  );
  let oopRemaining = Math.max(
    0,
    roundCents(
      (isInNetwork ? plan.inNetworkOopMax : plan.outOfNetworkOopMax) -
        (isInNetwork ? member.oopUsedYtd : member.oonOopUsedYtd)
    )
  );
  const planCoinsRate = (isInNetwork ? plan.inNetworkCoinsurancePct : plan.outOfNetworkCoinsurancePct) / 100;
  const memberCoinsRate = roundCents(1 - planCoinsRate);

  const priorAuthRule = rules.find((r) => r.enabled && r.ruleType === 'PRIOR_AUTH_REQUIRED');
  let copayAppliedOnClaim = false;

  const pricedLines: ServiceLine[] = claim.serviceLines.map((line) => {
    const cptKey = line.cptCode.trim().toUpperCase();
    const feeEntry = feeMap.get(cptKey);
    const billed = roundCents(line.billedAmount);

    // Hard denial: ineligible member or timely filing deny
    if (!eligible) {
      return {
        ...line,
        allowedAmount: 0,
        copayAmount: 0,
        deductibleAmount: 0,
        coinsuranceAmount: 0,
        netPayAmount: 0,
        memberResponsibility: billed,
        status: 'Denied',
        carcCode: 'CO-27',
        carcDescription: 'Expenses incurred after coverage terminated / outside eligibility window',
      };
    }

    if (timelyFilingExceeded && (!timelyRule || timelyRule.action === 'DENY')) {
      return {
        ...line,
        allowedAmount: 0,
        copayAmount: 0,
        deductibleAmount: 0,
        coinsuranceAmount: 0,
        netPayAmount: 0,
        memberResponsibility: 0,
        status: 'Denied',
        carcCode: 'CO-29',
        carcDescription: 'The time limit for filing has expired',
      };
    }

    if (dupRule && dupRule.action === 'DENY' && duplicates.length > 0) {
      return {
        ...line,
        allowedAmount: 0,
        copayAmount: 0,
        deductibleAmount: 0,
        coinsuranceAmount: 0,
        netPayAmount: 0,
        memberResponsibility: 0,
        status: 'Denied',
        carcCode: 'OA-18',
        carcDescription: 'Exact duplicate claim/service',
      };
    }

    const allowed = getFeeScheduleAllowed(feeEntry, provider, billed, line.units);

    // Prior authorization check
    const needsAuth = Boolean(feeEntry?.requiresPriorAuth);
    const hasAuth = Boolean(line.priorAuthNumber || claim.priorAuthNumber);
    if (priorAuthRule && needsAuth && !hasAuth) {
      editFlags.push({
        id: `flag-pa-${claim.id}-${line.lineNumber}`,
        code: 'PA-197',
        severity: priorAuthRule.action === 'DENY' ? 'Error' : 'Warning',
        message: `Line ${line.lineNumber} (${cptKey}) requires Prior Authorization on file.`,
        ruleId: priorAuthRule.id,
        resolved: false,
      });

      if (priorAuthRule.action === 'DENY') {
        return {
          ...line,
          allowedAmount: 0,
          copayAmount: 0,
          deductibleAmount: 0,
          coinsuranceAmount: 0,
          netPayAmount: 0,
          memberResponsibility: 0,
          status: 'Denied',
          carcCode: 'CO-197',
          carcDescription: 'Precertification/authorization/notification absent',
        };
      }
    }

    // Cost-sharing calculation: Copay -> Deductible -> Coinsurance -> OOP Max
    let remainingAllowed = allowed;

    let copay = 0;
    if (!copayAppliedOnClaim && isInNetwork && feeEntry?.defaultCopayApplies) {
      const baseCopay = provider.specialty.toLowerCase().includes('primary') || provider.specialty.toLowerCase().includes('family')
        ? plan.primaryCareCopay
        : plan.specialistCopay;
      copay = Math.min(remainingAllowed, baseCopay, oopRemaining);
      copay = roundCents(copay);
      remainingAllowed = roundCents(remainingAllowed - copay);
      oopRemaining = roundCents(oopRemaining - copay);
      if (copay > 0) {
        copayAppliedOnClaim = true;
      }
    }

    const deductible = roundCents(Math.min(remainingAllowed, dedRemaining, oopRemaining));
    remainingAllowed = roundCents(remainingAllowed - deductible);
    dedRemaining = roundCents(dedRemaining - deductible);
    oopRemaining = roundCents(oopRemaining - deductible);

    const rawCoinsurance = roundCents(remainingAllowed * memberCoinsRate);
    const coinsurance = roundCents(Math.min(rawCoinsurance, oopRemaining));
    oopRemaining = roundCents(oopRemaining - coinsurance);

    const memberResp = roundCents(copay + deductible + coinsurance);
    const netPay = roundCents(Math.max(0, allowed - memberResp));

    // Determine primary CARC code
    let carcCode = 'CO-45';
    let carcDescription = 'Charge exceeds fee schedule/maximum allowable or contracted/legislated fee arrangement';
    if (billed <= allowed && deductible > 0) {
      carcCode = 'PR-1';
      carcDescription = 'Deductible Amount';
    } else if (billed <= allowed && coinsurance > 0) {
      carcCode = 'PR-2';
      carcDescription = 'Coinsurance Amount';
    } else if (billed <= allowed && copay > 0) {
      carcCode = 'PR-3';
      carcDescription = 'Co-payment Amount';
    }

    const linePended =
      (priorAuthRule && priorAuthRule.action === 'PEND' && needsAuth && !hasAuth) ||
      (dupRule && dupRule.action === 'PEND' && duplicates.length > 0) ||
      (oonRule && oonRule.action === 'PEND' && !isInNetwork) ||
      (timelyFilingExceeded && timelyRule?.action === 'PEND');

    return {
      ...line,
      allowedAmount: allowed,
      copayAmount: copay,
      deductibleAmount: deductible,
      coinsuranceAmount: coinsurance,
      netPayAmount: netPay,
      memberResponsibility: memberResp,
      status: linePended ? 'Pended' : 'Approved',
      carcCode,
      carcDescription,
    };
  });

  // Totals
  const totalBilled = roundCents(pricedLines.reduce((acc, l) => acc + l.billedAmount, 0));
  const totalAllowed = roundCents(pricedLines.reduce((acc, l) => acc + l.allowedAmount, 0));
  const totalCopay = roundCents(pricedLines.reduce((acc, l) => acc + l.copayAmount, 0));
  const totalDeductible = roundCents(pricedLines.reduce((acc, l) => acc + l.deductibleAmount, 0));
  const totalCoinsurance = roundCents(pricedLines.reduce((acc, l) => acc + l.coinsuranceAmount, 0));
  const totalNetPay = roundCents(pricedLines.reduce((acc, l) => acc + l.netPayAmount, 0));
  const totalMemberResponsibility = roundCents(
    pricedLines.reduce((acc, l) => acc + l.memberResponsibility, 0)
  );

  // 5. High-dollar threshold pend rule
  const highDollarRule = rules.find((r) => r.enabled && r.ruleType === 'HIGH_DOLLAR_PEND');
  if (highDollarRule && totalNetPay >= highDollarRule.thresholdValue) {
    editFlags.push({
      id: `flag-hd-${claim.id}`,
      code: 'AUD-HD',
      severity: 'Warning',
      message: `Net payable $${totalNetPay.toFixed(2)} meets/exceeds $${highDollarRule.thresholdValue.toFixed(2)} audit threshold.`,
      ruleId: highDollarRule.id,
      resolved: false,
    });
  }

  // Final claim status
  const allDenied = pricedLines.length > 0 && pricedLines.every((l) => l.status === 'Denied');
  const anyPendedLine = pricedLines.some((l) => l.status === 'Pended');
  const hasHighDollarFlag = Boolean(highDollarRule && totalNetPay >= highDollarRule.thresholdValue);

  let nextStatus: Claim['status'] = 'Approved';
  if (allDenied) {
    nextStatus = 'Denied';
  } else if (anyPendedLine || hasHighDollarFlag) {
    nextStatus = 'Pended';
  }

  const auditEntry: AuditEntry = {
    id: `aud-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timestamp: new Date().toISOString(),
    actor,
    action: `Adjudicated -> ${nextStatus}`,
    note: `Allowed $${totalAllowed.toFixed(2)} | Net Pay $${totalNetPay.toFixed(2)} | Member Resp $${totalMemberResponsibility.toFixed(2)}`,
  };

  // Only apply accumulator updates when Approved (or Paid)
  const shouldUpdateAccumulators = nextStatus === 'Approved';
  const updatedMember: Member = shouldUpdateAccumulators
    ? {
        ...member,
        deductibleUsedYtd: isInNetwork
          ? roundCents(member.deductibleUsedYtd + totalDeductible)
          : member.deductibleUsedYtd,
        oopUsedYtd: isInNetwork
          ? roundCents(member.oopUsedYtd + totalMemberResponsibility)
          : member.oopUsedYtd,
        oonDeductibleUsedYtd: !isInNetwork
          ? roundCents(member.oonDeductibleUsedYtd + totalDeductible)
          : member.oonDeductibleUsedYtd,
        oonOopUsedYtd: !isInNetwork
          ? roundCents(member.oonOopUsedYtd + totalMemberResponsibility)
          : member.oonOopUsedYtd,
      }
    : member;

  return {
    claim: {
      ...claim,
      status: nextStatus,
      adjudicatedDate: nowIso,
      totalBilled,
      totalAllowed,
      totalCopay,
      totalDeductible,
      totalCoinsurance,
      totalNetPay,
      totalMemberResponsibility,
      serviceLines: pricedLines,
      editFlags,
      auditTrail: [auditEntry, ...claim.auditTrail],
    },
    updatedMember,
  };
}
