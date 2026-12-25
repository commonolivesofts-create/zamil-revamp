// Puts the BI Publisher reports of fusion-reports/ into the Fusion pod: one data model and one
// report per *.sql file, in the hub's own folder under /Custom.
//
//   npm run fusion:bip-deploy -- --hub=expense-hub [REPORT …]
//   npm run fusion:bip-deploy -- --hub=training-hub [REPORT …]
//   … --discovery   the diagnostic queries of the hub instead (metadata and counts only)
//   … --apply       uploads them, replacing earlier versions
//
// Without --apply it only lists what it would do and contacts nothing. It signs in with the BI
// author account in <PREFIX>_FUSION_BI_USER / <PREFIX>_FUSION_BI_PASSWORD, where <PREFIX> is
// EXPENSE_HUB or TRAINING_HUB, at <PREFIX>_FUSION_BASE_URL. It never prints credentials.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';

const REPORTS = path.resolve(import.meta.dirname, '../fusion-reports');
const TIMEOUT_MS = 60_000;
const HCM = 'ApplicationDB_HCM';
const FSCM = 'ApplicationDB_FSCM';

export const HUBS = Object.freeze({
  'expense-hub': {
    name: 'ExpenseHub',
    tag: 'EH',
    prefix: 'EXPENSE_HUB',
    folder: (env) => env.EXPENSE_HUB_FUSION_BIP_PATH_PREFIX || '/Custom/ExpenseHub',
    next: 'npm run fusion:expense-hub-bip-check -- --bi-user',
  },
  'training-hub': {
    name: 'TrainingHub',
    tag: 'TH',
    prefix: 'TRAINING_HUB',
    // The folder of the report the employee sync runs.
    folder: (env) =>
      path.posix.dirname(
        env.TRAINING_HUB_FUSION_EMPLOYEE_REPORT || '/Custom/TrainingHub/TH_HCM_EMPLOYEES.xdo',
      ),
    next: 'run the employee sync (Training Hub → Admin)',
  },
});

/** The database each query reads (docs/expensehub/INTEGRATION.md §4). */
export const DATA_SOURCES = Object.freeze({
  EH_HCM_EMPLOYEES: HCM,
  EH_AP_EMPLOYEE_PAYEES: FSCM,
  EH_GL_SEGMENT_VALUES: FSCM,
  EH_HCM_BUSINESS_TRIPS: HCM,
  EH_PAY_QUICK_PAYS: HCM,
  EH_AP_INVOICE_PAYMENTS: FSCM,
  EH_GL_DAILY_RATES: FSCM,
  EH_DISCOVER_COLUMNS: HCM,
  EH_DISCOVER_COUNTS: HCM,
  EH_DISCOVER_BANKS: HCM,
  EH_DISCOVER_PAYEES: FSCM,
  EH_DISCOVER_ORGS: HCM,
  EH_DISCOVER_LOOKUPS: FSCM,
  TH_HCM_EMPLOYEES: HCM,
});

export class DeployRefused extends Error {
  name = 'DeployRefused';
}

