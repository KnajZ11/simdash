import { Fragment } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import {
  formatTyrePressure,
  formatTyreTemperature,
  tyreState,
  type Sample,
} from '../telemetry';
import { colors } from '../theme';
import { wearShare } from '../tyreHeat';
import { TyreHeatmap } from './TyreHeatmap';
import {
  EMPTY,
  TYRE_SURFACE,
  box,
  brakeFillShare,
  brakeTempText,
  largeMetrics,
  wheelAt,
  type BoxMetrics,
  type WheelData,
} from './tyreWidget';

function TempStrip({
  text,
  x,
  y,
  width,
  height,
  fontSize,
}: {
  text?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
}) {
  return (
    <View style={[styles.tempStrip, box(x, y, width, height)]}>
      <Text
        numberOfLines={1}
        style={[
          styles.tempText,
          { fontSize, lineHeight: height },
          text === undefined && styles.valueEmpty,
        ]}
      >
        {text ?? EMPTY}
      </Text>
    </View>
  );
}

function WearGauge({
  share,
  x,
  y,
  width,
  height,
}: {
  share: number | null;
  x: number;
  y: number;
  width: number;
  height: number;
}) {
  return (
    <View style={[styles.gauge, box(x, y, width, height)]}>
      {share === null ? null : (
        <View
          style={{
            width: `${share * 100}%`,
            height: '100%',
            backgroundColor: TYRE_SURFACE.gaugeFill,
          }}
        />
      )}
    </View>
  );
}

function PressureLabel({
  pressure,
  x,
  y,
  metrics,
}: {
  pressure?: number;
  x: number;
  y: number;
  metrics: BoxMetrics;
}) {
  const text = formatTyrePressure(pressure);

  return (
    <View style={[styles.pressureBox, box(x, y, metrics.pressureW, metrics.pressureH)]}>
      <Text
        numberOfLines={1}
        style={[
          styles.pressureText,
          { fontSize: metrics.pressureFont, lineHeight: metrics.pressureH },
          text === undefined && styles.valueEmpty,
        ]}
      >
        {text ?? EMPTY}
      </Text>
    </View>
  );
}

function BrakeCorner({
  wheel,
  side,
  isFront,
  colX,
  metrics,
}: {
  wheel: WheelData;
  side: 'left' | 'right';
  isFront: boolean;
  colX: number;
  metrics: BoxMetrics;
}) {
  const { scale, colW, stripH, brakeBoxW, frontTempY, rearTempY, rearTyreY, tyreH } = metrics;
  const isLeft = side === 'left';
  const colRight = colX + colW;
  const trackW = 4 * scale;
  const greenX = isLeft ? colX - 23 * scale : colRight + 19 * scale;
  const orangeX = isLeft ? colX - 11 * scale : colRight + 7 * scale;
  const spanTop = isFront ? 0 : rearTempY;
  const spanHeight = isFront ? frontTempY + stripH : rearTyreY + tyreH - rearTempY;
  const boxX = isLeft ? colX - 6 * scale - brakeBoxW : colRight + 6 * scale;
  const boxY = isFront ? frontTempY : rearTempY;

  const wear = wearShare(wheel.wear);
  const remaining = wear === null ? null : 1 - wear;
  const brakeShare = brakeFillShare(wheel.brake);
  const brakeText = brakeTempText(wheel.brake);

  return (
    <Fragment>
      <View style={[styles.track, box(greenX, spanTop, trackW, spanHeight)]}>
        {remaining === null ? null : (
          <View
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: 0,
              height: `${remaining * 100}%`,
              backgroundColor: TYRE_SURFACE.greenFill,
            }}
          />
        )}
      </View>
      <View style={[styles.track, box(orangeX, spanTop, trackW, spanHeight)]}>
        {brakeShare === null ? null : (
          <View
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              height: `${brakeShare * 100}%`,
              backgroundColor: TYRE_SURFACE.orangeFill,
            }}
          />
        )}
      </View>
      <View style={[styles.brakeBox, box(boxX, boxY, brakeBoxW, stripH)]}>
        <Text
          numberOfLines={1}
          style={[
            styles.brakeTemp,
            { fontSize: metrics.brakeFont, lineHeight: stripH },
            brakeText === undefined && styles.valueEmpty,
          ]}
        >
          {brakeText ?? EMPTY}
        </Text>
      </View>
    </Fragment>
  );
}

