import { redirect } from "next/navigation";

// The legacy /candidates list is replaced by per-account candidate views.
// Send the user to the account picker so they can choose a workflow.
export default function CandidatesIndexRedirect() {
  redirect("/accounts");
}
