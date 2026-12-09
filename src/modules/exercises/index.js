import { flexionModule } from './flexion.js';
import { extensionModule } from './extension.js';
import { protractionModule } from './protraction.js';
import { retractionModule } from './retraction.js';
import { sideFlexionModule } from './sideFlexion.js';
import { axialRotationModule } from './axialRotation.js';

export const EXERCISE_MODULES = [
  flexionModule,
  extensionModule,
  protractionModule,
  retractionModule,
  sideFlexionModule,
  axialRotationModule,
];

export const EXERCISE_MAP = {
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
