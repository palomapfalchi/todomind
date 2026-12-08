import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'todomind-low-stimulus';

function readInitialLowStimulus(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function useLowStimulus(): {
  lowStimulus: boolean;
  toggleLowStimulus: () => void;
} {
  const [lowStimulus, setLowStimulus] = useState<boolean>(
    readInitialLowStimulus
  );

  useEffect(() => {
    document.documentElement.dataset.lowStimulus = lowStimulus
      ? 'true'
      : 'false';
    try {
      window.localStorage.setItem(STORAGE_KEY, lowStimulus ? 'true' : 'false');
    } catch {
      // ignora quota
    }
  }, [lowStimulus]);

  const toggleLowStimulus = useCallback(() => {
    setLowStimulus((prev) => !prev);
  }, []);

  return { lowStimulus, toggleLowStimulus };
}
