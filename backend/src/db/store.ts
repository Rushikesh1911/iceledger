import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  ScanCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import {
  buildSeedRequests,
  buildSeedReservoir,
  buildSeedRuns,
  buildSeedVillages,
  SEED_RESERVOIR_ID,
  SEED_RUN_IDS,
} from './seed.js';
import type {
  AllocationRunRecord,
  ReservoirRecord,
  VillageRecord,
  WaterRequestRecord,
} from './types.js';

export interface IceLedgerRepository {
  readonly mode: 'memory' | 'dynamodb';
  getReservoir(reservoirId: string): Promise<ReservoirRecord | null>;
  listVillages(reservoirId: string): Promise<VillageRecord[]>;
  listRequests(reservoirId: string): Promise<WaterRequestRecord[]>;
  getRequestByVillage(reservoirId: string, villageId: string): Promise<WaterRequestRecord | null>;
  saveRequest(request: WaterRequestRecord): Promise<WaterRequestRecord>;
  saveRun(run: AllocationRunRecord): Promise<AllocationRunRecord>;
  listRuns(reservoirId: string): Promise<AllocationRunRecord[]>;
  getRun(runId: string): Promise<AllocationRunRecord | null>;
  approveRun(runId: string, approvedBy?: string): Promise<AllocationRunRecord | null>;
  clearExtraRuns(reservoirId: string): Promise<{ removed: number; kept: AllocationRunRecord[] }>;
  resetDemoSeed(): Promise<{
    reservoir: ReservoirRecord;
    villages: VillageRecord[];
    requests: WaterRequestRecord[];
    runs: AllocationRunRecord[];
  }>;
  ensureSeeded(): Promise<void>;
}

/**
 * In-memory repository for zero-AWS local development and unit tests.
 */
export class MemoryRepository implements IceLedgerRepository {
  readonly mode = 'memory' as const;
  private reservoirs = new Map<string, ReservoirRecord>();
  private villages = new Map<string, VillageRecord>();
  private requests = new Map<string, WaterRequestRecord>();
  private runs = new Map<string, AllocationRunRecord>();

  constructor(autoSeed = true) {
    if (autoSeed) {
      this.applySeedSync();
    }
  }

  private applySeedSync() {
    // Only reset the seeded demo reservoir (leaves any hypothetical other reservoir untouched)
    const reservoir = buildSeedReservoir();
    this.reservoirs.set(SEED_RESERVOIR_ID, reservoir);

    for (const [k, v] of this.villages.entries()) {
      if (v.reservoirId === SEED_RESERVOIR_ID) this.villages.delete(k);
    }
    const villages = buildSeedVillages();
    for (const v of villages) {
      this.villages.set(`${v.reservoirId}#${v.id}`, v);
    }

    for (const [k, r] of this.requests.entries()) {
      if (r.reservoirId === SEED_RESERVOIR_ID) this.requests.delete(k);
    }
    const requests = buildSeedRequests();
    for (const r of requests) {
      this.requests.set(`${r.reservoirId}#${r.villageId}`, r);
    }

    for (const [k, run] of this.runs.entries()) {
      if (run.reservoirId === SEED_RESERVOIR_ID) this.runs.delete(k);
    }
    const runs = buildSeedRuns(requests);
    for (const run of runs) {
      this.runs.set(run.id, run);
    }

    return { reservoir, villages, requests, runs };
  }

  async ensureSeeded(): Promise<void> {
    if (!this.reservoirs.has(SEED_RESERVOIR_ID)) {
      this.applySeedSync();
    }
  }

  async getReservoir(reservoirId: string): Promise<ReservoirRecord | null> {
    const r = this.reservoirs.get(reservoirId);
    return r ? { ...r } : null;
  }

  async listVillages(reservoirId: string): Promise<VillageRecord[]> {
    return [...this.villages.values()]
      .filter((v) => v.reservoirId === reservoirId)
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((v) => ({ ...v }));
  }

