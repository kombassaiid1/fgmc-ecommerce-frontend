"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Badge,
  Banner,
  BlockStack,
  Button,
  ButtonGroup,
  Card,
  InlineStack,
  Modal,
  Pagination,
  Text,
  TextField,
  useFrame,
  type IconSource,
} from '@shopify/polaris';
import {
  ArrowDownIcon,
  CashDollarIcon,
  CollectionIcon,
  ConnectIcon,
  ImportIcon,
  ProductIcon,
  RefreshIcon,
  StoreIcon,
} from '@shopify/polaris-icons';

import { ProductPreview, formatPrice } from './prestashop/product-preview';
import { ActionBar, EmptyState, ProductImage, Progress, SearchField, SectionHeader, Steps, Stock, type Step } from './prestashop/ui';
import styles from './prestashop/prestashop.module.css';
import { formatDuration, ImportTimer, type RunningImport } from './prestashop/import-timer';

type StepId = 'connection' | 'taxes' | 'categories' | 'brands' | 'products' | 'positions';

type Config = { configured: boolean; shopUrl: string; apiKeySet: boolean };
type RemoteProduct = { id: string; title: string; reference: string; priceHT: string; quantity: string; manufacturerId: string; categoryId: string; taxRulesGroupId: string; stockKnown: boolean; imageId: string };
type Preview = { id: string; title: string; shortDescription: string; description: string; reference: string; priceHT: string; slug: string; brand: string; categories: string[]; taxRulesGroupId: string; images: number; features: number; combinations: number; quantity: string; active: boolean; stockKnown: boolean; imageId: string; imageIds: string[]; taxRate: number | null; storeTitle: string | null };
type RemoteTax = { id: string; name: string; rate: number; active: boolean; imported: boolean };
type RemoteCategory = { id: string; name: string; parentName: string; depth: number; position: number | null; active: boolean; imported: boolean; storePosition: number | null };
type RemoteBrand = { id: string; name: string; active: boolean; imported: boolean };
type ImportCandidate = { id: string; title: string; reference: string; priceHT: string; quantity: string; active: boolean; duplicate: boolean; duplicateTitle: string | null; imageId: string };
const emptyConfig: Config = { configured: false, shopUrl: '', apiKeySet: false };

const PRODUCT_IMPORT_CONCURRENCY = 3;

