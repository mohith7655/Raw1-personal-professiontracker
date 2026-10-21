import React from 'react';
import { AppState } from 'react-native';
import { DISCOVER_SUPPORTED, pauseLocationCapture } from '../places/discover';
import { recordedLocations } from '../places/locationHistory';
import { actions, getJournalScope } from '../store';

/** Background fixes join the active journal only after its account is hydrated. */
export function LocationHistorySync() {
  const owner = getJournalScope();
  React.useEffect(() => {
    if (!owner || !DISCOVER_SUPPORTED) return;
    let live = true;
    const flush = async () => {
      const points = await recordedLocations(owner);
      if (live && getJournalScope() === owner) actions.recordLocationHistory(points);
    };
    void flush();
    const timer = setInterval(() => void flush(), 30_000);
    const active = AppState.addEventListener('change', (state) => { if (state === 'active') void flush(); });
    return () => {
      live = false;
      clearInterval(timer);
      active.remove();
      void pauseLocationCapture(owner);
    };
  }, [owner]);
  return null;
}
