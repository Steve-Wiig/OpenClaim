import test from 'node:test';
import assert from 'node:assert/strict';
import { adjudicateClaim, daysBetween, isMemberEligibleOnDate } from './adjudication';
import type {
  AdjudicationRule,
  BenefitPlan,
  Claim,
  FeeScheduleEntry,
  Member,
  Provider,
} from '../types/claims';

const samplePlan: BenefitPlan = {
  id: 'plan-ppo',
  code: 'PPO-GOLD-25',
  name: 'Horizon Gold PPO',
  planType: 'PPO',
  inNetworkDeductible: 1000,
  outOfNetworkDeductible: 2500,
  inNetworkOopMax: 4000,
  outOfNetworkOopMax: 8000,
  inNetworkCoinsurancePct: 80,
  outOfNetworkCoinsurancePct: 60,
  primaryCareCopay: 25,
  specialistCopay: 45,
  timelyFilingDays: 180,
  active: true,
};

const activeMember: Member = {
  id: 'mem-1',
  subscriberId: 'MEM-10001',
  firstName: 'Elena',
  lastName: 'Morales',
  dob: '1984-05-12',
  gender: 'F',
  planId: 'plan-ppo',
  effectiveDate: '2026-01-01',
  terminationDate: null,
  status: 'Active',
  deductibleUsedYtd: 800, // $200 remaining
  oopUsedYtd: 1200,
  oonDeductibleUsedYtd: 0,
  oonOopUsedYtd: 0,
  groupName: 'Cascade Civic Trust',
  email: 'elena.morales@example.org',
};

const inNetProvider: Provider = {
  id: 'prov-1',
  npi: '1497728391',
  taxId: '91-4429102',
  name: 'Dr. Marcus Vance',
  organization: 'Pacific Northwest Cardiology',
  specialty: 'Cardiology',
  networkStatus: 'In-Network',
  feeScheduleTier: 'Standard',
  city: 'Portland',
  state: 'OR',
  active: true,
};

const feeSchedule: FeeScheduleEntry[] = [
  {
    cptCode: '99214',
    description: 'Office/outpatient visit, moderate complexity',
    category: 'Evaluation & Management',
    standardAllowed: 145,
    tier1Allowed: 160,
    hospitalAllowed: 180,
    requiresPriorAuth: false,
    defaultCopayApplies: true,
  },
  {
    cptCode: '70553',
    description: 'MRI brain w/ and w/o contrast',
    category: 'Radiology',
    standardAllowed: 850,
    tier1Allowed: 920,
    hospitalAllowed: 1150,
    requiresPriorAuth: true,
    defaultCopayApplies: false,
  },
];

const defaultRules: AdjudicationRule[] = [
  {
    id: 'rule-hd',
    name: 'High-Dollar Review',
    description: 'Pend claims over $2500 net pay',
    ruleType: 'HIGH_DOLLAR_PEND',
    thresholdValue: 2500,
    action: 'PEND',
    enabled: true,
  },
  {
    id: 'rule-pa',
    name: 'Prior Auth Enforcement',
    description: 'Pend lines missing prior auth',
    ruleType: 'PRIOR_AUTH_REQUIRED',
    thresholdValue: 0,
    action: 'PEND',
    enabled: true,
  },
  {
    id: 'rule-tf',
    name: 'Timely Filing 180d',
    description: 'Deny claims received > 180 days post DOS',
    ruleType: 'TIMELY_FILING',
    thresholdValue: 180,
    action: 'DENY',
    enabled: true,
  },
  {
    id: 'rule-dup',
    name: 'Duplicate Detection',
    description: 'Pend duplicate claims',
    ruleType: 'DUPLICATE_CHECK',
    thresholdValue: 0,
    action: 'PEND',
    enabled: true,
  },
];

function makeBaseClaim(overrides?: Partial<Claim>): Claim {
  return {
    id: 'clm-test-1',
    claimNumber: 'CLM-2026-9901',
    claimType: '837P',
    memberId: activeMember.id,
    providerId: inNetProvider.id,
    planId: samplePlan.id,
    status: 'Submitted',
    receivedDate: '2026-11-25',
    serviceDateFrom: '2026-11-20',
    serviceDateTo: '2026-11-20',
    adjudicatedDate: null,
    paidDate: null,
    primaryDiagnosis: 'I10',
    secondaryDiagnoses: [],
    totalBilled: 245,
    totalAllowed: 0,
    totalCopay: 0,
    totalDeductible: 0,
    totalCoinsurance: 0,
    totalNetPay: 0,
    totalMemberResponsibility: 0,
    serviceLines: [
      {
        lineNumber: 1,
        cptCode: '99214',
        description: 'Office visit',
        placeOfService: '11',
        dosFrom: '2026-11-20',
        dosTo: '2026-11-20',
        units: 1,
        billedAmount: 245,
        allowedAmount: 0,
        copayAmount: 0,
        deductibleAmount: 0,
        coinsuranceAmount: 0,
        netPayAmount: 0,
        memberResponsibility: 0,
        status: 'Pending',
        carcCode: 'PENDING',
        carcDescription: 'Awaiting adjudication',
      },
    ],
    editFlags: [],
    auditTrail: [],
    sourceFormat: 'Manual CMS-1500',
    ...overrides,
  };
}