  async listRequests(reservoirId: string): Promise<WaterRequestRecord[]> {
    return [...this.requests.values()]
      .filter((r) => r.reservoirId === reservoirId)
      .sort((a, b) => a.villageId.localeCompare(b.villageId))
      .map((r) => ({ ...r }));
  }

  async getRequestByVillage(
    reservoirId: string,
    villageId: string
  ): Promise<WaterRequestRecord | null> {
    const r = this.requests.get(`${reservoirId}#${villageId}`);
    return r ? { ...r } : null;
  }

  async saveRequest(request: WaterRequestRecord): Promise<WaterRequestRecord> {
    const copy = { ...request };
    this.requests.set(`${request.reservoirId}#${request.villageId}`, copy);
    // Keep village crop/area metadata aligned
    const vKey = `${request.reservoirId}#${request.villageId}`;
    const existingVillage = this.villages.get(vKey);
    if (existingVillage) {
      this.villages.set(vKey, {
        ...existingVillage,
        crop: request.crop,
        areaHa: request.areaHa,
      });
    }
    return { ...copy };
  }

  async saveRun(run: AllocationRunRecord): Promise<AllocationRunRecord> {
    const copy = structuredClone(run);
    this.runs.set(run.id, copy);
    return structuredClone(copy);
  }

  async listRuns(reservoirId: string): Promise<AllocationRunRecord[]> {
    return [...this.runs.values()]
      .filter((r) => r.reservoirId === reservoirId)
      .sort((a, b) => (b.approvedAt ?? b.timestamp).localeCompare(a.approvedAt ?? a.timestamp))
      .map((r) => structuredClone(r));
  }

  async getRun(runId: string): Promise<AllocationRunRecord | null> {
    const r = this.runs.get(runId);
    return r ? structuredClone(r) : null;
  }

  async approveRun(runId: string, approvedBy?: string): Promise<AllocationRunRecord | null> {
    const existing = this.runs.get(runId);
    if (!existing) return null;
    const updated: AllocationRunRecord = {
      ...existing,
      approvalStatus: 'approved',
      approvedAt: new Date().toISOString(),
      approvedBy: approvedBy ?? 'Water Committee (Demo)',
    };
    this.runs.set(runId, updated);
    return structuredClone(updated);
  }

  async clearExtraRuns(reservoirId: string): Promise<{ removed: number; kept: AllocationRunRecord[] }> {
    const keepSet = new Set(SEED_RUN_IDS);
    let removed = 0;
    for (const [id, run] of this.runs.entries()) {
      if (run.reservoirId === reservoirId && !keepSet.has(id)) {
        this.runs.delete(id);
        removed += 1;
      }
    }
    if (SEED_RUN_IDS.some((id) => !this.runs.has(id))) {
      const seedRuns = buildSeedRuns(buildSeedRequests());
      for (const r of seedRuns) {
        if (!this.runs.has(r.id)) this.runs.set(r.id, r);
      }
    }
    return { removed, kept: await this.listRuns(reservoirId) };
  }

  async resetDemoSeed() {
    return this.applySeedSync();
  }
}

interface DynamoTableConfig {
  reservoirsTable: string;
  villagesTable: string;
  requestsTable: string;
  runsTable: string;
  region?: string;
  endpoint?: string;
}

/**
 * AWS DynamoDB repository (on-demand tables defined in backend/infra/template.yaml).
 */
export class DynamoRepository implements IceLedgerRepository {
  readonly mode = 'dynamodb' as const;
  private doc: DynamoDBDocumentClient;
  private tables: DynamoTableConfig;

  constructor(config: DynamoTableConfig) {
    this.tables = config;
    const client = new DynamoDBClient({
      region: config.region ?? process.env.AWS_REGION ?? 'ap-south-1',
      ...(config.endpoint ? { endpoint: config.endpoint } : {}),
    });
    this.doc = DynamoDBDocumentClient.from(client, {
      marshallOptions: { removeUndefinedValues: true },
    });
  }

