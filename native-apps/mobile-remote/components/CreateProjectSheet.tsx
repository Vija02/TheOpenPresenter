import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TurboModuleRegistry,
  UIManager,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { captureEvent } from "../lib/analytics";
import { categoryNextDate } from "../lib/categorySchedule";
import {
  Category,
  createProject,
  formatLongDate,
  formatTime,
  relativeDay,
} from "../lib/projects";
import { colors, radius } from "../lib/theme";
import { Button, Notice } from "./ui";

const NONE = "none";

type PickerModule = typeof import("@react-native-community/datetimepicker");
let pickerModule: PickerModule | null | undefined;
// Builds from before it was added don't have it, and importing it would crash
function getPicker() {
  if (pickerModule === undefined) {
    const inBuild =
      Platform.OS === "android"
        ? !!TurboModuleRegistry.get("RNCDatePicker")
        : UIManager.hasViewManagerConfig("RNDateTimePicker");
    pickerModule = inBuild
      ? require("@react-native-community/datetimepicker")
      : null;
  }
  return pickerModule;
}

const startOfDay = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** "10:30:00" on `day`; 10am when there's no time yet */
const timeOn = (day: Date, time: string | null) => {
  const [h, m] = (time ?? "10:00").split(":").map(Number);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m);
};
const toTimeValue = (d: Date) =>
  `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:00`;

type Props = {
  visible: boolean;
  onClose: () => void;
  organizationId: string;
  categories: Category[];
  initialCategoryId?: string | null;
  onCreated: (project: { slug: string; title: string }) => void;
};

