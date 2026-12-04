const offsetOf = (timeZone: string) => {
  try {
    return (
      new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "shortOffset" })
        .formatToParts()
        .find((part) => part.type === "timeZoneName")?.value ?? ""
    );
  } catch {
    return "";
  }
};

/** Every IANA zone the browser knows, plus `current` if it's missing */
export const timeZoneOptions = (current?: string) => {
  const zones = Intl.supportedValuesOf("timeZone");
  for (const zone of [current, "UTC"]) {
    if (zone && !zones.includes(zone)) zones.unshift(zone);
  }
  return zones.map((zone) => ({
    value: zone,
    label: `${zone.replace(/_/g, " ")} (${offsetOf(zone)})`,
  }));
};
