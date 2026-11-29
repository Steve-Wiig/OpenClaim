export type ClaimType = '837P' | '837I';

export type ClaimStatus =
  | 'Submitted'
  | 'Pended'
  | 'Approved'
  | 'Paid'
  | 'Denied'
  | 'Voided';

export type LineStatus = 'Pending' | 'Approved' | 'Pended' | 'Denied';

export type NetworkStatus = 'In-Network' | 'Out-of-Network';

export interface BenefitPlan {
  id: string;
  code: string;
  name: string;
  planType: 'PPO' | 'HMO' | 'EPO' | 'HDHP';
  inNetworkDeductible: number;
  outOfNetworkDeductible: number;
  inNetworkOopMax: number;
  outOfNetworkOopMax: number;
  inNetworkCoinsurancePct: number; // Plan pays %, e.g. 80 means plan pays 80%, member 20%
  outOfNetworkCoinsurancePct: number; // e.g. 60 means plan pays 60%, member 40%
  primaryCareCopay: number;
  specialistCopay: number;
  timelyFilingDays: number;
  active: boolean;
}

export interface Member {
  id: string;
  subscriberId: string;
  firstName: string;
  lastName: string;
  dob: string;
  gender: 'F' | 'M' | 'X';
  planId: string;
  effectiveDate: string;
  terminationDate: string | null;
  status: 'Active' | 'Terminated' | 'COBRA';
  deductibleUsedYtd: number;
  oopUsedYtd: number;
  oonDeductibleUsedYtd: number;
  oonOopUsedYtd: number;
  groupName: string;
  email: string;
}

export interface Provider {
  id: string;
  npi: string;
  taxId: string;
  name: string;
  organization: string;
  specialty: string;
  networkStatus: NetworkStatus;
  feeScheduleTier: 'Standard' | 'Tier 1' | 'Hospital Outpatient';
  city: string;
  state: string;
  active: boolean;
}

export interface FeeScheduleEntry {
  cptCode: string;
  description: string;
  category: 'Evaluation & Management' | 'Diagnostic' | 'Surgical' | 'Radiology' | 'Laboratory' | 'Emergency';
  standardAllowed: number;
  tier1Allowed: number;
  hospitalAllowed: number;
  requiresPriorAuth: boolean;
  defaultCopayApplies: boolean;
}

export interface ServiceLine {
  lineNumber: number;
  cptCode: string;
  modifier?: string;
  description: string;
  placeOfService: string;
  dosFrom: string;
  dosTo: string;
  units: number;
  billedAmount: number;
  allowedAmount: number;
  copayAmount: number;
  deductibleAmount: number;
  coinsuranceAmount: number;
  netPayAmount: number;
  memberResponsibility: number;
  status: LineStatus;
  carcCode: string;
  carcDescription: string;
  rarcCode?: string;
  priorAuthNumber?: string;
}

export interface EditFlag {
  id: string;
  code: string;
  severity: 'Error' | 'Warning' | 'Info';
  message: string;
  ruleId?: string;
  resolved: boolean;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  note: string;
}

export interface Claim {
  id: string;
  claimNumber: string;
  claimType: ClaimType;
  memberId: string;
  providerId: string;
  planId: string;
  status: ClaimStatus;
  receivedDate: string;
  serviceDateFrom: string;
  serviceDateTo: string;
  adjudicatedDate: string | null;
  paidDate: string | null;
  primaryDiagnosis: string;
  secondaryDiagnoses: string[];
  priorAuthNumber?: string;
  totalBilled: number;
  totalAllowed: number;
  totalCopay: number;
  totalDeductible: number;
  totalCoinsurance: number;
  totalNetPay: number;
  totalMemberResponsibility: number;
  serviceLines: ServiceLine[];
  editFlags: EditFlag[];
  auditTrail: AuditEntry[];
  sourceFormat: 'Manual CMS-1500' | 'Manual UB-04' | 'EDI X12 837P' | 'EDI X12 837I';
  rawEdiPayload?: string;
  checkEftNumber?: string;
}

export interface AdjudicationRule {
  id: string;
  name: string;
  description: string;
  ruleType: 'HIGH_DOLLAR_PEND' | 'PRIOR_AUTH_REQUIRED' | 'TIMELY_FILING' | 'DUPLICATE_CHECK' | 'OON_REVIEW';
  thresholdValue: number;
  action: 'PEND' | 'DENY' | 'WARN';
  enabled: boolean;
}

export interface WorkspaceState {
  claims: Claim[];
  members: Member[];
  providers: Provider[];
  plans: BenefitPlan[];
  feeSchedule: FeeScheduleEntry[];
  rules: AdjudicationRule[];
}
