import nodemailer from 'nodemailer';
import { PRODUCT } from '../../config/product.js';
import { logger } from '../../shared/logger/index.js';
import { escapeHtml } from '../../shared/utils/html.js';
import { createRecipientResolver, DeliveryUnavailable } from './delivery.js';

/*
 * Office 365 SMTP delivery channel (owner decision, Phase 05; not Microsoft Graph).
 *
 * Transport: smtp.office365.com:587, STARTTLS required, TLS 1.2+, certificate verification always on
 * (no option to disable), no file or URL access while composing, Nodemailer logging off.
 *
 * Authentication:
 *   - OAUTH2 (preferred): SMTP AUTH XOAUTH2. An access token for https://outlook.office365.com/.default
 *     is obtained with the Entra ID client-credentials grant and cached until shortly before expiry;
 *     a rejected token is renewed once. The tenant must allow the app to send as SMTP_USER.
 *   - PASSWORD: SMTP AUTH LOGIN for tenants that still permit basic SMTP AUTH on the mailbox.
 *
 * Test safety: with a test recipient override, each send first proves (once per process) that the
 * connected database is the configured TEST database, and refuses any recipient other than the
 * override. Production configuration cannot carry an override (config validation).
 *
 * Nothing here logs links, tokens, message bodies, recipients or credentials.
 */
const TOKEN_SCOPE = 'https://outlook.office365.com/.default';
const TOKEN_EARLY_RENEW_MS = 60_000;

// The product name identifies the application; the release version is not part of e-mails.
const APP = PRODUCT.name;
const PURPOSE_TEXT = Object.freeze({
  PASSWORD_SETUP: {
    subject: `Set up your ${APP} password`,
    action: `set up the password for your new ${APP} account`,
  },
  PASSWORD_RESET: {
    subject: `Reset your ${APP} password`,
    action: `reset your ${APP} password`,
  },
  MFA_RECOVERY: {
    subject: `Recover your ${APP} authenticator`,
    action: `replace the authenticator app used for your ${APP} sign-in`,
  },
});

/** The frontend link; the token travels in the fragment, which browsers never send to servers. */
export function buildLink(links, purpose, token) {
  const path = links[purpose];
  if (!links.baseUrl || !path) throw new DeliveryUnavailable('LINK_NOT_CONFIGURED');
  const url = new URL(path, links.baseUrl);
  url.hash = `token=${encodeURIComponent(token)}`;
  return url.toString();
}

export function composeMessage({ purpose, link, expiresAt, test, employeeNumber }) {
  const text = PURPOSE_TEXT[purpose];
  if (!text) throw new DeliveryUnavailable('UNSUPPORTED_PURPOSE');
  const expiry = new Date(expiresAt).toISOString().replace('T', ' ').slice(0, 16);
  const banner = test
    ? `TEST ENVIRONMENT: this message was redirected from the account of employee ${employeeNumber}.\n\n`
    : '';
  const body =
    `${banner}Use the link below to ${text.action}. It works once and expires at ${expiry} UTC.\n\n` +
    `${link}\n\n` +
    'If you did not expect this message, do not use the link and contact your administrator.\n' +
    `${APP} will never ask you for your password or authenticator codes by e-mail.`;
  const html =
    (test ? `<p><strong>${escapeHtml(banner.trim())}</strong></p>` : '') +
    `<p>Use the link below to ${escapeHtml(text.action)}. It works once and expires at ` +
    `${escapeHtml(expiry)} UTC.</p><p><a href="${escapeHtml(link)}">${escapeHtml(text.subject)}</a></p>` +
    '<p>If you did not expect this message, do not use the link and contact your administrator. ' +
    `${escapeHtml(APP)} will never ask you for your password or authenticator codes by e-mail.</p>`;
  return { subject: `${test ? '[TEST] ' : ''}${text.subject}`, text: body, html };
}

/**
 * Entra ID client-credentials token provider for SMTP XOAUTH2 (cached; never logged). Concurrent
 * callers share one in-flight request (no stampede when the token is cold or expiring), and the
 * request is abandoned after `timeoutMs` instead of waiting for the HTTP client's long default.
 */
