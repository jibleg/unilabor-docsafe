import { useState } from 'react';

/** Conserva el último valor no nulo, para que un drawer no se vacíe mientras se cierra. */
export const useLastValue = <T,>(value: T | null): T | null => {
  const [last, setLast] = useState(value);
  if (value !== null && value !== last) setLast(value);
  return value ?? last;
};