/** Крупный виджет для вкладки «Шины» — раскладка 1:1 по референсу ACC. */
export function TyresLarge({ data }: { data: Sample | null }) {
  const { width } = useWindowDimensions();
  const scale = Math.max(0.72, Math.min(1.08, (width - 56) / 360));
  const metrics = largeMetrics(scale);
  const {
    totalW,
    totalH,
    colW,
    tyreH,
    stripH,
    gaugeH,
    pressureH,
    pressureW,
    leftColX,
    rightColX,
    rightPressureX,
    frontTempY,
    gauge1Y,
    gauge2Y,
    rearTempY,
    rearTyreY,
  } = metrics;
  const wheels = [0, 1, 2, 3].map((index) => wheelAt(data, index));
  const columns = [
    { key: 'left', x: leftColX, front: wheels[0], rear: wheels[2], side: 'left' as const },
    { key: 'right', x: rightColX, front: wheels[1], rear: wheels[3], side: 'right' as const },
  ];
  const pressureY = (gaugeY: number) => gaugeY + (gaugeH - pressureH) / 2;

  return (
    <View style={[styles.panel, styles.largePanel, { padding: 8 * scale }]}>
      <View style={{ width: totalW, height: totalH }}>
        {columns.map((column) => (
          <Fragment key={column.key}>
            <View
              style={[
                styles.centerLine,
                box(
                  column.x + colW / 2,
                  frontTempY + stripH,
                  1,
                  rearTempY - (frontTempY + stripH),
                ),
              ]}
            />
            <View style={box(column.x, 0, colW, tyreH)}>
              <TyreHeatmap
                temp={column.front.temp}
                width={colW}
                height={tyreH}
                radius={9 * scale}
              />
            </View>
            <TempStrip
              text={formatTyreTemperature(column.front.temp)}
              x={column.x}
              y={frontTempY}
              width={colW}
              height={stripH}
              fontSize={metrics.tempFont}
            />
            <WearGauge
              share={wearShare(column.front.wear)}
              x={column.x}
              y={gauge1Y}
              width={colW}
              height={gaugeH}
            />
            <WearGauge
              share={wearShare(column.rear.wear)}
              x={column.x}
              y={gauge2Y}
              width={colW}
              height={gaugeH}
            />
            <TempStrip
              text={formatTyreTemperature(column.rear.temp)}
              x={column.x}
              y={rearTempY}
              width={colW}
              height={stripH}
              fontSize={metrics.tempFont}
            />
            <View style={box(column.x, rearTyreY, colW, tyreH)}>
              <TyreHeatmap
                temp={column.rear.temp}
                width={colW}
                height={tyreH}
                radius={9 * scale}
              />
            </View>
            <BrakeCorner
              wheel={column.front}
              side={column.side}
              isFront
              colX={column.x}
              metrics={metrics}
            />
            <BrakeCorner
              wheel={column.rear}
              side={column.side}
              isFront={false}
              colX={column.x}
              metrics={metrics}
            />
          </Fragment>
        ))}

        <PressureLabel
          pressure={wheels[0].pressure}
          x={0}
          y={pressureY(gauge1Y)}
          metrics={metrics}
        />
        <PressureLabel
          pressure={wheels[2].pressure}
          x={0}
          y={pressureY(gauge2Y)}
          metrics={metrics}
        />
        <PressureLabel
          pressure={wheels[1].pressure}
          x={rightPressureX}
          y={pressureY(gauge1Y)}
          metrics={metrics}
        />
        <PressureLabel
          pressure={wheels[3].pressure}
          x={rightPressureX}
          y={pressureY(gauge2Y)}
          metrics={metrics}
        />

        {[
          { wheel: wheels[0], x: 0, y: 0 },
          { wheel: wheels[2], x: 0, y: rearTyreY },
          { wheel: wheels[1], x: rightPressureX, y: 0 },
          { wheel: wheels[3], x: rightPressureX, y: rearTyreY },
        ].map(({ wheel, x, y }, index) =>
          tyreState(wheel.temp) === 'hot' ? (
            <Text
              key={`hot-${index}`}
              style={[
                styles.hot,
                {
                  left: x,
                  top: y + tyreH * 0.34,
                  width: pressureW,
                  fontSize: 13 * scale,
                },
              ]}
            >
              HOT!
            </Text>
          ) : null,
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: colors.card,
    borderRadius: 12,
  },
  largePanel: {
    alignItems: 'center',
  },
  valueEmpty: {
    color: colors.textMuted,
  },
  centerLine: {
    position: 'absolute',
    backgroundColor: TYRE_SURFACE.centerLine,
    opacity: 0.85,
  },
  tempStrip: {
    position: 'absolute',
    backgroundColor: TYRE_SURFACE.tempBg,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  tempText: {
    color: colors.text,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  gauge: {
    position: 'absolute',
    backgroundColor: TYRE_SURFACE.gaugeBg,
    overflow: 'hidden',
  },
  pressureBox: {
    position: 'absolute',
    backgroundColor: TYRE_SURFACE.pressureBg,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  pressureText: {
    color: colors.text,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  track: {
    position: 'absolute',
    backgroundColor: TYRE_SURFACE.brakeTrack,
    overflow: 'hidden',
    borderRadius: 2,
  },
  brakeBox: {
    position: 'absolute',
    backgroundColor: TYRE_SURFACE.brakeBox,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  brakeTemp: {
    color: TYRE_SURFACE.brakeText,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  hot: {
    position: 'absolute',
    color: TYRE_SURFACE.hot,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: 0.4,
  },
});
