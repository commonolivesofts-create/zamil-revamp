import oracledb from 'oracledb';
import { randomUUID } from 'node:crypto';
import { executeRows } from '../../../database/queryHelpers.js';
import { DISPOSAL, typeList } from './materialForms.js';

// APP_BU_INFO.inventory in the active CI3 constants. BU IDs are not inventory IDs.
const organizations = { AAP: '300000003595398', PKG: '300000003595383' };
const businessUnits = { AAP: '300000003618177', PKG: '300000003618190' };
// Business units (formerly IPP and FPP; only the names changed, the organization ids are the same).
const businessUnitNames = { AAP: 'AAP BU', PKG: 'PKG BU' };
const OUT_ID = { dir: oracledb.BIND_OUT, type: oracledb.STRING };

export async function inventory(connection, { division, q, code }) {
  const organization = organizations[division];
  if (code) {
    return executeRows(
      connection,
      `SELECT s.subinventory_code AS "subinventory", SUM(s.transaction_quantity) AS "available"
       FROM XX_DIGI_ITEM_ONHAND_QTY s
       WHERE s.organization_id = :organization AND s.subinventory_code IS NOT NULL
         AND s.inventory_item_id = (
           SELECT MAX(m.inventory_item_id) FROM XX_DIGI_ITEM_MASTER m
           WHERE m.organization_id = :organization AND m.segment1 = :code AND m.STOCK_ENABLED_FLAG = 'Y'
           HAVING COUNT(DISTINCT m.inventory_item_id) = 1)
       GROUP BY s.subinventory_code
       ORDER BY s.subinventory_code`,
      { organization, code },
    );
  }
  return executeRows(
    connection,
    `SELECT DISTINCT m.segment1 AS "code", m.description AS "description",
       NVL(m.weight_uom_code,'Kg') AS "unit"
     FROM XX_DIGI_ITEM_MASTER m
     WHERE m.organization_id = :organization
       AND m.STOCK_ENABLED_FLAG = 'Y'
       AND (:q IS NULL OR INSTR(UPPER(m.segment1), UPPER(:q)) = 1
         OR INSTR(UPPER(m.description), UPPER(:q)) > 0)
     ORDER BY "code" FETCH FIRST 50 ROWS ONLY`,
    { organization, q: q || null },
  );
}

export async function requester(connection, userId) {
  const [row] = await executeRows(
    connection,
    `SELECT TO_CHAR(MAX(e.user_id)) AS OWNER_ID,
       MAX(e.full_name) AS REQUESTOR_NAME, MAX(e.email_address) AS REQUESTOR_EMAIL,
       MAX(e.supervisor_name) AS MANAGER_NAME
     FROM xx_digi_emp_master e
     JOIN xx_zrv_users u ON u.employee_number = e.employee_number
     WHERE u.user_id = :userId AND e.current_emp_flag = 'Y'
     HAVING COUNT(DISTINCT e.user_id) = 1
       AND COUNT(DISTINCT e.employee_number) = 1
       AND COUNT(DISTINCT e.full_name) = 1`,
    { userId },
  );
  return row?.OWNER_ID ? row : null;
}

export async function legacyOwner(connection, userId) {
  return (await requester(connection, userId))?.OWNER_ID;
}

