import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  completedYears,
  createBirthdayWishesService,
  normalizeCelebrationType,
} from '../src/modules/hr/employee-services/birthday-wishes/birthdayWishes.service.js';

function createFakeDb() {
  const employees = {
    2172: {
      EMPLOYEE_NUMBER: '2172',
      FULL_NAME: 'TEST, EMPLOYEE',
      EMAIL_ADDRESS: 'zaid.sayyed@example.invalid',
      JOB_TITLE: 'IT supervisor',
      DEPARTMENT: 'IT Department',
      GENDER: 'M',
      JOINING_DATE_ISO: '2016-12-25',
      JOINING_YEAR: '2016',
      USER_ID: 1,
    },
    2493: {
      EMPLOYEE_NUMBER: '2493',
      FULL_NAME: 'Al Qallaf, Alnawar',
      EMAIL_ADDRESS: 'alnawar@example.invalid',
      JOB_TITLE: 'IT Support Analyst',
      DEPARTMENT: 'IT Department',
      GENDER: 'F',
      JOINING_DATE_ISO: '2023-11-07',
      JOINING_YEAR: '2023',
      USER_ID: 82,
    },
  };
  const wishes = [];
  let nextWishId = 1;

  const connection = {
    async execute(sql, binds = {}) {
      if (/SELECT E\.EMPLOYEE_NUMBER, E\.FULL_NAME, E\.EMAIL_ADDRESS, E\.USER_ID/.test(sql)) {
        const row = employees[String(binds.empNo)];
        return { rows: row ? [row] : [] };
      }
      if (/AND E\.DATE_OF_BIRTH IS NOT NULL/.test(sql)) {
        return { rows: [] };
      }
      if (/WHERE E\.CURRENT_EMP_FLAG = 'Y'[\s\S]*AND E\.JOINING_DATE IS NOT NULL/.test(sql)) {
        const md = String(binds.today ?? '').slice(5, 10);
        const rows = Object.values(employees).filter(
          (e) => String(e.JOINING_DATE_ISO ?? '').slice(5, 10) === md,
        );
        return { rows };
      }
      if (/SELECT COUNT\(\*\) AS CNT[\s\S]*XX_ZRV_EMP_CELEBRATION_WISHES/.test(sql)) {
        const count = wishes.filter(
          (w) =>
            w.WISH_TYPE === binds.type &&
            w.RECIPIENT_EMP_NO === String(binds.bEmpNo) &&
            w.SENDER_EMP_NO === String(binds.sEmpNo),
        ).length;
        return { rows: [{ CNT: count }] };
      }
      if (/INSERT INTO XX_ZRV_EMP_CELEBRATION_WISHES/.test(sql)) {
        wishes.push({
          WISH_ID: nextWishId++,
          WISH_TYPE: binds.type,
          RECIPIENT_EMP_NO: String(binds.recipientEmpNo),
          SENDER_EMP_NO: String(binds.senderEmpNo),
          WISH_MESSAGE: binds.message,
          SENT_AT: new Date(),
          STATUS: binds.status,
          ERROR_MESSAGE: binds.err,
          READ_AT: null,
        });
        return { rows: [] };
      }
      if (/FROM XX_ZRV_EMP_CELEBRATION_WISHES W[\s\S]*JOIN XX_DIGI_EMP_MASTER E/.test(sql)) {
        let rows = wishes.filter((w) => w.RECIPIENT_EMP_NO === String(binds.rEmpNo));
        if (binds.type) rows = rows.filter((w) => w.WISH_TYPE === binds.type);
        return {
          rows: rows.map((w) => ({
            WISH_ID: w.WISH_ID,
            WISH_TYPE: w.WISH_TYPE,
            WISH_MESSAGE: w.WISH_MESSAGE,
            SENT_AT: w.SENT_AT,
            READ_AT: w.READ_AT,
            SENDER_EMP_NO: w.SENDER_EMP_NO,
            SENDER_FULL_NAME: employees[w.SENDER_EMP_NO]?.FULL_NAME ?? 'Unknown',
            SENDER_EMAIL: employees[w.SENDER_EMP_NO]?.EMAIL_ADDRESS ?? null,
          })),
        };
      }
      if (/UPDATE XX_ZRV_EMP_CELEBRATION_WISHES/.test(sql)) {
        let updated = 0;
        for (const wish of wishes) {
          if (
            String(wish.RECIPIENT_EMP_NO) === String(binds.rEmpNo) &&
            wish.READ_AT === null &&
            (!binds.type || wish.WISH_TYPE === binds.type)
          ) {
            wish.READ_AT = new Date();
            updated += 1;
          }
        }
        return { rowsAffected: updated };
      }
      throw new Error(`Unexpected query in fake DB: ${sql.slice(0, 80)}`);
    },
  };

  return {
    withConnection: async (_pool, work) => work(connection),
    withTransaction: async (_pool, work) => work(connection),
    wishes,
  };
}

