"use client";

import { Button } from "@/components/ui/button";
import { changePlatformUser } from "./actions";

export function AccountActions({
  id,
  active,
  removed,
}: {
  id: string;
  active: boolean;
  removed: boolean;
}) {
  return (
    <form
      action={changePlatformUser}
      className="flex flex-wrap gap-2"
      onSubmit={(event) => {
        const action = (
          event.nativeEvent as SubmitEvent
        ).submitter?.getAttribute("value");
        if (
          action === "remove" &&
          !window.confirm(
            "Remove this user’s access? Account data will be retained.",
          )
        )
          event.preventDefault();
      }}
    >
      <input type="hidden" name="user" value={id} />
      {active ? (
        <Button type="submit" name="action" value="suspend" variant="secondary">
          Suspend
        </Button>
      ) : (
        <Button
          type="submit"
          name="action"
          value="reactivate"
          variant="secondary"
        >
          Reactivate
        </Button>
      )}
      {!removed && (
        <Button type="submit" name="action" value="remove" variant="secondary">
          Remove access
        </Button>
      )}
    </form>
  );
}
