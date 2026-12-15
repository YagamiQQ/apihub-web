<script setup lang="ts">
useHead({
  title: 'Проверка контрагента по ИНН — APIHub',
  meta: [
    {
      name: 'description',
      content: 'Проверка контрагента по ИНН или ОГРН: статус, реестр МСП, финансы, налоги, численность, налоговый долг и риски с источниками. Демо API без регистрации.',
    },
  ],
})

type RiskLevel = 'INFO' | 'LOW' | 'MEDIUM' | 'HIGH' | 'UNKNOWN'
type Severity = 'INFO' | 'LOW' | 'MEDIUM' | 'HIGH'
type Category = 'MICRO' | 'SMALL' | 'MEDIUM' | null
type SectionStatus = 'idle' | 'loading' | 'success' | 'error'

interface PartyName {
  short_with_opf?: string | null
  full_with_opf?: string | null
}

interface Identity {
  type: 'LEGAL' | 'INDIVIDUAL'
  name: PartyName
  opf?: string | null
  okved?: string | null
  region?: string | null
  category?: Category
}

interface StatusSection {
  in_msp: boolean
  active: boolean | null
  category?: Category
  source?: string | null
}

interface MspSection {
  available: boolean
  source?: string | null
  updated_at?: string | null
  category?: Category
  included_date?: string | null
  renew?: boolean | null
}

interface FinanceYear {
  year: number
  income?: number | null
  revenue?: number | null
  expense?: number | null
  profit?: number | null
}

interface FinanceSection {
  available: boolean
  source?: string | null
  updated_at?: string | null
  years?: FinanceYear[]
}

interface TaxesSection {
  available: boolean
  source?: string | null
  updated_at?: string | null
  year?: number | null
  total?: number | null
  by_type?: Record<string, number> | null
  tax_modes?: string[] | null
}

interface HeadcountSection {
  available: boolean
  source?: string | null
  updated_at?: string | null
  year?: number | null
  count?: number | null
}

interface DebtSection {
  available: boolean
  source?: string | null
  updated_at?: string | null
  as_of?: string | null
  tax?: number | null
  penalty?: number | null
  fine?: number | null
  total?: number | null
  has_debt?: boolean | null
}

interface Risk {
  code: string
  severity: Severity
  message: string
  source: string
  evidence: Record<string, unknown>
}

interface SourceRef {
  name: string
  matched: boolean
  updated_at?: string | null
  error?: string | null
}

interface Completeness {
  score: number
  available: string[]
  missing: string[]
}

// PRO-секция ответа: free получает locked+preview без значений, PRO — data.
// Web показывает только то, что положил сервер: preview для locked и data
// для открытых секций.
interface PaidSection {
  locked?: boolean
  available?: boolean
  preview?: string
  error?: string | null
  data?: Record<string, unknown> | null
}

interface UpgradeInfo {
  plan?: string
  url?: string
}

interface PaidRow {
  label: string
  value: string
}

interface SearchItem {
  inn: string
  ogrn?: string | null
  type?: string | null
  name?: string | null
  short_name?: string | null
  status?: string | null
  address?: string | null
  okved?: string | null
  registration_date?: string | null
  source?: string | null
  found_in?: string | null
}

interface PartyCheck {
  inn: string
  ogrn?: string | null
  checked_at: string
  rules_version: string
  identity: Identity
  status: StatusSection
  msp?: MspSection
  finance?: FinanceSection
  taxes?: TaxesSection
  headcount?: HeadcountSection
  debt?: DebtSection
  risks: Risk[]
  risk_level: RiskLevel
  sources: SourceRef[]
  completeness: Completeness
  disclaimer: string
  sections?: Record<string, PaidSection | undefined> | null
  upgrade?: UpgradeInfo | null
}

type DemoKey = 'clean' | 'medium' | 'high' | 'pro'

const route = useRoute()
const { accessToken } = useAuth()
const { openLogin } = useAuthModal()

const query = ref('')
const result = ref<PartyCheck | null>(null)
const pageStatus = ref<SectionStatus>('idle')
const errorTitle = ref('')
const errorMessage = ref('')
const errorHint = ref('')
const errorAction = ref<'pro' | null>(null)
const isDemo = ref(false)
const responseMs = ref<number | null>(null)
const lastRequest = ref<{ kind: 'inn' | 'ogrn'; value: string } | null>(null)

const suggestions = ref<SearchItem[]>([])
const suggestionsOpen = ref(false)
const suggestionsLoading = ref(false)
const suggestionsError = ref('')
const activeSuggestion = ref(-1)

let controller: AbortController | null = null
let observer: IntersectionObserver | null = null
let searchController: AbortController | null = null
let searchTimer: ReturnType<typeof setTimeout> | null = null
let searchSeq = 0
let blurTimer: ReturnType<typeof setTimeout> | null = null

// ── Граф связей (PRO) ──
interface GraphNode {
  id: string
  type?: string
  inn?: string | null
  ogrn?: string | null
  innfl?: string | null
  name?: string | null
  shortName?: string | null
  region?: string | null
  address?: string | null
  manualReview?: boolean | null
  manualReviewReason?: string | null
}

interface GraphEdge {
  type?: string
  from?: string
  to?: string
  source?: string | null
  confidence?: number | null
  evidence?: Record<string, unknown> | null
  validFrom?: string | null
  validTo?: string | null
  manualReview?: boolean | null
  manualReviewReason?: string | null
}

interface GraphRisk {
  code?: string
  severity?: string
  message?: string
  source?: string
  evidence?: Record<string, unknown> | null
}

interface GraphMetaGroup {
  id?: string
  type?: string
  label?: string
  companies?: string[]
  inns?: string[]
  confidence?: number | null
  evidence?: Record<string, unknown> | null
  depth?: number | null
}

interface GraphManualReview {
  id?: string
  kind?: string
  reason?: string
  nodeType?: string
  edgeType?: string
  from?: string
  to?: string
  confidence?: number | null
  source?: string | null
}

interface GraphResponse {
  inn?: string
  depth?: number
  available?: boolean
  locked?: boolean | null
  source?: string
  nodes?: GraphNode[]
  edges?: GraphEdge[]
  groups?: Record<string, string[]>
  manualReview?: GraphManualReview[]
  metaGroups?: GraphMetaGroup[]
  holdings?: GraphMetaGroup[]
  risks?: GraphRisk[]
  graphRulesVersion?: string
  truncated?: boolean
  error?: string | null
}

type GraphState = 'idle' | 'loading' | 'ready' | 'locked' | 'unavailable' | 'error'

const graphState = ref<GraphState>('idle')
const graphApi = ref<GraphResponse | null>(null)
const graphError = ref('')
const graphDepth = ref(2)
const selectedGraphNodeId = ref<string | null>(null)
const selectedGraphEdgeKey = ref<string | null>(null)
let graphController: AbortController | null = null
let graphSeq = 0

const GRAPH_EDGE_TYPES = [
  'FOUNDER_OF',
  'MANAGER_OF',
  'BRANCH_OF',
  'PREDECESSOR_OF',
  'SUCCESSOR_OF',
  'SAME_ADDRESS',
  'AFFILIATED_WITH',
] as const

const GRAPH_EDGE_LABELS: Record<string, string> = {
  FOUNDER_OF: 'Учредитель',
  MANAGER_OF: 'Руководитель',
  BRANCH_OF: 'Филиал',
  PREDECESSOR_OF: 'Предшественник',
  SUCCESSOR_OF: 'Правопреемник',
  SAME_ADDRESS: 'Общий адрес',
  AFFILIATED_WITH: 'Аффилированность',
}

const GRAPH_EDGE_FULL_LABELS: Record<string, string> = {
  FOUNDER_OF: 'FOUNDER_OF — учредитель',
  MANAGER_OF: 'MANAGER_OF — руководитель',
  BRANCH_OF: 'BRANCH_OF — филиал',
  PREDECESSOR_OF: 'PREDECESSOR_OF — правопредшественник',
  SUCCESSOR_OF: 'SUCCESSOR_OF — правопреемник',
  SAME_ADDRESS: 'SAME_ADDRESS — общий адрес',
  AFFILIATED_WITH: 'AFFILIATED_WITH — аффилированность',
}

const GRAPH_NODE_LABELS: Record<string, string> = {
  company: 'Компания',
  person: 'Физлицо',
  address: 'Адрес',
  contact: 'Контакт',
}

const GRAPH_NODE_SHORT: Record<string, string> = {
  company: 'ЮЛ',
  person: 'ФЛ',
  address: 'АД',
  contact: 'КТ',
}

const graphTypes = ref<string[]>([...GRAPH_EDGE_TYPES])

// ── Выгрузки и отчёт ──
type ExportKind = 'export' | 'report'
type ExportFormat = 'csv' | 'xlsx' | 'pdf'
const EXPORT_FORMATS: ExportFormat[] = ['csv', 'xlsx', 'pdf']
const exportBusy = ref<string | null>(null)
const exportError = ref('')
const exportSuccess = ref('')

// ── Мониторинг в карточке ──
type MonitoringUiState = 'idle' | 'loading' | 'subscribed' | 'unsubscribed' | 'unauth' | 'forbidden' | 'error'
const monitoringState = ref<MonitoringUiState>('idle')
const monitoringBusy = ref(false)
const monitoringMessage = ref('')
const monitoringIsSubscribed = ref(false)
const monitoringTouched = ref(false)
let monitoringController: AbortController | null = null
let monitoringSeq = 0

class RequestError extends Error {
  constructor(
    readonly kind: 'badRequest' | 'notFound' | 'unavailable' | 'paymentRequired' | 'network' | 'unknown',
    message: string,
    readonly hint = '',
  ) {
    super(message)
  }
}

const DEMO_EXAMPLES: Array<{ key: DemoKey; label: string }> = [
  { key: 'clean', label: 'Чистый профиль' },
  { key: 'medium', label: 'Средний риск' },
  { key: 'high', label: 'Высокий риск' },
  { key: 'pro', label: 'С PRO-блоками' },
]

const CATEGORY_LABELS: Record<string, string> = {
  MICRO: 'Микропредприятие',
  SMALL: 'Малое предприятие',
  MEDIUM: 'Среднее предприятие',
}

const SOURCE_LABELS: Record<string, string> = {
  msp: 'Реестр МСП',
  bfo: 'Бухгалтерская отчётность',
  paytax: 'Уплаченные налоги',
  snr: 'Спецрежимы',
  sshr: 'Среднесписочная численность',
  debtam: 'Налоговая задолженность',
  egrul: 'ЕГРЮЛ',
  graph: 'Граф связей',
  check_flags: 'Риск-флаги ФНС',
  history: 'История изменений ЕГРЮЛ',
  finance_history: 'Историческая отчётность',
  courts: 'Суды',
  fssp: 'ФССП',
  enforcement: 'Исполнительные производства',
  bankruptcy: 'Банкротство',
  licenses: 'Лицензии',
  contacts: 'Контакты',
  monitoring: 'Мониторинг',
  sanctions: 'Санкционные списки OFAC/EU/UK',
  'ofac/eu/uk': 'Санкционные списки OFAC/EU/UK',
  cbr: 'Предупреждающий список ЦБ РФ',
  inspections: 'Проверки контрольно-надзорных органов',
  'proverki.gov.ru': 'Единый реестр проверок (ЕРП)',
  apifns: 'API-ФНС',
  'api-fns': 'API-ФНС',
}

// Порядок и подписи PRO-блоков. Ключи совпадают с entitlements из
// party-check-monetization: check.egrul, check.graph, ...
const PRO_SECTION_META: Array<{ key: string; title: string; fallback: string }> = [
  { key: 'egrul', title: 'ЕГРЮЛ-карточка', fallback: 'Адрес, руководитель, учредители и филиалы доступны в PRO' },
  { key: 'graph', title: 'Граф связей', fallback: 'Учредители, общие адреса и аффилированность доступны в PRO' },
  { key: 'check_flags', title: 'Риск-флаги ФНС', fallback: 'Позитив и негатив ФНС, флаги рисков доступны в PRO' },
  { key: 'history', title: 'История изменений', fallback: 'История изменений ЕГРЮЛ доступна в PRO' },
  { key: 'finance_history', title: 'Историческая отчётность', fallback: 'Историческая финансовая отчётность доступна в PRO' },
  { key: 'sanctions', title: 'Санкции', fallback: 'Санкционные списки OFAC/EU/UK доступны в PRO' },
  { key: 'cbr', title: 'Список ЦБ РФ', fallback: 'Предупреждающий список ЦБ РФ доступен в PRO' },
  { key: 'inspections', title: 'Проверки', fallback: 'Проверки контрольно-надзорных органов доступны в PRO' },
  { key: 'courts', title: 'Суды', fallback: 'Арбитражные дела доступны в PRO' },
  { key: 'enforcement', title: 'ФССП', fallback: 'Исполнительные производства доступны в PRO' },
  { key: 'bankruptcy', title: 'Банкротство', fallback: 'Проверка банкротства и Федресурса доступна в PRO' },
  { key: 'licenses', title: 'Лицензии', fallback: 'Действующие лицензии доступны в PRO' },
  { key: 'contacts', title: 'Контакты', fallback: 'Телефоны, email и сайты доступны в PRO' },
  { key: 'contracts', title: 'Госзакупки', fallback: 'Государственные контракты доступны в PRO' },
  { key: 'rnp', title: 'РНП ФАС', fallback: 'Реестр недобросовестных поставщиков доступен в PRO' },
  { key: 'trademarks', title: 'Товарные знаки', fallback: 'Товарные знаки и патенты доступны в PRO' },
  { key: 'monitoring', title: 'Мониторинг', fallback: 'Мониторинг изменений и выгрузки доступны в PRO' },
]

// Free-ответ: все PRO-блоки закрыты, preview не содержит значений полей.
const FREE_SECTIONS: Record<string, PaidSection> = {
  egrul: { locked: true, preview: 'Адрес, руководитель и учредители доступны в PRO' },
  graph: { locked: true, preview: 'Найдено 4 связи — доступны в PRO' },
  check_flags: { locked: true, preview: 'Риск-флаги ФНС доступны в PRO' },
  history: { locked: true, preview: 'История изменений ЕГРЮЛ доступна в PRO' },
  finance_history: { locked: true, preview: 'Историческая финансовая отчётность доступна в PRO' },
  sanctions: { locked: true, preview: 'Санкционные списки OFAC/EU/UK доступны в PRO' },
  cbr: { locked: true, preview: 'Предупреждающий список ЦБ РФ доступен в PRO' },
  inspections: { locked: true, preview: 'Проверки контрольно-надзорных органов доступны в PRO' },
  courts: { locked: true, preview: 'Есть арбитражные дела — подробности в PRO' },
  enforcement: { locked: true, preview: 'Сведения ФССП доступны в PRO' },
  bankruptcy: { locked: true, preview: 'Проверка банкротства доступна в PRO' },
  licenses: { locked: true, preview: 'Лицензии доступны в PRO' },
  contacts: { locked: true, preview: 'Телефоны, email и сайты доступны в PRO' },
  contracts: { locked: true, preview: 'Государственные контракты доступны в PRO' },
  rnp: { locked: true, preview: 'Реестр недобросовестных поставщиков доступен в PRO' },
  trademarks: { locked: true, preview: 'Товарные знаки и патенты доступны в PRO' },
  monitoring: { locked: true, preview: 'Мониторинг изменений доступен в PRO' },
}

// PRO-ответ: блоки открыты; data — те же поля, что присылает suggestions.
const PRO_SECTIONS: Record<string, PaidSection> = {
  egrul: {
    locked: false,
    available: true,
    data: {
      inn: '7701234567',
      ogrn: '1157746123456',
      kpp: '770101001',
      shortName: 'ООО «Ромашка»',
      status: 'Действующее',
      dateReg: '2021-08-01',
      dateOgrn: '2021-08-01',
      okopf: 'Общество с ограниченной ответственностью',
      okopfCode: '12300',
      okfs: '16',
      okogu: '4210014',
      okpo: '12345678',
      oktmo: '45382000',
      okato: '45286555000',
      address: 'г. Москва, ул. Примерная, д. 1',
      addressDetails: 'этаж 2, офис 201',
      addressIndex: '123456',
      addressDate: '2021-08-01',
      addressKladrCode: '770000000000001',
      okved: '62.01',
      okvedText: 'Разработка компьютерного программного обеспечения',
      okvedDate: '2021-08-01',
      additionalOkved: [
        { code: '62.02', text: 'Деятельность консультативная в области компьютерных технологий' },
      ],
      charterCapital: { amount: 10_000, type: 'Уставный капитал', date: '2021-08-01' },
      manager: { name: 'Иванов Иван Иванович', role: 'Генеральный директор', innfl: '770101001001' },
      founders: [
        { name: 'Иванов Иван Иванович', innfl: '770101001001', sharePercent: '100', shareAmount: '10000', type: 'ФЛ' },
      ],
      contacts: {
        phones: ['+7 495 000-00-00'],
        emails: ['info@example.ru'],
        sites: ['example.ru'],
      },
      licenses: [
        { number: 'ЛО-77-01-000000', authority: 'Роскомнадзор', from: '2022-01-15' },
      ],
      branches: [
        { name: 'Филиал в Санкт-Петербурге', address: 'г. Санкт-Петербург, Невский пр., д. 10' },
      ],
      representatives: [
        { name: 'Представительство в Казани', address: 'г. Казань, ул. Баумана, д. 5' },
      ],
      predecessors: [
        { name: 'ООО «Ромашка-Прайм»', inn: '7701234560', ogrn: '1107746000000' },
      ],
      successors: [
        { name: 'ООО «Ромашка-Холдинг»', inn: '7701234568', ogrn: '1207746000000' },
      ],
      history: [
        { date: '2025-03-15', type: 'Руководитель', description: 'Смена руководителя' },
        { date: '2024-11-20', type: 'Адрес', description: 'Изменение адреса' },
      ],
      source: 'apifns',
      updated_at: '2026-12-13T12:00:00Z',
    },
  },
  graph: {
    locked: false,
    available: true,
    data: {
      manager: { name: 'Иванов Иван Иванович', role: 'Генеральный директор' },
      founders: [
        { name: 'Иванов Иван Иванович', innfl: '770101001001', share: '10000', sharePercent: '100', shareAmount: '10000', type: 'ФЛ', date: '2021-08-01' },
      ],
      predecessors: [
        { name: 'ООО «Ромашка-Прайм»', inn: '7701234560' },
      ],
      successors: [
        { name: 'ООО «Ромашка-Холдинг»', inn: '7701234568' },
      ],
      source: 'apifns',
    },
  },
  check_flags: {
    locked: false,
    available: true,
    data: {
      flags: [
        { code: 'RECENTLY_REGISTERED', kind: 'POSITIVE', title: 'Организация зарегистрирована в 2021 году', value: 'действующая' },
        { code: 'TAX_RISK', kind: 'NEGATIVE', title: 'Налоговый риск', value: 'не выявлен' },
      ],
      positive: {
        text: 'Компания включена в реестр МСП, отчётность сдаётся, среднесписочная численность стабильна',
        inMsp: true,
        sshr: 42,
        mspCategory: 'SMALL',
        mspIncludedDate: '2021-08-01',
        mspSupport: ['Нацпроект «Цифровая экономика»'],
      },
      negative: {
        text: 'Существенных негативных флагов не выявлено',
        employeeCount: 42,
        taxRisk: 'низкий',
      },
      source: 'apifns',
      updated_at: '2026-12-13T12:00:00Z',
    },
  },
  history: {
    locked: false,
    available: true,
    data: {
      count: 2,
      events: [
        { date: '2025-03-15', type: 'Руководитель', description: 'Смена руководителя' },
        { date: '2024-11-20', type: 'Адрес', description: 'Изменение адреса' },
      ],
      source: 'apifns',
      updated_at: '2026-12-13T12:00:00Z',
    },
  },
  finance_history: {
    locked: false,
    available: true,
    data: {
      available: true,
      count: 2,
      years: [
        {
          year: 2025,
          revenue: '14800000',
          expense: '11500000',
          profit: '3300000',
          available: true,
          rawLines: { 2110: '14800000', 2120: '11500000', 2400: '3300000' },
        },
        {
          year: 2024,
          revenue: '12500000',
          expense: '10100000',
          profit: '2400000',
          available: true,
          rawLines: { 2110: '12500000', 2120: '10100000', 2400: '2400000' },
        },
      ],
      source: 'apifns',
      updated_at: '2026-12-13T12:00:00Z',
    },
  },
  sanctions: {
    locked: false,
    available: true,
    data: {
      count: 0,
      matches: [],
      source: 'sanctions',
      updated_at: '2026-12-13T12:00:00Z',
    },
  },
  cbr: {
    locked: false,
    available: true,
    data: {
      count: 0,
      matches: [],
      source: 'cbr',
      updated_at: '2026-12-13T12:00:00Z',
    },
  },
  inspections: {
    locked: false,
    available: true,
    data: {
      count: 1,
      records: [
        {
          number: '294000000000',
          inn: '7701234567',
          orgName: 'ООО «Ромашка»',
          authority: 'Роспотребнадзор',
          kind: 'Внеплановая',
          form: 'Проверка',
          status: 'Завершена',
          startDate: '2025-05-12',
          endDate: '2025-05-16',
          result: 'Нарушений не выявлено',
          sourceUrl: 'https://proverki.gov.ru/',
          fetchedAt: '2026-12-13T12:00:00Z',
        },
      ],
      source: 'proverki.gov.ru',
      updated_at: '2026-12-13T12:00:00Z',
      available: true,
    },
  },
  courts: { locked: false, available: false },
  enforcement: { locked: false, available: false },
  bankruptcy: { locked: false, available: false },
  licenses: {
    locked: false,
    available: true,
    data: {
      count: 1,
      records: [
        {
          number: 'ЛО-77-01-000000',
          activity: 'Радиовещание',
          authority: 'Роскомнадзор',
          from: '2022-01-15',
          to: '2027-01-14',
          status: 'Действующая',
        },
      ],
      source: 'apifns',
      updated_at: '2026-12-13T12:00:00Z',
    },
  },
  contacts: {
    locked: false,
    available: true,
    data: {
      count: 1,
      phones: ['+7 495 000-00-00'],
      emails: ['info@example.ru'],
      sites: ['example.ru'],
      records: [{ 'Телефон': ['+7 495 000-00-00'], 'e-mail': ['info@example.ru'], 'Сайт': ['example.ru'] }],
      source: 'apifns',
      updated_at: '2026-12-13T12:00:00Z',
    },
  },
  contracts: { locked: false, available: false },
  rnp: { locked: false, available: false },
  trademarks: { locked: false, available: false },
  monitoring: {
    locked: false,
    available: true,
    data: {
      count: 2,
      events: [
        { date: '2026-12-01', type: 'Изменение руководителя' },
        { date: '2026-11-01', type: 'Изменение адреса' },
      ],
      source: 'apifns',
      updated_at: '2026-12-13T12:00:00Z',
    },
  },
}

const TAX_MODE_LABELS: Record<string, string> = {
  osn: 'ОСН',
  usn: 'УСН',
  ausn: 'АУСН',
  eshn: 'ЕСХН',
  srp: 'СРП',
  patent: 'Патент',
}

const RISK_CONFIG: Record<RiskLevel, { label: string; description: string; tone: 'ok' | 'warn' | 'bad' | 'neutral' }> = {
  HIGH: {
    label: 'Высокий риск',
    description: 'Обнаружены существенные риски. Проверьте детали и источники перед сделкой.',
    tone: 'bad',
  },
  MEDIUM: {
    label: 'Средний риск',
    description: 'Есть риски, требующие внимания. Изучите список и evidence ниже.',
    tone: 'warn',
  },
  LOW: {
    label: 'Низкий риск',
    description: 'Существенных рисков по доступным источникам не обнаружено.',
    tone: 'ok',
  },
  INFO: {
    label: 'Информационный уровень',
    description: 'Найдены только информационные признаки, они не повышают уровень риска.',
    tone: 'neutral',
  },
  UNKNOWN: {
    label: 'Недостаточно данных',
    description: 'По доступным источникам нельзя достоверно оценить риск.',
    tone: 'neutral',
  },
}

const SEVERITY_CONFIG: Record<Severity, { label: string; tone: 'ok' | 'warn' | 'bad' | 'neutral' }> = {
  HIGH: { label: 'Высокий', tone: 'bad' },
  MEDIUM: { label: 'Средний', tone: 'warn' },
  LOW: { label: 'Низкий', tone: 'ok' },
  INFO: { label: 'Инфо', tone: 'neutral' },
}

// ─────────────────────────────── Демо-фикстуры ───────────────────────────────
// Используются только по явному ?demo=..., чтобы UI и e2e работали без gateway.
// Реальный запрос по ИНН/ОГРН они не подменяют.

const DEMO_CLEAN: PartyCheck = {
  inn: '7701234567',
  ogrn: '1157746123456',
  checked_at: '2026-12-13T12:00:00Z',
  rules_version: '2026-12-13.1',
  identity: {
    type: 'LEGAL',
    name: {
      short_with_opf: 'ООО «Ромашка»',
      full_with_opf: 'Общество с ограниченной ответственностью «Ромашка»',
    },
    opf: 'ООО',
    okved: '62.01 — Разработка компьютерного программного обеспечения',
    region: 'Москва',
    category: 'SMALL',
  },
  status: { in_msp: true, active: null, category: 'SMALL', source: 'msp' },
  msp: { available: true, category: 'SMALL', included_date: '2021-08-01', renew: true, source: 'msp' },
  finance: {
    available: true,
    source: 'bfo',
    years: [
      { year: 2024, income: 12_500_000, expense: 10_100_000, profit: 2_400_000 },
      { year: 2025, income: 14_800_000, expense: 11_500_000, profit: 3_300_000 },
    ],
  },
  taxes: {
    available: true,
    year: 2025,
    total: 1_200_000,
    by_type: { vat: 620_000, income: 580_000 },
    tax_modes: ['osn'],
    source: 'paytax+snr',
  },
  headcount: { available: true, year: 2026, count: 42, source: 'sshr' },
  debt: {
    available: true,
    as_of: '2026-12-01',
    tax: 0,
    penalty: 0,
    fine: 0,
    total: 0,
    has_debt: false,
    source: 'debtam',
  },
  risks: [],
  risk_level: 'LOW',
  sources: [
    { name: 'msp', matched: true, updated_at: '2026-12-10T00:00:00Z' },
    { name: 'bfo', matched: true, updated_at: '2026-12-05T00:00:00Z' },
    { name: 'paytax', matched: true },
    { name: 'snr', matched: true },
    { name: 'sshr', matched: true },
    { name: 'debtam', matched: true, updated_at: '2026-12-01T00:00:00Z' },
    { name: 'egrul', matched: false },
    { name: 'courts', matched: false },
    { name: 'fssp', matched: false },
    { name: 'bankruptcy', matched: false },
    { name: 'sanctions', matched: false },
  ],
  completeness: {
    score: 0.82,
    available: ['msp', 'bfo', 'paytax', 'snr', 'sshr', 'debtam'],
    missing: ['egrul', 'courts', 'fssp', 'bankruptcy', 'sanctions'],
  },
  sections: FREE_SECTIONS,
  upgrade: { plan: 'PRO', url: '/pricing#pro' },
  disclaimer: 'Не является юридическим заключением; данные носят справочный характер.',
}

const DEMO_MEDIUM: PartyCheck = {
  inn: '7736207543',
  ogrn: '1027739244741',
  checked_at: '2026-12-13T12:00:00Z',
  rules_version: '2026-12-13.1',
  identity: {
    type: 'LEGAL',
    name: {
      short_with_opf: 'ООО «Яндекс»',
      full_with_opf: 'Общество с ограниченной ответственностью «Яндекс»',
    },
    opf: 'ООО',
    okved: '62.01 — Разработка компьютерного программного обеспечения',
    region: 'Москва',
    category: 'MEDIUM',
  },
  status: { in_msp: true, active: null, category: 'MEDIUM', source: 'msp' },
  msp: { available: true, category: 'MEDIUM', included_date: '2016-08-01', renew: true, source: 'msp' },
  finance: {
    available: true,
    source: 'bfo',
    years: [
      { year: 2024, income: 100_000_000, expense: 88_000_000, profit: 8_000_000 },
      { year: 2025, income: 42_000_000, expense: 45_500_000, profit: -3_500_000 },
    ],
  },
  taxes: {
    available: true,
    year: 2025,
    total: 9_400_000,
    by_type: { vat: 6_100_000, income: 3_300_000 },
    tax_modes: ['osn'],
    source: 'paytax+snr',
  },
  headcount: { available: true, year: 2026, count: 1200, source: 'sshr' },
  debt: {
    available: true,
    as_of: '2026-12-01',
    tax: 0,
    penalty: 0,
    fine: 0,
    total: 0,
    has_debt: false,
    source: 'debtam',
  },
  risks: [
    {
      code: 'REVENUE_DROP',
      severity: 'MEDIUM',
      message: 'Выручка упала на 58% год к году',
      source: 'bfo',
      evidence: { year: 2025, prev: 100_000_000, current: 42_000_000 },
    },
    {
      code: 'LOSS',
      severity: 'MEDIUM',
      message: 'Убыток по последней отчётности: 3 500 000 ₽',
      source: 'bfo',
      evidence: { year: 2025, profit: -3_500_000 },
    },
  ],
  risk_level: 'MEDIUM',
  sources: [
    { name: 'msp', matched: true, updated_at: '2026-12-10T00:00:00Z' },
    { name: 'bfo', matched: true, updated_at: '2026-12-05T00:00:00Z' },
    { name: 'paytax', matched: true },
    { name: 'snr', matched: true },
    { name: 'sshr', matched: true },
    { name: 'debtam', matched: true, updated_at: '2026-12-01T00:00:00Z' },
    { name: 'egrul', matched: false },
    { name: 'courts', matched: false },
    { name: 'fssp', matched: false },
    { name: 'bankruptcy', matched: false },
    { name: 'sanctions', matched: false },
  ],
  completeness: {
    score: 0.78,
    available: ['msp', 'bfo', 'paytax', 'snr', 'sshr', 'debtam'],
    missing: ['egrul', 'courts', 'fssp', 'bankruptcy', 'sanctions'],
  },
  sections: FREE_SECTIONS,
  upgrade: { plan: 'PRO', url: '/pricing#pro' },
  disclaimer: 'Не является юридическим заключением; данные носят справочный характер.',
}

const DEMO_HIGH: PartyCheck = {
  inn: '7709876543',
  ogrn: '1157746987654',
  checked_at: '2026-12-13T12:00:00Z',
  rules_version: '2026-12-13.1',
  identity: {
    type: 'LEGAL',
    name: {
      short_with_opf: 'ООО «Вектор-Трейд»',
      full_with_opf: 'Общество с ограниченной ответственностью «Вектор-Трейд»',
    },
    opf: 'ООО',
    okved: '46.90 — Неспециализированная оптовая торговля',
    region: 'Московская область',
    category: 'MICRO',
  },
  status: { in_msp: true, active: null, category: 'MICRO', source: 'msp' },
  msp: { available: true, category: 'MICRO', included_date: '2025-11-20', renew: false, source: 'msp' },
  finance: { available: false, source: 'bfo', years: [] },
  taxes: {
    available: true,
    year: 2024,
    total: 120_000,
    by_type: { vat: 70_000, income: 50_000 },
    tax_modes: ['usn'],
    source: 'paytax+snr',
  },
  headcount: { available: false, source: 'sshr' },
  debt: {
    available: true,
    as_of: '2026-12-01',
    tax: 410_000,
    penalty: 45_000,
    fine: 25_000,
    total: 480_000,
    has_debt: true,
    source: 'debtam',
  },
  risks: [
    {
      code: 'TAX_DEBT',
      severity: 'HIGH',
      message: 'Налоговая задолженность 480 000 ₽ — больше 100 000 ₽',
      source: 'debtam',
      evidence: { total: 480_000, threshold: 100_000, as_of: '2026-12-01' },
    },
    {
      code: 'NO_FINANCIAL_REPORTING',
      severity: 'MEDIUM',
      message: 'Нет бухгалтерской отчётности за последний доступный год',
      source: 'bfo',
      evidence: { last_year: null },
    },
  ],
  risk_level: 'HIGH',
  sources: [
    { name: 'msp', matched: true, updated_at: '2026-12-10T00:00:00Z' },
    { name: 'bfo', matched: false, error: 'no_data' },
    { name: 'paytax', matched: true },
    { name: 'snr', matched: true },
    { name: 'sshr', matched: false, error: 'no_data' },
    { name: 'debtam', matched: true, updated_at: '2026-12-01T00:00:00Z' },
    { name: 'egrul', matched: false },
    { name: 'courts', matched: false },
    { name: 'fssp', matched: false },
    { name: 'bankruptcy', matched: false },
    { name: 'sanctions', matched: false },
  ],
  completeness: {
    score: 0.46,
    available: ['msp', 'paytax', 'snr', 'debtam'],
    missing: ['bfo', 'sshr', 'egrul', 'courts', 'fssp', 'bankruptcy', 'sanctions'],
  },
  sections: FREE_SECTIONS,
  upgrade: { plan: 'PRO', url: '/pricing#pro' },
  disclaimer: 'Не является юридическим заключением; данные носят справочный характер.',
}

const DEMO_PRO: PartyCheck = {
  ...DEMO_CLEAN,
  checked_at: '2026-12-13T12:05:00Z',
  sections: PRO_SECTIONS,
  upgrade: null,
}

const DEMO_FIXTURES: Record<DemoKey, PartyCheck> = {
  clean: DEMO_CLEAN,
  medium: DEMO_MEDIUM,
  high: DEMO_HIGH,
  pro: DEMO_PRO,
}

// ─────────────────────────────── Состояние и запрос ───────────────────────────────

const riskConfig = computed(() => {
  const level = result.value?.risk_level ?? 'UNKNOWN'
  return RISK_CONFIG[level] ?? RISK_CONFIG.UNKNOWN
})

const hasData = computed(() => pageStatus.value === 'success' && result.value !== null)

function normalizeInput(value: string): string {
  return value.replace(/[^\d]/g, '')
}

function validate(value: string): { kind: 'inn' | 'ogrn'; value: string } | string {
  const digits = normalizeInput(value)
  if (!digits) return 'Введите ИНН, ОГРН или название компании.'
  if (digits.length === 10 || digits.length === 12) return { kind: 'inn', value: digits }
  if (digits.length === 13 || digits.length === 15) return { kind: 'ogrn', value: digits }
  return 'ИНН содержит 10 или 12 цифр, ОГРН — 13 или 15. Проверьте номер.'
}

function isNumericQuery(value: string): boolean {
  return /^[\d\s-]+$/.test(value.trim())
}

function onQueryInput(event: Event) {
  const target = event.target as HTMLInputElement | null
  if (!target) return
  query.value = target.value.slice(0, 100)
  activeSuggestion.value = -1
  scheduleSearch(query.value)
}

function closeSuggestions() {
  suggestionsOpen.value = false
  activeSuggestion.value = -1
}

function onSearchFocus() {
  if (query.value.trim().length >= 2) {
    if (suggestions.value.length || suggestionsError.value) suggestionsOpen.value = true
    else scheduleSearch(query.value)
  }
}

function onSearchBlur() {
  if (blurTimer) clearTimeout(blurTimer)
  blurTimer = setTimeout(() => closeSuggestions(), 160)
}

