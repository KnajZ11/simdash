import { useEffect, useRef, useState } from 'react';

import { createStore, trackLap, type DeltaStore } from './delta';
import type { Sample } from './telemetry';

/** Что показывает ячейка DELTA. */
export type LapDelta = {
  /** Отставание от эталона, мс. `null` — эталона ещё нет. */
  delta: number | null;
  /** Есть ли с чем сравнивать: пока нет, ячейка держит прочерк. */
  hasReference: boolean;
};

const NOTHING: LapDelta = { delta: null, hasReference: false };

/**
 * Считает дельту текущего круга к лучшему собственному кругу.
 *
 * Эталон — самый быстрый завершённый круг этой сессии. Пока такой круг не
 * закрыт, дельты нет. Когда водитель начинает новую сессию (счётчик кругов
 * пошёл назад), эталон сбрасывается: круг с другой трассы сравнивать нельзя.
 */
export function useLapDelta(sample: Sample | null): LapDelta {
  const store = useRef<DeltaStore>(createStore());
  const [state, setState] = useState<LapDelta>(NOTHING);

  useEffect(() => {
    const delta = trackLap(store.current, sample?.lap ?? null);

    setState({ delta, hasReference: store.current.reference !== null });
  }, [sample]);

  return state;
}