async function verifiedLines(connection, { division, lines }) {
  const organization = organizations[division];
  const result = [];
  for (const [index, line] of lines.entries()) {
    // Like CI3, cost comes from the item's cost row (this organization first) and may be missing (0).
    const items = await executeRows(
      connection,
      `SELECT m.inventory_item_id AS "itemId", m.description AS "description",
         NVL(m.weight_uom_code, 'Kg') AS "unit",
         NVL(MAX(c.item_cost) KEEP (DENSE_RANK FIRST ORDER BY
           CASE WHEN c.organization_id = m.organization_id THEN 0 ELSE 1 END), 0) AS "unitCost"
       FROM XX_DIGI_ITEM_MASTER m
       LEFT JOIN XX_DIGI_ITEM_COST c ON c.inventory_item_id = m.inventory_item_id
       WHERE m.organization_id = :organization AND m.segment1 = :code
       GROUP BY m.inventory_item_id, m.description, m.weight_uom_code`,
      { organization, code: line.code },
    );
    if (items.length !== 1) {
      return { error: 'This item code is not available for this division.', field: 'code' };
    }
    const item = items[0];
    // CI3 does not require a subinventory; without one there is no stock to check.
    if (!line.subinventory) {
      const totalCost = Math.round(line.quantity * Number(item.unitCost) * 100) / 100;
      result.push({
        line: index + 1,
        code: line.code,
        description: item.description,
        quantity: line.quantity,
        unit: item.unit,
        unitCost: item.unitCost,
        totalCost,
        remarks: line.remarks ?? null,
        subinventory: null,
        available: null,
      });
      continue;
    }
    const [stock] = await executeRows(
      connection,
      `SELECT SUM(transaction_quantity) AS "available"
       FROM XX_DIGI_ITEM_ONHAND_QTY
       WHERE organization_id = :organization
         AND inventory_item_id = :itemId AND subinventory_code = :subinventory`,
      { organization, itemId: item.itemId, subinventory: line.subinventory },
    );
    const available = Number(stock?.available);
    if (!Number.isFinite(available) || line.quantity > available) {
      return {
        error: 'Requested quantity exceeds current stock in this subinventory.',
        field: 'quantity',
      };
    }
    const totalCost = Math.round(line.quantity * Number(item.unitCost) * 100) / 100;
    result.push({
      line: index + 1,
      code: line.code,
      description: item.description,
      quantity: line.quantity,
      unit: item.unit,
      unitCost: item.unitCost,
      totalCost,
      remarks: line.remarks ?? null,
      subinventory: line.subinventory,
      available,
    });
  }
  return { lines: result };
}

export async function insertHeader(
  connection,
  { owner, profile, type, division, lines, form = DISPOSAL },
) {
  const bookValue =
    Math.round(lines.reduce((total, line) => total + line.totalCost, 0) * 100) / 100;
  const result = await connection.execute(
    `INSERT INTO XXZP.XXZP_MDF_HEADER
       (UUID, FORM_TYPE, DIVISION, FILLED_ON, REQUESTED_BY, REQUESTOR_NAME,
        REVIEWED_BY, ATTRIBUTE4, ATTRIBUTE5, BOOK_VALUE, DIRECT_MANAGER_EMAIL, TYPE_OF_FORM)
     VALUES
       (:uuid, :type, :division, SYSDATE, :owner, :requester, :manager,
        :email, :manager, :bookValue, :managerEmail, :typeOfForm)
     RETURNING HEADER_ID INTO :headerId`,
    {
      uuid: randomUUID(),
      type,
      division: businessUnits[division],
      owner,
      requester: profile.REQUESTOR_NAME,
      manager: profile.MANAGER_NAME ?? '-',
      email: profile.REQUESTOR_EMAIL ?? '-',
      managerEmail: null,
      bookValue,
      typeOfForm: form.typeOfForm,
      headerId: OUT_ID,
    },
  );
  const id = result.outBinds.headerId[0];
  const reference = `${businessUnitNames[division]}-${id}`;
  await connection.execute(
    'UPDATE XXZP.XXZP_MDF_HEADER SET REFERENCE_NUMBER = :reference WHERE HEADER_ID = :id',
    { reference, id },
  );
  return id;
}

export async function lockDraft(connection, owner, id, form = DISPOSAL) {
  const [row] = await executeRows(
    connection,
    `SELECT TO_CHAR(header_id) AS "id", reference_number AS "reference",
       form_type AS "type", division AS "businessUnit", request_status AS "status"
     FROM XXZP.XXZP_MDF_HEADER
     WHERE header_id = :id AND requested_by = :owner
       AND form_type IN ${typeList(form)}
     FOR UPDATE`,
    { id, owner },
  );
  return row ?? null;
}

export async function updateHeader(connection, { id, type, division, lines, form = DISPOSAL }) {
  const bookValue =
    Math.round(lines.reduce((total, line) => total + line.totalCost, 0) * 100) / 100;
  await connection.execute(
    `UPDATE XXZP.XXZP_MDF_HEADER
     SET FORM_TYPE = :type, DIVISION = :division, BOOK_VALUE = :bookValue,
         REFERENCE_NUMBER = :reference,
         TYPE_OF_FORM = :typeOfForm
     WHERE HEADER_ID = :id AND REQUEST_STATUS IS NULL`,
    {
      id,
      type,
      division: businessUnits[division],
      bookValue,
      typeOfForm: form.typeOfForm,
      reference: `${businessUnitNames[division]}-${id}`,
    },
  );
  await connection.execute('DELETE FROM XXZP.XXZP_MDF_LINES WHERE HEADER_ID = :id', { id });
}