/** What a run would do: `{ hub, folder, apply, reports: [{ name, sql }] }`. Reads files only. */
export function planDeploy(argv, env) {
  const flags = argv.filter((arg) => arg.startsWith('--'));
  const hubName = flags.find((flag) => flag.startsWith('--hub='))?.slice('--hub='.length);
  const hub = Object.hasOwn(HUBS, hubName ?? '') ? HUBS[hubName] : null;
  if (!hub) throw new DeployRefused(`--hub= must be one of ${Object.keys(HUBS).join(', ')}`);
  const unknown = flags.find((f) => !['--apply', '--discovery', `--hub=${hubName}`].includes(f));
  if (unknown) throw new DeployRefused(`unknown argument ${unknown}`);

  const folder = hub.folder(env).replace(/\/+$/, '');
  if (!/^\/Custom\/[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*$/.test(folder)) {
    throw new DeployRefused(`it writes only to a folder inside /Custom, not to ${folder}`);
  }
  const dir = path.join(REPORTS, hubName, flags.includes('--discovery') ? 'discovery' : '');
  const available = existsSync(dir)
    ? readdirSync(dir).flatMap((file) => /^(\w+)\.sql$/.exec(file)?.[1] ?? [])
    : [];
  const named = argv.filter((arg) => !arg.startsWith('--'));
  const missing = named.find((name) => !available.includes(name));
  if (missing) throw new DeployRefused(`no ${missing}.sql in ${dir}`);
  if (!available.length) throw new DeployRefused(`no reports in ${dir}`);
  return {
    hub,
    folder,
    apply: flags.includes('--apply'),
    reports: (named.length ? named : available).map((name) => ({
      name,
      sql: readFileSync(path.join(dir, `${name}.sql`), 'utf8'),
    })),
  };
}

/** Data model (.xdm) and report (.xdo) of one query. Output columns = its UPPER-CASE aliases. */
export function buildReport(hub, name, sqlText, dataModelPath) {
  const sql = sqlText
    .replace(/\r\n/g, '\n')
    .replace(/^--.*\n/gm, '')
    .trim();
  const all = (pattern) => [...new Set([...sql.matchAll(pattern)].map((m) => m[1]))];
  const columns = all(/\bAS\s+([A-Z][A-Z0-9_]*)\b/g);
  const params = all(/:(P_[A-Z_]+)/g);
  const source = DATA_SOURCES[name];
  if (!source) throw new DeployRefused(`${name} has no data source in DATA_SOURCES`);
  const elements = columns
    .map(
      (c, i) =>
        `<element name="${c}" value="${c}" label="${c}" dataType="xsd:string" breakOrder="" fieldOrder="${i + 1}"/>`,
    )
    .join('\n');
  const dataModel = `<?xml version = '1.0' encoding = 'utf-8'?>
<dataModel xmlns="http://xmlns.oracle.com/oxp/xmlp" version="2.0" xmlns:xdm="http://xmlns.oracle.com/oxp/xmlp" xmlns:xsd="http://wwww.w3.org/2001/XMLSchema" defaultDataSourceRef="${source}">
<description><![CDATA[${hub.name} ${name} - generated from ${name}.sql]]></description>
<dataProperties>
<property name="include_parameters" value="false"/>
<property name="include_null_Element" value="true"/>
<property name="include_rowsettag" value="false"/>
<property name="xml_tag_case" value="upper"/>
<property name="generate_output_format" value="xml"/>
<property name="optimize_query_executions" value="false"/>
</dataProperties>
<dataSets>
<dataSet name="${hub.tag}" type="simple">
<sql dataSourceRef="${source}"><![CDATA[${sql}]]></sql>
</dataSet>
</dataSets>
<output rootName="DATA_DS" uniqueRowName="false">
<nodeList name="data-structure">
<dataStructure tagName="DATA_DS">
<group name="G_1" label="G_1" source="${hub.tag}">
${elements}
</group>
</dataStructure>
</nodeList>
</output>
<eventTriggers/>
<lexicals/>
<valueSets/>
<parameters>
${params.map((p, i) => `<parameter name="${p}" dataType="xsd:string" rowPlacement="${i + 1}"><input label="${p}"/></parameter>`).join('\n')}
</parameters>
<bursting/>
<display><layouts><layout name="${hub.tag}" left="0px" top="0px"/><layout name="DATA_DS" left="0px" top="0px"/></layouts><groupLinks/></display>
</dataModel>`;
  const report = `<?xml version = '1.0' encoding = 'utf-8'?>
<report xmlns="http://xmlns.oracle.com/oxp/xmlp" xmlns:xsd="http://wwww.w3.org/2001/XMLSchema" version="2.0" dataModel="true" useBIPParameters="true" producerName="${hub.name}" cachePerUser="true" cacheSmartRefresh="false" cacheUserRefresh="false">
<dataModel url="${dataModelPath}.xdm"/>
<description><![CDATA[${hub.name} ${name}. Read by the ${hub.name} sync - do not rename.]]></description>
<property name="showControls" value="true"/>
<property name="showReportLinks" value="true"/>
<property name="cacheDocument" value="false"/>
<property name="online" value="true"/>
<property name="openLinkInNewWindow" value="true"/>
<property name="autoRun" value="false"/>
<property name="controledByExtApp" value="false"/>
<property name="enableBursting" value="false"/>
<parameters paramPerLine="3" style="1">
${params.map((p) => `<parameter id="${p}" defaultValue="" fieldWidth="20" dataType="xsd:string" multiValuesAllowed="false" refreshParamOnChange="false" selectAll="false" templateParam="false" useNullForAll="false"/>`).join('\n')}
</parameters>
<templates default=""/>
</report>`;
  return { dataModel, report, columns, params };
}

/** A ZIP archive with one file, as the catalog wants its objects. */
export function zipOne(name, text) {
  const file = Buffer.from(name);
  const content = Buffer.from(text);
  const packed = deflateRawSync(content);
  const entry = Buffer.alloc(26);
  entry.writeUInt16LE(20, 0); // version needed
  entry.writeUInt16LE(8, 4); // deflate
  entry.writeUInt16LE(0x21, 8); // 1 Jan 1980
  entry.writeUInt32LE(crc32(content), 10);
  entry.writeUInt32LE(packed.length, 14);
  entry.writeUInt32LE(content.length, 18);
  entry.writeUInt16LE(file.length, 22);
  const local = Buffer.concat([Buffer.from('PK\x03\x04'), entry, file, packed]);
  const central = Buffer.concat([Buffer.from('PK\x01\x02\x14\x00'), entry, Buffer.alloc(14), file]);
  const end = Buffer.alloc(18);
  end.writeUInt16LE(1, 4);
  end.writeUInt16LE(1, 6);
  end.writeUInt32LE(central.length, 8);
  end.writeUInt32LE(local.length, 12);
  return Buffer.concat([local, central, Buffer.from('PK\x05\x06'), end]);
}

/** The pod and the BI author account, from the server's environment. */
export function connectionOf({ prefix }, env) {
  const names = ['BASE_URL', 'BI_USER', 'BI_PASSWORD'].map((name) => `${prefix}_FUSION_${name}`);
  const missing = names.filter((name) => !env[name]);
  if (missing.length) throw new DeployRefused(`set ${missing.join(', ')} first`);
  const [baseUrl, user, password] = names.map((name) => env[name]);
  if (!baseUrl.startsWith('https://')) throw new DeployRefused(`${names[0]} must use https`);
  return { baseUrl: baseUrl.replace(/\/+$/, ''), user, password };
}

const escape = (value) =>
  String(value).replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c]);
