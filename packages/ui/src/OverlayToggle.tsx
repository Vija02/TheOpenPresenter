import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

import { useDisclosure } from "./lib/useDisclosure";

/**
 * This is the minimum props the overlay component needs to have
 */
export type OverlayToggleComponentProps = {
  isOpen: boolean;

  /** Function to call from modal component to toggle `isOpen` */
  onToggle?: () => void;

  /** Function to call from modal component to close it */
  onClose?: () => void;

  /** Function to remount the modal component */
  resetData?: () => void;
};

/**
 * These props will be exposed to the toggler function
 */
export type OverlayToggleTogglerFunctionProps = {
  onOpen: () => void;
  onToggle: () => void;
};

export type OverlayTogglePropTypes = {
  /** The function returning ReactNode that will toggle the Overlay component */
  toggler: (_prop: OverlayToggleTogglerFunctionProps) => React.ReactNode;
  /** The Overlay component (Eg: Modal, Drawer) */
  children: React.ReactElement;
  /** If true, rendering of content will defer until the overlay is open */
  isLazy?: boolean;
  /** If true, don't automatically reset on close */
  disableResetOnClose?: boolean;
  /** Start with the overlay open */
  defaultOpen?: boolean;
};

/** Pass state through context */
export const OverlayToggleContext = createContext<OverlayToggleComponentProps>({
  isOpen: false,
});

/** Hook to access the OverlayToggle disclosure state */
export const useOverlayToggle = () => {
  return useContext(OverlayToggleContext);
};

/**
 * This component lets us render a overlay component alongside a custom toggler
 * Doing this offloads the `isOpen` state to this component, reducing unnecessary re-renders
 */
export const OverlayToggle = ({
  toggler,
  isLazy,
  disableResetOnClose,
  defaultOpen,
  children,
}: OverlayTogglePropTypes) => {
  const { open, onToggle, onOpen, onClose } = useDisclosure({ defaultOpen });
  const [key, setKey] = useState(0);

  const resetData = useCallback(() => {
    setKey((x) => x + 1);
  }, [setKey]);

  useEffect(() => {
    if (!disableResetOnClose && open) {
      resetData();
    }
  }, [open, resetData]);

  return (
    <OverlayToggleContext
      value={{ isOpen: open, onToggle, onClose, resetData }}
    >
      {toggler({ onOpen, onToggle })}
      <React.Fragment key={key}>{(open || !isLazy) && children}</React.Fragment>
    </OverlayToggleContext>
  );
};
