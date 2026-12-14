"use client";

import { useActionState } from "react";
import { Spinner } from "@/app/spinner";
import { buttonBase, inkFocusRing } from "@/app/ui";
import { GENERIC_ERROR } from "@/lib/errors";
import { withFallback } from "@/lib/with-fallback";
import { signOut } from "./actions";

const signOutAction = withFallback(signOut, { error: GENERIC_ERROR });

export function SignOutForm() {
  const [state, submit, pending] = useActionState(signOutAction, null);

  return (
    <form action={submit} className="flex flex-col items-end gap-1">
      <button
        type="submit"
        disabled={pending}
        className={`${buttonBase} ${inkFocusRing} border border-tiza/50 text-sm whitespace-nowrap text-tiza hover:bg-tiza hover:text-tinta`}
      >
        {pending && <Spinner />}
        Cerrar sesión
      </button>
      {state && (
        <p role="alert" className="text-sm font-medium text-lama">
          {state.error}
        </p>
      )}
    </form>
  );
}
