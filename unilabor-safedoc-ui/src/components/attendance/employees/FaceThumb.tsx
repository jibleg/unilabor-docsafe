import { useEffect, useRef, useState } from 'react';
import { fetchFacePhotoUrl, type AttendanceEmployee } from '../../../api/service.api-attendance-employees';

type ThumbEmployee = Pick<AttendanceEmployee, 'id' | 'full_name' | 'has_face_photo' | 'face_photo_updated_at'>;

const initialsOf = (name: string): string =>
  name.trim().split(/\s+/).slice(0, 2).map((word) => word.charAt(0).toUpperCase()).join('');

/** La foto se descarga hasta que la miniatura esta por verse: la lista puede traer decenas de colaboradores. */
const LazyPhoto = ({ employeeId, initials }: { employeeId: number; initials: string }) => {
  const anchor = useRef<HTMLSpanElement>(null);
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let created: string | null = null;
    const load = () => {
      fetchFacePhotoUrl(employeeId, true)
        .then((next) => {
          if (!active) return URL.revokeObjectURL(next);
          created = next;
          setUrl(next);
        })
        .catch(() => undefined); // sin foto disponible se quedan las iniciales
    };
    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver === 'undefined' || !anchor.current) {
      load();
    } else {
      observer = new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer?.disconnect();
        load();
      }, { rootMargin: '200px' });
      observer.observe(anchor.current);
    }
    return () => {
      active = false;
      observer?.disconnect();
      if (created) URL.revokeObjectURL(created);
    };
  }, [employeeId]);

  return (
    <span ref={anchor} className="flex h-full w-full items-center justify-center">
      {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : initials}
    </span>
  );
};

/** Miniatura del rostro del colaborador; sin foto muestra sus iniciales. Es decorativa: el nombre va al lado. */
export const FaceThumb = ({ employee }: { employee: ThumbEmployee }) => {
  const initials = initialsOf(employee.full_name);
  return (
    <span
      aria-hidden="true"
      className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[rgba(15,23,42,0.12)] bg-[color-mix(in_srgb,var(--color-brand-200)_40%,transparent)] text-xs font-bold text-[var(--color-brand-700)]"
    >
      {employee.has_face_photo
        ? <LazyPhoto key={`${employee.id}-${employee.face_photo_updated_at ?? ''}`} employeeId={employee.id} initials={initials} />
        : initials}
    </span>
  );
};
