/**
 * Browsers slow down a page's own timers when its tab is in the background, down to once a minute.
 * A worker's timer keeps its pace, so a salesperson who is on another tab still counts as available.
 */
export function every(milliseconds: number, action: () => void): () => void {
  let worker: Worker | null = null;
  let timer = 0;
  try {
    const address = URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0),${Math.round(milliseconds)})`], { type: 'text/javascript' }));
    worker = new Worker(address);
    URL.revokeObjectURL(address);
    worker.onmessage = action;
    worker.onerror = () => { worker?.terminate(); worker = null; timer ||= window.setInterval(action, milliseconds); };
  } catch {
    timer = window.setInterval(action, milliseconds);
  }
  return () => { worker?.terminate(); window.clearInterval(timer); };
}