test('daysBetween calculates exact calendar days', () => {
  assert.equal(daysBetween('2026-01-01', '2026-07-01'), 181);
  assert.equal(daysBetween('2026-11-20', '2026-11-25'), 5);
});

test('isMemberEligibleOnDate enforces effective and termination windows', () => {
  assert.equal(isMemberEligibleOnDate(activeMember, '2026-06-15'), true);
  assert.equal(isMemberEligibleOnDate(activeMember, '2025-12-31'), false);
  const termed: Member = { ...activeMember, status: 'Terminated', terminationDate: '2026-10-31' };
  assert.equal(isMemberEligibleOnDate(termed, '2026-11-01'), false);
  assert.equal(isMemberEligibleOnDate(termed, '2026-10-15'), true);
});

test('adjudicateClaim applies fee schedule, specialist copay, deductible, and updates accumulators', () => {
  const claim = makeBaseClaim();
  const result = adjudicateClaim(claim, {
    member: activeMember,
    provider: inNetProvider,
    plan: samplePlan,
    feeSchedule,
    rules: defaultRules,
    existingClaims: [],
    nowIso: '2026-11-29',
  });

  // Allowed for 99214 Standard = $145.00
  // Specialist copay = $45.00 -> remaining allowed = $100.00
  // Deductible remaining = $200.00 -> deductible = $100.00 -> remaining allowed = $0.00
  // Net Pay = $0.00, Member Resp = $145.00
  assert.equal(result.claim.status, 'Approved');
  assert.equal(result.claim.totalAllowed, 145);
  assert.equal(result.claim.totalCopay, 45);
  assert.equal(result.claim.totalDeductible, 100);
  assert.equal(result.claim.totalCoinsurance, 0);
  assert.equal(result.claim.totalNetPay, 0);
  assert.equal(result.claim.totalMemberResponsibility, 145);
  assert.equal(result.updatedMember.deductibleUsedYtd, 900);
  assert.equal(result.updatedMember.oopUsedYtd, 1345);
});

test('adjudicateClaim splits coinsurance accurately once deductible is satisfied', () => {
  const dedSatisfiedMember: Member = {
    ...activeMember,
    deductibleUsedYtd: 1000,
    oopUsedYtd: 1500,
  };
  const claim = makeBaseClaim({
    totalBilled: 1200,
    priorAuthNumber: 'PA-2026-774',
    serviceLines: [
      {
        lineNumber: 1,
        cptCode: '70553',
        description: 'MRI Brain',
        placeOfService: '22',
        dosFrom: '2026-11-20',
        dosTo: '2026-11-20',
        units: 1,
        billedAmount: 1200,
        allowedAmount: 0,
        copayAmount: 0,
        deductibleAmount: 0,
        coinsuranceAmount: 0,
        netPayAmount: 0,
        memberResponsibility: 0,
        status: 'Pending',
        carcCode: 'PENDING',
        carcDescription: 'Awaiting',
      },
    ],
  });

  const result = adjudicateClaim(claim, {
    member: dedSatisfiedMember,
    provider: inNetProvider,
    plan: samplePlan,
    feeSchedule,
    rules: defaultRules,
    existingClaims: [],
    nowIso: '2026-11-29',
  });

  // Allowed = 850, no copay, no deductible, 20% member coinsurance = 170, net pay = 680
  assert.equal(result.claim.status, 'Approved');
  assert.equal(result.claim.totalAllowed, 850);
  assert.equal(result.claim.totalCoinsurance, 170);
  assert.equal(result.claim.totalNetPay, 680);
});

test('adjudicateClaim pends missing prior auth and denies expired timely filing', () => {
  const missingAuthClaim = makeBaseClaim({
    totalBilled: 1200,
    serviceLines: [
      {
        lineNumber: 1,
        cptCode: '70553',
        description: 'MRI Brain',
        placeOfService: '22',
        dosFrom: '2026-11-20',
        dosTo: '2026-11-20',
        units: 1,
        billedAmount: 1200,
        allowedAmount: 0,
        copayAmount: 0,
        deductibleAmount: 0,
        coinsuranceAmount: 0,
        netPayAmount: 0,
        memberResponsibility: 0,
        status: 'Pending',
        carcCode: 'PENDING',
        carcDescription: 'Awaiting',
      },
    ],
  });

  const pendedRes = adjudicateClaim(missingAuthClaim, {
    member: activeMember,
    provider: inNetProvider,
    plan: samplePlan,
    feeSchedule,
    rules: defaultRules,
    existingClaims: [],
  });
  assert.equal(pendedRes.claim.status, 'Pended');
  assert.ok(pendedRes.claim.editFlags.some((f) => f.code === 'PA-197'));

  const lateClaim = makeBaseClaim({
    serviceDateFrom: '2026-01-05',
    serviceDateTo: '2026-01-05',
    receivedDate: '2026-11-25',
  });
  const deniedRes = adjudicateClaim(lateClaim, {
    member: activeMember,
    provider: inNetProvider,
    plan: samplePlan,
    feeSchedule,
    rules: defaultRules,
    existingClaims: [],
  });
  assert.equal(deniedRes.claim.status, 'Denied');
  assert.equal(deniedRes.claim.serviceLines[0]?.carcCode, 'CO-29');
});
