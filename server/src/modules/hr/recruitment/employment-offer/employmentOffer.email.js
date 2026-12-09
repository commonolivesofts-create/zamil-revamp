/*
 * The offer letter e-mailed to the candidate when HR marks an employment offer as sent. Composed
 * on the server from the saved offer (never from client HTML); every value is HTML-escaped. The
 * terms are shown in English with the Arabic wording beside them where the offer has it.
 */
const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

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
export function composeOfferEmail({ header, line, offerNumber, acceptByDate }) {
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
    `Offer reference: ${offerNumber}`,
    '',
    'Human Resources',
  ].join('\n');

  const tableRows = rows
    .map(
      ([label, labelAr, value, valueAr]) => `
        <tr>
          <th style="text-align:left;padding:6px 10px;border-bottom:1px solid #e5e7eb;font-weight:600">${escapeHtml(label)}</th>
          <td style="padding:6px 10px;border-bottom:1px solid #e5e7eb">${escapeHtml(value)}</td>
          <td dir="rtl" lang="ar" style="padding:6px 10px;border-bottom:1px solid #e5e7eb;text-align:right">${escapeHtml(valueAr)}</td>
          <th dir="rtl" lang="ar" style="text-align:right;padding:6px 10px;border-bottom:1px solid #e5e7eb;font-weight:600">${escapeHtml(labelAr)}</th>
        </tr>`,
    )
    .join('');

  const html = `<!doctype html>
<html><body style="font-family:Segoe UI,Arial,sans-serif;color:#111827;line-height:1.5">
  <p>Dear ${escapeHtml(name)},</p>
  ${present(header.employeeNameAr) ? `<p dir="rtl" lang="ar">عزيزي/عزيزتي ${escapeHtml([header.toArabic, header.employeeNameAr].filter(present).join(' '))}،</p>` : ''}
  <p>We are pleased to offer you the position of <strong>${escapeHtml(header.position)}</strong>. The terms of the offer are:</p>
  <table style="border-collapse:collapse;width:100%;max-width:760px;font-size:14px">${tableRows}
  </table>
  ${present(line?.comment) ? `<p><strong>Notes:</strong> ${escapeHtml(line.comment)}</p>` : ''}
  <p>Please confirm your acceptance by <strong>${escapeHtml(acceptByDate)}</strong>.</p>
  <p style="color:#6b7280;font-size:13px">Offer reference: ${escapeHtml(offerNumber)}</p>
  <p>Human Resources</p>
</body></html>`;

  return { subject, text, html };
}
