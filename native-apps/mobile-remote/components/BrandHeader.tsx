import { Image, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors } from "../lib/theme";

export function BrandHeader() {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingTop: insets.top + 14 }]}>
      <Image
        source={require("../assets/brand.png")}
        style={styles.logo}
        resizeMode="contain"
        accessibilityLabel="TheOpenPresenter"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: colors.black,
    paddingBottom: 14,
    paddingHorizontal: 20,
  },
  logo: { width: 150, height: 40 },
});