export function createOAuthTokenProvider(
  { tenantId, clientId, clientSecret },
  { fetchImpl = fetch, now = Date.now, timeoutMs = 10_000 } = {},
) {
  let cached = null;
  let inFlight = null;

  async function requestToken() {
    let response;
    try {
      response = await fetchImpl(
        `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: clientId,
            client_secret: clientSecret,
            scope: TOKEN_SCOPE,
            grant_type: 'client_credentials',
          }),
          redirect: 'error',
          signal: AbortSignal.timeout(timeoutMs),
        },
      );
    } catch (cause) {
      const timedOut = cause?.name === 'TimeoutError' || cause?.name === 'AbortError';
      const error = new Error(
        timedOut ? 'OAuth token request timed out' : 'OAuth token request failed (network)',
      );
      error.code = 'SMTP_OAUTH_TOKEN_FAILED';
      throw error;
    }
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || typeof payload.access_token !== 'string') {
      // Only the OAuth error code is surfaced; descriptions can echo tenant details.
      const error = new Error(`OAuth token request failed (${payload.error ?? response.status})`);
      error.code = 'SMTP_OAUTH_TOKEN_FAILED';
      throw error;
    }
    cached = {
      accessToken: payload.access_token,
      expires: now() + Number(payload.expires_in ?? 0) * 1000,
    };
    return cached;
  }

  return function getAccessToken(renew = false) {
    if (!renew && cached && cached.expires - TOKEN_EARLY_RENEW_MS > now()) {
      return Promise.resolve(cached);
    }
    inFlight ??= requestToken().finally(() => {
      inFlight = null;
    });
    return inFlight;
  };
}

export function createTransportOptions(smtp, getAccessToken) {
  const auth =
    smtp.authMethod === 'OAUTH2'
      ? {
          type: 'OAuth2',
          user: smtp.user,
          provisionCallback: (_user, renew, callback) => {
            getAccessToken(renew).then(
              (token) => callback(null, token.accessToken, token.expires),
              (error) => callback(error),
            );
          },
        }
      : { user: smtp.user, pass: smtp.password };
  return {
    host: smtp.host,
    port: smtp.port,
    secure: false, // STARTTLS on 587 ...
    requireTLS: true, // ... and never continue without it
    tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true, servername: smtp.host },
    auth,
    // Reuse up to two authenticated connections instead of a new TCP + STARTTLS + AUTH
    // handshake for every message (workflow mail can send several in a row).
    pool: true,
    maxConnections: 2,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
    disableFileAccess: true,
    disableUrlAccess: true,
    logger: false,
    debug: false,
  };
}

/**
 * @param {object} deps
 * @param {object} deps.smtp     config.smtp
 * @param {object} deps.links    config.links
 * @param {() => Promise<string|null>} deps.readDatabaseName  connected DB_NAME (Oracle)
 */
export function createSmtpDelivery({
  smtp,
  links,
  readDatabaseName,
  createTransport = nodemailer.createTransport,
  fetchImpl = fetch,
}) {
  const override = smtp.testRecipientOverride;
  const userCreationOverride = smtp.userCreationTestRecipientOverride;
  // Workflow mail may use its own approved test mailbox; otherwise the general override.
  const workflowOverride = smtp.workflowTestRecipient || override;
  const hasTestOverride = Boolean(override || userCreationOverride || smtp.workflowTestRecipient);
  const getAccessToken =
    smtp.authMethod === 'OAUTH2' ? createOAuthTokenProvider(smtp.oauth, { fetchImpl }) : null;
  const transport = createTransport(createTransportOptions(smtp, getAccessToken));
  let identityVerified = false;

  async function assertTestDatabase() {
    if (!hasTestOverride || identityVerified) return;
    let name = null;
    try {
      name = await readDatabaseName();
    } catch (error) {
      logger.warn({ err: error }, 'Failed to read Oracle database identity for SMTP override');
    }
    if (!name || name !== smtp.testDatabaseName) {
      logger.error(
        'Test recipient override refused: database identity is not the configured TEST database',
      );
      throw new DeliveryUnavailable('DATABASE_IDENTITY_UNVERIFIED');
    }
    identityVerified = true;
  }

  return {
    configured: true,
    resolveRecipient: createRecipientResolver({
      testRecipientOverride: override,
      userCreationTestRecipientOverride: userCreationOverride,
      privilegedDeliveryEnabled: smtp.privilegedDeliveryEnabled,
    }),

    async deliver({ purpose, recipient, employeeNumber, token, expiresAt }) {
      await assertTestDatabase();
      // Defence in depth: setup mail follows its dedicated switch; other ordinary
      // recovery mail retains the general test override policy.
      const setupRecipientAllowed =
        purpose === 'PASSWORD_SETUP'
          ? userCreationOverride
            ? recipient.address === userCreationOverride &&
              recipient.source === 'USER_CREATION_TEST_OVERRIDE'
            : recipient.source === 'EMPLOYEE_MASTER'
          : override
            ? recipient.address === override && recipient.source === 'TEST_OVERRIDE'
            : recipient.source !== 'TEST_OVERRIDE';
      if (!setupRecipientAllowed) {
        throw new DeliveryUnavailable('RECIPIENT_NOT_PERMITTED');
      }
      const message = composeMessage({
        purpose,
        link: buildLink(links, purpose, token),
        expiresAt,
        test: hasTestOverride,
        employeeNumber,
      });
      let info;
      try {
        info = await transport.sendMail({
          from: { name: smtp.from.name, address: smtp.from.address },
          to: recipient.address,
          subject: message.subject,
          text: message.text,
          html: message.html,
        });
      } catch (error) {
        logger.error(
          { smtpCode: error.code, responseCode: error.responseCode },
          'SMTP delivery failed',
        );
        throw new DeliveryUnavailable('DELIVERY_FAILED');
      }
      const accepted = (info.accepted ?? []).map((a) => String(a.address ?? a).toLowerCase());
      if (!accepted.includes(recipient.address) || (info.rejected ?? []).length > 0) {
        logger.error('SMTP delivery was not accepted for the recipient');
        throw new DeliveryUnavailable('DELIVERY_FAILED');
      }
    },

    /**
     * Workflow notification (Workflow Manager V2): an already composed and escaped message to one
     * employee address. The same safeguards as account mail apply: with a test recipient override
     * the message goes ONLY to the override mailbox (marked [TEST]) and only on the verified TEST
     * database. Resolves with the address that accepted it; rejects with DeliveryUnavailable.
     */
    async deliverWorkflowMessage({ to, subject, text, html, attachments }) {
      await assertTestDatabase();
      const address = (workflowOverride || String(to ?? '')).trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+$/.test(address))
        throw new DeliveryUnavailable('RECIPIENT_NOT_PERMITTED');
      let info;
      try {
        info = await transport.sendMail({
          from: { name: smtp.from.name, address: smtp.from.address },
          to: address,
          subject: `${workflowOverride && !subject.startsWith('[TEST]') ? '[TEST] ' : ''}${subject}`,
          text,
          html,
          // Optional [{ filename, content: Buffer, contentType }] (e.g. the offer letter PDF).
          ...(attachments?.length ? { attachments } : {}),
        });
      } catch (error) {
        logger.error(
          { smtpCode: error.code, responseCode: error.responseCode },
          'SMTP delivery failed',
        );
        throw new DeliveryUnavailable('DELIVERY_FAILED');
      }
      const accepted = (info.accepted ?? []).map((a) => String(a.address ?? a).toLowerCase());
      if (!accepted.includes(address) || (info.rejected ?? []).length > 0) {
        logger.error('SMTP delivery was not accepted for the recipient');
        throw new DeliveryUnavailable('DELIVERY_FAILED');
      }
      return { address, redirected: Boolean(workflowOverride) };
    },

    /** Connection, STARTTLS and authentication check without sending (operator tooling). */
    async verifyConnection() {
      await assertTestDatabase();
      await transport.verify();
    },
  };
}
