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

let controller: AbortController | null = null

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
      okfs: 'Частная собственность',
      okogu: '12345',
      okpo: '12345678',
      oktmo: '45382000',
      address: 'г. Москва, ул. Примерная, д. 1',
      addressDetails: 'этаж 2, офис 201',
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
        { name: 'Иванов Иван Иванович', innfl: '770101001001', share: '10000' },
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
  if (!digits) return 'Введите ИНН или ОГРН.'
  if (digits.length === 10 || digits.length === 12) return { kind: 'inn', value: digits }
  if (digits.length === 13 || digits.length === 15) return { kind: 'ogrn', value: digits }
  return 'ИНН содержит 10 или 12 цифр, ОГРН — 13 или 15. Проверьте номер.'
}

function onQueryInput(event: Event) {
  const target = event.target as HTMLInputElement | null
  if (!target) return
  const digits = normalizeInput(target.value).slice(0, 15)
  query.value = digits
  if (target.value !== digits) target.value = digits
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
    setError('Проверьте номер', validated, 'Подойдёт ИНН юрлица или ИП либо ОГРН/ОГРНИП.')
    return
  }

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

function submit() {
  if (pageStatus.value === 'loading') return
  void runCheck(query.value)
}

function repeat() {
  if (!lastRequest.value) return
  query.value = lastRequest.value.value
  void runCheck(lastRequest.value.value)
}

function applyDemo(key: DemoKey) {
  controller?.abort()
  controller = null
  const fixture = DEMO_FIXTURES[key]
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

function formatDate(value: string | null | undefined, withTime = false): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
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
  }
  return labels[key] ?? key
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
  return Object.entries(evidence).map(([key, value]) => ({
    label: evidenceLabel(key),
    value: evidenceValue(value),
  }))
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
  return String(value).trim()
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
    const address = [data.address, data.addressDetails].filter(v => typeof v === 'string' && v.trim()).join(', ')
    push('Адрес', address || data.address)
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
</script>

