import { atmosphere } from './us76';

/** Pressão dinâmica do escoamento relativo ao ar, em Pa. */
export function dynamicPressure(densityKgM3: number, airSpeedMS: number): number {
  return 0.5 * densityKgM3 * airSpeedMS ** 2;
}

/** Intensidades visuais adimensionais. O indicador térmico não resolve transferência de calor. */
export function atmosphericAppearance(altitudeM: number, airSpeedMS: number, descending: boolean) {
  const { densityKgM3, temperatureK } = atmosphere(Math.max(0, altitudeM));
  const pressure = dynamicPressure(densityKgM3, airSpeedMS);
  const mach = airSpeedMS / Math.sqrt(1.4 * 287.05 * temperatureK);
  const compression = Math.min(1, pressure / 22000) * Math.max(0, 1 - Math.abs(mach - 1) / 0.65);
  const wake = Math.min(1, pressure / 32000) * Math.max(0, Math.min(1, (mach - 0.62) / 0.9));
  const heating = descending && mach > 3
    ? Math.min(1, Math.max(0, (mach - 3) / 5) * pressure * airSpeedMS / 3e6)
    : 0;
  return { compression, wake, heating };
}

/** Cd·A/(2m) para um corpo separado com frente circular e área lateral aproximada. */
export function detachedDragFactor(massKg: number, diameterM: number, lengthM: number, axialFraction: number): number {
  const axial = Math.max(0, Math.min(1, axialFraction));
  const front = Math.PI * (diameterM / 2) ** 2;
  const side = diameterM * lengthM;
  return (0.7 * front * axial + side * Math.sqrt(1 - axial * axial)) / (2 * massKg);
}
