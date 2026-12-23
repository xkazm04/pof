'use client';
import { createContext, useContext } from 'react';

/** The step on the canvas (`<catalog>/<entity>/<step>`), so its panels can keep unsent text apart. `null` outside the lab's canvas. */
const StepPlace = createContext<string | null>(null);
export const StepPlaceProvider = StepPlace.Provider;
export const useStepPlace = (): string | null => useContext(StepPlace);
