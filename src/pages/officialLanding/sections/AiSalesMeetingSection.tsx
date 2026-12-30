import { memo, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight, Check, Maximize2, Mic, MicOff, Minimize2, MoreHorizontal, MousePointer2,
  PhoneOff, ScreenShare, Target, UserRound, Users, Video, VideoOff, Zap,
} from 'lucide-react';
import { MetaInfinityMark } from '../components/BrandMarks';
import type { OfficialLandingCopy } from '../locales';
import sellerPhoto from '../../../assets/live-page/seller.webp';
import clientPhoto from '../../../assets/live-page/client.webp';
import roomPhoto from '../assets/meta-ad-room.jpg';
import { AiShowcase, LightPacket, PulseDot } from './AiShowcase';
import { ease, spring } from './commerceMotion';

type Copy = OfficialLandingCopy['salesMeeting'];
const cycle = 6.4;
const down = 'M50 0 V96';
const sweep = 'M6 0 C6 75 42 104 94 62';

function drift(playing: boolean, delay: number, duration = cycle) {
  return playing ? {
    animate: { y: [0, -5, 0] },
    transition: { duration, repeat: Infinity, delay, ease: 'easeInOut' as const },
  } : { animate: { y: 0 } };
}

function EntryFlow({ copy, playing, onJoin }: { copy: Copy; playing: boolean; onJoin: () => void }) {
  return (
    <>
      <div className="ai-entry ai-layer">
        <motion.div className="ai-ad" {...drift(playing, 0)}>
          <b><MetaInfinityMark size={17} />{copy.adCampaignTitle}</b>
          <img src={roomPhoto} alt="" width={960} height={540} loading="lazy" decoding="async" />
          <motion.button type="button" onClick={onJoin}
            animate={{ scale: playing ? [1, 1, 0.94, 1, 1] : 1 }}
            transition={{ duration: cycle, times: [0, 0.17, 0.21, 0.26, 1], repeat: playing ? Infinity : 0 }}>
            {copy.talkNowBtn}
          </motion.button>
        </motion.div>
        <div className="ai-cursor ai-layer" aria-hidden>
          <motion.div animate={playing ? {
            x: [12, 0, 0, 0, 12, 12], y: [12, 0, 1, 0, 12, 12], scale: [1, 1, 0.8, 1, 1, 1],
          } : { x: 0, y: 0, scale: 1 }}
            transition={{ duration: cycle, times: [0, 0.17, 0.21, 0.26, 0.43, 1], repeat: playing ? Infinity : 0 }}>
            <MousePointer2 fill="#131025" color="white" strokeWidth={1.5} />
          </motion.div>
        </div>
      </div>
      <svg className="ai-down ai-layer" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        <path d={down + ' M34 68 L50 96 L66 68'} />
        {playing && <LightPacket d={down} delay={1.48} duration={0.65} cycle={cycle} />}
      </svg>
      <ArrowRight className="ai-mobile-arrow olp-flip" aria-hidden />
      <div className="ai-join ai-layer">
        <motion.button type="button" onClick={onJoin} {...drift(playing, 3.2)}>
          <motion.span animate={{ scale: playing ? [1, 1, 1.18, 1, 1] : 1 }}
            transition={{ times: [0, 0.33, 0.38, 0.45, 1], duration: cycle, repeat: playing ? Infinity : 0 }}>
            <Video strokeWidth={2.5} aria-hidden />
          </motion.span>
          {copy.joinLiveTitle}
        </motion.button>
      </div>
      <svg className="ai-sweep ai-layer" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        <path d={sweep + ' M77 55 L94 62 L88 85'} />
        {playing && <>
          <motion.path d={sweep} stroke="#dfbaff" initial={{ pathLength: 0 }}
            animate={{ pathLength: 1, opacity: [0, 1, 0] }}
            transition={{ duration: 1.1, delay: 2.6, repeat: Infinity, repeatDelay: cycle - 1.1 }} />
          <LightPacket d={sweep} delay={2.6} duration={1.1} cycle={cycle} />
        </>}
      </svg>
    </>
  );
}

function Clock({ playing, running }: { playing: boolean; running: boolean }) {
  const [seconds, setSeconds] = useState(266);
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setSeconds(s => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [running]);
  return (
    <span className="ai-timer" dir="ltr">
      <PulseDot playing={playing} />
      {String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}
    </span>
  );
}

function Participants({ copy, playing, micOn, camOn }: {
  copy: Copy; playing: boolean; micOn: boolean; camOn: boolean;
}) {
  return (
    <div className="ai-videos">
      <div className="ai-video">
        {camOn ? <>
          <img src={sellerPhoto} alt="" width={682} height={640} loading="lazy" decoding="async" />
          {/* The local photo includes the chip and slash. Register the effects to its 682 × 640 canvas. */}
          <svg viewBox="0 0 682 640" className="ai-shimmer" aria-hidden>
            <motion.path d="M523 0 L343 640" stroke="#fff" strokeWidth="5"
              initial={{ pathLength: 0.24, pathOffset: -0.24 }}
              animate={{ pathOffset: playing ? 1 : -0.24 }}
              transition={{ duration: 2, repeatDelay: 1, repeat: playing ? Infinity : 0 }} />
          </svg>
          {[0, 1.2].map(delay => <motion.i className="ai-neural" key={delay} aria-hidden
            animate={playing ? { scale: [0.95, 1.6], opacity: [0.85, 0] } : { opacity: 0 }}
            transition={{ delay, duration: 2.4, repeat: playing ? Infinity : 0 }} />)}
        </> : <VideoOff size={32} aria-hidden />}
        <span className="ai-name">
          {micOn ? <span className="ai-audio" aria-hidden>
            {[0.48, 1, 0.68, 0.9, 0.48].map((height, i) => <motion.i key={i}
              animate={{ scaleY: playing ? [height, 0.25, height] : height }}
              transition={{ delay: i * 0.1, duration: 0.76, repeat: playing ? Infinity : 0 }} />)}
          </span> : <MicOff size={12} aria-hidden />}
          {copy.salesTeamLabel}
        </span>
      </div>
      <div className="ai-video ai-client">
        <img src={clientPhoto} alt="" width={682} height={640} loading="lazy" decoding="async" />
        <span className="ai-name"><UserRound size={12} aria-hidden />{copy.clientLabel}</span>
      </div>
    </div>
  );
}

