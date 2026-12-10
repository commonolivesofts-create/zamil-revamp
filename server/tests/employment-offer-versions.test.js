import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEmploymentOfferService } from '../src/modules/hr/recruitment/employment-offer/employmentOffer.service.js';
import { composeOfferEmail } from '../src/modules/hr/recruitment/employment-offer/employmentOffer.email.js';
import {
  isMissingTable,
  listVersions,
  latestVersion,
} from '../src/modules/hr/recruitment/employment-offer/employmentOfferVersions.repository.js';

function setup({ header: headerOverrides = {}, delivery, acceptLinkBase } = {}) {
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
      setAcceptByDate: async (_connection, { acceptByDate }) => {
        header.acceptByDate = acceptByDate;
      },
      updateHeader: async () => {
        header.status = 'Draft'; // a save always writes Draft
        return true;
      },
      mergeLine: async () => {},
      setStatus: async (_connection, { status }) => {
        header.status = status;
      },
      markCandidateAccepted: async () => {
        if (header.status === 'Sent') header.status = 'Accepted';
        state.accepts = (state.accepts ?? 0) + 1;
      },
    },
    versionsRepository: {
      latestVersion: async () => versions.at(-1),
      addVersion: async (_connection, version) => versions.push(version),
      deleteVersion: async (_connection, { versionNo }) => {
        versions.splice(versionNo - 1, 1);
      },
      replaceToken: async (_connection, { versionNo, tokenHash }) => {
        versions[versionNo - 1].tokenHash = tokenHash;
      },
      findVersion: async (_connection, _id, versionNo) => versions[versionNo - 1],
      findByTokenHash: async (_connection, hash) => {
        const index = versions.findIndex((v) => v.tokenHash?.equals(hash));
        if (index < 0) return null;
        const v = versions[index];
        return {
          headerId: v.headerId,
          offerNumber: v.offerNumber,
          versionNo: v.versionNo,
          acceptByDate: v.acceptByDate,
          sentAt: new Date(),
          isLatest: index === versions.length - 1,
        };
      },
    },
    acceptLinkBase,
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
        return { address: message.to, redirected: false };
      },
    },
  });
  return { service, state, versions, mails, header };
}

const hr = { userId: '1' };
const body = { acceptByDate: '2026-12-31' };
// The printed letter the browser uploads (only the %PDF- signature is checked).
const letter = { letterPdf: Buffer.from('%PDF-1.7 test letter') };

test('HR sends immutable versions, e-mails each new one to the candidate, a resend re-e-mails the same version', async () => {
  const { service, state, versions, mails } = setup();
  await assert.rejects(service.send({ userId: '2' }, '10', body, letter), { code: 'HR_ONLY' });
  await assert.rejects(service.send(hr, '10', { acceptByDate: '2026-11-30' }, letter), {
    code: 'INVALID_ACCEPT_BY_DATE',
  });
  const first = await service.send(hr, '10', body, letter);
  assert.equal(first.emailedTo, 'ali@example.invalid');
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, 'ali@example.invalid');
  assert.match(mails[0].subject, /Employment offer OFF-26-10/);

  const firstToken = versions[0].tokenHash;
  const retry = await service.send(hr, '10', body, letter);
  assert.deepEqual(
    { offerNumber: retry.offerNumber, versionNo: retry.versionNo, resent: retry.resent },
    { offerNumber: first.offerNumber, versionNo: first.versionNo, resent: true },
  );
  assert.equal(mails.length, 2, 'Resend e-mails the unchanged offer again');
  assert.equal(versions.length, 1, 'no new version for unchanged terms');
  assert.ok(!versions[0].tokenHash.equals(firstToken), 'the accept link is replaced');
  assert.equal(mails[1].attachments.length, 1);

  state.line = { ...state.line, basicSalary: 9500 };
  const second = await service.send(hr, '10', body, letter);
  assert.equal(second.offerNumber, first.offerNumber);
  assert.equal(second.versionNo, first.versionNo + 1);
  assert.equal(mails.length, 3);
  assert.equal(versions.length, 2);
  assert.equal((await service.version({ userId: '2' }, '10', 1)).snapshot.line.basicSalary, 9000);
  await assert.rejects(service.version({ userId: '3' }, '10', 1), { code: 'RESOURCE_NOT_FOUND' });
});

