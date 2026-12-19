import { StyleSheet, View } from 'react-native';

import { tyreHeatCells } from '../tyreHeat';

/**
 * Тепловая карта шины: скруглённый прямоугольник, разбитый на шесть зон
 * (3 сверху, 3 снизу), как в штатном виджете ACC. Цвет зон считается по
 * одной настоящей температуре из памяти игры (`src/tyreHeat.ts`).
 */
export function TyreHeatmap({
  temp,
  width,
  height,
  radius,
}: {
  temp: number | undefined;
  width: number;
  height: number;
  radius: number;
}) {
  const cells = tyreHeatCells(temp);

  if (!cells) {
    return (
      <View
        style={[
          styles.empty,
          { width, height, borderRadius: radius },
        ]}
      />
    );
  }

  return (
    <View
      style={[
        styles.tyre,
        { width, height, borderRadius: radius },
      ]}
    >
      <View style={styles.row}>
        {cells.slice(0, 3).map((color, index) => (
          <View
            key={color + index}
            style={[
              styles.cell,
              index < 2 && styles.cellDivider,
              { backgroundColor: color },
            ]}
          />
        ))}
      </View>
      <View style={styles.rowDivider} />
      <View style={[styles.row, styles.rowBottom]}>
        {cells.slice(3, 6).map((color, index) => (
          <View
            key={color + index}
            style={[
              styles.cell,
              index < 2 && styles.cellDivider,
              { backgroundColor: color },
            ]}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  empty: {
    backgroundColor: '#1A1E26',
  },
  tyre: {
    overflow: 'hidden',
    backgroundColor: '#0B0B0D',
  },
  row: {
    flex: 4,
    flexDirection: 'row',
  },
  rowBottom: {
    flex: 6,
  },
  rowDivider: {
    height: 1,
    backgroundColor: 'rgba(0,0,0,0.14)',
  },
  cell: {
    flex: 1,
  },
  cellDivider: {
    borderRightWidth: 1,
    borderRightColor: 'rgba(0,0,0,0.10)',
  },
});
