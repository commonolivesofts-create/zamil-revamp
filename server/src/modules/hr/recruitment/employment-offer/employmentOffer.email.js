import { escapeHtml } from '../../../../shared/utils/html.js';
import {
  designTokens,
  dsAlert,
  dsButton,
  dsGap,
  dsGroup,
  dsKv,
  dsMuted,
  dsText,
  dsTitle,
  wrapDesignSystemEmail,
} from '../../../workflow-manager-v2/templates/emailDesignSystem.js';

/*
 * The offer letter e-mailed to the candidate when HR marks an employment offer as sent. Composed
 * on the server from the saved offer (never from client HTML); every value is HTML-escaped. The
 * terms are shown in English with the Arabic wording beside them where the offer has it.
 */

const present = (value) => value !== undefined && value !== null && String(value).trim() !== '';

/** [English label, Arabic label, value, Arabic value] rows of the offer terms that have a value. */
function termRows(header, line) {
  const rows = [
    ['Position', 'المسمى الوظيفي', header.position, null],
    ['Basic salary', 'الراتب الأساسي', line?.basicSalary, line?.basicSalaryAr],
    ['Housing allowance', 'بدل السكن', line?.housingAllowance, line?.housingAllowanceAr],
    ['Transportation', 'بدل المواصلات', line?.transportation, line?.transportationAr],
    ['Annual vacation', 'الإجازة السنوية', line?.annualVacation, line?.annualVacationAr],
    ['Ticket', 'التذاكر', line?.ticket, line?.ticketAr],
    ['Medical', 'التأمين الطبي', line?.medical, line?.medicalAr],
    ['Contract period', 'مدة العقد', line?.contractPeriod, line?.contractPeriodAr],
    [
      'Approximate starting date',
      'تاريخ المباشرة التقريبي',
      line?.approximateStartingDate,
      line?.approximateStartingDateAr,
    ],
    ['Probationary period', 'فترة التجربة', line?.probationaryPeriod, line?.probationaryPeriodAr],
  ];
  return rows.filter(([, , value, valueAr]) => present(value) || present(valueAr));
}

/**
 * @returns {{ subject: string, text: string, html: string }}
 */
export function composeOfferEmail({ header, line, offerNumber, acceptByDate, acceptUrl = null }) {
  const name = [header.to, header.employeeName].filter(present).join(' ');
  const rows = termRows(header, line);
  const subject = `Employment offer ${offerNumber} – ${header.position}`;

  const text = [
    `Dear ${name},`,
    '',
    `We are pleased to offer you the position of ${header.position}. The terms of the offer are:`,
    '',
    ...rows.map(([label, , value, valueAr]) =>
      `${label}: ${present(value) ? value : ''}${present(valueAr) ? ` (${valueAr})` : ''}`.trim(),
    ),
    ...(present(line?.comment) ? ['', `Notes: ${line.comment}`] : []),
    '',
    `Please confirm your acceptance by ${acceptByDate}.`,
    ...(acceptUrl ? [`Accept the offer: ${acceptUrl}`] : []),
    `Offer reference: ${offerNumber}`,
    '',
    'Human Resources',
  ].join('\n');

  // Same Zamil header, footer, colours and building blocks as the Workflow Manager V2 e-mails.
  const c = designTokens();
  const nameAr = [header.toArabic, header.employeeNameAr].filter(present).join(' ');
  const termValue = (value, valueAr) =>
    [
      present(value) ? escapeHtml(value) : '',
      present(valueAr)
        ? `<span dir="rtl" lang="ar" style="display:block;font-weight:400;color:${c.secondaryText};">${escapeHtml(valueAr)}</span>`
        : '',
    ]
      .filter(Boolean)
      .join('');
  const body =
    dsTitle(c, `Employment offer – ${escapeHtml(header.position)}`, 18) +
    dsGap(4) +
    dsMuted(c, `Offer reference ${escapeHtml(offerNumber)}`) +
    dsGap(16) +
    dsText(c, `Dear ${escapeHtml(name)},`) +
    (nameAr
      ? dsGap(4) +
        dsText(c, `عزيزي/عزيزتي ${escapeHtml(nameAr)}،`, 'direction:rtl;text-align:right;')
      : '') +
    dsGap(10) +
    dsText(
      c,
      `We are pleased to offer you the position of <strong>${escapeHtml(header.position)}</strong>. The terms of the offer are below.`,
    ) +
    dsGap(16) +
    dsGroup(
      c,
      'Offer terms',
      dsKv(
        c,
        rows.map(([label, labelAr, value, valueAr]) => [
          `${label} / ${labelAr}`,
          termValue(value, valueAr),
        ]),
      ),
    ) +
    (present(line?.comment)
      ? dsGap(16) + dsGroup(c, 'Notes', dsText(c, escapeHtml(line.comment)))
      : '') +
    dsGap(16) +
    dsAlert(
      c,
      'info',
      'Please respond by ' + acceptByDate,
      'Confirm your acceptance before this date. After it, the offer link expires.',
    ) +
    (acceptUrl ? dsGap(16) + dsButton(c, 'Accept offer', acceptUrl, 'primary') : '') +
    dsGap(16) +
    dsText(c, 'Human Resources');

  const html = wrapDesignSystemEmail(
    body,
    {},
    {
      preheader: subject,
      // The candidate's Accept link works without signing in, so the workflow "Links require
      // sign-in" sentence is left out.
      footerNotice: 'This is an automated email. Please do not reply directly.',
    },
  );

  return { subject, text, html };
}
