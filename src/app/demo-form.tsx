"use client";

import { useActionState } from "react";
import { signInDemo } from "@/app/(auth)/actions";
import { Spinner } from "@/app/spinner";
import { buttonBase } from "@/app/ui";
import { GENERIC_ERROR } from "@/lib/auth";
import { withFallback } from "@/lib/with-fallback";

const demoAction = withFallback(signInDemo, { error: GENERIC_ERROR });

// The state lives in the caller so a page can also disable its other buttons while the demo signs in.
export function useDemoSignIn() {
  return useActionState(demoAction, null);
}

// disabled: the page's other action is running (the button is always disabled while its own runs). startLine: the
// button stands on a painted start line (the landing's starting plate).
type DemoFormProps = { demo: ReturnType<typeof useDemoSignIn>; disabled?: boolean; className: string; startLine?: boolean };

export function DemoForm({ demo: [state, tryDemo, pending], disabled, className, startLine }: DemoFormProps) {
  return (
    <form action={tryDemo} className="flex flex-col gap-2">
      <button type="submit" disabled={pending || disabled} className={`${buttonBase} w-full ${className}`}>
        {pending && <Spinner />}
        Probar con la cuenta demo
      </button>
      {startLine && <span aria-hidden="true" data-linea-salida className="-mt-2 h-2.5 border-y-[3px] border-white bg-tinta" />}
      {state && (
        <p role="alert" className="text-sm font-medium text-aviso">
          {state.error}
        </p>
      )}
    </form>
  );
}

export function DemoButton({ className, startLine }: { className: string; startLine?: boolean }) {
  return <DemoForm demo={useDemoSignIn()} className={className} startLine={startLine} />;
}
