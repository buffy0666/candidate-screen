import { redirect } from "next/navigation";

export default function JobsIndexRedirect() {
  redirect("/accounts");
}
