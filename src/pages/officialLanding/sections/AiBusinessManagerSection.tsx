import { Fragment, memo, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart3, CalendarCheck, CalendarDays, Check, ChevronRight, CreditCard, Megaphone,
  PackageCheck, Send, Sparkles, TrendingUp, Users, Workflow, Zap,
} from 'lucide-react';
import type { OfficialLandingCopy } from '../locales';
import leadPhoto from '../../../assets/inbox/mohamed.jpg';
import happyPhoto from '../../../assets/inbox/lina.jpg';
import { AiShowcase, LightPacket, PulseDot } from './AiShowcase';
import { ease, spring } from './commerceMotion';

type Copy = OfficialLandingCopy['aiManager'];
const stageIcons = [Megaphone, Users, CalendarDays, CreditCard, PackageCheck];
const chipIcons = [Megaphone, Users, CalendarDays, CreditCard, BarChart3];
const branches = [150, 250, 350, 450, 550].map(x => `M350 0 C350 24 ${x} 8 ${x} 50`);
const lift = { duration: 0.42, ease };

function Status({ copy, playing }: { copy: Copy; playing: boolean }) {
  return (
    <div className="ai-status ai-layer">
      <div>
        <Sparkles size={23} aria-hidden />
        <div><b>{copy.statusTitle}</b><small>{copy.statusSub}</small></div>
      </div>
      <div>
        <span className="ai-running ai-layer"><PulseDot playing={playing} /></span>
        <div><b>{copy.runningLabel}</b><small>{copy.runningSub}</small></div>
      </div>
      {[Workflow, CalendarCheck].map((Icon, i) => (
        <div key={i}>
          <Icon size={18} aria-hidden />
          <div>
            <motion.b dir="ltr" animate={{ opacity: playing ? [1, 0.7, 1] : 1 }}
              transition={{ duration: 2.6, delay: i, repeat: playing ? Infinity : 0 }}>{i ? 27 : 12}</motion.b>
            <small>{i ? copy.metricTasks : copy.metricAutomations}</small>
          </div>
        </div>
      ))}
    </div>
  );
}

function Core({ playing, label }: { playing: boolean; label: string }) {
  return (
    <div className="ai-hub ai-layer">
      <motion.div className="ai-core" aria-hidden animate={{ y: playing ? [0, -4, 0] : 0 }}
        transition={{ duration: 4.8, ease: 'easeInOut', repeat: playing ? Infinity : 0 }}>
        <motion.i animate={playing ? { scale: [1, 1.25, 1], opacity: [0.38, 0.83, 0.38] } : { opacity: 0.4 }}
          transition={{ duration: 3, repeat: playing ? Infinity : 0 }} />
        <svg viewBox="0 0 64 64" fill="white">
          {['translate(31 32)', 'translate(49 17) scale(.36)', 'translate(15 48) scale(.3)'].map((t, i) => (
            <g transform={t} key={t}>
              <motion.path d="M-2 -15 Q0 -20 2 -15 Q5 -5 15 -2 Q20 0 15 2 Q5 5 2 15 Q0 20 -2 15 Q-5 5 -15 2 Q-20 0 -15 -2 Q-5 -5 -2 -15"
                animate={{ scale: playing ? [1, i ? 0.52 : 0.88, 1] : 1 }}
                transition={{ delay: i * 0.6, duration: 2.8, repeat: playing ? Infinity : 0 }} />
            </g>
          ))}
        </svg>
      </motion.div>
      <b>{label}</b>
    </div>
  );
}

function Branches({ playing, target, run }: { playing: boolean; target: number; run: number }) {
  return (
    <div className="ai-branches" aria-hidden>
      <svg className="ai-layer" viewBox="0 0 700 50" preserveAspectRatio="none">
        {branches.map(d => <path key={d} d={d} vectorEffect="non-scaling-stroke" />)}
      </svg>
      {playing && <svg className="ai-packets ai-layer" viewBox="0 0 700 50" preserveAspectRatio="none">
        {branches.map((d, i) => <LightPacket key={d} d={d} delay={i * 0.4} duration={1.55} cycle={3.4} size={3} />)}
        {target >= 0 && <LightPacket key={run} d={branches[target]} delay={0} duration={0.7} size={6} />}
      </svg>}
    </div>
  );
}

function Badge() {
  return <span className="ai-check" aria-hidden><Check size={12} strokeWidth={3.5} /></span>;
}

