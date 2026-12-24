export function enqueueEmail(repos, recipientId, templateCode, payload) {
  return repos.notifications.insert({
    channel: 'EMAIL',
    recipientId,
    templateCode,
    payload,
    status: 'QUEUED',
    attempts: 0,
    sentAt: null,
    errorText: null,
  });
}
