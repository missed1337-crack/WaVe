import { useRef, type CSSProperties, type JSX, type ReactNode, type SyntheticEvent } from "react";
import { useSwipeDown } from "../phone/swipeDown";
import { phone } from "../ports/platform";
import { createPortal } from "react-dom";
import { LAYER_ATTRIBUTE, trapTab, useLayer, usePresence } from "./layers";

export interface ModalPanelProps {
  open: boolean;
  onClose(): void;
  labelledBy: string;
  dismissible?: boolean;
  /** Takes no field on opening, so a phone does not bring its keyboard up. */
  quiet?: boolean;
  classes: Readonly<Record<string, string>>;
  style?: CSSProperties;
  children: ReactNode;
}

export function ModalPanel({ open, onClose, labelledBy, dismissible = true, quiet = false, classes, style, children }: ModalPanelProps): JSX.Element | null {
  const phase = usePresence(open);
  const panelRef = useRef<HTMLDivElement>(null);
  // a drag that starts in the panel and ends on the backdrop is a text selection, not a dismissal
  const pressedOutside = useRef(false);
  useLayer(open, panelRef, { onEscape: () => dismissible && onClose(), quiet });

  useSwipeDown({ panel: panelRef, grip: "[data-sheet-grip]", enabled: phone && open && dismissible && phase !== null, onClose });
  if (phase === null) return null;

  // a menu portalled out of the panel still bubbles through React: only presses inside this layer count
  const layerHas = (event: SyntheticEvent<HTMLElement>) => event.target instanceof Node && event.currentTarget.contains(event.target);
  const outside = (target: EventTarget) => !(target instanceof Node && panelRef.current?.contains(target));

  return createPortal(
    <div
      className={classes.layer}
      data-state={phase}
      {...{ [LAYER_ATTRIBUTE]: "" }}
      onPointerDown={(event) => {
        pressedOutside.current = layerHas(event) && outside(event.target);
      }}
      onClick={(event) => {
        if (layerHas(event) && dismissible && pressedOutside.current && outside(event.target)) onClose();
        pressedOutside.current = false;
      }}
    >
      <div className={classes.backdrop} data-state={phase} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        className={classes.panel}
        data-zone="windows"
        style={style}
        data-state={phase}
        onKeyDown={(event) => trapTab(event, event.currentTarget)}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
