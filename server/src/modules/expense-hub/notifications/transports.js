// Implements: FR-NTF-01 delivery adapters (TRD §6 notificationService).
//   outbox — D-33 dev: messages stay readable on the dev Mail page; the console gets one line
//            per message (template, recipient, subject — never the body, which can hold a token).
//   smtp   — the main app's Office 365 channel (OQ-25).
//   Teams  — OQ-26 proposal A: a Finance channel post through a Teams Workflows webhook, only
//            when TEAMS_WEBHOOK_URL is set (M10).

/** D-33: dev / test — nothing leaves the machine. */
export class OutboxTransport {
  logger;
  name = 'outbox';
  external = false;
  constructor(logger) {
    this.logger = logger;
  }
  async send(message) {
    this.logger.info(
      { template: message.templateCode, to: message.to.name, subject: message.subject },
      'email (outbox — see the dev Mail page)',
    );
  }
}

const escape = (s) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

/** Plain, readable HTML version of a message (text stays the source of truth). */
export function messageHtml(message) {
  const paragraphs = message.text
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 12px">${escape(p).replace(/\n/g, '<br>')}</p>`)
    .join('');
  const button = message.action
    ? `<p style="margin:20px 0"><a href="${escape(message.action.url)}" style="background:#047857;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600">${escape(message.action.label)}</a></p>`
    : '';
  return `<div style="font-family:Inter,Segoe UI,Arial,sans-serif;font-size:14px;color:#111827;max-width:560px">${paragraphs}${button}<p style="color:#6b7280;font-size:12px;margin-top:24px">Expense Hub · Zamil Plastic Industries</p></div>`;
}

/**
 * Real e-mail through the main app's Office 365 channel, with its safeguards: outside production
 * the message goes only to the approved test mailbox, and only on the verified TEST database.
 */
export class MailTransport {
  delivery;
  name = 'smtp';
  external = true;
  constructor(delivery) {
    this.delivery = delivery;
  }

  async send(message) {
    await this.delivery.deliverWorkflowMessage({
      to: message.to.email,
      subject: message.subject,
      text: message.action
        ? `${message.text}\n\n${message.action.label}: ${message.action.url}`
        : message.text,
      html: messageHtml(message),
    });
  }
}

export function createTransport(config, logger, delivery) {
  if (config.notify.transport !== 'smtp') return new OutboxTransport(logger);
  if (!delivery) throw new Error('EXPENSE_HUB_NOTIFY_TRANSPORT=smtp needs the mail channel');
  return new MailTransport(delivery);
}

const TEAMS_TIMEOUT_MS = 10_000;

/** Teams Workflows "post to a channel when a webhook request is received" — an Adaptive Card. */
export class TeamsWebhookNotifier {
  url;
  fetchImpl;
  constructor(url, fetchImpl = fetch) {
    this.url = url;
    this.fetchImpl = fetchImpl;
  }

  async post(post) {
    const res = await this.fetchImpl(this.url, {
      method: 'POST',
      // One hanging post would hold up the whole mail queue.
      signal: AbortSignal.timeout(TEAMS_TIMEOUT_MS),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'message',
        attachments: [
          {
            contentType: 'application/vnd.microsoft.card.adaptive',
            content: {
              $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
              type: 'AdaptiveCard',
              version: '1.4',
              body: [
                {
                  type: 'TextBlock',
                  text: post.title,
                  weight: 'Bolder',
                  size: 'Medium',
                  wrap: true,
                },
                { type: 'TextBlock', text: post.text, wrap: true },
              ],
              actions: post.url
                ? [{ type: 'Action.OpenUrl', title: 'Open in ExpenseHub', url: post.url }]
                : [],
            },
          },
        ],
      }),
    });
    if (!res.ok) throw new Error(`Teams webhook answered HTTP ${res.status}`);
  }
}

export function createTeamsNotifier(config) {
  return config.notify.teamsWebhookUrl
    ? new TeamsWebhookNotifier(config.notify.teamsWebhookUrl)
    : null;
}
