import type { MouthSource } from './lips';

/** What a face does at this moment, apart from its lips. */
export type Mood = 'listening' | 'speaking' | 'waiting';
/** A moving face on a canvas, whether it is a 3D person or a picture. */
export type FaceStage = {
  load: (source: string) => Promise<void>;
  follow: (lips: MouthSource | null) => void;
  be: (mood: Mood) => void;
  film: () => MediaStream | null;
  close: () => void;
};
