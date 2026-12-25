// OQ-26 A: a claim that is ready to pay is posted once to the Finance Teams channel. The claimant's
// own e-mail about the approval comes from Workflow Manager V2.
import { formatSarLabel } from '../shared/index.js';

export const READY_FOR_PAYMENT = 'REPORT_READY_FOR_PAYMENT';

/**
 * What the claim's workflow handler calls, in the transaction that makes the claim ready to pay:
 * the post is queued and commits or rolls back with it. Null without a webhook, so nothing piles
 * up that could never be sent.
 */
export function createReadyForPaymentNotice({ appBaseUrl, notify }) {
  if (!notify.teamsWebhookUrl) return null;
  return (repos, report) =>
    repos.notifications.insert({
      channel: 'TEAMS',
      // The table needs a person; a post to the channel is addressed to nobody.
      recipientId: report.personId,
      templateCode: READY_FOR_PAYMENT,
      payload: {
        reportNumber: report.reportNumber ?? `#${report.reportId}`,
        total: formatSarLabel(report.totalSar),
        link: `${appBaseUrl}/reports/${report.reportId}`,
      },
      status: 'QUEUED',
      attempts: 0,
      sentAt: null,
      errorText: null,
    });
}
