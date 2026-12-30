import type { Grade, HistoryDay, RoutineStep } from '../types';
import {
  SP500_ALL_SYMS,
  SP500_ETF_HOLDINGS,
  SP500_NAME_MAP,
  SP500_SECTOR_BY_SYM,
} from './sp500';

export const GRADES: Exclude<Grade, ''>[] = ['A+', 'A', 'B', 'C', 'D', 'E'];

export const INITIAL_FLAGGED: string[] = [
  'AMZN', 'DXCM', 'FTNT', 'AMD', 'APP', 'GOOG', 'IDXX', 'MSFT', 'AAPL',
  'PLTR', 'TMUS', 'CEG', 'SPCX', 'PANW', 'NVDA', 'REGN', 'CRWD', 'META',
  'SHOP', 'VZ', 'RTX', 'CSCO', 'GM', 'GE', 'DHR', 'T', 'TMO', 'V',
  'DIS', 'PG', 'CPRT', 'NFLX', 'FER', 'SPY',
];

export const INITIAL_RATINGS: Record<string, Grade> = {
  SPY: 'A', QQQ: 'A', DIA: 'E', RSP: 'E', QQQE: 'C', IJR: 'E', IWF: 'D',
  MAGS: 'B', SDS: 'D', VTI: 'E', XLG: 'D', IJH: 'C', SQQQ: 'D', SOXS: 'D',
  IWM: 'E',
  XLK: 'D', XLC: 'A+', XLY: 'D', XLP: 'D', XLF: 'D', XLV: 'D', XLI: 'D',
  XLE: 'D', XLU: 'D', XLB: 'D', XLRE: 'D', XBI: 'A', XRT: 'D',
  RSPC: 'A+', RSPD: 'B', RSPF: 'D', RSPG: 'D', RSPH: 'A', RSPM: 'D',
  RSPN: 'D', RSPR: 'D', RSPS: 'D', RSPT: 'D', RSPU: 'D',
  CIBR: 'A', VGT: 'D', SMH: 'D', IGV: 'D', FTEC: 'D', SKYY: 'D', WCLD: 'D',
  AIQ: 'D', BOTZ: 'D', ARTY: 'D', BAI: 'D', FFTY: 'D', ARKK: 'D', FDN: 'D',
  IBIT: 'D',
  HONA: 'B', MDLZ: 'D', ABNB: 'B', GEHC: 'D', CTAS: 'C', AXON: 'A+',
  AMZN: 'A+', TSLA: 'B', DXCM: 'B', BKR: 'D', BKNG: 'D', LRCX: 'D',
  KLAC: 'D', FTNT: 'A+', CSCO: 'A+', ALAB: 'D', ADP: 'C', CMCSA: 'A',
  ALNY: 'D', AEP: 'D', CPRT: 'A+', ISRG: 'D', CSX: 'D', DASH: 'C',
  TRI: 'D', LIN: 'D', NFLX: 'A', ODFL: 'D', MELI: 'D', STX: 'B', PDD: 'A',
  GILD: 'D', VRTX: 'D', PCAR: 'C', FER: 'B', MSTR: 'D', MCHP: 'A', PEP: 'C',
  AVGO: 'A', KDP: 'D', MNST: 'D', AMD: 'C', APP: 'A+', EXC: 'D', GOOG: 'C',
  ASML: 'D', RKLB: 'C', XEL: 'D', FAST: 'D', ADI: 'C', NBIS: 'D', SNDK: 'D',
  TXN: 'B', IDXX: 'A', HON: 'B', CRWV: 'B', MSFT: 'D', AAPL: 'D', PYPL: 'D',
  MRVL: 'D', ADBE: 'D', INTU: 'D', GOOGL: 'C', DDOG: 'C', MPWR: 'A',
  WDAY: 'D', SBUX: 'D', PLTR: 'A+', CDNS: 'D', PAYX: 'D', TMUS: 'B',
  CEG: 'A', MAR: 'D', MRNA: 'A+', SPCX: 'A', QCOM: 'D', PANW: 'A+',
  NVDA: 'D', REGN: 'A', CRWD: 'A', ROST: 'D', WMT: 'D', NXPI: 'A',
  META: 'A+', SNPS: 'D', MU: 'C', ROP: 'D', SHOP: 'A+', AMGN: 'C',
  ADSK: 'D', CCEP: 'D', COST: 'C', AMAT: 'D', FANG: 'D', TTWO: 'D',
  ARM: 'C', INTC: 'D', WDC: 'A', TER: 'D', LITE: 'C', ORLY: 'D', GS: 'D',
  VZ: 'A+', ACN: 'D', CVX: 'D', MCD: 'B', BMY: 'D', CAT: 'D', GE: 'A',
  JNJ: 'D', USB: 'D', FDX: 'D', ORCL: 'A', C: 'D', UNP: 'D', DHR: 'B',
  RTX: 'B', NOW: 'D', CVS: 'D', UBER: 'D', MS: 'D', JPM: 'D', T: 'A',
  SO: 'D', ABT: 'C', LLY: 'D', GM: 'A+', BNY: 'D', MDT: 'D', HD: 'D',
  IBM: 'A+', LOW: 'D', TMO: 'B', MRK: 'D', GEV: 'B', MA: 'B', GD: 'A',
  NKE: 'D', XOM: 'D', KO: 'D', UNH: 'D', CRM: 'D', UPS: 'A', V: 'A',
  PG: 'B', EMR: 'C', AMT: 'A+', NEE: 'D', SPG: 'C', DUK: 'D', PFE: 'D',
  CL: 'D', MO: 'D', WFC: 'D', AXP: 'D', 'BRK.B': 'A', PM: 'D', COF: 'D',
  BA: 'D', LMT: 'B', DIS: 'A+', BAC: 'D', ABBV: 'D', COP: 'D', DE: 'D',
  BLK: 'D', MMM: 'C', SCHW: 'B', TRV: 'D', SHW: 'D',
};

