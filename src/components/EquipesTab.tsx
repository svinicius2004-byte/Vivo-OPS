import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  CloudUpload,
  Download,
  Edit3,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  Truck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import type { EquipeRecord } from '../types/operations';
import { exportRowsToCsv } from '../utils/parsers';
import { HorizontalRankedBars } from './AnalyticsCharts';
import { MultiSelectFilter } from './MultiSelectFilter';

const PAGE_SIZE = 50;

function toggleItem<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

function hasMark(val: string | undefined): boolean {
  const v = (val || '').trim().toUpperCase();
  return Boolean(v && v !== '-' && v !== 'NÃO' && v !== 'NAO' && v !== '0');
}

function getIdFunc(row: EquipeRecord): string {
  return row.idFunc || row.idTel || '';
}

function getFuncionario(row: EquipeRecord): string {
  return row.funcionario || row.tecnico || '';
}

function getCargo(row: EquipeRecord): string {
  return row.cargo || row.atividade || '';
}

function getFuncao(row: EquipeRecord): string {
  return row.funcao || row.atividade || '';
}

function getCm(row: EquipeRecord): string {
  return row.cm || row.macroarea || '';
}

function getFilial(row: EquipeRecord): string {
  return row.filial || '';
}

function getSegmento(row: EquipeRecord): string {
  return row.segmento || row.projeto || '';
}

function getLinhaCorp(row: EquipeRecord): string {
  return row.linhaCorp || row.tel1 || '';
}

function getTelefonePart(row: EquipeRecord): string {
  return row.telefonePart || row.tel2 || '';
}

function getObs(row: EquipeRecord): string {
  return row.obsSup || row.observacoes || '';
}

