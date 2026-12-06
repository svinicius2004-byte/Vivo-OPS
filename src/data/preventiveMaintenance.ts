import type { IncidenteRecord } from '../types/operations';

export type PreventivePlaybookId =
  | 'hardware_radio'
  | 'energia_ac'
  | 'fcc_baterias'
  | 'gmg_usca'
  | 'climatizacao'
  | 'backhaul_tx'
  | 'comunicacao_supervisao'
  | 'qos_desempenho'
  | 'geral_site';

export interface PreventiveChecklistItem {
  tarefa: string;
  parametro: string;
}

export interface PreventivePlaybook {
  id: PreventivePlaybookId;
  titulo: string;
  curto: string;
  periodicidade: string;
  impacto: string;
  objetivo: string;
  sinaisAlerta: string[];
  checklist: PreventiveChecklistItem[];
  insumosFerramentas: string[];
}

export const PREVENTIVE_PLAYBOOKS: Record<PreventivePlaybookId, PreventivePlaybook> = {
  hardware_radio: {
    id: 'hardware_radio',
    titulo: 'Hardware de Rede, Rádios (RRU/BBU), Placas & Sincronismo',
    curto: 'Hardware / Rádio',
    periodicidade: 'Trimestral (sites concentradores) · Semestral (ponta)',
    impacto: 'Reduz travamentos de placa, degradação de VSWR e perda de sincronismo',
    objetivo:
      'Preservar integridade física de bastidores, conectores RF/CPRI, ventilação de BBU/RRU e referência de clock/GNSS.',
    sinaisAlerta: [
      'Reinicializações recorrentes de placas ou bloqueios intermitentes de TRX',
      'Alarmes de degradação de VSWR, RTWP elevado ou falha de módulo GNSS/sincronismo',
      'Acúmulo de poeira em filtros de sub-rack e superaquecimento de unidade banda base',
    ],
    checklist: [
      {
        tarefa: 'Limpeza de filtros e ventiladores da BBU/gabinete e verificação de fluxo de ar',
        parametro: 'Rotação nominal sem ruído mecânico e temperatura interna < 40 °C',
      },
      {
        tarefa: 'Inspeção de conectores RF/jumpers em torre/RRU e vedação com fita auto-fusão',
        parametro: 'VSWR ≤ 1,35:1 e ausência de infiltração ou oxidação',
      },
      {
        tarefa: 'Conferência de conectores ópticos CPRI/SFP e limpeza com caneta óptica',
        parametro: 'Potência óptica Rx/Tx dentro da janela do fabricante e sem erros CRC',
      },
      {
        tarefa: 'Verificação da antena GNSS, cabo coaxial e travamento de sincronismo (1PPS/PTP)',
        parametro: 'Satélites ≥ 6 visíveis e status Locked/Holdover normalizado',
      },
      {
        tarefa: 'Inspeção de aterramento do rack, barras equipotenciais e torque de alimentação -48 Vcc',
        parametro: 'Resistência de terra < 5 Ω (referência) e terminais sem aquecimento',
      },
    ],
    insumosFerramentas: [
      'Analisador de cabo/antena (VSWR)',
      'Power meter e caneta de limpeza óptica (LC/SC)',
      'Multímetro True-RMS e termovisor',
      'Fita auto-fusão, isolante UV e filtro sobressalente de BBU',
    ],
  },
  energia_ac: {
    id: 'energia_ac',
    titulo: 'Energia AC, Padrão de Entrada & Quadros Elétricos',
    curto: 'Energia AC',
    periodicidade: 'Bimestral (regiões rurais/instáveis) · Trimestral (urbano)',
    impacto: 'Previne desarmes intempestivos, queima de módulos retificadores e quedas por surto',
    objetivo:
      'Assegurar estabilidade da alimentação comercial, proteção contra surtos (DPS) e integridade térmica de conexões AC.',
    sinaisAlerta: [
      'Ocorrências frequentes de INFRA - AC - ANORMAL em horários de pico ou chuva',
      'Bandeirola vermelha em cartuchos de DPS ou aquecimento em disjuntor geral',
      'Desequilíbrio acentuado de tensão entre fases ou neutro com tensão elevada',
    ],
    checklist: [
      {
        tarefa: 'Termografia e reapertamento de bornes no QGBT, quadro de medição e barramentos',
        parametro: 'Sem pontos quentes (ΔT < 10 °C sobre ambiente) e sem oxidação',
      },
      {
        tarefa: 'Inspeção visual e teste de continuidade/status dos módulos DPS Classe I/II',
        parametro: '100% dos cartuchos com sinalização verde (operacional)',
      },
      {
        tarefa: 'Medição de tensões fase-fase, fase-neutro e neutro-terra sob carga do site',
        parametro: 'Variação ≤ ±5% da nominal e tensão neutro-terra < 3 Vca',
      },
      {
        tarefa: 'Verificação de vedação do padrão de entrada, eletrodutos e aterramento do QGBT',
        parametro: 'Ausência de umidade interna e disjuntores com curva compatível',
      },
    ],
    insumosFerramentas: [
      'Câmera termográfica e alicate amperímetro True-RMS',
      'Chaves isoladas 1000 V (NR-10) e torquímetro isolado',
      'Cartuchos DPS sobressalentes e EPIs classe NR-10',
    ],
  },
  fcc_baterias: {
    id: 'fcc_baterias',
    titulo: 'Fonte Retificadora (FCC) & Banco de Baterias',
    curto: 'FCC / Baterias',
    periodicidade: 'Trimestral (inspeção e flutuação) · Semestral (teste de autonomia)',
    impacto: 'Evita apagão imediato do site durante falhas rápidas da concessionária',
    objetivo:
      'Garantir redundância N+1 nos retificadores, equalização térmica/elétrica dos bancos e autonomia real preservada.',
    sinaisAlerta: [
      'Alarmes de INFRA - FCC ANORMAL ou falha de módulo retificador sem redundância',
      'Diferença de tensão > 0,3 V entre blocos de 12 V ou estufamento/sulfatação nos polos',
      'Queda do site poucos minutos após alarme de falha AC',
    ],
    checklist: [
      {
        tarefa: 'Medição individual da tensão de flutuação de cada bateria/bloco e temperatura',
        parametro: 'Flutuação 53,5–54,5 Vcc (sistema -48 V) e desvio ≤ 0,2 V entre monoblocos',
      },
      {
        tarefa: 'Limpeza de polos, verificação de interligações e aplicação de graxa protetora/vaselina',
        parametro: 'Sem zinabre, aquecimento ou folga mecânica nos barramentos',
      },
      {
        tarefa: 'Conferência da divisão de carga entre módulos retificadores e configuração LVD',
        parametro: 'Corrente equilibrada (±10%) entre retificadores e LVD calibrado',
      },
      {
        tarefa: 'Teste controlado de descarga (quando autorizado) ou análise de condutância/impedância',
        parametro: 'Autonomia compatível com a carga DC e sem queda abrupta de bloco',
      },
    ],
    insumosFerramentas: [
      'Analisador de baterias (condutância/resistência interna)',
      'Multímetro True-RMS e alicate amperímetro DC',
      'Escova não metálica, limpa-contatos e EPI dielétrico',
    ],
  },
  gmg_usca: {
    id: 'gmg_usca',
    titulo: 'Grupo Motor-Gerador (GMG), USCA & Transferência',
    curto: 'GMG / USCA',
    periodicidade: 'Mensal (partida e inspeção) · Semestral (troca de filtros/óleo conforme horímetro)',
    impacto: 'Elimina falhas de partida automática (INFRA - GMG COM DEF) em apagões prolongados',
    objetivo:
      'Manter motor diesel, bateria de partida, carregador, combustível e chave de transferência (QTA/USCA) aptos para partida automática.',
    sinaisAlerta: [
      'Alarme INFRA - GMG COM DEF, falha de partida ou bloqueio na USCA',
      'Bateria de partida com mais de 24 meses ou tensão em repouso < 12,4 V',
      'Vazamento de óleo/arrefecimento, correia frouxa ou diesel contaminado com água',
    ],
    checklist: [
      {
        tarefa: 'Verificação de nível e aspecto do óleo lubrificante, líquido de arrefecimento e diesel',
        parametro: 'Níveis entre mín./máx. e drenagem de água do filtro separador racor',
      },
      {
        tarefa: 'Inspeção da bateria de partida, carregador flutuador e cabos de arranque',
        parametro: 'Flutuação 13,5–13,8 V (12 V) ou 27,0–27,6 V (24 V) e queda na partida ≥ 10,2 V',
      },
      {
        tarefa: 'Teste de partida automática com transferência de carga (com acompanhamento NOC)',
        parametro: 'Tensão 220/380 V estabilizada, frequência 60 Hz (±0,5 Hz) e pressão de óleo OK',
      },
      {
        tarefa: 'Conferência dos sensores de óleo/temperatura, parametrização USCA e modo AUTO',
        parametro: 'USCA obrigatoriamente em modo Automático e sem alarmes latentes',
      },
    ],
    insumosFerramentas: [
      'Testador de bateria automotiva e multímetro',
      'Filtros de combustível/óleo, óleo lubrificante e líquido arrefecedor',
      'Kit de contenção ambiental (NR-20) e bacia aparadora',
    ],
  },
  climatizacao: {
    id: 'climatizacao',
    titulo: 'Climatização, Ar-Condicionado, Trocadores & Controle Térmico',
    curto: 'Climatização',
    periodicidade: 'Mensal (verão/regiões quentes) · Bimestral (padrão)',
    impacto: 'Previne desligamento térmico de rádios/retificadores e reduz degradação prematura de baterias',
    objetivo:
      'Assegurar troca térmica eficiente em shelters e gabinetes, alternância de máquinas (lead-lag) e desobstrução de drenos.',
    sinaisAlerta: [
      'Alarmes recorrentes de INFRA - ALTA TEMP. ou ALTA TEMP. no período da tarde',
      'Gelo na serpentina, compressor entrando em proteção térmica ou dreno entupido',
      'Diferencial térmico insuficiente entre retorno e insuflamento de ar',
    ],
    checklist: [
      {
        tarefa: 'Lavagem/substituição de filtros de ar, limpeza química de condensadora e evaporadora',
        parametro: 'ΔT entre retorno e insuflamento entre 8 °C e 14 °C',
      },
      {
        tarefa: 'Desobstrução da bandeja e mangueira de dreno e verificação de vedação do gabinete/shelter',
        parametro: 'Escoamento livre sem gotejamento interno sobre racks',
      },
      {
        tarefa: 'Medição de corrente de compressor/ventiladores e inspeção de capacitores/contatores',
        parametro: 'Corrente dentro da placa nominal do fabricante (sem sobrecarga)',
      },
      {
        tarefa: 'Teste do controlador de revezamento (lead-lag) e acionamento de emergência (free cooling)',
        parametro: 'Alternância automática ativa e set-point ajustado (23–25 °C)',
      },
    ],
    insumosFerramentas: [
      'Termômetro infravermelho / termo-higrômetro e alicate amperímetro',
      'Manifold (quando aplicável), produto limpador de serpentina e soprador',
      'Capacitores de partida e sensores NTC sobressalentes',
    ],
  },
  backhaul_tx: {
    id: 'backhaul_tx',
    titulo: 'Backhaul, Transmissão (TX), Fibra Óptica, Rádio Enlace & WDM',
    curto: 'Backhaul / TX',
    periodicidade: 'Trimestral (sites de agregação/anel) · Semestral (acesso)',
    impacto: 'Minimiza comutações de anel, atenuação óptica progressiva e interrupções de backhaul',
    objetivo:
      'Manter margem óptica adequada em enlaces WDM/IP, integridade de cordões/DIOs e alinhamento/SNR de enlaces de rádio.',
    sinaisAlerta: [
      'Eventos repetidos de ANEL COMUT., atenuação em linha/cliente WDM ou flaps de porta',
      'Queda de margem de potência óptica (Rx próximo ao limiar de sensibilidade)',
      'Degradação de RSL/SNR em enlaces micro-ondas durante chuva ou vento',
    ],
    checklist: [
      {
        tarefa: 'Auditoria de potência óptica Tx/Rx nas interfaces WDM, roteadores de acesso e switches',
        parametro: 'Margem óptica ≥ 4 dB acima do limiar mínimo de recepção',
      },
      {
        tarefa: 'Inspeção de DIOs, organização de cordões ópticos, raios de curvatura e limpeza de conectores',
        parametro: 'Sem dobras acentuadas, conectores limpos e identificação de pares atualizada',
      },
      {
        tarefa: 'Verificação de RSL, modulação adaptativa (ACM) e SNR em enlaces de rádio TX',
        parametro: 'RSL dentro de ±2 dB do projeto de link budget e zero erros BER',
      },
      {
        tarefa: 'Teste de redundância/comutação de proteção (ERPS/LAG/MPLS) em janela programada',
        parametro: 'Tempo de comutação dentro do SLA sem perda de supervisão',
      },
    ],
    insumosFerramentas: [
      'Power meter óptico, VFL (caneta laser) e microscópio/limpador óptico',
      'Cordões ópticos LC/SC monomodo e atenuadores sobressalentes',
      'Notebook com console serial/ETH para leitura de DDM/RSL',
    ],
  },
  comunicacao_supervisao: {
    id: 'comunicacao_supervisao',
    titulo: 'Comunicação de Gerência, NE Isolado & Supervisão Remota',
    curto: 'Supervisão / Gerência',
    periodicidade: 'Trimestral',
    impacto: 'Elimina perda de visibilidade operacional (sites cegos / NE Isolado) e atrasos de despacho',
    objetivo:
      'Assegurar continuidade do canal O&M/DCN, integridade de placas de supervisão ambiental e coleta de alarmes secos.',
    sinaisAlerta: [
      'Alarmes frequentes de NE ISOLADO, SEM GERENCIA ou SEM SUPERVISAO sem queda real de tráfego',
      'Alarmes secos de porta aberta, temperatura ou energia não reportando ao VCO',
    ],
    checklist: [
      {
        tarefa: 'Teste de conectividade DCN/O&M, latência e redundância de rota de gerência',
        parametro: 'Ping/SNMP estável com perda de pacotes 0%',
      },
      {
        tarefa: 'Simulação de contatos secos (AC, FCC, GMG, Alta Temp., Porta) junto ao NOC/VCO',
        parametro: '100% dos pontos mapeados sensibilizados e recebidos em tempo real',
      },
      {
        tarefa: 'Inspeção de cabos UTP/patch cords da placa de supervisão (SMU/EMU) e alimentação DC',
        parametro: 'Cabos crimpados sem oxidação e alimentação protegida pelo banco DC',
      },
    ],
    insumosFerramentas: [
      'Testador de cabo de rede, notebook e alicate crimpador',
      'Patch cords Cat6 e régua de bornes/contatos',
    ],
  },
  qos_desempenho: {
    id: 'qos_desempenho',
    titulo: 'Qualidade de Serviço (QoS), Desempenho & Capacidade',
    curto: 'QoS / Desempenho',
    periodicidade: 'Mensal (análise de KPIs) · Trimestral (auditoria física em sites saturados)',
    impacto: 'Reduz congestionamento de recursos (CAPALLOC), perda de pacotes e reclamações de cliente',
    objetivo:
      'Correlacionar alarmes de desempenho com gargalos físicos de enlace, interferência RF ou degradação de hardware.',
    sinaisAlerta: [
      'Congestionamento CAPALLOC recorrente em horários comerciais específicos',
      'Degradação simultânea de RSSI/RTWP sugerindo interferência externa ou PIM',
    ],
    checklist: [
      {
        tarefa: 'Revisão de utilização de banda no uplink/backhaul e erros de interface (CRC/Drops)',
        parametro: 'Ocupação em horário de pico < 80% e zero descartes de fila prioritária',
      },
      {
        tarefa: 'Varredura de ruído RTWP/interferência RF e inspeção de conectividade dos setores',
        parametro: 'RTWP dentro da faixa base nominal (tipicamente -105 a -98 dBm sem carga)',
      },
      {
        tarefa: 'Verificação de tilt mecânico/elétrico (RET) e calibração de potência por setor',
        parametro: 'Controladores RET respondendo e sem alarme de atuador travado',
      },
    ],
    insumosFerramentas: [
      'Analisador de espectro portátil (quando houver suspeita de interferência)',
      'Ferramentas de acesso remoto ao eNodeB/gNodeB e relatórios de tráfego',
    ],
  },
  geral_site: {
    id: 'geral_site',
    titulo: 'Inspeção Preventiva Geral de Infraestrutura & Site',
    curto: 'Inspeção Geral',
    periodicidade: 'Trimestral',
    impacto: 'Reduz falhas mistas por infiltração, vandalismo, pragas e degradação passiva',
    objetivo:
      'Executar checklist base de conservação predial, elétrica e de telecomunicações em sites sem classificação específica.',
    sinaisAlerta: [
      'Incidentes recorrentes sem causa raiz clara no mesmo site ou localidade',
      'Indícios de infiltração, oxidação, portas desalinhadas ou vegetação excessiva',
    ],
    checklist: [
      {
        tarefa: 'Inspeção de estanqueidade de gabinetes/shelters, passagens de cabos (roxa/boot) e fechaduras',
        parametro: 'Vedação íntegra sem umidade, poeira ou acesso de insetos/roedores',
      },
      {
        tarefa: 'Limpeza da área técnica, roçagem perimetral e inspeção de SPDA/aterramento',
        parametro: 'Cordoalhas íntegras e sem pontos de corrosão',
      },
      {
        tarefa: 'Conferência geral de alimentação AC/DC, temperatura ambiente e alarmes pendentes',
        parametro: 'Site operando sem alarmes ativos locais ou remotos',
      },
    ],
    insumosFerramentas: [
      'Multímetro, kit de vedação (massa calafetadora/silicone neutro)',
      'EPIs padrão de campo (capacete, luvas, botina isolada)',
    ],
  },
};

