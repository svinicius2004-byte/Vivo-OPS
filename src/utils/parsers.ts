import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import type {
  DatasetKey,
  DatasetRowMap,
  EquipeRecord,
  GmgRecord,
  IncidenteRecord,
  TransformadorRecord,
} from '../types/operations';

function cleanCell(raw: unknown, maxLen = 1800): string {
  if (raw === null || raw === undefined) return '';
  let str = String(raw)
    .replace(/\uFEFF/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/\r\n/g, '\n')
    .trim();
  if (
    str === '#REF!' ||
    str === '#N/A' ||
    str === '#VALUE!' ||
    str === '#NAME?' ||
    str === '#DIV/0!' ||
    str === '#NUM!' ||
    str === '#NULL!'
  ) {
    return '';
  }
  if (str.length > maxLen) {
    str = str.slice(0, maxLen) + '…';
  }
  return str;
}

function normalizeHeader(h: string): string {
  return cleanCell(h, 120)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ');
}

function parsePtNumber(raw: unknown): number {
  const s = cleanCell(raw, 60).replace(/\./g, '').replace(',', '.');
  const num = Number.parseFloat(s);
  return Number.isFinite(num) ? num : 0;
}

function parseDurationMinutes(duracao: string): number {
  const match = duracao.trim().match(/^(\d+):(\d{2})(?::(\d{2}))?$/);
  if (!match) return 0;
  const hours = Number.parseInt(match[1], 10) || 0;
  const mins = Number.parseInt(match[2], 10) || 0;
  const secs = Number.parseInt(match[3] || '0', 10) || 0;
  return Math.round((hours * 60 + mins + secs / 60) * 10) / 10;
}

export function parseBrDateTime(raw: string): Date | null {
  const s = cleanCell(raw, 50);
  if (!s) return null;

  // BR or US slash/hyphen date: D/M/YY(YY) or DD-MM-YYYY with optional time and AM/PM
  const br = s.match(
    /^(\d{1,2})[\/-](\d{1,2})[\/-](\d{2,4})(?:\s*(?:[-–,T]|às|as)?\s*(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(AM|PM)?)?/i
  );
  if (br) {
    const p1 = Number.parseInt(br[1], 10);
    const p2 = Number.parseInt(br[2], 10);
    let year = Number.parseInt(br[3], 10);
    if (year < 100) year += 2000;

    // Default DD/MM/YYYY; rescue MM/DD/YYYY if second segment exceeds 12
    let day = p1;
    let month = p2;
    if (p2 > 12 && p1 >= 1 && p1 <= 12) {
      month = p1;
      day = p2;
    }

    let hour = br[4] ? Number.parseInt(br[4], 10) : 0;
    const min = br[5] ? Number.parseInt(br[5], 10) : 0;
    const sec = br[6] ? Number.parseInt(br[6], 10) : 0;
    const ampm = br[7]?.toUpperCase();
    if (ampm === 'PM' && hour < 12) hour += 12;
    if (ampm === 'AM' && hour === 12) hour = 0;

    if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || min > 59 || sec > 59) {
      return null;
    }
    const d = new Date(year, month - 1, day, hour, min, sec);
    if (
      Number.isNaN(d.getTime()) ||
      d.getFullYear() !== year ||
      d.getMonth() !== month - 1 ||
      d.getDate() !== day
    ) {
      return null;
    }
    return d;
  }

  // ISO: YYYY-MM-DD [HH:mm[:ss]] (respect explicit Z/offset when present)
  const iso = s.match(
    /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s_-]+(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(AM|PM)?(Z|[+-]\d{2}:?\d{2})?)?/i
  );
  if (iso) {
    if (iso[8]) {
      const tzDate = new Date(s.replace(' ', 'T'));
      if (!Number.isNaN(tzDate.getTime())) return tzDate;
    }
    const year = Number.parseInt(iso[1], 10);
    const month = Number.parseInt(iso[2], 10);
    const day = Number.parseInt(iso[3], 10);
    let hour = iso[4] ? Number.parseInt(iso[4], 10) : 0;
    const min = iso[5] ? Number.parseInt(iso[5], 10) : 0;
    const sec = iso[6] ? Number.parseInt(iso[6], 10) : 0;
    const ampm = iso[7]?.toUpperCase();
    if (ampm === 'PM' && hour < 12) hour += 12;
    if (ampm === 'AM' && hour === 12) hour = 0;

    if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || min > 59 || sec > 59) {
      return null;
    }
    const d = new Date(year, month - 1, day, hour, min, sec);
    if (
      Number.isNaN(d.getTime()) ||
      d.getFullYear() !== year ||
      d.getMonth() !== month - 1 ||
      d.getDate() !== day
    ) {
      return null;
    }
    return d;
  }

  // Numeric Excel serial date string (e.g. 46053.3541667)
  if (/^\d{5}(?:[.,]\d+)?$/.test(s)) {
    const serial = Number.parseFloat(s.replace(',', '.'));
    if (Number.isFinite(serial) && serial >= 20_000 && serial <= 100_000) {
      const utc = new Date(Math.round((serial - 25569) * 86_400) * 1000);
      if (!Number.isNaN(utc.getTime())) {
        return new Date(
          utc.getUTCFullYear(),
          utc.getUTCMonth(),
          utc.getUTCDate(),
          utc.getUTCHours(),
          utc.getUTCMinutes(),
          utc.getUTCSeconds()
        );
      }
    }
  }

  return null;
}

