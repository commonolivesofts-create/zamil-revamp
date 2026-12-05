import oracledb from 'oracledb';

const options = { outFormat: oracledb.OUT_FORMAT_OBJECT };

/** Shared employee-master picker query for the Arabic and English salary certificates. */
export async function searchCertificateEmployees(
  connection,
  { q = '', page = 1, pageSize = 100 } = {},
  { includeArabicName = false } = {},
) {
  const nameColumns = includeArabicName ? 'FULL_NAME_AR, FULL_NAME' : 'FULL_NAME';
  const namePredicates = includeArabicName
    ? `OR UPPER(FULL_NAME_AR) LIKE '%' || UPPER(:q) || '%'
          OR UPPER(FULL_NAME) LIKE '%' || UPPER(:q) || '%'`
    : `OR UPPER(FULL_NAME) LIKE '%' || UPPER(:q) || '%'`;
  const result = await connection.execute(
    `SELECT EMPLOYEE_NUMBER, ${nameColumns}
       FROM (
         SELECT DISTINCT EMPLOYEE_NUMBER, ${nameColumns}
           FROM XX_DIGI_EMP_MASTER
          WHERE (
            :q IS NULL
            OR EMPLOYEE_NUMBER LIKE '%' || :q || '%'
            ${namePredicates}
          )
       )
      ORDER BY EMPLOYEE_NUMBER
      OFFSET :offset ROWS
      FETCH NEXT :pageSize ROWS ONLY`,
    {
      q: q || null,
      offset: (page - 1) * pageSize,
      pageSize,
    },
    options,
  );

  return result.rows;
}