export const INITIAL_HISTORY_DAYS: Record<string, HistoryDay> = {
  '2026-12-25': {
    flagged: [...INITIAL_FLAGGED],
    ratings: { ...INITIAL_RATINGS },
    updatedAt: '2026-12-25 22:43',
  },
  '2026-12-27': {
    flagged: [...INITIAL_FLAGGED],
    ratings: { ...INITIAL_RATINGS },
    updatedAt: '2026-12-27 15:46',
  },
};

export const SECTOR_FULL_NAMES: Record<string, string> = {
  ...SP500_NAME_MAP,
  SPY: 'S&P 500 Benchmark ETF',
  QQQ: 'Nasdaq-100 ETF',
  DIA: 'Dow Jones Industrial Average',
  IWM: 'Russell 2000 Small Cap',
  RSP: 'S&P 500 Equal Weight',
  QQQE: 'Nasdaq-100 Equal Weight',
  IJR: 'S&P SmallCap 600',
  IWF: 'Russell 1000 Growth',
  MAGS: 'Magnificent Seven ETF',
  VTI: 'Total US Stock Market',
  XLG: 'S&P 500 Top 50',
  IJH: 'S&P MidCap 400',
  SDS: '2x Inverse S&P 500',
  SQQQ: '3x Inverse Nasdaq-100',
  SOXS: '3x Inverse Semiconductors',
  XLK: 'Information Technology',
  XLC: 'Communication Services',
  XLY: 'Consumer Discretionary',
  XLP: 'Consumer Staples',
  XLF: 'Financials',
  XLV: 'Health Care',
  XLI: 'Industrials',
  XLE: 'Energy',
  XLU: 'Utilities',
  XLB: 'Materials',
  XLRE: 'Real Estate',
  XBI: 'Biotechnology',
  XRT: 'Retail',
  RSPC: 'Equal-Wt Communication Services',
  RSPD: 'Equal-Wt Consumer Discretionary',
  RSPF: 'Equal-Wt Financials',
  RSPG: 'Equal-Wt Energy',
  RSPH: 'Equal-Wt Health Care',
  RSPM: 'Equal-Wt Materials',
  RSPN: 'Equal-Wt Industrials',
  RSPR: 'Equal-Wt Real Estate',
  RSPS: 'Equal-Wt Consumer Staples',
  RSPT: 'Equal-Wt Technology',
  RSPU: 'Equal-Wt Utilities',
  SMH: 'Semiconductors',
  IGV: 'Software & Tech',
  CIBR: 'Cybersecurity',
  VGT: 'Vanguard Info Tech',
  FTEC: 'Fidelity Info Tech',
  SKYY: 'Cloud Computing',
  WCLD: 'WisdomTree Cloud',
  AIQ: 'Artificial Intelligence & Tech',
  BOTZ: 'Robotics & AI',
  ARTY: 'Future AI & Tech',
  BAI: 'AI Innovation Active',
  FFTY: 'IBD Innovator 50',
  ARKK: 'ARK Innovation',
  FDN: 'Dow Jones Internet',
  IBIT: 'Bitcoin Spot ETF',
};