describe('Celebration wishes service', () => {
  it('normalizes celebration type values', () => {
    assert.equal(normalizeCelebrationType(undefined), 'BIRTHDAY');
    assert.equal(normalizeCelebrationType('anniversary'), 'WORK_ANNIVERSARY');
    assert.equal(normalizeCelebrationType('work-anniversary'), 'WORK_ANNIVERSARY');
    assert.equal(normalizeCelebrationType('BIRTHDAY'), 'BIRTHDAY');
    assert.equal(normalizeCelebrationType('other'), null);
  });

  it('calculates completed years on the business date', () => {
    assert.equal(completedYears('2016-12-25', '2026-12-25'), 10);
    assert.equal(completedYears('2016-12-25', '2026-12-24'), 9);
    assert.equal(completedYears('bad', '2026-12-25'), 0);
  });

  it('returns today work anniversaries with dynamic years and excludes the viewer', async () => {
    const db = createFakeDb();
    const service = createBirthdayWishesService({
      withConnection: db.withConnection,
      withTransaction: db.withTransaction,
      now: () => new Date('2026-12-25T06:00:00Z'),
    });

    const list = await service.getTodayAnniversaries('2493');
    assert.equal(list.length, 1);
    assert.equal(list[0].employeeNumber, '2172');
    assert.equal(list[0].celebrationType, 'WORK_ANNIVERSARY');
    assert.equal(list[0].anniversaryYears, 10);
    assert.equal(list[0].pronoun, 'his');
    assert.equal(list[0].objectPronoun, 'him');
    assert.equal(list[0].avatarUrl, '/api/v1/hr/birthday-wishes/avatar/2172');

    const excluded = await service.getTodayAnniversaries('2172');
    assert.equal(excluded.length, 0);

    const combined = await service.getTodayCelebrations('2493');
    assert.equal(combined.length, 1);
    assert.equal(combined[0].celebrationType, 'WORK_ANNIVERSARY');
  });

  it('stores anniversary and birthday wishes independently and blocks duplicates and self-wishes', async () => {
    const db = createFakeDb();
    const service = createBirthdayWishesService({
      withConnection: db.withConnection,
      withTransaction: db.withTransaction,
      now: () => new Date('2026-12-25T06:00:00Z'),
    });

    const message = 'Happy 10th Work Anniversary, Zaid!';
    const anniversary = await service.sendWish({
      senderEmployeeNumber: '2493',
      birthdayEmployeeNumber: '2172',
      celebrationType: 'WORK_ANNIVERSARY',
      message,
    });
    assert.equal(anniversary.success, true);
    assert.equal(db.wishes.length, 1);
    assert.equal(db.wishes[0].WISH_TYPE, 'WORK_ANNIVERSARY');
    assert.equal(db.wishes[0].RECIPIENT_EMP_NO, '2172');
    assert.equal(db.wishes[0].SENDER_EMP_NO, '2493');
    assert.equal(db.wishes[0].WISH_MESSAGE, message);
    assert.ok(db.wishes[0].SENT_AT instanceof Date);

    const duplicateAnniversary = await service.sendWish({
      senderEmployeeNumber: '2493',
      birthdayEmployeeNumber: '2172',
      celebrationType: 'WORK_ANNIVERSARY',
      message,
    });
    assert.equal(duplicateAnniversary.success, false);
    assert.match(duplicateAnniversary.error, /Duplicate anniversary wish/);

    const birthday = await service.sendWish({
      senderEmployeeNumber: '2493',
      birthdayEmployeeNumber: '2172',
      celebrationType: 'BIRTHDAY',
      message: 'Happy Birthday!',
    });
    assert.equal(birthday.success, true);
    assert.equal(db.wishes.length, 2);
    assert.equal(db.wishes[1].WISH_TYPE, 'BIRTHDAY');

    const selfWish = await service.sendWish({
      senderEmployeeNumber: '2172',
      birthdayEmployeeNumber: '2172',
      celebrationType: 'WORK_ANNIVERSARY',
      message,
    });
    assert.equal(selfWish.success, false);
    assert.match(selfWish.error, /yourself/);

    const unsupported = await service.sendWish({
      senderEmployeeNumber: '2493',
      birthdayEmployeeNumber: '2172',
      celebrationType: 'GRADUATION',
      message,
    });
    assert.equal(unsupported.success, false);
    assert.match(unsupported.error, /Unsupported celebration type/);

    const anniversaryReceived = await service.getReceivedWishes('2172', 'WORK_ANNIVERSARY');
    assert.equal(anniversaryReceived.success, true);
    assert.equal(anniversaryReceived.wishes.length, 1);
    assert.equal(anniversaryReceived.wishes[0].wishType, 'WORK_ANNIVERSARY');
    assert.equal(anniversaryReceived.wishes[0].message, message);
    assert.equal(anniversaryReceived.wishes[0].senderFullName, 'Al Qallaf, Alnawar');

    const allReceived = await service.getReceivedWishes('2172');
    assert.equal(allReceived.wishes.length, 2);

    const invalidType = await service.getReceivedWishes('2172', 'GRADUATION');
    assert.equal(invalidType.success, false);
  });

  it('marks received wishes as read without deleting them', async () => {
    const db = createFakeDb();
    const service = createBirthdayWishesService({
      withConnection: db.withConnection,
      withTransaction: db.withTransaction,
      now: () => new Date('2026-12-25T06:00:00Z'),
    });

    await service.sendWish({
      senderEmployeeNumber: '2493',
      birthdayEmployeeNumber: '2172',
      celebrationType: 'WORK_ANNIVERSARY',
      message: 'Happy anniversary',
    });
    await service.sendWish({
      senderEmployeeNumber: '2493',
      birthdayEmployeeNumber: '2172',
      celebrationType: 'BIRTHDAY',
      message: 'Happy birthday',
    });

    const before = await service.getReceivedWishes('2172');
    assert.equal(before.wishes.length, 2);
    assert.equal(
      before.wishes.every((wish) => !wish.readAt),
      true,
    );

    const marked = await service.markReceivedWishesRead('2172', 'WORK_ANNIVERSARY');
    assert.equal(marked.success, true);
    assert.equal(marked.updatedCount, 1);

    const after = await service.getReceivedWishes('2172');
    assert.equal(after.wishes.length, 2);
    const anniversary = after.wishes.find((wish) => wish.wishType === 'WORK_ANNIVERSARY');
    const birthday = after.wishes.find((wish) => wish.wishType === 'BIRTHDAY');
    assert.ok(anniversary.readAt instanceof Date);
    assert.equal(birthday.readAt, null);

    const invalid = await service.markReceivedWishesRead('2172', 'GRADUATION');
    assert.equal(invalid.success, false);
  });
});
