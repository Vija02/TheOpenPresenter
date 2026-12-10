import { patchTextStyle } from "../../../doc/edit";
import { SHADOW_PRESETS, defaultTextHighlight } from "../../../schema/defaults";
import { Stroke, solidPaint } from "../../../schema/paint";
import { TextHighlight } from "../../../schema/style";
import {
  ColorField,
  CompactNumberField,
  Row,
  Section,
  SelectField,
} from "../primitives";
import { TextSectionProps } from "./types";

const DEFAULT_STROKE_WIDTH = 0.15;
const DEFAULT_STROKE_COLOR = "#000000";

const glyphStroke = (color: string, width: number): Stroke => ({
  paint: solidPaint(color),
  width,
  align: "center",
});

export const EffectsSection = ({
  doc,
  element,
  onChange,
}: TextSectionProps) => {
  const id = element.id;
  const stroke = element.style.outline;
  const highlight = element.style.highlight ?? null;

  const patchHighlight = (patch: Partial<TextHighlight>) =>
    highlight &&
    onChange(
      patchTextStyle(doc, id, { highlight: { ...highlight, ...patch } }),
    );

  const current =
    element.style.shadows.length === 0
      ? "none"
      : element.style.shadows.length === 1
        ? "soft"
        : "strong";

  const strokeColor =
    stroke?.paint.type === "solid" ? stroke.paint.color : DEFAULT_STROKE_COLOR;

  return (
    <Section title="Text effects">
      <Row label="Shadow">
        <SelectField
          value={current}
          onChange={(v) =>
            onChange(
              patchTextStyle(doc, id, {
                shadows: SHADOW_PRESETS[v as keyof typeof SHADOW_PRESETS] ?? [],
              }),
            )
          }
          options={[
            { value: "none", label: "None" },
            { value: "soft", label: "Soft" },
            { value: "strong", label: "Strong" },
          ]}
        />
      </Row>

      <Row label="Stroke">
        <SelectField
          value={stroke ? "on" : "none"}
          onChange={(v) =>
            onChange(
              patchTextStyle(doc, id, {
                outline:
                  v === "on"
                    ? glyphStroke(strokeColor, DEFAULT_STROKE_WIDTH)
                    : null,
              }),
            )
          }
          options={[
            { value: "none", label: "None" },
            { value: "on", label: "Stroked" },
          ]}
        />
      </Row>

      {stroke && (
        <Row label="Stroke colour">
          <div className="flex min-w-0 items-center gap-2">
            <ColorField
              value={strokeColor}
              onChange={(v) =>
                onChange(
                  patchTextStyle(doc, id, {
                    outline: { ...stroke, paint: solidPaint(v) },
                  }),
                )
              }
            />
            <CompactNumberField
              value={stroke.width}
              min={0}
              max={2}
              label="Stroke width"
              onChange={(v) =>
                onChange(
                  patchTextStyle(doc, id, {
                    outline: { ...stroke, width: v },
                  }),
                )
              }
            />
          </div>
        </Row>
      )}

      <Row label="Highlight">
        <SelectField
          value={highlight ? "on" : "none"}
          onChange={(v) =>
            onChange(
              patchTextStyle(doc, id, {
                highlight: v === "on" ? defaultTextHighlight() : null,
              }),
            )
          }
          options={[
            { value: "none", label: "None" },
            { value: "on", label: "Behind each line" },
          ]}
        />
      </Row>

      {highlight && (
        <>
          <Row label="Highlight colour">
            <div className="flex min-w-0 items-center gap-2">
              <ColorField
                value={highlight.paint.color}
                onChange={(v) =>
                  patchHighlight({
                    paint: solidPaint(v, highlight.paint.opacity),
                  })
                }
              />
              <CompactNumberField
                value={Math.round(highlight.paint.opacity * 100)}
                min={0}
                max={100}
                suffix="%"
                label="Highlight opacity"
                onChange={(v) =>
                  patchHighlight({
                    paint: solidPaint(highlight.paint.color, v / 100),
                  })
                }
              />
            </div>
          </Row>

          <Row label="Highlight space">
            <div className="flex min-w-0 items-center gap-2">
              <CompactNumberField
                value={Math.round(highlight.paddingX * 100)}
                min={0}
                max={200}
                suffix="↔"
                label="Space at the sides"
                onChange={(v) => patchHighlight({ paddingX: v / 100 })}
              />
              <CompactNumberField
                value={Math.round(highlight.paddingY * 100)}
                min={0}
                max={100}
                suffix="↕"
                label="Space above and below"
                onChange={(v) => patchHighlight({ paddingY: v / 100 })}
              />
            </div>
          </Row>

          <Row label="Highlight corners">
            <CompactNumberField
              value={Math.round(highlight.radius * 100)}
              min={0}
              max={100}
              label="Highlight corner rounding"
              onChange={(v) => patchHighlight({ radius: v / 100 })}
            />
          </Row>
        </>
      )}
    </Section>
  );
};