export function classifyAlarmPlaybook(
  tipoFalha: string,
  tipoAlarme: string,
  alarmeDesc: string
): PreventivePlaybookId {
  const txt = `${tipoFalha} ${tipoAlarme} ${alarmeDesc}`.toUpperCase();

  if (
    txt.includes('AC - ANORMAL') ||
    txt.includes('INFRA - AC') ||
    txt.includes('FALHA AC') ||
    txt.includes('REDE COMERCIAL') ||
    txt.includes('DISJUNTOR AC') ||
    txt.includes('DPS')
  ) {
    return 'energia_ac';
  }
  if (
    txt.includes('GMG') ||
    txt.includes('USCA') ||
    txt.includes('GERADOR')
  ) {
    return 'gmg_usca';
  }
  if (
    txt.includes('FCC') ||
    txt.includes('RETIFICADOR') ||
    txt.includes('BATERIA') ||
    txt.includes('LVD') ||
    txt.includes('CORRENTE CONTINUA')
  ) {
    return 'fcc_baterias';
  }
  if (
    txt.includes('ENVIRONMENTAL') ||
    txt.includes('ALTA TEMP') ||
    txt.includes('TEMPERATURA') ||
    txt.includes('CLIMAT') ||
    txt.includes('AR CONDICIONADO')
  ) {
    return 'climatizacao';
  }
  if (
    txt.includes('TRANSMISS') ||
    txt.includes('BACKHAUL') ||
    txt.includes('WDM') ||
    txt.includes('UP-LINK') ||
    txt.includes('UPLINK') ||
    txt.includes('ANEL COMUT') ||
    txt.includes('ATENUA') ||
    txt.includes('FIBRA') ||
    txt.includes('OPTIC') ||
    /\bTX\b/.test(txt)
  ) {
    return 'backhaul_tx';
  }
  if (
    txt.includes('COMMUNICATIONS ALARM') ||
    txt.includes('NE ISOLADO') ||
    txt.includes('SEM CONECTIVIDADE') ||
    txt.includes('SEM GERENCIA') ||
    txt.includes('SEM SUPERVISAO')
  ) {
    return 'comunicacao_supervisao';
  }
  if (
    txt.includes('QUALITY OF SERVICE') ||
    txt.includes('DESEMPENHO') ||
    txt.includes('CAPALLOC') ||
    txt.includes('INTERCONEXAO') ||
    txt.includes('CONGESTIONAMENTO')
  ) {
    return 'qos_desempenho';
  }
  if (
    txt.includes('EQUIPMENT ALARM') ||
    txt.includes('MODULO') ||
    txt.includes('MÓDULO') ||
    txt.includes('PLACA') ||
    txt.includes('RADIO') ||
    txt.includes('RÁDIO') ||
    txt.includes('TRX') ||
    txt.includes('SINCRONISMO') ||
    txt.includes('CELL DOWNTIME') ||
    txt.includes('VSWR')
  ) {
    return 'hardware_radio';
  }
  return 'geral_site';
}

