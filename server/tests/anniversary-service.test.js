import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createAnniversaryService } from '../src/modules/hr/employee-services/anniversary/anniversary.service.js';
import {
  buildAnniversaryEmailHtml,
  buildAnniversaryEmailSubject,
  buildAnniversaryEmailText,
} from '../src/modules/hr/employee-services/anniversary/anniversaryEmail.js';

describe('Anniversary service', () => {
  it('calculates years correctly for first anniversary', () => {
    const service = createAnniversaryService({ delivery: null });
    const years = service.calculateYears('2025-12-01', '2026-12-01');
    assert.equal(years, 1);
  });

  it('calculates years correctly for third anniversary', () => {
    const service = createAnniversaryService({ delivery: null });
    const years = service.calculateYears('2023-06-15', '2026-06-15');
    assert.equal(years, 3);
  });

  it('calculates years correctly for sixth anniversary', () => {
    const service = createAnniversaryService({ delivery: null });
    const years = service.calculateYears('2020-12-20', '2026-12-20');
    assert.equal(years, 6);
  });

  it('adjusts years when anniversary has not occurred yet', () => {
    const service = createAnniversaryService({ delivery: null });
    const years = service.calculateYears('2023-06-15', '2026-06-14');
    assert.equal(years, 2);
  });

  it('handles leap year dates', () => {
    const service = createAnniversaryService({ delivery: null });
    const years = service.calculateYears('2020-02-29', '2024-02-29');
    assert.equal(years, 4);
  });

  it('generates correct email subject', () => {
    const subject = buildAnniversaryEmailSubject('Aman Pinjari', 1);
    assert.equal(subject, 'Happy Work Anniversary, Aman Pinjari! 🎉');
  });

  it('generates HTML with correct employee name', () => {
    const html = buildAnniversaryEmailHtml('Aman Pinjari', 1);
    assert.ok(html.includes('Aman Pinjari'));
  });

  it('generates HTML with correct milestone', () => {
    const html = buildAnniversaryEmailHtml('Aman Pinjari', 3);
    assert.ok(html.includes('>3<sup'));
    assert.ok(html.includes('3<sup>rd</sup>'));
  });

  it('uses singular Year for 1 year', () => {
    const html = buildAnniversaryEmailHtml('Aman Pinjari', 1);
    assert.ok(html.includes('1 Year'));
  });

  it('uses plural Years for 2+ years', () => {
    const html = buildAnniversaryEmailHtml('Aman Pinjari', 2);
    assert.ok(html.includes('2 Years'));
  });

  it('generates text with correct content', () => {
    const text = buildAnniversaryEmailText('Aman Pinjari', 1);
    assert.ok(text.includes('HAPPY WORK ANNIVERSARY, Aman Pinjari!'));
    assert.ok(text.includes('1 Year'));
  });

  it('returns empty results when delivery not configured', async () => {
    const service = createAnniversaryService({ delivery: { configured: false } });
    const results = await service.sendAnniversaryEmails();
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

    // Mock repository
    const mockRepository = {
      findEmployeesWithAnniversary: async () => [
        {
          employeeNumber: '1001',
          fullName: 'Test Employee',
          emailAddress: 'test@example.com',
          joiningDate: '2025-12-01',
          joiningYear: '2025',
        },
      ],
      isAnniversaryNotified: async () => false,
      markAnniversaryNotified: async () => {},
      markAnniversaryFailed: async () => {},
    };

    const service = createAnniversaryService({
      repository: mockRepository,
      withConnection: async (_pool, cb) => cb({}),
      withTransaction: async (_pool, cb) => cb({}),
      delivery: mockDelivery,
      now: () => new Date('2026-12-01T09:00:00'),
    });

    const results = await service.sendAnniversaryEmails();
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
      findEmployeesWithAnniversary: async () => [
        {
          employeeNumber: '1001',
          fullName: 'Test Employee',
          emailAddress: 'test@example.com',
          joiningDate: '2025-12-01',
          joiningYear: '2025',
        },
      ],
      isAnniversaryNotified: async () => true, // Already notified
      markAnniversaryNotified: async () => {},
      markAnniversaryFailed: async () => {},
    };

    const service = createAnniversaryService({
      repository: mockRepository,
      withConnection: async (_pool, cb) => cb({}),
      withTransaction: async (_pool, cb) => cb({}),
      delivery: mockDelivery,
      now: () => new Date('2026-12-01T09:00:00'),
    });

    const results = await service.sendAnniversaryEmails();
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
      findEmployeesWithAnniversary: async () => [
        {
          employeeNumber: '1001',
          fullName: 'Test Employee',
          emailAddress: null,
          joiningDate: '2025-12-01',
          joiningYear: '2025',
        },
      ],
      isAnniversaryNotified: async () => false,
      markAnniversaryNotified: async () => {},
      markAnniversaryFailed: async () => {},
    };

    const service = createAnniversaryService({
      repository: mockRepository,
      withConnection: async (_pool, cb) => cb({}),
      withTransaction: async (_pool, cb) => cb({}),
      delivery: mockDelivery,
      now: () => new Date('2026-12-01T09:00:00'),
    });

    const results = await service.sendAnniversaryEmails();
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
      findEmployeesWithAnniversary: async () => [
        {
          employeeNumber: '1001',
          fullName: 'Test Employee',
          emailAddress: 'test@example.com',
          joiningDate: '2025-12-01',
          joiningYear: '2025',
        },
      ],
      isAnniversaryNotified: async () => false,
      markAnniversaryNotified: async () => {},
      markAnniversaryFailed: async () => {},
    };

    const service = createAnniversaryService({
      repository: mockRepository,
      withConnection: async (_pool, cb) => cb({}),
      withTransaction: async (_pool, cb) => cb({}),
      delivery: mockDelivery,
      now: () => new Date('2026-12-01T09:00:00'),
    });

    const results = await service.sendAnniversaryEmails();
    assert.equal(results.sent, 0);
    assert.equal(results.failed, 1);
  });
});