const faultOf = (body) =>
  /<faultstring>([\s\S]*?)<\/faultstring>/.exec(body)?.[1]?.slice(0, 400) ?? '';

/** The calls of the BI Publisher catalog this script needs, all inside `folder`. */
function createCatalog({ baseUrl, user, password }, folder, fetchImpl) {
  const call = async (operation, inner) => {
    const response = await fetchImpl(`${baseUrl}/xmlpserver/services/v2/CatalogService`, {
      method: 'POST',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: '' },
      body:
        `<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:v2="http://xmlns.oracle.com/oxp/service/v2">` +
        `<soapenv:Header/><soapenv:Body><v2:${operation}>${inner}<v2:userID>${escape(user)}</v2:userID>` +
        `<v2:password>${escape(password)}</v2:password></v2:${operation}></soapenv:Body></soapenv:Envelope>`,
    });
    return { status: response.status, body: await response.text() };
  };
  const inside = (objectPath) => {
    if (!objectPath.startsWith(`${folder}/`)) throw new Error(`refusing to touch ${objectPath}`);
    return escape(objectPath);
  };
  const remove = (objectPath) =>
    call('deleteObject', `<v2:objectAbsolutePath>${inside(objectPath)}</v2:objectAbsolutePath>`);
  return {
    remove,
    async createFolder() {
      const { status, body } = await call(
        'createFolder',
        `<v2:folderAbsolutePath>${escape(folder)}</v2:folderAbsolutePath>`,
      );
      if (status === 200) return 'created';
      if (/Duplicate/.test(body)) return 'exists';
      throw new Error(`folder ${folder}: HTTP ${status} ${faultOf(body)}`);
    },
    /** uploadObject never overwrites, so the previous copy is removed first. */
    async upload(objectPath, extension, archive) {
      await remove(`${objectPath}.${extension}`);
      const { status, body } = await call(
        'uploadObject',
        `<v2:reportObjectAbsolutePathURL>${inside(objectPath)}</v2:reportObjectAbsolutePathURL>` +
          `<v2:objectType>${extension}z</v2:objectType>` +
          `<v2:objectZippedData>${archive.toString('base64')}</v2:objectZippedData>`,
      );
      return status === 200 ? 'OK' : `FAILED: HTTP ${status} ${faultOf(body)}`;
    },
    async list() {
      const { body } = await call(
        'getFolderContents',
        `<v2:folderAbsolutePath>${escape(folder)}</v2:folderAbsolutePath>`,
      );
      return [...body.matchAll(/<(?:\w+:)?absolutePath>([^<]*)<\/(?:\w+:)?absolutePath>/g)]
        .map((m) => m[1])
        .filter((found) => found.startsWith(`${folder}/`));
    },
  };
}

