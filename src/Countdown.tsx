import { useEffect, useState } from "react";

const remaining = (to: number, now: number) => {
  const seconds = Math.max(0, Math.ceil((to - now) / 1000));
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
};

/**
 * Minutes and seconds to `to`. It only counts: the grant closes on the server,
 * at that instant, whether or not this page is open.
 */
export function Countdown({ to }: { to: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);
  return (
    <span className="countdown" role="timer">
      {remaining(to, now)}
    </span>
  );
}
