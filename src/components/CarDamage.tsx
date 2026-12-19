import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

import { damageState, type DamageState } from '../telemetry';
import {
  AMBER,
  ARMS,
  CAR_DRAW_HEIGHT,
  CAR_HEIGHT,
  CAR_WIDTH,
  CYLINDERS,
  CYLINDER_RADIUS,
  DARK,
  ENGINE,
  ENGINE_CHANNELS,
  ENGINE_CHANNEL_BOTTOM,
  ENGINE_CHANNEL_TOP,
  ENGINE_INTAKE,
  FRONT_BUMPER,
  GEARBOX,
  GEARBOX_FOOT,
  LINE,
  REAR_AXLE,
  REAR_BUMPER,
  RED,
  SILL_LEFT,
  SILL_RIGHT,
  UNKNOWN,
  WHEEL_RADIUS,
  WHEELS,
  WHITE,
} from './carShape';

const FILL: Record<DamageState | 'none', string> = {
  none: UNKNOWN,
  clean: WHITE,
  light: AMBER,
  heavy: RED,
};

/** Металл: колёса и мотор не красятся — полей повреждения для них нет. */
const METAL = '#F7F7FA';

/**
 * Машина сверху, как виджет повреждений AC (`CarStatus/carView.png`):
 * кузов не залит, нарисованы только бамперы, узкие пороги, колёса, рычаги
 * подвески и мотор с коробкой.
 *
 * Кузов красится по четырём числам игры: перед, зад, лево, право.
 * Пятый float — максимум из них, а не отдельная деталь. Подвеска — четыре
 * числа по колёсам: красятся клин рычага и ступица. Колёса и мотор белые
 * всегда: отдельных полей их повреждения игра не пишет.
 */
export function CarDamage({
  damage,
  suspension,
}: {
  damage: Array<number | null> | undefined;
  suspension?: number[] | null;
}) {
  const zone = (index: number) => damageState(damage?.[index]);
  const arm = (index: number) => damageState(suspension?.[index]);

  const anyKnown =
    damage?.some((value) => damageState(value) !== null) ||
    (suspension?.some((value) => damageState(value) !== null) ?? false);

  return (
    <Svg
      width="100%"
      height={CAR_DRAW_HEIGHT}
      viewBox={`0 0 ${CAR_WIDTH} ${CAR_HEIGHT}`}
      accessibilityLabel={
        anyKnown ? 'Схема повреждений машины и подвески' : 'Схема машины без данных'
      }
    >
      {/* Бамперы: перед и зад. */}
      <Path d={FRONT_BUMPER} fill={FILL[zone(0) ?? 'none']} stroke={LINE} strokeWidth={1.2} />
      <Path d={REAR_BUMPER} fill={FILL[zone(1) ?? 'none']} stroke={LINE} strokeWidth={1.2} />

      {/* Пороги: левый и правый бок. */}
      <Path d={SILL_LEFT} fill={FILL[zone(2) ?? 'none']} stroke={LINE} strokeWidth={1.1} />
      <Path d={SILL_RIGHT} fill={FILL[zone(3) ?? 'none']} stroke={LINE} strokeWidth={1.1} />

      {/* Рычаги: клин от колеса к кузову, квадрат ступицы вырезан внутри. */}
      {ARMS.map((item, index) => (
        <Path
          key={item.body}
          d={`${item.body} ${item.hub}`}
          fillRule="evenodd"
          fill={FILL[arm(index) ?? 'none']}
          stroke={LINE}
          strokeWidth={1.1}
        />
      ))}

      {/* Колёса: белые шины в тёмном контуре. */}
      {WHEELS.map((wheel) => (
        <Rect
          key={`${wheel.x}-${wheel.y}`}
          x={wheel.x}
          y={wheel.y}
          width={wheel.w}
          height={wheel.h}
          rx={WHEEL_RADIUS}
          fill={METAL}
          stroke={DARK}
          strokeWidth={1.6}
        />
      ))}

      {/* Мотор: блок, приёмник воздуха, два ряда цилиндров, коробка и хвостовик. */}
      <Path d={ENGINE_INTAKE} fill={METAL} stroke={DARK} strokeWidth={1.4} />
      <Rect
        x={ENGINE.x}
        y={ENGINE.y}
        width={ENGINE.w}
        height={ENGINE.h}
        rx={ENGINE.r}
        fill={METAL}
        stroke={DARK}
        strokeWidth={1.6}
      />
      {ENGINE_CHANNELS.map((x) => (
        <Line
          key={x}
          x1={x}
          y1={ENGINE_CHANNEL_TOP}
          x2={x}
          y2={ENGINE_CHANNEL_BOTTOM}
          stroke={DARK}
          strokeWidth={1.2}
        />
      ))}
      {CYLINDERS.map((cylinder) => (
        <Circle
          key={`${cylinder.x}-${cylinder.y}`}
          cx={cylinder.x}
          cy={cylinder.y}
          r={CYLINDER_RADIUS}
          fill="#FFFFFF"
          stroke={DARK}
          strokeWidth={1.4}
        />
      ))}
      <Path d={GEARBOX} fill={METAL} stroke={DARK} strokeWidth={1.6} />
      <Rect
        x={GEARBOX_FOOT.x}
        y={GEARBOX_FOOT.y}
        width={GEARBOX_FOOT.w}
        height={GEARBOX_FOOT.h}
        rx={GEARBOX_FOOT.r}
        fill={METAL}
        stroke={DARK}
        strokeWidth={1.4}
      />

      {/* Задний редуктор между задними рычагами. */}
      <Rect
        x={REAR_AXLE.x}
        y={REAR_AXLE.y}
        width={REAR_AXLE.w}
        height={REAR_AXLE.h}
        rx={REAR_AXLE.r}
        fill={METAL}
        stroke={DARK}
        strokeWidth={1.6}
      />
    </Svg>
  );
}
