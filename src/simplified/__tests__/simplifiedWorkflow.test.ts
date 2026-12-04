import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createAiBridgeApp } from '../../../server.ts';
import { createDefaultAiState } from '../../ai/data/defaultAiState';
import {
  AiProvider,
  AiProviderGenerateRequest,
  AiProviderGenerateResponse,
} from '../../ai/providers/aiProvider';
import { GeminiFreeTierProvider } from '../../ai/providers/geminiProvider';
import { MockAiProvider } from '../../ai/providers/mockAiProvider';
import {
  ZERO_COST_MODE,
  validateModelForZeroCost,
  validateProviderForZeroCost,
} from '../../ai/zeroCostConfig';
import { createDefaultContentState } from '../../content/data/defaultContentState';
import {
  AFF_1_EDITORIAL_RULES,
  WRITER_PERSONA_SPECS,
} from '../../content/data/writerPersonas';
import { createDefaultManagementState } from '../../management/data/defaultManagementState';
import { createDefaultOrganizationState } from '../../organization/data/defaultOrganization';
import {
  getCentralDirector,
  getDisplayEmployeeId,
  reconcileOrganizationHierarchy,
} from '../../organization/logic/organizationService';
import { createDefaultResearchState } from '../../research/data/defaultResearchState';
import { PublicShopeeInspectResponse } from '../../research/logic/productDiscovery';
import { createWallWithOpeningsGeometry } from '../../scene/utils/geometry';
import { CHARACTER_PROFILES } from '../../simulation/data/characters';
import { OfficeSimulationEngine } from '../../simulation/engine/simulationEngine';
import { computeOfficePath } from '../../simulation/navigation/officeNav';
import { createDefaultWorkflowState } from '../../workflow/data/defaultWorkflow';
import {
  attemptPublishTask,
  reconcileWorkflowConsistency,
} from '../../workflow/logic/workflowService';
import { SIMPLIFIED_WORKFLOW_ENABLED } from '../featureFlag';
import {
  assertSimplifiedExclusiveExecution,
  createSimplifiedAffiliateTask,
  decideWriterReportOwnerOnly,
  retryFailedWriterInSimplifiedTask,
  selectProductOwnerOnly,
} from '../logic/directorOrchestrator';
import { validateManualShopeeUrlStrict } from '../logic/simplifiedDiscovery';
import {
  SIMPLIFIED_WORKFLOW_DB_NAME,
  SIMPLIFIED_WORKFLOW_STORAGE_KEY,
  createDefaultSimplifiedWorkflowState,
} from '../storage/simplifiedStorage';

function buildFixture() {
  const rawOrg = createDefaultOrganizationState();
  const org = reconcileOrganizationHierarchy(rawOrg);
  const ai = createDefaultAiState();
  const legacyWf = createDefaultWorkflowState();
  const legacyResearch = createDefaultResearchState();
  const legacyContent = createDefaultContentState();
  const legacyManagement = createDefaultManagementState();
  const simplified = createDefaultSimplifiedWorkflowState();

  return {
    org,
    ai,
    legacyWf,
    legacyResearch,
    legacyContent,
    legacyManagement,
    simplified,
    ownerId: org.owner.id,
    directorId: 'elena',
    researcherId: 'rina',
    researchManagerId: 'arjun',
    contentManagerId: 'sora',
  };
}

class SingleWriterFailProvider implements AiProvider {
  public readonly id = 'mock_local' as const;
  public readonly label = 'Mock Single-Writer Failure Injector';
  private readonly delegate = new MockAiProvider();
  private readonly failingWriterId: string;

  constructor(failingWriterId: string) {
    this.failingWriterId = failingWriterId;
  }

  public checkConnection(config: Parameters<AiProvider['checkConnection']>[0]) {
    return this.delegate.checkConnection(config);
  }

  public async generate(
    request: AiProviderGenerateRequest,
  ): Promise<AiProviderGenerateResponse> {
    if (request.employeeId === this.failingWriterId) {
      return {
        ok: false,
        text: '',
        durationMs: 12,
        tokenUsage: { promptTokens: 0, outputTokens: 0, totalTokens: 0 },
        errorCode: 'TIMEOUT',
        errorMessage: `Simulated timeout for ${this.failingWriterId}`,
      };
    }
    return this.delegate.generate(request);
  }
}

class IsolationInspectingProvider implements AiProvider {
  public readonly id = 'mock_local' as const;
  public readonly label = 'Isolation Inspecting Mock Provider';
  private readonly delegate = new MockAiProvider();
  public promptsByEmployee = new Map<string, string[]>();

  public checkConnection(config: Parameters<AiProvider['checkConnection']>[0]) {
    return this.delegate.checkConnection(config);
  }

  public async generate(
    request: AiProviderGenerateRequest,
  ): Promise<AiProviderGenerateResponse> {
    const empId = request.employeeId ?? 'unknown';
    const list = this.promptsByEmployee.get(empId) ?? [];
    list.push(`${request.systemInstruction}\n${request.prompt}`);
    this.promptsByEmployee.set(empId, list);
    return this.delegate.generate(request);
  }
}

