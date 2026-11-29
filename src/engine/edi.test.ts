import test from 'node:test';
import assert from 'node:assert/strict';
import { generateX12_835, parseX12_837, SAMPLE_837P_EDI } from './edi';
import type { Claim, Member, Provider } from '../types/claims';

test('parseX12_837 extracts claim header, diagnoses, and SV1 service lines', () => {
  const parsed = parseX12_837(SAMPLE_837P_EDI);
  assert.equal(parsed.claimNumber, 'CLM-2026-0912');
  assert.equal(parsed.subscriberId, 'MEM-88412');
  assert.equal(parsed.renderingNpi, '1497728391');
  assert.equal(parsed.primaryDiagnosis, 'I10');
  assert.deepEqual(parsed.secondaryDiagnoses, ['E11.9']);
  assert.equal(parsed.serviceLines.length, 3);
  assert.equal(parsed.serviceLines[0]?.cptCode, '99214');
  assert.equal(parsed.serviceLines[0]?.modifier, '25');
  assert.equal(parsed.serviceLines[0]?.billedAmount, 215);
  assert.equal(parsed.totalBilled, 685);
});

test('parseX12_837 rejects empty or invalid payloads', () => {
  assert.throws(() => parseX12_837('   '), /empty/);
  assert.throws(() => parseX12_837('ISA*00~ST*837~SE*1~'), /No SV1/);
});

test('generateX12_835 creates valid CLP, SVC, and CAS segments for approved claims', () => {
  const members: Member[] = [
    {
      id: 'm1',
      subscriberId: 'MEM-88412',
      firstName: 'Elena',
      lastName: 'Morales',
      dob: '1984-05-12',
      gender: 'F',
      planId: 'plan-1',
      effectiveDate: '2026-01-01',
      terminationDate: null,
      status: 'Active',
      deductibleUsedYtd: 500,
      oopUsedYtd: 750,
      oonDeductibleUsedYtd: 0,
      oonOopUsedYtd: 0,
      groupName: 'Civic Trust',
      email: 'elena@example.org',
    },
  ];
  const providers: Provider[] = [
    {
      id: 'p1',
      npi: '1497728391',
      taxId: '91-4429102',
      name: 'Dr. Marcus Vance',
      organization: 'PNW Cardiology',
      specialty: 'Cardiology',
      networkStatus: 'In-Network',
      feeScheduleTier: 'Standard',
      city: 'Portland',
      state: 'OR',
      active: true,
    },
  ];
  const claims: Claim[] = [
    {
      id: 'c1',
      claimNumber: 'CLM-2026-0912',
      claimType: '837P',
      memberId: 'm1',
      providerId: 'p1',
      planId: 'plan-1',
      status: 'Approved',
      receivedDate: '2026-11-28',
      serviceDateFrom: '2026-11-20',
      serviceDateTo: '2026-11-20',
      adjudicatedDate: '2026-11-29',
      paidDate: null,
      primaryDiagnosis: 'I10',
      secondaryDiagnoses: [],
      totalBilled: 215,
      totalAllowed: 145,
      totalCopay: 45,
      totalDeductible: 0,
      totalCoinsurance: 20,
      totalNetPay: 80,
      totalMemberResponsibility: 65,
      serviceLines: [
        {
          lineNumber: 1,
          cptCode: '99214',
          description: 'Office Visit',
          placeOfService: '11',
          dosFrom: '2026-11-20',
          dosTo: '2026-11-20',
          units: 1,
          billedAmount: 215,
          allowedAmount: 145,
          copayAmount: 45,
          deductibleAmount: 0,
          coinsuranceAmount: 20,
          netPayAmount: 80,
          memberResponsibility: 65,
          status: 'Approved',
          carcCode: 'CO-45',
          carcDescription: 'Contractual',
        },
      ],
      editFlags: [],
      auditTrail: [],
      sourceFormat: 'EDI X12 837P',
    },
  ];

  const x12 = generateX12_835(claims, members, providers);
  assert.match(x12, /ST\*835\*0001/);
  assert.match(x12, /BPR\*I\*80\.00\*C\*ACH/);
  assert.match(x12, /CLP\*CLM-2026-0912\*1\*215\.00\*80\.00\*65\.00/);
  assert.match(x12, /CAS\*CO\*45\*70\.00/);
  assert.match(x12, /CAS\*PR\*3\*45\.00/);
  assert.match(x12, /CAS\*PR\*2\*20\.00/);
});
