import React, { useEffect, useRef, useState } from 'react';
import { GoogleAuthProvider, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  LogOut,
  RefreshCw,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  BIGQUERY_SQL_SNIPPET,
  CSV_TEMPLATE_BRASIL,
  CSV_TEMPLATE_MUNICIPIOS,
  downloadTextFile,
  ParsedDatasetPreview,
  parseUploadedFile,
  PYTHON_PYSUS_SNIPPET,
  UploadScope,
} from '../lib/csvParser';
import {
  addAdminUser,
  deleteBrasilYear,
  deleteUfAllData,
  EMPTY_MANIFEST,
  fetchAdmins,
  fetchUploadLogs,
  publishBrasilCompletoData,
  publishBrasilData,
  publishUfData,
  removeAdminUser,
  syncManifestYearsFromFirestore,
  updateManifestSettings,
} from '../lib/dataService';
import { auth, BOOTSTRAPPED_OWNER_EMAIL } from '../lib/firebase';
import {
  AdminUserEntry,
  LocalityRecord,
  Manifest,
  UF_BY_CODE,
  UF_LIST,
  UploadLogEntry,
} from '../types/data';

interface AdminPanelProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  isAuthorizedAdmin: boolean;
  manifest: Manifest | null;
  brasilData: Record<number, Record<string, LocalityRecord>>;
  onDataUpdated: (
    nextManifest: Manifest,
    nextBrasilData?: Record<number, Record<string, LocalityRecord>>,
    updatedUfCode?: string | string[],
  ) => void;
}

type AdminTab = 'upload' | 'guides' | 'manage' | 'admins';