async function inspectUrlThroughTestServer(
  baseUrl: string,
  url: string,
): Promise<{ status: number; payload: PublicShopeeInspectResponse & { message: string } }> {
  const res = await fetch(`${baseUrl}/api/research/inspect-public-url`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  const payload = (await res.json()) as PublicShopeeInspectResponse & { message: string };
  return { status: res.status, payload };
}

async function runSimplifiedWorkflowTests() {
  let passed = 0;

  async function test(name: string, fn: () => Promise<void> | void) {
    try {
      await fn();
      passed += 1;
      console.log(`PASS [${passed}]: ${name}`);
    } catch (err) {
      console.error(`FAIL: ${name}`);
      throw err;
    }
  }

  const personaSnapshotBefore = JSON.stringify(WRITER_PERSONA_SPECS);
  const aff1RulesSnapshotBefore = JSON.stringify(AFF_1_EDITORIAL_RULES);

  // Spin up local Express bridge server for backend URL validation + AI Bridge tests
  const bridge = createAiBridgeApp({ apiKeyProvider: () => '' });
  const testServer = http.createServer(bridge.app);
  await new Promise<void>((resolve) => testServer.listen(0, '127.0.0.1', () => resolve()));
  const serverPort = (testServer.address() as { port: number }).port;
  const serverBaseUrl = `http://127.0.0.1:${serverPort}`;

  const offlineShopeeInspectStub = async (url: string): Promise<PublicShopeeInspectResponse> => ({
    ok: true,
    available: false,
    canonicalUrl: url,
    checkedAt: Date.now(),
    message:
      'Shopee membatasi pengambilan halaman publik otomatis (HTTP 403 / anti-bot). Data metrik komersial tidak dikarang.',
  });

  const publicMetaAvailableStub = async (url: string): Promise<PublicShopeeInspectResponse> => ({
    ok: true,
    available: true,
    canonicalUrl: url,
    shopId: '887766',
    itemId: '445566',
    publicTitle: 'Air Purifier Mini HEPA Meja Kerja Resmi',
    publicDescription: 'Penjernih udara meja low-watt untuk kamar dan meja kerja.',
    checkedAt: Date.now(),
    message: 'Metadata publik ringan berhasil dibaca tanpa bypass autentikasi.',
  });

  try {
    // 1. New Task Card tampil dengan opsi Affiliate Shopee
    await test('1. New Task Card displays Affiliate Shopee option and HUD mounts it cleanly', () => {
      assert.equal(SIMPLIFIED_WORKFLOW_ENABLED, true);
      const newTaskCardSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/components/simplified/NewTaskCard.tsx'),
        'utf8',
      );
      const hudSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/components/OfficeHUD.tsx'),
        'utf8',
      );
      const zonesSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/scene/components/OfficeZones.tsx'),
        'utf8',
      );
      const appSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/App.tsx'),
        'utf8',
      );
      assert.match(newTaskCardSrc, /New Task/);
      assert.match(newTaskCardSrc, /Affiliate Shopee/);
      assert.match(hudSrc, /<NewTaskCard/);
      assert.match(zonesSrc, /<ReceptionCounter[\s\S]*onClick=\{onOpenNewTask\}/);
      assert.match(appSrc, /onOpenNewTask=\{handleOpenNewTask\}/);
    });

    // 2. Klik Affiliate Shopee menampilkan opsi Auto dan Manual
    await test('2. Clicking Affiliate Shopee presents explicit Auto and Manual method options', () => {
      const newTaskCardSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/components/simplified/NewTaskCard.tsx'),
        'utf8',
      );
      assert.match(newTaskCardSrc, /shopee_mode/);
      assert.match(newTaskCardSrc, />Auto</);
      assert.match(newTaskCardSrc, />Manual</);
    });

    // 3. Task tidak berjalan sebelum Auto atau Manual dipilih
    await test('3. Selecting Affiliate Shopee only switches picker step without auto-executing any task', () => {
      const newTaskCardSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/components/simplified/NewTaskCard.tsx'),
        'utf8',
      );
      // Verify the Affiliate Shopee button sets step='shopee_mode' and does NOT invoke onCreateAutoAffiliateTask
      const affiliateBtnBlock = newTaskCardSrc.match(/Affiliate Shopee[\s\S]{0,400}/)?.[0] ?? '';
      assert.match(newTaskCardSrc, /onClick=\{\(\) => setStep\('shopee_mode'\)\}/);
      assert.equal(affiliateBtnBlock.includes('onCreateAutoAffiliateTask'), false);
    });

    // 4. Memilih Manual menampilkan input Shopee Product URL
    await test('4. Choosing Manual opens Shopee Product URL form with Submit and validation feedback', () => {
      const newTaskCardSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/components/simplified/NewTaskCard.tsx'),
        'utf8',
      );
      assert.match(newTaskCardSrc, /manual_form/);
      assert.match(newTaskCardSrc, /Shopee Product URL/);
      assert.match(newTaskCardSrc, /type="url"/);
      assert.match(newTaskCardSrc, />Submit</);
    });

    // 5. Klik Auto membuat Simplified Task dan Research Session baru
    await test('5. Auto mode creates new Simplified Task (researchMode: auto) & unique Research Session', async () => {
      const fx = buildFixture();
      const res = await createSimplifiedAffiliateTask({
        simplifiedState: fx.simplified,
        orgState: fx.org,
        aiState: fx.ai,
        actorId: fx.ownerId,
        provider: new MockAiProvider(),
        researchMode: 'auto',
        legacyWorkflowTaskIds: fx.legacyWf.tasks.map((t) => t.taskId),
      });
      assert.equal(res.ok, true);
      assert.equal(res.task?.researchMode, 'auto');
      assert.ok(res.task?.simplifiedTaskId);
      assert.ok(res.task?.relatedResearchSessionId);
      assert.ok(res.task?.researchReportId);
      assert.equal(res.researchReport?.researchMode, 'auto');
    });

    // 6. Mode Auto dapat menghasilkan lebih dari 2 produk jika hasil riset menemukan lebih banyak
    await test('6. Auto mode yields more than 2 products when discovery finds 5 valid products', async () => {
      const fx = buildFixture();
      const res = await createSimplifiedAffiliateTask({
        simplifiedState: fx.simplified,
        orgState: fx.org,
        aiState: fx.ai,
        actorId: fx.ownerId,
        provider: new MockAiProvider(),
        researchMode: 'auto',
        discoveryBatch: [
          { productUrl: 'https://shopee.co.id/Produk-Satu-i.101.201', name: 'Produk Satu', category: 'Dapur' },
          { productUrl: 'https://shopee.co.id/Produk-Dua-i.101.202', name: 'Produk Dua', category: 'Dapur' },
          { productUrl: 'https://shopee.co.id/Produk-Tiga-i.101.203', name: 'Produk Tiga', category: 'Rumah' },
          { productUrl: 'https://shopee.co.id/Produk-Empat-i.101.204', name: 'Produk Empat', category: 'Tech' },
          { productUrl: 'https://shopee.co.id/Produk-Lima-i.101.205', name: 'Produk Lima', category: 'Travel' },
        ],
      });
      assert.equal(res.ok, true);
      assert.equal(res.researchReport?.analyzedProductCount, 5);
      assert.equal(res.researchReport?.recommendations.length, 5);
    });

    // 7. Jumlah hasil sesuai dengan temuan nyata, tidak hardcoded 2
    await test('7. Auto result count dynamically matches discovery count (3 vs 7 products, never hardcoded 2)', async () => {
      const fx = buildFixture();
      const threeRes = await createSimplifiedAffiliateTask({
        simplifiedState: fx.simplified,
        orgState: fx.org,
        aiState: fx.ai,
        actorId: fx.ownerId,
        provider: new MockAiProvider(),
        researchMode: 'auto',
        discoveryBatch: [
          { productUrl: 'https://shopee.co.id/Item-A-i.201.301', name: 'Item A', category: 'Edukasi' },
          { productUrl: 'https://shopee.co.id/Item-B-i.201.302', name: 'Item B', category: 'Edukasi' },
          { productUrl: 'https://shopee.co.id/Item-C-i.201.303', name: 'Item C', category: 'Edukasi' },
        ],
      });
      assert.equal(threeRes.researchReport?.recommendations.length, 3);

      const sevenRes = await createSimplifiedAffiliateTask({
        simplifiedState: threeRes.simplifiedState,
        orgState: fx.org,
        aiState: fx.ai,
        actorId: fx.ownerId,
        provider: new MockAiProvider(),
        researchMode: 'auto',
        discoveryBatch: Array.from({ length: 7 }, (_, i) => ({
          productUrl: `https://shopee.co.id/Kandidat-Dinamis-${i + 1}-i.300.${400 + i}`,
          name: `Kandidat Dinamis ${i + 1}`,
          category: 'Rumah Tangga',
        })),
      });
      assert.equal(sevenRes.researchReport?.recommendations.length, 7);
    });

    // 8. Target tidak tercapai -> tampilkan jumlah aktual dan penjelasan kekurangan target, bukan produk palsu
    await test('8. Target shortfall displays actual count and honest shortfall explanation without fake padding', async () => {
      const fx = buildFixture();
      const res = await createSimplifiedAffiliateTask({
        simplifiedState: fx.simplified,
        orgState: fx.org,
        aiState: fx.ai,
        actorId: fx.ownerId,
        provider: new MockAiProvider(),
        researchMode: 'auto',
        targetOverrides: { discoveryTarget: 20, deepAnalysisTarget: 10 },
        discoveryBatch: [
          { productUrl: 'https://shopee.co.id/Real-Found-1-i.501.601', name: 'Real Found 1', category: 'Dapur' },
          { productUrl: 'https://shopee.co.id/Real-Found-2-i.501.602', name: 'Real Found 2', category: 'Dapur' },
          { productUrl: 'https://shopee.co.id/Real-Found-3-i.501.603', name: 'Real Found 3', category: 'Dapur' },
        ],
      });
      assert.equal(res.ok, true);
      assert.equal(res.researchReport?.analyzedProductCount, 3);
      assert.equal(res.researchReport?.recommendations.length, 3);
      assert.match(res.researchReport?.shortfallExplanation ?? '', /3.*dianalisis/i);
      assert.match(res.researchReport?.shortfallExplanation ?? '', /Tidak ada produk palsu/i);
    });

    // 9. Deduplikasi yang benar: produk berbeda tetap lolos meski nama mirip / kategori sama
    await test('9. Proper deduplication preserves distinct products sharing similar names and same category', async () => {
      const fx = buildFixture();
      const res = await createSimplifiedAffiliateTask({
        simplifiedState: fx.simplified,
        orgState: fx.org,
        aiState: fx.ai,
        actorId: fx.ownerId,
        provider: new MockAiProvider(),
        researchMode: 'auto',
        discoveryBatch: [
          {
            productUrl: 'https://shopee.co.id/Botol-Minum-Stainless-500ml-i.777.1001',
            name: 'Botol Minum Stainless Vacuum 500ml',
            category: 'Perlengkapan Rumah & Dapur',
          },
          {
            productUrl: 'https://shopee.co.id/Botol-Minum-Stainless-750ml-i.777.1002',
            name: 'Botol Minum Stainless Vacuum 750ml',
            category: 'Perlengkapan Rumah & Dapur',
          },
        ],
      });
      assert.equal(res.ok, true);
      assert.equal(res.researchReport?.recommendations.length, 2);
    });

    // 10. Deduplikasi produk identik -> URL atau canonical key sama tidak masuk dua kali
    await test('10. Exact duplicate canonicalKey or URL is rejected from entering twice in the same report', async () => {
      const fx = buildFixture();
      const res = await createSimplifiedAffiliateTask({
        simplifiedState: fx.simplified,
        orgState: fx.org,
        aiState: fx.ai,
        actorId: fx.ownerId,
        provider: new MockAiProvider(),
        researchMode: 'auto',
        discoveryBatch: [
          {
            productUrl: 'https://shopee.co.id/Stand-Tablet-Meja-Lipat-i.909.8001?sp_atk=abc',
            name: 'Stand Tablet Meja Lipat',
            category: 'Komputer',
          },
          {
            productUrl: 'https://shopee.co.id/product/909/8001',
            name: 'Stand Tablet Meja Lipat Duplikat Canonical',
            category: 'Komputer',
          },
        ],
      });
      assert.equal(res.ok, true);
      assert.equal(res.researchReport?.recommendations.length, 1);
    });

    // 11. Task Auto kedua tidak mengulang hasil lama
    await test('11. Second Auto task creates new Session ID, new Report ID, and does not repeat Task 1 products', async () => {
      const fx = buildFixture();
      const first = await createSimplifiedAffiliateTask({
        simplifiedState: fx.simplified,
        orgState: fx.org,
        aiState: fx.ai,
        actorId: fx.ownerId,
        provider: new MockAiProvider(),
        researchMode: 'auto',
      });
      assert.equal(first.ok, true);

      const second = await createSimplifiedAffiliateTask({
        simplifiedState: first.simplifiedState,
        orgState: fx.org,
        aiState: first.aiState,
        actorId: fx.ownerId,
        provider: new MockAiProvider(),
        researchMode: 'auto',
      });
      assert.equal(second.ok, true);
      assert.notEqual(second.task?.simplifiedTaskId, first.task?.simplifiedTaskId);
      assert.notEqual(
        second.task?.relatedResearchSessionId,
        first.task?.relatedResearchSessionId,
      );
      assert.notEqual(second.researchReport?.id, first.researchReport?.id);

      const firstUrls = new Set(first.researchReport!.recommendations.map((r) => r.shopeeUrl));
      const secondUrls = second.researchReport!.recommendations.map((r) => r.shopeeUrl);
      assert.equal(secondUrls.some((u) => firstUrls.has(u)), false);
    });

    // 12. Manual menerima URL produk Shopee valid
    await test('12. Manual mode validator accepts valid Shopee product URLs (shopee.co.id, shopee.com, shp.ee)', async () => {
      const validUrls = [
        'https://shopee.co.id/Lampu-Tidur-Sensor-LED-i.123456.789012',
        'https://www.shopee.com/product/123456/789012',
        'https://shp.ee/abc123xyz',
      ];
      for (const u of validUrls) {
        const localCheck = validateManualShopeeUrlStrict(u);
        assert.equal(localCheck.valid, true, `Expected local valid for ${u}`);
      }
      // Verify backend endpoint accepts valid product URL format too
      const serverCheck = await inspectUrlThroughTestServer(
        serverBaseUrl,
        'https://shopee.co.id/Lampu-Tidur-Sensor-LED-i.123456.789012',
      );
      assert.equal(serverCheck.status, 200);
      assert.equal(serverCheck.payload.ok, true);
    });

    // 13. Manual menolak URL kosong atau malformed
    await test('13. Manual mode rejects empty or malformed URLs cleanly on both client and server', async () => {
      const fx = buildFixture();
      for (const bad of ['', '   ', 'not-a-valid-url-at-all', 'http://[broken']) {
        const res = await createSimplifiedAffiliateTask({
          simplifiedState: fx.simplified,
          orgState: fx.org,
          aiState: fx.ai,
          actorId: fx.ownerId,
          provider: new MockAiProvider(),
          researchMode: 'manual',
          manualUrl: bad,
        });
        assert.equal(res.ok, false);
        assert.equal(res.simplifiedState.tasks.length, 0);
      }
      const srv = await inspectUrlThroughTestServer(serverBaseUrl, '   ');
      assert.equal(srv.status, 400);
      assert.equal(srv.payload.ok, false);
    });

    // 14. Manual menolak non-Shopee domain
    await test('14. Manual mode rejects non-Shopee domains on both client and server', async () => {
      const fx = buildFixture();
      const nonShopee = 'https://tokopedia.com/item-123';
      const res = await createSimplifiedAffiliateTask({
        simplifiedState: fx.simplified,
        orgState: fx.org,
        aiState: fx.ai,
        actorId: fx.ownerId,
        provider: new MockAiProvider(),
        researchMode: 'manual',
        manualUrl: nonShopee,
      });
      assert.equal(res.ok, false);
      assert.match(res.error ?? '', /Shopee/i);

      const srv = await inspectUrlThroughTestServer(serverBaseUrl, 'https://evil.example.com/product-i.1.2');
      assert.equal(srv.status, 400);
      assert.equal(srv.payload.ok, false);
    });

    // 15. Manual menolak non-product URL / SSRF / private host
    await test('15. Manual mode rejects non-product Shopee URLs, credentials, localhost, and private IP SSRF vectors', async () => {
      const badUrls = [
        'https://shopee.co.id/',
        'https://shopee.co.id/search?keyword=botol',
        'https://shopee.co.id/cart',
        'https://user:pass@shopee.co.id/Produk-i.123.456',
        'http://127.0.0.1:3000/api/ai/status',
        'http://169.254.169.254/latest/meta-data',
        'http://localhost/admin',
      ];
      for (const u of badUrls) {
        const localCheck = validateManualShopeeUrlStrict(u);
        assert.equal(localCheck.valid, false, `Local check must reject ${u}`);
        const srvCheck = await inspectUrlThroughTestServer(serverBaseUrl, u);
        assert.equal(srvCheck.status, 400, `Server check must return 400 for ${u}`);
      }
    });

    // 16. Mode Manual membuat Simplified Task, menyimpan URL Owner, menugaskan Elena -> Rina
    await test('16. Manual mode creates Simplified Task (researchMode: manual), stores Owner URL, Elena assigns Rina', async () => {
      const fx = buildFixture();
      const manualUrl = 'https://shopee.co.id/Air-Purifier-Mini-HEPA-Meja-i.887766.445566';
      const res = await createSimplifiedAffiliateTask({
        simplifiedState: fx.simplified,
        orgState: fx.org,
        aiState: fx.ai,
        actorId: fx.ownerId,
        provider: new MockAiProvider(),
        researchMode: 'manual',
        manualUrl,
        inspectUrlFn: publicMetaAvailableStub,
      });
      assert.equal(res.ok, true);
      assert.equal(res.task?.researchMode, 'manual');
      assert.equal(res.task?.directorId, 'elena');
      assert.equal(res.task?.researcherId, 'rina');
      assert.equal(res.task?.sourceData.manualUrl, manualUrl);
      assert.equal(res.task?.sourceData.originLabel, 'Owner Provided URL');
    });

    // 17. Mode Manual membuat laporan riset produk manual yang tampil di Whiteboard dengan provenance jelas
    await test('17. Manual mode generates Research Report with clear Owner Provided / Public Source / AI Inference provenance', async () => {
      const fx = buildFixture();
      const manualUrl = 'https://shopee.co.id/Air-Purifier-Mini-HEPA-Meja-i.887766.445566';
      const res = await createSimplifiedAffiliateTask({
        simplifiedState: fx.simplified,
        orgState: fx.org,
        aiState: fx.ai,
        actorId: fx.ownerId,
        provider: new MockAiProvider(),
        researchMode: 'manual',
        manualUrl,
        inspectUrlFn: publicMetaAvailableStub,
      });
      assert.equal(res.ok, true);
      const item = res.researchReport!.recommendations[0];
      assert.equal(res.researchReport?.researchMode, 'manual');
      assert.equal(item.provenanceBreakdown.urlSource, 'Owner Provided');
      assert.equal(item.provenanceBreakdown.titleSource, 'Public Source');
      assert.equal(item.shopeeUrl, manualUrl);
      assert.ok(item.productAnalysisSummary.length > 10);
      assert.ok(typeof item.suitabilityScore === 'number');
    });

    // 18. Mode Manual jujur jika halaman Shopee membatasi akses publik
    await test('18. Manual mode reports honest public limitation note when Shopee restricts page access without fake numbers', async () => {
      const fx = buildFixture();
      const manualUrl = 'https://shopee.co.id/Diffuser-Ultrasonic-Kayu-i.991122.334455';
      const res = await createSimplifiedAffiliateTask({
        simplifiedState: fx.simplified,
        orgState: fx.org,
        aiState: fx.ai,
        actorId: fx.ownerId,
        provider: new MockAiProvider(),
        researchMode: 'manual',
        manualUrl,
        inspectUrlFn: offlineShopeeInspectStub,
      });
      assert.equal(res.ok, true);
      assert.equal(res.researchReport?.publicInspectionAvailable, false);
      assert.match(res.researchReport?.publicLimitationNote ?? '', /Shopee membatasi/i);
      const item = res.researchReport!.recommendations[0];
      assert.equal(item.priceLabel, 'Tidak Tersedia');
      assert.equal(item.commissionLabel, 'Tidak Tersedia');
      assert.equal(item.salesVolumeLabel, 'Tidak Tersedia');
      assert.equal(item.ratingLabel, 'Tidak Tersedia');
      assert.ok(item.missingDataFields.includes('Harga'));
      assert.match(item.publicLimitationNote ?? '', /Shopee membatasi/i);
    });

    // 19. Mode Manual dapat dilanjutkan dengan klik Pilih Produk -> Elena -> Sora -> Brief -> 3 Writer
    await test('19. Manual mode product selection triggers Elena -> Sora -> Brief -> Nadya, Bima, Tari parallel writing', async () => {
      const fx = buildFixture();
      const manualUrl = 'https://shopee.co.id/Diffuser-Ultrasonic-Kayu-i.991122.334455';
      const created = await createSimplifiedAffiliateTask({
        simplifiedState: fx.simplified,
        orgState: fx.org,
        aiState: fx.ai,
        actorId: fx.ownerId,
        provider: new MockAiProvider(),
        researchMode: 'manual',
        manualUrl,
        inspectUrlFn: publicMetaAvailableStub,
      });
      const pickedId = created.researchReport!.recommendations[0].productId;
      const selected = await selectProductOwnerOnly({
        simplifiedState: created.simplifiedState,
        orgState: fx.org,
        aiState: created.aiState,
        actorId: fx.ownerId,
        simplifiedTaskId: created.task!.simplifiedTaskId,
        productId: pickedId,
        providerForWriter: () => new MockAiProvider(),
      });
      assert.equal(selected.ok, true);
      assert.equal(selected.writingReport?.researchMode, 'manual');
      assert.equal(selected.writingReport?.writerEntries.length, 3);
      assert.equal(
        selected.writingReport?.writerEntries.every(
          (w) => w.status === 'Selesai' && w.shopeeUrlUsed === manualUrl && w.threadsPosts.length >= 5,
        ),
        true,
      );
    });

    // 20. Hanya Owner dapat memilih produk
    await test('20. Only Owner can select product across Auto and Manual research reports', async () => {
      const fx = buildFixture();
      const autoRes = await createSimplifiedAffiliateTask({
        simplifiedState: fx.simplified,
        orgState: fx.org,
        aiState: fx.ai,
        actorId: fx.ownerId,
        provider: new MockAiProvider(),
        researchMode: 'auto',
      });
      const sel = await selectProductOwnerOnly({
        simplifiedState: autoRes.simplifiedState,
        orgState: fx.org,
        aiState: autoRes.aiState,
        actorId: fx.ownerId,
        simplifiedTaskId: autoRes.task!.simplifiedTaskId,
        productId: autoRes.researchReport!.recommendations[0].productId,
        providerForWriter: () => new MockAiProvider(),
      });
      assert.equal(sel.ok, true);
      assert.equal(sel.task?.ownerDecisions.some((d) => d.actorId === fx.ownerId), true);
    });

    // 21. Non-Owner tidak dapat memilih produk
    await test('21. Non-Owner actors (Elena, Rina, Sora, Writer) are strictly blocked from selecting product', async () => {
      const fx = buildFixture();
      const autoRes = await createSimplifiedAffiliateTask({
        simplifiedState: fx.simplified,
        orgState: fx.org,
        aiState: fx.ai,
        actorId: fx.ownerId,
        provider: new MockAiProvider(),
        researchMode: 'auto',
      });
      const prodId = autoRes.researchReport!.recommendations[0].productId;
      for (const nonOwner of ['elena', 'rina', 'sora', 'writer_1']) {
        const res = await selectProductOwnerOnly({
          simplifiedState: autoRes.simplifiedState,
          orgState: fx.org,
          aiState: fx.ai,
          actorId: nonOwner,
          simplifiedTaskId: autoRes.task!.simplifiedTaskId,
          productId: prodId,
          providerForWriter: () => new MockAiProvider(),
        });
        assert.equal(res.ok, false);
        assert.match(res.error ?? '', /Owner/i);
      }
    });

    // 22. Nadya, Bima, Tari menulis secara paralel dan independen
    await test('22. Nadya, Bima, and Tari execute in parallel with independent peer-isolated prompts', async () => {
      const fx = buildFixture();
      const inspector = new IsolationInspectingProvider();
      const created = await createSimplifiedAffiliateTask({
        simplifiedState: fx.simplified,
        orgState: fx.org,
        aiState: fx.ai,
        actorId: fx.ownerId,
        provider: new MockAiProvider(),
        researchMode: 'auto',
      });
      const selected = await selectProductOwnerOnly({
        simplifiedState: created.simplifiedState,
        orgState: fx.org,
        aiState: created.aiState,
        actorId: fx.ownerId,
        simplifiedTaskId: created.task!.simplifiedTaskId,
        productId: created.researchReport!.recommendations[0].productId,
        providerForWriter: () => inspector,
      });
      const w1 = inspector.promptsByEmployee.get('writer_1') ?? [];
      const w2 = inspector.promptsByEmployee.get('writer_2') ?? [];
      const w3 = inspector.promptsByEmployee.get('writer_3') ?? [];
      assert.ok(w1.length >= 1 && w2.length >= 1 && w3.length >= 1);
      const texts = selected.writingReport!.writerEntries.map((e) => e.threadsPosts.join(' '));
      assert.notEqual(texts[0], texts[1]);
      assert.notEqual(texts[1], texts[2]);
      assert.equal(w2[0].includes(texts[0].slice(0, 40)), false);
    });

    // 23. Personality, prompt, dan aturan tidak berubah
    await test('23. Writer personalities, prompts, expertise, and AFF_1_EDITORIAL_RULES remain locked & unchanged', () => {
      assert.equal(JSON.stringify(WRITER_PERSONA_SPECS), personaSnapshotBefore);
      assert.equal(JSON.stringify(AFF_1_EDITORIAL_RULES), aff1RulesSnapshotBefore);
    });

    // 24. Tidak ada metrik palsu -> Tidak Tersedia
    await test('24. Unverified price, commission, sales, rating, and reviews always appear as Tidak Tersedia', async () => {
      const fx = buildFixture();
      const res = await createSimplifiedAffiliateTask({
        simplifiedState: fx.simplified,
        orgState: fx.org,
        aiState: fx.ai,
        actorId: fx.ownerId,
        provider: new MockAiProvider(),
        researchMode: 'auto',
      });
      for (const rec of res.researchReport!.recommendations) {
        assert.equal(rec.priceLabel, 'Tidak Tersedia');
        assert.equal(rec.commissionLabel, 'Tidak Tersedia');
        assert.equal(rec.salesVolumeLabel, 'Tidak Tersedia');
        assert.equal(rec.ratingLabel, 'Tidak Tersedia');
        assert.equal(rec.reviewCountLabel, 'Tidak Tersedia');
      }
    });

    // 25. Partial writer failure & single-writer retry
    await test('25. Partial writer failure preserves peer drafts and supports targeted single-writer retry', async () => {
      const fx = buildFixture();
      const created = await createSimplifiedAffiliateTask({
        simplifiedState: fx.simplified,
        orgState: fx.org,
        aiState: fx.ai,
        actorId: fx.ownerId,
        provider: new MockAiProvider(),
        researchMode: 'auto',
      });
      const partial = await selectProductOwnerOnly({
        simplifiedState: created.simplifiedState,
        orgState: fx.org,
        aiState: created.aiState,
        actorId: fx.ownerId,
        simplifiedTaskId: created.task!.simplifiedTaskId,
        productId: created.researchReport!.recommendations[0].productId,
        providerForWriter: () => new SingleWriterFailProvider('writer_2'),
      });
      assert.equal(partial.writingReport?.overallStatus, 'Sebagian Gagal');
      const nadyaBefore = partial.writingReport!.writerEntries.find((w) => w.writerId === 'writer_1');
      assert.equal(nadyaBefore?.status, 'Selesai');

      const retried = await retryFailedWriterInSimplifiedTask({
        simplifiedState: partial.simplifiedState,
        orgState: fx.org,
        aiState: partial.aiState,
        actorId: fx.ownerId,
        simplifiedTaskId: partial.task!.simplifiedTaskId,
        writerId: 'writer_2',
        providerForWriter: () => new MockAiProvider(),
      });
      assert.equal(retried.ok, true);
      const nadyaAfter = retried.writingReport!.writerEntries.find((w) => w.writerId === 'writer_1');
      const bimaAfter = retried.writingReport!.writerEntries.find((w) => w.writerId === 'writer_2');
      assert.equal(nadyaAfter?.draftId, nadyaBefore?.draftId);
      assert.equal(bimaAfter?.status, 'Selesai');
    });

    // 26. Owner approval wajib pada Writing Report; non-Owner ditolak
    await test('26. Owner approval strictly enforced on Writing Reports (non-Owner blocked)', async () => {
      const fx = buildFixture();
      const created = await createSimplifiedAffiliateTask({
        simplifiedState: fx.simplified,
        orgState: fx.org,
        aiState: fx.ai,
        actorId: fx.ownerId,
        provider: new MockAiProvider(),
        researchMode: 'auto',
      });
      const selected = await selectProductOwnerOnly({
        simplifiedState: created.simplifiedState,
        orgState: fx.org,
        aiState: created.aiState,
        actorId: fx.ownerId,
        simplifiedTaskId: created.task!.simplifiedTaskId,
        productId: created.researchReport!.recommendations[0].productId,
        providerForWriter: () => new MockAiProvider(),
      });
      const nonOwnerRes = await decideWriterReportOwnerOnly({
        simplifiedState: selected.simplifiedState,
        orgState: fx.org,
        aiState: selected.aiState,
        actorId: 'elena',
        simplifiedTaskId: selected.task!.simplifiedTaskId,
        writerId: 'writer_1',
        decision: 'Approved',
      });
      assert.equal(nonOwnerRes.ok, false);

      const ownerRes = await decideWriterReportOwnerOnly({
        simplifiedState: selected.simplifiedState,
        orgState: fx.org,
        aiState: selected.aiState,
        actorId: fx.ownerId,
        simplifiedTaskId: selected.task!.simplifiedTaskId,
        writerId: 'writer_1',
        decision: 'Approved',
      });
      assert.equal(ownerRes.ok, true);
      assert.equal(ownerRes.task?.currentStage, 'Completed');
    });

    // 27. Filter Whiteboard (All, Auto, Manual, Research Reports, Writing Reports) & metadata lengkap
    await test('27. Whiteboard UI exposes All/Auto/Manual/Research Reports/Writing Reports filters and Task/Session/Report IDs', () => {
      const wbSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/components/simplified/WhiteboardReportModal.tsx'),
        'utf8',
      );
      assert.match(wbSrc, /All \(/);
      assert.match(wbSrc, /Auto \(/);
      assert.match(wbSrc, /Manual \(/);
      assert.match(wbSrc, /Research Reports/);
      assert.match(wbSrc, /Writing Reports/);
      assert.match(wbSrc, /Task ID:/);
      assert.match(wbSrc, /Session ID:/);
      assert.match(wbSrc, /Report ID:/);
      assert.match(wbSrc, /focusedTaskId/);
    });

    // 28. Mock AI tetap ditandai jelas
    await test('28. Mock AI research & writing results explicitly carry MOCK / SIMULATED labeling', async () => {
      const fx = buildFixture();
      const created = await createSimplifiedAffiliateTask({
        simplifiedState: fx.simplified,
        orgState: fx.org,
        aiState: fx.ai,
        actorId: fx.ownerId,
        provider: new MockAiProvider(),
        researchMode: 'auto',
      });
      assert.equal(created.researchReport?.isMockSimulated, true);
      assert.match(created.researchReport?.researchSummary ?? '', /MOCK \/ SIMULATED/);
      const selected = await selectProductOwnerOnly({
        simplifiedState: created.simplifiedState,
        orgState: fx.org,
        aiState: created.aiState,
        actorId: fx.ownerId,
        simplifiedTaskId: created.task!.simplifiedTaskId,
        productId: created.researchReport!.recommendations[0].productId,
        providerForWriter: () => new MockAiProvider(),
      });
      assert.equal(selected.writingReport?.writerEntries.every((w) => w.isMockSimulated), true);
    });

    // 29. Legacy Workflow tidak berubah dan data lama tetap aman
    await test('29. Legacy Phase 3.1-3.6 states and storage namespace remain completely untouched', async () => {
      const fx = buildFixture();
      const wfBefore = JSON.stringify(fx.legacyWf);
      const resBefore = JSON.stringify(fx.legacyResearch);
      const cntBefore = JSON.stringify(fx.legacyContent);
      const mgmtBefore = JSON.stringify(fx.legacyManagement);

      const autoCreated = await createSimplifiedAffiliateTask({
        simplifiedState: fx.simplified,
        orgState: fx.org,
        aiState: fx.ai,
        actorId: fx.ownerId,
        provider: new MockAiProvider(),
        researchMode: 'auto',
      });
      const manualCreated = await createSimplifiedAffiliateTask({
        simplifiedState: autoCreated.simplifiedState,
        orgState: fx.org,
        aiState: autoCreated.aiState,
        actorId: fx.ownerId,
        provider: new MockAiProvider(),
        researchMode: 'manual',
        manualUrl: 'https://shopee.co.id/Test-Manual-Legacy-Guard-i.1111.2222',
        inspectUrlFn: offlineShopeeInspectStub,
      });
      assert.equal(manualCreated.ok, true);
      assert.equal(JSON.stringify(fx.legacyWf), wfBefore);
      assert.equal(JSON.stringify(fx.legacyResearch), resBefore);
      assert.equal(JSON.stringify(fx.legacyContent), cntBefore);
      assert.equal(JSON.stringify(fx.legacyManagement), mgmtBefore);
      assert.equal(SIMPLIFIED_WORKFLOW_DB_NAME, 'virtual_office_simplified_workflow_v1');
      assert.equal(SIMPLIFIED_WORKFLOW_STORAGE_KEY, 'virtual_office_simplified_workflow_v1');
    });

    // 30. Tidak ada eksekusi ganda antara Legacy dan Simplified
    await test('30. Exclusive execution guard prevents duplicate execution across Legacy and Simplified', () => {
      const fx = buildFixture();
      assert.equal(
        assertSimplifiedExclusiveExecution(
          fx.simplified,
          fx.legacyWf.tasks.map((t) => t.taskId),
        ).ok,
        true,
      );
      const duplicateTaskId = fx.legacyWf.tasks[0]?.taskId ?? 'task_dup_1';
      const collidingSimplified = {
        ...fx.simplified,
        tasks: [
          {
            simplifiedTaskId: duplicateTaskId,
            taskType: 'affiliate_shopee' as const,
            researchMode: 'auto' as const,
            executionMode: 'simplified' as const,
            title: 'Dup',
            directorId: 'elena',
            directorName: 'Eteng Wowi',
            researcherId: 'rina',
            contentManagerId: 'sora',
            currentStage: 'Processing Research' as const,
            statusNote: '',
            errorDetail: null,
            sourceData: { mode: 'auto' as const, originLabel: 'Auto Discovery' },
            relatedResearchSessionId: null,
            researchReportId: null,
            selectedProductId: null,
            relatedContentProjectId: null,
            writerDraftIds: [],
            reportIds: [],
            ownerDecisions: [],
            createdAt: Date.now(),
            updatedAt: Date.now(),
          },
        ],
      };
      assert.equal(
        assertSimplifiedExclusiveExecution(collidingSimplified, [duplicateTaskId]).ok,
        false,
      );
    });

    // 31. ZERO_COST_MODE tetap aktif
    await test('31. ZERO_COST_MODE stays enabled and paid/OpenAI providers/models remain blocked', () => {
      assert.equal(ZERO_COST_MODE, true);
      assert.equal(validateProviderForZeroCost('openai').ok, false);
      assert.equal(validateProviderForZeroCost('anthropic').ok, false);
      assert.equal(validateProviderForZeroCost('groq').ok, false);
      assert.equal(validateModelForZeroCost('gpt-4o').ok, false);
      assert.equal(validateModelForZeroCost('gemini-3.1-flash-lite').ok, true);
    });

    // 32. Seluruh AI online tetap melalui Express AI Bridge
    await test('32. All online AI requests route strictly through Express AI Bridge (/api/ai/generate)', async () => {
      const bridgeProvider = new GeminiFreeTierProvider(serverBaseUrl);
      const fx = buildFixture();
      const created = await createSimplifiedAffiliateTask({
        simplifiedState: fx.simplified,
        orgState: fx.org,
        aiState: fx.ai,
        actorId: fx.ownerId,
        provider: bridgeProvider,
        researchMode: 'auto',
        useAi: true,
      });
      assert.equal(created.ok, true);
      assert.ok(created.researchReport);
      assert.ok(created.aiState.usage.totalRequests >= 1);
    });

    // 33. Tidak ada auto-publishing pada Auto maupun Manual
    await test('33. Auto-publish remains strictly blocked across both Auto and Manual tasks', async () => {
      const fx = buildFixture();
      const manualCreated = await createSimplifiedAffiliateTask({
        simplifiedState: fx.simplified,
        orgState: fx.org,
        aiState: fx.ai,
        actorId: fx.ownerId,
        provider: new MockAiProvider(),
        researchMode: 'manual',
        manualUrl: 'https://shopee.co.id/Organizer-Kabel-Meja-Anti-Kusut-i.7070.8080',
        inspectUrlFn: publicMetaAvailableStub,
      });
      const selected = await selectProductOwnerOnly({
        simplifiedState: manualCreated.simplifiedState,
        orgState: fx.org,
        aiState: manualCreated.aiState,
        actorId: fx.ownerId,
        simplifiedTaskId: manualCreated.task!.simplifiedTaskId,
        productId: manualCreated.researchReport!.recommendations[0].productId,
        providerForWriter: () => new MockAiProvider(),
      });
      const approved = await decideWriterReportOwnerOnly({
        simplifiedState: selected.simplifiedState,
        orgState: fx.org,
        aiState: selected.aiState,
        actorId: fx.ownerId,
        simplifiedTaskId: selected.task!.simplifiedTaskId,
        writerId: 'writer_1',
        decision: 'Approved',
      });
      assert.equal(approved.writingReport?.autoPublishBlocked, true);
      assert.equal(approved.writingReport?.readyForManualPublish, true);

      const sandboxTask = approved.simplifiedState.sandboxWorkflow.tasks[0];
      if (sandboxTask) {
        const blocked = attemptPublishTask(
          approved.simplifiedState.sandboxWorkflow,
          fx.org,
          'elena',
          sandboxTask.taskId,
        );
        assert.equal(blocked.ok, false);
      }
    });

    // 34. Regression Task 1: Orthogonal 3D wall extrusion bounds & A* pathfinding integrity
    await test('34. 3D wall geometry stays strictly orthogonal with exact bounds and A* navigation still works across zones', () => {
      const northWallGeo = createWallWithOpeningsGeometry(37.64, 4.7, 0.64, [
        { centerX: -12.75, centerY: 2.38, width: 3.1, height: 2.36 },
        { centerX: 0, centerY: 2.38, width: 4.5, height: 2.36 },
      ]);
      northWallGeo.computeBoundingBox();
      const box = northWallGeo.boundingBox!;
      assert.ok(Math.abs(box.min.y - 0) < 1e-4, `Wall base must sit flush at Y=0, got ${box.min.y}`);
      assert.ok(Math.abs(box.max.y - 4.7) < 1e-4, `Wall top must be exactly Y=4.7, got ${box.max.y}`);
      assert.ok(Math.abs(box.min.z + 0.32) < 1e-4 && Math.abs(box.max.z - 0.32) < 1e-4, 'Wall Z thickness must stay symmetric & upright');
      assert.ok(Math.abs(box.min.x + 18.82) < 1e-4 && Math.abs(box.max.x - 18.82) < 1e-4, 'Wall X length must stay symmetric');

      const pathToContent = computeOfficePath([-2.7, 0, 9.2], [16.5, 0, 4.5]);
      const pathToDirector = computeOfficePath([-2.7, 0, 9.2], [-10.0, 0, -5.5]);
      assert.ok(pathToContent.length >= 2, 'A* navigation from Reception to Content Production must resolve');
      assert.ok(pathToDirector.length >= 2, 'A* navigation from Reception to Director Suite must resolve');
    });

    // 35. Regression Task 2: CEO identity updated to Eteng Wowi while preserving primary key, traits, appearance & historical links
    await test('35. CEO name and Employee ID are Eteng Wowi with preserved role, skills, personality, instructions, 3D outfit, and legacy migration', () => {
      const org = reconcileOrganizationHierarchy(createDefaultOrganizationState());
      const directors = org.employees.filter((e) => e.roleTier === 'central_director');
      assert.equal(directors.length, 1, 'Exactly one Central Director must exist');

      const ceo = getCentralDirector(org)!;
      assert.equal(ceo.id, 'elena', 'Internal machine primary key must remain elena');
      assert.equal(ceo.name, 'Eteng Wowi');
      assert.equal(getDisplayEmployeeId(ceo), 'Eteng Wowi');
      assert.equal(ceo.title, 'Direktur Pusat');
      assert.equal(ceo.personality, 'diligent');
      assert.equal(ceo.supervisorId, 'owner_primary');
      assert.equal(ceo.homeDeskSlotId, 'director_desk');
      assert.equal(ceo.outfit.label, 'Terracotta Blazer');
      assert.equal(ceo.appearance.hairStyle, 'bob');
      assert.deepEqual(ceo.skills, [
        'Company Governance',
        'Cross-Division Planning',
        'Executive Reporting',
        'Quality Gatekeeping',
      ]);
      assert.match(ceo.workInstructions, /sole Central Director/i);

      const simProfile = CHARACTER_PROFILES.find((p) => p.id === 'elena')!;
      assert.equal(simProfile.name, 'Eteng Wowi');
      assert.equal(simProfile.employeeId, 'Eteng Wowi');

      const simEngine = new OfficeSimulationEngine(org);
      const ceoSnapshot = simEngine.getSnapshots().find((s) => s.id === 'elena')!;
      assert.equal(ceoSnapshot.name, 'Eteng Wowi');
      assert.equal(ceoSnapshot.employeeId, 'Eteng Wowi');

      // Legacy persisted Elena Vance state migrates cleanly to Eteng Wowi without losing keys
      const legacyOrg = createDefaultOrganizationState();
      legacyOrg.employees = legacyOrg.employees.map((e) =>
        e.id === 'elena' ? { ...e, name: 'Elena Vance', employeeId: undefined } : e,
      );
      const migratedOrg = reconcileOrganizationHierarchy(legacyOrg);
      const migratedCeo = getCentralDirector(migratedOrg)!;
      assert.equal(migratedCeo.id, 'elena');
      assert.equal(migratedCeo.name, 'Eteng Wowi');
      assert.equal(getDisplayEmployeeId(migratedCeo), 'Eteng Wowi');

      const legacyWf = createDefaultWorkflowState();
      legacyWf.tasks[0].reviewNotes = 'Reviewed by Central Director Elena Vance — escalated to Owner.';
      legacyWf.tasks[0].statusHistory[0].actorName = 'Elena Vance';
      legacyWf.approvals[0].requestedByName = 'Elena Vance';
      legacyWf.activityLogs[0].actorName = 'Elena Vance';
      legacyWf.activityLogs[0].summary = 'Elena Vance created "Product Concept: Cozy Desk Planner Kit"';
      const migratedWf = reconcileWorkflowConsistency(legacyWf);
      assert.equal(migratedWf.tasks[0].statusHistory[0].actorId, 'elena');
      assert.equal(migratedWf.tasks[0].statusHistory[0].actorName, 'Eteng Wowi');
      assert.match(migratedWf.tasks[0].reviewNotes, /Eteng Wowi/);
      assert.equal(migratedWf.approvals[0].requestedBy, 'elena');
      assert.equal(migratedWf.approvals[0].requestedByName, 'Eteng Wowi');
      const migratedLog = migratedWf.activityLogs.find((l) => l.id === 'log_01')!;
      assert.equal(migratedLog.actorId, 'elena');
      assert.equal(migratedLog.actorName, 'Eteng Wowi');
      assert.match(migratedLog.summary, /Eteng Wowi/);
    });

    console.log(`\nALL ${passed}/35 SIMPLIFIED WORKFLOW & REFINEMENT TESTS PASSED.`);
  } finally {
    await new Promise<void>((resolve) => testServer.close(() => resolve()));
  }
}

void runSimplifiedWorkflowTests().catch((err) => {
  console.error('Simplified Workflow test failure:', err);
  process.exit(1);
});
