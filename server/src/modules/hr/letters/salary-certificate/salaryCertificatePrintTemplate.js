import { escapeHtml } from '../../../../shared/utils/html.js';

const FOOTER_EN = [
  'C. C. 1/1000',
  'C. R. 2050009176',
  'Paid up Capital 20,000,000.00',
  'P.O. Box 1748 - Al-Khobar 31952',
  'Head Office: Kingdom of Saudi Arabia',
  'Dammam 2nd Industrial City',
  'Tel: +966 92 000 3679',
  'Fax: +966 13 812 1477',
  'www.zamilplastic.com',
];

const FOOTER_AR = [
  'الغرفة التجارية ١/١٠٠٠',
  'السجل التجاري ٢٠٥٠٠٠٩١٧٦',
  'رأس المال المدفوع ٢٠,٠٠٠,٠٠٠.٠٠',
  'ص.ب ١٧٤٨ - الخبر ٣١٩٥٢',
  'المكتب الرئيسي: المملكة العربية السعودية',
  'الدمام المدينة الصناعية الثانية',
  'هاتف: +966 92 000 3679',
  'فاكس: +966 13 812 1477',
  'www.zamilplastic.com',
];

const EN_SALARY_LABELS = [
  'Basic Salary',
  'Housing Allowance',
  'Transportation Allowance',
  'Communication Allowance',
  'Car Allowance',
];

const escape = (value) => escapeHtml(String(value ?? ''));
const localizeDigits = (value) =>
  String(value ?? '').replace(/[0-9]/g, (digit) => '٠١٢٣٤٥٦٧٨٩'[Number(digit)]);
const display = (value, rtl) => (rtl ? localizeDigits(value) : String(value ?? ''));
const number = (value, rtl) => {
  if (value === null || value === undefined || value === '') return '—';
  const formatted = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value);
  return display(formatted, rtl);
};
const date = (value, rtl) => {
  const raw = String(value ?? '').slice(0, 10);
  const parts = raw.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return display(parts[2] + '-' + parts[1] + '-' + parts[0], rtl);
  }
  return display(value, rtl);
};