/**
 * Carries out a plan; without `plan.apply` it only prints it.
 * @returns {Promise<number>} how many reports failed
 */
export async function deploy(
  plan,
  env,
  { print = console.log, fetchImpl = fetch, now = new Date() } = {},
) {
  const { hub, folder, apply, reports } = plan;
  // Fusion's BI servers cache data models by path: a new path takes effect at once on all of them.
  const version = `V${now.toISOString().replace(/\D/g, '').slice(0, 14)}`;
  const built = reports.map(({ name, sql }) => {
    const dataModelPath = `${folder}/${name}_DM_${version}`;
    return { name, dataModelPath, ...buildReport(hub, name, sql, dataModelPath) };
  });
  const describe = ({ name, columns, params }) =>
    `${folder}/${name}: ${columns.length} columns, parameters ${params.join(', ') || 'none'}`;
  if (!apply) {
    built.forEach((report) => print(`  to upload  ${describe(report)}`));
    print('Nothing was sent to Fusion. Add --apply to upload.');
    return 0;
  }

  const connection = connectionOf(hub, env);
  const catalog = createCatalog(connection, folder, fetchImpl);
  print(
    `Pod ${new URL(connection.baseUrl).host}, folder ${folder}: ${await catalog.createFolder()}`,
  );
  let failed = 0;
  for (const report of built) {
    const { name, dataModelPath } = report;
    const dataModel = await catalog.upload(
      dataModelPath,
      'xdm',
      zipOne('_datamodel.xdm', report.dataModel),
    );
    // The report in use is replaced only when its new data model is there.
    const uploaded =
      dataModel === 'OK'
        ? await catalog.upload(`${folder}/${name}`, 'xdo', zipOne('_report.xdo', report.report))
        : 'not replaced';
    print(`  ${describe(report)}: data model ${dataModel}, report ${uploaded}`);
    if (uploaded !== 'OK') {
      failed += 1;
      continue;
    }
    // Earlier data models of this report, and of no other.
    const earlier = new RegExp(`^${folder}/${name}_DM(_V\\d+)?\\.xdm$`);
    for (const old of await catalog.list()) {
      if (old !== `${dataModelPath}.xdm` && earlier.test(old)) await catalog.remove(old);
    }
  }
  print(failed ? `${failed} failed` : `Done. Next: ${hub.next}`);
  return failed;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    const plan = planDeploy(process.argv.slice(2), process.env);
    process.exitCode = (await deploy(plan, process.env)) ? 1 : 0;
  } catch (error) {
    // The message only: a request carries the password in its body.
    console.error(`${error instanceof DeployRefused ? 'Refused' : 'Failed'}: ${error.message}`);
    process.exitCode = 1;
  }
}