<template>
  <section class="pc">
    <div class="container">
      <header class="pc-hero">
        <p class="pc-hero__eyebrow">Проверка контрагента</p>
        <h1 class="pc-hero__title">Проверка контрагента по ИНН</h1>
        <p class="pc-hero__lead">
          Статус, реестр МСП, финансы, налоги, численность и налоговый долг —
          в одной карточке. Каждый риск с источником и датой.
        </p>
      </header>

      <div class="pc-panel">
        <form class="pc-form" role="search" @submit.prevent="submit">
          <label class="pc-label" for="pc-query">ИНН или ОГРН</label>
          <div class="pc-form__row">
            <input
              id="pc-query"
              :value="query"
              class="pc-input"
              type="text"
              inputmode="numeric"
              autocomplete="off"
              spellcheck="false"
              maxlength="15"
              placeholder="Например, 7707083893"
              :aria-describedby="pageStatus === 'error' ? 'pc-error-hint' : 'pc-hint'"
              :disabled="pageStatus === 'loading'"
              @input="onQueryInput"
            />
            <button type="submit" class="pc-btn pc-btn--primary" :disabled="pageStatus === 'loading'">
              {{ pageStatus === 'loading' ? 'Проверяем…' : 'Проверить' }}
            </button>
          </div>
          <p id="pc-hint" class="pc-hint">10–12 цифр ИНН или 13–15 цифр ОГРН. Публичные данные организаций.</p>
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
          <h2 class="pc-state__title">Введите ИНН или ОГРН</h2>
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
          <div class="pc-card__head">
            <div class="pc-card__badges">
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

          <div class="pc-identity">
            <h2 class="pc-identity__name">
              {{ result.identity.name.full_with_opf || result.identity.name.short_with_opf || 'Без названия' }}
            </h2>
            <p class="pc-identity__meta">
              <span>{{ result.identity.type === 'INDIVIDUAL' ? 'Индивидуальный предприниматель' : 'Юридическое лицо' }}</span>
              <span v-if="result.identity.opf">· {{ result.identity.opf }}</span>
              <span v-if="result.identity.region">· {{ result.identity.region }}</span>
            </p>
            <div class="pc-chips">
              <span class="pc-chip">ИНН {{ result.inn }}</span>
              <span v-if="result.ogrn" class="pc-chip">ОГРН {{ result.ogrn }}</span>
              <span class="pc-chip">{{ categoryLabel(result.identity.category) }}</span>
            </div>
          </div>

          <section class="pc-risk" :class="`pc-risk--${riskConfig.tone}`" aria-labelledby="pc-risk-title">
            <div class="pc-risk__head">
              <h3 id="pc-risk-title" class="pc-risk__title">Риск-профиль</h3>
              <span class="pc-badge pc-badge--risk" :class="`pc-badge--${riskConfig.tone}`">{{ riskConfig.label }}</span>
            </div>
            <p class="pc-risk__desc">{{ riskConfig.description }}</p>

            <ul v-if="result.risks.length" class="pc-risks">
              <li v-for="risk in result.risks" :key="risk.code" class="pc-risk-item">
                <div class="pc-risk-item__head">
                  <span class="pc-badge" :class="`pc-badge--${SEVERITY_CONFIG[risk.severity]?.tone ?? 'neutral'}`">
                    {{ SEVERITY_CONFIG[risk.severity]?.label ?? risk.severity }}
                  </span>
                  <code class="pc-risk-item__code">{{ risk.code }}</code>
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
          </section>

          <div class="pc-sections">
            <section class="pc-section" aria-labelledby="pc-sec-status">
              <h3 id="pc-sec-status" class="pc-section__title">Статус</h3>
              <dl class="pc-dl">
                <div class="pc-dl__row">
                  <dt>В реестре МСП</dt>
                  <dd>{{ result.status.in_msp ? 'да' : 'нет' }}</dd>
                </div>
                <div class="pc-dl__row">
                  <dt>Активность</dt>
                  <dd>{{ activeLabel(result.status.active) }}</dd>
                </div>
                <div class="pc-dl__row">
                  <dt>Категория</dt>
                  <dd>{{ categoryLabel(result.status.category) }}</dd>
                </div>
                <div v-if="result.status.source" class="pc-dl__row">
                  <dt>Источник</dt>
                  <dd>{{ sourceLabel(result.status.source) }}</dd>
                </div>
              </dl>
              <p v-if="result.status.active === null" class="pc-section__note">
                Статус ЕГРЮЛ в MVP не заявляется: наличие в МСП не означает, что организация действующая.
              </p>
            </section>

            <section class="pc-section" aria-labelledby="pc-sec-msp">
              <h3 id="pc-sec-msp" class="pc-section__title">МСП</h3>
              <template v-if="result.msp?.available">
                <dl class="pc-dl">
                  <div class="pc-dl__row">
                    <dt>Категория</dt>
                    <dd>{{ categoryLabel(result.msp.category) }}</dd>
                  </div>
                  <div class="pc-dl__row">
                    <dt>Включено</dt>
                    <dd>{{ formatDate(result.msp.included_date) }}</dd>
                  </div>
                  <div class="pc-dl__row">
                    <dt>Обновление</dt>
                    <dd>{{ result.msp.renew ? 'есть' : 'нет' }}</dd>
                  </div>
                </dl>
              </template>
              <p v-else class="pc-empty">нет данных</p>
            </section>

            <section class="pc-section" aria-labelledby="pc-sec-finance">
              <h3 id="pc-sec-finance" class="pc-section__title">Финансы</h3>
              <template v-if="result.finance?.available && financeRows.length">
                <div class="pc-table-wrap">
                  <table class="pc-table">
                    <thead>
                      <tr>
                        <th scope="col">Год</th>
                        <th scope="col">Выручка</th>
                        <th scope="col">Расходы</th>
                        <th scope="col">Прибыль</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="year in financeRows" :key="year.year">
                        <th scope="row">{{ year.year }}</th>
                        <td>{{ formatMoney(financeIncome(year)) }}</td>
                        <td>{{ formatMoney(year.expense) }}</td>
                        <td :class="{ 'pc-negative': (year.profit ?? 0) < 0 }">{{ formatMoney(year.profit) }}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p v-if="result.finance.source" class="pc-section__note">Источник: {{ sourceLabel(result.finance.source) }}</p>
              </template>
              <p v-else class="pc-empty">нет данных</p>
            </section>

            <section class="pc-section" aria-labelledby="pc-sec-taxes">
              <h3 id="pc-sec-taxes" class="pc-section__title">Налоги и спецрежимы</h3>
              <template v-if="result.taxes?.available">
                <dl class="pc-dl">
                  <div class="pc-dl__row">
                    <dt>Год</dt>
                    <dd>{{ result.taxes.year ?? '—' }}</dd>
                  </div>
                  <div class="pc-dl__row">
                    <dt>Уплачено</dt>
                    <dd>{{ formatMoney(result.taxes.total) }}</dd>
                  </div>
                  <div v-for="row in taxTypeRows" :key="row.key" class="pc-dl__row">
                    <dt>{{ row.label }}</dt>
                    <dd>{{ formatMoney(row.value) }}</dd>
                  </div>
                  <div class="pc-dl__row">
                    <dt>Спецрежимы</dt>
                    <dd>{{ result.taxes.tax_modes?.length ? result.taxes.tax_modes.map(taxModeLabel).join(', ') : 'не указаны' }}</dd>
                  </div>
                </dl>
              </template>
              <p v-else class="pc-empty">нет данных</p>
            </section>

            <section class="pc-section" aria-labelledby="pc-sec-headcount">
              <h3 id="pc-sec-headcount" class="pc-section__title">Численность</h3>
              <template v-if="result.headcount?.available && result.headcount.count !== null && result.headcount.count !== undefined">
                <p class="pc-big-number">{{ formatNumber(result.headcount.count) }}<span>чел.</span></p>
                <p v-if="result.headcount.year" class="pc-section__note">Среднесписочная численность за {{ result.headcount.year }} год</p>
              </template>
              <p v-else class="pc-empty">нет данных</p>
            </section>

            <section class="pc-section" aria-labelledby="pc-sec-debt">
              <h3 id="pc-sec-debt" class="pc-section__title">Налоговый долг</h3>
              <template v-if="result.debt?.available">
                <p class="pc-big-number" :class="{ 'pc-negative': (result.debt.total ?? 0) > 0 }">{{ formatMoney(result.debt.total) }}</p>
                <dl class="pc-dl">
                  <div class="pc-dl__row">
                    <dt>Налог</dt>
                    <dd>{{ formatMoney(result.debt.tax) }}</dd>
                  </div>
                  <div class="pc-dl__row">
                    <dt>Пени</dt>
                    <dd>{{ formatMoney(result.debt.penalty) }}</dd>
                  </div>
                  <div class="pc-dl__row">
                    <dt>Штрафы</dt>
                    <dd>{{ formatMoney(result.debt.fine) }}</dd>
                  </div>
                  <div class="pc-dl__row">
                    <dt>На дату</dt>
                    <dd>{{ formatDate(result.debt.as_of) }}</dd>
                  </div>
                </dl>
              </template>
              <p v-else class="pc-empty">нет данных</p>
              <p class="pc-section__note">Отсутствие записи в реестре должников не означает отсутствие долга.</p>
            </section>

            <section class="pc-section" aria-labelledby="pc-sec-identity">
              <h3 id="pc-sec-identity" class="pc-section__title">Идентификация</h3>
              <dl class="pc-dl">
                <div class="pc-dl__row">
                  <dt>Тип</dt>
                  <dd>{{ result.identity.type === 'INDIVIDUAL' ? 'ИП' : 'Юрлицо' }}</dd>
                </div>
                <div class="pc-dl__row">
                  <dt>ОПФ</dt>
                  <dd>{{ result.identity.opf || '—' }}</dd>
                </div>
                <div class="pc-dl__row">
                  <dt>Регион</dt>
                  <dd>{{ result.identity.region || '—' }}</dd>
                </div>
                <div class="pc-dl__row pc-dl__row--wide">
                  <dt>ОКВЭД</dt>
                  <dd>{{ result.identity.okved || '—' }}</dd>
                </div>
              </dl>
            </section>
          </div>

          <section v-if="hasPaidSections" class="pc-pro" aria-labelledby="pc-pro-title">
            <div class="pc-pro__head">
              <div>
                <h2 id="pc-pro-title" class="pc-pro__title">Данные PRO</h2>
                <p class="pc-pro__lead">
                  ЕГРЮЛ, связи, риск-флаги ФНС, история, финансы, санкции, ЦБ,
                  проверки, суды, ФССП, лицензии и контакты — блоки, которые
                  требуют платного источника.
                </p>
              </div>
              <span class="pc-badge" :class="paidSectionsLocked ? 'pc-badge--pro-locked' : 'pc-badge--pro'">
                {{ paidSectionsLocked ? 'Закрыто в бесплатном' : 'PRO активен' }}
              </span>
            </div>

            <div class="pc-pro__grid">
              <article
                v-for="section in paidSectionRows"
                :key="section.key"
                class="pc-pro-card"
                :class="{ 'pc-pro-card--locked': section.locked }"
              >
                <div class="pc-pro-card__head">
                  <h3 class="pc-pro-card__title">{{ section.title }}</h3>
                  <span v-if="section.locked" class="pc-pro-card__lock" aria-hidden="true">
                    <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                      <rect x="4" y="9" width="12" height="8" rx="2" />
                      <path d="M7 9V6.5a3 3 0 0 1 6 0V9" />
                    </svg>
                  </span>
                  <span v-else class="pc-badge pc-badge--pro">PRO</span>
                </div>

                <p v-if="section.preview" class="pc-pro-card__preview">{{ section.preview }}</p>

                <dl v-if="!section.locked && section.available && section.rows.length" class="pc-pro-card__dl">
                  <div v-for="row in section.rows" :key="row.label" class="pc-pro-card__dl-row">
                    <dt>{{ row.label }}</dt>
                    <dd>{{ row.value }}</dd>
                  </div>
                </dl>

                <NuxtLink v-if="section.locked" :to="upgradeUrl" class="pc-pro-card__cta">
                  Открыть в PRO
                  <span class="visually-hidden"> — {{ section.title }}</span>
                  <span aria-hidden="true">→</span>
                </NuxtLink>
                <p v-else class="pc-pro-card__state" :class="{ 'pc-pro-card__state--ok': section.available && section.rows.length }">
                  <template v-if="section.available && section.rows.length">
                    Доступно по вашему тарифу
                    <template v-if="section.updatedAt"> · {{ formatDate(section.updatedAt) }}</template>
                  </template>
                  <template v-else-if="section.available">
                    Нет данных по доступным источникам
                    <template v-if="section.updatedAt"> · {{ formatDate(section.updatedAt) }}</template>
                  </template>
                  <template v-else>
                    Нет данных{{ section.reason ? `: ${section.reason}` : ' — источник не ответил' }}
                  </template>
                </p>
              </article>
            </div>

            <div v-if="paidSectionsLocked" class="pc-upsell">
              <div class="pc-upsell__text">
                <h3 class="pc-upsell__title">Чем PRO отличается от бесплатной проверки</h3>
                <div class="pc-upsell__compare">
                  <div>
                    <p class="pc-upsell__label">Бесплатно</p>
                    <ul class="pc-upsell__list">
                      <li>Идентификация и реестр МСП</li>
                      <li>Финансы, налоги, численность</li>
                      <li>Налоговый долг и базовые риски</li>
                    </ul>
                  </div>
                  <div>
                    <p class="pc-upsell__label pc-upsell__label--pro">PRO</p>
                    <ul class="pc-upsell__list">
                      <li>Всё из бесплатной проверки</li>
                      <li>ЕГРЮЛ, связи, риск-флаги, история</li>
                      <li>Санкции, ЦБ, проверки, суды, ФССП</li>
                      <li>Банкротство, лицензии, контакты</li>
                    </ul>
                  </div>
                </div>
                <p class="pc-upsell__note">
                  PRO Start — 100 проверок в месяц, PRO Business — 500.
                  Разовая проверка — 15 ₽.
                </p>
              </div>
              <div class="pc-upsell__actions">
                <NuxtLink :to="upgradeUrl" class="pc-btn pc-btn--primary">Открыть в PRO</NuxtLink>
                <NuxtLink to="/pricing" class="pc-btn pc-btn--secondary">Сравнить тарифы</NuxtLink>
              </div>
            </div>
          </section>

          <section class="pc-completeness" aria-labelledby="pc-completeness-title">
            <div class="pc-completeness__head">
              <h3 id="pc-completeness-title" class="pc-section__title">Полнота данных</h3>
              <span class="pc-completeness__score">{{ completenessPercent }}%</span>
            </div>
            <div class="pc-progress" role="progressbar" :aria-valuenow="completenessPercent" aria-valuemin="0" aria-valuemax="100" :aria-label="`Полнота данных ${completenessPercent}%`">
              <span class="pc-progress__fill" :style="{ width: `${completenessPercent}%` }" />
            </div>
            <div class="pc-completeness__grid">
              <div>
                <h4 class="pc-completeness__label">Доступно</h4>
                <ul class="pc-tags">
                  <li v-for="name in result.completeness.available" :key="name" class="pc-tag pc-tag--on">{{ sourceLabel(name) }}</li>
                </ul>
              </div>
              <div>
                <h4 class="pc-completeness__label">Нет в MVP</h4>
                <ul class="pc-tags">
                  <li v-for="name in result.completeness.missing" :key="name" class="pc-tag">{{ sourceLabel(name) }}</li>
                </ul>
              </div>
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

          <div class="pc-disclaimer">
            <strong>Важно.</strong>
            {{ result.disclaimer || 'Не является юридическим заключением; данные носят справочный характер.' }}
          </div>
        </article>
      </div>

      <section class="pc-about" aria-labelledby="pc-about-title">
        <h2 id="pc-about-title" class="pc-about__title">Что показывает проверка</h2>
        <div class="pc-about__grid">
          <div class="pc-about__item">
            <h3>Бесплатные источники</h3>
            <p>Реестр МСП, бухгалтерская отчётность, уплаченные налоги, спецрежимы, численность и налоговая задолженность.</p>
          </div>
          <div class="pc-about__item">
            <h3>Честный риск-профиль</h3>
            <p>Правила версионируются, каждый риск содержит источник и evidence. Нет данных — значит «нет данных», а не ноль.</p>
          </div>
          <div class="pc-about__item">
            <h3>Что ещё будет</h3>
            <p>ЕГРЮЛ, суды, ФССП, банкротство и санкции — отдельные фазы. Контракт уже готов к их добавлению.</p>
          </div>
        </div>
      </section>

      <section class="pc-cta" aria-labelledby="pc-cta-title">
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
  max-width: 820px;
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
  font-size: clamp(2.1rem, 4vw, 3.1rem);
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