const STEP_INDEX_SYMS = [
  'SPY', 'QQQ', 'DIA', 'IWM', 'RSP', 'QQQE', 'IJR', 'IWF',
  'MAGS', 'VTI', 'XLG', 'IJH', 'SDS', 'SQQQ', 'SOXS',
];

const STEP_SPDR_SYMS = [
  'XLC', 'XBI', 'XLK', 'XLY', 'XLF', 'XLV', 'XLI', 'XLE',
  'XLP', 'XLU', 'XLB', 'XLRE', 'XRT',
];

const STEP_RSP_SYMS = [
  'RSPC', 'RSPH', 'RSPD', 'RSPT', 'RSPF', 'RSPG', 'RSPN',
  'RSPM', 'RSPS', 'RSPU', 'RSPR',
];

const STEP_TECH_SYMS = [
  'CIBR', 'SMH', 'IGV', 'AIQ', 'SKYY', 'WCLD', 'VGT', 'FTEC',
  'BOTZ', 'ARTY', 'BAI', 'FFTY', 'ARKK', 'FDN', 'IBIT',
];

const STEP_QQQ_SYMS = [
  'APP', 'PLTR', 'META', 'AMZN', 'SHOP', 'PANW', 'FTNT', 'CSCO', 'AXON',
  'CPRT', 'MRNA', 'NFLX', 'CRWD', 'AVGO', 'CMCSA', 'IDXX', 'CEG', 'REGN',
  'PDD', 'MCHP', 'MPWR', 'NXPI', 'WDC', 'SPCX', 'TSLA', 'DXCM', 'ABNB',
  'TMUS', 'TXN', 'STX', 'FER', 'HON', 'CRWV', 'HONA', 'AMD', 'GOOG',
  'GOOGL', 'NVDA', 'MSFT', 'AAPL', 'DDOG', 'MU', 'ARM', 'COST', 'PEP',
  'ADP', 'CTAS', 'DASH', 'PCAR', 'RKLB', 'ADI', 'AMGN', 'LITE', 'ALAB',
  'ASML', 'KLAC', 'LRCX', 'AMAT', 'MRVL', 'QCOM', 'INTC', 'ADBE', 'INTU',
  'WDAY', 'CDNS', 'SNPS', 'ADSK', 'PYPL', 'ISRG', 'GILD', 'VRTX', 'ALNY',
  'BKR', 'BKNG', 'MAR', 'SBUX', 'MDLZ', 'MNST', 'KDP', 'ROST', 'WMT',
  'ORLY', 'ODFL', 'CSX', 'FAST', 'LIN', 'MELI', 'MSTR', 'NBIS', 'SNDK',
  'TTWO', 'TER', 'FANG', 'AEP', 'EXC', 'XEL', 'GEHC', 'PAYX', 'ROP',
  'TRI', 'CCEP',
];

const STEP_OEF_SYMS = [
  'VZ', 'GM', 'IBM', 'AMT', 'DIS', 'GE', 'ORCL', 'T', 'GD', 'UPS', 'V',
  'BRK.B', 'DHR', 'RTX', 'TMO', 'GEV', 'MA', 'PG', 'LMT', 'MCD', 'SCHW',
  'ABT', 'EMR', 'SPG', 'MMM', 'GS', 'ACN', 'CVX', 'BMY', 'CAT', 'JNJ',
  'USB', 'FDX', 'C', 'UNP', 'NOW', 'CVS', 'UBER', 'MS', 'JPM', 'SO',
  'LLY', 'BNY', 'MDT', 'HD', 'LOW', 'MRK', 'NKE', 'XOM', 'KO', 'UNH',
  'CRM', 'NEE', 'DUK', 'PFE', 'CL', 'MO', 'WFC', 'AXP', 'PM', 'COF',
  'BA', 'BAC', 'ABBV', 'COP', 'DE', 'BLK', 'TRV', 'SHW',
];

