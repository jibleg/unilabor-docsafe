import { Toggle as BaseToggle, type ToggleProps } from '../../Toggle';

/** Interruptor común con el color de Asistencias. */
export const Toggle = (props: Omit<ToggleProps, 'module'>) => <BaseToggle module="ATTENDANCE" {...props} />;
