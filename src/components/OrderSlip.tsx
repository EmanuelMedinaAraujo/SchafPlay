import { ReactNode } from "react";

interface OrderSlipProps {
  title: ReactNode;
  className?: string;
  children: ReactNode;
}

/**
 * The Wirtshaus order slip (`.wh-note` in styles/wirtshaus.css): lined paper
 * with a handwritten title, pinned to the table. The home screen's next step
 * and every in-game dialog are this one component, so they cannot drift apart.
 */
export default function OrderSlip({ title, className = "", children }: OrderSlipProps) {
  return (
    <section className={`wh-note ${className}`}>
      <span className="wh-pin" aria-hidden="true" />
      <h2 className="wh-note-title">{title}</h2>
      {children}
    </section>
  );
}
