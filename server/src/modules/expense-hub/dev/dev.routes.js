// D-33 dev tools: mounted only with EXPENSE_HUB_DEV_TOOLS=true, which production refuses.
// GET /dev/mail: the notification outbox rendered as emails.
// /dev/fusion: the D-36 Fusion simulator — move mock invoices through validated / paid /
// cancelled / voided (what Payables does in Fusion), auto-advance, inject a failure. Each action
// runs the INT-09 status poll so ExpenseHub picks it up at once.
import { PERMISSIONS, SIMULATOR_ACTIONS } from '../shared/index.js';
import { devAutoAdvanceSchema, devFailNextSchema } from '../validation/schemas.js';
import { Router } from 'express';
import Joi from 'joi';
import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { oneOf, schema, urlId } from '../validation/request.js';
import { requirePermission } from '../auth/rbac.js';
import { MockFusionClient } from '../integrations/fusion/mock/client.js';
import { EhError } from '../expenseHub.errors.js';
import { renderTemplate } from '../notifications/templates.js';

const actionParams = schema(
  Joi.object({
    id: urlId(),
    action: oneOf(SIMULATOR_ACTIONS).required(),
  }),
);

const mailReaders = requirePermission(PERMISSIONS.INTEGRATIONS_RUN);
const simulatorUsers = requirePermission(PERMISSIONS.PAYABLES_MANAGE, PERMISSIONS.INTEGRATIONS_RUN);

export function devRoutes({ data, config, fusionClient, jobs }) {
  const router = Router();

  router.get('/dev/mail', mailReaders, async (_req, res) => {
    const items = await data.read(async (r) => {
      const out = [];
      for (const n of await r.notifications.listRecent(100)) {
        if (n.channel !== 'EMAIL') continue;
        const person = await r.employees.get(n.recipientId);
        const name = person?.fullName ?? `Person ${n.recipientId}`;
        const rendered = renderTemplate(n.templateCode, n.payload, name);
        out.push({
          id: n.notificationId,
          templateCode: n.templateCode,
          status: n.status,
          createdAt: n.createdAt,
          to: { name, email: person?.email ?? null },
          ...rendered,
        });
      }
      return out;
    });
    const body = { items };
    sendSuccess(res, body);
  });

  // ─── D-36 Fusion simulator (mock mode only) ───────────────────────────────

  const mock = () => {
    if (!(fusionClient instanceof MockFusionClient)) {
      throw new EhError(
        'NOT_FOUND',
        'The Fusion simulator exists only with EXPENSE_HUB_FUSION_MODE=mock.',
      );
    }
    return fusionClient;
  };

  const state = (client) =>
    data.read(async (r) => {
      const reports = await r.reports.listByStatus(['READY_FOR_PAYMENT', 'INVOICED', 'PAID']);
      const quickPays = (
        await Promise.all(
          (await r.quickPays.list()).map((q) => r.quickPayInvoices.getByQuickPay(q.quickPayId)),
        )
      ).filter((x) => x !== undefined);
      return {
        autoAdvance: client.autoAdvance,
        fusionPodUrl: config.fusion.podUrl,
        pendingFailures: client.pendingFailures(),
        invoices: client.listInvoices().map((i) => {
          const report = reports.find((x) => x.fusionInvoiceNum === i.InvoiceNumber);
          const qp = quickPays.find((x) => x.invoiceNumber === i.InvoiceNumber);
          return {
            invoiceId: i.InvoiceId,
            invoiceNumber: i.InvoiceNumber,
            supplier: i.Supplier,
            supplierNumber: i.SupplierNumber,
            businessUnit: i.BusinessUnit,
            invoiceDate: i.InvoiceDate,
            amount: i.InvoiceAmount.toFixed(2),
            validationStatus: i.ValidationStatus,
            paidStatus: i.PaidStatus,
            canceled: i.CanceledFlag,
            attachments: i.attachments.length,
            lines: i.lines.length,
            payments: i.payments.map((p) => ({
              paymentNumber: p.paymentNumber,
              paymentDate: p.paymentDate,
              status: p.status,
            })),
            ref: report
              ? { kind: 'REPORT', id: report.reportId, status: report.status }
              : qp
                ? { kind: 'QUICK_PAY', id: qp.quickPayId, status: qp.status }
                : null,
          };
        }),
      };
    });

  router.get('/dev/fusion', simulatorUsers, async (_req, res) => {
    sendSuccess(res, await state(mock()));
  });

  router.post('/dev/fusion/invoices/:id/:action', simulatorUsers, async (req, res) => {
    const client = mock();
    const { id, action } = actionParams.parse(req.params);
    try {
      client.act(id, action);
    } catch (err) {
      throw new EhError('INVALID_STATE', err instanceof Error ? err.message : String(err));
    }
    await jobs.run('poll-invoice-status');
    sendSuccess(res, await state(client));
  });

  router.post('/dev/fusion/auto-advance', simulatorUsers, async (req, res) => {
    const client = mock();
    const { enabled } = devAutoAdvanceSchema.parse(req.body);
    client.setAutoAdvance(enabled);
    sendSuccess(res, await state(client));
  });

  router.post('/dev/fusion/fail-next', simulatorUsers, async (req, res) => {
    const client = mock();
    const { target, httpStatus } = devFailNextSchema.parse(req.body);
    client.failNext(target, httpStatus);
    sendSuccess(res, await state(client));
  });

  return router;
}
