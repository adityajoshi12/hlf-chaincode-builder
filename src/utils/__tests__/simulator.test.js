import { describe, it, expect } from 'vitest';
import { LedgerSimulator, getCallableFunctions } from '../LedgerSimulator';
import { CHAINCODE_TEMPLATES } from '../../data/templates';
import { buildFlowFromTemplate } from '../projectMigration';

describe('In-Browser Ledger Simulator', () => {
  it('executes Supply Chain CRUD, MSP guard enforcement, ownership transfer, history, and events', () => {
    const project = buildFlowFromTemplate(
      CHAINCODE_TEMPLATES.find((t) => t.id === 'supply-chain')
    );
    const callables = getCallableFunctions(project);
    const sim = new LedgerSimulator();

    const initFn = callables.find((c) => c.blockId === 'init');
    const createProductFn = callables.find(
      (c) => c.blockId === 'createAsset' && c.asset.name === 'Product'
    );
    const transferFn = callables.find((c) => c.blockId === 'transferAsset');
    const historyFn = callables.find((c) => c.blockId === 'getHistory');

    // 1. Seed initial products
    const initTx = sim.invoke(initFn, {});
    expect(initTx.status).toBe('SUCCESS');
    expect(Object.keys(sim.getSnapshot().worldState)).toHaveLength(3);

    // 2. Unauthorized MSP should be blocked by connected Check Org MSP guard
    const deniedTx = sim.invoke(
      createProductFn,
      { id: 'prod99', sku: 'SKU-99', owner: 'Factory', status: 'CREATED', temperature: '4.5' },
      { mspId: 'UnauthorizedMSP', clientId: 'x509::CN=eve', attributes: {} }
    );
    expect(deniedTx.status).toBe('ERROR');
    expect(deniedTx.error).toMatch(/authorized/i);

    // 3. Authorized MSP succeeds AND triggers connected Emit Event post-hook
    const okTx = sim.invoke(
      createProductFn,
      { id: 'prod99', sku: 'SKU-99', owner: 'Factory', status: 'CREATED', temperature: '4.5' },
      { mspId: 'ManufacturerMSP', clientId: 'x509::CN=maker', attributes: {} }
    );
    expect(okTx.status).toBe('SUCCESS');
    expect(okTx.events).toHaveLength(1);
    expect(okTx.events[0].name).toBe('ProductLifecycleEvent');

    // 4. Transfer ownership & inspect audit history
    const trTx = sim.invoke(transferFn, { id: 'prod99', newOwner: 'DistributorCo' });
    expect(trTx.status).toBe('SUCCESS');
    expect(trTx.result.previousOwner).toBe('Factory');
    expect(trTx.result.newOwner).toBe('DistributorCo');

    const histTx = sim.invoke(historyFn, { id: 'prod99' });
    expect(histTx.status).toBe('SUCCESS');
    expect(histTx.result).toHaveLength(2);
    expect(histTx.result[0].value.owner).toBe('Factory');
    expect(histTx.result[1].value.owner).toBe('DistributorCo');
  });

  it('enforces ABAC attribute checks and Private Data Collections in Healthcare EHR template', () => {
    const project = buildFlowFromTemplate(
      CHAINCODE_TEMPLATES.find((t) => t.id === 'healthcare-pdc')
    );
    const callables = getCallableFunctions(project);
    const sim = new LedgerSimulator();

    const storeFn = callables.find((c) => c.blockId === 'putPrivateData');
    const readFn = callables.find((c) => c.blockId === 'getPrivateData' && !c.props.hashOnly);
    const hashFn = callables.find((c) => c.blockId === 'getPrivateData' && c.props.hashOnly);

    const recordPayload = JSON.stringify({
      id: 'pat1',
      patientName: 'Jane Doe',
      diagnosis: 'Healthy',
      doctorId: 'dr_01',
      consentGranted: true,
    });

    // Non-doctor rejected by ABAC guard
    const rejected = sim.invoke(
      storeFn,
      { patient_record: recordPayload },
      { mspId: 'HospitalMSP', clientId: 'x509::CN=intern', attributes: { role: 'intern' } }
    );
    expect(rejected.status).toBe('ERROR');

    // Certified doctor succeeds
    const stored = sim.invoke(
      storeFn,
      { patient_record: recordPayload },
      { mspId: 'HospitalMSP', clientId: 'x509::CN=dr1', attributes: { role: 'doctor' } }
    );
    expect(stored.status).toBe('SUCCESS');
    expect(stored.events).toHaveLength(1);

    const read = sim.invoke(
      readFn,
      { id: 'pat1' },
      { mspId: 'HospitalMSP', clientId: 'x509::CN=dr1', attributes: { role: 'doctor' } }
    );
    expect(read.status).toBe('SUCCESS');
    expect(read.result.patientName).toBe('Jane Doe');

    const hash = sim.invoke(hashFn, { id: 'pat1' });
    expect(hash.status).toBe('SUCCESS');
    expect(typeof hash.result).toBe('string');
    expect(hash.result.length).toBeGreaterThan(16);
  });
});
