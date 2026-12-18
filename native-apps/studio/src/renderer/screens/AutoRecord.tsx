import {
  AudioChannels,
  Button,
  channelsFor,
  recordedCount,
  useAudioLevels,
} from "@repo/ui";
import { RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import {
  type AudioChannel,
  type AudioDevice,
  type AudioSetup,
  type AutoRecordRule,
  type AutoRecordStatus,
  type OrgPlace,
  type RecordScope,
  type ScopeList,
  api,
  listen,
  monitorAudio,
} from "../bridge/ipc";

const message = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

export const scopeText = (scope: RecordScope): string => {
  switch (scope.kind) {
    case "all":
      return "Every project that records";
    case "organization":
      return `Projects in ${scope.orgName}`;
    case "category":
      return `${scope.categoryName} projects in ${scope.orgName}`;
    case "project":
      return `Only ${scope.projectName}`;
  }
};

export function AutoRecord() {
  const [rules, setRules] = useState<AutoRecordRule[] | null>(null);
  const [status, setStatus] = useState<AutoRecordStatus | null>(null);
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const refresh = useCallback(() => {
    api
      .autoRecordRules()
      .then(setRules)
      .catch((err) => setProblem(message(err)));
    api
      .autoRecordStatus()
      .then(setStatus)
      .catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
    return listen("autoRecord:changed", refresh);
  }, [refresh]);

  const remove = async (id: string) => {
    setProblem(null);
    try {
      await api.removeAutoRecordRule(id);
    } catch (err) {
      setProblem(message(err));
    }
    refresh();
  };

  const done = () => {
    setEditing(null);
    refresh();
  };

  return (
    <section className="panel-body">
      <h2>Auto record</h2>
      <p className="muted mb-2">
        Set audio to record automatically from this computer whenever a project
        starts recording.
      </p>

      {rules === null ? (
        <p className="muted">Loading…</p>
      ) : (
        <>
          {rules.length > 0 && (
            <ul className="org-rows">
              {rules.map((rule) =>
                editing === rule.id ? (
                  <li key={rule.id}>
                    <RuleForm rule={rule} rules={rules} onDone={done} />
                  </li>
                ) : (
                  <RuleRow
                    key={rule.id}
                    rule={rule}
                    status={status}
                    onEdit={() => setEditing(rule.id)}
                    onRemove={() => void remove(rule.id)}
                  />
                ),
              )}
            </ul>
          )}

          {editing === "new" ? (
            <RuleForm rules={rules} onDone={done} />
          ) : (
            editing === null && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEditing("new")}
              >
                Add
              </Button>
            )
          )}
        </>
      )}

      {status?.problems.map((p) => (
        <p key={p} className="muted small">
          Couldn&apos;t check {p}
        </p>
      ))}
      {problem && <p className="problem">{problem}</p>}
    </section>
  );
}

const tracks = (channels: AudioChannel[]) => {
  const count = channels.filter((c) => c.record).length;
  return `${count} track${count === 1 ? "" : "s"}`;
};