function parseBrDateTimeMs(raw: string): number | null {
  const d = parseBrDateTime(raw);
  return d ? d.getTime() : null;
}

function formatDurationMs(diffMs: number): string {
  const totalSec = Math.max(0, Math.floor(diffMs / 1000));
  const h = String(Math.floor(totalSec / 3600)).padStart(2, '0');
  const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function isBinarySpreadsheet(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  // ZIP magic (xlsx/xlsm): PK\x03\x04
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
    return true;
  }
  // Legacy OLE2 (.xls): D0 CF 11 E0
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) {
    return true;
  }
  return false;
}

function decodeTextBuffer(bytes: Uint8Array): string {
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  // Fallback to windows-1252 if replacement character appears
  if (utf8.includes('\uFFFD')) {
    try {
      return new TextDecoder('windows-1252').decode(bytes).replace(/^\uFEFF/, '');
    } catch {
      return utf8.replace(/^\uFEFF/, '');
    }
  }
  return utf8.replace(/^\uFEFF/, '');
}

const EXPECTED_TOKEN_GROUPS_BY_KEY: Record<DatasetKey, string[][]> = {
  equipes: [
    ['ID FUNC.', 'FUNCIONARIO', 'CARGO', 'FUNCAO', 'SITUACAO', 'CIDADE ATUACAO', 'CM', 'MACROAREA', 'FILIAL'],
    ['PROJETO', 'UF', 'ID TEL', 'ATIVIDADE', 'TECNICO'],
  ],
  incidentes: [
    ['EVENTO', 'MUNICIPIO', 'SITE', 'TIPO DE TA', 'TIPO DE ALARME', 'STATUS SLA', 'CM', 'CHECK REL. SITE'],
    ['SEQUENCIA', 'SIGLA', 'LOCALIDADE_NOME', 'PRIORIDADE', 'PRAZO'],
  ],
  gmg: [['COD', 'TIPO', 'SITE', 'SIGLA', 'STATUS ATUAL FUNC. GMG']],
  transformadores: [['UF', 'LOCALIDADE', 'SITE ARMAZENAMENTO', 'DESCRICAO TRAFO', 'STATUS']],
};

function stripDots(val: string): string {
  return val.replace(/\./g, '').replace(/\s+/g, ' ').trim();
}

function scoreRowAgainstTokenGroups(
  normalizedRow: string[],
  tokenGroups: string[][]
): { score: number; exactHits: number } {
  const nonEmptyCells = normalizedRow.filter(Boolean);
  if (nonEmptyCells.length === 0) return { score: 0, exactHits: 0 };

  let bestScore = 0;
  let bestExactHits = 0;

  for (const tokens of tokenGroups) {
    let score = 0;
    let exactHits = 0;

    for (const token of tokens) {
      const tokenNoDots = stripDots(token);
      const hasExact = nonEmptyCells.some(
        (cell) => cell === token || stripDots(cell) === tokenNoDots
      );
      if (hasExact) {
        exactHits += 1;
        score += 12;
        continue;
      }
      if (token.length >= 4) {
        const hasPartial = nonEmptyCells.some(
          (cell) => cell.includes(token) || stripDots(cell).includes(tokenNoDots)
        );
        if (hasPartial) {
          score += 2;
        }
      }
    }

    if (exactHits > bestExactHits || (exactHits === bestExactHits && score > bestScore)) {
      bestExactHits = exactHits;
      bestScore = score;
    }
  }

  return { score: bestScore, exactHits: bestExactHits };
}

