import { flexionModule } from './flexion.js';
import { extensionModule } from './extension.js';
import { protractionRetractionModule } from './protractionRetraction.js';
import { sideFlexionModule } from './sideFlexion.js';
import { axialRotationModule } from './axialRotation.js';

export const EXERCISE_MODULES = [
  flexionModule,
  extensionModule,
  protractionRetractionModule,
  sideFlexionModule,
  axialRotationModule,
];

export const EXERCISE_MAP = {
  flexion: flexionModule,
  extension: extensionModule,
  protractionRetraction: protractionRetractionModule,
  sideFlexion: sideFlexionModule,
  axialRotation: axialRotationModule,
};

export {
  flexionModule,
  extensionModule,
  protractionRetractionModule,
  sideFlexionModule,
  axialRotationModule,
};