  async ensureSeeded(): Promise<void> {
    const existing = await this.getReservoir(SEED_RESERVOIR_ID);
    if (!existing) {
      await this.resetDemoSeed();
    }
  }

  async getReservoir(reservoirId: string): Promise<ReservoirRecord | null> {
    const res = await this.doc.send(
      new GetCommand({
        TableName: this.tables.reservoirsTable,
        Key: { id: reservoirId },
      })
    );
    return (res.Item as ReservoirRecord | undefined) ?? null;
  }

  async listVillages(reservoirId: string): Promise<VillageRecord[]> {
    const res = await this.doc.send(
      new QueryCommand({
        TableName: this.tables.villagesTable,
        KeyConditionExpression: 'reservoirId = :rid',
        ExpressionAttributeValues: { ':rid': reservoirId },
      })
    );
    return ((res.Items as VillageRecord[] | undefined) ?? []).sort((a, b) =>
      a.id.localeCompare(b.id)
    );
  }

  async listRequests(reservoirId: string): Promise<WaterRequestRecord[]> {
    const res = await this.doc.send(
      new QueryCommand({
        TableName: this.tables.requestsTable,
        KeyConditionExpression: 'reservoirId = :rid',
        ExpressionAttributeValues: { ':rid': reservoirId },
      })
    );
    return ((res.Items as WaterRequestRecord[] | undefined) ?? []).sort((a, b) =>
      a.villageId.localeCompare(b.villageId)
    );
  }

  async getRequestByVillage(
    reservoirId: string,
    villageId: string
  ): Promise<WaterRequestRecord | null> {
    const res = await this.doc.send(
      new GetCommand({
        TableName: this.tables.requestsTable,
        Key: { reservoirId, villageId },
      })
    );
    return (res.Item as WaterRequestRecord | undefined) ?? null;
  }

  async saveRequest(request: WaterRequestRecord): Promise<WaterRequestRecord> {
    await this.doc.send(
      new PutCommand({
        TableName: this.tables.requestsTable,
        Item: request,
      })
    );
    await this.doc.send(
      new UpdateCommand({
        TableName: this.tables.villagesTable,
        Key: { reservoirId: request.reservoirId, id: request.villageId },
        UpdateExpression: 'SET crop = :crop, areaHa = :areaHa',
        ExpressionAttributeValues: {
          ':crop': request.crop,
          ':areaHa': request.areaHa,
        },
      })
    );
    return request;
  }

  async saveRun(run: AllocationRunRecord): Promise<AllocationRunRecord> {
    await this.doc.send(
      new PutCommand({
        TableName: this.tables.runsTable,
        Item: run,
      })
    );
    return run;
  }

  async listRuns(reservoirId: string): Promise<AllocationRunRecord[]> {
    const res = await this.doc.send(
      new ScanCommand({
        TableName: this.tables.runsTable,
        FilterExpression: 'reservoirId = :rid',
        ExpressionAttributeValues: { ':rid': reservoirId },
      })
    );
    return ((res.Items as AllocationRunRecord[] | undefined) ?? []).sort((a, b) =>
      (b.approvedAt ?? b.timestamp).localeCompare(a.approvedAt ?? a.timestamp)
    );
  }

  async getRun(runId: string): Promise<AllocationRunRecord | null> {
    const res = await this.doc.send(
      new GetCommand({
        TableName: this.tables.runsTable,
        Key: { id: runId },
      })
    );
    return (res.Item as AllocationRunRecord | undefined) ?? null;
  }

  async approveRun(runId: string, approvedBy?: string): Promise<AllocationRunRecord | null> {
    const existing = await this.getRun(runId);
    if (!existing) return null;
    const approvedAt = new Date().toISOString();
    const approver = approvedBy ?? 'Water Committee (Demo)';
    await this.doc.send(
      new UpdateCommand({
        TableName: this.tables.runsTable,
        Key: { id: runId },
        UpdateExpression:
          'SET approvalStatus = :status, approvedAt = :at, approvedBy = :by',
        ExpressionAttributeValues: {
          ':status': 'approved',
          ':at': approvedAt,
          ':by': approver,
        },
      })
    );
    return {
      ...existing,
      approvalStatus: 'approved',
      approvedAt,
      approvedBy: approver,
    };
  }