function scheduleSearch(raw: string) {
  if (searchTimer) clearTimeout(searchTimer)
  const q = raw.trim()
  if (q.length < 2) {
    searchController?.abort()
    searchController = null
    searchSeq += 1
    suggestions.value = []
    suggestionsError.value = ''
    suggestionsLoading.value = false
    closeSuggestions()
    return
  }
  searchTimer = setTimeout(() => {
    void runSearch(q)
  }, 280)
}

async function runSearch(raw: string) {
  const q = raw.trim()
  if (q.length < 2) return
  const seq = ++searchSeq
  searchController?.abort()
  const localController = new AbortController()
  searchController = localController
  suggestionsLoading.value = true
  suggestionsError.value = ''
  try {
    const params = new URLSearchParams({ q, limit: '5' })
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (accessToken.value) headers.Authorization = `Bearer ${accessToken.value}`
    const response = await fetch(`/api/v1/party/search?${params.toString()}`, {
      signal: localController.signal,
      headers,
    })
    if (!response.ok) throw new Error(`search ${response.status}`)
    const json = await response.json().catch(() => null)
    const payload = json?.data ?? json
    const items = Array.isArray(payload?.items) ? payload.items : []
    if (seq !== searchSeq || localController.signal.aborted) return
    suggestions.value = items as SearchItem[]
    suggestionsOpen.value = true
    activeSuggestion.value = -1
  } catch {
    if (seq !== searchSeq || localController.signal.aborted) return
    suggestions.value = []
    suggestionsError.value = 'Поиск временно недоступен'
    suggestionsOpen.value = true
    activeSuggestion.value = -1
  } finally {
    if (seq === searchSeq) suggestionsLoading.value = false
  }
}

function selectSuggestion(item: SearchItem) {
  if (!item?.inn) return
  query.value = item.inn
  closeSuggestions()
  if (searchTimer) clearTimeout(searchTimer)
  searchController?.abort()
  void runCheck(item.inn)
}

function onQueryKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    closeSuggestions()
    return
  }
  if (!suggestionsOpen.value || !suggestions.value.length) return
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    activeSuggestion.value = (activeSuggestion.value + 1) % suggestions.value.length
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    activeSuggestion.value = activeSuggestion.value <= 0
      ? suggestions.value.length - 1
      : activeSuggestion.value - 1
  } else if (event.key === 'Enter' && activeSuggestion.value >= 0) {
    event.preventDefault()
    selectSuggestion(suggestions.value[activeSuggestion.value])
  }
}

function suggestionTitle(item: SearchItem): string {
  return item.short_name || item.name || item.inn
}

function suggestionSubtitle(item: SearchItem): string {
  const parts = [
    item.type === 'INDIVIDUAL' ? 'ИП' : 'ЮЛ',
    item.status || '',
    item.address || '',
  ].filter(Boolean)
  return parts.join(' · ')
}

function setError(title: string, message: string, hint = '', action: 'pro' | null = null) {
  errorTitle.value = title
  errorMessage.value = message
  errorHint.value = hint
  errorAction.value = action
  pageStatus.value = 'error'
}

async function runCheck(raw: string) {
  const validated = validate(raw)
  if (typeof validated === 'string') {
    result.value = null
    isDemo.value = false
    lastRequest.value = null
    setError('Проверьте номер', validated, 'Подойдёт ИНН юрлица или ИП либо ОГРН/ОГРНИП, а также название компании.')
    return
  }

  closeSuggestions()
  controller?.abort()
  const localController = new AbortController()
  controller = localController
  const started = performance.now()

  lastRequest.value = validated
  result.value = null
  isDemo.value = false
  errorTitle.value = ''
  errorMessage.value = ''
  errorHint.value = ''
  errorAction.value = null
  responseMs.value = null
  exportError.value = ''
  exportSuccess.value = ''
  exportBusy.value = null
  resetGraph()
  resetMonitoring()
  pageStatus.value = 'loading'

  try {
    const params = new URLSearchParams({ [validated.kind]: validated.value })
    // JWT из cookie: gateway по нему определяет план (FREE / PRO_START / ...).
    // Без токена gateway отдаёт FREE-ответ с locked-секциями.
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (accessToken.value) headers.Authorization = `Bearer ${accessToken.value}`
    const response = await fetch(`/api/v1/party/check?${params.toString()}`, {
      signal: localController.signal,
      headers,
    })

    if (!response.ok) {
      if (response.status === 400) {
        throw new RequestError('badRequest', 'Номер не прошёл проверку. Проверьте контрольную сумму ИНН или ОГРН.', 'Если номер новый, попробуйте позже — реестры обновляются с задержкой.')
      }
      if (response.status === 404) {
        throw new RequestError('notFound', 'Контрагент не найден в доступных источниках.', 'Проверьте ИНН/ОГРН или попробуйте позже: часть источников обновляется раз в месяц.')
      }
      if (response.status === 402) {
        throw new RequestError('paymentRequired', 'Пакет PRO-проверок на этот месяц закончился, а на балансе недостаточно средств для оплаты дополнительных проверок.', 'Пополните баланс в личном кабинете или выберите тариф PRO — тогда проверка снова откроет все блоки.')
      }
      if (response.status === 502 || response.status === 503 || response.status === 504) {
        throw new RequestError('unavailable', 'Сервис проверки временно недоступен.', 'Попробуйте ещё раз через минуту.')
      }
      throw new RequestError('unknown', `Сервис вернул ошибку ${response.status}.`, 'Попробуйте повторить запрос позже.')
    }

    const json = await response.json().catch(() => null)
    const payload = (json?.data ?? json) as PartyCheck | null
    if (!payload || !payload.inn || !payload.identity || !payload.risk_level) {
      throw new RequestError('unknown', 'Не удалось разобрать ответ сервиса.', 'Попробуйте повторить запрос позже.')
    }

    if (localController.signal.aborted) return
    result.value = payload
    isDemo.value = false
    responseMs.value = Math.max(1, Math.round(performance.now() - started))
    pageStatus.value = 'success'
    void fetchGraph(2)
    void loadMonitoringStatus()
  } catch (error) {
    if (localController.signal.aborted) return
    if (error instanceof RequestError) {
      setError(
        error.kind === 'notFound'
          ? 'Контрагент не найден'
          : error.kind === 'unavailable'
            ? 'Сервис недоступен'
            : error.kind === 'paymentRequired'
              ? 'Лимит PRO-проверок исчерпан'
              : 'Не удалось выполнить проверку',
        error.message,
        error.hint,
        error.kind === 'paymentRequired' ? 'pro' : null,
      )
      return
    }
    setError(
      'Нет связи с сервисом',
      'Не удалось получить ответ. Проверьте подключение к интернету и повторите запрос.',
      'Если ошибка повторяется, напишите в поддержку.',
    )
  } finally {
    if (controller === localController) controller = null
  }
}

async function submitByName(raw: string) {
  await runSearch(raw)
  if (suggestionsLoading.value) {
    // runSearch could be superseded; guard below uses current suggestions
  }
  const items = suggestions.value
  if (items.length === 1) {
    selectSuggestion(items[0])
    return
  }
  if (items.length > 1) {
    suggestionsOpen.value = true
    activeSuggestion.value = 0
    return
  }
  result.value = null
  isDemo.value = false
  lastRequest.value = null
  if (suggestionsError.value) {
    setError(
      'Поиск временно недоступен',
      'Не удалось получить подсказки по названию.',
      'Введите ИНН или ОГРН — проверка по номеру работает напрямую.',
    )
    return
  }
  setError(
    'Компания не найдена',
    `По запросу «${raw}» не найдено компаний.`,
    'Уточните название или введите ИНН/ОГРН.',
  )
}

function submit() {
  if (pageStatus.value === 'loading') return
  const raw = query.value.trim()
  if (!raw) {
    closeSuggestions()
    result.value = null
    isDemo.value = false
    lastRequest.value = null
    setError('Проверьте запрос', 'Введите ИНН, ОГРН или название компании.', 'Например, 7707083893 или «Ромашка».')
    return
  }
  if (isNumericQuery(raw)) {
    void runCheck(raw)
    return
  }
  closeSuggestions()
  void submitByName(raw)
}

function repeat() {
  if (!lastRequest.value) return
  query.value = lastRequest.value.value
  void runCheck(lastRequest.value.value)
}

function applyDemo(key: DemoKey) {
  controller?.abort()
  controller = null
  searchController?.abort()
  if (searchTimer) clearTimeout(searchTimer)
  suggestions.value = []
  suggestionsError.value = ''
  suggestionsLoading.value = false
  closeSuggestions()
  const fixture = DEMO_FIXTURES[key]
  resetGraph()
  resetMonitoring()
  exportError.value = ''
  exportSuccess.value = ''
  exportBusy.value = null
  result.value = fixture
  query.value = fixture.inn
  isDemo.value = true
  responseMs.value = null
  errorTitle.value = ''
  errorMessage.value = ''
  errorHint.value = ''
  errorAction.value = null
  pageStatus.value = 'success'
}

onMounted(() => {
  const demoParam = String(route.query.demo ?? '')
  if (demoParam === 'clean' || demoParam === 'medium' || demoParam === 'high' || demoParam === 'pro') {
    applyDemo(demoParam)
    return
  }
  const inn = String(route.query.inn ?? '')
  const ogrn = String(route.query.ogrn ?? '')
  const fromUrl = inn || ogrn
  if (fromUrl) {
    query.value = fromUrl
    void runCheck(fromUrl)
  }
})

onBeforeUnmount(() => {
  controller?.abort()
  graphController?.abort()
  monitoringController?.abort()
  searchController?.abort()
  if (searchTimer) clearTimeout(searchTimer)
  if (blurTimer) clearTimeout(blurTimer)
  observer?.disconnect()
  observer = null
})

// ─────────────────────────────── Форматирование ───────────────────────────────

function formatMoney(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  return `${value.toLocaleString('ru-RU')} ₽`
}

function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  return value.toLocaleString('ru-RU')
}

function normalizeSpaces(value: string): string {
  return value.replace(/[\s\u00A0\u202F]+/g, ' ').trim()
}

function normalizeQuotes(value: string): string {
  return value.replace(/"([^"]*)"/g, '«$1»')
}

// Единая нормализация пользовательского текста: пробелы/неразрывные пробелы,
// кавычки "..." -> «...». Смысл и значения не переписываем.
function normalizeText(value: string): string {
  return normalizeQuotes(normalizeSpaces(value))
}

function formatDate(value: string | null | undefined, withTime = false): string {
  if (!value) return '—'
  const text = String(value).trim()
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  const date = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : new Date(text)
  if (Number.isNaN(date.getTime())) return text
  return new Intl.DateTimeFormat('ru-RU', withTime
    ? { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { day: '2-digit', month: 'long', year: 'numeric' }).format(date)
}

function categoryLabel(value?: Category): string {
  return value ? CATEGORY_LABELS[value] ?? value : 'Категория не указана'
}

function sourceLabel(name: string): string {
  return SOURCE_LABELS[name] ?? name
}

function taxModeLabel(mode: string): string {
  return TAX_MODE_LABELS[mode] ?? mode.toUpperCase()
}

function taxTypeLabel(key: string): string {
  const labels: Record<string, string> = {
    vat: 'НДС',
    income: 'Налог на прибыль',
    property: 'Налог на имущество',
    transport: 'Транспортный налог',
    land: 'Земельный налог',
    personal: 'НДФЛ',
    other: 'Прочее',
  }
  return labels[key] ?? key
}

function activeLabel(value: boolean | null | undefined): string {
  if (value === true) return 'Действующая'
  if (value === false) return 'Не действующая'
  return 'Статус ЕГРЮЛ недоступен'
}

function financeIncome(year: FinanceYear): number | null | undefined {
  return year.income ?? year.revenue ?? null
}

const financeRows = computed(() => {
  const years = result.value?.finance?.years ?? []
  return years.slice().sort((a, b) => b.year - a.year)
})

const taxTypeRows = computed(() => {
  const byType = result.value?.taxes?.by_type ?? null
  if (!byType) return []
  return Object.entries(byType).map(([key, value]) => ({ key, label: taxTypeLabel(key), value }))
})

function evidenceLabel(key: string): string {
  const labels: Record<string, string> = {
    year: 'Год',
    prev: 'Предыдущий год',
    current: 'Текущий год',
    income: 'Выручка',
    revenue: 'Выручка',
    profit: 'Прибыль',
    total: 'Сумма',
    debt: 'Долг',
    threshold: 'Порог',
    employeeCount: 'Численность',
    last_year: 'Последний год',
    as_of: 'Дата',
    tax: 'Налог',
    penalty: 'Пени',
    fine: 'Штраф',
    count: 'Численность',
    code: 'Код',
    title: 'Фактор',
    value: 'Значение',
    kind: 'Тип',
    provider: 'Источник',
    severity: 'Уровень',
    message: 'Описание',
    risk_source: 'Источник риска',
    active: 'Активен',
    status: 'Статус',
    date: 'Дата',
    months: 'Стаж, мес.',
    amount: 'Сумма',
    type: 'Тип',
    in_msp: 'В реестре МСП',
    included_date: 'Дата включения',
    tax_source: 'Источник налогов',
    growthRatio: 'Рост',
  }
  return labels[key] ?? humanizeKey(key)
}

function evidenceValue(value: unknown): string {
  if (value === null || value === undefined) return 'нет данных'
  if (typeof value === 'number') {
    return Number.isInteger(value) ? value.toLocaleString('ru-RU') : String(value)
  }
  if (typeof value === 'boolean') return value ? 'да' : 'нет'
  if (Array.isArray(value)) return value.map(item => evidenceValue(item)).join(', ')
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function evidenceRows(evidence: Record<string, unknown>): Array<{ label: string; value: string }> {
  if (!evidence) return []
  const code = formatText(evidence.code)
  return Object.entries(evidence).map(([key, value]) => {
    let text = evidenceValue(value)
    if (key === 'title') text = flagTitle(code, value)
    if (typeof value === 'string') text = normalizeText(text)
    return { label: evidenceLabel(key), value: text }
  })
}

const completenessPercent = computed(() => {
  const score = result.value?.completeness?.score ?? 0
  return Math.max(0, Math.min(100, Math.round(score * 100)))
})

const sourcesMatched = computed(() => result.value?.sources ?? [])

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

function formatShare(value: unknown): string {
  const n = typeof value === 'number' ? value : Number(String(value))
  if (!Number.isFinite(n)) return String(value)
  // В ЕГРЮЛ доля приходит в сотых долях процента: 10000 => 100%, 5000 => 50%.
  return `${Number.isInteger(n) ? n / 100 : n}%`
}

function formatPercent(value: unknown): string {
  if (value === null || value === undefined || value === '') return ''
  const text = String(value).trim()
  if (!text) return ''
  if (text.includes('%')) return text
  const n = Number(text)
  if (!Number.isFinite(n)) return text
  return `${n}%`
}

function formatMoneyLoose(value: unknown): string {
  if (value === null || value === undefined || value === '') return ''
  if (typeof value === 'number') return Number.isFinite(value) ? formatMoney(value) : ''
  if (typeof value === 'string') {
    const text = value.trim()
    if (!text) return ''
    const normalized = text.replace(/\s/g, '').replace(',', '.')
    if (/^[-+]?\d+(\.\d+)?$/.test(normalized)) {
      const n = Number(normalized)
      if (Number.isFinite(n)) return formatMoney(n)
    }
    return text
  }
  return String(value)
}

function formatText(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'boolean') return value ? 'да' : 'нет'
  if (typeof value === 'number') return formatNumber(value)
  if (Array.isArray(value)) return value.map(item => formatText(item)).filter(Boolean).join(', ')
  if (typeof value === 'object') return objectSummary(value)
  return normalizeText(String(value))
}

const OBJECT_KEY_LABELS: Record<string, string> = {
  number: 'номер',
  authority: 'орган',
  from: 'с',
  to: 'по',
  status: 'статус',
  activity: 'вид деятельности',
  name: 'наименование',
  address: 'адрес',
  date: 'дата',
  type: 'тип',
  code: 'код',
  text: 'описание',
  country: 'страна',
  program: 'программа',
  inn: 'ИНН',
  ogrn: 'ОГРН',
  issuedAt: 'дата выдачи',
  region: 'регион',
}

function objectSummary(value: unknown): string {
  const rec = asRecord(value)
  if (!rec) return value === null || value === undefined ? '' : formatText(value)
  const parts: string[] = []
  for (const [key, raw] of Object.entries(rec)) {
    if (raw === null || raw === undefined || raw === '') continue
    const text = Array.isArray(raw)
      ? raw.map(item => (typeof item === 'object' && item !== null ? objectSummary(item) : formatText(item))).filter(Boolean).join(', ')
      : (typeof raw === 'object' ? objectSummary(raw) : formatText(raw))
    if (text) parts.push(`${OBJECT_KEY_LABELS[key] ?? key}: ${text}`)
  }
  return parts.join(', ')
}

function joinLimited(items: string[], limit = 6): string {
  const clean = items.map(item => item.trim()).filter(Boolean)
  if (!clean.length) return ''
  if (clean.length <= limit) return clean.join('; ')
  return `${clean.slice(0, limit).join('; ')}; и ещё ${clean.length - limit}`
}

function personLabel(value: unknown): string {
  const rec = asRecord(value)
  if (!rec) return value == null ? '' : String(value)
  const parts: string[] = []
  if (typeof rec.name === 'string' && rec.name) parts.push(rec.name)
  if (typeof rec.role === 'string' && rec.role) parts.push(`(${rec.role})`)
  if (typeof rec.innfl === 'string' && rec.innfl) parts.push(`ИНН ${rec.innfl}`)
  const shareValue = rec.share ?? rec.sharePercent
  if (shareValue !== null && shareValue !== undefined && shareValue !== '') {
    const label = rec.share !== null && rec.share !== undefined
      ? formatShare(rec.share)
      : formatPercent(rec.sharePercent)
    if (label) parts.push(`доля ${label}`)
  }
  if (rec.shareAmount !== null && rec.shareAmount !== undefined && rec.shareAmount !== '') {
    const amount = formatMoneyLoose(rec.shareAmount)
    if (amount) parts.push(`сумма ${amount}`)
  }
  if (typeof rec.type === 'string' && rec.type) parts.push(`тип ${rec.type}`)
  if (rec.date !== null && rec.date !== undefined && rec.date !== '') parts.push(`от ${formatDate(String(rec.date))}`)
  return parts.join(' ')
}

function eventLine(value: unknown): string {
  const rec = asRecord(value)
  if (!rec) return formatText(value)
  const date = rec.date ? formatDate(String(rec.date)) : ''
  const type = typeof rec.type === 'string' ? rec.type.trim() : ''
  const description = typeof rec.description === 'string' ? rec.description.trim() : ''
  const what = [type, description].filter(Boolean).join(': ')
  if (date && what) return `${date} — ${what}`
  return date || what || objectSummary(rec)
}

function confidenceLabel(value: unknown): string {
  if (value === null || value === undefined || value === '') return ''
  const n = typeof value === 'number' ? value : Number(String(value))
  if (!Number.isFinite(n)) return ''
  return `${Math.round(n <= 1 ? n * 100 : n)}%`
}

function contactsSummary(data: Record<string, unknown>): { phones: string; emails: string; sites: string } {
  const list = (value: unknown): string => Array.isArray(value)
    ? value.map(item => formatText(item)).filter(Boolean).join(', ')
    : formatText(value)
  return {
    phones: list(data.phones),
    emails: list(data.emails),
    sites: list(data.sites),
  }
}

function recordsSummary(records: unknown): string {
  if (!Array.isArray(records)) return ''
  const parts: string[] = []
  for (const item of records) {
    const rec = asRecord(item)
    if (!rec) continue
    for (const [key, raw] of Object.entries(rec)) {
      const value = Array.isArray(raw) ? raw.map(v => formatText(v)).join(', ') : formatText(raw)
      if (value) parts.push(`${key}: ${value}`)
    }
  }
  return parts.join('; ')
}

function paidSectionView(key: string, data: Record<string, unknown> | null) {
  const rows: PaidRow[] = []
  if (!data) return { rows, updatedAt: '' }

  const push = (label: string, value: unknown) => {
    if (value === null || value === undefined || value === '') return
    const text = Array.isArray(value)
      ? value.map(item => (typeof item === 'object' && item !== null ? personLabel(item) : formatText(item))).filter(Boolean).join('; ')
      : (typeof value === 'object' ? personLabel(value) : formatText(value))
    if (text) rows.push({ label, value: text })
  }
  const pushList = (label: string, items: unknown, mapper: (item: unknown) => string, limit = 6) => {
    if (!Array.isArray(items)) return
    const text = joinLimited(items.map(mapper), limit)
    if (text) rows.push({ label, value: text })
  }

  if (key === 'egrul') {
    push('ИНН', data.inn)
    push('ОГРН', data.ogrn)
    push('КПП', data.kpp)
    push('Наименование', data.shortName ?? data.fullName)
    push('Статус', data.status)
    push('Дата регистрации', data.dateReg ? formatDate(String(data.dateReg)) : '')
    push('Дата присвоения ОГРН', data.dateOgrn ? formatDate(String(data.dateOgrn)) : '')
    if (data.dateTermination) push('Дата прекращения', formatDate(String(data.dateTermination)))
    push('ОПФ', [data.okopf, data.okopfCode ? `код ${data.okopfCode}` : ''].filter(Boolean).join(', '))
    const rosstatCodes = [
      data.okfs ? `ОКФС ${data.okfs}` : '',
      data.okogu ? `ОКОГУ ${data.okogu}` : '',
      data.okpo ? `ОКПО ${data.okpo}` : '',
      data.oktmo ? `ОКТМО ${data.oktmo}` : '',
    ].filter(Boolean)
    if (rosstatCodes.length) push('Коды Росстата', rosstatCodes.join(' · '))
    const address = normalizeText(formatText(data.address)) || addressDetailsText(data.addressDetails)
    push('Адрес', address)
    const okvedMain = [data.okved, data.okvedText].filter((v, i, arr) => typeof v === 'string' && v.trim() && arr.indexOf(v) === i).join(' — ')
    push('ОКВЭД основной', [okvedMain, data.okvedDate ? `от ${formatDate(String(data.okvedDate))}` : ''].filter(Boolean).join(' '))
    pushList('ОКВЭД дополнительные', data.additionalOkved, (item) => {
      const rec = asRecord(item)
      if (!rec) return formatText(item)
      return [rec.code, rec.text].filter(Boolean).join(' — ')
    }, 8)
    const capital = asRecord(data.charterCapital)
    if (capital) {
      const parts = [
        formatMoneyLoose(capital.amount),
        typeof capital.type === 'string' ? capital.type : '',
        capital.date ? `от ${formatDate(String(capital.date))}` : '',
      ].filter(Boolean)
      if (parts.length) push('Уставный капитал', parts.join(' · '))
    } else {
      push('Уставный капитал', formatMoneyLoose(data.charterCapital))
    }
    push('Руководитель', data.manager)
    pushList('Учредители', data.founders, personLabel, 8)
    pushList('Предшественники', data.predecessors, personLabel, 6)
    pushList('Правопреемники', data.successors, personLabel, 6)
    pushList('Филиалы', data.branches, item => objectSummary(item), 6)
    pushList('Представительства', data.representatives, item => objectSummary(item), 6)
    pushList('Лицензии', data.licenses, item => objectSummary(item), 6)
    const egrulContacts = asRecord(data.contacts)
    if (egrulContacts) {
      const summary = contactsSummary(egrulContacts)
      const contactText = [
        summary.phones ? `тел.: ${summary.phones}` : '',
        summary.emails ? `email: ${summary.emails}` : '',
        summary.sites ? `сайт: ${summary.sites}` : '',
      ].filter(Boolean).join('; ')
      if (contactText) push('Контакты', contactText)
    }
    const history = Array.isArray(data.history) ? data.history : []
    if (history.length) {
      push('История изменений', `${history.length} записей: ${joinLimited(history.map(eventLine), 4)}`)
    }
  } else if (key === 'graph') {
    push('Руководитель', data.manager)
    pushList('Учредители', data.founders, personLabel, 8)
    pushList('Предшественники', data.predecessors, personLabel, 6)
    pushList('Правопреемники', data.successors, personLabel, 6)
  } else if (key === 'check_flags') {
    pushList('Флаги ФНС', data.flags, (item) => {
      const rec = asRecord(item)
      if (!rec) return formatText(item)
      const mark = String(rec.kind ?? '').toUpperCase() === 'NEGATIVE' ? '−'
        : String(rec.kind ?? '').toUpperCase() === 'POSITIVE' ? '+' : '•'
      const title = formatText(rec.title ?? rec.code)
      const value = formatText(rec.value)
      return `${mark} ${title}${value ? `: ${value}` : ''}`
    }, 10)
    const positive = asRecord(data.positive)
    if (positive) {
      push('Позитив ФНС', positive.text)
      if (typeof positive.inMsp === 'boolean') push('В реестре МСП (ФНС)', positive.inMsp ? 'да' : 'нет')
      if (positive.sshr !== null && positive.sshr !== undefined && positive.sshr !== '') {
        push('ССЧР (ФНС)', typeof positive.sshr === 'number' ? formatNumber(positive.sshr) : formatText(positive.sshr))
      }
      if (positive.mspCategory) push('Категория МСП (ФНС)', formatText(positive.mspCategory))
      if (positive.mspIncludedDate) push('Включено в МСП', formatDate(String(positive.mspIncludedDate)))
      if (positive.mspSupport) push('Поддержка МСП', formatText(positive.mspSupport))
    }
    const negative = asRecord(data.negative)
    if (negative) {
      push('Негатив ФНС', negative.text)
      if (negative.employeeCount !== null && negative.employeeCount !== undefined && negative.employeeCount !== '') {
        push('Численность (ФНС)', typeof negative.employeeCount === 'number' ? formatNumber(negative.employeeCount) : formatText(negative.employeeCount))
      }
      if (negative.taxRisk !== null && negative.taxRisk !== undefined && negative.taxRisk !== '') {
        push('Налоговый риск', formatText(negative.taxRisk))
      }
    }
  } else if (key === 'history') {
    const events = Array.isArray(data.events) ? data.events : []
    const count = data.count ?? events.length
    if (count !== null && count !== undefined) push('Событий', formatText(count))
    pushList('Последние события', events, eventLine, 8)
  } else if (key === 'finance_history') {
    const years = Array.isArray(data.years) ? data.years.slice() : []
    years.sort((a, b) => Number(asRecord(b)?.year ?? 0) - Number(asRecord(a)?.year ?? 0))
    for (const item of years) {
      const year = asRecord(item)
      if (!year) continue
      const label = year.year !== null && year.year !== undefined ? `${year.year} год` : 'Год не указан'
      const parts = [
        year.revenue !== null && year.revenue !== undefined && year.revenue !== '' ? `выручка ${formatMoneyLoose(year.revenue)}` : '',
        year.expense !== null && year.expense !== undefined && year.expense !== '' ? `расходы ${formatMoneyLoose(year.expense)}` : '',
        year.profit !== null && year.profit !== undefined && year.profit !== '' ? `прибыль ${formatMoneyLoose(year.profit)}` : '',
      ].filter(Boolean)
      if (parts.length) rows.push({ label, value: parts.join(' · ') })
      else rows.push({ label, value: 'нет данных за год' })
    }
    if (!years.length && data.count !== null && data.count !== undefined) push('Лет отчётности', formatText(data.count))
  } else if (key === 'sanctions') {
    const matches = Array.isArray(data.matches) ? data.matches : []
    const count = data.count ?? matches.length
    push('Совпадений', formatText(count))
    pushList('Санкционные списки', matches, (item) => {
      const rec = asRecord(item)
      if (!rec) return formatText(item)
      const conf = confidenceLabel(rec.confidence)
      const details = [
        rec.list ? `список ${rec.list}` : '',
        rec.name ? `наименование ${rec.name}` : '',
        rec.country ? `страна ${rec.country}` : '',
        rec.program ? `программа ${rec.program}` : '',
        conf ? `точность ${conf}` : '',
      ].filter(Boolean)
      return details.join(', ')
    }, 6)
  } else if (key === 'cbr') {
    const matches = Array.isArray(data.matches) ? data.matches : []
    const count = data.count ?? matches.length
    push('Совпадений', formatText(count))
    pushList('Предупреждения ЦБ РФ', matches, (item) => {
      const rec = asRecord(item)
      if (!rec) return formatText(item)
      const reason = [rec.reason, rec.description].filter(v => typeof v === 'string' && v.trim()).join(': ')
      const conf = confidenceLabel(rec.confidence)
      const details = [
        rec.name ? formatText(rec.name) : '',
        rec.inn ? `ИНН ${rec.inn}` : '',
        reason,
        rec.date ? formatDate(String(rec.date)) : '',
        conf ? `точность ${conf}` : '',
      ].filter(Boolean)
      return details.join(' — ')
    }, 6)
  } else if (key === 'inspections') {
    const records = Array.isArray(data.records) ? data.records : []
    const count = data.count ?? records.length
    push('Проверок', formatText(count))
    pushList('Проверки', records, (item) => {
      const rec = asRecord(item)
      if (!rec) return formatText(item)
      const dates = [rec.startDate, rec.endDate]
        .filter(v => typeof v === 'string' && v.trim())
        .map(v => formatDate(String(v)))
        .join(' — ')
      const details = [
        rec.number ? `№ ${rec.number}` : '',
        rec.authority ? formatText(rec.authority) : '',
        [rec.kind, rec.form].filter(v => typeof v === 'string' && v.trim()).join(' / '),
        rec.status ? `статус: ${formatText(rec.status)}` : '',
        dates,
        rec.result ? `результат: ${formatText(rec.result)}` : '',
      ].filter(Boolean)
      return details.join(', ')
    }, 6)
  } else if (key === 'licenses') {
    const records = Array.isArray(data.records) ? data.records : []
    const count = data.count ?? records.length
    push('Лицензий', formatText(count))
    pushList('Лицензии', records, item => objectSummary(item), 6)
  } else if (key === 'contacts') {
    const summary = contactsSummary(data)
    if (summary.phones) push('Телефоны', summary.phones)
    if (summary.emails) push('Email', summary.emails)
    if (summary.sites) push('Сайты', summary.sites)
    if (!summary.phones && !summary.emails && !summary.sites) {
      const recordsText = recordsSummary(data.records)
      if (recordsText) push('Контакты', recordsText)
    }
  } else if (key === 'monitoring') {
    const events = Array.isArray(data.events) ? data.events : []
    const count = data.count ?? events.length
    if (count !== null && count !== undefined) rows.push({ label: 'Событий', value: formatText(count) })
    pushList('Последние события', events, eventLine, 6)
  } else {
    for (const [field, raw] of Object.entries(data)) {
      if (['source', 'updated_at', 'history', 'records', 'events', 'available', 'error'].includes(field)) continue
      if (raw !== null && typeof raw === 'object') continue
      push(field, raw)
    }
  }

  return {
    rows,
    updatedAt: typeof data.updated_at === 'string' ? data.updated_at : '',
  }
}

// PRO-блоки рендерим только если сервер прислал sections. Legacy-ответ без
// sections не получает выдуманных замков и выглядит как раньше.
const paidSectionRows = computed(() => {
  const map = result.value?.sections
  if (!map) return []
  return PRO_SECTION_META
    .filter(meta => map[meta.key])
    .map((meta) => {
      const section = map[meta.key] as PaidSection
      const locked = section.locked === true
      const data = asRecord(section.data)
      const view = paidSectionView(meta.key, data)
      const dataAvailable = data?.available !== false
      const available = section.available !== false && dataAvailable
      const rawReason = typeof data?.error === 'string' && data.error.trim()
        ? data.error.trim()
        : (typeof section.error === 'string' && section.error.trim() ? section.error.trim() : '')
      return {
        key: meta.key,
        title: meta.title,
        locked,
        available,
        reason: rawReason,
        preview: section.preview?.trim() || (locked ? meta.fallback : ''),
        rows: view.rows,
        updatedAt: view.updatedAt,
      }
    })
})

const hasPaidSections = computed(() => paidSectionRows.value.length > 0)
const paidSectionsLocked = computed(() => paidSectionRows.value.some(section => section.locked))
const upgradeUrl = computed(() => result.value?.upgrade?.url || '/pricing#pro')

// ── Сворачивание длинных списков ──
const expanded = ref<Record<string, boolean>>({})
watch(result, () => { expanded.value = {} })

function isExpanded(key: string): boolean {
  return expanded.value[key] === true
}

function toggleExpanded(key: string) {
  expanded.value = { ...expanded.value, [key]: !expanded.value[key] }
}

function visibleItems<T>(key: string, items: T[], limit = 5): T[] {
  return isExpanded(key) ? items : items.slice(0, limit)
}

function hiddenCount(key: string, total: number, limit = 5): number {
  return isExpanded(key) ? 0 : Math.max(0, total - limit)
}

// ─────────────────────────── Checko-like карточка ───────────────────────────

const activeSection = ref('')

const PRO_FALLBACK: Record<string, string> = Object.fromEntries(
  PRO_SECTION_META.map(meta => [meta.key, meta.fallback]),
)

function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few
  return many
}

