import { ReactNode, forwardRef } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from "react-native";

import { colors, radius } from "../lib/theme";

type ButtonProps = {
  title: string;
  onPress?: () => void;
  variant?: "primary" | "dark" | "outline" | "ghost";
  loading?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

export function Button({
  title,
  onPress,
  variant = "primary",
  loading,
  disabled,
  icon,
  style,
}: ButtonProps) {
  const isDisabled = disabled || loading;
  const fg =
    variant === "outline" || variant === "ghost" ? colors.text : colors.white;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.button,
        variant === "primary" && {
          backgroundColor: pressed ? colors.successPressed : colors.success,
        },
        variant === "dark" && {
          backgroundColor: pressed ? colors.fillPressed : colors.fill,
        },
        variant === "outline" && {
          backgroundColor: pressed ? colors.surfaceAlt : colors.white,
          borderWidth: 1,
          borderColor: colors.stroke,
        },
        variant === "ghost" && {
          backgroundColor: pressed ? colors.surfaceAlt : "transparent",
        },
        isDisabled && { opacity: 0.5 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={styles.buttonInner}>
          {icon}
          <Text style={[styles.buttonText, { color: fg }]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

export const Field = forwardRef<
  TextInput,
  TextInputProps & { label: string; right?: ReactNode }
>(function Field({ label, right, style, ...props }, ref) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputWrap}>
        <TextInput
          ref={ref}
          placeholderTextColor={colors.textFaint}
          style={[styles.input, style]}
          {...props}
        />
        {right}
      </View>
    </View>
  );
});

export function Notice({
  kind = "error",
  children,
}: {
  kind?: "error" | "info";
  children: ReactNode;
}) {
  return (
    <View
      style={[
        styles.notice,
        {
          backgroundColor: kind === "error" ? colors.errorBg : colors.warningBg,
        },
      ]}
    >
      <Text
        style={{
          color: kind === "error" ? colors.destructive : colors.warningText,
          fontSize: 14,
        }}
      >
        {children}
      </Text>
    </View>
  );
}

export function Divider({ label }: { label?: string }) {
  return (
    <View style={styles.dividerRow}>
      <View style={styles.dividerLine} />
      {label ? <Text style={styles.dividerText}>{label}</Text> : null}
      <View style={styles.dividerLine} />
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonInner: { flexDirection: "row", alignItems: "center", gap: 8 },
  buttonText: { fontSize: 16, fontWeight: "600" },
  label: { fontSize: 14, fontWeight: "600", color: colors.text },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.stroke,
    borderRadius: radius.md,
    backgroundColor: colors.white,
  },
  input: {
    flex: 1,
    minHeight: 48,
    paddingHorizontal: 14,
    fontSize: 16,
    color: colors.text,
  },
  notice: { borderRadius: radius.md, padding: 12 },
  dividerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginVertical: 4,
  },
  dividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.strokeStrong,
  },
  dividerText: { color: colors.textMuted, fontSize: 13 },
});
