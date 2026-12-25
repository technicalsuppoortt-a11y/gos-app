let writes = 0;
let generation = 0;

export const hasPendingWrites = () => writes > 0;
export const pendingWriteCount = () => writes;

export function beginWrite() {
  const tokenGeneration = generation;
  writes++;
  let done = false;
  return () => {
    if (!done) {
      done = true;
      if (tokenGeneration === generation) {
        writes = Math.max(0, writes - 1);
      }
    }
  };
}

export function resetPendingWrites() {
  generation++;
  writes = 0;
}
