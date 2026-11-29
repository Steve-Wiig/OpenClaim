import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { createInitialSeed } from './src/data/seed';
import { adjudicateClaim, roundCents } from './src/engine/adjudication';
import { generateX12_835, parseX12_837, toServiceLines } from './src/engine/edi';
import type {
  Claim,
  ClaimStatus,
  Member,
  Provider,
  ServiceLine,
  WorkspaceState,
} from './src/types/claims';

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'openclaim-db.json');

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadState(): WorkspaceState {
  ensureDataDir();
  if (!fs.existsSync(DB_FILE)) {
    const seed = createInitialSeed();
    saveState(seed);
    return seed;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as WorkspaceState;
    if (!parsed || !Array.isArray(parsed.claims) || !Array.isArray(parsed.members)) {
      throw new Error('Corrupt DB schema');
    }
    return parsed;
  } catch {
    const seed = createInitialSeed();
    saveState(seed);
    return seed;
  }
}

function saveState(state: WorkspaceState): void {
  ensureDataDir();
  const tmpFile = path.join(DATA_DIR, `openclaim-db.${process.pid}.tmp.json`);
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

function sanitizeText(val: unknown, maxLen = 200): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function isIsoDate(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  let state: WorkspaceState = loadState();

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', claimsCount: state.claims.length });
  });

  app.get('/api/workspace', (_req, res) => {
    res.json(state);
  });

  app.post('/api/workspace/reset', (_req, res) => {
    state = createInitialSeed();
    saveState(state);
    res.json(state);
  });

  // Create a new claim (CMS-1500 / UB-04 manual intake)
  app.post('/api/claims', (req, res) => {
    const body = req.body ?? {};
    const memberId = sanitizeText(body.memberId, 64);
    const providerId = sanitizeText(body.providerId, 64);
    const primaryDiagnosis = sanitizeText(body.primaryDiagnosis, 16).toUpperCase();
    const serviceDateFrom = isIsoDate(body.serviceDateFrom)
      ? body.serviceDateFrom
      : new Date().toISOString().slice(0, 10);
    const serviceDateTo = isIsoDate(body.serviceDateTo) ? body.serviceDateTo : serviceDateFrom;
    const claimType = body.claimType === '837I' ? '837I' : '837P';
    const priorAuthNumber = sanitizeText(body.priorAuthNumber, 40) || undefined;
    const autoAdjudicate = Boolean(body.autoAdjudicate);

    const member = state.members.find((m) => m.id === memberId);
    if (!member) {
      res.status(400).json({ error: 'Valid member selection is required.' });
      return;
    }
    const provider = state.providers.find((p) => p.id === providerId);
    if (!provider) {
      res.status(400).json({ error: 'Valid rendering provider is required.' });
      return;
    }
    const plan = state.plans.find((p) => p.id === member.planId);
    if (!plan) {
      res.status(400).json({ error: 'Member is not assigned to an active benefit plan.' });
      return;
    }
    if (!primaryDiagnosis) {
      res.status(400).json({ error: 'Primary ICD-10 diagnosis code is required.' });
      return;
    }

    const rawLines = Array.isArray(body.serviceLines) ? body.serviceLines : [];
    if (rawLines.length === 0) {
      res.status(400).json({ error: 'At least one CPT/HCPCS service line is required.' });
      return;
    }

    const feeMap = new Map(state.feeSchedule.map((f) => [f.cptCode.toUpperCase(), f]));
    const serviceLines: ServiceLine[] = [];

    for (let i = 0; i < rawLines.length; i++) {
      const rl = rawLines[i] ?? {};
      const cptCode = sanitizeText(rl.cptCode, 16).toUpperCase();
      const billedAmount = Number(rl.billedAmount);
      const units = Math.max(1, Math.min(99, Math.round(Number(rl.units) || 1)));
      const placeOfService = sanitizeText(rl.placeOfService, 4) || '11';

      if (!cptCode || !Number.isFinite(billedAmount) || billedAmount <= 0) {
        res.status(400).json({ error: `Service line ${i + 1} requires a valid CPT code and positive billed charge.` });
        return;
      }

      const feeMeta = feeMap.get(cptCode);
      serviceLines.push({
        lineNumber: i + 1,
        cptCode,
        modifier: sanitizeText(rl.modifier, 4) || undefined,
        description: sanitizeText(rl.description, 160) || feeMeta?.description || `Procedure ${cptCode}`,
        placeOfService,
        dosFrom: isIsoDate(rl.dosFrom) ? rl.dosFrom : serviceDateFrom,
        dosTo: isIsoDate(rl.dosTo) ? rl.dosTo : serviceDateTo,
        units,
        billedAmount: roundCents(billedAmount),
        allowedAmount: 0,
        copayAmount: 0,
        deductibleAmount: 0,
        coinsuranceAmount: 0,
        netPayAmount: 0,
        memberResponsibility: 0,
        status: 'Pending',
        carcCode: 'PENDING',
        carcDescription: 'Awaiting auto-adjudication',
        priorAuthNumber: sanitizeText(rl.priorAuthNumber, 40) || priorAuthNumber,
      });
    }

    const totalBilled = roundCents(serviceLines.reduce((sum, l) => sum + l.billedAmount, 0));
    const seq = 109 + state.claims.length;
    const today = new Date().toISOString().slice(0, 10);

    let newClaim: Claim = {
      id: `clm-${Date.now()}`,
      claimNumber: `CLM-2026-${String(seq).padStart(4, '0')}`,
      claimType,
      memberId: member.id,
      providerId: provider.id,
      planId: plan.id,
      status: 'Submitted',
      receivedDate: today,
      serviceDateFrom,
      serviceDateTo,
      adjudicatedDate: null,
      paidDate: null,
      primaryDiagnosis,
      secondaryDiagnoses: Array.isArray(body.secondaryDiagnoses)
        ? body.secondaryDiagnoses.map((d: unknown) => sanitizeText(d, 16).toUpperCase()).filter(Boolean)
        : [],
      priorAuthNumber,
      totalBilled,
      totalAllowed: 0,
      totalCopay: 0,
      totalDeductible: 0,
      totalCoinsurance: 0,
      totalNetPay: 0,
      totalMemberResponsibility: 0,
      serviceLines,
      editFlags: [],
      auditTrail: [
        {
          id: `aud-${Date.now()}`,
          timestamp: new Date().toISOString(),
          actor: 'Intake Examiner',
          action: `Created ${claimType === '837I' ? 'UB-04' : 'CMS-1500'} Claim`,
          note: `Submitted $${totalBilled.toFixed(2)} across ${serviceLines.length} service line(s).`,
        },
      ],
      sourceFormat: claimType === '837I' ? 'Manual UB-04' : 'Manual CMS-1500',
    };

    if (autoAdjudicate) {
      const adj = adjudicateClaim(newClaim, {
        member,
        provider,
        plan,
        feeSchedule: state.feeSchedule,
        rules: state.rules,
        existingClaims: state.claims,
      });
      newClaim = adj.claim;
      state.members = state.members.map((m) => (m.id === member.id ? adj.updatedMember : m));
    }

    state.claims = [newClaim, ...state.claims];
    saveState(state);
    res.status(201).json({ claim: newClaim, workspace: state });
  });

  // Auto-adjudicate a single claim
  app.post('/api/claims/:id/adjudicate', (req, res) => {
    const claim = state.claims.find((c) => c.id === req.params.id);
    if (!claim) {
      res.status(404).json({ error: 'Claim not found.' });
      return;
    }
    const member = state.members.find((m) => m.id === claim.memberId);
    const provider = state.providers.find((p) => p.id === claim.providerId);
    const plan = state.plans.find((p) => p.id === claim.planId);
    if (!member || !provider || !plan) {
      res.status(400).json({ error: 'Missing member, provider, or plan reference.' });
      return;
    }

    const result = adjudicateClaim(claim, {
      member,
      provider,
      plan,
      feeSchedule: state.feeSchedule,
      rules: state.rules,
      existingClaims: state.claims,
    });

    state.claims = state.claims.map((c) => (c.id === claim.id ? result.claim : c));
    state.members = state.members.map((m) => (m.id === member.id ? result.updatedMember : m));
    saveState(state);
    res.json({ claim: result.claim, workspace: state });
  });

  // Batch auto-adjudicate all Submitted claims
  app.post('/api/claims/batch-adjudicate', (_req, res) => {
    const submitted = state.claims.filter((c) => c.status === 'Submitted');
    let processedCount = 0;

    for (const claim of submitted) {
      const member = state.members.find((m) => m.id === claim.memberId);
      const provider = state.providers.find((p) => p.id === claim.providerId);
      const plan = state.plans.find((p) => p.id === claim.planId);
      if (!member || !provider || !plan) continue;

      const result = adjudicateClaim(claim, {
        member,
        provider,
        plan,
        feeSchedule: state.feeSchedule,
        rules: state.rules,
        existingClaims: state.claims,
      });

      state.claims = state.claims.map((c) => (c.id === claim.id ? result.claim : c));
      state.members = state.members.map((m) => (m.id === member.id ? result.updatedMember : m));
      processedCount++;
    }

    saveState(state);
    res.json({ processedCount, workspace: state });
  });

  // Examiner manual decision (Approve Pended, Deny, Mark Paid, Void, Attach PA)
  app.post('/api/claims/:id/decision', (req, res) => {
    const claim = state.claims.find((c) => c.id === req.params.id);
    if (!claim) {
      res.status(404).json({ error: 'Claim not found.' });
      return;
    }

    const body = req.body ?? {};
    const status = body.status as ClaimStatus;
    const validStatuses: ClaimStatus[] = ['Approved', 'Pended', 'Denied', 'Paid', 'Voided'];
    if (!validStatuses.includes(status)) {
      res.status(400).json({ error: 'Invalid target claim status.' });
      return;
    }

    const note = sanitizeText(body.note, 300) || `Examiner updated status to ${status}.`;
    const priorAuthNumber = sanitizeText(body.priorAuthNumber, 40);
    const today = new Date().toISOString().slice(0, 10);

    let updatedClaim: Claim = { ...claim };
    if (priorAuthNumber) {
      updatedClaim.priorAuthNumber = priorAuthNumber;
      updatedClaim.serviceLines = updatedClaim.serviceLines.map((l) => ({
        ...l,
        priorAuthNumber: l.priorAuthNumber || priorAuthNumber,
      }));
    }

    // If approving a pended/submitted claim that wasn't priced yet, run pricing first
    if (status === 'Approved' && updatedClaim.totalAllowed === 0 && updatedClaim.totalBilled > 0) {
      const member = state.members.find((m) => m.id === updatedClaim.memberId);
      const provider = state.providers.find((p) => p.id === updatedClaim.providerId);
      const plan = state.plans.find((p) => p.id === updatedClaim.planId);
      if (member && provider && plan) {
        const adj = adjudicateClaim(updatedClaim, {
          member,
          provider,
          plan,
          feeSchedule: state.feeSchedule,
          rules: state.rules,
          existingClaims: state.claims,
          actor: 'Claims Examiner Override',
        });
        updatedClaim = adj.claim;
        state.members = state.members.map((m) => (m.id === member.id ? adj.updatedMember : m));
      }
    } else if (status === 'Approved' && claim.status === 'Pended') {
      // Approving a previously pended claim updates member accumulators and resolves flags
      const member = state.members.find((m) => m.id === updatedClaim.memberId);
      const provider = state.providers.find((p) => p.id === updatedClaim.providerId);
      if (member && provider) {
        const isInNet = provider.networkStatus === 'In-Network';
        state.members = state.members.map((m) => {
          if (m.id !== member.id) return m;
          return {
            ...m,
            deductibleUsedYtd: isInNet
              ? roundCents(m.deductibleUsedYtd + updatedClaim.totalDeductible)
              : m.deductibleUsedYtd,
            oopUsedYtd: isInNet
              ? roundCents(m.oopUsedYtd + updatedClaim.totalMemberResponsibility)
              : m.oopUsedYtd,
          };
        });
      }
    }

    updatedClaim.status = status;
    updatedClaim.adjudicatedDate = updatedClaim.adjudicatedDate || today;
    if (status === 'Paid') {
      updatedClaim.paidDate = today;
      updatedClaim.checkEftNumber = updatedClaim.checkEftNumber || `EFT-${Math.floor(1000000 + Math.random() * 8999999)}`;
    }
    if (status === 'Approved' || status === 'Paid') {
      updatedClaim.editFlags = updatedClaim.editFlags.map((f) => ({ ...f, resolved: true }));
      updatedClaim.serviceLines = updatedClaim.serviceLines.map((l) => ({
        ...l,
        status: l.status === 'Pended' || l.status === 'Pending' ? 'Approved' : l.status,
      }));
    } else if (status === 'Denied') {
      updatedClaim.totalNetPay = 0;
      updatedClaim.serviceLines = updatedClaim.serviceLines.map((l) => ({
        ...l,
        netPayAmount: 0,
        status: 'Denied',
        carcCode: l.carcCode === 'PENDING' ? 'CO-50' : l.carcCode,
        carcDescription: l.carcCode === 'PENDING' ? 'Claim denied by examiner review' : l.carcDescription,
      }));
    }

    updatedClaim.auditTrail = [
      {
        id: `aud-${Date.now()}`,
        timestamp: new Date().toISOString(),
        actor: 'Claims Examiner',
        action: `Manual Decision -> ${status}`,
        note,
      },
      ...updatedClaim.auditTrail,
    ];

    state.claims = state.claims.map((c) => (c.id === claim.id ? updatedClaim : c));
    saveState(state);
    res.json({ claim: updatedClaim, workspace: state });
  });

  // Parse & optionally import X12 837P EDI payload
  app.post('/api/edi/ingest-837', (req, res) => {
    const body = req.body ?? {};
    const rawEdi = typeof body.rawEdi === 'string' ? body.rawEdi : '';
    const commit = Boolean(body.commit);
    const autoAdjudicate = Boolean(body.autoAdjudicate);

    try {
      const parsed = parseX12_837(rawEdi);
      const matchedMember =
        state.members.find((m) => m.subscriberId.toUpperCase() === parsed.subscriberId.toUpperCase()) ||
        state.members[0];
      const matchedProvider =
        state.providers.find((p) => p.npi === parsed.renderingNpi) || state.providers[0];
      const matchedPlan = state.plans.find((pl) => pl.id === matchedMember.planId) || state.plans[0];

      if (!commit) {
        res.json({
          parsed,
          matchedMemberId: matchedMember.id,
          matchedProviderId: matchedProvider.id,
        });
        return;
      }

      const feeLookup = new Map(state.feeSchedule.map((f) => [f.cptCode.toUpperCase(), f]));
      const serviceLines = toServiceLines(parsed.serviceLines, feeLookup);
      const today = new Date().toISOString().slice(0, 10);

      let newClaim: Claim = {
        id: `clm-${Date.now()}`,
        claimNumber: parsed.claimNumber,
        claimType: '837P',
        memberId: matchedMember.id,
        providerId: matchedProvider.id,
        planId: matchedPlan.id,
        status: 'Submitted',
        receivedDate: today,
        serviceDateFrom: parsed.serviceDateFrom,
        serviceDateTo: parsed.serviceDateTo,
        adjudicatedDate: null,
        paidDate: null,
        primaryDiagnosis: parsed.primaryDiagnosis,
        secondaryDiagnoses: parsed.secondaryDiagnoses,
        totalBilled: parsed.totalBilled,
        totalAllowed: 0,
        totalCopay: 0,
        totalDeductible: 0,
        totalCoinsurance: 0,
        totalNetPay: 0,
        totalMemberResponsibility: 0,
        serviceLines,
        editFlags: parsed.warnings.map((w, idx) => ({
          id: `flag-edi-${Date.now()}-${idx}`,
          code: 'EDI-WARN',
          severity: 'Warning',
          message: w,
          resolved: false,
        })),
        auditTrail: [
          {
            id: `aud-${Date.now()}`,
            timestamp: new Date().toISOString(),
            actor: 'EDI 837P Parser',
            action: 'Imported X12 837P',
            note: `Parsed ${serviceLines.length} SV1 service line(s) for subscriber ${matchedMember.subscriberId}.`,
          },
        ],
        sourceFormat: 'EDI X12 837P',
        rawEdiPayload: rawEdi.slice(0, 8000),
      };

      if (autoAdjudicate) {
        const adj = adjudicateClaim(newClaim, {
          member: matchedMember,
          provider: matchedProvider,
          plan: matchedPlan,
          feeSchedule: state.feeSchedule,
          rules: state.rules,
          existingClaims: state.claims,
        });
        newClaim = adj.claim;
        state.members = state.members.map((m) => (m.id === matchedMember.id ? adj.updatedMember : m));
      }

      state.claims = [newClaim, ...state.claims];
      saveState(state);
      res.status(201).json({ parsed, claim: newClaim, workspace: state });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to parse X12 837 payload.' });
    }
  });

  // Generate X12 835 Remittance Batch (optionally disburse Approved -> Paid)
  app.post('/api/edi/generate-835', (req, res) => {
    const markPaid = Boolean(req.body?.markPaid);
    const today = new Date().toISOString().slice(0, 10);
    const eftNum = `EFT-${Math.floor(1000000 + Math.random() * 8999999)}`;

    if (markPaid) {
      state.claims = state.claims.map((c) => {
        if (c.status !== 'Approved') return c;
        return {
          ...c,
          status: 'Paid',
          paidDate: today,
          checkEftNumber: eftNum,
          auditTrail: [
            {
              id: `aud-pay-${Date.now()}-${c.id}`,
              timestamp: new Date().toISOString(),
              actor: '835 Remittance Batch',
              action: `Paid via ${eftNum}`,
              note: `Included in X12 835 remittance file; net disbursement $${c.totalNetPay.toFixed(2)}.`,
            },
            ...c.auditTrail,
          ],
        };
      });
      saveState(state);
    }

    const x12 = generateX12_835(state.claims, state.members, state.providers);
    res.json({ x12, workspace: state });
  });

  // Update adjudication rule
  app.patch('/api/rules/:id', (req, res) => {
    const rule = state.rules.find((r) => r.id === req.params.id);
    if (!rule) {
      res.status(404).json({ error: 'Rule not found.' });
      return;
    }
    const body = req.body ?? {};
    const updated = {
      ...rule,
      enabled: typeof body.enabled === 'boolean' ? body.enabled : rule.enabled,
      thresholdValue:
        typeof body.thresholdValue === 'number' && Number.isFinite(body.thresholdValue) && body.thresholdValue >= 0
          ? body.thresholdValue
          : rule.thresholdValue,
      action:
        body.action === 'PEND' || body.action === 'DENY' || body.action === 'WARN'
          ? body.action
          : rule.action,
    };
    state.rules = state.rules.map((r) => (r.id === rule.id ? updated : r));
    saveState(state);
    res.json({ rule: updated, workspace: state });
  });

  // Update fee schedule entry
  app.patch('/api/fee-schedule/:cptCode', (req, res) => {
    const code = req.params.cptCode.toUpperCase();
    const entry = state.feeSchedule.find((f) => f.cptCode.toUpperCase() === code);
    if (!entry) {
      res.status(404).json({ error: 'CPT code not found in fee schedule.' });
      return;
    }
    const body = req.body ?? {};
    const updated = {
      ...entry,
      standardAllowed:
        typeof body.standardAllowed === 'number' && body.standardAllowed >= 0
          ? roundCents(body.standardAllowed)
          : entry.standardAllowed,
      requiresPriorAuth:
        typeof body.requiresPriorAuth === 'boolean' ? body.requiresPriorAuth : entry.requiresPriorAuth,
    };
    state.feeSchedule = state.feeSchedule.map((f) => (f.cptCode.toUpperCase() === code ? updated : f));
    saveState(state);
    res.json({ entry: updated, workspace: state });
  });

  // Add Member
  app.post('/api/members', (req, res) => {
    const body = req.body ?? {};
    const firstName = sanitizeText(body.firstName, 60);
    const lastName = sanitizeText(body.lastName, 60);
    const dob = isIsoDate(body.dob) ? body.dob : '1985-01-01';
    const planId = sanitizeText(body.planId, 64);
    const groupName = sanitizeText(body.groupName, 100) || 'Direct Enrollment';
    const email = sanitizeText(body.email, 120) || 'member@openclaim.local';

    if (!firstName || !lastName || !state.plans.some((p) => p.id === planId)) {
      res.status(400).json({ error: 'First name, last name, and valid benefit plan are required.' });
      return;
    }

    const newMember: Member = {
      id: `mem-${Date.now()}`,
      subscriberId: `MEM-${Math.floor(10000 + Math.random() * 89999)}`,
      firstName,
      lastName,
      dob,
      gender: body.gender === 'M' || body.gender === 'X' ? body.gender : 'F',
      planId,
      effectiveDate: isIsoDate(body.effectiveDate) ? body.effectiveDate : '2026-01-01',
      terminationDate: null,
      status: 'Active',
      deductibleUsedYtd: 0,
      oopUsedYtd: 0,
      oonDeductibleUsedYtd: 0,
      oonOopUsedYtd: 0,
      groupName,
      email,
    };

    state.members = [newMember, ...state.members];
    saveState(state);
    res.status(201).json({ member: newMember, workspace: state });
  });

  // Add Provider
  app.post('/api/providers', (req, res) => {
    const body = req.body ?? {};
    const name = sanitizeText(body.name, 100);
    const organization = sanitizeText(body.organization, 120);
    const npi = sanitizeText(body.npi, 10).replace(/\D/g, '');
    const specialty = sanitizeText(body.specialty, 80) || 'General Medicine';

    if (!name || !organization || npi.length !== 10) {
      res.status(400).json({ error: 'Provider name, organization, and a 10-digit NPI are required.' });
      return;
    }

    const newProvider: Provider = {
      id: `prov-${Date.now()}`,
      npi,
      taxId: sanitizeText(body.taxId, 16) || '91-0000000',
      name,
      organization,
      specialty,
      networkStatus: body.networkStatus === 'Out-of-Network' ? 'Out-of-Network' : 'In-Network',
      feeScheduleTier:
        body.feeScheduleTier === 'Tier 1' || body.feeScheduleTier === 'Hospital Outpatient'
          ? body.feeScheduleTier
          : 'Standard',
      city: sanitizeText(body.city, 60) || 'Portland',
      state: sanitizeText(body.state, 2).toUpperCase() || 'OR',
      active: true,
    };

    state.providers = [newProvider, ...state.providers];
    saveState(state);
    res.status(201).json({ provider: newProvider, workspace: state });
  });

  // Mount Vite middleware in dev or serve dist in production
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OpenClaim server listening on http://localhost:${PORT}`);
  });
}

startServer();
