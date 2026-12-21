import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createBirthdayService } from '../src/modules/hr/employee-services/birthday/birthday.service.js';
import {
  buildBirthdayEmailHtml,
  buildBirthdayEmailSubject,
  buildBirthdayEmailText,
} from '../src/modules/hr/employee-services/birthday/birthdayEmail.js';

describe('Birthday service', () => {
  it('calculates age correctly for first birthday', () => {
    const service = createBirthdayService({ delivery: null });
    const age = service.calculateAge('2025-12-01', '2026-12-01');
    assert.equal(age, 1);
  });

  it('calculates age correctly for third birthday', () => {
    const service = createBirthdayService({ delivery: null });
    const age = service.calculateAge('2023-06-15', '2026-06-15');
    assert.equal(age, 3);
  });

  it('calculates age correctly for sixth birthday', () => {
    const service = createBirthdayService({ delivery: null });
    const age = service.calculateAge('2020-12-20', '2026-12-20');
    assert.equal(age, 6);
  });

  it('adjusts age when birthday has not occurred yet', () => {
    const service = createBirthdayService({ delivery: null });
    const age = service.calculateAge('2023-06-15', '2026-06-14');
    assert.equal(age, 2);
  });

  it('handles leap year dates', () => {
    const service = createBirthdayService({ delivery: null });
    const age = service.calculateAge('2020-02-29', '2024-02-29');
    assert.equal(age, 4);
  });

  it('generates correct email subject', () => {
    const subject = buildBirthdayEmailSubject('Aman Pinjari');
    assert.equal(subject, 'Happy Birthday, Aman Pinjari! 🎉');
  });

  it('generates HTML with correct employee name', () => {
    const html = buildBirthdayEmailHtml('Aman Pinjari');
    assert.ok(html.includes('Aman Pinjari'));
  });

  it('generates HTML without age', () => {
    const html = buildBirthdayEmailHtml('Aman Pinjari');
    assert.ok(!html.includes('3<sup>rd</sup>'));
  });

  it('generates text with correct content', () => {
    const text = buildBirthdayEmailText('Aman Pinjari');
    assert.ok(text.includes('HAPPY BIRTHDAY, Aman Pinjari!'));
  });

  it('returns empty results when delivery not configured', async () => {
    const service = createBirthdayService({ delivery: { configured: false } });
    const results = await service.sendBirthdayEmails();
    assert.equal(results.sent, 0);
    assert.equal(results.failed, 0);
    assert.equal(results.skipped, 0);
  });

  it('handles mock email delivery', async () => {
    const sentEmails = [];
    const mockDelivery = {
      configured: true,
      deliverWorkflowMessage: async ({ to, subject, html }) => {
        sentEmails.push({ to, subject, html });
        return { address: to, redirected: false };
      },
    };

    const mockRepository = {
      findEmployeesWithBirthday: async () => [
        {
          employeeNumber: '1001',
          fullName: 'Test Employee',
          emailAddress: 'test@example.com',
          birthDate: '2025-12-01',
        },
      ],
      isBirthdayNotified: async () => false,
      markBirthdayNotified: async () => {},
      markBirthdayFailed: async () => {},
    };

    const service = createBirthdayService({
      repository: mockRepository,
      withConnection: async (_pool, cb) => cb({}),
      withTransaction: async (_pool, cb) => cb({}),
      delivery: mockDelivery,
      now: () => new Date('2026-12-01T09:00:00'),
    });

    const results = await service.sendBirthdayEmails();
    assert.equal(results.sent, 1);
    assert.equal(results.failed, 0);
    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].to, 'test@example.com');
  });

  it('prevents duplicate notifications', async () => {
    const sentEmails = [];
    const mockDelivery = {
      configured: true,
      deliverWorkflowMessage: async ({ to, subject, html }) => {
        sentEmails.push({ to, subject, html });
        return { address: to, redirected: false };
      },
    };

    const mockRepository = {
      findEmployeesWithBirthday: async () => [
        {
          employeeNumber: '1001',
          fullName: 'Test Employee',
          emailAddress: 'test@example.com',
          birthDate: '2025-12-01',
        },
      ],
      isBirthdayNotified: async () => true,
      markBirthdayNotified: async () => {},
      markBirthdayFailed: async () => {},
    };

    const service = createBirthdayService({
      repository: mockRepository,
      withConnection: async (_pool, cb) => cb({}),
      withTransaction: async (_pool, cb) => cb({}),
      delivery: mockDelivery,
      now: () => new Date('2026-12-01T09:00:00'),
    });

    const results = await service.sendBirthdayEmails();
    assert.equal(results.sent, 0);
    assert.equal(results.skipped, 1);
    assert.equal(sentEmails.length, 0);
  });

  it('handles missing email address', async () => {
    const mockDelivery = {
      configured: true,
      deliverWorkflowMessage: async () => {},
    };

    const mockRepository = {
      findEmployeesWithBirthday: async () => [
        {
          employeeNumber: '1001',
          fullName: 'Test Employee',
          emailAddress: null,
          birthDate: '2025-12-01',
        },
      ],
      isBirthdayNotified: async () => false,
      markBirthdayNotified: async () => {},
      markBirthdayFailed: async () => {},
    };

    const service = createBirthdayService({
      repository: mockRepository,
      withConnection: async (_pool, cb) => cb({}),
      withTransaction: async (_pool, cb) => cb({}),
      delivery: mockDelivery,
      now: () => new Date('2026-12-01T09:00:00'),
    });

    const results = await service.sendBirthdayEmails();
    assert.equal(results.sent, 0);
    assert.equal(results.skipped, 1);
  });

  it('handles SMTP failure', async () => {
    const mockDelivery = {
      configured: true,
      deliverWorkflowMessage: async () => {
        throw new Error('SMTP delivery failed');
      },
    };

    const mockRepository = {
      findEmployeesWithBirthday: async () => [
        {
          employeeNumber: '1001',
          fullName: 'Test Employee',
          emailAddress: 'test@example.com',
          birthDate: '2025-12-01',
        },
      ],
      isBirthdayNotified: async () => false,
      markBirthdayNotified: async () => {},
      markBirthdayFailed: async () => {},
    };

    const service = createBirthdayService({
      repository: mockRepository,
      withConnection: async (_pool, cb) => cb({}),
      withTransaction: async (_pool, cb) => cb({}),
      delivery: mockDelivery,
      now: () => new Date('2026-12-01T09:00:00'),
    });

    const results = await service.sendBirthdayEmails();
    assert.equal(results.sent, 0);
    assert.equal(results.failed, 1);
  });
});