function parseAmount(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'boolean') return value ? 1 : 0
  const n = Number(String(value).replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

function formatSummaryMoney(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  const abs = Math.abs(value)
  const sign = value < 0 ? '−' : ''
  if (abs >= 1_000_000_000) {
    return `${sign}${(abs / 1_000_000_000).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} млрд ₽`
  }
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} млн ₽`
  }
  return `${sign}${abs.toLocaleString('ru-RU')} ₽`
}

// Суммы из API-ФНС (`bo`/`finance_history`) приходят в тысячах рублей.
// Единицы не пересчитываем: показываем как есть, с явной подписью «тыс. руб.».
function formatThousandsMoney(value: unknown): string {
  const n = parseAmount(value)
  if (n === null) {
    const text = formatMoneyLoose(value)
    return text || '—'
  }
  const abs = Math.abs(n)
  const sign = n < 0 ? '−' : ''
  return `${sign}${abs.toLocaleString('ru-RU', { maximumFractionDigits: 2 })} тыс. руб.`
}

function sectionOf(key: string): PaidSection | undefined {
  return result.value?.sections?.[key] ?? undefined
}

function hasSectionMap(): boolean {
  return !!result.value?.sections && Object.keys(result.value.sections).length > 0
}

function isSectionLocked(key: string): boolean {
  return sectionOf(key)?.locked === true
}

// Данные секции наружу отдаём только когда она не locked и доступна.
// Это гарантирует, что значения locked-секций не попадают в DOM.
function sectionData(key: string): Record<string, unknown> | null {
  const section = sectionOf(key)
  if (!section || section.locked === true) return null
  const data = asRecord(section.data)
  if (!data) return null
  if (section.available === false || data.available === false) return null
  return data
}

function sectionPreview(key: string): string {
  const section = sectionOf(key)
  return section?.preview?.trim() || PRO_FALLBACK[key] || ''
}

function reasonText(raw: unknown): string {
  const text = typeof raw === 'string' ? raw.trim() : ''
  if (!text) return 'в источнике нет сведений'
  const map: Record<string, string> = {
    disabled: 'источник не подключён',
    no_data: 'в источнике нет сведений',
    timeout: 'источник не ответил вовремя',
    error: 'источник вернул ошибку',
  }
  return map[text.toLowerCase()] ?? text
}

function sectionReason(key: string): string {
  const section = sectionOf(key)
  if (!section) return 'источник не подключён'
  const data = asRecord(section.data)
  const raw = (typeof data?.error === 'string' && data.error)
    || (typeof section.error === 'string' && section.error)
    || ''
  return reasonText(raw)
}

function arrayOfAny(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function arrayOfRecords(value: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(value)) return []
  return value
    .map(item => asRecord(item))
    .filter((item): item is Record<string, unknown> => !!item)
}

function stringList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(item => formatText(item)).filter(Boolean)
  if (typeof value === 'string' && value.trim()) return [value.trim()]
  return []
}

function addressDetailsText(value: unknown): string {
  if (typeof value === 'string') return value.trim()
  const rec = asRecord(value)
  if (!rec) return ''
  const parts: string[] = []
  for (const raw of Object.values(rec)) {
    if (raw === null || raw === undefined || raw === '') continue
    if (typeof raw === 'object') {
      const nested = asRecord(raw)
      if (nested) {
        const line = [formatText(nested['Тип']), formatText(nested['Наим'] ?? nested.name)].filter(Boolean).join(' ')
        if (line) parts.push(line)
      } else if (Array.isArray(raw)) {
        const line = raw.map(item => formatText(item)).filter(Boolean).join(' ')
        if (line) parts.push(line)
      }
    } else {
      parts.push(formatText(raw))
    }
  }
  return parts.join(', ')
}

// Основной адрес — только поле address из ЕГРЮЛ (нормализованное).
// Детали (addressDetails) используем, только если address пуст, либо показываем
// отдельным раскрываемым блоком — не склеиваем и не додумываем.
function fullAddressOf(e: Record<string, unknown>): string {
  const base = normalizeText(formatText(e.address))
  if (base) return base
  return addressDetailsText(e.addressDetails)
}

function addressDetailsOf(e: Record<string, unknown>): string {
  const base = normalizeText(formatText(e.address))
  const details = addressDetailsText(e.addressDetails)
  if (!details) return ''
  if (!base) return ''
  const b = base.toLowerCase()
  const d = details.toLowerCase()
  if (b.includes(d) || d.includes(b)) return ''
  return details
}

// ── ЕГРЮЛ: реквизиты, регистрация, коды статистики ──

const egrulData = computed<Record<string, unknown> | null>(() => sectionData('egrul'))

const egrulView = computed(() => {
  const e = egrulData.value
  if (!e) return null
  const capital = asRecord(e.charterCapital)
  const capitalText = capital
    ? [
        formatMoneyLoose(capital.amount),
        formatText(capital.type),
        capital.date ? `от ${formatDate(String(capital.date))}` : '',
      ].filter(Boolean).join(' · ')
    : formatMoneyLoose(e.charterCapital)

  const addRow = (list: PaidRow[], label: string, value: unknown) => {
    const text = typeof value === 'string' ? value.trim() : formatText(value)
    if (text) list.push({ label, value: text })
  }

  const requisitesRows: PaidRow[] = []
  addRow(requisitesRows, 'ОГРН', e.ogrn)
  addRow(requisitesRows, 'ИНН', e.inn)
  addRow(requisitesRows, 'КПП', e.kpp)
  addRow(requisitesRows, 'ОПФ', [formatText(e.okopf), formatText(e.okopfCode) ? `код ${formatText(e.okopfCode)}` : ''].filter(Boolean).join(' · '))
  addRow(requisitesRows, 'Уставный капитал', capitalText)
  addRow(requisitesRows, 'Статус', e.status)
  if (e.dateTermination) addRow(requisitesRows, 'Дата прекращения', formatDate(String(e.dateTermination)))

  const registrationRows: PaidRow[] = []
  addRow(registrationRows, 'Дата регистрации', e.dateReg ? formatDate(String(e.dateReg)) : '')
  addRow(registrationRows, 'Дата присвоения ОГРН', e.dateOgrn ? formatDate(String(e.dateOgrn)) : '')
  addRow(registrationRows, 'Юридический адрес', fullAddressOf(e))
  addRow(registrationRows, 'Индекс', e.addressIndex)
  addRow(registrationRows, 'Код региона', e.addressRegionCode)
  if (e.addressDate) addRow(registrationRows, 'Дата адреса', formatDate(String(e.addressDate)))

  const rosstatRows: PaidRow[] = []
  addRow(rosstatRows, 'ОКПО', e.okpo)
  addRow(rosstatRows, 'ОКФС', e.okfs)
  addRow(rosstatRows, 'ОКОГУ', e.okogu)
  addRow(rosstatRows, 'ОКТМО', e.oktmo)
  addRow(rosstatRows, 'ОКАТО', e.okato)
  addRow(rosstatRows, 'Код КЛАДР', e.addressKladrCode)

  return {
    raw: e,
    address: fullAddressOf(e),
    addressDetails: addressDetailsOf(e),
    capitalText,
    requisitesRows,
    registrationRows,
    rosstatRows,
    branches: arrayOfAny(e.branches),
    representatives: arrayOfAny(e.representatives),
    predecessors: arrayOfAny(e.predecessors),
    successors: arrayOfAny(e.successors),
  }
})

function statusModel(r: PartyCheck): { label: string; tone: 'ok' | 'bad' | 'warn' | 'neutral' } {
  const raw = typeof egrulData.value?.status === 'string' ? normalizeText(String(egrulData.value.status)) : ''
  if (r.status?.active === true) return { label: 'Действующая компания', tone: 'ok' }
  if (r.status?.active === false) {
    return raw
      ? { label: raw, tone: /действ/i.test(raw) && !/недейств|прекращ|ликвидир/i.test(raw) ? 'ok' : 'bad' }
      : { label: 'Не действующая компания', tone: 'bad' }
  }
  if (raw) {
    if (/ликвидир|прекращ|недейств|исключ/i.test(raw)) return { label: raw, tone: 'bad' }
    if (/действ/i.test(raw)) return { label: 'Действующая компания', tone: 'ok' }
    return { label: raw, tone: 'warn' }
  }
  return { label: 'Статус неизвестен', tone: 'neutral' }
}

const companyNameView = computed(() => {
  const e = egrulData.value
  const id = result.value?.identity
  const candidates = [
    e?.shortName,
    id?.name?.short_with_opf,
    id?.name?.full_with_opf,
  ]
    .map(v => normalizeText(formatText(v)))
    .filter(Boolean)
  const short = candidates[0] || 'Без названия'
  const fullRaw = normalizeText(formatText(e?.fullName || id?.name?.full_with_opf || ''))
  const full = fullRaw && fullRaw !== short ? fullRaw : ''
  return { short, full }
})

const headerStatus = computed(() => {
  const r = result.value
  if (!r) return { label: 'Статус неизвестен', tone: 'neutral' as const }
  return statusModel(r)
})

interface HeaderFact {
  label: string
  value: string
}

const headerFacts = computed<HeaderFact[]>(() => {
  const r = result.value
  if (!r) return []
  const facts: HeaderFact[] = []
  const push = (label: string, value: unknown) => {
    const text = typeof value === 'string' ? value.trim() : formatText(value)
    if (text) facts.push({ label, value: text })
  }
  push('ИНН', r.inn)
  const e = egrulData.value
  push('ОГРН', r.ogrn || (e ? formatText(e.ogrn) : ''))
  const view = egrulView.value
  if (view) {
    const raw = view.raw
    push('КПП', raw.kpp)
    push('Дата регистрации', raw.dateReg ? formatDate(String(raw.dateReg)) : (raw.dateOgrn ? formatDate(String(raw.dateOgrn)) : ''))
    push('ОПФ', [formatText(raw.okopf), formatText(raw.okopfCode) ? `код ${formatText(raw.okopfCode)}` : ''].filter(Boolean).join(' · ') || r.identity.opf)
    const okvedCode = formatText(raw.okved) || formatText(r.identity.okved)
    const okvedText = formatText(raw.okvedText)
    const additional = arrayOfAny(raw.additionalOkved).length
    const main = [okvedCode, okvedText].filter(Boolean).join(' — ')
    const extra = additional > 0
      ? `ещё ${additional} ${plural(additional, 'вид', 'вида', 'видов')} деятельности`
      : ''
    push('Основной ОКВЭД', [main, extra].filter(Boolean).join(' · '))
    push('Юридический адрес', view.address)
  } else {
    push('Регион', r.identity.region)
    push('ОПФ', r.identity.opf)
    push('Основной ОКВЭД', r.identity.okved)
  }
  return facts
})

// ── Финансы ──

interface FinanceTableRow {
  year: string
  revenue: string
  expense: string
  profit: string
  assets: string
  capital: string
  profitNegative: boolean
  revenueValue: number | null
  profitValue: number | null
}

const financeTable = computed<{
  rows: FinanceTableRow[]
  source: 'history' | 'free' | 'none'
  noteSource: string
  updatedAt: string
  historyLocked: boolean
}>(() => {
  const hist = sectionData('finance_history')
  if (hist && Array.isArray(hist.years) && hist.years.length) {
    const years = arrayOfRecords(hist.years).slice().sort((a, b) => Number(b.year) - Number(a.year))
    const rows = years.map((y): FinanceTableRow => {
      const raw = asRecord(y.rawLines) ?? {}
      const rev = y.revenue ?? raw['2110']
      const exp = y.expense ?? raw['2120']
      const prof = y.profit ?? raw['2400']
      const assets = raw['1600']
      const capital = raw['1300']
      const has = (v: unknown) => v !== null && v !== undefined && v !== ''
      const profitValue = parseAmount(prof)
      return {
        year: formatText(y.year) || '—',
        revenue: has(rev) ? formatThousandsMoney(rev) : '—',
        expense: has(exp) ? formatThousandsMoney(exp) : '—',
        profit: has(prof) ? formatThousandsMoney(prof) : '—',
        assets: has(assets) ? formatThousandsMoney(assets) : '—',
        capital: has(capital) ? formatThousandsMoney(capital) : '—',
        profitNegative: (profitValue ?? 0) < 0,
        revenueValue: parseAmount(rev),
        profitValue,
      }
    })
    return {
      rows,
      source: 'history',
      noteSource: 'API-ФНС (bo) · суммы в тыс. руб.',
      updatedAt: typeof hist.updated_at === 'string'
        ? hist.updated_at
        : (typeof hist.updatedAt === 'string' ? hist.updatedAt : ''),
      historyLocked: false,
    }
  }

  const free = result.value?.finance
  const freeRows = (free?.years ?? []).slice().sort((a, b) => b.year - a.year).map((y): FinanceTableRow => {
    const rev = y.income ?? y.revenue ?? null
    const prof = y.profit ?? null
    return {
      year: String(y.year),
      revenue: rev === null || rev === undefined ? '—' : formatMoney(rev),
      expense: y.expense === null || y.expense === undefined ? '—' : formatMoney(y.expense),
      profit: prof === null || prof === undefined ? '—' : formatMoney(prof),
      assets: '—',
      capital: '—',
      profitNegative: (prof ?? 0) < 0,
      revenueValue: rev,
      profitValue: prof,
    }
  })
  return {
    rows: freeRows,
    source: freeRows.length ? 'free' : 'none',
    noteSource: free?.source ? `${sourceLabel(free.source)} · суммы в рублях` : '',
    updatedAt: typeof free?.updated_at === 'string' ? free.updated_at : '',
    historyLocked: isSectionLocked('finance_history'),
  }
})

// ── Налоги, численность, МСП ──

const TAX_TYPE_LABELS: Record<string, string> = {
  vat: 'НДС',
  income: 'Налог на прибыль',
  profit_tax: 'Налог на прибыль',
  property: 'Налог на имущество',
  transport: 'Транспортный налог',
  land: 'Земельный налог',
  personal: 'НДФЛ',
  social: 'Страховые взносы',
  other: 'Прочее',
}

function taxTypeName(key: string): string {
  return TAX_TYPE_LABELS[key] ?? taxTypeLabel(key)
}

const taxesView = computed(() => {
  const t = result.value?.taxes
  if (!t?.available) return null
  const rows = t.by_type
    ? Object.entries(t.by_type).map(([key, value]) => ({ key, label: taxTypeName(key), value }))
    : []
  return {
    year: t.year ?? null,
    total: t.total ?? null,
    rows,
    modes: (t.tax_modes ?? []).map(taxModeLabel),
    source: t.source ? sourceLabel(t.source) : '',
    updatedAt: typeof t.updated_at === 'string' ? t.updated_at : '',
  }
})

const debtView = computed(() => {
  const debt = result.value?.debt
  if (!debt?.available) return null
  return {
    total: debt.total ?? null,
    hasDebt: debt.has_debt === true || (debt.total ?? 0) > 0,
    rows: [
      { label: 'Налог', value: debt.tax },
      { label: 'Пени', value: debt.penalty },
      { label: 'Штрафы', value: debt.fine },
    ],
    asOf: debt.as_of ?? null,
    source: debt.source ? sourceLabel(debt.source) : '',
  }
})

const headcountView = computed(() => {
  const h = result.value?.headcount
  if (!h?.available || h.count === null || h.count === undefined) return null
  return {
    count: h.count,
    year: h.year ?? null,
    source: h.source ? sourceLabel(h.source) : '',
  }
})

const mspView = computed(() => {
  const m = result.value?.msp
  if (!m?.available) return null
  return {
    category: m.category ?? result.value?.status?.category ?? null,
    includedDate: m.included_date ?? null,
    renew: m.renew ?? null,
    source: m.source ? sourceLabel(m.source) : '',
  }
})

// ── Контакты ──

function uniqueStrings(items: string[]): string[] {
  return [...new Set(items.map(item => normalizeText(item)).filter(Boolean))]
}

function normalizeEmail(value: string): string {
  return normalizeText(value).toLowerCase()
}

function normalizeSite(value: string): string {
  return normalizeText(value).toLowerCase().replace(/\/+$/, '')
}

function phoneDigits(value: string): string {
  return value.replace(/[^\d]/g, '')
}

function formatPhone(value: string): string {
  const text = normalizeText(value)
  const digits = phoneDigits(text)
  if (/^7\d{10}$/.test(digits)) {
    return `+7 ${digits.slice(1, 4)} ${digits.slice(4, 7)}-${digits.slice(7, 9)}-${digits.slice(9)}`
  }
  if (/^8\d{10}$/.test(digits)) {
    const d = `7${digits.slice(1)}`
    return `+7 ${d.slice(1, 4)} ${d.slice(4, 7)}-${d.slice(7, 9)}-${d.slice(9)}`
  }
  return text
}

const contactsView = computed(() => {
  if (isSectionLocked('contacts')) return null
  const d = sectionData('contacts')
  if (!d) return null
  const phones: string[] = []
  const emails: string[] = []
  const sites: string[] = []
  phones.push(...stringList(d.phones))
  emails.push(...stringList(d.emails))
  sites.push(...stringList(d.sites))
  if (!phones.length && !emails.length && !sites.length && Array.isArray(d.records)) {
    for (const rec of arrayOfRecords(d.records)) {
      phones.push(...stringList(rec['Телефон'] ?? rec.phone ?? rec.phones))
      emails.push(...stringList(rec['e-mail'] ?? rec.email ?? rec.emails))
      sites.push(...stringList(rec['Сайт'] ?? rec.site ?? rec.sites))
    }
  }
  const phoneMap = new Map<string, string>()
  for (const raw of phones) {
    const key = phoneDigits(raw) || normalizeText(raw)
    if (key && !phoneMap.has(key)) phoneMap.set(key, formatPhone(raw))
  }
  const emailMap = new Map<string, string>()
  for (const raw of emails) {
    const email = normalizeEmail(raw)
    if (email && !emailMap.has(email)) emailMap.set(email, email)
  }
  const siteMap = new Map<string, string>()
  for (const raw of sites) {
    const site = normalizeSite(raw)
    if (site && !siteMap.has(site)) siteMap.set(site, site)
  }
  const uniqPhones = [...phoneMap.values()]
  const uniqEmails = [...emailMap.values()]
  const uniqSites = [...siteMap.values()]
  return {
    phones: uniqPhones,
    emails: uniqEmails,
    sites: uniqSites,
    total: uniqPhones.length + uniqEmails.length + uniqSites.length,
    address: egrulView.value?.address || '',
    addressDetails: egrulView.value?.addressDetails || '',
    updatedAt: typeof d.updated_at === 'string' ? d.updated_at : '',
  }
})

function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`
}

function siteHref(site: string): string {
  const text = site.trim()
  return /^https?:\/\//i.test(text) ? text : `https://${text}`
}

// ── Виды деятельности ──

const okvedView = computed(() => {
  const e = egrulData.value
  const identity = result.value?.identity
  let mainCode = e ? formatText(e.okved) : ''
  let mainText = e ? formatText(e.okvedText) : ''
  if (!e) {
    const fallback = formatText(identity?.okved)
    if (fallback) {
      const parts = fallback.split(/\s+[—–-]\s+/)
      if (parts.length > 1) {
        mainCode = parts[0]
        mainText = parts.slice(1).join(' — ')
      } else {
        mainCode = fallback
      }
    }
  }
  const mainDate = e?.okvedDate ? formatDate(String(e.okvedDate)) : ''
  const additional = e
    ? arrayOfRecords(e.additionalOkved).map(item => ({
        code: formatText(item.code),
        text: formatText(item.text),
        date: item.date ? formatDate(String(item.date)) : '',
      }))
    : []
  return {
    mainCode,
    mainText,
    mainDate,
    additional,
    total: (mainCode || mainText ? 1 : 0) + additional.length,
    locked: isSectionLocked('egrul'),
  }
})

// ── Руководитель, учредители, связи ──

const graphData = computed<Record<string, unknown> | null>(() => sectionData('graph'))

const managerView = computed(() => {
  if (egrulData.value === null && isSectionLocked('egrul') && graphData.value === null && isSectionLocked('graph')) {
    return null
  }
  if (isSectionLocked('egrul') && isSectionLocked('graph')) return null
  const m = asRecord(egrulData.value?.manager) ?? asRecord(graphData.value?.manager)
  if (!m) return null
  const roles = [formatText(m.role), formatText(m.roleType)].filter((v, i, arr) => v && arr.indexOf(v) === i)
  return {
    name: formatText(m.name) || '—',
    role: roles.join(' · '),
    innfl: formatText(m.innfl),
    date: m.date ? formatDate(String(m.date)) : '',
  }
})

const foundersView = computed(() => {
  if (isSectionLocked('egrul') && isSectionLocked('graph')) return []
  const fromEgrul = arrayOfRecords(egrulData.value?.founders)
  const fromGraph = arrayOfRecords(graphData.value?.founders)
  const list = fromEgrul.length ? fromEgrul : fromGraph
  return list.map((f, index) => {
    const hasPercent = f.sharePercent !== null && f.sharePercent !== undefined && f.sharePercent !== ''
    const hasShare = f.share !== null && f.share !== undefined && f.share !== ''
    return {
      id: `${formatText(f.name)}-${index}`,
      name: formatText(f.name) || '—',
      innfl: formatText(f.innfl),
      type: formatText(f.type),
      share: hasPercent ? formatPercent(f.sharePercent) : (hasShare ? formatShare(f.share) : ''),
      amount: formatMoneyLoose(f.shareAmount),
      date: f.date ? formatDate(String(f.date)) : '',
    }
  })
})

const graphView = computed(() => {
  if (isSectionLocked('graph')) return null
  const g = graphData.value
  const e = egrulData.value
  if (!g && !e) return null
  const manager = asRecord(g?.manager) ?? asRecord(e?.manager)
  const graphFounders = arrayOfRecords(g?.founders)
  const founders = graphFounders.length ? graphFounders : arrayOfRecords(e?.founders)
  const predecessors = arrayOfAny(g?.predecessors).length ? arrayOfAny(g?.predecessors) : arrayOfAny(e?.predecessors)
  const successors = arrayOfAny(g?.successors).length ? arrayOfAny(g?.successors) : arrayOfAny(e?.successors)
  return {
    manager: manager ? personLabel(manager) : '',
    founders,
    predecessors,
    successors,
    total: (manager ? 1 : 0) + founders.length + predecessors.length + successors.length,
    updatedAt: typeof g?.updated_at === 'string' ? g.updated_at : '',
  }
})

// ───────────────────────────── Граф связей ─────────────────────────────

function graphNodeLabel(node: GraphNode): string {
  const raw = node.shortName || node.name || node.inn || node.address || node.id || ''
  return String(raw).trim() || 'Без названия'
}

function graphNodeType(type?: string): string {
  const key = String(type || '').toLowerCase()
  return key || 'company'
}

function graphNodeTypeLabel(type?: string): string {
  const key = graphNodeType(type)
  return GRAPH_NODE_LABELS[key] || key
}

function graphEdgeLabel(type?: string): string {
  const key = String(type || '').toUpperCase()
  return GRAPH_EDGE_LABELS[key] || key
}

function graphEdgeFullLabel(type?: string): string {
  const key = String(type || '').toUpperCase()
  return GRAPH_EDGE_FULL_LABELS[key] || key
}

function graphEdgeKey(edge: GraphEdge): string {
  return `${edge.type || ''}|${edge.from || ''}|${edge.to || ''}`
}

