// The Fusion report sources and their upload script. Nothing here contacts Fusion.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { inflateRawSync } from 'node:zlib';
import { DATA_SOURCES, deploy, planDeploy, zipOne } from '../scripts/fusion-bip-deploy.js';
import { GUIDE, buildGuide } from '../scripts/fusion-bip-guide.js';
import { BIP_REPORTS } from '../src/modules/expense-hub/integrations/fusion/client.js';

const ENV = {
  EXPENSE_HUB_FUSION_BASE_URL: 'https://pod.test/',
  EXPENSE_HUB_FUSION_BI_USER: 'author',
  EXPENSE_HUB_FUSION_BI_PASSWORD: 'p&ss',
};

/** Runs a plan against a fake catalog; returns the printed lines and the operations sent. */
async function run(argv, { env = ENV, answer = () => ({ status: 200, body: '' }) } = {}) {
  const lines = [];
  const calls = [];
  const failed = await deploy(planDeploy(argv, env), env, {
    print: (line) => lines.push(line),
    now: new Date('2026-12-25T10:00:00Z'),
    fetchImpl: async (url, { body }) => {
      const operation = /<soapenv:Body><v2:(\w+)>/.exec(body)[1];
      const target = /(?:PathURL|Path)>([^<]*)</.exec(body)[1];
      calls.push([operation, target]);
      const { status, body: text } = answer(operation, target);
      return { status, text: async () => text };
    },
  });
  return { failed, calls, text: lines.join('\n') };
}

describe('fusion-bip-deploy', () => {
  it('has a query and a data source for every report the server reads', () => {
    const names = planDeploy(['--hub=expense-hub'], {}).reports.map((r) => r.name);
    assert.deepEqual(names.sort(), [...BIP_REPORTS].sort());
    const others = [
      ...planDeploy(['--hub=expense-hub', '--discovery'], {}).reports,
      ...planDeploy(['--hub=training-hub'], {}).reports,
    ].map((r) => r.name);
    assert.deepEqual([...names, ...others].sort(), Object.keys(DATA_SOURCES).sort());
  });

  it('only lists without --apply, even without credentials', async () => {
    for (const hub of ['expense-hub', 'training-hub']) {
      const { calls, text, failed } = await run([`--hub=${hub}`], { env: {} });
      assert.equal(failed, 0);
      assert.deepEqual(calls, []);
      assert.match(text, /HCM_EMPLOYEES: \d+ columns, parameters P_AS_OF_DATE/);
      assert.match(text, /Nothing was sent/);
    }
  });

  it('refuses unknown arguments, other folders and missing credentials', async () => {
    const plan = (argv, env = {}) => planDeploy(argv, env);
    assert.throws(() => plan([]), /--hub= must be one of/);
    assert.throws(() => plan(['--hub=toString']), /--hub= must be one of/);
    assert.throws(() => plan(['--hub=expense-hub', '--force']), /unknown argument/);
    assert.throws(() => plan(['--hub=expense-hub', 'EH_NOPE']), /no EH_NOPE.sql/);
    assert.throws(() => plan(['--hub=training-hub', '--discovery']), /no reports/);
    for (const folder of ['/Shared', '/Custom', '/Custom/../Financials']) {
      const env = { EXPENSE_HUB_FUSION_BIP_PATH_PREFIX: folder };
      assert.throws(() => plan(['--hub=expense-hub'], env), /inside \/Custom/, folder);
    }
    await assert.rejects(
      run(['--hub=expense-hub', '--apply'], { env: {} }),
      /set EXPENSE_HUB_FUSION_BASE_URL/,
    );
    await assert.rejects(
      run(['--hub=expense-hub', '--apply'], {
        env: { ...ENV, EXPENSE_HUB_FUSION_BASE_URL: 'http://pod.test' },
      }),
      /https/,
    );
  });

  it('uploads with --apply and removes only earlier data models of the same report', async () => {
    const F = '/Custom/ExpenseHub';
    const model = `${F}/EH_GL_DAILY_RATES_DM_V20261225100000`;
    const listed = [
      `${model}.xdm`,
      `${F}/EH_GL_DAILY_RATES_DM.xdm`,
      `${F}/EH_GL_DAILY_RATES_DM_V20261023141530.xdm`,
      `${F}/EH_HCM_EMPLOYEES_DM.xdm`,
    ];
    const { calls, text, failed } = await run(
      ['--hub=expense-hub', 'EH_GL_DAILY_RATES', '--apply'],
      {
        answer: (operation) => ({
          status: 200,
          body:
            operation === 'getFolderContents'
              ? listed.map((p) => `<absolutePath>${p}</absolutePath>`).join('')
              : '',
        }),
      },
    );
    assert.equal(failed, 0);
    assert.deepEqual(calls, [
      ['createFolder', F],
      ['deleteObject', `${model}.xdm`],
      ['uploadObject', model],
      ['deleteObject', `${F}/EH_GL_DAILY_RATES.xdo`],
      ['uploadObject', `${F}/EH_GL_DAILY_RATES`],
      ['getFolderContents', F],
      ['deleteObject', listed[1]],
      ['deleteObject', listed[2]],
    ]);
    assert.doesNotMatch(text, /author|p&ss/);
  });

  it('keeps the report in use when its new data model is refused', async () => {
    const { calls, failed } = await run(['--hub=expense-hub', 'EH_GL_DAILY_RATES', '--apply'], {
      answer: (operation) => ({ status: operation === 'uploadObject' ? 500 : 200, body: '' }),
    });
    assert.equal(failed, 1);
    assert.ok(!calls.some(([, target]) => target.endsWith('.xdo')));
  });

  it('zips one file', () => {
    const zip = zipOne('_report.xdo', '<report>é</report>');
    const size = zip.readUInt32LE(18);
    const start = 30 + zip.readUInt16LE(26);
    assert.equal(zip.toString('utf8', 30, start), '_report.xdo');
    assert.equal(
      inflateRawSync(zip.subarray(start, start + size)).toString(),
      '<report>é</report>',
    );
  });
});

it('the setup guide shows the SQL of the project (npm run fusion:bip-guide)', () => {
  assert.equal(readFileSync(GUIDE, 'utf8').replace(/\r\n/g, '\n'), buildGuide());
});