function formatExcelDateCell(d: Date): string {
  if (Number.isNaN(d.getTime())) return '';
  // Round to nearest second so Excel float serials (e.g. 07:59:59.999) don't shift hour/day buckets
  const rounded = new Date(Math.round(d.getTime() / 1000) * 1000);
  const dd = String(rounded.getDate()).padStart(2, '0');
  const mm = String(rounded.getMonth() + 1).padStart(2, '0');
  const yyyy = String(rounded.getFullYear());
  const hh = rounded.getHours();
  const min = rounded.getMinutes();
  const ss = rounded.getSeconds();
  if (hh === 0 && min === 0 && ss === 0) {
    return `${dd}/${mm}/${yyyy}`;
  }
  return `${dd}/${mm}/${yyyy} ${String(hh).padStart(2, '0')}:${String(min).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

function formatExcelSerialParts(serial: number): string {
  const parsed = XLSX.SSF.parse_date_code(serial);
  if (!parsed || !parsed.y || !parsed.m || !parsed.d) return '';
  const dd = String(parsed.d).padStart(2, '0');
  const mm = String(parsed.m).padStart(2, '0');
  const yyyy = String(parsed.y);
  const hh = parsed.H || 0;
  const min = parsed.M || 0;
  const ss = Math.round(parsed.S || 0);
  if (hh === 0 && min === 0 && ss === 0) {
    return `${dd}/${mm}/${yyyy}`;
  }
  return `${dd}/${mm}/${yyyy} ${String(hh).padStart(2, '0')}:${String(min).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

function readWorksheetMatrix(sheet: XLSX.WorkSheet): string[][] {
  const ref = sheet['!ref'];
  if (!ref) return [];
  const range = XLSX.utils.decode_range(ref);
  const maxRow = Math.min(range.e.r, 100_000);
  const maxCol = Math.min(range.e.c, 120);

  const matrix: string[][] = [];
  for (let r = range.s.r; r <= maxRow; r++) {
    const row: string[] = [];
    let hasAnyValue = false;
    for (let c = range.s.c; c <= maxCol; c++) {
      const cell = sheet[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
      let val = '';
      if (cell) {
        const z = typeof cell.z === 'string' ? cell.z : '';
        const isMonthYearOnlyFmt = Boolean(z) && !/[dD]/.test(z) && /[mMyY]/.test(z);
        if (cell.t === 'e') {
          val = '';
        } else if (cell.t === 'd' || cell.v instanceof Date) {
          if (isMonthYearOnlyFmt && cell.w) {
            val = cleanCell(cell.w, 60);
          } else {
            val = cell.v instanceof Date ? formatExcelDateCell(cell.v) : cleanCell(cell.w ?? cell.v, 60);
          }
        } else if (cell.t === 'n') {
          if (typeof cell.v === 'number' && z && XLSX.SSF.is_date(z) && /[dD]/.test(z)) {
            val = formatExcelSerialParts(cell.v) || cleanCell(cell.w ?? cell.v, 60);
          } else {
            const w = typeof cell.w === 'string' ? cell.w.trim() : '';
            const isGarbageMask = /^#+$/.test(w);
            const isScientific = /^[+-]?\d+(?:[.,]\d+)?[eE][+-]?\d+$/.test(w);
            if (w && !isGarbageMask && !isScientific) {
              val = cleanCell(w, 2000);
            } else {
              val = cleanCell(cell.v, 2000);
            }
          }
        } else {
          val = cleanCell(cell.v !== undefined ? cell.v : cell.w, 2000);
        }
      }
      if (val) hasAnyValue = true;
      row.push(val);
    }
    if (hasAnyValue || matrix.length > 0) {
      matrix.push(row);
    }
  }

  while (matrix.length > 0 && matrix[matrix.length - 1].every((c) => !c)) {
    matrix.pop();
  }
  return matrix;
}

function detectCsvDelimiter(text: string): string | undefined {
  const sampleLines = text
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0)
    .slice(0, 25);
  if (sampleLines.length === 0) return undefined;
  const sample = sampleLines.join('\n');

  const candidates = [';', ',', '\t', '|'];
  let bestDelimiter: string | undefined;
  let bestScore = -1;

  for (const delim of candidates) {
    const parsed = Papa.parse<string[]>(sample, {
      header: false,
      delimiter: delim,
      skipEmptyLines: true,
    });
    const rows = parsed.data || [];
    const colCounts = rows.map((r) => (Array.isArray(r) ? r.length : 0));
    const wideRows = colCounts.filter((c) => c >= 4);
    if (wideRows.length === 0) continue;
    const avgCols = wideRows.reduce((acc, c) => acc + c, 0) / wideRows.length;
    const score = wideRows.length * 100 + avgCols;
    if (score > bestScore) {
      bestScore = score;
      bestDelimiter = delim;
    }
  }

  return bestDelimiter;
}

function findHeaderRowIndex(matrix: string[][], tokenGroups: string[][]): number {
  const limit = Math.min(matrix.length, 40);
  let bestIdx = 0;
  let bestExact = 0;
  let bestScore = 0;

  for (let i = 0; i < limit; i++) {
    const normalizedRow = matrix[i].map(normalizeHeader);
    const { score, exactHits } = scoreRowAgainstTokenGroups(normalizedRow, tokenGroups);
    if (exactHits > bestExact || (exactHits === bestExact && score > bestScore)) {
      bestExact = exactHits;
      bestScore = score;
      bestIdx = i;
    }
  }

  return bestExact >= 2 || bestScore >= 12 ? bestIdx : 0;
}

function extractMatrixFromBytes(key: DatasetKey, bytes: Uint8Array): string[][] {
  if (isBinarySpreadsheet(bytes)) {
    const workbook = XLSX.read(bytes, { type: 'array', cellDates: true, cellNF: true });
    const tokenGroups = EXPECTED_TOKEN_GROUPS_BY_KEY[key];
    let bestMatrix: string[][] = [];
    let bestRank = -Infinity;

    workbook.SheetNames.forEach((sheetName, idx) => {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) return;
      const matrix = readWorksheetMatrix(sheet);
      if (matrix.length === 0) return;

      const isHidden = Boolean(workbook.Workbook?.Sheets?.[idx]?.Hidden);
      const headerIdx = findHeaderRowIndex(matrix, tokenGroups);
      const { score, exactHits } = scoreRowAgainstTokenGroups(
        (matrix[headerIdx] || []).map(normalizeHeader),
        tokenGroups
      );
      const nonEmptyRows = matrix.filter((r) => r.some(Boolean)).length;
      const rank =
        (exactHits >= 3 ? 10_000 : exactHits >= 2 ? 2_000 : 0) +
        score * 20 +
        Math.min(nonEmptyRows, 1000) -
        (isHidden ? 5_000 : 0);

      if (rank > bestRank) {
        bestRank = rank;
        bestMatrix = matrix;
      }
    });

    return bestMatrix;
  }

  const text = decodeTextBuffer(bytes);
  const delimiter = detectCsvDelimiter(text);
  const parsed = Papa.parse<string[]>(text, {
    header: false,
    ...(delimiter ? { delimiter } : {}),
    skipEmptyLines: false,
  });
  return (parsed.data || []).map((row) =>
    Array.isArray(row) ? row.map((cell) => cleanCell(cell, 2000)) : []
  );
}

export function parseDatasetBytes<K extends DatasetKey>(
  key: K,
  bytes: Uint8Array
): { headers: string[]; rows: DatasetRowMap[K][] } {
  const matrix = extractMatrixFromBytes(key, bytes);
  if (matrix.length === 0) {
    return { headers: [], rows: [] };
  }

  if (key === 'equipes') {
    const headerIdx = findHeaderRowIndex(matrix, EXPECTED_TOKEN_GROUPS_BY_KEY.equipes);
    const headers = (matrix[headerIdx] || []).map((h) => cleanCell(h, 120)).filter(Boolean).slice(0, 60);
    const colIndex = new Map<string, number>();
    (matrix[headerIdx] || []).forEach((h, idx) => {
      const norm = normalizeHeader(h);
      if (norm && !colIndex.has(norm)) colIndex.set(norm, idx);
      const noDots = norm.replace(/\./g, '').replace(/\s+/g, ' ').trim();
      if (noDots && !colIndex.has(noDots)) colIndex.set(noDots, idx);
      const compactSlash = noDots.replace(/\s*\/\s*/g, '/');
      if (compactSlash && !colIndex.has(compactSlash)) colIndex.set(compactSlash, idx);
    });

    const getVal = (row: string[], ...candidates: string[]) => {
      for (const cand of candidates) {
        const idx = colIndex.get(cand);
        if (idx !== undefined && row[idx] !== undefined) {
          const val = cleanCell(row[idx], 300);
          if (val) return val;
        }
      }
      return '';
    };

    const rows: EquipeRecord[] = [];
    for (let r = headerIdx + 1; r < matrix.length; r++) {
      const row = matrix[r];
      if (!row || row.every((c) => !cleanCell(c))) continue;
      const idFunc = getVal(row, 'ID FUNC.', 'ID FUNC', 'ID TEL', 'MATRICULA', 'ID');
      const funcionario = getVal(row, 'FUNCIONARIO', 'TECNICO', 'COLABORADOR', 'NOME');
      const cargo = getVal(row, 'CARGO', 'ATIVIDADE');
      const funcao = getVal(row, 'FUNCAO', 'ATIVIDADE');
      const situacao = getVal(row, 'SITUACAO', 'STATUS');
      if (!funcionario && !idFunc && !cargo && !funcao && !situacao) continue;
      if (
        !idFunc &&
        ['TOTAL', 'TOTAL GERAL', 'SUBTOTAL'].includes(normalizeHeader(funcionario))
      ) {
        continue;
      }

      const cmVal = getVal(row, 'CM', 'MACROAREA');
      const sap = getVal(row, 'SAP');
      const sgaKitVeicular = getVal(row, 'SGA - KIT DE MITIGACAO VEICULAR');
      const sgaKitCccs = getVal(row, 'SGA - KIT DE MITIGACAO CCC´S', 'SGA - KIT DE MITIGACAO CCCS');
      const sgaBombaAbast = getVal(row, 'SGA - BOMBA ABAST.');
      const treinamentoNr20 = getVal(row, 'TREINAMENTO NR20');
      const bandejaContencao = getVal(row, 'BANDEJA DE CONTENCAO');

      rows.push({
        id: `eq_${r}_${idFunc || rows.length}`,
        idFunc,
        funcionario,
        cargo,
        funcao,
        situacao,
        escala: getVal(row, 'ESCALA'),
        uf: getVal(row, 'UF'),
        cidadeAtuacao: getVal(row, 'CIDADE ATUACAO'),
        macroarea: cmVal,
        cm: cmVal,
        filial: getVal(row, 'FILIAL'),
        segmento: getVal(row, 'SEGMENTO', 'PROJETO'),
        colabCapitalInterior: getVal(
          row,
          'COLAB. CAPITAL / INT.',
          'COLAB CAPITAL / INT',
          'COLAB CAPITAL / INTERIOR',
          'COLAB. CAPITAL / INTERIOR'
        ),
        email: getVal(row, 'E-MAIL', 'EMAIL'),
        notebookDesktop: getVal(row, 'NOTEBOOK / DESKTOP', 'POSSUI COMPUTADOR?'),
        linhaCorp: getVal(row, 'LINHA CORP.', 'LINHA CORP', 'TEL1'),
        telefonePart: getVal(row, 'TELEFONE PART.', 'TELEFONE PART', 'TELEFONE PARTICULAR', 'TEL2'),
        veiculoModelo: getVal(row, 'VEICULO MODELO'),
        veiculoTipo: getVal(row, 'VEICULO TIPO'),
        veiculoTipoNecessario: getVal(row, 'VEICULO TIPO NECESSARIO'),
        veiculoPlaca: getVal(row, 'VEICULO PLACA'),
        veiculoAno: getVal(row, 'VEICULO ANO'),
        obsSup: getVal(row, 'OBS. SUP.', 'OBS SUP', 'OBSERVACOES'),
        cartaoGmg: getVal(row, 'CARTAO GMG'),
        gmgPortatil: getVal(row, 'GMG PORTATIL'),
        matrGenesys: getVal(row, 'MATR. GENESYS', 'MATR GENESYS', 'MATRICULA GENESYS'),
        senhaGenesys: getVal(row, 'SENHA GENESYS'),
        statusGenesys: getVal(
          row,
          'STATUS UTILIZACAO OK/NOK GENESYS',
          'STATUS UTILIZACAO GENESYS',
          'STATUS GENESYS'
        ),
        autenticadorGenesys: getVal(row, 'AUTENTICADOR GENESYS'),
        motivoNaoUtilizacaoGenesys: getVal(
          row,
          'MOTIVO DA NAO UTILIZACAO GENESYS',
          'MOTIVO NAO UTILIZACAO GENESYS'
        ),
        dataChecagem: getVal(row, 'DATA CHECAGEM'),
        cont: getVal(row, 'CONT.', 'CONT'),
        ...(sap ? { sap } : {}),
        ...(sgaKitVeicular ? { sgaKitVeicular } : {}),
        ...(sgaKitCccs ? { sgaKitCccs } : {}),
        ...(sgaBombaAbast ? { sgaBombaAbast } : {}),
        ...(treinamentoNr20 ? { treinamentoNr20 } : {}),
        ...(bandejaContencao ? { bandejaContencao } : {}),
      });
    }
    return { headers, rows: rows as DatasetRowMap[K][] };
  }

  if (key === 'incidentes') {
    const headerIdx = findHeaderRowIndex(matrix, EXPECTED_TOKEN_GROUPS_BY_KEY.incidentes);
    const headers = (matrix[headerIdx] || []).map((h) => cleanCell(h, 120)).filter(Boolean).slice(0, 60);
    const colIndex = new Map<string, number>();
    (matrix[headerIdx] || []).forEach((h, idx) => {
      const norm = normalizeHeader(h);
      if (norm && !colIndex.has(norm)) colIndex.set(norm, idx);
      const noDots = norm.replace(/\./g, '').replace(/\s+/g, ' ').trim();
      if (noDots && !colIndex.has(noDots)) colIndex.set(noDots, idx);
      const compactSlash = noDots.replace(/\s*\/\s*/g, '/').replace(/\s*\+\s*/g, '+');
      if (compactSlash && !colIndex.has(compactSlash)) colIndex.set(compactSlash, idx);
    });

    const getAny = (row: string[], maxLen: number, ...cols: string[]) => {
      for (const col of cols) {
        const idx = colIndex.get(col);
        if (idx !== undefined && row[idx] !== undefined) {
          const val = cleanCell(row[idx], maxLen);
          if (val) return val;
        }
      }
      return '';
    };

    const rows: IncidenteRecord[] = [];
    for (let r = headerIdx + 1; r < matrix.length; r++) {
      const row = matrix[r];
      if (!row || row.every((c) => !cleanCell(c))) continue;
      const sequencia = getAny(row, 40, 'SEQUENCIA', 'EVENTO');
      const sigla = getAny(row, 30, 'SIGLA', 'SITE');
      if (!sequencia && !sigla) continue;
      if (
        !sigla &&
        ['TOTAL', 'TOTAL GERAL', 'SUBTOTAL'].includes(normalizeHeader(sequencia))
      ) {
        continue;
      }

      const dataCriacao = getAny(
        row,
        40,
        'DATA_CRIACAO',
        'DATA DE CRIACAO',
        'DATA CRIACAO',
        'DT CRIACAO',
        'DATA/HORA CRIACAO',
        'DATA HORA CRIACAO',
        'DT HORA CRIACAO',
        'DATA DE ABERTURA',
        'DATA ABERTURA',
        'DT ABERTURA',
        'DATA/HORA ABERTURA',
        'DATA HORA ABERTURA'
      );
      const dataEncerramento = getAny(
        row,
        40,
        'DATA_ENCERRAMENTO',
        'DATA DE ENCERRAMENTO',
        'DATA ENCERRAMENTO'
      );

      let duracao = getAny(row, 30, 'DURACAO');
      let duracaoMinutos = duracao ? parseDurationMinutes(duracao) : 0;
      const tempoRaw = getAny(row, 40, 'TEMPO_TEL');
      let tempoTelDias = tempoRaw ? parsePtNumber(tempoRaw) : 0;
      const horaRaw = getAny(row, 20, 'HORA');
      let hora = horaRaw ? Number.parseFloat(horaRaw.replace(',', '.')) || 0 : 0;

      if (!duracao || (!tempoRaw && !horaRaw)) {
        const startMs = parseBrDateTimeMs(dataCriacao);
        const endMs = parseBrDateTimeMs(dataEncerramento);
        if (startMs !== null && endMs !== null && endMs >= startMs) {
          const diffMs = endMs - startMs;
          if (!duracao) {
            duracao = formatDurationMs(diffMs);
            duracaoMinutos = Math.round((diffMs / 60000) * 10) / 10;
          }
          if (!tempoRaw) {
            tempoTelDias = diffMs / 86_400_000;
          }
          if (!horaRaw) {
            hora = Math.round((diffMs / 3_600_000) * 10) / 10;
          }
        }
      }

      const tipoAlarme = getAny(row, 140, 'TIPO_ALARME', 'TIPO DE ALARME');
      const alarme = getAny(row, 1200, 'ALARME') || tipoAlarme;
      const prioridade = getAny(row, 20, 'PRIORIDADE');
      const planta = getAny(row, 60, 'PLANTA');
      const ocorrenciasRaw = getAny(
        row,
        20,
        'OCORRENCIAS SITE + TA + ALARME',
        'OCORRENCIAS SITE+TA+ALARME'
      );
      const ocorrenciasRecorrentes = ocorrenciasRaw ? Number.parseInt(ocorrenciasRaw, 10) || 0 : undefined;
      const grupoResponsavel = getAny(row, 120, 'GRUPO RESPONSAVEL BAIXA');
      const prazoData = getAny(row, 40, 'PRAZO DATA');
      const tipoPagamento = getAny(row, 60, 'TIPO DE PAGAMENTO');
      const reincidente = getAny(row, 30, 'REINCIDENTE');
      const cm = getAny(row, 60, 'CM');
      const checkRelSite = getAny(
        row,
        120,
        'CHECK REL. SITE',
        'CHECK REL SITE',
        'CHECK REL. SITES',
        'CHECK REL SITES',
        'CHECK_REL_SITE'
      );

      const record: IncidenteRecord = {
        id: `inc_${r}_${sequencia || rows.length}`,
        sequencia,
        cnl: getAny(row, 30, 'CNL'),
        sigla,
        localidadeNome: getAny(row, 120, 'LOCALIDADE_NOME', 'MUNICIPIO'),
        areaCodigo: getAny(row, 60, 'AREA_CODIGO', 'AREA OPERACIONAL'),
        areaNome: getAny(row, 140, 'AREA_NOME', 'NOME DO SITE', 'AREA OPERACIONAL'),
        ddd: getAny(row, 10, 'DDD'),
        dataCriacao,
        dataEncerramento,
        prioridade,
        severidade: getAny(row, 20, 'SEVERIDADE'),
        alarme,
        tipoAlarme,
        tipoFalha: getAny(row, 120, 'TIPO_FALHA', 'TIPO DE TA'),
        tipoAfetacao: getAny(row, 120, 'TIPO_AFETACAO'),
        tipoSite: getAny(row, 60, 'TIPO_SITE', 'PLANTA'),
        coord: getAny(row, 60, 'COORD'),
        uf: getAny(row, 20, 'UF'),
        tempoTelDias,
        prioridadesLabel: getAny(row, 40, 'PRIORIDADES') || prioridade,
        prazo: getAny(row, 30, 'PRAZO', 'STATUS SLA'),
        hora,
        duracao,
        duracaoMinutos,
        dataBaixa: getAny(row, 40, 'DATA BAIXA', 'DT. ENC.', 'DT ENC'),
        ...(grupoResponsavel ? { grupoResponsavel } : {}),
        ...(planta ? { planta } : {}),
        ...(prazoData ? { prazoData } : {}),
        ...(tipoPagamento ? { tipoPagamento } : {}),
        ...(reincidente ? { reincidente } : {}),
        ...(ocorrenciasRecorrentes !== undefined ? { ocorrenciasRecorrentes } : {}),
        ...(cm ? { cm } : {}),
        ...(checkRelSite ? { checkRelSite } : {}),
      };

      rows.push(record);
    }
    return { headers, rows: rows as DatasetRowMap[K][] };
  }

  if (key === 'gmg') {
    const headerIdx = findHeaderRowIndex(matrix, EXPECTED_TOKEN_GROUPS_BY_KEY.gmg);
    const rawHeaders = matrix[headerIdx] || [];
    const headers = rawHeaders.map((h) => cleanCell(h, 120)).filter(Boolean).slice(0, 60);

    // GMGs has duplicate header names (CM, OBSERVAÇÃO, AÇÃO, DATA PREV. CORRETIVA),
    // so resolve by occurrence order via normalized header arrays.
    const findAllIndices = (token: string): number[] => {
      const target = stripDots(token);
      const indices: number[] = [];
      rawHeaders.forEach((h, idx) => {
        if (stripDots(normalizeHeader(h)) === target) indices.push(idx);
      });
      return indices;
    };

    const firstIdx = (token: string): number => {
      const target = stripDots(token);
      const idx = rawHeaders.findIndex((h) => stripDots(normalizeHeader(h)) === target);
      return idx;
    };

    const cmIndices = findAllIndices('CM');
    const obsIndices = findAllIndices('OBSERVACAO');
    const acaoIndices = findAllIndices('ACAO');
    const dataPrevIndices = findAllIndices('DATA PREV. CORRETIVA');

    const at = (row: string[], idx: number | undefined, maxLen = 600): string =>
      idx !== undefined && idx >= 0 && row[idx] !== undefined ? cleanCell(row[idx], maxLen) : '';

    const idxCod = firstIdx('COD');
    const idxTipo = firstIdx('TIPO');
    const idxPreco = firstIdx('PRECO');
    const idxUf = firstIdx('UF');
    const idxSite = firstIdx('SITE');
    const idxSigla = firstIdx('SIGLA');
    const idxCmCad = firstIdx('CM CADASTRADO');
    const idxCm2 = firstIdx('CM2');
    const idxMun = firstIdx('MUNICIPIO');
    const idxEnd = firstIdx('ENDERECO');
    const idxKva = firstIdx('KVA');
    const idxTanque = firstIdx('CAPACIDADE TANQUE (L)');
    const idxFab = firstIdx('FABRICANTE DO GERADOR?');
    const idxGrade = firstIdx('GRADE PROTECAO');
    const idxAno = firstIdx('ANO ATIVACAO');
    const idxDataAtiv = firstIdx('DATA ATIVACAO');
    const idxStatusGmg = firstIdx('STATUS GMG');
    const idxFalha = firstIdx('FALHA');
    const idxHorimetro = firstIdx('HORIMETRO');
    const idxBateria = firstIdx('MES/ANO BATERIA GMG');
    const idxSensor = firstIdx('ESTADO DO SENSOR DE OLEO/AGUA');
    const idxParam = firstIdx('PARAMETRIZACAO DA USCA');
    const idxSeg = firstIdx('PROG. USCA SEGUNDA');
    const idxTer = firstIdx('PROG. USCA TERCA');
    const idxQua = firstIdx('PROG. USCA QUARTA');
    const idxQui = firstIdx('PROG. USCA QUINTA');
    const idxSex = firstIdx('PROG. USCA SEXTA');
    const idxHist = firstIdx('HISTORICO DE PARTIDAS DO GMG NOS ULTIMOS 30 DIAS');
    const idxAlarm = firstIdx('STATUS ALARMISTICA');
    const idxAuton = firstIdx('AUTON. BB');
    const idxDesloc = firstIdx('TEMPO DESLOC. TEC');
    const idxCrono = firstIdx('CRONOGRAMA TESTES CARGA');
    const idxExec = firstIdx('DATA EXECUCAO');
    const idxTec = firstIdx('TECNICO');
    const idxApoio = firstIdx('APOIO REMOTO');
    const idxUfTel = firstIdx('UFTEL');
    const idxStatusGeral = firstIdx('STATUS');
    const idxStatusFunc = firstIdx('STATUS ATUAL FUNC. GMG');
    const idxNumOs = firstIdx('NUM. OS');
    const idxStatusAtualAlarm = firstIdx('STATUS ATUAL ALARMISTICA');

    const rows: GmgRecord[] = [];
    for (let r = headerIdx + 1; r < matrix.length; r++) {
      const row = matrix[r];
      if (!row || row.every((c) => !cleanCell(c))) continue;
      const cod = at(row, idxCod, 40);
      const site = at(row, idxSite, 140);
      if (!cod && !site) continue;
      if (
        !site &&
        ['TOTAL', 'TOTAL GERAL', 'SUBTOTAL'].includes(normalizeHeader(cod))
      ) {
        continue;
      }

      rows.push({
        id: `gmg_${r}_${cod || rows.length}`,
        cod,
        tipo: at(row, idxTipo, 80),
        preco: at(row, idxPreco, 40),
        uf: at(row, idxUf, 20),
        site,
        sigla: at(row, idxSigla, 40),
        cmCadastrado: at(row, idxCmCad, 80),
        cmCidade: at(row, cmIndices[0], 80),
        cm2: at(row, idxCm2, 80),
        municipio: at(row, idxMun, 100),
        endereco: at(row, idxEnd, 200),
        kva: at(row, idxKva, 40),
        capacidadeTanque: at(row, idxTanque, 40),
        fabricante: at(row, idxFab, 80),
        gradeProtecao: at(row, idxGrade, 60),
        anoAtivacao: at(row, idxAno, 20),
        dataAtivacao: at(row, idxDataAtiv, 40),
        statusGmg: at(row, idxStatusGmg, 80),
        falha: at(row, idxFalha, 200),
        observacaoGeral: at(row, obsIndices[0], 800),
        horimetro: at(row, idxHorimetro, 40),
        mesAnoBateria: at(row, idxBateria, 40),
        sensorOleoAgua: at(row, idxSensor, 80),
        parametrizacaoUsca: at(row, idxParam, 80),
        progUscaSeg: at(row, idxSeg, 40),
        progUscaTer: at(row, idxTer, 40),
        progUscaQua: at(row, idxQua, 40),
        progUscaQui: at(row, idxQui, 40),
        progUscaSex: at(row, idxSex, 40),
        historicoPartidas30d: at(row, idxHist, 160),
        statusAlarmistica: at(row, idxAlarm, 80),
        autonBb: at(row, idxAuton, 40),
        tempoDeslocTec: at(row, idxDesloc, 40),
        cronogramaTestesCarga: at(row, idxCrono, 80),
        dataExecucao: at(row, idxExec, 40),
        tecnico: at(row, idxTec, 120),
        apoioRemoto: at(row, idxApoio, 40),
        cmTel: at(row, cmIndices[1] ?? cmIndices[0], 80),
        ufTel: at(row, idxUfTel, 20),
        statusGeral: at(row, idxStatusGeral, 80),
        statusAtualFunc: at(row, idxStatusFunc, 80),
        obsAtualFunc: at(row, obsIndices[1], 1000),
        acaoAtualFunc: at(row, acaoIndices[0], 1000),
        numOs: at(row, idxNumOs, 60),
        dataPrevCorretivaFunc: at(row, dataPrevIndices[0], 60),
        statusAtualAlarmistica: at(row, idxStatusAtualAlarm, 80),
        obsAtualAlarmistica: at(row, obsIndices[2], 1000),
        acaoAtualAlarmistica: at(row, acaoIndices[1], 1000),
        dataPrevCorretivaAlarm: at(row, dataPrevIndices[1], 60),
      });
    }
    return { headers, rows: rows as DatasetRowMap[K][] };
  }

  // transformadores
  const headerIdx = findHeaderRowIndex(matrix, EXPECTED_TOKEN_GROUPS_BY_KEY.transformadores);
  const rawHeaders = matrix[headerIdx] || [];
  const headers = rawHeaders.map((h) => cleanCell(h, 120)).filter(Boolean).slice(0, 60);
  const colIndex = new Map<string, number>();
  rawHeaders.forEach((h, idx) => {
    const norm = normalizeHeader(h);
    if (norm && !colIndex.has(norm)) colIndex.set(norm, idx);
    const noDots = stripDots(norm);
    if (noDots && !colIndex.has(noDots)) colIndex.set(noDots, idx);
  });

  const getVal = (row: string[], col: string, maxLen = 400) => {
    const idx = colIndex.get(col);
    return idx !== undefined && row[idx] !== undefined ? cleanCell(row[idx], maxLen) : '';
  };

  const rows: TransformadorRecord[] = [];
  for (let r = headerIdx + 1; r < matrix.length; r++) {
    const row = matrix[r];
    if (!row || row.every((c) => !cleanCell(c))) continue;
    const desc = getVal(row, 'DESCRICAO TRAFO', 300);
    const localidade = getVal(row, 'LOCALIDADE', 120);
    if (!desc && !localidade) continue;
    if (
      !desc &&
      ['TOTAL', 'TOTAL GERAL', 'SUBTOTAL'].includes(normalizeHeader(localidade))
    ) {
      continue;
    }

    const kvaMatch = desc.match(/(\d+(?:[.,]\d+)?)\s*KVA/i);
    const tensaoMatch = desc.match(/(\d+(?:[.,]\d+)?\s*KV(?:\/[^\s,]+)?)/i);
    const trailingX = row.slice(6).some((c) => cleanCell(c).toLowerCase() === 'x');

    rows.push({
      id: `trafo_${r}_${rows.length}`,
      uf: getVal(row, 'UF', 30),
      localidade,
      siteArmazenamento: getVal(row, 'SITE ARMAZENAMENTO', 120),
      descricaoTrafo: desc,
      potenciaKva: kvaMatch ? `${kvaMatch[1]} kVA` : 'Não espec.',
      tensaoPrimaria: tensaoMatch ? tensaoMatch[1].toUpperCase() : 'Não espec.',
      status: getVal(row, 'STATUS', 80),
      observacao: getVal(row, 'OBSERVACAO', 600),
      marcado: trailingX,
    });
  }
  return { headers, rows: rows as DatasetRowMap[K][] };
}

export function exportRowsToCsv(fileName: string, rows: Record<string, unknown>[]): void {
  const csv = Papa.unparse(rows);
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
