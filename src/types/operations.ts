export type DatasetKey = 'equipes' | 'incidentes' | 'gmg' | 'transformadores';

export type SourceType = 'local_file' | 'upload' | 'external_url';

export interface SourceManifestItem {
  key: DatasetKey;
  label: string;
  fileName: string;
  exists: boolean;
  size: number;
  mtimeMs: number;
  hash: string;
  updatedIso: string;
}

export interface EquipeRecord {
  id: string;
  idFunc: string;
  funcionario: string;
  cargo: string;
  funcao: string;
  situacao: string;
  escala: string;
  uf: string;
  cidadeAtuacao: string;
  macroarea: string;
  filial: string;
  segmento: string;
  colabCapitalInterior: string;
  email: string;
  notebookDesktop: string;
  linhaCorp: string;
  telefonePart: string;
  veiculoModelo: string;
  veiculoTipo: string;
  veiculoTipoNecessario: string;
  veiculoPlaca: string;
  veiculoAno: string;
  obsSup: string;
  cartaoGmg: string;
  gmgPortatil: string;
  matrGenesys: string;
  senhaGenesys: string;
  statusGenesys: string;
  autenticadorGenesys: string;
  motivoNaoUtilizacaoGenesys: string;
  dataChecagem: string;
  cont: string;
  // Optional legacy fields retained for backward compatibility with cached/older rows
  projeto?: string;
  cm?: string;
  idTel?: string;
  atividade?: string;
  tecnico?: string;
  sap?: string;
  tel1?: string;
  tel2?: string;
  imei?: string;
  possuiComputador?: string;
  numAtivo?: string;
  fabricanteComputador?: string;
  modeloComputador?: string;
  observacoes?: string;
  sgaKitVeicular?: string;
  sgaKitCccs?: string;
  sgaBombaAbast?: string;
  treinamentoNr20?: string;
  bandejaContencao?: string;
}

export interface IncidenteRecord {
  id: string;
  sequencia: string;
  cnl: string;
  sigla: string;
  localidadeNome: string;
  areaCodigo: string;
  areaNome: string;
  ddd: string;
  dataCriacao: string;
  dataEncerramento: string;
  prioridade: string;
  severidade: string;
  alarme: string;
  tipoAlarme: string;
  tipoFalha: string;
  tipoAfetacao: string;
  tipoSite: string;
  coord: string;
  uf: string;
  tempoTelDias: number;
  prioridadesLabel: string;
  prazo: string;
  hora: number;
  duracao: string;
  duracaoMinutos: number;
  dataBaixa: string;
  grupoResponsavel?: string;
  planta?: string;
  prazoData?: string;
  tipoPagamento?: string;
  reincidente?: string;
  ocorrenciasRecorrentes?: number;
  cm?: string;
  checkRelSite?: string;
}

export interface GmgRecord {
  id: string;
  cod: string;
  tipo: string;
  preco: string;
  uf: string;
  site: string;
  sigla: string;
  cmCadastrado: string;
  cmCidade: string;
  cm2: string;
  municipio: string;
  endereco: string;
  kva: string;
  capacidadeTanque: string;
  fabricante: string;
  gradeProtecao: string;
  anoAtivacao: string;
  dataAtivacao: string;
  statusGmg: string;
  falha: string;
  observacaoGeral: string;
  horimetro: string;
  mesAnoBateria: string;
  sensorOleoAgua: string;
  parametrizacaoUsca: string;
  progUscaSeg: string;
  progUscaTer: string;
  progUscaQua: string;
  progUscaQui: string;
  progUscaSex: string;
  historicoPartidas30d: string;
  statusAlarmistica: string;
  autonBb: string;
  tempoDeslocTec: string;
  cronogramaTestesCarga: string;
  dataExecucao: string;
  tecnico: string;
  apoioRemoto: string;
  cmTel: string;
  ufTel: string;
  statusGeral: string;
  statusAtualFunc: string;
  obsAtualFunc: string;
  acaoAtualFunc: string;
  numOs: string;
  dataPrevCorretivaFunc: string;
  statusAtualAlarmistica: string;
  obsAtualAlarmistica: string;
  acaoAtualAlarmistica: string;
  dataPrevCorretivaAlarm: string;
}

export interface TransformadorRecord {
  id: string;
  uf: string;
  localidade: string;
  siteArmazenamento: string;
  descricaoTrafo: string;
  potenciaKva: string;
  tensaoPrimaria: string;
  status: string;
  observacao: string;
  marcado: boolean;
}

export type DatasetRowMap = {
  equipes: EquipeRecord;
  incidentes: IncidenteRecord;
  gmg: GmgRecord;
  transformadores: TransformadorRecord;
};

export interface DatasetMetaDoc {
  ownerId: string;
  workspaceId: string;
  datasetKey: DatasetKey;
  sourceName: string;
  sourceType: SourceType;
  sourceHash: string;
  externalUrl: string;
  rowCount: number;
  chunkCount: number;
  headers: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedAtMs?: number;
}

export interface WorkspaceDoc {
  ownerId: string;
  name: string;
  autoSync: boolean;
  status: 'active' | 'archived';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SyncLogItem {
  id: string;
  ownerId: string;
  workspaceId: string;
  datasetKey: DatasetKey;
  action: 'auto_sync' | 'manual_upload' | 'url_sync' | 'row_edit' | 'row_add';
  summary: string;
  rowCount: number;
  createdAtMs: number;
}

export type FailureAnalysisContextType = 'incidente' | 'gmg' | 'transformador' | 'manual';

export type FailureAnalysisUrgency = 'CRITICO' | 'ALTO' | 'MODERADO' | 'PREVENTIVO';

export interface FailureAnalysisRequest {
  contextType: FailureAnalysisContextType;
  equipmentType: string;
  failureType: string;
  alarmType: string;
  alarmDescription: string;
  affectation?: string;
  severity?: string;
  siteInfo?: string;
  fieldNotes?: string;
}

export interface FailureAnalysisStep {
  passo: number;
  acao: string;
  verificacao: string;
}

export interface FailureAnalysisPreventivePlan {
  periodicidade: string;
  focoPreventivo: string;
  acoesPreventivas: string[];
}

export interface FailureAnalysisResult {
  resumoDiagnostico: string;
  nivelUrgencia: FailureAnalysisUrgency;
  causasProvaveis: string[];
  planoAcaoCampo: FailureAnalysisStep[];
  ferramentasEpis: string[];
  precaucoesSeguranca: string;
  criterioValidacao: string;
  manutencaoPreventiva?: FailureAnalysisPreventivePlan;
}

export interface FailureAnalysisResponse {
  analysis: FailureAnalysisResult;
  model: string;
  analyzedAt: string;
}