function truncateText(value: string, max = 20): string {
  const text = value.trim()
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

function graphEvidenceText(evidence?: Record<string, unknown> | null): string {
  const rec = asRecord(evidence)
  if (!rec) return '—'
  const rows = evidenceRows(rec)
  if (!rows.length) return '—'
  return rows.map(row => `${row.label}: ${row.value}`).join('; ')
}

const graphAllNodes = computed<GraphNode[]>(() => {
  const raw = arrayOfAny(graphApi.value?.nodes)
  return raw
    .map(item => asRecord(item))
    .filter((item): item is Record<string, unknown> => !!item && typeof item.id === 'string' && !!item.id)
    .map(item => item as unknown as GraphNode)
})

const graphAllEdges = computed<GraphEdge[]>(() => {
  const raw = arrayOfAny(graphApi.value?.edges)
  return raw
    .map(item => asRecord(item))
    .filter((item): item is Record<string, unknown> => !!item && typeof item.from === 'string' && typeof item.to === 'string')
    .map(item => item as unknown as GraphEdge)
})

const graphFilteredEdges = computed(() => {
  const selected = new Set(graphTypes.value.map(t => t.toUpperCase()))
  return graphAllEdges.value.filter(edge => {
    const type = String(edge.type || '').toUpperCase()
    return selected.has(type)
  })
})

const GRAPH_VIEW_W = 900
const GRAPH_VIEW_H = 360
const GRAPH_NODE_LIMIT = 80

const graphVisibleNodes = computed(() => graphAllNodes.value.slice(0, GRAPH_NODE_LIMIT))

const graphLayout = computed(() => {
  const nodes = graphVisibleNodes.value
  const positions = new Map<string, { x: number; y: number }>()
  const order = ['company', 'person', 'address', 'contact']
  const present = order.filter(type => nodes.some(node => graphNodeType(node.type) === type))
  for (const node of nodes) {
    const type = graphNodeType(node.type)
    if (!present.includes(type)) present.push(type)
  }
  const cols = Math.max(1, present.length)
  const colX = (idx: number) => {
    if (cols === 1) return GRAPH_VIEW_W / 2
    const pad = 110
    return pad + (idx * (GRAPH_VIEW_W - pad * 2)) / (cols - 1)
  }
  present.forEach((type, colIdx) => {
    const columnNodes = nodes.filter(node => graphNodeType(node.type) === type)
    const count = columnNodes.length
    columnNodes.forEach((node, rowIdx) => {
      const y = count === 1
        ? GRAPH_VIEW_H / 2
        : 70 + (rowIdx * (GRAPH_VIEW_H - 140)) / (count - 1)
      positions.set(node.id, { x: colX(colIdx), y })
    })
  })

  const visualNodes = nodes.map(node => ({
    node,
    key: node.id,
    x: positions.get(node.id)?.x ?? GRAPH_VIEW_W / 2,
    y: positions.get(node.id)?.y ?? GRAPH_VIEW_H / 2,
    label: graphNodeLabel(node),
    type: graphNodeType(node.type),
  }))

  const visualEdges = graphFilteredEdges.value
    .map(edge => {
      const from = positions.get(String(edge.from))
      const to = positions.get(String(edge.to))
      if (!from || !to) return null
      const key = graphEdgeKey(edge)
      return {
        edge,
        key,
        x1: from.x,
        y1: from.y,
        x2: to.x,
        y2: to.y,
        mx: (from.x + to.x) / 2,
        my: (from.y + to.y) / 2,
        label: graphEdgeLabel(edge.type),
      }
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)

  return { nodes: visualNodes, edges: visualEdges }
})

const graphShowEdgeLabels = computed(() => graphLayout.value.edges.length <= 24)

const selectedGraphNode = computed(() => {
  if (!selectedGraphNodeId.value) return null
  return graphVisibleNodes.value.find(node => node.id === selectedGraphNodeId.value) || null
})

const selectedGraphEdge = computed(() => {
  if (!selectedGraphEdgeKey.value) return null
  return graphAllEdges.value.find(edge => graphEdgeKey(edge) === selectedGraphEdgeKey.value) || null
})

const graphRisks = computed<GraphRisk[]>(() => arrayOfAny(graphApi.value?.risks) as unknown as GraphRisk[])
const graphHoldings = computed<GraphMetaGroup[]>(() => {
  const items = [
    ...arrayOfAny(graphApi.value?.holdings),
    ...arrayOfAny(graphApi.value?.metaGroups),
  ]
  const seen = new Set<string>()
  return items
    .map(item => item as unknown as GraphMetaGroup)
    .filter(item => {
      const key = `${item.id || ''}|${item.label || ''}|${(item.inns || []).join(',')}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
})
const graphManualReview = computed<GraphManualReview[]>(() => arrayOfAny(graphApi.value?.manualReview) as unknown as GraphManualReview[])
const graphAvailable = computed(() => graphState.value === 'ready' && graphApi.value?.available !== false)
const graphShowPaywall = computed(() => graphState.value === 'locked' || (isSectionLocked('graph') && graphState.value !== 'ready'))

function graphSelectionLabel(): string {
  if (selectedGraphNode.value) return graphNodeLabel(selectedGraphNode.value)
  if (selectedGraphEdge.value) return graphEdgeFullLabel(selectedGraphEdge.value.type)
  return ''
}

function selectGraphNode(node: GraphNode) {
  selectedGraphEdgeKey.value = null
  selectedGraphNodeId.value = node.id
}

function selectGraphEdge(edge: GraphEdge) {
  selectedGraphNodeId.value = null
  selectedGraphEdgeKey.value = graphEdgeKey(edge)
}

function clearGraphSelection() {
  selectedGraphNodeId.value = null
  selectedGraphEdgeKey.value = null
}

function resetGraph() {
  graphController?.abort()
  graphController = null
  graphSeq += 1
  graphState.value = 'idle'
  graphApi.value = null
  graphError.value = ''
  graphDepth.value = 2
  graphTypes.value = [...GRAPH_EDGE_TYPES]
  clearGraphSelection()
}

function graphTargetId(): string {
  return result.value?.inn || lastRequest.value?.value || ''
}

// Fallback на секции ответа party-check (`links`, `affiliations`, `graph_risks`),
// если отдельный API графа недоступен/не сконфигурирован.
function graphPayloadFromSections(): GraphResponse | null {
  const links = sectionData('links')
  const aff = sectionData('affiliations')
  const gr = sectionData('graph_risks')
  if (!links && !aff) return null
  const nodes = arrayOfAny(links?.nodes) as unknown as GraphNode[]
  const edges = arrayOfAny(links?.edges) as unknown as GraphEdge[]
  if (!nodes.length && !edges.length) return null
  return {
    inn: result.value?.inn,
    available: links?.available !== false,
    locked: false,
    source: formatText(links?.source) || 'egrul',
    nodes,
    edges,
    holdings: arrayOfAny(aff?.holdings) as unknown as GraphMetaGroup[],
    metaGroups: arrayOfAny(aff?.metaGroups) as unknown as GraphMetaGroup[],
    risks: arrayOfAny(gr?.risks) as unknown as GraphRisk[],
    manualReview: arrayOfAny(aff?.manualReview) as unknown as GraphManualReview[],
    graphRulesVersion: formatText(links?.graphRulesVersion),
    truncated: links?.truncated === true,
  }
}

function applyGraphFallback(): boolean {
  const fallback = graphPayloadFromSections()
  if (!fallback) return false
  graphApi.value = fallback
  graphState.value = fallback.available === false ? 'unavailable' : 'ready'
  graphError.value = ''
  return true
}

async function fetchGraph(depth = graphDepth.value) {
  const target = graphTargetId()
  if (!target || isDemo.value) {
    graphState.value = 'idle'
    return
  }
  graphController?.abort()
  const localController = new AbortController()
  graphController = localController
  const seq = ++graphSeq
  graphState.value = 'loading'
  graphApi.value = null
  graphError.value = ''
  clearGraphSelection()

  const headers: Record<string, string> = { Accept: 'application/json' }
  if (accessToken.value) headers.Authorization = `Bearer ${accessToken.value}`
  const safeDepth = Math.min(4, Math.max(1, Number(depth) || 2))

  let payload: GraphResponse | null = null
  try {
    let response = await fetch(`/api/v1/party/${encodeURIComponent(target)}/graph?depth=${safeDepth}`, {
      signal: localController.signal,
      headers,
    })
    if (seq !== graphSeq) return

    if (response.status === 401 || response.status === 403) {
      if (applyGraphFallback()) return
      graphState.value = 'locked'
      return
    }

    if (!response.ok) {
      // Fallback на /links, если /graph недоступен на текущем контуре.
      try {
        const linksResponse = await fetch(`/api/v1/party/${encodeURIComponent(target)}/links?depth=${safeDepth}`, {
          signal: localController.signal,
          headers,
        })
        if (linksResponse.status === 401 || linksResponse.status === 403) {
          if (applyGraphFallback()) return
          graphState.value = 'locked'
          return
        }
        if (linksResponse.ok) {
          const json = await linksResponse.json().catch(() => null)
          payload = (json?.data ?? json) as GraphResponse | null
        }
      } catch {
        // ignore fallback error, обработаем как недоступность
      }
      if (!payload) {
        if (applyGraphFallback()) return
        graphState.value = 'unavailable'
        graphError.value = `HTTP ${response.status}`
        return
      }
    } else {
      const json = await response.json().catch(() => null)
      payload = (json?.data ?? json) as GraphResponse | null
    }

    if (seq !== graphSeq || localController.signal.aborted) return
    if (!payload) {
      if (applyGraphFallback()) return
      graphState.value = 'error'
      graphError.value = 'Не удалось разобрать ответ графа.'
      return
    }
    if (payload.locked === true) {
      if (applyGraphFallback()) return
      graphState.value = 'locked'
      return
    }
    graphApi.value = payload
    if (payload.available === false) {
      if (applyGraphFallback()) return
      graphState.value = 'unavailable'
      graphError.value = typeof payload.error === 'string' ? payload.error : ''
    } else {
      graphState.value = 'ready'
    }
  } catch (error: any) {
    if (localController.signal.aborted || seq !== graphSeq) return
    if (applyGraphFallback()) return
    graphState.value = 'error'
    graphError.value = 'Не удалось загрузить граф связей. Показаны связи из карточки.'
  }
}

// ─────────────────────────── Выгрузки и отчёт ───────────────────────────

function filenameFromDisposition(header: string | null, fallback: string): string {
  if (!header) return fallback
  const utfMatch = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(header)
  if (utfMatch?.[1]) {
    try {
      return decodeURIComponent(utfMatch[1].trim())
    } catch {
      return utfMatch[1].trim()
    }
  }
  const match = /filename\s*=\s*"?([^";]+)"?/i.exec(header)
  if (match?.[1]) {
    const value = match[1].trim()
    return value || fallback
  }
  return fallback
}

async function extractResponseMessage(response: Response): Promise<string> {
  try {
    const json = await response.json()
    const err = json?.error
    if (err && typeof err === 'object') {
      if (typeof err.message === 'string' && err.message.trim()) return err.message.trim()
      if (typeof err.code === 'string') return err.code
    }
    if (typeof json?.message === 'string') return json.message
  } catch {
    // ignore non-json
  }
  return ''
}

function exportErrorText(status: number, serverMessage: string): string {
  const detail = serverMessage ? ` (${serverMessage})` : ''
  if (status === 400) return `Некорректный запрос на выгрузку: проверьте ИНН/ОГРН и формат файла${detail}.`
  if (status === 401) return 'Требуется вход в аккаунт — войдите и повторите выгрузку.'
  if (status === 402) return 'Недостаточно средств или исчерпан лимит PRO-проверок — пополните баланс или выберите тариф PRO.'
  if (status === 403) return `Выгрузка с PRO-полями доступна в PRO. Бесплатная выгрузка должна быть доступна без PRO${detail}.`
  if (status === 404) return 'Контрагент не найден в доступных источниках — файл не сформирован.'
  if (status === 413) return 'Файл превышает допустимый лимит размера — выберите другой формат или уменьшите объём данных.'
  if (status === 503) return 'Сервис выгрузок временно недоступен — попробуйте ещё раз через минуту.'
  return `Не удалось скачать файл: сервис вернул ошибку ${status}${detail}.`
}

async function downloadPartyFile(kind: ExportKind, format: ExportFormat) {
  const target = graphTargetId()
  if (!target) return
  const key = `${kind}:${format}`
  if (exportBusy.value) return
  exportBusy.value = key
  exportError.value = ''
  exportSuccess.value = ''

  const headers: Record<string, string> = { Accept: '*/*' }
  if (accessToken.value) headers.Authorization = `Bearer ${accessToken.value}`

  try {
    const response = await fetch(
      `/api/v1/party/${encodeURIComponent(target)}/${kind}?format=${encodeURIComponent(format)}`,
      { headers },
    )
    if (!response.ok) {
      const serverMessage = await extractResponseMessage(response)
      exportError.value = exportErrorText(response.status, serverMessage)
      return
    }
    const blob = await response.blob()
    const fallback = `party-${target}.${format}`
    const filename = filenameFromDisposition(response.headers.get('Content-Disposition'), fallback)
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    link.rel = 'noopener'
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    exportSuccess.value = `${kind === 'report' ? 'Отчёт' : 'Выгрузка'} скачан${kind === 'report' ? '' : 'а'}: ${filename}`
  } catch {
    exportError.value = 'Не удалось скачать файл. Проверьте подключение к интернету и повторите попытку.'
  } finally {
    exportBusy.value = null
  }
}

// ─────────────────────────────── Мониторинг ───────────────────────────────

function resetMonitoring() {
  monitoringController?.abort()
  monitoringController = null
  monitoringSeq += 1
  monitoringState.value = 'idle'
  monitoringBusy.value = false
  monitoringMessage.value = ''
  monitoringIsSubscribed.value = false
  monitoringTouched.value = false
}

function monitoringErrorMessage(status: number): MonitoringUiState {
  if (status === 401) {
    monitoringMessage.value = 'Требуется вход в аккаунт, чтобы управлять мониторингом.'
    return 'unauth'
  }
  if (status === 403) {
    monitoringMessage.value = 'Мониторинг доступен в PRO. Откройте тариф PRO, чтобы подписаться на изменения.'
    return 'forbidden'
  }
  if (status === 409) {
    monitoringMessage.value = 'Достигнут лимит подписок на мониторинг.'
    return 'error'
  }
  if (status === 400) {
    monitoringMessage.value = 'Проверьте ИНН или ОГРН организации.'
    return 'error'
  }
  if (status === 503) {
    monitoringMessage.value = 'Сервис мониторинга временно недоступен. Попробуйте позже.'
    return 'error'
  }
  monitoringMessage.value = `Не удалось выполнить операцию мониторинга (ошибка ${status}).`
  return 'error'
}

async function loadMonitoringStatus() {
  if (isDemo.value || !result.value) return
  const target = graphTargetId()
  if (!target) return
  monitoringController?.abort()
  const localController = new AbortController()
  monitoringController = localController
  const seq = ++monitoringSeq
  monitoringMessage.value = ''

  if (!accessToken.value) {
    monitoringIsSubscribed.value = false
    monitoringState.value = 'unauth'
    monitoringMessage.value = 'Войдите в аккаунт, чтобы управлять мониторингом.'
    return
  }
  monitoringState.value = 'loading'
  try {
    const response = await fetch('/api/v1/party/monitoring', {
      signal: localController.signal,
      headers: { Accept: 'application/json', Authorization: `Bearer ${accessToken.value}` },
    })
    if (seq !== monitoringSeq || localController.signal.aborted) return
    if (response.status === 401) {
      monitoringState.value = 'unauth'
      monitoringMessage.value = 'Требуется вход в аккаунт, чтобы управлять мониторингом.'
      return
    }
    if (response.status === 403) {
      monitoringState.value = 'forbidden'
      monitoringMessage.value = 'Мониторинг доступен в PRO. Откройте тариф PRO, чтобы подписаться на изменения.'
      return
    }
    if (!response.ok) {
      monitoringState.value = 'error'
      monitoringMessage.value = 'Не удалось проверить статус подписки на мониторинг.'
      return
    }
    const json = await response.json().catch(() => null)
    const payload = json?.data ?? json
    const list = Array.isArray(payload) ? payload : arrayOfAny(payload?.subscriptions)
    const found = list.some((item: any) => {
      if (!item || item.active === false) return false
      return String(item.inn || '') === target || String(item.ogrn || '') === target
    })
    monitoringIsSubscribed.value = found
    monitoringState.value = found ? 'subscribed' : 'unsubscribed'
  } catch {
    if (localController.signal.aborted || seq !== monitoringSeq) return
    monitoringState.value = 'error'
    monitoringMessage.value = 'Не удалось проверить статус подписки на мониторинг.'
  }
}

async function toggleMonitoring() {
  if (monitoringBusy.value) return
  const target = graphTargetId()
  if (!target) return
  monitoringTouched.value = true
  monitoringMessage.value = ''
  if (!accessToken.value) {
    monitoringState.value = 'unauth'
    monitoringMessage.value = 'Войдите в аккаунт, чтобы подписаться на мониторинг.'
    return
  }
  monitoringBusy.value = true
  const headers: Record<string, string> = {
    Accept: 'application/json',
    Authorization: `Bearer ${accessToken.value}`,
  }
  try {
    if (monitoringIsSubscribed.value) {
      const response = await fetch(`/api/v1/party/monitoring/${encodeURIComponent(target)}`, {
        method: 'DELETE',
        headers,
      })
      if (!response.ok) {
        monitoringState.value = monitoringErrorMessage(response.status)
        return
      }
      monitoringIsSubscribed.value = false
      monitoringState.value = 'unsubscribed'
      monitoringMessage.value = 'Подписка на мониторинг отключена.'
      return
    }

    headers['Content-Type'] = 'application/json'
    const body: Record<string, string> = { name: result.value?.identity.name.short_with_opf || result.value?.identity.name.full_with_opf || '' }
    if (result.value?.inn) body.inn = result.value.inn
    else if (lastRequest.value?.kind === 'ogrn') body.ogrn = lastRequest.value.value
    else body.inn = target
    const response = await fetch('/api/v1/party/monitoring', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    })
    if (!response.ok) {
      monitoringState.value = monitoringErrorMessage(response.status)
      return
    }
    monitoringIsSubscribed.value = true
    monitoringState.value = 'subscribed'
    monitoringMessage.value = 'Вы подписаны на мониторинг изменений. Уведомления придут на email аккаунта.'
  } catch {
    monitoringState.value = 'error'
    monitoringMessage.value = 'Не удалось выполнить операцию мониторинга. Проверьте подключение и повторите.'
  } finally {
    monitoringBusy.value = false
  }
}

// ── Риск-флаги ФНС ──

const NEGATIVE_FLAG_CODES = new Set([
  'BANKRUPTCY_SIGNS',
  'ACCOUNT_BLOCK',
  'DISQUALIFIED',
  'INVALID_DATA',
  'MASS_ADDRESS',
  'MASS_DIRECTOR',
  'MASS_FOUNDER',
  'SANCTIONED',
  'CBR_WARNING',
  'COURT_CASES',
  'RNP',
])

const FLAG_TITLES: Record<string, string> = {
  MSP: 'Реестр МСП',
  MSP_SUPPORT: 'Поддержка МСП',
  EMPLOYEE_COUNT: 'Численность сотрудников',
  TAX_RISK: 'Риск налоговой проверки',
  MASS_ADDRESS: 'Массовый адрес',
  MASS_DIRECTOR: 'Массовый руководитель',
  MASS_FOUNDER: 'Массовые учредители',
  DISQUALIFIED: 'Дисквалификация руководителя',
  INVALID_DATA: 'Недостоверные сведения',
  NO_REPORTING: 'Нет отчётности',
  TAX_ARREARS: 'Задолженность по налогам',
  BANKRUPTCY_SIGNS: 'Признаки банкротства',
  ACCOUNT_BLOCK: 'Блокировка счетов',
  RECENTLY_REGISTERED: 'Недавняя регистрация',
  SANCTIONED: 'Санкционные списки',
  CBR_WARNING: 'Предупреждающий список ЦБ РФ',
  COURT_CASES: 'Арбитражные дела',
  RNP: 'Реестр недобросовестных поставщиков',
  REVENUE_DROP: 'Падение выручки',
  LOSS: 'Убыток',
  TAX_DEBT: 'Налоговая задолженность',
  NO_FINANCIAL_REPORTING: 'Нет бухгалтерской отчётности',
  IN_MSP: 'Реестр МСП',
  STATUS_ACTIVE: 'Организация действует',
  REGISTRATION_STABLE: 'Стабильная регистрация',
  PROFIT_POSITIVE: 'Прибыль по отчётности',
  REVENUE_GROWTH: 'Рост выручки',
  CAPITAL_POSITIVE: 'Положительный уставный капитал',
  TAXES_PAID: 'Уплаченные налоги',
  HEADCOUNT_POSITIVE: 'Численность больше нуля',
}

const FLAG_TITLE_ALIASES: Record<string, string> = {
  'РеестрМСП': 'Реестр МСП',
  'ПоддержкаМСП': 'Поддержка МСП',
  'КолРаб': 'Численность сотрудников',
  'РискНалогПроверки': 'Риск налоговой проверки',
  'МассАдрес': 'Массовый адрес',
  'МассРуков': 'Массовый руководитель',
  'МассУчред': 'Массовые учредители',
  'Дисквал': 'Дисквалификация руководителя',
  'Недостов': 'Недостоверные сведения',
  'БлокСчет': 'Блокировка счетов',
  'ЗадолжНалог': 'Задолженность по налогам',
  'НетОтчет': 'Нет отчётности',
  'НедавРег': 'Недавняя регистрация',
  'Банкротство': 'Признаки банкротства',
}

// Только аккуратная разбивка ключа на слова/регистр — без выдумывания смысла.
function humanizeKey(value: string): string {
  const text = normalizeText(value)
    .replace(/_/g, ' ')
    .replace(/([a-zа-я0-9])([A-ZА-Я])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
  if (!text) return 'Фактор'
  return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase()
}

function flagTitle(code: string, fallback: unknown): string {
  const codeKey = normalizeText(code).toUpperCase()
  if (codeKey && FLAG_TITLES[codeKey]) return FLAG_TITLES[codeKey]
  const raw = formatText(fallback)
  if (raw && FLAG_TITLE_ALIASES[raw]) return FLAG_TITLE_ALIASES[raw]
  if (raw && FLAG_TITLES[raw.toUpperCase()]) return FLAG_TITLES[raw.toUpperCase()]
  // Если fallback — сырой технический ключ (латиница/верблюжий регистр), humanize.
  if (raw && /^[A-Za-z0-9_]+$/.test(raw)) return humanizeKey(raw)
  return raw || humanizeKey(code) || 'Фактор'
}

// Значение показываем как пришло (нормализованные пробелы/кавычки).
function humanFlagValue(_code: string, raw: unknown): string {
  return formatText(raw)
}

const checkFlagsView = computed(() => {
  const d = sectionData('check_flags')
  if (!d) return null
  const flags = arrayOfRecords(d.flags).map(rec => {
    const code = formatText(rec.code)
    const kind = formatText(rec.kind).toUpperCase()
    return {
      code,
      kind,
      title: flagTitle(code, rec.title),
      value: humanFlagValue(code, rec.value),
    }
  })
  if (!flags.length) {
    const pos = asRecord(d.positive)
    const neg = asRecord(d.negative)
    if (pos?.text) flags.push({ code: 'POSITIVE', kind: 'POSITIVE', title: 'Положительные факторы', value: formatText(pos.text) })
    if (neg?.text) flags.push({ code: 'NEGATIVE', kind: 'NEGATIVE', title: 'Негативные факторы', value: formatText(neg.text) })
  }
  const positiveRows = flags.filter(f => f.kind === 'POSITIVE')
  const negativeRows = flags.filter(f => f.kind !== 'POSITIVE' && NEGATIVE_FLAG_CODES.has(f.code))
  const attentionRows = flags.filter(f => f.kind !== 'POSITIVE' && !NEGATIVE_FLAG_CODES.has(f.code))
  const pos = asRecord(d.positive)
  const neg = asRecord(d.negative)
  return {
    positiveRows,
    attentionRows,
    negativeRows,
    total: flags.length,
    positiveText: formatText(pos?.text),
    negativeText: formatText(neg?.text),
    support: arrayOfAny(pos?.mspSupport),
    updatedAt: typeof d.updated_at === 'string' ? d.updated_at : '',
  }
})

// ── Скоринг надёжности ──

const scoringView = computed(() => {
  const fromResult = asRecord(result.value?.scoring)
  const fromSection = sectionData('scoring')
  const s = fromResult ?? fromSection
  if (!s) return null
  const rawFactors = Array.isArray(s.factors)
    ? arrayOfRecords(s.factors)
    : [...arrayOfAny(s.positive_factors), ...arrayOfAny(s.negative_factors)].map(item => asRecord(item)).filter((item): item is Record<string, unknown> => !!item)
  const factors = rawFactors.map((f) => {
    const impact = parseAmount(f.impact) ?? 0
    const code = formatText(f.code)
    return {
      code,
      label: formatText(f.label) || flagTitle(code, code),
      impact,
      severity: formatText(f.severity).toUpperCase(),
      source: formatText(f.source),
      evidence: arrayOfRecords([f.evidence]).length ? evidenceRows(f.evidence as Record<string, unknown>) : [],
    }
  })
  const score = parseAmount(s.score)
  if (score === null && !factors.length) return null
  return {
    score: score ?? 0,
    grade: formatText(s.grade),
    summary: formatText(s.summary),
    riskLevel: formatText(s.risk_level).toUpperCase(),
    factors,
  }
})

// ── История, лицензии, мониторинг ──

function eventRows(value: unknown) {
  const seen = new Set<string>()
  return arrayOfRecords(value)
    .map((rec) => ({
      date: rec.date ? formatDate(String(rec.date)) : '—',
      type: formatText(rec.type),
      description: formatText(rec.description),
    }))
    .filter((row) => {
      const key = `${row.date}|${row.type}|${row.description}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
}

const historyView = computed(() => {
  if (isSectionLocked('history')) return null
  const h = sectionData('history')
  const rawEvents = h && Array.isArray(h.events) ? h.events : arrayOfAny(egrulData.value?.history)
  const events = eventRows(rawEvents)
  if (!h && !events.length) return null
  const count = parseAmount(h?.count) ?? events.length
  return {
    events,
    count,
    updatedAt: typeof h?.updated_at === 'string' ? h.updated_at : '',
  }
})

const licensesView = computed(() => {
  if (isSectionLocked('licenses')) return null
  const d = sectionData('licenses')
  if (!d) return null
  const records = arrayOfRecords(d.records)
  const fromEgrul = arrayOfAny(egrulData.value?.licenses).map(item => asRecord(item) ?? { name: formatText(item) })
  const list = records.length ? records : fromEgrul
  return {
    count: parseAmount(d.count) ?? list.length,
    records: list.map(rec => ({
      number: formatText(rec.number ?? rec['Номер']),
      activity: formatText(rec.activity ?? rec['ВидДеятельности'] ?? rec.name),
      authority: formatText(rec.authority ?? rec['Лицо'] ?? rec['Орган']),
      from: rec.from ? formatDate(String(rec.from)) : (rec['Дата'] ? formatDate(String(rec['Дата'])) : ''),
      to: rec.to ? formatDate(String(rec.to)) : '',
      status: formatText(rec.status),
    })),
    updatedAt: typeof d.updated_at === 'string' ? d.updated_at : '',
  }
})

const monitoringView = computed(() => {
  if (isSectionLocked('monitoring')) return null
  const d = sectionData('monitoring')
  if (!d) return null
  const events = eventRows(d.events)
  return {
    events,
    count: parseAmount(d.count) ?? events.length,
    updatedAt: typeof d.updated_at === 'string' ? d.updated_at : '',
  }
})

// ── Санкции, ЦБ РФ, проверки ──

const sanctionsView = computed(() => {
  if (isSectionLocked('sanctions')) return null
  const d = sectionData('sanctions')
  if (!d) return null
  const matches = arrayOfRecords(d.matches).map(m => ({
    list: formatText(m.list),
    name: formatText(m.name),
    inn: formatText(m.inn),
    country: formatText(m.country),
    program: formatText(m.program),
    confidence: confidenceLabel(m.confidence),
    date: m.date ? formatDate(String(m.date)) : '',
  }))
  return {
    count: parseAmount(d.count) ?? matches.length,
    matches,
    updatedAt: typeof d.updated_at === 'string' ? d.updated_at : '',
  }
})

const cbrView = computed(() => {
  if (isSectionLocked('cbr')) return null
  const d = sectionData('cbr')
  if (!d) return null
  const matches = arrayOfRecords(d.matches).map(m => ({
    name: formatText(m.name),
    inn: formatText(m.inn),
    reason: [formatText(m.reason), formatText(m.description)].filter(Boolean).join(': '),
    date: m.date ? formatDate(String(m.date)) : '',
    confidence: confidenceLabel(m.confidence),
  }))
  return {
    count: parseAmount(d.count) ?? matches.length,
    matches,
    updatedAt: typeof d.updated_at === 'string' ? d.updated_at : '',
  }
})

const inspectionsView = computed(() => {
  if (isSectionLocked('inspections')) return null
  const d = sectionData('inspections')
  if (!d) return null
  const records = arrayOfRecords(d.records).map(r => ({
    number: formatText(r.number),
    authority: formatText(r.authority),
    kind: [formatText(r.kind), formatText(r.form)].filter(Boolean).join(' / '),
    status: formatText(r.status),
    dates: [r.startDate, r.endDate]
      .filter(v => typeof v === 'string' && v.trim())
      .map(v => formatDate(String(v)))
      .join(' — '),
    result: formatText(r.result),
    sourceUrl: typeof r.sourceUrl === 'string' ? r.sourceUrl : '',
  }))
  return {
    count: parseAmount(d.count) ?? records.length,
    records,
    updatedAt: typeof d.updated_at === 'string' ? d.updated_at : '',
  }
})

// ── Универсальный рендер для секций без специфичной формы (суды, ФССП и т.п.) ──

const GENERIC_FIELD_LABELS: Record<string, string> = {
  total: 'Всего',
  count: 'Количество',
  cases: 'Дела',
  sum: 'Сумма',
  amount: 'Сумма',
  status: 'Статус',
  category: 'Категория',
  date: 'Дата',
  name: 'Наименование',
  type: 'Тип',
  number: 'Номер',
  reason: 'Причина',
  region: 'Регион',
  authority: 'Орган',
  result: 'Результат',
}

const GENERIC_META_FIELDS = new Set([
  'source', 'updated_at', 'updatedAt', 'available', 'error', 'count', 'locked',
  'preview', 'records', 'items', 'cases', 'matches', 'events', 'rows', 'total',
])

const genericViews = computed<Record<string, ReturnType<typeof buildGenericView>>>(() => {
  const keys = ['courts', 'enforcement', 'bankruptcy', 'contracts', 'rnp', 'trademarks']
  const out: Record<string, ReturnType<typeof buildGenericView>> = {}
  for (const key of keys) out[key] = buildGenericView(key)
  return out
})

function pickGenericRecords(d: Record<string, unknown>): unknown[] {
  for (const field of ['records', 'items', 'cases', 'matches', 'events', 'rows']) {
    const list = arrayOfAny(d[field])
    if (list.length) return list
  }
  return []
}

function buildGenericView(key: string) {
  const d = sectionData(key)
  if (!d) return null
  const records = pickGenericRecords(d)
  const fields: PaidRow[] = []
  for (const [field, raw] of Object.entries(d)) {
    if (GENERIC_META_FIELDS.has(field)) continue
    if (raw === null || raw === undefined || raw === '') continue
    if (typeof raw === 'object') continue
    fields.push({ label: GENERIC_FIELD_LABELS[field] ?? field, value: formatText(raw) })
  }
  return {
    records: records.map((item) => {
      const rec = asRecord(item)
      if (!rec) return { summary: formatText(item), rows: [] as PaidRow[] }
      const rows: PaidRow[] = []
      for (const [field, raw] of Object.entries(rec)) {
        if (raw === null || raw === undefined || raw === '') continue
        if (typeof raw === 'object' && !Array.isArray(raw)) continue
        rows.push({ label: GENERIC_FIELD_LABELS[field] ?? OBJECT_KEY_LABELS[field] ?? field, value: formatText(raw) })
      }
      return { summary: objectSummary(rec), rows }
    }),
    fields,
    count: parseAmount(d.count ?? d.total),
    updatedAt: typeof d.updated_at === 'string' ? d.updated_at : '',
  }
}

// ── Сводка в шапке ──

interface SummaryCard {
  key: string
  label: string
  value: string
  hint?: string
  tone?: 'ok' | 'warn' | 'bad' | 'neutral'
  locked?: boolean
  href: string
}

const lastFinanceRow = computed<FinanceTableRow | null>(() => financeTable.value.rows[0] ?? null)

const headerSummary = computed<SummaryCard[]>(() => {
  const r = result.value
  if (!r) return []
  const cards: SummaryCard[] = []
  const f = lastFinanceRow.value
  if (f) {
    cards.push({
      key: 'finance',
      label: `Финансы · ${f.year}`,
      value: f.revenue === '—' ? 'Нет выручки' : f.revenue,
      hint: f.profit !== '—' ? `прибыль ${f.profit}` : '',
      tone: f.profitNegative ? 'bad' : 'neutral',
      href: 'pc-sec-finance',
    })
  } else {
    cards.push({ key: 'finance', label: 'Финансы', value: 'Нет данных', tone: 'neutral', href: 'pc-sec-finance' })
  }
  const t = taxesView.value
  cards.push({
    key: 'taxes',
    label: 'Налоги',
    value: t && t.total !== null ? formatSummaryMoney(t.total) : 'Нет данных',
    hint: t?.year ? `${t.year} год${t.modes.length ? ` · ${t.modes.join(', ')}` : ''}` : '',
    href: 'pc-sec-taxes',
  })
  const managerLocked = !managerView.value && (isSectionLocked('egrul') || isSectionLocked('graph'))
  cards.push({
    key: 'manager',
    label: 'Руководитель',
    value: managerView.value?.name || (managerLocked ? 'Доступно в PRO' : 'Нет данных'),
    hint: managerView.value?.role || '',
    locked: managerLocked,
    href: 'pc-sec-manager',
  })
  const founders = foundersView.value
  const foundersLocked = !founders.length && (isSectionLocked('egrul') || isSectionLocked('graph'))
  cards.push({
    key: 'founders',
    label: 'Учредители',
    value: founders.length
      ? `${founders.length} ${plural(founders.length, 'учредитель', 'учредителя', 'учредителей')}`
      : (foundersLocked ? 'Доступно в PRO' : 'Нет данных'),
    hint: founders.length ? founders.slice(0, 2).map(item => item.name).join(', ') : '',
    locked: foundersLocked,
    href: 'pc-sec-founders',
  })
  const hc = headcountView.value
  cards.push({
    key: 'headcount',
    label: 'Сотрудники',
    value: hc ? `${formatNumber(hc.count)} чел.` : 'Нет данных',
    hint: hc?.year ? `${hc.year} год` : '',
    href: 'pc-sec-headcount',
  })
  const msp = mspView.value
  cards.push({
    key: 'msp',
    label: 'МСП',
    value: r.status?.in_msp
      ? categoryLabel(r.status.category ?? msp?.category ?? r.identity.category)
      : 'Не в реестре МСП',
    hint: msp?.includedDate ? `с ${formatDate(msp.includedDate)}` : '',
    tone: r.status?.in_msp ? 'ok' : 'neutral',
    href: 'pc-sec-msp',
  })
  return cards
})

interface ControlItem {
  key: string
  label: string
  value: string
  tone: 'ok' | 'warn' | 'bad' | 'neutral'
  locked: boolean
  href: string
}

function lockedOrValue(
  key: string,
  evaluate: (data: Record<string, unknown>) => { value: string; tone: ControlItem['tone'] },
): { value: string; tone: ControlItem['tone']; locked: boolean } {
  const section = sectionOf(key)
  if (!section) return { value: 'Нет данных', tone: 'neutral', locked: false }
  if (section.locked === true) return { value: 'Доступно в PRO', tone: 'neutral', locked: true }
  const data = sectionData(key)
  if (!data) return { value: 'Нет данных', tone: 'neutral', locked: false }
  return { ...evaluate(data), locked: false }
}

const headerControls = computed<ControlItem[]>(() => {
  if (!result.value) return []
  const sanctions = lockedOrValue('sanctions', (d) => {
    const n = parseAmount(d.count) ?? arrayOfAny(d.matches).length
    return n > 0 ? { value: `Найдено: ${n}`, tone: 'bad' as const } : { value: 'Не найдены', tone: 'ok' as const }
  })
  const cbr = lockedOrValue('cbr', (d) => {
    const n = parseAmount(d.count) ?? arrayOfAny(d.matches).length
    return n > 0 ? { value: `Есть в списке: ${n}`, tone: 'bad' as const } : { value: 'Не найдено', tone: 'ok' as const }
  })
  const inspections = lockedOrValue('inspections', (d) => {
    const n = parseAmount(d.count) ?? arrayOfAny(d.records).length
    return n > 0 ? { value: `Проверок: ${n}`, tone: 'warn' as const } : { value: 'Не найдены', tone: 'ok' as const }
  })
  const bankruptcy = lockedOrValue('bankruptcy', (d) => {
    const raw = parseAmount(d.count ?? d.total)
    const n = raw ?? arrayOfAny(d.records).length
    return n > 0 ? { value: 'Есть сведения', tone: 'bad' as const } : { value: 'Не найдено', tone: 'ok' as const }
  })
  const flags = checkFlagsView.value
  const blockFlag = flags
    ? flags.attentionRows.concat(flags.negativeRows).find(item => /ACCOUNT_BLOCK|блокировк/i.test(`${item.code} ${item.title}`))
    : null
  let blocks: { value: string; tone: ControlItem['tone']; locked: boolean }
  if (isSectionLocked('check_flags')) blocks = { value: 'Доступно в PRO', tone: 'neutral', locked: true }
  else if (!flags) blocks = { value: 'Нет данных', tone: 'neutral', locked: false }
  else blocks = blockFlag
    ? { value: 'Обнаружена блокировка', tone: 'bad', locked: false }
    : { value: 'Не обнаружено', tone: 'ok', locked: false }

  return [
    { key: 'sanctions', label: 'Санкции', ...sanctions, href: 'pc-sec-sanctions' },
    { key: 'cbr', label: 'ЦБ РФ', ...cbr, href: 'pc-sec-cbr' },
    { key: 'inspections', label: 'Проверки', ...inspections, href: 'pc-sec-inspections' },
    { key: 'bankruptcy', label: 'Банкротство / ЕФРСБ', ...bankruptcy, href: 'pc-sec-bankruptcy' },
    { key: 'blocks', label: 'Блокировки счетов', ...blocks, href: 'pc-sec-reliability' },
  ]
})

// ── Доступность секций, недоступные источники и навигация ──

const SECTION_TITLES: Record<string, string> = {
  egrul: 'ЕГРЮЛ',
  graph: 'Связи',
  check_flags: 'Риск-флаги ФНС',
  history: 'История изменений',
  finance_history: 'Историческая отчётность',
  sanctions: 'Санкции',
  cbr: 'ЦБ РФ',
  inspections: 'Проверки',
  courts: 'Арбитражные дела',
  enforcement: 'ФССП',
  bankruptcy: 'Банкротство и ЕФРСБ',
  licenses: 'Лицензии',
  contacts: 'Контакты',
  contracts: 'Госзакупки',
  rnp: 'РНП ФАС',
  trademarks: 'Товарные знаки',
  monitoring: 'Мониторинг',
  registries: 'Реестры',
}

const UNAVAILABLE_SOURCE_KEYS = [
  'egrul', 'graph', 'check_flags', 'history', 'finance_history', 'sanctions', 'cbr',
  'inspections', 'courts', 'enforcement', 'bankruptcy', 'licenses', 'contacts',
  'contracts', 'rnp', 'trademarks', 'monitoring', 'registries',
]

function sectionState(key: string): 'ok' | 'locked' | 'unavailable' | 'missing' {
  const section = sectionOf(key)
  if (!section) return 'missing'
  if (section.locked === true) return 'locked'
  const data = asRecord(section.data)
  if (section.available === false || data?.available === false) return 'unavailable'
  const err = (typeof data?.error === 'string' && data.error.trim()) || (typeof section.error === 'string' && section.error.trim()) || ''
  if (err && !data) return 'unavailable'
  return 'ok'
}

const unavailableSections = computed(() => {
  if (!hasSectionMap()) return []
  return UNAVAILABLE_SOURCE_KEYS
    .filter(key => sectionState(key) === 'unavailable')
    .map(key => ({
      key,
      title: SECTION_TITLES[key] || PRO_SECTION_META.find(m => m.key === key)?.title || key,
      reason: sectionReason(key),
    }))
})

const lockedSectionTitles = computed(() => {
  if (!hasSectionMap()) return []
  return PRO_SECTION_META
    .filter(meta => sectionOf(meta.key)?.locked === true)
    .map(meta => meta.title)
})

const hasLockedSections = computed(() => lockedSectionTitles.value.length > 0)

const graphSectionVisible = computed(() => {
  if (!hasSectionMap()) return true
  const state = sectionState('graph')
  if (state === 'locked' || state === 'unavailable') return false
  if (graphShowPaywall.value) return false
  return graphState.value === 'ready' || graphState.value === 'loading' || graphState.value === 'idle' || !!graphView.value
})

const genericVisibleSections = computed(() =>
  GENERIC_SECTIONS.filter(sec => genericViews.value[sec.key] !== null),
)

interface NavItem {
  id: string
  label: string
  count?: string | number | null
  locked?: boolean
}

const navItems = computed<NavItem[]>(() => {
  const r = result.value
  if (!r) return []
  const items: NavItem[] = []
  const push = (id: string, label: string, count?: string | number | null, locked?: boolean) => {
    items.push({ id, label, count: count === 0 || count ? count : null, locked })
  }
  push('pc-sec-overview', 'Общая информация')
  push('pc-sec-reliability', 'Надёжность')
  const map = hasSectionMap()
  const egrul = egrulView.value
  if (map && egrul) {
    push('pc-sec-requisites', 'Реквизиты')
    push('pc-sec-registration', 'Регистрация')
    if (egrul.rosstatRows.length) push('pc-sec-rosstat', 'Коды статистики')
  }
  if (contactsView.value) push('pc-sec-contacts', 'Контакты', contactsView.value.total || null)
  const okved = okvedView.value
  if (okved.total) push('pc-sec-okved', 'Виды деятельности', okved.total || null)
  const fin = financeTable.value
  if (fin.rows.length) push('pc-sec-finance', 'Финансовая отчётность', fin.rows.length)
  if (taxesView.value || debtView.value) push('pc-sec-taxes', 'Налоги и сборы')
  if (headcountView.value) push('pc-sec-headcount', 'Сотрудники')
  if (mspView.value) push('pc-sec-msp', 'МСП')
  if (map && managerView.value) push('pc-sec-manager', 'Руководитель')
  if (map && foundersView.value.length) push('pc-sec-founders', 'Учредители', foundersView.value.length)
  if (map && graphSectionVisible.value) {
    const graphCount = graphAllEdges.value.length || graphView.value?.total || null
    push('pc-sec-graph', 'Связи', graphCount)
  }
  if (licensesView.value) push('pc-sec-licenses', 'Лицензии', licensesView.value.count ?? null)
  if (sanctionsView.value) push('pc-sec-sanctions', 'Санкции', sanctionsView.value.count ?? null)
  if (cbrView.value) push('pc-sec-cbr', 'ЦБ РФ', cbrView.value.count ?? null)
  if (inspectionsView.value) push('pc-sec-inspections', 'Проверки', inspectionsView.value.count ?? null)
  for (const sec of genericVisibleSections.value) {
    push(sec.id, sec.title, genericViews.value[sec.key]?.count ?? null)
  }
  if (historyView.value) push('pc-sec-history', 'История изменений', historyView.value.count ?? null)
  if (monitoringView.value) push('pc-sec-monitoring', 'Мониторинг', monitoringView.value.count ?? null)
  push('pc-sec-completeness', 'Полнота данных')
  return items
})

let observerPausedUntil = 0

function scrollToSection(id: string) {
  if (!import.meta.client) return
  const el = document.getElementById(id)
  if (!el) return
  activeSection.value = id
  observerPausedUntil = Date.now() + 1000
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
  try {
    history.replaceState(null, '', `#${id}`)
  } catch {
    // ignore history errors (sandbox/iframe)
  }
}

function setupObserver() {
  if (!import.meta.client) return
  observer?.disconnect()
  observer = null
  if (!hasData.value || typeof IntersectionObserver === 'undefined') return
  const sections = Array.from(document.querySelectorAll<HTMLElement>('[data-nav-section]'))
  if (!sections.length) return
  const visibleIds = new Set<string>()
  observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const id = entry.target.id
      if (!id) continue
      if (entry.isIntersecting) visibleIds.add(id)
      else visibleIds.delete(id)
    }
    if (Date.now() < observerPausedUntil) return
    let best: string | null = null
    let bestTop = Number.POSITIVE_INFINITY
    for (const id of visibleIds) {
      const el = document.getElementById(id)
      if (!el) continue
      const top = el.getBoundingClientRect().top
      if (top < bestTop) {
        bestTop = top
        best = id
      }
    }
    if (best) activeSection.value = best
  }, { rootMargin: '-140px 0px -60% 0px', threshold: 0 })
  for (const section of sections) observer.observe(section)
}

watch([hasData, result], async () => {
  await nextTick()
  if (!activeSection.value && navItems.value.length) activeSection.value = navItems.value[0].id
  setupObserver()
}, { flush: 'post' })

function paywallReasonTitle(key: string): string {
  if (key === 'egrul') return 'Данные ЕГРЮЛ'
  if (key === 'graph') return 'Связи и аффилированные лица'
  return PRO_SECTION_META.find(meta => meta.key === key)?.title || 'Данные'
}

function riskTitle(risk: Risk): string {
  const code = formatText(risk.code)
  return FLAG_TITLES[code.toUpperCase()] || humanizeKey(code)
}

const overviewRows = computed<PaidRow[]>(() => {
  const r = result.value
  if (!r) return []
  const rows: PaidRow[] = []
  const push = (label: string, value: unknown) => {
    const text = formatText(value)
    if (text) rows.push({ label, value: text })
  }
  push('ОПФ', r.identity.opf || '—')
  push('Статус', headerStatus.value.label)
  push('Категория МСП', categoryLabel(r.status.category ?? r.identity.category))
  push('В реестре МСП', r.status.in_msp ? 'да' : 'нет')
  push('Активность (ЕГРЮЛ)', activeLabel(r.status.active))
  if (r.status.source) push('Источник статуса', sourceLabel(r.status.source))
  if (r.msp?.included_date) push('Включено в МСП', formatDate(r.msp.included_date))
  push('Проверено', formatDate(r.checked_at, true))
  if (responseMs.value) push('Время ответа', `${responseMs.value} мс`)
  return rows
})

function founderTypeLabel(value: string): string {
  const key = value.toUpperCase()
  if (key === 'FL') return 'Физлицо'
  if (key === 'UL') return 'Юрлицо'
  if (key === 'RF') return 'Российская Федерация'
  return value || '—'
}

const GENERIC_SECTIONS = [
  { key: 'courts', id: 'pc-sec-courts', title: 'Арбитражные дела', empty: 'Арбитражные дела не найдены' },
  { key: 'enforcement', id: 'pc-sec-enforcement', title: 'ФССП', empty: 'Исполнительные производства не найдены' },
  { key: 'bankruptcy', id: 'pc-sec-bankruptcy', title: 'Банкротство и ЕФРСБ', empty: 'Сведения о банкротстве не найдены' },
  { key: 'contracts', id: 'pc-sec-contracts', title: 'Госзакупки', empty: 'Государственные контракты не найдены' },
  { key: 'rnp', id: 'pc-sec-rnp', title: 'РНП ФАС', empty: 'В реестре недобросовестных поставщиков не значится' },
  { key: 'trademarks', id: 'pc-sec-trademarks', title: 'Товарные знаки', empty: 'Товарные знаки не найдены' },
]
</script>

<template>
  <section class="pc" :class="{ 'pc--has-result': hasData }">
    <div class="container">
      <header class="pc-hero">
        <p class="pc-hero__eyebrow">Проверка контрагента</p>
        <h1 class="pc-hero__title">Проверка контрагента по ИНН, ОГРН или названию</h1>
        <p class="pc-hero__lead">
          Статус, реквизиты ЕГРЮЛ, финансы, налоги, руководители, учредители и
          связи — в одной карточке. Каждый риск с источником и датой.
        </p>
      </header>

      <div class="pc-panel">
        <form class="pc-form" role="search" @submit.prevent="submit">
          <label class="pc-label" for="pc-query">ИНН, ОГРН или название компании</label>
          <div class="pc-form__row">
            <div class="pc-search">
              <input
                id="pc-query"
                :value="query"
                class="pc-input"
                type="text"
                autocomplete="off"
                autocapitalize="off"
                spellcheck="false"
                maxlength="100"
                placeholder="Например, 7707083893, 1027700132195 или «Ромашка»"
                role="combobox"
                aria-autocomplete="list"
                :aria-expanded="suggestionsOpen && !suggestionsLoading && (suggestions.length > 0 || !!suggestionsError)"
                aria-controls="pc-suggestions"
                :aria-activedescendant="activeSuggestion >= 0 ? `pc-suggestion-${activeSuggestion}` : undefined"
                :aria-describedby="pageStatus === 'error' ? 'pc-error-hint' : 'pc-hint'"
                :disabled="pageStatus === 'loading'"
                @input="onQueryInput"
                @keydown="onQueryKeydown"
                @focus="onSearchFocus"
                @blur="onSearchBlur"
              />
              <span v-if="suggestionsLoading" class="pc-search__spinner" aria-hidden="true"></span>
              <ul
                v-if="suggestionsOpen && !suggestionsLoading && (suggestions.length > 0 || !!suggestionsError)"
                id="pc-suggestions"
                class="pc-suggestions"
                role="listbox"
                aria-label="Подсказки поиска"
              >
                <li v-if="suggestionsError" class="pc-suggestions__empty" role="presentation">
                  {{ suggestionsError }}
                </li>
                <li v-else-if="!suggestions.length" class="pc-suggestions__empty" role="presentation">
                  Ничего не найдено — уточните запрос
                </li>
                <li
                  v-for="(item, index) in suggestions"
                  :id="`pc-suggestion-${index}`"
                  :key="`${item.inn}-${index}`"
                  class="pc-suggestions__item"
                  :class="{ 'pc-suggestions__item--active': index === activeSuggestion }"
                  role="option"
                  :aria-selected="index === activeSuggestion"
                  @mousedown.prevent
                  @click="selectSuggestion(item)"
                >
                  <span class="pc-suggestions__title">{{ suggestionTitle(item) }}</span>
                  <span class="pc-suggestions__meta">
                    <span>ИНН {{ item.inn }}</span>
                    <template v-if="item.ogrn"><span>ОГРН {{ item.ogrn }}</span></template>
                    <template v-if="item.registration_date"><span>от {{ formatDate(item.registration_date) }}</span></template>
                  </span>
                  <span v-if="suggestionSubtitle(item)" class="pc-suggestions__sub">{{ suggestionSubtitle(item) }}</span>
                </li>
              </ul>
            </div>
            <button type="submit" class="pc-btn pc-btn--primary" :disabled="pageStatus === 'loading'">
              {{ pageStatus === 'loading' ? 'Проверяем…' : 'Проверить' }}
            </button>
          </div>
          <p id="pc-hint" class="pc-hint">
            ИНН (10–12 цифр), ОГРН (13–15 цифр) или название компании — начните
            вводить, чтобы увидеть подсказки.
          </p>
        </form>

        <p class="pc-examples">
          <span>Демо-примеры:</span>
          <button
            v-for="example in DEMO_EXAMPLES"
            :key="example.key"
            type="button"
            class="pc-example"
            @click="applyDemo(example.key)"
          >{{ example.label }}</button>
        </p>
      </div>

      <div class="pc-output" aria-live="polite" :aria-busy="pageStatus === 'loading'">
        <!-- Загрузка -->
        <div v-if="pageStatus === 'loading'" class="pc-state">
          <span class="pc-spinner" aria-hidden="true"></span>
          <h2 class="pc-state__title">Проверяем контрагента</h2>
          <p class="pc-state__text">Запрашиваем данные из реестров. Обычно это занимает меньше секунды.</p>
        </div>

        <!-- Ошибка -->
        <div v-else-if="pageStatus === 'error'" class="pc-state pc-state--error">
          <span class="pc-state__icon" aria-hidden="true">!</span>
          <h2 class="pc-state__title">{{ errorTitle }}</h2>
          <p class="pc-state__text">{{ errorMessage }}</p>
          <p v-if="errorHint" id="pc-error-hint" class="pc-state__hint">{{ errorHint }}</p>
          <div v-if="lastRequest || errorAction === 'pro'" class="pc-state__actions">
            <NuxtLink v-if="errorAction === 'pro'" to="/pricing#pro" class="pc-btn pc-btn--primary">Открыть тарифы PRO</NuxtLink>
            <button v-if="lastRequest" type="button" class="pc-btn pc-btn--secondary" @click="repeat">Повторить</button>
          </div>
        </div>

        <!-- Idle -->
        <div v-else-if="pageStatus === 'idle'" class="pc-state pc-state--idle">
          <h2 class="pc-state__title">Введите ИНН, ОГРН или название компании</h2>
          <p class="pc-state__text">
            Проверка использует бесплатные открытые источники: реестр МСП,
            бухгалтерскую отчётность, уплаченные налоги, численность и
            налоговую задолженность. Если источника нет — увидите «нет данных»,
            а не ноль.
          </p>
          <ul class="pc-idle-list">
            <li>Идентификация и реестр МСП</li>
            <li>Финансы по годам и налоги</li>
            <li>Численность и налоговый долг</li>
            <li>Риски с источником и evidence</li>
          </ul>
        </div>

        <!-- Карточка -->
        <article v-else-if="hasData && result" class="pc-card">
          <!-- Шапка компании -->
          <header class="pc-company">
            <div class="pc-company__top">
              <div class="pc-company__badges">
                <span class="pc-badge pc-badge--risk" :class="`pc-badge--${headerStatus.tone}`">
                  {{ headerStatus.label }}
                </span>
                <span class="pc-badge pc-badge--risk" :class="`pc-badge--${riskConfig.tone}`">
                  {{ riskConfig.label }}
                </span>
                <span v-if="isDemo" class="pc-badge pc-badge--demo">демо-пример</span>
                <span v-else class="pc-badge pc-badge--api">ответ API</span>
                <span v-if="result.rules_version" class="pc-badge pc-badge--muted">
                  правила {{ result.rules_version }}
                </span>
              </div>
              <span class="pc-card__checked">
                Проверено {{ formatDate(result.checked_at, true) }}
                <template v-if="responseMs"> · {{ responseMs }} мс</template>
              </span>
            </div>

            <div class="pc-company__identity">
              <h2 class="pc-company__name">{{ companyNameView.short }}</h2>
              <p v-if="companyNameView.full" class="pc-company__full">{{ companyNameView.full }}</p>
              <p class="pc-identity__meta">
                <span>{{ result.identity.type === 'INDIVIDUAL' ? 'Индивидуальный предприниматель' : 'Юридическое лицо' }}</span>
                <span v-if="result.identity.opf">· {{ result.identity.opf }}</span>
                <span v-if="result.identity.region">· {{ result.identity.region }}</span>
              </p>
            </div>

            <dl class="pc-facts">
              <div
                v-for="fact in headerFacts"
                :key="fact.label"
                class="pc-facts__item"
                :class="{ 'pc-facts__item--wide': fact.label === 'Юридический адрес' || fact.label === 'Основной ОКВЭД' }"
              >
                <dt>{{ fact.label }}</dt>
                <dd>{{ fact.value }}</dd>
              </div>
            </dl>
            <p v-if="hasSectionMap() && !egrulData && isSectionLocked('egrul')" class="pc-company__locked-note">
              КПП, ОКПО, дата регистрации, юридический адрес, ОПФ, уставный капитал
              и дополнительные ОКВЭД доступны в PRO.
              <NuxtLink :to="upgradeUrl">Открыть в PRO</NuxtLink>
            </p>

            <div class="pc-summary-grid">
              <a
                v-for="card in headerSummary"
                :key="card.key"
                class="pc-summary-card"
                :class="[
                  `pc-summary-card--${card.tone || 'neutral'}`,
                  { 'pc-summary-card--locked': card.locked },
                ]"
                :href="`#${card.href}`"
                @click.prevent="scrollToSection(card.href)"
              >
                <span class="pc-summary-card__label">{{ card.label }}</span>
                <span class="pc-summary-card__value">{{ card.value }}</span>
                <span v-if="card.hint" class="pc-summary-card__hint">{{ card.hint }}</span>
              </a>
            </div>

            <ul class="pc-controls" aria-label="Проверки по источникам">
              <li
                v-for="item in headerControls"
                :key="item.key"
                class="pc-control"
                :class="`pc-control--${item.tone}`"
              >
                <span class="pc-control__label">{{ item.label }}</span>
                <span class="pc-control__value">{{ item.value }}</span>
              </li>
            </ul>

            <details v-if="!isDemo" class="pc-details pc-actions-details">
              <summary>Выгрузка, отчёт и мониторинг</summary>
              <div class="pc-actions" aria-label="Действия с карточкой">
              <div class="pc-actions__group">
                <span class="pc-actions__label">Выгрузка</span>
                <div class="pc-actions__buttons">
                  <button
                    v-for="fmt in EXPORT_FORMATS"
                    :key="`export-${fmt}`"
                    type="button"
                    class="pc-btn pc-btn--secondary pc-btn--sm"
                    :disabled="!!exportBusy"
                    @click="downloadPartyFile('export', fmt)"
                  >
                    {{ exportBusy === `export:${fmt}` ? 'Готовим…' : `Скачать ${fmt.toUpperCase()}` }}
                  </button>
                </div>
                <span class="pc-actions__label">Отчёт о должной осмотрительности</span>
                <div class="pc-actions__buttons">
                  <button
                    v-for="fmt in EXPORT_FORMATS"
                    :key="`report-${fmt}`"
                    type="button"
                    class="pc-btn pc-btn--secondary pc-btn--sm"
                    :disabled="!!exportBusy"
                    @click="downloadPartyFile('report', fmt)"
                  >
                    {{ exportBusy === `report:${fmt}` ? 'Готовим…' : `Отчёт ${fmt.toUpperCase()}` }}
                  </button>
                </div>
                <p v-if="exportError" class="pc-actions__error" role="alert">{{ exportError }}</p>
                <p v-else-if="exportSuccess" class="pc-actions__ok" role="status">{{ exportSuccess }}</p>
              </div>

              <div class="pc-actions__group pc-actions__group--monitor">
                <span class="pc-actions__label">Мониторинг</span>
                <div class="pc-actions__buttons">
                  <button
                    type="button"
                    class="pc-btn pc-btn--secondary pc-btn--sm"
                    :disabled="monitoringBusy || monitoringState === 'loading'"
                    @click="toggleMonitoring"
                  >
                    {{ monitoringBusy ? 'Сохраняем…' : monitoringIsSubscribed ? 'Отписаться от мониторинга' : 'Подписаться на мониторинг' }}
                  </button>
                  <NuxtLink to="/monitoring" class="pc-btn pc-btn--secondary pc-btn--sm">Все подписки</NuxtLink>
                </div>
                <p
                  v-if="monitoringMessage || monitoringState === 'subscribed' || monitoringState === 'loading'"
                  class="pc-actions__note"
                  :class="{
                    'pc-actions__note--error': monitoringState === 'error' || monitoringState === 'forbidden' || monitoringState === 'unauth',
                    'pc-actions__note--ok': monitoringState === 'subscribed' || monitoringState === 'unsubscribed',
                  }"
                  role="status"
                >
                  <template v-if="monitoringState === 'loading'">Проверяем подписку…</template>
                  <template v-else-if="monitoringState === 'subscribed' && !monitoringMessage">Подписан на мониторинг.</template>
                  <template v-else>{{ monitoringMessage }}</template>
                  <button v-if="monitoringState === 'unauth'" type="button" class="pc-link-btn" @click="openLogin">Войти</button>
                  <NuxtLink v-else-if="monitoringState === 'forbidden'" :to="upgradeUrl" class="pc-link-btn">Открыть PRO</NuxtLink>
                </p>
              </div>
              </div>
            </details>
          </header>

          <div class="pc-layout">
            <!-- Навигация по разделам: слева на desktop, чипы сверху на mobile -->
            <aside class="pc-sidebar" aria-label="Навигация по карточке">
              <p class="pc-nav__title">Разделы</p>
              <nav class="pc-nav" aria-label="Разделы карточки компании">
                <div class="pc-nav__inner" tabindex="0">
                  <a
                    v-for="item in navItems"
                    :key="item.id"
                    :href="`#${item.id}`"
                    class="pc-nav__link"
                    :class="{ 'pc-nav__link--active': activeSection === item.id }"
                    :aria-current="activeSection === item.id ? 'true' : undefined"
                    @click.prevent="scrollToSection(item.id)"
                  >
                    <span>{{ item.label }}</span>
                    <span v-if="item.count !== null && item.count !== undefined" class="pc-nav__count">{{ item.count }}</span>
                  </a>
                </div>
              </nav>
            </aside>

            <div class="pc-body">
            <!-- Общая информация -->
            <section id="pc-sec-overview" data-nav-section class="pc-block" aria-labelledby="pc-h-overview">
              <div class="pc-block__head">
                <h3 id="pc-h-overview" class="pc-block__title">Общая информация</h3>
              </div>
              <dl class="pc-kv-grid pc-kv-grid--3 pc-overview-grid">
                <div v-for="row in overviewRows" :key="row.label" class="pc-kv-grid__item">
                  <dt>{{ row.label }}</dt>
                  <dd>{{ row.value }}</dd>
                </div>
              </dl>
              <p v-if="result.status.active === null" class="pc-block__note">
                Статус ЕГРЮЛ недоступен в бесплатной проверке: наличие в МСП не означает, что организация действующая.
              </p>
            </section>

            <!-- Надёжность -->
            <section id="pc-sec-reliability" data-nav-section class="pc-block" aria-labelledby="pc-h-reliability">
              <div class="pc-block__head">
                <h3 id="pc-h-reliability" class="pc-block__title">Надёжность</h3>
                <span class="pc-badge" :class="`pc-badge--${riskConfig.tone}`">{{ riskConfig.label }}</span>
              </div>
              <div class="pc-risk" :class="`pc-risk--${riskConfig.tone}`">
                <p class="pc-risk__desc">{{ riskConfig.description }}</p>
                <ul v-if="result.risks.length" class="pc-risks">
                  <li v-for="risk in result.risks" :key="risk.code" class="pc-risk-item">
                    <div class="pc-risk-item__head">
                      <span class="pc-badge" :class="`pc-badge--${SEVERITY_CONFIG[risk.severity]?.tone ?? 'neutral'}`">
                        {{ SEVERITY_CONFIG[risk.severity]?.label ?? risk.severity }}
                      </span>
                      <span class="pc-risk-item__title">{{ riskTitle(risk) }}</span>
                      <span class="pc-risk-item__source">источник: {{ sourceLabel(risk.source) }}</span>
                    </div>
                    <p class="pc-risk-item__message">{{ risk.message }}</p>
                    <dl v-if="evidenceRows(risk.evidence).length" class="pc-evidence">
                      <div v-for="row in evidenceRows(risk.evidence)" :key="row.label" class="pc-evidence__row">
                        <dt>{{ row.label }}</dt>
                        <dd>{{ row.value }}</dd>
                      </div>
                    </dl>
                  </li>
                </ul>
                <p v-else class="pc-risk__empty">Рисков не обнаружено по доступным источникам.</p>
              </div>

              <div v-if="scoringView" class="pc-scoring">
                <div class="pc-scoring__head">
                  <h4 class="pc-scoring__title">Скоринг надёжности</h4>
                  <span class="pc-scoring__grade">{{ scoringView.grade || '—' }} · {{ scoringView.score }}/100</span>
                </div>
                <p v-if="scoringView.summary" class="pc-scoring__summary">{{ scoringView.summary }}</p>
                <details v-if="scoringView.factors.length" class="pc-details pc-scoring__details">
                  <summary>Факторы оценки ({{ scoringView.factors.length }})</summary>
                  <ul class="pc-scoring__factors">
                    <li v-for="(factor, idx) in scoringView.factors" :key="`${factor.code}-${idx}`" class="pc-scoring__factor">
                      <span class="pc-scoring__impact" :class="{ 'pc-negative': factor.impact < 0, 'pc-positive': factor.impact > 0 }">
                        {{ factor.impact > 0 ? `+${factor.impact}` : factor.impact }}
                      </span>
                      <span class="pc-scoring__factor-label">{{ factor.label }}</span>
                      <span v-if="factor.source" class="pc-scoring__source">{{ sourceLabel(factor.source) }}</span>
                    </li>
                  </ul>
                </details>
              </div>

              <div v-if="hasSectionMap() && checkFlagsView" class="pc-subblock">
                <h4 class="pc-subblock__title">Факторы ФНС</h4>
                <template v-if="checkFlagsView">
                  <p v-if="checkFlagsView.positiveText && !checkFlagsView.positiveRows.length" class="pc-block__note">
                    <strong>Позитив ФНС:</strong> {{ checkFlagsView.positiveText }}
                  </p>
                  <p v-if="checkFlagsView.negativeText && !checkFlagsView.negativeRows.length && !checkFlagsView.attentionRows.length" class="pc-block__note">
                    <strong>Негатив ФНС:</strong> {{ checkFlagsView.negativeText }}
                  </p>
                  <div class="pc-flags-grid">
                    <div class="pc-flags-col pc-flags-col--ok">
                      <h5 class="pc-flags-col__title">
                        Положительные
                        <span class="pc-count">{{ checkFlagsView.positiveRows.length }}</span>
                      </h5>
                      <ul v-if="checkFlagsView.positiveRows.length" class="pc-flags-list">
                        <li v-for="flag in checkFlagsView.positiveRows" :key="`${flag.code}-${flag.title}`" class="pc-flag">
                          <span class="pc-flag__title">{{ flag.title }}</span>
                          <span v-if="flag.value" class="pc-flag__value">{{ flag.value }}</span>
                        </li>
                      </ul>
                      <p v-else class="pc-empty">Нет</p>
                    </div>
                    <div class="pc-flags-col pc-flags-col--warn">
                      <h5 class="pc-flags-col__title">
                        Требуют внимания
                        <span class="pc-count">{{ checkFlagsView.attentionRows.length }}</span>
                      </h5>
                      <ul v-if="checkFlagsView.attentionRows.length" class="pc-flags-list">
                        <li v-for="flag in checkFlagsView.attentionRows" :key="`${flag.code}-${flag.title}`" class="pc-flag">
                          <span class="pc-flag__title">{{ flag.title }}</span>
                          <span v-if="flag.value" class="pc-flag__value">{{ flag.value }}</span>
                        </li>
                      </ul>
                      <p v-else class="pc-empty">Нет</p>
                    </div>
                    <div class="pc-flags-col pc-flags-col--bad">
                      <h5 class="pc-flags-col__title">
                        Негативные
                        <span class="pc-count">{{ checkFlagsView.negativeRows.length }}</span>
                      </h5>
                      <ul v-if="checkFlagsView.negativeRows.length" class="pc-flags-list">
                        <li v-for="flag in checkFlagsView.negativeRows" :key="`${flag.code}-${flag.title}`" class="pc-flag">
                          <span class="pc-flag__title">{{ flag.title }}</span>
                          <span v-if="flag.value" class="pc-flag__value">{{ flag.value }}</span>
                        </li>
                      </ul>
                      <p v-else class="pc-empty">Нет</p>
                    </div>
                  </div>
                  <details v-if="checkFlagsView.support.length" class="pc-details pc-support">
                    <summary>Поддержка МСП ({{ checkFlagsView.support.length }})</summary>
                    <ul class="pc-list">
                      <li v-for="(item, idx) in visibleItems('msp-support', checkFlagsView.support, 4)" :key="idx">{{ objectSummary(item) }}</li>
                    </ul>
                    <button
                      v-if="checkFlagsView.support.length > 4"
                      type="button"
                      class="pc-link-btn pc-more-btn"
                      @click="toggleExpanded('msp-support')"
                    >
                      {{ isExpanded('msp-support') ? 'Свернуть' : `Показать ещё (${hiddenCount('msp-support', checkFlagsView.support.length, 4)})` }}
                    </button>
                  </details>
                </template>
              </div>
            </section>

            <!-- Реквизиты -->
            <section
              v-if="hasSectionMap() && egrulView"
              id="pc-sec-requisites"
              data-nav-section
              class="pc-block pc-block--half"
              aria-labelledby="pc-h-requisites"
            >
              <div class="pc-block__head">
                <h3 id="pc-h-requisites" class="pc-block__title">Реквизиты</h3>
              </div>
              <dl class="pc-kv-grid">
                <div v-for="row in egrulView.requisitesRows" :key="row.label" class="pc-kv-grid__item">
                  <dt>{{ row.label }}</dt>
                  <dd>{{ row.value }}</dd>
                </div>
              </dl>
            </section>

            <!-- Сведения о регистрации -->
            <section
              v-if="hasSectionMap() && egrulView"
              id="pc-sec-registration"
              data-nav-section
              class="pc-block pc-block--half"
              aria-labelledby="pc-h-registration"
            >
              <div class="pc-block__head">
                <h3 id="pc-h-registration" class="pc-block__title">Сведения о регистрации</h3>
              </div>
              <template v-if="egrulView">
                <dl class="pc-kv-grid">
                  <div v-for="row in egrulView.registrationRows" :key="row.label" class="pc-kv-grid__item">
                    <dt>{{ row.label }}</dt>
                    <dd>{{ row.value }}</dd>
                  </div>
                </dl>
                <details v-if="egrulView.addressDetails" class="pc-details pc-address-details">
                  <summary>Детали адреса</summary>
                  <p>{{ egrulView.addressDetails }}</p>
                </details>
                <div v-if="egrulView.branches.length || egrulView.representatives.length" class="pc-sublists">
                  <div v-if="egrulView.branches.length">
                    <h4 class="pc-subblock__title">Филиалы ({{ egrulView.branches.length }})</h4>
                    <ul class="pc-list">
                      <li v-for="(item, idx) in egrulView.branches" :key="`branch-${idx}`">{{ objectSummary(item) }}</li>
                    </ul>
                  </div>
                  <div v-if="egrulView.representatives.length">
                    <h4 class="pc-subblock__title">Представительства ({{ egrulView.representatives.length }})</h4>
                    <ul class="pc-list">
                      <li v-for="(item, idx) in egrulView.representatives" :key="`rep-${idx}`">{{ objectSummary(item) }}</li>
                    </ul>
                  </div>
                </div>
                <div v-if="egrulView.predecessors.length || egrulView.successors.length" class="pc-sublists">
                  <div v-if="egrulView.predecessors.length">
                    <h4 class="pc-subblock__title">Правопредшественники ({{ egrulView.predecessors.length }})</h4>
                    <ul class="pc-list">
                      <li v-for="(item, idx) in egrulView.predecessors" :key="`pred-${idx}`">{{ objectSummary(item) }}</li>
                    </ul>
                  </div>
                  <div v-if="egrulView.successors.length">
                    <h4 class="pc-subblock__title">Правопреемники ({{ egrulView.successors.length }})</h4>
                    <ul class="pc-list">
                      <li v-for="(item, idx) in egrulView.successors" :key="`succ-${idx}`">{{ objectSummary(item) }}</li>
                    </ul>
                  </div>
                </div>
              </template>
            </section>

            <!-- Коды статистики -->
            <section
              v-if="hasSectionMap() && egrulView && egrulView.rosstatRows.length"
              id="pc-sec-rosstat"
              data-nav-section
              class="pc-block pc-block--half"
              aria-labelledby="pc-h-rosstat"
            >
              <div class="pc-block__head">
                <h3 id="pc-h-rosstat" class="pc-block__title">Коды статистики</h3>
              </div>
              <dl class="pc-kv-grid pc-kv-grid--3">
                <div v-for="row in egrulView.rosstatRows" :key="row.label" class="pc-kv-grid__item">
                  <dt>{{ row.label }}</dt>
                  <dd class="pc-mono">{{ row.value }}</dd>
                </div>
              </dl>
            </section>

            <!-- Контакты -->
            <section
              v-if="hasSectionMap() && contactsView"
              id="pc-sec-contacts"
              data-nav-section
              class="pc-block pc-block--half"
              aria-labelledby="pc-h-contacts"
            >
              <div class="pc-block__head">
                <h3 id="pc-h-contacts" class="pc-block__title">Контакты</h3>
              </div>
              <template v-if="contactsView">
                <dl class="pc-info">
                  <div v-if="contactsView.address" class="pc-info__row">
                    <dt>Юридический адрес</dt>
                    <dd>
                      {{ contactsView.address }}
                      <details v-if="contactsView.addressDetails" class="pc-details pc-address-details">
                        <summary>Детали адреса</summary>
                        <p>{{ contactsView.addressDetails }}</p>
                      </details>
                    </dd>
                  </div>
                  <div v-if="contactsView.phones.length" class="pc-info__row">
                    <dt>Телефоны</dt>
                    <dd>
                      <ul class="pc-link-list">
                        <li v-for="phone in visibleItems('contacts-phones', contactsView.phones, 5)" :key="phone">
                          <a :href="telHref(phone)">{{ phone }}</a>
                        </li>
                      </ul>
                      <button
                        v-if="contactsView.phones.length > 5"
                        type="button"
                        class="pc-link-btn pc-more-btn"
                        @click="toggleExpanded('contacts-phones')"
                      >
                        {{ isExpanded('contacts-phones') ? 'Свернуть' : `Показать ещё (${hiddenCount('contacts-phones', contactsView.phones.length, 5)})` }}
                      </button>
                    </dd>
                  </div>
                  <div v-if="contactsView.emails.length" class="pc-info__row">
                    <dt>Email</dt>
                    <dd>
                      <ul class="pc-link-list">
                        <li v-for="email in contactsView.emails" :key="email">
                          <a :href="`mailto:${email}`">{{ email }}</a>
                        </li>
                      </ul>
                    </dd>
                  </div>
                  <div v-if="contactsView.sites.length" class="pc-info__row">
                    <dt>Сайты</dt>
                    <dd>
                      <ul class="pc-link-list">
                        <li v-for="site in contactsView.sites" :key="site">
                          <a :href="siteHref(site)" target="_blank" rel="noopener noreferrer">{{ site }}</a>
                        </li>
                      </ul>
                    </dd>
                  </div>
                </dl>
                <p v-if="contactsView.updatedAt" class="pc-block__note">
                  Обновлено {{ formatDate(contactsView.updatedAt) }}
                </p>
                <PartyNoDataNote
                  v-if="!contactsView.total && !contactsView.address"
                  text="Контакты не найдены"
                  reason="в доступных источниках нет телефонов, email и сайтов"
                />
              </template>
            </section>

            <!-- Виды деятельности -->
            <section v-if="okvedView.total" id="pc-sec-okved" data-nav-section class="pc-block pc-block--half" aria-labelledby="pc-h-okved">
              <div class="pc-block__head">
                <h3 id="pc-h-okved" class="pc-block__title">Виды деятельности</h3>
                <span v-if="okvedView.total" class="pc-count">{{ okvedView.total }}</span>
              </div>
              <div class="pc-table-wrap" tabindex="0">
                <table class="pc-data-table">
                  <thead>
                    <tr>
                      <th scope="col">Код</th>
                      <th scope="col">Наименование</th>
                      <th scope="col">Тип</th>
                      <th scope="col">Дата</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-if="okvedView.mainCode || okvedView.mainText">
                      <td class="pc-mono">{{ okvedView.mainCode || '—' }}</td>
                      <td>{{ okvedView.mainText || '—' }}</td>
                      <td><span class="pc-badge pc-badge--ok">основной</span></td>
                      <td>{{ okvedView.mainDate || '—' }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <details v-if="okvedView.additional.length" class="pc-details">
                <summary>Дополнительные виды деятельности ({{ okvedView.additional.length }})</summary>
                <div class="pc-table-wrap" tabindex="0">
                  <table class="pc-data-table">
                    <thead>
                      <tr>
                        <th scope="col">Код</th>
                        <th scope="col">Наименование</th>
                        <th scope="col">Дата</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="item in visibleItems('okved', okvedView.additional, 5)" :key="item.code">
                        <td class="pc-mono">{{ item.code }}</td>
                        <td>{{ item.text }}</td>
                        <td>{{ item.date || '—' }}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <button
                  v-if="okvedView.additional.length > 5"
                  type="button"
                  class="pc-link-btn pc-more-btn"
                  @click="toggleExpanded('okved')"
                >
                  {{ isExpanded('okved') ? 'Свернуть' : `Показать ещё (${hiddenCount('okved', okvedView.additional.length, 5)})` }}
                </button>
              </details>
            </section>

            <!-- Финансовая отчётность -->
            <section v-if="financeTable.rows.length" id="pc-sec-finance" data-nav-section class="pc-block" aria-labelledby="pc-h-finance">
              <div class="pc-block__head">
                <h3 id="pc-h-finance" class="pc-block__title">Финансовая отчётность</h3>
              </div>
              <div class="pc-table-wrap" tabindex="0">
                <table class="pc-data-table">
                  <thead>
                    <tr>
                      <th scope="col">Год</th>
                      <th scope="col">Выручка</th>
                      <th scope="col">Расходы</th>
                      <th scope="col">Прибыль</th>
                      <th scope="col">Активы</th>
                      <th scope="col">Капитал</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="row in visibleItems('finance', financeTable.rows, 5)" :key="row.year">
                      <th scope="row">{{ row.year }}</th>
                      <td>{{ row.revenue }}</td>
                      <td>{{ row.expense }}</td>
                      <td :class="{ 'pc-negative': row.profitNegative }">{{ row.profit }}</td>
                      <td>{{ row.assets }}</td>
                      <td>{{ row.capital }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <button
                v-if="financeTable.rows.length > 5"
                type="button"
                class="pc-link-btn pc-more-btn"
                @click="toggleExpanded('finance')"
              >
                {{ isExpanded('finance') ? 'Свернуть' : `Показать ещё (${hiddenCount('finance', financeTable.rows.length, 5)})` }}
              </button>
              <p class="pc-block__note">
                <template v-if="financeTable.noteSource">Источник: {{ financeTable.noteSource }}.</template>
                <template v-if="financeTable.updatedAt"> Обновлено {{ formatDate(financeTable.updatedAt) }}.</template>
              </p>
            </section>

            <!-- Налоги и сборы -->
            <section v-if="taxesView || debtView" id="pc-sec-taxes" data-nav-section class="pc-block pc-block--half" aria-labelledby="pc-h-taxes">
              <div class="pc-block__head">
                <h3 id="pc-h-taxes" class="pc-block__title">Налоги и сборы</h3>
              </div>
              <template v-if="taxesView || debtView">
                <div class="pc-two-col">
                  <div v-if="taxesView">
                    <dl class="pc-info">
                      <div class="pc-info__row">
                        <dt>Год</dt>
                        <dd>{{ taxesView.year ?? '—' }}</dd>
                      </div>
                      <div class="pc-info__row">
                        <dt>Уплачено всего</dt>
                        <dd>{{ taxesView.total !== null ? formatSummaryMoney(taxesView.total) : '—' }}</dd>
                      </div>
                      <div v-for="row in taxesView.rows" :key="row.key" class="pc-info__row">
                        <dt>{{ row.label }}</dt>
                        <dd>{{ formatSummaryMoney(row.value) }}</dd>
                      </div>
                      <div v-if="taxesView.modes.length" class="pc-info__row">
                        <dt>Режим</dt>
                        <dd>{{ taxesView.modes.join(', ') }}</dd>
                      </div>
                    </dl>
                    <p v-if="taxesView.source" class="pc-block__note">Источник: {{ taxesView.source }}</p>
                  </div>
                  <div v-if="debtView">
                    <h4 class="pc-subblock__title">Налоговый долг</h4>
                    <p class="pc-big-number" :class="{ 'pc-negative': debtView.hasDebt }">
                      {{ debtView.total !== null ? formatSummaryMoney(debtView.total) : '—' }}
                    </p>
                    <dl class="pc-info">
                      <div v-for="row in debtView.rows" :key="row.label" class="pc-info__row">
                        <dt>{{ row.label }}</dt>
                        <dd>{{ formatSummaryMoney(row.value) }}</dd>
                      </div>
                      <div class="pc-info__row">
                        <dt>На дату</dt>
                        <dd>{{ formatDate(debtView.asOf) }}</dd>
                      </div>
                    </dl>
                    <p v-if="debtView.source" class="pc-block__note">Источник: {{ debtView.source }}</p>
                  </div>
                </div>
                <p class="pc-block__note">Отсутствие записи в реестре должников не означает отсутствие долга.</p>
              </template>
            </section>

            <!-- Сотрудники -->
            <section v-if="headcountView" id="pc-sec-headcount" data-nav-section class="pc-block pc-block--half" aria-labelledby="pc-h-headcount">
              <div class="pc-block__head">
                <h3 id="pc-h-headcount" class="pc-block__title">Сотрудники</h3>
              </div>
              <template v-if="headcountView">
                <p class="pc-big-number">{{ formatNumber(headcountView.count) }}<span>чел.</span></p>
                <dl class="pc-info">
                  <div v-if="headcountView.year" class="pc-info__row">
                    <dt>Год</dt>
                    <dd>{{ headcountView.year }}</dd>
                  </div>
                  <div v-if="headcountView.source" class="pc-info__row">
                    <dt>Источник</dt>
                    <dd>{{ headcountView.source }}</dd>
                  </div>
                </dl>
                <p class="pc-block__note">Среднесписочная численность за {{ headcountView.year || 'последний доступный год' }} год.</p>
              </template>
            </section>

            <!-- МСП -->
            <section v-if="mspView" id="pc-sec-msp" data-nav-section class="pc-block pc-block--half" aria-labelledby="pc-h-msp">
              <div class="pc-block__head">
                <h3 id="pc-h-msp" class="pc-block__title">МСП</h3>
              </div>
              <template v-if="mspView">
                <dl class="pc-info">
                  <div class="pc-info__row">
                    <dt>Категория</dt>
                    <dd>{{ categoryLabel(mspView.category) }}</dd>
                  </div>
                  <div v-if="mspView.includedDate" class="pc-info__row">
                    <dt>Включено в реестр</dt>
                    <dd>{{ formatDate(mspView.includedDate) }}</dd>
                  </div>
                  <div v-if="mspView.renew !== null && mspView.renew !== undefined" class="pc-info__row">
                    <dt>Обновление</dt>
                    <dd>{{ mspView.renew ? 'есть' : 'нет' }}</dd>
                  </div>
                  <div v-if="mspView.source" class="pc-info__row">
                    <dt>Источник</dt>
                    <dd>{{ mspView.source }}</dd>
                  </div>
                </dl>
              </template>
            </section>

            <!-- Руководитель -->
            <section
              v-if="hasSectionMap() && managerView"
              id="pc-sec-manager"
              data-nav-section
              class="pc-block pc-block--half"
              aria-labelledby="pc-h-manager"
            >
              <div class="pc-block__head">
                <h3 id="pc-h-manager" class="pc-block__title">Руководитель</h3>
              </div>
              <template v-if="managerView">
                <div class="pc-person-card">
                  <p class="pc-person-card__name">{{ managerView.name }}</p>
                  <p v-if="managerView.role" class="pc-person-card__role">{{ managerView.role }}</p>
                  <dl class="pc-info">
                    <div v-if="managerView.innfl" class="pc-info__row">
                      <dt>ИНН</dt>
                      <dd>{{ managerView.innfl }}</dd>
                    </div>
                    <div v-if="managerView.date" class="pc-info__row">
                      <dt>Дата записи</dt>
                      <dd>{{ managerView.date }}</dd>
                    </div>
                  </dl>
                </div>
              </template>
            </section>

            <!-- Учредители -->
            <section
              v-if="hasSectionMap() && foundersView.length"
              id="pc-sec-founders"
              data-nav-section
              class="pc-block"
              aria-labelledby="pc-h-founders"
            >
              <div class="pc-block__head">
                <h3 id="pc-h-founders" class="pc-block__title">Учредители</h3>
                <span v-if="foundersView.length" class="pc-count">{{ foundersView.length }}</span>
              </div>
              <template v-if="foundersView.length">
                <div class="pc-table-wrap" tabindex="0">
                  <table class="pc-data-table">
                    <thead>
                      <tr>
                        <th scope="col">Учредитель</th>
                        <th scope="col">ИНН</th>
                        <th scope="col">Тип</th>
                        <th scope="col">Доля</th>
                        <th scope="col">Сумма</th>
                        <th scope="col">Дата</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="item in foundersView" :key="item.id">
                        <th scope="row">{{ item.name }}</th>
                        <td class="pc-mono">{{ item.innfl || '—' }}</td>
                        <td>{{ founderTypeLabel(item.type) }}</td>
                        <td>{{ item.share || '—' }}</td>
                        <td>{{ item.amount || '—' }}</td>
                        <td>{{ item.date || '—' }}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </template>
            </section>

            <!-- Связи -->
            <section
              v-if="hasSectionMap() && graphSectionVisible"
              id="pc-sec-graph"
              data-nav-section
              class="pc-block"
              aria-labelledby="pc-h-graph"
            >
              <div class="pc-block__head">
                <h3 id="pc-h-graph" class="pc-block__title">Связи</h3>
                <span v-if="graphAvailable && graphApi" class="pc-count">{{ graphAllEdges.length }}</span>
                <span v-else-if="graphView?.total" class="pc-count">{{ graphView.total }}</span>
              </div>

              <template v-if="!graphShowPaywall">
                <div v-if="graphState === 'loading'" class="pc-graph-status" role="status">
                  <span class="pc-spinner" aria-hidden="true"></span>
                  Загружаем граф связей…
                </div>

                <div v-else-if="graphAvailable && graphApi" class="pc-graph">
                  <div class="pc-graph__toolbar">
                    <label class="pc-graph__depth" for="pc-graph-depth">
                      <span>Глубина графа</span>
                      <select
                        id="pc-graph-depth"
                        v-model.number="graphDepth"
                        class="pc-select"
                        @change="fetchGraph(graphDepth)"
                      >
                        <option v-for="d in [1, 2, 3, 4]" :key="d" :value="d">{{ d }} {{ d === 1 ? 'шаг' : d < 5 ? 'шага' : 'шагов' }}</option>
                      </select>
                    </label>
                    <details class="pc-details pc-graph__types-details">
                      <summary>Типы связей</summary>
                      <fieldset class="pc-graph__types">
                        <legend class="visually-hidden">Типы связей</legend>
                        <label v-for="type in GRAPH_EDGE_TYPES" :key="type" class="pc-graph__type">
                          <input v-model="graphTypes" type="checkbox" :value="type" />
                          <span>{{ GRAPH_EDGE_LABELS[type] }}</span>
                        </label>
                      </fieldset>
                    </details>
                  </div>

                  <p v-if="graphApi.truncated" class="pc-graph__notice" role="status">
                    Граф показан частично: достигнут лимит узлов или глубины. Увеличьте фильтр или уменьшите глубину.
                  </p>
                  <p v-if="graphApi.error" class="pc-graph__notice pc-graph__notice--warn" role="status">
                    Сервер вернул предупреждение: {{ graphApi.error }}
                  </p>
                  <p v-if="graphAllNodes.length > GRAPH_NODE_LIMIT" class="pc-graph__notice" role="status">
                    На схеме показаны первые {{ GRAPH_NODE_LIMIT }} из {{ graphAllNodes.length }} узлов — полный список связей ниже.
                  </p>

                  <div class="pc-graph__meta">
                    <span>Узлов: {{ graphAllNodes.length }}</span>
                    <span>Связей: {{ graphFilteredEdges.length }} из {{ graphAllEdges.length }}</span>
                    <span v-if="graphApi.graphRulesVersion">Правила графа: {{ graphApi.graphRulesVersion }}</span>
                    <span v-if="graphApi.source">Источник: {{ graphApi.source }}</span>
                  </div>

                  <PartyNoDataNote
                    v-if="!graphAllNodes.length && !graphAllEdges.length"
                    text="Граф связей пуст"
                    reason="в источнике нет связей для этой организации"
                  />

                  <template v-else>
                    <div class="pc-graph__canvas-wrap" tabindex="0" role="group" aria-label="Область визуализации графа связей">
                      <svg
                        class="pc-graph__svg"
                        :viewBox="`0 0 ${GRAPH_VIEW_W} ${GRAPH_VIEW_H}`"
                        role="img"
                        :aria-label="`Визуализация графа связей: ${graphVisibleNodes.length} узлов, ${graphFilteredEdges.length} связей`"
                      >
                        <defs>
                          <marker id="pc-graph-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                            <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
                          </marker>
                        </defs>

                        <g
                          v-for="item in graphLayout.edges"
                          :key="`edge-${item.key}`"
                          class="pc-graph__edge"
                          :class="{
                            'pc-graph__edge--selected': selectedGraphEdgeKey === item.key,
                            'pc-graph__edge--muted': !!selectedGraphEdgeKey && selectedGraphEdgeKey !== item.key,
                          }"
                          @click="selectGraphEdge(item.edge)"
                        >
                          <title>{{ graphEdgeFullLabel(item.edge.type) }} · {{ item.edge.source || '—' }} · уверенность {{ confidenceLabel(item.edge.confidence) }}</title>
                          <line
                            class="pc-graph__edge-line"
                            :x1="item.x1"
                            :y1="item.y1"
                            :x2="item.x2"
                            :y2="item.y2"
                            marker-end="url(#pc-graph-arrow)"
                          />
                          <line
                            class="pc-graph__edge-hit"
                            :x1="item.x1"
                            :y1="item.y1"
                            :x2="item.x2"
                            :y2="item.y2"
                          />
                          <text
                            v-if="graphShowEdgeLabels"
                            class="pc-graph__edge-label"
                            :x="item.mx"
                            :y="item.my - 6"
                            text-anchor="middle"
                          >{{ item.label }}</text>
                        </g>

                        <g
                          v-for="item in graphLayout.nodes"
                          :key="`node-${item.key}`"
                          class="pc-graph__node"
                          :class="[
                            `pc-graph__node--${item.type}`,
                            {
                              'pc-graph__node--selected': selectedGraphNodeId === item.key,
                              'pc-graph__node--muted': !!selectedGraphNodeId && selectedGraphNodeId !== item.key,
                            },
                          ]"
                          :transform="`translate(${item.x}, ${item.y})`"
                          @click="selectGraphNode(item.node)"
                        >
                          <title>{{ item.label }} — {{ graphNodeTypeLabel(item.type) }}</title>
                          <circle r="22" />
                          <text class="pc-graph__node-abbr" text-anchor="middle" y="4">{{ GRAPH_NODE_SHORT[item.type] || 'У' }}</text>
                          <text class="pc-graph__node-label" text-anchor="middle" y="38">{{ truncateText(item.label, 22) }}</text>
                        </g>
                      </svg>
                    </div>

                    <details class="pc-details">
                      <summary>Узлы графа ({{ graphLayout.nodes.length }})</summary>
                      <ul class="pc-graph__node-list" aria-label="Узлы графа">
                        <li v-for="item in visibleItems('graph-nodes', graphLayout.nodes, 8)" :key="`node-btn-${item.key}`">
                          <button
                            type="button"
                            class="pc-link-btn"
                            :class="{ 'pc-graph__node-btn--active': selectedGraphNodeId === item.key }"
                            @click="selectGraphNode(item.node)"
                          >{{ item.label }} <span class="pc-graph__node-btn-type">— {{ graphNodeTypeLabel(item.type) }}</span></button>
                        </li>
                      </ul>
                      <button
                        v-if="graphLayout.nodes.length > 8"
                        type="button"
                        class="pc-link-btn pc-more-btn"
                        @click="toggleExpanded('graph-nodes')"
                      >
                        {{ isExpanded('graph-nodes') ? 'Свернуть' : `Показать ещё (${hiddenCount('graph-nodes', graphLayout.nodes.length, 8)})` }}
                      </button>
                    </details>

                    <div v-if="selectedGraphNode || selectedGraphEdge" class="pc-graph__details" aria-live="polite">
                      <div class="pc-graph__details-head">
                        <h4>
                          {{ selectedGraphNode ? `Узел: ${graphNodeLabel(selectedGraphNode)}` : `Связь: ${graphEdgeFullLabel(selectedGraphEdge?.type)}` }}
                        </h4>
                        <button type="button" class="pc-link-btn" @click="clearGraphSelection">Закрыть</button>
                      </div>
                      <dl v-if="selectedGraphNode" class="pc-graph__dl">
                        <div><dt>Тип</dt><dd>{{ graphNodeTypeLabel(selectedGraphNode.type) }}</dd></div>
                        <div><dt>ID</dt><dd>{{ selectedGraphNode.id }}</dd></div>
                        <div v-if="selectedGraphNode.inn"><dt>ИНН</dt><dd>{{ selectedGraphNode.inn }}</dd></div>
                        <div v-if="selectedGraphNode.ogrn"><dt>ОГРН</dt><dd>{{ selectedGraphNode.ogrn }}</dd></div>
                        <div v-if="selectedGraphNode.innfl"><dt>ИННФЛ</dt><dd>{{ selectedGraphNode.innfl }}</dd></div>
                        <div v-if="selectedGraphNode.region"><dt>Регион</dt><dd>{{ selectedGraphNode.region }}</dd></div>
                        <div v-if="selectedGraphNode.address"><dt>Адрес</dt><dd>{{ selectedGraphNode.address }}</dd></div>
                        <div v-if="selectedGraphNode.manualReview"><dt>Ручная проверка</dt><dd>{{ selectedGraphNode.manualReviewReason || 'требуется подтверждение' }}</dd></div>
                      </dl>
                      <dl v-else-if="selectedGraphEdge" class="pc-graph__dl">
                        <div><dt>Тип</dt><dd>{{ graphEdgeFullLabel(selectedGraphEdge.type) }}</dd></div>
                        <div><dt>Откуда</dt><dd>{{ graphNodeLabel(graphAllNodes.find(n => n.id === selectedGraphEdge.from) || { id: selectedGraphEdge.from || '—' }) }}</dd></div>
                        <div><dt>Куда</dt><dd>{{ graphNodeLabel(graphAllNodes.find(n => n.id === selectedGraphEdge.to) || { id: selectedGraphEdge.to || '—' }) }}</dd></div>
                        <div><dt>Источник</dt><dd>{{ selectedGraphEdge.source || '—' }}</dd></div>
                        <div><dt>Уверенность</dt><dd>{{ confidenceLabel(selectedGraphEdge.confidence) }}{{ typeof selectedGraphEdge.confidence === 'number' ? ` (${selectedGraphEdge.confidence.toFixed(2)})` : '' }}</dd></div>
                        <div><dt>Evidence</dt><dd>{{ graphEvidenceText(selectedGraphEdge.evidence) }}</dd></div>
                        <div v-if="selectedGraphEdge.validFrom"><dt>Действует с</dt><dd>{{ formatDate(selectedGraphEdge.validFrom) }}</dd></div>
                        <div v-if="selectedGraphEdge.validTo"><dt>Действует по</dt><dd>{{ formatDate(selectedGraphEdge.validTo) }}</dd></div>
                        <div v-if="selectedGraphEdge.manualReview"><dt>Ручная проверка</dt><dd>{{ selectedGraphEdge.manualReviewReason || 'требуется подтверждение' }}</dd></div>
                      </dl>
                    </div>

                    <details v-if="graphFilteredEdges.length" class="pc-details pc-graph__table-details">
                      <summary>Таблица связей ({{ graphFilteredEdges.length }})</summary>
                      <div class="pc-table-wrap" tabindex="0">
                      <table class="pc-data-table">
                        <thead>
                          <tr>
                            <th scope="col">Тип связи</th>
                            <th scope="col">Откуда</th>
                            <th scope="col">Куда</th>
                            <th scope="col">Источник</th>
                            <th scope="col">Уверенность</th>
                            <th scope="col">Evidence</th>
                            <th scope="col">С даты</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr
                            v-for="item in visibleItems('graph-edges', graphFilteredEdges, 5)"
                            :key="`row-${graphEdgeKey(item)}`"
                            :class="{ 'pc-graph__row--selected': selectedGraphEdgeKey === graphEdgeKey(item) }"
                          >
                            <td>
                              <button type="button" class="pc-link-btn" @click="selectGraphEdge(item)">
                                {{ graphEdgeLabel(item.type) }}
                              </button>
                            </td>
                            <td>{{ graphNodeLabel(graphAllNodes.find(n => n.id === item.from) || { id: item.from || '—' }) }}</td>
                            <td>{{ graphNodeLabel(graphAllNodes.find(n => n.id === item.to) || { id: item.to || '—' }) }}</td>
                            <td>{{ item.source || '—' }}</td>
                            <td>{{ confidenceLabel(item.confidence) }}</td>
                            <td>{{ truncateText(graphEvidenceText(item.evidence), 80) }}</td>
                            <td>{{ item.validFrom ? formatDate(item.validFrom) : '—' }}</td>
                          </tr>
                        </tbody>
                      </table>
                      </div>
                      <button
                        v-if="graphFilteredEdges.length > 5"
                        type="button"
                        class="pc-link-btn pc-more-btn"
                        @click="toggleExpanded('graph-edges')"
                      >
                        {{ isExpanded('graph-edges') ? 'Свернуть' : `Показать ещё (${hiddenCount('graph-edges', graphFilteredEdges.length, 5)})` }}
                      </button>
                    </details>
                    <PartyNoDataNote v-if="!graphFilteredEdges.length && graphAllEdges.length" text="Нет связей выбранных типов" reason="измените фильтр типов связей" />

                    <div v-if="graphRisks.length" class="pc-graph__section">
                      <h4 class="pc-graph__subtitle">Графовые риски ({{ graphRisks.length }})</h4>
                      <div class="pc-table-wrap" tabindex="0">
                        <table class="pc-data-table">
                          <thead>
                            <tr>
                              <th scope="col">Код</th>
                              <th scope="col">Риск</th>
                              <th scope="col">Severity</th>
                              <th scope="col">Источник</th>
                              <th scope="col">Evidence</th>
                            </tr>
                          </thead>
                          <tbody>
                            <tr v-for="(risk, idx) in graphRisks" :key="`risk-${risk.code || idx}`">
                              <th scope="row">{{ risk.code || '—' }}</th>
                              <td>{{ risk.message || '—' }}</td>
                              <td>
                                <span
                                  class="pc-badge"
                                  :class="`pc-badge--${String(risk.severity || '').toUpperCase() === 'HIGH' ? 'bad' : String(risk.severity || '').toUpperCase() === 'MEDIUM' ? 'warn' : String(risk.severity || '').toUpperCase() === 'LOW' ? 'ok' : 'neutral'}`"
                                >{{ risk.severity || '—' }}</span>
                              </td>
                              <td>{{ risk.source || '—' }}</td>
                              <td>{{ truncateText(graphEvidenceText(risk.evidence), 100) }}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <details v-if="graphHoldings.length" class="pc-details pc-graph__section">
                      <summary>Холдинги и метагруппы ({{ graphHoldings.length }})</summary>
                      <ul class="pc-graph__groups">
                        <li v-for="(group, idx) in graphHoldings" :key="`group-${group.id || idx}`">
                          <strong>{{ group.label || group.id || 'Группа' }}</strong>
                          <span v-if="group.type" class="pc-badge pc-badge--muted">{{ group.type === 'holding' ? 'холдинг' : group.type === 'affiliated_group' ? 'аффилированная группа' : group.type }}</span>
                          <span v-if="typeof group.confidence === 'number'" class="pc-graph__group-conf">уверенность {{ confidenceLabel(group.confidence) }}</span>
                          <span v-if="group.inns?.length" class="pc-graph__group-list">ИНН: {{ group.inns.join(', ') }}</span>
                          <span v-else-if="group.companies?.length" class="pc-graph__group-list">{{ group.companies.join('; ') }}</span>
                        </li>
                      </ul>
                    </details>

                    <div v-if="graphManualReview.length" class="pc-graph__section">
                      <h4 class="pc-graph__subtitle">Ручная проверка ({{ graphManualReview.length }})</h4>
                      <ul class="pc-graph__manual">
                        <li v-for="(item, idx) in graphManualReview" :key="`mr-${item.id || idx}`">
                          <span class="pc-badge pc-badge--warn">{{ item.kind === 'edge' ? 'связь' : 'узел' }}</span>
                          <span>{{ item.reason || 'спорная склейка' }}</span>
                          <span v-if="item.source" class="pc-graph__group-conf">источник: {{ item.source }}</span>
                          <span v-if="typeof item.confidence === 'number'" class="pc-graph__group-conf">уверенность {{ confidenceLabel(item.confidence) }}</span>
                          <code v-if="item.id" class="pc-graph__code">{{ item.id }}</code>
                        </li>
                      </ul>
                    </div>
                  </template>
                </div>

                <template v-if="!graphAvailable">
                  <div v-if="graphState === 'unavailable' || graphState === 'error'" class="pc-graph-status pc-graph-status--warn" role="status">
                    <template v-if="graphState === 'error'">{{ graphError || 'Не удалось загрузить граф связей.' }}</template>
                    <template v-else>Граф связей недоступен{{ graphError ? ` (${graphError})` : '' }} — показаны данные из карточки.</template>
                  </div>
                  <template v-if="graphView">
                    <dl class="pc-info">
                      <div v-if="graphView.manager" class="pc-info__row">
                        <dt>Руководитель</dt>
                        <dd>{{ graphView.manager }}</dd>
                      </div>
                      <div v-if="graphView.founders.length" class="pc-info__row">
                        <dt>Учредители ({{ graphView.founders.length }})</dt>
                        <dd>
                          <ul class="pc-list">
                            <li v-for="(item, idx) in graphView.founders" :key="`gf-${idx}`">{{ personLabel(item) }}</li>
                          </ul>
                        </dd>
                      </div>
                      <div v-if="graphView.predecessors.length" class="pc-info__row">
                        <dt>Правопредшественники ({{ graphView.predecessors.length }})</dt>
                        <dd>
                          <ul class="pc-list">
                            <li v-for="(item, idx) in graphView.predecessors" :key="`gp-${idx}`">{{ objectSummary(item) }}</li>
                          </ul>
                        </dd>
                      </div>
                      <div v-if="graphView.successors.length" class="pc-info__row">
                        <dt>Правопреемники ({{ graphView.successors.length }})</dt>
                        <dd>
                          <ul class="pc-list">
                            <li v-for="(item, idx) in graphView.successors" :key="`gs-${idx}`">{{ objectSummary(item) }}</li>
                          </ul>
                        </dd>
                      </div>
                    </dl>
                    <p v-if="graphView.updatedAt" class="pc-block__note">
                      Обновлено {{ formatDate(graphView.updatedAt) }}
                    </p>
                    <PartyNoDataNote v-if="!graphView.total" text="Связи не найдены" />
                  </template>
                  <PartyNoDataNote
                    v-else-if="graphState !== 'loading' && graphState !== 'unavailable' && graphState !== 'error'"
                    :reason="sectionReason('graph')"
                  />
                </template>
              </template>
            </section>

            <!-- Лицензии -->
            <section
              v-if="hasSectionMap() && licensesView"
              id="pc-sec-licenses"
              data-nav-section
              class="pc-block"
              aria-labelledby="pc-h-licenses"
            >
              <div class="pc-block__head">
                <h3 id="pc-h-licenses" class="pc-block__title">Лицензии</h3>
                <span v-if="licensesView?.count" class="pc-count">{{ licensesView.count }}</span>
              </div>
              <template v-if="licensesView">
                <div v-if="licensesView.records.length" class="pc-table-wrap" tabindex="0">
                  <table class="pc-data-table">
                    <thead>
                      <tr>
                        <th scope="col">Номер</th>
                        <th scope="col">Вид деятельности</th>
                        <th scope="col">Орган</th>
                        <th scope="col">С даты</th>
                        <th scope="col">По дату</th>
                        <th scope="col">Статус</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="(item, idx) in licensesView.records" :key="`${item.number}-${idx}`">
                        <th scope="row">{{ item.number || '—' }}</th>
                        <td>{{ item.activity || '—' }}</td>
                        <td>{{ item.authority || '—' }}</td>
                        <td>{{ item.from || '—' }}</td>
                        <td>{{ item.to || '—' }}</td>
                        <td>{{ item.status || '—' }}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <PartyNoDataNote v-else text="Лицензии не найдены" />
                <p v-if="licensesView.updatedAt" class="pc-block__note">
                  Обновлено {{ formatDate(licensesView.updatedAt) }}
                </p>
              </template>
            </section>

            <!-- Санкции -->
            <section
              v-if="hasSectionMap() && sanctionsView"
              id="pc-sec-sanctions"
              data-nav-section
              class="pc-block"
              aria-labelledby="pc-h-sanctions"
            >
              <div class="pc-block__head">
                <h3 id="pc-h-sanctions" class="pc-block__title">Санкции</h3>
                <span v-if="sanctionsView" class="pc-count">{{ sanctionsView.count }}</span>
              </div>
              <template v-if="sanctionsView">
                <div v-if="sanctionsView.matches.length" class="pc-table-wrap" tabindex="0">
                  <table class="pc-data-table">
                    <thead>
                      <tr>
                        <th scope="col">Список</th>
                        <th scope="col">Наименование</th>
                        <th scope="col">Страна</th>
                        <th scope="col">Программа</th>
                        <th scope="col">Точность</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="(m, idx) in sanctionsView.matches" :key="idx">
                        <th scope="row">{{ m.list || '—' }}</th>
                        <td>{{ m.name || '—' }}</td>
                        <td>{{ m.country || '—' }}</td>
                        <td>{{ m.program || '—' }}</td>
                        <td>{{ m.confidence || '—' }}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p v-else class="pc-positive-note">Совпадений в санкционных списках не найдено.</p>
                <p v-if="sanctionsView.updatedAt" class="pc-block__note">
                  Обновлено {{ formatDate(sanctionsView.updatedAt) }}
                </p>
              </template>
            </section>

            <!-- ЦБ РФ -->
            <section
              v-if="hasSectionMap() && cbrView"
              id="pc-sec-cbr"
              data-nav-section
              class="pc-block"
              aria-labelledby="pc-h-cbr"
            >
              <div class="pc-block__head">
                <h3 id="pc-h-cbr" class="pc-block__title">ЦБ РФ</h3>
                <span v-if="cbrView" class="pc-count">{{ cbrView.count }}</span>
              </div>
              <template v-if="cbrView">
                <div v-if="cbrView.matches.length" class="pc-table-wrap" tabindex="0">
                  <table class="pc-data-table">
                    <thead>
                      <tr>
                        <th scope="col">Наименование</th>
                        <th scope="col">ИНН</th>
                        <th scope="col">Причина</th>
                        <th scope="col">Дата</th>
                        <th scope="col">Точность</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="(m, idx) in cbrView.matches" :key="idx">
                        <th scope="row">{{ m.name || '—' }}</th>
                        <td class="pc-mono">{{ m.inn || '—' }}</td>
                        <td>{{ m.reason || '—' }}</td>
                        <td>{{ m.date || '—' }}</td>
                        <td>{{ m.confidence || '—' }}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p v-else class="pc-positive-note">В предупреждающем списке ЦБ РФ не значится.</p>
                <p v-if="cbrView.updatedAt" class="pc-block__note">
                  Обновлено {{ formatDate(cbrView.updatedAt) }}
                </p>
              </template>
            </section>

            <!-- Проверки -->
            <section
              v-if="hasSectionMap() && inspectionsView"
              id="pc-sec-inspections"
              data-nav-section
              class="pc-block"
              aria-labelledby="pc-h-inspections"
            >
              <div class="pc-block__head">
                <h3 id="pc-h-inspections" class="pc-block__title">Проверки</h3>
                <span v-if="inspectionsView" class="pc-count">{{ inspectionsView.count }}</span>
              </div>
              <template v-if="inspectionsView">
                <div v-if="inspectionsView.records.length" class="pc-table-wrap" tabindex="0">
                  <table class="pc-data-table">
                    <thead>
                      <tr>
                        <th scope="col">Номер</th>
                        <th scope="col">Орган</th>
                        <th scope="col">Вид</th>
                        <th scope="col">Статус</th>
                        <th scope="col">Период</th>
                        <th scope="col">Результат</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="(r, idx) in inspectionsView.records" :key="`${r.number}-${idx}`">
                        <th scope="row">{{ r.number || '—' }}</th>
                        <td>{{ r.authority || '—' }}</td>
                        <td>{{ r.kind || '—' }}</td>
                        <td>{{ r.status || '—' }}</td>
                        <td>{{ r.dates || '—' }}</td>
                        <td>{{ r.result || '—' }}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p v-else class="pc-positive-note">Проверок не найдено.</p>
                <p v-if="inspectionsView.updatedAt" class="pc-block__note">
                  Обновлено {{ formatDate(inspectionsView.updatedAt) }}
                </p>
              </template>
            </section>

            <!-- Универсальные PRO-разделы -->
            <template v-if="hasSectionMap()">
              <section
                v-for="sec in genericVisibleSections"
                :id="sec.id"
                :key="sec.key"
                data-nav-section
                class="pc-block"
                :aria-labelledby="`pc-h-${sec.key}`"
              >
                <div class="pc-block__head">
                  <h3 :id="`pc-h-${sec.key}`" class="pc-block__title">{{ sec.title }}</h3>
                  <span v-if="genericViews[sec.key]?.count" class="pc-count">{{ genericViews[sec.key]?.count }}</span>
                </div>
                <template v-if="genericViews[sec.key]">
                  <dl v-if="genericViews[sec.key]?.fields.length" class="pc-info">
                    <div v-for="row in genericViews[sec.key]?.fields" :key="row.label" class="pc-info__row">
                      <dt>{{ row.label }}</dt>
                      <dd>{{ row.value }}</dd>
                    </div>
                  </dl>
                  <div v-if="genericViews[sec.key]?.records.length" class="pc-record-list">
                    <article
                      v-for="(rec, idx) in genericViews[sec.key]?.records"
                      :key="idx"
                      class="pc-record"
                    >
                      <dl v-if="rec.rows.length" class="pc-info">
                        <div v-for="row in rec.rows" :key="row.label" class="pc-info__row">
                          <dt>{{ row.label }}</dt>
                          <dd>{{ row.value }}</dd>
                        </div>
                      </dl>
                      <p v-else class="pc-record__summary">{{ rec.summary }}</p>
                    </article>
                  </div>
                  <p
                    v-else-if="!(genericViews[sec.key]?.fields.length)"
                    class="pc-positive-note"
                  >{{ sec.empty }}</p>
                  <p v-if="genericViews[sec.key]?.updatedAt" class="pc-block__note">
                    Обновлено {{ formatDate(genericViews[sec.key]?.updatedAt || '') }}
                  </p>
                </template>
              </section>
            </template>

            <!-- История изменений -->
            <section
              v-if="hasSectionMap() && historyView"
              id="pc-sec-history"
              data-nav-section
              class="pc-block"
              aria-labelledby="pc-h-history"
            >
              <div class="pc-block__head">
                <h3 id="pc-h-history" class="pc-block__title">История изменений</h3>
                <span v-if="historyView?.count" class="pc-count">{{ historyView.count }}</span>
              </div>
              <template v-if="historyView">
                <div v-if="historyView.events.length" class="pc-table-wrap" tabindex="0">
                  <table class="pc-data-table">
                    <thead>
                      <tr>
                        <th scope="col">Дата</th>
                        <th scope="col">Тип</th>
                        <th scope="col">Изменение</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="(ev, idx) in visibleItems('history', historyView.events, 5)" :key="idx">
                        <th scope="row">{{ ev.date }}</th>
                        <td>{{ ev.type || '—' }}</td>
                        <td>{{ ev.description || '—' }}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <button
                  v-if="historyView.events.length > 5"
                  type="button"
                  class="pc-link-btn pc-more-btn"
                  @click="toggleExpanded('history')"
                >
                  {{ isExpanded('history') ? 'Свернуть' : `Показать ещё (${hiddenCount('history', historyView.events.length, 5)})` }}
                </button>
                <PartyNoDataNote v-if="!historyView.events.length" text="Изменений не найдено" />
              </template>
            </section>

            <!-- Мониторинг -->
            <section
              v-if="hasSectionMap() && monitoringView"
              id="pc-sec-monitoring"
              data-nav-section
              class="pc-block"
              aria-labelledby="pc-h-monitoring"
            >
              <div class="pc-block__head">
                <h3 id="pc-h-monitoring" class="pc-block__title">Мониторинг</h3>
                <span v-if="monitoringView?.count" class="pc-count">{{ monitoringView.count }}</span>
              </div>

              <template v-if="monitoringView">
                <div v-if="monitoringView.events.length" class="pc-table-wrap" tabindex="0">
                  <table class="pc-data-table">
                    <thead>
                      <tr>
                        <th scope="col">Дата</th>
                        <th scope="col">Событие</th>
                        <th scope="col">Описание</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="(ev, idx) in visibleItems('monitoring', monitoringView.events, 5)" :key="idx">
                        <th scope="row">{{ ev.date }}</th>
                        <td>{{ ev.type || '—' }}</td>
                        <td>{{ ev.description || '—' }}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <button
                  v-if="monitoringView.events.length > 5"
                  type="button"
                  class="pc-link-btn pc-more-btn"
                  @click="toggleExpanded('monitoring')"
                >
                  {{ isExpanded('monitoring') ? 'Свернуть' : `Показать ещё (${hiddenCount('monitoring', monitoringView.events.length, 5)})` }}
                </button>
                <PartyNoDataNote v-if="!monitoringView.events.length" text="Событий мониторинга нет" />
              </template>
            </section>

            <!-- Полнота данных -->
            <section id="pc-sec-completeness" data-nav-section class="pc-block pc-completeness" aria-labelledby="pc-completeness-title">
              <div class="pc-block__head">
                <h3 id="pc-completeness-title" class="pc-block__title pc-section__title">Полнота данных</h3>
                <span class="pc-completeness__score">{{ completenessPercent }}%</span>
              </div>
              <div
                class="pc-progress"
                role="progressbar"
                :aria-valuenow="completenessPercent"
                aria-valuemin="0"
                aria-valuemax="100"
                :aria-label="`Полнота данных ${completenessPercent}%`"
              >
                <span class="pc-progress__fill" :style="{ width: `${completenessPercent}%` }" />
              </div>
              <div class="pc-completeness__grid">
                <div>
                  <h4 class="pc-completeness__label">Доступно</h4>
                  <ul class="pc-tags">
                    <li v-for="name in result.completeness.available" :key="name" class="pc-tag pc-tag--on">{{ sourceLabel(name) }}</li>
                  </ul>
                </div>
                <details class="pc-details pc-completeness__missing">
                  <summary>Нет в MVP ({{ result.completeness.missing.length }})</summary>
                  <ul class="pc-tags">
                    <li v-for="name in result.completeness.missing" :key="name" class="pc-tag">{{ sourceLabel(name) }}</li>
                  </ul>
                </details>
              </div>
              <details class="pc-sources">
                <summary>Источники ({{ sourcesMatched.length }})</summary>
                <ul class="pc-sources__list">
                  <li v-for="source in sourcesMatched" :key="source.name" class="pc-sources__item">
                    <span class="pc-sources__name">{{ sourceLabel(source.name) }}</span>
                    <span class="pc-sources__state" :class="{ 'pc-sources__state--ok': source.matched }">
                      {{ source.matched ? 'есть данные' : 'нет данных' }}
                    </span>
                    <span v-if="source.updated_at" class="pc-sources__date">{{ formatDate(source.updated_at) }}</span>
                    <span v-else-if="source.error" class="pc-sources__date">{{ source.error }}</span>
                  </li>
                </ul>
              </details>
            </section>

            <!-- Недоступные источники (компактно, раскрываемо) -->
            <details v-if="unavailableSections.length" class="pc-unavailable">
              <summary>Недоступные источники ({{ unavailableSections.length }})</summary>
              <ul class="pc-unavailable__list">
                <li v-for="item in unavailableSections" :key="item.key">
                  <span class="pc-unavailable__name">{{ item.title }}</span>
                  <span class="pc-unavailable__reason">{{ item.reason }}</span>
                </li>
              </ul>
            </details>

            <!-- Компактный PRO-блок (один вместо множества paywall-карточек) -->
            <div v-if="hasLockedSections" class="pc-upsell pc-upsell--compact">
              <div class="pc-upsell__text">
                <h3 class="pc-upsell__title">Полная карточка доступна в PRO</h3>
                <p class="pc-upsell__note">
                  В тарифе PRO открываются: {{ lockedSectionTitles.join(', ') }}.
                  Бесплатная часть проверки уже показана выше.
                </p>
                <p class="pc-upsell__note">
                  PRO Start — 100 проверок в месяц, PRO Business — 500. Разовая проверка — 15 ₽.
                </p>
              </div>
              <div class="pc-upsell__actions">
                <NuxtLink :to="upgradeUrl" class="pc-btn pc-btn--primary">Открыть тарифы PRO</NuxtLink>
                <NuxtLink to="/pricing" class="pc-btn pc-btn--secondary">Сравнить тарифы</NuxtLink>
              </div>
            </div>

            <div class="pc-disclaimer">
              <strong>Важно.</strong>
              {{ result.disclaimer || 'Не является юридическим заключением; данные носят справочный характер.' }}
            </div>
            </div>
          </div>
        </article>
      </div>

      <section v-if="!hasData" class="pc-about" aria-labelledby="pc-about-title">
        <h2 id="pc-about-title" class="pc-about__title">Что показывает проверка</h2>
        <div class="pc-about__grid">
          <div class="pc-about__item">
            <h3>Бесплатные источники</h3>
            <p>Реестр МСП, бухгалтерская отчётность, уплаченные налоги, спецрежимы, численность и налоговая задолженность.</p>
          </div>
          <div class="pc-about__item">
            <h3>Реквизиты и связи</h3>
            <p>ЕГРЮЛ, коды Росстата, ОКВЭД, руководитель, учредители, контакты, история изменений и риск-флаги ФНС в PRO.</p>
          </div>
          <div class="pc-about__item">
            <h3>Честный риск-профиль</h3>
            <p>Правила версионируются, каждый риск содержит источник и evidence. Нет данных — значит «нет данных», а не ноль.</p>
          </div>
        </div>
      </section>

      <section v-if="!hasData" class="pc-cta" aria-labelledby="pc-cta-title">
        <div>
          <h2 id="pc-cta-title">Проверяйте контрагентов до сделки</h2>
          <p>10 000 запросов в день бесплатно. Ключ выдаётся после подтверждения почты.</p>
        </div>
        <div class="pc-cta__actions">
          <NuxtLink to="/signup" class="pc-btn pc-btn--primary">Получить ключ</NuxtLink>
          <NuxtLink to="/products/find-party" class="pc-btn pc-btn--secondary">Карточка компании</NuxtLink>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.pc {
  padding: 28px 0 64px;
}

