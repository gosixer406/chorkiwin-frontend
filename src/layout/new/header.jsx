import { useCallback, useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link } from "react-router-dom";
import { LockKeyhole, SquarePen } from "lucide-react";
import Reload from "@/components/reload";
import { loginBalanceShown, setUser, setWallet } from "@/lib/auth";
import {
  refreshBalanceFast,
  requestAccountRefresh,
} from "@/lib/refresh-account";
import logo from "@/assets/img/logo/short_logo_3d.png";
import LoadingDots from "@/components/loading-dots";
import { useHasDepositNumbers } from "@/lib/agent-banking";
import { promptPwaInstall } from "@/lib/pwa-install";
import { CiSquarePlus } from "react-icons/ci";
// Set once this page has fetched its first balance. Coming back to the
// window (or the browser's back button restoring the page, which remounts
// the header) must not fetch it again: the balance poll and the return sync
// in AuthBootstrap update it in the background, only when it changed.
let pageBalanceLoaded = false;

export default function Header() {
  const dispatch = useDispatch();
  const { isLoggedIn, user, freshLogin } = useSelector((state) => state.auth);
  // The loading dots: only for the first balance after signing in and for
  // the Refresh button. Every other refresh (back from 9 Wickets or a casino
  // game, a deposit, a transfer) updates the figures in place, no loader.
  const [refreshing, setRefreshing] = useState(false);
  const loaderShown = useRef(false);
  const wallet = user?.wallet || {};
  const balance = Number(wallet.available ?? wallet.main_balance ?? 0).toFixed(
    2,
  );
  const exposure = Number(wallet.exposure ?? 0).toFixed(2);
  // Deposit only when the upline Master Agent has added banking numbers.
  const showDeposit = useHasDepositNumbers(isLoggedIn);

  const refreshAccount = useCallback(
    async ({ showLoader = false } = {}) => {
      if (!isLoggedIn) return;
      if (showLoader) {
        if (loaderShown.current) return;
        loaderShown.current = true;
        setRefreshing(true);
      }
      try {
        await refreshBalanceFast({
          onWallet: (nextWallet) => dispatch(setWallet(nextWallet)),
          onAccount: (account) => dispatch(setUser(account)),
        });
      } catch {
        // Leave the last known balance on screen if the network is briefly unavailable.
      } finally {
        if (showLoader) {
          loaderShown.current = false;
          setRefreshing(false);
        }
      }
    },
    [dispatch, isLoggedIn],
  );

  // A deposit, transfer or game return asked for a fresh balance: quietly.
  useEffect(() => {
    const refresh = () => refreshAccount();
    window.addEventListener("velki:balance-changed", refresh);
    return () => window.removeEventListener("velki:balance-changed", refresh);
  }, [refreshAccount]);

  // Signed in, or the page opened signed in: fetch the balance right away,
  // once. The loader only right after signing in; a page that opens on a
  // saved session (e.g. coming back from 9 Wickets) keeps its figures.
  useEffect(() => {
    if (!isLoggedIn) {
      pageBalanceLoaded = false;
      return;
    }
    if (pageBalanceLoaded && !freshLogin) return;
    pageBalanceLoaded = true;
    refreshAccount({ showLoader: freshLogin });
    if (freshLogin) dispatch(loginBalanceShown());
    requestAccountRefresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per sign-in / page open
  }, [isLoggedIn]);

  return (
    <header className="velki-site-header velki-site-header-dark sticky top-0 z-60 flex w-full items-center justify-between border-b border-line bg-bar px-2 py-2 pt-[calc(0.5rem+env(safe-area-inset-top))]">
      <Link
        to="/"
        className="mr-2 h-8 w-24 shrink-0 sm:w-28"
        aria-label="chorkix.com home"
      >
        <img
          src={logo}
          className="h-8 w-24 origin-left scale-125 object-contain object-left sm:w-28"
          alt="chorkix.com"
        />
      </Link>
      {isLoggedIn ? (
        <div className="flex min-w-0 items-center gap-1">
          <div className="flex h-8 min-w-0 items-center gap-1.5 sm:h-9 sm:gap-2">
            <div className="pr-2">
              <button
                type="button"
                onClick={promptPwaInstall}
                aria-label="Install the app"
                title="Download App"
                className=" grid h-8 w-8 shrink-0 place-items-center rounded  place-items-cente border border-[var(--c-gold)] text-[var(--c-gold)] transition-opacity hover:opacity-80 "
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="lucide lucide-download"
                  aria-hidden="true"
                >
                  <path d="M12 15V3"></path>
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                  <path d="m7 10 5 5 5-5"></path>
                </svg>
              </button>
            </div>
            {/* Main above Exp; one loader for both while refreshing. */}
            <div
              className="flex shrink-0 flex-col items-start justify-center gap-0.5 whitespace-nowrap leading-none"
              aria-busy={refreshing}
            >
              {refreshing ? (
                <LoadingDots className="text-gold" />
              ) : (
                <>
                  <span className="text-[11px] font-bold text-gold sm:text-[12px]">
                    <span className="font-medium text-ink-soft">Main: </span>৳
                    {balance}
                  </span>
                  <span className="text-[11px] font-bold pt-1 text-[#FF4D4F] sm:text-[12px]">
                    <span className="font-medium text-ink-soft">Exp: </span>৳
                    {exposure}
                  </span>
                </>
              )}
            </div>
            <Reload
              className="size-3.5! text-gold"
              buttonClassName="grid size-6 shrink-0 place-items-center  border border-gold/70 transition-opacity hover:opacity-70 disabled:opacity-40 sm:size-7"
              onClick={() => refreshAccount({ showLoader: true })}
              label="Refresh balance"
            />
            {showDeposit && (
              <Link
                to="/dashboard/deposit"
                aria-label="Deposit"
                title="Deposit"
                className="flex shrink-0 flex-col items-center justify-center gap-0.5  bg-[#5EA500] px-3 py-1 leading-none text-white transition-opacity hover:opacity-80"
              >
                <CiSquarePlus className="size-3.5" strokeWidth={2.5} />
                <small className="text-[10px] -mt-1 leading-none">
                  Deposit
                </small>
              </Link>
            )}
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <div className="">
            <button
                type="button"
                onClick={promptPwaInstall}
                aria-label="Install the app"
              title="Download App"
              className=" grid h-8 w-8 shrink-0 place-items-center rounded  place-items-cente border border-[var(--c-gold)] text-[var(--c-gold)] transition-opacity hover:opacity-80 "
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="lucide lucide-download"
                aria-hidden="true"
              >
                <path d="M12 15V3"></path>
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                <path d="m7 10 5 5 5-5"></path>
              </svg>
            </button>
          </div>
          <Link
            to="/login"
            aria-label="Sign up for an account"
            className="flex h-8 shrink-0 items-center gap-1.5 rounded-[5px] bg-linear-to-r from-[#95C04A] to-[#A1CD5E] px-3 text-[#1B2A0B] transition-opacity hover:opacity-90"
          >
            <SquarePen className="size-3.5" strokeWidth={2.5} />
            <span className="whitespace-nowrap font-poppins text-[12px] font-semibold leading-none">
              Sign Up
            </span>
          </Link>
          <Link
            to="/login"
            aria-label="Log in to your account"
            className="flex h-8 shrink-0 items-center gap-1.5 rounded-[5px] bg-gold px-3 text-on-gold transition-opacity hover:opacity-90"
          >
            <LockKeyhole className="size-3.5" strokeWidth={2.5} />
            <span className="whitespace-nowrap font-poppins text-[12px] font-semibold leading-none">
              Log In
            </span>
          </Link>
        </div>
      )}
    </header>
  );
}
