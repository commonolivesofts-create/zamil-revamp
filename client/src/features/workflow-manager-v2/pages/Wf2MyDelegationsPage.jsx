import DelegationsView from '../delegations/DelegationsView.jsx'

// /workflow-manager-v2/my-delegations (MY_DELEGATIONS:VIEW): my substitutes and whom I cover.
export default function Wf2MyDelegationsPage() {
  return <DelegationsView admin={false} />
}
