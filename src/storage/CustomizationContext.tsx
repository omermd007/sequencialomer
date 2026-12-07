import React, { createContext, useContext } from 'react';
import type { BoardStyleId, CardStyleId, ChipStyleId } from '../types';

export interface CustomizationValue {
  boardStyle: BoardStyleId;
  cardStyle: CardStyleId;
  chipStyle: ChipStyleId;
  boardArtOpacity: number;
}

const DEFAULT_CUSTOMIZATION: CustomizationValue = {
  boardStyle: 'classic-brass',
  cardStyle: 'royal-ivory',
  chipStyle: 'casino-clay',
  boardArtOpacity: 65,
};

const CustomizationContext = createContext<CustomizationValue>(DEFAULT_CUSTOMIZATION);

export function CustomizationProvider({
  value,
  children,
}: {
  value: CustomizationValue;
  children: React.ReactNode;
}): React.JSX.Element {
  return <CustomizationContext.Provider value={value}>{children}</CustomizationContext.Provider>;
}

export function useCustomization(): CustomizationValue {
  return useContext(CustomizationContext);
}
