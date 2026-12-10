import { flexionModule } from './flexion.js';
import { extensionModule } from './extension.js';
import { protractionRetractionModule } from './protractionRetraction.js';
import { flexionNEModule } from './flexionNE.js';
import { flexionEPModule } from './flexionEP.js';
import { extensionNEModule } from './extensionNE.js';
import { sideFlexionModule } from './sideFlexion.js';
import { axialRotationModule } from './axialRotation.js';

export const EXERCISE_MODULES = [
  flexionModule,
  extensionModule,
  protractionRetractionModule,
  flexionNEModule,
  flexionEPModule,
  extensionNEModule,
  sideFlexionModule,
  axialRotationModule,
];

export const EXERCISE_MAP = {
  flexion: flexionModule,
  extension: extensionModule,
  protractionRetraction: protractionRetractionModule,
  flexion_NE: flexionNEModule,
  flexion_EP: flexionEPModule,
  extension_NE: extensionNEModule,
  sideFlexion: sideFlexionModule,
  axialRotation: axialRotationModule,
};

export {
  flexionModule,
  extensionModule,
  protractionRetractionModule,
  flexionNEModule,
  flexionEPModule,
  extensionNEModule,
  sideFlexionModule,
  axialRotationModule,
};
