import { createContext, useContext } from "react";

export const OpenFounderWelcomeContext = createContext<(() => void) | null>(
  null,
);

export const useOpenFounderWelcome = () =>
  useContext(OpenFounderWelcomeContext);
