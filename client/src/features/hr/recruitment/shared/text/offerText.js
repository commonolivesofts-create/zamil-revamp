// OFFER_TEXT: part of the HR recruitment screen text, split per screen so each page downloads only
// its own strings. See ../hrRecruitmentText.js for the conventions.

export const OFFER_TEXT = Object.freeze({
  title: 'Employment Offer',
  tabNames: Object.freeze(['Candidate & offer details', 'Compensation & terms', 'Review']),
  tabHints: Object.freeze({ done: 'Done', open: 'To do' }),
  primary: 'Save offer',
  final: 'Save offer',
  duplicateOfferWarning:
    'An offer already exists for this interview. Review it before saving; you can still save.',
  duplicateOfferCheckUnavailable: 'Could not check whether this interview already has an offer.',
  status: Object.freeze({
    INCOMPLETE: 'Incomplete',
    DRAFT: 'Draft',
    SENT: 'Sent',
    ACCEPTED: 'Accepted by candidate',
    COMPLETED: 'Completed',
  }),
  labels: Object.freeze({
    position: 'Position offered',
    date: 'Offer date',
    division: 'Business unit',
    salutation: 'Title',
    nameEn: 'Name (English)',
    nameAr: 'Name (Arabic)',
    comments: 'Comments',
    intNo: 'Assessment no.',
    reqNo: 'Requisition no.',
    applicant: 'Applicant / signatory',
    english: (label) => `${label} (English)`,
    arabic: (label) => `${label} (Arabic)`,
  }),
  placeholders: Object.freeze({
    position: 'Store Keeper',
    nameEn: 'Full name as in passport',
    nameAr: 'الاسم بالعربية',
    money: 'Amount, e.g. 4500',
    text: 'Benefit in English',
    arabic: 'المزايا بالعربية',
    comments: 'Notes for this offer',
  }),
  sentence: Object.freeze({
    before: 'We are pleased to offer you the position of',
    after: 'with the following terms & conditions.',
  }),
  salutations: Object.freeze({ MR: 'Mr.', MS: 'Ms.' }),
  // Tab headings are read by screen readers only: the active tab already shows the name.
  heads: Object.freeze([
    Object.freeze({ title: 'Candidate & offer details' }),
    Object.freeze({
      title: 'Compensation & terms',
      desc: 'Complete the package and employment terms. A lookup selection fills both languages; Arabic text can also be edited.',
    }),
    Object.freeze({ title: 'Review employment offer' }),
  ]),
  auto: Object.freeze({
    on: 'AUTO',
    off: 'MANUAL',
    title: 'Arabic fills itself from English',
  }),
  perMonth: (currency) => `${currency} / month`,
  errors: Object.freeze({
    position: 'Position is required',
    nameEn: 'Candidate name is required',
    basic: 'Basic salary is required',
    start: 'Starting date is required',
    date: 'Offer date is required',
    division: 'Choose a business unit',
    intNo: 'Interview assessment number is required',
  }),
  checks: Object.freeze({
    position: 'position',
    nameEn: 'candidate name',
    basic: 'basic salary',
    start: 'starting date',
  }),
  letter: Object.freeze({
    side: 'Live letter',
    languages: 'Letter language',
    label: 'Offer letter preview',
    brand: 'Zamil Plastics',
    kind: 'EMPLOYMENT OFFER',
    title: 'Employment Offer',
    date: 'Date:',
    format: 'Format:',
    to: 'To:',
    offer: 'We are pleased to offer you the position of',
    terms: 'with the following terms & conditions.',
    number: '#',
    description: 'Description',
    benefits: 'Benefits',
    comments: 'Comments:',
    placeholders: Object.freeze({
      date: '[date]',
      name: '[candidate name]',
      position: '[position]',
    }),
    applicant: 'Applicant',
  }),
  letterAr: Object.freeze({
    title: 'عرض وظيفي',
    date: 'التاريخ:',
    to: 'إلى/',
    mr: 'السيد',
    ms: 'السيدة',
    offer: 'يسرنا أن نعرض عليكم وظيفة',
    terms: 'وفق الشروط والأحكام التالية.',
    number: 'م',
    description: 'الوصف',
    benefits: 'المزايا',
    placeholders: Object.freeze({
      date: '[التاريخ]',
      name: '[الاسم]',
      position: '[الوظيفة]',
    }),
  }),
  languages: Object.freeze([
    Object.freeze(['en', 'EN']),
    Object.freeze(['bi', 'Both']),
    Object.freeze(['ar', 'عربي']),
  ]),
  acceptEn:
    'Please signify your acceptance by signing this offer and return copy to our Administration department to finalize required procedure.',
  acceptAr:
    'الرجاء من المتقدم على الوظيفة توقيع هذا العرض الوظيفي وإرساله إلى إدارة الشؤون الإدارية لإنهاء الإجراءات الأخرى.',
  sign: Object.freeze({
    notSigned: 'Not signed',
    sign: 'Sign',
    remove: 'Remove signature',
  }),
  package: Object.freeze({
    label: (currency, total) => `Monthly package ${currency} ${total}`,
    monthly: 'Monthly package',
    yearly: (currency, total) => `${currency} ${total} a year`,
    empty: 'Enter amounts to see the total',
    parts: Object.freeze(['Basic', 'Housing', 'Transport']),
  }),
  orbitReady: 'Required offer details are complete. Save the offer.',
  saved: (number) => (number ? `Offer record ${number} saved.` : 'Offer saved.'),
  deleted: 'Employment offer deleted.',
  deleteTitle: 'Delete this offer?',
  deleteBody: 'This employment offer will be permanently deleted.',
  deleteAction: 'Delete offer',
  report: Object.freeze({
    title: 'Offer report',
    subtitle: 'Employment offers you can access.',
    heading: 'Offers',
    tool: 'Form',
    newOffer: 'New offer',
    filters: Object.freeze({
      search: 'Search candidate, position or number',
      from: 'Offer date from',
      to: 'Offer date to',
    }),
    columns: Object.freeze({
      number: 'Offer no.',
      candidate: 'Candidate',
      position: 'Position',
      requisition: 'Requisition no.',
      date: 'Offer date',
      status: 'Status',
    }),
    overview: Object.freeze({
      momentum: 'Offer momentum',
      lastWeek: 'in the last 7 days',
      previousWeek: 'prior 7 days',
      year: 'Year to date',
      thisYear: (year) => `${year} so far`,
      lastYear: (year) => `${year} same period`,
      yearNote: (delta) =>
        delta === 0
          ? 'Level with last year'
          : `${Math.abs(delta)} ${delta > 0 ? 'more' : 'fewer'} than last year`,
      calendar: 'Last 12 months',
      busiest: (month, count) => `Busiest: ${month} (${count})`,
    }),
    breakdown: Object.freeze({
      date: 'Offer date',
      week: 'Last 7 days',
      month: 'Last 30 days',
      quarter: 'Last 90 days',
      year: 'This year',
    }),
    empty: 'No offers match these filters.',
    detail: Object.freeze({ open: 'Open offer' }),
    // The saved letter shown when a row opens the drawer.
    preview: Object.freeze({
      label: 'Offer letter',
      loading: 'Loading the saved letter…',
      failed: 'The saved letter could not be loaded.',
      retry: 'Retry',
    }),
  }),
  // Benefit rows: English and Arabic descriptions plus quick picks (English, Arabic).
  benefits: Object.freeze({
    basic: Object.freeze({
      en: 'Basic Salary',
      ar: 'الراتب الأساسي',
      picks: Object.freeze([]),
    }),
    housing: Object.freeze({
      en: 'Housing Allowance',
      ar: 'بدل السكن',
      picks: Object.freeze([Object.freeze(['Company accommodation', 'سكن من الشركة'])]),
    }),
    transport: Object.freeze({
      en: 'Transportation',
      ar: 'بدل النقل',
      picks: Object.freeze([Object.freeze(['Company transport', 'نقل من الشركة'])]),
    }),
    vacation: Object.freeze({
      en: 'Annual Vacation',
      ar: 'الإجازة السنوية',
      picks: Object.freeze([
        Object.freeze(['21 days per year', '٢١ يوماً في السنة']),
        Object.freeze(['30 days per year', '٣٠ يوماً في السنة']),
      ]),
    }),
    ticket: Object.freeze({
      en: 'Ticket',
      ar: 'تذاكر الإجازة',
      picks: Object.freeze([
        Object.freeze(['Economy class, yearly', 'درجة سياحية، سنوياً']),
        Object.freeze(['Economy class, every 2 years', 'درجة سياحية، كل سنتين']),
      ]),
    }),
    medical: Object.freeze({
      en: 'Medical',
      ar: 'العلاج',
      picks: Object.freeze([
        Object.freeze(['As per company policy', 'حسب سياسة الشركة']),
        Object.freeze(['Employee and family', 'للموظف وعائلته']),
      ]),
    }),
    contract: Object.freeze({
      en: 'Contract Period',
      ar: 'مدة العقد',
      picks: Object.freeze([
        Object.freeze(['1 year', 'سنة واحدة']),
        Object.freeze(['2 years', 'سنتان']),
      ]),
    }),
    start: Object.freeze({
      en: 'Approximate Starting Date',
      ar: 'تاريخ بدء العمل المتوقع',
      picks: Object.freeze([]),
    }),
    probation: Object.freeze({
      en: 'Probationary Period',
      ar: 'فترة التجربة',
      default: Object.freeze({
        en: '3 months with the possibility to be extend to 6 Months.',
        ar: 'ثلاثة أشهر مع قابلية تمديدها إلى ستة أشهر.',
      }),
      picks: Object.freeze([
        Object.freeze(['3 months', '٣ أشهر']),
        Object.freeze(['6 months', '٦ أشهر']),
      ]),
    }),
  }),
  // Arabic amount wording: "<amount> <currency> شهرياً".
  currencyAr: Object.freeze({ SAR: 'ريال سعودي' }),
  monthlyAr: 'شهرياً',
  monthlyEn: 'per month',
})

// The recruitment report layout (InsightReport) and its overview cards.