/* ═══════════ Форма ═══════════ */
.pc-panel {
  max-width: 860px;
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

.pc-input {
  flex: 1;
  min-width: 0;
  height: 50px;
  padding: 0 16px;
  font-family: inherit;
  font-size: 16px;
  font-weight: 600;
  color: var(--text);
  background: var(--bg);
  border: 1px solid var(--line-strong);
  border-radius: 10px;
  outline: none;
  font-variant-numeric: tabular-nums;
  transition: border-color var(--dur-fast) ease;
}

.pc-input::placeholder {
  color: var(--text-mute);
  font-weight: 500;
}

.pc-input:focus {
  border-color: var(--brand);
  outline: 2px solid var(--brand);
  outline-offset: 1px;
}

.pc-input:disabled {
  background: var(--bg-subtle);
  cursor: wait;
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
  background: transparent;
  border: 1px solid transparent;
  border-radius: 7px;
  cursor: pointer;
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
  border-radius: 999px;
  border: 1px solid transparent;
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

/* ═══════════ Состояния ═══════════ */
.pc-state {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  max-width: 860px;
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

/* ═══════════ Карточка ═══════════ */
.pc-card {
  max-width: 1080px;
  margin: 0 auto;
  overflow: hidden;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 18px;
  box-shadow: var(--shadow-md);
}

.pc-card__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  padding: 16px 22px;
  background: var(--bg-subtle);
  border-bottom: 1px solid var(--line);
}

.pc-card__badges {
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

.pc-identity {
  padding: 20px 22px 0;
}

.pc-identity__name {
  overflow-wrap: anywhere;
  font-size: clamp(1.4rem, 2.6vw, 1.9rem);
  font-weight: 800;
  line-height: 1.18;
  letter-spacing: -0.02em;
  color: var(--text);
}

.pc-identity__meta {
  margin-top: 5px;
  font-size: 14px;
  line-height: 1.45;
  color: var(--text-soft);
}

.pc-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 12px;
}

.pc-chip {
  padding: 3px 9px;
  font-size: 12px;
  font-weight: 700;
  color: var(--text-soft);
  background: var(--bg-muted);
  border-radius: 999px;
  font-variant-numeric: tabular-nums;
}

/* ═══════════ Риски ═══════════ */
.pc-risk {
  margin: 18px 22px 0;
  padding: 16px 18px;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-left-width: 4px;
  border-radius: 12px;
}

.pc-risk--ok { border-left-color: var(--ok); }
.pc-risk--warn { border-left-color: var(--warn); }
.pc-risk--bad { border-left-color: var(--bad); }
.pc-risk--neutral { border-left-color: var(--line-strong); }

.pc-risk__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.pc-risk__title {
  font-size: 16px;
  font-weight: 800;
  color: var(--text);
}

.pc-risk__desc {
  margin-top: 4px;
  font-size: 14px;
  line-height: 1.5;
  color: var(--text-soft);
}

.pc-risk__empty {
  margin-top: 10px;
  font-size: 14px;
  line-height: 1.5;
  color: var(--ok);
  font-weight: 600;
}

.pc-risks {
  display: grid;
  gap: 10px;
  margin: 14px 0 0;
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

/* ═══════════ Секции ═══════════ */
.pc-sections {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  padding: 18px 22px 0;
}

.pc-section {
  min-width: 0;
  padding: 14px 16px;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: 12px;
}

.pc-section__title {
  margin-bottom: 8px;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--text-mute);
}

.pc-dl {
  display: grid;
  gap: 7px;
  margin: 0;
}

.pc-dl__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
  align-items: baseline;
}

.pc-dl__row--wide {
  grid-template-columns: minmax(0, 1fr);
}

.pc-dl dt {
  font-size: 12px;
  line-height: 1.35;
  color: var(--text-mute);
}

.pc-dl dd {
  margin: 0;
  overflow-wrap: anywhere;
  font-size: 13.5px;
  font-weight: 700;
  line-height: 1.35;
  color: var(--text);
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.pc-dl__row--wide dd {
  text-align: left;
}

.pc-empty {
  padding: 6px 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-mute);
}

.pc-section__note {
  margin-top: 8px;
  font-size: 11.5px;
  line-height: 1.45;
  color: var(--text-mute);
}

.pc-big-number {
  font-size: 24px;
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

.pc-table-wrap {
  overflow-x: auto;
}

.pc-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

.pc-table th,
.pc-table td {
  padding: 6px 6px 6px 0;
  text-align: right;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.pc-table thead th {
  padding-bottom: 4px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: var(--text-mute);
  border-bottom: 1px solid var(--line);
}

.pc-table tbody th {
  text-align: left;
  font-weight: 700;
  color: var(--text);
}

.pc-table tbody td {
  color: var(--text-soft);
}

/* ═══════════ PRO-блоки ═══════════ */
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

.pc-pro {
  margin: 18px 22px 0;
  padding: 16px 18px;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 12px;
}

.pc-pro__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px 16px;
}

.pc-pro__title {
  font-size: 16px;
  font-weight: 800;
  line-height: 1.25;
  color: var(--text);
}

.pc-pro__lead {
  max-width: 70ch;
  margin-top: 4px;
  font-size: 13px;
  line-height: 1.5;
  color: var(--text-soft);
}

.pc-pro__grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  align-items: start;
  margin-top: 14px;
}

.pc-pro-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 12px 14px;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: 10px;
}