function Pipeline({ copy, active, onPick }: { copy: Copy; active: number; onPick: (index: number) => void }) {
  return (
    <div className="ai-pipeline">
      {Array.from({ length: 7 }, (_, i) => {
        const stage = copy.stages[i - 1];
        const Icon = stageIcons[i - 1];
        const hot = active === i;
        const glow = <motion.i className="ai-glow" aria-hidden animate={{ opacity: Number(hot) }} transition={lift} />;
        return (
          <Fragment key={stage?.id ?? i}>
            {i > 0 && <div className="ai-link ai-layer" aria-hidden>
              <motion.span animate={{ scale: hot ? 1.16 : 1 }} transition={spring}>
                <ChevronRight size={16} strokeWidth={3} />
              </motion.span>
            </div>}
            <div className={stage ? 'ai-step ai-layer' : 'ai-flank ai-layer'}>
              {stage ? <motion.button type="button" animate={{ y: hot ? -4 : 0 }} transition={lift}
                onClick={() => onPick(copy.quickChips.findIndex(chip => chip.stageIndex === i - 1))}>
                {glow}<Badge />
                <Icon size={22} strokeWidth={2.3} aria-hidden />
                <b>{stage.title}</b><span>{stage.text}</span>
              </motion.button> : <>
                <motion.div animate={{ y: hot ? -4 : 0 }} transition={lift}>
                  {glow}
                  <div className="ai-avatar">
                    <img src={i ? happyPhoto : leadPhoto} alt="" width={120} height={120} loading="lazy" decoding="async" />
                    {i > 0 && <Badge />}
                  </div>
                  <b>{i ? copy.endNode : copy.startNode}</b>
                </motion.div>
                {i > 0 && <div className="ai-rays ai-layer" aria-hidden>
                  <motion.svg viewBox="0 0 40 40" animate={{ scale: hot ? [1, 1.36, 1] : 1, opacity: hot ? 1 : 0.78 }}
                    transition={{ duration: 0.54 }}>
                    <path d="M6 17 L7 5 M17 21 L25 9 M24 31 L36 26" />
                  </motion.svg>
                </div>}
              </>}
            </div>
          </Fragment>
        );
      })}
    </div>
  );
}

function Manager({ copy, playing }: { copy: Copy; playing: boolean }) {
  const [wave, setWave] = useState(0);
  const [selection, setSelection] = useState({ index: -1, run: 0 });
  const [confirm, setConfirm] = useState(false);
  const chip = copy.quickChips[selection.index];
  const target = confirm ? chip.stageIndex : -1;

  useEffect(() => {
    if (!playing || confirm) return;
    const id = window.setInterval(() => setWave(i => (i + 1) % 8), 880);
    return () => window.clearInterval(id);
  }, [playing, confirm]);

  useEffect(() => {
    if (!confirm) return;
    const id = window.setTimeout(() => setConfirm(false), 2400);
    return () => window.clearTimeout(id);
  }, [selection, confirm]);

  function pick(index: number) {
    if (index < 0) return;
    setSelection(prev => ({ index, run: prev.run + 1 }));
    setConfirm(true);
  }

  return (
    <div className="ai-manager">
      <Status copy={copy} playing={playing} />
      <div className="ai-plate ai-layer" aria-hidden />
      <Core playing={playing} label={copy.hubLabel} />
      <Branches playing={playing} target={target} run={selection.run} />
      <Pipeline copy={copy} active={confirm ? target + 1 : playing ? wave : -1} onPick={pick} />
      <div className="ai-dock ai-layer">
        <div className="ai-prompt">
          <Sparkles size={19} aria-hidden />
          <motion.span key={selection.run} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}>
            {chip?.label ?? copy.promptPlaceholder}
          </motion.span>
          <button type="button" aria-label={copy.sendAria} onClick={() => pick(chip ? selection.index : 0)}>
            <Send size={18} className="olp-flip" aria-hidden />
          </button>
        </div>
        <div className="ai-chips">
          {copy.quickChips.map(({ label }, i) => {
            const Icon = chipIcons[i];
            return (
              <button type="button" key={label} aria-pressed={selection.index === i} onClick={() => pick(i)}>
                {selection.index === i && <motion.i layoutId="olp-command" transition={spring} />}
                <Icon size={14} aria-hidden />{label}
              </button>
            );
          })}
        </div>
        <AnimatePresence>
          {confirm && <motion.div key={selection.run} role="status" className="ai-confirm"
            initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2 }}>
            <Check size={15} aria-hidden />{chip.reply}
          </motion.div>}
        </AnimatePresence>
      </div>
    </div>
  );
}

export const AiBusinessManagerSection = memo(function AiBusinessManagerSection({ copy, onStartNow }: { copy: Copy; onStartNow: () => void }) {
  return (
    <AiShowcase id="ai-manager" copy={copy} benefits={copy.bullets} icons={[Zap, Users, TrendingUp]}
      badgeIcon={Sparkles} onStartNow={onStartNow}>
      {playing => <Manager copy={copy} playing={playing} />}
    </AiShowcase>
  );
});
