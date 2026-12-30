import { useEffect, useRef, useState } from 'react';
import type { AgentPhase, AgentVoice } from './agentVoice';
import { avatarFile, avatarPicture } from './avatars';
import type { FaceStage } from './faceStage';
import { secureUrl } from './format';
import { Lips, SilentLips } from './lips';
import { partsOf } from './realPeople';

/** How the assistant looks. Without a look it is the circle with its first letter. */
export type FaceLook = { kind: '3d' | 'made' | 'photo'; /** Which 3D person. */ id?: string; /** The picture, or the pictures of one made face as `made` keeps them. */ url?: string; parts?: MadeParts };
/** One face in five pictures that differ only in the mouth and the eyes. */
export type MadeParts = { base: string; open: string; round: string; wide: string; blink: string };
type FaceProps = { look: FaceLook | undefined; voice: AgentVoice | null; phase: AgentPhase; name: string; /** Its movements go into the recording of the call. */ filmed?: boolean; /** The text a preview says without a sound. */ say?: string; onSaid?: () => void; /** Only its picture, where nothing moves. */ still?: boolean };

/** A face that fills the room, instead of a circle in the middle of it. */
export const moves = (look: FaceLook | undefined) => Boolean(look && look.kind !== 'photo' && still(look));
/** One of the platform's own people is saved by name only. */
const made = ({ kind, id = '', parts }: FaceLook) => (kind === 'made' ? parts ?? partsOf(id) : undefined);
const still = (look: FaceLook) => (look.kind === '3d' ? avatarPicture(look.id ?? '') : secureUrl(made(look)?.base ?? look.url)) || undefined;
/** The stages come in their own files, so a page without a face loads none of this. */
const stageFor: Record<'3d' | 'made', (look: FaceLook, canvas: HTMLCanvasElement) => Promise<[FaceStage, string]>> = {
  '3d': async (look, canvas) => { const [{ AvatarStage }, file] = await Promise.all([import('./avatarStage'), avatarFile(look.id ?? '')]); return [new AvatarStage(canvas), file]; },
  made: async (look, canvas) => { const { MadeStage } = await import('./madeStage'); return [new MadeStage(canvas), JSON.stringify(made(look))]; },
};
const MOODS: Record<AgentPhase, 'listening' | 'speaking' | 'waiting'> = { listening: 'listening', speaking: 'speaking', connecting: 'waiting', reconnecting: 'waiting', failed: 'waiting' };

/** The assistant's face: a person who looks at the visitor and moves their lips to the voice, a still picture, or the circle. */
export function AgentFace(props: FaceProps) {
  const { look, voice, phase, name } = props, picture = look && still(look);
  if (!look || !picture) return <AgentOrb voice={voice} phase={phase} letter={[...name][0] ?? ''} />;
  // Another person is another face, never the same one changing.
  if (look.kind === 'photo' || look.kind === 'made' && !made(look)) return <AgentOrb voice={voice} phase={phase} letter="" picture={picture} />;
  if (props.still) return <span className="slv-face" data-kind={look.kind} data-phase={phase} aria-hidden="true"><img src={picture} alt="" /></span>;
  return <MovingFace key={`${look.kind} ${look.id ?? look.parts?.base}`} {...props} look={look} picture={picture} />;
}

function MovingFace({ look, voice, phase, picture, filmed, say, onSaid }: FaceProps & { look: FaceLook; picture: string }) {
  const canvas = useRef<HTMLCanvasElement>(null), said = useRef(onSaid), first = useRef(look), [stage, setStage] = useState<FaceStage | null>(null);
  useEffect(() => { said.current = onSaid; });
  useEffect(() => {
    let open = true, shown: FaceStage | null = null;
    const { kind } = first.current;
    if (canvas.current && kind !== 'photo') void stageFor[kind](first.current, canvas.current).then(async ([next, source]) => {
      if (!open) return next.close();
      shown = next;
      await next.load(source);
      if (open) setStage(next);
      // Without 3D on this device, or without the file, the picture stays. The call itself does not need it.
    }).catch(() => { shown?.close(); shown = null; });
    return () => { open = false; shown?.close(); setStage(null); };
  }, []);
  const tap = voice?.tap ?? null;
  useEffect(() => { stage?.follow(say ? new SilentLips(say, () => said.current?.()) : tap && new Lips(tap)); return () => stage?.follow(null); }, [stage, tap, say]);
  useEffect(() => { stage?.be(say ? 'speaking' : MOODS[phase]); }, [stage, phase, say]);
  useEffect(() => {
    if (!stage || !voice || !filmed) return;
    voice.face = stage.film();
    return () => { voice.face?.getTracks().forEach(track => track.stop()); voice.face = null; };
  }, [stage, voice, filmed]);
  return <span className="slv-face" data-kind={look.kind} data-phase={phase} data-ready={Boolean(stage)} aria-hidden="true"><img src={picture} alt="" /><canvas ref={canvas} /></span>;
}

/** A circle that moves with its voice, with a letter or a picture in it. */
export function AgentOrb({ voice, phase, letter, picture }: { voice: AgentVoice | null; phase: AgentPhase; letter: string; picture?: string }) {
  const orb = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!voice || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0, level = 0;
    const draw = () => { level += (voice.level() - level) * 0.3; orb.current?.style.setProperty('--level', level.toFixed(3)); frame = requestAnimationFrame(draw); };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [voice]);
  return <span ref={orb} className="slv-orb" data-phase={phase} data-picture={Boolean(picture)} aria-hidden="true"><i /><i />{picture ? <b><img src={picture} alt="" /></b> : <b>{letter}</b>}</span>;
}
