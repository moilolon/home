'use client';

import { useSyncExternalStore } from 'react';

const BUILD_YEAR = new Date().getFullYear();

// The current year, read in the browser: a page built in December would be a year behind in
// January.
export function Year() {
  const year = useSyncExternalStore(
    () => () => {},
    () => new Date().getFullYear(),
    () => BUILD_YEAR,
  );
  return <span id="year">{year}</span>;
}
