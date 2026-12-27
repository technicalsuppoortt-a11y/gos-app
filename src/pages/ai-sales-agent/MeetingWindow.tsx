import { useEffect, useRef, type ReactNode } from 'react';
import { Maximize2, Mic, MicOff, MonitorUp, MoreHorizontal, PhoneOff, ShoppingBag, UserRound, Video, VideoOff } from 'lucide-react';
import client from '../../assets/live-page/client.webp';
import seller from '../../assets/live-page/seller.webp';
import { useCopy } from './copy';
import { clock } from './format';

/** Where the clock in the window starts. It is a picture of a call, not a call. */
const CLOCK_FROM = 266;
type MeetingWindowProps = {
  brand: string; logo: string; by: 'person' | 'ai' | 'nobody'; camera: boolean; mic: boolean; moving: boolean; step: number;
  /** A film or a drawing in the place of the two people. */ picture: ReactNode; /** What the picture really is. */ tag: ReactNode; /** It was recorded, so nothing here may call it live. */ recorded: boolean;
};

/** The dark meeting window with two people side by side: our side with the AI next to them, and the visitor. */
export function MeetingWindow({ brand, logo, by, camera, mic, moving, step, picture, tag, recorded }: MeetingWindowProps) {
  const { t } = useCopy(), time = useRef<HTMLSpanElement>(null), seconds = useRef(CLOCK_FROM);
  useEffect(() => {
    if (!moving) return;
    const timer = window.setInterval(() => { seconds.current += 1; if (time.current) time.current.textContent = clock(seconds.current); }, 1000);
    return () => window.clearInterval(timer);
  }, [moving]);
  const bars = <span className="slw-bars"><i /><i /><i /></span>, alone = by === 'ai';
  return (
    <div className="slw-window" aria-hidden="true">
      <div className="slw-window-top">
        <span className="slw-window-brand">{logo ? <img src={logo} alt="" /> : <b><bdi>{brand}</bdi></b>}</span>
        <span className="slw-pill"><i />{recorded || by === 'nobody' ? t('Sales meeting', 'اجتماع مبيعات') : t('Live sales meeting', 'اجتماع مبيعات مباشر')}</span>
        <span className="slw-time" dir="ltr"><i /><span ref={time}>{clock(CLOCK_FROM)}</span></span>
        <span className="slw-wider"><Maximize2 size={14} /></span>
      </div>
      <div className="slw-tiles">
        <div className="slw-tile" data-who="seller" data-talks={step === 2 || step === 3} data-alone={alone}>
          {alone ? <span className="slw-ai" data-big="true"><b>AI</b></span>
            : picture ? <div className="slw-shot">{picture}</div>
            : <div className="slw-shot"><img src={seller} alt="" fetchPriority="high" /><i className="slw-ray" /><span className="slw-ai"><b>AI</b></span></div>}
          {tag && <span className="slw-tag">{tag}</span>}
          <span className="slw-name"><UserRound size={14} /><span>{alone ? t('AI assistant', 'المساعد الذكي') : picture ? t('Sales team', 'فريق المبيعات') : t('Sales team (human + AI)', 'فريق المبيعات (بشر + AI)')}</span>{bars}</span>
        </div>
        <div className="slw-tile" data-who="client" data-talks={step < 2 || step === 4} data-camera={camera}>
          {camera ? <div className="slw-shot"><img src={client} alt="" fetchPriority="high" /></div> : <span className="slw-off"><VideoOff size={26} /></span>}
          <span className="slw-name"><UserRound size={14} /><span>{t('You', 'أنت')}</span>{bars}</span>
        </div>
        {by !== 'nobody' && <div className="slw-offer" data-on={step >= 3}><i><ShoppingBag size={17} /></i><span><b>{t('Your offer', 'عرضك')}</b><small>{t('One clear price', 'سعر واحد واضح')}</small></span><em>{t('Pay now', 'ادفع الآن')}</em></div>}
      </div>
      <div className="slw-keys"><b>{mic ? <Mic size={17} /> : <MicOff size={17} />}</b><b>{camera ? <Video size={17} /> : <VideoOff size={17} />}</b><b><MonitorUp size={17} /></b><b><MoreHorizontal size={17} /></b><b data-end="true"><PhoneOff size={17} /></b></div>
    </div>
  );
}
