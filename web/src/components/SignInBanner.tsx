import { useEffect, useSyncExternalStore } from "react";
import { isSignedOut, onSignedOut } from "../api/http";
import type { Page } from "../route";
import { mayReloadItself, signInAgain } from "../signin";
import { usePlayer } from "./Player";

const renew = () => signInAgain(window.location.hash);

/** True while reloading would throw away something typed; the library's search is kept in the address. */
function typing(): boolean {
  const el = document.activeElement;
  return el instanceof HTMLElement && el.matches("input:not([type=checkbox]):not([aria-label='Search library']), textarea, select");
}

/** Shown when the auth proxy's sign-in ran out. Signs in again by itself when nothing on the page would be lost. */
export function SignInBanner({ page }: { page: Page }) {
  const signedOut = useSyncExternalStore(onSignedOut, isSignedOut);
  const { playing } = usePlayer();

  useEffect(() => {
    if (signedOut && !playing && page !== "settings" && page !== "accounts" && !typing() && mayReloadItself()) renew();
  }, [signedOut]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!signedOut) return null;
  return (
    <div className="banner warn" role="alert">
      <span>Your sign-in has expired, so this page is no longer up to date.</span>
      <button className="btn" onClick={renew}>Sign in again</button>
    </div>
  );
}
