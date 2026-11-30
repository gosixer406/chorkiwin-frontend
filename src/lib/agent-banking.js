import { useEffect, useState } from "react";
import { api } from "@/lib/api";

// Whether the player's upline Master Agent has added any agent-banking
// (deposit) numbers: the same list the Deposit page shows. The last answer is
// kept for the page's lifetime so the header, which remounts on navigation,
// shows the right buttons at once; every mount still re-checks in the
// background so a number added or removed by the agent shows up.
let cachedHasNumbers = false;

export function useHasDepositNumbers(enabled = true) {
  const [hasNumbers, setHasNumbers] = useState(cachedHasNumbers);

  useEffect(() => {
    if (!enabled) {
      cachedHasNumbers = false;
      return undefined;
    }
    let active = true;
    api
      .get("/api/user/agent-banking", { cache: "no-store" })
      .then((response) => {
        cachedHasNumbers = (response.data?.numbers || []).length > 0;
      })
      .catch(() => {
        // Keep the last known answer if the network is briefly unavailable.
      })
      .finally(() => {
        if (active) setHasNumbers(cachedHasNumbers);
      });
    return () => {
      active = false;
    };
  }, [enabled]);

  return enabled && hasNumbers;
}
