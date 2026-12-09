import { ExerciseId, ExerciseModuleConfig } from '../../types/assessment';
import { flexionModule } from './flexion';
import { extensionModule } from './extension';
import { protractionModule } from './protraction';
import { retractionModule } from './retraction';
import { sideFlexionModule } from './sideFlexion';
import { axialRotationModule } from './axialRotation';

export const EXERCISE_MODULES: ExerciseModuleConfig[] = [
  flexionModule,
  extensionModule,
  protractionModule,
  retractionModule,
  sideFlexionModule,
  axialRotationModule,
];

export const EXERCISE_MAP: Record<ExerciseId, ExerciseModuleConfig> = {
  flexion: flexionModule,
  extension: extensionModule,
  protraction: protractionModule,
  retraction: retractionModule,
  sideFlexion: sideFlexionModule,
  axialRotation: axialRotationModule,
};

export {
  flexionModule,
  extensionModule,
  protractionModule,
  retractionModule,
  sideFlexionModule,
  axialRotationModule,
};
