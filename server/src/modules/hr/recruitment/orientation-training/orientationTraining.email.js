import { escapeHtml } from '../../../../shared/utils/html.js';
import {
  designTokens,
  dsGap,
  dsGroup,
  dsKv,
  dsMuted,
  dsText,
  dsTitle,
  wrapDesignSystemEmail,
} from '../../../workflow-manager-v2/templates/emailDesignSystem.js';

const present = (value) => value !== undefined && value !== null && String(value).trim() !== '';

const dateSpan = (fromDate, toDate) => {
  if (present(fromDate) && present(toDate) && fromDate !== toDate) return `${fromDate} – ${toDate}`;
  return fromDate || toDate || 'Not specified';
};

const timeSpan = (timeFrom, timeTo) => {
  const short = (value) => (present(value) ? String(value).slice(0, 5) : '');
  const from = short(timeFrom);
  const to = short(timeTo);
  if (from && to) return `${from} – ${to}`;
  return from || to || null;
};

/**
 * Composes an email notifying affected participants when an orientation activity is postponed
 * to a new date.
 * @returns {{ subject: string, text: string, html: string }}
 */
export function composePostponeEmail({
  activity,
  previousFromDate,
  previousToDate,
  fromDate,
  toDate,
  remarks = null,
  actedByName = null,
}) {
  const activityName = activity.activity || 'Orientation activity';
  const ref = activity.reference ? ` (${activity.reference})` : '';
  const subject = `Orientation activity postponed – ${activityName}${ref}`;
  const newSchedule = dateSpan(fromDate, toDate);
  const oldSchedule = present(previousFromDate) ? dateSpan(previousFromDate, previousToDate) : null;
  const sessionTime = timeSpan(activity.timeFrom, activity.timeTo);

  const details = [
    ['Activity', activityName],
    ...(present(activity.empname) ? [['Employee', activity.empname]] : []),
    ...(present(activity.reference) ? [['Orientation reference', activity.reference]] : []),
    ...(oldSchedule ? [['Previous date', oldSchedule]] : []),
    ['New postponed date', newSchedule],
    ...(sessionTime ? [['Session time', sessionTime]] : []),
    ...(present(activity.departmentHead)
      ? [['Trainer / Department head', activity.departmentHead]]
      : []),
    ...(present(actedByName) ? [['Updated by', actedByName]] : []),
    ...(present(remarks) ? [['Note', remarks]] : []),
  ];

  const text = [
    `Hello,`,
    '',
    `The orientation activity "${activityName}" has been postponed to ${newSchedule}.`,
    '',
    ...details.map(([label, value]) => `${label}: ${value}`),
    '',
    'Human Resources · Zamil Digitalization',
  ].join('\n');

  const c = designTokens();
  const body =
    dsTitle(c, `Orientation activity postponed`, 18) +
    dsGap(4) +
    (present(activity.reference)
      ? dsMuted(c, `Reference ${escapeHtml(activity.reference)}`) + dsGap(14)
      : dsGap(10)) +
    dsText(
      c,
      `The orientation activity <strong>${escapeHtml(activityName)}</strong> has been postponed to <strong>${escapeHtml(newSchedule)}</strong>.`,
    ) +
    dsGap(16) +
    dsGroup(
      c,
      'Updated schedule details',
      dsKv(
        c,
        details.map(([label, value]) => [label, escapeHtml(value)]),
      ),
    ) +
    dsGap(16) +
    dsMuted(c, 'Human Resources · Zamil Digitalization');

  const html = wrapDesignSystemEmail(
    body,
    {},
    {
      preheader: `${activityName} moved to ${newSchedule}`,
      footerNotice: 'This is an automated email. Please do not reply directly.',
    },
  );

  return { subject, text, html };
}