export function renderSalaryCertificatePrint(record, language = 'en') {
  const rtl = language === 'ar';
  const employee = record.employee || record;
  const labels = rtl
    ? {
        name: 'الاسم',
        nationality: 'الجنسية',
        id: 'رقم الهوية',
        employeeNo: 'رقم الموظف',
        jobTitle: 'المسمى الوظيفي',
        joiningDate: 'تاريخ التعيين',
        personal: 'بيانات الموظف',
        job: 'معلومات الوظيفة',
        salary: 'تفاصيل الراتب',
        total: 'إجمالي الراتب',
        to: 'إلى',
        title: 'شهادة راتب',
        date: 'التاريخ',
        ref: 'رقم المرجع',
      }
    : {
        name: 'Name',
        nationality: 'Nationality',
        id: 'ID / Passport No',
        employeeNo: 'Employee No',
        jobTitle: 'Job Title',
        joiningDate: 'Joining Date',
        personal: 'Personal Information',
        job: 'Job Information',
        salary: 'Salary Details',
        total: 'Total Salary',
        to: 'To',
        title: 'Salary Certificate',
        date: 'Date',
        ref: 'Ref No',
      };
  const field = (label, value) =>
    '<div class="field" dir="' +
    (rtl ? 'rtl' : 'ltr') +
    '"><b>' +
    escape(label) +
    '</b><span class="colon">:</span><span>' +
    escape(display(value || '—', rtl)) +
    '</span></div>';
  const salaryValue = (value) =>
    rtl ? number(value, true) + ' ريال' : 'SR ' + number(value, false);
  const footer = (lines) => lines.map((line) => '<span>' + escape(line) + '</span>').join('');
  const salaryRows = [
    ['basicSalary', rtl ? 'الراتب الأساسي' : EN_SALARY_LABELS[0]],
    ['housingAllowance', rtl ? 'بدل سكن' : EN_SALARY_LABELS[1]],
    ['transportAllowance', rtl ? 'بدل مواصلات' : EN_SALARY_LABELS[2]],
    ['commAllowance', rtl ? 'بدل اتصال' : EN_SALARY_LABELS[3]],
    ['carAllowance', rtl ? 'بدل سيارة' : EN_SALARY_LABELS[4]],
  ]
    .map(
      ([key, label]) =>
        '<div class="salary-row" dir="' +
        (rtl ? 'rtl' : 'ltr') +
        '"><b>' +
        escape(label) +
        '</b><span class="colon">:</span><span class="amount">' +
        escape(salaryValue(employee[key])) +
        '</span></div>',
    )
    .join('');
  const intro = rtl
    ? 'نشهد بأن الموظف المذكور أدناه يعمل لدينا وفقاً للمعلومات التالية:'
    : 'We certify that the below mentioned employee works for us according to the following information:';
  const declaration = rtl
    ? 'تم إصدار هذه الشهادة بناءً على طلبه، دون أي مسؤولية قانونية على الشركة أو الشركات التابعة لها.'
    : 'This certificate is issued upon his request, without any legal liability on the company or its affiliate.';
  const validity = rtl
    ? 'هذه الشهادة صالحة لمدة شهر واحد من تاريخ الإصدار، وأي تعديل يلغيها.'
    : 'This certificate is valid for one month from the issue date and any alteration or changes will cancel it.';
  const position =
    record.approvalPosition ||
    record.positionName ||
    (rtl ? 'مدير الموارد البشرية والشؤون الإدارية' : 'HR and Administration Manager');
  const personalRows = [
    field(labels.name, employee.name || employee.employeeName),
    field(labels.nationality, employee.nationality),
    field(labels.id, employee.nationalIdentifier),
  ].join('');
  const jobRows = [
    field(labels.employeeNo, employee.employeeNo),
    field(labels.jobTitle, employee.jobTitle),
    field(labels.joiningDate, date(employee.joiningDate, rtl)),
  ].join('');

  return `<!doctype html>
<html lang="${rtl ? 'ar' : 'en'}" dir="${rtl ? 'rtl' : 'ltr'}">
<head>
  <meta charset="utf-8">
  <title>${escape(labels.title)}</title>
  <style>
    @page { size: A4 portrait; margin: 4mm 7mm 5mm; }
    @page salary-certificate { size: A4 portrait; margin: 4mm 7mm 5mm; }
    * { box-sizing: border-box; }
    html, body { page: salary-certificate; margin: 0; padding: 0; background: #fff; color: #111; font: 10.5pt/1.24 Arial, Tahoma, sans-serif; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .sheet { display: flex; flex-direction: column; height: 275mm; min-height: 275mm; max-height: 275mm; overflow: hidden; break-inside: avoid; break-after: avoid-page; page: salary-certificate; }
    .head { display: grid; grid-template-columns: minmax(0, 1fr) 43mm minmax(0, 1fr); align-items: center; gap: 5mm; min-height: 18mm; color: #626b70; }
    .company { font: 700 11pt/1.15 'Times New Roman', serif; white-space: nowrap; }
    .company.ar { text-align: right; }
    .logo { display: block; width: 42mm; height: auto; }
    .rule { height: 2px; margin-top: 1mm; border-top: 2px solid #6b9148; border-bottom: 1px solid #a6beb3; }
    .date-row { display: flex; justify-content: space-between; gap: 8mm; margin-top: 2mm; font-size: 10pt; }
    .date-row p { margin: 0; white-space: nowrap; }
    h1 { margin: 3mm 0 0; color: #007966; font-size: 17pt; line-height: 1.1; text-align: center; }
    .recipient, .intro { margin: 3mm 0 0; font-size: 10pt; }
    .intro { margin-top: 2mm; font-size: 9.5pt; }
    section { margin-top: 2mm; break-inside: avoid; }
    h2 { display: flex; align-items: center; justify-content: center; min-height: 6.5mm; margin: 0; padding: .8mm 2mm; background: #cce4da; color: #101010; font-size: 10pt; line-height: 1.1; text-align: center; }
    .fields { padding: 1.2mm 1mm 0; }
    .field { display: grid; grid-template-columns: 34% 5% 61%; align-items: baseline; min-height: 5.8mm; font-size: 10.5pt; line-height: 1.15; }
    .field .colon { color: #007966; text-align: center; }
    .salary { padding: 1mm 1mm 0; }
    .salary-row { display: grid; grid-template-columns: 34% 5% 61%; align-items: baseline; min-height: 5.8mm; font-size: 10.5pt; line-height: 1.15; }
    .salary-row .colon { color: #007966; text-align: center; }
    .salary-row .amount { min-width: 0; white-space: nowrap; }
    .total { font-weight: 700; }
    .declaration { margin: 5mm 0 0; text-align: center; font-size: 8.5pt; }
    .signature { display: flex; flex-direction: column; align-items: center; gap: 1mm; margin-top: 30mm; text-align: center; font-size: 9.5pt; }
    .signature-rule { width: 32mm; border-top: 1px solid #111; }
    .signature strong { font-size: 11pt; }
    .validity { margin: 3mm 0 0; color: #e52323; text-align: center; font-size: 8.5pt; }
    .footer { display: grid; grid-template-columns: minmax(0, 1fr) 1px minmax(0, 1.05fr); align-items: stretch; gap: 2mm; width: 112mm; margin-left: auto; margin-top: auto; padding-top: 2mm; color: #666; font-size: 6.6pt; line-height: 1.25; }
    .footer-en, .footer-ar { display: flex; flex-direction: column; justify-content: flex-end; text-align: right; }
    .footer-rule { background: #16864f; }
    .footer-ar { font-family: Arial, Tahoma, sans-serif; }
  </style>
</head>
<body>
  <main class="sheet">
    <header class="head" dir="ltr">
      <strong class="company">Zamil Plastic Industries Co.</strong>
      <img class="logo" src="/zamil-logo.png" width="398" height="157" alt="Zamil Plastics">
      <strong class="company ar" lang="ar" dir="rtl">شركة الزامل للصناعات البلاستيكية المحدودة</strong>
    </header>
    <div class="rule"></div>
    <div class="date-row" dir="ltr"><p><b>${escape(labels.date)}:</b> ${escape(date(record.certDate, rtl))}</p><p><b>${escape(labels.ref)}:</b> ${escape(display(record.refNo, rtl))}</p></div>
    <h1>${escape(labels.title)}</h1>
    <p class="recipient" dir="${rtl ? 'rtl' : 'ltr'}"><b>${escape(labels.to)}:</b> ${escape(display(record.toEmpName, rtl))}</p>
    <p class="intro" dir="${rtl ? 'rtl' : 'ltr'}">${escape(intro)}</p>
    <section><h2>${escape(labels.personal)}</h2><div class="fields">${personalRows}</div></section>
    <section><h2>${escape(labels.job)}</h2><div class="fields">${jobRows}</div></section>
    <section><h2>${escape(labels.salary)}</h2><div class="salary">${salaryRows}<div class="salary-row total" dir="${rtl ? 'rtl' : 'ltr'}"><b>${escape(labels.total)}</b><span class="colon">:</span><span class="amount">${escape(salaryValue(employee.totalSalary))}</span></div></div></section>
    <p class="declaration">${escape(declaration)}</p>
    <div class="signature"><span class="signature-rule"></span><strong>${escape(display(record.approvalName, rtl))}</strong><span>${escape(position)}</span></div>
    <p class="validity">${escape(validity)}</p>
    <footer class="footer" dir="ltr"><div class="footer-en">${footer(FOOTER_EN)}</div><span class="footer-rule"></span><div class="footer-ar" lang="ar" dir="rtl">${footer(FOOTER_AR)}</div></footer>
  </main>
</body>
</html>`;
}
