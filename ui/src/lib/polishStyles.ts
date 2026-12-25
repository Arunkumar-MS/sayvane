// Ready-made polish styles. The same JSON is compiled into the Rust core.
import data from "./polish-styles.json";

export interface PolishStyle {
  id: string;
  label: string;
  hint: string;
  instructions: string;
}

export const POLISH_STYLES: PolishStyle[] = data.styles;
export const CUSTOM_STYLE = "custom";
export const MAX_INSTRUCTIONS = 4000;

export const styleById = (id: string): PolishStyle => POLISH_STYLES.find((s) => s.id === id) ?? POLISH_STYLES[0];
