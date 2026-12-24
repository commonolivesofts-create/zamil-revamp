(async () => {
  const mod = await import('../src/modules/auth/session.service.js');
  const oracle = await import('../src/database/oracle.js');
  await oracle.initializeDatabase();
  const db = { withConnection: oracle.withConnection, withTransaction: oracle.withTransaction };
  const service = mod.createSessionService({
    withConnection: db.withConnection,
    withTransaction: db.withTransaction,
    adminMfaRequired: false,
    touchIntervalMs: 0,
  });
  const res = await service.authenticate('oleNEwT5Qx5vEzQgnfo_J45jr4t3h_rTjptGyXaFp_w', {
    requestId: 'x',
  });
  console.log(JSON.stringify(res, null, 2));
  await oracle.closeDatabase();
})();
