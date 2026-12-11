/*
 * The history rows (XX_ZRV_WF2_ACTIONS) of one approval step, written together. A step appends
 * several rows (decision, level completed, level started, task assigned, status applied …) and
 * nothing inside the step reads them back until its e-mails render the recent history, so they
 * are collected and inserted in one round trip by flush(): call it before anything reads the
 * history (e-mail rendering) and before the step's transaction ends. Rows keep their order. The
 * rows only ever exist in the caller's transaction, so a failed step still leaves no history.
 */
export function createHistoryWriter(c, repository) {
  const pending = [];
  return {
    add(entry) {
      pending.push(entry);
    },
    async flush() {
      if (!pending.length) return;
      const rows = pending.splice(0);
      if (rows.length > 1 && typeof repository.insertActions === 'function') {
        await repository.insertActions(c, rows);
        return;
      }
      for (const row of rows) await repository.insertAction(c, row);
    },
  };
}
