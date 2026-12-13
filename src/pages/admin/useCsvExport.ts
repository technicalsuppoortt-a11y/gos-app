import { useRef, useState } from 'react';
import { showToast } from '../../utils/toast';
import { downloadCSV } from './repository';
import type { RecordRow } from './catalog';

export function useCsvExport(t: (english: string, arabic: string) => string) {
  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState('');
  const running = useRef(false);
  const exportCsv = async (rows: RecordRow[], filename: string) => {
    if (running.current || !rows.length) return;
    running.current = true;
    setExporting(true);
    setExportMessage(t('Preparing CSV…', 'جارٍ تجهيز ملف CSV…'));
    try {
      // Let the browser paint the busy state before preparing the file.
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      downloadCSV(rows, filename);
      const message = t('CSV download requested. Check your browser downloads:', 'تم إرسال ملف CSV للتنزيل. راجع تنزيلات المتصفح:') + ` ${filename} (${rows.length})`;
      setExportMessage(message);
      showToast.success(message);
    } catch {
      const message = t('Could not export CSV. Please try again.', 'تعذر تصدير ملف CSV. أعد المحاولة.');
      setExportMessage(message);
      showToast.error(message);
    } finally {
      running.current = false;
      setExporting(false);
    }
  };
  return { exporting, exportMessage, exportCsv };
}
