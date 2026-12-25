// What the Training Hub menu entries need to know about a person besides their permissions, from
// the GET /me answer (registry: `listedWhen` in trainingHub.module.js). The same rules as the
// standalone hub's menu.
export const trainingHubFacts = (me) => ({
  'trainingHub.approver': Boolean(
    me.counts?.approvals || me.isManager || me.decidesLegacySteps || me.delegatedTo,
  ),
  'trainingHub.team': Boolean(me.hasTeam),
  'trainingHub.profileOwner': Boolean(me.canEditJsm),
  'trainingHub.trainer': Boolean(me.isTrainer),
})