function RuleRow({
  rule,
  status,
  onEdit,
  onRemove,
}: {
  rule: AutoRecordRule;
  status: AutoRecordStatus | null;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const device = status?.devices.find((d) => d.deviceId === rule.what.deviceId);
  return (
    <li className="org-row">
      <span className="screen-row-text">
        <span className="org-row-name">{rule.what.deviceName}</span>
        <span className="muted small">
          {scopeText(rule.scope)} · {tracks(rule.what.channels)}
        </span>
        {device && (
          <span className="small" data-state={device.state}>
            {device.state === "error"
              ? device.message
              : device.state === "waiting"
                ? `Waiting: ${device.message}`
                : device.state === "starting"
                  ? `Starting for ${device.projectName}…`
                  : `Recording ${device.projectName}${device.message ? `. ${device.message}` : ""}`}
          </span>
        )}
      </span>
      <Button variant="ghost" size="sm" onClick={onEdit}>
        Edit
      </Button>
      <Button variant="ghost" size="sm" onClick={onRemove}>
        Remove
      </Button>
    </li>
  );
}

const sameDevice = (
  a: { deviceId: string; deviceName: string },
  device: AudioDevice,
) => a.deviceId === device.id && a.deviceName === device.name;

const host = (value: string) =>
  value
    .replace(/\/+$/, "")
    .replace(/^https?:\/\//i, "")
    .toLowerCase();

const samePlace = (a: OrgPlace, b: OrgPlace) =>
  a.slug === b.slug &&
  (a.source.kind === "local"
    ? b.source.kind === "local"
    : b.source.kind === "remote" &&
      host(a.source.host) === host(b.source.host));

/** The rule's organization, which this app can't list now */
const KEEP = -2;

function RuleForm({
  rule,
  rules,
  onDone,
}: {
  rule?: AutoRecordRule;
  rules: AutoRecordRule[];
  onDone: () => void;
}) {
  const [devices, setDevices] = useState<AudioDevice[] | null>(null);
  const [setups, setSetups] = useState<AudioSetup[]>([]);
  const [looking, setLooking] = useState(false);
  // Only the rule's own device starts listening by itself: any other could
  // be a microphone nobody chose
  const [device, setDevice] = useState<{ id: string; name: string } | null>(
    rule ? { id: rule.what.deviceId, name: rule.what.deviceName } : null,
  );
  const [channels, setChannels] = useState<AudioChannel[]>(
    rule?.what.channels ?? [],
  );
  const [scopes, setScopes] = useState<ScopeList | null>(null);
  const [orgIndex, setOrgIndex] = useState(-1);
  const [categoryId, setCategoryId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { levels, problem, allSilent } = useAudioLevels(
    device?.id ?? null,
    monitorAudio,
  );

  const look = useCallback(async () => {
    setLooking(true);
    setError(null);
    try {
      const found = await api.audioDevices();
      setDevices(found);
      // The rule's device may have more channels now
      if (rule) {
        const same = found.find((d) => sameDevice(rule.what, d));
        if (same) setChannels((c) => channelsFor(same.channels, c));
      }
    } catch (err) {
      setError(message(err));
      setDevices([]);
    } finally {
      setLooking(false);
    }
  }, [rule]);

  useEffect(() => {
    void look();
    api
      .audioSetups()
      .then(setSetups)
      .catch(() => setSetups([]));
    api
      .autoRecordScopes()
      .then((list) => {
        setScopes(list);
        const scope = rule?.scope;
        if (scope?.kind !== "organization" && scope?.kind !== "category") {
          return;
        }
        const index = list.organizations.findIndex((o) =>
          o.places.some((p) => scope.places.some((q) => samePlace(p, q))),
        );
        setOrgIndex(index === -1 ? KEEP : index);
        if (scope.kind === "category") setCategoryId(scope.categoryId);
      })
      .catch((err) => {
        setScopes({ organizations: [], problems: [] });
        setError(message(err));
      });
  }, [look, rule]);

  const choose = (next: AudioDevice) => {
    setDevice({ id: next.id, name: next.name });
    const before =
      rules.find((r) => sameDevice(r.what, next))?.what.channels ??
      setups.find((s) => sameDevice(s, next))?.channels;
    setChannels(channelsFor(next.channels, before));
  };

  const orgs = scopes?.organizations ?? [];
  const org = orgs[orgIndex];
  const sameName = (name: string) =>
    orgs.filter((o) => o.name === name).length > 1;
  const scope = (): RecordScope => {
    if (rule && orgIndex === KEEP) return rule.scope;
    if (!org) return { kind: "all" };
    const base = { orgName: org.name, places: org.places };
    const category = org.categories.find((c) => c.id === categoryId);
    return category
      ? {
          kind: "category",
          ...base,
          categoryId: category.id,
          categoryName: category.name,
        }
      : { kind: "organization", ...base };
  };

  const save = async () => {
    const chosen = scope();
    if (!device) return;
    setBusy(true);
    setError(null);
    try {
      await api.saveAutoRecordRule({
        id: rule?.id,
        what: {
          kind: "audio",
          deviceId: device.id,
          deviceName: device.name,
          channels,
        },
        scope: chosen,
      });
      onDone();
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  };

  const present = devices?.some((d) => d.id === device?.id);

  return (
    <div className="monitor-panel-form">
      <div className="field">
        <span>Device</span>
        <div className="monitor-panel-actions">
          <select
            aria-label="Device"
            value={device?.id ?? ""}
            onChange={(e) => {
              const next = devices?.find((d) => d.id === e.target.value);
              if (next) choose(next);
            }}
            style={{ flex: 1, width: "auto" }}
          >
            {!device && (
              <option value="" disabled>
                {devices === null ? "Looking for devices…" : "Choose a device"}
              </option>
            )}
            {device && devices !== null && !present && (
              <option value={device.id}>{device.name} (not plugged in)</option>
            )}
            {device && devices === null && (
              <option value={device.id}>{device.name}</option>
            )}
            {devices?.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.channels} channel{d.channels === 1 ? "" : "s"},{" "}
                {d.system})
              </option>
            ))}
          </select>
          <Button
            variant="outline"
            size="icon"
            disabled={looking}
            onClick={() => void look()}
            aria-label="Look for devices again"
            title="Look for devices again"
          >
            <RefreshCw className={looking ? "animate-spin" : undefined} />
          </Button>
        </div>
      </div>
      {devices?.length === 0 && !error && (
        <p className="muted small">
          No audio devices found. Plug in the mixer&apos;s USB cable, install
          its driver if it needs one, then look again.
        </p>
      )}

      {device && channels.length > 0 && (
        <AudioChannels
          channels={channels}
          onChange={setChannels}
          levels={levels}
          problem={present === false ? null : problem}
          allSilent={allSilent}
        />
      )}

      {
        <>
          <label className="field">
            <span>When a project records in</span>
            <select
              value={orgIndex}
              onChange={(e) => {
                setOrgIndex(Number(e.target.value));
                setCategoryId("");
              }}
            >
              <option value={-1}>Any organization</option>
              {orgIndex === KEEP &&
                (rule?.scope.kind === "organization" ||
                  rule?.scope.kind === "category") && (
                  <option value={KEEP}>
                    {scopeText(rule.scope)} (not found)
                  </option>
                )}
              {orgs.map((o, i) => (
                <option key={i} value={i}>
                  {o.name}
                  {sameName(o.name) ? ` (${o.where.join(", ")})` : ""}
                </option>
              ))}
            </select>
            {scopes === null && (
              <span className="muted small">Finding organizations…</span>
            )}
          </label>
          {org && org.categories.length > 0 && (
            <label className="field">
              <span>Category</span>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                <option value="">Any category</option>
                {org.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {scopes?.problems.map((p) => (
            <p key={p} className="muted small">
              Couldn&apos;t list {p}
            </p>
          ))}
        </>
      }

      <div className="monitor-panel-actions">
        <Button variant="ghost" size="sm" disabled={busy} onClick={onDone}>
          Cancel
        </Button>
        <Button
          size="sm"
          disabled={
            busy || !device || scopes === null || recordedCount(channels) === 0
          }
          onClick={() => void save()}
        >
          {busy ? "Saving…" : "Save"}
        </Button>
      </div>
      {error && <p className="problem">{error}</p>}
    </div>
  );
}