function Meeting({ copy, playing }: { copy: Copy; playing: boolean }) {
  const [active, setActive] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [tip, setTip] = useState<number | null>(null);
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);
  const [share, setShare] = useState(false);
  const [ended, setEnded] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [flow, setFlow] = useState(0);
  const live = playing && !ended;
  const labels = copy.controlsAria;

  useEffect(() => {
    if (!live || hovered || tip !== null) return;
    const id = window.setInterval(() => setActive(i => (i + 1) % copy.capabilities.length), 2800);
    return () => window.clearInterval(id);
  }, [live, hovered, tip, copy.capabilities.length]);

  useEffect(() => {
    if (tip === null) return;
    const id = window.setTimeout(() => setTip(null), 2700);
    return () => window.clearTimeout(id);
  }, [tip]);

  function select(i: number) {
    setActive(i);
    setTip(i);
  }

  function join() {
    setEnded(false);
    setFlow(n => n + 1);
  }

  return (
    <div className="ai-meeting" data-expanded={expanded} onKeyDown={event => {
      if (event.key === 'Escape') setExpanded(false);
    }}>
      {!expanded && <EntryFlow key={flow} copy={copy} playing={live} onJoin={join} />}
      <div className="ai-call ai-layer">
        <div className="ai-header">
          <b dir="ltr">UpKlick</b>
          {!ended && <>
            <span className="ai-live ai-layer"><PulseDot playing={live} />{copy.liveBadge}</span>
            <Clock playing={live} running={playing} />
          </>}
          <button type="button" aria-label={labels.expand} aria-pressed={expanded}
            onClick={() => setExpanded(v => !v)}>
            {expanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
        </div>
        {ended ? <div className="ai-ended">
          <p>{copy.callEndedNote}</p>
          <button type="button" className="olp-btn-primary" onClick={join}>{copy.rejoinBtn}</button>
        </div> : <>
          <Participants copy={copy} playing={live} micOn={mic} camOn={cam} />
          <div className="ai-controls">
            <button type="button" aria-label={labels.mic} aria-pressed={!mic} onClick={() => setMic(v => !v)}>
              {mic ? <Mic /> : <MicOff />}
            </button>
            <button type="button" aria-label={labels.camera} aria-pressed={!cam} onClick={() => setCam(v => !v)}>
              {cam ? <Video /> : <VideoOff />}
            </button>
            <button type="button" aria-label={labels.share} aria-pressed={share} onClick={() => setShare(v => !v)}>
              <ScreenShare />
            </button>
            <button type="button" aria-label={labels.more} onClick={() => select((active + 1) % copy.capabilities.length)}>
              <MoreHorizontal />
            </button>
            <button type="button" className="ai-hangup" aria-label={labels.end}
              onClick={() => { setEnded(true); setShare(false); setTip(null); }}>
              <PhoneOff />
            </button>
          </div>
          {live && !expanded && <motion.i key={flow} className="ai-arrival" aria-hidden
            initial={{ opacity: 0 }} animate={{ opacity: [0, 0.8, 0], scale: [1, 1.035] }}
            transition={{ delay: 3.6, duration: 1, repeat: Infinity, repeatDelay: cycle - 1 }} />}
          <AnimatePresence>
            {tip !== null && <motion.div key={tip} role="status" className="ai-tip"
              initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease }}>{copy.capabilities[tip].whisper}</motion.div>}
          </AnimatePresence>
        </>}
      </div>
      {!expanded && <div className="ai-checklist ai-layer">
        <motion.div {...drift(live && !hovered, 2.7, 5.8)}
          onPointerLeave={() => setHovered(false)} onBlur={() => setHovered(false)}>
          {copy.capabilities.map(({ label }, i) => (
            <button type="button" key={label} aria-pressed={active === i}
              onPointerEnter={event => {
                if (event.pointerType === 'mouse') { setHovered(true); select(i); }
              }}
              onFocus={() => { setHovered(true); select(i); }}
              onClick={() => select(i)}>
              {active === i && <motion.i layoutId="olp-meeting-spot" transition={spring} />}
              <span><Check size={12} strokeWidth={3.4} aria-hidden /></span>{label}
            </button>
          ))}
        </motion.div>
      </div>}
    </div>
  );
}

export const AiSalesMeetingSection = memo(function AiSalesMeetingSection({ copy, onStartNow, onWatchDemo }: {
  copy: Copy; onStartNow: () => void; onWatchDemo: () => void;
}) {
  return (
    <AiShowcase id="ai-agents" copy={copy} benefits={copy.benefits} icons={[Zap, Users, Target]}
      badgeIcon={Video} onStartNow={onStartNow} demo={{ label: copy.secondaryCta, onClick: onWatchDemo }}>
      {playing => <Meeting copy={copy} playing={playing} />}
    </AiShowcase>
  );
});