  async clearExtraRuns(reservoirId: string): Promise<{ removed: number; kept: AllocationRunRecord[] }> {
    const keepSet = new Set(SEED_RUN_IDS);
    const all = await this.listRuns(reservoirId);
    let removed = 0;
    for (const run of all) {
      if (!keepSet.has(run.id)) {
        await this.doc.send(
          new DeleteCommand({
            TableName: this.tables.runsTable,
            Key: { id: run.id },
          })
        );
        removed += 1;
      }
    }
    const afterIds = new Set(all.filter((r) => keepSet.has(r.id)).map((r) => r.id));
    if (SEED_RUN_IDS.some((id) => !afterIds.has(id))) {
      const seedRuns = buildSeedRuns(buildSeedRequests());
      for (const r of seedRuns) {
        if (!afterIds.has(r.id)) {
          await this.doc.send(
            new PutCommand({ TableName: this.tables.runsTable, Item: r })
          );
        }
      }
    }
    return { removed, kept: await this.listRuns(reservoirId) };
  }

  async resetDemoSeed() {
    const reservoir = buildSeedReservoir();
    const villages = buildSeedVillages();
    const requests = buildSeedRequests();
    const runs = buildSeedRuns(requests);

    // Only reset SEED_RESERVOIR_ID items
    await this.doc.send(
      new PutCommand({ TableName: this.tables.reservoirsTable, Item: reservoir })
    );

    const existingVillages = await this.listVillages(SEED_RESERVOIR_ID);
    for (const v of existingVillages) {
      await this.doc.send(
        new DeleteCommand({
          TableName: this.tables.villagesTable,
          Key: { reservoirId: SEED_RESERVOIR_ID, id: v.id },
        })
      );
    }
    for (const v of villages) {
      await this.doc.send(
        new PutCommand({ TableName: this.tables.villagesTable, Item: v })
      );
    }

    const existingRequests = await this.listRequests(SEED_RESERVOIR_ID);
    for (const r of existingRequests) {
      await this.doc.send(
        new DeleteCommand({
          TableName: this.tables.requestsTable,
          Key: { reservoirId: SEED_RESERVOIR_ID, villageId: r.villageId },
        })
      );
    }
    for (const r of requests) {
      await this.doc.send(
        new PutCommand({ TableName: this.tables.requestsTable, Item: r })
      );
    }

    const existingRuns = await this.listRuns(SEED_RESERVOIR_ID);
    for (const run of existingRuns) {
      await this.doc.send(
        new DeleteCommand({
          TableName: this.tables.runsTable,
          Key: { id: run.id },
        })
      );
    }
    for (const run of runs) {
      await this.doc.send(
        new PutCommand({ TableName: this.tables.runsTable, Item: run })
      );
    }

    return { reservoir, villages, requests, runs };
  }
}

let cachedRepo: IceLedgerRepository | null = null;

export function getRepository(): IceLedgerRepository {
  if (cachedRepo) return cachedRepo;
  const mode = process.env.STORAGE_MODE ?? (process.env.RESERVOIRS_TABLE ? 'dynamodb' : 'memory');
  if (mode === 'dynamodb') {
    cachedRepo = new DynamoRepository({
      reservoirsTable: process.env.RESERVOIRS_TABLE ?? 'iceledger-reservoirs',
      villagesTable: process.env.VILLAGES_TABLE ?? 'iceledger-villages',
      requestsTable: process.env.REQUESTS_TABLE ?? 'iceledger-requests',
      runsTable: process.env.RUNS_TABLE ?? 'iceledger-runs',
      region: process.env.AWS_REGION,
      endpoint: process.env.DYNAMODB_ENDPOINT || undefined,
    });
  } else {
    cachedRepo = new MemoryRepository(true);
  }
  return cachedRepo;
}
