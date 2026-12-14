import type {TurboModule} from 'react-native';
import {Platform, TurboModuleRegistry} from 'react-native';

export interface Spec extends TurboModule {
  extractText(uri: string): Promise<string>;
  playDice(): void;
  setAmbience(kind: string): void;
}

const NativeDndText: Spec | null =
  Platform.OS === 'android'
    ? (TurboModuleRegistry.get<Spec>('DndTextModule') ?? null)
    : null;

export default NativeDndText;