export interface PreventiveSubProfile {
  playbook: PreventivePlaybook;
  count: number;
  shareWithinFailurePct: number;
  sampleAlarms: string[];
}

export interface FailurePreventiveGroup {
  tipoFalha: string;
  count: number;
  sharePct: number;
  foraSla: number;
  slaForaPct: number;
  avgHours: number;
  topAlarms: Array<{ name: string; count: number }>;
  topUfs: Array<{ uf: string; count: number }>;
  subProfiles: PreventiveSubProfile[];
}

export function buildPreventiveGroupsFromIncidents(
  items: Array<{ row: IncidenteRecord; prazoClass: 'PRAZO' | 'FORA' | 'SEM_CLASS' }>
): FailurePreventiveGroup[] {
  const total = items.length;
  if (total === 0) return [];

  interface Accumulator {
    count: number;
    foraSla: number;
    classified: number;
    sumHours: number;
    alarms: Map<string, number>;
    ufs: Map<string, number>;
    playbooks: Map<PreventivePlaybookId, { count: number; sampleAlarms: Map<string, number> }>;
  }

  const byFailure = new Map<string, Accumulator>();

  for (const item of items) {
    const { row, prazoClass } = item;
    const key = (row.tipoFalha || '').trim() || 'Sem classificação';
    let acc = byFailure.get(key);
    if (!acc) {
      acc = {
        count: 0,
        foraSla: 0,
        classified: 0,
        sumHours: 0,
        alarms: new Map(),
        ufs: new Map(),
        playbooks: new Map(),
      };
      byFailure.set(key, acc);
    }

    acc.count += 1;
    if (prazoClass === 'FORA') {
      acc.foraSla += 1;
      acc.classified += 1;
    } else if (prazoClass === 'PRAZO') {
      acc.classified += 1;
    }
    acc.sumHours += row.hora || 0;

    const alarmType = (row.tipoAlarme || '').trim() || 'Não especificado';
    acc.alarms.set(alarmType, (acc.alarms.get(alarmType) || 0) + 1);

    const uf = (row.uf || '').trim();
    if (uf) {
      acc.ufs.set(uf, (acc.ufs.get(uf) || 0) + 1);
    }

    const pbId = classifyAlarmPlaybook(key, row.tipoAlarme || '', row.alarme || '');
    let pbEntry = acc.playbooks.get(pbId);
    if (!pbEntry) {
      pbEntry = { count: 0, sampleAlarms: new Map() };
      acc.playbooks.set(pbId, pbEntry);
    }
    pbEntry.count += 1;
    pbEntry.sampleAlarms.set(alarmType, (pbEntry.sampleAlarms.get(alarmType) || 0) + 1);
  }

  return Array.from(byFailure.entries())
    .sort((a, b) => b[1].count - a[1].count)
    .map(([tipoFalha, acc]) => {
      const topAlarms = Array.from(acc.alarms.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([name, count]) => ({ name, count }));

      const topUfs = Array.from(acc.ufs.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([uf, count]) => ({ uf, count }));

      const subProfiles: PreventiveSubProfile[] = Array.from(acc.playbooks.entries())
        .sort((a, b) => b[1].count - a[1].count)
        .map(([pbId, data]) => ({
          playbook: PREVENTIVE_PLAYBOOKS[pbId],
          count: data.count,
          shareWithinFailurePct: (data.count / acc.count) * 100,
          sampleAlarms: Array.from(data.sampleAlarms.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 3)
            .map(([name]) => name),
        }));

      return {
        tipoFalha,
        count: acc.count,
        sharePct: (acc.count / total) * 100,
        foraSla: acc.foraSla,
        slaForaPct: acc.classified > 0 ? (acc.foraSla / acc.classified) * 100 : 0,
        avgHours: acc.count > 0 ? acc.sumHours / acc.count : 0,
        topAlarms,
        topUfs,
        subProfiles,
      };
    });
}