.pc-hero {
  max-width: 860px;
  margin: 0 auto 26px;
  text-align: center;
}

.pc-hero__eyebrow {
  margin-bottom: 8px;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--brand);
}

.pc-hero__title {
  font-size: clamp(2rem, 4vw, 3rem);
  line-height: 1.08;
  letter-spacing: -0.03em;
  font-weight: 800;
  color: var(--text);
  text-wrap: balance;
}

.pc-hero__lead {
  margin-top: 10px;
  font-size: 17px;
  line-height: 1.55;
  color: var(--text-soft);
  text-wrap: balance;
}

/* ═══════════ Поисковая форма ═══════════ */
.pc-panel {
  max-width: 920px;
  margin: 0 auto 22px;
  padding: 22px;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 16px;
}

.pc-label {
  display: block;
  margin-bottom: 7px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--text-mute);
}

.pc-form__row {
  display: flex;
  gap: 10px;
}

.pc-search {
  position: relative;
  flex: 1;
  min-width: 0;
}

.pc-input {
  width: 100%;
  height: 50px;
  padding: 0 40px 0 16px;
  font-family: inherit;
  font-size: 16px;
  font-weight: 600;
  color: var(--text);
  background: var(--bg);
  border: 1px solid var(--line-strong);
  border-radius: 10px;
  outline: none;
  transition: border-color var(--dur-fast) ease;
}