.pc-pro-card--locked {
  border-style: dashed;
}

.pc-pro-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.pc-pro-card__title {
  font-size: 13.5px;
  font-weight: 800;
  line-height: 1.3;
  color: var(--text);
}

.pc-pro-card__lock {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 28px;
  height: 28px;
  color: var(--text-mute);
  background: var(--bg-muted);
  border: 1px solid var(--line);
  border-radius: 8px;
}

.pc-pro-card__preview {
  flex: 1;
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--text-soft);
}

.pc-pro-card__dl {
  display: grid;
  gap: 6px;
  margin: 0;
}

.pc-pro-card__dl-row {
  display: grid;
  gap: 1px;
}

.pc-pro-card__dl dt {
  font-size: 11px;
  line-height: 1.3;
  color: var(--text-mute);
}

.pc-pro-card__dl dd {
  margin: 0;
  overflow-wrap: anywhere;
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--text);
}

.pc-pro-card__cta {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 5px;
  min-height: 34px;
  margin-top: 2px;
  font-size: 13px;
  font-weight: 700;
  color: var(--brand);
  text-decoration: none;
}

.pc-pro-card__cta:hover {
  color: var(--brand-hover);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.pc-pro-card__state {
  font-size: 12px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--text-mute);
}

.pc-pro-card__state--ok {
  color: var(--ok);
}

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
  border-radius: 10px;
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
.pc-completeness {
  margin: 18px 22px 0;
  padding: 16px 18px;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 12px;
}

.pc-completeness__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}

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
  margin: 18px 22px 22px;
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
  max-width: 1080px;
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
  max-width: 1080px;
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

@media (max-width: 900px) {
  .pc-sections {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .pc-pro__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .pc-about__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 700px) {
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
  }

  .pc-sections,
  .pc-pro__grid,
  .pc-about__grid,
  .pc-completeness__grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .pc-sections {
    padding-right: 16px;
    padding-left: 16px;
  }

  .pc-identity,
  .pc-risk,
  .pc-pro,
  .pc-completeness,
  .pc-disclaimer {
    margin-right: 16px;
    margin-left: 16px;
  }

  .pc-identity {
    padding-right: 0;
    padding-left: 0;
  }

  .pc-card__head {
    padding-right: 16px;
    padding-left: 16px;
  }

  .pc-card__checked {
    text-align: left;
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

@keyframes pc-spin {
  to { transform: rotate(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .pc-spinner {
    animation: none;
  }

  .pc-input,
  .pc-btn,
  .pc-example {
    transition: none;
  }
}
</style>