export const DIA_30_SYMS: string[] = [
  'AAPL', 'AMGN', 'AMZN', 'AXP', 'BA', 'CAT', 'CRM', 'CSCO', 'CVX', 'DIS',
  'GS', 'HD', 'HON', 'IBM', 'JNJ', 'JPM', 'KO', 'MCD', 'MMM', 'MRK',
  'MSFT', 'NKE', 'NVDA', 'PG', 'SHW', 'TRV', 'UNH', 'V', 'VZ', 'WMT',
];

export const MAG7_SYMS: string[] = [
  'AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA',
];

export const INITIAL_CORE_SYMS: string[] = [
  'CRWV', 'ALAB', 'RKLB', 'PLTR', 'APP', 'NBIS', 'AXON', 'SHOP',
  'MRNA', 'GEV', 'CEG', 'ARM', 'MSTR', 'RDDT', 'HOOD', 'ASTS',
];

export const BASE_ROUTINE_STEPS: RoutineStep[] = [
  {
    stepNum: 1,
    id: 'step_index',
    shortLabel: '1. Index',
    label: '1. Broad Market Indices & Breadth ETFs',
    hint: 'Assess 4H+1H trend structure on SPY, QQQ, DIA, IWM and equal-weight breadth before drilling into sectors.',
    kind: 'group',
    symbols: STEP_INDEX_SYMS,
  },
  {
    stepNum: 2,
    id: 'step_spdr',
    shortLabel: '2. SPDR',
    label: '2. Cap-Weighted SPDR Sectors',
    hint: 'Identify sector leadership via 4H Donchian breakouts and LRS/TRS relative strength against SPY.',
    kind: 'group',
    symbols: STEP_SPDR_SYMS,
  },
  {
    stepNum: 3,
    id: 'step_rsp',
    shortLabel: '3. RSP',
    label: '3. Equal-Weight RSP Sector Twins',
    hint: 'Confirm institutional participation breadth across equal-weight sector twins (RSPC, RSPH, RSPT).',
    kind: 'group',
    symbols: STEP_RSP_SYMS,
  },
  {
    stepNum: 4,
    id: 'step_tech',
    shortLabel: '4. Tech & AI',
    label: '4. Thematic Tech, Cyber & AI Baskets',
    hint: 'Track high-beta theme leadership across CIBR, SMH, IGV, AIQ, and cloud/AI innovation baskets.',
    kind: 'group',
    symbols: STEP_TECH_SYMS,
  },
  {
    stepNum: 5,
    id: 'step_qqq',
    shortLabel: '5. QQQ',
    label: '5. Nasdaq-100 Growth & Momentum Leaders',
    hint: 'Scan deduped QQQ constituents for clean 4H+1H tight shelves, EP4/EP9 pivots, and HVE demand.',
    kind: 'stocks',
    symbols: STEP_QQQ_SYMS,
  },
  {
    stepNum: 6,
    id: 'step_oef',
    shortLabel: '6. OEF',
    label: '6. S&P 100 Institutional Blue Chips',
    hint: 'Complete routine sweep across mega-cap S&P 100 names not already reviewed in QQQ.',
    kind: 'stocks',
    symbols: STEP_OEF_SYMS,
  },
  {
    stepNum: 7,
    id: 'step_dia',
    shortLabel: '7. DIA 30',
    label: '7. Dow Jones Industrial Average 30 Constituents',
    hint: 'Review all 30 Dow Jones blue-chip components for industrial, financial, and mega-cap breadth.',
    kind: 'stocks',
    symbols: DIA_30_SYMS,
  },
  {
    stepNum: 8,
    id: 'step_mag7',
    shortLabel: '8. MAG7',
    label: '8. Magnificent 7 Mega-Cap Leaders',
    hint: 'Track AAPL, MSFT, NVDA, AMZN, GOOGL, META, and TSLA trend leadership and EP pivots.',
    kind: 'stocks',
    symbols: MAG7_SYMS,
  },
];

