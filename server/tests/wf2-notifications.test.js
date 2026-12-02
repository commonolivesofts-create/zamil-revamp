import assert from 'node:assert/strict';
import request from 'supertest';
import { describe, it } from 'node:test';
import { defaultLevel } from '../src/modules/workflow-manager-v2/workflows/workflowModel.js';
import { createNotificationsService } from '../src/modules/workflow-manager-v2/runtime/notifications.service.js';
import { setupLiveForm } from './helpers/wf2Live.js';

const threeLevels = (numbers) => [
  {
    ...defaultLevel('supervisor', 'Supervisor'),
    approvers: [{ type: 'EMPLOYEE', employeeNumber: numbers.mahmood }],
    skipIfSameAsPrevious: false,
  },
  {
    ...defaultLevel('manager', 'Manager'),
    approvers: [{ type: 'EMPLOYEE', employeeNumber: numbers.bader }],
    skipIfSameAsPrevious: false,
  },
  {
    ...defaultLevel('department', 'Department representative'),
    approvers: [{ type: 'EMPLOYEE', employeeNumber: numbers.carol }],
    skipIfSameAsPrevious: false,
  },
];

describe('Workflow Manager V2 in-app notifications', () => {
  it('notifies only the activated level and follows the configured sequence to completion', async () => {
    const { f, ok, submit } = await setupLiveForm({ levels: threeLevels });
    const { instanceId } = await submit(4);
    const recipients = () =>
      f.wf2
        .state()
        .notifications.map((notification) => [
          notification.recipientUserId,
          notification.eventCode,
        ]);

    assert.deepEqual(recipients(), [[f.users.mahmood.userId, 'TASK_ASSIGNED']]);
    assert.equal(ok(await f.get('/notifications/unread-count', 'bader')).unreadCount, 0);

    const approve = async (as) => {
      const { myTask } = ok(await f.get(`/requests/${instanceId}`, as));
      return ok(
        await f.send(
          'post',
          `/tasks/${myTask.taskId}/decision`,
          { action: 'APPROVE', rowVersion: myTask.rowVersion },
          as,
        ),
      );
    };

    assert.equal((await approve('mahmood')).stages[1].status, 'ACTIVE');
    assert.deepEqual(recipients(), [
      [f.users.mahmood.userId, 'TASK_ASSIGNED'],
      [f.users.bader.userId, 'TASK_ASSIGNED'],
    ]);
    assert.equal(ok(await f.get('/notifications', 'carol')).length, 0);

    assert.equal((await approve('bader')).stages[2].status, 'ACTIVE');
    assert.deepEqual(recipients().slice(2), [[f.users.carol.userId, 'TASK_ASSIGNED']]);

    assert.equal((await approve('carol')).status, 'APPROVED');
    assert.deepEqual(recipients().slice(3), [[f.users.zaid.userId, 'APPROVED']]);
    assert.equal(ok(await f.get('/notifications/unread-count', 'zaid')).unreadCount, 1);
    assert.equal(
      ok(await f.get('/notifications?readStatus=UNREAD&category=OUTCOMES', 'zaid')).length,
      1,
    );
    assert.equal(ok(await f.get('/notifications?category=APPROVALS', 'zaid')).length, 0);
  });

  it('uses the configured level count, including a one-level workflow', async () => {
    const { f, ok, submit } = await setupLiveForm({
      levels: (numbers) => threeLevels(numbers).slice(0, 1),
    });
    const { instanceId } = await submit(3);
    assert.deepEqual(
      f.wf2.state().notifications.map((notification) => notification.eventCode),
      ['TASK_ASSIGNED'],
    );

    const { myTask } = ok(await f.get(`/requests/${instanceId}`, 'mahmood'));
    const approved = ok(
      await f.send(
        'post',
        `/tasks/${myTask.taskId}/decision`,
        { action: 'APPROVE', rowVersion: myTask.rowVersion },
        'mahmood',
      ),
    );
    assert.equal(approved.status, 'APPROVED');
    assert.deepEqual(
      f.wf2
        .state()
        .notifications.map((notification) => [
          notification.recipientUserId,
          notification.eventCode,
        ]),
      [
        [f.users.mahmood.userId, 'TASK_ASSIGNED'],
        [f.users.zaid.userId, 'APPROVED'],
      ],
    );
  });

  it('notifies the requester on rejection without notifying later approvers', async () => {
    const { f, ok, submit } = await setupLiveForm({ levels: threeLevels });
    const { instanceId } = await submit(5);
    const { myTask } = ok(await f.get(`/requests/${instanceId}`, 'mahmood'));
    const rejected = ok(
      await f.send(
        'post',
        `/tasks/${myTask.taskId}/decision`,
        { action: 'REJECT', comment: 'Not approved', rowVersion: myTask.rowVersion },
        'mahmood',
      ),
    );

    assert.equal(rejected.status, 'REJECTED');
    assert.deepEqual(
      f.wf2
        .state()
        .notifications.map((notification) => [
          notification.recipientUserId,
          notification.eventCode,
        ]),
      [
        [f.users.mahmood.userId, 'TASK_ASSIGNED'],
        [f.users.zaid.userId, 'REJECTED'],
      ],
    );
    assert.equal(ok(await f.get('/notifications', 'bader')).length, 0);
    assert.equal(ok(await f.get('/notifications', 'carol')).length, 0);
  });

  it('scopes reads to the recipient, marks read idempotently, and avoids duplicate submissions', async () => {
    const { f, ok, submit } = await setupLiveForm();
    const first = await submit(1);
    const notification = f.wf2.state().notifications[0];
    await submit(1);

    assert.equal(first.alreadySubmitted, false);
    assert.equal(f.wf2.state().notifications.length, 1);
    assert.equal(ok(await f.get('/notifications', 'mahmood')).length, 1);
    assert.equal(ok(await f.get('/notifications', 'nobody')).length, 0);

    const denied = await f.send(
      'post',
      `/notifications/${notification.notificationId}/read`,
      {},
      'bader',
    );
    assert.equal(denied.status, 404);

    for (let attempt = 0; attempt < 2; attempt += 1) {
      ok(await f.send('post', `/notifications/${notification.notificationId}/read`, {}, 'mahmood'));
    }
    assert.equal(ok(await f.get('/notifications/unread-count', 'mahmood')).unreadCount, 0);
    assert.ok(ok(await f.get('/notifications', 'mahmood'))[0].readAt);
  });

  it('filters by read state and category and marks all of the signed-in user’s notifications read', async () => {
    const { f, ok, submit } = await setupLiveForm();
    await submit(1);
    await submit(2);

    const unauthenticated = await request(f.app).get('/api/v1/workflow-v2/notifications');
    assert.equal(unauthenticated.status, 401);
    assert.equal(
      ok(await f.get('/notifications?readStatus=UNREAD&category=APPROVALS', 'mahmood')).length,
      2,
    );
    assert.equal(ok(await f.get('/notifications?readStatus=READ', 'mahmood')).length, 0);
    assert.equal(ok(await f.get('/notifications', 'nobody')).length, 0);

    const receipt = ok(await f.send('post', '/notifications/read-all', {}, 'mahmood'));
    assert.equal(receipt.updatedCount, 2);
    assert.equal(ok(await f.get('/notifications/unread-count', 'mahmood')).unreadCount, 0);
    assert.equal(
      ok(await f.get('/notifications?readStatus=READ&category=APPROVALS', 'mahmood')).length,
      2,
    );
    assert.equal(
      ok(await f.send('post', '/notifications/read-all', {}, 'mahmood')).updatedCount,
      0,
    );
    assert.equal(ok(await f.send('post', '/notifications/read-all', {}, 'bader')).updatedCount, 0);
  });

  it('returns an actionable schema error when notification storage is missing', async () => {
    const service = createNotificationsService({
      repository: {
        async listNotificationsFor() {
          throw Object.assign(new Error('table missing'), { code: 'ORA-00942' });
        },
      },
      withConnection: async (_pool, work) => work({}),
      logger: { error() {} },
    });

    await assert.rejects(service.list('user-1', { limit: 8, offset: 0 }), {
      statusCode: 503,
      code: 'WF2_NOTIFICATION_SCHEMA_MISSING',
    });
  });
});