.pc-input::placeholder {
  font-weight: 500;
  color: var(--text-mute);
}

.pc-input:focus {
  border-color: var(--brand);
  outline: 2px solid var(--brand);
  outline-offset: 1px;
}

.pc-input:disabled {
  cursor: wait;
  background: var(--bg-subtle);
}

.pc-search__spinner {
  position: absolute;
  top: 50%;
  right: 14px;
  width: 16px;
  height: 16px;
  margin-top: -8px;
  border: 2px solid var(--line);
  border-top-color: var(--brand);
  border-radius: 50%;
  animation: pc-spin 0.7s linear infinite;
}

.pc-suggestions {
  position: absolute;
  z-index: 40;
  top: calc(100% + 6px);
  right: 0;
  left: 0;
  max-height: 360px;
  margin: 0;
  padding: 6px;
  overflow-y: auto;
  list-style: none;
  background: var(--bg);
  border: 1px solid var(--line-strong);
  border-radius: 12px;
  box-shadow: var(--shadow-lg);
}

.pc-suggestions__empty {
  padding: 12px;
  font-size: 13px;
  color: var(--text-soft);
}

.pc-suggestions__item {
  display: grid;
  gap: 2px;
  padding: 9px 10px;
  cursor: pointer;
  border-radius: 8px;
  transition: background var(--dur-fast) ease;
}

