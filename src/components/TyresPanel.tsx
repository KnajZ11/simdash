import type { Sample } from '../telemetry';
import { TyresCompact } from './TyresCompact';
import { TyresLarge } from './TyresLarge';

/**
 * Шины и тормоза. На вкладке «Шины» — крупный виджет по референсу ACC
 * (`TyresLarge`), на приборке — компактная версия в прежнем половинном
 * слоте (`TyresCompact`), чтобы не менять согласованную раскладку.
 */
export function TyresPanel({
  data,
  large = false,
}: {
  data: Sample | null;
  large?: boolean;
}) {
  return large ? <TyresLarge data={data} /> : <TyresCompact data={data} />;
}
