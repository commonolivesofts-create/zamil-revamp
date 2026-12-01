import DelegationsView from '../delegations/DelegationsView.jsx'

// /workflow-manager-v2/delegations (DELEGATION_ADMIN:VIEW): anyone's delegations, with reasons.
export default function Wf2DelegationsPage() {
  return <DelegationsView admin />
}