.pc-suggestions__item:hover,
.pc-suggestions__item--active {
  background: var(--brand-bg);
}

.pc-suggestions__title {
  overflow-wrap: anywhere;
  font-size: 14px;
  font-weight: 700;
  line-height: 1.3;
  color: var(--text);
}

.pc-suggestions__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 10px;
  font-size: 12px;
  line-height: 1.35;
  color: var(--text-soft);
  font-variant-numeric: tabular-nums;
}

.pc-suggestions__sub {
  overflow-wrap: anywhere;
  font-size: 11.5px;
  line-height: 1.35;
  color: var(--text-mute);
}

.pc-hint {
  margin-top: 8px;
  font-size: 13px;
  line-height: 1.45;
  color: var(--text-mute);
}

.pc-examples {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 6px;
  margin-top: 12px;
  font-size: 13px;
  color: var(--text-mute);
}

.pc-example {
  min-height: 28px;
  padding: 2px 8px;
  font-family: inherit;
  font-size: 13px;
  font-weight: 700;
  color: var(--brand);
  cursor: pointer;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 7px;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease;
}

.pc-example:hover {
  background: var(--brand-bg);
  border-color: var(--brand-soft);
}

/* ═══════════ Кнопки и бейджи ═══════════ */
.pc-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 46px;
  padding: 0 20px;
  font-family: inherit;
  font-size: 15px;
  font-weight: 700;
  white-space: nowrap;
  text-decoration: none;
  border: 1px solid transparent;
  border-radius: 10px;
  cursor: pointer;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease, color var(--dur-fast) ease;
}

.pc-btn--primary {
  color: var(--bg);
  background: var(--brand);
  border-color: var(--brand-hover);
}

.pc-btn--primary:hover {
  background: var(--brand-hover);
  border-color: var(--brand-hover);
}

.pc-btn--secondary {
  color: var(--text);
  background: var(--bg);
  border-color: var(--line-strong);
}

.pc-btn--secondary:hover {
  color: var(--brand);
  background: var(--bg-subtle);
  border-color: var(--brand);
}

.pc-btn:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}

.pc-badge {
  display: inline-flex;
  align-items: center;
  min-height: 24px;
  padding: 2px 9px;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.02em;
  line-height: 1.25;
  border: 1px solid transparent;
  border-radius: 999px;
}

.pc-badge--ok {
  color: var(--ok);
  background: var(--ok-bg);
  border-color: var(--ok);
}

.pc-badge--warn {
  color: var(--warn);
  background: var(--warn-bg);
  border-color: var(--warn);
}

.pc-badge--bad {
  color: var(--bad);
  background: var(--bad-bg);
  border-color: var(--bad);
}

.pc-badge--neutral,
.pc-badge--muted {
  color: var(--text-soft);
  background: var(--bg-muted);
  border-color: var(--line);
}

.pc-badge--demo {
  color: var(--text-soft);
  background: var(--bg-muted);
  border: 1px dashed var(--line-strong);
}

.pc-badge--api {
  color: var(--brand-hover);
  background: var(--brand-bg);
  border: 1px solid var(--brand-soft);
}

.pc-badge--risk {
  min-height: 28px;
  padding: 3px 12px;
  font-size: 12.5px;
}

.pc-badge--pro {
  color: var(--brand-hover);
  background: var(--brand-bg);
  border-color: var(--brand-soft);
}

.pc-badge--pro-locked {
  color: var(--text-soft);
  background: var(--bg-muted);
  border-color: var(--line-strong);
}

/* ═══════════ Состояния ═══════════ */
.pc-state {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  max-width: 920px;
  margin: 0 auto;
  padding: 28px;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 16px;
}

.pc-state--error {
  border-color: var(--bad);
}

.pc-state__icon {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  font-size: 18px;
  font-weight: 800;
  color: var(--bad);
  background: var(--bad-bg);
  border-radius: 12px;
}

.pc-state__title {
  font-size: 20px;
  font-weight: 800;
  line-height: 1.25;
  color: var(--text);
}

.pc-state__text {
  max-width: 62ch;
  font-size: 14px;
  line-height: 1.55;
  color: var(--text-soft);
}

.pc-state__hint {
  max-width: 62ch;
  font-size: 13px;
  line-height: 1.5;
  color: var(--text-mute);
}

.pc-state__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 4px;
}

.pc-spinner {
  width: 26px;
  height: 26px;
  border: 2.5px solid var(--line);
  border-top-color: var(--brand);
  border-radius: 50%;
  animation: pc-spin 0.7s linear infinite;
}

.pc-idle-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 20px;
  margin: 4px 0 0;
  padding-left: 18px;
  font-size: 14px;
  line-height: 1.5;
  color: var(--text-soft);
}

/* ═══════════ Карточка: шапка ═══════════ */
.pc-card {
  max-width: 1180px;
  margin: 0 auto;
  overflow: clip;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 18px;
  box-shadow: var(--shadow-md);
}

.pc-company {
  padding: 18px 22px 16px;
  background: var(--bg-subtle);
  border-bottom: 1px solid var(--line);
}

.pc-company__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
}

.pc-company__badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.pc-card__checked {
  font-size: 12px;
  line-height: 1.4;
  color: var(--text-mute);
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.pc-company__identity {
  margin-top: 12px;
}

.pc-company__name {
  overflow-wrap: anywhere;
  font-size: clamp(1.4rem, 2.6vw, 1.95rem);
  font-weight: 800;
  line-height: 1.16;
  letter-spacing: -0.02em;
  color: var(--text);
}

.pc-company__full {
  margin-top: 3px;
  overflow-wrap: anywhere;
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--text-soft);
}

.pc-identity__meta {
  margin-top: 5px;
  font-size: 14px;
  line-height: 1.45;
  color: var(--text-soft);
}

.pc-facts {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px 18px;
  margin: 14px 0 0;
  padding: 12px 14px;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 12px;
}

.pc-facts__item {
  min-width: 0;
}

.pc-facts__item--wide {
  grid-column: span 2;
}

.pc-facts dt {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--text-mute);
}

.pc-facts dd {
  margin: 2px 0 0;
  overflow-wrap: anywhere;
  font-size: 13.5px;
  font-weight: 700;
  line-height: 1.4;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}

.pc-company__locked-note {
  margin-top: 10px;
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--text-soft);
}

.pc-company__locked-note a {
  font-weight: 700;
  color: var(--brand);
}

.pc-summary-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 8px;
  margin-top: 14px;
}

.pc-summary-card {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding: 10px 11px;
  color: inherit;
  text-decoration: none;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 10px;
  transition: border-color var(--dur-fast) ease, background var(--dur-fast) ease;
}

.pc-summary-card:hover {
  background: var(--brand-bg);
  border-color: var(--brand-soft);
}

.pc-summary-card__label {
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: var(--text-mute);
}

.pc-summary-card__value {
  overflow-wrap: anywhere;
  font-size: 13.5px;
  font-weight: 800;
  line-height: 1.3;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}

.pc-summary-card__hint {
  overflow-wrap: anywhere;
  font-size: 11.5px;
  line-height: 1.35;
  color: var(--text-soft);
}

.pc-summary-card--ok .pc-summary-card__value { color: var(--ok); }
.pc-summary-card--warn .pc-summary-card__value { color: var(--warn); }
.pc-summary-card--bad .pc-summary-card__value { color: var(--bad); }

.pc-summary-card--locked {
  border-style: dashed;
}

.pc-summary-card--locked .pc-summary-card__value {
  color: var(--text-mute);
  font-weight: 700;
}

.pc-controls {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 8px;
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
}

.pc-control {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px;
  min-height: 28px;
  padding: 4px 10px;
  font-size: 11.5px;
  line-height: 1.3;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 999px;
}

.pc-control__label {
  color: var(--text-mute);
}

.pc-control__value {
  font-weight: 700;
  color: var(--text-soft);
}

.pc-control--ok .pc-control__value { color: var(--ok); }
.pc-control--warn .pc-control__value { color: var(--warn); }
.pc-control--bad { border-color: var(--bad); background: var(--bad-bg); }
.pc-control--bad .pc-control__value { color: var(--bad); }

/* ═══════════ Навигация по разделам ═══════════ */
.pc-nav {
  position: sticky;
  top: 64px;
  z-index: 30;
  background: rgba(255, 255, 255, 0.96);
  border-bottom: 1px solid var(--line);
  backdrop-filter: blur(6px);
}

.pc-nav__inner {
  display: flex;
  gap: 4px;
  padding: 8px 14px;
  overflow-x: auto;
  scrollbar-width: thin;
  -webkit-overflow-scrolling: touch;
}

.pc-nav__link {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 5px;
  min-height: 32px;
  padding: 0 10px;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--text-soft);
  text-decoration: none;
  white-space: nowrap;
  border: 1px solid transparent;
  border-radius: 999px;
  transition: color var(--dur-fast) ease, background var(--dur-fast) ease, border-color var(--dur-fast) ease;
}

.pc-nav__link:hover {
  color: var(--brand);
  background: var(--brand-bg);
}

.pc-nav__link--active {
  color: var(--brand-hover);
  background: var(--brand-bg);
  border-color: var(--brand-soft);
}

.pc-nav__link--locked {
  color: var(--text-mute);
}

.pc-nav__count {
  display: inline-grid;
  place-items: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  font-size: 10.5px;
  font-weight: 800;
  color: var(--text-soft);
  background: var(--bg-muted);
  border-radius: 999px;
  font-variant-numeric: tabular-nums;
}

.pc-nav__link--active .pc-nav__count {
  color: var(--brand-hover);
  background: var(--brand-soft);
}

.pc-nav__lock {
  flex: none;
  color: var(--text-mute);
}

/* ═══════════ Тело карточки: секции ═══════════ */
.pc-body {
  display: grid;
  gap: 4px;
  padding: 6px 22px 22px;
}

.pc-block {
  min-width: 0;
  padding: 18px 0;
  border-bottom: 1px solid var(--line);
  scroll-margin-top: 128px;
}

.pc-block:last-child {
  border-bottom: 0;
}

.pc-block__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}

.pc-block__title {
  font-size: 17px;
  font-weight: 800;
  line-height: 1.25;
  letter-spacing: -0.01em;
  color: var(--text);
}

.pc-section__title {
  font-size: 15px;
  text-transform: none;
  letter-spacing: -0.01em;
  color: var(--text);
}

.pc-block__note {
  margin-top: 8px;
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--text-mute);
}

.pc-count {
  display: inline-grid;
  place-items: center;
  min-width: 22px;
  height: 22px;
  padding: 0 7px;
  font-size: 11.5px;
  font-weight: 800;
  color: var(--text-soft);
  background: var(--bg-muted);
  border-radius: 999px;
  font-variant-numeric: tabular-nums;
}

.pc-info-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 24px;
}

.pc-info {
  display: grid;
  gap: 0;
  margin: 0;
}

.pc-info__row {
  display: grid;
  grid-template-columns: minmax(120px, 0.42fr) minmax(0, 1fr);
  gap: 10px;
  align-items: baseline;
  padding: 7px 0;
  border-bottom: 1px solid var(--line);
}

.pc-info__row:last-child {
  border-bottom: 0;
}

.pc-info dt {
  font-size: 12.5px;
  line-height: 1.4;
  color: var(--text-mute);
}

.pc-info dd {
  margin: 0;
  overflow-wrap: anywhere;
  font-size: 13.5px;
  font-weight: 700;
  line-height: 1.4;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}

.pc-two-col {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 28px;
  align-items: start;
}

.pc-subblock {
  margin-top: 16px;
}

.pc-subblock__title {
  margin: 0 0 8px;
  font-size: 13px;
  font-weight: 800;
  color: var(--text);
}

.pc-sublists {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 24px;
  margin-top: 12px;
}

.pc-list {
  display: grid;
  gap: 4px;
  margin: 0;
  padding-left: 18px;
  font-size: 13px;
  line-height: 1.45;
  color: var(--text-soft);
  overflow-wrap: anywhere;
}

.pc-link-list {
  display: grid;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.pc-link-list a {
  font-weight: 700;
  color: var(--brand);
  text-decoration: none;
  overflow-wrap: anywhere;
}

.pc-link-list a:hover {
  text-decoration: underline;
  text-underline-offset: 2px;
}

.pc-person-card {
  padding: 14px 16px;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: 12px;
}

.pc-person-card__name {
  font-size: 15px;
  font-weight: 800;
  line-height: 1.35;
  color: var(--text);
}

.pc-person-card__role {
  margin-top: 2px;
  font-size: 13px;
  line-height: 1.4;
  color: var(--text-soft);
}

.pc-person-card .pc-info {
  margin-top: 10px;
}

.pc-big-number {
  font-size: 26px;
  font-weight: 800;
  line-height: 1.15;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}

.pc-big-number span {
  margin-left: 5px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-mute);
}

.pc-negative {
  color: var(--bad);
}

.pc-empty {
  padding: 4px 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-mute);
}

.pc-positive-note {
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.45;
  color: var(--ok);
}

/* ═══════════ Таблицы ═══════════ */
.pc-table-wrap {
  max-width: 100%;
  overflow-x: auto;
  border: 1px solid var(--line);
  border-radius: 12px;
}

.pc-data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;
  background: var(--bg);
}

.pc-data-table th,
.pc-data-table td {
  padding: 8px 10px;
  text-align: left;
  vertical-align: top;
  line-height: 1.4;
  border-bottom: 1px solid var(--line);
  overflow-wrap: anywhere;
}

.pc-data-table thead th {
  font-size: 10.5px;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--text-mute);
  white-space: nowrap;
  background: var(--bg-subtle);
}

.pc-data-table tbody th {
  font-weight: 700;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}

.pc-data-table tbody td {
  color: var(--text-soft);
  font-variant-numeric: tabular-nums;
}

.pc-data-table tbody tr:last-child th,
.pc-data-table tbody tr:last-child td {
  border-bottom: 0;
}

.pc-data-table--kv th {
  width: 34%;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-mute);
  background: var(--bg-subtle);
}

.pc-data-table--kv td {
  font-weight: 700;
  color: var(--text);
}

.pc-mono {
  font-family: var(--font-mono);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

/* ═══════════ Надёжность и флаги ═══════════ */
.pc-risk {
  padding: 14px 16px;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-left-width: 4px;
  border-radius: 12px;
}

.pc-risk--ok { border-left-color: var(--ok); }
.pc-risk--warn { border-left-color: var(--warn); }
.pc-risk--bad { border-left-color: var(--bad); }
.pc-risk--neutral { border-left-color: var(--line-strong); }

.pc-risk__desc {
  font-size: 14px;
  line-height: 1.5;
  color: var(--text-soft);
}

.pc-risk__empty {
  margin-top: 8px;
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.45;
  color: var(--ok);
}

.pc-risks {
  display: grid;
  gap: 10px;
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
}

.pc-risk-item {
  padding: 12px 14px;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 10px;
}

.pc-risk-item__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
}

.pc-risk-item__code {
  font-family: var(--font-mono);
  font-size: 11.5px;
  color: var(--text-mute);
  overflow-wrap: anywhere;
}

.pc-risk-item__source {
  margin-left: auto;
  font-size: 11.5px;
  color: var(--text-mute);
}

.pc-risk-item__message {
  margin-top: 6px;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.45;
  color: var(--text);
}

.pc-evidence {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 18px;
  margin: 8px 0 0;
}

.pc-evidence__row {
  display: flex;
  gap: 5px;
  font-size: 12px;
  line-height: 1.4;
  color: var(--text-mute);
}

.pc-evidence dt { font-weight: 600; }
.pc-evidence dd { margin: 0; font-variant-numeric: tabular-nums; }

.pc-flags-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.pc-flags-col {
  min-width: 0;
  padding: 12px 14px;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-top-width: 3px;
  border-radius: 10px;
}

.pc-flags-col--ok { border-top-color: var(--ok); }
.pc-flags-col--warn { border-top-color: var(--warn); }
.pc-flags-col--bad { border-top-color: var(--bad); }

.pc-flags-col__title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 0 0 8px;
  font-size: 12.5px;
  font-weight: 800;
  color: var(--text);
}

.pc-flags-list {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.pc-flag {
  display: grid;
  gap: 1px;
  padding: 7px 9px;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 8px;
}

.pc-flag__title {
  font-size: 12.5px;
  font-weight: 700;
  line-height: 1.35;
  color: var(--text);
}

.pc-flag__value {
  overflow-wrap: anywhere;
  font-size: 12px;
  line-height: 1.4;
  color: var(--text-soft);
}

.pc-support {
  margin-top: 12px;
}

/* ═══════════ Универсальные записи ═══════════ */
.pc-record-list {
  display: grid;
  gap: 8px;
}

.pc-record {
  padding: 10px 12px;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: 10px;
}

.pc-record__summary {
  font-size: 13px;
  line-height: 1.45;
  color: var(--text);
}

/* ═══════════ Апселл ═══════════ */
.pc-upsell {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px 24px;
  margin-top: 14px;
  padding: 14px 16px;
  background: var(--brand-bg);
  border: 1px solid var(--brand-soft);
  border-radius: 12px;
}

.pc-upsell__text {
  flex: 1 1 420px;
  min-width: 0;
}

.pc-upsell__title {
  font-size: 14.5px;
  font-weight: 800;
  line-height: 1.3;
  color: var(--text);
}

.pc-upsell__compare {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 24px;
  margin-top: 10px;
}

.pc-upsell__label {
  margin-bottom: 3px;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--text-mute);
}

.pc-upsell__label--pro {
  color: var(--brand-hover);
}

.pc-upsell__list {
  display: grid;
  gap: 2px;
  margin: 0;
  padding-left: 16px;
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--text-soft);
}

.pc-upsell__note {
  margin-top: 8px;
  font-size: 12px;
  line-height: 1.45;
  color: var(--text-mute);
}

.pc-upsell__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

/* ═══════════ Полнота и источники ═══════════ */
.pc-completeness__score {
  font-size: 18px;
  font-weight: 800;
  color: var(--brand);
  font-variant-numeric: tabular-nums;
}

.pc-progress {
  height: 7px;
  margin: 8px 0 14px;
  overflow: hidden;
  background: var(--bg-muted);
  border-radius: 999px;
}

.pc-progress__fill {
  display: block;
  height: 100%;
  background: var(--brand);
  border-radius: inherit;
}

.pc-completeness__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.pc-completeness__label {
  margin-bottom: 6px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--text-mute);
}

.pc-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.pc-tag {
  padding: 2px 8px;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text-mute);
  background: var(--bg-muted);
  border-radius: 999px;
}

.pc-tag--on {
  color: var(--ok);
  background: var(--ok-bg);
}

.pc-sources {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--line);
  font-size: 13px;
  color: var(--text-soft);
}

.pc-sources summary {
  cursor: pointer;
  font-weight: 700;
  color: var(--text);
}

.pc-sources__list {
  display: grid;
  gap: 4px;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}

.pc-sources__item {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  align-items: baseline;
  font-size: 12.5px;
}

.pc-sources__name { font-weight: 600; color: var(--text); }
.pc-sources__state { color: var(--text-mute); }
.pc-sources__state--ok { color: var(--ok); }
.pc-sources__date { margin-left: auto; color: var(--text-mute); font-variant-numeric: tabular-nums; }

.pc-disclaimer {
  margin-top: 10px;
  padding: 12px 14px;
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--text-soft);
  background: var(--bg-muted);
  border-radius: 10px;
}

.pc-disclaimer strong { color: var(--text); }

/* ═══════════ Нижние секции ═══════════ */
.pc-about {
  max-width: 1180px;
  margin: 52px auto 0;
}

.pc-about__title {
  margin-bottom: 16px;
  font-size: 24px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--text);
}

.pc-about__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.pc-about__item {
  padding: 18px 20px;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: 14px;
}

.pc-about__item h3 {
  margin-bottom: 5px;
  font-size: 15px;
  font-weight: 800;
  color: var(--text);
}

.pc-about__item p {
  font-size: 14px;
  line-height: 1.5;
  color: var(--text-soft);
}

.pc-cta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 18px 24px;
  max-width: 1180px;
  margin: 26px auto 0;
  padding: 24px 28px;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: 18px;
}

.pc-cta h2 {
  font-size: 23px;
  font-weight: 800;
  line-height: 1.2;
  letter-spacing: -0.02em;
  color: var(--text);
}

.pc-cta p {
  margin-top: 6px;
  font-size: 14px;
  line-height: 1.5;
  color: var(--text-soft);
}

.pc-cta__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.pc a:focus-visible,
.pc button:focus-visible,
.pc input:focus-visible,
.pc summary:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}

@media (max-width: 1000px) {
  .pc-summary-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .pc-facts {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .pc-pro__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .pc-about__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}


/* ═══════════ Действия: выгрузки, отчёт, мониторинг ═══════════ */
.pc-btn--sm {
  min-height: 34px;
  padding: 0 11px;
  font-size: 12.5px;
  border-radius: 8px;
}

.pc-link-btn {
  display: inline;
  padding: 0;
  font-family: inherit;
  font-size: inherit;
  font-weight: 700;
  color: var(--brand);
  text-decoration: underline;
  text-underline-offset: 2px;
  background: none;
  border: none;
  cursor: pointer;
}

.pc-link-btn:hover {
  color: var(--brand-hover);
}

.pc-actions {
  display: grid;
  gap: 12px;
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
}

.pc-actions__group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
  min-width: 0;
}

.pc-actions__label {
  flex: 0 0 auto;
  font-size: 11.5px;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--text-mute);
}

.pc-actions__buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}

.pc-actions__error,
.pc-actions__ok,
.pc-actions__note {
  flex: 1 1 100%;
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--text-soft);
}

.pc-actions__error {
  padding: 8px 10px;
  font-weight: 600;
  color: var(--bad);
  background: var(--bad-bg);
  border: 1px solid var(--bad);
  border-radius: 8px;
}

.pc-actions__ok {
  padding: 8px 10px;
  font-weight: 600;
  color: var(--ok);
  background: var(--ok-bg);
  border: 1px solid var(--ok);
  border-radius: 8px;
}

.pc-actions__note {
  padding: 6px 9px;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: 8px;
}

.pc-actions__note--error {
  color: var(--bad);
  background: var(--bad-bg);
  border-color: var(--bad);
}

.pc-actions__note--ok {
  color: var(--ok);
  background: var(--ok-bg);
  border-color: var(--ok);
}

.pc-actions__group--monitor .pc-actions__note {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
}

/* ═══════════ Граф связей ═══════════ */
.pc-select {
  height: 36px;
  padding: 0 30px 0 10px;
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
  background: var(--bg);
  border: 1px solid var(--line-strong);
  border-radius: 8px;
}

.pc-graph-status {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  font-size: 13px;
  color: var(--text-soft);
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: 10px;
}

.pc-graph-status--warn {
  margin-bottom: 10px;
  color: var(--warn);
  background: var(--warn-bg);
  border-color: var(--warn);
}

.pc-graph-status .pc-spinner {
  width: 18px;
  height: 18px;
  border-width: 2px;
}

.pc-graph {
  display: grid;
  gap: 14px;
  min-width: 0;
}

.pc-graph__toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 12px 20px;
}

.pc-graph__depth {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--text-soft);
}

.pc-graph__types {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: none;
}

.pc-graph__types legend {
  width: 100%;
  margin-bottom: 2px;
  padding: 0;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--text-soft);
}

.pc-graph__type {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12.5px;
  color: var(--text-soft);
  cursor: pointer;
}

.pc-graph__type input {
  width: 15px;
  height: 15px;
  accent-color: var(--brand);
}

.pc-graph__notice {
  padding: 8px 10px;
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--warn);
  background: var(--warn-bg);
  border: 1px solid var(--warn);
  border-radius: 8px;
}

.pc-graph__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  font-size: 12px;
  color: var(--text-mute);
}

.pc-graph__canvas-wrap {
  overflow-x: auto;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: 12px;
}

.pc-graph__svg {
  display: block;
  width: 100%;
  min-width: 560px;
  height: auto;
  max-height: 620px;
}

.pc-graph__edge {
  color: var(--text-mute);
  cursor: pointer;
}

.pc-graph__edge-line {
  fill: none;
  stroke: var(--text-mute);
  stroke-width: 1.6;
  pointer-events: none;
}

.pc-graph__edge-hit {
  fill: none;
  stroke: transparent;
  stroke-width: 16;
}

.pc-graph__edge:hover .pc-graph__edge-line,
.pc-graph__edge:focus-visible .pc-graph__edge-line,
.pc-graph__edge--selected .pc-graph__edge-line {
  stroke: var(--brand);
  stroke-width: 2.6;
}

.pc-graph__edge--muted .pc-graph__edge-line {
  opacity: 0.35;
}

.pc-graph__edge--selected .pc-graph__edge-label {
  fill: var(--brand-hover);
}

.pc-graph__edge-label {
  font-size: 10px;
  font-weight: 700;
  fill: var(--text-soft);
  paint-order: stroke;
  stroke: var(--bg-subtle);
  stroke-width: 4px;
  pointer-events: none;
}

.pc-graph__node {
  cursor: pointer;
  outline: none;
}

.pc-graph__node circle {
  fill: var(--brand-bg);
  stroke: var(--brand);
  stroke-width: 2;
  transition: stroke-width var(--dur-fast) ease;
}

.pc-graph__node--person circle {
  fill: var(--ok-bg);
  stroke: var(--ok);
}

.pc-graph__node--address circle {
  fill: var(--warn-bg);
  stroke: var(--warn);
}

.pc-graph__node--contact circle {
  fill: var(--bg-muted);
  stroke: var(--text-mute);
}

.pc-graph__node:hover circle,
.pc-graph__node:focus-visible circle,
.pc-graph__node--selected circle {
  stroke-width: 4;
}

.pc-graph__node--selected circle {
  stroke: var(--brand-hover);
}

.pc-graph__node--muted {
  opacity: 0.55;
}

.pc-graph__node-abbr {
  font-size: 12px;
  font-weight: 800;
  fill: var(--text);
  pointer-events: none;
}

.pc-graph__node-label {
  font-size: 11px;
  font-weight: 700;
  fill: var(--text);
  paint-order: stroke;
  stroke: var(--bg-subtle);
  stroke-width: 4px;
  pointer-events: none;
}


.pc-graph__node-list {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 12px;
}

.pc-graph__node-btn-type {
  font-weight: 500;
  color: var(--text-mute);
}

.pc-graph__node-btn--active {
  color: var(--brand-hover);
}

.pc-graph__details {
  padding: 12px 14px;
  background: var(--bg-subtle);
  border: 1px solid var(--line-strong);
  border-radius: 10px;
}

.pc-graph__details-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px 12px;
  margin-bottom: 8px;
}

.pc-graph__details-head h4 {
  font-size: 14px;
  font-weight: 800;
  color: var(--text);
}

.pc-graph__dl {
  display: grid;
  gap: 5px;
}

.pc-graph__dl > div {
  display: grid;
  grid-template-columns: minmax(110px, 170px) minmax(0, 1fr);
  gap: 4px 12px;
  font-size: 13px;
  line-height: 1.45;
}

.pc-graph__dl dt {
  font-weight: 700;
  color: var(--text-mute);
}

.pc-graph__dl dd {
  min-width: 0;
  color: var(--text);
  overflow-wrap: anywhere;
}

.pc-graph__row--selected {
  background: var(--brand-bg);
}

.pc-graph__section {
  display: grid;
  gap: 8px;
}

.pc-graph__subtitle {
  font-size: 14px;
  font-weight: 800;
  color: var(--text);
}

.pc-graph__groups,
.pc-graph__manual {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.pc-graph__groups li,
.pc-graph__manual li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  padding: 8px 10px;
  font-size: 13px;
  line-height: 1.45;
  color: var(--text-soft);
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: 8px;
  overflow-wrap: anywhere;
}

.pc-graph__group-conf {
  font-size: 12px;
  color: var(--text-mute);
}

.pc-graph__group-list {
  flex: 1 1 100%;
  font-size: 12.5px;
  color: var(--text-soft);
  overflow-wrap: anywhere;
}

.pc-graph__code {
  flex: 1 1 100%;
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--text-mute);
  overflow-wrap: anywhere;
}

/* ═══════════ Мониторинг в карточке ═══════════ */
.pc-monitor {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px 16px;
  margin-bottom: 14px;
  padding: 12px 14px;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: 10px;
}

.pc-monitor__text {
  flex: 1 1 280px;
  min-width: 0;
}

.pc-monitor__title {
  font-size: 14px;
  font-weight: 800;
  color: var(--text);
}

.pc-monitor__hint {
  margin-top: 2px;
  font-size: 13px;
  line-height: 1.45;
  color: var(--text-soft);
}

.pc-monitor__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.pc-monitor .pc-actions__note {
  margin-top: 8px;
}

@media (max-width: 760px) {
  .pc {
    padding: 20px 0 48px;
  }

  .pc-hero__lead {
    font-size: 16px;
  }

  .pc-panel {
    padding: 16px;
  }

  .pc-form__row {
    flex-direction: column;
  }

  .pc-input {
    height: 48px;
    font-size: 15px;
  }

  .pc-company {
    padding: 16px;
  }

  .pc-card__checked {
    text-align: left;
  }

  .pc-facts {
    grid-template-columns: minmax(0, 1fr);
  }

  .pc-facts__item--wide {
    grid-column: auto;
  }

  .pc-summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .pc-nav {
    top: 64px;
  }

  .pc-nav__inner {
    padding: 8px 10px;
  }

  .pc-body {
    padding: 4px 16px 18px;
  }

  .pc-block {
    padding: 16px 0;
    scroll-margin-top: 122px;
  }

  .pc-info-grid,
  .pc-two-col,
  .pc-sublists,
  .pc-flags-grid,
  .pc-about__grid,
  .pc-completeness__grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .pc-info__row {
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
  }

  .pc-data-table {
    min-width: 560px;
  }

  .pc-data-table--kv {
    min-width: 0;
  }

  .pc-idle-list {
    grid-template-columns: minmax(0, 1fr);
  }

  .pc-upsell__compare {
    grid-template-columns: minmax(0, 1fr);
  }

  .pc-cta {
    padding: 22px 18px;
  }

  .pc-cta h2 {
    font-size: 21px;
  }
}


@media (max-width: 760px) {
  .pc-actions__group {
    align-items: flex-start;
    flex-direction: column;
  }

  .pc-graph__dl > div {
    grid-template-columns: minmax(0, 1fr);
  }

  .pc-monitor {
    padding: 12px;
  }

  .pc-monitor__actions {
    width: 100%;
  }
}