export default function CreateProjectSheet({
  visible,
  onClose,
  organizationId,
  categories,
  initialCategoryId,
  onCreated,
}: Props) {
  const insets = useSafeAreaInsets();
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState(NONE);
  const [date, setDate] = useState<Date | null>(null);
  const [time, setTime] = useState<string | null>(null);
  // Follow the category's date and time until the user picks their own
  const dateTouched = useRef(false);
  const [iosPicker, setIosPicker] = useState<"date" | "time" | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const keyboard = useKeyboardHeight();

  // Backdrop fades while the sheet slides; Modal's own animations do one or the other
  const progress = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(visible);
  const [sheetHeight, setSheetHeight] = useState(800);
  useEffect(() => {
    if (visible) setMounted(true);
    Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: visible ? 250 : 200,
      easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && !visible) setMounted(false);
    });
  }, [visible, progress]);

  const category = categories.find((c) => c.id === categoryId);

  const pickCategory = (id: string) => {
    setCategoryId(id);
    if (dateTouched.current) return;
    const picked = categories.find((c) => c.id === id);
    const next = picked ? categoryNextDate(picked) : null;
    setDate(next);
    setTime(next ? (picked?.startTime ?? null) : null);
  };

  // Start fresh each time it opens
  useEffect(() => {
    if (!visible) return;
    setName("");
    setError(null);
    setIosPicker(null);
    dateTouched.current = false;
    pickCategory(
      initialCategoryId === undefined
        ? (categories.find((c) => c.isDefault)?.id ?? NONE)
        : (initialCategoryId ?? NONE),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const changeDate = (d: Date | null) => {
    dateTouched.current = true;
    setDate(d && startOfDay(d));
    if (!d) setTime(null);
  };
  const changeTime = (d: Date | null) => {
    dateTouched.current = true;
    setTime(d && toTimeValue(d));
  };

  const openPicker = (mode: "date" | "time") => {
    Keyboard.dismiss();
    const picker = getPicker();
    if (!picker) {
      setError("Update the app to pick a date.");
      return;
    }
    if (Platform.OS === "ios") {
      setIosPicker((open) => (open === mode ? null : mode));
      return;
    }
    const day = date ?? startOfDay(new Date());
    picker.DateTimePickerAndroid.open({
      mode,
      value: mode === "date" ? day : timeOn(day, time),
      onChange: (event, value) => {
        if (event.type !== "set" || !value) return;
        if (mode === "date") changeDate(value);
        else changeTime(value);
      },
    });
  };

  const IosPicker = Platform.OS === "ios" ? getPicker()?.default : undefined;

  const otherLabel = categories.some((c) => c.name.toLowerCase() === "other")
    ? "Uncategorized"
    : "Other";

  const create = async () => {
    if (creating) return;
    setCreating(true);
    setError(null);
    try {
      const project = await createProject({
        organizationId,
        name: name.trim(),
        categoryId: category?.id ?? null,
        targetDate: date,
        targetTime: time,
        templateProjectId: category?.templateProjectId ?? null,
      });
      captureEvent("project_created", {
        // Same properties as the website's
        has_name: name.trim() !== "",
        has_category: !!category,
        has_target_date: Boolean(date),
        has_target_time: Boolean(date) && Boolean(time),
        from_template: !!category?.templateProjectId,
      });
      onCreated({
        slug: project.slug,
        title: name.trim() || (date ? formatLongDate(date) : "New project"),
      });
    } catch (e) {
      setError((e as Error).message || "Couldn't create the project.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <View style={{ flex: 1 }}>
        <Animated.View style={[styles.backdrop, { opacity: progress }]}>
          <Pressable style={{ flex: 1 }} onPress={onClose} />
        </Animated.View>
        <Animated.View
          onLayout={(e) => setSheetHeight(e.nativeEvent.layout.height)}
          style={[
            styles.sheet,
            {
              transform: [
                {
                  translateY: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [sheetHeight, 0],
                  }),
                },
              ],
            },
            {
              paddingBottom:
                (keyboard
                  ? // Android's height leaves out the navigation bar under it
                    keyboard + (Platform.OS === "android" ? insets.bottom : 0)
                  : insets.bottom) + 16,
            },
          ]}
        >
          <Text style={styles.title}>New project</Text>

          <TextInput
            value={name}
            onChangeText={setName}
            placeholder={date ? formatLongDate(date) : "Name"}
            placeholderTextColor={colors.textFaint}
            style={styles.input}
            returnKeyType="done"
            onSubmitEditing={create}
            accessibilityLabel="Name"
          />

          {categories.length > 0 ? (
            <View style={styles.group}>
              <Text style={styles.label}>Category</Text>
              <View style={styles.pills}>
                {[
                  ...categories.map((c) => ({ id: c.id, name: c.name })),
                  { id: NONE, name: otherLabel },
                ].map((c) => (
                  <Pill
                    key={c.id}
                    label={c.name}
                    selected={categoryId === c.id}
                    onPress={() => pickCategory(c.id)}
                  />
                ))}
              </View>
            </View>
          ) : null}

          <View style={styles.group}>
            <Text style={styles.label}>Date</Text>
            <View style={styles.when}>
              <PickerButton
                icon="calendar-outline"
                label={date ? relativeDay(date) : "Add date"}
                active={iosPicker === "date"}
                onPress={() => openPicker("date")}
              />
              {date ? (
                <>
                  <PickerButton
                    icon="time-outline"
                    label={time ? formatTime(time) : "Add time"}
                    active={iosPicker === "time"}
                    onPress={() => openPicker("time")}
                  />
                  <Pressable
                    onPress={() => {
                      setIosPicker(null);
                      changeDate(null);
                    }}
                    hitSlop={8}
                    accessibilityLabel="Remove date"
                    style={styles.clear}
                  >
                    <Ionicons name="close" size={20} color={colors.textMuted} />
                  </Pressable>
                </>
              ) : null}
            </View>
            {IosPicker && iosPicker ? (
              <IosPicker
                mode={iosPicker}
                display={iosPicker === "date" ? "inline" : "spinner"}
                value={
                  iosPicker === "date"
                    ? (date ?? startOfDay(new Date()))
                    : timeOn(date ?? new Date(), time)
                }
                onChange={(_, value) => {
                  if (!value) return;
                  if (iosPicker === "date") changeDate(value);
                  else changeTime(value);
                }}
                accentColor={colors.success}
              />
            ) : null}
          </View>

          {error ? <Notice>{error}</Notice> : null}

          <View style={styles.actions}>
            <Button
              title="Cancel"
              variant="outline"
              onPress={onClose}
              style={{ flex: 1 }}
            />
            <Button
              title="Create"
              onPress={create}
              loading={creating}
              style={{ flex: 2 }}
            />
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

// KeyboardAvoidingView misbehaves inside an Android modal
function useKeyboardHeight() {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const ios = Platform.OS === "ios";
    const show = Keyboard.addListener(
      ios ? "keyboardWillShow" : "keyboardDidShow",
      (e) => setHeight(e.endCoordinates.height),
    );
    const hide = Keyboard.addListener(
      ios ? "keyboardWillHide" : "keyboardDidHide",
      () => setHeight(0),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height;
}

function PickerButton({
  icon,
  label,
  active,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.pickerButton,
        active && { borderColor: colors.fill },
        pressed && { backgroundColor: colors.surfaceAlt },
      ]}
    >
      <Ionicons name={icon} size={18} color={colors.textMuted} />
      <Text style={styles.pillText}>{label}</Text>
    </Pressable>
  );
}

function Pill({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.pill,
        selected && styles.pillSelected,
        pressed && !selected && { backgroundColor: colors.surfaceAlt },
      ]}
    >
      <Text style={[styles.pillText, selected && styles.pillTextSelected]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.4)",
  },
  sheet: {
    marginTop: "auto",
    backgroundColor: colors.white,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    padding: 16,
    gap: 16,
  },
  title: { fontSize: 18, fontWeight: "700", color: colors.text },
  input: {
    minHeight: 48,
    fontSize: 17,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.stroke,
    borderRadius: radius.md,
    paddingHorizontal: 12,
  },
  group: { gap: 8 },
  label: { fontSize: 13, fontWeight: "600", color: colors.textMuted },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  when: { flexDirection: "row", alignItems: "center", gap: 8 },
  pickerButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.stroke,
    backgroundColor: colors.white,
  },
  clear: { padding: 6 },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.stroke,
    backgroundColor: colors.white,
  },
  pillSelected: { backgroundColor: colors.fill, borderColor: colors.fill },
  pillText: { fontSize: 15, color: colors.text },
  pillTextSelected: { color: colors.white, fontWeight: "600" },
  actions: { flexDirection: "row", gap: 12 },
});
