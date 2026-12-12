import {
  CSSProperties,
  Fragment,
  ReactNode,
  useMemo,
  useSyncExternalStore,
} from "react";

import {
  StageMetrics,
  rectToPx,
  scaleStageMetrics,
  textRenderScale,
  toPx,
} from "../../geometry/scale";
import {
  SpanRoleStyle,
  TextHighlight,
  resolveColumns,
  resolvePadding,
} from "../../schema/style";
import { ResolvedTextElement } from "../../template/resolve";
import { Span } from "../../template/spans";
import {
  spansToBlocks,
  spansToLines,
  splitLineEdges,
} from "../../text/columns";
import {
  ElementPlacement,
  appearanceToCss,
  placementToCss,
  textStyleToCss,
} from "../css";
import {
  EMPTY_ANNOTATED_TEXT,
  annotatedStyle,
  annotatedTextStyle,
  annotationStyle,
} from "../text/annotation";
import {
  blockStartStyle,
  columnRowStyle,
  fitColumns,
  startsBlock,
} from "../text/columns";
import { paragraphBidi, resolveTextDirection } from "../text/direction";
import {
  getFontGeneration,
  getServerFontGeneration,
  subscribeToFonts,
} from "../text/fontStatus";
import { highlightLayerStyle, highlightStyle } from "../text/highlight";
import { splitAtBreaks } from "../text/lines";
import { fitFontSize, highlightedSpansToHtml } from "../text/measure";
import { FillLayer } from "./FillLayer";

const spanStyle = (role: SpanRoleStyle | undefined): CSSProperties => {
  if (!role) return {};
  return {
    fontSize: role.fontScale !== undefined ? `${role.fontScale}em` : undefined,
    verticalAlign: role.verticalAlign,
    fontWeight: role.fontWeight,
    fontStyle: role.fontStyle,
    fontFamily: role.fontFamily,
    color: role.color,
    opacity: role.opacity,
    marginInlineEnd:
      role.marginAfter !== undefined ? `${role.marginAfter}em` : undefined,
  };
};

/** A styled span with line breaks, split by `splitAtBreaks`. */
const renderStyledLines = (
  text: string,
  style: CSSProperties,
  key: number,
): ReactNode => {
  const { marginInlineEnd, ...inner } = style;
  return (
    <Fragment key={key}>
      {splitAtBreaks(text).map((piece, i) =>
        piece === "\n" ? (
          <Fragment key={i}>{"\n"}</Fragment>
        ) : (
          <span key={i} style={piece.isLast ? style : inner}>
            {piece.text}
          </span>
        ),
      )}
    </Fragment>
  );
};

const renderSpans = (
  spans: Span[],
  roles: Record<string, SpanRoleStyle> | null,
) =>
  spans.map((s, i) => {
    if (!s.above && s.text.includes("\n")) {
      return renderStyledLines(
        s.text,
        s.role !== null ? spanStyle(roles?.[s.role]) : {},
        i,
      );
    }
    const text = (
      <span
        key={s.above ? undefined : i}
        style={s.role !== null ? spanStyle(roles?.[s.role]) : undefined}
      >
        {s.above ? s.text || EMPTY_ANNOTATED_TEXT : s.text}
      </span>
    );
    if (!s.above) return text;

    // Mirrors `spansToHtml`, so the fit measures what is drawn
    return (
      <span key={i} style={annotatedStyle}>
        <span
          style={annotationStyle(
            s.above.role !== null ? roles?.[s.above.role] : undefined,
          )}
        >
          {s.above.text}
        </span>
        <span style={annotatedTextStyle}>{text}</span>
      </span>
    );
  });

/** Must match `highlightedLineHtml` */
const renderLine = (
  line: Span[],
  roles: Record<string, SpanRoleStyle> | null,
  highlight: TextHighlight | null,
  painted: boolean,
) => {
  if (!highlight) return renderSpans(line, roles);
  const { lead, words, trail } = splitLineEdges(line);
  return (
    <>
      {lead}
      {words.length > 0 && (
        <span style={highlightStyle(highlight, painted)}>
          {renderSpans(words, roles)}
        </span>
      )}
      {trail}
    </>
  );
};

const renderHighlighted = (
  spans: Span[],
  roles: Record<string, SpanRoleStyle> | null,
  highlight: TextHighlight,
  painted: boolean,
) =>
  spansToLines(spans).map((line, i) => (
    <Fragment key={i}>
      {i > 0 && "\n"}
      {renderLine(line, roles, highlight, painted)}
    </Fragment>
  ));

export type TextElementViewProps = {
  element: ResolvedTextElement;
  metrics: StageMetrics;
  placement?: ElementPlacement;
};