export const ALL_ETF_SET = new Set<string>([
  ...STEP_INDEX_SYMS,
  ...STEP_SPDR_SYMS,
  ...STEP_RSP_SYMS,
  ...STEP_TECH_SYMS,
]);

export const ETF_HOLDINGS_MAP: Record<string, string[]> = {
  ...SP500_ETF_HOLDINGS,
  QQQ: STEP_QQQ_SYMS,
  DIA: DIA_30_SYMS,
  MAGS: MAG7_SYMS,
  MAG7: MAG7_SYMS,
  CIBR: ['PANW', 'CRWD', 'FTNT', 'CSCO', 'PLTR', 'DDOG', 'IBM', 'ORCL', 'CHKP', 'ZS'].filter((s) => s in INITIAL_RATINGS),
  SMH: ['NVDA', 'AVGO', 'ASML', 'AMD', 'TXN', 'QCOM', 'KLAC', 'LRCX', 'AMAT', 'ADI', 'MU', 'MRVL', 'MCHP', 'NXPI', 'MPWR', 'ARM', 'INTC', 'TER', 'ALAB'],
  IGV: ['PLTR', 'APP', 'PANW', 'CRWD', 'FTNT', 'ORCL', 'MSFT', 'ADBE', 'INTU', 'NOW', 'CRM', 'DDOG', 'WDAY', 'ADSK', 'SNPS', 'CDNS', 'SHOP'],
  AIQ: ['APP', 'PLTR', 'META', 'AMZN', 'SHOP', 'NVDA', 'AVGO', 'ORCL', 'IBM', 'MSFT', 'GOOG', 'TSLA', 'CRWV', 'NBIS', 'ARM', 'DDOG'],
  XBI: ['MRNA', 'REGN', 'ALNY', 'VRTX', 'GILD', 'AMGN', 'IDXX', 'DXCM', 'BIIB', 'INCY'],
  XRT: ['AMZN', 'SHOP', 'WMT', 'COST', 'ROST', 'ORLY', 'HD', 'LOW', 'NKE', 'TGT', 'BBY', 'ULTA', 'DG', 'DLTR', 'KMX', 'TSCO', 'WSM'],
  SKYY: ['AMZN', 'MSFT', 'GOOG', 'ORCL', 'IBM', 'DDOG', 'NOW', 'CRM', 'SHOP', 'CRWV'],
  WCLD: ['SHOP', 'DDOG', 'CRWD', 'PANW', 'FTNT', 'NOW', 'WDAY', 'ADSK', 'CRM'],
  VGT: ['MSFT', 'AAPL', 'NVDA', 'AVGO', 'ORCL', 'CSCO', 'IBM', 'PLTR', 'AMD', 'PANW', 'FTNT', 'CRWD'],
  FTEC: ['MSFT', 'AAPL', 'NVDA', 'AVGO', 'ORCL', 'CSCO', 'IBM', 'PLTR', 'AMD', 'INTU', 'ADBE'],
  BOTZ: ['NVDA', 'ISRG', 'ABB', 'TER', 'PLTR', 'AXON'].filter((s) => s in INITIAL_RATINGS),
  ARTY: ['NVDA', 'AVGO', 'META', 'PLTR', 'APP', 'AMD', 'MSFT', 'GOOG', 'AMZN', 'ARM'],
  BAI: ['NVDA', 'AVGO', 'PLTR', 'APP', 'META', 'MSFT', 'ORCL', 'CEG', 'GEV', 'ARM'],
  FFTY: ['APP', 'PLTR', 'AXON', 'SHOP', 'META', 'AMZN', 'PANW', 'FTNT', 'CRWD', 'CEG', 'GE', 'RKLB'],
  ARKK: ['TSLA', 'PLTR', 'SHOP', 'META', 'AMD', 'ROKU', 'RKLB', 'MRNA', 'CRWD'].filter((s) => s in INITIAL_RATINGS),
  FDN: ['AMZN', 'META', 'NFLX', 'SHOP', 'GOOG', 'APP', 'ABNB', 'DASH', 'UBER', 'BKNG', 'MELI'],
  IBIT: ['MSTR', 'IBIT'],
};

