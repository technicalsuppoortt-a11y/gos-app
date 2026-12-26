import { useUILanguage, translateText } from '../../i18n/display';

import { useNavigate, useParams } from 'react-router-dom';
import { backendError } from '../../backend/firebase';
import { showToast } from '../../utils/toast';
import { BookingBuilder } from './BookingBuilder';
import { useWorkspaceAccess } from '../settings/useModuleAccess';
import { KEYS, readPages, useStored } from './model';
import { Empty } from './ui';
import './booking-workspace.css';

export default function BookingEditorPage() {
  useUILanguage();
  const { pageId } = useParams();
  const navigate = useNavigate();
  const { isViewer, canWrite } = useWorkspaceAccess();
  const [pages,savePages] = useStored(KEYS.pages,readPages);
  const page = pages.find(p=>p.id===pageId);
  const close = ()=>navigate('/dashboard/booking?tab=dashboard');
  if (isViewer || !canWrite('booking')) return <section className="bk-workspace"><Empty title={translateText("Read-only access")} detail={translateText("Viewers have read-only access and cannot create or edit booking pages.")}/><button className="bk-button" onClick={close}>{translateText("Back to booking pages")}</button></section>;
  if(pageId && !page) return <section className="bk-workspace"><Empty title={translateText("Booking page not found")} detail="The page may have been removed."/><button className="bk-button" onClick={close}>{translateText("Back to booking pages")}</button></section>;
  return <BookingBuilder key={pageId||'new'} page={page} pages={pages} close={close} save={async draft=>{
    try {await savePages([...readPages().filter(p=>p.id!==draft.id),draft]);showToast.success(page?'Booking page updated.':'Booking page created.');close()}
    catch (error) {showToast.error(backendError(error))}
  }}/>;
}


