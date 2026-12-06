import { useState } from 'react';

export function usePagination<T>(entries: readonly T[], initialSize = 5, resetKey?: string) {
  const [size, setSize] = useState(initialSize);
  const [pageState, setPageState] = useState({ key: resetKey, page: 1 });

  const requestedPage = pageState.key === resetKey ? pageState.page : 1;
  const pages = Math.max(1, Math.ceil(entries.length / size));
  const page = Math.min(requestedPage, pages);
  const setPage = (next: number) => setPageState({ key: resetKey, page: next });

  return {
    size,
    page,
    pages,
    total: entries.length,
    setPage,
    setSize: (value: number) => {
      setSize(value);
      setPageState({ key: resetKey, page: 1 });
    },
    rows: entries.slice((page - 1) * size, page * size),
  };
}
