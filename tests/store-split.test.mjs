/* تقسيم store.js (الخطوة 1): واجهة Store العامة ثابتة، والتسميات وملخصات التدقيق في وحدات مستقلة */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as storeMod from '../js/store.js';
import { STATUS_VERB, ITEM_KIND_AR, ITEM_KIND_TABLE, TABLE_KIND_AR } from '../js/labels.js';
import { STATUS_LABEL } from '../js/lifecycle-model.js';
import * as S from '../js/audit-summary.js';

/* لقطة أسماء دوال Store قبل التقسيم */
const BEFORE = ["_applyOps","_arr","_maybePropose","_project","_reapply","_row","_stamp","_tableOf","actAddEntityToFormation","actAddMember","actCreate","actRemove","actRemoveEntityFromFormation","actRemoveMember","actReorder","actUpdate","allCouncils","allItems","allOrgs","applyRemote","applySetupOps","applyStructure","archive","archived","archivedConcepts","assertOnline","assertWrite","assignableUsers","attachAuth","boot","brandFootprint","brandOrigin","brandPlansEnabled","brands","brandsEnabled","brandsOfOrg","canEditItem","canFinance","canWrite","canWriteItem","changeOrderState","changeOrdersEnabled","changeOrdersOf","childrenOf","conceptArchiveEnabled","conceptById","conceptsInPortfolio","conceptsOfPortfolio","conceptsUnassigned","constructor","convertItemKind","councilKinds","councilOfNode","councils","councilsEnabled","councilsOfOrg","createFlatWork","createOrg","currentCouncil","decisions","decisionsEnabled","deleteRisk","diffFromBaseline","effectivePortfolioId","emit","ensureProductBrand","entitiesOfFormation","entityLinks","exportSnapshot","finLink","finSnapshot","financeEnabled","financeIndex","financeOf","flat","flatAvailable","flushEmit","formationsForConcept","getFinance","hierarchy","idx","importSnapshot","inScope","incomingItemsOfPortfolio","initiativesOfConcept","invalidate","isPmOf","isProposer","itemMembers","life","lifecycleEnabled","loadCmp","loadItemMembers","loadPlanData","loadPlanSignals","loadPlans","logAudit","manualPhasesOf","markLocalWrite","memberLinks","membersOfFormation","mergeCouncils","myUserId","myWorks","offlineReason","online","orgById","orgId","orgOf","orgOfItem","orgs","orgsEnabled","ownersEnabled","pause","pendingWrites","phasesOfProject","planDataOf","planOf","planPhasesOf","portfolioById","portfolioKinds","productBrand","productsOfConcept","productsOfFormation","projectsOfConcept","purgeExpired","purgeTrash","recordChangeDecision","recordDecision","reload","restoreArchived","restoreTrash","resume","retentionDays","retentionOf","risksEnabled","risksOf","ruyaEnabled","ruyaParallel","ruyaStatus","ruyaSync","s","saveFinance","saveKind","saveRisk","scopeFor","setActionDone","setCouncil","setFinanceLink","setFlat","setItemMember","setOrgCreator","setProductBrand","setRetention","setStatus","startRealtime","statusOf","subscribe","taskCreate","taskPriorityEnabled","taskRemove","taskStartEnabled","taskUpdate","tasks","tasksEnabled","trash","trashEnabled","trashNote","trashNoteFor","undoStructure","withBatch"];

test('Store public API unchanged (method names snapshot)', () => {
  assert.deepEqual(Object.getOwnPropertyNames(storeMod.Store.prototype).sort(), BEFORE);
  assert.deepEqual(Object.keys(storeMod).sort(), ['DEFAULT_COUNCIL', 'Store', 'TEMPLATE']);
});

test('labels moved out of store.js', () => {
  assert.equal(STATUS_VERB.archived, 'أرشفة');
  assert.equal(ITEM_KIND_AR.initiative, 'مبادرة');
  assert.equal(ITEM_KIND_TABLE.project, 'projects');
  const src = readFileSync(new URL('../js/store.js', import.meta.url), 'utf8');
  assert.ok(!src.includes("archived: 'أرشفة'"));
  assert.ok(!src.includes("product:'منتج'"));
  assert.ok(!src.includes("products:'منتج'"));
  assert.equal(TABLE_KIND_AR.initiatives, 'مبادرة');
});

test('audit summaries match previous text', () => {
  assert.equal(S.statusSummary('archived', ['أ'], 1), `أرشفة «أ» (${STATUS_LABEL.archived})`);
  assert.equal(S.statusSummary('paused', [], 3), `إيقاف 3 عناصر (${STATUS_LABEL.paused})`);
  assert.equal(S.convertSummary('س', 'product', 'project'), 'تحويل «س»: منتج ← مشروع');
  assert.equal(S.reorderSummary(2), 'إعادة ترتيب (2)');
  assert.equal(S.flatPortfolioSummary(true), 'تفعيل تسطيح المحافظ');
  assert.equal(S.trashRestoreSummary('ب', 1), 'استعادة «ب» من المحذوفات');
  assert.equal(S.trashRestoreSummary('ب', 3), 'استعادة «ب» من المحذوفات مع 2 حُذفت معه');
  assert.equal(S.trashPurgeSummary(['ج']), 'حذف «ج» نهائياً');
  assert.equal(S.trashPurgeSummary(['ج', 'د']), 'حذف 2 عناصر من المحذوفات نهائياً');
  assert.equal(S.autoPurgeSummary(4, 30), 'حذف نهائي تلقائي لـ 4 من المحذوفات بعد 30 يوماً');
  assert.equal(S.retentionSummary(60), 'مدة الاحتفاظ بالمحذوفات: 60 يوماً');
  assert.match(S.mergeSummary('أ', 'ب', 2), /^دمج «أ» في «ب» \(نُقل /);
});
