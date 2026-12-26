import { Notice } from "@/components/ui/Notice";
import { emailsLeaveTheSite } from "@/lib/staff/people";

/** Says at the top of every email screen if emails reach people. */
export function PreviewLine() {
  return (
    <div className="cat-notes">
      {emailsLeaveTheSite() ? (
        <Notice tone="warn" title="Emails are being sent">Email delivery is on. Waiting emails go to real addresses with the next run.</Notice>
      ) : (
        <Notice title="Nothing leaves this preview">Email delivery is off. Every email stays here for you to read, and no member receives one.</Notice>
      )}
    </div>
  );
}
