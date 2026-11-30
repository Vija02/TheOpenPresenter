import { router, useLocalSearchParams } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";

import { Button, Field } from "../components/ui";
import { colors, radius } from "../lib/theme";
import * as Iroh from "../modules/top-iroh";

export default function DevIroh() {
  const insets = useSafeAreaInsets();
  const [log, setLog] = useState<string[]>([]);
  const params = useLocalSearchParams<{ peer?: string }>();
  const [peer, setPeer] = useState(params.peer ?? "");
  const [hosts, setHosts] = useState<Iroh.IrohHost[]>([]);
  const [busy, setBusy] = useState(false);
  const [viewUrl, setViewUrl] = useState<string | null>(null);
  const add = (line: string) =>
    setLog((l) =>
      [`${new Date().toLocaleTimeString()} ${line}`, ...l].slice(0, 50),
    );

  useEffect(() => {
    if (!__DEV__) router.replace("/");
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  useEffect(() => {
    const sub = Iroh.addIrohListener((e) => {
      add(JSON.stringify(e));
      if (e.event === "host_discovered")
        setHosts((h) => [...h.filter((x) => x.id !== e.host.id), e.host]);
      if (e.event === "host_expired")
        setHosts((h) => h.filter((x) => x.id !== e.id));
    });
    return () => sub.remove();
  }, []);

  const run = (label: string, fn: () => Promise<unknown>) => async () => {
    setBusy(true);
    add(`${label}…`);
    try {
      add(`${label}: ${JSON.stringify(await fn())}`);
    } catch (e: any) {
      add(`${label} failed: ${e?.message ?? e}`);
    } finally {
      setBusy(false);
    }
  };

  const connectAndFetch = async (target: string) => {
    const client = await Iroh.connect(target.trim());
    const res = await fetch(client.localUrl);
    const body = await res.text();
    setViewUrl(client.localUrl);
    return { ...client, status: res.status, body: body.slice(0, 120) };
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.white }}
      contentContainerStyle={{
        padding: 16,
        gap: 12,
        paddingTop: insets.top + 16,
        paddingBottom: insets.bottom + 16,
      }}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.title}>iroh</Text>
      <Text>Available: {String(Iroh.isIrohAvailable())}</Text>
      <Button
        title="This phone's ID"
        variant="outline"
        disabled={busy}
        onPress={run("nodeId", Iroh.nodeId)}
      />
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Button
          title="Find nearby"
          variant="outline"
          disabled={busy}
          onPress={run("discover", Iroh.startDiscovery)}
          style={{ flex: 1 }}
        />
        <Button
          title="Stop"
          variant="outline"
          disabled={busy}
          onPress={run("stop", Iroh.stopDiscovery)}
          style={{ flex: 1 }}
        />
      </View>
      {hosts.map((h) => (
        <Button
          key={h.id}
          title={`Join ${h.name}`}
          disabled={busy}
          onPress={run("join", () => connectAndFetch(h.id))}
        />
      ))}
      <Field
        label="Ticket or ID"
        value={peer}
        onChangeText={setPeer}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Button
        title="Connect"
        variant="dark"
        disabled={busy || !peer.trim()}
        onPress={run("connect", () => connectAndFetch(peer))}
      />
      <Button
        title="Disconnect"
        variant="outline"
        disabled={busy}
        onPress={run("disconnect", async () => {
          setViewUrl(null);
          await Iroh.disconnect();
        })}
      />
      {viewUrl ? (
        <View style={styles.preview}>
          <WebView
            source={{ uri: viewUrl }}
            sharedCookiesEnabled
            domStorageEnabled
            originWhitelist={["*"]}
            nestedScrollEnabled
          />
        </View>
      ) : null}
      <Button
        title="Status"
        variant="outline"
        disabled={busy}
        onPress={run("status", Iroh.status)}
      />
      {log.map((line, i) => (
        <Text key={i} style={styles.log} selectable>
          {line}
        </Text>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 22, fontWeight: "700", color: colors.text },
  preview: {
    height: 560,
    borderWidth: 1,
    borderColor: colors.stroke,
    borderRadius: radius.md,
    overflow: "hidden",
  },
  log: { fontFamily: "monospace", fontSize: 11, color: colors.textMuted },
});
