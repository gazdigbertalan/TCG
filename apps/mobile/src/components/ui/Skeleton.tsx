import { useEffect, useRef } from 'react';
import { Animated, type DimensionValue, type StyleProp, View, type ViewStyle } from 'react-native';
import { radius, space, useColors } from '../../lib/theme';

export function Skeleton({ width = '100%', height = 14, style, round = radius.sm }: {
  width?: DimensionValue; height?: DimensionValue; style?: StyleProp<ViewStyle>; round?: number;
}) {
  const c = useColors();
  const o = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(o, { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.timing(o, { toValue: 0.5, duration: 700, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [o]);
  return <Animated.View style={[{ width, height, borderRadius: round, backgroundColor: c.fill, opacity: o }, style]} />;
}

export function ListingSkeleton() {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.lg, backgroundColor: c.card }}>
      <Skeleton width={72} height={96} />
      <View style={{ flex: 1, gap: space.sm }}>
        <Skeleton width="40%" />
        <Skeleton width="90%" />
        <Skeleton width="70%" />
        <Skeleton width="35%" height={20} />
      </View>
    </View>
  );
}

export function CardTileSkeleton() {
  return (
    <View style={{ flex: 1, gap: space.sm }}>
      <Skeleton height={undefined} style={{ aspectRatio: 0.716 }} round={radius.md} />
      <Skeleton width="80%" />
      <Skeleton width="50%" />
    </View>
  );
}