function normalizeText(val: string | undefined): string {
  return (val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
}

function isPosicaoAContratar(row: EquipeRecord): boolean {
  const fields = `${normalizeText(getIdFunc(row))} ${normalizeText(getFuncionario(row))} ${normalizeText(row.situacao)}`;
  return (
    fields.includes('CONTRATAR') ||
    fields.includes('VAGA') ||
    fields.includes('REPOR') ||
    fields.includes('EM ABERTO')
  );
}

function isAfastadoOuInativo(row: EquipeRecord): boolean {
  const fields = `${normalizeText(getFuncionario(row))} ${normalizeText(row.situacao)}`;
  return (
    fields.includes('AFASTAD') ||
    fields.includes('ATESTAD') ||
    fields.includes('INATIV') ||
    fields.includes('LICENC') ||
    fields.includes('FERIAS')
  );
}

function hasAssignedVehicleValue(val: string | undefined): boolean {
  const v = normalizeText(val);
  return Boolean(
    v &&
      v !== '-' &&
      v !== 'NAO' &&
      v !== 'N/A' &&
      v !== 'PENDENTE' &&
      v !== 'SEM VEICULO' &&
      v !== 'AGUARDANDO'
  );
}

function hasVeiculo(row: EquipeRecord): boolean {
  return (
    hasAssignedVehicleValue(row.veiculoPlaca) ||
    hasAssignedVehicleValue(row.veiculoModelo) ||
    hasAssignedVehicleValue(row.veiculoTipo)
  );
}

function isGenesysOk(row: EquipeRecord): boolean {
  const s = (row.statusGenesys || '').trim().toUpperCase();
  if (!s) return false;
  return s === 'OK' || s.startsWith('OK ') || s.startsWith('OK/') || s === 'SIM' || s === 'ATIVO';
}

function isGenesysNok(row: EquipeRecord): boolean {
  const s = (row.statusGenesys || '').trim().toUpperCase();
  if (!s) return false;
  return s.includes('NOK') || s === 'NÃO' || s === 'NAO' || s.includes('PEND');
}

function createEmptyEquipeDraft(): EquipeRecord {
  return {
    id: `eq_new_${Date.now()}`,
    idFunc: '',
    funcionario: '',
    cargo: '',
    funcao: '',
    situacao: 'ATIVO',
    escala: '',
    uf: 'MT',
    cidadeAtuacao: '',
    macroarea: '',
    cm: '',
    filial: '',
    segmento: 'VCO',
    colabCapitalInterior: '',
    email: '',
    notebookDesktop: '',
    linhaCorp: '',
    telefonePart: '',
    veiculoModelo: '',
    veiculoTipo: '',
    veiculoTipoNecessario: '',
    veiculoPlaca: '',
    veiculoAno: '',
    obsSup: '',
    cartaoGmg: '',
    gmgPortatil: '',
    matrGenesys: '',
    senhaGenesys: '',
    statusGenesys: '',
    autenticadorGenesys: '',
    motivoNaoUtilizacaoGenesys: '',
    dataChecagem: '',
    cont: '',
  };
}

function normalizeEquipeDraft(row: EquipeRecord): EquipeRecord {
  return {
    ...row,
    idFunc: getIdFunc(row),
    funcionario: getFuncionario(row),
    cargo: getCargo(row),
    funcao: getFuncao(row),
    situacao: row.situacao || '',
    escala: row.escala || '',
    uf: row.uf || '',
    cidadeAtuacao: row.cidadeAtuacao || '',
    macroarea: getCm(row),
    cm: getCm(row),
    filial: getFilial(row),
    segmento: getSegmento(row),
    colabCapitalInterior: row.colabCapitalInterior || '',
    email: row.email || '',
    notebookDesktop: row.notebookDesktop || row.possuiComputador || '',
    linhaCorp: getLinhaCorp(row),
    telefonePart: getTelefonePart(row),
    veiculoModelo: row.veiculoModelo || '',
    veiculoTipo: row.veiculoTipo || '',
    veiculoTipoNecessario: row.veiculoTipoNecessario || '',
    veiculoPlaca: row.veiculoPlaca || '',
    veiculoAno: row.veiculoAno || '',
    obsSup: getObs(row),
    cartaoGmg: row.cartaoGmg || '',
    gmgPortatil: row.gmgPortatil || '',
    matrGenesys: row.matrGenesys || '',
    senhaGenesys: row.senhaGenesys || '',
    statusGenesys: row.statusGenesys || '',
    autenticadorGenesys: row.autenticadorGenesys || '',
    motivoNaoUtilizacaoGenesys: row.motivoNaoUtilizacaoGenesys || '',
    dataChecagem: row.dataChecagem || '',
    cont: row.cont || '',
  };
}

export function EquipesTab({
  rows,
  onSaveRow,
  onAddRow,
  onUploadFile,
}: {
  rows: EquipeRecord[];
  onSaveRow: (index: number, updated: EquipeRecord, summary: string) => Promise<void>;
  onAddRow: (created: EquipeRecord, summary: string) => Promise<void>;
  onUploadFile: (file: File) => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [ufFilters, setUfFilters] = useState<string[]>([]);
  const [cmFilters, setCmFilters] = useState<string[]>([]);
  const [filialFilters, setFilialFilters] = useState<string[]>([]);
  const [segmentoFilters, setSegmentoFilters] = useState<string[]>([]);
  const [funcaoFilters, setFuncaoFilters] = useState<string[]>([]);
  const [situacaoFilters, setSituacaoFilters] = useState<string[]>([]);
  const [visaoFilters, setVisaoFilters] = useState<string[]>([]);
  const [page, setPage] = useState(1);

  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [draft, setDraft] = useState<EquipeRecord | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);

  const ufs = useMemo(
    () => Array.from(new Set(rows.map((r) => r.uf).filter(Boolean))).sort(),
    [rows]
  );

  const cms = useMemo(
    () => Array.from(new Set(rows.map((r) => getCm(r)).filter(Boolean))).sort(),
    [rows]
  );

  const filiais = useMemo(
    () => Array.from(new Set(rows.map((r) => getFilial(r)).filter(Boolean))).sort(),
    [rows]
  );

  const segmentos = useMemo(
    () => Array.from(new Set(rows.map((r) => getSegmento(r)).filter(Boolean))).sort(),
    [rows]
  );

  const funcoes = useMemo(
    () => Array.from(new Set(rows.map((r) => getFuncao(r) || getCargo(r)).filter(Boolean))).sort(),
    [rows]
  );

  const situacoes = useMemo(
    () => Array.from(new Set(rows.map((r) => r.situacao).filter(Boolean))).sort(),
    [rows]
  );

  const filteredWithIndex = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .map((row, index) => ({ row, index }))
      .filter(({ row }) => {
        const cm = getCm(row) || 'Sem CM';
        const filial = getFilial(row) || 'Sem filial';
        const seg = getSegmento(row) || 'Sem segmento';
        const funcao = getFuncao(row) || getCargo(row) || 'Não definida';
        const sit = row.situacao || 'Não informada';

        if (ufFilters.length > 0 && !ufFilters.includes(row.uf)) return false;
        if (cmFilters.length > 0 && !cmFilters.includes(cm)) return false;
        if (filialFilters.length > 0 && !filialFilters.includes(filial)) return false;
        if (segmentoFilters.length > 0 && !segmentoFilters.includes(seg)) return false;
        if (funcaoFilters.length > 0 && !funcaoFilters.includes(funcao)) return false;
        if (situacaoFilters.length > 0 && !situacaoFilters.includes(sit)) return false;

        if (visaoFilters.length > 0) {
          const matchesVisao = visaoFilters.some((v) => {
            if (v === 'GENESYS_OK') return isGenesysOk(row);
            if (v === 'GENESYS_NOK') return isGenesysNok(row);
            if (v === 'COM_AUTENTICADOR') return hasMark(row.autenticadorGenesys);
            if (v === 'CARTAO_GMG') return hasMark(row.cartaoGmg);
            if (v === 'GMG_PORTATIL') return hasMark(row.gmgPortatil);
            if (v === 'COM_VEICULO') return hasVeiculo(row);
            if (v === 'A_CONTRATAR') return isPosicaoAContratar(row);
            if (v === 'AFASTADOS') return !isPosicaoAContratar(row) && isAfastadoOuInativo(row);
            return false;
          });
          if (!matchesVisao) return false;
        }

        if (!q) return true;
        return (
          getIdFunc(row).toLowerCase().includes(q) ||
          getFuncionario(row).toLowerCase().includes(q) ||
          getCargo(row).toLowerCase().includes(q) ||
          getFuncao(row).toLowerCase().includes(q) ||
          (row.situacao || '').toLowerCase().includes(q) ||
          (row.escala || '').toLowerCase().includes(q) ||
          (row.cidadeAtuacao || '').toLowerCase().includes(q) ||
          getCm(row).toLowerCase().includes(q) ||
          getFilial(row).toLowerCase().includes(q) ||
          getSegmento(row).toLowerCase().includes(q) ||
          (row.email || '').toLowerCase().includes(q) ||
          getLinhaCorp(row).toLowerCase().includes(q) ||
          getTelefonePart(row).toLowerCase().includes(q) ||
          (row.veiculoModelo || '').toLowerCase().includes(q) ||
          (row.veiculoTipo || '').toLowerCase().includes(q) ||
          (row.veiculoPlaca || '').toLowerCase().includes(q) ||
          (row.colabCapitalInterior || '').toLowerCase().includes(q) ||
          (row.notebookDesktop || '').toLowerCase().includes(q) ||
          (row.cartaoGmg || '').toLowerCase().includes(q) ||
          (row.gmgPortatil || '').toLowerCase().includes(q) ||
          (row.matrGenesys || '').toLowerCase().includes(q) ||
          (row.senhaGenesys || '').toLowerCase().includes(q) ||
          (row.statusGenesys || '').toLowerCase().includes(q) ||
          (row.autenticadorGenesys || '').toLowerCase().includes(q) ||
          (row.motivoNaoUtilizacaoGenesys || '').toLowerCase().includes(q) ||
          getObs(row).toLowerCase().includes(q)
        );
      });
  }, [
    rows,
    search,
    ufFilters,
    cmFilters,
    filialFilters,
    segmentoFilters,
    funcaoFilters,
    situacaoFilters,
    visaoFilters,
  ]);

  useEffect(() => {
    setPage(1);
  }, [
    search,
    ufFilters,
    cmFilters,
    filialFilters,
    segmentoFilters,
    funcaoFilters,
    situacaoFilters,
    visaoFilters,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredWithIndex.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredWithIndex.slice(start, start + PAGE_SIZE);
  }, [filteredWithIndex, safePage]);

  const metrics = useMemo(() => {
    const total = filteredWithIndex.length;
    const aContratar = filteredWithIndex.filter(({ row }) => isPosicaoAContratar(row)).length;
    const afastados = filteredWithIndex.filter(
      ({ row }) => !isPosicaoAContratar(row) && isAfastadoOuInativo(row)
    ).length;
    const ativos = Math.max(0, total - aContratar - afastados);
    const veiculos = filteredWithIndex.filter(({ row }) => hasVeiculo(row)).length;
    const cartaoGmg = filteredWithIndex.filter(({ row }) => hasMark(row.cartaoGmg)).length;
    const gmgPortatil = filteredWithIndex.filter(({ row }) => hasMark(row.gmgPortatil)).length;
    const genesysOk = filteredWithIndex.filter(({ row }) => isGenesysOk(row)).length;
    const genesysNok = filteredWithIndex.filter(({ row }) => isGenesysNok(row)).length;
    const comAutenticador = filteredWithIndex.filter(({ row }) =>
      hasMark(row.autenticadorGenesys)
    ).length;
    const genesysClassified = genesysOk + genesysNok;
    const genesysOkPct =
      genesysClassified > 0
        ? Math.round((genesysOk / genesysClassified) * 100)
        : total > 0
          ? Math.round((genesysOk / total) * 100)
          : 0;

    return {
      total,
      ativos,
      aContratar,
      afastados,
      veiculos,
      cartaoGmg,
      gmgPortatil,
      genesysOk,
      genesysNok,
      comAutenticador,
      genesysOkPct,
    };
  }, [filteredWithIndex]);

  const cmChart = useMemo(() => {
    const counts = new Map<string, number>();
    filteredWithIndex.forEach(({ row }) => {
      const key = getCm(row) || getFilial(row) || 'Sem CM';
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    return Array.from(counts.entries())
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8);
  }, [filteredWithIndex]);

  const funcaoChart = useMemo(() => {
    const counts = new Map<string, number>();
    filteredWithIndex.forEach(({ row }) => {
      const key = getFuncao(row) || getCargo(row) || 'Não definida';
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    return Array.from(counts.entries())
      .map(([label, value]) => ({
        label,
        value,
        colorClass: 'bg-slate-700 dark:bg-slate-400',
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8);
  }, [filteredWithIndex]);

  const hasActiveFilters =
    ufFilters.length > 0 ||
    cmFilters.length > 0 ||
    filialFilters.length > 0 ||
    segmentoFilters.length > 0 ||
    funcaoFilters.length > 0 ||
    situacaoFilters.length > 0 ||
    visaoFilters.length > 0 ||
    Boolean(search);

  const clearAllFilters = () => {
    setUfFilters([]);
    setCmFilters([]);
    setFilialFilters([]);
    setSegmentoFilters([]);
    setFuncaoFilters([]);
    setSituacaoFilters([]);
    setVisaoFilters([]);
    setSearch('');
  };

  const openEdit = (index: number, row: EquipeRecord) => {
    setIsNew(false);
    setEditingIndex(index);
    setDraft(normalizeEquipeDraft(row));
  };

  const openNew = () => {
    setIsNew(true);
    setEditingIndex(null);
    setDraft(createEmptyEquipeDraft());
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setSaving(true);
    try {
      const label = getFuncionario(draft) || getIdFunc(draft);
      if (isNew) {
        await onAddRow(draft, `Novo colaborador adicionado: ${label}`);
      } else if (editingIndex !== null) {
        await onSaveRow(editingIndex, draft, `Cadastro atualizado: ${label}`);
      }
      setDraft(null);
      setEditingIndex(null);
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    exportRowsToCsv(
      'equipes-vco-export.csv',
      filteredWithIndex.map(({ row }) => ({
        'ID FUNC.': getIdFunc(row),
        'FUNCIONÁRIO': getFuncionario(row),
        CARGO: getCargo(row),
        'FUNÇÃO': getFuncao(row),
        'SITUAÇÃO': row.situacao || '',
        ESCALA: row.escala || '',
        UF: row.uf || '',
        'CIDADE ATUAÇÃO': row.cidadeAtuacao || '',
        CM: getCm(row),
        FILIAL: getFilial(row),
        SEGMENTO: getSegmento(row),
        'Colab. Capital / Int.': row.colabCapitalInterior || '',
        'E-mail': row.email || '',
        'Notebook / Desktop': row.notebookDesktop || row.possuiComputador || '',
        'Linha Corp.': getLinhaCorp(row),
        'Telefone Part.': getTelefonePart(row),
        'VEÍCULO MODELO': row.veiculoModelo || '',
        'VEÍCULO TIPO': row.veiculoTipo || '',
        'VEÍCULO TIPO NECESSÁRIO': row.veiculoTipoNecessario || '',
        'VEÍCULO PLACA': row.veiculoPlaca || '',
        'VEÍCULO ANO': row.veiculoAno || '',
        'OBS. SUP.': getObs(row),
        'CARTÃO GMG': row.cartaoGmg || '',
        'GMG PORTÁTIL': row.gmgPortatil || '',
        'Matr. GENESYS': row.matrGenesys || '',
        'Senha GENESYS': row.senhaGenesys || '',
        'Status utilização OK/NOK GENESYS': row.statusGenesys || '',
        'Autenticador GENESYS': row.autenticadorGenesys || '',
        'Motivo da não utilização GENESYS': row.motivoNaoUtilizacaoGenesys || '',
        'Data checagem': row.dataChecagem || '',
        'Cont.': row.cont || '',
      }))
    );
  };

  return (
    <div className="space-y-6">
      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Relação Geral (Efetivo)</span>
            <Users className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          </div>
          <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {metrics.total.toLocaleString('pt-BR')}
          </p>
          <p className="mt-1 text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {metrics.ativos.toLocaleString('pt-BR')} ativos ·{' '}
            {metrics.aContratar.toLocaleString('pt-BR')} a contratar
            {metrics.afastados > 0 ? ` · ${metrics.afastados} afast.` : ''}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Posições em Aberto (A Contratar)</span>
            <UserMinus className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {metrics.aContratar.toLocaleString('pt-BR')}
          </p>
          <p className="mt-1 text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {metrics.afastados > 0
              ? `${metrics.afastados} afastados/inativos · somadas à relação geral`
              : 'Contabilizadas na relação geral'}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Frota & Apoio GMG</span>
            <Truck className="h-4 w-4 text-slate-600 dark:text-slate-300" />
          </div>
          <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {metrics.veiculos.toLocaleString('pt-BR')}
          </p>
          <p className="mt-1 text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {metrics.cartaoGmg} Cartão GMG · {metrics.gmgPortatil} GMG Portátil
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Status GENESYS (OK)</span>
            <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {metrics.genesysOkPct}%
          </p>
          <p className="mt-1 text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {metrics.genesysOk} OK · {metrics.genesysNok} NOK · {metrics.comAutenticador} Aut.
          </p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <HorizontalRankedBars
          title="Efetivo por CM"
          subtitle="Clique em um ou mais CMs para filtrar a tabela"
          items={cmChart}
          totalValue={filteredWithIndex.length}
          selectedLabels={cmFilters}
          onSelect={(label) => setCmFilters((prev) => toggleItem(prev, label))}
          onClear={() => setCmFilters([])}
        />
        <HorizontalRankedBars
          title="Distribuição por Função / Cargo"
          subtitle="Clique em uma ou mais funções para filtrar"
          items={funcaoChart}
          totalValue={filteredWithIndex.length}
          selectedLabels={funcaoFilters}
          onSelect={(label) => setFuncaoFilters((prev) => toggleItem(prev, label))}
          onClear={() => setFuncaoFilters([])}
        />
      </div>

      {/* Table Toolbar & Filters */}
      <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4 dark:border-slate-800">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar funcionário, ID FUNC., cargo, cidade, placa, GENESYS..."
                className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-900"
              />
            </div>

            <MultiSelectFilter
              variant="toolbar"
              accent="blue"
              prefix="UF"
              placeholder="Todos"
              options={ufs.map((u) => ({ value: u, label: u }))}
              selected={ufFilters}
              onChange={setUfFilters}
              className="min-w-[115px]"
            />

            <MultiSelectFilter
              variant="toolbar"
              accent="blue"
              prefix="CM"
              placeholder="Todos"
              options={cms.map((c) => ({ value: c, label: c }))}
              selected={cmFilters}
              onChange={setCmFilters}
              className="min-w-[135px]"
            />

            <MultiSelectFilter
              variant="toolbar"
              accent="blue"
              prefix="Filial"
              placeholder="Todas"
              options={filiais.map((f) => ({ value: f, label: f }))}
              selected={filialFilters}
              onChange={setFilialFilters}
              className="min-w-[135px]"
            />

            <MultiSelectFilter
              variant="toolbar"
              accent="blue"
              prefix="Segmento"
              placeholder="Todos"
              options={segmentos.map((s) => ({ value: s, label: s }))}
              selected={segmentoFilters}
              onChange={setSegmentoFilters}
              className="min-w-[135px]"
            />

            <MultiSelectFilter
              variant="toolbar"
              accent="blue"
              prefix="Função"
              placeholder="Todas"
              options={funcoes.map((f) => ({ value: f, label: f }))}
              selected={funcaoFilters}
              onChange={setFuncaoFilters}
              className="min-w-[165px]"
            />

            <MultiSelectFilter
              variant="toolbar"
              accent="blue"
              prefix="Situação"
              placeholder="Todas"
              options={situacoes.map((s) => ({ value: s, label: s }))}
              selected={situacaoFilters}
              onChange={setSituacaoFilters}
              className="min-w-[135px]"
            />

            <MultiSelectFilter
              variant="toolbar"
              accent="blue"
              prefix="Visão"
              placeholder="Todos"
              options={[
                { value: 'A_CONTRATAR', label: 'Em Aberto (A Contratar)' },
                { value: 'AFASTADOS', label: 'Afastados / Inativos' },
                { value: 'GENESYS_OK', label: 'GENESYS OK' },
                { value: 'GENESYS_NOK', label: 'GENESYS NOK / Pendente' },
                { value: 'COM_AUTENTICADOR', label: 'Com Autenticador GENESYS' },
                { value: 'CARTAO_GMG', label: 'Com Cartão GMG' },
                { value: 'GMG_PORTATIL', label: 'Com GMG Portátil' },
                { value: 'COM_VEICULO', label: 'Com Veículo Associado' },
              ]}
              selected={visaoFilters}
              onChange={setVisaoFilters}
              className="min-w-[165px]"
            />

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                Limpar filtros
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">
              <CloudUpload className="h-3.5 w-3.5" />
              Importar Planilha
              <input
                type="file"
                accept=".csv,.xlsx,.xlsm,.xls"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) await onUploadFile(file);
                }}
              />
            </label>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Download className="h-3.5 w-3.5" />
              Exportar CSV
            </button>

            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Novo Registro
            </button>
          </div>
        </div>

        {/* Dense Operational Table */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <th className="px-3.5 py-3">ID FUNC. / Situação</th>
                <th className="px-3.5 py-3">Funcionário / E-mail</th>
                <th className="px-3.5 py-3">Cargo / Função / Escala</th>
                <th className="px-3.5 py-3">Localização & Lotação</th>
                <th className="px-3.5 py-3">Contatos & TI</th>
                <th className="px-3.5 py-3">Veículo</th>
                <th className="px-3.5 py-3 text-center">GMG</th>
                <th className="px-3.5 py-3">GENESYS</th>
                <th className="px-3.5 py-3">Obs. Sup.</th>
                <th className="px-3.5 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {pagedRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={10}
                    className="px-4 py-10 text-center text-xs text-slate-500 dark:text-slate-400"
                  >
                    {rows.length === 0
                      ? 'Base de equipes limpa. Use "Importar Planilha" ou "Novo Registro" para carregar os dados.'
                      : 'Nenhum colaborador encontrado com os critérios atuais.'}
                  </td>
                </tr>
              ) : (
                pagedRows.map(({ row, index }) => {
                  const idFunc = getIdFunc(row);
                  const funcionario = getFuncionario(row);
                  const cargo = getCargo(row);
                  const funcao = getFuncao(row);
                  const cm = getCm(row);
                  const filial = getFilial(row);
                  const seg = getSegmento(row);
                  const linhaCorp = getLinhaCorp(row);
                  const telPart = getTelefonePart(row);
                  const obs = getObs(row);
                  const aContratar = isPosicaoAContratar(row);
                  const afastado = !aContratar && isAfastadoOuInativo(row);
                  const genOk = isGenesysOk(row);
                  const genNok = isGenesysNok(row);

                  return (
                    <tr
                      key={row.id}
                      className="align-top hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      <td className="whitespace-nowrap px-3.5 py-2.5">
                        <div className="font-mono text-[11px] font-medium tabular-nums text-slate-700 dark:text-slate-200">
                          {idFunc || '—'}
                        </div>
                        <span
                          className={`mt-1 inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            aContratar
                              ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                              : afastado
                                ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          }`}
                        >
                          {aContratar
                            ? normalizeText(row.situacao).includes('CONTRATAR') ||
                              normalizeText(row.situacao).includes('VAGA')
                              ? row.situacao
                              : 'A Contratar'
                            : afastado
                              ? row.situacao || 'Afastado'
                              : row.situacao || 'ATIVO'}
                        </span>
                      </td>

                      <td className="max-w-[230px] px-3.5 py-2.5">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {funcionario || (aContratar ? 'A Contratar' : 'Não informado')}
                        </div>
                        {row.email && (
                          <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {row.email}
                          </div>
                        )}
                        {row.colabCapitalInterior && (
                          <div className="mt-0.5 text-[10px] text-slate-400 dark:text-slate-500">
                            {row.colabCapitalInterior}
                          </div>
                        )}
                      </td>

                      <td className="max-w-[220px] px-3.5 py-2.5">
                        <div className="truncate font-medium text-slate-700 dark:text-slate-200" title={funcao || cargo}>
                          {funcao || cargo || '—'}
                        </div>
                        {cargo && cargo !== funcao && (
                          <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400" title={cargo}>
                            Cargo: {cargo}
                          </div>
                        )}
                        {row.escala && (
                          <div className="mt-0.5 text-[10px] text-slate-400 dark:text-slate-500">
                            Escala: {row.escala}
                          </div>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-3.5 py-2.5">
                        <div className="font-mono text-[11px] text-slate-700 dark:text-slate-200">
                          {row.uf || '—'}
                          {row.cidadeAtuacao ? ` · ${row.cidadeAtuacao}` : ''}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {[cm ? `CM: ${cm}` : '', filial && filial !== cm ? filial : '', seg]
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </div>
                      </td>

                      <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                        {linhaCorp || telPart || row.notebookDesktop || row.possuiComputador ? (
                          <>
                            {linhaCorp && <div>Corp: {linhaCorp}</div>}
                            {telPart && (
                              <div className="text-slate-500 dark:text-slate-400">Part: {telPart}</div>
                            )}
                            {(row.notebookDesktop || row.possuiComputador) && (
                              <div className="font-sans text-[10px] text-slate-400 dark:text-slate-500">
                                TI: {row.notebookDesktop || row.possuiComputador}
                              </div>
                            )}
                          </>
                        ) : (
                          <span className="font-sans text-slate-400">—</span>
                        )}
                      </td>

                      <td className="max-w-[190px] px-3.5 py-2.5 text-slate-600 dark:text-slate-300">
                        {row.veiculoModelo ||
                        row.veiculoTipo ||
                        row.veiculoPlaca ||
                        row.veiculoTipoNecessario ||
                        row.veiculoAno ? (
                          <div>
                            <div className="truncate font-medium">
                              {[row.veiculoModelo, row.veiculoTipo].filter(Boolean).join(' · ') || 'Veículo'}
                            </div>
                            <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                              {[row.veiculoPlaca, row.veiculoAno].filter(Boolean).join(' · ')}
                            </div>
                            {row.veiculoTipoNecessario && (
                              <div className="mt-0.5 truncate text-[10px] text-slate-400 dark:text-slate-500">
                                Nec.: {row.veiculoTipoNecessario}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-3.5 py-2.5 text-center">
                        <div className="flex flex-col items-center gap-0.5 text-[10px]">
                          <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                            Cartão:
                            {hasMark(row.cartaoGmg) ? (
                              row.cartaoGmg.trim().length > 3 ? (
                                <span className="font-mono font-medium text-emerald-700 dark:text-emerald-300">
                                  {row.cartaoGmg}
                                </span>
                              ) : (
                                <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                              )
                            ) : (
                              <Minus className="h-3 w-3 text-slate-300 dark:text-slate-700" />
                            )}
                          </span>
                          <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                            Port.:
                            {hasMark(row.gmgPortatil) ? (
                              row.gmgPortatil.trim().length > 3 ? (
                                <span className="font-mono font-medium text-emerald-700 dark:text-emerald-300">
                                  {row.gmgPortatil}
                                </span>
                              ) : (
                                <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                              )
                            ) : (
                              <Minus className="h-3 w-3 text-slate-300 dark:text-slate-700" />
                            )}
                          </span>
                        </div>
                      </td>

                      <td className="max-w-[220px] px-3.5 py-2.5">
                        {row.statusGenesys ||
                        row.matrGenesys ||
                        row.senhaGenesys ||
                        row.autenticadorGenesys ||
                        row.motivoNaoUtilizacaoGenesys ||
                        row.dataChecagem ||
                        row.cont ? (
                          <div>
                            <div className="flex flex-wrap items-center gap-1">
                              {row.statusGenesys && (
                                <span
                                  className={`inline-flex rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                    genOk
                                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                      : genNok
                                        ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                        : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                  }`}
                                >
                                  {row.statusGenesys}
                                </span>
                              )}
                              {row.matrGenesys && (
                                <span className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                                  Matr: {row.matrGenesys}
                                </span>
                              )}
                              {row.senhaGenesys && (
                                <span className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                                  Senha: {row.senhaGenesys}
                                </span>
                              )}
                            </div>
                            {(row.autenticadorGenesys || row.dataChecagem || row.cont) && (
                              <div className="mt-0.5 truncate text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                                {[
                                  row.autenticadorGenesys ? `Aut: ${row.autenticadorGenesys}` : '',
                                  row.dataChecagem ? `Chec: ${row.dataChecagem}` : '',
                                  row.cont ? `Cont: ${row.cont}` : '',
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </div>
                            )}
                            {row.motivoNaoUtilizacaoGenesys && (
                              <div
                                className="mt-0.5 truncate text-[10px] text-rose-600 dark:text-rose-400"
                                title={row.motivoNaoUtilizacaoGenesys}
                              >
                                {row.motivoNaoUtilizacaoGenesys}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      <td className="max-w-[180px] px-3.5 py-2.5">
                        {obs ? (
                          <div className="truncate text-[11px] text-slate-500 dark:text-slate-400" title={obs}>
                            {obs}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-3.5 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => openEdit(index, row)}
                          className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/50"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Editar
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {filteredWithIndex.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <span className="tabular-nums">
              Mostrando {((safePage - 1) * PAGE_SIZE + 1).toLocaleString('pt-BR')}–
              {Math.min(safePage * PAGE_SIZE, filteredWithIndex.length).toLocaleString('pt-BR')} de{' '}
              {filteredWithIndex.length.toLocaleString('pt-BR')} registros
            </span>
            {totalPages > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Anterior
                </button>
                <span className="px-2 tabular-nums">
                  Página {safePage} de {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Próxima
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Edit / Add Modal (All 31 Columns) */}
      {draft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]">
          <form
            onSubmit={handleSave}
            className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-lg border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                {isNew
                  ? 'Novo Colaborador (31 colunas)'
                  : `Editar: ${getFuncionario(draft) || getIdFunc(draft)}`}
              </h3>
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-5">
              {/* Group 1: Identificação & Lotação */}
              <div>
                <h4 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Identificação & Lotação
                </h4>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      ID FUNC.
                    </span>
                    <input
                      type="text"
                      value={draft.idFunc}
                      onChange={(e) => setDraft({ ...draft, idFunc: e.target.value })}
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="text-xs sm:col-span-2">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      FUNCIONÁRIO
                    </span>
                    <input
                      required
                      type="text"
                      value={draft.funcionario}
                      onChange={(e) => setDraft({ ...draft, funcionario: e.target.value })}
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      CARGO
                    </span>
                    <input
                      type="text"
                      value={draft.cargo}
                      onChange={(e) => setDraft({ ...draft, cargo: e.target.value })}
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      FUNÇÃO
                    </span>
                    <input
                      type="text"
                      value={draft.funcao}
                      onChange={(e) => setDraft({ ...draft, funcao: e.target.value })}
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      SITUAÇÃO
                    </span>
                    <input
                      type="text"
                      value={draft.situacao}
                      onChange={(e) => setDraft({ ...draft, situacao: e.target.value })}
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      ESCALA
                    </span>
                    <input
                      type="text"
                      value={draft.escala}
                      onChange={(e) => setDraft({ ...draft, escala: e.target.value })}
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      UF
                    </span>
                    <input
                      type="text"
                      value={draft.uf}
                      onChange={(e) => setDraft({ ...draft, uf: e.target.value })}
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      CIDADE ATUAÇÃO
                    </span>
                    <input
                      type="text"
                      value={draft.cidadeAtuacao}
                      onChange={(e) => setDraft({ ...draft, cidadeAtuacao: e.target.value })}
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      CM
                    </span>
                    <input
                      type="text"
                      value={draft.cm ?? draft.macroarea}
                      onChange={(e) =>
                        setDraft({ ...draft, cm: e.target.value, macroarea: e.target.value })
                      }
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      FILIAL
                    </span>
                    <input
                      type="text"
                      value={draft.filial}
                      onChange={(e) => setDraft({ ...draft, filial: e.target.value })}
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      SEGMENTO
                    </span>
                    <input
                      type="text"
                      value={draft.segmento}
                      onChange={(e) => setDraft({ ...draft, segmento: e.target.value })}
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="text-xs sm:col-span-3">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      Colab. Capital / Int.
                    </span>
                    <input
                      type="text"
                      value={draft.colabCapitalInterior}
                      onChange={(e) =>
                        setDraft({ ...draft, colabCapitalInterior: e.target.value })
                      }
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>
                </div>
              </div>

              {/* Group 2: Contatos & TI */}
              <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
                <h4 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Contatos & TI
                </h4>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      E-mail
                    </span>
                    <input
                      type="email"
                      value={draft.email}
                      onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      Notebook / Desktop
                    </span>
                    <input
                      type="text"
                      value={draft.notebookDesktop}
                      onChange={(e) => setDraft({ ...draft, notebookDesktop: e.target.value })}
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      Linha Corp.
                    </span>
                    <input
                      type="text"
                      value={draft.linhaCorp}
                      onChange={(e) => setDraft({ ...draft, linhaCorp: e.target.value })}
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      Telefone Part.
                    </span>
                    <input
                      type="text"
                      value={draft.telefonePart}
                      onChange={(e) => setDraft({ ...draft, telefonePart: e.target.value })}
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>
                </div>
              </div>

              {/* Group 3: Veículo & GMG */}
              <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
                <h4 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Veículo & Apoio GMG
                </h4>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      VEÍCULO MODELO
                    </span>
                    <input
                      type="text"
                      value={draft.veiculoModelo}
                      onChange={(e) => setDraft({ ...draft, veiculoModelo: e.target.value })}
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      VEÍCULO TIPO
                    </span>
                    <input
                      type="text"
                      value={draft.veiculoTipo}
                      onChange={(e) => setDraft({ ...draft, veiculoTipo: e.target.value })}
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      VEÍCULO TIPO NECESSÁRIO
                    </span>
                    <input
                      type="text"
                      value={draft.veiculoTipoNecessario}
                      onChange={(e) =>
                        setDraft({ ...draft, veiculoTipoNecessario: e.target.value })
                      }
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      VEÍCULO PLACA
                    </span>
                    <input
                      type="text"
                      value={draft.veiculoPlaca}
                      onChange={(e) => setDraft({ ...draft, veiculoPlaca: e.target.value })}
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      VEÍCULO ANO
                    </span>
                    <input
                      type="text"
                      value={draft.veiculoAno}
                      onChange={(e) => setDraft({ ...draft, veiculoAno: e.target.value })}
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      CARTÃO GMG
                    </span>
                    <input
                      type="text"
                      value={draft.cartaoGmg}
                      onChange={(e) => setDraft({ ...draft, cartaoGmg: e.target.value })}
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      GMG PORTÁTIL
                    </span>
                    <input
                      type="text"
                      value={draft.gmgPortatil}
                      onChange={(e) => setDraft({ ...draft, gmgPortatil: e.target.value })}
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="text-xs sm:col-span-2">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      OBS. SUP.
                    </span>
                    <input
                      type="text"
                      value={draft.obsSup}
                      onChange={(e) => setDraft({ ...draft, obsSup: e.target.value })}
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>
                </div>
              </div>

              {/* Group 4: GENESYS & Checagem */}
              <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
                <h4 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Acesso GENESYS & Checagem
                </h4>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      Matr. GENESYS
                    </span>
                    <input
                      type="text"
                      value={draft.matrGenesys}
                      onChange={(e) => setDraft({ ...draft, matrGenesys: e.target.value })}
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      Senha GENESYS
                    </span>
                    <input
                      type="text"
                      value={draft.senhaGenesys}
                      onChange={(e) => setDraft({ ...draft, senhaGenesys: e.target.value })}
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      Status utilização OK/NOK GENESYS
                    </span>
                    <input
                      type="text"
                      value={draft.statusGenesys}
                      onChange={(e) => setDraft({ ...draft, statusGenesys: e.target.value })}
                      placeholder="Ex: OK ou NOK"
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      Autenticador GENESYS
                    </span>
                    <input
                      type="text"
                      value={draft.autenticadorGenesys}
                      onChange={(e) =>
                        setDraft({ ...draft, autenticadorGenesys: e.target.value })
                      }
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      Data checagem
                    </span>
                    <input
                      type="text"
                      value={draft.dataChecagem}
                      onChange={(e) => setDraft({ ...draft, dataChecagem: e.target.value })}
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      Cont.
                    </span>
                    <input
                      type="text"
                      value={draft.cont}
                      onChange={(e) => setDraft({ ...draft, cont: e.target.value })}
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="text-xs sm:col-span-3">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      Motivo da não utilização GENESYS
                    </span>
                    <textarea
                      rows={2}
                      value={draft.motivoNaoUtilizacaoGenesys}
                      onChange={(e) =>
                        setDraft({ ...draft, motivoNaoUtilizacaoGenesys: e.target.value })
                      }
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>
                </div>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="rounded-md border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-md bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {saving ? 'Salvando...' : 'Salvar Alteração'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