export function AdminPanel({
  isOpen,
  onClose,
  user,
  isAuthorizedAdmin,
  manifest,
  brasilData,
  onDataUpdated,
}: AdminPanelProps) {
  const [tab, setTab] = useState<AdminTab>('upload');
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  // Upload state
  const [scope, setScope] = useState<UploadScope>('brasil_completo');
  const [targetUf, setTargetUf] = useState<string>('33');
  const [fallbackYear, setFallbackYear] = useState<number>(2022);
  const [writeMode, setWriteMode] = useState<'merge' | 'replace'>('replace');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ParsedDatasetPreview | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [publishYearFilter, setPublishYearFilter] = useState<'all' | 'latest' | 'from'>('latest');
  const [publishFromYear, setPublishFromYear] = useState<number>(2024);
  const cancelUploadRef = useRef(false);
  const [publishProgress, setPublishProgress] = useState<{ pct: number; status: string } | null>(
    null,
  );
  const [publishMessage, setPublishMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );

  // Copy states
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Manage state
  const [logs, setLogs] = useState<UploadLogEntry[]>([]);
  const [admins, setAdmins] = useState<AdminUserEntry[]>([]);
  const [loadingMeta, setLoadingMeta] = useState(false);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [popNoteDraft, setPopNoteDraft] = useState('');
  const [prelimYearsDraft, setPrelimYearsDraft] = useState('2025');
  const [defaultYearDraft, setDefaultYearDraft] = useState(2025);
  const [savingSettings, setSavingSettings] = useState(false);
  const [syncingYears, setSyncingYears] = useState(false);

  // Add admin form
  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [adminActionMsg, setAdminActionMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );

  useEffect(() => {
    if (!isOpen) return;
    setPopNoteDraft(
      manifest?.populationSourceNote || EMPTY_MANIFEST.populationSourceNote || '',
    );
    setPrelimYearsDraft((manifest?.preliminaryYears || [2025]).join(', '));
    setDefaultYearDraft(manifest?.defaultYear || 2025);
    if (manifest?.years && manifest.years.length > 0) {
      setFallbackYear(manifest.years[manifest.years.length - 1]);
    }
  }, [isOpen, manifest]);

  useEffect(() => {
    if (!isOpen || !isAuthorizedAdmin) return;
    if (tab === 'manage') {
      setLoadingMeta(true);
      fetchUploadLogs()
        .then(setLogs)
        .catch(() => setLogs([]))
        .finally(() => setLoadingMeta(false));
    } else if (tab === 'admins') {
      setLoadingMeta(true);
      fetchAdmins()
        .then(setAdmins)
        .catch(() => setAdmins([]))
        .finally(() => setLoadingMeta(false));
    }
  }, [isOpen, isAuthorizedAdmin, tab]);

  if (!isOpen) return null;

  const handleGoogleLogin = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Erro ao entrar com Google.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleFileChange = async (file: File | null) => {
    setSelectedFile(file);
    setPreview(null);
    setParseError(null);
    setPublishMessage(null);
    if (!file) return;
    try {
      const parsed = await parseUploadedFile(
        file,
        scope,
        scope === 'municipios' ? targetUf : undefined,
        fallbackYear,
      );
      setPreview(parsed);
      if (parsed.years.length > 0) {
        const latest = parsed.years[parsed.years.length - 1];
        setPublishFromYear(latest);
        // For huge multi-year full-Brazil files (> 3 years), default to latest year to save quota & time
        setPublishYearFilter(
          scope === 'brasil_completo' && parsed.years.length > 3 ? 'latest' : 'all',
        );
      }
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : 'Não foi possível ler o arquivo enviado.',
      );
    }
  };

  const getFilteredPreviewData = (p: ParsedDatasetPreview) => {
    if (p.years.length <= 1 || publishYearFilter === 'all') {
      return { byYear: p.byYear, years: p.years, rowsCount: p.rowsValid };
    }
    const latest = p.years[p.years.length - 1];
    const allowedYears =
      publishYearFilter === 'latest'
        ? [latest]
        : p.years.filter((y) => y >= publishFromYear);
    const filteredByYear: Record<number, Record<string, LocalityRecord>> = {};
    let rowsCount = 0;
    for (const yr of allowedYears) {
      if (p.byYear[yr]) {
        filteredByYear[yr] = p.byYear[yr];
        rowsCount += Object.keys(p.byYear[yr]).length;
      }
    }
    return { byYear: filteredByYear, years: allowedYears, rowsCount };
  };

  const handlePublish = async () => {
    if (!preview || !selectedFile || preview.rowsValid === 0) return;
    const target = getFilteredPreviewData(preview);
    if (target.years.length === 0 || target.rowsCount === 0) {
      setPublishMessage({ type: 'err', text: 'Nenhum registro corresponde ao filtro de anos selecionado.' });
      return;
    }

    cancelUploadRef.current = false;
    setPublishing(true);
    setPublishMessage(null);
    setPublishProgress({ pct: 3, status: 'Iniciando processamento...' });
    try {
      if (scope === 'brasil_completo') {
        const res = await publishBrasilCompletoData({
          byYearMunicipal: target.byYear,
          mode: writeMode,
          fileName: selectedFile.name,
          rowsProcessed: target.rowsCount,
          currentManifest: manifest,
          existingBrasilData: brasilData,
          onProgress: (pct, status) => setPublishProgress({ pct, status }),
          shouldCancel: () => cancelUploadRef.current,
        });
        onDataUpdated(res.manifest, res.updatedBrasilData, res.ufCodesUpdated);
        setPublishMessage({
          type: 'ok',
          text: `Publicado com sucesso: ${target.rowsCount.toLocaleString('pt-BR')} registros municipais em ${res.ufCodesUpdated.length} estados (${target.years[0]}${target.years.length > 1 ? `–${target.years[target.years.length - 1]}` : ''}), com totais estaduais e limite do slider atualizados.`,
        });
      } else if (scope === 'brasil') {
        const res = await publishBrasilData({
          byYear: target.byYear,
          mode: writeMode,
          fileName: selectedFile.name,
          rowsProcessed: target.rowsCount,
          currentManifest: manifest,
          existingBrasilData: brasilData,
        });
        onDataUpdated(res.manifest, res.updatedData);
        setPublishMessage({
          type: 'ok',
          text: `Publicado com sucesso: ${target.rowsCount.toLocaleString('pt-BR')} registros de estados em ${target.years.length} ano(s).`,
        });
      } else {
        // Single-UF or multi-UF CSV in 'municipios' mode
        const ufs = preview.ufCodes.length > 0 ? preview.ufCodes : [targetUf];
        if (ufs.length > 1) {
          const res = await publishBrasilCompletoData({
            byYearMunicipal: target.byYear,
            mode: writeMode,
            fileName: selectedFile.name,
            rowsProcessed: target.rowsCount,
            currentManifest: manifest,
            existingBrasilData: brasilData,
            onProgress: (pct, status) => setPublishProgress({ pct, status }),
            shouldCancel: () => cancelUploadRef.current,
          });
          onDataUpdated(res.manifest, res.updatedBrasilData, res.ufCodesUpdated);
          setPublishMessage({
            type: 'ok',
            text: `Publicado com sucesso: ${target.rowsCount.toLocaleString('pt-BR')} registros municipais (${res.ufCodesUpdated.length} estados) e totais do Brasil atualizados.`,
          });
        } else {
          const ufCode = ufs[0];
          const latestManifest = await publishUfData({
            ufCode,
            byYear: target.byYear,
            mode: writeMode,
            fileName: selectedFile.name,
            rowsProcessed: target.rowsCount,
            currentManifest: manifest,
          });
          onDataUpdated(latestManifest, undefined, ufCode);
          setPublishMessage({
            type: 'ok',
            text: `Publicado com sucesso: ${target.rowsCount.toLocaleString('pt-BR')} registros municipais (${UF_BY_CODE[ufCode]?.sigla || ufCode}).`,
          });
        }
      }
      setSelectedFile(null);
      setPreview(null);
    } catch (err) {
      let msg = 'Erro ao publicar dados.';
      if (err instanceof Error) {
        try {
          const parsed = JSON.parse(err.message) as { error?: string };
          msg = parsed.error || err.message;
        } catch {
          msg = err.message;
        }
      }
      if (msg.includes('Quota exceeded') || msg.includes('RESOURCE_EXHAUSTED')) {
        msg =
          'Cota diária gratuita de gravação do Firestore atingida (reinicia à meia-noite, horário do Pacífico). Para publicar novos anos sem esgotar a cota, selecione "Somente o último ano" antes de enviar.';
      }
      setPublishMessage({ type: 'err', text: msg });
    } finally {
      setPublishing(false);
      setPublishProgress(null);
      cancelUploadRef.current = false;
    }
  };

  const handleCopy = (key: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleSaveSettings = async () => {
    if (!manifest) return;
    setSavingSettings(true);
    try {
      const parsedYears = prelimYearsDraft
        .split(/[,\s;]+/)
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n >= 1990 && n <= 2100);
      const next = await updateManifestSettings({
        currentManifest: manifest,
        populationSourceNote: popNoteDraft,
        preliminaryYears: parsedYears,
        defaultYear: defaultYearDraft,
        brasilData,
      });
      onDataUpdated(next);
      setPublishMessage({ type: 'ok', text: 'Configurações metodológicas salvas.' });
    } catch (err) {
      setPublishMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao salvar configurações.',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSyncYears = async () => {
    setSyncingYears(true);
    setPublishMessage(null);
    try {
      const res = await syncManifestYearsFromFirestore({
        currentManifest: manifest,
      });
      onDataUpdated(res.manifest, res.brasilData);
      const rangeText =
        res.manifest.years.length > 0
          ? `${res.manifest.years[0]}–${res.manifest.years[res.manifest.years.length - 1]}`
          : 'nenhum ano encontrado';
      setPublishMessage({
        type: 'ok',
        text: `Anos sincronizados com o banco de dados. Limite do slider: ${rangeText} (${res.manifest.years.length} ano(s)).`,
      });
    } catch (err) {
      setPublishMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao sincronizar anos.',
      });
    } finally {
      setSyncingYears(false);
    }
  };

  const handleDeleteUf = async (ufCode: string) => {
    if (!manifest) return;
    try {
      const next = await deleteUfAllData(ufCode, manifest);
      onDataUpdated(next, undefined, ufCode);
      setConfirmDeleteKey(null);
      const refreshedLogs = await fetchUploadLogs();
      setLogs(refreshedLogs);
    } catch (err) {
      setPublishMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao remover UF.',
      });
    }
  };

  const handleDeleteBrYear = async (yr: number) => {
    if (!manifest) return;
    try {
      const nextManifest = await deleteBrasilYear(yr, manifest, brasilData);
      const nextBrasil = { ...brasilData };
      delete nextBrasil[yr];
      onDataUpdated(nextManifest, nextBrasil);
      setConfirmDeleteKey(null);
      const refreshedLogs = await fetchUploadLogs();
      setLogs(refreshedLogs);
    } catch (err) {
      setPublishMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao remover ano.',
      });
    }
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminActionMsg(null);
    try {
      await addAdminUser(newAdminUid, newAdminEmail, newAdminName);
      setNewAdminUid('');
      setNewAdminEmail('');
      setNewAdminName('');
      const list = await fetchAdmins();
      setAdmins(list);
      setAdminActionMsg({ type: 'ok', text: 'Administrador adicionado com sucesso.' });
    } catch (err) {
      setAdminActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao adicionar administrador.',
      });
    }
  };

  const handleRemoveAdmin = async (targetUid: string) => {
    setAdminActionMsg(null);
    try {
      await removeAdminUser(targetUid);
      setAdmins((prev) => prev.filter((a) => a.uid !== targetUid));
      setAdminActionMsg({ type: 'ok', text: 'Acesso removido.' });
    } catch (err) {
      setAdminActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao remover administrador.',
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-neutral-900/50 backdrop-blur-[1px] flex items-start sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Painel Administrativo"
    >
      <div className="bg-white w-full sm:max-w-4xl min-h-screen sm:min-h-0 sm:max-h-[90vh] sm:rounded-lg shadow-xl flex flex-col overflow-hidden border border-[#e5e5e5]">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-[#e5e5e5] bg-[#fafafa] shrink-0">
          <div>
            <h2 className="font-display text-base font-semibold text-neutral-900">
              Painel Administrativo
            </h2>
            <p className="text-xs text-neutral-500">
              Atualize bases estaduais e municipais em CSV ou JSON com validação automática por
              código IBGE.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {user && (
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-neutral-700 hover:bg-[#efefef] rounded border border-[#dedede] cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sair</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-neutral-600 hover:text-neutral-900 hover:bg-[#efefef] rounded cursor-pointer"
              aria-label="Fechar painel administrativo"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Auth Gate */}
        {!user ? (
          <div className="p-8 sm:p-12 text-center flex-1 flex flex-col items-center justify-center">
            <h3 className="font-display text-lg font-semibold text-neutral-900 mb-2">
              Acesso restrito ao administrador
            </h3>
            <p className="text-sm text-neutral-600 max-w-md mb-6 leading-relaxed">
              Entre com sua conta Google autorizada para enviar novos arquivos CSV/JSON, gerenciar
              bases publicadas e consultar o histórico de atualizações.
            </p>
            {authError && (
              <p className="text-xs text-[#6b1024] bg-[#faf4f5] border border-[#e5c6cd] rounded px-3 py-2 mb-4 max-w-md">
                {authError}
              </p>
            )}
            <button
              type="button"
              disabled={signingIn}
              onClick={handleGoogleLogin}
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#6b1024] hover:bg-[#54091b] disabled:opacity-60 rounded transition-colors cursor-pointer"
            >
              {signingIn ? 'Conectando...' : 'Entrar com Google'}
            </button>
          </div>
        ) : !isAuthorizedAdmin ? (
          <div className="p-8 sm:p-12 text-center flex-1 flex flex-col items-center justify-center">
            <h3 className="font-display text-lg font-semibold text-neutral-900 mb-2">
              Conta sem permissão de administrador
            </h3>
            <p className="text-sm text-neutral-600 max-w-md mb-4 leading-relaxed">
              Você está conectado como <strong>{user.email}</strong>. Apenas o proprietário (
              <span className="font-mono-num text-xs">{BOOTSTRAPPED_OWNER_EMAIL}</span>) ou UIDs
              adicionados na lista de administradores podem publicar dados.
            </p>
            <p className="text-xs text-neutral-500 font-mono-num mb-5">
              Seu UID: {user.uid}
            </p>
            <button
              type="button"
              onClick={handleSignOut}
              className="px-4 py-2 text-xs font-medium text-neutral-800 border border-[#d4d4d4] hover:bg-[#f4f4f4] rounded cursor-pointer"
            >
              Trocar conta
            </button>
          </div>
        ) : (
          <>
            {/* Admin Navigation Tabs */}
            <div className="flex items-center gap-1 px-5 pt-3 border-b border-[#e5e5e5] bg-white overflow-x-auto shrink-0">
              {(
                [
                  { id: 'upload', label: 'Enviar Dados' },
                  { id: 'guides', label: 'Modelos & SQL' },
                  { id: 'manage', label: 'Bases & Histórico' },
                  { id: 'admins', label: 'Administradores' },
                ] as Array<{ id: AdminTab; label: string }>
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`px-3.5 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    tab === item.id
                      ? 'border-[#6b1024] text-[#6b1024]'
                      : 'border-transparent text-neutral-600 hover:text-neutral-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
              <div className="ml-auto hidden sm:block text-[11px] text-neutral-500 pb-2 whitespace-nowrap">
                {user.email}
              </div>
            </div>

            {/* Tab Content */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {publishMessage && (
                <div
                  className={`px-3.5 py-2.5 text-xs rounded border ${
                    publishMessage.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-[#faf4f5] border-[#e5c6cd] text-[#6b1024]'
                  }`}
                >
                  {publishMessage.text}
                </div>
              )}

              {tab === 'upload' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                        Escopo do arquivo
                      </label>
                      <select
                        value={scope}
                        onChange={(e) => {
                          const next = e.target.value as UploadScope;
                          setScope(next);
                          setPreview(null);
                          setSelectedFile(null);
                          setPublishMessage(null);
                        }}
                        className="w-full px-3 py-2 text-xs bg-white border border-[#d4d4d4] rounded focus:outline-none focus:ring-2 focus:ring-[#6b1024]"
                      >
                        <option value="brasil_completo">
                          Brasil completo (todos os estados em 1 arquivo)
                        </option>
                        <option value="municipios">
                          Municípios de uma UF específica (6 dígitos IBGE)
                        </option>
                        <option value="brasil">Brasil — Estados (resumo 2 dígitos / sigla)</option>
                      </select>
                    </div>

                    {scope === 'municipios' ? (
                      <div>
                        <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                          UF padrão (referência)
                        </label>
                        <select
                          value={targetUf}
                          onChange={(e) => setTargetUf(e.target.value)}
                          className="w-full px-3 py-2 text-xs bg-white border border-[#d4d4d4] rounded focus:outline-none focus:ring-2 focus:ring-[#6b1024]"
                        >
                          {UF_LIST.map((u) => (
                            <option key={u.code} value={u.code}>
                              {u.sigla} — {u.name} ({u.code})
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      <div>
                        <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                          Ano padrão (se faltar coluna)
                        </label>
                        <input
                          type="number"
                          min={1990}
                          max={2100}
                          value={fallbackYear}
                          onChange={(e) => setFallbackYear(Number(e.target.value))}
                          className="w-full px-3 py-2 text-xs bg-white border border-[#d4d4d4] rounded font-mono-num focus:outline-none focus:ring-2 focus:ring-[#6b1024]"
                        />
                      </div>
                    )}

                    <div>
                      <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                        Modo de gravação
                      </label>
                      <select
                        value={writeMode}
                        onChange={(e) => setWriteMode(e.target.value as 'merge' | 'replace')}
                        className="w-full px-3 py-2 text-xs bg-white border border-[#d4d4d4] rounded focus:outline-none focus:ring-2 focus:ring-[#6b1024]"
                      >
                        <option value="replace">Substituir anos enviados</option>
                        <option value="merge">Mesclar com dados existentes</option>
                      </select>
                    </div>
                  </div>

                  {scope === 'brasil_completo' && (
                    <div className="px-3.5 py-2.5 text-xs text-neutral-700 bg-[#faf4f5] border border-[#e5c6cd] rounded leading-relaxed">
                      Envie o CSV completo do BigQuery sem cortar por estado: o sistema separa
                      automaticamente as 27 UFs pelo código IBGE (6 dígitos) e recalcula os totais
                      estaduais do mapa do Brasil em um único envio.
                    </div>
                  )}

                  {/* Dropzone */}
                  <label
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const dropped = e.dataTransfer.files?.[0] || null;
                      void handleFileChange(dropped);
                    }}
                    className="flex flex-col items-center justify-center p-8 border-2 border-dashed border-[#d4d4d4] hover:border-[#6b1024] rounded-md bg-[#fafafa] transition-colors cursor-pointer text-center"
                  >
                    <UploadCloud className="w-8 h-8 text-[#6b1024] mb-2" />
                    <span className="text-sm font-medium text-neutral-800">
                      {selectedFile
                        ? selectedFile.name
                        : 'Arraste seu arquivo CSV ou JSON aqui, ou clique para selecionar'}
                    </span>
                    <span className="text-xs text-neutral-500 mt-1">
                      Detecção automática de codificação (UTF-8 / ISO-8859-1) e delimitador ( ; ,
                      TAB ).
                    </span>
                    <input
                      type="file"
                      accept=".csv,.txt,.json"
                      className="sr-only"
                      onChange={(e) => void handleFileChange(e.target.files?.[0] || null)}
                    />
                  </label>

                  {parseError && (
                    <div className="p-3 text-xs text-[#6b1024] bg-[#faf4f5] border border-[#e5c6cd] rounded">
                      {parseError}
                    </div>
                  )}

                  {/* Preview */}
                  {preview && (
                    <div className="border border-[#e5e5e5] rounded-md bg-white overflow-hidden">
                      <div className="px-4 py-3 bg-[#fafafa] border-b border-[#e5e5e5] flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-neutral-900">
                          <FileSpreadsheet className="w-4 h-4 text-[#6b1024]" />
                          <span>Prévia da importação</span>
                        </div>
                        <div className="text-[11px] text-neutral-600 font-mono-num">
                          {preview.detectedEncoding} · {preview.detectedDelimiter} ·{' '}
                          {preview.detectedFormat}
                        </div>
                      </div>

                      <div className="p-4 space-y-3">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                          <div className="p-2.5 bg-[#fafafa] rounded border border-[#ececec]">
                            <div className="text-[10px] text-neutral-500">Linhas válidas</div>
                            <div className="text-sm font-semibold font-mono-num text-neutral-900">
                              {preview.rowsValid.toLocaleString('pt-BR')} /{' '}
                              {preview.rowsTotal.toLocaleString('pt-BR')}
                            </div>
                          </div>
                          <div className="p-2.5 bg-[#fafafa] rounded border border-[#ececec]">
                            <div className="text-[10px] text-neutral-500">Estados / Anos</div>
                            <div className="text-sm font-semibold font-mono-num text-neutral-900 truncate">
                              {preview.ufCodes.length} UF ·{' '}
                              {preview.years.length > 0
                                ? `${preview.years[0]}${preview.years.length > 1 ? `–${preview.years[preview.years.length - 1]}` : ''}`
                                : '—'}
                            </div>
                          </div>
                          <div className="p-2.5 bg-[#fafafa] rounded border border-[#ececec]">
                            <div className="text-[10px] text-neutral-500">População / Meses</div>
                            <div className="text-xs font-semibold text-neutral-800 mt-0.5">
                              {preview.hasPopulation ? 'Pop: Sim' : 'Pop: Não'} ·{' '}
                              {preview.hasMonths ? 'Meses: Sim' : 'Meses: Não'}
                            </div>
                          </div>
                          <div className="p-2.5 bg-[#fafafa] rounded border border-[#ececec]">
                            <div className="text-[10px] text-neutral-500">Dimensões</div>
                            <div className="text-xs font-medium text-neutral-800 mt-0.5 truncate">
                              {preview.dimensionsFound.length > 0
                                ? preview.dimensionsFound.join(', ')
                                : 'Somente total'}
                            </div>
                          </div>
                        </div>

                        {preview.warnings.length > 0 && (
                          <div className="p-2.5 bg-amber-50 border border-amber-200 rounded text-[11px] text-amber-900 space-y-0.5">
                            <div className="font-semibold">Avisos ({preview.warnings.length}):</div>
                            {preview.warnings.map((w, i) => (
                              <div key={i}>• {w}</div>
                            ))}
                          </div>
                        )}

                        {preview.sampleRows.length > 0 && (
                          <div className="overflow-x-auto border border-[#ececec] rounded">
                            <table className="w-full text-xs">
                              <thead className="bg-[#fafafa] text-neutral-600">
                                <tr>
                                  <th className="px-3 py-1.5 text-left font-medium">Ano</th>
                                  <th className="px-3 py-1.5 text-left font-medium">IBGE</th>
                                  <th className="px-3 py-1.5 text-left font-medium">Localidade</th>
                                  <th className="px-3 py-1.5 text-right font-medium">Total</th>
                                  <th className="px-3 py-1.5 text-right font-medium">População</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#f0f0f0] font-mono-num">
                                {preview.sampleRows.map((row, idx) => (
                                  <tr key={idx}>
                                    <td className="px-3 py-1.5">{row.year}</td>
                                    <td className="px-3 py-1.5">{row.code}</td>
                                    <td className="px-3 py-1.5 font-sans">{row.name}</td>
                                    <td className="px-3 py-1.5 text-right">{row.total}</td>
                                    <td className="px-3 py-1.5 text-right">
                                      {row.population ? row.population.toLocaleString('pt-BR') : '—'}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                        {preview.years.length > 1 && (
                          <div className="p-3 bg-[#fafafa] border border-[#e5e5e5] rounded space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-neutral-800">
                                Quais anos publicar agora?
                              </span>
                              <span className="text-[11px] font-mono-num text-neutral-500">
                                {(() => {
                                  const f = getFilteredPreviewData(preview);
                                  return `${f.years.length} ano(s) · ${f.rowsCount.toLocaleString('pt-BR')} linhas`;
                                })()}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <button
                                type="button"
                                disabled={publishing}
                                onClick={() => setPublishYearFilter('latest')}
                                className={`px-2.5 py-1.5 rounded border text-[11px] font-medium cursor-pointer ${
                                  publishYearFilter === 'latest'
                                    ? 'bg-[#6b1024] text-white border-[#6b1024]'
                                    : 'bg-white text-neutral-700 border-[#d4d4d4] hover:bg-[#f4f4f4]'
                                }`}
                              >
                                Somente {preview.years[preview.years.length - 1]} (rápido e econômico)
                              </button>
                              <button
                                type="button"
                                disabled={publishing}
                                onClick={() => setPublishYearFilter('from')}
                                className={`px-2.5 py-1.5 rounded border text-[11px] font-medium cursor-pointer ${
                                  publishYearFilter === 'from'
                                    ? 'bg-[#6b1024] text-white border-[#6b1024]'
                                    : 'bg-white text-neutral-700 border-[#d4d4d4] hover:bg-[#f4f4f4]'
                                }`}
                              >
                                A partir de:
                              </button>
                              {publishYearFilter === 'from' && (
                                <select
                                  disabled={publishing}
                                  value={publishFromYear}
                                  onChange={(e) => setPublishFromYear(Number(e.target.value))}
                                  className="px-2 py-1 text-[11px] bg-white border border-[#d4d4d4] rounded font-mono-num"
                                >
                                  {preview.years.map((y) => (
                                    <option key={y} value={y}>
                                      {y}
                                    </option>
                                  ))}
                                </select>
                              )}
                              <button
                                type="button"
                                disabled={publishing}
                                onClick={() => setPublishYearFilter('all')}
                                className={`px-2.5 py-1.5 rounded border text-[11px] font-medium cursor-pointer ${
                                  publishYearFilter === 'all'
                                    ? 'bg-[#6b1024] text-white border-[#6b1024]'
                                    : 'bg-white text-neutral-700 border-[#d4d4d4] hover:bg-[#f4f4f4]'
                                }`}
                              >
                                Todos ({preview.years[0]}–{preview.years[preview.years.length - 1]})
                              </button>
                            </div>
                          </div>
                        )}

                        {publishProgress && (
                          <div className="space-y-1.5 pt-1">
                            <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-700">
                              <span className="truncate">{publishProgress.status}</span>
                              <span className="font-mono-num font-semibold shrink-0">
                                {publishProgress.pct}%
                              </span>
                            </div>
                            <div className="h-2 w-full bg-[#efefef] rounded-full overflow-hidden">
                              <div
                                className="h-full bg-[#6b1024] transition-all duration-200"
                                style={{ width: `${publishProgress.pct}%` }}
                              />
                            </div>
                          </div>
                        )}

                        <div className="flex justify-end gap-2 pt-2">
                          {publishing ? (
                            <button
                              type="button"
                              onClick={() => {
                                cancelUploadRef.current = true;
                                setPublishProgress((prev) =>
                                  prev ? { ...prev, status: 'Cancelando após o lote atual...' } : prev,
                                );
                              }}
                              className="px-3.5 py-2 text-xs font-medium text-[#6b1024] border border-[#e5c6cd] hover:bg-[#faf4f5] rounded cursor-pointer"
                            >
                              Cancelar envio
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setPreview(null);
                                setSelectedFile(null);
                              }}
                              className="px-3.5 py-2 text-xs font-medium text-neutral-700 border border-[#d4d4d4] hover:bg-[#f4f4f4] rounded cursor-pointer"
                            >
                              Cancelar
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={publishing || preview.rowsValid === 0}
                            onClick={handlePublish}
                            className="px-4 py-2 text-xs font-medium text-white bg-[#6b1024] hover:bg-[#54091b] disabled:opacity-50 rounded transition-colors cursor-pointer"
                          >
                            {publishing
                              ? 'Publicando...'
                              : scope === 'brasil_completo'
                                ? 'Publicar Brasil completo'
                                : 'Publicar no banco de dados'}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {tab === 'guides' && (
                <div className="space-y-5">
                  <div>
                    <h3 className="font-display text-sm font-semibold text-neutral-900 mb-2">
                      Modelos de CSV prontos
                    </h3>
                    <p className="text-xs text-neutral-600 mb-3 leading-relaxed">
                      Baixe um modelo com separador ponto e vírgula (<span className="font-mono-num">;</span>),
                      código IBGE padronizado (2 dígitos para estado, 6 dígitos para município) e
                      colunas opcionais de demografia e sazonalidade.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => downloadTextFile('modelo_brasil.csv', CSV_TEMPLATE_BRASIL)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-neutral-800 bg-[#fafafa] hover:bg-[#efefef] border border-[#d9d9d9] rounded cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Baixar modelo Brasil (Estados)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadTextFile('modelo_municipios_uf.csv', CSV_TEMPLATE_MUNICIPIOS)
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-neutral-800 bg-[#fafafa] hover:bg-[#efefef] border border-[#d9d9d9] rounded cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Baixar modelo Municípios (UF)</span>
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <h3 className="font-display text-sm font-semibold text-neutral-900">
                        Consulta SQL — Base dos Dados (Google BigQuery)
                      </h3>
                      <button
                        type="button"
                        onClick={() => handleCopy('sql', BIGQUERY_SQL_SNIPPET)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-neutral-700 border border-[#d9d9d9] rounded hover:bg-[#f4f4f4] cursor-pointer"
                      >
                        {copiedKey === 'sql' ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-700" />
                            <span>Copiado</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copiar SQL</span>
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="p-3 bg-neutral-900 text-neutral-100 rounded text-[11px] font-mono-num overflow-x-auto leading-relaxed">
                      {BIGQUERY_SQL_SNIPPET}
                    </pre>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <h3 className="font-display text-sm font-semibold text-neutral-900">
                        Script Python — Microdados SIM/DATASUS (PySUS)
                      </h3>
                      <button
                        type="button"
                        onClick={() => handleCopy('py', PYTHON_PYSUS_SNIPPET)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-neutral-700 border border-[#d9d9d9] rounded hover:bg-[#f4f4f4] cursor-pointer"
                      >
                        {copiedKey === 'py' ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-700" />
                            <span>Copiado</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copiar Python</span>
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="p-3 bg-neutral-900 text-neutral-100 rounded text-[11px] font-mono-num overflow-x-auto leading-relaxed">
                      {PYTHON_PYSUS_SNIPPET}
                    </pre>
                  </div>
                </div>
              )}

              {tab === 'manage' && (
                <div className="space-y-5">
                  {/* Methodological settings */}
                  <div className="p-4 bg-[#fafafa] border border-[#e5e5e5] rounded space-y-3">
                    <h3 className="font-display text-sm font-semibold text-neutral-900">
                      Notas metodológicas e ano padrão
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] text-neutral-600 mb-1">
                          Anos preliminares (separados por vírgula)
                        </label>
                        <input
                          type="text"
                          value={prelimYearsDraft}
                          onChange={(e) => setPrelimYearsDraft(e.target.value)}
                          className="w-full px-3 py-1.5 text-xs bg-white border border-[#d4d4d4] rounded font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-neutral-600 mb-1">
                          Ano inicial do mapa
                        </label>
                        <input
                          type="number"
                          value={defaultYearDraft}
                          onChange={(e) => setDefaultYearDraft(Number(e.target.value))}
                          className="w-full px-3 py-1.5 text-xs bg-white border border-[#d4d4d4] rounded font-mono-num"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] text-neutral-600 mb-1">
                        Nota sobre base populacional
                      </label>
                      <textarea
                        rows={2}
                        maxLength={600}
                        value={popNoteDraft}
                        onChange={(e) => setPopNoteDraft(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs bg-white border border-[#d4d4d4] rounded"
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={!manifest || savingSettings}
                        onClick={handleSaveSettings}
                        className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#6b1024] hover:bg-[#54091b] disabled:opacity-50 rounded cursor-pointer"
                      >
                        {savingSettings ? 'Salvando...' : 'Salvar notas'}
                      </button>
                    </div>
                  </div>

                  {/* Published UFs */}
                  <div>
                    <h3 className="font-display text-sm font-semibold text-neutral-900 mb-2">
                      UFs com dados municipais publicados
                    </h3>
                    {Object.keys(manifest?.availableUfs || {}).length === 0 ? (
                      <p className="text-xs text-neutral-500">Nenhuma base municipal publicada ainda.</p>
                    ) : (
                      <div className="border border-[#e5e5e5] rounded divide-y divide-[#efefef]">
                        {Object.entries(manifest!.availableUfs).map(([ufCode, info]) => (
                          <div
                            key={ufCode}
                            className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                          >
                            <div>
                              <span className="font-semibold text-neutral-900">
                                {info.sigla} — {info.name}
                              </span>
                              <span className="text-neutral-500 ml-2 font-mono-num">
                                {info.municipalCount} mun · {info.years.length} ano(s)
                              </span>
                            </div>
                            {confirmDeleteKey === `uf:${ufCode}` ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteUf(ufCode)}
                                  className="px-2 py-1 text-[11px] bg-[#6b1024] text-white rounded cursor-pointer"
                                >
                                  Confirmar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteKey(null)}
                                  className="px-2 py-1 text-[11px] border border-[#d4d4d4] rounded cursor-pointer"
                                >
                                  Cancelar
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteKey(`uf:${ufCode}`)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-neutral-600 hover:text-[#6b1024] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Remover</span>
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Published Brasil Years */}
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div>
                        <h3 className="font-display text-sm font-semibold text-neutral-900">
                          Anos publicados — Brasil (Estados)
                        </h3>
                        {manifest && manifest.years.length > 0 && (
                          <p className="text-[11px] text-neutral-500 font-mono-num">
                            Faixa registrada no banco: {manifest.years[0]}–
                            {manifest.years[manifest.years.length - 1]} ({manifest.years.length}{' '}
                            ano(s))
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={syncingYears}
                        onClick={handleSyncYears}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium text-neutral-800 bg-[#fafafa] hover:bg-[#efefef] border border-[#d4d4d4] disabled:opacity-50 rounded cursor-pointer"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${syncingYears ? 'animate-spin' : ''}`}
                        />
                        <span>{syncingYears ? 'Verificando...' : 'Sincronizar anos do slider'}</span>
                      </button>
                    </div>
                    {Object.keys(brasilData).length === 0 ? (
                      <p className="text-xs text-neutral-500">Nenhum ano estadual publicado ainda.</p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {Object.keys(brasilData)
                          .map(Number)
                          .sort((a, b) => a - b)
                          .map((yr) => (
                            <div
                              key={yr}
                              className="inline-flex items-center gap-2 px-2.5 py-1 bg-[#fafafa] border border-[#e5e5e5] rounded text-xs font-mono-num"
                            >
                              <span>{yr}</span>
                              {confirmDeleteKey === `br:${yr}` ? (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteBrYear(yr)}
                                  className="text-[10px] font-sans font-semibold text-[#6b1024] underline cursor-pointer"
                                >
                                  Excluir
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteKey(`br:${yr}`)}
                                  className="text-neutral-400 hover:text-[#6b1024] cursor-pointer"
                                  aria-label={`Remover ano ${yr}`}
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          ))}
                      </div>
                    )}
                  </div>

                  {/* Upload logs */}
                  <div>
                    <h3 className="font-display text-sm font-semibold text-neutral-900 mb-2">
                      Histórico recente de atualizações
                    </h3>
                    {loadingMeta ? (
                      <p className="text-xs text-neutral-500">Carregando histórico...</p>
                    ) : logs.length === 0 ? (
                      <p className="text-xs text-neutral-500">Nenhum registro de upload ainda.</p>
                    ) : (
                      <div className="overflow-x-auto border border-[#e5e5e5] rounded">
                        <table className="w-full text-xs">
                          <thead className="bg-[#fafafa] text-neutral-600">
                            <tr>
                              <th className="px-3 py-2 text-left font-medium">Arquivo / Ação</th>
                              <th className="px-3 py-2 text-left font-medium">Escopo</th>
                              <th className="px-3 py-2 text-left font-medium">Anos</th>
                              <th className="px-3 py-2 text-right font-medium">Linhas</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#f0f0f0]">
                            {logs.map((log) => (
                              <tr key={log.id}>
                                <td className="px-3 py-2 text-neutral-800">{log.fileName}</td>
                                <td className="px-3 py-2 text-neutral-600">{log.scope}</td>
                                <td className="px-3 py-2 font-mono-num text-neutral-600">
                                  {log.years.join(', ')}
                                </td>
                                <td className="px-3 py-2 font-mono-num text-right text-neutral-700">
                                  {log.rowsProcessed}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {tab === 'admins' && (
                <div className="space-y-4">
                  <div className="p-3.5 bg-[#fafafa] border border-[#e5e5e5] rounded text-xs text-neutral-700">
                    Proprietário principal:{' '}
                    <strong className="font-mono-num">{BOOTSTRAPPED_OWNER_EMAIL}</strong>
                  </div>

                  {adminActionMsg && (
                    <div
                      className={`px-3 py-2 text-xs rounded border ${
                        adminActionMsg.type === 'ok'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : 'bg-[#faf4f5] border-[#e5c6cd] text-[#6b1024]'
                      }`}
                    >
                      {adminActionMsg.text}
                    </div>
                  )}

                  <form
                    onSubmit={handleAddAdmin}
                    className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end"
                  >
                    <div>
                      <label className="block text-[11px] text-neutral-600 mb-1">UID do usuário</label>
                      <input
                        required
                        type="text"
                        value={newAdminUid}
                        onChange={(e) => setNewAdminUid(e.target.value)}
                        placeholder="UID Firebase"
                        className="w-full px-2.5 py-2 text-xs border border-[#d4d4d4] rounded font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-neutral-600 mb-1">E-mail verificado</label>
                      <input
                        required
                        type="email"
                        value={newAdminEmail}
                        onChange={(e) => setNewAdminEmail(e.target.value)}
                        placeholder="nome@dominio.com"
                        className="w-full px-2.5 py-2 text-xs border border-[#d4d4d4] rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-neutral-600 mb-1">Nome (opcional)</label>
                      <input
                        type="text"
                        value={newAdminName}
                        onChange={(e) => setNewAdminName(e.target.value)}
                        placeholder="Colaborador"
                        className="w-full px-2.5 py-2 text-xs border border-[#d4d4d4] rounded"
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-3.5 py-2 text-xs font-medium text-white bg-[#6b1024] hover:bg-[#54091b] rounded cursor-pointer"
                    >
                      Adicionar admin
                    </button>
                  </form>

                  <div className="border border-[#e5e5e5] rounded divide-y divide-[#efefef]">
                    {loadingMeta ? (
                      <div className="p-3 text-xs text-neutral-500">Carregando...</div>
                    ) : admins.length === 0 ? (
                      <div className="p-3 text-xs text-neutral-500">
                        Nenhum administrador adicional cadastrado.
                      </div>
                    ) : (
                      admins.map((a) => (
                        <div
                          key={a.uid}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                        >
                          <div>
                            <div className="font-medium text-neutral-900">
                              {a.displayName || a.email}
                            </div>
                            <div className="text-[11px] text-neutral-500 font-mono-num">
                              {a.email} · {a.uid}
                            </div>
                          </div>
                          {a.uid !== user.uid && (
                            <button
                              type="button"
                              onClick={() => handleRemoveAdmin(a.uid)}
                              className="text-[11px] text-neutral-500 hover:text-[#6b1024] cursor-pointer"
                            >
                              Remover
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