export const TextElementView = ({
  element,
  metrics: stageMetrics,
  placement = "rect",
}: TextElementViewProps) => {
  // Everything below works at the scaled size; the frame shrinks it back.
  const scale = textRenderScale(stageMetrics);
  const metrics = useMemo(
    () => scaleStageMetrics(stageMetrics, scale),
    [stageMetrics, scale],
  );
  // Pixels are needed for the fit measurement only, never for placement.
  const box = rectToPx(element.rect, metrics);
  const { style, spans, spanRoles } = element;
  const highlight = style.highlight ?? null;

  const fontGeneration = useSyncExternalStore(
    subscribeToFonts,
    getFontGeneration,
    getServerFontGeneration,
  );

  const noWrap = element.fit === "fitNoWrap";

  const direction = useMemo(
    () => resolveTextDirection(style.direction, spans),
    [style.direction, spans],
  );
  const bidi = paragraphBidi(style.direction);

  const columnGap = toPx(resolveColumns(style).columnGap, metrics);

  const columns = useMemo(() => {
    if (element.fit !== "columns") return null;

    const [top, right, bottom, left] = resolvePadding(style);
    const blocks = spansToBlocks(spans);

    return {
      blocks,
      ...fitColumns({
        blocks,
        roles: spanRoles,
        width: Math.max(0, box.width - toPx(left + right, metrics)),
        height: Math.max(0, box.height - toPx(top + bottom, metrics)),
        fontFamily: style.fontFamily,
        fontWeight: style.fontWeight,
        fontStyle: style.fontStyle,
        lineHeight: style.lineHeight,
        letterSpacing: toPx(style.letterSpacing, metrics),
        textTransform: style.textTransform ?? "none",
        columnGap,
        maxColumns: resolveColumns(style).maxColumns,
        highlight,
      }),
    };
  }, [
    element.fit,
    spans,
    spanRoles,
    style,
    box.width,
    box.height,
    metrics,
    fontGeneration,
    columnGap,
    highlight,
  ]);

  const fontSize = useMemo(() => {
    if (columns) return columns.fontSize;
    if (element.fit === "declared") return toPx(style.fontSize, metrics);

    const [top, right, bottom, left] = resolvePadding(style);

    return fitFontSize(
      {
        html: highlightedSpansToHtml(spans, spanRoles, highlight),
        width: Math.max(0, box.width - toPx(left + right, metrics)),
        height: Math.max(0, box.height - toPx(top + bottom, metrics)),
        fontFamily: style.fontFamily,
        fontWeight: style.fontWeight,
        fontStyle: style.fontStyle,
        lineHeight: style.lineHeight,
        letterSpacing: toPx(style.letterSpacing, metrics),
        noWrap,
        textTransform: style.textTransform ?? "none",
      },
      element.fit === "shrinkToFit"
        ? { maxFontSize: toPx(style.fontSize, metrics) }
        : undefined,
    );
  }, [
    element.fit,
    spans,
    spanRoles,
    style,
    box.width,
    box.height,
    metrics,
    fontGeneration,
    noWrap,
    columns,
  ]);

  const renderBody = (painted: boolean) =>
    columns ? (
      // Structure mirrors the measure node in `text/columns.ts`.
      <div
        className={painted ? undefined : "lay--text-content"}
        style={{
          width: "100%",
          whiteSpace: "pre",
          position: "relative",
          zIndex: 1,
          ...columnRowStyle(columnGap),
        }}
      >
        {columns.columns.map((column, c) => (
          <div
            key={c}
            className="lay--text-column"
            // Natural width plus an even share of the slack, so `align`
            // applies within each column.
            style={{ flex: "1 0 auto" }}
          >
            {column.map((ref, i) => (
              <div
                key={i}
                style={{
                  ...bidi,
                  ...(startsBlock(column, i)
                    ? blockStartStyle(style.lineHeight)
                    : undefined),
                }}
              >
                {renderLine(
                  columns.blocks[ref.block]![ref.line]!,
                  spanRoles,
                  highlight,
                  painted,
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
    ) : (
      <div
        className={painted ? undefined : "lay--text-content"}
        style={{
          width: "100%",
          whiteSpace: noWrap ? "pre" : "pre-wrap",
          overflowWrap: "break-word",
          position: "relative",
          zIndex: 1,
          ...bidi,
        }}
      >
        {highlight
          ? renderHighlighted(spans, spanRoles, highlight, painted)
          : renderSpans(spans, spanRoles)}
      </div>
    );

  const frame = (
    <div
      style={{
        ...(scale === 1
          ? placementToCss(placement, element.rect, element.rotation)
          : {
              position: "absolute",
              left: 0,
              top: 0,
              width: `${scale * 100}%`,
              height: `${scale * 100}%`,
              transform: `scale(${1 / scale})`,
              transformOrigin: "0 0",
            }),
        display: "flex",
        flexDirection: "column",
        isolation: "isolate",
        ...appearanceToCss(element, metrics),
        ...textStyleToCss(style, metrics),
        direction,
        fontSize,
      }}
    >
      <FillLayer
        fill={element.fill}
        // On-screen width, so previews don't fetch large images
        width={rectToPx(element.rect, stageMetrics).width}
        elementId={element.id}
      />

      {highlight ? (
        // Bars in their own layer, so they never cover the line above
        <div style={{ position: "relative", zIndex: 1, width: "100%" }}>
          <div aria-hidden style={highlightLayerStyle(highlight)}>
            {renderBody(true)}
          </div>
          {renderBody(false)}
        </div>
      ) : (
        renderBody(false)
      )}
    </div>
  );

  if (scale === 1) return frame;
  return (
    <div style={placementToCss(placement, element.rect, element.rotation)}>
      {frame}
    </div>
  );
};
