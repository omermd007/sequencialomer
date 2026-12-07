import React from 'react';
import './table.css';

export interface LandscapeGateProps {
  children?: React.ReactNode;
  forceBypass?: boolean;
}

/**
 * Portrait-first tabletop shell wrapper (no landscape rotation blocker).
 */
export function LandscapeGate({ children }: LandscapeGateProps): React.JSX.Element {
  return <div className="table-viewport-shell">{children}</div>;
}
