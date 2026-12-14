import oracledb from 'oracledb';

export async function findProfileImageVersion(connection, userId) {
  const result = await connection.execute(
    `SELECT TO_CHAR(updated_at AT TIME ZONE 'UTC', 'YYYYMMDDHH24MISSFF6') AS version
       FROM xx_zrv_user_profile_images WHERE user_id = :userId`,
    { userId },
    { outFormat: oracledb.OUT_FORMAT_OBJECT },
  );
  return result.rows[0]?.VERSION ?? null;
}

// Images are at most 5 MB (profileImage.service), so the BLOB is fetched inline as a Buffer in
// the query's own round trip instead of being streamed back in small LOB chunks.
export async function findProfileImage(connection, userId) {
  const result = await connection.execute(
    `SELECT image_blob, mime_type FROM xx_zrv_user_profile_images WHERE user_id = :userId`,
    { userId },
    { outFormat: oracledb.OUT_FORMAT_OBJECT, fetchInfo: { IMAGE_BLOB: { type: oracledb.BUFFER } } },
  );
  const row = result.rows[0];
  if (!row) return null;
  return { data: row.IMAGE_BLOB ?? Buffer.alloc(0), mimeType: row.MIME_TYPE };
}

export async function saveProfileImage(connection, { userId, data, mimeType }) {
  await connection.execute(
    `MERGE INTO xx_zrv_user_profile_images target
     USING (SELECT :userId AS user_id FROM dual) source
        ON (target.user_id = source.user_id)
      WHEN MATCHED THEN UPDATE SET target.image_blob = :data, target.mime_type = :mimeType,
        target.updated_at = (SYSTIMESTAMP AT TIME ZONE 'UTC')
      WHEN NOT MATCHED THEN INSERT (user_id, image_blob, mime_type)
        VALUES (:userId, :data, :mimeType)`,
    { userId, data: { val: data, type: oracledb.BLOB }, mimeType },
  );
}

export async function deleteProfileImage(connection, userId) {
  await connection.execute(`DELETE FROM xx_zrv_user_profile_images WHERE user_id = :userId`, {
    userId,
  });
}