// Realistic base closing price anchors (USD) so charts read like authentic US equities
export const PRICE_ANCHORS: Record<string, number> = {
  SPY: 604, QQQ: 528, DIA: 432, IWM: 224, RSP: 178, QQQE: 94, IJR: 116, IWF: 408,
  MAGS: 56, VTI: 298, XLG: 50, IJH: 63, SDS: 18, SQQQ: 28, SOXS: 24,
  XLK: 238, XLC: 102, XLY: 228, XLP: 80, XLF: 49, XLV: 141, XLI: 136, XLE: 87,
  XLU: 77, XLB: 86, XLRE: 41, XBI: 96, XRT: 79,
  RSPC: 44, RSPD: 54, RSPF: 68, RSPG: 72, RSPH: 33, RSPM: 37, RSPN: 51, RSPR: 34,
  RSPS: 31, RSPT: 42, RSPU: 66,
  SMH: 254, IGV: 106, CIBR: 67, VGT: 634, FTEC: 188, SKYY: 119, WCLD: 39, AIQ: 41,
  BOTZ: 34, ARTY: 43, BAI: 31, FFTY: 33, ARKK: 61, FDN: 258, IBIT: 56,
  NVDA: 142, AAPL: 254, MSFT: 438, AMZN: 228, META: 618, GOOG: 196, GOOGL: 194,
  TSLA: 436, AVGO: 242, PLTR: 82, APP: 368, NFLX: 924, SHOP: 114, PANW: 198,
  FTNT: 98, CRWD: 366, CSCO: 61, AXON: 628, CPRT: 61, MRNA: 48, AMD: 126,
  ORCL: 174, IBM: 226, GE: 174, GEV: 348, CEG: 246, VZ: 42, T: 24, DIS: 114,
  GM: 56, AMT: 196, V: 322, MA: 536, 'BRK.B': 458, JPM: 242, GS: 584, MS: 128,
  XOM: 108, CVX: 146, LLY: 788, UNH: 512, REGN: 742, IDXX: 434, DXCM: 82,
  DHR: 236, TMO: 534, RTX: 118, LMT: 492, GD: 274, UPS: 128, PG: 169, COST: 946,
  WMT: 93, HD: 394, LOW: 252, MCD: 294, ABNB: 138, DASH: 176, UBER: 64,
  ASML: 718, KLAC: 648, LRCX: 76, AMAT: 168, MU: 94, ARM: 136, INTC: 21,
  QCOM: 158, TXN: 192, ADI: 218, MCHP: 64, NXPI: 214, MPWR: 618, WDC: 66,
  STX: 94, SPCX: 39, RKLB: 28, ALAB: 128, MSTR: 336, DDOG: 148, NOW: 1068,
  CRM: 342, ADBE: 452, INTU: 638, TMUS: 224, CMCSA: 39, FER: 44, PDD: 104,
  BKNG: 5040, MELI: 1780, ISRG: 534, VRTX: 412, GILD: 94, AMGN: 268,
  CRWV: 68, NBIS: 34, RDDT: 178, HOOD: 44, ASTS: 27,
};