@keyframes pc-spin {
  to { transform: rotate(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .pc-spinner,
  .pc-search__spinner {
    animation: none;
  }

  .pc-input,
  .pc-btn,
  .pc-example,
  .pc-summary-card,
  .pc-nav__link {
    transition: none;
  }
}

/* ═══════════════════════════════════════════════════════════════════
   Task 7.2 — читаемость, крупные шрифты, левое меню, компактные секции
   Используются только семантические переменные из assets/css/legacy.css.
   ═══════════════════════════════════════════════════════════════════ */
.pc {
  padding: 32px 0 72px;
  font-size: 18px;
  line-height: 1.55;
  color: var(--text);
}

.pc .container {
  max-width: 1360px;
}

.pc-hero {
  max-width: 980px;
  margin: 0 auto 24px;
  text-align: left;
}

.pc-hero__eyebrow {
  margin-bottom: 8px;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.01em;
  text-transform: none;
  color: var(--brand);
}

.pc-hero__title {
  font-size: clamp(2rem, 3.4vw, 2.75rem);
  line-height: 1.15;
  letter-spacing: -0.02em;
  font-weight: 800;
  color: var(--text);
}

.pc-hero__lead {
  margin-top: 12px;
  font-size: 19px;
  line-height: 1.55;
  color: var(--text-soft);
}

.pc-panel {
  max-width: 1100px;
  margin: 0 auto 26px;
  padding: 24px;
  border-radius: 18px;
}

.pc-label {
  display: block;
  margin-bottom: 8px;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0;
  text-transform: none;
  color: var(--text-soft);
}

.pc-form__row {
  gap: 12px;
}

.pc-input {
  height: 56px;
  padding: 0 44px 0 18px;
  font-size: 18px;
  font-weight: 600;
  border-radius: 12px;
}

.pc-suggestions__item {
  gap: 4px;
  padding: 12px 14px;
  border-radius: 10px;
  min-height: 56px;
}

.pc-suggestions__title {
  font-size: 17px;
  line-height: 1.35;
}

.pc-suggestions__meta {
  gap: 4px 12px;
  font-size: 14px;
  line-height: 1.4;
}

.pc-suggestions__sub {
  font-size: 14px;
  line-height: 1.4;
}

.pc-suggestions__empty {
  padding: 14px;
  font-size: 16px;
}

.pc-hint {
  margin-top: 10px;
  font-size: 15px;
  line-height: 1.5;
  color: var(--text-soft);
}

.pc-examples {
  gap: 8px;
  margin-top: 14px;
  font-size: 15px;
  color: var(--text-soft);
}

.pc-example {
  min-height: 44px;
  padding: 0 12px;
  font-size: 15px;
  border-radius: 10px;
  border-color: var(--line);
  background: var(--bg-subtle);
}

.pc-btn {
  min-height: 50px;
  padding: 0 22px;
  font-size: 17px;
  border-radius: 12px;
}

.pc-btn--sm {
  min-height: 44px;
  padding: 0 14px;
  font-size: 15px;
  border-radius: 10px;
}

.pc-link-btn {
  font-size: 16px;
  min-height: 32px;
}

.pc-more-btn {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  margin-top: 10px;
  padding: 0 14px;
  font-size: 16px;
  font-weight: 700;
  text-decoration: none;
  color: var(--brand);
  background: var(--brand-bg);
  border: 1px solid var(--brand-soft);
  border-radius: 10px;
}

.pc-badge {
  min-height: 30px;
  padding: 3px 12px;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0;
}

.pc-badge--risk {
  min-height: 34px;
  padding: 4px 14px;
  font-size: 15px;
}

/* Состояния */
.pc-state {
  max-width: 1100px;
  padding: 32px;
  gap: 12px;
}

.pc-state__title {
  font-size: 26px;
}

.pc-state__text {
  font-size: 18px;
  line-height: 1.55;
  color: var(--text-soft);
}

.pc-state__hint {
  font-size: 15px;
  line-height: 1.5;
}

.pc-idle-list {
  font-size: 17px;
  line-height: 1.55;
  gap: 8px 24px;
}

/* Карточка и шапка */
.pc-card {
  max-width: 1320px;
  border-radius: 20px;
}

.pc-company {
  padding: 28px 32px 24px;
}

.pc-card__checked {
  font-size: 15px;
  color: var(--text-soft);
}

.pc-company__identity {
  margin-top: 16px;
}

.pc-company__name {
  font-size: clamp(2rem, 2.6vw, 2.25rem);
  line-height: 1.18;
  letter-spacing: -0.02em;
}

.pc-company__full {
  margin-top: 6px;
  font-size: 17px;
  font-weight: 600;
  line-height: 1.45;
  color: var(--text-soft);
}

.pc-identity__meta {
  margin-top: 8px;
  font-size: 16px;
  line-height: 1.5;
  color: var(--text-soft);
}

.pc-facts {
  gap: 16px 24px;
  margin: 18px 0 0;
  padding: 18px 20px;
  border-radius: 14px;
}

.pc-facts dt {
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0;
  text-transform: none;
  color: var(--text-soft);
}

.pc-facts dd {
  margin-top: 3px;
  font-size: 18px;
  font-weight: 700;
  line-height: 1.45;
}

.pc-company__locked-note {
  margin-top: 12px;
  font-size: 15px;
  line-height: 1.5;
  color: var(--text-soft);
}

.pc-summary-grid {
  gap: 10px;
  margin-top: 18px;
}

.pc-summary-card {
  gap: 4px;
  padding: 14px 16px;
  border-radius: 12px;
}

.pc-summary-card__label {
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0;
  text-transform: none;
  color: var(--text-soft);
}

.pc-summary-card__value {
  font-size: 19px;
  line-height: 1.35;
}

.pc-summary-card__hint {
  font-size: 14px;
  line-height: 1.4;
  color: var(--text-soft);
}

.pc-controls {
  gap: 8px;
  margin-top: 14px;
}

.pc-control {
  min-height: 36px;
  padding: 6px 12px;
  font-size: 15px;
  line-height: 1.35;
}

/* Действия */
.pc-actions {
  gap: 14px;
  margin-top: 16px;
  padding-top: 16px;
}

.pc-actions__label {
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0;
  text-transform: none;
  color: var(--text-soft);
}

.pc-actions__buttons {
  gap: 8px;
}

.pc-actions__error,
.pc-actions__ok,
.pc-actions__note {
  font-size: 15px;
  line-height: 1.5;
}

/* Левое меню + контент */
.pc-layout {
  display: grid;
  grid-template-columns: 250px minmax(0, 1fr);
  gap: 28px;
  align-items: start;
  padding-top: 22px;
}

.pc-sidebar {
  position: sticky;
  top: 84px;
  max-height: calc(100vh - 104px);
  padding: 16px 12px;
  overflow-y: auto;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: 16px;
  scrollbar-width: thin;
}

.pc-nav__title {
  margin: 0 0 10px;
  padding: 0 10px;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: var(--text-soft);
}

.pc-nav {
  position: static;
  z-index: auto;
  background: transparent;
  border: 0;
  backdrop-filter: none;
}

.pc-nav__inner {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 0;
  overflow: visible;
}

.pc-nav__link {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  min-height: 44px;
  padding: 8px 12px;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.35;
  color: var(--text-soft);
  white-space: normal;
  text-align: left;
  border: 1px solid transparent;
  border-radius: 10px;
}

.pc-nav__link:hover {
  color: var(--brand);
  background: var(--brand-bg);
}

.pc-nav__link--active {
  color: var(--brand-hover);
  font-weight: 700;
  background: var(--brand-bg);
  border-color: var(--brand-soft);
}

.pc-nav__count {
  min-width: 24px;
  height: 24px;
  padding: 0 7px;
  font-size: 13px;
}

.pc-body {
  display: grid;
  gap: 0;
  padding: 0 8px 8px 0;
  min-width: 0;
}

.pc-block {
  padding: 28px 0;
  scroll-margin-top: 96px;
}

.pc-block__head {
  margin-bottom: 14px;
  gap: 10px;
}

.pc-block__title,
.pc-section__title {
  font-size: 26px;
  font-weight: 800;
  line-height: 1.25;
  letter-spacing: -0.015em;
  text-transform: none;
  color: var(--text);
}

.pc-block__note {
  margin-top: 10px;
  font-size: 15px;
  line-height: 1.55;
  color: var(--text-soft);
}

.pc-count {
  min-width: 28px;
  height: 28px;
  padding: 0 9px;
  font-size: 14px;
}

.pc-info-grid {
  gap: 16px 32px;
}

.pc-info__row {
  grid-template-columns: minmax(160px, 0.42fr) minmax(0, 1fr);
  gap: 16px;
  padding: 12px 0;
}

.pc-info dt {
  font-size: 15px;
  line-height: 1.45;
  color: var(--text-soft);
}

.pc-info dd {
  font-size: 17px;
  font-weight: 600;
  line-height: 1.5;
  color: var(--text);
}

.pc-two-col {
  gap: 16px 32px;
}

.pc-subblock {
  margin-top: 24px;
}

.pc-subblock__title {
  margin-bottom: 12px;
  font-size: 20px;
  font-weight: 800;
}

.pc-sublists {
  gap: 16px 28px;
  margin-top: 16px;
}

.pc-list {
  gap: 8px;
  padding-left: 20px;
  font-size: 17px;
  line-height: 1.55;
  color: var(--text-soft);
}

.pc-link-list {
  gap: 8px;
}

.pc-link-list a {
  display: inline-flex;
  align-items: center;
  min-height: 32px;
  font-size: 17px;
  font-weight: 600;
}

.pc-person-card {
  padding: 18px 20px;
  border-radius: 14px;
}

.pc-person-card__name {
  font-size: 22px;
  line-height: 1.35;
}

.pc-person-card__role {
  margin-top: 4px;
  font-size: 16px;
  line-height: 1.45;
}

.pc-big-number {
  font-size: 34px;
}

.pc-big-number span {
  font-size: 16px;
}

.pc-empty,
.pc-positive-note {
  font-size: 16px;
  line-height: 1.5;
}

/* Таблицы: крупнее и просторнее */
.pc-table-wrap {
  border-radius: 14px;
}

.pc-data-table {
  font-size: 17px;
}

.pc-data-table th,
.pc-data-table td {
  padding: 12px 14px;
  line-height: 1.5;
}

.pc-data-table thead th {
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0;
  text-transform: none;
  color: var(--text-soft);
}

.pc-data-table tbody th {
  font-size: 17px;
}

.pc-data-table tbody td {
  color: var(--text);
}

.pc-data-table--kv th {
  width: 32%;
  font-size: 15px;
  font-weight: 600;
  color: var(--text-soft);
}

.pc-data-table--kv td {
  font-size: 17px;
  font-weight: 600;
}

.pc-mono {
  font-size: 15px;
}

/* Надёжность, риски, флаги, скоринг */
.pc-risk {
  padding: 18px 20px;
  border-radius: 14px;
}

.pc-risk__desc {
  font-size: 17px;
  line-height: 1.55;
}

.pc-risk__empty {
  font-size: 17px;
}

.pc-risks {
  gap: 12px;
  margin-top: 14px;
}

.pc-risk-item {
  padding: 16px;
  border-radius: 12px;
}

.pc-risk-item__head {
  gap: 8px 12px;
}

.pc-risk-item__title {
  font-size: 18px;
  font-weight: 800;
  line-height: 1.35;
  color: var(--text);
}

.pc-risk-item__source {
  font-size: 14px;
  color: var(--text-soft);
}

.pc-risk-item__message {
  margin-top: 8px;
  font-size: 17px;
  line-height: 1.5;
}

.pc-evidence {
  gap: 6px 20px;
  margin-top: 10px;
}

.pc-evidence__row {
  font-size: 15px;
  line-height: 1.45;
  color: var(--text-soft);
}

.pc-flags-grid {
  gap: 14px;
}

.pc-flags-col {
  padding: 16px;
  border-radius: 12px;
}

.pc-flags-col__title {
  margin-bottom: 10px;
  font-size: 17px;
}

.pc-flags-list {
  gap: 8px;
}

.pc-flag {
  gap: 3px;
  padding: 10px 12px;
  border-radius: 10px;
}

.pc-flag__title {
  font-size: 16px;
  line-height: 1.4;
}

.pc-flag__value {
  font-size: 15px;
  line-height: 1.45;
  color: var(--text-soft);
}

.pc-scoring {
  margin-top: 20px;
  padding: 18px 20px;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: 14px;
}

.pc-scoring__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.pc-scoring__title {
  font-size: 20px;
  font-weight: 800;
}

.pc-scoring__grade {
  display: inline-flex;
  align-items: center;
  min-height: 34px;
  padding: 4px 14px;
  font-size: 17px;
  font-weight: 800;
  color: var(--brand-hover);
  background: var(--brand-bg);
  border: 1px solid var(--brand-soft);
  border-radius: 999px;
}

.pc-scoring__summary {
  margin-top: 8px;
  font-size: 16px;
  line-height: 1.5;
  color: var(--text-soft);
}

.pc-details {
  margin-top: 12px;
}

.pc-details summary {
  display: inline-flex;
  align-items: center;
  min-height: 40px;
  padding: 4px 0;
  font-size: 16px;
  font-weight: 700;
  color: var(--brand);
  cursor: pointer;
}

.pc-details > p,
.pc-details > .pc-scoring__factors {
  margin-top: 8px;
  font-size: 16px;
  line-height: 1.5;
  color: var(--text-soft);
}

.pc-scoring__factors {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.pc-scoring__factor {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
  font-size: 15px;
  line-height: 1.45;
}

.pc-scoring__impact {
  min-width: 38px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.pc-positive { color: var(--ok); }

.pc-scoring__factor-label {
  font-weight: 600;
  color: var(--text);
}

.pc-scoring__source {
  font-size: 14px;
  color: var(--text-soft);
}

/* Универсальные записи */
.pc-record-list {
  gap: 10px;
}

.pc-record {
  padding: 14px 16px;
  border-radius: 12px;
}

.pc-record__summary {
  font-size: 17px;
  line-height: 1.5;
}

/* Компактный PRO-блок */
.pc-upsell {
  align-items: center;
  gap: 16px 24px;
  margin-top: 18px;
  padding: 18px 20px;
  border-radius: 14px;
}

.pc-upsell--compact .pc-upsell__text {
  flex: 1 1 460px;
}

.pc-upsell__title {
  font-size: 19px;
  line-height: 1.35;
}

.pc-upsell__note {
  margin-top: 6px;
  font-size: 15px;
  line-height: 1.5;
  color: var(--text-soft);
}

.pc-upsell__actions {
  gap: 10px;
}

/* Полнота, источники, недоступные */
.pc-completeness__score {
  font-size: 26px;
}

.pc-progress {
  height: 10px;
  margin: 10px 0 18px;
}

.pc-completeness__grid {
  gap: 18px;
}

.pc-completeness__label {
  margin-bottom: 8px;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0;
  text-transform: none;
  color: var(--text-soft);
}

.pc-tags {
  gap: 8px;
}

.pc-tag {
  padding: 4px 12px;
  font-size: 14px;
}

.pc-sources {
  margin-top: 18px;
  padding-top: 14px;
  font-size: 16px;
}

.pc-sources summary {
  min-height: 40px;
  font-size: 16px;
}

.pc-sources__item {
  font-size: 15px;
  gap: 6px 12px;
}

.pc-unavailable {
  margin-top: 18px;
  padding: 4px 16px;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: 12px;
}

.pc-unavailable summary {
  display: flex;
  align-items: center;
  min-height: 48px;
  font-size: 16px;
  font-weight: 700;
  color: var(--text);
  cursor: pointer;
}

.pc-unavailable__list {
  display: grid;
  gap: 6px;
  margin: 0 0 12px;
  padding: 0;
  list-style: none;
}

.pc-unavailable__list li {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  align-items: baseline;
  font-size: 15px;
  line-height: 1.45;
}

.pc-unavailable__name {
  font-weight: 700;
  color: var(--text);
}

.pc-unavailable__reason {
  color: var(--text-soft);
}

.pc-disclaimer {
  margin-top: 16px;
  padding: 14px 16px;
  font-size: 15px;
  line-height: 1.55;
  color: var(--text-soft);
  border-radius: 12px;
}

/* Граф */
.pc-select {
  height: 44px;
  padding: 0 34px 0 12px;
  font-size: 16px;
  border-radius: 10px;
}

.pc-graph-status {
  padding: 14px 16px;
  font-size: 16px;
  line-height: 1.5;
  border-radius: 12px;
}

.pc-graph__toolbar {
  gap: 14px 24px;
}

.pc-graph__depth,
.pc-graph__types legend,
.pc-graph__type {
  font-size: 15px;
}

.pc-graph__type {
  min-height: 36px;
}

.pc-graph__type input {
  width: 18px;
  height: 18px;
}

.pc-graph__notice {
  padding: 10px 14px;
  font-size: 15px;
  line-height: 1.5;
}

.pc-graph__meta {
  gap: 6px 16px;
  font-size: 15px;
}

.pc-graph__node-list {
  gap: 8px 16px;
  font-size: 15px;
}

.pc-graph__details {
  padding: 16px;
  border-radius: 12px;
}

.pc-graph__details-head h4 {
  font-size: 18px;
}

.pc-graph__dl > div {
  grid-template-columns: minmax(130px, 190px) minmax(0, 1fr);
  gap: 6px 14px;
  font-size: 16px;
  line-height: 1.5;
}

.pc-graph__subtitle {
  font-size: 19px;
}

.pc-graph__groups li,
.pc-graph__manual li {
  gap: 6px 10px;
  padding: 10px 12px;
  font-size: 16px;
  line-height: 1.5;
  border-radius: 10px;
}

.pc-graph__group-conf,
.pc-graph__group-list {
  font-size: 15px;
}

.pc-graph__code {
  font-size: 13px;
}

.pc-monitor {
  padding: 16px 18px;
  margin-bottom: 16px;
  border-radius: 12px;
}

.pc-monitor__title {
  font-size: 18px;
}

.pc-monitor__hint {
  margin-top: 4px;
  font-size: 16px;
  line-height: 1.5;
  color: var(--text-soft);
}

/* Нижние секции */
.pc-about {
  max-width: 1100px;
  margin-top: 56px;
}

.pc-about__title {
  font-size: 28px;
}

.pc-about__item {
  padding: 20px 22px;
  border-radius: 16px;
}

.pc-about__item h3 {
  font-size: 20px;
}

.pc-about__item p {
  font-size: 17px;
  line-height: 1.55;
}

.pc-cta {
  max-width: 1100px;
  padding: 26px 30px;
  border-radius: 20px;
}

.pc-cta h2 {
  font-size: 26px;
}

.pc-cta p {
  font-size: 17px;
  line-height: 1.55;
}

/* Планшет / мобильный: левое меню превращается в компактные чипы сверху */
@media (max-width: 1023px) {
  .pc-layout {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
    padding-top: 0;
  }

  .pc-sidebar {
    position: sticky;
    top: 64px;
    z-index: 30;
    max-height: none;
    margin: 0 -1px;
    padding: 0;
    overflow: visible;
    background: var(--bg);
    border: 0;
    border-bottom: 1px solid var(--line);
    border-radius: 0;
  }

  .pc-nav__title {
    display: none;
  }

  .pc-nav__inner {
    flex-direction: row;
    gap: 6px;
    padding: 10px 16px;
    overflow-x: auto;
    scrollbar-width: thin;
    -webkit-overflow-scrolling: touch;
  }

  .pc-nav__link {
    width: auto;
    min-height: 42px;
    padding: 6px 14px;
    font-size: 15px;
    white-space: nowrap;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--bg-subtle);
  }

  .pc-body {
    padding: 4px 20px 20px;
  }

  .pc-block {
    padding: 24px 0;
    scroll-margin-top: 132px;
  }
}

@media (max-width: 760px) {
  .pc {
    padding: 20px 0 48px;
    font-size: 18px;
  }

  .pc .container {
    padding: 0 16px;
  }

  .pc-hero__title {
    font-size: 30px;
  }

  .pc-hero__lead {
    font-size: 18px;
  }

  .pc-panel {
    padding: 16px;
  }

  .pc-form__row {
    flex-direction: column;
  }

  .pc-input {
    height: 54px;
    font-size: 18px;
  }

  .pc-btn {
    min-height: 50px;
  }

  .pc-company {
    padding: 20px 16px 18px;
  }

  .pc-card__checked {
    text-align: left;
  }

  .pc-company__name {
    font-size: 30px;
  }

  .pc-facts {
    grid-template-columns: minmax(0, 1fr);
    padding: 16px;
  }

  .pc-facts__item--wide {
    grid-column: auto;
  }

  .pc-summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .pc-summary-card__value {
    font-size: 17px;
  }

  .pc-body {
    padding: 4px 14px 18px;
  }

  .pc-block {
    padding: 22px 0;
    scroll-margin-top: 132px;
  }

  .pc-block__title,
  .pc-section__title {
    font-size: 23px;
  }

  .pc-info-grid,
  .pc-two-col,
  .pc-sublists,
  .pc-flags-grid,
  .pc-about__grid,
  .pc-completeness__grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .pc-info__row {
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
    padding: 10px 0;
  }

  .pc-info dd {
    font-size: 17px;
  }

  .pc-data-table {
    min-width: 620px;
  }

  .pc-data-table--kv {
    min-width: 0;
  }

  .pc-data-table th,
  .pc-data-table td {
    padding: 10px 12px;
  }

  .pc-idle-list,
  .pc-upsell__compare {
    grid-template-columns: minmax(0, 1fr);
  }

  .pc-upsell {
    padding: 16px;
  }

  .pc-upsell__actions {
    width: 100%;
  }

  .pc-upsell__actions .pc-btn {
    flex: 1 1 160px;
  }

  .pc-cta {
    padding: 22px 18px;
  }

  .pc-cta h2 {
    font-size: 23px;
  }

  .pc-actions__group {
    align-items: flex-start;
    flex-direction: column;
  }

  .pc-graph__dl > div {
    grid-template-columns: minmax(0, 1fr);
  }

  .pc-monitor {
    padding: 14px;
  }

  .pc-monitor__actions {
    width: 100%;
  }
}


/* ═══════════ 7.2 — дополнительная компактность без потери читаемости ═══════════ */
.pc-company {
  padding: 22px 28px 18px;
}

.pc-company__identity {
  margin-top: 12px;
}

.pc-company__name {
  font-size: 34px;
}

.pc-company__full {
  font-size: 16px;
}

.pc-identity__meta {
  margin-top: 6px;
  font-size: 15px;
}

.pc-facts {
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px 18px;
  margin-top: 14px;
  padding: 14px 16px;
}

.pc-facts__item--wide {
  grid-column: auto;
}

.pc-facts dt {
  font-size: 14px;
}

.pc-facts dd {
  font-size: 17px;
  line-height: 1.4;
}

.pc-summary-grid {
  gap: 8px;
  margin-top: 12px;
}

.pc-summary-card {
  padding: 11px 13px;
}

.pc-summary-card__value {
  font-size: 17px;
}

.pc-summary-card__hint {
  font-size: 14px;
}

.pc-actions {
  gap: 10px;
  margin-top: 12px;
  padding-top: 12px;
}

.pc-layout {
  padding-top: 16px;
}

.pc-block {
  padding: 18px 0;
}

.pc-block__head {
  margin-bottom: 10px;
}

.pc-info__row {
  padding: 8px 0;
  gap: 12px;
}

.pc-info dt {
  font-size: 15px;
}

.pc-info dd {
  font-size: 17px;
  line-height: 1.45;
}

.pc-kv-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  margin: 0;
  overflow: hidden;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 14px;
}

.pc-kv-grid--3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.pc-kv-grid__item {
  min-width: 0;
  padding: 10px 16px;
  border-right: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
}

.pc-kv-grid__item:nth-child(2n) {
  border-right: 0;
}

.pc-kv-grid--3 .pc-kv-grid__item:nth-child(2n) {
  border-right: 1px solid var(--line);
}

.pc-kv-grid--3 .pc-kv-grid__item:nth-child(3n) {
  border-right: 0;
}

.pc-kv-grid__item dt {
  font-size: 14px;
  line-height: 1.4;
  color: var(--text-soft);
}

.pc-kv-grid__item dd {
  margin: 2px 0 0;
  overflow-wrap: anywhere;
  font-size: 17px;
  font-weight: 600;
  line-height: 1.45;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}

.pc-link-list {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 18px;
}

.pc-link-list li {
  display: inline-flex;
}

.pc-link-list a {
  min-height: 28px;
  font-size: 17px;
}

.pc-data-table {
  font-size: 17px;
}

.pc-data-table th,
.pc-data-table td {
  padding: 8px 12px;
  line-height: 1.45;
}

.pc-data-table thead th {
  font-size: 14px;
}

.pc-data-table tbody th,
.pc-data-table tbody td {
  font-size: 17px;
}

.pc-mono {
  font-size: 15px;
}

.pc-risk {
  padding: 14px 16px;
}

.pc-risk__desc {
  font-size: 16px;
}

.pc-risk-item {
  padding: 12px 14px;
}

.pc-risk-item__message {
  margin-top: 6px;
  font-size: 16px;
}

.pc-evidence {
  gap: 4px 16px;
  margin-top: 8px;
}

.pc-evidence__row {
  font-size: 14px;
}

.pc-flags-grid {
  gap: 10px;
}

.pc-flags-col {
  padding: 12px;
}

.pc-flags-col__title {
  margin-bottom: 8px;
  font-size: 16px;
}

.pc-flag {
  padding: 8px 10px;
}

.pc-flag__title {
  font-size: 15px;
}

.pc-flag__value {
  font-size: 14px;
}

.pc-scoring {
  margin-top: 14px;
  padding: 14px 16px;
}

.pc-scoring__title {
  font-size: 18px;
}

.pc-scoring__grade {
  min-height: 30px;
  font-size: 16px;
}

.pc-scoring__summary {
  margin-top: 6px;
  font-size: 15px;
}

.pc-details summary {
  min-height: 38px;
  font-size: 16px;
}

.pc-support {
  margin-top: 10px;
}

.pc-support .pc-list {
  font-size: 15px;
  gap: 4px;
}

.pc-graph {
  gap: 10px;
}

.pc-graph__toolbar {
  gap: 8px 18px;
}

.pc-graph__types {
  gap: 4px 12px;
}

.pc-graph__type {
  min-height: 30px;
}

.pc-graph__canvas-wrap {
  max-height: 420px;
  overflow: auto;
}

.pc-graph__svg {
  height: 400px;
  max-height: 400px;
}

.pc-graph__node-list {
  gap: 4px 14px;
  font-size: 14px;
}

.pc-graph__table-details .pc-table-wrap {
  margin-top: 8px;
}

.pc-graph__section {
  gap: 6px;
}

.pc-graph__subtitle {
  font-size: 17px;
}

.pc-graph__groups li {
  padding: 8px 10px;
  font-size: 15px;
}

.pc-completeness__score {
  font-size: 22px;
}

.pc-progress {
  height: 8px;
  margin: 6px 0 12px;
}

.pc-completeness__grid {
  gap: 12px;
}

.pc-completeness__label {
  margin-bottom: 6px;
  font-size: 14px;
}

.pc-tags {
  gap: 6px;
}

.pc-tag {
  padding: 3px 10px;
  font-size: 13px;
}

.pc-sources {
  margin-top: 12px;
  padding-top: 10px;
  font-size: 15px;
}

.pc-sources summary {
  min-height: 36px;
  font-size: 15px;
}

.pc-sources__item {
  font-size: 14px;
}

.pc-unavailable {
  margin-top: 12px;
}

.pc-unavailable summary {
  min-height: 44px;
  font-size: 15px;
}

.pc-upsell {
  margin-top: 12px;
  padding: 14px 16px;
}

.pc-upsell__title {
  font-size: 18px;
}

.pc-upsell__note {
  margin-top: 4px;
  font-size: 14px;
}

.pc-disclaimer {
  margin-top: 12px;
  padding: 10px 14px;
  font-size: 14px;
}

.pc-about {
  margin-top: 28px;
}

.pc-about__title {
  margin-bottom: 10px;
  font-size: 22px;
}

.pc-about__grid {
  gap: 10px;
}

.pc-about__item {
  padding: 14px 16px;
  border-radius: 14px;
}

.pc-about__item h3 {
  font-size: 17px;
}

.pc-about__item p {
  font-size: 16px;
  line-height: 1.45;
}

.pc-cta {
  margin-top: 16px;
  padding: 16px 20px;
  border-radius: 16px;
}

.pc-cta h2 {
  font-size: 22px;
}

.pc-cta p {
  margin-top: 4px;
  font-size: 16px;
}

@media (max-width: 1023px) {
  .pc-kv-grid,
  .pc-kv-grid--3 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .pc-kv-grid--3 .pc-kv-grid__item:nth-child(3n) {
    border-right: 1px solid var(--line);
  }

  .pc-kv-grid--3 .pc-kv-grid__item:nth-child(2n) {
    border-right: 0;
  }

  .pc-block {
    padding: 16px 0;
  }
}

@media (max-width: 760px) {
  .pc-facts {
    grid-template-columns: minmax(0, 1fr);
  }

  .pc-kv-grid,
  .pc-kv-grid--3 {
    grid-template-columns: minmax(0, 1fr);
  }

  .pc-kv-grid__item,
  .pc-kv-grid--3 .pc-kv-grid__item:nth-child(2n),
  .pc-kv-grid--3 .pc-kv-grid__item:nth-child(3n) {
    border-right: 0;
  }

  .pc-graph__svg {
    height: 320px;
    max-height: 320px;
  }

  .pc-block {
    padding: 14px 0;
  }
}


/* ═══════════ 7.2 — финальная компактность результата ═══════════ */
.pc--has-result .pc-hero {
  display: none;
}

.pc--has-result .pc-panel {
  margin-bottom: 16px;
  padding: 14px 16px;
}

.pc--has-result .pc-hint,
.pc--has-result .pc-examples {
  display: none;
}

.pc--has-result .pc-label {
  margin-bottom: 6px;
}

.pc-facts {
  grid-template-columns: repeat(4, minmax(0, 1fr));
  padding: 12px 16px;
  gap: 10px 16px;
}

.pc-facts__item--wide {
  grid-column: span 2;
}

.pc-facts dd {
  font-size: 16px;
}

.pc-block {
  padding: 14px 0;
}

.pc-block__title,
.pc-section__title {
  font-size: 24px;
}

.pc-info__row {
  padding: 6px 0;
}

.pc-info dd {
  font-size: 16px;
}

.pc-kv-grid__item {
  padding: 8px 14px;
}

.pc-kv-grid__item dd {
  font-size: 16px;
}

.pc-data-table tbody th,
.pc-data-table tbody td {
  font-size: 16px;
}

.pc-data-table th,
.pc-data-table td {
  padding: 7px 12px;
}

.pc-list,
.pc-link-list a {
  font-size: 16px;
}

.pc-person-card__name {
  font-size: 20px;
}

.pc-big-number {
  font-size: 30px;
}

.pc-risk__desc,
.pc-risk-item__message {
  font-size: 15px;
}

.pc-risk-item__title {
  font-size: 17px;
}

.pc-scoring__summary,
.pc-flag__title {
  font-size: 15px;
}

.pc-graph__svg {
  height: 340px;
  max-height: 340px;
}

.pc-graph__toolbar {
  align-items: center;
}

.pc-cta {
  margin-top: 12px;
}

@media (max-width: 1023px) {
  .pc--has-result .pc-hero {
    display: block;
  }

  .pc--has-result .pc-hint {
    display: block;
  }
}

@media (max-width: 760px) {
  .pc-facts {
    grid-template-columns: minmax(0, 1fr);
  }

  .pc-facts__item--wide {
    grid-column: auto;
  }
}


/* ═══════════ 7.2 — финальные штрихи компактности ═══════════ */
.pc-actions-details {
  margin-top: 12px;
}

.pc-actions-details > summary {
  min-height: 44px;
}

.pc-actions-details .pc-actions {
  margin-top: 4px;
}

.pc-graph__svg {
  height: 300px;
  max-height: 300px;
}

.pc-block {
  padding: 12px 0;
}

.pc-scoring {
  margin-top: 10px;
  padding: 12px 14px;
}

.pc-subblock {
  margin-top: 16px;
}

.pc-flags-col {
  padding: 10px;
}

.pc-flag {
  padding: 6px 8px;
}

.pc-unavailable {
  margin-top: 10px;
}

@media (max-width: 760px) {
  .pc-actions-details > summary {
    min-height: 48px;
  }
}


/* ═══════════ 7.2 — двухколоночная сетка малых секций и типографика ═══════════ */
.pc-body {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 28px;
  row-gap: 0;
  align-items: start;
  padding: 0 8px 8px 0;
}

.pc-block,
.pc-unavailable,
.pc-upsell,
.pc-disclaimer {
  grid-column: 1 / -1;
}

.pc-block--half {
  grid-column: span 1;
  min-width: 0;
}

.pc-block--half .pc-two-col {
  grid-template-columns: minmax(0, 1fr);
}

.pc-block--half .pc-info__row {
  grid-template-columns: minmax(120px, 0.42fr) minmax(0, 1fr);
}

/* Значения полей — 17px, подписи — 14–15px, базовый текст — 18px */
.pc-info dd,
.pc-kv-grid__item dd,
.pc-data-table tbody th,
.pc-data-table tbody td,
.pc-list,
.pc-link-list a,
.pc-kv-grid__item dd.pc-mono,
.pc-risk__empty,
.pc-positive-note {
  font-size: 17px;
}

.pc-info dt {
  font-size: 15px;
}

.pc-kv-grid__item dt,
.pc-facts dt {
  font-size: 14px;
}

.pc-risk__desc,
.pc-risk-item__message,
.pc-scoring__summary,
.pc-flag__title,
.pc-block__note {
  font-size: 16px;
}

.pc-flag__value {
  font-size: 15px;
}

.pc-risk-item__title {
  font-size: 18px;
}

.pc-facts dd {
  font-size: 17px;
}

.pc-summary-card__value {
  font-size: 18px;
}

.pc-info__row {
  padding: 5px 0;
}

.pc-kv-grid__item {
  padding: 7px 12px;
}

.pc-data-table th,
.pc-data-table td {
  padding: 6px 10px;
}

.pc-block {
  padding: 10px 0;
}

.pc-graph__svg {
  height: 280px;
  max-height: 280px;
}

.pc-flag {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 2px 8px;
  padding: 4px 8px;
}

@media (max-width: 1023px) {
  .pc-body {
    grid-template-columns: minmax(0, 1fr);
    padding: 4px 20px 20px;
  }

  .pc-block--half {
    grid-column: 1 / -1;
  }

  .pc-block {
    padding: 16px 0;
  }

  .pc-graph__svg {
    height: 340px;
    max-height: 340px;
  }
}

@media (max-width: 760px) {
  .pc-body {
    padding: 4px 14px 18px;
  }

  .pc-info__row {
    grid-template-columns: minmax(0, 1fr);
  }

  .pc-data-table tbody th,
  .pc-data-table tbody td,
  .pc-info dd,
  .pc-kv-grid__item dd {
    font-size: 17px;
  }

  .pc-graph__svg {
    height: 300px;
    max-height: 300px;
  }
}


/* ═══════════ 7.2 — финальная полировка ═══════════ */
.pc-graph__toolbar {
  align-items: flex-start;
}

.pc-graph__types-details {
  margin-top: 0;
}

.pc-graph__types-details summary {
  min-height: 44px;
}

.pc-completeness__missing {
  margin-top: 0;
}

.pc-completeness__missing summary {
  min-height: 36px;
}

.pc-graph__svg {
  height: 260px;
  max-height: 260px;
}

.pc-overview-grid .pc-kv-grid__item {
  padding: 6px 12px;
}

.pc-overview-grid {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

@media (max-width: 1023px) {
  .pc-overview-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 760px) {
  .pc-overview-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}


/* ═══════════ 7.2 — читаемый граф ═══════════ */
.pc-graph__svg {
  width: 100%;
  height: auto;
  max-height: none;
}

.pc-graph__node-abbr {
  font-size: 16px;
}

.pc-graph__node-label {
  font-size: 13.5px;
}

.pc-graph__edge-label {
  font-size: 12px;
}

@media (max-width: 760px) {
  .pc-graph__svg {
    width: auto;
    min-width: 560px;
    height: auto;
    max-height: none;
  }
}


/* ═══════════ 7.2 — фикс приёмки: input 56px/18px, touch-targets ≥44px, sr-only h1 ═══════════ */
.pc-input {
  height: 56px;
  padding: 0 44px 0 18px;
  font-size: 18px;
  line-height: 1.4;
  border-radius: 12px;
}

.pc--has-result .pc-hero {
  display: block !important;
  position: static !important;
  width: auto !important;
  height: auto !important;
  margin: 0 !important;
  padding: 0 !important;
  overflow: visible !important;
  clip: auto !important;
  clip-path: none !important;
  white-space: normal !important;
  border: 0 !important;
}

.pc--has-result .pc-hero__eyebrow,
.pc--has-result .pc-hero__lead {
  display: none !important;
}

.pc--has-result .pc-hero__title {
  position: absolute !important;
  width: 1px !important;
  height: 1px !important;
  margin: -1px !important;
  padding: 0 !important;
  overflow: hidden !important;
  clip: rect(0, 0, 0, 0) !important;
  clip-path: inset(50%) !important;
  white-space: nowrap !important;
  border: 0 !important;
}

.pc-link-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  min-width: 44px;
  padding: 0 10px;
  line-height: 1.3;
  border-radius: 8px;
}

.pc-more-btn {
  padding: 0 14px;
}

.pc-details summary,
.pc-sources summary,
.pc-completeness__missing summary,
.pc-unavailable summary {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
}

.pc-graph__type {
  min-height: 44px;
  padding: 4px 0;
}

@media (max-width: 1023px) {
  .pc-nav__link {
    min-height: 44px;
    padding: 8px 14px;
  }
}

@media (max-width: 760px) {
  .pc-input {
    height: 56px;
    padding: 0 44px 0 16px;
    font-size: 18px;
  }

  .pc--has-result .pc-hero {
    display: block !important;
  }
}

</style>