export default function PrestashopConfigForm() {
  const { showToast, hideToast } = useFrame();
  const toastCounter = useRef(0);
  const [config, setConfig] = useState(emptyConfig);
  const [apiKey, setApiKey] = useState('');
  const [products, setProducts] = useState<RemoteProduct[]>([]);
  const [taxes, setTaxes] = useState<RemoteTax[]>([]);
  const [selectedTaxIds, setSelectedTaxIds] = useState<string[]>([]);
  const [brands, setBrands] = useState<RemoteBrand[]>([]);
  const [selectedBrandIds, setSelectedBrandIds] = useState<string[]>([]);
  const [catalogCandidates, setCatalogCandidates] = useState<ImportCandidate[]>([]);
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [catalogImportResults, setCatalogImportResults] = useState<Record<string, string>>({});
  const [catalogScanned, setCatalogScanned] = useState(0);
  const [catalogImportProgress, setCatalogImportProgress] = useState({ done: 0, total: 0 });
  const [importStartedAt, setImportStartedAt] = useState(0);
  const [runningImports, setRunningImports] = useState<RunningImport[]>([]);
  const [importDurations, setImportDurations] = useState<Record<string, number>>({});
  const [catalogFilter, setCatalogFilter] = useState<'all' | 'new' | 'duplicate' | 'offline'>('all');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogPage, setCatalogPage] = useState(0);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [searching, setSearching] = useState(false);
  const [loadingTaxes, setLoadingTaxes] = useState(false);
  const [importingTaxes, setImportingTaxes] = useState(false);
  const [categories, setCategories] = useState<RemoteCategory[]>([]);
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [loadingCategories, setLoadingCategories] = useState(false);
  const [importingCategories, setImportingCategories] = useState(false);
  const [syncingProductPositions, setSyncingProductPositions] = useState(false);
  const [productPositionProgress, setProductPositionProgress] = useState({ done: 0, total: 0 });
  const [categoryProgress, setCategoryProgress] = useState({ done: 0, total: 0 });
  const [loadingBrands, setLoadingBrands] = useState(false);
  const [importingBrands, setImportingBrands] = useState(false);
  const [scanningCatalog, setScanningCatalog] = useState(false);
  const [importingCatalog, setImportingCatalog] = useState(false);
  const [pendingImportIds, setPendingImportIds] = useState<string[]>([]);
  const [pendingExisting, setPendingExisting] = useState(0);
  const [showImportStatusDialog, setShowImportStatusDialog] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [step, setStep] = useState<StepId>('connection');
  const [productMode, setProductMode] = useState<'one' | 'catalog'>('catalog');
  const [taxSearch, setTaxSearch] = useState('');
  const [categorySearch, setCategorySearch] = useState('');
  const [brandSearch, setBrandSearch] = useState('');
  const stopRequested = useRef(false);
  const [stopping, setStopping] = useState(false);

  const notify = useCallback((content: string, isError = false) => {
    const id = `prestashop-${Date.now()}-${++toastCounter.current}`;
    showToast({
      id,
      content,
      error: isError,
      duration: 5000,
      onDismiss: () => hideToast({ id }),
    });
  }, [hideToast, showToast]);

  useEffect(() => {
    if (message) notify(message);
  }, [message, notify]);

  useEffect(() => {
    if (error) notify(error, true);
  }, [error, notify]);

  const reload = useCallback(async () => {
    const response = await fetch('/frontend-api/admin/prestashop-integration', { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'Chargement impossible.');
    setConfig({ ...emptyConfig, ...data });
    setApiKey('');
  }, []);

  useEffect(() => { reload().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Chargement impossible.')).finally(() => setLoading(false)); }, [reload]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(''); setMessage('');
    try {
      const response = await fetch('/frontend-api/admin/prestashop-integration', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ shopUrl: config.shopUrl, apiKey }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Enregistrement impossible.');
      await reload(); setMessage('Configuration enregistrée. La clé Webservice est chiffrée sur le serveur.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Enregistrement impossible.'); }
    finally { setSaving(false); }
  }

  async function testConnection() {
    setTesting(true); setError(''); setMessage('');
    try {
      const response = await fetch('/frontend-api/admin/prestashop-integration/test', { method: 'POST' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Connexion impossible.');
      setMessage(`Connexion réussie à ${data.shopUrl}.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Connexion impossible.'); }
    finally { setTesting(false); }
  }

  async function searchProducts(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSearching(true); setError(''); setMessage('');
    try {
      const response = await fetch(`/frontend-api/admin/prestashop-integration/products?search=${encodeURIComponent(search)}`, { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Recherche impossible.');
      setProducts(data);
      if (!data.length) setMessage('Aucun produit trouvé. Essayez sa référence ou une partie de son nom.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Recherche impossible.'); }
    finally { setSearching(false); }
  }

  async function loadTaxes() {
    setLoadingTaxes(true); setError(''); setMessage('');
    try {
      const response = await fetch('/frontend-api/admin/prestashop-integration/taxes', { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Chargement des taxes impossible.');
      const rows: RemoteTax[] = data;
      setTaxes(rows);
      setSelectedTaxIds(rows.filter((tax) => !tax.imported).map((tax) => tax.id));
      if (!rows.length) setMessage('Aucune taxe trouvée dans PrestaShop.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Chargement des taxes impossible.'); }
    finally { setLoadingTaxes(false); }
  }

  async function importSelectedTaxes() {
    setImportingTaxes(true); setError(''); setMessage('');
    try {
      const response = await fetch('/frontend-api/admin/prestashop-integration/taxes', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taxIds: selectedTaxIds }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Import des taxes impossible.');
      await loadTaxes();
      setMessage(`Import terminé : ${data.imported} taxe(s) ajoutée(s), ${data.skipped} déjà présente(s).`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Import des taxes impossible.'); }
    finally { setImportingTaxes(false); }
  }

  async function syncProductPositions() {
    setSyncingProductPositions(true); setError(''); setMessage('');
    setProductPositionProgress({ done: 0, total: 0 });
    let offset = 0;
    let updated = 0;
    try {
      for (;;) {
        const response = await fetch('/frontend-api/admin/prestashop-integration/products/sync-positions', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ offset, limit: 100 }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'Synchronisation des positions impossible.');
        offset += data.processed;
        updated += data.updated;
        setProductPositionProgress({ done: offset, total: data.total });
        if (!data.hasMore || data.processed === 0) break;
      }
      setMessage(`Positions synchronisées : ${updated} produit(s) mis à jour sur ${offset}.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Synchronisation des positions impossible.'); }
    finally { setSyncingProductPositions(false); }
  }

  async function loadCategories() {
    setLoadingCategories(true); setError(''); setMessage('');
    try {
      const response = await fetch('/frontend-api/admin/prestashop-integration/categories', { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Chargement des catégories impossible.');
      const rows: RemoteCategory[] = data;
      setCategories(rows);
      setSelectedCategoryIds(rows.map((category) => category.id));
      if (!rows.length) setMessage('Aucune catégorie trouvée dans PrestaShop.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Chargement des catégories impossible.'); }
    finally { setLoadingCategories(false); }
  }

  async function importSelectedCategories() {
    const ids = [...selectedCategoryIds];
    const chunkSize = 25;
    const totals = { created: 0, updated: 0, failed: 0, errors: [] as { name: string; message: string }[] };
    setImportingCategories(true); setError(''); setMessage('');
    setCategoryProgress({ done: 0, total: ids.length });
    try {
      for (let start = 0; start < ids.length; start += chunkSize) {
        const chunk = ids.slice(start, start + chunkSize);
        const response = await fetch('/frontend-api/admin/prestashop-integration/categories', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ categoryIds: chunk }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'Import des catégories impossible.');
        totals.created += data.created; totals.updated += data.updated; totals.failed += data.failed; totals.errors.push(...data.errors);
        setCategoryProgress({ done: Math.min(start + chunk.length, ids.length), total: ids.length });
      }
      setMessage(`Catégories importées : ${totals.created} créée(s), ${totals.updated} mise(s) à jour${totals.failed ? `, ${totals.failed} en erreur (${totals.errors.slice(0, 20).map((item) => `${item.name} : ${item.message}`).join(' ; ')})` : ''}.`);
      await loadCategories();
    } catch (cause) {
      setError(`${cause instanceof Error ? cause.message : 'Import des catégories impossible.'} (${totals.created + totals.updated} catégorie(s) importée(s) avant l'arrêt)`);
    }
    finally { setImportingCategories(false); }
  }

  async function loadBrands() {
    setLoadingBrands(true); setError(''); setMessage('');
    try {
      const response = await fetch('/frontend-api/admin/prestashop-integration/brands', { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Chargement des marques impossible.');
      const rows: RemoteBrand[] = data;
      setBrands(rows);
      setSelectedBrandIds(rows.filter((brand) => !brand.imported).map((brand) => brand.id));
      if (!rows.length) setMessage('Aucune marque trouvée dans PrestaShop.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Chargement des marques impossible.'); }
    finally { setLoadingBrands(false); }
  }

  async function importSelectedBrands() {
    setImportingBrands(true); setError(''); setMessage('');
    try {
      const response = await fetch('/frontend-api/admin/prestashop-integration/brands', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brandIds: selectedBrandIds }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Import des marques impossible.');
      await loadBrands();
      setMessage(`Import terminé : ${data.imported} marque(s) ajoutée(s), ${data.skipped} déjà présente(s), ${data.imagesImported} image(s) importée(s).`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Import des marques impossible.'); }
    finally { setImportingBrands(false); }
  }

  async function scanProductCatalog() {
    setScanningCatalog(true); setError(''); setMessage(''); setCatalogScanned(0);
    setCatalogCandidates([]); setSelectedProductIds([]); setCatalogImportResults({}); setImportDurations({});
    const collected: ImportCandidate[] = [];
    const pageSize = 100;
    const parallelPages = 4;
    let offset = 0;
    try {
      let hasMore = true;
      while (hasMore) {
        const offsets = Array.from({ length: parallelPages }, (_, index) => offset + index * pageSize);
        const pages = await Promise.all(offsets.map(async (pageOffset) => {
          const response = await fetch(`/frontend-api/admin/prestashop-integration/products/import-candidates?offset=${pageOffset}&limit=${pageSize}`, { cache: 'no-store' });
          const data = await response.json();
          if (!response.ok) throw new Error(data.message || `Chargement impossible à partir du produit ${pageOffset + 1}.`);
          return data as { items: ImportCandidate[]; hasMore: boolean };
        }));
        for (const page of pages) collected.push(...page.items);
        setCatalogCandidates([...collected]);
        setCatalogScanned(collected.length);
        hasMore = pages.every((page) => page.hasMore);
        offset += parallelPages * pageSize;
      }
      setSelectedProductIds(collected.filter((product) => !product.duplicate).map((product) => product.id));
      const duplicates = collected.filter((product) => product.duplicate).length;
      const offline = collected.filter((product) => !product.active).length;
      setMessage(`Analyse terminée : ${collected.length} produits, ${duplicates} déjà présents dans la boutique, ${offline} inactifs / non publiés sur PrestaShop.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Analyse du catalogue impossible.');
    } finally { setScanningCatalog(false); }
  }

  function requestProductImport(ids: string[], existing?: number) {
    if (!ids.length) return;
    const wanted = new Set(ids);
    setPendingExisting(existing ?? catalogCandidates.filter((product) => product.duplicate && wanted.has(product.id)).length);
    setPendingImportIds([...ids]);
    setShowImportStatusDialog(true);
  }

  async function importSelectedProducts(status: 'PUBLIC' | 'DRAFT' | 'KEEP', productIds = selectedProductIds) {
    const ids = [...productIds];
    if (!ids.length) return;
    setShowImportStatusDialog(false);
    setImportingCatalog(true); setError(''); setMessage(''); setCatalogImportProgress({ done: 0, total: ids.length });
    const results = { ...catalogImportResults };
    // Importing again starts from a clean line.
    for (const id of ids) delete results[id];
    setCatalogImportResults({ ...results });
    const durations = { ...importDurations };
    for (const id of ids) delete durations[id];
    setImportDurations({ ...durations });
    const titles = new Map([...products, ...catalogCandidates].map((product) => [product.id, product.title]));
    const running = new Map<string, RunningImport>();
    const startedAt = Date.now();
    let spent = 0;
    setImportStartedAt(startedAt); setRunningImports([]);
    let imported = 0;
    let failed = 0;
    let finished = 0;
    let nextIndex = 0;
    stopRequested.current = false;
    setStopping(false);
    // Three products at a time: each one waits mostly on PrestaShop, so they overlap well. The server creates the
    // shared brands, categories and attributes one product at a time, so parallel imports cannot duplicate them.
    const worker = async () => {
      while (nextIndex < ids.length && !stopRequested.current) {
        const id = ids[nextIndex++];
        const productStartedAt = Date.now();
        running.set(id, { id, title: titles.get(id) || `Produit ${id}`, startedAt: productStartedAt });
        setRunningImports([...running.values()]);
        try {
          const response = await fetch(`/frontend-api/admin/prestashop-integration/products/${encodeURIComponent(id)}/import`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }),
          });
          const data = await response.json();
          if (!response.ok) throw new Error(data.message || 'Import impossible.');
          results[id] = 'Importé';
          imported++;
        } catch (cause) {
          results[id] = cause instanceof Error ? `Échec : ${cause.message}` : 'Échec de l’import';
          failed++;
        }
        finished++;
        durations[id] = Date.now() - productStartedAt;
        spent += durations[id];
        running.delete(id);
        setRunningImports([...running.values()]);
        setImportDurations({ ...durations });
        setCatalogImportResults({ ...results });
        setCatalogImportProgress({ done: finished, total: ids.length });
      }
    };
    try {
      await Promise.all(Array.from({ length: Math.min(PRODUCT_IMPORT_CONCURRENCY, ids.length) }, worker));
      setCatalogImportResults({ ...results });
      // What is done leaves the selection; what failed or was not reached stays, ready to retry.
      setSelectedProductIds((current) => current.filter((id) => results[id] !== 'Importé'));
      // What was just imported is now in the store: a second run must treat it as an update.
      setCatalogCandidates((current) => current.map((product) => results[product.id] === 'Importé' && !product.duplicate ? { ...product, duplicate: true, duplicateTitle: product.title } : product));
      const left = ids.length - finished;
      setMessage(`Import ${left ? 'arrêté' : 'terminé'} : ${imported} produit(s) ${status === 'PUBLIC' ? 'publié(s)' : status === 'DRAFT' ? 'en brouillon' : 'importé(s)'}, ${failed} échec(s)${left ? `, ${left} non traité(s)` : ''}. Durée : ${formatDuration(Date.now() - startedAt)}${finished ? ` (${formatDuration(spent / finished)} par produit en moyenne)` : ''}.`);
      // A single product has no line in the catalogue table to show why it failed.
      if (ids.length === 1 && failed) setError(results[ids[0]]);
    } finally { setImportingCatalog(false); }
  }

  function stopImport() {
    stopRequested.current = true;
    setStopping(true);
  }

  async function loadPreview(product: RemoteProduct) {
    setPreviewing(product.id); setError(''); setMessage('');
    try {
      const response = await fetch(`/frontend-api/admin/prestashop-integration/products/${encodeURIComponent(product.id)}`, { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Aperçu impossible.');
      setPreview(data);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Aperçu impossible.'); }
    finally { setPreviewing(null); }
  }

  const filteredCatalogCandidates = catalogCandidates.filter((product) => {
    const matchesFilter = catalogFilter === 'all'
      || (catalogFilter === 'new' && !product.duplicate)
      || (catalogFilter === 'duplicate' && product.duplicate)
      || (catalogFilter === 'offline' && !product.active);
    const query = catalogSearch.trim().toLocaleLowerCase();
    return matchesFilter && (!query || `${product.title} ${product.reference} ${product.id}`.toLocaleLowerCase().includes(query));
  });
  const catalogPageSize = 50;
  const catalogPageCount = Math.max(1, Math.ceil(filteredCatalogCandidates.length / catalogPageSize));
  const visibleCatalogCandidates = filteredCatalogCandidates.slice(catalogPage * catalogPageSize, (catalogPage + 1) * catalogPageSize);
  const selectedProductIdSet = new Set(selectedProductIds);
  const hasSelectedInactiveProducts = catalogCandidates.some((product) => !product.active && selectedProductIdSet.has(product.id));

  const busyImporting = importingCatalog || importingCategories || importingBrands || importingTaxes || syncingProductPositions;
  useEffect(() => {
    if (!busyImporting) return;
    // The imports are driven by this page: leaving it stops them.
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [busyImporting]);

  const newTaxes = taxes.filter((tax) => !tax.imported);
  const newBrands = brands.filter((brand) => !brand.imported);
  const newCategories = categories.filter((category) => !category.imported);
  const matches = (value: string, query: string) => value.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  const visibleTaxes = taxes.filter((tax) => matches(`${tax.name} ${tax.id}`, taxSearch));
  const visibleCategories = categories.filter((category) => matches(`${category.name} ${category.parentName} ${category.id}`, categorySearch));
  const visibleBrands = brands.filter((brand) => matches(`${brand.name} ${brand.id}`, brandSearch));
  const duplicateCount = catalogCandidates.filter((product) => product.duplicate).length;
  const offlineCount = catalogCandidates.filter((product) => !product.active).length;

  const loadedStatus = (total: number, fresh: number) => (!total ? 'À charger' : fresh ? `${fresh} à importer` : 'À jour');
  const steps: Step<StepId>[] = [
    { id: 'connection', label: 'Connexion', status: config.configured ? 'Configurée' : 'À configurer', done: config.configured, busy: testing || saving },
    { id: 'taxes', label: 'Taxes', status: loadedStatus(taxes.length, newTaxes.length), done: taxes.length > 0 && !newTaxes.length, busy: loadingTaxes || importingTaxes },
    { id: 'categories', label: 'Catégories', status: loadedStatus(categories.length, newCategories.length), done: categories.length > 0 && !newCategories.length, busy: loadingCategories || importingCategories },
    { id: 'brands', label: 'Marques', status: loadedStatus(brands.length, newBrands.length), done: brands.length > 0 && !newBrands.length, busy: loadingBrands || importingBrands },
    { id: 'products', label: 'Produits', status: catalogCandidates.length ? `${selectedProductIds.length.toLocaleString('fr-FR')} sélectionnés` : 'À importer', done: false, busy: scanningCatalog || importingCatalog },
    { id: 'positions', label: 'Positions', status: 'Ordre d’affichage', done: false, busy: syncingProductPositions },
  ];
  const stepIndex = steps.findIndex((item) => item.id === step);
  const next = steps[stepIndex + 1];

  const toggle = (set: (update: (current: string[]) => string[]) => void, id: string, checked: boolean) =>
    set((current) => (checked ? [...current, id] : current.filter((value) => value !== id)));

  const loadButton = (label: string, count: number, loadingList: boolean, disabled: boolean, onClick: () => void) =>
    config.configured && count > 0 ? (
      <Button icon={RefreshIcon} loading={loadingList} disabled={disabled} onClick={onClick}>{`Actualiser ${label}`}</Button>
    ) : undefined;

  const emptyList = (icon: IconSource, label: string, loadingList: boolean, onClick: () => void) =>
    config.configured ? (
      <EmptyState
        icon={icon}
        title={`Aucune liste de ${label} chargée`}
        text="Chargez la liste depuis PrestaShop pour la vérifier avant d’importer. Rien n’est modifié à cette étape."
        action={<Button variant="primary" loading={loadingList} onClick={onClick}>{`Charger les ${label}`}</Button>}
      />
    ) : (
      <EmptyState
        icon={ConnectIcon}
        title="Connectez d’abord votre boutique"
        text="Enregistrez l’adresse et la clé Webservice de PrestaShop."
        action={<Button variant="primary" onClick={() => setStep('connection')}>Aller à la connexion</Button>}
      />
    );

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <BlockStack gap="100">
          <InlineStack gap="300" blockAlign="center">
            <Text as="h1" variant="headingXl">PrestaShop</Text>
            {loading ? null : <Badge tone={config.configured ? 'success' : 'attention'}>{config.configured ? 'Boutique connectée' : 'Non connectée'}</Badge>}
          </InlineStack>
          <p className={styles.description}>Importez votre boutique PrestaShop dans FGMC, une étape après l’autre.</p>
        </BlockStack>
        <Button icon={ArrowDownIcon} url="/frontend-api/admin/prestashop-integration/module-package" download="fgmcshipping.zip">Module PrestaShop 1.2.0</Button>
      </header>

      <Steps steps={steps} current={step} onChange={setStep} />

      {error ? <Banner tone="critical" title={error} onDismiss={() => setError('')} /> : null}

      <Card>
        <div className={styles.panel}>
          {step === 'connection' && (
            <>
              <SectionHeader title="Connexion à la boutique" description="Activez le Webservice dans PrestaShop, créez une clé, puis enregistrez-la ici." />
              <form onSubmit={save} className={styles.form}>
                <div className={styles.fields}>
                  <TextField label="URL de la boutique PrestaShop" type="url" autoComplete="url" requiredIndicator value={config.shopUrl} onChange={(shopUrl) => setConfig({ ...config, shopUrl })} placeholder="https://boutique.example.com" helpText="Adresse du magasin, sans identifiant ni clé API." />
                  <TextField label="Clé Webservice" type="password" autoComplete="new-password" value={apiKey} onChange={setApiKey} placeholder={config.apiKeySet ? 'Laisser vide pour garder la clé actuelle' : 'Paramètres avancés > Webservice'} helpText={config.apiKeySet ? 'Clé déjà enregistrée et chiffrée sur le serveur.' : 'La clé sera chiffrée et ne sera pas renvoyée à cette page.'} />
                </div>
                <div className={styles.actions}>
                  <Button variant="primary" submit loading={saving} disabled={loading || !config.shopUrl.trim()}>Enregistrer</Button>
                  <Button onClick={() => void testConnection()} loading={testing} disabled={!config.configured || saving}>Tester la connexion</Button>
                </div>
              </form>
              <div className={styles.box}>
                <Text as="h3" variant="headingSm">Droits de lecture à donner à la clé</Text>
                <ul>
                  <li>Produits, catégories, fabricants</li>
                  <li>Caractéristiques, déclinaisons, taxes, images</li>
                  <li>Zones, pays et états (pour les zones géographiques)</li>
                </ul>
              </div>
            </>
          )}

          {step === 'taxes' && (
            <>
              <SectionHeader title="Taxes" description="Importez les taux de taxe en premier : les produits s’en servent." action={loadButton('les taxes', taxes.length, loadingTaxes, importingTaxes, () => void loadTaxes())} />
              {!taxes.length ? emptyList(CashDollarIcon, 'taxes', loadingTaxes, () => void loadTaxes()) : (
                <>
                  <div className={styles.toolbar}>
                    <SearchField label="Rechercher une taxe" value={taxSearch} onChange={setTaxSearch} />
                    <Button onClick={() => setSelectedTaxIds(newTaxes.map((tax) => tax.id))} disabled={importingTaxes}>Les nouvelles</Button>
                    <Button onClick={() => setSelectedTaxIds([])} disabled={importingTaxes}>Aucune</Button>
                  </div>
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <thead><tr><th className={styles.check}><span className="sr-only">Choix</span></th><th>Taxe</th><th>Taux</th><th>État</th></tr></thead>
                      <tbody>{visibleTaxes.map((tax) => (
                        <tr key={tax.id}>
                          <td className={styles.check}><input type="checkbox" aria-label={`Sélectionner ${tax.name}`} checked={selectedTaxIds.includes(tax.id)} disabled={tax.imported || importingTaxes} onChange={(event) => toggle(setSelectedTaxIds, tax.id, event.target.checked)} /></td>
                          <td className={styles.name}>{tax.name}<span className={styles.sub}>ID {tax.id}</span></td>
                          <td>{tax.rate} %</td>
                          <td>{tax.imported ? <Badge tone="success">Déjà importée</Badge> : tax.active ? <Badge tone="info">Disponible</Badge> : <Badge tone="warning">Inactive</Badge>}</td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                  <ActionBar summary={`${taxes.length} taxes, ${taxes.length - newTaxes.length} déjà dans la boutique`}>
                    <Button variant="primary" loading={importingTaxes} disabled={!selectedTaxIds.length || loadingTaxes} onClick={() => void importSelectedTaxes()}>{`Importer ${selectedTaxIds.length} taxe(s)`}</Button>
                  </ActionBar>
                </>
              )}
            </>
          )}

          {step === 'categories' && (
            <>
              <SectionHeader title="Catégories" description="Les nouvelles catégories sont créées ; les existantes mettent à jour leur URL, leur parent et leur position." action={loadButton('les catégories', categories.length, loadingCategories, importingCategories, () => void loadCategories())} />
              {!categories.length ? emptyList(CollectionIcon, 'catégories', loadingCategories, () => void loadCategories()) : (
                <>
                  <div className={styles.toolbar}>
                    <SearchField label="Rechercher une catégorie" value={categorySearch} onChange={setCategorySearch} />
                    <Button onClick={() => setSelectedCategoryIds(categories.map((category) => category.id))} disabled={importingCategories}>Toutes</Button>
                    <Button onClick={() => setSelectedCategoryIds(newCategories.map((category) => category.id))} disabled={importingCategories}>Les nouvelles</Button>
                    <Button onClick={() => setSelectedCategoryIds([])} disabled={importingCategories}>Aucune</Button>
                  </div>
                  {importingCategories && <Progress label="Import des catégories…" done={categoryProgress.done} total={categoryProgress.total} />}
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <thead><tr><th className={styles.check}><span className="sr-only">Choix</span></th><th>Catégorie</th><th>Parent</th><th>Position</th><th>État</th></tr></thead>
                      <tbody>{visibleCategories.map((category) => (
                        <tr key={category.id}>
                          <td className={styles.check}><input type="checkbox" aria-label={`Sélectionner ${category.name}`} checked={selectedCategoryIds.includes(category.id)} disabled={importingCategories} onChange={(event) => toggle(setSelectedCategoryIds, category.id, event.target.checked)} /></td>
                          <td className={styles.name} style={{ paddingInlineStart: `calc(var(--p-space-300) + ${categorySearch ? 0 : category.depth * 20}px)` }}>{category.name}<span className={styles.sub}>ID {category.id}</span></td>
                          <td>{category.parentName || '—'}</td>
                          <td>{category.position ?? '—'}{category.imported && category.storePosition !== category.position ? <span className={styles.sub}>boutique : {category.storePosition ?? '—'}</span> : null}</td>
                          <td>{category.imported ? <Badge tone="success">Déjà dans la boutique</Badge> : category.active ? <Badge tone="info">Nouvelle</Badge> : <Badge tone="warning">Inactive</Badge>}</td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                  <ActionBar summary={`${categories.length} catégories, ${newCategories.length} nouvelle(s)`}>
                    <Button variant="primary" loading={importingCategories} disabled={!selectedCategoryIds.length || loadingCategories} onClick={() => void importSelectedCategories()}>{`Importer ${selectedCategoryIds.length} catégorie(s)`}</Button>
                  </ActionBar>
                </>
              )}
            </>
          )}

          {step === 'brands' && (
            <>
              <SectionHeader title="Marques" description="Leur image est reprise de PrestaShop quand elle existe." action={loadButton('les marques', brands.length, loadingBrands, importingBrands, () => void loadBrands())} />
              {!brands.length ? emptyList(StoreIcon, 'marques', loadingBrands, () => void loadBrands()) : (
                <>
                  <div className={styles.toolbar}>
                    <SearchField label="Rechercher une marque" value={brandSearch} onChange={setBrandSearch} />
                    <Button onClick={() => setSelectedBrandIds(newBrands.map((brand) => brand.id))} disabled={importingBrands}>Les nouvelles</Button>
                    <Button onClick={() => setSelectedBrandIds([])} disabled={importingBrands}>Aucune</Button>
                  </div>
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <thead><tr><th className={styles.check}><span className="sr-only">Choix</span></th><th>Marque</th><th>État</th></tr></thead>
                      <tbody>{visibleBrands.map((brand) => (
                        <tr key={brand.id}>
                          <td className={styles.check}><input type="checkbox" aria-label={`Sélectionner ${brand.name}`} checked={selectedBrandIds.includes(brand.id)} disabled={brand.imported || importingBrands} onChange={(event) => toggle(setSelectedBrandIds, brand.id, event.target.checked)} /></td>
                          <td className={styles.name}>{brand.name}<span className={styles.sub}>ID {brand.id}</span></td>
                          <td>{brand.imported ? <Badge tone="success">Déjà importée</Badge> : brand.active ? <Badge tone="info">Disponible</Badge> : <Badge tone="warning">Inactive</Badge>}</td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                  <ActionBar summary={`${brands.length} marques, ${brands.length - newBrands.length} déjà dans la boutique`}>
                    <Button variant="primary" loading={importingBrands} disabled={!selectedBrandIds.length || loadingBrands} onClick={() => void importSelectedBrands()}>{`Importer ${selectedBrandIds.length} marque(s)`}</Button>
                  </ActionBar>
                </>
              )}
            </>
          )}

          {step === 'products' && (
            <>
              <SectionHeader title="Produits" description="Un produit déjà associé à son identifiant PrestaShop est mis à jour. La référence sert seulement à relier un produit ajouté à la main." />
              <ButtonGroup variant="segmented">
                <Button pressed={productMode === 'one'} onClick={() => setProductMode('one')}>Un seul produit</Button>
                <Button pressed={productMode === 'catalog'} onClick={() => setProductMode('catalog')}>Tout le catalogue</Button>
              </ButtonGroup>

              {importingCatalog && (
                <Progress
                  label={stopping ? 'Arrêt après les produits en cours…' : 'Import des produits… Gardez cette page ouverte.'}
                  done={catalogImportProgress.done}
                  total={catalogImportProgress.total}
                  onStop={stopping ? undefined : stopImport}
                />
              )}
              {importingCatalog && <ImportTimer startedAt={importStartedAt} running={runningImports} done={catalogImportProgress.done} total={catalogImportProgress.total} />}

              {!config.configured ? emptyList(ProductIcon, 'produits', false, () => {}) : productMode === 'one' ? (
                <>
                  <form onSubmit={searchProducts} className={styles.toolbar}>
                    <SearchField label="Nom ou référence PrestaShop" value={search} onChange={setSearch} />
                    <Button variant="primary" submit loading={searching}>Rechercher</Button>
                  </form>
                  {products.length > 0 && (
                    <div className={styles.tableWrap}>
                      <table className={styles.table}>
                        <thead><tr><th>Produit</th><th>Référence</th><th>Prix HT</th><th>Stock</th><th><span className="sr-only">Action</span></th></tr></thead>
                        <tbody>{products.map((product) => (
                          <tr key={product.id}>
                            <td className={styles.name}>
                              <div className={styles.product}>
                                <ProductImage productId={product.id} imageId={product.imageId} />
                                <span>{product.title || `Produit ${product.id}`}<span className={styles.sub}>ID {product.id}</span></span>
                              </div>
                            </td>
                            <td>{product.reference || '—'}</td>
                            <td>{formatPrice(product.priceHT)}</td>
                            <td><Stock quantity={product.quantity} known={product.stockKnown} /></td>
                            <td><Button loading={previewing === product.id} disabled={Boolean(previewing) || importingCatalog} onClick={() => void loadPreview(product)}>Aperçu</Button></td>
                          </tr>
                        ))}</tbody>
                      </table>
                    </div>
                  )}
                </>
              ) : !catalogCandidates.length ? (
                <EmptyState
                  icon={ProductIcon}
                  title={scanningCatalog ? `Analyse en cours : ${catalogScanned.toLocaleString('fr-FR')} produits` : 'Analysez le catalogue PrestaShop'}
                  text="L’analyse repère les produits déjà présents dans la boutique. Elle n’importe rien et peut prendre un moment sur un grand catalogue."
                  action={<Button variant="primary" loading={scanningCatalog} disabled={importingCatalog} onClick={() => void scanProductCatalog()}>Analyser tout le catalogue</Button>}
                />
              ) : (
                <>
                  {scanningCatalog && <p role="status">{`${catalogScanned.toLocaleString('fr-FR')} produits vérifiés…`}</p>}
                  <div className={styles.stats} role="group" aria-label="Filtrer les produits">
                    {([
                      ['all', 'Tous', catalogCandidates.length],
                      ['new', 'Nouveaux', catalogCandidates.length - duplicateCount],
                      ['duplicate', 'Doublons', duplicateCount],
                      ['offline', 'Inactifs', offlineCount],
                    ] as const).map(([value, label, count]) => (
                      <button key={value} type="button" className={styles.stat} aria-pressed={catalogFilter === value} onClick={() => { setCatalogFilter(value); setCatalogPage(0); }}>
                        {label}
                        <strong>{count.toLocaleString('fr-FR')}</strong>
                      </button>
                    ))}
                  </div>
                  <div className={styles.toolbar}>
                    <SearchField label="Nom, référence ou ID PrestaShop" value={catalogSearch} onChange={(value) => { setCatalogSearch(value); setCatalogPage(0); }} />
                    <Button onClick={() => setSelectedProductIds(catalogCandidates.filter((product) => !product.duplicate && catalogImportResults[product.id] !== 'Importé').map((product) => product.id))} disabled={importingCatalog}>Les nouveaux</Button>
                    <Button onClick={() => { const activeIds = new Set(catalogCandidates.filter((product) => product.active).map((product) => product.id)); setSelectedProductIds((current) => current.filter((id) => activeIds.has(id))); }} disabled={importingCatalog || !hasSelectedInactiveProducts}>Retirer les inactifs</Button>
                    <Button onClick={() => setSelectedProductIds([])} disabled={importingCatalog}>Aucun</Button>
                    <Button
                      icon={ImportIcon}
                      disabled={importingCatalog || scanningCatalog}
                      onClick={() => { const all = catalogCandidates.map((product) => product.id); setSelectedProductIds(all); requestProductImport(all); }}
                    >Tout réimporter</Button>
                    <Button icon={RefreshIcon} loading={scanningCatalog} disabled={importingCatalog} onClick={() => void scanProductCatalog()}>Réanalyser</Button>
                  </div>
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <thead><tr><th className={styles.check}><span className="sr-only">Choix</span></th><th>Produit</th><th>Référence</th><th>Prix HT</th><th>Stock</th><th>État</th></tr></thead>
                      <tbody>{visibleCatalogCandidates.map((product) => (
                        <tr key={product.id}>
                          <td className={styles.check}><input type="checkbox" aria-label={`Sélectionner ${product.title}`} checked={selectedProductIdSet.has(product.id)} disabled={importingCatalog} onChange={(event) => toggle(setSelectedProductIds, product.id, event.target.checked)} /></td>
                          <td className={styles.name}><div className={styles.product}><ProductImage productId={product.id} imageId={product.imageId} /><span>{product.title || `Produit ${product.id}`}<span className={styles.sub}>ID {product.id}</span>{product.duplicate && <span className={styles.sub}>Correspond à : {product.duplicateTitle}</span>}{catalogImportResults[product.id] && catalogImportResults[product.id] !== 'Importé' && <Text as="span" variant="bodySm" tone="critical">{catalogImportResults[product.id]}</Text>}</span></div></td>
                          <td>{product.reference || '—'}</td>
                          <td>{formatPrice(product.priceHT)}</td>
                          <td>{product.quantity}</td>
                          <td>
                            <InlineStack gap="100">
                              {catalogImportResults[product.id] === 'Importé' ? <Badge tone="success">Importé</Badge> : catalogImportResults[product.id] ? <Badge tone="critical">Échec</Badge> : null}
                              {runningImports.some((item) => item.id === product.id) && <Badge progress="partiallyComplete">En cours</Badge>}
                              {importDurations[product.id] !== undefined && <Text as="span" variant="bodySm" tone="subdued" numeric>{formatDuration(importDurations[product.id])}</Text>}
                              {product.duplicate ? <Badge tone="attention">Mise à jour</Badge> : <Badge tone="info">Nouveau</Badge>}
                              {!product.active && <Badge tone="warning">Inactif</Badge>}
                            </InlineStack>
                          </td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                  <div className={styles.pager}>
                    <Pagination
                      label={filteredCatalogCandidates.length ? `${catalogPage * catalogPageSize + 1}–${Math.min((catalogPage + 1) * catalogPageSize, filteredCatalogCandidates.length)} sur ${filteredCatalogCandidates.length}` : 'Aucun produit à afficher'}
                      hasPrevious={catalogPage > 0}
                      hasNext={catalogPage + 1 < catalogPageCount}
                      onPrevious={() => setCatalogPage((current) => Math.max(0, current - 1))}
                      onNext={() => setCatalogPage((current) => Math.min(catalogPageCount - 1, current + 1))}
                    />
                  </div>
                  <ActionBar summary={`${selectedProductIds.length.toLocaleString('fr-FR')} produit(s) sélectionné(s)`}>
                    <Button variant="primary" loading={importingCatalog} disabled={!selectedProductIds.length || scanningCatalog} onClick={() => requestProductImport(selectedProductIds)}>{`Importer ${selectedProductIds.length.toLocaleString('fr-FR')} produit(s)`}</Button>
                  </ActionBar>
                </>
              )}
            </>
          )}

          {step === 'positions' && (
            <>
              <SectionHeader title="Positions des produits" description="Copie l’ordre des produits de chaque catégorie PrestaShop (module « Classer les produits ») vers les produits déjà importés." />
              <div className={styles.box}>
                <Text as="p">Nécessite le module FGMC pour PrestaShop en version 1.2.0 ou plus (bouton en haut de la page).</Text>
              </div>
              {syncingProductPositions && <Progress label="Synchronisation des positions…" done={productPositionProgress.done} total={productPositionProgress.total} />}
              <div className={styles.actions}>
                <Button variant="primary" loading={syncingProductPositions} disabled={!config.configured} onClick={() => void syncProductPositions()}>Synchroniser les positions</Button>
              </div>
            </>
          )}

          {next ? (
            <InlineStack align="end">
              <Button variant="plain" onClick={() => setStep(next.id)}>{`Étape suivante : ${next.label}`}</Button>
            </InlineStack>
          ) : null}
        </div>
      </Card>

      <Modal
        open={preview !== null && !showImportStatusDialog}
        onClose={() => setPreview(null)}
        title={preview?.title ?? 'Aperçu'}
        size="large"
        primaryAction={{ content: 'Importer ce produit', disabled: importingCatalog, onAction: () => { if (preview) { requestProductImport([preview.id], preview.storeTitle ? 1 : 0); setPreview(null); } } }}
        secondaryActions={[{ content: 'Fermer', onAction: () => setPreview(null) }]}
      >
        {preview && (
          <Modal.Section>
            <ProductPreview key={preview.id} preview={preview} />
          </Modal.Section>
        )}
      </Modal>

      <Modal
        open={showImportStatusDialog}
        onClose={() => setShowImportStatusDialog(false)}
        title="Choisir le statut des produits"
        primaryAction={pendingExisting
          ? { content: 'Garder le statut actuel', onAction: () => void importSelectedProducts('KEEP', pendingImportIds), loading: importingCatalog }
          : { content: 'Importer en public', onAction: () => void importSelectedProducts('PUBLIC', pendingImportIds), loading: importingCatalog }}
        secondaryActions={[
          ...(pendingExisting ? [{ content: 'Tout en public', onAction: () => void importSelectedProducts('PUBLIC', pendingImportIds) }] : []),
          { content: pendingExisting ? 'Tout en brouillon' : 'Importer en brouillon', onAction: () => void importSelectedProducts('DRAFT', pendingImportIds) },
        ]}
      >
        <Modal.Section>
          <BlockStack gap="200">
            <Text as="p">{`${(pendingImportIds.length - pendingExisting).toLocaleString('fr-FR')} produit(s) à créer, ${pendingExisting.toLocaleString('fr-FR')} à mettre à jour.`}</Text>
            {pendingExisting > 0 && (
              <Banner tone="warning">
                <p>La mise à jour remplace le nom, les descriptions, le prix, le stock, les catégories et les photos par ceux de PrestaShop. Les modifications faites à la main dans la boutique sont perdues.</p>
              </Banner>
            )}
            <Text as="p" tone="subdued">{pendingExisting ? 'Garder le statut actuel : les produits existants restent visibles ou cachés, les nouveaux sont créés en brouillon. ' : ''}Public : visible tout de suite dans la boutique. Brouillon : caché, à publier plus tard.</Text>
          </BlockStack>
        </Modal.Section>
      </Modal>
    </div>
  );
}