// Approximate Market Capitalization ($B) for authentic Finviz-style bubble sizing
export const MARKET_CAP_ANCHORS: Record<string, number> = {
  AAPL: 3820, MSFT: 3260, NVDA: 3480, AMZN: 2380, GOOG: 2360, GOOGL: 2350, META: 1560,
  TSLA: 1380, AVGO: 1120, 'BRK.B': 990, WMT: 745, LLY: 740, JPM: 680, V: 635,
  ORCL: 485, MA: 490, XOM: 475, UNH: 470, COST: 420, NFLX: 395, HD: 390, PG: 395,
  JNJ: 360, ABBV: 320, BAC: 355, CRM: 325, ASML: 285, CVX: 265, TMUS: 260,
  KO: 270, MRK: 255, CSCO: 245, WFC: 240, AMD: 205, IBM: 210, PEP: 215,
  NOW: 220, LIN: 215, GE: 190, ISRG: 190, TMO: 205, QCOM: 175, ADBE: 195,
  INTU: 180, TXN: 175, PLTR: 185, DIS: 205, AMGN: 145, VZ: 175, T: 170,
  CAT: 185, GS: 185, MS: 205, RTX: 160, BLK: 160, SPGI: 160, BKNG: 168,
  SPCX: 350, APP: 125, PANW: 130, CRWD: 92, FTNT: 75, SHOP: 148, ARM: 142,
  MU: 105, AMAT: 138, KLAC: 88, LRCX: 98, ADI: 108, GEV: 95, CEG: 78,
  MELI: 90, VRTX: 106, REGN: 82, GILD: 118, CRWV: 34, ALAB: 21, RKLB: 14,
  MRNA: 19, AXON: 48, DDOG: 50, MSTR: 78, INTC: 92, PYPL: 85, SBUX: 105,
  ABNB: 88, DASH: 74, UBER: 138, PDD: 145, CMCSA: 148, MDLZ: 82, CPRT: 59,
  RDDT: 32, HOOD: 39, NBIS: 9, ASTS: 8,
  SPY: 620, QQQ: 320, VTI: 450, IWF: 105, RSP: 72, DIA: 38, IWM: 74,
  XLK: 75, XLF: 52, XLV: 40, XLE: 38, XLC: 22, XLY: 23, XLI: 21, XLP: 17,
  XLU: 18, XLB: 6, XLRE: 7, SMH: 25, CIBR: 8, IGV: 9, XBI: 7, ARKK: 6,
};

export const SECTOR_ETF_TO_FINVIZ: Record<string, string> = {
  XLK: 'Technology',
  RSPT: 'Technology',
  SMH: 'Technology',
  IGV: 'Technology',
  CIBR: 'Technology',
  VGT: 'Technology',
  FTEC: 'Technology',
  SKYY: 'Technology',
  WCLD: 'Technology',
  AIQ: 'Technology',
  BOTZ: 'Technology',
  ARTY: 'Technology',
  BAI: 'Technology',
  FFTY: 'Technology',
  ARKK: 'Technology',
  XLC: 'Communication Services',
  RSPC: 'Communication Services',
  FDN: 'Communication Services',
  XLY: 'Consumer Cyclical',
  RSPD: 'Consumer Cyclical',
  XRT: 'Consumer Cyclical',
  XLI: 'Industrials',
  RSPN: 'Industrials',
  XLP: 'Consumer Defensive',
  RSPS: 'Consumer Defensive',
  XLV: 'Healthcare',
  RSPH: 'Healthcare',
  XBI: 'Healthcare',
  XLB: 'Basic Materials',
  RSPM: 'Basic Materials',
  XLU: 'Utilities',
  RSPU: 'Utilities',
  XLE: 'Energy',
  RSPG: 'Energy',
  XLF: 'Financial',
  RSPF: 'Financial',
  IBIT: 'Financial',
  XLRE: 'Real Estate',
  RSPR: 'Real Estate',
};

export function getSectorDisplayName(sym: string, sectorEtf: string): string {
  if (SECTOR_ETF_TO_FINVIZ[sectorEtf]) return SECTOR_ETF_TO_FINVIZ[sectorEtf];
  if (SECTOR_ETF_TO_FINVIZ[sym]) return SECTOR_ETF_TO_FINVIZ[sym];
  if (ALL_ETF_SET.has(sym)) return 'Index / Broad ETF';
  return 'Technology';
}

export function getAllUniverseSymbols(): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const st of BASE_ROUTINE_STEPS) {
    for (const s of st.symbols) {
      if (!seen.has(s)) {
        seen.add(s);
        out.push(s);
      }
    }
  }
  for (const s of INITIAL_CORE_SYMS) {
    if (!seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
  }
  for (const s of SP500_ALL_SYMS) {
    if (!seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
  }
  for (const s of Object.keys(INITIAL_RATINGS)) {
    if (!seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
  }
  return out;
}

export function getParentSectorForSymbol(sym: string): string {
  if (ALL_ETF_SET.has(sym)) return sym;
  if (SP500_SECTOR_BY_SYM[sym]) return SP500_SECTOR_BY_SYM[sym];
  for (const [etf, list] of Object.entries(ETF_HOLDINGS_MAP)) {
    if (etf.startsWith('XL') && list.includes(sym)) return etf;
  }
  for (const [etf, list] of Object.entries(ETF_HOLDINGS_MAP)) {
    if (list.includes(sym)) return etf;
  }
  return 'XLK';
}