export async function insertLines(connection, headerId, lines) {
  for (const line of lines) {
    await connection.execute(
      `INSERT INTO XXZP.XXZP_MDF_LINES
         (HEADER_ID, SERIAL_NUMBER, CODE, DESCRIPTION, QUANTITY, UOM,
          UNIT_COST, TOTAL_COST, REMARKS, SUBINV, ONHAND, UUID)
       VALUES (:headerId, :serial, :code, :description, :quantity, :unit,
          :unitCost, :totalCost, :remarks, :subinventory, :available, :uuid)`,
      {
        headerId,
        serial: line.line,
        code: line.code,
        description: line.description,
        quantity: line.quantity,
        unit: line.unit,
        unitCost: line.unitCost,
        totalCost: line.totalCost,
        remarks: line.remarks,
        subinventory: line.subinventory,
        available:
          line.available === null || line.available === undefined ? null : String(line.available),
        uuid: randomUUID(),
      },
    );
  }
}

export async function insertAttachment(connection, headerId, fileName) {
  const result = await connection.execute(
    `INSERT INTO XXZP.XXZP_ALL_ATTACHMENTS (UUID, FORM_HEADER_ID, FORM_NAME, FILE_NAME, ATTACHED_ON)
     VALUES (:uuid, :headerId, 'MDF', :fileName, SYSDATE)
     RETURNING HEADER_ID INTO :attachmentId`,
    { uuid: randomUUID(), headerId, fileName, attachmentId: OUT_ID },
  );
  return result.outBinds.attachmentId[0];
}

const ofForm = (form) => `h.form_type IN ${typeList(form)}`;
const scope = (form) => `h.requested_by = :owner AND ${ofForm(form)}`;
const header = `TO_CHAR(h.header_id) AS "id", h.reference_number AS "reference",
  h.form_type AS "type", h.requestor_name AS "requester",
  DECODE(h.division,300000003618177,'AAP',300000003618190,'PKG') AS "division",
  NVL(TRIM(h.request_status),'Draft') AS "status",
  TO_CHAR(h.filled_on,'YYYY-MM-DD') AS "created"`;

export async function report(connection, owner, query, form = DISPOSAL) {
  const { page, limit, q, type, division, status, dateFrom, dateTo } = query;
  const conditions = [scope(form)];
  const binds = { owner };
  if (q) {
    conditions.push(
      '(INSTR(UPPER(h.reference_number),UPPER(:q)) > 0 OR INSTR(UPPER(h.requestor_name),UPPER(:q)) > 0)',
    );
    binds.q = q;
  }
  if (type) {
    conditions.push('h.form_type = :type');
    binds.type = type;
  }
  if (division) {
    conditions.push('h.division = :division');
    binds.division = businessUnits[division];
  }
  if (status) {
    // Older rows store an approved request as Approved instead of Accepted.
    conditions.push(
      status === 'Accepted'
        ? "TRIM(h.request_status) IN (:status,'Approved')"
        : "NVL(TRIM(h.request_status),'Draft') = :status",
    );
    binds.status = status;
  }
  if (dateFrom) {
    conditions.push("h.filled_on >= TO_DATE(:dateFrom,'YYYY-MM-DD')");
    binds.dateFrom = dateFrom;
  }
  if (dateTo) {
    conditions.push("h.filled_on < TO_DATE(:dateTo,'YYYY-MM-DD') + 1");
    binds.dateTo = dateTo;
  }
  const source = `FROM XXZP.XXZP_MDF_HEADER h WHERE ${conditions.join(' AND ')}`;
  const [count] = await executeRows(connection, `SELECT COUNT(*) AS TOTAL ${source}`, binds);
  const items = await executeRows(
    connection,
    `
    WITH selected AS (SELECT ${header}, h.header_id
      ${source} ORDER BY h.header_id DESC OFFSET :skip ROWS FETCH NEXT :pageSize ROWS ONLY)
    SELECT s."id",s."reference",s."type",s."requester",s."division",s."status",s."created",
      w.pending AS "pending", w.started AS "started", w.finished AS "finished", w.last_action AS "lastAction"
    FROM selected s OUTER APPLY (
      SELECT MAX(CASE WHEN status='Open' AND type_param IS NULL THEN to_user END) pending,
        TO_CHAR(MIN(begin_date),'YYYY-MM-DD') started,
        CASE WHEN COUNT(CASE WHEN status='Open' THEN 1 END)=0 THEN TO_CHAR(MAX(end_date),'YYYY-MM-DD') END finished,
        MAX(CASE WHEN status='Close' THEN CASE mail_status WHEN 'Accept' THEN from_user || ' - Approved'
          WHEN 'Reject' THEN to_user || ' - Rejected' ELSE from_user END END)
          KEEP (DENSE_RANK LAST ORDER BY CASE WHEN status='Close' THEN notification_id END NULLS FIRST) last_action
      FROM XXPHP_WORKFLOW WHERE msg_type='MDF' AND user_key=s.header_id
    ) w ORDER BY s.header_id DESC`,
    { ...binds, skip: (page - 1) * limit, pageSize: limit },
  );
  return { items, total: count.TOTAL, page, limit };
}

