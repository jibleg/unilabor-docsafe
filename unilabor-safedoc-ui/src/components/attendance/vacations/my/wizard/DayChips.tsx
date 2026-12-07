import { CalendarPlus, CalendarX2, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { chipDate } from './wizardLogic';

interface DayChipsProps {
  addList: string[];
  removeList: string[];
  /** Si viene, cada chip trae su botón para quitarlo de la selección. */
  onUnselect?: (date: string) => void;
}

/** Chips de los días elegidos: violeta los que se agregan, rosa tachado los que se quitan. Entran y salen con resorte. */
export const DayChips = ({ addList, removeList, onUnselect }: DayChipsProps) => {
  const reduce = useReducedMotion() ?? false;
  const motionProps = reduce
    ? { initial: false as const }
    : {
        layout: true,
        initial: { opacity: 0, scale: 0.6 },
        animate: { opacity: 1, scale: 1 },
        exit: { opacity: 0, scale: 0.6 },
        transition: { type: 'spring' as const, stiffness: 400, damping: 25 },
      };
  return (
    <ul className="flex flex-wrap gap-1.5">
      <AnimatePresence initial={false}>
        {removeList.map((date) => (
          <motion.li key={`r-${date}`} {...motionProps} className="inline-flex items-center gap-1 rounded-full bg-rose-100 py-1 pl-2.5 pr-1.5 text-xs font-bold text-rose-700">
            <CalendarX2 size={12} aria-hidden="true" />
            <span className="line-through">{chipDate(date)}</span>
            {onUnselect ? (
              <button type="button" onClick={() => onUnselect(date)} className="rounded-full p-0.5 hover:bg-rose-200" aria-label={`Ya no quitar ${chipDate(date)}`} title="Ya no quitar">
                <X size={12} aria-hidden="true" />
              </button>
            ) : null}
          </motion.li>
        ))}
        {addList.map((date) => (
          <motion.li key={`a-${date}`} {...motionProps} className="inline-flex items-center gap-1 rounded-full bg-violet-500 py-1 pl-2.5 pr-1.5 text-xs font-bold text-white">
            <CalendarPlus size={12} aria-hidden="true" />
            {chipDate(date)}
            {onUnselect ? (
              <button type="button" onClick={() => onUnselect(date)} className="rounded-full p-0.5 hover:bg-white/25" aria-label={`Quitar ${chipDate(date)}`} title="Quitar">
                <X size={12} aria-hidden="true" />
              </button>
            ) : null}
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  );
};
