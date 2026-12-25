import { sendSuccess } from '../../shared/responses/apiResponse.js';
import * as admin from './domain/admin.js';
import * as insight from './domain/insight.js';
import * as sessions from './domain/sessions.js';

/** Thin HTTP layer: the request's TrainingHub context goes to a domain function. */
export function createTrainingHubController() {
  return {
    async me(req, res) {
      sendSuccess(res, await insight.me(req.trainingHub));
    },

    async lookups(req, res) {
      sendSuccess(res, await admin.lookups(req.trainingHub));
    },

    async notifications(req, res) {
      sendSuccess(res, await admin.myNotifications(req.trainingHub));
    },

    async markRead(req, res) {
      await admin.markRead(req.trainingHub, req.body.id);
      sendSuccess(res, { ok: true });
    },

    async listSessions(req, res) {
      const { from, to } = req.query;
      sendSuccess(
        res,
        await sessions.listSessions(req.trainingHub, {
          from: from || undefined,
          to: to || undefined,
        }),
      );
    },

    async catalog(req, res) {
      const { personId, from } = req.query;
      sendSuccess(
        res,
        await sessions.catalog(req.trainingHub, {
          personId: personId ?? req.trainingHub.actor,
          from: from || undefined,
        }),
      );
    },

    async getSession(req, res) {
      sendSuccess(res, await sessions.getSession(req.trainingHub, req.params.id));
    },

    async sessionEligibility(req, res) {
      sendSuccess(
        res,
        await sessions.sessionEligibility(
          req.trainingHub,
          req.params.id,
          req.query.personId ?? req.trainingHub.actor,
        ),
      );
    },

    async createSession(req, res) {
      sendSuccess(res, await sessions.createSession(req.trainingHub, req.body), 201);
    },

    async updateSession(req, res) {
      await sessions.updateSession(req.trainingHub, req.params.id, req.body);
      sendSuccess(res, await sessions.getSession(req.trainingHub, req.params.id));
    },

    async cancelSession(req, res) {
      sendSuccess(
        res,
        await sessions.cancelSession(req.trainingHub, req.params.id, req.body.comment),
      );
    },
  };
}
