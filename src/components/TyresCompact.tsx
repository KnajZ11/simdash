import { StyleSheet, Text, View } from 'react-native';

import {
  brakeState,
  formatTyrePressure,
  formatTyreTemperature,
  type Sample,
} from '../telemetry';
import { colors } from '../theme';
import { TyreHeatmap } from './TyreHeatmap';
import {
  EMPTY,
  TYRE_SURFACE,
  brakeBarColor,
  brakeFillShare,
  brakeTempText,
  wheelAt,
  type WheelData,
} from './tyreWidget';

function CompactBrake({ brake }: { brake?: number }) {
  const state = brakeState(brake);
  const text = brakeTempText(brake);
  const fill = Math.round((brakeFillShare(brake) ?? 0) * 100);
  const color = brakeBarColor(state);

  return (
    <View style={styles.brake}>
      <View style={styles.brakeTrack}>
        <View style={{ height: `${fill}%`, width: '100%', backgroundColor: color }} />
      </View>
      <Text style={[styles.brakeText, text === undefined && styles.valueEmpty]}>
        {text ?? EMPTY}
      </Text>
    </View>
  );
}

function CompactTyre({
  wheel,
  pressureSide,
  tempAt,
}: {
  wheel: WheelData;
  pressureSide: 'above' | 'below';
  tempAt: 'top' | 'bottom';
}) {
  const tempText = formatTyreTemperature(wheel.temp);
  const pressureText = formatTyrePressure(wheel.pressure);
  const pressureBox = (
    <View style={styles.pressureBox}>
      <Text
        numberOfLines={1}
        style={[styles.pressureText, pressureText === undefined && styles.valueEmpty]}
      >
        {pressureText ?? EMPTY}
      </Text>
    </View>
  );

  return (
    <View style={styles.side}>
      {pressureSide === 'above' ? pressureBox : null}
      <View style={styles.shoe}>
        <TyreHeatmap temp={wheel.temp} width={52} height={56} radius={10} />
        <View
          style={[
            styles.tempStrip,
            tempAt === 'top' ? styles.tempTop : styles.tempBottom,
          ]}
        >
          <Text
            numberOfLines={1}
            style={[styles.tempText, tempText === undefined && styles.valueEmpty]}
          >
            {tempText ?? EMPTY}
          </Text>
        </View>
      </View>
      {pressureSide === 'below' ? pressureBox : null}
    </View>
  );
}

/** Компактная версия в половинном слоте приборки: тот же вид, но мельче. */
export function TyresCompact({ data }: { data: Sample | null }) {
  const wheels = [0, 1, 2, 3].map((index) => wheelAt(data, index));

  return (
    <View style={styles.panel}>
      <View style={styles.axle}>
        <CompactTyre wheel={wheels[0]} pressureSide="below" tempAt="bottom" />
        <View style={styles.brakePair}>
          <CompactBrake brake={wheels[0].brake} />
          <CompactBrake brake={wheels[1].brake} />
        </View>
        <CompactTyre wheel={wheels[1]} pressureSide="below" tempAt="bottom" />
      </View>
      <View style={styles.axle}>
        <CompactTyre wheel={wheels[2]} pressureSide="above" tempAt="top" />
        <View style={styles.brakePair}>
          <CompactBrake brake={wheels[2].brake} />
          <CompactBrake brake={wheels[3].brake} />
        </View>
        <CompactTyre wheel={wheels[3]} pressureSide="above" tempAt="top" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    flexGrow: 1,
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: 9,
    gap: 4,
  },
  valueEmpty: {
    color: colors.textMuted,
  },
  axle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  side: {
    alignItems: 'center',
  },
  shoe: {
    width: 52,
    height: 56,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#1A1E26',
  },
  tempStrip: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 19,
    backgroundColor: TYRE_SURFACE.tempBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tempTop: {
    top: 0,
  },
  tempBottom: {
    bottom: 0,
  },
  tempText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  pressureBox: {
    width: 52,
    height: 15,
    marginVertical: 1,
    backgroundColor: TYRE_SURFACE.pressureBg,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  pressureText: {
    color: colors.text,
    fontSize: 10,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  brakePair: {
    flexDirection: 'row',
    gap: 4,
  },
  brake: {
    width: 22,
    alignItems: 'center',
    gap: 2,
  },
  brakeTrack: {
    width: 6,
    height: 56,
    borderRadius: 3,
    backgroundColor: TYRE_SURFACE.brakeTrack,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  brakeText: {
    color: TYRE_SURFACE.brakeText,
    fontSize: 9,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