/** One request. `owner` null reads it for a verified workflow participant (no owner scope). */
export async function detail(connection, owner, id, form = DISPOSAL) {
  const where = owner === null ? ofForm(form) : scope(form);
  const from = `FROM XXZP.XXZP_MDF_HEADER h WHERE ${where} AND h.header_id=:id`;
  const binds = owner === null ? { id } : { owner, id };
  const [record] = await executeRows(
    connection,
    `SELECT ${header}, h.reviewed_by AS "manager", h.is_required AS "groupApproval"
     ${from}`,
    binds,
  );
  if (!record) return null;
  const [ownerRow] = await executeRows(
    connection,
    `SELECT h.requested_by AS "ownerId", h.division AS "businessUnit" ${from}`,
    binds,
  );
  record.isOwner = String(ownerRow.ownerId) === String(owner);
  record.businessUnit = ownerRow.businessUnit;
  const lines = await executeRows(
    connection,
    `SELECT l.line_number AS "line",l.code AS "code",l.description AS "description",
       l.subinv AS "subinventory",l.quantity AS "quantity",l.uom AS "unit",l.remarks AS "remarks"
     FROM XXZP.XXZP_MDF_LINES l
     WHERE l.header_id IN (SELECT h.header_id ${from}) ORDER BY l.line_number`,
    binds,
  );
  const attachments = await executeRows(
    connection,
    `SELECT TO_CHAR(a.header_id) AS "id", a.file_name AS "fileName",
       TO_CHAR(a.attached_on,'YYYY-MM-DD') AS "attachedOn"
     FROM XXZP.XXZP_ALL_ATTACHMENTS a
     WHERE a.form_header_id IN (SELECT h.header_id ${from}) AND a.form_name='MDF'
     ORDER BY a.header_id`,
    binds,
  );
  const history = await executeRows(
    connection,
    `SELECT w.to_user AS "recipient",w.mail_status AS "action",
       w.status AS "status", TO_CHAR(w.begin_date,'YYYY-MM-DD HH24:MI') AS "started",
       TO_CHAR(w.end_date,'YYYY-MM-DD HH24:MI') AS "finished"
     FROM XXPHP_WORKFLOW w
     WHERE w.msg_type='MDF' AND w.user_key IN (SELECT h.header_id ${from})
     ORDER BY w.notification_id`,
    binds,
  );
  return { ...record, lines, history, attachments };
}

export async function attachment(connection, owner, id, attachmentId, form = DISPOSAL) {
  const [row] = await executeRows(
    connection,
    `SELECT a.file_name AS "fileName", a.header_id AS "id"
     FROM XXZP.XXZP_ALL_ATTACHMENTS a
     JOIN XXZP.XXZP_MDF_HEADER h ON h.header_id = a.form_header_id
     WHERE h.header_id = :id AND h.requested_by = :owner
       AND h.form_type IN ${typeList(form)}
       AND a.header_id = :attachmentId AND a.form_name='MDF'`,
    { owner, id, attachmentId },
  );
  return row ?? null;
}

export { verifiedLines };