test('sending needs the candidate e-mail and a configured mail channel', async () => {
  const noEmail = setup({ header: { candidateEmail: null } });
  await assert.rejects(noEmail.service.send(hr, '10', body, letter), {
    code: 'CANDIDATE_EMAIL_REQUIRED',
  });
  assert.equal(noEmail.versions.length, 0);

  const noMail = setup({ delivery: { configured: false } });
  await assert.rejects(noMail.service.send(hr, '10', body, letter), {
    code: 'EMAIL_NOT_CONFIGURED',
  });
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
  await assert.rejects(service.send(hr, '10', body, letter), { code: 'OFFER_EMAIL_FAILED' });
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

const tokenOf = (mail) => /#token=([A-Za-z0-9_-]+)/.exec(mail.text + mail.html)[1];

test('send marks the offer Sent and e-mails a one-time accept link', async () => {
  const { service, mails, header, versions } = setup({
    acceptLinkBase: 'https://hr.example.invalid',
  });
  assert.equal(header.status, 'Complete');
  await service.send(hr, '10', body, letter);
  assert.equal(header.status, 'Sent');
  assert.ok(Buffer.isBuffer(versions[0].tokenHash));
  assert.equal(versions[0].snapshot.status, undefined);
  assert.ok((mails[0].text + mails[0].html).includes('/offer/accept#token='));
});

test('send needs an accept-by date', async () => {
  const { service } = setup();
  await assert.rejects(service.send(hr, '10', {}, letter), { code: 'ACCEPT_BY_DATE_REQUIRED' });
});

test('the candidate accepts via the public link once; repeats are idempotent', async () => {
  const { service, mails, header, state } = setup({ acceptLinkBase: 'https://hr.example.invalid' });
  await service.send(hr, '10', body, letter);
  const token = tokenOf(mails[0]);
  const view = await service.publicOffer(token);
  assert.equal(view.state, 'OPEN');
  assert.equal(view.headerId, undefined);
  const accepted = await service.publicAccept(token);
  assert.equal(accepted.state, 'ACCEPTED');
  assert.equal(header.status, 'Accepted');
  assert.equal((await service.publicAccept(token)).state, 'ACCEPTED');
  assert.equal(state.accepts, 1);
  await assert.rejects(service.publicOffer('x'.repeat(43)), { code: 'OFFER_LINK_INVALID' });
});

test('superseded and expired links cannot be accepted', async () => {
  const { service, mails, state } = setup({ acceptLinkBase: 'https://hr.example.invalid' });
  await service.send(hr, '10', body, letter);
  state.line = { ...state.line, basicSalary: 9500 };
  await service.send(hr, '10', body, letter);
  await assert.rejects(service.publicAccept(tokenOf(mails[0])), {
    code: 'OFFER_LINK_SUPERSEDED',
    statusCode: 409,
  });

  const expired = setup({
    acceptLinkBase: 'https://hr.example.invalid',
    header: { offerDate: '2020-01-01' },
  });
  await expired.service.send(hr, '10', { acceptByDate: '2020-01-02' }, letter);
  await assert.rejects(expired.service.publicAccept(tokenOf(expired.mails[0])), {
    code: 'OFFER_LINK_EXPIRED',
    statusCode: 409,
  });
});

test('each new send attaches the printed offer letter PDF; a non-PDF upload is refused', async () => {
  const { service, mails } = setup();
  await assert.rejects(service.send(hr, '10', body), { code: 'OFFER_LETTER_REQUIRED' });
  await assert.rejects(
    service.send(hr, '10', body, { letterPdf: Buffer.from('<html>not a pdf</html>') }),
    { code: 'OFFER_LETTER_REQUIRED' },
  );
  assert.equal(mails.length, 0);
  await service.send(hr, '10', body, letter);
  assert.equal(mails[0].attachments.length, 1);
  assert.match(mails[0].attachments[0].filename, /^OFF-26-10\.pdf$/);
  assert.equal(mails[0].attachments[0].contentType, 'application/pdf');
  assert.ok(mails[0].attachments[0].content.equals(letter.letterPdf));
  // The offer e-mail drops the workflow "Links require sign-in" footer sentence.
  assert.doesNotMatch(mails[0].html, /Links require sign-in/);
  assert.match(mails[0].html, /Zamil Plastic Industries Co\./);
});

test('a refused resend leaves the offer Sent and the earlier accept link working', async () => {
  let refuse = false;
  const sent = [];
  const { service, versions, header } = setup({
    delivery: {
      configured: true,
      async deliverWorkflowMessage(message) {
        if (refuse) throw new Error('DELIVERY_FAILED');
        sent.push(message);
        return { address: message.to };
      },
    },
  });
  await service.send(hr, '10', body, letter);
  const firstToken = versions[0].tokenHash;
  refuse = true;
  await assert.rejects(service.send(hr, '10', body, letter), { code: 'OFFER_EMAIL_FAILED' });
  assert.equal(header.status, 'Sent');
  assert.equal(versions.length, 1);
  assert.ok(versions[0].tokenHash.equals(firstToken), 'the earlier link is restored');
});

test('a refused first send restores the offer status', async () => {
  const { service, versions, header } = setup({
    header: { status: 'Draft' },
    delivery: {
      configured: true,
      async deliverWorkflowMessage() {
        throw new Error('DELIVERY_FAILED');
      },
    },
  });
  await assert.rejects(service.send(hr, '10', body, letter), { code: 'OFFER_EMAIL_FAILED' });
  assert.equal(header.status, 'Draft');
  assert.equal(versions.length, 0);
});

test('an explicit accept-by date is saved on the offer too', async () => {
  const { service, header, versions } = setup({ header: { acceptByDate: '2026-12-20' } });
  await service.send(hr, '10', { acceptByDate: '2026-12-31' }, letter);
  assert.equal(header.acceptByDate, '2026-12-31');
  // A later resend from the form uses the same date, so it re-e-mails the same version.
  const resend = await service.send(hr, '10', {}, letter);
  assert.equal(resend.resent, true);
  assert.equal(versions.length, 1);
});

test('saving a Sent offer without changing its terms keeps it Sent (the link stays valid)', async () => {
  const { service, header, state } = setup({ header: { acceptByDate: '2026-12-31' } });
  await service.send(hr, '10', {}, letter);
  assert.equal(header.status, 'Sent');
  const save = { line: {} };
  await service.update(hr, '10', save);
  assert.equal(header.status, 'Sent', 'unchanged terms stay Sent');
  state.line = { ...state.line, basicSalary: 9999 };
  await service.update(hr, '10', save);
  assert.equal(header.status, 'Draft', 'changed terms need a resend');
});
