import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEmploymentOfferService } from '../src/modules/hr/recruitment/employment-offer/employmentOffer.service.js';
import { composeOfferEmail } from '../src/modules/hr/recruitment/employment-offer/employmentOffer.email.js';
import {
  isMissingTable,
  listVersions,
  latestVersion,
} from '../src/modules/hr/recruitment/employment-offer/employmentOfferVersions.repository.js';

function setup({ header: headerOverrides = {}, delivery } = {}) {
  const header = {
    headerId: '10',
    createdBy: '2',
    offerDate: '2026-12-01',
    status: 'Complete',
    position: 'Analyst',
    employeeName: 'Ali Hassan',
    candidateEmail: 'ali@example.invalid',
    ...headerOverrides,
  };
  const state = { line: { basicSalary: 9000, basicSalaryAr: 'تسعة آلاف' } };
  const versions = [];
  const mails = [];
  const service = createEmploymentOfferService({
    repository: {
      isHrUser: async (_connection, userId) => userId === '1',
      findHeader: async () => ({ ...header }),
      findLine: async () => state.line,
    },
    versionsRepository: {
      latestVersion: async () => versions.at(-1),
      addVersion: async (_connection, version) => versions.push(version),
      findVersion: async (_connection, _id, versionNo) => versions[versionNo - 1],
    },
    withConnection: async (_pool, work) => work({}),
    // Roll back the recorded versions when the work throws, like the Oracle transaction.
    withTransaction: async (_pool, work) => {
      const count = versions.length;
      try {
        return await work({});
      } catch (error) {
        versions.length = count;
        throw error;
      }
    },
    delivery: delivery ?? {
      configured: true,
      async deliverWorkflowMessage(message) {
        mails.push(message);
        return message.to;
      },
    },
  });
  return { service, state, versions, mails };
}

const hr = { userId: '1' };
const body = { acceptByDate: '2026-12-31' };

test('HR sends immutable versions, e-mails each new one to the candidate, retries send nothing', async () => {
  const { service, state, versions, mails } = setup();
  await assert.rejects(service.send({ userId: '2' }, '10', body), { code: 'HR_ONLY' });
  await assert.rejects(service.send(hr, '10', { acceptByDate: '2026-11-30' }), {
    code: 'INVALID_ACCEPT_BY_DATE',
  });
  const first = await service.send(hr, '10', body);
  assert.equal(first.emailedTo, 'ali@example.invalid');
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, 'ali@example.invalid');
  assert.match(mails[0].subject, /Employment offer OFF-26-10/);

  const retry = await service.send(hr, '10', body);
  assert.deepEqual(
    { offerNumber: retry.offerNumber, versionNo: retry.versionNo, alreadySent: retry.alreadySent },
    { offerNumber: first.offerNumber, versionNo: first.versionNo, alreadySent: true },
  );
  assert.equal(mails.length, 1, 'an unchanged offer is not e-mailed twice');

  state.line = { ...state.line, basicSalary: 9500 };
  const second = await service.send(hr, '10', body);
  assert.equal(second.offerNumber, first.offerNumber);
  assert.equal(second.versionNo, first.versionNo + 1);
  assert.equal(mails.length, 2);
  assert.equal(versions.length, 2);
  assert.equal((await service.version({ userId: '2' }, '10', 1)).snapshot.line.basicSalary, 9000);
  await assert.rejects(service.version({ userId: '3' }, '10', 1), { code: 'RESOURCE_NOT_FOUND' });
});

test('sending needs the candidate e-mail and a configured mail channel', async () => {
  const noEmail = setup({ header: { candidateEmail: null } });
  await assert.rejects(noEmail.service.send(hr, '10', body), { code: 'CANDIDATE_EMAIL_REQUIRED' });
  assert.equal(noEmail.versions.length, 0);

  const noMail = setup({ delivery: { configured: false } });
  await assert.rejects(noMail.service.send(hr, '10', body), { code: 'EMAIL_NOT_CONFIGURED' });
  assert.equal(noMail.versions.length, 0);
});

test('a refused e-mail leaves the offer not sent', async () => {
  const { service, versions } = setup({
    delivery: {
      configured: true,
      async deliverWorkflowMessage() {
        throw new Error('DELIVERY_FAILED');
      },
    },
  });
  await assert.rejects(service.send(hr, '10', body), { code: 'OFFER_EMAIL_FAILED' });
  assert.equal(versions.length, 0, 'the version is rolled back');
});

test('the offer e-mail escapes every value and shows the Arabic wording', () => {
  const { subject, text, html } = composeOfferEmail({
    header: { position: 'Analyst <b>', employeeName: 'Ali "X"', to: 'Mr', employeeNameAr: 'علي' },
    line: { basicSalary: '9,000', basicSalaryAr: 'تسعة آلاف', comment: '<script>' },
    offerNumber: 'OFF-26-10',
    acceptByDate: '2026-12-31',
  });
  assert.equal(subject, 'Employment offer OFF-26-10 – Analyst <b>');
  assert.match(text, /Dear Mr Ali "X",/);
  assert.match(text, /Basic salary: 9,000 \(تسعة آلاف\)/);
  assert.ok(!html.includes('<script>') && !html.includes('Analyst <b>'));
  assert.match(html, /Analyst &lt;b&gt;/);
  assert.match(html, /تسعة آلاف/);
});

test('version reads degrade when the version tables are not installed; sending reports it', async () => {
  const missing = Object.assign(new Error('ORA-00942: table or view does not exist'), {
    errorNum: 942,
  });
  const connection = {
    async execute() {
      throw missing;
    },
  };
  assert.equal(isMissingTable(missing), true);
  assert.deepEqual(await listVersions(connection, '10'), []);
  await assert.rejects(latestVersion(connection, '10'), {
    code: 'OFFER_VERSIONS_NOT_INSTALLED',
    statusCode: 503,
  });
});
